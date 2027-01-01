/**
 * Phase 3 — Batch F Critical Inventory Integrity & Security Regression Suite
 * Pure in-memory mocked Prisma + middleware verification (ZERO real DB access, ZERO writes).
 */

process.env.DATABASE_URL ||= 'postgresql://test:test@localhost:5432/test_only_never_connected';
process.env.JWT_SECRET ||= 'test-only-jwt-secret-key-minimum-32-chars-long';

import assert from 'node:assert/strict';
import { prisma } from '../config/prisma.js';
import { purchaseService } from '../services/purchaseService.js';
import { salesService } from '../services/salesService.js';
import { stockMovementService } from '../services/stockMovementService.js';
import { easyLoadAdminService } from '../services/easyLoadAdminService.js';
import { reportService } from '../services/reportService.js';
import { reportCenterService } from '../services/reportCenterService.js';
import { reportRouter } from '../routes/reports.js';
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
const adminRestricted: AuthContext = {
  ...adminA,
  userId: 'u-admin-r',
  permissions: ['VIEW_SALES'],
};
const adminNoBranch: AuthContext = {
  ...adminA,
  userId: 'u-admin-nb',
  assignedBranchId: null,
};
const salesA: AuthContext = {
  userId: 'u-sales-a',
  username: 'sales_a',
  fullName: 'Sales A',
  role: 'SALES',
  assignedBranchId: 'BR-A',
  permissions: [],
  sessionId: 's-2',
};
const salesNoBranch: AuthContext = {
  ...salesA,
  userId: 'u-sales-nb',
  assignedBranchId: null,
};
const superAdmin: AuthContext = {
  userId: 'u-sa',
  username: 'sa',
  fullName: 'Super Admin',
  role: 'SUPER_ADMIN',
  assignedBranchId: null,
  permissions: [],
  sessionId: 's-3',
};

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

async function expectErrorCode(fn: () => Promise<any>, expectedCode: string, expectedStatus?: number) {
  let caught: any;
  try {
    await fn();
  } catch (err: any) {
    caught = err;
  }
  assert.ok(caught, `Expected error ${expectedCode}, but call succeeded`);
  assert.equal(caught.code, expectedCode, `Expected code ${expectedCode}, got ${caught.code} (${caught.message})`);
  if (expectedStatus !== undefined) {
    assert.equal(caught.statusCode, expectedStatus, `Expected HTTP ${expectedStatus}, got ${caught.statusCode}`);
  }
}

function invokeMiddlewareChain(routePath: string, auth: AuthContext | undefined) {
  const layer = (reportRouter as any).stack.find((l: any) => l.route?.path === routePath && l.route.methods.get);
  assert.ok(layer, `GET ${routePath} route not found on reportRouter`);
  const handlers: any[] = layer.route.stack.map((s: any) => s.handle);
  // Stop right before validateQuery / controller (execute only requireRole / requireAnyPermission guards)
  const req: any = { auth, query: {}, headers: {} };
  const res: any = {};
  for (const h of handlers) {
    if (h.name === 'validateQuery' || h.name.startsWith('get')) break;
    let nextErr: any = undefined;
    let called = false;
    h(req, res, (err?: any) => {
      called = true;
      nextErr = err;
    });
    if (!called) break;
    if (nextErr) return { allowed: false, err: nextErr };
  }
  return { allowed: true };
}

