/**
 * Sales & Receivables Reporting Engine (V2 Batch 3)
 * Reads strictly from canonical salesMockService, salesReturnMockService,
 * salesReversalMockService, customerMockService, and customerLedgerMockService.
 *
 * Canonical Rules:
 * - Tax Collected is a separate liability, NEVER sales income.
 * - Net Retail Sales = Posted Invoice Net Sales - Returned Net Sales - Reversed Net Sales.
 * - Later Customer Receivable Collections increase Collections in collection date range
 *   and NEVER create new sales revenue.
 * - Product Sales report reconciles strictly to Sales Summary Net Sales & COGS.
 * - Phone/IMEI Sales report uses exact per-device acquisition cost snapshot (never averaged).
 * - Super Admin ALL calculates each branch independently, then aggregates.
 */

import { salesMockService } from '../sales/salesMockService';
import { salesReturnMockService } from '../sales/salesReturnMockService';
import { salesReversalMockService } from '../sales/salesReversalMockService';
import { customerMockService } from '../customer/customerMockService';
import { customerLedgerMockService } from '../customer/customerLedgerMockService';
import { inventoryDeviceMockService } from '../inventory/inventoryDeviceMockService';
import { branchMockService } from '../branch/branchMockService';
import {
  SalesInvoice,
  CustomerLedgerEntry,
} from '../../types/sales';
import {
  DailyRetailSummary,
  ProductSaleRow,
  PhoneSaleRow,
  DateRangeFilter,
  CustomerCollectionReportRow,
  CustomerOutstandingReportRow,
  CustomerVoidReportRow,
} from '../../types/reports';
import { reportDateRangeService } from './reportDateRangeService';

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function isUserMatch(recordUser?: string, targetUser?: string): boolean {
  if (!targetUser) return true;
  if (!recordUser) return false;
  const a = recordUser.toLowerCase();
  const b = targetUser.toLowerCase();
  if (a === b) return true;
  if (
    (a.includes('sales-001') || a.includes('sl-001')) &&
    (b.includes('sales-001') || b.includes('sl-001'))
  ) {
    return true;
  }
  return false;
}

export class SalesReportService {
  private getTargetBranchIds(branchId: string): string[] {
    if (branchId && branchId !== 'ALL') return [branchId];
    return branchMockService.getBranches().map((b) => b.id);
  }

  getFilteredInvoices(branchId: string, range: DateRangeFilter, userId?: string): SalesInvoice[] {
    const all = salesMockService.getAllInvoices(branchId);
    return all.filter((inv) => {
      const matchRange = reportDateRangeService.isWithinRange(inv.createdAt, range);
      const matchUser = isUserMatch(inv.createdBy, userId);
      return matchRange && matchUser;
    });
  }

