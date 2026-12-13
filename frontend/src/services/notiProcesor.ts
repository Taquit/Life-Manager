import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { AutoTransactionDTO } from '../types';
import {
  checkDuplicateNotification,
  isDuplicateNotification,
} from './notiDeduplicator';
import { enqueueTransaction, flushOfflineQueue } from './offlineQueue';

export interface NotificationData {
  title?: string;
  text: string;
  app?: string;
  time?: number | string;
}

export interface ParsedNotification {
  amount: number | null;
  cardLast4: string | null;
  merchant: string;
  note: string;
  bankName: string;
  type: 'gasto' | 'ingreso';
  origin: string;
  categoryName?: string | null;
  status: 'ready' | 'missing_amount' | 'missing_card';
  statusText: string;
}

export const GOOGLE_PAY_PACKAGES = [
  'com.google.android.apps.walletnfcrel',
  'com.google.android.apps.nfc.payment',
];

export const LULO_BANK_PACKAGES = [
  'co.com.lulobank.production',
];

export const NEQUI_PACKAGES = [
  'com.nequi.MobileApp',
];

export const BBVA_PACKAGES = [
  'com.bancomer.mbanking',
];

export const ALLOWED_PACKAGES = [
  ...GOOGLE_PAY_PACKAGES,
  ...LULO_BANK_PACKAGES,
  ...NEQUI_PACKAGES,
  ...BBVA_PACKAGES,
];

export const isGooglePayNotification = (data: NotificationData): boolean => {
  const app = (data.app || '').toLowerCase();
  const title = (data.title || '').toLowerCase();
  if (GOOGLE_PAY_PACKAGES.includes(data.app || '')) return true;
  if (app.includes('wallet') || app.includes('google pay') || app.includes('gpay')) return true;
  if (title.includes('google pay') || title.includes('google wallet')) return true;
  return false;
};

export const isLuloNotification = (data: NotificationData): boolean => {
  const app = (data.app || '').toLowerCase();
  const full = `${data.app || ''} ${data.title || ''} ${data.text || ''}`.toLowerCase();
  if (LULO_BANK_PACKAGES.includes(data.app || '')) return true;
  if (app.includes('lulo') || full.includes('lulo')) return true;
  return false;
};

export const isNequiNotification = (data: NotificationData): boolean => {
  const app = (data.app || '').toLowerCase();
  const full = `${data.app || ''} ${data.title || ''} ${data.text || ''}`.toLowerCase();
  if (NEQUI_PACKAGES.includes(data.app || '')) return true;
  if (app.includes('nequi') || full.includes('nequi')) return true;
  return false;
};

export const isBBVANotification = (data: NotificationData): boolean => {
  const app = (data.app || '').toLowerCase();
  const full = `${data.app || ''} ${data.title || ''} ${data.text || ''}`.toLowerCase();
  if (BBVA_PACKAGES.includes(data.app || '')) return true;
  if (app.includes('bbva') || app.includes('bancomer') || full.includes('bbva') || full.includes('bancomer')) return true;
  return false;
};

export const isSupportedNotification = (data: NotificationData): boolean => {
  return (
    isGooglePayNotification(data) ||
    isLuloNotification(data) ||
    isNequiNotification(data) ||
    isBBVANotification(data)
  );
};

