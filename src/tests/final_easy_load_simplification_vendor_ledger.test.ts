/**
 * FOCUSED EASY LOAD SIMPLIFICATION, PACKAGES & VENDOR LEDGER SUITE
 * Tests A through T (20 deterministic verification checks)
 */

import fs from 'node:fs';
import path from 'node:path';
import { branchMockService } from '../services/branch/branchMockService';
import { userMockService } from '../services/user/userMockService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { accountLedgerMockService } from '../services/account/accountLedgerMockService';
import { shiftMockService } from '../services/shift/shiftMockService';
import { customerMockService } from '../services/customer/customerMockService';
import { customerLedgerMockService } from '../services/customer/customerLedgerMockService';
import { expenseMockService } from '../services/expense/expenseMockService';
import { salesMockService } from '../services/sales/salesMockService';
import { purchaseMockService } from '../services/purchases/purchaseMockService';
import { supplierPaymentMockService } from '../services/purchases/supplierPaymentMockService';
import { purchaseReturnMockService } from '../services/purchases/purchaseReturnMockService';
import { supplierLedgerMockService } from '../services/purchases/supplierLedgerMockService';
import { salesReturnMockService } from '../services/sales/salesReturnMockService';
import { salesReversalMockService } from '../services/sales/salesReversalMockService';
import { moneyServiceMockService } from '../services/moneyService/moneyServiceMockService';
import { serviceFeeIncomeMockService } from '../services/moneyService/serviceFeeIncomeMockService';
import { loadProviderMockService } from '../services/easyLoad/loadProviderMockService';
import { loadAccountMockService } from '../services/easyLoad/loadAccountMockService';
import { loadPackageMockService } from '../services/easyLoad/loadPackageMockService';
import { loadVendorMockService } from '../services/easyLoad/loadVendorMockService';
import { loadVendorLedgerMockService } from '../services/easyLoad/loadVendorLedgerMockService';
import { easyLoadMockService } from '../services/easyLoad/easyLoadMockService';
import { scannerDraftService } from '../services/scanner/scannerDraftService';
import { easyLoadReportService } from '../services/reports/easyLoadReportService';
import { financialReportService } from '../services/reports/financialReportService';
import { expenseReportService } from '../services/reports/expenseReportService';
import { accountingProjectionService } from '../services/accounting/accountingProjectionService';
import { generalLedgerReportService } from '../services/reports/generalLedgerReportService';
import { reportDateRangeService } from '../services/reports/reportDateRangeService';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    throw new Error(`Assertion failed: ${msg}`);
  }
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

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf-8');
}

const memStorage: Record<string, string> = {};
(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => (k in memStorage ? memStorage[k] : null),
  setItem: (k: string, v: string) => {
    memStorage[k] = String(v);
  },
  removeItem: (k: string) => {
    delete memStorage[k];
  },
  clear: () => {
    for (const k of Object.keys(memStorage)) delete memStorage[k];
  },
};

// Isolated empty state initialization (no startup runtime seeding)
accountLedgerMockService._hydrateForTests([]);
paymentAccountMockService._hydrateForTests([]);
customerMockService._hydrateForTests([]);
customerLedgerMockService._hydrateForTests([]);
expenseMockService._hydrateForTests([]);
salesMockService._hydrateForTests([]);
salesReturnMockService._hydrateForTests([]);
salesReversalMockService._hydrateForTests([]);
purchaseMockService._hydrateForTests([]);
supplierPaymentMockService._hydrateForTests([]);
purchaseReturnMockService._hydrateForTests([]);
supplierLedgerMockService._hydrateForTests([]);
moneyServiceMockService._hydrateForTests([]);
serviceFeeIncomeMockService._hydrateForTests([]);
loadProviderMockService._hydrateForTests([]);
loadAccountMockService._hydrateForTests([], []);
loadPackageMockService._hydrateForTests([], []);
loadVendorMockService._hydrateForTests([]);
loadVendorLedgerMockService._hydrateForTests();
easyLoadMockService._hydrateForTests([]);
scannerDraftService._hydrateForTests([]);
shiftMockService._hydrateForTests([]);

branchMockService._hydrateForTests([
  {
    id: 'BR-001',
    name: 'Main Branch',
    code: 'MAIN',
    city: 'Lahore',
    address: 'Main Bazaar',
    phone: '0300-1111111',
    openingDate: '2026-01-01',
    status: 'ACTIVE',
    isMain: true,
    defaultCounterName: 'Counter 1',
    usersCount: 2,
  },
  {
    id: 'BR-002',
    name: 'North Branch',
    code: 'NORTH',
    city: 'Lahore',
    address: 'North Market',
    phone: '0300-2222222',
    openingDate: '2026-01-01',
    status: 'ACTIVE',
    isMain: false,
    defaultCounterName: 'Counter 2',
    usersCount: 1,
  },
]);

userMockService._hydrateForTests([
  {
    id: 'USR-SA-001',
    fullName: 'Super Admin',
    username: 'superadmin',
    phone: '0300-1111111',
    email: 'admin@gmail.com',
    role: 'SUPER_ADMIN',
    status: 'ACTIVE',
    assignedBranchId: null,
    assignedBranchName: 'All Branches',
    permissions: [],
    isProtected: true,
    createdAt: '2026-01-01',
    lastLoginAt: 'Today',
  },
  {
    id: 'USR-AD-001',
    fullName: 'Main Admin',
    username: 'admin.main',
    phone: '0300-2222222',
    email: 'mainadmin@laghari.test',
    role: 'ADMIN',
    status: 'ACTIVE',
    assignedBranchId: 'BR-001',
    assignedBranchName: 'Main Branch',
    permissions: [],
    isProtected: false,
    createdAt: '2026-01-01',
    lastLoginAt: 'Today',
  },
  {
    id: 'USR-SL-001',
    fullName: 'Main Cashier',
    username: 'main.morning',
    phone: '0300-3333333',
    email: 'main.morning@laghari.test',
    role: 'SALES',
    status: 'ACTIVE',
    assignedBranchId: 'BR-001',
    assignedBranchName: 'Main Branch',
    permissions: [],
    isProtected: false,
    createdAt: '2026-01-01',
    lastLoginAt: 'Today',
  },
  {
    id: 'USR-SL-002',
    fullName: 'North Cashier',
    username: 'north.morning',
    phone: '0300-4444444',
    email: 'north.morning@laghari.test',
    role: 'SALES',
    status: 'ACTIVE',
    assignedBranchId: 'BR-002',
    assignedBranchName: 'North Branch',
    permissions: [],
    isProtected: false,
    createdAt: '2026-01-01',
    lastLoginAt: 'Today',
  },
]);

