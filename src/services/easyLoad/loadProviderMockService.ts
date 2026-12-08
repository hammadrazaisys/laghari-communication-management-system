/**
 * Easy Load Telecom Provider / Network Master Service
 * Configurable networks: Jazz, Telenor, Zong, Ufone, Other, plus user-added providers.
 * Only SUPER_ADMIN / ADMIN may create, edit, or toggle provider status.
 */

import { userMockService } from '../user/userMockService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const LOAD_PROVIDERS_STORAGE_KEY = 'lc_store_load_providers';

export interface LoadProvider {
  id: string;
  providerId: string;
  name: string;
  providerName: string;
  providerCode: string;
  prefixRegex?: string;
  defaultCommissionRate?: number; // e.g. 0.015 for 1.5%
  supportsLoad: boolean;
  supportsPackages: boolean;
  status: 'ACTIVE' | 'INACTIVE';
  notes?: string;
  color: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProviderActorContext {
  actorUserId?: string;
  actorRole?: string;
}

function assertProviderAdminAccess(actor?: ProviderActorContext): { ok: boolean; error?: string } {
  if (!actor) return { ok: true };
  if (actor.actorUserId) {
    const user = userMockService.getUserById(actor.actorUserId);
    if (!user) {
      return { ok: false, error: `Unknown operator "${actor.actorUserId}".` };
    }
    if (user.status !== 'ACTIVE') {
      return { ok: false, error: `Inactive operator "${user.fullName}" cannot manage providers.` };
    }
    if (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN') {
      return {
        ok: false,
        error: `Unauthorized role: ${user.role} cannot create or modify Easy Load providers.`,
      };
    }
    return { ok: true };
  }
  if (actor.actorRole) {
    const r = actor.actorRole.toUpperCase();
    if (r !== 'SUPER_ADMIN' && r !== 'ADMIN') {
      return {
        ok: false,
        error: `Unauthorized role: ${r} cannot create or modify Easy Load providers.`,
      };
    }
  }
  return { ok: true };
}

class LoadProviderMockService {
  private providers: LoadProvider[] = loadPersistedData<LoadProvider[]>(
    LOAD_PROVIDERS_STORAGE_KEY,
    []
  );

  _hydrateForTests(seedProviders: LoadProvider[]): void {
    this.providers = seedProviders.map((p) => ({ ...p }));
    this.listeners.forEach((l) => l());
  }

  private listeners: Set<() => void> = new Set();

  getProviders(): LoadProvider[] {
    return [...this.providers];
  }

  getActiveProviders(): LoadProvider[] {
    return this.providers.filter((p) => p.status === 'ACTIVE');
  }

  getProviderById(id: string): LoadProvider | undefined {
    if (!id) return undefined;
    const key = id.trim().toLowerCase();
    return this.providers.find(
      (p) =>
        p.id.toLowerCase() === key ||
        p.providerCode.toLowerCase() === key ||
        p.name.toLowerCase() === key
    );
  }

  detectProviderFromMobile(mobile: string): LoadProvider | undefined {
    const clean = mobile.replace(/[^0-9]/g, '');
    return this.getActiveProviders().find((p) => {
      if (!p.prefixRegex) return false;
      return new RegExp(p.prefixRegex).test(clean);
    });
  }

