/**
 * Phase 3 — Batch D Hygiene, Security & Regression Suite
 * Covers:
 * - SP-18: Zero-grand-total sale payment status logic (outstandingAmount === 0 -> PAID)
 * - SP-19: Shared pure isAccountCompatibleWithMethod helper + zero runtime *MockService imports in POS/Home/Shift
 * - Duplicate React key fix in ThermalInvoiceReceipt for split payments sharing receiptNo/paymentId
 * - Sales Home daily KPIs computed from complete scoped arrays (not 20-record display slice)
 * - Removal of misleading hardcoded suggestedCarry placeholder in Sales Home
 * - Easy Load listTransactions server-side branch isolation contract
 * Zero DB writes, zero network calls.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { isAccountCompatibleWithMethod } from '../utils/paymentAccountUtils';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { ThermalInvoiceReceipt } from '../components/sales/thermal-invoice-receipt';

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

console.log('=== PHASE 3 BATCH D HYGIENE & SECURITY REGRESSION ===');

test('SP-18: salesService computes PAID when outstandingAmount === 0 (including zero-total sales)', () => {
  const src = read('backend/src/services/salesService.ts');
  assert.match(
    src,
    /const paymentStatus =\s*outstandingAmount === 0 \? 'PAID' : paidAmount === 0 \? 'UNPAID' : 'PARTIALLY_PAID';/,
    'outstandingAmount === 0 must be checked before paidAmount === 0'
  );
  const evalStatus = (paidAmount: number, outstandingAmount: number) =>
    outstandingAmount === 0 ? 'PAID' : paidAmount === 0 ? 'UNPAID' : 'PARTIALLY_PAID';
  assert.equal(evalStatus(0, 0), 'PAID', 'zero-grand-total sale must be PAID');
  assert.equal(evalStatus(127.5, 0), 'PAID', 'fully paid sale must be PAID');
  assert.equal(evalStatus(0, 200), 'UNPAID', 'unpaid credit sale must be UNPAID');
  assert.equal(evalStatus(50, 150), 'PARTIALLY_PAID', 'partial sale must be PARTIALLY_PAID');
});

test('SP-19: shared isAccountCompatibleWithMethod matches paymentAccountMockService across all methods/types', () => {
  const types = ['PHYSICAL_CASH', 'JAZZCASH', 'EASYPAISA', 'BANK', 'ONLINE_ACCOUNT', 'LOAD_WALLET', 'OTHER'];
  const methods = ['CASH', 'CASH_DRAWER', 'PHYSICAL_CASH', 'JAZZCASH', 'EASYPAISA', 'BANK', 'ONLINE_ACCOUNT', 'CARD'];
  for (const type of types) {
    for (const method of methods) {
      const sharedObj = isAccountCompatibleWithMethod({ type }, method);
      const sharedStr = isAccountCompatibleWithMethod(type, method);
      const mockDelegated = paymentAccountMockService.isAccountCompatibleWithMethod({ type } as any, method);
      assert.equal(sharedObj, sharedStr, `object vs string mismatch for ${type}/${method}`);
      assert.equal(sharedObj, mockDelegated, `shared vs mock mismatch for ${type}/${method}`);
    }
  }
  assert.equal(isAccountCompatibleWithMethod('PHYSICAL_CASH', 'CASH'), true);
  assert.equal(isAccountCompatibleWithMethod('BANK', 'ONLINE_ACCOUNT'), true);
  assert.equal(isAccountCompatibleWithMethod('LOAD_WALLET', 'BANK'), false);
  assert.equal(isAccountCompatibleWithMethod('PHYSICAL_CASH', 'CARD'), false);
});

test('SP-19: zero runtime *MockService imports remain in sales-pos, sales-home, and sales-shift screens', () => {
  for (const file of [
    'src/app/sales/sales-pos-screen.tsx',
    'src/app/sales/sales-home-screen.tsx',
    'src/app/sales/sales-shift-screen.tsx',
  ]) {
    const src = read(file);
    const runtimeMockImports = src
      .split(/\r?\n/)
      .filter((line) => /^import\s+(?!type\b).*MockService/.test(line.trim()));
    assert.deepEqual(
      runtimeMockImports,
      [],
      `${file} should have zero runtime *MockService imports, found: ${runtimeMockImports.join('; ')}`
    );
  }
  assert.match(
    read('src/app/sales/sales-pos-screen.tsx'),
    /from '\.\.\/\.\.\/utils\/paymentAccountUtils'/,
    'sales-pos-screen must import isAccountCompatibleWithMethod from paymentAccountUtils'
  );
});

test('Duplicate React key fix: ThermalInvoiceReceipt keys split payments by unique id instead of shared receiptNo', () => {
  const src = read('src/components/sales/thermal-invoice-receipt.tsx');
  assert.doesNotMatch(src, /key=\{p\.paymentId\s*\|\|\s*p\.id\}/, 'must not prefer shared paymentId over unique id');
  assert.match(src, /key=\{p\.id\s*\|\|\s*`\$\{p\.paymentId\}-\$\{idx\}`\}/, 'must prefer unique payment id');

  const splitInvoice: any = {
    id: 'sale-split-1',
    invoiceNo: 'INV-1798802690133-779',
    branchId: 'br-1',
    branchName: 'QA Branch Alpha',
    shiftId: 'SHF-938185',
    customerName: 'Walk-in Customer',
    soldByUserName: 'QA Sales Alpha',
    status: 'PAID',
    subtotal: 150,
    lineDiscountTotal: 0,
    invoiceDiscountAmount: 22.5,
    discountTotal: 22.5,
    taxTotal: 0,
    grandTotal: 127.5,
    amountPaid: 127.5,
    outstanding: 0,
    createdAt: '2027-01-01T11:24:50.000Z',
    lines: [
      {
        id: 'line-1',
        productName: 'QA Manual Test Product',
        quantity: 1,
        unitSalePrice: 150,
        lineDiscountAmount: 0,
        lineNetBeforeTax: 150,
        lineTotal: 150,
      },
    ],
    payments: [
      {
        id: 'pay-unique-1',
        paymentId: 'INV-1798802690133-779',
        paymentMethod: 'CASH',
        paymentAccountName: 'QAA Cash Till',
        appliedAmount: 50,
        amount: 50,
      },
      {
        id: 'pay-unique-2',
        paymentId: 'INV-1798802690133-779',
        paymentMethod: 'JAZZCASH',
        paymentAccountName: 'QAA JazzCash Wallet',
        appliedAmount: 77.5,
        amount: 77.5,
      },
    ],
  };

  const origConsoleError = console.error;
  const errors: string[] = [];
  console.error = (...args: any[]) => errors.push(args.join(' '));
  let html = '';
  try {
    html = renderToStaticMarkup(React.createElement(ThermalInvoiceReceipt, { invoice: splitInvoice }));
  } finally {
    console.error = origConsoleError;
  }
  assert.ok(html.includes('QAA Cash Till') && html.includes('QAA JazzCash Wallet'), 'both split legs must render');
  assert.equal(
    errors.some((e) => e.includes('same key')),
    false,
    `expected zero duplicate key errors, got: ${errors.join(' | ')}`
  );
});

test('Sales Home KPIs use complete scoped arrays (not 20-record slice) & drop fake suggestedCarry', () => {
  const src = read('src/app/sales/sales-home-screen.tsx');
  assert.match(src, /const recentInvoices = useMemo\(\(\) => allSalesInvoices\.slice\(0, 20\)/, 'display stays capped at 20');
  assert.match(src, /const recentMoneyTxns = useMemo\(\(\) => allMoneyTxns\.slice\(0, 20\)/, 'display stays capped at 20');
  assert.match(src, /const recentLoadTxns = useMemo\(\(\) => allLoadTxns\.slice\(0, 20\)/, 'display stays capped at 20');
  assert.match(src, /const todayInvoicesLive = allSalesInvoices\.filter\(/, 'POS KPI uses complete scoped array');
  assert.match(src, /const todayMoneyLive = allMoneyTxns\.filter\(/, 'Money Services KPI uses complete scoped array');
  assert.match(src, /const todayLoadLive = allLoadTxns\.filter\(/, 'Easy Load KPI uses complete scoped array');
  assert.doesNotMatch(src, /suggestedCarry/, 'hardcoded suggestedCarry placeholder must be removed');
  assert.match(src, /My Cash Custody:/, 'real cash custody display must be preserved');
});

test('Easy Load listTransactions enforces server-side branch isolation for non-SUPER_ADMIN', () => {
  const src = read('backend/src/services/easyLoadAdminService.ts');
  const fnStart = src.indexOf('async listTransactions(');
  assert.ok(fnStart >= 0, 'listTransactions must exist');
  const fnHead = src.slice(fnStart, fnStart + 450);
  assert.match(fnHead, /if \(auth\.role !== 'SUPER_ADMIN'\)/, 'must check non-SUPER_ADMIN');
  assert.match(fnHead, /if \(!auth\.assignedBranchId\) return \[\];/, 'must return empty list when branch unassigned');
  assert.match(fnHead, /where\.branchId = auth\.assignedBranchId;/, 'must pin non-SUPER_ADMIN query to assignedBranchId');
});

console.log(`=== PASSED: ${passed}/${passed} ===`);
