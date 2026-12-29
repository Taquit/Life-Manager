// frontend/src/services/api.ts
import axios from 'axios';
import { storage } from './storage';
import {
  User,
  Category,
  Card,
  CardDTO,
  CreateCardDTO,
  UpdateCardDTO,
  Service,
  Transaction,
  MonthlySummary,
  GooglePayTransactionDTO,
  AutoTransactionDTO,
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
    email?: string;
    password?: string;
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

  deleteAccount: async (): Promise<void> => {
    await api.delete('/user');
  },
};

// --- Transactions API ---
export const transactionsApi = {
  getAll: async (params?: {
    type?: string;
    categoryId?: string;
    cardId?: string;
    startDate?: string;
    endDate?: string;
    limit?: number;
    offset?: number;
  }): Promise<Transaction[]> => {
    const res = await api.get('/transactions', { params });
    return res.data.data || [];
  },

  getById: async (id: string): Promise<Transaction> => {
    const res = await api.get(`/transactions/${id}`);
    return res.data.data;
  },

  getSummary: async (month?: string): Promise<MonthlySummary> => {
    const res = await api.get('/transactions/summary', { params: { month } });
    return res.data.data;
  },

  create: async (data: {
    amount: number;
    type?: string;
    categoryId?: string | null;
    cardId?: string | null;
    note?: string | null;
    origin?: string;
    date?: string;
  }): Promise<Transaction> => {
    const res = await api.post('/transactions', data);
    return res.data.data;
  },

  createAuto: async (data: AutoTransactionDTO): Promise<Transaction> => {
    const res = await api.post('/transactions/auto', data);
    return res.data.data;
  },

  createGooglePay: async (data: GooglePayTransactionDTO): Promise<Transaction> => {
    const res = await api.post('/transactions/google-pay', data);
    return res.data.data;
  },

  update: async (
    id: string,
    data: {
      amount?: number;
      type?: string;
      categoryId?: string | null;
      cardId?: string | null;
      note?: string | null;
      origin?: string;
      date?: string;
    }
  ): Promise<Transaction> => {
    const res = await api.put(`/transactions/${id}`, data);
    return res.data.data;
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

  create: async (data: {
    name: string;
    amount: number;
    categoryId?: string | null;
    dueDate?: string | null;
    state?: string;
    payDay?: number | null;
  }): Promise<Service> => {
    const res = await api.post('/services', data);
    return res.data.data;
  },

  markAsPaid: async (id: string, state?: string): Promise<Service> => {
    const res = await api.put(`/services/${id}/pay`, state ? { state } : undefined);
    return res.data.data;
  },

  update: async (
    id: string,
    data: {
      name?: string;
      amount?: number;
      categoryId?: string | null;
      dueDate?: string | null;
      state?: string;
      payDay?: number | null;
    }
  ): Promise<Service> => {
    const res = await api.put(`/services/${id}`, data);
    return res.data.data;
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/services/${id}`);
  },
};

export default api;