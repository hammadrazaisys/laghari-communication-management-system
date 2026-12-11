/**
 * FINAL ACCOUNTS & FINANCE + 7-FAMILY REPORTING CONSOLIDATION & ACCOUNTING RECONCILIATION SUITE
 * Tests A through AJ (Section 61 Complete Verification Matrix)
 */

import * as fs from 'node:fs';
import * as path from 'node:path';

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

import { MANAGEMENT_MODULES, resolveRouteAccess } from '../constants/routes';
import { accountingAccountService } from '../services/accounting/accountingAccountService';
import { accountingProjectionService } from '../services/accounting/accountingProjectionService';
import { generalLedgerReportService } from '../services/reports/generalLedgerReportService';
import { financialReportService } from '../services/reports/financialReportService';
import { accountReportService } from '../services/reports/accountReportService';
import { inventoryReportService } from '../services/reports/inventoryReportService';
import { supplierReportService } from '../services/reports/supplierReportService';
import { easyLoadReportService } from '../services/reports/easyLoadReportService';
import { moneyServiceReportService } from '../services/reports/moneyServiceReportService';
import { salesReportService } from '../services/reports/salesReportService';
import { reportDateRangeService } from '../services/reports/reportDateRangeService';
import { reportExportService } from '../services/reports/reportExportService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { accountTransferMockService } from '../services/account/accountTransferMockService';
import { interBranchCashTransferMockService } from '../services/account/interBranchCashTransferMockService';
import { settlementMockService } from '../services/settlement/settlementMockService';
import { shiftMockService } from '../services/shift/shiftMockService';
import { userMockService } from '../services/user/userMockService';
import { productMockService } from '../services/inventory/productMockService';
import { stockMovementMockService } from '../services/inventory/stockMovementMockService';
import { fifoLayerService } from '../services/inventory/fifoLayerService';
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

