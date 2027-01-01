import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { salesApiService } from '../../services/sales/salesApiService';
import { accountApiService } from '../../services/account/accountApiService';
import { mapApiPaymentAccount } from '../../services/api/domainMappers';
import { CurrencyText } from '../../components/ui/currency-text';
import type { Counter } from '../../services/counter/counterMockService';
import { counterApiService } from '../../services/counter/counterApiService';
import type { PaymentAccount } from '../../services/account/paymentAccountMockService';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Wallet,
  Smartphone,
  Zap,
  Landmark,
  Play,
  StopCircle,
  AlertCircle,
} from 'lucide-react';

export interface SalesShiftScreenProps {
  onBackToHome?: () => void;
  onNavigateTab?: (tab: string) => void;
}

interface ShiftOpeningSnapshotRow {
  id?: string;
  accountId: string;
  accountName: string;
  accountType: string;
  systemExpectedBalance: number;
  declaredOpeningBalance: number;
  variance: number;
}

interface LiveShiftView {
  id: string;
  shiftNo: string;
  userId: string;
  branchId: string;
  counterId: string;
  counterName: string;
  openedAt: string;
  status: string;
  openingCash: number;
  openingSnapshots: ShiftOpeningSnapshotRow[];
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

function accountTypeIcon(type: string) {
  if (type === 'JAZZCASH') return <Wallet className="h-3.5 w-3.5 text-red-600 shrink-0" />;
  if (type === 'EASYPAISA') return <Smartphone className="h-3.5 w-3.5 text-emerald-600 shrink-0" />;
  if (type === 'LOAD_WALLET') return <Zap className="h-3.5 w-3.5 text-amber-600 shrink-0" />;
  return <Landmark className="h-3.5 w-3.5 text-blue-600 shrink-0" />;
}

export const SalesShiftScreen: React.FC<SalesShiftScreenProps> = ({ onNavigateTab }) => {
  const { session } = useAuth();
  const { currentBranch } = useBranch();
  const userId = session?.user.id || '';
  const branchId = session?.assignedBranch || '';
  const branchName = currentBranch?.name || 'Selected Branch';

  const [activeShift, setActiveShift] = useState<LiveShiftView | undefined>(undefined);
  const [counters, setCounters] = useState<Counter[]>([]);
  const [assignedAccounts, setAssignedAccounts] = useState<PaymentAccount[]>([]);
  const [selectedCounterId, setSelectedCounterId] = useState<string>('');
  const [openingCashInput, setOpeningCashInput] = useState<string>('0');
  const [declaredOpeningByAccountId, setDeclaredOpeningByAccountId] = useState<Record<string, string>>({});
  const [showStartConfirmModal, setShowStartConfirmModal] = useState<boolean>(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [reloadTick, setReloadTick] = useState<number>(0);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const digitalAccounts = useMemo(
    () => assignedAccounts.filter((a) => a.type !== 'PHYSICAL_CASH'),
    [assignedAccounts]
  );

  const physicalCashBalance = useMemo(
    () =>
      assignedAccounts
        .filter((a) => a.type === 'PHYSICAL_CASH')
        .reduce((sum, a) => sum + Number(a.currentBalance || 0), 0),
    [assignedAccounts]
  );

  useEffect(() => {
    if (!branchId || !userId) {
      setIsLoading(false);
      setLoadError(null);
      return;
    }
    let mounted = true;
    setIsLoading(true);
    setLoadError(null);
    Promise.all([
      salesApiService.getActiveShift(branchId),
      accountApiService.listAccounts(branchId),
      counterApiService.listCounters({ branchId, status: 'ACTIVE' }),
    ])
      .then(([shiftRes, accRes, counterRes]) => {
        if (!mounted) return;
        if (counterRes?.counters) {
          const mappedCounters: Counter[] = counterRes.counters.map((c) => ({
            id: c.id,
            name: c.name,
            code: c.code,
            branchId: c.branchId,
            branchName: c.branchName || branchName || '',
            assignedCashierId: c.assignedCashierId || undefined,
            assignedCashierName: c.assignedCashierName || undefined,
            status: c.status,
            notes: c.notes || undefined,
            createdAt: c.createdAt,
          }));
          setCounters(mappedCounters);
          const preferred =
            mappedCounters.find((c) => c.assignedCashierId === userId) || mappedCounters[0];
          if (preferred) {
            setSelectedCounterId((prev) =>
              prev && mappedCounters.some((c) => c.id === prev) ? prev : preferred.id
            );
          } else {
            setSelectedCounterId('');
          }
        } else {
          setCounters([]);
          setSelectedCounterId('');
        }
        if (shiftRes?.shift) {
          setActiveShift({
            id: shiftRes.shift.id,
            shiftNo: shiftRes.shift.shiftNo || shiftRes.shift.id,
            userId: shiftRes.shift.userId,
            branchId: shiftRes.shift.branchId,
            counterId: shiftRes.shift.counterId || '',
            counterName: shiftRes.shift.counterName || 'Counter',
            openedAt: shiftRes.shift.openedAt || '',
            status: shiftRes.shift.status,
            openingCash: Number(shiftRes.shift.openingCash || 0),
            openingSnapshots: Array.isArray(shiftRes.shift.openingSnapshots)
              ? shiftRes.shift.openingSnapshots
              : [],
          });
        } else {
          setActiveShift(undefined);
        }
        if (accRes?.accounts) {
          const mapped = accRes.accounts
            .filter(
              (a) =>
                a.status === 'ACTIVE' &&
                !a.isManagementVault &&
                a.custodyTier !== 'MANAGEMENT_SAFE' &&
                (a.assignedUserIds || []).includes(userId)
            )
            .map((a) => mapApiPaymentAccount(a));
          setAssignedAccounts(mapped);
          setDeclaredOpeningByAccountId((prev) => {
            const next: Record<string, string> = {};
            for (const a of mapped) {
              if (a.type === 'PHYSICAL_CASH') continue;
              next[a.id] = prev[a.id] !== undefined ? prev[a.id] : String(Number(a.currentBalance || 0));
            }
            return next;
          });
        }
      })
      .catch((err: any) => {
        if (!mounted) return;
        setLoadError(err?.message || 'Unable to load shift, counter, or account data from server.');
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [branchId, userId, branchName, reloadTick]);

  const selectedCounter = useMemo(
    () => counters.find((c) => c.id === selectedCounterId) || counters[0],
    [counters, selectedCounterId]
  );

  const parsedOpeningBalances = useMemo(() => {
    const rows: Array<{
      account: PaymentAccount;
      declared: number;
      expected: number;
      variance: number;
      valid: boolean;
    }> = [];
    for (const acc of digitalAccounts) {
      const raw = (declaredOpeningByAccountId[acc.id] ?? '').trim();
      const num = Number(raw);
      const valid = raw !== '' && Number.isFinite(num) && num >= 0;
      const expected = Number(acc.currentBalance || 0);
      rows.push({
        account: acc,
        declared: valid ? Math.round(num * 100) / 100 : 0,
        expected,
        variance: valid ? Math.round((num - expected) * 100) / 100 : 0,
        valid,
      });
    }
    return rows;
  }, [digitalAccounts, declaredOpeningByAccountId]);

  const handleOpenCloseFlow = () => {
    if (!activeShift) return;
    if (onNavigateTab) {
      onNavigateTab('shift/close');
    } else if (typeof window !== 'undefined') {
      window.location.hash = '#/sales/shift/close';
    }
  };

  const handleOpenConfirmModal = () => {
    setStartError(null);
    if (!selectedCounter) {
      setStartError('Please select an active register counter before starting your shift.');
      return;
    }
    const cashNum = Number(openingCashInput);
    if (openingCashInput.trim() === '' || !Number.isFinite(cashNum) || cashNum < 0) {
      setStartError('Opening physical till cash must be a non-negative number.');
      return;
    }
    const invalidDigital = parsedOpeningBalances.find((row) => !row.valid);
    if (invalidDigital) {
      setStartError(`Enter a valid non-negative opening balance for ${invalidDigital.account.name}.`);
      return;
    }
    setShowStartConfirmModal(true);
  };

  const handleConfirmStartShift = async () => {
    if (submitting) return;
    setStartError(null);
    if (!selectedCounter) {
      setStartError('Please select an active register counter before starting your shift.');
      setShowStartConfirmModal(false);
      return;
    }
    const openCash = Number(openingCashInput);
    if (!Number.isFinite(openCash) || openCash < 0) {
      setStartError('Opening physical till cash must be a non-negative number.');
      setShowStartConfirmModal(false);
      return;
    }

    setSubmitting(true);
    try {
      const res = await salesApiService.startShift({
        branchId,
        counterId: selectedCounter.id,
        counterName: selectedCounter.name,
        openingCash: Math.round(openCash * 100) / 100,
        openingBalances: parsedOpeningBalances.map((row) => ({
          accountId: row.account.id,
          declaredOpeningBalance: row.declared,
        })),
      });
      if (!res?.shift) {
        setStartError('Failed to start shift on server.');
        setShowStartConfirmModal(false);
        return;
      }
      setActiveShift({
        id: res.shift.id,
        shiftNo: res.shift.shiftNo || res.shift.id,
        userId: res.shift.userId,
        branchId: res.shift.branchId,
        counterId: res.shift.counterId || selectedCounter.id,
        counterName: res.shift.counterName || selectedCounter.name,
        openedAt: res.shift.openedAt || '',
        status: res.shift.status,
        openingCash: Number(res.shift.openingCash || 0),
        openingSnapshots: Array.isArray(res.shift.openingSnapshots)
          ? res.shift.openingSnapshots
          : [],
      });
      setShowStartConfirmModal(false);
    } catch (err: any) {
      setStartError(err?.message || 'Failed to start shift.');
      setShowStartConfirmModal(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 leading-tight">
          {activeShift ? 'My Counter Shift' : 'Start Counter Shift'}
        </h2>
        <p className="text-xs text-slate-500">
          {activeShift
            ? 'Active register session, drawer custody, and closing reconciliation'
            : 'Capture opening physical cash and assigned digital wallet snapshots'}
        </p>
      </div>

      {!branchId && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium flex items-start gap-2 shadow-2xs">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
          <span>No branch is assigned to your user account. Contact your Admin or Super Admin to assign a branch before starting a shift.</span>
        </div>
      )}

      {loadError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium flex items-center justify-between gap-2 shadow-2xs">
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => setReloadTick((t) => t + 1)}
            disabled={isLoading}
            className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold shrink-0 cursor-pointer disabled:opacity-50"
          >
            {isLoading ? 'Retrying...' : 'Retry'}
          </button>
        </div>
      )}

      {!activeShift ? (
        <div className="space-y-4">
          {startError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium flex items-start gap-2 shadow-2xs">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{startError}</span>
            </div>
          )}

          <div className="p-5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <span className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
                Terminal Authorization
              </span>
              <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                Shift Not Started
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span className="text-slate-400">Operator:</span>
                <strong className="text-slate-900 font-semibold">{session?.user.fullName}</strong>
              </div>
              <div className="flex justify-between text-slate-600">
                <span className="text-slate-400">Branch:</span>
                <strong className="text-slate-900 font-semibold">{branchName}</strong>
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Select Active Register Counter <span className="text-red-500">*</span>
              </label>
              <select
                value={selectedCounterId}
                onChange={(e) => setSelectedCounterId(e.target.value)}
                disabled={!branchId || isLoading || Boolean(loadError) || counters.length === 0}
                className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:border-orange-500 disabled:bg-slate-50 disabled:text-slate-500"
              >
                {!branchId ? (
                  <option value="">No branch assigned to user</option>
                ) : isLoading ? (
                  <option value="">Loading active counters...</option>
                ) : loadError ? (
                  <option value="">Unable to load counters (retry above)</option>
                ) : counters.length === 0 ? (
                  <option value="">No active counters available</option>
                ) : (
                  counters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))
                )}
              </select>
              {branchId && !isLoading && !loadError && counters.length === 0 && (
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-1.5">
                  No active register counters are configured for {branchName}. Ask your Admin or Super Admin to create or activate a counter in Shifts → Counters before starting a shift.
                </p>
              )}
            </div>

            <div className="pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700">
                  Opening Physical Till Cash (PKR) <span className="text-red-500">*</span>
                </label>
                <span className="text-[10px] text-slate-500 font-mono">
                  Ledger: Rs {physicalCashBalance.toLocaleString()}
                </span>
              </div>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                placeholder="e.g. 5000"
                value={openingCashInput}
                onChange={(e) => setOpeningCashInput(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
              />
              <p className="text-[10px] text-slate-400 mt-1">
                Count physical notes and coins in the drawer. Stored separately from ledger custody balances.
              </p>
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-3">
              <span className="text-xs font-semibold text-slate-800 uppercase tracking-wide block">
                Assigned Digital &amp; Load Wallet Snapshots
              </span>
              {digitalAccounts.length === 0 ? (
                <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  No digital or Easy Load wallets are currently assigned to your user.
                </p>
              ) : (
                <>
                  <p className="text-[11px] text-slate-500">
                    Declared balances are saved as immutable opening snapshots for this shift without altering account ledgers:
                  </p>
                  <div className="space-y-2.5">
                    {parsedOpeningBalances.map(({ account, expected, variance, valid }) => (
                      <div
                        key={account.id}
                        className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/50 space-y-1.5"
                      >
                        <label className="text-[11px] font-semibold text-slate-700 flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 min-w-0 truncate">
                            {accountTypeIcon(account.type)}
                            <span className="truncate">{account.name}</span>
                          </span>
                          <span className="text-[10px] text-slate-500 font-mono shrink-0">
                            Ledger: Rs {expected.toLocaleString()}
                          </span>
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={declaredOpeningByAccountId[account.id] ?? ''}
                          onChange={(e) =>
                            setDeclaredOpeningByAccountId((prev) => ({
                              ...prev,
                              [account.id]: e.target.value,
                            }))
                          }
                          aria-label={`Declared opening balance for ${account.name}`}
                          className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:border-orange-500"
                        />
                        {valid && variance !== 0 && (
                          <p className="text-[10px] font-mono text-amber-700">
                            Opening snapshot variance: {variance > 0 ? '+' : ''}Rs {variance.toLocaleString()}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={handleOpenConfirmModal}
              disabled={!branchId || isLoading || Boolean(loadError) || counters.length === 0}
              className="w-full h-12 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer mt-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Start Counter Shift</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="p-5 rounded-xl bg-white border border-emerald-200/90 shadow-2xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <span className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
                Terminal Register Live
              </span>
              <StatusBadge status={activeShift.status} size="md" />
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span className="text-slate-400">Shift Reference:</span>
                <strong className="text-slate-900 font-mono">{activeShift.shiftNo}</strong>
              </div>
              <div className="flex justify-between text-slate-600">
                <span className="text-slate-400">Counter Desk:</span>
                <strong className="text-slate-900 font-semibold">{activeShift.counterName}</strong>
              </div>
              <div className="flex justify-between text-slate-600">
                <span className="text-slate-400">Started At:</span>
                <span className="text-slate-800 font-medium">{formatDateTime(activeShift.openedAt)}</span>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
                  Opening Snapshots &amp; Live Custody
                </span>
                <span className="text-[10px] bg-slate-100 text-slate-500 px-2 py-0.5 rounded font-mono font-semibold">
                  PostgreSQL Live
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] text-slate-400 block font-semibold">Physical Cash Till</span>
                  <CurrencyText amount={physicalCashBalance} size="md" className="font-semibold text-slate-900 mt-0.5" />
                  <span className="text-[9px] text-slate-500 block mt-0.5">
                    Shift Opening: Rs {Number(activeShift.openingCash || 0).toLocaleString()}
                  </span>
                </div>

                {activeShift.openingSnapshots.length > 0 ? (
                  activeShift.openingSnapshots.map((sn) => {
                    const liveAcc = assignedAccounts.find((a) => a.id === sn.accountId);
                    const liveBalance = liveAcc ? Number(liveAcc.currentBalance || 0) : Number(sn.systemExpectedBalance || 0);
                    return (
                      <div key={sn.accountId} className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="text-[10px] text-slate-400 block font-semibold truncate">
                          {sn.accountName}
                        </span>
                        <CurrencyText amount={liveBalance} size="md" className="font-semibold text-slate-900 mt-0.5" />
                        <span className="text-[9px] text-slate-500 block mt-0.5">
                          Opening: Rs {Number(sn.declaredOpeningBalance || 0).toLocaleString()}
                          {Number(sn.variance || 0) !== 0
                            ? ` (var ${Number(sn.variance) > 0 ? '+' : ''}Rs ${Number(sn.variance).toLocaleString()})`
                            : ''}
                        </span>
                      </div>
                    );
                  })
                ) : (
                  digitalAccounts.map((acc) => (
                    <div key={acc.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="text-[10px] text-slate-400 block font-semibold truncate">
                        {acc.name}
                      </span>
                      <CurrencyText
                        amount={Number(acc.currentBalance || 0)}
                        size="md"
                        className="font-semibold text-slate-900 mt-0.5"
                      />
                      <span className="text-[9px] text-slate-400 block mt-0.5">Live ledger balance</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onNavigateTab?.('my-balance')}
                className="h-11 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <Wallet className="h-4 w-4" />
                <span>View My Balance</span>
              </button>

              <button
                type="button"
                onClick={handleOpenCloseFlow}
                className="h-11 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-98 text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
              >
                <StopCircle className="h-4 w-4" />
                <span>Close Shift</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {showStartConfirmModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-xl p-5 shadow-md border border-slate-200 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Confirm Start Shift</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Verify your opening balance snapshots before opening the register:
              </p>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs text-slate-700">
              <div className="flex justify-between gap-2">
                <span>Branch &amp; Counter:</span>
                <strong className="text-slate-900 text-right">
                  {branchName} · {selectedCounter?.name}
                </strong>
              </div>
              <div className="flex justify-between gap-2">
                <span>Opening Cash:</span>
                <strong className="text-slate-900 font-mono">
                  Rs {Number(openingCashInput || 0).toLocaleString()}
                </strong>
              </div>
              {parsedOpeningBalances.map(({ account, declared, expected, variance }) => (
                <div key={account.id} className="flex justify-between gap-2">
                  <span className="truncate">{account.name}:</span>
                  <strong className="text-slate-900 font-mono shrink-0">
                    Rs {declared.toLocaleString()}
                    {variance !== 0 ? ` (sys ${expected.toLocaleString()})` : ''}
                  </strong>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowStartConfirmModal(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-semibold text-xs hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                Review
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmStartShift}
                className="px-4 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs shadow-xs cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Opening...' : 'Confirm & Open'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
