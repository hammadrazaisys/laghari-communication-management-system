/**
 * Supplier & Purchases Reporting Engine (V2 Batch 3)
 * Reads strictly from canonical supplierMockService, supplierLedgerMockService,
 * supplierPaymentMockService, purchaseMockService, and purchaseReturnMockService.
 *
 * Accounting Invariants:
 * 1. Purchases increase Inventory/Purchases, NOT COGS or Expenses.
 * 2. Supplier payments settle payables or create supplier advances; NOT Expenses.
 * 3. Supplier payable vs supplier advance tracked distinctly across branches without improper netting.
 */

import { supplierMockService } from '../purchases/supplierMockService';
import { supplierLedgerMockService } from '../purchases/supplierLedgerMockService';
import { supplierPaymentMockService } from '../purchases/supplierPaymentMockService';
import { purchaseMockService } from '../purchases/purchaseMockService';
import { purchaseReturnMockService } from '../purchases/purchaseReturnMockService';
import { branchMockService } from '../branch/branchMockService';
import {
  DateRangeFilter,
  SupplierOutstandingRow,
} from '../../types/reports';
import { SupplierLedgerEntry } from '../../types/purchases';
import { reportDateRangeService } from './reportDateRangeService';
import { roundMoney } from '../../utils/financial';

export interface PurchaseVoucherReportRow {
  purchaseId: string;
  purchaseNo: string;
  supplierId: string;
  supplierName: string;
  branchId: string;
  branchName: string;
  purchaseDate: string;
  paymentMode: string;
  grandTotal: number;
  paidAmount: number;
  outstandingAmount: number;
  status: string;
  userName?: string;
}

export interface SupplierPaymentReportRow {
  paymentId: string;
  paymentNo: string;
  supplierId: string;
  supplierName: string;
  branchId: string;
  branchName: string;
  paymentDate: string;
  amount: number;
  paymentAccountId: string;
  paymentAccountName: string;
  reference: string;
  userId: string;
  userName: string;
}

export interface PurchaseReturnReportRow {
  returnId: string;
  returnNo: string;
  purchaseId: string;
  purchaseNo: string;
  supplierId: string;
  supplierName: string;
  branchId: string;
  branchName: string;
  resolutionMode: string;
  totalReturnValue: number;
  payableReduction: number;
  cashRefundReceived: number;
  supplierAdvanceCreated: number;
  receivingAccountName?: string;
  reason: string;
  userId: string;
  userName: string;
  createdAt: string;
}

export interface SupplierOutstandingExtendedRow extends SupplierOutstandingRow {
  supplierAdvance: number;
}

