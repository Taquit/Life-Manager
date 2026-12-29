import { useState } from 'react';
import { Alert } from 'react-native';
import { Button, Field, Input, Sheet } from '@/components/ui/Form';
import { getApiErrorMessage } from '@/services/api';
import { parseAmountInput } from '@/utils/format';

// Pide un solo monto. Admite 0.
export function AmountSheet({
  title,
  label,
  hint,
  initial,
  onSave,
  onClose,
}: {
  title: string;
  label: string;
  hint: string;
  initial?: number | null;
  onSave: (amount: number) => Promise<void>;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState(initial === null || initial === undefined ? '' : String(initial));
  const [busy, setBusy] = useState(false);

  const handleSave = async () => {
    const value = parseAmountInput(amount);
    if (value === null) return Alert.alert('Falta el monto', 'Escribe un monto, o 0.');
    setBusy(true);
    try {
      await onSave(value);
      onClose();
    } catch (err) {
      Alert.alert('No se guardó', getApiErrorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Sheet visible title={title} onClose={onClose}>
      <Field label={label} hint={hint}>
        <Input
          value={amount}
          onChangeText={setAmount}
          placeholder="0.00"
          keyboardType="decimal-pad"
          autoFocus
        />
      </Field>
      <Button title="Guardar" onPress={handleSave} loading={busy} />
    </Sheet>
  );
}
