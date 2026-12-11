/**
 * FOCUSED MONEY SERVICES SIMPLIFICATION & INTEGRITY SUITE
 * Tests A through L (12 deterministic verification checks)
 *
 * Verifies:
 * A. Create Money Service account with controlled Opening Balance & Date (immutable afterwards)
 * B. Account Current Balance, capability label & simplified 2-tab Management Money Services screen
 * C. Money In (Cash Out) updates digital Money Service balance
 * D. Money Out (Send Money) updates digital Money Service balance
 * E. Insufficient balance blocked cleanly (both digital wallet and physical cash drawer)
 * F. Physical Cash Custody remains strictly separate from Money Service digital accounts
 * G. Money Service Principal is NEVER treated as sales/service revenue
 * H. Service Charge / Fee IS recognized as income cleanly
 * I. Branch isolation & Super Admin concrete branch enforcement
 * J. Sales / Cashier role cannot create/modify accounts or opening balances
 * K. Receipt scanner AI draft handoff works (never auto-posts, never invents Fee)
 * L. Account History running balance & Account Report / Money Service Report reconcile cleanly
 */

import fs from 'node:fs';
import path from 'node:path';
import { branchMockService } from '../services/branch/branchMockService';
import { userMockService } from '../services/user/userMockService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { accountLedgerMockService } from '../services/account/accountLedgerMockService';
import { shiftMockService } from '../services/shift/shiftMockService';
import { moneyServiceMockService } from '../services/moneyService/moneyServiceMockService';
import { serviceFeeIncomeMockService } from '../services/moneyService/serviceFeeIncomeMockService';
import { moneyServiceReversalRequestMockService } from '../services/moneyService/moneyServiceReversalRequestMockService';
import { moneyServiceDraftService } from '../services/moneyService/moneyServiceDraftService';
import { moneyServiceReportService } from '../services/reports/moneyServiceReportService';
import { financialReportService } from '../services/reports/financialReportService';
import { accountReportService } from '../services/reports/accountReportService';
import { reportDateRangeService } from '../services/reports/reportDateRangeService';
import { customerMockService } from '../services/customer/customerMockService';
import { customerLedgerMockService } from '../services/customer/customerLedgerMockService';
import { salesMockService } from '../services/sales/salesMockService';
import { expenseMockService } from '../services/expense/expenseMockService';
import { easyLoadMockService } from '../services/easyLoad/easyLoadMockService';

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

// Deterministic isolated hydration (zero dependency on startup runtime seed)
accountLedgerMockService._hydrateForTests([]);
paymentAccountMockService._hydrateForTests([]);
moneyServiceMockService._hydrateForTests([]);
serviceFeeIncomeMockService._hydrateForTests([]);
moneyServiceReversalRequestMockService._hydrateForTests([]);
moneyServiceDraftService._hydrateForTests([]);
customerMockService._hydrateForTests([]);
customerLedgerMockService._hydrateForTests([]);
salesMockService._hydrateForTests([]);
expenseMockService._hydrateForTests([]);
easyLoadMockService._hydrateForTests([]);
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

// Create separate Physical Cash Till Custody accounts for both branches
const cashBr1Res = paymentAccountMockService.addAccount(
  {
    name: 'Main Cashier Till',
    type: 'PHYSICAL_CASH',
    custodyTier: 'SALES_CUSTODY',
    custodianUserId: 'USR-SL-001',
    provider: 'Cash Drawer',
    accountNumber: 'TILL-BR1',
    branchId: 'BR-001',
    openingBalance: 50000,
    openingDate: '2026-12-01',
    status: 'ACTIVE',
    assignedUserIds: ['USR-SL-001', 'USR-AD-001', 'USR-SA-001'],
  },
  branchNames,
  { id: 'USR-SA-001', fullName: 'Super Admin', role: 'SUPER_ADMIN' }
);
assert(cashBr1Res.success && cashBr1Res.account, 'BR-001 cash till creation failed');
const cashBr1Id = cashBr1Res.account.id;

