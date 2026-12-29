import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  bankOf,
  classifyText,
  parseNotification,
  parseSmartAmount,
} from '../src/services/notiParser';

const WALLET = 'com.google.android.apps.walletnfcrel';
const BBVA = 'com.bancomer.mbanking';
const LULO = 'co.com.lulobank.production';
const NEQUI = 'com.nequi.MobileApp';
const parse = (app: string, title: string, text: string, extra = {}) =>
  parseNotification({ app, title, text, ...extra });

test('la promoción que se registró como gasto de $19,900 ya no pasa', () => {
  const text = 'Estás a tiempo de estrenar tu aumento. Confirma antes del 12 de diciembre de 2026 desde tu app';
  for (const app of [WALLET, BBVA, LULO, NEQUI]) {
    assert.equal(parse(app, 'Tu límite puede ser de $19,900', text).status, 'promotion');
    assert.equal(parse(app, 'BBVA $19,900.00', text).status, 'promotion');
  }
  assert.equal(classifyText(text).status, 'promotion');
});

test('otras promociones y avisos que no son operaciones', () => {
  const texts = [
    'Compra por $500 y recibe 10% de descuento',
    'Tienes un préstamo preaprobado de $50,000',
    'Recibiste un aumento a tu línea de crédito por $20,000',
    'Paga hasta $3,000 a meses sin intereses',
    'Transfiere $100 y participa en el sorteo',
    'Tu pago mínimo de $450.00 vence mañana',
    'Compra de $80.00 rechazada con tu tarjeta *1234',
    'Tienes un cargo programado de $99.00 a tu cuenta *2338',
    'Tu código para la compra de $200 es 998877',
    'Compra por $500 en Amazon y llévate un regalo',
    'Haz una transferencia de $500 hoy mismo',
    'Saldo disponible $1,200.00',
  ];
  for (const text of texts) {
    for (const app of [BBVA, LULO, NEQUI, WALLET]) {
      assert.notEqual(parse(app, 'Aviso', text).status, 'ready', text);
    }
  }
});

test('Google Wallet: comercio del título', () => {
  const p = parse(WALLET, 'OXXO', 'MX$85.00 with Nu Mastercard Gold ••6102');
  assert.deepEqual(
    [p.status, p.amount, p.type, p.cardLast4, p.merchant, p.note],
    ['ready', 85, 'gasto', '6102', 'OXXO', 'OXXO']
  );
  assert.equal(parse(WALLET, 'OXXO', 'MX$1,195.49 with Nu Mastercard Gold ••6102').amount, 1195.49);
  assert.equal(parse(WALLET, 'Google Pay', 'MX$6.00 con Nu Mastercard Gold ••6102').note, 'Compra Google Pay ••6102');
});

test('BBVA: cargo real, aunque el texto termine con un anuncio', () => {
  const p = parse(BBVA, 'BBVA', 'Tienes un cargo a tu cuenta *2338 de $299.00');
  assert.deepEqual([p.status, p.amount, p.type, p.cardLast4, p.merchant, p.note], [
    'ready', 299, 'gasto', '2338', null, 'Cargo BBVA ••2338',
  ]);
  assert.equal(parse(BBVA, 'BBVA', 'Tienes un cargo a tu cuenta *2338 de $299.00. Conoce más en tu app').status, 'ready');
  const compra = parse(BBVA, 'BBVA', 'Realizaste una compra de $120.50 en LIVERPOOL PERISUR con tu tarjeta *2338');
  assert.deepEqual([compra.status, compra.merchant, compra.type], ['ready', 'LIVERPOOL PERISUR', 'gasto']);
});

test('transferencias: persona, sentido y categoría', () => {
  const inn = parse(LULO, 'Lulo', 'Recibiste una transferencia de $50.000 de JUAN PEREZ');
  assert.deepEqual([inn.status, inn.type, inn.amount, inn.merchant, inn.isTransfer], ['ready', 'ingreso', 50000, 'JUAN PEREZ', true]);
  const out = parse(NEQUI, 'Envío exitoso', 'Enviaste $20.000 a Ana Gómez');
  assert.deepEqual([out.status, out.type, out.merchant], ['ready', 'gasto', 'Ana Gómez']);
  assert.equal(parse(BBVA, 'BBVA', 'Transferencia recibida por $900.00').type, 'ingreso');
});

test('pago de tarjeta de crédito, compra con ella y devolución', () => {
  assert.equal(parse(BBVA, 'BBVA', 'Pago a tu tarjeta de crédito por $1,500.00').type, 'pago_tarjeta');
  assert.equal(parse(BBVA, 'BBVA', 'Pagaste tu tarjeta de crédito *6102: $1,500.00').type, 'pago_tarjeta');
  assert.equal(parse(BBVA, 'BBVA', 'Compra de $80.00 con tu tarjeta de crédito *6102').type, 'gasto');
  const refund = parse(BBVA, 'BBVA', 'Tienes una devolución de $80.00 en tu cuenta *2338');
  assert.deepEqual([refund.status, refund.type, refund.isRefund], ['ready', 'ingreso', true]);
});

test('solo cuenta la app que avisa, no que alguien nombre al banco', () => {
  assert.equal(bankOf({ app: 'com.google.android.gm' }), null);
  assert.equal(bankOf({ app: 'com.nequi.MobileApp' }), 'Nequi');
});

test('montos', () => {
  const cases = { '$1.500,50': 1500.5, '$1,500.50': 1500.5, '$10.000': 10000, '$1,000,000': 1000000, '$250,5': 250.5, 'MX$6.00': 6, '$0': null, nada: null };
  for (const [text, amount] of Object.entries(cases)) assert.equal(parseSmartAmount(text), amount, text);
});

test('usa el texto completo cuando el aviso viene recortado', () => {
  const p = parse(BBVA, 'BBVA', 'Tienes un cargo...', { bigText: 'Tienes un cargo a tu cuenta *2338 de $299.00' });
  assert.equal(p.status, 'ready');
});
