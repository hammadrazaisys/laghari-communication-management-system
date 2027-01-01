/**
 * Pure POS Checkout State, Payment Allocation & Idempotency Helpers
 * Shared single source of truth between Step 4 Review UI and POST /sales payload.
 * Zero mock state, zero localStorage financial persistence.
 */

import { DiscountType, SalesPaymentMethod } from '../../types/sales';

export type PosSettlementType = 'FULL' | 'PARTIAL' | 'UNPAID';
export type PosPaymentMode =
  | 'CASH'
  | 'BANK'
  | 'JAZZCASH'
  | 'EASYPAISA'
  | 'ONLINE_ACCOUNT'
  | 'SPLIT';

export interface SplitRowDraft {
  id: string;
  paymentMethod: SalesPaymentMethod;
  paymentAccountId: string;
  appliedAmount: string;
  tenderedAmount: string;
}

export interface CheckoutAccountRef {
  id: string;
  name: string;
  type: string;
}

export interface ValidatedPaymentAllocation {
  paymentMethod: SalesPaymentMethod;
  paymentAccountId: string;
  paymentAccountName: string;
  appliedAmount: number;
  tenderedAmount?: number;
  changeAmount: number;
}

export interface ValidatedPaymentPlan {
  valid: boolean;
  error: string | null;
  targetPayAmount: number;
  outstandingAmount: number;
  allocations: ValidatedPaymentAllocation[];
  totalAllocated: number;
  totalTendered: number;
  totalChange: number;
}

export interface SaleRequestFingerprintInput {
  branchId: string;
  shiftId: string;
  customerId?: string;
  customerName: string;
  discountAmount: number;
  lines: Array<{
    productId: string;
    quantity: number;
    unitPrice: number;
    discountAmt: number;
    deviceIds?: string[];
  }>;
  payments: Array<{
    paymentAccountId: string;
    paymentMethod: string;
    appliedAmount: number;
    tenderedAmount?: number;
  }>;
}

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function createDefaultSplitRows(
  resolveAccount: (method: SalesPaymentMethod) => string
): SplitRowDraft[] {
  return [
    {
      id: 'split-1',
      paymentMethod: 'CASH',
      paymentAccountId: resolveAccount('CASH'),
      appliedAmount: '',
      tenderedAmount: '',
    },
    {
      id: 'split-2',
      paymentMethod: 'JAZZCASH',
      paymentAccountId: resolveAccount('JAZZCASH'),
      appliedAmount: '',
      tenderedAmount: '',
    },
  ];
}

export function createCleanCheckoutDefaults(
  resolveAccount: (method: SalesPaymentMethod) => string
) {
  return {
    checkoutStep: 1 as 1 | 2 | 3 | 4,
    invoiceDiscountType: 'FIXED' as DiscountType,
    invoiceDiscountValue: 0,
    selectedCustomer: null,
    customerSearch: '',
    isWalkIn: true,
    newCustomerOpen: false,
    newCustomerName: '',
    newCustomerMobile: '',
    quickCustError: null as string | null,
    settlementType: 'FULL' as PosSettlementType,
    partialAmountInput: '',
    paymentMode: 'CASH' as PosPaymentMode,
    selectedCashAccountId: resolveAccount('CASH'),
    selectedDigitalAccountId: resolveAccount('BANK'),
    cashTendered: '',
    splitRows: createDefaultSplitRows(resolveAccount),
    checkoutError: null as string | null,
    saleIdempotencyKey: '',
    saleFingerprint: '',
    timeoutPendingKey: null as string | null,
    timeoutPendingFingerprint: null as string | null,
  };
}

