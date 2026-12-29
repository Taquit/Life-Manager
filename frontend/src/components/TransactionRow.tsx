import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { CategoryIcon } from '@/components/CategoryIcon';
import { ThemeTokens } from '@/constants/theme';
import { Transaction } from '@/types';
import { formatMoney } from '@/utils/format';

export const amountColor = (type: Transaction['type']) =>
  type === 'ingreso'
    ? ThemeTokens.incomeText
    : type === 'pago_tarjeta'
    ? ThemeTokens.brandSoftText
    : ThemeTokens.expenseText;

// Un pago de tarjeta no es ingreso ni gasto: va sin signo
const signOf = (type: Transaction['type']) =>
  type === 'ingreso' ? '+' : type === 'pago_tarjeta' ? '' : '-';

export function TransactionRow({
  tx,
  divider,
  onPress,
}: {
  tx: Transaction;
  divider: boolean;
  onPress: () => void;
}) {
  const isPayment = tx.type === 'pago_tarjeta';
  const group = isPayment ? 'Pago de tarjeta' : tx.categoryName || 'Sin categoría';
  return (
    <Pressable style={[styles.row, divider && styles.divider]} onPress={onPress}>
      <CategoryIcon
        name={isPayment ? 'Tarjeta' : tx.categoryName || tx.note}
        color={tx.categoryColor}
        size={40}
        iconSize={20}
        borderRadius={12}
        style={{ marginRight: 12 }}
      />
      <View style={styles.details}>
        <Text style={styles.title} numberOfLines={1}>
          {tx.note || tx.categoryName || 'Movimiento'}
        </Text>
        <Text style={styles.subtitle} numberOfLines={1}>
          {[group, tx.cardBanco, tx.installments > 1 && `${tx.installments} meses`]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {tx.possibleDuplicateOf && (
          <Text style={styles.duplicate}>Posible duplicado: toca para revisar</Text>
        )}
      </View>
      {tx.isAuto && (
        <SymbolView
          name={{ ios: 'wave.3.forward', android: 'contactless', web: 'contactless' }}
          size={14}
          tintColor={ThemeTokens.textTertiary}
          style={{ marginHorizontal: 6 }}
        />
      )}
      <Text style={[styles.amount, { color: amountColor(tx.type) }]}>
        {signOf(tx.type)}
        {formatMoney(tx.amount)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  divider: { borderBottomWidth: 1, borderBottomColor: ThemeTokens.surfaceTrack },
  details: { flex: 1 },
  title: { fontSize: 15, fontWeight: '600', color: ThemeTokens.textPrimary },
  subtitle: { fontSize: 12, color: ThemeTokens.textTertiary, marginTop: 2 },
  duplicate: { fontSize: 12, fontWeight: '600', color: ThemeTokens.pendingText, marginTop: 3 },
  amount: { fontSize: 15.5, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
