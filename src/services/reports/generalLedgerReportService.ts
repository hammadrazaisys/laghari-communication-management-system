/**
 * General Ledger, Trial Balance, Balance Sheet, Cash Book & User Cash Read Service
 * Laghari Communication Management System
 *
 * Strictly read-only analytics consuming canonical domain services and the
 * deterministic Accounting Projection Layer. Zero duplicate posting logic.
 */

import {
  BalanceSheetReport,
  CashBookEntryRow,
  CashBookReport,
  DetailedExpenseLine,
  DetailedIncomeLine,
  TrialBalanceReport,
  TrialBalanceRow,
  UserCashOverviewRow,
} from '../../types/accounting';
import { DateRangeFilter } from '../../types/reports';
import { accountingAccountService } from '../accounting/accountingAccountService';
import { accountingProjectionService } from '../accounting/accountingProjectionService';
import { paymentAccountMockService } from '../account/paymentAccountMockService';
import { accountLedgerMockService } from '../account/accountLedgerMockService';
import { accountReportService } from './accountReportService';
import { branchMockService } from '../branch/branchMockService';
import { inventoryReportService } from './inventoryReportService';
import { financialReportService } from './financialReportService';
import { customerLedgerMockService } from '../customer/customerLedgerMockService';
import { supplierLedgerMockService } from '../purchases/supplierLedgerMockService';
import { loadAccountMockService } from '../easyLoad/loadAccountMockService';
import { loadPackageMockService } from '../easyLoad/loadPackageMockService';
import { loadVendorLedgerMockService } from '../easyLoad/loadVendorLedgerMockService';
import { easyLoadMockService } from '../easyLoad/easyLoadMockService';
import { expenseMockService } from '../expense/expenseMockService';
import { stockMovementMockService } from '../inventory/stockMovementMockService';
import { salesReturnMockService } from '../sales/salesReturnMockService';
import { branchStockTransferMockService } from '../inventory/branchStockTransferMockService';
import { interBranchCashTransferMockService } from '../account/interBranchCashTransferMockService';
import { salesReportService } from './salesReportService';
import { reportDateRangeService } from './reportDateRangeService';
import { getLocalBusinessDayRange } from '../../utils/dateRange';

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

class GeneralLedgerReportService {
  private readonly bootSeedOffsetByBranch = new Map<string, number>();

  constructor() {
    this.recomputeBootSeedBaseline();
  }

  /**
   * Computes deterministic boot seed baseline offset ONCE after initial fixture hydration.
   * For clean APK startup (0 branches / 0 transactions), offset map remains empty (= 0).
   */
  recomputeBootSeedBaseline(): void {
    this.bootSeedOffsetByBranch.clear();
    const asOf = reportDateRangeService.getDateRange('TODAY').endDate;
    for (const branch of branchMockService.getBranches()) {
      const bootReport = this.computeBranchBalanceSheet(branch.id, asOf, true);
      const bootOpenTx = this.computeDeterministicOpeningTransactions(branch.id);
      const seedOffset = roundMoney(
        bootReport.equity.openingCapitalAndSeedBaseline - bootOpenTx
      );
      this.bootSeedOffsetByBranch.set(branch.id, seedOffset);
    }
  }

  private computeDeterministicOpeningTransactions(branchId: string): number {
    const loadOpenCostByAcc = loadAccountMockService.getOpeningLoadCostMap(branchId);
    const accOpen = accountLedgerMockService
      .getAllEntries()
      .filter((e) => e.branchId === branchId && e.type === 'OPENING_BALANCE')
      .reduce((s, e) => {
        const acc = paymentAccountMockService.getAccountById(e.accountId);
        if (acc?.type === 'LOAD_WALLET' && loadOpenCostByAcc.has(e.accountId)) {
          return s + (loadOpenCostByAcc.get(e.accountId) || 0);
        }
        return s + (e.moneyIn - e.moneyOut);
      }, 0);

    const pkgOpen = loadPackageMockService.getOpeningPackageInventoryCostValue(branchId);

    const stockOpen = stockMovementMockService
      .getAllMovements()
      .filter(
        (m) =>
          m.status === 'POSTED' &&
          m.branchId === branchId &&
          m.movementType === 'OPENING_STOCK_IN'
      )
      .reduce(
        (s, m) => s + (m.totalCostSnapshot ?? roundMoney(Math.abs(m.quantity) * m.unitCostSnapshot)),
        0
      );

    const custOpen = customerLedgerMockService
      .getAllEntries()
      .filter((e) => e.branchId === branchId && e.entryType === 'OPENING_RECEIVABLE')
      .reduce((s, e) => s + e.debit - e.credit, 0);

    const supOpen = supplierLedgerMockService
      .getAllEntries()
      .filter((e) => e.branchId === branchId && e.entryType === 'OPENING_BALANCE')
      .reduce((s, e) => s + (e.credit - e.debit), 0);

    const loadVendorOpen = loadVendorLedgerMockService
      .getEntries(branchId)
      .filter((e) => e.entryType === 'OPENING_BALANCE')
      .reduce((s, e) => s + (e.credit - e.debit), 0);

    return roundMoney(accOpen + stockOpen + pkgOpen + custOpen - supOpen - loadVendorOpen);
  }

