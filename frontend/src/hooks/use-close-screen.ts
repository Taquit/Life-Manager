import { useCallback } from 'react';
import { BackHandler } from 'react-native';
import { useFocusEffect, useNavigation, useRouter } from 'expo-router';

/**
 * Cierra una pantalla de una pestaña y vuelve a donde se abrió. Si se abrió desde otra pestaña es
 * la única de la suya: antes de volver se cambia por la lista, para que la pestaña no se quede en
 * un formulario ya guardado.
 */
export function useCloseScreen(list: '/(tabs)/transaccion' | '/(tabs)/cards') {
  const router = useRouter();
  const navigation = useNavigation();

  const close = useCallback(() => {
    const isOnly = (navigation.getState()?.routes.length ?? 0) <= 1;
    if (isOnly) router.replace(list as any);
    if (!isOnly || router.canGoBack()) router.back();
  }, [router, navigation, list]);

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        close();
        return true;
      });
      return () => subscription.remove();
    }, [close])
  );

  return close;
}
