import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import {
  paymentAccountMockService,
  PaymentAccount,
} from '../../services/account/paymentAccountMockService';
import {
  interBranchCashTransferMockService,
  InterBranchCashTransfer,
} from '../../services/account/interBranchCashTransferMockService';
import { CurrencyText } from '../ui/currency-text';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { useToast } from '../ui/toast';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import {
  X,
  Truck,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  Plus,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface InterBranchCashTransferModalProps {
  onClose?: () => void;
  defaultSourceAccountId?: string;
  defaultDestBranchId?: string;
  embedded?: boolean;
}

export const InterBranchCashTransferPanel: React.FC<InterBranchCashTransferModalProps> = ({
  onClose,
  defaultSourceAccountId,
  defaultDestBranchId,
  embedded = false,
}) => {
  const { session } = useAuth();
  const { branches, currentBranchId } = useBranch();
  const toast = useToast();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const isAdmin = session?.user.role === 'ADMIN';

  const [tab, setTab] = useState<'new' | 'list'>(embedded ? 'list' : 'new');
  const [transfers, setTransfers] = useState<InterBranchCashTransfer[]>(() =>
    interBranchCashTransferMockService.getTransfers(
      isSuperAdmin ? currentBranchId : session?.assignedBranch || ''
    )
  );
  const [allCashAccounts, setAllCashAccounts] = useState<PaymentAccount[]>(() =>
    paymentAccountMockService
      .getAccounts('ALL')
      .filter((a) => a.type === 'PHYSICAL_CASH' && a.status === 'ACTIVE')
  );

  const [sourceAccountId, setSourceAccountId] = useState(defaultSourceAccountId || '');
  const [destBranchId, setDestBranchId] = useState(defaultDestBranchId || '');
  const [destAccountId, setDestAccountId] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Receive modal state
  const [receivingTransfer, setReceivingTransfer] = useState<InterBranchCashTransfer | null>(null);
  const [actualReceivedInput, setActualReceivedInput] = useState('');
  const [discrepancyReasonInput, setDiscrepancyReasonInput] = useState('');

  useEffect(() => {
    const refresh = () => {
      setTransfers(
        interBranchCashTransferMockService.getTransfers(
          isSuperAdmin ? currentBranchId : session?.assignedBranch || ''
        )
      );
      setAllCashAccounts(
        paymentAccountMockService
          .getAccounts('ALL')
          .filter((a) => a.type === 'PHYSICAL_CASH' && a.status === 'ACTIVE')
      );
    };
    const u1 = interBranchCashTransferMockService.subscribe(refresh);
    const u2 = paymentAccountMockService.subscribe(refresh);
    return () => {
      u1();
      u2();
    };
  }, [currentBranchId, isSuperAdmin, session]);

  const authorizedSourceAccounts = useMemo(() => {
    if (isSuperAdmin) return allCashAccounts;
    if (isAdmin && session?.assignedBranch) {
      return allCashAccounts.filter((a) => a.branchId === session.assignedBranch);
    }
    return [];
  }, [allCashAccounts, isSuperAdmin, isAdmin, session]);

  const selectedSourceAcc = allCashAccounts.find((a) => a.id === sourceAccountId);

  const destinationBranches = useMemo(
    () =>
      branches.filter((b) =>
        selectedSourceAcc ? b.id !== selectedSourceAcc.branchId : true
      ),
    [branches, selectedSourceAcc]
  );

  const destinationCashAccounts = useMemo(() => {
    if (!destBranchId) return [];
    return allCashAccounts.filter((a) => a.branchId === destBranchId);
  }, [allCashAccounts, destBranchId]);

  useEffect(() => {
    if (!sourceAccountId && authorizedSourceAccounts.length > 0) {
      const preferred =
        (currentBranchId !== 'ALL'
          ? authorizedSourceAccounts.find((a) => a.branchId === currentBranchId)
          : undefined) || authorizedSourceAccounts[0];
      setSourceAccountId(preferred.id);
    }
  }, [authorizedSourceAccounts, sourceAccountId, currentBranchId]);

  useEffect(() => {
    if (selectedSourceAcc && (!destBranchId || destBranchId === selectedSourceAcc.branchId)) {
      const alt = branches.find((b) => b.id !== selectedSourceAcc.branchId);
      setDestBranchId(alt?.id || '');
    }
  }, [selectedSourceAcc, destBranchId, branches]);

  useEffect(() => {
    if (destinationCashAccounts.length > 0) {
      if (!destinationCashAccounts.some((a) => a.id === destAccountId)) {
        const safe = destinationCashAccounts.find((a) => a.custodyTier === 'MANAGEMENT_SAFE');
        setDestAccountId(safe?.id || destinationCashAccounts[0].id);
      }
    } else {
      setDestAccountId('');
    }
  }, [destinationCashAccounts, destAccountId]);

  const handleDispatchNow = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!session) return;

    const res = interBranchCashTransferMockService.initiateAndDispatch({
      sourceAccountId,
      destinationAccountId: destAccountId,
      amount: Number(amountInput) || 0,
      reason,
      notes,
      initiatedByUserId: session.user.id,
      initiatedByName: session.user.fullName,
    });

    if (!res.success || !res.transfer) {
      setError(res.error || 'Failed to dispatch inter-branch cash transfer.');
      return;
    }

    toast.success(`Dispatched ${res.transfer.transferNo} (IN_TRANSIT Rs ${res.transfer.amount.toLocaleString()}).`);
    setAmountInput('');
    setReason('');
    setNotes('');
    setTab('list');
  };

  const handleConfirmReceive = (e: React.FormEvent) => {
    e.preventDefault();
    if (!receivingTransfer || !session) return;
    const actualAmt = Number(actualReceivedInput) || 0;
    const res = interBranchCashTransferMockService.receiveTransfer(
      receivingTransfer.id,
      { id: session.user.id, fullName: session.user.fullName },
      {
        actualReceivedAmount: actualAmt,
        discrepancyReason: discrepancyReasonInput,
      }
    );
    if (!res.success) {
      toast.error(res.error || 'Failed to receive transfer.');
      return;
    }
    toast.success(`Received ${receivingTransfer.transferNo} cleanly.`);
    setReceivingTransfer(null);
  };

  const handleReverseInTransit = (transferId: string) => {
    if (!session) return;
    const res = interBranchCashTransferMockService.cancelOrReverseTransfer(
      transferId,
      { id: session.user.id, fullName: session.user.fullName },
      'Transfer cancelled and returned to source custody'
    );
    if (!res.success) {
      toast.error(res.error || 'Failed to reverse transfer.');
      return;
    }
    toast.info('In-transit cash returned to source branch.');
  };

  const inTransitSummary = interBranchCashTransferMockService.getInTransitSummary(
    isSuperAdmin ? currentBranchId : session?.assignedBranch || ''
  );

  const content = (
    <div className="space-y-3">
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs flex items-center justify-between">
        <div className="min-w-0 pr-2">
          <h3 className="text-sm font-semibold text-slate-900">
            Inter-Branch Physical Cash Transfers
          </h3>
          <p className="text-[11px] text-slate-500">
            Physical custody handover across branches (Zero revenue, zero expense, tracked via Cash In Transit)
          </p>
        </div>
        <div className="text-right shrink-0">
          <span className="text-[10px] text-amber-700 font-semibold block">In Transit</span>
          <CurrencyText amount={inTransitSummary.totalInTransit} size="sm" className="font-semibold text-amber-900" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1 bg-slate-200/70 p-1 rounded-xl">
        <button
          type="button"
          onClick={() => setTab('list')}
          className={cn(
            'py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all',
            tab === 'list' ? 'bg-white text-orange-600 shadow-2xs' : 'text-slate-600'
          )}
        >
          Transfers ({transfers.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('new')}
          className={cn(
            'py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all flex items-center justify-center gap-1',
            tab === 'new' ? 'bg-white text-orange-600 shadow-2xs' : 'text-slate-600'
          )}
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New Cash Transfer</span>
        </button>
      </div>

      {tab === 'new' && (
        <form
          onSubmit={handleDispatchNow}
          className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-3 shadow-2xs"
        >
          {error && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">
              Source Branch & Physical Cash Custody
            </label>
            <select
              value={sourceAccountId}
              onChange={(e) => setSourceAccountId(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900"
            >
              {authorizedSourceAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.branchName} · {acc.name} (Rs {acc.currentBalance.toLocaleString()})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                Destination Branch
              </label>
              <select
                value={destBranchId}
                onChange={(e) => setDestBranchId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900"
              >
                {destinationBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                Destination Cash Account / Safe
              </label>
              <select
                value={destAccountId}
                onChange={(e) => setDestAccountId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900"
              >
                {destinationCashAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.custodyTier || 'CASH'})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">
              Cash Amount (Rs)
            </label>
            <input
              type="number"
              min="1"
              step="0.01"
              required
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="e.g. 20000"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold tabular-nums"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">
              Reason (Required)
            </label>
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Fund North Plaza branch expenses & till liquidity"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">
              Notes / Courier Reference (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Sealed envelope / courier details"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs"
            />
          </div>

          <button
            type="submit"
            className="w-full h-11 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer"
          >
            <Truck className="h-4 w-4" />
            <span>Dispatch Cash (IN_TRANSIT)</span>
          </button>
        </form>
      )}

      {tab === 'list' && (
        <div className="space-y-2">
          {transfers.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-400">
              No inter-branch physical cash transfers recorded yet.
            </div>
          ) : (
            transfers.map((tr) => {
              const canReceive =
                tr.status === 'IN_TRANSIT' &&
                (isSuperAdmin ||
                  (isAdmin && session?.assignedBranch === tr.destinationBranchId));
              const canReverse =
                tr.status === 'IN_TRANSIT' &&
                (isSuperAdmin ||
                  (isAdmin && session?.assignedBranch === tr.sourceBranchId));

              return (
                <div
                  key={tr.id}
                  className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-semibold text-slate-900">
                          {tr.transferNo}
                        </span>
                        <Badge
                          variant={
                            tr.status === 'RECEIVED'
                              ? 'success'
                              : tr.status === 'IN_TRANSIT'
                              ? 'warning'
                              : tr.status === 'REVERSED' || tr.status === 'CANCELLED'
                              ? 'error'
                              : 'secondary'
                          }
                        >
                          {tr.status}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-1 text-[11px] font-medium text-slate-700 mt-1 flex-wrap">
                        <span>{tr.sourceBranchName}</span>
                        <ArrowRight className="h-3 w-3 text-slate-400" />
                        <span>{tr.destinationBranchName}</span>
                      </div>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        {tr.sourceAccountName} → {tr.destinationAccountName}
                      </p>
                    </div>
                    <CurrencyText amount={tr.amount} size="md" className="font-semibold text-slate-900 shrink-0" />
                  </div>

                  <p className="text-[11px] text-slate-600">{tr.reason}</p>

                  <div className="text-[10px] text-slate-400 flex flex-wrap gap-x-3 gap-y-0.5 pt-1 border-t border-slate-100">
                    <span>Initiated: {tr.initiatedByName}</span>
                    {tr.dispatchedByName && <span>Dispatched: {tr.dispatchedByName}</span>}
                    {tr.receivedByName && (
                      <span>
                        Received: {tr.receivedByName} (Rs {(tr.actualReceivedAmount ?? tr.amount).toLocaleString()})
                      </span>
                    )}
                    {tr.discrepancyAmount !== undefined && Math.abs(tr.discrepancyAmount) > 0.01 && (
                      <span className="text-rose-600 font-semibold">
                        Variance: Rs {tr.discrepancyAmount.toLocaleString()} ({tr.discrepancyReason})
                      </span>
                    )}
                  </div>

                  {tr.status === 'IN_TRANSIT' && (canReceive || canReverse) && (
                    <div className="flex items-center gap-2 pt-1">
                      {canReceive && (
                        <button
                          type="button"
                          onClick={() => {
                            setReceivingTransfer(tr);
                            setActualReceivedInput(String(tr.amount));
                            setDiscrepancyReasonInput('');
                          }}
                          className="flex-1 h-9 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Confirm Receipt</span>
                        </button>
                      )}
                      {canReverse && (
                        <button
                          type="button"
                          onClick={() => handleReverseInTransit(tr.id)}
                          className="px-3 h-9 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold text-xs flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Reverse</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Receive Confirmation Modal */}
      {receivingTransfer && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3">
          <form
            onSubmit={handleConfirmReceive}
            className="w-full max-w-[390px] bg-white rounded-2xl p-4 space-y-3 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-slate-900">
                Confirm Cash Receipt ({receivingTransfer.transferNo})
              </h4>
              <button
                type="button"
                onClick={() => setReceivingTransfer(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Dispatched from <strong>{receivingTransfer.sourceBranchName}</strong> to{' '}
              <strong>{receivingTransfer.destinationAccountName}</strong>:{' '}
              <span className="font-semibold tabular-nums">
                Rs {receivingTransfer.amount.toLocaleString()}
              </span>
            </p>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                Actual Counted Amount Received (Rs)
              </label>
              <input
                type="number"
                step="0.01"
                required
                value={actualReceivedInput}
                onChange={(e) => setActualReceivedInput(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-xs font-semibold tabular-nums"
              />
            </div>
            {Math.abs((Number(actualReceivedInput) || 0) - receivingTransfer.amount) > 0.01 && (
              <div>
                <label className="text-[11px] font-semibold text-rose-700 block mb-1">
                  Discrepancy Reason (Mandatory)
                </label>
                <input
                  type="text"
                  required
                  value={discrepancyReasonInput}
                  onChange={(e) => setDiscrepancyReasonInput(e.target.value)}
                  placeholder="Explain cash shortage / mismatch"
                  className="w-full h-10 px-3 rounded-lg border border-rose-300 text-xs"
                />
              </div>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setReceivingTransfer(null)}
                className="px-4 h-10 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 h-10 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                Confirm & Credit {receivingTransfer.destinationBranchName}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );

  if (embedded) return content;

  const branchLabel =
    currentBranchId === 'ALL'
      ? 'All Branches'
      : branches.find((b) => b.id === currentBranchId)?.name || currentBranchId;

  return (
    <WorkflowPageLayout
      title="Inter-Branch Cash Transfer"
      subtitle="Physical Cash Custody Relocation"
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={currentBranchId === 'ALL'}
      onBack={() => onClose?.()}
      testId="cash-transfer-page"
      footer={
        <Button
          type="button"
          variant="outline"
          onClick={() => onClose?.()}
          className="w-full h-10 text-xs font-semibold border-stone-300 text-stone-700"
        >
          Back to Accounts & Cash
        </Button>
      }
    >
      {content}
    </WorkflowPageLayout>
  );
};

export const InterBranchCashTransferWorkflowPage = InterBranchCashTransferPanel;

export interface CrossBranchCashPromptModalProps {
  sourceBranchName: string;
  targetBranchName: string;
  accountName: string;
  onTransfer: () => void;
  onChooseOtherAccount: () => void;
  onCancel: () => void;
}

export const CrossBranchCashPromptModal: React.FC<CrossBranchCashPromptModalProps> = ({
  sourceBranchName,
  targetBranchName,
  accountName,
  onTransfer,
  onChooseOtherAccount,
  onCancel,
}) => (
  <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3">
    <div className="w-full max-w-[390px] bg-white rounded-2xl p-4 space-y-3 shadow-xl">
      <div className="flex items-start gap-2.5">
        <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
        <div>
          <h4 className="text-sm font-semibold text-slate-900">
            Cash is currently allocated to {sourceBranchName}
          </h4>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
            <strong>{accountName}</strong> belongs to {sourceBranchName} and cannot silently fund{' '}
            {targetBranchName}. Transfer it explicitly first or pick a {targetBranchName} cash account.
          </p>
        </div>
      </div>
      <div className="space-y-2 pt-1">
        <button
          type="button"
          onClick={onTransfer}
          className="w-full h-10 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold cursor-pointer"
        >
          Transfer to {targetBranchName}
        </button>
        <button
          type="button"
          onClick={onChooseOtherAccount}
          className="w-full h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer"
        >
          Use another {targetBranchName} cash account
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="w-full h-9 rounded-xl text-slate-500 hover:text-slate-800 text-xs font-medium cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </div>
  </div>
);
