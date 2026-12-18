/**
 * Centralized Mock Service for the Money Services Transaction Engine.
 * Handles atomic posting, balance validation, double-entry ledger effects,
 * idempotency, duplicate reference detection, and safe reversal workflows.
 */

import {
  MoneyServiceTransaction,
  MoneyServiceTransactionType,
  MoneyServiceDirection,
  FeeRuleSnapshot,
  ReversalReasonCode,
} from '../../types/moneyService';
import { calculateMoneyServiceTransaction } from '../../utils/financial';
import { paymentAccountMockService } from '../account/paymentAccountMockService';
import { accountLedgerMockService } from '../account/accountLedgerMockService';
import { serviceFeeIncomeMockService } from './serviceFeeIncomeMockService';
import { moneyServiceReversalRequestMockService } from './moneyServiceReversalRequestMockService';
import { shiftMockService } from '../shift/shiftMockService';
import { feeRuleMockService } from '../fee/feeRuleMockService';
import { userMockService } from '../user/userMockService';
import { customerMockService } from '../customer/customerMockService';
import { customerLedgerMockService } from '../customer/customerLedgerMockService';
import { isTodayInLocalBusinessDay, localDayTimestampIso } from '../../utils/dateRange';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const MS_TXNS_KEY = 'lc_store_ms_txns';

export interface PostMoneyServiceParams {
  transactionType: MoneyServiceTransactionType;
  providerId: string;
  providerName: string;
  sourceAccountId: string;
  destinationAccountId?: string;
  cashAccountId?: string;
  customerId?: string;
  customerName?: string;
  serviceAmount: number;
  paidAmount?: number;
  customerMobile: string;
  destinationReference?: string;
  senderReference?: string;
  officialReference: string;
  feeRuleId?: string;
  manualFeeOverride?: number;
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
  direction?: MoneyServiceDirection;
  postedAt?: string;
  scanId?: string;
}

export interface CollectMoneyServiceReceivableParams {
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

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

class MoneyServiceMockService {
  private transactions: MoneyServiceTransaction[] = [];
  private idempotencyCache: Map<string, MoneyServiceTransaction> = new Map();
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.transactions = loadPersistedData<MoneyServiceTransaction[]>(MS_TXNS_KEY, []);
  }

  _hydrateForTests(seedTxns: MoneyServiceTransaction[]): void {
    this.idempotencyCache.clear();
    this.transactions = seedTxns.map((t) => ({ ...t }));
    this.listeners.forEach((l) => l());
  }

  getTransactions(branchId?: string | 'ALL'): MoneyServiceTransaction[] {
    if (!branchId || branchId === 'ALL') {
      return [...this.transactions];
    }
    return this.transactions.filter((t) => t.branchId === branchId);
  }

  getAllTransactions(): MoneyServiceTransaction[] {
    return [...this.transactions];
  }

  getTransactionById(id: string): MoneyServiceTransaction | undefined {
    return this.transactions.find((t) => t.id === id || t.transactionNo === id);
  }

  getTransactionByReference(providerName: string, officialReference: string): MoneyServiceTransaction | undefined {
    return this.transactions.find(
      (t) =>
        t.providerName.toLowerCase() === providerName.toLowerCase() &&
        t.officialReference.trim().toLowerCase() === officialReference.trim().toLowerCase() &&
        t.status !== 'CANCELLED'
    );
  }

  getTodayMetrics(branchId?: string | 'ALL', referenceDate: Date | string = new Date()) {
    const allInDay = this.getTransactions(branchId).filter((t) =>
      isTodayInLocalBusinessDay(t.postedAt || t.createdAt, referenceDate)
    );
    const list = allInDay.filter((t) => t.status === 'POSTED');
    const reversedList = allInDay.filter((t) => t.status === 'REVERSED');
    const sendList = list.filter((t) => t.transactionType === 'SEND_MONEY');
    const cashOutList = list.filter((t) => t.transactionType === 'CASH_OUT');

    const totalServiceAmount = list.reduce((sum, t) => sum + t.serviceAmount, 0);
    const totalFeeIncome = list.reduce((sum, t) => sum + t.feeAmount, 0);
    const sendMoneyTotal = sendList.reduce((sum, t) => sum + t.serviceAmount, 0);
    const cashOutTotal = cashOutList.reduce((sum, t) => sum + t.serviceAmount, 0);

    return {
      totalServiceAmount,
      totalFeeIncome,
      sendMoneyTotal,
      cashOutTotal,
      transactionCount: list.length,
      sendCount: sendList.length,
      cashOutCount: cashOutList.length,
      reversedCount: reversedList.length,
    };
  }

