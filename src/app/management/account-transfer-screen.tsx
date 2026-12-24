import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import type { PaymentAccount } from '../../services/account/paymentAccountMockService';
import type { AccountTransferRecord } from '../../services/account/accountTransferMockService';
import { StatusBadge } from '../../components/ui/status-badge';
import { CurrencyText } from '../../components/ui/currency-text';
import { BranchGateBanner } from '../../components/ui/branch-gate-banner';
import {
  ArrowRightLeft,
  Search,
  CheckCircle2,
  AlertCircle,
  Info,
  Clock,
  Building2,
  User,
  ArrowRight,
  ShieldCheck,
  History,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { accountApiService } from '../../services/account/accountApiService';
import { mapApiPaymentAccount, mapApiTransfer } from '../../services/api/domainMappers';

export const AccountTransferScreen: React.FC = () => {
  const { session } = useAuth();
  const { branches, currentBranch, currentBranchId } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';

  const [activeTab, setActiveTab] = useState<'new' | 'shared' | 'history'>('new');
  const [sharedMasters, setSharedMasters] = useState<any[]>([]);
  const [sharedHistory, setSharedHistory] = useState<any[]>([]);
  const [selectedMasterId, setSelectedMasterId] = useState('');
  const [fromSliceId, setFromSliceId] = useState('');
  const [toSliceId, setToSliceId] = useState('');
  const [accounts, setAccounts] = useState<PaymentAccount[]>([]);
  const [transfers, setTransfers] = useState<AccountTransferRecord[]>([]);

  const [fromAccountId, setFromAccountId] = useState<string>('');
  const [toAccountId, setToAccountId] = useState<string>('');
  const [amountInput, setAmountInput] = useState<string>('');
  const [referenceInput, setReferenceInput] = useState<string>(`TRF-${Date.now().toString().slice(-6)}`);
  const [notesInput, setNotesInput] = useState<string>('');

  const [formError, setFormError] = useState<string | null>(null);
  const [transferSuccess, setTransferSuccess] = useState<AccountTransferRecord | null>(null);

  const refreshFromApi = async (scope: string) => {
    try {
      const [accRes, trfRes, mastersRes, sharedHistRes] = await Promise.all([
        accountApiService.listAccounts(scope),
        accountApiService.listTransfers(scope),
        accountApiService.listSharedMasters().catch(() => ({ masters: [] })),
        isSuperAdmin
          ? accountApiService.listSharedAllocationTransfers().catch(() => ({ transfers: [] }))
          : Promise.resolve({ transfers: [] }),
      ]);
      if (accRes?.accounts) {
        setAccounts(accRes.accounts.map((a) => mapApiPaymentAccount(a)));
      }
      if (trfRes?.transfers) {
        setTransfers(trfRes.transfers.map((t) => mapApiTransfer(t)));
      }
      const nextMasters = mastersRes?.masters || [];
      setSharedMasters(nextMasters);
      setSelectedMasterId((prev) =>
        prev && nextMasters.some((m: any) => m.masterAccountId === prev)
          ? prev
          : nextMasters[0]?.masterAccountId || ''
      );
      setSharedHistory(sharedHistRes?.transfers || []);
    } catch {
      // Never substitute fake accounts/transfers on API failure
    }
  };

  useEffect(() => {
    const scope = isSuperAdmin ? currentBranchId : session?.assignedBranch || '';
    refreshFromApi(scope);
  }, [currentBranchId, isSuperAdmin, session]);

  // Set default accounts once accounts load
  useEffect(() => {
    if (accounts.length >= 2) {
      if (!accounts.some((a) => a.id === fromAccountId)) {
        setFromAccountId(accounts[0].id);
      }
      if (!accounts.some((a) => a.id === toAccountId) || toAccountId === fromAccountId) {
        const alt = accounts.find((a) => a.id !== accounts[0].id);
        setToAccountId(alt?.id || '');
      }
    }
  }, [accounts, fromAccountId, toAccountId]);

  const selectedFromAccount = useMemo(() => {
    return accounts.find((a) => a.id === fromAccountId);
  }, [accounts, fromAccountId]);

  const selectedToAccount = useMemo(() => {
    return accounts.find((a) => a.id === toAccountId);
  }, [accounts, toAccountId]);

  const numAmount = Math.max(0, Number(amountInput) || 0);

  const handleExecuteTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setTransferSuccess(null);

    if (!fromAccountId || !toAccountId) {
      setFormError('Both source and destination accounts must be selected.');
      return;
    }

    if (fromAccountId === toAccountId) {
      setFormError('Source and Destination accounts cannot be the same account.');
      return;
    }

    if (numAmount <= 0) {
      setFormError('Transfer amount must be greater than zero.');
      return;
    }

    const branchId = isSuperAdmin ? currentBranchId : session?.assignedBranch || '';
    if (!branchId || branchId === 'ALL') {
      setFormError('ALL BRANCHES is read-only. Select a concrete branch in the header before executing an internal transfer.');
      return;
    }
    const branchName = currentBranch?.name || branchId;

    try {
      const apiRes = await accountApiService.executeTransfer({
        branchId,
        fromAccountId,
        toAccountId,
        amount: numAmount,
        notes: notesInput,
        idempotencyKey: referenceInput,
      });

      const t = apiRes.transfer;
      setTransferSuccess({
        id: t.id,
        reference: t.reference || referenceInput,
        fromAccountId: t.fromAccountId,
        fromAccountName: selectedFromAccount?.name || t.fromAccountId,
        toAccountId: t.toAccountId,
        toAccountName: toAccountId,
        amount: Number(t.amount || numAmount),
        notes: t.notes || '',
        status: t.status || 'COMPLETED',
        branchId: t.branchId,
        branchName,
        userId: session?.user.id || '',
        userName: session?.user.fullName || 'Authorized Admin',
        timestamp: t.createdAt || new Date().toISOString(),
      });
      setAmountInput('');
      setNotesInput('');
      setReferenceInput(`TRF-${Date.now().toString().slice(-6)}`);
      await refreshFromApi(isSuperAdmin ? currentBranchId : session?.assignedBranch || '');
    } catch (err: any) {
      setFormError(err?.message || 'Failed to execute internal transfer.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div>
        <h2 className="text-lg font-semibold text-slate-900 leading-tight">Internal Account Transfers</h2>
        <p className="text-xs text-slate-500">Reallocate custody funds between physical tills, agent SIMs, and bank accounts</p>
      </div>

      {/* Segmented Mode: New Transfer / Shared Allocation (Super Admin) / Transfer History */}
      <div className={cn('grid gap-1 bg-slate-200/70 p-1 rounded-xl', isSuperAdmin ? 'grid-cols-3' : 'grid-cols-2')}>
        <button
          type="button"
          onClick={() => setActiveTab('new')}
          className={cn(
            'py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer',
            activeTab === 'new'
              ? 'bg-white text-orange-600 shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          )}
        >
          Same-Branch
        </button>
        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab('shared')}
            className={cn(
              'py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer',
              activeTab === 'shared'
                ? 'bg-white text-orange-600 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            Shared Alloc
          </button>
        )}
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={cn(
            'py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer',
            activeTab === 'history'
              ? 'bg-white text-orange-600 shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          )}
        >
          History ({transfers.length})
        </button>
      </div>

      {/* TAB A: NEW TRANSFER */}
      {activeTab === 'new' && (
        <form onSubmit={handleExecuteTransfer} className="space-y-4">
          <BranchGateBanner actionLabel="execute a same-branch internal transfer" />
          {formError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium flex items-start gap-2 shadow-2xs">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {transferSuccess && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium space-y-1 shadow-2xs">
              <div className="flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span>Internal Transfer Posted Successfully!</span>
              </div>
              <p className="text-[11px] text-emerald-700">
                Reference: <strong className="font-mono">{transferSuccess.reference}</strong> · Transferred Rs {transferSuccess.amount.toLocaleString()} from {transferSuccess.fromAccountName} to {transferSuccess.toAccountName}.
              </p>
            </div>
          )}

          <div className="p-5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3.5">
            {/* From Account Selector */}
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Source Account (Money Out) <span className="text-red-500">*</span>
              </label>
              <select
                value={fromAccountId}
                onChange={(e) => setFromAccountId(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 font-medium"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id} disabled={a.id === toAccountId}>
                    {a.name} ({a.provider}) — Balance: Rs {a.currentBalance.toLocaleString()}
                  </option>
                ))}
              </select>
              {selectedFromAccount && (
                <p className="text-[11px] text-slate-400 mt-1">
                  Available in source: <strong className="text-slate-700 font-mono">Rs {selectedFromAccount.currentBalance.toLocaleString()}</strong>
                </p>
              )}
            </div>

            {/* To Account Selector */}
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Destination Account (Money In) <span className="text-red-500">*</span>
              </label>
              <select
                value={toAccountId}
                onChange={(e) => setToAccountId(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 font-medium"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id} disabled={a.id === fromAccountId}>
                    {a.name} ({a.provider}) — Balance: Rs {a.currentBalance.toLocaleString()}
                  </option>
                ))}
              </select>
              {selectedToAccount && (
                <p className="text-[11px] text-slate-400 mt-1">
                  Current destination balance: <strong className="text-slate-700 font-mono">Rs {selectedToAccount.currentBalance.toLocaleString()}</strong>
                </p>
              )}
            </div>

            {/* Amount */}
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Transfer Amount (PKR) <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                min="1"
                required
                placeholder="e.g. 50000"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
              />
            </div>

            {/* Reference */}
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Transfer Reference / Voucher Number
              </label>
              <input
                type="text"
                value={referenceInput}
                onChange={(e) => setReferenceInput(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs font-mono font-semibold text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
              />
            </div>

            {/* Notes */}
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Transfer Purpose / Remarks
              </label>
              <input
                type="text"
                placeholder="e.g. Till cash deposit into bank account for digital float topup"
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
              />
            </div>
          </div>

          {/* TRANSFER PREVIEW CARD */}
          <div className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <span className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
                Transfer Impact Preview
              </span>
              <span className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded font-mono font-semibold">
                Atomic Ledger
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200">
                <span className="text-[10px] font-semibold text-rose-700 block uppercase">From: {selectedFromAccount?.name || 'Source'}</span>
                <span className="text-sm font-semibold text-rose-900 mt-0.5 block">
                  -Rs {numAmount.toLocaleString()}
                </span>
                <span className="text-[10px] text-rose-600 font-medium">Source Custody Out</span>
              </div>

              <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
                <span className="text-[10px] font-semibold text-emerald-700 block uppercase">To: {selectedToAccount?.name || 'Destination'}</span>
                <span className="text-sm font-semibold text-emerald-900 mt-0.5 block">
                  +Rs {numAmount.toLocaleString()}
                </span>
                <span className="text-[10px] text-emerald-600 font-medium">Destination Custody In</span>
              </div>
            </div>

            <div className="flex justify-between items-center text-xs pt-1 border-t border-slate-100 font-semibold text-slate-600">
              <span>Business Income: <strong className="text-slate-900">Rs 0</strong></span>
              <span>Business Expense: <strong className="text-slate-900">Rs 0</strong></span>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-500 flex items-start gap-2 leading-relaxed">
              <Info className="h-4 w-4 text-orange-500 shrink-0 mt-0.5" />
              <span>Internal account transfers do not affect business income or expense. They reallocate custody balances between registers.</span>
            </div>
          </div>

          <div className="pt-2 sticky bottom-2 z-10">
            <button
              type="submit"
              className="w-full h-12 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-semibold text-sm shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <ArrowRightLeft className="h-4 w-4" />
              <span>Confirm & Post Transfer</span>
            </button>
          </div>
        </form>
      )}

      {/* TAB S: SHARED MULTI-BRANCH ACCOUNT ALLOCATION TRANSFER (SUPER ADMIN ONLY) */}
      {activeTab === 'shared' && isSuperAdmin && (
        <div className="space-y-3 bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div>
            <h3 className="text-xs font-semibold text-slate-900">
              Shared Digital Account Branch Allocation Transfer
            </h3>
            <p className="text-[11px] text-slate-500">
              Move branch operational allocation across slices sharing one real external digital/bank master without duplicating the account or changing company total.
            </p>
          </div>
          {sharedMasters.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              No multi-branch shared external accounts registered yet.
            </p>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setFormError(null);
                setTransferSuccess(null);
                try {
                  const res = await accountApiService.executeSharedAllocationTransfer({
                    masterAccountId: selectedMasterId,
                    fromAccountId: fromSliceId,
                    toAccountId: toSliceId,
                    amount: numAmount,
                    reference: referenceInput || undefined,
                    notes: notesInput || undefined,
                    idempotencyKey: `shal-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                  });
                  const t = res.transfer;
                  setTransferSuccess({
                    id: t.id,
                    reference: t.reference,
                    fromAccountId: t.fromAccountId,
                    fromAccountName: t.fromAccountId,
                    toAccountId: t.toAccountId,
                    toAccountName: t.toAccountId,
                    amount: Number(t.amount || numAmount),
                    notes: t.notes || '',
                    status: t.status || 'COMPLETED',
                    branchId: t.fromBranchId,
                    branchName: 'Shared Allocation',
                    userId: session?.user.id || '',
                    userName: session?.user.fullName || 'Super Admin',
                    timestamp: t.createdAt || new Date().toISOString(),
                  });
                  setAmountInput('');
                  setNotesInput('');
                  await refreshFromApi(isSuperAdmin ? currentBranchId : session?.assignedBranch || '');
                } catch (err: any) {
                  setFormError(err?.message || 'Shared allocation transfer failed.');
                }
              }}
              className="space-y-3"
            >
              {formError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {formError}
                </div>
              )}
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                  Shared Master Account
                </label>
                <select
                  value={selectedMasterId}
                  onChange={(e) => {
                    setSelectedMasterId(e.target.value);
                    setFromSliceId('');
                    setToSliceId('');
                  }}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-xs"
                >
                  {sharedMasters.map((m: any) => (
                    <option key={m.masterAccountId} value={m.masterAccountId}>
                      {m.accountName} ({m.provider} · Company Bal: Rs{' '}
                      {Number(m.companyTotalBalance || 0).toLocaleString()})
                    </option>
                  ))}
                </select>
              </div>
              {(() => {
                const selectedMaster = sharedMasters.find((m: any) => m.masterAccountId === selectedMasterId);
                const slices = selectedMaster?.slices || [];
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                        Source Branch Slice
                      </label>
                      <select
                        value={fromSliceId}
                        onChange={(e) => setFromSliceId(e.target.value)}
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 text-xs"
                        required
                      >
                        <option value="">Select source...</option>
                        {slices.map((s: any) => (
                          <option key={s.accountId} value={s.accountId}>
                            {s.branchName} (Rs {Number(s.currentBalance || 0).toLocaleString()})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                        Destination Branch Slice
                      </label>
                      <select
                        value={toSliceId}
                        onChange={(e) => setToSliceId(e.target.value)}
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 text-xs"
                        required
                      >
                        <option value="">Select destination...</option>
                        {slices
                          .filter((s: any) => s.accountId !== fromSliceId)
                          .map((s: any) => (
                            <option key={s.accountId} value={s.accountId}>
                              {s.branchName} (Rs {Number(s.currentBalance || 0).toLocaleString()})
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>
                );
              })()}
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                  Amount (Rs)
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-xs font-semibold tabular-nums"
                />
              </div>
              <button
                type="submit"
                className="w-full h-11 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold cursor-pointer"
              >
                Reallocate Shared Branch Balance
              </button>
              {sharedHistory.length > 0 && (
                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <h4 className="text-[11px] font-semibold text-slate-700">Recent Shared Allocations ({sharedHistory.length})</h4>
                  {sharedHistory.slice(0, 10).map((sh: any) => (
                    <div key={sh.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-[11px]">
                      <div className="min-w-0">
                        <span className="font-mono font-semibold text-slate-900">{sh.reference}</span>
                        <span className="block text-slate-500 truncate">
                          {sh.fromBranchName} → {sh.toBranchName} · {sh.status}
                        </span>
                      </div>
                      <span className="font-semibold text-slate-900 shrink-0">Rs {Number(sh.amount).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              )}
            </form>
          )}
        </div>
      )}

      {/* TAB B: TRANSFER HISTORY */}
      {activeTab === 'history' && (
        <div className="space-y-2.5">
          {transfers.length === 0 ? (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center text-xs text-slate-500">
              <History className="h-6 w-6 text-slate-300 mx-auto mb-1.5" />
              <p className="font-semibold text-slate-700">No transfers recorded</p>
              <p className="text-[11px] text-slate-400 mt-0.5">Executed intra-branch and vault transfers will appear here.</p>
            </div>
          ) : (
            transfers.map((tx) => (
              <div
                key={tx.id}
                className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2.5 text-xs select-none"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-slate-900">{tx.reference}</span>
                    <span className="text-[10px] text-slate-400">· {tx.timestamp}</span>
                  </div>
                  <StatusBadge status={tx.status} size="sm" />
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] text-slate-400 block">From</span>
                    <span className="font-semibold text-slate-800 truncate block">{tx.fromAccountName}</span>
                  </div>
                  <ArrowRight className="h-4 w-4 text-slate-400 shrink-0 mx-2" />
                  <div className="min-w-0 flex-1 text-right">
                    <span className="text-[10px] text-slate-400 block">To</span>
                    <span className="font-semibold text-slate-800 truncate block">{tx.toAccountName}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                  <div className="text-[11px] text-slate-500">
                    <span>Authorized by: </span>
                    <strong className="text-slate-700">{tx.userName}</strong>
                  </div>
                  <div>
                    <CurrencyText amount={tx.amount} size="md" className="font-semibold text-orange-600" />
                  </div>
                </div>

                {tx.notes && (
                  <p className="text-[11px] text-slate-500 italic bg-white/70 p-1.5 rounded border border-slate-100">
                    "{tx.notes}"
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
