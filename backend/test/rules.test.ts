import assert from "node:assert/strict";
import { test } from "node:test";
import { addMonths, dayInMonth, isDate, isValidTimezone, localDate } from "../src/lib/dates";
import { serviceStatus } from "../src/lib/serviceSchedule";
import {
  buildStatement,
  cutDateFor,
  lastClosedCut,
  payDateFor,
  splitInstallments,
  CardMovement,
} from "../src/lib/cardStatements";
import { merchantKey } from "../src/lib/merchants";

test("fechas: mes, ultimo dia y zona horaria", () => {
  assert.equal(addMonths("2026-12", 1), "2027-01");
  assert.equal(addMonths("2026-01", -1), "2025-12");
  assert.equal(dayInMonth("2026-02", 31), "2026-02-28");
  assert.equal(dayInMonth("2028-02", 31), "2028-02-29");
  assert.equal(isDate("2026-02-30"), false);
  assert.equal(isValidTimezone("+05:00"), false);
  assert.equal(isValidTimezone("Nope/Zone"), false);
  // 8 p. m. del 31 de diciembre en Mexico ya es enero en UTC
  assert.equal(localDate(new Date("2027-01-01T02:00:00Z"), "America/Mexico_City"), "2026-12-31");
});

const service = (extra = {}) => ({
  payDay: 10,
  dueDate: null,
  startPeriod: "2026-01",
  frequencyMonths: 1,
  ...extra,
});

test("servicio mensual: pendiente, vencido y pagado", () => {
  const paid = new Set(["2026-01", "2026-02"]);
  assert.equal(serviceStatus(service(), paid, "2026-03-10").state, "pendiente");
  assert.equal(serviceStatus(service(), paid, "2026-03-11").state, "vencido");
  assert.equal(serviceStatus(service(), new Set([...paid, "2026-03"]), "2026-03-11").state, "pagado");
  const behind = serviceStatus(service(), new Set(["2026-01"]), "2026-03-05");
  assert.deepEqual(behind.pendingPeriods.map((p) => [p.period, p.overdue]), [
    ["2026-02", true],
    ["2026-03", false],
  ]);
});

test("servicio cada 2 y cada 3 meses: solo se pide en sus meses", () => {
  const bimonthly = service({ frequencyMonths: 2 });
  const inGap = serviceStatus(bimonthly, new Set(["2026-01"]), "2026-02-20");
  assert.equal(inGap.state, "pagado");
  assert.equal(inGap.next?.dueDate, "2026-03-10");
  assert.equal(serviceStatus(bimonthly, new Set(["2026-01"]), "2026-03-01").state, "pendiente");
  // Sin pagar, sigue vencido aunque el mes siguiente no le toque
  assert.equal(serviceStatus(bimonthly, new Set(), "2026-02-01").state, "vencido");

  const quarterly = serviceStatus(service({ frequencyMonths: 3, startPeriod: "2025-11" }), new Set(["2025-11"]), "2026-02-01");
  assert.deepEqual(quarterly.pendingPeriods.map((p) => p.period), ["2026-02"]);
});

test("servicio: primer mes futuro, dia 31 y pago unico", () => {
  const future = serviceStatus(service({ startPeriod: "2026-05" }), new Set(), "2026-03-01");
  assert.equal(future.state, "programado");
  assert.equal(future.next?.dueDate, "2026-05-10");
  assert.equal(
    serviceStatus(service({ payDay: 31, startPeriod: "2026-02" }), new Set(), "2026-02-10").pendingPeriods[0].dueDate,
    "2026-02-28"
  );
  const once = service({ payDay: null, dueDate: "2026-03-15" });
  assert.equal(serviceStatus(once, new Set(), "2026-03-16").state, "vencido");
  assert.equal(serviceStatus(once, new Set(["2026-03"]), "2026-09-01").state, "pagado");
});

test("comercios: misma clave para la misma tienda", () => {
  assert.equal(merchantKey("OXXO 1234"), "oxxo");
  assert.equal(merchantKey("Oxxo"), "oxxo");
  assert.equal(merchantKey("Café  Ñandú Suc. 12"), "cafe nandu");
  assert.equal(merchantKey("7-Eleven #55"), "7 eleven");
  assert.equal(merchantKey("  "), null);
});

