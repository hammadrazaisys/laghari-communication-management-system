/**
 * Phase 3 — POS Checkout Safety & Review Fixes Regression Suite
 * Covers:
 * 1. Checkout state reset (post-sale & cancel; preserved on Back navigation)
 * 2. Step 4 Payment Breakdown single-source-of-truth across Cash, JazzCash, Bank,
 *    Online Account, Split Pay, Partial, and Unpaid Credit
 * 3. Idempotency / retry safety (same key on retry, new key on material change,
 *    ambiguous timeout detection & reconciliation)
 * Zero DB writes, zero mock business records, zero network calls.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildValidatedPaymentPlan,
  computeSaleRequestFingerprint,
  createCleanCheckoutDefaults,
  isAmbiguousPostError,
  reconcileSaleByIdempotencyKey,
  resolveSaleIdempotencyKey,
  SplitRowDraft,
} from '../services/sales/posCheckoutHelpers';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { salesCalculationService } from '../services/sales/salesCalculationService';

const accounts = [
  { id: 'acc-cash', name: 'QAA Cash Till', type: 'PHYSICAL_CASH' },
  { id: 'acc-jazz', name: 'QAA JazzCash Wallet', type: 'JAZZCASH' },
  { id: 'acc-bank', name: 'QA HBL Bank 135064', type: 'BANK' },
];
const isCompat = (acc: { type: string }, method: string) =>
  paymentAccountMockService.isAccountCompatibleWithMethod(acc as any, method);
const resolveAcc = (method: string) =>
  accounts.find((a) => isCompat(a, method))?.id || '';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

console.log('=== PHASE 3 POS CHECKOUT SAFETY REGRESSION ===');

// --- FIX 1: Checkout State Reset ---
test('1a. Clean defaults reset discount, customer, mode, accounts, split rows, cash tendered, settlement, key', () => {
  const clean = createCleanCheckoutDefaults(resolveAcc);
  assert.equal(clean.checkoutStep, 1);
  assert.equal(clean.invoiceDiscountType, 'FIXED');
  assert.equal(clean.invoiceDiscountValue, 0);
  assert.equal(clean.selectedCustomer, null);
  assert.equal(clean.isWalkIn, true);
  assert.equal(clean.customerSearch, '');
  assert.equal(clean.settlementType, 'FULL');
  assert.equal(clean.partialAmountInput, '');
  assert.equal(clean.paymentMode, 'CASH');
  assert.equal(clean.selectedCashAccountId, 'acc-cash');
  assert.equal(clean.selectedDigitalAccountId, 'acc-bank');
  assert.equal(clean.cashTendered, '');
  assert.equal(clean.saleIdempotencyKey, '');
  assert.equal(clean.saleFingerprint, '');
  assert.equal(clean.timeoutPendingKey, null);
  assert.equal(clean.timeoutPendingFingerprint, null);
  assert.equal(clean.splitRows.length, 2);
  assert.equal(clean.splitRows[0].paymentMethod, 'CASH');
  assert.equal(clean.splitRows[0].paymentAccountId, 'acc-cash');
  assert.equal(clean.splitRows[0].appliedAmount, '');
  assert.equal(clean.splitRows[1].paymentMethod, 'JAZZCASH');
  assert.equal(clean.splitRows[1].paymentAccountId, 'acc-jazz');
  assert.equal(clean.splitRows[1].appliedAmount, '');
});

test('1b. SalesPosScreen calls resetCheckoutState() on finalizePostedSale & cancel, never on Back', () => {
  const src = fs.readFileSync(path.resolve('src/app/sales/sales-pos-screen.tsx'), 'utf8');
  assert.ok(src.includes('const finalizePostedSale'), 'finalizePostedSale must exist');
  assert.ok(
    src.includes('posCartService.clearCart();\n    await refreshData();\n    resetCheckoutState();') ||
      src.includes('posCartService.clearCart();\r\n    await refreshData();\r\n    resetCheckoutState();'),
    'finalizePostedSale must call resetCheckoutState()'
  );
  assert.ok(
    src.includes('handleCancelDraftSale = () => {\n    posCartService.clearCart();\n    resetCheckoutState();') ||
      src.includes('handleCancelDraftSale = () => {\r\n    posCartService.clearCart();\r\n    resetCheckoutState();'),
    'handleCancelDraftSale must call resetCheckoutState()'
  );
  assert.ok(
    src.includes('onBack={() => setCheckoutOpen(false)}'),
    'Closing checkout via Back must not reset draft state'
  );
  assert.ok(
    src.includes('setCheckoutStep((prev) => (prev - 1) as any)'),
    'Navigating Back between steps must not reset draft state'
  );
});

// --- FIX 2: Single-source-of-truth Payment Plan across ALL modes ---
test('2a. Cash sale with tendered > total computes exact change and receiving account name', () => {
  const plan = buildValidatedPaymentPlan({
    settlementType: 'FULL',
    paymentMode: 'CASH',
    grandTotal: 135,
    partialAmountInput: '',
    selectedCashAccountId: 'acc-cash',
    selectedDigitalAccountId: 'acc-bank',
    cashTendered: '200',
    splitRows: [],
    accounts,
    isAccountCompatible: isCompat,
    isWalkIn: true,
    hasSelectedCustomer: false,
  });
  assert.equal(plan.valid, true);
  assert.equal(plan.targetPayAmount, 135);
  assert.equal(plan.outstandingAmount, 0);
  assert.equal(plan.allocations.length, 1);
  assert.equal(plan.allocations[0].paymentAccountName, 'QAA Cash Till');
  assert.equal(plan.allocations[0].tenderedAmount, 200);
  assert.equal(plan.allocations[0].changeAmount, 65);
});

test('2b. Cash tendered < due is rejected cleanly', () => {
  const plan = buildValidatedPaymentPlan({
    settlementType: 'FULL',
    paymentMode: 'CASH',
    grandTotal: 135,
    partialAmountInput: '',
    selectedCashAccountId: 'acc-cash',
    selectedDigitalAccountId: '',
    cashTendered: '100',
    splitRows: [],
    accounts,
    isAccountCompatible: isCompat,
    isWalkIn: true,
    hasSelectedCustomer: false,
  });
  assert.equal(plan.valid, false);
  assert.match(plan.error || '', /cannot be less/i);
});

test('2c. JazzCash, Bank, and Online Account map to compatible receiving accounts', () => {
  for (const [mode, expectedName] of [
    ['JAZZCASH', 'QAA JazzCash Wallet'],
    ['BANK', 'QA HBL Bank 135064'],
    ['ONLINE_ACCOUNT', 'QA HBL Bank 135064'],
  ] as const) {
    const plan = buildValidatedPaymentPlan({
      settlementType: 'FULL',
      paymentMode: mode,
      grandTotal: 135,
      partialAmountInput: '',
      selectedCashAccountId: 'acc-cash',
      selectedDigitalAccountId: resolveAcc(mode),
      cashTendered: '',
      splitRows: [],
      accounts,
      isAccountCompatible: isCompat,
      isWalkIn: true,
      hasSelectedCustomer: false,
    });
    assert.equal(plan.valid, true, `${mode} should be valid`);
    assert.equal(plan.allocations[0].paymentMethod, mode);
    assert.equal(plan.allocations[0].paymentAccountName, expectedName);
    assert.equal(plan.allocations[0].appliedAmount, 135);
  }
});

test('2d. Split Pay Rs 50 Cash + Rs 85 JazzCash after Rs 15 / 10% discount produces exact 2-leg plan', () => {
  const cart = [
    {
      id: 'c1',
      productId: 'p-manual',
      productName: 'QA Manual Test Product',
      sku: 'ACC-0003',
      quantity: 1,
      unitSalePrice: 150,
      discountType: 'PERCENTAGE' as const,
      discountValue: 10,
      taxMode: 'NO_TAX' as const,
      taxRate: 0,
      costBasisSnapshot: 100,
      selectedDeviceIds: [],
      imeis: [],
      availableBranchStock: 1,
    },
  ];
  const calc = salesCalculationService.calculateCartTotals(cart, 'FIXED', 0, []);
  // Wait: line disc 10% on 150 = 15 -> grandTotal = 135; verify invoice 10% too:
  const calcInv = salesCalculationService.calculateCartTotals(
    [{ ...cart[0], discountType: 'FIXED', discountValue: 0 }],
    'PERCENTAGE',
    10,
    []
  );
  assert.equal(calc.grandTotal, 135);
  assert.equal(calcInv.invoiceDiscountAmount, 15);
  assert.equal(calcInv.grandTotal, 135);

  const splitRows: SplitRowDraft[] = [
    { id: 'r1', paymentMethod: 'CASH', paymentAccountId: 'acc-cash', appliedAmount: '50', tenderedAmount: '100' },
    { id: 'r2', paymentMethod: 'JAZZCASH', paymentAccountId: 'acc-jazz', appliedAmount: '85', tenderedAmount: '' },
  ];
  const plan = buildValidatedPaymentPlan({
    settlementType: 'FULL',
    paymentMode: 'SPLIT',
    grandTotal: calcInv.grandTotal,
    partialAmountInput: '',
    selectedCashAccountId: 'acc-cash',
    selectedDigitalAccountId: 'acc-bank',
    cashTendered: '',
    splitRows,
    accounts,
    isAccountCompatible: isCompat,
    isWalkIn: true,
    hasSelectedCustomer: false,
  });
  assert.equal(plan.valid, true);
  assert.equal(plan.allocations.length, 2);
  assert.equal(plan.allocations[0].paymentMethod, 'CASH');
  assert.equal(plan.allocations[0].paymentAccountName, 'QAA Cash Till');
  assert.equal(plan.allocations[0].appliedAmount, 50);
  assert.equal(plan.allocations[0].tenderedAmount, 100);
  assert.equal(plan.allocations[0].changeAmount, 50);
  assert.equal(plan.allocations[1].paymentMethod, 'JAZZCASH');
  assert.equal(plan.allocations[1].paymentAccountName, 'QAA JazzCash Wallet');
  assert.equal(plan.allocations[1].appliedAmount, 85);
  assert.equal(plan.totalAllocated, 135);
  assert.equal(plan.outstandingAmount, 0);
});

test('2e. Split Pay rejects unbalanced total after discount change and rejects < 2 positive rows', () => {
  const splitRows: SplitRowDraft[] = [
    { id: 'r1', paymentMethod: 'CASH', paymentAccountId: 'acc-cash', appliedAmount: '50', tenderedAmount: '' },
    { id: 'r2', paymentMethod: 'JAZZCASH', paymentAccountId: 'acc-jazz', appliedAmount: '85', tenderedAmount: '' },
  ];
  const changedTotalPlan = buildValidatedPaymentPlan({
    settlementType: 'FULL',
    paymentMode: 'SPLIT',
    grandTotal: 150, // discount removed
    partialAmountInput: '',
    selectedCashAccountId: 'acc-cash',
    selectedDigitalAccountId: 'acc-bank',
    cashTendered: '',
    splitRows,
    accounts,
    isAccountCompatible: isCompat,
    isWalkIn: true,
    hasSelectedCustomer: false,
  });
  assert.equal(changedTotalPlan.valid, false);
  assert.match(changedTotalPlan.error || '', /150/);

  const singleRowPlan = buildValidatedPaymentPlan({
    settlementType: 'FULL',
    paymentMode: 'SPLIT',
    grandTotal: 135,
    partialAmountInput: '',
    selectedCashAccountId: 'acc-cash',
    selectedDigitalAccountId: 'acc-bank',
    cashTendered: '',
    splitRows: [
      { id: 'r1', paymentMethod: 'CASH', paymentAccountId: 'acc-cash', appliedAmount: '135', tenderedAmount: '' },
      { id: 'r2', paymentMethod: 'JAZZCASH', paymentAccountId: 'acc-jazz', appliedAmount: '0', tenderedAmount: '' },
    ],
    accounts,
    isAccountCompatible: isCompat,
    isWalkIn: true,
    hasSelectedCustomer: false,
  });
  assert.equal(singleRowPlan.valid, false);
  assert.match(singleRowPlan.error || '', /at least 2/i);
});

test('2f. Unpaid Credit & Partial Pay enforce registered customer and exact outstanding balance', () => {
  const walkinUnpaid = buildValidatedPaymentPlan({
    settlementType: 'UNPAID',
    paymentMode: 'CASH',
    grandTotal: 135,
    partialAmountInput: '',
    selectedCashAccountId: 'acc-cash',
    selectedDigitalAccountId: '',
    cashTendered: '',
    splitRows: [],
    accounts,
    isAccountCompatible: isCompat,
    isWalkIn: true,
    hasSelectedCustomer: false,
  });
  assert.equal(walkinUnpaid.valid, false);

  const custPartial = buildValidatedPaymentPlan({
    settlementType: 'PARTIAL',
    paymentMode: 'SPLIT',
    grandTotal: 135,
    partialAmountInput: '100',
    selectedCashAccountId: 'acc-cash',
    selectedDigitalAccountId: 'acc-bank',
    cashTendered: '',
    splitRows: [
      { id: 'r1', paymentMethod: 'CASH', paymentAccountId: 'acc-cash', appliedAmount: '40', tenderedAmount: '' },
      { id: 'r2', paymentMethod: 'JAZZCASH', paymentAccountId: 'acc-jazz', appliedAmount: '60', tenderedAmount: '' },
    ],
    accounts,
    isAccountCompatible: isCompat,
    isWalkIn: false,
    hasSelectedCustomer: true,
  });
  assert.equal(custPartial.valid, true);
  assert.equal(custPartial.targetPayAmount, 100);
  assert.equal(custPartial.outstandingAmount, 35);
});

// --- FIX 3: Idempotency / Retry / Timeout Safety ---
test('3a. Identical retry keeps exact same idempotencyKey; material change rotates key', () => {
  const basePayload = {
    branchId: 'QAA',
    shiftId: 'SHF-1',
    customerName: 'Walk-in Customer',
    discountAmount: 15,
    lines: [{ productId: 'p1', quantity: 1, unitPrice: 150, discountAmt: 0 }],
    payments: [
      { paymentAccountId: 'acc-cash', paymentMethod: 'CASH', appliedAmount: 50 },
      { paymentAccountId: 'acc-jazz', paymentMethod: 'JAZZCASH', appliedAmount: 85 },
    ],
  };
  const fp1 = computeSaleRequestFingerprint(basePayload);
  const first = resolveSaleIdempotencyKey({ key: '', fingerprint: '' }, fp1, () => 'KEY-1');
  assert.equal(first.key, 'KEY-1');
  assert.equal(first.rotated, false);

  // Exact retry
  const retry = resolveSaleIdempotencyKey(first, fp1, () => 'KEY-2');
  assert.equal(retry.key, 'KEY-1');
  assert.equal(retry.rotated, false);

  // Material change (discount changed 15 -> 0)
  const fpChangedDisc = computeSaleRequestFingerprint({ ...basePayload, discountAmount: 0 });
  const afterDisc = resolveSaleIdempotencyKey(first, fpChangedDisc, () => 'KEY-2');
  assert.equal(afterDisc.key, 'KEY-2');
  assert.equal(afterDisc.rotated, true);

  // Material change (split allocation changed)
  const fpChangedSplit = computeSaleRequestFingerprint({
    ...basePayload,
    payments: [
      { paymentAccountId: 'acc-cash', paymentMethod: 'CASH', appliedAmount: 60 },
      { paymentAccountId: 'acc-jazz', paymentMethod: 'JAZZCASH', appliedAmount: 75 },
    ],
  });
  const afterSplit = resolveSaleIdempotencyKey(first, fpChangedSplit, () => 'KEY-3');
  assert.equal(afterSplit.key, 'KEY-3');
  assert.equal(afterSplit.rotated, true);
});

test('3b. Ambiguous timeout / network / 5xx detection vs definite 4xx rejection', () => {
  assert.equal(isAmbiguousPostError({ code: 'TIMEOUT', status: 0 }), true);
  assert.equal(isAmbiguousPostError({ code: 'NETWORK_ERROR', status: 0 }), true);
  assert.equal(isAmbiguousPostError({ status: 408 }), true);
  assert.equal(isAmbiguousPostError({ status: 503 }), true);
  assert.equal(isAmbiguousPostError({ code: 'VALIDATION_ERROR', status: 400 }), false);
  assert.equal(isAmbiguousPostError({ code: 'FORBIDDEN', status: 403 }), false);
  assert.equal(isAmbiguousPostError({ code: 'INSUFFICIENT_STOCK', status: 400 }), false);
});

test('3c. Timeout reconciliation matches committed sale by idempotencyKey without duplicate post', () => {
  const serverSales = [
    { id: 's1', invoiceNo: 'INV-1', idempotencyKey: 'SALE-OLD' },
    { id: 's2', invoiceNo: 'INV-2', idempotencyKey: 'SALE-TIMEOUT-1' },
  ];
  assert.equal(reconcileSaleByIdempotencyKey(serverSales, 'SALE-TIMEOUT-1')?.invoiceNo, 'INV-2');
  assert.equal(reconcileSaleByIdempotencyKey(serverSales, 'SALE-MISSING'), null);
});

console.log(`\nPHASE 3 POS CHECKOUT SAFETY: ${passed}/${passed} PASSED`);
