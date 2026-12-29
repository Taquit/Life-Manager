import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { CategoryIcon } from '@/components/CategoryIcon';
import { amountColor } from '@/components/TransactionRow';
import { Chips, DateField, Field, Input } from '@/components/ui/Form';
import { Radii, ThemeTokens } from '@/constants/theme';
import { cardsApi, categoriesApi } from '@/services/api';
import { Card, Category, Transaction, TransactionInput, TransactionType } from '@/types';
import { dayToDate, localDay } from '@/utils/dates';
import { parseAmountInput } from '@/utils/format';

export interface TransactionDraft {
  type: TransactionType;
  amount: string;
  note: string;
  categoryId: string | null;
  cardId: string | null;
  sourceCardId: string | null;
  installments: number;
  day: string;
}

export const emptyDraft = (): TransactionDraft => ({
  type: 'gasto',
  amount: '',
  note: '',
  categoryId: null,
  cardId: null,
  sourceCardId: null,
  installments: 1,
  day: localDay(),
});

export const draftOf = (tx: Transaction): TransactionDraft => ({
  type: tx.type,
  amount: String(tx.amount),
  note: tx.note ?? '',
  categoryId: tx.categoryId,
  cardId: tx.cardId,
  sourceCardId: tx.sourceCardId,
  installments: tx.installments,
  day: localDay(new Date(tx.date)),
});

// Devuelve los datos listos para enviar o el motivo por el que faltan
export const validateDraft = (
  draft: TransactionDraft,
  cards: Card[],
  original?: Transaction
): { input: TransactionInput } | { error: string } => {
  const amount = parseAmountInput(draft.amount);
  if (!amount) return { error: 'Escribe un monto mayor a 0.' };
  const isPayment = draft.type === 'pago_tarjeta';
  if (isPayment && !draft.cardId) return { error: 'Elige la tarjeta que pagaste.' };

  const isCredit = cards.find((card) => card.id === draft.cardId)?.type === 'credito';
  let date: string;
  if (original && draft.day === localDay(new Date(original.date))) date = original.date;
  else if (draft.day === localDay()) date = new Date().toISOString();
  else date = dayToDate(draft.day).toISOString();

  return {
    input: {
      type: draft.type,
      amount,
      note: draft.note.trim() || null,
      categoryId: isPayment ? null : draft.categoryId,
      cardId: draft.cardId,
      sourceCardId: isPayment ? draft.sourceCardId : null,
      installments: draft.type === 'gasto' && isCredit ? draft.installments : 1,
      date,
    },
  };
};

export const cardLabel = (card: Card) => `${card.alias || card.banco} •••• ${card.last4}`;

