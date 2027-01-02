/**
 * Trade Families Views (`Sales & Customers`, `Inventory & Stock`, `Purchases & Suppliers`)
 * Laghari Communication Management System
 *
 * Mobile-first, 2-4 summary KPIs, tap row -> routed detail page, zero Tax UI.
 */

import React from 'react';
import {
  CustomerCollectionReportRow,
  CustomerOutstandingReportRow,
  CustomerVoidReportRow,
  DailyRetailSummary,
  ProductSaleRow,
  StockMovementReportRow,
} from '../../types/reports';
import { SalesInvoice } from '../../types/sales';
import {
  DamageLossReportRow,
  FifoValuationReportRow,
  ImeiStockReportRow,
  StockReconciliationRow,
} from '../../services/reports/inventoryReportService';
import {
  PurchaseReturnReportRow,
  PurchaseVoucherReportRow,
  SupplierOutstandingExtendedRow,
  SupplierPaymentReportRow,
} from '../../services/reports/supplierReportService';
import { ReportKpiCard } from './report-kpi-card';
import { CurrencyText } from '../ui/currency-text';
import { Badge } from '../ui/badge';
import { cn } from '../../utils/cn';
import { ChevronRight, ShoppingCart, Package, Truck } from 'lucide-react';

export interface SalesCustomersFamilyProps {
  subTab: 'sales' | 'receivables' | 'collections' | 'voids';
  onSubTabChange: (t: SalesCustomersFamilyProps['subTab']) => void;
  retailSummary: DailyRetailSummary;
  productSales: ProductSaleRow[];
  invoices: SalesInvoice[];
  receivables: CustomerOutstandingReportRow[];
  collections: CustomerCollectionReportRow[];
  voids: CustomerVoidReportRow[];
  canViewProfit?: boolean;
  onNavigateHash: (hash: string) => void;
}

