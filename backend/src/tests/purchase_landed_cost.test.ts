import assert from 'node:assert/strict';
import { prisma } from '../config/prisma.js';
import { accountService } from '../services/accountService.js';
import { purchaseService } from '../services/purchaseService.js';
import { salesService } from '../services/salesService.js';
import { reportCenterService } from '../services/reportCenterService.js';

function r2(v: number): number {
  return Math.round(v * 100) / 100;
}

async function assertBalanced(auth: any, branchId: string, label: string) {
  const rep: any = await reportCenterService.getCenterData(auth, { branchId });
  const tb = rep.financial.trialBalance;
  const bs = rep.financial.balanceSheet;
  assert.equal(tb.difference, 0, `[${label}] TB diff expected 0, got ${tb.difference} (Dr=${tb.totalClosingDebit}, Cr=${tb.totalClosingCredit})`);
  assert.equal(tb.isBalanced, true, `[${label}] TB should be balanced`);
  assert.equal(bs.difference, 0, `[${label}] BS diff expected 0, got ${bs.difference} (Assets=${bs.assets.totalAssets}, L+E=${bs.totalLiabilitiesAndEquity})`);
  assert.equal(bs.isBalanced, true, `[${label}] BS should be balanced`);
  return { tb, bs };
}

async function main() {
  const dbRow = await prisma.$queryRaw<Array<{ current_database: string }>>`SELECT current_database()`;
  const currentDb = dbRow[0]?.current_database || '';
  assert.ok(
    currentDb.includes('pur_landed_test') &&
      !currentDb.includes('leghari_communication_db') &&
      !currentDb.includes('leghari_master_qa_db'),
    `Safety guard: refusing to run against non-disposable DB '${currentDb}'.`
  );

  const branch = await prisma.branch.create({
    data: { code: 'PLC-A', name: 'Purchase Landed Cost Branch', city: 'Multan', status: 'ACTIVE' },
  });
  const admin = await prisma.user.create({
    data: {
      username: 'plc_admin',
      fullName: 'PLC Admin',
      passwordHash: 'x',
      role: 'ADMIN',
      assignedBranchId: branch.id,
      status: 'ACTIVE',
    },
  });
  const authAdmin = {
    userId: admin.id,
    username: admin.username,
    fullName: admin.fullName,
    role: 'ADMIN' as const,
    assignedBranchId: branch.id,
    permissions: [],
    sessionId: 'plc-s1',
  };
  const shift = await prisma.shift.create({
    data: {
      shiftNo: 'SHF-PLC-1',
      branchId: branch.id,
      userId: admin.id,
      counterName: 'C1',
      status: 'ACTIVE',
      openingCash: 1000,
    },
  });
  const cashAcc = await accountService.createAccount(authAdmin, {
    branchId: branch.id,
    name: 'PLC Cash Till',
    type: 'PHYSICAL_CASH',
    provider: 'CASH',
    accountNumber: 'CASH-PLC-1',
    openingBalance: 1000,
    assignedUserIds: [admin.id],
  });

  const cat = await prisma.category.create({ data: { name: 'PLC Cat', status: 'ACTIVE' } });
  const brand = await prisma.brand.create({ data: { name: 'PLC Brand', status: 'ACTIVE' } });
  const unit = await prisma.unit.create({ data: { name: 'Piece', shortName: 'PCS', status: 'ACTIVE' } });

  const prod1 = await prisma.product.create({
    data: {
      sku: 'PLC-SKU-1', name: 'PLC Cable A', productType: 'ACCESSORY',
      categoryId: cat.id, brandId: brand.id, unitId: unit.id,
      defaultPurchaseCost: 500, defaultSellingPrice: 700, reorderLevel: 1,
      imeiTracked: false, status: 'ACTIVE',
    },
  });
  const prod2 = await prisma.product.create({
    data: {
      sku: 'PLC-SKU-2', name: 'PLC Cable B', productType: 'ACCESSORY',
      categoryId: cat.id, brandId: brand.id, unitId: unit.id,
      defaultPurchaseCost: 100, defaultSellingPrice: 200, reorderLevel: 1,
      imeiTracked: false, status: 'ACTIVE',
    },
  });
  const prod3 = await prisma.product.create({
    data: {
      sku: 'PLC-SKU-3', name: 'PLC Cable C', productType: 'ACCESSORY',
      categoryId: cat.id, brandId: brand.id, unitId: unit.id,
      defaultPurchaseCost: 100, defaultSellingPrice: 200, reorderLevel: 1,
      imeiTracked: false, status: 'ACTIVE',
    },
  });
  const prodImei = await prisma.product.create({
    data: {
      sku: 'PLC-IMEI-1', name: 'PLC Handset', productType: 'PHONE',
      categoryId: cat.id, brandId: brand.id, unitId: unit.id,
      defaultPurchaseCost: 500, defaultSellingPrice: 800, reorderLevel: 1,
      imeiTracked: true, status: 'ACTIVE',
    },
  });

  const sup1 = await prisma.supplier.create({
    data: { supplierCode: 'SUP-PLC-1', name: 'PLC Supplier 1', phone: '03001110001', branchId: branch.id, status: 'ACTIVE' },
  });
  const sup2 = await prisma.supplier.create({
    data: { supplierCode: 'SUP-PLC-2', name: 'PLC Supplier 2', phone: '03001110002', branchId: branch.id, status: 'ACTIVE' },
  });
  const sup3 = await prisma.supplier.create({
    data: { supplierCode: 'SUP-PLC-3', name: 'PLC Supplier 3', phone: '03001110003', branchId: branch.id, status: 'ACTIVE' },
  });

  // 1. Rs 975 discounted/taxed/charges purchase (2 x 500 = 1000, -100 disc, +50 tax, +25 chg => 975)
  const pur975 = await purchaseService.createPurchase(authAdmin, {
    branchId: branch.id,
    supplierId: sup1.id,
    discountAmount: 100,
    taxAmount: 50,
    additionalCharges: 25,
    paidAmount: 0,
    paymentMethod: 'CREDIT',
    idempotencyKey: 'PLC-PUR-975',
    lines: [{ productId: prod1.id, quantity: 2, unitCost: 500 }],
  });
  assert.equal(pur975.grandTotal, 975);
  const fifo975 = await prisma.fifoCostLayer.findMany({ where: { sourceReference: pur975.purchaseNo } });
  const mov975 = await prisma.stockMovement.findMany({ where: { sourceReference: pur975.purchaseNo } });
  const sup975 = await prisma.supplierLedgerEntry.findMany({ where: { referenceNo: pur975.purchaseNo } });
  assert.equal(r2(fifo975.reduce((s, f) => s + f.initialQty * f.unitCost, 0)), 975);
  assert.equal(fifo975[0].unitCost, 487.5);
  assert.equal(r2(mov975.reduce((s, m) => s + m.totalCost, 0)), 975);
  assert.equal(r2(sup975.reduce((s, e) => s + e.credit - e.debit, 0)), 975);
  const bal1 = await assertBalanced(authAdmin, branch.id, 'After Rs 975 Purchase');
  console.log(`PASS [1]: Rs 975 purchase -> FIFO=975 (2x487.50), PURCHASE_IN=975, AP=975, TB diff=${bal1.tb.difference}, BS diff=${bal1.bs.difference}`);

  // 2. Partial Sale COGS on Rs 975 purchase (sell 1 unit @ Rs 700 cash)
  const sale1 = await salesService.postSale(authAdmin, {
    branchId: branch.id,
    shiftId: shift.id,
    customerName: 'Walk-in Customer',
    discountAmount: 0,
    taxAmount: 0,
    idempotencyKey: 'PLC-SALE-1',
    lines: [{ productId: prod1.id, quantity: 1, unitPrice: 700, discountAmt: 0 }],
    payments: [{ paymentAccountId: cashAcc.id, paymentMethod: 'CASH', appliedAmount: 700, tenderedAmount: 700 }],
  });
  assert.equal(sale1.totalCogs, 487.5);
  assert.equal(sale1.grossProfit, 212.5);
  await assertBalanced(authAdmin, branch.id, 'After Partial Sale (COGS 487.50)');
  console.log(`PASS [2]: Partial sale COGS=${sale1.totalCogs}, GP=${sale1.grossProfit}, TB/BS diff=0.00`);

  // 3. Partial Purchase Return on remaining 1 unit of Rs 975 purchase (reduce payable by 487.50)
  const pretPartial = await purchaseService.postPurchaseReturn(authAdmin, {
    purchaseId: pur975.id,
    branchId: branch.id,
    refundAmount: 0,
    reason: 'Partial return 1 unit',
    idempotencyKey: 'PLC-PRET-975-1',
    lines: [{ productId: prod1.id, quantity: 1 }],
  });
  assert.equal(pretPartial.totalReturnVal, 487.5);
  const sup1Agg = await prisma.supplierLedgerEntry.aggregate({ where: { supplierId: sup1.id }, _sum: { credit: true, debit: true } });
  assert.equal(r2((sup1Agg._sum.credit || 0) - (sup1Agg._sum.debit || 0)), 487.5);
  await assertBalanced(authAdmin, branch.id, 'After Partial Purchase Return (487.50)');
  console.log(`PASS [3]: Partial purchase return=${pretPartial.totalReturnVal}, remaining AP=487.50, TB/BS diff=0.00`);

  // 4. Multi-item repeating-decimal rounding test (3 x 100 + 3 x 100 + 3 x 100 = 900, disc=700 => grandTotal=200)
  const purRound = await purchaseService.createPurchase(authAdmin, {
    branchId: branch.id,
    supplierId: sup2.id,
    discountAmount: 700,
    taxAmount: 0,
    additionalCharges: 0,
    paidAmount: 0,
    paymentMethod: 'CREDIT',
    idempotencyKey: 'PLC-PUR-ROUND',
    lines: [
      { productId: prod1.id, quantity: 3, unitCost: 100 },
      { productId: prod2.id, quantity: 3, unitCost: 100 },
      { productId: prod3.id, quantity: 3, unitCost: 100 },
    ],
  });
  assert.equal(purRound.grandTotal, 200);
  const fifoRound = await prisma.fifoCostLayer.findMany({ where: { sourceReference: purRound.purchaseNo } });
  const movRound = await prisma.stockMovement.findMany({ where: { sourceReference: purRound.purchaseNo } });
  const fifoRoundSum = r2(fifoRound.reduce((s, f) => s + f.initialQty * f.unitCost, 0));
  const movRoundSum = r2(movRound.reduce((s, m) => s + m.totalCost, 0));
  assert.equal(fifoRoundSum, 200);
  assert.equal(movRoundSum, 200);
  await assertBalanced(authAdmin, branch.id, 'After Repeating-Decimal Multi-Item Purchase');
  console.log(`PASS [4]: Multi-item repeating decimal (900-700=200): FIFO sum=${fifoRoundSum}, MOV sum=${movRoundSum}, layers=${fifoRound.length}, TB/BS diff=0.00`);

  // 5. Full Purchase Return on the multi-item repeating-decimal purchase
  const pretFull = await purchaseService.postPurchaseReturn(authAdmin, {
    purchaseId: purRound.id,
    branchId: branch.id,
    refundAmount: 0,
    reason: 'Full return of multi-item discounted purchase',
    idempotencyKey: 'PLC-PRET-ROUND-FULL',
    lines: [
      { productId: prod1.id, quantity: 3 },
      { productId: prod2.id, quantity: 3 },
      { productId: prod3.id, quantity: 3 },
    ],
  });
  assert.equal(pretFull.totalReturnVal, 200);
  const sup2Agg = await prisma.supplierLedgerEntry.aggregate({ where: { supplierId: sup2.id }, _sum: { credit: true, debit: true } });
  assert.equal(r2((sup2Agg._sum.credit || 0) - (sup2Agg._sum.debit || 0)), 0);
  await assertBalanced(authAdmin, branch.id, 'After Full Multi-Item Purchase Return');
  console.log(`PASS [5]: Full purchase return=${pretFull.totalReturnVal}, remaining AP=0.00, TB/BS diff=0.00`);

  // 6. Serialized IMEI-tracked discounted purchase (2 devices x 500 = 1000, grandTotal=975) + 1 device return
  const purImei = await purchaseService.createPurchase(authAdmin, {
    branchId: branch.id,
    supplierId: sup3.id,
    discountAmount: 100,
    taxAmount: 50,
    additionalCharges: 25,
    paidAmount: 0,
    paymentMethod: 'CREDIT',
    idempotencyKey: 'PLC-PUR-IMEI',
    lines: [
      {
        productId: prodImei.id,
        quantity: 2,
        unitCost: 500,
        devices: [
          { imei1: '350000111222331', condition: 'NEW' },
          { imei1: '350000111222332', condition: 'NEW' },
        ],
      },
    ],
  });
  const devs = await prisma.inventoryDevice.findMany({ where: { sourceReference: purImei.purchaseNo } });
  assert.equal(devs.length, 2);
  assert.equal(r2(devs.reduce((s, d) => s + Number(d.acquisitionCost), 0)), 975);
  assert.equal(devs[0].acquisitionCost, 487.5);
  const pretImei = await purchaseService.postPurchaseReturn(authAdmin, {
    purchaseId: purImei.id,
    branchId: branch.id,
    refundAmount: 0,
    reason: 'Return 1 discounted IMEI handset',
    idempotencyKey: 'PLC-PRET-IMEI-1',
    lines: [{ productId: prodImei.id, quantity: 1, deviceIds: [devs[0].id] }],
  });
  assert.equal(pretImei.totalReturnVal, 487.5);
  await assertBalanced(authAdmin, branch.id, 'After IMEI Discounted Purchase + Partial Return');
  console.log(`PASS [6]: IMEI purchase (2x487.50=975) + 1 return=${pretImei.totalReturnVal}, TB/BS diff=0.00`);

  console.log('\nALL OPTION A LANDED COST TESTS PASSED (TB & BS DIFF = 0.00 AT EVERY STEP).');
}

main()
  .catch((err) => {
    console.error('TEST FAILED:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
