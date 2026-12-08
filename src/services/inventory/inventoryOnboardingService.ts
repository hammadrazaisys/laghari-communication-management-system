/**
 * Canonical Unified Product + Opening Stock Onboarding Service
 * Laghari Communication Management System
 *
 * Enforces:
 * - Atomic validation of ALL Product Master + Opening Stock + Serialized IMEI fields BEFORE any mutation
 * - Branch enforcement: Super Admin must choose concrete branch for Opening Stock (ALL blocked);
 *   Admin locked to assignedBranch; cross-branch direct stock addition prohibited.
 * - Serialized products reconcile exact Opening Quantity === device identifier count (unique IMEI1/IMEI2/Serial)
 * - Non-serialized products post OPENING_STOCK_IN movement -> canonical FIFO opening layer
 * - Zero fake Purchase / Supplier Payable / Financial Account entries for Opening Stock initialization
 */

import { Product, ProductType, StockMovement } from '../../types/inventory';
import { UserRole } from '../../types/auth';
import { productMockService } from './productMockService';
import { inventoryDeviceMockService } from './inventoryDeviceMockService';
import { stockMovementMockService } from './stockMovementMockService';

export interface OpeningDeviceInput {
  imei1: string;
  imei2?: string;
  serialNumber?: string;
  condition?: 'NEW' | 'USED';
  grade?: string;
  unitCost?: number;
}

export interface CreateProductWithOpeningStockInput {
  productType: ProductType;
  name: string;
  categoryId: string;
  brandId: string;
  model?: string;
  unitId: string;
  sku: string;
  barcode?: string;
  description?: string;
  reorderLevel: number;
  defaultPurchaseCost: number;
  defaultSalePrice: number;
  imeiTracking: boolean;
  serialTracking: boolean;
  status?: 'ACTIVE' | 'INACTIVE';

  // Opening Stock initialization (optional: openingQuantity = 0 creates master only)
  branchId: string | 'ALL';
  openingQuantity: number;
  openingUnitCost?: number;
  openingReference?: string;
  openingNotes?: string;
  devices?: OpeningDeviceInput[];

  // Actor attribution & role enforcement
  actorUserId: string;
  actorName: string;
  actorRole: UserRole;
  actorAssignedBranchId?: string | null;
}

export interface CreateProductWithOpeningStockResult {
  product: Product;
  openingStockPosted: boolean;
  branchId?: string;
  quantityAdded: number;
  devicesAdded: number;
  totalOpeningCostValue: number;
  movements: StockMovement[];
}

export function validateOpeningStockBranchAccess(params: {
  branchId: string | 'ALL' | undefined;
  actorRole: UserRole;
  actorAssignedBranchId?: string | null;
}): string {
  if (params.actorRole === 'SALES') {
    throw new Error('Sales operators are not permitted to create Product Master or Opening Stock.');
  }

  const branchId = (params.branchId || '').trim();
  if (!branchId || branchId === 'ALL') {
    throw new Error('Select a branch to add opening stock.');
  }

  if (params.actorRole === 'ADMIN') {
    if (!params.actorAssignedBranchId) {
      throw new Error('Assigned branch is required for Branch Admin.');
    }
    if (branchId !== params.actorAssignedBranchId) {
      throw new Error(
        `Cross-branch direct stock addition is prohibited. Admin can post opening stock only to assigned branch (${params.actorAssignedBranchId}).`
      );
    }
  }

  return branchId;
}

