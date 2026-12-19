/**
 * Final Scope Alignment — Phase A Verification Suite
 * Covers Tests A through Y for the FINAL owner-confirmed business foundation:
 * - Tax Management removed / OUT OF SCOPE across POS, Receipts, Sales Calc, and Reports
 * - All 3 roles (SUPER_ADMIN, ADMIN, SALES / Cashier) authorized for branch-scoped POS
 * - Concrete branch enforcement (Super Admin cannot post with branchId = "ALL"; Admin cross-branch blocked)
 * - Walk-In (Full Paid only) vs Registered Customer (Partial / Credit)
 * - Dual Customer Payment Collection:
 *   A. Pay Specific Invoice
 *   B. Pay Total Customer Balance (Oldest Outstanding Invoice Allocation)
 * - Excess customer payment policy (blocked unless explicitly confirmed -> CUSTOMER_ADVANCE)
 * - Shared Multi-Branch Digital/Bank Account Master + Branch Allocations (Zero Double Count)
 * - Internal Account Transfer vs Customer Money Transfer separation
 * - Partial Settlement & Unaccepted Cash Carry-Forward into Next Shift Opening Carry
 * - Inventory Unique Barcode (Auto-Gen / Manual), Price Snapshot & FIFO / Exact IMEI Integrity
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

import { ROLE_PERMISSIONS } from '../constants/permissions';
import { resolveRouteAccess } from '../constants/routes';
import { salesCalculationService } from '../services/sales/salesCalculationService';
import { posCartService } from '../services/sales/posCartService';
import { salesMockService } from '../services/sales/salesMockService';
import { customerMockService } from '../services/customer/customerMockService';
import { customerLedgerMockService } from '../services/customer/customerLedgerMockService';
import { productMockService } from '../services/inventory/productMockService';
import { inventoryStockService } from '../services/inventory/inventoryStockService';
import { fifoLayerService } from '../services/inventory/fifoLayerService';
import { stockMovementMockService } from '../services/inventory/stockMovementMockService';
import { inventoryDeviceMockService } from '../services/inventory/inventoryDeviceMockService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { accountTransferMockService } from '../services/account/accountTransferMockService';
import { moneyServiceMockService } from '../services/moneyService/moneyServiceMockService';
import { shiftMockService } from '../services/shift/shiftMockService';
import { settlementMockService } from '../services/settlement/settlementMockService';
import { inMemoryUserTestService as userMockService } from './helpers/inMemoryUserTestService';
import { salesReportService } from '../services/reports/salesReportService';
import { financialReportService } from '../services/reports/financialReportService';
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

function makeAllTimeRange() {
  return {
    preset: 'CUSTOM' as const,
    label: 'All Time',
    startDate: '2020-01-01',
    endDate: '2035-12-31',
    startMs: new Date('2020-01-01T00:00:00.000Z').getTime(),
    endMs: new Date('2035-12-31T23:59:59.999Z').getTime(),
  };
}

const superAdminUser = {
  id: 'USR-SA-001',
  role: 'SUPER_ADMIN' as const,
  defaultPortal: 'MANAGEMENT' as const,
  permissions: ROLE_PERMISSIONS.SUPER_ADMIN,
  assignedBranch: 'ALL',
};

const adminUser = {
  id: 'USR-AD-001',
  role: 'ADMIN' as const,
  defaultPortal: 'MANAGEMENT' as const,
  permissions: ROLE_PERMISSIONS.ADMIN,
  assignedBranch: 'BR-001',
};

const salesUser = {
  id: 'USR-SL-001',
  role: 'SALES' as const,
  defaultPortal: 'SALES' as const,
  permissions: ROLE_PERMISSIONS.SALES,
  assignedBranch: 'BR-001',
};

async function runTests() {
  console.log('===============================================================');
  console.log('FINAL SCOPE ALIGNMENT — PHASE A VERIFICATION SUITE (TESTS A–Y)');
  console.log('===============================================================');

  const range = makeAllTimeRange();
  const shiftBr1 =
    shiftMockService.getActiveShiftForUser(salesUser.id) ||
    shiftMockService.startShift({
      userId: salesUser.id,
      userName: 'Counter Sales User',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: 'CTR-001',
      counterName: 'Counter 1',
      openingCash: 50000,
      openingJazzCash: 25000,
      openingEasyPaisa: 25000,
      openingLoadWallet: 15000,
    }).shift!;

  const cashBr1 = paymentAccountMockService.getAccountById('ACC-001')!;
  const jcBr1 = paymentAccountMockService.getAccountById('ACC-002')!;
  const safeBr1 = paymentAccountMockService.getAccountById('ACC-010')!;

  // Seed fresh product lot for deterministic FIFO / Price Snapshot tests
  const itemA = productMockService.addProduct({
    sku: `PHASEA-SKU-${Date.now().toString().slice(-4)}`,
    name: 'Phase A Accessory Lot',
    categoryId: 'cat-cbl',
    brandId: 'brd-sam',
    unitId: 'unt-pcs',
    productType: 'ACCESSORY',
    defaultPurchaseCost: 600,
    defaultSalePrice: 1000,
    reorderLevel: 2,
    imeiTracking: false,
    serialTracking: false,
    status: 'ACTIVE',
    createdBy: 'Super Admin',
    updatedBy: 'Super Admin',
  });

  // Two FIFO layers: 5 @ 500 and 5 @ 700
  stockMovementMockService.postMovement({
    productId: itemA.id,
    branchId: 'BR-001',
    movementType: 'PURCHASE_IN',
    quantity: 5,
    unitCostSnapshot: 500,
    sourceType: 'PURCHASE',
    sourceReference: 'PA-LOT-1',
    userId: superAdminUser.id,
    createdAt: '2026-01-01T10:00:00.000Z',
    originalAcquisitionDate: '2026-01-01T10:00:00.000Z',
  });
  stockMovementMockService.postMovement({
    productId: itemA.id,
    branchId: 'BR-001',
    movementType: 'PURCHASE_IN',
    quantity: 5,
    unitCostSnapshot: 700,
    sourceType: 'PURCHASE',
    sourceReference: 'PA-LOT-2',
    userId: superAdminUser.id,
    createdAt: '2026-01-02T10:00:00.000Z',
    originalAcquisitionDate: '2026-01-02T10:00:00.000Z',
  });

  // ---------------------------------------------------------------------------
  // A, B, C. FINAL NO-TAX POLICY
  // ---------------------------------------------------------------------------
  console.log('\n[A–C] No Active Tax Management Across POS, Calculation & Reports');

  // Test A: Product Sale has no active tax calculation (even with legacy taxMode/taxRate passed)
  const calcNoTax = salesCalculationService.calculateLine(
    2,
    1000,
    500,
    'FIXED',
    100,
    'EXCLUSIVE',
    17
  );
  assert(
    calcNoTax.taxAmount === 0 &&
      calcNoTax.lineNetBeforeTax === 1900 &&
      calcNoTax.lineTotal === 1900,
    'A: Product Sale calculation enforces zero active tax (1900 net = 1900 grand total)'
  );

  // Test B: POS tax field/action is absent
  const posSource = fs.readFileSync(path.resolve('src/app/sales/sales-pos-screen.tsx'), 'utf8');
  const receiptSource = fs.readFileSync(
    path.resolve('src/components/sales/thermal-invoice-receipt.tsx'),
    'utf8'
  );
  assert(
    !posSource.includes('Tax Application') &&
      !posSource.includes('setTaxMode') &&
      !posSource.includes('Tax Rate (%)') &&
      !receiptSource.includes('invoice.taxTotal > 0'),
    'B: POS Checkout and 80mm receipt contain zero active tax pickers, rates, or tax lines'
  );

  // Test C: Tax does not enter revenue/profit/report calculations
  const preReport = financialReportService.getIncomeStatement('BR-001', range);
  const preRetail = salesReportService.getRetailSummary('BR-001', range);
  posCartService.clearCart();
  posCartService.addItem(itemA, 'BR-001');
  const invTaxCheck = salesMockService.postSale({
    branchId: 'BR-001',
    shiftId: shiftBr1.id,
    items: posCartService.getItems().map((it) => ({ ...it, taxMode: 'EXCLUSIVE', taxRate: 15 })),
    payments: [{ accountId: cashBr1.id, paymentMethod: 'CASH', appliedAmount: 1000 }],
    user: { id: salesUser.id, fullName: 'Counter Sales User', role: 'SALES' },
  });
  posCartService.clearCart();
  const postReport = financialReportService.getIncomeStatement('BR-001', range);
  const postRetail = salesReportService.getRetailSummary('BR-001', range);
  const reportUiSource = fs.readFileSync(
    path.resolve('src/app/management/reporting-center-screen.tsx'),
    'utf8'
  );
  assert(
    invTaxCheck.taxTotal === 0 &&
      invTaxCheck.taxLiability === 0 &&
      postReport.salesTaxCharged === 0 &&
      postReport.netSalesTaxLiability === 0 &&
      postRetail.taxCollected === 0 &&
      Math.round(postReport.netRetailSales - preReport.netRetailSales) === 1000 &&
      Math.round(postReport.retailGrossProfit - preReport.retailGrossProfit) === 500 &&
      !reportUiSource.includes('title="Tax Liability"'),
    'C: Tax remains 0 across revenue, profit, reports, and Reporting Center KPI cards'
  );

  // ---------------------------------------------------------------------------
  // D, E, F, G, H. FINAL ROLE / POS BRANCH ACCESS MATRIX
  // ---------------------------------------------------------------------------
  console.log('\n[D–H] Three-Role Branch-Scoped POS Access & Cross-Branch Guardrails');

  const saPosRoute = resolveRouteAccess(superAdminUser, '#/management/pos');
  const adPosRoute = resolveRouteAccess(adminUser, '#/management/pos');
  const slPosRoute = resolveRouteAccess(salesUser, '#/sales/pos');

  assert(
    ROLE_PERMISSIONS.SUPER_ADMIN.includes('OPERATE_POS') &&
      saPosRoute.allowed &&
      saPosRoute.resolvedModule === 'pos',
    'D: Super Admin has OPERATE_POS and accesses canonical POS for selected branch'
  );
  assert(
    ROLE_PERMISSIONS.ADMIN.includes('OPERATE_POS') &&
      adPosRoute.allowed &&
      adPosRoute.resolvedModule === 'pos',
    'E: Admin has OPERATE_POS and accesses canonical POS for assigned branch'
  );
  assert(
    ROLE_PERMISSIONS.SALES.includes('OPERATE_POS') &&
      slPosRoute.allowed &&
      slPosRoute.resolvedModule === 'pos',
    'F: Sales / Cashier has OPERATE_POS and accesses canonical POS for assigned branch'
  );

  // G: Admin cross-branch posting remains blocked
  let adminCrossBranchBlocked = false;
  try {
    posCartService.clearCart();
    posCartService.addItem(itemA, 'BR-001');
    salesMockService.postSale({
      branchId: 'BR-002',
      shiftId: shiftBr1.id,
      items: posCartService.getItems(),
      payments: [{ accountId: 'ACC-006', paymentMethod: 'CASH', appliedAmount: 1000 }],
      user: {
        id: adminUser.id,
        fullName: 'Main Branch Admin',
        role: 'ADMIN',
        assignedBranchId: 'BR-001',
      } as any,
    });
  } catch {
    adminCrossBranchBlocked = true;
  } finally {
    posCartService.clearCart();
  }
  assert(adminCrossBranchBlocked, 'G: Admin cross-branch POS posting (BR-001 -> BR-002) blocked');

  // H: Super Admin cannot post with fake branch "ALL"
  let superAdminAllBlocked = false;
  try {
    posCartService.clearCart();
    posCartService.addItem(itemA, 'BR-001');
    salesMockService.postSale({
      branchId: 'ALL',
      shiftId: shiftBr1.id,
      items: posCartService.getItems(),
      payments: [{ accountId: cashBr1.id, paymentMethod: 'CASH', appliedAmount: 1000 }],
      user: { id: superAdminUser.id, fullName: 'Super Admin', role: 'SUPER_ADMIN' },
    });
  } catch {
    superAdminAllBlocked = true;
  } finally {
    posCartService.clearCart();
  }
  assert(superAdminAllBlocked, 'H: Super Admin blocked from posting sale with branchId = "ALL"');

  // ---------------------------------------------------------------------------
  // I, J, K. WALK-IN VS REGISTERED CUSTOMER RULES
  // ---------------------------------------------------------------------------
  console.log('\n[I–K] Walk-In Full Paid Only vs Registered Customer Credit');

  posCartService.clearCart();
  posCartService.addItem(itemA, 'BR-001');
  const singleCart = posCartService.getItems();

  const walkInFull = salesMockService.postSale({
    branchId: 'BR-001',
    shiftId: shiftBr1.id,
    items: singleCart,
    customer: { name: 'Walk-in Customer' },
    payments: [{ accountId: cashBr1.id, paymentMethod: 'CASH', appliedAmount: 1000 }],
    user: { id: superAdminUser.id, fullName: 'Super Admin', role: 'SUPER_ADMIN' },
  });
  assert(
    walkInFull.status === 'PAID' && walkInFull.outstanding === 0,
    'I: Walk-In full immediate paid sale allowed (posted by Super Admin in selected BR-001)'
  );

  let walkInCreditBlocked = false;
  try {
    salesMockService.postSale({
      branchId: 'BR-001',
      shiftId: shiftBr1.id,
      items: singleCart,
      customer: { name: 'Walk-in Customer' },
      payments: [{ accountId: cashBr1.id, paymentMethod: 'CASH', appliedAmount: 400 }],
      user: { id: salesUser.id, fullName: 'Counter Sales User', role: 'SALES' },
    });
  } catch {
    walkInCreditBlocked = true;
  }
  assert(walkInCreditBlocked, 'J: Walk-In partial/credit sale blocked');

  const regCust = customerMockService.addCustomer(
    { name: 'Phase A Credit Buyer', mobile: `0398${Date.now().toString().slice(-7)}`, status: 'ACTIVE' },
    'Admin'
  );
  const creditInv1 = salesMockService.postSale({
    branchId: 'BR-001',
    shiftId: shiftBr1.id,
    items: singleCart, // 1,000 (oldest)
    customer: regCust,
    payments: [],
    createdAt: '2026-03-01T10:00:00.000Z',
    user: { id: adminUser.id, fullName: 'Main Branch Admin', role: 'ADMIN' },
  });
  posCartService.clearCart();
  assert(
    creditInv1.status === 'UNPAID' && creditInv1.outstanding === 1000,
    'K: Registered customer unpaid credit sale allowed'
  );

  // ---------------------------------------------------------------------------
  // L, M, N, O. DUAL CUSTOMER PAYMENT COLLECTION & EXCESS ADVANCE POLICY
  // ---------------------------------------------------------------------------
  console.log('\n[L–O] Specific Invoice vs Oldest-Invoice Customer Balance & Excess Policy');

  // Test L: Specific invoice payment applies only to selected invoice
  const invSpecificA = salesMockService.postSale({
    branchId: 'BR-001',
    shiftId: shiftBr1.id,
    items: [{ ...singleCart[0], unitSalePrice: 500 }],
    customer: regCust,
    payments: [],
    user: { id: salesUser.id, fullName: 'Counter Sales User', role: 'SALES' },
  });
  salesMockService.collectPayment({
    invoiceId: invSpecificA.id,
    paymentAccountId: cashBr1.id,
    paymentMethod: 'CASH',
    appliedAmount: 500,
    shiftId: shiftBr1.id,
    branchId: 'BR-001',
    actorUser: { id: salesUser.id, fullName: 'Counter Sales User', role: 'SALES' },
  });
  assert(
    salesMockService.getInvoiceOutstanding(invSpecificA.id) === 0 &&
      salesMockService.getInvoiceOutstanding(creditInv1.id) === 1000,
    'L: Pay Specific Invoice settles target invoice only without touching creditInv1'
  );

  // Test M: Prompt Golden Example — Inv A = 1000 (oldest), Inv B = 2000, Inv C = 3000 -> pay 2500 -> A=0, B=500, C=3000, total=3500
  const multiCust = customerMockService.addCustomer(
    { name: 'Oldest Allocation Client', mobile: `0397${Date.now().toString().slice(-7)}`, status: 'ACTIVE' },
    'Admin'
  );
  const invA = salesMockService.postSale({
    branchId: 'BR-001',
    shiftId: shiftBr1.id,
    items: [{ ...singleCart[0], quantity: 1, unitSalePrice: 1000 }],
    customer: multiCust,
    payments: [],
    createdAt: '2026-04-01T09:00:00.000Z',
    user: { id: salesUser.id, fullName: 'Counter Sales User', role: 'SALES' },
  });
  const invB = salesMockService.postSale({
    branchId: 'BR-001',
    shiftId: shiftBr1.id,
    items: [{ ...singleCart[0], quantity: 1, unitSalePrice: 2000 }],
    customer: multiCust,
    payments: [],
    createdAt: '2026-04-02T09:00:00.000Z',
    user: { id: salesUser.id, fullName: 'Counter Sales User', role: 'SALES' },
  });
  const invC = salesMockService.postSale({
    branchId: 'BR-001',
    shiftId: shiftBr1.id,
    items: [{ ...singleCart[0], quantity: 1, unitSalePrice: 3000 }],
    customer: multiCust,
    payments: [],
    createdAt: '2026-04-03T09:00:00.000Z',
    user: { id: salesUser.id, fullName: 'Counter Sales User', role: 'SALES' },
  });

  const stmtPreCollect = financialReportService.getIncomeStatement('BR-001', range);
  const batchPay = salesMockService.collectCustomerBalance({
    customerId: multiCust.id,
    branchId: 'BR-001',
    paymentAccountId: cashBr1.id,
    paymentMethod: 'CASH',
    totalPaidAmount: 2500,
    shiftId: shiftBr1.id,
    actorUser: { id: salesUser.id, fullName: 'Counter Sales User', role: 'SALES' },
  });
  const stmtPostCollect = financialReportService.getIncomeStatement('BR-001', range);

  assert(
    batchPay.allocations.length === 2 &&
      salesMockService.getInvoiceOutstanding(invA.id) === 0 &&
      salesMockService.getInvoiceOutstanding(invB.id) === 500 &&
      salesMockService.getInvoiceOutstanding(invC.id) === 3000 &&
      customerLedgerMockService.getCustomerBalance(multiCust.id, 'BR-001') === 3500,
    'M: Total payment Rs 2,500 allocates oldest-first (Inv A=0, Inv B=500, Inv C=3,000, Total=3,500)'
  );

  // Test N: Zero new revenue/COGS/profit from collection
  assert(
    stmtPostCollect.netRetailSales === stmtPreCollect.netRetailSales &&
      stmtPostCollect.retailCOGS === stmtPreCollect.retailCOGS &&
      stmtPostCollect.retailGrossProfit === stmtPreCollect.retailGrossProfit,
    'N: Later customer payment collection creates ZERO new revenue, COGS, or profit'
  );

  // Test O: Excess payment blocked without confirmation; allowed -> CUSTOMER_ADVANCE (negative balance)
  let unconfirmedExcessBlocked = false;
  try {
    salesMockService.collectCustomerBalance({
      customerId: multiCust.id,
      branchId: 'BR-001',
      paymentAccountId: jcBr1.id,
      paymentMethod: 'JAZZCASH',
      totalPaidAmount: 4000, // 3500 due + 500 excess
      allowExcessAsAdvance: false,
      actorUser: { id: adminUser.id, fullName: 'Main Branch Admin', role: 'ADMIN' },
    });
  } catch {
    unconfirmedExcessBlocked = true;
  }
  const confirmedAdvance = salesMockService.collectCustomerBalance({
    customerId: multiCust.id,
    branchId: 'BR-001',
    paymentAccountId: jcBr1.id,
    paymentMethod: 'JAZZCASH',
    totalPaidAmount: 4000,
    allowExcessAsAdvance: true,
    actorUser: { id: adminUser.id, fullName: 'Main Branch Admin', role: 'ADMIN' },
  });
  assert(
    unconfirmedExcessBlocked &&
      confirmedAdvance.advanceRecorded === 500 &&
      customerLedgerMockService.getCustomerBalance(multiCust.id, 'BR-001') === -500 &&
      customerLedgerMockService
        .getEntriesForCustomer(multiCust.id, 'BR-001')
        .some((e) => e.entryType === 'CUSTOMER_ADVANCE' && e.credit === 500),
    'O: Unconfirmed excess payment blocked; confirmed excess posts immutable CUSTOMER_ADVANCE (-Rs 500)'
  );

  // ---------------------------------------------------------------------------
  // P, Q, R, S. SHARED ACCOUNT MASTER, BRANCH ALLOCATIONS & SEPARATIONS
  // ---------------------------------------------------------------------------
  console.log('\n[P–S] Shared Multi-Branch Accounts, Internal Transfers & MS Principal');

  // Physical cash cannot be shared across branches
  const shareCashBlocked = paymentAccountMockService.createSharedAccount({
    name: 'Invalid Shared Cash',
    type: 'PHYSICAL_CASH' as any,
    provider: 'Cash',
    accountNumber: 'CASH-SHARED',
    branchAllocations: [{ branchId: 'BR-001', branchName: 'Main', openingBalance: 100 }],
  });
  const sharedRes = paymentAccountMockService.createSharedAccount({
    accountId: 'MACC-TEST-EP',
    name: 'Shared Company Easypaisa',
    type: 'EASYPAISA',
    provider: 'Easypaisa',
    accountNumber: '03450009999',
    branchAllocations: [
      { branchId: 'BR-001', branchName: 'Main Branch', openingBalance: 10000, assignedUserIds: ['USR-SL-001'] },
      { branchId: 'BR-002', branchName: 'North Plaza Branch', openingBalance: 6000, assignedUserIds: ['USR-SL-002'] },
    ],
  });
  assert(
    !shareCashBlocked.success &&
      sharedRes.success &&
      Boolean(sharedRes.master) &&
      sharedRes.allocations!.length === 2,
    'P: Shared external account assigns cleanly across BR-001 & BR-002 while rejecting shared PHYSICAL_CASH'
  );

  const allocBr1 = paymentAccountMockService.getAccountById('MACC-TEST-EP-BR-001')!;
  const allocBr2 = paymentAccountMockService.getAccountById('MACC-TEST-EP-BR-002')!;
  paymentAccountMockService.updateBalance(allocBr1.id, 2500); // BR-001 becomes 12,500
  const companyBal = paymentAccountMockService.getCompanyOperationalBalanceForMaster('MACC-TEST-EP');
  assert(
    allocBr1.currentBalance === 12500 &&
      allocBr2.currentBalance === 6000 &&
      companyBal === 18500,
    'Q: Shared account company balance equals exact sum of branch allocations (12,500 + 6,000 = 18,500) without double counting'
  );

  // Test R: Internal own-account transfer creates ZERO income or expense
  const stmtPreTrf = financialReportService.getIncomeStatement('BR-001', range);
  const trfRes = accountTransferMockService.executeTransfer({
    fromAccountId: jcBr1.id,
    toAccountId: allocBr1.id,
    amount: 1500,
    userId: adminUser.id,
    userName: 'Main Branch Admin',
    branchId: 'BR-001',
    branchName: 'Main Branch',
    notes: 'Rebalance float',
  });
  const stmtPostTrf = financialReportService.getIncomeStatement('BR-001', range);
  assert(
    trfRes.success &&
      stmtPostTrf.totalOperatingIncome === stmtPreTrf.totalOperatingIncome &&
      stmtPostTrf.operatingExpenses === stmtPreTrf.operatingExpenses &&
      stmtPostTrf.operatingProfit === stmtPreTrf.operatingProfit,
    'R: Internal own-account transfer creates zero revenue, expense, or profit'
  );

  // Test S: Customer Money Service principal stays non-revenue (only fee hits income)
  const stmtPreMs = financialReportService.getIncomeStatement('BR-001', range);
  const msRes = moneyServiceMockService.postTransaction({
    transactionType: 'SEND_MONEY',
    providerId: 'PROV-JC',
    providerName: 'JazzCash',
    sourceAccountId: jcBr1.id,
    cashAccountId: cashBr1.id,
    serviceAmount: 8000,
    manualFeeOverride: 80,
    customerMobile: '03001122334',
    destinationReference: '03009988776',
    officialReference: `PA-MS-${Date.now()}`,
    branchId: 'BR-001',
    branchName: 'Main Branch',
    counterId: shiftBr1.counterId,
    counterName: shiftBr1.counterName,
    shiftId: shiftBr1.id,
    userId: salesUser.id,
    userName: 'Counter Sales User',
    userRole: 'SALES',
  });
  const stmtPostMs = financialReportService.getIncomeStatement('BR-001', range);
  assert(
    msRes.success &&
      stmtPostMs.netRetailSales === stmtPreMs.netRetailSales &&
      Math.round((stmtPostMs.moneyServiceFeeIncome - stmtPreMs.moneyServiceFeeIncome) * 100) / 100 ===
        80,
    'S: Money Service Rs 8,000 principal excluded from revenue; only Rs 80 fee enters Fee Income'
  );

  // ---------------------------------------------------------------------------
  // T & U. PARTIAL SETTLEMENT & NEXT SHIFT OPENING CARRY FORWARD
  // ---------------------------------------------------------------------------
  console.log('\n[T–U] Partial Settlement & Opening Cash Carry Forward');

  // Create fresh Sales operator + drawer in BR-001 with exact 1,000 physical cash
  const carryCashierRes = userMockService.addUser(
    {
      fullName: 'Carry Cashier',
      username: `carry.cashier.${Date.now().toString().slice(-4)}`,
      phone: '+92 300 4455667',
      role: 'SALES',
      branchId: 'BR-001',
      assignedBranchId: 'BR-001',
    },
    undefined,
    { id: superAdminUser.id, role: 'SUPER_ADMIN' }
  );
  const carryCashier = carryCashierRes.user!;

  const carryDrawerRes = paymentAccountMockService.addAccount(
    {
      name: 'Carry Till Drawer',
      type: 'PHYSICAL_CASH',
      custodyTier: 'SALES_CUSTODY',
      custodianUserId: carryCashier.id,
      provider: 'Till Cash',
      accountNumber: `TILL-C-${Date.now().toString().slice(-4)}`,
      branchId: 'BR-001',
      openingBalance: 1000,
      status: 'ACTIVE',
      assignedUserIds: [carryCashier.id],
    },
    { 'BR-001': 'Main Branch' },
    { id: superAdminUser.id, fullName: 'Super Admin' }
  );
  const carryDrawer = carryDrawerRes.account!;

  const priorShiftRes = shiftMockService.startShift({
    userId: carryCashier.id,
    userName: carryCashier.fullName,
    branchId: 'BR-001',
    branchName: 'Main Branch',
    counterId: 'CTR-002',
    counterName: 'Counter 2',
    openingCash: 1000,
    openingJazzCash: 0,
    openingEasyPaisa: 0,
    openingLoadWallet: 0,
  });
  const priorShift = priorShiftRes.shift!;

  shiftMockService.closeShift({
    shiftId: priorShift.id,
    actualCash: 1000,
    actualJazzCash: 0,
    actualEasyPaisa: 0,
    actualLoadWallet: 0,
  });
  shiftMockService.reviewShift(priorShift.id, 'APPROVED', 'Main Branch Admin');

  const safeBeforeSettle = safeBr1.currentBalance;
  const subSettle = settlementMockService.submitSettlement({
    shiftId: priorShift.id,
    userId: carryCashier.id,
    userName: carryCashier.fullName,
    userRole: 'SALES',
    branchId: 'BR-001',
    branchName: 'Main Branch',
    sourceAccountId: carryDrawer.id,
    submittedAmount: 1000,
    expectedTillAmount: 1000,
  });
  const ackPartial = settlementMockService.acknowledgeSettlement({
    settlementId: subSettle.settlement!.id,
    reviewerId: adminUser.id,
    reviewerName: 'Main Branch Admin',
    acceptedAmount: 800,
    destinationVaultAccountId: safeBr1.id,
  });

  const drawerAfterSettle = paymentAccountMockService.getAccountById(carryDrawer.id)!.currentBalance;
  assert(
    ackPartial.success &&
      drawerAfterSettle === 200 &&
      safeBr1.currentBalance === safeBeforeSettle + 800 &&
      priorShift.expectedBalances.cash === 200,
    'T: Partial settlement (800 of 1,000 accepted) transfers 800 to Safe and leaves Rs 200 in Sales custody'
  );

  // Test U: Next shift opening balance derives 200 from prior carry-forward instead of 0 or hard-coded 5000
  const suggestedCarry = shiftMockService.getSuggestedOpeningCarry(carryCashier.id, 'BR-001');
  const nextShiftRes = shiftMockService.startShift({
    userId: carryCashier.id,
    userName: carryCashier.fullName,
    branchId: 'BR-001',
    branchName: 'Main Branch',
    counterId: 'CTR-002',
    counterName: 'Counter 2',
  });
  assert(
    suggestedCarry.carryAmount === 200 &&
      nextShiftRes.success &&
      nextShiftRes.shift!.openingBalances.cash === 200 &&
      nextShiftRes.shift!.carryForwardMeta?.previousShiftId === priorShift.id,
    'U: Remaining Rs 200 carries cleanly into next authorized shift Opening Cash (previousShiftId linked)'
  );

  // ---------------------------------------------------------------------------
  // V, W, X, Y. BARCODE UNIQUENESS, PRICE SNAPSHOT & FIFO / IMEI REGRESSION
  // ---------------------------------------------------------------------------
  console.log('\n[V–Y] Unique Barcodes, Sale Price Snapshots & FIFO/IMEI Integrity');

  // Test V: Barcode auto-generation & uniqueness enforcement
  assert(
    Boolean(itemA.barcode) &&
      productMockService.getProductByBarcode(itemA.barcode!)?.id === itemA.id,
    'V1: Auto-generated unique barcode maps deterministically back to product SKU/ID'
  );

  let dupBarcodeBlocked = false;
  try {
    productMockService.addProduct({
      sku: `PHASEA-BC-${Date.now().toString().slice(-4)}`,
      barcode: itemA.barcode, // deliberate duplicate
      name: 'Duplicate Barcode Item',
      categoryId: 'cat-cbl',
      brandId: 'brd-sam',
      unitId: 'unt-pcs',
      productType: 'ACCESSORY',
      defaultPurchaseCost: 100,
      defaultSalePrice: 200,
      reorderLevel: 1,
      imeiTracking: false,
      serialTracking: false,
      status: 'ACTIVE',
      createdBy: 'Admin',
      updatedBy: 'Admin',
    });
  } catch {
    dupBarcodeBlocked = true;
  }
  assert(dupBarcodeBlocked, 'V2: Duplicate manual barcode is rejected atomically');

  // Test W: Product defaultSalePrice snapshots accurately into POS sale line
  posCartService.clearCart();
  posCartService.addItem(itemA, 'BR-001');
  const snapshotCart = posCartService.getItems();
  const invSnapshot = salesMockService.postSale({
    branchId: 'BR-001',
    shiftId: shiftBr1.id,
    items: snapshotCart,
    payments: [{ accountId: cashBr1.id, paymentMethod: 'CASH', appliedAmount: 1000 }],
    user: { id: adminUser.id, fullName: 'Main Branch Admin', role: 'ADMIN' },
  });
  posCartService.clearCart();
  assert(
    invSnapshot.lines[0].unitSalePrice === 1000 &&
      invSnapshot.grandTotal === 1000 &&
      invSnapshot.lines[0].lineCOGS === 700,
    'W & Y1: Product Selling Price (Rs 1,000) snapshots cleanly and consumes oldest FIFO layer (Rs 700)'
  );

  // Test X: Editing Product Master defaultSalePrice / defaultPurchaseCost never changes historical invoice or FIFO valuation
  const preValuation = fifoLayerService.getBranchProductValuation(itemA.id, 'BR-001');
  productMockService.updateProduct(
    itemA.id,
    { defaultSalePrice: 9999, defaultPurchaseCost: 8888 },
    'Super Admin'
  );
  const reloadedHistInv = salesMockService.getInvoiceById(invSnapshot.id)!;
  const postValuation = fifoLayerService.getBranchProductValuation(itemA.id, 'BR-001');
  assert(
    reloadedHistInv.lines[0].unitSalePrice === 1000 &&
      reloadedHistInv.grandTotal === 1000 &&
      reloadedHistInv.lines[0].lineCOGS === 700 &&
      postValuation.totalCostValue === preValuation.totalCostValue &&
      postValuation.totalQuantity === 2,
    'X: Editing Product Master defaultSalePrice (9999) / cost (8888) does not alter historical invoice or FIFO layer valuation'
  );

  // Test Y2: Serialized / IMEI Exact Specific Cost preservation check
  const phoneProd = productMockService
    .getProducts(true)
    .find((p) => p.imeiTracking)!;
  const imeiDev1 = inventoryDeviceMockService.registerDevice({
    productId: phoneProd.id,
    branchId: 'BR-001',
    imei1: `869900000${Date.now().toString().slice(-6)}`,
    purchaseCostSnapshot: 41000,
    salePriceSnapshot: 52000,
    condition: 'NEW',
    stockStatus: 'AVAILABLE',
    sourceType: 'PURCHASE',
    sourceReference: 'PA-IMEI-1',
  });
  const imeiDev2 = inventoryDeviceMockService.registerDevice({
    productId: phoneProd.id,
    branchId: 'BR-001',
    imei1: `869911111${Date.now().toString().slice(-6)}`,
    purchaseCostSnapshot: 44000,
    salePriceSnapshot: 52000,
    condition: 'NEW',
    stockStatus: 'AVAILABLE',
    sourceType: 'PURCHASE',
    sourceReference: 'PA-IMEI-2',
  });
  posCartService.clearCart();
  posCartService.addItem(phoneProd, 'BR-001', imeiDev1);
  posCartService.addItem(phoneProd, 'BR-001', imeiDev2);
  const imeiCart = posCartService.getItems();
  const invImei = salesMockService.postSale({
    branchId: 'BR-001',
    shiftId: shiftBr1.id,
    items: imeiCart,
    payments: [
      {
        accountId: cashBr1.id,
        paymentMethod: 'CASH',
        appliedAmount: imeiCart[0].unitSalePrice * 2,
      },
    ],
    user: { id: salesUser.id, fullName: 'Counter Sales User', role: 'SALES' },
  });
  posCartService.clearCart();
  assert(
    invImei.totalCOGS === 85000 &&
      inventoryDeviceMockService.getDeviceById(imeiDev1.id)?.stockStatus === 'SOLD' &&
      inventoryDeviceMockService.getDeviceById(imeiDev2.id)?.stockStatus === 'SOLD',
    'Y2: Serialized / IMEI exact specific acquisition costs preserved cleanly (41,000 + 44,000 = 85,000 COGS)'
  );

  // ---------------------------------------------------------------------------
  // FINAL SUMMARY
  // ---------------------------------------------------------------------------
  console.log('\n===============================================================');
  console.log(
    `FINAL SCOPE ALIGNMENT PHASE A SUMMARY: ${passed} Passed, ${failed} Failed`
  );
  console.log('===============================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Unexpected fatal test error:', err);
  process.exit(1);
});
