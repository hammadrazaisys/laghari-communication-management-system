import { AuthResponse, AuthSession, LoginCredentials } from '../../types/auth';
import { userMockService, ManagedUserRecord } from '../user/userMockService';
import { ROLE_PERMISSIONS } from '../../constants/permissions';

export class MockAuthRepository {
  /**
   * Simulates network latency and authenticates against canonical userMockService
   */
  async authenticate(credentials: LoginCredentials): Promise<AuthResponse> {
    // Artificial latency (100-180ms) to simulate real network request
    await new Promise((resolve) => setTimeout(resolve, 150));

    const trimmedUsername = credentials.username.trim().toLowerCase();
    const user: ManagedUserRecord | undefined = userMockService
      .getUsers('SUPER_ADMIN', null)
      .find((u) => u.username.toLowerCase() === trimmedUsername);

    if (!user) {
      return {
        success: false,
        error: 'Invalid username or password.',
        errorCode: 'INVALID_CREDENTIALS',
      };
    }

    const expectedPassword = user.password || user.passwordHash;
    if (expectedPassword !== credentials.password) {
      return {
        success: false,
        error: 'Invalid username or password.',
        errorCode: 'INVALID_CREDENTIALS',
      };
    }

    // Check account status and login enablement
    if (user.status === 'INACTIVE') {
      return {
        success: false,
        error: 'Your account is inactive. Contact an administrator.',
        errorCode: 'INACTIVE_USER',
      };
    }

    if (user.loginEnabled === false) {
      return {
        success: false,
        error: 'Login is disabled for this account. Contact an administrator.',
        errorCode: 'INACTIVE_USER',
      };
    }

    // Validate selected role if provided in login context
    if (credentials.role && user.role !== credentials.role) {
      return {
        success: false,
        error: 'This account is not authorized for the selected role.',
        errorCode: 'INVALID_ROLE',
      };
    }

    // For non-Super Admin, verify branch assignment and selected branch matching
    if (user.role !== 'SUPER_ADMIN') {
      if (!user.assignedBranchId) {
        return {
          success: false,
          error: 'Your account does not have an active branch assignment.',
          errorCode: 'NO_BRANCH_ASSIGNED',
        };
      }

      if (credentials.branchId && credentials.branchId !== user.assignedBranchId) {
        return {
          success: false,
          error: 'This account is not authorized for the selected branch.',
          errorCode: 'INVALID_BRANCH',
        };
      }
    }

    const permissions =
      user.permissions && user.permissions.length > 0
        ? [...user.permissions]
        : ROLE_PERMISSIONS[user.role] || [];
    const mockToken = `mock-jwt-${user.id}-${Date.now()}`;

    const session: AuthSession = {
      user: {
        id: user.id,
        fullName: user.fullName,
        username: user.username,
        role: user.role,
        status: user.status,
      },
      permissions,
      assignedBranch: user.assignedBranchId,
      allowedBranches:
        user.role === 'SUPER_ADMIN'
          ? 'all'
          : user.assignedBranchId
          ? [user.assignedBranchId]
          : [],
      defaultPortal: user.role === 'SALES' ? 'SALES' : 'MANAGEMENT',
      token: mockToken,
    };

    return {
      success: true,
      data: session,
    };
  }

  /**
   * Simulates token validation on session restore
   */
  async validateToken(token: string): Promise<boolean> {
    if (!token.startsWith('mock-jwt-')) return false;

    // Extract user ID from token format: mock-jwt-{userId}-{timestamp}
    const parts = token.split('-');
    if (parts.length >= 3) {
      // Reconstruct userId (which may contain hyphens, e.g., USR-SA-001)
      const tokenUserId = parts.slice(2, parts.length - 1).join('-');
      if (tokenUserId) {
        const user = userMockService.getUserById(tokenUserId);
        if (!user || user.status !== 'ACTIVE' || user.loginEnabled === false) {
          return false;
        }
      }
    }

    return true;
  }
}

export const mockAuthRepository = new MockAuthRepository();
