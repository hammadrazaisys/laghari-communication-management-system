/**
 * FINAL INVENTORY UX / OPENING STOCK / BULK IMPORT VERIFICATION SUITE
 * Tests A through AB (28 deterministic checks matching Section 41)
 */

import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as XLSX from 'xlsx';
import { AuthProvider } from '../store/authContext';
import { BranchProvider } from '../store/branchContext';
import { InventoryScreen } from '../app/management/inventory-screen';
import { InventoryAddProductPage } from '../app/management/inventory-add-product-page';
import { InventoryBulkImportPage } from '../app/management/inventory-bulk-import-page';
import { userMockService } from '../services/user/userMockService';
import { productMockService } from '../services/inventory/productMockService';
import { productCategoryMockService } from '../services/inventory/productCategoryMockService';
import { brandMockService } from '../services/inventory/brandMockService';
import { unitMockService } from '../services/inventory/unitMockService';
import { inventoryStockService } from '../services/inventory/inventoryStockService';
import { stockMovementMockService } from '../services/inventory/stockMovementMockService';
import { inventoryDeviceMockService } from '../services/inventory/inventoryDeviceMockService';
import { fifoLayerService } from '../services/inventory/fifoLayerService';
import { inventoryOnboardingService } from '../services/inventory/inventoryOnboardingService';
import { inventoryBulkImportService } from '../services/inventory/inventoryBulkImportService';
import { branchStockTransferMockService } from '../services/inventory/branchStockTransferMockService';
import { purchaseMockService } from '../services/purchases/purchaseMockService';
import { purchaseReturnMockService } from '../services/purchases/purchaseReturnMockService';
import { supplierLedgerMockService } from '../services/purchases/supplierLedgerMockService';
import { accountLedgerMockService } from '../services/account/accountLedgerMockService';
import { inventoryReportService } from '../services/reports/inventoryReportService';
import { supplierReportService } from '../services/reports/supplierReportService';
import { resolveRouteAccess } from '../constants/routes';
import {
  SUPER_ADMIN_PERMISSIONS,
  ADMIN_PERMISSIONS,
  SALES_PERMISSIONS,
} from '../constants/permissions';
import { seedLegacyTestData } from './fixtures/seedLegacyTestData';

let passed = 0;
let failed = 0;

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function runCase(id: string, name: string, fn: () => string): void {
  try {
    const note = fn();
    passed += 1;
    console.log(`[PASS] ${id}: ${name} -> ${note}`);
  } catch (err) {
    failed += 1;
    console.error(`[FAIL] ${id}: ${name} -> ${err instanceof Error ? err.message : String(err)}`);
  }
}

const memStore: Record<string, string> = {};
const memSess: Record<string, string> = {};
(globalThis as unknown as { localStorage: Storage; sessionStorage: Storage }).localStorage = {
  getItem: (k: string) => (k in memStore ? memStore[k] : null),
  setItem: (k: string, v: string) => {
    memStore[k] = String(v);
  },
  removeItem: (k: string) => {
    delete memStore[k];
  },
  clear: () => {
    for (const k of Object.keys(memStore)) delete memStore[k];
  },
  key: (i: number) => Object.keys(memStore)[i] ?? null,
  get length() {
    return Object.keys(memStore).length;
  },
};

seedLegacyTestData();
(globalThis as unknown as { sessionStorage: Storage }).sessionStorage = {
  getItem: (k: string) => (k in memSess ? memSess[k] : null),
  setItem: (k: string, v: string) => {
    memSess[k] = String(v);
  },
  removeItem: (k: string) => {
    delete memSess[k];
  },
  clear: () => {
    for (const k of Object.keys(memSess)) delete memSess[k];
  },
  key: (i: number) => Object.keys(memSess)[i] ?? null,
  get length() {
    return Object.keys(memSess).length;
  },
};

type ManagedUser = ReturnType<typeof userMockService.getUsers>[number];

const users = userMockService.getUsers('SUPER_ADMIN');
const superAdmin = users.find((u) => u.role === 'SUPER_ADMIN')!;
const adminBr1 = users.find((u) => u.role === 'ADMIN' && u.assignedBranchId === 'BR-001')!;
const adminBr2 = users.find((u) => u.role === 'ADMIN' && u.assignedBranchId === 'BR-002')!;
const salesBr1 = users.find((u) => u.role === 'SALES' && u.assignedBranchId === 'BR-001')!;

const SA_PERMS = [...SUPER_ADMIN_PERMISSIONS];
const ADMIN_PERMS = [...ADMIN_PERMISSIONS];
const SALES_PERMS = [...SALES_PERMISSIONS];

function renderWithAuth(
  user: ManagedUser,
  assignedBranch: string | null,
  selectedBranch: string | 'ALL',
  node: React.ReactElement
): string {
  const perms =
    user.role === 'SUPER_ADMIN'
      ? SA_PERMS
      : user.role === 'ADMIN'
      ? ADMIN_PERMS
      : SALES_PERMS;
  memStore['lc_remember_me'] = 'true';
  memStore['lc_auth_session'] = JSON.stringify({
    user: {
      id: user.id,
      fullName: user.fullName,
      username: user.username,
      role: user.role,
      status: user.status,
    },
    token: `tok-${user.id}`,
    portal: user.role === 'SALES' ? 'SALES' : 'MANAGEMENT',
    assignedBranch,
    allowedBranches: user.role === 'SUPER_ADMIN' ? 'all' : assignedBranch ? [assignedBranch] : [],
    permissions: perms,
    expiresAt: Date.now() + 3600_000,
  });
  memStore['lc_active_branch_id'] = selectedBranch;

  return renderToStaticMarkup(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(BranchProvider, null, node)
    )
  );
}

