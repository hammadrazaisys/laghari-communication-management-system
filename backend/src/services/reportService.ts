import { prisma } from '../config/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext } from '../middleware/auth.js';

function roundMoney(v: number): number {
  return Math.round(v * 100) / 100;
}

function resolveBranchScope(auth: AuthContext, requestedBranchId?: string): string | undefined {
  if (auth.role !== 'SUPER_ADMIN') {
    if (requestedBranchId && requestedBranchId !== auth.assignedBranchId) {
      throw new AppError(403, 'Cross-branch report access denied.', 'FORBIDDEN');
    }
    return auth.assignedBranchId ?? undefined;
  }
  if (requestedBranchId && requestedBranchId !== 'ALL') {
    return requestedBranchId;
  }
  return undefined;
}

function buildDateFilter(from?: string | Date, to?: string | Date) {
  if (!from && !to) return undefined;
  const f = from ? new Date(from) : undefined;
  const t = to ? new Date(to) : undefined;
  if (f && t && f > t) {
    throw new AppError(400, 'Invalid date range: "from" must be before "to".', 'INVALID_DATE_RANGE');
  }
  return {
    ...(f ? { gte: f } : {}),
    ...(t ? { lte: t } : {}),
  };
}

export const reportService = {
  async getProfitAndLoss(auth: AuthContext, query: { branchId?: string; from?: any; to?: any }) {
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users are not authorized to view Profit & Loss reports.', 'FORBIDDEN');
    }
    const branchId = resolveBranchScope(auth, query.branchId);
    const createdAt = buildDateFilter(query.from, query.to);
    const whereBase: any = {
      ...(branchId ? { branchId } : {}),
      ...(createdAt ? { createdAt } : {}),
    };

    const [sales, saleReturns, msTxns, elTxns, expenses] = await Promise.all([
      prisma.sale.findMany({ where: whereBase }),
      prisma.saleReturn.findMany({ where: whereBase }),
      prisma.moneyServiceTransaction.findMany({ where: { ...whereBase, status: 'POSTED' } }),
      prisma.easyLoadTransaction.findMany({ where: { ...whereBase, status: 'POSTED' } }),
      prisma.expense.findMany({ where: { ...whereBase, status: 'POSTED' } }),
    ]);

    const grossProductSales = roundMoney(sales.reduce((s, x) => s + x.grandTotal, 0));
    const salesReturnsTotal = roundMoney(saleReturns.reduce((s, r) => s + r.totalReturnVal, 0));
    const netProductSales = roundMoney(grossProductSales - salesReturnsTotal);

    const grossCogs = roundMoney(sales.reduce((s, x) => s + x.totalCogs, 0));
    const returnedCogs = roundMoney(saleReturns.reduce((s, r) => s + r.totalCogsRev, 0));
    const netCogs = roundMoney(grossCogs - returnedCogs);

    const grossProductProfit = roundMoney(netProductSales - netCogs);
    const moneyServiceFeeIncome = roundMoney(msTxns.reduce((s, t) => s + t.serviceCharge + t.commission, 0));
    const easyLoadCommission = roundMoney(elTxns.reduce((s, e) => s + e.commission, 0));
    const totalGrossEarnings = roundMoney(grossProductProfit + moneyServiceFeeIncome + easyLoadCommission);
    const operatingExpenses = roundMoney(expenses.reduce((s, e) => s + e.amount, 0));
    const netOperatingProfit = roundMoney(totalGrossEarnings - operatingExpenses);

    return {
      branchId: branchId ?? 'ALL',
      grossProductSales,
      salesReturnsTotal,
      netProductSales,
      netCogs,
      grossProductProfit,
      moneyServiceFeeIncome,
      easyLoadCommission,
      totalGrossEarnings,
      operatingExpenses,
      netOperatingProfit,
    };
  },

  async getDashboard(auth: AuthContext, query: { branchId?: string; from?: any; to?: any }) {
    const branchId = resolveBranchScope(auth, query.branchId);
    const createdAt = buildDateFilter(query.from, query.to);
    const whereBase: any = {
      ...(branchId ? { branchId } : {}),
      ...(createdAt ? { createdAt } : {}),
    };

    const [sales, accounts, pendingSettlements, pendingHandovers] = await Promise.all([
      prisma.sale.findMany({ where: whereBase }),
      prisma.paymentAccount.findMany({ where: { ...(branchId ? { branchId } : {}), status: 'ACTIVE' } }),
      prisma.accountSettlement.count({ where: { ...(branchId ? { branchId } : {}), status: 'PENDING' } }),
      prisma.cashHandover.count({ where: { ...(branchId ? { branchId } : {}), status: 'PENDING' } }),
    ]);

    const totalSales = roundMoney(sales.reduce((s, x) => s + x.grandTotal, 0));
    const cashBalance = roundMoney(
      accounts.filter((a) => a.type === 'PHYSICAL_CASH').reduce((s, a) => s + a.currentBalance, 0)
    );
    const digitalBalance = roundMoney(
      accounts.filter((a) => a.type !== 'PHYSICAL_CASH').reduce((s, a) => s + a.currentBalance, 0)
    );

    if (auth.role === 'SALES') {
      const mySales = sales.filter((s) => s.soldById === auth.userId);
      return {
        role: auth.role,
        branchId,
        mySalesTotal: roundMoney(mySales.reduce((s, x) => s + x.grandTotal, 0)),
        mySalesCount: mySales.length,
      };
    }

    const pnl = await this.getProfitAndLoss(auth, query);
    return {
      role: auth.role,
      totalSales,
      cashBalance,
      digitalBalance,
      pendingSettlements,
      pendingHandovers,
      ...pnl,
    };
  },

  async getSalesReport(auth: AuthContext, query: { branchId?: string; from?: any; to?: any }) {
    const branchId = resolveBranchScope(auth, query.branchId);
    const createdAt = buildDateFilter(query.from, query.to);
    const whereBase: any = {
      ...(branchId ? { branchId } : {}),
      ...(createdAt ? { createdAt } : {}),
    };

    const [sales, returns] = await Promise.all([
      prisma.sale.findMany({ where: whereBase, orderBy: { createdAt: 'desc' }, take: 200 }),
      prisma.saleReturn.findMany({ where: whereBase, orderBy: { createdAt: 'desc' }, take: 200 }),
    ]);

    const grossSales = roundMoney(sales.reduce((s, x) => s + x.grandTotal, 0));
    const totalReturns = roundMoney(returns.reduce((s, r) => s + r.totalReturnVal, 0));
    return {
      branchId: branchId ?? 'ALL',
      invoiceCount: sales.length,
      grossSales,
      totalReturns,
      netSales: roundMoney(grossSales - totalReturns),
      sales,
    };
  },

  async getInventoryReport(auth: AuthContext, query: { branchId?: string }) {
    const branchId = resolveBranchScope(auth, query.branchId);
    const [stocks, fifoLayers] = await Promise.all([
      prisma.branchStock.findMany({
        where: branchId ? { branchId } : {},
        include: { product: true },
      }),
      prisma.fifoCostLayer.findMany({
        where: { ...(branchId ? { branchId } : {}), remainingQty: { gt: 0 } },
      }),
    ]);

    const totalUnits = stocks.reduce((s, x) => s + x.quantity, 0);
    const fifoValuation = roundMoney(fifoLayers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0));
    const lowStockCount = stocks.filter((s) => s.quantity > 0 && s.quantity <= s.product.reorderLevel).length;
    const outOfStockCount = stocks.filter((s) => s.quantity <= 0).length;

    return {
      branchId: branchId ?? 'ALL',
      totalUnits,
      fifoValuation,
      lowStockCount,
      outOfStockCount,
      stocks,
    };
  },

  async getReceivablesAndPayables(auth: AuthContext, query: { branchId?: string }) {
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot access consolidated receivables & payables.', 'FORBIDDEN');
    }
    const branchId = resolveBranchScope(auth, query.branchId);
    const [custLedgers, suppLedgers] = await Promise.all([
      prisma.customerLedgerEntry.findMany({ where: branchId ? { branchId } : {} }),
      prisma.supplierLedgerEntry.findMany({ where: branchId ? { branchId } : {} }),
    ]);

    const totalReceivables = roundMoney(custLedgers.reduce((s, e) => s + e.debit - e.credit, 0));
    const totalPayables = roundMoney(suppLedgers.reduce((s, e) => s + e.credit - e.debit, 0));

    return {
      branchId: branchId ?? 'ALL',
      totalReceivables,
      totalPayables,
    };
  },

  async getAccountAndCashFlowReport(auth: AuthContext, query: { branchId?: string; from?: any; to?: any }) {
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot access consolidated account cash flow reports.', 'FORBIDDEN');
    }
    const branchId = resolveBranchScope(auth, query.branchId);
    const createdAt = buildDateFilter(query.from, query.to);

    const [accounts, ledgers] = await Promise.all([
      prisma.paymentAccount.findMany({ where: branchId ? { branchId } : {} }),
      prisma.accountLedgerEntry.findMany({
        where: { ...(branchId ? { branchId } : {}), ...(createdAt ? { createdAt } : {}) },
      }),
    ]);

    const externalInflows = roundMoney(
      ledgers
        .filter((l) => l.credit > 0 && !['TRANSFER_IN', 'CASH_HANDOVER'].includes(l.entryType))
        .reduce((s, l) => s + l.credit, 0)
    );
    const externalOutflows = roundMoney(
      ledgers
        .filter((l) => l.debit > 0 && !['TRANSFER_OUT', 'CASH_HANDOVER'].includes(l.entryType))
        .reduce((s, l) => s + l.debit, 0)
    );

    return {
      branchId: branchId ?? 'ALL',
      accountCount: accounts.length,
      externalInflows,
      externalOutflows,
      netExternalCashFlow: roundMoney(externalInflows - externalOutflows),
      accounts,
    };
  },
};
