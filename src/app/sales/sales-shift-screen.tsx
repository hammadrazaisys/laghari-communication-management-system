import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { salesApiService } from '../../services/sales/salesApiService';
import { accountApiService } from '../../services/account/accountApiService';
import { mapApiPaymentAccount } from '../../services/api/domainMappers';
import { CurrencyText } from '../../components/ui/currency-text';
import {
  shiftMockService,
  ShiftRecord,
  SHIFT_VARIANCE_TOLERANCE,
} from '../../services/shift/shiftMockService';
import { counterApiService } from '../../services/counter/counterApiService';
import { Counter } from '../../services/counter/counterMockService';
import { paymentAccountMockService, PaymentAccount } from '../../services/account/paymentAccountMockService';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Clock,
  Building2,
  Lock,
  Wallet,
  Smartphone,
  Zap,
  Play,
  StopCircle,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Banknote,
  Info,
  Layers,
  ArrowRight,
  ShieldCheck,
  RotateCcw,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface SalesShiftScreenProps {
  onBackToHome?: () => void;
  onNavigateTab?: (tab: string) => void;
}

export const SalesShiftScreen: React.FC<SalesShiftScreenProps> = ({ onNavigateTab }) => {
  const { session } = useAuth();
  const { currentBranch } = useBranch();
  const userId = session?.user.id || 'usr-sales-001';
  const branchId = session?.assignedBranch || '';
  const branchName = currentBranch?.name || 'Selected Branch';

  const [activeShift, setActiveShift] = useState<ShiftRecord | undefined>(() =>
    shiftMockService.getActiveShiftForUser(userId)
  );

  const [counters, setCounters] = useState<Counter[]>([]);

  const [assignedAccounts, setAssignedAccounts] = useState<PaymentAccount[]>(() =>
    paymentAccountMockService.getAccountsForUser(userId, branchId)
  );

  // START SHIFT FORM STATE (Derives opening cash from previous carry-forward rather than arbitrary hard-codes)
  const carrySuggestion = useMemo(
    () => shiftMockService.getSuggestedOpeningCarry(userId, branchId),
    [userId, branchId, activeShift]
  );
  const [selectedCounterId, setSelectedCounterId] = useState<string>('');
  const [openingCashInput, setOpeningCashInput] = useState<string>(() =>
    String(shiftMockService.getSuggestedOpeningCarry(userId, branchId).carryAmount)
  );
  const [openingJazzCashInput, setOpeningJazzCashInput] = useState<string>(() =>
    String(shiftMockService.getSuggestedOpeningCarry(userId, branchId).openingJazzCash)
  );
  const [openingEasyPaisaInput, setOpeningEasyPaisaInput] = useState<string>(() =>
    String(shiftMockService.getSuggestedOpeningCarry(userId, branchId).openingEasyPaisa)
  );
  const [openingLoadWalletInput, setOpeningLoadWalletInput] = useState<string>(() =>
    String(shiftMockService.getSuggestedOpeningCarry(userId, branchId).openingLoadWallet)
  );
  useEffect(() => {
    if (!branchId) return;
    Promise.all([
      salesApiService.getActiveShift(branchId),
      accountApiService.listAccounts(branchId),
      counterApiService.listCounters({ branchId, status: 'ACTIVE' }),
    ])
      .then(([shiftRes, accRes, counterRes]) => {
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
          }
        }
        if (shiftRes?.shift) {
          const openingCash = Number(shiftRes.shift.openingCash || 0);
          setActiveShift({
            id: shiftRes.shift.id,
            userId: shiftRes.shift.userId,
            userName: session?.user.fullName || '',
            branchId: shiftRes.shift.branchId,
            branchName: branchName || '',
            counterId: shiftRes.shift.counterId || '',
            counterName: shiftRes.shift.counterName || 'Counter',
            startedAt: shiftRes.shift.openedAt || new Date().toISOString(),
            openedAt: shiftRes.shift.openedAt || new Date().toISOString(),
            status: shiftRes.shift.status,
            openingBalances: { cash: openingCash, jazzCash: 0, easyPaisa: 0, loadWallet: 0, accounts: [] },
            expectedBalances: { cash: openingCash, jazzCash: 0, easyPaisa: 0, loadWallet: 0, accounts: [] },
          } as ShiftRecord);
        }
        if (accRes?.accounts) {
          setAssignedAccounts(
            accRes.accounts
              .filter((a) => a.status === 'ACTIVE' && (a.assignedUserIds || []).includes(userId))
              .map((a) => mapApiPaymentAccount(a))
          );
        }
      })
      .catch(() => {
        // Never substitute fake shift/account data on API failure
      });
  }, [branchId, userId]);

  useEffect(() => {
    if (!activeShift) {
      setOpeningCashInput(String(carrySuggestion.carryAmount));
      setOpeningJazzCashInput(String(carrySuggestion.openingJazzCash));
      setOpeningEasyPaisaInput(String(carrySuggestion.openingEasyPaisa));
      setOpeningLoadWalletInput(String(carrySuggestion.openingLoadWallet));
    }
  }, [activeShift, carrySuggestion]);
  const [startNotesInput, setStartNotesInput] = useState<string>('');
  const [showStartConfirmModal, setShowStartConfirmModal] = useState<boolean>(false);
  const [startError, setStartError] = useState<string | null>(null);

  useEffect(() => {
    const unsubShift = shiftMockService.subscribe(() => {
      setActiveShift(shiftMockService.getActiveShiftForUser(userId));
    });
    const unsubAccounts = paymentAccountMockService.subscribe(() => {
      setAssignedAccounts(paymentAccountMockService.getAccountsForUser(userId, branchId));
    });

    return () => {
      unsubShift();
      unsubAccounts();
    };
  }, [userId, branchId]);

  const selectedCounter = useMemo(() => {
    return counters.find((c) => c.id === selectedCounterId) || counters[0];
  }, [counters, selectedCounterId]);

  const handleOpenCloseFlow = () => {
    if (!activeShift) return;
    if (onNavigateTab) {
      onNavigateTab('shift/close');
    } else if (typeof window !== 'undefined') {
      window.location.hash = '#/sales/shift/close';
    }
  };

  const handleConfirmStartShift = async () => {
    setStartError(null);
    if (!selectedCounter) {
      setStartError('Please select an active register counter before starting your shift.');
      setShowStartConfirmModal(false);
      return;
    }
    const openCash = Math.max(0, Number(openingCashInput) || 0);

    try {
      const res = await salesApiService.startShift({
        branchId,
        counterId: selectedCounter.id,
        counterName: selectedCounter.name,
        openingCash: openCash,
      });
      if (!res?.shift) {
        setStartError('Failed to start shift on server.');
        setShowStartConfirmModal(false);
        return;
      }
      const shiftOpeningCash = Number(res.shift.openingCash || 0);
      setActiveShift({
        id: res.shift.id,
        userId: res.shift.userId,
        userName: session?.user.fullName || '',
        branchId: res.shift.branchId,
        branchName: branchName || '',
        counterId: res.shift.counterId || selectedCounter.id,
        counterName: res.shift.counterName || selectedCounter.name,
        startedAt: res.shift.openedAt || new Date().toISOString(),
        openedAt: res.shift.openedAt || new Date().toISOString(),
        status: res.shift.status,
        openingBalances: { cash: shiftOpeningCash, jazzCash: 0, easyPaisa: 0, loadWallet: 0, accounts: [] },
        expectedBalances: { cash: shiftOpeningCash, jazzCash: 0, easyPaisa: 0, loadWallet: 0, accounts: [] },
      } as ShiftRecord);
      setShowStartConfirmModal(false);
    } catch (err: any) {
      setStartError(err?.message || 'Failed to start shift.');
      setShowStartConfirmModal(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div>
        <h2 className="text-lg font-semibold text-slate-900 leading-tight">
          {activeShift ? 'My Counter Shift' : 'Start Counter Shift'}
        </h2>
        <p className="text-xs text-slate-500">
          {activeShift
            ? 'Active register session, drawer custody, and closing reconciliation'
            : 'Capture opening physical cash and digital floating wallet baselines'}
        </p>
      </div>

      {!activeShift ? (
        /* STATE A: START SHIFT FLOW */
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

            {/* Counter Selector */}
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Select Active Register Counter <span className="text-red-500">*</span>
              </label>
              <select
                value={selectedCounterId}
                onChange={(e) => setSelectedCounterId(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:border-orange-500"
              >
                {counters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>

            {/* Opening Cash Input */}
            <div className="pt-2 border-t border-slate-100">
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Opening Physical Till Cash (PKR) <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                min="0"
                required
                placeholder="e.g. 5000"
                value={openingCashInput}
                onChange={(e) => setOpeningCashInput(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
              />
              <p className="text-[10px] text-slate-400 mt-1">
                Count notes and coins in the physical cash drawer before opening sales.
              </p>
            </div>

            {/* Opening Digital / Wallet Balances (Assigned Accounts) */}
            <div className="pt-2 border-t border-slate-100 space-y-3">
              <span className="text-xs font-semibold text-slate-800 uppercase tracking-wide block">
                Opening Float Wallet Balances
              </span>
              <p className="text-[11px] text-slate-500">
                Inspect SIM balances on your counter phone and enter opening baselines:
              </p>

              <div className="space-y-2.5">
                <div>
                  <label className="text-[11px] font-semibold text-slate-700 flex items-center justify-between mb-1">
                    <span className="flex items-center gap-1.5">
                      <Wallet className="h-3.5 w-3.5 text-red-600" />
                      JazzCash Merchant Float (PKR)
                    </span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={openingJazzCashInput}
                    onChange={(e) => setOpeningJazzCashInput(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:border-orange-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-700 flex items-center justify-between mb-1">
                    <span className="flex items-center gap-1.5">
                      <Smartphone className="h-3.5 w-3.5 text-emerald-600" />
                      Easypaisa Float Wallet (PKR)
                    </span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={openingEasyPaisaInput}
                    onChange={(e) => setOpeningEasyPaisaInput(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:border-orange-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-700 flex items-center justify-between mb-1">
                    <span className="flex items-center gap-1.5">
                      <Zap className="h-3.5 w-3.5 text-amber-600" />
                      Jazz Load Wallet Pool (PKR)
                    </span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={openingLoadWalletInput}
                    onChange={(e) => setOpeningLoadWalletInput(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Shift Opening Remarks (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. Taking over morning shift from safe drop"
                value={startNotesInput}
                onChange={(e) => setStartNotesInput(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
              />
            </div>

            {/* Primary Action Button */}
            <button
              type="button"
              onClick={() => setShowStartConfirmModal(true)}
              className="w-full h-12 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer mt-2"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Start Counter Shift</span>
            </button>
          </div>
        </div>
      ) : (
        /* STATE B: ACTIVE SHIFT SALES VIEW */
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
                <strong className="text-slate-900 font-mono">{activeShift.id}</strong>
              </div>
              <div className="flex justify-between text-slate-600">
                <span className="text-slate-400">Counter Desk:</span>
                <strong className="text-slate-900 font-semibold">{activeShift.counterName}</strong>
              </div>
              <div className="flex justify-between text-slate-600">
                <span className="text-slate-400">Started At:</span>
                <span className="text-slate-800 font-medium">{activeShift.startedAt}</span>
              </div>
            </div>

            {/* Expected Balances (Read-Only) */}
            <div className="pt-2 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
                  Expected Custody Balances
                </span>
                <span className="text-[10px] bg-slate-100 text-slate-500 px-2 py-0.5 rounded font-mono font-semibold">
                  System Calculated
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] text-slate-400 block font-semibold">Physical Cash</span>
                  <CurrencyText amount={Number(activeShift.expectedBalances?.cash ?? activeShift.openingBalances?.cash ?? 0)} size="md" className="font-semibold text-slate-900 mt-0.5" />
                  <span className="text-[9px] text-slate-400 block mt-0.5">Opening: Rs {Number(activeShift.openingBalances?.cash ?? 0).toLocaleString()}</span>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] text-slate-400 block font-semibold">JazzCash Float</span>
                  <CurrencyText amount={Number(activeShift.expectedBalances?.jazzCash ?? 0)} size="md" className="font-semibold text-slate-900 mt-0.5" />
                  <span className="text-[9px] text-slate-400 block mt-0.5">Opening: Rs {Number(activeShift.openingBalances?.jazzCash ?? 0).toLocaleString()}</span>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] text-slate-400 block font-semibold">Easypaisa Float</span>
                  <CurrencyText amount={Number(activeShift.expectedBalances?.easyPaisa ?? 0)} size="md" className="font-semibold text-slate-900 mt-0.5" />
                  <span className="text-[9px] text-slate-400 block mt-0.5">Opening: Rs {Number(activeShift.openingBalances?.easyPaisa ?? 0).toLocaleString()}</span>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] text-slate-400 block font-semibold">Load Pool</span>
                  <CurrencyText amount={Number(activeShift.expectedBalances?.loadWallet ?? 0)} size="md" className="font-semibold text-slate-900 mt-0.5" />
                  <span className="text-[9px] text-slate-400 block mt-0.5">Opening: Rs {Number(activeShift.openingBalances?.loadWallet ?? 0).toLocaleString()}</span>
                </div>
              </div>
            </div>

            {/* Actions Grid */}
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

      {/* CONFIRM START SHIFT MODAL */}
      {showStartConfirmModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-xl p-5 shadow-md border border-slate-200 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Confirm Start Shift
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Verify your opening balance baseline before starting counter operations:
              </p>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs text-slate-700">
              <div className="flex justify-between">
                <span>Branch & Counter:</span>
                <strong className="text-slate-900">{branchName} · {selectedCounter?.name}</strong>
              </div>
              <div className="flex justify-between">
                <span>Opening Cash:</span>
                <strong className="text-slate-900">Rs {Number(openingCashInput || 0).toLocaleString()}</strong>
              </div>
              <div className="flex justify-between">
                <span>Opening JazzCash:</span>
                <strong className="text-slate-900">Rs {Number(openingJazzCashInput || 0).toLocaleString()}</strong>
              </div>
              <div className="flex justify-between">
                <span>Opening Easypaisa:</span>
                <strong className="text-slate-900">Rs {Number(openingEasyPaisaInput || 0).toLocaleString()}</strong>
              </div>
              <div className="flex justify-between">
                <span>Opening Load:</span>
                <strong className="text-slate-900">Rs {Number(openingLoadWalletInput || 0).toLocaleString()}</strong>
              </div>
            </div>

            <p className="text-[11px] text-slate-500 italic">
              "Start this shift with the entered opening balances?"
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowStartConfirmModal(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-semibold text-xs hover:bg-slate-50 cursor-pointer"
              >
                Review
              </button>
              <button
                type="button"
                onClick={handleConfirmStartShift}
                className="px-4 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs shadow-xs cursor-pointer"
              >
                Confirm & Open
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
