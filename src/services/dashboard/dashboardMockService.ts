/**
 * Centralized Dashboard Service (V2 Batch 3)
 * Aggregates all 24 canonical KPIs, attention queues, and today's operational activity
 * strictly from canonical transactional/reporting services.
 * Super Admin ('ALL') always aggregates branch-by-branch: Company = Sum(branch).
 */

import { DashboardCanonicalKpis, DateRangeFilter } from '../../types/reports';
import { inventoryAlertService } from '../inventory/inventoryAlertService';
import { supplierLedgerMockService } from '../purchases/supplierLedgerMockService';
import { purchaseMockService } from '../purchases/purchaseMockService';
import { supplierMockService } from '../purchases/supplierMockService';
import { customerLedgerMockService } from '../customer/customerLedgerMockService';
import { salesMockService } from '../sales/salesMockService';
import { paymentAccountMockService } from '../account/paymentAccountMockService';
import { interBranchCashTransferMockService } from '../account/interBranchCashTransferMockService';
import { shiftMockService } from '../shift/shiftMockService';
import { settlementMockService } from '../settlement/settlementMockService';
import { expenseMockService } from '../expense/expenseMockService';
import { moneyServiceMockService } from '../moneyService/moneyServiceMockService';
import { moneyServiceDraftService } from '../moneyService/moneyServiceDraftService';
import { easyLoadMockService } from '../easyLoad/easyLoadMockService';
import { moneyServiceReversalRequestMockService } from '../moneyService/moneyServiceReversalRequestMockService';
import { salesReversalMockService } from '../sales/salesReversalMockService';
import { loadVendorLedgerMockService } from '../easyLoad/loadVendorLedgerMockService';
import { loadAccountMockService } from '../easyLoad/loadAccountMockService';
import { branchMockService } from '../branch/branchMockService';
import { purchaseReturnMockService } from '../purchases/purchaseReturnMockService';
import { supplierPaymentMockService } from '../purchases/supplierPaymentMockService';
import { salesReturnMockService } from '../sales/salesReturnMockService';
import { inventoryStockService } from '../inventory/inventoryStockService';
import { scannerDraftService } from '../scanner/scannerDraftService';
import { reportDateRangeService } from '../reports/reportDateRangeService';
import { financialReportService } from '../reports/financialReportService';
import { salesReportService } from '../reports/salesReportService';
import { inventoryReportService } from '../reports/inventoryReportService';
import { dailyReconciliationService } from '../reports/dailyReconciliationService';
import {
  accountReportService,
  IndependentReconciliationCounts,
  RoleCustodySummary,
} from '../reports/accountReportService';
import { roundMoney } from '../../utils/financial';

export interface DashboardMetricCard {
  id: string;
  title: string;
  amount: number;
  isCount?: boolean;
  countLabel?: string;
  label: string;
  category: string;
  pill: string;
  tab: string;
}

export interface AttentionItem {
  id: string;
  label: string;
  count: number;
  statusText: string;
  isWarning: boolean;
  tab: string;
}

export interface TodayActivityItem {
  id: string;
  title: string;
  amount: number;
  count: number;
  unit: string;
  isCount?: boolean;
  tab: string;
}

export interface DashboardData {
  kpis: DashboardCanonicalKpis;
  summaryCards: DashboardMetricCard[];
  attentionItems: AttentionItem[];
  todayActivity: TodayActivityItem[];
  roleCustody: RoleCustodySummary;
}

class DashboardMockService {
  private listeners: Set<() => void> = new Set();