async function withMockedPrisma(overrides: {
  branch?: any;
  purchaseReturn?: any;
  tx?: any;
  easyLoadVendor?: any;
  easyLoadVendorLedgerEntry?: any;
  sale?: any;
  shift?: any;
  consumeFifo?: any;
  consumeFromSource?: any;
}, fn: () => Promise<void>) {
  const orig = {
    branchFindUnique: prisma.branch.findUnique,
    pretFindUnique: prisma.purchaseReturn.findUnique,
    tx: prisma.$transaction,
    vendorFindMany: prisma.easyLoadVendor.findMany,
    vendorLedgerFindMany: prisma.easyLoadVendorLedgerEntry.findMany,
    saleFindUnique: prisma.sale.findUnique,
    shiftFindFirst: prisma.shift.findFirst,
    shiftFindUnique: prisma.shift.findUnique,
    consumeFifo: stockMovementService.consumeFifoLayersTx,
    consumeFromSource: stockMovementService.consumeFifoFromSourceTx,
  };
  try {
    if (overrides.branch) (prisma.branch as any).findUnique = overrides.branch;
    if (overrides.purchaseReturn) (prisma.purchaseReturn as any).findUnique = overrides.purchaseReturn;
    if (overrides.tx) (prisma as any).$transaction = async (cb: any) => cb(overrides.tx);
    if (overrides.easyLoadVendor) (prisma.easyLoadVendor as any).findMany = overrides.easyLoadVendor;
    if (overrides.easyLoadVendorLedgerEntry) (prisma.easyLoadVendorLedgerEntry as any).findMany = overrides.easyLoadVendorLedgerEntry;
    if (overrides.sale) (prisma.sale as any).findUnique = overrides.sale;
    if (overrides.shift) {
      (prisma.shift as any).findFirst = overrides.shift;
      (prisma.shift as any).findUnique = overrides.shift;
    }
    if (overrides.consumeFifo) (stockMovementService as any).consumeFifoLayersTx = overrides.consumeFifo;
    if (overrides.consumeFromSource) (stockMovementService as any).consumeFifoFromSourceTx = overrides.consumeFromSource;
    await fn();
  } finally {
    prisma.branch.findUnique = orig.branchFindUnique;
    prisma.purchaseReturn.findUnique = orig.pretFindUnique;
    prisma.$transaction = orig.tx;
    prisma.easyLoadVendor.findMany = orig.vendorFindMany;
    prisma.easyLoadVendorLedgerEntry.findMany = orig.vendorLedgerFindMany;
    prisma.sale.findUnique = orig.saleFindUnique;
    prisma.shift.findFirst = orig.shiftFindFirst;
    prisma.shift.findUnique = orig.shiftFindUnique;
    stockMovementService.consumeFifoLayersTx = orig.consumeFifo;
    stockMovementService.consumeFifoFromSourceTx = orig.consumeFromSource;
  }
}

function makeBasePurchaseReturnTx(opts: {
  purchaseBranchId?: string;
  imeiTracked?: boolean;
  devicesFound?: any[];
  updateManyCount?: number;
  capturedUpdateWhere?: any[];
  capturedUpdateData?: any[];
}) {
  const devices = opts.devicesFound ?? [
    { id: 'dev-1', imei1: '358811008810041', productId: 'prod-phn', branchId: 'BR-A', stockStatus: 'AVAILABLE', acquisitionCost: 18000, sourceReference: 'PUR-1' },
  ];
  return {
    $queryRaw: async () => [],
    purchase: {
      findUnique: async () => ({
        id: 'pur-1',
        purchaseNo: 'PUR-1',
        supplierId: 'sup-1',
        branchId: opts.purchaseBranchId ?? 'BR-A',
        lines: [{ productId: 'prod-phn', quantity: 2, unitCost: 18000, deviceIds: ['dev-1', 'dev-2'] }],
        returns: [],
      }),
    },
    product: {
      findUnique: async () => ({ id: 'prod-phn', name: 'PHN-0001', imeiTracked: opts.imeiTracked ?? true, status: 'ACTIVE' }),
    },
    branchStock: {
      findUnique: async () => ({ quantity: 2 }),
      update: async () => ({ quantity: 1 }),
    },
    inventoryDevice: {
      findMany: async () => devices,
      updateMany: async (args: any) => {
        opts.capturedUpdateWhere?.push(args.where);
        opts.capturedUpdateData?.push(args.data);
        return { count: opts.updateManyCount ?? devices.length };
      },
    },
    supplierLedgerEntry: {
      findMany: async () => [],
      aggregate: async () => ({ _sum: { credit: 18000, debit: 0 } }),
      create: async () => ({}),
    },
    stockMovement: { create: async () => ({}) },
    purchaseReturn: {
      create: async (args: any) => ({ id: 'pret-1', ...args.data }),
    },
    auditLog: { create: async () => ({}) },
  };
}

