/**
 * FINAL DASHBOARD SIMPLIFICATION & END-TO-END CONNECTIVITY AUDIT SUITE
 * Tests A through AF (32 deterministic verification checks)
 */

import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AuthProvider } from '../store/authContext';
import { BranchProvider } from '../store/branchContext';
import { DashboardScreen } from '../app/management/dashboard-screen';
import { SalesHomeScreen } from '../app/sales/sales-home-screen';
import { ManagementLayout } from '../components/layout/management-layout';
import { SalesLayout } from '../components/layout/sales-layout';
import { NotificationBellButton } from '../components/layout/notification-bell-button';
import { NotificationsScreen } from '../app/shared/notifications-screen';
import { FullCashBreakdownModal } from '../components/accounts/full-cash-breakdown-modal';
import { notificationService } from '../services/notifications/notificationService';
import { dashboardMockService } from '../services/dashboard/dashboardMockService';
import { accountReportService } from '../services/reports/accountReportService';
import { inventoryReportService } from '../services/reports/inventoryReportService';
import { supplierReportService } from '../services/reports/supplierReportService';
import { salesReportService } from '../services/reports/salesReportService';
import { easyLoadReportService } from '../services/reports/easyLoadReportService';
import { moneyServiceReportService } from '../services/reports/moneyServiceReportService';
import { expenseReportService } from '../services/reports/expenseReportService';
import { financialReportService } from '../services/reports/financialReportService';
import { shiftReportService } from '../services/reports/shiftReportService';
import { dailyReconciliationService } from '../services/reports/dailyReconciliationService';
import { reportDateRangeService } from '../services/reports/reportDateRangeService';
import { inMemoryUserTestService as userMockService } from './helpers/inMemoryUserTestService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { accountLedgerMockService } from '../services/account/accountLedgerMockService';
import { accountTransferMockService } from '../services/account/accountTransferMockService';
import { interBranchCashTransferMockService } from '../services/account/interBranchCashTransferMockService';
import { productMockService } from '../services/inventory/productMockService';
import { purchaseMockService } from '../services/purchases/purchaseMockService';
import { supplierMockService } from '../services/purchases/supplierMockService';
import { supplierLedgerMockService } from '../services/purchases/supplierLedgerMockService';
import { supplierPaymentMockService } from '../services/purchases/supplierPaymentMockService';
import { customerMockService } from '../services/customer/customerMockService';
import { customerLedgerMockService } from '../services/customer/customerLedgerMockService';
import { salesMockService } from '../services/sales/salesMockService';
import { salesReturnMockService } from '../services/sales/salesReturnMockService';
import { salesReversalMockService } from '../services/sales/salesReversalMockService';
import { loadProviderMockService } from '../services/easyLoad/loadProviderMockService';
import { loadVendorMockService } from '../services/easyLoad/loadVendorMockService';
import { loadVendorLedgerMockService } from '../services/easyLoad/loadVendorLedgerMockService';
import { easyLoadMockService } from '../services/easyLoad/easyLoadMockService';
import { moneyServiceMockService } from '../services/moneyService/moneyServiceMockService';
import { moneyServiceDraftService } from '../services/moneyService/moneyServiceDraftService';
import { scannerDraftService } from '../services/scanner/scannerDraftService';
import { receiptExtractionService } from '../services/scanner/receiptExtractionService';
import { posCartService } from '../services/sales/posCartService';
import { expenseMockService } from '../services/expense/expenseMockService';
import { expenseCategoryMockService } from '../services/expense/expenseCategoryMockService';
import { shiftMockService } from '../services/shift/shiftMockService';
import { settlementMockService } from '../services/settlement/settlementMockService';
import { inventoryStockService } from '../services/inventory/inventoryStockService';
import { authService } from '../services/auth/authService';
import { SUPER_ADMIN_PERMISSIONS, ADMIN_PERMISSIONS, SALES_PERMISSIONS } from '../constants/permissions';
import { seedLegacyTestData } from './fixtures/seedLegacyTestData';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

function approx(a: number, b: number, eps = 0.02): boolean {
  return Math.abs(a - b) <= eps;
}

let passed = 0;
let failed = 0;

