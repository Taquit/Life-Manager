import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { dayToDate } from '../utils/dates';
import { cardsApi, servicesApi } from './api';
import { withLock } from './lock';
import { planReminders, REMINDER_HOUR, ReminderSettings } from './reminderPlan';

const SETTINGS_KEY = '@moneyapp_reminders';
const CHANNEL = 'moneyapp_reminders';
const ID_PREFIX = 'reminder:';

export const getReminderSettings = async (): Promise<ReminderSettings> => {
  const stored = await AsyncStorage.getItem(SETTINGS_KEY).catch(() => null);
  return { enabled: true, muted: [], ...(stored ? JSON.parse(stored) : {}) };
};

export const saveReminderSettings = async (settings: ReminderSettings): Promise<void> => {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  await syncReminders();
};

const cancelScheduled = async () => {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((item) => item.identifier.startsWith(ID_PREFIX))
      .map((item) => Notifications.cancelScheduledNotificationAsync(item.identifier))
  );
};

// Al cerrar sesion no deben quedar avisos de esa cuenta
export const cancelReminders = async (): Promise<void> => {
  if (Platform.OS === 'web') return;
  await withLock(SETTINGS_KEY, cancelScheduled).catch((error) =>
    console.error('Error cancelando los recordatorios:', error)
  );
};

export const hasReminderPermission = async (ask = false): Promise<boolean> => {
  if (Platform.OS === 'web') return false;
  const current = await Notifications.getPermissionsAsync();
  if (current.granted || !ask) return current.granted;
  return (await Notifications.requestPermissionsAsync()).granted;
};

// Rehace todos los recordatorios con lo que falta por pagar. Se llama al abrir la app y despues
// de cada cambio, asi que lo ya pagado deja de avisar.
export const syncReminders = async (): Promise<void> => {
  if (Platform.OS === 'web') return;
  try {
    await withLock(SETTINGS_KEY, async () => {
      if (!(await hasReminderPermission())) return;
      // Primero los datos: sin conexion se conservan los recordatorios que ya habia
      const [services, cards, settings] = await Promise.all([
        servicesApi.getAll(),
        cardsApi.getAll(),
        getReminderSettings(),
      ]);
      await cancelScheduled();
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync(CHANNEL, {
          name: 'Recordatorios de pago',
          importance: Notifications.AndroidImportance.DEFAULT,
        });
      }
      for (const { day, title, body, url } of planReminders(services, cards, settings)) {
        const date = dayToDate(day);
        date.setHours(REMINDER_HOUR, 0, 0, 0);
        await Notifications.scheduleNotificationAsync({
          identifier: `${ID_PREFIX}${day}`,
          content: { title, body, data: { url } },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date,
            channelId: CHANNEL,
          },
        });
      }
    });
  } catch (error) {
    console.error('Error programando los recordatorios:', error);
  }
};