function makeBaseSaleTx(opts: {
  imeiTracked?: boolean;
  devicesFound?: any[];
  updateManyCount?: number;
  capturedUpdateWhere?: any[];
}) {
  return {
    paymentAccount: {
      findUnique: async () => ({ id: 'acc-cash', name: 'Cash Till', type: 'PHYSICAL_CASH', branchId: 'BR-A', status: 'ACTIVE', isManagementVault: false, assignedUserIds: ['u-sales-a'] }),
    },
    product: {
      findUnique: async () => ({ id: 'prod-phn', name: 'PHN-0001', imeiTracked: opts.imeiTracked ?? true, status: 'ACTIVE' }),
    },
    branchStock: {
      findUnique: async () => ({ quantity: 2 }),
      updateMany: async () => ({ count: 1 }),
    },
    inventoryDevice: {
      findMany: async (args: any) => {
        // Verify product/branch/AVAILABLE filters are always passed on findMany
        assert.equal(args.where.branchId, 'BR-A');
        assert.equal(args.where.productId, 'prod-phn');
        assert.equal(args.where.stockStatus, 'AVAILABLE');
        return opts.devicesFound ?? [];
      },
      updateMany: async (args: any) => {
        opts.capturedUpdateWhere?.push(args.where);
        return { count: opts.updateManyCount ?? 1 };
      },
    },
    stockMovement: { create: async () => ({}) },
    sale: { create: async (args: any) => ({ id: 'sale-1', ...args.data, lines: [], payments: [], returns: [] }) },
    auditLog: { create: async () => ({}) },
    accountLedgerEntry: { create: async () => ({}) },
    customerLedgerEntry: { create: async () => ({}) },
    $queryRaw: async () => [],
  };
}