const invScreenSrc = fs.readFileSync(
  path.join(process.cwd(), 'src/app/management/inventory-screen.tsx'),
  'utf-8'
);
const productDetailSrc = fs.readFileSync(
  path.join(process.cwd(), 'src/components/inventory/product-detail-modal.tsx'),
  'utf-8'
);

const defaultCat = productCategoryMockService.getCategories(true)[0];
const phoneCat =
  productCategoryMockService.getCategories(true).find((c) => c.name.toLowerCase().includes('phone')) ||
  defaultCat;
const samsungBrand =
  brandMockService.getBrands(true).find((b) => b.name.toLowerCase().includes('samsung')) ||
  brandMockService.getBrands(true)[0];
const pieceUnit = unitMockService.getUnits(true)[0];

runCase('A', 'Inventory header actions are compact (40x40 icon Actions + compact + Add)', () => {
  const html = renderWithAuth(superAdmin, null, 'ALL', React.createElement(InventoryScreen, {}));
  assert(
    html.includes('data-testid="inventory-actions-button"') &&
      html.includes('aria-label="Inventory Actions"') &&
      html.includes('h-10 w-10') &&
      html.includes('data-testid="inventory-add-button"') &&
      html.includes('aria-label="Add Product"') &&
      html.includes('<span>Add</span>') &&
      !invScreenSrc.includes('AddProductModal'),
    'Inventory compact header actions mismatch'
  );
  return 'Compact 40x40 Actions icon button + compact Add primary button verified cleanly.';
});

runCase('B', 'Add Product opens dedicated routed workflow page (#/management/inventory/add-product)', () => {
  const routeDecision = resolveRouteAccess(
    { role: superAdmin.role, permissions: SA_PERMS, assignedBranch: null },
    '#/management/inventory/add-product'
  );
  const pageHtml = renderWithAuth(
    superAdmin,
    null,
    'BR-001',
    React.createElement(InventoryAddProductPage, { onBack: () => {} })
  );
  assert(
    routeDecision.allowed &&
      routeDecision.resolvedModule === 'inventory' &&
      routeDecision.initialSubTab === 'add-product' &&
      pageHtml.includes('data-testid="add-product-page"') &&
      pageHtml.includes('workflow-back-button') &&
      pageHtml.includes('workflow-sticky-footer') &&
      pageHtml.includes('Save Product'),
    'Add Product routed page or sticky header/footer layout missing'
  );
  return 'Routed full-screen InventoryAddProductPage rendered cleanly with Back & sticky Save CTA.';
});

runCase('C', 'Add Product no longer requires separate Opening Stock modal or repeated Opening button', () => {
  assert(
    !invScreenSrc.includes('OpeningStockModal') &&
      !invScreenSrc.includes('AddProductModal') &&
      !productDetailSrc.includes("onActionClick('OPENING'"),
    'Legacy OpeningStockModal / AddProductModal or repeated Opening button still wired'
  );
  return 'Retired OpeningStockModal & AddProductModal from InventoryScreen and removed duplicate Opening button.';
});

runCase('D', 'Opening Stock section lives directly inside Add Product page', () => {
  const pageHtml = renderWithAuth(
    superAdmin,
    null,
    'BR-001',
    React.createElement(InventoryAddProductPage, { onBack: () => {} })
  );
  assert(
    pageHtml.includes('data-testid="opening-stock-section"') &&
      pageHtml.includes('Opening Stock') &&
      pageHtml.includes('Opening Quantity') &&
      pageHtml.includes('Opening / Purchase Unit Cost (Rs)') &&
      pageHtml.includes('Default Selling Price (Rs)'),
    'Merged Opening Stock / Cost vs Selling Price section missing from Add Product page'
  );
  return 'Merged Opening Stock, Cost vs Selling Price, and Branch fields verified inside Add Product page.';
});

runCase('E', 'Opening Quantity 0 creates Product Master without posting any Stock Movement or FIFO layer', () => {
  const sku = `UX-ZERO-${Date.now().toString().slice(-4)}`;
  const layersBefore = fifoLayerService.getLayers().length;
  const res = inventoryOnboardingService.createProductWithOpeningStock({
    productType: 'ACCESSORY',
    name: 'Zero Stock Silicone Case',
    categoryId: defaultCat.id,
    brandId: samsungBrand.id,
    unitId: pieceUnit.id,
    sku,
    reorderLevel: 4,
    defaultPurchaseCost: 150,
    defaultSalePrice: 350,
    imeiTracking: false,
    serialTracking: false,
    branchId: 'ALL', // Qty 0 allowed even when ALL!
    openingQuantity: 0,
    actorUserId: superAdmin.id,
    actorName: superAdmin.fullName,
    actorRole: superAdmin.role,
  });
  const layersAfter = fifoLayerService.getLayers().length;
  assert(
    res.product.sku === sku &&
      !res.openingStockPosted &&
      res.movements.length === 0 &&
      layersAfter === layersBefore &&
      stockMovementMockService.calculateCurrentStock(res.product.id, 'BR-001') === 0,
    'Qty 0 opening should create Product Master only without stock movement or FIFO layer'
  );
  return `Product ${sku} created with 0 stock movements & 0 FIFO layers.`;
});

