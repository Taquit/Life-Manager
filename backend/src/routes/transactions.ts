import { Hono } from "hono";
import type { Context } from "hono";
import { query, getTables, withTransaction, Run } from "../db";
import { authMiddleware } from "../middleware/auth";
import { checkBudget } from "../lib/budgetAlerts";
import { InputError, failure } from "../lib/errors";
import {
  addMonths,
  dayInMonth,
  isDate,
  isMonth,
  localDate,
  monthOf,
  requestTimezone,
} from "../lib/dates";
import { merchantKey } from "../lib/merchants";
import {
  TransactionDTO,
  CreateTransactionDTO,
  UpdateTransactionDTO,
  MonthlySummaryDTO,
  CategoryBreakdownDTO,
  AutoTransactionDTO,
  AppEnv,
} from "../types";

export const transactionRoutes = new Hono<AppEnv>();

transactionRoutes.use("*", authMiddleware);

const DEDUP_MINUTES = 2;
const CARD_PAYMENT_MATCH_DAYS = 3;
const SERVICE_MATCH_DAYS = 5;
const MAX_INSTALLMENTS = 60;
const TYPES = ["gasto", "ingreso", "pago_tarjeta"];

type Tables = Awaited<ReturnType<typeof getTables>>;

function mapTransactionRow(row: any): TransactionDTO {
  return {
    id: String(row.id),
    userId: row.user_id,
    categoryId: row.category_id ? String(row.category_id) : null,
    cardId: row.card_id ? String(row.card_id) : null,
    type: row.type || "gasto",
    amount: Number(row.amount),
    date: row.date ? new Date(row.date).toISOString() : new Date().toISOString(),
    note: row.note || row.title || null,
    origin: row.origin || (row.is_auto ? "automático_google_pay" : "manual"),
    isAuto: isAutomatic(row),
    merchant: row.merchant ?? null,
    originalText: row.original_text ?? null,
    installments: Number(row.installments ?? 1),
    sourceCardId: row.source_card_id ? String(row.source_card_id) : null,
    possibleDuplicateOf: row.possible_duplicate_of ? String(row.possible_duplicate_of) : null,
    categoryName: row.category_name ?? null,
    categoryColor: row.category_color ?? null,
    categoryIcon: row.category_icon ?? null,
    cardBanco: row.card_banco || row.card_bankname || null,
    cardLast4: row.card_last_4 || row.card_last4 || null,
  };
}

function isAutomatic(row: any): boolean {
  return Boolean(row.is_auto) || String(row.origin ?? "").startsWith("automático");
}

function selectTransactions({ transactionTable, categoryTable, cardTable }: Tables): string {
  return `
    SELECT
      t.*,
      c.name AS category_name,
      c.color AS category_color,
      c.icon AS category_icon,
      cd.banco AS card_banco,
      cd.bankname AS card_bankname,
      cd.last_4 AS card_last_4,
      cd.last4 AS card_last4
    FROM ${transactionTable} t
    LEFT JOIN ${categoryTable} c ON t.category_id = c.id
    LEFT JOIN ${cardTable} cd ON t.card_id = cd.id`;
}

async function findTransaction(run: Run, tables: Tables, userId: string, id: string | number) {
  const result = await run(`${selectTransactions(tables)} WHERE t.id = $1 AND t.user_id = $2`, [
    id,
    userId,
  ]);
  return result.rows[0] ?? null;
}

async function assertOwned(
  run: Run,
  userId: string,
  { categoryId, cardIds }: { categoryId?: any; cardIds?: any[] }
): Promise<void> {
  const { categoryTable, cardTable } = await getTables();
  if (categoryId) {
    const found = await run(
      `SELECT 1 FROM ${categoryTable} WHERE id = $1 AND (user_id = $2 OR user_id IS NULL)`,
      [categoryId, userId]
    );
    if (found.rows.length === 0) throw new InputError("La categoría no existe");
  }
  for (const cardId of (cardIds ?? []).filter(Boolean)) {
    const found = await run(`SELECT 1 FROM ${cardTable} WHERE id = $1 AND user_id = $2`, [
      cardId,
      userId,
    ]);
    if (found.rows.length === 0) throw new InputError("La tarjeta no existe");
  }
}

function parseInstallments(value: unknown): number {
  const count = Number(value);
  if (!Number.isInteger(count) || count < 1 || count > MAX_INSTALLMENTS) {
    throw new InputError(`Los meses deben ser un número entre 1 y ${MAX_INSTALLMENTS}`);
  }
  return count;
}

function parseDate(value: unknown, timeZone: string): Date {
  const date = new Date(value as any);
  if (isNaN(date.getTime())) throw new InputError("La fecha no es válida");
  if (localDate(date, timeZone) > localDate(new Date(), timeZone)) {
    throw new InputError("La fecha no puede ser futura");
  }
  return date;
}

function parseAmount(value: unknown): number {
  const amount = Number(value);
  if (value === null || value === undefined || value === "" || !(amount > 0) || !isFinite(amount)) {
    throw new InputError("El monto debe ser un número mayor a 0");
  }
  return amount;
}

