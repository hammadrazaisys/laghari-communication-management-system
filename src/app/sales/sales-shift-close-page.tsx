import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, StopCircle } from 'lucide-react';
import { useAuth } from '../../store/authContext';
import { shiftApiService } from '../../services/shift/shiftApiService';
import { salesApiService } from '../../services/sales/salesApiService';
import { accountApiService } from '../../services/account/accountApiService';
import { useBranch } from '../../store/branchContext';
import { SHIFT_VARIANCE_TOLERANCE } from '../../services/shift/shiftMockService';
import { WorkflowPageLayout } from '../../components/layout/workflow-page-layout';
import { Button } from '../../components/ui/button';
import { cn } from '../../utils/cn';

export interface SalesShiftClosePageProps {
  onBack: () => void;
  onSuccess?: () => void;
}

export const SalesShiftClosePage: React.FC<SalesShiftClosePageProps> = ({
  onBack,
  onSuccess,
}) => {
  const { session } = useAuth();
  const { currentBranch } = useBranch();
  const userId = session?.user.id || '';
  const branchId = session?.assignedBranch || currentBranch?.id || '';
  const branchName = currentBranch?.name || 'Selected Branch';

  const [activeShift, setActiveShift] = useState<any | null>(null);
  const [summaryData, setSummaryData] = useState<any | null>(null);
  const [digitalAccounts, setDigitalAccounts] = useState<any[]>([]);
  const [expectedCashAmount, setExpectedCashAmount] = useState<number>(0);
  const [loadingShift, setLoadingShift] = useState<boolean>(true);
  const [actualCashInput, setActualCashInput] = useState<string>('');
  const [varianceReasonInput, setVarianceReasonInput] = useState<string>('');
  const [closeError, setCloseError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    setLoadingShift(true);
    const scopeBranch = branchId && branchId !== 'ALL' ? branchId : undefined;
    Promise.all([
      salesApiService.getActiveShift(scopeBranch),
      scopeBranch ? accountApiService.listAccounts(scopeBranch).catch(() => ({ accounts: [] })) : Promise.resolve({ accounts: [] }),
    ])
      .then(async ([res, accRes]) => {
        if (!active) return;
        const sh = res?.shift || null;
        setActiveShift(sh);
        setDigitalAccounts(
          (accRes?.accounts || []).filter(
            (a: any) =>
              a.status === 'ACTIVE' &&
              a.type !== 'PHYSICAL_CASH' &&
              (a.assignedUserIds || []).includes(userId)
          )
        );
        if (sh) {
          try {
            const sum = await shiftApiService.getShiftSummary(sh.id);
            if (!active) return;
            setSummaryData(sum);
            const exp = Number(sum?.expectedCash ?? sh.openingCash ?? 0);
            setExpectedCashAmount(exp);
            setActualCashInput(String(exp));
          } catch {
            const fallback = Number(sh.openingCash ?? 0);
            setExpectedCashAmount(fallback);
            setActualCashInput(String(fallback));
          }
        }
      })
      .catch(() => {
        if (active) setActiveShift(null);
      })
      .finally(() => {
        if (active) setLoadingShift(false);
      });
    return () => {
      active = false;
    };
  }, [userId, branchId]);

  const parsedActual = useMemo(() => {
    const raw = actualCashInput.trim();
    const num = Number(raw);
    const valid = raw !== '' && Number.isFinite(num) && num >= 0;
    const rounded = valid ? Math.round(num * 100) / 100 : 0;
    const cashVar = valid ? Math.round((rounded - expectedCashAmount) * 100) / 100 : 0;
    return { valid, amount: rounded, cashVar };
  }, [actualCashInput, expectedCashAmount]);

  const requiresVarianceReason = parsedActual.valid && parsedActual.cashVar !== 0;
  const exceedsTolerance =
    parsedActual.valid && Math.abs(parsedActual.cashVar) > SHIFT_VARIANCE_TOLERANCE;

  const handleConfirmCloseShift = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeShift || submitting) return;
    setCloseError(null);

    if (!parsedActual.valid) {
      setCloseError('Please enter a valid non-negative counted cash amount.');
      return;
    }

    const trimmedReason = varianceReasonInput.trim();
    if (requiresVarianceReason && trimmedReason.length < 3) {
      setCloseError(
        'A variance explanation reason (at least 3 characters) is required whenever counted cash differs from expected cash.'
      );
      return;
    }

    setSubmitting(true);
    try {
      await shiftApiService.closeShift({
        shiftId: activeShift.id,
        branchId: activeShift.branchId || session?.assignedBranch || '',
        actualCash: parsedActual.amount,
        varianceReason: trimmedReason || undefined,
      });
      if (onSuccess) onSuccess();
      else onBack();
    } catch (err: any) {
      setCloseError(err?.message || 'Failed to submit shift closing.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingShift) {
    return (
      <WorkflowPageLayout
        title="Close Shift Reconciliation"
        subtitle="Loading Active Shift..."
        branchLabel={branchName}
        isBranchLocked={true}
        onBack={onBack}
        testId="sales-shift-close-page"
      >
        <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-xs text-slate-500">
          Loading active shift reconciliation...
        </div>
      </WorkflowPageLayout>
    );
  }

  if (!activeShift) {
    return (
      <WorkflowPageLayout
        title="Close Shift Reconciliation"
        subtitle="No Active Shift Found"
        branchLabel={branchName}
        isBranchLocked={true}
        onBack={onBack}
        testId="sales-shift-close-page"
      >
        <div className="p-8 text-center bg-white rounded-xl border border-slate-200 space-y-3">
          <StopCircle className="h-8 w-8 mx-auto text-slate-300" />
          <p className="text-xs font-semibold text-slate-700">
            There is currently no active counter shift open to close.
          </p>
          <Button size="sm" variant="outline" onClick={onBack}>
            Back to Counter Shift
          </Button>
        </div>
      </WorkflowPageLayout>
    );
  }

  const openingSnapshots: any[] = Array.isArray(activeShift.openingSnapshots)
    ? activeShift.openingSnapshots
    : [];

  return (
    <WorkflowPageLayout
      title="Close Shift Reconciliation"
      subtitle={`${activeShift.shiftNo || activeShift.id} · ${activeShift.counterName || 'Counter'}`}
      branchLabel={branchName}
      isBranchLocked={true}
      onBack={onBack}
      testId="sales-shift-close-page"
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={onBack}
            disabled={submitting}
            className="flex-1 h-10 text-xs font-semibold border-stone-300 text-stone-700"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={submitting}
            onClick={() => handleConfirmCloseShift()}
            className="flex-[1.5] h-10 text-xs font-semibold"
          >
            {submitting ? 'Closing Shift...' : 'Submit Shift Closing'}
          </Button>
        </>
      }
    >
      <p className="text-xs text-slate-600 leading-relaxed">
        Count actual physical cash in your drawer. System expected cash is calculated from live
        shift transactions and cannot be edited. Any non-zero variance requires a written explanation.
      </p>

      {closeError && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium flex items-start gap-2 shadow-2xs">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{closeError}</span>
        </div>
      )}

      <form onSubmit={handleConfirmCloseShift} className="space-y-3.5 text-xs">
        <div className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2.5">
          <div className="flex items-center justify-between font-semibold text-slate-800 gap-2">
            <span>Physical Cash Till Reconciliation</span>
            <span className="text-[11px] text-slate-500 font-normal">
              Expected:{' '}
              <strong className="text-slate-900 font-mono">
                Rs {expectedCashAmount.toLocaleString()}
              </strong>
            </span>
          </div>

          {summaryData && (
            <p className="text-[10px] text-slate-500 bg-slate-50 border border-slate-100 rounded-lg px-2.5 py-1.5 tabular-nums">
              Open Rs {Number(summaryData.openingCash || 0).toLocaleString()}
              {Number(summaryData.posCashIn || 0) > 0
                ? ` · +POS Rs ${Number(summaryData.posCashIn).toLocaleString()}`
                : ''}
              {Number(summaryData.customerCashIn || 0) > 0
                ? ` · +Cust Rs ${Number(summaryData.customerCashIn).toLocaleString()}`
                : ''}
              {Number(summaryData.moneyServiceIn || 0) > 0
                ? ` · +MS In Rs ${Number(summaryData.moneyServiceIn).toLocaleString()}`
                : ''}
              {Number(summaryData.easyLoadIn || 0) > 0
                ? ` · +Load Rs ${Number(summaryData.easyLoadIn).toLocaleString()}`
                : ''}
              {Number(summaryData.managementCashIn || 0) > 0
                ? ` · +Trf In Rs ${Number(summaryData.managementCashIn).toLocaleString()}`
                : ''}
              {Number(summaryData.supplierRefundsIn || 0) > 0
                ? ` · +Sup Ref Rs ${Number(summaryData.supplierRefundsIn).toLocaleString()}`
                : ''}
              {Number(summaryData.cashRefundsOut || 0) > 0
                ? ` · -Refund Rs ${Number(summaryData.cashRefundsOut).toLocaleString()}`
                : ''}
              {Number(summaryData.moneyServiceOut || 0) > 0
                ? ` · -MS Out Rs ${Number(summaryData.moneyServiceOut).toLocaleString()}`
                : ''}
              {Number(summaryData.cashExpensesOut || 0) > 0
                ? ` · -Exp Rs ${Number(summaryData.cashExpensesOut).toLocaleString()}`
                : ''}
              {Number(summaryData.handoversOut || 0) > 0
                ? ` · -Handover Rs ${Number(summaryData.handoversOut).toLocaleString()}`
                : ''}
              {Number(summaryData.cashTransfersOut || 0) > 0
                ? ` · -Trf Out Rs ${Number(summaryData.cashTransfersOut).toLocaleString()}`
                : ''}
              {Number(summaryData.cashPurchasesOut || 0) > 0
                ? ` · -Pur Rs ${Number(summaryData.cashPurchasesOut).toLocaleString()}`
                : ''}
              {Number(summaryData.supplierPaymentsOut || 0) > 0
                ? ` · -Sup Pay Rs ${Number(summaryData.supplierPaymentsOut).toLocaleString()}`
                : ''}
            </p>
          )}

          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">
              Counted Actual Cash (PKR) <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              required
              value={actualCashInput}
              onChange={(e) => setActualCashInput(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white font-semibold text-xs text-slate-900 focus:outline-none focus:border-orange-500"
            />
          </div>
          <div className="flex justify-between text-[11px]">
            <span className="text-slate-400">Cash Variance:</span>
            <span
              className={cn(
                'font-semibold font-mono',
                !parsedActual.valid || parsedActual.cashVar === 0 ? 'text-emerald-700' : 'text-rose-600'
              )}
            >
              {parsedActual.valid
                ? `${parsedActual.cashVar > 0 ? '+' : ''}Rs ${parsedActual.cashVar.toLocaleString()}`
                : 'Invalid amount'}
            </span>
          </div>
        </div>

        {(openingSnapshots.length > 0 || digitalAccounts.length > 0) && (
          <div className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-800">
                Digital &amp; Load Wallets (Ledger Reference)
              </span>
              <span className="text-[10px] text-slate-400 font-medium">Read-only</span>
            </div>
            <div className="space-y-1.5">
              {(openingSnapshots.length > 0
                ? openingSnapshots.map((sn) => {
                    const live = digitalAccounts.find((a) => a.id === sn.accountId);
                    return {
                      id: sn.accountId,
                      name: sn.accountName,
                      opening: Number(sn.declaredOpeningBalance || 0),
                      current: live ? Number(live.currentBalance || 0) : Number(sn.systemExpectedBalance || 0),
                    };
                  })
                : digitalAccounts.map((a) => ({
                    id: a.id,
                    name: a.name,
                    opening: null as number | null,
                    current: Number(a.currentBalance || 0),
                  }))
              ).map((w) => (
                <div
                  key={w.id}
                  className="flex items-center justify-between text-[11px] bg-slate-50 rounded-lg px-2.5 py-2 border border-slate-100"
                >
                  <span className="font-medium text-slate-700 truncate pr-2">{w.name}</span>
                  <span className="font-mono text-slate-900 shrink-0">
                    Rs {w.current.toLocaleString()}
                    {w.opening !== null ? (
                      <span className="text-[10px] text-slate-400">
                        {' '}
                        (Open Rs {w.opening.toLocaleString()})
                      </span>
                    ) : null}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {requiresVarianceReason && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-amber-900 text-xs">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
              <span>
                {exceedsTolerance
                  ? `Cash Variance Exceeds Tolerance (Rs ${SHIFT_VARIANCE_TOLERANCE}) — Supervisor Review`
                  : 'Non-Zero Cash Variance Detected — Explanation Required'}
              </span>
            </div>
            <label className="text-[11px] font-semibold text-amber-900 block">
              Variance Explanation Reason <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              minLength={3}
              placeholder="Explain shortage or excess (min 3 characters)"
              value={varianceReasonInput}
              onChange={(e) => setVarianceReasonInput(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-amber-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-amber-500"
            />
          </div>
        )}

        {!requiresVarianceReason && (
          <div className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-1">
            <label className="text-xs font-semibold text-slate-700 block">
              Closing Remarks (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g. Drawer cash verified exact match at close"
              value={varianceReasonInput}
              onChange={(e) => setVarianceReasonInput(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
            />
          </div>
        )}
      </form>
    </WorkflowPageLayout>
  );
};
