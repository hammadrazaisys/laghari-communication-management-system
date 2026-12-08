/**
 * FINAL CASH CUSTODY, BRANCH CONTEXT & INTER-BRANCH TRANSFER ALIGNMENT TEST SUITE
 * Covers Tests A through AB (28 deterministic tests)
 */

import fs from 'node:fs';
import path from 'node:path';
import { userMockService } from '../services/user/userMockService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { accountTransferMockService } from '../services/account/accountTransferMockService';
import { interBranchCashTransferMockService } from '../services/account/interBranchCashTransferMockService';
import { shiftMockService } from '../services/shift/shiftMockService';
import { settlementMockService } from '../services/settlement/settlementMockService';
import { salesMockService } from '../services/sales/salesMockService';
import { expenseMockService } from '../services/expense/expenseMockService';
import { expenseCategoryMockService } from '../services/expense/expenseCategoryMockService';
import { productMockService } from '../services/inventory/productMockService';
import { branchStockTransferMockService } from '../services/inventory/branchStockTransferMockService';
import { stockMovementMockService } from '../services/inventory/stockMovementMockService';
import { purchaseMockService } from '../services/purchases/purchaseMockService';
import { supplierMockService } from '../services/purchases/supplierMockService';
import { supplierPaymentMockService } from '../services/purchases/supplierPaymentMockService';
import { supplierLedgerMockService } from '../services/purchases/supplierLedgerMockService';
import { easyLoadMockService } from '../services/easyLoad/easyLoadMockService';
import { moneyServiceMockService } from '../services/moneyService/moneyServiceMockService';
import { dashboardMockService } from '../services/dashboard/dashboardMockService';
import { accountReportService } from '../services/reports/accountReportService';
import { dailyReconciliationService } from '../services/reports/dailyReconciliationService';
import { financialReportService } from '../services/reports/financialReportService';
import { reportDateRangeService } from '../services/reports/reportDateRangeService';
import { customerMockService } from '../services/customer/customerMockService';
import { seedLegacyTestData } from './fixtures/seedLegacyTestData';

seedLegacyTestData();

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

console.log('\n=== FINAL CASH CUSTODY, BRANCH CONTEXT & TRANSFER ALIGNMENT SUITE (TESTS A–AB) ===\n');

const users = userMockService.getUsers('SUPER_ADMIN');
const superAdmin = users.find((u) => u.role === 'SUPER_ADMIN')!;
const adminBr1 = users.find((u) => u.role === 'ADMIN' && u.assignedBranchId === 'BR-001')!;
const adminBr2 = users.find((u) => u.role === 'ADMIN' && u.assignedBranchId === 'BR-002')!;
const salesBr1 = users.find((u) => u.role === 'SALES' && u.assignedBranchId === 'BR-001')!;

assert(superAdmin && adminBr1 && adminBr2 && salesBr1, 'Required canonical users missing');

// Ensure active shifts exist
const ensureShift = (userId: string, userName: string, branchId: string, branchName: string, counterId: string, counterName: string) => {
  const existing = shiftMockService
    .getShifts(branchId)
    .find((s) => s.status === 'ACTIVE' && s.userId === userId);
  if (existing) return existing;
  const openRes = shiftMockService.startShift({
    branchId,
    branchName,
    userId,
    userName,
    counterId,
    counterName,
    openingCash: 10000,
    openingJazzCash: 0,
    openingEasyPaisa: 0,
    openingLoadWallet: 0,
  });
  if (!openRes.success || !openRes.shift) {
    throw new Error(openRes.error || 'Unable to open shift');
  }
  return openRes.shift;
};

const shiftSaBr1 = ensureShift(superAdmin.id, superAdmin.fullName, 'BR-001', 'Main Branch', 'CTR-01', 'Counter 1');
const shiftAdminBr2 = ensureShift(adminBr2.id, adminBr2.fullName, 'BR-002', 'North Plaza Branch', 'CTR-03', 'North Counter');
const shiftSalesBr1 = ensureShift(salesBr1.id, salesBr1.fullName, 'BR-001', 'Main Branch', 'CTR-02', 'Counter 2');
const todayRange = reportDateRangeService.getDateRange('TODAY');

// Seed North Plaza BR-002 cash for transfers & tests
paymentAccountMockService.updateBalance('ACC-006', 15000);