runCase('F', 'Opening Quantity > 0 creates Product + canonical OPENING_STOCK_IN movement in single flow', () => {
  const sku = `UX-OPN-${Date.now().toString().slice(-4)}`;
  const res = inventoryOnboardingService.createProductWithOpeningStock({
    productType: 'ACCESSORY',
    name: 'Unified Opening Adapter 30W',
    categoryId: defaultCat.id,
    brandId: samsungBrand.id,
    unitId: pieceUnit.id,
    sku,
    reorderLevel: 5,
    defaultPurchaseCost: 1000,
    defaultSalePrice: 1300,
    imeiTracking: false,
    serialTracking: false,
    branchId: 'BR-001',
    openingQuantity: 12,
    openingUnitCost: 1000,
    actorUserId: superAdmin.id,
    actorName: superAdmin.fullName,
    actorRole: superAdmin.role,
  });
  assert(
    res.openingStockPosted &&
      res.quantityAdded === 12 &&
      res.movements.length === 1 &&
      res.movements[0].movementType === 'OPENING_STOCK_IN' &&
      stockMovementMockService.calculateCurrentStock(res.product.id, 'BR-001') === 12,
    'Unified Product + Opening Stock did not post canonical OPENING_STOCK_IN movement'
  );
  return `Created ${sku} + 12 OPENING_STOCK_IN units atomically in BR-001.`;
});

runCase('G', 'Non-serialized Opening Stock creates canonical FIFO OPENING_STOCK layer', () => {
  const prod = productMockService.getProducts().find((p) => p.name === 'Unified Opening Adapter 30W')!;
  const layers = fifoLayerService.getLayers('BR-001', prod.id);
  assert(
    layers.length === 1 &&
      layers[0].sourceType === 'OPENING_STOCK' &&
      layers[0].quantityRemaining === 12 &&
      layers[0].unitAcquisitionCost === 1000 &&
      inventoryStockService.getProductStock(prod, 'BR-001').costValue === 12000,
    'Canonical FIFO OPENING_STOCK layer or valuation mismatch'
  );
  return 'Verified canonical FIFO OPENING_STOCK layer (12 @ Rs 1,000 = Rs 12,000).';
});

runCase('H', 'Serialized Opening Stock requires exact valid device identifiers & rejects mismatch atomically', () => {
  const failSku = `UX-PHNF-${Date.now().toString().slice(-4)}`;
  let rejected = false;
  try {
    inventoryOnboardingService.createProductWithOpeningStock({
      productType: 'NEW_PHONE',
      name: 'Should Rollback Phone',
      categoryId: phoneCat.id,
      brandId: samsungBrand.id,
      unitId: pieceUnit.id,
      sku: failSku,
      reorderLevel: 1,
      defaultPurchaseCost: 42000,
      defaultSalePrice: 48000,
      imeiTracking: true,
      serialTracking: true,
      branchId: 'BR-001',
      openingQuantity: 2,
      devices: [{ imei1: '351122334455661' }], // mismatch: 1 device for qty 2
      actorUserId: superAdmin.id,
      actorName: superAdmin.fullName,
      actorRole: superAdmin.role,
    });
  } catch {
    rejected = true;
  }
  assert(rejected && !productMockService.getProductBySku(failSku), 'Mismatch left orphaned Product!');

  const okSku = `UX-PHN-${Date.now().toString().slice(-4)}`;
  const i1 = `35${Date.now().toString().slice(-13)}`;
  const i2 = `36${Date.now().toString().slice(-13)}`;
  const ok = inventoryOnboardingService.createProductWithOpeningStock({
    productType: 'NEW_PHONE',
    name: 'Samsung Galaxy A25 Opening',
    categoryId: phoneCat.id,
    brandId: samsungBrand.id,
    unitId: pieceUnit.id,
    sku: okSku,
    reorderLevel: 1,
    defaultPurchaseCost: 42000,
    defaultSalePrice: 48000,
    imeiTracking: true,
    serialTracking: true,
    branchId: 'BR-001',
    openingQuantity: 2,
    devices: [
      { imei1: i1, unitCost: 42000 },
      { imei1: i2, unitCost: 42500 },
    ],
    actorUserId: superAdmin.id,
    actorName: superAdmin.fullName,
    actorRole: superAdmin.role,
  });
  assert(
    ok.devicesAdded === 2 &&
      inventoryDeviceMockService.getDevicesByProductAndBranch(ok.product.id, 'BR-001', true).length === 2 &&
      inventoryStockService.getProductStock(ok.product, 'BR-001').costValue === 84500,
    'Serialized devices or exact device cost reconciliation failed'
  );
  return `Blocked qty/device mismatch atomically; registered 2 exact IMEIs (Rs 84,500).`;
});