export const SalesCustomersFamilyView: React.FC<SalesCustomersFamilyProps> = ({
  subTab,
  onSubTabChange,
  retailSummary,
  productSales,
  invoices,
  receivables,
  collections,
  voids,
  canViewProfit = true,
  onNavigateHash,
}) => {
  const totalReceivable = receivables.reduce((s, r) => s + r.receivableBalance, 0);

  return (
    <div className="space-y-3">
      <div className="flex gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/80 overflow-x-auto no-scrollbar">
        {[
          { id: 'sales', label: `Sales (${invoices.length})` },
          { id: 'receivables', label: `Receivables (${receivables.length})` },
          { id: 'collections', label: `Collections (${collections.length})` },
          { id: 'voids', label: `Voids (${voids.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onSubTabChange(t.id as SalesCustomersFamilyProps['subTab'])}
            className={cn(
              'px-2.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap cursor-pointer shrink-0 transition-colors',
              subTab === t.id ? 'bg-white text-slate-900 font-semibold shadow-2xs' : 'text-slate-600'
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <ReportKpiCard title="Net Retail Sales" amount={retailSummary.netSalesBeforeTax} variant="default" icon={<ShoppingCart className="h-4 w-4" />} />
        <ReportKpiCard title="Net Collections" amount={retailSummary.netCollections} variant="success" icon={<ShoppingCart className="h-4 w-4" />} />
        {canViewProfit && (
          <ReportKpiCard title="Retail Gross Profit" amount={retailSummary.grossRetailProfit} variant="blue" icon={<ShoppingCart className="h-4 w-4" />} />
        )}
        <ReportKpiCard title="Open Receivables" amount={totalReceivable} variant="rose" icon={<ShoppingCart className="h-4 w-4" />} />
      </div>

      {subTab === 'sales' && (
        <div className="space-y-2.5">
          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
            {invoices.length > 0 ? (
              invoices.map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() =>
                    onNavigateHash(`#/management/sales/invoices/${encodeURIComponent(inv.id)}?from=reports`)
                  }
                  className="w-full p-3 text-left flex items-center justify-between gap-2 text-xs hover:bg-slate-50 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-slate-900">{inv.invoiceNo}</span>
                      <Badge variant={inv.status === 'PAID' ? 'success' : 'warning'} className="text-[9.5px]">
                        {inv.status}
                      </Badge>
                    </div>
                    <p className="text-[10.5px] text-slate-500 mt-0.5 truncate">
                      {inv.customerName} · {inv.createdByName} · {inv.branchName}
                    </p>
                  </div>
                  <div className="text-right shrink-0 flex items-center gap-1.5">
                    <div>
                      <CurrencyText amount={inv.grandTotal} size="sm" className="font-semibold block" />
                      {inv.outstanding > 0 && (
                        <span className="text-[10px] text-rose-700">Due Rs {inv.outstanding.toLocaleString()}</span>
                      )}
                    </div>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                  </div>
                </button>
              ))
            ) : (
              <div className="p-6 text-center text-xs text-slate-400">No invoices match selected filters.</div>
            )}
          </div>

          {productSales.length > 0 && (
            <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs space-y-1.5">
              <span className="text-[11px] font-semibold text-slate-700 block">
                Product Sales Summary (Net of Returns)
              </span>
              {productSales.map((ps) => (
                <button
                  key={ps.productId}
                  type="button"
                  onClick={() =>
                    onNavigateHash(`#/management/inventory/product/${encodeURIComponent(ps.productId)}?from=reports`)
                  }
                  className="w-full text-left flex justify-between text-xs py-1.5 border-t border-slate-100 hover:bg-slate-50 cursor-pointer"
                >
                  <span className="text-slate-800 truncate pr-2">
                    {ps.productName} ({ps.quantitySold} qty)
                  </span>
                  <span className="font-mono tabular-nums font-semibold shrink-0">
                    Rs {ps.netSales.toLocaleString()}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'receivables' && (
        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
          {receivables.length > 0 ? (
            receivables.map((c) => (
              <button
                key={`${c.customerId}-${c.branchId}`}
                type="button"
                onClick={() =>
                  onNavigateHash(`#/management/sales/customers/${encodeURIComponent(c.customerId)}?from=reports`)
                }
                className="w-full p-3 text-left flex items-center justify-between gap-2 text-xs hover:bg-slate-50 cursor-pointer"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-slate-900 block truncate">{c.customerName}</span>
                  <span className="text-[10.5px] text-slate-500">
                    {c.mobile} · {c.openInvoicesCount} open invoice(s)
                  </span>
                </div>
                <div className="text-right shrink-0 flex items-center gap-1.5">
                  <div>
                    {c.receivableBalance > 0 && (
                      <CurrencyText amount={c.receivableBalance} size="sm" className="font-semibold text-rose-700 block" />
                    )}
                    {c.advanceBalance > 0 && (
                      <span className="text-[10px] text-emerald-700 font-semibold">
                        Advance Rs {c.advanceBalance.toLocaleString()}
                      </span>
                    )}
                  </div>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                </div>
              </button>
            ))
          ) : (
            <div className="p-6 text-center text-xs text-slate-400">No customer balances found.</div>
          )}
        </div>
      )}

      {subTab === 'collections' && (
        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
          {collections.length > 0 ? (
            collections.map((col) => (
              <div key={col.paymentId} className="p-3 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-semibold text-slate-900 block">
                    {col.invoiceNo} · {col.customerName}
                  </span>
                  <span className="text-[10.5px] text-slate-500">
                    {col.paymentAccountName} · {col.sourceType}
                  </span>
                  <span className="text-[10px] text-slate-400 block">
                    By {col.collectorName} · {new Date(col.collectedAt).toLocaleString()}
                  </span>
                </div>
                <CurrencyText amount={col.appliedAmount} size="sm" className="font-semibold text-emerald-700 shrink-0" />
              </div>
            ))
          ) : (
            <div className="p-6 text-center text-xs text-slate-400">No customer collections in range.</div>
          )}
        </div>
      )}

      {subTab === 'voids' && (
        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
          {voids.length > 0 ? (
            voids.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() =>
                  onNavigateHash(`#/management/sales/invoices/${encodeURIComponent(v.invoiceId)}?from=reports`)
                }
                className="w-full p-3 text-left text-xs hover:bg-slate-50 cursor-pointer space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-semibold text-slate-900 font-mono">{v.voidRef}</span>
                      <Badge variant="outline" className="text-[9.5px]">{v.voidReasonTypeLabel}</Badge>
                      <Badge variant={v.status === 'POSTED' ? 'error' : 'warning'} className="text-[9.5px]">
                        {v.status}
                      </Badge>
                    </div>
                    <p className="text-[11px] font-medium text-slate-800 mt-0.5 truncate">
                      {v.originalInvoiceNo} · {v.customerName}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <CurrencyText amount={v.voidValue} size="sm" className="font-semibold text-rose-700 block" />
                    <span className="text-[9.5px] text-slate-400">
                      Orig: Rs {v.originalSaleValue.toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="text-[10.5px] text-slate-600 space-y-0.5">
                  <p className="truncate">
                    <strong className="text-slate-700">Item / Qty:</strong> {v.productSummary} · Qty {v.quantity}
                    {v.imeisSummary ? ` · IMEI: ${v.imeisSummary}` : ''}
                  </p>
                  <p className="truncate">
                    <strong className="text-slate-700">Settlement:</strong> AR Reduced Rs {v.outstandingReduction.toLocaleString()} · Refund Rs {v.actualRefund.toLocaleString()} ({v.refundSource})
                  </p>
                  <p className="truncate">
                    <strong className="text-slate-700">Stock Result:</strong> {v.stockResult} · <strong className="text-slate-700">Narration:</strong> {v.narration}
                  </p>
                  <p className="text-[10px] text-slate-400 font-mono truncate">
                    Voided By: {v.voidedBy} ({v.voidedByRole || 'STAFF'}) · {v.branchName} · {new Date(v.timestamp).toLocaleString()}
                  </p>
                </div>
              </button>
            ))
          ) : (
            <div className="p-6 text-center text-xs text-slate-400">No sale voids in selected period.</div>
          )}
        </div>
      )}
    </div>
  );
};