test("cortes: el dia de corte entra y el siguiente pasa al otro", () => {
  assert.equal(cutDateFor("2026-03-15", 15), "2026-03-15");
  assert.equal(cutDateFor("2026-03-16", 15), "2026-04-15");
  assert.equal(cutDateFor("2026-02-28", 31), "2026-02-28");
  assert.equal(lastClosedCut("2026-03-15", 15), "2026-02-15");
  assert.equal(lastClosedCut("2026-03-16", 15), "2026-03-15");
  assert.equal(payDateFor("2026-03-15", 5), "2026-04-05");
  assert.equal(payDateFor("2026-03-05", 25), "2026-03-25");
});

const move = (extra: Partial<CardMovement>): CardMovement => ({
  id: "1", type: "gasto", amount: 100, date: "2026-03-10", concept: null, installments: 1, afterOpening: true, ...extra,
});
const terms = {
  cutDay: 15, payDay: 5, creditLimit: 10000,
  opening: { amount: 500, date: "2026-03-01" }, correction: null,
};

test("tarjeta: sin punto de partida no se inventa una deuda", () => {
  assert.equal(buildStatement({ ...terms, opening: null }, [move({})], "2026-03-20"), null);
});

test("tarjeta: total del corte, acumulado, pagos y disponible", () => {
  const moves = [
    move({ amount: 200, date: "2026-03-15" }),
    move({ id: "2", amount: 50, date: "2026-03-16" }),
    move({ id: "3", amount: 999, date: "2026-02-20", afterOpening: false }),
  ];
  const s = buildStatement(terms, moves, "2026-03-20")!;
  assert.equal(s.due, 700);
  assert.equal(s.accruing, 50);
  assert.equal(s.payDate, "2026-04-05");
  assert.equal(s.totalDebt, 750);
  assert.equal(s.available, 9250);
  // La deuda inicial era del corte de febrero, que vencia el 5 de marzo
  assert.equal(s.overdue, true);

  const paid = buildStatement(terms, [...moves, move({ id: "4", type: "pago_tarjeta", amount: 800, date: "2026-03-18" })], "2026-03-20")!;
  assert.equal(paid.due, 0);
  assert.equal(paid.accruing, 0);
  assert.equal(paid.creditBalance, 50);
  assert.equal(paid.available, 10050);
});

test("tarjeta: una devolucion baja el corte abierto", () => {
  const s = buildStatement(terms, [move({ amount: 300, date: "2026-03-17" }), move({ id: "2", type: "ingreso", amount: 120, date: "2026-03-18" })], "2026-03-20")!;
  assert.equal(s.accruing, 180);
});

test("tarjeta: la correccion del estado de cuenta sustituye lo anterior", () => {
  const s = buildStatement(
    { ...terms, correction: { cutDate: "2026-03-15", amount: 640 } },
    [
      move({ amount: 200, date: "2026-03-10" }),
      move({ id: "2", type: "pago_tarjeta", amount: 100, date: "2026-03-14" }),
      move({ id: "3", type: "pago_tarjeta", amount: 40, date: "2026-03-17" }),
      move({ id: "4", amount: 10, date: "2026-03-18" }),
    ],
    "2026-03-20"
  )!;
  assert.equal(s.due, 600);
  assert.equal(s.accruing, 10);
  assert.equal(s.corrected, true);
});

test("meses sin intereses: suman el total y solo entra la mensualidad", () => {
  assert.deepEqual(splitInstallments(10000, 3), [3333, 3333, 3334]);
  const s = buildStatement(
    { ...terms, opening: { amount: 0, date: "2026-03-01" } },
    [move({ amount: 100, date: "2026-03-10", installments: 3, concept: "TV" })],
    "2026-03-20"
  )!;
  assert.equal(s.due, 33.33);
  assert.equal(s.accruing, 33.33);
  assert.equal(s.totalDebt, 100);
  assert.equal(s.available, 9900);
  assert.deepEqual(s.installmentPlans, [
    { transactionId: "1", concept: "TV", total: 100, installments: 3, remainingInstallments: 2, remainingAmount: 66.67 },
  ]);
});
