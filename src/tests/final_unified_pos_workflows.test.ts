/**
 * Final Unified POS & Sales Operations Cleanup Verification Suite
 * Covers Tests A through V for the canonical single-counter Sales Portal UX:
 * - Bottom navigation consolidation (Home | POS | Scan | History | More)
 * - Unified POS / Counter operational modes (Sale | Easy Load | Money Transfer)
 * - Preserved separation of all 3 canonical accounting engines
 * - Scanner Draft -> Review -> Confirm enforcement
 * - Customer quick-create & Walk-In credit prevention
 * - Unposted Cancel Sale (zero mutation) vs Void/Reverse vs Customer Return separation
 * - Live Home Quick Actions & History canonical aggregation
 * - Zero duplicate standalone Sales Money / Easy Load operational routes
 */

class MockStorage implements Storage {
  private store: Map<string, string> = new Map();
  get length(): number {
    return this.store.size;
  }
  clear(): void {
    this.store.clear();
  }
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }
}

if (typeof globalThis.localStorage === 'undefined' || !globalThis.localStorage.setItem) {
  (globalThis as any).localStorage = new MockStorage();
}
if (typeof globalThis.sessionStorage === 'undefined' || !globalThis.sessionStorage.setItem) {
  (globalThis as any).sessionStorage = new MockStorage();
}

import * as fs from 'node:fs';
import * as path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  ROUTES,
  SALES_BOTTOM_ROUTES,
  SALES_SECONDARY_ROUTES,
  SALES_POS_MODE_ALIASES,
  getDefaultRouteForUser,
  parseSalesPosRoute,
  resolveRouteAccess,
} from '../constants/routes';
import { ROLE_PERMISSIONS } from '../constants/permissions';
import { AuthProvider } from '../store/authContext';
import { BranchProvider } from '../store/branchContext';
import { SalesLayout } from '../components/layout/sales-layout';
import { SalesPosScreen } from '../app/sales/sales-pos-screen';
import { posCartService } from '../services/sales/posCartService';
import { salesCalculationService } from '../services/sales/salesCalculationService';
import { salesMockService } from '../services/sales/salesMockService';
import { stockMovementMockService } from '../services/inventory/stockMovementMockService';
import { inventoryDeviceMockService } from '../services/inventory/inventoryDeviceMockService';
import { salesReturnMockService } from '../services/sales/salesReturnMockService';
import { salesReversalMockService } from '../services/sales/salesReversalMockService';
import { customerMockService } from '../services/customer/customerMockService';
import { customerLedgerMockService } from '../services/customer/customerLedgerMockService';
import { productMockService } from '../services/inventory/productMockService';
import { inventoryStockService } from '../services/inventory/inventoryStockService';
import { shiftMockService, ShiftRecord } from '../services/shift/shiftMockService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { easyLoadMockService } from '../services/easyLoad/easyLoadMockService';
import { loadAccountMockService } from '../services/easyLoad/loadAccountMockService';
import { moneyServiceMockService } from '../services/moneyService/moneyServiceMockService';
import { moneyServiceDraftService } from '../services/moneyService/moneyServiceDraftService';
import { feeRuleMockService } from '../services/fee/feeRuleMockService';
import { salesReportService } from '../services/reports/salesReportService';
import { financialReportService } from '../services/reports/financialReportService';
import { ReceiptExtractionResult } from '../types/moneyService';
import { seedLegacyTestData } from './fixtures/seedLegacyTestData';

seedLegacyTestData();

