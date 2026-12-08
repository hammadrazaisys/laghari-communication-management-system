/**
 * Customer Ledger & Receivable Accounting Service (Accounting & Reporting V2)
 * Laghari Communication Management System
 *
 * Canonical Rules:
 * - Customer Ledger is append-only and branch-scoped (customerId + branchId).
 * - Posted sales invoices create SALE_INVOICE debit (+grandTotal).
 * - Initial POS payments and later Collect Payment receipts create PAYMENT_RECEIVED credit (+appliedAmount).
 * - Later payments reduce customer receivable ONLY and NEVER generate new sales revenue.
 * - Branch customer receivables = sum of positive customer balances in that branch.
 * - Company customer receivables = sum across all branches.
 */

import {
  CustomerLedgerEntry,
  CustomerLedgerEntryType,
} from '../../types/sales';
import { branchMockService } from '../branch/branchMockService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const CUSTOMER_LEDGER_STORAGE_KEY = 'lc_store_customer_ledger';

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export interface AddCustomerLedgerEntryParams {
  customerId: string;
  customerName: string;
  branchId: string;
  entryType: CustomerLedgerEntryType;
  sourceType?: string;
  sourceId?: string;
  referenceId: string;
  referenceNo: string;
  reference?: string;
  description: string;
  debit?: number;
  credit?: number;
  debitAmount?: number;
  creditAmount?: number;
  actorUserId: string;
  actorUserName: string;
  timestamp?: string;
  notes?: string;
}

class CustomerLedgerMockService {
  private entries: CustomerLedgerEntry[] = loadPersistedData<CustomerLedgerEntry[]>(
    CUSTOMER_LEDGER_STORAGE_KEY,
    []
  );
  private listeners: Set<() => void> = new Set();
  private sequence = this.entries.length;

  constructor() {
    // Starts clean for new installations
  }

  _hydrateForTests(seedEntries?: CustomerLedgerEntry[]): void {
    this.entries = [];
    this.sequence = 0;
    if (seedEntries) {
      this.entries = seedEntries.map((e) => ({ ...e }));
      this.sequence = this.entries.length;
    } else {
      this.seedInitialEntries();
    }
    this.listeners.forEach((l) => l());
  }

  private seedInitialEntries() {
    // Seed entries matching initial seed invoices (INV-MAIN-000001 and INV-MAIN-000002)
    // Both were fully paid on posting so net closing receivable balance starts at 0.
    this.addEntry({
      customerId: 'CUST-0001',
      customerName: 'Zohaib Ali',
      branchId: 'BR-001',
      entryType: 'SALE_INVOICE',
      referenceId: 'INV-SEED-001',
      referenceNo: 'INV-MAIN-000001',
      description: 'Invoice INV-MAIN-000001',
      debit: 2000,
      credit: 0,
      actorUserId: 'USR-SL-001',
      actorUserName: 'Tariq Mahmood',
      timestamp: '2026-10-01T10:30:00.000Z',
    });
    this.addEntry({
      customerId: 'CUST-0001',
      customerName: 'Zohaib Ali',
      branchId: 'BR-001',
      entryType: 'PAYMENT_RECEIVED',
      referenceId: 'PMT-SEED-001',
      referenceNo: 'INV-MAIN-000001',
      description: 'Payment received (CASH) for INV-MAIN-000001',
      debit: 0,
      credit: 2000,
      actorUserId: 'USR-SL-001',
      actorUserName: 'Tariq Mahmood',
      timestamp: '2026-10-01T10:30:01.000Z',
    });

    this.addEntry({
      customerId: 'CUST-0002',
      customerName: 'Saad Khan',
      branchId: 'BR-001',
      entryType: 'SALE_INVOICE',
      referenceId: 'INV-SEED-002',
      referenceNo: 'INV-MAIN-000002',
      description: 'Invoice INV-MAIN-000002',
      debit: 52000,
      credit: 0,
      actorUserId: 'USR-SL-001',
      actorUserName: 'Tariq Mahmood',
      timestamp: '2026-10-01T11:45:00.000Z',
    });
    this.addEntry({
      customerId: 'CUST-0002',
      customerName: 'Saad Khan',
      branchId: 'BR-001',
      entryType: 'PAYMENT_RECEIVED',
      referenceId: 'PMT-SEED-002',
      referenceNo: 'INV-MAIN-000002',
      description: 'Payment received (JAZZCASH) for INV-MAIN-000002',
      debit: 0,
      credit: 52000,
      actorUserId: 'USR-SL-001',
      actorUserName: 'Tariq Mahmood',
      timestamp: '2026-10-01T11:45:01.000Z',
    });
  }

  addEntry(params: AddCustomerLedgerEntryParams): CustomerLedgerEntry {
    if (!params.customerId) {
      throw new Error('Customer ledger entry requires a valid customerId.');
    }
    if (!params.branchId) {
      throw new Error('Customer ledger entry requires a valid branchId.');
    }

    const debit = Math.max(0, roundMoney(params.debitAmount ?? params.debit ?? 0));
    const credit = Math.max(0, roundMoney(params.creditAmount ?? params.credit ?? 0));
    const currentBalance = this.getCustomerBalance(params.customerId, params.branchId);
    const nextBalance = roundMoney(currentBalance + debit - credit);

    this.sequence += 1;
    const entry: CustomerLedgerEntry = {
      id: `CLED-${this.sequence.toString().padStart(5, '0')}`,
      customerId: params.customerId,
      customerName: params.customerName,
      branchId: params.branchId,
      timestamp: params.timestamp || new Date().toISOString(),
      entryType: params.entryType,
      sourceType: params.sourceType || params.entryType,
      sourceId: params.sourceId || params.referenceId,
      referenceId: params.referenceId,
      referenceNo: params.referenceNo,
      reference: params.reference || params.referenceNo,
      description: params.description,
      debit,
      credit,
      debitAmount: debit,
      creditAmount: credit,
      runningBalance: nextBalance,
      actorUserId: params.actorUserId,
      actorUserName: params.actorUserName,
      notes: params.notes,
    };

    this.entries.push(entry);
    this.notify();
    return entry;
  }

