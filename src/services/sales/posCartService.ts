/**
 * POS Active Cart State Service
 * Laghari Communication Management System
 */

import { CartItem, DiscountType, TaxMode } from '../../types/sales';
import { Product, InventoryDevice } from '../../types/inventory';
import { inventoryStockService } from '../inventory/inventoryStockService';
import { inventoryValuationService } from '../inventory/inventoryValuationService';
import { productMockService } from '../inventory/productMockService';
import { inventoryDeviceMockService } from '../inventory/inventoryDeviceMockService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const POS_CART_STORAGE_KEY = 'lc_store_pos_cart';

export interface ScanBarcodeIntoCartResult {
  status:
    | 'ADDED'
    | 'REQUIRES_IMEI'
    | 'NOT_FOUND'
    | 'OUT_OF_STOCK'
    | 'STOCK_EXCEEDED'
    | 'DEVICE_UNAVAILABLE'
    | 'CROSS_BRANCH';
  product?: Product;
  device?: InventoryDevice;
  availableDevices?: InventoryDevice[];
  error?: string;
}

class PosCartService {
  private items: CartItem[] = [];
  private invoiceDiscountType: DiscountType = 'FIXED';
  private invoiceDiscountValue = 0;
  private selectedCustomerId?: string;
  private customerName = 'Walk-in Customer';
  private customerMobile?: string;
  private notes = '';
  private pendingScanCode: string | null = null;

  private listeners: (() => void)[] = [];

