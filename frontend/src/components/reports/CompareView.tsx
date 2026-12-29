import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Button, Chips, Field, Notice } from '@/components/ui/Form';
import { Radii, ThemeTokens } from '@/constants/theme';
import { getApiErrorMessage, transactionsApi } from '@/services/api';
import { Change, MonthComparison } from '@/types';
import { addMonths, monthLabel } from '@/utils/dates';
import { formatMoney } from '@/utils/format';

const changeText = ({ current, previous, difference, percentage }: Change): string => {
  if (current === 0 && previous === 0) return 'Sin movimientos';
  if (percentage === null) return 'Nuevo';
  if (difference === 0) return 'Igual';
  const sign = difference > 0 ? '+' : '-';
  return `${sign}${formatMoney(Math.abs(difference))} (${sign}${Math.abs(percentage)} %)`;
};

// Gastar mas es malo; ingresar mas es bueno
const changeColor = (difference: number, moreIsGood: boolean) =>
  difference === 0
    ? ThemeTokens.textSecondary
    : difference > 0 === moreIsGood
    ? ThemeTokens.incomeText
    : ThemeTokens.expenseText;

export function CompareView({ month }: { month: string }) {
  const [other, setOther] = useState(addMonths(month, -1));
  const [data, setData] = useState<MonthComparison | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const options = Array.from({ length: 12 }, (_, i) => addMonths(month, -1 - i));

  useEffect(() => setOther(addMonths(month, -1)), [month]);

  useEffect(() => {
    let current = true;
    setData(null);
    setError(null);
    transactionsApi
      .compare(month, other)
      .then((result) => current && setData(result))
      .catch((err) => current && setError(getApiErrorMessage(err)));
    return () => {
      current = false;
    };
  }, [month, other, attempt]);

  return (
    <>
      <Field label={`Comparar ${monthLabel(month).toLowerCase()} con`}>
        <Chips
          options={options.map((item) => ({ value: item, label: monthLabel(item) }))}
          value={other}
          onChange={setOther}
        />
      </Field>
      {error ? (
        <Notice tone="error">
          <Text style={styles.name}>{error}</Text>
          <Button title="Reintentar" kind="secondary" onPress={() => setAttempt(attempt + 1)} style={{ marginTop: 12 }} />
        </Notice>
      ) : !data ? (
        <ActivityIndicator size="large" color={ThemeTokens.brandFill} style={{ marginTop: 30 }} />
      ) : (
        <>
          {data.throughDay !== null && (
            <Text style={styles.partial}>
              El mes sigue en curso: se comparan los días 1 al {data.throughDay} de ambos.
            </Text>
          )}
          <View style={styles.card}>
            <Row name="Gastos" change={data.expense} moreIsGood={false} />
            <Row name="Ingresos" change={data.income} moreIsGood />
            <View style={styles.row}>
              <Text style={styles.name}>Balance</Text>
              <View style={styles.values}>
                <Text style={styles.amount}>{formatMoney(data.balance.current)}</Text>
                <Text style={styles.previous}>antes {formatMoney(data.balance.previous)}</Text>
              </View>
            </View>
          </View>
          <Text style={styles.title}>Gastos por categoría</Text>
          {data.categories.length === 0 ? (
            <Text style={styles.previous}>No hay gastos en ninguno de los dos meses.</Text>
          ) : (
            <View style={styles.card}>
              {data.categories.map((category) => (
                <Row
                  key={category.categoryId}
                  name={category.categoryName}
                  color={category.categoryColor}
                  change={category}
                  moreIsGood={false}
                />
              ))}
            </View>
          )}
        </>
      )}
    </>
  );
}

function Row({
  name,
  color,
  change,
  moreIsGood,
}: {
  name: string;
  color?: string;
  change: Change;
  moreIsGood: boolean;
}) {
  return (
    <View style={styles.row}>
      {color && <View style={[styles.dot, { backgroundColor: color }]} />}
      <Text style={styles.name} numberOfLines={1}>
        {name}
      </Text>
      <View style={styles.values}>
        <Text style={styles.amount}>{formatMoney(change.current)}</Text>
        <Text style={[styles.change, { color: changeColor(change.difference, moreIsGood) }]}>
          {changeText(change)}
        </Text>
        {change.previous > 0 && (
          <Text style={styles.previous}>antes {formatMoney(change.previous)}</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  partial: { fontSize: 12.5, lineHeight: 18, color: ThemeTokens.textSecondary, marginBottom: 12 },
  card: {
    backgroundColor: ThemeTokens.surface,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
    paddingHorizontal: 18,
    paddingVertical: 6,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: ThemeTokens.textPrimary,
    marginTop: 20,
    marginBottom: 12,
  },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: 10 },
  name: { flex: 1, fontSize: 14, color: ThemeTokens.textPrimary },
  values: { alignItems: 'flex-end' },
  amount: {
    fontSize: 15,
    fontWeight: '700',
    color: ThemeTokens.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  change: { fontSize: 12.5, fontWeight: '600', marginTop: 2 },
  previous: { fontSize: 12, color: ThemeTokens.textTertiary, marginTop: 2 },
});
