import { useEffect, useRef } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  type KeyboardAvoidingViewProps,
  ScrollView,
  type ScrollViewProps,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

// Espacio que queda libre entre el campo activo y el borde del teclado
const FIELD_MARGIN = 24;

/**
 * Deja su contenido por encima del teclado. En Android la app dibuja de borde a borde y el
 * sistema ya no encoge la ventana al abrir el teclado, así que hace falta `padding` también ahí.
 * Debe ser hijo directo del contenedor que ocupa la pantalla (SafeAreaView o Modal): su posición
 * se mide respecto al padre.
 */
export function KeyboardAvoider({ style, ...props }: Omit<KeyboardAvoidingViewProps, 'behavior'>) {
  return <KeyboardAvoidingView {...props} behavior="padding" style={[styles.flex, style]} />;
}

/** ScrollView para formularios: mantiene visible el campo activo. Va dentro de KeyboardAvoider. */
export function FormScrollView({ onLayout, onScroll, onFocus, ...props }: ScrollViewProps) {
  const scrollRef = useRef<ScrollView>(null);
  const contentRef = useRef<View>(null!);
  const viewportHeight = useRef(0);
  const scrollY = useRef(0);

  const revealFocusedField = () => {
    const field = TextInput.State.currentlyFocusedInput?.(); // no existe en web
    if (!field || !contentRef.current || !Keyboard.isVisible()) return;

    field.measureLayout(contentRef.current, (_x, y, _width, height) => {
      const top = Math.max(y - FIELD_MARGIN, 0);
      const bottom = y + height + FIELD_MARGIN;
      if (bottom > scrollY.current + viewportHeight.current) {
        // Si el campo no cabe entero, manda su borde superior
        scrollRef.current?.scrollTo({ y: Math.min(bottom - viewportHeight.current, top) });
      } else if (top < scrollY.current) {
        scrollRef.current?.scrollTo({ y: top });
      }
    });
  };

  useEffect(() => {
    const subscription = Keyboard.addListener('keyboardDidShow', revealFocusedField);
    return () => subscription.remove();
  });

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={16}
      {...props}
      ref={scrollRef}
      innerViewRef={contentRef}
      onLayout={(event) => {
        // El teclado encoge esta vista: aquí ya se conoce el alto que queda libre
        viewportHeight.current = event.nativeEvent.layout.height;
        revealFocusedField();
        onLayout?.(event);
      }}
      onScroll={(event) => {
        scrollY.current = event.nativeEvent.contentOffset.y;
        onScroll?.(event);
      }}
      onFocus={(event) => {
        // Cambio de campo con el teclado ya abierto
        revealFocusedField();
        onFocus?.(event);
      }}
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
