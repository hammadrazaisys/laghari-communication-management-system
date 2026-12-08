/**
 * Centralized Financial Calculations & Fee Handling Helpers
 * Ensures consistent math across Management and Sales portals without manual inline formulas.
 */

export type FeeChargeMethod = 'FIXED' | 'PERCENTAGE' | 'SLAB' | 'MANUAL';
export type FeeHandlingMode = 'ADD_ON_TOP' | 'DEDUCT_FROM_PAYOUT';

export interface FeeSlabTier {
  id: string;
  fromAmount: number;
  toAmount: number;
  fee: number;
}

export interface FeeRule {
  id: string;
  name: string;
  provider: 'JazzCash' | 'Easypaisa' | 'Bank' | 'Other';
  transactionType: 'SEND_MONEY' | 'CASH_OUT' | 'ACCOUNT_SERVICE' | 'OTHER';
  chargeMethod: FeeChargeMethod;
  handlingMode: FeeHandlingMode;
  fixedFee?: number;
  percentageRate?: number;
  minFee?: number;
  maxFee?: number;
  slabs?: FeeSlabTier[];
  status: 'ACTIVE' | 'INACTIVE';
  branchId?: string | null; // null = global company rule
  notes?: string;
  updatedAt?: string;
}

export interface CalculateFeeParams {
  provider?: string;
  transactionType?: string;
  amount: number;
  rule?: FeeRule | null;
  manualFee?: number;
}

export interface FeeCalculationResult {
  feeAmount: number;
  suggestedRuleFee: number;
  isManualOverride: boolean;
  handlingMode: FeeHandlingMode;
  customerPays: number;
  customerReceives: number;
  serviceAmount: number;
  ruleAppliedName: string;
  chargeMethod: FeeChargeMethod;
}

/**
 * Centralized calculation helper for service fees.
 * Fee Rule supplies the suggested default; explicit `manualFee` (manual service charge)
 * always takes precedence when provided so operators have full manual pricing flexibility.
 */
export function calculateServiceFee(params: CalculateFeeParams): FeeCalculationResult {
  const { amount, rule, manualFee } = params;
  const numAmount = Math.max(0, Number(amount) || 0);

  let suggestedRuleFee = 0;

  if (rule && rule.status === 'ACTIVE') {
    switch (rule.chargeMethod) {
      case 'FIXED':
        suggestedRuleFee = Number(rule.fixedFee) || 0;
        break;

      case 'PERCENTAGE': {
        const pct = (Number(rule.percentageRate) || 0) / 100;
        let rawFee = numAmount * pct;
        if (rule.minFee !== undefined && rule.minFee > 0) {
          rawFee = Math.max(rawFee, rule.minFee);
        }
        if (rule.maxFee !== undefined && rule.maxFee > 0) {
          rawFee = Math.min(rawFee, rule.maxFee);
        }
        suggestedRuleFee = Math.round(rawFee);
        break;
      }

      case 'SLAB': {
        if (rule.slabs && rule.slabs.length > 0) {
          const matched = rule.slabs.find(
            (s) => numAmount >= s.fromAmount && numAmount <= s.toAmount
          );
          if (matched) {
            suggestedRuleFee = matched.fee;
          } else {
            const sorted = [...rule.slabs].sort((a, b) => a.fromAmount - b.fromAmount);
            if (numAmount < sorted[0].fromAmount) {
              suggestedRuleFee = sorted[0].fee;
            } else {
              suggestedRuleFee = sorted[sorted.length - 1].fee;
            }
          }
        }
        break;
      }

      case 'MANUAL':
      default:
        suggestedRuleFee = Number(manualFee) || 0;
        break;
    }
  }

  const hasExplicitManualOverride =
    manualFee !== undefined && manualFee !== null && !Number.isNaN(Number(manualFee));
  const feeAmount = roundMoney(
    Math.max(0, hasExplicitManualOverride ? Number(manualFee) : suggestedRuleFee)
  );

  const handlingMode = rule?.handlingMode || 'ADD_ON_TOP';

  let customerPays = numAmount;
  let customerReceives = numAmount;

  if (handlingMode === 'ADD_ON_TOP') {
    customerPays = roundMoney(numAmount + feeAmount);
    customerReceives = numAmount;
  } else {
    customerPays = numAmount;
    customerReceives = roundMoney(Math.max(0, numAmount - feeAmount));
  }

  return {
    feeAmount,
    suggestedRuleFee: roundMoney(suggestedRuleFee),
    isManualOverride: hasExplicitManualOverride,
    handlingMode,
    customerPays,
    customerReceives,
    serviceAmount: numAmount,
    ruleAppliedName: hasExplicitManualOverride
      ? rule
        ? `${rule.name} (Manual Override)`
        : 'Manual Service Charge'
      : rule?.name || 'Manual / Default',
    chargeMethod: hasExplicitManualOverride ? 'MANUAL' : rule?.chargeMethod || 'MANUAL',
  };
}

/**
 * Canonical Account Balance Formula:
 * Expected Account Balance = Opening Balance + Money In - Money Out + Approved Adjustments
 */
