/**
 * Collect Later Customer Payment Modal
 * Laghari Communication Management System
 *
 * Allows receiving partial or full settlement against an unpaid / partially-paid customer invoice.
 * Creates an immutable SalesPayment record and PAYMENT_RECEIVED Customer Ledger credit
 * without modifying original invoice items, COGS, tax, or sales revenue.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Customer,
  PaymentAllocation,
  SalesInvoice,
  SalesPayment,
  SalesPaymentMethod,
} from '../../types/sales';
import { salesMockService } from '../../services/sales/salesMockService';
import { customerLedgerMockService } from '../../services/customer/customerLedgerMockService';
import { paymentAccountMockService } from '../../services/account/paymentAccountMockService';
import { shiftMockService } from '../../services/shift/shiftMockService';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { CurrencyText } from '../ui/currency-text';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import { ThermalPaymentReceipt } from './thermal-payment-receipt';
import {
  X,
  AlertCircle,
  CheckCircle2,
  Printer,
  Wallet,
  Banknote,
  Smartphone,
  Building2,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface CollectPaymentModalProps {
  isOpen?: boolean;
  onClose: () => void;
  customer?: Customer | null;
  initialInvoiceId?: string;
  branchId: string;
  actorUser: { id: string; fullName: string; role: string };
  onSuccess?: (result: { payment: SalesPayment; invoice: SalesInvoice }) => void;
}

const PAYMENT_METHOD_OPTIONS: { value: SalesPaymentMethod; label: string }[] = [
  { value: 'CASH', label: 'Cash Drawer' },
  { value: 'JAZZCASH', label: 'JazzCash' },
  { value: 'EASYPAISA', label: 'EasyPaisa' },
  { value: 'BANK', label: 'Bank Transfer' },
  { value: 'ONLINE_ACCOUNT', label: 'Online Account' },
];

export const CollectPaymentModal: React.FC<CollectPaymentModalProps> = ({
  isOpen = true,
  onClose,
  customer,
  initialInvoiceId,
  branchId,
  actorUser,
  onSuccess,
}) => {
  const [collectionMode, setCollectionMode] = useState<'SPECIFIC_INVOICE' | 'TOTAL_BALANCE'>(
    initialInvoiceId ? 'SPECIFIC_INVOICE' : 'SPECIFIC_INVOICE'
  );
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>('');
  const [allowExcessAsAdvance, setAllowExcessAsAdvance] = useState<boolean>(false);
  const [paymentMethod, setPaymentMethod] = useState<SalesPaymentMethod>('CASH');
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [amountInput, setAmountInput] = useState<string>('');
  const [tenderedInput, setTenderedInput] = useState<string>('');
  const [reference, setReference] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>('');
  const [postedResult, setPostedResult] = useState<{
    payment: SalesPayment;
    invoice: SalesInvoice;
  } | null>(null);
  const [printFeedback, setPrintFeedback] = useState<string>('');

  // Load candidate unpaid/partial invoices
  const candidateInvoices = useMemo(() => {
    if (!isOpen) return [];
    const targetBranch =
      branchId && branchId !== 'ALL' ? branchId : 'ALL';
    const all = customer
      ? salesMockService.getInvoicesByCustomer(customer.id, targetBranch)
      : salesMockService.getAllInvoices(targetBranch);

    return all.filter(
      (inv) =>
        inv.status !== 'REVERSED' &&
        Boolean(inv.customerId) &&
        salesMockService.getInvoiceOutstanding(inv.id) > 0
    );
  }, [isOpen, customer, branchId]);

  // Reset modal state on open
  useEffect(() => {
    if (!isOpen) return;
    setPostedResult(null);
    setErrorMsg('');
    setPrintFeedback('');
    setIsSubmitting(false);
    setReference('');
    setNotes('');
    setAllowExcessAsAdvance(false);
    setCollectionMode(initialInvoiceId ? 'SPECIFIC_INVOICE' : customer ? 'TOTAL_BALANCE' : 'SPECIFIC_INVOICE');
    setIdempotencyKey(
      `COL-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`
    );

    const target =
      (initialInvoiceId &&
        (candidateInvoices.find((i) => i.id === initialInvoiceId) ||
          salesMockService.getInvoiceById(initialInvoiceId))) ||
      candidateInvoices[0];

    if (target) {
      setSelectedInvoiceId(target.id);
      const out = salesMockService.getInvoiceOutstanding(target.id);
      setAmountInput(out > 0 ? String(out) : '');
      setTenderedInput(out > 0 ? String(out) : '');
    } else {
      setSelectedInvoiceId('');
      setAmountInput('');
      setTenderedInput('');
    }
  }, [isOpen, initialInvoiceId, candidateInvoices.length]);

  const activeInvoice = useMemo(() => {
    if (!selectedInvoiceId) return undefined;
    return salesMockService.getInvoiceById(selectedInvoiceId);
  }, [selectedInvoiceId, postedResult]);

  const invoiceBranch = activeInvoice?.branchId || (branchId !== 'ALL' ? branchId : '');

  // Filter strictly ACTIVE non-LOAD_WALLET accounts belonging to invoice's branch
  const eligibleAccounts = useMemo(() => {
    return paymentAccountMockService
      .getAccounts(invoiceBranch)
      .filter((a) => a.status === 'ACTIVE' && a.type !== 'LOAD_WALLET');
  }, [invoiceBranch, paymentMethod, isOpen]);

  // Auto-select matching branch account for chosen method
  useEffect(() => {
    if (!isOpen || postedResult) return;
    const matched = eligibleAccounts.find((a) => {
      const t = a.type.toUpperCase();
      if (paymentMethod === 'CASH') return t === 'CASH_DRAWER' || t.includes('CASH');
      if (paymentMethod === 'JAZZCASH') return t.includes('JAZZ');
      if (paymentMethod === 'EASYPAISA') return t.includes('EASY');
      if (paymentMethod === 'BANK') return t.includes('BANK');
      if (paymentMethod === 'ONLINE_ACCOUNT') return t.includes('ONLINE') || t.includes('BANK');
      return true;
    });
    if (matched) {
      setSelectedAccountId(matched.id);
    } else if (eligibleAccounts.length > 0) {
      setSelectedAccountId(eligibleAccounts[0].id);
    } else {
      setSelectedAccountId('');
    }
  }, [paymentMethod, invoiceBranch, eligibleAccounts.length, isOpen, postedResult]);

  if (!isOpen) return null;

  const currentOutstanding = activeInvoice
    ? salesMockService.getInvoiceOutstanding(activeInvoice.id)
    : 0;
  const parsedAmount = Math.round((Number(amountInput) || 0) * 100) / 100;
  const parsedTendered = Math.round((Number(tenderedInput) || 0) * 100) / 100;

  const activeCustomerId = customer?.id || activeInvoice?.customerId;
  const customerTotalOutstanding = activeCustomerId
    ? customerLedgerMockService.getCustomerBalance(activeCustomerId, invoiceBranch)
    : 0;

  const totalAllocationPreview = useMemo(() => {
    if (collectionMode !== 'TOTAL_BALANCE' || !activeCustomerId) return null;
    return salesMockService.previewTotalBalanceAllocation(
      activeCustomerId,
      invoiceBranch,
      parsedAmount > 0 ? parsedAmount : 0
    );
  }, [collectionMode, activeCustomerId, invoiceBranch, parsedAmount]);

  const effectiveOpenTarget =
    collectionMode === 'TOTAL_BALANCE' && totalAllocationPreview
      ? totalAllocationPreview.totalOpenOutstanding
      : currentOutstanding;

  const remainingPreview = Math.max(
    0,
    Math.round((effectiveOpenTarget - parsedAmount) * 100) / 100
  );
  const cashChangePreview =
    paymentMethod === 'CASH' && parsedTendered > parsedAmount
      ? Math.round((parsedTendered - parsedAmount) * 100) / 100
      : 0;

  const activeShift = shiftMockService.getActiveShiftForUser(actorUser.id);
  const needsCashShift =
    (paymentMethod === 'CASH' || actorUser.role.toUpperCase() === 'SALES') &&
    (!activeShift || activeShift.branchId !== invoiceBranch);

  const handleInvoiceChange = (invId: string) => {
    setSelectedInvoiceId(invId);
    const inv = salesMockService.getInvoiceById(invId);
    const out = inv ? salesMockService.getInvoiceOutstanding(inv.id) : 0;
    setAmountInput(out > 0 ? String(out) : '');
    setTenderedInput(out > 0 ? String(out) : '');
    setErrorMsg('');
    setIdempotencyKey(
      `COL-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || postedResult) return;

    setErrorMsg('');
    if (!activeInvoice) {
      setErrorMsg('Please select an unpaid or partially paid invoice.');
      return;
    }
    if (!selectedAccountId) {
      setErrorMsg('No active payment account found for this branch.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorMsg('Received amount must be greater than Rs 0.');
      return;
    }
    if (collectionMode === 'SPECIFIC_INVOICE' && parsedAmount > currentOutstanding) {
      setErrorMsg(
        `Overpayment is not allowed on a single invoice. Maximum collectible is Rs ${currentOutstanding.toLocaleString()}.`
      );
      return;
    }

    if (
      collectionMode === 'TOTAL_BALANCE' &&
      totalAllocationPreview &&
      parsedAmount > totalAllocationPreview.totalOpenOutstanding &&
      !allowExcessAsAdvance
    ) {
      setErrorMsg(
        `Amount exceeds total open invoices (Rs ${totalAllocationPreview.totalOpenOutstanding.toLocaleString()}). Check "Record excess as Customer Advance" to continue.`
      );
      return;
    }

    setIsSubmitting(true);
    try {
      if (collectionMode === 'TOTAL_BALANCE' && activeCustomerId) {
        const batchResult = salesMockService.collectCustomerBalance({
          customerId: activeCustomerId,
          branchId: invoiceBranch,
          paymentAccountId: selectedAccountId,
          paymentMethod,
          totalPaidAmount: parsedAmount,
          tenderedAmount:
            paymentMethod === 'CASH' && parsedTendered > 0 ? parsedTendered : undefined,
          allowExcessAsAdvance,
          reference: reference.trim() || undefined,
          notes: notes.trim() || undefined,
          shiftId: activeShift?.branchId === invoiceBranch ? activeShift.id : undefined,
          actorUser,
        });

        const firstPosted = batchResult.allocations[0];
        if (firstPosted) {
          setPostedResult(firstPosted);
          onSuccess?.(firstPosted);
        } else {
          onClose();
        }
        return;
      }

      const allocation: PaymentAllocation = {
        paymentMethod,
        paymentAccountId: selectedAccountId,
        appliedAmount: parsedAmount,
        tenderedAmount:
          paymentMethod === 'CASH' && parsedTendered > 0 ? parsedTendered : undefined,
        changeAmount:
          paymentMethod === 'CASH' && parsedTendered > parsedAmount
            ? Math.round((parsedTendered - parsedAmount) * 100) / 100
            : 0,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
      };

      const result = salesMockService.collectPayment({
        invoiceId: activeInvoice.id,
        paymentAccountId: allocation.paymentAccountId,
        paymentMethod: allocation.paymentMethod,
        appliedAmount: allocation.appliedAmount,
        tenderedAmount: allocation.tenderedAmount,
        reference: allocation.reference,
        notes: allocation.notes,
        shiftId: activeShift?.branchId === invoiceBranch ? activeShift.id : undefined,
        branchId: invoiceBranch,
        actorUser,
        idempotencyKey,
      });

      setPostedResult(result);
      onSuccess?.(result);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to collect payment.');
      setIsSubmitting(false);
    }
  };

  const handlePrint = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
      setPrintFeedback('80mm payment receipt sent to printer.');
    }
  };

  const collectBranchLabel =
    invoiceBranch === 'ALL' ? 'All Branches' : invoiceBranch;

  const stickyFooter = postedResult ? (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={handlePrint}
        className="flex-1 h-10 text-xs font-semibold border-stone-300 text-stone-800 flex items-center justify-center gap-1.5"
      >
        <Printer className="h-4 w-4" />
        <span>Print 80mm</span>
      </Button>
      <Button
        type="button"
        variant="primary"
        onClick={onClose}
        className="flex-1 h-10 text-xs font-semibold"
      >
        Done
      </Button>
    </>
  ) : (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={onClose}
        className="flex-1 h-10 text-xs font-semibold border-stone-300 text-stone-700"
      >
        Cancel
      </Button>
      <Button
        type="button"
        disabled={isSubmitting || !activeInvoice || parsedAmount <= 0}
        onClick={() => handleSubmit({ preventDefault: () => {} } as React.FormEvent)}
        className="flex-[1.6] h-10 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
      >
        {isSubmitting
          ? 'Posting Payment...'
          : `Post Rs ${parsedAmount > 0 ? parsedAmount.toLocaleString() : '0'} Payment`}
      </Button>
    </>
  );

  return (
    <WorkflowPageLayout
      title={postedResult ? 'Payment Receipt Ready' : 'Collect Customer Payment'}
      subtitle={activeInvoice ? activeInvoice.customerName : customer?.name || 'Customer Receivable'}
      branchLabel={collectBranchLabel}
      isBranchLocked={actorUser.role.toUpperCase() !== 'SUPER_ADMIN'}
      isAllBranches={invoiceBranch === 'ALL'}
      onBack={onClose}
      footer={stickyFooter}
      testId="collect-payment-page"
    >
      {/* BODY */}
      {postedResult ? (
        <div className="space-y-4">
          <div className="no-print p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2.5 text-xs text-emerald-900">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <div>
              <div className="font-semibold">
                Payment of Rs {postedResult.payment.appliedAmount.toLocaleString()} collected!
              </div>
              <div className="text-[11px] text-emerald-700">
                Invoice {postedResult.invoice.invoiceNo} is now{' '}
                <strong>{postedResult.invoice.status}</strong> (Balance Rs{' '}
                {postedResult.invoice.outstanding.toLocaleString()}).
              </div>
            </div>
          </div>

          {printFeedback && (
            <div className="no-print px-3 py-2 rounded-xl bg-slate-100 text-[11px] text-slate-700 text-center">
              {printFeedback}
            </div>
          )}

          <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-xs">
            <ThermalPaymentReceipt
              payment={postedResult.payment}
              invoice={postedResult.invoice}
            />
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            {candidateInvoices.length === 0 && !activeInvoice ? (
              <div className="p-6 text-center rounded-xl bg-white border border-slate-200 text-slate-500 space-y-1">
                <div className="font-semibold text-slate-700">No Open Receivables Found</div>
                <div className="text-[11px]">
                  All customer invoices in this branch are settled.
                </div>
              </div>
            ) : (
              <>
                {/* CUSTOMER & BALANCE SUMMARY */}
                <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-500">
                      Customer Total Branch Balance
                    </span>
                    <CurrencyText
                      amount={customerTotalOutstanding}
                      size="md"
                      className={customerTotalOutstanding > 0 ? 'text-amber-700' : 'text-emerald-700'}
                    />
                  </div>

                  {/* COLLECTION MODE TOGGLE (SPECIFIC INVOICE vs TOTAL CUSTOMER BALANCE) */}
                  {activeCustomerId && (
                    <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
                      <button
                        type="button"
                        onClick={() => {
                          setCollectionMode('SPECIFIC_INVOICE');
                          setAllowExcessAsAdvance(false);
                          setAmountInput(currentOutstanding > 0 ? String(currentOutstanding) : '');
                        }}
                        className={cn(
                          'py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer',
                          collectionMode === 'SPECIFIC_INVOICE'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600'
                        )}
                      >
                        Pay Specific Invoice
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCollectionMode('TOTAL_BALANCE');
                          const tot = Math.max(0, customerTotalOutstanding);
                          setAmountInput(tot > 0 ? String(tot) : '');
                        }}
                        className={cn(
                          'py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer',
                          collectionMode === 'TOTAL_BALANCE'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600'
                        )}
                      >
                        Pay Total Balance
                      </button>
                    </div>
                  )}

                  {/* INVOICE SELECTOR (Specific mode) OR OLDEST-FIRST ALLOCATION PREVIEW (Total mode) */}
                  {collectionMode === 'SPECIFIC_INVOICE' ? (
                    <>
                      {candidateInvoices.length > 0 && (
                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-slate-700 block">
                            Invoice to Settle
                          </label>
                          <select
                            value={selectedInvoiceId}
                            onChange={(e) => handleInvoiceChange(e.target.value)}
                            className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30"
                          >
                            {candidateInvoices.map((inv) => {
                              const out = salesMockService.getInvoiceOutstanding(inv.id);
                              return (
                                <option key={inv.id} value={inv.id}>
                                  {inv.invoiceNo} — {inv.customerName} (Due: Rs {out.toLocaleString()})
                                </option>
                              );
                            })}
                          </select>
                        </div>
                      )}

                      {activeInvoice && (
                        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-[11px] tabular-nums">
                          <div>
                            <span className="text-slate-400 block text-[10px]">Grand Total</span>
                            <span className="font-semibold text-slate-900">
                              Rs {activeInvoice.grandTotal.toLocaleString()}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[10px]">Already Paid</span>
                            <span className="font-semibold text-emerald-700">
                              Rs {activeInvoice.amountPaid.toLocaleString()}
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="text-slate-400 block text-[10px]">Outstanding</span>
                            <span className="font-semibold text-amber-700">
                              Rs {currentOutstanding.toLocaleString()}
                            </span>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    totalAllocationPreview && (
                      <div className="pt-2 border-t border-slate-100 space-y-1.5 text-[11px]">
                        <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                          Oldest Outstanding Invoice Allocation
                        </div>
                        {totalAllocationPreview.allocations.map((row) => (
                          <div
                            key={row.invoiceId}
                            className="flex items-center justify-between py-1 px-2 rounded-lg bg-slate-50 border border-slate-100 tabular-nums"
                          >
                            <span className="font-mono text-slate-700">
                              {row.invoiceNo} (Due Rs {row.outstandingBefore.toLocaleString()})
                            </span>
                            <span className="font-semibold text-emerald-700">
                              Apply Rs {row.allocatedAmount.toLocaleString()}
                            </span>
                          </div>
                        ))}
                        {totalAllocationPreview.excessAdvance > 0 && (
                          <label className="flex items-center gap-2 p-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={allowExcessAsAdvance}
                              onChange={(e) => setAllowExcessAsAdvance(e.target.checked)}
                            />
                            <span>
                              Record excess Rs {totalAllocationPreview.excessAdvance.toLocaleString()} as Customer Advance
                            </span>
                          </label>
                        )}
                      </div>
                    )
                  )}
                </div>

                {/* SHIFT WARNING IF CASH */}
                {needsCashShift && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2 text-[11px] text-amber-900">
                    <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      An active shift on branch <strong>{invoiceBranch}</strong> is required to
                      collect Cash payments. Start your shift or select a digital/bank transfer
                      account.
                    </div>
                  </div>
                )}

                {/* AMOUNT RECEIVED */}
                <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-semibold text-slate-700">
                      Amount Received (Rs)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const half = Math.round((effectiveOpenTarget / 2) * 100) / 100;
                          setAmountInput(String(half));
                          if (paymentMethod === 'CASH') setTenderedInput(String(half));
                        }}
                        className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[10px] font-semibold text-slate-700 cursor-pointer"
                      >
                        50%
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAmountInput(String(effectiveOpenTarget));
                          if (paymentMethod === 'CASH') {
                            setTenderedInput(String(effectiveOpenTarget));
                          }
                        }}
                        className="px-2 py-0.5 rounded bg-orange-50 hover:bg-orange-100 text-[10px] font-semibold text-orange-700 cursor-pointer"
                      >
                        Full Due
                      </button>
                    </div>
                  </div>

                  <input
                    type="number"
                    min="1"
                    max={collectionMode === 'TOTAL_BALANCE' ? undefined : currentOutstanding}
                    step="0.01"
                    value={amountInput}
                    onChange={(e) => {
                      setAmountInput(e.target.value);
                      if (paymentMethod === 'CASH') setTenderedInput(e.target.value);
                    }}
                    placeholder="0"
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 text-base font-semibold tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30"
                  />

                  <div className="flex items-center justify-between text-[11px] tabular-nums pt-1">
                    <span className="text-slate-500">Remaining Outstanding After</span>
                    <Badge
                      variant={remainingPreview === 0 ? 'success' : 'warning'}
                      size="sm"
                    >
                      Rs {remainingPreview.toLocaleString()}
                    </Badge>
                  </div>
                </div>

                {/* PAYMENT METHOD & ACCOUNT */}
                <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5">
                  <label className="text-[11px] font-semibold text-slate-700 block">
                    Payment Method
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {PAYMENT_METHOD_OPTIONS.map((m) => (
                      <button
                        key={m.value}
                        type="button"
                        onClick={() => setPaymentMethod(m.value)}
                        className={cn(
                          'py-2 px-2 rounded-xl border text-[11px] font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1',
                          paymentMethod === m.value
                            ? 'bg-orange-500 text-white border-orange-500 shadow-2xs'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        )}
                      >
                        {m.value === 'CASH' && <Banknote className="h-3.5 w-3.5" />}
                        {(m.value === 'JAZZCASH' || m.value === 'EASYPAISA') && (
                          <Smartphone className="h-3.5 w-3.5" />
                        )}
                        {(m.value === 'BANK' || m.value === 'ONLINE_ACCOUNT') && (
                          <Building2 className="h-3.5 w-3.5" />
                        )}
                        <span className="truncate">{m.label}</span>
                      </button>
                    ))}
                  </div>

                  <div className="space-y-1 pt-1">
                    <label className="text-[11px] font-semibold text-slate-700 block">
                      Receiving Account ({invoiceBranch})
                    </label>
                    <select
                      value={selectedAccountId}
                      onChange={(e) => setSelectedAccountId(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30"
                    >
                      {eligibleAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} (Bal: Rs {acc.currentBalance.toLocaleString()})
                        </option>
                      ))}
                    </select>
                  </div>

                  {paymentMethod === 'CASH' && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <label className="text-[10px] font-medium text-slate-500 block mb-1">
                          Cash Tendered
                        </label>
                        <input
                          type="number"
                          min={parsedAmount || 0}
                          step="0.01"
                          value={tenderedInput}
                          onChange={(e) => setTenderedInput(e.target.value)}
                          className="w-full h-9 px-2.5 rounded-xl border border-slate-200 text-xs font-semibold tabular-nums text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-medium text-slate-500 block mb-1">
                          Change Due
                        </label>
                        <div className="h-9 px-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center text-xs font-semibold tabular-nums text-slate-700">
                          Rs {cashChangePreview.toLocaleString()}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <label className="text-[10px] font-medium text-slate-500 block mb-1">
                        Reference (Optional)
                      </label>
                      <input
                        type="text"
                        value={reference}
                        onChange={(e) => setReference(e.target.value)}
                        placeholder="TID / Cheque / Slip #"
                        className="w-full h-9 px-2.5 rounded-xl border border-slate-200 text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-medium text-slate-500 block mb-1">
                        Note (Optional)
                      </label>
                      <input
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Installment / Note"
                        className="w-full h-9 px-2.5 rounded-xl border border-slate-200 text-xs text-slate-900"
                      />
                    </div>
                  </div>
                </div>

                {errorMsg && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2 text-[11px] text-rose-800">
                    <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}
              </>
            )}
          </form>
        )}
    </WorkflowPageLayout>
  );
};

export const CollectPaymentWorkflowPage = CollectPaymentModal;