export class SupplierReportService {
  getPurchasesSummary(
    branchId: string,
    range: DateRangeFilter,
    userId?: string
  ): {
    totalPurchasesValue: number;
    cashPurchasesValue: number;
    bankPurchasesValue: number;
    creditPurchasesValue: number;
    purchasesCount: number;
    returnsValue: number;
    returnsCount: number;
    payableReductionFromReturns: number;
    cashRefundsFromReturns: number;
    advancesCreatedFromReturns: number;
    totalSupplierPayments: number;
    paymentsCount: number;
  } {
    const allPurchases = purchaseMockService.getPurchases(branchId).filter((p) => {
      if (userId && p.userId !== userId) return false;
      const matchRange = reportDateRangeService.isWithinRange(p.purchaseDate, range);
      return matchRange && p.status !== 'REVERSED';
    });

    const allReturns = purchaseReturnMockService
      .getReturnsByBranch(branchId)
      .filter((r) => {
        if (userId && r.userId !== userId) return false;
        return reportDateRangeService.isWithinRange(r.createdAt, range);
      });

    const allPayments = supplierPaymentMockService
      .getPaymentsByBranch(branchId)
      .filter((pay) => {
        if (userId && pay.userId !== userId) return false;
        return reportDateRangeService.isWithinRange(pay.paymentDate, range);
      });

    const totalPurchasesValue = roundMoney(
      allPurchases.reduce((sum, p) => sum + p.grandTotal, 0)
    );
    const cashPurchasesValue = roundMoney(
      allPurchases
        .filter((p) => p.paymentMode === 'CASH')
        .reduce((sum, p) => sum + p.grandTotal, 0)
    );
    const bankPurchasesValue = roundMoney(
      allPurchases
        .filter((p) => p.paymentMode === 'ONLINE')
        .reduce((sum, p) => sum + p.grandTotal, 0)
    );
    const creditPurchasesValue = roundMoney(
      allPurchases
        .filter((p) => p.paymentMode === 'CREDIT' || p.paymentMode === 'PARTIAL')
        .reduce((sum, p) => sum + p.outstandingAmount, 0)
    );

    const returnsValue = roundMoney(
      allReturns.reduce((sum, r) => sum + r.totalReturnValue, 0)
    );
    const payableReductionFromReturns = roundMoney(
      allReturns.reduce((sum, r) => sum + (r.payableReduction ?? 0), 0)
    );
    const cashRefundsFromReturns = roundMoney(
      allReturns.reduce((sum, r) => sum + (r.cashRefundReceived ?? 0), 0)
    );
    const advancesCreatedFromReturns = roundMoney(
      allReturns.reduce((sum, r) => sum + (r.supplierAdvanceCreated ?? 0), 0)
    );
    const totalSupplierPayments = roundMoney(
      allPayments.reduce((sum, pay) => sum + pay.amount, 0)
    );

    return {
      totalPurchasesValue,
      cashPurchasesValue,
      bankPurchasesValue,
      creditPurchasesValue,
      purchasesCount: allPurchases.length,
      returnsValue,
      returnsCount: allReturns.length,
      payableReductionFromReturns,
      cashRefundsFromReturns,
      advancesCreatedFromReturns,
      totalSupplierPayments,
      paymentsCount: allPayments.length,
    };
  }

  getPurchaseVoucherRows(
    branchId: string,
    range: DateRangeFilter,
    userId?: string
  ): PurchaseVoucherReportRow[] {
    const branches = branchMockService.getBranches();
    return purchaseMockService
      .getPurchases(branchId)
      .filter((p) => {
        if (userId && p.userId !== userId) return false;
        return (
          p.status !== 'REVERSED' &&
          reportDateRangeService.isWithinRange(p.purchaseDate, range)
        );
      })
      .map((p) => ({
        purchaseId: p.id,
        purchaseNo: p.purchaseNo,
        supplierId: p.supplierId,
        supplierName: p.supplierName,
        branchId: p.branchId,
        branchName: branches.find((b) => b.id === p.branchId)?.name || p.branchId,
        purchaseDate: p.purchaseDate,
        paymentMode: p.paymentMode,
        grandTotal: roundMoney(p.grandTotal),
        paidAmount: roundMoney(p.paidAmount),
        outstandingAmount: roundMoney(p.outstandingAmount),
        status: p.status,
        userName: p.enteredBy || p.userId,
      }));
  }

  getSupplierPaymentRows(
    branchId: string,
    range: DateRangeFilter,
    userId?: string
  ): SupplierPaymentReportRow[] {
    const branches = branchMockService.getBranches();
    return supplierPaymentMockService
      .getPaymentsByBranch(branchId)
      .filter((pay) => {
        if (userId && pay.userId !== userId) return false;
        return reportDateRangeService.isWithinRange(pay.paymentDate, range);
      })
      .map((pay) => ({
        paymentId: pay.id,
        paymentNo: pay.paymentNo,
        supplierId: pay.supplierId,
        supplierName: pay.supplierName,
        branchId: pay.branchId,
        branchName: branches.find((b) => b.id === pay.branchId)?.name || pay.branchId,
        paymentDate: pay.paymentDate,
        amount: roundMoney(pay.amount),
        paymentAccountId: pay.paymentAccountId,
        paymentAccountName: pay.paymentAccountName,
        reference: pay.reference,
        userId: pay.userId,
        userName: pay.userName,
      }));
  }

