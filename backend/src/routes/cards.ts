import { Hono } from "hono";
import type { Context } from "hono";
import { query, getTables } from "../db";
import { authMiddleware } from "../middleware/auth";
import { CardMovement, CardStatement, buildStatement, lastClosedCut } from "../lib/cardStatements";
import { localDate, requestTimezone } from "../lib/dates";
import { InputError, failure } from "../lib/errors";
import { CardDTO, CreateCardDTO, UpdateCardDTO, AppEnv } from "../types";

export const cardRoutes = new Hono<AppEnv>();

cardRoutes.use("*", authMiddleware);

const numberOrNull = (value: any): number | null =>
  value !== null && value !== undefined ? Number(value) : null;

function mapCardRow(row: any, statement: CardStatement | null = null): CardDTO {
  return {
    id: String(row.id),
    userId: row.user_id,
    alias: row.alias ?? null,
    banco: row.banco || row.bankname || "General",
    type: row.type || "debito",
    last4: row.last_4 || row.last4 || "",
    color: row.color || "#7C3AED",
    linkedGoogle: Boolean(row.linked_google),
    cutDay: numberOrNull(row.cut_day),
    payDay: numberOrNull(row.pay_day),
    needsReview: Boolean(row.needs_review),
    creditLimit: numberOrNull(row.credit_limit),
    openingBalance: numberOrNull(row.opening_balance),
    openingDate: row.opening_date ? new Date(row.opening_date).toISOString() : null,
    statement,
  };
}

// Anade a cada tarjeta de credito lo que se debe por corte
async function withStatements(rows: any[], userId: string, timeZone: string): Promise<CardDTO[]> {
  const today = localDate(new Date(), timeZone);
  const credit = rows.filter(
    (row) => row.type === "credito" && row.cut_day && row.pay_day
  );
  if (credit.length === 0) return rows.map((row) => mapCardRow(row));

  const { transactionTable, cardTable } = await getTables();
  const ids = credit.map((row) => row.id);
  const [movements, corrections] = [
    await query(
      `SELECT t.id, t.card_id, t.type, t.amount, COALESCE(t.note, t.title) AS note, t.installments,
              to_char(t.date AT TIME ZONE $3, 'YYYY-MM-DD') AS day,
              t.date > c.opening_date AS after_opening
       FROM ${transactionTable} t
       JOIN ${cardTable} c ON c.id = t.card_id
       WHERE t.user_id = $1 AND t.card_id = ANY($2::bigint[])
         -- Un pago que podria estar repetido no baja la deuda hasta que se confirme
         AND NOT (t.type = 'pago_tarjeta' AND t.possible_duplicate_of IS NOT NULL)
       ORDER BY t.date`,
      [userId, ids, timeZone]
    ),
    await query(
      `SELECT DISTINCT ON (card_id) card_id, to_char(cut_date, 'YYYY-MM-DD') AS cut_date, amount
       FROM public.card_statements WHERE user_id = $1 AND card_id = ANY($2::bigint[])
       ORDER BY card_id, card_statements.cut_date DESC`,
      [userId, ids]
    ),
  ];

  return rows.map((row) => {
    if (!credit.includes(row)) return mapCardRow(row);
    const correction = corrections.rows.find((item) => String(item.card_id) === String(row.id));
    const statement = buildStatement(
      {
        cutDay: Number(row.cut_day),
        payDay: Number(row.pay_day),
        creditLimit: numberOrNull(row.credit_limit),
        opening:
          row.opening_balance !== null && row.opening_date
            ? {
                amount: Number(row.opening_balance),
                date: localDate(new Date(row.opening_date), timeZone),
              }
            : null,
        correction: correction
          ? { cutDate: correction.cut_date, amount: Number(correction.amount) }
          : null,
      },
      movements.rows
        .filter((item) => String(item.card_id) === String(row.id))
        .map(
          (item): CardMovement => ({
            id: String(item.id),
            type: item.type === "ingreso" || item.type === "pago_tarjeta" ? item.type : "gasto",
            amount: Number(item.amount),
            date: item.day,
            concept: item.note,
            installments: Number(item.installments),
            afterOpening: Boolean(item.after_opening),
          })
        ),
      today
    );
    return mapCardRow(row, statement);
  });
}

