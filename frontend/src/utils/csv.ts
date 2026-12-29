import type { Transaction } from '../types';
import { localDay } from './dates';

const TYPE_LABEL: Record<string, string> = {
  gasto: 'Gasto',
  ingreso: 'Ingreso',
  pago_tarjeta: 'Pago de tarjeta',
};

const cell = (value: string): string => {
  // Excel ejecuta como formula lo que empieza asi, y el concepto puede venir de un aviso ajeno
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export const transactionsToCsv = (transactions: Transaction[]): string => {
  const rows = transactions.map((tx) => {
    const date = new Date(tx.date);
    const pad = (value: number) => String(value).padStart(2, '0');
    return [
      localDay(date),
      `${pad(date.getHours())}:${pad(date.getMinutes())}`,
      TYPE_LABEL[tx.type] ?? tx.type,
      tx.note ?? '',
      tx.categoryName ?? '',
      tx.cardBanco ? [tx.cardBanco, tx.cardLast4].filter(Boolean).join(' ') : '',
      tx.amount.toFixed(2),
      tx.isAuto ? 'Automático' : 'Manual',
    ].map(cell);
  });
  const header = ['Fecha', 'Hora', 'Tipo', 'Concepto', 'Categoría', 'Tarjeta', 'Monto', 'Origen'];
  // La marca inicial hace que Excel lea bien los acentos
  return `\uFEFF${[header, ...rows].map((row) => row.join(',')).join('\r\n')}\r\n`;
};