// A. Super Admin ALL dashboard is read-only for posting
runCase('A', 'Super Admin ALL dashboard & header enforce read-only ALL scope cleanly', () => {
  const layoutSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/layout/management-layout.tsx'), 'utf-8');
  const gateSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/ui/branch-gate-banner.tsx'), 'utf-8');
  assert(layoutSrc.includes('ALL (Read-Only)'), 'ManagementLayout header must label ALL as Read-Only');
  assert(gateSrc.includes('ALL is Read-Only'), 'BranchGateBanner must block ALL posting cleanly');
  const dashAll = dashboardMockService.getDashboardData('ALL');
  assert(dashAll.kpis.totalPhysicalCash > 0, 'ALL dashboard must still compute consolidated read-only KPIs');
  return 'Super Admin ALL scope confirmed read-only in header/UI while serving company KPIs.';
});

// B. Super Admin must select concrete branch before POS/posting
runCase('B', 'Super Admin cannot post POS/operations with ALL and can post after selecting concrete branch', () => {
  const prod = productMockService.getProductById('prod-cbl-01')!;
  let allBlocked = false;
  try {
    salesMockService.postSale({
      branchId: 'ALL',
      shiftId: shiftSaBr1.id,
      user: { id: superAdmin.id, fullName: superAdmin.fullName, role: superAdmin.role },
      customer: { name: 'Walk-in Customer' },
      items: [
        {
          id: 'b-all',
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          quantity: 1,
          unitSalePrice: prod.defaultSalePrice,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 300,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 10,
        },
      ],
      payments: [{ paymentAccountId: 'ACC-001', paymentMethod: 'CASH', appliedAmount: prod.defaultSalePrice }],
    });
  } catch {
    allBlocked = true;
  }
  assert(allBlocked, 'POS sale with ALL must throw');

  const concreteSale = salesMockService.postSale({
    branchId: 'BR-001',
    shiftId: shiftSaBr1.id,
    user: { id: superAdmin.id, fullName: superAdmin.fullName, role: superAdmin.role },
    customer: { name: 'Walk-in Customer' },
    items: [
      {
        id: 'b-conc',
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        quantity: 1,
        unitSalePrice: prod.defaultSalePrice,
        discountType: 'FIXED',
        discountValue: 0,
        taxMode: 'NO_TAX',
        taxRate: 0,
        costBasisSnapshot: 300,
        selectedDeviceIds: [],
        imeis: [],
        availableBranchStock: 10,
      },
    ],
    payments: [{ paymentAccountId: 'ACC-001', paymentMethod: 'CASH', appliedAmount: prod.defaultSalePrice }],
  });
  assert(concreteSale.branchId === 'BR-001', 'Concrete branch sale failed');
  return 'Super Admin blocked on ALL, succeeded once concrete branch BR-001 selected.';
});

// C. Admin posts only assigned branch
runCase('C', 'Admin posts cleanly in assigned branch BR-002 and is blocked from BR-001', () => {
  const catId = expenseCategoryMockService.getActiveCategories()[0].id;
  const okExp = expenseMockService.createExpense({
    branchId: 'BR-002',
    branchName: 'North Plaza Branch',
    categoryId: catId,
    amount: 500,
    paymentAccountId: 'ACC-006',
    payeeVendor: 'Stationery Shop',
    description: 'Branch paper rolls',
    shiftId: shiftAdminBr2.id,
    userId: adminBr2.id,
    userName: adminBr2.fullName,
    userRole: adminBr2.role,
  });
  assert(okExp.success && okExp.expense?.branchId === 'BR-002', 'Admin own branch posting failed');

  let crossBranchBlocked = false;
  try {
    const prod = productMockService.getProductById('prod-cbl-01')!;
    salesMockService.postSale({
      branchId: 'BR-001',
      shiftId: shiftSalesBr1.id,
      user: {
        id: adminBr2.id,
        fullName: adminBr2.fullName,
        role: adminBr2.role,
        assignedBranchId: adminBr2.assignedBranchId,
      } as { id: string; fullName: string; role: string },
      customer: { name: 'Walk-in Customer' },
      items: [
        {
          id: 'c-1',
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          quantity: 1,
          unitSalePrice: prod.defaultSalePrice,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 300,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 10,
        },
      ],
      payments: [{ paymentAccountId: 'ACC-001', paymentMethod: 'CASH', appliedAmount: prod.defaultSalePrice }],
    });
  } catch {
    crossBranchBlocked = true;
  }
  assert(crossBranchBlocked, 'Cross-branch Admin sale must fail');
  return 'Admin BR-002 posted in BR-002 and was strictly blocked in BR-001.';
});