const cashBr2Res = paymentAccountMockService.addAccount(
  {
    name: 'North Cashier Till',
    type: 'PHYSICAL_CASH',
    custodyTier: 'SALES_CUSTODY',
    custodianUserId: 'USR-SL-002',
    provider: 'Cash Drawer',
    accountNumber: 'TILL-BR2',
    branchId: 'BR-002',
    openingBalance: 25000,
    openingDate: '2026-12-01',
    status: 'ACTIVE',
    assignedUserIds: ['USR-SL-002', 'USR-SA-001'],
  },
  branchNames,
  { id: 'USR-SA-001', fullName: 'Super Admin', role: 'SUPER_ADMIN' }
);
assert(cashBr2Res.success && cashBr2Res.account, 'BR-002 cash till creation failed');
const cashBr2Id = cashBr2Res.account.id;

// Start active shifts for cashiers
const s1 = shiftMockService.startShift({
  branchId: 'BR-001',
  branchName: 'Main Branch',
  counterId: 'CTR-01',
  counterName: 'Counter 1',
  userId: 'USR-SL-001',
  userName: 'Main Cashier',
  openingCash: 50000,
});
assert(s1.success && s1.shift, 'Failed to start BR-001 shift');
const shiftBr1Id = s1.shift.id;

const s2 = shiftMockService.startShift({
  branchId: 'BR-002',
  branchName: 'North Branch',
  counterId: 'CTR-02',
  counterName: 'Counter 2',
  userId: 'USR-SL-002',
  userName: 'North Cashier',
  openingCash: 25000,
});
assert(s2.success && s2.shift, 'Failed to start BR-002 shift');
const shiftBr2Id = s2.shift.id;

console.log('\n=====================================================================');
console.log('   FINAL MONEY SERVICES SIMPLIFICATION & ACCOUNTING TEST SUITE');
console.log('=====================================================================\n');

let easypaisaBr1Id = '';
let jazzcashBr2Id = '';

runCase('A', 'Create Money Service account with controlled Opening Balance & Date (immutable afterward)', () => {
  const createRes = paymentAccountMockService.addAccount(
    {
      name: 'Easypaisa - Main Branch',
      type: 'EASYPAISA',
      provider: 'Easypaisa',
      accountNumber: '03001112233',
      branchId: 'BR-001',
      openingBalance: 120000,
      openingDate: '2026-12-05',
      status: 'ACTIVE',
      assignedUserIds: ['USR-SL-001', 'USR-AD-001', 'USR-SA-001'],
      notes: 'Primary shop Easypaisa wallet for both Business Payments and Money Services',
    },
    branchNames,
    { id: 'USR-AD-001', fullName: 'Main Admin', role: 'ADMIN' }
  );
  assert(createRes.success && createRes.account, createRes.error || 'Account creation failed');
  easypaisaBr1Id = createRes.account.id;
  assert(createRes.account.openingBalance === 120000, 'Expected openingBalance 120000');
  assert(createRes.account.currentBalance === 120000, 'Expected currentBalance 120000');
  assert(createRes.account.createdAt.startsWith('2026-12-05'), 'Expected openingDate persisted on createdAt');

  // Direct balance tampering via updateAccount must fail/ignore balance
  const tamperBal = paymentAccountMockService.updateAccount(
    easypaisaBr1Id,
    { openingBalance: 999999 },
    branchNames,
    { id: 'USR-AD-001', role: 'ADMIN' }
  );
  assert(!tamperBal.success, 'Updating openingBalance after setup must be rejected');

  // Passing currentBalance directly in updateAccount patch must never overwrite currentBalance
  const directCurrentOverride = paymentAccountMockService.updateAccount(
    easypaisaBr1Id,
    { notes: 'Updated description', currentBalance: 999999 } as any,
    branchNames,
    { id: 'USR-AD-001', role: 'ADMIN' }
  );
  assert(directCurrentOverride.success, 'Updating non-balance notes should succeed');
  assert(
    paymentAccountMockService.getAccountById(easypaisaBr1Id)?.currentBalance === 120000,
    'Direct updateAccount must NEVER overwrite currentBalance'
  );

  // Also test creating duplicate real Easypaisa account with same number in same branch is blocked
  const dupRes = paymentAccountMockService.addAccount(
    {
      name: 'Duplicate Easypaisa',
      type: 'EASYPAISA',
      provider: 'Easypaisa',
      accountNumber: '03001112233',
      branchId: 'BR-001',
      openingBalance: 10000,
      status: 'ACTIVE',
    },
    branchNames,
    { id: 'USR-AD-001', fullName: 'Main Admin', role: 'ADMIN' }
  );
  assert(!dupRes.success, 'Duplicate independent balance for same real account in same branch must be rejected');

  return `Created Easypaisa Rs 120,000; immutable openingBalance & duplicate-account guard verified.`;
});

