import assert from 'node:assert/strict';
import { prisma } from '../config/prisma.js';
import { supplierService } from '../services/supplierService.js';
import { reportCenterService } from '../services/reportCenterService.js';

async function main() {
  const dbRow = await prisma.$queryRaw<Array<{ current_database: string }>>`SELECT current_database()`;
  const currentDb = dbRow[0]?.current_database || '';
  assert.ok(
    currentDb.includes('sup_asof_test') &&
      !currentDb.includes('leghari_communication_db') &&
      !currentDb.includes('leghari_master_qa_db'),
    `Safety guard: refusing to run against non-disposable DB '${currentDb}'.`
  );

  const branch = await prisma.branch.create({
    data: { code: 'SAO-A', name: 'Supplier AsOf Test Branch', city: 'Multan', status: 'ACTIVE' },
  });
  const admin = await prisma.user.create({
    data: {
      username: 'sao_admin',
      fullName: 'SAO Admin',
      passwordHash: 'x',
      role: 'SUPER_ADMIN',
      assignedBranchId: branch.id,
      status: 'ACTIVE',
    },
  });
  const auth = {
    userId: admin.id,
    username: admin.username,
    fullName: admin.fullName,
    role: 'SUPER_ADMIN' as const,
    assignedBranchId: branch.id,
    permissions: [],
    sessionId: 'sao-s1',
  };

  // Day 1: Supplier 1 has Rs 500 opening payable; Supplier 2 starts at Rs 0
  const sup1 = await supplierService.createSupplier(auth, {
    name: 'AsOf Supplier One',
    phone: '03001112223',
    branchId: branch.id,
    openingBalance: 500,
  });
  const sup2 = await supplierService.createSupplier(auth, {
    name: 'AsOf Supplier Two',
    phone: '03004445556',
    branchId: branch.id,
    openingBalance: 0,
  });

  await prisma.supplierLedgerEntry.updateMany({
    where: { supplierId: sup1.id, entryType: 'OPENING_BALANCE' },
    data: { createdAt: new Date('2027-01-01T10:00:00.000Z') },
  });

  // Day 2 entries via real supplierService.addManualAdjustment(), then deterministic timestamps
  const adjDr150 = await supplierService.addManualAdjustment(auth, sup1.id, {
    branchId: branch.id,
    adjustmentType: 'DEBIT',
    amount: 150,
    reason: 'Day 2 rebate test',
    reference: 'SAO-DR-150',
  });
  const adjCr40 = await supplierService.addManualAdjustment(auth, sup1.id, {
    branchId: branch.id,
    adjustmentType: 'CREDIT',
    amount: 40,
    reason: 'Day 2 fee test',
    reference: 'SAO-CR-40',
  });
  const adjBoundaryDr10 = await supplierService.addManualAdjustment(auth, sup1.id, {
    branchId: branch.id,
    adjustmentType: 'DEBIT',
    amount: 10,
    reason: 'Exact midnight UTC Day 2 boundary test',
    reference: 'SAO-BND-DR-10',
  });
  const adjAdvDr100 = await supplierService.addManualAdjustment(auth, sup2.id, {
    branchId: branch.id,
    adjustmentType: 'DEBIT',
    amount: 100,
    reason: 'Day 2 advance test',
    reference: 'SAO-ADV-DR-100',
  });

  await Promise.all([
    prisma.supplierLedgerEntry.update({
      where: { id: adjDr150.id },
      data: { createdAt: new Date('2027-01-02T09:00:00.000Z') },
    }),
    prisma.supplierLedgerEntry.update({
      where: { id: adjCr40.id },
      data: { createdAt: new Date('2027-01-02T15:00:00.000Z') },
    }),
    prisma.supplierLedgerEntry.update({
      where: { id: adjBoundaryDr10.id },
      data: { createdAt: new Date('2027-01-02T00:00:00.000Z') },
    }),
    prisma.supplierLedgerEntry.update({
      where: { id: adjAdvDr100.id },
      data: { createdAt: new Date('2027-01-02T11:00:00.000Z') },
    }),
  ]);

  // 1) Earlier report (to=2027-01-01): MUST exclude all Day 2 adjustments (including midnight UTC boundary)
  const day1ToOnly: any = await reportCenterService.getCenterData(auth, {
    branchId: branch.id,
    to: '2027-01-01',
  });
  const day1Range: any = await reportCenterService.getCenterData(auth, {
    branchId: branch.id,
    from: '2027-01-01',
    to: '2027-01-01',
  });

  for (const [label, rep] of [
    ['DAY1_TO_ONLY', day1ToOnly],
    ['DAY1_FROM_TO', day1Range],
  ] as const) {
    const bs = rep.financial.balanceSheet;
    const tb = rep.financial.trialBalance;
    const sup1Out = rep.purchasesSuppliers.suppliers.find((s: any) => s.supplierId === sup1.id);
    const sup2Out = rep.purchasesSuppliers.suppliers.find((s: any) => s.supplierId === sup2.id);

    assert.equal(bs.liabilities.supplierPayables, 500, `[${label}] supplierPayables should be 500`);
    assert.equal(bs.assets.supplierAdvances, 0, `[${label}] supplierAdvances should be 0`);
    assert.equal(bs.difference, 0, `[${label}] BS diff should be 0`);
    assert.equal(bs.isBalanced, true, `[${label}] BS should be balanced`);
    assert.equal(tb.totalClosingDebit, 500, `[${label}] TB Dr should be 500`);
    assert.equal(tb.totalClosingCredit, 500, `[${label}] TB Cr should be 500`);
    assert.equal(tb.difference, 0, `[${label}] TB diff should be 0`);
    assert.equal(tb.isBalanced, true, `[${label}] TB should be balanced`);
    assert.equal(
      tb.rows.find((r: any) => r.accountCode === '1310'),
      undefined,
      `[${label}] TB should not contain 1310 Supplier Advances from Day 2`
    );
    assert.equal(sup1Out?.payableBalance, 500, `[${label}] sup1 payable should be 500`);
    assert.equal(sup2Out?.advanceBalance, 0, `[${label}] sup2 advance should be 0`);
  }
  console.log('PASS 1: to=2027-01-01 (and from/to=2027-01-01) excludes all Day 2 adjustments & stays balanced (diff=0.00)');

  // 2) Day 2 report (to=2027-01-02): MUST include Day 2 adjustments
  const day2: any = await reportCenterService.getCenterData(auth, {
    branchId: branch.id,
    from: '2027-01-02',
    to: '2027-01-02',
  });
  const bs2 = day2.financial.balanceSheet;
  const tb2 = day2.financial.trialBalance;
  const sup1Day2 = day2.purchasesSuppliers.suppliers.find((s: any) => s.supplierId === sup1.id);
  const sup2Day2 = day2.purchasesSuppliers.suppliers.find((s: any) => s.supplierId === sup2.id);

  assert.equal(bs2.liabilities.supplierPayables, 380, 'Day 2 supplierPayables should be 500 - 150 + 40 - 10 = 380');
  assert.equal(bs2.assets.supplierAdvances, 100, 'Day 2 supplierAdvances should be 100');
  assert.equal(bs2.difference, 220, 'Day 2 un-offset BS diff should be 150 - 40 + 10 + 100 = 220');
  assert.equal(bs2.isBalanced, false, 'Day 2 BS remains unbalanced until adjustment mapping is approved');
  assert.equal(tb2.totalClosingDebit, 600, 'Day 2 TB Dr should be 500 (3010) + 100 (1310) = 600');
  assert.equal(tb2.totalClosingCredit, 380, 'Day 2 TB Cr should be 380 (2010)');
  assert.equal(tb2.difference, 220, 'Day 2 TB diff should be 220');
  assert.equal(sup1Day2?.payableBalance, 380, 'Day 2 sup1 payable should be 380');
  assert.equal(sup2Day2?.advanceBalance, 100, 'Day 2 sup2 advance should be 100');
  console.log('PASS 2: to=2027-01-02 includes Day 2 adjustments (2010=380, 1310=100, diff=220 pending mapping)');

  // 3) All-time report (no dates): matches Day 2 cumulative totals
  const allTime: any = await reportCenterService.getCenterData(auth, { branchId: branch.id });
  assert.equal(allTime.financial.balanceSheet.liabilities.supplierPayables, 380);
  assert.equal(allTime.financial.balanceSheet.assets.supplierAdvances, 100);
  assert.equal(allTime.financial.balanceSheet.difference, 220);
  console.log('PASS 3: All-time (no date filter) matches cumulative totals (2010=380, 1310=100, diff=220)');

  // 4) Pre-opening report (to=2026-12-31): excludes Day 1 opening payable too
  const day0: any = await reportCenterService.getCenterData(auth, {
    branchId: branch.id,
    to: '2026-12-31',
  });
  assert.equal(day0.financial.balanceSheet.liabilities.supplierPayables, 0);
  assert.equal(day0.financial.balanceSheet.assets.supplierAdvances, 0);
  assert.equal(day0.financial.balanceSheet.difference, 0);
  assert.equal(day0.financial.balanceSheet.isBalanced, true);
  console.log('PASS 4: to=2026-12-31 excludes Day 1 opening payable as well (2010=0, 1310=0, diff=0.00)');

  console.log('ALL 4/4 SUPPLIER AS-OF-DATE CHECKS PASSED');
}

main()
  .catch((err) => {
    console.error('TEST FAILED:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
