import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { CurrencyText } from '../../components/ui/currency-text';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { shiftApiService, CashHandoverRecord } from '../../services/shift/shiftApiService';
import { salesApiService } from '../../services/sales/salesApiService';
import { accountApiService } from '../../services/account/accountApiService';
import {
  ReceiptText,
  Clock,
  Info,
  Banknote,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  X,
  ArrowRight,
  CheckCircle2,
  XCircle,
  RotateCcw,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface SalesSettlementScreenProps {
  onStartSubmitHandover?: () => void;
}

interface ActiveShiftInfo {
  id: string;
  shiftNo: string;
  branchId: string;
  counterName: string;
  openingCash: number;
  openedAt: string;
  status: string;
}

interface SourceCashAccount {
  id: string;
  name: string;
  accountNumber: string;
  currentBalance: number;
  custodyTier?: string | null;
}

const STATUS_META: Record<
  CashHandoverRecord['status'],
  { label: string; badgeClass: string; iconBg: string }
> = {
  PENDING: {
    label: 'Pending',
    badgeClass: 'bg-amber-100 text-amber-900 border border-amber-200',
    iconBg: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  ACCEPTED: {
    label: 'Accepted',
    badgeClass: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
    iconBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  REJECTED: {
    label: 'Rejected',
    badgeClass: 'bg-rose-100 text-rose-800 border border-rose-200',
    iconBg: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  REVERSED: {
    label: 'Reversed',
    badgeClass: 'bg-slate-200 text-slate-800 border border-slate-300',
    iconBg: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-PK', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const SalesSettlementScreen: React.FC<SalesSettlementScreenProps> = ({
  onStartSubmitHandover,
}) => {
  const { session } = useAuth();
  const { currentBranch } = useBranch();

  const userId = session?.user.id || '';
  const branchId = session?.assignedBranch || currentBranch?.id || '';
  const branchName = currentBranch?.name || 'Assigned Branch';
  const scope = branchId && branchId !== 'ALL' ? branchId : undefined;

  const [activeShift, setActiveShift] = useState<ActiveShiftInfo | null>(null);
  const [expectedShiftCash, setExpectedShiftCash] = useState<number | null>(null);
  const [sourceAccounts, setSourceAccounts] = useState<SourceCashAccount[]>([]);
  const [handovers, setHandovers] = useState<CashHandoverRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [detailHandover, setDetailHandover] = useState<CashHandoverRecord | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [shiftRes, accRes, hoRes] = await Promise.all([
        salesApiService.getActiveShift(scope),
        accountApiService.listAccounts(scope),
        shiftApiService.listHandovers({ branchId: scope }),
      ]);

      const sh = shiftRes?.shift;
      if (sh && sh.status === 'ACTIVE') {
        const openCash = Number(sh.openingCash || 0);
        setActiveShift({
          id: sh.id,
          shiftNo: sh.shiftNo || sh.id,
          branchId: sh.branchId,
          counterName: sh.counterName || 'Counter',
          openingCash: openCash,
          openedAt: sh.openedAt,
          status: sh.status,
        });
        try {
          const sum = await shiftApiService.getShiftSummary(sh.id);
          setExpectedShiftCash(Number(sum?.expectedCash ?? openCash));
        } catch {
          setExpectedShiftCash(null);
        }
      } else {
        setActiveShift(null);
        setExpectedShiftCash(null);
      }

      const assignedCash = (accRes?.accounts || [])
        .filter(
          (a: any) =>
            a.status === 'ACTIVE' &&
            a.type === 'PHYSICAL_CASH' &&
            Array.isArray(a.assignedUserIds) &&
            a.assignedUserIds.includes(userId)
        )
        .map((a: any) => ({
          id: a.id,
          name: a.name,
          accountNumber: a.accountNumber || '',
          currentBalance: Number(a.currentBalance ?? 0),
          custodyTier: a.custodyTier ?? null,
        }));
      setSourceAccounts(assignedCash);
      setHandovers(Array.isArray(hoRes?.handovers) ? hoRes.handovers : []);
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load settlement and handover data from server.');
    } finally {
      setIsLoading(false);
    }
  }, [scope, userId]);

  useEffect(() => {
    if (!userId) return;
    loadData();
  }, [loadData, userId]);

  const sourceAccountIds = useMemo(
    () => new Set(sourceAccounts.map((a) => a.id)),
    [sourceAccounts]
  );

  const ledgerTransferableCash = useMemo(
    () => sourceAccounts.reduce((sum, a) => sum + a.currentBalance, 0),
    [sourceAccounts]
  );

  const pendingHandovers = useMemo(
    () => handovers.filter((h) => h.status === 'PENDING'),
    [handovers]
  );

  const pendingAmount = useMemo(
    () =>
      pendingHandovers
        .filter((h) => sourceAccountIds.size === 0 || sourceAccountIds.has(h.fromAccountId))
        .reduce((sum, h) => sum + Number(h.amount || 0), 0),
    [pendingHandovers, sourceAccountIds]
  );

  const availableAfterPending = Math.max(0, ledgerTransferableCash - pendingAmount);

  const lastAccepted = useMemo(
    () => handovers.find((h) => h.status === 'ACCEPTED'),
    [handovers]
  );

  const handleOpenSubmit = () => {
    if (onStartSubmitHandover) {
      onStartSubmitHandover();
    } else if (typeof window !== 'undefined') {
      window.location.hash = '#/sales/settlement/new';
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-slate-900 leading-tight">Account Settlement</h2>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-orange-100 text-orange-900 border border-orange-200">
              Cash Handover
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Transfer ledger-backed till cash to branch management ({branchName})
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          disabled={isLoading}
          className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
          aria-label="Refresh handovers"
        >
          <RefreshCw className={cn('h-3.5 w-3.5', isLoading && 'animate-spin')} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Error State */}
      {loadError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2.5">
          <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="flex-1 space-y-1">
            <p className="font-semibold">Failed to load handover data</p>
            <p className="text-[11px] text-rose-800">{loadError}</p>
            <button
              type="button"
              onClick={loadData}
              className="text-[11px] font-semibold underline cursor-pointer"
            >
              Try again
            </button>
          </div>
        </div>
      )}

      {/* 2. Active Shift Banner */}
      {!isLoading && activeShift ? (
        <div className="p-3 rounded-xl bg-white border border-slate-200 shadow-2xs flex items-center justify-between text-xs gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 shrink-0" />
            <div className="min-w-0">
              <span className="font-semibold text-slate-900 block truncate">
                {activeShift.shiftNo} · Active
              </span>
              <p className="text-[10.5px] text-slate-500 truncate">
                {activeShift.counterName} · Started {formatDateTime(activeShift.openedAt)}
              </p>
            </div>
          </div>
          <div className="text-right shrink-0">
            <span className="text-[10px] text-slate-400 block">Shift Opening Cash</span>
            <CurrencyText amount={activeShift.openingCash} size="sm" className="font-semibold text-slate-700" />
            <span className="text-[9.5px] text-slate-400 block">Reference only</span>
          </div>
        </div>
      ) : !isLoading && !loadError ? (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
          <span>No active shift found. Start a shift to submit a till cash handover.</span>
        </div>
      ) : null}

      {/* 3. Main Custody & Transferable Balance Card */}
      <div className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <span className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
            Till Custody Overview
          </span>
          <span
            className={cn(
              'text-[11px] font-semibold px-2 py-0.5 rounded-md',
              pendingHandovers.length > 0
                ? 'bg-amber-100 text-amber-900'
                : 'bg-emerald-100 text-emerald-800'
            )}
          >
            {pendingHandovers.length > 0
              ? `${pendingHandovers.length} Pending Acceptance`
              : 'No Pending Handovers'}
          </span>
        </div>

        {isLoading ? (
          <div className="py-6 text-center text-xs text-slate-400">Loading live custody balances...</div>
        ) : (
          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between items-center">
              <span className="text-slate-500">Shift Opening Cash (Reference only):</span>
              <CurrencyText
                amount={activeShift ? activeShift.openingCash : 0}
                size="sm"
                className="font-semibold text-slate-600"
              />
            </div>

            <div className="flex justify-between items-center">
              <span className="text-slate-500">Expected Shift Cash:</span>
              {expectedShiftCash !== null ? (
                <CurrencyText amount={expectedShiftCash} size="sm" className="font-semibold text-slate-800" />
              ) : (
                <span className="text-[11px] text-slate-400 font-medium">—</span>
              )}
            </div>

            <div className="h-px bg-slate-100" />

            <div className="flex justify-between items-center">
              <span className="text-slate-600 font-medium">Ledger-Backed Transferable Cash:</span>
              <CurrencyText
                amount={ledgerTransferableCash}
                size="md"
                className="font-semibold text-slate-900"
              />
            </div>

            <div className="flex justify-between items-center">
              <span className="text-slate-500">Pending Handover Reservations:</span>
              <CurrencyText
                amount={pendingAmount}
                size="sm"
                className={cn('font-semibold', pendingAmount > 0 ? 'text-amber-700' : 'text-slate-500')}
              />
            </div>

            <div className="p-2.5 rounded-xl bg-orange-50/70 border border-orange-200/80 flex justify-between items-center">
              <span className="text-orange-950 font-semibold">Available After Pending:</span>
              <CurrencyText
                amount={availableAfterPending}
                size="md"
                className="font-semibold text-orange-700"
              />
            </div>

            {lastAccepted && (
              <div className="flex justify-between items-center text-[11px] text-slate-500">
                <span>Last Accepted Handover:</span>
                <span className="font-medium text-slate-700">
                  {lastAccepted.handoverNo} · {formatDateTime(lastAccepted.acceptedAt)}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Primary Action */}
        <button
          type="button"
          onClick={handleOpenSubmit}
          disabled={isLoading || !activeShift}
          className="w-full h-12 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer mt-1"
        >
          <ReceiptText className="h-4 w-4" />
          <span>Submit Till Handover</span>
        </button>

        {/* Dual-Custody Info */}
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start gap-2.5 text-[11px] text-slate-700 leading-relaxed">
          <Info className="h-4 w-4 text-orange-600 shrink-0 mt-0.5" />
          <span>
            Only ledger-backed cash in your assigned cash till is transferable. Shift opening cash
            metadata is never included. Balances update only after the receiving Admin or Super Admin
            independently accepts the handover.
          </span>
        </div>
      </div>

      {/* 4. Handover History */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider px-0.5">
          Handover History ({handovers.length})
        </h3>

        {isLoading ? (
          <div className="p-6 rounded-xl bg-white border border-slate-200/90 text-center text-xs text-slate-400">
            Loading handover history...
          </div>
        ) : handovers.length === 0 ? (
          <div className="p-6 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center flex flex-col items-center justify-center text-xs text-slate-500">
            <Banknote className="h-6 w-6 text-slate-300 mb-1.5" />
            <p className="font-semibold text-slate-700">No cash handovers submitted yet</p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Submitted till-to-management handovers will appear here with live status.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {handovers.map((h) => {
              const meta = STATUS_META[h.status] || STATUS_META.PENDING;
              const decisionTime =
                h.status === 'ACCEPTED'
                  ? h.acceptedAt
                  : h.status === 'REJECTED'
                    ? h.rejectedAt
                    : h.status === 'REVERSED'
                      ? h.reversedAt
                      : null;
              const decisionLabel =
                h.status === 'ACCEPTED'
                  ? `Accepted by ${h.acceptedByName || 'Supervisor'}`
                  : h.status === 'REJECTED'
                    ? `Rejected by ${h.rejectedByName || 'Supervisor'}`
                    : h.status === 'REVERSED'
                      ? `Reversed by ${h.reversedByName || 'Admin'}`
                      : 'Awaiting receiver acceptance';
              const reason =
                h.status === 'REJECTED'
                  ? h.rejectionReason
                  : h.status === 'REVERSED'
                    ? h.reversalReason
                    : null;

              return (
                <div
                  key={h.id}
                  className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className={cn(
                          'h-8 w-8 rounded-xl border flex items-center justify-center shrink-0 mt-0.5',
                          meta.iconBg
                        )}
                      >
                        {h.status === 'ACCEPTED' ? (
                          <CheckCircle2 className="h-4 w-4" />
                        ) : h.status === 'REJECTED' ? (
                          <XCircle className="h-4 w-4" />
                        ) : h.status === 'REVERSED' ? (
                          <RotateCcw className="h-4 w-4" />
                        ) : (
                          <Clock className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono font-semibold text-xs text-slate-900">
                            {h.handoverNo}
                          </span>
                          <span
                            className={cn(
                              'text-[10px] font-semibold px-1.5 py-0.5 rounded-md',
                              meta.badgeClass
                            )}
                          >
                            {meta.label}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-700 mt-0.5 flex items-center gap-1 flex-wrap">
                          <span className="font-medium">{h.fromUserName || 'You'}</span>
                          <ArrowRight className="h-3 w-3 text-slate-400 shrink-0" />
                          <span className="font-medium">{h.toUserName || 'Management'}</span>
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <CurrencyText
                        amount={Number(h.amount || 0)}
                        size="sm"
                        className="font-semibold text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-500 bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate">
                        {h.fromAccountName || 'Source Till'} → {h.toAccountName || 'Receiving Safe'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-400">
                      <span>Submitted: {formatDateTime(h.createdAt)}</span>
                      {decisionTime && <span>{formatDateTime(decisionTime)}</span>}
                    </div>
                    <p className="text-[10.5px] text-slate-600">{decisionLabel}</p>
                    {reason && (
                      <p className="text-[10.5px] text-rose-700 font-medium">Reason: {reason}</p>
                    )}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setDetailHandover(h)}
                      className="text-[11px] font-semibold text-orange-600 hover:text-orange-700 cursor-pointer"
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

      {/* Voucher Detail Modal */}
      {detailHandover && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-xl bg-white shadow-lg p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <ReceiptText className="h-5 w-5 text-orange-500" />
                <h3 className="text-sm font-semibold text-slate-900">Handover Voucher</h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailHandover(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Handover No:</span>
                <span className="font-mono font-semibold text-slate-900">
                  {detailHandover.handoverNo}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Status:</span>
                <span
                  className={cn(
                    'text-[10px] font-semibold px-2 py-0.5 rounded-md',
                    (STATUS_META[detailHandover.status] || STATUS_META.PENDING).badgeClass
                  )}
                >
                  {(STATUS_META[detailHandover.status] || STATUS_META.PENDING).label}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Amount:</span>
                <CurrencyText
                  amount={Number(detailHandover.amount || 0)}
                  size="sm"
                  className="font-semibold text-slate-900"
                />
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Sender:</span>
                <span className="font-semibold text-slate-800">
                  {detailHandover.fromUserName || '—'}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Receiving Supervisor:</span>
                <span className="font-semibold text-slate-800">
                  {detailHandover.toUserName || '—'}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">From Account:</span>
                <span className="font-medium text-slate-800 text-right">
                  {detailHandover.fromAccountName || '—'}
                  {detailHandover.fromAccountNumber ? ` (${detailHandover.fromAccountNumber})` : ''}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">To Account:</span>
                <span className="font-medium text-slate-800 text-right">
                  {detailHandover.toAccountName || '—'}
                  {detailHandover.toAccountNumber ? ` (${detailHandover.toAccountNumber})` : ''}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Submitted At:</span>
                <span className="text-slate-800">{formatDateTime(detailHandover.createdAt)}</span>
              </div>
              {detailHandover.acceptedAt && (
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Accepted:</span>
                  <span className="text-slate-800 text-right">
                    {detailHandover.acceptedByName || '—'} · {formatDateTime(detailHandover.acceptedAt)}
                  </span>
                </div>
              )}
              {detailHandover.rejectedAt && (
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Rejected:</span>
                  <span className="text-rose-700 text-right">
                    {detailHandover.rejectedByName || '—'} · {formatDateTime(detailHandover.rejectedAt)}
                  </span>
                </div>
              )}
              {detailHandover.rejectionReason && (
                <div className="py-1 border-b border-slate-100">
                  <span className="text-slate-500 block">Rejection Reason:</span>
                  <span className="text-rose-700 font-medium">{detailHandover.rejectionReason}</span>
                </div>
              )}
              {detailHandover.reversedAt && (
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Reversed:</span>
                  <span className="text-slate-800 text-right">
                    {detailHandover.reversedByName || '—'} · {formatDateTime(detailHandover.reversedAt)}
                  </span>
                </div>
              )}
              {detailHandover.reversalReason && (
                <div className="py-1 border-b border-slate-100">
                  <span className="text-slate-500 block">Reversal Reason:</span>
                  <span className="text-slate-700 font-medium">{detailHandover.reversalReason}</span>
                </div>
              )}
              {detailHandover.notes && (
                <div className="py-1">
                  <span className="text-slate-500 block">Notes:</span>
                  <span className="text-slate-700 italic">{detailHandover.notes}</span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setDetailHandover(null)}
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
