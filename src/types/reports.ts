/**
 * Reports, Analytics & Business Reconciliation Types
 * Laghari Communication Management System
 */

export type DateRangePreset = 'TODAY' | 'YESTERDAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'CUSTOM';

export interface DateRangeFilter {
  preset: DateRangePreset;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  label: string;
}

export interface ReportFilterParams {
  branchId: string; // 'ALL' or branchId
  dateRange: DateRangeFilter;
  userId?: string;
  shiftId?: string;
  paymentAccountId?: string;
  status?: string;
  searchQuery?: string;
}

export type ReportCategory =
  | 'HOME'
  | 'FINANCIAL'
  | 'SALES_CUSTOMERS'
  | 'INVENTORY_STOCK'
  | 'PURCHASES_SUPPLIERS'
  | 'CASH_SETTLEMENTS'
  | 'OVERVIEW'
  | 'SALES'
  | 'INVENTORY'
  | 'PURCHASES'
  | 'MONEY_SERVICES'
  | 'EASY_LOAD'
  | 'EXPENSES'
  | 'ACCOUNTS'
  | 'SHIFTS_SETTLEMENTS'
  | 'AUDIT'
  | 'BRANCH_COMPARISON';

export type ReportExportFormat = 'PDF' | 'EXCEL' | 'PRINT';

export interface ExportMetadata {
  reportName: string;
  businessName: string;
  branchScope: string;
  dateRangeLabel: string;
  activeFilters: string;
  generatedBy: string;
  generatedAt: string;
  format: ReportExportFormat;
}

// 1. Daily Business Summary & Financial Statements
export interface DailyRetailSummary {
  grossSales: number;
  discounts: number;
  returns: number;
  returnedNetSales: number;
  reversedNetSales: number;
  netSalesBeforeTax: number;
  taxCharged: number;
  returnedTax: number;
  reversedTax: number;
  taxCollected: number; // Net Sales Tax Liability = Tax Charged - Returned Tax - Reversed Tax
  grossCollections: number;
  refundsPaidOut: number;
  netCollections: number;
  grandCustomerCollection: number; // Net Collections
  cogs: number;
  grossRetailProfit: number;
  invoicesCount: number;
  itemsSoldCount: number;
  averageInvoiceValue: number;
}

export interface IncomeStatementReport {
  branchId: string;
  dateRangeLabel: string;
  grossRetailSales: number;
  discounts: number;
  returnedNetSales: number;
  reversedNetSales: number;
  totalReturnsAndReversalsNet: number;
  netRetailSales: number;
  retailCOGS: number;
  retailGrossProfit: number;
  moneyServiceFeeIncome: number;
  easyLoadServiceFeeIncome: number;
  providerCommissionIncome: number;
  easyLoadPurchaseDiscounts?: number;
  easyLoadVendorReturnLosses?: number;
  easyLoadNetLoadAdjustment?: number;
  otherApprovedOperatingIncome: number;
  totalServiceIncome: number;
  totalIncome?: number;
  totalOperatingIncome: number;
  operatingExpenses: number;
  operatingProfit: number;
  // Separate Tax Liability Summary (Never Income)
  salesTaxCharged: number;
  returnedTax: number;
  reversedTax: number;
  netSalesTaxLiability: number;
}

export interface DashboardCanonicalKpis {
  todayNetRetailSales: number;
  todayCollections: number; // Net Collections (Today SalesPayment applied minus Today Cash/Account Refunds)
  todayGrossCollections: number;
  todayCollectionsLabel: 'Net Collections' | 'Gross Collections';
  todayRetailGrossProfit: number;
  todayOperatingProfit: number;
  todayOperatingExpenses: number;
  moneyServiceFeeIncome: number;
  easyLoadIncome: number;
  totalCustomerReceivables: number;
  totalSupplierPayables: number;
  easyLoadVendorPayables?: number;
  easyLoadVendorAdvances?: number;
  totalPhysicalCash: number;
  branchAvailableCash?: number;
  managementSafeCash: number;
  superAdminCustody: number;
  adminCustody: number;
  salesCustody: number;
  cashInTransit?: number;
  cashInTransitInbound?: number;
  cashInTransitOutbound?: number;
  bankOnlineBalances: number;
  jazzCashBalance: number;
  easypaisaBalance: number;
  loadWalletFloat: number;
  fifoInventoryCostValue: number;
  lowStockCount: number;
  activeShiftsCount: number;
  pendingSettlementsCount: number;
  pendingReversalsCount: number;
  cashVariance: number;
}

