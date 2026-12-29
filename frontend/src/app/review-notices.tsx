import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Button, Chips, Field, Input, ScreenHeader, Sheet } from '@/components/ui/Form';
import { Radii, ThemeTokens } from '@/constants/theme';
import { notifyBudget } from '@/services/notiProcesor';
import { enqueueTransaction, flushOfflineQueue } from '@/services/offlineQueue';
import {
  getReviewNotices,
  needsAttention,
  removeReviewNotices,
  ReviewNotice,
} from '@/services/reviewNotices';
import { TransactionType } from '@/types';
import { localDay, relativeDayLabel } from '@/utils/dates';
import { formatMoney, parseAmountInput } from '@/utils/format';

const REASON: Record<ReviewNotice['reason'], string> = {
  doubtful: 'El texto no confirma que el pago se haya hecho.',
  promotion: 'Parece una promoción.',
  rejected: 'No se pudo registrar.',
};

export default function ReviewNoticesScreen() {
  const router = useRouter();
  const [notices, setNotices] = useState<ReviewNotice[]>([]);
  const [showPromotions, setShowPromotions] = useState(false);
  const [registering, setRegistering] = useState<ReviewNotice | null>(null);

  const load = useCallback(() => getReviewNotices().then(setNotices), []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const discard = async (ids: string[]) => {
    await removeReviewNotices(ids);
    load();
  };

  const pending = notices.filter(needsAttention);
  const promotions = notices.filter((notice) => !needsAttention(notice));

  const renderNotice = (notice: ReviewNotice) => (
    <View key={notice.id} style={styles.card}>
      <Text style={styles.meta}>
        {[
          notice.bankName,
          relativeDayLabel(localDay(new Date(notice.date))),
          notice.amount && formatMoney(notice.amount),
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      <Text style={styles.text}>{notice.text}</Text>
      <Text style={styles.reason}>{notice.detail ?? REASON[notice.reason]}</Text>
      <View style={styles.actions}>
        <Button
          title="Descartar"
          kind="secondary"
          onPress={() => discard([notice.id])}
          style={styles.action}
        />
        <Button title="Sí fue un pago" onPress={() => setRegistering(notice)} style={styles.action} />
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScreenHeader title="Avisos por revisar" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.intro}>
          Estos avisos de tus bancos no se registraron, porque no dicen con claridad que hubo una
          operación. Están guardados solo en este teléfono.
        </Text>
        {pending.length === 0 && <Text style={styles.empty}>No tienes avisos por revisar.</Text>}
        {pending.map(renderNotice)}

        {promotions.length > 0 && (
          <>
            <View style={styles.promotionsHeader}>
              <Pressable onPress={() => setShowPromotions(!showPromotions)} hitSlop={8}>
                <Text style={styles.link}>
                  {showPromotions ? 'Ocultar' : 'Ver'} promociones ignoradas ({promotions.length})
                </Text>
              </Pressable>
              {showPromotions && (
                <Pressable onPress={() => discard(promotions.map((n) => n.id))} hitSlop={8}>
                  <Text style={styles.link}>Borrar todas</Text>
                </Pressable>
              )}
            </View>
            {showPromotions && promotions.map(renderNotice)}
          </>
        )}
      </ScrollView>
      {registering && (
        <RegisterSheet
          notice={registering}
          onClose={() => setRegistering(null)}
          onDone={() => {
            setRegistering(null);
            load();
          }}
        />
      )}
    </SafeAreaView>
  );
}

function RegisterSheet({
  notice,
  onClose,
  onDone,
}: {
  notice: ReviewNotice;
  onClose: () => void;
  onDone: () => void;
}) {
  const [type, setType] = useState<TransactionType>(notice.type);
  const [amount, setAmount] = useState(notice.amount ? String(notice.amount) : '');
  const [note, setNote] = useState(notice.note);
  const [busy, setBusy] = useState(false);

  const handleSave = async () => {
    const value = parseAmountInput(amount);
    if (!value) return Alert.alert('Falta el monto', 'Escribe un monto mayor a 0.');
    setBusy(true);
    try {
      const queueId = await enqueueTransaction({
        amount: value,
        type,
        note: note.trim() || notice.note,
        bankName: notice.bankName,
        cardLast4: notice.cardLast4,
        originalText: notice.text,
        origin: notice.origin,
        date: notice.date,
      });
      await removeReviewNotices([notice.id]);
      const result = (await flushOfflineQueue()).get(queueId);
      if (result?.status === 'sent' && result.budgetAlert) notifyBudget(result.budgetAlert);
      if (result?.status !== 'sent') {
        Alert.alert(
          result?.status === 'rejected' ? 'No se pudo registrar' : 'Pendiente de sincronizar',
          result?.status === 'rejected'
            ? 'Vuelve a estar en la lista con el motivo.'
            : 'Se registrará cuando haya conexión.'
        );
      }
      onDone();
    } catch {
      Alert.alert('No se guardó', 'Intenta de nuevo.');
      setBusy(false);
    }
  };

  return (
    <Sheet visible title="Registrar movimiento" onClose={onClose}>
      <Field label="Tipo">
        <Chips
          options={[
            { value: 'gasto', label: 'Gasto' },
            { value: 'ingreso', label: 'Ingreso' },
            { value: 'pago_tarjeta', label: 'Pago de tarjeta' },
          ]}
          value={type}
          onChange={setType}
        />
      </Field>
      <Field label="Monto ($)">
        <Input value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" />
      </Field>
      <Field label="Concepto">
        <Input value={note} onChangeText={setNote} />
      </Field>
      <Button title="Registrar" onPress={handleSave} loading={busy} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: ThemeTokens.background },
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  intro: { fontSize: 13, lineHeight: 19, color: ThemeTokens.textSecondary, marginBottom: 20 },
  empty: { textAlign: 'center', marginVertical: 30, fontSize: 15, color: ThemeTokens.textSecondary },
  card: {
    backgroundColor: ThemeTokens.surface,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
    padding: 16,
    marginBottom: 12,
  },
  meta: { fontSize: 12, fontWeight: '600', color: ThemeTokens.textTertiary, marginBottom: 6 },
  text: { fontSize: 14, lineHeight: 20, color: ThemeTokens.textPrimary },
  reason: { fontSize: 12.5, color: ThemeTokens.pendingText, marginTop: 8 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  action: { flex: 1, minHeight: 44, paddingVertical: 10 },
  promotionsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
    marginBottom: 14,
  },
  link: { fontSize: 14, fontWeight: '600', color: ThemeTokens.brandText },
});
