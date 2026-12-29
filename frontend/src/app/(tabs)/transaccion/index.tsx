import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { TransactionRow } from '@/components/TransactionRow';
import { Button, Chips, Notice } from '@/components/ui/Form';
import { Radii, ThemeTokens } from '@/constants/theme';
import { categoriesApi, getApiErrorMessage, transactionsApi } from '@/services/api';
import { Category, Transaction, TransactionFilters, TransactionPage } from '@/types';
import { addMonths, localDay, localMonth, monthLabel, relativeDayLabel } from '@/utils/dates';
import { formatMoney } from '@/utils/format';

const PAGE_SIZE = 50;

const TYPE_FILTERS: Record<string, TransactionFilters> = {
  todas: {},
  ingresos: { type: 'ingreso' },
  gastos: { type: 'gasto' },
  pagos: { type: 'pago_tarjeta' },
  sin: { categoryId: 'none' },
};

interface DayGroup {
  day: string;
  items: Transaction[];
}

export default function MovimientosScreen() {
  const router = useRouter();
  const [filter, setFilter] = useState('todas');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [month, setMonth] = useState(localMonth);
  const [categories, setCategories] = useState<Category[]>([]);
  const [page, setPage] = useState<TransactionPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // Solo vale la respuesta de la ultima busqueda, aunque una anterior tarde mas
  const requestId = useRef(0);
  const loadedCount = useRef(0);
  useEffect(() => {
    loadedCount.current = page?.data.length ?? 0;
  }, [page]);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 350);
    return () => clearTimeout(timer);
  }, [search]);

  const filters = useMemo<TransactionFilters>(
    () => ({
      ...(TYPE_FILTERS[filter] ?? { categoryId: filter }),
      month,
      q: query || undefined,
      limit: PAGE_SIZE,
    }),
    [filter, month, query]
  );

  const load = useCallback(async () => {
    const current = ++requestId.current;
    try {
      // Al volver de un movimiento se conserva lo que ya se habia cargado
      const limit = Math.min(200, Math.max(PAGE_SIZE, loadedCount.current));
      const first = await transactionsApi.getPage({ ...filters, limit });
      if (current !== requestId.current) return;
      setPage(first);
      setError(null);
    } catch (err) {
      if (current === requestId.current) setError(getApiErrorMessage(err));
    } finally {
      if (current === requestId.current) setRefreshing(false);
    }
  }, [filters]);

  // Al cambiar de filtro no se muestran los movimientos del anterior
  useEffect(() => setPage(null), [filters]);

  useFocusEffect(
    useCallback(() => {
      load();
      categoriesApi.getAll().then(setCategories).catch(() => {});
    }, [load])
  );

  const loadMore = async () => {
    if (!page?.nextCursor || loadingMore) return;
    const current = requestId.current;
    setLoadingMore(true);
    try {
      const next = await transactionsApi.getPage({ ...filters, cursor: page.nextCursor });
      if (current !== requestId.current) return;
      setPage({ ...page, data: [...page.data, ...next.data], nextCursor: next.nextCursor });
    } catch (err) {
      if (current === requestId.current) setError(getApiErrorMessage(err));
    } finally {
      setLoadingMore(false);
    }
  };

  const groups = useMemo(() => {
    const byDay = new Map<string, Transaction[]>();
    for (const tx of page?.data ?? []) {
      const day = localDay(new Date(tx.date));
      byDay.set(day, [...(byDay.get(day) ?? []), tx]);
    }
    return [...byDay].map(([day, items]): DayGroup => ({ day, items }));
  }, [page]);

  const chips = [
    { value: 'todas', label: 'Todas' },
    { value: 'gastos', label: 'Gastos' },
    { value: 'ingresos', label: 'Ingresos' },
    { value: 'pagos', label: 'Pagos de tarjeta' },
    { value: 'sin', label: 'Sin categoría' },
    ...categories.map((category) => ({ value: category.id, label: category.name })),
  ];

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Movimientos</Text>
        <Pressable
          style={styles.iconButton}
          onPress={() => router.push('/(tabs)/categoria' as any)}
          accessibilityLabel="Categorías"
        >
          <SymbolView
            name={{ ios: 'tag.fill', android: 'label', web: 'label' }}
            size={18}
            tintColor={ThemeTokens.textTertiary}
          />
        </Pressable>
      </View>

      <View style={styles.searchBar}>
        <SymbolView
          name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }}
          size={18}
          tintColor={ThemeTokens.textTertiary}
          style={{ marginRight: 10 }}
        />
        <TextInput
          style={styles.searchInput}
          placeholder="Buscar en todo el mes"
          placeholderTextColor={ThemeTokens.textTertiary}
          value={search}
          onChangeText={setSearch}
        />
        {search.length > 0 && (
          <Pressable onPress={() => setSearch('')} hitSlop={8} accessibilityLabel="Borrar búsqueda">
            <SymbolView
              name={{ ios: 'xmark.circle.fill', android: 'cancel', web: 'cancel' }}
              size={18}
              tintColor={ThemeTokens.textTertiary}
            />
          </Pressable>
        )}
      </View>

      <View style={styles.monthSelector}>
        <Pressable
          style={styles.chevron}
          onPress={() => setMonth(addMonths(month, -1))}
          accessibilityLabel="Mes anterior"
        >
          <SymbolView
            name={{ ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }}
            size={16}
            tintColor={ThemeTokens.textTertiary}
          />
        </Pressable>
        <Text style={styles.monthText}>{monthLabel(month)}</Text>
        <Pressable
          style={styles.chevron}
          onPress={() => setMonth(addMonths(month, 1))}
          accessibilityLabel="Mes siguiente"
        >
          <SymbolView
            name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
            size={16}
            tintColor={ThemeTokens.textTertiary}
          />
        </Pressable>
      </View>

      <View style={styles.filters}>
        <Chips options={chips} value={filter} onChange={setFilter} />
      </View>

      <FlatList
        data={groups}
        keyExtractor={(group) => group.day}
        contentContainerStyle={styles.listContent}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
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
        ListHeaderComponent={
          <>
            {error && (
              <Notice tone="error">
                <Text style={styles.errorText}>{error}</Text>
                <Button title="Reintentar" kind="secondary" onPress={load} style={{ marginTop: 12 }} />
              </Notice>
            )}
            {page?.totals && page.totals.count > 0 && (
              <Text style={styles.totals}>
                {page.totals.count} {page.totals.count === 1 ? 'movimiento' : 'movimientos'}
                {page.totals.expense > 0 && ` · Gastos ${formatMoney(page.totals.expense)}`}
                {page.totals.income > 0 && ` · Ingresos ${formatMoney(page.totals.income)}`}
              </Text>
            )}
          </>
        }
        ListEmptyComponent={
          error ? null : !page ? (
            <ActivityIndicator size="large" color={ThemeTokens.brandFill} style={{ marginTop: 40 }} />
          ) : (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>Sin movimientos</Text>
              <Text style={styles.emptyText}>
                {query ? `No hay resultados para "${query}" en este mes.` : 'No hay nada en este mes.'}
              </Text>
            </View>
          )
        }
        ListFooterComponent={
          loadingMore ? <ActivityIndicator color={ThemeTokens.brandFill} /> : null
        }
        renderItem={({ item: group }) => (
          <View style={styles.group}>
            <Text style={styles.dayLabel}>{relativeDayLabel(group.day)}</Text>
            <View style={styles.card}>
              {group.items.map((tx, index) => (
                <TransactionRow
                  key={tx.id}
                  tx={tx}
                  divider={index < group.items.length - 1}
                  onPress={() => router.push(`/(tabs)/transaccion/${tx.id}` as any)}
                />
              ))}
            </View>
          </View>
        )}
      />

      <Pressable
        style={styles.fab}
        onPress={() => router.push('/(tabs)/transaccion/new' as any)}
        accessibilityLabel="Nuevo movimiento"
      >
        <SymbolView
          name={{ ios: 'plus', android: 'add', web: 'add' }}
          size={28}
          tintColor="#FFFFFF"
        />
      </Pressable>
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
    paddingVertical: 12,
  },
  headerTitle: { fontSize: 24, fontWeight: '700', color: ThemeTokens.textPrimary },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: Radii.icon,
    backgroundColor: ThemeTokens.surface,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ThemeTokens.surface,
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
    borderRadius: Radii.input,
    marginHorizontal: 20,
    marginBottom: 8,
    paddingHorizontal: 14,
    height: 44,
  },
  searchInput: { flex: 1, color: ThemeTokens.textPrimary, fontSize: 14 },
  monthSelector: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginVertical: 8,
  },
  chevron: { padding: 10 },
  monthText: {
    fontSize: 16,
    fontWeight: '700',
    color: ThemeTokens.textPrimary,
    marginHorizontal: 16,
  },
  filters: { paddingHorizontal: 20, paddingBottom: 14 },
  listContent: { paddingHorizontal: 20, paddingBottom: 100 },
  errorText: { fontSize: 13, color: ThemeTokens.textPrimary },
  totals: { fontSize: 13, color: ThemeTokens.textSecondary, marginBottom: 14 },
  group: { marginBottom: 20 },
  dayLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: ThemeTokens.textTertiary,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  card: {
    backgroundColor: ThemeTokens.surface,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  empty: { paddingTop: 60, alignItems: 'center' },
  emptyTitle: { fontSize: 16, fontWeight: '600', color: ThemeTokens.textPrimary, marginBottom: 6 },
  emptyText: { fontSize: 13, color: ThemeTokens.textTertiary, textAlign: 'center' },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 24,
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: ThemeTokens.brandFill,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 8,
    shadowColor: ThemeTokens.brandFill,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.6,
    shadowRadius: 12,
  },
});