runCase('I', 'Duplicate IMEI is blocked atomically without creating product', () => {
  const existingImei = inventoryDeviceMockService.getAllDevices()[0].imei1;
  const dupSku = `UX-DUPI-${Date.now().toString().slice(-4)}`;
  let errMsg = '';
  try {
    inventoryOnboardingService.createProductWithOpeningStock({
      productType: 'NEW_PHONE',
      name: 'Duplicate IMEI Phone',
      categoryId: phoneCat.id,
      brandId: samsungBrand.id,
      unitId: pieceUnit.id,
      sku: dupSku,
      reorderLevel: 1,
      defaultPurchaseCost: 40000,
      defaultSalePrice: 46000,
      imeiTracking: true,
      serialTracking: true,
      branchId: 'BR-001',
      openingQuantity: 1,
      devices: [{ imei1: existingImei }],
      actorUserId: superAdmin.id,
      actorName: superAdmin.fullName,
      actorRole: superAdmin.role,
    });
  } catch (e) {
    errMsg = e instanceof Error ? e.message : String(e);
  }
  assert(
    errMsg.toLowerCase().includes('already registered') && !productMockService.getProductBySku(dupSku),
    'Duplicate IMEI was not blocked atomically'
  );
  return `Blocked duplicate IMEI (${existingImei}) with zero orphaned product creation.`;
});

runCase('J', 'Duplicate Barcode is blocked cleanly', () => {
  const existingBarcode = productMockService.getProducts()[0].barcode!;
  const dupSku = `UX-DUPB-${Date.now().toString().slice(-4)}`;
  let errMsg = '';
  try {
    inventoryOnboardingService.createProductWithOpeningStock({
      productType: 'ACCESSORY',
      name: 'Dup Barcode Product',
      categoryId: defaultCat.id,
      brandId: samsungBrand.id,
      unitId: pieceUnit.id,
      sku: dupSku,
      barcode: existingBarcode,
      reorderLevel: 2,
      defaultPurchaseCost: 100,
      defaultSalePrice: 200,
      imeiTracking: false,
      serialTracking: false,
      branchId: 'BR-001',
      openingQuantity: 0,
      actorUserId: superAdmin.id,
      actorName: superAdmin.fullName,
      actorRole: superAdmin.role,
    });
  } catch (e) {
    errMsg = e instanceof Error ? e.message : String(e);
  }
  assert(errMsg.toLowerCase().includes('already assigned'), 'Duplicate barcode was not blocked');
  return `Blocked duplicate barcode (${existingBarcode}).`;
});

runCase('K', 'Super Admin with branch ALL cannot post Opening Stock', () => {
  const pageHtml = renderWithAuth(
    superAdmin,
    null,
    'ALL',
    React.createElement(InventoryAddProductPage, { onBack: () => {} })
  );
  const sku = `UX-SAALL-${Date.now().toString().slice(-4)}`;
  let msg = '';
  try {
    inventoryOnboardingService.createProductWithOpeningStock({
      productType: 'ACCESSORY',
      name: 'Blocked ALL Opening',
      categoryId: defaultCat.id,
      brandId: samsungBrand.id,
      unitId: pieceUnit.id,
      sku,
      reorderLevel: 2,
      defaultPurchaseCost: 200,
      defaultSalePrice: 350,
      imeiTracking: false,
      serialTracking: false,
      branchId: 'ALL',
      openingQuantity: 5,
      actorUserId: superAdmin.id,
      actorName: superAdmin.fullName,
      actorRole: superAdmin.role,
    });
  } catch (e) {
    msg = e instanceof Error ? e.message : String(e);
  }
  assert(
    pageHtml.includes('All Branches') &&
      msg.includes('Select a branch to add opening stock') &&
      !productMockService.getProductBySku(sku),
    'Super Admin ALL opening stock was not blocked'
  );
  return 'Blocked Super Admin ALL opening stock without silently defaulting to BR-001.';
});

runCase('L', 'Super Admin with concrete selected branch (BR-002) posts Opening Stock cleanly', () => {
  const sku = `UX-SABR2-${Date.now().toString().slice(-4)}`;
  const res = inventoryOnboardingService.createProductWithOpeningStock({
    productType: 'ACCESSORY',
    name: 'North Plaza Opening Item',
    categoryId: defaultCat.id,
    brandId: samsungBrand.id,
    unitId: pieceUnit.id,
    sku,
    reorderLevel: 2,
    defaultPurchaseCost: 250,
    defaultSalePrice: 450,
    imeiTracking: false,
    serialTracking: false,
    branchId: 'BR-002',
    openingQuantity: 6,
    actorUserId: superAdmin.id,
    actorName: superAdmin.fullName,
    actorRole: superAdmin.role,
  });
  assert(
    res.branchId === 'BR-002' &&
      stockMovementMockService.calculateCurrentStock(res.product.id, 'BR-002') === 6 &&
      stockMovementMockService.calculateCurrentStock(res.product.id, 'BR-001') === 0,
    'Super Admin BR-002 opening stock allocation incorrect'
  );
  return 'Super Admin posted 6 units directly into North Plaza Branch (BR-002).';
});

runCase('M', 'Branch Admin posts Opening Stock only to assigned branch (BR-002)', () => {
  const adminPageHtml = renderWithAuth(
    adminBr2,
    'BR-002',
    'BR-001',
    React.createElement(InventoryAddProductPage, { onBack: () => {} })
  );
  const sku = `UX-ADM2-${Date.now().toString().slice(-4)}`;
  const res = inventoryOnboardingService.createProductWithOpeningStock({
    productType: 'ACCESSORY',
    name: 'Admin BR2 Item',
    categoryId: defaultCat.id,
    brandId: samsungBrand.id,
    unitId: pieceUnit.id,
    sku,
    reorderLevel: 2,
    defaultPurchaseCost: 180,
    defaultSalePrice: 300,
    imeiTracking: false,
    serialTracking: false,
    branchId: 'BR-002',
    openingQuantity: 4,
    actorUserId: adminBr2.id,
    actorName: adminBr2.fullName,
    actorRole: 'ADMIN',
    actorAssignedBranchId: 'BR-002',
  });
  assert(
    adminPageHtml.includes('North Plaza Branch') &&
      !adminPageHtml.includes('select-opening-branch') &&
      res.branchId === 'BR-002' &&
      stockMovementMockService.calculateCurrentStock(res.product.id, 'BR-002') === 4,
    'Branch Admin locked branch check failed'
  );
  return 'Admin BR-002 locked cleanly to North Plaza Branch.';
});