export interface DailyServicesSummary {
  moneyServiceSendVolume: number;
  moneyServiceCashOutVolume: number;
  moneyServicePrincipalVolume: number;
  moneyServiceFeeIncome: number;
  moneyServiceCount: number;
  easyLoadFaceValue: number;
  easyLoadCustomerCollection: number;
  easyLoadFeeIncome: number;
  easyLoadProviderCommission: number;
  easyLoadCount: number;
  totalServiceIncome: number; // MS fee + EasyLoad fee + Provider commission
}

export interface DailyExpensesSummary {
  totalOperatingExpenses: number;
  expensesCount: number;
  categoryBreakdown: { category: string; amount: number; count: number }[];
}

export interface DailyBusinessSummary {
  dateRangeLabel?: string;
  branchId?: string;
  branchName?: string;
  retail: DailyRetailSummary;
  services: DailyServicesSummary;
  moneyServices?: DailyServicesSummary;
  easyLoad?: DailyServicesSummary;
  expenses: DailyExpensesSummary;
  operatingProfitView: number; // Gross Retail Profit + Total Service Income - Operating Expenses
  consolidated?: {
    totalRetailSales: number;
    totalServiceIncome: number;
    totalGrossProfit: number;
    totalOperatingExpenses: number;
    operatingProfitView: number;
  };
}

export type DailyBusinessSummaryData = DailyBusinessSummary;

export interface AccountTransferSummary {
  totalTransfersCount: number;
  totalTransferredAmount: number;
  internalDeposits: number;
  cashToBankTotal: number;
  bankToCashTotal: number;
  walletTopupsTotal: number;
  settlementOutTotal: number;
}

// 2. Daily Account Reconciliation
export type ReconciliationVerificationStatus =
  | 'BALANCED'
  | 'VARIANCE'
  | 'LEDGER_ONLY'
  | 'UNVERIFIED'
  | 'PENDING';

export interface AccountReconciliationItem {
  accountId: string;
  accountName: string;
  accountType: string;
  custodyTier?: string;
  branchId: string;
  provider?: string;
  openingBalance: number;
  moneyIn: number;
  moneyOut: number;
  expectedClosing: number;
  actualClosing: number;
  variance: number;
  isIndependentActual: boolean;
  reconciliationStatus: ReconciliationVerificationStatus;
  verificationNote: string;
}

export interface DailyReconciliationData {
  dateRangeLabel?: string;
  branchId?: string;
  branchName?: string;
  overallStatus?: ReconciliationVerificationStatus;
  cashReconciliation: {
    openingCash: number;
    posCollections: number;
    cashSalesReceipts: number;
    customerCreditCollections: number;
    moneyServiceCashIn: number;
    moneyServiceCashOut: number;
    easyLoadCollections: number;
    easyLoadCashIn: number;
    expenses: number;
    expensesPaidCash: number;
    supplierPayments: number;
    supplierPaymentsCash: number;
    purchasePayments: number;
    purchaseRefunds: number;
    customerRefunds: number;
    refunds: number;
    transfersIn: number;
    transfersOut: number;
    cashTransfersIn?: number;
    cashTransfersOut?: number;
    cashInTransitAmount?: number;
    cashToBankDeposits: number;
    settlementsIn: number;
    settlementsOut: number;
    reversals: number;
    otherAdjustmentsIn: number;
    otherAdjustmentsOut: number;
    totalCashIn: number;
    totalCashOut: number;
    expectedClosingCash: number;
    actualClosingCash: number;
    actualCashCounted: number;
    cashVariance: number;
    physicalCashAccounts: AccountReconciliationItem[];
  };
  accountItems: AccountReconciliationItem[];
  accountReconciliations?: AccountReconciliationItem[];
  shiftsSummary?: {
    totalShiftsCount: number;
    closedShiftsCount: number;
    shiftVarianceTotal: number;
  };
  settlementsSummary?: {
    pendingSettlementsCount: number;
    totalPendingAmount: number;
  };
  internalTransfersSummary?: {
    transfersCount: number;
    totalTransferred: number;
  };
  totalExpectedLiquid: number;
  totalActualLiquid: number;
  totalNetVariance: number;
}

// 3. Product Sales Line
export interface ProductSaleRow {
  productId: string;
  productName: string;
  sku: string;
  categoryName: string;
  quantitySold: number;
  unitCost: number;
  unitPrice: number;
  netSales: number;
  cogs: number;
  grossProfit: number;
  marginPct: number;
  imeiCount: number;
}