// D. Sales posts only assigned branch
runCase('D', 'Sales cashier posts in assigned BR-001 and is blocked in unauthorized BR-002', () => {
  const prod = productMockService.getProductById('prod-cbl-01')!;
  const okSale = salesMockService.postSale({
    branchId: 'BR-001',
    shiftId: shiftSalesBr1.id,
    user: {
      id: salesBr1.id,
      fullName: salesBr1.fullName,
      role: salesBr1.role,
      assignedBranchId: salesBr1.assignedBranchId,
    } as { id: string; fullName: string; role: string },
    customer: { name: 'Walk-in Customer' },
    items: [
      {
        id: 'd-1',
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        quantity: 1,
        unitSalePrice: prod.defaultSalePrice,
        discountType: 'FIXED',
        discountValue: 0,
        taxMode: 'NO_TAX',
        taxRate: 0,
        costBasisSnapshot: 300,
        selectedDeviceIds: [],
        imeis: [],
        availableBranchStock: 10,
      },
    ],
    payments: [{ paymentAccountId: 'ACC-001', paymentMethod: 'CASH', appliedAmount: prod.defaultSalePrice }],
  });
  assert(okSale.branchId === 'BR-001' && okSale.createdBy === salesBr1.id, 'Sales BR-001 sale failed');

  let crossSalesBlocked = false;
  try {
    salesMockService.postSale({
      branchId: 'BR-002',
      shiftId: shiftAdminBr2.id,
      user: {
        id: salesBr1.id,
        fullName: salesBr1.fullName,
        role: salesBr1.role,
        assignedBranchId: salesBr1.assignedBranchId,
      } as { id: string; fullName: string; role: string },
      customer: { name: 'Walk-in Customer' },
      items: [
        {
          id: 'd-2',
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          quantity: 1,
          unitSalePrice: prod.defaultSalePrice,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 300,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 10,
        },
      ],
      payments: [{ paymentAccountId: 'ACC-006', paymentMethod: 'CASH', appliedAmount: prod.defaultSalePrice }],
    });
  } catch {
    crossSalesBlocked = true;
  }
  assert(crossSalesBlocked, 'Cross-branch Sales posting must fail');
  return 'Sales user BR-001 allowed in BR-001 and blocked in BR-002.';
});

// E. Company Physical Cash = all custody tiers + cash in transit
runCase('E', 'Company Total Physical Cash equals Management Safe + Super Admin + Admin + Sales + Cash In Transit', () => {
  const all = paymentAccountMockService.getPhysicalCashCustodyBreakdown('ALL');
  const summed =
    all.managementSafeCash +
    all.superAdminCustodyCash +
    all.adminCustodyCash +
    all.salesCustodyCash +
    all.cashInTransit;
  assert(approx(all.totalPhysicalCash, summed), `Expected ${summed}, got ${all.totalPhysicalCash}`);
  return `Company Total Rs ${all.totalPhysicalCash.toLocaleString()} matches exact 4 tiers + transit sum.`;
});

// F. Super Admin custody reported separately from Admin custody
runCase('F', 'Super Admin Custody and Admin Custody are separated on Dashboard & branch breakdown', () => {
  const dashAll = dashboardMockService.getDashboardData('ALL');
  const dashSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/management/dashboard-screen.tsx'), 'utf-8');
  assert(!dashSrc.includes('Super Admin / Admin Cash'), 'Combined Super Admin / Admin Cash tile must be removed');
  assert(dashSrc.includes('Super Admin Custody') && dashSrc.includes('Admin Custody'), 'Separate custody tiles missing');
  assert(dashAll.kpis.superAdminCustody > 0 && dashAll.kpis.adminCustody > 0, 'Both SA & Admin tiers must have distinct live values');
  const saBreakdown = accountReportService.getSuperAdminBranchCustodyBreakdown();
  assert(approx(saBreakdown.totalSuperAdminCustody, dashAll.kpis.superAdminCustody), 'SA branch breakdown mismatch');
  return `Super Admin Rs ${dashAll.kpis.superAdminCustody.toLocaleString()} separated cleanly from Admin Rs ${dashAll.kpis.adminCustody.toLocaleString()}.`;
});

