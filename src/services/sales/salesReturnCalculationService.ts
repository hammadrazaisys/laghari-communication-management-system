/**
 * Centralized Sales Return & Refund Calculations (Accounting V2 Batch 2C)
 * Laghari Communication Management System
 *
 * Rules:
 * - Calculations use exact historical line snapshots from original invoice (never current catalog prices/tax).
 * - Line matching prefers exact invoiceLineId (supporting multiple lines of the same SKU).
 * - Returnable Qty = Sold Qty - Previously Returned Qty - Previously Reversed Qty.
 * - Customer Outstanding-First Rule:
 *   O = Current Invoice Outstanding
 *   RV = Return Value including tax
 *   Outstanding Reduction = min(O, RV)
 *   Refund Due = RV - Outstanding Reduction
 *   New Outstanding = O - Outstanding Reduction
 */

import { SalesInvoice, SalesInvoiceLine } from '../../types/sales';
import { fifoLayerService } from '../inventory/fifoLayerService';
import { inventoryDeviceMockService } from '../inventory/inventoryDeviceMockService';

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export interface ReturnLineSelectionInput {
  invoiceLineId?: string;
  productId: string;
  returnQuantity: number;
  deviceIds?: string[];
}

export interface CalculatedReturnItem {
  invoiceLineId: string;
  productId: string;
  returnQuantity: number;
  maxEligibleQuantity: number;
  lineReturnValue: number;
  refundAmount: number;
  taxReversal: number;
  cogsReversal: number;
  netSalesReduction: number;
}

export interface CalculatedReturnSummary {
  totalReturnValue: number;
  outstandingBefore: number;
  outstandingReduction: number;
  refundDue: number;
  outstandingAfter: number;
  totalRefundAmount: number;
  totalTaxReversal: number;
  totalCOGSReversal: number;
  totalNetSalesReduction: number;
  itemCalculations: CalculatedReturnItem[];
}

export function resolveInvoiceLine(
  invoice: SalesInvoice,
  sel: { invoiceLineId?: string; productId: string }
): SalesInvoiceLine | undefined {
  if (sel.invoiceLineId) {
    return invoice.lines.find((l) => l.id === sel.invoiceLineId);
  }
  const matches = invoice.lines.filter((l) => l.productId === sel.productId);
  if (matches.length === 1) {
    return matches[0];
  }
  // When multiple lines exist for the same SKU without invoiceLineId, pick first with remaining eligible qty
  return (
    matches.find(
      (l) => l.quantity - (l.returnedQuantity || 0) - (l.reversedQuantity || 0) > 0
    ) || matches[0]
  );
}