  constructor() {
    const saved = loadPersistedData<{
      items?: CartItem[];
      invoiceDiscountType?: DiscountType;
      invoiceDiscountValue?: number;
      selectedCustomerId?: string;
      customerName?: string;
      customerMobile?: string;
      notes?: string;
    } | null>(POS_CART_STORAGE_KEY, null);
    if (saved) {
      this.items = saved.items || [];
      this.invoiceDiscountType = saved.invoiceDiscountType || 'FIXED';
      this.invoiceDiscountValue = saved.invoiceDiscountValue || 0;
      this.selectedCustomerId = saved.selectedCustomerId;
      this.customerName = saved.customerName || 'Walk-in Customer';
      this.customerMobile = saved.customerMobile;
      this.notes = saved.notes || '';
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    savePersistedData(POS_CART_STORAGE_KEY, {
      items: this.items,
      invoiceDiscountType: this.invoiceDiscountType,
      invoiceDiscountValue: this.invoiceDiscountValue,
      selectedCustomerId: this.selectedCustomerId,
      customerName: this.customerName,
      customerMobile: this.customerMobile,
      notes: this.notes,
    });
    this.listeners.forEach((l) => l());
  }

  getItems(): CartItem[] {
    return [...this.items];
  }

  getCustomerInfo() {
    return {
      customerId: this.selectedCustomerId,
      customerName: this.customerName,
      customerMobile: this.customerMobile,
    };
  }

  setCustomer(id?: string, name = 'Walk-in Customer', mobile?: string) {
    this.selectedCustomerId = id;
    this.customerName = name;
    this.customerMobile = mobile;
    this.notify();
  }

  getInvoiceDiscount() {
    return {
      type: this.invoiceDiscountType,
      value: this.invoiceDiscountValue,
    };
  }

  setInvoiceDiscount(type: DiscountType, value: number) {
    this.invoiceDiscountType = type;
    this.invoiceDiscountValue = Math.max(0, value);
    this.notify();
  }

  getNotes(): string {
    return this.notes;
  }

  setNotes(notes: string) {
    this.notes = notes;
    this.notify();
  }

  setPendingScanCode(code: string | null) {
    this.pendingScanCode = code ? code.trim() : null;
  }

  consumePendingScanCode(): string | null {
    const val = this.pendingScanCode;
    this.pendingScanCode = null;
    return val;
  }

  /**
   * Canonical Barcode / IMEI Scan-to-Cart Resolver
   * - Never creates duplicate product records
   * - Enforces branch stock limits (no exceeding available qty)
   * - Enforces serialized IMEI availability & branch isolation
   */
  scanBarcodeIntoCart(rawCode: string, branchId: string): ScanBarcodeIntoCartResult {
    const code = (rawCode || '').trim();
    if (!code) {
      return { status: 'NOT_FOUND', error: 'Enter or scan a valid product barcode or IMEI.' };
    }

    // 1. Check exact Serialized Device (IMEI1 / IMEI2 / Serial) first
    const matchedDevice = inventoryDeviceMockService.getDeviceByImeiOrSerial(code);
    if (matchedDevice) {
      const product = productMockService.getProductById(matchedDevice.productId);
      if (!product || product.status !== 'ACTIVE') {
        return { status: 'NOT_FOUND', error: 'Product Not Found or inactive.' };
      }
      if (matchedDevice.branchId !== branchId) {
        return {
          status: 'CROSS_BRANCH',
          product,
          device: matchedDevice,
          error: `Device IMEI ${matchedDevice.imei1} belongs to branch ${matchedDevice.branchId}, not ${branchId}.`,
        };
      }
      if (matchedDevice.stockStatus !== 'AVAILABLE') {
        return {
          status: 'DEVICE_UNAVAILABLE',
          product,
          device: matchedDevice,
          error: `Device IMEI ${matchedDevice.imei1} is ${matchedDevice.stockStatus} and cannot be sold.`,
        };
      }

      const addRes = this.addItem(product, branchId, matchedDevice);
      if (!addRes.success) {
        return {
          status: 'DEVICE_UNAVAILABLE',
          product,
          device: matchedDevice,
          error: addRes.error,
        };
      }
      return { status: 'ADDED', product, device: matchedDevice };
    }

    // 2. Check Product Barcode or SKU
    const product =
      productMockService.getProductByBarcode(code) || productMockService.getProductBySku(code);
    if (!product || product.status !== 'ACTIVE') {
      return { status: 'NOT_FOUND', error: `Product Not Found for barcode "${code}".` };
    }

    const available = inventoryStockService.getAvailableQuantity(product.id, branchId);
    if (available <= 0) {
      return {
        status: 'OUT_OF_STOCK',
        product,
        error: `"${product.name}" is out of stock in branch ${branchId}.`,
      };
    }

    if (product.imeiTracking) {
      const devices = inventoryDeviceMockService.getDevicesByProductAndBranch(
        product.id,
        branchId,
        true
      );
      const inCartDeviceIds = new Set(this.items.flatMap((it) => it.selectedDeviceIds));
      const availableDevices = devices.filter((d) => !inCartDeviceIds.has(d.id));
      if (availableDevices.length === 0) {
        return {
          status: 'STOCK_EXCEEDED',
          product,
          error: `All available IMEI units for "${product.name}" are already in the cart.`,
        };
      }
      return { status: 'REQUIRES_IMEI', product, availableDevices };
    }

    const res = this.addItem(product, branchId);
    if (!res.success) {
      return { status: 'STOCK_EXCEEDED', product, error: res.error };
    }
    return { status: 'ADDED', product };
  }

  /**
   * Adds an item or updates existing item in cart
   */
  addItem(product: Product, branchId: string, exactDevice?: InventoryDevice, availableStockOverride?: number): { success: boolean; error?: string } {
    if (product.imeiTracking) {
      if (!exactDevice) {
        return { success: false, error: 'Please select an exact handset/device for IMEI tracked items.' };
      }

      if (exactDevice.branchId !== branchId) {
        return {
          success: false,
          error: `Device IMEI ${exactDevice.imei1} is located in branch ${exactDevice.branchId}, not current sales branch ${branchId}. Cross-branch sales are blocked.`,
        };
      }

      if (exactDevice.stockStatus !== 'AVAILABLE') {
        return { success: false, error: `Device ${exactDevice.imei1} is currently ${exactDevice.stockStatus}.` };
      }
    }

    const availableStock =
      availableStockOverride !== undefined
        ? availableStockOverride
        : inventoryStockService.getAvailableQuantity(product.id, branchId);
    if (availableStock <= 0) {
      return { success: false, error: `"${product.name}" is completely out of stock at this branch.` };
    }

    const existingIdx = this.items.findIndex((it) => it.productId === product.id);

    if (product.imeiTracking && exactDevice) {

      // Check if device is already added
      const alreadyInCart = this.items.some((it) =>
        it.selectedDeviceIds.includes(exactDevice.id)
      );
      if (alreadyInCart) {
        return { success: false, error: `Device IMEI ${exactDevice.imei1} is already in the cart.` };
      }

      if (existingIdx !== -1) {
        const item = this.items[existingIdx];
        item.selectedDeviceIds.push(exactDevice.id);
        item.imeis.push(exactDevice.imei1);
        if (!item.deviceCostSnapshots) {
          item.deviceCostSnapshots = [];
        }
        item.deviceCostSnapshots.push(exactDevice.purchaseCostSnapshot);
        item.quantity = item.selectedDeviceIds.length;
        const totalDevCost = item.deviceCostSnapshots.reduce((a, b) => a + b, 0);
        item.costBasisSnapshot = totalDevCost / item.quantity;
      } else {
        this.items.push({
          id: `cart-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          barcode: product.barcode,
          quantity: 1,
          unitSalePrice: exactDevice.salePriceSnapshot || product.defaultSalePrice,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: exactDevice.purchaseCostSnapshot,
          deviceCostSnapshots: [exactDevice.purchaseCostSnapshot],
          selectedDeviceIds: [exactDevice.id],
          imeis: [exactDevice.imei1],
          availableBranchStock: availableStock,
        });
      }
    } else {
      // Normal accessory / non-IMEI item (live preview uses oldest FIFO layer unit cost)
      const previewFifoCost = inventoryValuationService.getOldestAvailableUnitCost(
        product.id,
        branchId
      );
      if (existingIdx !== -1) {
        const item = this.items[existingIdx];
        if (item.quantity + 1 > availableStock) {
          return {
            success: false,
            error: `Only ${availableStock} unit(s) of "${product.name}" are available in branch stock.`,
          };
        }
        item.quantity += 1;
        item.costBasisSnapshot = previewFifoCost;
      } else {
        this.items.push({
          id: `cart-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          barcode: product.barcode,
          quantity: 1,
          unitSalePrice: product.defaultSalePrice,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: previewFifoCost,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: availableStock,
        });
      }
    }

    this.notify();
    return { success: true };
  }

  updateQuantity(productId: string, quantity: number): { success: boolean; error?: string } {
    const item = this.items.find((it) => it.productId === productId);
    if (!item) return { success: false, error: 'Item not in cart.' };

    if (item.selectedDeviceIds.length > 0) {
      return { success: false, error: 'For phones, quantity is set by selected IMEI devices.' };
    }

    if (quantity <= 0) {
      this.removeItem(productId);
      return { success: true };
    }

    if (quantity > item.availableBranchStock) {
      return {
        success: false,
        error: `Only ${item.availableBranchStock} unit(s) are available in stock.`,
      };
    }

    item.quantity = quantity;
    this.notify();
    return { success: true };
  }

  removeDevice(productId: string, deviceId: string) {
    const item = this.items.find((it) => it.productId === productId);
    if (!item) return;

    const devIndex = item.selectedDeviceIds.indexOf(deviceId);
    if (devIndex !== -1) {
      item.selectedDeviceIds.splice(devIndex, 1);
      if (item.imeis && item.imeis.length > devIndex) {
        item.imeis.splice(devIndex, 1);
      }
      if (item.deviceCostSnapshots && item.deviceCostSnapshots.length > devIndex) {
        item.deviceCostSnapshots.splice(devIndex, 1);
      }
    }
    item.quantity = item.selectedDeviceIds.length;

    if (item.quantity === 0) {
      this.removeItem(productId);
    } else {
      if (item.deviceCostSnapshots && item.deviceCostSnapshots.length > 0) {
        const totalDevCost = item.deviceCostSnapshots.reduce((a, b) => a + b, 0);
        item.costBasisSnapshot = totalDevCost / item.quantity;
      }
      this.notify();
    }
  }

  updateLineDiscount(productId: string, discountType: DiscountType, discountValue: number) {
    const item = this.items.find((it) => it.productId === productId);
    if (item) {
      item.discountType = discountType;
      item.discountValue = Math.max(0, discountValue);
      this.notify();
    }
  }

  updateLineTax(productId: string, _taxMode: TaxMode, _taxRate: number) {
    const item = this.items.find((it) => it.productId === productId);
    if (item) {
      item.taxMode = 'NO_TAX';
      item.taxRate = 0;
      this.notify();
    }
  }

  removeItem(productId: string) {
    this.items = this.items.filter((it) => it.productId !== productId);
    this.notify();
  }

  clearCart() {
    this.items = [];
    this.invoiceDiscountType = 'FIXED';
    this.invoiceDiscountValue = 0;
    this.selectedCustomerId = undefined;
    this.customerName = 'Walk-in Customer';
    this.customerMobile = undefined;
    this.notes = '';
    this.notify();
  }
}

export const posCartService = new PosCartService();
