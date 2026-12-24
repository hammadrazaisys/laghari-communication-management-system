import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Receipt,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  History,
  Search,
  X,
  RefreshCw,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { CurrencyText } from '../../components/ui/currency-text';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { expenseApiService } from '../../services/expense/expenseApiService';
import { accountApiService } from '../../services/account/accountApiService';
import { mapApiPaymentAccount } from '../../services/api/domainMappers';
import { salesApiService } from '../../services/sales/salesApiService';
import type { PaymentAccount } from '../../services/account/paymentAccountMockService';
import { formatLocalDateKey } from '../../utils/dateRange';

export interface SalesExpenseScreenProps {
  onBackToHome?: () => void;
  onNavigateTab?: (tab: string) => void;
}

interface LiveShiftInfo {
  id: string;
  shiftNo?: string;
  userId: string;
  branchId: string;
  counterName?: string;
  openingCash: number;
  status: string;
  openedAt?: string;
}

interface LiveExpenseCategory {
  id: string;
  name: string;
  description: string;
  status: string;
}

interface LiveExpenseRow {
  id: string;
  expenseNo: string;
  categoryId: string;
  categoryName: string;
  amount: number;
  expenseDate: string;
  description: string;
  paymentMethod: string;
  paymentAccountId: string;
  paymentAccountName: string;
  branchId: string;
  branchName: string;
  shiftId?: string;
  userId: string;
  userName: string;
  userRole: string;
  status: string;
  createdAt: string;
}

function accountTypeToPaymentMethod(type: string): 'CASH' | 'JAZZCASH' | 'EASYPAISA' | 'BANK' | 'ONLINE_ACCOUNT' {
  if (type === 'PHYSICAL_CASH') return 'CASH';
  if (type === 'JAZZCASH') return 'JAZZCASH';
  if (type === 'EASYPAISA') return 'EASYPAISA';
  if (type === 'BANK') return 'BANK';
  return 'ONLINE_ACCOUNT';
}

function mapExpenseRow(e: any): LiveExpenseRow {
  return {
    id: e.id,
    expenseNo: e.expenseNo || e.id,
    categoryId: e.categoryId,
    categoryName: e.category?.name || 'Expense',
    amount: Number(e.amount || 0),
    expenseDate: e.expenseDate ? String(e.expenseDate).slice(0, 10) : String(e.createdAt || '').slice(0, 10),
    description: e.description || '',
    paymentMethod: e.paymentMethod || 'CASH',
    paymentAccountId: e.paymentAccountId,
    paymentAccountName: e.paymentAccountName || e.paymentAccountId || 'Account',
    branchId: e.branchId,
    branchName: e.branchName || e.branchId || 'Branch',
    shiftId: e.shiftId || undefined,
    userId: e.userId,
    userName: e.userName || 'Staff',
    userRole: e.userRole || '',
    status: e.status || 'POSTED',
    createdAt: e.createdAt || new Date().toISOString(),
  };
}