  recordOpeningReceivable(params: {
    customerId: string;
    customerName: string;
    branchId: string;
    amount: number;
    actorUserId: string;
    actorUserName: string;
    referenceNo?: string;
    notes?: string;
  }): CustomerLedgerEntry {
    const amount = roundMoney(params.amount);
    if (amount <= 0) {
      throw new Error('Opening receivable amount must be greater than 0.');
    }
    return this.addEntry({
      customerId: params.customerId,
      customerName: params.customerName,
      branchId: params.branchId,
      entryType: 'OPENING_RECEIVABLE',
      referenceId: `OPEN-${params.customerId}-${params.branchId}`,
      referenceNo: params.referenceNo || 'OPENING-BAL',
      description: 'Opening customer receivable',
      debit: amount,
      credit: 0,
      actorUserId: params.actorUserId,
      actorUserName: params.actorUserName,
      notes: params.notes,
    });
  }

  recordApprovedAdjustment(params: {
    customerId: string;
    customerName: string;
    branchId: string;
    delta: number; // >0 debit receivable, <0 credit reduction
    referenceNo: string;
    reason: string;
    actorUserId: string;
    actorUserName: string;
  }): CustomerLedgerEntry {
    const delta = roundMoney(params.delta);
    if (delta === 0) {
      throw new Error('Adjustment amount cannot be zero.');
    }
    return this.addEntry({
      customerId: params.customerId,
      customerName: params.customerName,
      branchId: params.branchId,
      entryType: 'APPROVED_ADJUSTMENT',
      referenceId: `CADJ-${Date.now()}`,
      referenceNo: params.referenceNo,
      description: `Adjustment: ${params.reason}`,
      debit: delta > 0 ? delta : 0,
      credit: delta < 0 ? Math.abs(delta) : 0,
      actorUserId: params.actorUserId,
      actorUserName: params.actorUserName,
      notes: params.reason,
    });
  }

  recordCustomerAdvance(params: {
    customerId: string;
    customerName: string;
    branchId: string;
    amount: number;
    referenceId: string;
    referenceNo: string;
    actorUserId: string;
    actorUserName: string;
    timestamp?: string;
    notes?: string;
  }): CustomerLedgerEntry {
    const amount = roundMoney(params.amount);
    if (amount <= 0) {
      throw new Error('Customer advance amount must be greater than zero.');
    }
    return this.addEntry({
      customerId: params.customerId,
      customerName: params.customerName,
      branchId: params.branchId,
      entryType: 'CUSTOMER_ADVANCE',
      referenceId: params.referenceId,
      referenceNo: params.referenceNo,
      description: `Customer advance received (${params.referenceNo})`,
      debit: 0,
      credit: amount,
      actorUserId: params.actorUserId,
      actorUserName: params.actorUserName,
      timestamp: params.timestamp,
      notes: params.notes,
    });
  }

  /**
   * Chronological (oldest first) ledger entries for running balance readability,
   * or newest-first when specified. Default returns chronological ascending.
   */
  getEntriesForCustomer(customerId: string, branchId?: string): CustomerLedgerEntry[] {
    return this.entries
      .filter(
        (e) =>
          e.customerId === customerId &&
          (!branchId || branchId === 'ALL' || e.branchId === branchId)
      )
      .sort((a, b) => {
        const diff = new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime();
        return diff !== 0 ? diff : a.id.localeCompare(b.id);
      });
  }

  getCustomerBalance(customerId: string, branchId?: string): number {
    if (!customerId) return 0;
    const filtered = this.entries.filter(
      (e) =>
        e.customerId === customerId &&
        (!branchId || branchId === 'ALL' || e.branchId === branchId)
    );
    const total = filtered.reduce((sum, e) => sum + e.debit - e.credit, 0);
    return roundMoney(total);
  }

  /**
   * Canonical Branch Customer Receivables:
   * Sum of positive customer balances in the given branch.
   */
  getBranchCustomerReceivables(branchId: string): number {
    if (!branchId || branchId === 'ALL') {
      return this.getCompanyCustomerReceivables();
    }
    const perCustomer = new Map<string, number>();
    for (const entry of this.entries) {
      if (entry.branchId !== branchId) continue;
      const prev = perCustomer.get(entry.customerId) || 0;
      perCustomer.set(entry.customerId, roundMoney(prev + entry.debit - entry.credit));
    }
    let total = 0;
    for (const bal of perCustomer.values()) {
      if (bal > 0) total = roundMoney(total + bal);
    }
    return total;
  }

  /**
   * Canonical Company Customer Receivables:
   * Sum of Branch Customer Receivables across all branches.
   */
  getCompanyCustomerReceivables(): number {
    const branchIds = new Set<string>(
      branchMockService.getBranches().map((b) => b.id)
    );
    for (const entry of this.entries) {
      branchIds.add(entry.branchId);
    }
    let total = 0;
    for (const branchId of branchIds) {
      total = roundMoney(total + this.getBranchCustomerReceivables(branchId));
    }
    return total;
  }

  hasActivity(customerId: string): boolean {
    return this.entries.some((e) => e.customerId === customerId);
  }

  getAllEntries(): CustomerLedgerEntry[] {
    return [...this.entries];
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(CUSTOMER_LEDGER_STORAGE_KEY, this.entries);
    this.listeners.forEach((l) => l());
  }
}

export const customerLedgerMockService = new CustomerLedgerMockService();
