// frontend/src/app/(tabs)/cards/index.tsx
import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Switch,
  ActivityIndicator,
  RefreshControl,
  Image,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ThemeTokens } from '@/constants/theme';
import { CharacterImages } from '@/constants/images';
import { cardsApi, getApiErrorMessage } from '@/services/api';
import { Card } from '@/types';

export type { Card };

export default function CardsScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [cards, setCards] = useState<Card[]>([]);

  const loadCards = async () => {
    try {
      const data = await cardsApi.getAll();
      setCards(data);
    } catch (err) {
      console.error('Error cargando tarjetas:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadCards();
    }, [])
  );

  const onRefresh = () => {
    setRefreshing(true);
    loadCards();
  };

  const toggleGooglePay = async (card: Card) => {
    const updatedStatus = !card.linkedGoogle;
    setCards((prev) =>
      prev.map((c) => (c.id === card.id ? { ...c, linkedGoogle: updatedStatus } : c))
    );

    try {
      await cardsApi.update(card.id, { linkedGoogle: updatedStatus });
    } catch (err) {
      console.error('Error actualizando Google Pay en tarjeta:', err);
      setCards((prev) =>
        prev.map((c) => (c.id === card.id ? { ...c, linkedGoogle: card.linkedGoogle } : c))
      );
    }
  };

  const handleDeleteCard = (card: Card) => {
    Alert.alert(
      'Eliminar Tarjeta',
      `¿Deseas eliminar la tarjeta ${card.banco} (•••• ${card.last4})?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            try {
              await cardsApi.delete(card.id);
              setCards((prev) => prev.filter((c) => c.id !== card.id));
            } catch (err) {
              console.error('Error eliminando tarjeta:', err);
              Alert.alert('Error', getApiErrorMessage(err));
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Tarjetas</Text>
        <Pressable
          style={styles.addCardButton}
          onPress={() => router.push('/(tabs)/cards/new' as any)}
        >
          <SymbolView
            name={{ ios: 'plus', android: 'add', web: 'add' }}
            size={20}
            tintColor="#333333"
          />
        </Pressable>
      </View>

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
        {/* Subtitle */}
        <Text style={styles.subtitle}>
          {cards.length > 0
            ? `${cards.length} ${cards.length === 1 ? 'tarjeta guardada' : 'tarjetas guardadas'} para asignar a tus movimientos. Las vinculadas a Google Pay registran el gasto solas.`
            : 'Administra tus tarjetas de crédito y débito. Las vinculadas a Google Pay registran el gasto solas.'}
        </Text>

        {loading && !refreshing ? (
          <ActivityIndicator size="large" color={ThemeTokens.brandFill} style={{ marginTop: 40 }} />
        ) : cards.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Image
              source={CharacterImages.melody}
              style={styles.emptyImage}
              resizeMode="contain"
            />
            <Text style={styles.emptyTitle}>Sin tarjetas registradas</Text>
            <Text style={styles.emptySubtitle}>
              Agrega tus tarjetas de crédito o débito para asignarlas a tus movimientos.
            </Text>
            <Pressable
              style={styles.emptyAddButton}
              onPress={() => router.push('/(tabs)/cards/new' as any)}
            >
              <Text style={styles.emptyAddButtonText}>Agregar tarjeta</Text>
            </Pressable>
          </View>
        ) : (
          cards.map((card) => {
            const isCredit = card.type === 'credito';
            const isNu = (card.banco || '').toLowerCase().includes('nu');
            const isSantander = (card.banco || '').toLowerCase().includes('santander');

            const cardBg = card.color || (isNu ? '#E75A94' : isSantander ? '#C63368' : '#FFB6D9');
            const chipBg = isNu ? '#C63368' : isSantander ? '#C63368' : '#C63368';
            const chipBorder = isNu ? '#FFFFFF' : isSantander ? '#FFFFFF' : '#FFFFFF';
            const dividerBg = 'rgba(255,255,255,0.3)';

            return (
              <Pressable
                key={card.id}
                style={({ pressed }) => [
                  styles.cardContainer,
                  { backgroundColor: cardBg },
                  pressed && { opacity: 0.95 },
                ]}
                onPress={() => router.push(`/(tabs)/cards/${card.id}` as any)}
              >
                {/* Top Row: Bank name, actions & metallic chip */}
                <View style={styles.cardTopRow}>
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={styles.bankName}>{card.banco}</Text>
                    <Text style={styles.cardTypeLabel}>
                      {isCredit ? 'Crédito' : 'Débito'}
                    </Text>
                  </View>
                  <View style={styles.cardActionsGroup}>
                    <Pressable
                      style={styles.cardActionBtn}
                      onPress={(e) => {
                        e.stopPropagation();
                        router.push(`/(tabs)/cards/${card.id}` as any);
                      }}
                      hitSlop={8}
                    >
                      <SymbolView
                        name={{ ios: 'pencil', android: 'edit', web: 'edit' }}
                        size={15}
                        tintColor="#FFFFFF"
                      />
                    </Pressable>
                    <Pressable
                      style={[styles.cardActionBtn, styles.cardDeleteBtn]}
                      onPress={(e) => {
                        e.stopPropagation();
                        handleDeleteCard(card);
                      }}
                      hitSlop={8}
                    >
                      <SymbolView
                        name={{ ios: 'trash', android: 'delete', web: 'delete' }}
                        size={15}
                        tintColor="#FFFFFF"
                      />
                    </Pressable>
                    <View
                      style={[
                        styles.metallicChip,
                        { backgroundColor: chipBg, borderColor: chipBorder },
                      ]}
                    />
                  </View>
                </View>

                {/* Card Number & Main Account / Limit */}
                <View style={styles.cardNumberRow}>
                  <Text style={styles.cardNumberText}>•••• {card.last4}</Text>
                  {!isCredit && (
                    <Text style={styles.accountLabel}>{card.alias || 'Cuenta principal'}</Text>
                  )}
                </View>

                {/* Credit info if applicable */}
                {isCredit && (
                  <View style={styles.creditInfoRow}>
                    <Text style={styles.creditInfoText}>
                      Corte día {card.cutDay ?? '—'} · Paga antes del {card.payDay ?? '—'}
                    </Text>
                    {card.alias && (
                      <Text style={styles.creditInfoText}>
                        {card.alias}
                      </Text>
                    )}
                  </View>
                )}

                {/* Divider */}
                <View style={[styles.cardDivider, { backgroundColor: dividerBg }]} />

                {/* Bottom Row: Google Pay toggle */}
                <View
                  style={styles.googlePayRow}
                  onStartShouldSetResponder={() => true}
                  onTouchEnd={(e) => e.stopPropagation()}
                >
                  <View style={styles.googlePayInfo}>
                    <SymbolView
                      name={{ ios: 'wave.3.forward', android: 'contactless', web: 'contactless' }}
                      size={16}
                      tintColor="#FFFFFF"
                      style={{ marginRight: 8 }}
                    />
                    <Text style={styles.googlePayLabel}>Vinculada a Google Pay</Text>
                  </View>
                  <Switch
                    value={card.linkedGoogle}
                    onValueChange={() => toggleGooglePay(card)}
                    trackColor={{
                      false: '#E8E8E8',
                      true: '#E75A94',
                    }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#333333',
  },
  addCardButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#F5F5F5',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E8E8E8',
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: '#999999',
    marginBottom: 20,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 100,
  },
  cardContainer: {
    borderRadius: 20,
    padding: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 20,
  },
  bankName: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  cardTypeLabel: {
    fontSize: 13,
    color: '#FFFFFF',
    marginTop: 2,
  },
  cardActionsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardActionBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  cardDeleteBtn: {
    backgroundColor: 'rgba(198, 51, 104, 0.35)',
    borderColor: 'rgba(255, 255, 255, 0.4)',
  },
  metallicChip: {
    width: 36,
    height: 24,
    borderRadius: 6,
    borderWidth: 1,
  },
  cardNumberRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  cardNumberText: {
    fontSize: 22,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 2,
    fontVariant: ['tabular-nums'],
  },
  accountLabel: {
    fontSize: 13,
    color: '#FFFFFF',
    fontWeight: '500',
  },
  creditInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  creditInfoText: {
    fontSize: 12,
    color: '#FFFFFF',
  },
  cardDivider: {
    height: 1,
    marginBottom: 14,
  },
  googlePayRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  googlePayInfo: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  googlePayLabel: {
    fontSize: 13.5,
    fontWeight: '500',
    color: '#FFFFFF',
  },
  emptyContainer: {
    paddingTop: 60,
    alignItems: 'center',
  },
  emptyImage: {
    width: 76,
    height: 76,
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333333',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#999999',
    textAlign: 'center',
    paddingHorizontal: 30,
    lineHeight: 18,
    marginBottom: 20,
  },
  emptyAddButton: {
    backgroundColor: '#E75A94',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 14,
  },
  emptyAddButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
});