  /**
   * Trial Balance computed directly from projected balanced Journal Entries.
   * Always reconciles Total Debits === Total Credits (zero forced plugs).
   */
  getTrialBalance(
    branchId: string | 'ALL' = 'ALL',
    range?: DateRangeFilter,
    userId?: string
  ): TrialBalanceReport {
    const accounts = accountingAccountService.getAccounts('ALL', true);
    const entries = accountingProjectionService.getJournalEntries(branchId, range, {
      includeOpeningBaselines: !range,
      userId,
    });

    const totals = new Map<string, { debit: number; credit: number }>();
    for (const acc of accounts) {
      totals.set(acc.id, { debit: 0, credit: 0 });
    }

    let unbalancedEntriesCount = 0;
    for (const entry of entries) {
      if (!entry.isBalanced) unbalancedEntriesCount += 1;
      for (const line of entry.lines) {
        const cur = totals.get(line.accountId) || { debit: 0, credit: 0 };
        cur.debit = roundMoney(cur.debit + line.debit);
        cur.credit = roundMoney(cur.credit + line.credit);
        totals.set(line.accountId, cur);
      }
    }

    const rows: TrialBalanceRow[] = [];
    let totalDebitTurnover = 0;
    let totalCreditTurnover = 0;
    let totalClosingDebit = 0;
    let totalClosingCredit = 0;

    for (const acc of accounts) {
      const t = totals.get(acc.id) || { debit: 0, credit: 0 };
      if (t.debit === 0 && t.credit === 0) continue;

      const netSigned =
        acc.normalBalance === 'DEBIT'
          ? roundMoney(t.debit - t.credit)
          : roundMoney(t.credit - t.debit);
      const rawDiff = roundMoney(t.debit - t.credit);
      const closingDebit = rawDiff > 0 ? rawDiff : 0;
      const closingCredit = rawDiff < 0 ? Math.abs(rawDiff) : 0;

      totalDebitTurnover = roundMoney(totalDebitTurnover + t.debit);
      totalCreditTurnover = roundMoney(totalCreditTurnover + t.credit);
      totalClosingDebit = roundMoney(totalClosingDebit + closingDebit);
      totalClosingCredit = roundMoney(totalClosingCredit + closingCredit);

      rows.push({
        accountId: acc.id,
        accountCode: acc.code,
        accountName: acc.name,
        category: acc.category,
        normalBalance: acc.normalBalance,
        debitTurnover: t.debit,
        creditTurnover: t.credit,
        closingDebit,
        closingCredit,
        netBalance: netSigned,
      });
    }

    const difference = roundMoney(totalClosingDebit - totalClosingCredit);

    return {
      branchId: branchId || 'ALL',
      dateRangeLabel: range ? range.label : 'Cumulative (All Posted History)',
      rows,
      totalDebitTurnover,
      totalCreditTurnover,
      totalClosingDebit,
      totalClosingCredit,
      difference,
      isBalanced: Math.abs(difference) < 0.02 && unbalancedEntriesCount === 0,
      unbalancedEntriesCount,
    };
  }

  private getCustomerAdvancesForBranch(branchId: string): number {
    const entries = customerLedgerMockService
      .getAllEntries()
      .filter((e) => e.branchId === branchId);
    const perCustomer = new Map<string, number>();
    for (const e of entries) {
      perCustomer.set(e.customerId, roundMoney((perCustomer.get(e.customerId) || 0) + e.debit - e.credit));
    }
    let advances = 0;
    for (const bal of perCustomer.values()) {
      if (bal < 0) advances = roundMoney(advances + Math.abs(bal));
    }
    return advances;
  }

