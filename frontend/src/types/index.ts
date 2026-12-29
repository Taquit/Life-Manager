export interface User {
  id: string;
  name: string;
  email: string;
}

export interface Category {
  id: string;
  userId: string | null;
  name: string;
  type: string;
  color: string;
  icon: string;
  count?: number;
  budget?: number | null;
}

export interface CardStatement {
  lastCutDate: string;
  payDate: string;
  // Lo que falta pagar del ultimo corte y de los anteriores
  due: number;
  overdue: boolean;
  nextCutDate: string;
  nextPayDate: string;
  // Lo acumulado para el siguiente corte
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

export interface Card {
  id: string;
  userId: string;
  banco: string;
  alias?: string | null;
  type: 'debito' | 'credito' | string;
  last4: string;
  color: string;
  linkedGoogle: boolean;
  cutDay: number | null;
  payDay: number | null;
  // Creada por la app a partir de un aviso: falta confirmar si es de credito
  needsReview: boolean;
  creditLimit: number | null;
  openingBalance: number | null;
  openingDate: string | null;
  statement: CardStatement | null;
}

export interface CreateCardDTO {
  alias?: string | null;
  banco: string;
  type?: string;
  last4?: string;
  color?: string;
  linkedGoogle?: boolean;
  cutDay?: number | null;
  payDay?: number | null;
  creditLimit?: number | null;
  openingBalance?: number | null;
}

export type UpdateCardDTO = Partial<CreateCardDTO>;

export interface ServicePeriod {
  period: string; // AAAA-MM
  dueDate: string | null;
  overdue: boolean;
}

export interface Service {
  id: string;
  userId: string;
  categoryId: string | null;
  name: string;
  amount: number;
  dueDate: string | null;
  payDay: number | null;
  frequencyMonths: number;
  startPeriod: string;
  categoryName?: string | null;
  // programado: su primer periodo todavia no empieza
  state: 'pendiente' | 'pagado' | 'vencido' | 'programado';
  recurring: boolean;
  currentPeriod: string;
  pendingPeriods: ServicePeriod[];
  next: ServicePeriod | null;
  currentPayment: {
    period: string;
    status: 'pagado' | 'omitido';
    amount: number | null;
    transactionId: string | null;
  } | null;
}

export interface ServiceInput {
  name?: string;
  amount?: number;
  categoryId?: string | null;
  dueDate?: string | null;
  payDay?: number | null;
  frequencyMonths?: number;
  startPeriod?: string;
}

export interface ServiceMatch {
  id: string;
  amount: number;
  date: string;
  note: string | null;
}

export type TransactionType = 'gasto' | 'ingreso' | 'pago_tarjeta';

export interface Transaction {
  id: string;
  userId: string;
  categoryId: string | null;
  cardId: string | null;
  type: TransactionType;
  amount: number;
  date: string;
  note: string | null;
  origin: string;
  isAuto: boolean;
  merchant: string | null;
  originalText: string | null;
  installments: number;
  // Solo en 'pago_tarjeta': cuenta desde la que se pago (cardId es la tarjeta pagada)
  sourceCardId: string | null;
  possibleDuplicateOf: string | null;
  categoryName?: string | null;
  categoryColor?: string | null;
  categoryIcon?: string | null;
  cardBanco?: string | null;
  cardLast4?: string | null;
}

export interface TransactionInput {
  amount?: number;
  type?: TransactionType;
  categoryId?: string | null;
  cardId?: string | null;
  sourceCardId?: string | null;
  installments?: number;
  note?: string | null;
  date?: string;
}

export interface TransactionFilters {
  type?: string;
  categoryId?: string; // 'none': sin categoria
  cardId?: string;
  month?: string; // AAAA-MM
  from?: string; // AAAA-MM-DD
  to?: string;
  q?: string;
  legacyAuto?: 1;
  limit?: number;
  cursor?: string;
}

export interface TransactionPage {
  data: Transaction[];
  nextCursor: string | null;
  // Del filtro completo. Solo en la primera pagina.
  totals: { count: number; income: number; expense: number } | null;
}

export interface BudgetAlert {
  categoryId: string;
  categoryName: string;
  threshold: number;
  total: number;
  budget: number;
}

export interface CategoryBreakdown {
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  categoryIcon: string;
  totalAmount: number;
  percentage: number;
  budget?: number | null;
}

export interface MonthlySummary {
  month: string;
  totalIncome: number;
  totalExpense: number;
  netBalance: number;
  categoryBreakdown: CategoryBreakdown[];
}

export interface Change {
  current: number;
  previous: number;
  difference: number;
  // null: antes no habia nada con que comparar
  percentage: number | null;
}

export interface MonthComparison {
  month: string;
  with: string;
  // Dia hasta el que se comparan ambos meses, si uno de ellos sigue en curso
  throughDay: number | null;
  income: Change;
  expense: Change;
  balance: Omit<Change, 'percentage'>;
  categories: (Change & { categoryId: string; categoryName: string; categoryColor: string })[];
}

export interface AutoTransactionDTO {
  amount: number;
  type?: TransactionType;
  cardLast4?: string | null;
  bankName?: string | null;
  merchant?: string | null;
  note?: string | null;
  originalText?: string | null;
  date?: string | null;
  origin?: string | null;
  isTransfer?: boolean;
  isRefund?: boolean;
}
