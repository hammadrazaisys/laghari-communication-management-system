/**
 * Centralized Easy Load Transaction Engine
 * Handles Load Sales & Package Sales, Cost-Basis Margin Profit,
 * Walk-In (Full Paid Only) vs Registered Customer Credit (via canonical customerLedgerMockService),
 * Atomic Internal Reversals, and Customer Refund / Credit workflows.
 * Strictly enforces NO TAX and single-branch isolation.
 */

import { paymentAccountMockService } from '../account/paymentAccountMockService';
import { accountLedgerMockService } from '../account/accountLedgerMockService';
import { shiftMockService } from '../shift/shiftMockService';
import { userMockService } from '../user/userMockService';
import { customerMockService } from '../customer/customerMockService';
import { customerLedgerMockService } from '../customer/customerLedgerMockService';
import { calculateEasyLoadTransaction } from './easyLoadCalculation';
import { loadAccountMockService } from './loadAccountMockService';
import { loadPackageMockService } from './loadPackageMockService';
import { loadProviderMockService } from './loadProviderMockService';
import { localDayTimestampIso } from '../../utils/dateRange';
import { isTodayInLocalBusinessDay } from '../../utils/dateRange';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const EASY_LOAD_TXNS_KEY = 'lc_store_easy_load_txns';

export type EasyLoadTransactionStatus = 'SUCCESS' | 'PENDING' | 'FAILED' | 'REVERSED';
export type EasyLoadReversalStatus = 'NONE' | 'REVERSAL_REQUESTED' | 'REVERSED' | 'REJECTED';
export type EasyLoadSaleType = 'LOAD' | 'PACKAGE';
export type EasyLoadPaymentStatus = 'PAID' | 'PARTIAL' | 'UNPAID';

export interface EasyLoadTransaction {
  id: string;
  transactionNo: string;
  saleType: EasyLoadSaleType;
  packageId?: string;
  packageName?: string;
  packageCode?: string;
  packageQuantity?: number;
  isDiscretePackageStock?: boolean;
  providerId: string;
  providerName: string;
  loadAccountId: string;
  loadAccountName: string;
  collectionAccountId: string;
  collectionAccountName: string;
  customerId?: string;
  customerName: string;
  customerMobile: string;
  faceValue: number;
  costBasisSnapshot: number;
  customerCharged: number;
  acquisitionMargin: number;
  surchargeAmount: number;
  serviceFee: number;
  marginProfit: number;
  providerCommission: number;
  taxAmount: 0;
  paidAmount: number;
  outstandingAmount: number;
  refundedAmount: number;
  paymentStatus: EasyLoadPaymentStatus;
  officialReference: string;
  status: EasyLoadTransactionStatus;
  reversalStatus: EasyLoadReversalStatus;
  reversalReason?: string;
  reversedBy?: string;
  reversedById?: string;
  reversedAt?: string;
  branchId: string;
  branchName: string;
  counterId: string;
  counterName: string;
  shiftId: string;
  userId: string;
  userName: string;
  userRole: string;
  createdAt: string;
  postedAt: string;
  notes?: string;
  idempotencyKey?: string;
}

export interface PostEasyLoadParams {
  saleType?: EasyLoadSaleType;
  packageId?: string;
  packageQuantity?: number;
  providerId: string;
  providerName: string;
  loadAccountId: string;
  collectionAccountId?: string;
  customerId?: string;
  customerName?: string;
  customerMobile: string;
  faceValue?: number;
  customerCharged?: number;
  paidAmount?: number;
  providerCommissionRate?: number;
  officialReference?: string;
  notes?: string;
  branchId: string;
  branchName: string;
  counterId: string;
  counterName: string;
  shiftId: string;
  userId: string;
  userName: string;
  userRole: string;
  idempotencyKey?: string;
  postedAt?: string;
}

export interface CollectEasyLoadReceivableParams {
  customerId: string;
  transactionId?: string;
  branchId: string;
  paymentAccountId: string;
  amount: number;
  reference?: string;
  notes?: string;
  actorUserId: string;
  shiftId?: string;
  timestamp?: string;
}

export interface ProcessEasyLoadCustomerRefundParams {
  transactionId: string;
  refundMode: 'ACCOUNT_REFUND' | 'LEDGER_CREDIT';
  refundAccountId?: string;
  refundAmount?: number;
  reason: string;
  actorUserId: string;
  shiftId?: string;
  timestamp?: string;
}

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

