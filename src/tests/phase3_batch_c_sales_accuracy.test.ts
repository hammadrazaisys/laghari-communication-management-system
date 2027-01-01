/**
 * Phase 3 — Batch C Sales Accuracy & Real Backend Data Regression Suite
 * Covers:
 * - SP-10: Canonical CustomerLedgerEntry outstanding balance (backend groupBy/aggregate, no POS openingBalance fallback)
 * - SP-11: Sales Home wires real Easy Load, Expense, and Settlement APIs with actor, branch, local date, and status filters
 * - SP-16: Sales Home recent-invoice remainingDue maps s.outstandingAmount (not legacy s.outstandingAmt)
 * - SP-17: No hardcoded 'usr-sales-001' or 'BR-001' fallback in Sales screens; missing auth guarded safely
 * Zero DB writes, zero mock business records, zero network calls.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

console.log('=== PHASE 3 BATCH C SALES ACCURACY REGRESSION ===');

test('SP-10: customerService.listCustomers & getCustomerById aggregate canonical CustomerLedgerEntry scoped by branch', () => {
  const src = read('backend/src/services/customerService.ts');
  assert.match(src, /prisma\.customerLedgerEntry\.groupBy\(/, 'listCustomers must batch-aggregate CustomerLedgerEntry');
  assert.match(src, /scopeBranch === 'ALL' \? \{\} : \{ branchId: scopeBranch \}/, 'must scope ledger aggregation by branch');
  assert.match(src, /roundMoney\(Number\(row\._sum\.debit \|\| 0\) - Number\(row\._sum\.credit \|\| 0\)\)/, 'must compute debit - credit with roundMoney');
  assert.match(src, /outstandingBalance/, 'must expose outstandingBalance');
  assert.match(src, /currentBalance:\s*outstandingBalance/, 'must expose currentBalance matching outstandingBalance');
  assert.match(src, /prisma\.customerLedgerEntry\.aggregate\(/, 'getCustomerById must aggregate CustomerLedgerEntry');
});

test('SP-10: sales-pos-screen never falls back to openingBalance for displayed or mapped outstandingBalance', () => {
  const src = read('src/app/sales/sales-pos-screen.tsx');
  assert.doesNotMatch(
    src,
    /outstandingBalance:.*\.openingBalance/,
    'mapped customer outstandingBalance must not fall back to openingBalance'
  );
  assert.doesNotMatch(
    src,
    /\.outstandingBalance\s*\?\?[^;\n]*\.openingBalance/,
    'customer picker UI must not fall back to openingBalance'
  );
  assert.match(
    src,
    /outstandingBalance:\s*Number\(c\.outstandingBalance\s*\?\?\s*c\.currentBalance\s*\?\?\s*0\)/,
    'must map canonical outstandingBalance ?? currentBalance ?? 0'
  );
});

test('SP-11: sales-home-screen wires Easy Load, Expenses, and Settlements from real APIs with actor, local date, and status filters', () => {
  const src = read('src/app/sales/sales-home-screen.tsx');
  assert.match(src, /moneyServicesApiService\.listEasyLoadTransactions\(\{\s*branchId\s*\}\)/, 'must load Easy Load from backend');
  assert.match(src, /expenseApiService\.listExpenses\(branchId\)/, 'must load Expenses from backend');
  assert.match(src, /shiftApiService\.listSettlements\(\{\s*branchId\s*\}\)/, 'must load Settlements from backend');
  assert.match(src, /elRes\.transactions\.filter\(\(l:\s*any\)\s*=>\s*l\.userId\s*===\s*userId\)/, 'must scope Easy Load by actor for SALES');
  assert.match(src, /expRes\.expenses\.filter\(\(e:\s*any\)\s*=>\s*e\.userId\s*===\s*userId\)/, 'must scope Expenses by actor for SALES');
  assert.match(src, /setlRes\.settlements\.filter\(\(st:\s*any\)\s*=>\s*st\.userId\s*===\s*userId\)/, 'must scope Settlements by actor for SALES');
  assert.match(src, /l\.status\s*!==\s*'REVERSED'\s*&&\s*toLocalDateKey\(l\.createdAt\)\s*===\s*todayKey/, 'Easy Load must exclude REVERSED and filter local today');
  assert.match(src, /e\.status\s*!==\s*'REVERSED'\s*&&\s*toLocalDateKey\(e\.expenseDate\s*\|\|\s*e\.createdAt\)\s*===\s*todayKey/, 'Expenses must exclude REVERSED and filter local today');
  assert.match(src, /remainingCash\s*\?\?\s*st\.remainingAmount\s*\?\?\s*st\.submittedAmount/, 'Settlements must map backend remainingCash');
  assert.match(src, /\(s\.status as string\)\s*===\s*'PENDING'/, 'Settlement pending count must include backend PENDING status');
  assert.doesNotMatch(src, /expensesAmount:\s*0,\s*[\r\n]+\s*expensesCount:\s*0/, 'placeholder zero expenses must be removed');
});

test('SP-16: sales-home-screen maps remainingDue from canonical s.outstandingAmount (not legacy s.outstandingAmt)', () => {
  const src = read('src/app/sales/sales-home-screen.tsx');
  assert.doesNotMatch(src, /outstandingAmt/, 'legacy nonexistent outstandingAmt must not appear in sales-home-screen');
  assert.match(src, /remainingDue:\s*Number\(s\.outstandingAmount\s*\?\?\s*0\)/, 'must map remainingDue from s.outstandingAmount');
});

test('SP-17: zero hardcoded usr-sales-001 or BR-001 fallbacks across src/app/sales/', () => {
  const salesDir = path.join(root, 'src/app/sales');
  const files = fs.readdirSync(salesDir).filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'));
  assert.ok(files.length >= 5, 'expected Sales screen files');
  for (const file of files) {
    const content = fs.readFileSync(path.join(salesDir, file), 'utf8');
    assert.doesNotMatch(content, /usr-sales-001/, `${file} must not contain hardcoded usr-sales-001`);
  }
  const moneySrc = read('src/app/sales/sales-money-screen.tsx');
  assert.doesNotMatch(moneySrc, /assignedBranch\s*\|\|\s*'BR-001'/, 'sales-money-screen must not fall back to fake BR-001');
  for (const file of [
    'src/app/sales/sales-home-screen.tsx',
    'src/app/sales/sales-balance-screen.tsx',
    'src/app/sales/sales-money-screen.tsx',
    'src/app/sales/sales-reports-screen.tsx',
  ]) {
    const src = read(file);
    assert.match(src, /!userId/, `${file} must guard missing userId`);
  }
});

console.log(`=== PASSED: ${passed}/${passed} ===`);
