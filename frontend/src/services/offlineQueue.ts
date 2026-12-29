import AsyncStorage from '@react-native-async-storage/async-storage';
import { AutoResult, transactionsApi } from './api';
import { withLock } from './lock';
import { addReviewNotice } from './reviewNotices';
import { AutoTransactionDTO } from '../types';

const QUEUE_KEY = '@moneyapp_offline_gpay_queue';

type QueuedTransaction = AutoTransactionDTO & { queueId: string };

export type SendResult =
  | ({ status: 'sent' } & AutoResult)
  // Sin conexion o sin sesion: se reintenta despues
  | { status: 'pending' }
  // El servidor no lo acepta: queda en avisos por revisar
  | { status: 'rejected' };

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

const readQueue = async (): Promise<QueuedTransaction[]> => {
  const stored = await AsyncStorage.getItem(QUEUE_KEY);
  const items: any[] = stored ? JSON.parse(stored) : [];
  // Las versiones anteriores guardaban sin identificador
  return items.map((item) => ({ ...(item.transaction ?? item), queueId: item.queueId ?? newId() }));
};

const updateQueue = (change: (queue: QueuedTransaction[]) => QueuedTransaction[]) =>
  withLock(QUEUE_KEY, async () => {
    const queue = change(await readQueue());
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
    return queue;
  });

// Devuelve el identificador con el que flushOfflineQueue informa el resultado
export const enqueueTransaction = async (transaction: AutoTransactionDTO): Promise<string> => {
  const queueId = newId();
  await updateQueue((queue) => [
    ...queue,
    { ...transaction, date: transaction.date || new Date().toISOString(), queueId },
  ]);
  return queueId;
};

export const getOfflineQueueCount = async (): Promise<number> => {
  try {
    return (await readQueue()).length;
  } catch (error) {
    console.error('Error consultando la cola de pagos:', error);
    return 0;
  }
};

const sendOne = async ({ queueId, ...transaction }: QueuedTransaction): Promise<SendResult> => {
  try {
    return { status: 'sent', ...(await transactionsApi.createAuto(transaction)) };
  } catch (error: any) {
    if (error?.response?.status !== 400) return { status: 'pending' };
    await addReviewNotice({
      title: transaction.bankName ?? '',
      text: transaction.originalText || transaction.note || '',
      bankName: transaction.bankName ?? 'General',
      origin: transaction.origin ?? 'automático',
      amount: transaction.amount,
      type: transaction.type ?? 'gasto',
      cardLast4: transaction.cardLast4 ?? null,
      note: transaction.note ?? '',
      date: transaction.date ?? new Date().toISOString(),
      reason: 'rejected',
      detail: error.response.data?.error,
    });
    return { status: 'rejected' };
  }
};

export const flushOfflineQueue = (): Promise<Map<string, SendResult>> =>
  withLock(`${QUEUE_KEY}:envio`, async () => {
    const results = new Map<string, SendResult>();
    try {
      // Guardar primero los identificadores: con ellos se quita cada uno al enviarse, sin tocar
      // los que lleguen mientras tanto
      for (const item of await updateQueue((queue) => queue)) {
        const result = await sendOne(item);
        results.set(item.queueId, result);
        if (result.status !== 'pending') {
          await updateQueue((queue) => queue.filter((other) => other.queueId !== item.queueId));
        }
      }
    } catch (error) {
      console.error('Error enviando la cola de pagos:', error);
    }
    return results;
  });