// Otro movimiento que podria ser el mismo pago, avisado por el otro banco o ya registrado al
// pagar un servicio. No se unen solos: la app pregunta.
async function findPossibleDuplicate(run: Run, tables: Tables, row: any): Promise<string | null> {
  if (row.type === "pago_tarjeta") {
    const found = await run(
      `SELECT id FROM ${tables.transactionTable}
       WHERE user_id = $1 AND id <> $2 AND type = 'pago_tarjeta' AND amount = $3
         AND possible_duplicate_of IS NULL
         AND date BETWEEN $4::timestamptz - make_interval(days => $5) AND $4::timestamptz + make_interval(days => $5)
         AND (card_id IS NULL OR $6::bigint IS NULL OR card_id = $6::bigint)
       ORDER BY abs(extract(epoch FROM date - $4::timestamptz)) LIMIT 1`,
      [row.user_id, row.id, row.amount, row.date, CARD_PAYMENT_MATCH_DAYS, row.card_id]
    );
    return found.rows[0]?.id ?? null;
  }
  if (row.type === "gasto" && isAutomatic(row)) {
    const found = await run(
      `SELECT t.id FROM ${tables.transactionTable} t
       JOIN public.service_payments sp ON sp.transaction_id = t.id AND sp.created_transaction
       WHERE t.user_id = $1 AND t.id <> $2 AND t.amount = $3
         AND t.date BETWEEN $4::timestamptz - make_interval(days => $5) AND $4::timestamptz + make_interval(days => $5)
         AND NOT EXISTS (SELECT 1 FROM ${tables.transactionTable} o WHERE o.possible_duplicate_of = t.id)
       ORDER BY abs(extract(epoch FROM t.date - $4::timestamptz)) LIMIT 1`,
      [row.user_id, row.id, row.amount, row.date, SERVICE_MATCH_DAYS]
    );
    return found.rows[0]?.id ?? null;
  }
  return null;
}

async function flagPossibleDuplicate(run: Run, tables: Tables, row: any): Promise<void> {
  const duplicateOf = await findPossibleDuplicate(run, tables, row);
  if (!duplicateOf) return;
  await run(`UPDATE ${tables.transactionTable} SET possible_duplicate_of = $1 WHERE id = $2`, [
    duplicateOf,
    row.id,
  ]);
}

// ---------------------------------------------------------------------------
// Resumen y comparacion
// ---------------------------------------------------------------------------

// Totales entre dos fechas locales, ambas incluidas. Los pagos de tarjeta no cuentan: las
// compras ya se contaron una por una.
async function summarize(
  userId: string,
  from: string,
  to: string,
  timeZone: string
): Promise<Omit<MonthlySummaryDTO, "month">> {
  const { transactionTable, categoryTable } = await getTables();
  const result = await query(
    `SELECT CASE WHEN t.type IN ('ingreso', 'income') THEN 'ingreso' ELSE 'gasto' END AS kind,
            t.category_id, c.name, c.color, c.icon, c.budget, SUM(t.amount) AS total
     FROM ${transactionTable} t
     LEFT JOIN ${categoryTable} c ON t.category_id = c.id
     WHERE t.user_id = $1
       AND t.type IS DISTINCT FROM 'pago_tarjeta'
       AND t.date >= ($2::date::timestamp AT TIME ZONE $4)
       AND t.date < (($3::date + 1)::timestamp AT TIME ZONE $4)
     GROUP BY 1, t.category_id, c.id
     ORDER BY total DESC`,
    [userId, from, to, timeZone]
  );

  const totalOf = (kind: string) =>
    result.rows.filter((r) => r.kind === kind).reduce((sum, r) => sum + Number(r.total), 0);
  const totalIncome = totalOf("ingreso");
  const totalExpense = totalOf("gasto");

  const categoryBreakdown: CategoryBreakdownDTO[] = result.rows
    .filter((r) => r.kind === "gasto")
    .map((r) => ({
      categoryId: r.category_id ? String(r.category_id) : "uncategorized",
      categoryName: r.name || "Sin categoría",
      categoryColor: r.color || "#8A7FBD",
      categoryIcon: r.icon || "help-circle",
      budget: r.budget !== null && r.budget !== undefined ? Number(r.budget) : null,
      totalAmount: Number(Number(r.total).toFixed(2)),
      percentage:
        totalExpense > 0 ? Number(((Number(r.total) / totalExpense) * 100).toFixed(2)) : 0,
    }));

  return {
    totalIncome: Number(totalIncome.toFixed(2)),
    totalExpense: Number(totalExpense.toFixed(2)),
    netBalance: Number((totalIncome - totalExpense).toFixed(2)),
    categoryBreakdown,
  };
}

// GET /transactions/summary (Resumen mensual)
transactionRoutes.get("/summary", async (c) => {
  const timeZone = requestTimezone(c);
  const month = c.req.query("month") || monthOf(localDate(new Date(), timeZone));
  if (!isMonth(month)) return c.json({ error: "El mes debe tener el formato AAAA-MM" }, 400);

  try {
    const summary: MonthlySummaryDTO = {
      month,
      ...(await summarize(c.get("userId"), `${month}-01`, dayInMonth(month, 31), timeZone)),
    };
    return c.json({ message: "Resumen mensual obtenido correctamente", data: summary });
  } catch (err: any) {
    return failure(c, "Error generando resumen mensual", err);
  }
});

