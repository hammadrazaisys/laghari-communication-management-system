/**
 * Bulk Inventory Product + Opening Stock CSV / Excel (.xlsx) Import Service
 * Laghari Communication Management System
 *
 * - Supports UTF-8 CSV and Excel (.xlsx) workbooks via SheetJS (`xlsx`)
 * - Strict branch discipline: applies to ONE concrete active branch (`ALL` rejected for import posting)
 * - Supports non-serialized FIFO opening stock AND serialized per-device rows sharing one canonical SKU
 * - Deterministic Preview -> Error / Warning / Valid inspection -> All-Valid Atomic Commit
 * - Zero financial account or supplier payable side effects for Opening Stock
 */

import * as XLSX from 'xlsx';
import { Product, ProductType, StockMovement } from '../../types/inventory';
import { UserRole } from '../../types/auth';
import { productMockService } from './productMockService';
import { productCategoryMockService } from './productCategoryMockService';
import { brandMockService } from './brandMockService';
import { unitMockService } from './unitMockService';
import { inventoryDeviceMockService } from './inventoryDeviceMockService';
import { stockMovementMockService } from './stockMovementMockService';
import { branchMockService } from '../branch/branchMockService';
import { validateOpeningStockBranchAccess } from './inventoryOnboardingService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const BULK_IMPORT_HISTORY_KEY = 'lc_store_import_history';

export const BULK_IMPORT_TEMPLATE_COLUMNS = [
  'Product Type',
  'Product Name',
  'Category',
  'Brand',
  'Model / Spec',
  'Unit',
  'SKU',
  'Barcode',
  'Opening Quantity',
  'Opening Unit Cost',
  'Default Selling Price',
  'Reorder Level',
  'IMEI 1',
  'IMEI 2',
  'Serial Number',
  'Notes',
] as const;

export interface BulkImportValidationIssue {
  rowNumber: number;
  field: string;
  value: string;
  reason: string;
  severity: 'ERROR' | 'WARNING';
}

export interface NormalizedBulkRow {
  rowNumber: number;
  productType: ProductType;
  name: string;
  categoryId: string;
  categoryName: string;
  brandId: string;
  brandName: string;
  model?: string;
  unitId: string;
  sku: string;
  barcode?: string;
  openingQuantity: number;
  openingUnitCost: number;
  defaultSalePrice: number;
  reorderLevel: number;
  imeiTracking: boolean;
  imei1?: string;
  imei2?: string;
  serialNumber?: string;
  notes?: string;
  matchesExistingProductId?: string;
  status: 'VALID' | 'WARNING' | 'ERROR';
  issues: BulkImportValidationIssue[];
}

export interface BulkImportPreviewResult {
  fileName: string;
  branchId: string;
  branchName: string;
  totalRows: number;
  validCount: number;
  warningCount: number;
  errorCount: number;
  rows: NormalizedBulkRow[];
  errors: BulkImportValidationIssue[];
  warnings: BulkImportValidationIssue[];
  estimatedNewProducts: number;
  estimatedReusedProducts: number;
  estimatedOpeningUnits: number;
  estimatedSerializedDevices: number;
  estimatedTotalCostValue: number;
}

export interface BulkImportHistoryRecord {
  id: string;
  importRef: string;
  fileName: string;
  branchId: string;
  branchName: string;
  rowsCount: number;
  productsCreated: number;
  productsReused: number;
  openingUnitsAdded: number;
  serializedDevicesAdded: number;
  totalOpeningCostValue: number;
  importedBy: string;
  timestamp: string;
  status: 'COMPLETED';
}

export interface BulkImportCommitResult {
  importRecord: BulkImportHistoryRecord;
  createdProducts: Product[];
  movements: StockMovement[];
}

