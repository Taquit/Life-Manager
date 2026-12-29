import { Service } from '../types';
import { dayLabel, monthLabel } from './dates';

export const frequencyLabel = (months: number): string =>
  months === 1 ? 'Cada mes' : months === 12 ? 'Cada año' : `Cada ${months} meses`;

export const isUnpaid = (service: Service): boolean =>
  service.state === 'pendiente' || service.state === 'vencido';

export const statusText = (service: Service): string => {
  const oldest = service.pendingPeriods[0];
  const count = service.pendingPeriods.length;
  const more = count > 1 ? ` · ${count} períodos sin pagar` : '';
  switch (service.state) {
    case 'vencido':
      return `Venció el ${dayLabel(oldest.dueDate!)}${more}`;
    case 'pendiente':
      return oldest.dueDate ? `Vence el ${dayLabel(oldest.dueDate)}` : 'Sin fecha límite';
    case 'programado':
      return service.next?.dueDate
        ? `Primer pago: ${dayLabel(service.next.dueDate)}`
        : 'Todavía no empieza';
    default: {
      const label =
        service.currentPayment?.status === 'omitido'
          ? `Omitido en ${monthLabel(service.currentPeriod).toLowerCase()}`
          : 'Pagado';
      return service.next?.dueDate ? `${label} · Próximo: ${dayLabel(service.next.dueDate)}` : label;
    }
  }
};