runCase('B', 'Account Current Balance, shared capability & simplified 2-tab Management Money Services screen', () => {
  const acc = paymentAccountMockService.getAccountById(easypaisaBr1Id);
  assert(acc && acc.currentBalance === 120000, 'Current balance mismatch');
  assert(
    acc.capabilities?.includes('BUSINESS_PAYMENT') && acc.capabilities?.includes('MONEY_SERVICE'),
    'Canonical digital account must carry shared BUSINESS_PAYMENT + MONEY_SERVICE capabilities'
  );

  const mgmtMsSrc = readSrc('src/app/management/money-services-screen.tsx');
  assert(mgmtMsSrc.includes("SimpleMoneyTab = 'accounts' | 'transactions'"), 'Screen must have strictly 2 primary tabs: accounts | transactions');
  assert(!mgmtMsSrc.includes('<MoneyServiceDetailModal') && !mgmtMsSrc.includes('<MoneyServiceWorkflowModal'), 'Must not render redundant modal components');
  assert(mgmtMsSrc.includes('Physical Cash Custody (Separate Ledger)'), 'Screen must show Physical Cash separately from digital balance total');
  assert(mgmtMsSrc.includes('New Money Service Transaction'), 'Transactions tab must expose single primary transaction action');
  assert(!mgmtMsSrc.includes('collectOpen') && !mgmtMsSrc.includes('payModalOpen'), 'No forbidden ERP modal clutter');

  return `2-tab simplified screen + shared canonical account capability verified.`;
});

runCase('C', 'Money In (CASH_OUT) increases digital Money Service balance & decreases Physical Cash separately', () => {
  const cashBefore = paymentAccountMockService.getAccountById(cashBr1Id)!.currentBalance;
  const walletBefore = paymentAccountMockService.getAccountById(easypaisaBr1Id)!.currentBalance;

  // Customer sends Rs 10,000 into shop Easypaisa wallet & receives cash payout; Fee = Rs 150 deducted
  const res = moneyServiceMockService.postTransaction({
    transactionType: 'CASH_OUT',
    providerId: easypaisaBr1Id,
    providerName: 'Easypaisa',
    sourceAccountId: easypaisaBr1Id,
    cashAccountId: cashBr1Id,
    serviceAmount: 10000,
    manualFeeOverride: 150,
    customerMobile: '03009876543',
    officialReference: 'TRX-EP-IN-1001',
    branchId: 'BR-001',
    branchName: 'Main Branch',
    counterId: 'CTR-01',
    counterName: 'Counter 1',
    shiftId: shiftBr1Id,
    userId: 'USR-SL-001',
    userName: 'Main Cashier',
    userRole: 'SALES',
  });
  assert(res.success && res.transaction, res.error || 'CASH_OUT posting failed');

  const walletAfter = paymentAccountMockService.getAccountById(easypaisaBr1Id)!.currentBalance;
  const cashAfter = paymentAccountMockService.getAccountById(cashBr1Id)!.currentBalance;
  assert(walletAfter === walletBefore + 10000, `Expected Easypaisa +10000 -> ${walletBefore + 10000}, got ${walletAfter}`);
  assert(cashAfter === cashBefore - (10000 - 150), `Expected Physical Cash -(10000-150) -> ${cashBefore - 9850}, got ${cashAfter}`);

  return `Easypaisa increased Rs ${walletBefore.toLocaleString()} -> Rs ${walletAfter.toLocaleString()}; Cash till separate: Rs ${cashAfter.toLocaleString()}.`;
});

