import { addMonths, dayInMonth, monthOf, monthsBetween } from "./dates";

export interface ScheduledService {
  payDay: number | null;
  dueDate: string | null; // YYYY-MM-DD
  startPeriod: string; // YYYY-MM
  frequencyMonths: number;
}

export interface ServicePeriod {
  period: string; // YYYY-MM
  dueDate: string | null;
  overdue: boolean;
}

export interface ServiceStatus {
  // programado: su primer periodo todavia no empieza
  state: "pendiente" | "pagado" | "vencido" | "programado";
  recurring: boolean;
  // Periodo vigente: el que se deshace al desmarcar
  currentPeriod: string;
  // Sin pagar, del mas antiguo al mas reciente
  pendingPeriods: ServicePeriod[];
  // Siguiente vencimiento despues de los pendientes
  next: ServicePeriod | null;
}

// Con dia de pago se repite; solo con fecha (o sin ninguna) es un pago unico.
export const isRecurring = (service: Pick<ScheduledService, "payDay">): boolean =>
  service.payDay !== null;

export function serviceStatus(
  service: ScheduledService,
  settledPeriods: Set<string>,
  today: string
): ServiceStatus {
  const toPeriod = (period: string, dueDate: string | null): ServicePeriod => ({
    period,
    dueDate,
    overdue: dueDate !== null && dueDate < today,
  });

  if (!isRecurring(service)) {
    const settled = [...settledPeriods].sort()[0];
    const period = settled ?? (service.dueDate ? monthOf(service.dueDate) : monthOf(today));
    const pending = settled ? [] : [toPeriod(period, service.dueDate)];
    return {
      state: settled ? "pagado" : pending[0].overdue ? "vencido" : "pendiente",
      recurring: false,
      currentPeriod: period,
      pendingPeriods: pending,
      next: null,
    };
  }

  const every = Math.max(1, service.frequencyMonths);
  const elapsed = monthsBetween(service.startPeriod, monthOf(today));
  const periodAt = (index: number): ServicePeriod => {
    const period = addMonths(service.startPeriod, index * every);
    return toPeriod(period, dayInMonth(period, service.payDay!));
  };

  if (elapsed < 0) {
    const first = periodAt(0);
    const paidEarly = settledPeriods.has(first.period);
    return {
      state: paidEarly ? "pagado" : "programado",
      recurring: true,
      currentPeriod: first.period,
      pendingPeriods: [],
      next: paidEarly ? periodAt(1) : first,
    };
  }

  const currentIndex = Math.floor(elapsed / every);
  const pendingPeriods: ServicePeriod[] = [];
  for (let i = 0; i <= currentIndex; i++) {
    const candidate = periodAt(i);
    if (!settledPeriods.has(candidate.period)) pendingPeriods.push(candidate);
  }

  return {
    state:
      pendingPeriods.length === 0
        ? "pagado"
        : pendingPeriods.some((p) => p.overdue)
        ? "vencido"
        : "pendiente",
    recurring: true,
    currentPeriod: periodAt(currentIndex).period,
    pendingPeriods,
    next: periodAt(currentIndex + 1),
  };
}
