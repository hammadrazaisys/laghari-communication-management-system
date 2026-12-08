/**
 * Easy Load Telecom Package Master Service
 * Configurable data/call/SMS/hybrid bundles per telecom provider.
 * SUPER_ADMIN / ADMIN manage packages; Sales selects active packages at POS / Counter.
 */

import { userMockService } from '../user/userMockService';
import { loadProviderMockService, ProviderActorContext } from './loadProviderMockService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const LOAD_PACKAGES_STORAGE_KEY = 'lc_store_load_packages';

export type LoadPackageType = 'DATA' | 'CALL' | 'SMS' | 'HYBRID' | 'OTHER';

export interface LoadPackage {
  id: string;
  packageId: string;
  providerId: string;
  providerName: string;
  packageName: string;
  packageCode: string;
  packageType: LoadPackageType;
  faceValue: number;
  defaultSellingPrice: number;
  validityLabel?: string;
  status: 'ACTIVE' | 'INACTIVE';
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function assertPackageAdminAccess(actor?: ProviderActorContext): { ok: boolean; error?: string } {
  if (!actor) return { ok: true };
  if (actor.actorUserId) {
    const user = userMockService.getUserById(actor.actorUserId);
    if (!user) return { ok: false, error: `Unknown user "${actor.actorUserId}".` };
    if (user.status !== 'ACTIVE') return { ok: false, error: `Inactive user "${user.fullName}" cannot manage packages.` };
    if (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN') {
      return { ok: false, error: `Unauthorized role: ${user.role} cannot create or modify Easy Load packages.` };
    }
    return { ok: true };
  }
  if (actor.actorRole) {
    const r = actor.actorRole.toUpperCase();
    if (r !== 'SUPER_ADMIN' && r !== 'ADMIN') {
      return { ok: false, error: `Unauthorized role: ${r} cannot create or modify Easy Load packages.` };
    }
  }
  return { ok: true };
}

class LoadPackageMockService {
  private packages: LoadPackage[] = loadPersistedData<LoadPackage[]>(
    LOAD_PACKAGES_STORAGE_KEY,
    []
  );

  _hydrateForTests(seedPackages: LoadPackage[]): void {
    this.packages = seedPackages.map((p) => ({ ...p }));
    this.listeners.forEach((l) => l());
  }

  private listeners: Set<() => void> = new Set();

  getPackages(providerId?: string, includeInactive = false): LoadPackage[] {
    return this.packages.filter((p) => {
      const matchProvider = !providerId || p.providerId === providerId;
      const matchStatus = includeInactive || p.status === 'ACTIVE';
      return matchProvider && matchStatus;
    });
  }

  getPackageById(id: string): LoadPackage | undefined {
    return this.packages.find((p) => p.id === id || p.packageCode.toLowerCase() === id.toLowerCase());
  }