const branchNames = { 'BR-001': 'Main Branch', 'BR-002': 'North Branch' };

// Create Cash Drawer & Bank Account for BR-001, plus Bank for BR-002
const tillBr1 = paymentAccountMockService.addAccount(
  {
    name: 'Main Cash Till',
    type: 'PHYSICAL_CASH',
    custodyTier: 'SALES_CUSTODY',
    custodianUserId: 'USR-SL-001',
    provider: 'Cash Drawer',
    accountNumber: 'CASH-BR1',
    branchId: 'BR-001',
    openingBalance: 100000,
    status: 'ACTIVE',
    assignedUserIds: ['USR-SL-001', 'USR-AD-001', 'USR-SA-001'],
  },
  branchNames,
  { id: 'USR-SA-001', fullName: 'Super Admin', role: 'SUPER_ADMIN' }
).account!;

const bankBr1 = paymentAccountMockService.addAccount(
  {
    name: 'Meezan Bank - Main',
    type: 'BANK',
    provider: 'Meezan Bank',
    accountNumber: 'PK00MEZN0001',
    branchId: 'BR-001',
    openingBalance: 200000,
    status: 'ACTIVE',
    assignedUserIds: ['USR-AD-001', 'USR-SA-001'],
  },
  branchNames,
  { id: 'USR-SA-001', fullName: 'Super Admin', role: 'SUPER_ADMIN' }
).account!;

const tillBr2 = paymentAccountMockService.addAccount(
  {
    name: 'North Cash Till',
    type: 'PHYSICAL_CASH',
    custodyTier: 'SALES_CUSTODY',
    custodianUserId: 'USR-SL-002',
    provider: 'Cash Drawer',
    accountNumber: 'CASH-BR2',
    branchId: 'BR-002',
    openingBalance: 50000,
    status: 'ACTIVE',
    assignedUserIds: ['USR-SL-002', 'USR-SA-001'],
  },
  branchNames,
  { id: 'USR-SA-001', fullName: 'Super Admin', role: 'SUPER_ADMIN' }
).account!;

const shiftBr1 = shiftMockService.startShift({
  branchId: 'BR-001',
  branchName: 'Main Branch',
  counterId: 'CTR-01',
  counterName: 'Counter 1',
  userId: 'USR-SL-001',
  userName: 'Main Cashier',
  openingCash: 100000,
}).shift!;

console.log('\n=====================================================================');
console.log('   FINAL EASY LOAD SIMPLIFICATION & VENDOR LEDGER SUITE (TESTS A-T)');
console.log('=====================================================================\n');

let ufoneProvId = '';
let scomProvId = '';
let ufoneWalletBr1Id = '';
let abcVendorId = '';
let pkgLoadBackedId = '';
let pkgDiscreteId = '';
const range = reportDateRangeService.getDateRange('CUSTOM', '2026-01-01', '2026-12-31');

runCase('A', 'Provider creation supports configurable non-hardcoded networks', () => {
  const r1 = loadProviderMockService.createProvider(
    { name: 'Ufone', providerCode: 'UFONE', prefixRegex: '^033[0-7]' },
    { actorUserId: 'USR-AD-001', actorRole: 'ADMIN' }
  );
  assert(r1.success && r1.provider, 'Ufone creation failed');
  ufoneProvId = r1.provider.id;

  const r2 = loadProviderMockService.createProvider(
    { name: 'SCOM Special', providerCode: 'SCOM', notes: 'Regional carrier' },
    { actorUserId: 'USR-SA-001', actorRole: 'SUPER_ADMIN' }
  );
  assert(r2.success && r2.provider, 'Dynamic non-4 network creation failed');
  scomProvId = r2.provider.id;

  // Verify UI has simplified 5 tabs cleanly
  const mgmtSrc = readSrc('src/app/management/easy-load-screen.tsx');
  assert(
    mgmtSrc.includes("id: 'PROVIDERS'") &&
      mgmtSrc.includes("id: 'PURCHASE'") &&
      mgmtSrc.includes("id: 'PACKAGES'") &&
      mgmtSrc.includes("id: 'TRANSACTIONS'") &&
      mgmtSrc.includes("id: 'VENDORS'") &&
      !mgmtSrc.includes("id: 'WALLETS'") &&
      !mgmtSrc.includes("id: 'REVERSALS'"),
    'Management Easy Load must use strictly 5 simplified tabs'
  );
  return `Created Ufone (${ufoneProvId}) and dynamic SCOM (${scomProvId}) + verified 5-tab UI.`;
});

runCase('B', 'Branch Load Account opening balance initialization', () => {
  const scomInit = loadAccountMockService.ensureBranchLoadWallet(scomProvId, 'BR-001', [], {
    openingLoadBalance: 50000,
    openingCostValue: 50000,
    openingDate: '2026-12-01',
    actorUserId: 'USR-AD-001',
    actorUserName: 'Main Admin',
    actorRole: 'ADMIN',
  });
  assert(scomInit.success && scomInit.loadAccount, scomInit.error || 'SCOM wallet setup failed');
  assert(scomInit.loadAccount.currentBalance === 50000, 'Expected opening balance 50,000');

  const ufoneInit = loadAccountMockService.ensureBranchLoadWallet(ufoneProvId, 'BR-001', [], {
    openingLoadBalance: 0,
    openingCostValue: 0,
    openingDate: '2026-12-01',
    actorUserId: 'USR-AD-001',
    actorUserName: 'Main Admin',
    actorRole: 'ADMIN',
  });
  assert(ufoneInit.success && ufoneInit.loadAccount, 'Ufone wallet setup failed');
  ufoneWalletBr1Id = ufoneInit.loadAccount.id;

  return `Branch Load Wallets initialized cleanly (SCOM Rs 50,000 opening; Ufone Rs 0).`;
});

