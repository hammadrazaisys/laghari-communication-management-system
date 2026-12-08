/**
 * Suppliers, Purchases, Supplier Ledger, Supplier Payments, and Purchase Returns Data Types
 * Laghari Communication Management System
 */

export type SupplierBalanceType = 'PAYABLE' | 'ADVANCE' | 'NONE';

export interface Supplier {
  id: string;
  supplierCode: string;
  name: string;
  phone: string;
  alternatePhone?: string;
  email?: string;
  address: string;
  city: string;
  contactPerson: string;
  openingBalance: number;
  openingBalanceType: SupplierBalanceType;
  status: 'ACTIVE' | 'INACTIVE';
  notes?: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export type SupplierLedgerEntryType =
  | 'OPENING_BALANCE'
  | 'CREDIT_PURCHASE'
  | 'SUPPLIER_PAYMENT'
  | 'PURCHASE_RETURN'
  | 'ADJUSTMENT_DEBIT'
  | 'ADJUSTMENT_CREDIT';

export interface SupplierLedgerEntry {
  id: string;
  supplierId: string;
  entryType: SupplierLedgerEntryType;
  reference: string;
  debit: number; // decreases payable (e.g. payment, purchase return)
  credit: number; // increases payable (e.g. credit purchase)
  runningBalance: number; // Positive = Payable, Negative = Advance
  branchId: string;
  userId: string;
  userName?: string;
  createdAt: string;
  notes?: string;
}

export type PurchaseStatus =
  | 'DRAFT'
  | 'POSTED'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'CREDIT'
  | 'REVERSED';

export type PurchasePaymentMode = 'CASH' | 'ONLINE' | 'CREDIT' | 'PARTIAL';

export interface PurchaseItemDevice {
  imei1: string;
  imei2?: string;
  serialNumber?: string;
  condition: 'NEW' | 'USED';
  grade?: string;
  unitCost: number;
  intendedSalePrice?: number;
}

export interface PurchaseItem {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitCost: number;
  lineDiscount?: number;
  tax?: number;
  otherCost?: number;
  lineTotal: number;
  devices?: PurchaseItemDevice[];
  returnedQuantity?: number;
  returnedDeviceIds?: string[];
}

export interface Purchase {
  id: string;
  purchaseNo: string;
  supplierId: string;
  supplierName: string;
  supplierInvoiceNo: string;
  purchaseDate: string;
  branchId: string;
  enteredBy: string;
  userId: string;
  status: PurchaseStatus;
  paymentMode: PurchasePaymentMode;
  paidAmount: number;
  outstandingAmount: number;
  paymentAccountId?: string;
  paymentAccountName?: string;
  subtotal: number;
  discount: number;
  tax: number;
  otherCosts: number;
  grandTotal: number;
  items: PurchaseItem[];
  notes?: string;
  attachmentRef?: string;
  source: 'MANUAL' | 'AI_SUPPLIER_INVOICE';
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseDraft {
  id: string;
  supplierId?: string;
  supplierInvoiceNo?: string;
  purchaseDate?: string;
  branchId?: string;
  items?: PurchaseItem[];
  paymentMode?: PurchasePaymentMode;
  paidAmount?: number;
  paymentAccountId?: string;
  notes?: string;
  source: 'MANUAL' | 'AI_SUPPLIER_INVOICE';
  confidenceScore?: number;
}

export interface SupplierPayment {
  id: string;
  paymentNo: string;
  supplierId: string;
  supplierName: string;
  amount: number;
  paymentAccountId: string;
  paymentAccountName: string;
  paymentDate: string;
  reference: string;
  notes?: string;
  branchId: string;
  userId: string;
  userName: string;
  createdAt: string;
}

export type PurchaseReturnResolutionMode = 'SUPPLIER_CREDIT' | 'IMMEDIATE_REFUND';

export interface PurchaseReturnItem {
  purchaseLineId?: string;
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitCost: number;
  lineTotal: number;
  deviceIds?: string[];
  imeis?: string[];
}

export interface PurchaseReturn {
  id: string;
  returnNo: string;
  purchaseId: string;
  purchaseNo: string;
  supplierId: string;
  supplierName: string;
  branchId: string;
  resolutionMode: PurchaseReturnResolutionMode;
  receivingAccountId?: string;
  receivingAccountName?: string;
  items: PurchaseReturnItem[];
  totalReturnValue: number;
  payableBefore?: number;
  payableReduction?: number;
  excessReturnValue?: number;
  cashRefundReceived?: number;
  supplierAdvanceCreated?: number;
  reason: string;
  notes?: string;
  userId: string;
  userName: string;
  createdAt: string;
  idempotencyKey?: string;
}
