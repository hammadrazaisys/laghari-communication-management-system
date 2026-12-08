/**
 * Inventory Management Engine Data Types
 * Laghari Communication Management System
 */

export type ProductType = 'ACCESSORY' | 'NEW_PHONE' | 'USED_PHONE' | 'OTHER';

export type MasterStatus = 'ACTIVE' | 'INACTIVE';

export interface ProductCategory {
  id: string;
  name: string;
  description?: string;
  status: MasterStatus;
  createdAt: string;
  createdBy: string;
}

export interface Brand {
  id: string;
  name: string;
  status: MasterStatus;
  createdAt?: string;
}

export interface Unit {
  id: string;
  name: string;
  shortName: string;
  status: MasterStatus;
}

export interface Product {
  id: string;
  sku: string;
  barcode?: string;
  name: string;
  categoryId: string;
  brandId: string;
  model?: string;
  unitId: string;
  productType: ProductType;
  description?: string;
  defaultPurchaseCost: number;
  defaultSalePrice: number;
  reorderLevel: number;
  imeiTracking: boolean;
  serialTracking: boolean;
  status: MasterStatus;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export type DeviceCondition = 'NEW' | 'USED';

export type DeviceStockStatus = 'AVAILABLE' | 'IN_TRANSIT' | 'SOLD' | 'DAMAGED' | 'LOST' | 'RETURNED_TO_SUPPLIER';

export interface InventoryDevice {
  id: string;
  productId: string;
  imei1: string;
  imei2?: string;
  serialNumber?: string;
  condition: DeviceCondition;
  grade?: string; // e.g. Grade A, Grade B, Grade C
  purchaseCostSnapshot: number;
  salePriceSnapshot: number;
  branchId: string;
  stockStatus: DeviceStockStatus;
  sourceType: string;
  sourceReference: string;
  purchaseId?: string;
  purchaseLineId?: string;
  stockInMovementId?: string;
  notes?: string;
  createdAt: string;
}

export type FifoLayerSourceType =
  | 'OPENING_STOCK'
  | 'PURCHASE_IN'
  | 'BRANCH_TRANSFER_IN'
  | 'CUSTOMER_RETURN'
  | 'ADJUSTMENT_IN'
  | 'PHYSICAL_COUNT_SURPLUS'
  | 'REVERSAL_IN';

export interface InventoryFifoLayer {
  layerId: string;
  branchId: string;
  productId: string;
  sourceType: FifoLayerSourceType;
  sourceId: string;
  sourceMovementId?: string;
  originalAcquisitionDate: string;
  quantityReceived: number;
  quantityRemaining: number;
  unitAcquisitionCost: number;
  createdAt: string;
  notes?: string;
}

export interface ConsumedFifoLayerBreakdown {
  layerId: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  originalAcquisitionDate: string;
  sourceType?: string;
  sourceId?: string;
}

export interface DeviceHistoryEvent {
  id: string;
  deviceId: string;
  imei1: string;
  branchId: string;
  eventType: string;
  reference: string;
  notes?: string;
  timestamp: string;
  userId: string;
}

export type StockMovementType =
  | 'OPENING_STOCK_IN'
  | 'PURCHASE_IN'
  | 'POS_SALE_OUT'
  | 'CUSTOMER_RETURN_IN'
  | 'SUPPLIER_RETURN_OUT'
  | 'BRANCH_TRANSFER_OUT'
  | 'BRANCH_TRANSFER_IN'
  | 'DAMAGE_OUT'
  | 'LOSS_OUT'
  | 'ADJUSTMENT_IN'
  | 'ADJUSTMENT_OUT'
  | 'RECONCILIATION_IN'
  | 'RECONCILIATION_OUT'
  | 'REVERSAL_IN'
  | 'REVERSAL_OUT';

export interface StockMovement {
  id: string;
  movementNo: string;
  productId: string;
  deviceId?: string;
  branchId: string;
  movementType: StockMovementType;
  quantity: number; // positive number
  unitCostSnapshot: number;
  totalCostSnapshot?: number;
  salePriceSnapshot?: number;
  consumedLayers?: ConsumedFifoLayerBreakdown[];
  sourcePurchaseId?: string;
  approvedCostBasis?: number;
  costBasisSource?: string;
  sourceType: string;
  sourceReference: string;
  reasonCode?: string;
  notes?: string;
  userId: string;
  shiftId?: string;
  createdAt: string;
  reversalOfMovementId?: string;
  status: 'POSTED' | 'REVERSED';
}

export type StockStatus = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'INACTIVE';

export interface ProductStockInfo {
  productId: string;
  branchId: string;
  availableQuantity: number;
  stockStatus: StockStatus;
  reorderLevel: number;
  costValue: number;
  retailValue: number;
  devices: InventoryDevice[];
}

export interface InventoryValuationSummary {
  totalSkus: number;
  totalQuantity: number;
  totalCostValue: number;
  totalRetailValue: number;
  lowStockCount: number;
  outOfStockCount: number;
  phonesInStockCount: number;
  accessoriesInStockCount: number;
}

export type PhysicalCountStatus =
  | 'DRAFT'
  | 'COUNTING'
  | 'SUBMITTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'POSTED';

export interface PhysicalCountItem {
  productId: string;
  systemQty: number;
  countedQty: number;
  variance: number; // countedQty - systemQty
  unitCostBasis?: number;
  costBasisSource?: string;
  countedDeviceIds?: string[];
  missingDeviceIds?: string[];
  unexpectedDeviceIds?: string[];
  unexpectedDeviceCosts?: Record<string, number>;
  notes?: string;
}

export interface PhysicalCountSession {
  id: string;
  sessionNo: string;
  branchId: string;
  status: PhysicalCountStatus;
  startedBy: string;
  startedAt: string;
  completedAt?: string;
  approvedBy?: string;
  notes?: string;
  items: PhysicalCountItem[];
  postedMovementIds?: string[];
}

export type TransferStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'IN_TRANSIT'
  | 'PARTIALLY_RECEIVED'
  | 'RECEIVED'
  | 'CANCELLED_BEFORE_DISPATCH';

export interface TransferItem {
  productId: string;
  quantity: number;
  deviceIds?: string[];
  transferredLots?: ConsumedFifoLayerBreakdown[];
  receivedQuantity?: number;
  receivedDeviceIds?: string[];
  varianceReason?: string;
}

export interface BranchTransfer {
  id: string;
  transferNo: string;
  fromBranchId: string;
  toBranchId: string;
  status: TransferStatus;
  items: TransferItem[];
  notes?: string;
  dispatchDate: string;
  dispatchedBy: string;
  receivedDate?: string;
  receivedBy?: string;
  varianceNotes?: string;
  outMovementIds?: string[];
  inMovementIds?: string[];
}