runCase('C', 'Opening balance is immutable after setup (cannot be freely edited)', () => {
  const reInit = loadAccountMockService.ensureBranchLoadWallet(scomProvId, 'BR-001', [], {
    openingLoadBalance: 999999,
    actorUserId: 'USR-AD-001',
    actorRole: 'ADMIN',
  });
  assert(!reInit.success, 'Re-setting opening balance on existing load wallet must fail');

  const scomAcc = loadAccountMockService.findLoadAccountForProviderAndBranch(scomProvId, 'BR-001')!;
  const patchTry = paymentAccountMockService.updateAccount(
    scomAcc.id,
    { openingBalance: 88888, currentBalance: 77777 } as any,
    branchNames,
    { id: 'USR-AD-001', role: 'ADMIN' }
  );
  assert(!patchTry.success, 'Direct openingBalance edit must be rejected');
  assert(
    loadAccountMockService.getLoadAccountById(scomAcc.id)!.currentBalance === 50000,
    'Balance remained untouched at 50,000'
  );
  return `Opening balance immutability and direct currentBalance edit protection verified.`;
});

runCase('D', 'Load Purchase increases Provider Face Balance by full Face Value Added', () => {
  const vRes = loadVendorMockService.createVendor(
    { vendorName: 'ABC Telecom Distributor', phone: '03331112233', branchId: 'BR-001' },
    { actorUserId: 'USR-AD-001', actorRole: 'ADMIN' }
  );
  assert(vRes.success && vRes.vendor, 'Vendor creation failed');
  abcVendorId = vRes.vendor.id;

  // Example from requirements: Face Value = 100,000 | Cost = 98,000 | Paid = 50,000 -> Payable = 48,000
  const pur = loadVendorLedgerMockService.recordLoadPurchase({
    branchId: 'BR-001',
    vendorId: abcVendorId,
    providerId: ufoneProvId,
    faceValue: 100000,
    purchaseCost: 98000,
    paidAmount: 50000,
    paymentAccountId: bankBr1.id,
    reference: 'EL-INV-9001',
    actorUserId: 'USR-AD-001',
  });
  assert(pur.success && pur.purchase, pur.error || 'Load purchase failed');
  const ufoneBal = loadAccountMockService.getLoadAccountById(ufoneWalletBr1Id)!.currentBalance;
  assert(ufoneBal === 100000, `Expected Ufone face balance 100,000, got ${ufoneBal}`);
  return `Ufone face wallet increased by +100,000 to Rs ${ufoneBal.toLocaleString()}.`;
});

runCase('E', 'Actual Purchase Cost (98,000) preserved separately from Face Value (100,000)', () => {
  const val = loadAccountMockService.getAccountCostValue(ufoneWalletBr1Id);
  assert(val.faceValue === 100000, `Expected faceValue 100,000, got ${val.faceValue}`);
  assert(val.costValue === 98000, `Expected costValue 98,000, got ${val.costValue}`);
  assert(Math.abs(val.unitCostFactor - 0.98) < 0.0001, `Expected costFactor 0.98, got ${val.unitCostFactor}`);
  return `Face Value Rs 100,000 and Load Cost Asset Rs 98,000 (0.98 factor) tracked cleanly.`;
});

runCase('F', 'Vendor Payable uses Actual Purchase Cost minus Paid (48,000), NOT Face Value (50,000)', () => {
  const vendorBal = loadVendorLedgerMockService.getVendorBalance(abcVendorId, 'BR-001');
  assert(vendorBal === 48000, `Expected Vendor Payable 48,000 (98k - 50k), got ${vendorBal}`);
  return `Vendor Payable is exact Cost-based Rs 48,000 (not Face-based 50,000).`;
});

runCase('G', 'Paid Amount reduces selected Payment Source without mixing Physical Cash', () => {
  const bankAfter = paymentAccountMockService.getAccountById(bankBr1.id)!.currentBalance;
  const tillAfter = paymentAccountMockService.getAccountById(tillBr1.id)!.currentBalance;
  assert(bankAfter === 150000, `Expected Meezan Bank 150,000 (200k - 50k), got ${bankAfter}`);
  assert(tillAfter === 100000, `Physical Cash must remain separate & untouched at 100,000, got ${tillAfter}`);
  return `Meezan Bank deducted Rs 50,000 -> Rs 150,000; Cash till untouched at Rs 100,000.`;
});

runCase('H', 'Load Purchase is NOT Operating Expense (Trial Balance & Balance Sheet balanced)', () => {
  const expSum = expenseReportService.getSummary('BR-001', range);
  const pnl = financialReportService.getIncomeStatement('BR-001', range);
  const tb = generalLedgerReportService.getTrialBalance('BR-001', range);
  const bs = generalLedgerReportService.getBalanceSheet('BR-001', '2026-12-31');

  assert(expSum.totalOperatingExpenses === 0, `Purchase must not create Expense (got ${expSum.totalOperatingExpenses})`);
  assert(pnl.operatingExpenses === 0 && pnl.operatingProfit === 0, 'Purchase creates zero P&L Expense/Income');
  assert(
    tb.isBalanced && tb.difference === 0,
    `Trial Balance out of balance: Dr ${tb.totalClosingDebit} != Cr ${tb.totalClosingCredit}`
  );
  assert(bs.isBalanced && bs.difference === 0, `Balance Sheet diff expected 0, got ${bs.difference}`);
  assert(bs.liabilities.loadVendorPayables === 48000, `Expected BS loadVendorPayables 48,000, got ${bs.liabilities.loadVendorPayables}`);

  return `Operating Expense = 0; Trial Balance & Balance Sheet balanced (diff=0, Vendor Payable=48,000).`;
});