// G. Branch physical cash reconciles to branch custody
runCase('G', 'Branch available physical cash reconciles to sum of branch custody accounts', () => {
  const br1 = paymentAccountMockService.getPhysicalCashCustodyBreakdown('BR-001');
  const br1AccSum = paymentAccountMockService
    .getAccounts('BR-001')
    .filter((a) => a.type === 'PHYSICAL_CASH' && a.status === 'ACTIVE')
    .reduce((s, a) => s + a.currentBalance, 0);
  assert(approx(br1.totalPhysicalCash, br1AccSum), 'BR-001 cash breakdown mismatch');
  return `BR-001 Physical Cash Rs ${br1.totalPhysicalCash.toLocaleString()} reconciles 100% with active BR-001 cash accounts.`;
});

// H. Sales user custody remains individually attributable
runCase('H', 'Sales user custody remains individually attributable in branch user drilldown', () => {
  const userRows = accountReportService.getUserCashCustodyDetails('BR-001', todayRange);
  const salesRows = userRows.filter((u) => u.custodyTier === 'SALES_CUSTODY');
  assert(salesRows.length > 0 && salesRows[0].userId === 'USR-SL-001', 'Sales custodian attribution missing');
  assert(typeof salesRows[0].expectedBalance === 'number' && typeof salesRows[0].carryForward === 'number', 'Shift/carry metrics missing');
  return `Sales user ${salesRows[0].userName} custody individually tracked (Current Rs ${salesRows[0].currentCustody.toLocaleString()}).`;
});

// Prepare a controlled Rs 20,000 Inter-Branch Cash Transfer (BR-001 Safe ACC-010 -> BR-002 Safe ACC-011)
const coBeforeDispatch = paymentAccountMockService.getPhysicalCashCustodyBreakdown('ALL');
const br1BeforeDispatch = paymentAccountMockService.getPhysicalCashCustodyBreakdown('BR-001');
const br2BeforeDispatch = paymentAccountMockService.getPhysicalCashCustodyBreakdown('BR-002');
const incomeBeforeTransfer = financialReportService.getIncomeStatement('ALL', todayRange);

const dispatchRes = interBranchCashTransferMockService.initiateAndDispatch({
  sourceAccountId: 'ACC-010', // BR-001 Management Safe
  destinationAccountId: 'ACC-011', // BR-002 Management Safe
  amount: 20000,
  reason: 'Rebalance Branch 2 safe float',
  notes: 'Sealed pouch #A20',
  initiatedByUserId: superAdmin.id,
  initiatedByName: superAdmin.fullName,
});
assert(dispatchRes.success && dispatchRes.transfer, `Dispatch failed: ${dispatchRes.error}`);
const cashTransfer = dispatchRes.transfer;

const coWhileTransit = paymentAccountMockService.getPhysicalCashCustodyBreakdown('ALL');
const br1WhileTransit = paymentAccountMockService.getPhysicalCashCustodyBreakdown('BR-001');
const br2WhileTransit = paymentAccountMockService.getPhysicalCashCustodyBreakdown('BR-002');
const dashTransit = dashboardMockService.getDashboardData('ALL');

// I. Cash Transfer dispatch decreases source available cash
runCase('I', 'Cash Transfer dispatch decreases source branch available cash', () => {
  assert(
    approx(br1WhileTransit.branchAvailableCash, br1BeforeDispatch.branchAvailableCash - 20000),
    'BR-001 available cash did not drop by 20,000'
  );
  return `BR-001 available cash decreased by Rs 20,000 to Rs ${br1WhileTransit.branchAvailableCash.toLocaleString()}.`;
});

// J. Dispatch increases Cash In Transit
runCase('J', 'Cash Transfer dispatch increases Cash In Transit', () => {
  assert(
    approx(coWhileTransit.cashInTransit, coBeforeDispatch.cashInTransit + 20000),
    'Company Cash In Transit did not rise by 20,000'
  );
  assert(
    approx(dashTransit.kpis.cashInTransit || 0, coWhileTransit.cashInTransit),
    'Dashboard cashInTransit KPI mismatch'
  );
  return `Company Cash In Transit increased by Rs 20,000 (Status IN_TRANSIT).`;
});

// K. Dispatch leaves company total physical cash unchanged
runCase('K', 'Cash Transfer dispatch leaves Company Total Physical Cash unchanged', () => {
  assert(
    approx(coWhileTransit.totalPhysicalCash, coBeforeDispatch.totalPhysicalCash),
    `Expected ${coBeforeDispatch.totalPhysicalCash}, got ${coWhileTransit.totalPhysicalCash}`
  );
  return `Company Total Physical Cash remained Rs ${coWhileTransit.totalPhysicalCash.toLocaleString()}.`;
});

