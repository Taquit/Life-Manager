import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Chips, Field, Input } from '@/components/ui/Form';
import { Radii, ThemeTokens } from '@/constants/theme';
import { Card, CreateCardDTO } from '@/types';
import { parseAmountInput } from '@/utils/format';

const COLORS = ['#7C3AED', '#39FFC4', '#4D9EFF', '#FF5C7A', '#FF9142', '#FFD23F'];

export interface CardDraft {
  type: string;
  banco: string;
  alias: string;
  last4: string;
  color: string;
  linkedGoogle: boolean;
  cutDay: string;
  payDay: string;
  creditLimit: string;
  // Solo al crearla
  openingBalance: string;
}

const text = (value: number | null) => (value === null ? '' : String(value));

export const emptyCard = (): CardDraft => ({
  type: 'debito',
  banco: '',
  alias: '',
  last4: '',
  color: COLORS[0],
  linkedGoogle: false,
  cutDay: '',
  payDay: '',
  creditLimit: '',
  openingBalance: '',
});

export const cardDraftOf = (card: Card): CardDraft => ({
  type: card.type,
  banco: card.banco,
  alias: card.alias ?? '',
  last4: card.last4,
  color: card.color,
  linkedGoogle: card.linkedGoogle,
  cutDay: text(card.cutDay),
  payDay: text(card.payDay),
  creditLimit: text(card.creditLimit),
  openingBalance: '',
});

export const validateCard = (
  draft: CardDraft,
  isNew: boolean
): { input: CreateCardDTO } | { error: string } => {
  if (!draft.banco.trim()) return { error: 'Escribe el banco.' };
  if (!/^\d{4}$/.test(draft.last4.trim())) return { error: 'Escribe los 4 últimos dígitos.' };
  const input: CreateCardDTO = {
    type: draft.type,
    banco: draft.banco.trim(),
    alias: draft.alias.trim() || null,
    last4: draft.last4.trim(),
    color: draft.color,
    linkedGoogle: draft.linkedGoogle,
    cutDay: null,
    payDay: null,
    creditLimit: null,
  };
  if (draft.type !== 'credito') return { input };

  for (const [key, label] of [['cutDay', 'corte'], ['payDay', 'pago']] as const) {
    if (!draft[key].trim()) continue;
    const day = Number(draft[key]);
    if (!Number.isInteger(day) || day < 1 || day > 31) {
      return { error: `El día de ${label} va de 1 a 31.` };
    }
    input[key] = day;
  }
  if (draft.creditLimit.trim()) {
    const limit = parseAmountInput(draft.creditLimit);
    if (limit === null) return { error: 'El límite no es un monto válido.' };
    input.creditLimit = limit;
  }
  if (isNew && draft.openingBalance.trim()) {
    const balance = parseAmountInput(draft.openingBalance);
    if (balance === null) return { error: 'Lo que debes hoy no es un monto válido.' };
    input.openingBalance = balance;
  }
  return { input };
};

export function CardForm({
  draft,
  onChange,
  isNew,
}: {
  draft: CardDraft;
  onChange: (draft: CardDraft) => void;
  isNew: boolean;
}) {
  const set = (changes: Partial<CardDraft>) => onChange({ ...draft, ...changes });
  const isCredit = draft.type === 'credito';
  return (
    <>
      <Field label="Tipo">
        <Chips
          options={[
            { value: 'debito', label: 'Débito' },
            { value: 'credito', label: 'Crédito' },
          ]}
          value={draft.type}
          onChange={(type) => set({ type })}
        />
      </Field>
      <Field label="Banco">
        <Input
          placeholder="Ej: BBVA, Santander, Banorte"
          value={draft.banco}
          onChangeText={(banco) => set({ banco })}
        />
      </Field>
      <Field label="Nombre para identificarla (opcional)">
        <Input
          placeholder="Ej: Nómina, gastos diarios"
          value={draft.alias}
          onChangeText={(alias) => set({ alias })}
        />
      </Field>
      <Field label="4 últimos dígitos">
        <Input
          placeholder="1234"
          maxLength={4}
          keyboardType="number-pad"
          value={draft.last4}
          onChangeText={(last4) => set({ last4 })}
        />
      </Field>
      {isCredit && (
        <>
          <View style={styles.row}>
            <View style={styles.half}>
              <Field label="Día de corte">
                <Input
                  placeholder="1 a 31"
                  keyboardType="number-pad"
                  maxLength={2}
                  value={draft.cutDay}
                  onChangeText={(cutDay) => set({ cutDay })}
                />
              </Field>
            </View>
            <View style={styles.half}>
              <Field label="Día límite de pago">
                <Input
                  placeholder="1 a 31"
                  keyboardType="number-pad"
                  maxLength={2}
                  value={draft.payDay}
                  onChangeText={(payDay) => set({ payDay })}
                />
              </Field>
            </View>
          </View>
          <Field label="Límite de crédito (opcional)">
            <Input
              placeholder="0.00"
              keyboardType="decimal-pad"
              value={draft.creditLimit}
              onChangeText={(creditLimit) => set({ creditLimit })}
            />
          </Field>
          {isNew && (
            <Field
              label="Lo que debes hoy"
              hint="Es el punto de partida para calcular cada corte. Si no debes nada, escribe 0."
            >
              <Input
                placeholder="0.00"
                keyboardType="decimal-pad"
                value={draft.openingBalance}
                onChangeText={(openingBalance) => set({ openingBalance })}
              />
            </Field>
          )}
        </>
      )}
      <Field label="Color">
        <View style={styles.colors}>
          {[...new Set([...COLORS, draft.color])].map((color) => (
            <Pressable
              key={color}
              style={[
                styles.color,
                { backgroundColor: color },
                draft.color === color && styles.colorSelected,
              ]}
              onPress={() => set({ color })}
            />
          ))}
        </View>
      </Field>
      <View style={styles.switchRow}>
        <Text style={styles.switchLabel}>Vinculada a Google Pay</Text>
        <Switch
          value={draft.linkedGoogle}
          onValueChange={(linkedGoogle) => set({ linkedGoogle })}
          trackColor={{ false: ThemeTokens.surfaceTrack, true: ThemeTokens.brandFill }}
          thumbColor={draft.linkedGoogle ? ThemeTokens.incomeText : ThemeTokens.placeholder}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12 },
  half: { flex: 1 },
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  color: { width: 36, height: 36, borderRadius: 18 },
  colorSelected: { borderWidth: 3, borderColor: ThemeTokens.textPrimary },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: ThemeTokens.surface,
    borderRadius: Radii.input,
    borderWidth: 1,
    borderColor: ThemeTokens.borderSubtle,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginBottom: 24,
  },
  switchLabel: { fontSize: 14, fontWeight: '600', color: ThemeTokens.textPrimary },
});
