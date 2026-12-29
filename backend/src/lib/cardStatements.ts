import { addMonths, dayInMonth, monthOf } from "./dates";

// Los importes se calculan en centavos para que las mensualidades sumen exactamente el total.

export interface CardMovement {
  id: string;
  type: "gasto" | "ingreso" | "pago_tarjeta";
  amount: number;
  date: string; // YYYY-MM-DD en la zona del usuario
  concept: string | null;
  installments: number;
  // Posterior al momento en que se escribio la deuda inicial
  afterOpening: boolean;
}

export interface CardTerms {
  cutDay: number;
  payDay: number;
  creditLimit: number | null;
  opening: { amount: number; date: string } | null;
  // Ultima correccion con la cifra del estado de cuenta
  correction: { cutDate: string; amount: number } | null;
}

export interface CardStatement {
  lastCutDate: string;
  payDate: string;
  // Lo que falta pagar del ultimo corte y de los anteriores
  due: number;
  overdue: boolean;
  nextCutDate: string;
  nextPayDate: string;
  // Lo que se lleva acumulado para el siguiente corte
  accruing: number;
  creditBalance: number;
  totalDebt: number;
  available: number | null;
  corrected: boolean;
  installmentPlans: {
    transactionId: string;
    concept: string | null;
    total: number;
    installments: number;
    remainingInstallments: number;
    remainingAmount: number;
  }[];
}

const toCents = (amount: number): number => Math.round(amount * 100);
const fromCents = (cents: number): number => cents / 100;

// Corte en el que entra una compra: el propio dia de corte cuenta
export function cutDateFor(date: string, cutDay: number): string {
  const month = monthOf(date);
  const cut = dayInMonth(month, cutDay);
  return date <= cut ? cut : dayInMonth(addMonths(month, 1), cutDay);
}

export function payDateFor(cutDate: string, payDay: number): string {
  const sameMonth = dayInMonth(monthOf(cutDate), payDay);
  return sameMonth > cutDate ? sameMonth : dayInMonth(addMonths(monthOf(cutDate), 1), payDay);
}

export function lastClosedCut(today: string, cutDay: number): string {
  // El corte de hoy sigue abierto hasta que termine el dia
  return dayInMonth(addMonths(monthOf(cutDateFor(today, cutDay)), -1), cutDay);
}

export function splitInstallments(totalCents: number, count: number): number[] {
  const base = Math.floor(totalCents / count);
  const parts = new Array(count).fill(base);
  parts[count - 1] = totalCents - base * (count - 1);
  return parts;
}

// Devuelve null si aun no hay un punto de partida: sin el, la deuda seria inventada.
export function buildStatement(
  terms: CardTerms,
  movements: CardMovement[],
  today: string
): CardStatement | null {
  const { cutDay, payDay, opening, correction } = terms;
  if (!opening && !correction) return null;

  const lastCut = lastClosedCut(today, cutDay);
  const nextCut = cutDateFor(today, cutDay);
  const byCut = new Map<string, number>();
  const charge = (cut: string, cents: number) => byCut.set(cut, (byCut.get(cut) ?? 0) + cents);

  // La cifra del estado de cuenta ya incluye todo lo anterior a ese corte, asi que sustituye a
  // la deuda inicial y a los movimientos previos.
  if (correction) {
    charge(correction.cutDate, toCents(correction.amount));
  } else {
    charge(lastClosedCut(opening!.date, cutDay), toCents(opening!.amount));
  }

  let paid = 0;
  const installmentPlans: CardStatement["installmentPlans"] = [];

  for (const movement of movements) {
    const cents = toCents(movement.amount);

    if (movement.type === "pago_tarjeta") {
      if (correction ? movement.date > correction.cutDate : movement.afterOpening) paid += cents;
      continue;
    }

    if (!correction && !movement.afterOpening) continue;
    const firstCut = cutDateFor(movement.date, cutDay);

    if (movement.type === "ingreso") {
      if (!correction || firstCut > correction.cutDate) charge(firstCut, -cents);
      continue;
    }

    const parts = splitInstallments(cents, Math.max(1, movement.installments));
    let remainingInstallments = 0;
    let remainingAmount = 0;
    parts.forEach((part, i) => {
      const cut = dayInMonth(addMonths(monthOf(firstCut), i), cutDay);
      if (correction && cut <= correction.cutDate) return;
      charge(cut, part);
      if (cut > lastCut) {
        remainingInstallments += 1;
        remainingAmount += part;
      }
    });
    if (parts.length > 1 && remainingInstallments > 0) {
      installmentPlans.push({
        transactionId: movement.id,
        concept: movement.concept,
        total: fromCents(cents),
        installments: parts.length,
        remainingInstallments,
        remainingAmount: fromCents(remainingAmount),
      });
    }
  }

  // Un corte negativo (mas devoluciones que compras) es saldo a favor para los demas
  let credit = paid;
  for (const [cut, cents] of byCut) {
    if (cents < 0) {
      credit -= cents;
      byCut.set(cut, 0);
    }
  }

  // Los pagos cubren primero el corte mas antiguo; no adelantan mensualidades futuras
  let due = 0;
  let accruing = 0;
  let future = 0;
  let overdue = false;
  for (const cut of [...byCut.keys()].sort()) {
    const cents = byCut.get(cut)!;
    if (cut > nextCut) {
      future += cents;
      continue;
    }
    const applied = Math.min(credit, cents);
    credit -= applied;
    const remaining = cents - applied;
    if (cut <= lastCut) {
      due += remaining;
      if (remaining > 0 && payDateFor(cut, payDay) < today) overdue = true;
    } else {
      accruing += remaining;
    }
  }

  const totalDebt = due + accruing + future - credit;
  return {
    lastCutDate: lastCut,
    payDate: payDateFor(lastCut, payDay),
    due: fromCents(due),
    overdue,
    nextCutDate: nextCut,
    nextPayDate: payDateFor(nextCut, payDay),
    accruing: fromCents(accruing),
    creditBalance: fromCents(credit),
    totalDebt: fromCents(totalDebt),
    available:
      terms.creditLimit === null ? null : fromCents(toCents(terms.creditLimit) - totalDebt),
    corrected: correction?.cutDate === lastCut,
    installmentPlans,
  };
}