// Y. In-transit cash appears in company total but not destination available cash before receipt
runCase('Y', 'In-transit cash appears in company total but NOT destination available cash before receipt', () => {
  assert(
    approx(br2WhileTransit.branchAvailableCash, br2BeforeDispatch.branchAvailableCash),
    'BR-002 available cash prematurely increased before receipt!'
  );
  assert(approx(br2WhileTransit.cashInTransitInbound, 20000), 'BR-002 inbound transit visibility missing');
  assert(approx(coWhileTransit.cashInTransit, 20000), 'Company transit must equal 20,000');
  return 'Confirmed BR-002 available cash excluded IN_TRANSIT cash while inbound notice + Company total tracked Rs 20,000.';
});

// Now receive the Rs 20,000 Cash Transfer at BR-002 by adminBr2
const receiveRes = interBranchCashTransferMockService.receiveTransfer(cashTransfer.id, {
  id: adminBr2.id,
  fullName: adminBr2.fullName,
});
assert(receiveRes.success && receiveRes.transfer, `Receive failed: ${receiveRes.error}`);

const coAfterReceive = paymentAccountMockService.getPhysicalCashCustodyBreakdown('ALL');
const br2AfterReceive = paymentAccountMockService.getPhysicalCashCustodyBreakdown('BR-002');
const incomeAfterTransfer = financialReportService.getIncomeStatement('ALL', todayRange);

// L. Receipt decreases Cash In Transit
runCase('L', 'Receiving Cash Transfer clears Cash In Transit back down', () => {
  assert(
    approx(coAfterReceive.cashInTransit, coBeforeDispatch.cashInTransit),
    'Cash In Transit did not return to baseline after receipt'
  );
  return `Cash In Transit cleared to Rs ${coAfterReceive.cashInTransit.toLocaleString()} after BR-002 confirmation.`;
});

// M. Receipt increases destination branch cash
runCase('M', 'Receiving Cash Transfer credits destination branch available cash', () => {
  assert(
    approx(br2AfterReceive.branchAvailableCash, br2BeforeDispatch.branchAvailableCash + 20000),
    'BR-002 available cash did not increase by 20,000'
  );
  return `BR-002 available cash rose +Rs 20,000 to Rs ${br2AfterReceive.branchAvailableCash.toLocaleString()}.`;
});

// N. Receipt leaves company total physical cash unchanged
runCase('N', 'Receiving Cash Transfer leaves Company Total Physical Cash unchanged', () => {
  assert(
    approx(coAfterReceive.totalPhysicalCash, coBeforeDispatch.totalPhysicalCash),
    'Company Total Physical Cash changed after receipt'
  );
  return `Company Total Physical Cash remained Rs ${coAfterReceive.totalPhysicalCash.toLocaleString()}.`;
});

// O, P, Q. Cash Transfer creates zero revenue, zero expense, zero profit
runCase('O', 'Inter-Branch Cash Transfer creates ZERO Revenue', () => {
  assert(approx(incomeAfterTransfer.netRetailSales, incomeBeforeTransfer.netRetailSales), 'Net sales changed');
  assert(
    approx(incomeAfterTransfer.totalServiceIncome, incomeBeforeTransfer.totalServiceIncome),
    'Service income changed'
  );
  return 'Revenue = 0 verified.';
});

runCase('P', 'Inter-Branch Cash Transfer creates ZERO Operating Expense', () => {
  assert(
    approx(incomeAfterTransfer.operatingExpenses, incomeBeforeTransfer.operatingExpenses),
    'Operating expense changed'
  );
  return 'Expense = 0 verified.';
});

runCase('Q', 'Inter-Branch Cash Transfer creates ZERO Operating Profit', () => {
  assert(
    approx(incomeAfterTransfer.operatingProfit, incomeBeforeTransfer.operatingProfit),
    'Operating profit changed'
  );
  return 'Operating Profit = 0 verified.';
});

