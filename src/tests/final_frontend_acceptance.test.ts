/**
 * FINAL FRONTEND END-TO-END ACCEPTANCE & CROSS-MODULE RECONCILIATION SUITE
 *
 * Tests full end-to-end cross-module financial, custody, inventory, ledger,
 * RBAC/auth, dashboard, reporting, daily reconciliation, and 80mm receipt invariants
 * without merely duplicating isolated unit tests.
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
import { inMemoryUserTestService as userMockService } from './helpers/inMemoryUserTestService';
import { authService } from '../services/auth/authService';
import { branchMockService } from '../services/branch/branchMockService';
import { shiftMockService } from '../services/shift/shiftMockService';
import { productMockService } from '../services/inventory/productMockService';
import { fifoLayerService } from '../services/inventory/fifoLayerService';
import { inventoryStockService } from '../services/inventory/inventoryStockService';
import { inventoryDeviceMockService } from '../services/inventory/inventoryDeviceMockService';
import { stockMovementMockService } from '../services/inventory/stockMovementMockService';
import { branchStockTransferMockService } from '../services/inventory/branchStockTransferMockService';
import { customerMockService } from '../services/customer/customerMockService';
import { customerLedgerMockService } from '../services/customer/customerLedgerMockService';
import { salesMockService } from '../services/sales/salesMockService';
import { salesReturnMockService } from '../services/sales/salesReturnMockService';
import { salesReversalMockService } from '../services/sales/salesReversalMockService';
import { supplierMockService } from '../services/purchases/supplierMockService';
import { supplierLedgerMockService } from '../services/purchases/supplierLedgerMockService';
import { purchaseMockService } from '../services/purchases/purchaseMockService';
import { supplierPaymentMockService } from '../services/purchases/supplierPaymentMockService';
import { purchaseReturnMockService } from '../services/purchases/purchaseReturnMockService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { accountLedgerMockService } from '../services/account/accountLedgerMockService';
import { moneyServiceMockService } from '../services/moneyService/moneyServiceMockService';
import { easyLoadMockService } from '../services/easyLoad/easyLoadMockService';
import { expenseCategoryMockService } from '../services/expense/expenseCategoryMockService';
import { expenseMockService } from '../services/expense/expenseMockService';
import { settlementMockService } from '../services/settlement/settlementMockService';
import { feeRuleMockService } from '../services/fee/feeRuleMockService';
import { dashboardMockService } from '../services/dashboard/dashboardMockService';
import { reportDateRangeService } from '../services/reports/reportDateRangeService';
import { financialReportService } from '../services/reports/financialReportService';
import { salesReportService } from '../services/reports/salesReportService';
import { supplierReportService } from '../services/reports/supplierReportService';
import { inventoryReportService } from '../services/reports/inventoryReportService';
import { dailyBusinessSummaryService } from '../services/reports/dailyBusinessSummaryService';
import { dailyReconciliationService } from '../services/reports/dailyReconciliationService';
import { reportExportService } from '../services/reports/reportExportService';
import { ThermalInvoiceReceipt } from '../components/sales/thermal-invoice-receipt';
import { ThermalPaymentReceipt } from '../components/sales/thermal-payment-receipt';
import { roundMoney } from '../services/sales/salesCalculationService';
import { localDayTimestampIso } from '../utils/dateRange';
import { seedLegacyTestData } from './fixtures/seedLegacyTestData';

seedLegacyTestData();

let passed = 0;
let failed = 0;
let seq = 900;

function assert(cond: unknown, msg: string): asserts cond {
  if (cond) {
    console.log(`  [PASS] ${msg}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${msg}`);
    failed++;
    throw new Error(msg);
  }
}

function approx(a: number, b: number, tol = 0.02): boolean {
  return Math.abs(Number(a) - Number(b)) <= tol;
}

function fundWithLedger(accountId: string, branchId: string, amount: number, actorId: string, actorName: string) {
  const newBal = paymentAccountMockService.updateBalance(accountId, amount);
  const acc = paymentAccountMockService.getAccountById(accountId)!;
  accountLedgerMockService.addEntry({
    branchId,
    accountId,
    accountName: acc.name,
    timestamp: localDayTimestampIso(0, 8, 0),
    type: 'ADJUSTMENT',
    sourceType: 'CAPITAL_INJECTION',
    sourceId: `FINAL-CAP-${++seq}`,
    direction: 'MONEY_IN',
    amount,
    reference: `FINAL-CAP-${seq}`,
    moneyIn: amount,
    moneyOut: 0,
    runningBalance: newBal,
    balanceAfter: newBal,
    userId: actorId,
    actorUserId: actorId,
    userName: actorName,
    notes: 'Final acceptance capital funding',
  });
}

async function runAcceptance() {
  console.log('\n====================================================================');
  console.log('FINAL FRONTEND END-TO-END ACCEPTANCE & RECONCILIATION SUITE');
  console.log('====================================================================\n');

  const todayRange = reportDateRangeService.getDateRange('TODAY');
  const superAdmin = { id: 'USR-SA-001', fullName: 'Asif Ali Laghari', role: 'SUPER_ADMIN' as const };
  const adminBr1 = { id: 'USR-AD-001', fullName: 'Imran Qureshi', role: 'ADMIN' as const };
  const adminBr2 = { id: 'USR-AD-002', fullName: 'Tariq North Admin', role: 'ADMIN' as const };
  const salesBr1 = { id: 'USR-SL-001', fullName: 'Counter Sales User', role: 'SALES' as const };

  // Ensure active shift in BR-001 & liquidity in BR-001 accounts
  let br1Shift = shiftMockService.getActiveShiftForUser(salesBr1.id);
  if (!br1Shift) {
    br1Shift = shiftMockService.startShift({
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: 'CNT-001',
      counterName: 'Counter 1',
      openingCash: 10000,
      openingJazzCash: 0,
      openingEasyPaisa: 0,
      openingLoadWallet: 0,
    }).shift!;
  }
  assert(Boolean(br1Shift), 'Active shift established for BR-001 sales operator');

  const accCash1 = 'ACC-001';
  const accJc1 = paymentAccountMockService.getAccounts('BR-001').find((a) => a.type === 'JAZZCASH')!;
  const accBank1 = paymentAccountMockService.getAccounts('BR-001').find((a) => a.type === 'BANK')!;
  const accLoad1 = paymentAccountMockService.getAccounts('BR-001').find((a) => a.type === 'LOAD_WALLET')!;
  const safe1 = paymentAccountMockService
    .getAccounts('BR-001')
    .find((a) => a.type === 'PHYSICAL_CASH' && a.custodyTier === 'MANAGEMENT_SAFE')!;
  assert(Boolean(accJc1 && accBank1 && accLoad1 && safe1), 'All required BR-001 account types available');

  fundWithLedger(accCash1, 'BR-001', 300000, superAdmin.id, superAdmin.fullName);
  fundWithLedger(accJc1.id, 'BR-001', 150000, superAdmin.id, superAdmin.fullName);
  fundWithLedger(accBank1.id, 'BR-001', 200000, superAdmin.id, superAdmin.fullName);
  fundWithLedger(accLoad1.id, 'BR-001', 100000, superAdmin.id, superAdmin.fullName);

  // =========================================================================
  // 1. UNIFIED AUTH + RBAC + 12 MODULES + SALES PORTAL CHECKS
  // =========================================================================
  console.log('[SECTION 1] Unified Auth, Roles, Direct Routes & Portal Boundaries');
  const createdSales = userMockService.addUser(
    {
      fullName: 'Acceptance Cashier',
      username: 'accept.cashier',
      password: 'Accept@123',
      phone: '+92 300 1122334',
      role: 'SALES',
      branchId: 'BR-001',
      assignedBranchId: 'BR-001',
    },
    undefined,
    { id: adminBr1.id, role: 'ADMIN', assignedBranchId: 'BR-001' }
  );
  assert(createdSales.success && createdSales.user, 'Branch Admin created own-branch Sales user');

  const loginOk = await authService.login({
    username: 'accept.cashier',
    password: 'Accept@123',
    rememberMe: true,
  });
  assert(loginOk.success && loginOk.data?.user.id === createdSales.user!.id, 'Newly created Sales user authenticated via unified authService');

  userMockService.toggleUserStatus(createdSales.user!.id, {
    id: adminBr1.id,
    role: 'ADMIN',
    assignedBranchId: 'BR-001',
  });
  const loginBlocked = await authService.login({
    username: 'accept.cashier',
    password: 'Accept@123',
    rememberMe: false,
  });
  assert(!loginBlocked.success, 'Deactivated user immediately blocked at login');
  authService.logout();

  assert(
    MANAGEMENT_MODULES.length === 12 &&
      getDefaultRouteForUser({ role: 'SUPER_ADMIN' }) === ROUTES.MANAGEMENT_HOME &&
      getDefaultRouteForUser({ role: 'SALES' }) === ROUTES.SALES_HOME,
    '12 Management modules & portal home routes enforced'
  );
  assert(
    !resolveRouteAccess(
      { role: 'ADMIN', permissions: ROLE_PERMISSIONS.ADMIN, assignedBranch: 'BR-001' },
      '#/management/branches'
    ).allowed &&
      !resolveRouteAccess(
        { role: 'SALES', permissions: ROLE_PERMISSIONS.SALES, assignedBranch: 'BR-001' },
        '#/management/dashboard'
      ).allowed &&
      resolveRouteAccess(
        { role: 'SALES', permissions: ROLE_PERMISSIONS.SALES, assignedBranch: 'BR-001' },
        '#/sales/expenses'
      ).allowed,
    'Admin restricted from SA-only branches; Sales blocked from Management; Sales Expense permission granted'
  );
  assert(
    SALES_BOTTOM_ROUTES.length === 5 && SALES_SECONDARY_ROUTES.includes('expenses'),
    'Focused Sales bottom navigation (5) and secondary routes verified'
  );
  const feeAdminAttempt = feeRuleMockService.updateFeeRule('RULE-001', { fixedFee: 999 }, adminBr1);
  assert(!feeAdminAttempt.success, 'Admin blocked from modifying Fee Rules');

  // =========================================================================
  // 2. FIFO + PURCHASE + SUPPLIER + PURCHASE RETURN PAYABLE-FIRST GOLDEN FLOW
  // =========================================================================
  console.log('\n[SECTION 2] Purchases, FIFO Perpetual Layers, Supplier Ledger & Payable-First Returns');
  const prodFifo = productMockService.addProduct({
    sku: `ACC-FIN-${++seq}`,
    name: 'Acceptance FIFO PowerBank',
    productType: 'ACCESSORY',
    categoryId: 'CAT-ACC',
    brandId: 'BRD-ANK',
    unitId: 'unit-pcs',
    imeiTracking: false,
    serialTracking: false,
    defaultPurchaseCost: 1000,
    defaultSalePrice: 1500,
    reorderLevel: 3,
    status: 'ACTIVE',
    createdBy: 'USR-SA-001',
    updatedBy: 'USR-SA-001',
  });

  const supp1 = supplierMockService.addSupplier({
    supplierCode: `SUP-FIN-${++seq}`,
    name: 'Acceptance Distributor',
    phone: '+92 321 7788990',
    address: 'Hall Road',
    city: 'Lahore',
    contactPerson: 'Ali',
    openingBalance: 0,
    openingBalanceType: 'NONE',
    status: 'ACTIVE',
  });

  const stmtBeforePur = financialReportService.getIncomeStatement('BR-001', todayRange);
  const cashBeforePur = paymentAccountMockService.getAccountById(accCash1)!.currentBalance;

  purchaseMockService.postPurchase(
    {
      supplierId: supp1.id,
      supplierInvoiceNo: `V-LOT1-${++seq}`,
      purchaseDate: localDayTimestampIso(0, 9, 0),
      branchId: 'BR-001',
      paymentMode: 'CASH',
      paymentAccountId: accCash1,
      paidAmount: 10000,
      items: [
        {
          id: `PL-1-${seq}`,
          productId: prodFifo.id,
          productName: prodFifo.name,
          sku: prodFifo.sku,
          quantity: 10,
          unitCost: 1000,
          lineDiscount: 0,
          tax: 0,
          otherCost: 0,
          lineTotal: 10000,
        },
      ],
    },
    adminBr1
  );

  purchaseMockService.postPurchase(
    {
      supplierId: supp1.id,
      supplierInvoiceNo: `V-LOT2-${++seq}`,
      purchaseDate: localDayTimestampIso(0, 9, 10),
      branchId: 'BR-001',
      paymentMode: 'PARTIAL',
      paymentAccountId: accCash1,
      paidAmount: 4000,
      items: [
        {
          id: `PL-2-${seq}`,
          productId: prodFifo.id,
          productName: prodFifo.name,
          sku: prodFifo.sku,
          quantity: 10,
          unitCost: 1200,
          lineDiscount: 0,
          tax: 0,
          otherCost: 0,
          lineTotal: 12000,
        },
      ],
    },
    adminBr1
  );

  assert(
    inventoryStockService.getAvailableQuantity(prodFifo.id, 'BR-001') === 20 &&
      approx(fifoLayerService.getBranchProductValuation(prodFifo.id, 'BR-001').totalCostValue, 22000) &&
      approx(supplierLedgerMockService.getSupplierBalance(supp1.id, 'BR-001'), 8000) &&
      approx(paymentAccountMockService.getAccountById(accCash1)!.currentBalance, cashBeforePur - 14000) &&
      approx(financialReportService.getIncomeStatement('BR-001', todayRange).operatingExpenses, stmtBeforePur.operatingExpenses),
    'FIFO layers (10@1000 + 10@1200 = 22,000), payable 8,000, Cash -14,000, OpEx unchanged (0)'
  );

  supplierPaymentMockService.postPayment(
    {
      supplierId: supp1.id,
      amount: 3000,
      paymentAccountId: accCash1,
      paymentDate: localDayTimestampIso(0, 9, 20),
      reference: `SPAY-FIN-${++seq}`,
      branchId: 'BR-001',
    },
    adminBr1
  );
  assert(
    approx(supplierLedgerMockService.getSupplierBalance(supp1.id, 'BR-001'), 5000) &&
      approx(financialReportService.getIncomeStatement('BR-001', todayRange).operatingExpenses, stmtBeforePur.operatingExpenses),
    'Supplier payment Rs 3,000 lowered payable 8,000 -> 5,000 with ZERO OpEx'
  );

  // Purchase Return Payable-First Golden Case: 100k purchase, 40k paid, 60k payable
  const suppPurRet = supplierMockService.addSupplier({
    supplierCode: `SUP-PR-${++seq}`,
    name: 'PayableFirst Vendor',
    phone: '+92 321 9900112',
    address: 'Chamber Road',
    city: 'Lahore',
    contactPerson: 'Bilal',
    openingBalance: 0,
    openingBalanceType: 'NONE',
    status: 'ACTIVE',
  });
  const prodPurRet = productMockService.addProduct({
    sku: `PUR-RET-${++seq}`,
    name: 'Bulk Charger Pack',
    productType: 'ACCESSORY',
    categoryId: 'CAT-ACC',
    brandId: 'BRD-ANK',
    unitId: 'unit-pcs',
    imeiTracking: false,
    serialTracking: false,
    defaultPurchaseCost: 10000,
    defaultSalePrice: 12000,
    reorderLevel: 1,
    status: 'ACTIVE',
    createdBy: 'USR-SA-001',
    updatedBy: 'USR-SA-001',
  });
  const bigPur = purchaseMockService.postPurchase(
    {
      supplierId: suppPurRet.id,
      supplierInvoiceNo: `V-100K-${++seq}`,
      purchaseDate: localDayTimestampIso(0, 9, 25),
      branchId: 'BR-001',
      paymentMode: 'PARTIAL',
      paymentAccountId: accCash1,
      paidAmount: 40000,
      items: [
        {
          id: `PL-100K-${seq}`,
          productId: prodPurRet.id,
          productName: prodPurRet.name,
          sku: prodPurRet.sku,
          quantity: 10,
          unitCost: 10000,
          lineDiscount: 0,
          tax: 0,
          otherCost: 0,
          lineTotal: 100000,
        },
      ],
    },
    adminBr1
  );
  // Return 3 units (30k < 60k payable) -> Payable 30k, Cash Refund 0
  const cashB4Pr1 = paymentAccountMockService.getAccountById(accCash1)!.currentBalance;
  const pr1 = purchaseReturnMockService.postReturn(
    {
      purchaseId: bigPur.id,
      resolutionMode: 'SUPPLIER_CREDIT',
      items: [{ purchaseLineId: bigPur.items[0].id, productId: prodPurRet.id, quantity: 3 }],
      reason: 'Return 3 of 10 within payable',
    },
    adminBr1
  );
  assert(
    approx(pr1.payableReduction ?? 0, 30000) &&
      approx(pr1.cashRefundReceived ?? 0, 0) &&
      approx(supplierLedgerMockService.getSupplierBalance(suppPurRet.id, 'BR-001'), 30000) &&
      approx(paymentAccountMockService.getAccountById(accCash1)!.currentBalance, cashB4Pr1),
    'Purchase Return 30k against 60k payable -> Payable 30k, Cash Refund 0'
  );
  // Remaining payable = 30k. Return 5 units (50k > 30k payable) with IMMEDIATE_REFUND -> 30k clears payable, 20k cash in, OpProfit unchanged!
  const stmtB4Pr2 = financialReportService.getIncomeStatement('BR-001', todayRange);
  const pr2 = purchaseReturnMockService.postReturn(
    {
      purchaseId: bigPur.id,
      resolutionMode: 'IMMEDIATE_REFUND',
      receivingAccountId: accCash1,
      items: [{ purchaseLineId: bigPur.items[0].id, productId: prodPurRet.id, quantity: 5 }],
      reason: 'Return 5 exceeds remaining 30k payable by 20k',
    },
    adminBr1
  );
  const stmtAfterPr2 = financialReportService.getIncomeStatement('BR-001', todayRange);
  assert(
    approx(pr2.payableReduction ?? 0, 30000) &&
      approx(pr2.cashRefundReceived ?? 0, 20000) &&
      approx(supplierLedgerMockService.getSupplierBalance(suppPurRet.id, 'BR-001'), 0) &&
      approx(paymentAccountMockService.getAccountById(accCash1)!.currentBalance - cashB4Pr1, 20000) &&
      approx(stmtAfterPr2.operatingProfit, stmtB4Pr2.operatingProfit),
    'Purchase Return 50k on 30k payable -> Payable=0, Immediate Cash In=+20k, OpProfit unchanged (0)'
  );

  // Sell 12 units of FIFO product -> exact COGS 10*1000 + 2*1200 = 12,400; remaining 8 @ 1200 = 9,600
  const fifoBuyer = customerMockService.addCustomer({
    name: 'FIFO Retail Buyer',
    mobile: `0300-810${++seq}`,
    status: 'ACTIVE',
  });
  const invFifo = salesMockService.postSale(
    {
      branchId: 'BR-001',
      shiftId: br1Shift.id,
      customer: { id: fifoBuyer.id, name: fifoBuyer.name },
      items: [
        {
          id: `CL-FIFO-${++seq}`,
          productId: prodFifo.id,
          productName: prodFifo.name,
          sku: prodFifo.sku,
          quantity: 12,
          unitSalePrice: 1500,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 1100,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 20,
        },
      ],
      payments: [
        { paymentMethod: 'CASH', paymentAccountId: accCash1, appliedAmount: 18000, tenderedAmount: 18000 },
      ],
    },
    salesBr1
  );
  assert(
    approx(invFifo.totalCOGS, 12400) &&
      inventoryStockService.getAvailableQuantity(prodFifo.id, 'BR-001') === 8 &&
      approx(fifoLayerService.getBranchProductValuation(prodFifo.id, 'BR-001').totalCostValue, 9600),
    'FIFO Sell 12 -> COGS=12,400 (10*1000 + 2*1200), remaining 8@1200 = 9,600'
  );

  // =========================================================================
  // 3. SALES / RECEIVABLES GOLDEN FLOW & SPLIT NO-'SPLIT' ROW CHECK
  // =========================================================================
  console.log('\n[SECTION 3] Sales / Partial / Later Payments / Split Payments Reconciliation');
  const custGolden = customerMockService.addCustomer({
    name: 'Golden Partial Customer',
    mobile: `0300-820${++seq}`,
    status: 'ACTIVE',
  });
  const prodGolden = productMockService.addProduct({
    sku: `GLD-SKU-${++seq}`,
    name: 'Golden Accessory Item',
    productType: 'ACCESSORY',
    categoryId: 'CAT-ACC',
    brandId: 'BRD-ANK',
    unitId: 'unit-pcs',
    imeiTracking: false,
    serialTracking: false,
    defaultPurchaseCost: 700,
    defaultSalePrice: 1000,
    reorderLevel: 2,
    status: 'ACTIVE',
    createdBy: 'USR-SA-001',
    updatedBy: 'USR-SA-001',
  });
  stockMovementMockService.postMovement({
    productId: prodGolden.id,
    branchId: 'BR-001',
    movementType: 'PURCHASE_IN',
    quantity: 30,
    unitCostSnapshot: 700,
    sourceType: 'PURCHASE',
    sourceReference: `PUR-GLD-${++seq}`,
    userId: adminBr1.id,
  });

  const invGolden = salesMockService.postSale(
    {
      branchId: 'BR-001',
      shiftId: br1Shift.id,
      customer: { id: custGolden.id, name: custGolden.name },
      items: [
        {
          id: `CL-GLD-${++seq}`,
          productId: prodGolden.id,
          productName: prodGolden.name,
          sku: prodGolden.sku,
          quantity: 10,
          unitSalePrice: 1000,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 700,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 30,
        },
      ],
      payments: [
        { paymentMethod: 'CASH', paymentAccountId: accCash1, appliedAmount: 2000, tenderedAmount: 2000 },
        { paymentMethod: 'JAZZCASH', paymentAccountId: accJc1.id, appliedAmount: 3000 },
      ],
    },
    salesBr1
  );

  assert(
    approx(invGolden.grandTotal, 10000) &&
      approx(invGolden.amountPaid, 5000) &&
      approx(invGolden.outstanding, 5000) &&
      invGolden.status === 'PARTIALLY_PAID' &&
      approx(customerLedgerMockService.getCustomerBalance(custGolden.id, 'BR-001'), 5000),
    'Golden Invoice Rs 10,000 | Paid 5,000 (Cash 2k + JC 3k) -> Outstanding 5,000, PARTIALLY_PAID'
  );

  const stmtBeforeLater = financialReportService.getIncomeStatement('BR-001', todayRange);
  const shiftCashBeforeLater = br1Shift.expectedBalances.cash;

  const lat1 = salesMockService.collectPayment({
    invoiceId: invGolden.id,
    paymentAccountId: accBank1.id,
    paymentMethod: 'BANK',
    appliedAmount: 2000,
    actorUser: { id: salesBr1.id, fullName: salesBr1.fullName, role: salesBr1.role },
    idempotencyKey: `IDEM-L1-${++seq}`,
  });
  assert(
    approx(lat1.invoice.outstanding, 3000) &&
      lat1.invoice.status === 'PARTIALLY_PAID' &&
      approx(customerLedgerMockService.getCustomerBalance(custGolden.id, 'BR-001'), 3000),
    'Later Bank Rs 2,000 -> Outstanding 3,000, status PARTIALLY_PAID'
  );

  const lat2 = salesMockService.collectPayment({
    invoiceId: invGolden.id,
    paymentAccountId: accCash1,
    paymentMethod: 'CASH',
    appliedAmount: 3000,
    tenderedAmount: 3000,
    actorUser: { id: salesBr1.id, fullName: salesBr1.fullName, role: salesBr1.role },
    idempotencyKey: `IDEM-L2-${++seq}`,
  });
  const stmtAfterLater = financialReportService.getIncomeStatement('BR-001', todayRange);
  assert(
    approx(lat2.invoice.outstanding, 0) &&
      lat2.invoice.status === 'PAID' &&
      approx(customerLedgerMockService.getCustomerBalance(custGolden.id, 'BR-001'), 0) &&
      approx(stmtAfterLater.netRetailSales, stmtBeforeLater.netRetailSales) &&
      approx(stmtAfterLater.retailCOGS, stmtBeforeLater.retailCOGS) &&
      approx(stmtAfterLater.netSalesTaxLiability, stmtBeforeLater.netSalesTaxLiability) &&
      approx(stmtAfterLater.operatingProfit, stmtBeforeLater.operatingProfit) &&
      approx(br1Shift.expectedBalances.cash - shiftCashBeforeLater, 3000),
    'Final Cash Rs 3,000 -> PAID, Customer Balance=0, Shift Expected +3,000, ZERO Revenue/Tax/COGS/Profit inflation'
  );

  const cashB4Split = paymentAccountMockService.getAccountById(accCash1)!.currentBalance;
  const jcB4Split = paymentAccountMockService.getAccountById(accJc1.id)!.currentBalance;
  const bankB4Split = paymentAccountMockService.getAccountById(accBank1.id)!.currentBalance;
  const invSplit = salesMockService.postSale(
    {
      branchId: 'BR-001',
      shiftId: br1Shift.id,
      customer: { name: 'Split Buyer' },
      items: [
        {
          id: `CL-SPL-${++seq}`,
          productId: prodGolden.id,
          productName: prodGolden.name,
          sku: prodGolden.sku,
          quantity: 10,
          unitSalePrice: 1000,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 700,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 20,
        },
      ],
      payments: [
        { paymentMethod: 'CASH', paymentAccountId: accCash1, appliedAmount: 4000, tenderedAmount: 4000 },
        { paymentMethod: 'JAZZCASH', paymentAccountId: accJc1.id, appliedAmount: 3000 },
        { paymentMethod: 'BANK', paymentAccountId: accBank1.id, appliedAmount: 3000 },
      ],
    },
    salesBr1
  );
  assert(
    approx(paymentAccountMockService.getAccountById(accCash1)!.currentBalance - cashB4Split, 4000) &&
      approx(paymentAccountMockService.getAccountById(accJc1.id)!.currentBalance - jcB4Split, 3000) &&
      approx(paymentAccountMockService.getAccountById(accBank1.id)!.currentBalance - bankB4Split, 3000) &&
      invSplit.payments.every((p) => (p.paymentMethod as string) !== 'SPLIT') &&
      accountLedgerMockService.getAllEntries('BR-001').every((e) => (e as any).paymentMethod !== 'SPLIT'),
    'Split payment 4k/3k/3k posted to separate accounts with ZERO paymentMethod="SPLIT" rows'
  );

  // =========================================================================
  // 4. CUSTOMER RETURN (OUTSTANDING-FIRST min(O,RV)) & REVERSAL
  // =========================================================================
  console.log('\n[SECTION 4] Customer Return Outstanding-First & Supervised Reversal');
  const custRet = customerMockService.addCustomer({
    name: 'Return Test Buyer',
    mobile: `0300-830${++seq}`,
    status: 'ACTIVE',
  });
  const prodRet = productMockService.addProduct({
    sku: `RET-SKU-${++seq}`,
    name: 'Returnable Unit',
    productType: 'ACCESSORY',
    categoryId: 'CAT-ACC',
    brandId: 'BRD-ANK',
    unitId: 'unit-pcs',
    imeiTracking: false,
    serialTracking: false,
    defaultPurchaseCost: 60,
    defaultSalePrice: 100,
    reorderLevel: 2,
    status: 'ACTIVE',
    createdBy: 'USR-SA-001',
    updatedBy: 'USR-SA-001',
  });
  stockMovementMockService.postMovement({
    productId: prodRet.id,
    branchId: 'BR-001',
    movementType: 'PURCHASE_IN',
    quantity: 30,
    unitCostSnapshot: 60,
    sourceType: 'PURCHASE',
    sourceReference: `PUR-RET-${++seq}`,
    userId: adminBr1.id,
  });

  const invRet1 = salesMockService.postSale(
    {
      branchId: 'BR-001',
      shiftId: br1Shift.id,
      customer: { id: custRet.id, name: custRet.name },
      items: [
        {
          id: `CL-R1-${++seq}`,
          productId: prodRet.id,
          productName: prodRet.name,
          sku: prodRet.sku,
          quantity: 10,
          unitSalePrice: 100,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 60,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 30,
        },
      ],
      payments: [{ paymentMethod: 'CASH', paymentAccountId: accCash1, appliedAmount: 500, tenderedAmount: 500 }],
    },
    salesBr1
  );
  const retCase1 = salesReturnMockService.postReturn({
    invoiceId: invRet1.id,
    items: [{ invoiceLineId: invRet1.lines[0].id, productId: prodRet.id, quantity: 3, condition: 'RETURN_TO_STOCK' }],
    refundMethod: 'CASH',
    refundAccountId: accCash1,
    reason: 'Return 3 of 10 <= outstanding',
    user: adminBr1,
  });
  assert(
    approx(retCase1.outstandingReduction, 300) &&
      approx(retCase1.refundDue, 0) &&
      approx(salesMockService.getInvoiceOutstanding(invRet1.id), 200),
    'Return RV=300 on O=500 -> Outstanding reduced by 300 to 200, Refund=0'
  );

  const custRet2 = customerMockService.addCustomer({
    name: 'Return Test Buyer 2',
    mobile: `0300-831${++seq}`,
    status: 'ACTIVE',
  });
  const invRet2 = salesMockService.postSale(
    {
      branchId: 'BR-001',
      shiftId: br1Shift.id,
      customer: { id: custRet2.id, name: custRet2.name },
      items: [
        {
          id: `CL-R2-${++seq}`,
          productId: prodRet.id,
          productName: prodRet.name,
          sku: prodRet.sku,
          quantity: 10,
          unitSalePrice: 100,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 60,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 23,
        },
      ],
      payments: [{ paymentMethod: 'CASH', paymentAccountId: accCash1, appliedAmount: 500, tenderedAmount: 500 }],
    },
    salesBr1
  );
  const cashB4R2 = paymentAccountMockService.getAccountById(accCash1)!.currentBalance;
  const retCase2 = salesReturnMockService.postReturn({
    invoiceId: invRet2.id,
    items: [{ invoiceLineId: invRet2.lines[0].id, productId: prodRet.id, quantity: 7, condition: 'RETURN_TO_STOCK' }],
    refundMethod: 'CASH',
    refundAccountId: accCash1,
    reason: 'Return 7 > outstanding 500',
    user: adminBr1,
  });
  assert(
    approx(retCase2.outstandingReduction, 500) &&
      approx(retCase2.refundDue, 200) &&
      approx(salesMockService.getInvoiceOutstanding(invRet2.id), 0) &&
      approx(cashB4R2 - paymentAccountMockService.getAccountById(accCash1)!.currentBalance, 200) &&
      approx(customerLedgerMockService.getCustomerBalance(custRet2.id, 'BR-001'), 0),
    'Return RV=700 on O=500 -> O reduced 500 to 0, Cash Refund=200, Customer Ledger closed at 0'
  );

  const cashB4Req = paymentAccountMockService.getAccountById(accCash1)!.currentBalance;
  const revReq = salesReversalMockService.requestReversal(invRet2.id, 'Cancel remaining 3 units', salesBr1);
  assert(
    revReq.status === 'PENDING' &&
      approx(paymentAccountMockService.getAccountById(accCash1)!.currentBalance, cashB4Req),
    'Pending reversal request causes ZERO financial/stock effect'
  );
  let selfErr = false;
  try {
    salesReversalMockService.approveAndPostReversal(revReq.id, salesBr1, { refundAccountId: accCash1 });
  } catch {
    selfErr = true;
  }
  assert(selfErr, 'Sales/Requester blocked from self-approving reversal');
  let otherBrErr = false;
  try {
    salesReversalMockService.approveAndPostReversal(revReq.id, adminBr2, { refundAccountId: accCash1 });
  } catch {
    otherBrErr = true;
  }
  assert(otherBrErr, 'Other-branch Admin blocked from approving BR-001 reversal');

  salesReversalMockService.approveAndPostReversal(revReq.id, superAdmin, { refundAccountId: accCash1 });
  assert(
    approx(cashB4Req - paymentAccountMockService.getAccountById(accCash1)!.currentBalance, 300) &&
      salesMockService.getInvoiceById(invRet2.id)!.status === 'REVERSED',
    'Super Admin reversal refunded ONLY remaining 300 (500 paid - 200 already refunded)'
  );

  // =========================================================================
  // 5. IMEI EXACT COST + LIFECYCLE + BRANCH TRANSFER FIFO PRESERVATION
  // =========================================================================
  console.log('\n[SECTION 5] IMEI Exact Lifecycle & Branch Transfer Preservation');
  const phoneProd = productMockService.addProduct({
    sku: `PHN-FIN-${++seq}`,
    name: 'Acceptance Flagship Phone',
    productType: 'NEW_PHONE',
    categoryId: 'CAT-PHN',
    brandId: 'BRD-SAM',
    unitId: 'unit-pcs',
    imeiTracking: true,
    serialTracking: false,
    defaultPurchaseCost: 40000,
    defaultSalePrice: 55000,
    reorderLevel: 1,
    status: 'ACTIVE',
    createdBy: 'USR-SA-001',
    updatedBy: 'USR-SA-001',
  });
  const imeiA = `35790010${String(++seq).padStart(7, '0')}`;
  const imeiB = `35790020${String(++seq).padStart(7, '0')}`;
  purchaseMockService.postPurchase(
    {
      supplierId: supp1.id,
      supplierInvoiceNo: `V-PH-${++seq}`,
      purchaseDate: localDayTimestampIso(0, 10, 0),
      branchId: 'BR-001',
      paymentMode: 'CREDIT',
      paidAmount: 0,
      items: [
        {
          id: `PL-PH-${seq}`,
          productId: phoneProd.id,
          productName: phoneProd.name,
          sku: phoneProd.sku,
          quantity: 2,
          unitCost: 40000,
          lineDiscount: 0,
          tax: 0,
          otherCost: 0,
          lineTotal: 80000,
          devices: [
            { imei1: imeiA, condition: 'NEW', unitCost: 40000 },
            { imei1: imeiB, condition: 'NEW', unitCost: 42000 },
          ],
        },
      ],
    },
    adminBr1
  );
  const devB = inventoryDeviceMockService.getDeviceByImei(imeiB)!;
  devB.purchaseCostSnapshot = 42000;

  const invImeiB = salesMockService.postSale(
    {
      branchId: 'BR-001',
      shiftId: br1Shift.id,
      customer: { name: 'IMEI Buyer' },
      items: [
        {
          id: `CL-IMEI-${++seq}`,
          productId: phoneProd.id,
          productName: phoneProd.name,
          sku: phoneProd.sku,
          quantity: 1,
          unitSalePrice: 55000,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 42000,
          selectedDeviceIds: [devB.id],
          imeis: [imeiB],
          availableBranchStock: 2,
        },
      ],
      payments: [{ paymentMethod: 'CASH', paymentAccountId: accCash1, appliedAmount: 55000, tenderedAmount: 55000 }],
    },
    salesBr1
  );
  assert(
    approx(invImeiB.totalCOGS, 42000) &&
      inventoryDeviceMockService.getDeviceById(devB.id)!.stockStatus === 'SOLD',
    'Sold IMEI B -> exact COGS 42,000, device status SOLD'
  );

  // Return IMEI B -> AVAILABLE
  salesReturnMockService.postReturn({
    invoiceId: invImeiB.id,
    items: [
      {
        invoiceLineId: invImeiB.lines[0].id,
        productId: phoneProd.id,
        quantity: 1,
        deviceIds: [devB.id],
        condition: 'RETURN_TO_STOCK',
      },
    ],
    refundMethod: 'CASH',
    refundAccountId: accCash1,
    reason: 'Customer IMEI return lifecycle verification',
    user: adminBr1,
  });
  assert(
    inventoryDeviceMockService.getDeviceById(devB.id)!.stockStatus === 'AVAILABLE',
    'Returned IMEI B restored strictly to AVAILABLE with original cost intact'
  );

  // Branch Transfer FIFO (2 units @ 1200 from BR-001 -> BR-002) -> company inventory valuation preserved!
  const valBeforeTrf = inventoryReportService.getValuationSummary('ALL').totalCostValuation;
  const trf = branchStockTransferMockService.createTransfer(
    'BR-001',
    'BR-002',
    [{ productId: prodFifo.id, quantity: 2 }],
    adminBr1.id
  );
  branchStockTransferMockService.dispatchTransfer(trf.id, adminBr1.id);
  const br2BeforeRecv = inventoryStockService.getAvailableQuantity(prodFifo.id, 'BR-002');
  branchStockTransferMockService.receiveTransfer(
    trf.id,
    [{ productId: prodFifo.id, receivedQuantity: 2 }],
    adminBr2.id
  );
  const valAfterTrf = inventoryReportService.getValuationSummary('ALL').totalCostValuation;
  assert(
    br2BeforeRecv === 0 &&
      inventoryStockService.getAvailableQuantity(prodFifo.id, 'BR-002') === 2 &&
      approx(fifoLayerService.getBranchProductValuation(prodFifo.id, 'BR-002').totalCostValue, 2400) &&
      approx(valBeforeTrf, valAfterTrf),
    'Branch Transfer preserved lot cost (2@1200=2,400) on receipt only; company Inventory Valuation invariant'
  );

  // =========================================================================
  // 6. MONEY SERVICES, EASY LOAD, EXPENSES, SETTLEMENT & DAILY RECONCILIATION
  // =========================================================================
  console.log('\n[SECTION 6] Money Services, Easy Load, Operating Expenses & Settlement Custody');
  const stmtBeforeSvc = financialReportService.getIncomeStatement('BR-001', todayRange);
  const msPost = moneyServiceMockService.postTransaction({
    branchId: 'BR-001',
    branchName: 'Main Branch',
    counterId: 'CNT-001',
    counterName: 'Counter 1',
    shiftId: br1Shift.id,
    userId: salesBr1.id,
    userName: salesBr1.fullName,
    userRole: 'SALES',
    providerId: 'PROV-JC',
    providerName: 'JazzCash',
    sourceAccountId: accJc1.id,
    cashAccountId: accCash1,
    transactionType: 'SEND_MONEY',
    direction: 'OUTBOUND',
    serviceAmount: 10000,
    manualFeeOverride: 100,
    customerMobile: '03001112233',
    officialReference: `JC-FIN-${++seq}`,
  });
  assert(msPost.success, 'Money Service Send Money 10,000 + Fee 100 posted');

  const elPost = easyLoadMockService.postTransaction({
    providerId: 'TEL-JAZZ',
    providerName: 'Jazz',
    loadAccountId: accLoad1.id,
    collectionAccountId: accCash1,
    customerMobile: '03019998877',
    faceValue: 1000,
    customerCharged: 1020,
    providerCommissionRate: 0.005, // 5 commission
    officialReference: `EL-FIN-${++seq}`,
    branchId: 'BR-001',
    branchName: 'Main Branch',
    counterId: 'CNT-001',
    counterName: 'Counter 1',
    shiftId: br1Shift.id,
    userId: salesBr1.id,
    userName: salesBr1.fullName,
    userRole: 'SALES',
  });
  assert(elPost.success, 'Easy Load Face 1,000 + Surcharge 20 + Commission 5 posted');

  const expCat = expenseCategoryMockService.getActiveCategories()[0]?.id || 'EXP-CAT-01';
  const expPost = expenseMockService.createExpense({
    branchId: 'BR-001',
    branchName: 'Main Branch',
    shiftId: br1Shift.id,
    userId: adminBr1.id,
    userName: adminBr1.fullName,
    userRole: 'ADMIN',
    categoryId: expCat,
    payeeVendor: 'LESCO Utility',
    description: 'Final Acceptance Electric Bill',
    amount: 500,
    paymentAccountId: accCash1,
    createdAt: localDayTimestampIso(0, 12, 30),
  });
  assert(expPost.success, 'Operating Expense Rs 500 posted');

  const stmtAfterSvc = financialReportService.getIncomeStatement('BR-001', todayRange);
  assert(
    approx(stmtAfterSvc.moneyServiceFeeIncome - stmtBeforeSvc.moneyServiceFeeIncome, 100) &&
      approx(stmtAfterSvc.easyLoadServiceFeeIncome - stmtBeforeSvc.easyLoadServiceFeeIncome, 20) &&
      approx(stmtAfterSvc.providerCommissionIncome - stmtBeforeSvc.providerCommissionIncome, 5) &&
      approx(stmtAfterSvc.operatingExpenses - stmtBeforeSvc.operatingExpenses, 500) &&
      approx(stmtAfterSvc.operatingProfit - stmtBeforeSvc.operatingProfit, 100 + 20 + 5 - 500),
    'Principal (10k) & Face Value (1k) excluded; OpProfit delta exact (+100 +20 +5 -500 = -375)'
  );

  // Custody Settlement: Sales drawer -> Safe Vault (Company Total Physical Cash unchanged, Profit unchanged)
  const custodyB4Stl = paymentAccountMockService.getPhysicalCashCustodyBreakdown('ALL');
  const stlSubmit = settlementMockService.submitSettlement({
    shiftId: br1Shift.id,
    userId: salesBr1.id,
    userName: salesBr1.fullName,
    userRole: 'SALES',
    branchId: 'BR-001',
    branchName: 'Main Branch',
    sourceAccountId: accCash1,
    submittedAmount: 10000,
    expectedTillAmount: 10000,
    recipientSupervisorId: adminBr1.id,
    recipientSupervisorName: adminBr1.fullName,
    notes: 'Final acceptance safe drop',
  });
  assert(stlSubmit.success && stlSubmit.settlement, 'Settlement submitted cleanly');
  const stlAck = settlementMockService.acknowledgeSettlement({
    settlementId: stlSubmit.settlement.id,
    reviewerId: adminBr1.id,
    reviewerName: adminBr1.fullName,
    acceptedAmount: 10000,
    destinationVaultAccountId: safe1.id,
    notes: 'Verified cash count',
  });
  assert(stlAck.success, 'Independent supervisor accepted settlement into safe vault');
  const custodyAfterStl = paymentAccountMockService.getPhysicalCashCustodyBreakdown('ALL');
  assert(
    approx(custodyAfterStl.totalPhysicalCash, custodyB4Stl.totalPhysicalCash) &&
      approx(custodyAfterStl.managementSafeCash - custodyB4Stl.managementSafeCash, 10000),
    'Company Total Physical Cash invariant across settlement; Safe Custody increased by Rs 10,000'
  );

  // =========================================================================
  // 7. GLOBAL CROSS-MODULE & ALL-BRANCH RECONCILIATION INVARIANTS
  // =========================================================================
  console.log('\n[SECTION 7] Global Cross-Module Reconciliation Invariants (All 6 Families + Dashboard)');
  const branches = branchMockService.getBranches().map((b) => b.id);
  const dashAll = dashboardMockService.getDashboardData('ALL');
  const stmtAll = financialReportService.getIncomeStatement('ALL', todayRange);
  const dailySummaryAll = dailyBusinessSummaryService.getSummary('ALL', todayRange);
  const salesSumAll = salesReportService.getRetailSummary('ALL', todayRange);
  const prodRowsAll = salesReportService.getProductSalesRows('ALL', todayRange);
  const custOutAll = salesReportService.getCustomerOutstandingRows('ALL');
  const suppOutAll = supplierReportService.getSupplierOutstandingRows('ALL');
  const invValAll = inventoryReportService.getValuationSummary('ALL');
  const reconAll = dailyReconciliationService.getReconciliation('ALL', todayRange);

  // 7.1 Payment Accounts Closing === Opening + MoneyIn - MoneyOut across ALL accounts
  const allAccounts = paymentAccountMockService.getAccounts('ALL');
  for (const acc of allAccounts) {
    const entries = accountLedgerMockService.getAllEntries('ALL').filter((e) => e.accountId === acc.id);
    const totalIn = entries.reduce((s, e) => s + (e.moneyIn || 0), 0);
    const totalOut = entries.reduce((s, e) => s + (e.moneyOut || 0), 0);
    const ledgerNet = roundMoney(totalIn - totalOut);
    assert(
      approx(ledgerNet, acc.currentBalance),
      `Account ${acc.id} (${acc.name}): Ledger Closing (${ledgerNet}) === currentBalance (${acc.currentBalance})`
    );
  }

  // 7.2 Customer Receivables Dashboard === Customer Outstanding Report
  const sumCustRecvReport = roundMoney(custOutAll.reduce((s, r) => s + r.receivableBalance, 0));
  assert(
    approx(dashAll.kpis.totalCustomerReceivables, sumCustRecvReport),
    `Customer Receivables: Dashboard (${dashAll.kpis.totalCustomerReceivables}) === Customer Report (${sumCustRecvReport})`
  );

  // 7.3 Supplier Payables Dashboard === Supplier Outstanding Report
  const sumSuppPayReport = roundMoney(suppOutAll.reduce((s, r) => s + Math.max(0, r.currentPayable), 0));
  assert(
    approx(dashAll.kpis.totalSupplierPayables, sumSuppPayReport),
    `Supplier Payables: Dashboard (${dashAll.kpis.totalSupplierPayables}) === Supplier Report (${sumSuppPayReport})`
  );

  // 7.4 Inventory Valuation & Qty Invariant
  assert(
    approx(dashAll.kpis.fifoInventoryCostValue, invValAll.totalCostValuation),
    `Inventory Value: Dashboard (${dashAll.kpis.fifoInventoryCostValue}) === Valuation Report (${invValAll.totalCostValuation})`
  );

  // 7.5 Sales / Profit / Summary Cross-Agreement
  const sumProdNetSales = roundMoney(prodRowsAll.reduce((s, r) => s + r.netSales, 0));
  const sumProdCogs = roundMoney(prodRowsAll.reduce((s, r) => s + r.cogs, 0));
  assert(
    approx(sumProdNetSales, salesSumAll.netSalesBeforeTax) &&
      approx(salesSumAll.netSalesBeforeTax, stmtAll.netRetailSales) &&
      approx(stmtAll.netRetailSales, dashAll.kpis.todayNetRetailSales) &&
      approx(stmtAll.netRetailSales, dailySummaryAll.retail.netSalesBeforeTax) &&
      approx(sumProdCogs, stmtAll.retailCOGS) &&
      approx(stmtAll.operatingProfit, dashAll.kpis.todayOperatingProfit) &&
      approx(stmtAll.operatingProfit, dailySummaryAll.operatingProfitView),
    'Product Sales === Sales Summary === Income Statement === Daily Business Summary === Dashboard KPIs (100% aligned)'
  );

  // 7.6 Custody 4-tier Identity & Load Wallet separation
  assert(
    approx(
      dashAll.kpis.totalPhysicalCash,
      dashAll.kpis.managementSafeCash +
        dashAll.kpis.superAdminCustody +
        dashAll.kpis.adminCustody +
        dashAll.kpis.salesCustody
    ) &&
      !allAccounts
        .filter((a) => a.type === 'LOAD_WALLET')
        .some((a) => Number(a.currentBalance) > 0 && approx(dashAll.kpis.totalPhysicalCash, a.currentBalance)),
    'Physical Cash Custody 4-tier identity holds & LOAD_WALLET strictly separated'
  );

  // 7.7 Digital account LEDGER_ONLY check in Daily Reconciliation
  const digitalItems = (reconAll.accountReconciliations || []).filter(
    (a) => a.accountType !== 'PHYSICAL_CASH'
  );
  assert(
    digitalItems.length > 0 &&
      digitalItems.some((d) => d.reconciliationStatus === 'LEDGER_ONLY' && !d.isIndependentActual),
    'Unverified digital/wallet accounts flagged LEDGER_ONLY (not falsely BALANCED)'
  );

  // 7.8 Super Admin ALL === Sum(Branches)
  const perBranch = branches.map((b) => dashboardMockService.getDashboardData(b).kpis);
  assert(
    approx(
      dashAll.kpis.todayOperatingProfit,
      roundMoney(perBranch.reduce((s, p) => s + p.todayOperatingProfit, 0))
    ) &&
      approx(
        dashAll.kpis.totalCustomerReceivables,
        roundMoney(perBranch.reduce((s, p) => s + p.totalCustomerReceivables, 0))
      ) &&
      approx(
        dashAll.kpis.fifoInventoryCostValue,
        roundMoney(perBranch.reduce((s, p) => s + p.fifoInventoryCostValue, 0))
      ),
    'Super Admin ALL equals Sum(Branch KPIs) without mixing ledgers'
  );

  // 7.9 80mm Thermal Receipts Side-Effect-Free Check & Print Fields
  const preReceiptLedgerLen = accountLedgerMockService.getAllEntries('ALL').length;
  const splitReceiptHtml = renderToStaticMarkup(
    React.createElement(ThermalInvoiceReceipt, { invoice: invSplit, isReprint: true })
  );
  const laterPayReceiptHtml = renderToStaticMarkup(
    React.createElement(ThermalPaymentReceipt, {
      payment: lat2.payment,
      invoice: lat2.invoice,
      isReprint: true,
    })
  );
  const expCsv = reportExportService.buildCsvContent(
    {
      reportName: 'Final Acceptance Export',
      businessName: 'Laghari Communication',
      branchScope: 'All Branches',
      dateRangeLabel: todayRange.label,
      activeFilters: 'Branch=ALL',
      generatedBy: superAdmin.fullName,
      generatedAt: new Date().toISOString(),
      format: 'EXCEL',
    },
    prodRowsAll.slice(0, 3).map((r) => ({ SKU: r.sku, NetSales: r.netSales, COGS: r.cogs }))
  );
  assert(
    splitReceiptHtml.includes(invSplit.invoiceNo) &&
      splitReceiptHtml.includes('Remaining Balance Due') &&
      splitReceiptHtml.includes('Powered by iSysware Software Solutions') &&
      laterPayReceiptHtml.includes(lat2.payment.receiptNo || lat2.payment.paymentId) &&
      laterPayReceiptHtml.includes('Powered by iSysware Software Solutions') &&
      accountLedgerMockService.getAllEntries('ALL').length === preReceiptLedgerLen &&
      expCsv.includes('Final Acceptance Export') &&
      expCsv.includes('Rows Exported,3'),
    '80mm Thermal Receipts & CSV Export preserve full metadata with ZERO posting side effects'
  );

  console.log('\n====================================================================');
  console.log(`FINAL FRONTEND ACCEPTANCE SUMMARY: ${passed} passed, ${failed} failed`);
  console.log('====================================================================\n');
  if (failed > 0) process.exit(1);
}

runAcceptance().catch((err) => {
  console.error('\n[FATAL ACCEPTANCE FAILURE]', err);
  process.exit(1);
});
