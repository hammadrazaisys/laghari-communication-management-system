/**
 * System-Managed Chart of Accounts, Journal Projection & General Ledger Types
 * Laghari Communication Management System
 *
 * Strictly read-only / behind-the-scenes accounting projection over canonical posted operational
 * transactions (no duplicate financial state; no manual debit/credit entry required in POS/counter forms).
 */

export type AccountCategory = 'ASSETS' | 'LIABILITIES' | 'INCOME' | 'EXPENSES' | 'EQUITY';
export type NormalBalance = 'DEBIT' | 'CREDIT';

export type SystemAccountLinkedType =
  | 'PHYSICAL_CASH'
  | 'CASH_IN_TRANSIT'
  | 'BANK_ONLINE'
  | 'DIGITAL_WALLET'
  | 'LOAD_WALLET_COST'
  | 'INVENTORY_ASSET'
  | 'STOCK_IN_TRANSIT'
  | 'CUSTOMER_RECEIVABLE'
  | 'SUPPLIER_ADVANCE'
  | 'LOAD_VENDOR_ADVANCE'
  | 'COMMISSION_RECEIVABLE'
  | 'SUPPLIER_PAYABLE'
  | 'LOAD_VENDOR_PAYABLE'
  | 'CUSTOMER_ADVANCE'
  | 'OPENING_EQUITY'
  | 'RETAINED_EARNINGS'
  | 'RETAIL_SALES'
  | 'MONEY_SERVICE_FEE'
  | 'EASY_LOAD_INCOME'
  | 'OTHER_INCOME'
  | 'RETAIL_COGS'
  | 'OPERATING_EXPENSE'
  | 'INVENTORY_WRITE_OFF'
  | 'CASH_VARIANCE';

export interface AccountingAccount {
  id: string;
  code: string;
  name: string;
  category: AccountCategory;
  normalBalance: NormalBalance;
  description?: string;
  isSystemAccount: boolean;
  isCoreAccount: boolean;
  linkedDomainType?: SystemAccountLinkedType;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
}

export interface CreateAccountingAccountInput {
  code: string;
  name: string;
  category: AccountCategory;
  description?: string;
}

export interface JournalLine {
  id: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  category: AccountCategory;
  debit: number;
  credit: number;
  branchId: string;
  subledgerAccountId?: string;
  memo?: string;
}

export type JournalSourceType =
  | 'OPENING_BASELINE'
  | 'POS_SALE'
  | 'CUSTOMER_PAYMENT'
  | 'CUSTOMER_ADVANCE'
  | 'SALES_RETURN'
  | 'SALES_REVERSAL'
  | 'PURCHASE'
  | 'SUPPLIER_PAYMENT'
  | 'PURCHASE_RETURN'
  | 'EXPENSE'
  | 'EXPENSE_REVERSAL'
  | 'MONEY_SERVICE'
  | 'MONEY_SERVICE_COLLECTION'
  | 'MONEY_SERVICE_REVERSAL'
  | 'EASY_LOAD_PURCHASE'
  | 'EASY_LOAD_VENDOR_PAYMENT'
  | 'EASY_LOAD_VENDOR_RETURN'
  | 'EASY_LOAD_SALE'
  | 'EASY_LOAD_COLLECTION'
  | 'EASY_LOAD_REVERSAL'
  | 'INTERNAL_TRANSFER'
  | 'INTER_BRANCH_CASH_DISPATCH'
  | 'INTER_BRANCH_CASH_RECEIVE'
  | 'SETTLEMENT'
  | 'INVENTORY_ADJUSTMENT';

export interface JournalEntry {
  id: string;
  entryNo: string;
  timestamp: string;
  branchId: string;
  sourceType: JournalSourceType;
  sourceId: string;
  reference: string;
  description: string;
  actorUserId: string;
  actorUserName: string;
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
  isBalanced: boolean;
}

export interface TrialBalanceRow {
  accountId: string;
  accountCode: string;
  accountName: string;
  category: AccountCategory;
  normalBalance: NormalBalance;
  debitTurnover: number;
  creditTurnover: number;
  closingDebit: number;
  closingCredit: number;
  netBalance: number;
}

export interface TrialBalanceReport {
  branchId: string;
  dateRangeLabel: string;
  rows: TrialBalanceRow[];
  totalDebitTurnover: number;
  totalCreditTurnover: number;
  totalClosingDebit: number;
  totalClosingCredit: number;
  difference: number;
  isBalanced: boolean;
  unbalancedEntriesCount: number;
}

export interface BalanceSheetLineItem {
  accountCode: string;
  label: string;
  amount: number;
  note?: string;
}

export interface BalanceSheetReport {
  branchId: string;
  asOfDate: string;
  assets: {
    physicalCash: number;
    cashInTransit: number;
    bankOnline: number;
    digitalWallets: number;
    easyLoadCostBasis: number;
    easyLoadOperationalFaceValue: number;
    inventoryCostValue: number;
    customerReceivables: number;
    supplierAdvances: number;
    loadVendorAdvances: number;
    commissionReceivable: number;
    stockInTransit?: number;
    interBranchClearing?: number;
    items: BalanceSheetLineItem[];
    totalAssets: number;
  };
  liabilities: {
    supplierPayables: number;
    loadVendorPayables: number;
    customerAdvances: number;
    items: BalanceSheetLineItem[];
    totalLiabilities: number;
  };
  equity: {
    openingCapitalAndSeedBaseline: number;
    currentPeriodOperatingProfit: number;
    inventoryAndVarianceAdjustments: number;
    netRetainedEarnings: number;
    items: BalanceSheetLineItem[];
    totalEquity: number;
  };
  totalLiabilitiesAndEquity: number;
  difference: number;
  isBalanced: boolean;
}

export interface CashBookEntryRow {
  id: string;
  timestamp: string;
  branchId: string;
  branchName: string;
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
  runningBalance: number;
}

export interface CashBookReport {
  branchId: string;
  dateRangeLabel: string;
  openingCash: number;
  totalCashIn: number;
  totalCashOut: number;
  closingCash: number;
  entries: CashBookEntryRow[];
}

export interface DetailedIncomeLine {
  code: string;
  category: string;
  sourceModule: string;
  grossAmount: number;
  deductionCost: number;
  netIncome: number;
  notes: string;
}

export interface DetailedExpenseLine {
  id: string;
  expenseNo: string;
  date: string;
  category: string;
  payeeVendor: string;
  description: string;
  paymentAccountName: string;
  branchId: string;
  branchName: string;
  userId: string;
  userName: string;
  amount: number;
}

export interface UserCashOverviewRow {
  userId: string;
  userName: string;
  role: string;
  branchId: string;
  branchName: string;
  accountId: string;
  accountName: string;
  custodyTier: string;
  openingCarry: number;
  cashIn: number;
  cashOut: number;
  settlementsOut: number;
  pendingSettlement: number;
  currentCashHeld: number;
  variance: number;
}

