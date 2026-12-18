import { User, UserRole, Permission, PortalType } from '../../types/auth';
import { permissionMockService } from '../permission/permissionMockService';
import { branchMockService } from '../branch/branchMockService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const USERS_STORAGE_KEY = 'lc_store_users';

export interface ManagedUserRecord {
  id: string;
  fullName: string;
  username: string;
  password?: string;
  passwordHash?: string;
  phone: string;
  email?: string;
  role: UserRole;
  status: 'ACTIVE' | 'INACTIVE';
  loginEnabled?: boolean;
  isProtected?: boolean;
  assignedBranchId: string | null;
  assignedBranchName: string;
  shiftSchedule?: 'MORNING' | 'EVENING' | 'FULL_DAY';
  shiftHoursLabel?: string;
  permissions: Permission[];
  createdAt: string;
  lastLoginAt: string;
  notes?: string;
}

// TEMPORARY_FRONTEND_TEST_AUTH: Temporary frontend-only Super Admin account
// for clean mobile APK verification; will be replaced by real backend authentication.
export const PROTECTED_SUPER_ADMIN_TEST_USER: ManagedUserRecord = {
  id: 'USR-SA-001',
  fullName: 'Super Admin',
  username: 'admin@gmail.com',
  password: 'admin@123',
  passwordHash: 'admin@123',
  phone: '',
  email: 'admin@gmail.com',
  role: 'SUPER_ADMIN',
  status: 'ACTIVE',
  loginEnabled: true,
  isProtected: true,
  assignedBranchId: null,
  assignedBranchName: 'All Branches',
  permissions: [],
  createdAt: '2026-01-01',
  lastLoginAt: 'Never',
  notes: '',
};

export interface UserFormData {
  fullName: string;
  username: string;
  phone: string;
  email?: string;
  password?: string;
  role: 'ADMIN' | 'SALES';
  assignedBranchId?: string;
  branchId?: string;
  shiftSchedule?: 'MORNING' | 'EVENING' | 'FULL_DAY';
  shiftHoursLabel?: string;
  status?: 'ACTIVE' | 'INACTIVE';
  permissions: Permission[];
  notes?: string;
}

class UserMockService {
  private users: ManagedUserRecord[];
  private listeners: Set<() => void> = new Set();

  constructor() {
    const persisted = loadPersistedData<ManagedUserRecord[]>(USERS_STORAGE_KEY, [
      { ...PROTECTED_SUPER_ADMIN_TEST_USER },
    ]);
    this.users = persisted.length > 0 ? persisted : [{ ...PROTECTED_SUPER_ADMIN_TEST_USER }];
    if (!this.users.some((u) => u.id === PROTECTED_SUPER_ADMIN_TEST_USER.id || u.role === 'SUPER_ADMIN')) {
      this.users.unshift({ ...PROTECTED_SUPER_ADMIN_TEST_USER });
    }
  }

  _hydrateForTests(seedUsers: ManagedUserRecord[]): void {
    this.users = seedUsers.map((u) => ({ ...u }));
    this.listeners.forEach((l) => l());
  }

  getUsers(currentUserRole: UserRole, currentBranchId?: string | null): ManagedUserRecord[] {
    if (currentUserRole === 'ADMIN') {
      // Branch Admin can view ONLY Sales Staff in their assigned branch
      return this.users.filter(
        (u) => u.role === 'SALES' && u.assignedBranchId === currentBranchId
      );
    }

    // Super Admin can view all users except Super Admin can exclude itself or view everyone
    return [...this.users];
  }

  getUserById(id: string): ManagedUserRecord | undefined {
    const clean = (id || '').trim();
    if (!clean) return undefined;
    const direct = this.users.find((u) => u.id === clean);
    if (direct) return direct;
    const lower = clean.toLowerCase();
    if (lower === 'usr-sales-001' || lower === 'sales-001') {
      return this.users.find((u) => u.id === 'USR-SL-001');
    }
    return this.users.find((u) => u.id.toLowerCase() === lower);
  }

