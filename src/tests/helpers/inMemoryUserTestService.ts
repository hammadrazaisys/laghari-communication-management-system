/**
 * Strictly isolated in-memory user store for legacy pre-backend unit/fixture tests.
 * Never imported by runtime application code.
 */

import { ManagedUserRecord, UserFormData } from '../../services/user/userMockService';
import { Permission } from '../../types/auth';

export const PROTECTED_SUPER_ADMIN_TEST_USER: ManagedUserRecord = {
  id: 'USR-SA-001',
  fullName: 'Test Super Admin',
  username: 'superadmin.test',
  password: 'TestOnlyPassword#1',
  phone: '03000000000',
  email: 'superadmin.test@local.test',
  role: 'SUPER_ADMIN',
  status: 'ACTIVE',
  loginEnabled: true,
  isProtected: true,
  assignedBranchId: null,
  assignedBranchName: 'All Branches',
  permissions: [],
  createdAt: '2026-01-01',
  lastLoginAt: 'Never',
};

type TestActor = string | { id: string; role: string; assignedBranchId?: string | null };
type TestBranchMap = string | Record<string, string> | null;
type TestUserInput = Omit<UserFormData, 'permissions'> & {
  id?: string;
  permissions?: Permission[];
  isProtected?: boolean;
  loginEnabled?: boolean;
};

interface MutationResult {
  success: boolean;
  user?: ManagedUserRecord;
  error?: string;
}

class InMemoryUserTestService {
  private users: ManagedUserRecord[] = [{ ...PROTECTED_SUPER_ADMIN_TEST_USER }];
  private listeners: Array<() => void> = [];

  _hydrateForTests(seedUsers: ManagedUserRecord[]): void {
    this.users = seedUsers.map((u) => ({ ...u }));
    this.notify();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    this.listeners.forEach((l) => l());
  }

  getUsers(_actorRole?: string, _actorBranchId?: string | null): ManagedUserRecord[] {
    return this.users.map((u) => ({ ...u }));
  }

  getUserById(id: string): ManagedUserRecord | undefined {
    return this.users.find((u) => u.id === id);
  }

  findByUsername(username: string): ManagedUserRecord | undefined {
    const q = username.trim().toLowerCase();
    return this.users.find((u) => u.username.toLowerCase() === q);
  }

  addUser(data: TestUserInput, _branchMap?: TestBranchMap, _actor?: TestActor): MutationResult {
    const existing = this.findByUsername(data.username);
    if (existing) {
      return { success: false, error: `Username "${data.username}" already exists.` };
    }
    const branchId = data.assignedBranchId ?? data.branchId ?? null;
    const record: ManagedUserRecord = {
      id: data.id || `USR-TEST-${this.users.length + 1}`,
      fullName: data.fullName,
      username: data.username,
      password: data.password,
      phone: data.phone || '',
      email: data.email,
      role: data.role,
      status: data.status || 'ACTIVE',
      loginEnabled: data.loginEnabled ?? true,
      isProtected: data.isProtected ?? false,
      assignedBranchId: branchId,
      assignedBranchName: branchId || 'Unassigned',
      shiftSchedule: data.shiftSchedule,
      shiftHoursLabel: data.shiftHoursLabel,
      permissions: (data.permissions || []) as Permission[],
      createdAt: new Date().toISOString().split('T')[0],
      lastLoginAt: 'Never',
      notes: data.notes,
    };
    this.users.push(record);
    this.notify();
    return { success: true, user: record };
  }

  updateUser(
    id: string,
    patch: Partial<ManagedUserRecord>,
    _branchMap?: TestBranchMap,
    _actor?: TestActor
  ): MutationResult {
    const idx = this.users.findIndex((u) => u.id === id);
    if (idx === -1) return { success: false, error: 'User not found.' };
    this.users[idx] = { ...this.users[idx], ...patch };
    this.notify();
    return { success: true, user: this.users[idx] };
  }

  toggleUserStatus(id: string, _actor?: TestActor, _branchMap?: TestBranchMap): MutationResult {
    const user = this.users.find((u) => u.id === id);
    if (!user) return { success: false, error: 'User not found.' };
    user.status = user.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    this.notify();
    return { success: true, user };
  }

  changePassword(id: string, newPassword: string, _actor?: TestActor): MutationResult {
    return this.updateUser(id, { password: newPassword });
  }

  resetPassword(id: string, newPassword: string, _actor?: TestActor): MutationResult {
    return this.updateUser(id, { password: newPassword });
  }
}

export const inMemoryUserTestService = new InMemoryUserTestService();
