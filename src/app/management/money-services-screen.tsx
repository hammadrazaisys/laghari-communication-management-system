import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { CurrencyText } from '../../components/ui/currency-text';
import { StatusBadge } from '../../components/ui/status-badge';
import { moneyServiceMockService } from '../../services/moneyService/moneyServiceMockService';
import { moneyServiceReversalRequestMockService } from '../../services/moneyService/moneyServiceReversalRequestMockService';
import {
  MoneyServiceTransaction,
  MoneyServiceReversalRequest,
  MoneyServiceTransactionType,
  MoneyServiceDraft,
  ReceiptExtractionResult,
} from '../../types/moneyService';
import { receiptExtractionService } from '../../services/scanner/receiptExtractionService';
import { moneyServiceDraftService } from '../../services/moneyService/moneyServiceDraftService';
import {
  Send,
  ArrowDownLeft,
  ArrowRightLeft,
  Search,
  Filter,
  Building2,
  Calendar,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Clock,
  RotateCcw,
  Plus,
  ChevronRight,
  TrendingUp,
  Percent,
  Check,
  X,
  User,
  ShieldCheck,
  ScanLine,
  Sparkles,
  FileText,
  Eye,
  Trash2,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { AlertDialog } from '../../components/ui/alert-dialog';

export const ManagementMoneyScreen: React.FC = () => {
  const { session } = useAuth();
  const { branches, currentBranch, currentBranchId, canSwitchBranch } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const [discardDraftId, setDiscardDraftId] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'transactions' | 'reversals' | 'ai-imports'>('transactions');
  const [selectedBranchId, setSelectedBranchId] = useState<string | 'ALL'>(() =>
    isSuperAdmin ? currentBranchId : session?.assignedBranch || ''
  );

  const [transactions, setTransactions] = useState<MoneyServiceTransaction[]>(() =>
    moneyServiceMockService.getTransactions(selectedBranchId)
  );
  const [reversalRequests, setReversalRequests] = useState<MoneyServiceReversalRequest[]>(() =>
    moneyServiceReversalRequestMockService.getRequests(selectedBranchId)
  );
  const [drafts, setDrafts] = useState<MoneyServiceDraft[]>(() =>
    moneyServiceDraftService.getDrafts()
  );
  const [recentScans, setRecentScans] = useState<ReceiptExtractionResult[]>(() =>
    receiptExtractionService.getRecentScans()
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | MoneyServiceTransactionType>('ALL');
  const [providerFilter, setProviderFilter] = useState<'ALL' | string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'POSTED' | 'REVERSED'>('ALL');

  const openMoneyWorkflow = (type: MoneyServiceTransactionType, draftId?: string) => {
    if (typeof window !== 'undefined') {
      const qs = new URLSearchParams({ type });
      if (draftId) qs.set('draftId', draftId);
      window.location.hash = `#/management/money-services/new?${qs.toString()}`;
    }
  };

  const openScanAuditPage = (scanId?: string) => {
    if (typeof window !== 'undefined') {
      window.location.hash = scanId
        ? `#/management/scanner/audit?scanId=${encodeURIComponent(scanId)}`
        : '#/management/scanner/audit';
    }
  };

  // Reversal Review Modal State
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [activeReversalRequest, setActiveReversalRequest] = useState<MoneyServiceReversalRequest | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'APPROVED' | 'REJECTED'>('APPROVED');
  const [reviewNotes, setReviewNotes] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [isProcessingReview, setIsProcessingReview] = useState(false);

  useEffect(() => {
    const unsubMoney = moneyServiceMockService.subscribe(() => {
      setTransactions(moneyServiceMockService.getTransactions(selectedBranchId));
    });
    const unsubRev = moneyServiceReversalRequestMockService.subscribe(() => {
      setReversalRequests(moneyServiceReversalRequestMockService.getRequests(selectedBranchId));
    });
    const unsubDrafts = moneyServiceDraftService.subscribe(() => {
      setDrafts(moneyServiceDraftService.getDrafts());
    });
    const unsubScans = receiptExtractionService.subscribe(() => {
      setRecentScans(receiptExtractionService.getRecentScans());
    });

    return () => {
      unsubMoney();
      unsubRev();
      unsubDrafts();
      unsubScans();
    };
  }, [selectedBranchId]);

  // Sync selected branch if global branch selector changes
  useEffect(() => {
    if (isSuperAdmin) {
      setSelectedBranchId(currentBranchId);
    }
  }, [currentBranchId, isSuperAdmin]);

  const metrics = useMemo(() => {
    return moneyServiceMockService.getTodayMetrics(selectedBranchId);
  }, [transactions, selectedBranchId]);

  const pendingReversals = useMemo(() => {
    return reversalRequests.filter((r) => r.status === 'PENDING');
  }, [reversalRequests]);

  const filteredTransactions = useMemo(() => {
    return transactions.filter((t) => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        t.transactionNo.toLowerCase().includes(q) ||
        t.officialReference.toLowerCase().includes(q) ||
        t.customerMobile.includes(q) ||
        t.providerName.toLowerCase().includes(q) ||
        t.userName.toLowerCase().includes(q);

      const matchesType = typeFilter === 'ALL' || t.transactionType === typeFilter;
      const matchesProvider = providerFilter === 'ALL' || t.providerName.toLowerCase() === providerFilter.toLowerCase();
      const matchesStatus = statusFilter === 'ALL' || t.status === statusFilter;

      return matchesSearch && matchesType && matchesProvider && matchesStatus;
    });
  }, [transactions, searchQuery, typeFilter, providerFilter, statusFilter]);

  const handleOpenDetail = (txn: MoneyServiceTransaction) => {
    if (typeof window !== 'undefined') {
      window.location.hash = `#/management/money-services/${encodeURIComponent(txn.id)}`;
    }
  };

  const handleOpenReviewModal = (req: MoneyServiceReversalRequest) => {
    setActiveReversalRequest(req);
    setReviewDecision('APPROVED');
    setReviewNotes('');
    setReviewError(null);
    setReviewModalOpen(true);
  };

  const handleExecuteReversalReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeReversalRequest) return;

    setIsProcessingReview(true);
    setReviewError(null);

    const reviewerName = session?.user.fullName || 'Branch Admin';
    const result = moneyServiceMockService.reviewAndExecuteReversal(
      activeReversalRequest.id,
      reviewDecision,
      reviewerName,
      reviewNotes
    );

    setIsProcessingReview(false);

    if (!result.success) {
      setReviewError(result.error || 'Failed to execute reversal.');
      return;
    }

    setReviewModalOpen(false);
  };

  return (
    <div className="space-y-4 pb-2">
      {/* 1. Header & Branch Pill */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 leading-tight">Money Services</h2>
          <p className="text-xs text-slate-500">Live transaction monitoring, fee revenues & reversals</p>
        </div>

        <button
          type="button"
          onClick={() => openMoneyWorkflow('SEND_MONEY')}
          className="h-9 px-3 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-semibold text-xs shadow-2xs cursor-pointer flex items-center gap-1.5 shrink-0 transition-all"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New Entry</span>
        </button>
      </div>

      {/* 2. Today's Summary KPI Carousel / Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className="p-3 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-semibold uppercase tracking-wider">Service Volume</span>
            <TrendingUp className="h-3.5 w-3.5 text-orange-600" />
          </div>
          <CurrencyText amount={metrics.totalServiceAmount} size="md" className="font-semibold text-slate-900 block" />
          <span className="text-[10px] text-slate-400 font-medium">{metrics.transactionCount} transactions today</span>
        </div>

        <div className="p-3 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-semibold uppercase tracking-wider">Fee Income</span>
            <Percent className="h-3.5 w-3.5 text-emerald-600" />
          </div>
          <CurrencyText amount={metrics.totalFeeIncome} size="md" className="font-semibold text-emerald-700 block" />
          <span className="text-[10px] text-emerald-600 font-medium">Net classified profit</span>
        </div>

        <div className="p-3 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-semibold uppercase tracking-wider">Send Money</span>
            <Send className="h-3.5 w-3.5 text-orange-600" />
          </div>
          <CurrencyText amount={metrics.sendMoneyTotal} size="md" className="font-semibold text-slate-900 block" />
          <span className="text-[10px] text-slate-400 font-medium">{metrics.sendCount} transfers</span>
        </div>

        <div className="p-3 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-semibold uppercase tracking-wider">Cash Out</span>
            <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-600" />
          </div>
          <CurrencyText amount={metrics.cashOutTotal} size="md" className="font-semibold text-slate-900 block" />
          <span className="text-[10px] text-slate-400 font-medium">{metrics.cashOutCount} payouts</span>
        </div>
      </div>

      {/* 3. Segmented Navigation Tabs */}
      <div className="flex gap-1.5 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('transactions')}
          className={cn(
            'flex-1 py-2 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer',
            activeTab === 'transactions'
              ? 'bg-slate-900 text-white shadow-2xs'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          )}
        >
          <span>Transactions</span>
          <span className="px-1.5 py-0.2 rounded-full bg-slate-700 text-white text-[10px]">
            {filteredTransactions.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('reversals')}
          className={cn(
            'flex-1 py-2 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer',
            activeTab === 'reversals'
              ? 'bg-slate-900 text-white shadow-2xs'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          )}
        >
          <span>Reversals</span>
          {pendingReversals.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-white text-[10px] font-semibold">
              {pendingReversals.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('ai-imports')}
          className={cn(
            'flex-1 py-2 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer',
            activeTab === 'ai-imports'
              ? 'bg-slate-900 text-white shadow-2xs'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          )}
        >
          <ScanLine className="h-3.5 w-3.5 text-orange-500" />
          <span>AI Imports</span>
          {drafts.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-orange-500 text-white text-[10px] font-semibold">
              {drafts.length}
            </span>
          )}
        </button>
      </div>

      {/* VIEW A: TRANSACTIONS TAB */}
      {activeTab === 'transactions' && (
        <div className="space-y-3">
          {/* Search bar */}
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
              <Search className="h-4 w-4" />
            </div>
            <input
              type="text"
              placeholder="Search reference, mobile, staff, or ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
            />
          </div>

          {/* Filter Chips */}
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {[
              { id: 'ALL', label: 'All Types' },
              { id: 'SEND_MONEY', label: 'Send Money' },
              { id: 'CASH_OUT', label: 'Cash Out' },
              { id: 'OTHER_SERVICE', label: 'Other' },
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setTypeFilter(chip.id as any)}
                className={cn(
                  'px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer select-none',
                  typeFilter === chip.id
                    ? 'bg-orange-500 text-white shadow-2xs'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                )}
              >
                {chip.label}
              </button>
            ))}
          </div>

          {/* Transactions List */}
          {filteredTransactions.length === 0 ? (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center text-xs text-slate-400">
              No transactions match the selected criteria.
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs divide-y divide-slate-100 overflow-hidden">
              {filteredTransactions.map((txn) => (
                <div
                  key={txn.id}
                  onClick={() => handleOpenDetail(txn)}
                  className="p-3.5 flex items-center justify-between hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer select-none"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={cn(
                        'p-2 rounded-xl border shadow-2xs shrink-0',
                        txn.transactionType === 'SEND_MONEY'
                          ? 'bg-orange-50 border-orange-100 text-orange-600'
                          : txn.transactionType === 'CASH_OUT'
                          ? 'bg-emerald-50 border-emerald-100 text-emerald-600'
                          : 'bg-slate-100 border-slate-200 text-slate-700'
                      )}
                    >
                      {txn.transactionType === 'SEND_MONEY' ? (
                        <Send className="h-4 w-4" />
                      ) : txn.transactionType === 'CASH_OUT' ? (
                        <ArrowDownLeft className="h-4 w-4" />
                      ) : (
                        <ArrowRightLeft className="h-4 w-4" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {txn.transactionNo}
                        </span>
                        <StatusBadge status={txn.status} size="sm" />
                        {txn.scanId && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9px] font-semibold bg-orange-100 text-orange-800 border border-orange-200">
                            <ScanLine className="h-2.5 w-2.5 text-orange-600" />
                            AI Scanned
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {txn.providerName} · REF: <span className="font-mono">{txn.officialReference}</span>
                      </p>
                      <p className="text-[10px] text-slate-400 truncate">
                        {txn.branchName} · {txn.userName} ({txn.postedAt})
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0 flex items-center gap-2">
                    <div>
                      <span className="text-xs font-semibold text-slate-900 block">
                        Rs {txn.serviceAmount.toLocaleString()}
                      </span>
                      <span className="text-[10px] font-semibold text-emerald-600 block">
                        +Fee Rs {txn.feeAmount.toLocaleString()}
                      </span>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-300" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* VIEW B: REVERSAL REQUESTS TAB */}
      {activeTab === 'reversals' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-0.5">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Pending Reversal Authorizations
            </h3>
            <span className="text-[10px] text-slate-400 font-medium">Supervisor Control</span>
          </div>

          {reversalRequests.length === 0 ? (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center text-xs text-slate-400">
              No reversal requests on record.
            </div>
          ) : (
            <div className="space-y-2.5">
              {reversalRequests.map((req) => {
                const isPending = req.status === 'PENDING';
                return (
                  <div
                    key={req.id}
                    className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-semibold text-slate-900">
                            {req.transactionNo}
                          </span>
                          <StatusBadge status={req.status} size="sm" />
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {req.provider} · {req.transactionType.replace('_', ' ')} · Rs {req.serviceAmount.toLocaleString()}
                        </p>
                      </div>
                      <span className="text-[10px] text-slate-400 font-medium shrink-0">
                        {req.requestedAt}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs space-y-1">
                      <div className="flex items-center gap-1.5 text-amber-800 font-semibold text-[11px]">
                        <RotateCcw className="h-3.5 w-3.5 text-amber-600" />
                        <span>Reason: {req.reasonCode.replace('_', ' ')}</span>
                      </div>
                      <p className="text-[11px] text-slate-700 leading-snug">{req.reasonDescription}</p>
                      <p className="text-[10px] text-slate-400 pt-1 border-t border-slate-200">
                        Requested by: <strong>{req.userName}</strong> ({req.branchName})
                      </p>
                    </div>

                    {isPending ? (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleOpenReviewModal(req)}
                          className="flex-1 h-10 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs shadow-2xs transition-all cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <ShieldCheck className="h-4 w-4" />
                          <span>Review & Authorize</span>
                        </button>
                      </div>
                    ) : (
                      <div className="text-[10px] text-slate-500 flex items-center justify-between pt-1 border-t border-slate-100">
                        <span>Reviewed by: <strong>{req.reviewedBy}</strong></span>
                        <span>{req.reviewedAt}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW C: AI IMPORTS & SCANNED DRAFTS TAB */}
      {activeTab === 'ai-imports' && (
        <div className="space-y-4">
          {/* Quick Metrics */}
          <div className="grid grid-cols-3 gap-2">
            <div className="p-3 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-1">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                Total Scans
              </span>
              <span className="text-base font-semibold text-slate-900 block">
                {recentScans.length}
              </span>
              <span className="text-[10px] text-slate-400 font-medium">Ingested Vouchers</span>
            </div>

            <div className="p-3 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-1">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                Pending Drafts
              </span>
              <span className="text-base font-semibold text-orange-600 block">
                {drafts.length}
              </span>
              <span className="text-[10px] text-slate-400 font-medium">Awaiting Posting</span>
            </div>

            <div className="p-3 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-1">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                Avg Confidence
              </span>
              <span className="text-base font-semibold text-emerald-600 block">
                {recentScans.length > 0
                  ? `${(
                      recentScans.reduce(
                        (s, r) =>
                          s + ((r.providerConfidence + r.amountConfidence + r.referenceConfidence) / 3),
                        0
                      ) / recentScans.length
                    ).toFixed(1)}%`
                  : '0%'}
              </span>
              <span className="text-[10px] text-slate-400 font-medium">Optical Fidelity</span>
            </div>
          </div>

          {/* Real Scanner Launch Card */}
          <div className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <h4 className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                <ScanLine className="h-3.5 w-3.5 text-orange-500 shrink-0" />
                <span>Capture or Upload Transfer Receipt</span>
              </h4>
              <p className="text-[11px] text-slate-500 leading-snug">
                Scan a live receipt or upload an image via the Receipt Scanner to queue a draft for review.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.location.hash = '#/management/scanner';
                }
              }}
              className="px-3 h-9 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold shrink-0 cursor-pointer"
            >
              Open Scanner
            </button>
          </div>

          {/* Pending Drafts Queue */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Pending Scanned Drafts Queue ({drafts.length})
              </h3>
            </div>

            {drafts.length === 0 ? (
              <div className="p-6 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center text-xs text-slate-400">
                No pending drafts waiting for review. All scanned receipts have been posted or discarded.
              </div>
            ) : (
              <div className="space-y-2">
                {drafts.map((d) => (
                  <div
                    key={d.id}
                    className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-slate-900">{d.id}</span>
                          <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-orange-100 text-orange-800">
                            {d.source}
                          </span>
                          {d.extractedConfidence && (
                            <span className="text-[10px] text-slate-400 font-semibold">
                              ({d.extractedConfidence}% conf)
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {d.provider} · {d.transactionType} · REF: <span className="font-mono">{d.officialReference || 'None'}</span>
                        </p>
                      </div>

                      <div className="text-right">
                        <span className="text-xs font-semibold text-slate-900 block">
                          Rs {(d.serviceAmount || 0).toLocaleString()}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {d.createdAt.split('T')[0]}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                      {d.scanResult && (
                        <button
                          type="button"
                          onClick={() => openScanAuditPage(d.scanResult!.scanId)}
                          className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5 text-slate-500" />
                          <span>Inspect OCR</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openMoneyWorkflow(d.transactionType, d.id)}
                        className="flex-1 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs shadow-2xs flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>Post Transaction</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setDiscardDraftId(d.id)}
                        className="p-1.5 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        title="Discard"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Ingested Scans Table */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Ingested Optical Scans ({recentScans.length})
              </h3>
            </div>

            {recentScans.length === 0 ? (
              <div className="p-6 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center text-xs text-slate-400">
                No recent scans in session.
              </div>
            ) : (
              <div className="rounded-xl bg-white border border-slate-200/90 shadow-2xs divide-y divide-slate-100 overflow-hidden">
                {recentScans.map((scan) => (
                  <div
                    key={scan.scanId}
                    onClick={() => openScanAuditPage(scan.scanId)}
                    className="p-3.5 flex items-center justify-between hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-9 w-9 rounded-xl bg-orange-50 text-orange-600 border border-orange-200 flex items-center justify-center font-semibold text-xs shrink-0">
                        <ScanLine className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {scan.detectedProvider}
                          </span>
                          <span
                            className={cn(
                              'px-1.5 py-0.2 rounded text-[9px] font-semibold',
                              scan.referenceConfidence >= 85
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            )}
                          >
                            {scan.referenceConfidence}% conf
                          </span>
                          {scan.duplicateCandidate && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-red-100 text-red-800">
                              Duplicate
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5 font-mono">
                          {scan.officialReference}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0 flex items-center gap-2">
                      <div>
                        <span className="text-xs font-semibold text-slate-900 block">
                          Rs {scan.amount.toLocaleString()}
                        </span>
                        <span className="text-[10px] text-slate-400 block font-mono">
                          {scan.transactionTime}
                        </span>
                      </div>
                      <ChevronRight className="h-4 w-4 text-slate-300" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* REVERSAL REVIEW MODAL */}
      {reviewModalOpen && activeReversalRequest && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-[430px] flex flex-col bg-white rounded-t-2xl sm:rounded-xl shadow-md overflow-hidden animate-in slide-in-from-bottom duration-200">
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
                  <span>Service Amount:</span>
                  <span className="font-semibold text-slate-900">Rs {activeReversalRequest.serviceAmount.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>Fee Charged:</span>
                  <span className="font-semibold text-emerald-700">Rs {activeReversalRequest.feeAmount.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>Reason Code:</span>
                  <span className="font-semibold text-amber-800">{activeReversalRequest.reasonCode}</span>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Supervisor Decision
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setReviewDecision('APPROVED')}
                    className={cn(
                      'p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer',
                      reviewDecision === 'APPROVED'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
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
                      'p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer',
                      reviewDecision === 'REJECTED'
                        ? 'bg-rose-600 text-white border-rose-600 shadow-2xs'
                        : 'bg-white border-slate-200 text-slate-700'
                    )}
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Reject Request</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Manager Review Notes
                </label>
                <textarea
                  rows={2}
                  placeholder="Reason for decision, custody handover instructions..."
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  className="w-full p-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-500"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviewModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-semibold text-xs hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isProcessingReview}
                  className="px-5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs shadow-2xs disabled:opacity-50"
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
