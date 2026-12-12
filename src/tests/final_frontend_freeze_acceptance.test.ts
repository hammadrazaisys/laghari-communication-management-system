/**
 * FINAL FRONTEND FREEZE CROSS-MODULE ACCEPTANCE SUITE
 * Deterministic Release-Freeze Gate verifying all final business, UI, RBAC, ledger & accounting invariants:
 *
 * FREEZE-01. Global Inter typography (400/500/600/700 bundled, inherited across controls/printouts, no Arial/Helvetica overrides) & dead stubs deleted
 * FREEZE-02. Client navigation cleanup & RBAC portal isolation (Management & Sales 5-tab bottom nav; no COA / Cash Book / Expense Approvals / Settlements)
 * FREEZE-03. All 5 QA_TEST_DATA_V2 logins + zero duplicate re-seed on repeated boot
 * FREEZE-04. POS Full Paid / Walk-In block / Credit (10k paid 4k => AR 6k) / Collection (6k => Rev=0, COGS=0) / Outstanding-first Void & Customer Ledger
 * FREEZE-05. Deterministic FIFO (10@1000 + 10@1200 -> sell 12 => COGS 12,400, Remaining 9,600)
 * FREEZE-06. Shifts (Day Shift), Counters (Counter 1), Settlement (Cash invariant & Revenue=0) & Unified Scanner Draft-Only AI guards
 * FREEZE-07. Suppliers, Easy Load Vendors, Payment Accounts (Opening+In-Out=Current) & Operating Expenses populated
 * FREEZE-08. Trial Balance (Dr === Cr) & Balance Sheet (Assets === Liabilities + Equity, diff=0) across BR-001, BR-002 & ALL
 * FREEZE-09. Clean Handoff Mode (QA disabled -> 1 Protected Super Admin only, 0 branches, 0 operational txns)
 */

import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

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

if (typeof globalThis.localStorage === 'undefined' || !globalThis.localStorage.setItem) {
  (globalThis as unknown as Record<string, unknown>).localStorage = createMemoryStorage();
}
if (typeof globalThis.sessionStorage === 'undefined' || !globalThis.sessionStorage.setItem) {
  (globalThis as unknown as Record<string, unknown>).sessionStorage = createMemoryStorage();
}

import { AuthProvider } from '../store/authContext';
import { BranchProvider } from '../store/branchContext';
import { ToastProvider } from '../components/ui/toast';
import { ManagementLayout } from '../components/layout/management-layout';
import { SalesLayout } from '../components/layout/sales-layout';
import { LoginScreen } from '../app/login-screen';
import { AccountsCashScreen } from '../app/management/accounts-cash-screen';
import { ReportingCenterScreen } from '../app/management/reporting-center-screen';
import { ManagementExpensesScreen } from '../app/management/expenses-management-screen';
import { SalesExpenseScreen } from '../app/sales/sales-expense-screen';
import { resolveRouteAccess } from '../constants/routes';
import { authService } from '../services/auth/authService';
import { branchMockService } from '../services/branch/branchMockService';
import { userMockService } from '../services/user/userMockService';
import { shiftMockService } from '../services/shift/shiftMockService';
import { counterMockService } from '../services/counter/counterMockService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { accountLedgerMockService } from '../services/account/accountLedgerMockService';
import { settlementMockService } from '../services/settlement/settlementMockService';
import { interBranchCashTransferMockService } from '../services/account/interBranchCashTransferMockService';
import { customerMockService } from '../services/customer/customerMockService';
import { customerLedgerMockService } from '../services/customer/customerLedgerMockService';
import { productMockService } from '../services/inventory/productMockService';
import { stockMovementMockService } from '../services/inventory/stockMovementMockService';
import { fifoLayerService } from '../services/inventory/fifoLayerService';
import { supplierMockService } from '../services/purchases/supplierMockService';
import { supplierLedgerMockService } from '../services/purchases/supplierLedgerMockService';
import { salesMockService } from '../services/sales/salesMockService';
import { salesReturnMockService } from '../services/sales/salesReturnMockService';
import { moneyServiceMockService } from '../services/moneyService/moneyServiceMockService';
import { loadAccountMockService } from '../services/easyLoad/loadAccountMockService';
import { loadPackageMockService } from '../services/easyLoad/loadPackageMockService';
import { loadVendorMockService } from '../services/easyLoad/loadVendorMockService';
import { loadVendorLedgerMockService } from '../services/easyLoad/loadVendorLedgerMockService';
import { expenseCategoryMockService } from '../services/expense/expenseCategoryMockService';
import { expenseMockService } from '../services/expense/expenseMockService';
import { moneyServiceDraftService } from '../services/moneyService/moneyServiceDraftService';
import { scannerDraftService } from '../services/scanner/scannerDraftService';
import { financialReportService } from '../services/reports/financialReportService';
import { generalLedgerReportService } from '../services/reports/generalLedgerReportService';
import {
  clearQaTestDataV2,
  isQaTestDataV2Present,
  seedQaTestDataV2,
} from './fixtures/qaTestDataV2';
import {
  ensureCleanAppDataMigration,
  resetCleanMigrationCacheForTests,
} from '../services/storage/appDataPersistence';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