export const parseSmartAmount = (rawText: string): number | null => {
  if (!rawText) return null;

  const match = rawText.match(/(?:\$|COP\s*|MXN\s*)\s*([\d\.,]+)/i);
  if (!match) return null;

  let raw = match[1].trim();
  raw = raw.replace(/[\.,]+$/, '');
  if (!raw) return null;

  let parsed: number;
  const hasDot = raw.includes('.');
  const hasComma = raw.includes(',');

  if (hasDot && hasComma) {
    const lastDotIndex = raw.lastIndexOf('.');
    const lastCommaIndex = raw.lastIndexOf(',');
    if (lastCommaIndex > lastDotIndex) {
      // Formato latinoamericano/europeo con decimales en coma: 1.500,50
      const normalized = raw.replace(/\./g, '').replace(',', '.');
      parsed = parseFloat(normalized);
    } else {
      // Formato con miles en coma y decimales en punto: 1,500.00
      const normalized = raw.replace(/,/g, '');
      parsed = parseFloat(normalized);
    }
  } else if (hasDot) {
    const dotParts = raw.split('.');
    if (dotParts.length > 2) {
      // Multiples puntos de miles: 1.000.000 -> 1000000
      parsed = parseFloat(raw.replace(/\./g, ''));
    } else {
      const decimals = dotParts[1];
      if (decimals.length === 3) {
        // Formato COP miles: 10.000 -> 10000
        parsed = parseFloat(raw.replace(/\./g, ''));
      } else {
        // Decimal internacional: 250.50 -> 250.5
        parsed = parseFloat(raw);
      }
    }
  } else if (hasComma) {
    const commaParts = raw.split(',');
    if (commaParts.length > 2) {
      // Multiples comas de miles: 1,000,000 -> 1000000
      parsed = parseFloat(raw.replace(/,/g, ''));
    } else {
      const decimals = commaParts[1];
      if (decimals.length === 3) {
        // Formato COP / miles: 10,000 -> 10000
        parsed = parseFloat(raw.replace(/,/g, ''));
      } else {
        // Decimal con coma: 250,50 -> 250.5
        parsed = parseFloat(raw.replace(',', '.'));
      }
    }
  } else {
    parsed = parseFloat(raw);
  }

  if (isNaN(parsed) || parsed <= 0) {
    return null;
  }

  return Number(parsed.toFixed(2));
};

export const extractCardLast4 = (fullText: string): string | null => {
  const patterns = [
    /(?:[•*xX]{2,4}\s*|termina(?:ción|cion| en)?\s+[*•xX]*\s*|(?:tarjeta|tc|tdc|cta|cuenta)\s+(?:terminada\s+en\s+|no\.?\s+|num\.?\s+)?[*•xX]*\s*)(\d{4})/i,
    /(?:\*|\bterminada en\s+|\bcuenta\s+|\btarjeta\s+)(\d{4})\b/i,
  ];

  for (const regex of patterns) {
    const match = fullText.match(regex);
    if (match && match[1]) {
      return match[1];
    }
  }

  return null;
};

