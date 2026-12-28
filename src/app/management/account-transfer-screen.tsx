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
  CheckCircle2,
  AlertCircle,
  Info,
  ArrowRight,
  History,
  RotateCcw,
  X,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { accountApiService } from '../../services/account/accountApiService';
import { mapApiPaymentAccount, mapApiTransfer } from '../../services/api/domainMappers';

type EnrichedTransfer = Omit<AccountTransferRecord, 'status'> & {
  status: 'COMPLETED' | 'CANCELLED' | 'REVERSED';
  branchCode?: string;
  reversedByName?: string | null;
  reversalReason?: string | null;
  reversedAt?: string | null;
};

export const AccountTransferScreen: React.FC = () => {
  const { session } = useAuth();
  const { currentBranch, currentBranchId } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const isAllBranchesMode = isSuperAdmin && currentBranchId === 'ALL';

  const [activeTab, setActiveTab] = useState<'new' | 'shared' | 'history'>('new');
  const [sharedMasters, setSharedMasters] = useState<any[]>([]);
  const [sharedHistory, setSharedHistory] = useState<any[]>([]);
  const [selectedMasterId, setSelectedMasterId] = useState('');
  const [fromSliceId, setFromSliceId] = useState('');
  const [toSliceId, setToSliceId] = useState('');
  const [accounts, setAccounts] = useState<PaymentAccount[]>([]);
  const [transfers, setTransfers] = useState<EnrichedTransfer[]>([]);

  const [fromAccountId, setFromAccountId] = useState<string>('');
  const [toAccountId, setToAccountId] = useState<string>('');
  const [amountInput, setAmountInput] = useState<string>('');
  const [referenceInput, setReferenceInput] = useState<string>(`TRF-${Date.now().toString().slice(-6)}`);
  const [notesInput, setNotesInput] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [transferSuccess, setTransferSuccess] = useState<EnrichedTransfer | null>(null);
  const [actionBanner, setActionBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Reversal confirmation modal state (supports both same-branch & shared allocation)
  const [reversingItem, setReversingItem] = useState<{
    kind: 'internal' | 'shared';
    id: string;
    reference: string;
    fromLabel: string;
    toLabel: string;
    amount: number;
  } | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [reversalError, setReversalError] = useState<string | null>(null);
  const [reversingBusy, setReversingBusy] = useState(false);

  const refreshFromApi = async (scope: string) => {
    setLoadError(null);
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
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to load live PostgreSQL accounts and transfers.');
    }
  };

  useEffect(() => {
    const scope = isSuperAdmin ? currentBranchId : session?.assignedBranch || '';
    refreshFromApi(scope);
  }, [currentBranchId, isSuperAdmin, session]);

  const activeAccounts = useMemo(
    () => accounts.filter((a) => a.status === 'ACTIVE'),
    [accounts]
  );

  // Set default accounts once accounts load
  useEffect(() => {
    if (activeAccounts.length >= 2) {
      if (!activeAccounts.some((a) => a.id === fromAccountId)) {
        setFromAccountId(activeAccounts[0].id);
      }
      if (!activeAccounts.some((a) => a.id === toAccountId) || toAccountId === fromAccountId) {
        const alt = activeAccounts.find((a) => a.id !== (fromAccountId || activeAccounts[0].id));
        setToAccountId(alt?.id || '');
      }
    }
  }, [activeAccounts, fromAccountId, toAccountId]);

  const selectedFromAccount = useMemo(
    () => activeAccounts.find((a) => a.id === fromAccountId),
    [activeAccounts, fromAccountId]
  );

  const selectedToAccount = useMemo(
    () => activeAccounts.find((a) => a.id === toAccountId),
    [activeAccounts, toAccountId]
  );

  const numAmount = Math.max(0, Number(amountInput) || 0);

  const handleExecuteTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setTransferSuccess(null);
    setActionBanner(null);

    const branchId = isSuperAdmin ? currentBranchId : session?.assignedBranch || '';
    if (!branchId || branchId === 'ALL') {
      setFormError('ALL BRANCHES is read-only. Select a concrete branch in the header before executing an internal transfer.');
      return;
    }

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

    const cleanRef = referenceInput.trim() || `TRF-${Date.now().toString().slice(-6)}`;
    const branchName = currentBranch?.name || branchId;

    setSubmitting(true);
    try {
      const apiRes = await accountApiService.executeTransfer({
        branchId,
        fromAccountId,
        toAccountId,
        amount: numAmount,
        reference: cleanRef,
        notes: notesInput.trim() || undefined,
        idempotencyKey: cleanRef,
      });

      const t = apiRes.transfer;
      setTransferSuccess({
        id: t.id,
        reference: t.reference || cleanRef,
        fromAccountId: t.fromAccountId,
        fromAccountName: t.fromAccount?.name || selectedFromAccount?.name || t.fromAccountId,
        toAccountId: t.toAccountId,
        toAccountName: t.toAccount?.name || selectedToAccount?.name || t.toAccountId,
        amount: Number(t.amount || numAmount),
        notes: t.notes || '',
        status: t.status || 'COMPLETED',
        branchId: t.branchId,
        branchName: t.branchName || branchName,
        userId: t.actorUserId || session?.user.id || '',
        userName: session?.user.fullName || 'Authorized Admin',
        timestamp: t.createdAt || new Date().toISOString(),
      });
      setAmountInput('');
      setNotesInput('');
      setReferenceInput(`TRF-${Date.now().toString().slice(-6)}`);
      await refreshFromApi(isSuperAdmin ? currentBranchId : session?.assignedBranch || '');
    } catch (err: any) {
      setFormError(err?.message || 'Failed to execute internal transfer.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReversal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversingItem) return;
    const cleanReason = reversalReason.trim();
    if (cleanReason.length < 3) {
      setReversalError('Please enter a reversal reason (minimum 3 characters).');
      return;
    }

    setReversingBusy(true);
    setReversalError(null);
    setActionBanner(null);
    try {
      if (reversingItem.kind === 'internal') {
        await accountApiService.reverseTransfer(reversingItem.id, cleanReason);
      } else {
        await accountApiService.reverseSharedAllocationTransfer(reversingItem.id, cleanReason);
      }
      const ref = reversingItem.reference;
      setReversingItem(null);
      setReversalReason('');
      setActionBanner({
        type: 'success',
        text: `Transfer ${ref} reversed atomically. Original record preserved with compensating ledger entries.`,
      });
      await refreshFromApi(isSuperAdmin ? currentBranchId : session?.assignedBranch || '');
    } catch (err: any) {
      setReversalError(err?.message || 'Failed to reverse transfer.');
    } finally {
      setReversingBusy(false);
    }
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Header */}
      <div>
        <h2 className="text-lg font-semibold text-slate-900 leading-tight">Internal Account Transfers</h2>
        <p className="text-xs text-slate-500">Reallocate custody funds between physical tills, agent SIMs, and bank accounts</p>
      </div>

      {loadError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between gap-2">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => refreshFromApi(isSuperAdmin ? currentBranchId : session?.assignedBranch || '')}
            className="font-semibold underline cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {actionBanner && (
        <div
          className={cn(
            'p-3 rounded-xl border text-xs font-medium flex items-start gap-2',
            actionBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          )}
        >
          {actionBanner.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
          )}
          <span className="flex-1">{actionBanner.text}</span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="cursor-pointer opacity-70 hover:opacity-100"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Segmented Mode: New Transfer / Shared Allocation (Super Admin) / Transfer History */}
      <div className={cn('grid gap-1 bg-slate-200/70 p-1 rounded-xl', isSuperAdmin ? 'grid-cols-3' : 'grid-cols-2')}>
        <button
          type="button"
          onClick={() => setActiveTab('new')}
          className={cn(
            'py-2 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap',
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
              'py-2 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap',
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
            'py-2 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap',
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

          <fieldset disabled={isAllBranchesMode || submitting} className="space-y-4 disabled:opacity-60">
            <div className="p-5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3.5">
              {/* From Account Selector */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Source Account (Money Out) <span className="text-red-500">*</span>
                </label>
                <select
                  value={fromAccountId}
                  onChange={(e) => setFromAccountId(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 font-medium disabled:bg-slate-100"
                >
                  {activeAccounts.map((a) => (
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
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 font-medium disabled:bg-slate-100"
                >
                  {activeAccounts.map((a) => (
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
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 disabled:bg-slate-100"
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
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs font-mono font-semibold text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 disabled:bg-slate-100"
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
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 disabled:bg-slate-100"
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
                  <span className="text-[10px] font-semibold text-rose-700 block uppercase truncate">From: {selectedFromAccount?.name || 'Source'}</span>
                  <span className="text-sm font-semibold text-rose-900 mt-0.5 block">
                    -Rs {numAmount.toLocaleString()}
                  </span>
                  <span className="text-[10px] text-rose-600 font-medium">Source Custody Out</span>
                </div>

                <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
                  <span className="text-[10px] font-semibold text-emerald-700 block uppercase truncate">To: {selectedToAccount?.name || 'Destination'}</span>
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

            <div className="pt-1">
              <button
                type="submit"
                disabled={isAllBranchesMode || submitting}
                className="w-full h-12 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:bg-slate-300 disabled:cursor-not-allowed active:scale-98 text-white font-semibold text-sm shadow-sm transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <ArrowRightLeft className="h-4 w-4" />
                <span>{submitting ? 'Posting Transfer...' : 'Confirm & Post Transfer'}</span>
              </button>
            </div>
          </fieldset>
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
                setActionBanner(null);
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
                  setActionBanner({
                    type: 'success',
                    text: `Shared allocation ${t.reference} posted (Rs ${Number(t.amount || numAmount).toLocaleString()}).`,
                  });
                  setAmountInput('');
                  setNotesInput('');
                  setReferenceInput(`SHAL-${Date.now().toString().slice(-6)}`);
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
                            {s.branchName} ({s.branchCode}) — Rs {Number(s.currentBalance || 0).toLocaleString()}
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
                              {s.branchName} ({s.branchCode}) — Rs {Number(s.currentBalance || 0).toLocaleString()}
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
                  {sharedHistory.slice(0, 20).map((sh: any) => (
                    <div key={sh.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono font-semibold text-slate-900">{sh.reference}</span>
                          <span className="block text-slate-500 truncate">
                            {sh.fromBranchName} → {sh.toBranchName} · {new Date(sh.createdAt).toLocaleString()}
                          </span>
                          <span className="block text-slate-500">
                            Posted by: <strong className="text-slate-700">{sh.actorUserName || 'Super Admin'}</strong>
                          </span>
                        </div>
                        <div className="text-right shrink-0 space-y-1">
                          <StatusBadge status={sh.status === 'REVERSED' ? 'REVERSED' : 'COMPLETED'} size="sm" />
                          <span className="font-semibold text-slate-900 block">Rs {Number(sh.amount).toLocaleString()}</span>
                        </div>
                      </div>
                      {sh.status === 'REVERSED' && (
                        <div className="p-2 rounded bg-rose-50 border border-rose-200/70 text-[10.5px] text-rose-800">
                          Reversed{sh.reversedByName ? ` by ${sh.reversedByName}` : ''}
                          {sh.reversedAt ? ` · ${new Date(sh.reversedAt).toLocaleString()}` : ''}
                          {sh.reversalReason ? ` — "${sh.reversalReason}"` : ''}
                        </div>
                      )}
                      {sh.status === 'COMPLETED' && isSuperAdmin && (
                        <div className="pt-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              setReversingItem({
                                kind: 'shared',
                                id: sh.id,
                                reference: sh.reference,
                                fromLabel: sh.fromBranchName || sh.fromAccountName,
                                toLabel: sh.toBranchName || sh.toAccountName,
                                amount: Number(sh.amount || 0),
                              });
                              setReversalReason('');
                              setReversalError(null);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Reverse Allocation</span>
                          </button>
                        </div>
                      )}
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
                className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono font-semibold text-slate-900">{tx.reference}</span>
                    <span className="text-[10px] text-slate-400 block sm:inline sm:ml-1.5">
                      {new Date(tx.timestamp).toLocaleString()} · {tx.branchName}
                    </span>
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
                    <span>Posted by: </span>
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

                {tx.status === 'REVERSED' && (
                  <div className="p-2 rounded-lg bg-rose-50 border border-rose-200/80 text-[11px] text-rose-800 space-y-0.5">
                    <span className="font-semibold block">
                      Reversed{tx.reversedByName ? ` by ${tx.reversedByName}` : ''}
                      {tx.reversedAt ? ` · ${new Date(tx.reversedAt).toLocaleString()}` : ''}
                    </span>
                    {tx.reversalReason && (
                      <span className="block text-rose-700">Reason: {tx.reversalReason}</span>
                    )}
                  </div>
                )}

                {tx.status === 'COMPLETED' && (isSuperAdmin || session?.user.role === 'ADMIN') && (
                  <div className="pt-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setReversingItem({
                          kind: 'internal',
                          id: tx.id,
                          reference: tx.reference,
                          fromLabel: tx.fromAccountName,
                          toLabel: tx.toAccountName,
                          amount: tx.amount,
                        });
                        setReversalReason('');
                        setReversalError(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer transition-colors"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Reverse Transfer</span>
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* REVERSAL CONFIRMATION MODAL */}
      {reversingItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmReversal}
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Confirm {reversingItem.kind === 'shared' ? 'Shared Allocation' : 'Transfer'} Reversal
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Posts compensating ledger entries without deleting the original voucher.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReversingItem(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close reversal dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Reference</span>
                <span className="font-mono font-semibold text-slate-900">{reversingItem.reference}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Route</span>
                <span className="font-medium text-slate-800">
                  {reversingItem.fromLabel} → {reversingItem.toLabel}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Amount</span>
                <span className="font-semibold text-rose-700">Rs {reversingItem.amount.toLocaleString()}</span>
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Reversal Reason <span className="text-red-500">*</span>
              </label>
              <textarea
                rows={3}
                required
                minLength={3}
                placeholder="Explain why this transfer is being reversed..."
                value={reversalReason}
                onChange={(e) => setReversalReason(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
              />
            </div>

            {reversalError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {reversalError}
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setReversingItem(null)}
                disabled={reversingBusy}
                className="flex-1 h-10 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={reversingBusy}
                className="flex-1 h-10 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-xs font-semibold text-white cursor-pointer"
              >
                {reversingBusy ? 'Reversing...' : 'Confirm Reversal'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
