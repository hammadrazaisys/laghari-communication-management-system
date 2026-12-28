/**
 * Collect Later Customer Payment Page (PostgreSQL-backed)
 * Laghari Communication Management System
 */

import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  Customer,
  SalesInvoice,
  SalesPayment,
  SalesPaymentMethod,
} from '../../types/sales';
import { salesApiService } from '../../services/sales/salesApiService';
import { accountApiService } from '../../services/account/accountApiService';
import { mapApiPaymentAccount, mapApiSalesInvoice } from '../../services/api/domainMappers';
import type { PaymentAccount } from '../../services/account/paymentAccountMockService';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { CurrencyText } from '../ui/currency-text';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import { ThermalPaymentReceipt } from './thermal-payment-receipt';
import {
  AlertCircle,
  CheckCircle2,
  Printer,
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

function isAccountCompatibleWithMethod(accountType: string, method: SalesPaymentMethod): boolean {
  if (method === 'CASH') return accountType === 'PHYSICAL_CASH';
  if (method === 'JAZZCASH') return accountType === 'JAZZCASH';
  if (method === 'EASYPAISA') return accountType === 'EASYPAISA';
  if (method === 'BANK') return accountType === 'BANK';
  if (method === 'ONLINE_ACCOUNT') return accountType === 'ONLINE_ACCOUNT' || accountType === 'BANK';
  return false;
}

function roundMoney(v: number): number {
  return Math.round(v * 100) / 100;
}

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
    initialInvoiceId ? 'SPECIFIC_INVOICE' : customer ? 'TOTAL_BALANCE' : 'SPECIFIC_INVOICE'
  );
  const [loadingData, setLoadingData] = useState<boolean>(true);
  const [allInvoices, setAllInvoices] = useState<SalesInvoice[]>([]);
  const [liveAccounts, setLiveAccounts] = useState<PaymentAccount[]>([]);
  const [activeShift, setActiveShift] = useState<{ id: string; branchId: string; shiftNo?: string } | null>(null);
  const [customerBalance, setCustomerBalance] = useState<number>(0);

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

  const scopeBranch = branchId && branchId !== 'ALL' ? branchId : undefined;
  const isSalesRole = actorUser.role.toUpperCase() === 'SALES';

  const loadLiveState = useCallback(async () => {
    if (!isOpen) return;
    setLoadingData(true);
    setErrorMsg('');
    try {
      const [salesRes, accRes, shiftRes] = await Promise.all([
        salesApiService.listSales(scopeBranch),
        accountApiService.listAccounts(scopeBranch || 'ALL'),
        salesApiService.getActiveShift(scopeBranch).catch(() => ({ shift: null })),
      ]);

      const mappedInvoices = (salesRes?.sales || [])
        .map((s) => mapApiSalesInvoice(s))
        .filter((inv) => inv.status !== 'REVERSED' && Boolean(inv.customerId) && inv.outstanding > 0);
      if (customer?.id) {
        setAllInvoices(mappedInvoices.filter((i) => i.customerId === customer.id));
      } else {
        setAllInvoices(mappedInvoices);
      }

      const accs = (accRes?.accounts || []).map((a) => mapApiPaymentAccount(a));
      setLiveAccounts(accs);

      setActiveShift(
        shiftRes?.shift
          ? { id: shiftRes.shift.id, branchId: shiftRes.shift.branchId, shiftNo: shiftRes.shift.shiftNo }
          : null
      );

      let chosen =
        (initialInvoiceId && mappedInvoices.find((i) => i.id === initialInvoiceId)) ||
        (customer?.id ? mappedInvoices.find((i) => i.customerId === customer.id) : mappedInvoices[0]) ||
        null;

      if (!chosen && initialInvoiceId) {
        try {
          const singleRes = await salesApiService.getSale(initialInvoiceId);
          if (singleRes?.sale) {
            const single = mapApiSalesInvoice(singleRes.sale);
            if (single.status !== 'REVERSED' && single.outstanding > 0) {
              chosen = single;
              setAllInvoices((prev) => (prev.some((p) => p.id === single.id) ? prev : [single, ...prev]));
            }
          }
        } catch {
          // Leave empty
        }
      }

      if (chosen) {
        setSelectedInvoiceId(chosen.id);
        setAmountInput(chosen.outstanding > 0 ? String(chosen.outstanding) : '');
        setTenderedInput(chosen.outstanding > 0 ? String(chosen.outstanding) : '');
      } else {
        setSelectedInvoiceId('');
        setAmountInput('');
        setTenderedInput('');
      }

      const targetCustomerId = customer?.id || chosen?.customerId;
      const targetBranch = chosen?.branchId || scopeBranch;
      if (targetCustomerId) {
        const ledg = await salesApiService
          .getCustomerLedger(targetCustomerId, targetBranch)
          .catch(() => ({ closingBalance: 0 }));
        setCustomerBalance(Number(ledg?.closingBalance ?? 0));
      } else {
        setCustomerBalance(0);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load customer invoices from server.');
    } finally {
      setLoadingData(false);
    }
  }, [isOpen, scopeBranch, customer?.id, initialInvoiceId]);

  useEffect(() => {
    if (!isOpen) return;
    setPostedResult(null);
    setPrintFeedback('');
    setIsSubmitting(false);
    setReference('');
    setNotes('');
    setAllowExcessAsAdvance(false);
    setCollectionMode(initialInvoiceId ? 'SPECIFIC_INVOICE' : customer ? 'TOTAL_BALANCE' : 'SPECIFIC_INVOICE');
    setIdempotencyKey(`COL-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`);
    loadLiveState();
  }, [isOpen, initialInvoiceId, customer?.id, loadLiveState]);

  const activeInvoice = useMemo(
    () => allInvoices.find((i) => i.id === selectedInvoiceId) || undefined,
    [allInvoices, selectedInvoiceId]
  );

  const invoiceBranch = activeInvoice?.branchId || scopeBranch || '';
  const activeCustomerId = customer?.id || activeInvoice?.customerId;

  useEffect(() => {
    if (!activeCustomerId || !invoiceBranch || loadingData) return;
    salesApiService
      .getCustomerLedger(activeCustomerId, invoiceBranch)
      .then((lr) => setCustomerBalance(Number(lr?.closingBalance ?? 0)))
      .catch(() => {});
  }, [activeCustomerId, invoiceBranch, loadingData]);

  const eligibleAccounts = useMemo(() => {
    return liveAccounts.filter((acc) => {
      if (acc.status !== 'ACTIVE' || acc.type === 'LOAD_WALLET') return false;
      if (invoiceBranch && acc.branchId !== invoiceBranch) return false;
      if (!isAccountCompatibleWithMethod(acc.type, paymentMethod)) return false;
      if (isSalesRole) {
        if (acc.isManagementVault || acc.custodyTier === 'MANAGEMENT_SAFE') return false;
        if (!(acc.assignedUserIds || []).includes(actorUser.id)) return false;
      }
      return true;
    });
  }, [liveAccounts, invoiceBranch, paymentMethod, isSalesRole, actorUser.id]);

  useEffect(() => {
    if (!isOpen || postedResult) return;
    if (eligibleAccounts.length > 0) {
      if (!eligibleAccounts.some((a) => a.id === selectedAccountId)) {
        setSelectedAccountId(eligibleAccounts[0].id);
      }
    } else {
      setSelectedAccountId('');
    }
  }, [eligibleAccounts, selectedAccountId, isOpen, postedResult]);

  if (!isOpen) return null;

  const currentOutstanding = activeInvoice ? roundMoney(activeInvoice.outstanding) : 0;
  const parsedAmount = roundMoney(Number(amountInput) || 0);
  const parsedTendered = roundMoney(Number(tenderedInput) || 0);

  const customerOpenInvoices = allInvoices
    .filter((i) => i.customerId === activeCustomerId && (!invoiceBranch || i.branchId === invoiceBranch) && i.outstanding > 0)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  const totalAllocationPreview = (() => {
    if (collectionMode !== 'TOTAL_BALANCE' || !activeCustomerId) return null;
    const totalOpen = roundMoney(customerOpenInvoices.reduce((s, i) => s + i.outstanding, 0));
    let rem = Math.max(0, parsedAmount);
    const allocations: Array<{ invoice: SalesInvoice; allocatedAmount: number }> = [];
    for (const inv of customerOpenInvoices) {
      if (rem <= 0) break;
      const take = roundMoney(Math.min(rem, inv.outstanding));
      if (take > 0) {
        allocations.push({ invoice: inv, allocatedAmount: take });
        rem = roundMoney(rem - take);
      }
    }
    return {
      totalOpenOutstanding: Math.max(totalOpen, roundMoney(Math.max(0, customerBalance))),
      invoiceTotalOpen: totalOpen,
      allocations,
      excessAdvance: rem,
    };
  })();

  const effectiveOpenTarget =
    collectionMode === 'TOTAL_BALANCE' && totalAllocationPreview
      ? totalAllocationPreview.totalOpenOutstanding
      : currentOutstanding;

  const remainingPreview = Math.max(0, roundMoney(effectiveOpenTarget - parsedAmount));
  const cashChangePreview =
    paymentMethod === 'CASH' && parsedTendered > parsedAmount
      ? roundMoney(parsedTendered - parsedAmount)
      : 0;

  const needsCashShift =
    isSalesRole && (!activeShift || (invoiceBranch && activeShift.branchId !== invoiceBranch));

  const handleInvoiceChange = (invId: string) => {
    setSelectedInvoiceId(invId);
    const inv = allInvoices.find((i) => i.id === invId);
    const out = inv ? inv.outstanding : 0;
    setAmountInput(out > 0 ? String(out) : '');
    setTenderedInput(out > 0 ? String(out) : '');
    setErrorMsg('');
    setIdempotencyKey(`COL-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || postedResult) return;
    setErrorMsg('');

    if (!activeCustomerId) {
      setErrorMsg('Please select a registered customer invoice.');
      return;
    }
    if (!invoiceBranch) {
      setErrorMsg('A concrete branch is required to collect payment.');
      return;
    }
    if (needsCashShift) {
      setErrorMsg('An active shift on this branch is required for Sales users to collect payments.');
      return;
    }
    if (!selectedAccountId) {
      setErrorMsg('No active authorized receiving account found for this payment method.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorMsg('Received amount must be greater than Rs 0.');
      return;
    }

    if (collectionMode === 'SPECIFIC_INVOICE') {
      if (!activeInvoice) {
        setErrorMsg('Please select an unpaid or partially paid invoice.');
        return;
      }
      if (parsedAmount > currentOutstanding) {
        setErrorMsg(
          `Overpayment is not allowed on a single invoice. Maximum collectible is Rs ${currentOutstanding.toLocaleString()}.`
        );
        return;
      }
    } else if (totalAllocationPreview) {
      if (parsedAmount > totalAllocationPreview.invoiceTotalOpen && !allowExcessAsAdvance) {
        setErrorMsg(
          `Amount exceeds open invoices (Rs ${totalAllocationPreview.invoiceTotalOpen.toLocaleString()}). Check "Record excess as Customer Advance" to continue.`
        );
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const shiftIdToSend = activeShift && activeShift.branchId === invoiceBranch ? activeShift.id : undefined;
      const selectedAcc = eligibleAccounts.find((a) => a.id === selectedAccountId);

      if (collectionMode === 'TOTAL_BALANCE' && totalAllocationPreview) {
        let lastInvoice: SalesInvoice | null = null;
        let lastPayment: any = null;
        let totalApplied = 0;

        for (let i = 0; i < totalAllocationPreview.allocations.length; i++) {
          const row = totalAllocationPreview.allocations[i];
          const res = await salesApiService.collectCustomerPayment({
            customerId: activeCustomerId,
            branchId: invoiceBranch,
            shiftId: shiftIdToSend,
            saleId: row.invoice.id,
            amount: row.allocatedAmount,
            paymentMethod,
            paymentAccountId: selectedAccountId,
            reference: reference.trim() || undefined,
            notes: notes.trim() || undefined,
            idempotencyKey: `${idempotencyKey}:INV:${i}`,
          });
          lastPayment = res.payment;
          totalApplied = roundMoney(totalApplied + row.allocatedAmount);
          const refreshed = await salesApiService.getSale(row.invoice.id).catch(() => null);
          lastInvoice = refreshed?.sale ? mapApiSalesInvoice(refreshed.sale) : {
            ...row.invoice,
            amountPaid: roundMoney(row.invoice.amountPaid + row.allocatedAmount),
            outstanding: Math.max(0, roundMoney(row.invoice.outstanding - row.allocatedAmount)),
          };
        }

        if (totalAllocationPreview.excessAdvance > 0 && allowExcessAsAdvance) {
          const advRes = await salesApiService.collectCustomerPayment({
            customerId: activeCustomerId,
            branchId: invoiceBranch,
            shiftId: shiftIdToSend,
            amount: totalAllocationPreview.excessAdvance,
            paymentMethod,
            paymentAccountId: selectedAccountId,
            allowAdvance: true,
            reference: reference.trim() || undefined,
            notes: notes.trim() || 'Customer Advance',
            idempotencyKey: `${idempotencyKey}:ADV`,
          });
          lastPayment = advRes.payment;
          totalApplied = roundMoney(totalApplied + totalAllocationPreview.excessAdvance);
        }

        const fallbackInv: SalesInvoice = lastInvoice || activeInvoice || customerOpenInvoices[0];
        const paymentView: SalesPayment = {
          id: lastPayment?.id || idempotencyKey,
          paymentId: lastPayment?.receiptNo || lastPayment?.id || idempotencyKey,
          invoiceId: fallbackInv?.id || '',
          invoiceNo: fallbackInv?.invoiceNo || 'ACCOUNT',
          customerId: activeCustomerId,
          customerName: customer?.name || fallbackInv?.customerName || 'Customer',
          branchId: invoiceBranch,
          shiftId: shiftIdToSend,
          paymentAccountId: selectedAccountId,
          paymentAccountName: selectedAcc?.name || selectedAccountId,
          paymentMethod,
          appliedAmount: totalApplied,
          amount: totalApplied,
          tenderedAmount: paymentMethod === 'CASH' && parsedTendered > 0 ? parsedTendered : undefined,
          changeAmount: cashChangePreview,
          actorUserId: actorUser.id,
          actorUserName: actorUser.fullName,
          sourceType: 'LATER_CUSTOMER_PAYMENT',
          paymentSource: 'LATER_COLLECTION',
          remainingOutstandingAfter: fallbackInv?.outstanding ?? 0,
          timestamp: lastPayment?.createdAt || new Date().toISOString(),
          collectedAt: lastPayment?.createdAt || new Date().toISOString(),
        };
        if (fallbackInv) {
          const result = { payment: paymentView, invoice: fallbackInv };
          setPostedResult(result);
          onSuccess?.(result);
        } else {
          onClose();
        }
        return;
      }

      if (!activeInvoice) return;
      const res = await salesApiService.collectCustomerPayment({
        customerId: activeCustomerId,
        branchId: invoiceBranch,
        shiftId: shiftIdToSend,
        saleId: activeInvoice.id,
        amount: parsedAmount,
        paymentMethod,
        paymentAccountId: selectedAccountId,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
        idempotencyKey,
      });

      const refreshed = await salesApiService.getSale(activeInvoice.id).catch(() => null);
      const updatedInvoice = refreshed?.sale
        ? mapApiSalesInvoice(refreshed.sale)
        : {
            ...activeInvoice,
            amountPaid: roundMoney(activeInvoice.amountPaid + parsedAmount),
            outstanding: Math.max(0, roundMoney(activeInvoice.outstanding - parsedAmount)),
            status: (activeInvoice.outstanding - parsedAmount <= 0 ? 'PAID' : 'PARTIALLY_PAID') as any,
          };

      const paymentView: SalesPayment = {
        id: res.payment?.id || idempotencyKey,
        paymentId: res.payment?.receiptNo || res.payment?.id || idempotencyKey,
        invoiceId: updatedInvoice.id,
        invoiceNo: updatedInvoice.invoiceNo,
        customerId: activeCustomerId,
        customerName: updatedInvoice.customerName,
        branchId: invoiceBranch,
        shiftId: shiftIdToSend,
        paymentAccountId: selectedAccountId,
        paymentAccountName: selectedAcc?.name || selectedAccountId,
        paymentMethod,
        appliedAmount: parsedAmount,
        amount: parsedAmount,
        tenderedAmount: paymentMethod === 'CASH' && parsedTendered > 0 ? parsedTendered : undefined,
        changeAmount: cashChangePreview,
        reference: reference.trim() || undefined,
        actorUserId: actorUser.id,
        actorUserName: actorUser.fullName,
        sourceType: 'LATER_CUSTOMER_PAYMENT',
        paymentSource: 'LATER_COLLECTION',
        remainingOutstandingAfter: updatedInvoice.outstanding,
        timestamp: res.payment?.createdAt || new Date().toISOString(),
        collectedAt: res.payment?.createdAt || new Date().toISOString(),
      };

      const result = { payment: paymentView, invoice: updatedInvoice };
      setPostedResult(result);
      onSuccess?.(result);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to collect payment.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePrint = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
      setPrintFeedback('80mm payment receipt sent to printer.');
    }
  };

  const collectBranchLabel = activeInvoice?.branchName || invoiceBranch || 'Selected Branch';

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
        disabled={
          isSubmitting ||
          loadingData ||
          needsCashShift ||
          !selectedAccountId ||
          parsedAmount <= 0 ||
          (collectionMode === 'SPECIFIC_INVOICE' && !activeInvoice)
        }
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
      isAllBranches={branchId === 'ALL' && !activeInvoice}
      onBack={onClose}
      footer={stickyFooter}
      testId="collect-payment-page"
    >
      {postedResult ? (
        <div className="space-y-4">
          <div className="no-print p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2.5 text-xs text-emerald-900">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <div>
              <div className="font-semibold">
                Payment of Rs {postedResult.payment.appliedAmount.toLocaleString()} collected!
              </div>
              <div className="text-[11px] text-emerald-700">
                Receipt: <strong>{postedResult.payment.paymentId}</strong> · Invoice{' '}
                {postedResult.invoice.invoiceNo} balance Rs{' '}
                {postedResult.invoice.outstanding.toLocaleString()}.
              </div>
            </div>
          </div>

          {printFeedback && (
            <div className="no-print px-3 py-2 rounded-xl bg-slate-100 text-[11px] text-slate-700 text-center">
              {printFeedback}
            </div>
          )}

          <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-xs">
            <ThermalPaymentReceipt payment={postedResult.payment} invoice={postedResult.invoice} />
          </div>
        </div>
      ) : loadingData ? (
        <div className="p-8 text-center rounded-xl bg-white border border-slate-200 text-xs text-slate-500">
          Loading open invoices and accounts from PostgreSQL...
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          {allInvoices.length === 0 && !activeCustomerId ? (
            <div className="p-6 text-center rounded-xl bg-white border border-slate-200 text-slate-500 space-y-1">
              <div className="font-semibold text-slate-700">No Open Receivables Found</div>
              <div className="text-[11px]">All customer invoices in this branch are settled.</div>
            </div>
          ) : (
            <>
              <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-slate-500">
                    Customer Total Branch Balance
                  </span>
                  <CurrencyText
                    amount={customerBalance}
                    size="md"
                    className={customerBalance > 0 ? 'text-amber-700' : 'text-emerald-700'}
                  />
                </div>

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
                        const tot = Math.max(0, customerBalance);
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

                {collectionMode === 'SPECIFIC_INVOICE' ? (
                  <>
                    {allInvoices.length > 0 && (
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-slate-700 block">
                          Invoice to Settle
                        </label>
                        <select
                          value={selectedInvoiceId}
                          onChange={(e) => handleInvoiceChange(e.target.value)}
                          className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30"
                        >
                          {allInvoices.map((inv) => (
                            <option key={inv.id} value={inv.id}>
                              {inv.invoiceNo} — {inv.customerName} (Due: Rs {inv.outstanding.toLocaleString()})
                            </option>
                          ))}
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
                      {totalAllocationPreview.allocations.length === 0 ? (
                        <p className="text-slate-500">No open invoices matched.</p>
                      ) : (
                        totalAllocationPreview.allocations.map((row) => (
                          <div
                            key={row.invoice.id}
                            className="flex items-center justify-between py-1 px-2 rounded-lg bg-slate-50 border border-slate-100 tabular-nums"
                          >
                            <span className="font-mono text-slate-700">
                              {row.invoice.invoiceNo} (Due Rs {row.invoice.outstanding.toLocaleString()})
                            </span>
                            <span className="font-semibold text-emerald-700">
                              Apply Rs {row.allocatedAmount.toLocaleString()}
                            </span>
                          </div>
                        ))
                      )}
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

              {needsCashShift && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2 text-[11px] text-amber-900">
                  <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    An active counter shift on <strong>{collectBranchLabel}</strong> is required
                    for Sales users to collect customer payments.
                  </div>
                </div>
              )}

              <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold text-slate-700">
                    Amount Received (Rs)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const half = roundMoney(effectiveOpenTarget / 2);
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
                        if (paymentMethod === 'CASH') setTenderedInput(String(effectiveOpenTarget));
                      }}
                      className="px-2 py-0.5 rounded bg-orange-50 hover:bg-orange-100 text-[10px] font-semibold text-orange-700 cursor-pointer"
                    >
                      Full Due
                    </button>
                  </div>
                </div>

                <input
                  type="number"
                  min="0.01"
                  max={collectionMode === 'TOTAL_BALANCE' ? undefined : currentOutstanding || undefined}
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
                  <Badge variant={remainingPreview === 0 ? 'success' : 'warning'} size="sm">
                    Rs {remainingPreview.toLocaleString()}
                  </Badge>
                </div>
              </div>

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
                    Receiving Account ({collectBranchLabel})
                  </label>
                  <select
                    value={selectedAccountId}
                    onChange={(e) => setSelectedAccountId(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30"
                  >
                    {eligibleAccounts.length === 0 ? (
                      <option value="">No authorized account for {paymentMethod}</option>
                    ) : (
                      eligibleAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} (Bal: Rs {acc.currentBalance.toLocaleString()})
                        </option>
                      ))
                    )}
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
