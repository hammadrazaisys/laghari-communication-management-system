/**
 * Easy Load Vendor Ledger, Purchases (Top-Ups), Vendor Payments & Vendor Returns Service
 *
 * Canonical Rules:
 * - Branch-isolated append-only ledger per (vendorId, branchId)
 * - Positive Balance = Easy Load Vendor Payable (we owe vendor)
 * - Negative Balance = Easy Load Vendor Advance (vendor owes us / pre-paid)
 * - Running Balance = Previous Branch Balance + Credit - Debit
 * - Load Purchase increases Branch Load Wallet by Face Value, reduces Payment Account by paidAmount,
 *   and increases Vendor Payable by unpaid cost. NEVER an operating expense, NEVER retail revenue!
 * - Vendor Payment reduces Payment Account and reduces Vendor Payable. Operating Expense = 0!
 * - Vendor Return reduces Branch Load Wallet by returned face value, reduces Vendor Payable first
 *   min(Payable, Credit) and records any refund received cleanly.
 * - Strict RBAC: Only SUPER_ADMIN and branch-matched ADMIN can record load purchases, payments, or returns.
 */

import { userMockService } from '../user/userMockService';
import { branchMockService } from '../branch/branchMockService';
import { paymentAccountMockService } from '../account/paymentAccountMockService';
import { accountLedgerMockService } from '../account/accountLedgerMockService';
import { shiftMockService } from '../shift/shiftMockService';
import { loadProviderMockService } from './loadProviderMockService';
import { loadAccountMockService } from './loadAccountMockService';
import { loadPackageMockService } from './loadPackageMockService';
import { loadVendorMockService } from './loadVendorMockService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const LV_ENTRIES_KEY = 'lc_store_lv_entries';
const LV_PURCHASES_KEY = 'lc_store_lv_purchases';
const LV_PAYMENTS_KEY = 'lc_store_lv_payments';
const LV_RETURNS_KEY = 'lc_store_lv_returns';

export type LoadVendorLedgerEntryType =
  | 'OPENING_BALANCE'
  | 'CREDIT_LOAD_PURCHASE'
  | 'VENDOR_PAYMENT'
  | 'VENDOR_RETURN'
  | 'APPROVED_ADJUSTMENT';

export interface LoadVendorLedgerEntry {
  id: string;
  vendorId: string;
  vendorName: string;
  branchId: string;
  entryType: LoadVendorLedgerEntryType;
  reference: string;
  referenceId?: string;
  providerId?: string;
  debit: number;
  credit: number;
  runningBalance: number;
  actorUserId: string;
  actorUserName: string;
  timestamp: string;
  notes?: string;
}

export interface LoadPurchaseRecord {
  id: string;
  purchaseNo: string;
  purchaseType?: 'LOAD' | 'PACKAGE';
  branchId: string;
  branchName: string;
  vendorId: string;
  vendorName: string;
  providerId: string;
  providerName: string;
  loadAccountId: string;
  loadAccountName: string;
  packageId?: string;
  packageName?: string;
  packageQuantity?: number;
  packageUnitCost?: number;
  faceValue: number;
  purchaseCost: number;
  unitCostFactor: number;
  paidAmount: number;
  creditPayable: number;
  paymentAccountId?: string;
  paymentAccountName?: string;
  paymentStatus: 'PAID' | 'PARTIAL' | 'CREDIT';
  reference?: string;
  notes?: string;
  actorUserId: string;
  actorUserName: string;
  timestamp: string;
  createdAt?: string;
}

export interface LoadVendorPaymentRecord {
  id: string;
  paymentNo: string;
  branchId: string;
  vendorId: string;
  vendorName: string;
  paymentAccountId: string;
  paymentAccountName: string;
  amount: number;
  reference?: string;
  notes?: string;
  actorUserId: string;
  actorUserName: string;
  timestamp: string;
  createdAt?: string;
}

export interface LoadVendorReturnRecord {
  id: string;
  returnNo: string;
  branchId: string;
  vendorId: string;
  vendorName: string;
  providerId: string;
  providerName: string;
  loadAccountId: string;
  returnedFaceValue: number;
  returnCreditAmount: number;
  payableReduced: number;
  cashRefundReceived: number;
  refundAccountId?: string;
  advanceCreated: number;
  reason: string;
  actorUserId: string;
  actorUserName: string;
  timestamp: string;
  createdAt?: string;
}

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function validateMgmtActorAndBranch(
  actorUserId: string,
  branchId: string,
  actionLabel: string
): { ok: boolean; user?: ReturnType<typeof userMockService.getUserById>; error?: string } {
  if (!branchId || branchId === 'ALL') {
    return {
      ok: false,
      error: `Concrete branch must be selected for ${actionLabel} (branchId "ALL" is prohibited).`,
    };
  }
  const user = userMockService.getUserById((actorUserId || '').trim());
  if (!user) {
    return { ok: false, error: `Unknown user "${actorUserId}".` };
  }
  if (user.status !== 'ACTIVE') {
    return { ok: false, error: `Inactive user "${user.fullName}" cannot execute ${actionLabel}.` };
  }
  if (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN') {
    return {
      ok: false,
      error: `Unauthorized role: ${user.role} cannot execute ${actionLabel} (Management only).`,
    };
  }
  if (user.role === 'ADMIN' && user.assignedBranchId !== branchId) {
    return {
      ok: false,
      error: `Cross-branch ${actionLabel} blocked: Admin "${user.fullName}" (${user.assignedBranchId}) cannot act on branch ${branchId}.`,
    };
  }
  return { ok: true, user };
}

