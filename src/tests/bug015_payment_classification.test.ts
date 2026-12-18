import { getCanonicalInvoicePaymentMethod } from '../services/sales/salesMockService';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
}

// 1. Single CASH collection -> CASH
assert(
  getCanonicalInvoicePaymentMethod({
    payments: [{ paymentMethod: 'CASH' }],
    status: 'PAID',
  }) === 'CASH',
  'Single CASH payment must classify as CASH'
);

// 2. Multiple CASH installments (BUG-015 exact scenario: 20,000 CASH + 20,800 CASH) -> CASH
assert(
  getCanonicalInvoicePaymentMethod({
    payments: [{ paymentMethod: 'CASH' }, { paymentMethod: 'CASH' }],
    status: 'PAID',
  }) === 'CASH',
  'Multiple CASH installments must classify as CASH, not SPLIT'
);

// 3. Multiple JAZZCASH installments -> JAZZCASH
assert(
  getCanonicalInvoicePaymentMethod({
    payments: [{ paymentMethod: 'JAZZCASH' }, { paymentMethod: 'JAZZCASH' }],
    status: 'PAID',
  }) === 'JAZZCASH',
  'Multiple JAZZCASH installments must classify as JAZZCASH'
);

// 4. Multiple EASYPAISA installments -> EASYPAISA
assert(
  getCanonicalInvoicePaymentMethod({
    payments: [{ paymentMethod: 'EASYPAISA' }, { paymentMethod: 'EASYPAISA' }],
    status: 'PARTIALLY_PAID',
  }) === 'EASYPAISA',
  'Multiple EASYPAISA installments must classify as EASYPAISA'
);

// 5. Two or more distinct payment methods -> SPLIT
assert(
  getCanonicalInvoicePaymentMethod({
    payments: [{ paymentMethod: 'CASH' }, { paymentMethod: 'JAZZCASH' }],
    status: 'PAID',
  }) === 'SPLIT',
  'Distinct CASH + JAZZCASH payments must classify as SPLIT'
);

// 6. No payment collections -> CREDIT
assert(
  getCanonicalInvoicePaymentMethod({
    payments: [],
    status: 'UNPAID',
  }) === 'CREDIT',
  'Unpaid invoice with 0 payments must classify as CREDIT'
);

// 7. Reversed / voided collections excluded
assert(
  getCanonicalInvoicePaymentMethod({
    payments: [
      { paymentMethod: 'CASH' },
      { paymentMethod: 'JAZZCASH', status: 'REVERSED' },
      { paymentMethod: 'BANK', isReversed: true },
    ],
    status: 'PAID',
  }) === 'CASH',
  'Reversed/voided collections must be excluded from active classification'
);

console.log('BUG-015 VERIFICATION PASSED: All assertions succeeded.');
