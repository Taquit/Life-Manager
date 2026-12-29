import { Hono } from "hono";
import type { Context } from "hono";
import { query, getTables, withTransaction, Run } from "../db";
import { authMiddleware } from "../middleware/auth";
import { checkBudget } from "../lib/budgetAlerts";
import { InputError, failure } from "../lib/errors";
import { isDate, isMonth, localDate, monthOf, requestTimezone } from "../lib/dates";
import { ScheduledService, serviceStatus } from "../lib/serviceSchedule";
import { ServiceDTO, AppEnv } from "../types";

export const serviceRoutes = new Hono<AppEnv>();

serviceRoutes.use("*", authMiddleware);

const MATCH_DAYS = 5;

interface PaymentRow {
  period: string; // YYYY-MM
  status: "pagado" | "omitido";
  amount: number | null;
  transactionId: string | null;
}

const scheduleOf = (row: any): ScheduledService => ({
  payDay: row.pay_day === null || row.pay_day === undefined ? null : Number(row.pay_day),
  dueDate: row.due_date_text ?? null,
  startPeriod: row.start_month,
  frequencyMonths: Number(row.frequency_months),
});

function mapServiceRow(row: any, today: string): ServiceDTO {
  const payments: PaymentRow[] = row.payments ?? [];
  const schedule = scheduleOf(row);
  const status = serviceStatus(schedule, new Set(payments.map((p) => p.period)), today);
  const current = payments.find((p) => p.period === status.currentPeriod);
  return {
    id: String(row.id),
    userId: row.user_id,
    categoryId: row.category_id ? String(row.category_id) : null,
    name: row.name,
    amount: Number(row.amount),
    dueDate: schedule.dueDate,
    payDay: schedule.payDay,
    frequencyMonths: schedule.frequencyMonths,
    startPeriod: schedule.startPeriod,
    categoryName: row.category_name ?? null,
    ...status,
    currentPayment: current ?? null,
  };
}

async function fetchServices(run: Run, userId: string, id?: string | number): Promise<any[]> {
  const { serviceTable, categoryTable } = await getTables();
  const result = await run(
    `SELECT s.*, c.name AS category_name,
            to_char(s.due_date, 'YYYY-MM-DD') AS due_date_text,
            to_char(s.start_period, 'YYYY-MM') AS start_month,
            (SELECT json_agg(json_build_object(
                      'period', to_char(p.period, 'YYYY-MM'), 'status', p.status,
                      'amount', p.amount, 'transactionId', p.transaction_id::text))
             FROM public.service_payments p WHERE p.service_id = s.id) AS payments
     FROM ${serviceTable} s
     LEFT JOIN ${categoryTable} c ON s.category_id = c.id
     WHERE s.user_id = $1 AND ($2::bigint IS NULL OR s.id = $2::bigint)
     ORDER BY s.id`,
    [userId, id ?? null]
  );
  return result.rows;
}

// Bloquea el servicio: dos pagos simultaneos se resuelven uno tras otro
async function lockService(run: Run, userId: string, id: string | number, today: string) {
  const { serviceTable } = await getTables();
  const locked = await run(
    `SELECT id FROM ${serviceTable} WHERE id = $1 AND user_id = $2 FOR UPDATE`,
    [id, userId]
  );
  if (locked.rows.length === 0) return null;
  const [row] = await fetchServices(run, userId, id);
  return { row, service: mapServiceRow(row, today) };
}

const localToday = (c: Context<AppEnv>) => localDate(new Date(), requestTimezone(c));

// GET /services?state=pendiente|pagado  (pendiente incluye los vencidos)
serviceRoutes.get("/", async (c) => {
  const state = c.req.query("state")?.toLowerCase();
  try {
    const today = localToday(c);
    const services = (await fetchServices(query, c.get("userId"))).map((row) =>
      mapServiceRow(row, today)
    );
    const matches = (service: ServiceDTO) => {
      if (state === "pendiente") return service.state === "pendiente" || service.state === "vencido";
      if (state === "pagado" || state === "vencido") return service.state === state;
      return true;
    };
    const dueOf = (service: ServiceDTO) =>
      service.pendingPeriods[0]?.dueDate ?? service.next?.dueDate ?? "9999";
    const data = services.filter(matches).sort((a, b) => dueOf(a).localeCompare(dueOf(b)));
    return c.json({ message: "Servicios obtenidos correctamente", data });
  } catch (err: any) {
    return failure(c, "Error obteniendo servicios", err);
  }
});

