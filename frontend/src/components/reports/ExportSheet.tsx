import { useState } from 'react';
import { Alert } from 'react-native';
import { Button, Chips, DateField, Field, Notice, Sheet } from '@/components/ui/Form';
import { getApiErrorMessage } from '@/services/api';
import { exportTransactions } from '@/services/exportCsv';
import { dayInMonth, localDay, monthLabel } from '@/utils/dates';

type Range = 'month' | 'year' | 'custom';

export function ExportSheet({ month, onClose }: { month: string; onClose: () => void }) {
  const year = month.substring(0, 4);
  const [range, setRange] = useState<Range>('month');
  const [from, setFrom] = useState(`${month}-01`);
  const [to, setTo] = useState(() => {
    const end = dayInMonth(month, 31);
    return end < localDay() ? end : localDay();
  });
  const [busy, setBusy] = useState(false);

  const handleExport = async () => {
    const [start, end] =
      range === 'month'
        ? [`${month}-01`, dayInMonth(month, 31)]
        : range === 'year'
        ? [`${year}-01-01`, `${year}-12-31`]
        : [from, to];
    if (start > end) return Alert.alert('Revisa las fechas', 'La primera debe ser anterior.');
    setBusy(true);
    try {
      const count = await exportTransactions(start, end);
      if (count === 0) Alert.alert('Nada que exportar', 'No hay movimientos en ese período.');
      else onClose();
    } catch (err) {
      Alert.alert('No se pudo exportar', getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible title="Exportar movimientos" onClose={onClose}>
      <Field label="Período">
        <Chips
          wrap
          options={[
            { value: 'month', label: monthLabel(month) },
            { value: 'year', label: `Todo ${year}` },
            { value: 'custom', label: 'Elegir fechas' },
          ]}
          value={range}
          onChange={setRange}
        />
      </Field>
      {range === 'custom' && (
        <>
          <Field label="Desde">
            <DateField value={from} onChange={setFrom} max={localDay()} />
          </Field>
          <Field label="Hasta">
            <DateField value={to} onChange={setTo} max={localDay()} />
          </Field>
        </>
      )}
      <Notice>
        Se crea un archivo CSV para Excel o Google Sheets. Tiene tus datos sin protección: compártelo
        solo con quien confíes.
      </Notice>
      <Button title="Exportar" onPress={handleExport} loading={busy} />
    </Sheet>
  );
}
