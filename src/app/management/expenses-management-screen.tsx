import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { CurrencyText } from '../../components/ui/currency-text';
import {
  expenseMockService,
  ExpenseRecord,
} from '../../services/expense/expenseMockService';
import {
  expenseCategoryMockService,
  ExpenseCategory,
} from '../../services/expense/expenseCategoryMockService';
import {
  paymentAccountMockService,
  PaymentAccount,
} from '../../services/account/paymentAccountMockService';
import { userMockService } from '../../services/user/userMockService';
import { reportDateRangeService } from '../../services/reports/reportDateRangeService';
import { formatLocalDateKey } from '../../utils/dateRange';
import {
  Receipt,
  Search,
  Plus,
  X,
  ArrowLeft,
  AlertCircle,
  Edit3,
  Power,
  Paperclip,
  RotateCcw,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { useToast } from '../../components/ui/toast';
import { expenseApiService } from '../../services/expense/expenseApiService';
import { accountApiService } from '../../services/account/accountApiService';
import { mapApiPaymentAccount } from '../../services/api/domainMappers';
import { Dialog } from '../../components/ui/dialog';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';

type ExpenseDateFilterPreset = 'ALL_DATES' | 'TODAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'CUSTOM';

function formatExpenseDateTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  const datePart = dt.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const timePart = dt.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return `${datePart} • ${timePart}`;
}

