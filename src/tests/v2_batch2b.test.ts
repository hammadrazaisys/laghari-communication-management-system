/**
 * Deterministic Verification Suite for Accounting & Reporting V2 — Batch 2B
 * FIFO Perpetual Inventory Costing (Non-Serialized) & Exact Specific Cost (Serialized/IMEI).
 * Laghari Communication Management System
 */

class MockStorage implements Storage {
  private store: Map<string, string> = new Map();
  get length(): number {
    return this.store.size;
  }
  clear(): void {
    this.store.clear();
  }
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }
}

if (typeof globalThis.localStorage === 'undefined' || !globalThis.localStorage.setItem) {
  (globalThis as any).localStorage = new MockStorage();
}
if (typeof globalThis.sessionStorage === 'undefined' || !globalThis.sessionStorage.setItem) {
  (globalThis as any).sessionStorage = new MockStorage();
}

import { productMockService } from '../services/inventory/productMockService';
import { fifoLayerService } from '../services/inventory/fifoLayerService';
import { stockMovementMockService } from '../services/inventory/stockMovementMockService';
import { inventoryStockService } from '../services/inventory/inventoryStockService';
import { inventoryValuationService } from '../services/inventory/inventoryValuationService';
import { inventoryDeviceMockService } from '../services/inventory/inventoryDeviceMockService';
import { branchStockTransferMockService } from '../services/inventory/branchStockTransferMockService';
import { physicalCountMockService } from '../services/inventory/physicalCountMockService';
import { shiftMockService } from '../services/shift/shiftMockService';
import { salesMockService } from '../services/sales/salesMockService';
import { salesReturnMockService } from '../services/sales/salesReturnMockService';
import { supplierMockService } from '../services/purchases/supplierMockService';
import { purchaseMockService } from '../services/purchases/purchaseMockService';
import { purchaseReturnMockService } from '../services/purchases/purchaseReturnMockService';
import { expenseMockService } from '../services/expense/expenseMockService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { seedLegacyTestData } from './fixtures/seedLegacyTestData';

seedLegacyTestData();

interface TestResult {
  id: string;
  name: string;
  passed: boolean;
  details: string;
}

const results: TestResult[] = [];

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function approxEqual(a: number, b: number, epsilon = 0.01): boolean {
  return Math.abs(a - b) <= epsilon;
}

let skuSeq = 0;
function makeAccessoryProduct(name: string, defaultPurchaseCost = 1000, defaultSalePrice = 1800) {
  skuSeq += 1;
  return productMockService.addProduct({
    name,
    sku: `FIFO-ACC-${String(skuSeq).padStart(3, '0')}`,
    categoryId: 'cat-acc',
    brandId: 'brand-other',
    unitId: 'unit-pcs',
    productType: 'ACCESSORY',
    defaultPurchaseCost,
    defaultSalePrice,
    reorderLevel: 2,
    imeiTracking: false,
    serialTracking: false,
    status: 'ACTIVE',
    createdBy: 'usr-superadmin',
    updatedBy: 'usr-superadmin',
  });
}

function makePhoneProduct(name: string, defaultPurchaseCost = 40000, defaultSalePrice = 50000) {
  skuSeq += 1;
  return productMockService.addProduct({
    name,
    sku: `FIFO-PHN-${String(skuSeq).padStart(3, '0')}`,
    categoryId: 'cat-phn',
    brandId: 'brand-other',
    unitId: 'unit-pcs',
    productType: 'NEW_PHONE',
    defaultPurchaseCost,
    defaultSalePrice,
    reorderLevel: 1,
    imeiTracking: true,
    serialTracking: false,
    status: 'ACTIVE',
    createdBy: 'usr-superadmin',
    updatedBy: 'usr-superadmin',
  });
}

function ensureBranch1Shift() {
  let shift = shiftMockService.getActiveShiftForUser('USR-SL-001');
  if (!shift) {
    const res = shiftMockService.startShift({
      userId: 'USR-SL-001',
      userName: 'Counter Sales User',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: 'CNT-001',
      counterName: 'Cash Counter 1',
      openingCash: 10000,
      openingJazzCash: 0,
      openingEasyPaisa: 0,
      openingLoadWallet: 0,
    });
    shift = res.shift;
  }
  assert(Boolean(shift), 'Active BR-001 shift must exist');
  return shift!;
}

function makeCashPayment(accountId = 'ACC-001', amount = 0) {
  const acc = paymentAccountMockService.getAccountById(accountId)!;
  return [
    {
      accountId: acc.id,
      accountName: acc.name,
      paymentMethod: acc.type === 'PHYSICAL_CASH' ? 'CASH' : 'BANK',
      amount,
      tenderedAmount: amount,
    },
  ];
}

