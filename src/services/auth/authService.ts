import { AuthResponse, AuthSession, LoginCredentials, Permission, UserRole } from '../../types/auth';
import { STORAGE_KEYS } from '../../constants/config';
import { ApiError, apiRequest } from '../api/apiClient';

interface BackendUserPayload {
  id?: string;
  userId?: string;
  username: string;
  fullName: string;
  role: UserRole;
  assignedBranchId?: string | null;
  permissions?: string[];
  status?: 'ACTIVE' | 'INACTIVE';
}

function buildAuthSession(token: string, u: BackendUserPayload): AuthSession {
  const userId = u.id || u.userId || '';
  const assignedBranch = u.assignedBranchId ?? null;
  return {
    token,
    user: {
      id: userId,
      fullName: u.fullName,
      username: u.username,
      role: u.role,
      status: u.status || 'ACTIVE',
    },
    permissions: (u.permissions || []) as Permission[],
    assignedBranch,
    allowedBranches:
      u.role === 'SUPER_ADMIN'
        ? 'all'
        : assignedBranch
        ? [assignedBranch]
        : [],
    defaultPortal: u.role === 'SALES' ? 'SALES' : 'MANAGEMENT',
    loginTime: new Date().toISOString(),
  };
}

export class AuthService {
  async login(credentials: LoginCredentials): Promise<AuthResponse> {
    try {
      const data = await apiRequest<{ success: boolean; token: string; user: BackendUserPayload }>(
        '/auth/login',
        {
          method: 'POST',
          body: {
            username: credentials.username.trim(),
            password: credentials.password,
          },
          token: null,
          skipAuthRedirect: true,
        }
      );

      if (!data?.token || !data?.user) {
        return { success: false, error: 'Invalid authentication response from server.' };
      }

      const session = buildAuthSession(data.token, data.user);
      this.persistSession(session, credentials.rememberMe ?? true);
      return { success: true, data: session };
    } catch (err: any) {
      if (err instanceof ApiError) {
        return { success: false, error: err.message };
      }
      return { success: false, error: 'Unable to sign in. Please try again.' };
    }
  }

  persistSession(session: AuthSession, rememberMe: boolean = true) {
    try {
      const sessionStr = JSON.stringify(session);
      if (rememberMe) {
        localStorage.setItem(STORAGE_KEYS.AUTH_SESSION, sessionStr);
        localStorage.setItem(STORAGE_KEYS.REMEMBER_ME, 'true');
        sessionStorage.removeItem(STORAGE_KEYS.AUTH_SESSION);
      } else {
        sessionStorage.setItem(STORAGE_KEYS.AUTH_SESSION, sessionStr);
        localStorage.removeItem(STORAGE_KEYS.AUTH_SESSION);
        localStorage.setItem(STORAGE_KEYS.REMEMBER_ME, 'false');
      }
    } catch {
      // Storage unavailable
    }
  }

  getStoredSession(): AuthSession | null {
    try {
      const sessionRaw = sessionStorage.getItem(STORAGE_KEYS.AUTH_SESSION);
      if (sessionRaw) {
        return JSON.parse(sessionRaw) as AuthSession;
      }

      const rememberMeFlag = localStorage.getItem(STORAGE_KEYS.REMEMBER_ME);
      if (rememberMeFlag === 'false') {
        return null;
      }

      const localRaw = localStorage.getItem(STORAGE_KEYS.AUTH_SESSION);
      if (!localRaw) return null;
      return JSON.parse(localRaw) as AuthSession;
    } catch {
      return null;
    }
  }

  async restoreSession(): Promise<AuthSession | null> {
    const stored = this.getStoredSession();
    if (!stored || !stored.token || !stored.user?.id) return null;

    try {
      const res = await apiRequest<{ success: boolean; user: BackendUserPayload }>('/auth/me', {
        method: 'GET',
        token: stored.token,
        skipAuthRedirect: true,
      });

      if (!res?.user) {
        this.clearLocalSession();
        return null;
      }

      const refreshed = buildAuthSession(stored.token, res.user);
      const rememberMe = localStorage.getItem(STORAGE_KEYS.REMEMBER_ME) !== 'false';
      this.persistSession(refreshed, rememberMe);
      return refreshed;
    } catch (err: any) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        this.clearLocalSession();
        return null;
      }
      // Network/timeout: rethrow so AuthProvider can surface connection error instead of faking a user
      throw err;
    }
  }

  clearLocalSession(): void {
    try {
      localStorage.removeItem(STORAGE_KEYS.AUTH_SESSION);
      localStorage.removeItem(STORAGE_KEYS.ACTIVE_BRANCH);
      localStorage.removeItem(STORAGE_KEYS.REMEMBER_ME);
      sessionStorage.removeItem(STORAGE_KEYS.AUTH_SESSION);
    } catch {
      // Ignore
    }
  }

  async logout(): Promise<void> {
    const stored = this.getStoredSession();
    if (stored?.token) {
      try {
        await apiRequest('/auth/logout', {
          method: 'POST',
          token: stored.token,
          skipAuthRedirect: true,
        });
      } catch {
        // Still clear local session even if backend session already expired or network failed
      }
    }
    this.clearLocalSession();
    if (typeof window !== 'undefined') {
      window.location.hash = '#/login';
    }
  }
}

export const authService = new AuthService();
