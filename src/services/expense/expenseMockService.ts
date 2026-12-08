/**
 * Expense Mock Service
 * Handles operating expense tracking, supervisor approval gating,
 * payment account deductions, and audit-safe reversals.
 */

import { paymentAccountMockService, PaymentAccountType } from '../account/paymentAccountMockService';
import { accountLedgerMockService } from '../account/accountLedgerMockService';
import { shiftMockService } from '../shift/shiftMockService';
import { expenseCategoryMockService } from './expenseCategoryMockService';
import { isTodayInLocalBusinessDay, localDayTimestampIso } from '../../utils/dateRange';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const EXPENSES_STORAGE_KEY = 'lc_store_expenses';

export type ExpenseStatus = 'POSTED' | 'PENDING_APPROVAL' | 'REJECTED' | 'REVERSED';
export type ExpenseReversalStatus = 'NONE' | 'REVERSAL_REQUESTED' | 'REVERSED';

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
  approvalThreshold: number;
  branchId: string;
  branchName: string;
  shiftId?: string;
  userId: string;
  userName: string;
  userRole: string;
  createdAt: string;
  postedAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectionReason?: string;
  notes?: string;
}

export interface CreateExpenseParams {
  categoryId: string;
  amount: number;
  paymentAccountId: string;
  payeeVendor: string;
  description: string;
  reference?: string;
  branchId: string;
  branchName: string;
  shiftId?: string;
  userId: string;
  userName: string;
  userRole: string;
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
    // 1. Concrete branch & input validation (branchId="ALL" strictly prohibited)
    if (!params.branchId || params.branchId === 'ALL') {
      return {
        success: false,
        error: 'A concrete branch must be selected before posting an expense (ALL BRANCHES is read-only).',
      };
    }
    if (params.amount <= 0) {
      return { success: false, error: 'Expense amount must be greater than zero.' };
    }
    if (!params.payeeVendor.trim()) {
      return { success: false, error: 'Payee / Vendor name is required.' };
    }
    if (!params.description.trim()) {
      return { success: false, error: 'Expense description is required.' };
    }

    const category = expenseCategoryMockService.getCategoryById(params.categoryId);
    if (!category || category.status !== 'ACTIVE') {
      return { success: false, error: 'Selected expense category is invalid or inactive.' };
    }

    const payAcc = paymentAccountMockService.getAccountById(params.paymentAccountId);
    if (!payAcc || payAcc.status !== 'ACTIVE') {
      return { success: false, error: 'Selected payment account is inactive or not found.' };
    }
    if (payAcc.branchId !== params.branchId) {
      return {
        success: false,
        error: `Cross-branch cash/account usage blocked: "${payAcc.name}" belongs to ${payAcc.branchName || payAcc.branchId}, not ${params.branchName || params.branchId}. Execute an Inter-Branch Cash Transfer or Branch Allocation first.`,
      };
    }

    const threshold = category.approvalThreshold || 25000;
    const requiresApproval = params.amount > threshold;

    const nextId = `EXP-${(this.expenses.length + 1).toString().padStart(3, '0')}`;
    const nowIso = params.createdAt || new Date().toISOString();

    const newExpense: ExpenseRecord = {
      id: nextId,
      expenseNo: nextId,
      categoryId: category.id,
      categoryName: category.name,
      amount: params.amount,
      paymentAccountId: payAcc.id,
      paymentAccountName: payAcc.name,
      paymentAccountType: payAcc.type,
      payeeVendor: params.payeeVendor.trim(),
      description: params.description.trim(),
      reference: params.reference?.trim() || `VCH-${Date.now().toString().slice(-4)}`,
      status: requiresApproval ? 'PENDING_APPROVAL' : 'POSTED',
      reversalStatus: 'NONE',
      approvalThreshold: threshold,
      branchId: params.branchId,
      branchName: params.branchName,
      shiftId: params.shiftId,
      userId: params.userId,
      userName: params.userName,
      userRole: params.userRole,
      createdAt: nowIso,
      postedAt: requiresApproval ? undefined : nowIso,
      notes: params.notes?.trim() || '',
    };

    // If within threshold: execute immediate financial posting
    if (!requiresApproval) {
      if (payAcc.currentBalance < params.amount) {
        return {
          success: false,
          error: `Insufficient balance in ${payAcc.name}. Available: Rs ${payAcc.currentBalance.toLocaleString()}, Needed: Rs ${params.amount.toLocaleString()}`,
        };
      }

      this.executePostingEffects(newExpense, payAcc);
    }

    this.expenses.unshift(newExpense);
    this.notify();
    return { success: true, expense: newExpense };
  }

  approveExpense(expenseId: string, approverName: string, notes?: string): { success: boolean; error?: string } {
    const expense = this.expenses.find((e) => e.id === expenseId);
    if (!expense) return { success: false, error: 'Expense record not found.' };
    if (expense.status !== 'PENDING_APPROVAL') {
      return { success: false, error: 'Only pending expenses can be approved.' };
    }

    const payAcc = paymentAccountMockService.getAccountById(expense.paymentAccountId);
    if (!payAcc || payAcc.status !== 'ACTIVE') {
      return { success: false, error: 'Associated payment account is inactive or not found.' };
    }

    if (payAcc.currentBalance < expense.amount) {
      return {
        success: false,
        error: `Insufficient balance in ${payAcc.name} to approve expense. Current: Rs ${payAcc.currentBalance.toLocaleString()}, Required: Rs ${expense.amount.toLocaleString()}`,
      };
    }

    this.executePostingEffects(expense, payAcc);

    expense.status = 'POSTED';
    expense.postedAt = new Date().toISOString();
    expense.approvedBy = approverName;
    expense.approvedAt = expense.postedAt;
    if (notes) {
      expense.notes = (expense.notes ? `${expense.notes} | ` : '') + `Approved: ${notes}`;
    }

    this.notify();
    return { success: true };
  }

  rejectExpense(expenseId: string, reviewerName: string, reason: string): { success: boolean; error?: string } {
    const expense = this.expenses.find((e) => e.id === expenseId);
    if (!expense) return { success: false, error: 'Expense not found.' };
    if (expense.status !== 'PENDING_APPROVAL') {
      return { success: false, error: 'Only pending expenses can be rejected.' };
    }

    expense.status = 'REJECTED';
    expense.rejectionReason = reason.trim();
    expense.approvedBy = reviewerName;
    expense.approvedAt = new Date().toISOString();

    this.notify();
    return { success: true };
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
    const pendingList = list.filter((e) => e.status === 'PENDING_APPROVAL');
    const cashList = postedList.filter((e) => e.paymentAccountType === 'PHYSICAL_CASH');
    const bankList = postedList.filter((e) => e.paymentAccountType !== 'PHYSICAL_CASH');
    const reversedList = list.filter((e) => e.status === 'REVERSED');

    const totalPosted = postedList.reduce((sum, e) => sum + e.amount, 0);
    const totalPending = pendingList.reduce((sum, e) => sum + e.amount, 0);
    const totalCash = cashList.reduce((sum, e) => sum + e.amount, 0);
    const totalBank = bankList.reduce((sum, e) => sum + e.amount, 0);

    return {
      totalPosted,
      totalPending,
      totalCash,
      totalBank,
      postedCount: postedList.length,
      pendingCount: pendingList.length,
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