export const ManagementExpensesScreen: React.FC = () => {
  const { session } = useAuth();
  const { branches, currentBranchId, currentBranch } = useBranch();
  const toast = useToast();

  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const branchFilter = isSuperAdmin ? currentBranchId : session?.assignedBranch || '';
  const todayKey = formatLocalDateKey(new Date());

  const [viewMode, setViewMode] = useState<'list' | 'add'>('list');
  const [activeTab, setActiveTab] = useState<'EXPENSES' | 'CATEGORIES'>('EXPENSES');

  const [expenses, setExpenses] = useState<ExpenseRecord[]>(() =>
    expenseMockService.getExpenses(branchFilter)
  );
  const [categories, setCategories] = useState<ExpenseCategory[]>(() =>
    expenseCategoryMockService.getCategories()
  );
  const [allAccounts, setAllAccounts] = useState<PaymentAccount[]>(() =>
    paymentAccountMockService.getAccounts('ALL')
  );

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [datePreset, setDatePreset] = useState<ExpenseDateFilterPreset>('ALL_DATES');
  const [customStartDate, setCustomStartDate] = useState<string>(todayKey);
  const [customEndDate, setCustomEndDate] = useState<string>(todayKey);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [userFilter, setUserFilter] = useState<string>('ALL');

  // Detail & safe reversal
  const [selectedExpense, setSelectedExpense] = useState<ExpenseRecord | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [showReverseForm, setShowReverseForm] = useState(false);

  // Add Expense form state
  const activeBranches = useMemo(
    () => branches.filter((b) => b.status === 'ACTIVE'),
    [branches]
  );
  const activeCategories = useMemo(
    () => categories.filter((c) => c.status === 'ACTIVE'),
    [categories]
  );

  const [formBranchId, setFormBranchId] = useState<string>(() =>
    branchFilter && branchFilter !== 'ALL' ? branchFilter : ''
  );
  const [formCategoryId, setFormCategoryId] = useState<string>(() => activeCategories[0]?.id || '');
  const [formAmount, setFormAmount] = useState<string>('');
  const [formAccountId, setFormAccountId] = useState<string>('');
  const [formExpenseDate, setFormExpenseDate] = useState<string>(todayKey);
  const [formPayeeVendor, setFormPayeeVendor] = useState<string>('');
  const [formReference, setFormReference] = useState<string>('');
  const [formDescription, setFormDescription] = useState<string>('');
  const [formAttachmentName, setFormAttachmentName] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Category management modal/form state
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<ExpenseCategory | null>(null);
  const [catNameInput, setCatNameInput] = useState('');
  const [catDescInput, setCatDescInput] = useState('');
  const [catError, setCatError] = useState<string | null>(null);

  useEffect(() => {
    setExpenses(expenseMockService.getExpenses(branchFilter));
  }, [branchFilter]);

  useEffect(() => {
    Promise.all([
      expenseApiService.listExpenses(branchFilter),
      expenseApiService.listCategories(branchFilter),
      accountApiService.listAccounts(branchFilter),
    ])
      .then(([expRes, catRes, accRes]) => {
        if (expRes?.expenses) {
          setExpenses(
            expRes.expenses.map((e: any) => ({
              id: e.id,
              expenseNumber: e.expenseNo || e.id,
              categoryId: e.categoryId,
              categoryName: e.category?.name || 'Expense',
              amount: Number(e.amount || 0),
              expenseDate: e.expenseDate || e.createdAt,
              description: e.description || '',
              paymentMethod: e.paymentMethod || 'CASH',
              paymentAccountId: e.paymentAccountId,
              paymentAccountName: e.paymentAccountId,
              branchId: e.branchId,
              shiftId: e.shiftId || undefined,
              userId: e.userId,
              status: e.status || 'POSTED',
              createdAt: e.createdAt || new Date().toISOString(),
            })) as any
          );
        }
        if (catRes?.categories) {
          setCategories(
            catRes.categories.map((c: any) => ({
              id: c.id,
              name: c.name,
              description: c.description || '',
              status: c.status || 'ACTIVE',
              branchId: c.branchId || undefined,
              createdAt: c.createdAt || new Date().toISOString(),
            })) as any
          );
        }
        if (accRes?.accounts) {
          setAllAccounts(accRes.accounts.map((a) => mapApiPaymentAccount(a)));
        }
      })
      .catch(() => {
        // Never substitute fake expense data on API failure
      });

    const unsubExp = expenseMockService.subscribe(() => {
      setExpenses(expenseMockService.getExpenses(branchFilter));
    });
    const unsubCat = expenseCategoryMockService.subscribe(() => {
      setCategories(expenseCategoryMockService.getCategories());
    });
    const unsubAcc = paymentAccountMockService.subscribe(() => {
      setAllAccounts(paymentAccountMockService.getAccounts('ALL'));
    });

    return () => {
      unsubExp();
      unsubCat();
      unsubAcc();
    };
  }, [branchFilter]);

  // Eligible branch payment accounts (exclude LOAD_WALLET)
  const branchEligibleAccounts = useMemo(() => {
    if (!formBranchId || formBranchId === 'ALL') return [];
    return allAccounts.filter(
      (a) =>
        a.branchId === formBranchId &&
        a.status === 'ACTIVE' &&
        a.type !== 'LOAD_WALLET'
    );
  }, [allAccounts, formBranchId]);

  useEffect(() => {
    if (viewMode === 'add') {
      if (branchEligibleAccounts.length > 0) {
        if (!branchEligibleAccounts.some((a) => a.id === formAccountId)) {
          setFormAccountId(branchEligibleAccounts[0].id);
        }
      } else {
        setFormAccountId('');
      }
    }
  }, [viewMode, branchEligibleAccounts, formAccountId]);

  // Distinct Expense By actors for User Filter
  const userFilterOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string; role: string }>();
    for (const exp of expenses) {
      if (exp.userId && !map.has(exp.userId)) {
        map.set(exp.userId, { id: exp.userId, name: exp.userName, role: exp.userRole });
      }
    }
    const staffList = userMockService.getUsers(
      session?.user.role || 'ADMIN',
      branchFilter === 'ALL' ? 'ALL' : branchFilter
    );
    for (const u of staffList) {
      if (!map.has(u.id)) {
        map.set(u.id, { id: u.id, name: u.fullName, role: u.role });
      }
    }
    return Array.from(map.values()).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }, [expenses, session?.user.role, branchFilter]);

  const activeDateRange = useMemo(() => {
    if (datePreset === 'ALL_DATES') return null;
    if (datePreset === 'CUSTOM') {
      return {
        preset: 'CUSTOM' as const,
        startDate: customStartDate || todayKey,
        endDate: customEndDate || todayKey,
        label: `${customStartDate} to ${customEndDate}`,
      };
    }
    return reportDateRangeService.getDateRange(datePreset);
  }, [datePreset, customStartDate, customEndDate, todayKey]);

  const filteredExpenses = useMemo(() => {
    return expenses.filter((exp) => {
      if (categoryFilter !== 'ALL' && exp.categoryId !== categoryFilter) {
        return false;
      }
      if (userFilter !== 'ALL' && exp.userId !== userFilter) {
        return false;
      }
      if (activeDateRange) {
        const ts = exp.postedAt || exp.createdAt;
        if (!reportDateRangeService.isWithinRange(ts, activeDateRange)) {
          return false;
        }
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hit =
          exp.expenseNo.toLowerCase().includes(q) ||
          exp.categoryName.toLowerCase().includes(q) ||
          exp.payeeVendor.toLowerCase().includes(q) ||
          exp.description.toLowerCase().includes(q) ||
          exp.userName.toLowerCase().includes(q) ||
          exp.paymentAccountName.toLowerCase().includes(q) ||
          (exp.reference && exp.reference.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [expenses, categoryFilter, userFilter, activeDateRange, searchQuery]);

  const totalPostedAmount = useMemo(() => {
    return filteredExpenses
      .filter((e) => e.status === 'POSTED')
      .reduce((sum, e) => sum + e.amount, 0);
  }, [filteredExpenses]);

  const handleOpenAddExpense = () => {
    const initialBranch =
      branchFilter && branchFilter !== 'ALL'
        ? branchFilter
        : !isSuperAdmin && session?.assignedBranch
        ? session.assignedBranch
        : '';
    setFormBranchId(initialBranch);
    setFormCategoryId(activeCategories[0]?.id || '');
    setFormAmount('');
    const accs = initialBranch
      ? allAccounts.filter(
          (a) => a.branchId === initialBranch && a.status === 'ACTIVE' && a.type !== 'LOAD_WALLET'
        )
      : [];
    setFormAccountId(accs[0]?.id || '');
    setFormExpenseDate(todayKey);
    setFormPayeeVendor('');
    setFormReference('');
    setFormDescription('');
    setFormAttachmentName('');
    setFormError(null);
    setViewMode('add');
  };

  const handleSaveExpense = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formBranchId || formBranchId === 'ALL') {
      setFormError('Select a concrete branch before recording an expense.');
      return;
    }
    if (!formCategoryId) {
      setFormError('Expense category is required.');
      return;
    }
    const parsedAmt = parseFloat(formAmount);
    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
      setFormError('Amount must be greater than zero.');
      return;
    }
    if (!formAccountId) {
      setFormError('Select a Paid From account.');
      return;
    }
    if (!formExpenseDate) {
      setFormError('Expense date is required.');
      return;
    }
    if (!formDescription.trim()) {
      setFormError('Description / narration is required.');
      return;
    }

    const branchObj = branches.find((b) => b.id === formBranchId);
    setIsSubmitting(true);
    const res = expenseMockService.createExpense({
      branchId: formBranchId,
      branchName: branchObj?.name || currentBranch?.name || 'Branch',
      categoryId: formCategoryId,
      amount: parsedAmt,
      paymentAccountId: formAccountId,
      expenseDate: formExpenseDate,
      payeeVendor: formPayeeVendor.trim(),
      reference: formReference.trim() || undefined,
      description: formDescription.trim(),
      attachmentName: formAttachmentName || undefined,
      userId: session?.user.id || '',
      userName: session?.user.fullName || '',
      userRole: session?.user.role || 'ADMIN',
      sourcePortal: 'MANAGEMENT',
    });
    setIsSubmitting(false);

    if (!res.success || !res.expense) {
      setFormError(res.error || 'Failed to post expense.');
      return;
    }

    toast.success(`Expense ${res.expense.expenseNo} posted (Rs ${res.expense.amount.toLocaleString()}).`);
    setActiveTab('EXPENSES');
    setViewMode('list');
  };

  const handleOpenAddCategory = () => {
    setEditingCategory(null);
    setCatNameInput('');
    setCatDescInput('');
    setCatError(null);
    setCategoryDialogOpen(true);
  };

  const handleOpenEditCategory = (cat: ExpenseCategory) => {
    setEditingCategory(cat);
    setCatNameInput(cat.name);
    setCatDescInput(cat.description);
    setCatError(null);
    setCategoryDialogOpen(true);
  };

  const handleSaveCategory = (e: React.FormEvent) => {
    e.preventDefault();
    setCatError(null);
    const trimmedName = catNameInput.trim();
    if (!trimmedName) {
      setCatError('Category name is required.');
      return;
    }
    if (editingCategory) {
      expenseCategoryMockService.updateCategory(editingCategory.id, {
        name: trimmedName,
        description: catDescInput.trim(),
      });
      toast.success(`Category "${trimmedName}" updated.`);
    } else {
      expenseCategoryMockService.addCategory({
        name: trimmedName,
        description: catDescInput.trim(),
      });
      toast.success(`Category "${trimmedName}" added.`);
    }
    setCategoryDialogOpen(false);
  };

  const handleReverseSelectedExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExpense) return;
    if (!reverseReason.trim()) {
      toast.error('Please provide a clear reversal reason.');
      return;
    }
    const req = expenseMockService.requestReversal(selectedExpense.id, reverseReason.trim());
    if (!req.success) {
      toast.error(req.error || 'Could not initiate reversal.');
      return;
    }
    const actorName = session?.user.fullName || 'Manager';
    const done = expenseMockService.approveReversal(selectedExpense.id, actorName);
    if (!done.success) {
      toast.error(done.error || 'Failed to reverse expense.');
      return;
    }
    toast.success(`Expense ${selectedExpense.expenseNo} reversed cleanly.`);
    setShowReverseForm(false);
    setReverseReason('');
    setSelectedExpense(null);
  };

  if (viewMode === 'add') {
    const selectedAccount = branchEligibleAccounts.find((a) => a.id === formAccountId);

    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className="h-9 w-9 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-700 cursor-pointer shrink-0"
            aria-label="Back to Operating Expenses"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h2 className="text-lg font-semibold text-slate-900 leading-tight">Add Expense</h2>
            <p className="text-xs text-slate-500">Post a direct business operating expense</p>
          </div>
        </div>

        <form
          onSubmit={handleSaveExpense}
          className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-3.5"
        >
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2">
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* Read-only Actor Attribution */}
          <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
            <span className="text-slate-600">
              Expense By: <strong className="text-slate-900">{session?.user.fullName || 'Authenticated User'}</strong>
            </span>
            <span className="text-[11px] font-semibold text-slate-500">{session?.user.role || 'ADMIN'}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Branch */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-800">
                Branch <span className="text-rose-500">*</span>
              </label>
              {isSuperAdmin ? (
                <select
                  required
                  value={formBranchId}
                  onChange={(e) => setFormBranchId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900 bg-white focus:outline-hidden focus:border-orange-500"
                >
                  <option value="">Select branch...</option>
                  {activeBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              ) : (
                <div className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 flex items-center">
                  {branches.find((b) => b.id === formBranchId)?.name || currentBranch?.name || 'Assigned Branch'}
                </div>
              )}
            </div>

            {/* Expense Date */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-800">
                Expense Date <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                required
                value={formExpenseDate}
                onChange={(e) => setFormExpenseDate(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900 bg-white focus:outline-hidden focus:border-orange-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Expense Category */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-800">
                Expense Category <span className="text-rose-500">*</span>
              </label>
              <select
                required
                value={formCategoryId}
                onChange={(e) => setFormCategoryId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900 bg-white focus:outline-hidden focus:border-orange-500"
              >
                <option value="">Select category...</option>
                {activeCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Amount */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-800">
                Amount (Rs) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                required
                min={1}
                step="any"
                value={formAmount}
                onChange={(e) => setFormAmount(e.target.value)}
                placeholder="3500"
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900 bg-white focus:outline-hidden focus:border-orange-500"
              />
            </div>
          </div>

          {/* Paid From */}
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
              required
              disabled={!formBranchId}
              value={formAccountId}
              onChange={(e) => setFormAccountId(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900 bg-white focus:outline-hidden focus:border-orange-500 disabled:bg-slate-100"
            >
              {!formBranchId ? (
                <option value="">Select branch first...</option>
              ) : branchEligibleAccounts.length === 0 ? (
                <option value="">No active payment accounts in selected branch</option>
              ) : (
                branchEligibleAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.type}) — Rs {acc.currentBalance.toLocaleString()}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Vendor / Payee */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-800">Vendor / Payee</label>
              <input
                type="text"
                value={formPayeeVendor}
                onChange={(e) => setFormPayeeVendor(e.target.value)}
                placeholder="e.g. K-Electric, PTCL, Landlord"
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs text-slate-900 bg-white focus:outline-hidden focus:border-orange-500"
              />
            </div>

            {/* Reference / Voucher */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-800">Reference / Voucher</label>
              <input
                type="text"
                value={formReference}
                onChange={(e) => setFormReference(e.target.value)}
                placeholder="Optional bill or voucher ref"
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs text-slate-900 bg-white focus:outline-hidden focus:border-orange-500"
              />
            </div>
          </div>

          {/* Description / Narration */}
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-800">
              Description / Narration <span className="text-rose-500">*</span>
            </label>
            <textarea
              required
              rows={2}
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              placeholder="e.g. Monthly branch electricity utility bill"
              className="w-full p-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 bg-white focus:outline-hidden focus:border-orange-500"
            />
            <p className="text-[11px] text-slate-500">
              Inventory/product purchases must be recorded through Purchases &amp; Suppliers.
            </p>
          </div>

          {/* Attachment (Optional) */}
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-800">Attachment (Optional)</label>
            <label className="flex items-center gap-2 h-10 px-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 text-xs text-slate-600 cursor-pointer hover:border-orange-400">
              <Paperclip className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <span className="truncate">
                {formAttachmentName || 'Attach receipt photo or bill (optional)'}
              </span>
              <input
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  setFormAttachmentName(f ? f.name : '');
                }}
              />
            </label>
          </div>

          <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className="flex-1 h-11 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 h-11 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-semibold text-xs flex items-center justify-center gap-1.5 shadow-xs transition-all cursor-pointer disabled:bg-slate-300"
            >
              <Plus className="h-4 w-4" />
              <span>{isSubmitting ? 'Posting...' : 'Post Expense'}</span>
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 1. Header + Primary + Add Expense CTA */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-slate-900 leading-tight">Operating Expenses</h2>
          <p className="text-xs text-slate-500">
            Record and review business operating expenses.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenAddExpense}
          className="h-10 px-3.5 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-semibold text-xs flex items-center gap-1.5 shadow-xs transition-all cursor-pointer shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Add Expense</span>
        </button>
      </div>

      {/* 2. Compact 2-Card Summary */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-1">
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
            Total Expenses
          </span>
          <CurrencyText amount={totalPostedAmount} size="md" className="font-semibold text-slate-900" />
          <span className="text-[10px] text-slate-400 block">
            {filteredExpenses.filter((e) => e.status === 'POSTED').length} posted records
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-1">
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
            Categories
          </span>
          <span className="text-base font-semibold text-slate-800 block tabular-nums">
            {activeCategories.length} Active
          </span>
          <span className="text-[10px] text-slate-400 block">
            {categories.length} total configured
          </span>
        </div>
      </div>

      {/* 3. Simplified 2-Tab Bar (Expenses | Categories) */}
      <div className="flex bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-xs">
        <button
          type="button"
          onClick={() => setActiveTab('EXPENSES')}
          className={cn(
            'flex-1 py-2 rounded-lg font-semibold transition-all cursor-pointer text-center',
            activeTab === 'EXPENSES' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          )}
        >
          Expenses ({filteredExpenses.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('CATEGORIES')}
          className={cn(
            'flex-1 py-2 rounded-lg font-semibold transition-all cursor-pointer text-center',
            activeTab === 'CATEGORIES' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          )}
        >
          Categories ({categories.length})
        </button>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: EXPENSES LIST & FILTERS */}
      {/* ========================================================================= */}
      {activeTab === 'EXPENSES' && (
        <div className="space-y-3">
          {/* Search & Compact Filters */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search vendor, narration, category, reference, or staff..."
                className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-300 text-xs bg-white focus:outline-hidden focus:border-orange-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={datePreset}
                onChange={(e) => setDatePreset(e.target.value as ExpenseDateFilterPreset)}
                aria-label="Filter by date"
                className="h-9 px-2.5 rounded-xl border border-slate-300 text-xs font-medium text-slate-800 bg-white focus:outline-hidden focus:border-orange-500"
              >
                <option value="ALL_DATES">All Dates</option>
                <option value="TODAY">Today</option>
                <option value="THIS_WEEK">This Week</option>
                <option value="THIS_MONTH">This Month</option>
                <option value="CUSTOM">Custom Range</option>
              </select>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
                className="h-9 px-2.5 rounded-xl border border-slate-300 text-xs font-medium text-slate-800 bg-white focus:outline-hidden focus:border-orange-500"
              >
                <option value="ALL">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={userFilter}
                onChange={(e) => setUserFilter(e.target.value)}
                aria-label="Filter by Expense By user"
                className="h-9 px-2.5 rounded-xl border border-slate-300 text-xs font-medium text-slate-800 bg-white focus:outline-hidden focus:border-orange-500"
              >
                <option value="ALL">All Staff</option>
                {userFilterOptions.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.role})
                  </option>
                ))}
              </select>
            </div>

            {datePreset === 'CUSTOM' && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  className="h-9 px-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 bg-white focus:outline-hidden focus:border-orange-500"
                />
                <input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="h-9 px-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 bg-white focus:outline-hidden focus:border-orange-500"
                />
              </div>
            )}
          </div>

          {filteredExpenses.length === 0 ? (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 text-center space-y-1.5">
              <Receipt className="h-8 w-8 text-slate-300 mx-auto" />
              <p className="text-xs font-semibold text-slate-700">No operating expenses found</p>
              <p className="text-[11px] text-slate-400">
                Tap + Add Expense to record an operating expense.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredExpenses.map((exp) => {
                const isReversed = exp.status === 'REVERSED';
                return (
                  <div
                    key={exp.id}
                    className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span className="h-8 w-8 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center shrink-0 mt-0.5">
                          <Receipt className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-xs text-slate-900 truncate">
                            {exp.payeeVendor || exp.categoryName}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">{exp.categoryName}</p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <CurrencyText
                          amount={exp.amount}
                          size="sm"
                          className={cn(
                            'font-semibold',
                            isReversed ? 'line-through text-slate-400' : 'text-slate-900'
                          )}
                        />
                        <span
                          className={cn(
                            'inline-block mt-0.5 text-[10px] font-semibold px-1.5 py-0.2 rounded',
                            isReversed
                              ? 'bg-slate-100 text-slate-600'
                              : 'bg-emerald-100 text-emerald-800'
                          )}
                        >
                          {isReversed ? 'Reversed' : 'Posted'}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-600 pt-2 border-t border-slate-100">
                      <div className="truncate">
                        <span className="text-slate-400 block text-[10px]">Paid From</span>
                        <span className="font-medium text-slate-800">{exp.paymentAccountName}</span>
                      </div>
                      <div className="truncate">
                        <span className="text-slate-400 block text-[10px]">Expense By</span>
                        <span className="font-medium text-slate-800">{exp.userName}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-[11px] text-slate-500">
                      <div className="truncate space-x-1.5">
                        <span>{formatExpenseDateTime(exp.postedAt || exp.createdAt)}</span>
                        <span>·</span>
                        <span>Ref: {exp.expenseNo}</span>
                        {branchFilter === 'ALL' && (
                          <>
                            <span>·</span>
                            <span>{exp.branchName}</span>
                          </>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedExpense(exp);
                          setShowReverseForm(false);
                          setReverseReason('');
                        }}
                        className="text-[11px] text-orange-600 hover:text-orange-700 font-semibold cursor-pointer shrink-0 ml-2"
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

      {/* ========================================================================= */}
      {/* TAB 2: CATEGORIES */}
      {/* ========================================================================= */}
      {activeTab === 'CATEGORIES' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              Manage active categories used for operating expenses.
            </p>
            <button
              type="button"
              onClick={handleOpenAddCategory}
              className="h-9 px-3 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Category</span>
            </button>
          </div>

          <div className="space-y-2">
            {categories.map((c) => {
              const isActive = c.status === 'ACTIVE';
              return (
                <div
                  key={c.id}
                  className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs font-semibold text-slate-900 truncate">{c.name}</h4>
                      <span
                        className={cn(
                          'px-1.5 py-0.2 rounded text-[10px] font-semibold',
                          isActive
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-600'
                        )}
                      >
                        {isActive ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    {c.description && (
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">{c.description}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenEditCategory(c)}
                      className="h-8 px-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="h-3 w-3" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        expenseCategoryMockService.toggleCategoryStatus(c.id);
                        toast.info(
                          `${c.name} ${isActive ? 'deactivated' : 'activated'}.`
                        );
                      }}
                      className={cn(
                        'h-8 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer border',
                        isActive
                          ? 'border-slate-200 text-slate-700 hover:bg-slate-50'
                          : 'border-emerald-200 text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                      )}
                    >
                      <Power className="h-3 w-3" />
                      <span>{isActive ? 'Deactivate' : 'Activate'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Expense Details Modal (Clean operational details only — zero COA codes / journal IDs) */}
      {selectedExpense && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl bg-white shadow-lg p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">Expense Details</h3>
              <button
                type="button"
                onClick={() => setSelectedExpense(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Expense ID:</span>
                <span className="font-semibold text-slate-900">{selectedExpense.expenseNo}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Category:</span>
                <span className="font-semibold text-slate-800">{selectedExpense.categoryName}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Amount:</span>
                <CurrencyText amount={selectedExpense.amount} size="sm" className="font-semibold text-rose-600" />
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Date:</span>
                <span className="text-slate-800">
                  {selectedExpense.expenseDate || formatLocalDateKey(new Date(selectedExpense.createdAt))}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Vendor / Payee:</span>
                <span className="font-semibold text-slate-900">{selectedExpense.payeeVendor}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Reference:</span>
                <span className="text-slate-800">{selectedExpense.reference || selectedExpense.expenseNo}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100 gap-4">
                <span className="text-slate-500 shrink-0">Narration:</span>
                <span className="text-slate-800 text-right">{selectedExpense.description}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Paid From:</span>
                <span className="font-medium text-slate-800">{selectedExpense.paymentAccountName}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Expense By:</span>
                <span className="font-semibold text-slate-800">{selectedExpense.userName}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Role:</span>
                <span className="text-slate-800">{selectedExpense.userRole}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Branch:</span>
                <span className="text-slate-800">{selectedExpense.branchName}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Created Date/Time:</span>
                <span className="text-slate-800">{formatExpenseDateTime(selectedExpense.createdAt)}</span>
              </div>
              {selectedExpense.attachmentName && (
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Attachment:</span>
                  <span className="text-slate-800">{selectedExpense.attachmentName}</span>
                </div>
              )}
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Status:</span>
                <span className="font-semibold text-slate-900">
                  {selectedExpense.status === 'REVERSED' ? 'Reversed' : 'Posted'}
                </span>
              </div>
              {selectedExpense.status === 'REVERSED' && selectedExpense.reversalReason && (
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700">
                  Reversal Reason: {selectedExpense.reversalReason}
                </div>
              )}
            </div>

            {selectedExpense.status === 'POSTED' && (
              showReverseForm ? (
                <form onSubmit={handleReverseSelectedExpense} className="space-y-2.5 pt-2 border-t border-slate-100">
                  <label className="block text-xs font-semibold text-slate-800">
                    Reversal Reason <span className="text-rose-500">*</span>
                  </label>
                  <Input
                    required
                    value={reverseReason}
                    onChange={(e) => setReverseReason(e.target.value)}
                    placeholder="Reason for reversing posted expense..."
                  />
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="flex-1"
                      onClick={() => setShowReverseForm(false)}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" variant="destructive" className="flex-1">
                      Confirm Reverse
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowReverseForm(true)}
                    className="h-10 px-3 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reverse / Correct</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedExpense(null)}
                    className="flex-1 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              )
            )}

            {selectedExpense.status !== 'POSTED' && (
              <button
                type="button"
                onClick={() => setSelectedExpense(null)}
                className="w-full h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs cursor-pointer"
              >
                Close
              </button>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit Category Dialog */}
      {categoryDialogOpen && (
        <Dialog
          open={categoryDialogOpen}
          onOpenChange={(open) => !open && setCategoryDialogOpen(false)}
          title={editingCategory ? 'Edit Expense Category' : 'Add Expense Category'}
        >
          <form onSubmit={handleSaveCategory} className="space-y-3 text-xs">
            {catError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium">
                {catError}
              </div>
            )}
            <div className="space-y-1">
              <label className="block font-semibold text-slate-800">
                Category Name <span className="text-rose-500">*</span>
              </label>
              <Input
                required
                value={catNameInput}
                onChange={(e) => setCatNameInput(e.target.value)}
                placeholder="e.g. Marketing, Office Expense, Repair & Maintenance"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-semibold text-slate-800">Description</label>
              <Input
                value={catDescInput}
                onChange={(e) => setCatDescInput(e.target.value)}
                placeholder="Optional short notes"
              />
            </div>
            <div className="flex gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={() => setCategoryDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" className="flex-1">
                {editingCategory ? 'Save Changes' : 'Add Category'}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
};
