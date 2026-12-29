import AsyncStorage from '@react-native-async-storage/async-storage';
import 'expo-router/entry';
import { AppRegistry, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { RNAndroidNotificationListenerHeadlessJsName } from 'react-native-android-notification-listener';
import { withLock } from './src/services/lock';
import { bankOf } from './src/services/notiParser';
import { notiProcesor } from './src/services/notiProcesor';

// Configuracion para mostrar alertas locales en primer plano cuando la app esta abierta
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

const DEBUG_KEY = '@debug_notifications';

const headlessNotificationListener = async ({ notification }) => {
  if (!notification) return;
  try {
    const data = typeof notification === 'string' ? JSON.parse(notification) : notification;

    // Solo las apps de bancos admitidas. El resto ni se guarda ni se lee.
    if (!bankOf(data)) return;
    if (!data.time) data.time = Date.now();

    // Copia para la pantalla de depuracion (maximo 50). Sin iconos ni imagenes, que ocupan mucho.
    const { app, title, text, bigText, time } = data;
    await withLock(DEBUG_KEY, async () => {
      const stored = await AsyncStorage.getItem(DEBUG_KEY);
      const recent = [{ app, title, text, bigText, time }, ...(stored ? JSON.parse(stored) : [])];
      await AsyncStorage.setItem(DEBUG_KEY, JSON.stringify(recent.slice(0, 50)));
    });

    await notiProcesor(data);
  } catch (error) {
    console.error('Error procesando el aviso:', error);
  }
};

// Se registra la tarea en segundo plano (Headless JS) para escuchar notificaciones solo en Android
if (Platform.OS === 'android' && typeof AppRegistry.registerHeadlessTask === 'function') {
  AppRegistry.registerHeadlessTask(
    RNAndroidNotificationListenerHeadlessJsName,
    () => headlessNotificationListener
  );
}