  /**
   * ATOMIC MONEY SERVICE TRANSACTION POSTING
   */
  postTransaction(params: PostMoneyServiceParams): {
    success: boolean;
    transaction?: MoneyServiceTransaction;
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
        error: 'A specific branch must be selected before posting Money Service transactions (branch "ALL" prohibited).',
      };
    }

    const registeredActor = userMockService.getUserById((params.userId || '').trim());
    if (registeredActor) {
      if (registeredActor.status !== 'ACTIVE') {
        return {
          success: false,
          error: `Inactive user "${registeredActor.fullName}" cannot post Money Service transactions.`,
        };
      }
      if (
        (registeredActor.role === 'ADMIN' || registeredActor.role === 'SALES') &&
        registeredActor.assignedBranchId &&
        registeredActor.assignedBranchId !== params.branchId
      ) {
        return {
          success: false,
          error: `Cross-branch Money Service blocked: ${registeredActor.role} belongs to branch ${registeredActor.assignedBranchId}, not ${params.branchId}.`,
        };
      }
    }

    // 3. Shift Verification
    const activeShift = shiftMockService.getShiftById(params.shiftId);
    if (!activeShift || activeShift.status !== 'ACTIVE') {
      return {
        success: false,
        error: 'An ACTIVE shift session is required before posting financial transactions.',
      };
    }
    if (activeShift.branchId !== params.branchId) {
      return {
        success: false,
        error: `Shift "${activeShift.id}" belongs to branch ${activeShift.branchId}, not ${params.branchId}.`,
      };
    }

    // 4. Official Reference Duplicate Check
    const trimmedRef = params.officialReference.trim();
    if (!trimmedRef) {
      return {
        success: false,
        error: 'Official transaction reference / ID is required.',
      };
    }

    const existingWithRef = this.getTransactionByReference(params.providerName, trimmedRef);
    if (existingWithRef) {
      return {
        success: false,
        error: `This official reference (${trimmedRef}) has already been recorded for ${params.providerName} in transaction #${existingWithRef.transactionNo}.`,
      };
    }

    // 5. Principal Amount Check
    const principalAmount = roundMoney(params.serviceAmount);
    if (!Number.isFinite(principalAmount) || principalAmount <= 0) {
      return { success: false, error: 'Service principal amount must be greater than zero.' };
    }

    // 6. Accounts Verification (strictly branch-scoped)
    const sourceAccount = paymentAccountMockService.getAccountById(params.sourceAccountId);
    if (!sourceAccount || sourceAccount.status !== 'ACTIVE') {
      return {
        success: false,
        error: 'Selected digital/wallet account is invalid or inactive.',
      };
    }
    if (sourceAccount.type === 'LOAD_WALLET') {
      return {
        success: false,
        error: 'LOAD_WALLET accounts cannot be used for Money Services.',
      };
    }
    if (sourceAccount.branchId !== params.branchId) {
      return {
        success: false,
        error: `Cross-branch account blocked: "${sourceAccount.name}" belongs to branch ${sourceAccount.branchId}, not ${params.branchId}.`,
      };
    }

    let destinationAccount: ReturnType<typeof paymentAccountMockService.getAccountById>;
    if (params.destinationAccountId) {
      destinationAccount = paymentAccountMockService.getAccountById(params.destinationAccountId);
      if (!destinationAccount || destinationAccount.status !== 'ACTIVE') {
        return {
          success: false,
          error: 'Selected destination (To) account is invalid or inactive.',
        };
      }
      if (destinationAccount.id === sourceAccount.id) {
        return {
          success: false,
          error: 'From Account and To Account must be different accounts.',
        };
      }
      if (destinationAccount.type === 'LOAD_WALLET') {
        return {
          success: false,
          error: 'LOAD_WALLET accounts cannot be used as Money Service transfer destinations.',
        };
      }
      if (destinationAccount.branchId !== params.branchId) {
        return {
          success: false,
          error: `Cross-branch destination account blocked: "${destinationAccount.name}" belongs to branch ${destinationAccount.branchId}.`,
        };
      }
    }

    const branchAccounts = paymentAccountMockService.getAccounts(params.branchId);
    const cashAccount = params.cashAccountId
      ? paymentAccountMockService.getAccountById(params.cashAccountId)
      : paymentAccountMockService.getAuthorizedPosAccounts(
          params.userId,
          params.userRole,
          params.branchId,
          'CASH'
        )[0];

    if (!cashAccount || cashAccount.status !== 'ACTIVE') {
      return {
        success: false,
        error: 'No active physical cash till / collection account found for this branch.',
      };
    }
    if (cashAccount.type !== 'PHYSICAL_CASH' || cashAccount.id === sourceAccount.id) {
      return {
        success: false,
        error: 'Physical cash custody (PHYSICAL_CASH) must remain separate from Money Service digital accounts.',
      };
    }
    if (cashAccount.branchId !== params.branchId) {
      return {
        success: false,
        error: `Cross-branch till account blocked: "${cashAccount.name}" belongs to ${cashAccount.branchId}.`,
      };
    }
    const cashAuth = paymentAccountMockService.isUserAuthorizedForPosAccount(
      cashAccount,
      params.userId,
      params.userRole,
      params.branchId
    );
    if (!cashAuth.authorized) {
      return {
        success: false,
        error: cashAuth.reason || `Not authorized to operate cash till "${cashAccount.name}".`,
      };
    }

    // 7. Fee Rule and Calculation (manual override supported!)
    const feeRule = params.feeRuleId ? feeRuleMockService.getRuleById(params.feeRuleId) : null;
    const isAccountToAccount = Boolean(
      destinationAccount &&
        (params.direction === 'ACCOUNT_TO_ACCOUNT' ||
          params.transactionType === 'SERVICE_TRANSFER' ||
          params.transactionType === 'OTHER_SERVICE')
    );

    const calc = calculateMoneyServiceTransaction({
      transactionType: params.transactionType,
      serviceAmount: principalAmount,
      feeRule,
      manualFee: params.manualFeeOverride,
      direction: isAccountToAccount ? 'ACCOUNT_TO_ACCOUNT' : params.direction,
      hasDestinationAccount: Boolean(destinationAccount),
    });

    // 8. Customer & Credit / Paid Amount Validation
    let registeredCustomer: ReturnType<typeof customerMockService.getCustomerById>;
    if (params.customerId && params.customerId !== 'WALK-IN') {
      registeredCustomer = customerMockService.getCustomerById(params.customerId);
      if (!registeredCustomer || registeredCustomer.status !== 'ACTIVE') {
        return {
          success: false,
          error: `Selected customer "${params.customerId}" is missing or inactive.`,
        };
      }
    }

    const isCashOut = params.transactionType === 'CASH_OUT' || params.direction === 'INBOUND';
    const totalExpectedFromCustomer = isCashOut ? 0 : calc.customerPays;
    const paidAmount =
      isCashOut
        ? 0
        : params.paidAmount !== undefined
        ? roundMoney(params.paidAmount)
        : totalExpectedFromCustomer;

    if (!isCashOut && (!Number.isFinite(paidAmount) || paidAmount < 0 || paidAmount > totalExpectedFromCustomer)) {
      return {
        success: false,
        error: `Paid amount (Rs ${paidAmount}) must be between 0 and Rs ${totalExpectedFromCustomer}.`,
      };
    }

    const outstandingAmount = isCashOut ? 0 : roundMoney(totalExpectedFromCustomer - paidAmount);
    if (outstandingAmount > 0 && !registeredCustomer) {
      return {
        success: false,
        error: 'Walk-In customers must settle in full. Select a registered customer to post on credit.',
      };
    }

    // Effective cash effect adjusts for unpaid credit receivable when SEND_MONEY / SERVICE_TRANSFER / OTHER_SERVICE
    const effectiveCashEffect = isCashOut ? calc.cashEffect : paidAmount;

    // 9. Account Balance Validations (no negative clamping!)
    if (calc.walletEffect < 0) {
      const needed = Math.abs(calc.walletEffect);
      if (sourceAccount.currentBalance < needed && !sourceAccount.allowNegativeBalance) {
        return {
          success: false,
          error: `Insufficient wallet balance in ${sourceAccount.name}. Available: Rs ${sourceAccount.currentBalance.toLocaleString()}, Required: Rs ${needed.toLocaleString()}.`,
        };
      }
    }

    if (effectiveCashEffect < 0) {
      const neededCash = Math.abs(effectiveCashEffect);
      if (cashAccount.currentBalance < neededCash && !cashAccount.allowNegativeBalance) {
        return {
          success: false,
          error: `Insufficient physical cash in ${cashAccount.name} for this payout. Available: Rs ${cashAccount.currentBalance.toLocaleString()}, Required Payout: Rs ${neededCash.toLocaleString()}.`,
        };
      }
    }

    // 10. Atomic Posting Execution
    const timestamp = params.postedAt || new Date().toISOString();
    const newTxnNo = `TXN-MS-${(this.transactions.length + 1).toString().padStart(4, '0')}`;
    const newTxnId = newTxnNo;

    // A. Update Payment Account Balances
    if (effectiveCashEffect !== 0) {
      const nextCashBal = paymentAccountMockService.updateBalance(cashAccount.id, effectiveCashEffect);
      accountLedgerMockService.addEntry({
        branchId: params.branchId,
        accountId: cashAccount.id,
        accountName: cashAccount.name,
        timestamp,
        type: 'MONEY_SERVICE',
        sourceType: 'MONEY_SERVICE',
        sourceId: newTxnId,
        reference: `${newTxnNo} · ${params.providerName} (${trimmedRef})`,
        moneyIn: effectiveCashEffect > 0 ? effectiveCashEffect : 0,
        moneyOut: effectiveCashEffect < 0 ? Math.abs(effectiveCashEffect) : 0,
        runningBalance: nextCashBal,
        balanceAfter: nextCashBal,
        userId: params.userId,
        actorUserId: params.userId,
        userName: params.userName,
        notes: `Money Service: ${params.transactionType} · Fee Rs ${calc.feeAmount}${outstandingAmount > 0 ? ` (Credit Rs ${outstandingAmount})` : ''}`,
      });
    }

    const nextWalletBal = paymentAccountMockService.updateBalance(sourceAccount.id, calc.walletEffect);
    accountLedgerMockService.addEntry({
      branchId: params.branchId,
      accountId: sourceAccount.id,
      accountName: sourceAccount.name,
      timestamp,
      type: 'MONEY_SERVICE',
      sourceType: 'MONEY_SERVICE',
      sourceId: newTxnId,
      reference: `${newTxnNo} · ${params.providerName} (${trimmedRef})`,
      moneyIn: calc.walletEffect > 0 ? calc.walletEffect : 0,
      moneyOut: calc.walletEffect < 0 ? Math.abs(calc.walletEffect) : 0,
      runningBalance: nextWalletBal,
      balanceAfter: nextWalletBal,
      userId: params.userId,
      actorUserId: params.userId,
      userName: params.userName,
      notes: `${destinationAccount ? `From Account -> ${destinationAccount.name}` : `Money Service: ${params.transactionType}`} · Ref: ${trimmedRef}`,
    });

    if (destinationAccount && calc.destinationWalletEffect !== 0) {
      const nextDestBal = paymentAccountMockService.updateBalance(
        destinationAccount.id,
        calc.destinationWalletEffect
      );
      accountLedgerMockService.addEntry({
        branchId: params.branchId,
        accountId: destinationAccount.id,
        accountName: destinationAccount.name,
        timestamp,
        type: 'MONEY_SERVICE',
        sourceType: 'MONEY_SERVICE',
        sourceId: newTxnId,
        reference: `${newTxnNo} · To ${destinationAccount.name} (${trimmedRef})`,
        moneyIn: calc.destinationWalletEffect > 0 ? calc.destinationWalletEffect : 0,
        moneyOut: calc.destinationWalletEffect < 0 ? Math.abs(calc.destinationWalletEffect) : 0,
        runningBalance: nextDestBal,
        balanceAfter: nextDestBal,
        userId: params.userId,
        actorUserId: params.userId,
        userName: params.userName,
        notes: `Account-to-Account Transfer from ${sourceAccount.name} · Ref: ${trimmedRef}`,
      });
    }

    // B. Record Customer Receivable into ONE canonical Customer Ledger (never duplicate store)
    if (registeredCustomer && outstandingAmount > 0) {
      customerLedgerMockService.addEntry({
        customerId: registeredCustomer.id,
        customerName: registeredCustomer.name,
        branchId: params.branchId,
        entryType: 'SALE_INVOICE',
        sourceType: 'MONEY_SERVICE',
        sourceId: newTxnId,
        referenceId: newTxnId,
        referenceNo: newTxnNo,
        description: `Money Service (${params.transactionType} · ${params.providerName}) Principal Rs ${calc.serviceAmount} + Charge Rs ${calc.feeAmount}`,
        debit: totalExpectedFromCustomer,
        credit: 0,
        actorUserId: params.userId,
        actorUserName: params.userName,
        timestamp,
      });
      if (paidAmount > 0) {
        customerLedgerMockService.addEntry({
          customerId: registeredCustomer.id,
          customerName: registeredCustomer.name,
          branchId: params.branchId,
          entryType: 'PAYMENT_RECEIVED',
          sourceType: 'MONEY_SERVICE_PAYMENT',
          sourceId: newTxnId,
          referenceId: newTxnId,
          referenceNo: newTxnNo,
          description: `Initial payment (${cashAccount.name}) for ${newTxnNo}`,
          debit: 0,
          credit: paidAmount,
          actorUserId: params.userId,
          actorUserName: params.userName,
          timestamp,
        });
      }
    }

    // C. Record Service Fee Income Snapshot
    const feeSnapshot: FeeRuleSnapshot = {
      feeRuleId: feeRule?.id,
      feeRuleName: calc.ruleAppliedName,
      chargeMethod: calc.isManualOverride ? 'MANUAL' : feeRule?.chargeMethod || 'FIXED',
      handlingMode: calc.handlingMode,
      rateOrFee: calc.feeAmount,
      isManualOverride: calc.isManualOverride,
      suggestedRuleFee: calc.suggestedRuleFee,
    };

    if (calc.feeAmount > 0) {
      serviceFeeIncomeMockService.addRecord({
        transactionId: newTxnId,
        transactionNo: newTxnNo,
        provider: params.providerName,
        transactionType: params.transactionType,
        serviceAmount: calc.serviceAmount,
        feeAmount: calc.feeAmount,
        feeRuleSnapshot: feeSnapshot,
        branchId: params.branchId,
        branchName: params.branchName,
        shiftId: params.shiftId,
        userId: params.userId,
        userName: params.userName,
        dateTime: timestamp,
        status: 'ACTIVE',
      });
    }

    // D. Update Active Shift Running Balances
    shiftMockService.recordShiftFinancialEffect(
      params.shiftId,
      cashAccount.type === 'PHYSICAL_CASH' ? effectiveCashEffect : 0,
      sourceAccount.type,
      calc.walletEffect
    );
    if (destinationAccount && (destinationAccount.type === 'JAZZCASH' || destinationAccount.type === 'EASYPAISA')) {
      shiftMockService.recordShiftFinancialEffect(
        params.shiftId,
        0,
        destinationAccount.type,
        calc.destinationWalletEffect
      );
    }

    const paymentStatus: MoneyServiceTransaction['paymentStatus'] =
      isCashOut || outstandingAmount === 0 ? 'PAID' : paidAmount === 0 ? 'UNPAID' : 'PARTIAL';

    // E. Create Transaction Record
    const newTxn: MoneyServiceTransaction = {
      id: newTxnId,
      transactionNo: newTxnNo,
      branchId: params.branchId,
      branchName: params.branchName,
      counterId: params.counterId,
      counterName: params.counterName,
      shiftId: params.shiftId,
      userId: params.userId,
      userName: params.userName,
      userRole: params.userRole,
      providerId: params.providerId,
      providerName: params.providerName,
      sourceAccountId: sourceAccount.id,
      sourceAccountName: sourceAccount.name,
      destinationAccountId: destinationAccount?.id,
      destinationAccountName: destinationAccount?.name,
      cashAccountId: cashAccount.id,
      cashAccountName: cashAccount.name,
      customerId: registeredCustomer?.id,
      customerName: registeredCustomer?.name || params.customerName || 'Walk-In Customer',
      transactionType: params.transactionType,
      direction: isAccountToAccount
        ? 'ACCOUNT_TO_ACCOUNT'
        : params.direction ||
          (params.transactionType === 'SEND_MONEY'
            ? 'OUTBOUND'
            : params.transactionType === 'CASH_OUT'
            ? 'INBOUND'
            : 'OUTBOUND'),
      serviceAmount: calc.serviceAmount,
      feeAmount: calc.feeAmount,
      taxAmount: 0,
      customerPays: calc.customerPays,
      customerReceives: calc.customerReceives,
      paidAmount: isCashOut ? calc.customerPays : paidAmount,
      outstandingAmount,
      paymentStatus,
      cashEffect: effectiveCashEffect,
      walletEffect: calc.walletEffect,
      destinationWalletEffect: calc.destinationWalletEffect,
      feeIncome: calc.feeIncome,
      officialReference: trimmedRef,
      customerMobile: params.customerMobile.trim(),
      destinationReference: params.destinationReference?.trim(),
      senderReference: params.senderReference?.trim(),
      status: 'POSTED',
      feeSnapshot,
      createdAt: timestamp,
      postedAt: timestamp,
      notes: params.notes?.trim() || '',
      reversalStatus: 'NONE',
      idempotencyKey: params.idempotencyKey,
      scanId: params.scanId,
    };

    this.transactions.unshift(newTxn);

    if (params.idempotencyKey) {
      this.idempotencyCache.set(params.idempotencyKey, newTxn);
    }

    this.notify();
    return { success: true, transaction: newTxn };
  }

  /**
   * Collects an open Money Service customer receivable (oldest-first or specific txn).
   * Writes strictly to canonical customerLedgerMockService and PaymentAccount.
   * Generates ZERO new Money Service fee/charge income!
   */
  collectReceivable(params: CollectMoneyServiceReceivableParams): {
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
      return { success: false, error: 'Active authorized operator is required.' };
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
          t.status === 'POSTED' &&
          t.branchId === params.branchId &&
          t.customerId === params.customerId &&
          (t.outstandingAmount || 0) > 0 &&
          (!params.transactionId || t.id === params.transactionId)
      )
      .sort((a, b) => new Date(a.postedAt).getTime() - new Date(b.postedAt).getTime());

    const totalOpen = roundMoney(openTxns.reduce((s, t) => s + (t.outstandingAmount || 0), 0));
    if (totalOpen <= 0) {
      return { success: false, error: 'No open Money Service receivables found for this customer in this branch.' };
    }
    if (amount > totalOpen) {
      return {
        success: false,
        error: `Collection amount (Rs ${amount}) exceeds open balance (Rs ${totalOpen}).`,
      };
    }

    const nowIso = params.timestamp || new Date().toISOString();
    let remaining = amount;
    const allocations: Array<{ transactionId: string; transactionNo: string; appliedAmount: number }> = [];

    for (const txn of openTxns) {
      if (remaining <= 0) break;
      const openBal = txn.outstandingAmount || 0;
      const take = roundMoney(Math.min(openBal, remaining));
      txn.paidAmount = roundMoney((txn.paidAmount || 0) + take);
      txn.outstandingAmount = roundMoney(openBal - take);
      txn.paymentStatus = txn.outstandingAmount === 0 ? 'PAID' : 'PARTIAL';
      remaining = roundMoney(remaining - take);
      allocations.push({ transactionId: txn.id, transactionNo: txn.transactionNo, appliedAmount: take });

      customerLedgerMockService.addEntry({
        customerId: customer.id,
        customerName: customer.name,
        branchId: params.branchId,
        entryType: 'PAYMENT_RECEIVED',
        sourceType: 'MONEY_SERVICE_RECEIVABLE_COLLECTION',
        sourceId: txn.id,
        referenceId: txn.id,
        referenceNo: params.reference?.trim() || `MS-COL-${txn.transactionNo}`,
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
      sourceType: 'MONEY_SERVICE_RECEIVABLE_COLLECTION',
      sourceId: allocations[0]?.transactionId || customer.id,
      direction: 'MONEY_IN',
      amount,
      reference: params.reference?.trim() || `MS-COL-${customer.id}`,
      moneyIn: amount,
      moneyOut: 0,
      runningBalance: nextBal,
      balanceAfter: nextBal,
      userId: actor.id,
      actorUserId: actor.id,
      userName: actor.fullName,
      notes: `Money Service receivable collection from ${customer.name}`,
    });

    if (params.shiftId && payAcc.type === 'PHYSICAL_CASH') {
      shiftMockService.recordShiftFinancialEffect(params.shiftId, amount, 'PHYSICAL_CASH', 0);
    }

    this.notify();
    return { success: true, totalCollected: amount, allocations };
  }

  /**
   * REVERSAL WORKFLOW
   */
  requestReversal(params: {
    transactionId: string;
    reasonCode: ReversalReasonCode;
    reasonDescription: string;
    userId: string;
    userName: string;
  }): { success: boolean; error?: string } {
    const txn = this.getTransactionById(params.transactionId);
    if (!txn) return { success: false, error: 'Transaction not found.' };

    if (txn.status !== 'POSTED') {
      return { success: false, error: 'Only POSTED transactions can be reversed.' };
    }
    if (txn.reversalStatus === 'REQUESTED') {
      return { success: false, error: 'A reversal request is already pending for this transaction.' };
    }
    if (txn.reversalStatus === 'REVERSED') {
      return { success: false, error: 'This transaction has already been reversed.' };
    }

    const res = moneyServiceReversalRequestMockService.submitRequest({
      transactionId: txn.id,
      transactionNo: txn.transactionNo,
      provider: txn.providerName,
      transactionType: txn.transactionType,
      serviceAmount: txn.serviceAmount,
      feeAmount: txn.feeAmount,
      branchId: txn.branchId,
      branchName: txn.branchName,
      shiftId: txn.shiftId,
      userId: params.userId,
      userName: params.userName,
      reasonCode: params.reasonCode,
      reasonDescription: params.reasonDescription,
    });

    if (!res.success) {
      return { success: false, error: res.error };
    }

    txn.reversalStatus = 'REQUESTED';
    txn.reversalRequestId = res.request?.id;
    txn.reversalReason = params.reasonDescription;

    this.notify();
    return { success: true };
  }

  reviewAndExecuteReversal(
    requestId: string,
    decision: 'APPROVED' | 'REJECTED',
    reviewerName: string,
    reviewNotes?: string
  ): { success: boolean; error?: string } {
    const reversalReq = moneyServiceReversalRequestMockService.getRequestById(requestId);
    if (!reversalReq) {
      return { success: false, error: 'Reversal request not found.' };
    }

    const txn = this.getTransactionById(reversalReq.transactionId);
    if (!txn) {
      return { success: false, error: 'Linked transaction not found.' };
    }

    if (decision === 'REJECTED') {
      moneyServiceReversalRequestMockService.reviewRequest(requestId, 'REJECTED', reviewerName, reviewNotes);
      txn.reversalStatus = 'REJECTED';
      this.notify();
      return { success: true };
    }

    // APPROVED: Execute atomic opposite movements
    const sourceAccount = paymentAccountMockService.getAccountById(txn.sourceAccountId);
    const cashAccount = paymentAccountMockService.getAccountById(txn.cashAccountId);

    if (!sourceAccount || !cashAccount) {
      return { success: false, error: 'Associated accounts are unavailable for reversal.' };
    }

    // Safety checks against negative balance
    const inverseCashEffect = -txn.cashEffect;
    const inverseWalletEffect = -txn.walletEffect;
    const inverseDestEffect = -(txn.destinationWalletEffect || 0);
    const destAccount = txn.destinationAccountId
      ? paymentAccountMockService.getAccountById(txn.destinationAccountId)
      : undefined;

    if (inverseCashEffect < 0 && cashAccount.currentBalance < Math.abs(inverseCashEffect)) {
      return {
        success: false,
        error: `Reversal blocked: Till cash has insufficient balance (Available: Rs ${cashAccount.currentBalance.toLocaleString()}, Required: Rs ${Math.abs(inverseCashEffect).toLocaleString()}). Flagged for manager custody adjustment.`,
      };
    }

    if (inverseWalletEffect < 0 && sourceAccount.currentBalance < Math.abs(inverseWalletEffect)) {
      return {
        success: false,
        error: `Reversal blocked: Wallet has insufficient balance (Available: Rs ${sourceAccount.currentBalance.toLocaleString()}, Required: Rs ${Math.abs(inverseWalletEffect).toLocaleString()}). Flagged for manager custody adjustment.`,
      };
    }

    if (
      destAccount &&
      inverseDestEffect < 0 &&
      destAccount.currentBalance < Math.abs(inverseDestEffect)
    ) {
      return {
        success: false,
        error: `Reversal blocked: Destination wallet ${destAccount.name} has insufficient balance (Available: Rs ${destAccount.currentBalance.toLocaleString()}, Required: Rs ${Math.abs(inverseDestEffect).toLocaleString()}).`,
      };
    }

    const timestamp = new Date().toISOString();
    const reversalTxnNo = `REV-${txn.transactionNo}`;

    // 1. Invert balances
    if (inverseCashEffect !== 0) {
      const nextCashBal = paymentAccountMockService.updateBalance(cashAccount.id, inverseCashEffect);
      accountLedgerMockService.addEntry({
        branchId: txn.branchId,
        accountId: cashAccount.id,
        accountName: cashAccount.name,
        timestamp,
        type: 'REVERSAL',
        sourceType: 'MONEY_SERVICE_REVERSAL',
        sourceId: txn.id,
        reference: `${reversalTxnNo} (Reversal of ${txn.transactionNo})`,
        moneyIn: inverseCashEffect > 0 ? inverseCashEffect : 0,
        moneyOut: inverseCashEffect < 0 ? Math.abs(inverseCashEffect) : 0,
        runningBalance: nextCashBal,
        balanceAfter: nextCashBal,
        userId: txn.userId,
        actorUserId: txn.userId,
        userName: reviewerName,
        reversalLinkage: txn.transactionNo,
        notes: `Approved Reversal: ${reversalReq.reasonCode} - ${reversalReq.reasonDescription}`,
      });
    }

    const nextWalletBal = paymentAccountMockService.updateBalance(sourceAccount.id, inverseWalletEffect);
    accountLedgerMockService.addEntry({
      branchId: txn.branchId,
      accountId: sourceAccount.id,
      accountName: sourceAccount.name,
      timestamp,
      type: 'REVERSAL',
      sourceType: 'MONEY_SERVICE_REVERSAL',
      sourceId: txn.id,
      reference: `${reversalTxnNo} (Reversal of ${txn.transactionNo})`,
      moneyIn: inverseWalletEffect > 0 ? inverseWalletEffect : 0,
      moneyOut: inverseWalletEffect < 0 ? Math.abs(inverseWalletEffect) : 0,
      runningBalance: nextWalletBal,
      balanceAfter: nextWalletBal,
      userId: txn.userId,
      actorUserId: txn.userId,
      userName: reviewerName,
      reversalLinkage: txn.transactionNo,
      notes: `Approved Reversal: ${reversalReq.reasonCode} - ${reversalReq.reasonDescription}`,
    });

    if (destAccount && inverseDestEffect !== 0) {
      const nextDestBal = paymentAccountMockService.updateBalance(destAccount.id, inverseDestEffect);
      accountLedgerMockService.addEntry({
        branchId: txn.branchId,
        accountId: destAccount.id,
        accountName: destAccount.name,
        timestamp,
        type: 'REVERSAL',
        sourceType: 'MONEY_SERVICE_REVERSAL',
        sourceId: txn.id,
        reference: `${reversalTxnNo} (Reversal of ${txn.transactionNo})`,
        moneyIn: inverseDestEffect > 0 ? inverseDestEffect : 0,
        moneyOut: inverseDestEffect < 0 ? Math.abs(inverseDestEffect) : 0,
        runningBalance: nextDestBal,
        balanceAfter: nextDestBal,
        userId: txn.userId,
        actorUserId: txn.userId,
        userName: reviewerName,
        reversalLinkage: txn.transactionNo,
        notes: `Approved Reversal (To Account): ${reversalReq.reasonCode} - ${reversalReq.reasonDescription}`,
      });
    }

    if (txn.customerId && (txn.outstandingAmount || 0) > 0) {
      customerLedgerMockService.addEntry({
        customerId: txn.customerId,
        customerName: txn.customerName || 'Registered Customer',
        branchId: txn.branchId,
        entryType: 'RETURN_CREDIT',
        sourceType: 'MONEY_SERVICE_REVERSAL',
        sourceId: txn.id,
        referenceId: txn.id,
        referenceNo: reversalTxnNo,
        description: `Reversal credit for ${txn.transactionNo}`,
        debit: 0,
        credit: txn.outstandingAmount || 0,
        actorUserId: txn.userId,
        actorUserName: reviewerName,
        timestamp,
      });
      txn.outstandingAmount = 0;
    }

    // 3. Reverse Fee Income Snapshot
    serviceFeeIncomeMockService.reverseRecord(txn.id);

    // 4. Update Shift Balances if still active
    shiftMockService.recordShiftFinancialEffect(
      txn.shiftId,
      cashAccount.type === 'PHYSICAL_CASH' ? inverseCashEffect : 0,
      sourceAccount.type,
      inverseWalletEffect
    );
    if (destAccount && (destAccount.type === 'JAZZCASH' || destAccount.type === 'EASYPAISA')) {
      shiftMockService.recordShiftFinancialEffect(txn.shiftId, 0, destAccount.type, inverseDestEffect);
    }

    // 5. Update Original Transaction Status (No hard delete!)
    txn.status = 'REVERSED';
    txn.reversalStatus = 'REVERSED';
    txn.reversalTransactionId = reversalTxnNo;
    txn.reversedAt = timestamp;
    txn.reversedBy = reviewerName;

    // 6. Complete Reversal Request
    moneyServiceReversalRequestMockService.reviewRequest(requestId, 'APPROVED', reviewerName, reviewNotes);

    this.notify();
    return { success: true };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(MS_TXNS_KEY, this.transactions);
    this.listeners.forEach((l) => l());
  }
}

export const moneyServiceMockService = new MoneyServiceMockService();