class LoadVendorLedgerMockService {
  private entries: LoadVendorLedgerEntry[] = loadPersistedData<LoadVendorLedgerEntry[]>(
    LV_ENTRIES_KEY,
    []
  );
  private purchases: LoadPurchaseRecord[] = loadPersistedData<LoadPurchaseRecord[]>(
    LV_PURCHASES_KEY,
    []
  );
  private payments: LoadVendorPaymentRecord[] = loadPersistedData<LoadVendorPaymentRecord[]>(
    LV_PAYMENTS_KEY,
    []
  );
  private vendorReturns: LoadVendorReturnRecord[] = loadPersistedData<LoadVendorReturnRecord[]>(
    LV_RETURNS_KEY,
    []
  );
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.reconcileMissingPurchaseEntries();
  }

  private reconcileMissingPurchaseEntries(): void {
    let changed = false;
    const purchaseByNo = new Map(this.purchases.map((p) => [p.purchaseNo, p]));

    for (const e of this.entries) {
      if (!e.timestamp || !Number.isFinite(Date.parse(e.timestamp))) {
        const matched = e.referenceId ? purchaseByNo.get(e.referenceId) : undefined;
        e.timestamp =
          (matched as any)?.timestamp || matched?.createdAt || new Date().toISOString();
        changed = true;
      }
    }

    for (const p of this.purchases) {
      const validTs = (p as any).timestamp || p.createdAt || new Date().toISOString();
      const hasPurchaseEntry = this.entries.some(
        (e) =>
          e.entryType === 'CREDIT_LOAD_PURCHASE' &&
          (e.referenceId === p.purchaseNo || e.reference === p.purchaseNo)
      );
      if (!hasPurchaseEntry && p.purchaseCost > 0) {
        this.appendEntry({
          vendorId: p.vendorId,
          vendorName: p.vendorName,
          branchId: p.branchId,
          entryType: 'CREDIT_LOAD_PURCHASE',
          reference: p.reference || p.purchaseNo,
          referenceId: p.purchaseNo,
          providerId: p.providerId,
          debit: 0,
          credit: p.purchaseCost,
          actorUserId: p.actorUserId,
          actorUserName: p.actorUserName,
          timestamp: validTs,
          notes: `Reconciled Load Purchase ${p.purchaseNo}: Face Rs ${p.faceValue}, Cost Rs ${p.purchaseCost}`,
        });
        changed = true;
      }
      if (p.paidAmount > 0) {
        const hasPaymentEntry = this.entries.some(
          (e) =>
            e.entryType === 'VENDOR_PAYMENT' &&
            (e.referenceId === p.purchaseNo || e.reference === p.purchaseNo)
        );
        if (!hasPaymentEntry) {
          this.appendEntry({
            vendorId: p.vendorId,
            vendorName: p.vendorName,
            branchId: p.branchId,
            entryType: 'VENDOR_PAYMENT',
            reference: p.reference || p.purchaseNo,
            referenceId: p.purchaseNo,
            providerId: p.providerId,
            debit: p.paidAmount,
            credit: 0,
            actorUserId: p.actorUserId,
            actorUserName: p.actorUserName,
            timestamp: validTs,
            notes: `Reconciled upfront payment for ${p.purchaseNo}${p.paymentAccountName ? ` via ${p.paymentAccountName}` : ''}`,
          });
          changed = true;
        }
      }
    }
    if (changed) {
      this.notify();
    }
  }

  _hydrateForTests(): void {
    this.entries = [];
    this.purchases = [];
    this.payments = [];
    this.vendorReturns = [];
    this.listeners.forEach((l) => l());
  }

  getEntries(branchId?: string | 'ALL', vendorId?: string): LoadVendorLedgerEntry[] {
    return this.entries.filter((e) => {
      const matchBranch = !branchId || branchId === 'ALL' || e.branchId === branchId;
      const matchVendor = !vendorId || e.vendorId === vendorId;
      return matchBranch && matchVendor;
    });
  }

  getPurchases(branchId?: string | 'ALL', vendorId?: string): LoadPurchaseRecord[] {
    return this.purchases.filter((p) => {
      const matchBranch = !branchId || branchId === 'ALL' || p.branchId === branchId;
      const matchVendor = !vendorId || p.vendorId === vendorId;
      return matchBranch && matchVendor;
    });
  }

  getVendorPayments(branchId?: string | 'ALL', vendorId?: string): LoadVendorPaymentRecord[] {
    return this.payments.filter((p) => {
      const matchBranch = !branchId || branchId === 'ALL' || p.branchId === branchId;
      const matchVendor = !vendorId || p.vendorId === vendorId;
      return matchBranch && matchVendor;
    });
  }

  getVendorReturns(branchId?: string | 'ALL', vendorId?: string): LoadVendorReturnRecord[] {
    return this.vendorReturns.filter((r) => {
      const matchBranch = !branchId || branchId === 'ALL' || r.branchId === branchId;
      const matchVendor = !vendorId || r.vendorId === vendorId;
      return matchBranch && matchVendor;
    });
  }

  /**
   * Branch-isolated vendor balance. If branchId === 'ALL', aggregates across all branches safely.
   */
  getVendorBalance(vendorId: string, branchId?: string | 'ALL'): number {
    if (!branchId || branchId === 'ALL') {
      const branches = branchMockService.getBranches();
      let sum = 0;
      for (const b of branches) {
        sum = roundMoney(sum + this.getVendorBalance(vendorId, b.id));
      }
      // Also include any ad-hoc test branches present in entries
      const knownIds = new Set(branches.map((b) => b.id));
      const extraBranches = Array.from(
        new Set(this.entries.filter((e) => e.vendorId === vendorId && !knownIds.has(e.branchId)).map((e) => e.branchId))
      );
      for (const eb of extraBranches) {
        sum = roundMoney(sum + this.getVendorBalance(vendorId, eb));
      }
      return sum;
    }

    const branchEntries = this.entries.filter(
      (e) => e.vendorId === vendorId && e.branchId === branchId
    );
    if (branchEntries.length === 0) return 0;
    return roundMoney(branchEntries[branchEntries.length - 1].runningBalance);
  }

  getTotalVendorPayables(branchId?: string | 'ALL'): number {
    const vendors = loadVendorMockService.getVendors(true);
    if (!branchId || branchId === 'ALL') {
      const branchIds = Array.from(
        new Set([
          ...branchMockService.getBranches().map((b) => b.id),
          ...this.entries.map((e) => e.branchId),
        ])
      );
      let total = 0;
      for (const bId of branchIds) {
        total = roundMoney(total + this.getTotalVendorPayables(bId));
      }
      return total;
    }

    let total = 0;
    for (const v of vendors) {
      const bal = this.getVendorBalance(v.id, branchId);
      if (bal > 0) total = roundMoney(total + bal);
    }
    return total;
  }

  getTotalVendorAdvances(branchId?: string | 'ALL'): number {
    const vendors = loadVendorMockService.getVendors(true);
    if (!branchId || branchId === 'ALL') {
      const branchIds = Array.from(
        new Set([
          ...branchMockService.getBranches().map((b) => b.id),
          ...this.entries.map((e) => e.branchId),
        ])
      );
      let total = 0;
      for (const bId of branchIds) {
        total = roundMoney(total + this.getTotalVendorAdvances(bId));
      }
      return total;
    }

    let total = 0;
    for (const v of vendors) {
      const bal = this.getVendorBalance(v.id, branchId);
      if (bal < 0) total = roundMoney(total + Math.abs(bal));
    }
    return total;
  }

  private appendEntry(params: {
    vendorId: string;
    vendorName: string;
    branchId: string;
    entryType: LoadVendorLedgerEntryType;
    reference: string;
    referenceId?: string;
    providerId?: string;
    debit: number;
    credit: number;
    actorUserId: string;
    actorUserName: string;
    timestamp: string;
    notes?: string;
  }): LoadVendorLedgerEntry {
    const prev = this.getVendorBalance(params.vendorId, params.branchId);
    const debit = roundMoney(params.debit);
    const credit = roundMoney(params.credit);
    const runningBalance = roundMoney(prev + credit - debit);

    const entry: LoadVendorLedgerEntry = {
      id: `ELVL-${String(this.entries.length + 1).padStart(5, '0')}`,
      vendorId: params.vendorId,
      vendorName: params.vendorName,
      branchId: params.branchId,
      entryType: params.entryType,
      reference: params.reference,
      referenceId: params.referenceId,
      providerId: params.providerId,
      debit,
      credit,
      runningBalance,
      actorUserId: params.actorUserId,
      actorUserName: params.actorUserName,
      timestamp: params.timestamp,
      notes: params.notes,
    };

    this.entries.push(entry);
    this.notify();
    return entry;
  }

  /**
   * Records a Load Purchase / Wallet Top-Up from an Easy Load Vendor.
   * - Credits Branch Load Wallet with full faceValue & FIFO cost layer
   * - Deducts paidAmount from selected branch Payment Account
   * - Records unpaid cost balance as Easy Load Vendor Payable (credit)
   * - Expense = 0, Retail Revenue = 0
   */
  recordLoadPurchase(params: {
    branchId: string;
    vendorId: string;
    providerId: string;
    loadAccountId?: string;
    faceValue: number;
    purchaseCost: number;
    paidAmount?: number;
    paymentAccountId?: string;
    reference?: string;
    notes?: string;
    actorUserId: string;
    shiftId?: string;
    timestamp?: string;
  }): { success: boolean; purchase?: LoadPurchaseRecord; error?: string } {
    const auth = validateMgmtActorAndBranch(params.actorUserId, params.branchId, 'Easy Load purchase');
    if (!auth.ok || !auth.user) return { success: false, error: auth.error };

    const vendor = loadVendorMockService.getVendorById(params.vendorId);
    if (!vendor || vendor.status !== 'ACTIVE') {
      return { success: false, error: 'Selected Easy Load vendor is invalid or inactive.' };
    }

    const provider = loadProviderMockService.getProviderById(params.providerId);
    if (!provider || provider.status !== 'ACTIVE') {
      return { success: false, error: 'Selected telecom provider is invalid or inactive.' };
    }

    const faceValue = roundMoney(params.faceValue);
    const purchaseCost = roundMoney(params.purchaseCost);
    const paidAmount = roundMoney(params.paidAmount ?? purchaseCost);

    if (faceValue <= 0) return { success: false, error: 'Purchased face value must be greater than zero.' };
    if (purchaseCost <= 0) return { success: false, error: 'Purchase cost must be greater than zero.' };
    if (paidAmount < 0 || paidAmount > purchaseCost) {
      return {
        success: false,
        error: `Paid amount (Rs ${paidAmount}) must be between 0 and purchase cost (Rs ${purchaseCost}).`,
      };
    }

    // Resolve Branch Load Wallet for this (providerId, branchId)
    let loadAcc = params.loadAccountId
      ? loadAccountMockService.getLoadAccountById(params.loadAccountId)
      : loadAccountMockService.findLoadAccountForProviderAndBranch(provider.id, params.branchId);

    if (!loadAcc) {
      const ensured = loadAccountMockService.ensureBranchLoadWallet(provider.id, params.branchId);
      if (!ensured.success || !ensured.loadAccount) {
        return { success: false, error: ensured.error };
      }
      loadAcc = ensured.loadAccount;
    }

    if (loadAcc.branchId !== params.branchId) {
      return {
        success: false,
        error: `Cross-branch load wallet blocked: "${loadAcc.name}" belongs to branch ${loadAcc.branchId}.`,
      };
    }

    // Validate payment account BEFORE mutating any state
    let payAcc: ReturnType<typeof paymentAccountMockService.getAccountById>;
    if (paidAmount > 0) {
      if (!params.paymentAccountId) {
        return { success: false, error: 'Payment account is required when paidAmount > 0.' };
      }
      payAcc = paymentAccountMockService.getAccountById(params.paymentAccountId);
      if (!payAcc || payAcc.status !== 'ACTIVE') {
        return { success: false, error: 'Selected payment account is missing or inactive.' };
      }
      if (payAcc.type === 'LOAD_WALLET') {
        return { success: false, error: 'Cannot pay for load stock using a LOAD_WALLET account.' };
      }
      if (payAcc.branchId !== params.branchId) {
        return {
          success: false,
          error: `Cross-branch payment account blocked: "${payAcc.name}" belongs to ${payAcc.branchId}.`,
        };
      }
      if (payAcc.currentBalance < paidAmount && !payAcc.allowNegativeBalance) {
        return {
          success: false,
          error: `Insufficient balance in ${payAcc.name}. Available: Rs ${payAcc.currentBalance.toLocaleString()}, Required: Rs ${paidAmount.toLocaleString()}.`,
        };
      }
    }

    const now = params.timestamp || new Date().toISOString();
    const seq = String(this.purchases.length + 1).padStart(4, '0');
    const purchaseNo = `ELP-${params.branchId}-${seq}`;
    const creditPayable = roundMoney(purchaseCost - paidAmount);
    const branchName = branchMockService.getBranchById(params.branchId)?.name || params.branchId;

    // 1. Deduct payment account if paidAmount > 0
    if (paidAmount > 0 && payAcc) {
      const nextPayBal = paymentAccountMockService.updateBalance(payAcc.id, -paidAmount);
      accountLedgerMockService.addEntry({
        branchId: params.branchId,
        accountId: payAcc.id,
        accountName: payAcc.name,
        timestamp: now,
        type: 'ADJUSTMENT',
        sourceType: 'EASY_LOAD_PURCHASE',
        sourceId: purchaseNo,
        direction: 'MONEY_OUT',
        amount: paidAmount,
        reference: params.reference?.trim() || purchaseNo,
        moneyIn: 0,
        moneyOut: paidAmount,
        runningBalance: nextPayBal,
        balanceAfter: nextPayBal,
        userId: auth.user.id,
        actorUserId: auth.user.id,
        userName: auth.user.fullName,
        notes: `Easy Load Purchase payment to ${vendor.vendorName} (${provider.name})`,
      });
      if (params.shiftId && payAcc.type === 'PHYSICAL_CASH') {
        shiftMockService.recordShiftFinancialEffect(params.shiftId, -paidAmount, 'LOAD_WALLET', faceValue);
      }
    } else if (params.shiftId) {
      shiftMockService.recordShiftFinancialEffect(params.shiftId, 0, 'LOAD_WALLET', faceValue);
    }

    // 2. Credit Branch Load Wallet & cost layer
    const walletRes = loadAccountMockService.creditLoadTopUp({
      loadAccountId: loadAcc.id,
      providerId: provider.id,
      providerName: provider.name,
      branchId: params.branchId,
      faceValue,
      purchaseCost,
      referenceId: purchaseNo,
      referenceNo: params.reference?.trim() || purchaseNo,
      actorUserId: auth.user.id,
      actorUserName: auth.user.fullName,
      timestamp: now,
      notes: params.notes,
    });

    if (!walletRes.success) {
      return { success: false, error: walletRes.error };
    }

    // 3. Record full Purchase Cost (credit) and immediate Payment (debit) in Vendor Ledger
    if (purchaseCost > 0) {
      this.appendEntry({
        vendorId: vendor.id,
        vendorName: vendor.vendorName,
        branchId: params.branchId,
        entryType: 'CREDIT_LOAD_PURCHASE',
        reference: params.reference?.trim() || purchaseNo,
        referenceId: purchaseNo,
        providerId: provider.id,
        debit: 0,
        credit: purchaseCost,
        actorUserId: auth.user.id,
        actorUserName: auth.user.fullName,
        timestamp: now,
        notes: `Load Purchase ${purchaseNo}: Face Rs ${faceValue}, Cost Rs ${purchaseCost}`,
      });
    }
    if (paidAmount > 0) {
      this.appendEntry({
        vendorId: vendor.id,
        vendorName: vendor.vendorName,
        branchId: params.branchId,
        entryType: 'VENDOR_PAYMENT',
        reference: params.reference?.trim() || purchaseNo,
        referenceId: purchaseNo,
        providerId: provider.id,
        debit: paidAmount,
        credit: 0,
        actorUserId: auth.user.id,
        actorUserName: auth.user.fullName,
        timestamp: now,
        notes: `Upfront payment for ${purchaseNo}${payAcc ? ` via ${payAcc.name}` : ''}`,
      });
    }

    const paymentStatus: LoadPurchaseRecord['paymentStatus'] =
      paidAmount === 0 ? 'CREDIT' : creditPayable === 0 ? 'PAID' : 'PARTIAL';

    const record: LoadPurchaseRecord = {
      id: purchaseNo,
      purchaseNo,
      branchId: params.branchId,
      branchName,
      vendorId: vendor.id,
      vendorName: vendor.vendorName,
      providerId: provider.id,
      providerName: provider.name,
      loadAccountId: loadAcc.id,
      loadAccountName: loadAcc.name,
      faceValue,
      purchaseCost,
      unitCostFactor: purchaseCost / faceValue,
      paidAmount,
      creditPayable,
      paymentAccountId: payAcc?.id,
      paymentAccountName: payAcc?.name,
      paymentStatus,
      reference: params.reference?.trim(),
      notes: params.notes?.trim(),
      actorUserId: auth.user.id,
      actorUserName: auth.user.fullName,
      timestamp: now,
    };

    this.purchases.unshift(record);
    this.notify();
    return { success: true, purchase: record };
  }

  /**
   * Pays an Easy Load Vendor (full or partial).
   * - Reduces Payment Account balance
   * - Reduces Vendor Payable (or creates Vendor Advance if overpaid & allowAdvance = true)
   * - Operating Expense = 0
   */
  recordVendorPayment(params: {
    branchId: string;
    vendorId: string;
    paymentAccountId: string;
    amount: number;
    allowAdvance?: boolean;
    reference?: string;
    notes?: string;
    actorUserId: string;
    shiftId?: string;
    timestamp?: string;
  }): { success: boolean; payment?: LoadVendorPaymentRecord; error?: string } {
    const auth = validateMgmtActorAndBranch(params.actorUserId, params.branchId, 'Easy Load vendor payment');
    if (!auth.ok || !auth.user) return { success: false, error: auth.error };

    const vendor = loadVendorMockService.getVendorById(params.vendorId);
    if (!vendor) return { success: false, error: 'Easy Load vendor not found.' };

    const amount = roundMoney(params.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return { success: false, error: 'Payment amount must be greater than zero.' };
    }

    const payAcc = paymentAccountMockService.getAccountById(params.paymentAccountId);
    if (!payAcc || payAcc.status !== 'ACTIVE') {
      return { success: false, error: 'Payment account not found or inactive.' };
    }
    if (payAcc.type === 'LOAD_WALLET') {
      return { success: false, error: 'Cannot pay vendor from a LOAD_WALLET.' };
    }
    if (payAcc.branchId !== params.branchId) {
      return {
        success: false,
        error: `Cross-branch vendor payment blocked: "${payAcc.name}" belongs to ${payAcc.branchId}.`,
      };
    }
    if (payAcc.currentBalance < amount && !payAcc.allowNegativeBalance) {
      return {
        success: false,
        error: `Insufficient balance in ${payAcc.name}. Available: Rs ${payAcc.currentBalance.toLocaleString()}, Required: Rs ${amount.toLocaleString()}.`,
      };
    }

    const currentBalance = this.getVendorBalance(vendor.id, params.branchId);
    if (amount > Math.max(0, currentBalance) && params.allowAdvance === false) {
      return {
        success: false,
        error: `Payment Rs ${amount.toLocaleString()} exceeds vendor payable Rs ${Math.max(0, currentBalance).toLocaleString()}.`,
      };
    }

    const now = params.timestamp || new Date().toISOString();
    const seq = String(this.payments.length + 1).padStart(4, '0');
    const paymentNo = `ELVP-${params.branchId}-${seq}`;

    const nextBal = paymentAccountMockService.updateBalance(payAcc.id, -amount);
    accountLedgerMockService.addEntry({
      branchId: params.branchId,
      accountId: payAcc.id,
      accountName: payAcc.name,
      timestamp: now,
      type: 'ADJUSTMENT',
      sourceType: 'EASY_LOAD_VENDOR_PAYMENT',
      sourceId: paymentNo,
      direction: 'MONEY_OUT',
      amount,
      reference: params.reference?.trim() || paymentNo,
      moneyIn: 0,
      moneyOut: amount,
      runningBalance: nextBal,
      balanceAfter: nextBal,
      userId: auth.user.id,
      actorUserId: auth.user.id,
      userName: auth.user.fullName,
      notes: `Easy Load Vendor Payment to ${vendor.vendorName}`,
    });

    if (params.shiftId && payAcc.type === 'PHYSICAL_CASH') {
      shiftMockService.recordShiftFinancialEffect(params.shiftId, -amount, 'PHYSICAL_CASH', 0);
    }

    this.appendEntry({
      vendorId: vendor.id,
      vendorName: vendor.vendorName,
      branchId: params.branchId,
      entryType: 'VENDOR_PAYMENT',
      reference: params.reference?.trim() || paymentNo,
      referenceId: paymentNo,
      debit: amount,
      credit: 0,
      actorUserId: auth.user.id,
      actorUserName: auth.user.fullName,
      timestamp: now,
      notes: params.notes?.trim() || `Vendor settlement via ${payAcc.name}`,
    });

    const record: LoadVendorPaymentRecord = {
      id: paymentNo,
      paymentNo,
      branchId: params.branchId,
      vendorId: vendor.id,
      vendorName: vendor.vendorName,
      paymentAccountId: payAcc.id,
      paymentAccountName: payAcc.name,
      amount,
      reference: params.reference?.trim(),
      notes: params.notes?.trim(),
      actorUserId: auth.user.id,
      actorUserName: auth.user.fullName,
      timestamp: now,
    };

    this.payments.unshift(record);
    this.notify();
    return { success: true, payment: record };
  }

  /**
   * Easy Load Category B Correction: Vendor / Provider Load Return.
   * Reduces Branch Load Wallet by returnedFaceValue, settles Vendor Payable first min(Payable, ReturnCredit),
   * and records cash refund if paid back to shop or creates Vendor Advance if excess credit retained.
   */
  recordVendorReturn(params: {
    branchId: string;
    vendorId: string;
    providerId: string;
    loadAccountId?: string;
    returnedFaceValue: number;
    returnCreditAmount?: number;
    cashRefundReceived?: number;
    refundAccountId?: string;
    reason: string;
    actorUserId: string;
    timestamp?: string;
  }): { success: boolean; vendorReturn?: LoadVendorReturnRecord; error?: string } {
    const auth = validateMgmtActorAndBranch(params.actorUserId, params.branchId, 'Easy Load vendor return');
    if (!auth.ok || !auth.user) return { success: false, error: auth.error };

    const vendor = loadVendorMockService.getVendorById(params.vendorId);
    if (!vendor) return { success: false, error: 'Vendor not found.' };

    const provider = loadProviderMockService.getProviderById(params.providerId);
    if (!provider) return { success: false, error: 'Provider not found.' };

    const returnedFace = roundMoney(params.returnedFaceValue);
    if (returnedFace <= 0) return { success: false, error: 'Returned face value must be positive.' };

    const loadAcc = params.loadAccountId
      ? loadAccountMockService.getLoadAccountById(params.loadAccountId)
      : loadAccountMockService.findLoadAccountForProviderAndBranch(provider.id, params.branchId);

    if (!loadAcc || loadAcc.branchId !== params.branchId) {
      return { success: false, error: 'Branch Load Wallet for this provider was not found.' };
    }
    if (loadAcc.currentBalance < returnedFace) {
      return {
        success: false,
        error: `Insufficient Branch Load Wallet balance (${loadAcc.currentBalance}) for return of ${returnedFace}.`,
      };
    }

    const consumed = loadAccountMockService.consumeCostBasisForLoad(loadAcc.id, returnedFace, false);
    const returnCredit = roundMoney(params.returnCreditAmount ?? consumed.totalCostBasis);
    const cashRefund = roundMoney(params.cashRefundReceived || 0);

    if (cashRefund < 0 || cashRefund > returnCredit) {
      return { success: false, error: 'Cash refund cannot exceed return credit value.' };
    }

    let refundAcc: ReturnType<typeof paymentAccountMockService.getAccountById>;
    if (cashRefund > 0) {
      if (!params.refundAccountId) {
        return { success: false, error: 'Refund deposit account is required when cashRefundReceived > 0.' };
      }
      refundAcc = paymentAccountMockService.getAccountById(params.refundAccountId);
      if (!refundAcc || refundAcc.status !== 'ACTIVE' || refundAcc.branchId !== params.branchId) {
        return { success: false, error: 'Valid branch deposit account is required for vendor cash refund.' };
      }
    }

    const now = params.timestamp || new Date().toISOString();
    const returnNo = `ELVR-${params.branchId}-${String(this.vendorReturns.length + 1).padStart(4, '0')}`;

    // Commit cost basis consumption and wallet debit
    loadAccountMockService.consumeCostBasisForLoad(loadAcc.id, returnedFace, true);
    const nextWalletBal = paymentAccountMockService.updateBalance(loadAcc.id, -returnedFace);

    accountLedgerMockService.addEntry({
      branchId: params.branchId,
      accountId: loadAcc.id,
      accountName: loadAcc.name,
      timestamp: now,
      type: 'ADJUSTMENT',
      sourceType: 'EASY_LOAD_VENDOR_RETURN',
      sourceId: returnNo,
      direction: 'MONEY_OUT',
      amount: returnedFace,
      reference: returnNo,
      moneyIn: 0,
      moneyOut: returnedFace,
      runningBalance: nextWalletBal,
      balanceAfter: nextWalletBal,
      userId: auth.user.id,
      actorUserId: auth.user.id,
      userName: auth.user.fullName,
      notes: `Vendor return to ${vendor.vendorName}: ${params.reason}`,
    });

    loadAccountMockService.recordMovement({
      loadAccountId: loadAcc.id,
      providerId: provider.id,
      providerName: provider.name,
      branchId: params.branchId,
      type: 'VENDOR_RETURN',
      referenceId: returnNo,
      referenceNo: returnNo,
      faceValueDelta: -returnedFace,
      costDelta: -returnCredit,
      unitCostFactor: returnCredit / returnedFace,
      balanceAfter: nextWalletBal,
      actorUserId: auth.user.id,
      actorUserName: auth.user.fullName,
      timestamp: now,
      notes: params.reason,
    });

    if (cashRefund > 0 && refundAcc) {
      const nextRefundBal = paymentAccountMockService.updateBalance(refundAcc.id, cashRefund);
      accountLedgerMockService.addEntry({
        branchId: params.branchId,
        accountId: refundAcc.id,
        accountName: refundAcc.name,
        timestamp: now,
        type: 'ADJUSTMENT',
        sourceType: 'EASY_LOAD_VENDOR_RETURN',
        sourceId: returnNo,
        direction: 'MONEY_IN',
        amount: cashRefund,
        reference: returnNo,
        moneyIn: cashRefund,
        moneyOut: 0,
        runningBalance: nextRefundBal,
        balanceAfter: nextRefundBal,
        userId: auth.user.id,
        actorUserId: auth.user.id,
        userName: auth.user.fullName,
        notes: `Cash refund from vendor ${vendor.vendorName} on ${returnNo}`,
      });
    }

    const currentPayable = Math.max(0, this.getVendorBalance(vendor.id, params.branchId));
    const netLedgerCredit = roundMoney(returnCredit - cashRefund);
    const payableReduced = Math.min(currentPayable, netLedgerCredit);
    const advanceCreated = roundMoney(Math.max(0, netLedgerCredit - currentPayable));

    if (netLedgerCredit > 0) {
      this.appendEntry({
        vendorId: vendor.id,
        vendorName: vendor.vendorName,
        branchId: params.branchId,
        entryType: 'VENDOR_RETURN',
        reference: returnNo,
        referenceId: returnNo,
        providerId: provider.id,
        debit: netLedgerCredit,
        credit: 0,
        actorUserId: auth.user.id,
        actorUserName: auth.user.fullName,
        timestamp: now,
        notes: `Vendor return (${params.reason}) — Payable reduced Rs ${payableReduced}, Advance Rs ${advanceCreated}`,
      });
    }

    const record: LoadVendorReturnRecord = {
      id: returnNo,
      returnNo,
      branchId: params.branchId,
      vendorId: vendor.id,
      vendorName: vendor.vendorName,
      providerId: provider.id,
      providerName: provider.name,
      loadAccountId: loadAcc.id,
      returnedFaceValue: returnedFace,
      returnCreditAmount: returnCredit,
      payableReduced,
      cashRefundReceived: cashRefund,
      refundAccountId: refundAcc?.id,
      advanceCreated,
      reason: params.reason.trim(),
      actorUserId: auth.user.id,
      actorUserName: auth.user.fullName,
      timestamp: now,
    };

    this.vendorReturns.unshift(record);
    this.notify();
    return { success: true, vendorReturn: record };
  }

  recordOpeningBalance(params: {
    branchId: string;
    vendorId: string;
    amount: number;
    isAdvance?: boolean;
    reference?: string;
    notes?: string;
    actorUserId: string;
    timestamp?: string;
  }): { success: boolean; entry?: LoadVendorLedgerEntry; error?: string } {
    const auth = validateMgmtActorAndBranch(params.actorUserId, params.branchId, 'Easy Load vendor opening balance');
    if (!auth.ok || !auth.user) return { success: false, error: auth.error };

    const vendor = loadVendorMockService.getVendorById(params.vendorId);
    if (!vendor) return { success: false, error: 'Vendor not found.' };

    const existing = this.entries.filter(
      (e) => e.vendorId === vendor.id && e.branchId === params.branchId
    );
    if (existing.length > 0) {
      return {
        success: false,
        error: 'Opening balance can only be recorded before ledger activity exists.',
      };
    }

    const amt = roundMoney(params.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      return { success: false, error: 'Opening balance must be greater than zero.' };
    }

    const entry = this.appendEntry({
      vendorId: vendor.id,
      vendorName: vendor.vendorName,
      branchId: params.branchId,
      entryType: 'OPENING_BALANCE',
      reference: params.reference?.trim() || `OPEN-${vendor.vendorId}`,
      debit: params.isAdvance ? amt : 0,
      credit: params.isAdvance ? 0 : amt,
      actorUserId: auth.user.id,
      actorUserName: auth.user.fullName,
      timestamp: params.timestamp || new Date().toISOString(),
      notes:
        params.notes?.trim() ||
        (params.isAdvance ? 'Opening Vendor Advance' : 'Opening Vendor Payable'),
    });
    return { success: true, entry };
  }

  /**
   * Discrete Package Unit Purchase from Easy Load Vendor.
   * - Increases Package Available Qty & tracks unit cost
   * - Deducts paidAmount from selected Payment Account (Expense = 0)
   * - Posts unpaid Total Cost to Vendor Ledger (credit payable)
   * - Does NOT double-count Provider Face Balance!
   */
  recordPackagePurchase(params: {
    branchId: string;
    vendorId: string;
    providerId: string;
    packageId: string;
    quantity: number;
    unitCost: number;
    paidAmount?: number;
    paymentAccountId?: string;
    reference?: string;
    notes?: string;
    actorUserId: string;
    shiftId?: string;
    timestamp?: string;
  }): { success: boolean; purchase?: LoadPurchaseRecord; error?: string } {
    const auth = validateMgmtActorAndBranch(
      params.actorUserId,
      params.branchId,
      'Easy Load package purchase'
    );
    if (!auth.ok || !auth.user) return { success: false, error: auth.error };

    const vendor = loadVendorMockService.getVendorById(params.vendorId);
    if (!vendor || vendor.status !== 'ACTIVE') {
      return { success: false, error: 'Selected Easy Load vendor is invalid or inactive.' };
    }

    const provider = loadProviderMockService.getProviderById(params.providerId);
    if (!provider || provider.status !== 'ACTIVE') {
      return { success: false, error: 'Selected telecom provider is invalid or inactive.' };
    }

    const pkg = loadPackageMockService.getPackageById(params.packageId);
    if (!pkg || pkg.status !== 'ACTIVE') {
      return { success: false, error: 'Selected package is invalid or inactive.' };
    }
    if (pkg.providerId !== provider.id) {
      return {
        success: false,
        error: `Package "${pkg.packageName}" belongs to ${pkg.providerName}, not ${provider.name}.`,
      };
    }

    const quantity = Math.floor(Number(params.quantity) || 0);
    const unitCost = roundMoney(params.unitCost);
    if (quantity <= 0) return { success: false, error: 'Package quantity must be greater than zero.' };
    if (!Number.isFinite(unitCost) || unitCost <= 0) {
      return { success: false, error: 'Cost per unit must be greater than zero.' };
    }

    const purchaseCost = roundMoney(quantity * unitCost);
    const paidAmount = roundMoney(params.paidAmount ?? purchaseCost);
    if (!Number.isFinite(paidAmount) || paidAmount < 0 || paidAmount > purchaseCost) {
      return {
        success: false,
        error: `Paid amount (Rs ${paidAmount}) must be between 0 and total purchase cost (Rs ${purchaseCost}).`,
      };
    }

    let payAcc: ReturnType<typeof paymentAccountMockService.getAccountById>;
    if (paidAmount > 0) {
      if (!params.paymentAccountId) {
        return { success: false, error: 'Payment source account is required when paidAmount > 0.' };
      }
      payAcc = paymentAccountMockService.getAccountById(params.paymentAccountId);
      if (!payAcc || payAcc.status !== 'ACTIVE') {
        return { success: false, error: 'Selected payment account is missing or inactive.' };
      }
      if (payAcc.type === 'LOAD_WALLET') {
        return { success: false, error: 'Cannot pay vendor using a LOAD_WALLET account.' };
      }
      if (payAcc.branchId !== params.branchId) {
        return {
          success: false,
          error: `Cross-branch payment account blocked: "${payAcc.name}" belongs to ${payAcc.branchId}.`,
        };
      }
      if (payAcc.currentBalance < paidAmount && !payAcc.allowNegativeBalance) {
        return {
          success: false,
          error: `Insufficient balance in ${payAcc.name}. Available: Rs ${payAcc.currentBalance.toLocaleString()}, Required: Rs ${paidAmount.toLocaleString()}.`,
        };
      }
    }

    const now = params.timestamp || new Date().toISOString();
    const seq = String(this.purchases.length + 1).padStart(4, '0');
    const purchaseNo = `ELPK-${params.branchId}-${seq}`;
    const creditPayable = roundMoney(purchaseCost - paidAmount);
    const branchName = branchMockService.getBranchById(params.branchId)?.name || params.branchId;

    const stockRes = loadPackageMockService.addPackageStock(
      {
        packageId: pkg.id,
        quantity,
        unitCost,
        branchId: params.branchId,
        referenceId: purchaseNo,
        referenceNo: params.reference?.trim() || purchaseNo,
        notes: params.notes || `Package purchase from ${vendor.vendorName} (${quantity} × Rs ${unitCost})`,
      },
      { actorUserId: auth.user.id, actorRole: auth.user.role, actorUserName: auth.user.fullName }
    );
    if (!stockRes.success) {
      return { success: false, error: stockRes.error || 'Failed to update package stock.' };
    }

    if (paidAmount > 0 && payAcc) {
      const nextPayBal = paymentAccountMockService.updateBalance(payAcc.id, -paidAmount);
      accountLedgerMockService.addEntry({
        branchId: params.branchId,
        accountId: payAcc.id,
        accountName: payAcc.name,
        timestamp: now,
        type: 'ADJUSTMENT',
        sourceType: 'EASY_LOAD_PACKAGE_PURCHASE',
        sourceId: purchaseNo,
        direction: 'MONEY_OUT',
        amount: paidAmount,
        reference: params.reference?.trim() || purchaseNo,
        moneyIn: 0,
        moneyOut: paidAmount,
        runningBalance: nextPayBal,
        balanceAfter: nextPayBal,
        userId: auth.user.id,
        actorUserId: auth.user.id,
        userName: auth.user.fullName,
        notes: `Package purchase (${pkg.packageName} ×${quantity}) from ${vendor.vendorName}`,
      });
    }

    if (creditPayable > 0) {
      this.appendEntry({
        vendorId: vendor.id,
        vendorName: vendor.vendorName,
        branchId: params.branchId,
        entryType: 'CREDIT_LOAD_PURCHASE',
        reference: params.reference?.trim() || purchaseNo,
        referenceId: purchaseNo,
        providerId: provider.id,
        debit: 0,
        credit: creditPayable,
        actorUserId: auth.user.id,
        actorUserName: auth.user.fullName,
        timestamp: now,
        notes: `Package Purchase ${purchaseNo}: ${pkg.packageName} ×${quantity}, Cost Rs ${purchaseCost}, Paid Rs ${paidAmount}`,
      });
    }

    const paymentStatus: LoadPurchaseRecord['paymentStatus'] =
      paidAmount === 0 ? 'CREDIT' : creditPayable === 0 ? 'PAID' : 'PARTIAL';

    const record: LoadPurchaseRecord = {
      id: purchaseNo,
      purchaseNo,
      purchaseType: 'PACKAGE',
      branchId: params.branchId,
      branchName,
      vendorId: vendor.id,
      vendorName: vendor.vendorName,
      providerId: provider.id,
      providerName: provider.name,
      loadAccountId: `PKG-${pkg.id}-${params.branchId}`,
      loadAccountName: `${pkg.packageName} Stock`,
      packageId: pkg.id,
      packageName: pkg.packageName,
      packageQuantity: quantity,
      packageUnitCost: unitCost,
      faceValue: 0,
      purchaseCost,
      unitCostFactor: 1,
      paidAmount,
      creditPayable,
      paymentAccountId: payAcc?.id,
      paymentAccountName: payAcc?.name,
      paymentStatus,
      reference: params.reference?.trim(),
      notes: params.notes?.trim(),
      actorUserId: auth.user.id,
      actorUserName: auth.user.fullName,
      timestamp: now,
    };

    this.purchases.unshift(record);
    this.notify();
    return { success: true, purchase: record };
  }

  recordVendorAdjustment(params: {
    branchId: string;
    vendorId: string;
    adjustmentType: 'DEBIT' | 'CREDIT';
    amount: number;
    reason: string;
    reference?: string;
    actorUserId: string;
    timestamp?: string;
  }): { success: boolean; entry?: LoadVendorLedgerEntry; newBalance?: number; error?: string } {
    const auth = validateMgmtActorAndBranch(params.actorUserId, params.branchId, 'Easy Load vendor adjustment');
    if (!auth.ok || !auth.user) return { success: false, error: auth.error };

    const vendor = loadVendorMockService.getVendorById(params.vendorId);
    if (!vendor) return { success: false, error: 'Easy Load vendor not found.' };

    const amt = roundMoney(params.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      return { success: false, error: 'Adjustment amount must be greater than zero.' };
    }
    if (!params.reason?.trim()) {
      return { success: false, error: 'Adjustment reason is required.' };
    }

    const now = params.timestamp || new Date().toISOString();
    const ref = params.reference?.trim() || `ELVA-${params.branchId}-${String(this.entries.length + 1).padStart(4, '0')}`;
    const entry = this.appendEntry({
      vendorId: vendor.id,
      vendorName: vendor.vendorName,
      branchId: params.branchId,
      entryType: 'APPROVED_ADJUSTMENT',
      reference: ref,
      debit: params.adjustmentType === 'DEBIT' ? amt : 0,
      credit: params.adjustmentType === 'CREDIT' ? amt : 0,
      actorUserId: auth.user.id,
      actorUserName: auth.user.fullName,
      timestamp: now,
      notes: params.reason.trim(),
    });

    return { success: true, entry, newBalance: entry.runningBalance };
  }

  getVendorLedgerSummary(
    vendorId: string,
    branchId: string | 'ALL' = 'ALL'
  ): {
    openingPayable: number;
    creditPurchasesCost: number;
    vendorPayments: number;
    vendorReturnsCredits: number;
    adjustmentsNet: number;
    closingBalance: number;
    entries: LoadVendorLedgerEntry[];
  } {
    const entries = this.getEntries(branchId, vendorId);
    const openingPayable = roundMoney(
      entries
        .filter((e) => e.entryType === 'OPENING_BALANCE')
        .reduce((s, e) => s + e.credit - e.debit, 0)
    );
    const creditPurchasesCost = roundMoney(
      entries
        .filter((e) => e.entryType === 'CREDIT_LOAD_PURCHASE')
        .reduce((s, e) => s + e.credit - e.debit, 0)
    );
    const vendorPayments = roundMoney(
      entries
        .filter((e) => e.entryType === 'VENDOR_PAYMENT')
        .reduce((s, e) => s + e.debit - e.credit, 0)
    );
    const vendorReturnsCredits = roundMoney(
      entries
        .filter((e) => e.entryType === 'VENDOR_RETURN')
        .reduce((s, e) => s + e.debit - e.credit, 0)
    );
    const adjustmentsNet = roundMoney(
      entries
        .filter((e) => e.entryType === 'APPROVED_ADJUSTMENT')
        .reduce((s, e) => s + e.credit - e.debit, 0)
    );
    const closingBalance = roundMoney(this.getVendorBalance(vendorId, branchId));

    return {
      openingPayable,
      creditPurchasesCost,
      vendorPayments,
      vendorReturnsCredits,
      adjustmentsNet,
      closingBalance,
      entries,
    };
  }

  getProviderRelatedVendorPayable(
    providerId: string,
    branchId: string | 'ALL' = 'ALL'
  ): {
    totalPayable: number;
    vendors: Array<{ vendorId: string; vendorName: string; attributablePayable: number; totalVendorBalance: number }>;
  } {
    const vendors = loadVendorMockService.getVendors(true);
    const matched: Array<{ vendorId: string; vendorName: string; attributablePayable: number; totalVendorBalance: number }> = [];
    let totalPayable = 0;

    for (const v of vendors) {
      const openBal = Math.max(0, roundMoney(this.getVendorBalance(v.id, branchId)));
      if (openBal <= 0) continue;

      const vPurchases = this.getPurchases(branchId, v.id);
      const vCreditEntries = this.getEntries(branchId, v.id).filter(
        (e) => e.providerId && e.credit > 0
      );

      const creditByProv = new Map<string, number>();
      for (const p of vPurchases) {
        if (p.creditPayable > 0) {
          creditByProv.set(p.providerId, roundMoney((creditByProv.get(p.providerId) || 0) + p.creditPayable));
        }
      }
      if (creditByProv.size === 0) {
        for (const e of vCreditEntries) {
          if (e.providerId) {
            creditByProv.set(e.providerId, roundMoney((creditByProv.get(e.providerId) || 0) + e.credit));
          }
        }
      }

      let share = 0;
      const totalCred = Array.from(creditByProv.values()).reduce((s, val) => s + val, 0);
      if (totalCred > 0) {
        const provCred = creditByProv.get(providerId) || 0;
        if (provCred > 0) {
          share = roundMoney((openBal * provCred) / totalCred);
        }
      } else if (v.providerId === providerId) {
        share = openBal;
      }

      if (share > 0) {
        totalPayable = roundMoney(totalPayable + share);
        matched.push({
          vendorId: v.id,
          vendorName: v.vendorName,
          attributablePayable: share,
          totalVendorBalance: openBal,
        });
      }
    }

    return { totalPayable, vendors: matched };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(LV_ENTRIES_KEY, this.entries);
    savePersistedData(LV_PURCHASES_KEY, this.purchases);
    savePersistedData(LV_PAYMENTS_KEY, this.payments);
    savePersistedData(LV_RETURNS_KEY, this.vendorReturns);
    this.listeners.forEach((l) => l());
  }
}

export const loadVendorLedgerMockService = new LoadVendorLedgerMockService();
