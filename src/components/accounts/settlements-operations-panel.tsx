/**
 * Shared Settlements Operations Panel (Reused in Accounts & Finance -> Settlements and Shifts -> Settlements)
 * Laghari Communication Management System
 *
 * Strictly operational custody view: Revenue = 0, Expense = 0, Company Physical Cash Delta = 0.
 * Remaining unaccepted balance carries forward in user custody into next shift.
 */

import React, { useState, useEffect } from 'react';
import { settlementMockService, SettlementRecord } from '../../services/settlement/settlementMockService';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { CurrencyText } from '../ui/currency-text';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Dialog } from '../ui/dialog';
import { useToast } from '../ui/toast';
import { CheckCircle2, AlertCircle, ShieldCheck, ArrowRight } from 'lucide-react';

export const SettlementsOperationsPanel: React.FC = () => {
  const { session } = useAuth();
  const { currentBranchId } = useBranch();
  const toast = useToast();

  const [settlements, setSettlements] = useState<SettlementRecord[]>(() =>
    settlementMockService.getSettlements(currentBranchId)
  );
  const [ackModalSettlement, setAckModalSettlement] = useState<SettlementRecord | null>(null);
  const [acceptedAmountInput, setAcceptedAmountInput] = useState('');
  const [selectedVaultId, setSelectedVaultId] = useState('');
  const [ackNotes, setAckNotes] = useState('');
  const [ackError, setAckError] = useState<string | null>(null);

  const [rejectTargetId, setRejectTargetId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  useEffect(() => {
    const refresh = () => setSettlements(settlementMockService.getSettlements(currentBranchId));
    refresh();
    return settlementMockService.subscribe(refresh);
  }, [currentBranchId]);

  const handleOpenAckModal = (s: SettlementRecord) => {
    setAckModalSettlement(s);
    setAcceptedAmountInput(String(s.submittedAmount || s.handoverAmount));
    const vaults = settlementMockService.getValidVaultAccounts(s.branchId, s.sourceAccountId);
    setSelectedVaultId(vaults[0]?.id || '');
    setAckNotes('');
    setAckError(null);
  };

  const handleAcknowledgeSettlement = () => {
    if (!ackModalSettlement) return;
    if (session?.user.id && session.user.id === ackModalSettlement.userId) {
      setAckError('Self-approval blocked: you cannot accept your own till handover.');
      return;
    }
    const amt = parseFloat(acceptedAmountInput);
    if (isNaN(amt) || amt <= 0) {
      setAckError('Please enter a valid positive accepted amount.');
      return;
    }
    const res = settlementMockService.acknowledgeSettlement({
      settlementId: ackModalSettlement.id,
      reviewerId: session?.user.id || '',
      reviewerName: session?.user.fullName || 'Branch Manager',
      acceptedAmount: amt,
      destinationVaultAccountId: selectedVaultId,
      notes: ackNotes,
    });
    if (!res.success) {
      setAckError(res.error || 'Failed to accept settlement.');
      return;
    }
    toast.success(`Accepted Rs ${amt.toLocaleString()} into management safe.`);
    setAckModalSettlement(null);
  };

  const handleConfirmRejectSettlement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTargetId || !rejectReason.trim()) return;
    const res = settlementMockService.rejectSettlement({
      settlementId: rejectTargetId,
      reviewerId: session?.user.id || '',
      reviewerName: session?.user.fullName || 'Branch Manager',
      reason: rejectReason.trim(),
    });
    if (!res.success) {
      toast.error(res.error || 'Failed to reject settlement.');
    } else {
      toast.info('Cash handover returned/rejected.');
    }
    setRejectTargetId(null);
    setRejectReason('');
  };

  const pendingList = settlements.filter(
    (s) =>
      s.status === 'SUBMITTED' ||
      s.status === 'PENDING_APPROVAL' ||
      s.status === 'PARTIALLY_ACCEPTED'
  );
  const completedList = settlements.filter(
    (s) => s.status !== 'SUBMITTED' && s.status !== 'PENDING_APPROVAL'
  );

  return (
    <div className="space-y-3">
      <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="h-4 w-4 text-orange-500 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-xs font-semibold text-slate-900">Account Settlements</h2>
            <p className="text-[10.5px] text-slate-500 truncate">
              Custody handover (Till to Safe) · Income 0 · Expense 0
            </p>
          </div>
        </div>
        <Badge variant="outline" className="text-[10px] shrink-0">
          {pendingList.length} Pending
        </Badge>
      </div>

      {settlements.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-xs text-slate-400">
          No cash settlements found in selected branch scope.
        </div>
      ) : (
        <div className="space-y-2">
          {settlements.map((s) => {
            const isPending =
              s.status === 'SUBMITTED' ||
              s.status === 'PENDING_APPROVAL' ||
              s.status === 'PARTIALLY_ACCEPTED';
            const subAmt = s.submittedAmount ?? s.handoverAmount;
            return (
              <div
                key={s.id}
                className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-semibold text-slate-900">
                        {s.settlementNo}
                      </span>
                      <Badge
                        variant={
                          isPending
                            ? 'warning'
                            : s.status === 'REJECTED' || s.status === 'RETURNED'
                              ? 'error'
                              : 'success'
                        }
                        className="text-[9.5px]"
                      >
                        {s.status}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5 flex items-center gap-1 flex-wrap">
                      <span className="font-medium text-slate-800">{s.userName}</span>
                      <ArrowRight className="h-3 w-3 text-slate-400" />
                      <span>{s.destinationAccountName || s.recipientSupervisorName}</span>
                    </p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      {s.branchName} · {s.sourceAccountName} · {new Date(s.submittedAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <CurrencyText amount={subAmt} size="sm" className="font-semibold text-slate-900 block" />
                    <span className="text-[10px] text-slate-500">Submitted</span>
                  </div>
                </div>

                {(s.acceptedAmount !== undefined || (s.remainingAmount || 0) > 0) && (
                  <div className="flex items-center justify-between text-[11px] bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-100 tabular-nums">
                    <span className="text-emerald-700 font-medium">
                      Accepted: Rs {(s.acceptedAmount || 0).toLocaleString()}
                    </span>
                    <span className="text-amber-700 font-medium">
                      Carry Forward: Rs {(s.remainingAmount || 0).toLocaleString()}
                    </span>
                  </div>
                )}

                {isPending && (
                  <div className="flex items-center gap-2 pt-0.5">
                    <Button
                      size="sm"
                      className="flex-1 h-8 text-xs font-semibold"
                      onClick={() => handleOpenAckModal(s)}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                      Review & Accept
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                      onClick={() => {
                        setRejectTargetId(s.id);
                        setRejectReason('');
                      }}
                    >
                      Return
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {completedList.length > 0 && pendingList.length === 0 && (
        <p className="text-[10px] text-center text-slate-400">
          All pending drawer settlements have been reviewed.
        </p>
      )}

      <Dialog
        open={Boolean(ackModalSettlement)}
        onOpenChange={(open) => {
          if (!open) setAckModalSettlement(null);
        }}
        title="Accept Cash Settlement"
      >
        {ackModalSettlement && (
          <div className="space-y-3">
            {ackError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-1.5">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{ackError}</span>
              </div>
            )}

            <div className="text-xs bg-slate-50 p-2.5 rounded-lg border border-slate-200 space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">From User</span>
                <span className="font-semibold text-slate-900">{ackModalSettlement.userName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Submitted Amount</span>
                <CurrencyText
                  amount={ackModalSettlement.submittedAmount || ackModalSettlement.handoverAmount}
                  size="sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Receiving Safe / Management Vault
              </label>
              <select
                value={selectedVaultId}
                onChange={(e) => setSelectedVaultId(e.target.value)}
                className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800"
              >
                {settlementMockService
                  .getValidVaultAccounts(
                    ackModalSettlement.branchId,
                    ackModalSettlement.sourceAccountId
                  )
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} (Bal: Rs {v.currentBalance.toLocaleString()})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Accepted Cash Amount (Rs)
              </label>
              <Input
                type="number"
                value={acceptedAmountInput}
                onChange={(e) => setAcceptedAmountInput(e.target.value)}
              />
              <p className="text-[10px] text-slate-400 mt-1">
                Unaccepted balance stays in operator custody and carries to next shift opening cash.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Review Note (Optional)
              </label>
              <Input
                placeholder="Verified counted cash..."
                value={ackNotes}
                onChange={(e) => setAckNotes(e.target.value)}
              />
            </div>

            <div className="flex gap-2 pt-1">
              <Button variant="outline" className="flex-1" onClick={() => setAckModalSettlement(null)}>
                Cancel
              </Button>
              <Button className="flex-1" onClick={handleAcknowledgeSettlement}>
                Confirm Accept
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      <Dialog
        open={Boolean(rejectTargetId)}
        onOpenChange={(open) => {
          if (!open) setRejectTargetId(null);
        }}
        title="Return / Reject Settlement"
      >
        <form onSubmit={handleConfirmRejectSettlement} className="space-y-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Reason for Return / Rejection
            </label>
            <Input
              required
              placeholder="e.g. Short cash count on handover"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
            />
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => setRejectTargetId(null)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="destructive" className="flex-1">
              Confirm Return
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};
