/**
 * Branch-Aware Invoice Numbering Service
 * Laghari Communication Management System
 */

import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';
import { branchMockService } from '../branch/branchMockService';

const INVOICE_NUMBERS_KEY = 'lc_store_invoice_numbers';

interface InvoiceNumberState {
  sequenceMap: Record<string, number>;
  receiptSequenceMap: Record<string, number>;
}

class InvoiceNumberService {
  private sequenceMap: Record<string, number> = {};
  private receiptSequenceMap: Record<string, number> = {};
  private branchCodeMap: Record<string, string> = {
    ALL: 'CORP',
  };

  constructor() {
    const persisted = loadPersistedData<InvoiceNumberState>(INVOICE_NUMBERS_KEY, {
      sequenceMap: {},
      receiptSequenceMap: {},
    });
    this.sequenceMap = persisted.sequenceMap || {};
    this.receiptSequenceMap = persisted.receiptSequenceMap || {};
  }

  private persist(): void {
    savePersistedData(INVOICE_NUMBERS_KEY, {
      sequenceMap: this.sequenceMap,
      receiptSequenceMap: this.receiptSequenceMap,
    });
  }

  private resolveBranchCode(branchId: string): string {
    if (this.branchCodeMap[branchId]) return this.branchCodeMap[branchId];
    const branch = branchMockService.getBranchById(branchId);
    if (branch?.code) return branch.code.toUpperCase();
    return branchId ? branchId.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 6) || 'BR' : 'BR';
  }

  _hydrateForTests(): void {
    this.sequenceMap = { 'BR-001': 100, 'BR-002': 50, 'BR-003': 20, GLOBAL: 100 };
    this.receiptSequenceMap = { 'BR-001': 100, 'BR-002': 50, 'BR-003': 20, GLOBAL: 100 };
    this.branchCodeMap = {
      'BR-001': 'MAIN',
      'BR-002': 'NRTH',
      'BR-003': 'AIRP',
      ALL: 'CORP',
    };
  }

  generateInvoiceNumber(branchId: string): string {
    const key = branchId || 'GLOBAL';
    const current = (this.sequenceMap[key] || 0) + 1;
    this.sequenceMap[key] = current;
    this.persist();

    const branchCode = this.resolveBranchCode(key);
    return `INV-${branchCode}-${String(current).padStart(6, '0')}`;
  }

  generateReturnNumber(branchId: string): string {
    const key = branchId || 'GLOBAL';
    const current = (this.sequenceMap[key] || 0) + 1;
    this.sequenceMap[key] = current;
    this.persist();
    const branchCode = this.resolveBranchCode(key);
    return `SRET-${branchCode}-${String(current).padStart(6, '0')}`;
  }

  generateReceiptNumber(branchId: string): string {
    const key = branchId || 'GLOBAL';
    const current = (this.receiptSequenceMap[key] || 0) + 1;
    this.receiptSequenceMap[key] = current;
    this.persist();
    const branchCode = this.resolveBranchCode(key);
    return `RCPT-${branchCode}-${String(current).padStart(6, '0')}`;
  }
}

export const invoiceNumberService = new InvoiceNumberService();
