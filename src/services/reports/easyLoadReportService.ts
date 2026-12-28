/**
 * @deprecated LEGACY OFFLINE TEST HELPER ONLY (BUG-EL-03).
 * Zero live UI screens (`src/app/**`, `src/components/**`) call this module.
 * All production/live reporting uses PostgreSQL-backed `GET /api/v1/reports/center`.
 * Retained solely for legacy offline unit tests under `src/tests/`.
 */

import { easyLoadMockService } from '../easyLoad/easyLoadMockService';
import { loadAccountMockService } from '../easyLoad/loadAccountMockService';
import { loadProviderMockService } from '../easyLoad/loadProviderMockService';
import { loadPackageMockService } from '../easyLoad/loadPackageMockService';
import { loadVendorMockService } from '../easyLoad/loadVendorMockService';
import { loadVendorLedgerMockService } from '../easyLoad/loadVendorLedgerMockService';
import {
  DateRangeFilter,
  EasyLoadNetworkRow,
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

export class EasyLoadReportService {
  getSummary(branchId: string, range: DateRangeFilter, userId?: string) {
    const list = easyLoadMockService.getTransactions(branchId).filter((t) => {
      const matchRange = reportDateRangeService.isWithinRange(t.postedAt || t.createdAt, range);
      const matchUser = isUserMatch(t.userId, userId);
      return matchRange && matchUser;
    });

    const postedList = list.filter((t) => t.status === 'SUCCESS');
    const packageList = postedList.filter((t) => t.saleType === 'PACKAGE');
    const loadOnlyList = postedList.filter((t) => t.saleType !== 'PACKAGE');
    const failedList = list.filter((t) => t.status === 'FAILED');
    const reversedList = list.filter((t) => t.status === 'REVERSED');

    const faceValue = roundMoney(postedList.reduce((sum, t) => sum + t.faceValue, 0));
    const costBasis = roundMoney(
      postedList.reduce((sum, t) => sum + (t.costBasisSnapshot ?? t.faceValue), 0)
    );
    const customerCharged = roundMoney(postedList.reduce((sum, t) => sum + t.customerCharged, 0));
    const marginProfit = roundMoney(
      postedList.reduce((sum, t) => sum + (t.marginProfit ?? t.serviceFee), 0)
    );
    const feeIncome = marginProfit;
    const providerCommission = roundMoney(
      postedList.reduce((sum, t) => sum + t.providerCommission, 0)
    );
    const packageSalesFaceValue = roundMoney(packageList.reduce((sum, t) => sum + t.faceValue, 0));
    const packageSalesCharged = roundMoney(
      packageList.reduce((sum, t) => sum + t.customerCharged, 0)
    );
    const packageSalesMargin = roundMoney(
      packageList.reduce((sum, t) => sum + (t.marginProfit ?? t.serviceFee), 0)
    );
    const outstandingReceivables = roundMoney(
      postedList.reduce((sum, t) => sum + (t.outstandingAmount || 0), 0)
    );

    const purchases = loadVendorLedgerMockService
      .getPurchases(branchId)
      .filter((p) => reportDateRangeService.isWithinRange(p.timestamp, range));
    const purchasesFaceValue = roundMoney(purchases.reduce((s, p) => s + p.faceValue, 0));
    const purchasesCost = roundMoney(purchases.reduce((s, p) => s + p.purchaseCost, 0));
    const purchasesPaid = roundMoney(purchases.reduce((s, p) => s + p.paidAmount, 0));

    const vendorPayments = loadVendorLedgerMockService
      .getVendorPayments(branchId)
      .filter((p) => reportDateRangeService.isWithinRange(p.timestamp, range));
    const vendorPaymentsTotal = roundMoney(vendorPayments.reduce((s, p) => s + p.amount, 0));

    const totalVendorPayables = loadVendorLedgerMockService.getTotalVendorPayables(branchId);
    const totalVendorAdvances = loadVendorLedgerMockService.getTotalVendorAdvances(branchId);

    return {
      faceValue,
      costBasis,
      customerCharged,
      marginProfit,
      feeIncome,
      providerCommission,
      totalIncome: roundMoney(marginProfit + providerCommission),
      loadSalesCount: loadOnlyList.length,
      packageSalesCount: packageList.length,
      packageSalesFaceValue,
      packageSalesCharged,
      packageSalesMargin,
      outstandingReceivables,
      purchasesCount: purchases.length,
      purchasesFaceValue,
      purchasesCost,
      purchasesPaid,
      vendorPaymentsCount: vendorPayments.length,
      vendorPaymentsTotal,
      totalVendorPayables,
      totalVendorAdvances,
      totalCount: list.length,
      postedCount: postedList.length,
      failedCount: failedList.length,
      reversedCount: reversedList.length,
    };
  }

  getNetworkRows(branchId: string, range: DateRangeFilter, userId?: string): EasyLoadNetworkRow[] {
    const list = easyLoadMockService.getTransactions(branchId).filter((t) => {
      const matchRange = reportDateRangeService.isWithinRange(t.postedAt || t.createdAt, range);
      const matchUser = isUserMatch(t.userId, userId);
      return matchRange && matchUser;
    });

    const map = new Map<string, {
      providerId: string;
      providerName: string;
      faceValue: number;
      customerCharged: number;
      feeIncome: number;
      providerCommission: number;
      totalCount: number;
      successCount: number;
    }>();

    // Seed dynamically from Load Provider Master (not hardcoded 4 networks)
    for (const prov of loadProviderMockService.getProviders()) {
      map.set(prov.id, {
        providerId: prov.id,
        providerName: prov.name,
        faceValue: 0,
        customerCharged: 0,
        feeIncome: 0,
        providerCommission: 0,
        totalCount: 0,
        successCount: 0,
      });
    }

    list.forEach((t) => {
      const matchedProv =
        loadProviderMockService.getProviderById(t.providerId) ||
        loadProviderMockService.getProviderById(t.providerName);
      const key = matchedProv?.id || t.providerId;
      const existing = map.get(key) || {
        providerId: key,
        providerName: matchedProv?.name || t.providerName,
        faceValue: 0,
        customerCharged: 0,
        feeIncome: 0,
        providerCommission: 0,
        totalCount: 0,
        successCount: 0,
      };

      existing.totalCount++;
      if (t.status === 'SUCCESS') {
        existing.successCount++;
        existing.faceValue += t.faceValue;
        existing.customerCharged += t.customerCharged;
        existing.feeIncome += t.marginProfit ?? t.serviceFee;
        existing.providerCommission += t.providerCommission;
      }

      map.set(key, existing);
    });

    return Array.from(map.values()).map((row) => ({
      providerId: row.providerId,
      providerName: row.providerName,
      faceValue: roundMoney(row.faceValue),
      customerCharged: roundMoney(row.customerCharged),
      feeIncome: roundMoney(row.feeIncome),
      providerCommission: roundMoney(row.providerCommission),
      count: row.totalCount,
      successRate: row.totalCount > 0 ? Math.round((row.successCount / row.totalCount) * 100) : 0,
    })).sort((a, b) => b.faceValue - a.faceValue || a.providerName.localeCompare(b.providerName));
  }

  getTransactionRows(branchId: string, range: DateRangeFilter, userId?: string) {
    return easyLoadMockService
      .getTransactions(branchId)
      .filter((t) => {
        const matchRange = reportDateRangeService.isWithinRange(t.postedAt || t.createdAt, range);
        const matchUser = isUserMatch(t.userId, userId);
        return matchRange && matchUser;
      })
      .sort(
        (a, b) =>
          new Date(b.postedAt || b.createdAt).getTime() -
          new Date(a.postedAt || a.createdAt).getTime()
      );
  }

  getVendorReturnRows(branchId: string, range: DateRangeFilter, userId?: string) {
    return loadVendorLedgerMockService
      .getVendorReturns(branchId)
      .filter((r) => {
        const matchRange = reportDateRangeService.isWithinRange(r.timestamp, range);
        const matchUser = !userId || isUserMatch(r.actorUserId, userId);
        return matchRange && matchUser;
      });
  }

  getVendorLedgerRows(branchId: string, range: DateRangeFilter, userId?: string) {
    return loadVendorLedgerMockService
      .getEntries(branchId)
      .filter((e) => {
        const matchRange = reportDateRangeService.isWithinRange(e.timestamp, range);
        const matchUser = !userId || isUserMatch(e.actorUserId, userId);
        return matchRange && matchUser;
      });
  }

  getPurchaseRows(branchId: string, range: DateRangeFilter, userId?: string) {
    return loadVendorLedgerMockService
      .getPurchases(branchId)
      .filter((p) => {
        const matchRange = reportDateRangeService.isWithinRange(p.timestamp, range);
        const matchUser = !userId || isUserMatch(p.actorUserId, userId);
        return matchRange && matchUser;
      });
  }

  getPackageRows(branchId: string, range: DateRangeFilter, userId?: string) {
    const txns = easyLoadMockService
      .getTransactions(branchId)
      .filter(
        (t) =>
          t.status === 'SUCCESS' &&
          t.saleType === 'PACKAGE' &&
          reportDateRangeService.isWithinRange(t.postedAt || t.createdAt, range) &&
          isUserMatch(t.userId, userId)
      );

    return loadPackageMockService.getPackages(undefined, true).map((pkg) => {
      const matched = txns.filter((t) => t.packageId === pkg.id);
      const soldUnitsInPeriod = matched.reduce((s, t) => s + (t.packageQuantity || 1), 0);
      const totalCharged = roundMoney(matched.reduce((s, t) => s + t.customerCharged, 0));
      const totalMargin = roundMoney(matched.reduce((s, t) => s + (t.marginProfit ?? t.serviceFee), 0));
      const availableQuantity = loadPackageMockService.getAvailableQuantity(pkg.id, branchId);
      return {
        packageId: pkg.id,
        packageName: pkg.packageName,
        packageCode: pkg.packageCode,
        providerId: pkg.providerId,
        providerName: pkg.providerName,
        faceValue: pkg.faceValue,
        purchaseCost: pkg.purchaseCost,
        defaultSellingPrice: pkg.defaultSellingPrice,
        tracksQuantity: Boolean(pkg.tracksQuantity),
        availableQuantity,
        soldUnitsInPeriod,
        totalCharged,
        totalMargin,
        status: pkg.status,
      };
    });
  }

  getLoadBalanceRows(branchId: string | 'ALL') {
    return loadAccountMockService.getLoadAccounts(branchId).map((acc) => {
      const val = loadAccountMockService.getAccountCostValue(acc.id);
      return {
        accountId: acc.id,
        accountName: acc.name,
        providerId: acc.providerId,
        providerName: acc.providerName,
        branchId: acc.branchId,
        branchName: acc.branchName,
        currentBalance: acc.currentBalance,
        currentCostFactor: acc.currentCostFactor,
        estimatedCostValue: val.costValue,
        status: acc.status,
      };
    });
  }

  getVendorPayableRows(branchId: string | 'ALL') {
    return loadVendorMockService.getVendors(true).map((v) => {
      const netBalance = loadVendorLedgerMockService.getVendorBalance(v.id, branchId);
      return {
        vendorId: v.id,
        vendorName: v.vendorName,
        phone: v.phone,
        providerName: v.providerName || 'Multi-Network',
        payableBalance: netBalance > 0 ? netBalance : 0,
        advanceBalance: netBalance < 0 ? Math.abs(netBalance) : 0,
        netBalance,
        status: v.status,
      };
    });
  }
}

export const easyLoadReportService = new EasyLoadReportService();
