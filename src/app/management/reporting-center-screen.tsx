/**
 * Consolidated Mobile-First 7-Family Reporting Center
 * Laghari Communication Management System
 *
 * Strictly 7 top-level Report Families on Reporting Home:
 * 1. Financial (Income & Expense, Detailed Income, Detailed Expenses, Profit & Loss, Trial Balance, Balance Sheet)
 * 2. Sales & Customers (Sales, Receivables, Collections, Voids)
 * 3. Inventory & Stock (Stock + Reconciliation, Movement, FIFO / IMEI, Damage / Loss, Voids & Product Returns)
 * 4. Purchases & Suppliers (Purchases, Suppliers, Payments, Product Returns)
 * 5. Money Services (Transactions, Accounts)
 * 6. Easy Load (Dynamic Providers, Transactions, Vendors, Returns)
 * 7. Cash & Settlements (Cash Position, Accounts, Transfers, Settlements, User Cash)
 *
 * Tax Management is OUT OF SCOPE (Tax = 0). No duplicate KPIs or bloated tables.
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  TrendingUp,
  ShoppingCart,
  Package,
  Truck,
  Send,
  Zap,
  Wallet,
  ArrowLeft,
  ChevronRight,
} from 'lucide-react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { reportApiService } from '../../services/reports/reportApiService';
import { DateRangeFilter, ReportCategory } from '../../types/reports';
import { reportDateRangeService } from '../../services/reports/reportDateRangeService';
import { salesReportService } from '../../services/reports/salesReportService';
import { financialReportService } from '../../services/reports/financialReportService';
import { generalLedgerReportService } from '../../services/reports/generalLedgerReportService';
import { inventoryReportService } from '../../services/reports/inventoryReportService';
import { supplierReportService } from '../../services/reports/supplierReportService';
import { moneyServiceReportService } from '../../services/reports/moneyServiceReportService';
import { moneyServiceMockService } from '../../services/moneyService/moneyServiceMockService';
import { easyLoadReportService } from '../../services/reports/easyLoadReportService';
import { accountReportService } from '../../services/reports/accountReportService';
import { dailyReconciliationService } from '../../services/reports/dailyReconciliationService';
import { shiftReportService } from '../../services/reports/shiftReportService';
import { branchComparisonService } from '../../services/reports/branchComparisonService';
import { salesReturnMockService } from '../../services/sales/salesReturnMockService';
import { userMockService } from '../../services/user/userMockService';
import { salesApiService } from '../../services/sales/salesApiService';
import { purchaseApiService } from '../../services/purchases/purchaseApiService';
import { accountApiService } from '../../services/account/accountApiService';
import { moneyServicesApiService } from '../../services/moneyService/moneyServicesApiService';
import { ReportFilterBar } from '../../components/reports/report-filter-bar';
import { ReportHeader } from '../../components/reports/report-header';
import { FinancialFamilyViews, FinancialSubTab } from '../../components/reports/financial-family-views';
import {
  CashSettlementsFamilyView,
  EasyLoadFamilyView,
  MoneyServicesFamilyView,
} from '../../components/reports/operations-family-views';
import {
  InventoryStockFamilyView,
  PurchasesSuppliersFamilyView,
  SalesCustomersFamilyView,
} from '../../components/reports/trade-family-views';

export type CanonicalReportFamily =
  | 'HOME'
  | 'FINANCIAL'
  | 'SALES_CUSTOMERS'
  | 'INVENTORY_STOCK'
  | 'PURCHASES_SUPPLIERS'
  | 'MONEY_SERVICES'
  | 'EASY_LOAD'
  | 'CASH_SETTLEMENTS';

function normalizeInitialCategory(cat?: ReportCategory): CanonicalReportFamily {
  if (!cat || cat === 'HOME') return 'HOME';
  switch (cat) {
    case 'OVERVIEW':
    case 'EXPENSES':
    case 'FINANCIAL':
    case 'BRANCH_COMPARISON':
      return 'FINANCIAL';
    case 'SALES':
    case 'AUDIT':
    case 'SALES_CUSTOMERS':
      return 'SALES_CUSTOMERS';
    case 'INVENTORY':
    case 'INVENTORY_STOCK':
      return 'INVENTORY_STOCK';
    case 'PURCHASES':
    case 'PURCHASES_SUPPLIERS':
      return 'PURCHASES_SUPPLIERS';
    case 'MONEY_SERVICES':
      return 'MONEY_SERVICES';
    case 'EASY_LOAD':
      return 'EASY_LOAD';
    case 'ACCOUNTS':
    case 'SHIFTS_SETTLEMENTS':
    case 'CASH_SETTLEMENTS':
      return 'CASH_SETTLEMENTS';
    default:
      return 'HOME';
  }
}

export interface ReportingCenterScreenProps {
  initialCategory?: ReportCategory;
  initialSubTab?: string;
}

export const ReportingCenterScreen: React.FC<ReportingCenterScreenProps> = ({
  initialCategory = 'HOME',
  initialSubTab,
}) => {
  const { session } = useAuth();
  const { currentBranchId, branches } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';

  const [activeFamily, setActiveFamily] = useState<CanonicalReportFamily>(() =>
    normalizeInitialCategory(initialCategory)
  );
  const [dateRange, setDateRange] = useState<DateRangeFilter>(() =>
    reportDateRangeService.getDateRange('TODAY')
  );
  const [selectedUserId, setSelectedUserId] = useState<string | undefined>(undefined);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('ALL');
  const [selectedProviderFilter, setSelectedProviderFilter] = useState<string>('ALL');
  const [selectedAccountId, setSelectedAccountId] = useState<string>('ALL');

  // Focused sub-tabs inside each of the 7 families
  const [financialTab, setFinancialTab] = useState<FinancialSubTab>(() => {
    if (initialSubTab && ['income-expense', 'detailed-income', 'detailed-expenses', 'pnl', 'trial', 'bs'].includes(initialSubTab)) {
      return initialSubTab as FinancialSubTab;
    }
    if (initialCategory === 'EXPENSES') return 'detailed-expenses';
    if (initialCategory === 'BRANCH_COMPARISON') return 'pnl';
    return 'income-expense';
  });
  const [salesTab, setSalesTab] = useState<'sales' | 'receivables' | 'collections' | 'voids'>(
    initialCategory === 'AUDIT' ||
      initialSubTab === 'voids' ||
      initialSubTab === 'returns' ||
      initialSubTab === 'reversals'
      ? 'voids'
      : 'sales'
  );
  const [invTab, setInvTab] = useState<'stock' | 'movement' | 'fifo-imei' | 'damage-loss' | 'returns'>('stock');
  const [purTab, setPurTab] = useState<'purchases' | 'suppliers' | 'payments' | 'returns'>('purchases');
  const [msTab, setMsTab] = useState<'transactions' | 'accounts'>('transactions');
  const [elTab, setElTab] = useState<'providers' | 'purchases' | 'transactions' | 'packages' | 'vendors'>('providers');
  const [cashTab, setCashTab] = useState<'cash-position' | 'accounts' | 'transfers' | 'settlements' | 'user-cash'>(
    initialCategory === 'SHIFTS_SETTLEMENTS' ? 'settlements' : 'cash-position'
  );

  const [apiReportSummary, setApiReportSummary] = useState<any | null>(null);

  useEffect(() => {
    const scope = isSuperAdmin ? currentBranchId : session?.assignedBranch || '';
    Promise.all([
      reportApiService.getProfitAndLoss({ branchId: scope }),
      reportApiService.getSalesReport({ branchId: scope }),
      reportApiService.getInventoryReport({ branchId: scope }),
      reportApiService.getReceivablesAndPayables({ branchId: scope }),
      reportApiService.getCashFlowReport({ branchId: scope }),
    ])
      .then(([pnl, sales, inv, rp, cf]) => {
        setApiReportSummary({ pnl, sales, inv, rp, cf });
      })
      .catch(() => {
        setApiReportSummary(null);
      });
  }, [currentBranchId, isSuperAdmin, session, dateRange]);

  useEffect(() => {
    setActiveFamily(normalizeInitialCategory(initialCategory));
    if (initialSubTab && ['income-expense', 'detailed-income', 'detailed-expenses', 'pnl', 'trial', 'bs'].includes(initialSubTab)) {
      setFinancialTab(initialSubTab as FinancialSubTab);
    } else if (initialSubTab === 'cashbook') {
      setFinancialTab('income-expense');
    } else if (initialCategory === 'EXPENSES') {
      setFinancialTab('detailed-expenses');
    } else if (initialCategory === 'BRANCH_COMPARISON') {
      setFinancialTab('pnl');
    }
  }, [initialCategory, initialSubTab]);

  const branchName =
    currentBranchId === 'ALL'
      ? 'All Branches'
      : branches.find((b) => b.id === currentBranchId)?.name || currentBranchId;

  const canViewProfit =
    isSuperAdmin ||
    session?.user.role === 'ADMIN' ||
    Boolean(session?.permissions.includes('VIEW_MARGIN')) ||
    Boolean(session?.permissions.includes('VIEW_PROFIT_REPORTS'));

  const usersList = useMemo(() => {
    const raw = userMockService.getUsers(
      session?.user.role || 'ADMIN',
      currentBranchId === 'ALL' ? undefined : currentBranchId
    );
    return raw.map((u) => ({ id: u.id, name: `${u.fullName} (${u.role})` }));
  }, [session?.user.role, currentBranchId]);

  const [customersList, setCustomersList] = useState<any[]>([]);
  const [suppliersList, setSuppliersList] = useState<any[]>([]);
  const [providersList, setProvidersList] = useState<any[]>([]);
  const [branchAccountsList, setBranchAccountsList] = useState<any[]>([]);

  useEffect(() => {
    if (!session?.token) return;
    let active = true;
    const scope = currentBranchId && currentBranchId !== 'ALL' ? currentBranchId : undefined;
    Promise.all([
      salesApiService.listCustomers(scope).catch(() => ({ customers: [] })),
      purchaseApiService.listSuppliers(scope).catch(() => ({ suppliers: [] })),
      moneyServicesApiService.listEasyLoadNetworks().catch(() => ({ networks: [] })),
      accountApiService.listAccounts(scope).catch(() => ({ accounts: [] })),
    ]).then(([custRes, supRes, netRes, accRes]) => {
      if (!active) return;
      setCustomersList(custRes.customers || []);
      setSuppliersList(supRes.suppliers || []);
      setProvidersList(netRes.networks || []);
      setBranchAccountsList(accRes.accounts || []);
    });
    return () => {
      active = false;
    };
  }, [session?.token, currentBranchId]);

  // Reset report-specific filters cleanly when switching report family
  useEffect(() => {
    setSelectedCustomerId('ALL');
    setSelectedStatus('ALL');
    setSelectedSupplierId('ALL');
    setSelectedProviderFilter('ALL');
    setSelectedAccountId('ALL');
  }, [activeFamily]);

  const navigateHash = (hash: string) => {
    if (typeof window !== 'undefined') window.location.hash = hash;
  };

  // Canonical Read-Only Queries
  const incomeStatement = financialReportService.getIncomeStatement(currentBranchId, dateRange, selectedUserId);
  const detailedIncome = generalLedgerReportService.getDetailedIncomeLines(currentBranchId, dateRange, selectedUserId);
  const detailedExpenses = generalLedgerReportService.getDetailedExpenseLines(currentBranchId, dateRange, selectedUserId);
  const trialBalance = generalLedgerReportService.getTrialBalance(currentBranchId, dateRange);
  const balanceSheet = generalLedgerReportService.getBalanceSheet(currentBranchId, dateRange.endDate);
  const branchComparisons = isSuperAdmin ? branchComparisonService.getBranchComparisonRows(dateRange) : [];

  const retailSummary = salesReportService.getRetailSummary(currentBranchId, dateRange, selectedUserId);
  const productSales = salesReportService.getProductSalesRows(currentBranchId, dateRange, selectedUserId);
  const invoices = salesReportService
    .getFilteredInvoices(currentBranchId, dateRange, selectedUserId)
    .filter(
      (inv) =>
        (selectedCustomerId === 'ALL' ||
          (selectedCustomerId === 'WALK_IN' ? !inv.customerId : inv.customerId === selectedCustomerId)) &&
        (selectedStatus === 'ALL' || inv.status === selectedStatus)
    );
  const customerOutstanding = salesReportService
    .getCustomerOutstandingRows(currentBranchId)
    .filter((c) => selectedCustomerId === 'ALL' || c.customerId === selectedCustomerId);
  const customerCollections = salesReportService
    .getCustomerCollectionRows(currentBranchId, dateRange, selectedUserId)
    .filter((c) => selectedCustomerId === 'ALL' || c.customerId === selectedCustomerId);
  const customerVoids = salesReportService
    .getCustomerVoidReportRows(
      currentBranchId,
      dateRange,
      selectedUserId,
      selectedCustomerId,
      selectedStatus
    );

  const inventoryVal = inventoryReportService.getValuationSummary(currentBranchId);
  const stockReconRows = inventoryReportService.getStockReconciliationRows(currentBranchId, dateRange);
  const stockMovements = inventoryReportService.getStockMovementRows(currentBranchId, dateRange);
  const fifoLayers = inventoryReportService.getFifoValuationRows(currentBranchId);
  const imeiRows = inventoryReportService.getImeiStockRows(currentBranchId);
  const damageLossRows = inventoryReportService.getDamageLossRows(currentBranchId, dateRange);

  const purchasesSummary = supplierReportService.getPurchasesSummary(currentBranchId, dateRange, selectedUserId);
  const purchaseVouchers = supplierReportService
    .getPurchaseVoucherRows(currentBranchId, dateRange, selectedUserId)
    .filter(
      (p) =>
        (selectedSupplierId === 'ALL' || p.supplierId === selectedSupplierId) &&
        (selectedStatus === 'ALL' || p.status === selectedStatus)
    );
  const supplierOutstanding = supplierReportService
    .getSupplierOutstandingRows(currentBranchId)
    .filter((s) => selectedSupplierId === 'ALL' || s.supplierId === selectedSupplierId);
  const supplierPayments = supplierReportService
    .getSupplierPaymentRows(currentBranchId, dateRange, selectedUserId)
    .filter((p) => selectedSupplierId === 'ALL' || p.supplierId === selectedSupplierId);
  const purchaseReturns = supplierReportService
    .getPurchaseReturnReportRows(currentBranchId, dateRange, selectedUserId)
    .filter((r) => selectedSupplierId === 'ALL' || r.supplierId === selectedSupplierId);

  const salesReturns = salesReturnMockService.getAllReturns(currentBranchId).filter(
    (r) => reportDateRangeService.isWithinRange(r.createdAt, dateRange)
  );
  const stockReturnsRows = useMemo(
    () => [
      ...salesReturns.map((r) => ({
        id: `SR-${r.id}`,
        refNo: r.voidRef || r.returnNo,
        type: 'CUSTOMER_RETURN' as const,
        party: r.customerName,
        quantity: r.items.reduce((s, i) => s + i.quantity, 0),
        costValue: r.totalCOGSReversal,
        actor: r.voidedByName || r.userName,
        date: r.createdAt,
      })),
      ...purchaseReturns.map((p) => ({
        id: `PR-${p.returnId}`,
        refNo: p.returnNo,
        type: 'PURCHASE_RETURN' as const,
        party: p.supplierName,
        quantity: 1,
        costValue: p.totalReturnValue,
        actor: p.userName,
        date: p.createdAt,
      })),
    ],
    [salesReturns, purchaseReturns]
  );

  const msSummary = moneyServiceReportService.getSummary(currentBranchId, dateRange, selectedUserId);
  const msProviders = moneyServiceReportService
    .getProviderRows(currentBranchId, dateRange, selectedUserId)
    .filter(
      (p) =>
        selectedProviderFilter === 'ALL' ||
        p.providerName.toLowerCase().includes(selectedProviderFilter.toLowerCase())
    );
  const msTransactions = moneyServiceMockService
    .getTransactions(currentBranchId)
    .filter(
      (t) =>
        (!selectedUserId || t.userId.toLowerCase() === selectedUserId.toLowerCase()) &&
        (selectedProviderFilter === 'ALL' ||
          t.providerName.toLowerCase().includes(selectedProviderFilter.toLowerCase())) &&
        (selectedStatus === 'ALL' || t.status === selectedStatus) &&
        reportDateRangeService.isWithinRange(t.postedAt || t.createdAt, dateRange)
    );

  const elSummary = easyLoadReportService.getSummary(currentBranchId, dateRange, selectedUserId);
  const elProviders = easyLoadReportService
    .getNetworkRows(currentBranchId, dateRange, selectedUserId)
    .filter(
      (n) =>
        selectedProviderFilter === 'ALL' ||
        n.providerId === selectedProviderFilter ||
        n.providerName.toLowerCase() === selectedProviderFilter.toLowerCase()
    );
  const elLoadBalances = easyLoadReportService
    .getLoadBalanceRows(currentBranchId)
    .filter((b) => selectedProviderFilter === 'ALL' || b.providerId === selectedProviderFilter);
  const elPurchases = easyLoadReportService
    .getPurchaseRows(currentBranchId, dateRange, selectedUserId)
    .filter((p) => selectedProviderFilter === 'ALL' || p.providerId === selectedProviderFilter);
  const elPackages = easyLoadReportService
    .getPackageRows(currentBranchId, dateRange, selectedUserId)
    .filter((p) => selectedProviderFilter === 'ALL' || p.providerId === selectedProviderFilter);
  const elTransactions = easyLoadReportService
    .getTransactionRows(currentBranchId, dateRange, selectedUserId)
    .filter((t) => selectedProviderFilter === 'ALL' || t.providerId === selectedProviderFilter);
  const elVendors = easyLoadReportService.getVendorPayableRows(currentBranchId);
  const elReturns = easyLoadReportService.getVendorReturnRows(currentBranchId, dateRange, selectedUserId);

  const custodyBreakdown = accountReportService.getPhysicalCashCustodyBreakdown(currentBranchId);
  const reconciliation = dailyReconciliationService.getReconciliation(currentBranchId, dateRange);
  const accountItems = accountReportService
    .getAccountReconciliationItems(currentBranchId, dateRange)
    .filter((a) => selectedAccountId === 'ALL' || a.accountId === selectedAccountId);
  const accountLedger = accountReportService.getAccountLedgerEntries(
    currentBranchId,
    dateRange,
    selectedAccountId === 'ALL' ? undefined : selectedAccountId,
    selectedUserId
  );
  const transfers = accountReportService.getTransfers(currentBranchId, dateRange, selectedUserId);
  const cashTransfers = accountReportService.getInterBranchCashTransfers(currentBranchId, dateRange);
  const settlements = shiftReportService
    .getFilteredSettlements(currentBranchId, dateRange)
    .filter((s) => selectedStatus === 'ALL' || s.status === selectedStatus);
  const userCashRows = generalLedgerReportService.getUserCashOverview(currentBranchId, dateRange, selectedUserId);

  const q = searchQuery.trim().toLowerCase();
  const filterSearch = <T,>(rows: T[]): T[] => {
    if (!q) return rows;
    return rows.filter((row) =>
      Object.values(row as Record<string, unknown>).some((v) =>
        String(v ?? '').toLowerCase().includes(q)
      )
    );
  };

  // Active Export Dataset bound strictly to current view & filters
  const activeExportData: Record<string, unknown>[] = (() => {
    switch (activeFamily) {
      case 'FINANCIAL':
        if (financialTab === 'detailed-expenses') return filterSearch<Record<string, unknown>>(detailedExpenses as unknown as Record<string, unknown>[]);
        if (financialTab === 'trial') return filterSearch<Record<string, unknown>>(trialBalance.rows as unknown as Record<string, unknown>[]);
        if (financialTab === 'bs') {
          return [
            ...balanceSheet.assets.items.map((i) => ({ section: 'Asset', ...i })),
            ...balanceSheet.liabilities.items.map((i) => ({ section: 'Liability', ...i })),
            ...balanceSheet.equity.items.map((i) => ({ section: 'Equity', ...i })),
          ];
        }
        if (financialTab === 'detailed-income') return detailedIncome as unknown as Record<string, unknown>[];
        return [incomeStatement as unknown as Record<string, unknown>];
      case 'SALES_CUSTOMERS':
        if (salesTab === 'receivables') return filterSearch(customerOutstanding as unknown as Record<string, unknown>[]);
        if (salesTab === 'collections') return filterSearch(customerCollections as unknown as Record<string, unknown>[]);
        if (salesTab === 'voids') return filterSearch(customerVoids as unknown as Record<string, unknown>[]);
        return filterSearch(invoices as unknown as Record<string, unknown>[]);
      case 'INVENTORY_STOCK':
        if (invTab === 'movement') return filterSearch(stockMovements as unknown as Record<string, unknown>[]);
        if (invTab === 'fifo-imei') return filterSearch(fifoLayers as unknown as Record<string, unknown>[]);
        if (invTab === 'damage-loss') return filterSearch(damageLossRows as unknown as Record<string, unknown>[]);
        if (invTab === 'returns') return filterSearch(stockReturnsRows as unknown as Record<string, unknown>[]);
        return filterSearch(stockReconRows as unknown as Record<string, unknown>[]);
      case 'PURCHASES_SUPPLIERS':
        if (purTab === 'suppliers') return filterSearch(supplierOutstanding as unknown as Record<string, unknown>[]);
        if (purTab === 'payments') return filterSearch(supplierPayments as unknown as Record<string, unknown>[]);
        if (purTab === 'returns') return filterSearch(purchaseReturns as unknown as Record<string, unknown>[]);
        return filterSearch(purchaseVouchers as unknown as Record<string, unknown>[]);
      case 'MONEY_SERVICES':
        return filterSearch(
          (msTab === 'accounts' ? msProviders : msTransactions) as unknown as Record<string, unknown>[]
        );
      case 'EASY_LOAD':
        if (elTab === 'purchases') return filterSearch(elPurchases as unknown as Record<string, unknown>[]);
        if (elTab === 'packages') return filterSearch(elPackages as unknown as Record<string, unknown>[]);
        if (elTab === 'transactions') return filterSearch(elTransactions as unknown as Record<string, unknown>[]);
        if (elTab === 'vendors') return filterSearch(elVendors as unknown as Record<string, unknown>[]);
        return filterSearch(elProviders as unknown as Record<string, unknown>[]);
      case 'CASH_SETTLEMENTS':
        if (cashTab === 'accounts') return filterSearch(accountItems as unknown as Record<string, unknown>[]);
        if (cashTab === 'transfers') return filterSearch(transfers as unknown as Record<string, unknown>[]);
        if (cashTab === 'settlements') return filterSearch(settlements as unknown as Record<string, unknown>[]);
        if (cashTab === 'user-cash') return filterSearch(userCashRows as unknown as Record<string, unknown>[]);
        return filterSearch(accountItems as unknown as Record<string, unknown>[]);
      default:
        return [incomeStatement as unknown as Record<string, unknown>];
    }
  })();

  // Strictly 7 Report Families
  const sevenFamilies: Array<{
    id: Exclude<CanonicalReportFamily, 'HOME'>;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
  }> = [
      {
        id: 'FINANCIAL',
        title: 'Financial',
        subtitle: 'Income & Expense · P&L · Trial Balance · Balance Sheet',
        icon: <TrendingUp className="h-4.5 w-4.5 text-orange-600" />,
      },
      {
        id: 'SALES_CUSTOMERS',
        title: 'Sales & Customers',
        subtitle: 'Sales · Receivables · Collections · Voids',
        icon: <ShoppingCart className="h-4.5 w-4.5 text-orange-600" />,
      },
      {
        id: 'INVENTORY_STOCK',
        title: 'Inventory & Stock',
        subtitle: 'Stock Reconciliation · Movement · FIFO / IMEI · Damage / Loss · Returns',
        icon: <Package className="h-4.5 w-4.5 text-orange-600" />,
      },
      {
        id: 'PURCHASES_SUPPLIERS',
        title: 'Purchases & Suppliers',
        subtitle: 'Purchases · Suppliers · Payments · Product Returns',
        icon: <Truck className="h-4.5 w-4.5 text-orange-600" />,
      },
      {
        id: 'MONEY_SERVICES',
        title: 'Money Services',
        subtitle: 'Transactions · Accounts & Fee Summary',
        icon: <Send className="h-4.5 w-4.5 text-orange-600" />,
      },
      {
        id: 'EASY_LOAD',
        title: 'Easy Load',
        subtitle: 'Dynamic Providers · Transactions · Vendors · Returns',
        icon: <Zap className="h-4.5 w-4.5 text-orange-600" />,
      },
      {
        id: 'CASH_SETTLEMENTS',
        title: 'Cash & Settlements',
        subtitle: 'Cash Position · Accounts · Transfers · Settlements · User Cash',
        icon: <Wallet className="h-4.5 w-4.5 text-orange-600" />,
      },
    ];

  const activeFamilyMeta = sevenFamilies.find((f) => f.id === activeFamily);
  const supportsUserFilter =
    activeFamily !== 'HOME' &&
    activeFamily !== 'INVENTORY_STOCK' &&
    !(activeFamily === 'FINANCIAL' && (financialTab === 'trial' || financialTab === 'bs'));
  const activeUserLabel =
    supportsUserFilter && selectedUserId
      ? usersList.find((u) => u.id === selectedUserId)?.name || selectedUserId
      : 'All Users';

  return (
    <div className="space-y-3 pb-6">
      {/* Header Bar */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <div className="flex items-center gap-2 min-w-0">
          {activeFamily !== 'HOME' && (
            <button
              type="button"
              onClick={() => setActiveFamily('HOME')}
              className="p-1.5 -ml-1 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
              aria-label="Back to Report Families"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 leading-tight truncate">
              {activeFamily === 'HOME' ? 'Reports' : activeFamilyMeta?.title || 'Report'}
            </h2>
            <p className="text-[11px] text-slate-500 truncate">
              {activeFamily === 'HOME'
                ? '7 canonical read-only reporting families'
                : `${branchName} · ${dateRange.label}`}
            </p>
          </div>
        </div>
      </div>

      {/* Filters are rendered strictly inside opened Report Families, NEVER on Reporting Home */}
      {activeFamily !== 'HOME' && (
        <div className="space-y-2">
          <ReportFilterBar
            currentRange={dateRange}
            onRangeChange={setDateRange}
            selectedUserId={supportsUserFilter ? selectedUserId : undefined}
            onUserChange={supportsUserFilter ? setSelectedUserId : undefined}
            usersList={supportsUserFilter ? usersList : undefined}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            searchPlaceholder="Search invoices, users, SKUs, accounts..."
          />

          {/* Report-Specific Contextual Filters */}
          {activeFamily === 'SALES_CUSTOMERS' && (
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Customer filter"
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:border-orange-500"
              >
                <option value="ALL">All Customers</option>
                <option value="WALK_IN">Walk-In Customer</option>
                {customersList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Sale status filter"
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:border-orange-500"
              >
                <option value="ALL">All Statuses</option>
                <option value="PAID">Paid</option>
                <option value="PARTIALLY_PAID">Partially Paid</option>
                <option value="UNPAID">Unpaid</option>
                <option value="REVERSED">Reversed</option>
              </select>
            </div>
          )}

          {activeFamily === 'PURCHASES_SUPPLIERS' && (
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Supplier filter"
                value={selectedSupplierId}
                onChange={(e) => setSelectedSupplierId(e.target.value)}
                className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:border-orange-500"
              >
                <option value="ALL">All Suppliers</option>
                {suppliersList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Purchase status filter"
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:border-orange-500"
              >
                <option value="ALL">All Statuses</option>
                <option value="PAID">Paid</option>
                <option value="PARTIALLY_PAID">Partially Paid</option>
                <option value="UNPAID">Unpaid</option>
              </select>
            </div>
          )}

          {activeFamily === 'MONEY_SERVICES' && (
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Money service provider filter"
                value={selectedProviderFilter}
                onChange={(e) => setSelectedProviderFilter(e.target.value)}
                className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:border-orange-500"
              >
                <option value="ALL">All Providers</option>
                <option value="JazzCash">JazzCash</option>
                <option value="Easypaisa">Easypaisa</option>
                <option value="Bank">Bank / 1Link</option>
              </select>
              <select
                aria-label="Money service status filter"
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:border-orange-500"
              >
                <option value="ALL">All Statuses</option>
                <option value="POSTED">Posted</option>
                <option value="REVERSED">Reversed</option>
              </select>
            </div>
          )}

          {activeFamily === 'EASY_LOAD' && (
            <select
              aria-label="Easy Load provider filter"
              value={selectedProviderFilter}
              onChange={(e) => setSelectedProviderFilter(e.target.value)}
              className="w-full h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:border-orange-500"
            >
              <option value="ALL">All Providers</option>
              {providersList.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}

          {activeFamily === 'CASH_SETTLEMENTS' && (
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Account filter"
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:border-orange-500"
              >
                <option value="ALL">All Accounts</option>
                {branchAccountsList.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Settlement status filter"
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:border-orange-500"
              >
                <option value="ALL">All Settlement Statuses</option>
                <option value="PENDING">Pending</option>
                <option value="ACCEPTED">Accepted</option>
                <option value="PARTIALLY_ACCEPTED">Partially Accepted</option>
              </select>
            </div>
          )}
        </div>
      )}

      {/* REPORTING HOME — STRICTLY 7 MOBILE FAMILIES */}
      {activeFamily === 'HOME' && (
        <div className="space-y-2">
          {sevenFamilies.map((fam) => (
            <button
              key={fam.id}
              type="button"
              onClick={() => setActiveFamily(fam.id)}
              className="w-full bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs hover:border-orange-300 transition-colors cursor-pointer flex items-center justify-between gap-3 text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-9 w-9 rounded-xl bg-orange-50 border border-orange-200/80 flex items-center justify-center shrink-0">
                  {fam.icon}
                </div>
                <div className="min-w-0">
                  <span className="text-sm font-semibold text-slate-900 block truncate">
                    {fam.title}
                  </span>
                  <span className="text-[11px] text-slate-500 block truncate mt-0.5">
                    {fam.subtitle}
                  </span>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
            </button>
          ))}
        </div>
      )}

      {/* FAMILY REPORT HEADER + CONTENT */}
      {activeFamily !== 'HOME' && (
        <div className="space-y-3">
          <ReportHeader
            reportName={activeFamilyMeta?.title || 'Report'}
            subtitle={activeFamilyMeta?.subtitle}
            dateRange={dateRange}
            branchName={branchName}
            exportData={activeExportData}
            activeFilters={`User: ${activeUserLabel}${q ? ` · Search: "${q}"` : ''}`}
          />

          {activeFamily === 'FINANCIAL' && (
            <FinancialFamilyViews
              subTab={financialTab}
              onSubTabChange={setFinancialTab}
              incomeStatement={incomeStatement}
              detailedIncome={detailedIncome}
              detailedExpenses={filterSearch(detailedExpenses)}
              trialBalance={{ ...trialBalance, rows: filterSearch(trialBalance.rows) }}
              balanceSheet={balanceSheet}
              branchComparisons={branchComparisons}
              isSuperAdmin={isSuperAdmin}
              canViewProfit={canViewProfit}
            />
          )}

          {activeFamily === 'SALES_CUSTOMERS' && (
            <SalesCustomersFamilyView
              subTab={salesTab}
              onSubTabChange={setSalesTab}
              retailSummary={retailSummary}
              productSales={filterSearch(productSales)}
              invoices={filterSearch(invoices)}
              receivables={filterSearch(customerOutstanding)}
              collections={filterSearch(customerCollections)}
              voids={filterSearch(customerVoids)}
              canViewProfit={canViewProfit}
              onNavigateHash={navigateHash}
            />
          )}

          {activeFamily === 'INVENTORY_STOCK' && (
            <InventoryStockFamilyView
              subTab={invTab}
              onSubTabChange={setInvTab}
              valuation={inventoryVal}
              reconciliationRows={filterSearch(stockReconRows)}
              movements={filterSearch(stockMovements)}
              fifoLayers={filterSearch(fifoLayers)}
              imeiRows={filterSearch(imeiRows)}
              damageLossRows={filterSearch(damageLossRows)}
              stockReturnsRows={filterSearch(stockReturnsRows)}
              onNavigateHash={navigateHash}
            />
          )}

          {activeFamily === 'PURCHASES_SUPPLIERS' && (
            <PurchasesSuppliersFamilyView
              subTab={purTab}
              onSubTabChange={setPurTab}
              summary={purchasesSummary}
              vouchers={filterSearch(purchaseVouchers)}
              suppliers={filterSearch(supplierOutstanding)}
              payments={filterSearch(supplierPayments)}
              returns={filterSearch(purchaseReturns)}
              onNavigateHash={navigateHash}
            />
          )}

          {activeFamily === 'MONEY_SERVICES' && (
            <MoneyServicesFamilyView
              subTab={msTab}
              onSubTabChange={setMsTab}
              summary={msSummary}
              transactions={filterSearch(msTransactions)}
              providers={filterSearch(msProviders)}
              onOpenTxnDetail={(id) =>
                navigateHash(`#/management/money-services/${encodeURIComponent(id)}?from=reports`)
              }
            />
          )}

          {activeFamily === 'EASY_LOAD' && (
            <EasyLoadFamilyView
              subTab={elTab}
              onSubTabChange={setElTab}
              summary={elSummary}
              providers={filterSearch(elProviders)}
              loadBalances={filterSearch(elLoadBalances)}
              purchases={filterSearch(elPurchases)}
              packages={filterSearch(elPackages)}
              transactions={filterSearch(elTransactions)}
              vendorRows={filterSearch(elVendors)}
              vendorReturns={filterSearch(elReturns)}
              onOpenCustomerDetail={(cId) =>
                navigateHash(`#/management/sales/customers/${encodeURIComponent(cId)}?from=reports`)
              }
            />
          )}

          {activeFamily === 'CASH_SETTLEMENTS' && (
            <CashSettlementsFamilyView
              subTab={cashTab}
              onSubTabChange={setCashTab}
              custodyBreakdown={custodyBreakdown}
              reconciliation={reconciliation}
              accountItems={filterSearch(accountItems)}
              ledgerEntries={filterSearch(accountLedger)}
              transfers={filterSearch(transfers)}
              cashTransfers={filterSearch(cashTransfers)}
              settlements={filterSearch(settlements)}
              userCashRows={filterSearch(userCashRows)}
            />
          )}
        </div>
      )}
    </div>
  );
};