export function calculateAccountBalance(params: {
  openingBalance: number;
  totalMoneyIn: number;
  totalMoneyOut: number;
  approvedAdjustments?: number;
}): number {
  const { openingBalance, totalMoneyIn, totalMoneyOut, approvedAdjustments = 0 } = params;
  return Number(openingBalance || 0) + Number(totalMoneyIn || 0) - Number(totalMoneyOut || 0) + Number(approvedAdjustments || 0);
}

export interface MoneyServiceCalculationParams {
  transactionType: 'SEND_MONEY' | 'CASH_OUT' | 'SERVICE_TRANSFER' | 'OTHER_SERVICE';
  serviceAmount: number;
  feeRule?: FeeRule | null;
  handlingMode?: FeeHandlingMode;
  manualFee?: number;
  direction?: 'OUTBOUND' | 'INBOUND' | 'ACCOUNT_TO_ACCOUNT';
  hasDestinationAccount?: boolean;
}

export interface MoneyServiceCalculationResult {
  serviceAmount: number;
  feeAmount: number;
  suggestedRuleFee: number;
  isManualOverride: boolean;
  customerPays: number;
  customerReceives: number;
  cashEffect: number; // effect on physical till cash
  walletEffect: number; // effect on primary/From digital wallet/account
  destinationWalletEffect: number; // effect on To digital wallet/account (for ACCOUNT_TO_ACCOUNT customer transfers)
  feeIncome: number; // classified fee revenue (tax = 0)
  handlingMode: FeeHandlingMode;
  ruleAppliedName: string;
}

/**
 * Standardized money service transaction calculation engine.
 * Ensures consistent accounting and strictly prevents fee double-counting.
 */
export function calculateMoneyServiceTransaction(
  params: MoneyServiceCalculationParams
): MoneyServiceCalculationResult {
  const {
    transactionType,
    serviceAmount,
    feeRule,
    manualFee,
    direction,
    hasDestinationAccount,
  } = params;
  const numAmount = roundMoney(Math.max(0, Number(serviceAmount) || 0));

  // Determine appropriate default handling mode
  const defaultHandling: FeeHandlingMode =
    transactionType === 'CASH_OUT' || direction === 'INBOUND'
      ? 'DEDUCT_FROM_PAYOUT'
      : 'ADD_ON_TOP';

  const effectiveHandling = params.handlingMode || feeRule?.handlingMode || defaultHandling;

  // Calculate base fee (with explicit manualFee override respected)
  const feeResult = calculateServiceFee({
    amount: numAmount,
    rule: feeRule,
    manualFee,
  });

  const feeAmount = feeResult.feeAmount;

  let customerPays = numAmount;
  let customerReceives = numAmount;
  let cashEffect = 0;
  let walletEffect = 0;
  let destinationWalletEffect = 0;

  if (
    (transactionType === 'SERVICE_TRANSFER' || transactionType === 'OTHER_SERVICE') &&
    (direction === 'ACCOUNT_TO_ACCOUNT' || hasDestinationAccount)
  ) {
    // Customer Account-to-Account Transfer (e.g. Easypaisa -> JazzCash):
    // From Account decreases by principal (-numAmount); To Account receives (+numAmount).
    // Shop collects the service charge in Cash/Fee Account (+feeAmount); Principal is NOT revenue.
    customerPays = roundMoney(feeAmount);
    customerReceives = numAmount;
    walletEffect = -numAmount;
    destinationWalletEffect = numAmount;
    cashEffect = feeAmount;
  } else if (transactionType === 'SEND_MONEY' || direction === 'OUTBOUND') {
    if (effectiveHandling === 'ADD_ON_TOP') {
      customerPays = roundMoney(numAmount + feeAmount);
      customerReceives = numAmount;
    } else {
      customerPays = numAmount;
      customerReceives = roundMoney(Math.max(0, numAmount - feeAmount));
    }

    cashEffect = customerPays;
    walletEffect = -numAmount;
  } else if (transactionType === 'CASH_OUT' || direction === 'INBOUND') {
    if (effectiveHandling === 'DEDUCT_FROM_PAYOUT') {
      customerPays = numAmount;
      customerReceives = roundMoney(Math.max(0, numAmount - feeAmount));
    } else {
      customerPays = roundMoney(numAmount + feeAmount);
      customerReceives = numAmount;
    }

    walletEffect = numAmount;
    cashEffect = -customerReceives;
  } else {
    if (effectiveHandling === 'ADD_ON_TOP') {
      customerPays = roundMoney(numAmount + feeAmount);
      customerReceives = numAmount;
      cashEffect = customerPays;
      walletEffect = -numAmount;
    } else {
      customerPays = numAmount;
      customerReceives = roundMoney(Math.max(0, numAmount - feeAmount));
      walletEffect = numAmount;
      cashEffect = -customerReceives;
    }
  }

  return {
    serviceAmount: numAmount,
    feeAmount,
    suggestedRuleFee: feeResult.suggestedRuleFee,
    isManualOverride: feeResult.isManualOverride,
    customerPays,
    customerReceives,
    cashEffect,
    walletEffect,
    destinationWalletEffect,
    feeIncome: feeAmount,
    handlingMode: effectiveHandling,
    ruleAppliedName: feeResult.ruleAppliedName,
  };
}

/**
 * Canonical 2-decimal monetary rounding helper used across all accounting & report calculations.
 */
export function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}
