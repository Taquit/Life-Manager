import React, { createContext, useContext, useState, useEffect } from 'react';
import { storage } from '@/services/storage';
import { cancelReminders } from '@/services/reminders';
import api, {
  setSessionExpiredHandler,
  saveSession,
  clearSession,
  TOKEN_KEY,
  REFRESH_TOKEN_KEY,
} from '@/services/api';

// 1. Definimos que informacion va a tener nuestro contexto de autenticacion
type AuthContextType = {
  token: string | null;
  isLoading: boolean;
  login: (newToken: string, refreshToken?: string) => Promise<void>;
  logout: () => Promise<void>;
};

// 2. Creamos el contexto
const AuthContext = createContext<AuthContextType | undefined>(undefined);

// 3. Creamos el Provider
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const loadToken = async () => {
      try {
        const storedToken = await storage.getItem(TOKEN_KEY);
        if (storedToken) {
          setToken(storedToken);
        }
      } catch (error) {
        console.error('Error al cargar el token:', error);
      } finally {
        setIsLoading(false);
      }
    };

    loadToken();
  }, []);

  useEffect(() => {
    setSessionExpiredHandler(() => setToken(null));
    return () => setSessionExpiredHandler(null);
  }, []);

  // Sin sesion no deben quedar recordatorios de esa cuenta en el telefono
  useEffect(() => {
    if (!isLoading && !token) cancelReminders();
  }, [token, isLoading]);

  const login = async (newToken: string, refreshToken?: string) => {
    try {
      await saveSession(newToken, refreshToken);
      setToken(newToken);
    } catch (error) {
      console.error('Error al guardar el token:', error);
    }
  };

  const logout = async () => {
    try {
      // Revocar en el servidor es lo ideal, pero sin red igual se cierra la sesion local
      const refreshToken = await storage.getItem(REFRESH_TOKEN_KEY);
      if (refreshToken) {
        api.post('/user/logout', { refreshToken }).catch(() => {});
      }
      await clearSession();
      setToken(null);
    } catch (error) {
      console.error('Error al borrar el token:', error);
    }
  };

  // Transmitimos estas 4 cosas a todos los {children} (las pantallas)
  return (
    <AuthContext.Provider value={{ token, isLoading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

// 4. Hook personalizado (El "receptor" que usarás en tus pantallas)
export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth debe ser usado dentro de un AuthProvider');
  }
  return context;
}
