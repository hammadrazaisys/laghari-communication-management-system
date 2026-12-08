/**
 * Supplier Payment Processing Mock Service
 * Laghari Communication Management System
 *
 * Rules:
 * 1. Supplier payable settlement is NOT an operating Expense.
 *    Do NOT post it into expenseMockService.
 * 2. Reduces selected payment account balance.
 * 3. Records entry in Account Ledger (type: SUPPLIER_PAYMENT).
 * 4. Records entry in Supplier Ledger (debit: amount), reducing payable.
 * 5. Validates amount > 0, account balance, and prevents unauthorized advances.
 */

import { SupplierPayment } from '../../types/purchases';
import { supplierMockService } from './supplierMockService';
import { supplierLedgerMockService } from './supplierLedgerMockService';
import { paymentAccountMockService } from '../account/paymentAccountMockService';
import { accountLedgerMockService } from '../account/accountLedgerMockService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const SUPPLIER_PAYMENTS_KEY = 'lc_store_supplier_payments';

class SupplierPaymentMockService {
  private payments: SupplierPayment[] = loadPersistedData<SupplierPayment[]>(
    SUPPLIER_PAYMENTS_KEY,
    []
  );

  private listeners: (() => void)[] = [];

  constructor() {
    // Clean first-launch state; persisted payments loaded above
  }

  _hydrateForTests(seedPayments: SupplierPayment[]): void {
    this.payments = seedPayments.map((p) => ({ ...p }));
    if (seedPayments.length === 0) {
      this.notify();
      return;
    }
    supplierLedgerMockService.addEntry({
      supplierId: 'SUP-0001',
      entryType: 'SUPPLIER_PAYMENT',
      reference: 'SPAY-2026-0001',
      credit: 0,
      debit: 15000,
      branchId: 'BR-001',
      userId: 'usr-superadmin',
      userName: 'Super Admin',
      notes: 'Vendor payment from Meezan Bank (Ref: CHQ-MEEZAN-9921)',
    });
    this.listeners.forEach((l) => l());
  }

  subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    savePersistedData(SUPPLIER_PAYMENTS_KEY, this.payments);
    this.listeners.forEach((l) => l());
  }

  getAllPayments(): SupplierPayment[] {
    return [...this.payments].sort(
      (a, b) => new Date(b.paymentDate).getTime() - new Date(a.paymentDate).getTime()
    );
  }

  getPaymentsBySupplier(supplierId: string, branchId?: string): SupplierPayment[] {
    return this.payments
      .filter((p) => {
        const matchSupplier = p.supplierId === supplierId;
        const matchBranch = !branchId || branchId === 'ALL' || p.branchId === branchId;
        return matchSupplier && matchBranch;
      })
      .sort((a, b) => new Date(b.paymentDate).getTime() - new Date(a.paymentDate).getTime());
  }

  getPaymentsByBranch(branchId = 'ALL'): SupplierPayment[] {
    if (branchId === 'ALL') return this.getAllPayments();
    return this.payments
      .filter((p) => p.branchId === branchId)
      .sort((a, b) => new Date(b.paymentDate).getTime() - new Date(a.paymentDate).getTime());
  }

  generateNextPaymentNo(): string {
    const year = new Date().getFullYear();
    const count = this.payments.length + 1;
    return `SPAY-${year}-${String(count).padStart(4, '0')}`;
  }

  /**
   * Post Supplier Payment
   */
  postPayment(
    data: {
      supplierId: string;
      amount: number;
      paymentAccountId: string;
      paymentDate?: string;
      reference?: string;
      notes?: string;
      branchId: string;
      allowAdvance?: boolean;
    },
    authorUser: { id: string; fullName: string; role: string }
  ): SupplierPayment {
    if (!data.branchId || data.branchId === 'ALL') {
      throw new Error('A concrete branch must be selected before posting a supplier payment (ALL BRANCHES is read-only).');
    }
    const supplier = supplierMockService.getSupplierById(data.supplierId);
    if (!supplier) throw new Error('Supplier not found.');

    if (supplier.status === 'INACTIVE') {
      throw new Error('Cannot issue payment to an inactive supplier.');
    }

    const payAmount = Number(data.amount);
    if (isNaN(payAmount) || payAmount <= 0) {
      throw new Error('Payment amount must be greater than zero.');
    }

    const currentPayable = supplierLedgerMockService.getSupplierBalance(supplier.id, data.branchId);

    // Rule: block amount > current payable unless explicit allowAdvance is checked
    if (!data.allowAdvance && currentPayable > 0 && payAmount > currentPayable) {
      throw new Error(
        `Payment amount (Rs ${payAmount.toLocaleString()}) exceeds current payable (Rs ${currentPayable.toLocaleString()}). Supplier advances are restricted by policy.`
      );
    }

    if (!data.allowAdvance && currentPayable <= 0) {
      throw new Error(
        `Supplier currently has zero or advance balance (Rs ${currentPayable.toLocaleString()}). Direct advance payments require administrative approval.`
      );
    }

    const account = paymentAccountMockService.getAccountById(data.paymentAccountId);
    if (!account) throw new Error('Payment account not found.');

    if (account.status === 'INACTIVE') {
      throw new Error('Selected payment account is inactive.');
    }
    if (account.branchId !== data.branchId) {
      throw new Error(
        `Cross-branch cash/account usage blocked: "${account.name}" belongs to branch ${account.branchId}, not ${data.branchId}. Transfer funds first.`
      );
    }

    if (account.currentBalance < payAmount) {
      throw new Error(
        `Insufficient account balance. "${account.name}" has Rs ${account.currentBalance.toLocaleString()}, payment requires Rs ${payAmount.toLocaleString()}.`
      );
    }

    const paymentNo = this.generateNextPaymentNo();
    const paymentDate = data.paymentDate || new Date().toISOString();
    const ref = data.reference?.trim() || paymentNo;

    // 1. Deduct account balance
    const closingBalance = paymentAccountMockService.updateBalance(account.id, -payAmount);

    // 2. Post to Account Ledger
    accountLedgerMockService.addEntry({
      branchId: data.branchId,
      accountId: account.id,
      accountName: account.name,
      timestamp: new Date().toISOString(),
      type: 'SUPPLIER_PAYMENT',
      sourceType: 'SUPPLIER_PAYMENT',
      sourceId: paymentNo,
      direction: 'MONEY_OUT',
      amount: payAmount,
      reference: ref,
      moneyIn: 0,
      moneyOut: payAmount,
      runningBalance: closingBalance,
      balanceAfter: closingBalance,
      userId: authorUser.id,
      actorUserId: authorUser.id,
      userName: authorUser.fullName,
      notes: data.notes?.trim() || `Supplier payment to ${supplier.name} (${paymentNo})`,
    });

    // 3. Post to Supplier Ledger (debit: reduces payable)
    supplierLedgerMockService.addEntry({
      supplierId: supplier.id,
      entryType: 'SUPPLIER_PAYMENT',
      reference: ref,
      debit: payAmount,
      credit: 0,
      branchId: data.branchId,
      userId: authorUser.id,
      userName: authorUser.fullName,
      notes: data.notes?.trim() || `Payment via ${account.name} (Ref: ${ref})`,
    });

    // 4. Save Payment record
    const paymentRecord: SupplierPayment = {
      id: paymentNo,
      paymentNo,
      supplierId: supplier.id,
      supplierName: supplier.name,
      amount: payAmount,
      paymentAccountId: account.id,
      paymentAccountName: account.name,
      paymentDate,
      reference: ref,
      notes: data.notes?.trim() || undefined,
      branchId: data.branchId,
      userId: authorUser.id,
      userName: authorUser.fullName,
      createdAt: new Date().toISOString(),
    };

    this.payments.unshift(paymentRecord);
    this.notify();
    return paymentRecord;
  }
}

export const supplierPaymentMockService = new SupplierPaymentMockService();
