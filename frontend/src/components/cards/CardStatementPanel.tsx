import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AmountSheet } from '@/components/ui/AmountSheet';
import { Button, Notice } from '@/components/ui/Form';
import { Radii, ThemeTokens } from '@/constants/theme';
import { cardsApi } from '@/services/api';
import { syncReminders } from '@/services/reminders';
import { Card } from '@/types';
import { dayLabel } from '@/utils/dates';
import { formatMoney } from '@/utils/format';

// Lo que se debe de una tarjeta de credito, segun lo registrado en la app
export function CardStatementPanel({ card, onChange }: { card: Card; onChange: (card: Card) => void }) {
  const router = useRouter();
  const [sheet, setSheet] = useState<'opening' | 'statement' | null>(null);
  const { statement } = card;

  if (!card.cutDay || !card.payDay) {
    return (
      <Notice tone="warning">
        Completa el día de corte y el de pago, y guarda, para ver cuánto debes en cada corte.
      </Notice>
    );
  }

  const saveOpening = async (amount: number) => {
    onChange(await cardsApi.update(card.id, { openingBalance: amount }));
    syncReminders();
  };
  const saveStatement = async (amount: number) => {
    onChange(await cardsApi.correctStatement(card.id, amount));
    syncReminders();
  };

  return (
    <View style={styles.panel}>
      {!statement ? (
        <>
          <Text style={styles.title}>¿Cuánto debes hoy?</Text>
          <Text style={styles.text}>
            Escríbelo una vez como punto de partida. Desde ahí la app suma tus compras y resta tus
            pagos.
          </Text>
          <Button
            title="Escribir lo que debo hoy"
            onPress={() => setSheet('opening')}
            style={{ marginTop: 14 }}
          />
        </>
      ) : (
        <>
          <Text style={styles.label}>
            {statement.overdue ? 'VENCIDO' : 'POR PAGAR DEL ÚLTIMO CORTE'}
          </Text>
          <Text style={[styles.due, statement.overdue && { color: ThemeTokens.expenseText }]}>
            {formatMoney(statement.due)}
          </Text>
          <Text style={styles.text}>
            {statement.due === 0
              ? `No debes nada del corte del ${dayLabel(statement.lastCutDate)}.`
              : `Corte del ${dayLabel(statement.lastCutDate)}. Paga antes del ${dayLabel(
                  statement.payDate
                )}.`}
          </Text>

          <View style={styles.rows}>
            <Row
              label={`Para el corte del ${dayLabel(statement.nextCutDate)}`}
              value={formatMoney(statement.accruing)}
            />
            {statement.creditBalance > 0 && (
              <Row label="Saldo a favor" value={formatMoney(statement.creditBalance)} />
            )}
            <Row label="Deuda total" value={formatMoney(statement.totalDebt)} />
            {statement.available !== null && (
              <Row label="Disponible" value={formatMoney(statement.available)} />
            )}
          </View>

          {statement.installmentPlans.length > 0 && (
            <View style={styles.plans}>
              <Text style={styles.label}>MESES SIN INTERESES</Text>
              {statement.installmentPlans.map((plan) => (
                <Row
                  key={plan.transactionId}
                  label={`${plan.concept ?? 'Compra'} · faltan ${plan.remainingInstallments} de ${
                    plan.installments
                  }`}
                  value={formatMoney(plan.remainingAmount)}
                />
              ))}
            </View>
          )}

          <Button
            title="Registrar un pago"
            onPress={() =>
              router.push({
                pathname: '/(tabs)/transaccion/new',
                params: {
                  type: 'pago_tarjeta',
                  cardId: card.id,
                  ...(statement.due > 0 && { amount: String(statement.due) }),
                },
              } as any)
            }
            style={{ marginTop: 16 }}
          />
          <Button
            title="Corregir con mi estado de cuenta"
            kind="secondary"
            onPress={() => setSheet('statement')}
            style={{ marginTop: 10 }}
          />
          <Text style={styles.note}>
            Es un cálculo con lo registrado aquí. No incluye intereses ni comisiones del banco.
          </Text>
        </>
      )}

      {sheet === 'opening' && (
        <AmountSheet
          title="Lo que debes hoy"
          label="Deuda total de la tarjeta ($)"
          hint="Aparece en la app de tu banco como saldo o deuda total. Si no debes nada, escribe 0."
          onSave={saveOpening}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'statement' && statement && (
        <AmountSheet
          title="Corregir el corte"
          label={`Total del corte del ${dayLabel(statement.lastCutDate)} ($)`}
          hint="Copia el total de tu estado de cuenta, no el pago mínimo. Los pagos que hiciste después del corte se restan solos."
          onSave={saveStatement}
          onClose={() => setSheet(null)}
        />
      )}
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: ThemeTokens.surface,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
    padding: 18,
    marginBottom: 24,
  },
  title: { fontSize: 16, fontWeight: '700', color: ThemeTokens.textPrimary, marginBottom: 6 },
  text: { fontSize: 13, lineHeight: 19, color: ThemeTokens.textSecondary },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8, color: ThemeTokens.textTertiary },
  due: {
    fontSize: 32,
    fontWeight: '700',
    color: ThemeTokens.textPrimary,
    fontVariant: ['tabular-nums'],
    marginVertical: 4,
  },
  rows: { marginTop: 14, gap: 8 },
  plans: {
    marginTop: 16,
    paddingTop: 14,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: ThemeTokens.borderSubtle,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  rowLabel: { flex: 1, fontSize: 13, color: ThemeTokens.textSecondary },
  rowValue: {
    fontSize: 14,
    fontWeight: '700',
    color: ThemeTokens.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  note: { fontSize: 12, lineHeight: 17, color: ThemeTokens.textTertiary, marginTop: 12 },
});
