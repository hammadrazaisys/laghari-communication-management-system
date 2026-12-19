/**
 * Suite 24: Final Release-Candidate Void Sale / Product Return Alignment & E2E Acceptance
 * Covers Sections 1–41:
 * - Customer Void Sale terminology & UI/Reporting alignment vs Supplier Product Return separation
 * - Internal VOID_REASON_TYPE distinction (CUSTOMER_PRODUCT_RETURN, WRONG_ENTRY, DUPLICATE_SALE, OTHER)
 * - Mandatory narration (blank + short blocked) & immutable actor attribution snapshot
 * - Cashier Void in own branch, Admin own-branch only, Super Admin concrete branch required (ALL read-only)
 * - Full & Partial Void, Duplicate Void blocking, Outstanding-First rule min(O, VV)
 * - Authorized Refund Sources (Cash Custody, JazzCash, Easypaisa, Bank)
 * - FIFO historical cost restoration, IMEI SELLABLE -> AVAILABLE & DAMAGED -> DAMAGED write-off
 * - Purchase -> Product Return chain separation
 * - Complete 2-branch financial reconciliation: TB = 0, BS = 0, P&L = Dashboard, Cash Book, Receivables, Payables, Inventory Valuation
 */

import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AuthProvider } from '../store/authContext';
import { BranchProvider } from '../store/branchContext';
import { ToastProvider } from '../components/ui/toast';
import { ReportingCenterScreen } from '../app/management/reporting-center-screen';
import { SalesManagementScreen } from '../app/management/sales-management-screen';
import { SalesReturnModal } from '../components/sales/sales-return-modal';
import { seedTestApkDatasetV1 } from './fixtures/testApkDatasetSeeder';
import { STORAGE_KEYS } from '../constants/config';
import { branchMockService } from '../services/branch/branchMockService';
import { inMemoryUserTestService as userMockService } from './helpers/inMemoryUserTestService';
import { shiftMockService } from '../services/shift/shiftMockService';
import { settlementMockService } from '../services/settlement/settlementMockService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { accountTransferMockService } from '../services/account/accountTransferMockService';
import { interBranchCashTransferMockService } from '../services/account/interBranchCashTransferMockService';
import { productMockService } from '../services/inventory/productMockService';
import { inventoryDeviceMockService } from '../services/inventory/inventoryDeviceMockService';
import { inventoryStockService } from '../services/inventory/inventoryStockService';
import { inventoryValuationService } from '../services/inventory/inventoryValuationService';
import { purchaseMockService } from '../services/purchases/purchaseMockService';
import { purchaseReturnMockService } from '../services/purchases/purchaseReturnMockService';
import { supplierPaymentMockService } from '../services/purchases/supplierPaymentMockService';
import { supplierLedgerMockService } from '../services/purchases/supplierLedgerMockService';
import { supplierMockService } from '../services/purchases/supplierMockService';
import { customerMockService } from '../services/customer/customerMockService';
import { customerLedgerMockService } from '../services/customer/customerLedgerMockService';
import { salesMockService } from '../services/sales/salesMockService';
import { salesReturnMockService } from '../services/sales/salesReturnMockService';
import { expenseMockService } from '../services/expense/expenseMockService';
import { moneyServiceMockService } from '../services/moneyService/moneyServiceMockService';
import { easyLoadMockService } from '../services/easyLoad/easyLoadMockService';
import { loadVendorLedgerMockService } from '../services/easyLoad/loadVendorLedgerMockService';
import { dashboardMockService } from '../services/dashboard/dashboardMockService';
import { notificationService } from '../services/notifications/notificationService';
import { reportDateRangeService } from '../services/reports/reportDateRangeService';
import { financialReportService } from '../services/reports/financialReportService';
import { generalLedgerReportService } from '../services/reports/generalLedgerReportService';
import { salesReportService } from '../services/reports/salesReportService';
import { inventoryReportService } from '../services/reports/inventoryReportService';
import { supplierReportService } from '../services/reports/supplierReportService';
import { easyLoadReportService } from '../services/reports/easyLoadReportService';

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

function approx(a: number, b: number, eps = 0.05): boolean {
  return Math.abs(a - b) <= eps;
}

