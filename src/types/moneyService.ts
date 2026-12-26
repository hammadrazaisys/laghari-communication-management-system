/**
 * Types and models for the Money Services Transaction Engine.
 * Supports SEND_MONEY, CASH_OUT, SERVICE_TRANSFER, and OTHER_SERVICE.
 * Designed for scanner-ready draft architectures and strict audit attribution.
 */

import { FeeChargeMethod, FeeHandlingMode } from '../utils/financial';

export type MoneyServiceTransactionType =
  | 'SEND_MONEY'
  | 'CASH_OUT'
  | 'SERVICE_TRANSFER'
  | 'OTHER_SERVICE';

export type MoneyServiceDirection = 'OUTBOUND' | 'INBOUND' | 'ACCOUNT_TO_ACCOUNT';

export type MoneyServiceTransactionStatus =
  | 'DRAFT'
  | 'POSTED'
  | 'FAILED'
  | 'CANCELLED'
  | 'REVERSED';

export type MoneyServiceReversalStatus =
  | 'NONE'
  | 'REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'REVERSED';

export type MoneyServiceDraftSource = 'MANUAL' | 'AI_RECEIPT';

export type ReversalReasonCode =
  | 'WRONG_NUMBER'
  | 'DUPLICATE_ENTRY'
  | 'CUSTOMER_CANCELLED'
  | 'INCORRECT_AMOUNT'
  | 'FRAUD_SUSPECT'
  | 'OTHER';

export interface FeeRuleSnapshot {
  feeRuleId?: string;
  feeRuleName: string;
  chargeMethod: FeeChargeMethod;
  handlingMode: FeeHandlingMode;
  rateOrFee?: number;
  isManualOverride?: boolean;
  suggestedRuleFee?: number;
}

export interface MoneyServiceTransaction {
  id: string;
  transactionNo: string; // e.g. TXN-MS-0001
  branchId: string;
  branchName: string;
  counterId: string;
  counterName: string;
  shiftId: string;
  userId: string;
  userName: string;
  userRole: string;

  providerId: string;
  providerName: string; // JazzCash, Easypaisa, Meezan Bank, etc.

  sourceAccountId: string; // The digital wallet/bank account (or From Account in Account-to-Account)
  sourceAccountName: string;
  destinationAccountId?: string; // Optional To Account for Customer Account-to-Account Transfer (e.g. Easypaisa -> JazzCash)
  destinationAccountName?: string;
  cashAccountId: string; // Physical cash till drawer (or fee collection account)
  cashAccountName: string;

  customerId?: string; // Optional registered customer ID when on credit / tracked
  customerName?: string;

  transactionType: MoneyServiceTransactionType;
  direction: MoneyServiceDirection;

  serviceAmount: number; // Principal transaction amount (NEVER business revenue!)
  feeAmount: number; // Service charge / fee charged
  taxAmount?: 0; // Explicitly 0 — TAX IS OUT OF SCOPE
  customerPays: number; // Total cash/amount expected from customer
  customerReceives: number; // Net amount received by customer
  paidAmount?: number; // Cash/digital collected at posting (equals customerPays unless Registered Customer credit)
  outstandingAmount?: number; // Unpaid receivable posted to canonical Customer Ledger
  paymentStatus?: 'PAID' | 'PARTIAL' | 'UNPAID';

  cashEffect: number; // + or - to physical cash drawer / fee collection account
  walletEffect: number; // + or - to digital wallet (source / From account)
  destinationWalletEffect?: number; // + or - to destination / To account (when ACCOUNT_TO_ACCOUNT)
  feeIncome: number; // Fee revenue portion (not double-counted)

  officialReference: string; // TRX ID from JazzCash/Easypaisa/Bank app
  customerMobile: string; // Customer contact/sender
  destinationReference?: string; // Receiver account/mobile/CNIC
  senderReference?: string; // Optional sender CNIC/account

  status: MoneyServiceTransactionStatus;
  feeSnapshot: FeeRuleSnapshot;

  createdAt: string;
  postedAt: string;
  notes?: string;
  attachmentIds?: string[];

  reversalStatus: MoneyServiceReversalStatus;
  reversalRequestId?: string;
  reversalTransactionId?: string;
  reversalReason?: string;
  reversedAt?: string;
  reversedBy?: string;

  idempotencyKey?: string;
  scanId?: string;
}

export interface ReceiptExtractionResult {
  scanId: string;
  sourceImageUri?: string;
  capturedAt: string;
  fileName?: string;
  fileSize?: string;

  detectedProvider: 'JazzCash' | 'Easypaisa' | 'Bank / 1Link' | 'Other';
  providerConfidence: number; // 0 - 100

  officialReference: string;
  referenceConfidence: number;

  transactionDate: string; // YYYY-MM-DD
  dateConfidence: number;
  transactionTime: string; // HH:mm
  timeConfidence: number;

  amount: number;
  amountConfidence: number;

  senderName?: string;
  senderNameConfidence?: number;
  senderMobile?: string;
  senderMobileConfidence?: number;

  recipientName?: string;
  recipientNameConfidence?: number;
  recipientMobile?: string;
  recipientMobileConfidence?: number;

  direction: MoneyServiceDirection;
  directionConfidence: number;

  transactionStatus: 'SUCCESS' | 'COMPLETED' | 'PENDING' | 'FAILED';
  statusConfidence: number;

  transactionTypeSuggestion: MoneyServiceTransactionType;
  typeConfidence: number;

  rawExtractedText: string;
  warnings: string[];
  duplicateCandidate?: {
    transactionId: string;
    transactionNo: string;
    officialReference: string;
    postedAt: string;
    amount: number;
  };
}

export type ScannerDraftStatus =
  | 'CAPTURED'
  | 'EXTRACTED'
  | 'REVIEWED'
  | 'VERIFIED'
  | 'DRAFT'
  | 'POSTED'
  | 'DISCARDED';

export interface MoneyServiceDraft {
  id: string;
  backendDraftId?: string;
  aiExtractionId?: string;
  source: MoneyServiceDraftSource;
  transactionType: MoneyServiceTransactionType;
  provider: string;
  sourceAccountId?: string;
  destinationAccountId?: string;
  serviceAmount?: number;
  feeAmount?: number;
  customerMobile?: string;
  destinationReference?: string;
  senderReference?: string;
  officialReference?: string;
  notes?: string;
  branchId?: string;
  createdByUserId?: string;
  createdByUserName?: string;
  createdByRole?: string;
  createdAt: string;
  status: ScannerDraftStatus;
  postedTransactionId?: string;
  extractedConfidence?: number;
  scanId?: string;
  scanResult?: ReceiptExtractionResult;
}

export interface ServiceFeeIncomeRecord {
  id: string;
  transactionId: string;
  transactionNo: string;
  provider: string;
  transactionType: MoneyServiceTransactionType;
  serviceAmount: number;
  feeAmount: number;
  feeRuleSnapshot: FeeRuleSnapshot;
  branchId: string;
  branchName: string;
  shiftId: string;
  userId: string;
  userName: string;
  dateTime: string;
  status: 'ACTIVE' | 'REVERSED';
}

export interface MoneyServiceReversalRequest {
  id: string;
  transactionId: string;
  transactionNo: string;
  provider: string;
  transactionType: MoneyServiceTransactionType;
  serviceAmount: number;
  feeAmount: number;
  branchId: string;
  branchName: string;
  shiftId: string;
  userId: string;
  userName: string;
  reasonCode: ReversalReasonCode;
  reasonDescription: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  requestedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNotes?: string;
}