  createProvider(
    data: {
      name: string;
      providerCode?: string;
      prefixRegex?: string;
      defaultCommissionRate?: number;
      supportsLoad?: boolean;
      supportsPackages?: boolean;
      notes?: string;
    },
    actor?: ProviderActorContext
  ): { success: boolean; provider?: LoadProvider; error?: string } {
    const auth = assertProviderAdminAccess(actor);
    if (!auth.ok) return { success: false, error: auth.error };

    const cleanName = (data.name || '').trim();
    if (!cleanName) {
      return { success: false, error: 'Provider name is required.' };
    }

    const code = (data.providerCode || cleanName)
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');

    if (!code) {
      return { success: false, error: 'Valid provider code is required.' };
    }

    const duplicate = this.providers.find(
      (p) =>
        p.providerCode.toUpperCase() === code ||
        p.name.toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      return {
        success: false,
        error: `Provider "${cleanName}" (${code}) already exists.`,
      };
    }

    const id = `PROV-${code}`;
    const now = new Date().toISOString();
    const newP: LoadProvider = {
      id,
      providerId: id,
      name: cleanName,
      providerName: cleanName,
      providerCode: code,
      prefixRegex: data.prefixRegex?.trim() || undefined,
      defaultCommissionRate: Number(data.defaultCommissionRate) || 0,
      supportsLoad: data.supportsLoad !== undefined ? data.supportsLoad : true,
      supportsPackages: data.supportsPackages !== undefined ? data.supportsPackages : true,
      status: 'ACTIVE',
      notes: data.notes?.trim() || undefined,
      color: 'bg-slate-50 text-slate-700 border-slate-200',
      createdAt: now,
      updatedAt: now,
    };

    this.providers.push(newP);
    this.notify();
    return { success: true, provider: newP };
  }

  /**
   * Backward-compatible addProvider helper. Throws on duplicate/unauthorized actor.
   */
  addProvider(
    data: {
      name: string;
      providerCode?: string;
      prefixRegex?: string;
      defaultCommissionRate?: number;
      supportsLoad?: boolean;
      supportsPackages?: boolean;
      notes?: string;
    },
    actor?: ProviderActorContext
  ): LoadProvider {
    const res = this.createProvider(data, actor);
    if (!res.success || !res.provider) {
      throw new Error(res.error || 'Failed to add provider.');
    }
    return res.provider;
  }

  updateProvider(
    id: string,
    patch: {
      name?: string;
      providerCode?: string;
      prefixRegex?: string;
      defaultCommissionRate?: number;
      supportsLoad?: boolean;
      supportsPackages?: boolean;
      status?: 'ACTIVE' | 'INACTIVE';
      notes?: string;
    },
    actor?: ProviderActorContext
  ): { success: boolean; provider?: LoadProvider; error?: string } {
    const auth = assertProviderAdminAccess(actor);
    if (!auth.ok) return { success: false, error: auth.error };

    const p = this.providers.find((item) => item.id === id);
    if (!p) {
      return { success: false, error: `Provider "${id}" not found.` };
    }

    if (patch.name !== undefined) {
      const cleanName = patch.name.trim();
      if (!cleanName) return { success: false, error: 'Provider name cannot be empty.' };
      p.name = cleanName;
      p.providerName = cleanName;
    }
    if (patch.providerCode !== undefined) {
      const cleanCode = patch.providerCode.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '');
      if (!cleanCode) return { success: false, error: 'Provider code cannot be empty.' };
      p.providerCode = cleanCode;
    }
    if (patch.prefixRegex !== undefined) p.prefixRegex = patch.prefixRegex.trim() || undefined;
    if (patch.defaultCommissionRate !== undefined) {
      p.defaultCommissionRate = Number(patch.defaultCommissionRate) || 0;
    }
    if (patch.supportsLoad !== undefined) p.supportsLoad = patch.supportsLoad;
    if (patch.supportsPackages !== undefined) p.supportsPackages = patch.supportsPackages;
    if (patch.status !== undefined) p.status = patch.status;
    if (patch.notes !== undefined) p.notes = patch.notes.trim() || undefined;
    p.updatedAt = new Date().toISOString();

    this.notify();
    return { success: true, provider: p };
  }

  toggleProviderStatus(
    id: string,
    actor?: ProviderActorContext
  ): { success: boolean; provider?: LoadProvider; error?: string } {
    const auth = assertProviderAdminAccess(actor);
    if (!auth.ok) return { success: false, error: auth.error };

    const p = this.providers.find((item) => item.id === id);
    if (!p) {
      return { success: false, error: `Provider "${id}" not found.` };
    }
    p.status = p.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    p.updatedAt = new Date().toISOString();
    this.notify();
    return { success: true, provider: p };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(LOAD_PROVIDERS_STORAGE_KEY, this.providers);
    this.listeners.forEach((l) => l());
  }
}

export const loadProviderMockService = new LoadProviderMockService();