export interface InventoryStockFamilyProps {
  subTab: 'stock' | 'movement' | 'fifo-imei' | 'damage-loss' | 'returns';
  onSubTabChange: (t: InventoryStockFamilyProps['subTab']) => void;
  valuation: {
    totalCostValuation: number;
    totalStockUnits: number;
    lowStockCount: number;
  };
  reconciliationRows: StockReconciliationRow[];
  movements: StockMovementReportRow[];
  fifoLayers: FifoValuationReportRow[];
  imeiRows: ImeiStockReportRow[];
  damageLossRows: DamageLossReportRow[];
  stockReturnsRows: Array<{
    id: string;
    refNo: string;
    type: 'CUSTOMER_RETURN' | 'PURCHASE_RETURN';
    party: string;
    quantity: number;
    costValue: number;
    actor: string;
    date: string;
  }>;
  onNavigateHash: (hash: string) => void;
}

export const InventoryStockFamilyView: React.FC<InventoryStockFamilyProps> = ({
  subTab,
  onSubTabChange,
  valuation,
  reconciliationRows,
  movements,
  fifoLayers,
  imeiRows,
  damageLossRows,
  stockReturnsRows,
  onNavigateHash,
}) => (
  <div className="space-y-3">
    <div className="flex gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/80 overflow-x-auto no-scrollbar">
      {[
        { id: 'stock', label: 'Stock' },
        { id: 'movement', label: `Movement (${movements.length})` },
        { id: 'fifo-imei', label: 'FIFO / IMEI' },
        { id: 'damage-loss', label: `Damage / Loss (${damageLossRows.length})` },
        { id: 'returns', label: `Returns (${stockReturnsRows.length})` },
      ].map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onSubTabChange(t.id as InventoryStockFamilyProps['subTab'])}
          className={cn(
            'px-2.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap cursor-pointer shrink-0 transition-colors',
            subTab === t.id ? 'bg-white text-slate-900 font-semibold shadow-2xs' : 'text-slate-600'
          )}
        >
          {t.label}
        </button>
      ))}
    </div>

    <div className="grid grid-cols-2 gap-2">
      <ReportKpiCard title="FIFO + IMEI Cost" amount={Number(valuation.totalCostValuation ?? 0)} variant="default" icon={<Package className="h-4 w-4" />} />
      <ReportKpiCard title="Stock Units" count={Number(valuation.totalStockUnits ?? (valuation as any).totalUnits ?? 0)} isCurrency={false} variant="blue" icon={<Package className="h-4 w-4" />} subtitle={`${valuation.lowStockCount ?? 0} low stock`} />
    </div>

    {subTab === 'stock' && (
      <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
        {reconciliationRows.map((r) => {
          const closingVal = Number(r.closingCostValue ?? (r as any).costValue ?? 0);
          const closingQty = Number(r.actualClosingQty ?? (r as any).availableQuantity ?? 0);
          const openQty = Number(r.openingQty ?? 0);
          const inQty = Number(r.inQty ?? 0);
          const outQty = Number(r.outQty ?? 0);
          return (
          <button
            key={`${r.productId}-${r.branchId || 'ALL'}`}
            type="button"
            onClick={() =>
              onNavigateHash(`#/management/inventory/product/${encodeURIComponent(r.productId)}?from=reports`)
            }
            className="w-full p-3 text-left flex items-center justify-between gap-2 text-xs hover:bg-slate-50 cursor-pointer"
          >
            <div className="min-w-0">
              <span className="font-semibold text-slate-900 block truncate">{r.productName}</span>
              <span className="text-[10.5px] text-slate-500 font-mono">
                {r.branchName || 'All Branches'} · Open {openQty} + In {inQty} - Out {outQty} = {closingQty}
              </span>
            </div>
            <div className="text-right shrink-0">
              <CurrencyText amount={closingVal} size="sm" className="font-semibold block" />
              <span className="text-[9.5px] text-slate-400">
                {r.isSerialized ? 'Exact IMEI' : 'FIFO Cost'}
              </span>
            </div>
          </button>
          );
        })}
      </div>
    )}

    {subTab === 'movement' && (
      <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
        {movements.length > 0 ? (
          movements.map((m) => (
            <div key={m.movementNo} className="p-3 flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <span className="font-semibold text-slate-900 block truncate">
                  {m.productName} · {m.movementType}
                </span>
                <span className="text-[10px] text-slate-400">
                  {m.movementNo} · {m.userName} · {m.branchName}
                </span>
              </div>
              <div className="text-right shrink-0 font-mono tabular-nums">
                <span className={m.quantityEffect >= 0 ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                  {m.quantityEffect > 0 ? `+${m.quantityEffect}` : m.quantityEffect}
                </span>
                <span className="text-[10px] text-slate-400 block">
                  Cost Rs {m.totalCostValuation.toLocaleString()}
                </span>
              </div>
            </div>
          ))
        ) : (
          <div className="p-6 text-center text-xs text-slate-400">No stock movements in selected range.</div>
        )}
      </div>
    )}

    {subTab === 'fifo-imei' && (
      <div className="space-y-2.5">
        <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs space-y-1.5">
          <span className="text-[11px] font-semibold text-slate-700 block">
            Active Non-Serialized FIFO Layers ({fifoLayers.length})
          </span>
          {fifoLayers.map((l) => (
            <div key={l.layerId} className="flex justify-between text-xs py-1 border-t border-slate-100">
              <span className="text-slate-800 truncate pr-2">
                {l.productName} ({l.quantityRemaining} @ Rs {l.unitAcquisitionCost.toLocaleString()})
              </span>
              <CurrencyText amount={l.remainingCostValue} size="sm" className="font-semibold shrink-0" />
            </div>
          ))}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs space-y-1.5">
          <span className="text-[11px] font-semibold text-slate-700 block">
            Serialized IMEI Registry ({imeiRows.length})
          </span>
          {imeiRows.map((d) => (
            <div key={d.deviceId} className="flex justify-between text-xs py-1 border-t border-slate-100">
              <div className="min-w-0 pr-2">
                <span className="font-medium text-slate-900 block truncate">{d.productName}</span>
                <span className="font-mono text-[10px] text-slate-500">
                  IMEI {d.imei1} · {d.stockStatus}
                </span>
              </div>
              <CurrencyText amount={d.exactCostPrice} size="sm" className="font-semibold shrink-0" />
            </div>
          ))}
        </div>
      </div>
    )}

    {subTab === 'damage-loss' && (
      <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
        {damageLossRows.length > 0 ? (
          damageLossRows.map((dl) => (
            <div key={dl.movementId} className="p-3 flex items-center justify-between text-xs">
              <div>
                <span className="font-semibold text-slate-900 block">{dl.productName}</span>
                <span className="text-[10.5px] text-slate-500">
                  {dl.movementType} · {dl.quantityLost} units · {dl.branchName}
                </span>
              </div>
              <CurrencyText amount={dl.lossCostValue} size="sm" className="font-semibold text-rose-700" />
            </div>
          ))
        ) : (
          <div className="p-6 text-center text-xs text-slate-400">No damage or loss write-offs in range.</div>
        )}
      </div>
    )}

    {subTab === 'returns' && (
      <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
        {stockReturnsRows.length > 0 ? (
          stockReturnsRows.map((sr) => (
            <div key={sr.id} className="p-3 flex items-center justify-between text-xs">
              <div>
                <span className="font-semibold text-slate-900 block">
                  {sr.refNo} · {sr.type === 'CUSTOMER_RETURN' ? 'Sale Void Restock' : 'Product Return (Supplier)'}
                </span>
                <span className="text-[10.5px] text-slate-500">
                  {sr.party} · {sr.quantity} units · {sr.actor}
                </span>
              </div>
              <CurrencyText amount={sr.costValue} size="sm" className="font-semibold" />
            </div>
          ))
        ) : (
          <div className="p-6 text-center text-xs text-slate-400">No inventory returns in range.</div>
        )}
      </div>
    )}
  </div>
);