// Valida los campos presentes en el cuerpo y los devuelve con el nombre de su columna
function parseFields(body: any): Record<string, any> {
  const fields: Record<string, any> = {};
  const day = (value: any, label: string) => {
    if (value === null || value === "") return null;
    const number = Number(value);
    if (!Number.isInteger(number) || number < 1 || number > 31) {
      throw new InputError(`El día de ${label} debe ser un número entre 1 y 31`);
    }
    return number;
  };
  const money = (value: any, label: string) => {
    if (value === null || value === "") return null;
    const number = Number(value);
    if (!(number >= 0) || !isFinite(number)) throw new InputError(`${label} no es un monto válido`);
    return number;
  };

  if (body.alias !== undefined) fields.alias = body.alias || null;
  const banco = body.banco ?? body.bankname;
  if (banco) fields.banco = fields.bankname = banco;
  const last4 = body.last4 ?? body.last_4;
  if (last4) {
    if (!/^\d{4}$/.test(String(last4))) throw new InputError("Escribe los 4 últimos dígitos");
    fields.last_4 = fields.last4 = String(last4);
  }
  if (body.type) {
    if (body.type !== "debito" && body.type !== "credito") throw new InputError("Tipo de tarjeta no válido");
    fields.type = body.type;
    fields.needs_review = false;
  }
  if (body.color) fields.color = body.color;
  const linkedGoogle = body.linkedGoogle ?? body.linked_google;
  if (linkedGoogle !== undefined) fields.linked_google = Boolean(linkedGoogle);
  const cutDay = body.cutDay !== undefined ? body.cutDay : body.cut_day;
  if (cutDay !== undefined) fields.cut_day = day(cutDay, "corte");
  const payDay = body.payDay !== undefined ? body.payDay : body.pay_day;
  if (payDay !== undefined) fields.pay_day = day(payDay, "pago");
  if (body.creditLimit !== undefined) fields.credit_limit = money(body.creditLimit, "El límite");
  if (body.openingBalance !== undefined) {
    fields.opening_balance = money(body.openingBalance, "Lo que debes hoy");
    fields.opening_date = fields.opening_balance === null ? null : new Date();
  }
  return fields;
}

// GET /card/by_l4 (Busqueda para integracion Google Pay)
cardRoutes.get("/by_l4", async (c) => {
  const userId = c.get("userId");
  const last4 = c.req.query("last4") || c.req.query("l4");

  if (!last4) {
    return c.json({ error: "Falta el parametro last4" }, 400);
  }

  try {
    const { cardTable } = await getTables();
    const result = await query(
      `SELECT * FROM ${cardTable} WHERE (last_4 = $1 OR last4 = $1) AND user_id = $2;`,
      [last4, userId]
    );

    if (result.rows.length === 0) {
      return c.json({ error: "Tarjeta no encontrada" }, 404);
    }

    const card = mapCardRow(result.rows[0]);
    return c.json({
      message: "Tarjeta obtenida correctamente",
      id: card.id,
      data: card,
    });
  } catch (err: any) {
    return c.json({ error: "Error interno del servidor", details: err.detail || err.message }, 500);
  }
});

// GET /card/:id
cardRoutes.get("/:id", async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");

  try {
    const { cardTable } = await getTables();
    const result = await query(
      `SELECT * FROM ${cardTable} WHERE id = $1 AND user_id = $2;`,
      [id, userId]
    );

    if (result.rows.length === 0) {
      return c.json({ error: "Tarjeta no encontrada" }, 404);
    }

    const [card] = await withStatements(result.rows, userId, requestTimezone(c));
    return c.json({
      message: "Tarjeta obtenida correctamente",
      data: card,
    });
  } catch (err: any) {
    return c.json({ error: "Error obteniendo tarjeta", details: err.detail || err.message }, 500);
  }
});

// GET /card
cardRoutes.get("/", async (c) => {
  const userId = c.get("userId");

  try {
    const { cardTable } = await getTables();
    const result = await query(
      `SELECT * FROM ${cardTable} WHERE user_id = $1 ORDER BY id ASC;`,
      [userId]
    );

    const cards = await withStatements(result.rows, userId, requestTimezone(c));
    return c.json({
      message: "Tarjetas obtenidas correctamente",
      data: cards,
    });
  } catch (err: any) {
    return c.json({ error: "Error obteniendo tarjetas", details: err.detail || err.message }, 500);
  }
});

// POST /card
cardRoutes.post("/", async (c) => {
  const userId = c.get("userId");
  const body: CreateCardDTO = await c.req.json().catch(() => ({} as any));

  try {
    const fields = { type: "debito", color: "#7C3AED", linked_google: false, ...parseFields(body) } as Record<string, any>;
    if (!fields.banco || !fields.last4) {
      throw new InputError("Faltan datos obligatorios: banco y 4 últimos dígitos");
    }
    const { cardTable } = await getTables();
    const columns = Object.keys(fields);
    const result = await query(
      `INSERT INTO ${cardTable} (user_id, ${columns.join(", ")})
       VALUES ($1, ${columns.map((_, i) => `$${i + 2}`).join(", ")}) RETURNING *`,
      [userId, ...columns.map((name) => fields[name])]
    );
    const [card] = await withStatements(result.rows, userId, requestTimezone(c));
    return c.json({ message: "Tarjeta creada exitosamente", data: card }, 201);
  } catch (err: any) {
    return failure(c, "Error creando tarjeta", err);
  }
});