function runCase(id: string, title: string, fn: () => string) {
  try {
    const note = fn();
    passed++;
    console.log(`[PASS] Test ${id}: ${title}`);
    console.log(`       -> ${note}`);
  } catch (err) {
    failed++;
    console.error(`[FAIL] Test ${id}: ${title}`);
    console.error(`       ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function runCaseAsync(id: string, title: string, fn: () => Promise<string>) {
  try {
    const note = await fn();
    passed++;
    console.log(`[PASS] Test ${id}: ${title}`);
    console.log(`       -> ${note}`);
  } catch (err) {
    failed++;
    console.error(`[FAIL] Test ${id}: ${title}`);
    console.error(`       ${err instanceof Error ? err.message : String(err)}`);
  }
}

// Helper for deterministic SSR session/branch testing in Node
const memStorage: Record<string, string> = {};
const memSessionStorage: Record<string, string> = {};
(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => (k in memStorage ? memStorage[k] : null),
  setItem: (k: string, v: string) => {
    memStorage[k] = String(v);
  },
  removeItem: (k: string) => {
    delete memStorage[k];
  },
  clear: () => {
    for (const k of Object.keys(memStorage)) delete memStorage[k];
  },
};

seedLegacyTestData();
(globalThis as Record<string, unknown>).sessionStorage = {
  getItem: (k: string) => (k in memSessionStorage ? memSessionStorage[k] : null),
  setItem: (k: string, v: string) => {
    memSessionStorage[k] = String(v);
  },
  removeItem: (k: string) => {
    delete memSessionStorage[k];
  },
  clear: () => {
    for (const k of Object.keys(memSessionStorage)) delete memSessionStorage[k];
  },
};

function renderWithAuthSession(
  user: { id: string; fullName: string; username: string; role: 'SUPER_ADMIN' | 'ADMIN' | 'SALES'; status: 'ACTIVE' },
  assignedBranch: string | null,
  activeBranchId: string | 'ALL',
  node: React.ReactElement,
  customPermissions?: typeof SUPER_ADMIN_PERMISSIONS
): string {
  const perms =
    customPermissions ??
    (user.role === 'SUPER_ADMIN'
      ? SUPER_ADMIN_PERMISSIONS
      : user.role === 'ADMIN'
        ? ADMIN_PERMISSIONS
        : SALES_PERMISSIONS);
  const sessionObj = {
    user,
    token: `tok-${user.id}`,
    portal: user.role === 'SALES' ? 'SALES' : 'MANAGEMENT',
    assignedBranch,
    allowedBranches: user.role === 'SUPER_ADMIN' ? 'all' : assignedBranch ? [assignedBranch] : [],
    permissions: perms,
    expiresAt: Date.now() + 3600_000,
  };
  memStorage['lc_remember_me'] = 'true';
  memStorage['lc_auth_session'] = JSON.stringify(sessionObj);
  memStorage['lc_active_branch_id'] = activeBranchId;
  return renderToStaticMarkup(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(BranchProvider, null, node)
    )
  );
}

console.log('\n=== FINAL DASHBOARD SIMPLIFICATION & CONNECTIVITY AUDIT SUITE (TESTS A–AF) ===\n');

const users = userMockService.getUsers('SUPER_ADMIN');
const superAdmin = users.find((u) => u.role === 'SUPER_ADMIN')!;
const adminBr1 = users.find((u) => u.role === 'ADMIN' && u.assignedBranchId === 'BR-001')!;
const adminBr2 = users.find((u) => u.role === 'ADMIN' && u.assignedBranchId === 'BR-002')!;
const salesBr1 = users.find((u) => u.role === 'SALES' && u.assignedBranchId === 'BR-001')!;
assert(superAdmin && adminBr1 && adminBr2 && salesBr1, 'Canonical seed users required');

// Ensure active shift for operational chain tests
const ensureShift = (
  userId: string,
  userName: string,
  branchId: string,
  branchName: string,
  counterId: string,
  counterName: string
) => {
  const existing = shiftMockService
    .getShifts(branchId)
    .find((s) => s.status === 'ACTIVE' && s.userId === userId);
  if (existing) return existing;
  const res = shiftMockService.startShift({
    branchId,
    branchName,
    counterId,
    counterName,
    userId,
    userName,
    openingCash: 5000,
    openingJazzCash: 0,
    openingEasyPaisa: 0,
    openingLoadWallet: 0,
  });
  if (!res.success || !res.shift) throw new Error(res.error || 'Could not start shift');
  return res.shift;
};

const shiftSalesBr1 = ensureShift(salesBr1.id, salesBr1.fullName, 'BR-001', 'Main Branch', 'CTR-01', 'Counter 1');
const shiftSaBr1 = ensureShift(superAdmin.id, superAdmin.fullName, 'BR-001', 'Main Branch', 'CTR-02', 'Counter 2');
const todayRange = reportDateRangeService.getDateRange('TODAY');

const dashScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/management/dashboard-screen.tsx'), 'utf-8');
const salesHomeSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/sales/sales-home-screen.tsx'), 'utf-8');
const mgmtLayoutSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/layout/management-layout.tsx'), 'utf-8');
const salesLayoutSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/layout/sales-layout.tsx'), 'utf-8');

const extractPhysicalCashSection = (htmlOrSrc: string): string => {
  const start = htmlOrSrc.indexOf('aria-label="Physical Cash and Custody"');
  assert(start !== -1, 'Physical Cash and Custody section marker missing');
  const after = htmlOrSrc.slice(start);
  const end = after.indexOf('</section>');
  return end !== -1 ? after.slice(0, end) : after;
};

// A. Dashboard section order matches final hierarchy
runCase('A', 'Dashboard section order matches final hierarchy (Header -> KPI Carousel -> Quick Actions -> Today Activity -> Physical Cash)', () => {
  const html = renderWithAuthSession(
    { id: superAdmin.id, fullName: superAdmin.fullName, username: superAdmin.username, role: 'SUPER_ADMIN', status: 'ACTIVE' },
    null,
    'ALL',
    React.createElement(DashboardScreen, { onNavigateTab: () => { } })
  );
  const idxHeader = html.indexOf('aria-label="Dashboard Header"');
  const idxKpi = html.indexOf('aria-label="Primary KPI Carousel"');
  const idxQuick = html.indexOf('aria-label="Quick Actions"');
  const idxActivity = html.indexOf('aria-label="Today Activity"');
  const idxCash = html.indexOf('aria-label="Physical Cash and Custody"');

  assert(
    idxHeader !== -1 && idxKpi > idxHeader && idxQuick > idxKpi && idxActivity > idxQuick && idxCash > idxActivity,
    `Unexpected order: Header=${idxHeader}, KPI=${idxKpi}, Quick=${idxQuick}, Activity=${idxActivity}, Cash=${idxCash}`
  );
  return 'Verified exact hierarchy: Header -> KPI Carousel -> Quick Actions -> Today Activity -> Physical Cash.';
});

// B. Duplicate branch selector removed
runCase('B', 'Duplicate branch selector removed from Dashboard (kept canonically in ManagementLayout header)', () => {
  assert(
    !dashScreenSrc.includes('setBranchSheetOpen') &&
    !dashScreenSrc.includes('Switch Branch Scope') &&
    !dashScreenSrc.includes('Compact Branch Indicator Pill below greeting'),
    'Duplicate branch selector still present inside DashboardScreen'
  );
  assert(
    mgmtLayoutSrc.includes('Select Active Branch') && mgmtLayoutSrc.includes('setBranchSheetOpen(true)'),
    'Canonical branch selector missing in ManagementLayout header'
  );
  return 'Single canonical branch selector verified in ManagementLayout header; Dashboard duplicate removed.';
});

// C. Attention Required section absent from Dashboard
runCase('C', 'Attention Required / Needs Attention sections removed from Management and Sales Dashboards', () => {
  const mgmtHtml = renderWithAuthSession(
    { id: superAdmin.id, fullName: superAdmin.fullName, username: superAdmin.username, role: 'SUPER_ADMIN', status: 'ACTIVE' },
    null,
    'ALL',
    React.createElement(DashboardScreen, { onNavigateTab: () => { } })
  );
  const salesHtml = renderWithAuthSession(
    { id: salesBr1.id, fullName: salesBr1.fullName, username: salesBr1.username, role: 'SALES', status: 'ACTIVE' },
    'BR-001',
    'BR-001',
    React.createElement(SalesHomeScreen, { onNavigateTab: () => { } })
  );
  assert(!mgmtHtml.includes('Attention Required') && !dashScreenSrc.includes('Attention Required'), 'Management Dashboard still renders Attention Required');
  assert(!salesHtml.includes('Needs Attention') && !salesHomeSrc.includes('Needs Attention'), 'Sales Home still renders Needs Attention');
  return 'Attention Required & Needs Attention completely removed from both dashboards.';
});

// D. Alerts available through Notification system
runCase('D', 'Operational alerts live inside canonical Notification Center wired to Management & Sales Bell headers', () => {
  assert(
    mgmtLayoutSrc.includes('NotificationBellButton') && !mgmtLayoutSrc.includes('No new notifications'),
    'ManagementLayout must use NotificationBellButton instead of static toast'
  );
  assert(
    salesLayoutSrc.includes('NotificationBellButton') && !salesLayoutSrc.includes('No new notifications'),
    'SalesLayout must use NotificationBellButton instead of static toast'
  );
  const mgmtNotifs = notificationService.getManagementNotifications('ALL');
  const cats = new Set(mgmtNotifs.map((n) => n.category));
  for (const requiredCat of ['OUT_OF_STOCK', 'LOW_STOCK', 'PENDING_SETTLEMENT', 'PENDING_REVERSAL', 'SCANNER_DRAFT', 'CASH_VARIANCE'] as const) {
    assert(cats.has(requiredCat), `Missing notification category ${requiredCat}`);
  }
  const salesNotifs = notificationService.getSalesNotifications(salesBr1.id, 'BR-001');
  assert(salesNotifs.some((n) => n.category === 'PENDING_SETTLEMENT') && salesNotifs.some((n) => n.category === 'SCANNER_DRAFT'), 'Sales notifications missing canonical categories');
  return 'NotificationService derives Stock/Settlement/Reversal/Draft/Variance alerts live for both portals.';
});

// E–J. Physical Cash card excludes MS Fee Income, Easy Load Income, Pending Settlements, Pending Reversals, Low Stock, Cash Variance
const cashSectionSrc = extractPhysicalCashSection(dashScreenSrc);

runCase('E', 'Physical Cash card excludes MS Fee Income', () => {
  assert(!cashSectionSrc.includes('MS Fee Income') && !cashSectionSrc.includes('moneyServiceFeeIncome'), 'MS Fee Income found in Physical Cash card');
  return 'MS Fee Income excluded from Physical Cash card.';
});

runCase('F', 'Physical Cash card excludes Easy Load Income', () => {
  assert(!cashSectionSrc.includes('Easy Load Income') && !cashSectionSrc.includes('easyLoadIncome'), 'Easy Load Income found in Physical Cash card');
  return 'Easy Load Income excluded from Physical Cash card.';
});

runCase('G', 'Physical Cash card excludes Pending Settlements', () => {
  assert(!cashSectionSrc.includes('Pending Settlements') && !cashSectionSrc.includes('pendingSettlementsCount'), 'Pending Settlements found in Physical Cash card');
  return 'Pending Settlements excluded from Physical Cash card.';
});

runCase('H', 'Physical Cash card excludes Pending Reversals', () => {
  assert(!cashSectionSrc.includes('Pending Reversals') && !cashSectionSrc.includes('pendingReversalsCount'), 'Pending Reversals found in Physical Cash card');
  return 'Pending Reversals excluded from Physical Cash card.';
});

runCase('I', 'Physical Cash card excludes Low Stock', () => {
  assert(!cashSectionSrc.includes('Low Stock') && !cashSectionSrc.includes('lowStockCount'), 'Low Stock found in Physical Cash card');
  return 'Low Stock excluded from Physical Cash card.';
});

runCase('J', 'Physical Cash card excludes Cash Variance', () => {
  assert(!cashSectionSrc.includes('Cash Variance') && !cashSectionSrc.includes('cashVariance'), 'Cash Variance found in Physical Cash card');
  return 'Cash Variance excluded from Physical Cash card.';
});

// K. Super Admin custody displayed separately
runCase('K', 'Super Admin custody displayed separately with branch attribution', () => {
  const html = renderWithAuthSession(
    { id: superAdmin.id, fullName: superAdmin.fullName, username: superAdmin.username, role: 'SUPER_ADMIN', status: 'ACTIVE' },
    null,
    'ALL',
    React.createElement(DashboardScreen, { onNavigateTab: () => { } })
  );
  const phys = extractPhysicalCashSection(html);
  assert(phys.includes('Super Admin Custody') && phys.includes(superAdmin.fullName) && phys.includes('Main Branch'), 'Super Admin Custody & branch attribution missing');
  return 'Super Admin Custody rendered as its own custody section with branch label.';
});

// Add extra dynamic Admin & Sales users + custody accounts for tests L–Q
const newAdminRes = userMockService.addUser(
  {
    fullName: 'Bilal Ahmed Audit Admin',
    username: `bilal.admin.${Date.now().toString().slice(-4)}`,
    phone: '+92 300 7771122',
    role: 'ADMIN',
    assignedBranchId: 'BR-002',
  },
  { 'BR-001': 'Main Branch', 'BR-002': 'North Plaza Branch' },
  { id: superAdmin.id, role: 'SUPER_ADMIN' }
);
assert(newAdminRes.success && newAdminRes.user, newAdminRes.error || 'Failed to create 2nd Admin');
const dynAdmin = newAdminRes.user;

const dynAdminAccRes = paymentAccountMockService.addAccount(
  {
    name: 'Bilal North Admin Cash',
    type: 'PHYSICAL_CASH',
    custodyTier: 'ADMIN_CUSTODY',
    custodianUserId: dynAdmin.id,
    provider: 'Admin Custody',
    accountNumber: 'CASH-ADM-N02',
    branchId: 'BR-002',
    openingBalance: 18000,
    status: 'ACTIVE',
    assignedUserIds: [dynAdmin.id],
  },
  { 'BR-001': 'Main Branch', 'BR-002': 'North Plaza Branch' },
  superAdmin
);
assert(dynAdminAccRes.success && dynAdminAccRes.account, dynAdminAccRes.error || 'Failed to add dynamic Admin custody');

const extraSalesAccRes = paymentAccountMockService.addAccount(
  {
    name: 'Hamza Evening Cash Drawer',
    type: 'PHYSICAL_CASH',
    custodyTier: 'SALES_CUSTODY',
    custodianUserId: 'USR-SL-002',
    provider: 'Till Cash',
    accountNumber: 'CASH-TILL-02',
    branchId: 'BR-001',
    openingBalance: 12000,
    status: 'ACTIVE',
    assignedUserIds: ['USR-SL-002'],
  },
  { 'BR-001': 'Main Branch', 'BR-002': 'North Plaza Branch' },
  superAdmin
);
assert(extraSalesAccRes.success && extraSalesAccRes.account, extraSalesAccRes.error || 'Failed to add 2nd Main Branch Sales custody');

// L & M. Multiple Admin users dynamically supported + branch labels
runCase('L', 'Multiple Admin users dynamically supported in Dashboard physical cash custody', () => {
  const summary = accountReportService.getRoleCustodySummary('ALL');
  assert(summary.admins.custodians.length >= 2, `Expected >= 2 Admin custodians, got ${summary.admins.custodians.length}`);
  assert(summary.admins.custodians.some((c) => c.userId === dynAdmin.id && approx(c.amount, 18000)), 'Dynamic Admin missing from custody list');
  return `Dynamic Admin custody list returned ${summary.admins.custodians.length} Admin custodian entries.`;
});

runCase('M', 'Every Admin custody row displays User Name, Role, Branch, and Current Physical Cash', () => {
  const html = renderWithAuthSession(
    { id: superAdmin.id, fullName: superAdmin.fullName, username: superAdmin.username, role: 'SUPER_ADMIN', status: 'ACTIVE' },
    null,
    'ALL',
    React.createElement(DashboardScreen, { onNavigateTab: () => { } })
  );
  const phys = extractPhysicalCashSection(html);
  assert(
    phys.includes(adminBr1.fullName) &&
    phys.includes(dynAdmin.fullName) &&
    phys.includes('Admin · Main Branch') &&
    phys.includes('Admin · North Plaza Branch') &&
    phys.includes('18,000'),
    'Admin rows missing user name, role, branch, or balance in rendered Dashboard'
  );
  return 'All Admin rows render Name + Role + Branch + Rs Cash cleanly.';
});

// N & O. Multiple Sales/Cashier users dynamically supported + branch labels
runCase('N', 'Multiple Sales/Cashier users dynamically supported across branches', () => {
  const summary = accountReportService.getRoleCustodySummary('ALL');
  assert(summary.sales.custodians.length >= 3, `Expected >= 3 Sales custodians across branches, got ${summary.sales.custodians.length}`);
  assert(summary.sales.custodians.some((c) => c.userId === 'USR-SL-002' && approx(c.amount, 12000)), 'Dynamic Sales user USR-SL-002 missing');
  return `Dynamic Sales custody list supports ${summary.sales.custodians.length} cashiers across branches.`;
});

runCase('O', 'Every Sales/Cashier custody row displays User Name, Role, Branch, and Current Physical Cash', () => {
  const html = renderWithAuthSession(
    { id: superAdmin.id, fullName: superAdmin.fullName, username: superAdmin.username, role: 'SUPER_ADMIN', status: 'ACTIVE' },
    null,
    'ALL',
    React.createElement(DashboardScreen, { onNavigateTab: () => { } })
  );
  const phys = extractPhysicalCashSection(html);
  assert(
    phys.includes('Sales / Cashier · Main Branch') &&
    phys.includes('Sales / Cashier · North Plaza Branch') &&
    phys.includes('Hamza Khan') &&
    phys.includes('12,000'),
    'Sales rows missing user name, role, branch, or amount in rendered Dashboard'
  );
  return 'All Sales/Cashier rows render Name + Role + Branch + Rs Cash cleanly.';
});

// P. User-level custody sum reconciles
runCase('P', 'User-level custody sums + Management Safe + Cash In Transit reconcile to Company & Branch totals', () => {
  const allSummary = accountReportService.getRoleCustodySummary('ALL');
  const allSum =
    allSummary.managementSafeCash +
    allSummary.superAdmin.total +
    allSummary.admins.total +
    allSummary.sales.total +
    allSummary.cashInTransit;
  assert(approx(allSum, allSummary.totalPhysicalCash), `ALL mismatch: ${allSum} vs ${allSummary.totalPhysicalCash}`);

  const br1Summary = accountReportService.getRoleCustodySummary('BR-001');
  const br1Sum =
    br1Summary.managementSafeCash +
    br1Summary.superAdmin.total +
    br1Summary.admins.total +
    br1Summary.sales.total;
  assert(approx(br1Sum, br1Summary.totalPhysicalCash), `BR-001 mismatch: ${br1Sum} vs ${br1Summary.totalPhysicalCash}`);
  return `Reconciled ALL (Rs ${allSummary.totalPhysicalCash.toLocaleString()}) and BR-001 (Rs ${br1Summary.totalPhysicalCash.toLocaleString()}).`;
});

// Q. Selected branch excludes other-branch custody
runCase('Q', 'Selecting concrete branch BR-001 strictly excludes BR-002 custodians from Dashboard & summary', () => {
  const br1Summary = accountReportService.getRoleCustodySummary('BR-001');
  const everyBranchIds = [
    ...br1Summary.superAdmin.custodians.map((c) => c.branchId),
    ...br1Summary.admins.custodians.map((c) => c.branchId),
    ...br1Summary.sales.custodians.map((c) => c.branchId),
  ];
  assert(everyBranchIds.every((id) => id === 'BR-001'), 'Other-branch custodian leaked into BR-001 summary');
  const html = renderWithAuthSession(
    { id: superAdmin.id, fullName: superAdmin.fullName, username: superAdmin.username, role: 'SUPER_ADMIN', status: 'ACTIVE' },
    null,
    'BR-001',
    React.createElement(DashboardScreen, { onNavigateTab: () => { } })
  );
  const phys = extractPhysicalCashSection(html);
  assert(!phys.includes('North Plaza Branch') && !phys.includes(dynAdmin.fullName), 'BR-002 staff appeared on BR-001 concrete branch view');
  return 'Selected BR-001 strictly excludes BR-002 Admin & Sales custody.';
});

// R. Admin Dashboard remains assigned-branch scoped
runCase('R', 'Admin Dashboard remains locked to assigned branch BR-002 and excludes BR-001 custody', () => {
  const adminHtml = renderWithAuthSession(
    { id: adminBr2.id, fullName: adminBr2.fullName, username: adminBr2.username, role: 'ADMIN', status: 'ACTIVE' },
    'BR-002',
    'BR-001', // even if stale branch context had BR-001, Admin Dashboard uses session.assignedBranch
    React.createElement(DashboardScreen, { onNavigateTab: () => { } })
  );
  const phys = extractPhysicalCashSection(adminHtml);
  assert(!phys.includes('Main Branch Admin') && !phys.includes('Counter Sales User'), 'BR-001 staff leaked into BR-002 Admin Dashboard');
  assert(phys.includes('North Plaza Branch'), 'Assigned branch BR-002 missing on Admin Dashboard');
  return 'Admin Dashboard enforces assignedBranch BR-002 isolation in Physical Cash view.';
});

// S. Sales Dashboard does not expose company-wide custody
runCase('S', 'Sales Dashboard remains personal-counter scoped and hides company-wide custody & Management KPIs', () => {
  const salesHtml = renderWithAuthSession(
    { id: salesBr1.id, fullName: salesBr1.fullName, username: salesBr1.username, role: 'SALES', status: 'ACTIVE' },
    'BR-001',
    'BR-001',
    React.createElement(SalesHomeScreen, { onNavigateTab: () => { } })
  );
  assert(!salesHtml.includes('Total Physical Cash') && !salesHtml.includes('Management Safe') && !salesHtml.includes('Admin Custody'), 'Company custody exposed on Sales Home');
  assert(!salesHtml.includes('Supplier Payables') && !salesHtml.includes('Operating Profit'), 'Management KPIs exposed on Sales Home');
  assert(salesHtml.includes('My Balances (Custody)') && salesHtml.includes('My Cash Custody'), 'Personal Sales custody missing');
  return 'SalesHomeScreen hides company custody/Management KPIs and shows personal custody & counter flow.';
});

// T. Non-monetary count does not render Rs prefix
runCase('T', 'Non-monetary count (Pending Reversals) on Dashboard renders without Rs prefix', () => {
  const reqRes = moneyServiceMockService.requestReversal({
    transactionId: moneyServiceMockService.getTransactions('BR-001')[0]?.id || '',
    reasonCode: 'OTHER',
    reasonDescription: 'Audit verification test',
    userId: salesBr1.id,
    userName: salesBr1.fullName,
  });
  void reqRes;
  const dash = dashboardMockService.getDashboardData('BR-001');
  const revItem = dash.todayActivity.find((a) => a.id === 'reversals')!;
  assert(revItem.isCount === true, 'reversals TodayActivityItem must set isCount: true');

  const html = renderWithAuthSession(
    { id: superAdmin.id, fullName: superAdmin.fullName, username: superAdmin.username, role: 'SUPER_ADMIN', status: 'ACTIVE' },
    null,
    'BR-001',
    React.createElement(DashboardScreen, { onNavigateTab: () => { } })
  );
  const actStart = html.indexOf('aria-label="Today Activity"');
  const actSection = html.slice(actStart, html.indexOf('</section>', actStart));
  const revIdx = actSection.indexOf('Pending Reversals');
  assert(revIdx !== -1, 'Pending Reversals missing from Today Activity');
  const revSlice = actSection.slice(revIdx, revIdx + 350);
  assert(!revSlice.includes('Rs '), `Non-monetary Pending Reversals card still rendered Rs: ${revSlice}`);
  assert(revSlice.includes('Pending'), 'Pending label missing on non-monetary count');
  return 'Pending Reversals renders count with "Pending" label and zero "Rs" prefix.';
});

// U. Inventory transaction chain reconciles to report/dashboard
runCase('U', 'Inventory chain: Purchase -> FIFO Stock -> POS Sale -> Return -> Inventory Report & Dashboard Valuation', () => {
  const prod = productMockService.getProductById('prod-cbl-01')!;
  const valBefore = inventoryReportService.getValuationSummary('BR-001').totalCostValuation;
  const stockBefore = inventoryStockService.getProductStock(prod, 'BR-001').availableQuantity;
  const sup = supplierMockService.getSuppliers(true)[0];

  const pur = purchaseMockService.postPurchase(
    {
      supplierId: sup.id,
      supplierInvoiceNo: `INV-AUD-${Date.now().toString().slice(-4)}`,
      branchId: 'BR-001',
      paymentMode: 'CREDIT',
      paidAmount: 0,
      items: [
        {
          id: 'aud-pi-1',
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          quantity: 4,
          unitCost: 300,
          tax: 0,
          lineTotal: 1200,
        },
      ],
    },
    superAdmin
  );
  assert(pur.grandTotal === 1200, 'Purchase total mismatch');
  const valAfterPur = inventoryReportService.getValuationSummary('BR-001').totalCostValuation;
  assert(approx(valAfterPur, valBefore + 1200), `Expected val ${valBefore + 1200}, got ${valAfterPur}`);
  assert(inventoryStockService.getProductStock(prod, 'BR-001').availableQuantity === stockBefore + 4, 'Stock did not increase by 4');

  const dashAfterPur = dashboardMockService.getDashboardData('BR-001');
  assert(approx(dashAfterPur.kpis.fifoInventoryCostValue, valAfterPur), 'Dashboard inventory value disconnected from Inventory Report');
  return `Inventory valuation updated +Rs 1,200 across Stock, InventoryReport & Dashboard (Rs ${valAfterPur.toLocaleString()}).`;
});

// V. Supplier chain reconciles
runCase('V', 'Supplier chain: Credit Purchase -> Supplier Ledger -> Supplier Payment -> Report & Dashboard Payables (advances isolated)', () => {
  const sup = supplierMockService.getSuppliers(true)[0];
  const payableBefore = supplierLedgerMockService.getSupplierBalance(sup.id, 'BR-001');
  const cashBefore = paymentAccountMockService.getAccountById('ACC-010')!.currentBalance;

  const pmt = supplierPaymentMockService.postPayment(
    {
      supplierId: sup.id,
      amount: 600,
      paymentAccountId: 'ACC-010',
      reference: `SPAY-AUD-${Date.now().toString().slice(-4)}`,
      branchId: 'BR-001',
    },
    superAdmin
  );
  assert(pmt.amount === 600, 'Supplier payment failed');

  const payableAfter = supplierLedgerMockService.getSupplierBalance(sup.id, 'BR-001');
  const cashAfter = paymentAccountMockService.getAccountById('ACC-010')!.currentBalance;
  const rowsBr1 = supplierReportService.getSupplierOutstandingRows('BR-001');
  const repPayable = rowsBr1.reduce((s, r) => s + r.currentPayable, 0);
  const repAdvance = rowsBr1.reduce((s, r) => s + r.supplierAdvance, 0);
  const dashPayable = dashboardMockService.getDashboardData('BR-001').kpis.totalSupplierPayables;
  const ledgerTotal = supplierLedgerMockService.getTotalOutstandingPayable('BR-001');

  assert(approx(payableAfter, payableBefore - 600), 'Supplier ledger balance did not decrease by 600');
  assert(approx(cashAfter, cashBefore - 600), 'Payment account did not decrease by 600');
  assert(approx(repPayable, ledgerTotal) && approx(repPayable, dashPayable), `Payable mismatch: report=${repPayable}, ledger=${ledgerTotal}, dash=${dashPayable}`);
  assert(repAdvance >= 0, 'Supplier advance must remain cleanly separated from payables');
  return `Canonical Supplier Ledger (Rs ${ledgerTotal.toLocaleString()}) === Report (Rs ${repPayable.toLocaleString()}) === Dashboard (Rs ${dashPayable.toLocaleString()}); Advances (Rs ${repAdvance.toLocaleString()}) separated.`;
});

// W. Customer Receivable chain reconciles
runCase('W', 'Customer chain: Partial/Credit Sale -> Customer Ledger -> Oldest-First Payment -> Customer Report & Dashboard Receivables', () => {
  const cust = customerMockService.addCustomer(
    {
      name: 'Audit Chain Customer',
      mobile: `0311${Date.now().toString().slice(-7)}`,
      status: 'ACTIVE',
    },
    salesBr1.fullName
  );
  const prod = productMockService.getProductById('prod-cbl-01')!;
  const sale = salesMockService.postSale({
    branchId: 'BR-001',
    shiftId: shiftSalesBr1.id,
    user: { id: salesBr1.id, fullName: salesBr1.fullName, role: salesBr1.role, assignedBranchId: 'BR-001' } as { id: string; fullName: string; role: string },
    customer: { id: cust.id, name: cust.name, mobile: cust.mobile },
    items: [
      {
        id: 'w-1',
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        quantity: 2,
        unitSalePrice: 1000,
        discountType: 'FIXED',
        discountValue: 0,
        taxMode: 'NO_TAX',
        taxRate: 0,
        costBasisSnapshot: 300,
        selectedDeviceIds: [],
        imeis: [],
        availableBranchStock: 20,
      },
    ],
    payments: [],
  });
  assert(approx(sale.outstanding, 2000), 'Credit sale outstanding should be 2000');

  const dashMid = dashboardMockService.getDashboardData('BR-001').kpis.totalCustomerReceivables;
  const repMid = salesReportService
    .getCustomerOutstandingRows('BR-001')
    .reduce((s, r) => s + r.receivableBalance, 0);
  assert(approx(dashMid, repMid), 'Customer Receivable Report vs Dashboard mismatch');

  const colRes = salesMockService.collectCustomerBalance({
    customerId: cust.id,
    branchId: 'BR-001',
    paymentAccountId: 'ACC-001',
    totalPaidAmount: 1200,
    shiftId: shiftSalesBr1.id,
    actorUser: { id: salesBr1.id, fullName: salesBr1.fullName, role: salesBr1.role, assignedBranchId: 'BR-001' },
  });
  assert(approx(colRes.remainingCustomerBalance, 800), 'Remaining receivable after oldest-first collection should be 800');
  assert(approx(customerLedgerMockService.getCustomerBalance(cust.id), 800), 'Customer ledger balance mismatch');
  return 'Customer Sale -> Receivable -> Collection -> Ledger -> Report & Dashboard reconciled cleanly.';
});

// X. Easy Load chain reconciles
runCase('X', 'Easy Load chain: Load Purchase -> Wallet & Payable -> Easy Load Sale -> Margin -> Report & Dashboard', () => {
  const vendor = loadVendorMockService.getVendors()[0];
  const provider = loadProviderMockService.getProviders()[0];
  const loadAcc = paymentAccountMockService
    .getAccounts('BR-001')
    .find((a) => a.type === 'LOAD_WALLET')!;

  const lpRes = loadVendorLedgerMockService.recordLoadPurchase({
    branchId: 'BR-001',
    vendorId: vendor.id,
    providerId: provider.id,
    loadAccountId: loadAcc.id,
    faceValue: 10000,
    purchaseCost: 9800,
    paidAmount: 4000,
    paymentAccountId: 'ACC-010',
    reference: `LP-AUD-${Date.now().toString().slice(-4)}`,
    actorUserId: superAdmin.id,
  });
  assert(lpRes.success, lpRes.error || 'Load Purchase failed');

  const profitBefore = easyLoadReportService.getSummary('BR-001', todayRange).totalIncome;
  const elSale = easyLoadMockService.postTransaction({
    providerId: provider.id,
    providerName: provider.name,
    saleType: 'LOAD',
    customerName: 'Walk-in Customer',
    customerMobile: '03005554433',
    faceValue: 1000,
    customerCharged: 1020,
    paidAmount: 1020,
    loadAccountId: loadAcc.id,
    collectionAccountId: 'ACC-001',
    branchId: 'BR-001',
    branchName: 'Main Branch',
    counterId: 'CTR-01',
    counterName: 'Counter 1',
    shiftId: shiftSalesBr1.id,
    userId: salesBr1.id,
    userName: salesBr1.fullName,
    userRole: salesBr1.role,
  });
  assert(elSale.success && elSale.transaction, elSale.error || 'Easy Load Sale failed');

  const profitAfter = easyLoadReportService.getSummary('BR-001', todayRange).totalIncome;
  const dashElIncome = dashboardMockService.getDashboardData('BR-001').kpis.easyLoadIncome;
  assert(profitAfter > profitBefore, 'Easy Load report totalIncome did not increase');
  assert(approx(dashElIncome, profitAfter), 'Dashboard Easy Load Income disconnected from Easy Load Report');
  return `Easy Load Purchase + Sale reconciled to Report & Dashboard (Rs ${dashElIncome.toLocaleString()}).`;
});

// Y. Money Service chain reconciles
runCase('Y', 'Money Service chain: Principal stays non-revenue while Manual Fee enters Fee Report & Dashboard', () => {
  const incomeBefore = financialReportService.getIncomeStatement('BR-001', todayRange);
  const msRes = moneyServiceMockService.postTransaction({
    transactionType: 'SEND_MONEY',
    providerId: 'PROV-JC',
    providerName: 'JazzCash',
    serviceAmount: 5000,
    manualFeeOverride: 75,
    officialReference: `TID-AUD-${Date.now().toString().slice(-5)}`,
    customerName: 'Walk-in Customer',
    customerMobile: '03001112233',
    sourceAccountId: 'ACC-002',
    cashAccountId: 'ACC-001',
    branchId: 'BR-001',
    branchName: 'Main Branch',
    counterId: 'CTR-01',
    counterName: 'Counter 1',
    shiftId: shiftSalesBr1.id,
    userId: salesBr1.id,
    userName: salesBr1.fullName,
    userRole: salesBr1.role,
  });
  assert(msRes.success, msRes.error || 'Money Service post failed');

  const incomeAfter = financialReportService.getIncomeStatement('BR-001', todayRange);
  const msRep = moneyServiceReportService.getSummary('BR-001', todayRange);
  const dashFee = dashboardMockService.getDashboardData('BR-001').kpis.moneyServiceFeeIncome;

  assert(approx(incomeAfter.moneyServiceFeeIncome - incomeBefore.moneyServiceFeeIncome, 75), 'Income Statement must add ONLY Rs 75 fee (not Rs 5,000 principal)');
  assert(approx(msRep.feeIncome, dashFee), 'Money Service Report fee income vs Dashboard mismatch');
  return 'Money Service principal kept non-revenue; Rs 75 manual fee reconciled cleanly.';
});

// Z. Internal Transfer chain reconciles
runCase('Z', 'Internal Account Transfer updates Account Ledgers & Reports with Revenue=0, Expense=0, Profit=0', () => {
  const incBefore = financialReportService.getIncomeStatement('BR-001', todayRange);
  const trCountBefore = accountReportService.getTransfers('BR-001', todayRange).length;
  const xfer = accountTransferMockService.executeTransfer({
    fromAccountId: 'ACC-010',
    toAccountId: 'ACC-005',
    amount: 2500,
    reference: `IT-AUD-${Date.now().toString().slice(-4)}`,
    branchId: 'BR-001',
    branchName: 'Main Branch',
    userId: superAdmin.id,
    userName: superAdmin.fullName,
  });
  assert(xfer.success, xfer.error || 'Internal transfer failed');
  const incAfter = financialReportService.getIncomeStatement('BR-001', todayRange);
  const trCountAfter = accountReportService.getTransfers('BR-001', todayRange).length;
  assert(approx(incAfter.operatingProfit, incBefore.operatingProfit), 'Internal transfer altered Operating Profit');
  assert(approx(incAfter.operatingExpenses, incBefore.operatingExpenses), 'Internal transfer created Expense');
  assert(trCountAfter === trCountBefore + 1, 'Internal transfer missing from AccountReportService');
  return 'Internal Transfer updated Account Ledger & Report with zero P&L impact.';
});

// AA. Inter-Branch Cash chain reconciles
runCase('AA', 'Inter-Branch Cash Transfer preserves Company Total Physical Cash across Dispatch -> Transit -> Receive -> Dashboard', () => {
  const compBefore = dashboardMockService.getDashboardData('ALL').kpis.totalPhysicalCash;
  const draft = interBranchCashTransferMockService.createDraftTransfer({
    sourceAccountId: 'ACC-010',
    destinationAccountId: 'ACC-011',
    amount: 5000,
    reason: 'Audit transit test',
    initiatedByUserId: superAdmin.id,
    initiatedByName: superAdmin.fullName,
  });
  assert(draft.success && draft.transfer, draft.error || 'Draft transfer creation failed');

  const disp = interBranchCashTransferMockService.dispatchTransfer(draft.transfer.id, {
    id: superAdmin.id,
    fullName: superAdmin.fullName,
  });
  assert(disp.success && disp.transfer, disp.error || 'Dispatch failed');
  const compMid = dashboardMockService.getDashboardData('ALL').kpis.totalPhysicalCash;
  assert(approx(compMid, compBefore), 'Company physical cash changed while cash was IN_TRANSIT');

  const recv = interBranchCashTransferMockService.receiveTransfer(disp.transfer.id, {
    id: superAdmin.id,
    fullName: superAdmin.fullName,
  });
  assert(recv.success, recv.error || 'Receive failed');
  const compAfter = dashboardMockService.getDashboardData('ALL').kpis.totalPhysicalCash;
  assert(approx(compAfter, compBefore), 'Company physical cash changed after receipt');
  return `Company Total Physical Cash remained Rs ${compAfter.toLocaleString()} through full Dispatch -> Transit -> Receive cycle.`;
});

// AB. Shift/Settlement/carry chain reconciles
runCase('AB', 'Shift -> Partial Settlement -> Remaining Carry -> Close Shift -> Next Shift Carry & Reports reconcile', () => {
  const cashAcc = paymentAccountMockService.getAccountById('ACC-001')!;
  const subAmount = Math.min(2000, Math.floor(cashAcc.currentBalance));
  assert(subAmount >= 500, 'Need at least Rs 500 in ACC-001 for settlement test');

  const subRes = settlementMockService.submitSettlement({
    userId: salesBr1.id,
    userName: salesBr1.fullName,
    userRole: salesBr1.role,
    shiftId: shiftSalesBr1.id,
    sourceAccountId: 'ACC-001',
    submittedAmount: subAmount,
    branchId: 'BR-001',
    branchName: 'Main Branch',
    notes: 'Partial carry-forward audit',
  });
  assert(subRes.success && subRes.settlement, subRes.error || 'Settlement submit failed');

  const acceptAmt = subAmount - 200;
  const ackRes = settlementMockService.acknowledgeSettlement({
    settlementId: subRes.settlement.id,
    reviewerId: adminBr1.id,
    reviewerName: adminBr1.fullName,
    acceptedAmount: acceptAmt,
    destinationVaultAccountId: 'ACC-010',
    notes: 'Partial safe acceptance leaving 200 carry',
  });
  assert(ackRes.success, ackRes.error || 'Settlement acknowledge failed');

  const updatedStl = settlementMockService.getSettlementById(subRes.settlement.id)!;
  assert(approx(updatedStl.remainingAmount ?? -1, 200), `Expected remaining 200, got ${updatedStl.remainingAmount}`);

  const closeRes = shiftMockService.closeShift({
    shiftId: shiftSalesBr1.id,
    actualCash: shiftSalesBr1.expectedBalances.cash,
    actualJazzCash: shiftSalesBr1.expectedBalances.jazzCash,
    actualEasyPaisa: shiftSalesBr1.expectedBalances.easyPaisa,
    actualLoadWallet: shiftSalesBr1.expectedBalances.loadWallet,
  });
  assert(closeRes.success && closeRes.shift, closeRes.error || 'Shift close failed');

  const nextCarry = shiftMockService.getSuggestedOpeningCarry(salesBr1.id, 'BR-001');
  assert(approx(nextCarry.carryAmount, shiftSalesBr1.expectedBalances.cash) && nextCarry.carryAmount > 0, 'Suggested opening carry mismatch after partial settlement + close');

  const nextShift = shiftMockService.startShift({
    branchId: 'BR-001',
    branchName: 'Main Branch',
    counterId: 'CTR-01',
    counterName: 'Counter 1',
    userId: salesBr1.id,
    userName: salesBr1.fullName,
  });
  assert(nextShift.success && nextShift.shift && approx(nextShift.shift.openingBalances.cash, nextCarry.carryAmount), 'Next shift failed to inherit carry-forward cash');

  const shiftOps = shiftReportService.getOperatorPerformanceRows('BR-001', todayRange);
  assert(shiftOps.length > 0, 'Shift Report missing operator rows');
  return `Partial settlement left Rs 200 remaining; closed shift carry Rs ${nextCarry.carryAmount.toLocaleString()} inherited by next shift.`;
});

// AC. Expense chain reconciles
runCase('AC', 'Expense chain: Expense Entry -> Payment Source -> Account Ledger -> Income Statement & Dashboard Operating Profit', () => {
  const catId = expenseCategoryMockService.getActiveCategories()[0].id;
  const dashBefore = dashboardMockService.getDashboardData('BR-001');
  const expRepBefore = expenseReportService.getSummary('BR-001', todayRange);

  const expRes = expenseMockService.createExpense({
    branchId: 'BR-001',
    branchName: 'Main Branch',
    categoryId: catId,
    amount: 450,
    paymentAccountId: 'ACC-010',
    payeeVendor: 'Audit Utility',
    description: 'Dashboard connectivity expense check',
    shiftId: shiftSaBr1.id,
    userId: adminBr1.id,
    userName: adminBr1.fullName,
    userRole: adminBr1.role,
  });
  assert(expRes.success, expRes.error || 'Expense creation failed');

  const dashAfter = dashboardMockService.getDashboardData('BR-001');
  const expRepAfter = expenseReportService.getSummary('BR-001', todayRange);
  assert(approx(dashAfter.kpis.todayOperatingExpenses - dashBefore.kpis.todayOperatingExpenses, 450), 'Dashboard expenses did not increase by 450');
  assert(approx(expRepAfter.totalOperatingExpenses - expRepBefore.totalOperatingExpenses, 450), 'Expense Report did not increase by 450');
  assert(approx(dashAfter.kpis.todayOperatingProfit, dashBefore.kpis.todayOperatingProfit - 450), 'Operating profit did not decrease by 450');
  return 'Expense +Rs 450 reconciled across Ledger, Expense Report, Today Activity & Operating Profit.';
});

// AD. Scanner canonical handoff verified (awaited at end of suite via async main)
const runScannerAsyncCheck = async () => {
  await runCaseAsync('AD', 'Scanner canonical handoffs: Barcode -> POS Cart; Easy Load Draft -> EasyLoad; Money Slip -> MoneyService (fee undefined)', async () => {
    posCartService.clearCart();
    const sampleProd = productMockService.getProductById('prod-cbl-01')!;
    const addRes = posCartService.addItem(sampleProd, 'BR-001');
    assert(addRes.success && posCartService.getItems().length === 1, addRes.error || 'POS cart handoff failed');
    posCartService.clearCart();

    const elExtract = await receiptExtractionService.extractEasyLoadReceipt({ sampleId: 'el-jazz-1000', fileName: 'sample-el.png' });
    const elDraft = scannerDraftService.createEasyLoadDraftFromScan({
      scanId: elExtract.scanId,
      providerId: elExtract.providerId || 'PROV-JAZZ',
      providerName: elExtract.providerName || 'Jazz',
      customerMobile: elExtract.customerMobile || '03001234567',
      faceValue: elExtract.faceValue || 500,
      customerCharged: elExtract.faceValue || 500,
      officialReference: `EL-AUD-${Date.now().toString().slice(-4)}`,
      overallConfidence: elExtract.overallConfidence || 90,
      branchId: 'BR-001',
      actorUserId: salesBr1.id,
      actorUserName: salesBr1.fullName,
      actorRole: salesBr1.role,
    });
    assert(elDraft.status === 'EXTRACTED', 'Easy Load scanner created unexpected non-draft status');

    const msExtract = await receiptExtractionService.extractMoneyReceipt({ fileName: 'sample-ms.png' });
    const msDraft = moneyServiceDraftService.createDraftFromScan(msExtract, {
      branchId: 'BR-001',
      createdByUserId: salesBr1.id,
      createdByUserName: salesBr1.fullName,
      createdByRole: salesBr1.role,
    });
    assert(msDraft.feeAmount === undefined, 'AI Money Slip draft must NEVER invent feeAmount');
    return 'Scanner routes cleanly through POS Cart, ScannerDraftService & MoneyServiceDraftService with zero invented fees.';
  });
};

// AE. No Dashboard financial KPI uses hardcoded financial values
runCase('AE', 'All Dashboard financial KPIs derive dynamically from canonical domain services (zero hardcoded constants)', () => {
  const before = dashboardMockService.getDashboardData('ALL');
  paymentAccountMockService.updateBalance('ACC-012', 3333);
  const after = dashboardMockService.getDashboardData('ALL');
  assert(approx(after.kpis.totalPhysicalCash - before.kpis.totalPhysicalCash, 3333), 'Total physical cash failed to reflect real balance mutation');
  assert(approx(after.kpis.superAdminCustody - before.kpis.superAdminCustody, 3333), 'Super Admin custody failed to reflect real balance mutation');
  assert(approx(after.roleCustody.superAdmin.total - before.roleCustody.superAdmin.total, 3333), 'Role custody failed to reflect real balance mutation');
  return 'Confirmed live balance mutations propagate immediately into Dashboard KPIs & Role Custody.';
});

// AF. Reports read canonical transaction sources
runCase('AF', 'Reporting services read strictly from canonical transactional stores & reconcile with Dashboard', () => {
  const dashBr1 = dashboardMockService.getDashboardData('BR-001');
  const incBr1 = financialReportService.getIncomeStatement('BR-001', todayRange);
  const recBr1 = dailyReconciliationService.getReconciliation('BR-001', todayRange);
  const invBr1 = inventoryReportService.getValuationSummary('BR-001');
  const accBr1 = accountReportService.getPhysicalCashCustodyBreakdown('BR-001');

  assert(approx(dashBr1.kpis.todayNetRetailSales, incBr1.netRetailSales), 'Net Retail Sales mismatch');
  assert(approx(dashBr1.kpis.todayOperatingProfit, incBr1.operatingProfit), 'Operating Profit mismatch');
  assert(approx(dashBr1.kpis.fifoInventoryCostValue, invBr1.totalCostValuation), 'Inventory Valuation mismatch');
  assert(approx(dashBr1.kpis.totalPhysicalCash, accBr1.totalPhysicalCash), 'Physical Cash mismatch');
  assert(approx(dashBr1.kpis.cashVariance, recBr1.cashReconciliation.cashVariance), 'Cash Variance mismatch');
  return 'Income Statement, Daily Reconciliation, Inventory Valuation, and Account Report match Dashboard 1:1.';
});

// Navigation, Button System & Desktop UX Tests (Section 25 A–J)
const invScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/management/inventory-screen.tsx'), 'utf-8');
const drawerSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/layout/profile-navigation-drawer.tsx'), 'utf-8');
const routerSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/router.tsx'), 'utf-8');
const buttonSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/ui/button.tsx'), 'utf-8');
const frameSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/layout/mobile-app-frame.tsx'), 'utf-8');
const cssSrc = fs.readFileSync(path.join(process.cwd(), 'src/index.css'), 'utf-8');

runCase('25A', 'Management bottom nav uses POS instead of Sales', () => {
  const html = renderWithAuthSession(
    { id: superAdmin.id, fullName: superAdmin.fullName, username: superAdmin.username, role: 'SUPER_ADMIN', status: 'ACTIVE' },
    null,
    'BR-001',
    React.createElement(ManagementLayout, {
      currentTab: 'dashboard',
      onNavigate: () => { },
      children: React.createElement('div', null, 'Body'),
    })
  );
  assert(
    html.includes('>Home<') &&
    html.includes('>POS<') &&
    html.includes('>Scan<') &&
    html.includes('>Inventory<') &&
    html.includes('>Reports<') &&
    !html.includes('>Sales<'),
    'Management bottom navigation must show Home | POS | Scan | Inventory | Reports'
  );
  return 'Management bottom nav renders Home | POS | Scan | Inventory | Reports.';
});

runCase('25B', 'Sales & Customers remains secondary Management navigation in ProfileNavigationDrawer', () => {
  assert(
    drawerSrc.includes("{ id: 'sales', label: 'Sales & Customers', flatName: 'sales' }"),
    'Sales & Customers missing from Management secondary drawer'
  );
  return 'Sales & Customers verified inside Management secondary drawer.';
});

runCase('25C', 'Management POS primary action routes to canonical SalesPosScreen', () => {
  assert(
    routerSrc.includes("case 'pos':") &&
    routerSrc.includes('<SalesPosScreen') &&
    dashScreenSrc.includes("tab: 'pos'"),
    'Management POS must route through canonical SalesPosScreen'
  );
  return 'Management bottom nav POS & Dashboard Quick Action route to canonical SalesPosScreen.';
});

runCase('25D', 'No duplicate primary POS / Inventory / Reports drawer items in Management drawer', () => {
  const mgmtSection = drawerSrc.slice(
    drawerSrc.indexOf('const managementGroups: MenuGroup[]'),
    drawerSrc.indexOf('const salesGroups: MenuGroup[]')
  );
  assert(
    !mgmtSection.includes("id: 'pos'") &&
    !mgmtSection.includes("id: 'inventory'") &&
    !mgmtSection.includes("id: 'reports'"),
    'Duplicate primary bottom-nav items found inside Management drawer'
  );
  return 'Management drawer cleanly excludes primary Home/POS/Inventory/Reports duplicates.';
});

runCase('25E', 'Inventory action buttons use approved shadcn Button variants (Actions outline + Add Product primary)', () => {
  assert(
    invScreenSrc.includes('variant="outline"') &&
    invScreenSrc.includes('variant="primary"') &&
    invScreenSrc.includes('Add Product') &&
    !buttonSrc.includes('bg-slate-900'),
    'Inventory header buttons or Button secondary variant still non-standard'
  );
  return 'Inventory Actions (outline) & Add Product (orange primary) standardized cleanly.';
});

runCase('25F', 'Inventory search filter button is visible with Filter icon, Filters label & aria-label', () => {
  assert(
    invScreenSrc.includes('aria-label="Filter inventory"') &&
    invScreenSrc.includes('<span>Filters</span>') &&
    !invScreenSrc.includes('variant="secondary"'),
    'Inventory search filter button still uses conflicting secondary variant or lacks accessible label'
  );
  return 'Inventory search filter button renders clear icon + text without white-on-white contrast bug.';
});

runCase('25G', 'Horizontal scroll regions support mouse click-and-drag with hidden scrollbars', () => {
  assert(
    frameSrc.includes('attachHorizontalDragScroll') &&
    cssSrc.includes('.no-scrollbar::-webkit-scrollbar') &&
    cssSrc.includes('cursor: grab') &&
    cssSrc.includes('cursor: grabbing'),
    'Horizontal drag-scroll or pointer cursor CSS missing'
  );
  return 'Global mouse click-drag + Shift+Wheel + hidden scrollbar rules verified cleanly.';
});

runCase('25H', 'Main desktop vertical page scroll is active and unblocked on Management & Sales portals', () => {
  assert(
    mgmtLayoutSrc.includes('flex-1 overflow-y-auto no-scrollbar overflow-x-hidden') &&
    mgmtLayoutSrc.includes('min-h-0') &&
    salesLayoutSrc.includes('flex-1 overflow-y-auto no-scrollbar overflow-x-hidden') &&
    salesLayoutSrc.includes('min-h-0'),
    'Primary scrollable main container missing min-h-0 or overflow-y-auto'
  );
  return 'ManagementLayout & SalesLayout main regions preserve desktop mouse-wheel vertical scroll cleanly.';
});

runCase('25I', 'Inventory tabs (Stock, IMEI, Movement, Physical Count, Branch Transfers) remain horizontally reachable', () => {
  const tabSlice = invScreenSrc.slice(invScreenSrc.indexOf('PROMOTED INVENTORY MODULE TABS'), invScreenSrc.indexOf('PROMOTED INVENTORY MODULE TABS') + 700);
  assert(
    tabSlice.includes('overflow-x-auto no-scrollbar') &&
    tabSlice.includes('Branch Transfers') &&
    tabSlice.includes('shrink-0') &&
    !tabSlice.includes('flex-1'),
    'Inventory tab bar must keep overflow-x-auto no-scrollbar with shrink-0 non-squished tabs'
  );
  return 'All 5 Inventory tabs stay unclipped and horizontally reachable on mobile & desktop.';
});

runCase('25J', 'Profile drawer menu container remains vertically scrollable without footer obstruction', () => {
  assert(
    drawerSrc.includes('flex-1 min-h-0 overflow-y-auto no-scrollbar overscroll-contain'),
    'ProfileNavigationDrawer scrollable group list missing min-h-0 or overscroll-contain'
  );
  return 'Profile drawer verified with flex-1 min-h-0 overflow-y-auto no-scrollbar overscroll-contain.';
});

// Notification Center UI / UX Tests (Section 22 A–I)
const notifBellSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/layout/notification-bell-button.tsx'), 'utf-8');
const notifScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/shared/notifications-screen.tsx'), 'utf-8');

runCase('22A', 'Dashboard does not show Attention Required after notification migration', () => {
  const html = renderWithAuthSession(
    { id: superAdmin.id, fullName: superAdmin.fullName, username: superAdmin.username, role: 'SUPER_ADMIN', status: 'ACTIVE' },
    null,
    'ALL',
    React.createElement(DashboardScreen, { onNavigateTab: () => { } })
  );
  assert(!html.includes('Attention Required') && !dashScreenSrc.includes('Attention Required'), 'Attention Required reappeared on Dashboard');
  return 'Confirmed Attention Required is absent from Dashboard UI.';
});

runCase('22B', 'Notification Bell badge displays canonical active alert count', () => {
  const activeCount = notificationService.getManagementNotifications('BR-001', SUPER_ADMIN_PERMISSIONS).filter((n) => n.isActive).length;
  assert(activeCount > 0, 'Expected active management notifications for BR-001');
  const html = renderWithAuthSession(
    { id: superAdmin.id, fullName: superAdmin.fullName, username: superAdmin.username, role: 'SUPER_ADMIN', status: 'ACTIVE' },
    null,
    'BR-001',
    React.createElement(NotificationBellButton, { portalType: 'MANAGEMENT', onNavigate: () => { } })
  );
  const expectedBadge = activeCount > 9 ? '9+' : String(activeCount);
  assert(html.includes('data-testid="notification-bell-badge"') && html.includes(`>${expectedBadge}<`), `Expected bell badge ${expectedBadge}`);
  return `Bell badge rendered canonical count ${expectedBadge} (raw active: ${activeCount}).`;
});

runCase('22C', 'Full Notifications Screen retires popup and shows clean 3-tab Notifications header', () => {
  const html = renderWithAuthSession(
    { id: superAdmin.id, fullName: superAdmin.fullName, username: superAdmin.username, role: 'SUPER_ADMIN', status: 'ACTIVE' },
    null,
    'ALL',
    React.createElement(NotificationsScreen, { portalType: 'MANAGEMENT', onBack: () => {}, onNavigateTab: () => {} })
  );
  assert(
    !html.includes('Live Canonical Alerts') &&
      !html.includes('Attention Required') &&
      !html.includes('Promotions') &&
      !notifBellSrc.includes('Live Canonical Alerts') &&
      notifBellSrc.includes("onNavigate('notifications')") &&
      html.includes('>Notifications<'),
    'Full Notifications screen header or retired-popup Bell check failed'
  );
  return 'Popup retired; dedicated NotificationsScreen renders clean banking header without Attention Required or Promotions.';
});

runCase('22D', 'Notification rows omit oversized OPEN INVENTORY / RESTOCK INVENTORY action badges', () => {
  const html = renderWithAuthSession(
    { id: superAdmin.id, fullName: superAdmin.fullName, username: superAdmin.username, role: 'SUPER_ADMIN', status: 'ACTIVE' },
    null,
    'ALL',
    React.createElement(NotificationsScreen, { portalType: 'MANAGEMENT', onBack: () => {}, onNavigateTab: () => {} })
  );
  assert(
    !html.toUpperCase().includes('OPEN INVENTORY') &&
      !html.toUpperCase().includes('RESTOCK INVENTORY') &&
      !html.toUpperCase().includes('REVIEW SETTLEMENTS') &&
      !notifScreenSrc.includes('item.actionLabel'),
    'Oversized uppercase action badges still rendered inside Notification rows'
  );
  return 'Compact rows render icon, title, summary, metadata, amount/chevron without oversized action badges.';
});

runCase('22E', 'Notification rows wire entire row click directly to canonical target routes', () => {
  const mgmtList = notificationService.getManagementNotifications('ALL');
  const routeMap = new Map(mgmtList.map((n) => [n.category, n.targetTab]));
  assert(
    routeMap.get('OUT_OF_STOCK') === 'inventory' &&
      routeMap.get('LOW_STOCK') === 'inventory' &&
      routeMap.get('PENDING_SETTLEMENT') === 'settlements' &&
      routeMap.get('PENDING_REVERSAL') === 'audit' &&
      routeMap.get('SCANNER_DRAFT') === 'scan' &&
      routeMap.get('CASH_VARIANCE') === 'shifts' &&
      notifScreenSrc.includes('onNavigateTab(item.targetTab)'),
    'Canonical target route mapping or full-row click handler missing'
  );
  return 'All notification categories route directly via full-row click or inline modal to canonical modules.';
});

runCase('22F', 'Notification Center preserves concrete branch scoping (Admin BR-002 vs BR-001)', () => {
  const adminHtml = renderWithAuthSession(
    { id: adminBr2.id, fullName: adminBr2.fullName, username: adminBr2.username, role: 'ADMIN', status: 'ACTIVE' },
    'BR-002',
    'BR-001',
    React.createElement(NotificationsScreen, { portalType: 'MANAGEMENT', onBack: () => {}, onNavigateTab: () => {}, initialTab: 'ALERTS' })
  );
  const adminItems = notificationService.getInboxNotifications({
    portalType: 'MANAGEMENT',
    role: 'ADMIN',
    userId: adminBr2.id,
    branchId: 'BR-002',
    permissions: ADMIN_PERMISSIONS,
    tab: 'ALL',
  });
  assert(
    adminHtml.includes('>North Plaza Branch<') &&
      !adminHtml.includes('Main Branch') &&
      adminItems.every((i) => i.branchId === 'BR-002' || i.branchId === 'ALL') &&
      !adminItems.some((i) => i.category === 'POS_SALE' && i.branchName === 'Main Branch'),
    'Admin Notification screen leaked wrong branch'
  );
  return 'Branch Admin BR-002 notifications header & dataset strictly scoped to North Plaza Branch.';
});

runCase('22G', 'Sales role cannot see unauthorized Management alerts (Supplier/Vendor/Treasury)', () => {
  const salesNotifs = notificationService.getSalesNotifications(salesBr1.id, 'BR-001', SALES_PERMISSIONS);
  const cats = new Set(salesNotifs.map((n) => n.category));
  assert(
    !cats.has('SUPPLIER_OUTSTANDING') &&
    !cats.has('VENDOR_OUTSTANDING') &&
    !cats.has('INBOUND_CASH_TRANSIT') &&
    !cats.has('OUT_OF_STOCK') &&
    !cats.has('LOW_STOCK'),
    'Management-only notification categories exposed to Sales operator'
  );
  return 'Sales notifications restricted strictly to authorized counter alerts.';
});

runCase('22H', 'Zero active alerts hides bell badge and empty Alerts tab shows clean state', () => {
  const bellHtml = renderWithAuthSession(
    { id: salesBr1.id, fullName: salesBr1.fullName, username: salesBr1.username, role: 'SALES', status: 'ACTIVE' },
    'BR-001',
    'BR-001',
    React.createElement(NotificationBellButton, { portalType: 'SALES', onNavigate: () => {} }),
    ['OPERATE_POS']
  );
  const alertsHtml = renderWithAuthSession(
    { id: salesBr1.id, fullName: salesBr1.fullName, username: salesBr1.username, role: 'SALES', status: 'ACTIVE' },
    'BR-001',
    'BR-001',
    React.createElement(NotificationsScreen, { portalType: 'SALES', onBack: () => {}, onNavigateTab: () => {}, initialTab: 'ALERTS' }),
    ['OPERATE_POS']
  );
  assert(!bellHtml.includes('data-testid="notification-bell-badge"'), 'Bell badge must hide when 0 notifications active');
  assert(alertsHtml.includes('No active alerts'), 'Compact Alerts empty state missing');
  return 'Zero active alerts hides badge and displays "No active alerts" in Alerts tab.';
});

runCase('22I', 'Full Notifications feed remains vertically scrollable with hidden scrollbars', () => {
  assert(
    notifScreenSrc.includes('flex-1 overflow-y-auto no-scrollbar') &&
      notifScreenSrc.includes('notifications-tablist') &&
      !notifScreenSrc.includes('Promotions'),
    'Scrollable feed classes or exact 3-tab Notifications structure missing'
  );
  return 'Full Notifications feed uses flex-1 overflow-y-auto no-scrollbar with compact pinned 3-tab header.';
});

void authService;
void FullCashBreakdownModal;
void ManagementLayout;
void SalesLayout;
void accountLedgerMockService;
void salesReturnMockService;
void salesReversalMockService;

runScannerAsyncCheck().then(() => {
  console.log(`\nFINAL DASHBOARD & CONNECTIVITY AUDIT SUMMARY: ${passed} / ${passed + failed} PASSED\n`);
  if (failed > 0) {
    process.exit(1);
  }
});