function renderWithUser(
  user: any,
  assignedBranch: string | null,
  currentBranchId: string,
  node: React.ReactElement
): string {
  globalThis.localStorage.setItem(
    STORAGE_KEYS.AUTH_SESSION,
    JSON.stringify({
      user,
      assignedBranch,
      defaultPortal: user.role === 'SALES' ? 'SALES' : 'MANAGEMENT',
      permissions: userMockService.getUserById(user.id)?.permissions || [],
      isAuthenticated: true,
    })
  );
  globalThis.localStorage.setItem(STORAGE_KEYS.ACTIVE_BRANCH, currentBranchId);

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

interface TestResult {
  id: string;
  name: string;
  passed: boolean;
  details: string;
}

async function runSuite() {
  (globalThis as unknown as { localStorage: Storage }).localStorage = createMemoryStorage();
  (globalThis as unknown as { sessionStorage: Storage }).sessionStorage = createMemoryStorage();

  const summary = seedTestApkDatasetV1();
  const todayRange = reportDateRangeService.getDateRange('TODAY');
  const results: TestResult[] = [];

  const runCase = (id: string, name: string, fn: () => string) => {
    try {
      const details = fn();
      results.push({ id, name, passed: true, details });
    } catch (err: any) {
      results.push({ id, name, passed: false, details: err?.message || String(err) });
    }
  };

  // Actors from seeded branches (use ACTIVE open shifts for new POS sales; test all shift cashiers for Voids)
  const sa = userMockService.getUsers('SUPER_ADMIN').find((u) => u.role === 'SUPER_ADMIN')!;
  const br1Admin = userMockService.findByUsername('mainadmin@laghari.test')!;
  const br2Admin = userMockService.findByUsername('northadmin@laghari.test')!;
  const br1Shift = shiftMockService
    .getShifts('BR-001')
    .find((s) => s.status === 'ACTIVE')!;
  const br1Cashier = userMockService.getUserById(br1Shift.userId)!;
  const br2Shift = shiftMockService
    .getShifts('BR-002')
    .find((s) => s.status === 'ACTIVE')!;
  const br2Cashier = userMockService.getUserById(br2Shift.userId)!;

  const br1CashAcc = paymentAccountMockService
    .getAccounts('BR-001')
    .find((a) => a.type === 'PHYSICAL_CASH' && a.assignedUserIds.includes(br1Cashier.id))!;
  const br1DigitalAcc = paymentAccountMockService
    .getAccounts('BR-001')
    .find((a) => a.type === 'JAZZCASH' || a.type === 'EASYPAISA')!;
  const br1BankAcc = paymentAccountMockService
    .getAccounts('BR-001')
    .find((a) => a.type === 'BANK' || a.type === 'ONLINE_ACCOUNT')!;

  const br2CashAcc = paymentAccountMockService
    .getAccounts('BR-002')
    .find((a) => a.type === 'PHYSICAL_CASH' && a.assignedUserIds.includes(br2Cashier.id))!;

  // Test 1: UI & Reporting Terminology Alignment
  runCase('RC-01', 'Customer Void Sale terminology & Purchases Product Return separation across UI and Reporting', () => {
    const invDetailSrc = fs.readFileSync(path.resolve('src/components/sales/invoice-detail-modal.tsx'), 'utf8');
    const voidPageSrc = fs.readFileSync(path.resolve('src/components/sales/sales-return-modal.tsx'), 'utf8');
    const invScreenSrc = fs.readFileSync(path.resolve('src/app/management/inventory-screen.tsx'), 'utf8');
    const purScreenSrc = fs.readFileSync(path.resolve('src/app/management/purchases-screen.tsx'), 'utf8');

    assert(invDetailSrc.includes('Void Sale') && !invDetailSrc.includes('Customer Return / Refund'), 'InvoiceDetailModal must use unified Void Sale button');
    assert(voidPageSrc.includes('CUSTOMER_PRODUCT_RETURN') && voidPageSrc.includes('WRONG_ENTRY') && voidPageSrc.includes('DUPLICATE_SALE'), 'Void Sale page must preserve internal reason types');
    assert(invScreenSrc.includes('Product Return') && invScreenSrc.includes('Return to Supplier'), 'Inventory Supplier Return action must clearly state Product Return');
    assert(purScreenSrc.includes('Product Returns'), 'Purchases screen tab must state Product Returns');

    const htmlSalesReports = renderWithUser(
      sa,
      null,
      'BR-001',
      React.createElement(ReportingCenterScreen, { initialCategory: 'SALES_CUSTOMERS' })
    );
    assert(
      htmlSalesReports.includes('Sales (') &&
        htmlSalesReports.includes('Receivables (') &&
        htmlSalesReports.includes('Collections (') &&
        htmlSalesReports.includes('Voids (') &&
        !htmlSalesReports.includes('Returns / Refunds') &&
        !htmlSalesReports.includes('Voids / Reversals'),
      'Sales & Customers report must show Sales | Receivables | Collections | Voids without overlapping Returns/Reversals tabs'
    );

    const htmlSalesMgmt = renderWithUser(
      br1Admin,
      'BR-001',
      'BR-001',
      React.createElement(SalesManagementScreen, { initialTab: 'invoices' })
    );
    assert(
      htmlSalesMgmt.includes('Voids (') && !htmlSalesMgmt.includes('Reversals ('),
      'SalesManagementScreen must consolidate customer voids under a single Voids tab'
    );

    return 'Customer Void Sale and Supplier Product Return terminology cleanly aligned across UI & Reporting.';
  });

  // Test 2: Mandatory Narration & Minimum Useful Length
  runCase('RC-02', 'Mandatory Narration enforces non-blank minimum useful length without mutating state', () => {
    const prod = productMockService.getProducts().find((p) => !p.imeiTracking)!;
    const inv = salesMockService.postSale(
      {
        branchId: 'BR-001',
        branchName: 'Main Branch',
        shiftId: br1Shift.id,
        customer: { name: 'Walk-in Narration Test' },
        items: [
          {
            id: 'rc-nar-1',
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku,
            quantity: 1,
            unitSalePrice: 3500,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 2500,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: inventoryStockService.getAvailableQuantity(prod.id, 'BR-001'),
          },
        ],
        payments: [{ paymentAccountId: br1CashAcc.id, paymentMethod: 'CASH', appliedAmount: 3500 }],
      },
      { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES' }
    );

    let blankBlocked = false;
    try {
      salesReturnMockService.postVoidSale({
        invoiceId: inv.id,
        items: [{ invoiceLineId: inv.lines[0].id, productId: prod.id, quantity: 1, condition: 'RETURN_TO_STOCK' }],
        refundAccountId: br1CashAcc.id,
        reason: '   ',
        user: { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES', branchId: 'BR-001' },
      });
    } catch {
      blankBlocked = true;
    }

    let shortBlocked = false;
    try {
      salesReturnMockService.postVoidSale({
        invoiceId: inv.id,
        items: [{ invoiceLineId: inv.lines[0].id, productId: prod.id, quantity: 1, condition: 'RETURN_TO_STOCK' }],
        refundAccountId: br1CashAcc.id,
        reason: 'void',
        user: { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES', branchId: 'BR-001' },
      });
    } catch {
      shortBlocked = true;
    }

    assert(blankBlocked && shortBlocked, 'Blank and too-short narrations must be blocked');
    assert(salesMockService.getInvoiceById(inv.id)!.returnStatus === 'NOT_RETURNED', 'Blocked void mutated invoice!');
    return 'Blank & short void narrations rejected with zero state mutation.';
  });

  // Test 3: Cashier / Admin Branch Isolation + Super Admin ALL Read-Only Guard
  runCase('RC-03', 'Cashier can void own branch, cross-branch void blocked, Super Admin ALL read-only enforced', () => {
    const br2Inv = salesMockService.getAllInvoices('BR-002').find((i) => i.status !== 'REVERSED' && i.returnStatus !== 'FULLY_RETURNED')!;
    const br2Line = br2Inv.lines.find((l) => l.quantity - (l.returnedQuantity || 0) - (l.reversedQuantity || 0) > 0)!;

    let crossCashierBlocked = false;
    try {
      salesReturnMockService.postVoidSale({
        invoiceId: br2Inv.id,
        items: [
          {
            invoiceLineId: br2Line.id,
            productId: br2Line.productId,
            quantity: 1,
            condition: 'RETURN_TO_STOCK',
            deviceIds: br2Line.selectedDeviceIds?.slice(0, 1),
          },
        ],
        refundAccountId: br2CashAcc.id,
        reason: 'Cross branch attempt by BR-001 cashier',
        user: { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES', branchId: 'BR-001' },
      });
    } catch {
      crossCashierBlocked = true;
    }

    let crossAdminBlocked = false;
    try {
      salesReturnMockService.postVoidSale({
        invoiceId: br2Inv.id,
        items: [
          {
            invoiceLineId: br2Line.id,
            productId: br2Line.productId,
            quantity: 1,
            condition: 'RETURN_TO_STOCK',
            deviceIds: br2Line.selectedDeviceIds?.slice(0, 1),
          },
        ],
        refundAccountId: br2CashAcc.id,
        reason: 'Cross branch attempt by BR-001 admin',
        user: { id: br1Admin.id, fullName: br1Admin.fullName, role: 'ADMIN', branchId: 'BR-001' },
      });
    } catch {
      crossAdminBlocked = true;
    }

    let saAllBlocked = false;
    try {
      salesReturnMockService.postVoidSale({
        invoiceId: br2Inv.id,
        items: [
          {
            invoiceLineId: br2Line.id,
            productId: br2Line.productId,
            quantity: 1,
            condition: 'RETURN_TO_STOCK',
            deviceIds: br2Line.selectedDeviceIds?.slice(0, 1),
          },
        ],
        refundAccountId: br2CashAcc.id,
        operationalBranchId: 'ALL',
        reason: 'Super admin must pick concrete branch',
        user: { id: sa.id, fullName: sa.fullName, role: 'SUPER_ADMIN' },
      });
    } catch {
      saAllBlocked = true;
    }

    const htmlSaAll = renderWithUser(
      sa,
      null,
      'ALL',
      React.createElement(SalesReturnModal, { onClose: () => {}, onSuccess: () => {} })
    );
    assert(htmlSaAll.includes('All Branches scope is Read-Only'), 'Super Admin ALL UI must require selecting a concrete branch');
    assert(crossCashierBlocked && crossAdminBlocked && saAllBlocked, 'Branch isolation or Super Admin ALL read-only check failed');

    // Also test Super Admin CAN post operational Void when concrete matching branch is selected, and Morning/Evening Cashiers can void in own branch
    const prodSA = productMockService.getProducts().find((p) => !p.imeiTracking)!;
    const invSaTarget = salesMockService.postSale(
      {
        branchId: 'BR-002',
        branchName: 'North Plaza Branch',
        shiftId: br2Shift.id,
        customer: { name: 'Super Admin Concrete Void Target' },
        items: [
          {
            id: 'rc-sa-concrete',
            productId: prodSA.id,
            productName: prodSA.name,
            sku: prodSA.sku,
            quantity: 1,
            unitSalePrice: 3500,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 2500,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: inventoryStockService.getAvailableQuantity(prodSA.id, 'BR-002'),
          },
        ],
        payments: [{ paymentAccountId: br2CashAcc.id, paymentMethod: 'CASH', appliedAmount: 3500 }],
      },
      { id: br2Cashier.id, fullName: br2Cashier.fullName, role: 'SALES' }
    );
    const saConcreteVoid = salesReturnMockService.postVoidSale({
      invoiceId: invSaTarget.id,
      items: [{ invoiceLineId: invSaTarget.lines[0].id, productId: prodSA.id, quantity: 1, condition: 'RETURN_TO_STOCK' }],
      refundMethod: 'CASH',
      refundAccountId: br2CashAcc.id,
      operationalBranchId: 'BR-002',
      voidReasonType: 'WRONG_ENTRY',
      reason: 'Super Admin corrected branch BR-002 wrong item sale',
      user: { id: sa.id, fullName: sa.fullName, role: 'SUPER_ADMIN' },
    });
    assert(saConcreteVoid.voidedByRole === 'SUPER_ADMIN' && saConcreteVoid.branchId === 'BR-002', 'Super Admin concrete branch void failed');

    return 'Branch isolation enforced for Sales & Admin; Super Admin ALL read-only & concrete branch Void verified.';
  });

  // Test 4: Cash Sale Void -> Stock Restore (Historical FIFO) + Accounting + Dashboard + Actor Snapshot
  runCase('RC-04', 'Cash Sale -> Void restores historical FIFO stock, refunds cash, updates P&L/Dashboard & preserves Actor Snapshot', () => {
    const prod = productMockService.getProducts().find((p) => !p.imeiTracking)!;
    const stockBefore = inventoryStockService.getAvailableQuantity(prod.id, 'BR-001');
    const valBefore = inventoryValuationService.getFifoCostValue(prod.id, 'BR-001');
    const cashBefore = paymentAccountMockService.getAccountById(br1CashAcc.id)!.currentBalance;
    const profitBefore = dashboardMockService.getDashboardData('BR-001').kpis.todayOperatingProfit;

    const inv = salesMockService.postSale(
      {
        branchId: 'BR-001',
        branchName: 'Main Branch',
        shiftId: br1Shift.id,
        customer: { name: 'Walk-in Cash Void Buyer' },
        items: [
          {
            id: 'rc-cash-void-1',
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku,
            quantity: 2,
            unitSalePrice: 3500,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 2500,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: stockBefore,
          },
        ],
        payments: [{ paymentAccountId: br1CashAcc.id, paymentMethod: 'CASH', appliedAmount: 7000 }],
      },
      { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES' }
    );

    assert(inventoryStockService.getAvailableQuantity(prod.id, 'BR-001') === stockBefore - 2, 'Stock did not drop by 2 on sale');

    const voidRec = salesReturnMockService.postVoidSale({
      invoiceId: inv.id,
      items: [{ invoiceLineId: inv.lines[0].id, productId: prod.id, quantity: 2, condition: 'RETURN_TO_STOCK' }],
      refundMethod: 'CASH',
      refundAccountId: br1CashAcc.id,
      voidReasonType: 'CUSTOMER_PRODUCT_RETURN',
      reason: 'Customer returned unopened accessories on same shift',
      user: { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES', branchId: 'BR-001' },
    });

    assert(inventoryStockService.getAvailableQuantity(prod.id, 'BR-001') === stockBefore, 'Void failed to restore exact stock');
    assert(approx(inventoryValuationService.getFifoCostValue(prod.id, 'BR-001'), valBefore), 'Historical FIFO valuation mismatch after Void');
    assert(approx(paymentAccountMockService.getAccountById(br1CashAcc.id)!.currentBalance, cashBefore), 'Cash balance must net to pre-sale amount');
    assert(approx(dashboardMockService.getDashboardData('BR-001').kpis.todayOperatingProfit, profitBefore), 'Dashboard Operating Profit must return to exact pre-sale profit');

    assert(voidRec.voidedByName === br1Cashier.fullName && voidRec.voidedByRole === 'SALES', 'Actor snapshot missing');
    assert(voidRec.narration === 'Customer returned unopened accessories on same shift', 'Narration snapshot missing');
    const origVoidedName = voidRec.voidedByName;
    // Mutate cashier profile name later: historical void attribution snapshot MUST remain immutable!
    userMockService.updateUser(
      br1Cashier.id,
      { fullName: 'Renamed Cashier Profile' },
      { 'BR-001': 'Main Branch' },
      { id: br1Admin.id, role: 'ADMIN', assignedBranchId: 'BR-001' }
    );
    const persistedVoid = salesReturnMockService.getReturnById(voidRec.id)!;
    assert(persistedVoid.voidedByName === origVoidedName, `Historical attribution mutated to ${persistedVoid.voidedByName}`);
    // Restore original cashier name cleanly
    userMockService.updateUser(
      br1Cashier.id,
      { fullName: origVoidedName! },
      { 'BR-001': 'Main Branch' },
      { id: br1Admin.id, role: 'ADMIN', assignedBranchId: 'BR-001' }
    );
    const reportRow = salesReportService.getCustomerVoidReportRows('BR-001', todayRange).find((r) => r.voidRef === voidRec.voidRef)!;
    assert(
      reportRow &&
        reportRow.originalInvoiceNo === inv.invoiceNo &&
        reportRow.voidValue === 7000 &&
        reportRow.actualRefund === 7000 &&
        reportRow.voidedBy === br1Cashier.fullName &&
        reportRow.stockResult.includes('Restock'),
      'Void Report row missing required audit fields'
    );
    return `Cash Sale ${inv.invoiceNo} voided (${voidRec.voidRef}) by ${voidRec.voidedByName}; FIFO, cash & dashboard reconciled cleanly.`;
  });

  // Test 5: Credit / Partial Sale -> Partial Void (Outstanding-First Rule + Multi-line Preservation)
  runCase('RC-05', 'Credit Sale Partial Void enforces Outstanding-First min(O, VV) & preserves remaining invoice lines', () => {
    const cust = customerMockService.getCustomers()[0];
    const sup = supplierMockService.getSuppliers()[0];
    const prod = productMockService.getProducts().find((p) => !p.imeiTracking)!;

    // Restock 5 units @ 2,500 via Credit Purchase so multi-line sale + FIFO has clean depth
    purchaseMockService.postPurchase(
      {
        supplierId: sup.id,
        branchId: 'BR-001',
        supplierInvoiceNo: 'SUP-RC-RESTOCK-1',
        paymentMode: 'CREDIT',
        paidAmount: 0,
        items: [
          {
            id: 'pl-rc-restock-1',
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku,
            quantity: 5,
            unitCost: 2500,
            lineTotal: 12500,
          },
        ],
      },
      { id: br1Admin.id, fullName: br1Admin.fullName, role: 'ADMIN' }
    );

    const custBalBefore = customerLedgerMockService.getCustomerBalance(cust.id, 'BR-001');
    const cashBefore = paymentAccountMockService.getAccountById(br1CashAcc.id)!.currentBalance;

    // Total Rs 10,500 (3 units @ 3,500 across 2 lines: 2 + 1), paid Rs 6,500, Outstanding = Rs 4,000
    const inv = salesMockService.postSale(
      {
        branchId: 'BR-001',
        branchName: 'Main Branch',
        shiftId: br1Shift.id,
        customer: { id: cust.id, name: cust.name, mobile: cust.mobile },
        items: [
          {
            id: 'rc-part-1',
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku,
            quantity: 2,
            unitSalePrice: 3500,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 2500,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: inventoryStockService.getAvailableQuantity(prod.id, 'BR-001'),
          },
          {
            id: 'rc-part-2',
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku,
            quantity: 1,
            unitSalePrice: 3500,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 2500,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: inventoryStockService.getAvailableQuantity(prod.id, 'BR-001'),
          },
        ],
        payments: [{ paymentAccountId: br1CashAcc.id, paymentMethod: 'CASH', appliedAmount: 6500 }],
      },
      { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES' }
    );

    // Partial Void of line 1 (2 units = Rs 7,000) against Outstanding Rs 4,000 ->
    // OutstandingReduction = min(4000, 7000) = 4000; ActualRefund = 3000; remaining line 2 stays valid!
    const v = salesReturnMockService.postVoidSale({
      invoiceId: inv.id,
      items: [{ invoiceLineId: inv.lines[0].id, productId: prod.id, quantity: 2, condition: 'RETURN_TO_STOCK' }],
      refundMethod: 'CASH',
      refundAccountId: br1CashAcc.id,
      voidReasonType: 'CUSTOMER_PRODUCT_RETURN',
      reason: 'Customer kept only 1 of 3 power banks — partial void',
      user: { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES', branchId: 'BR-001' },
    });

    assert(v.outstandingReduction === 4000 && v.refundDue === 3000 && v.outstandingAfter === 0, `Expected 4000 AR reduction / 3000 refund, got ${v.outstandingReduction}/${v.refundDue}`);
    assert(!v.isFullVoid, 'Partial Void must not mark full invoice voided');
    assert(approx(customerLedgerMockService.getCustomerBalance(cust.id, 'BR-001'), custBalBefore), 'Customer balance should settle cleanly to prior level');
    assert(approx(paymentAccountMockService.getAccountById(br1CashAcc.id)!.currentBalance, cashBefore + 3500), 'Cash net inflow must equal Rs 3,500 kept sale value');

    // Attempt Duplicate Void on already-voided line 1 -> MUST block!
    let dupBlocked = false;
    try {
      salesReturnMockService.postVoidSale({
        invoiceId: inv.id,
        items: [{ invoiceLineId: inv.lines[0].id, productId: prod.id, quantity: 1, condition: 'RETURN_TO_STOCK' }],
        refundAccountId: br1CashAcc.id,
        reason: 'Duplicate void on already voided line',
        user: { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES', branchId: 'BR-001' },
      });
    } catch {
      dupBlocked = true;
    }
    assert(dupBlocked, 'Duplicate void on already voided quantity must throw');
    return 'Partial Void reduced Outstanding Rs 4,000 first, refunded Rs 3,000, kept Line 2 valid & blocked duplicate void.';
  });

  // Test 6: Digital Sale Void & Wrong-Entry / Duplicate Sale Void Without Deleting Original Invoice
  runCase('RC-06', 'Digital Sale & Wrong/Duplicate Entry Void refunds authorized digital account and preserves invoice history', () => {
    const prod = productMockService.getProducts().find((p) => !p.imeiTracking)!;
    const jcBefore = paymentAccountMockService.getAccountById(br1DigitalAcc.id)!.currentBalance;

    const dupInv = salesMockService.postSale(
      {
        branchId: 'BR-001',
        branchName: 'Main Branch',
        shiftId: br1Shift.id,
        customer: { name: 'Walk-in Digital Void Buyer' },
        items: [
          {
            id: 'rc-dig-1',
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku,
            quantity: 1,
            unitSalePrice: 3500,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 2500,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: inventoryStockService.getAvailableQuantity(prod.id, 'BR-001'),
          },
        ],
        payments: [{ paymentAccountId: br1DigitalAcc.id, paymentMethod: 'JAZZCASH', appliedAmount: 3500 }],
      },
      { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES' }
    );

    const vDup = salesReturnMockService.postVoidSale({
      invoiceId: dupInv.id,
      items: [{ invoiceLineId: dupInv.lines[0].id, productId: prod.id, quantity: 1, condition: 'RETURN_TO_STOCK' }],
      refundMethod: 'ORIGINAL_ACCOUNT',
      refundAccountId: br1DigitalAcc.id,
      voidReasonType: 'DUPLICATE_SALE',
      reason: 'Duplicate invoice posted by cashier on JazzCash terminal',
      user: { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES', branchId: 'BR-001' },
    });

    assert(vDup.voidReasonType === 'DUPLICATE_SALE', 'voidReasonType must persist DUPLICATE_SALE');
    assert(vDup.isFullVoid === true, 'Full wrong-entry void should set isFullVoid');
    assert(salesMockService.getInvoiceById(dupInv.id) !== undefined, 'Original invoice must NEVER be hard-deleted');
    assert(approx(paymentAccountMockService.getAccountById(br1DigitalAcc.id)!.currentBalance, jcBefore), 'Authorized digital account refund failed');
    return `Digital Void (${vDup.voidRef}) refunded ${br1DigitalAcc.name} cleanly with invoice preserved.`;
  });

  // Test 7: Serialized IMEI Void (SELLABLE -> AVAILABLE vs DAMAGED -> DAMAGED Write-off)
  runCase('RC-07', 'IMEI Void restores SELLABLE IMEI to AVAILABLE at historical cost & writes off DAMAGED IMEI without stock restore', () => {
    const imeiProd = productMockService.getProducts().find((p) => p.imeiTracking)!;
    const br1Avail = inventoryDeviceMockService
      .getDevicesByProductAndBranch(imeiProd.id, 'BR-001', true);
    assert(br1Avail.length >= 2, 'Need at least 2 AVAILABLE IMEIs in BR-001 for test');

    const devSellable = br1Avail[0];
    const devDamaged = br1Avail[1];
    const bankBefore = paymentAccountMockService.getAccountById(br1BankAcc.id)!.currentBalance;

    const invPhone = salesMockService.postSale(
      {
        branchId: 'BR-001',
        branchName: 'Main Branch',
        shiftId: br1Shift.id,
        customer: { name: 'IMEI Dual Void Buyer' },
        items: [
          {
            id: 'rc-imei-1',
            productId: imeiProd.id,
            productName: imeiProd.name,
            sku: imeiProd.sku,
            quantity: 2,
            unitSalePrice: 135000,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: devSellable.purchaseCostSnapshot,
            deviceCostSnapshots: [devSellable.purchaseCostSnapshot, devDamaged.purchaseCostSnapshot],
            selectedDeviceIds: [devSellable.id, devDamaged.id],
            imeis: [devSellable.imei1, devDamaged.imei1],
            availableBranchStock: br1Avail.length,
          },
        ],
        payments: [{ paymentAccountId: br1BankAcc.id, paymentMethod: 'ONLINE_ACCOUNT', appliedAmount: 270000 }],
      },
      { id: br1Admin.id, fullName: br1Admin.fullName, role: 'ADMIN' }
    );

    // Void #1: devSellable -> RETURN_TO_STOCK (AVAILABLE at exact historical cost)
    const vSell = salesReturnMockService.postVoidSale({
      invoiceId: invPhone.id,
      items: [
        {
          invoiceLineId: invPhone.lines[0].id,
          productId: imeiProd.id,
          quantity: 1,
          condition: 'RETURN_TO_STOCK',
          deviceIds: [devSellable.id],
        },
      ],
      refundMethod: 'ONLINE_ACCOUNT',
      refundAccountId: br1BankAcc.id,
      voidReasonType: 'CUSTOMER_PRODUCT_RETURN',
      reason: 'Customer returned seal-intact handset for upgrade',
      user: { id: br1Admin.id, fullName: br1Admin.fullName, role: 'ADMIN', branchId: 'BR-001' },
    });

    assert(inventoryDeviceMockService.getDeviceById(devSellable.id)!.stockStatus === 'AVAILABLE', 'Sellable voided IMEI must return AVAILABLE');
    assert(inventoryDeviceMockService.getDeviceById(devSellable.id)!.purchaseCostSnapshot === devSellable.purchaseCostSnapshot, 'Historical cost snapshot altered');

    // Void #2: devDamaged -> DAMAGED_RETURN (DAMAGED, zero sellable stock restoration)
    const availBeforeDmg = inventoryStockService.getAvailableQuantity(imeiProd.id, 'BR-001');
    const vDmg = salesReturnMockService.postVoidSale({
      invoiceId: invPhone.id,
      items: [
        {
          invoiceLineId: invPhone.lines[0].id,
          productId: imeiProd.id,
          quantity: 1,
          condition: 'DAMAGED_RETURN',
          deviceIds: [devDamaged.id],
        },
      ],
      refundMethod: 'ONLINE_ACCOUNT',
      refundAccountId: br1BankAcc.id,
      voidReasonType: 'CUSTOMER_PRODUCT_RETURN',
      reason: 'Customer returned cracked screen handset — write off',
      user: { id: br1Admin.id, fullName: br1Admin.fullName, role: 'ADMIN', branchId: 'BR-001' },
    });

    assert(inventoryDeviceMockService.getDeviceById(devDamaged.id)!.stockStatus === 'DAMAGED', 'Damaged voided IMEI must be marked DAMAGED');
    assert(inventoryStockService.getAvailableQuantity(imeiProd.id, 'BR-001') === availBeforeDmg, 'Damaged void must NOT restore available stock');
    assert(vDmg.totalDamagedWriteOffCost === devDamaged.purchaseCostSnapshot, 'Damaged write-off cost mismatch');
    assert(approx(paymentAccountMockService.getAccountById(br1BankAcc.id)!.currentBalance, bankBefore), 'Bank refund mismatch');
    assert(
      inventoryDeviceMockService.getDevicesByProductAndBranch(imeiProd.id, 'BR-001', false).filter((d) => d.imei1 === devSellable.imei1).length === 1,
      'Duplicate IMEI detected after void'
    );
    return `Sellable IMEI (${vSell.voidRef}) -> AVAILABLE; Damaged IMEI (${vDmg.voidRef}) -> DAMAGED write-off Rs ${vDmg.totalDamagedWriteOffCost?.toLocaleString()}.`;
  });

  // Test 8: Purchase -> Supplier Product Return Chain & Separation from Sale Voids
  runCase('RC-08', 'Purchase -> Product Return reduces stock & payable and stays strictly separate from Customer Voids', () => {
    const sup = supplierMockService.getSuppliers()[0];
    const prod = productMockService.getProducts().find((p) => !p.imeiTracking)!;
    const stockBefore = inventoryStockService.getAvailableQuantity(prod.id, 'BR-002');
    const payBefore = supplierLedgerMockService.getSupplierBalance(sup.id, 'BR-002');

    const pur = purchaseMockService.postPurchase(
      {
        supplierId: sup.id,
        branchId: 'BR-002',
        supplierInvoiceNo: 'SUP-RC-001',
        paymentMode: 'CREDIT',
        paidAmount: 0,
        items: [
          {
            id: 'pl-rc-sup-1',
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku,
            quantity: 4,
            unitCost: 2600,
            lineTotal: 10400,
          },
        ],
      },
      { id: br2Admin.id, fullName: br2Admin.fullName, role: 'ADMIN' }
    );

    assert(inventoryStockService.getAvailableQuantity(prod.id, 'BR-002') === stockBefore + 4, 'Purchase must increase BR-002 stock by 4');
    assert(approx(supplierLedgerMockService.getSupplierBalance(sup.id, 'BR-002'), payBefore + 10400), 'Purchase must increase payable by Rs 10,400');

    const pret = purchaseReturnMockService.postReturn(
      {
        purchaseId: pur.id,
        resolutionMode: 'SUPPLIER_CREDIT',
        items: [{ purchaseLineId: pur.items[0].id, productId: prod.id, quantity: 2 }],
        reason: 'Defective supplier lot returned to vendor',
      },
      { id: br2Admin.id, fullName: br2Admin.fullName, role: 'ADMIN' }
    );

    assert(inventoryStockService.getAvailableQuantity(prod.id, 'BR-002') === stockBefore + 2, 'Product Return must decrease stock by 2');
    assert(approx(supplierLedgerMockService.getSupplierBalance(sup.id, 'BR-002'), payBefore + 5200), 'Product Return must reduce payable by Rs 5,200');

    // Ensure strict separation between Purchase Return Report & Customer Void Report
    const custVoidIds = new Set(salesReportService.getCustomerVoidReportRows('ALL', todayRange).map((r) => r.voidRef));
    const purRetIds = new Set(supplierReportService.getPurchaseReturnReportRows('ALL', todayRange).map((r) => r.returnNo));
    assert(!custVoidIds.has(pret.returnNo) && purRetIds.has(pret.returnNo), 'Purchase Return leaked into Customer Void Report!');
    return `Purchase ${pur.purchaseNo} -> Product Return ${pret.returnNo} reconciled cleanly & isolated from Sale Voids.`;
  });

  // Test 9: Notifications Separation (Customer Sale Void vs Supplier Product Return)
  runCase('RC-09', 'Notifications classify Sale Voided / Partial Sale Voided / Customer Product Returned separately from Product Return (Supplier)', () => {
    const mgmtNotifs = notificationService.getTransactionNotifications({
      role: 'SUPER_ADMIN',
      userId: sa.id,
      branchId: 'ALL',
    });
    const voidNotifs = mgmtNotifs.filter((n) => n.category === 'CUSTOMER_REFUND' || n.category === 'APPROVED_REVERSAL');
    const purRetNotifs = mgmtNotifs.filter((n) => n.category === 'PURCHASE_RETURN');

    assert(voidNotifs.length > 0 && purRetNotifs.length > 0, 'Both Void and Product Return notifications must exist');
    assert(
      voidNotifs.some((n) => n.title.includes('Voided') || n.title.includes('Partial Sale Voided')),
      'Customer void notifications must carry Sale Voided / Partial Sale Voided terminology'
    );
    assert(
      voidNotifs.every((n) => !n.title.includes('Customer Return')),
      'Legacy "Customer Return" notification title must be eliminated'
    );
    assert(
      purRetNotifs.every((n) => n.title === 'Product Return (Supplier)'),
      'Supplier return notifications must read Product Return (Supplier)'
    );
    return `Verified ${voidNotifs.length} Sale Void and ${purRetNotifs.length} Supplier Product Return notifications with strict terminology separation.`;
  });

  // Test 10: Complete Financial & 7-Family Reporting Reconciliation (BR-001, BR-002, ALL)
  runCase('RC-10', 'Trial Balance = 0, Balance Sheet = 0, P&L === Dashboard, Cash Book, Receivables, Payables & Valuation across BR-001, BR-002, ALL', () => {
    for (const scope of ['BR-001', 'BR-002', 'ALL'] as const) {
      const tb = generalLedgerReportService.getTrialBalance(scope);
      const bs = generalLedgerReportService.getBalanceSheet(scope, todayRange.endDate);
      const pnl = financialReportService.getIncomeStatement(scope, todayRange);
      const dash = dashboardMockService.getDashboardData(scope);
      const cashBook = generalLedgerReportService.getCashBook(scope, todayRange);
      const custody = paymentAccountMockService.getPhysicalCashCustodyBreakdown(scope);
      const retail = salesReportService.getRetailSummary(scope, todayRange);

      assert(tb.isBalanced && approx(tb.difference, 0), `Trial Balance out of balance for ${scope}: ${tb.difference}`);
      assert(bs.isBalanced && approx(bs.difference, 0), `Balance Sheet out of balance for ${scope}: Assets ${bs.assets.totalAssets} vs L+E ${bs.totalLiabilitiesAndEquity} (diff=${bs.difference})`);
      assert(approx(pnl.operatingProfit, dash.kpis.todayOperatingProfit), `P&L OpProfit (${pnl.operatingProfit}) != Dashboard (${dash.kpis.todayOperatingProfit}) in ${scope}`);
      assert(approx(pnl.netRetailSales, retail.netSalesBeforeTax) && approx(pnl.netRetailSales, dash.kpis.todayNetRetailSales), `Net Retail Sales mismatch in ${scope}`);
      assert(approx(cashBook.closingCash, custody.branchAvailableCash), `CashBook closing (${cashBook.closingCash}) != Custody available cash (${custody.branchAvailableCash}) in ${scope}`);
      assert(approx(bs.assets.inventoryCostValue, inventoryReportService.getValuationSummary(scope).totalCostValuation), `BS Inventory != Valuation in ${scope}`);
      assert(approx(bs.liabilities.supplierPayables, dash.kpis.totalSupplierPayables), `BS Supplier Payables != Dashboard in ${scope}`);
      assert(approx(bs.liabilities.loadVendorPayables, easyLoadReportService.getVendorPayableRows(scope).reduce((s, v) => s + v.payableBalance, 0)), `BS Vendor Payables mismatch in ${scope}`);
    }
    const prod = productMockService.getProducts().find((p) => !p.imeiTracking && inventoryStockService.getAvailableQuantity(p.id, 'BR-002') >= 1)!;
    const br2AvailStock = inventoryStockService.getAvailableQuantity(prod.id, 'BR-002');
    const br1CashierActive = salesMockService.postSale(
      {
        branchId: 'BR-002',
        branchName: 'North Plaza Branch',
        shiftId: br2Shift.id,
        customer: { name: 'Walk-in Final BR2 Check' },
        items: [
          {
            id: 'rc-br2-chk',
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku,
            quantity: 1,
            unitSalePrice: 3500,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 2500,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: br2AvailStock,
          },
        ],
        payments: [{ paymentAccountId: br2CashAcc.id, paymentMethod: 'CASH', appliedAmount: 3500 }],
      },
      { id: br2Cashier.id, fullName: br2Cashier.fullName, role: 'SALES' }
    );
    assert(br1CashierActive.createdBy === br2Cashier.id && br1CashierActive.createdByName === br2Cashier.fullName, 'BR-002 Cashier attribution mismatch');

    // Final re-check after final BR-002 post
    for (const scope of ['BR-001', 'BR-002', 'ALL'] as const) {
      const tbFinal = generalLedgerReportService.getTrialBalance(scope);
      const bsFinal = generalLedgerReportService.getBalanceSheet(scope, todayRange.endDate);
      assert(tbFinal.isBalanced && bsFinal.isBalanced, `Final check failed for ${scope}`);
    }

    const counts = {
      seedDataset: summary.datasetVersion,
      branches: branchMockService.getBranches().length,
      totalVoids: salesReportService.getCustomerVoidReportRows('ALL', todayRange).length,
      totalProductReturns: supplierReportService.getPurchaseReturnReportRows('ALL', todayRange).length,
      expensesCount: expenseMockService.getExpenses('ALL').length,
      moneyServicesCount: moneyServiceMockService.getTransactions('ALL').length,
      easyLoadCount: easyLoadMockService.getTransactions('ALL').length,
      settlementsCount: settlementMockService.getSettlements('ALL').length,
      transfersCount: accountTransferMockService.getTransfers('ALL').length + interBranchCashTransferMockService.getTransfers('ALL').length,
      supplierPaymentsCount: supplierPaymentMockService.getPaymentsByBranch('ALL').length,
      customerReceivables: customerLedgerMockService.getBranchCustomerReceivables('ALL'),
      vendorPurchases: loadVendorLedgerMockService.getPurchases('ALL').length,
    };

    return `All BR-001, BR-002, and ALL gates balanced (TB Diff=0, BS Diff=0). Metrics=${JSON.stringify(counts)}`;
  });

  console.log('\n=== SUITE 24: FINAL RELEASE-CANDIDATE ACCEPTANCE RESULTS ===');
  for (const r of results) {
    console.log(`[${r.passed ? 'PASS' : 'FAIL'}] ${r.id} - ${r.name}`);
    console.log(`       ${r.details}`);
  }
  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.length - passedCount;
  console.log(`\nFINAL RELEASE CANDIDATE SUITE: ${passedCount} / ${results.length} PASSED (${failedCount} FAILED)`);

  if (failedCount > 0) {
    process.exit(1);
  }
}

runSuite().catch((err) => {
  console.error('Suite 24 crashed:', err);
  process.exit(1);
});
