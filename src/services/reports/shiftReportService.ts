/**
 * Shift, Settlement & Operator Performance Reporting Engine
 * Reads strictly from canonical shiftMockService and settlementMockService.
 */

import { shiftMockService, ShiftRecord } from '../shift/shiftMockService';
import { settlementMockService, SettlementRecord } from '../settlement/settlementMockService';
import { salesMockService } from '../sales/salesMockService';
import { moneyServiceMockService } from '../moneyService/moneyServiceMockService';
import { easyLoadMockService } from '../easyLoad/easyLoadMockService';
import { expenseMockService } from '../expense/expenseMockService';
import {
  DateRangeFilter,
  OperatorPerformanceRow,
} from '../../types/reports';
import { reportDateRangeService } from './reportDateRangeService';

export class ShiftReportService {
  getFilteredShifts(branchId: string, range: DateRangeFilter): ShiftRecord[] {
    const shifts = shiftMockService.getShifts(branchId);
    return shifts.filter((s) => {
      return reportDateRangeService.isWithinRange(s.startedAt, range);
    });
  }

  getFilteredSettlements(branchId: string, range: DateRangeFilter): SettlementRecord[] {
    const list = settlementMockService.getSettlements(branchId);
    return list.filter((s) => {
      return reportDateRangeService.isWithinRange(s.submittedAt, range);
    });
  }

  getOperatorPerformanceRows(branchId: string, range: DateRangeFilter): OperatorPerformanceRow[] {
    const shifts = this.getFilteredShifts(branchId, range);
    const allInvoices = salesMockService.getAllInvoices(branchId).filter((i) => {
      return reportDateRangeService.isWithinRange(i.createdAt, range) && i.status !== 'REVERSED';
    });
    const allMoneyTxns = moneyServiceMockService.getTransactions(branchId).filter((t) => {
      return reportDateRangeService.isWithinRange(t.postedAt || t.createdAt, range) && t.status === 'POSTED';
    });
    const allLoads = easyLoadMockService.getTransactions(branchId).filter((l) => {
      return reportDateRangeService.isWithinRange(l.postedAt || l.createdAt, range) && l.status === 'SUCCESS';
    });
    const allExpenses = expenseMockService.getExpenses(branchId).filter((e) => {
      return reportDateRangeService.isWithinRange(e.postedAt || e.createdAt, range) && e.status === 'POSTED';
    });

    const userMap = new Map<string, OperatorPerformanceRow>();
    const normalizeId = (id: string) => {
      const lower = (id || '').toLowerCase();
      if (lower.includes('sales-001') || lower.includes('sl-001')) return 'usr-sales-001';
      return lower;
    };

    shifts.forEach((s) => {
      const key = normalizeId(s.userId);
      const existing = userMap.get(key) || {
        userId: s.userId,
        userName: s.userName,
        role: 'SALES',
        branchName: s.branchName,
        salesVolume: 0,
        invoiceCount: 0,
        moneyServiceCount: 0,
        moneyServiceFeeIncome: 0,
        easyLoadCount: 0,
        expenseEntries: 0,
        reversalRequests: 0,
        shiftVarianceTotal: 0,
      };

      if (s.variances) {
        existing.shiftVarianceTotal += s.variances.totalVariance;
      }
      userMap.set(key, existing);
    });

    // Populate sales
    allInvoices.forEach((inv) => {
      const key = normalizeId(inv.createdBy);
      const u = userMap.get(key) || {
        userId: inv.createdBy,
        userName: inv.createdByName,
        role: 'SALES',
        branchName: inv.branchName,
        salesVolume: 0,
        invoiceCount: 0,
        moneyServiceCount: 0,
        moneyServiceFeeIncome: 0,
        easyLoadCount: 0,
        expenseEntries: 0,
        reversalRequests: 0,
        shiftVarianceTotal: 0,
      };
      u.salesVolume += inv.salesRevenue;
      u.invoiceCount++;
      userMap.set(key, u);
    });

    // Populate money services
    allMoneyTxns.forEach((t) => {
      const u = userMap.get(normalizeId(t.userId));
      if (u) {
        u.moneyServiceCount++;
        u.moneyServiceFeeIncome += t.feeIncome || t.feeAmount;
      }
    });

    // Populate easy load
    allLoads.forEach((l) => {
      const u = userMap.get(normalizeId(l.userId));
      if (u) {
        u.easyLoadCount++;
      }
    });

    // Populate expenses
    allExpenses.forEach((e) => {
      const u = userMap.get(normalizeId(e.userId));
      if (u) {
        u.expenseEntries++;
      }
    });

    return Array.from(userMap.values()).sort((a, b) => b.salesVolume - a.salesVolume);
  }
}

export const shiftReportService = new ShiftReportService();
