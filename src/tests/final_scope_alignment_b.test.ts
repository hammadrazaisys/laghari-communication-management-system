/**
 * Final Scope Alignment — Phase B Verification Suite
 * Covers Tests A through AD for the FINAL Easy Load & Money Services business model:
 * - Configurable Easy Load Providers / Networks (Ufone, Jazz, Zong, Telenor + custom) & RBAC
 * - Configurable Telecom Packages / Bundles master & RBAC
 * - Branch-isolated Branch Load Wallet per (providerId, branchId)
 * - Load Purchase / Top-Up (Paid, Credit, Partial) -> +Branch Load Balance, -Payment Account, +Vendor Payable
 * - Branch-isolated Easy Load Vendor Master, Vendor Ledger, Vendor Payments & Vendor Advances
 * - Easy Load Economic Margin Profit (Selling Price - Cost Basis) & NO TAX (Face Value != Revenue)
 * - Walk-In (Full Paid Only) vs Registered Customer Credit -> canonical customerLedgerMockService
 * - Later Customer Receivable Payment creates ZERO duplicate Easy Load / Money Service income
 * - Separated Easy Load Returns: A. Internal Reversal, B. Vendor Return, C. Customer Refund / Credit
 * - Shared Multi-Branch Account Branch Balances for Money Services (Company = Sum(Branch))
 * - Manual Service Charge Override + Fee Rule suggestion
 * - Customer Account-to-Account Transfer (From -> To) vs Internal Company Transfer separation
 * - Dashboard, Reporting Center, Pre-Post Review UI & Cross-Portal RBAC boundaries
 */

import * as fs from 'fs';
import * as path from 'path';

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

import { userMockService } from '../services/user/userMockService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { accountTransferMockService } from '../services/account/accountTransferMockService';
import { shiftMockService } from '../services/shift/shiftMockService';
import { customerMockService } from '../services/customer/customerMockService';
import { customerLedgerMockService } from '../services/customer/customerLedgerMockService';
import { feeRuleMockService } from '../services/fee/feeRuleMockService';
import { loadProviderMockService } from '../services/easyLoad/loadProviderMockService';
import { loadPackageMockService } from '../services/easyLoad/loadPackageMockService';
import { loadAccountMockService } from '../services/easyLoad/loadAccountMockService';
import { loadVendorMockService } from '../services/easyLoad/loadVendorMockService';
import { loadVendorLedgerMockService } from '../services/easyLoad/loadVendorLedgerMockService';
import { easyLoadMockService } from '../services/easyLoad/easyLoadMockService';
import { moneyServiceMockService } from '../services/moneyService/moneyServiceMockService';
import { financialReportService } from '../services/reports/financialReportService';
import { easyLoadReportService } from '../services/reports/easyLoadReportService';
import { moneyServiceReportService } from '../services/reports/moneyServiceReportService';
import { dashboardMockService } from '../services/dashboard/dashboardMockService';
import { reportDateRangeService } from '../services/reports/reportDateRangeService';
import { seedLegacyTestData } from './fixtures/seedLegacyTestData';

seedLegacyTestData();

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function approxEqual(a: number, b: number, eps = 0.05): boolean {
  return Math.abs(a - b) <= eps;
}

