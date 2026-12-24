import React, { useState, useEffect, useCallback } from 'react';
import {
  MoneyServiceTransaction,
} from '../../types/moneyService';
import { moneyServicesApiService } from '../../services/moneyService/moneyServicesApiService';
import { CurrencyText } from '../ui/currency-text';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import { Button } from '../ui/button';
import {
  Send,
  ArrowDownLeft,
  ArrowRightLeft,
  Banknote,
  Wallet,
  AlertCircle,
  CheckCircle2,
  Receipt,
  RotateCcw,
  ScanLine,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface MoneyServiceDetailModalProps {
  transaction: MoneyServiceTransaction | null;
  transactionId?: string;
  isOpen?: boolean;
  onClose: () => void;
  canRequestReversal?: boolean;
}

function mapApiTxnToDetail(t: any): MoneyServiceTransaction {
  const principal = Number(t.principalAmount ?? t.serviceAmount ?? 0);
  const fee = Number(t.serviceCharge ?? t.feeAmount ?? 0);
  const serviceType = String(t.serviceType || t.transactionType || 'OTHER_SERVICE');
  const isCashOut = serviceType === 'CASH_OUT' || t.direction === 'INBOUND';
  const customerPays = isCashOut ? 0 : principal + fee;
  const customerReceives = isCashOut ? Math.max(0, principal - fee) : 0;
  const cashEffect = isCashOut ? -Math.max(0, principal - fee) : principal + fee;
  const walletEffect = isCashOut ? principal : -principal;
  const createdAt = t.createdAt || new Date().toISOString();
  const formattedDate = new Date(createdAt).toLocaleString('en-PK', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const latestReq = t.reversalRequest || null;
  const derivedReversalStatus =
    t.status === 'REVERSED' || t.reversal
      ? 'REVERSED'
      : t.reversalStatus || latestReq?.status || 'NONE';

  return {
    id: t.id,
    transactionNo: t.txnNo || t.transactionNo || t.id,
    transactionType: serviceType as MoneyServiceTransaction['transactionType'],
    direction: t.direction || (isCashOut ? 'INBOUND' : 'OUTBOUND'),
    providerName: t.providerName || 'Provider',
    serviceAmount: principal,
    feeAmount: fee,
    feeIncome: fee,
    customerPays,
    customerReceives,
    cashEffect,
    walletEffect,
    cashAccountId: t.cashAccountId || '',
    cashAccountName: t.cashAccountName || 'Physical Cash Till',
    sourceAccountId: t.digitalAccountId || '',
    sourceAccountName: t.digitalAccountName || t.providerName || 'Digital Wallet',
    officialReference: t.providerRef || t.officialReference || '—',
    customerMobile: t.senderPhone || t.recipientPhone || t.customerMobile || '',
    destinationReference: t.recipientPhone || t.destinationReference || '',
    senderReference: t.senderPhone || t.senderReference || '',
    branchId: t.branchId,
    branchName: t.branchName || t.branchId,
    shiftId: t.shiftNo || t.shiftId || '—',
    rawShiftId: t.shiftId || null,
    counterName: t.counterName || 'Counter',
    userId: t.userId,
    userName: t.userName || t.userId || 'Staff',
    userRole: t.userRole || 'SALES',
    postedAt: formattedDate,
    status: t.status || 'POSTED',
    reversalStatus: derivedReversalStatus,
    reversalReason: t.reversal?.reason || latestReq?.reason || t.reversalReason || undefined,
    reversalRequestId: latestReq?.id,
    reversalRequest: latestReq,
    reversalTransactionId: t.reversal?.id,
    reversedBy: t.reversedByName || t.reversal?.approvedById || undefined,
    reversedAt: t.reversal?.approvedAt
      ? new Date(t.reversal.approvedAt).toLocaleString('en-PK')
      : undefined,
    notes: t.notes || undefined,
    scanId: t.source === 'AI_RECEIPT' ? t.draftId || 'AI_RECEIPT' : undefined,
    feeSnapshot: { feeRuleName: 'Applied Charge' },
  } as unknown as MoneyServiceTransaction;
}

export const MoneyServiceDetailModal: React.FC<MoneyServiceDetailModalProps> = ({
  transaction: initialTransaction,
  transactionId,
  isOpen = true,
  onClose,
  canRequestReversal = true,
}) => {
  const { session } = useAuth();
  const { currentBranchId, branches } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const canReverse = session?.user.role === 'SUPER_ADMIN' || session?.user.role === 'ADMIN';

  const [fetchedTransaction, setFetchedTransaction] = useState<MoneyServiceTransaction | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isNotFound, setIsNotFound] = useState(false);

  const [reversalMode, setReversalMode] = useState<'NONE' | 'REQUEST' | 'DIRECT'>('NONE');
  const [reasonDescription, setReasonDescription] = useState('');
  const [requestIdempotencyKey, setRequestIdempotencyKey] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const loadTransaction = useCallback(async (id: string) => {
    setIsLoading(true);
    setLoadError(null);
    setIsNotFound(false);
    try {
      const res = await moneyServicesApiService.getTransaction(id);
      if (res?.transaction) {
        setFetchedTransaction(mapApiTxnToDetail(res.transaction));
      } else {
        setFetchedTransaction(null);
        setIsNotFound(true);
      }
    } catch (err: any) {
      setFetchedTransaction(null);
      const status = err?.status ?? err?.statusCode;
      if (status === 404) {
        setIsNotFound(true);
      } else {
        setLoadError(err?.message || 'Unable to load money service transaction from server.');
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    if (initialTransaction && (!transactionId || initialTransaction.id === transactionId)) {
      setFetchedTransaction(null);
      setIsLoading(false);
      setLoadError(null);
      setIsNotFound(false);
      return;
    }
    if (transactionId) {
      loadTransaction(transactionId);
    }
  }, [isOpen, transactionId, initialTransaction, loadTransaction]);

  if (!isOpen) return null;

  const transaction = fetchedTransaction || initialTransaction;
  const reversalReqMeta = (transaction as any)?.reversalRequest || null;
  const canOpenRequestReversal =
    Boolean(transaction) &&
    transaction!.status === 'POSTED' &&
    transaction!.reversalStatus !== 'REQUESTED' &&
    transaction!.reversalStatus !== 'REVERSED' &&
    canRequestReversal;
  const canOpenDirectReverse = canOpenRequestReversal && canReverse;

  const branchLabel = transaction
    ? branches.find((b) => b.id === transaction.branchId)?.name || transaction.branchName || transaction.branchId
    : currentBranchId === 'ALL'
      ? 'All Branches'
      : branches.find((b) => b.id === currentBranchId)?.name || currentBranchId;

  if (isLoading) {
    return (
      <WorkflowPageLayout
        title="Money Service Detail"
        subtitle="Loading transaction..."
        branchLabel={branchLabel}
        isBranchLocked={!isSuperAdmin}
        isAllBranches={currentBranchId === 'ALL'}
        onBack={onClose}
        testId="money-service-detail-page"
      >
        <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-xs text-slate-500">
          Loading transaction details from PostgreSQL...
        </div>
      </WorkflowPageLayout>
    );
  }

  if (loadError) {
    return (
      <WorkflowPageLayout
        title="Money Service Detail"
        subtitle="Error Loading Transaction"
        branchLabel={branchLabel}
        isBranchLocked={!isSuperAdmin}
        isAllBranches={currentBranchId === 'ALL'}
        onBack={onClose}
        testId="money-service-detail-page"
      >
        <div className="p-6 text-center bg-rose-50 rounded-xl border border-rose-200 space-y-3">
          <AlertCircle className="h-8 w-8 mx-auto text-rose-500" />
          <p className="text-xs font-semibold text-rose-800">{loadError}</p>
          <div className="flex items-center justify-center gap-2">
            {transactionId && (
              <Button size="sm" variant="outline" onClick={() => loadTransaction(transactionId)}>
                Retry
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={onClose}>
              Back
            </Button>
          </div>
        </div>
      </WorkflowPageLayout>
    );
  }

  if (!transaction || isNotFound) {
    return (
      <WorkflowPageLayout
        title="Money Service Detail"
        subtitle="Record Not Found"
        branchLabel={branchLabel}
        isBranchLocked={!isSuperAdmin}
        isAllBranches={currentBranchId === 'ALL'}
        onBack={onClose}
        testId="money-service-detail-page"
      >
        <div className="p-8 text-center bg-white rounded-xl border border-slate-200 space-y-3">
          <Receipt className="h-8 w-8 mx-auto text-slate-300" />
          <p className="text-xs font-semibold text-slate-700">Money service transaction not found.</p>
          <Button size="sm" variant="outline" onClick={onClose}>
            Back to Money Services
          </Button>
        </div>
      </WorkflowPageLayout>
    );
  }

  const handleOpenReversal = (mode: 'REQUEST' | 'DIRECT') => {
    setReversalMode(mode);
    setReasonDescription('');
    setErrorMsg(null);
    setSuccessNotice(null);
    if (mode === 'REQUEST') {
      const rand =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      setRequestIdempotencyKey(`msrevreq-${transaction.id}-${rand}`);
    }
  };

  const handleSubmitReversal = async (e: React.FormEvent) => {
    e.preventDefault();
    const reason = reasonDescription.trim();
    if (reason.length < 3) {
      setErrorMsg('Please enter a detailed explanation (at least 3 characters).');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      if (reversalMode === 'REQUEST') {
        await moneyServicesApiService.createReversalRequest({
          transactionId: transaction.id,
          shiftId: (transaction as any)?.rawShiftId || null,
          reason,
          idempotencyKey: requestIdempotencyKey || undefined,
        });
        setSuccessNotice(
          'Reversal request submitted. An independent Admin / Super Admin must review and approve it.'
        );
      } else {
        await moneyServicesApiService.reverseTransaction({
          transactionId: transaction.id,
          branchId: transaction.branchId,
          reason,
        });
        setSuccessNotice('Transaction reversed atomically with paired ledger entries.');
      }
      setReversalMode('NONE');
      await loadTransaction(transaction.id);
    } catch (err: any) {
      const status = err?.status ?? err?.statusCode;
      setErrorMsg(
        err?.message ||
          (reversalMode === 'REQUEST'
            ? 'Failed to submit reversal request.'
            : 'Failed to reverse transaction.')
      );
      if (status === 409) {
        await loadTransaction(transaction.id);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <WorkflowPageLayout
      title={transaction.transactionNo}
      subtitle={`${transaction.providerName} · ${transaction.transactionType.replace('_', ' ')}`}
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      onBack={onClose}
      testId="money-service-detail-page"
      footer={
        <>
          {canOpenRequestReversal && reversalMode === 'NONE' ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenReversal('REQUEST')}
              className="flex-1 h-10 text-xs font-semibold border-amber-300 text-amber-800 hover:bg-amber-50 flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Request Reversal</span>
            </Button>
          ) : null}
          {canOpenDirectReverse && reversalMode === 'NONE' ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenReversal('DIRECT')}
              className="flex-1 h-10 text-xs font-semibold border-rose-200 text-rose-700 hover:bg-rose-50 flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Direct Reverse</span>
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="flex-1 h-10 text-xs font-semibold border-stone-300 text-stone-700"
          >
            Back
          </Button>
        </>
      }
    >
      <div className="space-y-4">
          {successNotice && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-xs text-emerald-800">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>{successNotice}</span>
            </div>
          )}

          {errorMsg && reversalMode === 'NONE' && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center gap-2 text-xs text-rose-800">
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Reversal Status Banner if requested/rejected/reversed */}
          {transaction.reversalStatus === 'REQUESTED' && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-amber-900">
                <AlertCircle className="h-4 w-4 text-amber-600" />
                <span>Reversal Requested (Pending Approval)</span>
              </div>
              <p className="text-[11px] text-amber-800 leading-snug">
                {transaction.reversalReason || 'Transaction flagged for reversal by counter staff.'}
              </p>
              {reversalReqMeta && (
                <p className="text-[10px] text-amber-700">
                  Requested by <strong>{reversalReqMeta.requestedByName || reversalReqMeta.requestedById}</strong>
                  {reversalReqMeta.createdAt
                    ? ` · ${new Date(reversalReqMeta.createdAt).toLocaleString('en-PK')}`
                    : ''}
                  . Duplicate requests are blocked until reviewed.
                </p>
              )}
            </div>
          )}

          {transaction.reversalStatus === 'REJECTED' && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-300 text-xs space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                <AlertCircle className="h-4 w-4 text-slate-600" />
                <span>Previous Reversal Request Rejected</span>
              </div>
              {reversalReqMeta?.resolutionNotes && (
                <p className="text-[11px] text-slate-700 leading-snug">
                  Reviewer notes: {reversalReqMeta.resolutionNotes}
                </p>
              )}
              {reversalReqMeta && (
                <p className="text-[10px] text-slate-500">
                  Reviewed by <strong>{reversalReqMeta.reviewedByName || reversalReqMeta.reviewedById || 'Management'}</strong>
                  {reversalReqMeta.reviewedAt
                    ? ` · ${new Date(reversalReqMeta.reviewedAt).toLocaleString('en-PK')}`
                    : ''}
                </p>
              )}
            </div>
          )}

          {transaction.status === 'REVERSED' && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-rose-900">
                <RotateCcw className="h-4 w-4 text-rose-600" />
                <span>Transaction Reversed</span>
              </div>
              <p className="text-[11px] text-rose-700">
                Linked Reversal: <strong>{transaction.reversalTransactionId}</strong>
              </p>
              {transaction.reversalReason && (
                <p className="text-[11px] text-rose-700">Reason: {transaction.reversalReason}</p>
              )}
              <p className="text-[10px] text-rose-600">
                Approved by {transaction.reversedBy || 'Management'} at {transaction.reversedAt}
              </p>
            </div>
          )}

          {/* Primary Amount Card */}
          <div className="p-4 rounded-xl bg-[#FCFBF9] border border-slate-200 shadow-2xs">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 font-medium">Service Principal Amount</span>
              <CurrencyText amount={transaction.serviceAmount} size="lg" className="font-semibold text-slate-900" />
            </div>

            <div className="mt-3 pt-3 border-t border-slate-200/80 space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span>Service Fee ({transaction.feeSnapshot?.feeRuleName || 'Standard'}):</span>
                <span className="font-semibold text-slate-900">Rs {transaction.feeAmount.toLocaleString()}</span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>Customer Cash Handled:</span>
                <span className="font-semibold text-orange-600">
                  {transaction.transactionType === 'SEND_MONEY'
                    ? `Paid: Rs ${transaction.customerPays.toLocaleString()}`
                    : `Received: Rs ${transaction.customerReceives.toLocaleString()}`}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-500 text-[11px]">
                <span>Classified Fee Income:</span>
                <span className="font-semibold text-emerald-700">+Rs {transaction.feeIncome.toLocaleString()}</span>
              </div>
            </div>
          </div>

          {/* Account Effects Card */}
          <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-2.5">
            <h4 className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Account Ledger Impacts
            </h4>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                <div className="flex items-center gap-1.5 text-slate-500 text-[10px] font-semibold">
                  <Banknote className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Physical Cash Till</span>
                </div>
                <p className="font-semibold text-slate-900 truncate text-[11px]">
                  {transaction.cashAccountName}
                </p>
                <p className={cn('text-xs font-semibold', transaction.cashEffect >= 0 ? 'text-emerald-700' : 'text-rose-600')}>
                  {transaction.cashEffect >= 0 ? '+' : ''}Rs {transaction.cashEffect.toLocaleString()}
                </p>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                <div className="flex items-center gap-1.5 text-slate-500 text-[10px] font-semibold">
                  <Wallet className="h-3.5 w-3.5 text-slate-600" />
                  <span>Digital Float</span>
                </div>
                <p className="font-semibold text-slate-900 truncate text-[11px]">
                  {transaction.sourceAccountName}
                </p>
                <p className={cn('text-xs font-semibold', transaction.walletEffect >= 0 ? 'text-emerald-700' : 'text-rose-600')}>
                  {transaction.walletEffect >= 0 ? '+' : ''}Rs {transaction.walletEffect.toLocaleString()}
                </p>
              </div>
            </div>
          </div>

          {/* Customer & Reference Details */}
          <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-2 text-xs">
            <h4 className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Reference & Counterparty
            </h4>
            <div className="divide-y divide-slate-100 space-y-1.5 pt-1">
              <div className="flex items-center justify-between pt-1">
                <span className="text-slate-500">Official Provider TRX ID:</span>
                <span className="font-mono font-semibold text-slate-900 bg-slate-100 px-2 py-0.5 rounded-md">
                  {transaction.officialReference}
                </span>
              </div>
              <div className="flex items-center justify-between pt-1.5">
                <span className="text-slate-500">Customer Mobile:</span>
                <span className="font-mono font-semibold text-slate-800">
                  {transaction.customerMobile || 'Not provided'}
                </span>
              </div>
              {transaction.destinationReference && (
                <div className="flex items-center justify-between pt-1.5">
                  <span className="text-slate-500">Recipient Account / Mobile:</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {transaction.destinationReference}
                  </span>
                </div>
              )}
              {transaction.senderReference && (
                <div className="flex items-center justify-between pt-1.5">
                  <span className="text-slate-500">Sender Reference / CNIC:</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {transaction.senderReference}
                  </span>
                </div>
              )}
              {transaction.scanId && (
                <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 mt-1">
                  <span className="text-slate-500">Optical Scan Ingestion:</span>
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-orange-700 bg-orange-50 border border-orange-200 px-2 py-0.5 rounded">
                    <ScanLine className="h-3 w-3 text-orange-600" />
                    {transaction.scanId}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Audit Attribution */}
          <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-2 text-xs">
            <h4 className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Audit Attribution
            </h4>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div>
                <span className="text-slate-400 block">Branch & Counter:</span>
                <span className="font-medium text-slate-800">{transaction.branchName} · {transaction.counterName}</span>
              </div>
              <div>
                <span className="text-slate-400 block">Shift Reference:</span>
                <span className="font-medium font-mono text-slate-800">{transaction.shiftId}</span>
              </div>
              <div>
                <span className="text-slate-400 block">Posted By:</span>
                <span className="font-medium text-slate-800">{transaction.userName} ({transaction.userRole})</span>
              </div>
              <div>
                <span className="text-slate-400 block">Posted At:</span>
                <span className="font-medium text-slate-800">{transaction.postedAt}</span>
              </div>
            </div>
            {transaction.notes && (
              <div className="pt-2 border-t border-slate-100">
                <span className="text-slate-400 block text-[10px]">Notes:</span>
                <p className="text-slate-700 italic text-[11px]">{transaction.notes}</p>
              </div>
            )}
          </div>

          {/* REVERSAL FORM (Request Reversal Queue or Direct Reverse for Management) */}
          {reversalMode !== 'NONE' && (
            <form
              onSubmit={handleSubmitReversal}
              className={cn(
                'p-4 rounded-xl border space-y-3',
                reversalMode === 'REQUEST'
                  ? 'bg-amber-50/80 border-amber-300'
                  : 'bg-rose-50/80 border-rose-300'
              )}
            >
              <div className="flex items-center justify-between">
                <h4
                  className={cn(
                    'text-xs font-semibold flex items-center gap-1.5',
                    reversalMode === 'REQUEST' ? 'text-amber-900' : 'text-rose-900'
                  )}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>
                    {reversalMode === 'REQUEST'
                      ? 'Request Transaction Reversal'
                      : 'Direct Reverse Transaction'}
                  </span>
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setReversalMode('NONE');
                    setErrorMsg(null);
                  }}
                  className={cn(
                    'text-xs cursor-pointer',
                    reversalMode === 'REQUEST'
                      ? 'text-amber-700 hover:text-amber-900'
                      : 'text-rose-700 hover:text-rose-900'
                  )}
                >
                  Cancel
                </button>
              </div>

              <p
                className={cn(
                  'text-[11px] leading-snug',
                  reversalMode === 'REQUEST' ? 'text-amber-800' : 'text-rose-800'
                )}
              >
                {reversalMode === 'REQUEST'
                  ? 'Submits a pending reversal request in PostgreSQL. No funds move until an independent Admin or Super Admin approves it.'
                  : 'Immediately posts paired reversal ledger entries atomically.'}
              </p>

              {errorMsg && (
                <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
                  {errorMsg}
                </div>
              )}

              <div>
                <label
                  className={cn(
                    'text-[11px] font-semibold block mb-1',
                    reversalMode === 'REQUEST' ? 'text-amber-900' : 'text-rose-900'
                  )}
                >
                  Detailed Explanation <span className="text-red-500">*</span>
                </label>
                <textarea
                  required
                  minLength={3}
                  rows={2}
                  placeholder="Provide specific reason for reversal..."
                  value={reasonDescription}
                  onChange={(e) => setReasonDescription(e.target.value)}
                  className={cn(
                    'w-full p-2.5 rounded-lg border bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none',
                    reversalMode === 'REQUEST'
                      ? 'border-amber-300 focus:border-amber-500'
                      : 'border-rose-300 focus:border-rose-500'
                  )}
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className={cn(
                  'w-full h-10 rounded-xl active:scale-98 text-white font-semibold text-xs shadow-xs transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50',
                  reversalMode === 'REQUEST'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                )}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>
                  {submitting
                    ? reversalMode === 'REQUEST'
                      ? 'Submitting Request...'
                      : 'Reversing...'
                    : reversalMode === 'REQUEST'
                      ? 'Submit Reversal Request'
                      : 'Confirm Direct Reversal'}
                </span>
              </button>
            </form>
          )}
        </div>
    </WorkflowPageLayout>
  );
};

export const MoneyServiceDetailPage = MoneyServiceDetailModal;
