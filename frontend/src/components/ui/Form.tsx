import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { SymbolView } from 'expo-symbols';
import { FormScrollView, KeyboardAvoider } from '@/components/KeyboardForm';
import { Radii, ThemeTokens } from '@/constants/theme';
import { dayToDate, localDay, relativeDayLabel } from '@/utils/dates';

export function ScreenHeader({
  title,
  onBack,
  right,
}: {
  title: string;
  onBack: () => void;
  right?: ReactNode;
}) {
  return (
    <View style={styles.header}>
      <Pressable onPress={onBack} style={styles.headerButton} accessibilityLabel="Volver">
        <SymbolView
          name={{ ios: 'chevron.backward', android: 'arrow_back', web: 'arrow_back' }}
          size={22}
          tintColor={ThemeTokens.textPrimary}
        />
      </Pressable>
      <Text style={styles.headerTitle} numberOfLines={1}>
        {title}
      </Text>
      {right ?? <View style={styles.headerSpacer} />}
    </View>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Input({ style, ...props }: TextInputProps) {
  return (
    <TextInput
      placeholderTextColor={ThemeTokens.placeholder}
      {...props}
      style={[styles.input, style]}
    />
  );
}

export interface ChipOption<T> {
  value: T;
  label: string;
  color?: string | null;
}

// Una opcion entre varias. Con `wrap` se reparten en renglones en lugar de desplazarse.
export function Chips<T extends string | number | null>({
  options,
  value,
  onChange,
  wrap,
}: {
  options: ChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
  wrap?: boolean;
}) {
  const chips = options.map((option) => {
    const selected = option.value === value;
    const fill = option.color || ThemeTokens.brandFill;
    return (
      <Pressable
        key={String(option.value)}
        style={[styles.chip, selected && { backgroundColor: fill, borderColor: fill }]}
        onPress={() => onChange(option.value)}
        accessibilityRole="radio"
        accessibilityState={{ selected }}
      >
        <Text
          style={[
            styles.chipText,
            selected && { color: textOn(fill), fontWeight: '700' },
          ]}
        >
          {option.label}
        </Text>
      </Pressable>
    );
  });
  if (wrap) return <View style={styles.chipsWrap}>{chips}</View>;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.chipsRow}
    >
      {chips}
    </ScrollView>
  );
}

// Texto legible sobre el color que eligio el usuario
const textOn = (hex: string): string => {
  const value = parseInt(hex.replace('#', ''), 16);
  if (isNaN(value)) return ThemeTokens.textPrimary;
  const light = 0.299 * (value >> 16) + 0.587 * ((value >> 8) & 255) + 0.114 * (value & 255);
  return light > 150 ? ThemeTokens.background : ThemeTokens.textPrimary;
};

// Elige un dia "AAAA-MM-DD"
export function DateField({
  value,
  onChange,
  max,
  min,
  placeholder = 'Elegir fecha',
}: {
  value: string | null;
  onChange: (day: string) => void;
  max?: string;
  min?: string;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable style={styles.dateButton} onPress={() => setOpen(!open)}>
        <SymbolView
          name={{ ios: 'calendar', android: 'event', web: 'event' }}
          size={18}
          tintColor={ThemeTokens.textSecondary}
        />
        <Text style={[styles.dateText, !value && { color: ThemeTokens.placeholder }]}>
          {value ? relativeDayLabel(value) : placeholder}
        </Text>
      </Pressable>
      {open && Platform.OS !== 'web' && (
        <DateTimePicker
          value={dayToDate(value ?? localDay())}
          mode="date"
          maximumDate={max ? dayToDate(max) : undefined}
          minimumDate={min ? dayToDate(min) : undefined}
          onValueChange={(_event, date) => {
            if (Platform.OS === 'android') setOpen(false);
            onChange(localDay(date));
          }}
          onDismiss={() => setOpen(false)}
        />
      )}
    </>
  );
}