async function run() {
  console.log('=== PHASE 3 BATCH F INTEGRITY & SECURITY REGRESSION ===');

  // --- 1. PURCHASE RETURN SERIALIZED INTEGRITY ---
  await test('PUR-RET: rejects omitted deviceIds on IMEI-tracked return', async () => {
    await withMockedPrisma({
      branch: async () => ({ id: 'BR-A', status: 'ACTIVE' }),
      tx: makeBasePurchaseReturnTx({}),
      consumeFromSource: async () => 18000,
    }, async () => {
      await expectErrorCode(
        () => purchaseService.postPurchaseReturn(adminA, {
          purchaseId: 'pur-1', branchId: 'BR-A', refundAmount: 0, reason: 'Omitted IMEI',
          lines: [{ productId: 'prod-phn', quantity: 1 }],
        }),
        'IMEI_COUNT_MISMATCH', 400
      );
    });
  });

  await test('PUR-RET: rejects duplicate deviceId across lines of the same return', async () => {
    await withMockedPrisma({
      branch: async () => ({ id: 'BR-A', status: 'ACTIVE' }),
      tx: makeBasePurchaseReturnTx({}),
      consumeFromSource: async () => 18000,
    }, async () => {
      await expectErrorCode(
        () => purchaseService.postPurchaseReturn(adminA, {
          purchaseId: 'pur-1', branchId: 'BR-A', refundAmount: 0, reason: 'Dup IMEI',
          lines: [
            { productId: 'prod-phn', quantity: 1, deviceIds: ['dev-1'] },
            { productId: 'prod-phn', quantity: 1, deviceIds: ['dev-1'] },
          ],
        }),
        'DUPLICATE_IMEI', 400
      );
    });
  });

  await test('PUR-RET: rejects cross-branch purchase return', async () => {
    await withMockedPrisma({
      branch: async () => ({ id: 'BR-A', status: 'ACTIVE' }),
      tx: makeBasePurchaseReturnTx({ purchaseBranchId: 'BR-B' }),
      consumeFromSource: async () => 18000,
    }, async () => {
      await expectErrorCode(
        () => purchaseService.postPurchaseReturn(adminA, {
          purchaseId: 'pur-1', branchId: 'BR-A', refundAmount: 0, reason: 'Cross branch',
          lines: [{ productId: 'prod-phn', quantity: 1, deviceIds: ['dev-1'] }],
        }),
        'CROSS_BRANCH_FORBIDDEN', 403
      );
    });
  });

  await test('PUR-RET: rejects non-empty deviceIds on non-serialized product', async () => {
    await withMockedPrisma({
      branch: async () => ({ id: 'BR-A', status: 'ACTIVE' }),
      tx: makeBasePurchaseReturnTx({ imeiTracked: false }),
      consumeFromSource: async () => 500,
    }, async () => {
      await expectErrorCode(
        () => purchaseService.postPurchaseReturn(adminA, {
          purchaseId: 'pur-1', branchId: 'BR-A', refundAmount: 0, reason: 'Wrong deviceIds',
          lines: [{ productId: 'prod-phn', quantity: 1, deviceIds: ['dev-1'] }],
        }),
        'INVALID_IMEI_FOR_NON_SERIALIZED', 400
      );
    });
  });

  await test('PUR-RET: enforces productId, branchId, AVAILABLE on updateMany and rejects concurrent race (409)', async () => {
    const capturedWhere: any[] = [];
    const capturedData: any[] = [];
    await withMockedPrisma({
      branch: async () => ({ id: 'BR-A', status: 'ACTIVE' }),
      tx: makeBasePurchaseReturnTx({ updateManyCount: 0, capturedUpdateWhere: capturedWhere, capturedUpdateData: capturedData }),
      consumeFromSource: async () => 18000,
    }, async () => {
      await expectErrorCode(
        () => purchaseService.postPurchaseReturn(adminA, {
          purchaseId: 'pur-1', branchId: 'BR-A', refundAmount: 0, reason: 'Race check',
          lines: [{ productId: 'prod-phn', quantity: 1, deviceIds: ['dev-1'] }],
        }),
        'DEVICE_UNAVAILABLE', 409
      );
    });
    assert.deepEqual(capturedWhere[0], {
      id: { in: ['dev-1'] },
      productId: 'prod-phn',
      branchId: 'BR-A',
      stockStatus: 'AVAILABLE',
    });
    assert.deepEqual(capturedData[0], { stockStatus: 'RETURNED_TO_SUPPLIER' });
  });

  // --- 2. SALES DEVICE STATE INTEGRITY ---
  await test('SALE: rejects unavailable / returned / sold / transferred devices and non-serialized deviceIds', async () => {
    await withMockedPrisma({
      shift: async () => ({ id: 'shf-1', branchId: 'BR-A', userId: 'u-sales-a', status: 'ACTIVE' }),
      tx: makeBaseSaleTx({ devicesFound: [] }),
      consumeFifo: async () => 18000,
    }, async () => {
      await expectErrorCode(
        () => salesService.postSale(salesA, {
          branchId: 'BR-A', shiftId: 'shf-1', discountAmount: 0, taxAmount: 0,
          lines: [{ productId: 'prod-phn', quantity: 1, unitPrice: 25000, discountAmt: 0, deviceIds: ['dev-returned'] }],
          payments: [{ paymentAccountId: 'acc-cash', paymentMethod: 'CASH', appliedAmount: 25000 }],
        }),
        'DEVICE_UNAVAILABLE', 400
      );
    });

    await withMockedPrisma({
      shift: async () => ({ id: 'shf-1', branchId: 'BR-A', userId: 'u-sales-a', status: 'ACTIVE' }),
      tx: makeBaseSaleTx({ imeiTracked: false }),
      consumeFifo: async () => 500,
    }, async () => {
      await expectErrorCode(
        () => salesService.postSale(salesA, {
          branchId: 'BR-A', shiftId: 'shf-1', discountAmount: 0, taxAmount: 0,
          lines: [{ productId: 'prod-phn', quantity: 1, unitPrice: 500, discountAmt: 0, deviceIds: ['dev-1'] }],
          payments: [{ paymentAccountId: 'acc-cash', paymentMethod: 'CASH', appliedAmount: 500 }],
        }),
        'INVALID_IMEI_FOR_NON_SERIALIZED', 400
      );
    });
  });

  await test('SALE: updateMany guards branchId + productId + AVAILABLE and rejects concurrent conflict (409)', async () => {
    const capturedWhere: any[] = [];
    await withMockedPrisma({
      shift: async () => ({ id: 'shf-1', branchId: 'BR-A', userId: 'u-sales-a', status: 'ACTIVE' }),
      tx: makeBaseSaleTx({
        devicesFound: [{ id: 'dev-1', imei1: '111111111111111', acquisitionCost: 20000, stockStatus: 'AVAILABLE' }],
        updateManyCount: 0,
        capturedUpdateWhere: capturedWhere,
      }),
      consumeFifo: async () => 20000,
    }, async () => {
      await expectErrorCode(
        () => salesService.postSale(salesA, {
          branchId: 'BR-A', shiftId: 'shf-1', discountAmount: 0, taxAmount: 0,
          lines: [{ productId: 'prod-phn', quantity: 1, unitPrice: 25000, discountAmt: 0, deviceIds: ['dev-1'] }],
          payments: [{ paymentAccountId: 'acc-cash', paymentMethod: 'CASH', appliedAmount: 25000 }],
        }),
        'DEVICE_UNAVAILABLE', 409
      );
    });
    assert.deepEqual(capturedWhere[0], {
      id: { in: ['dev-1'] },
      branchId: 'BR-A',
      productId: 'prod-phn',
      stockStatus: 'AVAILABLE',
    });
  });

  // --- 3. REPORT AUTHORIZATION (SP-21) ---
  await test('SP-21: reportRouter enforces role/permission guards while keeping SALES /dashboard operator-scoped', () => {
    const mgmtRoutes = ['/center', '/profit-and-loss', '/sales', '/inventory', '/receivables-payables', '/cash-flow', '/audit-logs'];
    for (const r of mgmtRoutes) {
      assert.equal(invokeMiddlewareChain(r, undefined).allowed, false, `unauth must fail on ${r}`);
      assert.equal(invokeMiddlewareChain(r, salesA).err?.statusCode, 403, `SALES must get 403 on ${r}`);
      assert.equal(invokeMiddlewareChain(r, adminRestricted).err?.statusCode, 403, `restricted ADMIN must get 403 on ${r}`);
      assert.equal(invokeMiddlewareChain(r, adminA).allowed, true, `default ADMIN must pass on ${r}`);
      assert.equal(invokeMiddlewareChain(r, superAdmin).allowed, true, `SUPER_ADMIN must pass on ${r}`);
    }
    assert.equal(invokeMiddlewareChain('/dashboard', undefined).allowed, false, 'unauth must fail on /dashboard');
    assert.equal(invokeMiddlewareChain('/dashboard', salesA).allowed, true, 'SALES stays allowed on operator-scoped /dashboard');
    assert.equal(invokeMiddlewareChain('/dashboard', adminA).allowed, true, 'ADMIN allowed on /dashboard');
    assert.equal(invokeMiddlewareChain('/dashboard', superAdmin).allowed, true, 'SUPER_ADMIN allowed on /dashboard');
  });

  await test('SP-21: reportService & reportCenterService reject unassigned-branch non-SUPER_ADMIN with 403', async () => {
    await expectErrorCode(() => reportService.getSalesReport(adminNoBranch, {}), 'FORBIDDEN', 403);
    await expectErrorCode(() => reportService.getDashboard(salesNoBranch, {}), 'FORBIDDEN', 403);
    await expectErrorCode(() => reportService.getSalesReport(adminA, { branchId: 'BR-B' }), 'FORBIDDEN', 403);
    await expectErrorCode(() => reportCenterService.getCenterData(adminNoBranch, {}), 'FORBIDDEN', 403);
  });

  // --- 4. EASY LOAD VENDOR SCOPE ---
  await test('PUR-RET: valid exact AVAILABLE device transitions to RETURNED_TO_SUPPLIER', async () => {
    const capturedWhere: any[] = [];
    const capturedData: any[] = [];
    await withMockedPrisma({
      branch: async () => ({ id: 'BR-A', status: 'ACTIVE' }),
      tx: makeBasePurchaseReturnTx({ updateManyCount: 1, capturedUpdateWhere: capturedWhere, capturedUpdateData: capturedData }),
      consumeFromSource: async () => 18000,
    }, async () => {
      const res: any = await purchaseService.postPurchaseReturn(adminA, {
        purchaseId: 'pur-1', branchId: 'BR-A', refundAmount: 0, reason: 'Valid return',
        lines: [{ productId: 'prod-phn', quantity: 1, deviceIds: ['dev-1'] }],
      });
      assert.equal(res.id, 'pret-1');
    });
    assert.deepEqual(capturedWhere[0], {
      id: { in: ['dev-1'] },
      productId: 'prod-phn',
      branchId: 'BR-A',
      stockStatus: 'AVAILABLE',
    });
    assert.deepEqual(capturedData[0], { stockStatus: 'RETURNED_TO_SUPPLIER' });
  });

  await test('EASYLOAD VENDORS: unassigned branch returns [] without querying DB; cross-branch returns 403; SUPER_ADMIN allowed', async () => {
    let vendorQueryCalls = 0;
    let lastVendorWhere: any = null;
    let lastLedgerWhere: any = null;
    await withMockedPrisma({
      easyLoadVendor: async (args: any) => {
        vendorQueryCalls += 1;
        lastVendorWhere = args.where;
        return [{ id: 'v-1', code: 'ELV-1', name: 'Vendor', branchId: 'BR-A', openingBalance: 0 }];
      },
      easyLoadVendorLedgerEntry: async (args: any) => {
        lastLedgerWhere = args.where;
        return [{ vendorId: 'v-1', debit: 1000, credit: 400 }];
      },
    }, async () => {
      const nbAdmin = await easyLoadAdminService.listVendors(adminNoBranch);
      const nbSales = await easyLoadAdminService.listVendors(salesNoBranch);
      assert.deepEqual(nbAdmin, []);
      assert.deepEqual(nbSales, []);
      assert.equal(vendorQueryCalls, 0, 'unassigned branch must not even query EasyLoadVendor');

      await expectErrorCode(
        () => easyLoadAdminService.listVendors(adminA, 'BR-B'),
        'CROSS_BRANCH_FORBIDDEN', 403
      );
      await expectErrorCode(
        () => easyLoadAdminService.listVendors(salesA, 'BR-B'),
        'CROSS_BRANCH_FORBIDDEN', 403
      );

      const own = await easyLoadAdminService.listVendors(adminA, 'BR-A');
      assert.equal(own[0].payableBalance, 600);
      assert.deepEqual(lastVendorWhere, { OR: [{ branchId: 'BR-A' }, { branchId: null }] });
      assert.equal(lastLedgerWhere.branchId, 'BR-A');

      const saAll = await easyLoadAdminService.listVendors(superAdmin, 'ALL');
      assert.equal(saAll.length, 1);
      assert.deepEqual(lastVendorWhere, {});
      assert.equal(lastLedgerWhere.branchId, undefined);
    });
  });

  console.log(`=== PASSED: ${passed}/${passed} ===`);
}

run().catch((err) => {
  console.error('BATCH F TEST FAILED:', err);
  process.exit(1);
});
