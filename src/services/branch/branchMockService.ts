import { Branch } from '../../types/branch';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const BRANCHES_STORAGE_KEY = 'lc_store_branches';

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

class BranchMockService {
  private branches: Branch[];
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.branches = loadPersistedData<Branch[]>(BRANCHES_STORAGE_KEY, []);
  }

  _hydrateForTests(seedBranches: Branch[]): void {
    this.branches = seedBranches.map((b) => ({ ...b }));
    this.listeners.forEach((l) => l());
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

  addBranch(data: BranchFormData): { success: boolean; branch?: Branch; error?: string } {
    if (!data.name.trim()) {
      return { success: false, error: 'Branch Name is required.' };
    }
    if (!data.code.trim()) {
      return { success: false, error: 'Branch Code is required.' };
    }
    if (!this.validateBranchCodeUnique(data.code)) {
      return { success: false, error: `Branch Code "${data.code}" is already in use.` };
    }
    if (!data.city.trim()) {
      return { success: false, error: 'City is required.' };
    }

    const newId = `BR-00${this.branches.length + 1}`;
    const newBranch: Branch = {
      id: newId,
      name: data.name.trim(),
      code: data.code.trim().toUpperCase(),
      phone: data.phone?.trim() || '',
      address: data.address?.trim() || '',
      city: data.city.trim(),
      openingDate: data.openingDate || new Date().toISOString().split('T')[0],
      status: data.status || 'ACTIVE',
      isMain: false,
      defaultCounterName: data.defaultCounterName?.trim() || 'Counter 1',
      notes: data.notes?.trim() || '',
      assignedAdminName: 'Unassigned',
      usersCount: 0,
      todaySales: 0,
    };

    this.branches.push(newBranch);
    this.notify();
    return { success: true, branch: newBranch };
  }

  updateBranch(id: string, data: Partial<BranchFormData>): { success: boolean; branch?: Branch; error?: string } {
    const index = this.branches.findIndex((b) => b.id === id);
    if (index === -1) {
      return { success: false, error: 'Branch not found.' };
    }

    if (data.code && !this.validateBranchCodeUnique(data.code, id)) {
      return { success: false, error: `Branch Code "${data.code}" is already in use.` };
    }

    const existing = this.branches[index];
    const updated: Branch = {
      ...existing,
      ...data,
      name: data.name ? data.name.trim() : existing.name,
      code: data.code ? data.code.trim().toUpperCase() : existing.code,
      city: data.city ? data.city.trim() : existing.city,
    };

    this.branches[index] = updated;
    this.notify();
    return { success: true, branch: updated };
  }

  deactivateBranch(id: string): { success: boolean; error?: string } {
    const branch = this.branches.find((b) => b.id === id);
    if (!branch) return { success: false, error: 'Branch not found.' };
    if (branch.isMain) {
      return { success: false, error: 'The HQ Main Branch cannot be deactivated.' };
    }
    branch.status = 'INACTIVE';
    this.notify();
    return { success: true };
  }

  reactivateBranch(id: string): { success: boolean; error?: string } {
    const branch = this.branches.find((b) => b.id === id);
    if (!branch) return { success: false, error: 'Branch not found.' };
    branch.status = 'ACTIVE';
    this.notify();
    return { success: true };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(BRANCHES_STORAGE_KEY, this.branches);
    this.listeners.forEach((l) => l());
  }
}

export const branchMockService = new BranchMockService();