  private computeBranchBalanceSheet(
    branchId: string,
    asOfDate: string,
    isBootInit = false
  ): BalanceSheetReport {
    const custody = paymentAccountMockService.getPhysicalCashCustodyBreakdown(branchId);
    const physicalCash = roundMoney(custody.branchAvailableCash);
    const cashInTransit = roundMoney(custody.cashInTransitOutbound);

    const accounts = paymentAccountMockService
      .getAccounts(branchId)
      .filter((a) => a.status === 'ACTIVE');

    const bankOnline = roundMoney(
      accounts
        .filter((a) => a.type === 'BANK' || a.type === 'ONLINE_ACCOUNT' || a.type === 'OTHER')
        .reduce((s, a) => s + a.currentBalance, 0)
    );
    const digitalWallets = roundMoney(
      accounts
        .filter((a) => a.type === 'JAZZCASH' || a.type === 'EASYPAISA')
        .reduce((s, a) => s + a.currentBalance, 0)
    );

    const loadVal = loadAccountMockService.getTotalLoadCostValue(branchId);
    const discretePkgCost = loadPackageMockService.getTotalPackageInventoryCostValue(branchId);
    const easyLoadCostBasis = roundMoney(loadVal.totalCostBasis + discretePkgCost);
    const easyLoadOperationalFaceValue = roundMoney(loadVal.totalFaceValue);

    const inventoryCostValue = roundMoney(
      inventoryReportService.getValuationSummary(branchId).totalCostValuation
    );
    const customerReceivables = roundMoney(
      customerLedgerMockService.getBranchCustomerReceivables(branchId)
    );
    const supplierAdvances = roundMoney(supplierLedgerMockService.getTotalAdvances(branchId));
    const loadVendorAdvances = roundMoney(
      loadVendorLedgerMockService.getTotalVendorAdvances(branchId)
    );
    const commissionReceivable = roundMoney(
      easyLoadMockService
        .getTransactions(branchId)
        .filter((t) => t.status === 'SUCCESS')
        .reduce((s, t) => s + (t.providerCommission || 0), 0)
    );

    const allStockMovements = stockMovementMockService.getAllMovements();
    const movementCostById = new Map<string, number>();
    for (const m of allStockMovements) {
      movementCostById.set(
        m.id,
        m.totalCostSnapshot ?? roundMoney(Math.abs(m.quantity) * m.unitCostSnapshot)
      );
    }

    let stockInTransit = 0;
    let interBranchClearing = 0;
    let transferShortages = 0;

    for (const st of branchStockTransferMockService.getTransfers('ALL')) {
      const dispatchCost = roundMoney(
        (st.outMovementIds || []).reduce((s, id) => s + (movementCostById.get(id) || 0), 0)
      );
      if (dispatchCost <= 0) continue;

      if (st.status === 'IN_TRANSIT') {
        if (st.fromBranchId === branchId) {
          stockInTransit = roundMoney(stockInTransit + dispatchCost);
        }
      } else if (st.status === 'RECEIVED' || st.status === 'PARTIALLY_RECEIVED') {
        const receivedCost = roundMoney(
          (st.inMovementIds || []).reduce((s, id) => s + (movementCostById.get(id) || 0), 0)
        );
        const shortage = Math.max(0, roundMoney(dispatchCost - receivedCost));
        if (st.fromBranchId === branchId) {
          interBranchClearing = roundMoney(interBranchClearing + dispatchCost);
        }
        if (st.toBranchId === branchId) {
          interBranchClearing = roundMoney(interBranchClearing - dispatchCost);
          transferShortages = roundMoney(transferShortages + shortage);
        }
      }
    }

    for (const ct of interBranchCashTransferMockService.getTransfers('ALL')) {
      if (ct.status === 'RECEIVED') {
        const actual = ct.actualReceivedAmount ?? ct.amount;
        const shortage = Math.max(0, roundMoney(ct.amount - actual));
        if (ct.sourceBranchId === branchId) {
          interBranchClearing = roundMoney(interBranchClearing + ct.amount);
        }
        if (ct.destinationBranchId === branchId) {
          interBranchClearing = roundMoney(interBranchClearing - ct.amount);
          transferShortages = roundMoney(transferShortages + shortage);
        }
      }
    }

    const totalAssets = roundMoney(
      physicalCash +
      cashInTransit +
      bankOnline +
      digitalWallets +
      easyLoadCostBasis +
      inventoryCostValue +
      customerReceivables +
      supplierAdvances +
      loadVendorAdvances +
      commissionReceivable +
      stockInTransit +
      interBranchClearing
    );

    const supplierPayables = roundMoney(
      supplierLedgerMockService.getTotalOutstandingPayable(branchId)
    );
    const loadVendorPayables = roundMoney(
      loadVendorLedgerMockService.getTotalVendorPayables(branchId)
    );
    const customerAdvances = this.getCustomerAdvancesForBranch(branchId);

    const totalLiabilities = roundMoney(
      supplierPayables + loadVendorPayables + customerAdvances
    );

    // Full-period operating profit from all dates (up to asOfDate)
    const wideRange: DateRangeFilter = {
      preset: 'CUSTOM',
      startDate: '2020-01-01',
      endDate: asOfDate.slice(0, 10),
      label: `Up to ${asOfDate.slice(0, 10)}`,
    };
    const stmt = financialReportService.getIncomeStatement(branchId, wideRange);
    const currentPeriodOperatingProfit = roundMoney(stmt.operatingProfit);

    // Non-retail stock write-offs / damaged returns / adjustments / transit shortages
    const damagedReturnWriteOffs = roundMoney(
      salesReturnMockService
        .getAllReturns(branchId)
        .reduce((s, r) => s + (r.totalDamagedWriteOffCost || 0), 0)
    );

    const nonRetailWriteOffs = roundMoney(
      stockMovementMockService
        .getAllMovements()
        .filter(
          (m) =>
            m.status === 'POSTED' &&
            m.branchId === branchId &&
            (m.movementType === 'DAMAGE_OUT' ||
              m.movementType === 'LOSS_OUT' ||
              m.movementType === 'ADJUSTMENT_OUT' ||
              m.movementType === 'RECONCILIATION_OUT')
        )
        .reduce(
          (s, m) => s + (m.totalCostSnapshot ?? roundMoney(Math.abs(m.quantity) * m.unitCostSnapshot)),
          0
        ) -
      stockMovementMockService
        .getAllMovements()
        .filter(
          (m) =>
            m.status === 'POSTED' &&
            m.branchId === branchId &&
            (m.movementType === 'ADJUSTMENT_IN' || m.movementType === 'RECONCILIATION_IN')
        )
        .reduce(
          (s, m) => s + (m.totalCostSnapshot ?? roundMoney(Math.abs(m.quantity) * m.unitCostSnapshot)),
          0
        ) +
      damagedReturnWriteOffs +
      transferShortages
    );

    const netRetainedEarnings = roundMoney(currentPeriodOperatingProfit - nonRetailWriteOffs);
    const openingCapitalAndSeedBaseline = isBootInit
      ? roundMoney(totalAssets - totalLiabilities - netRetainedEarnings)
      : roundMoney(
        (this.bootSeedOffsetByBranch.get(branchId) || 0) +
        this.computeDeterministicOpeningTransactions(branchId)
      );
    const totalEquity = roundMoney(openingCapitalAndSeedBaseline + netRetainedEarnings);
    const totalLiabilitiesAndEquity = roundMoney(totalLiabilities + totalEquity);
    const difference = roundMoney(totalAssets - totalLiabilitiesAndEquity);

    return {
      branchId,
      asOfDate,
      assets: {
        physicalCash,
        cashInTransit,
        bankOnline,
        digitalWallets,
        easyLoadCostBasis,
        easyLoadOperationalFaceValue,
        inventoryCostValue,
        customerReceivables,
        supplierAdvances,
        loadVendorAdvances,
        commissionReceivable,
        stockInTransit,
        interBranchClearing,
        items: [
          { accountCode: '1010', label: 'Physical Cash & Custody Tills', amount: physicalCash },
          ...(cashInTransit > 0
            ? [{ accountCode: '1015', label: 'Cash In Transit (Outbound)', amount: cashInTransit }]
            : []),
          { accountCode: '1020', label: 'Bank & Online Accounts', amount: bankOnline },
          { accountCode: '1030', label: 'Mobile Wallets (JazzCash & Easypaisa)', amount: digitalWallets },
          {
            accountCode: '1040',
            label: 'Easy Load Float Asset (Cost Basis)',
            amount: easyLoadCostBasis,
            note: `Operational Face Value: Rs ${easyLoadOperationalFaceValue.toLocaleString()}`,
          },
          { accountCode: '1050', label: 'Inventory Asset (FIFO + Exact IMEI)', amount: inventoryCostValue },
          ...(stockInTransit > 0
            ? [{ accountCode: '1055', label: 'Stock In Transit (Inter-Branch)', amount: stockInTransit }]
            : []),
          { accountCode: '1060', label: 'Customer Receivables', amount: customerReceivables },
          ...(supplierAdvances > 0
            ? [{ accountCode: '1070', label: 'Supplier Advances', amount: supplierAdvances }]
            : []),
          ...(loadVendorAdvances > 0
            ? [{ accountCode: '1080', label: 'Easy Load Vendor Advances', amount: loadVendorAdvances }]
            : []),
          ...(commissionReceivable > 0
            ? [{ accountCode: '1085', label: 'Provider Commission Receivable', amount: commissionReceivable }]
            : []),
          ...(interBranchClearing !== 0
            ? [{ accountCode: '1090', label: 'Inter-Branch Clearing (Net)', amount: interBranchClearing }]
            : []),
        ],
        totalAssets,
      },
      liabilities: {
        supplierPayables,
        loadVendorPayables,
        customerAdvances,
        items: [
          { accountCode: '2010', label: 'Supplier Payables', amount: supplierPayables },
          { accountCode: '2020', label: 'Easy Load Vendor Payables', amount: loadVendorPayables },
          { accountCode: '2030', label: 'Customer Advances', amount: customerAdvances },
        ],
        totalLiabilities,
      },
      equity: {
        openingCapitalAndSeedBaseline,
        currentPeriodOperatingProfit,
        inventoryAndVarianceAdjustments: roundMoney(-nonRetailWriteOffs),
        netRetainedEarnings,
        items: [
          {
            accountCode: '3010',
            label: 'Owner Capital & Opening Equity',
            amount: openingCapitalAndSeedBaseline,
          },
          {
            accountCode: '3020',
            label: 'Operating Profit (Cumulative)',
            amount: currentPeriodOperatingProfit,
          },
          ...(nonRetailWriteOffs !== 0
            ? [
              {
                accountCode: '5030',
                label: 'Stock Write-Offs & Adjustments',
                amount: roundMoney(-nonRetailWriteOffs),
              },
            ]
            : []),
        ],
        totalEquity,
      },
      totalLiabilitiesAndEquity,
      difference,
      isBalanced: Math.abs(difference) < 0.02,
    };
  }

