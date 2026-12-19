import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle } from 'lucide-react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { shiftApiService } from '../../services/shift/shiftApiService';
import { salesApiService } from '../../services/sales/salesApiService';
import { accountApiService } from '../../services/account/accountApiService';
import {
  CashDenominationBreakdown,
  SubmitSettlementParams,
} from '../../services/settlement/settlementMockService';
import { WorkflowPageLayout } from '../../components/layout/workflow-page-layout';
import { Button } from '../../components/ui/button';

export interface SalesSettlementSubmitPageProps {
  onBack: () => void;
  onSuccess?: () => void;
}

export const SalesSettlementSubmitPage: React.FC<SalesSettlementSubmitPageProps> = ({
  onBack,
  onSuccess,
}) => {
  const { session } = useAuth();
  const { currentBranch } = useBranch();

  const userId = session?.user.id || 'usr-sales-001';
  const userName = session?.user.fullName || 'Sales Operator';
  const userRole = session?.user.role || 'SALES';
  const branchId = session?.assignedBranch || '';
  const branchName = currentBranch?.name || 'Selected Branch';

  const [activeShift, setActiveShift] = useState<any | null>(null);
  const [userAccounts, setUserAccounts] = useState<any[]>([]);
  const [expectedCash, setExpectedCash] = useState<number>(0);

  useEffect(() => {
    let active = true;
    const scope = branchId && branchId !== 'ALL' ? branchId : undefined;
    Promise.all([
      salesApiService.getActiveShift(scope).catch(() => ({ shift: null })),
      accountApiService.listAccounts(scope).catch(() => ({ accounts: [] })),
    ]).then(async ([shiftRes, accRes]) => {
      if (!active) return;
      const sh = shiftRes?.shift || null;
      setActiveShift(sh);
      const accounts = (accRes?.accounts || []).map((a: any) => ({
        ...a,
        currentBalance: Number(a.currentBalance ?? a.balance ?? 0),
      }));
      setUserAccounts(accounts);
      if (sh) {
        try {
          const sum = await shiftApiService.getShiftSummary(sh.id);
          if (active) {
            const exp = Number(sum?.expectedCash ?? sh.openingCash ?? 0);
            setExpectedCash(exp);
            setHandoverAmount((prev) => prev || (exp > 0 ? String(exp) : ''));
          }
        } catch {
          const fallback = Number(sh.openingCash ?? 0);
          if (active) {
            setExpectedCash(fallback);
            setHandoverAmount((prev) => prev || (fallback > 0 ? String(fallback) : ''));
          }
        }
      }
    });
    return () => {
      active = false;
    };
  }, [userId, branchId]);

  const linkedShift = activeShift;

  const [selectedSourceAccountId, setSelectedSourceAccountId] = useState('');
  const [recipientSupervisorId, setRecipientSupervisorId] = useState('USR-AD-001');
  const [recipientSupervisorName, setRecipientSupervisorName] = useState('Branch Manager');
  const [notes, setNotes] = useState('');
  const [denominations, setDenominations] = useState<CashDenominationBreakdown>({
    note5000: 0,
    note1000: 0,
    note500: 0,
    note100: 0,
    note50: 0,
    note20: 0,
    note10: 0,
    coins: 0,
  });

  useEffect(() => {
    if (userAccounts.length > 0 && !selectedSourceAccountId) {
      const cashAcc = userAccounts.find((a) => a.type === 'PHYSICAL_CASH') || userAccounts[0];
      setSelectedSourceAccountId(cashAcc.id);
    }
  }, [userAccounts, selectedSourceAccountId]);

  const selectedSourceAccount = useMemo(
    () => userAccounts.find((a) => a.id === selectedSourceAccountId),
    [userAccounts, selectedSourceAccountId]
  );

  const [handoverAmount, setHandoverAmount] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleDenominationChange = (field: keyof CashDenominationBreakdown, val: string) => {
    const count = Math.max(0, parseInt(val, 10) || 0);
    setDenominations((prev) => {
      const updated = { ...prev, [field]: count };
      const total =
        updated.note5000 * 5000 +
        updated.note1000 * 1000 +
        updated.note500 * 500 +
        updated.note100 * 100 +
        updated.note50 * 50 +
        updated.note20 * 20 +
        updated.note10 * 10 +
        updated.coins;
      if (total > 0) {
        setHandoverAmount(total.toString());
      }
      return updated;
    });
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setFormError(null);

    const amt = parseFloat(handoverAmount) || 0;
    if (amt <= 0) {
      setFormError('Handover cash amount must be greater than zero.');
      return;
    }

    if (!selectedSourceAccountId) {
      setFormError('Please select a source cash drawer.');
      return;
    }

    if (selectedSourceAccount && selectedSourceAccount.currentBalance < amt) {
      setFormError(
        `Insufficient balance in ${selectedSourceAccount.name}. Available: Rs ${selectedSourceAccount.currentBalance.toLocaleString()}, Handover: Rs ${amt.toLocaleString()}`
      );
      return;
    }

    if (!linkedShift) {
      setFormError(
        'No valid active or linked shift found for your account. An active shift is required for custody handover.'
      );
      return;
    }

    setIsSubmitting(true);
    const params: SubmitSettlementParams = {
      shiftId: linkedShift.id,
      userId,
      userName,
      userRole,
      branchId,
      branchName,
      sourceAccountId: selectedSourceAccountId,
      handoverAmount: amt,
      expectedTillAmount: expectedCash,
      recipientSupervisorId,
      recipientSupervisorName,
      denominations,
      notes: notes.trim() || undefined,
    };

    try {
      await shiftApiService.submitSettlement({
        branchId,
        shiftId: linkedShift.id,
        submittedAmount: amt,
        notes: notes.trim() || undefined,
      });
      setIsSubmitting(false);
      if (onSuccess) onSuccess();
      else onBack();
    } catch (err: any) {
      setIsSubmitting(false);
      setFormError(err?.message || 'Failed to submit settlement.');
    }
  };

  return (
    <WorkflowPageLayout
      title="Submit Cash Handover"
      subtitle="Till Custody Settlement to Management"
      branchLabel={branchName}
      isBranchLocked={true}
      onBack={onBack}
      testId="sales-settlement-submit-page"
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={onBack}
            disabled={isSubmitting}
            className="flex-1 h-10 text-xs font-semibold border-stone-300 text-stone-700"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={isSubmitting || !linkedShift}
            onClick={() => handleSubmit()}
            className="flex-[1.5] h-10 text-xs font-semibold shadow-sm"
          >
            {isSubmitting ? 'Submitting...' : 'Submit Handover'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
        {formError && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {!linkedShift && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            <span>
              An active or verified shift is required for custody handover. No shift found for your account.
            </span>
          </div>
        )}

        <section className="bg-white rounded-xl p-3.5 border border-stone-200/90 space-y-3">
          <div className="space-y-1">
            <div className="flex justify-between items-center text-xs">
              <label className="font-semibold text-stone-800">Handover Amount (PKR)</label>
              <span className="text-[10.5px] text-stone-500">
                Expected Till: Rs {expectedCash.toLocaleString()}
              </span>
            </div>
            <div className="relative">
              <span className="absolute left-3 top-2.5 text-xs font-semibold text-stone-400">Rs.</span>
              <input
                type="number"
                min={1}
                value={handoverAmount}
                onChange={(e) => setHandoverAmount(e.target.value)}
                placeholder="45000"
                className="w-full h-10 pl-10 pr-3 rounded-lg border border-stone-300 text-sm font-semibold text-stone-900 focus:outline-none focus:border-orange-500"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-stone-800 block">Source Account / Till</label>
            <select
              value={selectedSourceAccountId}
              onChange={(e) => setSelectedSourceAccountId(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg border border-stone-300 text-xs font-semibold text-stone-800 bg-white"
            >
              {userAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} — Rs {a.currentBalance.toLocaleString()}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-stone-800 block">
              Handing Over To (Supervisor)
            </label>
            <select
              value={recipientSupervisorId}
              onChange={(e) => {
                setRecipientSupervisorId(e.target.value);
                setRecipientSupervisorName(
                  e.target.value === 'USR-SA-001' ? 'Super Admin' : 'Branch Manager'
                );
              }}
              className="w-full h-9 px-2.5 rounded-lg border border-stone-300 text-xs font-semibold text-stone-800 bg-white"
            >
              <option value="USR-AD-001">Branch Manager (Branch Admin)</option>
              <option value="USR-SA-001">Super Admin (Enterprise Owner)</option>
            </select>
          </div>
        </section>

        <section className="bg-white rounded-xl p-3.5 border border-stone-200/90 space-y-2.5">
          <div className="flex justify-between items-center">
            <label className="text-xs font-semibold text-stone-800">Cash Banknotes Breakdown</label>
            <span className="text-[10px] text-stone-400">Optional helper</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            {[5000, 1000, 500, 100].map((d) => (
              <div key={d} className="flex items-center gap-1.5">
                <span className="w-12 text-stone-500 font-mono">Rs {d}×</span>
                <input
                  type="number"
                  min={0}
                  placeholder="0"
                  onChange={(e) =>
                    handleDenominationChange(`note${d}` as keyof CashDenominationBreakdown, e.target.value)
                  }
                  className="w-full h-8 px-2 rounded-lg border border-stone-200 text-xs font-mono font-semibold"
                />
              </div>
            ))}
          </div>

          <div className="space-y-1 pt-1">
            <label className="text-xs font-semibold text-stone-800 block">Handover Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. End of day till handover"
              className="w-full h-9 px-2.5 rounded-lg border border-stone-300 text-xs text-stone-900"
            />
          </div>
        </section>
      </form>
    </WorkflowPageLayout>
  );
};
