function computeInitialPaidNow(invoice: {
  payments: Array<{
    appliedAmount?: number;
    amount?: number;
    paymentSource?: 'INITIAL_CHECKOUT' | 'LATER_COLLECTION';
    isReversed?: boolean;
    status?: string;
  }>;
}): number {
  return invoice.payments
    .filter((p) => {
      if (p.isReversed || p.status === 'REVERSED' || p.status === 'VOIDED') {
        return false;
      }
      if (p.paymentSource === 'LATER_COLLECTION') {
        return false;
      }
      return true;
    })
    .reduce((sum, p) => sum + (Number(p.appliedAmount ?? p.amount) || 0), 0);
}

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
}

// 1. Full split payment (Cash 2000 + JazzCash 2000)
assert(
  computeInitialPaidNow({
    payments: [
      { appliedAmount: 2000, paymentSource: 'INITIAL_CHECKOUT' },
      { appliedAmount: 2000, paymentSource: 'INITIAL_CHECKOUT' },
    ],
  }) === 4000,
  'Full split payment Paid Now must be 4000'
);

// 2. Subsequent collection occurring within 5 seconds (even 0ms) must NOT be counted as initial Paid Now
assert(
  computeInitialPaidNow({
    payments: [
      { appliedAmount: 2000, paymentSource: 'INITIAL_CHECKOUT' },
      { appliedAmount: 2000, paymentSource: 'LATER_COLLECTION' },
    ],
  }) === 2000,
  'LATER_COLLECTION must be excluded from initial Paid Now regardless of timestamp'
);

// 3. Reversed/voided payment excluded
assert(
  computeInitialPaidNow({
    payments: [
      { appliedAmount: 2000, paymentSource: 'INITIAL_CHECKOUT' },
      { appliedAmount: 2000, paymentSource: 'INITIAL_CHECKOUT', status: 'REVERSED' },
    ],
  }) === 2000,
  'Reversed payment must be excluded from Paid Now'
);

console.log('BUG-017 DETERMINISTIC VERIFICATION PASSED: All assertions succeeded.');