  private computeBranchRetailSummary(
    branchId: string,
    range: DateRangeFilter,
    userId?: string
  ): DailyRetailSummary {
    const invoicesInRange = salesMockService.getAllInvoices(branchId).filter((inv) => {
      return (
        reportDateRangeService.isWithinRange(inv.createdAt, range) &&
        isUserMatch(inv.createdBy, userId)
      );
    });

    const returnsInRange = salesReturnMockService.getAllReturns(branchId).filter((ret) => {
      return (
        reportDateRangeService.isWithinRange(ret.createdAt, range) &&
        isUserMatch(ret.userId, userId)
      );
    });

    const postedReversalsInRange = salesReversalMockService
      .getRequests(branchId)
      .filter((rev) => {
        const isPosted = rev.status === 'POSTED' || rev.status === 'REVERSED';
        const ts = rev.postedAt || rev.requestedAt;
        return (
          isPosted &&
          reportDateRangeService.isWithinRange(ts, range) &&
          (!userId || isUserMatch(rev.requestedById || rev.postedById, userId))
        );
      });

    const grossSales = roundMoney(invoicesInRange.reduce((sum, inv) => sum + inv.subtotal, 0));
    const discounts = roundMoney(invoicesInRange.reduce((sum, inv) => sum + inv.discountTotal, 0));
    const rawNetSales = roundMoney(invoicesInRange.reduce((sum, inv) => sum + inv.salesRevenue, 0));
    const rawTaxCharged = 0;
    const rawCOGS = roundMoney(invoicesInRange.reduce((sum, inv) => sum + inv.totalCOGS, 0));

    const returnedNetSales = roundMoney(
      returnsInRange.reduce((sum, r) => sum + r.totalNetSalesReduction, 0)
    );
    const returnedTax = 0;
    const returnedCOGS = roundMoney(
      returnsInRange.reduce((sum, r) => sum + r.totalCOGSReversal, 0)
    );
    const totalReturnsGross = roundMoney(
      returnsInRange.reduce((sum, r) => sum + (r.totalReturnValue ?? r.totalRefundAmount), 0)
    );

    const reversedNetSales = roundMoney(
      postedReversalsInRange.reduce((sum, r) => sum + (r.reversibleNetSales || 0), 0)
    );
    const reversedTax = 0;
    const reversedCOGS = roundMoney(
      postedReversalsInRange.reduce((sum, r) => sum + (r.reversibleCOGS || 0), 0)
    );

    const netSalesBeforeTax = roundMoney(rawNetSales - returnedNetSales - reversedNetSales);
    const taxCollected = 0;
    const cogs = roundMoney(rawCOGS - returnedCOGS - reversedCOGS);
    const grossRetailProfit = roundMoney(netSalesBeforeTax - cogs);

    // Collections strictly by SalesPayment transaction collection timestamp (never invoice creation date!)
    const collectionRows = this.getCustomerCollectionRows(branchId, range, userId);
    const grossCollections = roundMoney(
      collectionRows.reduce((sum, p) => sum + p.appliedAmount, 0)
    );
    const returnRefundsPaid = roundMoney(
      returnsInRange.reduce((sum, r) => sum + (r.refundDue ?? r.totalRefundAmount ?? 0), 0)
    );
    const reversalRefundsPaid = roundMoney(
      postedReversalsInRange.reduce((sum, r) => sum + (r.refundDue || 0), 0)
    );
    const refundsPaidOut = roundMoney(returnRefundsPaid + reversalRefundsPaid);
    const netCollections = roundMoney(grossCollections - refundsPaidOut);

    const nonReversedInvoices = invoicesInRange.filter((i) => i.status !== 'REVERSED');
    const itemsSoldCount = nonReversedInvoices.reduce(
      (sum, inv) =>
        sum +
        inv.lines.reduce(
          (lSum, l) => lSum + Math.max(0, l.quantity - (l.returnedQuantity || 0)),
          0
        ),
      0
    );
    const averageInvoiceValue =
      nonReversedInvoices.length > 0
        ? roundMoney(netSalesBeforeTax / nonReversedInvoices.length)
        : 0;

    return {
      grossSales,
      discounts,
      returns: totalReturnsGross,
      returnedNetSales,
      reversedNetSales,
      netSalesBeforeTax,
      taxCharged: rawTaxCharged,
      returnedTax,
      reversedTax,
      taxCollected,
      grossCollections,
      refundsPaidOut,
      netCollections,
      grandCustomerCollection: netCollections,
      cogs,
      grossRetailProfit,
      invoicesCount: nonReversedInvoices.length,
      itemsSoldCount,
      averageInvoiceValue,
    };
  }

