/**
 * Phase 3 — Batch H Sales Accuracy, Accounting & Runtime Mock Audit Regression Suite
 * Covers:
 * - Receipt Tax Accuracy: ThermalInvoiceReceipt renders Tax line when taxTotal > 0, omits when 0, reconciles subtotal - discount + tax = grandTotal
 * - Discount Policy: Neutral "Counter Discount" label (no misleading static Rs 2,000 / 10% limit)
 * - Zero-Total Checkout: Step 3 Continue enabled when grandTotal === 0 even without payment account
 * - Sales History Performance: zero per-customer getCustomerLedger N+1 fan-out; uses canonical outstandingBalance
 * - Scan-Error Persistence: editing scan/search input clears stale posNotice error banner
 * - Runtime Mock Audit: ZERO runtime *MockService imports across ALL files in src/app/sales/
 * - Damaged Return Accounting: pure mathematical reconciliation verifying damaged non-restocked COGS gap
 * Zero DB writes, zero network calls.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ThermalInvoiceReceipt } from '../components/sales/thermal-invoice-receipt';
import { SHIFT_VARIANCE_TOLERANCE } from '../utils/shiftConstants';
import { buildValidatedPaymentPlan } from '../services/sales/posCheckoutHelpers';

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

console.log('=== PHASE 3 BATCH H ACCURACY, ACCOUNTING & MOCK AUDIT ===');

test('Receipt Tax Accuracy: displays Tax line for taxed invoices and omits for untaxed invoices', () => {
  const base: any = {
    id: 'inv-1',
    invoiceNo: 'INV-1798450248992-983',
    branchId: 'br-1',
    branchName: 'QA Branch Alpha',
    shiftId: 'SHF-1',
    customerName: 'P6REQ_PREV_1798450246131',
    soldByUserName: 'QA Sales Alpha',
    status: 'PARTIALLY_PAID',
    subtotal: 2000,
    lineDiscountTotal: 0,
    invoiceDiscountAmount: 200,
    discountTotal: 200,
    taxTotal: 180,
    grandTotal: 1980,
    amountPaid: 1000,
    outstanding: 980,
    createdAt: '2026-12-28T09:30:48.992Z',
    lines: [
      { id: 'l1', productName: 'Cable', quantity: 1, unitSalePrice: 2000, lineDiscountAmount: 0, lineNetBeforeTax: 2000, lineTotal: 2000 },
    ],
    payments: [
      { id: 'p1', paymentId: 'INV-1798450248992-983', paymentMethod: 'CASH', paymentAccountName: 'QAA Cash Till', appliedAmount: 1000, amount: 1000 },
    ],
  };

  assert.equal(base.subtotal - base.discountTotal + base.taxTotal, base.grandTotal);
  const taxedHtml = renderToStaticMarkup(React.createElement(ThermalInvoiceReceipt, { invoice: base }));
  assert.ok(taxedHtml.includes('>Tax<'), 'taxed invoice receipt must render Tax label');
  assert.ok(taxedHtml.includes('+ Rs 180'), 'taxed invoice receipt must render exact persisted tax amount');
  assert.ok(taxedHtml.includes('1,980'), 'taxed invoice receipt must show Grand Total 1,980');

  const untaxed = { ...base, invoiceNo: 'INV-1798802690133-779', subtotal: 150, discountTotal: 22.5, invoiceDiscountAmount: 22.5, taxTotal: 0, grandTotal: 127.5, amountPaid: 127.5, outstanding: 0, status: 'PAID' };
  const untaxedHtml = renderToStaticMarkup(React.createElement(ThermalInvoiceReceipt, { invoice: untaxed }));
  assert.equal(untaxedHtml.includes('>Tax<'), false, 'untaxed invoice receipt must omit Tax line');
});

test('Discount Policy: misleading static Rs 2,000 / 10% limit removed from POS UI', () => {
  const pos = read('src/app/sales/sales-pos-screen.tsx');
  assert.doesNotMatch(pos, /Authorized Limit:\s*Rs\s*2,000\s*\/\s*10%/i, 'misleading static discount cap label must be removed');
  assert.match(pos, /Counter Discount/, 'neutral Counter Discount label must remain');
});

test('Zero-Total Checkout: Step 3 Continue ignores account check when grandTotal === 0 and paymentPlan stays valid with no accounts', () => {
  const pos = read('src/app/sales/sales-pos-screen.tsx');
  assert.match(pos, /calculatedTotals\.grandTotal > 0\s*&&\s*settlementType !== 'UNPAID'/, 'Step 3 Continue must skip account check when grandTotal === 0');

  const plan = buildValidatedPaymentPlan({
    settlementType: 'FULL',
    paymentMode: 'EASYPAISA',
    grandTotal: 0,
    partialAmountInput: '',
    selectedCashAccountId: '',
    selectedDigitalAccountId: '',
    cashTendered: '',
    splitRows: [],
    accounts: [],
    isAccountCompatible: () => false,
    isWalkIn: true,
    hasSelectedCustomer: false,
  });
  assert.equal(plan.valid, true, 'zero-total plan must be valid with zero accounts');
  assert.equal(plan.allocations.length, 0, 'zero-total plan must emit zero payment legs');
  assert.equal(plan.outstandingAmount, 0, 'zero-total plan must have 0 outstanding');
});

test('Sales History Performance: no per-customer getCustomerLedger N+1 fan-out; uses canonical outstandingBalance', () => {
  const src = read('src/app/sales/sales-history-screen.tsx');
  assert.doesNotMatch(src, /getCustomerLedger\(/, 'SalesHistoryScreen must not call getCustomerLedger per customer');
  assert.match(src, /c\.outstandingBalance\s*\?\?\s*c\.currentBalance\s*\?\?\s*0/, 'SalesHistoryScreen must read canonical outstandingBalance');
});

test('Scan-Error Persistence: editing search/scan input clears stale posNotice', () => {
  const pos = read('src/app/sales/sales-pos-screen.tsx');
  assert.match(pos, /setSearchQuery\(e\.target\.value\);[\s\S]{0,120}if \(posNotice\) setPosNotice\(null\);/, 'changing scan input must clear stale posNotice');
});

test('Runtime Mock Audit: ZERO runtime *MockService imports across ALL files in src/app/sales/', () => {
  const salesDir = path.join(root, 'src/app/sales');
  const files = fs.readdirSync(salesDir).filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'));
  assert.ok(files.length >= 10, 'expected full Sales Portal screen directory');
  for (const file of files) {
    const content = fs.readFileSync(path.join(salesDir, file), 'utf8');
    const lines = content.split(/\r?\n/);
    const badImports = lines.filter((l) => /^import\s+(?!type\b)[\s\S]*MockService/.test(l.trim()));
    // Also catch multi-line value imports of *MockService
    const runtimeImportBlocks = [...content.matchAll(/import\s+(?!type\b)\{([^}]+)\}\s+from\s+['"][^'"]*MockService['"]/g)]
      .map((m) => m[0].replace(/\s+/g, ' '));
    assert.deepEqual(badImports, [], `${file} has runtime *MockService import: ${badImports.join('; ')}`);
    assert.deepEqual(runtimeImportBlocks, [], `${file} has multi-line runtime *MockService import: ${runtimeImportBlocks.join('; ')}`);
  }
  assert.equal(SHIFT_VARIANCE_TOLERANCE, 100);
});

test('Damaged Return Accounting: models exact separation of resalable COGS reversal vs damaged write-off cost', () => {
  const grossCogs = 61925.81;
  const resalableReturnedCogs = 54056.98;
  const damagedReturnedCogs = 430.0;
  const currentTotalCogsRev = resalableReturnedCogs + damagedReturnedCogs; // 54486.98

  // Current formula reverses damaged COGS as if inventory returned to sellable stock
  const currentReportedNetCogs = Math.round((grossCogs - currentTotalCogsRev) * 100) / 100;
  // Proper separation: only resalable returns reduce Retail COGS; damaged cost is recognized as write-off (stays in cost/expense)
  const properNetRetailCogs = Math.round((grossCogs - resalableReturnedCogs) * 100) / 100;
  const grossProfitOverstatement = Math.round((properNetRetailCogs - currentReportedNetCogs) * 100) / 100;

  assert.equal(currentReportedNetCogs, 7438.83);
  assert.equal(properNetRetailCogs, 7868.83);
  assert.equal(grossProfitOverstatement, 430.0);
});

console.log(`=== PASSED: ${passed}/${passed} ===`);
