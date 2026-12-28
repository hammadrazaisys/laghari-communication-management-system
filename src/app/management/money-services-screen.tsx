import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { CurrencyText } from '../../components/ui/currency-text';
import { StatusBadge } from '../../components/ui/status-badge';
import type { PaymentAccount, PaymentAccountType } from '../../services/account/paymentAccountMockService';
import {
  MoneyServiceTransaction,
  MoneyServiceReversalRequest,
  MoneyServiceTransactionType,
  MoneyServiceDraft,
} from '../../types/moneyService';
import { moneyServiceDraftService } from '../../services/moneyService/moneyServiceDraftService';
import {
  Send,
  ArrowDownLeft,
  ArrowRightLeft,
  Search,
  Building2,
  RotateCcw,
  Plus,
  ChevronRight,
  Check,
  X,
  Wallet,
  History,
  ArrowLeft,
  ShieldAlert,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { moneyServicesApiService } from '../../services/moneyService/moneyServicesApiService';
import { accountApiService } from '../../services/account/accountApiService';
import { mapApiPaymentAccount } from '../../services/api/domainMappers';
import { useToast } from '../../components/ui/toast';
import { AlertDialog } from '../../components/ui/alert-dialog';

type SimpleMoneyTab = 'accounts' | 'transactions';

const MONEY_SERVICE_ACCOUNT_TYPES: Array<{ value: Exclude<PaymentAccountType, 'PHYSICAL_CASH' | 'LOAD_WALLET'>; label: string; defaultProvider: string }> = [
  { value: 'EASYPAISA', label: 'Easypaisa', defaultProvider: 'Easypaisa' },
  { value: 'JAZZCASH', label: 'JazzCash', defaultProvider: 'JazzCash' },
  { value: 'BANK', label: 'Bank Account', defaultProvider: 'Bank' },
  { value: 'ONLINE_ACCOUNT', label: 'Online Account', defaultProvider: 'Online Wallet' },
  { value: 'OTHER', label: 'Other Account', defaultProvider: 'Other' },
];

export const ManagementMoneyScreen: React.FC = () => {
  const { session } = useAuth();
  const toast = useToast();
  const { branches, currentBranchId, setCurrentBranch } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const canManageAccounts = session?.user.role === 'SUPER_ADMIN' || session?.user.role === 'ADMIN';
  const branchScope = isSuperAdmin ? currentBranchId : session?.assignedBranch || '';

  const resolveBranchLabel = useCallback(
    (branchIdOrName?: string): string => {
      if (!branchIdOrName) return '—';
      const found = branches.find((b) => b.id === branchIdOrName || b.code === branchIdOrName);
      if (found) return `${found.name} (${found.code})`;
      return branchIdOrName;
    },
    [branches]
  );

  const [activeTab, setActiveTab] = useState<SimpleMoneyTab>('accounts');
  const [discardDraftId, setDiscardDraftId] = useState<string | null>(null);
  const [historyAccountId, setHistoryAccountId] = useState<string | null>(null);
  const [showAttentionItems, setShowAttentionItems] = useState(false);

  // Canonical API state (zero mock fallbacks)
  const [allAccounts, setAllAccounts] = useState<PaymentAccount[]>([]);
  const [cashCustodyAccounts, setCashCustodyAccounts] = useState<PaymentAccount[]>([]);
  const [transactions, setTransactions] = useState<MoneyServiceTransaction[]>([]);
  const [reversalRequests, setReversalRequests] = useState<MoneyServiceReversalRequest[]>([]);
  const [drafts, setDrafts] = useState<MoneyServiceDraft[]>([]);
  const [accountHistoryState, setAccountHistoryState] = useState<{
    loading: boolean;
    error: string | null;
    openingBalance: number;
    totalMoneyIn: number;
    totalMoneyOut: number;
    hasMissingOpeningLedgerEntry: boolean;
    entries: any[];
  }>({
    loading: false,
    error: null,
    openingBalance: 0,
    totalMoneyIn: 0,
    totalMoneyOut: 0,
    hasMissingOpeningLedgerEntry: false,
    entries: [],
  });

  // Account creation form
  const [addAccountOpen, setAddAccountOpen] = useState(false);
  const [newAccName, setNewAccName] = useState('');
  const [newAccType, setNewAccType] = useState<Exclude<PaymentAccountType, 'PHYSICAL_CASH' | 'LOAD_WALLET'>>('EASYPAISA');
  const [newAccProvider, setNewAccProvider] = useState('Easypaisa');
  const [newAccNumber, setNewAccNumber] = useState('');
  const [newAccBranchId, setNewAccBranchId] = useState(() =>
    branchScope !== 'ALL' ? branchScope : branches[0]?.id || ''
  );
  const [newAccOpeningBal, setNewAccOpeningBal] = useState('0');
  const [newAccOpeningDate, setNewAccOpeningDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [newAccNotes, setNewAccNotes] = useState('');
  const [newAccStatus, setNewAccStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');

  // Transactions filters
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | MoneyServiceTransactionType>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'POSTED' | 'REVERSED'>('ALL');

  // Reversal review dialog
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [activeReversalRequest, setActiveReversalRequest] = useState<MoneyServiceReversalRequest | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'APPROVED' | 'REJECTED'>('APPROVED');
  const [reviewNotes, setReviewNotes] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [isProcessingReview, setIsProcessingReview] = useState(false);

  const reloadFromApi = useCallback(() => {
    Promise.all([
      accountApiService.listAccounts(branchScope),
      moneyServicesApiService.listTransactions(branchScope),
      moneyServicesApiService.listReversalRequests({ branchId: branchScope }),
    ])
      .then(([accRes, txnRes, revReqRes]) => {
        if (accRes?.accounts) {
          const mappedAccs: PaymentAccount[] = accRes.accounts.map((a) => mapApiPaymentAccount(a));
          setAllAccounts(mappedAccs.filter((a) => a.type !== 'PHYSICAL_CASH' && a.type !== 'LOAD_WALLET'));
          setCashCustodyAccounts(mappedAccs.filter((a) => a.type === 'PHYSICAL_CASH' && a.status === 'ACTIVE'));
        }
        if (txnRes?.transactions) {
          setTransactions(
            txnRes.transactions.map((t: any) => ({
              id: t.id,
              transactionNo: t.txnNo || t.id,
              referenceNo: t.txnNo || t.id,
              transactionType: t.serviceType || 'OTHER_SERVICE',
              type: t.serviceType || 'OTHER_SERVICE',
              direction: t.direction,
              providerName: t.providerName || '',
              serviceAmount: Number(t.principalAmount || 0),
              principalAmount: Number(t.principalAmount || 0),
              feeAmount: Number(t.serviceCharge || 0),
              serviceFee: Number(t.serviceCharge || 0),
              commission: Number(t.commission || 0),
              netAmount: Number(t.principalAmount || 0) + Number(t.serviceCharge || 0),
              cashAccountId: t.cashAccountId || undefined,
              digitalAccountId: t.digitalAccountId || undefined,
              officialReference: t.providerRef || 'Not provided',
              providerReference: t.providerRef || undefined,
              customerMobile: t.recipientPhone || t.senderPhone || '',
              senderPhone: t.senderPhone || undefined,
              recipientPhone: t.recipientPhone || undefined,
              branchId: t.branchId,
              branchName: t.branchName || t.branchId || '',
              shiftId: t.shiftId || undefined,
              userId: t.userId,
              userName: t.userName || t.userId || '',
              status: t.status || 'POSTED',
              source: t.source || 'MANUAL',
              postedAt: t.createdAt || new Date().toISOString(),
              createdAt: t.createdAt || new Date().toISOString(),
            })) as any
          );
        }
        setReversalRequests(
          (revReqRes?.requests || []).map((r: any) => ({
            id: r.id,
            transactionId: r.transactionId,
            transactionNo: r.transactionNo || r.transactionId,
            branchId: r.branchId,
            serviceAmount: Number(r.principalAmount ?? 0),
            feeAmount: Number(r.serviceCharge ?? 0),
            reasonCode: r.reason,
            requestedById: r.requestedById,
            userName: r.requestedByName || r.requestedById,
            status: r.status === 'REQUESTED' ? 'PENDING' : r.status,
            createdAt: r.createdAt,
          })) as any
        );
      })
      .catch((err: unknown) => {
        toast.error(err instanceof Error ? err.message : 'Unable to load Money Services data.');
      });
  }, [branchScope]);

  useEffect(() => {
    reloadFromApi();
    setDrafts(moneyServiceDraftService.getDrafts());
  }, [reloadFromApi]);

  useEffect(() => {
    if (!historyAccountId) return;
    setAccountHistoryState((prev) => ({ ...prev, loading: true, error: null }));
    accountApiService
      .getAccountLedger(historyAccountId)
      .then((res) => {
        const rows = (res?.entries || []).map((e: any) => ({
          id: e.id,
          type: e.entryType || 'ENTRY',
          sourceType: e.sourceModule || e.entryType || 'ENTRY',
          reference: e.referenceNo || e.sourceId || '',
          notes: e.description || '',
          timestamp: e.createdAt || new Date().toISOString(),
          userName: e.actorUserName || e.actorName || e.actorUserId || 'Staff',
          branchId: e.branchName || e.branchId || '',
          moneyIn: Number(e.credit || 0),
          moneyOut: Number(e.debit || 0),
          balanceAfter: Number(e.runningBalance ?? e.balanceAfter ?? 0),
        }));
        setAccountHistoryState({
          loading: false,
          error: null,
          openingBalance: Number(res?.accountOpeningBalance ?? res?.openingBalance ?? 0),
          totalMoneyIn: Number(res?.totalMoneyIn ?? 0),
          totalMoneyOut: Number(res?.totalMoneyOut ?? 0),
          hasMissingOpeningLedgerEntry: Boolean(res?.hasMissingOpeningLedgerEntry),
          entries: rows,
        });
      })
      .catch((err: unknown) => {
        setAccountHistoryState((prev) => ({
          ...prev,
          loading: false,
          error: err instanceof Error ? err.message : 'Failed to load account ledger.',
          entries: [],
        }));
      });
  }, [historyAccountId]);

  useEffect(() => {
    if (branchScope !== 'ALL' && branchScope) {
      setNewAccBranchId(branchScope);
    } else if (!newAccBranchId && branches[0]) {
      setNewAccBranchId(branches[0].id);
    }
  }, [branchScope, branches]);

  const metrics = useMemo(() => {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const postedToday = transactions.filter(
      (t) => t.status === 'POSTED' && String(t.postedAt || t.createdAt || '').slice(0, 10) === todayPrefix
    );
    return {
      totalServiceAmount: postedToday.reduce((s, t) => s + Number(t.serviceAmount || 0), 0),
      totalFeeIncome: postedToday.reduce(
        (s, t) => s + Number(t.feeAmount || 0) + Number((t as any).commission || 0),
        0
      ),
      transactionCount: postedToday.length,
    };
  }, [transactions]);

  const pendingReversals = useMemo(
    () => reversalRequests.filter((r) => r.status === 'PENDING'),
    [reversalRequests]
  );

  const pendingDrafts = useMemo(
    () => drafts.filter((d) => d.status !== 'POSTED' && d.status !== 'DISCARDED'),
    [drafts]
  );

  const totalAccountBalance = useMemo(
    () => allAccounts.filter((a) => a.status === 'ACTIVE').reduce((s, a) => s + a.currentBalance, 0),
    [allAccounts]
  );

  const totalPhysicalCashBalance = useMemo(
    () => cashCustodyAccounts.reduce((s, a) => s + a.currentBalance, 0),
    [cashCustodyAccounts]
  );

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return transactions.filter((t) => {
      const matchesSearch =
        !q ||
        (t.transactionNo || '').toLowerCase().includes(q) ||
        (t.officialReference || '').toLowerCase().includes(q) ||
        (t.customerMobile || '').includes(q) ||
        (t.providerName || '').toLowerCase().includes(q) ||
        (t.userName || '').toLowerCase().includes(q);
      const matchesType = typeFilter === 'ALL' || t.transactionType === typeFilter;
      const matchesStatus = statusFilter === 'ALL' || t.status === statusFilter;
      return matchesSearch && matchesType && matchesStatus;
    });
  }, [transactions, searchQuery, typeFilter, statusFilter]);

  const openMoneyWorkflow = (type: MoneyServiceTransactionType, draftId?: string) => {
    if (typeof window !== 'undefined') {
      const qs = new URLSearchParams({ type });
      if (draftId) qs.set('draftId', draftId);
      window.location.hash = `#/management/money-services/new?${qs.toString()}`;
    }
  };

  const handleOpenDetail = (txn: MoneyServiceTransaction) => {
    if (typeof window !== 'undefined') {
      window.location.hash = `#/management/money-services/${encodeURIComponent(txn.id)}`;
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageAccounts) {
      toast.error('Only Super Admin or Admin can create Money Service accounts.');
      return;
    }
    const targetBranchId = isSuperAdmin ? newAccBranchId : session?.assignedBranch || '';
    if (!targetBranchId || targetBranchId === 'ALL') {
      toast.error('Select a concrete branch before creating a Money Service account.');
      return;
    }
    const openBal = Number(newAccOpeningBal) || 0;
    if (openBal < 0) {
      toast.error('Opening balance cannot be negative.');
      return;
    }

    try {
      const res = await accountApiService.createAccount({
        name: newAccName.trim(),
        type: newAccType,
        provider: newAccProvider.trim(),
        accountNumber: newAccNumber.trim(),
        branchId: targetBranchId,
        openingBalance: openBal,
        notes: [newAccOpeningDate ? `Opening Date: ${newAccOpeningDate}` : '', newAccNotes.trim()]
          .filter(Boolean)
          .join(' | ') || undefined,
        status: newAccStatus,
      });
      toast.success(`Created account "${res.account?.name || newAccName.trim()}"`);
      setAddAccountOpen(false);
      setNewAccName('');
      setNewAccNumber('');
      setNewAccOpeningBal('0');
      setNewAccNotes('');
      reloadFromApi();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not create Money Service account.');
    }
  };

  const handleExecuteReversalReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeReversalRequest) return;
    setIsProcessingReview(true);
    setReviewError(null);
    try {
      if (reviewDecision === 'REJECTED') {
        await moneyServicesApiService.rejectReversalRequest(activeReversalRequest.id, {
          resolutionNotes: reviewNotes.trim() || 'Rejected by supervisor',
        });
        toast.success(`Rejected reversal ${activeReversalRequest.transactionNo}`);
      } else {
        await moneyServicesApiService.approveReversalRequest(activeReversalRequest.id, {
          resolutionNotes: reviewNotes.trim() || 'Approved by supervisor',
        });
        toast.success(`Reversed ${activeReversalRequest.transactionNo}`);
      }
      setReviewModalOpen(false);
      setActiveReversalRequest(null);
      reloadFromApi();
    } catch (err: unknown) {
      setReviewError(err instanceof Error ? err.message : 'Failed to process reversal review.');
    } finally {
      setIsProcessingReview(false);
    }
  };

  const historyAccount = historyAccountId
    ? allAccounts.find((a) => a.id === historyAccountId)
    : undefined;

  // Compact Account History Subview
  if (historyAccount) {
    const recon = {
      openingBalance: accountHistoryState.openingBalance,
      totalMoneyIn: accountHistoryState.totalMoneyIn,
      totalMoneyOut: accountHistoryState.totalMoneyOut,
    };
    const ledgerRows = accountHistoryState.entries;
    return (
      <div className="space-y-3.5 pb-6 select-none">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setHistoryAccountId(null)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Accounts</span>
          </button>
          <StatusBadge status={historyAccount.status} size="sm" />
        </div>

        <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{historyAccount.name}</h2>
            <p className="text-[11px] text-slate-500 font-mono">
              {historyAccount.provider} ({historyAccount.type}) · {historyAccount.accountNumber} ·{' '}
              {resolveBranchLabel(historyAccount.branchName || historyAccount.branchId)}
            </p>
            <div className="mt-1 flex items-center gap-2 flex-wrap text-[10px]">
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                {historyAccount.capabilities?.includes('BUSINESS_PAYMENT') &&
                historyAccount.capabilities?.includes('MONEY_SERVICE')
                  ? 'Shared Canonical Account (Payments + Money Services)'
                  : 'Money Service Account'}
              </span>
              {historyAccount.createdAt && (
                <span className="text-slate-400">
                  Opened: {new Date(historyAccount.createdAt).toLocaleDateString()}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
              <span className="text-[10px] text-slate-500 block">Opening Balance</span>
              <span className="font-semibold text-slate-900">
                Rs {recon.openingBalance.toLocaleString()}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
              <span className="text-[10px] text-emerald-700 block">Current Balance</span>
              <span className="font-semibold text-emerald-900">
                Rs {historyAccount.currentBalance.toLocaleString()}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
              <span className="text-[10px] text-slate-500 block">Total Money In</span>
              <span className="font-semibold text-emerald-700">
                + Rs {recon.totalMoneyIn.toLocaleString()}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
              <span className="text-[10px] text-slate-500 block">Total Money Out</span>
              <span className="font-semibold text-rose-700">
                - Rs {recon.totalMoneyOut.toLocaleString()}
              </span>
            </div>
          </div>
          <p className="text-[10px] text-slate-400">
            Balance changes strictly through posted transactions. Direct balance editing is disabled.
          </p>
          {accountHistoryState.hasMissingOpeningLedgerEntry && (
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-start gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Note: This account has an opening balance without a matching OPENING_BALANCE ledger entry.
              </span>
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-2xs">
          <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700 flex justify-between">
            <span>Transaction History ({ledgerRows.length})</span>
            <span className="text-[10px] font-normal text-slate-500">Opening + In - Out = Closing</span>
          </div>
          {accountHistoryState.loading ? (
            <div className="p-8 text-center text-xs text-slate-500">Loading ledger from PostgreSQL...</div>
          ) : accountHistoryState.error ? (
            <div className="p-6 text-center text-xs text-rose-700">{accountHistoryState.error}</div>
          ) : ledgerRows.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No transactions recorded on this account yet.
            </div>
          ) : (
            ledgerRows.map((entry) => (
              <div key={entry.id} className="p-3 flex items-start justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-semibold text-slate-900">
                      {(entry.sourceType || entry.type).replace(/_/g, ' ')}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">{entry.reference}</span>
                  </div>
                  <p className="text-[10.5px] text-slate-500 mt-0.5 truncate">
                    {entry.notes || entry.type}
                  </p>
                  <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                    {new Date(entry.timestamp).toLocaleString()} · {entry.userName} · {entry.branchId}
                  </p>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  {entry.moneyIn > 0 && (
                    <span className="text-emerald-700 font-semibold block">
                      + Rs {entry.moneyIn.toLocaleString()}
                    </span>
                  )}
                  {entry.moneyOut > 0 && (
                    <span className="text-rose-700 font-semibold block">
                      - Rs {entry.moneyOut.toLocaleString()}
                    </span>
                  )}
                  <span className="text-[10px] text-slate-500 font-mono">
                    Bal: Rs {entry.balanceAfter.toLocaleString()}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3.5 pb-6 select-none">
      {/* 1. CLEAN MOBILE HEADER & SCOPE */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 leading-tight">Money Services</h2>
          <p className="text-xs text-slate-500">
            Accounts, customer transfers & fee income (Principal ≠ Income)
          </p>
        </div>

        {isSuperAdmin && branches.length > 0 && (
          <select
            value={branchScope}
            onChange={(e) => setCurrentBranch(e.target.value)}
            className="text-xs font-semibold px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-800 shadow-2xs cursor-pointer"
          >
            <option value="ALL">All Branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* 2. TWO PRIMARY TABS: Accounts | Transactions */}
      <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl border border-slate-200/80 text-xs">
        <button
          type="button"
          onClick={() => setActiveTab('accounts')}
          className={cn(
            'py-2 rounded-lg font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5',
            activeTab === 'accounts'
              ? 'bg-white text-slate-900 shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          )}
        >
          <Wallet className="h-3.5 w-3.5" />
          <span>Accounts ({allAccounts.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('transactions')}
          className={cn(
            'py-2 rounded-lg font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5',
            activeTab === 'transactions'
              ? 'bg-white text-slate-900 shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          )}
        >
          <ArrowRightLeft className="h-3.5 w-3.5" />
          <span>Transactions ({transactions.length})</span>
        </button>
      </div>

      {/* ================================================== */}
      {/* TAB 1: MONEY SERVICE ACCOUNTS */}
      {/* ================================================== */}
      {activeTab === 'accounts' && (
        <div className="space-y-3">
          <div className="p-3 rounded-xl bg-white border border-slate-200 shadow-2xs flex items-center justify-between gap-2">
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                Money Service Accounts Balance
              </span>
              <CurrencyText
                amount={totalAccountBalance}
                size="lg"
                className="font-semibold text-slate-900"
              />
              <span className="text-[10px] text-slate-500 block mt-0.5">
                Physical Cash Custody (Separate Ledger):{' '}
                <strong className="text-emerald-700 font-mono">
                  Rs {totalPhysicalCashBalance.toLocaleString()}
                </strong>
              </span>
            </div>

            {canManageAccounts && (
              <button
                type="button"
                onClick={() => setAddAccountOpen((v) => !v)}
                className="h-9 px-3 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 shadow-2xs"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Account</span>
              </button>
            )}
          </div>

          {addAccountOpen && canManageAccounts && (
            <form
              onSubmit={handleCreateAccount}
              className="p-4 rounded-xl bg-white border border-orange-200 shadow-xs space-y-3 text-xs"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="font-semibold text-slate-900">New Money Service Account</span>
                <button
                  type="button"
                  onClick={() => setAddAccountOpen(false)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                    Provider / Type *
                  </label>
                  <select
                    value={newAccType}
                    onChange={(e) => {
                      const val = e.target.value as Exclude<
                        PaymentAccountType,
                        'PHYSICAL_CASH' | 'LOAD_WALLET'
                      >;
                      setNewAccType(val);
                      const found = MONEY_SERVICE_ACCOUNT_TYPES.find((t) => t.value === val);
                      if (found) setNewAccProvider(found.defaultProvider);
                    }}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-slate-50 font-semibold text-xs"
                  >
                    {MONEY_SERVICE_ACCOUNT_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                    Branch *
                  </label>
                  {isSuperAdmin ? (
                    <select
                      value={newAccBranchId}
                      onChange={(e) => setNewAccBranchId(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-slate-50 font-semibold text-xs"
                      required
                    >
                      <option value="">Select Branch</option>
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="h-9 px-2.5 rounded-lg border border-slate-200 bg-slate-100 flex items-center font-semibold text-slate-700 truncate">
                      {branches.find((b) => b.id === session?.assignedBranch)?.name ||
                        session?.assignedBranch}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                    Account Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Easypaisa - Main"
                    value={newAccName}
                    onChange={(e) => setNewAccName(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                    Account Number / ID *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="03001234567"
                    value={newAccNumber}
                    onChange={(e) => setNewAccNumber(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                    Opening Balance
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newAccOpeningBal}
                    onChange={(e) => setNewAccOpeningBal(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 font-semibold tabular-nums text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                    Opening Date
                  </label>
                  <input
                    type="date"
                    value={newAccOpeningDate}
                    onChange={(e) => setNewAccOpeningDate(e.target.value)}
                    className="w-full h-9 px-2 rounded-lg border border-slate-200 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                    Status
                  </label>
                  <select
                    value={newAccStatus}
                    onChange={(e) => setNewAccStatus(e.target.value as 'ACTIVE' | 'INACTIVE')}
                    className="w-full h-9 px-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="INACTIVE">INACTIVE</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  placeholder="Optional account notes..."
                  value={newAccNotes}
                  onChange={(e) => setNewAccNotes(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs"
                />
              </div>

              <button
                type="submit"
                className="w-full h-10 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs cursor-pointer"
              >
                Create Money Service Account
              </button>
            </form>
          )}

          {allAccounts.length === 0 ? (
            <div className="p-8 rounded-xl bg-white border border-slate-200 text-center text-xs text-slate-500 space-y-1">
              <Wallet className="h-7 w-7 text-slate-300 mx-auto" />
              <p className="font-semibold text-slate-700">No Money Service Accounts Yet</p>
              <p className="text-[11px] text-slate-400">
                Add an Easypaisa, JazzCash, or Bank account to start posting Money Service transfers.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {allAccounts.map((acc) => (
                <div
                  key={acc.id}
                  onClick={() => setHistoryAccountId(acc.id)}
                  className="p-3.5 rounded-xl bg-white border border-slate-200 hover:border-slate-300 shadow-2xs space-y-2.5 text-xs cursor-pointer transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-slate-900">{acc.name}</span>
                        <StatusBadge status={acc.status} size="sm" />
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {acc.provider} ({acc.type}) · <span className="font-mono">{acc.accountNumber}</span>
                      </p>
                      <p className="text-[10.5px] text-slate-400 inline-flex items-center gap-1 mt-0.5">
                        <Building2 className="h-3 w-3" />
                        <span>{resolveBranchLabel(acc.branchName || acc.branchId)}</span>
                        {acc.capabilities?.includes('BUSINESS_PAYMENT') &&
                          acc.capabilities?.includes('MONEY_SERVICE') && (
                            <span className="ml-1 px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 text-[9.5px] font-medium">
                              Payments + Money Service
                            </span>
                          )}
                      </p>
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <span className="text-[10px] text-slate-400 block">Current Balance</span>
                      <CurrencyText
                        amount={acc.currentBalance}
                        size="md"
                        className="font-semibold text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                    <span className="text-slate-500 tabular-nums">
                      Opening: Rs {acc.openingBalance.toLocaleString()}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setHistoryAccountId(acc.id);
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-orange-600 hover:text-orange-700 cursor-pointer"
                    >
                      <History className="h-3.5 w-3.5" />
                      <span>View History</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================================================== */}
      {/* TAB 2: MONEY SERVICE TRANSACTIONS */}
      {/* ================================================== */}
      {activeTab === 'transactions' && (
        <div className="space-y-3">
          {/* Single Primary Transaction Action */}
          <button
            type="button"
            onClick={() => openMoneyWorkflow('SEND_MONEY')}
            className="w-full h-11 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer shadow-2xs"
          >
            <Plus className="h-4 w-4" />
            <span>New Money Service Transaction</span>
          </button>

          {/* Compact Daily Volume & Fee Income Strip */}
          <div className="grid grid-cols-2 gap-2">
            <div className="p-3 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-[10px] font-semibold text-slate-400 uppercase block">
                Principal Volume (Non-Income)
              </span>
              <CurrencyText
                amount={metrics.totalServiceAmount}
                size="md"
                className="font-semibold text-slate-900"
              />
            </div>
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 shadow-2xs">
              <span className="text-[10px] font-semibold text-emerald-700 uppercase block">
                Service Charge Income
              </span>
              <CurrencyText
                amount={metrics.totalFeeIncome}
                size="md"
                className="font-semibold text-emerald-800"
              />
            </div>
          </div>

          {/* Progressive Disclosure for Pending Reversals / Scanner Drafts */}
          {(pendingReversals.length > 0 || pendingDrafts.length > 0) && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setShowAttentionItems((v) => !v)}
                className="w-full p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center justify-between cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <ShieldAlert className="h-4 w-4 text-amber-600" />
                  <span>
                    Pending Reviews: {pendingReversals.length} Reversal(s) · {pendingDrafts.length}{' '}
                    Scan Draft(s)
                  </span>
                </span>
                <span className="text-[11px] underline">{showAttentionItems ? 'Hide' : 'Review'}</span>
              </button>

              {showAttentionItems && (
                <div className="space-y-2">
                  {pendingReversals.map((req) => (
                    <div
                      key={req.id}
                      className="p-3 rounded-xl bg-white border border-amber-200 text-xs flex items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-semibold text-slate-900 block font-mono">
                          {req.transactionNo} · Rs {req.serviceAmount.toLocaleString()}
                        </span>
                        <span className="text-[10.5px] text-slate-500">
                          {req.reasonCode} · Requested by {req.userName}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={(req as any).requestedById === session?.user.id}
                        title={
                          (req as any).requestedById === session?.user.id
                            ? 'Requester cannot review their own reversal request'
                            : 'Review reversal request'
                        }
                        onClick={() => {
                          setActiveReversalRequest(req);
                          setReviewDecision('APPROVED');
                          setReviewNotes('');
                          setReviewError(null);
                          setReviewModalOpen(true);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-orange-500 text-white font-semibold text-[11px] cursor-pointer disabled:bg-slate-300 disabled:cursor-not-allowed"
                      >
                        {(req as any).requestedById === session?.user.id ? 'Awaiting Peer' : 'Review'}
                      </button>
                    </div>
                  ))}

                  {pendingDrafts.map((draft) => (
                    <div
                      key={draft.id}
                      className="p-3 rounded-xl bg-white border border-slate-200 text-xs flex items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-semibold text-slate-900 block">
                          {draft.provider || 'Receipt Draft'} · Rs{' '}
                          {(draft.serviceAmount || 0).toLocaleString()}
                        </span>
                        <span className="text-[10.5px] text-slate-500 font-mono">
                          Ref: {draft.officialReference || 'Pending review'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openMoneyWorkflow(draft.transactionType, draft.id)}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          onClick={() => setDiscardDraftId(draft.id)}
                          className="px-2 py-1 rounded-lg border border-slate-200 text-slate-500 text-[11px] cursor-pointer"
                        >
                          Discard
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Search & Compact Filters */}
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search reference #, mobile, account, user..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 bg-white text-xs"
              />
            </div>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'ALL' | MoneyServiceTransactionType)}
              className="h-10 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
            >
              <option value="ALL">All Types</option>
              <option value="SEND_MONEY">Send Money</option>
              <option value="CASH_OUT">Cash Out</option>
              <option value="SERVICE_TRANSFER">Service Transfer</option>
              <option value="OTHER_SERVICE">Other Service</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'POSTED' | 'REVERSED')}
              className="h-10 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
            >
              <option value="ALL">All Status</option>
              <option value="POSTED">Posted</option>
              <option value="REVERSED">Reversed</option>
            </select>
          </div>

          {/* Transaction List */}
          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-2xs">
            {filteredTransactions.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No Money Service transactions match the filter.
              </div>
            ) : (
              filteredTransactions.map((txn) => (
                <div
                  key={txn.id}
                  onClick={() => handleOpenDetail(txn)}
                  className="p-3.5 flex items-center justify-between gap-2 hover:bg-slate-50 cursor-pointer text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-semibold text-slate-900 font-mono">
                        {txn.transactionNo}
                      </span>
                      <StatusBadge status={txn.status} size="sm" />
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5 truncate">
                      {txn.transactionType.replace('_', ' ')} · {txn.providerName} · Ref:{' '}
                      <span className="font-mono">{txn.officialReference}</span>
                    </p>
                    <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                      {txn.userName} · {resolveBranchLabel(txn.branchName || txn.branchId)} · {new Date(txn.postedAt || txn.createdAt).toLocaleString()}
                    </p>
                  </div>

                  <div className="text-right shrink-0 flex items-center gap-1.5">
                    <div className="tabular-nums">
                      <CurrencyText
                        amount={txn.serviceAmount}
                        size="sm"
                        className="font-semibold text-slate-900 block"
                      />
                      <span className="text-[10px] text-emerald-700 font-semibold block">
                        Fee: Rs {txn.feeAmount.toLocaleString()}
                      </span>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-300" />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* REVERSAL REVIEW MODAL */}
      {reviewModalOpen && activeReversalRequest && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-[430px] flex flex-col bg-white rounded-t-2xl sm:rounded-xl shadow-md overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Authorize Reversal</h3>
                <p className="text-[11px] text-slate-500">{activeReversalRequest.transactionNo}</p>
              </div>
              <button
                type="button"
                onClick={() => setReviewModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleExecuteReversalReview} className="p-4 space-y-3.5 text-xs">
              {reviewError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
                  {reviewError}
                </div>
              )}

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div className="flex justify-between text-slate-500">
                  <span>Principal Amount:</span>
                  <span className="font-semibold text-slate-900">
                    Rs {activeReversalRequest.serviceAmount.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>Fee Charged:</span>
                  <span className="font-semibold text-emerald-700">
                    Rs {activeReversalRequest.feeAmount.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>Reason Code:</span>
                  <span className="font-semibold text-amber-800">{activeReversalRequest.reasonCode}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setReviewDecision('APPROVED')}
                  className={cn(
                    'p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer',
                    reviewDecision === 'APPROVED'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white border-slate-200 text-slate-700'
                  )}
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Approve & Reverse</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReviewDecision('REJECTED')}
                  className={cn(
                    'p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer',
                    reviewDecision === 'REJECTED'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white border-slate-200 text-slate-700'
                  )}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reject Request</span>
                </button>
              </div>

              <textarea
                rows={2}
                placeholder="Manager review notes..."
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                className="w-full p-2.5 rounded-lg border border-slate-300 bg-white text-xs"
              />

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviewModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-semibold text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isProcessingReview}
                  className="px-5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs disabled:opacity-50 cursor-pointer"
                >
                  {isProcessingReview ? 'Executing...' : 'Submit Decision'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <AlertDialog
        open={Boolean(discardDraftId)}
        onOpenChange={(open) => !open && setDiscardDraftId(null)}
        title="Discard Scanned Draft?"
        description="This pending AI receipt draft will be discarded without posting."
        variant="destructive"
        confirmText="Discard Draft"
        onConfirm={() => {
          if (discardDraftId) {
            moneyServiceDraftService.discardDraft(discardDraftId);
          }
          setDiscardDraftId(null);
        }}
      />
    </div>
  );
};