  /**
   * Canonical Point-in-Time Balance Sheet (Assets === Liabilities + Equity).
   * Aggregates branch-first totals when branchId === 'ALL' + includes company transit cash.
   */
  getBalanceSheet(branchId: string | 'ALL' = 'ALL', asOfDate?: string): BalanceSheetReport {
    const asOf = asOfDate || reportDateRangeService.getDateRange('TODAY').endDate;
    if (branchId && branchId !== 'ALL') {
      return this.computeBranchBalanceSheet(branchId, asOf);
    }

    const branches = branchMockService.getBranches();
    const parts = branches.map((b) => this.computeBranchBalanceSheet(b.id, asOf));

    const sum = (fn: (r: BalanceSheetReport) => number) =>
      roundMoney(parts.reduce((acc, r) => acc + fn(r), 0));

    const physicalCash = sum((r) => r.assets.physicalCash);
    // Cash in transit company-wide = sum of outbound branch cash in transit
    const cashInTransit = roundMoney(
      paymentAccountMockService.getPhysicalCashCustodyBreakdown('ALL').cashInTransit
    );
    const bankOnline = sum((r) => r.assets.bankOnline);
    const digitalWallets = sum((r) => r.assets.digitalWallets);
    const easyLoadCostBasis = sum((r) => r.assets.easyLoadCostBasis);
    const easyLoadOperationalFaceValue = sum((r) => r.assets.easyLoadOperationalFaceValue);
    const inventoryCostValue = sum((r) => r.assets.inventoryCostValue);
    const customerReceivables = sum((r) => r.assets.customerReceivables);
    const supplierAdvances = sum((r) => r.assets.supplierAdvances);
    const loadVendorAdvances = sum((r) => r.assets.loadVendorAdvances);
    const commissionReceivable = sum((r) => r.assets.commissionReceivable);
    const stockInTransit = sum((r) => r.assets.stockInTransit || 0);
    const interBranchClearing = sum((r) => r.assets.interBranchClearing || 0);

    const totalAssets = roundMoney(
      physicalCash +
      cashInTransit +
      bankOnline +
      digitalWallets +
      easyLoadCostBasis +
      inventoryCostValue +
      customerReceivables +
      supplierAdvances +
      loadVendorAdvances +
      commissionReceivable +
      stockInTransit +
      interBranchClearing
    );

    const supplierPayables = sum((r) => r.liabilities.supplierPayables);
    const loadVendorPayables = sum((r) => r.liabilities.loadVendorPayables);
    const customerAdvances = sum((r) => r.liabilities.customerAdvances);
    const totalLiabilities = roundMoney(supplierPayables + loadVendorPayables + customerAdvances);

    const currentPeriodOperatingProfit = sum((r) => r.equity.currentPeriodOperatingProfit);
    const inventoryAndVarianceAdjustments = sum((r) => r.equity.inventoryAndVarianceAdjustments);
    const netRetainedEarnings = sum((r) => r.equity.netRetainedEarnings);
    const openingCapitalAndSeedBaseline = sum((r) => r.equity.openingCapitalAndSeedBaseline);
    const totalEquity = roundMoney(openingCapitalAndSeedBaseline + netRetainedEarnings);
    const totalLiabilitiesAndEquity = roundMoney(totalLiabilities + totalEquity);
    const difference = roundMoney(totalAssets - totalLiabilitiesAndEquity);

    return {
      branchId: 'ALL',
      asOfDate: asOf,
      assets: {
        physicalCash,
        cashInTransit,
        bankOnline,
        digitalWallets,
        easyLoadCostBasis,
        easyLoadOperationalFaceValue,
        inventoryCostValue,
        customerReceivables,
        supplierAdvances,
        loadVendorAdvances,
        commissionReceivable,
        stockInTransit,
        interBranchClearing,
        items: [
          { accountCode: '1010', label: 'Physical Cash & Custody Tills', amount: physicalCash },
          ...(cashInTransit > 0
            ? [{ accountCode: '1015', label: 'Cash In Transit (Company Total)', amount: cashInTransit }]
            : []),
          { accountCode: '1020', label: 'Bank & Online Accounts', amount: bankOnline },
          { accountCode: '1030', label: 'Mobile Wallets (JazzCash & Easypaisa)', amount: digitalWallets },
          {
            accountCode: '1040',
            label: 'Easy Load Float Asset (Cost Basis)',
            amount: easyLoadCostBasis,
            note: `Operational Face Value: Rs ${easyLoadOperationalFaceValue.toLocaleString()}`,
          },
          { accountCode: '1050', label: 'Inventory Asset (FIFO + Exact IMEI)', amount: inventoryCostValue },
          ...(stockInTransit > 0
            ? [{ accountCode: '1055', label: 'Stock In Transit (Inter-Branch)', amount: stockInTransit }]
            : []),
          { accountCode: '1060', label: 'Customer Receivables', amount: customerReceivables },
          ...(supplierAdvances > 0
            ? [{ accountCode: '1070', label: 'Supplier Advances', amount: supplierAdvances }]
            : []),
          ...(loadVendorAdvances > 0
            ? [{ accountCode: '1080', label: 'Easy Load Vendor Advances', amount: loadVendorAdvances }]
            : []),
          ...(commissionReceivable > 0
            ? [{ accountCode: '1085', label: 'Provider Commission Receivable', amount: commissionReceivable }]
            : []),
          ...(interBranchClearing !== 0
            ? [{ accountCode: '1090', label: 'Inter-Branch Clearing (Net)', amount: interBranchClearing }]
            : []),
        ],
        totalAssets,
      },
      liabilities: {
        supplierPayables,
        loadVendorPayables,
        customerAdvances,
        items: [
          { accountCode: '2010', label: 'Supplier Payables', amount: supplierPayables },
          { accountCode: '2020', label: 'Easy Load Vendor Payables', amount: loadVendorPayables },
          { accountCode: '2030', label: 'Customer Advances', amount: customerAdvances },
        ],
        totalLiabilities,
      },
      equity: {
        openingCapitalAndSeedBaseline,
        currentPeriodOperatingProfit,
        inventoryAndVarianceAdjustments,
        netRetainedEarnings,
        items: [
          {
            accountCode: '3010',
            label: 'Owner Capital & Opening Equity',
            amount: openingCapitalAndSeedBaseline,
          },
          {
            accountCode: '3020',
            label: 'Operating Profit (Cumulative)',
            amount: currentPeriodOperatingProfit,
          },
          ...(inventoryAndVarianceAdjustments !== 0
            ? [
              {
                accountCode: '5030',
                label: 'Stock Write-Offs & Adjustments',
                amount: inventoryAndVarianceAdjustments,
              },
            ]
            : []),
        ],
        totalEquity,
      },
      totalLiabilitiesAndEquity,
      difference,
      isBalanced: Math.abs(difference) < 0.02,
    };
  }