// GET /services/:id
serviceRoutes.get("/:id", async (c) => {
  try {
    const [row] = await fetchServices(query, c.get("userId"), c.req.param("id"));
    if (!row) return c.json({ error: "Servicio no encontrado" }, 404);
    return c.json({ message: "Servicio obtenido correctamente", data: mapServiceRow(row, localToday(c)) });
  } catch (err: any) {
    return failure(c, "Error obteniendo servicio", err);
  }
});

// Lee del cuerpo solo los campos presentes, ya validados
function parseFields(body: any) {
  const fields: Record<string, any> = {};
  const has = (...names: string[]) => names.find((name) => body[name] !== undefined);

  if (has("name")) {
    fields.name = typeof body.name === "string" ? body.name.trim() : "";
    if (!fields.name) throw new InputError("El nombre del servicio es obligatorio");
  }
  if (has("amount")) {
    fields.amount = Number(body.amount);
    if (!(fields.amount > 0)) throw new InputError("El monto debe ser un número mayor a 0");
  }
  const category = has("categoryId", "category_id");
  if (category) fields.category_id = body[category];
  const due = has("dueDate", "due_date");
  if (due) {
    fields.due_date = body[due] || null;
    if (fields.due_date && !isDate(fields.due_date)) {
      throw new InputError("La fecha de vencimiento debe tener el formato AAAA-MM-DD");
    }
  }
  const day = has("payDay", "pay_day");
  if (day) {
    fields.pay_day = body[day] === null || body[day] === "" ? null : Number(body[day]);
    if (fields.pay_day !== null && !(Number.isInteger(fields.pay_day) && fields.pay_day >= 1 && fields.pay_day <= 31)) {
      throw new InputError("El día de pago debe ser un número entre 1 y 31");
    }
  }
  if (has("frequencyMonths")) {
    fields.frequency_months = Number(body.frequencyMonths);
    if (!Number.isInteger(fields.frequency_months) || fields.frequency_months < 1 || fields.frequency_months > 12) {
      throw new InputError("La periodicidad debe ser de 1 a 12 meses");
    }
  }
  if (has("startPeriod")) {
    if (!isMonth(body.startPeriod)) throw new InputError("El primer mes de pago no es válido");
    fields.start_period = `${body.startPeriod}-01`;
  }
  return fields;
}

async function assertCategory(run: Run, userId: string, categoryId: any) {
  if (!categoryId) return;
  const { categoryTable } = await getTables();
  const found = await run(
    `SELECT 1 FROM ${categoryTable} WHERE id = $1 AND (user_id = $2 OR user_id IS NULL)`,
    [categoryId, userId]
  );
  if (found.rows.length === 0) throw new InputError("La categoría no existe");
}

// POST /services
serviceRoutes.post("/", async (c) => {
  const userId = c.get("userId");
  const body = await c.req.json().catch(() => ({} as any));
  try {
    const today = localToday(c);
    const fields = parseFields(body);
    if (!fields.name || !fields.amount) {
      throw new InputError("Faltan datos obligatorios: nombre y monto");
    }
    fields.start_period ??= `${monthOf(today)}-01`;
    if (fields.start_period < `${monthOf(today)}-01`) {
      throw new InputError("El primer mes de pago no puede ser anterior al actual");
    }
    await assertCategory(query, userId, fields.category_id);

    const { serviceTable } = await getTables();
    const columns = Object.keys(fields);
    const inserted = await query(
      `INSERT INTO ${serviceTable} (user_id, state, ${columns.join(", ")})
       VALUES ($1, 'pendiente', ${columns.map((_, i) => `$${i + 2}`).join(", ")}) RETURNING id`,
      [userId, ...columns.map((name) => fields[name])]
    );
    const [row] = await fetchServices(query, userId, inserted.rows[0].id);
    return c.json({ message: "Servicio creado exitosamente", data: mapServiceRow(row, today) }, 201);
  } catch (err: any) {
    return failure(c, "Error creando servicio", err);
  }
});

// GET /services/:id/matches?amount= : gastos que podrian ser este pago ya registrado
serviceRoutes.get("/:id/matches", async (c) => {
  const userId = c.get("userId");
  const amount = Number(c.req.query("amount"));
  if (!(amount > 0)) return c.json({ error: "Falta el monto" }, 400);
  try {
    const { transactionTable } = await getTables();
    const result = await query(
      `SELECT t.id, t.amount, t.date, COALESCE(t.note, t.title) AS note
       FROM ${transactionTable} t
       WHERE t.user_id = $1 AND t.type = 'gasto' AND t.amount = $2
         AND t.date BETWEEN now() - make_interval(days => $3) AND now() + make_interval(days => $3)
         AND NOT EXISTS (SELECT 1 FROM public.service_payments sp WHERE sp.transaction_id = t.id)
       ORDER BY t.date DESC LIMIT 5`,
      [userId, amount, MATCH_DAYS]
    );
    return c.json({
      data: result.rows.map((row) => ({
        id: String(row.id),
        amount: Number(row.amount),
        date: new Date(row.date).toISOString(),
        note: row.note,
      })),
    });
  } catch (err: any) {
    return failure(c, "Error buscando gastos parecidos", err);
  }
});

