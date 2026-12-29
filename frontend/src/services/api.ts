// frontend/src/services/api.ts
import axios from 'axios';
import { storage } from './storage';
import {
  AutoTransactionDTO,
  BudgetAlert,
  Card,
  Category,
  CreateCardDTO,
  MonthComparison,
  MonthlySummary,
  Service,
  ServiceInput,
  ServiceMatch,
  Transaction,
  TransactionFilters,
  TransactionInput,
  TransactionPage,
  UpdateCardDTO,
  User,
} from '../types';

export const api = axios.create({
  baseURL: process.env.EXPO_PUBLIC_API_URL || 'https://api.moneyapp.com',
  timeout: 25000,
});

export const getApiErrorMessage = (error: any): string => {
  return (
    error?.response?.data?.details ||
    error?.response?.data?.error ||
    error?.message ||
    'Error de conexion'
  );
};

let onSessionExpired: (() => void) | null = null;

// AuthContext se registra aqui para volver al login cuando el servidor rechaza la sesion
export const setSessionExpiredHandler = (handler: (() => void) | null) => {
  onSessionExpired = handler;
};

// Con la zona del telefono el servidor sabe a que dia y mes pertenece cada movimiento
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
if (timeZone) api.defaults.headers.common['X-Timezone'] = timeZone;

export const TOKEN_KEY = 'userToken';
export const REFRESH_TOKEN_KEY = 'userRefreshToken';

export const saveSession = async (token: string, refreshToken?: string) => {
  await storage.setItem(TOKEN_KEY, token);
  if (refreshToken) await storage.setItem(REFRESH_TOKEN_KEY, refreshToken);
};

export const clearSession = async () => {
  await storage.deleteItem(TOKEN_KEY);
  await storage.deleteItem(REFRESH_TOKEN_KEY);
};

// Instancia sin interceptores: el refresh no debe dispararse a si mismo
const authClient = axios.create({ baseURL: api.defaults.baseURL, timeout: 25000 });

// Un solo refresh a la vez: si varias peticiones reciben 401 juntas, todas esperan el mismo.
// Dos refresh con el mismo token harian que el servidor lo tome como robado.
let refreshInFlight: Promise<string | null> | null = null;

// Devuelve el access token nuevo, null si la sesion murio; lanza si fue un fallo de red/servidor
const refreshSession = (): Promise<string | null> => {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const refreshToken = await storage.getItem(REFRESH_TOKEN_KEY);
      if (!refreshToken) return null;
      try {
        const res = await authClient.post('/user/refresh', { refreshToken });
        await saveSession(res.data.token, res.data.refreshToken);
        return res.data.token as string;
      } catch (error: any) {
        if (error?.response?.status === 401) return null;
        throw error;
      }
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
};

const bearer = (token: string) => `Bearer ${token}`;

api.interceptors.request.use(
  async (config) => {
    let token = null;
    try {
      token = await storage.getItem(TOKEN_KEY);
    } catch (error) {
      // Storage access error
    }

    if (token) {
      config.headers.Authorization = bearer(token);
    }

    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config;
    const sentAuth = config?.headers?.Authorization;
    // Sin token (login, registro) un 401 es un error normal, no una sesion vencida
    if (error.response?.status !== 401 || !sentAuth || config._retried) {
      return Promise.reject(error);
    }
    config._retried = true;

    try {
      const current = await storage.getItem(TOKEN_KEY);
      // Una respuesta tardia de una sesion anterior (o ya cerrada) no debe tocar la actual
      if (!current) return Promise.reject(error);

      // Otra peticion ya renovo el token mientras esta iba en camino: solo reintentar
      if (bearer(current) !== sentAuth) {
        config.headers.Authorization = bearer(current);
        return api(config);
      }

      const newToken = await refreshSession();
      if (newToken) {
        config.headers.Authorization = bearer(newToken);
        return api(config);
      }

      // Solo se cierra la sesion si sigue siendo la misma que fallo (no un login nuevo)
      if ((await storage.getItem(TOKEN_KEY)) === current) {
        await clearSession();
        onSessionExpired?.();
      }
    } catch (_) {
      // Fallo de red o del servidor al renovar: la sesion sigue, se devuelve el error original
    }
    return Promise.reject(error);
  }
);

// --- User API ---
export const userApi = {
  getProfile: async (): Promise<User> => {
    const res = await api.get('/user');
    return res.data.data;
  },

  updateProfile: async (data: {
    name?: string;
    password?: string;
    currentPassword?: string;
  }): Promise<User> => {
    const res = await api.put('/user', data);
    if (res.data.token) await saveSession(res.data.token, res.data.refreshToken);
    return res.data.data;
  },

  forgotPassword: async (email: string): Promise<void> => {
    await api.post('/user/forgot-password', { email });
  },

  resetPassword: async (data: {
    email: string;
    code: string;
    password: string;
  }): Promise<void> => {
    await api.post('/user/reset-password', data);
  },

  deleteAccount: async (password: string): Promise<void> => {
    await api.delete('/user', { data: { password, confirm: 'ELIMINAR' } });
  },
};

// --- Transactions API ---
export interface AutoResult {
  data: Transaction;
  budgetAlert: BudgetAlert | null;
}

