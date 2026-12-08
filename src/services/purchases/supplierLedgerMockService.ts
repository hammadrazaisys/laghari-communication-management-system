/**
 * Canonical Supplier Ledger Mock Service
 * Laghari Communication Management System
 *
 * Rules:
 * Positive Balance = Supplier Payable (Liability we owe to supplier)
 * Negative Balance = Supplier Advance (Pre-payment / Supplier owes us)
 *
 * Debit: Decreases payable (e.g. Payments to supplier, Purchase Returns)
 * Credit: Increases payable (e.g. Credit purchases)
 *
 * Running Balance = Previous Balance + Credit - Debit
 */

import { SupplierLedgerEntry, SupplierLedgerEntryType, SupplierBalanceType } from '../../types/purchases';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const SUPPLIER_LEDGER_KEY = 'lc_store_supplier_ledger';

class SupplierLedgerMockService {
  private entries: SupplierLedgerEntry[] = loadPersistedData<SupplierLedgerEntry[]>(
    SUPPLIER_LEDGER_KEY,
    []
  );

  _hydrateForTests(seedEntries: SupplierLedgerEntry[]): void {
    this.entries = seedEntries.map((e) => ({ ...e }));
    this.listeners.forEach((l) => l());
  }

  private listeners: (() => void)[] = [];

  subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    savePersistedData(SUPPLIER_LEDGER_KEY, this.entries);
    this.listeners.forEach((l) => l());
  }

  hasActivity(supplierId: string): boolean {
    return this.entries.some((e) => e.supplierId === supplierId);
  }

  getAllEntries(): SupplierLedgerEntry[] {
    return [...this.entries].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  getEntriesForSupplier(supplierId: string, branchId?: string): SupplierLedgerEntry[] {
    return this.entries
      .filter((e) => {
        const matchSupplier = e.supplierId === supplierId;
        const matchBranch = !branchId || branchId === 'ALL' || e.branchId === branchId;
        return matchSupplier && matchBranch;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  getSupplierBalance(supplierId: string, branchId?: string): number {
    if (branchId && branchId !== 'ALL') {
      const supplierEntries = this.entries
        .filter((e) => e.supplierId === supplierId && e.branchId === branchId);
      if (supplierEntries.length === 0) return 0;
      const net = supplierEntries.reduce((sum, e) => sum + (e.credit || 0) - (e.debit || 0), 0);
      return Math.round(net * 100) / 100;
    }

    // Consolidated balance across all distinct branches for this supplier
    const branchIds = Array.from(
      new Set(this.entries.filter((e) => e.supplierId === supplierId).map((e) => e.branchId))
    );
    if (branchIds.length === 0) return 0;
    return Math.round(
      branchIds.reduce((sum, bId) => sum + this.getSupplierBalance(supplierId, bId), 0) * 100
    ) / 100;
  }

  /**
   * Branch-isolated Supplier Payable total.
   * For branchId === 'ALL', sums max(0, balance) per (supplierId, branchId) pair so an advance
   * in one branch NEVER hides or nets off payable owed in another branch.
   */
  getTotalOutstandingPayable(branchId = 'ALL'): number {
    if (branchId && branchId !== 'ALL') {
      const supplierIds = Array.from(
        new Set(this.entries.filter((e) => e.branchId === branchId).map((e) => e.supplierId))
      );
      return Math.round(
        supplierIds.reduce((sum, id) => {
          const bal = this.getSupplierBalance(id, branchId);
          return bal > 0 ? sum + bal : sum;
        }, 0) * 100
      ) / 100;
    }

    const pairs = new Set(this.entries.map((e) => `${e.supplierId}::${e.branchId}`));
    let totalPayable = 0;
    for (const key of pairs) {
      const [sId, bId] = key.split('::');
      const bal = this.getSupplierBalance(sId, bId);
      if (bal > 0) totalPayable += bal;
    }
    return Math.round(totalPayable * 100) / 100;
  }

  /**
   * Branch-isolated Supplier Advances total.
   * For branchId === 'ALL', sums max(0, -balance) per (supplierId, branchId) pair.
   */
  getTotalAdvances(branchId = 'ALL'): number {
    if (branchId && branchId !== 'ALL') {
      const supplierIds = Array.from(
        new Set(this.entries.filter((e) => e.branchId === branchId).map((e) => e.supplierId))
      );
      return Math.round(
        supplierIds.reduce((sum, id) => {
          const bal = this.getSupplierBalance(id, branchId);
          return bal < 0 ? sum + Math.abs(bal) : sum;
        }, 0) * 100
      ) / 100;
    }

    const pairs = new Set(this.entries.map((e) => `${e.supplierId}::${e.branchId}`));
    let totalAdvance = 0;
    for (const key of pairs) {
      const [sId, bId] = key.split('::');
      const bal = this.getSupplierBalance(sId, bId);
      if (bal < 0) totalAdvance += Math.abs(bal);
    }
    return Math.round(totalAdvance * 100) / 100;
  }

  recordOpeningBalance(
    supplierId: string,
    amount: number,
    balanceType: SupplierBalanceType,
    authorName = 'Super Admin',
    branchId = 'BR-001'
  ): SupplierLedgerEntry {
    const debit = balanceType === 'ADVANCE' ? amount : 0;
    const credit = balanceType === 'PAYABLE' ? amount : 0;
    const currentBalance = this.getSupplierBalance(supplierId, branchId);
    const runningBalance = currentBalance + credit - debit;

    const entry: SupplierLedgerEntry = {
      id: `SLEDG-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`,
      supplierId,
      entryType: 'OPENING_BALANCE',
      reference: `OPN-${supplierId}`,
      debit,
      credit,
      runningBalance,
      branchId,
      userId: 'usr-admin',
      userName: authorName,
      createdAt: new Date().toISOString(),
      notes: `Opening balance registered as ${balanceType}`,
    };

    this.entries.push(entry);
    this.notify();
    return entry;
  }

  addEntry(
    data: Omit<SupplierLedgerEntry, 'id' | 'createdAt' | 'runningBalance'>
  ): SupplierLedgerEntry {
    const currentBalance = this.getSupplierBalance(data.supplierId, data.branchId);
    const newRunningBalance = currentBalance + (data.credit || 0) - (data.debit || 0);

    const newEntry: SupplierLedgerEntry = {
      ...data,
      id: `SLEDG-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`,
      runningBalance: newRunningBalance,
      createdAt: new Date().toISOString(),
    };

    this.entries.push(newEntry);
    this.notify();
    return newEntry;
  }

  addManualAdjustment(
    supplierId: string,
    adjustmentType: 'DEBIT' | 'CREDIT',
    amount: number,
    reason: string,
    branchId = 'BR-001',
    userId = 'Super Admin',
    userName = 'Super Admin'
  ): SupplierLedgerEntry {
    if (amount <= 0) {
      throw new Error('Adjustment amount must be greater than zero.');
    }
    if (!reason.trim()) {
      throw new Error('Adjustment reason is required.');
    }

    const debit = adjustmentType === 'DEBIT' ? amount : 0;
    const credit = adjustmentType === 'CREDIT' ? amount : 0;
    const entryType: SupplierLedgerEntryType =
      adjustmentType === 'DEBIT' ? 'ADJUSTMENT_DEBIT' : 'ADJUSTMENT_CREDIT';

    return this.addEntry({
      supplierId,
      entryType,
      reference: `ADJ-${Date.now().toString().slice(-6)}`,
      debit,
      credit,
      branchId,
      userId,
      userName,
      notes: reason.trim(),
    });
  }
}

export const supplierLedgerMockService = new SupplierLedgerMockService();
