/**
 * Phase 3 — Batch G Inventory Integrity Completion Regression Suite
 * Pure in-memory mocked Prisma verification (ZERO real DB access, ZERO writes).
 * Covers: opening stock, adjustments IN/OUT, movement reversals, branch transfers
 * dispatch/receive, sale returns (serialized, duplicates, DAMAGED non-restock tag),
 * and cross-branch authorization.
 */

process.env.DATABASE_URL ||= 'postgresql://test:test@localhost:5432/test_only_never_connected';
process.env.JWT_SECRET ||= 'test-only-jwt-secret-key-minimum-32-chars-long';

import assert from 'node:assert/strict';
import { prisma } from '../config/prisma.js';
import { stockMovementService } from '../services/stockMovementService.js';
import { salesService } from '../services/salesService.js';
import type { AuthContext } from '../middleware/auth.js';

const adminA: AuthContext = {
  userId: 'u-admin-a',
  username: 'admin_a',
  fullName: 'Admin A',
  role: 'ADMIN',
  assignedBranchId: 'BR-A',
  permissions: [],
  sessionId: 's-1',
};
const adminB: AuthContext = {
  ...adminA,
  userId: 'u-admin-b',
  username: 'admin_b',
  assignedBranchId: 'BR-B',
};

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

async function expectErrorCode(fn: () => Promise<any>, code: string, status?: number) {
  let caught: any;
  try {
    await fn();
  } catch (err: any) {
    caught = err;
  }
  assert.ok(caught, `Expected error ${code}, but call succeeded`);
  assert.equal(caught.code, code, `Expected ${code}, got ${caught.code} (${caught.message})`);
  if (status !== undefined) {
    assert.equal(caught.statusCode, status, `Expected HTTP ${status}, got ${caught.statusCode}`);
  }
}

async function withMockedPrisma(
  overrides: {
    branch?: any;
    product?: any;
    stockTransfer?: any;
    tx?: any;
    consumeFifo?: any;
  },
  fn: () => Promise<void>
) {
  const orig = {
    branchFindUnique: prisma.branch.findUnique,
    productFindUnique: prisma.product.findUnique,
    transferFindUnique: prisma.stockTransfer.findUnique,
    tx: prisma.$transaction,
    consumeFifo: stockMovementService.consumeFifoLayersTx,
  };
  try {
    if (overrides.branch) (prisma.branch as any).findUnique = overrides.branch;
    if (overrides.product) (prisma.product as any).findUnique = overrides.product;
    if (overrides.stockTransfer) (prisma.stockTransfer as any).findUnique = overrides.stockTransfer;
    if (overrides.tx) (prisma as any).$transaction = async (cb: any) => cb(overrides.tx);
    if (overrides.consumeFifo) (stockMovementService as any).consumeFifoLayersTx = overrides.consumeFifo;
    await fn();
  } finally {
    prisma.branch.findUnique = orig.branchFindUnique;
    prisma.product.findUnique = orig.productFindUnique;
    prisma.stockTransfer.findUnique = orig.transferFindUnique;
    prisma.$transaction = orig.tx;
    stockMovementService.consumeFifoLayersTx = orig.consumeFifo;
  }
}

