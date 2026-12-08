/**
 * FINAL END-TO-END BUSINESS RECONCILIATION GATE
 * Laghari Communication Management System
 *
 * Covers ALL 26 Deterministic Business Scenarios + Cross-System Tie-Outs:
 * MASTER INVARIANT:
 * SOURCE TRANSACTION = DOMAIN LEDGER / STOCK = PAYMENT ACCOUNT = ACCOUNTING JOURNAL = REPORT = DASHBOARD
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

import { resolveRouteAccess } from '../constants/routes';
import { accountingProjectionService } from '../services/accounting/accountingProjectionService';
import { generalLedgerReportService } from '../services/reports/generalLedgerReportService';
import { financialReportService } from '../services/reports/financialReportService';
import { accountReportService } from '../services/reports/accountReportService';
import { inventoryReportService } from '../services/reports/inventoryReportService';
import { supplierReportService } from '../services/reports/supplierReportService';
import { easyLoadReportService } from '../services/reports/easyLoadReportService';
import { salesReportService } from '../services/reports/salesReportService';
import { expenseReportService } from '../services/reports/expenseReportService';
import { reportDateRangeService } from '../services/reports/reportDateRangeService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { accountLedgerMockService } from '../services/account/accountLedgerMockService';
import { accountTransferMockService } from '../services/account/accountTransferMockService';
import { interBranchCashTransferMockService } from '../services/account/interBranchCashTransferMockService';
import { settlementMockService } from '../services/settlement/settlementMockService';
import { shiftMockService } from '../services/shift/shiftMockService';
import { userMockService } from '../services/user/userMockService';
import { productMockService } from '../services/inventory/productMockService';
import { stockMovementMockService } from '../services/inventory/stockMovementMockService';
import { inventoryStockService } from '../services/inventory/inventoryStockService';
import { inventoryDeviceMockService } from '../services/inventory/inventoryDeviceMockService';
import { fifoLayerService } from '../services/inventory/fifoLayerService';
import { branchStockTransferMockService } from '../services/inventory/branchStockTransferMockService';
import { salesMockService } from '../services/sales/salesMockService';
import { salesReturnMockService } from '../services/sales/salesReturnMockService';
import { salesReversalMockService } from '../services/sales/salesReversalMockService';
import { customerMockService } from '../services/customer/customerMockService';
import { customerLedgerMockService } from '../services/customer/customerLedgerMockService';
import { supplierMockService } from '../services/purchases/supplierMockService';
import { supplierLedgerMockService } from '../services/purchases/supplierLedgerMockService';
import { supplierPaymentMockService } from '../services/purchases/supplierPaymentMockService';
import { purchaseMockService } from '../services/purchases/purchaseMockService';
import { purchaseReturnMockService } from '../services/purchases/purchaseReturnMockService';
import { expenseMockService } from '../services/expense/expenseMockService';
import { moneyServiceMockService } from '../services/moneyService/moneyServiceMockService';
import { loadProviderMockService } from '../services/easyLoad/loadProviderMockService';
import { loadAccountMockService } from '../services/easyLoad/loadAccountMockService';
import { loadVendorMockService } from '../services/easyLoad/loadVendorMockService';
import { loadVendorLedgerMockService } from '../services/easyLoad/loadVendorLedgerMockService';
import { loadPackageMockService } from '../services/easyLoad/loadPackageMockService';
import { easyLoadMockService } from '../services/easyLoad/easyLoadMockService';
import { dashboardMockService } from '../services/dashboard/dashboardMockService';
import { seedLegacyTestData } from './fixtures/seedLegacyTestData';

seedLegacyTestData();

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

function roundMoney(v: number): number {
  return Math.round((Number(v) || 0) * 100) / 100;
}

function approxEqual(a: number, b: number, eps = 0.05): boolean {
  return Math.abs(a - b) <= eps;
}

function runSuite() {
  const results: Array<{ id: string; name: string; pass: boolean; detail: string }> = [];
  const todayRange = reportDateRangeService.getDateRange('TODAY');
  const wideRange = {
    preset: 'CUSTOM' as const,
    startDate: '2020-01-01',
    endDate: todayRange.endDate.slice(0, 10),
    label: 'Full Cumulative',
  };

  const superAdmin = userMockService.getUserById('USR-SA-001')!;
  const adminBr1 = userMockService.getUserById('USR-AD-001')!;
  const adminBr2 = userMockService.getUserById('USR-AD-002')!;
  const salesBr1 = userMockService.getUserById('USR-SL-001')!;
  const salesBr2 = userMockService.getUserById('USR-SL-003')!;

  // Ensure active shifts
  let shiftBr1 = shiftMockService
    .getShifts('BR-001')
    .find((s) => s.status === 'ACTIVE' && (s.userId === salesBr1.id || s.userId === 'usr-sales-001'));
  if (!shiftBr1) {
    const res = shiftMockService.startShift({
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: 'CTR-001',
      counterName: 'Counter 1',
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      openingCash: 50000,
    });
    shiftBr1 = res.shift;
  }
  const shiftIdBr1 = shiftBr1!.id;

  // Helper asserting system-wide accounting invariants after any operation
  function assertSystemReconciled(contextLabel: string) {
    for (const scope of ['BR-001', 'BR-002', 'ALL'] as const) {
      const tb = generalLedgerReportService.getTrialBalance(scope);
      assert(
        tb.isBalanced && approxEqual(tb.difference, 0),
        `[${contextLabel}] Trial Balance (${scope}) unbalanced: diff=${tb.difference}`
      );
      assert(
        tb.unbalancedEntriesCount === 0,
        `[${contextLabel}] Unbalanced JVs in ${scope}: ${tb.unbalancedEntriesCount}`
      );

      const bs = generalLedgerReportService.getBalanceSheet(scope);
      assert(
        bs.isBalanced && approxEqual(bs.difference, 0),
        `[${contextLabel}] Balance Sheet (${scope}) unbalanced: Assets=${bs.assets.totalAssets}, L+E=${bs.totalLiabilitiesAndEquity}, diff=${bs.difference}`
      );
    }
  }

  function runCase(id: string, name: string, fn: () => string) {
    try {
      const detail = fn();
      results.push({ id, name, pass: true, detail });
      console.log(`  PASS [${id}] ${name} -> ${detail}`);
    } catch (err: any) {
      results.push({ id, name, pass: false, detail: err?.message || String(err) });
      console.error(`  FAIL [${id}] ${name} -> ${err?.message || String(err)}`);
    }
  }

  // Deterministic fixtures
  const cableProd = productMockService.addProduct({
    name: 'E2E Armored Braided Cable',
    sku: 'E2E-CBL-101',
    barcode: 'BAR-E2E-101',
    categoryId: 'CAT-CBL',
    brandId: 'BRD-GEN',
    unitId: 'UNIT-PCS',
    productType: 'ACCESSORY',
    defaultPurchaseCost: 1000,
    defaultSalePrice: 1500,
    reorderLevel: 5,
    imeiTracking: false,
    serialTracking: false,
    status: 'ACTIVE',
    createdBy: superAdmin.fullName,
    updatedBy: superAdmin.fullName,
  });

  const phoneProd = productMockService.addProduct({
    name: 'E2E Galaxy Flagship X1',
    sku: 'E2E-PHN-202',
    barcode: 'BAR-E2E-202',
    categoryId: 'CAT-MOB',
    brandId: 'BRD-SAM',
    unitId: 'UNIT-PCS',
    productType: 'NEW_PHONE',
    defaultPurchaseCost: 50000,
    defaultSalePrice: 60000,
    reorderLevel: 2,
    imeiTracking: true,
    serialTracking: false,
    status: 'ACTIVE',
    createdBy: superAdmin.fullName,
    updatedBy: superAdmin.fullName,
  });

  const custE2E = customerMockService.addCustomer(
    { name: 'E2E Credit Client Hamza', mobile: '03009991122', status: 'ACTIVE' },
    superAdmin.id
  );
  const supE2E = supplierMockService.addSupplier(
    {
      supplierCode: 'SUP-E2E-01',
      name: 'E2E Supreme Distributors',
      phone: '03008882233',
      contactPerson: 'Farhan',
      address: 'Hafeez Center',
      city: 'Lahore',
      openingBalance: 0,
      openingBalanceType: 'NONE',
      status: 'ACTIVE',
    },
    superAdmin.fullName
  );

  // Check initial clean boot
  assertSystemReconciled('Boot Baseline');

  // Track cumulative scenario IDs
  // Fund ACC-010/ACC-001 with deterministic OPENING_BALANCE top-ups so large 100k+ purchases succeed cleanly while BS tracks opening equity deterministically
  paymentAccountMockService.updateBalance('ACC-010', 250000);
  accountLedgerMockService.addEntry({
    branchId: 'BR-001',
    accountId: 'ACC-010',
    accountName: 'Main Branch Master Cash Safe',
    type: 'OPENING_BALANCE',
    sourceType: 'OPENING_BALANCE',
    sourceId: 'OPN-E2E-SAFE',
    direction: 'MONEY_IN',
    amount: 250000,
    moneyIn: 250000,
    moneyOut: 0,
    reference: 'OPN-E2E-SAFE',
    runningBalance: paymentAccountMockService.getAccountById('ACC-010')!.currentBalance,
    balanceAfter: paymentAccountMockService.getAccountById('ACC-010')!.currentBalance,
    userId: superAdmin.id,
    actorUserId: superAdmin.id,
    userName: superAdmin.fullName,
    notes: 'Deterministic test capital top-up',
  });
  paymentAccountMockService.updateBalance('ACC-001', 150000);
  accountLedgerMockService.addEntry({
    branchId: 'BR-001',
    accountId: 'ACC-001',
    accountName: 'Main Cash Counter',
    type: 'OPENING_BALANCE',
    sourceType: 'OPENING_BALANCE',
    sourceId: 'OPN-E2E-TILL',
    direction: 'MONEY_IN',
    amount: 150000,
    moneyIn: 150000,
    moneyOut: 0,
    reference: 'OPN-E2E-TILL',
    runningBalance: paymentAccountMockService.getAccountById('ACC-001')!.currentBalance,
    balanceAfter: paymentAccountMockService.getAccountById('ACC-001')!.currentBalance,
    userId: superAdmin.id,
    actorUserId: superAdmin.id,
    userName: superAdmin.fullName,
    notes: 'Deterministic counter float top-up',
  });
  paymentAccountMockService.updateBalance('ACC-005', 200000);
  accountLedgerMockService.addEntry({
    branchId: 'BR-001',
    accountId: 'ACC-005',
    accountName: 'Meezan Bank - Main Operations',
    type: 'OPENING_BALANCE',
    sourceType: 'OPENING_BALANCE',
    sourceId: 'OPN-E2E-BANK',
    direction: 'MONEY_IN',
    amount: 200000,
    moneyIn: 200000,
    moneyOut: 0,
    reference: 'OPN-E2E-BANK',
    runningBalance: paymentAccountMockService.getAccountById('ACC-005')!.currentBalance,
    balanceAfter: paymentAccountMockService.getAccountById('ACC-005')!.currentBalance,
    userId: superAdmin.id,
    actorUserId: superAdmin.id,
    userName: superAdmin.fullName,
    notes: 'Deterministic bank opening balance',
  });
  const salesExpBaseline = expenseReportService.getSummary('BR-001', todayRange, salesBr1.id).totalOperatingExpenses;
  assertSystemReconciled('Post Deterministic Capital Setup');

  // =========================================================================
  // SCENARIO 14 setup first (Multi-lot FIFO): Batch 1 (10 @ 1,000) + Batch 2 (10 @ 1,200)
  // Using Scenario 10 Cash Purchase + Scenario 11 Partial Purchase to verify Purchases + Multi-Lot FIFO!
  // =========================================================================
  runCase('S10-S11-S14a', 'Cash & Partial Purchases build Multi-Lot FIFO (10@1000 + 10@1200) with Expense=0', () => {
    const cashBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const pnlBefore = financialReportService.getIncomeStatement('BR-001', todayRange);
    const bsBefore = generalLedgerReportService.getBalanceSheet('BR-001');

    // Scenario 10: Cash Purchase 10 @ 1,000 = 10,000 paid in full
    const purCash = purchaseMockService.postPurchase(
      {
        branchId: 'BR-001',
        supplierId: supE2E.id,
        supplierInvoiceNo: 'E2E-SUP-CASH-01',
        purchaseDate: new Date().toISOString(),
        paymentMode: 'CASH',
        paidAmount: 10000,
        paymentAccountId: 'ACC-001',
        globalDiscount: 0,
        otherCosts: 0,
        items: [
          {
            id: 'e2e-pl-1',
            productId: cableProd.id,
            productName: cableProd.name,
            sku: cableProd.sku,
            quantity: 10,
            unitCost: 1000,
            lineTotal: 10000,
          },
        ],
      },
      { id: adminBr1.id, fullName: adminBr1.fullName, role: adminBr1.role }
    );
    assert(purCash.grandTotal === 10000 && purCash.outstandingAmount === 0, 'Cash purchase math mismatch');
    assert(approxEqual(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance, cashBefore - 10000), 'Cash not reduced by 10k');
    assert(approxEqual(supplierLedgerMockService.getSupplierBalance(supE2E.id, 'BR-001'), 0), 'Cash purchase created payable');

    // Scenario 14 batch 2: 10 @ 1,200 = 12,000 credit purchase (plus large credit/partial purchase later in S11b)
    const purBatch2 = purchaseMockService.postPurchase(
      {
        branchId: 'BR-001',
        supplierId: supE2E.id,
        supplierInvoiceNo: 'E2E-SUP-B2-02',
        purchaseDate: new Date().toISOString(),
        paymentMode: 'CREDIT',
        paidAmount: 0,
        globalDiscount: 0,
        otherCosts: 0,
        items: [
          {
            id: 'e2e-pl-2',
            productId: cableProd.id,
            productName: cableProd.name,
            sku: cableProd.sku,
            quantity: 10,
            unitCost: 1200,
            lineTotal: 12000,
          },
        ],
      },
      { id: adminBr1.id, fullName: adminBr1.fullName, role: adminBr1.role }
    );
    purBatch2.id; // confirmed second batch created

    // Verify FIFO valuation: 10@1000 + 10@1200 = 20 units, Rs 22,000
    const fifoVal = fifoLayerService.getBranchProductValuation(cableProd.id, 'BR-001');
    assert(fifoVal.totalQuantity === 20 && approxEqual(fifoVal.totalCostValue, 22000), `Expected 20 units Rs 22,000, got ${fifoVal.totalQuantity} / ${fifoVal.totalCostValue}`);
    assert(approxEqual(supplierLedgerMockService.getSupplierBalance(supE2E.id, 'BR-001'), 12000), 'Expected 12k payable');

    const pnlAfter = financialReportService.getIncomeStatement('BR-001', todayRange);
    assert(approxEqual(pnlAfter.operatingExpenses, pnlBefore.operatingExpenses), 'Inventory purchase leaked into Expense!');
    assert(
      approxEqual(
        generalLedgerReportService.getBalanceSheet('BR-001').equity.openingCapitalAndSeedBaseline,
        bsBefore.equity.openingCapitalAndSeedBaseline
      ),
      'Opening equity drifted!'
    );
    assertSystemReconciled('S10-S11-S14a Purchases');
    return '20 units across 2 FIFO lots (10@1000 + 10@1200 = Rs 22,000); Expense delta = 0.';
  });

  // =========================================================================
  // SCENARIO 14b: Multi-Lot FIFO Sale of 12 units -> COGS = 10*1000 + 2*1200 = 12,400; remaining 8*1200 = 9,600
  // Combined with Scenario 1 (Cash POS Sale)
  // =========================================================================
  runCase('S01-S14b', 'Cash POS Sale consumes Multi-Lot FIFO (12 units -> COGS 12,400, Remaining 8@1,200 = 9,600)', () => {
    const cashBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const pnlBefore = financialReportService.getIncomeStatement('BR-001', todayRange);

    const inv = salesMockService.postSale(
      {
        branchId: 'BR-001',
        branchName: 'Main Branch',
        shiftId: shiftIdBr1,
        items: [
          {
            id: 'e2e-fifo-12',
            productId: cableProd.id,
            productName: cableProd.name,
            sku: cableProd.sku,
            quantity: 12,
            unitSalePrice: 1500, // 18,000 revenue
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 1000,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: 20,
          },
        ],
        payments: [{ paymentAccountId: 'ACC-001', paymentMethod: 'CASH', appliedAmount: 18000 }],
      },
      { id: salesBr1.id, fullName: salesBr1.fullName, role: 'SALES' }
    );

    assert(approxEqual(inv.grandTotal, 18000), `Expected grandTotal 18000, got ${inv.grandTotal}`);
    assert(approxEqual(inv.totalCOGS, 12400), `Expected Multi-Lot FIFO COGS 12400, got ${inv.totalCOGS}`);
    assert(approxEqual(inv.grossRetailProfit, 5600), `Expected Profit 5600, got ${inv.grossRetailProfit}`);

    const fifoAfter = fifoLayerService.getBranchProductValuation(cableProd.id, 'BR-001');
    assert(fifoAfter.totalQuantity === 8 && approxEqual(fifoAfter.totalCostValue, 9600), `Expected 8@1200=9600, got ${fifoAfter.totalQuantity}/${fifoAfter.totalCostValue}`);
    assert(approxEqual(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance, cashBefore + 18000), 'Cash delta != +18000');

    const pnlAfter = financialReportService.getIncomeStatement('BR-001', todayRange);
    assert(approxEqual(pnlAfter.netRetailSales, pnlBefore.netRetailSales + 18000), 'Net Sales delta mismatch');
    assert(approxEqual(pnlAfter.retailCOGS, pnlBefore.retailCOGS + 12400), 'COGS delta mismatch');
    assert(approxEqual(pnlAfter.operatingProfit, pnlBefore.operatingProfit + 5600), 'Profit delta mismatch');

    const cb = generalLedgerReportService.getCashBook('BR-001', todayRange);
    assert(cb.entries.some((e) => e.reference === inv.invoiceNo && approxEqual(e.cashIn, 18000)), 'Missing Cash Book row');
    assertSystemReconciled('S01-S14b FIFO Sale');
    return '12 units sold for Rs 18,000 -> exact COGS Rs 12,400, Profit Rs 5,600, Remaining 8@1,200 = Rs 9,600.';
  });

  // =========================================================================
  // SCENARIO 11b + 12 + 13: Supplier Partial Purchase (100k = 40k Cash + 60k Credit), Supplier Payment (30k), Purchase Return (45k)
  // Using dedicated accessory product to isolate numbers cleanly!
  // =========================================================================
  runCase('S11-S12-S13', 'Partial Purchase (100k=40k+60k), Supplier Payment (30k), Purchase Return (payable-first split)', () => {
    const adapterProd = productMockService.addProduct({
      name: 'E2E GaN Charger 65W',
      sku: 'E2E-CHG-303',
      barcode: 'BAR-E2E-303',
      categoryId: 'CAT-CHG',
      brandId: 'BRD-GEN',
      unitId: 'UNIT-PCS',
      productType: 'ACCESSORY',
      defaultPurchaseCost: 5000,
      defaultSalePrice: 6500,
      reorderLevel: 3,
      imeiTracking: false,
      serialTracking: false,
      status: 'ACTIVE',
      createdBy: superAdmin.fullName,
      updatedBy: superAdmin.fullName,
    });
    const supBig = supplierMockService.addSupplier(
      {
        supplierCode: 'SUP-E2E-BIG',
        name: 'E2E Mega Wholesale',
        phone: '03217776655',
        contactPerson: 'Sajid',
        address: 'Hall Rd',
        city: 'Lahore',
        openingBalance: 0,
        openingBalanceType: 'NONE',
        status: 'ACTIVE',
      },
      superAdmin.fullName
    );
    const pnlBefore = financialReportService.getIncomeStatement('BR-001', todayRange);

    // 11. Partial Purchase: 20 units @ 5,000 = 100,000; Paid 40,000; Payable 60,000
    const pur = purchaseMockService.postPurchase(
      {
        branchId: 'BR-001',
        supplierId: supBig.id,
        supplierInvoiceNo: 'BIG-100K',
        purchaseDate: new Date().toISOString(),
        paymentMode: 'PARTIAL',
        paidAmount: 40000,
        paymentAccountId: 'ACC-001',
        globalDiscount: 0,
        otherCosts: 0,
        items: [
          {
            id: 'big-1',
            productId: adapterProd.id,
            productName: adapterProd.name,
            sku: adapterProd.sku,
            quantity: 20,
            unitCost: 5000,
            lineTotal: 100000,
          },
        ],
      },
      { id: adminBr1.id, fullName: adminBr1.fullName, role: adminBr1.role }
    );
    assert(pur.grandTotal === 100000 && pur.paidAmount === 40000 && pur.outstandingAmount === 60000, 'Partial purchase 100k/40k/60k failed');
    assert(approxEqual(supplierLedgerMockService.getSupplierBalance(supBig.id, 'BR-001'), 60000), 'Payable != 60,000');

    // 12. Supplier Payment: pay 30,000 via Bank ACC-005 -> Payable becomes 30,000, Expense = 0
    supplierPaymentMockService.postPayment(
      {
        supplierId: supBig.id,
        amount: 30000,
        paymentAccountId: 'ACC-005',
        branchId: 'BR-001',
        reference: 'PAY-30K',
      },
      { id: adminBr1.id, fullName: adminBr1.fullName, role: adminBr1.role }
    );
    assert(approxEqual(supplierLedgerMockService.getSupplierBalance(supBig.id, 'BR-001'), 30000), 'Payable after 30k payment != 30,000');

    // 13. Purchase Return of 8 units @ 5,000 = 40,000 (> 30,000 payable) -> Payable Reduction = 30,000, Cash Refund Received = 10,000
    const ret = purchaseReturnMockService.postReturn(
      {
        purchaseId: pur.id,
        items: [{ purchaseLineId: pur.items[0].id, productId: adapterProd.id, quantity: 8, unitCost: 5000 }],
        resolutionMode: 'IMMEDIATE_REFUND',
        receivingAccountId: 'ACC-001',
        reason: '8 chargers returned',
      },
      { id: adminBr1.id, fullName: adminBr1.fullName, role: adminBr1.role }
    );
    assert(
      approxEqual(ret.payableReduction ?? 0, 30000) && approxEqual(ret.cashRefundReceived ?? 0, 10000),
      `Expected 30k reduction / 10k refund, got ${ret.payableReduction} / ${ret.cashRefundReceived}`
    );
    assert(approxEqual(supplierLedgerMockService.getSupplierBalance(supBig.id, 'BR-001'), 0), 'Payable after return != 0');

    const pnlAfter = financialReportService.getIncomeStatement('BR-001', todayRange);
    assert(approxEqual(pnlAfter.operatingExpenses, pnlBefore.operatingExpenses), 'Supplier chain leaked into Operating Expenses!');
    assert(approxEqual(pnlAfter.netRetailSales, pnlBefore.netRetailSales), 'Purchase return created fake Income!');
    assertSystemReconciled('S11-S12-S13 Supplier Cycle');
    return '100k Partial Purchase -> 30k Payment -> 40k Return (30k Payable Reduction + 10k Cash Refund); Expense=0.';
  });

  // =========================================================================
  // SCENARIO 2, 3, 4, 5, 6, 7, 8, 9:
  // Digital POS, Split Tender w/ Change, Credit Sale (10k = 4k + 6k), Collection (6k),
  // Return vs Outstanding, Return Cash Refund, Damaged Return, Approved Void after Partial Return!
  // =========================================================================
  runCase('S02-S03', 'Digital POS Sale (Bank) & Split Tender w/ Customer Change (excluded from cash)', () => {
    const bankBefore = paymentAccountMockService.getAccountById('ACC-005')!.currentBalance;
    const cashBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const walletBefore = paymentAccountMockService.getAccountById('ACC-002')!.currentBalance;

    // S2: Digital POS: 1 cable @ 1,500 via Bank ACC-005 (0 Cash change)
    const invDig = salesMockService.postSale(
      {
        branchId: 'BR-001',
        branchName: 'Main Branch',
        shiftId: shiftIdBr1,
        items: [
          {
            id: 'dig-1',
            productId: cableProd.id,
            productName: cableProd.name,
            sku: cableProd.sku,
            quantity: 1,
            unitSalePrice: 1500,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 1200,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: 8,
          },
        ],
        payments: [{ paymentAccountId: 'ACC-005', paymentMethod: 'BANK', appliedAmount: 1500 }],
      },
      { id: salesBr1.id, fullName: salesBr1.fullName, role: 'SALES' }
    );
    assert(invDig.grandTotal === 1500 && invDig.totalCOGS === 1200, 'Digital sale math error');
    assert(approxEqual(paymentAccountMockService.getAccountById('ACC-005')!.currentBalance, bankBefore + 1500), 'Bank did not increase by 1500');
    assert(approxEqual(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance, cashBefore), 'Digital sale touched physical cash!');

    // S3: Split Tender Sale w/ tenderedAmount > appliedAmount (2 cables @ 1,500 = 3,000: 1,000 Cash tendered 1,500 -> change 500 + 2,000 JazzCash)
    const invSplit = salesMockService.postSale(
      {
        branchId: 'BR-001',
        branchName: 'Main Branch',
        shiftId: shiftIdBr1,
        items: [
          {
            id: 'spl-1',
            productId: cableProd.id,
            productName: cableProd.name,
            sku: cableProd.sku,
            quantity: 2,
            unitSalePrice: 1500,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 1200,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: 7,
          },
        ],
        payments: [
          { paymentAccountId: 'ACC-001', paymentMethod: 'CASH', appliedAmount: 1000, tenderedAmount: 1500 },
          { paymentAccountId: 'ACC-002', paymentMethod: 'JAZZCASH', appliedAmount: 2000 },
        ],
      },
      { id: salesBr1.id, fullName: salesBr1.fullName, role: 'SALES' }
    );
    assert(invSplit.amountPaid === 3000 && invSplit.outstanding === 0, 'Split tender failed');
    // Net cash must increase ONLY by appliedAmount (1,000), NOT tenderedAmount (1,500)!
    assert(approxEqual(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance, cashBefore + 1000), 'Change polluted cash ledger!');
    assert(approxEqual(paymentAccountMockService.getAccountById('ACC-002')!.currentBalance, walletBefore + 2000), 'Wallet delta mismatch');
    assertSystemReconciled('S02-S03 Digital & Split Tender');
    return 'Bank +1,500; Split (Cash applied 1,000 / tendered 1,500 / change 500 + Wallet 2,000) recorded exact net cash +1,000.';
  });

  runCase('S04-S05', 'Credit Sale (10,000 = 4,000 Cash + 6,000 Receivable) -> Later Collection (6,000) with 0 new Revenue', () => {
    // Remaining cable stock = 5 units @ 1,200 cost; sell 5 @ 2,000 = 10,000
    const bsBefore = generalLedgerReportService.getBalanceSheet('BR-001');
    const inv = salesMockService.postSale(
      {
        branchId: 'BR-001',
        branchName: 'Main Branch',
        shiftId: shiftIdBr1,
        customer: { id: custE2E.id, name: custE2E.name, mobile: custE2E.mobile },
        items: [
          {
            id: 'cred-1',
            productId: cableProd.id,
            productName: cableProd.name,
            sku: cableProd.sku,
            quantity: 5,
            unitSalePrice: 2000,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 1200,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: 5,
          },
        ],
        payments: [{ paymentAccountId: 'ACC-001', paymentMethod: 'CASH', appliedAmount: 4000 }],
      },
      { id: salesBr1.id, fullName: salesBr1.fullName, role: 'SALES' }
    );
    assert(inv.grandTotal === 10000 && inv.amountPaid === 4000 && inv.outstanding === 6000, 'Credit 10k=4k+6k mismatch');
    assert(approxEqual(customerLedgerMockService.getCustomerBalance(custE2E.id, 'BR-001'), 6000), 'Customer ledger receivable != 6,000');

    const pnlAfterSale = financialReportService.getIncomeStatement('BR-001', todayRange);
    // Scenario 5: Later Collection of remaining 6,000 via Bank ACC-005
    const col = salesMockService.collectPayment({
      invoiceId: inv.id,
      paymentAccountId: 'ACC-005',
      appliedAmount: 6000,
      branchId: 'BR-001',
      shiftId: shiftIdBr1,
      actorUser: { id: adminBr1.id, fullName: adminBr1.fullName, role: 'ADMIN', assignedBranchId: 'BR-001' },
    });
    assert(col.invoice.outstanding === 0 && approxEqual(customerLedgerMockService.getCustomerBalance(custE2E.id, 'BR-001'), 0), 'Receivable not cleared to 0');

    const pnlAfterCol = financialReportService.getIncomeStatement('BR-001', todayRange);
    assert(approxEqual(pnlAfterCol.netRetailSales, pnlAfterSale.netRetailSales), 'Collection duplicated revenue!');
    assert(approxEqual(pnlAfterCol.retailCOGS, pnlAfterSale.retailCOGS), 'Collection changed COGS!');
    assert(approxEqual(pnlAfterCol.operatingProfit, pnlAfterSale.operatingProfit), 'Collection changed Profit!');
    assert(
      approxEqual(
        generalLedgerReportService.getBalanceSheet('BR-001').equity.openingCapitalAndSeedBaseline,
        bsBefore.equity.openingCapitalAndSeedBaseline
      ),
      'Opening equity drifted!'
    );
    assertSystemReconciled('S04-S05 Credit + Collection');
    return 'Credit Sale (10,000 = 4,000 + 6,000) -> Later Bank Collection 6,000 -> Receivable = 0, Revenue delta = 0.';
  });

  // =========================================================================
  // SCENARIO 15: Exact IMEI Purchase (2 phones @ 48,000 & 55,000 -> no cost averaging!) + Sale + Return
  // Plus Scenarios 6, 7, 8, 9 (Return vs Outstanding, Refund, Damaged Return, Partial Return + Approved Void)
  // =========================================================================
  runCase('S06-S07-S08-S09-S15', 'Exact IMEI Purchase (48k & 55k), Return min(O,RV), Cash Refund, Damaged Return & Void after Partial Return', () => {
    // Purchase 2 IMEIs at DIFFERENT unit costs: 48,000 and 55,000 = 103,000
    const imeiA = '358888100000001';
    const imeiB = '358888100000002';
    const purPhones = purchaseMockService.postPurchase(
      {
        branchId: 'BR-001',
        supplierId: supE2E.id,
        supplierInvoiceNo: 'PHN-E2E-01',
        purchaseDate: new Date().toISOString(),
        paymentMode: 'CASH',
        paidAmount: 103000,
        paymentAccountId: 'ACC-010',
        globalDiscount: 0,
        otherCosts: 0,
        items: [
          {
            id: 'phn-line-1',
            productId: phoneProd.id,
            productName: phoneProd.name,
            sku: phoneProd.sku,
            quantity: 2,
            unitCost: 51500, // average placeholder 51,500 — exact device costs 48,000 & 55,000!
            lineTotal: 103000,
            devices: [
              { imei1: imeiA, condition: 'NEW', unitCost: 48000, intendedSalePrice: 60000 },
              { imei1: imeiB, condition: 'NEW', unitCost: 55000, intendedSalePrice: 65000 },
            ],
          },
        ],
      },
      { id: adminBr1.id, fullName: adminBr1.fullName, role: adminBr1.role }
    );
    assert(purPhones.grandTotal === 103000, 'Phone purchase total mismatch');

    const devA = inventoryDeviceMockService.getDeviceByImei(imeiA)!;
    const devB = inventoryDeviceMockService.getDeviceByImei(imeiB)!;
    assert(devA.purchaseCostSnapshot === 48000 && devB.purchaseCostSnapshot === 55000, 'Exact IMEI cost snapshots not stored!');

    // Valuation must be exact 48,000 + 55,000 = 103,000
    const phoneStockBeforeSale = inventoryStockService.getProductStock(phoneProd, 'BR-001');
    assert(phoneStockBeforeSale.availableQuantity === 2 && approxEqual(phoneStockBeforeSale.costValue, 103000), 'IMEI valuation mismatch');

    // S6 & S7 & S15: Sell both phones on partial credit to custE2E (Total 125,000 = 60,000 + 65,000, Paid 50,000 Cash, Outstanding 75,000)
    const invPhones = salesMockService.postSale(
      {
        branchId: 'BR-001',
        branchName: 'Main Branch',
        shiftId: shiftIdBr1,
        customer: { id: custE2E.id, name: custE2E.name, mobile: custE2E.mobile },
        items: [
          {
            id: 'phn-sale-1',
            productId: phoneProd.id,
            productName: phoneProd.name,
            sku: phoneProd.sku,
            quantity: 2,
            unitSalePrice: 62500, // 2 * 62,500 = 125,000 (125k sale for both)
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 51500,
            selectedDeviceIds: [devA.id, devB.id],
            imeis: [imeiA, imeiB],
            availableBranchStock: 2,
          },
        ],
        payments: [{ paymentAccountId: 'ACC-001', paymentMethod: 'CASH', appliedAmount: 50000 }],
      },
      { id: salesBr1.id, fullName: salesBr1.fullName, role: 'SALES' }
    );
    // Exact IMEI COGS = 48,000 + 55,000 = 103,000 (NOT 2 * 51,500 averaged arbitrarily)
    assert(approxEqual(invPhones.totalCOGS, 103000), `Expected exact COGS 103k, got ${invPhones.totalCOGS}`);
    assert(invPhones.outstanding === 75000, 'Expected outstanding 75,000');

    // Scenario 8: DAMAGED_RETURN of IMEI A (cost 48,000, return value 62,500 < outstanding 75,000):
    // Outstanding Reduction = min(75,000, 62,500) = 62,500; Refund Due = 0; Remaining Outstanding = 12,500!
    // Device A becomes DAMAGED -> sellable stock stays 0, damagedWriteOffCost = 48,000!
    const retDamaged = salesReturnMockService.postReturn({
      invoiceId: invPhones.id,
      items: [
        {
          invoiceLineId: invPhones.lines[0].id,
          productId: phoneProd.id,
          quantity: 1,
          condition: 'DAMAGED_RETURN',
          deviceIds: [devA.id],
        },
      ],
      refundMethod: 'CASH',
      refundAccountId: 'ACC-001',
      reason: 'Screen shattered by drop',
      user: { id: adminBr1.id, fullName: adminBr1.fullName, role: adminBr1.role },
    });
    assert(retDamaged.outstandingReduction === 62500 && retDamaged.refundDue === 0, 'Damaged return AR split failed');
    assert(approxEqual(retDamaged.totalDamagedWriteOffCost || 0, 48000), `Expected damaged cost 48000 (exact IMEI A), got ${retDamaged.totalDamagedWriteOffCost}`);
    assert(inventoryDeviceMockService.getDeviceById(devA.id)!.stockStatus === 'DAMAGED', 'IMEI A must be DAMAGED');
    assert(inventoryStockService.getProductStock(phoneProd, 'BR-001').availableQuantity === 0, 'Damaged device must not restore sellable qty');
    assertSystemReconciled('S08 Damaged Return');

    // Scenario 9: Void / Reversal of Remaining Unreturned Quantity (IMEI B: value 62,500, exact cost 55,000)
    // Prior outstanding = 12,500, remaining reversible value = 62,500 -> AR reduction = 12,500, Cash Refund = 50,000!
    // Step 1: Request PENDING -> ZERO mutation!
    const cashBeforeReq = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const arBeforeReq = customerLedgerMockService.getCustomerBalance(custE2E.id, 'BR-001');
    const revReq = salesReversalMockService.requestReversal(
      invPhones.id,
      'Customer cancelled second phone after damaged return on first',
      { id: salesBr1.id, fullName: salesBr1.fullName, role: 'SALES' }
    );
    assert(revReq.status === 'PENDING', 'Request must start PENDING');
    assert(approxEqual(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance, cashBeforeReq), 'Pending reversal mutated Cash!');
    assert(approxEqual(customerLedgerMockService.getCustomerBalance(custE2E.id, 'BR-001'), arBeforeReq), 'Pending reversal mutated AR!');
    assert(approxEqual(revReq.reversibleCOGS || 0, 55000), `Reversal must target exact IMEI B cost 55000, got ${revReq.reversibleCOGS}`);

    // Step 2: Approve & Post by Admin -> reverses ONLY remaining 1 unit (62,500 revenue, 55,000 COGS), clears 12,500 AR, refunds 50,000 Cash, restores IMEI B AVAILABLE!
    const postedRev = salesReversalMockService.approveAndPostReversal(
      revReq.id,
      { id: adminBr1.id, fullName: adminBr1.fullName, role: 'ADMIN' },
      { refundAccountId: 'ACC-001' }
    );
    assert(postedRev.status === 'POSTED', 'Reversal not posted');
    assert(approxEqual(customerLedgerMockService.getCustomerBalance(custE2E.id, 'BR-001'), 0), 'AR not cleared to 0 after void');
    assert(approxEqual(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance, cashBeforeReq - 50000), 'Void cash refund != 50,000');
    assert(inventoryDeviceMockService.getDeviceById(devB.id)!.stockStatus === 'AVAILABLE', 'IMEI B not restored AVAILABLE');
    assert(inventoryStockService.getProductStock(phoneProd, 'BR-001').costValue === 55000, 'Inventory valuation must hold exact IMEI B cost 55,000');

    // Scenario 7 check: Cash Sale + Cash Return w/ Actual Cash Refund (sell IMEI B for 65,000 Cash, then return to stock -> full 65,000 cash refund, cost 55,000 restored)
    const invFullCash = salesMockService.postSale(
      {
        branchId: 'BR-001',
        branchName: 'Main Branch',
        shiftId: shiftIdBr1,
        items: [
          {
            id: 'phn-b-cash',
            productId: phoneProd.id,
            productName: phoneProd.name,
            sku: phoneProd.sku,
            quantity: 1,
            unitSalePrice: 65000,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 55000,
            selectedDeviceIds: [devB.id],
            imeis: [imeiB],
            availableBranchStock: 1,
          },
        ],
        payments: [{ paymentAccountId: 'ACC-001', paymentMethod: 'CASH', appliedAmount: 65000 }],
      },
      { id: salesBr1.id, fullName: salesBr1.fullName, role: 'SALES' }
    );
    const cashMid = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const retFullRefund = salesReturnMockService.postReturn({
      invoiceId: invFullCash.id,
      items: [{ invoiceLineId: invFullCash.lines[0].id, productId: phoneProd.id, quantity: 1, condition: 'RETURN_TO_STOCK', deviceIds: [devB.id] }],
      refundMethod: 'CASH',
      refundAccountId: 'ACC-001',
      reason: 'Customer changed mind immediately',
      user: { id: adminBr1.id, fullName: adminBr1.fullName, role: adminBr1.role },
    });
    assert(retFullRefund.outstandingReduction === 0 && retFullRefund.refundDue === 65000, 'Full cash refund split failed');
    assert(approxEqual(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance, cashMid - 65000), 'Cash refund 65k mismatch');
    assert(inventoryDeviceMockService.getDeviceById(devB.id)!.stockStatus === 'AVAILABLE', 'IMEI B not restored');

    assertSystemReconciled('S06-S09-S15 Phone Cycle');
    return 'Exact IMEI costs (48k / 55k) preserved across Purchase -> Partial Credit -> Damaged Return -> Approved Void -> Full Refund Return.';
  });

  // =========================================================================
  // SCENARIO 16 & 17: Stock Damage Write-Off (DAMAGE_OUT) & Inter-Branch Stock Transfer (DISPATCH -> IN_TRANSIT -> RECEIVE)
  // =========================================================================
  runCase('S16-S17', 'Stock Damage Write-Off (1 unit) & Branch Stock Transfer DISPATCH -> IN_TRANSIT -> RECEIVE (BR-001 -> BR-002)', () => {
    // Re-stock cableProd via Cash Purchase: 4 @ 1,500 = 6,000
    purchaseMockService.postPurchase(
      {
        branchId: 'BR-001',
        supplierId: supE2E.id,
        supplierInvoiceNo: 'E2E-TR-SUP',
        purchaseDate: new Date().toISOString(),
        paymentMode: 'CASH',
        paidAmount: 6000,
        paymentAccountId: 'ACC-001',
        globalDiscount: 0,
        otherCosts: 0,
        items: [
          {
            id: 'tr-cbl-1',
            productId: cableProd.id,
            productName: cableProd.name,
            sku: cableProd.sku,
            quantity: 4,
            unitCost: 1500,
            lineTotal: 6000,
          },
        ],
      },
      { id: adminBr1.id, fullName: adminBr1.fullName, role: adminBr1.role }
    );

    // S16: Write off 1 damaged unit (cost 1,500)
    const bsPreDmg = generalLedgerReportService.getBalanceSheet('BR-001');
    const dmgMov = stockMovementMockService.postMovement({
      productId: cableProd.id,
      branchId: 'BR-001',
      movementType: 'DAMAGE_OUT',
      quantity: 1,
      unitCostSnapshot: 1500,
      sourceType: 'MANUAL_ADJUSTMENT',
      sourceReference: 'DMG-E2E-01',
      notes: 'Crushed in storage',
      userId: adminBr1.id,
      createdAt: new Date().toISOString(),
    });
    assert(approxEqual(dmgMov.totalCostSnapshot || 0, 1500), 'Damage write-off cost != 1500');
    const bsPostDmg = generalLedgerReportService.getBalanceSheet('BR-001');
    assert(
      approxEqual(bsPostDmg.assets.inventoryCostValue, bsPreDmg.assets.inventoryCostValue - 1500),
      'Inventory asset did not drop by 1,500 on damage'
    );
    assert(
      approxEqual(bsPostDmg.equity.inventoryAndVarianceAdjustments, bsPreDmg.equity.inventoryAndVarianceAdjustments - 1500),
      'Equity write-off did not absorb -1,500 damage'
    );
    assertSystemReconciled('S16 Damage Write-Off');

    // S17: Branch Stock Transfer BR-001 -> BR-002 (2 cable units @ 1,500 = 3,000 + IMEI B @ 55,000)
    const devB = inventoryDeviceMockService.getDevicesByProductAndBranch(phoneProd.id, 'BR-001', true)[0]!;
    const trf = branchStockTransferMockService.createTransfer(
      'BR-001',
      'BR-002',
      [
        { productId: cableProd.id, quantity: 2 },
        { productId: phoneProd.id, quantity: 1, deviceIds: [devB.id] },
      ],
      adminBr1.fullName,
      'E2E rebalance'
    );
    const dispatched = branchStockTransferMockService.dispatchTransfer(trf.id, adminBr1.id);
    assert(dispatched, 'Stock transfer dispatch failed');

    const bsInTransit = generalLedgerReportService.getBalanceSheet('BR-001');
    assert(approxEqual(bsInTransit.assets.stockInTransit || 0, 58000), `Expected Stock In Transit 58,000, got ${bsInTransit.assets.stockInTransit}`);
    assertSystemReconciled('S17a Stock In Transit');

    // Receive at BR-002
    const received = branchStockTransferMockService.receiveTransfer(
      trf.id,
      [
        { productId: cableProd.id, receivedQuantity: 2 },
        { productId: phoneProd.id, receivedQuantity: 1, receivedDeviceIds: [devB.id] },
      ],
      adminBr2.id
    );
    assert(received, 'Stock transfer receive failed');
    assert(approxEqual(generalLedgerReportService.getBalanceSheet('BR-001').assets.stockInTransit || 0, 0), 'Stock in transit did not clear to 0');
    assert(approxEqual(generalLedgerReportService.getBalanceSheet('ALL').assets.interBranchClearing || 0, 0), 'Inter-branch clearing must cancel to 0 on ALL!');
    assert(inventoryDeviceMockService.getDeviceById(devB.id)!.branchId === 'BR-002', 'IMEI B branchId not moved to BR-002');
    assert(inventoryDeviceMockService.getDeviceById(devB.id)!.purchaseCostSnapshot === 55000, 'IMEI B cost changed after transfer!');
    assert(
      approxEqual(fifoLayerService.getBranchProductValuation(cableProd.id, 'BR-002').totalCostValue, 3000),
      'BR-002 FIFO value for transferred cables != 3,000'
    );
    assertSystemReconciled('S17b Stock Received at BR-002');
    return 'Damage write-off -1,500; Transfer BR-001->BR-002 moved 58,000 through Stock In Transit preserving exact FIFO (3k) + IMEI B (55k).';
  });

  // =========================================================================
  // SCENARIO 18, 19, 20: Money Service Send Money + Cash Out + Internal Transfer
  // =========================================================================
  runCase('S18-S19-S20', 'MS Send Money (10k + Fee 150), Cash Out (5k + Fee 75) & Internal Account Transfer (0 P&L)', () => {
    const cashBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const jcBefore = paymentAccountMockService.getAccountById('ACC-002')!.currentBalance;
    const bankBefore = paymentAccountMockService.getAccountById('ACC-005')!.currentBalance;
    const pnlBefore = financialReportService.getIncomeStatement('BR-001', todayRange);

    // S18: Send Money 10,000 + Fee 150 (Cash +10,150; JazzCash ACC-002 -10,000)
    const sendRes = moneyServiceMockService.postTransaction({
      transactionType: 'SEND_MONEY',
      providerId: 'PROV-JC',
      providerName: 'JazzCash',
      sourceAccountId: 'ACC-002',
      cashAccountId: 'ACC-001',
      serviceAmount: 10000,
      manualFeeOverride: 150,
      customerMobile: '03001234567',
      officialReference: 'JC-E2E-10K',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: 'CTR-001',
      counterName: 'Counter 1',
      shiftId: shiftIdBr1,
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      userRole: 'SALES',
    });
    assert(sendRes.success, `Send Money failed: ${sendRes.error}`);

    // S19: Cash Out 5,000 + Fee 75 (JazzCash +5,000 + Fee collected? Check exact delta: JazzCash +5,000; Cash -5,000 + 75 fee)
    const cashOutRes = moneyServiceMockService.postTransaction({
      transactionType: 'CASH_OUT',
      providerId: 'PROV-JC',
      providerName: 'JazzCash',
      sourceAccountId: 'ACC-002',
      cashAccountId: 'ACC-001',
      serviceAmount: 5000,
      manualFeeOverride: 75,
      customerMobile: '03001234567',
      officialReference: 'JC-E2E-5K-OUT',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: 'CTR-001',
      counterName: 'Counter 1',
      shiftId: shiftIdBr1,
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      userRole: 'SALES',
    });
    assert(cashOutRes.success, `Cash Out failed: ${cashOutRes.error}`);

    const pnlMid = financialReportService.getIncomeStatement('BR-001', todayRange);
    // Principal 10,000 + 5,000 = 15,000 EXCLUDED; ONLY Fee = 150 + 75 = 225 included!
    assert(approxEqual(pnlMid.moneyServiceFeeIncome, pnlBefore.moneyServiceFeeIncome + 225), 'MS Fee Income != +225');
    assert(approxEqual(pnlMid.netRetailSales, pnlBefore.netRetailSales), 'MS Principal leaked into Retail Sales');
    assert(approxEqual(paymentAccountMockService.getAccountById('ACC-002')!.currentBalance, jcBefore - 10000 + 5000), 'Wallet principal delta != -5000');

    // S20: Internal Account Transfer 20,000 ACC-001 Cash -> ACC-005 Bank (0 P&L)
    const trfRes = accountTransferMockService.executeTransfer({
      fromAccountId: 'ACC-001',
      toAccountId: 'ACC-005',
      amount: 20000,
      reference: 'INT-TRF-20K',
      notes: 'Evening bank deposit',
      userId: adminBr1.id,
      userName: adminBr1.fullName,
      branchId: 'BR-001',
      branchName: 'Main Branch',
    });
    assert(trfRes.success, `Internal transfer failed: ${trfRes.error}`);
    assert(approxEqual(paymentAccountMockService.getAccountById('ACC-005')!.currentBalance, bankBefore + 20000), 'Bank did not gain 20,000');
    const pnlAfter = financialReportService.getIncomeStatement('BR-001', todayRange);
    assert(approxEqual(pnlAfter.operatingProfit, pnlMid.operatingProfit), 'Internal transfer affected P&L!');
    assertSystemReconciled('S18-S19-S20 Money Service & Transfer');
    return `Cash delta ${paymentAccountMockService.getAccountById('ACC-001')!.currentBalance - cashBefore}, Wallet -5k, Bank +20k, P&L Fee = +225 only.`;
  });

  // =========================================================================
  // SCENARIO 21, 22, 23: Easy Load Purchase (100k Face / 98k Cost / 50k Paid / 48k Payable),
  // Easy Load Sale (Face 2k / CB 1960 / CustomerCharged 2030 + Comm), Package Sale, Load Vendor Payment
  // =========================================================================
  runCase('S21-S22-S23', 'Easy Load Purchase (100k/98k), Sale & Package (Cost Basis vs Face Value), Load Vendor Payment (0 Exp)', () => {
    const prov = loadProviderMockService.createProvider(
      { name: 'E2E Telco', providerCode: 'E2ETEL', defaultCommissionRate: 0.01 },
      { actorUserId: superAdmin.id, actorRole: superAdmin.role }
    ).provider!;
    const wallet = loadAccountMockService.ensureBranchLoadWallet(prov.id, 'BR-001').loadAccount!;
    const vendor = loadVendorMockService.createVendor(
      { vendorName: 'E2E Telco Franchise', phone: '03451112233', providerId: prov.id, providerName: prov.name },
      { actorUserId: adminBr1.id, actorRole: adminBr1.role }
    ).vendor!;

    const pnlBefore = financialReportService.getIncomeStatement('BR-001', todayRange);

    // S21: Purchase 100,000 Face Value @ 98,000 Cost, Paid 50,000 Bank, Payable 48,000 -> Expense = 0!
    const lp = loadVendorLedgerMockService.recordLoadPurchase({
      branchId: 'BR-001',
      vendorId: vendor.id,
      providerId: prov.id,
      loadAccountId: wallet.id,
      faceValue: 100000,
      purchaseCost: 98000,
      paidAmount: 50000,
      paymentAccountId: 'ACC-005',
      actorUserId: adminBr1.id,
      reference: 'ELP-100K',
    });
    assert(lp.success, `Load purchase failed: ${lp.error}`);
    assert(approxEqual(loadVendorLedgerMockService.getVendorBalance(vendor.id, 'BR-001'), 48000), 'Vendor payable != 48,000');

    const pnlMid1 = financialReportService.getIncomeStatement('BR-001', todayRange);
    assert(approxEqual(pnlMid1.operatingExpenses, pnlBefore.operatingExpenses), 'Easy load purchase created Expense!');

    // S22a: Easy Load Sale 2,000 Face (Cost Basis = 1,960), Charged 2,030 Cash (Margin = 70)
    const loadSale = easyLoadMockService.postTransaction({
      saleType: 'LOAD',
      providerId: prov.id,
      providerName: prov.name,
      loadAccountId: wallet.id,
      collectionAccountId: 'ACC-001',
      customerMobile: '03459990011',
      faceValue: 2000,
      customerCharged: 2030,
      paidAmount: 2030,
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: 'CTR-001',
      counterName: 'Counter 1',
      shiftId: shiftIdBr1,
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      userRole: 'SALES',
    });
    assert(loadSale.success && loadSale.transaction, 'Load sale failed');
    assert(approxEqual(loadSale.transaction.costBasisSnapshot!, 1960), 'Cost basis != 1,960');
    assert(approxEqual(loadSale.transaction.marginProfit!, 70), 'Load margin != 70');

    // S22b: Easy Load Package Sale 1,000 Face (Cost Basis = 980), Charged 1,050 Cash (Margin = 70)
    const pkgCreated = loadPackageMockService.createPackage(
      {
        providerId: prov.id,
        packageName: 'Monthly Super Max 100GB',
        packageCode: 'E2E-100GB',
        packageType: 'DATA',
        faceValue: 1000,
        defaultSellingPrice: 1050,
        validityLabel: '30 Days',
      },
      { actorUserId: adminBr1.id, actorRole: adminBr1.role }
    );
    assert(pkgCreated.success && pkgCreated.loadPackage, `Create package failed: ${pkgCreated.error}`);

    const pkgSale = easyLoadMockService.postTransaction({
      saleType: 'PACKAGE',
      packageId: pkgCreated.loadPackage.id,
      providerId: prov.id,
      providerName: prov.name,
      loadAccountId: wallet.id,
      collectionAccountId: 'ACC-001',
      customerMobile: '03459990022',
      faceValue: 1000,
      customerCharged: 1050,
      paidAmount: 1050,
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: 'CTR-001',
      counterName: 'Counter 1',
      shiftId: shiftIdBr1,
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      userRole: 'SALES',
    });
    assert(pkgSale.success && pkgSale.transaction, 'Package sale failed');

    // Remaining Float: Face = 97,000, Cost Basis = 97,000 * 0.98 = 95,060
    const updatedWallet = loadAccountMockService.getLoadAccountById(wallet.id)!;
    assert(
      approxEqual(updatedWallet.currentBalance, 97000) &&
        approxEqual(roundMoney(updatedWallet.currentBalance * updatedWallet.currentCostFactor), 95060),
      'Float Face/Cost basis mismatch'
    );

    // S23: Vendor Payment of 48,000 from ACC-010 -> Payable = 0, Expense = 0
    const vp = loadVendorLedgerMockService.recordVendorPayment({
      branchId: 'BR-001',
      vendorId: vendor.id,
      paymentAccountId: 'ACC-010',
      amount: 48000,
      actorUserId: adminBr1.id,
      reference: 'ELVP-48K',
    });
    assert(vp.success, `Vendor payment failed: ${vp.error}`);
    assert(approxEqual(loadVendorLedgerMockService.getVendorBalance(vendor.id, 'BR-001'), 0), 'Vendor balance != 0');

    const pnlAfter = financialReportService.getIncomeStatement('BR-001', todayRange);
    assert(approxEqual(pnlAfter.operatingExpenses, pnlBefore.operatingExpenses), 'Vendor payment created Expense!');
    assertSystemReconciled('S21-S22-S23 Easy Load Cycle');
    return 'Load 100k Face/98k Cost -> Sales 3k Face (CB 2940, Margin 140) -> Vendor Paid 48k -> Payable 0, Float CB 95,060.';
  });

  // =========================================================================
  // SCENARIO 24, 25, 26: Operating Expense, Partial Settlement, Inter-Branch Cash Transfer (Transit -> Received w/ Variance)
  // =========================================================================
  runCase('S24-S25-S26', 'Operating Expense (1,200), Partial Settlement (800/1,000), Inter-Branch Cash Transfer (BR-001 -> BR-002)', () => {
    const pnlBefore = financialReportService.getIncomeStatement('BR-001', todayRange);

    // S24: Operating Expense 1,200 Cash
    const expRes = expenseMockService.createExpense({
      categoryId: 'CAT-MISC',
      amount: 1200,
      paymentAccountId: 'ACC-001',
      payeeVendor: 'LESCO / Fiber Net',
      description: 'Shop internet bill',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      userId: adminBr1.id,
      userName: adminBr1.fullName,
      userRole: 'ADMIN',
    });
    assert(expRes.success, `Expense failed: ${expRes.error}`);
    const pnlPostExp = financialReportService.getIncomeStatement('BR-001', todayRange);
    assert(approxEqual(pnlPostExp.operatingExpenses, pnlBefore.operatingExpenses + 1200), 'Expense != +1200');
    assert(approxEqual(pnlPostExp.operatingProfit, pnlBefore.operatingProfit - 1200), 'Profit did not drop by 1200');

    // S25: Partial Settlement 1,000 submitted, 800 accepted -> Till -800, Safe +800, 0 Company Cash delta, 0 P&L delta
    const tillPreSet = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const safePreSet = paymentAccountMockService.getAccountById('ACC-010')!.currentBalance;
    const sub = settlementMockService.submitSettlement({
      shiftId: shiftIdBr1,
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      userRole: 'SALES',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      sourceAccountId: 'ACC-001',
      submittedAmount: 1000,
      expectedTillAmount: tillPreSet,
      recipientSupervisorId: adminBr1.id,
      recipientSupervisorName: adminBr1.fullName,
    });
    assert(sub.success && sub.settlement, 'Settlement submit failed');
    const ack = settlementMockService.acknowledgeSettlement({
      settlementId: sub.settlement.id,
      reviewerId: adminBr1.id,
      reviewerName: adminBr1.fullName,
      acceptedAmount: 800,
      destinationVaultAccountId: 'ACC-010',
    });
    const updatedSettle = settlementMockService.getSettlementById(sub.settlement.id)!;
    assert(ack.success && updatedSettle.remainingAmount === 200, 'Carry forward 200 mismatch');
    assert(approxEqual(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance, tillPreSet - 800), 'Till delta != -800');
    assert(approxEqual(paymentAccountMockService.getAccountById('ACC-010')!.currentBalance, safePreSet + 800), 'Safe delta != +800');
    assert(
      approxEqual(financialReportService.getIncomeStatement('BR-001', todayRange).operatingProfit, pnlPostExp.operatingProfit),
      'Settlement mutated P&L!'
    );

    // S26: Inter-Branch Cash Transfer 15,000 BR-001 Safe -> BR-002 Safe (Dispatch -> In Transit -> Receive Full 15,000)
    const br2SafeBefore = paymentAccountMockService.getAccountById('ACC-011')!.currentBalance;
    const draft = interBranchCashTransferMockService.createDraftTransfer({
      sourceAccountId: 'ACC-010',
      destinationAccountId: 'ACC-011',
      amount: 15000,
      reason: 'BR-002 weekend till reserve',
      initiatedByUserId: superAdmin.id,
      initiatedByName: superAdmin.fullName,
    });
    assert(draft.success && draft.transfer, 'Draft failed');
    const disp = interBranchCashTransferMockService.dispatchTransfer(draft.transfer.id, {
      id: superAdmin.id,
      fullName: superAdmin.fullName,
    });
    assert(disp.success && disp.transfer!.status === 'IN_TRANSIT', 'Dispatch failed');
    assertSystemReconciled('S26a Cash In Transit');

    const recv = interBranchCashTransferMockService.receiveTransfer(
      draft.transfer.id,
      { id: adminBr2.id, fullName: adminBr2.fullName },
      { actualReceivedAmount: 15000 }
    );
    assert(recv.success && recv.transfer!.status === 'RECEIVED', 'Receive failed');
    assert(approxEqual(paymentAccountMockService.getAccountById('ACC-011')!.currentBalance, br2SafeBefore + 15000), 'BR-002 Safe did not gain 15,000');
    assert(
      approxEqual(financialReportService.getIncomeStatement('ALL', todayRange).operatingProfit, pnlPostExp.operatingProfit),
      'Inter-branch cash transfer mutated P&L!'
    );
    assertSystemReconciled('S24-S25-S26 Complete');
    return 'Expense 1,200, Partial Settlement 800/1,000 (carry-forward 200), Cash Transfer 15k BR-001->BR-002 reconciled cleanly.';
  });

  // =========================================================================
  // CROSS-SYSTEM TIE-OUTS (Sections 17-28):
  // Customer AR, Supplier AP, Load Vendor AP, Inventory Valuation, Cash Book, Payment Accounts, P&L, TB, BS, User Filter, RBAC
  // =========================================================================
  runCase('TIE-CUST-SUP-EL-INV', '5-Way Customer AR, 5-Way Supplier AP, 4-Way Load Vendor & 4-Way FIFO+IMEI Stock Tie-Outs', () => {
    for (const scope of ['BR-001', 'BR-002', 'ALL'] as const) {
      // 17. Customer Receivables Tie-Out
      const arLedger = customerLedgerMockService.getBranchCustomerReceivables(scope);
      const arReport = roundMoney(
        salesReportService.getCustomerOutstandingRows(scope).reduce((s, r) => s + r.receivableBalance, 0)
      );
      const dashKpis = dashboardMockService.getDashboardData(scope).kpis;
      const bs = generalLedgerReportService.getBalanceSheet(scope);
      assert(approxEqual(arLedger, arReport), `[${scope}] AR Ledger ${arLedger} != Report ${arReport}`);
      assert(approxEqual(arLedger, dashKpis.totalCustomerReceivables), `[${scope}] AR Ledger ${arLedger} != Dashboard ${dashKpis.totalCustomerReceivables}`);
      assert(approxEqual(arLedger, bs.assets.customerReceivables), `[${scope}] AR Ledger ${arLedger} != BS ${bs.assets.customerReceivables}`);

      // 18. Supplier Payables Tie-Out (positive balances only; advances tracked separately)
      const supPayableLedger = supplierLedgerMockService.getTotalOutstandingPayable(scope);
      const supPayableReport = roundMoney(
        supplierReportService.getSupplierOutstandingRows(scope).reduce((s, r) => s + r.currentPayable, 0)
      );
      assert(approxEqual(supPayableLedger, supPayableReport), `[${scope}] Supplier Ledger ${supPayableLedger} != Report ${supPayableReport}`);
      assert(approxEqual(supPayableLedger, dashKpis.totalSupplierPayables), `[${scope}] Supplier Ledger != Dashboard`);
      assert(approxEqual(supPayableLedger, bs.liabilities.supplierPayables), `[${scope}] Supplier Ledger != BS`);

      // 19. Load Vendor Payables Tie-Out
      const elPayableLedger = loadVendorLedgerMockService.getTotalVendorPayables(scope);
      const elSummary = easyLoadReportService.getSummary(scope, todayRange);
      assert(approxEqual(elPayableLedger, elSummary.totalVendorPayables), `[${scope}] Load Vendor Ledger != Report`);
      assert(approxEqual(elPayableLedger, dashKpis.easyLoadVendorPayables ?? 0), `[${scope}] Load Vendor Ledger != Dashboard`);
      assert(approxEqual(elPayableLedger, bs.liabilities.loadVendorPayables), `[${scope}] Load Vendor Ledger != BS`);

      // 20. Inventory Valuation Tie-Out
      const invValReport = inventoryReportService.getValuationSummary(scope).totalCostValuation;
      const invReconSum = roundMoney(
        inventoryReportService.getStockReconciliationRows(scope, todayRange).reduce((s, r) => s + r.closingCostValue, 0)
      );
      assert(approxEqual(invValReport, invReconSum), `[${scope}] Inventory Valuation ${invValReport} != Recon Sum ${invReconSum}`);
      assert(approxEqual(invValReport, dashKpis.fifoInventoryCostValue), `[${scope}] Inventory Valuation != Dashboard ${dashKpis.fifoInventoryCostValue}`);
      assert(approxEqual(invValReport, bs.assets.inventoryCostValue), `[${scope}] Inventory Valuation != BS ${bs.assets.inventoryCostValue}`);
    }
    return 'All 4 subledger tie-outs (Customer AR, Supplier AP, Load Vendor AP, Inventory Valuation) equal Ledger === Report === Dashboard === BS across BR-001, BR-002 & ALL.';
  });

  runCase('TIE-CASHBOOK-ACCOUNTS-PNL-TB-BS', 'Cash Book, All Payment Accounts (incl Shared), P&L Exclusions, Trial Balance & Un-Plugged Balance Sheet', () => {
    // 21 & 22: Cash Book + All Payment Accounts
    for (const scope of ['BR-001', 'BR-002', 'ALL'] as const) {
      const cb = generalLedgerReportService.getCashBook(scope, todayRange);
      assert(approxEqual(cb.openingCash + cb.totalCashIn - cb.totalCashOut, cb.closingCash), `[${scope}] Cash Book Open+In-Out != Close`);
      const custody = paymentAccountMockService.getPhysicalCashCustodyBreakdown(scope);
      assert(approxEqual(cb.closingCash, custody.branchAvailableCash), `[${scope}] Cash Book Close ${cb.closingCash} != Custody Available ${custody.branchAvailableCash}`);

      const accSummaries = accountReportService.getAccountReconciliationItems(scope, todayRange);
      for (const acc of accSummaries) {
        assert(
          approxEqual(acc.openingBalance + acc.moneyIn - acc.moneyOut, acc.expectedClosing),
          `[${scope}] Account ${acc.accountName} Open+In-Out != Expected Closing`
        );
      }
    }

    // 23: P&L Exclusions (Purchase, Supplier Payment, Load Purchase, Vendor Payment, Internal Transfer, Inter-Branch Cash Transfer, Settlement NEVER in Income/Expense)
    const detInc = generalLedgerReportService.getDetailedIncomeLines('BR-001', wideRange);
    const detExp = generalLedgerReportService.getDetailedExpenseLines('BR-001', wideRange);
    const stmt = financialReportService.getIncomeStatement('BR-001', wideRange);
    const incSum = roundMoney(detInc.reduce((s, r) => s + r.netIncome, 0));
    const expSum = roundMoney(detExp.reduce((s, r) => s + r.amount, 0));
    assert(approxEqual(incSum - expSum, stmt.operatingProfit), `Detailed (${incSum} - ${expSum}) != Operating Profit ${stmt.operatingProfit}`);

    // 24 & 25: Verify Balance Sheet does NOT hide corruption via fake runtime plug!
    const acc1Before = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const bsClean = generalLedgerReportService.getBalanceSheet('BR-001');
    assert(bsClean.isBalanced && bsClean.difference === 0, 'Clean BS not balanced');
    paymentAccountMockService.updateBalance('ACC-001', 777); // simulate unjournaled balance corruption
    const bsCorrupted = generalLedgerReportService.getBalanceSheet('BR-001');
    paymentAccountMockService.updateBalance('ACC-001', -777); // restore immediately!
    assert(!bsCorrupted.isBalanced && approxEqual(bsCorrupted.difference, 777), 'CRITICAL: Balance Sheet hid an artificial Rs 777 asset discrepancy!');
    assert(approxEqual(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance, acc1Before), 'Account balance restore check');

    return 'Cash Book, All Payment Accounts, P&L Detailed Reconciliation & Un-Plugged Balance Sheet Corruption Detection verified.';
  });

  runCase('TIE-USER-RBAC-ROUTES', 'User Attribution Filter, Branch/Role Isolation & Reporting Route Drill-Down Safety', () => {
    // 26: User attribution across Sold By / Paid By / Collected By / Entered By
    const cashBookSales = generalLedgerReportService.getCashBook('BR-001', todayRange, salesBr1.id);
    assert(cashBookSales.entries.length > 0 && cashBookSales.entries.every((e) => e.userId === salesBr1.id), 'Cash Book user filter failed');

    const expAdmin = expenseReportService.getSummary('BR-001', todayRange, adminBr1.id);
    const expSales = expenseReportService.getSummary('BR-001', todayRange, salesBr1.id);
    assert(expAdmin.totalOperatingExpenses >= 1200, 'Expected admin expense >= 1200');
    assert(approxEqual(expSales.totalOperatingExpenses, salesExpBaseline), 'Admin expense leaked into Sales user report!');

    // Trial Balance must NOT accept userId filter (check ReportingCenterScreen source)
    const tbWhole = generalLedgerReportService.getTrialBalance('BR-001', todayRange);
    assert(tbWhole.isBalanced, 'Trial Balance must remain entity-wide balanced');

    // 27: Role & Branch RBAC + Read-only ALL guard
    const salesDenied = resolveRouteAccess(
      { role: 'SALES', permissions: salesBr1.permissions, assignedBranch: 'BR-001' },
      '#/management/reporting'
    );
    assert(!salesDenied.allowed, 'Sales user accessed management reporting');

    const br2SalesInvCheck = salesBr2;
    assert(br2SalesInvCheck.assignedBranchId === 'BR-002', 'Expected BR-002 sales user');

    const adminGlobalDenied = resolveRouteAccess(
      { role: 'ADMIN', permissions: adminBr1.permissions, assignedBranch: 'BR-001' },
      '#/management/global-overview'
    );
    assert(!adminGlobalDenied.allowed, 'Branch Admin accessed Super Admin branch comparison');

    const saAllAllowed = resolveRouteAccess(
      { role: 'SUPER_ADMIN', permissions: superAdmin.permissions },
      '#/management/accounts'
    );
    assert(saAllAllowed.allowed, 'Super Admin blocked from Accounts & Finance');

    let blockedAllWrite = false;
    try {
      purchaseMockService.postPurchase(
        {
          branchId: 'ALL',
          supplierId: supE2E.id,
          supplierInvoiceNo: 'BLOCK-ALL',
          purchaseDate: new Date().toISOString(),
          paymentMode: 'CREDIT',
          paidAmount: 0,
          items: [{ id: 'x', productId: cableProd.id, productName: cableProd.name, sku: cableProd.sku, quantity: 1, unitCost: 100, lineTotal: 100 }],
        },
        { id: superAdmin.id, fullName: superAdmin.fullName, role: superAdmin.role }
      );
    } catch {
      blockedAllWrite = true;
    }
    assert(blockedAllWrite, 'Write transaction allowed under branchId=ALL!');

    // 28: Drill-down URL routes resolve cleanly without 404/crash
    const adminRoutes = [
      '#/management/reporting',
      '#/management/accounts',
      '#/management/sales',
      '#/management/inventory',
      '#/management/purchases',
      '#/management/expenses',
      '#/management/shifts',
    ];
    for (const rt of adminRoutes) {
      const check = resolveRouteAccess(
        { role: 'ADMIN', permissions: adminBr1.permissions, assignedBranch: 'BR-001' },
        rt
      );
      assert(check.allowed, `Admin blocked from valid drilldown route ${rt}`);
    }
    return 'User filters, Role/Branch RBAC, ALL read-only enforcement & 7 drill-down routes verified cleanly.';
  });

  const passed = results.filter((r) => r.pass).length;
  const failed = results.filter((r) => !r.pass).length;
  console.log('\n============================================================');
  console.log(`FINAL END-TO-END INTEGRATED RECONCILIATION: ${passed} / ${results.length} PASSED, ${failed} FAILED`);
  console.log('============================================================\n');
  if (failed > 0) {
    process.exit(1);
  }
}

runSuite();
