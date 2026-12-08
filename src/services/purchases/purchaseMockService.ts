/**
 * Canonical Purchase Entry & Execution Mock Service
 * Laghari Communication Management System
 *
 * Rules:
 * 1. Inventory purchase is NOT an operating Expense.
 * 2. Affects: inventory stock (via PURCHASE_IN), inventory cost snapshot,
 *    payment account if paid, supplier payable if credit/partial.
 * 3. Does NOT directly change product quantity; delegates to stockMovementMockService.
 * 4. Atomic execution: if any validation fails, nothing is posted.
 * 5. No hard delete for posted purchases.
 */

import {
  Purchase,
  PurchaseItem,
  PurchaseStatus,
  PurchasePaymentMode,
} from '../../types/purchases';
import { purchaseCalculationService } from './purchaseCalculationService';
import { supplierMockService } from './supplierMockService';
import { supplierLedgerMockService } from './supplierLedgerMockService';
import { stockMovementMockService } from '../inventory/stockMovementMockService';
import { inventoryDeviceMockService } from '../inventory/inventoryDeviceMockService';
import { productMockService } from '../inventory/productMockService';
import { paymentAccountMockService } from '../account/paymentAccountMockService';
import { accountLedgerMockService } from '../account/accountLedgerMockService';
import { isTodayInLocalBusinessDay } from '../../utils/dateRange';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const PURCHASES_STORAGE_KEY = 'lc_store_purchases';

class PurchaseMockService {
  private purchases: Purchase[] = loadPersistedData<Purchase[]>(PURCHASES_STORAGE_KEY, []);

  private listeners: (() => void)[] = [];

  constructor() {
    // Clean first-launch state; persisted purchases loaded above
  }

  _hydrateForTests(seedPurchases: Purchase[]): void {
    this.purchases = seedPurchases.map((p) => ({ ...p }));
    if (seedPurchases.length === 0) {
      this.notify();
      return;
    }
    supplierLedgerMockService.addEntry({
      supplierId: 'SUP-0001',
      entryType: 'CREDIT_PURCHASE',
      reference: 'PUR-2026-0002',
      credit: 90000,
      debit: 0,
      branchId: 'BR-001',
      userId: 'usr-superadmin',
      userName: 'Super Admin',
      notes: 'Credit purchase PUR-2026-0002 (Samsung Galaxy A15 x2)',
    });
    supplierLedgerMockService.addEntry({
      supplierId: 'SUP-0002',
      entryType: 'CREDIT_PURCHASE',
      reference: 'PUR-2026-0003',
      credit: 50000,
      debit: 0,
      branchId: 'BR-001',
      userId: 'usr-superadmin',
      userName: 'Super Admin',
      notes: 'Purchase invoice PUR-2026-0003',
    });
    supplierLedgerMockService.addEntry({
      supplierId: 'SUP-0002',
      entryType: 'SUPPLIER_PAYMENT',
      reference: 'PUR-2026-0003',
      credit: 0,
      debit: 20000,
      branchId: 'BR-001',
      userId: 'usr-superadmin',
      userName: 'Super Admin',
      notes: 'Down payment paid via Meezan Bank at purchase',
    });
    try {
      inventoryDeviceMockService.registerDevice({
        productId: 'prod-phn-04',
        imei1: '354890123456787',
        imei2: '354890123456788',
        serialNumber: 'RF8N1234ABF',
        condition: 'NEW',
        purchaseCostSnapshot: 45000,
        salePriceSnapshot: 52000,
        branchId: 'BR-001',
        stockStatus: 'AVAILABLE',
        sourceType: 'PURCHASE',
        sourceReference: 'PUR-2026-0002',
        notes: 'Purchased from ABC Mobiles Distribution',
      });
      inventoryDeviceMockService.registerDevice({
        productId: 'prod-phn-04',
        imei1: '354890123456789',
        imei2: '354890123456790',
        serialNumber: 'RF8N1234ABG',
        condition: 'NEW',
        purchaseCostSnapshot: 45000,
        salePriceSnapshot: 52000,
        branchId: 'BR-001',
        stockStatus: 'AVAILABLE',
        sourceType: 'PURCHASE',
        sourceReference: 'PUR-2026-0002',
        notes: 'Purchased from ABC Mobiles Distribution',
      });
    } catch {
      // Ignored if already registered
    }
    this.listeners.forEach((l) => l());
  }

  subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    savePersistedData(PURCHASES_STORAGE_KEY, this.purchases);
    this.listeners.forEach((l) => l());
  }

  getAllPurchases(): Purchase[] {
    return [...this.purchases].sort(
      (a, b) => new Date(b.purchaseDate).getTime() - new Date(a.purchaseDate).getTime()
    );
  }

  getPurchases(branchId = 'ALL'): Purchase[] {
    if (branchId === 'ALL') {
      return this.getAllPurchases();
    }
    return this.purchases
      .filter((p) => p.branchId === branchId)
      .sort((a, b) => new Date(b.purchaseDate).getTime() - new Date(a.purchaseDate).getTime());
  }

  getPurchaseById(id: string): Purchase | undefined {
    return this.purchases.find((p) => p.id === id || p.purchaseNo === id);
  }

  getPurchasesBySupplier(supplierId: string, branchId?: string): Purchase[] {
    return this.purchases
      .filter((p) => {
        const matchSupplier = p.supplierId === supplierId;
        const matchBranch = !branchId || branchId === 'ALL' || p.branchId === branchId;
        return matchSupplier && matchBranch;
      })
      .sort((a, b) => new Date(b.purchaseDate).getTime() - new Date(a.purchaseDate).getTime());
  }

  getRecentPurchasesByProduct(productId: string, limit = 5): Purchase[] {
    return this.purchases
      .filter((p) => p.items.some((it) => it.productId === productId))
      .sort((a, b) => new Date(b.purchaseDate).getTime() - new Date(a.purchaseDate).getTime())
      .slice(0, limit);
  }

  getLastPurchaseCost(productId: string): number | null {
    const list = this.getRecentPurchasesByProduct(productId, 1);
    if (list.length === 0) return null;
    const item = list[0].items.find((it) => it.productId === productId);
    return item ? item.unitCost : null;
  }

  getTodayPurchases(branchId = 'ALL'): { count: number; totalAmount: number } {
    const todayList = this.purchases.filter((p) => {
      const matchBranch = branchId === 'ALL' || p.branchId === branchId;
      const matchDate = isTodayInLocalBusinessDay(p.purchaseDate);
      return matchBranch && matchDate;
    });

    const totalAmount = todayList.reduce((sum, p) => sum + p.grandTotal, 0);
    return { count: todayList.length, totalAmount };
  }

  generateNextPurchaseNo(): string {
    const year = new Date().getFullYear();
    const count = this.purchases.length + 1;
    return `PUR-${year}-${String(count).padStart(4, '0')}`;
  }

  /**
   * ATOMIC PURCHASE POSTING ENGINE
   * Implements strict validation and all transactional side effects
   */
  postPurchase(
    data: {
      supplierId: string;
      supplierInvoiceNo: string;
      purchaseDate?: string;
      branchId: string;
      items: PurchaseItem[];
      paymentMode: PurchasePaymentMode;
      paidAmount: number;
      paymentAccountId?: string;
      globalDiscount?: number;
      globalTax?: number;
      otherCosts?: number;
      notes?: string;
      attachmentRef?: string;
      source?: 'MANUAL' | 'AI_SUPPLIER_INVOICE';
    },
    authorUser: { id: string; fullName: string; role: string }
  ): Purchase {
    // 1. Concrete branch & basic validation (ALL prohibited)
    if (!data.branchId || data.branchId === 'ALL') {
      throw new Error('A concrete branch must be selected before posting a purchase (ALL BRANCHES is read-only).');
    }
    if (!data.supplierId) {
      throw new Error('Supplier is required for purchase entry.');
    }
    const supplier = supplierMockService.getSupplierById(data.supplierId);
    if (!supplier) {
      throw new Error('Supplier not found.');
    }
    if (supplier.status === 'INACTIVE') {
      throw new Error('Cannot record purchases for an inactive supplier.');
    }
    if (!data.items || data.items.length === 0) {
      throw new Error('At least one product line is required.');
    }

    // 2. Validate Items & IMEIs
    for (const item of data.items) {
      if (item.quantity <= 0) {
        throw new Error(`Quantity for product "${item.productName}" must be greater than zero.`);
      }
      if (item.unitCost < 0) {
        throw new Error(`Unit cost for product "${item.productName}" cannot be negative.`);
      }

      const product = productMockService.getProductById(item.productId);
      if (!product) {
        throw new Error(`Product ID "${item.productId}" not found.`);
      }

      if (product.imeiTracking) {
        if (!item.devices || item.devices.length !== item.quantity) {
          throw new Error(
            `Product "${product.name}" requires exactly ${item.quantity} IMEI device record(s). Currently provided: ${item.devices?.length || 0}.`
          );
        }

        // Validate each device IMEI uniqueness
        for (const dev of item.devices) {
          if (!dev.imei1 || dev.imei1.trim().length < 8) {
            throw new Error(`Valid IMEI 1 is required for all entered devices.`);
          }
          if (inventoryDeviceMockService.isImeiRegistered(dev.imei1)) {
            throw new Error(
              `IMEI "${dev.imei1}" is already registered in inventory. Duplicate IMEIs are strictly blocked.`
            );
          }
          if (dev.imei2 && inventoryDeviceMockService.isImeiRegistered(dev.imei2)) {
            throw new Error(`IMEI 2 "${dev.imei2}" is already registered in inventory.`);
          }
          if (dev.serialNumber && inventoryDeviceMockService.isSerialRegistered(dev.serialNumber)) {
            throw new Error(`Serial Number "${dev.serialNumber}" is already registered.`);
          }
        }
      }
    }

    // 3. Centralized calculation of totals
    const totals = purchaseCalculationService.calculatePurchaseTotals(
      data.items,
      data.globalDiscount || 0,
      data.globalTax || 0,
      data.otherCosts || 0,
      data.paidAmount
    );

    // 4. Validate payment requirements
    if (data.paymentMode === 'CASH' || data.paymentMode === 'ONLINE') {
      if (!data.paymentAccountId) {
        throw new Error(`Please select a payment account for ${data.paymentMode.toLowerCase()} payment.`);
      }
      totals.paidAmount = totals.grandTotal;
      totals.outstandingAmount = 0;
    } else if (data.paymentMode === 'CREDIT') {
      totals.paidAmount = 0;
      totals.outstandingAmount = totals.grandTotal;
    } else if (data.paymentMode === 'PARTIAL') {
      if (totals.paidAmount <= 0) {
        throw new Error('Partial payment mode requires an upfront payment amount greater than zero.');
      }
      if (totals.paidAmount >= totals.grandTotal) {
        throw new Error('Partial payment cannot equal or exceed Grand Total. Use Cash or Online mode.');
      }
      if (!data.paymentAccountId) {
        throw new Error('Please select the payment account used for partial payment.');
      }
      totals.outstandingAmount = totals.grandTotal - totals.paidAmount;
    }

    // 5. Validate payment account branch, status, and balance BEFORE any state mutation
    let paymentAccountName = undefined;
    if (totals.paidAmount > 0 && data.paymentAccountId) {
      const account = paymentAccountMockService.getAccountById(data.paymentAccountId);
      if (!account) {
        throw new Error('Selected payment account was not found.');
      }
      if (account.status === 'INACTIVE') {
        throw new Error('Selected payment account is inactive.');
      }
      if (account.branchId !== data.branchId) {
        throw new Error(
          `Cross-branch purchase payment blocked: payment account "${account.name}" belongs to branch ${account.branchId}, not ${data.branchId}.`
        );
      }
      if (account.type === 'LOAD_WALLET') {
        throw new Error(
          `Payment account "${account.name}" is a LOAD_WALLET float and cannot be used for supplier purchases.`
        );
      }
      if (account.currentBalance < totals.paidAmount && !account.allowNegativeBalance) {
        throw new Error(
          `Insufficient balance in "${account.name}". Available: Rs ${account.currentBalance.toLocaleString()}, required: Rs ${totals.paidAmount.toLocaleString()}.`
        );
      }
      paymentAccountName = account.name;
    }

    // Determine purchase status
    let status: PurchaseStatus = 'POSTED';
    if (totals.paidAmount === totals.grandTotal) {
      status = 'PAID';
    } else if (totals.paidAmount === 0) {
      status = 'CREDIT';
    } else {
      status = 'PARTIALLY_PAID';
    }

    const purchaseNo = this.generateNextPurchaseNo();
    const purchaseDate = data.purchaseDate || new Date().toISOString();

    // 6. ATOMIC TRANSACTION EXECUTION:
    const registeredDevices: string[] = [];
    try {
      // Step A: Register individual IMEI devices (if tracked) and post PURCHASE_IN stock movements
      for (let lineIdx = 0; lineIdx < data.items.length; lineIdx++) {
        const item = data.items[lineIdx];
        const product = productMockService.getProductById(item.productId)!;
        const purchaseLineId = item.id || `${purchaseNo}-L${lineIdx + 1}`;
        item.id = purchaseLineId;

        if (product.imeiTracking && item.devices) {
          for (const dev of item.devices) {
            const registeredDev = inventoryDeviceMockService.registerDevice(
              {
                productId: product.id,
                imei1: dev.imei1.trim(),
                imei2: dev.imei2?.trim() || undefined,
                serialNumber: dev.serialNumber?.trim() || undefined,
                condition: dev.condition,
                grade: dev.grade?.trim() || undefined,
                purchaseCostSnapshot: dev.unitCost,
                salePriceSnapshot: dev.intendedSalePrice || product.defaultSalePrice,
                branchId: data.branchId,
                stockStatus: 'AVAILABLE',
                sourceType: 'PURCHASE',
                sourceReference: purchaseNo,
                purchaseId: purchaseNo,
                purchaseLineId,
                notes: `Purchased from ${supplier.name} on ${purchaseNo}`,
              },
              authorUser.fullName
            );
            registeredDevices.push(registeredDev.id);

            // Post canonical stock movement for each device
            const devMov = stockMovementMockService.postMovement({
              productId: product.id,
              deviceId: registeredDev.id,
              branchId: data.branchId,
              movementType: 'PURCHASE_IN',
              quantity: 1,
              unitCostSnapshot: dev.unitCost,
              salePriceSnapshot: dev.intendedSalePrice || product.defaultSalePrice,
              sourcePurchaseId: purchaseNo,
              sourceType: 'PURCHASE',
              sourceReference: purchaseNo,
              reasonCode: 'VENDOR_PURCHASE',
              notes: `Purchase ${purchaseNo} (Device IMEI: ${registeredDev.imei1})`,
              userId: authorUser.id,
              createdAt: purchaseDate,
              originalAcquisitionDate: purchaseDate,
            });
            inventoryDeviceMockService.attachStockInMovement(registeredDev.id, devMov.id);
          }
        } else {
          // Non-IMEI bulk accessory stock movement -> creates FIFO cost layer
          stockMovementMockService.postMovement({
            productId: product.id,
            branchId: data.branchId,
            movementType: 'PURCHASE_IN',
            quantity: item.quantity,
            unitCostSnapshot: item.unitCost,
            salePriceSnapshot: product.defaultSalePrice,
            sourcePurchaseId: purchaseNo,
            sourceType: 'PURCHASE',
            sourceReference: purchaseNo,
            reasonCode: 'VENDOR_PURCHASE',
            notes: `Purchase ${purchaseNo} (${item.quantity} ${product.unitId || 'pcs'})`,
            userId: authorUser.id,
            createdAt: purchaseDate,
            originalAcquisitionDate: purchaseDate,
          });
        }

        // Update product default purchase cost to reflect recent cost (snapshots remain historical)
        productMockService.updateProduct(item.productId, {
          defaultPurchaseCost: item.unitCost,
        });
      }

      // Step B: Deduct from payment account if paid amount > 0
      if (totals.paidAmount > 0 && data.paymentAccountId) {
        const closingBal = paymentAccountMockService.updateBalance(
          data.paymentAccountId,
          -totals.paidAmount
        );
        accountLedgerMockService.addEntry({
          branchId: data.branchId,
          accountId: data.paymentAccountId,
          accountName: paymentAccountName || 'Account',
          timestamp: new Date().toISOString(),
          type: 'PURCHASE_PAYMENT',
          sourceType: 'PURCHASE_PAYMENT',
          sourceId: purchaseNo,
          direction: 'MONEY_OUT',
          amount: totals.paidAmount,
          reference: purchaseNo,
          moneyIn: 0,
          moneyOut: totals.paidAmount,
          runningBalance: closingBal,
          balanceAfter: closingBal,
          userId: authorUser.id,
          actorUserId: authorUser.id,
          userName: authorUser.fullName,
          notes: `Purchase payment to ${supplier.name} (${purchaseNo})`,
        });
      }

      // Step C: Post supplier ledger records
      // Transparent double-entry: Record full purchase credit, then payment debit if paid
      supplierLedgerMockService.addEntry({
        supplierId: supplier.id,
        entryType: 'CREDIT_PURCHASE',
        reference: purchaseNo,
        credit: totals.grandTotal,
        debit: 0,
        branchId: data.branchId,
        userId: authorUser.id,
        userName: authorUser.fullName,
        notes: `Purchase invoice ${purchaseNo} (${data.supplierInvoiceNo})`,
      });

      if (totals.paidAmount > 0) {
        supplierLedgerMockService.addEntry({
          supplierId: supplier.id,
          entryType: 'SUPPLIER_PAYMENT',
          reference: purchaseNo,
          credit: 0,
          debit: totals.paidAmount,
          branchId: data.branchId,
          userId: authorUser.id,
          userName: authorUser.fullName,
          notes: `Paid at purchase via ${paymentAccountName || 'Cash'}`,
        });
      }

      // Step D: Create and persist the finalized Purchase record
      const newPurchase: Purchase = {
        id: purchaseNo,
        purchaseNo,
        supplierId: supplier.id,
        supplierName: supplier.name,
        supplierInvoiceNo: data.supplierInvoiceNo.trim() || purchaseNo,
        purchaseDate,
        branchId: data.branchId,
        enteredBy: authorUser.fullName,
        userId: authorUser.id,
        status,
        paymentMode: data.paymentMode,
        paidAmount: totals.paidAmount,
        outstandingAmount: totals.outstandingAmount,
        paymentAccountId: data.paymentAccountId,
        paymentAccountName,
        subtotal: totals.subtotal,
        discount: totals.discount,
        tax: totals.tax,
        otherCosts: totals.otherCosts,
        grandTotal: totals.grandTotal,
        items: data.items,
        notes: data.notes?.trim() || undefined,
        attachmentRef: data.attachmentRef?.trim() || undefined,
        source: data.source || 'MANUAL',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      this.purchases.unshift(newPurchase);
      this.notify();
      return newPurchase;
    } catch (err: any) {
      throw new Error(`Atomic purchase posting failed: ${err.message || 'Unknown error'}`);
    }
  }

  recordPurchaseReturnEffect(
    purchaseId: string,
    returnedLines: {
      purchaseLineId?: string;
      productId: string;
      quantity: number;
      deviceIds?: string[];
    }[],
    payableReduction: number
  ): void {
    const pur = this.purchases.find((p) => p.id === purchaseId || p.purchaseNo === purchaseId);
    if (!pur) return;

    returnedLines.forEach((rl) => {
      const line = rl.purchaseLineId
        ? pur.items.find((it) => it.id === rl.purchaseLineId)
        : pur.items.find((it) => it.productId === rl.productId);
      if (line) {
        line.returnedQuantity = (line.returnedQuantity || 0) + rl.quantity;
        if (rl.deviceIds && rl.deviceIds.length > 0) {
          const prev = new Set(line.returnedDeviceIds || []);
          rl.deviceIds.forEach((id) => prev.add(id));
          line.returnedDeviceIds = Array.from(prev);
        }
      }
    });

    if (payableReduction > 0) {
      pur.outstandingAmount = Math.max(
        0,
        Math.round((pur.outstandingAmount - payableReduction) * 100) / 100
      );
      if (pur.outstandingAmount === 0 && pur.status !== 'REVERSED') {
        pur.status = 'PAID';
      }
    }
    pur.updatedAt = new Date().toISOString();
    this.notify();
  }
}

export const purchaseMockService = new PurchaseMockService();
