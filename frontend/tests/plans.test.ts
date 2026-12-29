import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planCleanup } from '../src/services/cleanupPlan';
import { planReminders } from '../src/services/reminderPlan';
import type { Card, Service, Transaction } from '../src/types';
import { transactionsToCsv } from '../src/utils/csv';
import { addMonths, dayInMonth, relativeDayLabel } from '../src/utils/dates';
import { formatMoney, parseAmountInput } from '../src/utils/format';

const service = (data: Partial<Service>): Service => ({
  id: '1', userId: 'u', categoryId: null, name: 'Luz', amount: 500, dueDate: null, payDay: 20,
  frequencyMonths: 1, startPeriod: '2026-12', state: 'pendiente', recurring: true,
  currentPeriod: '2026-12', pendingPeriods: [], next: null, currentPayment: null, ...data,
});
const card = (data: Partial<Card>): Card => ({
  id: '9', userId: 'u', banco: 'BBVA', alias: null, type: 'credito', last4: '6102', color: '#fff',
  linkedGoogle: false, cutDay: 15, payDay: 5, needsReview: false, creditLimit: null,
  openingBalance: null, openingDate: null, statement: null, ...data,
});
const tx = (data: Partial<Transaction>): Transaction => ({
  id: '1', userId: 'u', categoryId: null, cardId: null, type: 'gasto', amount: 299,
  date: '2026-12-10T18:05:00.000Z', note: null, origin: 'automático_bbva', isAuto: true,
  merchant: null, originalText: null, installments: 1, sourceCardId: null,
  possibleDuplicateOf: null, ...data,
});
const on = { enabled: true, muted: [] };
const now = new Date(2026, 11, 15, 12);

test('recordatorios: tres días antes, el mismo día y el siguiente', () => {
  const unpaid = service({ pendingPeriods: [{ period: '2026-12', dueDate: '2026-12-20', overdue: false }] });
  const plan = planReminders([unpaid], [], on, now);
  assert.deepEqual(plan.map((r) => [r.day, r.body]), [
    ['2026-12-17', 'Vence en 3 días'],
    ['2026-12-20', 'Vence hoy'],
    ['2026-12-21', 'Venció ayer'],
  ]);
  assert.equal(plan[0].url, '/(tabs)/servicios?pay=1');
  assert.ok(plan.every((r) => !/\d{3}|\$/.test(r.title + r.body)), 'sin montos');
});

test('recordatorios: siguen la periodicidad del servicio', () => {
  const days = (frequencyMonths: number) =>
    planReminders(
      [service({ frequencyMonths, state: 'pagado', next: { period: addMonths('2026-12', frequencyMonths), dueDate: dayInMonth(addMonths('2026-12', frequencyMonths), 10), overdue: false }, payDay: 10 })],
      [], on, now
    ).filter((r) => r.body === 'Vence hoy').map((r) => r.day);
  assert.deepEqual(days(1), ['2027-01-10', '2027-02-10']);
  assert.deepEqual(days(2), ['2027-02-10']);
  assert.deepEqual(days(3), []); // marzo queda fuera de los dos meses que se programan
});

test('recordatorios: un aviso por día, silenciados y apagados', () => {
  const due = { pendingPeriods: [{ period: '2026-12', dueDate: '2026-12-20', overdue: false }] };
  const both = [service(due), service({ ...due, id: '2', name: 'Agua' })];
  const plan = planReminders(both, [], on, now);
  assert.equal(plan.length, 3);
  assert.equal(plan[1].body, 'Vence hoy: Luz, Agua');
  assert.equal(planReminders(both, [], { enabled: true, muted: ['service:2'] }, now)[1].title, 'Luz');
  assert.deepEqual(planReminders(both, [], { enabled: false, muted: [] }, now), []);
});

test('recordatorios: tarjeta con y sin deuda conocida', () => {
  const statement = {
    lastCutDate: '2026-12-14', payDate: '2027-01-05', due: 0, overdue: false, nextCutDate: '2027-01-15',
    nextPayDate: '2027-02-05', accruing: 0, creditBalance: 0, totalDebt: 0, available: null,
    corrected: false, installmentPlans: [],
  };
  assert.deepEqual(planReminders([], [card({ statement })], on, now), []);
  assert.equal(planReminders([], [card({ statement: { ...statement, due: 10 } })], on, now).length, 3);
  const unknown = planReminders([], [card({})], on, now);
  assert.ok(unknown.length > 0 && unknown.every((r) => r.body !== 'Venció ayer'));
  assert.deepEqual(planReminders([], [card({ type: 'debito' })], on, now), []);
});

test('limpieza: promociones, pagos de tarjeta, conceptos y lo que se deja igual', () => {
  const kindOf = (data: Partial<Transaction>) => {
    const [proposal] = planCleanup([tx(data)]);
    return proposal && [proposal.kind, proposal.note];
  };
  assert.deepEqual(
    kindOf({ note: 'Estás a tiempo de estrenar tu aumento. Confirma antes del 12 de diciembre de 2026 desde tu app', amount: 19900 }),
    ['promotion', null]
  );
  assert.deepEqual(kindOf({ note: 'Tienes un cargo a tu cuenta *2338 de $299.00' }), ['concept', 'Cargo BBVA ••2338']);
  assert.deepEqual(
    kindOf({ note: 'MX$85.00 with Nu Mastercard Gold ••6102', origin: 'automático_google_pay' }),
    ['concept', 'Compra Google Pay ••6102']
  );
  assert.deepEqual(kindOf({ note: 'Pago a tu tarjeta de crédito *6102 por $1,500.00' }), ['card_payment', 'Pago de tarjeta BBVA ••6102']);
  assert.equal(kindOf({ note: 'Tacos con Ana' }), undefined);
});

test('CSV: acentos, comillas y fórmulas', () => {
  const csv = transactionsToCsv([
    tx({ note: '=HYPERLINK("http://x")', categoryName: 'Comida, café', cardBanco: 'BBVA', cardLast4: '2338' }),
  ]);
  assert.ok(csv.startsWith('\uFEFFFecha,Hora,Tipo,Concepto'));
  assert.match(csv, /Gasto,"'=HYPERLINK\(""http:\/\/x""\)","Comida, café",BBVA 2338,299\.00,Automático\r\n$/);
});

test('fechas y montos escritos a mano', () => {
  assert.equal(addMonths('2026-12', 2), '2027-02');
  assert.equal(addMonths('2026-01', -1), '2025-12');
  assert.equal(dayInMonth('2027-02', 31), '2027-02-28');
  assert.equal(relativeDayLabel('2026-12-14', '2026-12-15'), 'Ayer');
  assert.equal(formatMoney(-1234567.5), '-$1,234,567.50');
  assert.deepEqual(['1,234.50', '12,5', '1,234', '$ 80', 'abc', '', '1.2.3'].map(parseAmountInput), [1234.5, 12.5, 1234, 80, null, null, null]);
});