// Periodo sobre el que se actua: el indicado o el mas antiguo sin pagar
function choosePeriod(service: ServiceDTO, requested: unknown): string {
  const payable = [...service.pendingPeriods, ...(service.next ? [service.next] : [])];
  if (requested !== undefined && requested !== null) {
    if (!payable.some((p) => p.period === requested)) {
      throw new InputError("Ese período ya está pagado o no corresponde a este servicio");
    }
    return requested as string;
  }
  const oldest = service.pendingPeriods[0] ?? (service.state === "programado" ? service.next : null);
  if (!oldest) throw new InputError("Este servicio ya está pagado");
  return oldest.period;
}

// PUT /services/:id/pay { period?, amount?, transactionId? }
// Con transactionId enlaza un gasto que ya existe; sin el, crea uno.
serviceRoutes.put("/:id/pay", async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");
  const timeZone = requestTimezone(c);
  const body = await c.req.json().catch(() => ({} as any));

  try {
    const today = localToday(c);
    const { transactionTable } = await getTables();
    const paid = await withTransaction(async (run) => {
      const locked = await lockService(run, userId, id, today);
      if (!locked) return null;
      const { service } = locked;
      const period = choosePeriod(service, body.period);

      let transactionId = body.transactionId ?? null;
      let amount = body.amount === undefined ? service.amount : Number(body.amount);
      if (!(amount > 0)) throw new InputError("El monto debe ser un número mayor a 0");

      const linked = Boolean(transactionId);
      if (linked) {
        const found = await run(
          `SELECT t.amount FROM ${transactionTable} t
           WHERE t.id = $1 AND t.user_id = $2 AND t.type = 'gasto'
             AND NOT EXISTS (SELECT 1 FROM public.service_payments sp WHERE sp.transaction_id = t.id)`,
          [transactionId, userId]
        );
        if (found.rows.length === 0) throw new InputError("Ese gasto no existe o ya paga otro servicio");
        amount = Number(found.rows[0].amount);
        if (service.categoryId) {
          await run(
            `UPDATE ${transactionTable} SET category_id = COALESCE(category_id, $1) WHERE id = $2`,
            [service.categoryId, transactionId]
          );
        }
      } else {
        const inserted = await run(
          `INSERT INTO ${transactionTable}
             (user_id, category_id, type, amount, date, note, title, origin, is_auto)
           VALUES ($1, $2, 'gasto', $3, now(), $4, $4, 'manual', false)
           RETURNING id`,
          [userId, service.categoryId, amount, `Pago de servicio: ${service.name}`]
        );
        transactionId = inserted.rows[0].id;
      }

      await run(
        `INSERT INTO public.service_payments
           (user_id, service_id, period, status, amount, transaction_id, created_transaction)
         VALUES ($1, $2, $3::date, 'pagado', $4, $5, $6)`,
        [userId, id, `${period}-01`, amount, transactionId, !linked]
      );
      return { transactionId, amount, categoryId: service.categoryId };
    });
    if (!paid) return c.json({ error: "Servicio no encontrado" }, 404);

    const [row] = await fetchServices(query, userId, id);
    return c.json({
      message: "Servicio pagado",
      data: mapServiceRow(row, today),
      transaction: { id: String(paid.transactionId), amount: paid.amount, type: "gasto" },
      budgetAlert: await checkBudget(query, userId, paid.categoryId, new Date(), timeZone),
    });
  } catch (err: any) {
    return failure(c, "Error registrando el pago", err);
  }
});

// POST /services/:id/skip { period? }: el periodo deja de estar pendiente sin crear un gasto
serviceRoutes.post("/:id/skip", async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");
  const body = await c.req.json().catch(() => ({} as any));
  try {
    const today = localToday(c);
    const service = await withTransaction(async (run) => {
      const locked = await lockService(run, userId, id, today);
      if (!locked) return null;
      await run(
        `INSERT INTO public.service_payments (user_id, service_id, period, status)
         VALUES ($1, $2, $3::date, 'omitido')`,
        [userId, id, `${choosePeriod(locked.service, body.period)}-01`]
      );
      const [row] = await fetchServices(run, userId, id);
      return mapServiceRow(row, today);
    });
    if (!service) return c.json({ error: "Servicio no encontrado" }, 404);
    return c.json({ message: "Período omitido", data: service });
  } catch (err: any) {
    return failure(c, "Error omitiendo el período", err);
  }
});

