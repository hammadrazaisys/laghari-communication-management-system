/**
 * Thermal & Mobile Receipt Modal Preview (80mm Compliant, Pure Read-Only)
 * Laghari Communication Management System
 */

import React, { useState } from 'react';
import { SalesInvoice, SalesPayment } from '../../types/sales';
import { Button } from '../ui/button';
import { ThermalInvoiceReceipt } from './thermal-invoice-receipt';
import { ThermalPaymentReceipt } from './thermal-payment-receipt';
import { businessSettingsService } from '../../services/settings/businessSettingsService';
import {
  X,
  Printer,
  Share2,
  Download,
  CheckCircle2,
} from 'lucide-react';

export interface ReceiptModalProps {
  invoice: SalesInvoice | null;
  payment?: SalesPayment | null;
  isReprint?: boolean;
  onClose: () => void;
  onNewSale?: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  invoice,
  payment,
  isReprint = false,
  onClose,
  onNewSale,
}) => {
  const [feedbackMsg, setFeedbackMsg] = useState<string>('');
  const [viewMode, setViewMode] = useState<'PAYMENT' | 'INVOICE'>(
    payment ? 'PAYMENT' : 'INVOICE'
  );

  if (!invoice) return null;

  const handlePrint = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
      setFeedbackMsg(`80mm receipt sent to printer (${invoice.invoiceNo}).`);
    }
  };

  const handleShare = async () => {
    const settings = businessSettingsService.getSettings();
    const bizTitle = settings.receiptBusinessName || settings.businessName;
    const summaryText =
      viewMode === 'PAYMENT' && payment
        ? `${bizTitle} Payment Receipt ${payment.receiptNo || payment.paymentId} | Invoice: ${invoice.invoiceNo} | Paid: Rs ${(payment.appliedAmount ?? payment.amount).toLocaleString()} | Balance Due: Rs ${payment.remainingOutstandingAfter.toLocaleString()}`
        : `${bizTitle} Invoice ${invoice.invoiceNo} | Total: Rs ${invoice.grandTotal.toLocaleString()} | Paid: Rs ${invoice.amountPaid.toLocaleString()} | Balance Due: Rs ${invoice.outstanding.toLocaleString()}`;

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(summaryText);
        setFeedbackMsg('Receipt summary copied to clipboard for sharing.');
      } else {
        setFeedbackMsg(summaryText);
      }
    } catch {
      setFeedbackMsg('Receipt summary ready to share.');
    }
  };

  return (
    <div className="fixed inset-0 z-60 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-xs select-none">
      <div className="w-full max-w-[400px] h-[92vh] sm:h-[88vh] bg-slate-100 rounded-t-2xl sm:rounded-xl flex flex-col overflow-hidden shadow-lg animate-in slide-in-from-bottom-6 duration-200">
        {/* HEADER BAR */}
        <div className="no-print bg-white px-4 py-3 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <span className="text-xs font-semibold text-slate-800">
              {viewMode === 'PAYMENT' ? 'Payment Receipt (80mm)' : 'Thermal Invoice (80mm)'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* OPTIONAL MODE TOGGLE IF PAYMENT PROVIDED */}
        {payment && (
          <div className="no-print bg-white px-4 py-2 border-b border-slate-200 flex gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('PAYMENT')}
              className={`flex-1 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                viewMode === 'PAYMENT'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              Payment Receipt
            </button>
            <button
              type="button"
              onClick={() => setViewMode('INVOICE')}
              className={`flex-1 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                viewMode === 'INVOICE'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              Full Invoice Summary
            </button>
          </div>
        )}

        {/* THERMAL PAPER CONTAINER */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 pb-6 flex flex-col items-center gap-2">
          {feedbackMsg && (
            <div className="no-print w-full px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800 text-center">
              {feedbackMsg}
            </div>
          )}

          <div
            id="receipt-thermal-paper"
            className="w-full max-w-[76mm] bg-white rounded-lg shadow-md border border-slate-200 overflow-hidden"
          >
            {viewMode === 'PAYMENT' && payment ? (
              <ThermalPaymentReceipt
                payment={payment}
                invoice={invoice}
                isReprint={isReprint}
              />
            ) : (
              <ThermalInvoiceReceipt
                invoice={invoice}
                isReprint={isReprint}
              />
            )}
          </div>
        </div>

        {/* BOTTOM ACTION BAR */}
        <div className="no-print bg-white p-3 border-t border-slate-200 space-y-2 shrink-0">
          <div className="grid grid-cols-3 gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handlePrint}
              className="h-10 rounded-xl text-xs font-semibold flex flex-row items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5 text-slate-600 shrink-0" />
              <span>Print</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleShare}
              className="h-10 rounded-xl text-xs font-semibold flex flex-row items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Share2 className="h-3.5 w-3.5 text-slate-600 shrink-0" />
              <span>Share</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handlePrint}
              className="h-10 rounded-xl text-xs font-semibold flex flex-row items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              <span>PDF</span>
            </Button>
          </div>

          {onNewSale && (
            <Button
              type="button"
              onClick={() => {
                onClose();
                onNewSale();
              }}
              className="w-full h-11 rounded-xl text-xs font-semibold bg-orange-500 hover:bg-orange-600 text-white cursor-pointer shadow-xs"
            >
              New Sale
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
