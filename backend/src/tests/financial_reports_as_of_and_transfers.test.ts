import assert from 'node:assert/strict';
import { prisma } from '../config/prisma.js';
import { accountService } from '../services/accountService.js';
import { purchaseService } from '../services/purchaseService.js';
import { salesService } from '../services/salesService.js';
import { stockMovementService } from '../services/stockMovementService.js';
import { reportCenterService } from '../services/reportCenterService.js';

async function main() {
  const dbRow = await prisma.$queryRaw<Array<{ db: string }>>`SELECT current_database() AS db`;
  const currentDb = dbRow[0]?.db || '';
  assert.ok(
    currentDb.includes('fin_asof_test') &&
      !currentDb.includes('leghari_communication_db') &&
      !currentDb.includes('leghari_master_qa_db'),
    `Safety guard: refusing to run against non-disposable DB '${currentDb}'.`
  );

  const brA = await prisma.branch.create({
    data: { code: 'FA-A', name: 'Fin Branch A', city: 'Multan', status: 'ACTIVE' },
  });
  const brB = await prisma.branch.create({
    data: { code: 'FA-B', name: 'Fin Branch B', city: 'Lahore', status: 'ACTIVE' },
  });
  const sa = await prisma.user.create({
    data: { username: 'fin_sa', fullName: 'Fin SA', passwordHash: 'x', role: 'SUPER_ADMIN', status: 'ACTIVE' },
  });
  const authSA = {
    userId: sa.id,
    username: sa.username,
    fullName: sa.fullName,
    role: 'SUPER_ADMIN' as const,
    assignedBranchId: null,
    permissions: [],
    sessionId: 'fsa-1',
  };

  const cat = await prisma.category.create({ data: { name: 'Fin Cables', status: 'ACTIVE' } });
  const brand = await prisma.brand.create({ data: { name: 'Fin Brand', status: 'ACTIVE' } });
  const unit = await prisma.unit.create({ data: { name: 'Piece', shortName: 'PCS', status: 'ACTIVE' } });
  const prod = await prisma.product.create({
    data: {
      sku: 'FIN-1',
      name: 'Fin Cable',
      productType: 'ACCESSORY',
      categoryId: cat.id,
      brandId: brand.id,
      unitId: unit.id,
      defaultPurchaseCost: 100,
      defaultSellingPrice: 150,
      reorderLevel: 1,
      imeiTracked: false,
      status: 'ACTIVE',
    },
  });
  const sup = await prisma.supplier.create({
    data: { supplierCode: 'FS-1', name: 'Fin Sup', phone: '03001112222', branchId: brA.id, status: 'ACTIVE' },
  });
  const cust = await prisma.customer.create({
    data: { customerCode: 'FC-1', name: 'Fin Cust', mobile: '03009998888', branchId: brA.id, createdById: sa.id },
  });
  const cashAcc = await accountService.createAccount(authSA, {
    branchId: brA.id,
    name: 'Cash A',
    type: 'PHYSICAL_CASH',
    provider: 'CASH',
    accountNumber: 'CASH-FA-1',
    openingBalance: 1000,
    assignedUserIds: [sa.id],
  });
  const bankAcc = await accountService.createAccount(authSA, {
    branchId: brA.id,
    name: 'HBL A',
    type: 'BANK',
    provider: 'HBL',
    accountNumber: 'HBL-FA-1',
    openingBalance: 0,
    assignedUserIds: [sa.id],
  });
  const shiftA = await prisma.shift.create({
    data: { shiftNo: 'SHF-FA1', branchId: brA.id, userId: sa.id, counterName: 'C1', status: 'ACTIVE', openingCash: 1000 },
  });

  // Day 1: Purchase 5 @ 100 (=500, credit) + Discounted Cash Sale qty 1 (gross 150, disc 22.50, net 127.50, COGS 100)
  await purchaseService.createPurchase(authSA, {
    purchaseNo: 'PUR-D1',
    supplierId: sup.id,
    branchId: brA.id,
    discountAmount: 0,
    taxAmount: 0,
    additionalCharges: 0,
    paidAmount: 0,
    paymentMethod: 'CREDIT',
    idempotencyKey: 'FA-PUR-1',
    lines: [{ productId: prod.id, quantity: 5, unitCost: 100 }],
  });
  await salesService.postSale(authSA, {
    branchId: brA.id,
    shiftId: shiftA.id,
    customerName: 'Walk-in Customer',
    discountAmount: 22.5,
    taxAmount: 0,
    idempotencyKey: 'FA-SALE-D1',
    lines: [{ productId: prod.id, quantity: 1, unitPrice: 150, discountAmt: 0 }],
    payments: [{ paymentAccountId: cashAcc.id, paymentMethod: 'CASH', appliedAmount: 127.5, tenderedAmount: 127.5 }],
  });

  const day1 = new Date('2027-01-01T12:00:00.000Z');
  await Promise.all([
    prisma.paymentAccount.updateMany({ where: { branchId: brA.id }, data: { createdAt: day1 } }),
    prisma.accountLedgerEntry.updateMany({ data: { createdAt: day1 } }),
    prisma.supplierLedgerEntry.updateMany({ data: { createdAt: day1 } }),
    prisma.fifoCostLayer.updateMany({ data: { createdAt: day1 } }),
    prisma.stockMovement.updateMany({ data: { createdAt: day1 } }),
    prisma.purchase.updateMany({ data: { createdAt: day1 } }),
    prisma.sale.updateMany({ data: { createdAt: day1 } }),
    prisma.salePayment.updateMany({ data: { createdAt: day1 } }),
  ]);

  // Day 2: Bank Sale Rs 350, Credit Sale Rs 350, Branch Transfer 1 unit A -> B (@ 100)
  await salesService.postSale(authSA, {
    branchId: brA.id,
    shiftId: shiftA.id,
    customerName: 'Walk-in Customer',
    discountAmount: 0,
    taxAmount: 0,
    idempotencyKey: 'FA-SALE-D2-BANK',
    lines: [{ productId: prod.id, quantity: 1, unitPrice: 350, discountAmt: 0 }],
    payments: [{ paymentAccountId: bankAcc.id, paymentMethod: 'BANK', appliedAmount: 350, tenderedAmount: 350 }],
  });
  await salesService.postSale(authSA, {
    branchId: brA.id,
    shiftId: shiftA.id,
    customerId: cust.id,
    customerName: cust.name,
    discountAmount: 0,
    taxAmount: 0,
    idempotencyKey: 'FA-SALE-D2-CREDIT',
    lines: [{ productId: prod.id, quantity: 1, unitPrice: 350, discountAmt: 0 }],
    payments: [],
  });
  const trf = await stockMovementService.dispatchTransfer(authSA, {
    fromBranchId: brA.id,
    toBranchId: brB.id,
    productId: prod.id,
    quantity: 1,
    reference: 'TRF-D2-1',
  });
  await stockMovementService.receiveTransfer(authSA, trf.id);

  // Move all Day 2 entries strictly to 2027-01-02
  const day2 = new Date('2027-01-02T12:00:00.000Z');
  await Promise.all([
    prisma.accountLedgerEntry.updateMany({ where: { createdAt: { gt: day1 } }, data: { createdAt: day2 } }),
    prisma.customerLedgerEntry.updateMany({ where: { createdAt: { gt: day1 } }, data: { createdAt: day2 } }),
    prisma.fifoCostLayer.updateMany({ where: { createdAt: { gt: day1 } }, data: { createdAt: day2 } }),
    prisma.stockMovement.updateMany({ where: { createdAt: { gt: day1 } }, data: { createdAt: day2 } }),
    prisma.sale.updateMany({ where: { createdAt: { gt: day1 } }, data: { createdAt: day2 } }),
  ]);

  // 1) Day 1 report (MUST exclude ALL Day 2 activity & report Gross Sales = 150)
  const r1: any = await reportCenterService.getCenterData(authSA, {
    branchId: brA.id,
    from: '2027-01-01',
    to: '2027-01-01',
  });
  assert.equal(r1.financial.incomeStatement.grossRetailSales, 150, 'Day 1 grossRetailSales must be 150');
  assert.equal(r1.financial.incomeStatement.discounts, 22.5, 'Day 1 discounts must be 22.5');
  assert.equal(r1.financial.incomeStatement.netRetailSales, 127.5, 'Day 1 netRetailSales must be 127.5');
  assert.equal(r1.financial.incomeStatement.retailCOGS, 100, 'Day 1 COGS must be 100');
  assert.equal(r1.financial.incomeStatement.retailGrossProfit, 27.5, 'Day 1 GP must be 27.5');
  assert.equal(r1.financial.balanceSheet.assets.bankOnline, 0, 'Day 1 bankOnline must EXCLUDE Day 2 Rs 350 receipt');
  assert.equal(r1.financial.balanceSheet.assets.physicalCash, 1127.5, 'Day 1 cash must be 1000 + 127.5');
  assert.equal(r1.financial.balanceSheet.assets.customerReceivables, 0, 'Day 1 AR must EXCLUDE Day 2 Rs 350 credit sale');
  assert.equal(r1.financial.balanceSheet.assets.inventoryCostValue, 400, 'Day 1 inventory must be 500 - 100 = 400');
  assert.equal(r1.financial.balanceSheet.liabilities.supplierPayables, 500, 'Day 1 AP must be 500');
  assert.equal(r1.financial.balanceSheet.difference, 0, `Day 1 BS diff must be 0, got ${r1.financial.balanceSheet.difference}`);
  assert.equal(r1.financial.trialBalance.difference, 0, `Day 1 TB diff must be 0, got ${r1.financial.trialBalance.difference}`);
  console.log('PASS 1: Day 1 P&L (150/22.5/127.5/100/27.5) & BS/TB (bank=0, AR=0, inv=400, diff=0.00)');

  // 2) Day 2 report for Branch A, Branch B, and ALL
  const r2A: any = await reportCenterService.getCenterData(authSA, { branchId: brA.id, from: '2027-01-02', to: '2027-01-02' });
  const r2B: any = await reportCenterService.getCenterData(authSA, { branchId: brB.id, from: '2027-01-02', to: '2027-01-02' });
  const r2All: any = await reportCenterService.getCenterData(authSA, { branchId: 'ALL', from: '2027-01-02', to: '2027-01-02' });

  assert.equal(r2A.financial.balanceSheet.assets.bankOnline, 350);
  assert.equal(r2A.financial.balanceSheet.assets.customerReceivables, 350);
  assert.equal(r2A.financial.balanceSheet.assets.inventoryCostValue, 100);
  assert.equal(r2A.financial.balanceSheet.assets.items.find((i: any) => i.accountCode === '1220')?.amount, 100);
  assert.equal(r2A.financial.balanceSheet.difference, 0);
  assert.equal(r2A.financial.trialBalance.difference, 0);

  assert.equal(r2B.financial.balanceSheet.assets.inventoryCostValue, 100);
  assert.equal(r2B.financial.balanceSheet.liabilities.items.find((i: any) => i.accountCode === '2040')?.amount, 100);
  assert.equal(r2B.financial.balanceSheet.difference, 0);
  assert.equal(r2B.financial.trialBalance.difference, 0);

  assert.equal(r2All.financial.balanceSheet.assets.items.find((i: any) => i.accountCode === '1220'), undefined);
  assert.equal(r2All.financial.balanceSheet.difference, 0);
  assert.equal(r2All.financial.trialBalance.difference, 0);
  console.log('PASS 2: Day 2 BrA (1220=100, bank=350, AR=350), BrB (2040=100), ALL (eliminated) all diff=0.00');
  console.log('ALL FINANCIAL AS-OF & INTER-BRANCH CHECKS PASSED');
}

main()
  .catch((e) => {
    console.error('TEST FAILED:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