export function buildValidatedPaymentPlan(params: {
  settlementType: PosSettlementType;
  paymentMode: PosPaymentMode;
  grandTotal: number;
  partialAmountInput: string;
  selectedCashAccountId: string;
  selectedDigitalAccountId: string;
  cashTendered: string;
  splitRows: SplitRowDraft[];
  accounts: CheckoutAccountRef[];
  isAccountCompatible: (account: CheckoutAccountRef, method: string) => boolean;
  isWalkIn: boolean;
  hasSelectedCustomer: boolean;
}): ValidatedPaymentPlan {
  const grandTotal = roundMoney(params.grandTotal);
  const targetPayAmount =
    params.settlementType === 'UNPAID'
      ? 0
      : params.settlementType === 'PARTIAL'
        ? roundMoney(Number(params.partialAmountInput) || 0)
        : grandTotal;

  const emptyFailure = (error: string): ValidatedPaymentPlan => ({
    valid: false,
    error,
    targetPayAmount,
    outstandingAmount: Math.max(0, roundMoney(grandTotal - targetPayAmount)),
    allocations: [],
    totalAllocated: 0,
    totalTendered: 0,
    totalChange: 0,
  });

  if (params.settlementType !== 'FULL' && (params.isWalkIn || !params.hasSelectedCustomer)) {
    return emptyFailure(
      'Partial and unpaid credit sales require a registered customer. Select a customer in Step 2.'
    );
  }

  if (
    params.settlementType === 'PARTIAL' &&
    (targetPayAmount <= 0 || targetPayAmount >= grandTotal)
  ) {
    return emptyFailure(
      `Partial payment must be between Rs 1 and Rs ${Math.max(0, roundMoney(grandTotal - 0.01)).toLocaleString()}. Use Credit Unpaid for Rs 0 upfront.`
    );
  }

  if (targetPayAmount === 0) {
    return {
      valid: true,
      error: null,
      targetPayAmount: 0,
      outstandingAmount: grandTotal,
      allocations: [],
      totalAllocated: 0,
      totalTendered: 0,
      totalChange: 0,
    };
  }

  const allocations: ValidatedPaymentAllocation[] = [];

  if (params.paymentMode === 'CASH') {
    const cashAcc =
      params.accounts.find(
        (a) => a.id === params.selectedCashAccountId && a.type === 'PHYSICAL_CASH'
      ) || params.accounts.find((a) => a.type === 'PHYSICAL_CASH');
    if (!cashAcc) {
      return emptyFailure('No authorized Cash account configured in this branch for your user.');
    }
    const rawTendered = Number(params.cashTendered);
    const tendered =
      params.cashTendered.trim() !== '' && Number.isFinite(rawTendered) && rawTendered > 0
        ? roundMoney(rawTendered)
        : targetPayAmount;
    if (tendered < targetPayAmount) {
      return emptyFailure(
        `Cash tendered (Rs ${tendered.toLocaleString()}) cannot be less than amount due now (Rs ${targetPayAmount.toLocaleString()}).`
      );
    }
    allocations.push({
      paymentMethod: 'CASH',
      paymentAccountId: cashAcc.id,
      paymentAccountName: cashAcc.name,
      appliedAmount: targetPayAmount,
      tenderedAmount: tendered,
      changeAmount: tendered > targetPayAmount ? roundMoney(tendered - targetPayAmount) : 0,
    });
  } else if (
    params.paymentMode === 'BANK' ||
    params.paymentMode === 'JAZZCASH' ||
    params.paymentMode === 'EASYPAISA' ||
    params.paymentMode === 'ONLINE_ACCOUNT'
  ) {
    const digAcc = params.accounts.find(
      (a) =>
        a.id === params.selectedDigitalAccountId &&
        params.isAccountCompatible(a, params.paymentMode)
    );
    if (!digAcc) {
      return emptyFailure(
        `No authorized ${params.paymentMode.replace(/_/g, ' ')} account configured in this branch.`
      );
    }
    allocations.push({
      paymentMethod: params.paymentMode,
      paymentAccountId: digAcc.id,
      paymentAccountName: digAcc.name,
      appliedAmount: targetPayAmount,
      changeAmount: 0,
    });
  } else if (params.paymentMode === 'SPLIT') {
    const activeRows = params.splitRows
      .map((r) => {
        const amt = roundMoney(Number(r.appliedAmount) || 0);
        const rawTend = Number(r.tenderedAmount);
        const tend =
          r.paymentMethod === 'CASH' &&
          r.tenderedAmount.trim() !== '' &&
          Number.isFinite(rawTend) &&
          rawTend > 0
            ? roundMoney(rawTend)
            : undefined;
        return { ...r, amt, tend };
      })
      .filter((r) => r.amt > 0);

    if (activeRows.length < 2) {
      return emptyFailure('Split payment requires at least 2 active payment rows with amount > 0.');
    }

    for (const row of activeRows) {
      const acc = params.accounts.find((a) => a.id === row.paymentAccountId);
      if (!acc || !params.isAccountCompatible(acc, row.paymentMethod)) {
        return emptyFailure(
          `Select an authorized ${row.paymentMethod.replace(/_/g, ' ')} receiving account for split payment.`
        );
      }
      if (row.paymentMethod === 'CASH' && row.tend !== undefined && row.tend < row.amt) {
        return emptyFailure(
          `Cash tendered (Rs ${row.tend.toLocaleString()}) cannot be less than allocated cash amount (Rs ${row.amt.toLocaleString()}).`
        );
      }
      allocations.push({
        paymentMethod: row.paymentMethod,
        paymentAccountId: acc.id,
        paymentAccountName: acc.name,
        appliedAmount: row.amt,
        tenderedAmount: row.paymentMethod === 'CASH' ? row.tend : undefined,
        changeAmount:
          row.paymentMethod === 'CASH' && row.tend !== undefined && row.tend > row.amt
            ? roundMoney(row.tend - row.amt)
            : 0,
      });
    }

    const splitSum = roundMoney(allocations.reduce((s, r) => s + r.appliedAmount, 0));
    if (splitSum > grandTotal) {
      return emptyFailure(
        `Split payments sum (Rs ${splitSum.toLocaleString()}) cannot exceed Grand Total (Rs ${grandTotal.toLocaleString()}).`
      );
    }
    if (splitSum !== targetPayAmount) {
      return emptyFailure(
        `Split payments sum (Rs ${splitSum.toLocaleString()}) must equal collected amount (Rs ${targetPayAmount.toLocaleString()}).`
      );
    }
  }

  const totalAllocated = roundMoney(allocations.reduce((s, r) => s + r.appliedAmount, 0));
  const totalTendered = roundMoney(
    allocations.reduce((s, r) => s + (r.tenderedAmount !== undefined ? r.tenderedAmount : 0), 0)
  );
  const totalChange = roundMoney(allocations.reduce((s, r) => s + r.changeAmount, 0));

  return {
    valid: true,
    error: null,
    targetPayAmount,
    outstandingAmount: Math.max(0, roundMoney(grandTotal - totalAllocated)),
    allocations,
    totalAllocated,
    totalTendered,
    totalChange,
  };
}