async function run() {
  console.log('=== PHASE 3 BATCH G INVENTORY INTEGRITY REGRESSION ===');

  await test('OPENING: rejects device payload on non-serialized product', async () => {
    const tx: any = {};
    await expectErrorCode(
      () =>
        stockMovementService.postOpeningStockTx(
          tx,
          adminA,
          { id: 'p-cab', imeiTracked: false, status: 'ACTIVE' },
          {
            branchId: 'BR-A',
            quantity: 1,
            unitCost: 100,
            reference: 'OPEN-1',
            devices: [{ imei1: '123456789012345' }],
          }
        ),
      'INVALID_IMEI_FOR_NON_SERIALIZED',
      400
    );
  });

  await test('ADJ_OUT: rejects non-serialized deviceIds & duplicate serialized deviceIds', async () => {
    const tx: any = {
      branchStock: { findUnique: async () => ({ quantity: 5 }) },
    };
    await expectErrorCode(
      () =>
        stockMovementService.postAdjustmentTx(
          tx,
          adminA,
          'BR-A',
          { id: 'p-cab', status: 'ACTIVE', imeiTracked: false, defaultPurchaseCost: 100 },
          {
            adjustmentType: 'ADJUSTMENT_OUT',
            quantity: 1,
            reason: 'Damaged',
            reference: 'ADJ-NS',
            deviceIds: ['dev-1'],
          }
        ),
      'INVALID_IMEI_FOR_NON_SERIALIZED',
      400
    );

    await expectErrorCode(
      () =>
        stockMovementService.postAdjustmentTx(
          tx,
          adminA,
          'BR-A',
          { id: 'p-phn', status: 'ACTIVE', imeiTracked: true, defaultPurchaseCost: 20000 },
          {
            adjustmentType: 'ADJUSTMENT_OUT',
            quantity: 2,
            reason: 'Damaged',
            reference: 'ADJ-DUP',
            deviceIds: ['dev-1', 'dev-1'],
          }
        ),
      'DUPLICATE_DEVICE_ID',
      400
    );
  });

  await test('ADJ_OUT: guards branchId/productId/AVAILABLE, rejects concurrent device race (409) & stock race (409)', async () => {
    const capturedDevWhere: any[] = [];
    const capturedStockWhere: any[] = [];
    await withMockedPrisma({ consumeFifo: async () => 20000 }, async () => {
      const txDevRace: any = {
        branchStock: { findUnique: async () => ({ quantity: 2 }), updateMany: async () => ({ count: 1 }) },
        inventoryDevice: {
          findMany: async () => [{ id: 'dev-1', imei1: '359900004288272' }],
          updateMany: async (args: any) => {
            capturedDevWhere.push(args.where);
            return { count: 0 };
          },
        },
      };
      await expectErrorCode(
        () =>
          stockMovementService.postAdjustmentTx(
            txDevRace,
            adminA,
            'BR-A',
            { id: 'p-phn', status: 'ACTIVE', imeiTracked: true, defaultPurchaseCost: 20000 },
            {
              adjustmentType: 'ADJUSTMENT_OUT',
              quantity: 1,
              reason: 'Damaged',
              reference: 'ADJ-RACE-DEV',
              deviceIds: ['dev-1'],
            }
          ),
        'DEVICE_UNAVAILABLE',
        409
      );
      assert.deepEqual(capturedDevWhere[0], {
        id: { in: ['dev-1'] },
        branchId: 'BR-A',
        productId: 'p-phn',
        stockStatus: 'AVAILABLE',
      });

      const txStockRace: any = {
        branchStock: {
          findUnique: async () => ({ quantity: 2 }),
          updateMany: async (args: any) => {
            capturedStockWhere.push(args.where);
            return { count: 0 };
          },
        },
        inventoryDevice: {
          findMany: async () => [{ id: 'dev-1', imei1: '359900004288272' }],
          updateMany: async () => ({ count: 1 }),
        },
      };
      await expectErrorCode(
        () =>
          stockMovementService.postAdjustmentTx(
            txStockRace,
            adminA,
            'BR-A',
            { id: 'p-phn', status: 'ACTIVE', imeiTracked: true, defaultPurchaseCost: 20000 },
            {
              adjustmentType: 'ADJUSTMENT_OUT',
              quantity: 1,
              reason: 'Damaged',
              reference: 'ADJ-RACE-STK',
              deviceIds: ['dev-1'],
            }
          ),
        'INSUFFICIENT_STOCK',
        409
      );
      assert.deepEqual(capturedStockWhere[0], {
        branchId: 'BR-A',
        productId: 'p-phn',
        quantity: { gte: 1 },
      });
    });
  });

  await test('ADJ_OUT: preserves [IMEI: ...] suffix on long reason and logs affectedDeviceIds', async () => {
    let savedMovement: any = null;
    let savedAudit: any = null;
    await withMockedPrisma({ consumeFifo: async () => 20000 }, async () => {
      const tx: any = {
        branchStock: { findUnique: async () => ({ quantity: 1 }), updateMany: async () => ({ count: 1 }) },
        inventoryDevice: {
          findMany: async () => [{ id: 'dev-1', imei1: '359900004288272' }],
          updateMany: async () => ({ count: 1 }),
        },
        stockMovement: { create: async (args: any) => (savedMovement = { id: 'm-1', ...args.data }) },
        auditLog: { create: async (args: any) => (savedAudit = args.data) },
      };
      await stockMovementService.postAdjustmentTx(
        tx,
        adminA,
        'BR-A',
        { id: 'p-phn', status: 'ACTIVE', imeiTracked: true, defaultPurchaseCost: 20000 },
        {
          adjustmentType: 'ADJUSTMENT_OUT',
          quantity: 1,
          reason: 'X'.repeat(250),
          reference: 'ADJ-LONG',
          deviceIds: ['dev-1'],
        }
      );
    });
    assert.ok(savedMovement.reason.endsWith('[IMEI: 359900004288272]'), 'IMEI tag must not be truncated');
    assert.ok(savedMovement.reason.length <= 255, 'reason stays <= 255 chars');
    assert.deepEqual(savedAudit.details.affectedDeviceIds, ['dev-1']);
  });

  await test('ADJ_IN: rejects devices on non-serialized product', async () => {
    const tx: any = { branchStock: { findUnique: async () => ({ quantity: 0 }) } };
    await expectErrorCode(
      () =>
        stockMovementService.postAdjustmentTx(
          tx,
          adminA,
          'BR-A',
          { id: 'p-cab', status: 'ACTIVE', imeiTracked: false, defaultPurchaseCost: 100 },
          {
            adjustmentType: 'ADJUSTMENT_IN',
            quantity: 1,
            reason: 'Found',
            reference: 'ADJ-IN-NS',
            devices: [{ imei1: '123456789012345' }],
          }
        ),
      'INVALID_IMEI_FOR_NON_SERIALIZED',
      400
    );
  });

  await test('REVERSE: serialized ADJUSTMENT_OUT fails cleanly if IMEIs missing or device not DAMAGED; restores cleanly when valid', async () => {
    const baseOrig = {
      id: 'm-out',
      branchId: 'BR-A',
      productId: 'p-phn',
      movementType: 'ADJUSTMENT_OUT',
      quantity: 1,
      unitCost: 20000,
      totalCost: 20000,
      sourceReference: 'ADJ-IMEI-428827',
      reversalOfId: null,
    };

    // Missing IMEI reference (mirrors ADJ-IMEI-428827)
    await withMockedPrisma(
      {
        tx: {
          stockMovement: { findUnique: async (a: any) => (a.where.id ? { ...baseOrig, reason: 'No IMEI tag' } : null) },
          product: { findUnique: async () => ({ id: 'p-phn', imeiTracked: true }) },
        },
      },
      async () => {
        await expectErrorCode(() => stockMovementService.reverseMovement(adminA, 'm-out', 'Undo'), 'DEVICE_UNAVAILABLE', 409);
      }
    );

    // Device no longer DAMAGED
    await withMockedPrisma(
      {
        tx: {
          stockMovement: { findUnique: async (a: any) => (a.where.id ? { ...baseOrig, reason: 'Damaged [IMEI: 359900004288272]' } : null) },
          product: { findUnique: async () => ({ id: 'p-phn', imeiTracked: true }) },
          inventoryDevice: { updateMany: async () => ({ count: 0 }) },
        },
      },
      async () => {
        await expectErrorCode(() => stockMovementService.reverseMovement(adminA, 'm-out', 'Undo'), 'DEVICE_UNAVAILABLE', 409);
      }
    );

    // Valid restore
    let restoredWhere: any = null;
    await withMockedPrisma(
      {
        tx: {
          stockMovement: {
            findUnique: async (a: any) => (a.where.id ? { ...baseOrig, reason: 'Damaged [IMEI: 359900004288272]' } : null),
            create: async (a: any) => ({ id: 'm-rev', ...a.data }),
          },
          product: { findUnique: async () => ({ id: 'p-phn', imeiTracked: true }) },
          inventoryDevice: {
            updateMany: async (a: any) => {
              restoredWhere = a.where;
              return { count: 1 };
            },
          },
          fifoCostLayer: { create: async () => ({}) },
          branchStock: { upsert: async () => ({}) },
          auditLog: { create: async () => ({}) },
        },
      },
      async () => {
        const rev: any = await stockMovementService.reverseMovement(adminA, 'm-out', 'Found intact');
        assert.equal(rev.movementType, 'ADJUSTMENT_IN');
      }
    );
    assert.deepEqual(restoredWhere, {
      branchId: 'BR-A',
      productId: 'p-phn',
      imei1: { in: ['359900004288272'] },
      stockStatus: 'DAMAGED',
    });
  });

  await test('REVERSE: OPENING_IN / ADJUSTMENT_IN enforces branchId/productId/AVAILABLE and atomic stock decrement', async () => {
    const origIn = {
      id: 'm-in',
      branchId: 'BR-A',
      productId: 'p-phn',
      movementType: 'ADJUSTMENT_IN',
      quantity: 1,
      unitCost: 20000,
      totalCost: 20000,
      sourceReference: 'ADJ-IN-1',
      reversalOfId: null,
    };
    let capturedWhere: any = null;
    await withMockedPrisma(
      {
        consumeFifo: async () => 20000,
        tx: {
          stockMovement: { findUnique: async (a: any) => (a.where.id ? origIn : null) },
          product: { findUnique: async () => ({ id: 'p-phn', imeiTracked: true }) },
          branchStock: { findUnique: async () => ({ quantity: 1 }), updateMany: async () => ({ count: 1 }) },
          inventoryDevice: {
            findMany: async () => [{ id: 'dev-1' }],
            updateMany: async (a: any) => {
              capturedWhere = a.where;
              return { count: 0 };
            },
          },
        },
      },
      async () => {
        await expectErrorCode(() => stockMovementService.reverseMovement(adminA, 'm-in', 'Undo'), 'DEVICE_UNAVAILABLE', 409);
      }
    );
    assert.deepEqual(capturedWhere, {
      id: { in: ['dev-1'] },
      branchId: 'BR-A',
      productId: 'p-phn',
      stockStatus: 'AVAILABLE',
    });
  });

  await test('TRANSFER DISPATCH: enforces duplicate check, non-serialized check, branch isolation & AVAILABLE guard', async () => {
    // Cross-branch Admin B cannot dispatch from BR-A
    await expectErrorCode(
      () =>
        stockMovementService.dispatchTransfer(adminB, {
          fromBranchId: 'BR-A',
          toBranchId: 'BR-B',
          productId: 'p-phn',
          quantity: 1,
          reference: 'TRF-XB',
          deviceIds: ['dev-1'],
        }),
      'CROSS_BRANCH_FORBIDDEN',
      403
    );

    await withMockedPrisma(
      {
        branch: async ({ where }: any) => ({ id: where.id, status: 'ACTIVE' }),
        stockTransfer: async () => null,
        product: async () => ({ id: 'p-phn', imeiTracked: true, status: 'ACTIVE' }),
        tx: { branchStock: { findUnique: async () => ({ quantity: 2 }) } },
      },
      async () => {
        await expectErrorCode(
          () =>
            stockMovementService.dispatchTransfer(adminA, {
              fromBranchId: 'BR-A',
              toBranchId: 'BR-B',
              productId: 'p-phn',
              quantity: 2,
              reference: 'TRF-DUP',
              deviceIds: ['dev-1', 'dev-1'],
            }),
          'DUPLICATE_DEVICE_ID',
          400
        );
      }
    );

    let capturedDevWhere: any = null;
    await withMockedPrisma(
      {
        branch: async ({ where }: any) => ({ id: where.id, status: 'ACTIVE' }),
        stockTransfer: async () => null,
        product: async () => ({ id: 'p-phn', imeiTracked: true, status: 'ACTIVE' }),
        consumeFifo: async () => 20000,
        tx: {
          branchStock: { findUnique: async () => ({ quantity: 2 }), updateMany: async () => ({ count: 1 }) },
          inventoryDevice: {
            findMany: async () => [{ id: 'dev-1' }],
            updateMany: async (a: any) => {
              capturedDevWhere = a.where;
              return { count: 0 };
            },
          },
        },
      },
      async () => {
        await expectErrorCode(
          () =>
            stockMovementService.dispatchTransfer(adminA, {
              fromBranchId: 'BR-A',
              toBranchId: 'BR-B',
              productId: 'p-phn',
              quantity: 1,
              reference: 'TRF-RACE',
              deviceIds: ['dev-1'],
            }),
          'DEVICE_UNAVAILABLE',
          409
        );
      }
    );
    assert.deepEqual(capturedDevWhere, {
      id: { in: ['dev-1'] },
      branchId: 'BR-A',
      productId: 'p-phn',
      stockStatus: 'AVAILABLE',
    });

    await withMockedPrisma(
      {
        branch: async ({ where }: any) => ({ id: where.id, status: 'ACTIVE' }),
        stockTransfer: async () => null,
        product: async () => ({ id: 'p-cab', imeiTracked: false, status: 'ACTIVE' }),
        tx: { branchStock: { findUnique: async () => ({ quantity: 2 }) } },
      },
      async () => {
        await expectErrorCode(
          () =>
            stockMovementService.dispatchTransfer(adminA, {
              fromBranchId: 'BR-A',
              toBranchId: 'BR-B',
              productId: 'p-cab',
              quantity: 1,
              reference: 'TRF-NS',
              deviceIds: ['dev-1'],
            }),
          'INVALID_IMEI_FOR_NON_SERIALIZED',
          400
        );
      }
    );
  });

  await test('TRANSFER RECEIVE: enforces branch auth, exact deviceIds, IN_TRANSIT source guard & transitions to AVAILABLE', async () => {
    const transfer = {
      id: 'trf-1',
      reference: 'TRF-1',
      fromBranchId: 'BR-A',
      toBranchId: 'BR-B',
      productId: 'p-phn',
      quantity: 1,
      unitCost: 20000,
      deviceIds: ['dev-1'],
      status: 'DISPATCHED',
    };

    // Wrong branch cannot receive
    await withMockedPrisma(
      { tx: { stockTransfer: { findUnique: async () => transfer } } },
      async () => {
        await expectErrorCode(() => stockMovementService.receiveTransfer(adminA, 'trf-1'), 'CROSS_BRANCH_FORBIDDEN', 403);
      }
    );

    // Missing deviceIds on serialized transfer
    await withMockedPrisma(
      {
        tx: {
          stockTransfer: { findUnique: async () => ({ ...transfer, deviceIds: [] }), updateMany: async () => ({ count: 1 }) },
          product: { findUnique: async () => ({ id: 'p-phn', imeiTracked: true }) },
        },
      },
      async () => {
        await expectErrorCode(() => stockMovementService.receiveTransfer(adminB, 'trf-1'), 'IMEI_COUNT_MISMATCH', 409);
      }
    );

    // Device not IN_TRANSIT in source branch
    let capturedWhere: any = null;
    await withMockedPrisma(
      {
        tx: {
          stockTransfer: { findUnique: async () => transfer, updateMany: async () => ({ count: 1 }) },
          product: { findUnique: async () => ({ id: 'p-phn', imeiTracked: true }) },
          inventoryDevice: {
            updateMany: async (a: any) => {
              capturedWhere = a.where;
              return { count: 0 };
            },
          },
        },
      },
      async () => {
        await expectErrorCode(() => stockMovementService.receiveTransfer(adminB, 'trf-1'), 'DEVICE_UNAVAILABLE', 409);
      }
    );
    assert.deepEqual(capturedWhere, {
      id: { in: ['dev-1'] },
      branchId: 'BR-A',
      productId: 'p-phn',
      stockStatus: 'IN_TRANSIT',
    });

    // Valid receipt
    let capturedData: any = null;
    await withMockedPrisma(
      {
        tx: {
          stockTransfer: {
            findUnique: async () => transfer,
            updateMany: async () => ({ count: 1 }),
          },
          product: { findUnique: async () => ({ id: 'p-phn', imeiTracked: true }) },
          inventoryDevice: {
            updateMany: async (a: any) => {
              capturedData = a.data;
              return { count: 1 };
            },
          },
          fifoCostLayer: { create: async () => ({}) },
          branchStock: { upsert: async () => ({}) },
          stockMovement: { create: async () => ({}) },
          auditLog: { create: async () => ({}) },
        },
      },
      async () => {
        await stockMovementService.receiveTransfer(adminB, 'trf-1');
      }
    );
    assert.deepEqual(capturedData, { branchId: 'BR-B', stockStatus: 'AVAILABLE' });
  });

  await test('SALE RETURN: DAMAGED non-serialized skips BranchStock & FIFO and tags movement reason [DAMAGED - NOT RESTOCKED]', async () => {
    const origBranch = prisma.branch.findUnique;
    const origTx = prisma.$transaction;
    let fifoCreated = 0;
    let stockUpserted = 0;
    let savedMovement: any = null;
    const saleObj = {
      id: 'sale-1',
      invoiceNo: 'INV-1',
      branchId: 'BR-A',
      status: 'POSTED',
      customerId: null,
      grandTotal: 200,
      netSales: 200,
      taxAmount: 0,
      paidAmount: 200,
      outstandingAmount: 0,
      lines: [
        {
          id: 'sl-1',
          productId: 'p-cab',
          quantity: 1,
          unitPrice: 200,
          lineTotal: 200,
          cogsTotal: 100,
          deviceIds: [],
          product: { id: 'p-cab', name: 'Cable', imeiTracked: false },
        },
      ],
      returns: [],
    };
    try {
      (prisma.branch as any).findUnique = async () => ({ id: 'BR-A', status: 'ACTIVE' });
      (prisma as any).$transaction = async (cb: any) =>
        cb({
          $queryRaw: async () => [],
          saleReturn: { findUnique: async () => null, create: async (a: any) => ({ id: 'sr-1', ...a.data, lines: [] }) },
          sale: { findUnique: async () => saleObj },
          fifoCostLayer: { create: async () => (fifoCreated += 1) },
          branchStock: { upsert: async () => (stockUpserted += 1) },
          stockMovement: { create: async (a: any) => (savedMovement = a.data) },
          auditLog: { create: async () => ({}) },
        });

      await salesService.postSaleReturn(adminA, {
        saleId: 'sale-1',
        branchId: 'BR-A',
        refundAmount: 0,
        reason: 'Broken pin',
        lines: [{ productId: 'p-cab', quantity: 1, condition: 'DAMAGED' }],
      });
    } finally {
      prisma.branch.findUnique = origBranch;
      prisma.$transaction = origTx;
    }
    assert.equal(fifoCreated, 0, 'DAMAGED return must not create sellable FIFO layer');
    assert.equal(stockUpserted, 0, 'DAMAGED return must not increment sellable BranchStock');
    assert.equal(savedMovement.movementType, 'SALES_RETURN_IN');
    assert.equal(savedMovement.reason, '[DAMAGED - NOT RESTOCKED] Broken pin');
  });

  await test('SALE RETURN: rejects non-serialized deviceIds and cross-line duplicate deviceIds', async () => {
    const origBranch = prisma.branch.findUnique;
    const origTx = prisma.$transaction;
    try {
      (prisma.branch as any).findUnique = async () => ({ id: 'BR-A', status: 'ACTIVE' });
      (prisma as any).$transaction = async (cb: any) =>
        cb({
          $queryRaw: async () => [],
          saleReturn: { findUnique: async () => null },
          sale: {
            findUnique: async () => ({
              id: 'sale-2',
              invoiceNo: 'INV-2',
              branchId: 'BR-A',
              status: 'POSTED',
              netSales: 200,
              taxAmount: 0,
              paidAmount: 200,
              outstandingAmount: 0,
              lines: [
                { id: 'sl-1', productId: 'p-cab', quantity: 1, unitPrice: 200, lineTotal: 200, cogsTotal: 100, deviceIds: [], product: { id: 'p-cab', name: 'Cable', imeiTracked: false } },
              ],
              returns: [],
            }),
          },
        });

      await expectErrorCode(
        () =>
          salesService.postSaleReturn(adminA, {
            saleId: 'sale-2',
            branchId: 'BR-A',
            refundAmount: 0,
            reason: 'Wrong dev',
            lines: [{ productId: 'p-cab', quantity: 1, condition: 'RESALABLE', deviceIds: ['dev-1'] }],
          }),
        'INVALID_IMEI_FOR_NON_SERIALIZED',
        400
      );

      (prisma as any).$transaction = async (cb: any) =>
        cb({
          $queryRaw: async () => [],
          saleReturn: { findUnique: async () => null },
          sale: {
            findUnique: async () => ({
              id: 'sale-3',
              invoiceNo: 'INV-3',
              branchId: 'BR-A',
              status: 'POSTED',
              netSales: 50000,
              taxAmount: 0,
              paidAmount: 50000,
              outstandingAmount: 0,
              lines: [
                { id: 'sl-1', productId: 'p-phn', quantity: 2, unitPrice: 25000, lineTotal: 50000, cogsTotal: 40000, deviceIds: ['dev-1', 'dev-2'], product: { id: 'p-phn', name: 'Phone', imeiTracked: true } },
              ],
              returns: [],
            }),
          },
          inventoryDevice: {
            findMany: async () => [{ id: 'dev-1' }],
            updateMany: async () => ({ count: 1 }),
          },
          fifoCostLayer: { create: async () => ({}) },
          branchStock: { upsert: async () => ({}) },
          stockMovement: { create: async () => ({}) },
        });

      await expectErrorCode(
        () =>
          salesService.postSaleReturn(adminA, {
            saleId: 'sale-3',
            branchId: 'BR-A',
            refundAmount: 0,
            reason: 'Dup dev',
            lines: [
              { productId: 'p-phn', quantity: 1, condition: 'RESALABLE', deviceIds: ['dev-1'] },
              { productId: 'p-phn', quantity: 1, condition: 'RESALABLE', deviceIds: ['dev-1'] },
            ],
          }),
        'DUPLICATE_IMEI',
        400
      );
    } finally {
      prisma.branch.findUnique = origBranch;
      prisma.$transaction = origTx;
    }
  });

  console.log(`=== PASSED: ${passed}/${passed} ===`);
}

run().catch((err) => {
  console.error('BATCH G TEST FAILED:', err);
  process.exit(1);
});