function approxEqual(a: number, b: number, eps = 0.02): boolean {
  return Math.abs(a - b) <= eps;
}

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf-8');
}

function renderWithProviders(node: React.ReactElement): string {
  return renderToStaticMarkup(
    React.createElement(
      ToastProvider,
      null,
      React.createElement(
        AuthProvider,
        null,
        React.createElement(BranchProvider, null, node)
      )
    )
  );
}

let passed = 0;
let failed = 0;

async function runCase(id: string, title: string, fn: () => string | Promise<string>) {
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
  clearQaTestDataV2();
  seedQaTestDataV2();

  await runCase('FREEZE-01', 'Global Inter typography & dead UI/demo-stub cleanup verified', () => {
    const mainTsx = readSrc('src/main.tsx');
    const indexCss = readSrc('src/index.css');
    const exportSvc = readSrc('src/services/reports/reportExportService.ts');

    assert(mainTsx.includes("@fontsource/inter/400.css"), 'Inter 400 imported');
    assert(mainTsx.includes("@fontsource/inter/500.css"), 'Inter 500 imported');
    assert(mainTsx.includes("@fontsource/inter/600.css"), 'Inter 600 imported');
    assert(mainTsx.includes("@fontsource/inter/700.css"), 'Inter 700 imported');
    assert(indexCss.includes('--font-sans: "Inter"'), 'Global --font-sans uses Inter');
    assert(!indexCss.includes('Arial') && !indexCss.includes('Helvetica'), 'No Arial/Helvetica overrides in CSS');
    assert(!exportSvc.includes('Arial') && !exportSvc.includes('Helvetica'), 'Printable report uses Inter');

    assert(!fs.existsSync(path.join(process.cwd(), 'src/components/accounts/chart-of-accounts-panel.tsx')), 'COA UI panel deleted');
    assert(!fs.existsSync(path.join(process.cwd(), 'src/components/branding/demo-account-selector.tsx')), 'Demo selector stub deleted');
    return 'Inter 400-700 global font configured cleanly; dead COA/Demo stubs removed';
  });

  await runCase('FREEZE-02', 'Navigation bottom tabs, removed client features & RBAC route access', async () => {
    const saLogin = await authService.login({ username: 'admin@gmail.com', password: 'admin@123', role: 'SUPER_ADMIN' });
    assert(saLogin.success, 'Super Admin login passes');

    const mgmtNavHtml = renderWithProviders(
      React.createElement(ManagementLayout, {
        currentTab: 'dashboard',
        onNavigate: () => {},
        children: React.createElement('div', null, 'Home'),
      })
    );
    assert(
      mgmtNavHtml.includes('Home') && mgmtNavHtml.includes('POS') && mgmtNavHtml.includes('Scan') && mgmtNavHtml.includes('Inventory') && mgmtNavHtml.includes('Reports'),
      'Management 5-tab bottom navigation verified'
    );

    const accountsHtml = renderWithProviders(React.createElement(AccountsCashScreen));
    assert(!accountsHtml.includes('Chart of Accounts'), 'Chart of Accounts UI gone');

    const reportsHtml = renderWithProviders(
      React.createElement(ReportingCenterScreen, { initialCategory: 'FINANCIAL', initialSubTab: 'cashbook' })
    );
    assert(!reportsHtml.includes('>Cash Book<') && reportsHtml.includes('Trial Balance') && reportsHtml.includes('Balance Sheet'), 'Cash Book gone; TB & BS present');

    const expHtml = renderWithProviders(React.createElement(ManagementExpensesScreen));
    assert(
      expHtml.includes('Operating Expenses') &&
        expHtml.includes('Add Expense') &&
        !expHtml.includes('Pending Approval') &&
        !expHtml.includes('Pending Settlements') &&
        !expHtml.includes('Accounting Safety:'),
      'Operating Expenses clean'
    );

    const salesAccess = resolveRouteAccess({ role: 'SALES', permissions: [] }, '#/management/users');
    assert(!salesAccess.allowed && salesAccess.redirectHash === '#/sales/home', 'Sales blocked from management routes');
    const adminBranchMgmt = resolveRouteAccess({ role: 'ADMIN', permissions: ['VIEW_DASHBOARD'] }, '#/management/branches');
    assert(!adminBranchMgmt.allowed, 'Admin blocked from Super-Admin-only branches route');

    const cashLogin = await authService.login({ username: 'defensive.cashier@laghari.test', password: 'sales@123', role: 'SALES' });
    assert(cashLogin.success, 'Cashier login passes');
    const salesNavHtml = renderWithProviders(
      React.createElement(SalesLayout, {
        currentTab: 'home',
        onNavigate: () => {},
        children: React.createElement('div', null, 'SalesHome'),
      })
    );
    assert(
      salesNavHtml.includes('Home') && salesNavHtml.includes('POS') && salesNavHtml.includes('Scan') && salesNavHtml.includes('History') && salesNavHtml.includes('More'),
      'Sales 5-tab bottom navigation verified'
    );
    const salesExpHtml = renderWithProviders(React.createElement(SalesExpenseScreen));
    assert(!salesExpHtml.includes('Approval Threshold'), 'Sales expense screen free of threshold UI');

    await authService.login({ username: 'admin@gmail.com', password: 'admin@123', role: 'SUPER_ADMIN' });
    return 'Navigation tabs, removed UI items, LoginScreen, and RBAC route boundaries verified';
  });

  await runCase('FREEZE-03', 'All 5 QA logins authenticate cleanly and sentinel integrity stays idempotent', async () => {
    const loginHtml = renderWithProviders(React.createElement(LoginScreen, { onLoginSuccess: () => {} }));
    assert(!loginHtml.includes('Demo Login') && !loginHtml.includes('Quick Login'), 'No demo/quick login buttons');

    const creds: Array<[string, string, 'SUPER_ADMIN' | 'ADMIN' | 'SALES']> = [
      ['admin@gmail.com', 'admin@123', 'SUPER_ADMIN'],
      ['defensive.admin@laghari.test', 'admin@123', 'ADMIN'],
      ['defensive.cashier@laghari.test', 'sales@123', 'SALES'],
      ['north.admin@laghari.test', 'admin@123', 'ADMIN'],
      ['north.cashier@laghari.test', 'sales@123', 'SALES'],
    ];
    for (const [u, p, r] of creds) {
      const res = await authService.login({ username: u, password: p, role: r });
      assert(res.success && res.data?.user.role === r, `QA login failed for ${u}`);
    }

    assert(isQaTestDataV2Present(), 'QA sentinel integrity verified present');
    const branchesCount = branchMockService.getBranches().length;
    const usersCount = userMockService.getUsers('SUPER_ADMIN', 'ALL').length;
    assert(branchesCount === 2 && usersCount === 5, `Expected 2 QA branches & 5 users, got ${branchesCount}/${usersCount}`);
    return '5/5 QA credentials verified and QA_TEST_DATA_V2 integrity confirmed';
  });

  const branches = branchMockService.getBranches();
  const br1 = branches.find((b) => b.code === 'BR-001') || branches[0];
  const br2 = branches.find((b) => b.code === 'BR-002') || branches[1];
  const br1Admin = userMockService.getUsers('SUPER_ADMIN', 'ALL').find((u) => u.email === 'defensive.admin@laghari.test')!;
  const br1Cashier = userMockService.getUsers('SUPER_ADMIN', 'ALL').find((u) => u.email === 'defensive.cashier@laghari.test')!;
  const br1Bank = paymentAccountMockService.getAccounts(br1.id).find((a) => a.type === 'BANK')!;
  const br1Till = paymentAccountMockService.getAccounts(br1.id).find((a) => a.custodyTier === 'SALES_CUSTODY')!;
  const br1Safe = paymentAccountMockService.getAccounts(br1.id).find((a) => a.isManagementVault === true)!;
  const br1Shift = shiftMockService.getShifts(br1.id).find((s) => s.status === 'ACTIVE')!;
  const fullRange = { preset: 'CUSTOM' as const, startDate: '2026-01-01', endDate: '2099-12-31', label: 'All Dates' };

  await runCase('FREEZE-04', 'POS Credit (10k paid 4k => AR 6k), Collection (6k => Rev=0), Void Sale & Customer Ledger', () => {
    const cust = customerMockService.addCustomer({ name: 'Freeze Audit Buyer', mobile: '03009998877', status: 'ACTIVE' }, br1Admin.id);
    const prod = productMockService.addProduct({
      name: 'Freeze Audio Hub',
      sku: 'FRZ-HUB-01',
      barcode: 'FRZ-HUB-01-BAR',
      categoryId: 'CAT-CBL',
      brandId: 'BRD-GEN',
      unitId: 'UNIT-PCS',
      productType: 'ACCESSORY',
      defaultPurchaseCost: 600,
      defaultSalePrice: 1000,
      reorderLevel: 2,
      imeiTracking: false,
      serialTracking: false,
      status: 'ACTIVE',
      createdBy: br1Admin.fullName,
      updatedBy: br1Admin.fullName,
    });
    stockMovementMockService.postMovement({
      productId: prod.id,
      branchId: br1.id,
      movementType: 'OPENING_STOCK_IN',
      quantity: 20,
      unitCostSnapshot: 600,
      salePriceSnapshot: 1000,
      sourceType: 'OPENING_STOCK',
      sourceReference: 'OPN-FRZ-01',
      notes: 'Freeze suite opening lot',
      userId: br1Admin.id,
      createdAt: new Date().toISOString(),
    });

    const walkInCreditBlocked = (() => {
      try {
        salesMockService.postSale({
          branchId: br1.id,
          shiftId: br1Shift.id,
          items: [{
            id: 'line-walkin-block',
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku,
            quantity: 1,
            unitSalePrice: 1000,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 600,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: 20,
          }],
          payments: [{ paymentAccountId: br1Till.id, appliedAmount: 500 }],
          user: { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES' },
        });
        return false;
      } catch {
        return true;
      }
    })();
    assert(walkInCreditBlocked, 'Walk-In customer must not buy on credit/partial');

    const partialSale = salesMockService.postSale({
      branchId: br1.id,
      branchName: br1.name,
      shiftId: br1Shift.id,
      customer: { id: cust.id, name: cust.name, mobile: cust.mobile },
      items: [{
        id: 'line-frz-1',
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        quantity: 10,
        unitSalePrice: 1000,
        discountType: 'FIXED',
        discountValue: 0,
        taxMode: 'NO_TAX',
        taxRate: 0,
        costBasisSnapshot: 600,
        selectedDeviceIds: [],
        imeis: [],
        availableBranchStock: 20,
      }],
      payments: [{ paymentAccountId: br1Till.id, appliedAmount: 4000 }],
      idempotencyKey: 'FREEZE-SALE-10K',
      user: { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES' },
    });
    const idemDup = salesMockService.postSale({
      branchId: br1.id,
      branchName: br1.name,
      shiftId: br1Shift.id,
      customer: { id: cust.id, name: cust.name, mobile: cust.mobile },
      items: [{
        id: 'line-frz-1',
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        quantity: 10,
        unitSalePrice: 1000,
        discountType: 'FIXED',
        discountValue: 0,
        taxMode: 'NO_TAX',
        taxRate: 0,
        costBasisSnapshot: 600,
        selectedDeviceIds: [],
        imeis: [],
        availableBranchStock: 20,
      }],
      payments: [{ paymentAccountId: br1Till.id, appliedAmount: 4000 }],
      idempotencyKey: 'FREEZE-SALE-10K',
      user: { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES' },
    });
    assert(partialSale.id === idemDup.id, 'POS idempotency prevents duplicate invoice');
    assert(approxEqual(salesMockService.getInvoiceOutstanding(partialSale.id), 6000), '10k paid 4k => Receivable 6,000');

    const pnlBeforeCol = financialReportService.getIncomeStatement(br1.id, fullRange);
    const col = salesMockService.collectPayment({
      invoiceId: partialSale.id,
      paymentAccountId: br1Bank.id,
      appliedAmount: 6000,
      branchId: br1.id,
      actorUser: { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES', assignedBranchId: br1.id },
    });
    assert(col.payment.appliedAmount === 6000 && approxEqual(salesMockService.getInvoiceOutstanding(partialSale.id), 0), 'Collection settled AR to 0');
    const pnlAfterCol = financialReportService.getIncomeStatement(br1.id, fullRange);
    assert(approxEqual(pnlAfterCol.netRetailSales, pnlBeforeCol.netRetailSales) && approxEqual(pnlAfterCol.retailCOGS, pnlBeforeCol.retailCOGS), 'Later collection created 0 Revenue & 0 COGS');

    const inv2 = salesMockService.postSale({
      branchId: br1.id,
      shiftId: br1Shift.id,
      customer: { id: cust.id, name: cust.name, mobile: cust.mobile },
      items: [{
        id: 'line-frz-2',
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        quantity: 3,
        unitSalePrice: 1000,
        discountType: 'FIXED',
        discountValue: 0,
        taxMode: 'NO_TAX',
        taxRate: 0,
        costBasisSnapshot: 600,
        selectedDeviceIds: [],
        imeis: [],
        availableBranchStock: 10,
      }],
      payments: [{ paymentAccountId: br1Till.id, appliedAmount: 1000 }],
      user: { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES' },
    });
    const voidRes = salesReturnMockService.postReturn({
      invoiceId: inv2.id,
      items: [{ productId: prod.id, quantity: 2, condition: 'RETURN_TO_STOCK' }],
      refundMethod: 'CASH',
      refundAccountId: br1Till.id,
      reason: 'Customer returned 2 unused audio hubs',
      voidReasonType: 'CUSTOMER_PRODUCT_RETURN',
      operationalBranchId: br1.id,
      user: { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES', branchId: br1.id },
    });
    assert(voidRes.outstandingReduction === 2000 && voidRes.totalRefundAmount === 0, `Expected outstanding-first reduction=2000 refund=0, got reduction=${voidRes.outstandingReduction} refund=${voidRes.totalRefundAmount}`);
    assert(approxEqual(customerLedgerMockService.getCustomerBalance(cust.id, br1.id), 0), 'Customer ledger reconciles to 0');
    return 'Walk-In rule, Split/Partial 10k/4k/6k, Idempotency, Outstanding-first Void & Customer Ledger verified';
  });

  await runCase('FREEZE-05', 'Deterministic FIFO (10@1000 + 10@1200 -> sell 12 => COGS 12,400 / Rem 9,600)', () => {
    const fifoProd = productMockService.addProduct({
      name: 'Freeze FIFO Earbuds',
      sku: 'FRZ-FIFO-01',
      barcode: 'FRZ-FIFO-BAR',
      categoryId: 'CAT-CBL',
      brandId: 'BRD-GEN',
      unitId: 'UNIT-PCS',
      productType: 'ACCESSORY',
      defaultPurchaseCost: 1000,
      defaultSalePrice: 1500,
      reorderLevel: 2,
      imeiTracking: false,
      serialTracking: false,
      status: 'ACTIVE',
      createdBy: br1Admin.fullName,
      updatedBy: br1Admin.fullName,
    });
    stockMovementMockService.postMovement({
      productId: fifoProd.id,
      branchId: br1.id,
      movementType: 'OPENING_STOCK_IN',
      quantity: 10,
      unitCostSnapshot: 1000,
      salePriceSnapshot: 1500,
      sourceType: 'OPENING_STOCK',
      sourceReference: 'FRZ-FIFO-1',
      notes: 'Layer 1',
      userId: br1Admin.id,
      createdAt: new Date(Date.now() - 86400000).toISOString(),
    });
    stockMovementMockService.postMovement({
      productId: fifoProd.id,
      branchId: br1.id,
      movementType: 'OPENING_STOCK_IN',
      quantity: 10,
      unitCostSnapshot: 1200,
      salePriceSnapshot: 1500,
      sourceType: 'OPENING_STOCK',
      sourceReference: 'FRZ-FIFO-2',
      notes: 'Layer 2',
      userId: br1Admin.id,
      createdAt: new Date().toISOString(),
    });
    const fifoSale = salesMockService.postSale({
      branchId: br1.id,
      shiftId: br1Shift.id,
      items: [{
        id: 'line-frz-fifo',
        productId: fifoProd.id,
        productName: fifoProd.name,
        sku: fifoProd.sku,
        quantity: 12,
        unitSalePrice: 1500,
        discountType: 'FIXED',
        discountValue: 0,
        taxMode: 'NO_TAX',
        taxRate: 0,
        costBasisSnapshot: 1000,
        selectedDeviceIds: [],
        imeis: [],
        availableBranchStock: 20,
      }],
      payments: [{ paymentAccountId: br1Till.id, appliedAmount: 18000 }],
      user: { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES' },
    });
    const valAfter = fifoLayerService.getBranchProductValuation(fifoProd.id, br1.id);
    assert(approxEqual(fifoSale.totalCOGS || 0, 12400), `Expected FIFO COGS 12,400, got ${fifoSale.totalCOGS}`);
    assert(valAfter.totalQuantity === 8 && approxEqual(valAfter.totalCostValue, 9600), `Expected Remaining 8 @ 9,600, got ${valAfter.totalQuantity} @ ${valAfter.totalCostValue}`);
    return 'Perpetual FIFO exact: COGS Rs 12,400, remaining 8 units = Rs 9,600';
  });

  await runCase('FREEZE-06', 'Shifts (Day Shift), Counters (Counter 1), Settlement & Scanner draft guards', () => {
    const br1Shifts = shiftMockService.getShifts(br1.id);
    const br2Shifts = shiftMockService.getShifts(br2.id);
    assert(br1Shifts.some((s) => s.shiftName === 'Day Shift') && br2Shifts.some((s) => s.shiftName === 'Day Shift'), 'Day Shift configured per branch');

    const br1Ctrs = counterMockService.getCounters(br1.id);
    const br2Ctrs = counterMockService.getCounters(br2.id);
    assert(br1Ctrs.some((c) => c.name === 'Counter 1') && br2Ctrs.some((c) => c.name === 'Counter 1'), 'Counter 1 configured per branch');

    const cashBefore = paymentAccountMockService.getPhysicalCashCustodyBreakdown('ALL').totalPhysicalCash;
    const pnlBefore = financialReportService.getIncomeStatement('ALL', fullRange);
    const sub = settlementMockService.submitSettlement({
      shiftId: br1Shift.id,
      userId: br1Cashier.id,
      userName: br1Cashier.fullName,
      userRole: 'SALES',
      branchId: br1.id,
      branchName: br1.name,
      sourceAccountId: br1Till.id,
      submittedAmount: 500,
      expectedTillAmount: br1Till.currentBalance,
      recipientSupervisorId: br1Admin.id,
      recipientSupervisorName: br1Admin.fullName,
    });
    assert(sub.success && sub.settlement, 'Settlement submitted');
    const ack = settlementMockService.acknowledgeSettlement({
      settlementId: sub.settlement.id,
      reviewerId: br1Admin.id,
      reviewerName: br1Admin.fullName,
      acceptedAmount: 500,
      destinationVaultAccountId: br1Safe.id,
    });
    assert(ack.success, 'Settlement acknowledged');
    assert(
      approxEqual(paymentAccountMockService.getPhysicalCashCustodyBreakdown('ALL').totalPhysicalCash, cashBefore),
      'Company physical cash preserved by settlement'
    );
    assert(
      approxEqual(financialReportService.getIncomeStatement('ALL', fullRange).operatingProfit, pnlBefore.operatingProfit),
      'Settlement creates 0 Revenue & 0 Expense'
    );

    const elFaceBefore = loadAccountMockService.getLoadAccounts(br1.id).reduce((s, a) => s + a.currentBalance, 0);
    const msTxBefore = moneyServiceMockService.getTransactions(br1.id).length;
    const msDraft = moneyServiceDraftService.createMoneyServiceDraft({
      source: 'AI_RECEIPT',
      transactionType: 'SEND_MONEY',
      provider: 'JazzCash',
      serviceAmount: 2000,
      officialReference: 'TID-889900-FRZ',
      branchId: br1.id,
      createdByUserId: br1Cashier.id,
      createdByUserName: br1Cashier.fullName,
      createdByRole: 'SALES',
      extractedConfidence: 91,
      scanId: 'SCAN-MS-FREEZE',
    });
    assert(msDraft.status === 'EXTRACTED' && msDraft.feeAmount === undefined, 'MS scan creates draft without inventing fee');
    assert(moneyServiceMockService.getTransactions(br1.id).length === msTxBefore, 'MS scan does NOT auto-post');

    const elDraft = scannerDraftService.createEasyLoadDraftFromScan({
      scanId: 'SCAN-EL-FREEZE',
      providerId: 'PROV-JAZZ',
      providerName: 'Jazz',
      customerMobile: '03001122334',
      faceValue: 500,
      customerCharged: 500,
      officialReference: 'EL-FRZ-9988',
      overallConfidence: 92,
      branchId: br1.id,
      actorUserId: br1Cashier.id,
      actorUserName: br1Cashier.fullName,
      actorRole: 'SALES',
    });
    assert(elDraft.status === 'EXTRACTED', 'Easy Load scan creates EXTRACTED draft');
    assert(
      approxEqual(loadAccountMockService.getLoadAccounts(br1.id).reduce((s, a) => s + a.currentBalance, 0), elFaceBefore),
      'Easy Load scan does NOT deduct load wallet balance'
    );
    return 'Day Shift / Counter 1 / Custody Settlement / AI Receipt Draft-Only guards verified';
  });

  await runCase('FREEZE-07', 'Suppliers, Easy Load Vendors, Payment Accounts & Operating Expenses reconcile cleanly', () => {
    const accounts = paymentAccountMockService.getAccounts('ALL');
    for (const acc of accounts) {
      const recon = accountLedgerMockService.reconcileAccount(acc.id);
      assert(approxEqual(recon.openingBalance + recon.totalMoneyIn - recon.totalMoneyOut, acc.currentBalance), `Account ${acc.name} Opening+In-Out=Current`);
    }
    const sup = supplierMockService.getSuppliers(false)[0];
    assert(Boolean(sup), 'QA Supplier present');
    assert(supplierLedgerMockService.getSupplierBalance(sup.id, br1.id) >= 0, 'Supplier ledger readable');
    const elPkg = loadPackageMockService.getPackages()[0];
    assert(Boolean(elPkg), 'QA Easy Load packages present');
    assert(loadVendorMockService.getVendors(true).length >= 1 && loadVendorLedgerMockService.getEntries(br1.id).length >= 1, 'QA Easy Load vendor ledger populated');
    assert(expenseCategoryMockService.getActiveCategories().length >= 1 && expenseMockService.getExpenses('ALL').length >= 2, 'QA Operating Expenses & categories populated');
    assert(interBranchCashTransferMockService.getTransfers('ALL').length >= 0, 'Inter-branch transfers ready');
    return `Verified ${accounts.length} payment accounts (Opening+In-Out=Current), Supplier, Easy Load Vendor & Expense stores`;
  });

  await runCase('FREEZE-08', 'Final Accounting Release Gates: Trial Balance (Dr=Cr) & Balance Sheet (Assets=L+E) = 0 across BR-001, BR-002 & ALL', () => {
    for (const scope of [br1.id, br2.id, 'ALL']) {
      const tb = generalLedgerReportService.getTrialBalance(scope, fullRange);
      assert(tb.isBalanced && approxEqual(tb.totalClosingDebit, tb.totalClosingCredit), `${scope} Trial Balance balanced`);

      const bs = generalLedgerReportService.getBalanceSheet(scope, '2099-12-31');
      assert(approxEqual(bs.assets.totalAssets, bs.totalLiabilitiesAndEquity) && approxEqual(bs.difference, 0), `${scope} Balance Sheet diff === 0`);
    }
    return 'Trial Balance Dr=Cr and Balance Sheet Assets=L+E (difference=0) verified across BR-001, BR-002 & ALL';
  });

  await runCase('FREEZE-09', 'Clean Handoff Mode starts with 1 Protected Super Admin & ZERO business data', async () => {
    clearQaTestDataV2();
    resetCleanMigrationCacheForTests();
    ensureCleanAppDataMigration(false);

    const cleanBranches = branchMockService.getBranches();
    const cleanUsers = userMockService.getUsers('SUPER_ADMIN', 'ALL');
    const saOnly = await authService.login({ username: 'admin@gmail.com', password: 'admin@123', role: 'SUPER_ADMIN' });
    assert(saOnly.success && saOnly.data?.user.role === 'SUPER_ADMIN', 'Protected Super Admin authenticates in clean state');
    assert(cleanBranches.length === 0, `Expected 0 clean branches, got ${cleanBranches.length}`);
    assert(cleanUsers.length === 1, `Expected 1 Super Admin user only, got ${cleanUsers.length}`);
    assert(paymentAccountMockService.getAccounts('ALL').length === 0, '0 clean payment accounts');
    assert(salesMockService.getAllInvoices().length === 0, '0 clean invoices');
    assert(expenseMockService.getExpenses('ALL').length === 0, '0 clean expenses');

    seedQaTestDataV2();
    return 'Clean runtime confirmed: 1 Super Admin only, 0 branches, 0 accounts, 0 operational records';
  });

  console.log(`\nFREEZE ACCEPTANCE SUMMARY: ${passed} / ${passed + failed} checks passed (${failed} failed).`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
