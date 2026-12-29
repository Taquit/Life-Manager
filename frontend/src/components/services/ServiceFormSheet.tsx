import { useState } from 'react';
import { Alert } from 'react-native';
import { Button, Chips, DateField, Field, Input, Sheet } from '@/components/ui/Form';
import { getApiErrorMessage, servicesApi } from '@/services/api';
import { Category, Service, ServiceInput } from '@/types';
import { addMonths, localMonth, monthLabel } from '@/utils/dates';
import { parseAmountInput } from '@/utils/format';
import { frequencyLabel } from '@/utils/services';

const FREQUENCIES = [1, 2, 3, 4, 6, 12];

export function ServiceFormSheet({
  service,
  categories,
  onClose,
  onDone,
}: {
  service: Service | null;
  categories: Category[];
  onClose: () => void;
  onDone: () => void;
}) {
  const thisMonth = localMonth();
  const originalMonth =
    service?.pendingPeriods[0]?.period ?? service?.next?.period ?? thisMonth;

  const [name, setName] = useState(service?.name ?? '');
  const [amount, setAmount] = useState(service ? String(service.amount) : '');
  const [recurring, setRecurring] = useState(service?.recurring ?? true);
  const [payDay, setPayDay] = useState(service?.payDay ? String(service.payDay) : '');
  const [frequency, setFrequency] = useState(service?.frequencyMonths ?? 1);
  const [month, setMonth] = useState(originalMonth);
  const [dueDate, setDueDate] = useState(service?.dueDate ?? null);
  const [categoryId, setCategoryId] = useState(service?.categoryId ?? null);
  const [busy, setBusy] = useState(false);

  // Los doce meses siguientes, mas el que ya tiene si queda fuera
  const months = Array.from({ length: 12 }, (_, i) => addMonths(thisMonth, i));
  if (!months.includes(month)) months[month < thisMonth ? 'unshift' : 'push'](month);
  const frequencies = FREQUENCIES.includes(frequency)
    ? FREQUENCIES
    : [...FREQUENCIES, frequency].sort((a, b) => a - b);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await work();
      onDone();
    } catch (err) {
      Alert.alert('No se pudo guardar', getApiErrorMessage(err));
      setBusy(false);
    }
  };

  const handleSave = () => {
    const value = parseAmountInput(amount);
    const day = Number(payDay);
    if (!name.trim()) return Alert.alert('Falta el nombre', 'Escribe el nombre del servicio.');
    if (!value) return Alert.alert('Falta el monto', 'Escribe un monto mayor a 0.');
    if (recurring && !(Number.isInteger(day) && day >= 1 && day <= 31)) {
      return Alert.alert('Falta el día de pago', 'Escribe un día entre 1 y 31.');
    }

    const data: ServiceInput = { name: name.trim(), amount: value, categoryId };
    if (recurring) {
      data.payDay = day;
      data.frequencyMonths = frequency;
      // Sin cambios de calendario no se manda: el servidor empezaria de nuevo desde ese mes
      const rescheduled =
        !service ||
        !service.recurring ||
        frequency !== service.frequencyMonths ||
        month !== originalMonth;
      if (rescheduled) data.startPeriod = month;
    } else {
      data.payDay = null;
      data.dueDate = dueDate;
    }
    run(() => (service ? servicesApi.update(service.id, data) : servicesApi.create(data)));
  };

  const handleDelete = () => {
    if (!service) return;
    Alert.alert(
      `¿Eliminar ${service.name}?`,
      'Los gastos que ya registraste se conservan.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: () => run(() => servicesApi.delete(service.id)),
        },
      ]
    );
  };

  return (
    <Sheet visible title={service ? 'Editar servicio' : 'Nuevo servicio'} onClose={onClose}>
      <Field label="Nombre">
        <Input value={name} onChangeText={setName} placeholder="Ej. Luz, internet, renta" />
      </Field>
      <Field label="Monto habitual ($)">
        <Input value={amount} onChangeText={setAmount} placeholder="0.00" keyboardType="decimal-pad" />
      </Field>
      <Field label="Se paga">
        <Chips
          options={[
            { value: 1, label: 'Cada cierto tiempo' },
            { value: 0, label: 'Una sola vez' },
          ]}
          value={recurring ? 1 : 0}
          onChange={(value) => setRecurring(value === 1)}
        />
      </Field>
      {recurring ? (
        <>
          <Field label="Periodicidad">
            <Chips
              wrap
              options={frequencies.map((count) => ({ value: count, label: frequencyLabel(count) }))}
              value={frequency}
              onChange={setFrequency}
            />
          </Field>
          <Field
            label="Día de pago"
            hint="Si el mes tiene menos días, se toma el último."
          >
            <Input
              value={payDay}
              onChangeText={setPayDay}
              placeholder="1 a 31"
              keyboardType="number-pad"
              maxLength={2}
            />
          </Field>
          <Field
            label={service ? 'Próximo mes de pago' : 'Primer mes de pago'}
            hint={
              frequency === 1
                ? undefined
                : `Después toca en ${monthLabel(addMonths(month, frequency)).toLowerCase()}.`
            }
          >
            <Chips
              options={months.map((item) => ({ value: item, label: monthLabel(item) }))}
              value={month}
              onChange={setMonth}
            />
          </Field>
        </>
      ) : (
        <Field label="Fecha de vencimiento (opcional)">
          <DateField value={dueDate} onChange={setDueDate} />
        </Field>
      )}
      <Field label="Categoría">
        <Chips
          options={[
            { value: null as string | null, label: 'Sin categoría' },
            ...categories.map((category) => ({
              value: category.id as string | null,
              label: category.name,
              color: category.color,
            })),
          ]}
          value={categoryId}
          onChange={setCategoryId}
        />
      </Field>
      <Button title={service ? 'Guardar cambios' : 'Crear servicio'} onPress={handleSave} loading={busy} />
      {service && (
        <Button
          title="Eliminar servicio"
          kind="danger"
          onPress={handleDelete}
          disabled={busy}
          style={{ marginTop: 10 }}
        />
      )}
    </Sheet>
  );
}