runCase('I', 'Normal Load Sale decreases Provider Face Balance', () => {
  const sale = easyLoadMockService.postTransaction({
    saleType: 'LOAD',
    providerId: ufoneProvId,
    providerName: 'Ufone',
    loadAccountId: ufoneWalletBr1Id,
    collectionAccountId: tillBr1.id,
    customerMobile: '03331234567',
    faceValue: 1000,
    customerCharged: 1020,
    officialReference: 'EL-UFONE-1001',
    branchId: 'BR-001',
    branchName: 'Main Branch',
    counterId: 'CTR-01',
    counterName: 'Counter 1',
    shiftId: shiftBr1.id,
    userId: 'USR-SL-001',
    userName: 'Main Cashier',
    userRole: 'SALES',
  });
  assert(sale.success && sale.transaction, sale.error || 'Normal load sale failed');
  const ufoneBal = loadAccountMockService.getLoadAccountById(ufoneWalletBr1Id)!.currentBalance;
  assert(ufoneBal === 99000, `Expected Ufone balance 99,000 (100k - 1k), got ${ufoneBal}`);
  return `Load Sale of Face Rs 1,000 reduced Ufone balance to Rs ${ufoneBal.toLocaleString()}.`;
});

runCase('J', 'Normal Load Sale Cost Basis (980) & Margin Profit (40) reconciled; Face Value != Profit', () => {
  const txn = easyLoadMockService.getTransactions('BR-001')[0];
  assert(txn.costBasisSnapshot === 980, `Expected costBasisSnapshot 980, got ${txn.costBasisSnapshot}`);
  assert(txn.marginProfit === 40, `Expected marginProfit 40 (1020 - 980), got ${txn.marginProfit}`);
  assert(txn.taxAmount === 0, 'Tax must be 0');

  const pnl = financialReportService.getIncomeStatement('BR-001', range);
  assert(pnl.easyLoadServiceFeeIncome === 40, `Expected P&L EL income 40, got ${pnl.easyLoadServiceFeeIncome}`);
  assert(pnl.netRetailSales === 0, 'Easy Load Face Value must never enter retail sales');
  return `Cost basis Rs 980, Selling Rs 1,020, Economic Margin Profit Rs 40 verified.`;
});

runCase('K', 'Package creation supports Price, Cost & controlled Opening Qty', () => {
  // Load-backed package (tracks qty if specified, uses provider load on sale)
  const pLoad = loadPackageMockService.createPackage(
    {
      providerId: ufoneProvId,
      packageName: 'Ufone Super Load Pack',
      packageCode: 'U-LOAD-P1',
      packageType: 'HYBRID',
      faceValue: 500,
      defaultSellingPrice: 520,
    },
    { actorUserId: 'USR-AD-001', actorRole: 'ADMIN' }
  );
  assert(pLoad.success && pLoad.loadPackage, 'Load-backed package creation failed');
  pkgLoadBackedId = pLoad.loadPackage.id;

  // Controlled discrete-qty package
  const pDisc = loadPackageMockService.createPackage(
    {
      providerId: ufoneProvId,
      packageName: 'Ufone Weekly Package',
      packageCode: 'U-WK-01',
      packageType: 'HYBRID',
      faceValue: 1000,
      purchaseCost: 900,
      defaultSellingPrice: 1000,
      openingQuantity: 2,
      branchId: 'BR-001',
    },
    { actorUserId: 'USR-AD-001', actorRole: 'ADMIN' }
  );
  assert(pDisc.success && pDisc.loadPackage, 'Discrete package creation failed');
  pkgDiscreteId = pDisc.loadPackage.id;
  assert(loadPackageMockService.getAvailableQuantity(pkgDiscreteId, 'BR-001') === 2, 'Expected opening qty 2');

  // Direct qty editing on updatePackage must fail
  const directQtyEdit = loadPackageMockService.updatePackage(
    pkgDiscreteId,
    { availableQuantity: 99 },
    { actorUserId: 'USR-AD-001', actorRole: 'ADMIN' }
  );
  assert(!directQtyEdit.success, 'Direct package quantity editing must be blocked');

  return `Created tracked package (${pkgDiscreteId}, opening qty 2) + blocked arbitrary qty edit.`;
});

runCase('L', 'Package Purchase increases Available Qty & Vendor Payable without double-counting Provider Load', () => {
  const ufoneFaceBefore = loadAccountMockService.getLoadAccountById(ufoneWalletBr1Id)!.currentBalance; // 99,000
  const purPkg = loadVendorLedgerMockService.recordPackagePurchase({
    branchId: 'BR-001',
    vendorId: abcVendorId,
    providerId: ufoneProvId,
    packageId: pkgDiscreteId,
    quantity: 10,
    unitCost: 900,
    paidAmount: 4000,
    paymentAccountId: bankBr1.id,
    reference: 'PKGPUR-001',
    actorUserId: 'USR-AD-001',
  });
  assert(purPkg.success && purPkg.purchase, purPkg.error || 'Package purchase failed');
  assert(
    loadPackageMockService.getAvailableQuantity(pkgDiscreteId, 'BR-001') === 12,
    'Expected Available Qty 2 + 10 = 12'
  );
  assert(
    loadAccountMockService.getLoadAccountById(ufoneWalletBr1Id)!.currentBalance === ufoneFaceBefore,
    'Discrete package purchase must NOT double-count Provider Face Balance'
  );
  // Total cost = 9,000, Paid = 4,000 -> Credit Payable += 5,000 -> Vendor Payable = 48,000 + 5,000 = 53,000
  assert(
    loadVendorLedgerMockService.getVendorBalance(abcVendorId, 'BR-001') === 53000,
    'Expected Vendor Payable 53,000 after +5,000 credit package purchase'
  );
  return `Available Qty +10 -> 12; Vendor Payable +5,000 -> 53,000; Provider face balance untouched.`;
});

