import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = '@moneyapp_recent_gpay_notis';
const EXACT_DUPLICATE_WINDOW_MS = 2 * 60 * 1000; // 2 minutos
const CROSS_APP_WINDOW_MS = 90 * 1000; // 90 segundos
const MAX_STORED_ITEMS = 50;

export interface RecentNotification {
  amount: number;
  type: 'gasto' | 'ingreso';
  bankName: string;
  cardLast4?: string | null;
  timestamp: number;
}

export interface DeduplicationResult {
  isDuplicate: boolean;
  isCrossApp: boolean;
}

export const checkDuplicateNotification = async (
  amount: number,
  type: 'gasto' | 'ingreso',
  bankName: string,
  cardLast4?: string | null
): Promise<DeduplicationResult> => {
  try {
    const now = Date.now();
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    let items: RecentNotification[] = stored ? JSON.parse(stored) : [];

    // Limpiar entradas que superen la ventana maxima de 2 minutos
    items = items.filter((item) => now - item.timestamp < EXACT_DUPLICATE_WINDOW_MS);

    const normalizedCurrentBank = (bankName || '').trim().toLowerCase();

    // 1. Validar duplicado exacto: mismo monto, mismo tipo y misma tarjeta/banco dentro de 2 minutos
    const isExactDuplicate = items.some((item) => {
      if (item.amount !== amount) {
        return false;
      }

      const itemType = item.type || 'gasto';
      if (itemType !== type) {
        return false;
      }

      const itemBank = (item.bankName || item.cardLast4 || '').trim().toLowerCase();
      if (itemBank !== normalizedCurrentBank) {
        return false;
      }

      // Si ambos tienen ultimos 4 digitos, deben coincidir
      if (item.cardLast4 && cardLast4) {
        return item.cardLast4 === cardLast4;
      }

      return true;
    });

    if (isExactDuplicate) {
      return {
        isDuplicate: true,
        isCrossApp: false,
      };
    }

    // 2. Validar duplicado cross-app: solo para gastos, si hubo otro gasto con el mismo monto en los ultimos 90 segundos de un banco/billetera diferente
    const isCrossApp =
      type === 'gasto' &&
      items.some((item) => {
        const itemType = item.type || 'gasto';
        const itemBank = (item.bankName || item.cardLast4 || '').trim().toLowerCase();
        const isRecent = now - item.timestamp < CROSS_APP_WINDOW_MS;
        const isDifferentBank = itemBank !== normalizedCurrentBank;

        return (
          itemType === 'gasto' &&
          item.amount === amount &&
          isRecent &&
          isDifferentBank
        );
      });

    // Registrar la notificacion actual
    items.unshift({
      amount,
      type,
      bankName,
      cardLast4: cardLast4 ?? null,
      timestamp: now,
    });

    if (items.length > MAX_STORED_ITEMS) {
      items.length = MAX_STORED_ITEMS;
    }

    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(items));

    return {
      isDuplicate: false,
      isCrossApp,
    };
  } catch (error) {
    console.error('Error en checkDuplicateNotification:', error);
    return {
      isDuplicate: false,
      isCrossApp: false,
    };
  }
};

export const isDuplicateNotification = async (
  amount: number,
  cardLast4OrKey: string = 'auto'
): Promise<boolean> => {
  try {
    const result = await checkDuplicateNotification(
      amount,
      'gasto',
      cardLast4OrKey,
      cardLast4OrKey
    );
    return result.isDuplicate;
  } catch (error) {
    console.error('Error en isDuplicateNotification:', error);
    return false;
  }
};

export const clearNotificationHistory = async (): Promise<void> => {
  try {
    await AsyncStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.error('Error limpiando historial de notificaciones:', error);
  }
};
