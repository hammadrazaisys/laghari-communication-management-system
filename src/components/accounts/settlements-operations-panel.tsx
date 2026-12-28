/**
 * Shared Settlements Operations Panel (Reused in Accounts & Finance -> Settlements and Shifts -> Settlements)
 * Laghari Communication Management System
 *
 * Strictly PostgreSQL-backed:
 *  1. Cash Handovers (active-shift custody transfers): accepting atomically debits sender & credits receiver.
 *  2. Account Settlements (closed-shift reconciliation sign-off): metadata only, ZERO ledger entries posted.
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  shiftApiService,
  CashHandoverRecord,
  ShiftClosingSnapshotRecord,
} from '../../services/shift/shiftApiService';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { CurrencyText } from '../ui/currency-text';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Dialog } from '../ui/dialog';
import { useToast } from '../ui/toast';
import {
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  ArrowRight,
  RefreshCw,
  Clock,
  XCircle,
  RotateCcw,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface SettlementsOperationsPanelProps {
  onDataChanged?: () => void;
}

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

export const SettlementsOperationsPanel: React.FC<SettlementsOperationsPanelProps> = ({
  onDataChanged,
}) => {
  const { session } = useAuth();
  const { currentBranchId } = useBranch();
  const toast = useToast();

  const currentUserId = session?.user.id || '';
  const currentUserRole = session?.user.role || 'SALES';
  const scope = currentBranchId && currentBranchId !== 'ALL' ? currentBranchId : undefined;

  const [handovers, setHandovers] = useState<CashHandoverRecord[]>([]);
  const [closingSnapshots, setClosingSnapshots] = useState<ShiftClosingSnapshotRecord[]>([]);
  const [settlements, setSettlements] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  // Handover Accept / Reject / Reverse dialogs
  const [acceptTarget, setAcceptTarget] = useState<CashHandoverRecord | null>(null);
  const [rejectTarget, setRejectTarget] = useState<CashHandoverRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [reverseTarget, setReverseTarget] = useState<CashHandoverRecord | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  // Closed-shift AccountSettlement dialogs
  const [stlApproveTarget, setStlApproveTarget] = useState<any | null>(null);
  const [stlAcceptedInput, setStlAcceptedInput] = useState('');
  const [stlRejectTarget, setStlRejectTarget] = useState<any | null>(null);
  const [stlRejectReason, setStlRejectReason] = useState('');

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [hoRes, snapRes, stlRes] = await Promise.all([
        shiftApiService.listHandovers({ branchId: scope }),
        shiftApiService.listClosingSnapshots({ branchId: scope }),
        shiftApiService.listSettlements({ branchId: scope }),
      ]);
      setHandovers(Array.isArray(hoRes?.handovers) ? hoRes.handovers : []);
      setClosingSnapshots(Array.isArray(snapRes?.snapshots) ? snapRes.snapshots : []);
      setSettlements(Array.isArray(stlRes?.settlements) ? stlRes.settlements : []);
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load handovers and settlements from server.');
    } finally {
      setIsLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const pendingHandovers = useMemo(
    () => handovers.filter((h) => h.status === 'PENDING'),
    [handovers]
  );
  const pendingSettlements = useMemo(
    () => settlements.filter((s) => s.status === 'PENDING'),
    [settlements]
  );

  const handleConfirmAcceptHandover = async () => {
    if (!acceptTarget || actionBusy) return;
    setActionError(null);
    setActionBusy(true);
    try {
      await shiftApiService.decideHandover(acceptTarget.id, {
        branchId: acceptTarget.branchId,
        action: 'ACCEPT',
      });
      toast.success(
        `Accepted ${acceptTarget.handoverNo}: Rs ${Number(acceptTarget.amount).toLocaleString()} moved into ${acceptTarget.toAccountName || 'receiving safe'}.`
      );
      setAcceptTarget(null);
      await loadData();
      onDataChanged?.();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to accept cash handover.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmRejectHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget || actionBusy) return;
    const reason = rejectReason.trim();
    if (reason.length < 3) {
      setActionError('Rejection reason must be at least 3 characters.');
      return;
    }
    setActionError(null);
    setActionBusy(true);
    try {
      await shiftApiService.decideHandover(rejectTarget.id, {
        branchId: rejectTarget.branchId,
        action: 'REJECT',
        rejectionReason: reason,
      });
      toast.info(`Rejected handover ${rejectTarget.handoverNo}. No cash was transferred.`);
      setRejectTarget(null);
      setRejectReason('');
      await loadData();
      onDataChanged?.();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to reject cash handover.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmReverseHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTarget || actionBusy) return;
    const reason = reverseReason.trim();
    if (reason.length < 3) {
      setActionError('Reversal reason must be at least 3 characters.');
      return;
    }
    setActionError(null);
    setActionBusy(true);
    try {
      await shiftApiService.reverseHandover(reverseTarget.id, {
        branchId: reverseTarget.branchId,
        reason,
      });
      toast.success(`Reversed handover ${reverseTarget.handoverNo} with paired reversal entries.`);
      setReverseTarget(null);
      setReverseReason('');
      await loadData();
      onDataChanged?.();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to reverse cash handover.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmApproveSettlement = async () => {
    if (!stlApproveTarget || actionBusy) return;
    const amt = parseFloat(stlAcceptedInput);
    const maxAmt = Number(stlApproveTarget.submittedAmount || 0);
    if (Number.isNaN(amt) || amt < 0 || amt > maxAmt) {
      setActionError(`Accepted amount must be between Rs 0 and Rs ${maxAmt.toLocaleString()}.`);
      return;
    }
    setActionError(null);
    setActionBusy(true);
    try {
      await shiftApiService.decideSettlement(stlApproveTarget.id, {
        branchId: stlApproveTarget.branchId,
        action: 'APPROVE',
        acceptedAmount: amt,
      });
      toast.success(`Approved closed-shift settlement ${stlApproveTarget.settlementNo}.`);
      setStlApproveTarget(null);
      await loadData();
      onDataChanged?.();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to approve settlement.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmRejectSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stlRejectTarget || actionBusy) return;
    const reason = stlRejectReason.trim();
    if (reason.length < 3) {
      setActionError('Rejection reason must be at least 3 characters.');
      return;
    }
    setActionError(null);
    setActionBusy(true);
    try {
      await shiftApiService.decideSettlement(stlRejectTarget.id, {
        branchId: stlRejectTarget.branchId,
        action: 'REJECT',
        rejectionReason: reason,
      });
      toast.info(`Rejected settlement ${stlRejectTarget.settlementNo}.`);
      setStlRejectTarget(null);
      setStlRejectReason('');
      await loadData();
      onDataChanged?.();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to reject settlement.');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="h-4 w-4 text-orange-500 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-xs font-semibold text-slate-900">
              Cash Handovers &amp; Shift Settlements
            </h2>
            <p className="text-[10.5px] text-slate-500 truncate">
              Live PostgreSQL dual-custody transfers · Revenue 0 · Expense 0
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Badge variant={pendingHandovers.length > 0 ? 'warning' : 'outline'} className="text-[10px]">
            {pendingHandovers.length} Pending Handover{pendingHandovers.length === 1 ? '' : 's'}
          </Badge>
          <button
            type="button"
            onClick={loadData}
            disabled={isLoading}
            className="h-7 px-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
            aria-label="Refresh handovers and settlements"
          >
            <RefreshCw className={cn('h-3 w-3', isLoading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {loadError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
          <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">Failed to load handovers and settlements</p>
            <p>{loadError}</p>
            <button type="button" onClick={loadData} className="underline font-semibold cursor-pointer">
              Try again
            </button>
          </div>
        </div>
      )}

      {/* SECTION 1: CASH HANDOVERS (Active-Shift Custody Transfers) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
            Cash Handovers ({handovers.length})
          </h3>
          <span className="text-[10px] text-slate-400">Debits till &amp; credits safe on accept</span>
        </div>

        {isLoading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-xs text-slate-400">
            Loading cash handovers from PostgreSQL...
          </div>
        ) : handovers.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-xs text-slate-400">
            No cash handovers found in selected branch scope.
          </div>
        ) : (
          <div className="space-y-2">
            {handovers.map((h) => {
              const isPending = h.status === 'PENDING';
              const isSelf = h.fromUserId === currentUserId;
              const isDesignatedReceiver = !h.toUserId || h.toUserId === currentUserId;
              const canAccept =
                isPending &&
                currentUserRole !== 'SALES' &&
                !isSelf &&
                isDesignatedReceiver;
              const canReject =
                isPending &&
                currentUserRole !== 'SALES' &&
                !isSelf &&
                (isDesignatedReceiver || currentUserRole === 'SUPER_ADMIN');
              const canReverse =
                h.status === 'ACCEPTED' &&
                (currentUserRole === 'ADMIN' || currentUserRole === 'SUPER_ADMIN');

              const statusBadgeVariant =
                h.status === 'PENDING'
                  ? 'warning'
                  : h.status === 'ACCEPTED'
                    ? 'success'
                    : h.status === 'REJECTED'
                      ? 'error'
                      : 'outline';

              return (
                <div
                  key={h.id}
                  className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-mono font-semibold text-slate-900">
                          {h.handoverNo}
                        </span>
                        <Badge variant={statusBadgeVariant} className="text-[9.5px]">
                          {h.status}
                        </Badge>
                        {h.shiftNo && (
                          <span className="text-[10px] font-mono text-slate-400">{h.shiftNo}</span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-700 mt-1 flex items-center gap-1 flex-wrap">
                        <span className="font-semibold text-slate-900">
                          {h.fromUserName || 'Sales User'}
                        </span>
                        <ArrowRight className="h-3 w-3 text-slate-400 shrink-0" />
                        <span className="font-semibold text-slate-900">
                          {h.toUserName || 'Management'}
                        </span>
                      </p>
                      <p className="text-[10.5px] text-slate-500 mt-0.5">
                        {h.fromAccountName || 'Source Till'}
                        {h.fromAccountNumber ? ` (${h.fromAccountNumber})` : ''} →{' '}
                        {h.toAccountName || 'Receiving Safe'}
                        {h.toAccountNumber ? ` (${h.toAccountNumber})` : ''}
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        {h.branchName || h.branchId} · Submitted {formatDateTime(h.createdAt)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <CurrencyText
                        amount={Number(h.amount || 0)}
                        size="sm"
                        className="font-semibold text-slate-900 block"
                      />
                      <span className="text-[10px] text-slate-500">
                        {isPending ? 'Pending' : 'Amount'}
                      </span>
                    </div>
                  </div>

                  {h.notes && (
                    <p className="text-[10.5px] text-slate-600 italic bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-100">
                      Note: {h.notes}
                    </p>
                  )}

                  {h.status === 'ACCEPTED' && (
                    <div className="text-[10.5px] text-emerald-700 flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Accepted by {h.acceptedByName || 'Receiver'} · {formatDateTime(h.acceptedAt)}
                      </span>
                    </div>
                  )}

                  {h.status === 'REJECTED' && (
                    <div className="text-[10.5px] text-rose-700 space-y-0.5">
                      <div className="flex items-center gap-1">
                        <XCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          Rejected by {h.rejectedByName || 'Receiver'} · {formatDateTime(h.rejectedAt)}
                        </span>
                      </div>
                      {h.rejectionReason && (
                        <p className="pl-4 font-medium">Reason: {h.rejectionReason}</p>
                      )}
                    </div>
                  )}

                  {h.status === 'REVERSED' && (
                    <div className="text-[10.5px] text-slate-600 space-y-0.5">
                      <div className="flex items-center gap-1">
                        <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          Reversed by {h.reversedByName || 'Admin'} · {formatDateTime(h.reversedAt)}
                        </span>
                      </div>
                      {h.reversalReason && (
                        <p className="pl-4 font-medium">Reason: {h.reversalReason}</p>
                      )}
                    </div>
                  )}

                  {isPending && (
                    <div className="flex items-center gap-2 pt-0.5 flex-wrap">
                      {canAccept && (
                        <Button
                          size="sm"
                          className="flex-1 h-8 text-xs font-semibold"
                          onClick={() => {
                            setActionError(null);
                            setAcceptTarget(h);
                          }}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                          Accept Handover
                        </Button>
                      )}
                      {canReject && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                          onClick={() => {
                            setActionError(null);
                            setRejectReason('');
                            setRejectTarget(h);
                          }}
                        >
                          Reject
                        </Button>
                      )}
                      {isSelf && (
                        <span className="text-[10.5px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2 py-1 font-medium flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          Self-approval blocked (awaiting {h.toUserName || 'receiver'})
                        </span>
                      )}
                      {!isSelf && !isDesignatedReceiver && (
                        <span className="text-[10.5px] text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-2 py-1 font-medium">
                          Designated receiver: {h.toUserName || 'Assigned Supervisor'}
                        </span>
                      )}
                    </div>
                  )}

                  {canReverse && (
                    <div className="flex justify-end pt-0.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px] text-slate-600 border-slate-200"
                        onClick={() => {
                          setActionError(null);
                          setReverseReason('');
                          setReverseTarget(h);
                        }}
                      >
                        <RotateCcw className="h-3 w-3 mr-1" />
                        Reverse
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SECTION 2: CLOSED-SHIFT RECONCILIATION (ShiftClosingSnapshot + optional AccountSettlement sign-off) */}
      <div className="space-y-2 pt-2 border-t border-slate-200/80">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
            Closed-Shift Reconciliation ({closingSnapshots.length})
          </h3>
          <span className="text-[10px] text-slate-400">Reconciliation only · No ledger posting</span>
        </div>

        {isLoading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-4 text-center text-[11px] text-slate-400">
            Loading closed-shift reconciliation snapshots...
          </div>
        ) : closingSnapshots.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-4 text-center text-[11px] text-slate-400">
            No closed-shift reconciliation records in selected branch scope.
          </div>
        ) : (
          <div className="space-y-2">
            {closingSnapshots.map((sn) => {
              const stl = sn.settlement || settlements.find((s) => s.shiftId === sn.shiftId) || null;
              const isStlPending = stl?.status === 'PENDING';
              const isSelf = sn.userId === currentUserId;
              const varianceNum = Number(sn.variance || 0);

              return (
                <div
                  key={sn.id}
                  className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-mono font-semibold text-slate-900">
                          {sn.shiftNo || sn.shiftId}
                        </span>
                        <Badge variant="outline" className="text-[9.5px] border-slate-300 text-slate-700">
                          CLOSED
                        </Badge>
                        {stl && (
                          <Badge
                            variant={
                              isStlPending
                                ? 'warning'
                                : stl.status === 'REJECTED'
                                  ? 'error'
                                  : 'success'
                            }
                            className="text-[9.5px]"
                          >
                            Sign-Off: {stl.status}
                          </Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-700 mt-1">
                        Operator: <strong className="text-slate-900">{sn.userName || sn.userId}</strong>
                        {sn.counterName ? ` · Counter ${sn.counterName}` : ''}
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        {sn.branchName || sn.branchId} · Closed {formatDateTime(sn.closedAt)}
                        {sn.closedByName && sn.closedById !== sn.userId
                          ? ` · By ${sn.closedByName}`
                          : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <CurrencyText
                        amount={Number(sn.actualCash || 0)}
                        size="sm"
                        className="font-semibold text-slate-900 block"
                      />
                      <span className="text-[10px] text-slate-500">Actual Counted</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 text-[10.5px] bg-slate-50 rounded-lg px-2.5 py-2 border border-slate-100 tabular-nums text-center">
                    <div>
                      <span className="text-slate-400 block text-[9.5px]">Expected Cash</span>
                      <strong className="font-mono text-slate-800">
                        Rs {Number(sn.expectedCash || 0).toLocaleString()}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[9.5px]">Actual Counted</span>
                      <strong className="font-mono text-slate-900">
                        Rs {Number(sn.actualCash || 0).toLocaleString()}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[9.5px]">Variance</span>
                      <strong
                        className={cn(
                          'font-mono',
                          varianceNum === 0 ? 'text-emerald-700' : 'text-rose-700'
                        )}
                      >
                        {varianceNum > 0 ? '+' : ''}Rs {varianceNum.toLocaleString()}
                      </strong>
                    </div>
                  </div>

                  <p className="text-[10px] text-slate-500 tabular-nums leading-relaxed">
                    Open Rs {Number(sn.openingCash || 0).toLocaleString()}
                    {' · '}POS Cash +Rs {Number(sn.posCashIn || 0).toLocaleString()}
                    {Number(sn.customerCashIn || 0) > 0
                      ? ` · Cust Cash +Rs ${Number(sn.customerCashIn).toLocaleString()}`
                      : ''}
                    {Number(sn.moneyServiceIn || 0) > 0
                      ? ` · MS In +Rs ${Number(sn.moneyServiceIn).toLocaleString()}`
                      : ''}
                    {Number(sn.easyLoadIn || 0) > 0
                      ? ` · Load +Rs ${Number(sn.easyLoadIn).toLocaleString()}`
                      : ''}
                    {Number(sn.managementCashIn || 0) > 0
                      ? ` · Mgmt In +Rs ${Number(sn.managementCashIn).toLocaleString()}`
                      : ''}
                    {Number(sn.supplierRefundsIn || 0) > 0
                      ? ` · Sup Ref +Rs ${Number(sn.supplierRefundsIn).toLocaleString()}`
                      : ''}
                    {Number(sn.cashRefundsOut || 0) > 0
                      ? ` · Refunds -Rs ${Number(sn.cashRefundsOut).toLocaleString()}`
                      : ''}
                    {Number(sn.moneyServiceOut || 0) > 0
                      ? ` · MS Out -Rs ${Number(sn.moneyServiceOut).toLocaleString()}`
                      : ''}
                    {' · '}Expenses -Rs {Number(sn.cashExpensesOut || 0).toLocaleString()}
                    {' · '}Handovers Out -Rs {Number(sn.handoversOut || 0).toLocaleString()}
                    {Number(sn.cashTransfersOut || 0) > 0
                      ? ` · Trf Out -Rs ${Number(sn.cashTransfersOut).toLocaleString()}`
                      : ''}
                    {Number(sn.cashPurchasesOut || 0) > 0
                      ? ` · Cash Pur -Rs ${Number(sn.cashPurchasesOut).toLocaleString()}`
                      : ''}
                    {Number(sn.supplierPaymentsOut || 0) > 0
                      ? ` · Sup Pay -Rs ${Number(sn.supplierPaymentsOut).toLocaleString()}`
                      : ''}
                  </p>

                  {sn.varianceReason ? (
                    <p className="text-[10.5px] text-slate-600 italic bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-100">
                      Remarks / Reason: {sn.varianceReason}
                    </p>
                  ) : (
                    <p className="text-[10px] text-slate-400 italic">No closing remarks recorded.</p>
                  )}

                  {isStlPending && currentUserRole !== 'SALES' && !isSelf && (
                    <div className="flex items-center gap-2 pt-0.5">
                      <Button
                        size="sm"
                        className="flex-1 h-8 text-xs font-semibold"
                        onClick={() => {
                          setActionError(null);
                          setStlAcceptedInput(String(stl.submittedAmount || 0));
                          setStlApproveTarget(stl);
                        }}
                      >
                        Approve Sign-Off
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                        onClick={() => {
                          setActionError(null);
                          setStlRejectReason('');
                          setStlRejectTarget(stl);
                        }}
                      >
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {pendingSettlements.length > 0 && (
          <p className="text-[10px] text-slate-400 px-0.5">
            {pendingSettlements.length} closed-shift reconciliation sign-off(s) pending review.
          </p>
        )}
      </div>

      {/* DIALOG: ACCEPT HANDOVER */}
      <Dialog
        open={Boolean(acceptTarget)}
        onOpenChange={(open) => {
          if (!open && !actionBusy) setAcceptTarget(null);
        }}
        title="Accept Cash Handover"
      >
        {acceptTarget && (
          <div className="space-y-3 text-xs">
            {actionError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-1.5">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{actionError}</span>
              </div>
            )}

            <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Handover No</span>
                <span className="font-mono font-semibold text-slate-900">
                  {acceptTarget.handoverNo}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Sender</span>
                <span className="font-semibold text-slate-900">
                  {acceptTarget.fromUserName || 'Sales User'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">From Account</span>
                <span className="font-medium text-rose-700">
                  {acceptTarget.fromAccountName} (-Rs {Number(acceptTarget.amount).toLocaleString()})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">To Account</span>
                <span className="font-medium text-emerald-700">
                  {acceptTarget.toAccountName} (+Rs {Number(acceptTarget.amount).toLocaleString()})
                </span>
              </div>
              <div className="flex justify-between pt-1 border-t border-slate-200">
                <span className="text-slate-600 font-semibold">Amount</span>
                <CurrencyText amount={Number(acceptTarget.amount || 0)} size="sm" />
              </div>
            </div>

            <p className="text-[11px] text-slate-600">
              Accepting atomically debits the source till, credits your receiving cash account, and
              creates paired immutable ledger entries. This action is audited.
            </p>

            <div className="flex gap-2 pt-1">
              <Button
                variant="outline"
                className="flex-1"
                disabled={actionBusy}
                onClick={() => setAcceptTarget(null)}
              >
                Cancel
              </Button>
              <Button
                className="flex-1"
                disabled={actionBusy}
                onClick={handleConfirmAcceptHandover}
              >
                {actionBusy ? 'Accepting...' : 'Confirm Accept'}
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* DIALOG: REJECT HANDOVER */}
      <Dialog
        open={Boolean(rejectTarget)}
        onOpenChange={(open) => {
          if (!open && !actionBusy) setRejectTarget(null);
        }}
        title="Reject Cash Handover"
      >
        <form onSubmit={handleConfirmRejectHandover} className="space-y-3 text-xs">
          {actionError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-1.5">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{actionError}</span>
            </div>
          )}
          <p className="text-[11px] text-slate-600">
            Rejecting releases the pending reservation on{' '}
            <strong>{rejectTarget?.fromAccountName}</strong>. No ledger entry is posted.
          </p>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Rejection Reason (required)
            </label>
            <Input
              required
              minLength={3}
              placeholder="e.g. Physical cash count did not match"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
            />
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              disabled={actionBusy}
              onClick={() => setRejectTarget(null)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="destructive" className="flex-1" disabled={actionBusy}>
              {actionBusy ? 'Rejecting...' : 'Confirm Reject'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* DIALOG: REVERSE ACCEPTED HANDOVER */}
      <Dialog
        open={Boolean(reverseTarget)}
        onOpenChange={(open) => {
          if (!open && !actionBusy) setReverseTarget(null);
        }}
        title="Reverse Accepted Handover"
      >
        <form onSubmit={handleConfirmReverseHandover} className="space-y-3 text-xs">
          {actionError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-1.5">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{actionError}</span>
            </div>
          )}
          <p className="text-[11px] text-slate-600">
            Reversing posts paired opposite ledger entries for{' '}
            <strong>Rs {Number(reverseTarget?.amount || 0).toLocaleString()}</strong> while
            preserving original records.
          </p>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Reversal Reason (required)
            </label>
            <Input
              required
              minLength={3}
              placeholder="e.g. Entered against wrong account"
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
            />
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              disabled={actionBusy}
              onClick={() => setReverseTarget(null)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="destructive" className="flex-1" disabled={actionBusy}>
              {actionBusy ? 'Reversing...' : 'Confirm Reverse'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* DIALOG: APPROVE CLOSED-SHIFT SETTLEMENT */}
      <Dialog
        open={Boolean(stlApproveTarget)}
        onOpenChange={(open) => {
          if (!open && !actionBusy) setStlApproveTarget(null);
        }}
        title="Approve Closed-Shift Reconciliation"
      >
        {stlApproveTarget && (
          <div className="space-y-3 text-xs">
            {actionError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700">
                {actionError}
              </div>
            )}
            <p className="text-[11px] text-slate-600">
              Sign-off only: does not post cash ledger entries or change account balances.
            </p>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Verified Amount (Rs)
              </label>
              <Input
                type="number"
                value={stlAcceptedInput}
                onChange={(e) => setStlAcceptedInput(e.target.value)}
              />
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1"
                disabled={actionBusy}
                onClick={() => setStlApproveTarget(null)}
              >
                Cancel
              </Button>
              <Button
                className="flex-1"
                disabled={actionBusy}
                onClick={handleConfirmApproveSettlement}
              >
                Confirm Sign-Off
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* DIALOG: REJECT CLOSED-SHIFT SETTLEMENT */}
      <Dialog
        open={Boolean(stlRejectTarget)}
        onOpenChange={(open) => {
          if (!open && !actionBusy) setStlRejectTarget(null);
        }}
        title="Reject Closed-Shift Reconciliation"
      >
        <form onSubmit={handleConfirmRejectSettlement} className="space-y-3 text-xs">
          {actionError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700">
              {actionError}
            </div>
          )}
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Reason for Rejection
            </label>
            <Input
              required
              minLength={3}
              value={stlRejectReason}
              onChange={(e) => setStlRejectReason(e.target.value)}
              placeholder="e.g. Variance explanation missing"
            />
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              disabled={actionBusy}
              onClick={() => setStlRejectTarget(null)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="destructive" className="flex-1" disabled={actionBusy}>
              Confirm Reject
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};
