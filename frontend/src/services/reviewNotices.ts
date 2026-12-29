import AsyncStorage from '@react-native-async-storage/async-storage';
import { withLock } from './lock';
import type { MovementType } from './notiParser';

// Avisos de bancos que no se registraron solos: promociones y textos que no confirman la
// operacion. Se guardan en el telefono para que el usuario decida.

const KEY = '@moneyapp_review_notices';
const MAX_ITEMS = 200;

export interface ReviewNotice {
  id: string;
  title: string;
  text: string;
  bankName: string;
  origin: string;
  amount: number | null;
  type: MovementType;
  cardLast4: string | null;
  note: string;
  date: string;
  reason: 'doubtful' | 'promotion' | 'rejected';
  detail?: string;
}

const read = async (): Promise<ReviewNotice[]> => {
  const stored = await AsyncStorage.getItem(KEY);
  return stored ? JSON.parse(stored) : [];
};

export const getReviewNotices = async (): Promise<ReviewNotice[]> => {
  try {
    return await read();
  } catch (error) {
    console.error('Error leyendo los avisos por revisar:', error);
    return [];
  }
};

// Las promociones se pueden consultar, pero no piden atencion
export const needsAttention = (notice: ReviewNotice) => notice.reason !== 'promotion';

export const addReviewNotice = (notice: Omit<ReviewNotice, 'id'>): Promise<void> =>
  withLock(KEY, async () => {
    const notices = await read();
    // Android vuelve a enviar el mismo aviso cuando se actualiza
    if (notices.some((other) => other.text === notice.text && other.date === notice.date)) return;
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    const next = [{ ...notice, id }, ...notices];
    if (next.length > MAX_ITEMS) {
      // Antes de perder uno dudoso se descarta la promocion mas antigua
      const oldestPromotion = next.map((n) => n.reason).lastIndexOf('promotion');
      next.splice(oldestPromotion >= 0 ? oldestPromotion : next.length - 1, 1);
    }
    await AsyncStorage.setItem(KEY, JSON.stringify(next));
  });

export const removeReviewNotices = (ids: string[]): Promise<void> =>
  withLock(KEY, async () => {
    const notices = await read();
    await AsyncStorage.setItem(KEY, JSON.stringify(notices.filter((n) => !ids.includes(n.id))));
  });

