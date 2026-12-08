import { AuthSession, Permission, UserRole, User } from '../types/auth';

/**
 * Checks if the current authenticated session has a specific permission.
 */
export function hasPermission(session: AuthSession | null, permission: Permission): boolean {
  if (!session) return false;
  if (session.user.role === 'SUPER_ADMIN') return true;
  return session.permissions.includes(permission);
}

/**
 * Checks if session has at least one of the specified permissions.
 */
export function hasAnyPermission(session: AuthSession | null, permissions: Permission[]): boolean {
  if (!session) return false;
  if (session.user.role === 'SUPER_ADMIN') return true;
  return permissions.some((perm) => session.permissions.includes(perm));
}

/**
 * Checks if session has all specified permissions.
 */
export function hasAllPermissions(session: AuthSession | null, permissions: Permission[]): boolean {
  if (!session) return false;
  if (session.user.role === 'SUPER_ADMIN') return true;
  return permissions.every((perm) => session.permissions.includes(perm));
}

/**
 * Checks if session can access the specified branch.
 * Super Admin can access all branches.
 * Admin and Sales can only access their assigned branch.
 */
export function canAccessBranch(session: AuthSession | null, branchId: string | 'ALL'): boolean {
  if (!session) return false;
  if (session.user.role === 'SUPER_ADMIN') return true;
  if (branchId === 'ALL') return false;
  return session.assignedBranch === branchId;
}

/**
 * Authorization matrix for user management:
 * - Super Admin can manage Super Admin, Admin, and Sales across any branch.
 * - Admin CANNOT create, edit, deactivate, or delete Admin or Super Admin.
 * - Admin can ONLY manage Sales users within their assigned branch.
 * - Sales cannot manage any users.
 */
export function canManageUserRole(actorRole: UserRole, targetRole: UserRole): boolean {
  if (actorRole === 'SUPER_ADMIN') {
    return true;
  }
  if (actorRole === 'ADMIN') {
    return targetRole === 'SALES';
  }
  return false;
}

/**
 * Checks if an actor can mutate a specific user.
 */
export function canManageUser(
  actorSession: AuthSession | null,
  targetUser: User,
  targetBranchId: string | null
): boolean {
  if (!actorSession) return false;
  const actorRole = actorSession.user.role;

  if (actorRole === 'SUPER_ADMIN') return true;

  if (actorRole === 'ADMIN') {
    // Admin can never modify Super Admin or Admin accounts
    if (targetUser.role === 'SUPER_ADMIN' || targetUser.role === 'ADMIN') {
      return false;
    }
    // Admin can only manage Sales users in their assigned branch
    if (targetUser.role === 'SALES' && targetBranchId === actorSession.assignedBranch) {
      return true;
    }
    return false;
  }

  return false;
}
