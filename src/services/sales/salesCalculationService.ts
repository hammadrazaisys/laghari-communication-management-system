/**
 * Centralized Sales & POS Calculations Engine (Accounting & Reporting V2)
 * Laghari Communication Management System
 *
 * Canonical Rules (Decision A LOCKED):
 * 1. Line Gross = Quantity × Unit Sale Price
 * 2. Line Discount = Fixed or Percentage on Line Gross
 * 3. Line Eligible Base = Line Gross - Line Discount
 * 4. Invoice-Level Discount is allocated proportionally to eligible lines
 *    BEFORE final tax calculation (Decision A).
 * 5. Taxable Base = Line Eligible Base - Allocated Invoice Discount
 * 6. Tax Modes on Taxable Base:
 *    - EXCLUSIVE: Tax = Taxable Base × rate%; Line Total = Taxable Base + Tax.
 *    - INCLUSIVE: Taxable Base includes tax; extracted Net = Taxable Base - Tax.
 *    - NO_TAX: 0 tax.
 * 7. Sales Revenue = Net Sales before tax. TAX IS A LIABILITY, NOT SALES INCOME!
 * 8. COGS = Sum of product cost snapshots (or exact device cost snapshots).
 * 9. Gross Retail Profit = Sales Revenue - COGS.
 * 10. Cash change does NOT alter invoice totals or applied amount.
 */

import {
  CartItem,
  DiscountType,
  TaxMode,
} from '../../types/sales';

export function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export interface CalculatedLine {
  lineGross: number;
  discountAmount: number;
  invoiceDiscountAllocated: number;
  lineNetBeforeTax: number;
  taxAmount: number;
  lineTotal: number;
  lineCOGS: number;
}

export interface CalculatedInvoiceTotals {
  subtotal: number; // Gross items sum
  linesDiscountTotal: number;
  invoiceDiscountAmount: number;
  discountTotal: number;
  taxTotal: number;
  grandTotal: number;
  salesRevenue: number; // Excludes tax liability!
  taxLiability: number;
  totalCOGS: number;
  grossRetailProfit: number;
  amountPaid: number;
  outstanding: number;
  overpayment: number;
  changeDue: number;
  calculatedLines: CalculatedLine[];
}

export interface PaymentCalculationInput {
  amount?: number;
  appliedAmount?: number;
  tenderedAmount?: number;
  method?: string;
  paymentMethod?: string;
}

export class SalesCalculationService {
  calculateLine(
    quantity: number,
    unitSalePrice: number,
    unitCostSnapshot: number,
    discountType: DiscountType = 'FIXED',
    discountValue = 0,
    taxMode: TaxMode = 'NO_TAX',
    taxRate = 0,
    deviceCostSnapshots?: number[],
    invoiceDiscountAllocated = 0
  ): CalculatedLine {
    const qty = Math.max(1, Number(quantity) || 1);
    const price = Math.max(0, Number(unitSalePrice) || 0);
    const cost = Math.max(0, Number(unitCostSnapshot) || 0);

    const lineGross = roundMoney(qty * price);
    const lineCOGS = roundMoney(
      deviceCostSnapshots && deviceCostSnapshots.length > 0
        ? deviceCostSnapshots.reduce((sum, c) => sum + (Number(c) || 0), 0)
        : qty * cost
    );

    // 1. Line-level discount
    let discountAmount = 0;
    if (discountType === 'PERCENTAGE') {
      const pct = Math.min(100, Math.max(0, Number(discountValue) || 0));
      discountAmount = roundMoney((lineGross * pct) / 100);
    } else {
      discountAmount = Math.min(lineGross, Math.max(0, roundMoney(discountValue)));
    }

    const netBeforeInvoiceDiscount = roundMoney(Math.max(0, lineGross - discountAmount));
    const allocatedInvDisc = Math.min(
      netBeforeInvoiceDiscount,
      Math.max(0, roundMoney(invoiceDiscountAllocated))
    );

    // 2. Taxable Base after proportional invoice discount allocation
    const taxableBase = roundMoney(Math.max(0, netBeforeInvoiceDiscount - allocatedInvDisc));

    // 3. Final Policy: Tax Management is OUT OF SCOPE (zero active sales tax)
    void taxMode;
    void taxRate;
    const taxAmount = 0;
    const lineTotal = taxableBase;
    const netSalesRevenue = taxableBase;

    return {
      lineGross,
      discountAmount,
      invoiceDiscountAllocated: allocatedInvDisc,
      lineNetBeforeTax: netSalesRevenue,
      taxAmount,
      lineTotal,
      lineCOGS,
    };
  }