runCase('M', 'Package Sale decreases Available Qty with accurate Cost/Margin & zero double deduction', () => {
  const ufoneFaceBefore = loadAccountMockService.getLoadAccountById(ufoneWalletBr1Id)!.currentBalance;
  const salePkg = easyLoadMockService.postTransaction({
    saleType: 'PACKAGE',
    packageId: pkgDiscreteId,
    packageQuantity: 3,
    providerId: ufoneProvId,
    providerName: 'Ufone',
    loadAccountId: ufoneWalletBr1Id,
    collectionAccountId: tillBr1.id,
    customerMobile: '03339998877',
    officialReference: 'EL-PKG-2001',
    branchId: 'BR-001',
    branchName: 'Main Branch',
    counterId: 'CTR-01',
    counterName: 'Counter 1',
    shiftId: shiftBr1.id,
    userId: 'USR-SL-001',
    userName: 'Main Cashier',
    userRole: 'SALES',
  });
  assert(salePkg.success && salePkg.transaction, salePkg.error || 'Package sale failed');
  assert(salePkg.transaction.costBasisSnapshot === 2700, `Expected cost 3×900=2700, got ${salePkg.transaction.costBasisSnapshot}`);
  assert(salePkg.transaction.customerCharged === 3000, `Expected charged 3×1000=3000, got ${salePkg.transaction.customerCharged}`);
  assert(salePkg.transaction.marginProfit === 300, `Expected margin 300, got ${salePkg.transaction.marginProfit}`);
  assert(loadPackageMockService.getAvailableQuantity(pkgDiscreteId, 'BR-001') === 9, 'Expected Available Qty 12 - 3 = 9');
  assert(
    loadAccountMockService.getLoadAccountById(ufoneWalletBr1Id)!.currentBalance === ufoneFaceBefore,
    'Discrete package sale must NOT double-deduct Provider Face Balance'
  );

  // Also verify load-backed package consumes provider load properly
  const saleLoadPkg = easyLoadMockService.postTransaction({
    saleType: 'PACKAGE',
    packageId: pkgLoadBackedId,
    providerId: ufoneProvId,
    providerName: 'Ufone',
    loadAccountId: ufoneWalletBr1Id,
    collectionAccountId: tillBr1.id,
    customerMobile: '03339990000',
    officialReference: 'EL-LPKG-2002',
    branchId: 'BR-001',
    branchName: 'Main Branch',
    counterId: 'CTR-01',
    counterName: 'Counter 1',
    shiftId: shiftBr1.id,
    userId: 'USR-SL-001',
    userName: 'Main Cashier',
    userRole: 'SALES',
  });
  assert(saleLoadPkg.success, 'Load-backed package sale failed');
  assert(
    loadAccountMockService.getLoadAccountById(ufoneWalletBr1Id)!.currentBalance === 98500,
    'Load-backed package must deduct 500 face from provider wallet -> 98,500'
  );

  return `Discrete package qty 12 -> 9 (no double load deduction); load-backed package deducted Rs 500 face.`;
});

runCase('N', 'Package cannot oversell beyond Available Qty', () => {
  const availBefore = loadPackageMockService.getAvailableQuantity(pkgDiscreteId, 'BR-001'); // 9
  const oversell = easyLoadMockService.postTransaction({
    saleType: 'PACKAGE',
    packageId: pkgDiscreteId,
    packageQuantity: 20,
    providerId: ufoneProvId,
    providerName: 'Ufone',
    loadAccountId: ufoneWalletBr1Id,
    collectionAccountId: tillBr1.id,
    customerMobile: '03331110000',
    officialReference: 'EL-OVERSELL-FAIL',
    branchId: 'BR-001',
    branchName: 'Main Branch',
    counterId: 'CTR-01',
    counterName: 'Counter 1',
    shiftId: shiftBr1.id,
    userId: 'USR-SL-001',
    userName: 'Main Cashier',
    userRole: 'SALES',
  });
  assert(!oversell.success, 'Selling qty 20 when Available=9 must fail');
  assert(
    loadPackageMockService.getAvailableQuantity(pkgDiscreteId, 'BR-001') === availBefore,
    'Package qty mutated after blocked oversell'
  );
  return `Oversell blocked cleanly; Available Qty stayed at ${availBefore}.`;
});

runCase('O', 'Vendor Ledger running balance, formula & Easy Load Report reconciliation', () => {
  // Post an approved adjustment & verify formula: Opening + Purchases - Payments - Returns + Adjustments = Closing
  const adjRes = loadVendorLedgerMockService.recordVendorAdjustment({
    branchId: 'BR-001',
    vendorId: abcVendorId,
    adjustmentType: 'DEBIT',
    amount: 1000,
    reason: 'Volume rebate agreed with distributor',
    actorUserId: 'USR-AD-001',
  });
  assert(adjRes.success && adjRes.newBalance === 52000, `Expected balance 52,000, got ${adjRes.newBalance}`);

  const summary = loadVendorLedgerMockService.getVendorLedgerSummary(abcVendorId, 'BR-001');
  const computed =
    summary.openingPayable +
    summary.creditPurchasesCost -
    summary.vendorPayments -
    summary.vendorReturnsCredits +
    summary.adjustmentsNet;
  assert(computed === summary.closingBalance && computed === 52000, `Vendor formula mismatch: ${computed} vs ${summary.closingBalance}`);

  const reportRow = easyLoadReportService
    .getVendorPayableRows('BR-001')
    .find((v) => v.vendorId === abcVendorId);
  assert(reportRow && reportRow.payableBalance === 52000, `Report payable mismatch: ${reportRow?.payableBalance}`);

  return `Vendor Ledger formula (0 + 53k - 0 - 0 - 1k = 52k) matches Vendor Report cleanly.`;
});

