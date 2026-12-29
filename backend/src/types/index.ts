import type { CardStatement } from "../lib/cardStatements";

// --- User Types ---
export interface UserRecord {
  id: string;
  name: string;
  email: string;
  password?: string;
  metodo_auth?: string;
  fecha_registro?: Date;
}

export interface UserDTO {
  id: string;
  name: string;
  email: string;
}

export interface RegisterUserDTO {
  name: string;
  email: string;
  password: string;
}

export interface LoginDTO {
  email: string;
  password: string;
}

export interface UpdateUserDTO {
  name?: string;
  email?: string;
  password?: string;
  currentPassword?: string;
}

export interface ForgotPasswordDTO {
  email: string;
}

export interface ResetPasswordDTO {
  email: string;
  code: string;
  password: string;
}

// --- Category Types ---
export interface CategoryRecord {
  id: string | number;
  user_id: string;
  name: string;
  type: string;
  color: string;
  icon: string;
  budget?: number | string | null;
}

export interface CategoryDTO {
  id: string;
  userId: string | null;
  name: string;
  type: string;
  color: string;
  icon: string;
  budget?: number | null;
  count?: number;
}

export interface CreateCategoryDTO {
  name: string;
  type?: string;
  color: string;
  icon?: string;
  budget?: number | null;
}

export interface UpdateCategoryDTO {
  name?: string;
  type?: string;
  color?: string;
  icon?: string;
  budget?: number | null;
}

// --- Card Types ---
export interface CardDTO {
  id: string;
  userId: string;
  alias?: string | null;
  banco: string;
  type: string;
  last4: string;
  color: string;
  linkedGoogle: boolean;
  cutDay: number | null;
  payDay: number | null;
  // Creada por la app a partir de una notificacion: falta confirmar si es de credito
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
  last_4?: string;
  bankname?: string;
  color?: string;
  linkedGoogle?: boolean;
  linked_google?: boolean;
  cutDay?: number | null;
  cut_day?: number | null;
  payDay?: number | null;
  pay_day?: number | null;
  creditLimit?: number | null;
  openingBalance?: number | null;
}

export interface UpdateCardDTO {
  alias?: string | null;
  banco?: string;
  bankname?: string;
  type?: string;
  last4?: string;
  last_4?: string;
  color?: string;
  linkedGoogle?: boolean;
  linked_google?: boolean;
  cutDay?: number | null;
  cut_day?: number | null;
  payDay?: number | null;
  pay_day?: number | null;
  creditLimit?: number | null;
  openingBalance?: number | null;
}

// --- Service Types ---
export interface ServiceDTO {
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
  state: "pendiente" | "pagado" | "vencido" | "programado";
  recurring: boolean;
  currentPeriod: string;
  pendingPeriods: { period: string; dueDate: string | null; overdue: boolean }[];
  next: { period: string; dueDate: string | null; overdue: boolean } | null;
  currentPayment: {
    period: string;
    status: "pagado" | "omitido";
    amount: number | null;
    transactionId: string | null;
  } | null;
}

// --- Transaction Types ---
export interface TransactionDTO {
  id: string;
  userId: string;
  categoryId: string | null;
  cardId: string | null;
  type: string;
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

export interface CreateTransactionDTO {
  amount: number;
  type?: string;
  categoryId?: string | number | null;
  category_id?: string | number | null;
  cardId?: string | number | null;
  card_id?: string | number | null;
  note?: string | null;
  title?: string;
  date?: string;
  installments?: number;
  sourceCardId?: string | number | null;
}

export interface UpdateTransactionDTO {
  amount?: number;
  type?: string;
  categoryId?: string | number | null;
  category_id?: string | number | null;
  cardId?: string | number | null;
  card_id?: string | number | null;
  note?: string | null;
  title?: string;
  date?: string;
  installments?: number;
  sourceCardId?: string | number | null;
}

export interface AutoTransactionDTO {
  amount: number;
  type?: 'gasto' | 'ingreso' | 'pago_tarjeta';
  cardLast4?: string | null;
  bankName?: string | null;
  merchant?: string | null;
  note?: string | null;
  date?: string | null;
  origin?: string | null;
  originalText?: string | null;
  isTransfer?: boolean;
  isRefund?: boolean;
}

// --- Summary Types ---
export interface CategoryBreakdownDTO {
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  categoryIcon: string;
  budget?: number | null;
  totalAmount: number;
  percentage: number;
}

export interface MonthlySummaryDTO {
  month: string;
  totalIncome: number;
  totalExpense: number;
  netBalance: number;
  categoryBreakdown: CategoryBreakdownDTO[];
}

// --- Response Envelopes ---
export interface ApiResponse<T = any> {
  message?: string;
  data?: T;
  error?: string;
  details?: any;
}

// --- Hono App Environment ---
export type AppEnv = {
  Variables: {
    userId: string;
  };
};