  getPurchaseReturnReportRows(
    branchId: string,
    range: DateRangeFilter,
    userId?: string
  ): PurchaseReturnReportRow[] {
    const branches = branchMockService.getBranches();
    return purchaseReturnMockService
      .getReturnsByBranch(branchId)
      .filter((r) => {
        if (userId && r.userId !== userId) return false;
        return reportDateRangeService.isWithinRange(r.createdAt, range);
      })
      .map((r) => ({
        returnId: r.id,
        returnNo: r.returnNo,
        purchaseId: r.purchaseId,
        purchaseNo: r.purchaseNo,
        supplierId: r.supplierId,
        supplierName: r.supplierName,
        branchId: r.branchId,
        branchName: branches.find((b) => b.id === r.branchId)?.name || r.branchId,
        resolutionMode: r.resolutionMode,
        totalReturnValue: roundMoney(r.totalReturnValue),
        payableReduction: roundMoney(r.payableReduction ?? 0),
        cashRefundReceived: roundMoney(r.cashRefundReceived ?? 0),
        supplierAdvanceCreated: roundMoney(r.supplierAdvanceCreated ?? 0),
        receivingAccountName: r.receivingAccountName,
        reason: r.reason,
        userId: r.userId,
        userName: r.userName,
        createdAt: r.createdAt,
      }));
  }

  getSupplierLedgerRows(
    branchId: string,
    range: DateRangeFilter,
    supplierId?: string
  ): SupplierLedgerEntry[] {
    const targetBranch = branchId === 'ALL' ? undefined : branchId;
    const entries = supplierId
      ? supplierLedgerMockService.getEntriesForSupplier(supplierId, targetBranch)
      : supplierLedgerMockService
          .getAllEntries()
          .filter((e) => branchId === 'ALL' || e.branchId === branchId);

    return entries.filter((e) =>
      reportDateRangeService.isWithinRange(e.createdAt, range)
    );
  }

  getSupplierOutstandingRows(branchId: string): SupplierOutstandingExtendedRow[] {
    const suppliers = supplierMockService.getSuppliers(false);
    const branchList =
      branchId === 'ALL'
        ? branchMockService.getBranches().map((b) => b.id)
        : [branchId];

    const rows: SupplierOutstandingExtendedRow[] = [];
    for (const s of suppliers) {
      let currentPayable = 0;
      let supplierAdvance = 0;

      // Aggregate per branch without cross-branch netting: positive balance is payable, negative is advance
      for (const bId of branchList) {
        const bal = supplierLedgerMockService.getSupplierBalance(s.id, bId);
        if (bal > 0) currentPayable = roundMoney(currentPayable + bal);
        else if (bal < 0) supplierAdvance = roundMoney(supplierAdvance + Math.abs(bal));
      }

      if (s.status !== 'ACTIVE' && currentPayable === 0 && supplierAdvance === 0) {
        continue;
      }

      const ledgerEntries = supplierLedgerMockService.getEntriesForSupplier(
        s.id,
        branchId === 'ALL' ? undefined : branchId
      );

      const openingPayable = s.openingBalanceType === 'PAYABLE' ? s.openingBalance : 0;

      const creditPurchases = roundMoney(
        ledgerEntries
          .filter((e) => e.entryType === 'CREDIT_PURCHASE')
          .reduce((sum, e) => sum + e.credit, 0)
      );

      const supplierPayments = roundMoney(
        ledgerEntries
          .filter((e) => e.entryType === 'SUPPLIER_PAYMENT')
          .reduce((sum, e) => sum + e.debit, 0)
      );

      const purchaseReturns = roundMoney(
        ledgerEntries
          .filter((e) => e.entryType === 'PURCHASE_RETURN')
          .reduce((sum, e) => sum + e.debit, 0)
      );

      const adjustments = roundMoney(
        ledgerEntries
          .filter(
            (e) =>
              e.entryType === 'ADJUSTMENT_CREDIT' ||
              e.entryType === 'ADJUSTMENT_DEBIT'
          )
          .reduce((sum, e) => sum + (e.credit - e.debit), 0)
      );

      const lastTx = ledgerEntries[0]?.createdAt;

      rows.push({
        supplierId: s.id,
        supplierCode: s.supplierCode,
        supplierName: s.name,
        contactPerson: s.contactPerson,
        phone: s.phone,
        openingPayable,
        creditPurchases,
        supplierPayments,
        purchaseReturns,
        adjustments,
        currentPayable,
        supplierAdvance,
        lastTransactionDate: lastTx,
      });
    }
    return rows;
  }
}

export const supplierReportService = new SupplierReportService();
