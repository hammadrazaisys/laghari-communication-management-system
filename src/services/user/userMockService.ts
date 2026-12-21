import { User, UserRole, Permission } from '../../types/auth';
import { apiRequest, ApiError } from '../api/apiClient';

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

function mapBackendUser(u: any): ManagedUserRecord {
  return {
    id: u.id,
    fullName: u.fullName,
    username: u.username,
    phone: u.phone || '',
    email: u.email || undefined,
    role: u.role,
    status: u.status || 'ACTIVE',
    loginEnabled: u.status !== 'INACTIVE',
    isProtected: u.role === 'SUPER_ADMIN',
    assignedBranchId: u.assignedBranchId ?? null,
    assignedBranchName: u.assignedBranch?.name || (u.role === 'SUPER_ADMIN' ? 'All Branches' : 'Unassigned'),
    permissions: (u.permissions || []) as Permission[],
    createdAt: u.createdAt ? String(u.createdAt).split('T')[0] : '',
    lastLoginAt: u.lastLoginAt || 'Never',
    notes: '',
  };
}

class UserMockService {
  private users: ManagedUserRecord[] = [];
  private listeners: Set<() => void> = new Set();

  _hydrateForTests(seedUsers: ManagedUserRecord[]): void {
    this.users = seedUsers.map((u) => ({ ...u }));
    this.notify();
  }

  clearCache(): void {
    this.users = [];
    this.notify();
  }

  async refreshUsers(): Promise<ManagedUserRecord[]> {
    const res = await apiRequest<{ success: boolean; users: any[] }>('/users');
    this.users = (res.users || []).map(mapBackendUser);
    this.notify();
    return [...this.users];
  }

  getUsers(currentUserRole: UserRole, currentBranchId?: string | null): ManagedUserRecord[] {
    if (currentUserRole === 'ADMIN') {
      return this.users.filter(
        (u) => u.role === 'SALES' && u.assignedBranchId === currentBranchId
      );
    }
    return [...this.users];
  }

  getUserById(id: string): ManagedUserRecord | undefined {
    const clean = (id || '').trim();
    return this.users.find((u) => u.id === clean);
  }

  getUsersByBranch(branchId: string): ManagedUserRecord[] {
    return this.users.filter((u) => u.assignedBranchId === branchId);
  }

  async addUserAsync(
    data: UserFormData
  ): Promise<{ success: boolean; user?: ManagedUserRecord; error?: string }> {
    try {
      const res = await apiRequest<{ success: boolean; user: any }>('/users', {
        method: 'POST',
        body: {
          username: data.username.trim().toLowerCase(),
          fullName: data.fullName.trim(),
          password: data.password || '',
          role: data.role,
          assignedBranchId: data.assignedBranchId || data.branchId || undefined,
          phone: data.phone?.trim() || undefined,
          email: data.email?.trim() || undefined,
          permissions: data.permissions || [],
        },
      });
      const mapped = mapBackendUser(res.user);
      this.users = [...this.users, mapped];
      this.notify();
      return { success: true, user: mapped };
    } catch (err: any) {
      return {
        success: false,
        error: err instanceof ApiError ? err.message : 'Failed to create user.',
      };
    }
  }

  async updateUserAsync(
    id: string,
    data: Partial<UserFormData>
  ): Promise<{ success: boolean; user?: ManagedUserRecord; error?: string }> {
    try {
      const res = await apiRequest<{ success: boolean; user: any }>(`/users/${id}`, {
        method: 'PATCH',
        body: {
          ...(data.fullName !== undefined ? { fullName: data.fullName.trim() } : {}),
          ...(data.phone !== undefined ? { phone: data.phone.trim() } : {}),
          ...(data.email !== undefined ? { email: data.email.trim() } : {}),
          ...(data.assignedBranchId !== undefined ? { assignedBranchId: data.assignedBranchId } : {}),
          ...(data.status !== undefined ? { status: data.status } : {}),
          ...(data.permissions !== undefined ? { permissions: data.permissions } : {}),
        },
      });
      const mapped = mapBackendUser(res.user);
      this.users = this.users.map((u) => (u.id === id ? mapped : u));
      this.notify();
      return { success: true, user: mapped };
    } catch (err: any) {
      return {
        success: false,
        error: err instanceof ApiError ? err.message : 'Failed to update user.',
      };
    }
  }

  async toggleUserStatusAsync(
    id: string
  ): Promise<{ success: boolean; user?: ManagedUserRecord; error?: string }> {
    const existing = this.getUserById(id);
    if (!existing) {
      return { success: false, error: 'User not found.' };
    }
    const nextStatus = existing.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    return this.updateUserAsync(id, { status: nextStatus });
  }

  async resetPasswordAsync(
    id: string
  ): Promise<{ success: boolean; tempPassword?: string; error?: string }> {
    try {
      const res = await apiRequest<{ success: boolean; tempPassword: string }>(
        `/users/${id}/reset-password`,
        { method: 'POST', body: {} }
      );
      return { success: true, tempPassword: res.tempPassword };
    } catch (err: any) {
      return {
        success: false,
        error: err instanceof ApiError ? err.message : 'Failed to reset password.',
      };
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    this.listeners.forEach((l) => l());
  }
}

export const userMockService = new UserMockService();