runCase('P', 'Vendor Payment reduces Vendor Payable & Payment Source cleanly', () => {
  const bankBefore = paymentAccountMockService.getAccountById(bankBr1.id)!.currentBalance; // 146,000
  const payRes = loadVendorLedgerMockService.recordVendorPayment({
    branchId: 'BR-001',
    vendorId: abcVendorId,
    paymentAccountId: bankBr1.id,
    amount: 22000,
    reference: 'CHQ-7711',
    notes: 'Partial vendor settlement',
    actorUserId: 'USR-AD-001',
  });
  assert(payRes.success && payRes.payment, payRes.error || 'Vendor payment failed');
  const balAfter = loadVendorLedgerMockService.getVendorBalance(abcVendorId, 'BR-001');
  const bankAfter = paymentAccountMockService.getAccountById(bankBr1.id)!.currentBalance;
  assert(balAfter === 30000, `Expected Vendor Payable 30,000, got ${balAfter}`);
  assert(bankAfter === bankBefore - 22000, `Expected Bank ${bankBefore - 22000}, got ${bankAfter}`);
  return `Vendor Payable reduced Rs 52,000 -> Rs 30,000; Meezan Bank reduced by Rs 22,000.`;
});

runCase('Q', 'Vendor Payment is NOT Operating Expense (Trial Balance stays balanced)', () => {
  const expSum = expenseReportService.getSummary('BR-001', range);
  const pnl = financialReportService.getIncomeStatement('BR-001', range);
  const tb = generalLedgerReportService.getTrialBalance('BR-001', range);
  assert(expSum.totalOperatingExpenses === 0, 'Vendor payment must NOT create operating expense');
  assert(pnl.operatingExpenses === 0, 'P&L operating expenses must remain 0');
  assert(
    tb.isBalanced && tb.difference === 0,
    `Trial Balance unbalanced after vendor payment: Dr=${tb.totalClosingDebit}, Cr=${tb.totalClosingCredit}`
  );
  return `Operating Expense remains 0; Trial Balance balanced after Vendor Payment.`;
});

runCase('R', 'Branch isolation across providers/wallets, purchases & vendor payables', () => {
  const allWrite = loadVendorLedgerMockService.recordLoadPurchase({
    branchId: 'ALL',
    vendorId: abcVendorId,
    providerId: ufoneProvId,
    faceValue: 1000,
    purchaseCost: 980,
    paidAmount: 0,
    actorUserId: 'USR-SA-001',
  });
  assert(!allWrite.success, 'Super Admin purchase on branch ALL must be rejected');

  // BR-001 admin cannot pay vendor using BR-002 till or post in BR-002
  const crossAdminPay = loadVendorLedgerMockService.recordVendorPayment({
    branchId: 'BR-002',
    vendorId: abcVendorId,
    paymentAccountId: tillBr2.id,
    amount: 1000,
    actorUserId: 'USR-AD-001',
  });
  assert(!crossAdminPay.success, 'Cross-branch vendor payment by BR-001 Admin must fail');

  assert(
    loadVendorLedgerMockService.getVendorBalance(abcVendorId, 'BR-002') === 0,
    'BR-002 vendor balance must remain isolated at 0'
  );
  assert(
    loadAccountMockService.getLoadAccounts('BR-002').length === 0,
    'BR-002 must have 0 load accounts'
  );
  return `ALL write block & strict BR-001/BR-002 branch isolation verified.`;
});

runCase('S', 'Sales role restrictions prevent provider/opening/purchase/vendor-pay/qty-edit actions', () => {
  const sProv = loadProviderMockService.createProvider(
    { name: 'Rogue Carrier', providerCode: 'ROGUE' },
    { actorUserId: 'USR-SL-001', actorRole: 'SALES' }
  );
  assert(!sProv.success, 'SALES cannot create providers');

  const sWallet = loadAccountMockService.ensureBranchLoadWallet(ufoneProvId, 'BR-002', [], {
    openingLoadBalance: 5000,
    actorUserId: 'USR-SL-002',
    actorRole: 'SALES',
  });
  assert(!sWallet.success, 'SALES cannot setup opening load balances');

  const sPurch = loadVendorLedgerMockService.recordLoadPurchase({
    branchId: 'BR-001',
    vendorId: abcVendorId,
    providerId: ufoneProvId,
    faceValue: 1000,
    purchaseCost: 980,
    paidAmount: 0,
    actorUserId: 'USR-SL-001',
  });
  assert(!sPurch.success, 'SALES cannot record load purchases');

  const sPay = loadVendorLedgerMockService.recordVendorPayment({
    branchId: 'BR-001',
    vendorId: abcVendorId,
    paymentAccountId: tillBr1.id,
    amount: 1000,
    actorUserId: 'USR-SL-001',
  });
  assert(!sPay.success, 'SALES cannot pay Easy Load vendors');

  const sAdj = loadPackageMockService.adjustPackageStock(
    { packageId: pkgDiscreteId, quantityDelta: 5, reason: 'Bypass', branchId: 'BR-001' },
    { actorUserId: 'USR-SL-001', actorRole: 'SALES' }
  );
  assert(!sAdj.success, 'SALES cannot adjust package quantities');

  const salesElSrc = readSrc('src/app/sales/sales-easy-load-screen.tsx');
  assert(
    !salesElSrc.includes('loadVendorLedgerMockService') &&
      !salesElSrc.includes('loadVendorMockService') &&
      !salesElSrc.includes('Record Load Purchase'),
    'Sales UI must never include management vendor/purchase imports'
  );
  return `All 5 unauthorized SALES mutations blocked + Sales UI isolation verified.`;
});

