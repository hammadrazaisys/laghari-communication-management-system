import { Branch } from '../../types/branch';
import { apiRequest, ApiError } from '../api/apiClient';

export interface BranchFormData {
  name: string;
  code: string;
  phone: string;
  address: string;
  city: string;
  openingDate?: string;
  defaultCounterName?: string;
  notes?: string;
  status: 'ACTIVE' | 'INACTIVE';
}

function mapBackendBranch(b: any): Branch {
  return {
    id: b.id,
    name: b.name,
    code: b.code,
    phone: b.phone || '',
    address: b.address || '',
    city: b.city || '',
    openingDate: b.openingDate || (b.createdAt ? String(b.createdAt).split('T')[0] : new Date().toISOString().split('T')[0]),
    status: b.status || 'ACTIVE',
    isMain: Boolean(b.isMain),
    defaultCounterName: 'Counter 1',
    notes: b.notes || '',
    assignedAdminName: b.assignedAdminName || 'Unassigned',
    usersCount: b._count?.users ?? b.usersCount ?? 0,
    todaySales: 0,
  };
}

class BranchMockService {
  private branches: Branch[] = [];
  private listeners: Set<() => void> = new Set();

  _hydrateForTests(seedBranches: Branch[]): void {
    this.branches = seedBranches.map((b) => ({ ...b }));
    this.notify();
  }

  clearCache(): void {
    this.branches = [];
    this.notify();
  }

  async refreshBranches(): Promise<Branch[]> {
    const res = await apiRequest<{ success: boolean; branches: any[] }>('/branches');
    this.branches = (res.branches || []).map(mapBackendBranch);
    this.notify();
    return [...this.branches];
  }

  getBranches(): Branch[] {
    return [...this.branches];
  }

  getBranchById(id: string): Branch | undefined {
    return this.branches.find((b) => b.id === id);
  }

  validateBranchCodeUnique(code: string, currentId?: string): boolean {
    const trimmed = code.trim().toUpperCase();
    return !this.branches.some(
      (b) => b.code.toUpperCase() === trimmed && b.id !== currentId
    );
  }

  async addBranchAsync(data: BranchFormData): Promise<{ success: boolean; branch?: Branch; error?: string }> {
    try {
      const res = await apiRequest<{ success: boolean; branch: any }>('/branches', {
        method: 'POST',
        body: {
          code: data.code.trim().toUpperCase(),
          name: data.name.trim(),
          city: data.city.trim(),
          address: data.address?.trim() || undefined,
          phone: data.phone?.trim() || undefined,
          openingDate: data.openingDate?.trim() || undefined,
          notes: data.notes?.trim() || undefined,
          status: data.status || 'ACTIVE',
        },
      });
      const mapped = mapBackendBranch(res.branch);
      this.branches = [...this.branches, mapped];
      this.notify();
      return { success: true, branch: mapped };
    } catch (err: any) {
      return {
        success: false,
        error: err instanceof ApiError ? err.message : 'Failed to create branch.',
      };
    }
  }

  async updateBranchAsync(id: string, data: Partial<BranchFormData>): Promise<{ success: boolean; branch?: Branch; error?: string }> {
    try {
      const res = await apiRequest<{ success: boolean; branch: any }>(`/branches/${id}`, {
        method: 'PATCH',
        body: {
          ...(data.name !== undefined ? { name: data.name.trim() } : {}),
          ...(data.city !== undefined ? { city: data.city.trim() } : {}),
          ...(data.address !== undefined ? { address: data.address.trim() } : {}),
          ...(data.phone !== undefined ? { phone: data.phone.trim() } : {}),
          ...(data.openingDate !== undefined ? { openingDate: data.openingDate.trim() || null } : {}),
          ...(data.notes !== undefined ? { notes: data.notes.trim() || null } : {}),
          ...(data.status !== undefined ? { status: data.status } : {}),
        },
      });
      const mapped = mapBackendBranch(res.branch);
      this.branches = this.branches.map((b) => (b.id === id ? mapped : b));
      this.notify();
      return { success: true, branch: mapped };
    } catch (err: any) {
      return {
        success: false,
        error: err instanceof ApiError ? err.message : 'Failed to update branch.',
      };
    }
  }

  // Legacy sync wrappers retained only for non-migrated test harnesses
  addBranch(data: BranchFormData): { success: boolean; branch?: Branch; error?: string } {
    return { success: false, error: 'Use addBranchAsync for real backend branch creation.' };
  }

  updateBranch(id: string, data: Partial<BranchFormData>): { success: boolean; branch?: Branch; error?: string } {
    return { success: false, error: 'Use updateBranchAsync for real backend branch updates.' };
  }

  deactivateBranch(id: string): { success: boolean; error?: string } {
    return { success: false, error: 'Use updateBranchAsync for real backend branch updates.' };
  }

  reactivateBranch(id: string): { success: boolean; error?: string } {
    return { success: false, error: 'Use updateBranchAsync for real backend branch updates.' };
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

export const branchMockService = new BranchMockService();
