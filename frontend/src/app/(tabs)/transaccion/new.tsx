import { useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { FormScrollView, KeyboardAvoider } from '@/components/KeyboardForm';
import {
  emptyDraft,
  TransactionForm,
  useFormLists,
  validateDraft,
} from '@/components/TransactionForm';
import { Button, ScreenHeader } from '@/components/ui/Form';
import { ThemeTokens } from '@/constants/theme';
import { useCloseScreen } from '@/hooks/use-close-screen';
import { getApiErrorMessage, transactionsApi } from '@/services/api';
import { notifyBudget } from '@/services/notiProcesor';
import { TransactionType } from '@/types';

export default function NuevaTransaccionScreen() {
  const close = useCloseScreen('/(tabs)/transaccion');
  // La pantalla de tarjetas abre esta con el pago ya elegido
  const params = useLocalSearchParams<{ type?: TransactionType; cardId?: string; amount?: string }>();
  const [draft, setDraft] = useState(() => ({
    ...emptyDraft(),
    type: params.type ?? 'gasto',
    cardId: params.cardId ?? null,
    amount: params.amount ?? '',
  }));
  const [saving, setSaving] = useState(false);
  const { cards, categories } = useFormLists();

  const handleSave = async () => {
    const result = validateDraft(draft, cards);
    if ('error' in result) return Alert.alert('Faltan datos', result.error);
    setSaving(true);
    try {
      const { budgetAlert } = await transactionsApi.create(result.input);
      if (budgetAlert) notifyBudget(budgetAlert);
      close();
    } catch (err) {
      Alert.alert('No se guardó', getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScreenHeader title="Nuevo movimiento" onBack={close} />
      <KeyboardAvoider>
        <FormScrollView contentContainerStyle={styles.content}>
          <Text style={styles.info}>
            Los pagos que avisan tus bancos se agregan solos. Usa este formulario para efectivo u
            otros movimientos.
          </Text>
          <TransactionForm draft={draft} onChange={setDraft} cards={cards} categories={categories} />
          <Button title="Guardar" onPress={handleSave} loading={saving} />
        </FormScrollView>
      </KeyboardAvoider>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: ThemeTokens.background },
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  info: { fontSize: 13, lineHeight: 18, color: ThemeTokens.textTertiary, marginBottom: 20 },
});
