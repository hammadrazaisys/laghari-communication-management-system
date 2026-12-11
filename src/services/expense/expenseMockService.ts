/**
 * Expense Mock Service
 * Handles direct operating expense posting, category/account validation,
 * payment account deductions, actor attribution, and audit-safe reversals.
 */

import { paymentAccountMockService, PaymentAccountType } from '../account/paymentAccountMockService';
import { accountLedgerMockService } from '../account/accountLedgerMockService';
import { shiftMockService } from '../shift/shiftMockService';
import { userMockService } from '../user/userMockService';
import { expenseCategoryMockService } from './expenseCategoryMockService';
import {
  formatLocalDateKey,
  isTodayInLocalBusinessDay,
  isValidIsoTimestamp,
} from '../../utils/dateRange';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const EXPENSES_STORAGE_KEY = 'lc_store_expenses';

export type ExpenseStatus = 'POSTED' | 'PENDING_APPROVAL' | 'REJECTED' | 'REVERSED';
export type ExpenseReversalStatus = 'NONE' | 'REVERSAL_REQUESTED' | 'REVERSED';

const INVENTORY_PURCHASE_PATTERNS = [
  /\binventory\s+purchase\b/i,
  /\bphone\s+stock\b/i,
  /\bmobile\s+stock\b/i,
  /\baccessory\s+stock\b/i,
  /\bstock\s+purchase\b/i,
  /\binventory\s+restock\b/i,
  /\bpurchase\s+inventory\b/i,
  /\brestock\s+stock\b/i,
];

function isInventoryPurchaseAttempt(
  categoryId: string,
  categoryName: string,
  payeeVendor: string,
  description: string
): boolean {
  const combined = `${categoryId} ${categoryName} ${payeeVendor} ${description}`;
  return INVENTORY_PURCHASE_PATTERNS.some((re) => re.test(combined));
}

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export interface ExpenseRecord {
  id: string;
  expenseNo: string;
  categoryId: string;
  categoryName: string;
  amount: number;
  paymentAccountId: string;
  paymentAccountName: string;
  paymentAccountType: PaymentAccountType;
  payeeVendor: string;
  description: string;
  reference?: string;
  status: ExpenseStatus;
  reversalStatus: ExpenseReversalStatus;
  reversalReason?: string;
  reversedBy?: string;
  reversedAt?: string;
  approvalThreshold?: number;
  branchId: string;
  branchName: string;
  shiftId?: string;
  userId: string;
  userName: string;
  userRole: string;
  sourcePortal?: 'MANAGEMENT' | 'SALES';
  expenseDate?: string;
  attachmentName?: string;
  attachmentDataUrl?: string;
  createdAt: string;
  postedAt?: string;
  notes?: string;
}

export interface CreateExpenseParams {
  categoryId: string;
  amount: number;
  paymentAccountId: string;
  payeeVendor?: string;
  description: string;
  reference?: string;
  branchId: string;
  branchName: string;
  shiftId?: string;
  userId: string;
  userName: string;
  userRole: string;
  sourcePortal?: 'MANAGEMENT' | 'SALES';
  expenseDate?: string;
  attachmentName?: string;
  attachmentDataUrl?: string;
  notes?: string;
  createdAt?: string;
}