  createPackage(
    data: {
      providerId: string;
      packageName: string;
      packageCode?: string;
      packageType: LoadPackageType;
      faceValue: number;
      defaultSellingPrice?: number;
      validityLabel?: string;
      notes?: string;
    },
    actor?: ProviderActorContext
  ): { success: boolean; loadPackage?: LoadPackage; error?: string } {
    const auth = assertPackageAdminAccess(actor);
    if (!auth.ok) return { success: false, error: auth.error };

    const provider = loadProviderMockService.getProviderById(data.providerId);
    if (!provider) {
      return { success: false, error: `Provider "${data.providerId}" not found.` };
    }
    if (!provider.supportsPackages) {
      return { success: false, error: `Provider "${provider.name}" is disabled for packages.` };
    }

    const name = (data.packageName || '').trim();
    if (!name) return { success: false, error: 'Package name is required.' };

    const faceValue = roundMoney(Number(data.faceValue));
    if (!Number.isFinite(faceValue) || faceValue <= 0) {
      return { success: false, error: 'Package face value must be greater than zero.' };
    }

    const defaultSellingPrice =
      data.defaultSellingPrice !== undefined
        ? roundMoney(Number(data.defaultSellingPrice))
        : faceValue;

    if (!Number.isFinite(defaultSellingPrice) || defaultSellingPrice < 0) {
      return { success: false, error: 'Selling price must be zero or positive.' };
    }

    const seq = this.packages.length + 1;
    const id = `PKG-${provider.providerCode}-${String(seq).padStart(3, '0')}`;
    const code = (data.packageCode || `${provider.providerCode}-P${seq}`)
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');

    if (this.packages.some((p) => p.packageCode.toUpperCase() === code)) {
      return { success: false, error: `Package code "${code}" already exists.` };
    }

    const now = new Date().toISOString();
    const pkg: LoadPackage = {
      id,
      packageId: id,
      providerId: provider.id,
      providerName: provider.name,
      packageName: name,
      packageCode: code,
      packageType: data.packageType || 'HYBRID',
      faceValue,
      defaultSellingPrice,
      validityLabel: data.validityLabel?.trim() || undefined,
      status: 'ACTIVE',
      notes: data.notes?.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    };

    this.packages.unshift(pkg);
    this.notify();
    return { success: true, loadPackage: pkg };
  }

  updatePackage(
    id: string,
    patch: {
      packageName?: string;
      packageCode?: string;
      packageType?: LoadPackageType;
      faceValue?: number;
      defaultSellingPrice?: number;
      validityLabel?: string;
      status?: 'ACTIVE' | 'INACTIVE';
      notes?: string;
    },
    actor?: ProviderActorContext
  ): { success: boolean; loadPackage?: LoadPackage; error?: string } {
    const auth = assertPackageAdminAccess(actor);
    if (!auth.ok) return { success: false, error: auth.error };

    const pkg = this.packages.find((p) => p.id === id);
    if (!pkg) return { success: false, error: `Package "${id}" not found.` };

    if (patch.packageName !== undefined) {
      const n = patch.packageName.trim();
      if (!n) return { success: false, error: 'Package name cannot be empty.' };
      pkg.packageName = n;
    }
    if (patch.packageCode !== undefined) {
      const c = patch.packageCode.trim().toUpperCase();
      if (!c) return { success: false, error: 'Package code cannot be empty.' };
      pkg.packageCode = c;
    }
    if (patch.packageType !== undefined) pkg.packageType = patch.packageType;
    if (patch.faceValue !== undefined) {
      const fv = roundMoney(patch.faceValue);
      if (fv <= 0) return { success: false, error: 'Face value must be positive.' };
      pkg.faceValue = fv;
    }
    if (patch.defaultSellingPrice !== undefined) {
      pkg.defaultSellingPrice = roundMoney(patch.defaultSellingPrice);
    }
    if (patch.validityLabel !== undefined) pkg.validityLabel = patch.validityLabel.trim() || undefined;
    if (patch.status !== undefined) pkg.status = patch.status;
    if (patch.notes !== undefined) pkg.notes = patch.notes.trim() || undefined;
    pkg.updatedAt = new Date().toISOString();

    this.notify();
    return { success: true, loadPackage: pkg };
  }

  togglePackageStatus(
    id: string,
    actor?: ProviderActorContext
  ): { success: boolean; loadPackage?: LoadPackage; error?: string } {
    const auth = assertPackageAdminAccess(actor);
    if (!auth.ok) return { success: false, error: auth.error };

    const pkg = this.packages.find((p) => p.id === id);
    if (!pkg) return { success: false, error: `Package "${id}" not found.` };
    pkg.status = pkg.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    pkg.updatedAt = new Date().toISOString();
    this.notify();
    return { success: true, loadPackage: pkg };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(LOAD_PACKAGES_STORAGE_KEY, this.packages);
    this.listeners.forEach((l) => l());
  }
}

export const loadPackageMockService = new LoadPackageMockService();
