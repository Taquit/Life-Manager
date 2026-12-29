import { useState } from 'react';
import { Alert, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { CardForm, emptyCard, validateCard } from '@/components/cards/CardForm';
import { FormScrollView, KeyboardAvoider } from '@/components/KeyboardForm';
import { Button, ScreenHeader } from '@/components/ui/Form';
import { ThemeTokens } from '@/constants/theme';
import { cardsApi, getApiErrorMessage } from '@/services/api';
import { syncReminders } from '@/services/reminders';

export default function NewCardScreen() {
  const router = useRouter();
  const [draft, setDraft] = useState(emptyCard);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    const result = validateCard(draft, true);
    if ('error' in result) return Alert.alert('Faltan datos', result.error);
    setSaving(true);
    try {
      await cardsApi.create(result.input);
      syncReminders();
      router.back();
    } catch (err) {
      Alert.alert('No se guardó', getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScreenHeader title="Agregar tarjeta" onBack={() => router.back()} />
      <KeyboardAvoider>
        <FormScrollView contentContainerStyle={styles.content}>
          <CardForm draft={draft} onChange={setDraft} isNew />
          <Button title="Guardar tarjeta" onPress={handleSave} loading={saving} />
        </FormScrollView>
      </KeyboardAvoider>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: ThemeTokens.background },
  content: { paddingHorizontal: 20, paddingBottom: 40 },
});