runCase('D', 'Money Out (SEND_MONEY) deducts Money Service balance & adds cash + fee to Physical Cash', () => {
  const cashBefore = paymentAccountMockService.getAccountById(cashBr1Id)!.currentBalance;
  const walletBefore = paymentAccountMockService.getAccountById(easypaisaBr1Id)!.currentBalance;

  const res = moneyServiceMockService.postTransaction({
    transactionType: 'SEND_MONEY',
    providerId: easypaisaBr1Id,
    providerName: 'Easypaisa',
    sourceAccountId: easypaisaBr1Id,
    cashAccountId: cashBr1Id,
    serviceAmount: 25000,
    manualFeeOverride: 250,
    customerMobile: '03005556677',
    officialReference: 'TRX-EP-OUT-1002',
    branchId: 'BR-001',
    branchName: 'Main Branch',
    counterId: 'CTR-01',
    counterName: 'Counter 1',
    shiftId: shiftBr1Id,
    userId: 'USR-SL-001',
    userName: 'Main Cashier',
    userRole: 'SALES',
  });
  assert(res.success && res.transaction, res.error || 'SEND_MONEY posting failed');

  const walletAfter = paymentAccountMockService.getAccountById(easypaisaBr1Id)!.currentBalance;
  const cashAfter = paymentAccountMockService.getAccountById(cashBr1Id)!.currentBalance;
  assert(walletAfter === walletBefore - 25000, `Expected Easypaisa -25000 -> ${walletBefore - 25000}, got ${walletAfter}`);
  assert(cashAfter === cashBefore + 25250, `Expected Physical Cash +25250 -> ${cashBefore + 25250}, got ${cashAfter}`);

  return `Easypaisa decreased to Rs ${walletAfter.toLocaleString()}; Cash till increased separately to Rs ${cashAfter.toLocaleString()}.`;
});

runCase('E', 'Insufficient balance blocked for both Money Service digital wallet and Physical Cash till', () => {
  const walletBefore = paymentAccountMockService.getAccountById(easypaisaBr1Id)!.currentBalance; // 105,000
  const cashBefore = paymentAccountMockService.getAccountById(cashBr1Id)!.currentBalance; // 65,400

  // 1. Overdraft digital wallet (try sending 500,000)
  const overWallet = moneyServiceMockService.postTransaction({
    transactionType: 'SEND_MONEY',
    providerId: easypaisaBr1Id,
    providerName: 'Easypaisa',
    sourceAccountId: easypaisaBr1Id,
    cashAccountId: cashBr1Id,
    serviceAmount: 500000,
    manualFeeOverride: 500,
    customerMobile: '03001234567',
    officialReference: 'TRX-OVER-WALLET',
    branchId: 'BR-001',
    branchName: 'Main Branch',
    counterId: 'CTR-01',
    counterName: 'Counter 1',
    shiftId: shiftBr1Id,
    userId: 'USR-SL-001',
    userName: 'Main Cashier',
    userRole: 'SALES',
  });
  assert(!overWallet.success, 'Overdrafting digital wallet must fail');

  // 2. Overdraft physical cash payout (try cashing out 200,000 when till < 200,000)
  const overCash = moneyServiceMockService.postTransaction({
    transactionType: 'CASH_OUT',
    providerId: easypaisaBr1Id,
    providerName: 'Easypaisa',
    sourceAccountId: easypaisaBr1Id,
    cashAccountId: cashBr1Id,
    serviceAmount: 200000,
    manualFeeOverride: 500,
    customerMobile: '03001234567',
    officialReference: 'TRX-OVER-CASH',
    branchId: 'BR-001',
    branchName: 'Main Branch',
    counterId: 'CTR-01',
    counterName: 'Counter 1',
    shiftId: shiftBr1Id,
    userId: 'USR-SL-001',
    userName: 'Main Cashier',
    userRole: 'SALES',
  });
  assert(!overCash.success, 'Overdrafting physical cash till on CASH_OUT must fail');

  assert(paymentAccountMockService.getAccountById(easypaisaBr1Id)!.currentBalance === walletBefore, 'Wallet balance mutated on blocked txn');
  assert(paymentAccountMockService.getAccountById(cashBr1Id)!.currentBalance === cashBefore, 'Cash balance mutated on blocked txn');

  return `Overdraft wallet & overdraft cash till cleanly blocked with zero balance mutation.`;
});

