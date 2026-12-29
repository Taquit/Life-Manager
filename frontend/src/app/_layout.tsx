import { DarkTheme, DefaultTheme, Slot, ThemeProvider, useRouter, useSegments } from 'expo-router';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { useColorScheme, AppState, Platform } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { flushOfflineQueue } from '@/services/offlineQueue';
import { syncReminders } from '@/services/reminders';

SplashScreen.preventAutoHideAsync();

// Este es el "guardia de seguridad" global de la app
function RootLayoutNav() {
  const { token, isLoading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;

    // Con los grupos, sabemos que cualquier pantalla dentro de (auth) no requiere sesión
    const inAuthGroup = segments[0] === '(auth)';

    if (!token && !inAuthGroup) {
      // Si no hay token y quiere entrar a la app, lo mandamos a login
      router.replace('/(auth)/login');
    } else if (token && inAuthGroup) {
      // Si ya tiene sesión pero quiere ver el login/registro, lo regresamos adentro
      router.replace('/');
    }
  }, [token, segments, isLoading]);

  // Al entrar y al volver a la app: enviar lo pendiente y poner al dia los recordatorios
  useEffect(() => {
    if (!token) return;
    const sync = async () => {
      await flushOfflineQueue();
      await syncReminders();
    };
    sync();
    const handleAppStateChange = (nextAppState: any) => {
      if (nextAppState === 'active') sync();
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => {
      subscription.remove();
    };
  }, [token]);

  return (
    <>
      <AnimatedSplashOverlay />
      {/* Slot cargará (auth)/_layout.tsx o (tabs)/_layout.tsx automáticamente dependiendo de la URL */}
      <Slot />
      {token && Platform.OS !== 'web' && <ReminderLinks />}
    </>
  );
}

// Tocar un recordatorio abre el servicio o la tarjeta
function ReminderLinks() {
  const router = useRouter();
  const response = Notifications.useLastNotificationResponse();
  const url = response?.notification.request.content.data?.url;

  useEffect(() => {
    if (typeof url !== 'string') return;
    router.push(url as any);
    Notifications.clearLastNotificationResponse();
  }, [url]);

  return null;
}

export default function RootLayout() {
  const colorScheme = useColorScheme();
  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <AuthProvider>
        <RootLayoutNav />
      </AuthProvider>
    </ThemeProvider>
  );
}