// GET /transactions/compare?month=AAAA-MM&with=AAAA-MM
transactionRoutes.get("/compare", async (c) => {
  const timeZone = requestTimezone(c);
  const today = localDate(new Date(), timeZone);
  const month = c.req.query("month") || monthOf(today);
  const other = c.req.query("with") || (isMonth(month) ? addMonths(month, -1) : "");
  if (!isMonth(month) || !isMonth(other)) {
    return c.json({ error: "Los meses deben tener el formato AAAA-MM" }, 400);
  }

  // Un mes a medias se compara con los mismos dias del otro
  const partial = month === monthOf(today) || other === monthOf(today);
  const lastDay = partial ? Number(today.substring(8, 10)) : 31;

  try {
    const userId = c.get("userId");
    const range = async (m: string) => ({
      month: m,
      ...(await summarize(userId, `${m}-01`, dayInMonth(m, lastDay), timeZone)),
    });
    const current = await range(month);
    const previous = await range(other);

    // null: antes no habia nada con que comparar, la app muestra "Nuevo"
    const change = (now: number, before: number) => ({
      current: now,
      previous: before,
      difference: Number((now - before).toFixed(2)),
      percentage: before > 0 ? Number((((now - before) / before) * 100).toFixed(1)) : null,
    });

    const before = new Map(previous.categoryBreakdown.map((item) => [item.categoryId, item]));
    const now = new Map(current.categoryBreakdown.map((item) => [item.categoryId, item]));
    const categories = [...new Set([...now.keys(), ...before.keys()])]
      .map((id) => {
        const item = (now.get(id) ?? before.get(id))!;
        return {
          categoryId: id,
          categoryName: item.categoryName,
          categoryColor: item.categoryColor,
          ...change(now.get(id)?.totalAmount ?? 0, before.get(id)?.totalAmount ?? 0),
        };
      })
      .sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference));

    return c.json({
      message: "Comparación obtenida correctamente",
      data: {
        month,
        with: other,
        throughDay: partial ? lastDay : null,
        income: change(current.totalIncome, previous.totalIncome),
        expense: change(current.totalExpense, previous.totalExpense),
        balance: {
          current: current.netBalance,
          previous: previous.netBalance,
          difference: Number((current.netBalance - previous.netBalance).toFixed(2)),
        },
        categories,
      },
    });
  } catch (err: any) {
    return failure(c, "Error comparando los meses", err);
  }
});

// ---------------------------------------------------------------------------
// Listado
// ---------------------------------------------------------------------------

const ACCENTS = ["áéíóúüñ", "aeiouun"] as const;
const plain = (sql: string) => `translate(lower(${sql}), '${ACCENTS[0]}', '${ACCENTS[1]}')`;

function decodeCursor(cursor: string): { date: string; id: string } {
  const [date, id] = Buffer.from(cursor, "base64url").toString("utf8").split("|");
  if (!date || !id || !/^\d{4}-\d{2}-\d{2}[ T][\d:.+\-]+$/.test(date) || !/^[\w-]+$/.test(id)) {
    throw new InputError("La página solicitada no es válida");
  }
  return { date, id };
}

