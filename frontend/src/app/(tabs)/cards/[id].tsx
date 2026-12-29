import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { CardDraft, cardDraftOf, CardForm, validateCard } from '@/components/cards/CardForm';
import { CardStatementPanel } from '@/components/cards/CardStatementPanel';
import { FormScrollView, KeyboardAvoider } from '@/components/KeyboardForm';
import { Button, Notice, ScreenHeader } from '@/components/ui/Form';
import { ThemeTokens } from '@/constants/theme';
import { useCloseScreen } from '@/hooks/use-close-screen';
import { cardsApi, getApiErrorMessage } from '@/services/api';
import { syncReminders } from '@/services/reminders';
import { Card } from '@/types';

export default function EditCardPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const close = useCloseScreen('/(tabs)/cards');
  const [card, setCard] = useState<Card | null>(null);
  const [draft, setDraft] = useState<CardDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const loaded = await cardsApi.getById(id);
      // Al volver de registrar un pago se actualiza la deuda sin perder lo que se escribia
      setCard((previous) => {
        if (previous?.id !== loaded.id) setDraft(cardDraftOf(loaded));
        return loaded;
      });
      setError(null);
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await work();
      syncReminders();
      return true;
    } catch (err) {
      Alert.alert('No se pudo completar', getApiErrorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async () => {
    if (!card || !draft) return;
    const result = validateCard(draft, false);
    if ('error' in result) return Alert.alert('Faltan datos', result.error);
    let saved = card;
    if (!(await run(async () => (saved = await cardsApi.update(id, result.input))))) return;
    // Recien marcada como credito: se queda para escribir cuanto debe
    const needsBalance = saved.type === 'credito' && saved.cutDay && saved.payDay && !saved.statement;
    if (needsBalance) setCard(saved);
    else close();
  };

  const handleDelete = () =>
    Alert.alert('Eliminar tarjeta', `¿Eliminar ${card?.banco} •••• ${card?.last4}?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          if (await run(() => cardsApi.delete(id))) close();
        },
      },
    ]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScreenHeader title={card?.alias || card?.banco || 'Tarjeta'} onBack={close} />
      {error ? (
        <View style={styles.content}>
          <Notice tone="error">{error}</Notice>
          <Button title="Reintentar" kind="secondary" onPress={load} />
        </View>
      ) : !card || !draft || card.id !== id ? (
        <ActivityIndicator size="large" color={ThemeTokens.brandFill} style={{ marginTop: 40 }} />
      ) : (
        <KeyboardAvoider>
          <FormScrollView contentContainerStyle={styles.content}>
            {card.needsReview && (
              <Notice tone="warning">
                La app agregó esta tarjeta al recibir un pago. Revisa si es de débito o de crédito y
                guarda.
              </Notice>
            )}
            {card.type === 'credito' && <CardStatementPanel card={card} onChange={setCard} />}
            <CardForm draft={draft} onChange={setDraft} isNew={false} />
            <Button title="Guardar cambios" onPress={handleSave} loading={busy} />
            <Button
              title="Eliminar tarjeta"
              kind="danger"
              onPress={handleDelete}
              disabled={busy}
              style={{ marginTop: 10 }}
            />
          </FormScrollView>
        </KeyboardAvoider>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: ThemeTokens.background },
  content: { paddingHorizontal: 20, paddingBottom: 40 },
});
