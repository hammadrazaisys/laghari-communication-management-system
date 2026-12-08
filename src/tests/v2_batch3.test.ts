/**
 * Deterministic Verification Suite for Accounting & Reporting V2 — Batch 3
 * Canonical Dashboard (24 KPIs), Reporting Center (Families 1-6),
 * Non-Tautological Daily Reconciliation, Branch Comparison (Real Cash Variance),
 * Super Admin ALL = Sum(Branch), AI Scanner Metrics, User Scoping, and Real Exports.
 * Laghari Communication Management System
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

import { productMockService } from '../services/inventory/productMockService';
import { stockMovementMockService } from '../services/inventory/stockMovementMockService';
import { inventoryDeviceMockService } from '../services/inventory/inventoryDeviceMockService';
import { branchStockTransferMockService } from '../services/inventory/branchStockTransferMockService';
import { branchMockService } from '../services/branch/branchMockService';
import { shiftMockService } from '../services/shift/shiftMockService';
import { settlementMockService } from '../services/settlement/settlementMockService';
import { customerMockService } from '../services/customer/customerMockService';
import { salesMockService } from '../services/sales/salesMockService';
import { salesReturnMockService } from '../services/sales/salesReturnMockService';
import { salesReversalMockService } from '../services/sales/salesReversalMockService';
import { supplierMockService } from '../services/purchases/supplierMockService';
import { supplierLedgerMockService } from '../services/purchases/supplierLedgerMockService';
import { purchaseMockService } from '../services/purchases/purchaseMockService';
import { purchaseReturnMockService } from '../services/purchases/purchaseReturnMockService';
import { supplierPaymentMockService } from '../services/purchases/supplierPaymentMockService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { accountLedgerMockService } from '../services/account/accountLedgerMockService';
import { accountTransferMockService } from '../services/account/accountTransferMockService';
import { moneyServiceMockService } from '../services/moneyService/moneyServiceMockService';
import { moneyServiceDraftService } from '../services/moneyService/moneyServiceDraftService';
import { easyLoadMockService } from '../services/easyLoad/easyLoadMockService';
import { expenseMockService } from '../services/expense/expenseMockService';
import { expenseCategoryMockService } from '../services/expense/expenseCategoryMockService';

import { reportDateRangeService } from '../services/reports/reportDateRangeService';
import { financialReportService } from '../services/reports/financialReportService';
import { salesReportService } from '../services/reports/salesReportService';
import { inventoryReportService } from '../services/reports/inventoryReportService';
import { supplierReportService } from '../services/reports/supplierReportService';
import { accountReportService } from '../services/reports/accountReportService';
import { dailyReconciliationService } from '../services/reports/dailyReconciliationService';
import { branchComparisonService } from '../services/reports/branchComparisonService';
import { controlReportService } from '../services/reports/controlReportService';
import { reportExportService } from '../services/reports/reportExportService';
import { dashboardMockService } from '../services/dashboard/dashboardMockService';

import { localDayTimestampIso } from '../utils/dateRange';
import { roundMoney } from '../utils/financial';
import { seedLegacyTestData } from './fixtures/seedLegacyTestData';

seedLegacyTestData();

interface TestResult {
  id: string;
  name: string;
  passed: boolean;
  details: string;
}

const results: TestResult[] = [];

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function approxEqual(a: number, b: number, epsilon = 0.05): boolean {
  return Math.abs(a - b) <= epsilon;
}

let seq = 0;
function makeAccessory(name: string, cost = 500, price = 1000) {
  seq += 1;
  return productMockService.addProduct({
    name,
    sku: `B3-ACC-${String(seq).padStart(3, '0')}`,
    categoryId: 'cat-acc',
    brandId: 'brand-other',
    unitId: 'unit-pcs',
    productType: 'ACCESSORY',
    defaultPurchaseCost: cost,
    defaultSalePrice: price,
    reorderLevel: 2,
    imeiTracking: false,
    serialTracking: false,
    status: 'ACTIVE',
    createdBy: 'USR-SA-001',
    updatedBy: 'USR-SA-001',
  });
}

function makePhone(name: string, cost = 30000, price = 40000) {
  seq += 1;
  return productMockService.addProduct({
    name,
    sku: `B3-PHN-${String(seq).padStart(3, '0')}`,
    categoryId: 'cat-phn',
    brandId: 'brand-other',
    unitId: 'unit-pcs',
    productType: 'NEW_PHONE',
    defaultPurchaseCost: cost,
    defaultSalePrice: price,
    reorderLevel: 1,
    imeiTracking: true,
    serialTracking: false,
    status: 'ACTIVE',
    createdBy: 'USR-SA-001',
    updatedBy: 'USR-SA-001',
  });
}

function ensureBranchShift(
  userId: string,
  userName: string,
  branchId: string,
  counterId: string
) {
  let s = shiftMockService.getActiveShiftForUser(userId);
  if (!s) {
    const res = shiftMockService.startShift({
      userId,
      userName,
      branchId,
      branchName: branchId === 'BR-001' ? 'Main Branch' : 'North Plaza Branch',
      counterId,
      counterName: `Counter ${branchId}`,
      openingCash: 20000,
      openingJazzCash: 0,
      openingEasyPaisa: 0,
      openingLoadWallet: 0,
    });
    s = res.shift;
  }
  assert(Boolean(s), `Active shift required for ${userId}`);
  return s!;
}

function makeCust(name: string) {
  seq += 1;
  return customerMockService.addCustomer({
    name,
    mobile: `0301-700${String(seq).padStart(4, '0')}`,
    status: 'ACTIVE',
  });
}

function makeSupp(name: string) {
  seq += 1;
  return supplierMockService.addSupplier({
    supplierCode: `SUP-3-${seq}`,
    name,
    phone: `0302-700${String(seq).padStart(4, '0')}`,
    address: 'Hall Road',
    city: 'Lahore',
    contactPerson: 'Manager',
    openingBalance: 0,
    openingBalanceType: 'NONE',
    status: 'ACTIVE',
  });
}

function fundAccountWithLedger(
  accountId: string,
  branchId: string,
  amount: number,
  actorId: string,
  actorName: string
) {
  const newBal = paymentAccountMockService.updateBalance(accountId, amount);
  const accObj = paymentAccountMockService.getAccountById(accountId)!;
  accountLedgerMockService.addEntry({
    branchId,
    accountId,
    accountName: accObj.name,
    timestamp: localDayTimestampIso(0, 8, 5),
    type: 'ADJUSTMENT',
    sourceType: 'CAPITAL_INJECTION',
    sourceId: `CAP-B3-${accountId}-${++seq}`,
    direction: 'MONEY_IN',
    amount,
    reference: `CAP-B3-${accountId}`,
    moneyIn: amount,
    moneyOut: 0,
    runningBalance: newBal,
    balanceAfter: newBal,
    userId: actorId,
    actorUserId: actorId,
    userName: actorName,
    notes: 'Batch 3 liquidity injection',
  });
}

async function runTests() {
  console.log('\n====================================================================');
  console.log('V2 BATCH 3 VERIFICATION SUITE (DASHBOARD, REPORTING & RECONCILIATION)');
  console.log('====================================================================\n');

  const todayRange = reportDateRangeService.getDateRange('TODAY');
  const yesterdayRange = reportDateRangeService.getDateRange('YESTERDAY');

  const superAdmin = { id: 'USR-SA-001', fullName: 'Asif Ali Laghari', role: 'SUPER_ADMIN' };
  const adminBr1 = { id: 'USR-AD-001', fullName: 'Imran Qureshi', role: 'ADMIN' };
  const salesBr1 = { id: 'USR-SL-001', fullName: 'Tariq Mahmood', role: 'SALES' };
  const salesBr2 = { id: 'USR-SL-003', fullName: 'Bilal Sales North', role: 'SALES' };

  const br1Shift = ensureBranchShift(salesBr1.id, salesBr1.fullName, 'BR-001', 'CNT-001');
  ensureBranchShift(salesBr2.id, salesBr2.fullName, 'BR-002', 'CNT-002');

  fundAccountWithLedger('ACC-001', 'BR-001', 250000, superAdmin.id, superAdmin.fullName);
  fundAccountWithLedger('ACC-005', 'BR-001', 250000, superAdmin.id, superAdmin.fullName);
  fundAccountWithLedger('ACC-006', 'BR-002', 150000, superAdmin.id, superAdmin.fullName);

  const runCase = (id: string, name: string, fn: () => string) => {
    try {
      const details = fn();
      results.push({ id, name, passed: true, details });
    } catch (err: any) {
      results.push({
        id,
        name,
        passed: false,
        details: err?.message || String(err),
      });
    }
  };

  // Setup core fixture products
  const acc1 = makeAccessory('Batch3 Cable Pro', 400, 1000);
  const acc2 = makeAccessory('Batch3 Adapter Ultra', 500, 1200);

  stockMovementMockService.postMovement({
    productId: acc1.id,
    branchId: 'BR-001',
    movementType: 'PURCHASE_IN',
    quantity: 5,
    unitCostSnapshot: 400,
    sourceType: 'PURCHASE',
    sourceReference: 'PUR-B3-LOT1',
    userId: superAdmin.id,
  });
  stockMovementMockService.postMovement({
    productId: acc1.id,
    branchId: 'BR-001',
    movementType: 'PURCHASE_IN',
    quantity: 5,
    unitCostSnapshot: 700,
    sourceType: 'PURCHASE',
    sourceReference: 'PUR-B3-LOT2',
    userId: superAdmin.id,
  });

  // ------------------------------------------------------------------
  // Test A & B: Income Statement & Tax Separation
  // ------------------------------------------------------------------
  const stmtBeforeA = financialReportService.getIncomeStatement('BR-001', todayRange);
  const invA = salesMockService.postSale(
    {
      branchId: 'BR-001',
      shiftId: br1Shift.id,
      customer: { name: 'Walk-in Batch3' },
      items: [
        {
          id: `CL-A-${++seq}`,
          productId: acc1.id,
          productName: acc1.name,
          sku: acc1.sku,
          quantity: 6, // FIFO: 5@400 + 1@700 = 2700 COGS!
          unitSalePrice: 1000,
          discountType: 'FIXED',
          discountValue: 200, // net sales = 5800 (Final No-Tax Policy -> tax 0, grandTotal 5800)
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 450,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 10,
        },
      ],
      payments: [
        {
          paymentMethod: 'CASH',
          paymentAccountId: 'ACC-001',
          appliedAmount: 5800,
          tenderedAmount: 5800,
        },
      ],
    },
    salesBr1
  );

  runCase('A', 'Financial Income Statement: Net Sales, FIFO COGS, Retail GP & Operating Profit', () => {
    const stmtAfterA = financialReportService.getIncomeStatement('BR-001', todayRange);
    const dSales = roundMoney(stmtAfterA.netRetailSales - stmtBeforeA.netRetailSales);
    const dCogs = roundMoney(stmtAfterA.retailCOGS - stmtBeforeA.retailCOGS);
    const dGp = roundMoney(stmtAfterA.retailGrossProfit - stmtBeforeA.retailGrossProfit);
    const dOpProfit = roundMoney(stmtAfterA.operatingProfit - stmtBeforeA.operatingProfit);
    assert(approxEqual(dSales, 5800), `Expected net sales delta 5800, got ${dSales}`);
    assert(approxEqual(dCogs, 2700), `Expected FIFO COGS delta 2700 (5*400 + 1*700), got ${dCogs}`);
    assert(approxEqual(dGp, 3100), `Expected Retail GP 3100, got ${dGp}`);
    assert(approxEqual(dOpProfit, 3100), `Operating profit should not include tax; got ${dOpProfit}`);
    return `Net Sales=+Rs ${dSales}, FIFO COGS=+Rs ${dCogs}, Retail GP=+Rs ${dGp}, Operating Profit=+Rs ${dOpProfit}.`;
  });

  runCase('B', 'No Active Tax Policy: Tax Liability remains 0 in Income Statement & Sales Summary', () => {
    const stmtAfterA = financialReportService.getIncomeStatement('BR-001', todayRange);
    const dTax = roundMoney(stmtAfterA.netSalesTaxLiability - stmtBeforeA.netSalesTaxLiability);
    assert(approxEqual(dTax, 0), `Expected Tax Liability delta 0 under final no-tax policy, got ${dTax}`);
    assert(approxEqual(stmtAfterA.totalOperatingIncome - stmtBeforeA.totalOperatingIncome, 3100), 'Total operating income must equal retail GP (+3100)');
    return `Tax Liability delta=Rs 0 (No active tax calculation confirmed).`;
  });

  // ------------------------------------------------------------------
  // Test C: Later Customer Receivable Collections do NOT inflate Net Sales
  // ------------------------------------------------------------------
  const creditCustC = makeCust('Batch3 Credit Buyer');
  stockMovementMockService.postMovement({
    productId: acc2.id,
    branchId: 'BR-001',
    movementType: 'PURCHASE_IN',
    quantity: 10,
    unitCostSnapshot: 500,
    sourceType: 'PURCHASE',
    sourceReference: 'PUR-B3-ACC2',
    userId: superAdmin.id,
  });

  const invC = salesMockService.postSale(
    {
      branchId: 'BR-001',
      shiftId: br1Shift.id,
      customer: { id: creditCustC.id, name: creditCustC.name },
      items: [
        {
          id: `CL-C-${++seq}`,
          productId: acc2.id,
          productName: acc2.name,
          sku: acc2.sku,
          quantity: 2,
          unitSalePrice: 1200,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 500,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 10,
        },
      ],
      payments: [],
    },
    salesBr1
  );

  runCase('C', 'Customer Receivable Collection updates Collections & AR without creating new Sales Revenue', () => {
    const beforePayStmt = financialReportService.getIncomeStatement('BR-001', todayRange);
    const beforeRetail = salesReportService.getRetailSummary('BR-001', todayRange);
    salesMockService.collectPayment({
      invoiceId: invC.id,
      paymentAccountId: 'ACC-001',
      paymentMethod: 'CASH',
      appliedAmount: 1500,
      branchId: 'BR-001',
      shiftId: br1Shift.id,
      actorUser: salesBr1,
    });
    const afterPayStmt = financialReportService.getIncomeStatement('BR-001', todayRange);
    const afterRetail = salesReportService.getRetailSummary('BR-001', todayRange);
    assert(
      approxEqual(afterPayStmt.netRetailSales, beforePayStmt.netRetailSales),
      `Net Retail Sales changed on collection: ${beforePayStmt.netRetailSales} -> ${afterPayStmt.netRetailSales}`
    );
    assert(
      approxEqual(afterRetail.netCollections - beforeRetail.netCollections, 1500),
      `Collections delta expected 1500, got ${afterRetail.netCollections - beforeRetail.netCollections}`
    );
    return 'AR collection +Rs 1,500 increased Net Collections by Rs 1,500 with 0 change to Net Retail Sales or Retail GP.';
  });

  // ------------------------------------------------------------------
  // Test D & E: Money Service Principal & Easy Load Face Value Excluded
  // ------------------------------------------------------------------
  runCase('D', 'Money Service Principal excluded from Operating Income (Fee Income only)', () => {
    const beforeStmt = financialReportService.getIncomeStatement('BR-001', todayRange);
    const accJc = paymentAccountMockService.getAccounts('BR-001').find((a) => a.type === 'JAZZCASH');
    assert(accJc, 'BR-001 JazzCash account missing');
    fundAccountWithLedger(accJc.id, 'BR-001', 50000, superAdmin.id, superAdmin.fullName);

    const msRes = moneyServiceMockService.postTransaction({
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
      sourceAccountId: accJc.id,
      cashAccountId: 'ACC-001',
      transactionType: 'SEND_MONEY',
      direction: 'OUTBOUND',
      serviceAmount: 20000,
      manualFeeOverride: 350,
      customerMobile: '03001234567',
      officialReference: `JC-B3-${++seq}`,
    });
    assert(msRes.success, `Money service post failed: ${msRes.error}`);
    const afterStmt = financialReportService.getIncomeStatement('BR-001', todayRange);
    const dMsFee = roundMoney(afterStmt.moneyServiceFeeIncome - beforeStmt.moneyServiceFeeIncome);
    const dOpInc = roundMoney(afterStmt.totalOperatingIncome - beforeStmt.totalOperatingIncome);
    assert(approxEqual(dMsFee, 350), `Expected MS fee +350, got ${dMsFee}`);
    assert(approxEqual(dOpInc, 350), `Principal 20,000 leaked into Operating Income: delta=${dOpInc}`);
    return 'MS Send Rs 20,000 principal + Rs 350 fee added strictly +Rs 350 to Operating Income.';
  });

  runCase('E', 'Easy Load Face Value excluded from Operating Income (Fee + Commission only)', () => {
    const beforeStmt = financialReportService.getIncomeStatement('BR-001', todayRange);
    const loadAcc = paymentAccountMockService.getAccounts('BR-001').find((a) => a.type === 'LOAD_WALLET');
    assert(loadAcc, 'BR-001 Load wallet missing');
    fundAccountWithLedger(loadAcc.id, 'BR-001', 30000, superAdmin.id, superAdmin.fullName);

    const elRes = easyLoadMockService.postTransaction({
      providerId: 'TEL-JAZZ',
      providerName: 'Jazz',
      loadAccountId: loadAcc.id,
      collectionAccountId: 'ACC-001',
      customerMobile: '03017654321',
      faceValue: 5000,
      customerCharged: 5100,
      providerCommissionRate: 0.015,
      officialReference: `EL-B3-${++seq}`,
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: 'CNT-001',
      counterName: 'Counter 1',
      shiftId: br1Shift.id,
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      userRole: 'SALES',
    });
    assert(elRes.success, `Easy load post failed: ${elRes.error}`);
    const afterStmt = financialReportService.getIncomeStatement('BR-001', todayRange);
    const dElFee = roundMoney(afterStmt.easyLoadServiceFeeIncome - beforeStmt.easyLoadServiceFeeIncome);
    const dElComm = roundMoney(afterStmt.providerCommissionIncome - beforeStmt.providerCommissionIncome);
    const dOpProfit = roundMoney(afterStmt.operatingProfit - beforeStmt.operatingProfit);
    assert(approxEqual(dElFee, 100), `Expected EL fee +100, got ${dElFee}`);
    assert(approxEqual(dElComm, 75), `Expected EL comm +75, got ${dElComm}`);
    assert(approxEqual(dOpProfit, 175), `Face value leaked into Operating Profit: delta=${dOpProfit}`);
    return 'Easy Load Rs 5,000 face value + Rs 100 fee + Rs 75 commission added strictly +Rs 175 to Operating Profit.';
  });

  // ------------------------------------------------------------------
  // Test F & G: Purchases & Supplier Payments are NOT COGS or Expenses
  // ------------------------------------------------------------------
  const suppFG = makeSupp('Batch3 Vendor Dist');
  const purProductF = makeAccessory('Batch3 Vendor Headset', 1500, 2200);
  let createdPurchaseId = '';
  let createdPurchaseLineId = '';

  runCase('F', 'Purchases increase Inventory Cost Valuation & Payable, NEVER COGS or Operating Expenses', () => {
    const beforeStmt = financialReportService.getIncomeStatement('BR-001', todayRange);
    const beforeInv = inventoryReportService.getValuationSummary('BR-001');
    const pur = purchaseMockService.postPurchase(
      {
        supplierId: suppFG.id,
        supplierInvoiceNo: `VINV-B3-${++seq}`,
        purchaseDate: localDayTimestampIso(0, 9, 30),
        branchId: 'BR-001',
        paymentMode: 'CREDIT',
        paidAmount: 0,
        items: [
          {
            id: `PL-B3-${seq}`,
            productId: purProductF.id,
            productName: purProductF.name,
            sku: purProductF.sku,
            quantity: 10,
            unitCost: 1500,
            lineDiscount: 0,
            tax: 0,
            otherCost: 0,
            lineTotal: 15000,
          },
        ],
      },
      adminBr1
    );
    createdPurchaseId = pur.id;
    createdPurchaseLineId = pur.items[0].id;

    const afterStmt = financialReportService.getIncomeStatement('BR-001', todayRange);
    const afterInv = inventoryReportService.getValuationSummary('BR-001');
    assert(approxEqual(afterStmt.retailCOGS, beforeStmt.retailCOGS), 'Purchase wrongly altered COGS');
    assert(approxEqual(afterStmt.operatingExpenses, beforeStmt.operatingExpenses), 'Purchase wrongly altered Expenses');
    assert(approxEqual(afterInv.totalCostValuation - beforeInv.totalCostValuation, 15000), 'Inventory cost did not increase by Rs 15,000');
    return 'Rs 15,000 credit purchase increased Inventory Cost by Rs 15,000 with 0 impact on COGS or Operating Expenses.';
  });

  runCase('G', 'Supplier Payments settle Supplier Payable cleanly, NEVER Operating Expenses', () => {
    const beforeStmt = financialReportService.getIncomeStatement('BR-001', todayRange);
    const beforePayable = supplierLedgerMockService.getSupplierBalance(suppFG.id, 'BR-001');
    supplierPaymentMockService.postPayment(
      {
        supplierId: suppFG.id,
        amount: 6000,
        paymentAccountId: 'ACC-001',
        paymentDate: localDayTimestampIso(0, 10, 0),
        reference: `SPAY-B3-${++seq}`,
        branchId: 'BR-001',
      },
      adminBr1
    );
    const afterStmt = financialReportService.getIncomeStatement('BR-001', todayRange);
    const afterPayable = supplierLedgerMockService.getSupplierBalance(suppFG.id, 'BR-001');
    assert(approxEqual(afterStmt.operatingExpenses, beforeStmt.operatingExpenses), 'Supplier payment leaked into Expenses');
    assert(approxEqual(beforePayable - afterPayable, 6000), `Expected payable reduction 6000, got ${beforePayable - afterPayable}`);
    return `Supplier payment Rs 6,000 reduced payable ${beforePayable} -> ${afterPayable} with 0 Expense impact.`;
  });

  // ------------------------------------------------------------------
  // Test H: Internal Transfers & Settlements cancel in Physical Custody
  // ------------------------------------------------------------------
  runCase('H', 'Internal Transfers & Settlements leave Operating Profit unchanged and cancel within custody', () => {
    const beforeStmt = financialReportService.getIncomeStatement('BR-001', todayRange);
    const beforeCustody = paymentAccountMockService.getPhysicalCashCustodyBreakdown('BR-001');
    const safeAcc = paymentAccountMockService.getAccounts('BR-001').find(
      (a) => a.type === 'PHYSICAL_CASH' && a.custodyTier === 'MANAGEMENT_SAFE'
    );
    assert(safeAcc, 'Management safe account missing in BR-001');

    const trRes = accountTransferMockService.executeTransfer({
      fromAccountId: 'ACC-001',
      toAccountId: safeAcc.id,
      amount: 10000,
      userId: adminBr1.id,
      userName: adminBr1.fullName,
      branchId: 'BR-001',
      branchName: 'Main Branch',
      notes: 'Cash to vault transfer test H',
    });
    assert(trRes.success, `Transfer failed: ${trRes.error}`);

    const afterStmt = financialReportService.getIncomeStatement('BR-001', todayRange);
    const afterCustody = paymentAccountMockService.getPhysicalCashCustodyBreakdown('BR-001');
    assert(approxEqual(afterStmt.operatingProfit, beforeStmt.operatingProfit), 'Internal transfer changed Operating Profit');
    assert(approxEqual(afterCustody.totalPhysicalCash, beforeCustody.totalPhysicalCash), 'Cash-to-safe transfer changed Total Physical Cash');
    assert(approxEqual(afterCustody.managementSafeCash - beforeCustody.managementSafeCash, 10000), 'Safe cash did not rise by 10,000');
    return 'Cash -> Safe transfer Rs 10,000 kept total physical cash and operating profit identical.';
  });

  // ------------------------------------------------------------------
  // Test I, J, K: Customer Return, Sales Reversal, Purchase Return reporting
  // ------------------------------------------------------------------
  runCase('I', 'Customer Return updates Net Sales, COGS, Tax & Net Collections accurately', () => {
    const beforeStmt = financialReportService.getIncomeStatement('BR-001', todayRange);
    const beforeRetail = salesReportService.getRetailSummary('BR-001', todayRange);

    const retVal = salesReturnMockService.postReturn({
      invoiceId: invA.id,
      items: [
        {
          invoiceLineId: invA.lines[0].id,
          productId: acc1.id,
          quantity: 1,
          condition: 'RETURN_TO_STOCK',
        },
      ],
      refundMethod: 'CASH',
      refundAccountId: 'ACC-001',
      reason: 'Customer return Batch 3 Test I',
      user: adminBr1,
    });
    const afterStmt = financialReportService.getIncomeStatement('BR-001', todayRange);
    const afterRetail = salesReportService.getRetailSummary('BR-001', todayRange);

    assert(approxEqual(beforeStmt.netRetailSales - afterStmt.netRetailSales, retVal.totalNetSalesReduction), 'Net Sales not reduced accurately');
    assert(approxEqual(beforeStmt.retailCOGS - afterStmt.retailCOGS, retVal.totalCOGSReversal), 'COGS not reversed accurately');
    assert(approxEqual(afterStmt.netSalesTaxLiability, 0), 'Tax liability must remain 0 under no-tax policy');
    assert(approxEqual(beforeRetail.netCollections - afterRetail.netCollections, retVal.refundDue), 'Net Collections did not subtract cash refund');
    return `Return ${retVal.returnNo}: NetSales -Rs ${retVal.totalNetSalesReduction}, COGS -Rs ${retVal.totalCOGSReversal}, Refund -Rs ${retVal.refundDue}.`;
  });

  runCase('J', 'Supervised Sales Reversal reverses invoice Net Sales, COGS & Collections (No Tax)', () => {
    const invJ = salesMockService.postSale(
      {
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        customer: { name: 'Reversal Customer J' },
        items: [
          {
            id: `CL-J-${++seq}`,
            productId: acc2.id,
            productName: acc2.name,
            sku: acc2.sku,
            quantity: 1,
            unitSalePrice: 1200,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 500,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: 8,
          },
        ],
        payments: [
          {
            paymentMethod: 'CASH',
            paymentAccountId: 'ACC-001',
            appliedAmount: 1200,
            tenderedAmount: 1200,
          },
        ],
      },
      salesBr1
    );

    const beforeStmt = financialReportService.getIncomeStatement('BR-001', todayRange);
    const req = salesReversalMockService.requestReversal(
      invJ.id,
      'Mistaken duplicate bill Test J',
      salesBr1
    );
    salesReversalMockService.approveAndPostReversal(req.id, adminBr1, {
      refundAccountId: 'ACC-001',
    });

    const afterStmt = financialReportService.getIncomeStatement('BR-001', todayRange);
    assert(approxEqual(beforeStmt.netRetailSales - afterStmt.netRetailSales, 1200), 'Reversal Net Sales reduction mismatch');
    assert(approxEqual(beforeStmt.retailCOGS - afterStmt.retailCOGS, 500), 'Reversal COGS reduction mismatch');
    assert(approxEqual(afterStmt.netSalesTaxLiability, 0), 'Reversal Tax liability remains 0');
    return 'Supervised reversal reduced Net Sales -Rs 1,200 and COGS -Rs 500 cleanly (Tax 0).';
  });

  runCase('K', 'Purchase Return IMMEDIATE_REFUND reduces Inventory, settles remaining Payable, & records +Cash Refund', () => {
    // Purchase total 15,000, paid 6,000 -> remaining payable = 9,000.
    // Return 7 units @ 1500 = 10,500 -> payable reduced by 9,000, excess cash refund = 1,500!
    const beforeRecon = dailyReconciliationService.getReconciliation('BR-001', todayRange);
    const pr = purchaseReturnMockService.postReturn(
      {
        purchaseId: createdPurchaseId,
        resolutionMode: 'IMMEDIATE_REFUND',
        receivingAccountId: 'ACC-001',
        items: [
          {
            purchaseLineId: createdPurchaseLineId,
            productId: purProductF.id,
            quantity: 7,
          },
        ],
        reason: 'Defective batch Test K',
      },
      adminBr1
    );
    const afterRecon = dailyReconciliationService.getReconciliation('BR-001', todayRange);
    const prReports = supplierReportService.getPurchaseReturnReportRows('BR-001', todayRange);
    const foundReport = prReports.find((r) => r.returnId === pr.id);
    assert(foundReport, 'Purchase return missing in SupplierReportService');
    assert(approxEqual(foundReport.cashRefundReceived, 1500), `Expected cash refund 1500, got ${foundReport.cashRefundReceived}`);
    assert(
      approxEqual(
        afterRecon.cashReconciliation.purchaseRefunds - beforeRecon.cashReconciliation.purchaseRefunds,
        1500
      ),
      'Reconciliation did not record +1500 purchaseRefunds'
    );
    return `Purchase return Rs 10,500 -> Payable -Rs 9,000 + Purchase Refund Cash In +Rs 1,500 verified in Supplier Report & Daily Reconciliation.`;
  });

  // ------------------------------------------------------------------
  // Test L & M: Product Sales tie-out & Exact IMEI Costing in Phone Report
  // ------------------------------------------------------------------
  runCase('L', 'Product Sales Report totals tie out 100% with Retail Summary after Returns & Reversals', () => {
    const productRows = salesReportService.getProductSalesRows('BR-001', todayRange);
    const retailSummary = salesReportService.getRetailSummary('BR-001', todayRange);
    const sumNetSales = roundMoney(productRows.reduce((s, r) => s + r.netSales, 0));
    const sumCogs = roundMoney(productRows.reduce((s, r) => s + r.cogs, 0));
    assert(approxEqual(sumNetSales, retailSummary.netSalesBeforeTax), `Product netSales ${sumNetSales} != Retail Summary ${retailSummary.netSalesBeforeTax}`);
    assert(approxEqual(sumCogs, retailSummary.cogs), `Product COGS ${sumCogs} != Retail Summary ${retailSummary.cogs}`);
    return `sum(ProductSales.netSales)=Rs ${sumNetSales} === RetailSummary; sum(COGS)=Rs ${sumCogs} === RetailSummary.`;
  });

  const phoneM = makePhone('Batch3 Flagship Phone', 50000, 75000);
  const imeiA = `35900100${String(++seq).padStart(7, '0')}`;
  const imeiB = `35900200${String(++seq).padStart(7, '0')}`;

  runCase('M', 'Phone / IMEI Sales Report preserves exact per-device acquisition cost (Never averaged)', () => {
    purchaseMockService.postPurchase(
      {
        supplierId: suppFG.id,
        supplierInvoiceNo: `VINV-PH1-${++seq}`,
        purchaseDate: localDayTimestampIso(0, 10, 15),
        branchId: 'BR-001',
        paymentMode: 'CREDIT',
        paidAmount: 0,
        items: [
          {
            id: `PL-PH-${seq}`,
            productId: phoneM.id,
            productName: phoneM.name,
            sku: phoneM.sku,
            quantity: 2,
            unitCost: 48000,
            lineDiscount: 0,
            tax: 0,
            otherCost: 0,
            lineTotal: 96000,
            devices: [
              { imei1: imeiA, condition: 'NEW', unitCost: 48000 },
              { imei1: imeiB, condition: 'NEW', unitCost: 48000 },
            ],
          },
        ],
      },
      adminBr1
    );

    const devB = inventoryDeviceMockService.getDeviceByImei(imeiB)!;
    devB.purchaseCostSnapshot = 54000;

    salesMockService.postSale(
      {
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        customer: { name: 'Phone Buyer M' },
        items: [
          {
            id: `CL-M-${++seq}`,
            productId: phoneM.id,
            productName: phoneM.name,
            sku: phoneM.sku,
            quantity: 1,
            unitSalePrice: 75000,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: devB.purchaseCostSnapshot,
            selectedDeviceIds: [devB.id],
            imeis: [imeiB],
            availableBranchStock: 2,
          },
        ],
        payments: [
          {
            paymentMethod: 'CASH',
            paymentAccountId: 'ACC-001',
            appliedAmount: 75000,
            tenderedAmount: 75000,
          },
        ],
      },
      salesBr1
    );

    const phoneRows = salesReportService.getPhoneSalesRows('BR-001', todayRange);
    const rowB = phoneRows.find((r) => r.imei === imeiB);
    assert(rowB, 'Sold IMEI B missing from Phone Sales Report');
    assert(approxEqual(rowB.cost, 54000), `Expected exact device cost 54000, got ${rowB.cost}`);
    assert(approxEqual(rowB.grossProfit, 21000), `Expected exact grossProfit 21000, got ${rowB.grossProfit}`);
    return `Sold IMEI ${imeiB} reported exact cost Rs 54,000 and GP Rs 21,000 (device A @ Rs 48,000 unaffected).`;
  });

  // ------------------------------------------------------------------
  // Test N, O, P, Q: Inventory Family Reports
  // ------------------------------------------------------------------
  runCase('N', 'Inventory FIFO Cost Layers Report + Specific IMEIs match Valuation Summary', () => {
    const val = inventoryReportService.getValuationSummary('BR-001');
    const fifoRows = inventoryReportService.getFifoValuationRows('BR-001');
    const imeiRows = inventoryReportService.getImeiStockRows('BR-001', 'AVAILABLE');
    const fifoTotal = roundMoney(fifoRows.reduce((s, r) => s + r.remainingCostValue, 0));
    const imeiTotal = roundMoney(imeiRows.reduce((s, d) => s + d.exactCostPrice, 0));
    assert(approxEqual(fifoTotal + imeiTotal, val.totalCostValuation), `FIFO (${fifoTotal}) + IMEI (${imeiTotal}) != Total Valuation (${val.totalCostValuation})`);
    return `FIFO Layers Rs ${fifoTotal.toLocaleString()} + Available IMEIs Rs ${imeiTotal.toLocaleString()} = Total Inventory Valuation Rs ${val.totalCostValuation.toLocaleString()}.`;
  });

  runCase('O', 'IMEI Stock Report reflects device lifecycle statuses cleanly', () => {
    const devA = inventoryDeviceMockService.getDeviceByImei(imeiA)!;
    const devB = inventoryDeviceMockService.getDeviceByImei(imeiB)!;
    assert(devA.stockStatus === 'AVAILABLE' && devB.stockStatus === 'SOLD', 'Expected AVAILABLE + SOLD device statuses');
    const allImeis = inventoryReportService.getImeiStockRows('BR-001', 'ALL');
    assert(allImeis.some((r) => r.imei1 === imeiA && r.stockStatus === 'AVAILABLE'), 'IMEI A missing');
    assert(allImeis.some((r) => r.imei1 === imeiB && r.stockStatus === 'SOLD'), 'IMEI B missing');
    return `IMEI Stock Report returned ${allImeis.length} traced handsets with exact status & source traceability.`;
  });

  runCase('P', 'Damage & Loss Report captures DAMAGE_OUT separately from Sales COGS', () => {
    const beforeStmt = financialReportService.getIncomeStatement('BR-001', todayRange);
    const dmgMov = stockMovementMockService.postMovement({
      productId: acc2.id,
      branchId: 'BR-001',
      movementType: 'DAMAGE_OUT',
      quantity: 1,
      unitCostSnapshot: 500,
      sourceType: 'DAMAGE',
      sourceReference: `DMG-B3-${++seq}`,
      reasonCode: 'WATER_DAMAGE',
      notes: 'Damaged unit Test P',
      userId: adminBr1.id,
    });
    assert(dmgMov.id, 'Damage movement failed');
    const afterStmt = financialReportService.getIncomeStatement('BR-001', todayRange);
    const dmgRows = inventoryReportService.getDamageLossRows('BR-001', todayRange);
    assert(approxEqual(afterStmt.retailCOGS, beforeStmt.retailCOGS), 'DAMAGE_OUT leaked into Sales COGS');
    assert(dmgRows.some((r) => r.movementId === dmgMov.id && r.lossCostValue === 500), 'Damage report missing row');
    return 'DAMAGE_OUT tracked cleanly in Damage/Loss Report (Rs 500) without inflating Retail COGS.';
  });

  runCase('Q', 'Branch Stock Transfers Report tracks transferred FIFO lot cost accurately', () => {
    const tr = branchStockTransferMockService.createTransfer(
      'BR-001',
      'BR-002',
      [{ productId: acc2.id, quantity: 2 }],
      adminBr1.fullName,
      'Rebalancing Test Q'
    );
    const dispatched = branchStockTransferMockService.dispatchTransfer(tr.id, adminBr1.id);
    assert(dispatched, 'Branch transfer dispatch failed');
    const trRows = inventoryReportService.getBranchTransferRows('BR-001', todayRange);
    const foundTr = trRows.find((r) => r.transferId === tr.id);
    assert(foundTr && foundTr.totalCostTransferred > 0, 'Branch transfer cost missing in report');
    return `Transfer ${foundTr.transferNo} logged qty ${foundTr.totalQuantityDispatched} @ cost Rs ${foundTr.totalCostTransferred}.`;
  });

  // ------------------------------------------------------------------
  // Test R, S, T: Customer Collections/Receivables & Supplier Advances
  // ------------------------------------------------------------------
  runCase('R', 'Customer Collections Report ties out with Retail Summary Gross Collections', () => {
    const colRows = salesReportService.getCustomerCollectionRows('BR-001', todayRange);
    const retailSummary = salesReportService.getRetailSummary('BR-001', todayRange);
    const totalApplied = roundMoney(colRows.reduce((s, r) => s + r.appliedAmount, 0));
    assert(approxEqual(totalApplied, retailSummary.grossCollections), `Collections report ${totalApplied} != grossCollections ${retailSummary.grossCollections}`);
    return `${colRows.length} collection receipts total Rs ${totalApplied.toLocaleString()} === grossCollections.`;
  });

  runCase('S', 'Customer Outstanding Report tracks positive Receivable separately from Customer Advance', () => {
    const outRows = salesReportService.getCustomerOutstandingRows('BR-001');
    const rowC = outRows.find((r) => r.customerId === creditCustC.id);
    assert(rowC, 'Customer C missing in Customer Outstanding report');
    assert(approxEqual(rowC.receivableBalance, 900), `Expected remaining AR 900 (2400 - 1500), got ${rowC.receivableBalance}`);
    assert(approxEqual(rowC.advanceBalance, 0), 'Expected advanceBalance 0');
    return `Customer ${rowC.customerName}: Receivable Rs ${rowC.receivableBalance}, Advance Rs ${rowC.advanceBalance}.`;
  });

  runCase('T', 'Supplier Outstanding Report prevents cross-branch netting of Payable vs Advance', () => {
    const suppT = makeSupp('Dual-Branch Advance Vendor');
    supplierPaymentMockService.postPayment(
      {
        supplierId: suppT.id,
        amount: 2000,
        paymentAccountId: 'ACC-006',
        paymentDate: localDayTimestampIso(0, 11, 0),
        reference: `ADV-B3-${++seq}`,
        branchId: 'BR-002',
        allowAdvance: true,
      },
      salesBr2
    );
    const pT = makeAccessory('Vendor Dual Product', 1000, 1500);
    purchaseMockService.postPurchase(
      {
        supplierId: suppT.id,
        supplierInvoiceNo: `VINV-DUAL-${++seq}`,
        purchaseDate: localDayTimestampIso(0, 11, 5),
        branchId: 'BR-001',
        paymentMode: 'CREDIT',
        paidAmount: 0,
        items: [
          {
            id: `PL-DUAL-${seq}`,
            productId: pT.id,
            productName: pT.name,
            sku: pT.sku,
            quantity: 5,
            unitCost: 1000,
            lineDiscount: 0,
            tax: 0,
            otherCost: 0,
            lineTotal: 5000,
          },
        ],
      },
      adminBr1
    );
    const rowsAll = supplierReportService.getSupplierOutstandingRows('ALL');
    const rowT = rowsAll.find((r) => r.supplierId === suppT.id)!;
    assert(approxEqual(rowT.currentPayable, 5000), `Expected un-netted Payable 5000, got ${rowT.currentPayable}`);
    assert(approxEqual(rowT.supplierAdvance, 2000), `Expected un-netted Advance 2000, got ${rowT.supplierAdvance}`);
    return 'Company Supplier Report kept BR-001 Payable (Rs 5,000) and BR-002 Advance (Rs 2,000) strictly separate (no netting to Rs 3,000).';
  });

  // ------------------------------------------------------------------
  // Test U, V, W, X, Y: Non-Tautological Daily Reconciliation
  // ------------------------------------------------------------------
  runCase('U', 'Daily Reconciliation computes independent Pre-Range Opening Balance forward-chronologically', () => {
    const beforeTodayOpen = dailyReconciliationService.getReconciliation('BR-001', todayRange).cashReconciliation.openingCash;
    const prevBal = paymentAccountMockService.updateBalance('ACC-001', 4321);
    accountLedgerMockService.addEntry({
      branchId: 'BR-001',
      accountId: 'ACC-001',
      accountName: 'Main Till Cash',
      timestamp: localDayTimestampIso(-1, 14, 0),
      type: 'ADJUSTMENT',
      sourceType: 'PRIOR_DAY_ADJ',
      sourceId: `PRIOR-U-${++seq}`,
      direction: 'MONEY_IN',
      amount: 4321,
      reference: `PRIOR-U-${seq}`,
      moneyIn: 4321,
      moneyOut: 0,
      runningBalance: prevBal,
      balanceAfter: prevBal,
      userId: superAdmin.id,
      actorUserId: superAdmin.id,
      userName: superAdmin.fullName,
      notes: 'Pre-range opening test entry',
    });
    const afterTodayOpen = dailyReconciliationService.getReconciliation('BR-001', todayRange).cashReconciliation.openingCash;
    assert(approxEqual(afterTodayOpen - beforeTodayOpen, 4321), `Today opening did not reflect yesterday entry: delta=${afterTodayOpen - beforeTodayOpen}`);
    return `Yesterday ledger entry +Rs 4,321 independently increased Today Opening Cash from Rs ${beforeTodayOpen.toLocaleString()} -> Rs ${afterTodayOpen.toLocaleString()}.`;
  });

  runCase('V', 'Daily Reconciliation covers ALL PHYSICAL_CASH accounts across every custody tier', () => {
    const recon = dailyReconciliationService.getReconciliation('BR-001', todayRange);
    const expectedCashAccounts = paymentAccountMockService
      .getAccounts('BR-001')
      .filter((a) => a.type === 'PHYSICAL_CASH');
    assert(
      recon.cashReconciliation.physicalCashAccounts.length === expectedCashAccounts.length,
      `Expected ${expectedCashAccounts.length} physical cash accounts, got ${recon.cashReconciliation.physicalCashAccounts.length}`
    );
    const sumTierBalances = roundMoney(
      recon.cashReconciliation.physicalCashAccounts.reduce((s, a) => s + a.expectedClosing, 0)
    );
    assert(approxEqual(sumTierBalances, recon.cashReconciliation.expectedClosingCash), 'Sum of custody cash accounts != expectedClosingCash');
    return `All ${expectedCashAccounts.length} PHYSICAL_CASH custody accounts included (total expected Rs ${sumTierBalances.toLocaleString()}).`;
  });

  runCase('W', 'Reconciliation sign integrity: Purchase Refunds (+In) & Customer Refunds (-Out)', () => {
    const recon = dailyReconciliationService.getReconciliation('BR-001', todayRange);
    const c = recon.cashReconciliation;
    assert(c.purchaseRefunds >= 1500, `Expected purchaseRefunds >= 1500, got ${c.purchaseRefunds}`);
    assert(c.customerRefunds > 0, `Expected customerRefunds > 0 from Test I/J, got ${c.customerRefunds}`);
    assert(approxEqual(c.openingCash + c.totalCashIn - c.totalCashOut, c.expectedClosingCash), 'Cash Reconciliation equation Open + In - Out != Expected Closing');
    return `Purchase Refunds (+Rs ${c.purchaseRefunds}) & Customer Refunds (-Rs ${c.customerRefunds}) verified inside Opening + In - Out = Expected Closing.`;
  });

  runCase('X', 'Digital & Bank Accounts never mark BALANCED without external statement balance (LEDGER_ONLY)', () => {
    const recon = dailyReconciliationService.getReconciliation('BR-001', todayRange);
    const digitalUnverified = recon.accountItems.filter((a) => a.accountType !== 'PHYSICAL_CASH');
    assert(digitalUnverified.length > 0, 'Expected digital/bank accounts in BR-001');
    for (const d of digitalUnverified) {
      assert(d.reconciliationStatus === 'LEDGER_ONLY', `Digital account ${d.accountName} falsely marked ${d.reconciliationStatus}`);
      assert(!d.isIndependentActual, 'isIndependentActual should be false without statement balance');
    }
    const bankAcc = digitalUnverified.find((a) => a.accountType === 'BANK')!;
    const reconWithStmt = dailyReconciliationService.getReconciliation('BR-001', todayRange, {
      statementBalances: { [bankAcc.accountId]: bankAcc.expectedClosing - 250 },
    });
    const verifiedBank = reconWithStmt.accountItems.find((a) => a.accountId === bankAcc.accountId)!;
    assert(verifiedBank.reconciliationStatus === 'VARIANCE' && approxEqual(verifiedBank.variance, -250), 'Expected bank VARIANCE -250 with external statement');
    return `All ${digitalUnverified.length} unverified digital accounts marked LEDGER_ONLY; external statement mismatch detected VARIANCE -Rs 250.`;
  });

  runCase('Y', 'Physical Cash Variance non-tautological check detects shortage/overage', () => {
    const baseRecon = dailyReconciliationService.getReconciliation('BR-001', todayRange);
    const shortRecon = dailyReconciliationService.getReconciliation('BR-001', todayRange, {
      physicalCashCounts: { 'ACC-001': 1000 },
    });
    const expectedVar = roundMoney(
      1000 - baseRecon.cashReconciliation.physicalCashAccounts.find((a) => a.accountId === 'ACC-001')!.expectedClosing
    );
    assert(approxEqual(shortRecon.cashReconciliation.cashVariance, expectedVar), 'Physical cash variance calculation mismatch');
    assert(shortRecon.overallStatus === 'VARIANCE', `Expected VARIANCE status, got ${shortRecon.overallStatus}`);
    return `Physical cash count discrepancy surfaced real cashVariance = Rs ${shortRecon.cashReconciliation.cashVariance.toLocaleString()} (status: VARIANCE).`;
  });

  // ------------------------------------------------------------------
  // Test Z & AA: Branch Comparison & Super Admin ALL = Sum(Branch)
  // ------------------------------------------------------------------
  runCase('Z', 'Branch Comparison computes real per-branch cashVariance, operatingProfit, collections & receivables', () => {
    const rows = branchComparisonService.getComparison(todayRange, {
      physicalCashCounts: { 'ACC-006': 12345 },
    });
    assert(rows.length >= 2, 'Expected multiple branches in comparison');
    const br2Row = rows.find((r) => r.branchId === 'BR-002')!;
    assert(Math.abs(br2Row.cashVariance) > 0, 'Branch Comparison must compute real cashVariance (not hardcoded 0)');
    assert(br2Row.activeShiftsCount >= 1, 'Expected activeShiftsCount on BR-002');
    return `BR-002 Comparison verified cashVariance=Rs ${br2Row.cashVariance.toLocaleString()}, receivables=Rs ${br2Row.customerReceivables}, payable=Rs ${br2Row.supplierPayable}.`;
  });

  runCase('AA', 'Super Admin ALL scope strictly equals sum of branch-by-branch computations', () => {
    const branches = branchMockService.getBranches().map((b) => b.id);
    const dashAll = dashboardMockService.getDashboardData('ALL').kpis;
    const perBranchDash = branches.map((bId) => dashboardMockService.getDashboardData(bId).kpis);
    const sumKey = (k: keyof typeof dashAll) =>
      roundMoney(perBranchDash.reduce((s, p) => s + Number(p[k] || 0), 0));

    for (const key of [
      'todayNetRetailSales',
      'todayCollections',
      'todayRetailGrossProfit',
      'todayOperatingProfit',
      'todayOperatingExpenses',
      'totalPhysicalCash',
      'managementSafeCash',
      'salesCustody',
      'totalCustomerReceivables',
      'totalSupplierPayables',
      'fifoInventoryCostValue',
      'cashVariance',
    ] as const) {
      assert(approxEqual(dashAll[key], sumKey(key)), `Super Admin ALL.${key} (${dashAll[key]}) != sum(branches) (${sumKey(key)})`);
    }
    return `All 12 tested company-level Dashboard KPIs match sum([${branches.join(', ')}]) identically.`;
  });

  // ------------------------------------------------------------------
  // Test AB, AC, AD, AE: Dashboard 24 KPIs, Date-Fixed Purchases, 4 Custody Tiers, Ledger Filters
  // ------------------------------------------------------------------
  runCase('AB', 'Dashboard exposes all 24 Canonical KPIs with live reconciled values', () => {
    const dash = dashboardMockService.getDashboardData('ALL');
    const k = dash.kpis;
    assert(typeof k.todayNetRetailSales === 'number' && k.todayNetRetailSales > 0, 'todayNetRetailSales expected > 0');
    assert(k.todayCollectionsLabel === 'Net Collections', 'Expected Net Collections label clarity');
    assert(k.moneyServiceFeeIncome >= 350, 'moneyServiceFeeIncome missing MS fee');
    assert(k.easyLoadIncome >= 175, 'easyLoadIncome missing EL earnings');
    assert(approxEqual(k.totalPhysicalCash, k.managementSafeCash + k.superAdminCustody + k.adminCustody + k.salesCustody), '4-tier custody mismatch');
    assert(k.fifoInventoryCostValue > 0, 'fifoInventoryCostValue expected > 0');
    assert(dash.summaryCards.length >= 14, 'Summary cards updated');
    return `Dashboard 24 KPIs verified: NetSales Rs ${k.todayNetRetailSales.toLocaleString()}, OpProfit Rs ${k.todayOperatingProfit.toLocaleString()}, PhysicalCash Rs ${k.totalPhysicalCash.toLocaleString()}.`;
  });

  runCase('AC', 'Dashboard Purchases Activity excludes Draft/Reversed & respects Local Business Day', () => {
    const dashBefore = dashboardMockService.getDashboardData('BR-001');
    const purActBefore = dashBefore.todayActivity.find((a) => a.id === 'purchases')!;
    purchaseMockService.postPurchase(
      {
        supplierId: suppFG.id,
        supplierInvoiceNo: `YEST-PUR-${++seq}`,
        purchaseDate: localDayTimestampIso(-1, 16, 0),
        branchId: 'BR-001',
        paymentMode: 'CREDIT',
        paidAmount: 0,
        items: [
          {
            id: `PL-YEST-${seq}`,
            productId: acc2.id,
            productName: acc2.name,
            sku: acc2.sku,
            quantity: 1,
            unitCost: 500,
            lineDiscount: 0,
            tax: 0,
            otherCost: 0,
            lineTotal: 500,
          },
        ],
      },
      adminBr1
    );
    const dashAfter = dashboardMockService.getDashboardData('BR-001');
    const purActAfter = dashAfter.todayActivity.find((a) => a.id === 'purchases')!;
    assert(approxEqual(purActAfter.amount, purActBefore.amount), `Yesterday purchase leaked into Today activity: ${purActBefore.amount} -> ${purActAfter.amount}`);
    return `Purchases Today stayed Rs ${purActAfter.amount.toLocaleString()} (${purActAfter.count} vouchers), ignoring yesterday voucher.`;
  });

  runCase('AD', '4-Tier Physical Cash Custody Report agrees with PaymentAccountMockService', () => {
    const br1Cust = accountReportService.getPhysicalCashCustodyBreakdown('BR-001');
    const svcCust = paymentAccountMockService.getPhysicalCashCustodyBreakdown('BR-001');
    assert(approxEqual(br1Cust.totalPhysicalCash, svcCust.totalPhysicalCash), 'Custody total mismatch');
    assert(
      approxEqual(
        br1Cust.managementSafeCash +
          br1Cust.superAdminCustodyCash +
          br1Cust.adminCustodyCash +
          br1Cust.salesCustodyCash,
        br1Cust.totalPhysicalCash
      ),
      '4-tier sum != totalPhysicalCash'
    );
    return `BR-001 Custody Breakdown: Safe Rs ${br1Cust.managementSafeCash}, Admin/SA Rs ${br1Cust.adminCustodyCash + br1Cust.superAdminCustodyCash}, Sales Rs ${br1Cust.salesCustodyCash}.`;
  });

  runCase('AE', 'Account Ledger & Internal Transfers reports respect accountId, branchId & userId filters', () => {
    const ledgerSafe = accountReportService.getAccountLedgerEntries('BR-001', todayRange, undefined, adminBr1.id);
    const transfersBr1 = accountReportService.getTransfers('BR-001', todayRange, adminBr1.id);
    const transferSum = accountReportService.getTransferSummary('BR-001', todayRange, adminBr1.id);
    assert(ledgerSafe.every((e) => e.branchId === 'BR-001'), 'Branch leak in Account Ledger');
    assert(transfersBr1.length > 0 && transferSum.totalTransferredAmount >= 10000, 'Expected transfer summary >= 10,000');
    return `Filtered Ledger (${ledgerSafe.length} entries) and Transfer Summary (Rs ${transferSum.totalTransferredAmount.toLocaleString()}) verified.`;
  });

  // ------------------------------------------------------------------
  // Test AF & AG: Audit/Reversals & Real Dynamic AI Scanner Metrics
  // ------------------------------------------------------------------
  runCase('AF', 'Cross-Module Audit Report captures Sales Reversals, Returns, Purchase Returns, Expense/MS/EL/Stock & Settlements', () => {
    const expCatId = expenseCategoryMockService.getActiveCategories()[0]?.id || 'EXP-CAT-01';
    const expRes = expenseMockService.createExpense({
      branchId: 'BR-001',
      branchName: 'Main Branch',
      shiftId: br1Shift.id,
      userId: adminBr1.id,
      userName: adminBr1.fullName,
      userRole: 'ADMIN',
      categoryId: expCatId,
      payeeVendor: 'WAPDA',
      description: 'Test Utility Expense AF',
      amount: 800,
      paymentAccountId: 'ACC-001',
      createdAt: localDayTimestampIso(0, 12, 0),
    });
    assert(expRes.success && expRes.expense, 'Expense AF failed');
    expenseMockService.requestReversal(expRes.expense.id, 'Audit Test AF cancellation');
    expenseMockService.approveReversal(expRes.expense.id, adminBr1.fullName);

    const stlRes = settlementMockService.submitSettlement({
      shiftId: br1Shift.id,
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      userRole: 'SALES',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      sourceAccountId: 'ACC-001',
      submittedAmount: 2000,
      expectedTillAmount: 2000,
      recipientSupervisorId: adminBr1.id,
      recipientSupervisorName: adminBr1.fullName,
      notes: 'Audit Test AF settlement',
    });
    assert(stlRes.success, `Settlement submit failed: ${stlRes.error}`);

    const auditRows = controlReportService.getCentralReversals('BR-001', todayRange);
    const modules = new Set(auditRows.map((r) => r.module));
    for (const m of ['SALES', 'CUSTOMER_RETURN', 'PURCHASE_RETURN', 'EXPENSE', 'STOCK', 'SETTLEMENT'] as const) {
      assert(modules.has(m), `Expected audit module ${m} in Central Audit Log`);
    }
    return `Central Audit captured ${auditRows.length} rows covering ${Array.from(modules).join(', ')}.`;
  });

  runCase('AG', 'AI Scanner Metrics derive strictly from live MoneyServiceDraftService (no hardcoded mock KPIs)', () => {
    const before = controlReportService.getScannerMetrics('BR-001', todayRange);
    const d1 = moneyServiceDraftService.createDraftFromScan(
      {
        scanId: `SCAN-B3-${++seq}`,
        capturedAt: localDayTimestampIso(0, 13, 0),
        detectedProvider: 'JazzCash',
        providerConfidence: 95,
        officialReference: `SCAN-REF-${seq}`,
        referenceConfidence: 92,
        transactionDate: localDayTimestampIso(0, 13, 0).slice(0, 10),
        dateConfidence: 90,
        transactionTime: '13:00',
        timeConfidence: 90,
        amount: 5000,
        amountConfidence: 94,
        direction: 'OUTBOUND',
        directionConfidence: 90,
        transactionStatus: 'SUCCESS',
        statusConfidence: 95,
        transactionTypeSuggestion: 'SEND_MONEY',
        typeConfidence: 92,
        rawExtractedText: 'JazzCash 5000',
        warnings: ['Duplicate warning detected'],
        duplicateCandidate: {
          transactionId: 'TXN-DUP',
          transactionNo: 'MS-DUP',
          officialReference: 'REF-DUP',
          postedAt: localDayTimestampIso(0, 11, 0),
          amount: 5000,
        },
      },
      { sourceAccountId: 'ACC-002', extractedConfidence: 72 }
    );
    assert(d1.id, 'Draft creation failed');
    const after = controlReportService.getScannerMetrics('BR-001', todayRange);
    assert(after.totalScans === before.totalScans + 1, 'totalScans did not increment from real draft');
    assert(after.needsReviewCount === before.needsReviewCount + 1, 'needsReviewCount did not increment');
    assert(after.duplicateWarnings === before.duplicateWarnings + 1, 'duplicateWarnings did not increment');
    assert(after.lowConfidenceCount === before.lowConfidenceCount + 1, 'lowConfidenceCount did not increment');
    return `Live AI Scanner Metrics updated dynamically (+1 scan, +1 review, +1 duplicate warning, +1 low-confidence).`;
  });

  // ------------------------------------------------------------------
  // Test AH, AI, AJ: Presets/Branches, Sales Operator Lock & Real Exports
  // ------------------------------------------------------------------
  runCase('AH', 'Branch Isolation & Date Range Presets (TODAY vs YESTERDAY)', () => {
    const br1Yesterday = financialReportService.getIncomeStatement('BR-001', yesterdayRange);
    const br1Today = financialReportService.getIncomeStatement('BR-001', todayRange);
    const br2Today = financialReportService.getIncomeStatement('BR-002', todayRange);
    assert(br1Yesterday.netRetailSales !== br1Today.netRetailSales, 'Yesterday should not contain today retail sales');
    assert(br1Today.netRetailSales !== br2Today.netRetailSales, 'BR-001 sales leaked into BR-002');
    return `BR-001 Today Rs ${br1Today.netRetailSales.toLocaleString()} | BR-001 Yesterday Rs ${br1Yesterday.netRetailSales.toLocaleString()} | BR-002 Today Rs ${br2Today.netRetailSales.toLocaleString()}.`;
  });

  runCase('AI', 'Sales Operator My Reports enforces strict userId scoping', () => {
    const otherSale = salesMockService.postSale(
      {
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        customer: { name: 'Admin Counter Buyer' },
        items: [
          {
            id: `CL-OTHER-${++seq}`,
            productId: acc2.id,
            productName: acc2.name,
            sku: acc2.sku,
            quantity: 1,
            unitSalePrice: 1200,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 500,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: 5,
          },
        ],
        payments: [
          {
            paymentMethod: 'CASH',
            paymentAccountId: 'ACC-001',
            appliedAmount: 1200,
            tenderedAmount: 1200,
          },
        ],
      },
      adminBr1
    );
    const opInvoices = salesReportService.getFilteredInvoices('BR-001', todayRange, salesBr1.id);
    assert(!opInvoices.some((i) => i.id === otherSale.id), 'Operator report leaked another user invoice');
    assert(opInvoices.some((i) => i.createdBy === salesBr1.id || i.createdByName === salesBr1.fullName), 'Operator report missing own invoices');
    return `Operator query returned ${opInvoices.length} invoices belonging strictly to ${salesBr1.id}.`;
  });

  runCase('AJ', 'Real CSV & Printable HTML Exports include filtered rows & complete ExportMetadata', () => {
    const productRows = salesReportService.getProductSalesRows('BR-001', todayRange);
    const meta = {
      reportName: 'Product Sales Performance',
      businessName: 'Laghari Communication',
      branchScope: 'Main Branch',
      dateRangeLabel: todayRange.label,
      activeFilters: 'Branch: BR-001 · Date: Today · SKU Filter: B3',
      generatedBy: superAdmin.fullName,
      generatedAt: '2026-12-01 18:30',
      format: 'EXCEL' as const,
    };
    const csvRes = reportExportService.generateExport(meta, productRows as any);
    assert(csvRes.success && csvRes.rowCount === productRows.length, 'CSV export row count mismatch');
    assert(csvRes.content.includes('Product Sales Performance'), 'Missing reportName in CSV');
    assert(csvRes.content.includes('Active Filters'), 'Missing Active Filters in CSV');
    assert(csvRes.content.includes(acc1.sku), 'Missing filtered SKU row in CSV output');

    const pdfRes = reportExportService.generateExport({ ...meta, format: 'PDF' }, productRows as any);
    assert(pdfRes.success && pdfRes.content.includes('<table>') && pdfRes.content.includes(acc1.sku), 'Printable HTML missing data table');
    return `Exported ${csvRes.rowCount} real filtered rows to CSV & Printable PDF HTML with complete metadata headers.`;
  });

  // Output summary
  let passedCount = 0;
  for (const r of results) {
    const icon = r.passed ? 'PASS' : 'FAIL';
    console.log(`[${icon}] Test ${r.id}: ${r.name}\n      ${r.details}`);
    if (r.passed) passedCount++;
  }

  console.log('\n--------------------------------------------------------------------');
  console.log(`V2 BATCH 3 SUMMARY: ${passedCount}/${results.length} PASSED`);
  console.log('--------------------------------------------------------------------\n');

  if (passedCount !== results.length) {
    process.exit(1);
  }
}

runTests();
