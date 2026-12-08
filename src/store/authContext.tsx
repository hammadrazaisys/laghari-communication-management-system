import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { AuthResponse, AuthSession, LoginCredentials, User } from '../types/auth';
import { authService } from '../services/auth/authService';

interface AuthContextValue {
  session: AuthSession | null;
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  login: (credentials: LoginCredentials) => Promise<AuthResponse>;
  logout: () => void;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<AuthSession | null>(() => authService.getStoredSession());
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Restore session on app mount
  useEffect(() => {
    let mounted = true;
    const restore = async () => {
      try {
        const restored = await authService.restoreSession();
        if (mounted && restored) {
          setSession(restored);
        }
      } catch (err) {
        console.error('Session restore failed:', err);
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    };

    restore();

    return () => {
      mounted = false;
    };
  }, []);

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

  const logout = useCallback(() => {
    authService.logout();
    setSession(null);
    setError(null);
    if (typeof window !== 'undefined') {
      window.location.hash = '#/login';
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
    login,
    logout,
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