runCase('N', 'Cross-branch direct stock addition & unauthorized Sales role blocked', () => {
  let crossErr = '';
  try {
    inventoryOnboardingService.createProductWithOpeningStock({
      productType: 'ACCESSORY',
      name: 'Cross Branch Attempt',
      categoryId: defaultCat.id,
      brandId: samsungBrand.id,
      unitId: pieceUnit.id,
      sku: `UX-XBR-${Date.now().toString().slice(-4)}`,
      reorderLevel: 2,
      defaultPurchaseCost: 100,
      defaultSalePrice: 200,
      imeiTracking: false,
      serialTracking: false,
      branchId: 'BR-001',
      openingQuantity: 3,
      actorUserId: adminBr2.id,
      actorName: adminBr2.fullName,
      actorRole: 'ADMIN',
      actorAssignedBranchId: 'BR-002',
    });
  } catch (e) {
    crossErr = e instanceof Error ? e.message : String(e);
  }

  let salesErr = '';
  try {
    inventoryOnboardingService.createProductWithOpeningStock({
      productType: 'ACCESSORY',
      name: 'Sales Attempt',
      categoryId: defaultCat.id,
      brandId: samsungBrand.id,
      unitId: pieceUnit.id,
      sku: `UX-SLS-${Date.now().toString().slice(-4)}`,
      reorderLevel: 2,
      defaultPurchaseCost: 100,
      defaultSalePrice: 200,
      imeiTracking: false,
      serialTracking: false,
      branchId: 'BR-001',
      openingQuantity: 3,
      actorUserId: salesBr1.id,
      actorName: salesBr1.fullName,
      actorRole: 'SALES',
      actorAssignedBranchId: 'BR-001',
    });
  } catch (e) {
    salesErr = e instanceof Error ? e.message : String(e);
  }
  const salesRoute = resolveRouteAccess(
    { role: salesBr1.role, permissions: SALES_PERMS, assignedBranch: 'BR-001' },
    '#/management/inventory/add-product'
  );
  assert(
    crossErr.includes('Cross-branch') && salesErr.includes('Sales') && !salesRoute.allowed,
    'Cross-branch Admin or Sales bypass was not blocked'
  );
  return 'Blocked Admin cross-branch opening stock AND blocked Sales access.';
});

runCase('O', 'Existing stock moves between branches only through canonical Branch Transfer', () => {
  const prod = productMockService.getProducts().find((p) => p.name === 'Unified Opening Adapter 30W')!;
  const trf = branchStockTransferMockService.createTransfer(
    'BR-001',
    'BR-002',
    [{ productId: prod.id, quantity: 3 }],
    superAdmin.fullName,
    'Move existing stock cleanly'
  );
  branchStockTransferMockService.dispatchTransfer(trf.id, superAdmin.fullName);
  branchStockTransferMockService.receiveTransfer(trf.id, [
    { productId: prod.id, receivedQuantity: 3 },
  ]);
  assert(
    stockMovementMockService.calculateCurrentStock(prod.id, 'BR-001') === 9 &&
      stockMovementMockService.calculateCurrentStock(prod.id, 'BR-002') === 3,
    'Branch transfer stock reconciliation failed'
  );
  return 'Moved 3 existing units BR-001 -> BR-002 exclusively via canonical BranchTransfer (9 / 3).';
});

runCase('P', 'Stock Return connects directly to canonical Purchase Return workflow page (PurchaseReturnWorkflowPage)', () => {
  const purRetSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/purchases/purchase-return-modal.tsx'),
    'utf-8'
  );
  assert(
    invScreenSrc.includes('purchases/return?from=inventory') &&
      (invScreenSrc.includes('Product Return') || invScreenSrc.includes('Purchase Return')) &&
      invScreenSrc.includes('Return to Supplier') &&
      purRetSrc.includes('PurchaseReturnWorkflowPage') &&
      purRetSrc.includes('purchaseReturnMockService'),
    'Inventory Product Return -> PurchaseReturnWorkflowPage route integration missing'
  );
  return 'Verified Inventory Stock Return routes directly to canonical PurchaseReturnWorkflowPage.';
});

runCase('Q', 'Opening Stock without supplier purchase cannot falsely create a Supplier Return', () => {
  const prod = productMockService.getProducts().find((p) => p.name === 'Unified Opening Adapter 30W')!;
  const seededPur = purchaseMockService.getPurchases('BR-001')[0];
  let blocked = false;
  try {
    purchaseReturnMockService.postReturn(
      {
        purchaseId: seededPur.id,
        resolutionMode: 'SUPPLIER_CREDIT',
        items: [{ productId: prod.id, quantity: 1 }],
        reason: 'Attempt invalid return of opening item',
      },
      { id: superAdmin.id, fullName: superAdmin.fullName, role: superAdmin.role }
    );
  } catch {
    blocked = true;
  }
  assert(blocked, 'Opening-stock product without purchase line was accepted as Purchase Return!');
  return 'Confirmed Opening Stock item without supplier purchase cannot post a fake Supplier Return.';
});

