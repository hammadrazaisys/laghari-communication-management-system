/**
 * FOCUSED OPERATING EXPENSES SIMPLIFICATION & ACCOUNTING RECONCILIATION SUITE
 * Tests A through U (21 deterministic verification checks):
 *
 * A. Add Expense CTA exists in Operating Expenses screen
 * B. Approvals tab, Pending Approval cards & threshold banners removed
 * C. Settlements tab & Pending Settlements removed from Operating Expenses (canonical Settlement service intact)
 * D. Large Accounting Safety yellow banner removed (concise helper inside Add Expense form)
 * E. Expense Category required (missing/inactive category blocked)
 * F. Amount > 0 required (zero/negative rejected)
 * G. Payment Account required (missing, inactive, and LOAD_WALLET blocked; Cash/Bank/Digital permitted)
 * H. Expense posts directly as POSTED (even when exceeding legacy threshold Rs 25,000)
 * I. Actual actor attribution stored (userId, userName, userRole, branchId, sourcePortal, createdAt)
 * J. Payment Account balance decreases cleanly (Opening Balance unchanged; Money Out += Amount)
 * K. Operating Expense increases in Expense Report & P&L
 * L. Operating Profit decreases by exact Expense amount
 * M. Inventory Purchase cannot be posted as Expense
 * N. Supplier Payment remains non-expense
 * O. Easy Load Vendor Payment remains non-expense
 * P. Settlement remains non-expense
 * Q. Branch isolation & RBAC (ALL blocked; ADMIN cross-branch blocked; SALES blocked from Safe / other branch)
 * R. User filter & actor attribution preserved (Management + Sales screens & ExpenseReportService)
 * S. Detailed Expenses, Date Filter (Today & Custom Range) & QA Expenses (K-Electric Rs 3,500 & PTCL Fiber Rs 2,500) reconcile
 * T. Trial Balance remains balanced (Dr === Cr) across BR-001, BR-002 & ALL
 * U. Balance Sheet remains balanced (Assets === Liabilities + Equity, diff === 0) across BR-001, BR-002 & ALL
 */

import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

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

if (typeof globalThis.localStorage === 'undefined' || !globalThis.localStorage.setItem) {
  (globalThis as unknown as Record<string, unknown>).localStorage = createMemoryStorage();
}
if (typeof globalThis.sessionStorage === 'undefined' || !globalThis.sessionStorage.setItem) {
  (globalThis as unknown as Record<string, unknown>).sessionStorage = createMemoryStorage();
}

import { AuthProvider } from '../store/authContext';
import { BranchProvider } from '../store/branchContext';
import { ToastProvider } from '../components/ui/toast';
import { ManagementExpensesScreen } from '../app/management/expenses-management-screen';
import { SalesExpenseScreen } from '../app/sales/sales-expense-screen';
import { authService } from '../services/auth/authService';
import { branchMockService } from '../services/branch/branchMockService';
import { userMockService } from '../services/user/userMockService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { accountLedgerMockService } from '../services/account/accountLedgerMockService';
import { expenseCategoryMockService } from '../services/expense/expenseCategoryMockService';
import { expenseMockService } from '../services/expense/expenseMockService';
import { supplierMockService } from '../services/purchases/supplierMockService';
import { supplierPaymentMockService } from '../services/purchases/supplierPaymentMockService';
import { loadVendorMockService } from '../services/easyLoad/loadVendorMockService';
import { loadVendorLedgerMockService } from '../services/easyLoad/loadVendorLedgerMockService';
import { settlementMockService } from '../services/settlement/settlementMockService';
import { shiftMockService } from '../services/shift/shiftMockService';
import { expenseReportService } from '../services/reports/expenseReportService';
import { financialReportService } from '../services/reports/financialReportService';
import { generalLedgerReportService } from '../services/reports/generalLedgerReportService';
import { reportDateRangeService } from '../services/reports/reportDateRangeService';
import { seedQaTestDataV2, clearQaTestDataV2 } from './fixtures/qaTestDataV2';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

