/**
 * POS, Sales Invoices, Customers, Payments, Returns & Reversals Types
 * Laghari Communication Management System
 */

import type { ConsumedFifoLayerBreakdown } from './inventory';

export interface Customer {
  id: string;
  name: string;
  mobile: string;
  alternateMobile?: string;
  cnic?: string;
  address?: string;
  notes?: string;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
  createdBy: string;
}

export type DiscountType = 'FIXED' | 'PERCENTAGE';
export type TaxMode = 'NO_TAX' | 'EXCLUSIVE' | 'INCLUSIVE';

export interface TaxRuleSnapshot {
  taxRuleId?: string;
  taxName: string;
  taxRate: number; // e.g. 0, 5, 15, 17%
  taxMode: TaxMode;
  taxAmount: number;
}

export interface DiscountSnapshot {
  discountType: DiscountType;
  discountValue: number;
  discountAmount: number;
  approvedBy?: string;
}

export type SalesInvoiceStatus = 'PAID' | 'PARTIALLY_PAID' | 'PARTIAL' | 'UNPAID' | 'REVERSED';
export type SalesInvoiceReturnStatus = 'NOT_RETURNED' | 'PARTIALLY_RETURNED' | 'FULLY_RETURNED';

export interface SalesInvoiceLine {
  id: string;
  invoiceId: string;
  productId: string;
  productName: string;
  sku: string;
  barcode?: string;
  quantity: number;
  unitSalePrice: number;
  lineGross: number; // quantity * unitSalePrice
  discount: DiscountSnapshot;
  lineDiscountAmount: number;
  invoiceDiscountAllocated?: number; // Proportional share of invoice-level discount before tax
  lineNetBeforeTax: number;
  tax: TaxRuleSnapshot;
  lineTax: number;
  lineTotal: number; // lineNetBeforeTax + lineTax
  unitCostSnapshot: number;
  lineCOGS: number;
  consumedLayers?: ConsumedFifoLayerBreakdown[];
  selectedDeviceIds?: string[];
  deviceCostSnapshots?: number[];
  imeis?: string[];
  returnedQuantity: number;
  returnedDeviceIds?: string[];
  reversedQuantity?: number;
  reversedDeviceIds?: string[];
}

export type SalesPaymentMethod =
  | 'CASH'
  | 'BANK'
  | 'JAZZCASH'
  | 'EASYPAISA'
  | 'ONLINE_ACCOUNT'
  | 'OTHER';

export type SalesPaymentSourceType = 'POS_SALE_PAYMENT' | 'LATER_CUSTOMER_PAYMENT';

export interface PaymentAllocation {
  paymentMethod: SalesPaymentMethod;
  paymentAccountId: string;
  appliedAmount: number;
  tenderedAmount?: number;
  changeAmount?: number;
  reference?: string;
  notes?: string;
}

export interface SalesPaymentInput {
  paymentAccountId: string;
  paymentMethod?: SalesPaymentMethod | string;
  method?: string;
  appliedAmount?: number;
  amount?: number;
  tenderedAmount?: number;
  reference?: string;
  notes?: string;
}

export interface SalesPayment {
  id: string;
  paymentId: string;
  receiptNo?: string;
  invoiceId: string;
  invoiceNo: string;
  customerId?: string;
  customerName?: string;
  branchId: string;
  shiftId?: string;
  paymentAccountId: string;
  paymentAccountName: string;
  paymentMethod: SalesPaymentMethod;
  appliedAmount: number; // Amount applied to reduce invoice outstanding
  amount: number; // Alias of appliedAmount for backward compatibility
  tenderedAmount?: number; // Cash tendered (e.g. 2000)
  changeAmount?: number; // Change returned (e.g. 250)
  reference?: string;
  notes?: string;
  actorUserId: string;
  actorUserName: string;
  sourceType: SalesPaymentSourceType;
  paymentSource?: 'INITIAL_CHECKOUT' | 'LATER_COLLECTION' | SalesPaymentSourceType;
  remainingOutstandingAfter: number;
  timestamp: string;
  collectedAt: string;
  idempotencyKey?: string;
}

export type CustomerLedgerEntryType =
  | 'OPENING_RECEIVABLE'
  | 'SALE_INVOICE'
  | 'PAYMENT_RECEIVED'
  | 'RETURN_CREDIT'
  | 'REFUND_PAID'
  | 'CUSTOMER_ADVANCE'
  | 'APPROVED_ADJUSTMENT';

export interface CustomerLedgerEntry {
  id: string;
  customerId: string;
  customerName: string;
  branchId: string;
  timestamp: string;
  entryType: CustomerLedgerEntryType;
  sourceType: string;
  sourceId: string;
  referenceId: string;
  referenceNo: string;
  reference: string;
  description: string;
  debit: number;
  credit: number;
  debitAmount: number;
  creditAmount: number;
  runningBalance: number;
  actorUserId: string;
  actorUserName: string;
  notes?: string;
}

