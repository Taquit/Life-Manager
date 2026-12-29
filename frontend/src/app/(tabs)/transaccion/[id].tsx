import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { FormScrollView, KeyboardAvoider } from '@/components/KeyboardForm';
import {
  draftOf,
  TransactionDraft,
  TransactionForm,
  useFormLists,
  validateDraft,
} from '@/components/TransactionForm';
import { Button, Notice, ScreenHeader } from '@/components/ui/Form';
import { Radii, ThemeTokens } from '@/constants/theme';
import { useCloseScreen } from '@/hooks/use-close-screen';
import { getApiErrorMessage, transactionsApi } from '@/services/api';
import { notifyBudget } from '@/services/notiProcesor';
import { Transaction } from '@/types';
import { localDay, relativeDayLabel } from '@/utils/dates';
import { formatMoney } from '@/utils/format';

export default function EditTransaccionPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const close = useCloseScreen('/(tabs)/transaccion');
  const { cards, categories } = useFormLists();
  const [tx, setTx] = useState<Transaction | null>(null);
  const [draft, setDraft] = useState<TransactionDraft | null>(null);
  const [duplicate, setDuplicate] = useState<Transaction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showText, setShowText] = useState(false);

  const load = useCallback(async () => {
    try {
      const item = await transactionsApi.getById(id);
      setTx(item);
      setDraft(draftOf(item));
      setError(null);
      setDuplicate(
        item.possibleDuplicateOf
          ? await transactionsApi.getById(item.possibleDuplicateOf).catch(() => null)
          : null
      );
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      // Volver de "Nueva categoría" no debe borrar lo que se estaba escribiendo
      if (tx?.id !== id) load();
    }, [id, tx?.id, load])
  );

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (err) {
      Alert.alert('No se pudo completar', getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSave = () => {
    if (!tx || !draft) return;
    const result = validateDraft(draft, cards, tx);
    if ('error' in result) return Alert.alert('Faltan datos', result.error);
    run(async () => {
      const { data, similarCount, budgetAlert } = await transactionsApi.update(id, result.input);
      if (budgetAlert) notifyBudget(budgetAlert);
      if (similarCount === 0) return close();
      Alert.alert(
        `¿Usar ${data.categoryName} para todos?`,
        `Los próximos pagos en ${data.merchant} ya tendrán esta categoría. Hay ${similarCount} ` +
          `${similarCount === 1 ? 'movimiento anterior' : 'movimientos anteriores'} con otra.`,
        [
          { text: 'Dejarlos igual', style: 'cancel', onPress: () => close() },
          {
            text: 'Cambiar todos',
            onPress: () =>
              run(async () => {
                await transactionsApi.applyCategory(id);
                close();
              }),
          },
        ],
        { cancelable: false }
      );
    });
  };

  const handleDelete = () =>
    Alert.alert('Eliminar movimiento', '¿Seguro que quieres eliminarlo?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: () =>
          run(async () => {
            await transactionsApi.delete(id);
            close();
          }),
      },
    ]);

  const answerDuplicate = (same: boolean) =>
    run(async () => {
      const keptId = await transactionsApi.resolveDuplicate(id, same);
      if (keptId === id) await load();
      else close();
    });

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScreenHeader
        title="Editar movimiento"
        onBack={close}
        right={
          <Pressable
            onPress={handleDelete}
            style={styles.deleteButton}
            disabled={busy || !tx}
            accessibilityLabel="Eliminar"
          >
            <SymbolView
              name={{ ios: 'trash', android: 'delete', web: 'delete' }}
              size={20}
              tintColor={ThemeTokens.expenseText}
            />
          </Pressable>
        }
      />
      {error ? (
        <View style={styles.content}>
          <Notice tone="error">{error}</Notice>
          <Button title="Reintentar" kind="secondary" onPress={load} />
        </View>
      ) : !tx || !draft || tx.id !== id ? (
        <ActivityIndicator size="large" color={ThemeTokens.brandFill} style={{ marginTop: 40 }} />
      ) : (
        <KeyboardAvoider>
          <FormScrollView contentContainerStyle={styles.content}>
            {tx.possibleDuplicateOf && (
              <Notice tone="warning">
                <Text style={styles.noticeTitle}>¿Es el mismo pago?</Text>
                <Text style={styles.noticeText}>
                  {duplicate
                    ? `Ya hay otro de ${formatMoney(duplicate.amount)}: ${duplicate.note ?? 'sin concepto'}, ` +
                      `${relativeDayLabel(localDay(new Date(duplicate.date))).toLowerCase()}.`
                    : 'Ya hay otro movimiento con el mismo monto y fecha cercana.'}
                </Text>
                <View style={styles.noticeButtons}>
                  <Button
                    title="Sí, dejar uno"
                    onPress={() => answerDuplicate(true)}
                    disabled={busy}
                    style={styles.half}
                  />
                  <Button
                    title="No, son dos"
                    kind="secondary"
                    onPress={() => answerDuplicate(false)}
                    disabled={busy}
                    style={styles.half}
                  />
                </View>
              </Notice>
            )}
            {tx.type === 'pago_tarjeta' && !tx.cardId && (
              <Notice tone="warning">
                El aviso no decía qué tarjeta se pagó. Elígela para que baje su deuda.
              </Notice>
            )}

            <TransactionForm
              draft={draft}
              onChange={setDraft}
              cards={cards}
              categories={categories}
            />

            {tx.isAuto && (
              <Notice>
                <Text style={styles.noticeTitle}>Registrado por un aviso</Text>
                {tx.originalText ? (
                  <Pressable onPress={() => setShowText(!showText)}>
                    <Text style={showText ? styles.noticeText : styles.link}>
                      {showText ? tx.originalText : 'Ver el texto original'}
                    </Text>
                  </Pressable>
                ) : (
                  <Text style={styles.noticeText}>Se creó solo a partir de una notificación.</Text>
                )}
              </Notice>
            )}
            <Button title="Guardar cambios" onPress={handleSave} loading={busy} />
          </FormScrollView>
        </KeyboardAvoider>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: ThemeTokens.background },
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  deleteButton: {
    width: 40,
    height: 40,
    borderRadius: Radii.icon,
    backgroundColor: ThemeTokens.surface,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
  },
  noticeTitle: { fontSize: 14, fontWeight: '700', color: ThemeTokens.textPrimary, marginBottom: 4 },
  noticeText: { fontSize: 13, lineHeight: 19, color: ThemeTokens.textSecondary },
  noticeButtons: { flexDirection: 'row', gap: 10, marginTop: 12 },
  half: { flex: 1, paddingHorizontal: 8 },
  link: { fontSize: 13, fontWeight: '600', color: ThemeTokens.brandText },
});