  getRetailSummary(branchId: string, range: DateRangeFilter, userId?: string): DailyRetailSummary {
    const branchIds = this.getTargetBranchIds(branchId);
    if (branchIds.length === 1) {
      return this.computeBranchRetailSummary(branchIds[0], range, userId);
    }

    // Company aggregation: sum already-computed per-branch summaries independently
    const agg: DailyRetailSummary = {
      grossSales: 0,
      discounts: 0,
      returns: 0,
      returnedNetSales: 0,
      reversedNetSales: 0,
      netSalesBeforeTax: 0,
      taxCharged: 0,
      returnedTax: 0,
      reversedTax: 0,
      taxCollected: 0,
      grossCollections: 0,
      refundsPaidOut: 0,
      netCollections: 0,
      grandCustomerCollection: 0,
      cogs: 0,
      grossRetailProfit: 0,
      invoicesCount: 0,
      itemsSoldCount: 0,
      averageInvoiceValue: 0,
    };

    for (const bId of branchIds) {
      const b = this.computeBranchRetailSummary(bId, range, userId);
      agg.grossSales = roundMoney(agg.grossSales + b.grossSales);
      agg.discounts = roundMoney(agg.discounts + b.discounts);
      agg.returns = roundMoney(agg.returns + b.returns);
      agg.returnedNetSales = roundMoney(agg.returnedNetSales + b.returnedNetSales);
      agg.reversedNetSales = roundMoney(agg.reversedNetSales + b.reversedNetSales);
      agg.netSalesBeforeTax = roundMoney(agg.netSalesBeforeTax + b.netSalesBeforeTax);
      agg.taxCharged = roundMoney(agg.taxCharged + b.taxCharged);
      agg.returnedTax = roundMoney(agg.returnedTax + b.returnedTax);
      agg.reversedTax = roundMoney(agg.reversedTax + b.reversedTax);
      agg.taxCollected = roundMoney(agg.taxCollected + b.taxCollected);
      agg.grossCollections = roundMoney(agg.grossCollections + b.grossCollections);
      agg.refundsPaidOut = roundMoney(agg.refundsPaidOut + b.refundsPaidOut);
      agg.netCollections = roundMoney(agg.netCollections + b.netCollections);
      agg.grandCustomerCollection = agg.netCollections;
      agg.cogs = roundMoney(agg.cogs + b.cogs);
      agg.grossRetailProfit = roundMoney(agg.grossRetailProfit + b.grossRetailProfit);
      agg.invoicesCount += b.invoicesCount;
      agg.itemsSoldCount += b.itemsSoldCount;
    }

    agg.averageInvoiceValue =
      agg.invoicesCount > 0 ? roundMoney(agg.netSalesBeforeTax / agg.invoicesCount) : 0;

    return agg;
  }