export function generateSaleIdempotencyKey(): string {
  return `SALE-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
}

export function computeSaleRequestFingerprint(input: SaleRequestFingerprintInput): string {
  const canonical = {
    branchId: input.branchId,
    shiftId: input.shiftId,
    customerId: input.customerId || null,
    customerName: input.customerName || 'Walk-in Customer',
    discountAmount: roundMoney(input.discountAmount),
    lines: input.lines
      .map((l) => ({
        productId: l.productId,
        quantity: l.quantity,
        unitPrice: roundMoney(l.unitPrice),
        discountAmt: roundMoney(l.discountAmt),
        deviceIds: [...(l.deviceIds || [])].sort(),
      }))
      .sort((a, b) => a.productId.localeCompare(b.productId)),
    payments: input.payments.map((p) => ({
      paymentAccountId: p.paymentAccountId,
      paymentMethod: p.paymentMethod,
      appliedAmount: roundMoney(p.appliedAmount),
      tenderedAmount: p.tenderedAmount !== undefined ? roundMoney(p.tenderedAmount) : null,
    })),
  };
  return JSON.stringify(canonical);
}

export function resolveSaleIdempotencyKey(
  current: { key: string; fingerprint: string },
  nextFingerprint: string,
  createKey: () => string = generateSaleIdempotencyKey
): { key: string; fingerprint: string; rotated: boolean } {
  if (current.key && current.fingerprint === nextFingerprint) {
    return { key: current.key, fingerprint: nextFingerprint, rotated: false };
  }
  return { key: createKey(), fingerprint: nextFingerprint, rotated: Boolean(current.key) };
}

export function isAmbiguousPostError(err: any): boolean {
  const code = String(err?.code || '').toUpperCase();
  const status = Number(err?.status);
  if (code === 'TIMEOUT' || code === 'NETWORK_ERROR') return true;
  if (status === 0 || status === 408 || status >= 500) return true;
  return false;
}

export function reconcileSaleByIdempotencyKey<T extends { idempotencyKey?: string | null }>(
  sales: T[],
  idempotencyKey: string
): T | null {
  const clean = (idempotencyKey || '').trim();
  if (!clean) return null;
  return sales.find((s) => s.idempotencyKey === clean) || null;
}
