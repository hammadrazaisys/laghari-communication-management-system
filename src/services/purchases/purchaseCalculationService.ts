/**
 * Centralized Purchase Calculations Engine
 * Laghari Communication Management System
 */

import { PurchaseItem } from '../../types/purchases';

export interface CalculatedPurchaseTotals {
  subtotal: number;
  discount: number;
  tax: number;
  otherCosts: number;
  grandTotal: number;
  paidAmount: number;
  outstandingAmount: number;
}

export class PurchaseCalculationService {
  calculateLineTotal(
    quantity: number,
    unitCost: number,
    discount = 0,
    tax = 0,
    otherCost = 0
  ): { gross: number; net: number } {
    const qty = Math.max(0, Number(quantity) || 0);
    const cost = Math.max(0, Number(unitCost) || 0);
    const disc = Math.max(0, Number(discount) || 0);
    const tx = Math.max(0, Number(tax) || 0);
    const oth = Math.max(0, Number(otherCost) || 0);

    const gross = qty * cost;
    const net = Math.max(0, gross - disc + tx + oth);
    return { gross, net };
  }

  calculatePurchaseTotals(
    items: PurchaseItem[],
    globalDiscount = 0,
    globalTax = 0,
    otherCosts = 0,
    paidAmount = 0
  ): CalculatedPurchaseTotals {
    let subtotal = 0;
    let itemDiscounts = 0;
    let itemTaxes = 0;
    let itemOther = 0;

    items.forEach((item) => {
      const { gross, net } = this.calculateLineTotal(
        item.quantity,
        item.unitCost,
        item.lineDiscount || 0,
        item.tax || 0,
        item.otherCost || 0
      );
      subtotal += gross;
      itemDiscounts += item.lineDiscount || 0;
      itemTaxes += item.tax || 0;
      itemOther += item.otherCost || 0;
    });

    const totalDiscount = itemDiscounts + (Number(globalDiscount) || 0);
    const totalTax = itemTaxes + (Number(globalTax) || 0);
    const totalOtherCosts = itemOther + (Number(otherCosts) || 0);

    const grandTotal = Math.max(0, subtotal - totalDiscount + totalTax + totalOtherCosts);
    const paid = Math.min(grandTotal, Math.max(0, Number(paidAmount) || 0));
    const outstandingAmount = Math.max(0, grandTotal - paid);

    return {
      subtotal,
      discount: totalDiscount,
      tax: totalTax,
      otherCosts: totalOtherCosts,
      grandTotal,
      paidAmount: paid,
      outstandingAmount,
    };
  }
}

export const purchaseCalculationService = new PurchaseCalculationService();