export interface PurchasesSuppliersFamilyProps {
  subTab: 'purchases' | 'suppliers' | 'payments' | 'returns';
  onSubTabChange: (t: PurchasesSuppliersFamilyProps['subTab']) => void;
  summary: {
    totalPurchasesValue: number;
    totalSupplierPayments: number;
    returnsValue: number;
  };
  vouchers: PurchaseVoucherReportRow[];
  suppliers: SupplierOutstandingExtendedRow[];
  payments: SupplierPaymentReportRow[];
  returns: PurchaseReturnReportRow[];
  onNavigateHash: (hash: string) => void;
}

export const PurchasesSuppliersFamilyView: React.FC<PurchasesSuppliersFamilyProps> = ({
  subTab,
  onSubTabChange,
  summary,
  vouchers,
  suppliers,
  payments,
  returns,
  onNavigateHash,
}) => {
  const totalPayables = suppliers.reduce(
    (s, r: any) => s + Number(r.payableBalance ?? r.currentPayable ?? 0),
    0
  );

  return (
    <div className="space-y-3">
      <div className="flex gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/80 overflow-x-auto no-scrollbar">
        {[
          { id: 'purchases', label: `Purchases (${vouchers.length})` },
          { id: 'suppliers', label: `Suppliers (${suppliers.length})` },
          { id: 'payments', label: `Payments (${payments.length})` },
          { id: 'returns', label: `Product Returns (${returns.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onSubTabChange(t.id as PurchasesSuppliersFamilyProps['subTab'])}
            className={cn(
              'flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap cursor-pointer shrink-0 transition-colors',
              subTab === t.id ? 'bg-white text-slate-900 font-semibold shadow-2xs' : 'text-slate-600'
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <ReportKpiCard title="Total Purchases" amount={summary.totalPurchasesValue} variant="blue" icon={<Truck className="h-4 w-4" />} subtitle="Stock Asset (not expense)" />
        <ReportKpiCard title="Supplier Payables" amount={totalPayables} variant="rose" icon={<Truck className="h-4 w-4" />} subtitle="Branch-isolated closing" />
      </div>

      {subTab === 'purchases' && (
        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
          {vouchers.length > 0 ? (
            vouchers.map((v) => (
              <button
                key={v.purchaseId}
                type="button"
                onClick={() =>
                  onNavigateHash(`#/management/purchases/${encodeURIComponent(v.purchaseId)}?from=reports`)
                }
                className="w-full p-3 text-left flex items-center justify-between gap-2 text-xs hover:bg-slate-50 cursor-pointer"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-slate-900 block">
                    {v.purchaseNo} · {v.supplierName}
                  </span>
                  <span className="text-[10.5px] text-slate-500">
                    {(v as any).paymentMode || (v as any).status || 'POSTED'} · {v.branchName}{v.userName ? ` · ${v.userName}` : ''}
                  </span>
                </div>
                <div className="text-right shrink-0 flex items-center gap-1.5">
                  <div>
                    <CurrencyText amount={v.grandTotal} size="sm" className="font-semibold block" />
                    {v.outstandingAmount > 0 && (
                      <span className="text-[10px] text-rose-700">Credit Rs {v.outstandingAmount.toLocaleString()}</span>
                    )}
                  </div>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                </div>
              </button>
            ))
          ) : (
            <div className="p-6 text-center text-xs text-slate-400">No purchase vouchers in selected range.</div>
          )}
        </div>
      )}

      {subTab === 'suppliers' && (
        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
          {suppliers.map((s: any) => {
            const payableAmt = Number(s.payableBalance ?? s.currentPayable ?? 0);
            const advanceAmt = Number(s.advanceBalance ?? s.supplierAdvance ?? 0);
            return (
            <button
              key={s.supplierId}
              type="button"
              onClick={() =>
                onNavigateHash(`#/management/purchases/suppliers/${encodeURIComponent(s.supplierId)}?from=reports`)
              }
              className="w-full p-3 text-left flex items-center justify-between gap-2 text-xs hover:bg-slate-50 cursor-pointer"
            >
              <div className="min-w-0">
                <span className="font-semibold text-slate-900 block truncate">{s.supplierName}</span>
                <span className="text-[10.5px] text-slate-500">{s.phone}</span>
              </div>
              <div className="text-right shrink-0 flex items-center gap-1.5">
                <div>
                  {payableAmt > 0 && (
                    <CurrencyText amount={payableAmt} size="sm" className="font-semibold text-rose-700 block" />
                  )}
                  {advanceAmt > 0 && (
                    <span className="text-[10px] text-emerald-700 font-semibold">
                      Advance Rs {advanceAmt.toLocaleString()}
                    </span>
                  )}
                  {payableAmt === 0 && advanceAmt === 0 && (
                    <span className="text-slate-400">Rs 0</span>
                  )}
                </div>
                <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
              </div>
            </button>
            );
          })}
        </div>
      )}

      {subTab === 'payments' && (
        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
          {payments.length > 0 ? (
            payments.map((p) => (
              <div key={p.paymentId} className="p-3 flex items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-semibold text-slate-900 block">
                    {p.paymentNo} · {p.supplierName}
                  </span>
                  <span className="text-[10.5px] text-slate-500">
                    {p.paymentAccountName} · {p.userName} · {p.branchName}
                  </span>
                </div>
                <CurrencyText amount={p.amount} size="sm" className="font-semibold shrink-0" />
              </div>
            ))
          ) : (
            <div className="p-6 text-center text-xs text-slate-400">No supplier payments in range.</div>
          )}
        </div>
      )}

      {subTab === 'returns' && (
        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs overflow-hidden">
          {returns.length > 0 ? (
            returns.map((r: any) => {
              const hasBreakdown =
                r.payableReduction !== undefined || r.cashRefundReceived !== undefined;
              return (
              <div key={r.returnId} className="p-3 flex items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-semibold text-slate-900 block">
                    {r.returnNo} · {r.supplierName}
                  </span>
                  <span className="text-[10.5px] text-slate-500">
                    {hasBreakdown
                      ? `${r.resolutionMode || 'RETURN'} · Payable -Rs ${Number(r.payableReduction ?? 0).toLocaleString()} · Cash Refund Rs ${Number(r.cashRefundReceived ?? 0).toLocaleString()}`
                      : r.reason || 'Supplier Return'}
                  </span>
                  <span className="text-[10px] text-slate-400 block">{r.userName}</span>
                </div>
                <CurrencyText amount={r.totalReturnValue} size="sm" className="font-semibold shrink-0" />
              </div>
              );
            })
          ) : (
            <div className="p-6 text-center text-xs text-slate-400">No purchase returns in selected range.</div>
          )}
        </div>
      )}
    </div>
  );
};
