// Pruebas de la API contra un PostgreSQL local con el esquema real y las migraciones.
// Requiere TEST_DATABASE_URL apuntando a una base VACIA con SSL (ver README).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, after, test } from "node:test";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error("Falta TEST_DATABASE_URL");
process.env.SST_RESOURCE_App = JSON.stringify({ name: "test", stage: "test" });
process.env.SST_RESOURCE_DATABASE_URL = JSON.stringify({ value: url });
process.env.SST_RESOURCE_JWT_SECRET = JSON.stringify({ value: "test-secret" });

let handler: typeof import("../src/index").handler;
let db: typeof import("../src/db");
const TZ = "America/Mexico_City";

type User = { id: string; token: string; email: string };

async function call(user: User | null, method: string, path: string, body?: any, timeZone = TZ) {
  const [rawPath, rawQueryString = ""] = path.split("?");
  const res: any = await handler({
    version: "2.0", rawPath, rawQueryString, routeKey: "$default", isBase64Encoded: false,
    headers: {
      host: "x", "content-type": "application/json", "x-timezone": timeZone,
      ...(user ? { authorization: `Bearer ${user.token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    requestContext: { http: { method, path: rawPath }, domainName: "x" },
  });
  return { status: res.statusCode, ...JSON.parse(res.body) };
}

async function newUser(): Promise<User> {
  const email = `${randomUUID()}@test.mx`;
  await call(null, "POST", "/user", { name: "Prueba", email, password: "secreta123" });
  const login = await call(null, "POST", "/user/login", { email, password: "secreta123" });
  return { id: login.user.id, token: login.token, email };
}

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
const month = () => today().substring(0, 7);
const auto = (user: User, extra: any) =>
  call(user, "POST", "/transactions/auto", {
    amount: 100, type: "gasto", bankName: "BBVA", note: "x", originalText: "texto", origin: "automático_bbva", ...extra,
  });
const minutesAgo = (n: number) => new Date(Date.now() - n * 60000).toISOString();

before(async () => {
  db = await import("../src/db");
  for (const file of ["test/schema_base.sql", "migrations/001_servicios_y_relaciones.sql", "migrations/002_mejoras.sql"]) {
    await db.query(readFileSync(join(__dirname, "..", file), "utf8"));
  }
  ({ handler } = await import("../src/index"));
});
after(() => db.getPool().end());

test("1: recuerda la categoria del comercio y la aplica a los demas", async () => {
  const u = await newUser();
  const cat = (await call(u, "POST", "/category", { name: "Tienda", color: "#fff" })).data;
  const first = await auto(u, { merchant: "OXXO 1234", note: "OXXO 1234", amount: 10 });
  assert.equal(first.status, 201);
  assert.equal(first.data.categoryId, null);
  assert.equal(first.data.note, "OXXO 1234");
  assert.equal(first.data.originalText, "texto");
  await auto(u, { merchant: "Oxxo 77", note: "Oxxo 77", amount: 11 });

  const edited = await call(u, "PUT", `/transactions/${first.data.id}`, { categoryId: cat.id });
  assert.equal(edited.similarCount, 1);
  assert.equal(edited.data.isAuto, true);
  assert.equal(edited.data.origin, "automático_bbva");
  assert.equal((await call(u, "POST", `/transactions/${first.data.id}/apply-category`)).updated, 1);
  assert.equal((await auto(u, { merchant: "oxxo", note: "oxxo", amount: 12 })).data.categoryId, cat.id);
  // Un ingreso del mismo comercio no hereda la categoria de gasto
  assert.equal((await auto(u, { merchant: "oxxo", note: "oxxo", amount: 13, type: "ingreso" })).data.categoryId, null);
  assert.equal((await auto(u, { note: "Transferencia", amount: 14, isTransfer: true })).data.categoryName, "Transferencias");
});

test("1: duplicado en 2 minutos conserva el comercio, tambien a la vez", async () => {
  const u = await newUser();
  const [a, b] = await Promise.all([
    auto(u, { note: "Cargo BBVA", merchant: null }),
    auto(u, { bankName: "Google Pay", merchant: "Liverpool", note: "Liverpool", cardLast4: "6102" }),
  ]);
  assert.equal(a.data.id, b.data.id);
  const list = await call(u, "GET", "/transactions");
  assert.equal(list.totals.count, 1);
  assert.equal(list.data[0].note, "Liverpool");
  assert.equal((await auto(u, { date: minutesAgo(3) })).status, 201);
});

test("2: pagar, deshacer, omitir y no duplicar", async () => {
  const u = await newUser();
  const luz = (await call(u, "POST", "/services", { name: "Luz", amount: 300, payDay: 1, frequencyMonths: 2 })).data;
  assert.equal(luz.frequencyMonths, 2);
  assert.equal(luz.pendingPeriods.length, 1);

  const [p1, p2] = await Promise.all([
    call(u, "PUT", `/services/${luz.id}/pay`, { amount: 350 }),
    call(u, "PUT", `/services/${luz.id}/pay`, { amount: 350 }),
  ]);
  assert.deepEqual([p1.status, p2.status].sort(), [200, 400]);
  let list = await call(u, "GET", "/transactions");
  assert.equal(list.totals.count, 1);
  assert.equal(list.totals.expense, 350);
  assert.equal((await call(u, "GET", `/services/${luz.id}`)).data.state, "pagado");
  assert.equal((await call(u, "GET", `/services/${luz.id}`)).data.amount, 300);

  assert.equal((await call(u, "DELETE", `/services/${luz.id}/pay`)).status, 200);
  assert.equal((await call(u, "GET", "/transactions")).totals.count, 0);

  // Enlazar un gasto existente y deshacer lo conserva
  const bank = (await auto(u, { amount: 300 })).data;
  const matches = await call(u, "GET", `/services/${luz.id}/matches?amount=300`);
  assert.deepEqual(matches.data.map((m: any) => m.id), [bank.id]);
  assert.equal((await call(u, "PUT", `/services/${luz.id}/pay`, { transactionId: bank.id })).status, 200);
  assert.equal((await call(u, "GET", "/transactions")).totals.count, 1);
  await call(u, "DELETE", `/services/${luz.id}/pay`);
  assert.equal((await call(u, "GET", "/transactions")).totals.count, 1);

  assert.equal((await call(u, "POST", `/services/${luz.id}/skip`)).data.currentPayment.status, "omitido");
  assert.equal((await call(u, "GET", "/transactions")).totals.count, 1);

  // Borrar el servicio conserva los gastos
  await call(u, "DELETE", `/services/${luz.id}/pay`);
  await call(u, "PUT", `/services/${luz.id}/pay`, {});
  await call(u, "DELETE", `/services/${luz.id}`);
  assert.equal((await call(u, "GET", "/transactions")).totals.count, 2);
});

test("2: el cargo del banco que llega despues se puede unir al pago del servicio", async () => {
  const u = await newUser();
  const s = (await call(u, "POST", "/services", { name: "Internet", amount: 499, payDay: 31 })).data;
  await call(u, "PUT", `/services/${s.id}/pay`, {});
  const bank = (await auto(u, { amount: 499, merchant: "Telmex", note: "Telmex" })).data;
  assert.ok(bank.possibleDuplicateOf);
  assert.equal((await call(u, "POST", `/transactions/${bank.id}/duplicate`, { same: true })).id, bank.id);
  assert.equal((await call(u, "GET", "/transactions")).totals.count, 1);
  const after = (await call(u, "GET", `/services/${s.id}`)).data;
  assert.equal(after.state, "pagado");
  assert.equal(after.currentPayment.transactionId, bank.id);
});

test("2: cambiar la periodicidad exige no tener nada vencido", async () => {
  const u = await newUser();
  const s = (await call(u, "POST", "/services", { name: "Agua", amount: 10, payDay: 1 })).data;
  await db.query(`UPDATE "Service" SET start_period = start_period - interval '1 month' WHERE id = $1`, [s.id]);
  assert.equal((await call(u, "PUT", `/services/${s.id}`, { frequencyMonths: 3 })).status, 400);
  await call(u, "POST", `/services/${s.id}/skip`);
  if ((await call(u, "GET", `/services/${s.id}`)).data.state === "vencido") await call(u, "POST", `/services/${s.id}/skip`);
  const changed = await call(u, "PUT", `/services/${s.id}`, { frequencyMonths: 3 });
  assert.equal(changed.status, 200);
  assert.equal(changed.data.frequencyMonths, 3);
  assert.equal((await call(u, "POST", "/services", { name: "x", amount: 1, payDay: 40 })).status, 400);
  assert.equal((await call(u, "POST", "/services", { name: "x", amount: 1, payDay: 4, frequencyMonths: 13 })).status, 400);
});

test("3: el mes se corta en la hora del telefono y no hay fechas futuras", async () => {
  const u = await newUser();
  // 31 de octubre, 8 p. m. en Mexico = 1 de noviembre en UTC
  await call(u, "POST", "/transactions", { amount: 70, date: "2026-11-01T02:00:00Z" });
  assert.equal((await call(u, "GET", "/summary?month=2026-10")).data.totalExpense, 70);
  assert.equal((await call(u, "GET", "/transactions/summary?month=2026-11")).data.totalExpense, 0);
  assert.equal((await call(u, "GET", "/transactions?month=2026-10")).totals.count, 1);
  assert.equal((await call(u, "GET", "/transactions?month=2026-11", undefined, "UTC")).totals.count, 1);
  const future = new Date(Date.now() + 2 * 86400000).toISOString();
  assert.equal((await call(u, "POST", "/transactions", { amount: 1, date: future })).status, 400);
});

test("4: paginas sin repetir ni saltar, totales y busqueda", async () => {
  const u = await newUser();
  await db.query(
    `INSERT INTO "Transaction" (user_id, type, amount, date, note, origin)
     SELECT $1, CASE WHEN i % 10 = 0 THEN 'ingreso' ELSE 'gasto' END, 1,
            '2026-09-10T12:00:00Z'::timestamptz + (i / 7) * interval '1 microsecond',
            CASE WHEN i = 3 THEN 'Café 100%' ELSE 'n' || i END, 'manual'
     FROM generate_series(1, 230) i`, [u.id]);
  const seen: string[] = [];
  let cursor = "";
  let pages = 0;
  do {
    const page = await call(u, "GET", `/transactions?month=2026-09&limit=50${cursor && `&cursor=${cursor}`}`);
    if (!cursor) assert.deepEqual(page.totals, { count: 230, income: 23, expense: 207 });
    seen.push(...page.data.map((t: any) => t.id));
    cursor = page.nextCursor ?? "";
    pages += 1;
  } while (cursor);
  assert.equal(pages, 5);
  assert.equal(new Set(seen).size, 230);
  assert.equal(seen.length, 230);
  const found = await call(u, "GET", `/transactions?month=2026-09&q=${encodeURIComponent("cafe 100%")}`);
  assert.equal(found.totals.count, 1);
  assert.equal((await call(u, "GET", "/transactions?cursor=zzz")).status, 400);
});

test("5: nombre, contrasena con la actual, intentos y borrado", async () => {
  const u = await newUser();
  assert.equal((await call(u, "PUT", "/user", { name: "  " })).status, 400);
  assert.equal((await call(u, "PUT", "/user", { name: " Ana " })).data.name, "Ana");
  assert.equal((await call(u, "PUT", "/user", { email: "otro@x.mx" })).status, 400);
  assert.equal((await call(u, "PUT", "/user", { password: "nueva12345" })).status, 400);
  assert.equal((await call(u, "PUT", "/user", { password: "corta", currentPassword: "secreta123" })).status, 400);
  assert.equal((await call(u, "PUT", "/user", { password: "nueva12345", currentPassword: "mala" })).status, 403);
  const changed = await call(u, "PUT", "/user", { password: "nueva12345", currentPassword: "secreta123" });
  assert.equal(changed.status, 200);
  assert.equal((await call(u, "GET", "/user")).status, 401);
  u.token = changed.token;
  assert.equal((await call(u, "GET", "/user")).status, 200);

  for (let i = 0; i < 5; i++) assert.equal((await call(u, "DELETE", "/user", { password: "mala", confirm: "ELIMINAR" })).status, 403);
  assert.equal((await call(u, "DELETE", "/user", { password: "nueva12345", confirm: "ELIMINAR" })).status, 429);
  await db.query("DELETE FROM password_attempts WHERE user_id = $1", [u.id]);
  assert.equal((await call(u, "DELETE", "/user", { password: "nueva12345" })).status, 400);

  const cat = (await call(u, "POST", "/category", { name: "A", color: "#fff", budget: 10 })).data;
  const s = (await call(u, "POST", "/services", { name: "S", amount: 50, payDay: 3, categoryId: cat.id })).data;
  await call(u, "PUT", `/services/${s.id}/pay`, {});
  await auto(u, { merchant: "Z", note: "Z" });
  assert.equal((await call(u, "DELETE", "/user", { password: "nueva12345", confirm: "ELIMINAR" })).status, 200);
  const left = await db.query(`SELECT (SELECT count(*) FROM "Transaction" WHERE user_id = $1) + (SELECT count(*) FROM users WHERE id = $1) AS n`, [u.id]);
  assert.equal(Number(left.rows[0].n), 0);
});

test("7: cada limite avisa una vez y el presupuesto nuevo reinicia", async () => {
  const u = await newUser();
  const cat = (await call(u, "POST", "/category", { name: "Comida", color: "#fff", budget: 100 })).data;
  const spend = async (amount: number, date?: string) =>
    (await call(u, "POST", "/transactions", { amount, categoryId: cat.id, date })).budgetAlert;
  assert.equal(await spend(79), null);
  assert.equal((await spend(1)).threshold, 80);
  assert.equal(await spend(1), null);
  assert.equal((await spend(19)).threshold, 100);
  assert.equal(await spend(50), null);
  assert.equal(await spend(500, "2026-01-05T18:00:00Z"), null);
  await call(u, "PUT", `/category/${cat.id}`, { budget: 100 });
  assert.equal(await spend(1), null);
  await call(u, "PUT", `/category/${cat.id}`, { budget: 120 });
  assert.equal((await spend(1)).threshold, 100);
  assert.equal(await spend(1), null);
});

test("9: compara meses y marca lo nuevo", async () => {
  const u = await newUser();
  const cat = (await call(u, "POST", "/category", { name: "Ropa", color: "#fff" })).data;
  const put = (amount: number, day: string, categoryId: any = null) =>
    call(u, "POST", "/transactions", { amount, categoryId, date: `${day}T18:00:00Z` });
  await put(200, "2026-08-31");
  await put(300, "2026-09-02");
  await put(50, "2026-09-03", cat.id);
  const { data } = await call(u, "GET", "/transactions/compare?month=2026-09");
  assert.equal(data.with, "2026-08");
  assert.equal(data.throughDay, null);
  assert.equal(data.expense.difference, 150);
  assert.equal(data.expense.percentage, 75);
  assert.equal(data.categories.find((c: any) => c.categoryId === cat.id).percentage, null);
  const current = await call(u, "GET", `/transactions/compare?month=${month()}`);
  assert.equal(current.data.throughDay, Number(today().substring(8)));
});

test("10: el pago de tarjeta no es gasto ni ingreso y baja la deuda", async () => {
  const u = await newUser();
  const nu = (await call(u, "POST", "/card", { banco: "Nu", last4: "6102", type: "credito", cutDay: 15, payDay: 5, creditLimit: 5000, openingBalance: 1000 })).data;
  const bbva = (await call(u, "POST", "/card", { banco: "BBVA", last4: "2338" })).data;
  assert.equal(nu.statement.due, 1000);
  assert.equal(nu.statement.available, 4000);

  const sent = (await auto(u, { type: "pago_tarjeta", amount: 400, cardLast4: "2338" })).data;
  assert.equal(sent.sourceCardId, bbva.id);
  assert.equal(sent.cardId, null);
  // El abono que avisa la tarjeta es el mismo pago
  const received = await auto(u, { type: "ingreso", amount: 400, cardLast4: "6102", bankName: "Nu" });
  assert.equal(received.data.id, sent.id);
  assert.equal(received.data.cardId, nu.id);

  let card = (await call(u, "GET", `/card/${nu.id}`)).data;
  assert.equal(card.statement.due, 600);
  const summary = (await call(u, "GET", "/summary")).data;
  assert.deepEqual([summary.totalExpense, summary.totalIncome], [0, 0]);

  // Fuera de los 2 minutos se pregunta, y mientras tanto no se descuenta dos veces
  const later = (await auto(u, { type: "ingreso", amount: 400, cardLast4: "6102", bankName: "Nu", date: minutesAgo(30) })).data;
  assert.equal(later.possibleDuplicateOf, sent.id);
  assert.equal((await call(u, "GET", `/card/${nu.id}`)).data.statement.due, 600);
  await call(u, "POST", `/transactions/${later.id}/duplicate`, { same: true });
  assert.equal((await call(u, "GET", "/transactions")).totals.count, 1);

  // Una devolucion no es un pago
  const refund = (await auto(u, { type: "ingreso", amount: 25, cardLast4: "6102", bankName: "Nu", isRefund: true })).data;
  assert.equal(refund.type, "ingreso");

  card = (await call(u, "PUT", `/card/${nu.id}/statement`, { amount: 720.5 })).data;
  assert.equal(card.statement.corrected, true);
  assert.equal((await call(u, "POST", "/transactions", { type: "pago_tarjeta", amount: 1 })).status, 400);
  assert.equal((await call(u, "PUT", `/card/${nu.id}`, { cutDay: 32 })).status, 400);
  const cleared = (await call(u, "PUT", `/card/${nu.id}`, { type: "debito", cutDay: null, payDay: null })).data;
  assert.equal(cleared.cutDay, null);
  assert.equal(cleared.statement, null);
});

test("10: tarjeta creada sola queda por completar y no toca una de credito", async () => {
  const u = await newUser();
  const credit = (await call(u, "POST", "/card", { banco: "BBVA", last4: "1111", type: "credito" })).data;
  const tx = (await auto(u, { cardLast4: "2338" })).data;
  assert.notEqual(tx.cardId, credit.id);
  const created = (await call(u, "GET", `/card/${tx.cardId}`)).data;
  assert.equal(created.needsReview, true);
  assert.equal((await call(u, "PUT", `/card/${created.id}`, { type: "credito" })).data.needsReview, false);
});

test("limpieza: guarda el texto anterior y convierte solo lo confirmado", async () => {
  const u = await newUser();
  const old = await db.query(
    `INSERT INTO "Transaction" (user_id, type, amount, note, origin, is_auto) VALUES ($1,'gasto',5,'Tienes un cargo largo','automático_bbva',true) RETURNING id`, [u.id]);
  const id = String(old.rows[0].id);
  assert.equal((await call(u, "GET", "/transactions?legacyAuto=1")).totals.count, 1);
  assert.equal((await call(u, "POST", "/transactions/cleanup", { items: [{ id, note: "Cargo BBVA", type: "pago_tarjeta" }] })).updated, 1);
  const row = (await call(u, "GET", `/transactions/${id}`)).data;
  assert.deepEqual([row.note, row.originalText, row.type], ["Cargo BBVA", "Tienes un cargo largo", "pago_tarjeta"]);
  assert.equal((await call(u, "GET", "/transactions?legacyAuto=1")).totals.count, 0);
});

test("seguridad: nadie toca ni usa los datos de otro", async () => {
  const a = await newUser();
  const b = await newUser();
  const card = (await call(a, "POST", "/card", { banco: "X", last4: "9999", type: "credito", cutDay: 1, payDay: 10, openingBalance: 5 })).data;
  const cat = (await call(a, "POST", "/category", { name: "A", color: "#fff" })).data;
  const tx = (await call(a, "POST", "/transactions", { amount: 9, categoryId: cat.id })).data;
  const srv = (await call(a, "POST", "/services", { name: "S", amount: 9, payDay: 2 })).data;
  assert.equal((await call(b, "GET", `/transactions/${tx.id}`)).status, 404);
  assert.equal((await call(b, "PUT", `/transactions/${tx.id}`, { amount: 1 })).status, 404);
  assert.equal((await call(b, "POST", "/transactions", { amount: 1, cardId: card.id })).status, 400);
  assert.equal((await call(b, "POST", "/transactions", { amount: 1, categoryId: cat.id })).status, 400);
  assert.equal((await call(b, "PUT", `/card/${card.id}/statement`, { amount: 1 })).status, 404);
  for (const [m, p] of [["PUT", "pay"], ["POST", "skip"], ["DELETE", "pay"]] as const)
    assert.equal((await call(b, m, `/services/${srv.id}/${p}`, {})).status, 404);
  const own = (await call(b, "POST", "/services", { name: "S", amount: 9, payDay: 2 })).data;
  assert.equal((await call(b, "PUT", `/services/${own.id}/pay`, { transactionId: tx.id })).status, 400);
});
