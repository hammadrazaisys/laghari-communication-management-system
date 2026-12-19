/**
 * Deterministic Verification Suite for Accounting & Reporting V2 — Batch 4 (Final Frontend)
 * Covers Tests A through AD:
 * RBAC, Cross-Branch Isolation, Protected Fee Rules & Super Admin Controls,
 * Consolidated 12 Management Modules & Sales Portal Routes, Zero Dead Actions,
 * Zero Native Dialogs (alert/confirm/prompt), Zero Placeholder Routes, Clean APP_VERSION,
 * Dynamic 80mm Thermal Invoice & Payment Receipts (Paid / Partial / Unpaid / Reprint / Settings Live Update),
 * Read-Only Reporting & Filtered Exports, and Mobile UI Component SSR Smoke Checks.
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
  MANAGEMENT_MODULES,
  SALES_BOTTOM_ROUTES,
  SALES_SECONDARY_ROUTES,
  getDefaultRouteForUser,
  resolveRouteAccess,
} from '../constants/routes';
import { ROLE_PERMISSIONS } from '../constants/permissions';
import { APP_VERSION, POWERED_BY_TEXT } from '../constants/config';
import { inMemoryUserTestService as userMockService } from './helpers/inMemoryUserTestService';
import { feeRuleMockService } from '../services/fee/feeRuleMockService';
import { dashboardMockService } from '../services/dashboard/dashboardMockService';
import { businessSettingsService } from '../services/settings/businessSettingsService';
import { salesMockService } from '../services/sales/salesMockService';
import { accountLedgerMockService } from '../services/account/accountLedgerMockService';
import { customerLedgerMockService } from '../services/customer/customerLedgerMockService';
import { salesReportService } from '../services/reports/salesReportService';
import { reportExportService } from '../services/reports/reportExportService';
import { ThermalInvoiceReceipt } from '../components/sales/thermal-invoice-receipt';
import { ThermalPaymentReceipt } from '../components/sales/thermal-payment-receipt';
import { CurrencyText } from '../components/ui/currency-text';
import { ReportKpiCard } from '../components/reports/report-kpi-card';
import { StatusBadge } from '../components/ui/status-badge';
import { SalesInvoice, SalesPayment } from '../types/sales';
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

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(full));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

const superAdminUser = {
  id: 'USR-SA-001',
  role: 'SUPER_ADMIN' as const,
  defaultPortal: 'MANAGEMENT' as const,
  permissions: ROLE_PERMISSIONS.SUPER_ADMIN,
  assignedBranch: null,
};

const adminUser = {
  id: 'USR-AD-001',
  role: 'ADMIN' as const,
  defaultPortal: 'MANAGEMENT' as const,
  permissions: ROLE_PERMISSIONS.ADMIN,
  assignedBranch: 'BR-001',
};

const salesUserWithExpenses = {
  id: 'USR-SL-001',
  role: 'SALES' as const,
  defaultPortal: 'SALES' as const,
  permissions: ROLE_PERMISSIONS.SALES.filter((p) => p !== 'MANAGE_ACCOUNTS'),
  assignedBranch: 'BR-001',
};

const salesUserNoExpenses = {
  id: 'USR-SL-002',
  role: 'SALES' as const,
  defaultPortal: 'SALES' as const,
  permissions: ROLE_PERMISSIONS.SALES.filter(
    (p) => p !== 'CREATE_EXPENSE' && p !== 'VIEW_EXPENSES'
  ),
  assignedBranch: 'BR-001',
};

function runSuite() {
  console.log('\n============================================================');
  console.log('V2 BATCH 4 VERIFICATION SUITE — FINAL FRONTEND (TESTS A–AD)');
  console.log('============================================================\n');

  // -------------------------------------------------------------------------
  // A. SUPER ADMIN ALL MANAGEMENT ROUTES
  // -------------------------------------------------------------------------
  console.log('[A] Super Admin Management Routes Access');
  for (const mod of MANAGEMENT_MODULES) {
    const res = resolveRouteAccess(superAdminUser, `#/management/${mod}`);
    assert(res.allowed && res.resolvedModule === mod, `Super Admin accesses #/management/${mod}`);
  }
  for (const saOnly of ['branches', 'fee-rules', 'admin-management', 'global-overview']) {
    const res = resolveRouteAccess(superAdminUser, `#/management/${saOnly}`);
    assert(res.allowed, `Super Admin accesses protected route #/management/${saOnly}`);
  }

  // -------------------------------------------------------------------------
  // B. ADMIN CANNOT PERFORM CROSS-BRANCH ACTIONS
  // -------------------------------------------------------------------------
  console.log('\n[B] Admin Cross-Branch Isolation');
  const br1Visible = userMockService.getUsers('ADMIN', 'BR-001');
  assert(
    !br1Visible.some((u) => u.assignedBranchId === 'BR-002'),
    'BR-001 Admin user listing excludes BR-002 staff'
  );
  const crossCreate = userMockService.addUser(
    {
      fullName: 'Cross Branch Rogue',
      username: 'cross.branch.rogue',
      phone: '+92 300 0000111',
      role: 'SALES',
      branchId: 'BR-002',
      assignedBranchId: 'BR-002',
    },
    undefined,
    { id: adminUser.id, role: adminUser.role, assignedBranchId: adminUser.assignedBranch }
  );
  assert(!crossCreate.success, 'Admin cannot create user assigned to another branch (BR-002)');

  const crossEdit = userMockService.updateUser(
    'USR-SL-003',
    { fullName: 'Tampered North User' },
    undefined,
    { id: adminUser.id, role: adminUser.role, assignedBranchId: adminUser.assignedBranch }
  );
  assert(!crossEdit.success, 'Admin cannot edit BR-002 user (USR-SL-003)');

  const crossToggle = userMockService.toggleUserStatus('USR-SL-003', {
    id: adminUser.id,
    role: adminUser.role,
    assignedBranchId: adminUser.assignedBranch,
  });
  assert(!crossToggle.success, 'Admin cannot toggle BR-002 user status');

  // -------------------------------------------------------------------------
  // C. ADMIN CANNOT MANAGE PROTECTED SUPER ADMIN USERS / ROUTES
  // -------------------------------------------------------------------------
  console.log('\n[C] Admin Protected Super Admin User & Route Guard');
  for (const saRoute of ['admin-management', 'branches', 'fee-rules', 'global-overview']) {
    const decision = resolveRouteAccess(adminUser, `#/management/${saRoute}`);
    assert(!decision.allowed, `Admin blocked from Super Admin route #/management/${saRoute}`);
  }
  const createAdminAttempt = userMockService.addUser(
    {
      fullName: 'Rogue Admin',
      username: 'rogue.admin',
      phone: '+92 300 0000222',
      role: 'ADMIN',
      branchId: 'BR-001',
      assignedBranchId: 'BR-001',
    },
    undefined,
    { id: adminUser.id, role: adminUser.role, assignedBranchId: adminUser.assignedBranch }
  );
  assert(!createAdminAttempt.success, 'Admin cannot create another ADMIN user');

  const editSuperAdmin = userMockService.updateUser(
    'USR-SA-001',
    { fullName: 'Hacked SA' },
    undefined,
    { id: adminUser.id, role: adminUser.role, assignedBranchId: adminUser.assignedBranch }
  );
  assert(!editSuperAdmin.success, 'Admin cannot modify Super Admin account');

  const toggleSuperAdmin = userMockService.toggleUserStatus('USR-SA-001', {
    id: adminUser.id,
    role: adminUser.role,
    assignedBranchId: adminUser.assignedBranch,
  });
  assert(!toggleSuperAdmin.success, 'Admin cannot deactivate Super Admin account');

  const resetSuperAdmin = userMockService.resetPassword('USR-SA-001', 'Hacked@999', {
    id: adminUser.id,
    role: adminUser.role,
    assignedBranchId: adminUser.assignedBranch,
  });
  assert(!resetSuperAdmin.success, 'Admin cannot reset Super Admin password');

  // -------------------------------------------------------------------------
  // D. SALES CANNOT ACCESS MANAGEMENT ROUTES
  // -------------------------------------------------------------------------
  console.log('\n[D] Sales Blocked from Management Portal');
  assert(
    getDefaultRouteForUser(salesUserWithExpenses) === ROUTES.SALES_HOME,
    'Sales default route is #/sales/home'
  );
  for (const mod of [...MANAGEMENT_MODULES, 'branches', 'fee-rules', 'audit', 'admin-management']) {
    const decision = resolveRouteAccess(salesUserWithExpenses, `#/management/${mod}`);
    assert(
      !decision.allowed && decision.redirectHash === ROUTES.SALES_HOME,
      `Sales denied #/management/${mod} and redirected to #/sales/home`
    );
  }

  // -------------------------------------------------------------------------
  // E. SALES EXPENSE PERMISSION
  // -------------------------------------------------------------------------
  console.log('\n[E] Sales Expense Permission Gating');
  const expAllowed = resolveRouteAccess(salesUserWithExpenses, '#/sales/expenses');
  assert(
    expAllowed.allowed && expAllowed.resolvedModule === 'expenses',
    'Sales with CREATE_EXPENSE | VIEW_EXPENSES can open #/sales/expenses without MANAGE_ACCOUNTS'
  );
  const expDenied = resolveRouteAccess(salesUserNoExpenses, '#/sales/expenses');
  assert(
    !expDenied.allowed && expDenied.redirectHash === ROUTES.SALES_HOME,
    'Sales lacking CREATE_EXPENSE & VIEW_EXPENSES is denied #/sales/expenses'
  );

  // -------------------------------------------------------------------------
  // F. FEE RULES PROTECTED
  // -------------------------------------------------------------------------
  console.log('\n[F] Fee Rules Protection');
  const feeAdminAdd = feeRuleMockService.addFeeRule(
    {
      name: 'Unauthorized Fee Rule',
      provider: 'JazzCash',
      transactionType: 'SEND_MONEY',
      chargeMethod: 'FIXED',
      handlingMode: 'ADD_ON_TOP',
      fixedFee: 25,
      status: 'ACTIVE',
    },
    adminUser
  );
  assert(!feeAdminAdd.success, 'Admin blocked from adding fee rule via service');
  const feeAdminUpdate = feeRuleMockService.updateFeeRule(
    'RULE-001',
    { fixedFee: 999 },
    adminUser
  );
  assert(!feeAdminUpdate.success, 'Admin blocked from modifying protected fee rule');
  const feeAdminToggle = feeRuleMockService.toggleRuleStatus('RULE-001', adminUser);
  assert(!feeAdminToggle.success, 'Admin blocked from toggling fee rule status');

  // -------------------------------------------------------------------------
  // G & H. MANAGEMENT 12-MODULE & SALES PORTAL NAVIGATION
  // -------------------------------------------------------------------------
  console.log('\n[G & H] Consolidated 12 Management Modules & Focused Sales Portal');
  assert(MANAGEMENT_MODULES.length === 12, 'Exactly 12 top-level Management modules defined');
  for (const sRoute of [...SALES_BOTTOM_ROUTES, ...SALES_SECONDARY_ROUTES]) {
    const res = resolveRouteAccess(salesUserWithExpenses, `#/sales/${sRoute}`);
    const expectedModule = sRoute === 'more' ? 'home' : sRoute;
    assert(
      res.allowed && res.resolvedModule === expectedModule,
      `Sales portal route #/sales/${sRoute} resolves cleanly`
    );
  }

  // -------------------------------------------------------------------------
  // I. NO DEAD BUTTONS / QUICK ACTIONS ON DASHBOARD
  // -------------------------------------------------------------------------
  console.log('\n[I] Dashboard Links & Quick Actions Destination Check');
  const snap = dashboardMockService.getDashboardData('ALL');
  const dashboardTargets = [
    ...snap.summaryCards.map((c) => ({ label: `Card:${c.id}`, tab: c.tab })),
    ...snap.attentionItems.map((a) => ({ label: `Attention:${a.id}`, tab: a.tab })),
    ...snap.todayActivity.map((q) => ({ label: `Activity:${q.id}`, tab: q.tab })),
    { label: 'QuickAction:new-sale', tab: 'sales' },
    { label: 'QuickAction:send-money', tab: 'money-services' },
    { label: 'QuickAction:easy-load', tab: 'easy-load' },
    { label: 'QuickAction:new-expense', tab: 'expenses' },
    { label: 'QuickAction:add-stock', tab: 'inventory' },
    { label: 'QuickAction:open-reports', tab: 'reports' },
  ];
  for (const target of dashboardTargets) {
    const decision = resolveRouteAccess(superAdminUser, `#/management/${target.tab}`);
    assert(
      decision.allowed &&
        (MANAGEMENT_MODULES as readonly string[]).includes(decision.resolvedModule),
      `Dashboard ${target.label} tab="${target.tab}" resolves cleanly -> module "${decision.resolvedModule}"`
    );
  }

  // -------------------------------------------------------------------------
  // J. NO AUDIT PLACEHOLDER ROUTE
  // -------------------------------------------------------------------------
  console.log('\n[J] Audit & Reversals Direct Module Resolution');
  const auditForSA = resolveRouteAccess(superAdminUser, '#/management/audit');
  const auditForAdmin = resolveRouteAccess(adminUser, '#/management/audit');
  assert(
    auditForSA.allowed &&
      auditForSA.resolvedModule === 'reports' &&
      auditForSA.initialSubTab === 'AUDIT',
    '#/management/audit resolves directly to Reporting Center AUDIT view for Super Admin'
  );
  assert(
    auditForAdmin.allowed &&
      auditForAdmin.resolvedModule === 'reports' &&
      auditForAdmin.initialSubTab === 'AUDIT',
    '#/management/audit resolves directly to Reporting Center AUDIT view for Admin'
  );

  // -------------------------------------------------------------------------
  // K. VERSION DISPLAY CLEANLINESS
  // -------------------------------------------------------------------------
  console.log('\n[K] Version String Formatting');
  assert(APP_VERSION === '1.0.0', `APP_VERSION is clean semver "${APP_VERSION}"`);
  assert(
    `Version ${APP_VERSION}` === 'Version 1.0.0' && !`Version ${APP_VERSION}`.includes('Version Version'),
    'Drawer version footer renders "Version 1.0.0" without duplicate prefix'
  );

  // -------------------------------------------------------------------------
  // L & M. STATIC CODE HYGIENE (ZERO NATIVE DIALOGS / ZERO PLACEHOLDER TEXT)
  // -------------------------------------------------------------------------
  console.log('\n[L & M] Static Scan for Native Dialogs & Placeholder Text');
  const srcRoot = path.resolve(process.cwd(), 'src');
  const uiDirs = [path.join(srcRoot, 'app'), path.join(srcRoot, 'components')];
  const uiFiles = uiDirs.flatMap((d) => collectSourceFiles(d));
  assert(uiFiles.length > 40, `Scanned ${uiFiles.length} UI files across src/app & src/components`);

  const nativeDialogHits: string[] = [];
  const placeholderHits: string[] = [];

  for (const file of uiFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(srcRoot, file);
    if (/(^|[^.\w])(alert|confirm|prompt)\s*\(/m.test(content)) {
      nativeDialogHits.push(rel);
    }
    if (/coming in next batch|coming soon|PlaceholderScreen/i.test(content)) {
      placeholderHits.push(rel);
    }
  }

  assert(
    nativeDialogHits.length === 0,
    `Zero native alert()/confirm()/prompt() calls in UI (${nativeDialogHits.join(', ') || 'none'})`
  );
  assert(
    placeholderHits.length === 0,
    `Zero "coming in next batch"/"coming soon"/PlaceholderScreen references in UI (${placeholderHits.join(', ') || 'none'})`
  );
  assert(
    !fs.existsSync(path.join(srcRoot, 'app/management/placeholder-screen.tsx')) &&
      !fs.existsSync(path.join(srcRoot, 'app/sales/sales-placeholder-screen.tsx')),
    'Legacy placeholder-screen files cleanly removed'
  );

  // -------------------------------------------------------------------------
  // N–T. CONSOLIDATED MODULE ROUTE ALIASES & SUB-TAB MAPPING
  // -------------------------------------------------------------------------
  console.log('\n[N–T] Consolidated Module Aliases & Sub-Tab Mapping');
  const aliasCases: Array<{ hash: string; mod: string; sub?: string }> = [
    { hash: '#/management/admin-management', mod: 'users' },
    { hash: '#/management/payment-accounts', mod: 'accounts', sub: 'accounts' },
    { hash: '#/management/transfer', mod: 'accounts', sub: 'transfers' },
    { hash: '#/management/account-transfer', mod: 'accounts', sub: 'transfers' },
    { hash: '#/management/cash-control', mod: 'accounts', sub: 'custody' },
    { hash: '#/management/counters', mod: 'shifts', sub: 'counters' },
    { hash: '#/management/settlements', mod: 'shifts', sub: 'settlements' },
    { hash: '#/management/customers', mod: 'sales', sub: 'customers' },
    { hash: '#/management/branches', mod: 'settings', sub: 'branches' },
    { hash: '#/management/fee-rules', mod: 'settings', sub: 'fee-rules' },
    { hash: '#/management/global-overview', mod: 'reports', sub: 'BRANCH_COMPARISON' },
  ];
  for (const c of aliasCases) {
    const r = resolveRouteAccess(superAdminUser, c.hash);
    assert(
      r.allowed && r.resolvedModule === c.mod && r.initialSubTab === c.sub,
      `${c.hash} -> module="${r.resolvedModule}", initialSubTab="${r.initialSubTab ?? 'default'}"`
    );
  }

  // -------------------------------------------------------------------------
  // U–Z. 80MM THERMAL RECEIPTS (PAID / PARTIAL+IMEI / PAYMENT / REPRINT / LIVE SETTINGS)
  // -------------------------------------------------------------------------
  console.log('\n[U–Z] 80mm Thermal Invoice & Payment Receipt Verification');
  const originalSettings = businessSettingsService.getSettings();

  const paidInvoice: SalesInvoice = {
    id: 'INV-TEST-PAID',
    invoiceNo: 'INV-MAIN-900001',
    branchId: 'BR-001',
    branchName: 'Main Branch',
    counterId: 'CNT-01',
    shiftId: 'SHF-001',
    customerName: 'Walk-in Customer',
    status: 'PAID',
    returnStatus: 'NOT_RETURNED',
    subtotal: 2500,
    discountTotal: 100,
    taxTotal: 0,
    grandTotal: 2400,
    salesRevenue: 2400,
    taxLiability: 0,
    totalCOGS: 1500,
    grossRetailProfit: 900,
    amountPaid: 2400,
    outstanding: 0,
    lines: [
      {
        id: 'LINE-PAID-1',
        invoiceId: 'INV-TEST-PAID',
        productId: 'PRD-ACC-01',
        productName: 'Anker 20W PD Charger',
        sku: 'ANK-20W',
        quantity: 1,
        unitSalePrice: 2500,
        lineGross: 2500,
        discount: { discountType: 'FIXED', discountValue: 100, discountAmount: 100 },
        lineDiscountAmount: 100,
        lineNetBeforeTax: 2400,
        tax: { taxName: 'No Tax', taxRate: 0, taxMode: 'NO_TAX', taxAmount: 0 },
        lineTax: 0,
        lineTotal: 2400,
        unitCostSnapshot: 1500,
        lineCOGS: 1500,
        returnedQuantity: 0,
      },
    ],
    payments: [
      {
        id: 'PAY-1',
        paymentId: 'PAY-1',
        invoiceId: 'INV-TEST-PAID',
        invoiceNo: 'INV-MAIN-900001',
        branchId: 'BR-001',
        paymentAccountId: 'ACC-CASH-01',
        paymentAccountName: 'Main Counter Drawer',
        paymentMethod: 'CASH',
        appliedAmount: 2400,
        amount: 2400,
        tenderedAmount: 3000,
        changeAmount: 600,
        actorUserId: 'USR-SL-001',
        actorUserName: 'Counter Sales User',
        sourceType: 'POS_SALE_PAYMENT',
        remainingOutstandingAfter: 0,
        timestamp: '2026-12-01T14:30:00',
        collectedAt: '2026-12-01T14:30:00',
      },
    ],
    createdBy: 'USR-SL-001',
    createdByName: 'Counter Sales User',
    createdAt: '2026-12-01T14:30:00',
  };

  const paidHtml = renderToStaticMarkup(
    React.createElement(ThermalInvoiceReceipt, { invoice: paidInvoice })
  );
  assert(
    paidHtml.includes('INV-MAIN-900001') &&
      paidHtml.includes('CNT-01') &&
      paidHtml.includes('Counter Sales User') &&
      paidHtml.includes('Anker 20W PD Charger') &&
      paidHtml.includes('3,000') &&
      paidHtml.includes('600') &&
      paidHtml.includes('PAID') &&
      paidHtml.includes(POWERED_BY_TEXT),
    'Paid thermal invoice includes invoice #, counter, seller, items, tendered/change, PAID badge, and Powered by iSysware Software Solutions'
  );

  const partialInvoice: SalesInvoice = {
    ...paidInvoice,
    id: 'INV-TEST-PARTIAL',
    invoiceNo: 'INV-MAIN-900002',
    customerId: 'CUST-001',
    customerName: 'Bilal Electronics',
    customerMobile: '+92 300 4445556',
    status: 'PARTIALLY_PAID',
    subtotal: 85000,
    discountTotal: 0,
    taxTotal: 0,
    grandTotal: 85000,
    salesRevenue: 85000,
    amountPaid: 50000,
    outstanding: 35000,
    lines: [
      {
        ...paidInvoice.lines[0],
        id: 'LINE-PARTIAL-1',
        invoiceId: 'INV-TEST-PARTIAL',
        productId: 'PRD-PHN-01',
        productName: 'Samsung Galaxy A55 5G',
        sku: 'SAM-A55',
        unitSalePrice: 85000,
        lineGross: 85000,
        discount: { discountType: 'FIXED', discountValue: 0, discountAmount: 0 },
        lineDiscountAmount: 0,
        lineNetBeforeTax: 85000,
        lineTotal: 85000,
        imeis: ['358201119998881'],
      },
    ],
    payments: [
      {
        ...paidInvoice.payments[0],
        id: 'PAY-PART-1',
        paymentId: 'PAY-PART-1',
        appliedAmount: 50000,
        amount: 50000,
        tenderedAmount: 50000,
        changeAmount: 0,
        remainingOutstandingAfter: 35000,
      },
    ],
  };

  const partialHtml = renderToStaticMarkup(
    React.createElement(ThermalInvoiceReceipt, { invoice: partialInvoice })
  );
  assert(
    partialHtml.includes('358201119998881') &&
      partialHtml.includes('Paid Now') &&
      partialHtml.includes('Total Paid') &&
      partialHtml.includes('Balance Due') &&
      partialHtml.includes('35,000') &&
      partialHtml.includes('PARTIALLY PAID'),
    'Partial thermal invoice renders IMEI, Paid Now, Total Paid, Balance Due (Rs 35,000), and PARTIALLY PAID'
  );

  const unpaidInvoice: SalesInvoice = {
    ...partialInvoice,
    id: 'INV-TEST-UNPAID',
    invoiceNo: 'INV-MAIN-900003',
    status: 'UNPAID',
    amountPaid: 0,
    outstanding: 85000,
    payments: [],
  };
  const unpaidHtml = renderToStaticMarkup(
    React.createElement(ThermalInvoiceReceipt, { invoice: unpaidInvoice })
  );
  assert(
    unpaidHtml.includes('INV-MAIN-900003') &&
      unpaidHtml.includes('UNPAID') &&
      unpaidHtml.includes('Balance Due') &&
      unpaidHtml.includes('85,000'),
    'Unpaid credit thermal invoice displays UNPAID banner and full Balance Due'
  );

  const laterPayment: SalesPayment = {
    id: 'PAY-LATER-99',
    paymentId: 'PAY-LATER-99',
    receiptNo: 'RCP-MAIN-000077',
    invoiceId: 'INV-TEST-PARTIAL',
    invoiceNo: 'INV-MAIN-900002',
    customerId: 'CUST-001',
    customerName: 'Bilal Electronics',
    branchId: 'BR-001',
    paymentAccountId: 'ACC-BANK-01',
    paymentAccountName: 'Meezan Bank Main',
    paymentMethod: 'BANK',
    appliedAmount: 20000,
    amount: 20000,
    reference: 'FT-88412',
    actorUserId: 'USR-SL-001',
    actorUserName: 'Counter Sales User',
    sourceType: 'LATER_CUSTOMER_PAYMENT',
    remainingOutstandingAfter: 15000,
    timestamp: '2026-12-01T16:10:00',
    collectedAt: '2026-12-01T16:10:00',
  };

  const paymentReceiptHtml = renderToStaticMarkup(
    React.createElement(ThermalPaymentReceipt, { payment: laterPayment, invoice: partialInvoice })
  );
  assert(
    paymentReceiptHtml.includes('RCP-MAIN-000077') &&
      paymentReceiptHtml.includes('INV-MAIN-900002') &&
      paymentReceiptHtml.includes('Bilal Electronics') &&
      paymentReceiptHtml.includes('Meezan Bank Main') &&
      paymentReceiptHtml.includes('FT-88412') &&
      paymentReceiptHtml.includes('Previous Outstanding') &&
      paymentReceiptHtml.includes('35,000') &&
      paymentReceiptHtml.includes('Payment Received') &&
      paymentReceiptHtml.includes('20,000') &&
      paymentReceiptHtml.includes('Remaining Outstanding') &&
      paymentReceiptHtml.includes('15,000') &&
      paymentReceiptHtml.includes(POWERED_BY_TEXT),
    'Payment receipt shows Receipt #, Invoice #, Customer, Method/Account/Ref, Previous/Received/Remaining balances, and Powered by iSysware Software Solutions'
  );

  // [X] Reprint creates zero financial mutations
  const beforeInvCount = salesMockService.getAllInvoices('ALL').length;
  const beforeLedgerCount = accountLedgerMockService.getAllEntries('ALL').length;
  const beforeCustLedgerCount = customerLedgerMockService.getAllEntries().length;
  const reprintHtml = renderToStaticMarkup(
    React.createElement(ThermalInvoiceReceipt, { invoice: paidInvoice, isReprint: true })
  );
  assert(
    reprintHtml.includes('Duplicate Copy / Reprint') &&
      salesMockService.getAllInvoices('ALL').length === beforeInvCount &&
      accountLedgerMockService.getAllEntries('ALL').length === beforeLedgerCount &&
      customerLedgerMockService.getAllEntries().length === beforeCustLedgerCount,
    'Reprinting thermal receipt displays Duplicate Copy / Reprint badge with zero financial/ledger mutations'
  );

  // [Y & Z] Dynamic business settings reflected immediately on invoice & payment receipts
  businessSettingsService.updateSettings({
    businessName: 'Laghari Telecom Updated',
    receiptBusinessName: 'Laghari Telecom Flagship 80mm',
    receiptAddress: 'Shop 9, Hall Road Plaza',
    receiptPhone: '+92 321 9876543',
    receiptFooter: 'Claim warranty via official center.',
    phone: '+92 321 9876543',
  });
  const updatedInvHtml = renderToStaticMarkup(
    React.createElement(ThermalInvoiceReceipt, { invoice: paidInvoice })
  );
  const updatedPayHtml = renderToStaticMarkup(
    React.createElement(ThermalPaymentReceipt, { payment: laterPayment, invoice: partialInvoice })
  );
  assert(
    updatedInvHtml.includes('Laghari Telecom Flagship 80mm') &&
      updatedInvHtml.includes('Shop 9, Hall Road Plaza') &&
      updatedInvHtml.includes('Claim warranty via official center.') &&
      updatedInvHtml.includes('+92 321 9876543') &&
      updatedPayHtml.includes('Laghari Telecom Flagship 80mm') &&
      updatedPayHtml.includes('Claim warranty via official center.'),
    'Receipt Business Name, Address, Footer, and Phone updates render dynamically on both Invoice and Payment receipts'
  );
  businessSettingsService.updateSettings(originalSettings);

  // -------------------------------------------------------------------------
  // AA–AC. READ-ONLY REPORTS, FILTERED EXPORTS & SALES NAVIGATION SAFETY
  // -------------------------------------------------------------------------
  console.log('\n[AA–AC] Read-Only Reports, Filtered Export Fidelity & Sales Nav Safety');
  const rangeAll = {
    preset: 'CUSTOM' as const,
    startDate: '2020-01-01',
    endDate: '2099-12-31',
    label: 'All Dates',
  };
  const preReportInv = salesMockService.getAllInvoices('ALL').length;
  salesReportService.getRetailSummary('ALL', rangeAll);
  salesReportService.getProductSalesRows('ALL', rangeAll);
  salesReportService.getCustomerOutstandingRows('ALL');
  assert(
    salesMockService.getAllInvoices('ALL').length === preReportInv &&
      accountLedgerMockService.getAllEntries('ALL').length === beforeLedgerCount,
    'Reporting queries are strictly read-only with zero side effects'
  );

  const csvOut = reportExportService.buildCsvContent(
    {
      reportName: 'Filtered Sales Audit',
      businessName: originalSettings.businessName,
      branchScope: 'Main Branch',
      dateRangeLabel: '2026-12-01 to 2026-12-01',
      activeFilters: 'Status: PARTIALLY_PAID',
      generatedBy: 'System Super Admin',
      generatedAt: '2026-12-01 18:00:00',
      format: 'EXCEL',
    },
    [{ Invoice: 'INV-MAIN-900002', Outstanding: 35000 }]
  );
  assert(
    csvOut.includes('Filtered Sales Audit') &&
      csvOut.includes('Status: PARTIALLY_PAID') &&
      csvOut.includes('INV-MAIN-900002') &&
      csvOut.includes('Rows Exported,1'),
    'Export CSV preserves filter metadata and exports only the filtered rows'
  );

  for (const sTab of ['pos', 'money-services', 'easy-load', 'expenses', 'my-shift', 'my-balance', 'settlement', 'my-reports']) {
    const sDec = resolveRouteAccess(salesUserWithExpenses, `#/sales/${sTab}`);
    assert(sDec.allowed, `Sales operational flow target "#/sales/${sTab}" valid and reachable`);
  }

  // -------------------------------------------------------------------------
  // AD. MOBILE UI COMPONENT SSR SMOKE CHECK
  // -------------------------------------------------------------------------
  console.log('\n[AD] Mobile UI Components SSR Smoke Render');
  const kpiHtml = renderToStaticMarkup(
    React.createElement(ReportKpiCard, {
      title: 'Net Retail Sales',
      amount: 125000,
      subtitle: 'Today posted',
      icon: React.createElement('span', null, 'KPI'),
    })
  );
  const currencyHtml = renderToStaticMarkup(
    React.createElement(CurrencyText, { amount: 42500, size: 'lg' })
  );
  const badgeHtml = renderToStaticMarkup(
    React.createElement(StatusBadge, { status: 'POSTED' })
  );
  assert(
    kpiHtml.includes('Net Retail Sales') &&
      kpiHtml.includes('125,000') &&
      kpiHtml.includes('tabular-nums') &&
      currencyHtml.includes('42,500') &&
      currencyHtml.includes('tabular-nums') &&
      badgeHtml.includes('POSTED'),
    'Mobile KPI Card, CurrencyText (tabular-nums), and StatusBadge render cleanly without error'
  );

  console.log('\n============================================================');
  console.log(`V2 BATCH 4 SUMMARY: ${passed} passed, ${failed} failed`);
  console.log('============================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runSuite();