  /**
   * Canonical Physical Cash Book (Opening + Cash In - Cash Out = Closing)
   */
  getCashBook(
    branchId: string | 'ALL',
    range: DateRangeFilter,
    userId?: string,
    accountId?: string
  ): CashBookReport {
    const startMs = getLocalBusinessDayRange(range.startDate).startMs;
    const endMs = getLocalBusinessDayRange(range.endDate).endMs;
    const cashAccounts = paymentAccountMockService
      .getAccounts(branchId)
      .filter((a) => a.type === 'PHYSICAL_CASH' && (!accountId || a.id === accountId));

    const cashAccountMap = new Map(cashAccounts.map((a) => [a.id, a]));
    const branchNames = new Map(branchMockService.getBranches().map((b) => [b.id, b.name]));

    let openingCash = 0;
    const periodEntries: Array<{
      id: string;
      timestamp: string;
      branchId: string;
      accountId: string;
      accountName: string;
      custodyTier: string;
      userId: string;
      userName: string;
      sourceType: string;
      sourceId: string;
      reference: string;
      description: string;
      cashIn: number;
      cashOut: number;
    }> = [];

    for (const acc of cashAccounts) {
      if (userId && acc.custodianUserId !== userId && !acc.assignedUserIds.includes(userId)) {
        // Still allow matching individual ledger actor rows if user operated a till
      }
      const all = accountLedgerMockService.getEntriesForAccount(acc.id);
      for (const e of all) {
        const ts = Date.parse(String(e.timestamp || '').trim());
        if (!Number.isFinite(ts)) continue;
        if (ts < startMs) {
          openingCash = roundMoney(openingCash + e.moneyIn - e.moneyOut);
        } else if (ts >= startMs && ts < endMs) {
          if (e.type === 'OPENING_BALANCE') {
            openingCash = roundMoney(openingCash + e.moneyIn - e.moneyOut);
          } else {
            if (userId && e.actorUserId !== userId && e.userId !== userId) continue;
            periodEntries.push({
              id: e.id,
              timestamp: e.timestamp,
              branchId: e.branchId,
              accountId: e.accountId,
              accountName: e.accountName,
              custodyTier: cashAccountMap.get(e.accountId)?.custodyTier || 'SALES_CUSTODY',
              userId: e.actorUserId || e.userId,
              userName: e.userName,
              sourceType: e.sourceType || e.type,
              sourceId: e.sourceId,
              reference: e.reference,
              description: e.notes || `${e.type} · ${e.reference}`,
              cashIn: roundMoney(e.moneyIn),
              cashOut: roundMoney(e.moneyOut),
            });
          }
        }
      }
    }

    periodEntries.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

    let running = openingCash;
    let totalCashIn = 0;
    let totalCashOut = 0;
    const rows: CashBookEntryRow[] = periodEntries.map((row) => {
      totalCashIn = roundMoney(totalCashIn + row.cashIn);
      totalCashOut = roundMoney(totalCashOut + row.cashOut);
      running = roundMoney(running + row.cashIn - row.cashOut);
      return {
        ...row,
        branchName: branchNames.get(row.branchId) || row.branchId,
        runningBalance: running,
      };
    });

    return {
      branchId: branchId || 'ALL',
      dateRangeLabel: range.label,
      openingCash,
      totalCashIn,
      totalCashOut,
      closingCash: roundMoney(openingCash + totalCashIn - totalCashOut),
      entries: rows,
    };
  }