// 4. Phone / IMEI Sale Row
export interface PhoneSaleRow {
  invoiceNo: string;
  date: string;
  productName: string;
  imei: string;
  serial?: string;
  condition: string;
  cost: number;
  salePrice: number;
  grossProfit: number;
  customerName: string;
  branchName: string;
}

// 5. Stock Movement Ledger Row
export interface StockMovementReportRow {
  movementNo: string;
  date: string;
  movementType: string;
  productName: string;
  sku: string;
  quantityEffect: number;
  unitCostSnapshot: number;
  totalCostValuation: number;
  sourceType: string;
  sourceReference: string;
  branchName: string;
  userName: string;
}

// 6. Supplier Outstanding Row
export interface SupplierOutstandingRow {
  supplierId: string;
  supplierCode: string;
  supplierName: string;
  contactPerson: string;
  phone: string;
  openingPayable: number;
  creditPurchases: number;
  supplierPayments: number;
  purchaseReturns: number;
  adjustments: number;
  currentPayable: number;
  lastTransactionDate?: string;
}

// 7. Money Service Provider Row
export interface MoneyServiceProviderRow {
  providerId: string;
  providerName: string;
  sendVolume: number;
  cashOutVolume: number;
  totalVolume: number;
  feeIncome: number;
  transactionCount: number;
}

// 8. Easy Load Network Row
export interface EasyLoadNetworkRow {
  providerId: string;
  providerName: string;
  faceValue: number;
  customerCharged: number;
  feeIncome: number;
  providerCommission: number;
  count: number;
  successRate: number;
}

// 9. Operator Performance Row
export interface OperatorPerformanceRow {
  userId: string;
  userName: string;
  role: string;
  branchName: string;
  salesVolume: number;
  invoiceCount: number;
  moneyServiceCount: number;
  moneyServiceFeeIncome: number;
  easyLoadCount: number;
  expenseEntries: number;
  reversalRequests: number;
  shiftVarianceTotal: number;
}

// 10. Cross-Module Reversal & Audit Row
export interface CentralReversalRow {
  id: string;
  module:
    | 'SALES'
    | 'CUSTOMER_RETURN'
    | 'PURCHASE_RETURN'
    | 'MONEY_SERVICES'
    | 'EASY_LOAD'
    | 'EXPENSE'
    | 'STOCK'
    | 'SETTLEMENT';
  originalReference: string;
  action?: string;
  originalAmount: number;
  financialEffect?: string;
  reversalReason: string;
  requestedBy: string;
  approvedBy?: string;
  postedBy?: string;
  branchId?: string;
  branchName?: string;
  timestamp: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVERSED' | 'POSTED';
}

// 11. Branch Comparison Row (Super Admin)
export interface BranchComparisonRow {
  branchId: string;
  branchName: string;
  netSales: number;
  collections: number;
  retailCOGS: number;
  grossProfit: number;
  moneyServiceFee: number;
  easyLoadFee: number;
  providerCommission: number;
  easyLoadIncome: number;
  operatingProfit: number;
  expenses: number;
  customerReceivables: number;
  supplierPayable: number;
  inventoryValuation: number;
  physicalCash: number;
  expectedCash: number;
  cashVariance: number;
  activeShiftsCount: number;
  invoicesCount: number;
}

export interface CustomerCollectionReportRow {
  paymentId: string;
  receiptNo: string;
  invoiceNo: string;
  customerId?: string;
  customerName: string;
  branchId: string;
  paymentMethod: string;
  paymentAccountName: string;
  appliedAmount: number;
  sourceType: string;
  collectedAt: string;
  collectorName: string;
}

export interface CustomerOutstandingReportRow {
  customerId: string;
  customerName: string;
  mobile: string;
  branchId: string;
  closingBalance: number;
  receivableBalance: number;
  advanceBalance: number;
  openInvoicesCount: number;
}

export interface CustomerVoidReportRow {
  id: string;
  voidRef: string;
  invoiceId: string;
  originalInvoiceNo: string;
  customerName: string;
  productSummary: string;
  imeisSummary?: string;
  quantity: number;
  originalSaleValue: number;
  voidValue: number;
  outstandingReduction: number;
  actualRefund: number;
  refundSource: string;
  stockResult: string;
  voidReasonType: 'WRONG_ENTRY' | 'DUPLICATE_SALE' | 'CUSTOMER_PRODUCT_RETURN' | 'OTHER';
  voidReasonTypeLabel: string;
  narration: string;
  voidedBy: string;
  voidedByRole?: string;
  branchId: string;
  branchName: string;
  timestamp: string;
  status: 'POSTED' | 'PENDING' | 'REJECTED';
}