class EasyLoadMockService {
  private transactions: EasyLoadTransaction[] = [];
  private idempotencyCache: Map<string, EasyLoadTransaction> = new Map();
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.transactions = loadPersistedData<EasyLoadTransaction[]>(EASY_LOAD_TXNS_KEY, []);
  }

  _hydrateForTests(seedTxns: EasyLoadTransaction[]): void {
    this.idempotencyCache.clear();
    this.transactions = seedTxns.map((t) => ({ ...t }));
    this.listeners.forEach((l) => l());
  }

  getTransactions(branchId?: string | 'ALL'): EasyLoadTransaction[] {
    if (!branchId || branchId === 'ALL') {
      return [...this.transactions];
    }
    return this.transactions.filter((t) => t.branchId === branchId);
  }

  getTransactionById(id: string): EasyLoadTransaction | undefined {
    return this.transactions.find((t) => t.id === id || t.transactionNo === id);
  }

  postTransaction(params: PostEasyLoadParams): {
    success: boolean;
    transaction?: EasyLoadTransaction;
    error?: string;
  } {
    // 1. Idempotency Check
    if (params.idempotencyKey && this.idempotencyCache.has(params.idempotencyKey)) {
      return {
        success: true,
        transaction: this.idempotencyCache.get(params.idempotencyKey),
      };
    }

    // 2. Branch Scope & Actor Check
    if (!params.branchId || params.branchId === 'ALL') {
      return {
        success: false,
        error: 'A specific branch must be selected before posting Easy Load transactions (branch "ALL" prohibited).',
      };
    }

    const registeredActor = userMockService.getUserById((params.userId || '').trim());
    if (registeredActor) {
      if (registeredActor.status !== 'ACTIVE') {
        return { success: false, error: `Inactive user "${registeredActor.fullName}" cannot post Easy Load.` };
      }
      if (
        (registeredActor.role === 'ADMIN' || registeredActor.role === 'SALES') &&
        registeredActor.assignedBranchId &&
        registeredActor.assignedBranchId !== params.branchId
      ) {
        return {
          success: false,
          error: `Cross-branch Easy Load blocked: ${registeredActor.role} belongs to branch ${registeredActor.assignedBranchId}, not ${params.branchId}.`,
        };
      }
    }

    // 3. Active Shift Verification (status, branch)
    const activeShift = shiftMockService.getShiftById(params.shiftId);
    if (!activeShift || activeShift.status !== 'ACTIVE') {
      return {
        success: false,
        error: 'Start your shift before posting an Easy Load transaction.',
      };
    }
    if (activeShift.branchId !== params.branchId) {
      return {
        success: false,
        error: `Shift "${activeShift.id}" belongs to branch ${activeShift.branchId}, not ${params.branchId}.`,
      };
    }

    // 4. Mobile Number Validation
    const cleanMobile = params.customerMobile.replace(/[^0-9]/g, '');
    if (cleanMobile.length !== 11 || !cleanMobile.startsWith('03')) {
      return {
        success: false,
        error: 'Please enter a valid 11-digit Pakistani mobile number (e.g. 03001234567).',
      };
    }

    // 5. Resolve Sale Type / Package / Provider
    let effectiveProviderId = params.providerId;
    let effectiveProviderName = params.providerName;
    let saleType: EasyLoadSaleType = params.saleType || (params.packageId ? 'PACKAGE' : 'LOAD');
    let pkgRecord: ReturnType<typeof loadPackageMockService.getPackageById>;
    let packageQty = 1;
    let isDiscreteUnitPackage = false;
    let resolvedFaceValue = Number(params.faceValue) || 0;
    let resolvedCustomerCharged = params.customerCharged;

    if (saleType === 'PACKAGE' || params.packageId) {
      if (!params.packageId) {
        return { success: false, error: 'Select a valid Load Package before posting a Package Sale.' };
      }
      pkgRecord = loadPackageMockService.getPackageById(params.packageId);
      if (!pkgRecord || pkgRecord.status !== 'ACTIVE') {
        return { success: false, error: 'Selected Load Package is invalid or inactive.' };
      }
      packageQty = Math.floor(Number(params.packageQuantity ?? 1));
      if (!Number.isFinite(packageQty) || packageQty <= 0) {
        return { success: false, error: 'Package quantity must be at least 1.' };
      }
      if (pkgRecord.tracksQuantity) {
        const availQty = loadPackageMockService.getAvailableQuantity(pkgRecord.id, params.branchId) ?? 0;
        if (availQty < packageQty) {
          return {
            success: false,
            error: `Insufficient stock for package "${pkgRecord.packageName}". Available: ${availQty}, Requested: ${packageQty}.`,
          };
        }
        isDiscreteUnitPackage = loadPackageMockService.hasDiscretePurchaseStock(
          pkgRecord.id,
          params.branchId
        );
      }
      saleType = 'PACKAGE';
      effectiveProviderId = pkgRecord.providerId;
      effectiveProviderName = pkgRecord.providerName;
      if (!resolvedFaceValue) resolvedFaceValue = roundMoney(pkgRecord.faceValue * packageQty);
      if (resolvedCustomerCharged === undefined) {
        resolvedCustomerCharged = roundMoney(pkgRecord.defaultSellingPrice * packageQty);
      }
    }

    const providerObj = loadProviderMockService.getProviderById(effectiveProviderId);
    if (providerObj && providerObj.status !== 'ACTIVE') {
      return { success: false, error: `Provider "${providerObj.name}" is inactive.` };
    }

    if (resolvedFaceValue <= 0) {
      return {
        success: false,
        error: 'Load face value amount must be greater than zero.',
      };
    }

    // 6. Load Wallet Existence, Branch & Balance Check
    const loadAcc =
      (params.loadAccountId ? paymentAccountMockService.getAccountById(params.loadAccountId) : undefined) ||
      (isDiscreteUnitPackage
        ? (() => {
            const w = loadAccountMockService.findLoadAccountForProviderAndBranch(
              effectiveProviderId,
              params.branchId
            );
            return w ? paymentAccountMockService.getAccountById(w.id) : undefined;
          })()
        : undefined);

    if (!isDiscreteUnitPackage) {
      if (!loadAcc || loadAcc.status !== 'ACTIVE') {
        return {
          success: false,
          error: 'Selected load account is inactive or not configured.',
        };
      }
      if (loadAcc.type !== 'LOAD_WALLET') {
        return {
          success: false,
          error: `Account "${loadAcc.name}" is not a LOAD_WALLET service float.`,
        };
      }
      if (loadAcc.branchId !== params.branchId) {
        return {
          success: false,
          error: `Cross-branch load wallet blocked: "${loadAcc.name}" belongs to branch ${loadAcc.branchId}.`,
        };
      }
      if (loadAcc.currentBalance < resolvedFaceValue && !loadAcc.allowNegativeBalance) {
        return {
          success: false,
          error: `Insufficient load wallet balance. Available: Rs ${loadAcc.currentBalance.toLocaleString()}, Required: Rs ${resolvedFaceValue.toLocaleString()}`,
        };
      }
    }

    // Preview cost basis without mutating layers yet
    const discreteUnitCost =
      isDiscreteUnitPackage && pkgRecord
        ? loadPackageMockService.getUnitCostForBranch(pkgRecord.id, params.branchId) ??
          pkgRecord.purchaseCost ??
          pkgRecord.faceValue
        : undefined;
    const previewCost = isDiscreteUnitPackage && discreteUnitCost !== undefined
      ? {
          totalCostBasis: roundMoney(discreteUnitCost * packageQty),
          unitCostFactor:
            resolvedFaceValue > 0 ? (discreteUnitCost * packageQty) / resolvedFaceValue : 1.0,
        }
      : loadAccountMockService.consumeCostBasisForLoad(loadAcc!.id, resolvedFaceValue, false);
    const calc = calculateEasyLoadTransaction({
      faceValue: resolvedFaceValue,
      customerCharged: resolvedCustomerCharged,
      costBasis: previewCost.totalCostBasis,
      providerCommissionRate: params.providerCommissionRate,
    });

    if (!calc.isValid) {
      return { success: false, error: calc.error || 'Invalid load calculation parameters.' };
    }

    // 7. Customer & Credit / Paid Validation
    const paidAmount =
      params.paidAmount !== undefined ? roundMoney(params.paidAmount) : calc.customerCharged;
    if (!Number.isFinite(paidAmount) || paidAmount < 0 || paidAmount > calc.customerCharged) {
      return {
        success: false,
        error: `Paid amount (Rs ${paidAmount}) must be between 0 and Customer Charged (Rs ${calc.customerCharged}).`,
      };
    }

    const outstandingAmount = roundMoney(calc.customerCharged - paidAmount);
    let registeredCustomer: ReturnType<typeof customerMockService.getCustomerById>;
    if (params.customerId && params.customerId !== 'WALK-IN') {
      registeredCustomer = customerMockService.getCustomerById(params.customerId);
      if (!registeredCustomer || registeredCustomer.status !== 'ACTIVE') {
        return { success: false, error: `Selected customer "${params.customerId}" is missing or inactive.` };
      }
    }

    if (outstandingAmount > 0 && !registeredCustomer) {
      return {
        success: false,
        error: 'Walk-In customers must pay in full. Select a registered customer to sell Easy Load on partial or unpaid credit.',
      };
    }

    // 8. Collection Account Check (required whenever paidAmount > 0)
    let colAcc: ReturnType<typeof paymentAccountMockService.getAccountById>;
    if (paidAmount > 0) {
      if (!params.collectionAccountId) {
        return { success: false, error: 'Payment collection account is required when collecting payment.' };
      }
      colAcc = paymentAccountMockService.getAccountById(params.collectionAccountId);
      if (!colAcc || colAcc.status !== 'ACTIVE') {
        return {
          success: false,
          error: 'Payment collection account (e.g. Cash Drawer) is required.',
        };
      }
      if (colAcc.type === 'LOAD_WALLET') {
        return {
          success: false,
          error: 'LOAD_WALLET cannot be used as a customer payment collection account.',
        };
      }
      if (colAcc.branchId !== params.branchId) {
        return {
          success: false,
          error: `Cross-branch collection account blocked: "${colAcc.name}" belongs to branch ${colAcc.branchId}.`,
        };
      }
    }

    // 9. Commit Cost Basis, Balances & Ledger Entries
    const committedCost =
      isDiscreteUnitPackage && discreteUnitCost !== undefined
        ? {
            totalCostBasis: roundMoney(discreteUnitCost * packageQty),
            unitCostFactor:
              calc.faceValue > 0 ? (discreteUnitCost * packageQty) / calc.faceValue : 1.0,
          }
        : loadAccountMockService.consumeCostBasisForLoad(loadAcc!.id, calc.faceValue, true);
    const nextNum = (this.transactions.length + 1).toString().padStart(4, '0');
    const nowIso = params.postedAt || new Date().toISOString();
    const officialRef = params.officialReference?.trim() || `EL-${Date.now().toString().slice(-6)}`;
    const paymentStatus: EasyLoadPaymentStatus =
      outstandingAmount === 0 ? 'PAID' : paidAmount === 0 ? 'UNPAID' : 'PARTIAL';

    const newTxn: EasyLoadTransaction = {
      id: `TXN-EL-${nextNum}`,
      transactionNo: `TXN-EL-${nextNum}`,
      saleType,
      packageId: pkgRecord?.id,
      packageName: pkgRecord?.packageName,
      packageCode: pkgRecord?.packageCode,
      packageQuantity: saleType === 'PACKAGE' ? packageQty : undefined,
      isDiscretePackageStock: isDiscreteUnitPackage || undefined,
      providerId: effectiveProviderId,
      providerName: effectiveProviderName,
      loadAccountId: loadAcc?.id || params.loadAccountId || `PKG-STOCK-${effectiveProviderId}`,
      loadAccountName:
        loadAcc?.name ||
        (pkgRecord ? `${pkgRecord.packageName} Stock (${params.branchId})` : effectiveProviderName),
      collectionAccountId: colAcc?.id || '',
      collectionAccountName: colAcc?.name || (outstandingAmount > 0 ? 'Credit Receivable' : 'Cash'),
      customerId: registeredCustomer?.id,
      customerName: registeredCustomer?.name || params.customerName || 'Walk-In Customer',
      customerMobile: cleanMobile,
      faceValue: calc.faceValue,
      costBasisSnapshot: committedCost.totalCostBasis,
      customerCharged: calc.customerCharged,
      acquisitionMargin: calc.acquisitionMargin,
      surchargeAmount: calc.surchargeIncome,
      serviceFee: calc.serviceFeeIncome,
      marginProfit: calc.marginProfit,
      providerCommission: calc.providerCommission,
      taxAmount: 0,
      paidAmount,
      outstandingAmount,
      refundedAmount: 0,
      paymentStatus,
      officialReference: officialRef,
      status: 'SUCCESS',
      reversalStatus: 'NONE',
      branchId: params.branchId,
      branchName: params.branchName,
      counterId: params.counterId,
      counterName: params.counterName,
      shiftId: params.shiftId,
      userId: params.userId,
      userName: params.userName,
      userRole: params.userRole,
      createdAt: nowIso,
      postedAt: nowIso,
      notes: params.notes?.trim() || (pkgRecord ? `Package: ${pkgRecord.packageName}` : ''),
      idempotencyKey: params.idempotencyKey,
    };

    // Consume controlled package stock if tracked (discrete or load-backed)
    if (pkgRecord?.tracksQuantity) {
      loadPackageMockService.consumePackageStock({
        packageId: pkgRecord.id,
        quantity: packageQty,
        branchId: params.branchId,
        referenceId: newTxn.id,
        referenceNo: newTxn.transactionNo,
        actorUserId: params.userId,
        actorUserName: params.userName,
      });
    }

    // Deduct Load Wallet & log movement ONLY when backed by provider load balance (avoid double deduction for discrete purchased packages!)
    if (!isDiscreteUnitPackage && loadAcc) {
      const newLoadBal = paymentAccountMockService.updateBalance(loadAcc.id, -calc.faceValue);
      accountLedgerMockService.addEntry({
        branchId: params.branchId,
        accountId: loadAcc.id,
        accountName: loadAcc.name,
        timestamp: nowIso,
        type: 'EASY_LOAD',
        sourceType: 'EASY_LOAD',
        sourceId: newTxn.id,
        direction: 'MONEY_OUT',
        amount: calc.faceValue,
        reference: newTxn.transactionNo,
        moneyIn: 0,
        moneyOut: calc.faceValue,
        runningBalance: newLoadBal,
        balanceAfter: newLoadBal,
        userId: params.userId,
        actorUserId: params.userId,
        userName: params.userName,
        notes: `${saleType === 'PACKAGE' ? `Package (${pkgRecord?.packageName})` : 'Easy Load'} to ${cleanMobile} (${effectiveProviderName})`,
      });

      loadAccountMockService.recordMovement({
        loadAccountId: loadAcc.id,
        providerId: effectiveProviderId,
        providerName: effectiveProviderName,
        branchId: params.branchId,
        type: saleType === 'PACKAGE' ? 'PACKAGE_SALE' : 'LOAD_SALE',
        referenceId: newTxn.id,
        referenceNo: newTxn.transactionNo,
        faceValueDelta: -calc.faceValue,
        costDelta: -committedCost.totalCostBasis,
        unitCostFactor: committedCost.unitCostFactor,
        balanceAfter: newLoadBal,
        actorUserId: params.userId,
        actorUserName: params.userName,
        timestamp: nowIso,
        notes: `${saleType} to ${cleanMobile} · Cost Basis Rs ${committedCost.totalCostBasis}`,
      });
    }

    // Credit Collection Account for paidAmount only
    if (paidAmount > 0 && colAcc) {
      const newColBal = paymentAccountMockService.updateBalance(colAcc.id, paidAmount);
      accountLedgerMockService.addEntry({
        branchId: params.branchId,
        accountId: colAcc.id,
        accountName: colAcc.name,
        timestamp: nowIso,
        type: 'EASY_LOAD',
        sourceType: 'EASY_LOAD',
        sourceId: newTxn.id,
        direction: 'MONEY_IN',
        amount: paidAmount,
        reference: newTxn.transactionNo,
        moneyIn: paidAmount,
        moneyOut: 0,
        runningBalance: newColBal,
        balanceAfter: newColBal,
        userId: params.userId,
        actorUserId: params.userId,
        userName: params.userName,
        notes: `Collection for ${newTxn.transactionNo} (Paid: Rs ${paidAmount}, Margin: Rs ${calc.marginProfit})`,
      });
    }

    // Post Registered Customer Receivable into ONE canonical Customer Ledger
    if (registeredCustomer && outstandingAmount > 0) {
      customerLedgerMockService.addEntry({
        customerId: registeredCustomer.id,
        customerName: registeredCustomer.name,
        branchId: params.branchId,
        entryType: 'SALE_INVOICE',
        sourceType: 'EASY_LOAD',
        sourceId: newTxn.id,
        referenceId: newTxn.id,
        referenceNo: newTxn.transactionNo,
        description: `${saleType === 'PACKAGE' ? pkgRecord?.packageName : 'Easy Load'} (${effectiveProviderName}) for ${cleanMobile}`,
        debit: calc.customerCharged,
        credit: 0,
        actorUserId: params.userId,
        actorUserName: params.userName,
        timestamp: nowIso,
      });
      if (paidAmount > 0 && colAcc) {
        customerLedgerMockService.addEntry({
          customerId: registeredCustomer.id,
          customerName: registeredCustomer.name,
          branchId: params.branchId,
          entryType: 'PAYMENT_RECEIVED',
          sourceType: 'EASY_LOAD_PAYMENT',
          sourceId: newTxn.id,
          referenceId: newTxn.id,
          referenceNo: newTxn.transactionNo,
          description: `Initial payment (${colAcc.name}) for ${newTxn.transactionNo}`,
          debit: 0,
          credit: paidAmount,
          actorUserId: params.userId,
          actorUserName: params.userName,
          timestamp: nowIso,
        });
      }
    }

    // 10. Update Active Shift Expected Balances
    shiftMockService.recordShiftFinancialEffect(
      params.shiftId,
      colAcc && colAcc.type === 'PHYSICAL_CASH' ? paidAmount : 0,
      'LOAD_WALLET',
      -calc.faceValue
    );
    if (colAcc && (colAcc.type === 'JAZZCASH' || colAcc.type === 'EASYPAISA')) {
      shiftMockService.recordShiftFinancialEffect(params.shiftId, 0, colAcc.type, paidAmount);
    }

    // 11. Save transaction
    this.transactions.unshift(newTxn);
    if (params.idempotencyKey) {
      this.idempotencyCache.set(params.idempotencyKey, newTxn);
    }

    this.notify();
    return { success: true, transaction: newTxn };
  }

  /**
   * Collects an open Easy Load Receivable from a Registered Customer.
   * Uses oldest-outstanding-first allocation (or specific transactionId if supplied).
   * Writes strictly to canonical customerLedgerMockService and PaymentAccount.
   * Generates ZERO new Easy Load income, margin, or commission!
   */
  collectReceivable(params: CollectEasyLoadReceivableParams): {
    success: boolean;
    totalCollected?: number;
    allocations?: Array<{ transactionId: string; transactionNo: string; appliedAmount: number }>;
    error?: string;
  } {
    if (!params.branchId || params.branchId === 'ALL') {
      return { success: false, error: 'Concrete branchId is required for receivable collection.' };
    }
    const actor = userMockService.getUserById((params.actorUserId || '').trim());
    if (!actor || actor.status !== 'ACTIVE') {
      return { success: false, error: 'Active authorized operator is required for collection.' };
    }
    if (
      (actor.role === 'ADMIN' || actor.role === 'SALES') &&
      actor.assignedBranchId &&
      actor.assignedBranchId !== params.branchId
    ) {
      return {
        success: false,
        error: `Cross-branch collection blocked: ${actor.role} assigned to ${actor.assignedBranchId} cannot collect in ${params.branchId}.`,
      };
    }

    const customer = customerMockService.getCustomerById(params.customerId);
    if (!customer) {
      return { success: false, error: 'Registered customer not found.' };
    }

    const amount = roundMoney(params.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return { success: false, error: 'Collection amount must be greater than zero.' };
    }

    const payAcc = paymentAccountMockService.getAccountById(params.paymentAccountId);
    if (!payAcc || payAcc.status !== 'ACTIVE' || payAcc.branchId !== params.branchId) {
      return { success: false, error: 'Active payment account in the selected branch is required.' };
    }
    if (payAcc.type === 'LOAD_WALLET') {
      return { success: false, error: 'LOAD_WALLET cannot collect customer receivable payments.' };
    }

    const openTxns = this.transactions
      .filter(
        (t) =>
          t.status === 'SUCCESS' &&
          t.branchId === params.branchId &&
          t.customerId === params.customerId &&
          t.outstandingAmount > 0 &&
          (!params.transactionId || t.id === params.transactionId)
      )
      .sort((a, b) => new Date(a.postedAt).getTime() - new Date(b.postedAt).getTime());

    const totalOpen = roundMoney(openTxns.reduce((s, t) => s + t.outstandingAmount, 0));
    if (totalOpen <= 0) {
      return { success: false, error: 'No open Easy Load receivables found for this customer in this branch.' };
    }
    if (amount > totalOpen) {
      return {
        success: false,
        error: `Collection amount (Rs ${amount}) exceeds open Easy Load balance (Rs ${totalOpen}).`,
      };
    }

    const nowIso = params.timestamp || new Date().toISOString();
    let remaining = amount;
    const allocations: Array<{ transactionId: string; transactionNo: string; appliedAmount: number }> = [];

    for (const txn of openTxns) {
      if (remaining <= 0) break;
      const take = roundMoney(Math.min(txn.outstandingAmount, remaining));
      txn.paidAmount = roundMoney(txn.paidAmount + take);
      txn.outstandingAmount = roundMoney(txn.outstandingAmount - take);
      txn.paymentStatus = txn.outstandingAmount === 0 ? 'PAID' : 'PARTIAL';
      remaining = roundMoney(remaining - take);
      allocations.push({ transactionId: txn.id, transactionNo: txn.transactionNo, appliedAmount: take });

      customerLedgerMockService.addEntry({
        customerId: customer.id,
        customerName: customer.name,
        branchId: params.branchId,
        entryType: 'PAYMENT_RECEIVED',
        sourceType: 'EASY_LOAD_RECEIVABLE_COLLECTION',
        sourceId: txn.id,
        referenceId: txn.id,
        referenceNo: params.reference?.trim() || `EL-COL-${txn.transactionNo}`,
        description: `Receivable payment received (${payAcc.name}) for ${txn.transactionNo}`,
        debit: 0,
        credit: take,
        actorUserId: actor.id,
        actorUserName: actor.fullName,
        timestamp: nowIso,
        notes: params.notes,
      });
    }

    const nextBal = paymentAccountMockService.updateBalance(payAcc.id, amount);
    accountLedgerMockService.addEntry({
      branchId: params.branchId,
      accountId: payAcc.id,
      accountName: payAcc.name,
      timestamp: nowIso,
      type: 'CUSTOMER_PAYMENT',
      sourceType: 'EASY_LOAD_RECEIVABLE_COLLECTION',
      sourceId: allocations[0]?.transactionId || customer.id,
      direction: 'MONEY_IN',
      amount,
      reference: params.reference?.trim() || `EL-COL-${customer.id}`,
      moneyIn: amount,
      moneyOut: 0,
      runningBalance: nextBal,
      balanceAfter: nextBal,
      userId: actor.id,
      actorUserId: actor.id,
      userName: actor.fullName,
      notes: `Easy Load receivable collection from ${customer.name}`,
    });

    if (params.shiftId && payAcc.type === 'PHYSICAL_CASH') {
      shiftMockService.recordShiftFinancialEffect(params.shiftId, amount, 'PHYSICAL_CASH', 0);
    }

    this.notify();
    return { success: true, totalCollected: amount, allocations };
  }

  requestReversal(transactionId: string, reason: string): { success: boolean; error?: string } {
    const txn = this.transactions.find((t) => t.id === transactionId);
    if (!txn) return { success: false, error: 'Transaction not found.' };
    if (txn.status !== 'SUCCESS') {
      return { success: false, error: 'Only successful transactions can be reversed.' };
    }
    if (txn.reversalStatus === 'REVERSED') {
      return { success: false, error: 'Already reversed.' };
    }

    txn.reversalStatus = 'REVERSAL_REQUESTED';
    txn.reversalReason = reason.trim();
    this.notify();
    return { success: true };
  }

  /**
   * Easy Load Category A Correction: Internal Transaction Reversal
   * Pre-validates ALL preconditions before mutating ANY account, ledger, or transaction state.
   */
  approveReversal(
    transactionId: string,
    reviewerOrName:
      | string
      | { id: string; fullName: string; role?: string },
    providerResolutionNotes?: string,
    explicitReviewerId?: string
  ): { success: boolean; error?: string } {
    const txn = this.transactions.find(
      (t) => t.id === transactionId || t.transactionNo === transactionId
    );
    if (!txn) {
      return { success: false, error: 'Easy Load transaction not found.' };
    }
    if (txn.status === 'REVERSED' || txn.reversalStatus === 'REVERSED') {
      return {
        success: false,
        error: `Duplicate reversal blocked: transaction ${txn.transactionNo} has already been reversed.`,
      };
    }
    if (txn.status !== 'SUCCESS') {
      return {
        success: false,
        error: `Transaction ${txn.transactionNo} is in ${txn.status} status and cannot be reversed.`,
      };
    }

    const reviewerLookupKey =
      typeof reviewerOrName === 'object'
        ? reviewerOrName.id
        : explicitReviewerId || reviewerOrName;

    const allKnownUsers = userMockService.getUsers('SUPER_ADMIN');
    const reviewer =
      userMockService.getUserById((reviewerLookupKey || '').trim()) ||
      allKnownUsers.find(
        (u) => u.fullName.toLowerCase() === String(reviewerLookupKey || '').trim().toLowerCase()
      );

    if (!reviewer) {
      return {
        success: false,
        error: `Reviewer "${String(reviewerLookupKey || '')}" not found in canonical user registry.`,
      };
    }
    if (reviewer.status !== 'ACTIVE') {
      return {
        success: false,
        error: `Inactive reviewer "${reviewer.fullName}" cannot approve reversals.`,
      };
    }
    if (reviewer.role !== 'ADMIN' && reviewer.role !== 'SUPER_ADMIN') {
      return {
        success: false,
        error: `Unauthorized role: ${reviewer.role} personnel cannot approve Easy Load reversals.`,
      };
    }
    if (reviewer.role === 'ADMIN' && reviewer.assignedBranchId !== txn.branchId) {
      return {
        success: false,
        error: `Cross-branch reversal blocked: Admin "${reviewer.fullName}" (${reviewer.assignedBranchId}) cannot reverse branch ${txn.branchId} transactions.`,
      };
    }

    const loadAcc = txn.isDiscretePackageStock
      ? undefined
      : paymentAccountMockService.getAccountById(txn.loadAccountId);
    if (!txn.isDiscretePackageStock) {
      if (!loadAcc || loadAcc.status !== 'ACTIVE') {
        return {
          success: false,
          error: `Load wallet "${txn.loadAccountName}" is missing or inactive; reversal aborted.`,
        };
      }
      if (loadAcc.branchId !== txn.branchId) {
        return {
          success: false,
          error: `Branch mismatch on load wallet "${loadAcc.name}".`,
        };
      }
    }

    const refundCashRequired = roundMoney(txn.paidAmount - (txn.refundedAmount || 0));
    let colAcc: ReturnType<typeof paymentAccountMockService.getAccountById>;
    if (refundCashRequired > 0) {
      colAcc = paymentAccountMockService.getAccountById(txn.collectionAccountId);
      if (!colAcc || colAcc.status !== 'ACTIVE') {
        return {
          success: false,
          error: `Collection account "${txn.collectionAccountName}" is missing or inactive; reversal aborted.`,
        };
      }
      if (colAcc.branchId !== txn.branchId) {
        return {
          success: false,
          error: `Branch mismatch on collection account "${colAcc.name}".`,
        };
      }
      if (colAcc.currentBalance < refundCashRequired && !colAcc.allowNegativeBalance) {
        return {
          success: false,
          error: `Insufficient balance in "${colAcc.name}" to refund customer charge. Available: Rs ${colAcc.currentBalance.toLocaleString()}, Required: Rs ${refundCashRequired.toLocaleString()}. Reversal aborted with zero state changes.`,
        };
      }
    }

    const nowIso = new Date().toISOString();
    const revRef = `REV-${txn.transactionNo}`;

    if (txn.packageId) {
      loadPackageMockService.restorePackageStock({
        packageId: txn.packageId,
        quantity: txn.packageQuantity || 1,
        branchId: txn.branchId,
        referenceId: txn.id,
        referenceNo: revRef,
        actorUserId: reviewer.id,
        actorUserName: reviewer.fullName,
        reason: providerResolutionNotes || `Reversal of ${txn.transactionNo}`,
      });
    }

    if (!txn.isDiscretePackageStock && loadAcc) {
      const nextLoadBalance = paymentAccountMockService.updateBalance(loadAcc.id, txn.faceValue);
      loadAccountMockService.restoreCostBasisForReversal({
        loadAccountId: loadAcc.id,
        providerId: txn.providerId,
        branchId: txn.branchId,
        faceValue: txn.faceValue,
        costBasis: txn.costBasisSnapshot,
        referenceNo: revRef,
        timestamp: nowIso,
      });

      accountLedgerMockService.addEntry({
        branchId: txn.branchId,
        accountId: loadAcc.id,
        accountName: loadAcc.name,
        timestamp: nowIso,
        type: 'REVERSAL',
        sourceType: 'EASY_LOAD_REVERSAL',
        sourceId: txn.id,
        direction: 'MONEY_IN',
        amount: txn.faceValue,
        reference: revRef,
        moneyIn: txn.faceValue,
        moneyOut: 0,
        runningBalance: nextLoadBalance,
        balanceAfter: nextLoadBalance,
        userId: reviewer.id,
        actorUserId: reviewer.id,
        userName: reviewer.fullName,
        reversalLinkage: txn.transactionNo,
        notes: `Reversal of Easy Load ${txn.transactionNo}: ${providerResolutionNotes || 'Customer refund'}`,
      });

      loadAccountMockService.recordMovement({
        loadAccountId: loadAcc.id,
        providerId: txn.providerId,
        providerName: txn.providerName,
        branchId: txn.branchId,
        type: 'INTERNAL_REVERSAL',
        referenceId: txn.id,
        referenceNo: revRef,
        faceValueDelta: txn.faceValue,
        costDelta: txn.costBasisSnapshot,
        unitCostFactor: txn.faceValue > 0 ? txn.costBasisSnapshot / txn.faceValue : 1.0,
        balanceAfter: nextLoadBalance,
        actorUserId: reviewer.id,
        actorUserName: reviewer.fullName,
        timestamp: nowIso,
        notes: providerResolutionNotes || 'Internal transaction reversal',
      });
    }

    if (refundCashRequired > 0 && colAcc) {
      const nextColBalance = paymentAccountMockService.updateBalance(
        colAcc.id,
        -refundCashRequired
      );
      accountLedgerMockService.addEntry({
        branchId: txn.branchId,
        accountId: colAcc.id,
        accountName: colAcc.name,
        timestamp: nowIso,
        type: 'REVERSAL',
        sourceType: 'EASY_LOAD_REVERSAL',
        sourceId: txn.id,
        direction: 'MONEY_OUT',
        amount: refundCashRequired,
        reference: revRef,
        moneyIn: 0,
        moneyOut: refundCashRequired,
        runningBalance: nextColBalance,
        balanceAfter: nextColBalance,
        userId: reviewer.id,
        actorUserId: reviewer.id,
        userName: reviewer.fullName,
        reversalLinkage: txn.transactionNo,
        notes: `Reversal cash/account refund for ${txn.transactionNo}`,
      });
    }

    // Clear any open customer receivable on Customer Ledger via RETURN_CREDIT
    if (txn.customerId && txn.outstandingAmount > 0) {
      customerLedgerMockService.addEntry({
        customerId: txn.customerId,
        customerName: txn.customerName,
        branchId: txn.branchId,
        entryType: 'RETURN_CREDIT',
        sourceType: 'EASY_LOAD_REVERSAL',
        sourceId: txn.id,
        referenceId: txn.id,
        referenceNo: revRef,
        description: `Reversal credit for ${txn.transactionNo}`,
        debit: 0,
        credit: txn.outstandingAmount,
        actorUserId: reviewer.id,
        actorUserName: reviewer.fullName,
        timestamp: nowIso,
      });
    }

    shiftMockService.recordShiftFinancialEffect(
      txn.shiftId,
      colAcc && colAcc.type === 'PHYSICAL_CASH' ? -refundCashRequired : 0,
      'LOAD_WALLET',
      txn.faceValue
    );
    if (colAcc && (colAcc.type === 'JAZZCASH' || colAcc.type === 'EASYPAISA')) {
      shiftMockService.recordShiftFinancialEffect(txn.shiftId, 0, colAcc.type, -refundCashRequired);
    }

    txn.status = 'REVERSED';
    txn.reversalStatus = 'REVERSED';
    txn.reversedBy = reviewer.fullName;
    txn.reversedById = reviewer.id;
    txn.reversedAt = nowIso;
    txn.outstandingAmount = 0;

    this.notify();
    return { success: true };
  }

  /**
   * Easy Load Category C Correction: Customer Refund / Receivable Credit
   * Separates customer refund settlement cleanly from internal typo reversals and vendor returns.
   */
  processCustomerRefund(params: ProcessEasyLoadCustomerRefundParams): {
    success: boolean;
    refundedAmount?: number;
    receivableReduced?: number;
    error?: string;
  } {
    const txn = this.getTransactionById(params.transactionId);
    if (!txn) return { success: false, error: 'Transaction not found.' };
    if (txn.status !== 'SUCCESS') {
      return { success: false, error: 'Only active SUCCESS Easy Load transactions can be refunded.' };
    }

    const actor = userMockService.getUserById((params.actorUserId || '').trim());
    if (!actor || actor.status !== 'ACTIVE') {
      return { success: false, error: 'Active authorized user required.' };
    }
    if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'ADMIN') {
      return { success: false, error: 'Only Admin / Super Admin may process customer refunds/credits.' };
    }
    if (actor.role === 'ADMIN' && actor.assignedBranchId !== txn.branchId) {
      return { success: false, error: 'Cross-branch refund blocked.' };
    }

    const refundableLimit = roundMoney(txn.customerCharged - (txn.refundedAmount || 0));
    const amount = roundMoney(params.refundAmount ?? refundableLimit);
    if (!Number.isFinite(amount) || amount <= 0 || amount > refundableLimit) {
      return {
        success: false,
        error: `Refund amount (Rs ${amount}) must be > 0 and <= refundable limit (Rs ${refundableLimit}).`,
      };
    }

    const nowIso = params.timestamp || new Date().toISOString();
    const refNo = `ELCR-${txn.transactionNo}-${Date.now().toString().slice(-4)}`;
    let receivableReduced = 0;
    let cashPaidOut = 0;

    if (params.refundMode === 'LEDGER_CREDIT') {
      if (!txn.customerId) {
        return { success: false, error: 'Customer Ledger credit requires a registered customer.' };
      }
      receivableReduced = roundMoney(Math.min(txn.outstandingAmount, amount));
      txn.outstandingAmount = roundMoney(txn.outstandingAmount - receivableReduced);
      customerLedgerMockService.addEntry({
        customerId: txn.customerId,
        customerName: txn.customerName,
        branchId: txn.branchId,
        entryType: 'RETURN_CREDIT',
        sourceType: 'EASY_LOAD_CUSTOMER_CREDIT',
        sourceId: txn.id,
        referenceId: txn.id,
        referenceNo: refNo,
        description: `Easy Load customer credit on ${txn.transactionNo}: ${params.reason}`,
        debit: 0,
        credit: amount,
        actorUserId: actor.id,
        actorUserName: actor.fullName,
        timestamp: nowIso,
      });
    } else {
      const targetAccId = params.refundAccountId || txn.collectionAccountId;
      const refundAcc = paymentAccountMockService.getAccountById(targetAccId);
      if (!refundAcc || refundAcc.status !== 'ACTIVE' || refundAcc.branchId !== txn.branchId) {
        return { success: false, error: 'Valid branch refund account required.' };
      }
      if (refundAcc.currentBalance < amount && !refundAcc.allowNegativeBalance) {
        return {
          success: false,
          error: `Insufficient balance in ${refundAcc.name} for customer refund (Rs ${amount}).`,
        };
      }
      cashPaidOut = amount;
      const nextBal = paymentAccountMockService.updateBalance(refundAcc.id, -amount);
      accountLedgerMockService.addEntry({
        branchId: txn.branchId,
        accountId: refundAcc.id,
        accountName: refundAcc.name,
        timestamp: nowIso,
        type: 'REVERSAL',
        sourceType: 'EASY_LOAD_CUSTOMER_REFUND',
        sourceId: txn.id,
        direction: 'MONEY_OUT',
        amount,
        reference: refNo,
        moneyIn: 0,
        moneyOut: amount,
        runningBalance: nextBal,
        balanceAfter: nextBal,
        userId: actor.id,
        actorUserId: actor.id,
        userName: actor.fullName,
        notes: `Customer refund on ${txn.transactionNo}: ${params.reason}`,
      });
      if (params.shiftId && refundAcc.type === 'PHYSICAL_CASH') {
        shiftMockService.recordShiftFinancialEffect(params.shiftId, -amount, 'PHYSICAL_CASH', 0);
      }
    }

    txn.refundedAmount = roundMoney((txn.refundedAmount || 0) + amount);
    // Reduce net marginProfit proportionally by refund ratio so income never stays inflated
    const ratio = txn.customerCharged > 0 ? amount / txn.customerCharged : 0;
    const feeReduction = roundMoney(txn.marginProfit * ratio);
    txn.marginProfit = roundMoney(Math.max(0, txn.marginProfit - feeReduction));
    txn.serviceFee = txn.marginProfit;
    txn.providerCommission = roundMoney(Math.max(0, txn.providerCommission * (1 - ratio)));
    txn.paymentStatus = txn.outstandingAmount === 0 ? 'PAID' : 'PARTIAL';

    this.notify();
    return {
      success: true,
      refundedAmount: cashPaidOut > 0 ? cashPaidOut : amount,
      receivableReduced,
    };
  }

  rejectReversal(transactionId: string, reason: string): { success: boolean; error?: string } {
    const txn = this.transactions.find((t) => t.id === transactionId);
    if (!txn) return { success: false, error: 'Transaction not found.' };
    txn.reversalStatus = 'REJECTED';
    txn.reversalReason = reason;
    this.notify();
    return { success: true };
  }

  getTodayMetrics(branchId?: string | 'ALL', referenceDate: Date | string = new Date()) {
    const list = this.getTransactions(branchId).filter((t) =>
      isTodayInLocalBusinessDay(t.postedAt || t.createdAt, referenceDate)
    );
    const postedList = list.filter((t) => t.status === 'SUCCESS');
    const reversedList = list.filter((t) => t.status === 'REVERSED');
    const failedList = list.filter((t) => t.status === 'FAILED');

    const totalFaceValue = roundMoney(postedList.reduce((sum, t) => sum + t.faceValue, 0));
    const totalCustomerCollections = roundMoney(
      postedList.reduce((sum, t) => sum + t.customerCharged, 0)
    );
    const totalServiceFeeIncome = roundMoney(
      postedList.reduce((sum, t) => sum + (t.marginProfit ?? t.serviceFee), 0)
    );
    const totalProviderCommission = roundMoney(
      postedList.reduce((sum, t) => sum + t.providerCommission, 0)
    );
    const totalEasyLoadIncome = roundMoney(totalServiceFeeIncome + totalProviderCommission);

    return {
      totalFaceValue,
      totalCustomerCollections,
      totalServiceFeeIncome,
      totalMarginProfit: totalServiceFeeIncome,
      totalProviderCommission,
      totalEasyLoadIncome,
      transactionCount: list.length,
      postedCount: postedList.length,
      failedCount: failedList.length,
      reversedCount: reversedList.length,
    };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(EASY_LOAD_TXNS_KEY, this.transactions);
    this.listeners.forEach((l) => l());
  }
}

export const easyLoadMockService = new EasyLoadMockService();