runCase('R', 'Bulk Import parses and commits valid UTF-8 CSV cleanly', () => {
  const csv = inventoryBulkImportService.buildTemplateCsv();
  const prev = inventoryBulkImportService.parseAndValidate({
    data: csv,
    fileName: 'valid-template.csv',
    branchId: 'BR-001',
    actorRole: 'SUPER_ADMIN',
  });
  assert(
    prev.errorCount === 0 &&
      prev.totalRows === 3 &&
      prev.estimatedNewProducts === 2 &&
      prev.estimatedOpeningUnits === 27 &&
      prev.estimatedSerializedDevices === 2,
    `CSV preview unexpected: errs=${prev.errorCount}, rows=${prev.totalRows}`
  );
  const res = inventoryBulkImportService.confirmImport(prev, {
    userId: superAdmin.id,
    fullName: superAdmin.fullName,
    role: 'SUPER_ADMIN',
  });
  assert(
    res.importRecord.productsCreated === 2 &&
      res.importRecord.openingUnitsAdded === 27 &&
      res.importRecord.serializedDevicesAdded === 2,
    'CSV confirmImport counts mismatch'
  );
  return `CSV template imported cleanly (${res.importRecord.importRef}: 2 products, 27 units, 2 IMEIs).`;
});

runCase('S', 'Bulk Import parses and commits valid Excel (.xlsx) workbook cleanly', () => {
  const xlsxRows = [
    {
      'Product Type': 'Accessory',
      'Product Name': 'Silicone Cover MagSafe',
      Category: 'Chargers',
      Brand: 'Samsung',
      'Model / Spec': 'MagSafe Clear',
      Unit: 'Piece',
      SKU: `XLSX-ACC-${Date.now().toString().slice(-4)}`,
      Barcode: '',
      'Opening Quantity': 15,
      'Opening Unit Cost': 400,
      'Default Selling Price': 850,
      'Reorder Level': 5,
      'IMEI 1': '',
      'IMEI 2': '',
      'Serial Number': '',
      Notes: 'XLSX upload test',
    },
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(xlsxRows);
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const prev = inventoryBulkImportService.parseAndValidate({
    data: buf,
    fileName: 'stock-upload.xlsx',
    branchId: 'BR-002',
    actorRole: 'SUPER_ADMIN',
  });
  assert(prev.errorCount === 0 && prev.estimatedOpeningUnits === 15, 'XLSX preview failed');
  const commit = inventoryBulkImportService.confirmImport(prev, {
    userId: superAdmin.id,
    fullName: superAdmin.fullName,
    role: 'SUPER_ADMIN',
  });
  assert(commit.importRecord.openingUnitsAdded === 15 && commit.importRecord.branchId === 'BR-002', 'XLSX commit failed');
  return 'Excel (.xlsx) workbook parsed & committed cleanly into BR-002 (15 units).';
});

runCase('T', 'Bulk Import preview accurately categorizes Valid / Warning / Error counts', () => {
  const badCsv = [
    'Product Type,Product Name,Category,Brand,Model / Spec,Unit,SKU,Barcode,Opening Quantity,Opening Unit Cost,Default Selling Price,Reorder Level,IMEI 1,IMEI 2,Serial Number,Notes',
    'Accessory,Clean Warn Item,Chargers,,1m,Piece,W-SKU-1,,5,100,200,2,,,,No brand or barcode gives warning',
    'BadType,,UnknownCat,BadBrand,,Piece,,890123400001,-3,-50,0,-1,,,,Multiple validation errors',
  ].join('\n');

  const prev = inventoryBulkImportService.parseAndValidate({
    data: badCsv,
    fileName: 'mixed-preview.csv',
    branchId: 'BR-001',
    actorRole: 'SUPER_ADMIN',
  });
  assert(
    prev.totalRows === 2 &&
      prev.validCount === 1 &&
      prev.warningCount === 1 &&
      prev.errorCount === 1 &&
      prev.errors.length >= 6,
    'Preview Valid/Warning/Error breakdown inaccurate'
  );
  return `Preview classified 1 Valid (with Warning) & 1 Error row (${prev.errors.length} structured field errors).`;
});

runCase('U', 'Invalid rows strictly block final Confirm Import without partial mutation', () => {
  const prodCountBefore = productMockService.getProducts().length;
  const badCsv = [
    'Product Type,Product Name,Category,Brand,SKU,Opening Quantity,Opening Unit Cost,Default Selling Price',
    'Accessory,Good Row Before Error,Chargers,Samsung,BLK-GOOD-1,5,100,250',
    'Accessory,Negative Price Row,Chargers,Samsung,BLK-BAD-2,5,100,0',
  ].join('\n');

  const prev = inventoryBulkImportService.parseAndValidate({
    data: badCsv,
    fileName: 'blocked.csv',
    branchId: 'BR-001',
    actorRole: 'SUPER_ADMIN',
  });
  let blocked = false;
  try {
    inventoryBulkImportService.confirmImport(prev, {
      userId: superAdmin.id,
      fullName: superAdmin.fullName,
      role: 'SUPER_ADMIN',
    });
  } catch {
    blocked = true;
  }
  assert(
    blocked &&
      productMockService.getProducts().length === prodCountBefore &&
      !productMockService.getProductBySku('BLK-GOOD-1'),
    'Invalid import leaked partial product creation'
  );
  return 'Blocked invalid spreadsheet atomically (zero rows committed).';
});

runCase('V', 'Duplicate SKU, Barcode, and IMEI detection works across spreadsheet & catalog', () => {
  const existingProd = productMockService.getProducts()[0];
  const existingImei = inventoryDeviceMockService.getAllDevices()[0].imei1;
  const dupCsv = [
    'Product Type,Product Name,Category,Brand,SKU,Barcode,Opening Quantity,Opening Unit Cost,Default Selling Price,IMEI 1',
    `Accessory,Dup Acc 1,Chargers,Samsung,DUP-NS-1,${existingProd.barcode},2,100,200,`,
    'Accessory,Dup Acc 2,Chargers,Samsung,DUP-NS-1,,3,100,200,',
    `New Phone,Dup IMEI Phone,Mobile Phones,Samsung,DUP-PHN-1,,1,30000,35000,${existingImei}`,
  ].join('\n');

  const prev = inventoryBulkImportService.parseAndValidate({
    data: dupCsv,
    fileName: 'duplicates.csv',
    branchId: 'BR-001',
    actorRole: 'SUPER_ADMIN',
  });
  const fields = new Set(prev.errors.map((e) => e.field));
  assert(fields.has('Barcode') && fields.has('SKU') && fields.has('IMEI 1'), 'Missing duplicate SKU/Barcode/IMEI errors');
  return 'Detected duplicate Barcode, duplicate non-serialized SKU, and duplicate IMEI accurately.';
});

runCase('W', 'Bulk Import posts Opening Stock exclusively to active concrete branch', () => {
  const sku = `W-BR2-${Date.now().toString().slice(-4)}`;
  const csv = [
    'Product Type,Product Name,Category,Brand,SKU,Opening Quantity,Opening Unit Cost,Default Selling Price',
    `Accessory,Branch 2 Only Bulk,${defaultCat.name},${samsungBrand.name},${sku},8,200,350`,
  ].join('\n');

  const prev = inventoryBulkImportService.parseAndValidate({
    data: csv,
    fileName: 'br2-only.csv',
    branchId: 'BR-002',
    actorRole: 'SUPER_ADMIN',
  });
  inventoryBulkImportService.confirmImport(prev, {
    userId: superAdmin.id,
    fullName: superAdmin.fullName,
    role: 'SUPER_ADMIN',
  });
  const created = productMockService.getProductBySku(sku)!;
  assert(
    stockMovementMockService.calculateCurrentStock(created.id, 'BR-002') === 8 &&
      stockMovementMockService.calculateCurrentStock(created.id, 'BR-001') === 0,
    'Bulk import leaked stock into wrong branch'
  );
  return 'Bulk import credited 8 units to BR-002 only (BR-001 = 0).';
});

runCase('X', 'Branch Admin cannot bulk import into another branch (and Super Admin ALL blocked)', () => {
  const csv = 'Product Type,Product Name,Category,Brand,SKU,Opening Quantity,Opening Unit Cost,Default Selling Price\nAccessory,X,Chargers,Samsung,X1,1,10,20';
  let adminCrossErr = false;
  try {
    inventoryBulkImportService.parseAndValidate({
      data: csv,
      fileName: 'cross.csv',
      branchId: 'BR-001',
      actorRole: 'ADMIN',
      actorAssignedBranchId: 'BR-002',
    });
  } catch {
    adminCrossErr = true;
  }
  const pageAllHtml = renderWithAuth(
    superAdmin,
    null,
    'ALL',
    React.createElement(InventoryBulkImportPage, { onBack: () => {} })
  );
  assert(
    adminCrossErr && pageAllHtml.includes('bulk-import-branch-warning'),
    'Cross-branch Admin bulk import or Super Admin ALL warning failed'
  );
  return 'Blocked Admin cross-branch bulk import & Super Admin ALL target.';
});

runCase('Y', 'Serialized repeated-SKU rows map to ONE single Product & register multiple devices', () => {
  const sharedSku = `REP-PHN-${Date.now().toString().slice(-4)}`;
  const iA = `88${Date.now().toString().slice(-13)}`;
  const iB = `89${Date.now().toString().slice(-13)}`;
  const csv = [
    'Product Type,Product Name,Category,Brand,SKU,Opening Quantity,Opening Unit Cost,Default Selling Price,IMEI 1,Serial Number',
    `New Phone,Tecno Camon 30,Mobile Phones,Samsung,${sharedSku},1,48000,55000,${iA},SN-CAM-01`,
    `New Phone,Tecno Camon 30,Mobile Phones,Samsung,${sharedSku},1,48000,55000,${iB},SN-CAM-02`,
  ].join('\n');

  const prev = inventoryBulkImportService.parseAndValidate({
    data: csv,
    fileName: 'repeated-sku-phones.csv',
    branchId: 'BR-001',
    actorRole: 'SUPER_ADMIN',
  });
  assert(prev.errorCount === 0 && prev.estimatedNewProducts === 1 && prev.estimatedSerializedDevices === 2, 'Repeated SKU preview mismatch');

  const res = inventoryBulkImportService.confirmImport(prev, {
    userId: superAdmin.id,
    fullName: superAdmin.fullName,
    role: 'SUPER_ADMIN',
  });
  const matching = productMockService.getProducts().filter((p) => p.sku === sharedSku);
  assert(
    matching.length === 1 &&
      res.importRecord.productsCreated === 1 &&
      inventoryDeviceMockService.getDevicesByProductAndBranch(matching[0].id, 'BR-001', true).length === 2,
    'Repeated SKU created duplicate product masters instead of sharing one product'
  );
  return `Shared SKU ${sharedSku} created 1 Product Master + 2 distinct serialized InventoryDevice records.`;
});

runCase('Z', 'Bulk Import creates canonical StockMovements, FIFO Layers, InventoryDevices, and History audit', () => {
  const accSku = `CAN-ACC-${Date.now().toString().slice(-4)}`;
  const csv = [
    'Product Type,Product Name,Category,Brand,SKU,Opening Quantity,Opening Unit Cost,Default Selling Price',
    `Accessory,Canonical Audit Earphone,Chargers,Samsung,${accSku},7,550,990`,
  ].join('\n');

  const prev = inventoryBulkImportService.parseAndValidate({
    data: csv,
    fileName: 'canonical-audit.csv',
    branchId: 'BR-001',
    actorRole: 'SUPER_ADMIN',
  });
  const res = inventoryBulkImportService.confirmImport(prev, {
    userId: adminBr1.id,
    fullName: adminBr1.fullName,
    role: 'ADMIN',
    assignedBranchId: 'BR-001',
  });
  const prod = productMockService.getProductBySku(accSku)!;
  const movs = stockMovementMockService.getMovementsByProduct(prod.id, 'BR-001');
  const layers = fifoLayerService.getLayers('BR-001', prod.id);
  const hist = inventoryBulkImportService.getImportHistory('BR-001');

  assert(
    movs.length === 1 &&
      movs[0].movementType === 'OPENING_STOCK_IN' &&
      layers.length === 1 &&
      layers[0].quantityRemaining === 7 &&
      layers[0].unitAcquisitionCost === 550 &&
      hist.some((h) => h.importRef === res.importRecord.importRef),
    'Canonical Opening Stock / FIFO / History records missing after Bulk Import'
  );
  return `Verified OPENING_STOCK_IN, FIFO layer (7 @ Rs 550), and Import History ${res.importRecord.importRef}.`;
});

runCase('AA', 'Bulk Import & Opening Stock create ZERO fake Purchase, Supplier Payable, or Account Ledger entries', () => {
  const purBefore = purchaseMockService.getPurchases('ALL').length;
  const supLedgerBefore = supplierLedgerMockService.getTotalOutstandingPayable('ALL');
  const accLedgerBefore = accountLedgerMockService.getAllEntries('ALL').length;

  const sku = `NOFIN-${Date.now().toString().slice(-4)}`;
  const csv = `Product Type,Product Name,Category,Brand,SKU,Opening Quantity,Opening Unit Cost,Default Selling Price\nAccessory,No Finance Side Effect,Chargers,Samsung,${sku},10,300,500`;
  const prev = inventoryBulkImportService.parseAndValidate({
    data: csv,
    fileName: 'no-finance.csv',
    branchId: 'BR-001',
    actorRole: 'SUPER_ADMIN',
  });
  inventoryBulkImportService.confirmImport(prev, {
    userId: superAdmin.id,
    fullName: superAdmin.fullName,
    role: 'SUPER_ADMIN',
  });

  assert(
    purchaseMockService.getPurchases('ALL').length === purBefore &&
      supplierLedgerMockService.getTotalOutstandingPayable('ALL') === supLedgerBefore &&
      accountLedgerMockService.getAllEntries('ALL').length === accLedgerBefore,
    'Opening stock bulk import unexpectedly modified Purchase, Supplier Ledger, or Account Ledger!'
  );
  return 'Confirmed 0 Purchases, Rs 0 Supplier Payable change, and 0 Account Ledger mutations.';
});

runCase('AB', 'Existing inventory & supplier reporting/reconciliation remains unchanged (no new report exports)', () => {
  const invSummary = inventoryReportService.getValuationSummary('BR-001');
  const stockSummaryTotal = inventoryStockService
    .getAllStocks('BR-001')
    .reduce((s, x) => s + x.costValue, 0);
  const supLedgerTotal = supplierLedgerMockService.getTotalOutstandingPayable('BR-001');
  const supReportTotal = supplierReportService
    .getSupplierOutstandingRows('BR-001')
    .reduce((s, r) => s + r.currentPayable, 0);

  assert(
    Math.abs(invSummary.totalCostValuation - stockSummaryTotal) < 0.05 &&
      Math.abs(supLedgerTotal - supReportTotal) < 0.05,
    `Report reconciliation mismatch: inv=${invSummary.totalCostValuation}/${stockSummaryTotal}, sup=${supLedgerTotal}/${supReportTotal}`
  );
  return `Inventory Valuation (Rs ${invSummary.totalCostValuation.toLocaleString()}) & Supplier Payables (Rs ${supReportTotal.toLocaleString()}) 100% reconciled.`;
});

console.log(`\nFINAL INVENTORY UX / OPENING STOCK / BULK IMPORT SUMMARY: ${passed} / ${passed + failed} PASSED\n`);
if (failed > 0) {
  process.exit(1);
}