// R. Another branch's cash cannot be silently consumed
runCase('R', 'Another branch cash account cannot be silently consumed by BR-002 expenses or supplier payments', () => {
  const catId = expenseCategoryMockService.getActiveCategories()[0].id;
  const badExp = expenseMockService.createExpense({
    branchId: 'BR-002',
    branchName: 'North Plaza Branch',
    categoryId: catId,
    amount: 500,
    paymentAccountId: 'ACC-010', // Belongs to BR-001!
    payeeVendor: 'Test Vendor',
    description: 'Cross branch attempt',
    userId: superAdmin.id,
    userName: superAdmin.fullName,
    userRole: superAdmin.role,
  });
  assert(!badExp.success, 'Using BR-001 cash account for BR-002 expense must be rejected');

  const supp = supplierMockService.getSuppliers(true)[0];
  let badSuppPay = false;
  try {
    supplierPaymentMockService.postPayment(
      {
        supplierId: supp.id,
        amount: 100,
        paymentAccountId: 'ACC-010', // Belongs to BR-001!
        branchId: 'BR-002',
        allowAdvance: true,
      },
      { id: superAdmin.id, fullName: superAdmin.fullName, role: superAdmin.role }
    );
  } catch {
    badSuppPay = true;
  }
  assert(badSuppPay, 'Using BR-001 cash account for BR-002 supplier payment must fail');
  return 'Cross-branch silent cash consumption strictly rejected for both Expenses and Supplier Payments.';
});

// S. Authorized Super Admin can transfer Branch A -> Branch B
runCase('S', 'Super Admin can relocate Branch A Super Admin Custody -> Branch B Admin/Safe cleanly', () => {
  const tr = interBranchCashTransferMockService.initiateAndDispatch({
    sourceAccountId: 'ACC-012', // Super Admin Custody (BR-001)
    destinationAccountId: 'ACC-011', // North Safe (BR-002)
    amount: 2000,
    reason: 'Super Admin float allocation to North Branch',
    initiatedByUserId: superAdmin.id,
    initiatedByName: superAdmin.fullName,
  });
  assert(tr.success && tr.transfer, 'Super Admin cross-branch transfer dispatch failed');
  const rec = interBranchCashTransferMockService.receiveTransfer(tr.transfer.id, {
    id: superAdmin.id,
    fullName: superAdmin.fullName,
  });
  assert(rec.success, 'Super Admin transfer receipt failed');
  return `Super Admin transferred Rs 2,000 cleanly from BR-001 SA Custody -> BR-002 Safe (${tr.transfer.transferNo}).`;
});

// T. Admin cannot debit unauthorized branch
runCase('T', 'Admin BR-002 cannot initiate or debit cash transfer from unauthorized BR-001', () => {
  const blocked = interBranchCashTransferMockService.initiateAndDispatch({
    sourceAccountId: 'ACC-010', // BR-001 Safe
    destinationAccountId: 'ACC-011', // BR-002 Safe
    amount: 1000,
    reason: 'Unauthorized debit attempt',
    initiatedByUserId: adminBr2.id,
    initiatedByName: adminBr2.fullName,
  });
  assert(!blocked.success, 'Admin BR-002 debiting BR-001 must fail');
  return 'Unauthorized cross-branch debit by BR-002 Admin rejected cleanly.';
});

// U. Cash Transfer preserves source/destination actors
runCase('U', 'Inter-Branch Cash Transfer preserves InitiatedBy, DispatchedBy, ReceivedBy & Custodians', () => {
  assert(
    cashTransfer.initiatedByUserId === superAdmin.id &&
      cashTransfer.dispatchedByUserId === superAdmin.id &&
      cashTransfer.receivedByUserId === adminBr2.id &&
      cashTransfer.sourceBranchId === 'BR-001' &&
      cashTransfer.destinationBranchId === 'BR-002',
    'Actor or branch metadata incomplete'
  );
  return `Preserved Initiated=${cashTransfer.initiatedByName}, Dispatched=${cashTransfer.dispatchedByName}, Received=${cashTransfer.receivedByName}.`;
});

// V. Stock Transfer remains independent of Cash Transfer
runCase('V', 'Inter-Branch Stock Transfer and Cash Transfer stay separate workflows & services', () => {
  const cashCountBefore = interBranchCashTransferMockService.getTransfers('ALL').length;
  const stockTr = branchStockTransferMockService.createTransfer(
    'BR-001',
    'BR-002',
    [{ productId: 'prod-cbl-01', quantity: 1 }],
    adminBr1.fullName,
    'Stock rebalance only'
  );
  assert(stockTr.transferNo.startsWith('TRF-'), 'Stock transfer creation failed');
  assert(
    interBranchCashTransferMockService.getTransfers('ALL').length === cashCountBefore,
    'Stock transfer polluted Cash Transfer ledger'
  );
  return `Stock Transfer ${stockTr.transferNo} created cleanly with zero overlap with CTRF Cash Transfers.`;
});