export function Button({
  title,
  onPress,
  loading,
  disabled,
  kind = 'primary',
  style,
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  kind?: 'primary' | 'secondary' | 'danger';
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      style={[styles.button, styles[kind], (disabled || loading) && { opacity: 0.6 }, style]}
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
    >
      {loading ? (
        <ActivityIndicator color={ThemeTokens.textPrimary} />
      ) : (
        <Text style={[styles.buttonText, kind === 'secondary' && { color: ThemeTokens.brandSoftText }]}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}

// Formulario que sube desde abajo, por encima del teclado
export function Sheet({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoider style={styles.sheetBackdrop}>
        <Pressable style={styles.sheetOutside} onPress={onClose} accessibilityLabel="Cerrar" />
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Cerrar">
              <SymbolView
                name={{ ios: 'xmark', android: 'close', web: 'close' }}
                size={22}
                tintColor={ThemeTokens.textSecondary}
              />
            </Pressable>
          </View>
          <FormScrollView>{children}</FormScrollView>
        </View>
      </KeyboardAvoider>
    </Modal>
  );
}

export function Notice({
  children,
  tone = 'info',
}: {
  children: ReactNode;
  tone?: 'info' | 'warning' | 'error';
}) {
  return (
    <View style={[styles.notice, styles[tone]]}>
      {typeof children === 'string' ? <Text style={styles.noticeText}>{children}</Text> : children}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
    gap: 12,
  },
  headerButton: {
    width: 40,
    height: 40,
    borderRadius: Radii.icon,
    backgroundColor: ThemeTokens.surface,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 20,
    fontWeight: '700',
    color: ThemeTokens.textPrimary,
  },
  headerSpacer: { width: 40 },
  field: { marginBottom: 20 },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: ThemeTokens.textSecondary,
    marginBottom: 8,
  },
  hint: { fontSize: 12, lineHeight: 17, color: ThemeTokens.textTertiary, marginTop: 6 },
  input: {
    backgroundColor: ThemeTokens.surface,
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
    borderRadius: Radii.input,
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: ThemeTokens.textPrimary,
    fontSize: 15,
  },
  chipsRow: { gap: 8, paddingVertical: 2 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radii.full,
    backgroundColor: ThemeTokens.surface,
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
  },
  chipText: { fontSize: 13, fontWeight: '500', color: ThemeTokens.textSecondary },
  dateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: ThemeTokens.surface,
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
    borderRadius: Radii.input,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  dateText: { fontSize: 15, color: ThemeTokens.textPrimary },
  button: {
    minHeight: 50,
    borderRadius: Radii.button,
    paddingHorizontal: 16,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: { backgroundColor: ThemeTokens.brandFill },
  secondary: {
    backgroundColor: ThemeTokens.surfaceTrack,
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
  },
  danger: { backgroundColor: ThemeTokens.expenseFill },
  buttonText: { fontSize: 15, fontWeight: '700', color: ThemeTokens.textPrimary },
  sheetBackdrop: { justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.6)' },
  sheetOutside: { flex: 1, minHeight: 60 },
  sheet: {
    flexShrink: 1,
    backgroundColor: ThemeTokens.background,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
    padding: 20,
    paddingBottom: 32,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
  },
  sheetTitle: { flex: 1, fontSize: 18, fontWeight: '700', color: ThemeTokens.textPrimary },
  notice: {
    borderRadius: Radii.input,
    borderWidth: 1,
    padding: 14,
    marginBottom: 20,
  },
  info: { backgroundColor: ThemeTokens.surface, borderColor: ThemeTokens.borderSubtle },
  warning: { backgroundColor: ThemeTokens.pendingBg, borderColor: ThemeTokens.pendingText },
  error: { backgroundColor: ThemeTokens.overdueBg, borderColor: ThemeTokens.expenseText },
  noticeText: { fontSize: 13, lineHeight: 19, color: ThemeTokens.textPrimary },
});
