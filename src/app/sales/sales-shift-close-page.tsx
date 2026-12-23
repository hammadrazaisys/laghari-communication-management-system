import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, StopCircle } from 'lucide-react';
import { useAuth } from '../../store/authContext';
import { shiftApiService } from '../../services/shift/shiftApiService';
import { salesApiService } from '../../services/sales/salesApiService';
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
  const userId = session?.user.id || 'usr-sales-001';
  const branchId = session?.assignedBranch || currentBranch?.id || '';
  const branchName = currentBranch?.name || 'Selected Branch';

  const [activeShift, setActiveShift] = useState<any | null>(null);
  const [expectedCashAmount, setExpectedCashAmount] = useState<number>(0);
  const [loadingShift, setLoadingShift] = useState<boolean>(true);
  const [actualCashInput, setActualCashInput] = useState<string>('');
  const [actualJazzCashInput, setActualJazzCashInput] = useState<string>('0');
  const [actualEasyPaisaInput, setActualEasyPaisaInput] = useState<string>('0');
  const [actualLoadWalletInput, setActualLoadWalletInput] = useState<string>('0');

  useEffect(() => {
    let active = true;
    setLoadingShift(true);
    salesApiService
      .getActiveShift(branchId && branchId !== 'ALL' ? branchId : undefined)
      .then(async (res) => {
        if (!active) return;
        const sh = res?.shift || null;
        setActiveShift(sh);
        if (sh) {
          try {
            const sum = await shiftApiService.getShiftSummary(sh.id);
            if (!active) return;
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
  const [varianceReasonInput, setVarianceReasonInput] = useState<string>('');
  const [closeNotesInput, setCloseNotesInput] = useState<string>('');
  const [closeError, setCloseError] = useState<string | null>(null);

  const closeVariances = useMemo(() => {
  if (!activeShift) {
      return { cashVar: 0, jcVar: 0, epVar: 0, loadVar: 0, totalVar: 0 };
    }
    const actCash = Number(actualCashInput) || 0;
    const actJc = Number(actualJazzCashInput) || 0;
    const actEp = Number(actualEasyPaisaInput) || 0;
    const actLoad = Number(actualLoadWalletInput) || 0;

    const expJc = Number(activeShift.expectedBalances?.jazzCash ?? 0);
    const expEp = Number(activeShift.expectedBalances?.easyPaisa ?? 0);
    const expLoad = Number(activeShift.expectedBalances?.loadWallet ?? 0);
    const cashVar = actCash - expectedCashAmount;
    const jcVar = actJc - expJc;
    const epVar = actEp - expEp;
    const loadVar = actLoad - expLoad;
    const totalVar = Math.abs(cashVar) + Math.abs(jcVar) + Math.abs(epVar) + Math.abs(loadVar);

    return { cashVar, jcVar, epVar, loadVar, totalVar };
  }, [
    activeShift,
    expectedCashAmount,
    actualCashInput,
    actualJazzCashInput,
    actualEasyPaisaInput,
    actualLoadWalletInput,
  ]);

  const handleConfirmCloseShift = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeShift) return;
    setCloseError(null);

    const actCash = Math.max(0, Number(actualCashInput) || 0);
    try {
      await shiftApiService.closeShift({
        shiftId: activeShift.id,
        branchId: activeShift.branchId || session?.assignedBranch || '',
        actualCash: actCash,
        varianceReason: varianceReasonInput.trim() || closeNotesInput.trim() || undefined,
      });
      if (onSuccess) onSuccess();
      else onBack();
    } catch (err: any) {
      setCloseError(err?.message || 'Failed to submit shift closing.');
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

  return (
    <WorkflowPageLayout
      title="Close Shift Reconciliation"
      subtitle={`${activeShift.id} · ${activeShift.counterName || 'Counter'}`}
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
            className="flex-1 h-10 text-xs font-semibold border-stone-300 text-stone-700"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => handleConfirmCloseShift()}
            className="flex-[1.5] h-10 text-xs font-semibold"
          >
            Submit Shift Closing
          </Button>
        </>
      }
    >
      <p className="text-xs text-slate-600 leading-relaxed">
        Count actual physical cash and SIM/wallet balances. System expected balances are read-only
        to enforce tamper-proof custody variance auditing.
      </p>

      {closeError && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium flex items-start gap-2 shadow-2xs">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{closeError}</span>
        </div>
      )}

      <form onSubmit={handleConfirmCloseShift} className="space-y-3.5 text-xs">
        {/* 1. Physical Till Cash */}
        <div className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2">
          <div className="flex items-center justify-between font-semibold text-slate-800 gap-2">
            <span>1. Physical Cash Till</span>
            <span className="text-[11px] text-slate-500 font-normal">
              Expected:{' '}
              <strong className="text-slate-900 font-mono">
                Rs {expectedCashAmount.toLocaleString()}
              </strong>
            </span>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">
              Counted Actual Cash (PKR)
            </label>
            <input
              type="number"
              min="0"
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
                closeVariances.cashVar === 0 ? 'text-emerald-700' : 'text-rose-600'
              )}
            >
              {closeVariances.cashVar > 0 ? '+' : ''}Rs {closeVariances.cashVar.toLocaleString()}
            </span>
          </div>
        </div>

        {/* 2. JazzCash */}
        <div className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2">
          <div className="flex items-center justify-between font-semibold text-slate-800 gap-2">
            <span>2. JazzCash Merchant SIM</span>
            <span className="text-[11px] text-slate-500 font-normal">
              Expected:{' '}
              <strong className="text-slate-900 font-mono">
                Rs {Number(activeShift.expectedBalances?.jazzCash ?? 0).toLocaleString()}
              </strong>
            </span>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">
              Actual Phone Balance (PKR)
            </label>
            <input
              type="number"
              min="0"
              required
              value={actualJazzCashInput}
              onChange={(e) => setActualJazzCashInput(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white font-semibold text-xs text-slate-900 focus:outline-none focus:border-orange-500"
            />
          </div>
          <div className="flex justify-between text-[11px]">
            <span className="text-slate-400">JazzCash Variance:</span>
            <span
              className={cn(
                'font-semibold font-mono',
                closeVariances.jcVar === 0 ? 'text-emerald-700' : 'text-rose-600'
              )}
            >
              {closeVariances.jcVar > 0 ? '+' : ''}Rs {closeVariances.jcVar.toLocaleString()}
            </span>
          </div>
        </div>

        {/* 3. Easypaisa */}
        <div className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2">
          <div className="flex items-center justify-between font-semibold text-slate-800 gap-2">
            <span>3. Easypaisa Float Wallet</span>
            <span className="text-[11px] text-slate-500 font-normal">
              Expected:{' '}
              <strong className="text-slate-900 font-mono">
                Rs {Number(activeShift.expectedBalances?.easyPaisa ?? 0).toLocaleString()}
              </strong>
            </span>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">
              Actual Phone Balance (PKR)
            </label>
            <input
              type="number"
              min="0"
              required
              value={actualEasyPaisaInput}
              onChange={(e) => setActualEasyPaisaInput(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white font-semibold text-xs text-slate-900 focus:outline-none focus:border-orange-500"
            />
          </div>
          <div className="flex justify-between text-[11px]">
            <span className="text-slate-400">Easypaisa Variance:</span>
            <span
              className={cn(
                'font-semibold font-mono',
                closeVariances.epVar === 0 ? 'text-emerald-700' : 'text-rose-600'
              )}
            >
              {closeVariances.epVar > 0 ? '+' : ''}Rs {closeVariances.epVar.toLocaleString()}
            </span>
          </div>
        </div>

        {/* 4. Load Wallet */}
        <div className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2">
          <div className="flex items-center justify-between font-semibold text-slate-800 gap-2">
            <span>4. Easy Load Balance Pool</span>
            <span className="text-[11px] text-slate-500 font-normal">
              Expected:{' '}
              <strong className="text-slate-900 font-mono">
                Rs {Number(activeShift.expectedBalances?.loadWallet ?? 0).toLocaleString()}
              </strong>
            </span>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">
              Actual Load Balance (PKR)
            </label>
            <input
              type="number"
              min="0"
              required
              value={actualLoadWalletInput}
              onChange={(e) => setActualLoadWalletInput(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white font-semibold text-xs text-slate-900 focus:outline-none focus:border-orange-500"
            />
          </div>
          <div className="flex justify-between text-[11px]">
            <span className="text-slate-400">Load Variance:</span>
            <span
              className={cn(
                'font-semibold font-mono',
                closeVariances.loadVar === 0 ? 'text-emerald-700' : 'text-rose-600'
              )}
            >
              {closeVariances.loadVar > 0 ? '+' : ''}Rs {closeVariances.loadVar.toLocaleString()}
            </span>
          </div>
        </div>

        {/* VARIANCE EXPLANATION RULE */}
        {closeVariances.totalVar > SHIFT_VARIANCE_TOLERANCE && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-amber-900 text-xs">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
              <span>Variance Exceeds Tolerance Threshold (Rs {SHIFT_VARIANCE_TOLERANCE})</span>
            </div>
            <label className="text-[11px] font-semibold text-amber-900 block">
              Variance Explanation Reason <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Uncredited customer cash-out reversal pending bank clearing"
              value={varianceReasonInput}
              onChange={(e) => setVarianceReasonInput(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-amber-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-amber-500"
            />
          </div>
        )}

        <div className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-1">
          <label className="text-xs font-semibold text-slate-700 block">
            Closing Remarks (Optional)
          </label>
          <input
            type="text"
            placeholder="e.g. Drawer cash handed over to supervisor safe"
            value={closeNotesInput}
            onChange={(e) => setCloseNotesInput(e.target.value)}
            className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
          />
        </div>
      </form>
    </WorkflowPageLayout>
  );
};
