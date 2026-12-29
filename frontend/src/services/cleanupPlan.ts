import type { Transaction } from '../types';
import { bankFromOrigin, parseNotification } from './notiParser';

// Propone como dejar los automaticos que se guardaron con el texto completo del aviso.
// No cambia nada: el usuario confirma cada propuesta.

export type CleanupKind = 'promotion' | 'doubtful' | 'card_payment' | 'concept';

export interface CleanupProposal {
  tx: Transaction;
  kind: CleanupKind;
  // Concepto nuevo. null: se propone eliminar el movimiento
  note: string | null;
  merchant: string | null;
}

// Un concepto corto sin monto lo escribio el usuario: no es el texto de un aviso
const looksLikeNotice = (text: string) => /\$\s*\d/.test(text) || text.split(/\s+/).length >= 6;

export const planCleanup = (transactions: Transaction[]): CleanupProposal[] =>
  transactions.flatMap((tx): CleanupProposal[] => {
    const text = (tx.note ?? '').trim();
    if (!text || !looksLikeNotice(text)) return [];

    const parsed = parseNotification({ title: '', text }, bankFromOrigin(tx.origin));
    // El monto puede no estar en el texto guardado (venia en el titulo): decide lo demas
    const status = parsed.status === 'missing_amount' ? parsed.evidence : parsed.status;
    if (status === 'promotion' || status === 'doubtful') {
      return [{ tx, kind: status, note: null, merchant: null }];
    }

    if (parsed.type === 'pago_tarjeta' && tx.type === 'gasto') {
      return [{ tx, kind: 'card_payment', note: parsed.note, merchant: null }];
    }
    if (parsed.note === text) return [];
    return [{ tx, kind: 'concept', note: parsed.note, merchant: parsed.merchant }];
  });