// W. Settlement remains independent of Cash Transfer
runCase('W', 'Settlement (Till -> Safe) and Cash Transfer (Branch -> Branch) remain distinct', () => {
  const cashCountBefore = interBranchCashTransferMockService.getTransfers('ALL').length;
  const sub = settlementMockService.submitSettlement({
    shiftId: shiftSalesBr1.id,
    userId: salesBr1.id,
    userName: salesBr1.fullName,
    userRole: salesBr1.role,
    branchId: 'BR-001',
    branchName: 'Main Branch',
    sourceAccountId: 'ACC-001',
    handoverAmount: 100,
    submittedAmount: 100,
    notes: 'Routine till settlement',
  });
  assert(sub.success && sub.settlement, 'Settlement submission failed');
  assert(
    interBranchCashTransferMockService.getTransfers('ALL').length === cashCountBefore,
    'Settlement polluted Cash Transfer service'
  );
  return `Settlement ${sub.settlement.id} remained cleanly separated from Inter-Branch Cash Transfers.`;
});

// X. Company reconciliation cancels completed inter-branch cash transfer
runCase('X', 'Company Daily Reconciliation nets completed Inter-Branch Cash Transfers cleanly', () => {
  const reconAll = dailyReconciliationService.getReconciliation('ALL', todayRange);
  assert(
    approx((reconAll.cashReconciliation.cashTransfersIn || 0) - (reconAll.cashReconciliation.cashTransfersOut || 0), 0),
    'Completed inter-branch cash transfer did not cancel internally at Company ALL reconciliation'
  );
  assert(
    approx(reconAll.cashReconciliation.cashInTransitAmount || 0, 0),
    'Transit should be 0 when all transfers received'
  );
  return 'Company Daily Reconciliation cancelled completed inter-branch cash transfers with zero distortion.';
});

// Z. Shared digital branch allocation transfer does not change company account total
runCase('Z', 'Shared Digital Account Branch Allocation Transfer moves BR-001 -> BR-002 slice without changing company total', () => {
  const createShared = paymentAccountMockService.createSharedAccount(
    {
      name: 'Shared Corporate Easypaisa',
      type: 'EASYPAISA',
      provider: 'Easypaisa',
      accountNumber: '03450001199',
      branchAllocations: [
        { branchId: 'BR-001', branchName: 'Main Branch', openingBalance: 40000 },
        { branchId: 'BR-002', branchName: 'North Plaza Branch', openingBalance: 10000 },
      ],
    },
    { id: superAdmin.id, fullName: superAdmin.fullName }
  );
  assert(createShared.success && createShared.master && createShared.allocations?.length === 2, 'Shared account creation failed');
  const masterId = createShared.master.accountId;
  const s1 = createShared.allocations[0];
  const s2 = createShared.allocations[1];
  const compBefore = paymentAccountMockService.getCompanyOperationalBalanceForMaster(masterId);
  assert(approx(compBefore, 50000), 'Initial shared total expected 50,000');

  const allocMove = accountTransferMockService.executeSharedBranchAllocationTransfer({
    masterAccountId: masterId,
    fromSliceAccountId: s1.accountId,
    toSliceAccountId: s2.accountId,
    amount: 15000,
    userId: superAdmin.id,
    userName: superAdmin.fullName,
    notes: 'Shift digital operational allocation to North Plaza',
  });
  assert(allocMove.success, `Shared allocation transfer failed: ${allocMove.error}`);
  const compAfter = paymentAccountMockService.getCompanyOperationalBalanceForMaster(masterId);
  assert(approx(compAfter, compBefore), 'Company operational balance changed on shared allocation transfer');
  const updatedS1 = paymentAccountMockService.getAccountById(s1.accountId)!;
  const updatedS2 = paymentAccountMockService.getAccountById(s2.accountId)!;
  assert(approx(updatedS1.currentBalance, 25000) && approx(updatedS2.currentBalance, 25000), 'Slice balances mismatch');
  return 'Shared account moved Rs 15,000 BR-001 -> BR-002 (25k / 25k); company balance stayed Rs 50,000 with zero duplicate account.';
});