  /**
   * Detailed Income Lines (Strictly excludes Principal, Load Face Value, Collections, Transfers, Settlements, Tax)
   */
  getDetailedIncomeLines(
    branchId: string | 'ALL',
    range: DateRangeFilter,
    userId?: string
  ): DetailedIncomeLine[] {
    const stmt = financialReportService.getIncomeStatement(branchId, range, userId);
    return [
      {
        code: '4010-GP',
        category: 'Retail Gross Profit',
        sourceModule: 'Sales & Inventory (FIFO / IMEI)',
        grossAmount: stmt.netRetailSales,
        deductionCost: stmt.retailCOGS,
        netIncome: stmt.retailGrossProfit,
        notes: `Net Sales Rs ${stmt.netRetailSales.toLocaleString()} - COGS Rs ${stmt.retailCOGS.toLocaleString()}`,
      },
      {
        code: '4020',
        category: 'Money Service Fee Income',
        sourceModule: 'Money Services',
        grossAmount: stmt.moneyServiceFeeIncome,
        deductionCost: 0,
        netIncome: stmt.moneyServiceFeeIncome,
        notes: 'Principal volume excluded; service charges only',
      },
      {
        code: '4030-M',
        category: 'Easy Load Margin & Surcharge',
        sourceModule: 'Easy Load',
        grossAmount: stmt.easyLoadServiceFeeIncome,
        deductionCost: 0,
        netIncome: stmt.easyLoadServiceFeeIncome,
        notes: 'Selling price minus load cost basis (face value excluded)',
      },
      {
        code: '4030-C',
        category: 'Provider Commission Income',
        sourceModule: 'Easy Load Providers',
        grossAmount: stmt.providerCommissionIncome,
        deductionCost: 0,
        netIncome: stmt.providerCommissionIncome,
        notes: 'Recognized telecom provider commissions',
      },
    ];
  }

