import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const COUNTERS_STORAGE_KEY = 'lc_store_counters';

export interface Counter {
  id: string;
  name: string;
  code: string;
  branchId: string;
  branchName: string;
  assignedCashierId?: string;
  assignedCashierName?: string;
  status: 'ACTIVE' | 'INACTIVE';
  notes?: string;
  createdAt: string;
}

export interface CounterFormData {
  name: string;
  code: string;
  branchId: string;
  assignedCashierId?: string;
  assignedCashierName?: string;
  status: 'ACTIVE' | 'INACTIVE';
  notes?: string;
}

class CounterMockService {
  private counters: Counter[];
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.counters = loadPersistedData<Counter[]>(COUNTERS_STORAGE_KEY, []);
  }

  _hydrateForTests(seedCounters: Counter[]): void {
    this.counters = seedCounters.map((c) => ({ ...c }));
    this.listeners.forEach((l) => l());
  }

  getCounters(branchId?: string | 'ALL'): Counter[] {
    if (!branchId || branchId === 'ALL') {
      return [...this.counters];
    }
    return this.counters.filter((c) => c.branchId === branchId);
  }

  getCounterById(id: string): Counter | undefined {
    return this.counters.find((c) => c.id === id);
  }

  addCounter(data: CounterFormData, branchNameMap: Record<string, string>): { success: boolean; counter?: Counter; error?: string } {
    if (!data.name.trim()) return { success: false, error: 'Counter Name is required.' };
    if (!data.code.trim()) return { success: false, error: 'Counter Code is required.' };
    if (!data.branchId) return { success: false, error: 'Branch is required.' };

    const newId = `CTR-${(this.counters.length + 1).toString().padStart(3, '0')}`;
    const newCounter: Counter = {
      id: newId,
      name: data.name.trim(),
      code: data.code.trim().toUpperCase(),
      branchId: data.branchId,
      branchName: branchNameMap[data.branchId] || 'Branch',
      assignedCashierId: data.assignedCashierId || undefined,
      assignedCashierName: data.assignedCashierName?.trim() || undefined,
      status: data.status || 'ACTIVE',
      notes: data.notes?.trim() || '',
      createdAt: new Date().toISOString().split('T')[0],
    };

    this.counters.push(newCounter);
    this.notify();
    return { success: true, counter: newCounter };
  }

  updateCounter(id: string, data: Partial<CounterFormData>, branchNameMap?: Record<string, string>): { success: boolean; counter?: Counter; error?: string } {
    const idx = this.counters.findIndex((c) => c.id === id);
    if (idx === -1) return { success: false, error: 'Counter not found.' };

    const existing = this.counters[idx];
    const updated: Counter = {
      ...existing,
      ...data,
      name: data.name ? data.name.trim() : existing.name,
      code: data.code ? data.code.trim().toUpperCase() : existing.code,
      branchName: data.branchId && branchNameMap ? branchNameMap[data.branchId] : existing.branchName,
    };

    this.counters[idx] = updated;
    this.notify();
    return { success: true, counter: updated };
  }

  toggleCounterStatus(id: string): { success: boolean; error?: string } {
    const counter = this.counters.find((c) => c.id === id);
    if (!counter) return { success: false, error: 'Counter not found.' };
    counter.status = counter.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    this.notify();
    return { success: true };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(COUNTERS_STORAGE_KEY, this.counters);
    this.listeners.forEach((l) => l());
  }
}

export const counterMockService = new CounterMockService();