runCase('F', 'Physical Cash remains separate from Money Service digital account balances', () => {
  // Reject trying to combine digital wallet ID into cashAccountId
  const mixRes = moneyServiceMockService.postTransaction({
    transactionType: 'SEND_MONEY',
    providerId: easypaisaBr1Id,
    providerName: 'Easypaisa',
    sourceAccountId: easypaisaBr1Id,
    cashAccountId: easypaisaBr1Id,
    serviceAmount: 1000,
    manualFeeOverride: 20,
    customerMobile: '03001119999',
    officialReference: 'TRX-MIX-BLOCK',
    branchId: 'BR-001',
    branchName: 'Main Branch',
    counterId: 'CTR-01',
    counterName: 'Counter 1',
    shiftId: shiftBr1Id,
    userId: 'USR-SL-001',
    userName: 'Main Cashier',
    userRole: 'SALES',
  });
  assert(!mixRes.success, 'Using a non-PHYSICAL_CASH account as cashAccountId must be blocked');

  const salesMsSrc = readSrc('src/app/sales/sales-money-screen.tsx');
  assert(salesMsSrc.includes('Physical Cash Custody (Separate Till)'), 'Sales Money screen must separate Physical Cash section');
  assert(salesMsSrc.includes('Money Service Digital Accounts'), 'Sales Money screen must show digital accounts separately');

  const wfModalSrc = readSrc('src/components/moneyService/money-service-workflow-modal.tsx');
  assert(!wfModalSrc.includes("a.type === 'PHYSICAL_CASH' && a.status === 'ACTIVE') ||\n      branchAccounts[0]"), 'Workflow modal must never fall back to a digital account as physical cash till');

  return `Physical cash till and Money Service digital wallet strictly separated at service & UI levels.`;
});

runCase('G', 'Principal is NOT business revenue', () => {
  const range = reportDateRangeService.getDateRange('CUSTOM', '2026-01-01', '2026-12-31');
  const msSummary = moneyServiceReportService.getSummary('BR-001', range);
  const pnl = financialReportService.getIncomeStatement('BR-001', range);

  // Principal = 10,000 + 25,000 = 35,000
  assert(msSummary.principalVolume === 35000, `Expected principalVolume 35000, got ${msSummary.principalVolume}`);
  // Retail Sales Revenue = 0 (no POS sales), Service Income = 400 only!
  assert(pnl.netRetailSales === 0, `Principal must NOT enter netRetailSales (got ${pnl.netRetailSales})`);
  assert(pnl.totalServiceIncome === 400, `Expected totalServiceIncome 400, not principal (got ${pnl.totalServiceIncome})`);
  assert(pnl.operatingProfit === 400, `Expected operatingProfit 400 (got ${pnl.operatingProfit})`);

  return `Principal Rs 35,000 excluded from revenue; only Fees included in P&L.`;
});

runCase('H', 'Service Charge / Fee IS recognized as income cleanly (Zero Tax)', () => {
  const feeRecords = serviceFeeIncomeMockService.getRecords('BR-001').filter((r) => r.status === 'ACTIVE');
  const totalFeeFromLedger = feeRecords.reduce((s, r) => s + r.feeAmount, 0);
  assert(totalFeeFromLedger === 400, `Expected fee records sum 400, got ${totalFeeFromLedger}`);

  const msSummary = moneyServiceReportService.getSummary(
    'BR-001',
    reportDateRangeService.getDateRange('CUSTOM', '2026-01-01', '2026-12-31')
  );
  assert(msSummary.feeIncome === 400, `Expected msSummary.feeIncome 400, got ${msSummary.feeIncome}`);

  return `Service Charge income Rs 400 reconciled across ServiceFeeIncomeMockService, MS Report, and P&L.`;
});

