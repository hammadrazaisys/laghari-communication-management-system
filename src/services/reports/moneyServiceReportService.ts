/**
 * @deprecated LEGACY OFFLINE TEST HELPER ONLY (BUG-MS-04).
 * Zero live UI screens (`src/app/**`, `src/components/**`) call this module.
 * All production/live reporting uses PostgreSQL-backed `GET /api/v1/reports/center`.
 * Retained solely for legacy offline unit tests under `src/tests/`.
 */

import { moneyServiceMockService } from '../moneyService/moneyServiceMockService';
import {
  DateRangeFilter,
  MoneyServiceProviderRow,
} from '../../types/reports';
import { reportDateRangeService } from './reportDateRangeService';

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

export class MoneyServiceReportService {
  getSummary(branchId: string, range: DateRangeFilter, userId?: string) {
    const list = moneyServiceMockService.getTransactions(branchId).filter((t) => {
      const matchRange = reportDateRangeService.isWithinRange(t.postedAt || t.createdAt, range);
      const matchUser = isUserMatch(t.userId, userId);
      return matchRange && matchUser;
    });

    const postedList = list.filter((t) => t.status === 'POSTED');
    const sendList = postedList.filter((t) => t.transactionType === 'SEND_MONEY');
    const cashOutList = postedList.filter((t) => t.transactionType === 'CASH_OUT');
    const transferList = postedList.filter(
      (t) => t.transactionType === 'SERVICE_TRANSFER' || t.transactionType === 'OTHER_SERVICE'
    );
    const reversedList = list.filter((t) => t.status === 'REVERSED');

    const sendVolume = sendList.reduce((sum, t) => sum + t.serviceAmount, 0);
    const cashOutVolume = cashOutList.reduce((sum, t) => sum + t.serviceAmount, 0);
    const transferVolume = transferList.reduce((sum, t) => sum + t.serviceAmount, 0);
    const principalVolume = sendVolume + cashOutVolume + transferVolume;
    const feeIncome = postedList.reduce((sum, t) => sum + (t.feeIncome ?? t.feeAmount), 0);
    const outstandingReceivables = postedList.reduce((sum, t) => sum + (t.outstandingAmount || 0), 0);

    return {
      sendVolume,
      cashOutVolume,
      transferVolume,
      principalVolume,
      feeIncome,
      outstandingReceivables,
      totalCount: list.length,
      postedCount: postedList.length,
      transferCount: transferList.length,
      reversedCount: reversedList.length,
    };
  }

  getProviderRows(branchId: string, range: DateRangeFilter, userId?: string): MoneyServiceProviderRow[] {
    const list = moneyServiceMockService.getTransactions(branchId).filter((t) => {
      const matchRange = reportDateRangeService.isWithinRange(t.postedAt || t.createdAt, range);
      const matchUser = isUserMatch(t.userId, userId);
      return matchRange && matchUser && t.status === 'POSTED';
    });

    const map = new Map<string, MoneyServiceProviderRow>();

    list.forEach((t) => {
      const existing = map.get(t.providerId) || {
        providerId: t.providerId,
        providerName: t.providerName,
        sendVolume: 0,
        cashOutVolume: 0,
        totalVolume: 0,
        feeIncome: 0,
        transactionCount: 0,
      };

      if (t.transactionType === 'SEND_MONEY') {
        existing.sendVolume += t.serviceAmount;
      } else {
        existing.cashOutVolume += t.serviceAmount;
      }

      existing.totalVolume += t.serviceAmount;
      existing.feeIncome += t.feeIncome || t.feeAmount;
      existing.transactionCount++;

      map.set(t.providerId, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.totalVolume - a.totalVolume);
  }
}

export const moneyServiceReportService = new MoneyServiceReportService();
