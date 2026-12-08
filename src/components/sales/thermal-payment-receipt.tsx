/**
 * 80mm Thermal Customer Payment Receipt (Read-Only Pure Render)
 * Laghari Communication Management System
 */

import React from 'react';
import { SalesInvoice, SalesPayment } from '../../types/sales';
import { businessSettingsService } from '../../services/settings/businessSettingsService';
import { POWERED_BY_TEXT } from '../../constants/config';
import { cn } from '../../utils/cn';

export interface ThermalPaymentReceiptProps {
  payment: SalesPayment;
  invoice: SalesInvoice;
  isReprint?: boolean;
  className?: string;
}

export const ThermalPaymentReceipt: React.FC<ThermalPaymentReceiptProps> = ({
  payment,
  invoice,
  isReprint = false,
  className,
}) => {
  const settings = businessSettingsService.getSettings();
  const businessTitle = settings.receiptBusinessName || settings.businessName || 'Business POS';
  const contactPhone = settings.receiptPhone || settings.phone || '';
  const contactAddress = settings.receiptAddress || settings.address || '';

  const applied = payment.appliedAmount ?? payment.amount;
  const remainingAfter = payment.remainingOutstandingAfter;
  const previousOutstanding = Math.max(0, Math.round((remainingAfter + applied) * 100) / 100);

  const formattedDate = (() => {
    const dt = new Date(payment.collectedAt || payment.timestamp);
    return Number.isNaN(dt.getTime()) ? payment.collectedAt : dt.toLocaleString();
  })();

  return (
    <div
      className={cn(
        'thermal-receipt-80mm thermal-print-area bg-white text-slate-900 p-3.5 text-[11px] leading-snug font-sans select-text',
        className
      )}
    >
      {/* HEADER (Dynamic Business Settings) */}
      <div className="text-center border-b border-dashed border-slate-400 pb-2.5">
        <div className="text-sm font-semibold tracking-tight text-slate-900">
          {businessTitle}
        </div>
        <div className="text-[10px] font-medium text-slate-700">
          {invoice.branchName} ({invoice.branchId})
        </div>
        {(contactPhone || contactAddress) && (
          <div className="text-[9px] text-slate-600 mt-0.5 space-y-0.5">
            {contactAddress && <div>{contactAddress}</div>}
            {contactPhone && <div className="font-mono">Tel: {contactPhone}</div>}
          </div>
        )}
        <div className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-900">
          Customer Payment Receipt
        </div>
        {isReprint && (
          <div className="mt-1 inline-block px-2 py-0.5 border border-slate-400 rounded text-[9px] font-semibold uppercase tracking-wider text-slate-700">
            Duplicate Copy / Reprint
          </div>
        )}
      </div>

      {/* RECEIPT DETAILS */}
      <div className="py-2 border-b border-dashed border-slate-300 space-y-1 text-[10px]">
        <div className="flex justify-between gap-2">
          <span className="text-slate-500">Receipt #</span>
          <span className="font-mono font-semibold text-slate-900">
            {payment.receiptNo || payment.paymentId}
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-slate-500">Invoice #</span>
          <span className="font-mono font-medium text-slate-900">{invoice.invoiceNo}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-slate-500">Date / Time</span>
          <span className="text-right text-slate-800">{formattedDate}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-slate-500">Customer</span>
          <span className="font-medium text-slate-900 text-right">
            {payment.customerName || invoice.customerName}
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-slate-500">Collected By</span>
          <span className="text-slate-800 text-right">{payment.actorUserName}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-slate-500">Payment Method</span>
          <span className="text-right text-slate-800">{payment.paymentMethod}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-slate-500">Payment Account</span>
          <span className="text-right text-slate-800">{payment.paymentAccountName}</span>
        </div>
        {payment.reference && (
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Reference</span>
            <span className="font-mono text-slate-800">{payment.reference}</span>
          </div>
        )}
      </div>

      {/* AMOUNTS */}
      <div className="py-2.5 border-b border-dashed border-slate-300 space-y-1.5 text-[10px] tabular-nums">
        <div className="flex justify-between text-slate-600">
          <span>Previous Outstanding</span>
          <span>Rs {previousOutstanding.toLocaleString()}</span>
        </div>
        <div className="flex justify-between text-[12px] font-semibold text-emerald-700 pt-1 border-t border-slate-200">
          <span>Payment Received</span>
          <span>Rs {applied.toLocaleString()}</span>
        </div>
        {payment.tenderedAmount && payment.tenderedAmount > applied && (
          <div className="flex justify-between text-slate-500 text-[9px]">
            <span>Cash Tendered / Change</span>
            <span>
              Rs {payment.tenderedAmount.toLocaleString()} / Rs{' '}
              {(payment.changeAmount || 0).toLocaleString()}
            </span>
          </div>
        )}
        <div
          className={cn(
            'flex justify-between font-semibold pt-1 border-t border-slate-200',
            remainingAfter > 0 ? 'text-amber-800' : 'text-emerald-700'
          )}
        >
          <span>Remaining Outstanding</span>
          <span>Rs {remainingAfter.toLocaleString()}</span>
        </div>
      </div>

      {payment.notes && (
        <div className="py-1.5 border-b border-dashed border-slate-300 text-[9px] text-slate-600">
          Note: {payment.notes}
        </div>
      )}

      {/* FOOTER */}
      <div className="pt-2.5 text-center space-y-1 text-[9px] text-slate-600">
        <div>{settings.receiptFooter || 'Thank you for your payment'}</div>
        <div>
          {remainingAfter === 0 ? 'Invoice Settled in Full' : 'Remaining balance due on customer account'}
        </div>
        <div className="text-[8px] font-medium text-slate-500">{POWERED_BY_TEXT}</div>
        <div className="text-[8px] font-mono text-slate-400">
          {payment.paymentId} · Receipt {payment.receiptNo || payment.paymentId}
        </div>
      </div>
    </div>
  );
};