export const parseNotification = (data: NotificationData): ParsedNotification => {
  const title = (data.title || '').trim();
  const text = (data.text || '').trim();
  const fullText = `${title} ${text}`;
  const fullLower = fullText.toLowerCase();

  const amount = parseSmartAmount(fullText);
  const cardLast4 = extractCardLast4(fullText);

  // 1. Identificar Banco
  let bankName = 'General';
  let origin = 'automático';
  let categoryName: string | null = null;
  let type: 'gasto' | 'ingreso' = 'gasto';
  let merchant = title || 'Transacción';
  let note = text || (cardLast4 ? `Cargo automático (${cardLast4})` : 'Cargo automático');

  if (isGooglePayNotification(data)) {
    bankName = 'Google Pay';
    origin = 'automático_google_pay';
    categoryName = 'Google Pay';
    merchant = title || 'Google Pay';
    note = text || (cardLast4 ? `Cargo automático Google Pay (${cardLast4})` : 'Cargo automático Google Pay');

    if (
      fullLower.includes('reembolso') ||
      fullLower.includes('abono') ||
      fullLower.includes('devuelto') ||
      fullLower.includes('deposito')
    ) {
      type = 'ingreso';
    } else {
      type = 'gasto';
    }
  } else if (isLuloNotification(data)) {
    bankName = 'Lulo Bank';
    origin = 'automático_lulobank';
    categoryName = 'Transferencias';

    const isIncome =
      fullLower.includes('recibiste') ||
      fullLower.includes('te transfirieron') ||
      fullLower.includes('te enviaron') ||
      fullLower.includes('abono') ||
      fullLower.includes('deposito') ||
      fullLower.includes('depósito') ||
      fullLower.includes('recibido') ||
      fullLower.includes('transferencia recibida');

    const isExpense =
      fullLower.includes('enviaste') ||
      fullLower.includes('transferiste') ||
      fullLower.includes('compra') ||
      fullLower.includes('pago') ||
      fullLower.includes('retiro') ||
      fullLower.includes('transferencia enviada');

    if (isIncome) {
      type = 'ingreso';
    } else if (isExpense) {
      type = 'gasto';
    } else if (/\bde\s+/i.test(fullText)) {
      type = 'ingreso';
    } else {
      type = title.toLowerCase().includes('recib') ? 'ingreso' : 'gasto';
    }

    // Extraccion de remitente / destinatario
    const deMatch = fullText.match(/\bde\s+([A-ZÁÉÍÓÚÑa-záéíóúñ\s\.\-]{3,50})(?:\.|\s+por|\s+a|\s*$)/i);
    const aMatch = fullText.match(/\ba\s+([A-ZÁÉÍÓÚÑa-záéíóúñ\s\.\-]{3,50})(?:\.|\s+por|\s+desde|\s*$)/i);

    if (deMatch && deMatch[1]) {
      merchant = deMatch[1].trim().replace(/\.$/, '');
    } else if (aMatch && aMatch[1]) {
      merchant = aMatch[1].trim().replace(/\.$/, '');
    } else {
      merchant = title || 'Lulo Bank';
    }

    note = text || (type === 'ingreso' ? `Transferencia recibida Lulo Bank (${merchant})` : `Transferencia enviada Lulo Bank (${merchant})`);
  } else if (isNequiNotification(data)) {
    bankName = 'Nequi';
    origin = 'automático_nequi';
    categoryName = 'Transferencias';

    const isExpense =
      fullLower.includes('envío de plata') ||
      fullLower.includes('envio de plata') ||
      fullLower.includes('enviaste') ||
      fullLower.includes('pago') ||
      fullLower.includes('compra') ||
      fullLower.includes('retiro') ||
      fullLower.includes('sacaste') ||
      fullLower.includes('transferiste') ||
      fullLower.includes('envío exitoso') ||
      fullLower.includes('envio exitoso');

    const isIncome =
      fullLower.includes('recibiste') ||
      fullLower.includes('te enviaron plata') ||
      fullLower.includes('te enviaron') ||
      fullLower.includes('abono') ||
      fullLower.includes('bolsillo') ||
      fullLower.includes('te llegó') ||
      fullLower.includes('te llego') ||
      fullLower.includes('recarga');

    if (isExpense) {
      type = 'gasto';
    } else if (isIncome) {
      type = 'ingreso';
    } else {
      type = fullLower.includes('enví') || fullLower.includes('envi') ? 'gasto' : 'ingreso';
    }

    merchant = title || 'Nequi';
    note = text || `${title}: Movimiento Nequi`;
  } else if (isBBVANotification(data)) {
    bankName = 'BBVA';
    origin = 'automático_bbva';
    categoryName = 'General';

    const isIncome =
      fullLower.includes('depósito') ||
      fullLower.includes('deposito') ||
      fullLower.includes('depósitos') ||
      fullLower.includes('depositos') ||
      fullLower.includes('transferencia recibida') ||
      fullLower.includes('abono') ||
      fullLower.includes('abonos') ||
      fullLower.includes('nómina') ||
      fullLower.includes('nomina') ||
      fullLower.includes('recibiste') ||
      fullLower.includes('te transfirieron');

    const isExpense =
      fullLower.includes('compra') ||
      fullLower.includes('compras') ||
      fullLower.includes('cargo') ||
      fullLower.includes('cargos') ||
      fullLower.includes('retiro') ||
      fullLower.includes('retiros') ||
      fullLower.includes('transferencia enviada') ||
      fullLower.includes('transferiste') ||
      fullLower.includes('pago') ||
      fullLower.includes('pagaste');

    if (isIncome) {
      type = 'ingreso';
    } else if (isExpense) {
      type = 'gasto';
    } else {
      type = 'gasto';
    }

    merchant = title || 'BBVA';
    note = text || (cardLast4 ? `Movimiento BBVA (${cardLast4})` : 'Movimiento BBVA');
  }

  // 2. Evaluacion de estado
  let status: 'ready' | 'missing_amount' | 'missing_card' = 'ready';
  let statusText = 'Listo para procesar';

  if (!amount) {
    status = 'missing_amount';
    statusText = 'Falta monto';
  } else if (bankName === 'Google Pay' && !cardLast4) {
    status = 'missing_card';
    statusText = 'Falta tarjeta';
  }

  return {
    amount,
    cardLast4,
    merchant,
    note,
    bankName,
    type,
    origin,
    categoryName,
    status,
    statusText,
  };
};

