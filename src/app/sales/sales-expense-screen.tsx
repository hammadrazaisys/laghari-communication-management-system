import React, { useState, useEffect, useMemo } from 'react';
import {
  CreditCard,
  Receipt,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  History,
  Clock,
  ShieldCheck,
  Building2,
  Search,
  Filter,
  DollarSign,
  Info,
  X,
  Plus,
  Layers,
  Banknote,
  RotateCcw,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { CurrencyText } from '../../components/ui/currency-text';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { shiftMockService, ShiftRecord } from '../../services/shift/shiftMockService';
import {
  expenseCategoryMockService,
  ExpenseCategory,
} from '../../services/expense/expenseCategoryMockService';
import {
  expenseMockService,
  ExpenseRecord,
  CreateExpenseParams,
} from '../../services/expense/expenseMockService';
import {
  paymentAccountMockService,
  PaymentAccount,
} from '../../services/account/paymentAccountMockService';

export interface SalesExpenseScreenProps {
  onBackToHome?: () => void;
  onNavigateTab?: (tab: string) => void;
}

export const SalesExpenseScreen: React.FC<SalesExpenseScreenProps> = ({
  onBackToHome,
  onNavigateTab,
}) => {
  const { session } = useAuth();
  const { currentBranch } = useBranch();

  const userId = session?.user.id || 'usr-sales-001';
  const userName = session?.user.fullName || 'Sales Operator';
  const userRole = session?.user.role || 'SALES';
  const branchId = session?.assignedBranch || '';
  const branchName = currentBranch?.name || 'Selected Branch';

  const [activeTab, setActiveTab] = useState<'RECORD' | 'HISTORY'>('RECORD');

  // Subscribed States
  const [activeShift, setActiveShift] = useState<ShiftRecord | undefined>(() =>
    shiftMockService.getActiveShiftForUser(userId)
  );
  const [categories, setCategories] = useState<ExpenseCategory[]>(() =>
    expenseCategoryMockService.getActiveCategories()
  );
  const [userAccounts, setUserAccounts] = useState<PaymentAccount[]>(() =>
    paymentAccountMockService.getAccountsForUser(userId, branchId)
  );
  const [expenses, setExpenses] = useState<ExpenseRecord[]>(() =>
    expenseMockService.getExpenses(branchId)
  );

  // Form Fields
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('CAT-REFRESH');
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [amount, setAmount] = useState('');
  const [payeeVendor, setPayeeVendor] = useState('');
  const [description, setDescription] = useState('');
  const [voucherReference, setVoucherReference] = useState('');
  const [notes, setNotes] = useState('');

  // UI State
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successReceipt, setSuccessReceipt] = useState<ExpenseRecord | null>(null);
  const [detailModalExpense, setDetailModalExpense] = useState<ExpenseRecord | null>(null);
  const [historySearch, setHistorySearch] = useState('');

  useEffect(() => {
    const unsubShift = shiftMockService.subscribe(() => {
      setActiveShift(shiftMockService.getActiveShiftForUser(userId));
    });
    const unsubCats = expenseCategoryMockService.subscribe(() => {
      setCategories(expenseCategoryMockService.getActiveCategories());
    });
    const unsubAccounts = paymentAccountMockService.subscribe(() => {
      setUserAccounts(paymentAccountMockService.getAccountsForUser(userId, branchId));
    });
    const unsubExpenses = expenseMockService.subscribe(() => {
      setExpenses(expenseMockService.getExpenses(branchId));
    });

    return () => {
      unsubShift();
      unsubCats();
      unsubAccounts();
      unsubExpenses();
    };
  }, [userId, branchId]);

  // Set default account (prefer Physical Cash drawer)
  useEffect(() => {
    if (userAccounts.length > 0 && !selectedAccountId) {
      const cashAcc = userAccounts.find((a) => a.type === 'PHYSICAL_CASH') || userAccounts[0];
      setSelectedAccountId(cashAcc.id);
    }
  }, [userAccounts, selectedAccountId]);

  const isShiftActive = Boolean(activeShift && activeShift.status === 'ACTIVE');

  const selectedCategory = useMemo(() => {
    return categories.find((c) => c.id === selectedCategoryId) || categories[0];
  }, [categories, selectedCategoryId]);

  const selectedAccount = useMemo(() => {
    return userAccounts.find((a) => a.id === selectedAccountId);
  }, [userAccounts, selectedAccountId]);

  const parsedAmount = parseFloat(amount) || 0;
  const threshold = selectedCategory?.approvalThreshold || 25000;
  const willRequireApproval = parsedAmount > threshold;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!isShiftActive) {
      setFormError('Start your shift before paying counter expenses.');
      return;
    }

    if (!selectedCategoryId) {
      setFormError('Please select an expense category.');
      return;
    }

    if (!selectedAccountId) {
      setFormError('Please select a payment account.');
      return;
    }

    if (parsedAmount <= 0) {
      setFormError('Expense amount must be greater than zero.');
      return;
    }

    if (!payeeVendor.trim()) {
      setFormError('Please enter payee / vendor name.');
      return;
    }

    if (!description.trim()) {
      setFormError('Please describe the expense purpose.');
      return;
    }

    if (!willRequireApproval && selectedAccount && selectedAccount.currentBalance < parsedAmount) {
      setFormError(
        `Insufficient balance in ${selectedAccount.name}. Available: Rs ${selectedAccount.currentBalance.toLocaleString()}, Needed: Rs ${parsedAmount.toLocaleString()}`
      );
      return;
    }

    setIsSubmitting(true);

    const params: CreateExpenseParams = {
      categoryId: selectedCategoryId,
      amount: parsedAmount,
      paymentAccountId: selectedAccountId,
      payeeVendor: payeeVendor.trim(),
      description: description.trim(),
      reference: voucherReference.trim() || undefined,
      branchId,
      branchName,
      shiftId: activeShift?.id,
      userId,
      userName,
      userRole,
      notes: notes.trim() || undefined,
    };

    const res = expenseMockService.createExpense(params);
    setIsSubmitting(false);

    if (!res.success || !res.expense) {
      setFormError(res.error || 'Failed to record expense.');
      return;
    }

    setSuccessReceipt(res.expense);
    setAmount('');
    setPayeeVendor('');
    setDescription('');
    setVoucherReference('');
    setNotes('');
  };

  const filteredHistory = useMemo(() => {
    return expenses.filter((e) => {
      if (!historySearch) return true;
      const s = historySearch.toLowerCase();
      return (
        e.expenseNo.toLowerCase().includes(s) ||
        e.categoryName.toLowerCase().includes(s) ||
        e.payeeVendor.toLowerCase().includes(s) ||
        e.description.toLowerCase().includes(s) ||
        (e.reference && e.reference.toLowerCase().includes(s))
      );
    });
  }, [expenses, historySearch]);

  return (
    <div className="space-y-4">
      {/* 1. Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-slate-900 leading-tight">Expenses</h2>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-900 border border-rose-200">
              Operations & Till
            </span>
          </div>
          <p className="text-xs text-slate-500">Record shop operating expenses & petty cash</p>
        </div>

        {/* Tab Switcher */}
        <div className="flex bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('RECORD')}
            className={cn(
              'px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer',
              activeTab === 'RECORD'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            Record
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('HISTORY')}
            className={cn(
              'px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer flex items-center gap-1',
              activeTab === 'HISTORY'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            <History className="h-3 w-3" />
            <span>Logs</span>
            <span className="px-1.5 py-0.2 rounded-full text-[9px] bg-slate-200 text-slate-700">
              {expenses.length}
            </span>
          </button>
        </div>
      </div>

      {/* 2. Shift Warning Banner */}
      {!isShiftActive && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5 shadow-2xs">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">Active Shift Required</p>
            <p className="text-[11px] text-amber-700 mt-0.5">
              Start your shift before paying counter expenses from the cash drawer.
            </p>
            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('my-shift')}
                className="mt-2 px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-lg text-[11px] inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Open Shift Screen</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB A: RECORD EXPENSE FORM */}
      {/* ========================================================================= */}
      {activeTab === 'RECORD' && (
        <div className="space-y-4">
          {/* Success Banner */}
          {successReceipt && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 shadow-xs space-y-3 animate-in fade-in duration-200">
              <div className="flex items-center justify-between pb-2 border-b border-emerald-200/80">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  <div>
                    <h4 className="text-xs font-semibold text-emerald-950">
                      {successReceipt.status === 'POSTED'
                        ? 'Expense Posted Successfully!'
                        : 'Expense Submitted for Approval!'}
                    </h4>
                    <p className="text-[10px] text-emerald-700 font-mono">
                      {successReceipt.expenseNo} · {successReceipt.createdAt}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSuccessReceipt(null)}
                  className="p-1 text-emerald-700 hover:text-emerald-950 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex justify-between items-center text-xs">
                <div>
                  <span className="text-[10px] text-emerald-700 block">{successReceipt.categoryName}</span>
                  <span className="font-semibold text-slate-900">{successReceipt.payeeVendor}</span>
                </div>
                <CurrencyText amount={successReceipt.amount} size="md" className="font-semibold text-rose-600" />
              </div>

              {successReceipt.status === 'PENDING_APPROVAL' && (
                <div className="p-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                  Awaiting branch manager verification because amount exceeds the approval threshold.
                </div>
              )}
            </div>
          )}

          {/* Main Expense Form */}
          <form
            onSubmit={handleSubmit}
            className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-4"
          >
            {formError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* 1. Category */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-800">1. Expense Category</label>
              <select
                value={selectedCategoryId}
                onChange={(e) => setSelectedCategoryId(e.target.value)}
                disabled={!isShiftActive}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-800 bg-white focus:outline-hidden focus:border-orange-500 disabled:bg-slate-100"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} (Approval Threshold: Rs {c.approvalThreshold.toLocaleString()})
                  </option>
                ))}
              </select>
              <p className="text-[10px] text-slate-400">
                Tip: Mobile inventory and accessories must be logged under Purchases & Suppliers, not shop operating expenses.
              </p>
            </div>

            {/* 2. Amount & Threshold Indicator */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-slate-800">2. Expense Amount (PKR)</label>
                {selectedCategory && (
                  <span className="text-[10px] text-slate-500">
                    Threshold: <strong>Rs {threshold.toLocaleString()}</strong>
                  </span>
                )}
              </div>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-xs font-semibold text-slate-400">Rs.</span>
                <input
                  type="number"
                  min={1}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="850"
                  disabled={!isShiftActive}
                  className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:outline-hidden focus:border-orange-500 disabled:bg-slate-100"
                />
              </div>

              {/* Threshold Banner */}
              {willRequireApproval && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-1.5 mt-1">
                  <Info className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    This amount exceeds the supervisor threshold of <strong>Rs {threshold.toLocaleString()}</strong>.
                    It will be routed to the <strong>Pending Approval</strong> queue.
                  </span>
                </div>
              )}
            </div>

            {/* 3. Source Payment Account */}
            <div className="space-y-1.5">
              <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-2.5 py-1.5 flex items-center justify-between">
                <span>
                  Entered By: <strong className="text-slate-900">{userName}</strong>
                </span>
                <span className="text-[10px] text-slate-500">{userRole}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-slate-800">3. Payment Source Account (Paid From)</label>
                {selectedAccount && (
                  <span className="text-[11px] font-semibold text-slate-600">
                    Till Balance: <strong className="text-emerald-700">Rs {selectedAccount.currentBalance.toLocaleString()}</strong>
                  </span>
                )}
              </div>
              <select
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                disabled={!isShiftActive}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-800 bg-white focus:outline-hidden focus:border-orange-500 disabled:bg-slate-100"
              >
                {userAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.provider}) — Rs {acc.currentBalance.toLocaleString()}
                  </option>
                ))}
              </select>
            </div>

            {/* 4. Payee / Vendor */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-800">4. Payee / Vendor Name</label>
              <input
                type="text"
                value={payeeVendor}
                onChange={(e) => setPayeeVendor(e.target.value)}
                placeholder="e.g. Madina Tea Stall, WAPDA, Local Courier"
                disabled={!isShiftActive}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900 focus:outline-hidden focus:border-orange-500 disabled:bg-slate-100"
              />
            </div>

            {/* 5. Purpose & Voucher Reference */}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-700">Purpose Description</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Customer tea hospitality"
                  disabled={!isShiftActive}
                  className="w-full h-9 px-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-hidden focus:border-orange-500 disabled:bg-slate-100"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-700">Voucher / Receipt Ref</label>
                <input
                  type="text"
                  value={voucherReference}
                  onChange={(e) => setVoucherReference(e.target.value)}
                  placeholder="Optional bill/receipt no"
                  disabled={!isShiftActive}
                  className="w-full h-9 px-2.5 rounded-xl border border-slate-300 text-xs font-mono text-slate-900 focus:outline-hidden focus:border-orange-500 disabled:bg-slate-100"
                />
              </div>
            </div>

            {/* Submit */}
            <button
              type="submit"
              disabled={!isShiftActive || isSubmitting}
              className="w-full h-12 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer disabled:bg-slate-300 disabled:cursor-not-allowed"
            >
              <Receipt className="h-4 w-4" />
              <span>
                {isSubmitting
                  ? 'Saving Expense...'
                  : willRequireApproval
                  ? 'Submit for Supervisor Approval'
                  : 'Record & Deduct Cash Drawer'}
              </span>
            </button>
          </form>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB B: HISTORY / LOGS */}
      {/* ========================================================================= */}
      {activeTab === 'HISTORY' && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Search vendor, category, or voucher..."
              className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-300 text-xs bg-white focus:outline-hidden focus:border-orange-500"
            />
          </div>

          {filteredHistory.length === 0 ? (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 text-center flex flex-col items-center justify-center text-xs text-slate-500">
              <Receipt className="h-8 w-8 text-slate-300 mb-2" />
              <p className="font-semibold text-slate-700">No expenses recorded</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Counter expenses paid will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredHistory.map((exp) => {
                const isPending = exp.status === 'PENDING_APPROVAL';
                const isReversed = exp.status === 'REVERSED';

                return (
                  <div
                    key={exp.id}
                    className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs hover:border-slate-300 transition-all space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="h-8 w-8 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center font-semibold text-xs">
                          <Receipt className="h-4 w-4" />
                        </span>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-xs text-slate-900">
                              {exp.payeeVendor}
                            </span>
                          </div>
                          <p className="text-[10px] text-slate-500">
                            {exp.categoryName} · {exp.createdAt}
                          </p>
                        </div>
                      </div>

                      <div className="text-right">
                        <CurrencyText
                          amount={exp.amount}
                          size="sm"
                          className={cn('font-semibold', isReversed ? 'line-through text-slate-400' : 'text-rose-600')}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 text-[11px]">
                      <div className="flex items-center gap-1.5">
                        {isPending ? (
                          <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-amber-100 text-amber-800">
                            PENDING APPROVAL
                          </span>
                        ) : isReversed ? (
                          <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-slate-100 text-slate-700">
                            REVERSED
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                            POSTED
                          </span>
                        )}
                        <span className="text-[10px] text-slate-400 font-mono">
                          {exp.paymentAccountName}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setDetailModalExpense(exp)}
                        className="text-[10px] text-slate-500 hover:text-slate-800 font-semibold cursor-pointer"
                      >
                        Details
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Detail Modal */}
      {detailModalExpense && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-xl bg-white shadow-lg p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Receipt className="h-5 w-5 text-rose-600" />
                <h3 className="text-sm font-semibold text-slate-900">Expense Details</h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailModalExpense(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Voucher No:</span>
                <span className="font-mono font-semibold text-slate-900">{detailModalExpense.expenseNo}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Category:</span>
                <span className="font-semibold text-slate-800">{detailModalExpense.categoryName}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Payee / Vendor:</span>
                <span className="font-semibold text-slate-900">{detailModalExpense.payeeVendor}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Amount:</span>
                <CurrencyText amount={detailModalExpense.amount} size="sm" className="font-semibold text-rose-600" />
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Payment Account:</span>
                <span className="font-medium text-slate-800">{detailModalExpense.paymentAccountName}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Description:</span>
                <span className="text-slate-800">{detailModalExpense.description}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Reference:</span>
                <span className="font-mono text-slate-800">{detailModalExpense.reference || 'None'}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Recorded By:</span>
                <span className="text-slate-800">{detailModalExpense.userName}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Status:</span>
                <span className="font-semibold text-slate-900">{detailModalExpense.status}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setDetailModalExpense(null)}
              className="w-full h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
