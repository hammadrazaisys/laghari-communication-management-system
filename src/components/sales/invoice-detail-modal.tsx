/**
 * Sales Invoice Detail Modal View
 * Laghari Communication Management System
 */

import React, { useEffect, useState } from 'react';
import { salesApiService } from '../../services/sales/salesApiService';
import { mapApiSalesInvoice } from '../../services/api/domainMappers';
import { SalesInvoice, SalesPayment } from '../../types/sales';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { CurrencyText } from '../ui/currency-text';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { ReceiptModal } from './receipt-modal';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import { businessSettingsService } from '../../services/settings/businessSettingsService';
import {
  X,
  Receipt,
  User,
  RotateCcw,
  Printer,
  AlertTriangle,
  Smartphone,
  Wallet,
  Clock,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface InvoiceDetailModalProps {
  invoice: SalesInvoice | null;
  invoiceId?: string;
  onClose: () => void;
  onInitiateReturn?: (invoice: SalesInvoice) => void;
  onInitiateReversal?: (invoice: SalesInvoice) => void;
  onPaymentCollected?: () => void;
}

export const InvoiceDetailModal: React.FC<InvoiceDetailModalProps> = ({
  invoice: invoiceProp,
  invoiceId,
  onClose,
  onInitiateReturn,
  onInitiateReversal,
  onPaymentCollected,
}) => {
  const { session } = useAuth();
  const { currentBranchId, branches } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [reprintPayment, setReprintPayment] = useState<SalesPayment | null>(null);
  const [, setRefreshTick] = useState(0);
  const [fetchedInvoice, setFetchedInvoice] = useState<SalesInvoice | null>(invoiceProp);
  const [isLoading, setIsLoading] = useState<boolean>(!invoiceProp && Boolean(invoiceId));
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (invoiceProp) {
      setFetchedInvoice(invoiceProp);
      setIsLoading(false);
      setLoadError(null);
      return;
    }
    if (!invoiceId) {
      setFetchedInvoice(null);
      setIsLoading(false);
      return;
    }
    let active = true;
    setIsLoading(true);
    setLoadError(null);
    salesApiService
      .getSale(invoiceId)
      .then((res) => {
        if (!active) return;
        if (res?.sale) {
          setFetchedInvoice(mapApiSalesInvoice(res.sale));
        } else {
          setFetchedInvoice(null);
        }
      })
      .catch((err: any) => {
        if (!active) return;
        setLoadError(err?.message || 'Failed to load invoice.');
        setFetchedInvoice(null);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [invoiceProp, invoiceId]);

  const invoice = fetchedInvoice;

  const fallbackBranchLabel =
    currentBranchId === 'ALL'
      ? 'All Branches'
      : branches.find((b) => b.id === currentBranchId)?.name || currentBranchId;

  if (isLoading) {
    return (
      <WorkflowPageLayout
        title="Invoice Detail"
        subtitle="Loading..."
        branchLabel={fallbackBranchLabel}
        isBranchLocked={!isSuperAdmin}
        isAllBranches={currentBranchId === 'ALL'}
        onBack={onClose}
        testId="invoice-detail-page"
      >
        <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-xs text-slate-500">
          Loading invoice from server...
        </div>
      </WorkflowPageLayout>
    );
  }

  if (!invoice) {
    return (
      <WorkflowPageLayout
        title="Invoice Detail"
        subtitle={loadError ? 'Error Loading Invoice' : 'Record Not Found'}
        branchLabel={fallbackBranchLabel}
        isBranchLocked={!isSuperAdmin}
        isAllBranches={currentBranchId === 'ALL'}
        onBack={onClose}
        testId="invoice-detail-page"
      >
        <div className="p-8 text-center bg-white rounded-xl border border-slate-200 space-y-3">
          <Receipt className="h-8 w-8 mx-auto text-slate-300" />
          <p className="text-xs font-semibold text-slate-700">Sales invoice record not found.</p>
          <Button size="sm" variant="outline" onClick={onClose}>
            Back to Invoices
          </Button>
        </div>
      </WorkflowPageLayout>
    );
  }

  const liveInvoice = invoice;
  const liveOutstanding = invoice.status === 'REVERSED' ? 0 : Math.max(0, Number(invoice.outstanding ?? 0));
  const invoiceBranchLabel = liveInvoice.branchName || branches.find((b) => b.id === liveInvoice.branchId)?.name || liveInvoice.branchId;

  // Sensitive cost & margin permissions
  const canViewCost =
    session?.user.role === 'SUPER_ADMIN' ||
    session?.user.role === 'ADMIN' ||
    session?.permissions.includes('VIEW_COST');
  const canViewMargin =
    session?.user.role === 'SUPER_ADMIN' ||
    session?.user.role === 'ADMIN' ||
    session?.permissions.includes('VIEW_MARGIN');

  const isReversed = liveInvoice.status === 'REVERSED';
  const isFullyReturned = liveInvoice.returnStatus === 'FULLY_RETURNED';
  const formatStatusLabel = (st: string) =>
    st === 'REVERSED' ? 'VOIDED' : st.replace(/_/g, ' ');

  return (
    <WorkflowPageLayout
      title={liveInvoice.invoiceNo}
      subtitle={`${businessSettingsService.getSettings().businessName} · Retail Invoice`}
      branchLabel={invoiceBranchLabel}
      isBranchLocked={!isSuperAdmin}
      onBack={onClose}
      testId="invoice-detail-page"
    >
      {/* CONTENT */}
      <div className="space-y-4">
          {/* REVERSAL BANNER IF REVERSED */}
          {isReversed && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-rose-700">
                <AlertTriangle className="h-4 w-4" />
                <span>INVOICE REVERSED</span>
              </div>
              <p className="text-[11px]">Reason: {liveInvoice.reversalReason || 'Approved void reversal'}</p>
              {(liveInvoice.reversedBy || liveInvoice.reversedAt) && (
                <p className="text-[10px] text-rose-600 font-mono">
                  Reversed by: {liveInvoice.reversedBy || 'Authorized Manager'}
                  {liveInvoice.reversedAt ? ` on ${new Date(liveInvoice.reversedAt).toLocaleString()}` : ''}
                </p>
              )}
            </div>
          )}

          {/* SUMMARY HERO */}
          <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
            <div className="flex justify-between items-start">
              <div>
                <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block">
                  Customer
                </span>
                <span className="text-sm font-semibold text-slate-900 block mt-0.5">
                  {liveInvoice.customerName}
                </span>
                {liveInvoice.customerMobile && (
                  <span className="text-[11px] text-slate-500 font-mono">
                    {liveInvoice.customerMobile}
                  </span>
                )}
              </div>
              <div className="flex flex-col items-end gap-1">
                <Badge
                  variant={
                    liveInvoice.status === 'REVERSED' || liveInvoice.returnStatus === 'FULLY_RETURNED'
                      ? 'error'
                      : liveInvoice.status === 'PAID'
                        ? 'success'
                        : 'warning'
                  }
                >
                  {isReversed ? 'VOIDED' : formatStatusLabel(liveInvoice.status)}
                </Badge>
                {liveInvoice.returnStatus !== 'NOT_RETURNED' && (
                  <Badge variant="outline" size="sm">
                    {liveInvoice.returnStatus === 'PARTIALLY_RETURNED' ? 'PARTIAL VOID' : 'FULLY VOIDED'}
                  </Badge>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-xs">
              <div>
                <span className="text-slate-400 block text-[10px]">Date/Time:</span>
                <span className="font-semibold text-slate-800">
                  {liveInvoice.createdAt.startsWith('Today')
                    ? liveInvoice.createdAt
                    : new Date(liveInvoice.createdAt).toLocaleDateString()}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">Branch:</span>
                <span className="font-semibold text-slate-800">{liveInvoice.branchName}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">Shift:</span>
                <span className="font-semibold text-slate-800 font-mono">{liveInvoice.shiftId}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">Sold By:</span>
                <span className="font-semibold text-slate-800">{liveInvoice.createdByName}</span>
              </div>
            </div>
          </div>

          {/* FINANCIAL BREAKDOWN */}
          <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-2 text-xs">
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
              Financial Breakdown
            </span>

            <div className="divide-y divide-slate-100">
              <div className="py-1.5 flex justify-between">
                <span className="text-slate-500">Gross Subtotal:</span>
                <span className="font-semibold text-slate-900">
                  <CurrencyText amount={liveInvoice.subtotal} size="sm" />
                </span>
              </div>
              {liveInvoice.discountTotal > 0 && (
                <div className="py-1.5 flex justify-between text-emerald-700">
                  <span>Discounts Applied:</span>
                  <span className="font-semibold">- <CurrencyText amount={liveInvoice.discountTotal} size="sm" /></span>
                </div>
              )}
              {liveInvoice.taxTotal > 0 && (
                <div className="py-1.5 flex justify-between text-slate-600">
                  <span>Tax:</span>
                  <span className="font-semibold">+ <CurrencyText amount={liveInvoice.taxTotal} size="sm" /></span>
                </div>
              )}
              <div className="py-1.5 flex justify-between font-semibold">
                <span className="text-slate-900">Customer Grand Total:</span>
                <span className="text-slate-900 text-sm">
                  <CurrencyText amount={liveInvoice.grandTotal} size="sm" />
                </span>
              </div>
              <div className="py-1.5 flex justify-between">
                <span className="text-slate-500">Total Paid So Far:</span>
                <span className="font-semibold text-emerald-700 tabular-nums">
                  <CurrencyText amount={liveInvoice.amountPaid} size="sm" className="text-emerald-700" />
                </span>
              </div>
              <div className="py-1.5 flex justify-between">
                <span className="text-slate-500">Remaining Balance Due:</span>
                <span
                  className={cn(
                    'font-semibold tabular-nums',
                    liveOutstanding > 0 ? 'text-amber-700' : 'text-emerald-700'
                  )}
                >
                  <CurrencyText
                    amount={liveOutstanding}
                    size="sm"
                    className={liveOutstanding > 0 ? 'text-amber-700' : 'text-emerald-700'}
                  />
                </span>
              </div>
              <div className="py-1.5 flex justify-between">
                <span className="text-slate-500">Payment Status:</span>
                <Badge
                  variant={
                    isReversed || liveInvoice.returnStatus === 'FULLY_RETURNED'
                      ? 'error'
                      : liveInvoice.status === 'PAID'
                        ? 'success'
                        : 'warning'
                  }
                  size="sm"
                >
                  {isReversed ? 'VOIDED' : formatStatusLabel(liveInvoice.status)}
                </Badge>
              </div>
              <div className="py-1.5 flex justify-between">
                <span className="text-slate-500">Net Retail Sales Revenue:</span>
                <span className="font-semibold text-slate-900">
                  <CurrencyText amount={liveInvoice.salesRevenue} size="sm" />
                </span>
              </div>

              {/* COGS & PROFIT MARGIN (PERMISSION GUARDED) */}
              {canViewCost && (
                <div className="py-1.5 flex justify-between text-slate-500 pt-2 border-t border-slate-100">
                  <span>Total COGS Basis:</span>
                  <span className="font-semibold font-mono text-slate-800">
                    <CurrencyText amount={liveInvoice.totalCOGS} size="sm" />
                  </span>
                </div>
              )}
              {canViewMargin && (
                <div className="py-1.5 flex justify-between text-emerald-800 font-semibold bg-emerald-50/50 px-2 rounded">
                  <span>Gross Retail Profit:</span>
                  <span>
                    <CurrencyText amount={liveInvoice.grossRetailProfit} size="sm" />
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* PAYMENTS RECEIVED */}
          <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                Payment Collections ({liveInvoice.payments.length})
              </span>
              {liveOutstanding > 0 && !isReversed && liveInvoice.customerId && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    const base = window.location.hash.startsWith('#/management')
                      ? '#/management/sales/collect'
                      : '#/sales/collect';
                    window.location.hash = `${base}?invoiceId=${encodeURIComponent(liveInvoice.id)}&customerId=${encodeURIComponent(liveInvoice.customerId || '')}`;
                  }}
                  className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 underline cursor-pointer"
                >
                  + Collect Payment
                </button>
              )}
            </div>

            {liveInvoice.payments.length === 0 ? (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium">
                No payment collected yet. Full amount is due on customer account.
              </div>
            ) : (
              <div className="space-y-1.5">
                {liveInvoice.payments.map((p) => (
                  <div
                    key={p.id}
                    className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <Wallet className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-800 block text-xs truncate">
                          {p.paymentAccountName}
                        </span>
                        <span className="text-[10px] text-slate-500 font-medium block">
                          {p.paymentMethod}
                          {p.sourceType === 'LATER_CUSTOMER_PAYMENT' ? ' • Later Collection' : ' • POS'}
                          {p.reference || p.receiptNo ? ` • Ref: ${p.reference || p.receiptNo}` : ''}
                        </span>
                        <span className="text-[10px] text-slate-400 block">
                          {new Date(p.collectedAt || p.timestamp).toLocaleString()} • {p.actorUserName || liveInvoice.createdByName}
                        </span>
                      </div>
                    </div>
                    <div className="text-right shrink-0 space-y-0.5">
                      <span className="font-semibold text-slate-900 text-xs block tabular-nums">
                        <CurrencyText amount={p.appliedAmount ?? p.amount} size="sm" />
                      </span>
                      {p.remainingOutstandingAfter !== undefined && (
                        <span className="text-[9px] text-slate-500 block font-medium tabular-nums">
                          Bal After: Rs {p.remainingOutstandingAfter.toLocaleString()}
                        </span>
                      )}
                      {p.changeAmount !== undefined && p.changeAmount > 0 && (
                        <span className="text-[9px] text-slate-400 block font-medium">
                          Change: Rs {p.changeAmount}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setReprintPayment(p);
                          setReceiptOpen(true);
                        }}
                        className="text-[10px] font-semibold text-orange-600 hover:text-orange-700 underline cursor-pointer block ml-auto"
                      >
                        Receipt
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* LINE ITEMS */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block px-0.5">
              Purchased Products ({liveInvoice.lines.length})
            </span>

            <div className="space-y-2">
              {liveInvoice.lines.map((l) => (
                <div
                  key={l.id}
                  className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2 text-xs"
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <span className="font-semibold text-slate-900 block">{l.productName}</span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        SKU: {l.sku} • {l.quantity} unit(s)
                      </span>
                    </div>

                    <div className="text-right">
                      <span className="font-semibold text-slate-900 block text-xs">
                        <CurrencyText amount={l.lineTotal} size="sm" />
                      </span>
                      <span className="text-[10px] text-slate-400 font-medium">
                        @ Rs {l.unitSalePrice.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {/* IMEIS */}
                  {l.imeis && l.imeis.length > 0 && (
                    <div className="p-2 bg-orange-50/60 rounded-xl border border-orange-100 text-[10px] font-mono text-orange-950 space-y-0.5">
                      <span className="font-semibold block text-[10px]">IMEI Handsets:</span>
                      {l.imeis.map((imei, idx) => (
                        <div key={idx} className="flex justify-between">
                          <span>Unit #{idx + 1}: {imei}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {l.returnedQuantity > 0 && (
                    <div className="text-[10px] font-semibold text-rose-600 bg-rose-50 px-2 py-0.5 rounded">
                      Voided: {l.returnedQuantity} of {l.quantity} units
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* ACTION BUTTONS */}
          <div className="pt-2 pb-6 space-y-2">
            {liveOutstanding > 0 && !isReversed && liveInvoice.customerId && (
              <Button
                type="button"
                onClick={() => {
                  onClose();
                  const prefix = session?.user.role === 'SALES' ? '#/sales' : '#/management/sales';
                  if (typeof window !== 'undefined') {
                    window.location.hash = `${prefix}/collect?invoiceId=${encodeURIComponent(liveInvoice.id)}`;
                  }
                }}
                className="w-full min-h-[44px] h-11 px-4 rounded-xl text-xs font-semibold bg-orange-500 hover:bg-orange-600 text-white flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer shadow-xs"
              >
                <Wallet className="h-4 w-4 shrink-0" />
                <span>Collect Payment (Rs {liveOutstanding.toLocaleString()} Due)</span>
              </Button>
            )}

            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setReprintPayment(null);
                setReceiptOpen(true);
              }}
              className="w-full min-h-[44px] h-11 px-4 rounded-xl text-xs font-semibold border-orange-300 bg-white text-orange-600 hover:bg-orange-50 flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer shadow-2xs"
            >
              <Printer className="h-4 w-4 shrink-0" />
              <span>View / Reprint Receipt</span>
            </Button>

            {!isReversed && !isFullyReturned && onInitiateReturn && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  onClose();
                  onInitiateReturn(liveInvoice);
                }}
                data-testid="btn-void-sale"
                className="w-full min-h-[44px] h-11 px-4 rounded-xl text-xs font-semibold text-rose-600 border-rose-300 bg-white hover:bg-rose-50 flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer shadow-2xs"
              >
                <RotateCcw className="h-4 w-4 shrink-0" />
                <span>Void Sale</span>
              </Button>
            )}
          </div>
          <div className="pb-16" />
        </div>

        {/* RECEIPT MODAL (Focused 80mm Print Preview Exception) */}
        {receiptOpen && (
          <ReceiptModal
            invoice={liveInvoice}
            payment={reprintPayment}
            isReprint={true}
            onClose={() => {
              setReceiptOpen(false);
              setReprintPayment(null);
            }}
          />
        )}
    </WorkflowPageLayout>
  );
};

export const InvoiceDetailPage = InvoiceDetailModal;