  /**
   * Per-SKU Product Sales reconciling strictly to Sales Summary Net Retail Sales and COGS.
   */
  getProductSalesRows(branchId: string, range: DateRangeFilter, userId?: string): ProductSaleRow[] {
    const branchIds = this.getTargetBranchIds(branchId);
    const productMap = new Map<string, ProductSaleRow>();

    const ensureRow = (
      productId: string,
      productName: string,
      sku: string,
      unitCost: number,
      unitPrice: number,
      isImei: boolean
    ) => {
      let existing = productMap.get(productId);
      if (!existing) {
        existing = {
          productId,
          productName,
          sku,
          categoryName: isImei ? 'Phones' : 'Accessories',
          quantitySold: 0,
          unitCost,
          unitPrice,
          netSales: 0,
          cogs: 0,
          grossProfit: 0,
          marginPct: 0,
          imeiCount: 0,
        };
        productMap.set(productId, existing);
      }
      return existing;
    };

    for (const bId of branchIds) {
      const invoices = salesMockService.getAllInvoices(bId).filter(
        (i) =>
          reportDateRangeService.isWithinRange(i.createdAt, range) &&
          isUserMatch(i.createdBy, userId)
      );

      invoices.forEach((inv) => {
        inv.lines.forEach((l) => {
          const isImei = Boolean(l.imeis && l.imeis.length > 0);
          const existing = ensureRow(
            l.productId,
            l.productName,
            l.sku,
            l.unitCostSnapshot,
            l.unitSalePrice,
            isImei
          );
          existing.quantitySold += l.quantity;
          existing.netSales = roundMoney(existing.netSales + l.lineNetBeforeTax);
          existing.cogs = roundMoney(existing.cogs + l.lineCOGS);
          if (l.imeis && l.imeis.length > 0) {
            existing.imeiCount += l.imeis.length;
          }
        });
      });

      const returnsInRange = salesReturnMockService.getAllReturns(bId).filter(
        (ret) =>
          reportDateRangeService.isWithinRange(ret.createdAt, range) &&
          isUserMatch(ret.userId, userId)
      );
      returnsInRange.forEach((ret) => {
        ret.items.forEach((it) => {
          const netRed =
            it.netSalesReduction !== undefined
              ? it.netSalesReduction
              : roundMoney((it.lineReturnValue ?? it.refundAmount) - it.taxReversal);
          const existing = ensureRow(
            it.productId,
            it.productName,
            it.productId,
            it.unitCostSnapshot,
            it.unitSalePrice,
            Boolean(it.imeis && it.imeis.length > 0)
          );
          existing.quantitySold -= it.quantity;
          existing.netSales = roundMoney(existing.netSales - netRed);
          existing.cogs = roundMoney(existing.cogs - it.cogsReversal);
          if (it.imeis && it.imeis.length > 0) {
            existing.imeiCount = Math.max(0, existing.imeiCount - it.imeis.length);
          }
        });
      });

      const postedReversals = salesReversalMockService
        .getRequests(bId)
        .filter((rev) => {
          const isPosted = rev.status === 'POSTED' || rev.status === 'REVERSED';
          const ts = rev.postedAt || rev.requestedAt;
          return (
            isPosted &&
            reportDateRangeService.isWithinRange(ts, range) &&
            (!userId || isUserMatch(rev.requestedById || rev.postedById, userId))
          );
        });

      postedReversals.forEach((rev) => {
        const inv = salesMockService.getInvoiceById(rev.invoiceId);
        if (!inv) return;
        const plan = salesReversalMockService.computeReversalPlan({
          ...inv,
          // Evaluate lines for their reversed quantity slice
          lines: inv.lines.map((l) => ({
            ...l,
            reversedQuantity: 0,
            reversedDeviceIds: [],
          })),
        });
        // Even simpler: compute proportional reversal allocation directly from inv's remaining unreturned qty at reversal time
        const origNetSum = inv.lines.reduce((s, l) => s + l.lineNetBeforeTax, 0);
        const revNetTotal = rev.reversibleNetSales || 0;
        const revCogsTotal = rev.reversibleCOGS || 0;

        if (plan.lines.length > 0 && inv.lines.some((l) => (l.reversedQuantity || 0) > 0)) {
          let remainingRevNet = revNetTotal;
          let remainingRevCogs = revCogsTotal;
          const reversedLines = inv.lines.filter((l) => (l.reversedQuantity || 0) > 0);
          reversedLines.forEach((l, idx) => {
            const isLast = idx === reversedLines.length - 1;
            const qtyRev = l.reversedQuantity || 0;
            const shareNet = isLast
              ? remainingRevNet
              : origNetSum > 0
                ? roundMoney(revNetTotal * (l.lineNetBeforeTax / origNetSum))
                : 0;
            const shareCogs = isLast
              ? remainingRevCogs
              : inv.totalCOGS > 0
                ? roundMoney(revCogsTotal * (l.lineCOGS / inv.totalCOGS))
                : 0;
            remainingRevNet = roundMoney(remainingRevNet - shareNet);
            remainingRevCogs = roundMoney(remainingRevCogs - shareCogs);

            const existing = ensureRow(
              l.productId,
              l.productName,
              l.sku,
              l.unitCostSnapshot,
              l.unitSalePrice,
              Boolean(l.imeis && l.imeis.length > 0)
            );
            existing.quantitySold -= qtyRev;
            existing.netSales = roundMoney(existing.netSales - shareNet);
            existing.cogs = roundMoney(existing.cogs - shareCogs);
            if (l.reversedDeviceIds && l.reversedDeviceIds.length > 0) {
              existing.imeiCount = Math.max(0, existing.imeiCount - l.reversedDeviceIds.length);
            }
          });
        }
      });
    }

    const rows = Array.from(productMap.values()).filter(
      (r) => r.quantitySold !== 0 || r.netSales !== 0 || r.cogs !== 0
    );
    rows.forEach((r) => {
      r.grossProfit = roundMoney(r.netSales - r.cogs);
      r.marginPct = r.netSales > 0 ? Math.round((r.grossProfit / r.netSales) * 100) : 0;
    });

    return rows.sort((a, b) => b.netSales - a.netSales);
  }

