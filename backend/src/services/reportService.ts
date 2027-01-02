import { prisma } from '../config/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext } from '../middleware/auth.js';

function roundMoney(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Computes recognized Easy Load trade discounts (at purchase) and vendor return losses/gains
 * strictly from paired PostgreSQL records while preserving operational face-value wallet balances.
 * - Airtime load purchase (packageId === null): Dr Wallet (faceValue) / Cr Payable+Cash (purchaseCost)
 *   => difference (faceValue - purchaseCost) is recognized as purchase discount (+) or premium (-).
 * - Paired vendor load return (matching EASY_LOAD_VENDOR_RETURN wallet debit & vendor RETURN credit
 *   on branchId + referenceNo): Dr Payable (creditAmount) / Cr Wallet (faceValue)
 *   => difference (creditAmount - faceValue) is recognized as return loss (-) or gain (+).
 * Unpaired returns (missing either side) are never fabricated and are counted separately.
 */
export function computeEasyLoadFaceVsCostAdjustments(params: {
  loadPurchases: Array<{ packageId: string | null; faceValue: number; purchaseCost: number }>;
  vendorReturnEntries: Array<{ branchId: string; referenceNo: string; entryType: string; credit: number }>;
  accountReturnEntries: Array<{ branchId: string; referenceNo: string; sourceModule: string; debit: number }>;
}) {
  let purchaseDiscounts = 0;
  let purchasePremiums = 0;
  for (const p of params.loadPurchases) {
    if (p.packageId) continue;
    const delta = roundMoney((Number(p.faceValue) || 0) - (Number(p.purchaseCost) || 0));
    if (delta > 0) purchaseDiscounts = roundMoney(purchaseDiscounts + delta);
    else if (delta < 0) purchasePremiums = roundMoney(purchasePremiums + Math.abs(delta));
  }

  const returnCreditByKey = new Map<string, number>();
  for (const e of params.vendorReturnEntries) {
    if (e.entryType !== 'RETURN') continue;
    const key = `${e.branchId}|${e.referenceNo}`;
    returnCreditByKey.set(key, roundMoney((returnCreditByKey.get(key) || 0) + (Number(e.credit) || 0)));
  }

  const returnFaceByKey = new Map<string, number>();
  for (const e of params.accountReturnEntries) {
    if (e.sourceModule !== 'EASY_LOAD_VENDOR_RETURN' || !(Number(e.debit) > 0)) continue;
    const key = `${e.branchId}|${e.referenceNo}`;
    returnFaceByKey.set(key, roundMoney((returnFaceByKey.get(key) || 0) + (Number(e.debit) || 0)));
  }

  let vendorReturnLosses = 0;
  let vendorReturnGains = 0;
  let pairedReturnCount = 0;
  let unpairedReturnCount = 0;

  for (const [key, creditAmount] of returnCreditByKey.entries()) {
    if (!returnFaceByKey.has(key)) {
      unpairedReturnCount += 1;
      continue;
    }
    pairedReturnCount += 1;
    const faceValue = returnFaceByKey.get(key)!;
    const delta = roundMoney(creditAmount - faceValue);
    if (delta < 0) vendorReturnLosses = roundMoney(vendorReturnLosses + Math.abs(delta));
    else if (delta > 0) vendorReturnGains = roundMoney(vendorReturnGains + delta);
  }

  const creditIncome = roundMoney(purchaseDiscounts + vendorReturnGains);
  const debitLoss = roundMoney(purchasePremiums + vendorReturnLosses);
  const netAdjustment = roundMoney(creditIncome - debitLoss);

  return {
    purchaseDiscounts,
    purchasePremiums,
    vendorReturnLosses,
    vendorReturnGains,
    creditIncome,
    debitLoss,
    netAdjustment,
    pairedReturnCount,
    unpairedReturnCount,
  };
}

function resolveBranchScope(auth: AuthContext, requestedBranchId?: string): string | undefined {
  if (auth.role !== 'SUPER_ADMIN') {
    if (!auth.assignedBranchId) {
      throw new AppError(403, 'Assigned branch is required for report access.', 'FORBIDDEN');
    }
    if (requestedBranchId && requestedBranchId !== auth.assignedBranchId) {
      throw new AppError(403, 'Cross-branch report access denied.', 'FORBIDDEN');
    }
    return auth.assignedBranchId;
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
  if (t) {
    const isDateOnlyStr = typeof to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(to);
    const isMidnightUtc =
      t.getUTCHours() === 0 &&
      t.getUTCMinutes() === 0 &&
      t.getUTCSeconds() === 0 &&
      t.getUTCMilliseconds() === 0;
    if (isDateOnlyStr || isMidnightUtc) {
      t.setUTCHours(23, 59, 59, 999);
    }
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

    const [sales, saleReturns, msTxns, elTxns, expenses, elLoadPurchases, elVendorReturns, elAccReturns] = await Promise.all([
      prisma.sale.findMany({ where: { ...whereBase, status: 'POSTED' } }),
      prisma.saleReturn.findMany({ where: whereBase }),
      prisma.moneyServiceTransaction.findMany({ where: { ...whereBase, status: 'POSTED' } }),
      prisma.easyLoadTransaction.findMany({ where: { ...whereBase, status: 'POSTED' } }),
      prisma.expense.findMany({ where: { ...whereBase, status: 'POSTED' } }),
      prisma.easyLoadVendorPurchase.findMany({
        where: { ...whereBase, packageId: null },
        select: { packageId: true, faceValue: true, purchaseCost: true },
      }),
      prisma.easyLoadVendorLedgerEntry.findMany({
        where: { ...whereBase, entryType: 'RETURN' },
        select: { branchId: true, referenceNo: true, entryType: true, credit: true },
      }),
      prisma.accountLedgerEntry.findMany({
        where: { ...(branchId ? { branchId } : {}), sourceModule: 'EASY_LOAD_VENDOR_RETURN', debit: { gt: 0 } },
        select: { branchId: true, referenceNo: true, sourceModule: true, debit: true },
      }),
    ]);

    const grossProductSales = roundMoney(sales.reduce((s, x) => s + Number(x.grossSales || 0), 0));
    const discountsTotal = roundMoney(sales.reduce((s, x) => s + Number(x.discountAmount || 0), 0));
    const salesReturnsTotal = roundMoney(saleReturns.reduce((s, r) => s + r.totalReturnVal, 0));
    const netProductSales = roundMoney(
      sales.reduce((s, x) => s + Number(x.grandTotal || 0), 0) - salesReturnsTotal
    );

    const grossCogs = roundMoney(sales.reduce((s, x) => s + x.totalCogs, 0));
    const returnedCogs = roundMoney(saleReturns.reduce((s, r) => s + r.totalCogsRev, 0));
    const netCogs = roundMoney(grossCogs - returnedCogs);

    const grossProductProfit = roundMoney(netProductSales - netCogs);
    const moneyServiceFeeIncome = roundMoney(msTxns.reduce((s, t) => s + t.serviceCharge + t.commission, 0));
    const easyLoadCommission = roundMoney(
      elTxns
        .filter((e) => e.stockMode !== 'UNIT_STOCK')
        .reduce((s, e) => s + e.commission + (e.customerPaid - e.loadAmount), 0)
    );
    const easyLoadPackageGrossMargin = roundMoney(
      elTxns
        .filter((e) => e.stockMode === 'UNIT_STOCK')
        .reduce((s, e) => s + (e.grossMargin ?? 0), 0)
    );
    const elLoadAdj = computeEasyLoadFaceVsCostAdjustments({
      loadPurchases: elLoadPurchases,
      vendorReturnEntries: elVendorReturns,
      accountReturnEntries: elAccReturns,
    });
    const easyLoadPurchaseDiscounts = elLoadAdj.creditIncome;
    const easyLoadVendorReturnLosses = elLoadAdj.debitLoss;
    const easyLoadNetLoadAdjustment = elLoadAdj.netAdjustment;
    const totalGrossEarnings = roundMoney(
      grossProductProfit +
        moneyServiceFeeIncome +
        easyLoadCommission +
        easyLoadPackageGrossMargin +
        easyLoadNetLoadAdjustment
    );
    const operatingExpenses = roundMoney(expenses.reduce((s, e) => s + e.amount, 0));
    const netOperatingProfit = roundMoney(totalGrossEarnings - operatingExpenses);

    return {
      branchId: branchId ?? 'ALL',
      grossProductSales,
      discountsTotal,
      salesReturnsTotal,
      netProductSales,
      netCogs,
      grossProductProfit,
      moneyServiceFeeIncome,
      easyLoadCommission,
      easyLoadPackageGrossMargin,
      easyLoadPurchaseDiscounts,
      easyLoadVendorReturnLosses,
      easyLoadNetLoadAdjustment,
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

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const todayWhere: any = {
      ...(branchId ? { branchId } : {}),
      createdAt: { gte: todayStart, lte: todayEnd },
    };

    const [sales, accounts, pendingSettlements, pendingHandovers] = await Promise.all([
      prisma.sale.findMany({ where: { ...whereBase, status: 'POSTED' } }),
      prisma.paymentAccount.findMany({ where: { ...(branchId ? { branchId } : {}), status: 'ACTIVE' } }),
      prisma.accountSettlement.findMany({ where: { ...(branchId ? { branchId } : {}), status: 'PENDING' } }),
      prisma.cashHandover.findMany({ where: { ...(branchId ? { branchId } : {}), status: 'PENDING' } }),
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

    const [
      pnl,
      todaySales,
      todaySaleReturns,
      todayPurchases,
      todayMsTxns,
      todayElTxns,
      todayExpenses,
      todayElLoadPurchases,
      todayElVendorReturns,
      allElAccReturns,
      custLedgers,
      suppLedgers,
      elVendorLedgers,
      products,
      branchStocks,
      fifoLayers,
      activeShiftsCount,
      pendingElReversalsCount,
      branches,
      users,
    ] = await Promise.all([
      this.getProfitAndLoss(auth, query),
      prisma.sale.findMany({ where: { ...todayWhere, status: 'POSTED' } }),
      prisma.saleReturn.findMany({ where: todayWhere }),
      prisma.purchase.findMany({ where: todayWhere }),
      prisma.moneyServiceTransaction.findMany({ where: { ...todayWhere, status: 'POSTED' } }),
      prisma.easyLoadTransaction.findMany({ where: { ...todayWhere, status: 'POSTED' } }),
      prisma.expense.findMany({ where: { ...todayWhere, status: 'POSTED' } }),
      prisma.easyLoadVendorPurchase.findMany({
        where: { ...todayWhere, packageId: null },
        select: { packageId: true, faceValue: true, purchaseCost: true },
      }),
      prisma.easyLoadVendorLedgerEntry.findMany({
        where: { ...todayWhere, entryType: 'RETURN' },
        select: { branchId: true, referenceNo: true, entryType: true, credit: true },
      }),
      prisma.accountLedgerEntry.findMany({
        where: { ...(branchId ? { branchId } : {}), sourceModule: 'EASY_LOAD_VENDOR_RETURN', debit: { gt: 0 } },
        select: { branchId: true, referenceNo: true, sourceModule: true, debit: true },
      }),
      prisma.customerLedgerEntry.findMany({ where: branchId ? { branchId } : {} }),
      prisma.supplierLedgerEntry.findMany({ where: branchId ? { branchId } : {} }),
      prisma.easyLoadVendorLedgerEntry.findMany({ where: branchId ? { branchId } : {} }),
      prisma.product.findMany({ where: { status: 'ACTIVE' } }),
      prisma.branchStock.findMany({ where: branchId ? { branchId } : {} }),
      prisma.fifoCostLayer.findMany({ where: { ...(branchId ? { branchId } : {}), remainingQty: { gt: 0 } } }),
      prisma.shift.count({ where: { ...(branchId ? { branchId } : {}), status: 'ACTIVE' } }),
      prisma.easyLoadReversalRequest.count({
        where: { ...(branchId ? { branchId } : {}), status: 'REQUESTED' },
      }),
      prisma.branch.findMany({ select: { id: true, name: true } }),
      prisma.user.findMany({ select: { id: true, fullName: true, role: true } }),
    ]);

    const branchMap = new Map(branches.map((b) => [b.id, b.name]));
    const userMap = new Map(users.map((u) => [u.id, u]));

    const walletBalances = {
      physicalCash: cashBalance,
      jazzCash: roundMoney(accounts.filter((a) => a.type === 'JAZZCASH').reduce((s, a) => s + a.currentBalance, 0)),
      easypaisa: roundMoney(accounts.filter((a) => a.type === 'EASYPAISA').reduce((s, a) => s + a.currentBalance, 0)),
      loadWallet: roundMoney(accounts.filter((a) => a.type === 'LOAD_WALLET').reduce((s, a) => s + a.currentBalance, 0)),
      bankOnline: roundMoney(
        accounts
          .filter((a) => a.type === 'BANK' || a.type === 'ONLINE_ACCOUNT')
          .reduce((s, a) => s + a.currentBalance, 0)
      ),
    };

    const customerReceivables = roundMoney(custLedgers.reduce((s, e) => s + e.debit - e.credit, 0));
    const supplierPayables = roundMoney(suppLedgers.reduce((s, e) => s + e.credit - e.debit, 0));
    const easyLoadVendorPayables = roundMoney(elVendorLedgers.reduce((s, e) => s + e.debit - e.credit, 0));

    const stockByProduct = new Map<string, number>();
    for (const bs of branchStocks) {
      stockByProduct.set(bs.productId, (stockByProduct.get(bs.productId) ?? 0) + bs.quantity);
    }
    const lowStockCount = products.filter((p) => {
      const qty = stockByProduct.get(p.id) ?? 0;
      return qty > 0 && qty <= p.reorderLevel;
    }).length;
    const outOfStockCount = products.filter((p) => (stockByProduct.get(p.id) ?? 0) <= 0).length;
    const inventoryCostValue = roundMoney(fifoLayers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0));

    // Today metrics
    const todayNetRetailSales = roundMoney(
      todaySales.reduce((s, x) => s + x.grandTotal, 0) -
        todaySaleReturns.reduce((s, r) => s + r.totalReturnVal, 0)
    );
    const todayNetCogs = roundMoney(
      todaySales.reduce((s, x) => s + x.totalCogs, 0) -
        todaySaleReturns.reduce((s, r) => s + r.totalCogsRev, 0)
    );
    const todayRetailGrossProfit = roundMoney(todayNetRetailSales - todayNetCogs);
    const todayMoneyServiceFeeIncome = roundMoney(
      todayMsTxns.reduce((s, t) => s + t.serviceCharge + t.commission, 0)
    );
    const todayMoneyServicesPrincipal = roundMoney(
      todayMsTxns.reduce((s, t) => s + t.principalAmount, 0)
    );
    const todayEasyLoadCommission = roundMoney(
      todayElTxns
        .filter((e) => e.stockMode !== 'UNIT_STOCK')
        .reduce((s, e) => s + e.commission + (e.customerPaid - e.loadAmount), 0)
    );
    const todayEasyLoadPackageGrossMargin = roundMoney(
      todayElTxns.filter((e) => e.stockMode === 'UNIT_STOCK').reduce((s, e) => s + (e.grossMargin ?? 0), 0)
    );
    const todayElLoadAdj = computeEasyLoadFaceVsCostAdjustments({
      loadPurchases: todayElLoadPurchases,
      vendorReturnEntries: todayElVendorReturns,
      accountReturnEntries: allElAccReturns,
    });
    const todayEasyLoadIncome = roundMoney(
      todayEasyLoadCommission + todayEasyLoadPackageGrossMargin + todayElLoadAdj.netAdjustment
    );
    const todayEasyLoadFaceValue = roundMoney(todayElTxns.reduce((s, e) => s + e.loadAmount, 0));
    const todayOperatingExpenses = roundMoney(todayExpenses.reduce((s, e) => s + e.amount, 0));
    const todayOperatingProfit = roundMoney(
      todayRetailGrossProfit + todayMoneyServiceFeeIncome + todayEasyLoadIncome - todayOperatingExpenses
    );
    const todayPurchasesAmount = roundMoney(todayPurchases.reduce((s, p) => s + p.grandTotal, 0));

    // Physical Cash Role Custody (canonical PaymentAccount rows)
    const cashAccounts = accounts.filter((a) => a.type === 'PHYSICAL_CASH');
    type CustodianEntry = { key: string; userName: string; roleLabel: string; branchName: string; amount: number };
    const superAdminCustodians: CustodianEntry[] = [];
    const adminCustodians: CustodianEntry[] = [];
    const salesCustodians: CustodianEntry[] = [];
    let managementSafeCash = 0;

    for (const acc of cashAccounts) {
      const bName = branchMap.get(acc.branchId) || acc.branchId;
      const assigned = acc.assignedUserIds || [];
      const firstUser = assigned.length > 0 ? userMap.get(assigned[0]) : undefined;
      const entry: CustodianEntry = {
        key: acc.id,
        userName: firstUser ? `${firstUser.fullName} — ${acc.name}` : acc.name,
        roleLabel: firstUser?.role || acc.custodyTier || 'Custody',
        branchName: bName,
        amount: roundMoney(acc.currentBalance),
      };
      if (acc.isManagementVault || acc.custodyTier === 'MANAGEMENT_SAFE' || acc.custodyTier === 'SUPER_ADMIN_CUSTODY') {
        managementSafeCash = roundMoney(managementSafeCash + acc.currentBalance);
        superAdminCustodians.push(entry);
      } else if (acc.custodyTier === 'ADMIN_CUSTODY' || firstUser?.role === 'ADMIN') {
        adminCustodians.push(entry);
      } else {
        salesCustodians.push(entry);
      }
    }

    const pendingSettlementsAmount = roundMoney(
      pendingSettlements.reduce((s, st) => s + st.submittedAmount, 0)
    );
    const pendingHandoversAmount = roundMoney(
      pendingHandovers.reduce((s, h) => s + h.amount, 0)
    );

    return {
      role: auth.role,
      totalSales,
      cashBalance,
      digitalBalance,
      pendingSettlements: pendingSettlements.length,
      pendingSettlementsAmount,
      pendingHandovers: pendingHandovers.length,
      pendingHandoversAmount,
      pendingReversalsCount: pendingElReversalsCount,
      walletBalances,
      customerReceivables,
      supplierPayables,
      easyLoadVendorPayables,
      inventoryCostValue,
      lowStockCount,
      outOfStockCount,
      activeShiftsCount,
      today: {
        netRetailSales: todayNetRetailSales,
        salesCount: todaySales.length,
        retailGrossProfit: todayRetailGrossProfit,
        operatingProfit: todayOperatingProfit,
        operatingExpenses: todayOperatingExpenses,
        expensesCount: todayExpenses.length,
        moneyServiceFeeIncome: todayMoneyServiceFeeIncome,
        moneyServicesPrincipal: todayMoneyServicesPrincipal,
        moneyServicesCount: todayMsTxns.length,
        easyLoadIncome: todayEasyLoadIncome,
        easyLoadCommission: todayEasyLoadCommission,
        easyLoadPackageGrossMargin: todayEasyLoadPackageGrossMargin,
        easyLoadFaceValue: todayEasyLoadFaceValue,
        easyLoadCount: todayElTxns.length,
        purchasesAmount: todayPurchasesAmount,
        purchasesCount: todayPurchases.length,
      },
      roleCustody: {
        totalPhysicalCash: cashBalance,
        managementSafeCash,
        cashInTransit: 0,
        superAdmin: {
          total: roundMoney(superAdminCustodians.reduce((s, e) => s + e.amount, 0)),
          custodians: superAdminCustodians,
        },
        admins: {
          total: roundMoney(adminCustodians.reduce((s, e) => s + e.amount, 0)),
          custodians: adminCustodians,
        },
        sales: {
          total: roundMoney(salesCustodians.reduce((s, e) => s + e.amount, 0)),
          custodians: salesCustodians,
        },
      },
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
      prisma.sale.findMany({ where: { ...whereBase, status: 'POSTED' }, orderBy: { createdAt: 'desc' }, take: 200 }),
      prisma.saleReturn.findMany({ where: whereBase, orderBy: { createdAt: 'desc' }, take: 200 }),
    ]);

    const grossSales = roundMoney(sales.reduce((s, x) => s + Number(x.grossSales || 0), 0));
    const discountsTotal = roundMoney(sales.reduce((s, x) => s + Number(x.discountAmount || 0), 0));
    const totalReturns = roundMoney(returns.reduce((s, r) => s + r.totalReturnVal, 0));
    return {
      branchId: branchId ?? 'ALL',
      invoiceCount: sales.length,
      grossSales,
      discountsTotal,
      totalReturns,
      netSales: roundMoney(sales.reduce((s, x) => s + Number(x.grandTotal || 0), 0) - totalReturns),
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

  async getAuditLogs(
    auth: AuthContext,
    query: {
      branchId?: string;
      action?: string;
      entityType?: string;
      search?: string;
      from?: any;
      to?: any;
      page?: number;
      limit?: number;
    }
  ) {
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users are not authorized to view system audit logs.', 'FORBIDDEN');
    }
    const branchId = resolveBranchScope(auth, query.branchId);
    const createdAt = buildDateFilter(query.from, query.to);
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(query.limit) || 50));
    const q = (query.search || '').trim();

    const where: any = {
      ...(branchId ? { branchId } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(createdAt ? { createdAt } : {}),
      ...(q
        ? {
            OR: [
              { action: { contains: q, mode: 'insensitive' } },
              { entityType: { contains: q, mode: 'insensitive' } },
              { entityId: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const actorIds = Array.from(new Set(rows.map((r) => r.actorUserId).filter((x): x is string => Boolean(x))));
    const branchIds = Array.from(new Set(rows.map((r) => r.branchId).filter((x): x is string => Boolean(x))));
    const [users, branches] = await Promise.all([
      actorIds.length
        ? prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, fullName: true, role: true } })
        : [],
      branchIds.length
        ? prisma.branch.findMany({ where: { id: { in: branchIds } }, select: { id: true, name: true, code: true } })
        : [],
    ]);
    const uMap = new Map(users.map((u) => [u.id, u]));
    const bMap = new Map(branches.map((b) => [b.id, b]));

    return {
      branchId: branchId ?? 'ALL',
      page,
      limit,
      total,
      logs: rows.map((r) => {
        const u = r.actorUserId ? uMap.get(r.actorUserId) : undefined;
        const b = r.branchId ? bMap.get(r.branchId) : undefined;
        return {
          id: r.id,
          actorUserId: r.actorUserId,
          actorName: u?.fullName || (r.actorUserId ? r.actorUserId : 'System'),
          actorRole: u?.role || null,
          branchId: r.branchId,
          branchName: b ? `${b.name} (${b.code})` : r.branchId || 'Global',
          action: r.action,
          entityType: r.entityType,
          entityId: r.entityId,
          details: r.details,
          createdAt: r.createdAt.toISOString(),
        };
      }),
    };
  },
};
