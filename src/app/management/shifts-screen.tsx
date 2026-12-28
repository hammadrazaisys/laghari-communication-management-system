import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { shiftApiService } from '../../services/shift/shiftApiService';
import { salesApiService } from '../../services/sales/salesApiService';
import { counterApiService } from '../../services/counter/counterApiService';
import { Badge } from '../../components/ui/badge';
import { useToast } from '../../components/ui/toast';
import { Clock, Plus, Building2, User, ArrowLeft, AlertCircle, RefreshCw, Layers } from 'lucide-react';
import { cn } from '../../utils/cn';

interface ShiftSessionRow {
  id: string;
  shiftNo: string;
  userId: string;
  userName?: string | null;
  userRole?: string | null;
  branchId: string;
  branchName?: string | null;
  branchCode?: string | null;
  counterId?: string | null;
  counterName: string;
  openingCash: number;
  status: 'ACTIVE' | 'CLOSED';
  openedAt: string;
  closedAt?: string | null;
  openingSnapshots?: Array<{
    accountId: string;
    accountName: string;
    accountType: string;
    systemExpectedBalance: number;
    declaredOpeningBalance: number;
    variance: number;
  }>;
  closingSnapshot?: {
    expectedCash: number;
    actualCash: number;
    variance: number;
    varianceReason?: string | null;
    closedById: string;
    closedByName?: string | null;
    closedAt: string;
  } | null;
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

export const ShiftsScreen: React.FC = () => {
  const { session } = useAuth();
  const toast = useToast();
  const { branches, currentBranch, currentBranchId } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';

  const scopedBranchId = isSuperAdmin ? currentBranchId : session?.assignedBranch || '';

  const [shifts, setShifts] = useState<ShiftSessionRow[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'open'>('list');

  // Open Shift form (honest operational session for signed-in operator)
  const [branchId, setBranchId] = useState(() =>
    isSuperAdmin
      ? currentBranchId !== 'ALL'
        ? currentBranchId
        : branches[0]?.id || ''
      : session?.assignedBranch || ''
  );
  const [counters, setCounters] = useState<Array<{ id: string; name: string; code: string }>>([]);
  const [counterId, setCounterId] = useState<string>('');
  const [openingCashInput, setOpeningCashInput] = useState<string>('0');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const refreshShifts = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await shiftApiService.listShifts({
        branchId: scopedBranchId && scopedBranchId !== 'ALL' ? scopedBranchId : undefined,
      });
      setShifts(Array.isArray(res?.shifts) ? res.shifts : []);
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to load shift sessions.');
      setShifts([]);
    } finally {
      setIsLoading(false);
    }
  }, [scopedBranchId]);

  useEffect(() => {
    refreshShifts();
  }, [refreshShifts]);

  useEffect(() => {
    if (viewMode !== 'open' || !branchId || branchId === 'ALL') {
      setCounters([]);
      setCounterId('');
      return;
    }
    let mounted = true;
    counterApiService
      .listCounters({ branchId, status: 'ACTIVE' })
      .then((res) => {
        if (!mounted) return;
        const rows = (res.counters || []).map((c) => ({ id: c.id, name: c.name, code: c.code }));
        setCounters(rows);
        setCounterId((prev) => (prev && rows.some((r) => r.id === prev) ? prev : rows[0]?.id || ''));
      })
      .catch(() => {
        if (mounted) setCounters([]);
      });
    return () => {
      mounted = false;
    };
  }, [viewMode, branchId]);

  const handleOpenStartForm = () => {
    const defaultBranch = isSuperAdmin
      ? currentBranchId !== 'ALL'
        ? currentBranchId
        : branches[0]?.id || ''
      : session?.assignedBranch || '';
    setBranchId(defaultBranch);
    setOpeningCashInput('0');
    setFormError(null);
    setViewMode('open');
  };

  const handleStartShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    if (!branchId || branchId === 'ALL') {
      setFormError('Please select a concrete branch.');
      return;
    }
    const targetCounter = counters.find((c) => c.id === counterId);
    if (!targetCounter) {
      setFormError('No active Counter exists in this branch yet. Add a counter first.');
      return;
    }
    const openCash = Number(openingCashInput);
    if (openingCashInput.trim() === '' || !Number.isFinite(openCash) || openCash < 0) {
      setFormError('Opening cash must be a non-negative number.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await salesApiService.startShift({
        branchId,
        counterId: targetCounter.id,
        counterName: targetCounter.name,
        openingCash: Math.round(openCash * 100) / 100,
      });
      toast.success(`Shift ${res?.shift?.shiftNo || ''} opened successfully.`);
      await refreshShifts();
      setViewMode('list');
    } catch (err: any) {
      setFormError(err?.message || 'Could not start shift.');
    } finally {
      setSubmitting(false);
    }
  };

  if (viewMode === 'open') {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className="p-1.5 -ml-1 text-slate-600 hover:text-slate-900 active:bg-slate-100 rounded-lg cursor-pointer"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h2 className="text-lg font-semibold text-slate-900 leading-tight">Open Counter Shift</h2>
            <p className="text-xs text-slate-500">
              Starts a live operational shift session for {session?.user.fullName || 'current user'}
            </p>
          </div>
        </div>

        <form onSubmit={handleStartShift} className="space-y-3.5">
          <div className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3.5">
            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Branch <span className="text-rose-500">*</span>
              </label>
              {isSuperAdmin ? (
                <select
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                >
                  <option value="">Select Branch</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="h-11 px-3.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center text-xs text-slate-700 font-medium">
                  {currentBranch?.name || 'Assigned Branch'}
                </div>
              )}
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Active Counter <span className="text-rose-500">*</span>
              </label>
              <select
                value={counterId}
                onChange={(e) => setCounterId(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
              >
                {counters.length === 0 ? (
                  <option value="">No active counters in selected branch</option>
                ) : (
                  counters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Opening Physical Cash (PKR) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={openingCashInput}
                onChange={(e) => setOpeningCashInput(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
              />
            </div>

            <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              Note: Opening a shift from this screen creates a live register session under your
              signed-in account. Closed shifts are immutable and cannot be re-activated.
            </p>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs shadow-xs cursor-pointer disabled:opacity-50"
          >
            {submitting ? 'Opening Shift...' : 'Open Shift'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 leading-tight">Shift Sessions</h2>
          <p className="text-xs text-slate-500">
            {isSuperAdmin
              ? 'Operational cashier shifts and closing reconciliations across branches'
              : `Operational shift sessions for ${currentBranch?.name || 'Assigned Branch'}`}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={refreshShifts}
            disabled={isLoading}
            aria-label="Refresh shift sessions"
            className="h-10 w-10 rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-slate-900 flex items-center justify-center cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={cn('h-4 w-4', isLoading && 'animate-spin')} />
          </button>
          <button
            type="button"
            onClick={handleOpenStartForm}
            className="h-10 px-3.5 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-semibold text-xs flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Open Shift</span>
          </button>
        </div>
      </div>

      {loadError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{loadError}</span>
        </div>
      )}

      {isLoading ? (
        <div className="p-8 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center text-xs text-slate-400">
          Loading shift sessions from PostgreSQL...
        </div>
      ) : shifts.length === 0 ? (
        <div className="p-8 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center flex flex-col items-center justify-center">
          <Clock className="h-8 w-8 text-slate-300 mb-2" />
          <h4 className="text-xs font-semibold text-slate-800">No shift sessions recorded</h4>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Shifts opened by cashiers or managers appear here with opening and closing snapshots.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {shifts.map((shift) => {
            const isActive = shift.status === 'ACTIVE';
            const snap = shift.closingSnapshot;
            const varianceNum = snap ? Number(snap.variance || 0) : 0;

            return (
              <div
                key={shift.id}
                className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={cn(
                        'h-10 w-10 rounded-xl border flex items-center justify-center shrink-0',
                        isActive
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                          : 'bg-slate-50 border-slate-200 text-slate-500'
                      )}
                    >
                      <Clock className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-mono font-semibold text-slate-900 leading-tight truncate">
                        {shift.shiftNo}
                      </h3>
                      <p className="text-xs text-slate-600 font-medium mt-0.5 flex items-center gap-1 flex-wrap">
                        <Layers className="h-3 w-3 text-slate-400 shrink-0" />
                        <span>{shift.counterName}</span>
                        <span className="text-slate-300">·</span>
                        <span>Opened {formatDateTime(shift.openedAt)}</span>
                      </p>
                      {!isActive && shift.closedAt && (
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Closed {formatDateTime(shift.closedAt)}
                          {snap?.closedByName && snap.closedById !== shift.userId
                            ? ` · By ${snap.closedByName}`
                            : ''}
                        </p>
                      )}
                    </div>
                  </div>

                  <Badge variant={isActive ? 'success' : 'default'} size="sm">
                    {isActive ? 'ACTIVE' : 'CLOSED'}
                  </Badge>
                </div>

                <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="h-3.5 w-3.5 text-slate-400" />
                    <span>
                      {shift.branchName || shift.branchId}
                      {shift.branchCode ? ` (${shift.branchCode})` : ''}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <User className="h-3.5 w-3.5 text-slate-400" />
                    <span>
                      Cashier: <strong className="text-slate-900">{shift.userName || 'Unknown User'}</strong>
                    </span>
                  </span>
                </div>

                <div
                  className={cn(
                    'grid gap-1.5 text-[11px] bg-slate-50 rounded-lg px-2.5 py-2 border border-slate-100 tabular-nums',
                    snap ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-1'
                  )}
                >
                  <div>
                    <span className="text-slate-400 block text-[9.5px]">Opening Cash</span>
                    <strong className="font-mono text-slate-900">
                      Rs {Number(shift.openingCash || 0).toLocaleString()}
                    </strong>
                  </div>
                  {snap && (
                    <>
                      <div>
                        <span className="text-slate-400 block text-[9.5px]">Expected Cash</span>
                        <strong className="font-mono text-slate-800">
                          Rs {Number(snap.expectedCash || 0).toLocaleString()}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[9.5px]">Counted Cash</span>
                        <strong className="font-mono text-slate-900">
                          Rs {Number(snap.actualCash || 0).toLocaleString()}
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
                    </>
                  )}
                </div>

                {snap?.varianceReason && (
                  <p className="text-[10.5px] text-slate-600 italic bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-100">
                    Closing Remarks / Variance Reason: {snap.varianceReason}
                  </p>
                )}

                {Array.isArray(shift.openingSnapshots) && shift.openingSnapshots.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {shift.openingSnapshots.map((os) => (
                      <span
                        key={os.accountId}
                        className="text-[10px] font-mono bg-blue-50 text-blue-800 border border-blue-200 px-2 py-0.5 rounded-md"
                      >
                        {os.accountName}: Rs {Number(os.declaredOpeningBalance || 0).toLocaleString()}
                        {Number(os.variance || 0) !== 0
                          ? ` (var ${Number(os.variance) > 0 ? '+' : ''}Rs ${Number(os.variance).toLocaleString()})`
                          : ''}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
