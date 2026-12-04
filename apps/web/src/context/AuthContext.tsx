import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { type UserProfile, type SessionResponse } from '@dbl-scada/contracts';
import { SCADA_UNAUTHORIZED_EVENT } from '../lib/apiFetch.js';

interface AuthContextType {
  isAuthenticated: boolean;
  user: UserProfile | null;
  isLoading: boolean;
  csrfToken: string | null;
  login: (username: string, password: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  checkSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  isAuthenticated: false,
  user: null,
  isLoading: true,
  csrfToken: null,
  login: async () => ({ success: false }),
  logout: async () => {},
  checkSession: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [csrfToken, setCsrfToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const csrfTokenRef = useRef<string | null>(null);
  const sessionCheckInFlightRef = useRef<Promise<void> | null>(null);

  const updateCsrfToken = useCallback((token: string | null) => {
    csrfTokenRef.current = token;
    setCsrfToken(token);
  }, []);

  const checkSession = useCallback(async () => {
    if (sessionCheckInFlightRef.current) {
      return sessionCheckInFlightRef.current;
    }

    const run = (async () => {
      try {
        const res = await fetch('/api/v1/auth/session', {
          credentials: 'include',
          headers: { Accept: 'application/json' },
        });
        if (res.ok) {
          const data: SessionResponse = await res.json();
          if (data.authenticated && data.user) {
            setIsAuthenticated(true);
            setUser(data.user);
            updateCsrfToken(data.csrfToken || null);
            return;
          }
        }
        setIsAuthenticated(false);
        setUser(null);
        updateCsrfToken(null);
      } catch {
        setIsAuthenticated(false);
        setUser(null);
        updateCsrfToken(null);
      } finally {
        setIsLoading(false);
        sessionCheckInFlightRef.current = null;
      }
    })();

    sessionCheckInFlightRef.current = run;
    return run;
  }, [updateCsrfToken]);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  useEffect(() => {
    const handleUnauthorized = () => {
      void checkSession();
    };
    window.addEventListener(SCADA_UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => {
      window.removeEventListener(SCADA_UNAUTHORIZED_EVENT, handleUnauthorized);
    };
  }, [checkSession]);

  const login = useCallback(
    async (username: string, password: string): Promise<{ success: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/v1/auth/login', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ username, password }),
        });

        const data = await res.json();
        if (!res.ok || !data.authenticated || !data.user) {
          return { success: false, error: data.message || 'Invalid username or password' };
        }

        setIsAuthenticated(true);
        setUser(data.user);
        updateCsrfToken(data.csrfToken || null);
        return { success: true };
      } catch {
        return { success: false, error: 'Connection error while contacting SCADA server' };
      }
    },
    [updateCsrfToken]
  );

  const logout = useCallback(async () => {
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      const token = csrfTokenRef.current;
      if (token) {
        headers['x-csrf-token'] = token;
      }
      await fetch('/api/v1/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers,
      });
    } finally {
      setIsAuthenticated(false);
      setUser(null);
      updateCsrfToken(null);
    }
  }, [updateCsrfToken]);

  return (
    <AuthContext.Provider
      value={{ isAuthenticated, user, isLoading, csrfToken, login, logout, checkSession }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
