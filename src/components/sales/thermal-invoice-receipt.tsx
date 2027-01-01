/**
 * 80mm Thermal Sales Invoice Receipt (Read-Only Pure Render)
 * Laghari Communication Management System
 */

import React from 'react';
import { SalesInvoice } from '../../types/sales';
import { businessSettingsService } from '../../services/settings/businessSettingsService';
import { POWERED_BY_TEXT } from '../../constants/config';
import { cn } from '../../utils/cn';

export interface ThermalInvoiceReceiptProps {
  invoice: SalesInvoice;
  isReprint?: boolean;
  className?: string;
}

export const ThermalInvoiceReceipt: React.FC<ThermalInvoiceReceiptProps> = ({
  invoice,
  isReprint = false,
  className,
}) => {
  const settings = businessSettingsService.getSettings();
  const businessTitle = settings.receiptBusinessName || settings.businessName || 'Business POS';
  const contactPhone = settings.receiptPhone || settings.phone || '';
  const contactAddress = settings.receiptAddress || settings.address || '';

  const isReversed = invoice.status === 'REVERSED';
  const isUnpaid = invoice.status === 'UNPAID';
  const isPartial =
    !isReversed &&
    !isUnpaid &&
    (invoice.status === 'PARTIALLY_PAID' ||
      invoice.status === 'PARTIAL' ||
      invoice.outstanding > 0);

  const paymentStatusLabel = isReversed
    ? 'REVERSED'
    : isUnpaid
    ? 'UNPAID'
    : isPartial
    ? 'PARTIALLY PAID'
    : 'PAID';

  const formattedDate = (() => {
    const dt = new Date(invoice.createdAt);
    return Number.isNaN(dt.getTime()) ? invoice.createdAt : dt.toLocaleString();
  })();

  const totalCashTendered = invoice.payments.reduce(
    (sum, p) => sum + (p.tenderedAmount && p.tenderedAmount > 0 ? p.tenderedAmount : 0),
    0
  );
  const totalCashChange = invoice.payments.reduce(
    (sum, p) => sum + (p.changeAmount || 0),
    0
  );

  // Paid Now represents the sum of all valid payment allocations belonging to the initial checkout
  const initialPaidNow = invoice.payments
    .filter((p) => {
      if ((p as any).isReversed || (p as any).status === 'REVERSED' || (p as any).status === 'VOIDED') {
        return false;
      }
      if ((p as any).paymentSource === 'LATER_COLLECTION') {
        return false;
      }
      return true;
    })
    .reduce((sum, p) => sum + (Number(p.appliedAmount ?? p.amount) || 0), 0);

  const invoiceDisc = invoice.invoiceDiscountAmount || 0;
  const lineDiscTotal = Math.max(0, invoice.discountTotal - invoiceDisc);

  return (
    <div
      className={cn(
        'thermal-receipt-80mm thermal-print-area bg-white text-slate-900 p-3.5 text-[11px] leading-snug font-sans select-text',
        className
      )}
    >
      {/* STORE HEADER (Dynamic Business Settings) */}
      <div className="text-center border-b border-dashed border-slate-400 pb-2.5">
        <div className="text-sm font-semibold tracking-tight text-slate-900">
          {businessTitle}
        </div>
        {settings.tagline && (
          <div className="text-[10px] text-slate-600">{settings.tagline}</div>
        )}
        <div className="text-[10px] font-medium text-slate-700 mt-0.5">
          {invoice.branchName} ({invoice.branchId})
        </div>
        {(contactPhone || contactAddress) && (
          <div className="text-[9px] text-slate-600 mt-0.5 space-y-0.5">
            {contactAddress && <div>{contactAddress}</div>}
            {contactPhone && <div className="font-mono">Tel: {contactPhone}</div>}
          </div>
        )}
        {isReprint && (
          <div className="mt-1 inline-block px-2 py-0.5 border border-slate-400 rounded text-[9px] font-semibold uppercase tracking-wider text-slate-700">
            Duplicate Copy / Reprint
          </div>
        )}
      </div>

      {/* PAYMENT / REVERSAL STATUS BANNER */}
      {isReversed ? (
        <div className="my-2 p-1.5 border border-rose-500 text-center text-rose-700 font-semibold text-[10px] uppercase tracking-wider">
          INVOICE REVERSED / VOIDED
        </div>
      ) : isPartial ? (
        <div className="my-2 p-1.5 bg-amber-50 border border-amber-400 text-center text-amber-900 font-semibold text-[10px] uppercase tracking-wider">
          PARTIALLY PAID — BALANCE DUE
        </div>
      ) : isUnpaid ? (
        <div className="my-2 p-1.5 bg-amber-50 border border-amber-400 text-center text-amber-900 font-semibold text-[10px] uppercase tracking-wider">
          UNPAID — CREDIT INVOICE
        </div>
      ) : (
        <div className="my-2 p-1 bg-emerald-50 border border-emerald-300 text-center text-emerald-800 font-semibold text-[10px] uppercase tracking-wider">
          PAID
        </div>
      )}

      {/* INVOICE METADATA */}
      <div className="py-2 border-b border-dashed border-slate-300 space-y-0.5 text-[10px]">
        <div className="flex justify-between gap-2">
          <span className="text-slate-500">Invoice #</span>
          <span className="font-mono font-semibold text-slate-900">{invoice.invoiceNo}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-slate-500">Date / Time</span>
          <span className="text-right text-slate-800">{formattedDate}</span>
        </div>
        {invoice.counterId && (
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Counter</span>
            <span className="font-mono text-slate-800">{invoice.counterId}</span>
          </div>
        )}
        <div className="flex justify-between gap-2">
          <span className="text-slate-500">Sold By</span>
          <span className="text-slate-800">{invoice.createdByName}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-slate-500">Customer</span>
          <span className="font-medium text-slate-900 text-right">{invoice.customerName}</span>
        </div>
        {invoice.customerMobile && (
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Mobile</span>
            <span className="font-mono text-slate-800">{invoice.customerMobile}</span>
          </div>
        )}
      </div>

      {/* LINE ITEMS */}
      <div className="py-2 border-b border-dashed border-slate-300 space-y-2">
        <div className="flex justify-between text-[9px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200 pb-1">
          <span>Item (Qty × Rate)</span>
          <span className="text-right">Net (Rs)</span>
        </div>
        {invoice.lines.map((l) => (
          <div key={l.id} className="space-y-0.5">
            <div className="flex justify-between items-start gap-2">
              <span className="font-medium text-slate-900 leading-tight">{l.productName}</span>
              <span className="font-mono font-semibold text-slate-900 shrink-0 tabular-nums">
                {l.lineTotal.toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between text-[9px] text-slate-600 tabular-nums">
              <span>
                {l.quantity} × Rs {l.unitSalePrice.toLocaleString()}
                {l.lineDiscountAmount > 0 ? ` · Disc -${l.lineDiscountAmount.toLocaleString()}` : ''}
              </span>
              <span>Net Rs {l.lineNetBeforeTax.toLocaleString()}</span>
            </div>
            {l.imeis && l.imeis.length > 0 && (
              <div className="text-[9px] font-mono text-slate-700 bg-slate-50 px-1 py-0.5 rounded">
                IMEI: {l.imeis.join(', ')}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* TOTALS */}
      <div className="py-2 border-b border-dashed border-slate-300 space-y-1 text-[10px] tabular-nums">
        <div className="flex justify-between text-slate-600">
          <span>Subtotal</span>
          <span>Rs {invoice.subtotal.toLocaleString()}</span>
        </div>
        {(lineDiscTotal > 0 || invoiceDisc > 0) && (
          <div className="flex justify-between text-emerald-700">
            <span>Discount</span>
            <span>- Rs {invoice.discountTotal.toLocaleString()}</span>
          </div>
        )}
        {invoice.taxTotal > 0 && (
          <div className="flex justify-between text-slate-600">
            <span>Tax</span>
            <span>+ Rs {invoice.taxTotal.toLocaleString()}</span>
          </div>
        )}
        <div className="flex justify-between text-[12px] font-semibold text-slate-900 pt-1 border-t border-slate-200">
          <span>Grand Total</span>
          <span>Rs {invoice.grandTotal.toLocaleString()}</span>
        </div>
      </div>

      {/* PAYMENTS & RECEIVABLE BALANCE */}
      <div className="py-2 border-b border-dashed border-slate-300 space-y-1 text-[10px] tabular-nums">
        <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-500">
          Payment Method(s) & Status: {paymentStatusLabel}
        </div>
        {invoice.payments.length === 0 ? (
          <div className="flex justify-between text-amber-800 font-medium">
            <span>Credit / Unpaid</span>
            <span>Rs 0</span>
          </div>
        ) : (
          invoice.payments.map((p, idx) => (
            <div key={p.id || `${p.paymentId}-${idx}`} className="flex justify-between text-slate-700">
              <span>
                {p.paymentMethod} ({p.paymentAccountName})
              </span>
              <span className="font-medium">
                Rs {(p.appliedAmount ?? p.amount).toLocaleString()}
              </span>
            </div>
          ))
        )}

        {totalCashTendered > 0 && (
          <div className="flex justify-between text-slate-500 text-[9px] pt-0.5">
            <span>Tendered / Change</span>
            <span>
              Rs {totalCashTendered.toLocaleString()} / Rs {totalCashChange.toLocaleString()}
            </span>
          </div>
        )}

        <div className="flex justify-between text-slate-700 pt-1 border-t border-slate-200">
          <span>Paid Now</span>
          <span>Rs {initialPaidNow.toLocaleString()}</span>
        </div>
        <div className="flex justify-between font-semibold text-slate-900">
          <span>Total Paid</span>
          <span>Rs {invoice.amountPaid.toLocaleString()}</span>
        </div>
        <div
          className={cn(
            'flex justify-between font-semibold',
            invoice.outstanding > 0 ? 'text-amber-800' : 'text-emerald-700'
          )}
        >
          <span>Remaining Balance Due</span>
          <span>Rs {invoice.outstanding.toLocaleString()}</span>
        </div>
      </div>

      {/* FOOTER */}
      <div className="pt-2.5 text-center space-y-1 text-[9px] text-slate-600">
        <div>{settings.receiptFooter || 'Thank you for your business!'}</div>
        <div className="text-[8px] font-medium text-slate-500">
          {POWERED_BY_TEXT}
        </div>
        <div className="text-[8px] font-mono text-slate-400">
          {invoice.invoiceNo} · {paymentStatusLabel}
        </div>
      </div>
    </div>
  );
};
