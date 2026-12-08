import { AuthResponse, AuthSession, LoginCredentials } from '../../types/auth';
import { mockAuthRepository } from './mockAuthRepository';
import { userMockService } from '../user/userMockService';
import { STORAGE_KEYS } from '../../constants/config';

export class AuthService {
  async login(credentials: LoginCredentials): Promise<AuthResponse> {
    const response = await mockAuthRepository.authenticate(credentials);

    if (response.success && response.data) {
      this.persistSession(response.data, credentials.rememberMe ?? true);
    }

    return response;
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
      // In private browsing or storage disabled
    }
  }

  getStoredSession(): AuthSession | null {
    try {
      // Check in-session storage first (active tab session)
      const sessionRaw = sessionStorage.getItem(STORAGE_KEYS.AUTH_SESSION);
      if (sessionRaw) {
        return JSON.parse(sessionRaw) as AuthSession;
      }

      // If Remember Me was explicitly false, do not restore from localStorage across restarts
      const rememberMeFlag = localStorage.getItem(STORAGE_KEYS.REMEMBER_ME);
      if (rememberMeFlag === 'false') {
        return null;
      }

      // Check persistent storage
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

    // Verify canonical account still exists and is ACTIVE
    const user = userMockService.getUserById(stored.user.id);
    if (!user || user.status !== 'ACTIVE') {
      this.logout();
      return null;
    }

    const isValid = await mockAuthRepository.validateToken(stored.token);
    if (!isValid) {
      this.logout();
      return null;
    }

    // Refresh session with canonical account status and permissions
    const refreshedSession: AuthSession = {
      ...stored,
      user: {
        id: user.id,
        fullName: user.fullName,
        username: user.username,
        role: user.role,
        status: user.status,
      },
      permissions:
        user.permissions && user.permissions.length > 0
          ? [...user.permissions]
          : stored.permissions,
      assignedBranch: user.assignedBranchId,
      allowedBranches:
        user.role === 'SUPER_ADMIN'
          ? 'all'
          : user.assignedBranchId
          ? [user.assignedBranchId]
          : [],
      defaultPortal: user.role === 'SALES' ? 'SALES' : 'MANAGEMENT',
    };

    return refreshedSession;
  }

  logout(): void {
    try {
      localStorage.removeItem(STORAGE_KEYS.AUTH_SESSION);
      localStorage.removeItem(STORAGE_KEYS.ACTIVE_BRANCH);
      localStorage.removeItem(STORAGE_KEYS.REMEMBER_ME);
      sessionStorage.removeItem(STORAGE_KEYS.AUTH_SESSION);
      if (typeof window !== 'undefined') {
        window.location.hash = '#/login';
      }
    } catch {
      // Ignore
    }
  }
}

export const authService = new AuthService();
