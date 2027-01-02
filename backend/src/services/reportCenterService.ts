import { prisma } from '../config/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext } from '../middleware/auth.js';
import { easyLoadAdminService } from './easyLoadAdminService.js';
import { computeEasyLoadFaceVsCostAdjustments } from './reportService.js';

function roundMoney(v: number): number {
  return Math.round((Number(v) || 0) * 100) / 100;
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
  if (f && Number.isNaN(f.getTime())) throw new AppError(400, 'Invalid "from" date.', 'INVALID_DATE_RANGE');
  if (t && Number.isNaN(t.getTime())) throw new AppError(400, 'Invalid "to" date.', 'INVALID_DATE_RANGE');
  if (f && t && f > t) {
    throw new AppError(400, 'Invalid date range: "from" must be before "to".', 'INVALID_DATE_RANGE');
  }
  // Joi.date().iso() converts YYYY-MM-DD strings into Date objects at 00:00:00.000Z.
  // Bump midnight-UTC / date-only end bounds to end-of-day so Today/This Month include all records.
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

export const reportCenterService = {
  async getCenterData(
    auth: AuthContext,
    query: { branchId?: string; userId?: string; from?: string; to?: string }
  ) {
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users must use operator-scoped My Reports.', 'FORBIDDEN');
    }
    const branchId = resolveBranchScope(auth, query.branchId);
    const createdAt = buildDateFilter(query.from, query.to);
    const userFilter = query.userId && query.userId !== 'ALL' ? query.userId : undefined;
    const branchWhere = branchId ? { branchId } : {};
    const rangeWhere = { ...branchWhere, ...(createdAt ? { createdAt } : {}) };
    const asOfEndDate = createdAt?.lte ? new Date(createdAt.lte) : undefined;
    const bsAsOfWhere = { ...branchWhere, ...(asOfEndDate ? { createdAt: { lte: asOfEndDate } } : {}) };
    const asOfLabel = query.to ? String(query.to).slice(0, 10) : new Date().toISOString().slice(0, 10);
    const dateLabel =
      query.from && query.to
        ? `${String(query.from).slice(0, 10)} to ${String(query.to).slice(0, 10)}`
        : 'All Dates';

    const [
      branches,
      users,
      products,
      branchStocks,
      fifoLayers,
      devices,
      stockMovements,
      salesAllInRange,
      saleReturns,
      saleVoidRequests,
      customerPayments,
      customers,
      customerLedgers,
      suppliers,
      purchases,
      supplierPayments,
      purchaseReturns,
      supplierLedgers,
      msTxns,
      elNetworks,
      elPackages,
      elPkgStocks,
      elPurchases,
      elTxns,
      elVendors,
      elVendorLedgers,
      expenses,
      accounts,
      accountLedgersInRange,
      accountLedgersAll,
      accountTransfers,
      sharedAllocations,
      handovers,
      settlements,
      bsSales,
      bsSaleReturns,
      bsMsTxns,
      bsElTxns,
      bsExpenses,
      elPkgOpenMovs,
      elPurchasesAll,
      bsAdjMovements,
      bsPostAsOfStockMovs,
      bsPostAsOfElPkgMovs,
      bsTransferMovements,
      latestShiftSnapshots,
    ] = await Promise.all([
      prisma.branch.findMany({ select: { id: true, name: true, code: true } }),
      prisma.user.findMany({ select: { id: true, fullName: true, role: true, assignedBranchId: true } }),
      prisma.product.findMany({ include: { category: true, brand: true, unit: true } }),
      prisma.branchStock.findMany({ where: branchWhere }),
      prisma.fifoCostLayer.findMany({ where: branchWhere }),
      prisma.inventoryDevice.findMany({ where: branchWhere }),
      prisma.stockMovement.findMany({ where: rangeWhere, orderBy: { createdAt: 'desc' }, take: 500 }),
      prisma.sale.findMany({
        where: { ...rangeWhere, ...(userFilter ? { soldById: userFilter } : {}) },
        include: { lines: { include: { product: true } }, payments: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.saleReturn.findMany({
        where: { ...rangeWhere, ...(userFilter ? { actorUserId: userFilter } : {}) },
        include: { lines: { include: { product: true } }, sale: { select: { invoiceNo: true, grandTotal: true, customerName: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.saleVoidRequest.findMany({
        where: { ...rangeWhere, ...(userFilter ? { requestedById: userFilter } : {}) },
        include: { sale: { select: { invoiceNo: true, grandTotal: true, customerName: true, lines: { include: { product: true } } } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.customerPayment.findMany({
        where: { ...rangeWhere, ...(userFilter ? { collectedById: userFilter } : {}) },
        include: { customer: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.customer.findMany({ select: { id: true, name: true, mobile: true, branchId: true } }),
      prisma.customerLedgerEntry.findMany({ where: bsAsOfWhere }),
      prisma.supplier.findMany({ select: { id: true, name: true, phone: true, supplierCode: true } }),
      prisma.purchase.findMany({
        where: { ...rangeWhere, ...(userFilter ? { actorUserId: userFilter } : {}) },
        include: { supplier: { select: { name: true } }, lines: { include: { product: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.supplierPayment.findMany({
        where: { ...rangeWhere, ...(userFilter ? { paidById: userFilter } : {}) },
        include: { supplier: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.purchaseReturn.findMany({
        where: { ...rangeWhere, ...(userFilter ? { actorUserId: userFilter } : {}) },
        include: { supplier: { select: { name: true } }, lines: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.supplierLedgerEntry.findMany({ where: bsAsOfWhere }),
      prisma.moneyServiceTransaction.findMany({
        where: { ...rangeWhere, ...(userFilter ? { userId: userFilter } : {}) },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.easyLoadNetwork.findMany({ orderBy: { name: 'asc' } }),
      prisma.easyLoadPackage.findMany({ include: { network: true }, orderBy: { name: 'asc' } }),
      prisma.easyLoadPackageStock.findMany({ where: branchWhere }),
      prisma.easyLoadVendorPurchase.findMany({
        where: { ...rangeWhere, ...(userFilter ? { actorUserId: userFilter } : {}) },
        include: { vendor: true, network: true, package: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.easyLoadTransaction.findMany({
        where: { ...rangeWhere, ...(userFilter ? { userId: userFilter } : {}) },
        include: { network: true, package: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.easyLoadVendor.findMany({ orderBy: { name: 'asc' } }),
      prisma.easyLoadVendorLedgerEntry.findMany({ where: bsAsOfWhere, orderBy: { createdAt: 'desc' } }),
      prisma.expense.findMany({
        where: { ...rangeWhere, ...(userFilter ? { userId: userFilter } : {}) },
        include: { category: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.paymentAccount.findMany({ where: branchWhere, orderBy: { createdAt: 'asc' } }),
      prisma.accountLedgerEntry.findMany({
        where: { ...rangeWhere, ...(userFilter ? { actorUserId: userFilter } : {}) },
        orderBy: { createdAt: 'desc' },
        take: 500,
      }),
      prisma.accountLedgerEntry.findMany({ where: branchWhere, orderBy: { createdAt: 'asc' } }),
      prisma.accountTransfer.findMany({
        where: { ...rangeWhere, ...(userFilter ? { actorUserId: userFilter } : {}) },
        include: { fromAccount: true, toAccount: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.sharedAccountAllocationTransfer.findMany({
        where: createdAt ? { createdAt } : undefined,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.cashHandover.findMany({ where: rangeWhere, orderBy: { createdAt: 'desc' } }),
      prisma.accountSettlement.findMany({ where: rangeWhere, orderBy: { createdAt: 'desc' } }),
      prisma.sale.findMany({
        where: bsAsOfWhere,
        select: { status: true, grandTotal: true, totalCogs: true },
      }),
      prisma.saleReturn.findMany({
        where: bsAsOfWhere,
        select: { totalReturnVal: true, totalCogsRev: true },
      }),
      prisma.moneyServiceTransaction.findMany({
        where: bsAsOfWhere,
        select: { status: true, serviceCharge: true, commission: true },
      }),
      prisma.easyLoadTransaction.findMany({
        where: bsAsOfWhere,
        select: { status: true, stockMode: true, loadAmount: true, customerPaid: true, commission: true, grossMargin: true },
      }),
      prisma.expense.findMany({
        where: bsAsOfWhere,
        select: { status: true, amount: true },
      }),
      prisma.easyLoadPackageStockMovement.findMany({
        where: { ...bsAsOfWhere, movementType: 'OPENING' },
        select: { quantityDelta: true, unitCost: true, totalCost: true },
      }),
      prisma.easyLoadVendorPurchase.findMany({
        where: bsAsOfWhere,
        select: { packageId: true, faceValue: true, purchaseCost: true },
      }),
      prisma.stockMovement.findMany({
        where: { ...bsAsOfWhere, movementType: { in: ['ADJUSTMENT_IN', 'ADJUSTMENT_OUT'] } },
        select: { movementType: true, totalCost: true },
      }),
      asOfEndDate
        ? prisma.stockMovement.findMany({
            where: { ...branchWhere, createdAt: { gt: asOfEndDate } },
            select: { movementType: true, totalCost: true },
          })
        : Promise.resolve([]),
      asOfEndDate
        ? prisma.easyLoadPackageStockMovement.findMany({
            where: { ...branchWhere, createdAt: { gt: asOfEndDate } },
            select: { quantityDelta: true, totalCost: true },
          })
        : Promise.resolve([]),
      prisma.stockMovement.findMany({
        where: { ...bsAsOfWhere, movementType: { in: ['TRANSFER_IN', 'TRANSFER_OUT'] } },
        select: { movementType: true, totalCost: true },
      }),
      prisma.shiftClosingSnapshot.findMany({
        where: branchWhere,
        orderBy: { closedAt: 'desc' },
        take: 200,
        select: { shiftId: true, userId: true, variance: true },
      }),
    ]);

    const branchMap = new Map(branches.map((b) => [b.id, b.name]));
    const userMap = new Map(users.map((u) => [u.id, u]));
    const accMap = new Map(accounts.map((a) => [a.id, a]));
    const prodMap = new Map(products.map((p) => [p.id, p]));
    const custMap = new Map(customers.map((c) => [c.id, c]));
    const netMap = new Map(elNetworks.map((n) => [n.id, n]));
    const elVendorMap = new Map(elVendors.map((v) => [v.id, v]));

    const postedSales = salesAllInRange.filter((s) => s.status !== 'REVERSED');
    const postedMsTxns = msTxns.filter((t) => t.status === 'POSTED');
    const postedElTxns = elTxns.filter((t) => t.status === 'POSTED');
    const postedExpenses = expenses.filter((e) => e.status === 'POSTED');

    // ================= 1. FINANCIAL FAMILY =================
    const grossRetailSales = roundMoney(
      postedSales.reduce((s, x) => s + Number(x.grossSales ?? x.grandTotal ?? 0), 0)
    );
    const discountsTotal = roundMoney(
      postedSales.reduce((s, x) => s + Number(x.discountAmount || 0), 0)
    );
    const taxCollected = roundMoney(
      postedSales.reduce((s, x) => s + Number(x.taxAmount || 0), 0)
    );
    const salesReturnsTotal = roundMoney(saleReturns.reduce((s, r) => s + r.totalReturnVal, 0));
    const netRetailSales = roundMoney(
      postedSales.reduce((s, x) => s + x.grandTotal, 0) - salesReturnsTotal
    );
    const retailCOGS = roundMoney(
      postedSales.reduce((s, x) => s + x.totalCogs, 0) -
        saleReturns.reduce((s, r) => s + r.totalCogsRev, 0)
    );
    const retailGrossProfit = roundMoney(netRetailSales - retailCOGS);
    const moneyServiceFeeIncome = roundMoney(
      postedMsTxns.reduce((s, t) => s + t.serviceCharge + t.commission, 0)
    );
    const easyLoadCommission = roundMoney(
      postedElTxns
        .filter((e) => e.stockMode !== 'UNIT_STOCK')
        .reduce((s, e) => s + e.commission + (e.customerPaid - e.loadAmount), 0)
    );
    const easyLoadPackageMargin = roundMoney(
      postedElTxns.filter((e) => e.stockMode === 'UNIT_STOCK').reduce((s, e) => s + (e.grossMargin ?? 0), 0)
    );
    const easyLoadServiceFeeIncome = easyLoadPackageMargin;
    const totalServiceIncome = roundMoney(
      moneyServiceFeeIncome + easyLoadCommission + easyLoadPackageMargin
    );
    const periodElVendorReturns = elVendorLedgers.filter((e) => {
      if (e.entryType !== 'RETURN') return false;
      if (userFilter && e.actorUserId !== userFilter) return false;
      if (createdAt?.gte && e.createdAt < createdAt.gte) return false;
      if (createdAt?.lte && e.createdAt > createdAt.lte) return false;
      return true;
    });
    const periodElAccReturns = accountLedgersAll.filter(
      (e) =>
        e.sourceModule === 'EASY_LOAD_VENDOR_RETURN' &&
        e.debit > 0 &&
        (!asOfEndDate || e.createdAt <= asOfEndDate)
    );
    const periodElLoadAdj = computeEasyLoadFaceVsCostAdjustments({
      loadPurchases: elPurchases,
      vendorReturnEntries: periodElVendorReturns,
      accountReturnEntries: periodElAccReturns,
    });
    const easyLoadPurchaseDiscounts = periodElLoadAdj.creditIncome;
    const easyLoadVendorReturnLosses = periodElLoadAdj.debitLoss;
    const easyLoadNetLoadAdjustment = periodElLoadAdj.netAdjustment;

    const operatingExpenses = roundMoney(postedExpenses.reduce((s, e) => s + e.amount, 0));
    const totalIncome = roundMoney(
      retailGrossProfit + totalServiceIncome + easyLoadNetLoadAdjustment
    );
    const operatingProfit = roundMoney(totalIncome - operatingExpenses);

    const incomeStatement = {
      branchId: branchId ?? 'ALL',
      dateRangeLabel: dateLabel,
      grossRetailSales,
      discounts: discountsTotal,
      taxCollected,
      salesReturns: salesReturnsTotal,
      totalReturnsAndReversalsNet: salesReturnsTotal,
      netRetailSales,
      retailCOGS,
      retailGrossProfit,
      moneyServiceFeeIncome,
      easyLoadServiceFeeIncome,
      providerCommissionIncome: easyLoadCommission,
      easyLoadPackageGrossMargin: easyLoadPackageMargin,
      easyLoadPurchaseDiscounts,
      easyLoadVendorReturnLosses,
      easyLoadNetLoadAdjustment,
      totalServiceIncome,
      operatingExpenses,
      totalIncome,
      operatingProfit,
      netProfit: operatingProfit,
    };

    const detailedIncome = [
      {
        code: '4010',
        category: 'Retail Product Sales (Net of Returns)',
        sourceModule: 'POS_SALES',
        grossAmount: netRetailSales,
        deductionCost: retailCOGS,
        netIncome: retailGrossProfit,
        notes: `${postedSales.length} posted invoices less ${saleReturns.length} returns`,
      },
      {
        code: '4020',
        category: 'Money Services Fee & Commission',
        sourceModule: 'MONEY_SERVICES',
        grossAmount: moneyServiceFeeIncome,
        deductionCost: 0,
        netIncome: moneyServiceFeeIncome,
        notes: `${postedMsTxns.length} posted transfers`,
      },
      {
        code: '4030',
        category: 'Easy Load Package Gross Margin (FIFO)',
        sourceModule: 'EASY_LOAD_PACKAGE',
        grossAmount: roundMoney(
          postedElTxns.filter((e) => e.stockMode === 'UNIT_STOCK').reduce((s, e) => s + e.customerPaid, 0)
        ),
        deductionCost: roundMoney(
          postedElTxns
            .filter((e) => e.stockMode === 'UNIT_STOCK')
            .reduce((s, e) => s + (e.costBasisSnapshot ?? e.loadAmount), 0)
        ),
        netIncome: easyLoadPackageMargin,
        notes: 'Actual FIFO purchase cost deducted; kept distinct from commission',
      },
      {
        code: '4040',
        category: 'Easy Load Airtime Commission',
        sourceModule: 'EASY_LOAD',
        grossAmount: easyLoadCommission,
        deductionCost: 0,
        netIncome: easyLoadCommission,
        notes: `${postedElTxns.filter((e) => e.stockMode !== 'UNIT_STOCK').length} airtime loads`,
      },
      ...(easyLoadPurchaseDiscounts !== 0 || easyLoadVendorReturnLosses !== 0
        ? [
            {
              code: '4050',
              category: 'Easy Load Purchase Discounts (Net of Return Losses)',
              sourceModule: 'EASY_LOAD_PURCHASE',
              grossAmount: easyLoadPurchaseDiscounts,
              deductionCost: easyLoadVendorReturnLosses,
              netIncome: easyLoadNetLoadAdjustment,
              notes: `Trade discounts Rs ${easyLoadPurchaseDiscounts.toLocaleString()} less vendor return losses Rs ${easyLoadVendorReturnLosses.toLocaleString()} (paired wallet face vs payable cost)`,
            },
          ]
        : []),
    ];

    const detailedExpenses = postedExpenses.map((e) => ({
      id: e.id,
      expenseNo: e.expenseNo,
      date: e.createdAt.toISOString(),
      category: e.category?.name || 'Expense',
      payeeVendor: '',
      description: e.description,
      paymentAccountName: accMap.get(e.paymentAccountId)?.name || e.paymentAccountId,
      branchId: e.branchId,
      branchName: branchMap.get(e.branchId) || e.branchId,
      userId: e.userId,
      userName: userMap.get(e.userId)?.fullName || e.userId,
      amount: roundMoney(e.amount),
    }));

    // Live canonical account balances + reconciliation check
    const ledgerByAcc = new Map<string, { open: number; inAmt: number; outAmt: number; net: number }>();
    for (const entry of accountLedgersAll) {
      const cur = ledgerByAcc.get(entry.accountId) || { open: 0, inAmt: 0, outAmt: 0, net: 0 };
      if (entry.entryType === 'OPENING_BALANCE') {
        cur.open = roundMoney(cur.open + entry.credit - entry.debit);
      } else {
        cur.inAmt = roundMoney(cur.inAmt + entry.credit);
        cur.outAmt = roundMoney(cur.outAmt + entry.debit);
      }
      cur.net = roundMoney(cur.net + entry.credit - entry.debit);
      ledgerByAcc.set(entry.accountId, cur);
    }

    const bsAccountLedgers = asOfEndDate
      ? accountLedgersAll.filter((entry) => entry.createdAt <= asOfEndDate)
      : accountLedgersAll;
    const bsLedgerByAcc = new Map<string, { open: number; net: number }>();
    for (const entry of bsAccountLedgers) {
      const cur = bsLedgerByAcc.get(entry.accountId) || { open: 0, net: 0 };
      if (entry.entryType === 'OPENING_BALANCE') {
        cur.open = roundMoney(cur.open + entry.credit - entry.debit);
      }
      cur.net = roundMoney(cur.net + entry.credit - entry.debit);
      bsLedgerByAcc.set(entry.accountId, cur);
    }
    const bsAccounts = asOfEndDate
      ? accounts.filter((a) => a.createdAt <= asOfEndDate)
      : accounts;
    const getAccountAsOfBalance = (a: (typeof accounts)[number]) => {
      const agg = bsLedgerByAcc.get(a.id);
      const hasOpeningLedger = (agg?.open ?? 0) !== 0;
      const headerOpenFallback = !hasOpeningLedger && a.openingBalance > 0 ? a.openingBalance : 0;
      return roundMoney(headerOpenFallback + (agg?.net ?? 0));
    };

    const physicalCash = roundMoney(
      bsAccounts.filter((a) => a.type === 'PHYSICAL_CASH').reduce((s, a) => s + getAccountAsOfBalance(a), 0)
    );
    const bankOnline = roundMoney(
      bsAccounts
        .filter((a) => a.type === 'BANK' || a.type === 'ONLINE_ACCOUNT')
        .reduce((s, a) => s + getAccountAsOfBalance(a), 0)
    );
    const digitalWallets = roundMoney(
      bsAccounts
        .filter((a) => a.type === 'JAZZCASH' || a.type === 'EASYPAISA' || a.type === 'OTHER')
        .reduce((s, a) => s + getAccountAsOfBalance(a), 0)
    );
    const easyLoadWalletBal = roundMoney(
      bsAccounts.filter((a) => a.type === 'LOAD_WALLET').reduce((s, a) => s + getAccountAsOfBalance(a), 0)
    );
    const postAsOfStockDelta = roundMoney(
      bsPostAsOfStockMovs.reduce((s, m) => {
        const c = Number(m.totalCost || 0);
        const isIn = ['OPENING_IN', 'PURCHASE_IN', 'SALES_RETURN_IN', 'TRANSFER_IN', 'ADJUSTMENT_IN'].includes(
          m.movementType
        );
        return s + (isIn ? c : -c);
      }, 0)
    );
    const inventoryCostValue = roundMoney(
      fifoLayers.filter((l) => l.remainingQty > 0).reduce((s, l) => s + l.remainingQty * l.unitCost, 0) -
        postAsOfStockDelta
    );

    // Easy Load Package Inventory valued at ACTUAL remaining FIFO purchase cost (never defaultCost)
    let easyLoadPackageStockValue = 0;
    let pkgStocksMissingHistory = 0;
    const positivePkgStocks = elPkgStocks.filter((ps) => ps.quantity > 0);
    if (positivePkgStocks.length > 0) {
      const fifoResults = await Promise.all(
        positivePkgStocks.map((ps) =>
          easyLoadAdminService.computeActualPackageCostFifo(
            prisma,
            ps.branchId,
            ps.packageId,
            ps.quantity
          )
        )
      );
      for (const res of fifoResults) {
        if (res.hasStockHistory) {
          easyLoadPackageStockValue = roundMoney(easyLoadPackageStockValue + res.totalCost);
        } else {
          pkgStocksMissingHistory += 1;
        }
      }
    }
    const postAsOfElPkgDelta = roundMoney(
      bsPostAsOfElPkgMovs.reduce((s, m) => {
        const c = Math.abs(Number(m.totalCost || 0));
        return s + (m.quantityDelta >= 0 ? c : -c);
      }, 0)
    );
    easyLoadPackageStockValue = roundMoney(easyLoadPackageStockValue - postAsOfElPkgDelta);

    // Per-entity Receivable/Payable vs Advance split so advances are never silently dropped
    const custNetById = new Map<string, number>();
    for (const e of customerLedgers) {
      custNetById.set(e.customerId, roundMoney((custNetById.get(e.customerId) || 0) + e.debit - e.credit));
    }
    let customerReceivablesTotal = 0;
    let customerAdvancesTotal = 0;
    for (const net of custNetById.values()) {
      if (net > 0) customerReceivablesTotal = roundMoney(customerReceivablesTotal + net);
      else if (net < 0) customerAdvancesTotal = roundMoney(customerAdvancesTotal + Math.abs(net));
    }

    const supNetById = new Map<string, number>();
    for (const e of supplierLedgers) {
      supNetById.set(e.supplierId, roundMoney((supNetById.get(e.supplierId) || 0) + e.credit - e.debit));
    }
    let supplierPayablesTotal = 0;
    let supplierAdvancesTotal = 0;
    for (const net of supNetById.values()) {
      if (net > 0) supplierPayablesTotal = roundMoney(supplierPayablesTotal + net);
      else if (net < 0) supplierAdvancesTotal = roundMoney(supplierAdvancesTotal + Math.abs(net));
    }

    const elVNetById = new Map<string, number>();
    for (const e of elVendorLedgers) {
      elVNetById.set(e.vendorId, roundMoney((elVNetById.get(e.vendorId) || 0) + e.debit - e.credit));
    }
    let loadVendorPayablesTotal = 0;
    let loadVendorAdvancesTotal = 0;
    for (const net of elVNetById.values()) {
      if (net > 0) loadVendorPayablesTotal = roundMoney(loadVendorPayablesTotal + net);
      else if (net < 0) loadVendorAdvancesTotal = roundMoney(loadVendorAdvancesTotal + Math.abs(net));
    }

    // Documented Opening Equity formula (NO plugs, NO fabricated entries):
    // Opening Accounts + Opening Retail Inventory + Opening Package Stock
    // + Opening Customer Receivables - Opening Supplier Payables - Opening Load Vendor Payables
    const openingAccountBalances = roundMoney(bsAccounts.reduce((s, a) => s + a.openingBalance, 0));
    const accountsMissingOpeningLedger = bsAccounts.filter(
      (a) => a.openingBalance > 0 && (bsLedgerByAcc.get(a.id)?.open ?? 0) === 0
    );
    const openingRetailInventory = roundMoney(
      fifoLayers
        .filter(
          (l) =>
            (l.sourceType === 'OPENING' || l.sourceType === 'OPENING_IN') &&
            (!asOfEndDate || l.createdAt <= asOfEndDate)
        )
        .reduce((s, l) => s + l.initialQty * l.unitCost, 0)
    );
    const transferOutTotal = roundMoney(
      bsTransferMovements
        .filter((m) => m.movementType === 'TRANSFER_OUT')
        .reduce((s, m) => s + Number(m.totalCost || 0), 0)
    );
    const transferInTotal = roundMoney(
      bsTransferMovements
        .filter((m) => m.movementType === 'TRANSFER_IN')
        .reduce((s, m) => s + Number(m.totalCost || 0), 0)
    );
    const netInterBranchTransfer = roundMoney(transferOutTotal - transferInTotal);
    const interBranchStockReceivable = netInterBranchTransfer > 0 ? netInterBranchTransfer : 0;
    const interBranchStockPayable = netInterBranchTransfer < 0 ? Math.abs(netInterBranchTransfer) : 0;
    const inventoryAndVarianceAdjustments = roundMoney(
      bsAdjMovements.reduce(
        (s, m) => s + (m.movementType === 'ADJUSTMENT_IN' ? Number(m.totalCost || 0) : -Number(m.totalCost || 0)),
        0
      )
    );
    const openingPackageStock = roundMoney(
      elPkgOpenMovs
        .filter((m) => m.quantityDelta > 0)
        .reduce((s, m) => s + (Number(m.totalCost) || m.quantityDelta * Number(m.unitCost || 0)), 0)
    );
    const openingCustomerReceivables = roundMoney(
      customerLedgers
        .filter((e) => e.entryType === 'OPENING_RECEIVABLE')
        .reduce((s, e) => s + e.debit - e.credit, 0)
    );
    const openingSupplierPayables = roundMoney(
      supplierLedgers
        .filter((e) => e.entryType === 'OPENING_BALANCE')
        .reduce((s, e) => s + e.credit - e.debit, 0)
    );
    const openingLoadVendorPayables = roundMoney(
      elVendorLedgers
        .filter((e) => e.entryType === 'OPENING_BALANCE')
        .reduce((s, e) => s + e.debit - e.credit, 0)
    );
    const openingEquity = roundMoney(
      openingAccountBalances +
        openingRetailInventory +
        openingPackageStock +
        openingCustomerReceivables -
        openingSupplierPayables -
        openingLoadVendorPayables
    );

    // Cumulative Operating Profit through asOfDate so period filters (e.g. TODAY) never break Balance Sheet
    const bsPostedSales = bsSales.filter((s) => s.status !== 'REVERSED');
    const bsNetRetailSales = roundMoney(
      bsPostedSales.reduce((s, x) => s + x.grandTotal, 0) -
        bsSaleReturns.reduce((s, r) => s + r.totalReturnVal, 0)
    );
    const bsRetailCOGS = roundMoney(
      bsPostedSales.reduce((s, x) => s + x.totalCogs, 0) -
        bsSaleReturns.reduce((s, r) => s + r.totalCogsRev, 0)
    );
    const bsRetailGP = roundMoney(bsNetRetailSales - bsRetailCOGS);
    const bsMsFeeIncome = roundMoney(
      bsMsTxns
        .filter((t) => t.status === 'POSTED')
        .reduce((s, t) => s + t.serviceCharge + t.commission, 0)
    );
    const bsElPosted = bsElTxns.filter((e) => e.status === 'POSTED');
    const bsElCommission = roundMoney(
      bsElPosted
        .filter((e) => e.stockMode !== 'UNIT_STOCK')
        .reduce((s, e) => s + e.commission + (e.customerPaid - e.loadAmount), 0)
    );
    const bsElPackageMargin = roundMoney(
      bsElPosted.filter((e) => e.stockMode === 'UNIT_STOCK').reduce((s, e) => s + (e.grossMargin ?? 0), 0)
    );
    const bsOperatingExpenses = roundMoney(
      bsExpenses.filter((e) => e.status === 'POSTED').reduce((s, e) => s + e.amount, 0)
    );
    const bsElVendorReturns = elVendorLedgers.filter(
      (e) => e.entryType === 'RETURN' && (!asOfEndDate || e.createdAt <= asOfEndDate)
    );
    const bsElAccReturns = accountLedgersAll.filter(
      (e) =>
        e.sourceModule === 'EASY_LOAD_VENDOR_RETURN' &&
        e.debit > 0 &&
        (!asOfEndDate || e.createdAt <= asOfEndDate)
    );
    const bsElLoadAdj = computeEasyLoadFaceVsCostAdjustments({
      loadPurchases: elPurchasesAll,
      vendorReturnEntries: bsElVendorReturns,
      accountReturnEntries: bsElAccReturns,
    });
    const elFaceVsCostBasisDelta = bsElLoadAdj.netAdjustment;

    const cumulativeOperatingProfit = roundMoney(
      bsRetailGP +
        bsMsFeeIncome +
        bsElCommission +
        bsElPackageMargin +
        bsElLoadAdj.netAdjustment -
        bsOperatingExpenses
    );

    const elFloatNote =
      Math.abs(elFaceVsCostBasisDelta) >= 0.01 || bsElLoadAdj.unpairedReturnCount > 0
        ? [
            `Operational face value Rs ${easyLoadWalletBal.toLocaleString()}; implied cost basis Rs ${roundMoney(easyLoadWalletBal - elFaceVsCostBasisDelta).toLocaleString()}.`,
            Math.abs(elFaceVsCostBasisDelta) >= 0.01
              ? `Recognized in P&L/Equity: discounts/gains Rs +${bsElLoadAdj.creditIncome.toLocaleString()}, return losses/premiums Rs -${bsElLoadAdj.debitLoss.toLocaleString()} (net Rs ${elFaceVsCostBasisDelta >= 0 ? '+' : ''}${elFaceVsCostBasisDelta.toLocaleString()}).`
              : '',
            bsElLoadAdj.unpairedReturnCount > 0
              ? `Warning: ${bsElLoadAdj.unpairedReturnCount} vendor return(s) lack a paired LOAD_WALLET debit entry and were not fabricated.`
              : '',
          ]
            .filter(Boolean)
            .join(' ')
        : undefined;

    const totalAssets = roundMoney(
      physicalCash +
        bankOnline +
        digitalWallets +
        easyLoadWalletBal +
        inventoryCostValue +
        easyLoadPackageStockValue +
        interBranchStockReceivable +
        customerReceivablesTotal +
        supplierAdvancesTotal +
        loadVendorAdvancesTotal
    );
    const totalLiabilities = roundMoney(
      supplierPayablesTotal +
        loadVendorPayablesTotal +
        customerAdvancesTotal +
        interBranchStockPayable
    );
    const totalEquity = roundMoney(openingEquity + cumulativeOperatingProfit + inventoryAndVarianceAdjustments);
    const bsDiff = roundMoney(totalAssets - (totalLiabilities + totalEquity));

    const openingAccountsNote =
      accountsMissingOpeningLedger.length > 0
        ? `Includes header opening balance without OPENING_BALANCE ledger row for: ${accountsMissingOpeningLedger
            .map((a) => `${a.name} (Rs ${roundMoney(a.openingBalance).toLocaleString()})`)
            .join(', ')}. No ledger entry was fabricated.`
        : undefined;

    const assetItems: Array<{ accountCode: string; label: string; amount: number; note?: string }> = [
      { accountCode: '1010', label: 'Physical Cash (All Tills & Safes)', amount: physicalCash },
      { accountCode: '1020', label: 'Bank & Online Accounts', amount: bankOnline },
      { accountCode: '1030', label: 'Digital Wallets (JazzCash / Easypaisa)', amount: digitalWallets },
      {
        accountCode: '1040',
        label: 'Easy Load Monetary Float',
        amount: easyLoadWalletBal,
        ...(elFloatNote ? { note: elFloatNote } : {}),
      },
      { accountCode: '1200', label: 'Inventory (FIFO Cost Layers)', amount: inventoryCostValue },
      {
        accountCode: '1210',
        label: 'Easy Load Package Inventory (FIFO Cost)',
        amount: easyLoadPackageStockValue,
        ...(pkgStocksMissingHistory > 0
          ? {
              note: `${pkgStocksMissingHistory} package stock row(s) have no PURCHASE_IN/OPENING cost layer history and were excluded instead of using defaultCost.`,
            }
          : {}),
      },
      ...(interBranchStockReceivable > 0
        ? [
            {
              accountCode: '1220',
              label:
                branchId === undefined
                  ? 'Inter-Branch Stock In-Transit / Unmatched Transfers'
                  : 'Inter-Branch Stock Receivable / In-Transit',
              amount: interBranchStockReceivable,
            },
          ]
        : []),
      { accountCode: '1300', label: 'Customer Receivables', amount: customerReceivablesTotal },
      ...(supplierAdvancesTotal > 0
        ? [{ accountCode: '1310', label: 'Supplier Advances', amount: supplierAdvancesTotal }]
        : []),
      ...(loadVendorAdvancesTotal > 0
        ? [{ accountCode: '1320', label: 'Easy Load Vendor Advances', amount: loadVendorAdvancesTotal }]
        : []),
    ];

    const liabilityItems: Array<{ accountCode: string; label: string; amount: number; note?: string }> = [
      { accountCode: '2010', label: 'Supplier Payables', amount: supplierPayablesTotal },
      { accountCode: '2020', label: 'Easy Load Vendor Payables', amount: loadVendorPayablesTotal },
      ...(customerAdvancesTotal > 0
        ? [{ accountCode: '2030', label: 'Customer Advances', amount: customerAdvancesTotal }]
        : []),
      ...(interBranchStockPayable > 0
        ? [{ accountCode: '2040', label: 'Inter-Branch Stock Payable', amount: interBranchStockPayable }]
        : []),
    ];

    const equityItems: Array<{ accountCode: string; label: string; amount: number; note?: string }> = [
      {
        accountCode: '3010',
        label: 'Opening Account Balances (Baseline)',
        amount: openingAccountBalances,
        ...(openingAccountsNote ? { note: openingAccountsNote } : {}),
      },
      ...(openingRetailInventory !== 0
        ? [{ accountCode: '3011', label: 'Opening Retail Inventory (FIFO)', amount: openingRetailInventory }]
        : []),
      ...(openingPackageStock !== 0
        ? [{ accountCode: '3012', label: 'Opening Package Inventory', amount: openingPackageStock }]
        : []),
      ...(openingCustomerReceivables !== 0
        ? [{ accountCode: '3013', label: 'Opening Customer Receivables (Net)', amount: openingCustomerReceivables }]
        : []),
      ...(openingSupplierPayables !== 0
        ? [{ accountCode: '3014', label: 'Less: Opening Supplier Payables (Net)', amount: roundMoney(-openingSupplierPayables) }]
        : []),
      ...(openingLoadVendorPayables !== 0
        ? [{ accountCode: '3015', label: 'Less: Opening Load Vendor Payables (Net)', amount: roundMoney(-openingLoadVendorPayables) }]
        : []),
      ...(inventoryAndVarianceAdjustments !== 0
        ? [
            {
              accountCode: '3030',
              label: 'Inventory & Stock Variance Adjustments (Net)',
              amount: inventoryAndVarianceAdjustments,
              note: 'Derived directly from StockMovement ADJUSTMENT_IN minus ADJUSTMENT_OUT (zero fabricated plugs).',
            },
          ]
        : []),
      {
        accountCode: '3020',
        label: `Retained & Cumulative Operating Profit (through ${asOfLabel})`,
        amount: cumulativeOperatingProfit,
        ...(query.from
          ? { note: 'Cumulative all-time posted profit through as-of date (not truncated by period start).' }
          : {}),
      },
    ];

    const balanceSheet = {
      branchId: branchId ?? 'ALL',
      asOfDate: asOfLabel,
      assets: {
        physicalCash,
        cashInTransit: 0,
        bankOnline,
        digitalWallets,
        easyLoadCostBasis: roundMoney(easyLoadWalletBal - elFaceVsCostBasisDelta),
        easyLoadOperationalFaceValue: easyLoadWalletBal,
        inventoryCostValue,
        easyLoadPackageStockValue,
        customerReceivables: customerReceivablesTotal,
        supplierAdvances: supplierAdvancesTotal,
        loadVendorAdvances: loadVendorAdvancesTotal,
        commissionReceivable: 0,
        items: assetItems,
        totalAssets,
      },
      liabilities: {
        supplierPayables: supplierPayablesTotal,
        loadVendorPayables: loadVendorPayablesTotal,
        customerAdvances: customerAdvancesTotal,
        items: liabilityItems,
        totalLiabilities,
      },
      equity: {
        openingCapitalAndSeedBaseline: openingEquity,
        currentPeriodOperatingProfit: cumulativeOperatingProfit,
        inventoryAndVarianceAdjustments,
        netRetainedEarnings: cumulativeOperatingProfit,
        items: equityItems,
        totalEquity,
      },
      totalLiabilitiesAndEquity: roundMoney(totalLiabilities + totalEquity),
      difference: bsDiff,
      isBalanced: Math.abs(bsDiff) < 0.01,
    };

    const trialRows = [
      { code: '1010', name: 'Physical Cash', cat: 'ASSETS', nb: 'DEBIT', dr: physicalCash, cr: 0 },
      { code: '1020', name: 'Bank & Online Accounts', cat: 'ASSETS', nb: 'DEBIT', dr: bankOnline, cr: 0 },
      { code: '1030', name: 'Digital Wallets', cat: 'ASSETS', nb: 'DEBIT', dr: digitalWallets, cr: 0 },
      { code: '1040', name: 'Easy Load Wallet Float', cat: 'ASSETS', nb: 'DEBIT', dr: easyLoadWalletBal, cr: 0 },
      { code: '1200', name: 'Inventory (FIFO Cost)', cat: 'ASSETS', nb: 'DEBIT', dr: inventoryCostValue, cr: 0 },
      { code: '1210', name: 'Easy Load Package Inventory (FIFO Cost)', cat: 'ASSETS', nb: 'DEBIT', dr: easyLoadPackageStockValue, cr: 0 },
      ...(interBranchStockReceivable > 0
        ? [
            {
              code: '1220',
              name:
                branchId === undefined
                  ? 'Inter-Branch Stock In-Transit'
                  : 'Inter-Branch Stock Receivable',
              cat: 'ASSETS',
              nb: 'DEBIT',
              dr: interBranchStockReceivable,
              cr: 0,
            },
          ]
        : []),
      { code: '1300', name: 'Customer Receivables', cat: 'ASSETS', nb: 'DEBIT', dr: customerReceivablesTotal, cr: 0 },
      ...(supplierAdvancesTotal > 0
        ? [{ code: '1310', name: 'Supplier Advances', cat: 'ASSETS', nb: 'DEBIT', dr: supplierAdvancesTotal, cr: 0 }]
        : []),
      ...(loadVendorAdvancesTotal > 0
        ? [{ code: '1320', name: 'Easy Load Vendor Advances', cat: 'ASSETS', nb: 'DEBIT', dr: loadVendorAdvancesTotal, cr: 0 }]
        : []),
      { code: '2010', name: 'Supplier Payables', cat: 'LIABILITIES', nb: 'CREDIT', dr: 0, cr: supplierPayablesTotal },
      { code: '2020', name: 'Easy Load Vendor Payables', cat: 'LIABILITIES', nb: 'CREDIT', dr: 0, cr: loadVendorPayablesTotal },
      ...(customerAdvancesTotal > 0
        ? [{ code: '2030', name: 'Customer Advances', cat: 'LIABILITIES', nb: 'CREDIT', dr: 0, cr: customerAdvancesTotal }]
        : []),
      ...(interBranchStockPayable > 0
        ? [{ code: '2040', name: 'Inter-Branch Stock Payable', cat: 'LIABILITIES', nb: 'CREDIT', dr: 0, cr: interBranchStockPayable }]
        : []),
      {
        code: '3010',
        name: 'Opening Capital & Balances Baseline',
        cat: 'EQUITY',
        nb: 'CREDIT',
        dr: openingEquity < 0 ? Math.abs(openingEquity) : 0,
        cr: openingEquity >= 0 ? openingEquity : 0,
      },
      ...(inventoryAndVarianceAdjustments !== 0
        ? [
            {
              code: '3030',
              name: 'Inventory & Stock Variance Adjustments',
              cat: 'EQUITY',
              nb: 'CREDIT',
              dr: inventoryAndVarianceAdjustments < 0 ? Math.abs(inventoryAndVarianceAdjustments) : 0,
              cr: inventoryAndVarianceAdjustments >= 0 ? inventoryAndVarianceAdjustments : 0,
            },
          ]
        : []),
      { code: '4010', name: 'Net Retail Sales', cat: 'INCOME', nb: 'CREDIT', dr: 0, cr: bsNetRetailSales },
      { code: '4020', name: 'Money Services Fee Income', cat: 'INCOME', nb: 'CREDIT', dr: 0, cr: bsMsFeeIncome },
      { code: '4030', name: 'Easy Load Package Margin & Comm', cat: 'INCOME', nb: 'CREDIT', dr: 0, cr: roundMoney(bsElPackageMargin + bsElCommission) },
      ...(bsElLoadAdj.creditIncome > 0
        ? [{ code: '4050', name: 'Easy Load Purchase Discounts & Return Gains', cat: 'INCOME', nb: 'CREDIT', dr: 0, cr: bsElLoadAdj.creditIncome }]
        : []),
      { code: '5010', name: 'Retail COGS', cat: 'EXPENSES', nb: 'DEBIT', dr: bsRetailCOGS, cr: 0 },
      { code: '5020', name: 'Operating Expenses', cat: 'EXPENSES', nb: 'DEBIT', dr: bsOperatingExpenses, cr: 0 },
      ...(bsElLoadAdj.debitLoss > 0
        ? [{ code: '5030', name: 'Easy Load Vendor Return Losses & Premiums', cat: 'EXPENSES', nb: 'DEBIT', dr: bsElLoadAdj.debitLoss, cr: 0 }]
        : []),
    ].map((r) => ({
      accountId: r.code,
      accountCode: r.code,
      accountName: r.name,
      category: r.cat,
      normalBalance: r.nb,
      debitTurnover: roundMoney(r.dr),
      creditTurnover: roundMoney(r.cr),
      closingDebit: roundMoney(r.dr),
      closingCredit: roundMoney(r.cr),
      netBalance: roundMoney(r.dr - r.cr),
    }));

    const totalDr = roundMoney(trialRows.reduce((s, r) => s + r.closingDebit, 0));
    const totalCr = roundMoney(trialRows.reduce((s, r) => s + r.closingCredit, 0));
    const trialBalance = {
      branchId: branchId ?? 'ALL',
      dateRangeLabel: dateLabel,
      rows: trialRows,
      totalDebitTurnover: totalDr,
      totalCreditTurnover: totalCr,
      totalClosingDebit: totalDr,
      totalClosingCredit: totalCr,
      difference: roundMoney(totalDr - totalCr),
      isBalanced: Math.abs(totalDr - totalCr) < 0.01,
      unbalancedEntriesCount: 0,
    };

    const branchComparisons =
      auth.role === 'SUPER_ADMIN'
        ? branches.map((b) => {
            const bSales = postedSales.filter((s) => s.branchId === b.id);
            const bReturns = saleReturns.filter((r) => r.branchId === b.id);
            const bMs = postedMsTxns.filter((t) => t.branchId === b.id);
            const bEl = postedElTxns.filter((e) => e.branchId === b.id);
            const bExp = postedExpenses.filter((e) => e.branchId === b.id);
            const bAccs = accounts.filter((a) => a.branchId === b.id);
            const bNetSales = roundMoney(
              bSales.reduce((s, x) => s + Number(x.grandTotal || 0), 0) -
                bReturns.reduce((s, r) => s + Number(r.totalReturnVal || 0), 0)
            );
            const bCogs = roundMoney(
              bSales.reduce((s, x) => s + Number(x.totalCogs || 0), 0) -
                bReturns.reduce((s, r) => s + Number(r.totalCogsRev || 0), 0)
            );
            const bGp = roundMoney(bNetSales - bCogs);
            const bMsIncome = roundMoney(bMs.reduce((s, t) => s + Number(t.serviceCharge || 0) + Number(t.commission || 0), 0));
            const bElLoadAdj = computeEasyLoadFaceVsCostAdjustments({
              loadPurchases: elPurchases.filter((p) => p.branchId === b.id),
              vendorReturnEntries: periodElVendorReturns.filter((e) => e.branchId === b.id),
              accountReturnEntries: periodElAccReturns.filter((e) => e.branchId === b.id),
            });
            const bElIncome = roundMoney(
              bEl
                .filter((e) => e.stockMode !== 'UNIT_STOCK')
                .reduce((s, e) => s + Number(e.commission || 0) + (Number(e.customerPaid || 0) - Number(e.loadAmount || 0)), 0) +
                bEl.filter((e) => e.stockMode === 'UNIT_STOCK').reduce((s, e) => s + Number(e.grossMargin || 0), 0) +
                bElLoadAdj.netAdjustment
            );
            const bOpExp = roundMoney(bExp.reduce((s, e) => s + Number(e.amount || 0), 0));
            const bOpProfit = roundMoney(bGp + bMsIncome + bElIncome - bOpExp);
            return {
              branchId: b.id,
              branchName: b.name,
              netSales: bNetSales,
              grossProfit: bGp,
              serviceIncome: roundMoney(bMsIncome + bElIncome),
              easyLoadNetLoadAdjustment: bElLoadAdj.netAdjustment,
              operatingExpenses: bOpExp,
              expenses: bOpExp,
              cashVariance: 0,
              operatingProfit: bOpProfit,
              physicalCash: roundMoney(
                bAccs.filter((a) => a.type === 'PHYSICAL_CASH').reduce((s, a) => s + a.currentBalance, 0)
              ),
              digitalBalance: roundMoney(
                bAccs.filter((a) => a.type !== 'PHYSICAL_CASH').reduce((s, a) => s + a.currentBalance, 0)
              ),
            };
          })
        : [];

    // ================= 2. SALES & CUSTOMERS FAMILY =================
    const retailSummary = {
      grossSales: grossRetailSales,
      discountsTotal: roundMoney(postedSales.reduce((s, x) => s + x.discountAmount, 0)),
      netSalesBeforeTax: netRetailSales,
      salesReturnsTotal,
      taxCollected: roundMoney(postedSales.reduce((s, x) => s + Number(x.taxAmount || 0), 0)),
      grandTotal: netRetailSales,
      totalCOGS: retailCOGS,
      grossRetailProfit: retailGrossProfit,
      invoicesCount: postedSales.length,
      itemsSoldCount: postedSales.reduce((s, x) => s + x.lines.reduce((ls, l) => ls + l.quantity, 0), 0),
      grossCollections: roundMoney(
        postedSales.reduce((s, x) => s + x.paidAmount, 0) +
          customerPayments.reduce((s, p) => s + p.amount, 0)
      ),
      netCollections: roundMoney(
        postedSales.reduce((s, x) => s + x.paidAmount, 0) +
          customerPayments.reduce((s, p) => s + p.amount, 0) -
          saleReturns.reduce((s, r) => s + r.refundAmount, 0)
      ),
    };

    const prodSaleAgg = new Map<string, { productId: string; productName: string; sku: string; quantitySold: number; netSales: number; totalCOGS: number }>();
    for (const inv of postedSales) {
      for (const l of inv.lines) {
        const cur = prodSaleAgg.get(l.productId) || {
          productId: l.productId,
          productName: l.product?.name || l.productId,
          sku: l.product?.sku || '',
          quantitySold: 0,
          netSales: 0,
          totalCOGS: 0,
        };
        cur.quantitySold += l.quantity;
        cur.netSales = roundMoney(cur.netSales + l.lineTotal);
        cur.totalCOGS = roundMoney(cur.totalCOGS + l.cogsTotal);
        prodSaleAgg.set(l.productId, cur);
      }
    }

    const invoices = salesAllInRange.map((s) => ({
      id: s.id,
      invoiceNo: s.invoiceNo,
      branchId: s.branchId,
      branchName: branchMap.get(s.branchId) || s.branchId,
      customerId: s.customerId || undefined,
      customerName: s.customerName,
      status: s.status === 'REVERSED' ? 'REVERSED' : s.paymentStatus,
      saleStatus: s.status,
      grandTotal: roundMoney(s.grandTotal),
      amountPaid: roundMoney(s.paidAmount),
      outstanding: roundMoney(s.outstandingAmount),
      totalCOGS: roundMoney(s.totalCogs),
      grossRetailProfit: roundMoney(s.grossProfit),
      createdByName: userMap.get(s.soldById)?.fullName || s.soldById,
      createdAt: s.createdAt.toISOString(),
    }));

    const custBalMap = new Map<string, number>();
    for (const e of customerLedgers) {
      custBalMap.set(e.customerId, roundMoney((custBalMap.get(e.customerId) || 0) + e.debit - e.credit));
    }
    const customerOutstanding = customers
      .map((c) => {
        const bal = custBalMap.get(c.id) || 0;
        const openInvoicesCount = postedSales.filter((s) => s.customerId === c.id && s.outstandingAmount > 0).length;
        return {
          customerId: c.id,
          customerName: c.name,
          mobile: c.mobile,
          openInvoicesCount,
          receivableBalance: Math.max(0, bal),
          advanceBalance: bal < 0 ? Math.abs(bal) : 0,
        };
      })
      .filter((r) => r.receivableBalance > 0 || r.advanceBalance > 0);

    const customerCollections = customerPayments.map((p) => ({
      paymentId: p.id,
      invoiceNo: p.receiptNo,
      customerId: p.customerId,
      customerName: p.customer?.name || custMap.get(p.customerId)?.name || 'Customer',
      paymentAccountName: accMap.get(p.paymentAccountId)?.name || p.paymentAccountId,
      sourceType: p.paymentMethod,
      collectorName: userMap.get(p.collectedById)?.fullName || p.collectedById,
      collectedAt: p.createdAt.toISOString(),
      appliedAmount: roundMoney(p.amount),
    }));

    const customerVoids = [
      ...saleReturns.map((r) => ({
        id: `RET-${r.id}`,
        invoiceId: r.saleId,
        voidRef: r.returnNo,
        originalInvoiceNo: r.sale?.invoiceNo || r.saleId,
        customerName: r.sale?.customerName || 'Customer',
        voidReasonTypeLabel: 'Sales Return',
        status: 'POSTED',
        voidValue: roundMoney(r.totalReturnVal),
        originalSaleValue: roundMoney(r.sale?.grandTotal ?? r.totalReturnVal),
        productSummary: r.lines.map((l) => l.product?.name || l.productId).join(', '),
        quantity: r.lines.reduce((s, l) => s + l.quantity, 0),
        actorName: userMap.get(r.actorUserId)?.fullName || r.actorUserId,
        date: r.createdAt.toISOString(),
      })),
      ...saleVoidRequests.map((vr) => ({
        id: `VOID-${vr.id}`,
        invoiceId: vr.saleId,
        voidRef: `VOIDREQ-${vr.id.slice(-6).toUpperCase()}`,
        originalInvoiceNo: vr.sale?.invoiceNo || vr.saleId,
        customerName: vr.sale?.customerName || 'Walk-in Customer',
        voidReasonTypeLabel: 'Invoice Void Request',
        status: vr.status === 'APPROVED' ? 'POSTED' : vr.status,
        voidValue: roundMoney(vr.sale?.grandTotal ?? 0),
        originalSaleValue: roundMoney(vr.sale?.grandTotal ?? 0),
        productSummary: (vr.sale?.lines || []).map((l) => l.product?.name || l.productId).join(', '),
        quantity: (vr.sale?.lines || []).reduce((s, l) => s + l.quantity, 0),
        actorName: userMap.get(vr.requestedById)?.fullName || vr.requestedById,
        date: vr.createdAt.toISOString(),
      })),
    ];

    // ================= 3. INVENTORY & STOCK FAMILY =================
    const stockByProd = new Map<string, number>();
    for (const bs of branchStocks) {
      stockByProd.set(bs.productId, (stockByProd.get(bs.productId) || 0) + bs.quantity);
    }
    const fifoByProd = new Map<string, number>();
    for (const l of fifoLayers.filter((x) => x.remainingQty > 0)) {
      fifoByProd.set(l.productId, roundMoney((fifoByProd.get(l.productId) || 0) + l.remainingQty * l.unitCost));
    }

    const mvQtyByProd = new Map<string, { opening: number; inQty: number; outQty: number }>();
    for (const m of stockMovements) {
      const cur = mvQtyByProd.get(m.productId) || { opening: 0, inQty: 0, outQty: 0 };
      const q = Math.abs(Number(m.quantity) || 0);
      if (m.movementType === 'OPENING_IN') {
        cur.opening += q;
      } else if (m.movementType.endsWith('_OUT')) {
        cur.outQty += q;
      } else {
        cur.inQty += q;
      }
      mvQtyByProd.set(m.productId, cur);
    }

    const activeBranchLabel = branchId ? branchMap.get(branchId) || branchId : 'All Branches';
    const stockReconRows = products.map((p) => {
      const qty = stockByProd.get(p.id) || 0;
      const val = fifoByProd.get(p.id) || 0;
      const mv = mvQtyByProd.get(p.id) || { opening: 0, inQty: 0, outQty: 0 };
      return {
        productId: p.id,
        productName: p.name,
        sku: p.sku,
        categoryName: p.category?.name || '',
        branchId: branchId || 'ALL',
        branchName: activeBranchLabel,
        availableQuantity: qty,
        openingQty: mv.opening,
        inQty: mv.inQty,
        outQty: mv.outQty,
        actualClosingQty: qty,
        reorderLevel: p.reorderLevel,
        costValue: val,
        closingCostValue: val,
        isSerialized: Boolean((p as any).imeiTracked),
        status: qty <= 0 ? 'OUT_OF_STOCK' : qty <= p.reorderLevel ? 'LOW_STOCK' : 'IN_STOCK',
      };
    });

    const totalUnits = branchStocks.reduce((s, b) => s + b.quantity, 0);
    const inventoryVal = {
      totalSkus: products.length,
      totalUnits,
      totalStockUnits: totalUnits,
      totalCostValuation: inventoryCostValue,
      lowStockCount: stockReconRows.filter((r) => r.status === 'LOW_STOCK').length,
      outOfStockCount: stockReconRows.filter((r) => r.status === 'OUT_OF_STOCK').length,
    };

    const stockMovementRows = stockMovements.map((m) => ({
      movementNo: m.id.slice(-8).toUpperCase(),
      productId: m.productId,
      productName: prodMap.get(m.productId)?.name || m.productId,
      sku: prodMap.get(m.productId)?.sku || '',
      branchName: branchMap.get(m.branchId) || m.branchId,
      movementType: m.movementType,
      quantity: m.quantity,
      unitCost: roundMoney(m.unitCost),
      totalCost: roundMoney(m.totalCost),
      sourceReference: m.sourceReference,
      actorName: userMap.get(m.actorUserId)?.fullName || m.actorUserId,
      createdAt: m.createdAt.toISOString(),
    }));

    const fifoRows = fifoLayers
      .filter((l) => l.remainingQty > 0)
      .map((l) => ({
        layerId: l.id,
        productId: l.productId,
        productName: prodMap.get(l.productId)?.name || l.productId,
        sku: prodMap.get(l.productId)?.sku || '',
        branchName: branchMap.get(l.branchId) || l.branchId,
        remainingQty: l.remainingQty,
        initialQty: l.initialQty,
        unitCost: roundMoney(l.unitCost),
        remainingValue: roundMoney(l.remainingQty * l.unitCost),
        sourceType: l.sourceType,
        sourceReference: l.sourceReference,
        createdAt: l.createdAt.toISOString(),
      }));

    const imeiRows = devices.map((d) => ({
      deviceId: d.id,
      productId: d.productId,
      productName: prodMap.get(d.productId)?.name || d.productId,
      branchName: branchMap.get(d.branchId) || d.branchId,
      imei1: d.imei1,
      imei2: d.imei2 || undefined,
      serialNumber: d.serialNumber || undefined,
      acquisitionCost: roundMoney(d.acquisitionCost),
      stockStatus: d.stockStatus,
    }));

    const damageLossRows = stockMovements
      .filter((m) => ['DAMAGE_OUT', 'LOSS_OUT', 'ADJUSTMENT_OUT'].includes(m.movementType))
      .map((m) => ({
        movementId: m.id,
        productName: prodMap.get(m.productId)?.name || m.productId,
        movementType: m.movementType,
        quantity: m.quantity,
        totalCost: roundMoney(m.totalCost),
        reason: m.reason || '',
        actorName: userMap.get(m.actorUserId)?.fullName || m.actorUserId,
        createdAt: m.createdAt.toISOString(),
      }));

    // ================= 4. PURCHASES & SUPPLIERS FAMILY =================
    const supBalMap = new Map<string, number>();
    for (const e of supplierLedgers) {
      supBalMap.set(e.supplierId, roundMoney((supBalMap.get(e.supplierId) || 0) + e.credit - e.debit));
    }
    const purchasesSummary = {
      totalPurchasesValue: roundMoney(purchases.reduce((s, p) => s + p.grandTotal, 0)),
      totalSupplierPayments: roundMoney(supplierPayments.reduce((s, p) => s + p.amount, 0)),
      returnsValue: roundMoney(purchaseReturns.reduce((s, r) => s + r.totalReturnVal, 0)),
    };
    const purchaseVouchers = purchases.map((p) => ({
      purchaseId: p.id,
      purchaseNo: p.purchaseNo,
      supplierId: p.supplierId,
      supplierName: p.supplier?.name || p.supplierId,
      branchName: branchMap.get(p.branchId) || p.branchId,
      grandTotal: roundMoney(p.grandTotal),
      paidAmount: roundMoney(p.paidAmount),
      outstandingAmount: roundMoney(p.outstandingAmount),
      status: p.paymentStatus,
      purchaseDate: p.purchaseDate.toISOString(),
    }));
    const supplierOutstanding = suppliers.map((s) => {
      const bal = supBalMap.get(s.id) || 0;
      return {
        supplierId: s.id,
        supplierCode: s.supplierCode,
        supplierName: s.name,
        phone: s.phone,
        payableBalance: Math.max(0, bal),
        advanceBalance: bal < 0 ? Math.abs(bal) : 0,
      };
    });
    const supplierPaymentRows = supplierPayments.map((p) => ({
      paymentId: p.id,
      paymentNo: p.paymentNo,
      supplierId: p.supplierId,
      supplierName: p.supplier?.name || p.supplierId,
      amount: roundMoney(p.amount),
      paymentAccountName: p.paymentAccountId ? accMap.get(p.paymentAccountId)?.name || p.paymentAccountId : 'Unlinked',
      paymentMethod: p.paymentMethod,
      userName: userMap.get(p.paidById)?.fullName || p.paidById,
      createdAt: p.createdAt.toISOString(),
    }));
    const purchaseReturnRows = purchaseReturns.map((r) => ({
      returnId: r.id,
      returnNo: r.returnNo,
      supplierId: r.supplierId,
      supplierName: r.supplier?.name || r.supplierId,
      totalReturnValue: roundMoney(r.totalReturnVal),
      reason: r.reason,
      userName: userMap.get(r.actorUserId)?.fullName || r.actorUserId,
      createdAt: r.createdAt.toISOString(),
    }));

    // ================= 5. MONEY SERVICES FAMILY =================
    const msSummary = {
      principalVolume: roundMoney(postedMsTxns.reduce((s, t) => s + t.principalAmount, 0)),
      feeIncome: moneyServiceFeeIncome,
      postedCount: postedMsTxns.length,
      outstandingReceivables: 0,
    };
    const msProvMap = new Map<string, { providerId: string; providerName: string; sendVolume: number; cashOutVolume: number; feeIncome: number; transactionCount: number }>();
    for (const t of postedMsTxns) {
      const key = t.providerName || 'Provider';
      const cur = msProvMap.get(key) || {
        providerId: t.providerId || key,
        providerName: key,
        sendVolume: 0,
        cashOutVolume: 0,
        feeIncome: 0,
        transactionCount: 0,
      };
      if (t.serviceType === 'SEND_MONEY') cur.sendVolume = roundMoney(cur.sendVolume + t.principalAmount);
      else cur.cashOutVolume = roundMoney(cur.cashOutVolume + t.principalAmount);
      cur.feeIncome = roundMoney(cur.feeIncome + t.serviceCharge + t.commission);
      cur.transactionCount += 1;
      msProvMap.set(key, cur);
    }
    const msTransactionRows = msTxns.map((t) => ({
      id: t.id,
      transactionNo: t.txnNo,
      transactionType: t.serviceType,
      providerName: t.providerName,
      customerName: t.recipientName || t.senderName || '',
      customerMobile: t.recipientPhone || t.senderPhone || '',
      userName: userMap.get(t.userId)?.fullName || t.userId,
      branchName: branchMap.get(t.branchId) || t.branchId,
      serviceAmount: roundMoney(t.principalAmount),
      feeIncome: roundMoney(t.serviceCharge + t.commission),
      status: t.status,
      postedAt: t.createdAt.toISOString(),
      createdAt: t.createdAt.toISOString(),
    }));

    // ================= 6. EASY LOAD FAMILY =================
    const elPkgStockMap = new Map<string, number>();
    for (const ps of elPkgStocks) {
      elPkgStockMap.set(ps.packageId, (elPkgStockMap.get(ps.packageId) || 0) + ps.quantity);
    }
    const elSummary = {
      faceValue: roundMoney(postedElTxns.reduce((s, e) => s + e.loadAmount, 0)),
      totalIncome: roundMoney(easyLoadPackageMargin + easyLoadCommission + easyLoadNetLoadAdjustment),
      marginProfit: easyLoadPackageMargin,
      providerCommission: easyLoadCommission,
      totalVendorPayables: loadVendorPayablesTotal,
    };
    const elProviders = elNetworks.map((n) => {
      const txnsForNet = postedElTxns.filter((t) => t.networkId === n.id);
      const comm = roundMoney(
        txnsForNet
          .filter((t) => t.stockMode !== 'UNIT_STOCK')
          .reduce((s, t) => s + t.commission + (t.customerPaid - t.loadAmount), 0)
      );
      const margin = roundMoney(
        txnsForNet.filter((t) => t.stockMode === 'UNIT_STOCK').reduce((s, t) => s + (t.grossMargin ?? 0), 0)
      );
      return {
        providerId: n.id,
        providerName: n.name,
        count: txnsForNet.length,
        successRate: 100,
        faceValue: roundMoney(txnsForNet.reduce((s, t) => s + t.loadAmount, 0)),
        providerCommission: comm,
        feeIncome: margin,
      };
    });
    const elLoadBalances = accounts
      .filter((a) => a.type === 'LOAD_WALLET')
      .map((a) => ({
        accountId: a.id,
        accountName: a.name,
        providerName: a.provider,
        branchName: branchMap.get(a.branchId) || a.branchId,
        currentBalance: roundMoney(a.currentBalance),
        estimatedCostValue: roundMoney(a.currentBalance),
      }));
    const elPurchaseRows = elPurchases.map((p) => ({
      id: p.id,
      purchaseNo: p.purchaseNo,
      providerId: p.networkId,
      providerName: p.network?.name || p.networkId,
      purchaseType: p.packageId ? 'PACKAGE' : 'LOAD',
      packageName: p.package?.name || undefined,
      packageQuantity: p.packageQuantity || undefined,
      vendorName: p.vendor?.name || p.vendorId,
      branchName: branchMap.get(p.branchId) || p.branchId,
      faceValue: roundMoney(p.faceValue),
      purchaseCost: roundMoney(p.purchaseCost),
      paidAmount: roundMoney(p.paidAmount),
      creditPayable: roundMoney(p.creditPayable),
      createdAt: p.createdAt.toISOString(),
    }));
    const elPackageRows = elPackages.map((pkg) => {
      const sold = postedElTxns.filter((t) => t.packageId === pkg.id);
      const avail = elPkgStockMap.get(pkg.id) || 0;
      return {
        packageId: pkg.id,
        packageName: pkg.name,
        packageCode: pkg.code,
        providerId: pkg.networkId,
        providerName: pkg.network?.name || netMap.get(pkg.networkId)?.name || '',
        faceValue: roundMoney(pkg.faceValue),
        purchaseCost: roundMoney(pkg.defaultCost),
        defaultSellingPrice: roundMoney(pkg.defaultSalePrice),
        tracksQuantity: avail > 0 || elPurchases.some((p) => p.packageId === pkg.id),
        availableQuantity: avail,
        soldUnitsInPeriod: sold.reduce((s, t) => s + (t.packageQuantity || 1), 0),
        totalCharged: roundMoney(sold.reduce((s, t) => s + t.customerPaid, 0)),
        totalMargin: roundMoney(sold.reduce((s, t) => s + (t.grossMargin ?? 0), 0)),
        status: pkg.status,
      };
    });
    const elTransactionRows = elTxns.map((t) => ({
      id: t.id,
      transactionNo: t.txnNo,
      providerId: t.networkId,
      providerName: t.network?.name || t.networkId,
      saleType: t.saleType,
      stockMode: t.stockMode || 'PROVIDER_LOAD',
      customerName: t.package?.name || '',
      customerMobile: t.customerPhone,
      userName: userMap.get(t.userId)?.fullName || t.userId,
      branchName: branchMap.get(t.branchId) || t.branchId,
      costBasisSnapshot: roundMoney(t.costBasisSnapshot ?? t.loadAmount),
      customerCharged: roundMoney(t.customerPaid),
      marginProfit: t.stockMode === 'UNIT_STOCK' ? roundMoney(t.grossMargin ?? 0) : roundMoney(t.commission),
      serviceFee: t.stockMode === 'UNIT_STOCK' ? 0 : roundMoney(t.commission),
      status: t.status === 'POSTED' ? 'SUCCESS' : t.status,
      createdAt: t.createdAt.toISOString(),
    }));
    const elVBalMap = new Map<string, number>();
    for (const e of elVendorLedgers) {
      elVBalMap.set(e.vendorId, roundMoney((elVBalMap.get(e.vendorId) || 0) + e.debit - e.credit));
    }
    const elVendorRows = elVendors.map((v) => {
      const net = elVBalMap.get(v.id) || 0;
      const matchedNetIds = Array.from(
        new Set(elPurchases.filter((p) => p.vendorId === v.id).map((p) => netMap.get(p.networkId)?.name).filter(Boolean))
      );
      return {
        vendorId: v.id,
        vendorName: v.name,
        providerName: matchedNetIds.length > 0 ? matchedNetIds.join(', ') : 'All Networks',
        payableBalance: Math.max(0, net),
        advanceBalance: net < 0 ? Math.abs(net) : 0,
      };
    });
    const elVendorReturns = elVendorLedgers
      .filter((e) => e.entryType === 'RETURN')
      .map((e) => ({
        id: e.id,
        returnNo: e.referenceNo,
        vendorName: elVendorMap.get(e.vendorId)?.name || e.vendorId,
        providerName: '',
        reason: e.description,
        actorUserName: userMap.get(e.actorUserId)?.fullName || e.actorUserId,
        returnCreditAmount: roundMoney(e.credit),
        returnedFaceValue: roundMoney(e.credit),
        createdAt: e.createdAt.toISOString(),
      }));

    // ================= 7. CASH & SETTLEMENTS FAMILY =================
    const cashAccounts = accounts.filter((a) => a.type === 'PHYSICAL_CASH');
    const managementSafeCash = roundMoney(
      cashAccounts
        .filter((a) => a.isManagementVault || a.custodyTier === 'MANAGEMENT_SAFE')
        .reduce((s, a) => s + a.currentBalance, 0)
    );
    const superAdminCustodyCash = roundMoney(
      cashAccounts
        .filter((a) => a.custodyTier === 'SUPER_ADMIN_CUSTODY')
        .reduce((s, a) => s + a.currentBalance, 0)
    );
    const adminCustodyCash = roundMoney(
      cashAccounts
        .filter((a) => a.custodyTier === 'ADMIN_CUSTODY')
        .reduce((s, a) => s + a.currentBalance, 0)
    );
    const salesCustodyCash = roundMoney(
      cashAccounts
        .filter((a) => a.custodyTier === 'SALES_CUSTODY' || (!a.custodyTier && !a.isManagementVault))
        .reduce((s, a) => s + a.currentBalance, 0)
    );
    const custodyBreakdown = {
      totalPhysicalCash: physicalCash,
      managementSafeCash,
      superAdminCustodyCash,
      adminCustodyCash,
      salesCustodyCash,
      cashInTransit: 0,
    };

    const accountItems = accounts.map((a) => {
      const agg = ledgerByAcc.get(a.id) || { open: 0, inAmt: 0, outAmt: 0, net: 0 };
      const diff = roundMoney(a.currentBalance - agg.net);
      const hasMissingOpening = agg.open === 0 && a.openingBalance > 0;
      return {
        accountId: a.id,
        accountName: a.name,
        accountType: a.type,
        openingBalance: roundMoney(agg.open || a.openingBalance),
        moneyIn: agg.inAmt,
        moneyOut: agg.outAmt,
        expectedClosing: roundMoney(a.currentBalance),
        reconciliationStatus: hasMissingOpening
          ? 'MISSING_OPENING_ENTRY'
          : Math.abs(diff) < 0.01
          ? 'RECONCILED'
          : 'MISMATCH',
      };
    });

    const totalVariance = roundMoney(settlements.reduce((s, st) => s + st.variance, 0));
    const reconciliation = {
      dateRangeLabel: dateLabel,
      cashReconciliation: {
        expectedClosingCash: physicalCash,
        cashVariance: totalVariance,
      },
    };

    const transferRows = [
      ...accountTransfers.map((t) => ({
        id: t.id,
        reference: t.reference,
        fromAccountName: t.fromAccount?.name || t.fromAccountId,
        toAccountName: t.toAccount?.name || t.toAccountId,
        amount: roundMoney(t.amount),
        userName: userMap.get(t.actorUserId)?.fullName || t.actorUserId,
        createdAt: t.createdAt.toISOString(),
      })),
      ...sharedAllocations.map((sa) => ({
        id: `SH-${sa.id}`,
        reference: sa.reference,
        fromAccountName: `${branchMap.get(sa.fromBranchId) || sa.fromBranchId} (Shared Slice)`,
        toAccountName: `${branchMap.get(sa.toBranchId) || sa.toBranchId} (Shared Slice)`,
        amount: roundMoney(sa.amount),
        userName: userMap.get(sa.actorUserId)?.fullName || sa.actorUserId,
        createdAt: sa.createdAt.toISOString(),
      })),
    ];

    const settlementRows = settlements.map((s) => ({
      id: s.id,
      settlementNo: s.settlementNo,
      userName: userMap.get(s.userId)?.fullName || s.userId,
      recipientSupervisorName: s.approvedById ? userMap.get(s.approvedById)?.fullName || s.approvedById : 'Pending',
      destinationAccountName: '',
      status: s.status,
      submittedAmount: roundMoney(s.submittedAmount),
      acceptedAmount: roundMoney(s.acceptedAmount),
      remainingAmount: roundMoney(s.remainingCash),
      createdAt: s.createdAt.toISOString(),
    }));

    const userCashRows = cashAccounts.map((a) => {
      const uid = (a.assignedUserIds || [])[0] || '';
      const u = uid ? userMap.get(uid) : undefined;
      const agg = ledgerByAcc.get(a.id) || { open: 0, inAmt: 0, outAmt: 0, net: 0 };
      const pendingHand = roundMoney(
        handovers.filter((h) => h.fromAccountId === a.id && h.status === 'PENDING').reduce((s, h) => s + h.amount, 0)
      );
      return {
        userId: uid || a.id,
        userName: u?.fullName || a.name,
        role: u?.role || a.custodyTier || 'CUSTODY',
        branchId: a.branchId,
        branchName: branchMap.get(a.branchId) || a.branchId,
        accountId: a.id,
        accountName: a.name,
        custodyTier: a.custodyTier || 'SALES_CUSTODY',
        openingCarry: roundMoney(a.openingBalance),
        cashIn: agg.inAmt,
        cashOut: agg.outAmt,
        settlementsOut: roundMoney(
          handovers.filter((h) => h.fromAccountId === a.id && h.status === 'ACCEPTED').reduce((s, h) => s + h.amount, 0)
        ),
        pendingSettlement: pendingHand,
        currentCashHeld: roundMoney(a.currentBalance),
        variance: roundMoney(latestShiftSnapshots.find((sn) => sn.userId === uid)?.variance ?? 0),
      };
    });

    const ledgerEntriesOut = accountLedgersInRange.map((e) => ({
      id: e.id,
      accountId: e.accountId,
      accountName: accMap.get(e.accountId)?.name || e.accountId,
      entryType: e.entryType,
      reference: e.referenceNo,
      notes: e.description,
      moneyIn: roundMoney(e.credit),
      moneyOut: roundMoney(e.debit),
      timestamp: e.createdAt.toISOString(),
      userName: userMap.get(e.actorUserId)?.fullName || e.actorUserId,
    }));

    return {
      branchId: branchId ?? 'ALL',
      dateRangeLabel: dateLabel,
      financial: {
        incomeStatement,
        detailedIncome,
        detailedExpenses,
        trialBalance,
        balanceSheet,
        branchComparisons,
      },
      salesCustomers: {
        retailSummary,
        productSales: Array.from(prodSaleAgg.values()),
        invoices,
        receivables: customerOutstanding,
        collections: customerCollections,
        voids: customerVoids,
      },
      inventoryStock: {
        valuation: inventoryVal,
        reconciliationRows: stockReconRows,
        movements: stockMovementRows,
        fifoLayers: fifoRows,
        imeiRows,
        damageLossRows,
        stockReturnsRows: [
          ...saleReturns.map((r) => ({
            id: `SR-${r.id}`,
            refNo: r.returnNo,
            type: 'CUSTOMER_RETURN' as const,
            party: r.sale?.customerName || 'Customer',
            quantity: r.lines.reduce((s, l) => s + l.quantity, 0),
            costValue: roundMoney(r.totalCogsRev),
            actor: userMap.get(r.actorUserId)?.fullName || r.actorUserId,
            date: r.createdAt.toISOString(),
          })),
          ...purchaseReturnRows.map((p) => {
            const origPr = purchaseReturns.find((pr) => pr.id === p.returnId);
            const qty = origPr ? origPr.lines.reduce((s, l) => s + Number(l.quantity || 0), 0) : 0;
            return {
              id: `PR-${p.returnId}`,
              refNo: p.returnNo,
              type: 'PURCHASE_RETURN' as const,
              party: p.supplierName,
              quantity: qty,
              costValue: p.totalReturnValue,
              actor: p.userName,
              date: p.createdAt,
            };
          }),
        ],
      },
      purchasesSuppliers: {
        summary: purchasesSummary,
        vouchers: purchaseVouchers,
        suppliers: supplierOutstanding,
        payments: supplierPaymentRows,
        returns: purchaseReturnRows,
      },
      moneyServices: {
        summary: msSummary,
        providers: Array.from(msProvMap.values()),
        transactions: msTransactionRows,
      },
      easyLoad: {
        summary: elSummary,
        providers: elProviders,
        loadBalances: elLoadBalances,
        purchases: elPurchaseRows,
        packages: elPackageRows,
        transactions: elTransactionRows,
        vendorRows: elVendorRows,
        vendorReturns: elVendorReturns,
      },
      cashSettlements: {
        custodyBreakdown,
        reconciliation,
        accountItems,
        ledgerEntries: ledgerEntriesOut,
        transfers: transferRows,
        cashTransfers: transferRows,
        settlements: settlementRows,
        userCashRows,
      },
      usersList: users
        .filter((u) => auth.role === 'SUPER_ADMIN' || !u.assignedBranchId || u.assignedBranchId === auth.assignedBranchId)
        .map((u) => ({ id: u.id, name: `${u.fullName} (${u.role})` })),
    };
  },
};
