import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { CategoryIcon } from '@/components/CategoryIcon';
import { PayServiceSheet } from '@/components/services/PayServiceSheet';
import { ServiceFormSheet } from '@/components/services/ServiceFormSheet';
import { Button, Notice } from '@/components/ui/Form';
import { Radii, ThemeTokens } from '@/constants/theme';
import { categoriesApi, getApiErrorMessage, servicesApi } from '@/services/api';
import { syncReminders } from '@/services/reminders';
import { Category, Service } from '@/types';
import { monthLabel } from '@/utils/dates';
import { formatMoney } from '@/utils/format';
import { frequencyLabel, isUnpaid, statusText } from '@/utils/services';

const TABS = [
  { key: 'pendientes', label: 'Por pagar', show: isUnpaid },
  { key: 'corriente', label: 'Al corriente', show: (service: Service) => !isUnpaid(service) },
  { key: 'todos', label: 'Todos', show: () => true },
] as const;

const STATUS_COLOR: Record<Service['state'], string> = {
  vencido: ThemeTokens.expenseText,
  pendiente: ThemeTokens.pendingText,
  pagado: ThemeTokens.incomeText,
  programado: ThemeTokens.textSecondary,
};

export default function ServiciosScreen() {
  const router = useRouter();
  // Un recordatorio abre directamente el pago del servicio
  const { pay } = useLocalSearchParams<{ pay?: string }>();
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('pendientes');
  const [services, setServices] = useState<Service[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [paying, setPaying] = useState<Service | null>(null);
  const [form, setForm] = useState<{ service: Service | null } | null>(null);

  const load = useCallback(async () => {
    try {
      setServices(await servicesApi.getAll());
      setError(null);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      categoriesApi.getAll('gasto').then(setCategories).catch(() => {});
    }, [load])
  );

  useEffect(() => {
    if (!pay || !services) return;
    const service = services.find((item) => item.id === pay);
    if (service && isUnpaid(service)) setPaying(service);
    router.setParams({ pay: undefined });
  }, [pay, services, router]);

  const onChanged = () => {
    setPaying(null);
    setForm(null);
    load();
    syncReminders();
  };

  const confirmUndo = (service: Service) => {
    const skipped = service.currentPayment?.status === 'omitido';
    const period = monthLabel(service.currentPeriod).toLowerCase();
    Alert.alert(
      skipped ? '¿Quitar la omisión?' : '¿Deshacer el pago?',
      skipped
        ? `${service.name} volverá a estar pendiente en ${period}.`
        : `${service.name} volverá a estar pendiente en ${period}. Si el gasto se creó al pagarlo, se elimina.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Deshacer',
          onPress: async () => {
            try {
              await servicesApi.undoPay(service.id, service.currentPeriod);
              onChanged();
            } catch (err) {
              Alert.alert('No se pudo deshacer', getApiErrorMessage(err));
            }
          },
        },
      ]
    );
  };

  const unpaid = useMemo(() => (services ?? []).filter(isUnpaid), [services]);
  const totalPending = unpaid.reduce((sum, s) => sum + s.amount * s.pendingPeriods.length, 0);
  const overdueCount = unpaid.filter((s) => s.state === 'vencido').length;
  const shown = (services ?? []).filter(TABS.find((item) => item.key === tab)!.show);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Servicios</Text>
        <Pressable
          style={styles.addButton}
          onPress={() => setForm({ service: null })}
          accessibilityLabel="Nuevo servicio"
        >
          <SymbolView
            name={{ ios: 'plus', android: 'add', web: 'add' }}
            size={20}
            tintColor={ThemeTokens.textPrimary}
          />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
            tintColor={ThemeTokens.brandFill}
          />
        }
      >
        <View style={styles.hero}>
          <Text style={styles.heroLabel}>POR PAGAR</Text>
          <View style={styles.heroRow}>
            <Text style={styles.heroAmount}>{formatMoney(totalPending)}</Text>
            <Text style={[styles.heroCount, overdueCount > 0 && { color: ThemeTokens.expenseText }]}>
              {overdueCount > 0
                ? `${overdueCount} ${overdueCount === 1 ? 'vencido' : 'vencidos'}`
                : `${unpaid.length} ${unpaid.length === 1 ? 'pendiente' : 'pendientes'}`}
            </Text>
          </View>
        </View>

        <View style={styles.tabs}>
          {TABS.map((item) => {
            const selected = tab === item.key;
            return (
              <Pressable
                key={item.key}
                style={[styles.tab, selected && styles.tabActive]}
                onPress={() => setTab(item.key)}
              >
                <Text style={[styles.tabText, selected && styles.tabTextActive]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {error && (
          <Notice tone="error">
            <Text style={styles.errorText}>{error}</Text>
            <Button title="Reintentar" kind="secondary" onPress={load} style={{ marginTop: 12 }} />
          </Notice>
        )}

        {!services ? (
          !error && <ActivityIndicator size="large" color={ThemeTokens.brandFill} style={{ marginTop: 40 }} />
        ) : shown.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>
              {tab === 'pendientes' && services.length > 0
                ? 'No debes ningún servicio'
                : 'No hay servicios aquí'}
            </Text>
            {services.length === 0 && (
              <Text style={styles.emptyText}>
                Toca + para registrar tus recibos de luz, agua, suscripciones o renta.
              </Text>
            )}
          </View>
        ) : (
          <View style={styles.list}>
            {shown.map((service, index) => {
              const settled = service.state === 'pagado';
              return (
                <Pressable
                  key={service.id}
                  style={[styles.row, index < shown.length - 1 && styles.divider]}
                  onPress={() => setForm({ service })}
                >
                  <CategoryIcon
                    name={service.name}
                    size={42}
                    iconSize={22}
                    borderRadius={12}
                    style={{ marginRight: 12 }}
                  />
                  <View style={styles.details}>
                    <Text style={styles.name} numberOfLines={1}>
                      {service.name}
                    </Text>
                    <Text style={styles.amount}>
                      {formatMoney(service.amount)}
                      <Text style={styles.frequency}>
                        {service.recurring
                          ? ` · ${frequencyLabel(service.frequencyMonths)}`
                          : ' · Una sola vez'}
                      </Text>
                    </Text>
                    <Text style={[styles.status, { color: STATUS_COLOR[service.state] }]}>
                      {statusText(service)}
                    </Text>
                  </View>
                  <Pressable
                    style={[styles.action, settled && styles.actionPaid]}
                    onPress={(event) => {
                      event.stopPropagation();
                      if (settled) confirmUndo(service);
                      else setPaying(service);
                    }}
                    hitSlop={6}
                  >
                    <Text style={[styles.actionText, settled && { color: ThemeTokens.textSecondary }]}>
                      {settled ? 'Deshacer' : 'Pagar'}
                    </Text>
                  </Pressable>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>

      {paying && (
        <PayServiceSheet service={paying} onClose={() => setPaying(null)} onDone={onChanged} />
      )}
      {form && (
        <ServiceFormSheet
          service={form.service}
          categories={categories}
          onClose={() => setForm(null)}
          onDone={onChanged}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: ThemeTokens.background },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
  },
  headerTitle: { fontSize: 24, fontWeight: '700', color: ThemeTokens.textPrimary },
  addButton: {
    width: 40,
    height: 40,
    borderRadius: Radii.icon,
    backgroundColor: ThemeTokens.surface,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
  },
  content: { paddingHorizontal: 20, paddingBottom: 100 },
  hero: {
    backgroundColor: ThemeTokens.pendingBg,
    borderRadius: Radii.card,
    padding: 20,
    marginBottom: 20,
  },
  heroLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: ThemeTokens.pendingText,
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  heroRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroAmount: {
    fontSize: 30,
    fontWeight: '700',
    color: ThemeTokens.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  heroCount: { fontSize: 14, fontWeight: '700', color: ThemeTokens.pendingText },
  tabs: {
    flexDirection: 'row',
    backgroundColor: ThemeTokens.surface,
    borderRadius: Radii.input,
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
    padding: 4,
    height: 48,
    marginBottom: 20,
  },
  tab: { flex: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  tabActive: { backgroundColor: ThemeTokens.brandFill },
  tabText: { fontSize: 13.5, fontWeight: '600', color: ThemeTokens.textSecondary },
  tabTextActive: { color: ThemeTokens.textPrimary, fontWeight: '700' },
  errorText: { fontSize: 13, color: ThemeTokens.textPrimary },
  list: {
    backgroundColor: ThemeTokens.surface,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  divider: { borderBottomWidth: 1, borderBottomColor: ThemeTokens.surfaceTrack },
  details: { flex: 1, marginRight: 10 },
  name: { fontSize: 16, fontWeight: '700', color: ThemeTokens.textPrimary },
  amount: {
    fontSize: 14,
    fontWeight: '600',
    color: ThemeTokens.textPrimary,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  frequency: { fontWeight: '400', color: ThemeTokens.textTertiary },
  status: { fontSize: 12.5, fontWeight: '600', marginTop: 3 },
  action: {
    borderRadius: Radii.full,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: ThemeTokens.brandFill,
  },
  actionPaid: { backgroundColor: ThemeTokens.surfaceTrack },
  actionText: { fontSize: 13, fontWeight: '700', color: ThemeTokens.textPrimary },
  empty: { paddingTop: 40, alignItems: 'center' },
  emptyTitle: { fontSize: 16, fontWeight: '600', color: ThemeTokens.textPrimary, marginBottom: 6 },
  emptyText: {
    fontSize: 13,
    color: ThemeTokens.textTertiary,
    textAlign: 'center',
    paddingHorizontal: 30,
    lineHeight: 18,
  },
});