function runSuite() {
  const results: Array<{ id: string; name: string; pass: boolean; detail: string }> = [];

  function runCase(id: string, name: string, fn: () => string) {
    try {
      const detail = fn();
      results.push({ id, name, pass: true, detail });
    } catch (err: any) {
      results.push({ id, name, pass: false, detail: err?.message || String(err) });
    }
  }

  const allUsers = userMockService.getUsers('SUPER_ADMIN');
  const superAdmin = allUsers.find((u) => u.role === 'SUPER_ADMIN')!;
  const adminBr1 = allUsers.find((u) => u.role === 'ADMIN' && u.assignedBranchId === 'BR-001')!;
  const adminBr2 = allUsers.find((u) => u.role === 'ADMIN' && u.assignedBranchId === 'BR-002')!;
  const salesBr1 = allUsers.find((u) => u.role === 'SALES' && u.assignedBranchId === 'BR-001')!;

  assert(superAdmin && adminBr1 && adminBr2 && salesBr1, 'Required seed users missing');

  // Ensure active shift in BR-001 and BR-002
  const getOrStartShift = (user: typeof superAdmin, branchId: string, branchName: string) => {
    const active = shiftMockService.getActiveShiftForUser(user.id);
    if (active && active.branchId === branchId) return active;
    const opened = shiftMockService.startShift({
      branchId,
      branchName,
      counterId: `CTR-${branchId}`,
      counterName: `Counter ${branchId}`,
      userId: user.id,
      userName: user.fullName,
      openingCash: 50000,
    });
    assert(opened.success && opened.shift, `Could not open shift for ${user.id}: ${opened.error}`);
    return opened.shift!;
  };

  const shiftBr1 = getOrStartShift(salesBr1, 'BR-001', 'Main Branch');
  const shiftSaBr2 = getOrStartShift(adminBr2, 'BR-002', 'North Plaza Branch');

  // Ensure plenty of operational balance in ACC-001 (BR-001 Cash) & ACC-006 (BR-002 Cash) for test funding
  paymentAccountMockService.updateBalance('ACC-001', 500000);
  paymentAccountMockService.updateBalance('ACC-006', 300000);

  const todayRange = reportDateRangeService.getDateRange('TODAY');
  let seq = 1;

  // Test A: Configurable Providers / Networks CRUD + RBAC
  let customProvId = '';
  runCase('A', 'Configurable Easy Load Provider Master (Create / Edit / Toggle / Duplicate Block / Sales RBAC)', () => {
    const salesBlock = loadProviderMockService.createProvider(
      { name: 'SalesBlockedNet', providerCode: 'SBN' },
      { actorUserId: salesBr1.id, actorRole: salesBr1.role }
    );
    assert(!salesBlock.success, 'Sales user must be blocked from creating Easy Load providers');

    const created = loadProviderMockService.createProvider(
      { name: 'SCOM Telecom', providerCode: 'SCOM', supportsLoad: true, supportsPackages: true },
      { actorUserId: adminBr1.id, actorRole: adminBr1.role }
    );
    assert(created.success && created.provider, `Failed creating provider: ${created.error}`);
    customProvId = created.provider.id;

    const dup = loadProviderMockService.createProvider(
      { name: 'SCOM Copy', providerCode: 'SCOM' },
      { actorUserId: adminBr1.id, actorRole: adminBr1.role }
    );
    assert(!dup.success, 'Duplicate provider code must be blocked');

    const edited = loadProviderMockService.updateProvider(
      customProvId,
      { notes: 'Gilgit Baltistan SCOM network' },
      { actorUserId: superAdmin.id, actorRole: superAdmin.role }
    );
    assert(edited.success && edited.provider?.notes?.includes('Gilgit'), 'Provider edit failed');

    const toggledOff = loadProviderMockService.toggleProviderStatus(customProvId, { actorUserId: adminBr1.id });
    assert(toggledOff.success && toggledOff.provider?.status === 'INACTIVE', 'Toggle inactive failed');
    const toggledOn = loadProviderMockService.toggleProviderStatus(customProvId, { actorUserId: adminBr1.id });
    assert(toggledOn.success && toggledOn.provider?.status === 'ACTIVE', 'Toggle active failed');
    return 'Provider CRUD, duplicate block, status toggle & Sales RBAC verified.';
  });

  // Test B: Configurable Telecom Packages Master + RBAC
  let customPkgId = '';
  runCase('B', 'Configurable Easy Load Package Master CRUD + Sales RBAC block', () => {
    const salesPkgBlock = loadPackageMockService.createPackage(
      {
        providerId: customProvId,
        packageName: 'Unauthorized Bundle',
        packageType: 'DATA',
        faceValue: 200,
        defaultSellingPrice: 210,
      },
      { actorUserId: salesBr1.id, actorRole: salesBr1.role }
    );
    assert(!salesPkgBlock.success, 'Sales user must be blocked from creating Load Packages');

    const created = loadPackageMockService.createPackage(
      {
        providerId: customProvId,
        packageName: 'SCOM Weekly Super 500',
        packageCode: 'SCOM-WK-500',
        packageType: 'HYBRID',
        faceValue: 500,
        defaultSellingPrice: 520,
      },
      { actorUserId: adminBr1.id, actorRole: adminBr1.role }
    );
    assert(created.success && created.loadPackage, `Package creation failed: ${created.error}`);
    customPkgId = created.loadPackage.id;

    const updated = loadPackageMockService.updatePackage(
      customPkgId,
      { defaultSellingPrice: 515 },
      { actorUserId: superAdmin.id }
    );
    assert(updated.success && updated.loadPackage?.defaultSellingPrice === 515, 'Package update failed');
    return 'Package Master CRUD & Sales RBAC verified.';
  });

  // Test C: Branch-isolated Branch Load Wallet per (providerId, branchId)
  let scomBr1WalletId = '';
  let scomBr2WalletId = '';
  runCase('C', 'Branch Load Wallet provisioned per (providerId, branchId) with strict branch isolation', () => {
    const w1 = loadAccountMockService.ensureBranchLoadWallet(customProvId, 'BR-001');
    const w2 = loadAccountMockService.ensureBranchLoadWallet(customProvId, 'BR-002');
    assert(w1.success && w1.loadAccount && w2.success && w2.loadAccount, 'Branch load wallets failed');
    assert(w1.loadAccount.id !== w2.loadAccount.id, 'BR-001 and BR-002 wallets must be distinct records');
    assert(w1.loadAccount.branchId === 'BR-001' && w2.loadAccount.branchId === 'BR-002', 'Branch isolation mismatch');
    scomBr1WalletId = w1.loadAccount.id;
    scomBr2WalletId = w2.loadAccount.id;
    return `Provisioned ${scomBr1WalletId} (BR-001) & ${scomBr2WalletId} (BR-002) separately.`;
  });

  // Test D: Paid Load Purchase (100,000 Face Value @ Cost 98,000 -> cost factor 0.98)
  let phB_VendorId = '';
  runCase('D', 'Cash Load Purchase: +100,000 Branch Load Balance, -98,000 Cash, 0 Operating Expense & 0 Retail Sales', () => {
    const vendorCreate = loadVendorMockService.createVendor(
      { vendorName: 'PhaseB Telecom Dealer', phone: '03009998877', providerId: customProvId, providerName: 'SCOM Telecom' },
      { actorUserId: adminBr1.id, actorRole: adminBr1.role }
    );
    assert(vendorCreate.success && vendorCreate.vendor, 'Failed creating test Easy Load vendor');
    phB_VendorId = vendorCreate.vendor.id;

    const beforeStmt = financialReportService.getIncomeStatement('BR-001', todayRange);
    const cashBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;

    const purRes = loadVendorLedgerMockService.recordLoadPurchase({
      branchId: 'BR-001',
      vendorId: phB_VendorId,
      providerId: customProvId,
      loadAccountId: scomBr1WalletId,
      faceValue: 100000,
      purchaseCost: 98000,
      paidAmount: 98000,
      paymentAccountId: 'ACC-001',
      reference: `ELP-PAID-${++seq}`,
      actorUserId: adminBr1.id,
      shiftId: shiftBr1.id,
    });
    assert(purRes.success && purRes.purchase, `Paid Load Purchase failed: ${purRes.error}`);
    assert(approxEqual(purRes.purchase.unitCostFactor, 0.98, 0.0001), 'Cost factor should be 0.98');

    const walletAfter = loadAccountMockService.getLoadAccountById(scomBr1WalletId)!.currentBalance;
    const cashAfter = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const afterStmt = financialReportService.getIncomeStatement('BR-001', todayRange);

    assert(approxEqual(walletAfter, 100000), `Expected wallet 100000, got ${walletAfter}`);
    assert(approxEqual(cashAfter, cashBefore - 98000), `Expected cash -98000`);
    assert(approxEqual(afterStmt.operatingExpenses, beforeStmt.operatingExpenses), 'Load Purchase leaked into operating expenses!');
    assert(approxEqual(afterStmt.netRetailSales, beforeStmt.netRetailSales), 'Load Purchase leaked into retail sales!');
    return 'Paid Load Purchase added +100,000 wallet @ 0.98 cost basis with 0 expense & 0 revenue.';
  });

  // Test E: Credit Load Purchase & F: Partial-Paid Load Purchase
  runCase('E', 'Credit Load Purchase increases Vendor Payable in BR-001 only (zero operating expense)', () => {
    const cashBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const payableBefore = loadVendorLedgerMockService.getVendorBalance(phB_VendorId, 'BR-001');

    const res = loadVendorLedgerMockService.recordLoadPurchase({
      branchId: 'BR-001',
      vendorId: phB_VendorId,
      providerId: customProvId,
      loadAccountId: scomBr1WalletId,
      faceValue: 50000,
      purchaseCost: 49000,
      paidAmount: 0,
      reference: `ELP-CRED-${++seq}`,
      actorUserId: adminBr1.id,
    });
    assert(res.success && res.purchase, `Credit Load Purchase failed: ${res.error}`);
    assert(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === cashBefore, 'Credit purchase must not touch cash');
    assert(
      approxEqual(loadVendorLedgerMockService.getVendorBalance(phB_VendorId, 'BR-001'), payableBefore + 49000),
      'Vendor payable should increase by 49,000'
    );
    assert(
      loadVendorLedgerMockService.getVendorBalance(phB_VendorId, 'BR-002') === 0,
      'BR-002 vendor balance must remain isolated at 0'
    );
    return 'Credit Load Purchase increased BR-001 Vendor Payable by +49,000 with BR-002 isolation.';
  });

  runCase('F', 'Partial-Paid Load Purchase splits Paid Amount & Vendor Payable cleanly', () => {
    const payableBefore = loadVendorLedgerMockService.getVendorBalance(phB_VendorId, 'BR-001');
    const res = loadVendorLedgerMockService.recordLoadPurchase({
      branchId: 'BR-001',
      vendorId: phB_VendorId,
      providerId: customProvId,
      loadAccountId: scomBr1WalletId,
      faceValue: 20000,
      purchaseCost: 19600,
      paidAmount: 10000,
      paymentAccountId: 'ACC-001',
      reference: `ELP-PART-${++seq}`,
      actorUserId: adminBr1.id,
    });
    assert(res.success && res.purchase, `Partial Load Purchase failed: ${res.error}`);
    assert(res.purchase.creditPayable === 9600, 'Expected remaining payable 9,600');
    assert(
      approxEqual(loadVendorLedgerMockService.getVendorBalance(phB_VendorId, 'BR-001'), payableBefore + 9600),
      'Payable mismatch after partial purchase'
    );
    return 'Partial Load Purchase (19,600 cost -> 10,000 paid + 9,600 payable) verified.';
  });

  // Test G & H: Vendor Payment (partial & overpayment Advance) + zero operating expense
  runCase('G', 'Easy Load Vendor Partial Payment reduces Payable & Cash without creating Operating Expense', () => {
    const beforeStmt = financialReportService.getIncomeStatement('BR-001', todayRange);
    const payBefore = loadVendorLedgerMockService.getVendorBalance(phB_VendorId, 'BR-001'); // 49000 + 9600 = 58600
    const res = loadVendorLedgerMockService.recordVendorPayment({
      branchId: 'BR-001',
      vendorId: phB_VendorId,
      paymentAccountId: 'ACC-001',
      amount: 28600,
      actorUserId: adminBr1.id,
    });
    assert(res.success, `Vendor payment failed: ${res.error}`);
    assert(
      approxEqual(loadVendorLedgerMockService.getVendorBalance(phB_VendorId, 'BR-001'), payBefore - 28600),
      'Payable did not decrease properly'
    );
    assert(
      approxEqual(financialReportService.getIncomeStatement('BR-001', todayRange).operatingExpenses, beforeStmt.operatingExpenses),
      'Vendor payment created phantom expense!'
    );
    return 'Vendor partial payment reduced payable cleanly with 0 operating expense.';
  });

  runCase('H', 'Branch-isolated Vendor Advance created cleanly on overpayment', () => {
    const remaining = loadVendorLedgerMockService.getVendorBalance(phB_VendorId, 'BR-001'); // 30000
    const res = loadVendorLedgerMockService.recordVendorPayment({
      branchId: 'BR-001',
      vendorId: phB_VendorId,
      paymentAccountId: 'ACC-001',
      amount: remaining + 5000,
      allowAdvance: true,
      actorUserId: superAdmin.id,
    });
    assert(res.success, `Vendor overpayment failed: ${res.error}`);
    assert(
      approxEqual(loadVendorLedgerMockService.getVendorBalance(phB_VendorId, 'BR-001'), -5000),
      'Expected negative balance -5,000 (Vendor Advance)'
    );
    assert(
      loadVendorLedgerMockService.getTotalVendorAdvances('BR-001') >= 5000,
      'Total vendor advances should include 5,000'
    );
    return 'Vendor Advance (-5,000) isolated to BR-001 tracked cleanly.';
  });

  // Test I, J, K, L, M, N: Economic Margin Examples, Walk-In vs Registered Credit, Collection, Package Sale
  runCase('I', 'Walk-In Easy Load Sale: Face Value 1,000 @ Cost 980 sold for 1,000 => Margin 20, No Tax, Face != Revenue', () => {
    const beforeStmt = financialReportService.getIncomeStatement('BR-001', todayRange);
    const res = easyLoadMockService.postTransaction({
      providerId: customProvId,
      providerName: 'SCOM Telecom',
      loadAccountId: scomBr1WalletId,
      collectionAccountId: 'ACC-001',
      customerMobile: '03001112233',
      faceValue: 1000,
      customerCharged: 1000,
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: shiftBr1.counterId,
      counterName: shiftBr1.counterName,
      shiftId: shiftBr1.id,
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      userRole: salesBr1.role,
    });
    assert(res.success && res.transaction, `Walk-In Easy Load failed: ${res.error}`);
    assert(approxEqual(res.transaction.costBasisSnapshot, 980), `Expected cost basis 980, got ${res.transaction.costBasisSnapshot}`);
    assert(approxEqual(res.transaction.marginProfit, 20), `Expected margin profit 20, got ${res.transaction.marginProfit}`);
    assert(res.transaction.taxAmount === 0, 'Easy Load taxAmount must be 0');

    const afterStmt = financialReportService.getIncomeStatement('BR-001', todayRange);
    assert(approxEqual(afterStmt.netRetailSales, beforeStmt.netRetailSales), 'Face value must NEVER leak into netRetailSales');
    assert(approxEqual(afterStmt.netSalesTaxLiability, 0), 'Tax liability must be 0');
    assert(
      approxEqual(afterStmt.easyLoadServiceFeeIncome - beforeStmt.easyLoadServiceFeeIncome, 20),
      'Income statement should reflect +20 Easy Load margin'
    );
    return '1,000 Face Value sold at 1,000 (Cost 980) yielded exact +20 Margin Profit & 0 Retail Revenue/Tax.';
  });

  runCase('J', 'Walk-In Easy Load Sale blocked on partial or unpaid credit', () => {
    const res = easyLoadMockService.postTransaction({
      providerId: customProvId,
      providerName: 'SCOM Telecom',
      loadAccountId: scomBr1WalletId,
      collectionAccountId: 'ACC-001',
      customerMobile: '03001112233',
      faceValue: 500,
      customerCharged: 500,
      paidAmount: 200,
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: shiftBr1.counterId,
      counterName: shiftBr1.counterName,
      shiftId: shiftBr1.id,
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      userRole: salesBr1.role,
    });
    assert(!res.success, 'Walk-In partial Easy Load credit must be rejected');
    return 'Walk-In Easy Load partial/unpaid credit rejected cleanly.';
  });

  let regElTxnId = '';
  const custEl = customerMockService.getCustomers()[0];
  runCase('K', 'Registered Customer Credit Easy Load enters ONE canonical Customer Ledger', () => {
    const ledgerBefore = customerLedgerMockService.getCustomerBalance(custEl.id, 'BR-001');
    const res = easyLoadMockService.postTransaction({
      providerId: customProvId,
      providerName: 'SCOM Telecom',
      loadAccountId: scomBr1WalletId,
      collectionAccountId: 'ACC-001',
      customerId: custEl.id,
      customerName: custEl.name,
      customerMobile: custEl.mobile,
      faceValue: 1000,
      customerCharged: 1010,
      paidAmount: 400, // Partial paid -> 610 credit due
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: shiftBr1.counterId,
      counterName: shiftBr1.counterName,
      shiftId: shiftBr1.id,
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      userRole: salesBr1.role,
    });
    assert(res.success && res.transaction, `Credit Easy Load failed: ${res.error}`);
    assert(approxEqual(res.transaction.marginProfit, 30), 'Expected Margin 30 (1010 - 980)');
    assert(approxEqual(res.transaction.outstandingAmount, 610), 'Expected outstanding 610');
    regElTxnId = res.transaction.id;

    const ledgerAfter = customerLedgerMockService.getCustomerBalance(custEl.id, 'BR-001');
    assert(approxEqual(ledgerAfter, ledgerBefore + 610), `Canonical Customer Ledger did not increase by 610 (${ledgerAfter - ledgerBefore})`);
    return 'Registered customer partial credit (610) recorded directly in canonical Customer Ledger.';
  });

  runCase('L', 'Later Easy Load Receivable collection reduces Customer Ledger & increases Cash with ZERO duplicate revenue', () => {
    const stmtBefore = financialReportService.getIncomeStatement('BR-001', todayRange);
    const ledgerBefore = customerLedgerMockService.getCustomerBalance(custEl.id, 'BR-001');
    const cashBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;

    const col = easyLoadMockService.collectReceivable({
      customerId: custEl.id,
      transactionId: regElTxnId,
      branchId: 'BR-001',
      paymentAccountId: 'ACC-001',
      amount: 610,
      actorUserId: salesBr1.id,
      shiftId: shiftBr1.id,
    });
    assert(col.success && col.totalCollected === 610, `Easy Load collection failed: ${col.error}`);
    assert(approxEqual(customerLedgerMockService.getCustomerBalance(custEl.id, 'BR-001'), ledgerBefore - 610), 'Receivable not cleared');
    assert(approxEqual(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance, cashBefore + 610), 'Cash not credited');

    const stmtAfter = financialReportService.getIncomeStatement('BR-001', todayRange);
    assert(
      approxEqual(stmtAfter.totalOperatingIncome, stmtBefore.totalOperatingIncome),
      'Later customer collection must generate ZERO new operating income!'
    );
    return 'Collected 610 from canonical Customer Ledger with +610 cash & ZERO duplicate revenue.';
  });

  runCase('M', 'Package Sale consumes package Face Value from Branch Load Wallet & computes economic Margin Profit', () => {
    const walletBefore = loadAccountMockService.getLoadAccountById(scomBr1WalletId)!.currentBalance;
    const res = easyLoadMockService.postTransaction({
      saleType: 'PACKAGE',
      packageId: customPkgId, // Face 500, defaultSellingPrice 515
      providerId: customProvId,
      providerName: 'SCOM Telecom',
      loadAccountId: scomBr1WalletId,
      collectionAccountId: 'ACC-001',
      customerMobile: '03005554433',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: shiftBr1.counterId,
      counterName: shiftBr1.counterName,
      shiftId: shiftBr1.id,
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      userRole: salesBr1.role,
    });
    assert(res.success && res.transaction, `Package sale failed: ${res.error}`);
    assert(res.transaction.saleType === 'PACKAGE' && res.transaction.packageId === customPkgId, 'Package metadata missing');
    assert(approxEqual(res.transaction.faceValue, 500) && approxEqual(res.transaction.customerCharged, 515), 'Package pricing mismatch');
    // Cost = 500 * 0.98 = 490 -> Margin = 515 - 490 = 25
    assert(approxEqual(res.transaction.costBasisSnapshot, 490), `Expected 490 cost, got ${res.transaction.costBasisSnapshot}`);
    assert(approxEqual(res.transaction.marginProfit, 25), `Expected margin 25, got ${res.transaction.marginProfit}`);
    assert(approxEqual(loadAccountMockService.getLoadAccountById(scomBr1WalletId)!.currentBalance, walletBefore - 500), 'Wallet should drop by 500');
    return 'Package sale consumed -500 Load Float @ 490 cost & earned 25 margin profit.';
  });

  runCase('N', 'Economic Margin Example 2: 1,000 load @ 980 sold for 1,010 => 30 Easy Load Income', () => {
    const res = easyLoadMockService.postTransaction({
      providerId: customProvId,
      providerName: 'SCOM Telecom',
      loadAccountId: scomBr1WalletId,
      collectionAccountId: 'ACC-001',
      customerMobile: '03002223344',
      faceValue: 1000,
      customerCharged: 1010,
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: shiftBr1.counterId,
      counterName: shiftBr1.counterName,
      shiftId: shiftBr1.id,
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      userRole: salesBr1.role,
    });
    assert(res.success && res.transaction, `Example 2 sale failed: ${res.error}`);
    assert(approxEqual(res.transaction.acquisitionMargin, 20), 'Acquisition margin should be 20');
    assert(approxEqual(res.transaction.surchargeAmount, 10), 'Surcharge should be 10');
    assert(approxEqual(res.transaction.marginProfit, 30), 'Total economic income should be 30');
    return 'Economic Margin 20 + Surcharge 10 = exact 30 Easy Load Income verified.';
  });

  // Test O, P, Q: Separated Returns (Internal Reversal, Vendor Return, Customer Refund/Credit)
  runCase('O', 'Category A Easy Load Correction: Internal Reversal restores Load Balance & Cash cleanly', () => {
    const sale = easyLoadMockService.postTransaction({
      providerId: customProvId,
      providerName: 'SCOM Telecom',
      loadAccountId: scomBr1WalletId,
      collectionAccountId: 'ACC-001',
      customerMobile: '03007778899',
      faceValue: 500,
      customerCharged: 505,
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: shiftBr1.counterId,
      counterName: shiftBr1.counterName,
      shiftId: shiftBr1.id,
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      userRole: salesBr1.role,
    });
    assert(sale.success && sale.transaction, 'Sale before reversal failed');
    const walletBeforeRev = loadAccountMockService.getLoadAccountById(scomBr1WalletId)!.currentBalance;
    const cashBeforeRev = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;

    const rev = easyLoadMockService.approveReversal(sale.transaction.id, adminBr1, 'Wrong number internal reversal');
    assert(rev.success, `Internal reversal failed: ${rev.error}`);
    assert(
      approxEqual(loadAccountMockService.getLoadAccountById(scomBr1WalletId)!.currentBalance, walletBeforeRev + 500),
      'Load wallet did not restore +500'
    );
    assert(
      approxEqual(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance, cashBeforeRev - 505),
      'Cash did not reverse -505'
    );
    return 'Internal reversal restored +500 Load Float & refunded -505 Cash cleanly.';
  });

  runCase('P', 'Category B Easy Load Return: Vendor Return reduces Load Wallet & creates Vendor Credit/Refund', () => {
    const walletBefore = loadAccountMockService.getLoadAccountById(scomBr1WalletId)!.currentBalance;
    const cashBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;

    const ret = loadVendorLedgerMockService.recordVendorReturn({
      branchId: 'BR-001',
      vendorId: phB_VendorId,
      providerId: customProvId,
      loadAccountId: scomBr1WalletId,
      returnedFaceValue: 5000,
      returnCreditAmount: 4900,
      cashRefundReceived: 4900,
      refundAccountId: 'ACC-001',
      reason: 'Unused load recall',
      actorUserId: adminBr1.id,
    });
    assert(ret.success && ret.vendorReturn, `Vendor return failed: ${ret.error}`);
    assert(approxEqual(loadAccountMockService.getLoadAccountById(scomBr1WalletId)!.currentBalance, walletBefore - 5000), 'Load wallet not reduced');
    assert(approxEqual(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance, cashBefore + 4900), 'Cash refund not added');
    return 'Vendor Return deducted -5,000 Load Wallet and recovered +4,900 refund cleanly.';
  });

  runCase('Q', 'Category C Easy Load Customer Refund / Ledger Credit reduces receivable & margin cleanly', () => {
    const ledgerBefore = customerLedgerMockService.getCustomerBalance(custEl.id, 'BR-001');
    const sale = easyLoadMockService.postTransaction({
      providerId: customProvId,
      providerName: 'SCOM Telecom',
      loadAccountId: scomBr1WalletId,
      collectionAccountId: 'ACC-001',
      customerId: custEl.id,
      customerName: custEl.name,
      customerMobile: custEl.mobile,
      faceValue: 1000,
      customerCharged: 1010,
      paidAmount: 0, // Full credit 1010
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: shiftBr1.counterId,
      counterName: shiftBr1.counterName,
      shiftId: shiftBr1.id,
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      userRole: salesBr1.role,
    });
    assert(sale.success && sale.transaction, 'Customer credit sale failed');

    const cr = easyLoadMockService.processCustomerRefund({
      transactionId: sale.transaction.id,
      refundMode: 'LEDGER_CREDIT',
      refundAmount: 1010,
      reason: 'Failed carrier delivery — credited customer ledger',
      actorUserId: adminBr1.id,
    });
    assert(cr.success && cr.receivableReduced === 1010, `Customer credit failed: ${cr.error}`);
    assert(approxEqual(customerLedgerMockService.getCustomerBalance(custEl.id, 'BR-001'), ledgerBefore), 'Receivable should return to prior level');
    assert(approxEqual(easyLoadMockService.getTransactionById(sale.transaction.id)!.marginProfit, 0), 'Refunded tx margin should reduce to 0');
    return 'Customer Ledger Credit cleared 1,010 receivable & neutralized margin profit.';
  });

  // Test R & S: RBAC & Cross-Branch Checks
  runCase('R', 'Sales user strictly blocked from Easy Load Vendor purchases, payments, or returns', () => {
    const vCreate = loadVendorMockService.createVendor(
      { vendorName: 'SalesBlockedVendor', phone: '03001119999' },
      { actorUserId: salesBr1.id, actorRole: salesBr1.role }
    );
    assert(!vCreate.success, 'Sales must be blocked from creating vendor');

    const vPur = loadVendorLedgerMockService.recordLoadPurchase({
      branchId: 'BR-001',
      vendorId: phB_VendorId,
      providerId: customProvId,
      faceValue: 1000,
      purchaseCost: 980,
      paidAmount: 980,
      paymentAccountId: 'ACC-001',
      actorUserId: salesBr1.id,
    });
    assert(!vPur.success, 'Sales must be blocked from Load Purchase');

    const vPay = loadVendorLedgerMockService.recordVendorPayment({
      branchId: 'BR-001',
      vendorId: phB_VendorId,
      paymentAccountId: 'ACC-001',
      amount: 500,
      actorUserId: salesBr1.id,
    });
    assert(!vPay.success, 'Sales must be blocked from Vendor Payment');
    return 'Sales blocked from Vendor CRUD, Load Purchase & Vendor Payment.';
  });

  runCase('S', 'Admin cross-branch Easy Load / Vendor actions strictly blocked', () => {
    const crossPur = loadVendorLedgerMockService.recordLoadPurchase({
      branchId: 'BR-002',
      vendorId: phB_VendorId,
      providerId: customProvId,
      loadAccountId: scomBr2WalletId,
      faceValue: 5000,
      purchaseCost: 4900,
      paidAmount: 0,
      actorUserId: adminBr1.id,
    });
    assert(!crossPur.success, 'BR-001 Admin must be blocked from BR-002 Load Purchase');

    const crossSale = easyLoadMockService.postTransaction({
      providerId: customProvId,
      providerName: 'SCOM Telecom',
      loadAccountId: scomBr1WalletId,
      collectionAccountId: 'ACC-001',
      customerMobile: '03001234567',
      faceValue: 100,
      customerCharged: 100,
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: shiftSaBr2.counterId,
      counterName: shiftSaBr2.counterName,
      shiftId: shiftSaBr2.id,
      userId: adminBr2.id,
      userName: adminBr2.fullName,
      userRole: adminBr2.role,
    });
    assert(!crossSale.success, 'BR-002 Admin must be blocked from BR-001 Easy Load sale');
    return 'Cross-branch Admin actions on Load Purchase & Easy Load sale rejected cleanly.';
  });

  // Test T, U, V, W, X, Y, Z: Money Services Shared Accounts, Sufficiency, Manual Charge, From->To, Internal Transfer, Credit
  let sharedJcBr1Id = '';
  let sharedJcBr2Id = '';
  let sharedMasterId = '';
  runCase('T', 'Shared Multi-Branch Account branch operational balances used accurately in Money Services (No double count)', () => {
    const sharedRes = paymentAccountMockService.createSharedAccount(
      {
        name: 'Shared JazzCash Treasury',
        type: 'JAZZCASH',
        provider: 'JazzCash',
        accountNumber: '03008889900',
        branchAllocations: [
          { branchId: 'BR-001', branchName: 'Main Branch', openingBalance: 25000, assignedUserIds: [salesBr1.id, adminBr1.id] },
          { branchId: 'BR-002', branchName: 'North Plaza', openingBalance: 15000, assignedUserIds: [adminBr2.id] },
        ],
      },
      { id: superAdmin.id, fullName: superAdmin.fullName }
    );
    assert(sharedRes.success && sharedRes.master && sharedRes.allocations && sharedRes.allocations.length === 2, 'Shared account failed');
    sharedMasterId = sharedRes.master.accountId;
    sharedJcBr1Id = sharedRes.allocations.find((a) => a.branchId === 'BR-001')!.accountId;
    sharedJcBr2Id = sharedRes.allocations.find((a) => a.branchId === 'BR-002')!.accountId;

    const ms = moneyServiceMockService.postTransaction({
      transactionType: 'SEND_MONEY',
      providerId: 'PROV-JC',
      providerName: 'JazzCash',
      sourceAccountId: sharedJcBr1Id,
      cashAccountId: 'ACC-001',
      serviceAmount: 5000,
      manualFeeOverride: 80,
      customerMobile: '03004445566',
      officialReference: `MS-SHR-${++seq}`,
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: shiftBr1.counterId,
      counterName: shiftBr1.counterName,
      shiftId: shiftBr1.id,
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      userRole: salesBr1.role,
    });
    assert(ms.success, `Shared account MS failed: ${ms.error}`);
    assert(
      approxEqual(paymentAccountMockService.getAccountById(sharedJcBr1Id)!.currentBalance, 20000),
      'BR-001 shared allocation should drop from 25k to 20k'
    );
    assert(
      approxEqual(paymentAccountMockService.getAccountById(sharedJcBr2Id)!.currentBalance, 15000),
      'BR-002 shared allocation must remain 15k'
    );
    assert(
      approxEqual(paymentAccountMockService.getCompanyOperationalBalanceForMaster(sharedMasterId), 35000),
      'Company master balance must equal exact Sum(20k + 15k) = 35k'
    );
    return 'Shared Account BR-001 allocation (20k) + BR-002 (15k) = 35k Company sum verified.';
  });

  runCase('U', 'Money Services blocks insufficient branch allocation (no silent negative clamping)', () => {
    const blocked = moneyServiceMockService.postTransaction({
      transactionType: 'SEND_MONEY',
      providerId: 'PROV-JC',
      providerName: 'JazzCash',
      sourceAccountId: sharedJcBr2Id, // 15,000 available in BR-002
      cashAccountId: 'ACC-006',
      serviceAmount: 25000, // exceeds 15,000 even though company total is 35,000!
      manualFeeOverride: 100,
      customerMobile: '03004445566',
      officialReference: `MS-INSUFF-${++seq}`,
      branchId: 'BR-002',
      branchName: 'North Plaza Branch',
      counterId: shiftSaBr2.counterId,
      counterName: shiftSaBr2.counterName,
      shiftId: shiftSaBr2.id,
      userId: adminBr2.id,
      userName: adminBr2.fullName,
      userRole: adminBr2.role,
    });
    assert(!blocked.success, 'Must block sending 25k when BR-002 allocation only has 15k');
    assert(
      approxEqual(paymentAccountMockService.getAccountById(sharedJcBr2Id)!.currentBalance, 15000),
      'BR-002 balance must remain untouched at 15,000'
    );
    return 'Insufficient branch allocation (25k requested vs 15k in BR-002) rejected cleanly.';
  });

  runCase('V', 'Money Services Manual Service Charge overrides suggested Fee Rule and persists in feeSnapshot', () => {
    const jcRules = feeRuleMockService.getRulesForTransaction('JazzCash', 'SEND_MONEY', 'BR-001');
    const ruleId = jcRules[0]?.id;
    const ms = moneyServiceMockService.postTransaction({
      transactionType: 'SEND_MONEY',
      providerId: 'PROV-JC',
      providerName: 'JazzCash',
      sourceAccountId: 'ACC-002',
      cashAccountId: 'ACC-001',
      serviceAmount: 10000,
      feeRuleId: ruleId,
      manualFeeOverride: 150, // Manual operator override instead of suggested rule fee
      customerMobile: '03009991122',
      officialReference: `MS-MAN-${++seq}`,
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: shiftBr1.counterId,
      counterName: shiftBr1.counterName,
      shiftId: shiftBr1.id,
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      userRole: salesBr1.role,
    });
    assert(ms.success && ms.transaction, `Manual fee MS failed: ${ms.error}`);
    assert(ms.transaction.feeAmount === 150 && ms.transaction.feeIncome === 150, 'Manual fee override not applied');
    assert(ms.transaction.feeSnapshot.chargeMethod === 'MANUAL' && ms.transaction.feeSnapshot.isManualOverride, 'Snapshot should mark MANUAL override');
    return 'Manual Service Charge Rs 150 overrode fee rule cleanly & persisted snapshot.';
  });

  runCase('W', 'Customer From->To Transfer (Easypaisa -> JazzCash): From -P, To +P, Cash +ServiceCharge, Principal != Revenue', () => {
    const stmtBefore = financialReportService.getIncomeStatement('BR-001', todayRange);
    const epBefore = paymentAccountMockService.getAccountById('ACC-003')!.currentBalance; // Easypaisa
    const jcBefore = paymentAccountMockService.getAccountById('ACC-002')!.currentBalance; // JazzCash
    const cashBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;

    const tx = moneyServiceMockService.postTransaction({
      transactionType: 'OTHER_SERVICE',
      direction: 'ACCOUNT_TO_ACCOUNT',
      providerId: 'PROV-EP',
      providerName: 'Easypaisa',
      sourceAccountId: 'ACC-003', // From Easypaisa
      destinationAccountId: 'ACC-002', // To JazzCash
      cashAccountId: 'ACC-001',
      serviceAmount: 8000,
      manualFeeOverride: 120,
      customerMobile: '03451234567',
      officialReference: `MS-A2A-${++seq}`,
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: shiftBr1.counterId,
      counterName: shiftBr1.counterName,
      shiftId: shiftBr1.id,
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      userRole: salesBr1.role,
    });
    assert(tx.success && tx.transaction, `From->To Customer transfer failed: ${tx.error}`);
    assert(approxEqual(paymentAccountMockService.getAccountById('ACC-003')!.currentBalance, epBefore - 8000), 'From Account (Easypaisa) did not drop by 8,000');
    assert(approxEqual(paymentAccountMockService.getAccountById('ACC-002')!.currentBalance, jcBefore + 8000), 'To Account (JazzCash) did not rise by 8,000');
    assert(approxEqual(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance, cashBefore + 120), 'Cash Drawer did not receive 120 service charge');

    const stmtAfter = financialReportService.getIncomeStatement('BR-001', todayRange);
    assert(
      approxEqual(stmtAfter.moneyServiceFeeIncome - stmtBefore.moneyServiceFeeIncome, 120),
      'Only 120 service charge (never 8,000 principal) enters Income Statement'
    );
    return 'From Easypaisa (-8k) -> To JazzCash (+8k) + Cash Charge (+120); Income += exact 120.';
  });

  runCase('X', 'Internal Company Account Transfer produces ZERO Money Service Charge Income or Expense', () => {
    const stmtBefore = financialReportService.getIncomeStatement('BR-001', todayRange);
    const xfer = accountTransferMockService.executeTransfer({
      fromAccountId: 'ACC-001',
      toAccountId: 'ACC-005',
      amount: 10000,
      userId: adminBr1.id,
      userName: adminBr1.fullName,
      branchId: 'BR-001',
      branchName: 'Main Branch',
      notes: 'Bank cash deposit',
    });
    assert(xfer.success, `Internal transfer failed: ${xfer.error}`);
    const stmtAfter = financialReportService.getIncomeStatement('BR-001', todayRange);
    assert(approxEqual(stmtAfter.moneyServiceFeeIncome, stmtBefore.moneyServiceFeeIncome), 'Internal transfer leaked into MS income!');
    assert(approxEqual(stmtAfter.operatingExpenses, stmtBefore.operatingExpenses), 'Internal transfer leaked into expenses!');
    return 'Internal Company Transfer changed balances cleanly with 0 income & 0 expense.';
  });

  runCase('Y', 'Walk-In Customer blocked on Money Services unpaid/partial credit', () => {
    const res = moneyServiceMockService.postTransaction({
      transactionType: 'SEND_MONEY',
      providerId: 'PROV-JC',
      providerName: 'JazzCash',
      sourceAccountId: 'ACC-002',
      cashAccountId: 'ACC-001',
      serviceAmount: 3000,
      manualFeeOverride: 60,
      paidAmount: 0,
      customerMobile: '03001110000',
      officialReference: `MS-WLK-${++seq}`,
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: shiftBr1.counterId,
      counterName: shiftBr1.counterName,
      shiftId: shiftBr1.id,
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      userRole: salesBr1.role,
    });
    assert(!res.success, 'Walk-In Money Service credit must be blocked');
    return 'Walk-In Money Service partial/unpaid credit rejected cleanly.';
  });

  runCase('Z', 'Registered Customer Credit Money Service enters canonical Customer Ledger & later collection creates ZERO duplicate income', () => {
    const cust = customerMockService.getCustomers()[1];
    const ledgerBefore = customerLedgerMockService.getCustomerBalance(cust.id, 'BR-001');
    const cashBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;

    const ms = moneyServiceMockService.postTransaction({
      transactionType: 'SEND_MONEY',
      providerId: 'PROV-JC',
      providerName: 'JazzCash',
      sourceAccountId: 'ACC-002',
      cashAccountId: 'ACC-001',
      customerId: cust.id,
      customerName: cust.name,
      serviceAmount: 4000,
      manualFeeOverride: 90,
      paidAmount: 1090, // 4,090 expected -> 3,000 credit receivable
      customerMobile: cust.mobile,
      officialReference: `MS-CRD-${++seq}`,
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: shiftBr1.counterId,
      counterName: shiftBr1.counterName,
      shiftId: shiftBr1.id,
      userId: salesBr1.id,
      userName: salesBr1.fullName,
      userRole: salesBr1.role,
    });
    assert(ms.success && ms.transaction, `Registered MS credit failed: ${ms.error}`);
    assert(approxEqual(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance, cashBefore + 1090), 'Cash should only receive paidAmount 1,090');
    assert(approxEqual(customerLedgerMockService.getCustomerBalance(cust.id, 'BR-001'), ledgerBefore + 3000), 'Customer Ledger should rise by 3,000');

    const stmtBeforeCol = financialReportService.getIncomeStatement('BR-001', todayRange);
    const col = moneyServiceMockService.collectReceivable({
      customerId: cust.id,
      transactionId: ms.transaction.id,
      branchId: 'BR-001',
      paymentAccountId: 'ACC-001',
      amount: 3000,
      actorUserId: salesBr1.id,
      shiftId: shiftBr1.id,
    });
    assert(col.success && col.totalCollected === 3000, `MS receivable collection failed: ${col.error}`);
    assert(approxEqual(customerLedgerMockService.getCustomerBalance(cust.id, 'BR-001'), ledgerBefore), 'Receivable should be cleared back to baseline');

    const stmtAfterCol = financialReportService.getIncomeStatement('BR-001', todayRange);
    assert(
      approxEqual(stmtAfterCol.totalOperatingIncome, stmtBeforeCol.totalOperatingIncome),
      'Later MS receivable collection must create ZERO duplicate service income!'
    );
    return 'Money Service 3,000 credit cleared via canonical Customer Ledger with ZERO duplicate income.';
  });

  // Test AA: Dashboard & Reporting Reconciliation
  runCase('AA', 'Dashboard & Reporting reconcile Easy Load Margin, MS Fee, Vendor Payable, Operating Profit & NO TAX = 0', () => {
    const dash = dashboardMockService.getDashboardData('ALL');
    const stmtAll = financialReportService.getIncomeStatement('ALL', todayRange);
    const elSummary = easyLoadReportService.getSummary('ALL', todayRange);
    const msSummary = moneyServiceReportService.getSummary('ALL', todayRange);

    assert(approxEqual(dash.kpis.moneyServiceFeeIncome, stmtAll.moneyServiceFeeIncome), 'Dashboard vs Statement MS fee mismatch');
    assert(
      approxEqual(dash.kpis.easyLoadIncome, stmtAll.easyLoadServiceFeeIncome + stmtAll.providerCommissionIncome),
      'Dashboard vs Statement Easy Load income mismatch'
    );
    assert(approxEqual(elSummary.totalIncome, dash.kpis.easyLoadIncome), 'Easy Load report vs Dashboard mismatch');
    assert(approxEqual(msSummary.feeIncome, dash.kpis.moneyServiceFeeIncome), 'MS report vs Dashboard mismatch');
    assert(
      approxEqual(
        stmtAll.operatingProfit,
        stmtAll.retailGrossProfit + stmtAll.totalServiceIncome - stmtAll.operatingExpenses
      ),
      'Operating Profit identity mismatch'
    );
    assert(stmtAll.netSalesTaxLiability === 0 && stmtAll.salesTaxCharged === 0, 'Tax must strictly be 0');
    return 'Dashboard, Income Statement, Easy Load & Money Service Reports reconcile 100% with Tax=0.';
  });

  // Test AB: UI Pre-Post Review Screens & Zero Tax in Updated Screens
  runCase('AB', 'SalesEasyLoadScreen & MoneyServiceWorkflowModal provide explicit Pre-Post Review Screens & No Tax', () => {
    const salesElSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/sales/sales-easy-load-screen.tsx'), 'utf-8');
    const msModalSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/moneyService/money-service-workflow-modal.tsx'), 'utf-8');
    const mgmtElSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/management/easy-load-screen.tsx'), 'utf-8');

    assert(salesElSrc.includes('Easy Load Pre-Post Review') && salesElSrc.includes('Confirm & Post'), 'Sales Easy Load Pre-Post Review modal missing');
    assert(msModalSrc.includes('PRE-POST REVIEW SCREEN') && msModalSrc.includes('To Account') && msModalSrc.includes('Manual override active'), 'Money Service Review/From-To/Manual Charge UI missing');
    assert(mgmtElSrc.includes('Record Load Purchase') && mgmtElSrc.includes('Pay Easy Load Vendor') && mgmtElSrc.includes('No Tax'), 'Management Easy Load Vendor/Purchase UI missing');
    return 'Pre-Post Review workflows, Package selection, From->To transfer & No Tax badges verified in UI.';
  });

  // Test AC: Super Admin Concrete Branch Enforcement
  runCase('AC', 'Super Admin cannot post Easy Load, Load Purchase, Vendor Payment or Money Service with branchId = ALL', () => {
    const badEl = easyLoadMockService.postTransaction({
      providerId: customProvId,
      providerName: 'SCOM Telecom',
      loadAccountId: scomBr1WalletId,
      collectionAccountId: 'ACC-001',
      customerMobile: '03001234567',
      faceValue: 100,
      customerCharged: 100,
      branchId: 'ALL',
      branchName: 'All Branches',
      counterId: shiftBr1.counterId,
      counterName: shiftBr1.counterName,
      shiftId: shiftBr1.id,
      userId: superAdmin.id,
      userName: superAdmin.fullName,
      userRole: superAdmin.role,
    });
    assert(!badEl.success, 'Easy Load must block branchId = ALL');

    const badPur = loadVendorLedgerMockService.recordLoadPurchase({
      branchId: 'ALL',
      vendorId: phB_VendorId,
      providerId: customProvId,
      faceValue: 1000,
      purchaseCost: 980,
      paidAmount: 980,
      paymentAccountId: 'ACC-001',
      actorUserId: superAdmin.id,
    });
    assert(!badPur.success, 'Load Purchase must block branchId = ALL');

    const badMs = moneyServiceMockService.postTransaction({
      transactionType: 'SEND_MONEY',
      providerId: 'PROV-JC',
      providerName: 'JazzCash',
      sourceAccountId: 'ACC-002',
      cashAccountId: 'ACC-001',
      serviceAmount: 1000,
      manualFeeOverride: 20,
      customerMobile: '03001234567',
      officialReference: `MS-ALL-${++seq}`,
      branchId: 'ALL',
      branchName: 'All Branches',
      counterId: shiftBr1.counterId,
      counterName: shiftBr1.counterName,
      shiftId: shiftBr1.id,
      userId: superAdmin.id,
      userName: superAdmin.fullName,
      userRole: superAdmin.role,
    });
    assert(!badMs.success, 'Money Service must block branchId = ALL');
    return 'Super Admin concrete-branch guard rejected ALL across all Phase B financial postings.';
  });

  // Test AD: Cross-Portal Boundary Verification
  runCase('AD', 'Sales Easy Load has zero Vendor Payable admin controls while Management has full controls', () => {
    const salesElSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/sales/sales-easy-load-screen.tsx'), 'utf-8');
    assert(!salesElSrc.includes('loadVendorLedgerMockService') && !salesElSrc.includes('loadVendorMockService'), 'Sales Easy Load must NOT expose Vendor Payable admin');
    assert(salesElSrc.includes('loadPackageMockService') && salesElSrc.includes('customerMockService'), 'Sales Easy Load should allow active package selection & customer lookup');
    return 'Cross-portal Sales vs Management Easy Load & Vendor boundaries verified.';
  });

  // Output summary
  console.log('\n=== FINAL SCOPE ALIGNMENT PHASE B TEST SUITE (TESTS A–AD) ===\n');
  let passedCount = 0;
  for (const r of results) {
    if (r.pass) passedCount++;
    console.log(`[${r.pass ? 'PASS' : 'FAIL'}] Test ${r.id}: ${r.name}`);
    console.log(`       -> ${r.detail}`);
  }
  console.log(`\nSUMMARY: ${passedCount} / ${results.length} PASSED\n`);
  if (passedCount !== results.length) {
    process.exit(1);
  }
}

runSuite();
