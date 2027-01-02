/**
 * Pure payment-account compatibility helpers shared by Sales POS and legacy services.
 * Zero mock state, zero storage, zero network side effects.
 */

export function isAccountCompatibleWithMethod(
  accountOrType: { type: string } | string,
  paymentMethod: string
): boolean {
  const rawType = typeof accountOrType === 'string' ? accountOrType : accountOrType.type;
  const t = (rawType || '').toUpperCase();
  const m = (paymentMethod || '').toUpperCase();
  if (m === 'CASH' || m === 'CASH_DRAWER' || m === 'PHYSICAL_CASH') return t === 'PHYSICAL_CASH';
  if (m === 'JAZZCASH') return t === 'JAZZCASH';
  if (m === 'EASYPAISA') return t === 'EASYPAISA';
  if (m === 'BANK') return t === 'BANK';
  if (m === 'ONLINE_ACCOUNT') return t === 'ONLINE_ACCOUNT' || t === 'BANK';
  return t !== 'PHYSICAL_CASH' && t !== 'LOAD_WALLET';
}

export function formatPaymentLabel(
  payments: Array<{ paymentMethod?: string | null; method?: string | null } | null | undefined>,
  fallbackMethod?: string
): string {
  const legs = Array.isArray(payments)
    ? payments.filter((p): p is { paymentMethod?: string | null; method?: string | null } =>
        Boolean(p && (p.paymentMethod || p.method))
      )
    : [];
  if (legs.length > 1) {
    const methods = Array.from(
      new Set(legs.map((p) => String(p.paymentMethod || p.method).toUpperCase()))
    );
    return methods.length > 1 ? `SPLIT (${methods.join(' + ')})` : `SPLIT (${methods[0]})`;
  }
  if (legs.length === 1) {
    return String(legs[0].paymentMethod || legs[0].method).toUpperCase();
  }
  return fallbackMethod ? String(fallbackMethod).toUpperCase() : 'UNPAID';
}