  validateUsernameUnique(username: string, currentId?: string): boolean {
    const trimmed = username.trim().toLowerCase();
    return !this.users.some(
      (u) => u.username.toLowerCase() === trimmed && u.id !== currentId
    );
  }

  addUser(
    data: Partial<UserFormData> & {
      fullName: string;
      username: string;
      phone: string;
      role: 'ADMIN' | 'SALES';
    },
    branchNameMap: Record<string, string> = {},
    actorUser?: { id?: string; role: UserRole | string; assignedBranchId?: string | null }
  ): { success: boolean; user?: ManagedUserRecord; error?: string } {
    if (actorUser) {
      if (actorUser.role === 'SALES') {
        return { success: false, error: 'Sales personnel cannot create user accounts.' };
      }
      if (actorUser.role === 'ADMIN') {
        if ((data.role as string) !== 'SALES') {
          return { success: false, error: 'Branch Administrators may only create Sales staff within their own branch.' };
        }
        const targetBranch = data.assignedBranchId || data.branchId;
        if (actorUser.assignedBranchId && targetBranch && targetBranch !== actorUser.assignedBranchId) {
          return { success: false, error: 'Cannot create user outside your assigned branch.' };
        }
      }
    }
    if (!data.fullName.trim()) return { success: false, error: 'Full Name is required.' };
    if (!data.username.trim()) return { success: false, error: 'Username is required.' };
    if (!data.phone.trim()) return { success: false, error: 'Phone number is required.' };
    if (!this.validateUsernameUnique(data.username)) {
      return { success: false, error: `Username "${data.username}" is already taken.` };
    }
    const branchId = data.assignedBranchId || data.branchId;
    if (!branchId) return { success: false, error: 'Branch assignment is required.' };
    const branch = branchMockService.getBranchById(branchId);
    if (!branch) return { success: false, error: 'Selected branch does not exist.' };
    if (branch.status !== 'ACTIVE') {
      return { success: false, error: 'Selected branch is inactive. Please select an active branch.' };
    }

    const newId = `USR-${data.role === 'ADMIN' ? 'AD' : 'SL'}-${(this.users.length + 1).toString().padStart(3, '0')}`;
    const initialPassword = data.password?.trim() || 'Pass@123';

    const newUser: ManagedUserRecord = {
      id: newId,
      fullName: data.fullName.trim(),
      username: data.username.trim().toLowerCase(),
      password: initialPassword,
      passwordHash: initialPassword,
      phone: data.phone.trim(),
      email: data.email?.trim() || '',
      role: data.role,
      status: data.status || 'ACTIVE',
      assignedBranchId: branchId,
      assignedBranchName: branchNameMap[branchId] || branch.name || 'Assigned Branch',
      shiftSchedule: data.shiftSchedule,
      shiftHoursLabel: data.shiftHoursLabel,
      permissions: data.permissions || permissionMockService.getDefaultPermissionsForRole(data.role),
      createdAt: new Date().toISOString().split('T')[0],
      lastLoginAt: 'Never',
      notes: data.notes?.trim() || '',
    };

    this.users.push(newUser);
    this.notify();
    return { success: true, user: newUser };
  }

