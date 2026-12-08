import React, { useState, useEffect } from 'react';
import { ShiftsScreen } from './shifts-screen';
import { CountersScreen } from './counters-screen';
import { settlementMockService, SettlementRecord } from '../../services/settlement/settlementMockService';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { CurrencyText } from '../../components/ui/currency-text';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Dialog } from '../../components/ui/dialog';
import { useToast } from '../../components/ui/toast';
import { cn } from '../../utils/cn';
import { Clock, Layers, Wallet, CheckCircle2, AlertCircle } from 'lucide-react';

export type ShiftsCountersTab = 'shifts' | 'counters' | 'settlements';

export interface ShiftsCountersScreenProps {
  initialTab?: ShiftsCountersTab;
}

export const ShiftsCountersScreen: React.FC<ShiftsCountersScreenProps> = ({
  initialTab = 'shifts',
}) => {
  const { session } = useAuth();
  const { currentBranchId } = useBranch();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<ShiftsCountersTab>(initialTab);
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
    setActiveTab(initialTab);
  }, [initialTab]);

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
    toast.success(`Accepted Rs ${amt.toLocaleString()} into safe vault.`);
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

  return (
    <div className="space-y-3 pb-4">
      <div className="flex gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/80 overflow-x-auto no-scrollbar">
        {[
          { id: 'shifts', label: 'Shifts & Review', icon: <Clock className="h-3.5 w-3.5" /> },
          { id: 'counters', label: 'Counters Master', icon: <Layers className="h-3.5 w-3.5" /> },
          { id: 'settlements', label: `Account Settlements (${settlements.length})`, icon: <Wallet className="h-3.5 w-3.5" /> },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as ShiftsCountersTab)}
            className={cn(
              'flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-all cursor-pointer',
              activeTab === tab.id
                ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {activeTab === 'shifts' && <ShiftsScreen />}
      {activeTab === 'counters' && <CountersScreen />}

      {activeTab === 'settlements' && (
        <div className="space-y-2.5">
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
            <h2 className="text-sm font-semibold text-slate-900">Account Settlements (Dual-Custody Vault Handovers)</h2>
            <p className="text-[11px] text-slate-500">
              Separate from shift register closing — moves physical cash custody from sales drawer to authorized safe.
            </p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-2xs">
            {settlements.length > 0 ? (
              settlements.map((stl) => {
                const isPending = stl.status === 'PENDING_APPROVAL' || stl.status === 'SUBMITTED';
                return (
                  <div key={stl.id} className="p-3.5 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-semibold text-slate-900">{stl.settlementNo}</span>
                          <Badge
                            variant={
                              stl.status === 'ACCEPTED' || stl.status === 'ACKNOWLEDGED'
                                ? 'success'
                                : stl.status === 'REJECTED'
                                ? 'error'
                                : 'warning'
                            }
                          >
                            {stl.status}
                          </Badge>
                        </div>
                        <span className="text-[11px] text-slate-600 block mt-0.5">
                          Submitted by {stl.userName} ({stl.sourceAccountName} → {stl.destinationAccountName || 'Safe Vault'})
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono block">
                          {new Date(stl.submittedAt).toLocaleString()}
                        </span>
                      </div>
                      <div className="text-right tabular-nums">
                        <CurrencyText amount={stl.submittedAmount} size="sm" className="block" />
                        {stl.acceptedAmount !== undefined && (
                          <span className="text-[10px] text-emerald-700 font-mono">
                            Accepted: Rs {stl.acceptedAmount.toLocaleString()}
                          </span>
                        )}
                      </div>
                    </div>

                    {isPending && (
                      <div className="flex gap-2 pt-1">
                        <Button
                          size="sm"
                          onClick={() => handleOpenAckModal(stl)}
                          className="flex-1 h-8 text-xs font-medium"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                          Accept to Safe
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setRejectTargetId(stl.id);
                            setRejectReason('');
                          }}
                          className="h-8 text-xs font-medium text-rose-700 border-rose-200 hover:bg-rose-50"
                        >
                          Return / Reject
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })
            ) : (
              <div className="p-8 text-center text-xs text-slate-400">
                No till settlements submitted for this branch yet.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Acknowledge Settlement Modal */}
      {ackModalSettlement && (
        <Dialog
          open={Boolean(ackModalSettlement)}
          onOpenChange={(open) => !open && setAckModalSettlement(null)}
          title="Accept Cash Settlement"
        >
          <div className="space-y-3 text-xs">
            <p className="text-slate-600">
              Confirm physical cash received from <strong>{ackModalSettlement.userName}</strong>.
            </p>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Destination Vault Account</label>
              <select
                value={selectedVaultId}
                onChange={(e) => setSelectedVaultId(e.target.value)}
                className="w-full h-9 px-2.5 rounded-xl border border-slate-200 text-xs"
              >
                {settlementMockService
                  .getValidVaultAccounts(ackModalSettlement.branchId, ackModalSettlement.sourceAccountId)
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} (Rs {v.currentBalance.toLocaleString()})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Accepted Cash Amount (Rs)</label>
              <Input
                type="number"
                value={acceptedAmountInput}
                onChange={(e) => setAcceptedAmountInput(e.target.value)}
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Reviewer Notes (Optional)</label>
              <Input
                value={ackNotes}
                onChange={(e) => setAckNotes(e.target.value)}
                placeholder="Notes..."
              />
            </div>
            {ackError && (
              <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-1.5">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{ackError}</span>
              </div>
            )}
            <div className="flex gap-2 pt-2">
              <Button variant="outline" className="flex-1" onClick={() => setAckModalSettlement(null)}>
                Cancel
              </Button>
              <Button className="flex-1" onClick={handleAcknowledgeSettlement}>
                Confirm Safe Deposit
              </Button>
            </div>
          </div>
        </Dialog>
      )}

      {/* Reject Settlement Modal (Replaces native prompt) */}
      {rejectTargetId && (
        <Dialog
          open={Boolean(rejectTargetId)}
          onOpenChange={(open) => !open && setRejectTargetId(null)}
          title="Reject Cash Handover"
        >
          <form onSubmit={handleConfirmRejectSettlement} className="space-y-3 text-xs">
            <label className="block font-medium text-slate-700">Reason for rejecting handover</label>
            <Input
              required
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g., Cash mismatch or counterfeit note..."
            />
            <div className="flex gap-2 pt-2">
              <Button type="button" variant="outline" className="flex-1" onClick={() => setRejectTargetId(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" className="flex-1">
                Confirm Rejection
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
};