runCase('I', 'Branch isolation & Super Admin concrete branch enforcement', () => {
  // Super Admin trying to create an account with branch 'ALL' must fail
  const allAccRes = paymentAccountMockService.addAccount(
    {
      name: 'Invalid Global Wallet',
      type: 'JAZZCASH',
      provider: 'JazzCash',
      accountNumber: '03019999999',
      branchId: 'ALL',
      openingBalance: 50000,
      status: 'ACTIVE',
    },
    branchNames,
    { id: 'USR-SA-001', fullName: 'Super Admin', role: 'SUPER_ADMIN' }
  );
  assert(!allAccRes.success, 'Creating account on branchId=ALL must fail');

  // Create valid BR-002 JazzCash account
  const jcRes = paymentAccountMockService.addAccount(
    {
      name: 'JazzCash - North Branch',
      type: 'JAZZCASH',
      provider: 'JazzCash',
      accountNumber: '03018889999',
      branchId: 'BR-002',
      openingBalance: 80000,
      openingDate: '2026-12-05',
      status: 'ACTIVE',
      assignedUserIds: ['USR-SL-002', 'USR-SA-001'],
    },
    branchNames,
    { id: 'USR-SA-001', fullName: 'Super Admin', role: 'SUPER_ADMIN' }
  );
  assert(jcRes.success && jcRes.account, 'BR-002 JazzCash creation failed');
  jazzcashBr2Id = jcRes.account.id;

  // BR-001 Admin/Cashier trying to post using BR-002 account must fail
  const crossPost = moneyServiceMockService.postTransaction({
    transactionType: 'SEND_MONEY',
    providerId: jazzcashBr2Id,
    providerName: 'JazzCash',
    sourceAccountId: jazzcashBr2Id,
    cashAccountId: cashBr1Id,
    serviceAmount: 5000,
    manualFeeOverride: 50,
    customerMobile: '03014445566',
    officialReference: 'TRX-CROSS-FAIL',
    branchId: 'BR-001',
    branchName: 'Main Branch',
    counterId: 'CTR-01',
    counterName: 'Counter 1',
    shiftId: shiftBr1Id,
    userId: 'USR-SL-001',
    userName: 'Main Cashier',
    userRole: 'SALES',
  });
  assert(!crossPost.success, 'Cross-branch digital wallet posting must fail');

  // Verify BR-001 getAccounts & getTransactions exclude BR-002
  const br1Digital = paymentAccountMockService.getAccounts('BR-001').filter((a) => a.type === 'JAZZCASH');
  assert(br1Digital.length === 0, 'BR-001 query must not expose BR-002 JazzCash');
  const br2Txns = moneyServiceMockService.getTransactions('BR-002');
  assert(br2Txns.length === 0, 'BR-002 must have 0 transactions initially');

  return `Branch isolation and Super Admin concrete-branch write guard passed cleanly.`;
});

runCase('J', 'Sales / Cashier role cannot create or modify Money Service accounts', () => {
  const salesCreate = paymentAccountMockService.addAccount(
    {
      name: 'Unauthorized Cashier Wallet',
      type: 'EASYPAISA',
      provider: 'Easypaisa',
      accountNumber: '03451110000',
      branchId: 'BR-001',
      openingBalance: 10000,
      status: 'ACTIVE',
    },
    branchNames,
    { id: 'USR-SL-001', fullName: 'Main Cashier', role: 'SALES' }
  );
  assert(!salesCreate.success, 'SALES role must be blocked from creating accounts');

  const salesEdit = paymentAccountMockService.updateAccount(
    easypaisaBr1Id,
    { name: 'Tampered Name' },
    branchNames,
    { id: 'USR-SL-001', role: 'SALES' }
  );
  assert(!salesEdit.success, 'SALES role must be blocked from updating account settings');

  const salesMsSrc = readSrc('src/app/sales/sales-money-screen.tsx');
  assert(!salesMsSrc.includes('Create Money Service Account'), 'Sales screen must never contain account creation form');

  return `SALES role blocked from account creation and modification at both service & UI layers.`;
});

runCase('K', 'Receipt scanner draft handoff works (never auto-posts & never invents Service Charge)', () => {
  const draft = moneyServiceDraftService.createDraftFromScan(
    {
      scanId: 'SCAN-MS-001',
      capturedAt: new Date().toISOString(),
      detectedProvider: 'Easypaisa',
      providerConfidence: 95,
      officialReference: 'TRX-SCAN-778899',
      referenceConfidence: 96,
      transactionDate: '2026-12-09',
      dateConfidence: 94,
      transactionTime: '14:05',
      timeConfidence: 90,
      amount: 5000,
      amountConfidence: 98,
      senderMobile: '03007778899',
      senderMobileConfidence: 92,
      direction: 'OUTBOUND',
      directionConfidence: 90,
      transactionStatus: 'COMPLETED',
      statusConfidence: 95,
      transactionTypeSuggestion: 'SEND_MONEY',
      typeConfidence: 94,
      rawExtractedText: 'Easypaisa Rs 5,000 ID: TRX-SCAN-778899',
      warnings: [],
    },
    { branchId: 'BR-001', sourceAccountId: easypaisaBr1Id }
  );

  // Must NOT auto-post & feeAmount MUST be undefined
  assert(draft.status === 'EXTRACTED', `Expected EXTRACTED draft status, got ${draft.status}`);
  assert(draft.feeAmount === undefined, 'AI scanner must NEVER invent Service Charge (feeAmount must be undefined)');
  assert(
    !moneyServiceMockService.getTransactionByReference('Easypaisa', 'TRX-SCAN-778899'),
    'Scanner draft creation must NOT auto-post transaction'
  );

  // Unverified OCR draft cannot be posted directly
  const unverifiedAttempt = moneyServiceDraftService.postVerifiedDraft({
    draftId: draft.id,
    actorUserId: 'USR-SL-001',
    branchId: 'BR-001',
    shiftId: shiftBr1Id,
    counterId: 'CTR-01',
    counterName: 'Counter 1',
    sourceAccountId: easypaisaBr1Id,
    cashAccountId: cashBr1Id,
    manualServiceCharge: 75,
  });
  assert(!unverifiedAttempt.success, 'Unverified OCR draft must be blocked from direct posting');

  // Operator verifies and adds manual Service Charge = Rs 75, then posts
  moneyServiceDraftService.verifyDraft(draft.id, {
    sourceAccountId: easypaisaBr1Id,
    serviceAmount: 5000,
    feeAmount: 75,
    officialReference: 'TRX-SCAN-778899',
    customerMobile: '03007778899',
  });
  const posted = moneyServiceDraftService.postVerifiedDraft({
    draftId: draft.id,
    actorUserId: 'USR-SL-001',
    branchId: 'BR-001',
    shiftId: shiftBr1Id,
    counterId: 'CTR-01',
    counterName: 'Counter 1',
    sourceAccountId: easypaisaBr1Id,
    cashAccountId: cashBr1Id,
    manualServiceCharge: 75,
  });
  assert(posted.success && posted.transaction, posted.error || 'Scanned draft failed to post after human verification');
  assert(posted.transaction.feeAmount === 75, 'Expected verified fee Rs 75');

  return `Scan created EXTRACTED draft (feeAmount=undefined, 0 auto-post) and posted after human fee confirmation.`;
});

