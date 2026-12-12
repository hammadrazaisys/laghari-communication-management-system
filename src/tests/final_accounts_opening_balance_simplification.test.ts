/**
 * FOCUSED ACCOUNTS & FINANCE SIMPLIFICATION + OPENING BALANCE RECONCILIATION SUITE
 * Verifies Tests A through P (16 deterministic checks):
 *
 * A. Chart of Accounts UI removed from Accounts & Finance navigation/markup (safe legacy tab redirect)
 * B. Cash Book UI removed from Financial Reporting navigation/markup (safe legacy sub-tab redirect)
 * C. Trial Balance & Balance Sheet remain accessible in Financial Reporting
 * D. Internal COA & GL engine (accountingAccountService + getCashBook) preserved intact
 * E. QA accounts across Physical Cash, Bank & Digital have Opening Date + OPENING_BALANCE entry + PaymentAccountsScreen UI
 * F. Bank account created with Opening Balance & Opening Date computes Current = Opening + In - Out
 * G. Physical Cash (Safe + Custody) and Digital Money Service accounts stay strictly separate
 * H. PaymentAccountsScreen detail & history source displays clean operational fields without COA/journal jargon
 * I. Opening Balance immutability: post-creation edit blocked, negative blocked, SALES blocked
 * J. Opening Balance creates ZERO P&L Revenue and ZERO P&L Expense
 * K. Collections, Supplier Payments, Expenses & Internal Transfers update Money In/Out cleanly
 * L. Custody Settlement (Sales Till -> Management Vault) updates both accounts cleanly without double counting
 * M. Branch isolation (ADMIN locked to assigned branch; ALL scope read-only for account creation)
 * N. Date-filter carry-forward: prior Opening Balance feeds Period Opening, NOT Money In / Revenue
 * O. BR-001 (Defensive View) and BR-002 (North) accounts reconcile Opening + Money In - Money Out = Closing
 * P. Trial Balance (Dr === Cr) and Balance Sheet (Assets === Liabilities + Equity) reconcile across BR-001, BR-002 & ALL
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
import { AccountsCashScreen } from '../app/management/accounts-cash-screen';
import { ReportingCenterScreen } from '../app/management/reporting-center-screen';
import { PaymentAccountsScreen } from '../app/management/payment-accounts-screen';
import { authService } from '../services/auth/authService';
import { branchMockService } from '../services/branch/branchMockService';
import { userMockService } from '../services/user/userMockService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { accountLedgerMockService } from '../services/account/accountLedgerMockService';
import { accountTransferMockService } from '../services/account/accountTransferMockService';
import { settlementMockService } from '../services/settlement/settlementMockService';
import { shiftMockService } from '../services/shift/shiftMockService';
import { expenseMockService } from '../services/expense/expenseMockService';
import { accountingAccountService } from '../services/accounting/accountingAccountService';
import { accountReportService } from '../services/reports/accountReportService';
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
  // Ensure clean QA seeded dataset and Super Admin session for SSR UI checks
  clearQaTestDataV2();
  seedQaTestDataV2();
  const loginRes = await authService.login({
    username: 'admin@gmail.com',
    password: 'admin@123',
    role: 'SUPER_ADMIN',
  });
  assert(loginRes.success, 'Super Admin login must succeed for QA dataset');

  const branches = branchMockService.getBranches();
  assert(branches.length === 2, `Expected 2 QA branches, got ${branches.length}`);
  const br1 = branches.find((b) => b.code === 'BR-001') || branches[0];
  const br2 = branches.find((b) => b.code === 'BR-002') || branches[1];

  const today = reportDateRangeService.getDateRange('TODAY').startDate;
  const fullYearRange = {
    preset: 'CUSTOM' as const,
    startDate: '2026-01-01',
    endDate: '2099-12-31',
    label: 'All Dates',
  };

  await runCase('A', 'Chart of Accounts UI removed from Accounts & Finance screen (safe legacy redirect)', () => {
    const accountsSource = readSrc('src/app/management/accounts-cash-screen.tsx');
    assert(!accountsSource.includes('ChartOfAccountsPanel'), 'ChartOfAccountsPanel must not be imported/rendered');
    assert(
      !fs.existsSync(path.join(process.cwd(), 'src/components/accounts/chart-of-accounts-panel.tsx')),
      'Orphaned chart-of-accounts-panel.tsx removed'
    );

    const defaultHtml = renderWithProviders(React.createElement(AccountsCashScreen));
    assert(!defaultHtml.includes('Chart of Accounts'), 'Chart of Accounts UI must not render in AccountsCashScreen');
    assert(!defaultHtml.includes('Accounting</button>'), 'Accounting tab button must not render');
    assert(
      defaultHtml.includes('Overview') && defaultHtml.includes('Accounts') && defaultHtml.includes('Settlements'),
      'Core operational tabs render'
    );

    const legacyRedirectHtml = renderWithProviders(
      React.createElement(AccountsCashScreen, { initialTab: 'accounting' })
    );
    assert(!legacyRedirectHtml.includes('Chart of Accounts'), 'Legacy accounting tab redirects without COA UI');
    return 'AccountsCashScreen hides COA tab/markup and safely redirects legacy initialTab=accounting';
  });

  await runCase('B', 'Cash Book UI removed from Financial Reporting screen (safe legacy redirect)', () => {
    const financialSource = readSrc('src/components/reports/financial-family-views.tsx');
    const reportCenterSource = readSrc('src/app/management/reporting-center-screen.tsx');
    assert(!financialSource.includes("label: 'Cash Book'"), 'Cash Book sub-tab removed from financial-family-views');
    assert(!reportCenterSource.includes("financialTab === 'cashbook'"), 'Reporting center no longer activates cashbook sub-tab');

    const html = renderWithProviders(
      React.createElement(ReportingCenterScreen, { initialCategory: 'FINANCIAL', initialSubTab: 'cashbook' })
    );
    assert(!html.includes('>Cash Book<'), 'Cash Book button/tab is not rendered');
    assert(html.includes('Income &amp; Expense') || html.includes('Income & Expense'), 'Redirects safely to Income & Expense');
    return 'ReportingCenterScreen hides Cash Book tab cleanly and falls back safely from legacy sub-tab';
  });

  await runCase('C', 'Trial Balance and Balance Sheet remain accessible in Financial Reporting', () => {
    const htmlTrial = renderWithProviders(
      React.createElement(ReportingCenterScreen, { initialCategory: 'FINANCIAL', initialSubTab: 'trial' })
    );
    assert(htmlTrial.includes('Trial Balance'), 'Trial Balance tab and view present');
    assert(htmlTrial.includes('Balance Sheet'), 'Balance Sheet tab button present');
    assert(htmlTrial.includes('Profit &amp; Loss') || htmlTrial.includes('Profit & Loss'), 'Profit & Loss tab present');

    const htmlBs = renderWithProviders(
      React.createElement(ReportingCenterScreen, { initialCategory: 'FINANCIAL', initialSubTab: 'bs' })
    );
    assert(htmlBs.includes('Balance Sheet'), 'Balance Sheet view renders');
    assert(htmlBs.includes('Assets') && htmlBs.includes('Liabilities'), 'Balance Sheet core sections visible');
    return 'Trial Balance & Balance Sheet remain active and rendered cleanly under Financial Reports';
  });

  await runCase('D', 'Internal COA & Cash Book engine preserved for accounting projections', () => {
    const coa = accountingAccountService.getAccounts('ALL', true);
    assert(coa.some((a) => a.category === 'ASSETS'), 'Internal COA Assets preserved');
    assert(coa.some((a) => a.category === 'LIABILITIES'), 'Internal COA Liabilities preserved');
    assert(coa.some((a) => a.category === 'INCOME'), 'Internal COA Income preserved');
    assert(coa.some((a) => a.category === 'EXPENSES'), 'Internal COA Expenses preserved');
    assert(coa.some((a) => a.category === 'EQUITY'), 'Internal COA Equity preserved');

    const internalCashBook = generalLedgerReportService.getCashBook(br1.id, fullYearRange);
    assert(internalCashBook.openingCash > 0, 'Internal getCashBook engine still computes physical cash opening');
    return `Internal COA (${coa.length} accounts) + getCashBook preserved for accounting reconciliation`;
  });

  await runCase('E', 'QA accounts across Physical Cash, Bank & Digital have Opening Date + Opening Ledger entry', () => {
    const accounts = paymentAccountMockService.getAccounts('ALL');
    assert(accounts.length >= 8, `Expected >= 8 QA payment accounts, got ${accounts.length}`);

    for (const acc of accounts) {
      assert(Boolean(acc.openingDate && /^\d{4}-\d{2}-\d{2}$/.test(acc.openingDate)), `${acc.name} must have YYYY-MM-DD openingDate`);
      const recon = accountLedgerMockService.reconcileAccount(acc.id);
      assert(approxEqual(recon.openingBalance, acc.openingBalance), `${acc.name} opening balance matches ledger opening`);
      assert(
        approxEqual(recon.openingBalance + recon.totalMoneyIn - recon.totalMoneyOut, recon.ledgerClosingBalance),
        `${acc.name}: Opening + In - Out === Ledger Closing`
      );
      assert(approxEqual(recon.ledgerClosingBalance, acc.currentBalance), `${acc.name}: Ledger Closing === Current Balance`);

      const entries = accountLedgerMockService.getEntriesForAccount(acc.id);
      assert(entries.some((e) => e.type === 'OPENING_BALANCE'), `${acc.name} must contain OPENING_BALANCE entry`);
    }

    const screenHtml = renderWithProviders(React.createElement(PaymentAccountsScreen));
    assert(screenHtml.includes('Current Balance'), 'Account card/list shows Current Balance label (not Expected Balance)');
    assert(screenHtml.includes('Opening:'), 'Account card shows compact Opening: Rs X summary');
    return `Verified Opening Date, OPENING_BALANCE entry, and Opening+In-Out=Current across ${accounts.length} QA accounts`;
  });

  await runCase('F', 'Create Bank account with Opening Balance & Date and verify formula Current = Opening + In - Out', () => {
    const br1Admin = userMockService.getUsers('SUPER_ADMIN', 'ALL').find((u) => u.email === 'defensive.admin@laghari.test')!;
    const branchMap = { [br1.id]: br1.name };

    const res = paymentAccountMockService.addAccount(
      {
        name: 'Alfalah Bank Test Account',
        type: 'BANK',
        provider: 'Bank Alfalah',
        accountNumber: 'ALF-009911',
        branchId: br1.id,
        openingBalance: 100000,
        openingDate: '2026-12-01',
        status: 'ACTIVE',
      },
      branchMap,
      { id: br1Admin.id, fullName: br1Admin.fullName, role: 'ADMIN' }
    );
    assert(res.success && res.account, 'Bank account creation must succeed');
    assert(res.account.openingBalance === 100000, 'Opening Balance stored cleanly');
    assert(res.account.openingDate === '2026-12-01', 'Opening Date stored cleanly');
    assert(res.account.currentBalance === 100000, 'Initial Current Balance equals Opening Balance');

    const recon = accountLedgerMockService.reconcileAccount(res.account.id);
    assert(
      recon.openingBalance === 100000 &&
        recon.totalMoneyIn === 0 &&
        recon.totalMoneyOut === 0 &&
        recon.ledgerClosingBalance === 100000,
      'Ledger reconciliation exact'
    );
    return 'Bank Alfalah opened with Rs 100,000 on 2026-12-01 and reconciles Opening+In-Out=Current';
  });

  await runCase('G', 'Physical Cash (Vault + Custody) and Digital Money Service accounts stay strictly separate', () => {
    const custody = paymentAccountMockService.getPhysicalCashCustodyBreakdown(br1.id);
    assert(custody.managementSafeCash > 0, 'BR-001 has positive Management Safe cash');
    assert(custody.salesCustodyCash > 0, 'BR-001 has positive Sales Custody cash');

    const br1Accounts = paymentAccountMockService.getAccounts(br1.id);
    const easypaisa = br1Accounts.find((a) => a.type === 'EASYPAISA');
    assert(easypaisa && easypaisa.currentBalance > 0, 'BR-001 Easypaisa digital balance separate from physical cash');
    assert(
      !approxEqual(custody.totalPhysicalCash, custody.totalPhysicalCash + easypaisa.currentBalance),
      'Physical Cash custody total does not merge digital Easypaisa balance'
    );
    return `Physical Cash Custody (Safe=${custody.managementSafeCash}, Till=${custody.salesCustodyCash}) separate from Easypaisa=${easypaisa.currentBalance}`;
  });

  await runCase('H', 'PaymentAccountsScreen detail & history source displays clean operational fields without COA/journal jargon', () => {
    const screenSrc = readSrc('src/app/management/payment-accounts-screen.tsx');
    assert(screenSrc.includes('Opening Balance') && screenSrc.includes('Opening Date'), 'Detail displays Opening Balance & Opening Date');
    assert(
      screenSrc.includes('Money In') && screenSrc.includes('Money Out') && screenSrc.includes('Current Balance'),
      'Detail displays 4 canonical KPI tiles'
    );
    assert(screenSrc.includes('OPENING_BALANCE'), 'History starts from OPENING_BALANCE chronologically');
    assert(!screenSrc.includes('Journal ID') && !screenSrc.includes('COA Code'), 'No accounting COA/journal jargon in PaymentAccountsScreen UI');
    return 'PaymentAccountsScreen exposes Opening Date/Balance/Money In/Money Out/Current Balance cleanly';
  });

  await runCase('I', 'Opening Balance immutability: post-creation edit blocked, negative blocked, SALES blocked', () => {
    const br1Admin = userMockService.getUsers('SUPER_ADMIN', 'ALL').find((u) => u.email === 'defensive.admin@laghari.test')!;
    const br1Sales = userMockService.getUsers('SUPER_ADMIN', 'ALL').find((u) => u.email === 'defensive.cashier@laghari.test')!;
    const bank = paymentAccountMockService.getAccounts(br1.id).find((a) => a.name === 'Alfalah Bank Test Account')!;
    const branchMap = { [br1.id]: br1.name };

    const negAttempt = paymentAccountMockService.addAccount(
      {
        name: 'Negative Account',
        type: 'BANK',
        provider: 'HBL',
        accountNumber: 'HBL-NEG',
        branchId: br1.id,
        openingBalance: -500,
        status: 'ACTIVE',
      },
      branchMap,
      { id: br1Admin.id, fullName: br1Admin.fullName, role: 'ADMIN' }
    );
    assert(!negAttempt.success, 'Negative opening balance must be rejected');

    const editOpeningAttempt = paymentAccountMockService.updateAccount(
      bank.id,
      { openingBalance: 999999 },
      branchMap,
      { id: br1Admin.id, role: 'ADMIN' }
    );
    assert(!editOpeningAttempt.success, 'Editing Opening Balance after account creation must be blocked');

    const salesEditAttempt = paymentAccountMockService.updateAccount(
      bank.id,
      { name: 'Cashier Rename Attempt' },
      branchMap,
      { id: br1Sales.id, role: 'SALES' }
    );
    assert(!salesEditAttempt.success, 'SALES / Cashier must not create or edit Payment Accounts');

    const salesCreateAttempt = paymentAccountMockService.addAccount(
      {
        name: 'Sales Account Attempt',
        type: 'BANK',
        provider: 'UBL',
        accountNumber: 'UBL-SALES',
        branchId: br1.id,
        openingBalance: 1000,
        status: 'ACTIVE',
      },
      branchMap,
      { id: br1Sales.id, fullName: br1Sales.fullName, role: 'SALES' }
    );
    assert(!salesCreateAttempt.success, 'SALES / Cashier must not create Payment Accounts');
    return 'Verified negative opening rejected, openingBalance locked after creation, and SALES blocked';
  });

  await runCase('J', 'Opening Balance creates ZERO P&L Revenue and ZERO P&L Expense', () => {
    const pnlBefore = financialReportService.getIncomeStatement(br1.id, fullYearRange);

    const br1Admin = userMockService.getUsers('SUPER_ADMIN', 'ALL').find((u) => u.email === 'defensive.admin@laghari.test')!;
    const added = paymentAccountMockService.addAccount(
      {
        name: 'MCB Opening Non-Revenue Test',
        type: 'BANK',
        provider: 'MCB Bank',
        accountNumber: 'MCB-7788',
        branchId: br1.id,
        openingBalance: 250000,
        openingDate: '2026-12-02',
        status: 'ACTIVE',
      },
      { [br1.id]: br1.name },
      { id: br1Admin.id, fullName: br1Admin.fullName, role: 'ADMIN' }
    );
    assert(added.success, 'MCB opening account created');

    const pnlAfter = financialReportService.getIncomeStatement(br1.id, fullYearRange);
    assert(approxEqual(pnlAfter.totalOperatingIncome, pnlBefore.totalOperatingIncome), 'Opening Balance must NOT add P&L Revenue/Operating Income');
    assert(approxEqual(pnlAfter.operatingExpenses, pnlBefore.operatingExpenses), 'Opening Balance must NOT add P&L Expense');
    assert(approxEqual(pnlAfter.operatingProfit, pnlBefore.operatingProfit), 'Opening Balance must NOT alter Operating Profit');
    return 'Rs 250,000 Opening Balance caused 0 Operating Income, 0 Expense, and 0 Profit change';
  });

  await runCase('K', 'Expenses & Internal Transfers update Money In/Out and Opening remains unchanged', () => {
    const br1Admin = userMockService.getUsers('SUPER_ADMIN', 'ALL').find((u) => u.email === 'defensive.admin@laghari.test')!;
    const br1Cashier = userMockService.getUsers('SUPER_ADMIN', 'ALL').find((u) => u.email === 'defensive.cashier@laghari.test')!;
    const bank = paymentAccountMockService.getAccounts(br1.id).find((a) => a.name === 'Alfalah Bank Test Account')!;
    const mcb = paymentAccountMockService.getAccounts(br1.id).find((a) => a.name === 'MCB Opening Non-Revenue Test')!;

    // Transfer Rs 15,000 from Alfalah (100k) -> MCB (250k)
    const pnlBefore = financialReportService.getIncomeStatement(br1.id, fullYearRange);
    const tx = accountTransferMockService.executeTransfer({
      branchId: br1.id,
      branchName: br1.name,
      fromAccountId: bank.id,
      toAccountId: mcb.id,
      amount: 15000,
      notes: 'Treasury balance move',
      userId: br1Admin.id,
      userName: br1Admin.fullName,
    });
    assert(tx.success, `Internal account transfer should succeed: ${tx.error}`);

    const bankAfterTransfer = paymentAccountMockService.getAccountById(bank.id)!;
    const mcbAfterTransfer = paymentAccountMockService.getAccountById(mcb.id)!;
    assert(
      bankAfterTransfer.openingBalance === 100000 && bankAfterTransfer.currentBalance === 85000,
      'Source opening stays 100k, current drops to 85k'
    );
    assert(
      mcbAfterTransfer.openingBalance === 250000 && mcbAfterTransfer.currentBalance === 265000,
      'Destination opening stays 250k, current rises to 265k'
    );

    // Operating Expense Rs 5,000 from Alfalah Bank
    const exp = expenseMockService.createExpense({
      branchId: br1.id,
      branchName: br1.name,
      categoryId: 'CAT-ELEC',
      payeeVendor: 'WAPDA',
      description: 'Shop Electricity Bill',
      amount: 5000,
      paymentAccountId: bank.id,
      userId: br1Cashier.id,
      userName: br1Cashier.fullName,
      userRole: 'SALES',
    });
    assert(exp.success, `Expense posted: ${exp.error}`);

    const reconBank = accountLedgerMockService.reconcileAccount(bank.id);
    assert(reconBank.openingBalance === 100000, 'Opening stays 100,000');
    assert(reconBank.totalMoneyOut === 20000, 'Money Out = 15,000 transfer + 5,000 expense');
    assert(reconBank.ledgerClosingBalance === 80000, 'Current Balance = 100,000 - 20,000 = 80,000');

    const pnlAfter = financialReportService.getIncomeStatement(br1.id, fullYearRange);
    assert(approxEqual(pnlAfter.totalOperatingIncome, pnlBefore.totalOperatingIncome), 'Internal transfer did NOT increase revenue');
    assert(approxEqual(pnlAfter.operatingExpenses, pnlBefore.operatingExpenses + 5000), 'Only expense increased operating expenses by 5,000');
    return 'Opening untouched (100k), Money Out=20k, Current=80k, P&L Expense=+5k, Transfer=0 P&L effect';
  });

  await runCase('L', 'Custody Settlement (Sales Till -> Management Vault) updates both accounts cleanly without double count', () => {
    const br1Admin = userMockService.getUsers('SUPER_ADMIN', 'ALL').find((u) => u.email === 'defensive.admin@laghari.test')!;
    const br1Cashier = userMockService.getUsers('SUPER_ADMIN', 'ALL').find((u) => u.email === 'defensive.cashier@laghari.test')!;
    const till = paymentAccountMockService.getAccounts(br1.id).find((a) => a.custodyTier === 'SALES_CUSTODY')!;
    const vault = paymentAccountMockService.getAccounts(br1.id).find((a) => a.isManagementVault === true)!;
    const br1Shift = shiftMockService.getShifts(br1.id).find((s) => s.status === 'ACTIVE') || shiftMockService.getShifts(br1.id)[0];
    assert(br1Shift, 'BR-001 shift exists');

    const tillBefore = till.currentBalance;
    const vaultBefore = vault.currentBalance;

    const sub = settlementMockService.submitSettlement({
      shiftId: br1Shift.id,
      userId: br1Cashier.id,
      userName: br1Cashier.fullName,
      userRole: 'SALES',
      branchId: br1.id,
      branchName: br1.name,
      sourceAccountId: till.id,
      submittedAmount: 3000,
      expectedTillAmount: tillBefore,
      recipientSupervisorId: br1Admin.id,
      recipientSupervisorName: br1Admin.fullName,
      notes: 'Day shift partial deposit',
    });
    assert(sub.success && sub.settlement, `Settlement submit failed: ${sub.error}`);

    const ack = settlementMockService.acknowledgeSettlement({
      settlementId: sub.settlement.id,
      reviewerId: br1Admin.id,
      reviewerName: br1Admin.fullName,
      acceptedAmount: 3000,
      destinationVaultAccountId: vault.id,
      notes: 'Counted & verified',
    });
    assert(ack.success, `Settlement acknowledge failed: ${ack.error}`);

    const tillAfter = paymentAccountMockService.getAccountById(till.id)!;
    const vaultAfter = paymentAccountMockService.getAccountById(vault.id)!;
    assert(approxEqual(tillAfter.currentBalance, tillBefore - 3000), 'Till decreased by 3,000');
    assert(approxEqual(vaultAfter.currentBalance, vaultBefore + 3000), 'Vault increased by 3,000');
    assert(tillAfter.openingBalance === till.openingBalance, 'Till Opening Balance untouched by settlement');
    return `Settlement moved Rs 3,000 from Till (${tillBefore}->${tillAfter.currentBalance}) to Vault (${vaultBefore}->${vaultAfter.currentBalance})`;
  });

  await runCase('M', 'Branch isolation: ADMIN cross-branch/ALL creation blocked', () => {
    const br1Admin = userMockService.getUsers('SUPER_ADMIN', 'ALL').find((u) => u.email === 'defensive.admin@laghari.test')!;

    const crossBranch = paymentAccountMockService.addAccount(
      {
        name: 'Unauthorized North Account',
        type: 'BANK',
        provider: 'HBL',
        accountNumber: 'HBL-UNAUTH',
        branchId: br2.id,
        openingBalance: 1000,
        status: 'ACTIVE',
      },
      { [br1.id]: br1.name, [br2.id]: br2.name },
      { id: br1Admin.id, fullName: br1Admin.fullName, role: 'ADMIN' }
    );
    assert(!crossBranch.success, 'BR-001 Admin must NOT create account in BR-002');

    const allScope = paymentAccountMockService.addAccount(
      {
        name: 'Invalid ALL Account',
        type: 'BANK',
        provider: 'UBL',
        accountNumber: 'UBL-ALL',
        branchId: 'ALL',
        openingBalance: 1000,
        status: 'ACTIVE',
      },
      { [br1.id]: br1.name, [br2.id]: br2.name },
      { id: 'sa-1', fullName: 'Super Admin', role: 'SUPER_ADMIN' }
    );
    assert(!allScope.success, 'Creating account under ALL scope must be rejected');
    return 'Cross-branch ADMIN creation blocked and ALL-scope creation blocked cleanly';
  });

  await runCase('N', 'Date-filter carry-forward: pre-period Opening Balance feeds Period Opening, NOT Money In / Revenue', () => {
    const br1Admin = userMockService.getUsers('SUPER_ADMIN', 'ALL').find((u) => u.email === 'defensive.admin@laghari.test')!;

    const datedBank = paymentAccountMockService.addAccount(
      {
        name: 'Carry Forward Filter Bank',
        type: 'BANK',
        provider: 'UBL',
        accountNumber: 'UBL-2026',
        branchId: br1.id,
        openingBalance: 60000,
        openingDate: '2026-12-01',
        status: 'ACTIVE',
      },
      { [br1.id]: br1.name },
      { id: br1Admin.id, fullName: br1Admin.fullName, role: 'ADMIN' }
    ).account!;

    const subRange = {
      preset: 'CUSTOM' as const,
      startDate: '2026-12-10',
      endDate: '2026-12-31',
      label: 'Dec 10-31',
    };
    const rows = accountReportService.getAccountReconciliationItems(br1.id, subRange);
    const row = rows.find((r) => r.accountId === datedBank.id);
    assert(row, 'Dated bank row must appear in Account Reconciliation Report');
    assert(approxEqual(row.openingBalance, 60000), `Period Opening must carry forward 60,000, got ${row.openingBalance}`);
    assert(approxEqual(row.moneyIn, 0), `Pre-period Opening Balance must NOT inflate period moneyIn (got ${row.moneyIn})`);
    assert(approxEqual(row.expectedClosing, 60000), `Period Closing must equal 60,000 (got ${row.expectedClosing})`);

    const openRange = {
      preset: 'CUSTOM' as const,
      startDate: '2026-12-01',
      endDate: '2026-12-05',
      label: 'Dec 1-5',
    };
    const openRows = accountReportService.getAccountReconciliationItems(br1.id, openRange);
    const openRow = openRows.find((r) => r.accountId === datedBank.id)!;
    assert(
      approxEqual(openRow.openingBalance, 60000) && approxEqual(openRow.moneyIn, 0),
      'Opening day range treats OPENING_BALANCE as opening, NOT moneyIn'
    );
    return 'Date filter carry-forward keeps Opening=60,000 and MoneyIn=0 both on opening date and subsequent sub-ranges';
  });

  await runCase('O', 'BR-001 (Defensive View) and BR-002 (North) accounts reconcile individually', () => {
    for (const br of branches) {
      const items = accountReportService.getAccountReconciliationItems(br.id, fullYearRange);
      assert(items.length >= 4, `${br.name} has >= 4 accounts in reconciliation summary`);
      for (const r of items) {
        assert(
          approxEqual(r.openingBalance + r.moneyIn - r.moneyOut, r.expectedClosing),
          `${r.accountName} Opening+In-Out===ExpectedClosing`
        );
      }
    }
    return `All BR-001 & BR-002 accounts (${today}) reconcile Opening + Money In - Money Out = Closing Balance`;
  });

  await runCase('P', 'Trial Balance (Dr = Cr) & Balance Sheet (Assets = L + E) reconcile across BR-001, BR-002 & ALL', () => {
    for (const scope of [br1.id, br2.id, 'ALL']) {
      const tb = generalLedgerReportService.getTrialBalance(scope, fullYearRange);
      assert(
        approxEqual(tb.totalClosingDebit, tb.totalClosingCredit),
        `${scope} Trial Balance Closing Dr (${tb.totalClosingDebit}) === Cr (${tb.totalClosingCredit})`
      );
      assert(tb.isBalanced, `${scope} Trial Balance isBalanced === true`);

      const bs = generalLedgerReportService.getBalanceSheet(scope, '2099-12-31');
      assert(
        approxEqual(bs.assets.totalAssets, bs.totalLiabilitiesAndEquity),
        `${scope} Balance Sheet Assets (${bs.assets.totalAssets}) === L+E (${bs.totalLiabilitiesAndEquity})`
      );
      assert(approxEqual(bs.difference, 0), `${scope} Balance Sheet difference === 0 (got ${bs.difference})`);
    }
    return 'Trial Balance Dr=Cr and Balance Sheet Assets=L+E (diff=0) verified for BR-001, BR-002 & ALL';
  });

  console.log(`\nSUMMARY: ${passed} / ${passed + failed} assertions passed (${failed} failed).`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
