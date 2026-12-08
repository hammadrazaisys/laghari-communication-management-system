/**
 * Centralized Easy Load Calculation Engine
 * Supports:
 * - Acquisition Cost Basis & Economic Margin Profit (Selling Price - Cost Basis)
 * - Optional direct customer surcharge (Selling Price - Face Value)
 * - Optional separate provider commission
 * - Strict NO TAX policy
 * - Face Value is airtime float volume, NEVER retail revenue!
 */

export interface EasyLoadCalcInput {
  faceValue: number;
  customerCharged?: number;
  costBasis?: number; // Defaults to faceValue if wallet float was funded at par (1.0)
  providerCommissionRate?: number; // e.g. 0.015 for 1.5%
}

export interface EasyLoadCalcResult {
  faceValue: number;
  costBasis: number;
  customerCharged: number;
  acquisitionMargin: number; // faceValue - costBasis (e.g. 1000 - 980 = 20)
  surchargeIncome: number; // max(0, customerCharged - faceValue) (e.g. 1010 - 1000 = 10)
  marginProfit: number; // customerCharged - costBasis (e.g. 20 or 30)
  serviceFeeIncome: number; // Recognized margin/fee income before separate providerCommission
  providerCommission: number; // Optional separate telecom commission earned
  totalIncome: number; // marginProfit + providerCommission
  taxAmount: 0; // TAX IS OUT OF SCOPE
  loadWalletEffect: number; // - faceValue
  collectionAccountEffect: number; // + customerCharged (when paid in full)
  isValid: boolean;
  error?: string;
}

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function calculateEasyLoadTransaction(input: EasyLoadCalcInput): EasyLoadCalcResult {
  const faceValue = roundMoney(Math.max(0, Number(input.faceValue) || 0));
  const customerCharged =
    input.customerCharged !== undefined
      ? roundMoney(Math.max(0, Number(input.customerCharged) || 0))
      : faceValue;
  const costBasis =
    input.costBasis !== undefined
      ? roundMoney(Math.max(0, Number(input.costBasis) || 0))
      : faceValue;

  if (faceValue <= 0) {
    return {
      faceValue: 0,
      costBasis: 0,
      customerCharged: 0,
      acquisitionMargin: 0,
      surchargeIncome: 0,
      marginProfit: 0,
      serviceFeeIncome: 0,
      providerCommission: 0,
      totalIncome: 0,
      taxAmount: 0,
      loadWalletEffect: 0,
      collectionAccountEffect: 0,
      isValid: false,
      error: 'Face value must be greater than zero.',
    };
  }

  const acquisitionMargin = roundMoney(faceValue - costBasis);
  const surchargeIncome = roundMoney(Math.max(0, customerCharged - faceValue));
  const marginProfit = roundMoney(customerCharged - costBasis);
  // Keep serviceFeeIncome synchronized with economic marginProfit when positive (and matches surcharge when par)
  const serviceFeeIncome = roundMoney(Math.max(0, marginProfit));

  const providerCommission = input.providerCommissionRate
    ? roundMoney(faceValue * input.providerCommissionRate)
    : 0;

  const totalIncome = roundMoney(marginProfit + providerCommission);

  return {
    faceValue,
    costBasis,
    customerCharged,
    acquisitionMargin,
    surchargeIncome,
    marginProfit,
    serviceFeeIncome,
    providerCommission,
    totalIncome,
    taxAmount: 0,
    loadWalletEffect: -faceValue,
    collectionAccountEffect: customerCharged,
    isValid: true,
  };
}