  constructor() {
    const subs = [
      paymentAccountMockService,
      interBranchCashTransferMockService,
      shiftMockService,
      settlementMockService,
      salesMockService,
      salesReturnMockService,
      salesReversalMockService,
      purchaseMockService,
      purchaseReturnMockService,
      supplierPaymentMockService,
      expenseMockService,
      moneyServiceMockService,
      moneyServiceReversalRequestMockService,
      moneyServiceDraftService,
      easyLoadMockService,
      loadVendorLedgerMockService,
      loadAccountMockService,
      inventoryStockService,
      scannerDraftService,
    ];
    for (const svc of subs) {
      try {
        svc.subscribe(() => this.notify());
      } catch {
        // ignore
      }
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  notify(): void {
    this.listeners.forEach((listener) => {
      try {
        listener();
      } catch {
        // safe
      }
    });
  }

  private computeBranchSnapshot(
    branchId: string,
    todayRange: DateRangeFilter,
    independentCounts?: IndependentReconciliationCounts
  ) {
    const incomeStmt = financialReportService.getIncomeStatement(branchId, todayRange);
    const retail = salesReportService.getRetailSummary(branchId, todayRange);
    const invVal = inventoryReportService.getValuationSummary(branchId);
    const recon = dailyReconciliationService.getReconciliation(
      branchId,
      todayRange,
      independentCounts
    );
    const custody = paymentAccountMockService.getPhysicalCashCustodyBreakdown(branchId);
    const accounts = paymentAccountMockService.getAccounts(branchId);
    const branchAccountIds = new Set(accounts.map((a) => a.id));

    const bankOnlineBalances = roundMoney(
      accounts
        .filter((a) => a.type === 'BANK' || a.type === 'ONLINE_ACCOUNT')
        .reduce((s, a) => s + (Number(a.currentBalance) || 0), 0)
    );
    const jazzCashBalance = roundMoney(
      accounts
        .filter((a) => a.type === 'JAZZCASH')
        .reduce((s, a) => s + (Number(a.currentBalance) || 0), 0)
    );
    const easypaisaBalance = roundMoney(
      accounts
        .filter((a) => a.type === 'EASYPAISA')
        .reduce((s, a) => s + (Number(a.currentBalance) || 0), 0)
    );
    const loadWalletFloat = roundMoney(
      accounts
        .filter((a) => a.type === 'LOAD_WALLET')
        .reduce((s, a) => s + (Number(a.currentBalance) || 0), 0)
    );

    const totalCustomerReceivables = roundMoney(
      customerLedgerMockService.getBranchCustomerReceivables(branchId)
    );
    const totalSupplierPayables = roundMoney(
      supplierLedgerMockService.getTotalOutstandingPayable(branchId)
    );
    const totalSupplierAdvances = roundMoney(
      supplierLedgerMockService.getTotalAdvances(branchId)
    );
    const easyLoadVendorPayables = roundMoney(
      loadVendorLedgerMockService.getTotalVendorPayables(branchId)
    );
    const easyLoadVendorAdvances = roundMoney(
      loadVendorLedgerMockService.getTotalVendorAdvances(branchId)
    );

    const lowStockItems = inventoryAlertService.getLowStockItems(branchId);
    const outOfStockItems = inventoryAlertService.getOutOfStockItems(branchId);
    const activeShiftsCount = shiftMockService
      .getShifts(branchId)
      .filter((s) => s.status === 'ACTIVE').length;

    const pendingSettlementsList = settlementMockService.getPendingSettlements(branchId);
    const pendingSettlementsCount = pendingSettlementsList.length;
    const pendingSettlementsAmount = roundMoney(
      pendingSettlementsList.reduce(
        (sum, s) => sum + (s.submittedAmount || 0),
        0
      )
    );

    const msReversals =
      moneyServiceReversalRequestMockService.getPendingRequests(branchId).length;
    const salesReversals = salesReversalMockService
      .getRequests(branchId)
      .filter((r) => r.status === 'PENDING').length;
    const pendingReversalsCount = msReversals + salesReversals;

    // Activity Counts & Volumes Today (local business day)
    const todayPurchases = purchaseMockService
      .getPurchases(branchId)
      .filter(
        (p) =>
          p.status !== 'REVERSED' &&
          p.status !== 'DRAFT' &&
          reportDateRangeService.isWithinRange(p.purchaseDate, todayRange)
      );
    const purchasesAmount = roundMoney(
      todayPurchases.reduce((s, p) => s + (p.grandTotal || 0), 0)
    );
    const purchasesCount = todayPurchases.length;

    const msTxns = moneyServiceMockService
      .getTransactions(branchId)
      .filter(
        (t) =>
          t.status === 'POSTED' &&
          reportDateRangeService.isWithinRange(t.postedAt || t.createdAt, todayRange)
      );
    const moneyServicesPrincipal = roundMoney(
      msTxns.reduce((s, t) => s + (t.serviceAmount || 0), 0)
    );

    const elTxns = easyLoadMockService
      .getTransactions(branchId)
      .filter(
        (t) =>
          t.status === 'SUCCESS' &&
          reportDateRangeService.isWithinRange(t.postedAt || t.createdAt, todayRange)
      );
    const easyLoadFaceValue = roundMoney(
      elTxns.reduce((s, t) => s + (t.faceValue || 0), 0)
    );

    const expPostedCount = expenseMockService
      .getExpenses(branchId)
      .filter(
        (e) =>
          e.status === 'POSTED' &&
          reportDateRangeService.isWithinRange(e.postedAt || e.createdAt, todayRange)
      ).length;

    const aiDraftsPending = moneyServiceDraftService
      .getAllDrafts()
      .filter(
        (d) =>
          d.source === 'AI_RECEIPT' &&
          d.status === 'DRAFT' &&
          (!d.sourceAccountId || branchAccountIds.has(d.sourceAccountId))
      ).length;

    return {
      incomeStmt,
      retail,
      invVal,
      recon,
      custody,
      bankOnlineBalances,
      jazzCashBalance,
      easypaisaBalance,
      loadWalletFloat,
      totalCustomerReceivables,
      totalSupplierPayables,
      totalSupplierAdvances,
      easyLoadVendorPayables,
      easyLoadVendorAdvances,
      lowStockCount: lowStockItems.length,
      outOfStockCount: outOfStockItems.length,
      activeShiftsCount,
      pendingSettlementsCount,
      pendingSettlementsAmount,
      pendingReversalsCount,
      purchasesAmount,
      purchasesCount,
      moneyServicesPrincipal,
      moneyServicesCount: msTxns.length,
      easyLoadFaceValue,
      easyLoadCount: elTxns.length,
      expPostedCount,
      aiDraftsPending,
    };
  }

  getDashboardData(
    branchId: string | 'ALL',
    independentCounts?: IndependentReconciliationCounts
  ): DashboardData {
    const isAll = branchId === 'ALL';
    const todayRange = reportDateRangeService.getDateRange('TODAY');

    const branchIds = isAll
      ? branchMockService.getBranches().map((b) => b.id)
      : [branchId];

    const snaps = branchIds.map((bId) =>
      this.computeBranchSnapshot(bId, todayRange, independentCounts)
    );

    const sumNum = (fn: (s: (typeof snaps)[number]) => number) =>
      roundMoney(snaps.reduce((acc, s) => acc + fn(s), 0));

    const companyTransit = isAll
      ? interBranchCashTransferMockService.getInTransitSummary('ALL')
      : interBranchCashTransferMockService.getInTransitSummary(branchId);
    const branchAvailableTotal = roundMoney(
      sumNum((s) => s.custody.branchAvailableCash)
    );
    const totalPhysicalCashWithTransit = isAll
      ? roundMoney(branchAvailableTotal + companyTransit.totalInTransit)
      : branchAvailableTotal;

    const kpis: DashboardCanonicalKpis = {
      todayNetRetailSales: sumNum((s) => s.incomeStmt.netRetailSales),
      todayCollections: sumNum((s) => s.retail.netCollections),
      todayGrossCollections: sumNum((s) => s.retail.grossCollections),
      todayCollectionsLabel: 'Net Collections',
      todayRetailGrossProfit: sumNum((s) => s.incomeStmt.retailGrossProfit),
      todayOperatingProfit: sumNum((s) => s.incomeStmt.operatingProfit),
      todayOperatingExpenses: sumNum((s) => s.incomeStmt.operatingExpenses),
      moneyServiceFeeIncome: sumNum((s) => s.incomeStmt.moneyServiceFeeIncome),
      easyLoadIncome: sumNum(
        (s) =>
          s.incomeStmt.easyLoadServiceFeeIncome +
          s.incomeStmt.providerCommissionIncome
      ),
      totalCustomerReceivables: sumNum((s) => s.totalCustomerReceivables),
      totalSupplierPayables: sumNum((s) => s.totalSupplierPayables),
      easyLoadVendorPayables: sumNum((s) => s.easyLoadVendorPayables),
      easyLoadVendorAdvances: sumNum((s) => s.easyLoadVendorAdvances),
      totalPhysicalCash: totalPhysicalCashWithTransit,
      branchAvailableCash: branchAvailableTotal,
      managementSafeCash: sumNum((s) => s.custody.managementSafeCash),
      superAdminCustody: sumNum((s) => s.custody.superAdminCustodyCash),
      adminCustody: sumNum((s) => s.custody.adminCustodyCash),
      salesCustody: sumNum((s) => s.custody.salesCustodyCash),
      cashInTransit: companyTransit.totalInTransit,
      cashInTransitInbound: companyTransit.inboundToBranch,
      cashInTransitOutbound: companyTransit.outboundFromBranch,
      bankOnlineBalances: sumNum((s) => s.bankOnlineBalances),
      jazzCashBalance: sumNum((s) => s.jazzCashBalance),
      easypaisaBalance: sumNum((s) => s.easypaisaBalance),
      loadWalletFloat: sumNum((s) => s.loadWalletFloat),
      fifoInventoryCostValue: sumNum((s) => s.invVal.totalCostValuation),
      lowStockCount: snaps.reduce((acc, s) => acc + s.lowStockCount, 0),
      activeShiftsCount: snaps.reduce((acc, s) => acc + s.activeShiftsCount, 0),
      pendingSettlementsCount: snaps.reduce(
        (acc, s) => acc + s.pendingSettlementsCount,
        0
      ),
      pendingReversalsCount: snaps.reduce(
        (acc, s) => acc + s.pendingReversalsCount,
        0
      ),
      cashVariance: sumNum((s) => s.recon.cashReconciliation.cashVariance),
    };

    const todaySalesCount = snaps.reduce((acc, s) => acc + s.retail.invoicesCount, 0);
    const outOfStockCount = snaps.reduce((acc, s) => acc + s.outOfStockCount, 0);
    const pendingSettlementsAmount = sumNum((s) => s.pendingSettlementsAmount);
    const purchasesAmount = sumNum((s) => s.purchasesAmount);
    const purchasesCount = snaps.reduce((acc, s) => acc + s.purchasesCount, 0);
    const moneyServicesPrincipal = sumNum((s) => s.moneyServicesPrincipal);
    const moneyServicesCount = snaps.reduce(
      (acc, s) => acc + s.moneyServicesCount,
      0
    );
    const easyLoadFaceValue = sumNum((s) => s.easyLoadFaceValue);
    const easyLoadCount = snaps.reduce((acc, s) => acc + s.easyLoadCount, 0);
    const expPostedCount = snaps.reduce((acc, s) => acc + s.expPostedCount, 0);
    const aiDraftsPending = snaps.reduce((acc, s) => acc + s.aiDraftsPending, 0);

    const suppliers = supplierMockService.getSuppliers(true);
    const suppliersWithPayable = suppliers.filter((sup) =>
      branchIds.some(
        (bId) => supplierLedgerMockService.getSupplierBalance(sup.id, bId) > 0
      )
    );

    const summaryCards: DashboardMetricCard[] = [
      {
        id: 'today-sales',
        title: 'Today Net Retail Sales',
        amount: kpis.todayNetRetailSales,
        label: isAll ? 'Consolidated all branches (excl. tax)' : 'Branch net sales (excl. tax)',
        category: 'sales',
        pill: 'Net Sales',
        tab: 'reports',
      },
      {
        id: 'today-collections',
        title: 'Today Net Collections',
        amount: kpis.todayCollections,
        label: `Gross Rs ${kpis.todayGrossCollections.toLocaleString()} (cash & AR payments)`,
        category: 'sales',
        pill: 'Collections',
        tab: 'customers',
      },
      {
        id: 'today-gross-profit',
        title: 'Retail Gross Profit',
        amount: kpis.todayRetailGrossProfit,
        label: 'Net Retail Sales minus FIFO/IMEI COGS',
        category: 'profit',
        pill: 'Retail Margin',
        tab: 'reports',
      },
      {
        id: 'today-operating-profit',
        title: 'Today Operating Profit',
        amount: kpis.todayOperatingProfit,
        label: 'Retail GP + Service Fees & Commission - Expenses',
        category: 'profit',
        pill: 'Net Operating',
        tab: 'reports',
      },
      {
        id: 'expected-cash',
        title: isAll ? 'Total Physical Cash' : 'Branch Available Cash',
        amount: kpis.totalPhysicalCash,
        label: isAll
          ? `Safe Rs ${kpis.managementSafeCash.toLocaleString()} | In Transit Rs ${(kpis.cashInTransit || 0).toLocaleString()}`
          : `Safe Rs ${kpis.managementSafeCash.toLocaleString()} | Till Rs ${kpis.salesCustody.toLocaleString()}`,
        category: 'cash',
        pill: isAll ? 'Company Cash' : 'Branch Cash',
        tab: 'cash-control',
      },
      {
        id: 'jazzcash-balance',
        title: 'JazzCash Balance',
        amount: kpis.jazzCashBalance,
        label: isAll ? 'Consolidated JazzCash wallet' : 'Branch JazzCash wallet',
        category: 'wallet',
        pill: 'Wallet',
        tab: 'money-services',
      },
      {
        id: 'easypaisa-balance',
        title: 'Easypaisa Balance',
        amount: kpis.easypaisaBalance,
        label: isAll ? 'Consolidated Easypaisa wallet' : 'Branch Easypaisa wallet',
        category: 'wallet',
        pill: 'Wallet',
        tab: 'money-services',
      },
      {
        id: 'load-balance',
        title: 'Load Wallet Float',
        amount: kpis.loadWalletFloat,
        label: isAll ? 'All branches telecom float' : 'Branch telco float',
        category: 'telecom',
        pill: 'Float',
        tab: 'easy-load',
      },
      {
        id: 'bank-online-balance',
        title: 'Bank / Online Balances',
        amount: kpis.bankOnlineBalances,
        label: 'Non-cash treasury & bank deposits',
        category: 'bank',
        pill: 'Treasury',
        tab: 'accounts',
      },
      {
        id: 'expenses',
        title: 'Today Operating Expenses',
        amount: kpis.todayOperatingExpenses,
        label: isAll ? 'All branches expenses' : 'Today operating expenses',
        category: 'expense',
        pill: 'Vouchers',
        tab: 'expenses',
      },
      {
        id: 'customer-receivables',
        title: 'Customer Receivables',
        amount: kpis.totalCustomerReceivables,
        label: 'Open invoice & ledger dues',
        category: 'receivables',
        pill: 'Debtors',
        tab: 'customers',
      },
      {
        id: 'supplier-payable',
        title: 'Supplier Payables',
        amount: kpis.totalSupplierPayables,
        label: isAll ? 'Consolidated vendor creditors' : 'Branch vendor creditors',
        category: 'purchases',
        pill: 'Creditors',
        tab: 'purchases',
      },
      {
        id: 'easy-load-vendor-payable',
        title: 'Easy Load Vendor Payable',
        amount: kpis.easyLoadVendorPayables || 0,
        label: `Easy Load Income Today: Rs ${kpis.easyLoadIncome.toLocaleString()}`,
        category: 'telecom',
        pill: 'Load Vendors',
        tab: 'easy-load',
      },
      {
        id: 'service-charge-income',
        title: 'Service Charge Income',
        amount: roundMoney(kpis.moneyServiceFeeIncome + kpis.easyLoadIncome),
        label: `MS Rs ${kpis.moneyServiceFeeIncome.toLocaleString()} | Load Rs ${kpis.easyLoadIncome.toLocaleString()}`,
        category: 'profit',
        pill: 'Services',
        tab: 'money-services',
      },
      {
        id: 'inventory-value',
        title: 'FIFO + IMEI Inventory',
        amount: kpis.fifoInventoryCostValue,
        label: 'Exact specific device + FIFO cost layers',
        category: 'inventory',
        pill: 'Stock Cost',
        tab: 'inventory',
      },
      {
        id: 'active-shifts',
        title: 'Active Shifts',
        amount: kpis.activeShiftsCount,
        isCount: true,
        countLabel: 'Counters',
        label: isAll
          ? `${kpis.activeShiftsCount} open across branches`
          : `${kpis.activeShiftsCount} active in branch`,
        category: 'shifts',
        pill: kpis.activeShiftsCount > 0 ? 'Online' : 'Closed',
        tab: 'shifts',
      },
    ];

    const attentionItems: AttentionItem[] = [
      {
        id: 'low-stock',
        label: 'Low Stock',
        count: kpis.lowStockCount,
        statusText:
          kpis.lowStockCount > 0
            ? `${kpis.lowStockCount} products below reorder point`
            : 'All items stocked',
        isWarning: kpis.lowStockCount > 0,
        tab: 'inventory',
      },
      {
        id: 'out-of-stock',
        label: 'Out of Stock',
        count: outOfStockCount,
        statusText:
          outOfStockCount > 0
            ? `${outOfStockCount} SKUs completely out`
            : 'No critical stock-outs',
        isWarning: outOfStockCount > 0,
        tab: 'inventory',
      },
      {
        id: 'pending-settlements',
        label: 'Pending Settlements',
        count: kpis.pendingSettlementsCount,
        statusText:
          kpis.pendingSettlementsCount > 0
            ? `${kpis.pendingSettlementsCount} till handovers awaiting safe deposit (Rs ${pendingSettlementsAmount.toLocaleString()})`
            : 'Up to Date (Rs 0)',
        isWarning: kpis.pendingSettlementsCount > 0,
        tab: 'settlements',
      },
      {
        id: 'ai-receipt',
        label: 'AI Receipt Review',
        count: aiDraftsPending,
        statusText:
          aiDraftsPending > 0
            ? `${aiDraftsPending} AI scanned drafts pending confirmation`
            : 'No unverified vouchers',
        isWarning: aiDraftsPending > 0,
        tab: 'audit',
      },
      {
        id: 'shift-variance',
        label: 'Cash / Shift Variance',
        count: Math.abs(kpis.cashVariance) > 0.01 ? 1 : 0,
        statusText:
          Math.abs(kpis.cashVariance) > 0.01
            ? `Variance detected: Rs ${kpis.cashVariance.toLocaleString()}`
            : 'Balanced (Rs 0 difference)',
        isWarning: Math.abs(kpis.cashVariance) > 0.01,
        tab: 'shifts',
      },
      {
        id: 'pending-reversals',
        label: 'Pending Reversals',
        count: kpis.pendingReversalsCount,
        statusText:
          kpis.pendingReversalsCount > 0
            ? `${kpis.pendingReversalsCount} request(s) awaiting supervisor review`
            : '0 requests awaiting sign-off',
        isWarning: kpis.pendingReversalsCount > 0,
        tab: 'audit',
      },
      {
        id: 'supplier-outstanding',
        label: 'Supplier Outstanding',
        count: suppliersWithPayable.length,
        statusText:
          suppliersWithPayable.length > 0
            ? `${suppliersWithPayable.length} vendors with open credit (Rs ${kpis.totalSupplierPayables.toLocaleString()})`
            : 'All vendor balances settled',
        isWarning: kpis.totalSupplierPayables > 0,
        tab: 'purchases',
      },
    ];

    const todayActivity: TodayActivityItem[] = [
      {
        id: 'sales',
        title: 'Net Retail Sales',
        amount: kpis.todayNetRetailSales,
        count: todaySalesCount,
        unit: 'invoices',
        tab: 'sales',
      },
      {
        id: 'money-services',
        title: 'Money Services (Fee / Vol)',
        amount: kpis.moneyServiceFeeIncome,
        count: moneyServicesCount,
        unit: `txns (Vol Rs ${moneyServicesPrincipal.toLocaleString()})`,
        tab: 'money-services',
      },
      {
        id: 'easy-load',
        title: 'Easy Load (Income / Face)',
        amount: kpis.easyLoadIncome,
        count: easyLoadCount,
        unit: `loads (Face Rs ${easyLoadFaceValue.toLocaleString()})`,
        tab: 'easy-load',
      },
      {
        id: 'purchases',
        title: 'Purchases',
        amount: purchasesAmount,
        count: purchasesCount,
        unit: 'vouchers',
        tab: 'purchases',
      },
      {
        id: 'expenses',
        title: 'Operating Expenses',
        amount: kpis.todayOperatingExpenses,
        count: expPostedCount,
        unit: 'vouchers',
        tab: 'expenses',
      },
      {
        id: 'reversals',
        title: 'Pending Reversals',
        amount: kpis.pendingReversalsCount,
        count: kpis.pendingReversalsCount,
        unit: 'pending',
        isCount: true,
        tab: 'audit',
      },
    ];

    const roleCustody = accountReportService.getRoleCustodySummary(branchId);

    return {
      kpis,
      summaryCards,
      attentionItems,
      todayActivity,
      roleCustody,
    };
  }
}

export const dashboardMockService = new DashboardMockService();
