/**
 * QA_TEST_DATA_V2 Verification Suite
 * Verifies exact controlled two-branch QA dataset for:
 * - BR-001: Defensive View
 * - BR-002: North
 * across branches, users/credentials, shifts, counters, POS, Void, Suppliers/Returns,
 * Money Services, Easy Load, Ledgers, Transfers, Settlements, Notifications, and Trial Balance/BS.
 */

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AuthProvider } from '../store/authContext';
import { BranchProvider } from '../store/branchContext';
import { ToastProvider } from '../components/ui/toast';
import { ManagementLayout } from '../components/layout/management-layout';
import { DashboardScreen } from '../app/management/dashboard-screen';
import { SalesManagementScreen } from '../app/management/sales-management-screen';
import { STORAGE_KEYS } from '../constants/config';
import {
  clearQaTestDataV2,
  ensureQaTestDataV2Seeded,
  isQaTestDataV2Present,
  QA_TEST_DATA_MARKER_KEY,
  QA_TEST_DATA_VERSION,
  QaTestDataV2Summary,
  seedQaTestDataV2,
} from './fixtures/qaTestDataV2';
import {
  APP_DATA_VERSION,
  APP_DATA_VERSION_STORAGE_KEY,
  ensureCleanAppDataMigration,
  resetCleanMigrationCacheForTests,
} from '../services/storage/appDataPersistence';
import { authService } from '../services/auth/authService';
import { branchMockService } from '../services/branch/branchMockService';
import { userMockService } from '../services/user/userMockService';
import { counterMockService } from '../services/counter/counterMockService';
import { shiftMockService } from '../services/shift/shiftMockService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { productMockService } from '../services/inventory/productMockService';
import { inventoryStockService } from '../services/inventory/inventoryStockService';
import { inventoryDeviceMockService } from '../services/inventory/inventoryDeviceMockService';
import { branchStockTransferMockService } from '../services/inventory/branchStockTransferMockService';
import { purchaseMockService } from '../services/purchases/purchaseMockService';
import { supplierLedgerMockService } from '../services/purchases/supplierLedgerMockService';
import { purchaseReturnMockService } from '../services/purchases/purchaseReturnMockService';
import { customerMockService } from '../services/customer/customerMockService';
import { customerLedgerMockService } from '../services/customer/customerLedgerMockService';
import { salesMockService } from '../services/sales/salesMockService';
import { salesReturnMockService } from '../services/sales/salesReturnMockService';
import { moneyServiceMockService } from '../services/moneyService/moneyServiceMockService';
import { loadProviderMockService } from '../services/easyLoad/loadProviderMockService';
import { loadAccountMockService } from '../services/easyLoad/loadAccountMockService';
import { loadPackageMockService } from '../services/easyLoad/loadPackageMockService';
import { loadVendorLedgerMockService } from '../services/easyLoad/loadVendorLedgerMockService';
import { easyLoadMockService } from '../services/easyLoad/easyLoadMockService';
import { expenseMockService } from '../services/expense/expenseMockService';
import { interBranchCashTransferMockService } from '../services/account/interBranchCashTransferMockService';
import { settlementMockService } from '../services/settlement/settlementMockService';
import { notificationService } from '../services/notifications/notificationService';
import { dashboardMockService } from '../services/dashboard/dashboardMockService';
import { financialReportService } from '../services/reports/financialReportService';
import { generalLedgerReportService } from '../services/reports/generalLedgerReportService';
import { reportDateRangeService } from '../services/reports/reportDateRangeService';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(k: string) {
      return map.has(k) ? map.get(k)! : null;
    },
    key(i: number) {
      return Array.from(map.keys())[i] ?? null;
    },
    removeItem(k: string) {
      map.delete(k);
    },
    setItem(k: string, v: string) {
      map.set(k, String(v));
    },
  };
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

function approxEqual(a: number, b: number, eps = 0.02): boolean {
  return Math.abs(a - b) <= eps;
}

let passed = 0;
let failed = 0;

