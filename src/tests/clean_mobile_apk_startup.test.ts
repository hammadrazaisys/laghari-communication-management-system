/**
 * Suite 22: Clean Mobile APK Startup, Auth Hardening & Local Persistence Verification
 *
 * Intentionally DOES NOT call seedLegacyTestData() so it proves the real packaged app:
 * 1. Boots with 0 seeded business entities, 0 transactions, 0 notifications, 0 KPI totals.
 * 2. Keeps ONLY ONE Super Admin test login (admin@gmail.com / admin@123).
 * 3. Rejects all removed demo credentials and removes Demo / Development Only UI.
 * 4. Clears obsolete demo localStorage keys ONCE via CLEAN_APK_V1 migration,
 *    then retains user-created branches, accounts, products, and counters across restarts.
 */

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  APP_DATA_VERSION,
  APP_DATA_VERSION_STORAGE_KEY,
  ensureCleanAppDataMigration,
  loadPersistedData,
} from '../services/storage/appDataPersistence';
import { authService } from '../services/auth/authService';
import { inMemoryUserTestService as userMockService } from './helpers/inMemoryUserTestService';
import { branchMockService } from '../services/branch/branchMockService';
import { counterMockService } from '../services/counter/counterMockService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { productMockService } from '../services/inventory/productMockService';
import { inventoryDeviceMockService } from '../services/inventory/inventoryDeviceMockService';
import { stockMovementMockService } from '../services/inventory/stockMovementMockService';
import { customerMockService } from '../services/customer/customerMockService';
import { supplierMockService } from '../services/purchases/supplierMockService';
import { purchaseMockService } from '../services/purchases/purchaseMockService';
import { salesMockService } from '../services/sales/salesMockService';
import { expenseMockService } from '../services/expense/expenseMockService';
import { moneyServiceMockService } from '../services/moneyService/moneyServiceMockService';
import { easyLoadMockService } from '../services/easyLoad/easyLoadMockService';
import { loadProviderMockService } from '../services/easyLoad/loadProviderMockService';
import { shiftMockService } from '../services/shift/shiftMockService';
import { settlementMockService } from '../services/settlement/settlementMockService';
import { purchaseReturnMockService } from '../services/purchases/purchaseReturnMockService';
import { supplierPaymentMockService } from '../services/purchases/supplierPaymentMockService';
import { salesReturnMockService } from '../services/sales/salesReturnMockService';
import { salesReversalMockService } from '../services/sales/salesReversalMockService';
import { expenseCategoryMockService } from '../services/expense/expenseCategoryMockService';
import { feeRuleMockService } from '../services/fee/feeRuleMockService';
import { loadAccountMockService } from '../services/easyLoad/loadAccountMockService';
import { loadPackageMockService } from '../services/easyLoad/loadPackageMockService';
import { loadVendorMockService } from '../services/easyLoad/loadVendorMockService';
import { accountTransferMockService } from '../services/account/accountTransferMockService';
import { interBranchCashTransferMockService } from '../services/account/interBranchCashTransferMockService';
import { dashboardMockService } from '../services/dashboard/dashboardMockService';
import { financialReportService } from '../services/reports/financialReportService';
import { generalLedgerReportService } from '../services/reports/generalLedgerReportService';
import { salesReportService } from '../services/reports/salesReportService';
import { inventoryReportService } from '../services/reports/inventoryReportService';
import { supplierReportService } from '../services/reports/supplierReportService';
import { reportDateRangeService } from '../services/reports/reportDateRangeService';
import { notificationService } from '../services/notifications/notificationService';
import { AuthProvider } from '../store/authContext';
import { BranchProvider } from '../store/branchContext';
import { ToastProvider } from '../components/ui/toast';
import { LoginScreen } from '../app/login-screen';
import { DashboardScreen } from '../app/management/dashboard-screen';
import { SalesManagementScreen } from '../app/management/sales-management-screen';
import { InventoryScreen } from '../app/management/inventory-screen';
import { PurchasesScreen } from '../app/management/purchases-screen';
import { ManagementMoneyScreen } from '../app/management/money-services-screen';
import { ManagementEasyLoadScreen } from '../app/management/easy-load-screen';
import { AccountsCashScreen } from '../app/management/accounts-cash-screen';
import { ShiftsCountersScreen } from '../app/management/shifts-counters-screen';
import { ManagementExpensesScreen } from '../app/management/expenses-management-screen';
import { UsersScreen } from '../app/management/users-screen';
import { SettingsConfigScreen } from '../app/management/settings-config-screen';
import { NotificationsScreen } from '../app/shared/notifications-screen';
import { ReportingCenterScreen } from '../app/management/reporting-center-screen';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) {
    throw new Error(`Assertion failed: ${message}`);
  }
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
  const memLocal = createMemoryStorage();
  const memSession = createMemoryStorage();
  (globalThis as unknown as { localStorage: Storage }).localStorage = memLocal;
  (globalThis as unknown as { sessionStorage: Storage }).sessionStorage = memSession;

  console.log('\n=== SUITE 22: CLEAN MOBILE APK STARTUP, AUTH & PERSISTENCE SUITE ===\n');

  await runCase('CLEAN-01', 'Clean startup contains ZERO seeded business records or transactions', () => {
    assert(branchMockService.getBranches().length === 0, 'Expected 0 branches');
    assert(counterMockService.getCounters('ALL').length === 0, 'Expected 0 counters');
    assert(paymentAccountMockService.getAccounts('ALL').length === 0, 'Expected 0 payment accounts');
    assert(productMockService.getProducts().length === 0, 'Expected 0 products');
    assert(inventoryDeviceMockService.getAllDevices().length === 0, 'Expected 0 IMEI devices');
    assert(stockMovementMockService.getAllMovements().length === 0, 'Expected 0 stock movements');
    assert(customerMockService.getCustomers().length === 0, 'Expected 0 customers');
    assert(supplierMockService.getSuppliers().length === 0, 'Expected 0 suppliers');
    assert(purchaseMockService.getPurchases('ALL').length === 0, 'Expected 0 purchases');
    assert(salesMockService.getAllInvoices('ALL').length === 0, 'Expected 0 sales');
    assert(expenseMockService.getExpenses('ALL').length === 0, 'Expected 0 expenses');
    assert(moneyServiceMockService.getTransactions('ALL').length === 0, 'Expected 0 money services');
    assert(easyLoadMockService.getTransactions('ALL').length === 0, 'Expected 0 easy loads');
    assert(loadProviderMockService.getProviders().length === 0, 'Expected 0 load providers');
    assert(shiftMockService.getShifts('ALL').length === 0, 'Expected 0 shifts');
    assert(settlementMockService.getSettlements('ALL').length === 0, 'Expected 0 settlements');
    assert(salesReturnMockService.getAllReturns('ALL').length === 0, 'Expected 0 voids/returns');
    assert(salesReversalMockService.getRequests('ALL').length === 0, 'Expected 0 reversal requests');
    assert(purchaseReturnMockService.getAllReturns().length === 0, 'Expected 0 product returns');
    assert(supplierPaymentMockService.getPaymentsByBranch('ALL').length === 0, 'Expected 0 supplier payments');
    assert(accountTransferMockService.getTransfers('ALL').length === 0, 'Expected 0 internal transfers');
    assert(interBranchCashTransferMockService.getTransfers('ALL').length === 0, 'Expected 0 inter-branch cash transfers');
    assert(feeRuleMockService.getFeeRules('ALL').length === 0, 'Expected 0 money service fee rules');
    assert(loadVendorMockService.getVendors().length === 0, 'Expected 0 load vendors');
    assert(loadAccountMockService.getLoadAccounts('ALL').length === 0, 'Expected 0 load wallets');
    assert(loadPackageMockService.getPackages('ALL').length === 0, 'Expected 0 load packages');
    return 'All 26 operational domain collections start cleanly at 0.';
  });

  await runCase('CLEAN-02', 'Dashboard KPIs, Notifications, Trial Balance, Balance Sheet & 7 Reports start clean at 0', () => {
    const dash = dashboardMockService.getDashboardData('ALL');
    for (const card of dash.summaryCards) {
      assert(card.amount === 0, `Expected dashboard card ${card.id} = 0, got ${card.amount}`);
    }
    const notifs = notificationService.getInboxNotifications({
      portalType: 'MANAGEMENT',
      role: 'SUPER_ADMIN',
      userId: 'USR-SA-001',
      branchId: 'ALL',
    });
    assert(notifs.length === 0, `Expected 0 notifications on clean boot, got ${notifs.length}`);

    const range = reportDateRangeService.getDateRange('TODAY');
    const tb = generalLedgerReportService.getTrialBalance('ALL', range);
    assert(tb.isBalanced, 'Clean Trial Balance must balance cleanly');
    assert(
      tb.totalClosingDebit === 0 && tb.totalClosingCredit === 0,
      'Clean Trial Balance totals must be 0'
    );

    const bs = generalLedgerReportService.getBalanceSheet('ALL', range.endDate);
    assert(bs.isBalanced, 'Clean Balance Sheet must balance cleanly');
    assert(bs.assets.totalAssets === 0 && bs.totalLiabilitiesAndEquity === 0, 'Clean Balance Sheet totals must be 0');

    const pnl = financialReportService.getIncomeStatement('ALL', range);
    assert(pnl.operatingProfit === 0 && pnl.netRetailSales === 0 && pnl.operatingExpenses === 0, 'Clean P&L must be 0');
    const cb = generalLedgerReportService.getCashBook('ALL', range);
    assert(cb.openingCash === 0 && cb.closingCash === 0 && cb.entries.length === 0, 'Clean Cash Book must be 0');
    assert(salesReportService.getCustomerVoidReportRows('ALL', range).length === 0, 'Clean Voids report must be empty');
    assert(inventoryReportService.getValuationSummary('ALL').totalCostValuation === 0, 'Clean Inventory Valuation must be 0');
    assert(supplierReportService.getPurchasesSummary('ALL', range).totalPurchasesValue === 0, 'Clean Purchases report must be 0');
    return 'Dashboard, Notifications, P&L, Cash Book, Trial Balance, Balance Sheet & all trade reports cleanly initialize at 0.';
  });

  await runCase('CLEAN-03', 'Only ONE Super Admin account exists; legacy demo logins are rejected', async () => {
    const users = userMockService.getUsers('SUPER_ADMIN');
    assert(users.length === 1, `Expected strictly 1 user at startup, got ${users.length}`);
    assert(users[0].email === 'admin@gmail.com', `Unexpected email: ${users[0].email}`);
    assert(users[0].role === 'SUPER_ADMIN', `Unexpected role: ${users[0].role}`);
    assert(users[0].loginEnabled === true && users[0].isProtected === true, 'Protected Super Admin flags required');

    const badLegacy1 = await authService.login({ username: 'superadmin', password: 'Super@123' });
    assert(!badLegacy1.success, 'Removed demo login superadmin/Super@123 must fail');

    const badLegacy2 = await authService.login({ username: 'admin.main', password: 'Admin@123' });
    assert(!badLegacy2.success, 'Removed demo login admin.main/Admin@123 must fail');

    const wrongPass = await authService.login({ username: 'admin@gmail.com', password: 'wrong' });
    assert(!wrongPass.success, 'Wrong password must fail');

    const okLogin = await authService.login({ username: 'admin@gmail.com', password: 'admin@123', rememberMe: true });
    assert(okLogin.success && okLogin.data?.user.role === 'SUPER_ADMIN', 'Single Super Admin login failed');
    assert(okLogin.data?.defaultPortal === 'MANAGEMENT', 'Expected MANAGEMENT portal routing');

    const restored = await authService.restoreSession();
    assert(restored?.user.id === users[0].id, 'Session restore after valid login failed');

    authService.logout();
    assert(authService.getStoredSession() === null, 'Logout must clear stored session');
    return 'Single admin@gmail.com/admin@123 verified; legacy demo credentials rejected; logout verified.';
  });

  await runCase('CLEAN-04', 'LoginScreen & Empty-Branch Dashboard contain zero demo/mock/development UI text', () => {
    const loginHtml = renderToStaticMarkup(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(BranchProvider, null, React.createElement(ToastProvider, null, React.createElement(LoginScreen)))
      )
    );
    assert(!loginHtml.includes('Demo Login'), 'LoginScreen must not expose Demo Login');
    assert(!loginHtml.includes('Development Only'), 'LoginScreen must not expose Development Only badge');
    assert(!loginHtml.includes('LOGIN AS'), 'LoginScreen must not expose manual LOGIN AS role selector');
    assert(!loginHtml.includes('Forgot Password?'), 'LoginScreen must not expose dead Forgot Password? flow');
    assert(!loginHtml.includes('superadmin'), 'LoginScreen must not embed old demo credentials');

    memLocal.setItem('lc_active_branch_id', 'ALL');
    const sessionObj = {
      user: {
        id: 'USR-SA-001',
        fullName: 'Asif Ali Laghari',
        username: 'admin@gmail.com',
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
      },
      token: 'tok-clean-verify',
      permissions: [],
      assignedBranch: null,
      allowedBranches: 'all',
      defaultPortal: 'MANAGEMENT',
      rememberMe: true,
      expiresAt: Date.now() + 3600_000,
    };
    memLocal.setItem('lc_remember_me', 'true');
    memLocal.setItem('lc_auth_session', JSON.stringify(sessionObj));

    const dashHtml = renderToStaticMarkup(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(BranchProvider, null, React.createElement(DashboardScreen, { onNavigateTab: () => {} }))
      )
    );
    assert(dashHtml.includes('Create your first branch to continue'), 'Empty-branch onboarding banner missing');
    assert(!dashHtml.includes('BR-001') && !dashHtml.includes('Main Branch'), 'Hardcoded BR-001 / Main Branch leak detected');

    // Empty-state render audit across all major pages & all 7 report families (zero NaN / crash)
    const emptyScreens: Array<[string, React.ReactElement]> = [
      ['Sales', React.createElement(SalesManagementScreen, { initialTab: 'invoices' })],
      ['Inventory', React.createElement(InventoryScreen, {})],
      ['Purchases', React.createElement(PurchasesScreen, {})],
      ['MoneyServices', React.createElement(ManagementMoneyScreen)],
      ['EasyLoad', React.createElement(ManagementEasyLoadScreen)],
      ['Accounts', React.createElement(AccountsCashScreen)],
      ['Shifts', React.createElement(ShiftsCountersScreen)],
      ['Expenses', React.createElement(ManagementExpensesScreen)],
      ['Users', React.createElement(UsersScreen)],
      ['Settings', React.createElement(SettingsConfigScreen)],
      ['Notifications', React.createElement(NotificationsScreen, { onBack: () => {}, onNavigateTab: () => {}, portalType: 'MANAGEMENT' })],
      ['Reports-Home', React.createElement(ReportingCenterScreen, { initialCategory: 'HOME' })],
      ['Reports-Financial', React.createElement(ReportingCenterScreen, { initialCategory: 'FINANCIAL' })],
      ['Reports-Sales', React.createElement(ReportingCenterScreen, { initialCategory: 'SALES_CUSTOMERS' })],
      ['Reports-Inventory', React.createElement(ReportingCenterScreen, { initialCategory: 'INVENTORY_STOCK' })],
      ['Reports-Purchases', React.createElement(ReportingCenterScreen, { initialCategory: 'PURCHASES_SUPPLIERS' })],
      ['Reports-MS', React.createElement(ReportingCenterScreen, { initialCategory: 'MONEY_SERVICES' })],
      ['Reports-EL', React.createElement(ReportingCenterScreen, { initialCategory: 'EASY_LOAD' })],
      ['Reports-Cash', React.createElement(ReportingCenterScreen, { initialCategory: 'CASH_SETTLEMENTS' })],
    ];
    for (const [label, el] of emptyScreens) {
      const rendered = renderToStaticMarkup(
        React.createElement(
          ToastProvider,
          null,
          React.createElement(AuthProvider, null, React.createElement(BranchProvider, null, el))
        )
      );
      assert(rendered.length > 50, `Empty screen "${label}" rendered blank output`);
      assert(!rendered.includes('>NaN<') && !rendered.includes('Rs NaN'), `Empty screen "${label}" rendered NaN!`);
    }
    return `LoginScreen clean & all ${emptyScreens.length + 1} empty-state screens rendered cleanly with zero NaN/crash.`;
  });

  await runCase('CLEAN-05', 'CLEAN_HANDOFF_V1 clears stale TEST_APK_DATASET_V1 ONCE, verifies first-time onboarding setup & persists across restarts', () => {
    const firstBootStorage = createMemoryStorage();
    firstBootStorage.setItem('lc_test_apk_dataset_version', 'TEST_APK_DATASET_V1');
    firstBootStorage.setItem('lc_qa_test_data_version', 'QA_TEST_DATA_V2');
    firstBootStorage.setItem('lc_app_data_version', 'CLEAN_APK_V1');
    firstBootStorage.setItem('lc_store_branches', JSON.stringify([{ id: 'BR-001', name: 'Main Branch' }]));
    firstBootStorage.setItem('lc_store_sales', JSON.stringify([{ id: 'OLD-SALE' }]));
    firstBootStorage.setItem('lc_store_users', JSON.stringify([{ id: 'USR-SA-001' }, { id: 'USR-DEMO-1' }]));
    firstBootStorage.setItem('lc_auth_session', JSON.stringify({ user: { username: 'mainadmin@laghari.test' } }));
    (globalThis as unknown as { localStorage: Storage }).localStorage = firstBootStorage;

    ensureCleanAppDataMigration();
    assert(firstBootStorage.getItem(APP_DATA_VERSION_STORAGE_KEY) === 'CLEAN_HANDOFF_V1', 'CLEAN_HANDOFF_V1 version marker missing');
    assert(firstBootStorage.getItem('lc_test_apk_dataset_version') === null, 'Old TEST_APK_DATASET_V1 marker not cleared');
    assert(firstBootStorage.getItem('lc_qa_test_data_version') === null, 'Old QA_TEST_DATA_V2 marker not cleared');
    assert(firstBootStorage.getItem('lc_store_branches') === null, 'Old demo branches key not cleared');
    assert(firstBootStorage.getItem('lc_store_sales') === null, 'Old demo sales key not cleared');
    assert(firstBootStorage.getItem('lc_store_users') === null, 'Old test users key not cleared');
    assert(firstBootStorage.getItem('lc_auth_session') === null, 'Old demo session key not cleared');

    // Full First-Time Onboarding Setup from Zero: Branch -> Admin & Sales Users -> Counter -> Account -> Product -> Customer -> Supplier -> EasyLoad -> Fee Rule -> Expense Category
    const brRes = branchMockService.addBranch({
      name: 'Flagship Center',
      code: 'FLG',
      phone: '03001112233',
      address: 'Market Road',
      city: 'Lahore',
      status: 'ACTIVE',
    });
    assert(brRes.success && brRes.branch, `Branch creation failed: ${brRes.error}`);
    const branchId = brRes.branch.id;
    const branchMap = { [branchId]: brRes.branch.name };

    const admRes = userMockService.addUser(
      {
        fullName: 'First Branch Admin',
        username: 'admin.flg@company.com',
        phone: '03001112234',
        role: 'ADMIN',
        assignedBranchId: branchId,
        password: 'Password@123',
        permissions: ['VIEW_DASHBOARD', 'VIEW_SALES', 'MANAGE_SALES'],
      },
      branchMap,
      { id: 'USR-SA-001', role: 'SUPER_ADMIN', assignedBranchId: null }
    );
    assert(admRes.success && admRes.user, `Admin creation failed: ${admRes.error}`);

    const ctrRes = counterMockService.addCounter(
      { name: 'Front Desk', code: 'FD-1', branchId, status: 'ACTIVE' },
      branchMap
    );
    assert(ctrRes.success && ctrRes.counter, 'Counter creation failed');

    const accRes = paymentAccountMockService.addAccount(
      {
        name: 'Cash Drawer 1',
        type: 'PHYSICAL_CASH',
        custodyTier: 'ADMIN_CUSTODY',
        custodianUserId: 'USR-SA-001',
        provider: 'Cash',
        accountNumber: 'CASH-FLG-1',
        branchId,
        openingBalance: 25000,
        status: 'ACTIVE',
      },
      branchMap
    );
    assert(accRes.success && accRes.account, `Account creation failed: ${accRes.error}`);

    const cust = customerMockService.addCustomer({ name: 'Walk-in Test Client', mobile: '03019998877', status: 'ACTIVE' }, 'Super Admin');
    const sup = supplierMockService.addSupplier(
      {
        supplierCode: 'SUP-0001',
        name: 'Premier Distributor',
        phone: '03028887766',
        address: 'Hall Road',
        city: 'Lahore',
        contactPerson: 'Tariq',
        openingBalance: 0,
        openingBalanceType: 'NONE',
        status: 'ACTIVE',
      },
      'Super Admin',
      branchId
    );
    const expCat = expenseCategoryMockService.addCategory({ name: 'Store Security', description: 'Night watchman & CCTV', approvalThreshold: 15000 });
    const rule = feeRuleMockService.addFeeRule({ name: 'JC Send Flat', provider: 'JazzCash', transactionType: 'SEND_MONEY', chargeMethod: 'FIXED', handlingMode: 'ADD_ON_TOP', fixedFee: 50, status: 'ACTIVE', branchId }, { role: 'SUPER_ADMIN' });
    const prov = loadProviderMockService.addProvider({ name: 'Jazz', providerCode: 'JAZZ', supportsLoad: true, supportsPackages: true }, { actorRole: 'SUPER_ADMIN' });
    assert(Boolean(cust.id) && Boolean(sup.id) && Boolean(expCat.id) && rule.success && Boolean(prov.id), 'Master / provider first-time setup failed');

    const prod = productMockService.addProduct({
      name: 'Test USB-C Adapter',
      sku: 'ACC-0001',
      barcode: 'LGC-ACC0001-0001',
      productType: 'ACCESSORY',
      categoryId: 'CAT-ACC',
      brandId: 'BRD-GEN',
      unitId: 'UNIT-PCS',
      defaultPurchaseCost: 800,
      defaultSalePrice: 1200,
      reorderLevel: 5,
      imeiTracking: false,
      serialTracking: false,
      status: 'ACTIVE',
      createdBy: 'USR-SA-001',
      updatedBy: 'USR-SA-001',
    });
    assert(Boolean(prod.id), 'Product creation failed');

    // Simulate app restart with a fresh Storage wrapper copying raw persisted strings
    const secondBootStorage = createMemoryStorage();
    for (let i = 0; i < firstBootStorage.length; i += 1) {
      const k = firstBootStorage.key(i)!;
      secondBootStorage.setItem(k, firstBootStorage.getItem(k)!);
    }
    (globalThis as unknown as { localStorage: Storage }).localStorage = secondBootStorage;

    const persistedBranches = loadPersistedData<typeof brRes.branch[]>('lc_store_branches', []);
    const persistedAccounts = loadPersistedData<typeof accRes.account[]>('lc_store_payment_accounts', []);
    const persistedProducts = loadPersistedData<typeof prod[]>('lc_store_products', []);

    assert(secondBootStorage.getItem(APP_DATA_VERSION_STORAGE_KEY) === 'CLEAN_HANDOFF_V1', 'CLEAN_HANDOFF_V1 marker must persist');
    assert(persistedBranches.length === 1 && persistedBranches[0].name === 'Flagship Center', 'Created branch lost across restart');
    assert(persistedAccounts.length === 1 && persistedAccounts[0].currentBalance === 25000, 'Created account lost across restart');
    assert(persistedProducts.length === 1 && persistedProducts[0].sku === 'ACC-0001', 'Created product lost across restart');
    return 'CLEAN_HANDOFF_V1 wiped stale test seed ONCE, created Branch/Users/Masters/Accounts/Products cleanly from zero, and persisted across restart.';
  });

  console.log(`\nCLEAN MOBILE APK STARTUP SUITE: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