  /**
   * Serialized Phone / IMEI Sales Report using exact per-device acquisition cost snapshot.
   */
  getPhoneSalesRows(branchId: string, range: DateRangeFilter, userId?: string): PhoneSaleRow[] {
    const invoices = this.getFilteredInvoices(branchId, range, userId).filter(
      (i) => i.status !== 'REVERSED'
    );
    const phoneRows: PhoneSaleRow[] = [];

    invoices.forEach((inv) => {
      inv.lines.forEach((l) => {
        if (l.selectedDeviceIds && l.selectedDeviceIds.length > 0) {
          const perUnitNetSale =
            l.quantity > 0 ? roundMoney(l.lineNetBeforeTax / l.quantity) : l.unitSalePrice;

          l.selectedDeviceIds.forEach((devId, idx) => {
            if (l.returnedDeviceIds?.includes(devId) || l.reversedDeviceIds?.includes(devId)) {
              return;
            }
            const dev = inventoryDeviceMockService.getDeviceById(devId);
            const imei = l.imeis?.[idx] || dev?.imei1 || devId;
            const exactCost =
              l.deviceCostSnapshots?.[idx] !== undefined
                ? l.deviceCostSnapshots[idx]
                : dev
                  ? dev.purchaseCostSnapshot
                  : l.unitCostSnapshot;

            phoneRows.push({
              invoiceNo: inv.invoiceNo,
              date: inv.createdAt,
              productName: l.productName,
              imei,
              serial: dev?.serialNumber,
              condition: dev ? dev.condition : 'NEW',
              cost: roundMoney(exactCost),
              salePrice: perUnitNetSale,
              grossProfit: roundMoney(perUnitNetSale - exactCost),
              customerName: inv.customerName,
              branchName: inv.branchName,
            });
          });
        }
      });
    });

    return phoneRows.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }

  /**
   * Customer Collections strictly by SalesPayment transaction timestamp.
   */
  getCustomerCollectionRows(
    branchId: string,
    range: DateRangeFilter,
    userId?: string,
    methodFilter?: string
  ): CustomerCollectionReportRow[] {
    const allInvoices = salesMockService.getAllInvoices(branchId);
    const rows: CustomerCollectionReportRow[] = [];

    allInvoices.forEach((inv) => {
      inv.payments.forEach((pmt) => {
        const ts = pmt.collectedAt || pmt.timestamp;
        if (!reportDateRangeService.isWithinRange(ts, range)) return;
        if (userId && !isUserMatch(pmt.actorUserId || inv.createdBy, userId)) return;
        if (methodFilter && methodFilter !== 'ALL' && pmt.paymentMethod !== methodFilter) return;

        rows.push({
          paymentId: pmt.paymentId,
          receiptNo: pmt.receiptNo || pmt.paymentId,
          invoiceNo: pmt.invoiceNo || inv.invoiceNo,
          customerId: pmt.customerId || inv.customerId,
          customerName: pmt.customerName || inv.customerName,
          branchId: pmt.branchId || inv.branchId,
          paymentMethod: pmt.paymentMethod,
          paymentAccountName: pmt.paymentAccountName,
          appliedAmount: roundMoney(pmt.appliedAmount ?? pmt.amount ?? 0),
          sourceType: pmt.sourceType,
          collectedAt: ts,
          collectorName: pmt.actorUserName || inv.createdByName,
        });
      });
    });

    return rows.sort(
      (a, b) => new Date(b.collectedAt).getTime() - new Date(a.collectedAt).getTime()
    );
  }

  getCustomerOutstandingRows(branchId: string): CustomerOutstandingReportRow[] {
    const customers = customerMockService.getCustomers();
    const customerMap = new Map(customers.map((c) => [c.id, c]));
    const ledgerCustomerIds = Array.from(
      new Set(customerLedgerMockService.getAllEntries().map((e) => e.customerId))
    );
    const allCustomerIds = Array.from(new Set([...customers.map((c) => c.id), ...ledgerCustomerIds]));
    const branchIds = this.getTargetBranchIds(branchId);
    const rows: CustomerOutstandingReportRow[] = [];

    for (const cId of allCustomerIds) {
      const c = customerMap.get(cId);
      for (const bId of branchIds) {
        const bal = customerLedgerMockService.getCustomerBalance(cId, bId);
        const openInvoices = salesMockService
          .getAllInvoices(bId)
          .filter(
            (i) =>
              i.customerId === cId &&
              i.status !== 'REVERSED' &&
              salesMockService.getInvoiceOutstanding(i.id) > 0
          );

        if (bal !== 0 || openInvoices.length > 0) {
          rows.push({
            customerId: cId,
            customerName: c?.name || cId,
            mobile: c?.mobile || '',
            branchId: bId,
            closingBalance: bal,
            receivableBalance: bal > 0 ? roundMoney(bal) : 0,
            advanceBalance: bal < 0 ? roundMoney(Math.abs(bal)) : 0,
            openInvoicesCount: openInvoices.length,
          });
        }
      }
    }

    return rows.sort((a, b) => b.receivableBalance - a.receivableBalance);
  }