  calculateCartTotals(
    items: CartItem[],
    invoiceDiscountType: DiscountType = 'FIXED',
    invoiceDiscountValue = 0,
    payments: PaymentCalculationInput[] = []
  ): CalculatedInvoiceTotals {
    // Pass 1: Line gross, line discount, eligible base before invoice-level discount
    const pass1 = items.map((item) => {
      const qty = Math.max(1, Number(item.quantity) || 1);
      const price = Math.max(0, Number(item.unitSalePrice) || 0);
      const lineGross = roundMoney(qty * price);

      let lineDiscountAmount = 0;
      if (item.discountType === 'PERCENTAGE') {
        const pct = Math.min(100, Math.max(0, Number(item.discountValue) || 0));
        lineDiscountAmount = roundMoney((lineGross * pct) / 100);
      } else {
        lineDiscountAmount = Math.min(lineGross, Math.max(0, roundMoney(item.discountValue)));
      }

      const eligibleBase = roundMoney(Math.max(0, lineGross - lineDiscountAmount));
      return { item, eligibleBase };
    });

    const eligibleTotal = roundMoney(
      pass1.reduce((sum, entry) => sum + entry.eligibleBase, 0)
    );

    // Invoice-level discount computed on eligible lines sum (before tax per Decision A)
    let invoiceDiscountAmount = 0;
    if (invoiceDiscountType === 'PERCENTAGE') {
      const pct = Math.min(100, Math.max(0, Number(invoiceDiscountValue) || 0));
      invoiceDiscountAmount = roundMoney((eligibleTotal * pct) / 100);
    } else {
      invoiceDiscountAmount = Math.min(
        eligibleTotal,
        Math.max(0, roundMoney(invoiceDiscountValue))
      );
    }

    // Proportional allocation to eligible lines (> 0) with last-eligible residual absorption
    const allocations = new Array<number>(items.length).fill(0);
    if (invoiceDiscountAmount > 0 && eligibleTotal > 0) {
      const eligibleIndices = pass1
        .map((entry, idx) => (entry.eligibleBase > 0 ? idx : -1))
        .filter((idx) => idx >= 0);

      let allocatedSoFar = 0;
      eligibleIndices.forEach((lineIdx, pos) => {
        const base = pass1[lineIdx].eligibleBase;
        if (pos === eligibleIndices.length - 1) {
          allocations[lineIdx] = roundMoney(
            Math.min(base, Math.max(0, invoiceDiscountAmount - allocatedSoFar))
          );
        } else {
          const share = roundMoney((invoiceDiscountAmount * base) / eligibleTotal);
          const capped = roundMoney(Math.min(base, share, invoiceDiscountAmount - allocatedSoFar));
          allocations[lineIdx] = capped;
          allocatedSoFar = roundMoney(allocatedSoFar + capped);
        }
      });
    }

    // Pass 2: Tax and net revenue per line using post-discount taxable base
    let subtotal = 0;
    let linesDiscountTotal = 0;
    let taxTotal = 0;
    let grandTotal = 0;
    let totalCOGS = 0;
    let salesRevenue = 0;

    const calculatedLines: CalculatedLine[] = items.map((item, idx) => {
      const calc = this.calculateLine(
        item.quantity,
        item.unitSalePrice,
        item.costBasisSnapshot,
        item.discountType,
        item.discountValue,
        item.taxMode,
        item.taxRate,
        item.deviceCostSnapshots,
        allocations[idx]
      );

      subtotal = roundMoney(subtotal + calc.lineGross);
      linesDiscountTotal = roundMoney(linesDiscountTotal + calc.discountAmount);
      taxTotal = roundMoney(taxTotal + calc.taxAmount);
      grandTotal = roundMoney(grandTotal + calc.lineTotal);
      totalCOGS = roundMoney(totalCOGS + calc.lineCOGS);
      salesRevenue = roundMoney(salesRevenue + calc.lineNetBeforeTax);

      return calc;
    });

    const discountTotal = roundMoney(linesDiscountTotal + invoiceDiscountAmount);
    const grossRetailProfit = roundMoney(salesRevenue - totalCOGS);

    // Payments (normalize both canonical appliedAmount/paymentMethod and legacy amount/method)
    const amountPaid = roundMoney(
      payments.reduce((sum, p) => {
        const applied = Math.max(0, Number(p.appliedAmount ?? p.amount) || 0);
        return sum + applied;
      }, 0)
    );

    const outstanding = roundMoney(Math.max(0, grandTotal - amountPaid));
    const overpayment = roundMoney(Math.max(0, amountPaid - grandTotal));

    // Cash Change computation
    let changeDue = 0;
    payments.forEach((p) => {
      const method = String(p.paymentMethod ?? p.method ?? '').toUpperCase();
      const applied = Math.max(0, Number(p.appliedAmount ?? p.amount) || 0);
      const tendered = Number(p.tenderedAmount);
      if (method === 'CASH' && Number.isFinite(tendered) && tendered > applied) {
        changeDue = roundMoney(changeDue + (tendered - applied));
      }
    });

    return {
      subtotal,
      linesDiscountTotal,
      invoiceDiscountAmount,
      discountTotal,
      taxTotal,
      grandTotal,
      salesRevenue,
      taxLiability: taxTotal,
      totalCOGS,
      grossRetailProfit,
      amountPaid,
      outstanding,
      overpayment,
      changeDue,
      calculatedLines,
    };
  }
}

export const salesCalculationService = new SalesCalculationService();