export const triggerLocalNotification = async (
  amount: number,
  type: 'gasto' | 'ingreso',
  bankName: string,
  extraInfo?: string | null
): Promise<void> => {
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('moneyapp_transactions', {
        name: 'Transacciones Automaticas',
        importance: Notifications.AndroidImportance.HIGH,
        sound: 'default',
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#7C3AED',
      });
    }

    const typeWord = type === 'ingreso' ? 'ingreso' : 'gasto';
    const detail = extraInfo ? ` (${extraInfo})` : '';

    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Transacción automática registrada',
        body: `Se registró un ${typeWord} de $${amount} (${bankName})${detail}`,
        sound: true,
        priority: Notifications.AndroidNotificationPriority.HIGH,
      },
      trigger: null,
    });
  } catch (err) {
    console.error('Error disparando notificacion local:', err);
  }
};

export const notiProcesor = async (
  notificationData: NotificationData
): Promise<boolean> => {
  try {
    if (!isSupportedNotification(notificationData)) {
      return false;
    }

    const parsed = parseNotification(notificationData);
    if (parsed.status !== 'ready' || !parsed.amount) {
      return false;
    }

    if (parsed.bankName === 'Google Pay' && !parsed.cardLast4) {
      return false;
    }

    // 1. Validar deduplicacion cruzada y exacta
    const { isDuplicate, isCrossApp } = await checkDuplicateNotification(
      parsed.amount,
      parsed.type,
      parsed.bankName,
      parsed.cardLast4
    );

    // Si es un duplicado exacto, se descarta por completo (ya registrado)
    if (isDuplicate) {
      console.log(
        `Notificacion duplicada exacta de ${parsed.bankName} ignorada en cliente`
      );
      return false;
    }

    // 2. Notificacion local inmediata al usuario (solo si no es cross-app para evitar doble sonido o banner)
    if (!isCrossApp) {
      await triggerLocalNotification(
        parsed.amount,
        parsed.type,
        parsed.bankName,
        parsed.merchant
      );
    } else {
      console.log(
        `Notificacion cross-app detectada para ${parsed.bankName} ($${parsed.amount}): silenciando alerta local pero sincronizando con backend`
      );
    }

    // 3. Encolar en almacenamiento offline como AutoTransactionDTO
    const txPayload: AutoTransactionDTO = {
      amount: parsed.amount,
      type: parsed.type,
      cardLast4: parsed.cardLast4,
      bankName: parsed.bankName,
      merchant: parsed.merchant,
      note: parsed.note,
      date: new Date().toISOString(),
      origin: parsed.origin,
      categoryName: parsed.categoryName,
    };
    await enqueueTransaction(txPayload);

    // 4. Intentar envio inmediato al backend
    await flushOfflineQueue();

    return true;
  } catch (error) {
    console.error('Error procesando notificacion bancaria automatica:', error);
    return false;
  }
};