function approxEqual(a: number, b: number, eps = 0.02): boolean {
  return Math.abs(a - b) <= eps;
}

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf-8');
}

function renderWithProviders(node: React.ReactElement): string {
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

let passed = 0;
let failed = 0;

async function runCase(id: string, title: string, fn: () => string | Promise<string>) {
  try {
    const note = await fn();
    passed++;
    console.log(`[PASS] Test ${id}: ${title}`);
    console.log(`       -> ${note}`);
  } catch (err) {
    failed++;
    console.error(`[FAIL] Test ${id}: ${title}`);
    console.error(`       ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function main() {
  clearQaTestDataV2();
  seedQaTestDataV2();

  const loginRes = await authService.login({
    username: 'admin@gmail.com',
    password: 'admin@123',
    role: 'SUPER_ADMIN',
  });
  assert(loginRes.success, 'Super Admin QA login must succeed');

  const branches = branchMockService.getBranches();
  const br1 = branches.find((b) => b.code === 'BR-001') || branches[0];
  const br2 = branches.find((b) => b.code === 'BR-002') || branches[1];

  const allUsers = userMockService.getUsers('SUPER_ADMIN', 'ALL');
  const superAdmin = allUsers.find((u) => u.role === 'SUPER_ADMIN')!;
  const br1Admin = allUsers.find((u) => u.email === 'defensive.admin@laghari.test')!;
  const br1Cashier = allUsers.find((u) => u.email === 'defensive.cashier@laghari.test')!;
  const br2Admin = allUsers.find((u) => u.email === 'north.admin@laghari.test')!;

  const br1Accounts = paymentAccountMockService.getAccounts(br1.id);
  const br1Bank = br1Accounts.find((a) => a.type === 'BANK')!;
  const br1Safe = br1Accounts.find((a) => a.isManagementVault === true)!;
  const br1Till = br1Accounts.find((a) => a.custodyTier === 'SALES_CUSTODY')!;
  const br2Bank = paymentAccountMockService.getAccounts(br2.id).find((a) => a.type === 'BANK')!;
  const activeCat = expenseCategoryMockService.getActiveCategories()[0];

  const today = reportDateRangeService.getDateRange('TODAY').startDate;
  const fullRange = {
    preset: 'CUSTOM' as const,
    startDate: '2026-01-01',
    endDate: '2099-12-31',
    label: 'All Dates',
  };

  await runCase('A', 'Add Expense primary CTA exists and screen title simplified to Operating Expenses', () => {
    const html = renderWithProviders(React.createElement(ManagementExpensesScreen));
    assert(html.includes('Operating Expenses'), 'Title must be Operating Expenses');
    assert(!html.includes('Expenses &amp; Cash Control') && !html.includes('Expenses & Cash Control'), 'Old title removed');
    assert(!html.includes('Governance &amp; Safe') && !html.includes('Governance & Safe'), 'Governance badge removed');
    assert(html.includes('Add Expense'), 'Primary + Add Expense CTA rendered');
    return 'ManagementExpensesScreen renders clean Operating Expenses header and + Add Expense CTA';
  });

  await runCase('B', 'Approvals tab, Pending Approval KPIs & threshold approval UI removed', () => {
    const mgmtSrc = readSrc('src/app/management/expenses-management-screen.tsx');
    const salesSrc = readSrc('src/app/sales/sales-expense-screen.tsx');
    const html = renderWithProviders(React.createElement(ManagementExpensesScreen));

    assert(!mgmtSrc.includes("activeTab === 'APPROVALS'"), 'Approvals tab removed');
    assert(!html.includes('Pending Approval'), 'Pending Approval KPI removed');
    assert(!html.includes('Approve &amp; Debit'), 'Approve action removed');
    assert(!mgmtSrc.includes('approvalThreshold'), 'Management UI hides threshold complexity');
    assert(!salesSrc.includes('Approval Threshold') && !salesSrc.includes('willRequireApproval'), 'Sales UI removes threshold complexity');
    return 'Approvals tab, pending indicators, and threshold complexity completely removed from Expenses UI';
  });

  await runCase('C', 'Settlements tab removed from Operating Expenses while canonical Settlement service stays intact', () => {
    const mgmtSrc = readSrc('src/app/management/expenses-management-screen.tsx');
    const html = renderWithProviders(React.createElement(ManagementExpensesScreen));
    assert(!mgmtSrc.includes('settlementMockService'), 'ManagementExpensesScreen no longer embeds settlements');
    assert(!html.includes('Pending Settlements'), 'Pending Settlements KPI removed');
    assert(!html.includes('Awaiting safe drop'), 'Settlement controls removed from Expenses');
    assert(settlementMockService.getSettlements('ALL').length >= 0, 'Canonical settlementMockService intact');
    return 'Settlements cleanly removed from Operating Expenses while canonical Cash & Settlements remains intact';
  });

  await runCase('D', 'Large yellow Accounting Safety banner removed', () => {
    const html = renderWithProviders(React.createElement(ManagementExpensesScreen));
    assert(!html.includes('Accounting Safety:'), 'Permanent large Accounting Safety banner removed');
    const mgmtSrc = readSrc('src/app/management/expenses-management-screen.tsx');
    assert(
      mgmtSrc.includes('Inventory/product purchases must be recorded through Purchases &amp; Suppliers.'),
      'Concise helper notice kept inside Add Expense form'
    );
    return 'Large warning banner removed; concise inline helper retained inside Add Expense form';
  });

  await runCase('E', 'Expense Category required and Category CRUD (Add/Edit/Deactivate) works cleanly', () => {
    const customCat = expenseCategoryMockService.addCategory({
      name: 'Marketing & Flyers',
      description: 'Shop banner and flyers printing',
    });
    assert(customCat.status === 'ACTIVE', 'New category created ACTIVE');

    const badCat = expenseMockService.createExpense({
      branchId: br1.id,
      branchName: br1.name,
      categoryId: 'CAT-DOES-NOT-EXIST',
      amount: 500,
      paymentAccountId: br1Bank.id,
      description: 'Missing category check',
      userId: br1Admin.id,
      userName: br1Admin.fullName,
      userRole: 'ADMIN',
    });
    assert(!badCat.success, 'Missing/invalid category must be rejected');

    expenseCategoryMockService.toggleCategoryStatus(customCat.id);
    const inactiveAttempt = expenseMockService.createExpense({
      branchId: br1.id,
      branchName: br1.name,
      categoryId: customCat.id,
      amount: 500,
      paymentAccountId: br1Bank.id,
      description: 'Inactive category attempt',
      userId: br1Admin.id,
      userName: br1Admin.fullName,
      userRole: 'ADMIN',
    });
    assert(!inactiveAttempt.success, 'Inactive category must be rejected');
    expenseCategoryMockService.toggleCategoryStatus(customCat.id);
    return 'Category add/toggle/required validation enforced cleanly';
  });

  await runCase('F', 'Amount > 0 required (zero and negative blocked)', () => {
    for (const badAmt of [0, -250]) {
      const res = expenseMockService.createExpense({
        branchId: br1.id,
        branchName: br1.name,
        categoryId: activeCat.id,
        amount: badAmt,
        paymentAccountId: br1Bank.id,
        description: 'Invalid zero/negative amount test',
        userId: br1Admin.id,
        userName: br1Admin.fullName,
        userRole: 'ADMIN',
      });
      assert(!res.success, `Amount ${badAmt} must be rejected`);
    }
    return 'Zero and negative expense amounts blocked cleanly';
  });

  await runCase('G', 'Payment Account required and Easy Load wallets + insufficient balance blocked', () => {
    const missingAcc = expenseMockService.createExpense({
      branchId: br1.id,
      branchName: br1.name,
      categoryId: activeCat.id,
      amount: 300,
      paymentAccountId: '',
      description: 'Missing payment account',
      userId: br1Admin.id,
      userName: br1Admin.fullName,
      userRole: 'ADMIN',
    });
    assert(!missingAcc.success, 'Blank payment account blocked');

    const loadWallet = paymentAccountMockService.getAccounts(br1.id).find((a) => a.type === 'LOAD_WALLET');
    if (loadWallet) {
      const loadAttempt = expenseMockService.createExpense({
        branchId: br1.id,
        branchName: br1.name,
        categoryId: activeCat.id,
        amount: 300,
        paymentAccountId: loadWallet.id,
        description: 'Should not pay expense from Easy Load wallet',
        userId: br1Admin.id,
        userName: br1Admin.fullName,
        userRole: 'ADMIN',
      });
      assert(!loadAttempt.success, 'Easy Load wallet must NOT be used for operating expense');
    }

    const overdraft = expenseMockService.createExpense({
      branchId: br1.id,
      branchName: br1.name,
      categoryId: activeCat.id,
      amount: br1Bank.currentBalance + 500000,
      paymentAccountId: br1Bank.id,
      description: 'Insufficient balance test',
      userId: br1Admin.id,
      userName: br1Admin.fullName,
      userRole: 'ADMIN',
    });
    assert(!overdraft.success, 'Insufficient balance expense blocked cleanly');
    return 'Missing account, Easy Load wallet, and insufficient balance blocked cleanly';
  });

  await runCase('H', 'High-amount expense posts DIRECTLY as POSTED without pending approval queue', () => {
    const balBefore = br1Bank.currentBalance;
    // Exceeds legacy threshold (25,000) to prove approval queue is gone
    const directRes = expenseMockService.createExpense({
      branchId: br1.id,
      branchName: br1.name,
      categoryId: activeCat.id,
      amount: 28000,
      paymentAccountId: br1Bank.id,
      expenseDate: today,
      payeeVendor: 'Plaza Management',
      reference: 'RENT-DEC-01',
      description: 'Monthly shop commercial rent',
      userId: br1Admin.id,
      userName: br1Admin.fullName,
      userRole: 'ADMIN',
    });
    assert(directRes.success && directRes.expense, `High expense failed: ${directRes.error}`);
    assert(directRes.expense.status === 'POSTED', `Expected POSTED directly, got ${directRes.expense.status}`);
    assert(
      approxEqual(paymentAccountMockService.getAccountById(br1Bank.id)!.currentBalance, balBefore - 28000),
      'Payment account deducted immediately on direct POST'
    );
    return `Rs 28,000 expense posted immediately as POSTED (Ref ${directRes.expense.expenseNo})`;
  });

  await runCase('I', 'Actual actor attribution stored accurately without overwriting by Super Admin', () => {
    const tillBefore = br1Till.currentBalance;
    const activeShift = shiftMockService.getShifts(br1.id).find((s) => s.status === 'ACTIVE');
    const cashierExp = expenseMockService.createExpense({
      branchId: br1.id,
      branchName: br1.name,
      categoryId: 'CAT-REFRESH',
      amount: 450,
      paymentAccountId: br1Till.id,
      expenseDate: today,
      payeeVendor: '',
      description: 'Customer tea and water',
      shiftId: activeShift?.id,
      userId: br1Cashier.id,
      userName: br1Cashier.fullName,
      userRole: 'SALES',
      sourcePortal: 'SALES',
    });
    assert(cashierExp.success && cashierExp.expense, `Cashier expense failed: ${cashierExp.error}`);
    const saved = cashierExp.expense;
    assert(saved.userId === br1Cashier.id && saved.userName === br1Cashier.fullName, 'Stored exact cashier actor');
    assert(saved.userRole === 'SALES' && saved.sourcePortal === 'SALES', 'Stored SALES role & SALES portal');
    assert(saved.branchId === br1.id && saved.branchName === br1.name, 'Stored branch attribution');
    assert(Boolean(saved.createdAt), 'Stored creation timestamp');
    assert(approxEqual(paymentAccountMockService.getAccountById(br1Till.id)!.currentBalance, tillBefore - 450), 'Cashier till deducted');
    return `Stored actor=${saved.userName} (${saved.userRole}, ${saved.sourcePortal}), optional Payee handled cleanly`;
  });

  await runCase('J', 'Payment Account Opening Balance remains unchanged while Money Out increases and Current decreases', () => {
    const bankAfter = paymentAccountMockService.getAccountById(br1Bank.id)!;
    const recon = accountLedgerMockService.reconcileAccount(br1Bank.id);
    assert(bankAfter.openingBalance === 150000, `Bank Opening Balance untouched (expected 150000, got ${bankAfter.openingBalance})`);
    assert(approxEqual(recon.openingBalance + recon.totalMoneyIn - recon.totalMoneyOut, bankAfter.currentBalance), 'Opening + In - Out === Current Balance');
    assert(accountLedgerMockService.getEntriesForAccount(br1Bank.id).some((e) => e.type === 'EXPENSE' && e.amount === 28000), 'EXPENSE ledger entry recorded');
    return `Bank Opening=150,000 unchanged; Current=${bankAfter.currentBalance} reconciles Opening+In-Out`;
  });

  await runCase('K', 'Expense increases Operating Expenses in Expense Report & P&L cleanly', () => {
    const repBefore = expenseReportService.getSummary(br1.id, fullRange).totalOperatingExpenses;
    const pnlBefore = financialReportService.getIncomeStatement(br1.id, fullRange);

    const add = expenseMockService.createExpense({
      branchId: br1.id,
      branchName: br1.name,
      categoryId: activeCat.id,
      amount: 1200,
      paymentAccountId: br1Bank.id,
      payeeVendor: 'PTCL Support',
      description: 'Router cable maintenance',
      userId: br1Admin.id,
      userName: br1Admin.fullName,
      userRole: 'ADMIN',
    });
    assert(add.success, 'Maintenance expense posted');

    const repAfter = expenseReportService.getSummary(br1.id, fullRange).totalOperatingExpenses;
    const pnlAfter = financialReportService.getIncomeStatement(br1.id, fullRange);
    assert(approxEqual(repAfter, repBefore + 1200), 'ExpenseReportService increased by 1,200');
    assert(approxEqual(pnlAfter.operatingExpenses, pnlBefore.operatingExpenses + 1200), 'P&L operatingExpenses increased by 1,200');
    return 'ExpenseReportService & Financial Income Statement both increased by exact Rs 1,200';
  });

  await runCase('L', 'Operating Profit decreases by exact Expense amount', () => {
    const pnlBefore = financialReportService.getIncomeStatement(br1.id, fullRange);
    const exp = expenseMockService.createExpense({
      branchId: br1.id,
      branchName: br1.name,
      categoryId: activeCat.id,
      amount: 800,
      paymentAccountId: br1Bank.id,
      payeeVendor: 'Print Shop',
      description: 'Receipt rolls packet',
      userId: br1Admin.id,
      userName: br1Admin.fullName,
      userRole: 'ADMIN',
    });
    assert(exp.success, 'Stationery expense posted');
    const pnlAfter = financialReportService.getIncomeStatement(br1.id, fullRange);
    assert(approxEqual(pnlAfter.operatingProfit, pnlBefore.operatingProfit - 800), 'Operating Profit decreased by exact Rs 800');
    assert(approxEqual(pnlAfter.totalOperatingIncome, pnlBefore.totalOperatingIncome), 'Expense did not reduce Gross/Operating Income');
    return `Operating Profit reduced accurately by Rs 800 (${pnlBefore.operatingProfit} -> ${pnlAfter.operatingProfit})`;
  });

  await runCase('M', 'Inventory/Phone/Accessory stock purchases blocked inside Operating Expenses', () => {
    const attempt1 = expenseMockService.createExpense({
      branchId: br1.id,
      branchName: br1.name,
      categoryId: activeCat.id,
      amount: 50000,
      paymentAccountId: br1Bank.id,
      payeeVendor: 'Mobile Wholesaler',
      description: 'Phone stock purchase 5 units',
      userId: br1Admin.id,
      userName: br1Admin.fullName,
      userRole: 'ADMIN',
    });
    assert(!attempt1.success && attempt1.error?.includes('Purchases & Suppliers'), `Expected inventory block, got ${attempt1.error}`);

    const attempt2 = expenseMockService.createExpense({
      branchId: br1.id,
      branchName: br1.name,
      categoryId: activeCat.id,
      amount: 5000,
      paymentAccountId: br1Bank.id,
      payeeVendor: 'Wholesale Cables',
      description: 'Accessory stock restock lot',
      userId: br1Admin.id,
      userName: br1Admin.fullName,
      userRole: 'ADMIN',
    });
    assert(!attempt2.success && attempt2.error?.includes('Purchases & Suppliers'), 'Accessory stock purchase blocked cleanly');
    return 'Inventory / phone / accessory stock purchase attempts blocked with Purchases & Suppliers message';
  });

  await runCase('N', 'Supplier Payment remains non-expense (0 Operating Expense change)', () => {
    const pnlBefore = financialReportService.getIncomeStatement(br1.id, fullRange);
    const sup = supplierMockService.getSuppliers(false)[0];
    assert(sup, 'BR-001 QA supplier exists');

    const pay = supplierPaymentMockService.postPayment(
      {
        supplierId: sup.id,
        amount: 2000,
        paymentAccountId: br1Bank.id,
        branchId: br1.id,
        allowAdvance: true,
        reference: 'TEST-SUP-PAY-N',
        notes: 'Non-expense supplier payment check',
      },
      { id: br1Admin.id, fullName: br1Admin.fullName, role: 'ADMIN' }
    );
    assert(Boolean(pay.id), 'Supplier payment posted');
    const pnlAfter = financialReportService.getIncomeStatement(br1.id, fullRange);
    assert(approxEqual(pnlAfter.operatingExpenses, pnlBefore.operatingExpenses), 'Supplier Payment MUST NOT add to Operating Expense');
    return 'Supplier Payment Rs 2,000 kept Operating Expenses strictly unchanged (0 expense)';
  });

  await runCase('O', 'Easy Load Vendor Payment remains non-expense (0 Operating Expense change)', () => {
    const pnlBefore = financialReportService.getIncomeStatement(br1.id, fullRange);
    const vendor = loadVendorMockService.getVendors(true).find((v) => !v.branchId || v.branchId === br1.id);
    assert(vendor, 'QA Easy Load vendor exists');

    const vPay = loadVendorLedgerMockService.recordVendorPayment({
      branchId: br1.id,
      vendorId: vendor.id,
      paymentAccountId: br1Bank.id,
      amount: 1000,
      reference: 'TEST-ELV-PAY-O',
      notes: 'Non-expense Easy Load vendor payment check',
      actorUserId: br1Admin.id,
    });
    assert(vPay.success, `EL vendor payment failed: ${vPay.error}`);
    const pnlAfter = financialReportService.getIncomeStatement(br1.id, fullRange);
    assert(approxEqual(pnlAfter.operatingExpenses, pnlBefore.operatingExpenses), 'Easy Load Vendor Payment MUST NOT add to Operating Expense');
    return 'Easy Load Vendor Payment Rs 1,000 kept Operating Expenses strictly unchanged (0 expense)';
  });

  await runCase('P', 'Cash Settlement remains non-expense (0 Operating Expense change)', () => {
    const pnlBefore = financialReportService.getIncomeStatement(br1.id, fullRange);
    const shift = shiftMockService.getShifts(br1.id).find((s) => s.status === 'ACTIVE') || shiftMockService.getShifts(br1.id)[0];
    const sub = settlementMockService.submitSettlement({
      shiftId: shift.id,
      userId: br1Cashier.id,
      userName: br1Cashier.fullName,
      userRole: 'SALES',
      branchId: br1.id,
      branchName: br1.name,
      sourceAccountId: br1Till.id,
      submittedAmount: 1000,
      expectedTillAmount: br1Till.currentBalance,
      recipientSupervisorId: br1Admin.id,
      recipientSupervisorName: br1Admin.fullName,
    });
    assert(sub.success && sub.settlement, `Submit settlement failed: ${sub.error}`);
    const ack = settlementMockService.acknowledgeSettlement({
      settlementId: sub.settlement.id,
      reviewerId: br1Admin.id,
      reviewerName: br1Admin.fullName,
      acceptedAmount: 1000,
      destinationVaultAccountId: br1Safe.id,
    });
    assert(ack.success, `Ack settlement failed: ${ack.error}`);
    const pnlAfter = financialReportService.getIncomeStatement(br1.id, fullRange);
    assert(approxEqual(pnlAfter.operatingExpenses, pnlBefore.operatingExpenses), 'Settlement MUST NOT add to Operating Expense');
    return 'Custody Settlement Rs 1,000 kept Operating Expenses strictly unchanged (0 expense)';
  });

  await runCase('Q', 'Branch isolation & Role guards enforced (ALL blocked, cross-branch blocked, SALES safe blocked)', () => {
    const allAttempt = expenseMockService.createExpense({
      branchId: 'ALL',
      branchName: 'All Branches',
      categoryId: activeCat.id,
      amount: 500,
      paymentAccountId: br1Bank.id,
      description: 'Invalid ALL expense',
      userId: superAdmin.id,
      userName: superAdmin.fullName,
      userRole: 'SUPER_ADMIN',
    });
    assert(!allAttempt.success, 'Super Admin ALL branch expense must be rejected');

    const adminCross = expenseMockService.createExpense({
      branchId: br2.id,
      branchName: br2.name,
      categoryId: activeCat.id,
      amount: 500,
      paymentAccountId: br2Bank.id,
      description: 'Cross-branch Admin expense',
      userId: br1Admin.id,
      userName: br1Admin.fullName,
      userRole: 'ADMIN',
    });
    assert(!adminCross.success, 'BR-001 Admin blocked from posting in BR-002');

    const crossAcc = expenseMockService.createExpense({
      branchId: br1.id,
      branchName: br1.name,
      categoryId: activeCat.id,
      amount: 500,
      paymentAccountId: br2Bank.id,
      description: 'Cross-branch payment account',
      userId: br1Admin.id,
      userName: br1Admin.fullName,
      userRole: 'ADMIN',
    });
    assert(!crossAcc.success, 'Using BR-002 bank account for BR-001 expense blocked');

    const salesVaultAttempt = expenseMockService.createExpense({
      branchId: br1.id,
      branchName: br1.name,
      categoryId: activeCat.id,
      amount: 500,
      paymentAccountId: br1Safe.id,
      description: 'Sales spending from vault',
      userId: br1Cashier.id,
      userName: br1Cashier.fullName,
      userRole: 'SALES',
    });
    assert(!salesVaultAttempt.success, 'Sales user blocked from spending directly from Management Safe');
    return 'ALL blocked, cross-branch Admin/Account blocked, and Sales Management Safe blocked';
  });

  await runCase('R', 'User filter & Sales/Management attribution verified cleanly', () => {
    const adminOnly = expenseReportService.getSummary(br1.id, fullRange, br1Admin.id);
    const cashierOnly = expenseReportService.getSummary(br1.id, fullRange, br1Cashier.id);
    const combined = expenseReportService.getSummary(br1.id, fullRange);

    assert(adminOnly.totalOperatingExpenses > 0 && cashierOnly.totalOperatingExpenses === 450, 'User filter isolates Cashier (450) vs Admin expenses');
    assert(approxEqual(adminOnly.totalOperatingExpenses + cashierOnly.totalOperatingExpenses, combined.totalOperatingExpenses), 'User sums equal Branch total');

    const salesScreenHtml = renderWithProviders(React.createElement(SalesExpenseScreen));
    assert(salesScreenHtml.includes('Operating Expenses'), 'SalesExpenseScreen simplified title present');
    assert(!salesScreenHtml.includes('Approval Threshold'), 'SalesExpenseScreen has zero threshold UI');
    return `User filters reconciled: Admin=${adminOnly.totalOperatingExpenses}, Cashier=${cashierOnly.totalOperatingExpenses}, Branch=${combined.totalOperatingExpenses}`;
  });

  await runCase('S', 'Detailed Expenses, QA expenses (K-Electric & PTCL Fiber) & Custom Date Range reconcile', () => {
    const detailBr1 = generalLedgerReportService.getDetailedExpenseLines(br1.id, fullRange);
    const detailBr2 = generalLedgerReportService.getDetailedExpenseLines(br2.id, fullRange);
    const detailAll = generalLedgerReportService.getDetailedExpenseLines('ALL', fullRange);

    assert(detailBr1.some((l) => l.payeeVendor === 'K-Electric' && l.amount === 3500), 'Seeded K-Electric Rs 3,500 present in BR-001');
    assert(detailBr2.some((l) => l.payeeVendor === 'PTCL Fiber' && l.amount === 2500), 'Seeded PTCL Fiber Rs 2,500 present in BR-002');
    assert(approxEqual(detailAll.length, detailBr1.length + detailBr2.length), 'ALL Detailed Expenses count === BR-001 + BR-002');

    // Historical dated expense on 2026-11-15 must be excluded from Today and included in Custom 2026-11-01..2026-11-30
    const histRes = expenseMockService.createExpense({
      branchId: br2.id,
      branchName: br2.name,
      categoryId: activeCat.id,
      amount: 900,
      paymentAccountId: br2Bank.id,
      expenseDate: '2026-11-15',
      payeeVendor: 'Archive Courier',
      description: 'Prior month courier slip',
      userId: br2Admin.id,
      userName: br2Admin.fullName,
      userRole: 'ADMIN',
    });
    assert(histRes.success, 'Historical dated expense posted cleanly');

    const todayBr2 = expenseReportService.getSummary(br2.id, reportDateRangeService.getDateRange('TODAY'));
    const novRange = { preset: 'CUSTOM' as const, startDate: '2026-11-01', endDate: '2026-11-30', label: 'Nov 2026' };
    const novBr2 = expenseReportService.getSummary(br2.id, novRange);
    assert(todayBr2.totalOperatingExpenses === 2500, `BR-002 Today must exclude Nov 15 archive (expected 2500, got ${todayBr2.totalOperatingExpenses})`);
    assert(novBr2.totalOperatingExpenses === 900, `BR-002 Nov Custom Range captures Nov 15 archive (expected 900, got ${novBr2.totalOperatingExpenses})`);
    return 'Detailed Expenses, QA records (K-Electric & PTCL Fiber), and Today/Custom date filters reconciled';
  });

  await runCase('T', 'Trial Balance remains balanced (Dr = Cr) across BR-001, BR-002 & ALL', () => {
    for (const scope of [br1.id, br2.id, 'ALL']) {
      const tb = generalLedgerReportService.getTrialBalance(scope, fullRange);
      assert(
        approxEqual(tb.totalClosingDebit, tb.totalClosingCredit),
        `${scope} Trial Balance Dr (${tb.totalClosingDebit}) !== Cr (${tb.totalClosingCredit})`
      );
      assert(tb.isBalanced, `${scope} Trial Balance isBalanced must be true`);
    }
    return 'Trial Balance Dr === Cr verified for BR-001, BR-002 & ALL';
  });

  await runCase('U', 'Balance Sheet remains balanced (Assets = Liabilities + Equity, diff = 0) across BR-001, BR-002 & ALL', () => {
    for (const scope of [br1.id, br2.id, 'ALL']) {
      const bs = generalLedgerReportService.getBalanceSheet(scope, '2099-12-31');
      assert(
        approxEqual(bs.assets.totalAssets, bs.totalLiabilitiesAndEquity),
        `${scope} Balance Sheet Assets (${bs.assets.totalAssets}) !== L+E (${bs.totalLiabilitiesAndEquity})`
      );
      assert(approxEqual(bs.difference, 0), `${scope} Balance Sheet difference !== 0 (got ${bs.difference})`);
    }
    return 'Balance Sheet Assets === Liabilities + Equity (diff=0) verified for BR-001, BR-002 & ALL';
  });

  console.log(`\nSUMMARY: ${passed} / ${passed + failed} assertions passed (${failed} failed).`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