async function runTests() {
  console.log('\n=============================================================');
  console.log('V2 BATCH 2B VERIFICATION SUITE (FIFO PERPETUAL & EXACT IMEI)');
  console.log('=============================================================\n');

  const br1Shift = ensureBranch1Shift();
  const salesActor = { id: 'USR-SL-001', fullName: 'Counter Sales User', role: 'SALES' };
  const adminActor = { id: 'usr-admin-1', fullName: 'Main Admin', role: 'ADMIN' };
  const supplier = supplierMockService.addSupplier({
    supplierCode: 'SUP-B2B-99',
    name: 'Batch 2B Wholesale Distributors',
    phone: '0300-7778899',
    address: 'Hall Road Market',
    city: 'Lahore',
    contactPerson: 'Bilal Traders',
    openingBalance: 0,
    openingBalanceType: 'NONE',
    status: 'ACTIVE',
  });

  // Shared product for A, B, C, D, H, I
  const coreProd = makeAccessoryProduct('FIFO Fast Adapter 20W', 1000, 1800);
  let testDInvoiceId = '';

  // TEST A: Opening non-serialized stock creates FIFO layer
  try {
    const openMov = stockMovementMockService.postMovement({
      productId: coreProd.id,
      branchId: 'BR-001',
      movementType: 'OPENING_STOCK_IN',
      quantity: 10,
      unitCostSnapshot: 1000,
      salePriceSnapshot: 1800,
      sourceType: 'OPENING_STOCK',
      sourceReference: 'OPN-B2B-01',
      reasonCode: 'OPENING_SETUP',
      userId: 'usr-superadmin',
      createdAt: '2026-02-01T09:00:00.000Z',
      originalAcquisitionDate: '2026-02-01T09:00:00.000Z',
    });

    const layers = inventoryValuationService.getProductFifoLayers(coreProd.id, 'BR-001');
    const stock = inventoryStockService.getProductStock(coreProd, 'BR-001');

    assert(layers.length === 1, `Expected 1 FIFO layer (got ${layers.length})`);
    assert(layers[0].sourceType === 'OPENING_STOCK', `Expected OPENING_STOCK sourceType (got ${layers[0].sourceType})`);
    assert(layers[0].sourceMovementId === openMov.id, 'Layer must link to sourceMovementId');
    assert(layers[0].quantityReceived === 10 && layers[0].quantityRemaining === 10, 'Opening layer qty must be 10');
    assert(layers[0].unitAcquisitionCost === 1000, 'Opening unit cost must be 1000');
    assert(stock.availableQuantity === 10, 'Available qty must be 10');
    assert(stock.costValue === 10000, `Opening inventory cost value must be 10,000 (got ${stock.costValue})`);
    assert(stock.retailValue === 18000, `Retail value must stay separate (18,000, got ${stock.retailValue})`);

    results.push({ id: 'A', name: 'Opening Non-Serialized FIFO Layer Creation', passed: true, details: 'Opening 10 @ 1,000 created distinct FIFO layer worth 10,000.' });
  } catch (err: any) {
    results.push({ id: 'A', name: 'Opening Non-Serialized FIFO Layer Creation', passed: false, details: err.message });
  }

  // TEST B: Subsequent Purchase In creates distinct FIFO layer (no WAC averaging; not OpEx)
  try {
    const opExBefore = expenseMockService.getExpenses('ALL').length;
    purchaseMockService.postPurchase(
      {
        supplierId: supplier.id,
        supplierInvoiceNo: 'SUP-B2B-001',
        purchaseDate: '2026-02-05T10:00:00.000Z',
        branchId: 'BR-001',
        paymentMode: 'CREDIT',
        paidAmount: 0,
        items: [
          {
            id: 'pi-b-1',
            productId: coreProd.id,
            productName: coreProd.name,
            sku: coreProd.sku,
            quantity: 10,
            unitCost: 1200,
            lineTotal: 12000,
          },
        ],
      },
      adminActor
    );

    const layers = inventoryValuationService.getProductFifoLayers(coreProd.id, 'BR-001');
    const stock = inventoryStockService.getProductStock(coreProd, 'BR-001');
    const opExAfter = expenseMockService.getExpenses('ALL').length;

    assert(layers.length === 2, `Expected 2 distinct FIFO layers (got ${layers.length})`);
    assert(layers[0].unitAcquisitionCost === 1000 && layers[0].quantityRemaining === 10, 'Layer A must remain 10 @ 1,000');
    assert(layers[1].unitAcquisitionCost === 1200 && layers[1].quantityRemaining === 10, 'Layer B must remain 10 @ 1,200');
    assert(stock.availableQuantity === 20, `Combined qty must be 20 (got ${stock.availableQuantity})`);
    assert(stock.costValue === 22000, `FIFO valuation must equal 22,000 (got ${stock.costValue})`);
    assert(opExAfter === opExBefore, 'Inventory purchase must NOT create an operating expense');

    results.push({ id: 'B', name: 'Purchase Creates Separate FIFO Layer (Zero WAC Blending)', passed: true, details: '10@1000 + 10@1200 maintained separate layers (valuation 22,000) without OpEx.' });
  } catch (err: any) {
    results.push({ id: 'B', name: 'Purchase Creates Separate FIFO Layer (Zero WAC Blending)', passed: false, details: err.message });
  }

  // TEST C: Single-layer FIFO POS Sale consumes oldest layer first
  try {
    const sale1 = salesMockService.postSale(
      {
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        items: [
          {
            id: 'c-1',
            productId: coreProd.id,
            productName: coreProd.name,
            sku: coreProd.sku,
            quantity: 5,
            unitSalePrice: 1800,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 0,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: 20,
          },
        ],
        payments: makeCashPayment('ACC-001', 9000),
      },
      salesActor
    );

    const line = sale1.lines[0];
    assert(line.lineCOGS === 5000, `Sale of 5 must consume oldest 5@1000 = 5,000 (got ${line.lineCOGS})`);
    assert(line.consumedLayers && line.consumedLayers.length === 1, 'Expected 1 consumed layer snapshot');
    assert(line.consumedLayers![0].quantity === 5 && line.consumedLayers![0].unitCost === 1000, 'Consumed layer must be 5 @ 1,000');
    const stock = inventoryStockService.getProductStock(coreProd, 'BR-001');
    assert(stock.availableQuantity === 15 && stock.costValue === 17000, `Remaining must be 15 qty worth 17,000 (got qty ${stock.availableQuantity}, val ${stock.costValue})`);

    results.push({ id: 'C', name: 'Single-Layer FIFO POS Sale COGS', passed: true, details: 'Sold 5 units cleanly from oldest layer (5@1000 = 5,000 COGS), valuation 17,000.' });
  } catch (err: any) {
    results.push({ id: 'C', name: 'Single-Layer FIFO POS Sale COGS', passed: false, details: err.message });
  }

  // TEST D: Multi-layer FIFO span POS Sale consumes across layers
  try {
    const sale2 = salesMockService.postSale(
      {
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        items: [
          {
            id: 'd-1',
            productId: coreProd.id,
            productName: coreProd.name,
            sku: coreProd.sku,
            quantity: 8,
            unitSalePrice: 1800,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 0,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: 15,
          },
        ],
        payments: makeCashPayment('ACC-001', 14400),
      },
      salesActor
    );
    testDInvoiceId = sale2.id;

    const line = sale2.lines[0];
    assert(line.lineCOGS === 8600, `Multi-layer 8 units (5@1000 + 3@1200) must equal 8,600 (got ${line.lineCOGS})`);
    assert(sale2.totalCOGS === 8600, `Invoice COGS must be 8,600 (got ${sale2.totalCOGS})`);
    assert(approxEqual(sale2.grossRetailProfit, 14400 - 8600), `Gross profit must equal 5,800 (got ${sale2.grossRetailProfit})`);
    assert(line.consumedLayers && line.consumedLayers.length === 2, `Expected 2 consumed layer slices (got ${line.consumedLayers?.length})`);
    assert(line.consumedLayers![0].quantity === 5 && line.consumedLayers![0].unitCost === 1000, 'First slice must be 5 @ 1,000');
    assert(line.consumedLayers![1].quantity === 3 && line.consumedLayers![1].unitCost === 1200, 'Second slice must be 3 @ 1,200');

    const activeLayers = inventoryValuationService.getProductFifoLayers(coreProd.id, 'BR-001', true);
    assert(activeLayers.length === 1 && activeLayers[0].quantityRemaining === 7 && activeLayers[0].unitAcquisitionCost === 1200, 'Only 7 @ 1,200 should remain');
    assert(inventoryValuationService.getFifoCostValue(coreProd.id, 'BR-001') === 8400, 'Remaining valuation must be 8,400');

    results.push({ id: 'D', name: 'Multi-Layer FIFO Span POS Sale & Breakdown Snapshot', passed: true, details: 'Sold 8 units across 2 layers (5@1000 + 3@1200 = 8,600 COGS), leaving 7@1200 (8,400).' });
  } catch (err: any) {
    results.push({ id: 'D', name: 'Multi-Layer FIFO Span POS Sale & Breakdown Snapshot', passed: false, details: err.message });
  }

  // TEST E: Strict FIFO tie-breaking ordering (originalAcquisitionDate ASC, layerId ASC)
  try {
    const tieProd = makeAccessoryProduct('FIFO Tie-Break Earbuds', 500, 1200);
    const sameTs = '2026-02-10T12:00:00.000Z';
    const m1 = stockMovementMockService.postMovement({
      productId: tieProd.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 3,
      unitCostSnapshot: 500,
      sourceType: 'PURCHASE',
      sourceReference: 'PUR-TIE-1',
      userId: 'usr-superadmin',
      createdAt: sameTs,
      originalAcquisitionDate: sameTs,
    });
    const m2 = stockMovementMockService.postMovement({
      productId: tieProd.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 3,
      unitCostSnapshot: 700,
      sourceType: 'PURCHASE',
      sourceReference: 'PUR-TIE-2',
      userId: 'usr-superadmin',
      createdAt: sameTs,
      originalAcquisitionDate: sameTs,
    });
    const mEarlier = stockMovementMockService.postMovement({
      productId: tieProd.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 2,
      unitCostSnapshot: 400,
      sourceType: 'PURCHASE',
      sourceReference: 'PUR-TIE-0',
      userId: 'usr-superadmin',
      createdAt: '2026-02-09T12:00:00.000Z',
      originalAcquisitionDate: '2026-02-09T12:00:00.000Z',
    });

    const layersBefore = inventoryValuationService.getProductFifoLayers(tieProd.id, 'BR-001', true);
    const lEarlier = layersBefore.find((l) => l.sourceMovementId === mEarlier.id)!;
    const l1 = layersBefore.find((l) => l.sourceMovementId === m1.id)!;
    const l2 = layersBefore.find((l) => l.sourceMovementId === m2.id)!;

    const outMov = stockMovementMockService.postMovement({
      productId: tieProd.id,
      branchId: 'BR-001',
      movementType: 'POS_SALE_OUT',
      quantity: 4,
      unitCostSnapshot: 0,
      sourceType: 'POS_SALE',
      sourceReference: 'SALE-TIE-1',
      userId: 'usr-superadmin',
    });
    const consumed = outMov.consumedLayers!;
    assert(consumed.length === 2, 'Should consume earlier date layer + older layerId tie-breaker');
    assert(consumed[0].layerId === lEarlier.layerId && consumed[0].quantity === 2, 'Earlier acquisition date consumed first');
    assert(consumed[1].layerId === l1.layerId && consumed[1].quantity === 2, 'Deterministic layerId ASC tie-break consumed l1 before l2');
    assert(outMov.totalCostSnapshot === 2 * 400 + 2 * 500, `Total cost must be 1,800 (got ${outMov.totalCostSnapshot})`);
    assert(l2.layerId.localeCompare(l1.layerId) > 0, 'l2 layerId must sort after l1');

    results.push({ id: 'E', name: 'Deterministic FIFO Ordering & Tie-Breaking', passed: true, details: 'Consumed originalAcquisitionDate ASC then layerId ASC deterministically.' });
  } catch (err: any) {
    results.push({ id: 'E', name: 'Deterministic FIFO Ordering & Tie-Breaking', passed: false, details: err.message });
  }

  // TEST F: Strict Branch FIFO Isolation (BR-001 layers never satisfy BR-002 stock-out)
  try {
    let blocked = false;
    try {
      stockMovementMockService.postMovement({
        productId: coreProd.id,
        branchId: 'BR-002',
        movementType: 'POS_SALE_OUT',
        quantity: 1,
        unitCostSnapshot: 0,
        sourceType: 'POS_SALE',
        sourceReference: 'CROSS-BRANCH-FAIL',
        userId: 'usr-superadmin',
      });
    } catch {
      blocked = true;
    }
    assert(blocked, 'BR-002 stock-out must fail when coreProd only has layers in BR-001');
    assert(fifoLayerService.getAvailableQuantity(coreProd.id, 'BR-001') === 7, 'BR-001 remaining qty untouched (7)');

    results.push({ id: 'F', name: 'Strict Branch-Scoped FIFO Layer Isolation', passed: true, details: 'BR-001 layers never satisfy BR-002 stock-out.' });
  } catch (err: any) {
    results.push({ id: 'F', name: 'Strict Branch-Scoped FIFO Layer Isolation', passed: false, details: err.message });
  }

  // TEST G: Zero Partial Mutation on Insufficient FIFO Stock
  try {
    const qtyBefore = fifoLayerService.getAvailableQuantity(coreProd.id, 'BR-001');
    const valBefore = inventoryValuationService.getFifoCostValue(coreProd.id, 'BR-001');
    let failed = false;
    try {
      stockMovementMockService.postMovement({
        productId: coreProd.id,
        branchId: 'BR-001',
        movementType: 'POS_SALE_OUT',
        quantity: qtyBefore + 5,
        unitCostSnapshot: 0,
        sourceType: 'POS_SALE',
        sourceReference: 'OVERSELL-BLOCK',
        userId: 'usr-superadmin',
      });
    } catch {
      failed = true;
    }
    assert(failed, 'Overselling remaining FIFO stock must throw error');
    assert(fifoLayerService.getAvailableQuantity(coreProd.id, 'BR-001') === qtyBefore, 'Zero partial quantity change allowed');
    assert(inventoryValuationService.getFifoCostValue(coreProd.id, 'BR-001') === valBefore, 'Zero partial cost value change allowed');

    results.push({ id: 'G', name: 'Atomic Zero-Partial-Mutation on Insufficient Stock', passed: true, details: 'Rejected oversized stock-out cleanly with zero FIFO layer mutation.' });
  } catch (err: any) {
    results.push({ id: 'G', name: 'Atomic Zero-Partial-Mutation on Insufficient Stock', passed: false, details: err.message });
  }

  // TEST H & I: Historical Movement/Invoice COGS & Product Master Edit Immutability
  try {
    purchaseMockService.postPurchase(
      {
        supplierId: supplier.id,
        supplierInvoiceNo: 'SUP-B2B-002',
        purchaseDate: '2026-02-20T10:00:00.000Z',
        branchId: 'BR-001',
        paymentMode: 'CREDIT',
        paidAmount: 0,
        items: [{ id: 'pi-h-1', productId: coreProd.id, productName: coreProd.name, sku: coreProd.sku, quantity: 5, unitCost: 2000, lineTotal: 10000 }],
      },
      adminActor
    );
    const invAfterPurchase = salesMockService.getInvoiceById(testDInvoiceId)!;
    assert(invAfterPurchase.totalCOGS === 8600, `Later purchase @ 2000 must NOT alter historical invoice COGS (got ${invAfterPurchase.totalCOGS})`);

    results.push({ id: 'H', name: 'Historical FIFO COGS Immutability Across Subsequent Purchases', passed: true, details: 'New purchase @ 2,000 left past invoice COGS locked at 8,600.' });

    const valBeforeMasterEdit = inventoryValuationService.getFifoCostValue(coreProd.id, 'BR-001'); // 7*1200 + 5*2000 = 18400
    productMockService.updateProduct(coreProd.id, { defaultPurchaseCost: 99999, defaultSalePrice: 199999 });
    const valAfterMasterEdit = inventoryValuationService.getFifoCostValue(coreProd.id, 'BR-001');
    const invAfterMasterEdit = salesMockService.getInvoiceById(testDInvoiceId)!;

    assert(valAfterMasterEdit === valBeforeMasterEdit && valAfterMasterEdit === 18400, `Master cost edit must never alter FIFO valuation (got ${valAfterMasterEdit})`);
    assert(invAfterMasterEdit.totalCOGS === 8600, 'Master cost edit must never alter historical invoice COGS');

    results.push({ id: 'I', name: 'Product Master Cost Edit Does Not Rewrite FIFO Layers', passed: true, details: 'Changing product master defaultPurchaseCost to 99,999 left FIFO layers (18,400) & historical COGS (8,600) intact.' });
  } catch (err: any) {
    results.push({ id: 'H', name: 'Historical FIFO COGS Immutability Across Subsequent Purchases', passed: false, details: err.message });
    results.push({ id: 'I', name: 'Product Master Cost Edit Does Not Rewrite FIFO Layers', passed: false, details: err.message });
  }

  // TEST J & K: Customer Return FIFO Restoration vs Damaged Return
  try {
    const retProd = makeAccessoryProduct('FIFO Return Case', 600, 1500);
    stockMovementMockService.postMovement({
      productId: retProd.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 2,
      unitCostSnapshot: 600,
      sourceType: 'PURCHASE',
      sourceReference: 'PUR-RET-A',
      userId: 'usr-superadmin',
      createdAt: '2026-02-01T08:00:00.000Z',
      originalAcquisitionDate: '2026-02-01T08:00:00.000Z',
    });
    stockMovementMockService.postMovement({
      productId: retProd.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 3,
      unitCostSnapshot: 900,
      sourceType: 'PURCHASE',
      sourceReference: 'PUR-RET-B',
      userId: 'usr-superadmin',
      createdAt: '2026-02-02T08:00:00.000Z',
      originalAcquisitionDate: '2026-02-02T08:00:00.000Z',
    });

    const saleInv = salesMockService.postSale(
      {
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        items: [
          {
            id: 'jk-1',
            productId: retProd.id,
            productName: retProd.name,
            sku: retProd.sku,
            quantity: 4, // 2@600 + 2@900 = 3000 COGS
            unitSalePrice: 1500,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 0,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: 5,
          },
        ],
        payments: makeCashPayment('ACC-001', 6000),
      },
      salesActor
    );
    assert(saleInv.totalCOGS === 3000, `Expected COGS 3,000 (2@600 + 2@900), got ${saleInv.totalCOGS}`);

    // Change product default cost upward to prove return uses original sale layer cost
    productMockService.updateProduct(retProd.id, { defaultPurchaseCost: 5000 });

    // Partial customer return of 3 units -> RETURN_TO_STOCK (should restore 2@600 + 1@900 = 2100 value!)
    const valBeforeRet = inventoryValuationService.getFifoCostValue(retProd.id, 'BR-001'); // remaining 1@900 = 900
    assert(valBeforeRet === 900, `Expected 900 remaining before return (got ${valBeforeRet})`);

    salesReturnMockService.postReturn({
      invoiceId: saleInv.id,
      items: [{ productId: retProd.id, quantity: 3, condition: 'RETURN_TO_STOCK' }],
      refundMethod: 'CASH',
      refundAccountId: 'ACC-001',
      reason: 'Customer changed mind',
      user: salesActor,
    });

    const valAfterRet = inventoryValuationService.getFifoCostValue(retProd.id, 'BR-001'); // 900 + (2*600 + 1*900) = 3,000
    assert(valAfterRet === 3000, `Returned 3 units must restore exact historical FIFO layers (expected 3,000, got ${valAfterRet})`);
    results.push({ id: 'J', name: 'Customer Return Restores Historical Sale FIFO Layer Costs', passed: true, details: 'Partial return restored 2@600 + 1@900 = 2,100 (valuation 900 -> 3,000), ignoring master 5,000.' });

    // Remaining 1 unit sold on invoice (was from 900 lot) returned as DAMAGED_RETURN
    const valBeforeDmgRet = inventoryValuationService.getFifoCostValue(retProd.id, 'BR-001');
    const qtyBeforeDmgRet = inventoryStockService.getAvailableQuantity(retProd.id, 'BR-001');
    const dmgRet = salesReturnMockService.postReturn({
      invoiceId: saleInv.id,
      items: [{ productId: retProd.id, quantity: 1, condition: 'DAMAGED_RETURN' }],
      refundMethod: 'CASH',
      refundAccountId: 'ACC-001',
      reason: 'Broken pin on return',
      user: salesActor,
    });
    assert(inventoryStockService.getAvailableQuantity(retProd.id, 'BR-001') === qtyBeforeDmgRet, 'DAMAGED_RETURN must NOT increase sellable FIFO qty');
    assert(inventoryValuationService.getFifoCostValue(retProd.id, 'BR-001') === valBeforeDmgRet, 'DAMAGED_RETURN must NOT re-enter sellable FIFO valuation');
    assert(dmgRet.items[0].consumedLayers?.[0].unitCost === 900, 'DAMAGED_RETURN must preserve original historical slice cost (900)');
    results.push({ id: 'K', name: 'Customer Damaged Return Isolated from Sellable FIFO Layers', passed: true, details: 'DAMAGED_RETURN stayed out of sellable FIFO layers while tracking 900 original slice cost.' });
  } catch (err: any) {
    results.push({ id: 'J', name: 'Customer Return Restores Historical Sale FIFO Layer Costs', passed: false, details: err.message });
    results.push({ id: 'K', name: 'Customer Damaged Return Isolated from Sellable FIFO Layers', passed: false, details: err.message });
  }

  // TEST L: Supplier Return Reverses Originating Purchase Layer First
  try {
    const srProd = makeAccessoryProduct('FIFO Supplier Return Speaker', 1000, 1800);
    const purOld = purchaseMockService.postPurchase(
      {
        supplierId: supplier.id,
        supplierInvoiceNo: 'SUP-SR-OLD',
        purchaseDate: '2026-02-01T09:00:00.000Z',
        branchId: 'BR-001',
        paymentMode: 'CREDIT',
        paidAmount: 0,
        items: [{ id: 'pi-l-1', productId: srProd.id, productName: srProd.name, sku: srProd.sku, quantity: 5, unitCost: 1000, lineTotal: 5000 }],
      },
      adminActor
    );
    const purNew = purchaseMockService.postPurchase(
      {
        supplierId: supplier.id,
        supplierInvoiceNo: 'SUP-SR-NEW',
        purchaseDate: '2026-02-15T09:00:00.000Z',
        branchId: 'BR-001',
        paymentMode: 'CREDIT',
        paidAmount: 0,
        items: [{ id: 'pi-l-2', productId: srProd.id, productName: srProd.name, sku: srProd.sku, quantity: 5, unitCost: 1500, lineTotal: 7500 }],
      },
      adminActor
    );

    // Return 2 units against the NEWER purchase @ 1500 -> must reverse purNew's 1500 layer, NOT purOld's 1000!
    purchaseReturnMockService.postReturn(
      {
        purchaseId: purNew.id,
        reason: 'Defective batch returned',
        resolutionMode: 'SUPPLIER_CREDIT',
        items: [{ productId: srProd.id, quantity: 2, unitCost: 1500 }],
      },
      adminActor
    );

    const active = inventoryValuationService.getProductFifoLayers(srProd.id, 'BR-001', true);
    const oldLayer = active.find((l) => l.sourceId === purOld.purchaseNo)!;
    const newLayer = active.find((l) => l.sourceId === purNew.purchaseNo)!;
    assert(oldLayer.quantityRemaining === 5, `Older layer @1000 must stay untouched at 5 (got ${oldLayer.quantityRemaining})`);
    assert(newLayer.quantityRemaining === 3, `Targeted newer purchase layer @1500 must reverse 2 -> 3 remaining (got ${newLayer.quantityRemaining})`);
    assert(inventoryValuationService.getFifoCostValue(srProd.id, 'BR-001') === 5 * 1000 + 3 * 1500, 'Valuation must equal 9,500');

    results.push({ id: 'L', name: 'Supplier Return Reverses Originating Purchase Layer Cost First', passed: true, details: 'Returning 2 units on PUR-NEW deducted from @1,500 layer (not older @1,000), leaving 9,500.' });
  } catch (err: any) {
    results.push({ id: 'L', name: 'Supplier Return Reverses Originating Purchase Layer Cost First', passed: false, details: err.message });
  }

  // TEST M, N, O: Damage, Loss, and Adjustment In/Out FIFO behavior
  try {
    const adjProd = makeAccessoryProduct('FIFO Writeoff Powerbank', 2000, 3200);
    stockMovementMockService.postMovement({
      productId: adjProd.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 2,
      unitCostSnapshot: 2000,
      sourceType: 'PURCHASE',
      sourceReference: 'PUR-ADJ-1',
      userId: 'usr-superadmin',
      createdAt: '2026-02-01T10:00:00.000Z',
    });
    stockMovementMockService.postMovement({
      productId: adjProd.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 4,
      unitCostSnapshot: 2500,
      sourceType: 'PURCHASE',
      sourceReference: 'PUR-ADJ-2',
      userId: 'usr-superadmin',
      createdAt: '2026-02-05T10:00:00.000Z',
    });

    // Damage 1 -> consumes @2000
    const dmgMov = stockMovementMockService.postMovement({
      productId: adjProd.id,
      branchId: 'BR-001',
      movementType: 'DAMAGE_OUT',
      quantity: 1,
      unitCostSnapshot: 999, // intentionally wrong caller value; engine must enforce FIFO
      sourceType: 'DAMAGE',
      sourceReference: 'DMG-B2B-1',
      userId: 'usr-superadmin',
    });
    assert(dmgMov.totalCostSnapshot === 2000, `DAMAGE_OUT must record historical FIFO cost 2,000 (got ${dmgMov.totalCostSnapshot})`);
    results.push({ id: 'M', name: 'Damage Write-Off Uses Oldest FIFO Layer Cost', passed: true, details: 'DAMAGE_OUT wrote off 1 unit at FIFO cost 2,000.' });

    // Loss 2 -> consumes remaining 1@2000 + 1@2500 = 4,500
    const lossMov = stockMovementMockService.postMovement({
      productId: adjProd.id,
      branchId: 'BR-001',
      movementType: 'LOSS_OUT',
      quantity: 2,
      unitCostSnapshot: 0,
      sourceType: 'LOSS',
      sourceReference: 'LOSS-B2B-1',
      userId: 'usr-superadmin',
    });
    assert(lossMov.totalCostSnapshot === 4500, `LOSS_OUT (1@2000 + 1@2500) must equal 4,500 (got ${lossMov.totalCostSnapshot})`);
    results.push({ id: 'N', name: 'Loss Write-Off Consumes Multi-Layer FIFO Cost', passed: true, details: 'LOSS_OUT consumed 1@2000 + 1@2500 = 4,500 historical cost.' });

    // Adjustment Out 1 -> consumes @2500; Adjustment In 2 @ 2600 -> new FIFO layer
    const adjOut = stockMovementMockService.postMovement({
      productId: adjProd.id,
      branchId: 'BR-001',
      movementType: 'ADJUSTMENT_OUT',
      quantity: 1,
      unitCostSnapshot: 0,
      sourceType: 'STOCK_ADJUSTMENT',
      sourceReference: 'ADJ-OUT-1',
      userId: 'usr-superadmin',
    });
    assert(adjOut.totalCostSnapshot === 2500, `ADJUSTMENT_OUT must consume remaining @2,500 (got ${adjOut.totalCostSnapshot})`);

    stockMovementMockService.postMovement({
      productId: adjProd.id,
      branchId: 'BR-001',
      movementType: 'ADJUSTMENT_IN',
      quantity: 2,
      unitCostSnapshot: 2600,
      sourceType: 'STOCK_ADJUSTMENT',
      sourceReference: 'ADJ-IN-1',
      userId: 'usr-superadmin',
    });
    // Remaining should be 2@2500 + 2@2600 = 10,200
    assert(inventoryValuationService.getFifoCostValue(adjProd.id, 'BR-001') === 10200, 'Expected valuation 10,200 after ADJ_IN');
    results.push({ id: 'O', name: 'Adjustment Out Consumes FIFO & Adjustment In Adds Authorized Layer', passed: true, details: 'ADJ_OUT consumed @2,500; ADJ_IN added 2@2,600 (valuation 10,200).' });
  } catch (err: any) {
    results.push({ id: 'M', name: 'Damage Write-Off Uses Oldest FIFO Layer Cost', passed: false, details: err.message });
    results.push({ id: 'N', name: 'Loss Write-Off Consumes Multi-Layer FIFO Cost', passed: false, details: err.message });
    results.push({ id: 'O', name: 'Adjustment Out Consumes FIFO & Adjustment In Adds Authorized Layer', passed: false, details: err.message });
  }

  // TEST P & Q: Physical Count Non-Serialized Deficit & Surplus
  try {
    const cntProd = makeAccessoryProduct('FIFO Count Screen Guard', 300, 700);
    stockMovementMockService.postMovement({
      productId: cntProd.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 4,
      unitCostSnapshot: 300,
      sourceType: 'PURCHASE',
      sourceReference: 'PUR-CNT-1',
      userId: 'usr-superadmin',
      createdAt: '2026-02-01T10:00:00.000Z',
    });
    stockMovementMockService.postMovement({
      productId: cntProd.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 4,
      unitCostSnapshot: 450,
      sourceType: 'PURCHASE',
      sourceReference: 'PUR-CNT-2',
      userId: 'usr-superadmin',
      createdAt: '2026-02-05T10:00:00.000Z',
    });

    const deficitSession = physicalCountMockService.createSession('BR-001', 'Admin');
    physicalCountMockService.updateItemCount(deficitSession.id, cntProd.id, 3, '5 missing during audit'); // system=8 -> counted=3 (-5)
    physicalCountMockService.submitSession(deficitSession.id);
    physicalCountMockService.approveAndPostSession(deficitSession.id, 'Super Admin');

    // Deficit 5 consumes 4@300 + 1@450 -> remaining 3@450 = 1350
    assert(inventoryStockService.getAvailableQuantity(cntProd.id, 'BR-001') === 3, 'Remaining qty after count deficit must be 3');
    assert(inventoryValuationService.getFifoCostValue(cntProd.id, 'BR-001') === 1350, `Remaining FIFO value must be 1,350 (got ${inventoryValuationService.getFifoCostValue(cntProd.id, 'BR-001')})`);
    results.push({ id: 'P', name: 'Physical Count Non-Serialized Deficit Consumes FIFO', passed: true, details: 'Count deficit -5 consumed 4@300 + 1@450, leaving 3@450 = 1,350.' });

    const surplusSession = physicalCountMockService.createSession('BR-001', 'Admin');
    physicalCountMockService.updateItemCount(surplusSession.id, cntProd.id, 5, '2 extra found in back bin', {
      unitCostBasis: 425,
    });
    physicalCountMockService.submitSession(surplusSession.id);
    physicalCountMockService.approveAndPostSession(surplusSession.id, 'Super Admin');

    // Now 3@450 + 2@425 = 2,200
    assert(inventoryStockService.getAvailableQuantity(cntProd.id, 'BR-001') === 5, 'Qty after surplus must be 5');
    assert(inventoryValuationService.getFifoCostValue(cntProd.id, 'BR-001') === 2200, 'Valuation after surplus must be 2,200 (never sale price 700)');
    results.push({ id: 'Q', name: 'Physical Count Non-Serialized Surplus Uses Authorized Cost Basis', passed: true, details: 'Count surplus +2 created FIFO layer @ 425 (valuation 2,200).' });
  } catch (err: any) {
    results.push({ id: 'P', name: 'Physical Count Non-Serialized Deficit Consumes FIFO', passed: false, details: err.message });
    results.push({ id: 'Q', name: 'Physical Count Non-Serialized Surplus Uses Authorized Cost Basis', passed: false, details: err.message });
  }

  // TEST R, S, T: Branch Transfers (Non-Serialized Full + Partial Receipt Preserving Multi-Lot Costs & Dates)
  try {
    const trfProd = makeAccessoryProduct('FIFO Transfer Charger', 1000, 1900);
    stockMovementMockService.postMovement({
      productId: trfProd.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 5,
      unitCostSnapshot: 1000,
      sourceType: 'PURCHASE',
      sourceReference: 'PUR-TRF-A',
      userId: 'usr-superadmin',
      createdAt: '2026-01-10T09:00:00.000Z',
      originalAcquisitionDate: '2026-01-10T09:00:00.000Z',
    });
    stockMovementMockService.postMovement({
      productId: trfProd.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 5,
      unitCostSnapshot: 1200,
      sourceType: 'PURCHASE',
      sourceReference: 'PUR-TRF-B',
      userId: 'usr-superadmin',
      createdAt: '2026-01-20T09:00:00.000Z',
      originalAcquisitionDate: '2026-01-20T09:00:00.000Z',
    });

    const trf1 = branchStockTransferMockService.createTransfer(
      'BR-001',
      'BR-002',
      [{ productId: trfProd.id, quantity: 8 }],
      'Admin'
    );
    const br2QtyBeforeDispatch = inventoryStockService.getAvailableQuantity(trfProd.id, 'BR-002');
    branchStockTransferMockService.dispatchTransfer(trf1.id, 'Admin');

    assert(inventoryStockService.getAvailableQuantity(trfProd.id, 'BR-001') === 2, 'Source BR-001 must drop to 2 remaining on dispatch');
    assert(inventoryValuationService.getFifoCostValue(trfProd.id, 'BR-001') === 2400, 'Source BR-001 remaining value must be 2@1200 = 2,400');
    assert(inventoryStockService.getAvailableQuantity(trfProd.id, 'BR-002') === br2QtyBeforeDispatch, 'Destination BR-002 stock must NOT increase until receipt');
    assert(trf1.items[0].transferredLots?.length === 2, 'Transferred lots must record 5@1000 + 3@1200');
    results.push({ id: 'R', name: 'Branch Transfer Dispatch Consumes Source FIFO Lots (Destination Unchanged)', passed: true, details: 'Dispatched 8 (5@1000 + 3@1200); BR-001 dropped to 2@1200, BR-002 unchanged in transit.' });

    branchStockTransferMockService.receiveTransfer(trf1.id, [{ productId: trfProd.id, receivedQuantity: 8 }], 'BR2-Admin');
    const br2Layers = inventoryValuationService.getProductFifoLayers(trfProd.id, 'BR-002', true);
    assert(br2Layers.length === 2, `Destination BR-002 must have 2 distinct preserved FIFO layers (got ${br2Layers.length})`);
    assert(br2Layers[0].unitAcquisitionCost === 1000 && br2Layers[0].quantityRemaining === 5, 'First BR-002 layer must preserve 5 @ 1,000');
    assert(br2Layers[0].originalAcquisitionDate === '2026-01-10T09:00:00.000Z', 'First BR-002 layer must preserve Jan 10 originalAcquisitionDate');
    assert(br2Layers[1].unitAcquisitionCost === 1200 && br2Layers[1].quantityRemaining === 3, 'Second BR-002 layer must preserve 3 @ 1,200');
    assert(br2Layers[1].originalAcquisitionDate === '2026-01-20T09:00:00.000Z', 'Second BR-002 layer must preserve Jan 20 originalAcquisitionDate');
    assert(inventoryValuationService.getFifoCostValue(trfProd.id, 'BR-002') === 8600, 'BR-002 FIFO cost value must be 8,600');
    results.push({ id: 'S', name: 'Branch Transfer Receipt Preserves Multiple Lot Costs & Original Dates', passed: true, details: 'Received 8 in BR-002 preserving both 5@1000 (Jan 10) and 3@1200 (Jan 20).' });

    // Partial receipt test: transfer remaining 2 units from BR-001 -> BR-003 (only 1 received)
    const trfPartial = branchStockTransferMockService.createTransfer(
      'BR-001',
      'BR-003',
      [{ productId: trfProd.id, quantity: 2 }],
      'Admin'
    );
    branchStockTransferMockService.dispatchTransfer(trfPartial.id, 'Admin');
    branchStockTransferMockService.receiveTransfer(
      trfPartial.id,
      [{ productId: trfProd.id, receivedQuantity: 1, varianceReason: '1 unit damaged in transit' }],
      'BR3-Admin',
      'Transit shortage documented'
    );
    assert(trfPartial.status === 'PARTIALLY_RECEIVED', 'Partial receipt status must be PARTIALLY_RECEIVED');
    assert(inventoryStockService.getAvailableQuantity(trfProd.id, 'BR-003') === 1, 'BR-003 must receive exact 1 unit');
    assert(inventoryValuationService.getFifoCostValue(trfProd.id, 'BR-003') === 1200, 'BR-003 received 1 unit @ 1,200 exact transferred cost');
    results.push({ id: 'T', name: 'Partial Branch Transfer Receipt Preserves Cost & Shortage Audit', passed: true, details: 'Received 1 of 2 dispatched in BR-003 at exact 1,200 cost with PARTIALLY_RECEIVED variance state.' });
  } catch (err: any) {
    results.push({ id: 'R', name: 'Branch Transfer Dispatch Consumes Source FIFO Lots (Destination Unchanged)', passed: false, details: err.message });
    results.push({ id: 'S', name: 'Branch Transfer Receipt Preserves Multiple Lot Costs & Original Dates', passed: false, details: err.message });
    results.push({ id: 'T', name: 'Partial Branch Transfer Receipt Preserves Cost & Shortage Audit', passed: false, details: err.message });
  }

  // TEST U, V, W: Serialized / IMEI Exact Costing, Multi-Unit Same-SKU Purchase, Traceability & Supplier Return
  try {
    const phoneProd = makePhoneProduct('FIFO Test Galaxy S24', 42000, 52000);
    const purPhones = purchaseMockService.postPurchase(
      {
        supplierId: supplier.id,
        supplierInvoiceNo: 'SUP-IMEI-2B',
        purchaseDate: '2026-02-12T11:00:00.000Z',
        branchId: 'BR-001',
        paymentMode: 'CREDIT',
        paidAmount: 0,
        items: [
          {
            id: 'pi-u-1',
            productId: phoneProd.id,
            productName: phoneProd.name,
            sku: phoneProd.sku,
            quantity: 3,
            unitCost: 42000,
            lineTotal: 122000,
            devices: [
              { imei1: '351111111111001', condition: 'NEW', unitCost: 40000, intendedSalePrice: 52000 },
              { imei1: '351111111111002', condition: 'NEW', unitCost: 45000, intendedSalePrice: 55000 },
              { imei1: '351111111111003', condition: 'USED', grade: 'A', unitCost: 37000, intendedSalePrice: 46000 },
            ],
          },
        ],
      },
      adminActor
    );

    // FIFO layers MUST be 0 for IMEI product!
    assert(fifoLayerService.getLayers(undefined, phoneProd.id).length === 0, 'FIFO layers must NEVER exist for IMEI-tracked products');

    const dev1 = inventoryDeviceMockService.getDeviceByImei('351111111111001')!;
    const dev2 = inventoryDeviceMockService.getDeviceByImei('351111111111002')!;
    const dev3 = inventoryDeviceMockService.getDeviceByImei('351111111111003')!;
    assert(dev1.purchaseId === purPhones.id && Boolean(dev1.purchaseLineId) && Boolean(dev1.stockInMovementId), 'IMEI must retain purchaseId, purchaseLineId, stockInMovementId');

    // Valuation of 3 phones = 40,000 + 45,000 + 37,000 = 122,000
    assert(inventoryValuationService.getFifoCostValue(phoneProd.id, 'BR-001') === 122000, 'Serialized stock value must equal sum of exact device costs (122,000)');

    // Sell dev2 alone (the 45,000 phone) -> COGS must be exact 45,000 (not FIFO/avg!)
    const saleSinglePhone = salesMockService.postSale(
      {
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        items: [
          {
            id: 'u-1',
            productId: phoneProd.id,
            productName: phoneProd.name,
            sku: phoneProd.sku,
            quantity: 1,
            unitSalePrice: 55000,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 45000,
            deviceCostSnapshots: [45000],
            selectedDeviceIds: [dev2.id],
            imeis: [dev2.imei1],
            availableBranchStock: 3,
          },
        ],
        payments: makeCashPayment('ACC-001', 55000),
      },
      salesActor
    );
    assert(saleSinglePhone.totalCOGS === 45000, `Single IMEI sale COGS must be exact 45,000 (got ${saleSinglePhone.totalCOGS})`);
    assert(saleSinglePhone.lines[0].consumedLayers === undefined, 'Serialized invoice line must not attach FIFO consumedLayers');
    results.push({ id: 'U', name: 'Serialized IMEI Single-Device Exact Specific Costing', passed: true, details: 'Sold IMEI ...002 at exact 45,000 acquisition cost with 0 FIFO layers created.' });

    // Multi-device sale of remaining 2 (dev1 @40,000 + dev3 @37,000 = 77,000), wait: keep dev3 for W/X/Y tests -> clone separate phone for multi-IMEI V!
    const multiPhone = makePhoneProduct('FIFO Multi-IMEI Pixel', 30000, 40000);
    const purMulti = purchaseMockService.postPurchase(
      {
        supplierId: supplier.id,
        supplierInvoiceNo: 'SUP-IMEI-MULTI',
        purchaseDate: '2026-02-13T11:00:00.000Z',
        branchId: 'BR-001',
        paymentMode: 'CREDIT',
        paidAmount: 0,
        items: [
          {
            id: 'pi-v-1',
            productId: multiPhone.id,
            productName: multiPhone.name,
            sku: multiPhone.sku,
            quantity: 2,
            unitCost: 35000,
            lineTotal: 70000,
            devices: [
              { imei1: '352222222222001', condition: 'NEW', unitCost: 30000, intendedSalePrice: 40000 },
              { imei1: '352222222222002', condition: 'NEW', unitCost: 40000, intendedSalePrice: 48000 },
            ],
          },
        ],
      },
      adminActor
    );
    const md1 = inventoryDeviceMockService.getDeviceByImei('352222222222001')!;
    const md2 = inventoryDeviceMockService.getDeviceByImei('352222222222002')!;
    const saleMulti = salesMockService.postSale(
      {
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        items: [
          {
            id: 'v-1',
            productId: multiPhone.id,
            productName: multiPhone.name,
            sku: multiPhone.sku,
            quantity: 2,
            unitSalePrice: 44000,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 35000,
            deviceCostSnapshots: [30000, 40000],
            selectedDeviceIds: [md1.id, md2.id],
            imeis: [md1.imei1, md2.imei1],
            availableBranchStock: 2,
          },
        ],
        payments: makeCashPayment('ACC-001', 88000),
      },
      salesActor
    );
    assert(saleMulti.totalCOGS === 70000, `Multi-IMEI COGS must sum exact device costs (30k+40k=70k, got ${saleMulti.totalCOGS})`);
    assert(purMulti.items[0].devices?.length === 2, 'Purchase must hold both device records');
    results.push({ id: 'V', name: 'Multi-Device Same-SKU Batch & Sale Exact Sum Costing', passed: true, details: 'Batch IMEIs (30k + 40k) summed to exact 70,000 COGS without averaging.' });

    // W: Supplier return of dev3 (@ 37,000) sets RETURNED_TO_SUPPLIER & movement uses 37,000
    purchaseReturnMockService.postReturn(
      {
        purchaseId: purPhones.id,
        reason: 'Speaker defect DOA',
        resolutionMode: 'SUPPLIER_CREDIT',
        items: [{ productId: phoneProd.id, quantity: 1, unitCost: 37000, deviceIds: [dev3.id] }],
      },
      adminActor
    );
    const updatedDev3 = inventoryDeviceMockService.getDeviceById(dev3.id)!;
    assert(updatedDev3.stockStatus === 'RETURNED_TO_SUPPLIER', `Returned device must be RETURNED_TO_SUPPLIER (got ${updatedDev3.stockStatus})`);
    assert(inventoryValuationService.getFifoCostValue(phoneProd.id, 'BR-001') === 40000, 'Only dev1 (40,000) should remain in BR-001');
    results.push({ id: 'W', name: 'Serialized Purchase Traceability & Supplier Return Cost', passed: true, details: 'Purchase linked device metadata intact; supplier return updated dev3 to RETURNED_TO_SUPPLIER at 37k.' });
  } catch (err: any) {
    results.push({ id: 'U', name: 'Serialized IMEI Single-Device Exact Specific Costing', passed: false, details: err.message });
    results.push({ id: 'V', name: 'Multi-Device Same-SKU Batch & Sale Exact Sum Costing', passed: false, details: err.message });
    results.push({ id: 'W', name: 'Serialized Purchase Traceability & Supplier Return Cost', passed: false, details: err.message });
  }

  // TEST X & Y: Serialized Branch Transfer & Physical Count IMEI Reconciliation
  try {
    const dev1 = inventoryDeviceMockService.getDeviceByImei('351111111111001')!;
    const phoneProd = productMockService.getProductById(dev1.productId)!;

    // X: Transfer dev1 from BR-001 -> BR-002 preserving 40,000 exact cost
    const trfDev = branchStockTransferMockService.createTransfer(
      'BR-001',
      'BR-002',
      [{ productId: phoneProd.id, quantity: 1, deviceIds: [dev1.id] }],
      'Admin'
    );
    branchStockTransferMockService.dispatchTransfer(trfDev.id, 'Admin');
    assert(inventoryDeviceMockService.getDeviceById(dev1.id)!.stockStatus === 'IN_TRANSIT', 'Dispatched device must be IN_TRANSIT');
    branchStockTransferMockService.receiveTransfer(trfDev.id, [{ productId: phoneProd.id, receivedQuantity: 1, receivedDeviceIds: [dev1.id] }], 'BR2-Admin');

    const receivedDev = inventoryDeviceMockService.getDeviceById(dev1.id)!;
    assert(receivedDev.branchId === 'BR-002' && receivedDev.stockStatus === 'AVAILABLE', 'Received device must be AVAILABLE at BR-002');
    assert(receivedDev.purchaseCostSnapshot === 40000, 'Device purchaseCostSnapshot must remain exact 40,000');
    assert(inventoryValuationService.getFifoCostValue(phoneProd.id, 'BR-002') === 40000, 'BR-002 serialized valuation must equal 40,000');
    results.push({ id: 'X', name: 'Serialized IMEI Branch Transfer Preserves Exact Cost', passed: true, details: 'IMEI ...001 transferred BR-001 -> BR-002 preserving exact 40,000 acquisition cost.' });

    // Y: Physical Count Missing & Surplus IMEI reconciliation in BR-002
    const cntDevSession = physicalCountMockService.createSession('BR-002', 'BR2-Admin');
    physicalCountMockService.updateItemCount(cntDevSession.id, phoneProd.id, 0, 'IMEI missing on shelf', {
      missingDeviceIds: [dev1.id],
    });
    physicalCountMockService.submitSession(cntDevSession.id);
    physicalCountMockService.approveAndPostSession(cntDevSession.id, 'Super Admin');

    assert(inventoryDeviceMockService.getDeviceById(dev1.id)!.stockStatus === 'LOST', 'Missing IMEI in approved physical count must become LOST');
    assert(inventoryStockService.getAvailableQuantity(phoneProd.id, 'BR-002') === 0, 'BR-002 qty must drop to 0');

    // Found again in surplus count with explicit cost basis
    const cntFoundSession = physicalCountMockService.createSession('BR-002', 'BR2-Admin');
    physicalCountMockService.updateItemCount(cntFoundSession.id, phoneProd.id, 1, 'Found behind display counter', {
      unexpectedDeviceIds: [dev1.id],
      unexpectedDeviceCosts: { [dev1.id]: 40000 },
    });
    physicalCountMockService.submitSession(cntFoundSession.id);
    physicalCountMockService.approveAndPostSession(cntFoundSession.id, 'Super Admin');
    assert(inventoryDeviceMockService.getDeviceById(dev1.id)!.stockStatus === 'AVAILABLE', 'Found surplus IMEI must become AVAILABLE');
    assert(inventoryValuationService.getFifoCostValue(phoneProd.id, 'BR-002') === 40000, 'Restored IMEI valuation must equal explicit cost 40,000');
    results.push({ id: 'Y', name: 'Serialized Physical Count Missing & Unexpected IMEI Reconciliation', passed: true, details: 'Missing IMEI marked LOST then found IMEI restored AVAILABLE at explicit 40k cost.' });
  } catch (err: any) {
    results.push({ id: 'X', name: 'Serialized IMEI Branch Transfer Preserves Exact Cost', passed: false, details: err.message });
    results.push({ id: 'Y', name: 'Serialized Physical Count Missing & Unexpected IMEI Reconciliation', passed: false, details: err.message });
  }

  // TEST Z: System-Wide Accounting & Valuation Reconciliation Invariants
  try {
    const valServiceAny = inventoryValuationService as any;
    assert(valServiceAny.getMovingWeightedAverageCost === undefined, 'Moving WAC method must be retired from inventoryValuationService');
    assert(valServiceAny.getWeightedAverageCost === undefined, 'Weighted average alias must be retired from inventoryValuationService');

    const branches = ['BR-001', 'BR-002', 'BR-003'];
    const allProducts = productMockService.getProducts();
    for (const prod of allProducts) {
      for (const bId of branches) {
        const stockInfo = inventoryStockService.getProductStock(prod, bId);
        const movementQty = stockMovementMockService.calculateCurrentStock(prod.id, bId);

        if (prod.imeiTracking) {
          assert(fifoLayerService.getLayers(bId, prod.id).length === 0, `Serialized ${prod.sku} must have 0 FIFO layers in ${bId}`);
          const availDevs = inventoryDeviceMockService.getDevicesByProductAndBranch(prod.id, bId, true);
          const expectedCost = Math.round(availDevs.reduce((s, d) => s + d.purchaseCostSnapshot, 0) * 100) / 100;
          assert(stockInfo.availableQuantity === availDevs.length, `Serialized qty mismatch for ${prod.sku} in ${bId}`);
          assert(approxEqual(stockInfo.costValue, expectedCost), `Serialized valuation mismatch for ${prod.sku} in ${bId}`);
        } else {
          const fifoQty = fifoLayerService.getAvailableQuantity(prod.id, bId);
          const fifoVal = fifoLayerService.getBranchProductValuation(prod.id, bId).totalCostValue;
          assert(
            fifoQty === movementQty,
            `FIFO qty (${fifoQty}) must reconcile with movement ledger qty (${movementQty}) for ${prod.sku} in ${bId}`
          );
          assert(stockInfo.availableQuantity === Math.max(0, movementQty), `Stock qty mismatch for ${prod.sku} in ${bId}`);
          assert(approxEqual(stockInfo.costValue, fifoVal), `Stock valuation must match FIFO layer sum for ${prod.sku} in ${bId}`);
        }
      }
    }

    const summaryAll = inventoryValuationService.getValuationSummary('ALL');
    assert(summaryAll.totalCostValue > 0 && summaryAll.totalRetailValue > 0, 'Overall summary cost & retail totals must be positive');
    assert(summaryAll.totalCostValue !== summaryAll.totalRetailValue, 'Cost valuation and retail valuation must remain strictly separated');

    results.push({ id: 'Z', name: 'System-Wide FIFO & Exact IMEI Reconciliation Invariants + WAC Retired', passed: true, details: 'All (branch, product) pairs reconcile FIFO qty == movement qty, valuation matches exact layers/IMEIs, and Moving WAC is completely retired.' });
  } catch (err: any) {
    results.push({ id: 'Z', name: 'System-Wide FIFO & Exact IMEI Reconciliation Invariants + WAC Retired', passed: false, details: err.message });
  }

  // Print Summary
  let passedCount = 0;
  for (const r of results) {
    const icon = r.passed ? 'PASS' : 'FAIL';
    console.log(`[${icon}] Test ${r.id}: ${r.name}\n      ${r.details}`);
    if (r.passed) passedCount++;
  }

  console.log('\n-------------------------------------------------------------');
  console.log(`V2 BATCH 2B SUMMARY: ${passedCount}/${results.length} PASSED`);
  console.log('-------------------------------------------------------------\n');

  if (passedCount !== results.length) {
    process.exit(1);
  }
}

runTests();