export const SalesExpenseScreen: React.FC<SalesExpenseScreenProps> = ({
  onNavigateTab,
}) => {
  const { session } = useAuth();
  const { currentBranch } = useBranch();

  const userId = session?.user.id || '';
  const userName = session?.user.fullName || 'Sales Operator';
  const branchId = session?.assignedBranch || '';
  const branchName = currentBranch?.name || 'Selected Branch';
  const todayKey = formatLocalDateKey(new Date());

  const [activeTab, setActiveTab] = useState<'RECORD' | 'HISTORY'>('RECORD');

  // Live API States (zero mock fallbacks)
  const [activeShift, setActiveShift] = useState<LiveShiftInfo | undefined>(undefined);
  const [categories, setCategories] = useState<LiveExpenseCategory[]>([]);
  const [userAccounts, setUserAccounts] = useState<PaymentAccount[]>([]);
  const [expenses, setExpenses] = useState<LiveExpenseRow[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const idemKeyRef = useRef<string>('');

  // Form Fields
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [amount, setAmount] = useState('');
  const [payeeVendor, setPayeeVendor] = useState('');
  const [description, setDescription] = useState('');
  const [voucherReference, setVoucherReference] = useState('');

  // UI State
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successReceipt, setSuccessReceipt] = useState<LiveExpenseRow | null>(null);
  const [detailModalExpense, setDetailModalExpense] = useState<LiveExpenseRow | null>(null);
  const [historySearch, setHistorySearch] = useState('');

  const reloadData = useCallback(() => {
    if (!branchId || !userId) return;
    setIsLoading(true);
    setLoadError(null);
    Promise.all([
      salesApiService.getActiveShift(branchId),
      expenseApiService.listCategories(branchId),
      expenseApiService.listExpenses(branchId),
      accountApiService.listAccounts(branchId),
    ])
      .then(([shiftRes, catRes, expRes, accRes]) => {
        if (shiftRes?.shift) {
          setActiveShift({
            id: shiftRes.shift.id,
            shiftNo: shiftRes.shift.shiftNo,
            userId: shiftRes.shift.userId,
            branchId: shiftRes.shift.branchId,
            counterName: shiftRes.shift.counterName,
            openingCash: Number(shiftRes.shift.openingCash || 0),
            status: shiftRes.shift.status,
            openedAt: shiftRes.shift.openedAt,
          });
        } else {
          setActiveShift(undefined);
        }
        const mappedCats: LiveExpenseCategory[] = (catRes?.categories || []).map((c: any) => ({
          id: c.id,
          name: c.name,
          description: c.description || '',
          status: c.status || 'ACTIVE',
        }));
        setCategories(mappedCats);
        setSelectedCategoryId((prev) =>
          prev && mappedCats.some((c) => c.id === prev) ? prev : mappedCats[0]?.id || ''
        );
        const mappedExps = (expRes?.expenses || [])
          .filter((e: any) => e.userId === userId)
          .map(mapExpenseRow);
        setExpenses(mappedExps);
        const assignedAccs = (accRes?.accounts || [])
          .filter(
            (a) =>
              a.status === 'ACTIVE' &&
              a.type !== 'LOAD_WALLET' &&
              (a.assignedUserIds || []).includes(userId)
          )
          .map((a) => mapApiPaymentAccount(a));
        setUserAccounts(assignedAccs);
        setSelectedAccountId((prev) => {
          if (prev && assignedAccs.some((a) => a.id === prev)) return prev;
          const cashAcc = assignedAccs.find((a) => a.type === 'PHYSICAL_CASH') || assignedAccs[0];
          return cashAcc?.id || '';
        });
      })
      .catch((err: unknown) => {
        setLoadError(err instanceof Error ? err.message : 'Unable to load expense data from server.');
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [branchId, userId]);

  useEffect(() => {
    reloadData();
  }, [reloadData]);

  const isShiftActive = Boolean(activeShift && activeShift.status === 'ACTIVE');

  const selectedAccount = useMemo(() => {
    return userAccounts.find((a) => a.id === selectedAccountId);
  }, [userAccounts, selectedAccountId]);

  const parsedAmount = parseFloat(amount) || 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setFormError(null);

    if (!isShiftActive || !activeShift) {
      setFormError('Start your shift before paying counter expenses.');
      return;
    }

    if (!selectedCategoryId) {
      setFormError('Please select an expense category.');
      return;
    }

    if (!selectedAccountId || !selectedAccount) {
      setFormError('Please select an assigned payment account.');
      return;
    }

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError('Expense amount must be greater than zero.');
      return;
    }

    if (!description.trim()) {
      setFormError('Description / narration is required.');
      return;
    }

    if (selectedAccount.currentBalance < parsedAmount) {
      setFormError(
        `Insufficient balance in ${selectedAccount.name}. Available: Rs ${selectedAccount.currentBalance.toLocaleString()}, Needed: Rs ${parsedAmount.toLocaleString()}`
      );
      return;
    }

    const extras: string[] = [];
    if (payeeVendor.trim()) extras.push(`Payee: ${payeeVendor.trim()}`);
    if (voucherReference.trim()) extras.push(`Ref: ${voucherReference.trim()}`);
    const fullDescription =
      extras.length > 0
        ? `${description.trim()} (${extras.join(' | ')})`.slice(0, 255)
        : description.trim().slice(0, 255);

    if (!idemKeyRef.current) {
      idemKeyRef.current = `sexp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }

    setIsSubmitting(true);
    try {
      const res = await expenseApiService.postExpense({
        branchId,
        shiftId: activeShift.id,
        categoryId: selectedCategoryId,
        amount: parsedAmount,
        description: fullDescription,
        paymentMethod: accountTypeToPaymentMethod(selectedAccount.type),
        paymentAccountId: selectedAccountId,
        idempotencyKey: idemKeyRef.current,
      });
      const catName = categories.find((c) => c.id === selectedCategoryId)?.name || 'Expense';
      setSuccessReceipt(
        mapExpenseRow({
          ...res.expense,
          category: { name: catName },
          paymentAccountName: selectedAccount.name,
          userName,
          branchName,
        })
      );
      idemKeyRef.current = '';
      setAmount('');
      setPayeeVendor('');
      setDescription('');
      setVoucherReference('');
      reloadData();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to record expense.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredHistory = useMemo(() => {
    return expenses.filter((e) => {
      if (!historySearch) return true;
      const s = historySearch.toLowerCase();
      return (
        (e.expenseNo || '').toLowerCase().includes(s) ||
        (e.categoryName || '').toLowerCase().includes(s) ||
        (e.description || '').toLowerCase().includes(s) ||
        (e.paymentAccountName || '').toLowerCase().includes(s)
      );
    });
  }, [expenses, historySearch]);

  return (
    <div className="space-y-4">
      {/* 1. Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-slate-900 leading-tight">Operating Expenses</h2>
          <p className="text-xs text-slate-500 truncate">Record shop operating expenses ({branchName})</p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={reloadData}
            disabled={isLoading}
            className="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 flex items-center justify-center cursor-pointer disabled:opacity-50"
            aria-label="Refresh expenses"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', isLoading && 'animate-spin')} />
          </button>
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
            Add Expense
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
            <span>History ({expenses.length})</span>
          </button>
          </div>
        </div>
      </div>

      {loadError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{loadError}</span>
          </span>
          <button
            type="button"
            onClick={reloadData}
            className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-semibold text-[11px] cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* 2. Shift Warning Banner */}
      {!isShiftActive && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5 shadow-2xs">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">Active Shift Required</p>
            <p className="text-[11px] text-amber-700 mt-0.5">
              Start your shift before paying operating expenses from your authorized account.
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
          {successReceipt && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 shadow-xs space-y-2">
              <div className="flex items-center justify-between pb-2 border-b border-emerald-200/80">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  <div>
                    <h4 className="text-xs font-semibold text-emerald-950">Expense Posted</h4>
                    <p className="text-[10px] text-emerald-700">{successReceipt.expenseNo}</p>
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
                  <span className="font-semibold text-slate-900">{successReceipt.description}</span>
                </div>
                <CurrencyText amount={successReceipt.amount} size="md" className="font-semibold text-slate-900" />
              </div>
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3.5"
          >
            {formError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-2.5 py-1.5 flex items-center justify-between">
              <span>
                Expense By: <strong className="text-slate-900">{userName}</strong>
              </span>
              <span className="text-[10px] text-slate-500">{branchName}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-800">
                  Expense Category <span className="text-rose-500">*</span>
                </label>
                <select
                  value={selectedCategoryId}
                  onChange={(e) => setSelectedCategoryId(e.target.value)}
                  disabled={!isShiftActive}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-800 bg-white focus:outline-hidden focus:border-orange-500 disabled:bg-slate-100"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-800">Posting Date</label>
                <div className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 flex items-center">
                  {todayKey} (Server Verified)
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-800">
                Amount (Rs) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                required
                min={1}
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="850"
                disabled={!isShiftActive}
                className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:outline-hidden focus:border-orange-500 disabled:bg-slate-100"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-slate-800">
                  Paid From <span className="text-rose-500">*</span>
                </label>
                {selectedAccount && (
                  <span className="text-[11px] font-semibold text-emerald-700">
                    Available: Rs {selectedAccount.currentBalance.toLocaleString()}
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
                    {acc.name} ({acc.type}) — Rs {acc.currentBalance.toLocaleString()}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-800">Vendor / Payee</label>
                <input
                  type="text"
                  value={payeeVendor}
                  onChange={(e) => setPayeeVendor(e.target.value)}
                  placeholder="e.g. Tea Stall, WAPDA, Courier"
                  disabled={!isShiftActive}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-hidden focus:border-orange-500 disabled:bg-slate-100"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-800">Reference / Voucher</label>
                <input
                  type="text"
                  value={voucherReference}
                  onChange={(e) => setVoucherReference(e.target.value)}
                  placeholder="Optional voucher ref"
                  disabled={!isShiftActive}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-hidden focus:border-orange-500 disabled:bg-slate-100"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-800">
                Description / Narration <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Customer hospitality tea"
                disabled={!isShiftActive}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-hidden focus:border-orange-500 disabled:bg-slate-100"
              />
              <p className="text-[11px] text-slate-500">
                Inventory/product purchases must be recorded through Purchases &amp; Suppliers.
              </p>
            </div>

            <button
              type="submit"
              disabled={!isShiftActive || isSubmitting}
              className="w-full h-12 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer disabled:bg-slate-300 disabled:cursor-not-allowed"
            >
              <Receipt className="h-4 w-4" />
              <span>{isSubmitting ? 'Posting...' : 'Post Expense'}</span>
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
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Search vendor, category, or reference..."
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-300 text-xs bg-white focus:outline-hidden focus:border-orange-500"
            />
          </div>

          {filteredHistory.length === 0 ? (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 text-center flex flex-col items-center justify-center text-xs text-slate-500">
              <Receipt className="h-8 w-8 text-slate-300 mb-2" />
              <p className="font-semibold text-slate-700">No expenses recorded</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Posted shop expenses will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredHistory.map((exp) => {
                const isReversed = exp.status === 'REVERSED';
                return (
                  <div
                    key={exp.id}
                    className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="h-8 w-8 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center shrink-0">
                          <Receipt className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <span className="font-semibold text-xs text-slate-900 truncate block">
                            {exp.description || exp.categoryName}
                          </span>
                          <p className="text-[10px] text-slate-500 truncate">
                            {exp.categoryName} · By {exp.userName}
                          </p>
                        </div>
                      </div>

                      <CurrencyText
                        amount={exp.amount}
                        size="sm"
                        className={cn(
                          'font-semibold shrink-0',
                          isReversed ? 'line-through text-slate-400' : 'text-slate-900'
                        )}
                      />
                    </div>

                    <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 text-[11px]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={cn(
                            'px-1.5 py-0.2 rounded text-[10px] font-semibold',
                            isReversed
                              ? 'bg-slate-100 text-slate-700'
                              : 'bg-emerald-100 text-emerald-800'
                          )}
                        >
                          {isReversed ? 'Reversed' : 'Posted'}
                        </span>
                        <span className="text-[10px] text-slate-500 truncate">
                          {exp.paymentAccountName}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setDetailModalExpense(exp)}
                        className="text-[10px] text-orange-600 hover:text-orange-700 font-semibold cursor-pointer shrink-0"
                      >
                        View Details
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
                <span className="text-slate-500">Expense ID:</span>
                <span className="font-semibold text-slate-900">{detailModalExpense.expenseNo}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Category:</span>
                <span className="font-semibold text-slate-800">{detailModalExpense.categoryName}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Amount:</span>
                <CurrencyText amount={detailModalExpense.amount} size="sm" className="font-semibold text-rose-600" />
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Date:</span>
                <span className="text-slate-800">
                  {detailModalExpense.expenseDate || formatLocalDateKey(new Date(detailModalExpense.createdAt))}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Reference:</span>
                <span className="text-slate-800">{detailModalExpense.expenseNo}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100 gap-4">
                <span className="text-slate-500 shrink-0">Narration:</span>
                <span className="text-slate-800 text-right">{detailModalExpense.description}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Paid From:</span>
                <span className="font-medium text-slate-800">{detailModalExpense.paymentAccountName}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Expense By:</span>
                <span className="text-slate-800">{detailModalExpense.userName} ({detailModalExpense.userRole})</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Branch:</span>
                <span className="text-slate-800">{detailModalExpense.branchName}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Status:</span>
                <span className="font-semibold text-slate-900">
                  {detailModalExpense.status === 'REVERSED' ? 'Reversed' : 'Posted'}
                </span>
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