// GET /transactions
// Filtros: type, categoryId, cardId, q, month (AAAA-MM), from/to (AAAA-MM-DD, hora local) o
// startDate/endDate (ISO). Paginas con limit y cursor; los totales son de todo el filtro.
transactionRoutes.get("/", async (c) => {
  const userId = c.get("userId");
  const timeZone = requestTimezone(c);
  const q = c.req.query();
  const limit = Math.min(Math.max(Math.trunc(Number(q.limit)) || 50, 1), 200);

  try {
    const tables = await getTables();

    if (q.id) {
      const row = await findTransaction(query, tables, userId, q.id);
      if (!row) return c.json({ error: "Transaccion no encontrada" }, 404);
      return c.json({ message: "Transaccion obtenida correctamente", data: mapTransactionRow(row) });
    }

    const params: any[] = [userId];
    const bind = (value: any) => `$${params.push(value)}`;
    const filters = ["t.user_id = $1"];

    if (q.type) filters.push(`t.type = ${bind(q.type)}`);
    if (q.categoryId === "none") filters.push("t.category_id IS NULL");
    else if (q.categoryId) filters.push(`t.category_id = ${bind(q.categoryId)}`);
    if (q.cardId) filters.push(`t.card_id = ${bind(q.cardId)}`);
    if (q.startDate) filters.push(`t.date >= ${bind(q.startDate)}`);
    if (q.endDate) filters.push(`t.date <= ${bind(q.endDate)}`);
    // Automaticos guardados con el texto completo de la notificacion, antes de la migracion 002
    if (q.legacyAuto) {
      filters.push("(t.is_auto OR t.origin LIKE 'automático%') AND t.original_text IS NULL");
    }

    if (q.month && !isMonth(q.month)) throw new InputError("El mes debe tener el formato AAAA-MM");
    const from = q.month ? `${q.month}-01` : q.from;
    const to = q.month ? dayInMonth(q.month, 31) : q.to;
    if ((from && !isDate(from)) || (to && !isDate(to))) {
      throw new InputError("Las fechas deben tener el formato AAAA-MM-DD");
    }
    if (from) filters.push(`t.date >= (${bind(from)}::date::timestamp AT TIME ZONE ${bind(timeZone)})`);
    if (to) filters.push(`t.date < ((${bind(to)}::date + 1)::timestamp AT TIME ZONE ${bind(timeZone)})`);

    if (q.q?.trim()) {
      const term = q.q
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[\\%_]/g, "\\$&");
      const like = bind(`%${term}%`);
      const fields = ["t.note", "t.title", "t.merchant", "c.name", "cd.banco", "cd.alias"];
      filters.push(`(${fields.map((field) => `${plain(field)} LIKE ${like}`).join(" OR ")})`);
    }

    // Los totales no llevan cursor: describen el filtro completo, no lo que falta por cargar
    let totals = null;
    if (!q.cursor) {
      const sums = await query(
        `SELECT COUNT(*) AS count,
                COALESCE(SUM(t.amount) FILTER (WHERE t.type = 'ingreso'), 0) AS income,
                COALESCE(SUM(t.amount) FILTER (WHERE t.type IS DISTINCT FROM 'ingreso' AND t.type IS DISTINCT FROM 'pago_tarjeta'), 0) AS expense
         FROM ${tables.transactionTable} t
         LEFT JOIN ${tables.categoryTable} c ON t.category_id = c.id
         LEFT JOIN ${tables.cardTable} cd ON t.card_id = cd.id
         WHERE ${filters.join(" AND ")}`,
        params
      );
      const row = sums.rows[0];
      totals = {
        count: Number(row.count),
        income: Number(row.income),
        expense: Number(row.expense),
      };
    } else {
      const cursor = decodeCursor(q.cursor);
      filters.push(`(t.date, t.id) < (${bind(cursor.date)}::timestamptz, ${bind(cursor.id)})`);
    }

    // date::text conserva los microsegundos que se pierden en un Date de JavaScript
    const result = await query(
      `SELECT x.*, x.date::text AS cursor_date FROM (
         ${selectTransactions(tables)}
         WHERE ${filters.join(" AND ")}
         ORDER BY t.date DESC, t.id DESC
         LIMIT ${bind(limit + 1)} OFFSET ${bind(Math.max(Math.trunc(Number(q.offset)) || 0, 0))}
       ) x ORDER BY x.date DESC, x.id DESC`,
      params
    );
    const rows = result.rows.slice(0, limit);
    const last = rows[rows.length - 1];

    return c.json({
      message: "Transacciones obtenidas correctamente",
      data: rows.map(mapTransactionRow),
      nextCursor:
        result.rows.length > limit
          ? Buffer.from(`${last.cursor_date}|${last.id}`).toString("base64url")
          : null,
      totals,
    });
  } catch (err: any) {
    return failure(c, "Error obteniendo transacciones", err);
  }
});

// GET /transactions/:id
transactionRoutes.get("/:id", async (c) => {
  try {
    const row = await findTransaction(query, await getTables(), c.get("userId"), c.req.param("id"));
    if (!row) return c.json({ error: "Transaccion no encontrada" }, 404);
    return c.json({ message: "Transaccion obtenida correctamente", data: mapTransactionRow(row) });
  } catch (err: any) {
    return failure(c, "Error obteniendo transaccion", err);
  }
});

// ---------------------------------------------------------------------------
// Pagos automaticos
// ---------------------------------------------------------------------------

const cardColors: [string, string][] = [
  ["bbva", "#004481"],
  ["lulo", "#A3E635"],
  ["nequi", "#9B51E0"],
  ["google", "#4285F4"],
];

async function resolveCard(
  run: Run,
  { cardTable }: Tables,
  userId: string,
  bankName: string,
  cardLast4: string | null
): Promise<any> {
  if (cardLast4) {
    const found = await run(
      `SELECT * FROM ${cardTable} WHERE user_id = $1 AND (last_4 = $2 OR last4 = $2)
       ORDER BY id LIMIT 1`,
      [userId, cardLast4]
    );
    if (found.rows[0]) return found.rows[0];
  }

  const isGoogle = bankName.toLowerCase().includes("google");
  // Google Pay da los digitos de la tarjeta: si no esta registrada, es otra tarjeta. Un banco
  // puede dar los de la cuenta, asi que se usa la suya, salvo una de credito, cuya deuda
  // cambiaria por un movimiento ajeno.
  if (!(isGoogle && cardLast4)) {
    const found = await run(
      `SELECT * FROM ${cardTable}
       WHERE user_id = $1 AND (LOWER(banco) = LOWER($2) OR LOWER(bankname) = LOWER($2))
         AND ($3::boolean OR type IS DISTINCT FROM 'credito')
       ORDER BY (type = 'credito'), id LIMIT 1`,
      [userId, bankName, !cardLast4]
    );
    if (found.rows[0]) return found.rows[0];
  }

  const color = cardColors.find(([name]) => bankName.toLowerCase().includes(name))?.[1] ?? "#7C3AED";
  const alias = cardLast4 ? `Tarjeta •••• ${cardLast4}` : `Cuenta ${bankName}`;
  const created = await run(
    `INSERT INTO ${cardTable}
       (user_id, banco, bankname, alias, type, last_4, last4, color, linked_google, needs_review)
     VALUES ($1, $2, $2, $3, 'debito', $4, $4, $5, $6, true)
     RETURNING *`,
    [userId, bankName, alias, cardLast4 || "0000", color, isGoogle]
  );
  return created.rows[0];
}