let passed = 0;
let failed = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${message}`);
    failed++;
  }
}

const salesUser = {
  id: 'USR-SL-001',
  role: 'SALES' as const,
  defaultPortal: 'SALES' as const,
  permissions: ROLE_PERMISSIONS.SALES,
  assignedBranch: 'BR-001',
};

const salesUserNoExpenses = {
  id: 'USR-SL-NOEXP',
  role: 'SALES' as const,
  defaultPortal: 'SALES' as const,
  permissions: ROLE_PERMISSIONS.SALES.filter(
    (p) => p !== 'CREATE_EXPENSE' && p !== 'VIEW_EXPENSES'
  ),
  assignedBranch: 'BR-001',
};

const adminUser = {
  id: 'USR-AD-001',
  role: 'ADMIN' as const,
  defaultPortal: 'MANAGEMENT' as const,
  permissions: ROLE_PERMISSIONS.ADMIN,
  assignedBranch: 'BR-001',
};

function makeDateRange() {
  const start = new Date('2020-01-01T00:00:00.000Z');
  const end = new Date('2035-12-31T23:59:59.999Z');
  return {
    preset: 'CUSTOM' as const,
    label: 'All Time',
    startDate: '2020-01-01',
    endDate: '2035-12-31',
    startMs: start.getTime(),
    endMs: end.getTime(),
  };
}

async function runTests() {
  console.log('===============================================================');
  console.log('FINAL UNIFIED POS & SALES OPERATIONS CLEANUP TEST SUITE');
  console.log('===============================================================');

  // Obtain active shift for BR-001 sales operator
  let activeShift: ShiftRecord | undefined = shiftMockService.getActiveShiftForUser(salesUser.id);
  if (!activeShift) {
    const startRes = shiftMockService.startShift({
      userId: salesUser.id,
      userName: 'Tariq Mahmood',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: 'CTR-001',
      counterName: 'Counter 1',
      openingCash: 50000,
      openingJazzCash: 40000,
      openingEasyPaisa: 40000,
      openingLoadWallet: 30000,
    });
    activeShift = startRes.shift;
  }
  const shift = activeShift!;
  assert(Boolean(shift && shift.status === 'ACTIVE'), 'Active BR-001 sales shift ready');

  const cashAcc = paymentAccountMockService.getAccountById('ACC-001')!;
  const jcAcc = paymentAccountMockService.getAccountById('ACC-002')!;
  const epAcc = paymentAccountMockService.getAccountById('ACC-003')!;

  // ---------------------------------------------------------------------------
  // A. SALES LOGIN DEFAULT & 5-TAB BOTTOM NAV
  // ---------------------------------------------------------------------------
  console.log('\n[A] Sales Portal Default Route & Final Bottom Navigation');
  assert(
    getDefaultRouteForUser(salesUser) === ROUTES.SALES_HOME,
    'Sales user defaults to #/sales/home'
  );
  assert(
    JSON.stringify(SALES_BOTTOM_ROUTES) ===
    JSON.stringify(['home', 'pos', 'scan-receipt', 'history', 'more']),
    'Bottom nav contains exact 5 slots: Home, POS, Scan, History, More'
  );
  assert(
    !(SALES_BOTTOM_ROUTES as readonly string[]).includes('money-services'),
    'Separate standalone Money tab removed from Sales bottom nav'
  );

  // ---------------------------------------------------------------------------
  // B. HOME QUICK ACTIONS & TODAY ACTIVITY ROUTING
  // ---------------------------------------------------------------------------
  console.log('\n[B] Sales Home Quick Actions & Routing Tokens');
  assert(
    parseSalesPosRoute('pos:sale').mode === 'sale',
    'New Sale quick action targets POS Sale mode'
  );
  const sendParsed = parseSalesPosRoute('pos:money:SEND_MONEY');
  assert(
    sendParsed.mode === 'money' && sendParsed.moneyAction === 'SEND_MONEY',
    'Send Money quick action targets POS Money Transfer with SEND_MONEY action'
  );
  const cashOutParsed = parseSalesPosRoute('pos:money:CASH_OUT');
  assert(
    cashOutParsed.mode === 'money' && cashOutParsed.moneyAction === 'CASH_OUT',
    'Cash Out quick action targets POS Money Transfer with CASH_OUT action'
  );
  assert(
    parseSalesPosRoute('pos:easy-load').mode === 'easy-load',
    'Easy Load quick action targets POS Easy Load mode'
  );

  const salesHomeSource = fs.readFileSync(
    path.resolve('src/app/sales/sales-home-screen.tsx'),
    'utf8'
  );
  assert(
    !salesHomeSource.includes("onClick={() => onNavigateTab('settlement')}"),
    'Fixed broken Expenses Today Activity card (no longer wrongly routes to settlement)'
  );
  assert(
    salesHomeSource.includes("handleOperationalAction('expenses', 'Expenses')"),
    'Expenses Today Activity card now routes to canonical expenses route'
  );

  // ---------------------------------------------------------------------------
  // C. UNIFIED POS WORKSPACE MODES & LEGACY ALIAS RESOLUTION
  // ---------------------------------------------------------------------------
  console.log('\n[C] Unified POS Modes & Alias Resolution');
  const legacyMoneyAccess = resolveRouteAccess(salesUser, '#/sales/money-services');
  const legacyLoadAccess = resolveRouteAccess(salesUser, '#/sales/easy-load');
  const queryLoadAccess = resolveRouteAccess(salesUser, '#/sales/pos?mode=easy-load');
  const queryMoneyAccess = resolveRouteAccess(salesUser, '#/sales/pos?mode=money&action=CASH_OUT');

  assert(
    legacyMoneyAccess.allowed &&
    legacyMoneyAccess.resolvedModule === 'pos' &&
    legacyMoneyAccess.initialSubTab === 'money' &&
    SALES_POS_MODE_ALIASES['money-services']?.initialSubTab === 'money',
    '#/sales/money-services aliases cleanly into POS Money Transfer mode'
  );
  assert(
    legacyLoadAccess.allowed &&
    legacyLoadAccess.resolvedModule === 'pos' &&
    legacyLoadAccess.initialSubTab === 'easy-load' &&
    SALES_POS_MODE_ALIASES['easy-load']?.initialSubTab === 'easy-load',
    '#/sales/easy-load aliases cleanly into POS Easy Load mode'
  );
  assert(
    queryLoadAccess.allowed &&
    queryLoadAccess.resolvedModule === 'pos' &&
    queryLoadAccess.initialSubTab === 'easy-load',
    '#/sales/pos?mode=easy-load opens POS Easy Load mode directly'
  );
  assert(
    queryMoneyAccess.allowed &&
    queryMoneyAccess.resolvedModule === 'pos' &&
    queryMoneyAccess.initialSubTab === 'money',
    '#/sales/pos?mode=money&action=CASH_OUT opens POS Money Transfer mode directly'
  );

  // ---------------------------------------------------------------------------
  // D. POS -> SALE CANONICAL PRODUCT SALE (PAID / SPLIT)
  // ---------------------------------------------------------------------------
  console.log('\n[D] POS -> Sale Canonical Engine Verification');
  const accessoryProduct = productMockService
    .getProducts(true)
    .find((p) => !p.imeiTracking && inventoryStockService.getAvailableQuantity(p.id, 'BR-001') >= 3)!;
  assert(Boolean(accessoryProduct), 'Found non-serialized accessory with stock >= 3 in BR-001');

  const stockBeforeSale = inventoryStockService.getAvailableQuantity(accessoryProduct.id, 'BR-001');
  const cashBeforeSale = cashAcc.currentBalance;
  const jcBeforeSale = jcAcc.currentBalance;

  posCartService.clearCart();
  posCartService.addItem(accessoryProduct, 'BR-001');
  posCartService.updateQuantity(accessoryProduct.id, 2);
  const cartLine = posCartService.getItems();

  const splitInvoice = salesMockService.postSale({
    branchId: 'BR-001',
    branchName: 'Main Branch',
    shiftId: shift.id,
    customer: { name: 'Walk-in Customer' },
    items: cartLine,
    invoiceDiscountType: 'FIXED',
    invoiceDiscountValue: 0,
    payments: [
      {
        paymentMethod: 'CASH',
        paymentAccountId: cashAcc.id,
        appliedAmount: accessoryProduct.defaultSalePrice,
        tenderedAmount: accessoryProduct.defaultSalePrice,
      },
      {
        paymentMethod: 'JAZZCASH',
        paymentAccountId: jcAcc.id,
        appliedAmount: accessoryProduct.defaultSalePrice,
      },
    ],
    user: { id: salesUser.id, fullName: 'Tariq Mahmood', role: 'SALES' },
  });
  posCartService.clearCart();

  const stockAfterSale = inventoryStockService.getAvailableQuantity(accessoryProduct.id, 'BR-001');
  assert(
    splitInvoice.status === 'PAID' &&
    splitInvoice.payments.length === 2 &&
    stockAfterSale === stockBeforeSale - 2 &&
    cashAcc.currentBalance === cashBeforeSale + accessoryProduct.defaultSalePrice &&
    jcAcc.currentBalance === jcBeforeSale + accessoryProduct.defaultSalePrice,
    'POS Split Sale deducts stock canonically and splits collections across CASH + JAZZCASH'
  );

  // ---------------------------------------------------------------------------
  // E. POS -> EASY LOAD CANONICAL RECHARGE ENGINE
  // ---------------------------------------------------------------------------
  console.log('\n[E] POS -> Easy Load Canonical Engine');
  const loadAccount = loadAccountMockService.getLoadAccountsForUser(salesUser.id, 'BR-001')[0];
  assert(Boolean(loadAccount), 'Found active assigned Easy Load wallet in BR-001');
  const cashBeforeLoad = cashAcc.currentBalance;

  const dateRange = makeDateRange();
  const revenueBeforeOps = salesReportService.getRetailSummary('BR-001', dateRange).netSalesBeforeTax;
  const pnlBeforeOps = financialReportService.getIncomeStatement('BR-001', dateRange);

  const easyLoadRes = easyLoadMockService.postTransaction({
    providerId: 'PROV-JAZZ',
    providerName: 'Jazz Load',
    loadAccountId: loadAccount.id,
    collectionAccountId: cashAcc.id,
    customerMobile: '03005559988',
    faceValue: 1000,
    customerCharged: 1020,
    providerCommissionRate: 0.02,
    officialReference: `EL-TEST-${Date.now()}`,
    branchId: 'BR-001',
    branchName: 'Main Branch',
    counterId: shift.counterId,
    counterName: shift.counterName,
    shiftId: shift.id,
    userId: salesUser.id,
    userName: 'Tariq Mahmood',
    userRole: 'SALES',
    idempotencyKey: `el-unified-${Date.now()}`,
  });

  assert(
    easyLoadRes.success &&
    Boolean(easyLoadRes.transaction) &&
    easyLoadRes.transaction!.faceValue === 1000 &&
    easyLoadRes.transaction!.serviceFee === 20 &&
    cashAcc.currentBalance === cashBeforeLoad + 1020,
    'Easy Load recharge posts through canonical engine with Rs 1000 face value + Rs 20 fee'
  );

  // ---------------------------------------------------------------------------
  // F. POS -> MONEY TRANSFER (SEND MONEY & CASH OUT WITH FEE RULES)
  // ---------------------------------------------------------------------------
  console.log('\n[F] POS -> Money Transfer Canonical Engine & Fee Rules');
  const activeRules = feeRuleMockService.getFeeRules('BR-001').filter((r) => r.status === 'ACTIVE');
  const sendRule = activeRules.find((r) => r.transactionType === 'SEND_MONEY');
  const cashOutRule = activeRules.find((r) => r.transactionType === 'CASH_OUT');

  const sendMoneyRes = moneyServiceMockService.postTransaction({
    transactionType: 'SEND_MONEY',
    providerId: 'PROV-JC',
    providerName: 'JazzCash',
    sourceAccountId: jcAcc.id,
    cashAccountId: cashAcc.id,
    serviceAmount: 5000,
    customerMobile: '03001112233',
    destinationReference: '03009998877',
    officialReference: `SM-TEST-${Date.now()}`,
    feeRuleId: sendRule?.id,
    branchId: 'BR-001',
    branchName: 'Main Branch',
    counterId: shift.counterId,
    counterName: shift.counterName,
    shiftId: shift.id,
    userId: salesUser.id,
    userName: 'Tariq Mahmood',
    userRole: 'SALES',
    idempotencyKey: `sm-unified-${Date.now()}`,
  });

  const cashOutRes = moneyServiceMockService.postTransaction({
    transactionType: 'CASH_OUT',
    providerId: 'PROV-EP',
    providerName: 'Easypaisa',
    sourceAccountId: epAcc.id,
    cashAccountId: cashAcc.id,
    serviceAmount: 4000,
    customerMobile: '03457778899',
    senderReference: '03457778899',
    officialReference: `CO-TEST-${Date.now()}`,
    feeRuleId: cashOutRule?.id,
    branchId: 'BR-001',
    branchName: 'Main Branch',
    counterId: shift.counterId,
    counterName: shift.counterName,
    shiftId: shift.id,
    userId: salesUser.id,
    userName: 'Tariq Mahmood',
    userRole: 'SALES',
    idempotencyKey: `co-unified-${Date.now()}`,
  });

  assert(
    sendMoneyRes.success && Boolean(sendMoneyRes.transaction),
    'SEND_MONEY posts via canonical moneyServiceMockService & fee rules'
  );
  assert(
    cashOutRes.success && Boolean(cashOutRes.transaction),
    'CASH_OUT posts via canonical moneyServiceMockService & fee rules'
  );

  // ---------------------------------------------------------------------------
  // G. PRINCIPAL & FACE VALUE REMAIN NON-REVENUE
  // ---------------------------------------------------------------------------
  console.log('\n[G] Money Transfer Principal & Easy Load Face Value Non-Revenue Enforcement');
  const revenueAfterOps = salesReportService.getRetailSummary('BR-001', dateRange).netSalesBeforeTax;
  const pnlAfterOps = financialReportService.getIncomeStatement('BR-001', dateRange);

  assert(
    revenueAfterOps === revenueBeforeOps,
    'Easy Load face value (Rs 1000) and Money Transfer principals (Rs 9000) add ZERO to Retail Net Sales Revenue'
  );

  const expectedFeeGain =
    (easyLoadRes.transaction?.serviceFee || 0) +
    (easyLoadRes.transaction?.providerCommission || 0) +
    (sendMoneyRes.transaction?.feeIncome || 0) +
    (cashOutRes.transaction?.feeIncome || 0);

  assert(
    Math.abs(pnlAfterOps.totalServiceIncome - pnlBeforeOps.totalServiceIncome - expectedFeeGain) <
    0.01 && pnlAfterOps.netRetailSales === pnlBeforeOps.netRetailSales,
    'Only fee/commission revenue hits Income (principal Rs 9000 & load face Rs 1000 strictly excluded)'
  );

  // ---------------------------------------------------------------------------
  // H. SCANNER SAVES DRAFT ONLY -> MANUAL REVIEW BEFORE POSTING
  // ---------------------------------------------------------------------------
  console.log('\n[H] Scanner Strict Draft-First Workflow (No Direct Auto-Post)');
  const moneyCountBeforeScan = moneyServiceMockService.getTransactions('BR-001').length;
  const mockScanResult: ReceiptExtractionResult = {
    scanId: `SCAN-${Date.now()}`,
    detectedProvider: 'JazzCash',
    providerConfidence: 0.98,
    officialReference: `TID-SCAN-${Date.now()}`,
    referenceConfidence: 0.96,
    transactionDate: '2026-12-02',
    dateConfidence: 0.95,
    transactionTime: '14:30',
    timeConfidence: 0.95,
    amount: 2500,
    amountConfidence: 0.94,
    senderMobile: '03001112299',
    recipientMobile: '03008887766',
    direction: 'OUTBOUND',
    directionConfidence: 0.92,
    transactionStatus: 'SUCCESS',
    statusConfidence: 0.95,
    transactionTypeSuggestion: 'SEND_MONEY',
    typeConfidence: 0.93,
    rawExtractedText: 'JazzCash Sent Rs. 2,500 TID 99881122',
    warnings: [],
    capturedAt: new Date().toISOString(),
  };

  const savedDraft = moneyServiceDraftService.createDraftFromScan(mockScanResult);
  const moneyCountAfterDraft = moneyServiceMockService.getTransactions('BR-001').length;
  assert(
    (savedDraft.status === 'DRAFT' || savedDraft.status === 'EXTRACTED') &&
    moneyCountAfterDraft === moneyCountBeforeScan,
    'Scanning receipt creates an unposted draft only with zero financial posting'
  );

  const confirmScanRes = moneyServiceMockService.postTransaction({
    transactionType: savedDraft.transactionType,
    providerId: 'PROV-JC',
    providerName: savedDraft.provider,
    sourceAccountId: jcAcc.id,
    cashAccountId: cashAcc.id,
    serviceAmount: savedDraft.serviceAmount ?? 2500,
    customerMobile: savedDraft.customerMobile ?? '03001112299',
    destinationReference: savedDraft.destinationReference,
    officialReference: savedDraft.officialReference ?? `TID-FALLBACK-${Date.now()}`,
    branchId: 'BR-001',
    branchName: 'Main Branch',
    counterId: shift.counterId,
    counterName: shift.counterName,
    shiftId: shift.id,
    userId: salesUser.id,
    userName: 'Tariq Mahmood',
    userRole: 'SALES',
    idempotencyKey: `draft-${savedDraft.id}`,
  });
  moneyServiceDraftService.markDraftPosted(savedDraft.id);

  assert(
    confirmScanRes.success &&
    moneyServiceDraftService.getDraftById(savedDraft.id)?.status === 'POSTED' &&
    moneyServiceMockService.getTransactions('BR-001').length === moneyCountBeforeScan + 1,
    'Verified draft posts cleanly into moneyServiceMockService and transitions draft to POSTED'
  );

  // ---------------------------------------------------------------------------
  // I. + NEW CUSTOMER INSIDE POS WRITES TO CANONICAL DIRECTORY
  // ---------------------------------------------------------------------------
  console.log('\n[I] Quick Customer Create Inside POS');
  const uniqueMobile = `0399${Date.now().toString().slice(-7)}`;
  const newCustomer = customerMockService.addCustomer(
    {
      name: 'POS Walkup Client',
      mobile: uniqueMobile,
      status: 'ACTIVE',
    },
    'Tariq Mahmood'
  );
  assert(
    customerMockService.getCustomerById(newCustomer.id)?.mobile === uniqueMobile &&
    customerMockService.searchCustomers(uniqueMobile).some((c) => c.id === newCustomer.id),
    '+ New Customer saves into canonical customerMockService and is immediately searchable'
  );

  // ---------------------------------------------------------------------------
  // J. WALK-IN CUSTOMER CREDIT / PARTIAL PREVENTION
  // ---------------------------------------------------------------------------
  console.log('\n[J] Walk-In Customer Allowed Only On Full Paid Sales');
  posCartService.clearCart();
  posCartService.addItem(accessoryProduct, 'BR-001');
  const singleCart = posCartService.getItems();

  let walkInUnpaidBlocked = false;
  try {
    salesMockService.postSale({
      branchId: 'BR-001',
      branchName: 'Main Branch',
      shiftId: shift.id,
      customer: { name: 'Walk-in Customer' },
      items: singleCart,
      invoiceDiscountType: 'FIXED',
      invoiceDiscountValue: 0,
      payments: [],
      user: { id: salesUser.id, fullName: 'Tariq Mahmood', role: 'SALES' },
    });
  } catch {
    walkInUnpaidBlocked = true;
  }
  assert(walkInUnpaidBlocked, 'Walk-In Unpaid credit sale is blocked atomically');

  let walkInPartialBlocked = false;
  try {
    salesMockService.postSale({
      branchId: 'BR-001',
      branchName: 'Main Branch',
      shiftId: shift.id,
      customer: { name: 'Walk-in Customer' },
      items: singleCart,
      invoiceDiscountType: 'FIXED',
      invoiceDiscountValue: 0,
      payments: [
        {
          paymentMethod: 'CASH',
          paymentAccountId: cashAcc.id,
          appliedAmount: Math.max(10, accessoryProduct.defaultSalePrice - 10),
        },
      ],
      user: { id: salesUser.id, fullName: 'Tariq Mahmood', role: 'SALES' },
    });
  } catch {
    walkInPartialBlocked = true;
  }
  assert(walkInPartialBlocked, 'Walk-In Partial payment sale is blocked atomically');

  const regCreditInv = salesMockService.postSale({
    branchId: 'BR-001',
    branchName: 'Main Branch',
    shiftId: shift.id,
    customer: {
      id: newCustomer.id,
      name: newCustomer.name,
      mobile: newCustomer.mobile,
    },
    items: singleCart,
    invoiceDiscountType: 'FIXED',
    invoiceDiscountValue: 0,
    payments: [],
    user: { id: salesUser.id, fullName: 'Tariq Mahmood', role: 'SALES' },
  });
  posCartService.clearCart();
  assert(
    regCreditInv.status === 'UNPAID' &&
    customerLedgerMockService.getCustomerBalance(newCustomer.id, 'BR-001') ===
    regCreditInv.grandTotal,
    'Registered customer allows UNPAID credit sale and updates Customer Ledger balance'
  );

  // ---------------------------------------------------------------------------
  // K. UNPOSTED CANCEL SALE / CLEAR CART ZERO ACCOUNTING EFFECT
  // ---------------------------------------------------------------------------
  console.log('\n[K] Unposted Cancel Sale / Clear Cart Zero Mutation Check');
  posCartService.clearCart();
  const invCountPre = salesMockService.getAllInvoices('BR-001').length;
  const stockPreCancel = inventoryStockService.getAvailableQuantity(accessoryProduct.id, 'BR-001');
  const cashPreCancel = cashAcc.currentBalance;

  posCartService.addItem(accessoryProduct, 'BR-001');
  assert(posCartService.getItems().length === 1, 'Item added to draft POS cart');
  posCartService.clearCart();
  assert(
    posCartService.getItems().length === 0 &&
    salesMockService.getAllInvoices('BR-001').length === invCountPre &&
    inventoryStockService.getAvailableQuantity(accessoryProduct.id, 'BR-001') === stockPreCancel &&
    cashAcc.currentBalance === cashPreCancel,
    'Unposted Cancel Sale / Clear Cart produces zero stock, cash, or invoice mutation'
  );

  // ---------------------------------------------------------------------------
  // L. POSTED INVOICE VOID / REVERSE VIA REVERSAL WORKFLOW
  // ---------------------------------------------------------------------------
  console.log('\n[L] Posted Invoice Void / Reverse Sale Workflow');
  const stockBeforeVoidReq = inventoryStockService.getAvailableQuantity(
    accessoryProduct.id,
    'BR-001'
  );
  const revReq = salesReversalMockService.requestReversal(
    regCreditInv.id,
    'Entered wrong customer on counter credit bill',
    { id: salesUser.id, fullName: 'Tariq Mahmood', role: 'SALES', branchId: 'BR-001' }
  );
  assert(
    revReq.status === 'PENDING' &&
    inventoryStockService.getAvailableQuantity(accessoryProduct.id, 'BR-001') ===
    stockBeforeVoidReq,
    'Void / Reverse Sale submits PENDING request without premature stock/ledger mutation'
  );

  const revApproved = salesReversalMockService.approveAndPostReversal(revReq.id, {
    id: adminUser.id,
    fullName: 'Branch Admin',
    role: 'ADMIN',
    branchId: 'BR-001',
  });
  assert(
    revApproved.status === 'POSTED' &&
    salesMockService.getInvoiceById(regCreditInv.id)?.status === 'REVERSED' &&
    inventoryStockService.getAvailableQuantity(accessoryProduct.id, 'BR-001') ===
    stockBeforeVoidReq + 1 &&
    customerLedgerMockService.getCustomerBalance(newCustomer.id, 'BR-001') === 0,
    'Supervisor approval voids invoice cleanly, restoring stock and clearing receivable'
  );

  // ---------------------------------------------------------------------------
  // M. CUSTOMER RETURN / REFUND STRICTLY SEPARATE FROM ERROR REVERSAL
  // ---------------------------------------------------------------------------
  console.log('\n[M] Customer Return / Refund Separation');
  const retCashBefore = cashAcc.currentBalance;
  const stockPreRet = inventoryStockService.getAvailableQuantity(accessoryProduct.id, 'BR-001');
  const line = splitInvoice.lines[0];
  const retRec = salesReturnMockService.postReturn({
    invoiceId: splitInvoice.id,
    items: [
      {
        invoiceLineId: line.id,
        productId: line.productId,
        quantity: 1,
        condition: 'RETURN_TO_STOCK',
      },
    ],
    reason: 'Customer changed mind',
    refundMethod: 'CASH',
    refundAccountId: cashAcc.id,
    user: { id: adminUser.id, fullName: 'Branch Admin', role: 'ADMIN' },
  });
  assert(
    (retRec.refundDue ?? retRec.totalRefundAmount) === line.unitSalePrice &&
    inventoryStockService.getAvailableQuantity(accessoryProduct.id, 'BR-001') === stockPreRet + 1 &&
    cashAcc.currentBalance === retCashBefore - line.unitSalePrice &&
    salesMockService.getInvoiceById(splitInvoice.id)?.status !== 'REVERSED',
    'Customer Return / Refund restocks item and refunds cash without wrongly marking sale REVERSED'
  );

  // ---------------------------------------------------------------------------
  // N, O, P, Q, R, S, T, U, V. ARCHITECTURE, UI & GUARDRAILS AUDIT
  // ---------------------------------------------------------------------------
  console.log('\n[N-V] History, Home Live Feed, Drawer, Management RBAC & Zero Duplicate Routes');

  // N: History screen tabs & canonical detail modals
  const historySource = fs.readFileSync(
    path.resolve('src/app/sales/sales-history-screen.tsx'),
    'utf8'
  );
  assert(
    historySource.includes("'All'") &&
    historySource.includes("'Sales'") &&
    historySource.includes("'Money'") &&
    historySource.includes("'Easy Load'") &&
    !historySource.includes("'Expenses'"),
    'SalesHistoryScreen exposes operational tabs All | Sales | Money | Easy Load without Expenses noise'
  );
  assert(
    historySource.includes('#/sales/invoices/') &&
    historySource.includes('#/sales/money-services/') &&
    historySource.includes('selectedLoadTxn'),
    'SalesHistoryScreen navigates to full detail pages for Sales & Money Services and opens Easy Load quick receipt'
  );

  // O: SalesHome live counter feed (now wired to canonical backend APIs, zero mock services)
  assert(
    salesHomeSource.includes('recentCounterActivity') &&
    salesHomeSource.includes('salesApiService') &&
    salesHomeSource.includes('moneyServicesApiService') &&
    salesHomeSource.includes('listEasyLoadTransactions') &&
    salesHomeSource.includes('Recent Counter Activity'),
    'SalesHomeScreen builds live read-only Recent Counter Activity from canonical Sales, Money, and Easy Load APIs'
  );

  // P: More Drawer & Expenses RBAC
  const drawerSource = fs.readFileSync(
    path.resolve('src/components/layout/profile-navigation-drawer.tsx'),
    'utf8'
  );
  for (const requiredDrawerItem of [
    'expenses',
    'my-shift',
    'my-balance',
    'settlement',
    'my-reports',
    'my-profile',
    'my-activity',
  ]) {
    assert(
      drawerSource.includes(`'${requiredDrawerItem}'`),
      `More drawer includes secondary item "${requiredDrawerItem}"`
    );
  }
  const expDenied = resolveRouteAccess(salesUserNoExpenses, '#/sales/expenses');
  assert(!expDenied.allowed, 'Expenses remains gated when CREATE_EXPENSE | VIEW_EXPENSES absent');

  // Q: Management Sales & Customers does not host a competing Admin POS
  const mgmtSalesSource = fs.readFileSync(
    path.resolve('src/app/management/sales-management-screen.tsx'),
    'utf8'
  );
  assert(
    ROLE_PERMISSIONS.ADMIN.includes('OPERATE_POS') &&
    ROLE_PERMISSIONS.SUPER_ADMIN.includes('OPERATE_POS') &&
    ROLE_PERMISSIONS.SALES.includes('OPERATE_POS') &&
    mgmtSalesSource.includes('OPERATE_POS'),
    'Final Scope Alignment: SUPER_ADMIN, ADMIN, and SALES can all operate canonical POS within branch scope'
  );

  // S: Center elevated Scan button + More drawer trigger
  const salesLayoutSource = fs.readFileSync(
    path.resolve('src/components/layout/sales-layout.tsx'),
    'utf8'
  );
  assert(
    salesLayoutSource.includes('isCenterScan') && salesLayoutSource.includes('setDrawerOpen(true)'),
    'SalesLayout features elevated centered Scan button and More drawer trigger'
  );

  // T: Zero duplicate standalone SalesMoneyScreen / SalesEasyLoadScreen operational routes in router.tsx
  const routerSource = fs.readFileSync(path.resolve('src/app/router.tsx'), 'utf8');
  assert(
    !routerSource.includes('SalesMoneyScreen') &&
    !routerSource.includes('SalesEasyLoadScreen') &&
    routerSource.includes('<SalesPosScreen'),
    'router.tsx contains zero standalone duplicate SalesMoneyScreen or SalesEasyLoadScreen routes'
  );

  // R: InvoiceDetailModal exposes unified Void Sale button (replacing ambiguous Customer Return / Refund)
  const invoiceModalSource = fs.readFileSync(
    path.resolve('src/components/sales/invoice-detail-modal.tsx'),
    'utf8'
  );
  const voidWorkflowSource = fs.readFileSync(
    path.resolve('src/components/sales/sales-return-modal.tsx'),
    'utf8'
  );
  assert(
    invoiceModalSource.includes('Void Sale') &&
    !invoiceModalSource.includes('Customer Return / Refund') &&
    voidWorkflowSource.includes('WRONG_ENTRY') &&
    voidWorkflowSource.includes('CUSTOMER_PRODUCT_RETURN'),
    'InvoiceDetailModal uses unified Void Sale UI while VoidSaleWorkflowPage distinguishes internal Void types'
  );

  // U: SSR Smoke check of SalesLayout with updated 5 bottom tabs
  const ssrHtml = renderToStaticMarkup(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(
        BranchProvider,
        null,
        React.createElement(
          SalesLayout as React.FC<any>,
          { currentTab: 'pos', onNavigate: () => { } },
          React.createElement('div', null, 'Unified POS Body')
        )
      )
    )
  );
  assert(
    ssrHtml.includes('Home') &&
    ssrHtml.includes('POS') &&
    ssrHtml.includes('Scan') &&
    ssrHtml.includes('History') &&
    ssrHtml.includes('More') &&
    !ssrHtml.includes('>Money<'),
    'SalesLayout SSR renders Home | POS | Scan | History | More bottom nav without standalone Money tab'
  );

  // V: Secondary Sales routes accessible via More drawer
  assert(
    SALES_SECONDARY_ROUTES.includes('expenses') &&
    SALES_SECONDARY_ROUTES.includes('my-shift') &&
    SALES_SECONDARY_ROUTES.includes('settlement'),
    'Secondary Sales routes remain cleanly accessible through More drawer'
  );

  // W: Targeted POS Cart -> View Cart -> Checkout Navigation, Layout & Idempotency Tests (Cases A-H)
  const posSource = fs.readFileSync(path.resolve('src/app/sales/sales-pos-screen.tsx'), 'utf8');

  // Case C structural: checkoutOpen block must be a sibling AFTER {!checkoutOpen && (...)}, NEVER nested inside it
  const openCheckoutFalseIdx = posSource.indexOf('{!checkoutOpen && (');
  const openCheckoutTrueIdx = posSource.indexOf('{checkoutOpen && (');
  const receiptModalIdx = posSource.indexOf('{receiptModalOpen && (');
  const firstCloseBeforeCheckout = posSource.lastIndexOf('</>', openCheckoutTrueIdx);
  assert(
    openCheckoutFalseIdx > 0 &&
      firstCloseBeforeCheckout > openCheckoutFalseIdx &&
      openCheckoutTrueIdx > firstCloseBeforeCheckout &&
      receiptModalIdx > openCheckoutTrueIdx,
    'C: Checkout and Receipt blocks render as siblings outside {!checkoutOpen && (...)}'
  );

  // Persist active session for BR-001 SSR POS check
  paymentAccountMockService.getAccounts('BR-001');
  const br1Products = productMockService.getProducts(true);
  const nonSerializedProd = br1Products.find(
    (p) => !p.imeiTracking && inventoryStockService.getAvailableQuantity(p.id, 'BR-001') >= 2
  )!;
  const serializedProd = br1Products.find(
    (p) =>
      p.imeiTracking &&
      inventoryDeviceMockService.getDevicesByProductAndBranch(p.id, 'BR-001', true).length >= 1
  )!;

  // Case E (Empty cart): View Cart CTA is hidden in SSR when cart is empty & disabled guards exist
  posCartService.clearCart();
  const emptyPosHtml = renderToStaticMarkup(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(
        BranchProvider,
        null,
        React.createElement(SalesPosScreen as React.FC<any>, { initialMode: 'sale' })
      )
    )
  );
  assert(
    !emptyPosHtml.includes('data-testid="pos-view-cart-cta"') &&
      posSource.includes('if (cartItems.length === 0) return;') &&
      /disabled=\{[^}]*cartItems\.length === 0/.test(posSource),
    'E: Empty cart hides View Cart CTA and blocks empty checkout continuation'
  );

  // Case A (Add 1 product -> View Cart CTA becomes visible)
  posCartService.addItem(nonSerializedProd, 'BR-001');
  assert(posCartService.getItems().length === 1, 'A1: Cart stores 1 added non-serialized product');
  const oneItemPosHtml = renderToStaticMarkup(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(
        BranchProvider,
        null,
        React.createElement(SalesPosScreen as React.FC<any>, { initialMode: 'sale' })
      )
    )
  );
  assert(
    oneItemPosHtml.includes('data-testid="pos-view-cart-cta"') &&
      oneItemPosHtml.includes('View Cart (1)'),
    'A2: Sticky View Cart (1) CTA renders when 1 product is in cart'
  );

  // Case B (Add multiple products -> count & subtotal accurate) & Case G (Serialized product)
  posCartService.addItem(nonSerializedProd, 'BR-001'); // qty -> 2
  const availDev = inventoryDeviceMockService.getDevicesByProductAndBranch(
    serializedProd.id,
    'BR-001',
    true
  )[0];
  const phoneAddRes = posCartService.addItem(serializedProd, 'BR-001', availDev);
  assert(phoneAddRes.success, 'G1: Serialized IMEI handset adds cleanly into canonical cart');
  const multiItems = posCartService.getItems();
  const multiCount = multiItems.reduce((s, it) => s + it.quantity, 0);
  const multiTotals = salesCalculationService.calculateCartTotals(multiItems, 'FIXED', 0, []);
  const expectedGrandTotal =
    nonSerializedProd.defaultSalePrice * 2 +
    (availDev.salePriceSnapshot || serializedProd.defaultSalePrice);
  assert(
    multiCount === 3 && Math.abs(multiTotals.grandTotal - expectedGrandTotal) < 0.01,
    `B & G2: Multi-product cart count=${multiCount}, grandTotal=Rs ${multiTotals.grandTotal}`
  );
  const multiItemPosHtml = renderToStaticMarkup(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(
        BranchProvider,
        null,
        React.createElement(SalesPosScreen as React.FC<any>, { initialMode: 'sale' })
      )
    )
  );
  assert(
    multiItemPosHtml.includes('View Cart (3)') &&
      multiItemPosHtml.includes('pos-sticky-cart-bar'),
    'B2 & F: Sticky View Cart (3) CTA visible & anchored safely above mobile nav'
  );

  // Case D (Closing/backing out of checkout preserves cart state)
  const checkoutStartIdx = posSource.indexOf('testId="pos-checkout-page"');
  const checkoutHeaderSlice = posSource.slice(
    Math.max(0, openCheckoutTrueIdx),
    checkoutStartIdx > openCheckoutTrueIdx ? checkoutStartIdx + 40 : openCheckoutTrueIdx + 500
  );
  assert(
    checkoutHeaderSlice.includes('onBack={() => setCheckoutOpen(false)}') &&
      !checkoutHeaderSlice.includes('clearCart') &&
      posCartService.getItems().reduce((s, it) => s + it.quantity, 0) === 3,
    'D: Navigating back from checkout closes overlay cleanly without clearing posCartService'
  );

  // Case F (Mobile safe-area bottom nav clearance & Checkout height sizing)
  assert(
    posSource.includes('bottom-[calc(4.75rem+env(safe-area-inset-bottom))]') &&
      posSource.includes('env(safe-area-inset-bottom))') &&
      posSource.includes('pb-28'),
    'F2: Sticky View Cart CTA clears elevated center Scan button and safe-area insets on Android'
  );

  // Case H (Idempotent Sale Posting: same idempotencyKey posts ONE invoice and ONE stock deduction)
  const br1Shift =
    shiftMockService.getActiveShiftForUser(salesUser.id) ||
    shiftMockService.getShifts('BR-001', 'ACTIVE').find((s) => s.userId === salesUser.id) ||
    shiftMockService.startShift({
      userId: salesUser.id,
      userName: 'Counter Sales User',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: 'CTR-001',
      counterName: 'Counter 1',
      openingCash: 5000,
    }).shift!;
  const cashAccBr1 = paymentAccountMockService.getAuthorizedPosAccounts(
    br1Shift.userId,
    'SALES',
    'BR-001',
    'CASH'
  )[0]!;
  const stockBefore = inventoryStockService.getAvailableQuantity(nonSerializedProd.id, 'BR-001');
  const invoicesBefore = salesMockService.getAllInvoices('BR-001').length;
  const movementsBefore = stockMovementMockService.getMovementsByProduct(
    nonSerializedProd.id,
    'BR-001'
  ).length;
  const saleKey = `TEST-POS-IDEMP-${Date.now()}`;
  const firstPosted = salesMockService.postSale({
    branchId: 'BR-001',
    shiftId: br1Shift.id,
    items: multiItems,
    payments: [
      {
        paymentMethod: 'CASH',
        paymentAccountId: cashAccBr1.id,
        appliedAmount: multiTotals.grandTotal,
        tenderedAmount: multiTotals.grandTotal,
      },
    ],
    idempotencyKey: saleKey,
    user: { id: br1Shift.userId, fullName: br1Shift.userName, role: 'SALES' },
  });
  const duplicatePosted = salesMockService.postSale({
    branchId: 'BR-001',
    shiftId: br1Shift.id,
    items: multiItems,
    payments: [
      {
        paymentMethod: 'CASH',
        paymentAccountId: cashAccBr1.id,
        appliedAmount: multiTotals.grandTotal,
        tenderedAmount: multiTotals.grandTotal,
      },
    ],
    idempotencyKey: saleKey,
    user: { id: br1Shift.userId, fullName: br1Shift.userName, role: 'SALES' },
  });
  posCartService.clearCart();
  const stockAfter = inventoryStockService.getAvailableQuantity(nonSerializedProd.id, 'BR-001');
  const invoicesAfter = salesMockService.getAllInvoices('BR-001').length;
  const movementsAfter = stockMovementMockService.getMovementsByProduct(
    nonSerializedProd.id,
    'BR-001'
  ).length;
  assert(
    firstPosted.id === duplicatePosted.id &&
      invoicesAfter === invoicesBefore + 1 &&
      stockAfter === stockBefore - 2 &&
      movementsAfter === movementsBefore + 1 &&
      inventoryDeviceMockService.getDeviceById(availDev.id)?.stockStatus === 'SOLD',
    'H: Double submission with same idempotencyKey returns original invoice with strictly 1 invoice and 1 stock deduction'
  );

  // ---------------------------------------------------------------------------
  // FINAL VERIFICATION SUMMARY
  // ---------------------------------------------------------------------------
  console.log('\n===============================================================');
  console.log(
    `UNIFIED POS & SALES OPERATIONS TEST SUMMARY: ${passed} Passed, ${failed} Failed`
  );
  console.log('===============================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal test failure:', err);
  process.exit(1);
});