runCase('T', 'Scanner draft does not auto-post & posts cleanly after human verification', () => {
  const walletBefore = loadAccountMockService.getLoadAccountById(ufoneWalletBr1Id)!.currentBalance;
  const draft = scannerDraftService.createEasyLoadDraftFromScan({
    scanId: 'SCAN-EL-5001',
    saleType: 'LOAD',
    providerId: ufoneProvId,
    providerName: 'Ufone',
    customerMobile: '03335554433',
    faceValue: 500,
    customerCharged: 500,
    officialReference: 'TID-SCAN-8877',
    overallConfidence: 95,
    branchId: 'BR-001',
    actorUserId: 'USR-SL-001',
    actorUserName: 'Main Cashier',
    actorRole: 'SALES',
  });
  assert(draft.status === 'EXTRACTED', `Expected EXTRACTED draft status, got ${draft.status}`);
  assert(
    loadAccountMockService.getLoadAccountById(ufoneWalletBr1Id)!.currentBalance === walletBefore,
    'Scan draft must NOT auto-post or change wallet balance'
  );

  // Direct posting unverified draft must fail
  const unverifiedPost = scannerDraftService.postVerifiedEasyLoadDraft({
    draftId: draft.id,
    actorUserId: 'USR-SL-001',
    branchId: 'BR-001',
    shiftId: shiftBr1.id,
    counterId: 'CTR-01',
    counterName: 'Counter 1',
    loadAccountId: ufoneWalletBr1Id,
    collectionAccountId: tillBr1.id,
  });
  assert(!unverifiedPost.success, 'Unverified OCR Easy Load draft must not post directly');

  // Verify then post
  const verified = scannerDraftService.verifyEasyLoadDraft(draft.id, {
    customerMobile: '03335554433',
    faceValue: 500,
    customerCharged: 510,
    officialReference: 'TID-SCAN-8877',
  });
  assert(verified.success, 'Draft verification failed');

  const posted = scannerDraftService.postVerifiedEasyLoadDraft({
    draftId: draft.id,
    actorUserId: 'USR-SL-001',
    branchId: 'BR-001',
    shiftId: shiftBr1.id,
    counterId: 'CTR-01',
    counterName: 'Counter 1',
    loadAccountId: ufoneWalletBr1Id,
    collectionAccountId: tillBr1.id,
  });
  assert(posted.success && posted.transaction, posted.error || 'Verified draft failed to post');
  assert(
    loadAccountMockService.getLoadAccountById(ufoneWalletBr1Id)!.currentBalance === walletBefore - 500,
    'Posted verified draft deducted Rs 500 face cleanly'
  );

  // Final Provider Balance Formula check
  const provBreakdown = loadAccountMockService.getProviderBalanceBreakdown(ufoneProvId, 'BR-001');
  const computedUfone =
    provBreakdown.openingLoad +
    provBreakdown.loadPurchased -
    provBreakdown.normalLoadSold -
    provBreakdown.packageConsumption +
    provBreakdown.adjustmentsReturns;
  assert(
    computedUfone === provBreakdown.currentAvailableLoad && provBreakdown.currentAvailableLoad === walletBefore - 500,
    `Provider balance reconciliation mismatch: ${computedUfone} vs ${provBreakdown.currentAvailableLoad}`
  );

  return `OCR draft stayed unposted (zero mutation), blocked pre-verify, and posted cleanly after review.`;
});

runCase('U', 'Provider summary shows Easy Load balance separately without mixing Package quantity', () => {
  const walletBal = loadAccountMockService
    .getLoadAccounts('BR-001')
    .filter((a) => a.providerId === ufoneProvId)
    .reduce((s, a) => s + a.currentBalance, 0);
  const pkgSum = loadPackageMockService.getProviderPackageSummary(ufoneProvId, 'BR-001');

  assert(walletBal === 98000, `Expected Ufone Easy Load balance 98,000, got ${walletBal}`);
  assert(pkgSum.totalAvailableUnits === 9, `Expected Ufone package units 9, got ${pkgSum.totalAvailableUnits}`);
  const mgmtSrc = readSrc('src/app/management/easy-load-screen.tsx');
  assert(mgmtSrc.includes('Easy Load Balance'), 'Provider card must clearly label Easy Load Balance');
  assert(mgmtSrc.includes('Units Available:'), 'Provider card must clearly show Units Available');
  return `Easy Load Balance Rs ${walletBal.toLocaleString()} kept completely separate from ${pkgSum.totalAvailableUnits} Package Units.`;
});

runCase('V', 'Provider active package count & total package units match package service', () => {
  // Add 3rd & 4th active packages for Ufone (with qty 8 + 10) to verify "+N more packages" summary & unit sum
  const p3 = loadPackageMockService.createPackage(
    {
      providerId: ufoneProvId,
      packageName: 'Weekly 10GB',
      packageCode: 'U-WK10',
      packageType: 'DATA',
      faceValue: 750,
      defaultSellingPrice: 750,
      openingQuantity: 8,
      branchId: 'BR-001',
    },
    { actorUserId: 'USR-AD-001', actorRole: 'ADMIN' }
  );
  const p4 = loadPackageMockService.createPackage(
    {
      providerId: ufoneProvId,
      packageName: 'Monthly 25GB',
      packageCode: 'U-MO25',
      packageType: 'DATA',
      faceValue: 1800,
      defaultSellingPrice: 1800,
      openingQuantity: 10,
      branchId: 'BR-001',
    },
    { actorUserId: 'USR-AD-001', actorRole: 'ADMIN' }
  );
  assert(p3.success && p4.success, 'Additional Ufone packages creation failed');

  const pkgSum = loadPackageMockService.getProviderPackageSummary(ufoneProvId, 'BR-001');
  // Active packages = 4 (Load Pack + Weekly Pack[9] + Weekly 10GB[8] + Monthly 25GB[10]) -> Units = 27
  assert(pkgSum.activeCount === 4, `Expected 4 active Ufone packages, got ${pkgSum.activeCount}`);
  assert(pkgSum.totalAvailableUnits === 27, `Expected 27 available units (9+8+10), got ${pkgSum.totalAvailableUnits}`);

  const mgmtSrc = readSrc('src/app/management/easy-load-screen.tsx');
  assert(mgmtSrc.includes('more packages'), 'Provider card must summarize excess packages cleanly as "+N more packages"');
  return `Ufone shows 4 Active Packages & 27 Available Units (matching package service).`;
});