  getCustomerLedgerRows(
    customerId: string | undefined,
    branchId: string,
    range?: DateRangeFilter
  ): CustomerLedgerEntry[] {
    const all = customerId
      ? customerLedgerMockService.getEntriesForCustomer(customerId, branchId)
      : customerLedgerMockService
          .getAllEntries()
          .filter((e) => branchId === 'ALL' || e.branchId === branchId);

    const filtered = range
      ? all.filter((e) => reportDateRangeService.isWithinRange(e.timestamp, range))
      : all;

    return [...filtered].sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );
  }

  getCustomerVoidReportRows(
    branchId: string,
    range: DateRangeFilter,
    userId?: string,
    customerId?: string,
    statusFilter?: string
  ): CustomerVoidReportRow[] {
    const branches = new Map(branchMockService.getBranches().map((b) => [b.id, b.name]));
    const rows: CustomerVoidReportRow[] = [];

    const formatVoidTypeLabel = (
      t?: 'WRONG_ENTRY' | 'DUPLICATE_SALE' | 'CUSTOMER_PRODUCT_RETURN' | 'OTHER'
    ): string => {
      switch (t) {
        case 'WRONG_ENTRY':
          return 'Wrong Entry';
        case 'DUPLICATE_SALE':
          return 'Duplicate Sale';
        case 'OTHER':
          return 'Other Void';
        case 'CUSTOMER_PRODUCT_RETURN':
        default:
          return 'Customer Product Return';
      }
    };

    const matchesCust = (invCustomerId?: string) => {
      if (!customerId || customerId === 'ALL') return true;
      if (customerId === 'WALK_IN') return !invCustomerId;
      return invCustomerId === customerId;
    };

    // 1. Unified Customer Void Sales (posted via Void Sale / SalesReturnMockService)
    for (const ret of salesReturnMockService.getAllReturns(branchId)) {
      if (!reportDateRangeService.isWithinRange(ret.createdAt, range)) continue;
      if (!isUserMatch(ret.voidedByUserId || ret.userId, userId)) continue;
      if (!matchesCust(ret.customerId)) continue;
      if (statusFilter && statusFilter !== 'ALL' && statusFilter !== 'POSTED') continue;

      const inv = salesMockService.getInvoiceById(ret.invoiceId);
      const qty = ret.items.reduce((s, it) => s + it.quantity, 0);
      const imeis = ret.items.flatMap((it) => it.imeis || []);
      const prodSummary = ret.items
        .map((it) => `${it.productName} (${it.quantity})`)
        .join(', ');

      const hasSellable = ret.items.some((i) => i.returnStockCondition === 'RETURN_TO_STOCK');
      const hasDamaged = ret.items.some((i) => i.returnStockCondition === 'DAMAGED_RETURN');
      const vType =
        ret.voidReasonType ||
        (ret.reason.toLowerCase().includes('duplicate')
          ? 'DUPLICATE_SALE'
          : ret.reason.toLowerCase().includes('wrong')
            ? 'WRONG_ENTRY'
            : 'CUSTOMER_PRODUCT_RETURN');

      const stockResult =
        hasSellable && hasDamaged
          ? 'Mixed (Restock + Damaged)'
          : hasDamaged
            ? 'Damaged (Write-Off)'
            : vType === 'WRONG_ENTRY' || vType === 'DUPLICATE_SALE'
              ? 'Wrong Entry Stock Restored'
              : 'Restocked (Sellable)';

      rows.push({
        id: ret.id,
        voidRef: ret.voidRef || ret.returnNo,
        invoiceId: ret.invoiceId,
        originalInvoiceNo: ret.invoiceNo,
        customerName: ret.customerName,
        productSummary: prodSummary,
        imeisSummary: imeis.length > 0 ? imeis.join(', ') : undefined,
        quantity: qty,
        originalSaleValue: roundMoney(inv?.grandTotal ?? ret.totalReturnValue),
        voidValue: roundMoney(ret.totalReturnValue),
        outstandingReduction: roundMoney(ret.outstandingReduction),
        actualRefund: roundMoney(ret.refundDue ?? ret.totalRefundAmount ?? 0),
        refundSource:
          (ret.refundDue ?? 0) > 0
            ? ret.refundAccountName || ret.refundMethod
            : 'Outstanding Reduction Only',
        stockResult,
        voidReasonType: vType,
        voidReasonTypeLabel: formatVoidTypeLabel(vType),
        narration: ret.narration || ret.reason,
        voidedBy: ret.voidedByName || ret.userName,
        voidedByRole: ret.voidedByRole || 'STAFF',
        branchId: ret.branchId,
        branchName: branches.get(ret.branchId) || inv?.branchName || ret.branchId,
        timestamp: ret.createdAt,
        status: 'POSTED',
      });
    }

    // 2. Supervised Sales Reversals (historical or pending/rejected without overlapping Return rows)
    for (const rev of salesReversalMockService.getRequests(branchId)) {
      const ts = rev.postedAt || rev.requestedAt;
      if (!reportDateRangeService.isWithinRange(ts, range)) continue;
      if (userId && !isUserMatch(rev.postedById || rev.requestedById, userId)) continue;

      const inv = salesMockService.getInvoiceById(rev.invoiceId);
      if (!matchesCust(inv?.customerId)) continue;

      const rowStatus: CustomerVoidReportRow['status'] =
        rev.status === 'POSTED' || rev.status === 'REVERSED'
          ? 'POSTED'
          : rev.status === 'REJECTED'
            ? 'REJECTED'
            : 'PENDING';
      if (statusFilter && statusFilter !== 'ALL' && statusFilter !== rowStatus) continue;

      const revQty = inv
        ? inv.lines.reduce((s, l) => s + (l.reversedQuantity || 0), 0) ||
          inv.lines.reduce((s, l) => s + Math.max(0, l.quantity - (l.returnedQuantity || 0)), 0)
        : 0;
      const revImeis = inv
        ? inv.lines.flatMap((l) =>
            l.reversedDeviceIds && l.reversedDeviceIds.length > 0
              ? l.reversedDeviceIds.map((dId) => {
                  const idx = l.selectedDeviceIds?.indexOf(dId) ?? -1;
                  return idx >= 0 && l.imeis?.[idx]
                    ? l.imeis[idx]
                    : inventoryDeviceMockService.getDeviceById(dId)?.imei1 || dId;
                })
              : l.imeis || []
          )
        : [];
      const revProds = inv
        ? inv.lines.map((l) => `${l.productName} (${l.reversedQuantity || l.quantity})`).join(', ')
        : rev.invoiceNo;

      const vType =
        rev.voidReasonType ||
        (rev.reason.toLowerCase().includes('duplicate')
          ? 'DUPLICATE_SALE'
          : 'WRONG_ENTRY');

      rows.push({
        id: rev.id,
        voidRef: rev.id,
        invoiceId: rev.invoiceId,
        originalInvoiceNo: rev.invoiceNo,
        customerName: inv?.customerName || 'Walk-in Customer',
        productSummary: revProds,
        imeisSummary: revImeis.length > 0 ? revImeis.join(', ') : undefined,
        quantity: revQty,
        originalSaleValue: roundMoney(inv?.grandTotal ?? rev.remainingReversibleValue ?? 0),
        voidValue: roundMoney(rev.remainingReversibleValue ?? inv?.grandTotal ?? 0),
        outstandingReduction: roundMoney(rev.outstandingReduction || 0),
        actualRefund: roundMoney(rev.refundDue || 0),
        refundSource:
          (rev.refundDue || 0) > 0
            ? rev.refundAccountName || 'Cash Drawer / Account'
            : 'Outstanding Reduction Only',
        stockResult: rowStatus === 'POSTED' ? 'Wrong Entry Stock Restored' : 'Pending Review',
        voidReasonType: vType,
        voidReasonTypeLabel: formatVoidTypeLabel(vType),
        narration: rev.reason,
        voidedBy: rev.postedBy || rev.approvedBy || rev.requestedBy,
        voidedByRole: rev.postedByRole || rev.requestedByRole || 'ADMIN',
        branchId: rev.branchId,
        branchName: branches.get(rev.branchId) || inv?.branchName || rev.branchId,
        timestamp: ts,
        status: rowStatus,
      });
    }

    return rows.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }
}

export const salesReportService = new SalesReportService();