// DELETE /services/:id/pay?period=AAAA-MM: deshace el pago. Borra el gasto solo si lo creo la app.
serviceRoutes.delete("/:id/pay", async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");
  try {
    const today = localToday(c);
    const { transactionTable } = await getTables();
    const service = await withTransaction(async (run) => {
      const locked = await lockService(run, userId, id, today);
      if (!locked) return null;
      const period = c.req.query("period") ?? locked.service.currentPeriod;
      if (!isMonth(period)) throw new InputError("El período no es válido");
      const removed = await run(
        `DELETE FROM public.service_payments WHERE service_id = $1 AND user_id = $2 AND period = $3::date
         RETURNING transaction_id, created_transaction`,
        [id, userId, `${period}-01`]
      );
      const payment = removed.rows[0];
      if (!payment) throw new InputError("Ese período no está pagado");
      if (payment.created_transaction && payment.transaction_id) {
        await run(`DELETE FROM ${transactionTable} WHERE id = $1 AND user_id = $2`, [
          payment.transaction_id,
          userId,
        ]);
      }
      const [row] = await fetchServices(run, userId, id);
      return mapServiceRow(row, today);
    });
    if (!service) return c.json({ error: "Servicio no encontrado" }, 404);
    return c.json({ message: "Pago deshecho", data: service });
  } catch (err: any) {
    return failure(c, "Error deshaciendo el pago", err);
  }
});

// PUT /services/:id
const updateServiceHandler = async (c: Context<AppEnv>) => {
  const userId = c.get("userId");
  const body = await c.req.json().catch(() => ({} as any));
  const id = c.req.param("id") || body.id;
  if (!id) return c.json({ error: "Falta el id del servicio" }, 400);

  try {
    const today = localToday(c);
    const { serviceTable } = await getTables();
    const service = await withTransaction(async (run) => {
      const locked = await lockService(run, userId, id, today);
      if (!locked) return null;
      const before = locked.service;
      const fields = parseFields(body);
      await assertCategory(run, userId, fields.category_id);

      const nextPayDay = fields.pay_day !== undefined ? fields.pay_day : before.payDay;
      const rescheduled =
        (fields.frequency_months !== undefined && fields.frequency_months !== before.frequencyMonths) ||
        (fields.start_period !== undefined && fields.start_period !== `${before.startPeriod}-01`) ||
        (nextPayDay === null) !== (before.payDay === null);
      if (rescheduled) {
        // Con otro calendario, lo vencido del anterior dejaria de verse
        if (before.pendingPeriods.some((p) => p.overdue)) {
          throw new InputError("Paga u omite lo vencido antes de cambiar la periodicidad");
        }
        fields.start_period ??= `${monthOf(today)}-01`;
        if (fields.start_period < `${monthOf(today)}-01`) {
          throw new InputError("El próximo mes de pago no puede ser anterior al actual");
        }
      }

      const columns = Object.keys(fields);
      if (columns.length > 0) {
        await run(
          `UPDATE ${serviceTable} SET ${columns.map((name, i) => `${name} = $${i + 3}`).join(", ")}
           WHERE id = $1 AND user_id = $2`,
          [id, userId, ...columns.map((name) => fields[name])]
        );
      }
      const [row] = await fetchServices(run, userId, id);
      return mapServiceRow(row, today);
    });
    if (!service) return c.json({ error: "Servicio no encontrado" }, 404);
    return c.json({ message: "Servicio actualizado correctamente", data: service });
  } catch (err: any) {
    return failure(c, "Error actualizando servicio", err);
  }
};

serviceRoutes.put("/:id", updateServiceHandler);
serviceRoutes.put("/", updateServiceHandler);

// DELETE /services/:id: los gastos ya registrados se conservan
const deleteServiceHandler = async (c: Context<AppEnv>) => {
  const userId = c.get("userId");
  const body = await c.req.json().catch(() => ({} as any));
  const id = c.req.param("id") || body.id || c.req.query("id");
  if (!id) return c.json({ error: "Falta el id del servicio" }, 400);

  try {
    const { serviceTable } = await getTables();
    const result = await query(
      `DELETE FROM ${serviceTable} WHERE id = $1 AND user_id = $2 RETURNING id;`,
      [id, userId]
    );
    if (result.rows.length === 0) return c.json({ error: "Servicio no encontrado" }, 404);
    return c.json({ message: "Servicio eliminado correctamente", id: String(result.rows[0].id) });
  } catch (err: any) {
    return failure(c, "Error eliminando servicio", err);
  }
};

serviceRoutes.delete("/:id", deleteServiceHandler);
serviceRoutes.delete("/", deleteServiceHandler);