runCase('W', 'Provider Vendor Payable summary matches Vendor Ledger across one or multiple vendors', () => {
  // Existing vendor ABC Telecom payable for Ufone = Rs 30,000
  const sumSingle = loadVendorLedgerMockService.getProviderRelatedVendorPayable(ufoneProvId, 'BR-001');
  assert(sumSingle.totalPayable === 30000, `Expected Ufone Vendor Payable 30,000, got ${sumSingle.totalPayable}`);

  // Add second vendor supplying Ufone on credit -> combined summary on Provider card must equal sum
  const v2 = loadVendorMockService.createVendor(
    { vendorName: 'Delta Distributors', phone: '03330009988', branchId: 'BR-001' },
    { actorUserId: 'USR-AD-001', actorRole: 'ADMIN' }
  );
  assert(v2.success && v2.vendor, 'Second vendor creation failed');
  const p2 = loadVendorLedgerMockService.recordLoadPurchase({
    branchId: 'BR-001',
    vendorId: v2.vendor.id,
    providerId: ufoneProvId,
    faceValue: 10000,
    purchaseCost: 9800,
    paidAmount: 0,
    actorUserId: 'USR-AD-001',
  });
  assert(p2.success, 'Second vendor purchase failed');

  const sumCombined = loadVendorLedgerMockService.getProviderRelatedVendorPayable(ufoneProvId, 'BR-001');
  assert(sumCombined.totalPayable === 39800, `Expected combined Ufone payable 39,800 (30k+9.8k), got ${sumCombined.totalPayable}`);
  assert(sumCombined.vendors.length === 2, 'Expected 2 vendors attributed to Ufone');
  return `Provider Vendor Payable combined accurately across 2 vendors: Rs 39,800 === Vendor Ledger.`;
});

runCase('X', 'Empty provider displays clean zero values with no undefined or NaN', () => {
  const emptyProv = loadProviderMockService.createProvider(
    { name: 'Zong', providerCode: 'ZONG' },
    { actorUserId: 'USR-SA-001', actorRole: 'SUPER_ADMIN' }
  );
  assert(emptyProv.success && emptyProv.provider, 'Zong creation failed');

  const emptyWalletBal = loadAccountMockService
    .getLoadAccounts('BR-001')
    .filter((a) => a.providerId === emptyProv.provider!.id)
    .reduce((s, a) => s + a.currentBalance, 0);
  const emptyPkgSum = loadPackageMockService.getProviderPackageSummary(emptyProv.provider.id, 'BR-001');
  const emptyVendorPay = loadVendorLedgerMockService.getProviderRelatedVendorPayable(emptyProv.provider.id, 'BR-001');

  assert(emptyWalletBal === 0, 'Empty provider load balance must be 0');
  assert(emptyPkgSum.activeCount === 0 && emptyPkgSum.totalAvailableUnits === 0, 'Empty provider packages/units must be 0');
  assert(emptyVendorPay.totalPayable === 0, 'Empty provider vendor payable must be 0');
  return `Zong empty provider metrics verified: Load=Rs 0, Packages=0, Units=0, Payable=Rs 0.`;
});

runCase('Y', 'Provider card totals remain strictly branch-isolated (BR-001 vs BR-002)', () => {
  const br2UfoneBal = loadAccountMockService
    .getLoadAccounts('BR-002')
    .filter((a) => a.providerId === ufoneProvId)
    .reduce((s, a) => s + a.currentBalance, 0);
  const br2UfonePkgs = loadPackageMockService.getProviderPackageSummary(ufoneProvId, 'BR-002');
  const br2UfoneVendorPay = loadVendorLedgerMockService.getProviderRelatedVendorPayable(ufoneProvId, 'BR-002');

  assert(br2UfoneBal === 0, `BR-002 Ufone load balance must be 0, got ${br2UfoneBal}`);
  assert(br2UfonePkgs.totalAvailableUnits === 0, `BR-002 Ufone package qty must be 0, got ${br2UfonePkgs.totalAvailableUnits}`);
  assert(br2UfoneVendorPay.totalPayable === 0, `BR-002 Ufone vendor payable must be 0, got ${br2UfoneVendorPay.totalPayable}`);
  return `BR-002 Provider summary remains strictly isolated (0 load, 0 branch pkg units, 0 payable).`;
});

runCase('Z', 'UI polish verification: Provider Detail, simplified Vendor Ledger & minimal KPI cards', () => {
  const mgmtSrc = readSrc('src/app/management/easy-load-screen.tsx');
  assert(mgmtSrc.includes('Back to Providers'), 'Simple Provider Detail page must exist');
  assert(mgmtSrc.includes('+ Add Package Qty'), 'Packages must use controlled + Add Package Qty flow');
  assert(!mgmtSrc.includes('Adjust Qty'), 'Arbitrary direct Adjust Qty button must be removed from Packages UI');
  assert(!mgmtSrc.includes('Post Adjustment'), 'Extra finance Adjustment form must be removed from Vendor Ledger UI');
  assert(mgmtSrc.includes('Opening Balance') && mgmtSrc.includes('Total Purchases') && mgmtSrc.includes('Total Payments') && mgmtSrc.includes('Credits / Returns') && mgmtSrc.includes('Closing Balance'), 'Vendor Detail must expose clean 5-metric summary');
  assert(!mgmtSrc.includes('coaCode') && !mgmtSrc.includes('journalId'), 'Vendor Ledger UI must not expose internal COA/journal accounting metadata');
  assert(!mgmtSrc.includes('Reversals Pending') && !mgmtSrc.includes('Margin Profit KPI'), 'Extra top KPI cards must remain removed');
  return `Provider Detail, controlled + Add Package Qty, 5-metric Vendor Ledger & 2-KPI header verified.`;
});

console.log('\n---------------------------------------------------------------------');
console.log(`FINAL RESULT: ${passed} passed, ${failed} failed (Total ${passed + failed})`);
console.log('---------------------------------------------------------------------\n');

if (failed > 0) {
  process.exit(1);
}