class InventoryOnboardingService {
  /**
   * Validates ALL product master, branch, and opening stock inputs BEFORE mutating any store.
   * Ensures atomicity so failed opening stock validation never leaves half-created product or stock.
   */
  createProductWithOpeningStock(
    input: CreateProductWithOpeningStockInput
  ): CreateProductWithOpeningStockResult {
    if (input.actorRole === 'SALES') {
      throw new Error('Sales role does not have permission to manage Product Master or Opening Stock.');
    }

    const name = (input.name || '').trim();
    if (!name) {
      throw new Error('Product Name is required.');
    }

    const sku = (input.sku || '').trim().toUpperCase();
    if (!sku) {
      throw new Error('SKU is required.');
    }
    if (productMockService.isSkuTaken(sku)) {
      throw new Error(`SKU "${sku}" is already in use.`);
    }

    const barcode = (input.barcode || '').trim();
    if (barcode && productMockService.isBarcodeTaken(barcode)) {
      throw new Error(`Barcode "${barcode}" is already assigned to another product.`);
    }

    if (!input.categoryId) {
      throw new Error('Category is required.');
    }
    if (!input.brandId) {
      throw new Error('Brand is required.');
    }
    if (!input.unitId) {
      throw new Error('Unit is required.');
    }

    const defaultPurchaseCost = Number(input.defaultPurchaseCost);
    if (!Number.isFinite(defaultPurchaseCost) || defaultPurchaseCost < 0) {
      throw new Error('Opening / Purchase Unit Cost cannot be negative.');
    }

    const defaultSalePrice = Number(input.defaultSalePrice);
    if (!Number.isFinite(defaultSalePrice) || defaultSalePrice < 0) {
      throw new Error('Default Selling Price cannot be negative.');
    }

    const reorderLevel = Math.trunc(Number(input.reorderLevel));
    if (!Number.isFinite(reorderLevel) || reorderLevel < 0) {
      throw new Error('Reorder Level cannot be negative.');
    }

    const openingQty = Number(input.openingQuantity ?? 0);
    if (!Number.isFinite(openingQty) || openingQty < 0 || !Number.isInteger(openingQty)) {
      throw new Error('Opening Quantity must be a non-negative whole number.');
    }

    const effectiveUnitCost =
      input.openingUnitCost !== undefined ? Number(input.openingUnitCost) : defaultPurchaseCost;
    if (!Number.isFinite(effectiveUnitCost) || effectiveUnitCost < 0) {
      throw new Error('Opening Unit Cost cannot be negative.');
    }

    const isSerialized = Boolean(input.imeiTracking);
    let concreteBranchId: string | undefined;
    const normalizedDevices: Array<{
      imei1: string;
      imei2?: string;
      serialNumber?: string;
      condition: 'NEW' | 'USED';
      grade?: string;
      unitCost: number;
    }> = [];

    // Validate Opening Stock rules strictly BEFORE creating product master
    if (openingQty > 0) {
      concreteBranchId = validateOpeningStockBranchAccess({
        branchId: input.branchId,
        actorRole: input.actorRole,
        actorAssignedBranchId: input.actorAssignedBranchId,
      });

      if (isSerialized) {
        const devices = input.devices || [];
        if (devices.length !== openingQty) {
          throw new Error(
            `Serialized opening quantity (${openingQty}) must match exact device identifier rows (${devices.length}).`
          );
        }

        const seenImeis = new Set<string>();
        const seenSerials = new Set<string>();

        devices.forEach((dev, idx) => {
          const rowNum = idx + 1;
          const imei1 = (dev.imei1 || '').trim();
          const imei2 = (dev.imei2 || '').trim() || undefined;
          const serialNumber = (dev.serialNumber || '').trim() || undefined;
          const devCost =
            dev.unitCost !== undefined && Number.isFinite(Number(dev.unitCost))
              ? Number(dev.unitCost)
              : effectiveUnitCost;

          if (!imei1 || imei1.length < 8) {
            throw new Error(`Device #${rowNum}: Valid IMEI 1 (minimum 8 characters) is required.`);
          }
          if (devCost < 0) {
            throw new Error(`Device #${rowNum}: Unit cost cannot be negative.`);
          }
          if (seenImeis.has(imei1)) {
            throw new Error(`Device #${rowNum}: Duplicate IMEI 1 "${imei1}" within entry.`);
          }
          if (inventoryDeviceMockService.isImeiRegistered(imei1)) {
            throw new Error(`Device #${rowNum}: IMEI "${imei1}" is already registered in inventory.`);
          }
          seenImeis.add(imei1);

          if (imei2) {
            if (imei2 === imei1 || seenImeis.has(imei2)) {
              throw new Error(`Device #${rowNum}: Duplicate IMEI 2 "${imei2}" within entry.`);
            }
            if (inventoryDeviceMockService.isImeiRegistered(imei2)) {
              throw new Error(`Device #${rowNum}: IMEI 2 "${imei2}" is already registered in inventory.`);
            }
            seenImeis.add(imei2);
          }

          if (serialNumber) {
            const lowerSerial = serialNumber.toLowerCase();
            if (seenSerials.has(lowerSerial)) {
              throw new Error(`Device #${rowNum}: Duplicate Serial "${serialNumber}" within entry.`);
            }
            if (inventoryDeviceMockService.isSerialRegistered(serialNumber)) {
              throw new Error(`Device #${rowNum}: Serial "${serialNumber}" is already registered in inventory.`);
            }
            seenSerials.add(lowerSerial);
          }

          normalizedDevices.push({
            imei1,
            imei2,
            serialNumber,
            condition: dev.condition || (input.productType === 'USED_PHONE' ? 'USED' : 'NEW'),
            grade: dev.grade?.trim() || (input.productType === 'USED_PHONE' ? 'Grade A' : undefined),
            unitCost: devCost,
          });
        });
      }
    }

    // All validation passed — commit atomically
    const newProduct = productMockService.addProduct({
      sku,
      barcode: barcode || undefined,
      name,
      categoryId: input.categoryId,
      brandId: input.brandId,
      model: input.model?.trim() || undefined,
      unitId: input.unitId,
      productType: input.productType,
      description: input.description?.trim() || undefined,
      defaultPurchaseCost,
      defaultSalePrice,
      reorderLevel,
      imeiTracking: isSerialized,
      serialTracking: Boolean(input.serialTracking),
      status: input.status || 'ACTIVE',
      createdBy: input.actorName || 'Admin',
      updatedBy: input.actorName || 'Admin',
    });

    const movements: StockMovement[] = [];
    let totalCostValue = 0;

    if (openingQty > 0 && concreteBranchId) {
      const ref = (input.openingReference || '').trim() || `OPN-${newProduct.sku}`;
      const baseNotes =
        (input.openingNotes || '').trim() || 'Initial Opening Stock posted on Product creation';

      if (isSerialized) {
        for (const devRow of normalizedDevices) {
          const registered = inventoryDeviceMockService.registerDevice(
            {
              productId: newProduct.id,
              imei1: devRow.imei1,
              imei2: devRow.imei2,
              serialNumber: devRow.serialNumber,
              condition: devRow.condition,
              grade: devRow.grade,
              purchaseCostSnapshot: devRow.unitCost,
              salePriceSnapshot: newProduct.defaultSalePrice,
              branchId: concreteBranchId,
              stockStatus: 'AVAILABLE',
              sourceType: 'OPENING_STOCK',
              sourceReference: ref,
              notes: baseNotes,
            },
            input.actorName
          );

          const mov = stockMovementMockService.postMovement({
            productId: newProduct.id,
            deviceId: registered.id,
            branchId: concreteBranchId,
            movementType: 'OPENING_STOCK_IN',
            quantity: 1,
            unitCostSnapshot: devRow.unitCost,
            salePriceSnapshot: newProduct.defaultSalePrice,
            sourceType: 'OPENING_STOCK',
            sourceReference: ref,
            reasonCode: 'OPENING_STOCK',
            notes: `Opening Device IMEI: ${registered.imei1}. ${baseNotes}`,
            userId: input.actorUserId || input.actorName,
          });
          inventoryDeviceMockService.attachStockInMovement(registered.id, mov.id);
          movements.push(mov);
          totalCostValue += devRow.unitCost;
        }
      } else {
        const mov = stockMovementMockService.postMovement({
          productId: newProduct.id,
          branchId: concreteBranchId,
          movementType: 'OPENING_STOCK_IN',
          quantity: openingQty,
          unitCostSnapshot: effectiveUnitCost,
          salePriceSnapshot: newProduct.defaultSalePrice,
          sourceType: 'OPENING_STOCK',
          sourceReference: ref,
          reasonCode: 'OPENING_STOCK',
          notes: baseNotes,
          userId: input.actorUserId || input.actorName,
        });
        movements.push(mov);
        totalCostValue = openingQty * effectiveUnitCost;
      }
    }

    return {
      product: newProduct,
      openingStockPosted: openingQty > 0,
      branchId: concreteBranchId,
      quantityAdded: openingQty,
      devicesAdded: isSerialized ? normalizedDevices.length : 0,
      totalOpeningCostValue: Math.round(totalCostValue * 100) / 100,
      movements,
    };
  }
}

export const inventoryOnboardingService = new InventoryOnboardingService();