async function resolveCategory(
  run: Run,
  { categoryTable }: Tables,
  userId: string,
  type: string,
  key: string | null,
  isTransfer: boolean
): Promise<any> {
  if (key) {
    const learned = await run(
      `SELECT c.* FROM public.merchant_categories mc
       JOIN ${categoryTable} c ON c.id = mc.category_id
       WHERE mc.user_id = $1 AND mc.merchant_key = $2 AND mc.type = $3`,
      [userId, key, type]
    );
    if (learned.rows[0]) return learned.rows[0];
  }
  // Un comercio desconocido queda sin categoria hasta que el usuario la elija
  if (!isTransfer) return null;

  const name = type === "ingreso" ? "Transferencias recibidas" : "Transferencias";
  const found = await run(
    `SELECT * FROM ${categoryTable}
     WHERE LOWER(name) = LOWER($1) AND (type = $2 OR type IS NULL) AND (user_id = $3 OR user_id IS NULL)
     ORDER BY (user_id IS NOT NULL) DESC, id LIMIT 1`,
    [name, type, userId]
  );
  if (found.rows[0]) return found.rows[0];
  const created = await run(
    `INSERT INTO ${categoryTable} (user_id, name, type, color, icon) VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    type === "ingreso"
      ? [userId, name, type, "#10B981", "arrow-down-left"]
      : [userId, name, type, "#7C3AED", "contactless"]
  );
  return created.rows[0];
}

// Que tarjeta se paga y desde cual. Los digitos pueden ser de cualquiera de las dos; si no se
// reconocen, el usuario elige la tarjeta en la app.
async function resolvePaymentCards(run: Run, { cardTable }: Tables, userId: string, last4: string | null) {
  if (!last4) return { cardId: null, sourceCardId: null };
  const found = await run(
    `SELECT id, type FROM ${cardTable} WHERE user_id = $1 AND (last_4 = $2 OR last4 = $2)
     ORDER BY id LIMIT 1`,
    [userId, last4]
  );
  const card = found.rows[0];
  if (!card) return { cardId: null, sourceCardId: null };
  return card.type === "credito"
    ? { cardId: card.id, sourceCardId: null }
    : { cardId: null, sourceCardId: card.id };
}

const autoTransactionHandler = async (c: Context<AppEnv>) => {
  const userId = c.get("userId");
  const timeZone = requestTimezone(c);
  const body: AutoTransactionDTO = await c.req.json().catch(() => ({} as any));
  const text = (value: unknown): string | null =>
    typeof value === "string" && value.trim() ? value.trim() : null;

  try {
    const amount = parseAmount(body.amount);
    let type = text(body.type)?.toLowerCase() ?? "gasto";
    if (!TYPES.includes(type)) throw new InputError("Tipo de movimiento no válido");

    const bankName = text(body.bankName) ?? "General";
    const origin = text(body.origin) ?? "automático";
    const cardLast4 = /^\d{4}$/.test(text(body.cardLast4) ?? "") ? text(body.cardLast4) : null;
    const originalText = text(body.originalText);
    // Las versiones anteriores de la app mandan en merchant el titulo de la notificacion, que no
    // siempre es un comercio
    const merchant = originalText ? text(body.merchant) : null;
    const key = merchantKey(merchant);
    const note = text(body.note) ?? merchant ?? `Movimiento ${bankName}`;

    let date = new Date();
    if (body.date) {
      const parsed = new Date(body.date);
      if (!isNaN(parsed.getTime())) date = parsed;
    }

    const tables = await getTables();
    const { transactionTable } = tables;

    const outcome = await withTransaction(async (run) => {
      // Google Pay y el banco avisan casi a la vez: sin este turno ambos se insertarian
      await run(`SELECT pg_advisory_xact_lock(hashtext('auto-tx'), hashtext($1))`, [userId]);

      // Un abono a una tarjeta de credito registrada es su pago, salvo que sea una devolucion
      if (type === "ingreso" && originalText && cardLast4 && body.isRefund !== true) {
        const { cardId } = await resolvePaymentCards(run, tables, userId, cardLast4);
        if (cardId) type = "pago_tarjeta";
      }

      const duplicate = await run(
        `SELECT * FROM ${transactionTable}
         WHERE user_id = $1 AND amount = $2 AND type = $3
           AND (is_auto = true OR origin LIKE 'automático%')
           AND date BETWEEN $4::timestamptz - make_interval(mins => $5) AND $4::timestamptz + make_interval(mins => $5)
         ORDER BY date DESC LIMIT 1`,
        [userId, amount, type, date, DEDUP_MINUTES]
      );
      const existing = duplicate.rows[0];

      if (existing) {
        if (type === "pago_tarjeta") {
          const cards = await resolvePaymentCards(run, tables, userId, cardLast4);
          await run(
            `UPDATE ${transactionTable}
             SET card_id = COALESCE(card_id, $1), source_card_id = COALESCE(source_card_id, $2)
             WHERE id = $3`,
            [cards.cardId, cards.sourceCardId, existing.id]
          );
        } else if (merchant && !existing.merchant) {
          // El segundo aviso trae el comercio que faltaba
          const category = await resolveCategory(run, tables, userId, type, key, false);
          await run(
            `UPDATE ${transactionTable}
             SET merchant = $1, merchant_key = $2, note = $1, title = $1,
                 category_id = COALESCE($3, category_id)
             WHERE id = $4`,
            [merchant, key, category?.id ?? null, existing.id]
          );
        }
        return { id: existing.id, created: false };
      }

      let cardId = null;
      let sourceCardId = null;
      let categoryId = null;
      if (type === "pago_tarjeta") {
        ({ cardId, sourceCardId } = await resolvePaymentCards(run, tables, userId, cardLast4));
      } else {
        cardId = (await resolveCard(run, tables, userId, bankName, cardLast4)).id;
        const category = await resolveCategory(run, tables, userId, type, key, body.isTransfer === true);
        categoryId = category?.id ?? null;
      }

      const inserted = await run(
        `INSERT INTO ${transactionTable}
           (user_id, category_id, card_id, source_card_id, type, amount, date, note, title,
            merchant, merchant_key, original_text, origin, is_auto)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, $9, $10, $11, $12, true)
         RETURNING *`,
        [
          userId,
          categoryId,
          cardId,
          sourceCardId,
          type,
          amount,
          date,
          note,
          merchant,
          key,
          originalText,
          origin,
        ]
      );
      await flagPossibleDuplicate(run, tables, inserted.rows[0]);
      return { id: inserted.rows[0].id, created: true };
    });

    const saved = await findTransaction(query, tables, userId, outcome.id);
    const budgetAlert =
      saved.type === "gasto"
        ? await checkBudget(query, userId, saved.category_id, new Date(saved.date), timeZone)
        : null;

    return c.json(
      {
        message: outcome.created
          ? "Transaccion automatica registrada correctamente"
          : "Transaccion ya registrada previamente (deduplicada por pago cruzado NFC/Banco)",
        data: mapTransactionRow(saved),
        budgetAlert,
      },
      outcome.created ? 201 : 200
    );
  } catch (err: any) {
    return failure(c, "Error procesando transaccion automatica", err);
  }
};

transactionRoutes.post("/auto", autoTransactionHandler);

// POST /transactions/cleanup
// Aplica los cambios que el usuario confirmo sobre automaticos antiguos. El texto que tenian
// pasa a original_text, asi que no se pierde nada.
transactionRoutes.post("/cleanup", async (c) => {
  const userId = c.get("userId");
  const body = await c.req.json().catch(() => ({} as any));
  const items: any[] = Array.isArray(body.items) ? body.items : [];
  if (items.length === 0 || items.length > 200) {
    return c.json({ error: "Envía entre 1 y 200 movimientos" }, 400);
  }

  try {
    const tables = await getTables();
    const updated = await withTransaction(async (run) => {
      let count = 0;
      for (const item of items) {
        const note = typeof item?.note === "string" ? item.note.trim() : "";
        if (!item?.id || !note) throw new InputError("Falta el concepto de un movimiento");
        const merchant = typeof item.merchant === "string" ? item.merchant.trim() || null : null;
        const toCardPayment = item.type === "pago_tarjeta";
        const result = await run(
          `UPDATE ${tables.transactionTable}
           SET original_text = COALESCE(note, title, ''), note = $1, title = $1,
               merchant = $2, merchant_key = $3,
               type = CASE WHEN $4 THEN 'pago_tarjeta' ELSE type END,
               category_id = CASE WHEN $4 THEN NULL ELSE category_id END
           WHERE id = $5 AND user_id = $6 AND original_text IS NULL
             AND (is_auto OR origin LIKE 'automático%')
           RETURNING *`,
          [note, merchant, merchantKey(merchant), toCardPayment, item.id, userId]
        );
        const row = result.rows[0];
        if (!row) continue;
        count += 1;
        if (toCardPayment && row.card_id) {
          // Al importarlo se guardo la tarjeta del aviso, que puede ser la cuenta de origen
          await run(
            `UPDATE ${tables.transactionTable} t
             SET card_id = NULL, source_card_id = cd.id
             FROM ${tables.cardTable} cd
             WHERE t.id = $1 AND cd.id = t.card_id AND cd.type IS DISTINCT FROM 'credito'`,
            [row.id]
          );
        }
      }
      return count;
    });
    return c.json({ message: "Movimientos actualizados", updated });
  } catch (err: any) {
    return failure(c, "Error actualizando los movimientos", err);
  }
});

// ---------------------------------------------------------------------------
// Crear, editar y borrar
// ---------------------------------------------------------------------------

// POST /transactions
transactionRoutes.post("/", async (c) => {
  const userId = c.get("userId");
  const timeZone = requestTimezone(c);
  const body: CreateTransactionDTO = await c.req.json().catch(() => ({} as any));

  try {
    const amount = parseAmount(body.amount);
    const type = body.type ?? "gasto";
    if (!TYPES.includes(type)) throw new InputError("Tipo de movimiento no válido");
    const isPayment = type === "pago_tarjeta";
    const cardId = body.cardId ?? body.card_id ?? null;
    const sourceCardId = isPayment ? body.sourceCardId ?? null : null;
    const categoryId = isPayment ? null : body.categoryId ?? body.category_id ?? null;
    const note = body.note ?? body.title ?? null;
    const installments = type === "gasto" ? parseInstallments(body.installments ?? 1) : 1;
    const date = body.date ? parseDate(body.date, timeZone) : new Date();
    if (isPayment && !cardId) throw new InputError("Elige la tarjeta que pagaste");
    if (isPayment && String(cardId) === String(sourceCardId)) {
      throw new InputError("La cuenta de origen debe ser distinta de la tarjeta pagada");
    }

    const tables = await getTables();
    const id = await withTransaction(async (run) => {
      await assertOwned(run, userId, { categoryId, cardIds: [cardId, sourceCardId] });
      const inserted = await run(
        `INSERT INTO ${tables.transactionTable}
           (user_id, category_id, card_id, source_card_id, type, amount, date, note, title,
            installments, origin, is_auto)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, $9, 'manual', false)
         RETURNING *`,
        [userId, categoryId, cardId, sourceCardId, type, amount, date, note, installments]
      );
      await flagPossibleDuplicate(run, tables, inserted.rows[0]);
      return inserted.rows[0].id;
    });

    const saved = await findTransaction(query, tables, userId, id);
    return c.json(
      {
        message: "Transaccion guardada exitosamente",
        data: mapTransactionRow(saved),
        budgetAlert:
          type === "gasto" ? await checkBudget(query, userId, categoryId, date, timeZone) : null,
      },
      201
    );
  } catch (err: any) {
    return failure(c, "Error creando transaccion", err);
  }
});

// PUT /transactions / PUT /transactions/:id
const updateHandler = async (c: Context<AppEnv>) => {
  const userId = c.get("userId");
  const timeZone = requestTimezone(c);
  const body: UpdateTransactionDTO & { id?: string | number } = await c.req
    .json()
    .catch(() => ({} as any));
  const id = c.req.param("id") || body.id;
  if (!id) return c.json({ error: "Falta el id de la transaccion" }, 400);

  try {
    const tables = await getTables();
    const { transactionTable } = tables;

    const result = await withTransaction(async (run) => {
      const found = await run(
        `SELECT * FROM ${transactionTable} WHERE id = $1 AND user_id = $2 FOR UPDATE`,
        [id, userId]
      );
      const before = found.rows[0];
      if (!before) return null;

      const pick = <T>(value: T | undefined, current: any): any =>
        value !== undefined ? value : current;
      const type = pick(body.type, before.type) || "gasto";
      if (!TYPES.includes(type)) throw new InputError("Tipo de movimiento no válido");
      const isPayment = type === "pago_tarjeta";

      const amount = body.amount === undefined ? before.amount : parseAmount(body.amount);
      const note = pick(body.note !== undefined ? body.note : body.title, before.note);
      const cardId = pick(body.cardId !== undefined ? body.cardId : body.card_id, before.card_id);
      const sourceCardId = isPayment ? pick(body.sourceCardId, before.source_card_id) : null;
      const categoryId = isPayment
        ? null
        : pick(body.categoryId !== undefined ? body.categoryId : body.category_id, before.category_id);
      const installments =
        type === "gasto" ? parseInstallments(body.installments ?? before.installments ?? 1) : 1;
      const date =
        body.date && new Date(body.date).getTime() !== new Date(before.date).getTime()
          ? parseDate(body.date, timeZone)
          : before.date;
      if (isPayment && cardId && String(cardId) === String(sourceCardId)) {
        throw new InputError("La cuenta de origen debe ser distinta de la tarjeta pagada");
      }
      await assertOwned(run, userId, { categoryId, cardIds: [cardId, sourceCardId] });

      // origin e is_auto no se tocan: editar un pago automatico no lo vuelve manual
      const updated = await run(
        `UPDATE ${transactionTable}
         SET amount = $1, type = $2, category_id = $3, card_id = $4, source_card_id = $5,
             note = $6, title = $6, installments = $7, date = $8,
             possible_duplicate_of = CASE WHEN type = $2 AND amount = $1 THEN possible_duplicate_of END
         WHERE id = $9
         RETURNING *`,
        [amount, type, categoryId, cardId, sourceCardId, note, installments, date, before.id]
      );
      const after = updated.rows[0];

      // Recordar la categoria del comercio y contar a que otros movimientos se podria aplicar
      let similarCount = 0;
      const categoryChanged = String(after.category_id ?? "") !== String(before.category_id ?? "");
      if (categoryChanged && after.category_id && after.merchant_key && isAutomatic(after)) {
        await run(
          `INSERT INTO public.merchant_categories (user_id, merchant_key, type, category_id)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (user_id, merchant_key, type)
           DO UPDATE SET category_id = EXCLUDED.category_id, updated_at = now()`,
          [userId, after.merchant_key, after.type, after.category_id]
        );
        const similar = await run(
          `SELECT COUNT(*) AS count FROM ${transactionTable}
           WHERE user_id = $1 AND merchant_key = $2 AND type = $3 AND id <> $4
             AND category_id IS DISTINCT FROM $5`,
          [userId, after.merchant_key, after.type, after.id, after.category_id]
        );
        similarCount = Number(similar.rows[0].count);
      }
      return { after, similarCount };
    });

    if (!result) return c.json({ error: "Transaccion no encontrada" }, 404);
    const { after, similarCount } = result;
    return c.json({
      message: "Transaccion actualizada exitosamente",
      data: mapTransactionRow(await findTransaction(query, tables, userId, after.id)),
      similarCount,
      budgetAlert:
        after.type === "gasto"
          ? await checkBudget(query, userId, after.category_id, new Date(after.date), timeZone)
          : null,
    });
  } catch (err: any) {
    return failure(c, "Error actualizando transaccion", err);
  }
};

transactionRoutes.put("/:id", updateHandler);
transactionRoutes.put("/", updateHandler);

// POST /transactions/:id/apply-category: lleva su categoria a los demas del mismo comercio
transactionRoutes.post("/:id/apply-category", async (c) => {
  const userId = c.get("userId");
  try {
    const { transactionTable } = await getTables();
    const result = await query(
      `UPDATE ${transactionTable} t SET category_id = s.category_id
       FROM ${transactionTable} s
       WHERE s.id = $1 AND s.user_id = $2 AND s.merchant_key IS NOT NULL AND s.category_id IS NOT NULL
         AND t.user_id = s.user_id AND t.merchant_key = s.merchant_key AND t.type = s.type
         AND t.category_id IS DISTINCT FROM s.category_id`,
      [c.req.param("id"), userId]
    );
    return c.json({ message: "Categoría aplicada", updated: result.rowCount ?? 0 });
  } catch (err: any) {
    return failure(c, "Error aplicando la categoría", err);
  }
});

// POST /transactions/:id/duplicate { same: boolean }: respuesta a "¿es el mismo pago?"
transactionRoutes.post("/:id/duplicate", async (c) => {
  const userId = c.get("userId");
  const body = await c.req.json().catch(() => ({} as any));
  if (typeof body.same !== "boolean") return c.json({ error: "Falta indicar si es el mismo pago" }, 400);

  try {
    const { transactionTable } = await getTables();
    const keptId = await withTransaction(async (run) => {
      const found = await run(
        `SELECT * FROM ${transactionTable} WHERE id = $1 AND user_id = $2 FOR UPDATE`,
        [c.req.param("id"), userId]
      );
      const row = found.rows[0];
      if (!row?.possible_duplicate_of) return null;

      if (!body.same) {
        await run(`UPDATE ${transactionTable} SET possible_duplicate_of = NULL WHERE id = $1`, [row.id]);
        return row.id;
      }

      const other = (
        await run(`SELECT * FROM ${transactionTable} WHERE id = $1 AND user_id = $2 FOR UPDATE`, [
          row.possible_duplicate_of,
          userId,
        ])
      ).rows[0];

      if (row.type === "pago_tarjeta") {
        await run(
          `UPDATE ${transactionTable}
           SET card_id = COALESCE(card_id, $1), source_card_id = COALESCE(source_card_id, $2)
           WHERE id = $3`,
          [row.card_id, row.source_card_id, other.id]
        );
        await run(`DELETE FROM ${transactionTable} WHERE id = $1`, [row.id]);
        return other.id;
      }

      // Pago de servicio: se conserva el del banco, que sabe la tarjeta, y el servicio pasa a el
      await run(
        `UPDATE public.service_payments SET transaction_id = $1, created_transaction = false
         WHERE transaction_id = $2 AND user_id = $3`,
        [row.id, other.id, userId]
      );
      await run(
        `UPDATE ${transactionTable}
         SET possible_duplicate_of = NULL, category_id = COALESCE($1, category_id)
         WHERE id = $2`,
        [other.category_id, row.id]
      );
      await run(`DELETE FROM ${transactionTable} WHERE id = $1`, [other.id]);
      return row.id;
    });

    if (!keptId) return c.json({ error: "Este movimiento ya no tiene un posible duplicado" }, 404);
    return c.json({ message: "Listo", id: String(keptId) });
  } catch (err: any) {
    return failure(c, "Error resolviendo el posible duplicado", err);
  }
});

// DELETE /transactions / DELETE /transactions/:id
const deleteHandler = async (c: Context<AppEnv>) => {
  const userId = c.get("userId");
  const body = await c.req.json().catch(() => ({} as any));
  const id = c.req.param("id") || body.id || c.req.query("id");
  if (!id) return c.json({ error: "Falta el id de la transaccion" }, 400);

  try {
    const { transactionTable } = await getTables();
    const result = await query(
      `DELETE FROM ${transactionTable} WHERE id = $1 AND user_id = $2 RETURNING id;`,
      [id, userId]
    );
    if (result.rows.length === 0) return c.json({ error: "Transaccion no encontrada" }, 404);
    return c.json({ message: "Transaccion eliminada correctamente" });
  } catch (err: any) {
    return failure(c, "Error eliminando transaccion", err);
  }
};

transactionRoutes.delete("/:id", deleteHandler);
transactionRoutes.delete("/", deleteHandler);