class ExpenseMockService {
  private expenses: ExpenseRecord[] = [];
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.expenses = loadPersistedData<ExpenseRecord[]>(EXPENSES_STORAGE_KEY, []);
  }

  _hydrateForTests(seedExpenses: ExpenseRecord[]): void {
    this.expenses = seedExpenses.map((e) => ({ ...e }));
    this.listeners.forEach((l) => l());
  }

  getExpenses(branchId?: string | 'ALL'): ExpenseRecord[] {
    if (!branchId || branchId === 'ALL') {
      return [...this.expenses];
    }
    return this.expenses.filter((e) => e.branchId === branchId);
  }

  getExpensesForUser(userId: string, branchId?: string): ExpenseRecord[] {
    return this.expenses.filter(
      (e) => e.userId === userId && (!branchId || branchId === 'ALL' || e.branchId === branchId)
    );
  }

  getExpenseById(id: string): ExpenseRecord | undefined {
    return this.expenses.find((e) => e.id === id || e.expenseNo === id);
  }

  createExpense(params: CreateExpenseParams): {
    success: boolean;
    expense?: ExpenseRecord;
    error?: string;
  } {
    // 1. Concrete branch & actor validation (branchId="ALL" strictly prohibited)
    if (!params.branchId || params.branchId === 'ALL') {
      return {
        success: false,
        error: 'A concrete branch must be selected before posting an expense (ALL BRANCHES is read-only).',
      };
    }

    const cleanUserId = (params.userId || '').trim();
    const cleanUserName = (params.userName || '').trim();
    if (!cleanUserId || !cleanUserName) {
      return {
        success: false,
        error: 'Authenticated user attribution is required to post an expense.',
      };
    }

    const actor = userMockService.getUserById(cleanUserId);
    if (actor && actor.status !== 'ACTIVE') {
      return {
        success: false,
        error: `User ${actor.fullName} is ${actor.status}. Inactive users cannot post expenses.`,
      };
    }

    const effectiveRole = (actor?.role || params.userRole || '').toUpperCase();
    if (effectiveRole === 'ADMIN' && actor?.assignedBranchId && actor.assignedBranchId !== params.branchId) {
      return {
        success: false,
        error: `Branch isolation: Admin "${actor.fullName}" can only post expenses for their assigned branch.`,
      };
    }
    if (effectiveRole === 'SALES' && actor?.assignedBranchId && actor.assignedBranchId !== params.branchId) {
      return {
        success: false,
        error: `Branch isolation: Cashier "${actor.fullName}" can only post expenses for their assigned branch.`,
      };
    }

    const amount = roundMoney(Number(params.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      return { success: false, error: 'Expense amount must be greater than zero.' };
    }

    const cleanPayee = (params.payeeVendor || '').trim();
    const cleanDesc = (params.description || '').trim();
    if (!cleanDesc) {
      return { success: false, error: 'Expense description / narration is required.' };
    }

    const category = expenseCategoryMockService.getCategoryById(params.categoryId);
    if (!category || category.status !== 'ACTIVE') {
      return { success: false, error: 'Selected expense category is invalid or inactive.' };
    }

    if (isInventoryPurchaseAttempt(category.id, category.name, cleanPayee, cleanDesc)) {
      return {
        success: false,
        error: 'Inventory purchases must be recorded from Purchases & Suppliers.',
      };
    }

    const payAcc = paymentAccountMockService.getAccountById(params.paymentAccountId);
    if (!payAcc || payAcc.status !== 'ACTIVE') {
      return { success: false, error: 'Selected payment account is inactive or not found.' };
    }
    if (payAcc.type === 'LOAD_WALLET') {
      return {
        success: false,
        error: 'Easy Load wallets cannot be used to pay operating expenses.',
      };
    }
    if (payAcc.branchId !== params.branchId) {
      return {
        success: false,
        error: `Cross-branch cash/account usage blocked: "${payAcc.name}" belongs to ${payAcc.branchName || payAcc.branchId}, not ${params.branchName || params.branchId}. Execute an Inter-Branch Cash Transfer or Branch Allocation first.`,
      };
    }

    if (effectiveRole === 'SALES') {
      if (payAcc.isManagementVault || payAcc.custodyTier === 'MANAGEMENT_SAFE') {
        return {
          success: false,
          error: `Permission denied: Cashiers cannot spend directly from management safe "${payAcc.name}".`,
        };
      }
      if (payAcc.assignedUserIds.length > 0) {
        const cleanCan = cleanUserId.toLowerCase();
        const isAssigned = payAcc.assignedUserIds.some((uid) => {
          const uLow = uid.trim().toLowerCase();
          return (
            uLow === cleanCan ||
            (cleanCan === 'usr-sl-001' && uLow === 'usr-sales-001') ||
            (cleanCan === 'usr-sales-001' && uLow === 'usr-sl-001')
          );
        });
        if (!isAssigned) {
          return {
            success: false,
            error: `Permission denied: Payment account "${payAcc.name}" is not assigned to ${cleanUserName}.`,
          };
        }
      }
    }

    if (payAcc.currentBalance < amount && !payAcc.allowNegativeBalance) {
      return {
        success: false,
        error: `Insufficient balance in ${payAcc.name}. Available: Rs ${payAcc.currentBalance.toLocaleString()}, Needed: Rs ${amount.toLocaleString()}`,
      };
    }

    const todayKey = formatLocalDateKey(new Date());
    let resolvedIso = new Date().toISOString();
    let resolvedExpenseDate = todayKey;

    if (params.createdAt && isValidIsoTimestamp(params.createdAt)) {
      resolvedIso = params.createdAt;
      resolvedExpenseDate =
        params.expenseDate && /^\d{4}-\d{2}-\d{2}$/.test(params.expenseDate.trim())
          ? params.expenseDate.trim()
          : formatLocalDateKey(new Date(params.createdAt));
    } else if (params.expenseDate && /^\d{4}-\d{2}-\d{2}$/.test(params.expenseDate.trim())) {
      resolvedExpenseDate = params.expenseDate.trim();
      if (resolvedExpenseDate !== todayKey) {
        const [yr, mo, dy] = resolvedExpenseDate.split('-').map(Number);
        resolvedIso = new Date(yr, mo - 1, dy, 12, 0, 0, 0).toISOString();
      }
    }

    const nextId = `EXP-${(this.expenses.length + 1).toString().padStart(4, '0')}`;
    const resolvedPortal: 'MANAGEMENT' | 'SALES' =
      params.sourcePortal || (effectiveRole === 'SALES' ? 'SALES' : 'MANAGEMENT');

    const newExpense: ExpenseRecord = {
      id: nextId,
      expenseNo: nextId,
      categoryId: category.id,
      categoryName: category.name,
      amount,
      paymentAccountId: payAcc.id,
      paymentAccountName: payAcc.name,
      paymentAccountType: payAcc.type,
      payeeVendor: cleanPayee || category.name,
      description: cleanDesc,
      reference: params.reference?.trim() || nextId,
      status: 'POSTED',
      reversalStatus: 'NONE',
      branchId: params.branchId,
      branchName: params.branchName,
      shiftId: params.shiftId,
      userId: cleanUserId,
      userName: cleanUserName,
      userRole: effectiveRole || params.userRole,
      sourcePortal: resolvedPortal,
      expenseDate: resolvedExpenseDate,
      attachmentName: params.attachmentName?.trim() || undefined,
      attachmentDataUrl: params.attachmentDataUrl,
      createdAt: resolvedIso,
      postedAt: resolvedIso,
      notes: params.notes?.trim() || '',
    };

    // Direct financial posting (no pending approval queue)
    this.executePostingEffects(newExpense, payAcc);

    this.expenses.unshift(newExpense);
    this.notify();
    return { success: true, expense: newExpense };
  }

  requestReversal(expenseId: string, reason: string): { success: boolean; error?: string } {
    const expense = this.expenses.find((e) => e.id === expenseId);
    if (!expense) return { success: false, error: 'Expense not found.' };
    if (expense.status !== 'POSTED') {
      return { success: false, error: 'Only posted expenses can be reversed.' };
    }

    expense.reversalStatus = 'REVERSAL_REQUESTED';
    expense.reversalReason = reason.trim();
    this.notify();
    return { success: true };
  }

  approveReversal(expenseId: string, reviewerName: string): { success: boolean; error?: string } {
    const expense = this.expenses.find((e) => e.id === expenseId);
    if (!expense) return { success: false, error: 'Expense not found.' };
    if (expense.status !== 'POSTED') return { success: false, error: 'Expense is not in posted state.' };

    const payAcc = paymentAccountMockService.getAccountById(expense.paymentAccountId);
    if (payAcc) {
      // Restore payment account balance (+amount)
      const nextBal = paymentAccountMockService.updateBalance(expense.paymentAccountId, expense.amount);
      const revIso = new Date().toISOString();
      accountLedgerMockService.addEntry({
        branchId: expense.branchId,
        accountId: expense.paymentAccountId,
        accountName: expense.paymentAccountName,
        timestamp: revIso,
        type: 'REVERSAL',
        sourceType: 'EXPENSE_REVERSAL',
        sourceId: expense.id,
        reference: `REV-${expense.expenseNo}`,
        moneyIn: expense.amount,
        moneyOut: 0,
        runningBalance: nextBal,
        balanceAfter: nextBal,
        userId: expense.userId,
        actorUserId: expense.userId,
        userName: reviewerName,
        reversalLinkage: expense.expenseNo,
        notes: `Reversal of Expense ${expense.expenseNo} (${expense.payeeVendor})`,
      });

      // Restore Shift Expected Balance if cash
      if (expense.paymentAccountType === 'PHYSICAL_CASH' && expense.shiftId) {
        shiftMockService.recordShiftFinancialEffect(expense.shiftId, expense.amount, '', 0);
      }
    }

    expense.status = 'REVERSED';
    expense.reversalStatus = 'REVERSED';
    expense.reversedBy = reviewerName;
    expense.reversedAt = new Date().toISOString();

    this.notify();
    return { success: true };
  }

  private executePostingEffects(expense: ExpenseRecord, payAcc: any) {
    // 1. Debit Account (-amount)
    const nextBal = paymentAccountMockService.updateBalance(expense.paymentAccountId, -expense.amount);

    // 2. Add Ledger Entry
    accountLedgerMockService.addEntry({
      branchId: expense.branchId,
      accountId: expense.paymentAccountId,
      accountName: payAcc.name,
      timestamp: expense.postedAt || expense.createdAt || new Date().toISOString(),
      type: 'EXPENSE',
      sourceType: 'EXPENSE',
      sourceId: expense.id,
      reference: expense.expenseNo,
      moneyIn: 0,
      moneyOut: expense.amount,
      runningBalance: nextBal,
      balanceAfter: nextBal,
      userId: expense.userId,
      actorUserId: expense.userId,
      userName: expense.userName,
      notes: `Operating Expense: ${expense.categoryName} paid to ${expense.payeeVendor}`,
    });

    // 3. If Physical Cash from an operational shift, update expected shift balance
    if (expense.paymentAccountType === 'PHYSICAL_CASH' && expense.shiftId) {
      shiftMockService.recordShiftFinancialEffect(expense.shiftId, -expense.amount, '', 0);
    }
  }

  getTodayMetrics(branchId?: string | 'ALL', referenceDate: Date | string = new Date()) {
    const list = this.getExpenses(branchId).filter((e) =>
      isTodayInLocalBusinessDay(e.postedAt || e.createdAt, referenceDate)
    );
    const postedList = list.filter((e) => e.status === 'POSTED');
    const cashList = postedList.filter((e) => e.paymentAccountType === 'PHYSICAL_CASH');
    const bankList = postedList.filter((e) => e.paymentAccountType !== 'PHYSICAL_CASH');
    const reversedList = list.filter((e) => e.status === 'REVERSED');

    const totalPosted = postedList.reduce((sum, e) => sum + e.amount, 0);
    const totalCash = cashList.reduce((sum, e) => sum + e.amount, 0);
    const totalBank = bankList.reduce((sum, e) => sum + e.amount, 0);

    return {
      totalPosted,
      totalCash,
      totalBank,
      postedCount: postedList.length,
      reversedCount: reversedList.length,
      totalCount: list.length,
    };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(EXPENSES_STORAGE_KEY, this.expenses);
    this.listeners.forEach((l) => l());
  }
}

export const expenseMockService = new ExpenseMockService();
