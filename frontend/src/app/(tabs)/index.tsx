// frontend/src/app/(tabs)/index.tsx
import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  ActivityIndicator,
  RefreshControl,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ThemeTokens } from '@/constants/theme';
import { CharacterImages } from '@/constants/images';
import { transactionsApi, servicesApi, userApi } from '@/services/api';
import { Transaction, Service, MonthlySummary, User } from '@/types';
import { CategoryIcon } from '@/components/CategoryIcon';

const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

export default function InicioScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [summary, setSummary] = useState<MonthlySummary | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [recentTransactions, setRecentTransactions] = useState<Transaction[]>([]);

  const currentDateInfo = useMemo(() => {
    const now = new Date();
    const monthName = MONTH_NAMES[now.getMonth()];
    const year = now.getFullYear();
    const monthIso = `${year}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    return {
      monthName,
      year,
      monthIso,
      headerDate: `${monthName} ${year}`,
      heroLabel: `BALANCE DE ${monthName.toUpperCase()} ${year}`,
    };
  }, []);

  const loadData = async () => {
    try {
      const [userRes, sumRes, srvRes, txRes] = await Promise.all([
        userApi.getProfile().catch(() => null),
        transactionsApi.getSummary(currentDateInfo.monthIso).catch(() => null),
        servicesApi.getAll('pendiente').catch(() => []),
        transactionsApi.getAll({ limit: 5 }).catch(() => []),
      ]);
      if (userRes) setUser(userRes);
      if (sumRes) setSummary(sumRes);
      setServices(srvRes);
      setRecentTransactions(txRes);
    } catch (err) {
      console.error('Error cargando datos de inicio:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [currentDateInfo.monthIso])
  );

  const onRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const netBalance = summary?.netBalance ?? 0;
  const totalIncome = summary?.totalIncome ?? 0;
  const totalExpense = summary?.totalExpense ?? 0;
  const topCategories = summary?.categoryBreakdown && summary.categoryBreakdown.length > 0
    ? summary.categoryBreakdown.slice(0, 3)
    : [];

  const userInitial = user?.name ? user.name.trim().charAt(0).toUpperCase() : 'U';
  const greeting = user?.name ? `Hola, ${user.name.split(' ')[0]}` : 'Hola';

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={ThemeTokens.brandFill}
          />
        }
      >
        {/* Top Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.headerTitle}>{greeting}</Text>
            <Text style={styles.headerDate}>{currentDateInfo.headerDate}</Text>
          </View>
          <View style={styles.headerRightContainer}>
            <Pressable
              style={styles.headerActionBtn}
              onPress={() => router.push('/permissions' as any)}
            >
              <SymbolView
                name={{ ios: 'lock.shield', android: 'security', web: 'security' }}
                size={18}
                tintColor={ThemeTokens.incomeText}
              />
            </Pressable>
            <Pressable
              style={styles.headerActionBtn}
              onPress={() => router.push('/(tabs)/debug-notifications' as any)}
            >
              <SymbolView
                name={{ ios: 'hammer.fill', android: 'build', web: 'build' }}
                size={18}
                tintColor={ThemeTokens.brandText}
              />
            </Pressable>
            <Pressable
              style={styles.avatar}
              onPress={() => router.push('/profile' as any)}
            >
              <Text style={styles.avatarText}>{userInitial}</Text>
            </Pressable>
          </View>
        </View>

        {/* Banner de Registro Automatico Google Wallet */}
        <View style={styles.autoCaptureBanner}>
          <View style={styles.autoCaptureBannerLeft}>
            <SymbolView
              name={{ ios: 'wave.3.forward', android: 'contactless', web: 'contactless' }}
              size={20}
              tintColor={ThemeTokens.incomeText}
              style={{ marginRight: 10 }}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.autoCaptureTitle}>Captura Google Wallet</Text>
              <Text style={styles.autoCaptureSubtitle}>
                Registra compras NFC al instante en segundo plano.
              </Text>
            </View>
          </View>
          <View style={styles.autoCaptureActions}>
            <Pressable
              style={styles.bannerBtnSecondary}
              onPress={() => router.push('/permissions' as any)}
            >
              <Text style={styles.bannerBtnTextSecondary}>Permisos</Text>
            </Pressable>
            <Pressable
              style={styles.bannerBtnPrimary}
              onPress={() => router.push('/(tabs)/debug-notifications' as any)}
            >
              <Text style={styles.bannerBtnTextPrimary}>Depurar</Text>
            </Pressable>
          </View>
        </View>

        {loading && !refreshing ? (
          <ActivityIndicator size="large" color={ThemeTokens.brandFill} style={{ marginTop: 40 }} />
        ) : (
          <>
            {/* Hero Card: Balance */}
            <View style={styles.heroCard}>
              <View style={styles.heroTopRow}>
                <View style={styles.heroTextContainer}>
                  <Text style={styles.heroLabel}>{currentDateInfo.heroLabel}</Text>
                  <Text style={styles.heroAmount}>
                    ${netBalance.toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                  </Text>
                </View>
                <Image
                  source={netBalance >= 0 ? CharacterImages.melody : CharacterImages.susto}
                  style={styles.heroBadgeImage}
                  resizeMode="contain"
                />
              </View>

              <View style={styles.balanceDivider} />

              <View style={styles.balanceBreakdown}>
                <View style={styles.breakdownCol}>
                  <View style={styles.breakdownHeaderRow}>
                    <SymbolView
                      name={{ ios: 'arrow.up', android: 'arrow_upward', web: 'arrow_upward' }}
                      size={14}
                      tintColor={ThemeTokens.incomeText}
                      style={styles.arrowIcon}
                    />
                    <Text style={styles.breakdownLabel}>Ingresos</Text>
                  </View>
                  <Text style={styles.breakdownAmount}>
                    +${totalIncome.toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                  </Text>
                </View>

                <View style={styles.verticalDivider} />

                <View style={styles.breakdownCol}>
                  <View style={styles.breakdownHeaderRow}>
                    <SymbolView
                      name={{ ios: 'arrow.down', android: 'arrow_downward', web: 'arrow_downward' }}
                      size={14}
                      tintColor={ThemeTokens.expenseText}
                      style={styles.arrowIcon}
                    />
                    <Text style={styles.breakdownLabel}>Gastos</Text>
                  </View>
                  <Text style={styles.breakdownAmount}>
                    -${totalExpense.toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                  </Text>
                </View>
              </View>
            </View>

            {/* Upcoming Services */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Proximos servicios</Text>
              <Pressable onPress={() => router.push('/(tabs)/servicios' as any)}>
                <Text style={styles.seeAllLink}>Ver todos</Text>
              </Pressable>
            </View>

            {services.length === 0 ? (
              <View style={styles.emptyCard}>
                <Image
                  source={CharacterImages.melody}
                  style={styles.emptyCardImage}
                  resizeMode="contain"
                />
                <Text style={styles.emptyCardText}>No tienes servicios pendientes para este mes</Text>
              </View>
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.carouselContainer}
              >
                {services.map((srv) => (
                  <View key={srv.id} style={styles.serviceCard}>
                    <CategoryIcon name={srv.name} size={40} iconSize={20} borderRadius={12} />
                    <Text style={styles.serviceName} numberOfLines={1}>
                      {srv.name}
                    </Text>
                    <Text style={styles.serviceDueDate}>
                      {srv.payDay
                        ? `Dia ${srv.payDay}`
                        : srv.dueDate
                        ? (srv.dueDate.toLowerCase().startsWith('vence') ? srv.dueDate : `Vence ${srv.dueDate}`)
                        : 'Pronto'}
                    </Text>
                    <Text style={styles.serviceAmount}>
                      ${srv.amount.toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                    </Text>
                  </View>
                ))}
              </ScrollView>
            )}

            {/* Categories of the Month */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Categorias del mes</Text>
              <Pressable onPress={() => router.push('/(tabs)/reportes' as any)}>
                <Text style={styles.seeAllLink}>Ver reporte</Text>
              </Pressable>
            </View>

            {topCategories.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyCardText}>No hay gastos registrados en este periodo</Text>
              </View>
            ) : (
              <View style={styles.categoriesCard}>
                {topCategories.map((cat, index) => (
                  <View
                    key={cat.categoryId}
                    style={[
                      styles.categoryRow,
                      index < topCategories.length - 1 && { marginBottom: 16 },
                    ]}
                  >
                    <View style={styles.categoryInfo}>
                      <View
                        style={[
                          styles.categoryDot,
                          { backgroundColor: cat.categoryColor || '#FF9142' },
                        ]}
                      />
                      <Text style={styles.categoryName}>{cat.categoryName}</Text>
                      <Text style={styles.categoryAmount}>
                        ${cat.totalAmount.toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                      </Text>
                    </View>
                    <View style={styles.progressTrack}>
                      <View
                        style={[
                          styles.progressBar,
                          {
                            width: `${Math.min(cat.percentage, 100)}%`,
                            backgroundColor: cat.categoryColor || '#FF9142',
                          },
                        ]}
                      />
                    </View>
                  </View>
                ))}
              </View>
            )}

            {/* Recent Transactions */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Movimientos recientes</Text>
              <Pressable onPress={() => router.push('/(tabs)/transaccion' as any)}>
                <Text style={styles.seeAllLink}>Ver todos</Text>
              </Pressable>
            </View>

            {recentTransactions.length === 0 ? (
              <View style={styles.emptyCard}>
                <Image
                  source={CharacterImages.melody}
                  style={styles.emptyCardImage}
                  resizeMode="contain"
                />
                <Text style={styles.emptyCardText}>No hay movimientos recientes registrados</Text>
              </View>
            ) : (
              <View style={styles.transactionsCard}>
                {recentTransactions.map((tx, index) => {
                  const isIncome = tx.type === 'ingreso';
                  const isAuto = tx.origin === 'automatico_google_pay';
                  return (
                    <Pressable
                      key={tx.id}
                      style={[
                        styles.txItemRow,
                        index < recentTransactions.length - 1 && styles.txItemDivider,
                      ]}
                      onPress={() => router.push(`/(tabs)/transaccion/${tx.id}` as any)}
                    >
                      <CategoryIcon
                        name={tx.categoryName || tx.note}
                        color={tx.categoryColor}
                        size={40}
                        iconSize={20}
                        borderRadius={12}
                        style={{ marginRight: 12 }}
                      />
                      <View style={styles.txDetails}>
                        <Text style={styles.txTitle}>{tx.note || tx.categoryName || 'Movimiento'}</Text>
                        <Text style={styles.txSubtitle}>
                          {tx.categoryName || 'General'}
                          {tx.cardBanco ? ` · ${tx.cardBanco}` : ''}
                        </Text>
                      </View>
                      <View style={styles.txAmountContainer}>
                        {isAuto && (
                          <SymbolView
                            name={{ ios: 'wave.3.forward', android: 'contactless', web: 'contactless' }}
                            size={14}
                            tintColor={ThemeTokens.textTertiary}
                            style={{ marginRight: 6 }}
                          />
                        )}
                        <Text
                          style={[
                            styles.txAmount,
                            { color: isIncome ? ThemeTokens.incomeText : ThemeTokens.expenseText },
                          ]}
                        >
                          {isIncome ? '+' : '-'}${tx.amount.toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* FAB: Nueva Transaccion */}
      <Pressable
        style={styles.fab}
        onPress={() => router.push('/(tabs)/transaccion/new' as any)}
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
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 100,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#333333',
  },
  headerDate: {
    fontSize: 14,
    color: '#666666',
    marginTop: 2,
  },
  headerRightContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerActionBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#F5F5F5',
    borderWidth: 1,
    borderColor: '#E8E8E8',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFB6D9',
    borderWidth: 1,
    borderColor: '#E8E8E8',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#C63368',
  },
  autoCaptureBanner: {
    backgroundColor: '#F5F5F5',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E75A94',
    marginBottom: 20,
  },
  autoCaptureBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  autoCaptureTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#333333',
  },
  autoCaptureSubtitle: {
    fontSize: 12,
    color: '#666666',
    lineHeight: 16,
    marginTop: 2,
  },
  autoCaptureActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  bannerBtnSecondary: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#E8E8E8',
    borderWidth: 1,
    borderColor: '#E8E8E8',
  },
  bannerBtnPrimary: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#E75A94',
  },
  bannerBtnTextSecondary: {
    fontSize: 12,
    fontWeight: '600',
    color: '#E75A94',
  },
  bannerBtnTextPrimary: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  heroCard: {
    backgroundColor: '#FFF0F6',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E8E8E8',
    marginBottom: 24,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  heroTextContainer: {
    flex: 1,
  },
  heroBadgeImage: {
    width: 56,
    height: 56,
    marginLeft: 12,
  },
  heroLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#666666',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  heroAmount: {
    fontSize: 40,
    fontWeight: '700',
    color: '#333333',
    fontVariant: ['tabular-nums'],
    marginBottom: 0,
  },
  balanceDivider: {
    height: 1,
    backgroundColor: '#E8E8E8',
    marginBottom: 16,
  },
  balanceBreakdown: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  breakdownCol: {
    flex: 1,
  },
  breakdownHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  arrowIcon: {
    marginRight: 6,
  },
  breakdownLabel: {
    fontSize: 13,
    color: '#666666',
  },
  breakdownAmount: {
    fontSize: 18,
    fontWeight: '700',
    color: '#333333',
    fontVariant: ['tabular-nums'],
  },
  verticalDivider: {
    width: 1,
    height: 38,
    backgroundColor: '#E8E8E8',
    marginHorizontal: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
    marginTop: 4,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#333333',
  },
  seeAllLink: {
    fontSize: 14,
    color: '#E75A94',
    fontWeight: '600',
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E8E8E8',
    marginBottom: 20,
    alignItems: 'center',
  },
  emptyCardImage: {
    width: 60,
    height: 60,
    marginBottom: 8,
  },
  emptyCardText: {
    fontSize: 13,
    color: '#999999',
    textAlign: 'center',
  },
  carouselContainer: {
    gap: 12,
    paddingBottom: 8,
    marginBottom: 16,
  },
  serviceCard: {
    width: 150,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E8E8E8',
  },
  serviceName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#333333',
    marginTop: 10,
    marginBottom: 4,
  },
  serviceDueDate: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFB84D',
    marginBottom: 8,
  },
  serviceAmount: {
    fontSize: 18,
    fontWeight: '700',
    color: '#333333',
    fontVariant: ['tabular-nums'],
  },
  categoriesCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E8E8E8',
    marginBottom: 24,
  },
  categoryRow: {
    gap: 8,
  },
  categoryInfo: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  categoryDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 10,
  },
  categoryName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    color: '#333333',
  },
  categoryAmount: {
    fontSize: 14,
    fontWeight: '700',
    color: '#333333',
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 6,
    backgroundColor: '#E8E8E8',
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBar: {
    height: '100%',
    borderRadius: 3,
  },
  transactionsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#E8E8E8',
    marginBottom: 20,
  },
  txItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
  },
  txItemDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#E8E8E8',
  },
  txDetails: {
    flex: 1,
  },
  txTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#333333',
  },
  txSubtitle: {
    fontSize: 12,
    color: '#999999',
    marginTop: 2,
  },
  txAmountContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  txAmount: {
    fontSize: 15.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 24,
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: '#E75A94',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 8,
    shadowColor: 'rgba(231,90,148,0.4)',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.6,
    shadowRadius: 12,
  },
});