runCase('L', 'Account History running balance & Reports reconcile (Opening + In - Out = Closing)', () => {
  // Easypaisa BR-001 ledger:
  // Opening: +120,000
  // Cash Out: +10,000 -> 130,000
  // Send Money 1: -25,000 -> 105,000
  // Scanned Send Money: -5,000 -> 100,000
  const recon = accountLedgerMockService.reconcileAccount(easypaisaBr1Id);
  const acc = paymentAccountMockService.getAccountById(easypaisaBr1Id)!;

  assert(recon.openingBalance === 120000, `Expected openingBalance 120000, got ${recon.openingBalance}`);
  assert(recon.totalMoneyIn === 10000, `Expected totalMoneyIn 10000, got ${recon.totalMoneyIn}`);
  assert(recon.totalMoneyOut === 30000, `Expected totalMoneyOut 30000, got ${recon.totalMoneyOut}`);
  assert(
    recon.openingBalance + recon.totalMoneyIn - recon.totalMoneyOut === 100000,
    'Opening + In - Out mismatch'
  );
  assert(
    recon.ledgerClosingBalance === acc.currentBalance && acc.currentBalance === 100000,
    `Ledger closing (${recon.ledgerClosingBalance}) != currentBalance (${acc.currentBalance})`
  );

  // Check chronological running balances on ledger entries
  const entriesDesc = accountLedgerMockService.getEntriesForAccount(easypaisaBr1Id);
  assert(entriesDesc.length === 4, `Expected 4 ledger entries on Easypaisa, got ${entriesDesc.length}`);
  assert(entriesDesc[0].balanceAfter === 100000, `Latest entry balanceAfter expected 100000, got ${entriesDesc[0].balanceAfter}`);

  // Verify AccountReportService snapshot matches canonical balance
  const acctItems = accountReportService.getAccountReconciliationItems(
    'BR-001',
    reportDateRangeService.getDateRange('CUSTOM', '2026-01-01', '2026-12-31')
  );
  const epReportRow = acctItems.find((r) => r.accountId === easypaisaBr1Id);
  assert(
    epReportRow &&
      epReportRow.expectedClosing === 100000 &&
      epReportRow.actualClosing === 100000 &&
      epReportRow.variance === 0,
    `Account report mismatch: expected=${epReportRow?.expectedClosing}, actual=${epReportRow?.actualClosing}, variance=${epReportRow?.variance}`
  );

  return `Opening 120k + In 10k - Out 30k = Closing 100k === Account Detail === Account Report (variance 0).`;
});

console.log('\n---------------------------------------------------------------------');
console.log(`FINAL RESULT: ${passed} passed, ${failed} failed (Total ${passed + failed})`);
console.log('---------------------------------------------------------------------\n');

if (failed > 0) {
  process.exit(1);
}
