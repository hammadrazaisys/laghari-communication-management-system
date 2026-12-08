/**
 * Purchase Returns Mock Service (Accounting & Reporting V2 Batch 2C)
 * Laghari Communication Management System
 *
 * Rules:
 * 1. Exact line identity: purchaseId + purchaseLineId (+ productId fallback when unique).
 * 2. Returnable Purchase Qty = Purchased Qty - Prior Valid Purchase Returns.
 * 3. Original acquisition cost basis (originating FIFO purchase layer for non-serialized;
 *    exact dev.purchaseCostSnapshot -> RETURNED_TO_SUPPLIER for serialized/IMEI devices).
 * 4. Mandatory Payable-First Rule:
 *    - O_pur = Current unpaid supplier payable attributable to the purchase / branch supplier state.
 *    - Payable Reduction = min(O_pur, RV_pur)
 *    - Excess Return Value = RV_pur - Payable Reduction
 * 5. Resolution Modes:
 *    - SUPPLIER_CREDIT: Full RV_pur debits Supplier Ledger (reduces payable first, excess creates negative Supplier Advance).
 *    - IMMEDIATE_REFUND: Reduces unpaid payable first; ONLY legitimate paid refundable excess can enter Payment Account Money In (PURCHASE_REFUND).
 *      Purchase refunds are NEVER sales revenue / operating income / profit.
 * 6. Strict Atomicity, Branch Isolation, Actor Attribution & Idempotency.
 */

import {
  Purchase,
  PurchaseItem,
  PurchaseReturn,
  PurchaseReturnItem,
  PurchaseReturnResolutionMode,
} from '../../types/purchases';
import { purchaseMockService } from './purchaseMockService';
import { supplierMockService } from './supplierMockService';
import { supplierLedgerMockService } from './supplierLedgerMockService';
import { stockMovementMockService } from '../inventory/stockMovementMockService';
import { inventoryDeviceMockService } from '../inventory/inventoryDeviceMockService';
import { inventoryStockService } from '../inventory/inventoryStockService';
import { paymentAccountMockService } from '../account/paymentAccountMockService';
import { accountLedgerMockService } from '../account/accountLedgerMockService';
import { productMockService } from '../inventory/productMockService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const PURCHASE_RETURNS_KEY = 'lc_store_purchase_returns';

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export interface PurchaseReturnLineInput {
  purchaseLineId?: string;
  productId: string;
  quantity: number;
  unitCost?: number;
  deviceIds?: string[];
}

export interface PurchaseReturnPayableBreakdown {
  totalReturnValue: number;
  payableBefore: number;
  payableReduction: number;
  excessReturnValue: number;
  maxRefundableCash: number;
  cashRefundReceived: number;
  supplierAdvanceCreated: number;
}

class PurchaseReturnMockService {
  private returns: PurchaseReturn[] = loadPersistedData<PurchaseReturn[]>(
    PURCHASE_RETURNS_KEY,
    []
  );

  private processedIdempotencyKeys: Map<string, PurchaseReturn> = new Map();
  private listeners: (() => void)[] = [];

  constructor() {
    // Clean first-launch state; persisted returns loaded above
  }

  _hydrateForTests(seedReturns: PurchaseReturn[]): void {
    this.processedIdempotencyKeys.clear();
    this.returns = seedReturns.map((r) => ({ ...r }));
    if (seedReturns.length === 0) {
      this.notify();
      return;
    }
    supplierLedgerMockService.addEntry({
      supplierId: 'SUP-0001',
      entryType: 'PURCHASE_RETURN',
      reference: 'PRET-2026-0001',
      credit: 0,
      debit: 2000,
      branchId: 'BR-001',
      userId: 'usr-superadmin',
      userName: 'Super Admin',
      notes: 'Purchase return PRET-2026-0001 against PUR-2026-0001 (Credit note)',
    });
    this.listeners.forEach((l) => l());
  }

  subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    savePersistedData(PURCHASE_RETURNS_KEY, this.returns);
    this.listeners.forEach((l) => l());
  }

  getAllReturns(): PurchaseReturn[] {
    return [...this.returns].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  getReturnsByBranch(branchId = 'ALL'): PurchaseReturn[] {
    if (branchId === 'ALL') return this.getAllReturns();
    return this.returns
      .filter((r) => r.branchId === branchId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  getReturnsBySupplier(supplierId: string, branchId?: string): PurchaseReturn[] {
    return this.returns
      .filter((r) => {
        const matchSupplier = r.supplierId === supplierId;
        const matchBranch = !branchId || branchId === 'ALL' || r.branchId === branchId;
        return matchSupplier && matchBranch;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  generateNextReturnNo(): string {
    const year = new Date().getFullYear();
    const count = this.returns.length + 1;
    let candidate = `PRET-${year}-${String(count).padStart(4, '0')}`;
    let bump = 0;
    while (this.returns.some((r) => r.returnNo === candidate || r.id === candidate)) {
      bump += 1;
      candidate = `PRET-${year}-${String(count + bump).padStart(4, '0')}`;
    }
    return candidate;
  }

  /**
   * Exact line resolution preferring purchaseLineId (supporting duplicate SKU lines on a single voucher).
   */
  resolvePurchaseLine(
    purchase: Purchase,
    sel: { purchaseLineId?: string; productId: string }
  ): PurchaseItem | undefined {
    if (sel.purchaseLineId) {
      return purchase.items.find((it) => it.id === sel.purchaseLineId);
    }
    const matches = purchase.items.filter((it) => it.productId === sel.productId);
    if (matches.length === 1) {
      return matches[0];
    }
    return matches.find((it) => {
      const returned = this.getAlreadyReturnedQuantity(purchase.id, it.id, it.productId);
      return it.quantity - returned > 0;
    }) || matches[0];
  }

  /**
   * Return Quantity Availability Check (line-scoped when purchaseLineId is available).
   */
  getAlreadyReturnedQuantity(
    purchaseId: string,
    productOrLineId: string,
    optionalProductId?: string
  ): number {
    const priorReturns = this.returns.filter(
      (r) => r.purchaseId === purchaseId || r.purchaseNo === purchaseId
    );
    let total = 0;
    priorReturns.forEach((r) => {
      r.items.forEach((it) => {
        if (optionalProductId) {
          // Match exact purchaseLineId when present on prior return, otherwise match productId
          if (it.purchaseLineId) {
            if (it.purchaseLineId === productOrLineId) total += it.quantity;
          } else if (it.productId === optionalProductId) {
            total += it.quantity;
          }
        } else if (it.purchaseLineId === productOrLineId || it.productId === productOrLineId) {
          total += it.quantity;
        }
      });
    });
    return total;
  }

  /**
   * Computes payable-first split preview (shared between UI and postReturn).
   */
  calculatePayableFirstBreakdown(
    purchase: Purchase,
    totalReturnValue: number,
    resolutionMode: PurchaseReturnResolutionMode
  ): PurchaseReturnPayableBreakdown {
    const rv = roundMoney(totalReturnValue);
    const purchaseOutstanding = Math.max(
      0,
      roundMoney(
        purchase.outstandingAmount !== undefined
          ? purchase.outstandingAmount
          : purchase.grandTotal - (purchase.paidAmount || 0)
      )
    );
    const supplierBranchBalance = supplierLedgerMockService.getSupplierBalance(
      purchase.supplierId,
      purchase.branchId
    );

    // Attributable unpaid payable cannot exceed active branch payable when supplier settled via payments
    const payableBefore =
      supplierBranchBalance <= 0
        ? 0
        : roundMoney(Math.min(purchaseOutstanding, supplierBranchBalance));

    const payableReduction = roundMoney(Math.min(payableBefore, rv));
    const excessReturnValue = roundMoney(Math.max(0, rv - payableReduction));

    const priorReturns = this.returns.filter(
      (r) => r.purchaseId === purchase.id || r.purchaseNo === purchase.purchaseNo
    );
    const priorCashRefunded = roundMoney(
      priorReturns.reduce((s, r) => s + (r.cashRefundReceived || 0), 0)
    );
    const priorCreditToPayable = roundMoney(
      priorReturns.reduce(
        (s, r) => s + (r.payableReduction !== undefined ? r.payableReduction : 0),
        0
      )
    );
    // Max cash legitimately previously paid on this purchase and not yet refunded
    const maxRefundableCash = roundMoney(
      Math.max(
        0,
        purchase.grandTotal - payableBefore - priorCreditToPayable - priorCashRefunded
      )
    );

    let cashRefundReceived = 0;
    let supplierAdvanceCreated = 0;

    if (excessReturnValue > 0) {
      if (resolutionMode === 'IMMEDIATE_REFUND') {
        cashRefundReceived = roundMoney(Math.min(excessReturnValue, maxRefundableCash));
        supplierAdvanceCreated = roundMoney(Math.max(0, excessReturnValue - cashRefundReceived));
      } else {
        supplierAdvanceCreated = excessReturnValue;
      }
    }

    return {
      totalReturnValue: rv,
      payableBefore,
      payableReduction,
      excessReturnValue,
      maxRefundableCash,
      cashRefundReceived,
      supplierAdvanceCreated,
    };
  }

  /**
   * ATOMIC POST PURCHASE RETURN (V2 Batch 2C)
   */
  postReturn(
    data: {
      purchaseId: string;
      resolutionMode: PurchaseReturnResolutionMode;
      receivingAccountId?: string;
      items: PurchaseReturnLineInput[];
      reason: string;
      notes?: string;
      idempotencyKey?: string;
    },
    authorUser: { id: string; fullName: string; role: string }
  ): PurchaseReturn {
    if (data.idempotencyKey && this.processedIdempotencyKeys.has(data.idempotencyKey)) {
      throw new Error(
        `Duplicate purchase return blocked for idempotency key "${data.idempotencyKey}".`
      );
    }

    if (!authorUser || !authorUser.id || !authorUser.fullName) {
      throw new Error('Authorized logged-in actor identity is required to post purchase return.');
    }

    const purchase = purchaseMockService.getPurchaseById(data.purchaseId);
    if (!purchase) throw new Error('Original purchase not found.');

    if (!data.reason || !data.reason.trim()) {
      throw new Error('Return reason is mandatory.');
    }

    if (!data.items || data.items.length === 0) {
      throw new Error('Select at least one product line to return.');
    }

    const supplier = supplierMockService.getSupplierById(purchase.supplierId);
    if (!supplier) throw new Error('Supplier not found.');

    const returnNo = this.generateNextReturnNo();
    let totalReturnValue = 0;
    const validatedItems: PurchaseReturnItem[] = [];
    const seenLineIds = new Set<string>();
    const seenDeviceIds = new Set<string>();

    // 1. Complete Validation Phase BEFORE ANY mutation
    for (const returnItem of data.items) {
      if (!returnItem.purchaseLineId) {
        const matchingLines = purchase.items.filter((it) => it.productId === returnItem.productId);
        if (matchingLines.length > 1) {
          throw new Error(
            `Purchase ${purchase.purchaseNo} contains multiple lines for product ${returnItem.productId}. Exact purchaseLineId is required.`
          );
        }
      }

      const origItem = this.resolvePurchaseLine(purchase, returnItem);
      if (!origItem) {
        throw new Error(`Product line not found on original purchase invoice.`);
      }
      if (seenLineIds.has(origItem.id)) {
        throw new Error(`Duplicate purchaseLineId "${origItem.id}" in purchase return.`);
      }
      seenLineIds.add(origItem.id);

      if (!Number.isFinite(returnItem.quantity) || returnItem.quantity <= 0) {
        throw new Error(`Return quantity must be greater than zero.`);
      }

      const alreadyReturned = this.getAlreadyReturnedQuantity(
        purchase.id,
        origItem.id,
        origItem.productId
      );
      const remainingReturnable = origItem.quantity - alreadyReturned;

      if (returnItem.quantity > remainingReturnable) {
        throw new Error(
          `Cannot return ${returnItem.quantity} unit(s) of "${origItem.productName}". Maximum remaining eligible to return: ${remainingReturnable}.`
        );
      }

      // Check current physical stock at branch
      const currentAvailable = inventoryStockService.getAvailableQuantity(
        origItem.productId,
        purchase.branchId
      );
      if (currentAvailable < returnItem.quantity) {
        throw new Error(
          `Insufficient branch stock to return. Current available: ${currentAvailable}, attempted return: ${returnItem.quantity}.`
        );
      }

      const prod = productMockService.getProductById(origItem.productId);
      const isSerialized =
        Boolean(prod?.imeiTracking) || Boolean(origItem.devices && origItem.devices.length > 0);

      // IMEI Device checks & exact historical cost sum
      const imeis: string[] = [];
      let lineTotal = 0;
      let effectiveUnitCost = origItem.unitCost;

      if (isSerialized) {
        if (!returnItem.deviceIds || returnItem.deviceIds.length !== returnItem.quantity) {
          throw new Error(
            `Select exactly ${returnItem.quantity} available IMEI device(s) for "${origItem.productName}".`
          );
        }

        for (const devId of returnItem.deviceIds) {
          if (seenDeviceIds.has(devId)) {
            throw new Error(`Duplicate device "${devId}" selected in purchase return.`);
          }
          seenDeviceIds.add(devId);

          const dev = inventoryDeviceMockService.getDeviceById(devId);
          if (!dev) throw new Error(`Device ID "${devId}" not found.`);
          if (origItem.returnedDeviceIds?.includes(devId)) {
            throw new Error(`Device IMEI "${dev.imei1}" was already returned to supplier.`);
          }
          if (dev.purchaseId && dev.purchaseId !== purchase.id && dev.purchaseId !== purchase.purchaseNo) {
            throw new Error(
              `Device IMEI "${dev.imei1}" belongs to purchase ${dev.purchaseId}, not ${purchase.purchaseNo}.`
            );
          }
          if (dev.stockStatus !== 'AVAILABLE') {
            throw new Error(
              `Device IMEI "${dev.imei1}" is currently in "${dev.stockStatus}" status and cannot be returned to supplier.`
            );
          }
          if (dev.branchId !== purchase.branchId) {
            throw new Error(`Device IMEI "${dev.imei1}" is not located at purchase branch.`);
          }
          imeis.push(dev.imei1);
          lineTotal = roundMoney(lineTotal + dev.purchaseCostSnapshot);
        }
        effectiveUnitCost = roundMoney(lineTotal / returnItem.quantity);
      } else {
        effectiveUnitCost = origItem.unitCost;
        lineTotal = roundMoney(returnItem.quantity * effectiveUnitCost);
      }

      totalReturnValue = roundMoney(totalReturnValue + lineTotal);

      validatedItems.push({
        purchaseLineId: origItem.id,
        productId: origItem.productId,
        productName: origItem.productName,
        sku: origItem.sku,
        quantity: returnItem.quantity,
        unitCost: effectiveUnitCost,
        lineTotal,
        deviceIds: returnItem.deviceIds,
        imeis: imeis.length > 0 ? imeis : undefined,
      });
    }

    // 2. Calculate Payable-First Split
    const breakdown = this.calculatePayableFirstBreakdown(
      purchase,
      totalReturnValue,
      data.resolutionMode
    );

    // 3. Validate Receiving Account if cash refund > 0 (or if caller passed a receivingAccountId explicitly)
    let receivingAccountName: string | undefined;
    if (breakdown.cashRefundReceived > 0 || (data.resolutionMode === 'IMMEDIATE_REFUND' && data.receivingAccountId)) {
      if (breakdown.cashRefundReceived > 0 && !data.receivingAccountId) {
        throw new Error(
          `Immediate vendor refund of Rs ${breakdown.cashRefundReceived.toLocaleString()} requires a receiving payment account in branch ${purchase.branchId}.`
        );
      }
      if (data.receivingAccountId) {
        const acc = paymentAccountMockService.getAccountById(data.receivingAccountId);
        if (!acc || acc.status !== 'ACTIVE') {
          throw new Error('Selected receiving payment account is invalid or inactive.');
        }
        if (acc.branchId !== purchase.branchId) {
          throw new Error(
            `Cross-branch supplier refund blocked: account "${acc.name}" belongs to branch ${acc.branchId}, not ${purchase.branchId}.`
          );
        }
        if (acc.type === 'LOAD_WALLET') {
          throw new Error(
            `LOAD_WALLET float account "${acc.name}" cannot receive supplier purchase refunds.`
          );
        }
        receivingAccountName = acc.name;
      }
    }

    // 4. ATOMIC EXECUTION (after ALL validations passed):
    const createdAt = new Date().toISOString();

    // A. Post SUPPLIER_RETURN_OUT stock movements & set serialized device status -> RETURNED_TO_SUPPLIER
    for (const item of validatedItems) {
      if (item.deviceIds && item.deviceIds.length > 0) {
        for (const devId of item.deviceIds) {
          const dev = inventoryDeviceMockService.getDeviceById(devId)!;
          inventoryDeviceMockService.updateDeviceStatus(
            devId,
            'RETURNED_TO_SUPPLIER',
            'SUPPLIER_RETURN_OUT',
            returnNo,
            `Returned to supplier ${supplier.name} (${returnNo})`,
            authorUser.fullName
          );

          stockMovementMockService.postMovement({
            productId: item.productId,
            deviceId: devId,
            branchId: purchase.branchId,
            movementType: 'SUPPLIER_RETURN_OUT',
            quantity: 1,
            unitCostSnapshot: dev.purchaseCostSnapshot,
            totalCostSnapshot: dev.purchaseCostSnapshot,
            sourcePurchaseId: purchase.purchaseNo,
            sourceType: 'PURCHASE_RETURN',
            sourceReference: returnNo,
            reasonCode: 'VENDOR_RETURN',
            notes: `Return ${returnNo} (Device IMEI: ${dev.imei1}) - ${data.reason.trim()}`,
            userId: authorUser.id,
            createdAt,
          });
        }
      } else {
        stockMovementMockService.postMovement({
          productId: item.productId,
          branchId: purchase.branchId,
          movementType: 'SUPPLIER_RETURN_OUT',
          quantity: item.quantity,
          unitCostSnapshot: item.unitCost,
          sourcePurchaseId: purchase.purchaseNo,
          sourceType: 'PURCHASE_RETURN',
          sourceReference: returnNo,
          reasonCode: 'VENDOR_RETURN',
          notes: `Return ${returnNo} (${item.quantity} units) - ${data.reason.trim()}`,
          userId: authorUser.id,
          createdAt,
        });
      }
    }

    // B. Financial Resolution (Payable-First + Legitimate Paid Refund / Supplier Advance)
    // Debit supplier ledger for payableReduction + supplierAdvanceCreated (= totalReturnValue - cashRefundReceived)
    const supplierLedgerDebit = roundMoney(
      breakdown.payableReduction + breakdown.supplierAdvanceCreated
    );

    if (supplierLedgerDebit > 0) {
      supplierLedgerMockService.addEntry({
        supplierId: supplier.id,
        entryType: 'PURCHASE_RETURN',
        reference: returnNo,
        credit: 0,
        debit: supplierLedgerDebit,
        branchId: purchase.branchId,
        userId: authorUser.id,
        userName: authorUser.fullName,
        notes:
          breakdown.supplierAdvanceCreated > 0
            ? `Purchase return ${returnNo} against ${purchase.purchaseNo} (Payable -${breakdown.payableReduction}, Advance +${breakdown.supplierAdvanceCreated})`
            : `Purchase return ${returnNo} against ${purchase.purchaseNo} (Payable reduction -${breakdown.payableReduction})`,
      });
    } else if (breakdown.cashRefundReceived > 0) {
      // Paid purchase 100% settled in cash -> audit doc row with net 0 supplier ledger delta
      supplierLedgerMockService.addEntry({
        supplierId: supplier.id,
        entryType: 'PURCHASE_RETURN',
        reference: returnNo,
        credit: 0,
        debit: 0,
        branchId: purchase.branchId,
        userId: authorUser.id,
        userName: authorUser.fullName,
        notes: `Purchase return ${returnNo} (Immediate cash refund received via ${receivingAccountName} - Rs ${breakdown.cashRefundReceived.toLocaleString()})`,
      });
    }

    if (breakdown.cashRefundReceived > 0 && data.receivingAccountId) {
      const nextAccBal = paymentAccountMockService.updateBalance(
        data.receivingAccountId,
        breakdown.cashRefundReceived
      );

      accountLedgerMockService.addEntry({
        branchId: purchase.branchId,
        accountId: data.receivingAccountId,
        accountName: receivingAccountName || 'Account',
        timestamp: createdAt,
        type: 'PURCHASE_REFUND',
        sourceType: 'PURCHASE_REFUND',
        sourceId: returnNo,
        direction: 'MONEY_IN',
        amount: breakdown.cashRefundReceived,
        reference: returnNo,
        moneyIn: breakdown.cashRefundReceived,
        moneyOut: 0,
        runningBalance: nextAccBal,
        balanceAfter: nextAccBal,
        userId: authorUser.id,
        actorUserId: authorUser.id,
        userName: authorUser.fullName,
        notes: `Immediate vendor refund from ${supplier.name} (${returnNo})`,
      });
    }

    // C. Update Purchase line returned quantities/devices & remaining outstanding
    purchaseMockService.recordPurchaseReturnEffect(
      purchase.id,
      validatedItems.map((vi) => ({
        purchaseLineId: vi.purchaseLineId,
        productId: vi.productId,
        quantity: vi.quantity,
        deviceIds: vi.deviceIds,
      })),
      breakdown.payableReduction
    );

    const returnRecord: PurchaseReturn = {
      id: returnNo,
      returnNo,
      purchaseId: purchase.id,
      purchaseNo: purchase.purchaseNo,
      supplierId: supplier.id,
      supplierName: supplier.name,
      branchId: purchase.branchId,
      resolutionMode: data.resolutionMode,
      receivingAccountId: breakdown.cashRefundReceived > 0 ? data.receivingAccountId : undefined,
      receivingAccountName: breakdown.cashRefundReceived > 0 ? receivingAccountName : undefined,
      items: validatedItems,
      totalReturnValue: breakdown.totalReturnValue,
      payableBefore: breakdown.payableBefore,
      payableReduction: breakdown.payableReduction,
      excessReturnValue: breakdown.excessReturnValue,
      cashRefundReceived: breakdown.cashRefundReceived,
      supplierAdvanceCreated: breakdown.supplierAdvanceCreated,
      reason: data.reason.trim(),
      notes: data.notes?.trim() || undefined,
      userId: authorUser.id,
      userName: authorUser.fullName,
      createdAt,
      idempotencyKey: data.idempotencyKey,
    };

    this.returns.unshift(returnRecord);
    if (data.idempotencyKey) {
      this.processedIdempotencyKeys.set(data.idempotencyKey, returnRecord);
    }
    this.notify();
    return returnRecord;
  }
}

export const purchaseReturnMockService = new PurchaseReturnMockService();
