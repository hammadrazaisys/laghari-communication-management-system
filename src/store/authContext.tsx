import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { AuthResponse, AuthSession, LoginCredentials, User } from '../types/auth';
import { authService } from '../services/auth/authService';
import { ApiError, registerUnauthorizedHandler } from '../services/api/apiClient';

interface AuthContextValue {
  session: AuthSession | null;
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  connectionError: string | null;
  login: (credentials: LoginCredentials) => Promise<AuthResponse>;
  logout: () => Promise<void>;
  retrySessionRestore: () => Promise<void>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  const performRestore = useCallback(async () => {
    setIsLoading(true);
    setConnectionError(null);
    try {
      const restored = await authService.restoreSession();
      setSession(restored);
    } catch (err: any) {
      setSession(null);
      if (err instanceof ApiError && (err.code === 'NETWORK_ERROR' || err.code === 'TIMEOUT')) {
        setConnectionError(err.message);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Restore session on app mount & register 401 unauthorized handler
  useEffect(() => {
    registerUnauthorizedHandler(() => {
      authService.clearLocalSession();
      setSession(null);
      setError('Your session has expired. Please sign in again.');
      if (typeof window !== 'undefined') {
        window.location.hash = '#/login';
      }
    });
    performRestore();
  }, [performRestore]);

  const login = useCallback(async (credentials: LoginCredentials): Promise<AuthResponse> => {
    setError(null);
    try {
      const response = await authService.login(credentials);
      if (response.success && response.data) {
        setSession(response.data);
      } else if (response.error) {
        setError(response.error);
      }
      return response;
    } catch {
      const fallbackError = 'An unexpected network error occurred. Please try again.';
      setError(fallbackError);
      return {
        success: false,
        error: fallbackError,
      };
    }
  }, []);

  const logout = useCallback(async () => {
    await authService.logout();
    try {
      sessionStorage.removeItem('lc_auth_return_to');
    } catch {
      // Ignore storage errors
    }
    setSession(null);
    setError(null);
    setConnectionError(null);
    if (typeof window !== 'undefined') {
      window.location.replace('#/login');
    }
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const value: AuthContextValue = {
    session,
    user: session ? session.user : null,
    isAuthenticated: !!session,
    isLoading,
    error,
    connectionError,
    login,
    logout,
    retrySessionRestore: performRestore,
    clearError,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
