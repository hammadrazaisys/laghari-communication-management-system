import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import {
  paymentAccountMockService,
  PaymentAccount,
  PaymentAccountFormData,
  PaymentAccountType,
  PhysicalCashCustodyTier,
} from '../../services/account/paymentAccountMockService';
import { accountLedgerMockService, AccountLedgerEntry } from '../../services/account/accountLedgerMockService';
import { userMockService, ManagedUserRecord } from '../../services/user/userMockService';
import { StatusBadge } from '../../components/ui/status-badge';
import { CurrencyText } from '../../components/ui/currency-text';
import {
  Wallet,
  Plus,
  Search,
  Banknote,
  Smartphone,
  Zap,
  Building2,
  ArrowLeft,
  Edit2,
  PowerOff,
  Power,
  Users,
  CheckCircle2,
  AlertCircle,
  FileText,
  Clock,
  ArrowDownLeft,
  ArrowUpRight,
  Shield,
  Layers,
  Check,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { useToast } from '../../components/ui/toast';
import { accountApiService } from '../../services/account/accountApiService';
import { mapApiPaymentAccount } from '../../services/api/domainMappers';

export const PaymentAccountsScreen: React.FC = () => {
  const { session } = useAuth();
  const toast = useToast();
  const { branches, currentBranch, currentBranchId } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';

  const [accounts, setAccounts] = useState<PaymentAccount[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | PaymentAccountType>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  // Subviews: 'list' | 'detail' | 'add' | 'edit'
  const [viewMode, setViewMode] = useState<'list' | 'detail' | 'add' | 'edit'>('list');
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [activeDetailTab, setActiveDetailTab] = useState<'overview' | 'ledger' | 'users'>('overview');

  const todayIsoDate = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, []);

  // Form State
  const [formData, setFormData] = useState<PaymentAccountFormData>({
    name: '',
    type: 'PHYSICAL_CASH',
    provider: 'Till Cash',
    accountNumber: '',
    branchId: session?.assignedBranch || branches[0]?.id || '',
    openingBalance: 0,
    openingDate: todayIsoDate,
    status: 'ACTIVE',
    notes: '',
    network: '',
  });
  const [formError, setFormError] = useState<string | null>(null);

  const refreshAccountsFromServer = async () => {
    const scope = isSuperAdmin ? currentBranchId : session?.assignedBranch || '';
    const res = await accountApiService.listAccounts(scope);
    if (res?.accounts) {
      setAccounts(res.accounts.map((a) => mapApiPaymentAccount(a)));
    }
  };

  useEffect(() => {
    refreshAccountsFromServer().catch(() => {
      // Never substitute fake accounts on API failure
    });
  }, [currentBranchId, isSuperAdmin, session, todayIsoDate]);

  const activeBranches = useMemo(
    () => branches.filter((b) => b.status === 'ACTIVE'),
    [branches]
  );

  useEffect(() => {
    if (viewMode !== 'add') return;
    if (!isSuperAdmin) {
      const assigned = session?.assignedBranch || '';
      setFormData((prev) => (prev.branchId === assigned ? prev : { ...prev, branchId: assigned }));
      return;
    }
    if (currentBranchId === 'ALL') {
      setFormData((prev) => (prev.branchId === '' ? prev : { ...prev, branchId: '' }));
      setFormError('Global branch is set to ALL (Read-Only). Please select an operational branch to create an account.');
      return;
    }
    const matched = activeBranches.find((b) => b.id === currentBranchId);
    if (matched) {
      setFormData((prev) => (prev.branchId === matched.id ? prev : { ...prev, branchId: matched.id }));
      setFormError((prev) =>
        prev && (prev.includes('ALL (Read-Only)') || prev.includes('branch') || prev.includes('Branch'))
          ? null
          : prev
      );
    } else {
      setFormData((prev) => (prev.branchId === '' ? prev : { ...prev, branchId: '' }));
      setFormError('Selected branch is inactive or unavailable. Please select an active branch.');
    }
  }, [viewMode, isSuperAdmin, currentBranchId, activeBranches, session?.assignedBranch]);

  const branchNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    branches.forEach((b) => {
      map[b.id] = b.name;
    });
    return map;
  }, [branches]);

  const filteredAccounts = useMemo(() => {
    return accounts.filter((a) => {
      const matchesSearch =
        a.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        a.provider.toLowerCase().includes(searchQuery.toLowerCase()) ||
        a.accountNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
        a.branchName.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesType = typeFilter === 'ALL' || a.type === typeFilter;
      const matchesStatus = statusFilter === 'ALL' || a.status === statusFilter;

      return matchesSearch && matchesType && matchesStatus;
    });
  }, [accounts, searchQuery, typeFilter, statusFilter]);

  const selectedAccount = useMemo(() => {
    return accounts.find((a) => a.id === selectedAccountId);
  }, [accounts, selectedAccountId]);

  const accountLedgerEntries = useMemo(() => {
    if (!selectedAccountId) return [];
    const entries = accountLedgerMockService.getEntriesForAccount(selectedAccountId);
    // Statement order: Opening Balance first, then chronological Money In / Out
    return [...entries].sort((a, b) => {
      if (a.type === 'OPENING_BALANCE' && b.type !== 'OPENING_BALANCE') return -1;
      if (b.type === 'OPENING_BALANCE' && a.type !== 'OPENING_BALANCE') return 1;
      return new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime();
    });
  }, [selectedAccountId, viewMode, activeDetailTab, accounts]);

  const accountSummary = useMemo(() => {
    if (!selectedAccount) {
      return { openingBalance: 0, moneyIn: 0, moneyOut: 0, currentBalance: 0 };
    }
    const recon = accountLedgerMockService.reconcileAccount(selectedAccount.id);
    const openingBalance =
      recon.openingBalance > 0 ? recon.openingBalance : selectedAccount.openingBalance;
    return {
      openingBalance,
      moneyIn: recon.totalMoneyIn,
      moneyOut: recon.totalMoneyOut,
      currentBalance: selectedAccount.currentBalance,
    };
  }, [selectedAccount, accountLedgerEntries]);

  const formatAccountTypeLabel = (type: PaymentAccountType) => {
    switch (type) {
      case 'PHYSICAL_CASH':
        return 'Physical Cash';
      case 'JAZZCASH':
        return 'JazzCash';
      case 'EASYPAISA':
        return 'Easypaisa';
      case 'LOAD_WALLET':
        return 'Load Wallet';
      case 'BANK':
        return 'Bank';
      case 'ONLINE_ACCOUNT':
        return 'Online Account';
      default:
        return 'Other';
    }
  };

  const formatLedgerEntryType = (type: AccountLedgerEntry['type']) => {
    switch (type) {
      case 'OPENING_BALANCE':
        return 'Opening Balance';
      case 'POS_SALE':
        return 'POS Sale';
      case 'CUSTOMER_PAYMENT':
        return 'Customer Collection';
      case 'MONEY_SERVICE':
        return 'Money Service';
      case 'EASY_LOAD':
        return 'Easy Load';
      case 'PURCHASE_PAYMENT':
        return 'Purchase Payment';
      case 'PURCHASE_REFUND':
        return 'Product Return Refund';
      case 'SUPPLIER_PAYMENT':
        return 'Supplier Payment';
      case 'EXPENSE':
        return 'Operating Expense';
      case 'INTERNAL_TRANSFER':
        return 'Account Transfer';
      case 'CASH_TRANSFER_OUT':
        return 'Cash Transfer Out';
      case 'CASH_TRANSFER_IN':
        return 'Cash Transfer In';
      case 'BRANCH_ALLOCATION_TRANSFER':
        return 'Branch Allocation Transfer';
      case 'SETTLEMENT':
        return 'Cash Settlement';
      case 'ADJUSTMENT':
        return 'Adjustment';
      case 'REVERSAL':
        return 'Reversal / Void';
      default:
        return String(type).replace(/_/g, ' ');
    }
  };

  // Branch staff for user assignment tab
  const branchStaff = useMemo(() => {
    if (!selectedAccount) return [];
    return userMockService.getUsers(session?.user.role || 'ADMIN', selectedAccount.branchId);
  }, [selectedAccount, session]);

  const getAccountIcon = (type: PaymentAccountType) => {
    switch (type) {
      case 'PHYSICAL_CASH':
        return <Banknote className="h-5 w-5 text-emerald-600" />;
      case 'JAZZCASH':
        return <Wallet className="h-5 w-5 text-orange-600" />;
      case 'EASYPAISA':
        return <Smartphone className="h-5 w-5 text-orange-600" />;
      case 'LOAD_WALLET':
        return <Zap className="h-5 w-5 text-amber-500" />;
      case 'BANK':
      default:
        return <Building2 className="h-5 w-5 text-slate-700" />;
    }
  };

  const handleOpenDetail = (id: string) => {
    setSelectedAccountId(id);
    setActiveDetailTab('overview');
    setViewMode('detail');
  };

  const handleOpenAdd = () => {
    if (isSuperAdmin && currentBranchId === 'ALL') {
      toast.error('Please select an operational branch before adding a payment account.');
      return;
    }
    const initialBranchId = isSuperAdmin
      ? (activeBranches.some((b) => b.id === currentBranchId) ? currentBranchId : '')
      : session?.assignedBranch || '';
    setFormData({
      name: '',
      type: 'PHYSICAL_CASH',
      provider: 'Till Cash',
      accountNumber: '',
      branchId: initialBranchId,
      openingBalance: 0,
      openingDate: todayIsoDate,
      status: 'ACTIVE',
      notes: '',
      network: '',
      custodyTier: 'SALES_CUSTODY',
      isManagementVault: false,
    });
    setFormError(null);
    setViewMode('add');
  };

  const handleOpenEdit = (acc: PaymentAccount) => {
    setSelectedAccountId(acc.id);
    setFormData({
      name: acc.name,
      type: acc.type,
      provider: acc.provider,
      accountNumber: acc.accountNumber,
      branchId: acc.branchId,
      openingBalance: acc.openingBalance,
      openingDate: acc.openingDate || acc.createdAt.slice(0, 10),
      status: acc.status,
      notes: acc.notes || '',
      network: acc.network || '',
      custodyTier:
        acc.type === 'PHYSICAL_CASH'
          ? acc.custodyTier || (acc.isManagementVault ? 'MANAGEMENT_SAFE' : 'SALES_CUSTODY')
          : undefined,
      isManagementVault: acc.type === 'PHYSICAL_CASH' ? Boolean(acc.isManagementVault) : undefined,
    });
    setFormError(null);
    setViewMode('edit');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (viewMode === 'add') {
      if (isSuperAdmin && currentBranchId === 'ALL') {
        setFormError('Global branch is set to ALL (Read-Only). Please select an operational branch to create an account.');
        return;
      }
      if (!formData.branchId) {
        setFormError('Please select a branch.');
        return;
      }
      if (!activeBranches.some((b) => b.id === formData.branchId)) {
        setFormError('Selected branch is invalid or inactive. Please select an active branch.');
        return;
      }
      if ((Number(formData.openingBalance) || 0) < 0) {
        setFormError('Opening balance cannot be negative.');
        return;
      }
      try {
        const res = await accountApiService.createAccount({
          name: formData.name.trim(),
          type: formData.type,
          provider: (formData.provider || formData.type).trim(),
          accountNumber: (formData.accountNumber || '0000').trim(),
          branchId: formData.branchId,
          openingBalance: Number(formData.openingBalance) || 0,
          ...(formData.type === 'PHYSICAL_CASH' && formData.custodyTier ? { custodyTier: formData.custodyTier } : {}),
          ...(formData.type === 'PHYSICAL_CASH' ? { isManagementVault: Boolean(formData.isManagementVault) } : {}),
          assignedUserIds: formData.assignedUserIds || [],
          ...(formData.notes?.trim() ? { notes: formData.notes.trim() } : {}),
        });
        await refreshAccountsFromServer();
        setSelectedAccountId(res.account?.id || null);
        setViewMode('detail');
      } catch (err: any) {
        setFormError(err?.message || 'Failed to create payment account.');
      }
    } else if (viewMode === 'edit' && selectedAccountId) {
      try {
        await accountApiService.updateAccount(selectedAccountId, {
          name: formData.name.trim(),
          provider: (formData.provider || formData.type).trim(),
          status: formData.status,
          ...(formData.type === 'PHYSICAL_CASH' && formData.custodyTier ? { custodyTier: formData.custodyTier } : {}),
          assignedUserIds: formData.assignedUserIds || [],
          ...(formData.notes?.trim() ? { notes: formData.notes.trim() } : {}),
        });
        await refreshAccountsFromServer();
        setViewMode('detail');
      } catch (err: any) {
        setFormError(err?.message || 'Failed to update account.');
      }
    }
  };

  const handleToggleStatus = async (id: string) => {
    const existing = accounts.find((a) => a.id === id);
    if (!existing) return;
    try {
      await accountApiService.updateAccount(id, {
        status: existing.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
      });
      await refreshAccountsFromServer();
    } catch (err: any) {
      toast.error(err?.message || 'Could not change status.');
    }
  };

  const handleToggleUserAssignment = async (userId: string) => {
    if (!selectedAccount) return;
    const currentList = [...selectedAccount.assignedUserIds];
    const idx = currentList.indexOf(userId);
    if (idx === -1) {
      currentList.push(userId);
    } else {
      currentList.splice(idx, 1);
    }
    try {
      await accountApiService.updateAccount(selectedAccount.id, {
        assignedUserIds: currentList,
      });
      await refreshAccountsFromServer();
    } catch (err: any) {
      toast.error(err?.message || 'Could not update user assignment.');
    }
  };

  return (
    <div className="space-y-4">
      {/* SUBVIEW 1: ACCOUNT LIST */}
      {viewMode === 'list' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 leading-tight">Payment Accounts</h2>
              <p className="text-xs text-slate-500">
                {isSuperAdmin ? 'Custody drawers, merchant SIMs, and bank ledgers' : `Accounts for ${currentBranch?.name || 'Selected Branch'}`}
              </p>
            </div>

            <button
              type="button"
              onClick={handleOpenAdd}
              className="h-10 px-3.5 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-semibold text-xs flex items-center gap-1.5 shadow-xs transition-all cursor-pointer shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>Add Account</span>
            </button>
          </div>

          {/* Search bar */}
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
              <Search className="h-4 w-4" />
            </div>
            <input
              type="text"
              placeholder="Search account name, number, provider, or branch..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
            />
          </div>

          {/* Type Filter Chips */}
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {[
              { id: 'ALL', label: 'All Accounts' },
              { id: 'PHYSICAL_CASH', label: 'Cash Drawers' },
              { id: 'JAZZCASH', label: 'JazzCash' },
              { id: 'EASYPAISA', label: 'Easypaisa' },
              { id: 'LOAD_WALLET', label: 'Load Wallets' },
              { id: 'BANK', label: 'Banks' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id as any)}
                className={cn(
                  'px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer select-none',
                  typeFilter === tab.id
                    ? 'bg-orange-500 text-white shadow-2xs'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Accounts Cards List */}
          {filteredAccounts.length === 0 ? (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center flex flex-col items-center justify-center">
              <Wallet className="h-8 w-8 text-slate-300 mb-2" />
              <h4 className="text-xs font-semibold text-slate-800">No payment accounts found</h4>
              <p className="text-[11px] text-slate-500 mt-0.5">Click Add Account to set up a float location.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredAccounts.map((acc) => (
                <div
                  key={acc.id}
                  onClick={() => handleOpenDetail(acc.id)}
                  className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs hover:border-orange-300 active:bg-slate-50 transition-all cursor-pointer space-y-3 select-none"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-orange-50 border border-orange-200 flex items-center justify-center font-semibold text-xs shrink-0">
                        {getAccountIcon(acc.type)}
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 leading-tight">
                          {acc.name}
                        </h3>
                        <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-500">
                          <span className="font-semibold text-slate-700">{acc.provider}</span>
                          <span>·</span>
                          <span className="font-mono">{acc.maskedNumber}</span>
                        </div>
                      </div>
                    </div>

                    <StatusBadge status={acc.status} size="sm" />
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                    <div className="text-slate-500">
                      <span className="text-[10.5px] font-medium text-slate-600 block">
                        {formatAccountTypeLabel(acc.type)} · {acc.branchName}
                      </span>
                      <span className="text-[10.5px] text-slate-400 tabular-nums">
                        Opening: Rs {acc.openingBalance.toLocaleString()}
                      </span>
                    </div>

                    <div className="text-right">
                      <span className="text-[10px] text-slate-400 block">Current Balance</span>
                      <CurrencyText amount={acc.currentBalance} size="sm" className="font-semibold text-slate-900" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBVIEW 2: ACCOUNT DETAIL WITH OVERVIEW, LEDGER, AND USERS */}
      {viewMode === 'detail' && selectedAccount && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 active:scale-95 cursor-pointer py-1.5 px-2 rounded-lg hover:bg-slate-100"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>All Accounts</span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleOpenEdit(selectedAccount)}
                className="h-9 px-3 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 active:scale-95 text-slate-700 font-semibold text-xs flex items-center gap-1.5 shadow-2xs cursor-pointer"
              >
                <Edit2 className="h-3.5 w-3.5" />
                <span>Edit</span>
              </button>

              <button
                type="button"
                onClick={() => handleToggleStatus(selectedAccount.id)}
                className={cn(
                  'h-9 px-3 rounded-xl font-semibold text-xs flex items-center gap-1.5 shadow-2xs cursor-pointer transition-all active:scale-95',
                  selectedAccount.status === 'ACTIVE'
                    ? 'bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100'
                    : 'bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                )}
              >
                {selectedAccount.status === 'ACTIVE' ? (
                  <>
                    <PowerOff className="h-3.5 w-3.5" />
                    <span>Deactivate</span>
                  </>
                ) : (
                  <>
                    <Power className="h-3.5 w-3.5" />
                    <span>Reactivate</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Account Detail Header Card */}
          <div className="p-5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-xl bg-orange-50 border border-orange-200 flex items-center justify-center font-semibold shrink-0">
                  {getAccountIcon(selectedAccount.type)}
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 leading-tight">
                    {selectedAccount.name}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {selectedAccount.provider} · <span className="font-mono">{selectedAccount.accountNumber}</span>
                  </p>
                </div>
              </div>

              <StatusBadge status={selectedAccount.status} size="md" />
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-2.5 text-xs">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>
                  {formatAccountTypeLabel(selectedAccount.type)} · {selectedAccount.branchName}
                </span>
                <span>
                  Opening Date: {selectedAccount.openingDate || selectedAccount.createdAt.slice(0, 10)}
                </span>
              </div>

              {selectedAccount.masterAccountId && (
                <div className="flex items-center justify-between p-2 rounded-lg bg-orange-50 border border-orange-200/80 text-[11px]">
                  <span className="text-orange-800 font-medium">Company Shared Total</span>
                  <CurrencyText
                    amount={paymentAccountMockService.getCompanyOperationalBalanceForMaster(
                      selectedAccount.masterAccountId
                    )}
                    size="sm"
                    className="font-semibold text-orange-900"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
                  <span className="text-[10px] text-slate-500 block">Opening Balance</span>
                  <CurrencyText amount={accountSummary.openingBalance} size="sm" className="font-semibold text-slate-900" />
                </div>
                <div className="p-2.5 rounded-lg bg-emerald-50/60 border border-emerald-200/70">
                  <span className="text-[10px] text-emerald-800 block">Money In</span>
                  <CurrencyText amount={accountSummary.moneyIn} size="sm" className="font-semibold text-emerald-700" />
                </div>
                <div className="p-2.5 rounded-lg bg-rose-50/60 border border-rose-200/70">
                  <span className="text-[10px] text-rose-800 block">Money Out</span>
                  <CurrencyText amount={accountSummary.moneyOut} size="sm" className="font-semibold text-rose-700" />
                </div>
                <div className="p-2.5 rounded-lg bg-orange-50/70 border border-orange-200">
                  <span className="text-[10px] text-orange-800 block">Current Balance</span>
                  <CurrencyText amount={accountSummary.currentBalance} size="sm" className="font-semibold text-orange-700" />
                </div>
              </div>
            </div>
          </div>

          {/* Segmented Detail Tabs: Overview, Transaction History, Staff */}
          <div className="grid grid-cols-3 gap-1 bg-slate-200/70 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveDetailTab('overview')}
              className={cn(
                'py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                activeDetailTab === 'overview'
                  ? 'bg-white text-orange-600 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              )}
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => setActiveDetailTab('ledger')}
              className={cn(
                'py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                activeDetailTab === 'ledger'
                  ? 'bg-white text-orange-600 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              )}
            >
              History ({accountLedgerEntries.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveDetailTab('users')}
              className={cn(
                'py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                activeDetailTab === 'users'
                  ? 'bg-white text-orange-600 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              )}
            >
              Staff ({selectedAccount.assignedUserIds.length})
            </button>
          </div>

          {/* TAB 1: OVERVIEW */}
          {activeDetailTab === 'overview' && (
            <div className="p-5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3 text-xs">
              <div className="space-y-2">
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-400">Account Type:</span>
                  <span className="font-semibold text-slate-800">{formatAccountTypeLabel(selectedAccount.type)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-400">Branch:</span>
                  <span className="font-semibold text-slate-800">{selectedAccount.branchName}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-400">Provider:</span>
                  <span className="font-semibold text-slate-800">{selectedAccount.provider}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-400">Account / Number:</span>
                  <span className="font-mono font-semibold text-slate-800">{selectedAccount.accountNumber}</span>
                </div>
                {selectedAccount.network && (
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-400">Telecom Network:</span>
                    <span className="font-semibold text-slate-800">{selectedAccount.network}</span>
                  </div>
                )}
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-400">Opening Date:</span>
                  <span className="font-semibold text-slate-800">
                    {selectedAccount.openingDate || selectedAccount.createdAt.slice(0, 10)}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-400">Opening Balance:</span>
                  <span className="font-semibold text-slate-800 tabular-nums">
                    Rs {accountSummary.openingBalance.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-400">Money In:</span>
                  <span className="font-semibold text-emerald-700 tabular-nums">
                    Rs {accountSummary.moneyIn.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-400">Money Out:</span>
                  <span className="font-semibold text-rose-700 tabular-nums">
                    Rs {accountSummary.moneyOut.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-400">Current Balance:</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    Rs {accountSummary.currentBalance.toLocaleString()}
                  </span>
                </div>
              </div>

              {selectedAccount.notes && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-slate-600 mt-2">
                  <span className="font-semibold text-slate-800 block mb-0.5">Account Notes</span>
                  <p>{selectedAccount.notes}</p>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: TRANSACTION HISTORY */}
          {activeDetailTab === 'ledger' && (
            <div className="space-y-2.5">
              {accountLedgerEntries.length === 0 ? (
                <div className="p-8 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center text-xs text-slate-500">
                  <FileText className="h-6 w-6 text-slate-300 mx-auto mb-1.5" />
                  <p className="font-semibold text-slate-700">No transaction history recorded</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">Opening balances, collections, transfers, and payments will appear here.</p>
                </div>
              ) : (
                accountLedgerEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-slate-900">{formatLedgerEntryType(entry.type)}</span>
                        <span className="font-mono text-[10.5px] text-slate-500">{entry.reference}</span>
                      </div>
                      <span className="text-[10.5px] text-slate-500 shrink-0">
                        {new Date(entry.timestamp).toLocaleDateString()}
                      </span>
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-slate-100 tabular-nums">
                      <div className="text-[11px] text-slate-500">
                        {entry.type === 'OPENING_BALANCE' ? (
                          <span className="text-slate-800 font-semibold">
                            Opening: Rs {entry.moneyIn.toLocaleString()}
                          </span>
                        ) : (
                          <>
                            {entry.moneyIn > 0 && (
                              <span className="text-emerald-700 font-semibold">
                                Money In: +Rs {entry.moneyIn.toLocaleString()}
                              </span>
                            )}
                            {entry.moneyOut > 0 && (
                              <span className="text-rose-700 font-semibold">
                                Money Out: -Rs {entry.moneyOut.toLocaleString()}
                              </span>
                            )}
                            {entry.moneyIn === 0 && entry.moneyOut === 0 && (
                              <span className="text-slate-400 italic">Rs 0</span>
                            )}
                          </>
                        )}
                      </div>

                      <div className="text-right">
                        <span className="text-[10.5px] text-slate-500">Running Balance: </span>
                        <strong className="text-slate-900 font-mono">Rs {entry.runningBalance.toLocaleString()}</strong>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>{entry.userName ? `Created / Processed By: ${entry.userName}` : ''}</span>
                      <span>{entry.branchId}</span>
                    </div>

                    {entry.notes && (
                      <p className="text-[10.5px] text-slate-500 pt-0.5">{entry.notes}</p>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 3: ASSIGNED USERS */}
          {activeDetailTab === 'users' && (
            <div className="p-5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
                  Staff Custody Authorization
                </span>
                <span className="text-[10px] text-slate-400">Sales Access</span>
              </div>
              <p className="text-[11px] text-slate-500 leading-snug">
                Authorized staff members can view and operate this till or SIM float during counter shifts.
              </p>

              <div className="space-y-2 pt-1">
                {branchStaff.map((staff) => {
                  const isAssigned = selectedAccount.assignedUserIds.includes(staff.id);
                  return (
                    <div
                      key={staff.id}
                      onClick={() => handleToggleUserAssignment(staff.id)}
                      className={cn(
                        'p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-colors select-none text-xs',
                        isAssigned
                          ? 'border-orange-500 bg-orange-50/70 text-orange-950 font-semibold'
                          : 'border-slate-200 bg-slate-50 text-slate-600'
                      )}
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="h-8 w-8 rounded-lg bg-orange-500 text-white font-semibold flex items-center justify-center text-xs">
                          {staff.fullName.substring(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <p className="leading-tight">{staff.fullName}</p>
                          <span className="text-[10px] text-slate-400 font-normal">@{staff.username}</span>
                        </div>
                      </div>

                      <div
                        className={cn(
                          'h-5 w-5 rounded-md flex items-center justify-center shrink-0 transition-colors',
                          isAssigned ? 'bg-orange-500 text-white' : 'border border-slate-300 bg-white'
                        )}
                      >
                        {isAssigned && <Check className="h-3.5 w-3.5" />}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUBVIEW 3 & 4: ADD / EDIT ACCOUNT */}
      {(viewMode === 'add' || viewMode === 'edit') && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode(selectedAccountId ? 'detail' : 'list')}
              className="p-1.5 -ml-1 text-slate-600 hover:text-slate-900 active:bg-slate-100 rounded-lg cursor-pointer"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div>
              <h2 className="text-lg font-semibold text-slate-900 leading-tight">
                {viewMode === 'add' ? 'Add Payment Account' : 'Edit Account'}
              </h2>
              <p className="text-xs text-slate-500">
                {viewMode === 'add' ? 'Configure a cash till, wallet, or bank account' : `Updating ${formData.name}`}
              </p>
            </div>
          </div>

          <form onSubmit={handleSave} className="space-y-3.5">
            <div className="p-5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3.5">
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Account Name */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Account Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Counter 2 Cash Drawer or JazzCash Float 2"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                />
              </div>

              {/* Account Type */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Account Type
                </label>
                <select
                  value={formData.type}
                  onChange={(e) => {
                    const nextType = e.target.value as PaymentAccountType;
                    setFormData({
                      ...formData,
                      type: nextType,
                      custodyTier: nextType === 'PHYSICAL_CASH' ? (formData.custodyTier || 'SALES_CUSTODY') : undefined,
                      isManagementVault: nextType === 'PHYSICAL_CASH' ? (formData.custodyTier === 'MANAGEMENT_SAFE') : undefined,
                    });
                  }}
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                >
                  <option value="PHYSICAL_CASH">PHYSICAL CASH (Till / Safe)</option>
                  <option value="JAZZCASH">JAZZCASH (Merchant / Agent SIM)</option>
                  <option value="EASYPAISA">EASYPAISA (Float Wallet)</option>
                  <option value="LOAD_WALLET">LOAD WALLET (EasyLoad Pool)</option>
                  <option value="BANK">BANK ACCOUNT (1Link / Deposit)</option>
                  <option value="ONLINE_ACCOUNT">ONLINE / DIGITAL ACCOUNT</option>
                  <option value="OTHER">OTHER CUSTODY</option>
                </select>
              </div>

              {/* Physical Cash Custody Tier */}
              {formData.type === 'PHYSICAL_CASH' && (
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Cash Custody Tier
                  </label>
                  <select
                    value={formData.custodyTier || 'SALES_CUSTODY'}
                    onChange={(e) => {
                      const nextTier = e.target.value as PhysicalCashCustodyTier;
                      setFormData({
                        ...formData,
                        custodyTier: nextTier,
                        isManagementVault: nextTier === 'MANAGEMENT_SAFE',
                      });
                    }}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                  >
                    {isSuperAdmin && (
                      <option value="MANAGEMENT_SAFE">Management Safe (Branch Vault)</option>
                    )}
                    {isSuperAdmin && (
                      <option value="SUPER_ADMIN_CUSTODY">Super Admin Custody</option>
                    )}
                    <option value="ADMIN_CUSTODY">Admin Custody</option>
                    <option value="SALES_CUSTODY">Sales Custody (Cashier Till)</option>
                  </select>
                </div>
              )}

              {/* Provider Name */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Provider Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. JazzCash, Meezan Bank, Till Cash..."
                  value={formData.provider}
                  onChange={(e) => setFormData({ ...formData, provider: e.target.value })}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                />
              </div>

              {/* Account Number / Identifier */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Account / SIM / Wallet Number <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 0300-1234567 or IBAN"
                  value={formData.accountNumber}
                  onChange={(e) => setFormData({ ...formData, accountNumber: e.target.value })}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                />
              </div>

              {/* Branch Assignment */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Branch
                </label>
                {isSuperAdmin ? (
                  <select
                    value={formData.branchId}
                    onChange={(e) => {
                      const nextBranchId = e.target.value;
                      setFormData({ ...formData, branchId: nextBranchId });
                      if (nextBranchId) {
                        setFormError((prev) =>
                          prev && (prev.includes('branch') || prev.includes('Branch')) ? null : prev
                        );
                      }
                    }}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                  >
                    <option value="">Select Branch</option>
                    {(viewMode === 'add' ? activeBranches : branches).map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.city})
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-700 font-semibold flex items-center justify-between">
                    <span>{currentBranch?.name || 'Selected Branch'}</span>
                    <Building2 className="h-3.5 w-3.5 text-slate-400" />
                  </div>
                )}
              </div>

              {/* Opening Balance & Opening Date (Protected by Opening Balance Rule) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Opening Balance (PKR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    disabled={viewMode === 'edit'}
                    placeholder="Rs 0"
                    value={formData.openingBalance}
                    onChange={(e) => setFormData({ ...formData, openingBalance: Number(e.target.value) || 0 })}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white disabled:bg-slate-100 disabled:text-slate-500 text-xs font-semibold text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Opening Date
                  </label>
                  <input
                    type="date"
                    disabled={viewMode === 'edit'}
                    value={formData.openingDate || todayIsoDate}
                    onChange={(e) => setFormData({ ...formData, openingDate: e.target.value })}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white disabled:bg-slate-100 disabled:text-slate-500 text-xs font-semibold text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                  />
                </div>
              </div>
              {viewMode === 'edit' && (
                <p className="text-[11px] text-amber-700 font-medium">
                  Opening balance and opening date can only be set during initial account setup and cannot be modified afterwards. Use an approved adjustment for corrections.
                </p>
              )}

              {/* Operational Status */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Operational Status
                </label>
                <select
                  value={formData.status}
                  onChange={(e) => setFormData({ ...formData, status: e.target.value as 'ACTIVE' | 'INACTIVE' })}
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="INACTIVE">INACTIVE</option>
                </select>
              </div>

              {/* Notes */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Account Notes (Optional)
                </label>
                <input
                  type="text"
                  placeholder="Custody remarks or device hardware notes"
                  value={formData.notes || ''}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                />
              </div>
            </div>

            <div className="pt-2 sticky bottom-2 z-10">
              <button
                type="submit"
                disabled={
                  viewMode === 'add' &&
                  ((isSuperAdmin && currentBranchId === 'ALL') || !formData.branchId)
                }
                className="w-full h-12 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{viewMode === 'add' ? 'Create Account' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
