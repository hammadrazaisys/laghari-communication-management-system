import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { CurrencyText } from '../../components/ui/currency-text';
import { accountApiService } from '../../services/account/accountApiService';
import { salesApiService } from '../../services/sales/salesApiService';
import { mapApiPaymentAccount } from '../../services/api/domainMappers';
import type { PaymentAccount } from '../../services/account/paymentAccountMockService';
import type { AccountLedgerEntry } from '../../services/account/accountLedgerMockService';
import type { ShiftRecord } from '../../services/shift/shiftMockService';
import {
  Wallet,
  Smartphone,
  Zap,
  Banknote,
  Info,
  FileQuestion,
  History,
  ShieldCheck,
  Building2,
  Layers,
  ArrowRight,
  Calculator,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  RotateCcw,
  Receipt,
  Scale,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export const SalesBalanceScreen: React.FC = () => {
  const { session } = useAuth();
  const { currentBranch } = useBranch();
  const userId = session?.user.id || '';
  const branchId = session?.assignedBranch || '';

  const [activeTab, setActiveTab] = useState<'CUSTODY' | 'RECONCILIATION' | 'CALCULATOR' | 'LEDGER'>('CUSTODY');

  const [assignedAccounts, setAssignedAccounts] = useState<PaymentAccount[]>([]);

  const [activeShift, setActiveShift] = useState<ShiftRecord | undefined>(undefined);

  const [allEntries, setAllEntries] = useState<AccountLedgerEntry[]>([]);

  // Cash Denomination Calculator
  const [denominations, setDenominations] = useState<{ [key: string]: number }>({
    5000: 0,
    1000: 0,
    500: 0,
    100: 0,
    50: 0,
    20: 0,
    10: 0,
    coins: 0,
  });

  useEffect(() => {
    if (!branchId || !userId) return;
    let active = true;
    Promise.all([
      accountApiService.listAccounts(branchId),
      salesApiService.getActiveShift(branchId),
    ])
      .then(async ([accRes, shiftRes]) => {
        if (!active) return;
        const mappedAccounts = accRes?.accounts
          ? accRes.accounts
              .filter((a: any) => a.status === 'ACTIVE' && (a.assignedUserIds || []).includes(userId))
              .map((a: any) => mapApiPaymentAccount(a))
          : [];
        if (accRes?.accounts) {
          setAssignedAccounts(mappedAccounts);
        }
        if (mappedAccounts.length > 0) {
          const ledgerLists = await Promise.all(
            mappedAccounts.map((acc) =>
              accountApiService
                .getAccountLedger(acc.id)
                .then((lr) =>
                  (lr?.entries || []).map((e: any) => ({
                    id: e.id,
                    accountId: e.accountId || acc.id,
                    accountName: acc.name,
                    branchId: e.branchId || branchId,
                    entryType: e.entryType,
                    typeLabel: String(e.entryType || 'TRANSACTION')
                      .replace(/_/g, ' ')
                      .toLowerCase()
                      .replace(/\b\w/g, (ch: string) => ch.toUpperCase()),
                    sourceModule: e.sourceModule,
                    sourceId: e.sourceId,
                    reference: e.referenceNo || e.reference || '',
                    description: e.description || '',
                    notes: e.description || '',
                    debit: Number(e.debit || 0),
                    credit: Number(e.credit || 0),
                    moneyIn: Number(e.credit || 0),
                    moneyOut: Number(e.debit || 0),
                    createdAt: e.createdAt,
                    timestamp: e.createdAt ? new Date(e.createdAt).toLocaleString() : '',
                  }))
                )
                .catch(() => [])
            )
          );
          if (active) {
            const merged = ledgerLists
              .flat()
              .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
            setAllEntries(merged as any);
          }
        } else {
          setAllEntries([]);
        }
        if (shiftRes?.shift) {
          const s = shiftRes.shift;
          const openingCash = Number(s.openingCash || 0);
          setActiveShift({
            id: s.id,
            userId: s.userId,
            userName: session?.user.fullName || '',
            branchId: s.branchId,
            branchName: currentBranch?.name || '',
            counterId: s.counterId || '',
            counterName: s.counterName || 'Counter',
            startedAt: s.openedAt || new Date().toISOString(),
            openedAt: s.openedAt || new Date().toISOString(),
            status: s.status,
            openingBalances: { cash: openingCash, jazzCash: 0, easyPaisa: 0, loadWallet: 0, accounts: s.openingSnapshots || [] },
            expectedBalances: { cash: openingCash, jazzCash: 0, easyPaisa: 0, loadWallet: 0, accounts: s.openingSnapshots || [] },
          } as ShiftRecord);
        } else {
          setActiveShift(undefined);
        }
      })
      .catch(() => {
        // Never substitute mock/localStorage financial data on API failure
      });
    return () => {
      active = false;
    };
  }, [userId, branchId]);

  const assignedAccountIds = useMemo(() => {
    return assignedAccounts.map((a) => a.id);
  }, [assignedAccounts]);

  const relevantMovements = useMemo(() => {
    return allEntries.filter((e) => assignedAccountIds.includes(e.accountId));
  }, [allEntries, assignedAccountIds]);

  // Aggregate totals
  const cashAccounts = useMemo(() => assignedAccounts.filter((a) => a.type === 'PHYSICAL_CASH'), [assignedAccounts]);
  const digitalAccounts = useMemo(() => assignedAccounts.filter((a) => a.type === 'JAZZCASH' || a.type === 'EASYPAISA' || a.type === 'BANK'), [assignedAccounts]);
  const loadAccounts = useMemo(() => assignedAccounts.filter((a) => a.type === 'LOAD_WALLET'), [assignedAccounts]);

  const totalCashBalance = useMemo(() => cashAccounts.reduce((sum, a) => sum + a.currentBalance, 0), [cashAccounts]);
  const totalDigitalBalance = useMemo(() => digitalAccounts.reduce((sum, a) => sum + a.currentBalance, 0), [digitalAccounts]);
  const totalLoadBalance = useMemo(() => loadAccounts.reduce((sum, a) => sum + a.currentBalance, 0), [loadAccounts]);
  const cashAccountIds = useMemo(() => new Set(cashAccounts.map((a) => a.id)), [cashAccounts]);
  const shiftStartMs = useMemo(
    () => (activeShift?.openedAt ? new Date(activeShift.openedAt).getTime() : 0),
    [activeShift?.openedAt]
  );
  const cashSalesCollected = useMemo(
    () =>
      allEntries
        .filter((e: any) => {
          if (!cashAccountIds.has(e.accountId)) return false;
          if (String(e.entryType || '') !== 'SALE_COLLECTION') return false;
          if (shiftStartMs && e.createdAt && new Date(e.createdAt).getTime() < shiftStartMs) return false;
          return true;
        })
        .reduce((sum: number, e: any) => sum + Number(e.moneyIn ?? e.credit ?? 0), 0),
    [allEntries, cashAccountIds, shiftStartMs]
  );

  // Expected Cash (from active shift opening cash + live shift cash sales collections)
  const expectedTillCash = activeShift
    ? Number(activeShift.openingBalances?.cash ?? totalCashBalance) + cashSalesCollected
    : totalCashBalance;
  const effectiveCashHeld = cashAccounts.length > 0 ? totalCashBalance : expectedTillCash;
  const totalCustodyFloat = effectiveCashHeld + totalDigitalBalance + totalLoadBalance;

  // Physical Denomination Count Total
  const countedPhysicalCash = useMemo(() => {
    return (
      (denominations[5000] || 0) * 5000 +
      (denominations[1000] || 0) * 1000 +
      (denominations[500] || 0) * 500 +
      (denominations[100] || 0) * 100 +
      (denominations[50] || 0) * 50 +
      (denominations[20] || 0) * 20 +
      (denominations[10] || 0) * 10 +
      (denominations.coins || 0)
    );
  }, [denominations]);

  const cashVariance = countedPhysicalCash - expectedTillCash;

  const handleDenominationChange = (key: string, val: string) => {
    const num = Math.max(0, parseInt(val) || 0);
    setDenominations((prev) => ({ ...prev, [key]: num }));
  };

  const resetCalculator = () => {
    setDenominations({
      5000: 0,
      1000: 0,
      500: 0,
      100: 0,
      50: 0,
      20: 0,
      10: 0,
      coins: 0,
    });
  };

  return (
    <div className="space-y-4">
      {/* 1. Screen Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-slate-900 leading-tight">User Custody Balance Sheet</h2>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-900 border border-slate-200">
              Till & Floats
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Authorized custody floats & counter till reconciliation for {currentBranch?.name || 'Selected Branch'}
          </p>
        </div>
      </div>

      {/* 2. Shift Status Banner */}
      {activeShift && activeShift.status === 'ACTIVE' ? (
        <div className="p-3 rounded-xl bg-white border border-slate-200 shadow-2xs flex items-center justify-between text-xs">
          <div className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <div>
              <span className="font-semibold text-slate-800">Shift Active</span>
              <p className="text-[10px] text-slate-400">
                {activeShift.counterName} · Started {activeShift.startedAt}
              </p>
            </div>
          </div>
          <div className="text-right">
            <span className="text-[10px] text-slate-400 block">Shift Opening Cash</span>
            <CurrencyText amount={Number(activeShift.openingBalances?.cash ?? 0)} size="sm" className="font-semibold text-slate-700" />
          </div>
        </div>
      ) : (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2 shadow-2xs">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
          <span>No active shift session. Showing current ledger balances in custody.</span>
        </div>
      )}

      {/* 3. Total Ledger Account Balances Headline Card */}
      <div className="p-4 rounded-xl bg-gradient-to-br from-slate-900 to-slate-800 text-white shadow-sm space-y-3">
        <div className="flex justify-between items-center text-xs text-slate-300">
          <span>Total Ledger Account Balances</span>
          <span className="text-[10px] font-mono bg-white/10 px-2 py-0.5 rounded">Ledger-Backed</span>
        </div>

        <CurrencyText amount={totalCustodyFloat} size="kpi" className="font-semibold text-white" />

        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10 text-center">
          <div className="p-2 rounded-xl bg-white/5">
            <span className="text-[10px] text-slate-300 block">Cash Till Ledger</span>
            <span className="text-xs font-semibold font-mono text-emerald-400">Rs {effectiveCashHeld.toLocaleString()}</span>
          </div>
          <div className="p-2 rounded-xl bg-white/5">
            <span className="text-[10px] text-slate-300 block">Agent Wallets</span>
            <span className="text-xs font-semibold font-mono text-emerald-400">Rs {totalDigitalBalance.toLocaleString()}</span>
          </div>
          <div className="p-2 rounded-xl bg-white/5">
            <span className="text-[10px] text-slate-300 block">Load Wallets</span>
            <span className="text-xs font-semibold font-mono text-amber-400">Rs {totalLoadBalance.toLocaleString()}</span>
          </div>
        </div>

        {activeShift && activeShift.status === 'ACTIVE' && (
          <div className="pt-2 border-t border-white/10 space-y-2">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2 rounded-xl bg-white/5 border border-white/10">
                <span className="text-[10px] text-slate-300 block">Account Ledger Balance</span>
                <span className="text-xs font-semibold font-mono text-white">Rs {totalCashBalance.toLocaleString()}</span>
              </div>
              <div className="p-2 rounded-xl bg-white/5 border border-white/10">
                <span className="text-[10px] text-slate-300 block">Shift Opening Cash</span>
                <span className="text-xs font-semibold font-mono text-amber-300">Rs {Number(activeShift.openingBalances?.cash ?? 0).toLocaleString()}</span>
              </div>
              <div className="p-2 rounded-xl bg-white/5 border border-white/10">
                <span className="text-[10px] text-slate-300 block">Expected Shift Cash</span>
                <span className="text-xs font-semibold font-mono text-emerald-300">Rs {expectedTillCash.toLocaleString()}</span>
              </div>
            </div>
            <p className="text-[10px] text-slate-400 leading-snug">
              Shift opening cash is recorded separately from account ledger balances unless transferred via Cash Handover.
            </p>
          </div>
        )}
      </div>

      {/* 4. Tab Navigation */}
      <div className="grid grid-cols-4 bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-center text-xs">
        <button
          type="button"
          onClick={() => setActiveTab('CUSTODY')}
          className={cn(
            'py-1.5 px-1 rounded-lg font-semibold transition-all cursor-pointer truncate',
            activeTab === 'CUSTODY' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          )}
        >
          Accounts
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('RECONCILIATION')}
          className={cn(
            'py-1.5 px-1 rounded-lg font-semibold transition-all cursor-pointer truncate',
            activeTab === 'RECONCILIATION' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          )}
        >
          Reconcile
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('CALCULATOR')}
          className={cn(
            'py-1.5 px-1 rounded-lg font-semibold transition-all cursor-pointer truncate',
            activeTab === 'CALCULATOR' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          )}
        >
          Physical Count
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('LEDGER')}
          className={cn(
            'py-1.5 px-1 rounded-lg font-semibold transition-all cursor-pointer truncate',
            activeTab === 'LEDGER' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          )}
        >
          Ledger
        </button>
      </div>

      {/* ========================================================================= */}
      {/* TAB A: CUSTODY ACCOUNTS BREAKDOWN */}
      {/* ========================================================================= */}
      {activeTab === 'CUSTODY' && (
        <div className="space-y-3">
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider px-0.5">
              Assigned Custody Accounts ({assignedAccounts.length})
            </h3>

            {assignedAccounts.map((account) => {
              let icon = <Banknote className="h-5 w-5 text-emerald-600" />;
              let colorBorder = 'border-emerald-200/80 bg-emerald-50/40';

              if (account.type === 'JAZZCASH') {
                icon = <Wallet className="h-5 w-5 text-red-600" />;
                colorBorder = 'border-red-200/80 bg-red-50/40';
              } else if (account.type === 'EASYPAISA') {
                icon = <Smartphone className="h-5 w-5 text-emerald-600" />;
                colorBorder = 'border-emerald-200/80 bg-emerald-50/40';
              } else if (account.type === 'LOAD_WALLET') {
                icon = <Zap className="h-5 w-5 text-amber-600" />;
                colorBorder = 'border-amber-200/80 bg-amber-50/40';
              }

              return (
                <div
                  key={account.id}
                  className={cn('p-3.5 rounded-xl border bg-white shadow-2xs space-y-2', colorBorder)}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-xl bg-white border border-slate-200/60 shadow-2xs">
                        {icon}
                      </div>
                      <div>
                        <h4 className="text-xs font-semibold text-slate-900">{account.name}</h4>
                        <p className="text-[10px] text-slate-500 font-mono">
                          {account.provider} · {account.maskedNumber}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <CurrencyText amount={account.currentBalance} size="md" className="font-semibold text-slate-900" />
                      <span className="text-[10px] text-slate-400 block font-semibold">Available</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB B: RECONCILIATION STATEMENT */}
      {/* ========================================================================= */}
      {activeTab === 'RECONCILIATION' && (
        <div className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <div>
              <h3 className="text-xs font-semibold text-slate-900">Shift Cash Reconciliation</h3>
              <p className="text-[10px] text-slate-500">Till cash inflow & outflow movements</p>
            </div>
            <Scale className="h-4 w-4 text-slate-400" />
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between items-center py-1 border-b border-slate-100">
              <span className="text-slate-600">Shift Opening Cash (Declared):</span>
              <strong className="font-mono text-slate-800">
                Rs {activeShift ? Number(activeShift.openingBalances?.cash ?? 0).toLocaleString() : totalCashBalance.toLocaleString()}
              </strong>
            </div>

            <div className="flex justify-between items-center py-1 border-b border-slate-100 text-emerald-700">
              <span>+ Cash Sales Collected:</span>
              <strong className="font-mono">+Rs {cashSalesCollected.toLocaleString()}</strong>
            </div>

            <div className="flex justify-between items-center py-1 border-b border-slate-100 text-emerald-700">
              <span>+ Money Service Cash-In Collected:</span>
              <strong className="font-mono">+Rs 0</strong>
            </div>

            <div className="flex justify-between items-center py-1 border-b border-slate-100 text-rose-700">
              <span>- Money Service Cash-Out Disbursed:</span>
              <strong className="font-mono">-Rs 0</strong>
            </div>

            <div className="flex justify-between items-center py-1 border-b border-slate-100 text-emerald-700">
              <span>+ Easy Load Cash Collections:</span>
              <strong className="font-mono">+Rs 0</strong>
            </div>

            <div className="flex justify-between items-center py-1 border-b border-slate-100 text-emerald-700">
              <span>+ Cash Transfers Received:</span>
              <strong className="font-mono">+Rs {(0).toLocaleString()}</strong>
            </div>

            <div className="flex justify-between items-center py-1 border-b border-slate-100 text-rose-700">
              <span>- Cash Transfers Sent:</span>
              <strong className="font-mono">-Rs {(0).toLocaleString()}</strong>
            </div>

            <div className="flex justify-between items-center py-1 border-b border-slate-100 text-rose-700">
              <span>- Counter Expenses Paid:</span>
              <strong className="font-mono">-Rs 0</strong>
            </div>

            <div className="flex justify-between items-center py-1 border-b border-slate-100 text-slate-600">
              <span>- Handovers / Safe Settlements:</span>
              <strong className="font-mono">-Rs 0</strong>
            </div>

            <div className="flex justify-between items-center pt-2 text-sm font-semibold text-slate-900">
              <span>Expected Shift Cash:</span>
              <span className="text-emerald-700 font-mono">Rs {expectedTillCash.toLocaleString()}</span>
            </div>

            {cashAccounts.length > 0 && (
              <div className="pt-2 mt-2 border-t border-dashed border-slate-200 space-y-0.5">
                <div className="flex justify-between items-center text-[11px] text-slate-500">
                  <span>Account Ledger Balance (Assigned Cash Till):</span>
                  <span className="font-mono font-semibold text-slate-700">Rs {totalCashBalance.toLocaleString()}</span>
                </div>
                <p className="text-[10px] text-slate-400">
                  Shown for reference from PaymentAccount ledger; not added to Expected Shift Cash to prevent double counting.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB C: PHYSICAL CASH COUNT CALCULATOR */}
      {/* ========================================================================= */}
      {activeTab === 'CALCULATOR' && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div>
                <h3 className="text-xs font-semibold text-slate-900">Physical Cash Count</h3>
                <p className="text-[10px] text-slate-500">Count physical banknotes in drawer</p>
              </div>
              <button
                type="button"
                onClick={resetCalculator}
                className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </button>
            </div>

            {/* Denomination inputs */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              {[5000, 1000, 500, 100, 50, 20, 10].map((denom) => {
                const count = denominations[denom] || 0;
                const subtotal = count * denom;
                return (
                  <div key={denom} className="p-2 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                    <div className="flex justify-between text-[11px] font-semibold text-slate-700">
                      <span>Rs {denom} Note</span>
                      <span className="font-mono text-slate-500">Rs {subtotal.toLocaleString()}</span>
                    </div>
                    <input
                      type="number"
                      min={0}
                      value={count === 0 ? '' : count}
                      onChange={(e) => handleDenominationChange(denom.toString(), e.target.value)}
                      placeholder="0"
                      className="w-full h-8 px-2 rounded-lg border border-slate-300 text-xs font-mono font-semibold text-slate-900 bg-white focus:outline-hidden focus:border-orange-500"
                    />
                  </div>
                );
              })}

              <div className="p-2 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                <div className="flex justify-between text-[11px] font-semibold text-slate-700">
                  <span>Coins (Total)</span>
                  <span className="font-mono text-slate-500">Rs {(denominations.coins || 0).toLocaleString()}</span>
                </div>
                <input
                  type="number"
                  min={0}
                  value={denominations.coins === 0 ? '' : denominations.coins}
                  onChange={(e) => handleDenominationChange('coins', e.target.value)}
                  placeholder="0"
                  className="w-full h-8 px-2 rounded-lg border border-slate-300 text-xs font-mono font-semibold text-slate-900 bg-white focus:outline-hidden focus:border-orange-500"
                />
              </div>
            </div>

            {/* Reconciliation Comparison Bar */}
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-600">Physical Counted:</span>
                <strong className="font-mono font-semibold text-slate-900">
                  Rs {countedPhysicalCash.toLocaleString()}
                </strong>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-600">Expected in Till:</span>
                <strong className="font-mono font-semibold text-slate-700">
                  Rs {expectedTillCash.toLocaleString()}
                </strong>
              </div>

              {/* Variance Indicator */}
              <div
                className={cn(
                  'p-3 rounded-xl border flex items-center justify-between text-xs font-semibold',
                  cashVariance === 0
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : cashVariance < 0
                    ? 'bg-red-50 border-red-200 text-red-800'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
                )}
              >
                <div className="flex items-center gap-2">
                  {cashVariance === 0 ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <AlertCircle className="h-4 w-4" />
                  )}
                  <span>
                    {cashVariance === 0
                      ? 'Till Perfectly Balanced'
                      : cashVariance < 0
                      ? `Short by Rs ${Math.abs(cashVariance).toLocaleString()}`
                      : `Over by Rs ${cashVariance.toLocaleString()}`}
                  </span>
                </div>
                <span className="font-mono">
                  {cashVariance >= 0 ? `+Rs ${cashVariance.toLocaleString()}` : `-Rs ${Math.abs(cashVariance).toLocaleString()}`}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB D: ACCOUNT LEDGER */}
      {/* ========================================================================= */}
      {activeTab === 'LEDGER' && (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider px-0.5">
            Custody Account Transactions
          </h3>

          {relevantMovements.length === 0 ? (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 text-center text-xs text-slate-500">
              <FileQuestion className="h-6 w-6 text-slate-300 mx-auto mb-1" />
              <p className="font-semibold text-slate-700">No float movements recorded</p>
            </div>
          ) : (
            <div className="space-y-2">
              {relevantMovements.slice(0, 10).map((entry) => (
                <div
                  key={entry.id}
                  className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-900 block truncate">{(entry as any).typeLabel || (entry as any).entryType}</span>
                      <span className="text-[10.5px] text-slate-500 block truncate">{entry.accountName}</span>
                    </div>
                    <span className="text-[10px] text-slate-400 shrink-0">{entry.timestamp}</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-100">
                    <span className="text-slate-500 font-mono">#{entry.reference}</span>
                    <div>
                      {entry.moneyIn > 0 && <span className="text-emerald-700 font-semibold">+Rs {entry.moneyIn.toLocaleString()}</span>}
                      {entry.moneyOut > 0 && <span className="text-rose-700 font-semibold">-Rs {entry.moneyOut.toLocaleString()}</span>}
                    </div>
                  </div>
                  {entry.notes && (
                    <p className="text-[10px] text-slate-500 italic pt-0.5">{entry.notes}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