  updateUser(
    id: string,
    data: Partial<UserFormData>,
    branchNameMap?: Record<string, string>,
    actorUser?: { id?: string; role: UserRole | string; assignedBranchId?: string | null }
  ): { success: boolean; user?: ManagedUserRecord; error?: string } {
    const index = this.users.findIndex((u) => u.id === id);
    if (index === -1) return { success: false, error: 'User not found.' };

    const existing = this.users[index];
    if (actorUser && actorUser.role !== 'SUPER_ADMIN') {
      if (existing.role === 'SUPER_ADMIN') {
        return { success: false, error: 'Protected Super Admin accounts cannot be modified by Branch Admin.' };
      }
      if (actorUser.role === 'ADMIN' && existing.role === 'ADMIN' && existing.id !== actorUser.id) {
        return { success: false, error: 'Branch Admin cannot modify other Admin accounts.' };
      }
      if (actorUser.role === 'ADMIN' && actorUser.assignedBranchId && existing.assignedBranchId !== actorUser.assignedBranchId) {
        return { success: false, error: 'Cannot modify users belonging to another branch.' };
      }
    }

    if (data.username && !this.validateUsernameUnique(data.username, id)) {
      return { success: false, error: `Username "${data.username}" is already taken.` };
    }
    const branchName =
      data.assignedBranchId && branchNameMap
        ? branchNameMap[data.assignedBranchId]
        : existing.assignedBranchName;

    const updated: ManagedUserRecord = {
      ...existing,
      ...data,
      fullName: data.fullName ? data.fullName.trim() : existing.fullName,
      username: data.username ? data.username.trim().toLowerCase() : existing.username,
      phone: data.phone ? data.phone.trim() : existing.phone,
      password: data.password ? data.password.trim() : existing.password,
      passwordHash: data.password ? data.password.trim() : existing.passwordHash,
      assignedBranchName: branchName,
      permissions: data.permissions || existing.permissions,
    };

    this.users[index] = updated;
    this.notify();
    return { success: true, user: updated };
  }

  toggleUserStatus(
    id: string,
    actorUser?: { id?: string; role: UserRole | string; assignedBranchId?: string | null }
  ): { success: boolean; error?: string } {
    const user = this.users.find((u) => u.id === id);
    if (!user) return { success: false, error: 'User not found.' };
    if (user.isProtected || user.role === 'SUPER_ADMIN') {
      return { success: false, error: 'Protected Super Admin accounts cannot be deactivated.' };
    }
    if (actorUser && actorUser.role !== 'SUPER_ADMIN') {
      if (user.role === 'ADMIN') {
        return { success: false, error: 'Branch Admin cannot deactivate Admin accounts.' };
      }
      if (actorUser.assignedBranchId && user.assignedBranchId !== actorUser.assignedBranchId) {
        return { success: false, error: 'Cannot modify status of users outside your branch.' };
      }
    }

    user.status = user.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    this.notify();
    return { success: true };
  }

  resetPassword(
    id: string,
    newPassword?: string,
    actorUser?: { id?: string; role: UserRole | string; assignedBranchId?: string | null }
  ): { success: boolean; tempPassword?: string; error?: string } {
    const user = this.users.find((u) => u.id === id);
    if (!user) return { success: false, error: 'User not found.' };
    if (actorUser && actorUser.role !== 'SUPER_ADMIN') {
      if (user.role === 'SUPER_ADMIN') {
        return { success: false, error: 'Branch Admin cannot reset Super Admin credentials.' };
      }
      if (user.role === 'ADMIN' && user.id !== actorUser.id) {
        return { success: false, error: 'Branch Admin cannot reset another Admin password.' };
      }
      if (actorUser.assignedBranchId && user.assignedBranchId !== actorUser.assignedBranchId) {
        return { success: false, error: 'Cannot reset password for users in another branch.' };
      }
    }

    const tempPassword = newPassword?.trim() || `Pass@${Math.floor(1000 + Math.random() * 9000)}`;
    user.password = tempPassword;
    user.passwordHash = tempPassword;
    this.notify();
    return { success: true, tempPassword };
  }

  changePassword(id: string, newPass: string): { success: boolean; error?: string } {
    const user = this.users.find((u) => u.id === id);
    if (!user) return { success: false, error: 'User not found.' };
    if (!newPass.trim()) return { success: false, error: 'Password cannot be empty.' };

    user.password = newPass.trim();
    user.passwordHash = newPass.trim();
    this.notify();
    return { success: true };
  }

  findByUsername(username: string): ManagedUserRecord | undefined {
    const trimmed = username.trim().toLowerCase();
    return this.users.find(
      (u) =>
        u.username.toLowerCase() === trimmed ||
        (u.email && u.email.toLowerCase() === trimmed)
    );
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(USERS_STORAGE_KEY, this.users);
    this.listeners.forEach((l) => l());
  }
}

export const userMockService = new UserMockService();