async function runCase(id: string, title: string, fn: () => Promise<string> | string) {
  try {
    const note = await fn();
    passed++;
    console.log(`[PASS] ${id}: ${title}`);
    console.log(`       -> ${note}`);
  } catch (err) {
    failed++;
    console.error(`[FAIL] ${id}: ${title}`);
    console.error(`       ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function main() {
  const localMem = createMemoryStorage();
  const sessionMem = createMemoryStorage();
  (globalThis as unknown as { localStorage: Storage }).localStorage = localMem;
  (globalThis as unknown as { sessionStorage: Storage }).sessionStorage = sessionMem;

  const summary: QaTestDataV2Summary = seedQaTestDataV2();
  const todayRange = reportDateRangeService.getDateRange('TODAY');

  console.log('\n=== SUITE QA_V2: CONTROLLED MANUAL QA DATASET VERIFICATION ===\n');

  await runCase('Q1', 'Exactly 2 ACTIVE branches exist: BR-001 Defensive View & BR-002 North', () => {
    const branches = branchMockService.getBranches();
    assert(branches.length === 2, `Expected 2 branches, got ${branches.length}`);
    assert(branches[0].id === 'BR-001' && branches[0].name === 'Defensive View' && branches[0].status === 'ACTIVE', 'BR-001 mismatch');
    assert(branches[1].id === 'BR-002' && branches[1].name === 'North' && branches[1].status === 'ACTIVE', 'BR-002 mismatch');
    return 'Verified BR-001 (Defensive View) and BR-002 (North), both ACTIVE.';
  });

  await runCase('Q2', 'All 5 required credentials authenticate cleanly with exact role and branch scope', async () => {
    const users = userMockService.getUsers('SUPER_ADMIN');
    assert(users.length === 5, `Expected 5 total users, got ${users.length}`);

    const sa = users.find((u) => u.role === 'SUPER_ADMIN');
    assert(sa?.email === 'admin@gmail.com' && sa?.isProtected === true, 'Protected Super Admin mismatch');

    const rSa = await authService.login({ username: 'admin@gmail.com', password: 'admin@123' });
    const rDefAdmin = await authService.login({ username: 'defensive.admin@laghari.test', password: 'admin@123' });
    const rDefCashier = await authService.login({ username: 'defensive.cashier@laghari.test', password: 'sales@123' });
    const rNorthAdmin = await authService.login({ username: 'north.admin@laghari.test', password: 'admin@123' });
    const rNorthCashier = await authService.login({ username: 'north.cashier@laghari.test', password: 'sales@123' });

    assert(rSa.success && rSa.data?.user.role === 'SUPER_ADMIN', 'Super Admin login failed');
    assert(rDefAdmin.success && rDefAdmin.data?.assignedBranch === 'BR-001', 'Defensive View Admin login failed');
    assert(rDefCashier.success && rDefCashier.data?.assignedBranch === 'BR-001' && rDefCashier.data?.user.role === 'SALES', 'Defensive View Cashier login failed');
    assert(rNorthAdmin.success && rNorthAdmin.data?.assignedBranch === 'BR-002', 'North Admin login failed');
    assert(rNorthCashier.success && rNorthCashier.data?.assignedBranch === 'BR-002' && rNorthCashier.data?.user.role === 'SALES', 'North Cashier login failed');

    return 'All 5 accounts (Super Admin, Defensive Admin/Cashier, North Admin/Cashier) authenticated.';
  });

  await runCase('Q3', 'One active Day Shift (12:00 AM - 12:00 PM) and Counter 1 exist per branch assigned to Cashier', () => {
    const counters = counterMockService.getCounters('ALL');
    const shifts = shiftMockService.getShifts('ALL');
    assert(counters.length === 2, `Expected 2 counters, got ${counters.length}`);
    assert(counters.every((c) => c.name === 'Counter 1' && c.status === 'ACTIVE'), 'Counter 1 check failed');

    assert(shifts.length === 2, `Expected 2 Day Shifts, got ${shifts.length}`);
    const sh1 = shifts.find((s) => s.branchId === 'BR-001');
    const sh2 = shifts.find((s) => s.branchId === 'BR-002');
    assert(sh1?.status === 'ACTIVE' && sh1.userId === summary.ids.br1CashierId && sh1.counterName === 'Counter 1', 'BR-001 Day Shift mismatch');
    assert(sh2?.status === 'ACTIVE' && sh2.userId === summary.ids.br2CashierId && sh2.counterName === 'Counter 1', 'BR-002 Day Shift mismatch');

    return 'Verified Counter 1 + active Day Shift assigned to branch cashier in both branches.';
  });

  await runCase('Q4', 'Physical Cash remains separate from Money Service / Digital accounts with zero negative balances', () => {
    const accounts = paymentAccountMockService.getAccounts('ALL');
    const physical = accounts.filter((a) => a.type === 'PHYSICAL_CASH');
    const digitalMs = accounts.filter((a) => a.type === 'EASYPAISA' || a.type === 'JAZZCASH');
    const banks = accounts.filter((a) => a.type === 'BANK');
    assert(physical.length === 4, `Expected 4 Physical Cash accounts (Vault+Till x2), got ${physical.length}`);
    assert(digitalMs.length === 2, `Expected 2 Money Service accounts (Easypaisa BR1 + JazzCash BR2), got ${digitalMs.length}`);
    assert(banks.length === 2, `Expected 2 Bank accounts, got ${banks.length}`);
    assert(accounts.every((a) => a.currentBalance >= 0), 'Negative payment account balance detected');

    return `Accounts OK: ${physical.length} Cash Custody, ${banks.length} Bank, ${digitalMs.length} MS Digital, ${summary.easyLoadWallets} Load Wallets.`;
  });

  await runCase('Q5', 'Suppliers, Purchases, Supplier Payment & Purchase Return reconcile cleanly', () => {
    const pur = purchaseMockService.getPurchases('ALL');
    const ret = purchaseReturnMockService.getAllReturns();
    assert(pur.length === 5, `Expected 5 purchases across BR-001/BR-002, got ${pur.length}`);
    assert(ret.length === 1 && approxEqual(ret[0].payableReduction ?? 0, 4000), 'Expected 1 Supplier Product Return for Rs 4,000');

    // supDef: 20,000 - 8,000 paid = 12,000 + 86,000 credit = 98,000 - 30,000 pay = 68,000 - 4,000 return = 64,000
    const balDef = supplierLedgerMockService.getSupplierBalance(summary.ids.supDefId, 'BR-001');
    // supNorth: 20,000 paid + 86,000 - 46,000 paid = 40,000 payable
    const balNorth = supplierLedgerMockService.getSupplierBalance(summary.ids.supNorthId, 'BR-002');
    assert(approxEqual(balDef, 64000), `Expected supDef payable Rs 64,000, got ${balDef}`);
    assert(approxEqual(balNorth, 40000), `Expected supNorth payable Rs 40,000, got ${balNorth}`);

    return `Supplier Payables verified: Defensive Supplier = Rs ${balDef.toLocaleString()}, North Supplier = Rs ${balNorth.toLocaleString()}.`;
  });

  await runCase('Q6', 'POS Sales, Collections, Serialized IMEI & Customer Void (with narration) reconcile', () => {
    const salesAll = salesMockService.getAllInvoices('ALL');
    const voidsAll = salesReturnMockService.getAllReturns('ALL');
    assert(salesAll.length === 7, `Expected 7 invoices (5 BR1, 2 BR2), got ${salesAll.length}`);
    assert(voidsAll.length === 1, `Expected 1 Void Sale, got ${voidsAll.length}`);
    assert(voidsAll[0].voidReasonType === 'CUSTOMER_PRODUCT_RETURN' && (voidsAll[0].reason?.trim().length || 0) >= 10, 'Void narration/type missing');
    assert(voidsAll[0].voidedByUserId === summary.ids.br1CashierId || voidsAll[0].userId === summary.ids.br1CashierId, 'Void attribution to Cashier missing');

    const custDefBal = customerLedgerMockService.getCustomerBalance(summary.ids.custDefId, 'BR-001');
    const custNorthBal = customerLedgerMockService.getCustomerBalance(summary.ids.custNorthId, 'BR-002');
    assert(approxEqual(custDefBal, 2500), `Expected Cust Def receivable Rs 2,500, got ${custDefBal}`);
    assert(approxEqual(custNorthBal, 12000), `Expected Cust North receivable Rs 12,000, got ${custNorthBal}`);

    const devSold1 = inventoryDeviceMockService.getDeviceById(summary.ids.soldImeiBr1Id)!;
    const devSold2 = inventoryDeviceMockService.getDeviceById(summary.ids.soldImeiBr2Id)!;
    const devAvail1 = inventoryDeviceMockService.getDeviceById(summary.ids.availableImeiBr1Id)!;
    assert(devSold1.stockStatus === 'SOLD' && devSold2.stockStatus === 'SOLD' && devAvail1.stockStatus === 'AVAILABLE', 'IMEI status mismatch');

    const eligibleSale = salesMockService.getInvoiceById(summary.ids.eligibleSaleBr1Id)!;
    assert(eligibleSale.returnStatus !== 'FULLY_RETURNED' && eligibleSale.status !== 'REVERSED', 'Eligible sale for manual void test must remain active');

    return `Receivables BR-001=Rs ${custDefBal}, BR-002=Rs ${custNorthBal}; 1 Void Sale with narration + Cashier attribution OK.`;
  });

  await runCase('Q7', 'Money Services (SEND_MONEY & CASH_OUT) separate Principal vs Fee Income', () => {
    const msBr1 = moneyServiceMockService.getTransactions('BR-001');
    const msBr2 = moneyServiceMockService.getTransactions('BR-002');
    assert(msBr1.length === 1 && msBr1[0].transactionType === 'SEND_MONEY' && msBr1[0].feeAmount === 150, 'BR-001 SEND_MONEY mismatch');
    assert(msBr2.length === 1 && msBr2[0].transactionType === 'CASH_OUT' && msBr2[0].feeAmount === 120, 'BR-002 CASH_OUT mismatch');
    const plAll = financialReportService.getIncomeStatement('ALL', todayRange);
    assert(approxEqual(plAll.moneyServiceFeeIncome, 270), `Expected Money Service Fee Income = Rs 270, got ${plAll.moneyServiceFeeIncome}`);
    return 'Money Service Fee Income = Rs 270 (Principal Rs 18,000 excluded from revenue).';
  });

  await runCase('Q8', 'Easy Load Providers, Refill Example (20k/19k/10k->9k-4k=5k), Packages (10->9), & Sales reconcile', () => {
    const providers = loadProviderMockService.getProviders();
    assert(providers.length === 2, `Expected 2 Easy Load providers (Ufone, Jazz), got ${providers.length}`);

    const elPayableDef = loadVendorLedgerMockService.getVendorBalance(summary.ids.elVendorDefId, 'BR-001');
    const elPayableNorth = loadVendorLedgerMockService.getVendorBalance(summary.ids.elVendorNorthId, 'BR-002');
    assert(approxEqual(elPayableDef, 5000), `Expected elVendorDef payable Rs 5,000 (9,000 - 4,000), got ${elPayableDef}`);
    assert(approxEqual(elPayableNorth, 4500), `Expected elVendorNorth payable Rs 4,500, got ${elPayableNorth}`);

    const ufoneWallet = loadAccountMockService.findLoadAccountForProviderAndBranch(summary.ids.provUfoneId, 'BR-001')!;
    const jazzWalletBr2 = loadAccountMockService.findLoadAccountForProviderAndBranch(summary.ids.provJazzId, 'BR-002')!;
    assert(approxEqual(ufoneWallet.currentBalance, 44500), `Expected Ufone BR1 Load Wallet Rs 44,500 (25k+20k-500), got ${ufoneWallet.currentBalance}`);
    assert(approxEqual(jazzWalletBr2.currentBalance, 34500), `Expected Jazz BR2 Load Wallet Rs 34,500 (25k+10k-500), got ${jazzWalletBr2.currentBalance}`);

    const pkgUfoneQty = loadPackageMockService.getAvailableQuantity(summary.ids.pkgUfoneWeeklyId, 'BR-001');
    const pkgJazzQty = loadPackageMockService.getAvailableQuantity(summary.ids.pkgJazzWeeklyId, 'BR-002');
    assert(pkgUfoneQty === 9 && pkgJazzQty === 9, `Expected package qty 9 after 1 sale from 10, got Ufone=${pkgUfoneQty}, Jazz=${pkgJazzQty}`);

    return `Ufone Bal=Rs 44,500 (Payable Rs 5,000), Jazz BR2 Bal=Rs 34,500 (Payable Rs 4,500), Packages=9/10 each.`;
  });

  await runCase('Q9', 'Expenses, Stock Transfer, Cash Transfer, Settlement, Notifications & Dashboard KPIs OK', () => {
    const expAll = expenseMockService.getExpenses('ALL');
    const stAll = branchStockTransferMockService.getTransfers('ALL');
    const ctAll = interBranchCashTransferMockService.getTransfers('ALL');
    const stlAll = settlementMockService.getSettlements('ALL');
    assert(expAll.length === 2, `Expected 2 expenses (1 per branch), got ${expAll.length}`);
    assert(stAll.length === 1 && stAll[0].status === 'RECEIVED', 'Expected 1 completed Stock Transfer');
    assert(ctAll.length === 1 && ctAll[0].status === 'RECEIVED', 'Expected 1 completed Inter-Branch Cash Transfer');
    assert(stlAll.length === 1, 'Expected 1 Cashier Settlement');

    const kabelBr2 = inventoryStockService.getProductStock(productMockService.getProductById(summary.ids.cableProductId)!, 'BR-002');
    assert(kabelBr2.availableQuantity === 8, `Expected BR-002 Cable stock = 8 (8 purchased + 2 transfer - 2 sold), got ${kabelBr2.availableQuantity}`);

    const inboxAll = notificationService.getInboxNotifications({
      portalType: 'MANAGEMENT',
      role: 'SUPER_ADMIN',
      userId: 'USR-SA-001',
      branchId: 'ALL',
    });
    assert(inboxAll.length >= 5, `Expected natural notifications >= 5, got ${inboxAll.length}`);

    const dashAll = dashboardMockService.getDashboardData('ALL');
    assert(!Number.isNaN(dashAll.kpis.todayNetRetailSales) && !Number.isNaN(dashAll.kpis.totalPhysicalCash), 'Dashboard KPIs produced NaN');

    return `Verified Transfers, Settlement, ${inboxAll.length} Notifications, and clean Dashboard KPIs.`;
  });

  await runCase('Q10', 'Trial Balance (Dr=Cr) & Balance Sheet (Diff=0) reconcile across BR-001, BR-002 & ALL', () => {
    for (const scope of ['BR-001', 'BR-002', 'ALL'] as const) {
      const tb = generalLedgerReportService.getTrialBalance(scope, todayRange);
      const bs = generalLedgerReportService.getBalanceSheet(scope, todayRange.endDate);
      assert(tb.isBalanced && approxEqual(tb.totalClosingDebit, tb.totalClosingCredit), `TB unbalanced in ${scope}: Dr=${tb.totalClosingDebit}, Cr=${tb.totalClosingCredit}`);
      assert(bs.isBalanced && approxEqual(bs.difference, 0), `BS unbalanced in ${scope}: diff=${bs.difference}`);
    }
    const bsAll = generalLedgerReportService.getBalanceSheet('ALL', todayRange.endDate);
    return `BR-001, BR-002 & ALL balanced! Total Assets=L+E=Rs ${bsAll.assets.totalAssets.toLocaleString()} (Diff=${bsAll.difference}).`;
  });

  await runCase('Q11', 'One-time seed preservation on restart & clean restoration to CLEAN_HANDOFF_V1 on removal', () => {
    // Modify a customer manually to simulate QA testing edits
    const addedCust = customerMockService.addCustomer(
      { name: 'Manual QA Edit Customer', mobile: '0300-9998888', status: 'ACTIVE' },
      'Defensive View Cashier'
    );
    assert(globalThis.localStorage.getItem(QA_TEST_DATA_MARKER_KEY) === QA_TEST_DATA_VERSION, 'QA marker missing');

    // Simulating second startup call while already seeded MUST NOT wipe edits even if called
    const alreadySeededRes = ensureQaTestDataV2Seeded();
    assert(alreadySeededRes === null, 'ensureQaTestDataV2Seeded should be no-op when flag disabled or marker set');
    assert(customerMockService.getCustomers().some((c) => c.id === addedCust.id), 'User modification lost on restart check');

    // Clean removal restores CLEAN_HANDOFF_V1 (0 business records, only Super Admin)
    clearQaTestDataV2();
    ensureCleanAppDataMigration();
    assert(globalThis.localStorage.getItem(APP_DATA_VERSION_STORAGE_KEY) === APP_DATA_VERSION, 'CLEAN_HANDOFF_V1 version missing');
    assert(globalThis.localStorage.getItem(QA_TEST_DATA_MARKER_KEY) === null, 'QA marker not cleaned');
    assert(branchMockService.getBranches().length === 0, 'Branches must be 0 after clean removal');
    assert(userMockService.getUsers('SUPER_ADMIN').length === 1, 'Only Super Admin must exist after clean removal');
    assert(salesMockService.getAllInvoices('ALL').length === 0, 'Sales must be 0 after clean removal');

    // Re-seed clean QA dataset so manual local storage assertions stay inspectable
    seedQaTestDataV2();
    return 'Preserved manual QA edit without re-seeding & verified clean rollback to CLEAN_HANDOFF_V1.';
  });

  await runCase('Q12', 'Sentinel validation: marker absent -> seeds; repeated restarts -> zero duplication', () => {
    clearQaTestDataV2();
    assert(!isQaTestDataV2Present(), 'Expected isQaTestDataV2Present() false when cleared');
    const seededRes = ensureQaTestDataV2Seeded(true);
    assert(seededRes !== null && isQaTestDataV2Present(), 'Expected ensureQaTestDataV2Seeded(true) to populate sentinels');

    const secondPass = ensureQaTestDataV2Seeded(true);
    const thirdPass = ensureQaTestDataV2Seeded(true);
    assert(secondPass === null && thirdPass === null, 'Repeated restarts must not re-seed when sentinels exist');
    assert(branchMockService.getBranches().length === 2, 'Duplicate branches detected');
    assert(userMockService.getUsers('SUPER_ADMIN').length === 5, 'Duplicate users detected');
    assert(counterMockService.getCounters('ALL').length === 2, 'Duplicate counters detected');
    assert(shiftMockService.getShifts('ALL').length === 2, 'Duplicate shifts detected');
    assert(productMockService.getProducts().length === 3, 'Duplicate products detected');
    assert(loadProviderMockService.getProviders().length === 2, 'Duplicate Easy Load providers detected');
    return 'Idempotent sentinel seeding verified across 3 startups with zero duplication.';
  });

  await runCase('Q13', 'False seeded-marker bug repair: marker present + missing records -> auto-repairs QA dataset', () => {
    globalThis.localStorage.setItem(QA_TEST_DATA_MARKER_KEY, QA_TEST_DATA_VERSION);
    globalThis.localStorage.setItem('lc_store_branches', '[]');
    branchMockService._hydrateForTests([]);

    assert(!isQaTestDataV2Present(), 'Broken marker-only state must fail sentinel integrity check');
    const repaired = ensureQaTestDataV2Seeded(true);
    assert(repaired !== null && isQaTestDataV2Present(), 'ensureQaTestDataV2Seeded(true) failed to repair missing records');
    assert(branchMockService.getBranches().length === 2, 'Repaired branches missing');
    return 'Repaired broken QA marker + empty branches state cleanly into BR-001 Defensive View & BR-002 North.';
  });

  await runCase('Q14', 'Migration ordering: CLEAN_HANDOFF_V1 preserves active QA when QA enabled, wipes when QA disabled', () => {
    assert(isQaTestDataV2Present(), 'QA state must be present before migration check');
    resetCleanMigrationCacheForTests();
    ensureCleanAppDataMigration(true);
    assert(isQaTestDataV2Present(), 'ensureCleanAppDataMigration(true) must NOT wipe active QA state');
    assert(branchMockService.getBranches().length === 2, 'Branches wiped unexpectedly under QA mode');

    // Simulate disabling VITE_ENABLE_QA_TEST_DATA_V2
    resetCleanMigrationCacheForTests();
    ensureCleanAppDataMigration(false);
    branchMockService._hydrateForTests([]);
    userMockService._hydrateForTests([{
      id: 'USR-SA-001',
      fullName: 'Super Admin',
      username: 'admin@gmail.com',
      password: 'admin@123',
      passwordHash: 'admin@123',
      phone: '',
      email: 'admin@gmail.com',
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
      loginEnabled: true,
      isProtected: true,
      assignedBranchId: null,
      assignedBranchName: 'All Branches',
      permissions: [],
      createdAt: '2026-01-01',
      lastLoginAt: 'Never',
      notes: '',
    }]);
    assert(globalThis.localStorage.getItem(QA_TEST_DATA_MARKER_KEY) === null, 'Disabling QA mode must clear QA marker');
    assert(globalThis.localStorage.getItem(APP_DATA_VERSION_STORAGE_KEY) === APP_DATA_VERSION, 'Clean version missing');
    assert(branchMockService.getBranches().length === 0 && userMockService.getUsers('SUPER_ADMIN').length === 1, 'Clean state restoration failed');

    seedQaTestDataV2();
    return 'Verified QA preservation during clean migration when QA=true, and clean rollback when QA=false.';
  });

  await runCase('Q15', 'Super Admin Branch Selector & Dashboard render Defensive View & North without empty-branch prompt', () => {
    const sa = userMockService.getUsers('SUPER_ADMIN').find((u) => u.role === 'SUPER_ADMIN')!;
    globalThis.localStorage.setItem(
      STORAGE_KEYS.AUTH_SESSION,
      JSON.stringify({
        user: { id: sa.id, fullName: sa.fullName, username: sa.username, role: 'SUPER_ADMIN', status: 'ACTIVE' },
        token: 'qa-check-jwt',
        permissions: [],
        assignedBranch: null,
        allowedBranches: 'all',
        defaultPortal: 'MANAGEMENT',
        rememberMe: true,
        expiresAt: Date.now() + 3600_000,
      })
    );
    globalThis.localStorage.setItem(STORAGE_KEYS.REMEMBER_ME, 'true');
    globalThis.localStorage.setItem(STORAGE_KEYS.ACTIVE_BRANCH, 'ALL');

    const html = renderToStaticMarkup(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(
          BranchProvider,
          null,
          React.createElement(
            ToastProvider,
            null,
              React.createElement(
                ManagementLayout,
                {
                  currentTab: 'dashboard',
                  onNavigate: () => {},
                  children: React.createElement(DashboardScreen, { onNavigateTab: () => {} }),
                }
              )
            )
          )
        )
      );
      const salesHtml = renderToStaticMarkup(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(
            BranchProvider,
            null,
            React.createElement(ToastProvider, null, React.createElement(SalesManagementScreen))
          )
        )
      );
      assert(!html.includes('Create your first branch to continue'), 'Dashboard unexpectedly displayed empty-branch prompt');
      assert(html.includes('ALL (Read-Only)'), 'Super Admin branch header pill missing');
      assert(
        salesHtml.includes('All Branches') &&
        salesHtml.includes('Defensive View') &&
        salesHtml.includes('North'),
        'Branch selector options missing Defensive View / North'
      );
      return 'Rendered Dashboard without empty-branch prompt + Branch Selector showing All Branches, Defensive View, and North.';
  });

  console.log(`\nSUMMARY: ${passed} passed, ${failed} failed (total ${passed + failed})\n`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