// AA. Dashboard Full Breakdown equals canonical cash accounts
runCase('AA', 'Dashboard Full Breakdown branch matrix & totals reconcile 100% with canonical cash accounts', () => {
  const dashAll = dashboardMockService.getDashboardData('ALL');
  const matrix = accountReportService.getBranchPhysicalCashMatrix('ALL', todayRange);
  const sumBranches = matrix.reduce((s, r) => s + r.branchAvailableTotal, 0);
  const sumTransit = matrix.reduce((s, r) => s + r.cashInTransitOutbound, 0);
  assert(approx(sumBranches + sumTransit, dashAll.kpis.totalPhysicalCash), 'Dashboard vs Full Breakdown matrix mismatch');
  return `Full Breakdown sum Rs ${(sumBranches + sumTransit).toLocaleString()} === Dashboard Total Rs ${dashAll.kpis.totalPhysicalCash.toLocaleString()}.`;
});

// AB. No branch transaction posts with branchId = ALL across domain services
runCase('AB', 'No branch transaction can post with branchId = ALL across domain services', () => {
  const expAll = expenseMockService.createExpense({
    branchId: 'ALL',
    branchName: 'All Branches',
    categoryId: expenseCategoryMockService.getActiveCategories()[0].id,
    amount: 100,
    paymentAccountId: 'ACC-001',
    payeeVendor: 'Test',
    description: 'ALL blocked check',
    userId: superAdmin.id,
    userName: superAdmin.fullName,
    userRole: superAdmin.role,
  });
  assert(!expAll.success, 'Expense with ALL must fail');

  const elAll = easyLoadMockService.postTransaction({
    providerId: 'ELP-01',
    providerName: 'Jazz',
    loadAccountId: 'ACC-004',
    customerMobile: '03001234567',
    faceValue: 100,
    collectionAccountId: 'ACC-001',
    branchId: 'ALL',
    branchName: 'All Branches',
    counterId: 'CTR-01',
    counterName: 'Counter 1',
    shiftId: shiftSaBr1.id,
    userId: superAdmin.id,
    userName: superAdmin.fullName,
    userRole: superAdmin.role,
  });
  assert(!elAll.success, 'Easy Load with ALL must fail');

  const msAll = moneyServiceMockService.postTransaction({
    transactionType: 'SEND_MONEY',
    providerId: 'PROV-JC',
    providerName: 'JazzCash',
    serviceAmount: 1000,
    manualFeeOverride: 50,
    officialReference: 'TID-ALL-CHK',
    customerName: 'Walk-in Customer',
    customerMobile: '03001234567',
    sourceAccountId: 'ACC-002',
    cashAccountId: 'ACC-001',
    branchId: 'ALL',
    branchName: 'All Branches',
    counterId: 'CTR-01',
    counterName: 'Counter 1',
    shiftId: shiftSaBr1.id,
    userId: superAdmin.id,
    userName: superAdmin.fullName,
    userRole: superAdmin.role,
  });
  assert(!msAll.success, 'Money Service with ALL must fail');

  const itAll = accountTransferMockService.executeTransfer({
    fromAccountId: 'ACC-001',
    toAccountId: 'ACC-010',
    amount: 100,
    branchId: 'ALL',
    branchName: 'ALL',
    userId: superAdmin.id,
    userName: superAdmin.fullName,
  });
  assert(!itAll.success, 'Internal Transfer with ALL must fail');

  let purAll = false;
  try {
    purchaseMockService.postPurchase(
      {
        supplierId: supplierMockService.getSuppliers(true)[0].id,
        supplierInvoiceNo: 'ALL-CHK',
        branchId: 'ALL',
        items: [],
        paymentMode: 'CREDIT',
        paidAmount: 0,
      },
      { id: superAdmin.id, fullName: superAdmin.fullName, role: superAdmin.role }
    );
  } catch {
    purAll = true;
  }
  assert(purAll, 'Purchase with ALL must fail');

  let movAll = false;
  try {
    stockMovementMockService.postMovement({
      productId: 'prod-cbl-01',
      branchId: 'ALL',
      movementType: 'ADJUSTMENT_IN',
      quantity: 1,
      unitCostSnapshot: 100,
      sourceType: 'ADJUSTMENT',
      sourceReference: 'ALL-CHK',
      userId: superAdmin.id,
    });
  } catch {
    movAll = true;
  }
  assert(movAll, 'Stock movement with ALL must fail');

  return 'Confirmed branchId=ALL strictly blocked on POS Sale, Expense, Easy Load, Money Service, Internal Transfer, Purchase & Stock Movement.';
});

console.log(`\nFINAL CASH & BRANCH ALIGNMENT SUMMARY: ${passed} / ${passed + failed} PASSED\n`);
if (failed > 0) {
  process.exit(1);
}
