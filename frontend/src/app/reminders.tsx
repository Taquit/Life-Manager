import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Notice, ScreenHeader } from '@/components/ui/Form';
import { Radii, ThemeTokens } from '@/constants/theme';
import { cardsApi, getApiErrorMessage, servicesApi } from '@/services/api';
import type { ReminderSettings } from '@/services/reminderPlan';
import { getReminderSettings, hasReminderPermission, saveReminderSettings } from '@/services/reminders';
import { frequencyLabel } from '@/utils/services';

interface Item {
  key: string;
  name: string;
  detail: string;
}

export default function RemindersScreen() {
  const router = useRouter();
  const [settings, setSettings] = useState<ReminderSettings | null>(null);
  const [allowed, setAllowed] = useState(true);
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getReminderSettings().then(setSettings);
    hasReminderPermission().then(setAllowed);
    Promise.all([servicesApi.getAll(), cardsApi.getAll()])
      .then(([services, cards]) =>
        setItems([
          ...services
            .filter((service) => service.recurring || service.state !== 'pagado')
            .map((service) => ({
              key: `service:${service.id}`,
              name: service.name,
              detail: service.recurring ? frequencyLabel(service.frequencyMonths) : 'Una sola vez',
            })),
          ...cards
            .filter((card) => card.type === 'credito' && card.payDay)
            .map((card) => ({
              key: `card:${card.id}`,
              name: `Tarjeta ${card.alias || card.banco}`,
              detail: `Pago el día ${card.payDay}`,
            })),
        ])
      )
      .catch((err) => setError(getApiErrorMessage(err)));
  }, []);

  const change = async (next: ReminderSettings) => {
    setSettings(next);
    if (next.enabled && !(await hasReminderPermission(true))) {
      setAllowed(false);
      Alert.alert(
        'Falta el permiso',
        'Permite las notificaciones de Life-Manager en los ajustes del teléfono.',
        [
          { text: 'Ahora no', style: 'cancel' },
          { text: 'Abrir ajustes', onPress: () => Linking.openSettings() },
        ]
      );
    } else {
      setAllowed(true);
    }
    await saveReminderSettings(next);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScreenHeader title="Recordatorios" onBack={() => router.back()} />
      {!settings ? (
        <ActivityIndicator size="large" color={ThemeTokens.brandFill} style={{ marginTop: 40 }} />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.intro}>
            Te avisamos a las 9:00: tres días antes, el día que vence y el siguiente si sigue sin
            pagar. El aviso solo dice el nombre, nunca el monto.
          </Text>
          <Row
            name="Recordatorios de pago"
            detail="Servicios y tarjetas de crédito"
            value={settings.enabled}
            onChange={(enabled) => change({ ...settings, enabled })}
          />
          {settings.enabled && !allowed && (
            <Notice tone="warning">
              El teléfono no permite notificaciones de la app, así que no llegarán.
            </Notice>
          )}
          {error && <Notice tone="error">{error}</Notice>}
          {settings.enabled && items && items.length > 0 && (
            <>
              <Text style={styles.sectionTitle}>Avisarme de</Text>
              {items.map((item) => (
                <Row
                  key={item.key}
                  name={item.name}
                  detail={item.detail}
                  value={!settings.muted.includes(item.key)}
                  onChange={(on) =>
                    change({
                      ...settings,
                      muted: on
                        ? settings.muted.filter((key) => key !== item.key)
                        : [...settings.muted, item.key],
                    })
                  }
                />
              ))}
            </>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function Row({
  name,
  detail,
  value,
  onChange,
}: {
  name: string;
  detail: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text style={styles.name}>{name}</Text>
        <Text style={styles.detail}>{detail}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={name}
        trackColor={{ false: ThemeTokens.surfaceTrack, true: ThemeTokens.brandFill }}
        thumbColor={value ? ThemeTokens.incomeText : ThemeTokens.placeholder}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: ThemeTokens.background },
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  intro: { fontSize: 13, lineHeight: 19, color: ThemeTokens.textSecondary, marginBottom: 20 },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: ThemeTokens.textPrimary,
    marginTop: 16,
    marginBottom: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: ThemeTokens.surface,
    borderRadius: Radii.input,
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 10,
  },
  name: { fontSize: 15, fontWeight: '600', color: ThemeTokens.textPrimary },
  detail: { fontSize: 12.5, color: ThemeTokens.textTertiary, marginTop: 2 },
});