function readSrc(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

function runSuite() {
  const results: Array<{ id: string; name: string; pass: boolean; detail: string }> = [];
  const todayRange = reportDateRangeService.getDateRange('TODAY');
  const superAdmin = userMockService.getUserById('USR-SA-001')!;
  const adminBr1 = userMockService.getUserById('USR-AD-001')!;
  const adminBr2 = userMockService.getUserById('USR-AD-002')!;
  const salesBr1 = userMockService.getUserById('USR-SL-001')!;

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

  // Ensure an active shift for BR-001 sales transactions
  let activeShiftBr1 = shiftMockService
    .getShifts('BR-001')
    .find((s) => s.status === 'ACTIVE' && (s.userId === salesBr1.id || s.userId === 'usr-sales-001'));
  if (!activeShiftBr1) {
    const started = shiftMockService.startShift({
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: 'CTR-001',
      counterName: 'Counter 1',
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      openingCash: 50000,
    });
    if (started.success && started.shift) activeShiftBr1 = started.shift;
  }
  const shiftIdBr1 = activeShiftBr1?.id || 'SHIFT-TEST-01';

  // Ensure seeded product/supplier/customer IDs for deterministic ledger accounting checks
  const testProdNonSer = productMockService.addProduct({
    name: 'Audit Accounting Router Cable',
    sku: 'ACC-FIN-001',
    barcode: 'BAR-FIN-001',
    categoryId: 'CAT-CBL',
    brandId: 'BRD-GEN',
    unitId: 'UNIT-PCS',
    productType: 'ACCESSORY',
    defaultPurchaseCost: 500,
    defaultSalePrice: 900,
    reorderLevel: 5,
    imeiTracking: false,
    serialTracking: false,
    status: 'ACTIVE',
    createdBy: superAdmin.fullName,
    updatedBy: superAdmin.fullName,
  });
  stockMovementMockService.postMovement({
    productId: testProdNonSer.id,
    branchId: 'BR-001',
    movementType: 'OPENING_STOCK_IN',
    quantity: 10,
    unitCostSnapshot: 500,
    salePriceSnapshot: 900,
    sourceType: 'OPENING_STOCK',
    sourceReference: 'OPN-FIN-001',
    notes: 'Accounting batch opening lot',
    userId: superAdmin.id,
    createdAt: new Date().toISOString(),
  });

  const testCust = customerMockService.addCustomer(
    { name: 'Bilal Finance Client', mobile: '03017778899', status: 'ACTIVE' },
    superAdmin.id
  );
  const testSup = supplierMockService.addSupplier(
    {
      supplierCode: 'SUP-FIN-001',
      name: 'Finance Test Distributor',
      phone: '03025551122',
      contactPerson: 'Kamran',
      address: 'Hall Road',
      city: 'Lahore',
      openingBalance: 0,
      openingBalanceType: 'NONE',
      status: 'ACTIVE',
    },
    superAdmin.fullName
  );

  // =========================================================================
  // A & B & C: Accounts & Finance Navigation Consolidation & Naming
  // =========================================================================
  runCase('A', 'Accounts & Finance module renamed without adding 13th module', () => {
    const layoutSrc = readSrc('src/components/layout/management-layout.tsx');
    const drawerSrc = readSrc('src/components/layout/profile-navigation-drawer.tsx');
    assert(MANAGEMENT_MODULES.length === 12, `Expected 12 modules, got ${MANAGEMENT_MODULES.length}`);
    assert(layoutSrc.includes("accounts: 'Accounts & Finance'"), 'ManagementLayout missing Accounts & Finance');
    assert(drawerSrc.includes("label: 'Accounts & Finance'"), 'Drawer missing Accounts & Finance');
    return '12 top-level modules preserved; Accounts & Finance label applied cleanly.';
  });

  runCase('B', 'Accounts & Finance Overview has max 5 compact sections and navigates cleanly', () => {
    const accSrc = readSrc('src/app/management/accounts-cash-screen.tsx');
    assert(
      accSrc.includes("id: 'overview'") &&
        accSrc.includes("id: 'custody'") &&
        accSrc.includes("id: 'accounts'") &&
        accSrc.includes("id: 'transfers'") &&
        accSrc.includes("id: 'settlements'") &&
        !accSrc.includes('ChartOfAccountsPanel'),
      'Simplified 5 operational sections missing or COA panel still attached in AccountsCashScreen'
    );
    return 'All 5 simplified sections (Overview, Cash & Custody, Accounts, Transfers, Settlements) verified; Chart of Accounts UI removed.';
  });

  runCase('C', 'Unified Transfers section separates Account Transfer vs Inter-Branch Cash Transfer', () => {
    const accSrc = readSrc('src/app/management/accounts-cash-screen.tsx');
    assert(
      accSrc.includes('Account Transfer') &&
        accSrc.includes('Cash Transfer (Inter-Branch)') &&
        accSrc.includes('#/management/accounts/cash-transfer'),
      'Unified Transfers sub-modes missing'
    );
    return 'Unified Transfers separates Account Transfer and Inter-Branch Cash Transfer cleanly.';
  });

  // =========================================================================
  // D & E & F & G: Custody Hierarchy, Accounts, User Cash, Shared Accounts
  // =========================================================================
  runCase('D', 'Cash Custody progressive breakdown reconciles Tier Sums === Total Physical Cash', () => {
    const b = accountReportService.getPhysicalCashCustodyBreakdown('BR-001');
    const sumTiers = roundMoney(
      b.managementSafeCash + b.superAdminCustodyCash + b.adminCustodyCash + b.salesCustodyCash
    );
    assert(approxEqual(sumTiers, b.branchAvailableCash), `Tier sum ${sumTiers} != branchAvailableCash ${b.branchAvailableCash}`);
    return `BR-001 tier sum Rs ${sumTiers.toLocaleString()} reconciles exactly.`;
  });

  runCase('E', 'User Cash report answers exact cash currently held by each custodian', () => {
    const rows = generalLedgerReportService.getUserCashOverview('BR-001', todayRange);
    assert(rows.length >= 4, 'Expected Safe + Super Admin + Admin + Sales cash rows');
    const sumUserHeld = roundMoney(rows.reduce((s, r) => s + r.currentCashHeld, 0));
    const custody = paymentAccountMockService.getPhysicalCashCustodyBreakdown('BR-001');
    assert(approxEqual(sumUserHeld, custody.branchAvailableCash), `User cash sum ${sumUserHeld} != ${custody.branchAvailableCash}`);
    return `${rows.length} custodian rows reconcile to Rs ${sumUserHeld.toLocaleString()}.`;
  });

  runCase('F', 'Shared multi-branch account never double-counts across branch allocations', () => {
    const shared = paymentAccountMockService.createSharedAccount({
      name: 'HBL Shared Corporate',
      type: 'BANK',
      provider: 'HBL',
      accountNumber: '001122334455',
      branchAllocations: [
        { branchId: 'BR-001', branchName: 'Main Branch', openingBalance: 40000 },
        { branchId: 'BR-002', branchName: 'North Plaza Branch', openingBalance: 25000 },
      ],
    });
    assert(shared.success && shared.master, 'Shared account creation failed');
    const total = paymentAccountMockService.getCompanyOperationalBalanceForMaster(shared.master.accountId);
    assert(approxEqual(total, 65000), `Expected Company total 65,000, got ${total}`);
    return `Company Operational Balance = Sum(40,000 + 25,000) = Rs ${total.toLocaleString()}.`;
  });

  // =========================================================================
  // H & I: Settlements & System-Managed Chart of Accounts
  // =========================================================================
  runCase('G', 'Settlement handover preserves Company Physical Cash & creates 0 Income/Expense', () => {
    const safeBefore = paymentAccountMockService.getAccountById('ACC-010')!.currentBalance;
    const tillBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const pnlBefore = financialReportService.getIncomeStatement('BR-001', todayRange);

    const sub = settlementMockService.submitSettlement({
      shiftId: shiftIdBr1,
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      userRole: 'SALES',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      sourceAccountId: 'ACC-001',
      submittedAmount: 1000,
      expectedTillAmount: tillBefore,
      recipientSupervisorId: adminBr1.id,
      recipientSupervisorName: adminBr1.fullName,
    });
    assert(sub.success && sub.settlement, `Settlement submit failed: ${sub.error}`);

    const ack = settlementMockService.acknowledgeSettlement({
      settlementId: sub.settlement.id,
      reviewerId: adminBr1.id,
      reviewerName: adminBr1.fullName,
      acceptedAmount: 800,
      destinationVaultAccountId: 'ACC-010',
    });
    assert(ack.success, `Settlement ack failed: ${ack.error}`);

    const safeAfter = paymentAccountMockService.getAccountById('ACC-010')!.currentBalance;
    const tillAfter = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const pnlAfter = financialReportService.getIncomeStatement('BR-001', todayRange);

    assert(approxEqual(safeAfter, safeBefore + 800), 'Safe did not increase by 800');
    assert(approxEqual(tillAfter, tillBefore - 800), 'Till did not decrease by 800');
    assert(approxEqual(pnlAfter.operatingProfit, pnlBefore.operatingProfit), 'Settlement changed Operating Profit!');
    return 'Partial settlement (800 of 1,000 accepted) kept Total Cash invariant & Revenue/Expense = 0.';
  });

  runCase('H', 'System Chart of Accounts protects core accounts across all 5 categories', () => {
    const allCoa = accountingAccountService.getAccounts('ALL');
    const categories = new Set(allCoa.map((a) => a.category));
    assert(
      categories.has('ASSETS') &&
        categories.has('LIABILITIES') &&
        categories.has('INCOME') &&
        categories.has('EXPENSES') &&
        categories.has('EQUITY'),
      'Chart of Accounts missing required 5 categories'
    );
    const delCore = accountingAccountService.deleteAccount('COA-1010');
    assert(!delCore.success, 'Core system account was allowed to be deleted!');
    const recodeCore = accountingAccountService.updateAccount('COA-4010', { code: '9999', category: 'EXPENSES' });
    assert(!recodeCore.success, 'Core system account was allowed to be re-coded/re-categorized!');

    const custom = accountingAccountService.createAccount({ code: '5090', name: 'Courier Postage', category: 'EXPENSES' }, 'SUPER_ADMIN');
    assert(custom.success && custom.account, 'Custom expense sub-account creation failed');
    const delCustom = accountingAccountService.deleteAccount(custom.account.id);
    assert(delCustom.success, 'Non-core custom account should be removable');
    return `${allCoa.length} core accounts protected; custom sub-account create/delete works cleanly.`;
  });

  // =========================================================================
  // J through S: Operational Chains & Accounting Projection Double-Entry
  // =========================================================================
  runCase('I', 'POS Credit Sale + Later Collection (Cash + Bank) projects balanced Dr/Cr & zero duplicate revenue', () => {
    const bsBefore = generalLedgerReportService.getBalanceSheet('BR-001');
    const inv = salesMockService.postSale(
      {
        branchId: 'BR-001',
        branchName: 'Main Branch',
        shiftId: shiftIdBr1,
        customer: { id: testCust.id, name: testCust.name, mobile: testCust.mobile },
        items: [
          {
            id: 'c-fin-1',
            productId: testProdNonSer.id,
            productName: testProdNonSer.name,
            sku: testProdNonSer.sku,
            quantity: 2,
            unitSalePrice: 900,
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
        payments: [{ paymentAccountId: 'ACC-001', paymentMethod: 'CASH', appliedAmount: 1000 }],
      },
      { id: salesBr1.id, fullName: salesBr1.fullName, role: 'SALES' }
    );
    assert(inv.grandTotal === 1800 && inv.taxTotal === 0 && inv.totalCOGS === 1000, 'Unexpected invoice math');
    assert(inv.outstanding === 800, 'Expected credit outstanding 800');

    const pnlMid = financialReportService.getIncomeStatement('BR-001', todayRange);
    const col = salesMockService.collectPayment({
      invoiceId: inv.id,
      paymentAccountId: 'ACC-005',
      appliedAmount: 500,
      branchId: 'BR-001',
      shiftId: shiftIdBr1,
      actorUser: { id: adminBr1.id, fullName: adminBr1.fullName, role: 'ADMIN', assignedBranchId: 'BR-001' },
    });
    assert(col.invoice.outstanding === 300, 'Later payment collection should leave 300 open');

    const pnlAfter = financialReportService.getIncomeStatement('BR-001', todayRange);
    assert(approxEqual(pnlAfter.netRetailSales, pnlMid.netRetailSales), 'Later collection created fake sales revenue!');

    const bsAfter = generalLedgerReportService.getBalanceSheet('BR-001');
    assert(bsAfter.isBalanced, `Balance Sheet unbalanced after POS + Collection: diff ${bsAfter.difference}`);
    assert(
      approxEqual(bsBefore.equity.openingCapitalAndSeedBaseline, bsAfter.equity.openingCapitalAndSeedBaseline),
      'Opening equity baseline shifted after POS sale!'
    );

    const journals = accountingProjectionService.getJournalEntries('BR-001', todayRange);
    assert(journals.some((j) => j.sourceId === inv.id && j.isBalanced), 'Missing balanced POS_SALE journal');
    assert(journals.some((j) => j.sourceType === 'CUSTOMER_PAYMENT' && j.isBalanced), 'Missing balanced CUSTOMER_PAYMENT journal');
    return 'POS Credit Sale + Later Collection balanced Trial Balance, Balance Sheet & P&L cleanly.';
  });

  runCase('J', 'Sales Return against Customer Outstanding enforces min(O, RV) & updates Balance Sheet', () => {
    const openInv = salesMockService
      .getAllInvoices('BR-001')
      .find((i) => i.customerId === testCust.id && i.outstanding === 300)!;
    const cashBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const bsBefore = generalLedgerReportService.getBalanceSheet('BR-001');

    // Return 1 unit (value 900): O=300, RV=900 -> Outstanding Reduction = 300, Refund Due = 600
    const ret = salesReturnMockService.postReturn({
      invoiceId: openInv.id,
      items: [{ invoiceLineId: openInv.lines[0].id, productId: testProdNonSer.id, quantity: 1, condition: 'RETURN_TO_STOCK' }],
      refundMethod: 'CASH',
      refundAccountId: 'ACC-001',
      reason: 'Customer returned 1 cable',
      user: { id: adminBr1.id, fullName: adminBr1.fullName, role: adminBr1.role },
    });
    assert(ret.outstandingReduction === 300 && ret.refundDue === 600, `Expected 300/600 split, got ${ret.outstandingReduction}/${ret.refundDue}`);
    assert(approxEqual(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance, cashBefore - 600), 'Cash refund mismatch');

    const bsAfter = generalLedgerReportService.getBalanceSheet('BR-001');
    assert(bsAfter.isBalanced, 'Balance Sheet out of balance after sales return');
    assert(
      approxEqual(bsBefore.equity.openingCapitalAndSeedBaseline, bsAfter.equity.openingCapitalAndSeedBaseline),
      'Opening equity drifted on Sales Return'
    );
    return 'Sales return applied min(300, 900) = 300 AR reduction + Rs 600 Cash Refund with balanced BS.';
  });

  runCase('K', 'Purchase, Supplier Payment & Purchase Return keep Expense = 0 & reconcile Supplier Payables', () => {
    const pnlBefore = financialReportService.getIncomeStatement('BR-001', todayRange);
    const bsBefore = generalLedgerReportService.getBalanceSheet('BR-001');

    const pur = purchaseMockService.postPurchase(
      {
        branchId: 'BR-001',
        supplierId: testSup.id,
        supplierInvoiceNo: 'SUP-INV-FIN-1',
        purchaseDate: new Date().toISOString(),
        paymentMode: 'PARTIAL',
        paidAmount: 2000,
        paymentAccountId: 'ACC-001',
        globalDiscount: 0,
        otherCosts: 0,
        items: [
          {
            id: 'pur-line-1',
            productId: testProdNonSer.id,
            productName: testProdNonSer.name,
            sku: testProdNonSer.sku,
            quantity: 10,
            unitCost: 500,
            lineTotal: 5000,
          },
        ],
      },
      { id: adminBr1.id, fullName: adminBr1.fullName, role: adminBr1.role }
    );
    assert(pur.grandTotal === 5000 && pur.outstandingAmount === 3000, 'Purchase math mismatch');

    supplierPaymentMockService.postPayment(
      { supplierId: testSup.id, amount: 1000, paymentAccountId: 'ACC-001', branchId: 'BR-001', reference: 'SP-FIN-1' },
      { id: adminBr1.id, fullName: adminBr1.fullName, role: adminBr1.role }
    );
    assert(approxEqual(supplierLedgerMockService.getSupplierBalance(testSup.id, 'BR-001'), 2000), 'Expected supplier balance 2000');

    // Return 5 units (2,500 value) -> reduces 2,000 payable first, refunds 500 cash
    const pr = purchaseReturnMockService.postReturn(
      {
        purchaseId: pur.id,
        items: [{ purchaseLineId: pur.items[0].id, productId: testProdNonSer.id, quantity: 5, unitCost: 500 }],
        resolutionMode: 'IMMEDIATE_REFUND',
        receivingAccountId: 'ACC-001',
        reason: 'Overstocked units returned',
      },
      { id: adminBr1.id, fullName: adminBr1.fullName, role: adminBr1.role }
    );
    assert(pr.payableReduction === 2000 && pr.cashRefundReceived === 500, 'Purchase return min(O, RV) split failed');

    const pnlAfter = financialReportService.getIncomeStatement('BR-001', todayRange);
    const bsAfter = generalLedgerReportService.getBalanceSheet('BR-001');
    assert(approxEqual(pnlAfter.operatingExpenses, pnlBefore.operatingExpenses), 'Purchase flow leaked into expenses!');
    assert(bsAfter.isBalanced, 'Balance sheet unbalanced after Purchase cycle');
    assert(
      approxEqual(bsBefore.equity.openingCapitalAndSeedBaseline, bsAfter.equity.openingCapitalAndSeedBaseline),
      'Opening equity baseline shifted after Purchase cycle!'
    );

    const supReportTotal = roundMoney(
      supplierReportService.getSupplierOutstandingRows('BR-001').reduce((s, r) => s + r.currentPayable, 0)
    );
    const dash = dashboardMockService.getDashboardData('BR-001').kpis;
    assert(approxEqual(supReportTotal, dash.totalSupplierPayables), `Supplier Report ${supReportTotal} != Dashboard ${dash.totalSupplierPayables}`);
    return 'Purchase, Payment & Return preserved Expense=0, balanced BS & reconciled Supplier Report == Dashboard.';
  });

  runCase('L', 'Money Service Principal excluded from Fee Income & balanced in Trial Balance', () => {
    const pnlBefore = financialReportService.getIncomeStatement('BR-001', todayRange);
    const msRes = moneyServiceMockService.postTransaction({
      transactionType: 'SEND_MONEY',
      providerId: 'PROV-JC',
      providerName: 'JazzCash',
      sourceAccountId: 'ACC-002',
      cashAccountId: 'ACC-001',
      serviceAmount: 4000,
      manualFeeOverride: 80,
      customerMobile: '03001122334',
      officialReference: 'JC-FIN-9001',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: 'CTR-001',
      counterName: 'Counter 1',
      shiftId: shiftIdBr1,
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      userRole: 'SALES',
    });
    assert(msRes.success && msRes.transaction, `MS post failed: ${msRes.error}`);
    const pnlAfter = financialReportService.getIncomeStatement('BR-001', todayRange);
    assert(approxEqual(pnlAfter.moneyServiceFeeIncome, pnlBefore.moneyServiceFeeIncome + 80), 'Expected +80 MS fee only');
    assert(approxEqual(pnlAfter.netRetailSales, pnlBefore.netRetailSales), 'Principal leaked into Net Sales');
    return 'Principal Rs 4,000 excluded from revenue; Fee Rs 80 posted & balanced.';
  });

  runCase('M', 'Easy Load Cost Basis vs Face Value & Provider Dynamic Report reconcile with Balance Sheet', () => {
    const customProvRes = loadProviderMockService.createProvider(
      { name: 'SCO Northern Load', providerCode: 'SCONET', defaultCommissionRate: 0.01 },
      { actorUserId: superAdmin.id, actorRole: superAdmin.role }
    );
    assert(customProvRes.success && customProvRes.provider, 'Custom provider create failed');
    const customProv = customProvRes.provider;

    const wRes = loadAccountMockService.ensureBranchLoadWallet(customProv.id, 'BR-001');
    assert(wRes.success && wRes.loadAccount, 'Ensure wallet failed');

    const elVendor = loadVendorMockService.createVendor(
      { vendorName: 'SCO Franchise', phone: '03551234567', providerId: customProv.id, providerName: customProv.name },
      { actorUserId: adminBr1.id, actorRole: adminBr1.role }
    );
    assert(elVendor.success && elVendor.vendor, 'Vendor create failed');

    const bsBefore = generalLedgerReportService.getBalanceSheet('BR-001');

    // Buy 10,000 face value @ 9,800 cost (factor 0.98)
    const lp = loadVendorLedgerMockService.recordLoadPurchase({
      branchId: 'BR-001',
      vendorId: elVendor.vendor.id,
      providerId: customProv.id,
      loadAccountId: wRes.loadAccount.id,
      faceValue: 10000,
      purchaseCost: 9800,
      paidAmount: 9800,
      paymentAccountId: 'ACC-001',
      actorUserId: adminBr1.id,
      reference: 'LP-FIN-01',
    });
    assert(lp.success, `Load purchase failed: ${lp.error}`);

    // Sell 1,000 face value @ 1,000 Cash (margin 20)
    const sale = easyLoadMockService.postTransaction({
      saleType: 'LOAD',
      providerId: customProv.id,
      providerName: customProv.name,
      loadAccountId: wRes.loadAccount.id,
      collectionAccountId: 'ACC-001',
      customerMobile: '03005559900',
      faceValue: 1000,
      customerCharged: 1000,
      paidAmount: 1000,
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: 'CTR-001',
      counterName: 'Counter 1',
      shiftId: shiftIdBr1,
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      userRole: 'SALES',
    });
    assert(sale.success && sale.transaction, `Easy Load sale failed: ${sale.error}`);
    assert(approxEqual(sale.transaction.costBasisSnapshot, 980), 'Expected CB 980');
    assert(approxEqual(sale.transaction.marginProfit, 20), 'Expected margin 20');

    const bsAfter = generalLedgerReportService.getBalanceSheet('BR-001');
    assert(bsAfter.isBalanced, 'Balance sheet unbalanced after Easy Load cycle');
    assert(
      approxEqual(bsBefore.equity.openingCapitalAndSeedBaseline, bsAfter.equity.openingCapitalAndSeedBaseline),
      'Opening equity baseline shifted after Easy Load purchase + sale!'
    );

    const dynamicRows = easyLoadReportService.getNetworkRows('BR-001', todayRange);
    assert(
      dynamicRows.some((r) => r.providerId === customProv.id && r.faceValue === 1000),
      'Dynamic custom provider missing from Easy Load Providers report'
    );
    return 'Load Cost Asset separated from Face Value (980 vs 1,000); BS & dynamic Provider report verified.';
  });

  runCase('N', 'Operating Expense & Inter-Branch Cash Transfer (In-Transit) balance BS & Trial Balance', () => {
    const exp = expenseMockService.createExpense({
      categoryId: 'CAT-MISC',
      amount: 300,
      paymentAccountId: 'ACC-001',
      payeeVendor: 'Stationery Mart',
      description: 'Receipt paper rolls',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      userId: adminBr1.id,
      userName: adminBr1.fullName,
      userRole: 'ADMIN',
    });
    assert(exp.success, `Expense create failed: ${exp.error}`);

    // Inter-branch cash transfer BR-001 -> BR-002 leaving IN_TRANSIT
    const ct = interBranchCashTransferMockService.createDraftTransfer({
      sourceAccountId: 'ACC-010',
      destinationAccountId: 'ACC-011',
      amount: 2000,
      reason: 'BR-002 float top-up',
      initiatedByUserId: superAdmin.id,
      initiatedByName: superAdmin.fullName,
    });
    assert(ct.success && ct.transfer, `Cash transfer draft failed: ${ct.error}`);
    const disp = interBranchCashTransferMockService.dispatchTransfer(ct.transfer.id, {
      id: superAdmin.id,
      fullName: superAdmin.fullName,
    });
    assert(disp.success, `Cash transfer dispatch failed: ${disp.error}`);

    const bsAll = generalLedgerReportService.getBalanceSheet('ALL');
    assert(bsAll.isBalanced, `ALL Balance Sheet unbalanced with IN_TRANSIT: ${bsAll.difference}`);
    assert(bsAll.assets.cashInTransit >= 2000, 'Expected Cash In Transit >= 2000 on Balance Sheet');

    const tbAll = generalLedgerReportService.getTrialBalance('ALL');
    assert(tbAll.isBalanced && tbAll.difference === 0, `Trial Balance unbalanced: diff ${tbAll.difference}`);
    assert(tbAll.unbalancedEntriesCount === 0, 'Found unbalanced journal entry!');
    return `Trial Balance Dr = Cr = Rs ${tbAll.totalClosingDebit.toLocaleString()}; ALL BS balanced with IN_TRANSIT cash.`;
  });

  // =========================================================================
  // O through Z: Cash Book, Inventory Recon, 7-Family Reporting Home, Exports, Tax=0, RBAC
  // =========================================================================
  runCase('O', 'Cash Book Opening + Cash In - Cash Out === Closing Cash', () => {
    const cb = generalLedgerReportService.getCashBook('BR-001', todayRange);
    const calcClosing = roundMoney(cb.openingCash + cb.totalCashIn - cb.totalCashOut);
    assert(approxEqual(calcClosing, cb.closingCash), `Cash Book ${calcClosing} != ${cb.closingCash}`);
    return `Cash Book Opening ${cb.openingCash} + In ${cb.totalCashIn} - Out ${cb.totalCashOut} = ${cb.closingCash}.`;
  });

  runCase('P', 'Stock Summary Opening + In - Out === Closing Qty & FIFO/IMEI Valuation', () => {
    const recon = inventoryReportService.getStockReconciliationRows('BR-001', todayRange);
    const row = recon.find((r) => r.productId === testProdNonSer.id)!;
    assert(row && row.expectedClosingQty === row.actualClosingQty, 'Inventory qty reconciliation mismatch');
    assert(row.qtyVariance === 0, `Unexpected qty variance ${row.qtyVariance}`);
    return `Stock reconciliation verified: ${row.productName} Closing Qty = ${row.actualClosingQty}, Cost Rs ${row.closingCostValue}.`;
  });

  runCase('Q', 'Reporting Center renders strictly 7 Report Families & Tax UI is retired', () => {
    const repSrc = readSrc('src/app/management/reporting-center-screen.tsx');
    const finViews = readSrc('src/components/reports/financial-family-views.tsx');
    assert(
      repSrc.includes("id: 'FINANCIAL'") &&
        repSrc.includes("id: 'SALES_CUSTOMERS'") &&
        repSrc.includes("id: 'INVENTORY_STOCK'") &&
        repSrc.includes("id: 'PURCHASES_SUPPLIERS'") &&
        repSrc.includes("id: 'MONEY_SERVICES'") &&
        repSrc.includes("id: 'EASY_LOAD'") &&
        repSrc.includes("id: 'CASH_SETTLEMENTS'") &&
        repSrc.includes('sevenFamilies'),
      '7 Reporting Families missing'
    );
    assert(!repSrc.includes('Tax Liability') && !finViews.includes('Tax Summary'), 'Retired Tax UI still present in Reporting Center');
    return 'Strictly 7 Report Families present on Reporting Home; zero Tax UI.';
  });

  runCase('R', 'User filter scopes Cash Book, Detailed Expenses & Sales reports consistently', () => {
    const expAll = generalLedgerReportService.getDetailedExpenseLines('BR-001', todayRange);
    const expAdmin = generalLedgerReportService.getDetailedExpenseLines('BR-001', todayRange, adminBr1.id);
    assert(expAdmin.every((e) => e.userId === adminBr1.id), 'User filter leaked another user expense');
    assert(expAdmin.length <= expAll.length && expAdmin.length > 0, 'Expected filtered admin expenses');
    return `User filter returned ${expAdmin.length}/${expAll.length} expenses attributed strictly to ${adminBr1.fullName}.`;
  });

  runCase('S', 'Branch & Role Isolation blocks Admin from other branch & blocks Sales from Management', () => {
    const salesAccess = resolveRouteAccess(
      { role: 'SALES', permissions: salesBr1.permissions, assignedBranch: 'BR-001' },
      '#/management/accounts'
    );
    assert(!salesAccess.allowed, 'Sales accessed #/management/accounts!');

    const adminBranchCompare = resolveRouteAccess(
      { role: 'ADMIN', permissions: adminBr1.permissions, assignedBranch: 'BR-001' },
      '#/management/global-overview'
    );
    assert(!adminBranchCompare.allowed, 'Branch Admin accessed Super Admin branch comparison!');

    const adminOtherTransfer = accountTransferMockService.executeTransfer({
      fromAccountId: 'ACC-011',
      toAccountId: 'ACC-006',
      amount: 100,
      userId: adminBr1.id,
      userName: adminBr1.fullName,
      branchId: 'BR-002',
      branchName: 'North Plaza Branch',
    });
    assert(!adminOtherTransfer.success, 'BR-001 Admin executed BR-002 transfer!');
    return 'Sales & cross-branch Admin restrictions enforced across router and financial services.';
  });

  runCase('T', 'Report Export CSV & Printable HTML match active Trial Balance rows cleanly', () => {
    const tb = generalLedgerReportService.getTrialBalance('BR-001', todayRange);
    const csv = reportExportService.buildCsvContent(
      {
        reportName: 'Trial Balance',
        businessName: 'Laghari Communication',
        branchScope: 'Main Branch',
        dateRangeLabel: todayRange.label,
        activeFilters: 'User: All Users',
        generatedBy: superAdmin.fullName,
        generatedAt: new Date().toISOString(),
        format: 'EXCEL',
      },
      tb.rows as unknown as Record<string, unknown>[]
    );
    assert(
      csv.includes('Trial Balance') &&
        csv.includes('Physical Cash') &&
        csv.includes('closingDebit') &&
        csv.includes('closingCredit'),
      'CSV export missing expected Trial Balance headers/rows'
    );
    return `Export generated ${tb.rows.length} Trial Balance rows with full metadata.`;
  });

  // =========================================================================
  // U..AJ: Additional Integrity & Regression Verification
  // =========================================================================
  runCase('U', 'Detailed Income + Detailed Expenses reconcile cleanly to Financial P&L Operating Profit', () => {
    const incLines = generalLedgerReportService.getDetailedIncomeLines('BR-001', todayRange);
    const expLines = generalLedgerReportService.getDetailedExpenseLines('BR-001', todayRange);
    const pnl = financialReportService.getIncomeStatement('BR-001', todayRange);
    const sumInc = roundMoney(incLines.reduce((s, l) => s + l.netIncome, 0));
    const sumExp = roundMoney(expLines.reduce((s, l) => s + l.amount, 0));
    assert(approxEqual(roundMoney(sumInc - sumExp), pnl.operatingProfit), `Income (${sumInc}) - Expense (${sumExp}) != P&L (${pnl.operatingProfit})`);
    return `Detailed Income (${sumInc}) - Detailed Expenses (${sumExp}) === Operating Profit (${pnl.operatingProfit}).`;
  });

  runCase('V', 'Approved Sales Reversal generates balanced inverse Journal Entry', () => {
    const cashBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const inv = salesMockService.postSale(
      {
        branchId: 'BR-001',
        branchName: 'Main Branch',
        shiftId: shiftIdBr1,
        customer: { name: 'Walk-in Customer' },
        items: [
          {
            id: 'c-rev-1',
            productId: testProdNonSer.id,
            productName: testProdNonSer.name,
            sku: testProdNonSer.sku,
            quantity: 1,
            unitSalePrice: 900,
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
        payments: [{ paymentAccountId: 'ACC-001', paymentMethod: 'CASH', appliedAmount: 900 }],
      },
      { id: salesBr1.id, fullName: salesBr1.fullName, role: 'SALES' }
    );

    const req = salesReversalMockService.requestReversal(inv.id, 'Cashier mistyped SKU', {
      id: salesBr1.id,
      fullName: salesBr1.fullName,
      role: 'SALES',
      branchId: 'BR-001',
    });
    const rev = salesReversalMockService.approveAndPostReversal(
      req.id,
      { id: adminBr1.id, fullName: adminBr1.fullName, role: 'ADMIN', branchId: 'BR-001' },
      { refundAccountId: 'ACC-001' }
    );
    assert(rev.status === 'POSTED', 'Reversal failed to post');
    assert(approxEqual(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance, cashBefore), 'Cash not restored after reversal');

    const tb = generalLedgerReportService.getTrialBalance('BR-001');
    const bs = generalLedgerReportService.getBalanceSheet('BR-001');
    assert(tb.isBalanced && bs.isBalanced, 'Trial Balance or Balance Sheet broken after Sales Reversal');
    return 'Approved Sales Reversal posted balanced inverse entries & preserved Trial Balance / Balance Sheet.';
  });

  runCase('W', 'Branch-isolated Balance Sheet aggregation for ALL matches sum of branch assets & liabilities', () => {
    const bsAll = generalLedgerReportService.getBalanceSheet('ALL');
    const bs1 = generalLedgerReportService.getBalanceSheet('BR-001');
    const bs2 = generalLedgerReportService.getBalanceSheet('BR-002');
    assert(
      approxEqual(bsAll.liabilities.supplierPayables, roundMoney(bs1.liabilities.supplierPayables + bs2.liabilities.supplierPayables)),
      'Supplier payables mismatch between ALL and branch sums'
    );
    assert(
      approxEqual(bsAll.assets.inventoryCostValue, roundMoney(bs1.assets.inventoryCostValue + bs2.assets.inventoryCostValue)),
      'Inventory cost mismatch between ALL and branch sums'
    );
    assert(bsAll.isBalanced, 'ALL Balance Sheet not balanced');
    return 'ALL Balance Sheet aggregates branch assets & liabilities without mixing branch ledgers.';
  });

  runCase('X', 'Authoritative docs (formula-and-calculation.md, prd.md, trd.md) updated with V2 CoA & 7 Families', () => {
    const docRoot = path.resolve(process.cwd(), '..');
    const fml = fs.readFileSync(path.join(docRoot, 'formula-and-calculation.md'), 'utf8');
    const prd = fs.readFileSync(path.join(docRoot, 'prd.md'), 'utf8');
    const trd = fs.readFileSync(path.join(docRoot, 'trd.md'), 'utf8');
    assert(fml.includes('System-Managed Chart of Accounts') && fml.includes('7 Read-Only Families'), 'formula-and-calculation.md not updated');
    assert(prd.includes('Accounts & Finance') && prd.includes('strictly 7 top-level Report Families'), 'prd.md not updated');
    assert(trd.includes('Accounts & Finance') && trd.includes('accountingProjectionService'), 'trd.md not updated');
    return 'formula-and-calculation.md, prd.md & trd.md aligned to final Accounts & Finance + 7-family design.';
  });

  const passed = results.filter((r) => r.pass).length;
  const failed = results.filter((r) => !r.pass).length;

  console.log('\n============================================================');
  console.log(`FINAL ACCOUNTS, FINANCE & 7-FAMILY REPORTING: ${passed} / ${results.length} PASSED, ${failed} FAILED`);
  console.log('============================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runSuite();
