/**
 * Detailed Purchase Voucher View Modal
 * Laghari Communication Management System
 */

import React, { useState } from 'react';
import { Purchase } from '../../types/purchases';
import { CurrencyText } from '../ui/currency-text';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import {
  BarcodeLabelPrintModal,
  BarcodeLabelPrintItem,
} from '../inventory/barcode-label-print-modal';
import {
  X,
  ShoppingCart,
  Building2,
  Calendar,
  Wallet,
  Smartphone,
  RotateCcw,
  CheckCircle2,
  Package,
  Printer,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface PurchaseDetailModalProps {
  purchase: Purchase | null;
  onClose: () => void;
  onInitiateReturn?: (purchase: Purchase) => void;
}

export const PurchaseDetailModal: React.FC<PurchaseDetailModalProps> = ({
  purchase,
  onClose,
  onInitiateReturn,
}) => {
  const { currentBranchId, branches } = useBranch();
  const { session } = useAuth();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const [printOpen, setPrintOpen] = useState(false);

  const branchLabel = purchase
    ? branches.find((b) => b.id === purchase.branchId)?.name || purchase.branchId
    : currentBranchId === 'ALL'
      ? 'All Branches'
      : branches.find((b) => b.id === currentBranchId)?.name || currentBranchId;

  if (!purchase) {
    return (
      <WorkflowPageLayout
        title="Purchase Detail"
        subtitle="Voucher Not Found"
        branchLabel={branchLabel}
        isBranchLocked={!isSuperAdmin}
        onBack={onClose}
        testId="purchase-detail-page"
      >
        <div className="p-8 text-center bg-white rounded-xl border border-slate-200 space-y-3">
          <ShoppingCart className="h-8 w-8 mx-auto text-slate-300" />
          <p className="text-xs font-semibold text-slate-700">Purchase record not found.</p>
          <Button size="sm" variant="outline" onClick={onClose}>
            Back to Purchases
          </Button>
        </div>
      </WorkflowPageLayout>
    );
  }

  const labelItems: BarcodeLabelPrintItem[] = purchase.items.map((it) => ({
    product: {
      id: it.productId,
      sku: it.sku || '',
      name: it.productName || 'Product',
      barcode: it.sku || it.productId,
      defaultSalePrice: Number(it.unitCost || 0),
      defaultPurchaseCost: Number(it.unitCost || 0),
    } as any,
    quantity: it.quantity || 1,
    imei: it.devices && it.devices.length === 1 ? it.devices[0].imei1 : undefined,
  }));

  return (
    <WorkflowPageLayout
      title={purchase.purchaseNo}
      subtitle={`Vendor Invoice: ${purchase.supplierInvoiceNo}`}
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      onBack={onClose}
      testId="purchase-detail-page"
    >
      {/* CONTENT */}
      <div className="space-y-4">
          {/* TOP SUMMARY CARD */}
          <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
            <div className="flex justify-between items-start">
              <div>
                <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block">
                  Supplier
                </span>
                <span className="text-sm font-semibold text-slate-900 block mt-0.5">
                  {purchase.supplierName}
                </span>
                <span className="text-[11px] text-slate-500 font-mono">
                  Invoice: {purchase.supplierInvoiceNo}
                </span>
              </div>
              <Badge
                variant={
                  purchase.status === 'PAID'
                    ? 'success'
                    : purchase.status === 'CREDIT'
                    ? 'warning'
                    : 'default'
                }
              >
                {purchase.status}
              </Badge>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-xs">
              <div>
                <span className="text-slate-400 block text-[10px]">Purchase Date:</span>
                <span className="font-semibold text-slate-800">
                  {new Date(purchase.purchaseDate).toLocaleDateString()}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">Branch:</span>
                <span className="font-semibold text-slate-800">{branchLabel}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">Payment Mode:</span>
                <span className="font-semibold text-slate-800">{purchase.paymentMode}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">Purchased / Entered By:</span>
                <span className="font-semibold text-slate-800">{purchase.enteredBy}</span>
              </div>
              <div className="col-span-2">
                <span className="text-slate-400 block text-[10px]">Payment Source Account:</span>
                <span className="font-semibold text-slate-900">
                  {purchase.paymentAccountName || (purchase.paidAmount > 0 ? 'Branch Payment Account' : 'Credit (Unpaid)')}
                </span>
              </div>
            </div>
          </div>

          {/* FINANCIAL SETTLEMENT BREAKDOWN */}
          <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-2 text-xs">
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
              Financial Breakdown
            </span>

            <div className="divide-y divide-slate-100">
              <div className="py-1.5 flex justify-between">
                <span className="text-slate-500">Gross Subtotal:</span>
                <span className="font-semibold text-slate-900">
                  <CurrencyText amount={purchase.subtotal} size="sm" />
                </span>
              </div>
              {purchase.discount > 0 && (
                <div className="py-1.5 flex justify-between">
                  <span className="text-slate-500">Discount:</span>
                  <span className="font-semibold text-emerald-600">
                    - <CurrencyText amount={purchase.discount} size="sm" />
                  </span>
                </div>
              )}
              {purchase.tax > 0 && (
                <div className="py-1.5 flex justify-between">
                  <span className="text-slate-500">Tax:</span>
                  <span className="font-semibold text-slate-800">
                    + <CurrencyText amount={purchase.tax} size="sm" />
                  </span>
                </div>
              )}
              {purchase.otherCosts > 0 && (
                <div className="py-1.5 flex justify-between">
                  <span className="text-slate-500">Additional Charges:</span>
                  <span className="font-semibold text-slate-800">
                    + <CurrencyText amount={purchase.otherCosts} size="sm" />
                  </span>
                </div>
              )}
              <div className="py-1.5 flex justify-between font-semibold">
                <span className="text-slate-900">Grand Total:</span>
                <span className="text-slate-900">
                  <CurrencyText amount={purchase.grandTotal} size="sm" />
                </span>
              </div>
              <div className="py-1.5 flex justify-between">
                <span className="text-slate-500">
                  Paid Amount (Source: {purchase.paymentAccountName || 'Unpaid / Credit'}):
                </span>
                <span className="font-semibold text-emerald-600">
                  <CurrencyText amount={purchase.paidAmount} size="sm" />
                </span>
              </div>
              <div className="py-1.5 flex justify-between">
                <span className="text-slate-500">Credit Payable Remaining:</span>
                <span className={cn('font-semibold', purchase.outstandingAmount > 0 ? 'text-amber-700' : 'text-slate-900')}>
                  <CurrencyText amount={purchase.outstandingAmount} size="sm" />
                </span>
              </div>
            </div>
          </div>

          {/* LINE ITEMS WITH UNIT COST SNAPSHOTS */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block px-0.5">
              Purchased Items ({purchase.items.length})
            </span>

            <div className="space-y-2">
              {purchase.items.map((it, idx) => (
                <div
                  key={it.id || idx}
                  className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2 text-xs"
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <span className="font-semibold text-slate-900 block">{it.productName}</span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        SKU: {it.sku} • {it.quantity} units
                      </span>
                    </div>

                    <div className="text-right">
                      <span className="font-semibold text-slate-900 block">
                        <CurrencyText amount={it.lineTotal} size="sm" />
                      </span>
                      <span className="text-[10px] text-slate-400">
                        Cost Snapshot: Rs {it.unitCost.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {/* IMEI DEVICES LIST IF PRESENT */}
                  {it.devices && it.devices.length > 0 && (
                    <div className="p-2.5 bg-orange-50/50 rounded-xl border border-orange-100 space-y-1.5 text-[11px]">
                      <div className="flex items-center gap-1 text-orange-900 font-semibold">
                        <Smartphone className="h-3.5 w-3.5" />
                        <span>Registered IMEI Handsets ({it.devices.length}):</span>
                      </div>
                      <div className="space-y-1">
                        {it.devices.map((dev, dIdx) => (
                          <div
                            key={dIdx}
                            className="flex justify-between items-center text-slate-700 font-mono text-[10px] bg-white px-2 py-1 rounded border border-orange-100"
                          >
                            <span>IMEI 1: {dev.imei1} {dev.imei2 ? `| 2: ${dev.imei2}` : ''}</span>
                            <span className="font-semibold text-slate-500 uppercase">{dev.condition}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* NOTES */}
          {purchase.notes && (
            <div className="p-3 rounded-xl bg-white border border-slate-200 text-xs">
              <span className="font-semibold text-slate-700 block">Voucher Notes:</span>
              <p className="text-slate-600 text-[11px] mt-0.5">{purchase.notes}</p>
            </div>
          )}

          {/* ACTIONS */}
          <div className="pt-2 pb-6 space-y-2">
            {labelItems.length > 0 && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setPrintOpen(true)}
                className="w-full h-11 text-xs font-semibold text-slate-800 border-slate-200 hover:bg-slate-50 flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <Printer className="h-4 w-4 text-orange-600" />
                <span>Print Barcode Labels</span>
              </Button>
            )}
            {onInitiateReturn && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  onClose();
                  onInitiateReturn(purchase);
                }}
                className="w-full h-11 text-xs font-semibold text-rose-700 border-rose-200 hover:bg-rose-50 flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Initiate Purchase Return</span>
              </Button>
            )}
          </div>
      </div>

      {printOpen && labelItems.length > 0 && (
        <BarcodeLabelPrintModal items={labelItems} onClose={() => setPrintOpen(false)} />
      )}
    </WorkflowPageLayout>
  );
};

export const PurchaseDetailPage = PurchaseDetailModal;