export class SalesReturnCalculationService {
  calculateReturnLine(
    line: SalesInvoiceLine,
    returnQuantity: number,
    deviceIds?: string[]
  ): CalculatedReturnItem {
    const soldQty = line.quantity;
    const priorReturned = line.returnedQuantity || 0;
    const priorReversed = line.reversedQuantity || 0;
    const maxEligible = Math.max(0, soldQty - priorReturned - priorReversed);

    const actualReturnQty = Math.min(maxEligible, Math.max(0, returnQuantity));
    if (actualReturnQty === 0) {
      return {
        invoiceLineId: line.id,
        productId: line.productId,
        returnQuantity: 0,
        maxEligibleQuantity: maxEligible,
        lineReturnValue: 0,
        refundAmount: 0,
        taxReversal: 0,
        cogsReversal: 0,
        netSalesReduction: 0,
      };
    }

    let lineReturnValue = 0;
    let taxReversal = 0;
    let netSalesReduction = 0;

    if (actualReturnQty === soldQty) {
      lineReturnValue = roundMoney(line.lineTotal);
      taxReversal = roundMoney(line.lineTax);
      netSalesReduction = roundMoney(line.lineNetBeforeTax);
    } else {
      const ratio = actualReturnQty / soldQty;
      lineReturnValue = roundMoney(line.lineTotal * ratio);
      taxReversal = roundMoney(line.lineTax * ratio);
      netSalesReduction = roundMoney(lineReturnValue - taxReversal);
    }

    // Exact COGS reversal from device cost snapshots or consumed FIFO layers
    let cogsReversal = 0;
    if (line.selectedDeviceIds && line.selectedDeviceIds.length > 0 && deviceIds && deviceIds.length > 0) {
      for (const devId of deviceIds) {
        const idx = line.selectedDeviceIds.indexOf(devId);
        if (idx !== -1 && line.deviceCostSnapshots && line.deviceCostSnapshots[idx] !== undefined) {
          cogsReversal = roundMoney(cogsReversal + line.deviceCostSnapshots[idx]);
        } else {
          const dev = inventoryDeviceMockService.getDeviceById(devId);
          cogsReversal = roundMoney(
            cogsReversal + (dev ? dev.purchaseCostSnapshot : line.unitCostSnapshot)
          );
        }
      }
    } else if (line.consumedLayers && line.consumedLayers.length > 0) {
      const alloc = fifoLayerService.allocateReturnLayers(
        line.consumedLayers,
        actualReturnQty,
        priorReturned
      );
      cogsReversal = roundMoney(alloc.reduce((sum, l) => sum + l.totalCost, 0));
    } else if (actualReturnQty === soldQty) {
      cogsReversal = roundMoney(line.lineCOGS);
    } else {
      cogsReversal = roundMoney(line.lineCOGS * (actualReturnQty / soldQty));
    }

    return {
      invoiceLineId: line.id,
      productId: line.productId,
      returnQuantity: actualReturnQty,
      maxEligibleQuantity: maxEligible,
      lineReturnValue,
      refundAmount: lineReturnValue,
      taxReversal,
      cogsReversal,
      netSalesReduction,
    };
  }

  calculateReturnTotals(
    invoice: SalesInvoice,
    selectedItems: ReturnLineSelectionInput[]
  ): CalculatedReturnSummary {
    let totalReturnValue = 0;
    let totalTaxReversal = 0;
    let totalCOGSReversal = 0;
    let totalNetSalesReduction = 0;
    const itemCalculations: CalculatedReturnItem[] = [];

    selectedItems.forEach((sel) => {
      const line = resolveInvoiceLine(invoice, sel);
      if (!line) return;

      const calc = this.calculateReturnLine(line, sel.returnQuantity, sel.deviceIds);
      totalReturnValue = roundMoney(totalReturnValue + calc.lineReturnValue);
      totalTaxReversal = roundMoney(totalTaxReversal + calc.taxReversal);
      totalCOGSReversal = roundMoney(totalCOGSReversal + calc.cogsReversal);
      totalNetSalesReduction = roundMoney(totalNetSalesReduction + calc.netSalesReduction);
      itemCalculations.push(calc);
    });

    // Compute canonical outstanding before return:
    // O = max(0, grandTotal - effectivePayments - returnCreditsApplied)
    const effectivePaid = roundMoney(
      invoice.payments.reduce((sum, p) => sum + (Number(p.appliedAmount ?? p.amount) || 0), 0)
    );
    const creditsApplied = roundMoney(
      invoice.returnCreditsApplied !== undefined
        ? invoice.returnCreditsApplied
        : Math.max(0, (invoice.totalReturnCredit || 0) - (invoice.totalRefunded || 0))
    );
    const outstandingBefore =
      invoice.status === 'REVERSED'
        ? 0
        : roundMoney(Math.max(0, invoice.grandTotal - effectivePaid - creditsApplied));

    const outstandingReduction = roundMoney(Math.min(outstandingBefore, totalReturnValue));
    const refundDue = roundMoney(totalReturnValue - outstandingReduction);
    const outstandingAfter = roundMoney(outstandingBefore - outstandingReduction);

    return {
      totalReturnValue,
      outstandingBefore,
      outstandingReduction,
      refundDue,
      outstandingAfter,
      totalRefundAmount: refundDue,
      totalTaxReversal,
      totalCOGSReversal,
      totalNetSalesReduction,
      itemCalculations,
    };
  }
}

export const salesReturnCalculationService = new SalesReturnCalculationService();