  /**
   * Detailed Expense Lines (Excludes Inventory Purchases, Supplier Payments, Transfers, Settlements)
   */
  getDetailedExpenseLines(
    branchId: string | 'ALL',
    range: DateRangeFilter,
    userId?: string
  ): DetailedExpenseLine[] {
    const branches = new Map(branchMockService.getBranches().map((b) => [b.id, b.name]));
    return expenseMockService
      .getExpenses(branchId)
      .filter((e) => {
        if (e.status !== 'POSTED') return false;
        if (userId && e.userId.toLowerCase() !== userId.toLowerCase()) return false;
        return reportDateRangeService.isWithinRange(e.postedAt || e.createdAt, range);
      })
      .map((e) => ({
        id: e.id,
        expenseNo: e.expenseNo,
        date: e.postedAt || e.createdAt,
        category: e.categoryName,
        payeeVendor: e.payeeVendor,
        description: e.description,
        paymentAccountName: e.paymentAccountName,
        branchId: e.branchId,
        branchName: branches.get(e.branchId) || e.branchName || e.branchId,
        userId: e.userId,
        userName: e.userName,
        amount: roundMoney(e.amount),
      }))
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }

  /**
   * Live "Abhi kis user ke paas kitna cash hai?" view derived strictly from PHYSICAL_CASH custody tiers.
   */
  getUserCashOverview(
    branchId: string | 'ALL',
    range: DateRangeFilter = reportDateRangeService.getDateRange('TODAY'),
    userId?: string
  ): UserCashOverviewRow[] {
    const rows = accountReportService.getUserCashCustodyDetails(branchId, range);
    return rows
      .filter((r) => !userId || r.userId.toLowerCase() === userId.toLowerCase())
      .map((r) => ({
        userId: r.userId,
        userName: r.userName,
        role: r.role,
        branchId: r.branchId,
        branchName: r.branchName,
        accountId: r.accountId,
        accountName: r.accountName,
        custodyTier: r.custodyTier,
        openingCarry: r.openingCarry,
        cashIn: r.cashIn,
        cashOut: r.cashOut,
        settlementsOut: r.settlements,
        pendingSettlement: r.pendingSettlement,
        currentCashHeld: r.currentCustody,
        variance: r.variance,
      }));
  }

  /**
   * Consolidated Retail + Service Refunds & Returns Summary for Reporting
   */
  getSalesRefundsSummary(branchId: string | 'ALL', range: DateRangeFilter, userId?: string) {
    const retail = salesReportService.getRetailSummary(branchId, range, userId);
    return {
      returnedNetSales: retail.returnedNetSales,
      reversedNetSales: retail.reversedNetSales,
      refundsPaidOut: retail.refundsPaidOut,
    };
  }
}

export const generalLedgerReportService = new GeneralLedgerReportService();