// Tarjetas y categorias, al dia cada vez que se vuelve a la pantalla
export function useFormLists() {
  const [cards, setCards] = useState<Card[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  useFocusEffect(
    useCallback(() => {
      cardsApi.getAll().then(setCards).catch(() => {});
      categoriesApi.getAll().then(setCategories).catch(() => {});
    }, [])
  );
  return { cards, categories };
}

const TYPES: { value: TransactionType; label: string; fill: string }[] = [
  { value: 'gasto', label: 'Gasto', fill: ThemeTokens.expenseFill },
  { value: 'ingreso', label: 'Ingreso', fill: ThemeTokens.incomeFill },
  { value: 'pago_tarjeta', label: 'Pago de tarjeta', fill: ThemeTokens.brandFill },
];

const INSTALLMENTS = [1, 3, 6, 9, 12, 13, 15, 18, 20, 24, 36, 48];

export function TransactionForm({
  draft,
  onChange,
  cards,
  categories,
}: {
  draft: TransactionDraft;
  onChange: (draft: TransactionDraft) => void;
  cards: Card[];
  categories: Category[];
}) {
  const router = useRouter();
  const set = (changes: Partial<TransactionDraft>) => onChange({ ...draft, ...changes });
  const isPayment = draft.type === 'pago_tarjeta';
  const color = amountColor(draft.type);
  const selectedCard = cards.find((card) => card.id === draft.cardId);

  const shownCategories = categories.filter(
    (category) =>
      !category.type || category.type.toLowerCase() === draft.type || category.id === draft.categoryId
  );
  const cardOptions = (list: Card[], none: string) => [
    { value: null as string | null, label: none },
    ...list.map((card) => ({ value: card.id as string | null, label: cardLabel(card), color: card.color })),
  ];
  const installmentOptions = INSTALLMENTS.includes(draft.installments)
    ? INSTALLMENTS
    : [...INSTALLMENTS, draft.installments].sort((a, b) => a - b);

  const changeType = (type: TransactionType) => {
    if (type === draft.type) return;
    // Las categorias y las tarjetas que se pueden elegir dependen del tipo
    set({
      type,
      categoryId: null,
      sourceCardId: null,
      cardId: type === 'pago_tarjeta' && selectedCard?.type !== 'credito' ? null : draft.cardId,
    });
  };

  return (
    <>
      <View style={styles.segments}>
        {TYPES.map((type) => {
          const selected = draft.type === type.value;
          return (
            <Pressable
              key={type.value}
              style={[styles.segment, selected && { backgroundColor: type.fill }]}
              onPress={() => changeType(type.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
            >
              <Text style={[styles.segmentText, selected && { color: ThemeTokens.textPrimary }]}>
                {type.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.amountRow}>
        <Text style={[styles.currency, { color }]}>$</Text>
        <TextInput
          style={[styles.amount, { color }]}
          value={draft.amount}
          onChangeText={(amount) => set({ amount })}
          keyboardType="decimal-pad"
          placeholder="0.00"
          placeholderTextColor={ThemeTokens.placeholder}
          accessibilityLabel="Monto"
        />
      </View>

      {isPayment ? (
        <>
          <Field
            label="Tarjeta que pagaste"
            hint="No cuenta como gasto: las compras ya se registraron una por una."
          >
            {cards.some((card) => card.type === 'credito') ? (
              <Chips
                wrap
                options={cardOptions(cards.filter((card) => card.type === 'credito'), 'Sin elegir')}
                value={draft.cardId}
                onChange={(cardId) => set({ cardId })}
              />
            ) : (
              <Text style={styles.empty}>No tienes tarjetas de crédito registradas.</Text>
            )}
          </Field>
          <Field label="Pagada desde (opcional)">
            <Chips
              options={cardOptions(cards.filter((card) => card.type !== 'credito'), 'Efectivo / Otra')}
              value={draft.sourceCardId}
              onChange={(sourceCardId) => set({ sourceCardId })}
            />
          </Field>
        </>
      ) : (
        <>
          <Field label="Categoría">
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.categories}
            >
              <CategoryChip
                label="Sin categoría"
                selected={draft.categoryId === null}
                onPress={() => set({ categoryId: null })}
              />
              {shownCategories.map((category) => (
                <CategoryChip
                  key={category.id}
                  label={category.name}
                  color={category.color}
                  selected={draft.categoryId === category.id}
                  onPress={() => set({ categoryId: category.id })}
                />
              ))}
              <Pressable
                style={[styles.chip, styles.newChip]}
                onPress={() => router.push('/(tabs)/categoria/new' as any)}
              >
                <Text style={styles.chipText}>+ Nueva</Text>
              </Pressable>
            </ScrollView>
          </Field>
          <Field label="Tarjeta (opcional)">
            <Chips
              options={cardOptions(cards, 'Efectivo / Ninguna')}
              value={draft.cardId}
              onChange={(cardId) => set({ cardId })}
            />
          </Field>
          {draft.type === 'gasto' && selectedCard?.type === 'credito' && (
            <Field
              label="Meses sin intereses"
              hint="La compra se cuenta completa este mes; en la tarjeta se reparte entre los cortes."
            >
              <Chips
                options={installmentOptions.map((count) => ({
                  value: count,
                  label: count === 1 ? 'Un solo pago' : `${count} meses`,
                }))}
                value={draft.installments}
                onChange={(installments) => set({ installments })}
              />
            </Field>
          )}
        </>
      )}

      <Field label="Fecha">
        <DateField value={draft.day} onChange={(day) => set({ day })} max={localDay()} />
      </Field>
      <Field label="Concepto (opcional)">
        <Input
          placeholder="Ej: Despensa, gasolina, cena"
          value={draft.note}
          onChangeText={(note) => set({ note })}
        />
      </Field>
    </>
  );
}

function CategoryChip({
  label,
  color,
  selected,
  onPress,
}: {
  label: string;
  color?: string;
  selected: boolean;
  onPress: () => void;
}) {
  const fill = color || ThemeTokens.brandFill;
  const textColor = color ? ThemeTokens.background : ThemeTokens.textPrimary;
  return (
    <Pressable
      style={[styles.chip, selected && { backgroundColor: fill, borderColor: fill }]}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
    >
      {color && (
        <CategoryIcon
          name={label}
          color={selected ? ThemeTokens.background : color}
          size={20}
          iconSize={12}
          borderRadius={5}
          style={{ marginRight: 6 }}
        />
      )}
      <Text style={[styles.chipText, selected && { color: textColor, fontWeight: '700' }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  segments: {
    flexDirection: 'row',
    backgroundColor: ThemeTokens.surface,
    borderRadius: Radii.input,
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
    padding: 4,
    height: 48,
    marginBottom: 20,
  },
  segment: { flex: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  segmentText: { fontSize: 13, fontWeight: '700', color: ThemeTokens.textTertiary },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  currency: { fontSize: 40, fontWeight: '700', marginRight: 4 },
  amount: {
    fontSize: 44,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    minWidth: 140,
    maxWidth: 280,
    textAlign: 'center',
  },
  empty: { fontSize: 13, color: ThemeTokens.textTertiary },
  categories: { alignItems: 'center', gap: 8, paddingVertical: 2 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ThemeTokens.surface,
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
    borderRadius: Radii.full,
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
  newChip: { borderStyle: 'dashed', borderColor: ThemeTokens.borderDashed },
  chipText: { fontSize: 13, fontWeight: '600', color: ThemeTokens.textSecondary },
});
