/**
 * Easy Load Vendor / Wholesaler Master Service
 * Strictly controlled by SUPER_ADMIN / ADMIN. Sales users cannot create/modify vendors.
 */

import { userMockService } from '../user/userMockService';
import { ProviderActorContext } from './loadProviderMockService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const LOAD_VENDORS_STORAGE_KEY = 'lc_store_load_vendors';

export interface LoadVendor {
  id: string;
  vendorId: string;
  vendorName: string;
  phone: string;
  branchId?: string;
  address?: string;
  providerId?: string;
  providerName?: string;
  status: 'ACTIVE' | 'INACTIVE';
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

function assertVendorAdminAccess(actor?: ProviderActorContext): { ok: boolean; error?: string } {
  if (!actor) return { ok: true };
  if (actor.actorUserId) {
    const user = userMockService.getUserById(actor.actorUserId);
    if (!user) return { ok: false, error: `Unknown operator "${actor.actorUserId}".` };
    if (user.status !== 'ACTIVE') return { ok: false, error: `Inactive operator "${user.fullName}" cannot manage Easy Load vendors.` };
    if (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN') {
      return { ok: false, error: `Unauthorized role: ${user.role} cannot manage Easy Load vendors.` };
    }
    return { ok: true };
  }
  if (actor.actorRole) {
    const r = actor.actorRole.toUpperCase();
    if (r !== 'SUPER_ADMIN' && r !== 'ADMIN') {
      return { ok: false, error: `Unauthorized role: ${r} cannot manage Easy Load vendors.` };
    }
  }
  return { ok: true };
}

class LoadVendorMockService {
  private vendors: LoadVendor[] = loadPersistedData<LoadVendor[]>(LOAD_VENDORS_STORAGE_KEY, []);

  _hydrateForTests(seedVendors: LoadVendor[]): void {
    this.vendors = seedVendors.map((v) => ({ ...v }));
    this.listeners.forEach((l) => l());
  }

  private listeners: Set<() => void> = new Set();

  getVendors(includeInactive = false, branchId?: string | 'ALL'): LoadVendor[] {
    return this.vendors.filter((v) => {
      const statusOk = includeInactive || v.status === 'ACTIVE';
      const branchOk = !branchId || branchId === 'ALL' || !v.branchId || v.branchId === branchId;
      return statusOk && branchOk;
    });
  }

  getVendorById(id: string): LoadVendor | undefined {
    return this.vendors.find((v) => v.id === id || v.vendorId === id);
  }

  createVendor(
    data: {
      vendorName: string;
      phone: string;
      branchId?: string;
      address?: string;
      providerId?: string;
      providerName?: string;
      notes?: string;
    },
    actor?: ProviderActorContext
  ): { success: boolean; vendor?: LoadVendor; error?: string } {
    const auth = assertVendorAdminAccess(actor);
    if (!auth.ok) return { success: false, error: auth.error };

    const name = (data.vendorName || '').trim();
    const phone = (data.phone || '').trim();
    if (!name) return { success: false, error: 'Vendor name is required.' };
    if (!phone) return { success: false, error: 'Vendor phone is required.' };

    const seq = this.vendors.length + 1;
    const id = `ELV-${String(seq).padStart(3, '0')}`;
    const now = new Date().toISOString();

    const vendor: LoadVendor = {
      id,
      vendorId: id,
      vendorName: name,
      phone,
      branchId: data.branchId && data.branchId !== 'ALL' ? data.branchId : undefined,
      address: data.address?.trim() || undefined,
      providerId: data.providerId?.trim() || undefined,
      providerName: data.providerName?.trim() || undefined,
      status: 'ACTIVE',
      notes: data.notes?.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    };

    this.vendors.unshift(vendor);
    this.notify();
    return { success: true, vendor };
  }

  updateVendor(
    id: string,
    patch: {
      vendorName?: string;
      phone?: string;
      branchId?: string;
      address?: string;
      providerId?: string;
      providerName?: string;
      status?: 'ACTIVE' | 'INACTIVE';
      notes?: string;
    },
    actor?: ProviderActorContext
  ): { success: boolean; vendor?: LoadVendor; error?: string } {
    const auth = assertVendorAdminAccess(actor);
    if (!auth.ok) return { success: false, error: auth.error };

    const v = this.getVendorById(id);
    if (!v) return { success: false, error: `Vendor "${id}" not found.` };

    if (patch.vendorName !== undefined) {
      const n = patch.vendorName.trim();
      if (!n) return { success: false, error: 'Vendor name cannot be empty.' };
      v.vendorName = n;
    }
    if (patch.phone !== undefined) v.phone = patch.phone.trim();
    if (patch.branchId !== undefined) v.branchId = patch.branchId && patch.branchId !== 'ALL' ? patch.branchId : undefined;
    if (patch.address !== undefined) v.address = patch.address.trim() || undefined;
    if (patch.providerId !== undefined) v.providerId = patch.providerId.trim() || undefined;
    if (patch.providerName !== undefined) v.providerName = patch.providerName.trim() || undefined;
    if (patch.status !== undefined) v.status = patch.status;
    if (patch.notes !== undefined) v.notes = patch.notes.trim() || undefined;
    v.updatedAt = new Date().toISOString();

    this.notify();
    return { success: true, vendor: v };
  }

  toggleVendorStatus(
    id: string,
    actor?: ProviderActorContext
  ): { success: boolean; vendor?: LoadVendor; error?: string } {
    const auth = assertVendorAdminAccess(actor);
    if (!auth.ok) return { success: false, error: auth.error };

    const v = this.getVendorById(id);
    if (!v) return { success: false, error: `Vendor "${id}" not found.` };
    v.status = v.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    v.updatedAt = new Date().toISOString();
    this.notify();
    return { success: true, vendor: v };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(LOAD_VENDORS_STORAGE_KEY, this.vendors);
    this.listeners.forEach((l) => l());
  }
}

export const loadVendorMockService = new LoadVendorMockService();
