import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Chips, Field, Input, Sheet } from '@/components/ui/Form';
import { Radii, ThemeTokens } from '@/constants/theme';
import { getApiErrorMessage, servicesApi } from '@/services/api';
import { notifyBudget } from '@/services/notiProcesor';
import { Service, ServiceMatch } from '@/types';
import { localDay, monthLabel, relativeDayLabel } from '@/utils/dates';
import { formatMoney, parseAmountInput } from '@/utils/format';

export function PayServiceSheet({
  service,
  onClose,
  onDone,
}: {
  service: Service;
  onClose: () => void;
  onDone: () => void;
}) {
  const periods = service.pendingPeriods.length > 0 ? service.pendingPeriods : service.next ? [service.next] : [];
  const [period, setPeriod] = useState(periods[0]?.period ?? service.currentPeriod);
  const [amount, setAmount] = useState(String(service.amount));
  const [matches, setMatches] = useState<ServiceMatch[]>([]);
  // null: el pago crea un gasto nuevo
  const [linked, setLinked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const value = parseAmountInput(amount);

  useEffect(() => {
    let current = true;
    setLinked(null);
    setMatches([]);
    if (!value) return;
    const timer = setTimeout(() => {
      servicesApi
        .getMatches(service.id, value)
        .then((found) => current && setMatches(found))
        .catch(() => {});
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [service.id, value]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
      onDone();
    } catch (err) {
      Alert.alert('No se pudo completar', getApiErrorMessage(err));
      setBusy(false);
    }
  };

  const handlePay = () => {
    if (!value) return Alert.alert('Falta el monto', 'Escribe cuánto pagaste.');
    run(async () => {
      const { budgetAlert } = await servicesApi.pay(
        service.id,
        linked ? { period, transactionId: linked } : { period, amount: value }
      );
      if (budgetAlert) notifyBudget(budgetAlert);
    });
  };

  return (
    <Sheet visible title={`Pagar ${service.name}`} onClose={onClose}>
      {service.recurring && (
        <Field label="Período">
          <Chips
            options={periods.map((item) => ({ value: item.period, label: monthLabel(item.period) }))}
            value={period}
            onChange={setPeriod}
          />
        </Field>
      )}
      <Field label="Cuánto pagaste ($)" hint="Cambia solo este pago, no el monto habitual del servicio.">
        <Input value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
      </Field>
      {matches.length > 0 && (
        <Field label="¿Ya estaba registrado?">
          {[{ id: null, title: 'No, crear un gasto nuevo' } as const, ...matches.map((match) => ({
            id: match.id,
            title: `${match.note ?? 'Sin concepto'} · ${formatMoney(match.amount)} · ${relativeDayLabel(
              localDay(new Date(match.date))
            )}`,
          }))].map((option) => (
            <Pressable
              key={option.id ?? 'new'}
              style={styles.option}
              onPress={() => setLinked(option.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected: linked === option.id }}
            >
              <View style={[styles.radio, linked === option.id && styles.radioOn]} />
              <Text style={styles.optionText}>{option.title}</Text>
            </Pressable>
          ))}
        </Field>
      )}
      <Button title={linked ? 'Usar ese gasto como pago' : 'Registrar pago'} onPress={handlePay} loading={busy} />
      <Button
        title={service.recurring ? `Omitir ${monthLabel(period).toLowerCase()}` : 'Omitir'}
        kind="secondary"
        onPress={() => run(async () => void (await servicesApi.skip(service.id, period)))}
        disabled={busy}
        style={{ marginTop: 10 }}
      />
      <Text style={styles.hint}>Omitir lo quita de los pendientes sin crear un gasto.</Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: ThemeTokens.surface,
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
    borderRadius: Radii.input,
    padding: 14,
    marginBottom: 8,
  },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: ThemeTokens.borderDashed,
  },
  radioOn: { borderWidth: 5, borderColor: ThemeTokens.brandText },
  optionText: { flex: 1, fontSize: 14, color: ThemeTokens.textPrimary },
  hint: { fontSize: 12, color: ThemeTokens.textTertiary, textAlign: 'center', marginTop: 8 },
});
