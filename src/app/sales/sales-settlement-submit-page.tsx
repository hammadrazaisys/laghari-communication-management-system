import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import {
  shiftApiService,
  CashHandoverRecord,
  HandoverReceiver,
  HandoverReceivingAccount,
} from '../../services/shift/shiftApiService';
import { salesApiService } from '../../services/sales/salesApiService';
import { accountApiService } from '../../services/account/accountApiService';
import { WorkflowPageLayout } from '../../components/layout/workflow-page-layout';
import { Button } from '../../components/ui/button';
import { CurrencyText } from '../../components/ui/currency-text';
import { cn } from '../../utils/cn';

export interface SalesSettlementSubmitPageProps {
  onBack: () => void;
  onSuccess?: () => void;
}

interface SourceAccount {
  id: string;
  name: string;
  accountNumber: string;
  currentBalance: number;
  branchId: string;
}

interface DenominationCounts {
  note5000: number;
  note1000: number;
  note500: number;
  note100: number;
  note50: number;
  note20: number;
  note10: number;
  coins: number;
}

const EMPTY_DENOMS: DenominationCounts = {
  note5000: 0,
  note1000: 0,
  note500: 0,
  note100: 0,
  note50: 0,
  note20: 0,
  note10: 0,
  coins: 0,
};

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ho-${crypto.randomUUID()}`;
  }
  return `ho-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const SalesSettlementSubmitPage: React.FC<SalesSettlementSubmitPageProps> = ({
  onBack,
  onSuccess,
}) => {
  const { session } = useAuth();
  const { currentBranch } = useBranch();

  const userId = session?.user.id || '';
  const branchId = session?.assignedBranch || currentBranch?.id || '';
  const branchName = currentBranch?.name || 'Assigned Branch';
  const scope = branchId && branchId !== 'ALL' ? branchId : undefined;

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeShift, setActiveShift] = useState<any | null>(null);
  const [expectedShiftCash, setExpectedShiftCash] = useState<number | null>(null);
  const [sourceAccounts, setSourceAccounts] = useState<SourceAccount[]>([]);
  const [pendingByAccount, setPendingByAccount] = useState<Record<string, number>>({});
  const [receivers, setReceivers] = useState<HandoverReceiver[]>([]);
  const [receivingAccounts, setReceivingAccounts] = useState<HandoverReceivingAccount[]>([]);

  const [selectedSourceAccountId, setSelectedSourceAccountId] = useState('');
  const [selectedReceiverId, setSelectedReceiverId] = useState('');
  const [selectedDestAccountId, setSelectedDestAccountId] = useState('');
  const [amountMode, setAmountMode] = useState<'FULL' | 'PARTIAL'>('FULL');
  const [handoverAmount, setHandoverAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [denominations, setDenominations] = useState<DenominationCounts>(EMPTY_DENOMS);

  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedHandover, setSubmittedHandover] = useState<CashHandoverRecord | null>(null);

  // Stable idempotency key reused across retries for the same payload draft
  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());
  const lastPayloadSigRef = useRef<string>('');

  const loadFormData = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [shiftRes, accRes, hoRes, recvRes] = await Promise.all([
        salesApiService.getActiveShift(scope),
        accountApiService.listAccounts(scope),
        shiftApiService.listHandovers({ branchId: scope, status: 'PENDING' }),
        shiftApiService.getHandoverReceivers(scope),
      ]);

      const sh = shiftRes?.shift && shiftRes.shift.status === 'ACTIVE' ? shiftRes.shift : null;
      setActiveShift(sh);

      if (sh) {
        try {
          const sum = await shiftApiService.getShiftSummary(sh.id);
          setExpectedShiftCash(Number(sum?.expectedCash ?? sh.openingCash ?? 0));
        } catch {
          setExpectedShiftCash(null);
        }
      } else {
        setExpectedShiftCash(null);
      }

      const assignedCash: SourceAccount[] = (accRes?.accounts || [])
        .filter(
          (a: any) =>
            a.status === 'ACTIVE' &&
            a.type === 'PHYSICAL_CASH' &&
            Array.isArray(a.assignedUserIds) &&
            a.assignedUserIds.includes(userId)
        )
        .map((a: any) => ({
          id: a.id,
          name: a.name,
          accountNumber: a.accountNumber || '',
          currentBalance: Number(a.currentBalance ?? 0),
          branchId: a.branchId,
        }));
      setSourceAccounts(assignedCash);

      const pendingMap: Record<string, number> = {};
      for (const h of hoRes?.handovers || []) {
        if (h.status === 'PENDING' && h.fromAccountId) {
          pendingMap[h.fromAccountId] = (pendingMap[h.fromAccountId] || 0) + Number(h.amount || 0);
        }
      }
      setPendingByAccount(pendingMap);

      const realReceivers = (recvRes?.receivers || []).filter((r) => r.id !== userId);
      setReceivers(realReceivers);
      setReceivingAccounts(recvRes?.receivingAccounts || []);

      if (assignedCash.length > 0) {
        setSelectedSourceAccountId((prev) =>
          assignedCash.some((a) => a.id === prev) ? prev : assignedCash[0].id
        );
      }
      if (realReceivers.length > 0) {
        setSelectedReceiverId((prev) =>
          realReceivers.some((r) => r.id === prev) ? prev : realReceivers[0].id
        );
      }
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load handover accounts and supervisors.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!userId) return;
    loadFormData();
  }, [userId, scope]);

  const selectedSourceAccount = useMemo(
    () => sourceAccounts.find((a) => a.id === selectedSourceAccountId) || null,
    [sourceAccounts, selectedSourceAccountId]
  );

  const selectedReceiver = useMemo(
    () => receivers.find((r) => r.id === selectedReceiverId) || null,
    [receivers, selectedReceiverId]
  );

  // Filter management receiving accounts authorized for the selected receiver
  const eligibleDestAccounts = useMemo(() => {
    if (!selectedReceiver) return [];
    return receivingAccounts.filter((acc) => {
      if (acc.id === selectedSourceAccountId) return false;
      if (acc.assignedUserIds.length === 0) return true;
      if (acc.assignedUserIds.includes(selectedReceiver.id)) return true;
      if (selectedReceiver.role === 'SUPER_ADMIN' && acc.isManagementVault) return true;
      return false;
    });
  }, [receivingAccounts, selectedReceiver, selectedSourceAccountId]);

  useEffect(() => {
    if (eligibleDestAccounts.length === 0) {
      setSelectedDestAccountId('');
      return;
    }
    setSelectedDestAccountId((prev) =>
      eligibleDestAccounts.some((a) => a.id === prev) ? prev : eligibleDestAccounts[0].id
    );
  }, [eligibleDestAccounts]);

  const pendingForSelectedSource = selectedSourceAccount
    ? pendingByAccount[selectedSourceAccount.id] || 0
    : 0;

  const maxTransferable = selectedSourceAccount
    ? Math.max(0, Math.round((selectedSourceAccount.currentBalance - pendingForSelectedSource) * 100) / 100)
    : 0;

  // Keep Full Amount synced to ledger-backed available cash (never Shift.openingCash!)
  useEffect(() => {
    if (amountMode === 'FULL') {
      setHandoverAmount(maxTransferable > 0 ? String(maxTransferable) : '');
    }
  }, [amountMode, maxTransferable]);

  const hasAnyDenoms = useMemo(
    () => Object.values(denominations).some((v) => v > 0),
    [denominations]
  );

  const handleDenominationChange = (field: keyof DenominationCounts, val: string) => {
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
        setAmountMode('PARTIAL');
        setHandoverAmount(String(total));
      }
      return updated;
    });
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isSubmitting) return;
    setFormError(null);

    if (!activeShift) {
      setFormError('An active shift is required to submit a till cash handover.');
      return;
    }
    const concreteBranchId = activeShift.branchId || branchId;
    if (!concreteBranchId || concreteBranchId === 'ALL') {
      setFormError('A concrete assigned branch is required.');
      return;
    }
    if (!selectedSourceAccount) {
      setFormError('Please select a valid assigned source cash account.');
      return;
    }
    if (!selectedReceiver) {
      setFormError('Please select an active Admin or Super Admin receiver.');
      return;
    }
    if (selectedReceiver.id === userId) {
      setFormError('Self-transfer is blocked. Choose another authorized Admin or Super Admin.');
      return;
    }
    if (!selectedDestAccountId) {
      setFormError(
        'No eligible management cash account is available. Ask Admin/Super Admin to create and assign a receiving cash account.'
      );
      return;
    }
    if (selectedDestAccountId === selectedSourceAccount.id) {
      setFormError('Source and receiving cash accounts must be different.');
      return;
    }

    const amt = Math.round((parseFloat(handoverAmount) || 0) * 100) / 100;
    if (!Number.isFinite(amt) || amt <= 0) {
      setFormError('Settlement amount must be greater than zero.');
      return;
    }
    if (amt > maxTransferable) {
      setFormError(
        `Amount exceeds transferable ledger balance. Available after pending reservations: Rs ${maxTransferable.toLocaleString()} (Ledger: Rs ${selectedSourceAccount.currentBalance.toLocaleString()}, Pending: Rs ${pendingForSelectedSource.toLocaleString()}). Shift opening cash metadata is not transferable.`
      );
      return;
    }

    const payloadSig = JSON.stringify({
      branchId: concreteBranchId,
      shiftId: activeShift.id,
      fromAccountId: selectedSourceAccount.id,
      toUserId: selectedReceiver.id,
      toAccountId: selectedDestAccountId,
      amount: amt,
      notes: notes.trim(),
      denominations: hasAnyDenoms ? denominations : null,
    });

    if (lastPayloadSigRef.current !== payloadSig) {
      idempotencyKeyRef.current = generateIdempotencyKey();
      lastPayloadSigRef.current = payloadSig;
    }

    setIsSubmitting(true);
    try {
      const res = await shiftApiService.createHandover({
        branchId: concreteBranchId,
        shiftId: activeShift.id,
        fromAccountId: selectedSourceAccount.id,
        toUserId: selectedReceiver.id,
        toAccountId: selectedDestAccountId,
        amount: amt,
        notes: notes.trim() || undefined,
        denominations: hasAnyDenoms ? (denominations as unknown as Record<string, number>) : undefined,
        idempotencyKey: idempotencyKeyRef.current,
      });

      setSubmittedHandover(res.handover);
      // Reset idempotency key for any future separate handover
      idempotencyKeyRef.current = generateIdempotencyKey();
      lastPayloadSigRef.current = '';
      // Refresh live balances & pending reservations
      await loadFormData();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to submit cash handover. Please retry.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (submittedHandover) {
    return (
      <WorkflowPageLayout
        title="Handover Submitted"
        subtitle="Pending Receiver Acceptance"
        branchLabel={branchName}
        isBranchLocked={true}
        onBack={() => (onSuccess ? onSuccess() : onBack())}
        testId="sales-settlement-submit-success"
        footer={
          <Button
            type="button"
            variant="primary"
            onClick={() => (onSuccess ? onSuccess() : onBack())}
            className="w-full h-11 text-xs font-semibold"
          >
            Back to Account Settlement
          </Button>
        }
      >
        <div className="space-y-3.5 text-xs">
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 space-y-2">
            <div className="flex items-center gap-2 font-semibold text-sm text-emerald-800">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
              <span>Pending Acceptance</span>
            </div>
            <p className="text-[11.5px] text-emerald-900">
              Your till cash handover has been recorded in PostgreSQL and is waiting for{' '}
              <strong>{submittedHandover.toUserName || 'the receiving supervisor'}</strong> to
              verify and accept.
            </p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
            <div className="flex justify-between py-1 border-b border-slate-100">
              <span className="text-slate-500">Handover Reference:</span>
              <span className="font-mono font-semibold text-slate-900">
                {submittedHandover.handoverNo}
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100">
              <span className="text-slate-500">Status:</span>
              <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 font-semibold text-[10.5px]">
                Pending Acceptance
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100">
              <span className="text-slate-500">Amount:</span>
              <CurrencyText
                amount={Number(submittedHandover.amount || 0)}
                size="sm"
                className="font-semibold text-slate-900"
              />
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100">
              <span className="text-slate-500">From Till:</span>
              <span className="font-medium text-slate-800">
                {submittedHandover.fromAccountName || 'Source Cash Till'}
              </span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-slate-500">To Account:</span>
              <span className="font-medium text-slate-800">
                {submittedHandover.toAccountName || 'Management Safe'}
              </span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-orange-50/75 border border-orange-200/80 flex items-start gap-2 text-[11px] text-orange-950">
            <Info className="h-4 w-4 text-orange-600 shrink-0 mt-0.5" />
            <span>
              No account balance has been debited or credited yet. Ledger entries are posted
              atomically only when the receiving Admin or Super Admin accepts this handover.
            </span>
          </div>
        </div>
      </WorkflowPageLayout>
    );
  }

  const noEligibleManagementAccount = !isLoading && !loadError && eligibleDestAccounts.length === 0;
  const submitDisabled =
    isLoading ||
    isSubmitting ||
    !activeShift ||
    sourceAccounts.length === 0 ||
    receivers.length === 0 ||
    noEligibleManagementAccount ||
    maxTransferable <= 0;

  return (
    <WorkflowPageLayout
      title="Submit Till Handover"
      subtitle="Ledger-Backed Cash Transfer to Management"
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
            disabled={submitDisabled}
            onClick={() => handleSubmit()}
            className="flex-[1.5] h-10 text-xs font-semibold shadow-sm"
          >
            {isSubmitting ? 'Submitting...' : 'Submit Handover'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
        {isLoading && (
          <div className="p-4 rounded-xl bg-white border border-stone-200 text-center text-stone-500">
            Loading live shift, cash accounts, and authorized receivers...
          </div>
        )}

        {loadError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-medium flex items-start gap-2">
            <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p>{loadError}</p>
              <button
                type="button"
                onClick={loadFormData}
                className="underline font-semibold cursor-pointer"
              >
                Retry loading
              </button>
            </div>
          </div>
        )}

        {formError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold flex items-start gap-2">
            <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        {!isLoading && !loadError && !activeShift && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            <span>An active shift is required before submitting a till cash handover.</span>
          </div>
        )}

        {!isLoading && !loadError && sourceAccounts.length === 0 && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-medium flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              No active physical cash till account is assigned to your user in this branch.
            </span>
          </div>
        )}

        {noEligibleManagementAccount && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 font-medium flex items-start gap-2.5">
            <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              No eligible management cash account is available. Ask Admin/Super Admin to create and
              assign a receiving cash account.
            </span>
          </div>
        )}

        {/* Shift Reference Summary */}
        {!isLoading && activeShift && (
          <section className="bg-slate-900 text-white rounded-xl p-3.5 space-y-2">
            <div className="flex justify-between items-center text-[11px] text-slate-300">
              <span className="font-mono">{activeShift.shiftNo || 'Active Shift'}</span>
              <span className="bg-white/10 px-2 py-0.5 rounded text-[10px]">Reference vs Ledger</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2 rounded-lg bg-white/5 border border-white/10">
                <span className="text-[9.5px] text-slate-300 block">Shift Opening</span>
                <span className="text-xs font-mono font-semibold text-amber-300">
                  Rs {Number(activeShift.openingCash || 0).toLocaleString()}
                </span>
              </div>
              <div className="p-2 rounded-lg bg-white/5 border border-white/10">
                <span className="text-[9.5px] text-slate-300 block">Expected Shift</span>
                <span className="text-xs font-mono font-semibold text-slate-100">
                  {expectedShiftCash !== null ? `Rs ${expectedShiftCash.toLocaleString()}` : '—'}
                </span>
              </div>
              <div className="p-2 rounded-lg bg-orange-500/20 border border-orange-400/40">
                <span className="text-[9.5px] text-orange-200 block">Transferable</span>
                <span className="text-xs font-mono font-semibold text-orange-300">
                  Rs {maxTransferable.toLocaleString()}
                </span>
              </div>
            </div>
          </section>
        )}

        {/* Accounts & Receiver Selection */}
        <section className="bg-white rounded-xl p-3.5 border border-stone-200/90 space-y-3">
          <div className="space-y-1">
            <label className="font-semibold text-stone-800 block">1. Source Cash Account</label>
            <select
              value={selectedSourceAccountId}
              onChange={(e) => setSelectedSourceAccountId(e.target.value)}
              disabled={sourceAccounts.length === 0 || isSubmitting}
              className="w-full h-10 px-2.5 rounded-lg border border-stone-300 text-xs font-semibold text-stone-800 bg-white disabled:bg-stone-50"
            >
              {sourceAccounts.length === 0 && <option value="">No assigned cash account</option>}
              {sourceAccounts.map((a) => {
                const pending = pendingByAccount[a.id] || 0;
                const avail = Math.max(0, a.currentBalance - pending);
                return (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.accountNumber}) — Avail Rs {avail.toLocaleString()}
                  </option>
                );
              })}
            </select>
            {selectedSourceAccount && (
              <p className="text-[10.5px] text-stone-500">
                Ledger Balance: <strong>Rs {selectedSourceAccount.currentBalance.toLocaleString()}</strong>
                {pendingForSelectedSource > 0 && (
                  <> · Pending Outgoing: <strong className="text-amber-700">Rs {pendingForSelectedSource.toLocaleString()}</strong></>
                )}
              </p>
            )}
          </div>

          <div className="space-y-1">
            <label className="font-semibold text-stone-800 block">
              2. Receiving Admin / Super Admin
            </label>
            <select
              value={selectedReceiverId}
              onChange={(e) => setSelectedReceiverId(e.target.value)}
              disabled={receivers.length === 0 || isSubmitting}
              className="w-full h-10 px-2.5 rounded-lg border border-stone-300 text-xs font-semibold text-stone-800 bg-white disabled:bg-stone-50"
            >
              {receivers.length === 0 && <option value="">No active Admin/Super Admin found</option>}
              {receivers.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.fullName} ({r.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Branch Admin'})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="font-semibold text-stone-800 block">3. Receiving Cash Account</label>
            <select
              value={selectedDestAccountId}
              onChange={(e) => setSelectedDestAccountId(e.target.value)}
              disabled={eligibleDestAccounts.length === 0 || isSubmitting}
              className="w-full h-10 px-2.5 rounded-lg border border-stone-300 text-xs font-semibold text-stone-800 bg-white disabled:bg-stone-50"
            >
              {eligibleDestAccounts.length === 0 && (
                <option value="">No eligible management cash account</option>
              )}
              {eligibleDestAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({acc.accountNumber})
                </option>
              ))}
            </select>
          </div>
        </section>

        {/* Settlement Amount */}
        <section className="bg-white rounded-xl p-3.5 border border-stone-200/90 space-y-3">
          <div className="flex items-center justify-between">
            <label className="font-semibold text-stone-800">4. Settlement Amount (PKR)</label>
            <span className="text-[10.5px] text-stone-500">
              Max: <strong className="font-mono text-stone-800">Rs {maxTransferable.toLocaleString()}</strong>
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-stone-100 border border-stone-200">
            <button
              type="button"
              onClick={() => setAmountMode('FULL')}
              className={cn(
                'h-8 rounded-md text-xs font-semibold transition-all cursor-pointer',
                amountMode === 'FULL'
                  ? 'bg-orange-500 text-white shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              )}
            >
              Full Amount
            </button>
            <button
              type="button"
              onClick={() => {
                setAmountMode('PARTIAL');
                if (handoverAmount === String(maxTransferable)) setHandoverAmount('');
              }}
              className={cn(
                'h-8 rounded-md text-xs font-semibold transition-all cursor-pointer',
                amountMode === 'PARTIAL'
                  ? 'bg-orange-500 text-white shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              )}
            >
              Partial Amount
            </button>
          </div>

          <div className="relative">
            <span className="absolute left-3 top-2.5 text-xs font-semibold text-stone-400">Rs.</span>
            <input
              type="number"
              min={0.01}
              max={maxTransferable > 0 ? maxTransferable : undefined}
              step="0.01"
              value={handoverAmount}
              readOnly={amountMode === 'FULL'}
              onChange={(e) => {
                setAmountMode('PARTIAL');
                setHandoverAmount(e.target.value);
              }}
              placeholder={maxTransferable > 0 ? `Up to ${maxTransferable}` : '0'}
              className={cn(
                'w-full h-10 pl-10 pr-3 rounded-lg border border-stone-300 text-sm font-mono font-semibold text-stone-900 focus:outline-none focus:border-orange-500',
                amountMode === 'FULL' && 'bg-stone-50 text-stone-700'
              )}
            />
          </div>

          {maxTransferable <= 0 && !isLoading && (
            <p className="text-[11px] text-amber-800 font-medium">
              No transferable ledger cash is currently available after pending reservations.
            </p>
          )}
        </section>

        {/* Optional Notes & Denominations */}
        <section className="bg-white rounded-xl p-3.5 border border-stone-200/90 space-y-2.5">
          <div className="space-y-1">
            <label className="font-semibold text-stone-800 block">5. Handover Notes (Optional)</label>
            <input
              type="text"
              maxLength={255}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Mid-day safe drop"
              className="w-full h-9 px-2.5 rounded-lg border border-stone-300 text-xs text-stone-900 focus:outline-none focus:border-orange-500"
            />
          </div>

          <div className="pt-1 space-y-2">
            <div className="flex justify-between items-center">
              <label className="font-semibold text-stone-800">
                6. Denomination Breakdown (Optional)
              </label>
              <span className="text-[10px] text-stone-400">Auto-fills partial amount</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              {[5000, 1000, 500, 100, 50, 20, 10].map((d) => {
                const key = `note${d}` as keyof DenominationCounts;
                return (
                  <div key={d} className="flex items-center gap-1.5">
                    <span className="w-12 text-stone-500 font-mono">Rs {d}×</span>
                    <input
                      type="number"
                      min={0}
                      value={denominations[key] === 0 ? '' : denominations[key]}
                      placeholder="0"
                      onChange={(e) => handleDenominationChange(key, e.target.value)}
                      className="w-full h-8 px-2 rounded-lg border border-stone-200 text-xs font-mono font-semibold"
                    />
                  </div>
                );
              })}
              <div className="flex items-center gap-1.5">
                <span className="w-12 text-stone-500 font-mono">Coins</span>
                <input
                  type="number"
                  min={0}
                  value={denominations.coins === 0 ? '' : denominations.coins}
                  placeholder="0"
                  onChange={(e) => handleDenominationChange('coins', e.target.value)}
                  className="w-full h-8 px-2 rounded-lg border border-stone-200 text-xs font-mono font-semibold"
                />
              </div>
            </div>
          </div>
        </section>

        <div className="p-3 rounded-xl bg-orange-50/75 border border-orange-200/80 flex items-start gap-2 text-[11px] text-orange-950">
          <Info className="h-4 w-4 text-orange-600 shrink-0 mt-0.5" />
          <span>
            Submitting creates a <strong>Pending</strong> custody handover request. No funds move
            until the selected Admin or Super Admin accepts it.
          </span>
        </div>
      </form>
    </WorkflowPageLayout>
  );
};