// PUT /card/:id/statement { amount }: corrige el ultimo corte con la cifra del estado de cuenta
cardRoutes.put("/:id/statement", async (c) => {
  const userId = c.get("userId");
  const timeZone = requestTimezone(c);
  const body = await c.req.json().catch(() => ({} as any));
  const amount = Number(body.amount);
  if (body.amount === undefined || body.amount === null || !(amount >= 0) || !isFinite(amount)) {
    return c.json({ error: "Escribe el total que aparece en tu estado de cuenta" }, 400);
  }

  try {
    const { cardTable } = await getTables();
    const found = await query(`SELECT * FROM ${cardTable} WHERE id = $1 AND user_id = $2`, [
      c.req.param("id"),
      userId,
    ]);
    const row = found.rows[0];
    if (!row) return c.json({ error: "Tarjeta no encontrada" }, 404);
    if (row.type !== "credito" || !row.cut_day || !row.pay_day) {
      throw new InputError("Completa primero el día de corte y el de pago");
    }
    const cutDate = lastClosedCut(localDate(new Date(), timeZone), Number(row.cut_day));
    await query(
      `INSERT INTO public.card_statements (card_id, user_id, cut_date, amount) VALUES ($1, $2, $3::date, $4)
       ON CONFLICT (card_id, cut_date) DO UPDATE SET amount = EXCLUDED.amount, updated_at = now()`,
      [row.id, userId, cutDate, amount]
    );
    const [card] = await withStatements([row], userId, timeZone);
    return c.json({ message: "Corte actualizado", data: card });
  } catch (err: any) {
    return failure(c, "Error actualizando el corte", err);
  }
});

// PUT /card / PUT /card/:id
const updateCardHandler = async (c: Context<AppEnv>) => {
  const userId = c.get("userId");
  const body: UpdateCardDTO & { id?: string | number } = await c.req.json().catch(() => ({} as any));
  const id = c.req.param("id") || body.id;
  if (!id) return c.json({ error: "Falta el id de la tarjeta" }, 400);

  try {
    const fields = parseFields(body);
    const columns = Object.keys(fields);
    if (columns.length === 0) throw new InputError("No hay cambios que guardar");
    const { cardTable } = await getTables();
    const result = await query(
      `UPDATE ${cardTable} SET ${columns.map((name, i) => `${name} = $${i + 3}`).join(", ")}
       WHERE id = $1 AND user_id = $2 RETURNING *`,
      [id, userId, ...columns.map((name) => fields[name])]
    );
    if (result.rows.length === 0) return c.json({ error: "Tarjeta no encontrada" }, 404);
    if (fields.opening_date) {
      // Volver a escribir la deuda es un nuevo punto de partida
      await query(`DELETE FROM public.card_statements WHERE card_id = $1 AND user_id = $2`, [id, userId]);
    }
    const [card] = await withStatements(result.rows, userId, requestTimezone(c));
    return c.json({ message: "Tarjeta actualizada correctamente", data: card });
  } catch (err: any) {
    return failure(c, "Error actualizando tarjeta", err);
  }
};

cardRoutes.put("/:id", updateCardHandler);
cardRoutes.put("/", updateCardHandler);

// DELETE /card / DELETE /card/:id
const deleteCardHandler = async (c: any) => {
  const userId = c.get("userId");
  const paramId = c.req.param("id");
  const body = await c.req.json().catch(() => ({}));
  const id = paramId || body.id || c.req.query("id");

  if (!id) {
    return c.json({ error: "Falta el id de la tarjeta" }, 400);
  }

  try {
    const { cardTable } = await getTables();
    const result = await query(
      `DELETE FROM ${cardTable} WHERE id = $1 AND user_id = $2 RETURNING id;`,
      [id, userId]
    );

    if (result.rows.length === 0) {
      return c.json({ error: "Tarjeta no encontrada" }, 404);
    }

    return c.json({
      message: "Tarjeta eliminada correctamente",
    });
  } catch (err: any) {
    return c.json({ error: "Error eliminando tarjeta", details: err.detail || err.message }, 500);
  }
};

cardRoutes.delete("/:id", deleteCardHandler);
cardRoutes.delete("/", deleteCardHandler);