export const transactionsApi = {
  getPage: async (params?: TransactionFilters): Promise<TransactionPage> => {
    const res = await api.get('/transactions', { params });
    return {
      data: res.data.data ?? [],
      nextCursor: res.data.nextCursor ?? null,
      totals: res.data.totals ?? null,
    };
  },

  // Todas las paginas. Falla si no llega lo que el servidor dijo que habia.
  getEverything: async (params: TransactionFilters): Promise<Transaction[]> => {
    const items: Transaction[] = [];
    let cursor: string | undefined;
    let expected = 0;
    do {
      const page = await transactionsApi.getPage({ ...params, limit: 200, cursor });
      if (page.totals) expected = page.totals.count;
      items.push(...page.data);
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    if (items.length < expected) {
      throw new Error('No se pudieron descargar todos los movimientos. Intenta de nuevo.');
    }
    return items;
  },

  getById: async (id: string): Promise<Transaction> => {
    const res = await api.get(`/transactions/${id}`);
    return res.data.data;
  },

  getSummary: async (month?: string): Promise<MonthlySummary> => {
    const res = await api.get('/transactions/summary', { params: { month } });
    return res.data.data;
  },

  compare: async (month: string, other: string): Promise<MonthComparison> => {
    const res = await api.get('/transactions/compare', { params: { month, with: other } });
    return res.data.data;
  },

  create: async (data: TransactionInput): Promise<AutoResult> => {
    const res = await api.post('/transactions', data);
    return { data: res.data.data, budgetAlert: res.data.budgetAlert ?? null };
  },

  createAuto: async (data: AutoTransactionDTO): Promise<AutoResult> => {
    const res = await api.post('/transactions/auto', data);
    return { data: res.data.data, budgetAlert: res.data.budgetAlert ?? null };
  },

  // similarCount: otros movimientos del mismo comercio con otra categoria
  update: async (
    id: string,
    data: TransactionInput
  ): Promise<AutoResult & { similarCount: number }> => {
    const res = await api.put(`/transactions/${id}`, data);
    return {
      data: res.data.data,
      budgetAlert: res.data.budgetAlert ?? null,
      similarCount: res.data.similarCount ?? 0,
    };
  },

  applyCategory: async (id: string): Promise<number> => {
    const res = await api.post(`/transactions/${id}/apply-category`);
    return res.data.updated;
  },

  // Devuelve el id del movimiento que se conserva
  resolveDuplicate: async (id: string, same: boolean): Promise<string> => {
    const res = await api.post(`/transactions/${id}/duplicate`, { same });
    return res.data.id;
  },

  cleanup: async (
    items: { id: string; note: string; merchant: string | null; type?: 'pago_tarjeta' }[]
  ): Promise<number> => {
    const res = await api.post('/transactions/cleanup', { items });
    return res.data.updated;
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/transactions/${id}`);
  },
};

// --- Cards API ---
export const cardsApi = {
  getAll: async (): Promise<Card[]> => {
    const res = await api.get('/card');
    return res.data.data || [];
  },

  getById: async (id: string): Promise<Card> => {
    const res = await api.get(`/card/${id}`);
    return res.data.data;
  },

  getByLast4: async (last4: string): Promise<Card> => {
    const res = await api.get('/card/by_l4', { params: { last4 } });
    return res.data.data;
  },

  create: async (data: CreateCardDTO): Promise<Card> => {
    const res = await api.post('/card', data);
    return res.data.data;
  },

  update: async (
    id: string,
    data: UpdateCardDTO
  ): Promise<Card> => {
    const res = await api.put(`/card/${id}`, data);
    return res.data.data;
  },

  // Corrige el ultimo corte con la cifra del estado de cuenta
  correctStatement: async (id: string, amount: number): Promise<Card> => {
    const res = await api.put(`/card/${id}/statement`, { amount });
    return res.data.data;
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/card/${id}`);
  },
};

// --- Categories API ---
export const categoriesApi = {
  getAll: async (type?: string): Promise<Category[]> => {
    const res = await api.get('/category', { params: { type } });
    return res.data.data || [];
  },

  create: async (data: {
    name: string;
    color: string;
    icon?: string;
    type?: string;
    budget?: number | null;
  }): Promise<Category> => {
    const res = await api.post('/category', data);
    return res.data.data;
  },

  update: async (
    id: string,
    data: {
      name?: string;
      color?: string;
      icon?: string;
      type?: string;
      budget?: number | null;
    }
  ): Promise<Category> => {
    const res = await api.put(`/category/${id}`, data);
    return res.data.data;
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/category/${id}`);
  },
};

// --- Services to Pay API ---
export const servicesApi = {
  getAll: async (state?: string): Promise<Service[]> => {
    const res = await api.get('/services', { params: { state } });
    return res.data.data || [];
  },

  getById: async (id: string): Promise<Service> => {
    const res = await api.get(`/services/${id}`);
    return res.data.data;
  },

  create: async (data: ServiceInput): Promise<Service> => {
    const res = await api.post('/services', data);
    return res.data.data;
  },

  // Con transactionId el pago se enlaza a un gasto que ya existe
  pay: async (
    id: string,
    data: { period?: string; amount?: number; transactionId?: string }
  ): Promise<{ service: Service; budgetAlert: BudgetAlert | null }> => {
    const res = await api.put(`/services/${id}/pay`, data);
    return { service: res.data.data, budgetAlert: res.data.budgetAlert ?? null };
  },

  undoPay: async (id: string, period: string): Promise<Service> => {
    const res = await api.delete(`/services/${id}/pay`, { params: { period } });
    return res.data.data;
  },

  skip: async (id: string, period: string): Promise<Service> => {
    const res = await api.post(`/services/${id}/skip`, { period });
    return res.data.data;
  },

  getMatches: async (id: string, amount: number): Promise<ServiceMatch[]> => {
    const res = await api.get(`/services/${id}/matches`, { params: { amount } });
    return res.data.data || [];
  },

  update: async (id: string, data: ServiceInput): Promise<Service> => {
    const res = await api.put(`/services/${id}`, data);
    return res.data.data;
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/services/${id}`);
  },
};

export default api;
