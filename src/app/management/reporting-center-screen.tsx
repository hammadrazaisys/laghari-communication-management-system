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

import React, { useState, useEffect, useMemo, useCallback } from 'react';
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
  AlertCircle,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { reportApiService } from '../../services/reports/reportApiService';
import { DateRangeFilter, ReportCategory } from '../../types/reports';
import { reportDateRangeService } from '../../services/reports/reportDateRangeService';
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

  const [centerData, setCenterData] = useState<any | null>(null);
  const [isLoadingCenter, setIsLoadingCenter] = useState(false);
  const [centerError, setCenterError] = useState<string | null>(null);

  const loadCenter = useCallback(() => {
    if (!session?.token) return;
    const scope = isSuperAdmin ? currentBranchId : session?.assignedBranch || '';
    setIsLoadingCenter(true);
    setCenterError(null);
    reportApiService
      .getCenter({
        branchId: scope,
        userId: selectedUserId,
        from: dateRange.startDate,
        to: dateRange.endDate,
      })
      .then((res) => {
        if (res?.success) {
          setCenterData(res);
        } else {
          setCenterError('Unable to load reporting data from PostgreSQL.');
        }
      })
      .catch((err: unknown) => {
        setCenterError(err instanceof Error ? err.message : 'Unable to load reporting data.');
      })
      .finally(() => {
        setIsLoadingCenter(false);
      });
  }, [currentBranchId, isSuperAdmin, session?.token, session?.assignedBranch, dateRange.startDate, dateRange.endDate, selectedUserId]);

  useEffect(() => {
    loadCenter();
  }, [loadCenter]);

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

  const usersList: Array<{ id: string; name: string }> = useMemo(
    () => (centerData?.usersList || []) as Array<{ id: string; name: string }>,
    [centerData?.usersList]
  );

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

  // Canonical Live PostgreSQL Queries (zero mock/localStorage reads)
  const emptyIncomeStatement = {
    branchId: currentBranchId,
    dateRangeLabel: dateRange.label,
    grossRetailSales: 0,
    salesReturns: 0,
    netRetailSales: 0,
    retailCOGS: 0,
    retailGrossProfit: 0,
    moneyServiceFeeIncome: 0,
    easyLoadServiceFeeIncome: 0,
    providerCommissionIncome: 0,
    totalServiceIncome: 0,
    operatingExpenses: 0,
    totalIncome: 0,
    operatingProfit: 0,
    netProfit: 0,
  };
  const fin = centerData?.financial;
  const incomeStatement = fin?.incomeStatement || emptyIncomeStatement;
  const detailedIncome = fin?.detailedIncome || [];
  const detailedExpenses = fin?.detailedExpenses || [];
  const trialBalance = fin?.trialBalance || {
    branchId: currentBranchId,
    dateRangeLabel: dateRange.label,
    rows: [],
    totalDebitTurnover: 0,
    totalCreditTurnover: 0,
    totalClosingDebit: 0,
    totalClosingCredit: 0,
    difference: 0,
    isBalanced: true,
    unbalancedEntriesCount: 0,
  };
  const balanceSheet = fin?.balanceSheet || {
    branchId: currentBranchId,
    asOfDate: dateRange.endDate,
    assets: {
      physicalCash: 0, cashInTransit: 0, bankOnline: 0, digitalWallets: 0,
      easyLoadCostBasis: 0, easyLoadOperationalFaceValue: 0, inventoryCostValue: 0,
      customerReceivables: 0, supplierAdvances: 0, loadVendorAdvances: 0,
      commissionReceivable: 0, items: [], totalAssets: 0,
    },
    liabilities: {
      supplierPayables: 0, loadVendorPayables: 0, customerAdvances: 0,
      items: [], totalLiabilities: 0,
    },
    equity: {
      openingCapitalAndSeedBaseline: 0, currentPeriodOperatingProfit: 0,
      inventoryAndVarianceAdjustments: 0, netRetainedEarnings: 0,
      items: [], totalEquity: 0,
    },
    totalLiabilitiesAndEquity: 0,
    difference: 0,
    isBalanced: true,
  };
  const branchComparisons = isSuperAdmin ? (fin?.branchComparisons || []) : [];

  const sc = centerData?.salesCustomers;
  const retailSummary = sc?.retailSummary || {
    grossSales: 0, discountsTotal: 0, netSalesBeforeTax: 0, salesReturnsTotal: 0,
    taxCollected: 0, grandTotal: 0, totalCOGS: 0, grossRetailProfit: 0,
    invoicesCount: 0, itemsSoldCount: 0, grossCollections: 0, netCollections: 0,
  };
  const productSales = sc?.productSales || [];
  const invoices = (sc?.invoices || []).filter(
    (inv: any) =>
      (selectedCustomerId === 'ALL' ||
        (selectedCustomerId === 'WALK_IN' ? !inv.customerId : inv.customerId === selectedCustomerId)) &&
      (selectedStatus === 'ALL' || inv.status === selectedStatus)
  );
  const customerOutstanding = (sc?.receivables || []).filter(
    (c: any) => selectedCustomerId === 'ALL' || c.customerId === selectedCustomerId
  );
  const customerCollections = (sc?.collections || []).filter(
    (c: any) => selectedCustomerId === 'ALL' || c.customerId === selectedCustomerId
  );
  const customerVoids = (sc?.voids || []).filter(
    (v: any) => selectedStatus === 'ALL' || v.status === selectedStatus
  );

  const invData = centerData?.inventoryStock;
  const inventoryVal = invData?.valuation || {
    totalSkus: 0, totalUnits: 0, totalCostValuation: 0, lowStockCount: 0, outOfStockCount: 0,
  };
  const stockReconRows = invData?.reconciliationRows || [];
  const stockMovements = invData?.movements || [];
  const fifoLayers = invData?.fifoLayers || [];
  const imeiRows = invData?.imeiRows || [];
  const damageLossRows = invData?.damageLossRows || [];
  const stockReturnsRows = invData?.stockReturnsRows || [];

  const psData = centerData?.purchasesSuppliers;
  const purchasesSummary = psData?.summary || {
    totalPurchasesValue: 0, totalSupplierPayments: 0, returnsValue: 0,
  };
  const purchaseVouchers = (psData?.vouchers || []).filter(
    (p: any) =>
      (selectedSupplierId === 'ALL' || p.supplierId === selectedSupplierId) &&
      (selectedStatus === 'ALL' || p.status === selectedStatus)
  );
  const supplierOutstanding = (psData?.suppliers || []).filter(
    (s: any) => selectedSupplierId === 'ALL' || s.supplierId === selectedSupplierId
  );
  const supplierPayments = (psData?.payments || []).filter(
    (p: any) => selectedSupplierId === 'ALL' || p.supplierId === selectedSupplierId
  );
  const purchaseReturns = (psData?.returns || []).filter(
    (r: any) => selectedSupplierId === 'ALL' || r.supplierId === selectedSupplierId
  );

  const msData = centerData?.moneyServices;
  const msSummary = msData?.summary || {
    principalVolume: 0, feeIncome: 0, postedCount: 0, outstandingReceivables: 0,
  };
  const msProviders = (msData?.providers || []).filter(
    (p: any) =>
      selectedProviderFilter === 'ALL' ||
      String(p.providerName || '').toLowerCase().includes(selectedProviderFilter.toLowerCase())
  );
  const msTransactions = (msData?.transactions || []).filter(
    (t: any) =>
      (selectedProviderFilter === 'ALL' ||
        String(t.providerName || '').toLowerCase().includes(selectedProviderFilter.toLowerCase())) &&
      (selectedStatus === 'ALL' || t.status === selectedStatus)
  );

  const elData = centerData?.easyLoad;
  const elSummary = elData?.summary || {
    faceValue: 0, totalIncome: 0, marginProfit: 0, providerCommission: 0, totalVendorPayables: 0,
  };
  const elProviders = (elData?.providers || []).filter(
    (n: any) =>
      selectedProviderFilter === 'ALL' ||
      n.providerId === selectedProviderFilter ||
      String(n.providerName || '').toLowerCase() === selectedProviderFilter.toLowerCase()
  );
  const elLoadBalances = elData?.loadBalances || [];
  const elPurchases = (elData?.purchases || []).filter(
    (p: any) => selectedProviderFilter === 'ALL' || p.providerId === selectedProviderFilter
  );
  const elPackages = (elData?.packages || []).filter(
    (p: any) => selectedProviderFilter === 'ALL' || p.providerId === selectedProviderFilter
  );
  const elTransactions = (elData?.transactions || []).filter(
    (t: any) => selectedProviderFilter === 'ALL' || t.providerId === selectedProviderFilter
  );
  const elVendors = elData?.vendorRows || [];
  const elReturns = elData?.vendorReturns || [];

  const csData = centerData?.cashSettlements;
  const custodyBreakdown = csData?.custodyBreakdown || {
    totalPhysicalCash: 0, managementSafeCash: 0, superAdminCustodyCash: 0,
    adminCustodyCash: 0, salesCustodyCash: 0, cashInTransit: 0,
  };
  const reconciliation = csData?.reconciliation || {
    dateRangeLabel: dateRange.label,
    cashReconciliation: { expectedClosingCash: 0, cashVariance: 0 },
  };
  const accountItems = (csData?.accountItems || []).filter(
    (a: any) => selectedAccountId === 'ALL' || a.accountId === selectedAccountId
  );
  const accountLedger = (csData?.ledgerEntries || []).filter(
    (e: any) => selectedAccountId === 'ALL' || e.accountId === selectedAccountId
  );
  const transfers = csData?.transfers || [];
  const cashTransfers = csData?.cashTransfers || [];
  const settlements = (csData?.settlements || []).filter(
    (s: any) => selectedStatus === 'ALL' || s.status === selectedStatus
  );
  const userCashRows = csData?.userCashRows || [];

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
            ...balanceSheet.assets.items.map((i: any) => ({ section: 'Asset', ...i })),
            ...balanceSheet.liabilities.items.map((i: any) => ({ section: 'Liability', ...i })),
            ...balanceSheet.equity.items.map((i: any) => ({ section: 'Equity', ...i })),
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
                ? '7 canonical PostgreSQL reporting families'
                : `${branchName} · ${dateRange.label}`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadCenter}
          disabled={isLoadingCenter}
          className="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 flex items-center justify-center cursor-pointer disabled:opacity-50 shrink-0"
          aria-label="Refresh reports"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoadingCenter ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {centerError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{centerError}</span>
          </span>
          <button
            type="button"
            onClick={loadCenter}
            className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-semibold text-[11px] cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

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

          {/* System Audit Trail — Permission-aware Management Entry (NEW-BUG-REP-01) */}
          {(session?.user.role === 'SUPER_ADMIN' || session?.user.role === 'ADMIN') && (
            <button
              type="button"
              onClick={() => navigateHash('#/management/scanner/audit')}
              className="w-full bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs hover:border-orange-300 transition-colors cursor-pointer flex items-center justify-between gap-3 text-left"
              data-testid="open-audit-trail-btn"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-9 w-9 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0">
                  <ShieldCheck className="h-4 w-4 text-slate-700" />
                </div>
                <div className="min-w-0">
                  <span className="text-sm font-semibold text-slate-900 block truncate">
                    System Audit Trail
                  </span>
                  <span className="text-[11px] text-slate-500 block truncate mt-0.5">
                    {isSuperAdmin
                      ? 'Global PostgreSQL audit logs, actions & actor attribution'
                      : 'Branch-scoped PostgreSQL audit logs & actor attribution'}
                  </span>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
            </button>
          )}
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