export interface SalesInvoice {
  id: string;
  invoiceNo: string; // e.g. INV-MAIN-000001
  branchId: string;
  branchName: string;
  counterId?: string;
  shiftId: string;
  customerId?: string;
  customerName: string; // 'Walk-in Customer' or named customer
  customerMobile?: string;
  status: SalesInvoiceStatus;
  returnStatus: SalesInvoiceReturnStatus;
  subtotal: number; // sum line gross
  discountTotal: number;
  taxTotal: number;
  grandTotal: number;
  salesRevenue: number; // Net sales before tax (Tax is not income!)
  taxLiability: number; // Separated tax liability
  totalCOGS: number;
  grossRetailProfit: number; // salesRevenue - totalCOGS
  amountPaid: number;
  outstanding: number;
  totalReturnCredit?: number;
  totalRefunded?: number;
  returnCreditsApplied?: number;
  reversedAmount?: number;
  reversedNetSales?: number;
  reversedTax?: number;
  reversedCOGS?: number;
  invoiceDiscountType?: DiscountType;
  invoiceDiscountValue?: number;
  invoiceDiscountAmount?: number;
  lines: SalesInvoiceLine[];
  payments: SalesPayment[];
  notes?: string;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt?: string;
  reversalReason?: string;
  reversedAt?: string;
  reversedBy?: string;
}

export interface CartItem {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  barcode?: string;
  quantity: number;
  unitSalePrice: number;
  discountType: DiscountType;
  discountValue: number;
  taxMode: TaxMode;
  taxRate: number;
  costBasisSnapshot: number;
  deviceCostSnapshots?: number[];
  selectedDeviceIds: string[];
  imeis: string[];
  availableBranchStock: number;
}

export type SalesReturnCondition = 'RETURN_TO_STOCK' | 'DAMAGED_RETURN';
export type VoidReasonType =
  | 'WRONG_ENTRY'
  | 'DUPLICATE_SALE'
  | 'CUSTOMER_PRODUCT_RETURN'
  | 'OTHER';
export type VoidStockDispositionSummary =
  | 'RESTOCK_SELLABLE'
  | 'DAMAGED'
  | 'MIXED'
  | 'WRONG_ENTRY_RESTORE';
export type SalesRefundMethod =
  | 'CASH'
  | 'BANK'
  | 'JAZZCASH'
  | 'EASYPAISA'
  | 'ONLINE_ACCOUNT'
  | 'ORIGINAL_ACCOUNT'
  | 'OTHER_AUTHORIZED_ACCOUNT'
  | 'OTHER'
  | 'NONE';

export interface SalesRefundAllocation {
  paymentAccountId: string;
  paymentAccountName: string;
  paymentMethod: SalesPaymentMethod;
  amount: number;
}

export interface SalesReturnItem {
  invoiceLineId?: string;
  productId: string;
  productName: string;
  quantity: number;
  unitSalePrice: number;
  lineReturnValue: number;
  refundAmount: number;
  netSalesReduction?: number;
  returnStockCondition: SalesReturnCondition;
  deviceIds?: string[];
  imeis?: string[];
  unitCostSnapshot: number;
  cogsReversal: number;
  taxReversal: number;
  damagedWriteOffCost?: number;
  consumedLayers?: ConsumedFifoLayerBreakdown[];
}

export interface SalesReturn {
  id: string;
  returnNo: string; // e.g. SRET-MAIN-000001
  invoiceId: string;
  invoiceNo: string;
  branchId: string;
  customerId?: string;
  customerName: string;
  items: SalesReturnItem[];
  totalReturnValue: number;
  outstandingBefore: number;
  outstandingReduction: number;
  refundDue: number;
  outstandingAfter: number;
  totalRefundAmount: number;
  totalCOGSReversal: number;
  totalTaxReversal: number;
  totalNetSalesReduction: number;
  totalDamagedWriteOffCost?: number;
  refundMethod: SalesRefundMethod;
  refundAccountId: string;
  refundAccountName: string;
  refundAllocations?: SalesRefundAllocation[];
  reason: string;
  narration?: string;
  voidRef?: string;
  voidReasonType?: VoidReasonType;
  stockDispositionSummary?: VoidStockDispositionSummary;
  isFullVoid?: boolean;
  notes?: string;
  userId: string;
  userName: string;
  voidedByUserId?: string;
  voidedByName?: string;
  voidedByRole?: string;
  refundedByUserId?: string;
  refundedByName?: string;
  createdAt: string;
  idempotencyKey?: string;
}

export type SalesReversalStatus =
  | 'PENDING'
  | 'REQUESTED'
  | 'APPROVED'
  | 'POSTED'
  | 'REVERSED'
  | 'REJECTED';

export interface SalesReversalRequest {
  id: string;
  invoiceId: string;
  invoiceNo: string;
  branchId: string;
  reason: string;
  voidReasonType?: VoidReasonType;
  requestedBy: string;
  requestedById?: string;
  requestedByRole?: string;
  requestedAt: string;
  status: SalesReversalStatus;
  approvedBy?: string;
  approvedById?: string;
  approvedAt?: string;
  postedBy?: string;
  postedById?: string;
  postedByRole?: string;
  postedAt?: string;
  rejectedBy?: string;
  rejectedById?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  refundAccountId?: string;
  refundAccountName?: string;
  remainingReversibleValue?: number;
  outstandingBefore?: number;
  outstandingReduction?: number;
  refundDue?: number;
  outstandingAfter?: number;
  reversibleNetSales?: number;
  reversibleTax?: number;
  reversibleCOGS?: number;
}
