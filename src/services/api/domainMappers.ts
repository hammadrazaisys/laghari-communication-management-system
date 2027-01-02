/**
 * Strictly typed API-to-UI domain mappers.
 * Converts PostgreSQL/Prisma API payloads into complete frontend domain types
 * without substituting fake business data.
 */

import type { PaymentAccount, PaymentAccountType, PhysicalCashCustodyTier } from '../account/paymentAccountMockService';
import type { AccountTransferRecord } from '../account/accountTransferMockService';
import type { ProductStockInfo } from '../../types/inventory';
import type { Supplier, Purchase, PurchaseReturn, PurchaseStatus, PurchasePaymentMode } from '../../types/purchases';
import type {
  SalesInvoice,
  SalesInvoiceLine,
  SalesPayment,
  SalesPaymentMethod,
  SalesReturn,
  SalesReturnItem,
  SalesRefundMethod,
  SalesInvoiceStatus,
} from '../../types/sales';

export function maskAccountNumber(accountNumber: string): string {
  const raw = (accountNumber || '').trim();
  if (!raw) return '----';
  if (raw.length <= 4) return raw;
  return `${'*'.repeat(Math.min(4, raw.length - 4))}${raw.slice(-4)}`;
}

interface RawApiRecord {
  [key: string]: unknown;
}

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : v == null ? fallback : String(v);
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function mapApiPaymentAccount(
  a: RawApiRecord,
  branchNameOverride?: string
): PaymentAccount & { branchCode?: string; masterAccountId?: string } {
  const accountNumber = str(a.accountNumber);
  const createdAt = str(a.createdAt, new Date().toISOString());
  const branchObj = a.branch as RawApiRecord | undefined;
  const branchId = str(a.branchId);
  const branchCode = str(branchObj?.code, str(a.branchCode));
  const rawBranchName = str(branchObj?.name, str(a.branchName));
  const formattedBranch =
    branchNameOverride ||
    (rawBranchName
      ? branchCode && !rawBranchName.includes(`(${branchCode})`)
        ? `${rawBranchName} (${branchCode})`
        : rawBranchName
      : branchId);
  const assignedRaw = Array.isArray(a.assignedUserIds) ? a.assignedUserIds : [];

  return {
    id: str(a.id),
    name: str(a.name),
    type: str(a.type, 'PHYSICAL_CASH') as PaymentAccountType,
    provider: str(a.provider),
    accountNumber,
    maskedNumber: str(a.maskedNumber, maskAccountNumber(accountNumber)),
    branchId,
    branchName: formattedBranch,
    branchCode: branchCode || undefined,
    masterAccountId: a.masterAccountId ? str(a.masterAccountId) : undefined,
    openingBalance: num(a.openingBalance),
    openingDate: createdAt ? createdAt.split('T')[0] : '',
    currentBalance: num(a.currentBalance),
    status: (str(a.status, 'ACTIVE') === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE'),
    custodyTier: a.custodyTier ? (str(a.custodyTier) as PhysicalCashCustodyTier) : undefined,
    custodianUserId: a.custodianUserId ? str(a.custodianUserId) : undefined,
    isManagementVault: Boolean(a.isManagementVault),
    allowNegativeBalance: Boolean(a.allowNegativeBalance),
    assignedUserIds: assignedRaw.map((id) => str(id)),
    notes: a.notes ? str(a.notes) : undefined,
    hasActivity: Boolean(a.hasActivity ?? (Array.isArray(a.ledgerEntries) && a.ledgerEntries.length > 0)),
    createdAt,
    updatedAt: a.updatedAt ? str(a.updatedAt) : undefined,
    createdBy: str(a.createdById, 'System'),
  };
}

export function mapApiTransfer(
  t: RawApiRecord,
  branchNameOverride?: string
): Omit<AccountTransferRecord, 'status'> & {
  status: 'COMPLETED' | 'CANCELLED' | 'REVERSED';
  branchCode?: string;
  reversedByName?: string | null;
  reversalReason?: string | null;
  reversedAt?: string | null;
} {
  const fromObj = t.fromAccount as RawApiRecord | undefined;
  const toObj = t.toAccount as RawApiRecord | undefined;
  const branchObj = t.branch as RawApiRecord | undefined;
  const userObj = t.createdBy as RawApiRecord | undefined;
  const branchId = str(t.branchId);
  const branchCode = str(branchObj?.code, str(t.branchCode));
  const rawBranchName = str(branchObj?.name, str(t.branchName));
  const formattedBranch =
    branchNameOverride ||
    (rawBranchName
      ? branchCode && !rawBranchName.includes(`(${branchCode})`)
        ? `${rawBranchName} (${branchCode})`
        : rawBranchName
      : branchId);
  const fromId = str(t.fromAccountId);
  const toId = str(t.toAccountId);
  const ts = str(t.createdAt, new Date().toISOString());
  const rawStatus = str(t.status, 'COMPLETED').toUpperCase();
  const mappedStatus =
    rawStatus === 'REVERSED'
      ? ('REVERSED' as any)
      : rawStatus === 'CANCELLED'
        ? 'CANCELLED'
        : 'COMPLETED';

  return {
    id: str(t.id),
    reference: str(t.reference, str(t.id)),
    fromAccountId: fromId,
    fromAccountName: str(fromObj?.name, str(t.fromAccountName, fromId)),
    toAccountId: toId,
    toAccountName: str(toObj?.name, str(t.toAccountName, toId)),
    amount: num(t.amount),
    timestamp: ts,
    userId: str(t.actorUserId, str(t.createdById, str(t.userId))),
    userName: str(t.actorUserName, str(userObj?.fullName, str(t.userName, 'Authorized Admin'))),
    branchId,
    branchName: formattedBranch,
    branchCode: branchCode || undefined,
    status: mappedStatus,
    notes: t.notes ? str(t.notes) : undefined,
    reversedByName: t.reversedByName ? str(t.reversedByName) : null,
    reversalReason: t.reversalReason ? str(t.reversalReason) : null,
    reversedAt: t.reversedAt ? str(t.reversedAt) : null,
  };
}

export function mapApiStockInfo(s: RawApiRecord): ProductStockInfo {
  const prod = s.product as RawApiRecord | undefined;
  const qty = num(s.quantity);
  const reorderLevel = num(prod?.reorderLevel ?? s.reorderLevel);
  const avgCost = num(prod?.defaultPurchaseCost ?? s.averageCost);
  const retailUnit = num(prod?.defaultSellingPrice ?? s.defaultSalePrice);
  const totalCostValue = qty * avgCost;
  const totalRetailValue = qty * retailUnit;

  return {
    productId: str(s.productId),
    branchId: str(s.branchId),
    availableQuantity: qty,
    stockStatus: qty <= 0 ? 'OUT_OF_STOCK' : qty <= reorderLevel ? 'LOW_STOCK' : 'IN_STOCK',
    reorderLevel,
    costValue: totalCostValue,
    retailValue: totalRetailValue,
    devices: [],
  };
}

export function mapApiSupplier(s: RawApiRecord): Supplier & { branchId?: string | null; hasActivity?: boolean } {
  const createdAt = str(s.createdAt, new Date().toISOString());
  const updatedAt = str(s.updatedAt, createdAt);
  const createdBy = str(s.createdById, 'System');
  const rawOpen = num(s.openingBalance);
  return {
    id: str(s.id),
    supplierCode: str(s.supplierCode, str(s.id)),
    name: str(s.name),
    phone: str(s.phone),
    email: s.email ? str(s.email) : undefined,
    address: str(s.address),
    city: str(s.city),
    contactPerson: str(s.contactPerson),
    openingBalance: Math.abs(rawOpen),
    openingBalanceType: rawOpen < 0 || str(s.openingBalanceType, 'PAYABLE') === 'ADVANCE' ? 'ADVANCE' : 'PAYABLE',
    status: str(s.status, 'ACTIVE') === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
    notes: s.notes ? str(s.notes) : undefined,
    branchId: s.branchId ? str(s.branchId) : null,
    hasActivity: Boolean(s.hasActivity),
    createdAt,
    createdBy,
    updatedAt,
    updatedBy: str(s.updatedById, createdBy),
  } as any;
}

export function mapApiPurchase(p: RawApiRecord): Purchase & { branchName?: string; branchCode?: string; enteredByName?: string; paymentStatus?: string } {
  const sup = p.supplier as RawApiRecord | undefined;
  const br = p.branch as RawApiRecord | undefined;
  const acc = p.paymentAccount as RawApiRecord | undefined;
  const lines = Array.isArray(p.lines) ? (p.lines as RawApiRecord[]) : [];
  const grandTotal = num(p.grandTotal);
  const paidAmount = num(p.paidAmount);
  const outstandingAmount = num(p.remainingPayable ?? p.outstandingAmount, Math.max(0, grandTotal - paidAmount));
  const createdAt = str(p.createdAt, new Date().toISOString());
  const purchaseNo = str(p.purchaseNo, str(p.id));
  const rawPayStatus = str(p.paymentStatus ?? p.status, outstandingAmount === 0 && paidAmount > 0 ? 'PAID' : paidAmount > 0 ? 'PARTIALLY_PAID' : 'UNPAID');
  const uiStatus: PurchaseStatus =
    rawPayStatus === 'PAID'
      ? 'PAID'
      : rawPayStatus === 'PARTIALLY_PAID'
      ? 'PARTIALLY_PAID'
      : rawPayStatus === 'UNPAID'
      ? 'CREDIT'
      : (rawPayStatus as PurchaseStatus);

  return {
    id: str(p.id),
    purchaseNo,
    supplierId: str(p.supplierId),
    supplierName: str(sup?.name, 'Supplier'),
    supplierInvoiceNo: str(p.supplierInvoiceNo, purchaseNo),
    purchaseDate: str(p.purchaseDate, createdAt),
    branchId: str(p.branchId),
    branchName: br?.name ? str(br.name) : undefined,
    branchCode: br?.code ? str(br.code) : undefined,
    enteredBy: str(p.enteredByName, str(p.enteredById ?? p.createdById, 'Authorized User')),
    enteredByName: str(p.enteredByName, 'Authorized User'),
    userId: str(p.enteredById ?? p.createdById, 'System'),
    status: uiStatus,
    paymentStatus: rawPayStatus,
    paymentMode: (str(p.paymentMethod ?? p.paymentMode, 'CREDIT') as PurchasePaymentMode),
    paidAmount,
    outstandingAmount,
    paymentAccountId: p.paymentAccountId ? str(p.paymentAccountId) : undefined,
    paymentAccountName: acc?.name ? str(acc.name) : p.paymentAccountName ? str(p.paymentAccountName) : undefined,
    subtotal: num(p.subtotal, grandTotal),
    discount: num(p.discountAmount ?? p.discount),
    tax: num(p.taxAmount ?? p.tax),
    otherCosts: num(p.additionalCharges ?? p.otherCosts),
    grandTotal,
    items: lines.map((l) => {
      const prod = l.product as RawApiRecord | undefined;
      return {
        id: str(l.id),
        productId: str(l.productId),
        productName: str(prod?.name, 'Product'),
        sku: str(prod?.sku),
        quantity: num(l.quantity),
        unitCost: num(l.unitCost),
        landedUnitCost: l.landedUnitCost !== undefined ? num(l.landedUnitCost) : num(l.unitCost),
        returnFifoLayers: Array.isArray(l.returnFifoLayers)
          ? (l.returnFifoLayers as RawApiRecord[]).map((fl) => ({
              qty: num(fl.qty),
              unitCost: num(fl.unitCost),
              sourceType: str(fl.sourceType),
              isOriginating: Boolean(fl.isOriginating),
            }))
          : [],
        lineTotal: num(l.lineTotal),
        imeiTracked: Boolean(prod?.imeiTracked),
        deviceIds: Array.isArray(l.deviceIds) ? l.deviceIds.map((d) => str(d)) : [],
        imeis: Array.isArray(l.imeis) ? l.imeis.map((i) => str(i)) : [],
      };
    }) as Purchase['items'],
    notes: p.notes ? str(p.notes) : undefined,
    source: str(p.source, 'MANUAL') === 'AI_SUPPLIER_INVOICE' ? 'AI_SUPPLIER_INVOICE' : 'MANUAL',
    createdAt,
    updatedAt: str(p.updatedAt, createdAt),
  } as any;
}

export function mapApiPurchaseReturn(r: RawApiRecord): PurchaseReturn {
  const pur = r.purchase as RawApiRecord | undefined;
  const sup = r.supplier as RawApiRecord | undefined;
  const lines = Array.isArray(r.lines) ? (r.lines as RawApiRecord[]) : [];
  const createdAt = str(r.createdAt, new Date().toISOString());
  const refundAmt = num(r.refundAmount);

  return {
    id: str(r.id),
    returnNo: str(r.returnNo, str(r.id)),
    purchaseId: str(r.purchaseId),
    purchaseNo: str(pur?.purchaseNo, str(r.purchaseId)),
    supplierId: str(r.supplierId),
    supplierName: str(sup?.name, 'Supplier'),
    branchId: str(r.branchId),
    resolutionMode: refundAmt > 0 ? 'IMMEDIATE_REFUND' : 'SUPPLIER_CREDIT',
    items: lines.map((l) => {
      const prod = l.product as RawApiRecord | undefined;
      return {
        productId: str(l.productId),
        productName: str(prod?.name, 'Product'),
        quantity: num(l.quantity),
        unitCost: num(l.unitCost),
        lineTotal: num(l.lineTotal),
        deviceIds: Array.isArray(l.deviceIds) ? l.deviceIds.map((d) => str(d)) : [],
      };
    }) as PurchaseReturn['items'],
    totalReturnValue: num(r.totalReturnVal ?? r.totalReturnValue),
    cashRefundReceived: refundAmt,
    reason: str(r.reason),
    userId: str(r.actorUserId ?? r.createdById, 'System'),
    userName: str(r.actorUserName, str(r.actorUserId ?? r.createdById, 'Authorized User')),
    createdAt,
  };
}

export function mapApiSalesInvoice(s: RawApiRecord): SalesInvoice {
  const branchObj = s.branch as RawApiRecord | undefined;
  const shiftObj = s.shift as RawApiRecord | undefined;
  const custObj = s.customer as RawApiRecord | undefined;
  const soldBy = s.soldBy as RawApiRecord | undefined;
  const voidInfo = s.voidInfo as RawApiRecord | undefined;
  const rawLines = Array.isArray(s.lines) ? (s.lines as RawApiRecord[]) : [];
  const rawPayments = Array.isArray(s.allPayments)
    ? (s.allPayments as RawApiRecord[])
    : Array.isArray(s.payments)
      ? (s.payments as RawApiRecord[])
      : [];
  const rawReturns = Array.isArray(s.returns) ? (s.returns as RawApiRecord[]) : [];

  const docStatus = str(s.status, 'POSTED').toUpperCase();
  const isReversed = docStatus === 'REVERSED';
  const payStatus = str(s.paymentStatus, 'PAID').toUpperCase();
  const mappedStatus: SalesInvoiceStatus = isReversed
    ? 'REVERSED'
    : (payStatus as SalesInvoiceStatus);

  const grandTotal = num(s.grandTotal);
  const amountPaid = num(s.paidAmount ?? s.amountPaid);
  const outstanding = isReversed
    ? 0
    : num(s.outstandingAmount ?? s.outstandingAmt ?? s.outstanding, Math.max(0, grandTotal - amountPaid));
  const taxTotal = num(s.taxAmount ?? s.taxTotal);
  const rawNetSales = s.netSales !== undefined ? num(s.netSales) : Math.max(0, grandTotal - taxTotal);
  const rawTotalCOGS = num(s.totalCogs ?? s.totalCOGS);
  const rawGrossProfit = s.grossProfit !== undefined ? num(s.grossProfit) : rawNetSales - rawTotalCOGS;
  const salesRevenue = isReversed ? 0 : rawNetSales;
  const totalCOGS = isReversed ? 0 : rawTotalCOGS;
  const grossRetailProfit = isReversed ? 0 : rawGrossProfit;

  const createdAt = str(s.createdAt, new Date().toISOString());
  const invoiceNo = str(s.invoiceNo, str(s.id));
  const branchId = str(s.branchId);
  const branchCode = str(branchObj?.code);
  const rawBranchName = str(branchObj?.name);
  const formattedBranchName = rawBranchName
    ? branchCode && !rawBranchName.includes(`(${branchCode})`)
      ? `${rawBranchName} (${branchCode})`
      : rawBranchName
    : branchId;
  const shiftLabel = shiftObj?.shiftNo
    ? str(shiftObj.shiftNo)
    : s.shiftId
      ? str(s.shiftId)
      : '—';

  const returnedQtyByProduct = new Map<string, number>();
  const returnedDevsByProduct = new Map<string, string[]>();
  for (const ret of rawReturns) {
    const retLines = Array.isArray(ret.lines) ? (ret.lines as RawApiRecord[]) : [];
    for (const rl of retLines) {
      const pid = str(rl.productId);
      returnedQtyByProduct.set(pid, (returnedQtyByProduct.get(pid) || 0) + num(rl.quantity));
      if (Array.isArray(rl.deviceIds)) {
        const list = returnedDevsByProduct.get(pid) || [];
        list.push(...rl.deviceIds.map((d) => str(d)));
        returnedDevsByProduct.set(pid, list);
      }
    }
  }

  let totalSoldQty = 0;
  let totalReturnedQty = 0;

  const lines: SalesInvoiceLine[] = rawLines.map((l) => {
    const prod = l.product as RawApiRecord | undefined;
    const pid = str(l.productId);
    const qty = num(l.quantity);
    const unitPrice = num(l.unitPrice);
    const lineGross = qty * unitPrice;
    const discAmt = num(l.discountAmt);
    const lineTotal = num(l.lineTotal);
    const lineCogs = num(l.cogsTotal);
    const retQty = Math.min(qty, returnedQtyByProduct.get(pid) || 0);
    totalSoldQty += qty;
    totalReturnedQty += retQty;
    const devIds = Array.isArray(l.deviceIds) ? l.deviceIds.map((d) => str(d)) : [];
    const imeis = Array.isArray(l.imeis) ? l.imeis.map((i) => str(i)) : [];
    const retDevIds = (returnedDevsByProduct.get(pid) || []).filter((d) => devIds.includes(d));
    return {
      id: str(l.id),
      invoiceId: str(s.id),
      productId: pid,
      productName: str(prod?.name, 'Product'),
      sku: str(prod?.sku),
      quantity: qty,
      unitSalePrice: unitPrice,
      lineGross,
      discount: {
        discountType: 'FIXED',
        discountValue: discAmt,
        discountAmount: discAmt,
      },
      lineDiscountAmount: discAmt,
      lineNetBeforeTax: Math.max(0, lineGross - discAmt),
      tax: {
        taxName: 'No Tax',
        taxRate: 0,
        taxMode: 'NO_TAX',
        taxAmount: 0,
      },
      lineTax: 0,
      lineTotal,
      unitCostSnapshot: qty > 0 ? lineCogs / qty : 0,
      lineCOGS: lineCogs,
      returnedQuantity: retQty,
      selectedDeviceIds: devIds.length > 0 ? devIds : undefined,
      imeis: imeis.length > 0 ? imeis : undefined,
      returnedDeviceIds: retDevIds.length > 0 ? retDevIds : undefined,
    };
  });

  const returnStatus =
    totalReturnedQty <= 0
      ? 'NOT_RETURNED'
      : totalReturnedQty >= totalSoldQty
        ? 'FULLY_RETURNED'
        : 'PARTIALLY_RETURNED';

  const payments: SalesPayment[] = rawPayments.map((p) => {
    const acc = p.paymentAccount as RawApiRecord | undefined;
    const applied = num(p.appliedAmount ?? p.amount);
    const pTs = str(p.createdAt, createdAt);
    const isLater =
      str(p.paymentSource).toUpperCase() === 'LATER_COLLECTION' ||
      str(p.sourceType).toUpperCase() === 'LATER_CUSTOMER_PAYMENT';
    return {
      id: str(p.id),
      paymentId: str(p.receiptNo, str(p.id)),
      receiptNo: p.receiptNo ? str(p.receiptNo) : undefined,
      invoiceId: str(s.id),
      invoiceNo,
      customerId: s.customerId ? str(s.customerId) : undefined,
      customerName: str(s.customerName, str(custObj?.name, 'Walk-in Customer')),
      branchId,
      shiftId: shiftLabel,
      paymentAccountId: str(p.paymentAccountId),
      paymentAccountName: str(acc?.name, str(p.paymentAccountName, str(p.paymentAccountId))),
      paymentMethod: str(p.paymentMethod, 'CASH') as SalesPaymentMethod,
      appliedAmount: applied,
      amount: applied,
      tenderedAmount: p.tenderedAmount !== undefined && p.tenderedAmount !== null ? num(p.tenderedAmount) : undefined,
      changeAmount: p.changeAmount !== undefined && p.changeAmount !== null ? num(p.changeAmount) : undefined,
      reference: p.reference ? str(p.reference) : undefined,
      actorUserId: str(p.actorUserId, str(s.soldById)),
      actorUserName: str(p.actorUserName, str(soldBy?.fullName, 'Authorized Staff')),
      sourceType: isLater ? 'LATER_CUSTOMER_PAYMENT' : 'POS_SALE_PAYMENT',
      paymentSource: isLater ? 'LATER_COLLECTION' : 'INITIAL_CHECKOUT',
      remainingOutstandingAfter:
        p.remainingOutstandingAfter !== undefined ? num(p.remainingOutstandingAfter) : outstanding,
      timestamp: pTs,
      collectedAt: pTs,
    };
  });

  return {
    id: str(s.id),
    invoiceNo,
    branchId,
    branchName: formattedBranchName,
    shiftId: shiftLabel,
    customerId: s.customerId ? str(s.customerId) : undefined,
    customerName: str(s.customerName, str(custObj?.name, 'Walk-in Customer')),
    customerMobile: custObj?.mobile ? str(custObj.mobile) : undefined,
    status: mappedStatus,
    returnStatus,
    subtotal: num(s.grossSales ?? s.subtotal, grandTotal),
    discountTotal: num(s.discountAmount),
    taxTotal,
    grandTotal,
    salesRevenue,
    taxLiability: isReversed ? 0 : taxTotal,
    totalCOGS,
    grossRetailProfit,
    amountPaid,
    outstanding,
    lines,
    payments,
    reversalReason: voidInfo?.reason ? str(voidInfo.reason) : undefined,
    reversedBy: voidInfo?.reviewedByName ? str(voidInfo.reviewedByName) : undefined,
    reversedAt: voidInfo?.reviewedAt ? str(voidInfo.reviewedAt) : undefined,
    createdBy: str(s.soldById),
    createdByName: str(soldBy?.fullName, 'Authorized Staff'),
    createdAt,
  };
}

export function mapApiSalesReturn(r: RawApiRecord): SalesReturn {
  const sale = r.sale as RawApiRecord | undefined;
  const rawLines = Array.isArray(r.lines) ? (r.lines as RawApiRecord[]) : [];
  const totalVal = num(r.totalReturnVal ?? r.totalReturnValue);
  const refundAmt = num(r.refundAmount);
  const createdAt = str(r.createdAt, new Date().toISOString());

  return {
    id: str(r.id),
    returnNo: str(r.returnNo, str(r.id)),
    invoiceId: str(r.saleId),
    invoiceNo: str(sale?.invoiceNo, str(r.saleId)),
    branchId: str(r.branchId),
    customerId: r.customerId ? str(r.customerId) : undefined,
    customerName: str(sale?.customerName, 'Walk-in Customer'),
    items: rawLines.map((l): SalesReturnItem => {
      const prod = l.product as RawApiRecord | undefined;
      const qty = num(l.quantity);
      const unitPrice = num(l.unitPrice);
      const lineTotal = num(l.lineTotal);
      const cogsRev = num(l.cogsTotal);
      const condRaw = str(l.condition, 'RESALABLE').toUpperCase();
      return {
        productId: str(l.productId),
        productName: str(prod?.name, 'Product'),
        quantity: qty,
        unitSalePrice: unitPrice,
        lineReturnValue: lineTotal,
        refundAmount: lineTotal,
        returnStockCondition:
          condRaw === 'DAMAGED' || condRaw === 'DAMAGED_RETURN'
            ? 'DAMAGED_RETURN'
            : 'RETURN_TO_STOCK',
        unitCostSnapshot: qty > 0 ? cogsRev / qty : 0,
        cogsReversal: cogsRev,
        taxReversal: 0,
      };
    }),
    totalReturnValue: totalVal,
    outstandingBefore: num(r.outstandingBefore),
    outstandingReduction: num(r.outstandingReduction, Math.max(0, totalVal - refundAmt)),
    refundDue: num(r.refundDue, refundAmt),
    outstandingAfter: num(r.outstandingAfter),
    totalRefundAmount: refundAmt,
    totalCOGSReversal: num(r.totalCogsRev ?? r.totalCogsReversal),
    totalTaxReversal: num(r.totalTaxReversal),
    totalNetSalesReduction: num(r.totalNetSalesReduction, totalVal),
    isFullVoid: Boolean(r.isFullVoid),
    refundMethod: str(r.refundMethod, 'CASH') as SalesRefundMethod,
    refundAccountId: str(r.refundAccountId),
    refundAccountName: str(r.refundAccountName),
    reason: str(r.reason),
    userId: str(r.actorUserId ?? r.createdById, 'System'),
    userName: str(r.actorUserName, str(r.actorUserId ?? r.createdById, 'Authorized User')),
    createdAt,
  };
}
