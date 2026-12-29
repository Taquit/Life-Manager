import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { AutoTransactionDTO, BudgetAlert } from '../types';
import { formatMoney } from '../utils/format';
import { checkDuplicateNotification } from './notiDeduplicator';
import {
  bankOf,
  MovementType,
  NotificationData,
  parseNotification,
  ParsedNotification,
} from './notiParser';
import { enqueueTransaction, flushOfflineQueue } from './offlineQueue';
import { addReviewNotice } from './reviewNotices';

const CHANNEL = 'moneyapp_transactions';

const notify = async (title: string, body: string): Promise<void> => {
  try {
    if (Platform.OS === 'web') return;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: 'Pagos automáticos y presupuesto',
        importance: Notifications.AndroidImportance.HIGH,
        sound: 'default',
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#7C3AED',
      });
    }
    await Notifications.scheduleNotificationAsync({
      content: { title, body, sound: true },
      trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null,
    });
  } catch (error) {
    console.error('Error mostrando la notificacion local:', error);
  }
};

const TYPE_LABEL: Record<MovementType, string> = {
  gasto: 'Gasto',
  ingreso: 'Ingreso',
  pago_tarjeta: 'Pago de tarjeta',
};

// Solo dice "registrado" cuando el servidor lo confirmo
export const notifyMovement = (
  { amount, type, note }: { amount: number; type: MovementType; note: string },
  synced: boolean
) =>
  notify(
    synced ? 'Movimiento registrado' : 'Movimiento pendiente de sincronizar',
    `${TYPE_LABEL[type]} de ${formatMoney(amount)} · ${note}`
  );

export const notifyBudget = (alert: BudgetAlert) =>
  notify(
    alert.threshold >= 100
      ? `Llegaste al límite de ${alert.categoryName}`
      : `Vas en el ${alert.threshold} % de ${alert.categoryName}`,
    `Llevas ${formatMoney(alert.total)} de ${formatMoney(alert.budget)} este mes.`
  );

const noticeDate = (time: NotificationData['time']): string => {
  const date = new Date(typeof time === 'string' ? Number(time) || time : time ?? Date.now());
  const valid = !isNaN(date.getTime()) && date.getTime() <= Date.now();
  return (valid ? date : new Date()).toISOString();
};

const saveForReview = (data: NotificationData, parsed: ParsedNotification) =>
  addReviewNotice({
    title: data.title ?? '',
    text: parsed.originalText,
    bankName: parsed.bankName,
    origin: parsed.origin,
    amount: parsed.amount,
    type: parsed.type,
    cardLast4: parsed.cardLast4,
    note: parsed.note,
    date: noticeDate(data.time),
    reason: parsed.status === 'promotion' ? 'promotion' : 'doubtful',
  });

// Devuelve true si el aviso se convirtio en movimiento
export const notiProcesor = async (data: NotificationData): Promise<boolean> => {
  try {
    if (!bankOf(data)) return false;

    const parsed = parseNotification(data);
    if (parsed.status !== 'ready' || !parsed.amount) {
      // Sin monto solo interesa si dice que hubo una operacion (no un inicio de sesion)
      if (parsed.amount || parsed.evidence === 'ready') {
        await saveForReview(data, parsed);
      }
      return false;
    }

    const { isDuplicate, isCrossApp } = await checkDuplicateNotification(
      parsed.amount,
      parsed.type,
      parsed.bankName,
      parsed.cardLast4
    );
    if (isDuplicate) return false;

    const transaction: AutoTransactionDTO = {
      amount: parsed.amount,
      type: parsed.type,
      cardLast4: parsed.cardLast4,
      bankName: parsed.bankName,
      merchant: parsed.merchant,
      note: parsed.note,
      originalText: parsed.originalText,
      date: noticeDate(data.time),
      origin: parsed.origin,
      isTransfer: parsed.isTransfer,
      isRefund: parsed.isRefund,
    };
    const queueId = await enqueueTransaction(transaction);
    const result = (await flushOfflineQueue()).get(queueId);
    if (result?.status === 'rejected') return false;

    // Google Pay y el banco avisan del mismo pago: basta un aviso
    if (!isCrossApp) {
      await notifyMovement(
        { amount: parsed.amount, type: parsed.type, note: parsed.note },
        result?.status === 'sent'
      );
    }
    if (result?.status === 'sent' && result.budgetAlert) await notifyBudget(result.budgetAlert);
    return true;
  } catch (error) {
    console.error('Error procesando el aviso bancario:', error);
    return false;
  }
};