function normalizeHeaderKey(key: string): string {
  return (key || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function normalizeProductType(raw: string): ProductType | null {
  const clean = (raw || '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
  if (clean === 'ACCESSORY' || clean === 'ACCESSORIES') return 'ACCESSORY';
  if (clean === 'NEW_PHONE' || clean === 'NEWPHONE') return 'NEW_PHONE';
  if (clean === 'USED_PHONE' || clean === 'USEDPHONE') return 'USED_PHONE';
  if (clean === 'OTHER' || clean === 'OTHER_ITEM' || clean === 'OTHERITEM') return 'OTHER';
  return null;
}

function parseOptionalNumber(raw: unknown): number | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const cleaned = s.replace(/,/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

class InventoryBulkImportService {
  private history: BulkImportHistoryRecord[] = loadPersistedData<BulkImportHistoryRecord[]>(
    BULK_IMPORT_HISTORY_KEY,
    []
  );
  private listeners: (() => void)[] = [];

  _hydrateForTests(seedHistory: BulkImportHistoryRecord[] = []): void {
    this.history = seedHistory.map((h) => ({ ...h }));
    this.listeners.forEach((l) => l());
  }

  subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    savePersistedData(BULK_IMPORT_HISTORY_KEY, this.history);
    this.listeners.forEach((l) => l());
  }

  getImportHistory(branchId: string | 'ALL' = 'ALL'): BulkImportHistoryRecord[] {
    const list =
      !branchId || branchId === 'ALL'
        ? this.history
        : this.history.filter((h) => h.branchId === branchId);
    return [...list].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }

  private getSampleTemplateRows(): Array<Record<string, string | number>> {
    return [
      {
        'Product Type': 'Accessory',
        'Product Name': 'Anker 20W PD USB-C Charger',
        Category: 'Chargers',
        Brand: 'Samsung',
        'Model / Spec': '20W Type-C',
        Unit: 'Piece',
        SKU: 'IMP-ACC-001',
        Barcode: '',
        'Opening Quantity': 25,
        'Opening Unit Cost': 1100,
        'Default Selling Price': 1750,
        'Reorder Level': 5,
        'IMEI 1': '',
        'IMEI 2': '',
        'Serial Number': '',
        Notes: 'Bulk opening cable stock',
      },
      {
        'Product Type': 'New Phone',
        'Product Name': 'Infinix Hot 50 Pro',
        Category: 'Mobile Phones',
        Brand: 'Infinix',
        'Model / Spec': '256GB / 8GB',
        Unit: 'Piece',
        SKU: 'IMP-PHN-001',
        Barcode: '',
        'Opening Quantity': 1,
        'Opening Unit Cost': 39000,
        'Default Selling Price': 44500,
        'Reorder Level': 2,
        'IMEI 1': '357901234560001',
        'IMEI 2': '357901234560002',
        'Serial Number': 'INF-HOT50-001',
        Notes: 'First serialized device',
      },
      {
        'Product Type': 'New Phone',
        'Product Name': 'Infinix Hot 50 Pro',
        Category: 'Mobile Phones',
        Brand: 'Infinix',
        'Model / Spec': '256GB / 8GB',
        Unit: 'Piece',
        SKU: 'IMP-PHN-001',
        Barcode: '',
        'Opening Quantity': 1,
        'Opening Unit Cost': 39000,
        'Default Selling Price': 44500,
        'Reorder Level': 2,
        'IMEI 1': '357901234560003',
        'IMEI 2': '357901234560004',
        'Serial Number': 'INF-HOT50-002',
        Notes: 'Second device sharing canonical SKU',
      },
    ];
  }

  buildTemplateCsv(): string {
    const ws = XLSX.utils.json_to_sheet(this.getSampleTemplateRows(), {
      header: [...BULK_IMPORT_TEMPLATE_COLUMNS],
    });
    return '\uFEFF' + XLSX.utils.sheet_to_csv(ws);
  }

  buildTemplateWorkbookBuffer(): Uint8Array {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(this.getSampleTemplateRows(), {
      header: [...BULK_IMPORT_TEMPLATE_COLUMNS],
    });
    XLSX.utils.book_append_sheet(wb, ws, 'Inventory Import');
    const arr = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    return new Uint8Array(arr);
  }

  /**
   * Parses UTF-8 CSV or binary XLSX ArrayBuffer/Uint8Array into normalized + validated preview rows.
   */
  parseAndValidate(params: {
    data: string | ArrayBuffer | Uint8Array;
    fileName: string;
    branchId: string | 'ALL';
    actorRole: UserRole;
    actorAssignedBranchId?: string | null;
  }): BulkImportPreviewResult {
    const concreteBranchId = validateOpeningStockBranchAccess({
      branchId: params.branchId,
      actorRole: params.actorRole,
      actorAssignedBranchId: params.actorAssignedBranchId,
    });

    const branchName =
      branchMockService.getBranchById(concreteBranchId)?.name || concreteBranchId;

    let workbook: XLSX.WorkBook;
    if (typeof params.data === 'string') {
      const cleanCsv = params.data.replace(/^\uFEFF/, '');
      workbook = XLSX.read(cleanCsv, { type: 'string', raw: false });
    } else {
      const bytes =
        params.data instanceof Uint8Array ? params.data : new Uint8Array(params.data);
      workbook = XLSX.read(bytes, { type: 'array', raw: false });
    }

    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      throw new Error('Uploaded workbook has no sheets.');
    }

    const sheet = workbook.Sheets[firstSheetName];
    const rawObjects = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: '',
      raw: false,
    });

    if (rawObjects.length === 0) {
      throw new Error('No data rows found in the uploaded file.');
    }

    const categories = productCategoryMockService.getCategories(true);
    const brands = brandMockService.getBrands(true);
    const units = unitMockService.getUnits(true);
    const defaultUnit = units[0];

    const seenBarcodes = new Map<string, { sku: string; rowNumber: number }>();
    const seenImeis = new Map<string, number>();
    const seenSerials = new Map<string, number>();
    const seenSkusInFile = new Map<
      string,
      {
        rowNumber: number;
        productType: ProductType;
        name: string;
        imeiTracking: boolean;
      }
    >();

    const normalizedRows: NormalizedBulkRow[] = [];
    const allErrors: BulkImportValidationIssue[] = [];
    const allWarnings: BulkImportValidationIssue[] = [];

    const newSkuSet = new Set<string>();
    const reusedSkuSet = new Set<string>();
    let estimatedOpeningUnits = 0;
    let estimatedSerializedDevices = 0;
    let estimatedTotalCostValue = 0;

    rawObjects.forEach((rawObj, index) => {
      const rowNumber = index + 2; // Header = Row 1
      const map: Record<string, string> = {};
      for (const [k, v] of Object.entries(rawObj)) {
        map[normalizeHeaderKey(k)] = String(v ?? '').trim();
      }

      const rawType = map['producttype'] || map['type'] || '';
      const rawName = map['productname'] || map['name'] || '';
      const rawCategory = map['category'] || '';
      const rawBrand = map['brand'] || '';
      const rawModel = map['modelspec'] || map['model'] || '';
      const rawUnit = map['unit'] || '';
      const rawSku = (map['sku'] || '').toUpperCase();
      const rawBarcode = map['barcode'] || '';
      const rawQty = map['openingquantity'] || map['quantity'] || map['qty'] || '';
      const rawCost = map['openingunitcost'] || map['unitcost'] || map['cost'] || '';
      const rawSale =
        map['defaultsellingprice'] || map['sellingprice'] || map['saleprice'] || map['price'] || '';
      const rawReorder = map['reorderlevel'] || map['reorder'] || '';
      const rawImei1 = map['imei1'] || map['imei'] || '';
      const rawImei2 = map['imei2'] || '';
      const rawSerial = map['serialnumber'] || map['serial'] || '';
      const rawNotes = map['notes'] || '';

      const issues: BulkImportValidationIssue[] = [];
      const addErr = (field: string, value: string, reason: string) => {
        const issue: BulkImportValidationIssue = {
          rowNumber,
          field,
          value,
          reason,
          severity: 'ERROR',
        };
        issues.push(issue);
        allErrors.push(issue);
      };
      const addWarn = (field: string, value: string, reason: string) => {
        const issue: BulkImportValidationIssue = {
          rowNumber,
          field,
          value,
          reason,
          severity: 'WARNING',
        };
        issues.push(issue);
        allWarnings.push(issue);
      };

      const productType = normalizeProductType(rawType);
      if (!productType) {
        addErr('Product Type', rawType, 'Invalid Product Type. Use Accessory, New Phone, Used Phone, or Other Item.');
      }

      if (!rawName) {
        addErr('Product Name', rawName, 'Product Name is required.');
      }

      const matchedCat = categories.find(
        (c) =>
          c.id.toLowerCase() === rawCategory.toLowerCase() ||
          c.name.toLowerCase() === rawCategory.toLowerCase()
      );
      if (!rawCategory || !matchedCat) {
        addErr('Category', rawCategory, `Category "${rawCategory || '(empty)'}" is not recognized.`);
      }

      const matchedBrand = brands.find(
        (b) =>
          b.id.toLowerCase() === rawBrand.toLowerCase() ||
          b.name.toLowerCase() === rawBrand.toLowerCase()
      );
      const isBrandRequired = productType === 'NEW_PHONE' || productType === 'USED_PHONE';
      if (rawBrand && !matchedBrand) {
        addErr('Brand', rawBrand, `Brand "${rawBrand}" is not recognized.`);
      } else if (!rawBrand && isBrandRequired) {
        addErr('Brand', rawBrand, 'Brand is required for Phone products.');
      } else if (!rawBrand && defaultUnit) {
        addWarn('Brand', '', 'Brand empty — assigned fallback "Generic / Other".');
      }

      const resolvedBrand =
        matchedBrand ||
        brands.find((b) => b.name.toLowerCase().includes('other') || b.name.toLowerCase().includes('generic')) ||
        brands[0];

      const matchedUnit = rawUnit
        ? units.find(
            (u) =>
              u.id.toLowerCase() === rawUnit.toLowerCase() ||
              u.name.toLowerCase() === rawUnit.toLowerCase() ||
              u.shortName.toLowerCase() === rawUnit.toLowerCase()
          )
        : defaultUnit;
      if (rawUnit && !matchedUnit) {
        addErr('Unit', rawUnit, `Unit "${rawUnit}" is not recognized.`);
      }

      if (!rawSku) {
        addErr('SKU', rawSku, 'SKU is required.');
      }

      const parsedQty = parseOptionalNumber(rawQty);
      const qty = parsedQty === null ? 0 : parsedQty;
      if (Number.isNaN(qty) || qty < 0 || !Number.isInteger(qty)) {
        addErr('Opening Quantity', rawQty, 'Opening Quantity must be a whole number >= 0.');
      }

      const parsedCost = parseOptionalNumber(rawCost);
      const cost = parsedCost === null ? 0 : parsedCost;
      if (Number.isNaN(cost) || cost < 0) {
        addErr('Opening Unit Cost', rawCost, 'Opening Unit Cost cannot be negative or invalid.');
      }

      const parsedSale = parseOptionalNumber(rawSale);
      if (parsedSale === null || Number.isNaN(parsedSale) || parsedSale <= 0) {
        addErr('Default Selling Price', rawSale, 'Default Selling Price must be greater than 0.');
      }
      const salePrice = parsedSale && !Number.isNaN(parsedSale) ? parsedSale : 0;

      const parsedReorder = parseOptionalNumber(rawReorder);
      const reorderLevel = parsedReorder === null ? 5 : parsedReorder;
      if (Number.isNaN(reorderLevel) || reorderLevel < 0 || !Number.isInteger(reorderLevel)) {
        addErr('Reorder Level', rawReorder, 'Reorder Level must be a whole number >= 0.');
      }

      const isSerialized = productType === 'NEW_PHONE' || productType === 'USED_PHONE';
      const existingBySku = rawSku ? productMockService.getProductBySku(rawSku) : undefined;

      if (existingBySku && productType) {
        if (existingBySku.imeiTracking !== isSerialized) {
          addErr(
            'SKU',
            rawSku,
            `SKU "${rawSku}" already exists with incompatible tracking mode (${existingBySku.productType}).`
          );
        } else {
          reusedSkuSet.add(rawSku);
          addWarn(
            'SKU',
            rawSku,
            `Matches existing product "${existingBySku.name}" (${existingBySku.sku}); opening stock will use this Product.`
          );
        }
      } else if (rawSku) {
        const prevSku = seenSkusInFile.get(rawSku);
        if (prevSku) {
          if (!isSerialized) {
            addErr(
              'SKU',
              rawSku,
              `Duplicate non-serialized SKU "${rawSku}" already defined at Row ${prevSku.rowNumber}. Combine into one row or use unique SKUs.`
            );
          } else {
            if (prevSku.productType !== productType || prevSku.name.toLowerCase() !== rawName.toLowerCase()) {
              addErr(
                'SKU',
                rawSku,
                `Serialized rows sharing SKU "${rawSku}" must match Product Type and Product Name from Row ${prevSku.rowNumber}.`
              );
            }
          }
        } else if (productType) {
          seenSkusInFile.set(rawSku, {
            rowNumber,
            productType,
            name: rawName,
            imeiTracking: isSerialized,
          });
          newSkuSet.add(rawSku);
        }
      }

      // Barcode conflict validation
      if (rawBarcode) {
        const barcodeOwner = productMockService.getProductByBarcode(rawBarcode);
        if (barcodeOwner && (!existingBySku || barcodeOwner.id !== existingBySku.id)) {
          addErr(
            'Barcode',
            rawBarcode,
            `Duplicate barcode already exists on "${barcodeOwner.name}" (${barcodeOwner.sku}).`
          );
        }
        const seenB = seenBarcodes.get(rawBarcode.toLowerCase());
        if (seenB && seenB.sku !== rawSku) {
          addErr(
            'Barcode',
            rawBarcode,
            `Barcode "${rawBarcode}" duplicates Row ${seenB.rowNumber} (SKU ${seenB.sku}).`
          );
        } else {
          seenBarcodes.set(rawBarcode.toLowerCase(), { sku: rawSku, rowNumber });
        }
      } else {
        addWarn('Barcode', '', 'No barcode supplied — unique barcode will be auto-generated.');
      }

      // Serialized per-device validation
      if (isSerialized && qty > 0) {
        if (qty !== 1) {
          addErr(
            'Opening Quantity',
            rawQty,
            'Serialized phone rows require Opening Quantity = 1 per row (repeat SKU for each device).'
          );
        }
        if (!rawImei1 || rawImei1.length < 8) {
          addErr('IMEI 1', rawImei1, 'Valid IMEI 1 (minimum 8 digits/chars) is required for serialized phone rows.');
        } else {
          if (inventoryDeviceMockService.isImeiRegistered(rawImei1)) {
            addErr('IMEI 1', rawImei1, `IMEI "${rawImei1}" is already registered in inventory.`);
          } else if (seenImeis.has(rawImei1)) {
            addErr('IMEI 1', rawImei1, `Duplicate IMEI 1 already appears at Row ${seenImeis.get(rawImei1)}.`);
          } else {
            seenImeis.set(rawImei1, rowNumber);
          }
        }

        if (rawImei2) {
          if (rawImei2 === rawImei1) {
            addErr('IMEI 2', rawImei2, 'IMEI 2 cannot match IMEI 1.');
          } else if (inventoryDeviceMockService.isImeiRegistered(rawImei2)) {
            addErr('IMEI 2', rawImei2, `IMEI 2 "${rawImei2}" is already registered in inventory.`);
          } else if (seenImeis.has(rawImei2)) {
            addErr('IMEI 2', rawImei2, `Duplicate IMEI 2 already appears at Row ${seenImeis.get(rawImei2)}.`);
          } else {
            seenImeis.set(rawImei2, rowNumber);
          }
        }

        if (rawSerial) {
          const lowSer = rawSerial.toLowerCase();
          if (inventoryDeviceMockService.isSerialRegistered(rawSerial)) {
            addErr('Serial Number', rawSerial, `Serial "${rawSerial}" is already registered in inventory.`);
          } else if (seenSerials.has(lowSer)) {
            addErr('Serial Number', rawSerial, `Duplicate Serial Number already appears at Row ${seenSerials.get(lowSer)}.`);
          } else {
            seenSerials.set(lowSer, rowNumber);
          }
        }
      } else if (!isSerialized && rawImei1) {
        addWarn('IMEI 1', rawImei1, 'IMEI ignored for non-serialized Accessory/Other item.');
      }

      const rowErrors = issues.some((i) => i.severity === 'ERROR');
      const rowWarnings = issues.some((i) => i.severity === 'WARNING');

      if (!rowErrors && qty > 0) {
        estimatedOpeningUnits += qty;
        estimatedTotalCostValue += qty * cost;
        if (isSerialized) estimatedSerializedDevices += 1;
      }

      normalizedRows.push({
        rowNumber,
        productType: productType || 'ACCESSORY',
        name: rawName,
        categoryId: matchedCat?.id || '',
        categoryName: matchedCat?.name || rawCategory,
        brandId: resolvedBrand?.id || '',
        brandName: resolvedBrand?.name || rawBrand,
        model: rawModel || undefined,
        unitId: matchedUnit?.id || defaultUnit?.id || '',
        sku: rawSku,
        barcode: rawBarcode || undefined,
        openingQuantity: Number.isNaN(qty) ? 0 : qty,
        openingUnitCost: Number.isNaN(cost) ? 0 : cost,
        defaultSalePrice: salePrice,
        reorderLevel: Number.isNaN(reorderLevel) ? 5 : reorderLevel,
        imeiTracking: isSerialized,
        imei1: rawImei1 || undefined,
        imei2: rawImei2 || undefined,
        serialNumber: rawSerial || undefined,
        notes: rawNotes || undefined,
        matchesExistingProductId: existingBySku?.id,
        status: rowErrors ? 'ERROR' : rowWarnings ? 'WARNING' : 'VALID',
        issues,
      });
    });

    const validCount = normalizedRows.filter((r) => r.status !== 'ERROR').length;
    const warningCount = normalizedRows.filter((r) => r.status === 'WARNING').length;
    const errorCount = normalizedRows.filter((r) => r.status === 'ERROR').length;

    return {
      fileName: params.fileName,
      branchId: concreteBranchId,
      branchName,
      totalRows: normalizedRows.length,
      validCount,
      warningCount,
      errorCount,
      rows: normalizedRows,
      errors: allErrors,
      warnings: allWarnings,
      estimatedNewProducts: newSkuSet.size,
      estimatedReusedProducts: reusedSkuSet.size,
      estimatedOpeningUnits,
      estimatedSerializedDevices,
      estimatedTotalCostValue: Math.round(estimatedTotalCostValue * 100) / 100,
    };
  }

  /**
   * Commits an all-valid Bulk Import preview atomically to Product Master + Opening Stock/FIFO/Devices.
   * Zero financial account / Purchase / Supplier payable records are touched.
   */
  confirmImport(
    preview: BulkImportPreviewResult,
    actor: {
      userId: string;
      fullName: string;
      role: UserRole;
      assignedBranchId?: string | null;
    }
  ): BulkImportCommitResult {
    validateOpeningStockBranchAccess({
      branchId: preview.branchId,
      actorRole: actor.role,
      actorAssignedBranchId: actor.assignedBranchId,
    });

    if (preview.errorCount > 0 || preview.errors.length > 0) {
      throw new Error(
        `Import blocked: ${preview.errorCount} error row(s) must be resolved before importing.`
      );
    }

    const importRef = `IMP-${new Date().getFullYear()}-${String(this.history.length + 1).padStart(4, '0')}`;
    const createdProducts: Product[] = [];
    const reusedProductIds = new Set<string>();
    const skuToProductMap = new Map<string, Product>();
    const movements: StockMovement[] = [];

    let openingUnitsAdded = 0;
    let serializedDevicesAdded = 0;
    let totalCostValue = 0;

    for (const row of preview.rows) {
      let product =
        skuToProductMap.get(row.sku) ||
        productMockService.getProductBySku(row.sku);

      if (!product) {
        product = productMockService.addProduct({
          sku: row.sku,
          barcode: row.barcode,
          name: row.name,
          categoryId: row.categoryId,
          brandId: row.brandId,
          model: row.model,
          unitId: row.unitId,
          productType: row.productType,
          defaultPurchaseCost: row.openingUnitCost,
          defaultSalePrice: row.defaultSalePrice,
          reorderLevel: row.reorderLevel,
          imeiTracking: row.imeiTracking,
          serialTracking: Boolean(row.serialNumber),
          status: 'ACTIVE',
          createdBy: actor.fullName,
          updatedBy: actor.fullName,
        });
        createdProducts.push(product);
      } else {
        if (row.matchesExistingProductId) {
          reusedProductIds.add(product.id);
        }
      }
      skuToProductMap.set(row.sku, product);

      if (row.openingQuantity > 0) {
        if (row.imeiTracking && row.imei1) {
          const registered = inventoryDeviceMockService.registerDevice(
            {
              productId: product.id,
              imei1: row.imei1,
              imei2: row.imei2,
              serialNumber: row.serialNumber,
              condition: row.productType === 'USED_PHONE' ? 'USED' : 'NEW',
              grade: row.productType === 'USED_PHONE' ? 'Grade A' : undefined,
              purchaseCostSnapshot: row.openingUnitCost,
              salePriceSnapshot: row.defaultSalePrice || product.defaultSalePrice,
              branchId: preview.branchId,
              stockStatus: 'AVAILABLE',
              sourceType: 'OPENING_STOCK',
              sourceReference: importRef,
              notes: row.notes || `Bulk import ${importRef}`,
            },
            actor.fullName
          );

          const mov = stockMovementMockService.postMovement({
            productId: product.id,
            deviceId: registered.id,
            branchId: preview.branchId,
            movementType: 'OPENING_STOCK_IN',
            quantity: 1,
            unitCostSnapshot: row.openingUnitCost,
            salePriceSnapshot: row.defaultSalePrice || product.defaultSalePrice,
            sourceType: 'OPENING_STOCK',
            sourceReference: importRef,
            reasonCode: 'BULK_OPENING_IMPORT',
            notes: `Bulk Import ${importRef} IMEI: ${registered.imei1}`,
            userId: actor.userId || actor.fullName,
          });
          inventoryDeviceMockService.attachStockInMovement(registered.id, mov.id);
          movements.push(mov);
          openingUnitsAdded += 1;
          serializedDevicesAdded += 1;
          totalCostValue += row.openingUnitCost;
        } else {
          const mov = stockMovementMockService.postMovement({
            productId: product.id,
            branchId: preview.branchId,
            movementType: 'OPENING_STOCK_IN',
            quantity: row.openingQuantity,
            unitCostSnapshot: row.openingUnitCost,
            salePriceSnapshot: row.defaultSalePrice || product.defaultSalePrice,
            sourceType: 'OPENING_STOCK',
            sourceReference: importRef,
            reasonCode: 'BULK_OPENING_IMPORT',
            notes: row.notes || `Bulk Opening Stock Import (${importRef})`,
            userId: actor.userId || actor.fullName,
          });
          movements.push(mov);
          openingUnitsAdded += row.openingQuantity;
          totalCostValue += row.openingQuantity * row.openingUnitCost;
        }
      }
    }

    const importRecord: BulkImportHistoryRecord = {
      id: `bimp-${Date.now().toString(36)}`,
      importRef,
      fileName: preview.fileName,
      branchId: preview.branchId,
      branchName: preview.branchName,
      rowsCount: preview.totalRows,
      productsCreated: createdProducts.length,
      productsReused: reusedProductIds.size,
      openingUnitsAdded,
      serializedDevicesAdded,
      totalOpeningCostValue: Math.round(totalCostValue * 100) / 100,
      importedBy: actor.fullName,
      timestamp: new Date().toISOString(),
      status: 'COMPLETED',
    };

    this.history.unshift(importRecord);
    this.notify();

    return {
      importRecord,
      createdProducts,
      movements,
    };
  }
}

export const inventoryBulkImportService = new InventoryBulkImportService();
