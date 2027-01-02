import assert from 'node:assert/strict';
import { prisma } from '../config/prisma.js';
import { accountService } from '../services/accountService.js';
import { customerService } from '../services/customerService.js';
import { reportCenterService } from '../services/reportCenterService.js';
import { salesService } from '../services/salesService.js';

async function expectError(
  fn: () => Promise<unknown>,
  expectedStatus: number,
  expectedCode?: string,
  label?: string
) {
  try {
    await fn();
    assert.fail(
      `${label ? `[${label}] ` : ''}Expected ${expectedStatus}${expectedCode ? `:${expectedCode}` : ''} but call succeeded`
    );
  } catch (err: any) {
    if (err?.code === 'ERR_ASSERTION') throw err;
    assert.equal(
      err?.statusCode,
      expectedStatus,
      `${label ? `[${label}] ` : ''}Expected status ${expectedStatus}, got ${err?.statusCode} (${err?.code}: ${err?.message})`
    );
    if (expectedCode) {
      assert.equal(
        err?.code,
        expectedCode,
        `${label ? `[${label}] ` : ''}Expected code ${expectedCode}, got ${err?.code}: ${err?.message}`
      );
    }
  }
}

async function main() {
  const dbRow = await prisma.$queryRaw<Array<{ current_database: string }>>`SELECT current_database()`;
  const currentDb = dbRow[0]?.current_database || '';
  assert.ok(
    currentDb.includes('walkin_ret_test') &&
      !currentDb.includes('leghari_communication_db') &&
      !currentDb.includes('leghari_master_qa_db'),
    `Safety guard: refusing to run against non-disposable DB '${currentDb}'.`
  );

  // Setup isolated branch, admin, shift, category/brand/unit, product, stock, cash account, customer
  const branch = await prisma.branch.create({
    data: { code: 'WRT-A', name: 'Walk-in Return Test Branch', city: 'Multan', status: 'ACTIVE' },
  });
  const admin = await prisma.user.create({
    data: {
      username: 'wrt_admin',
      fullName: 'WRT Admin',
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
    sessionId: 'wrt-s1',
  };

  const shift = await prisma.shift.create({
    data: {
      shiftNo: 'SHF-WRT-1',
      branchId: branch.id,
      userId: admin.id,
      counterName: 'C1',
      status: 'ACTIVE',
      openingCash: 1000,
    },
  });

  const cashAcc = await accountService.createAccount(authAdmin, {
    branchId: branch.id,
    name: 'WRT Cash Till',
    type: 'PHYSICAL_CASH',
    provider: 'CASH',
    accountNumber: 'CASH-WRT-1',
    openingBalance: 1000,
    assignedUserIds: [admin.id],
  });

  const cat = await prisma.category.create({ data: { name: 'WRT Cat', status: 'ACTIVE' } });
  const brand = await prisma.brand.create({ data: { name: 'WRT Brand', status: 'ACTIVE' } });
  const unit = await prisma.unit.create({ data: { name: 'Piece', shortName: 'PCS', status: 'ACTIVE' } });
  const prod = await prisma.product.create({
    data: {
      sku: 'WRT-SKU-1',
      name: 'WRT Test Cable',
      productType: 'ACCESSORY',
      categoryId: cat.id,
      brandId: brand.id,
      unitId: unit.id,
      defaultPurchaseCost: 60,
      defaultSellingPrice: 100,
      reorderLevel: 1,
      imeiTracked: false,
      status: 'ACTIVE',
    },
  });
  await prisma.branchStock.create({
    data: { branchId: branch.id, productId: prod.id, quantity: 10 },
  });
  await prisma.fifoCostLayer.create({
    data: {
      branchId: branch.id,
      productId: prod.id,
      initialQty: 10,
      remainingQty: 10,
      unitCost: 60,
      sourceType: 'OPENING',
      sourceReference: 'OPEN-WRT-1',
    },
  });

  const customerA = await prisma.customer.create({
    data: {
      customerCode: 'CUST-WRT-1',
      name: 'WRT Registered Customer A',
      mobile: '03001234567',
      branchId: branch.id,
      openingBalance: 0,
      status: 'ACTIVE',
      createdById: admin.id,
    },
  });
  const customerB = await prisma.customer.create({
    data: {
      customerCode: 'CUST-WRT-2',
      name: 'WRT Registered Customer B',
      mobile: '03001234568',
      branchId: branch.id,
      openingBalance: 0,
      status: 'ACTIVE',
      createdById: admin.id,
    },
  });

  // Helper: post a fully paid Rs 100 sale
  async function createPaidSale(cust?: { id: string; name: string }, key?: string) {
    return salesService.postSale(authAdmin, {
      branchId: branch.id,
      shiftId: shift.id,
      customerId: cust?.id,
      customerName: cust ? cust.name : 'Walk-in Customer',
      discountAmount: 0,
      taxAmount: 0,
      idempotencyKey: key,
      lines: [{ productId: prod.id, quantity: 1, unitPrice: 100, discountAmt: 0 }],
      payments: [
        {
          paymentAccountId: cashAcc.id,
          paymentMethod: 'CASH',
          appliedAmount: 100,
          tenderedAmount: 100,
        },
      ],
    });
  }

  // Case 1 & 2: Fully paid Walk-in sale (Rs 100) — Rs 0 and Rs 50 refunds MUST be rejected
  const walkInSale = await createPaidSale(undefined, 'WRT-SALE-WALKIN-1');
  const stockBefore = (
    await prisma.branchStock.findUnique({ where: { branchId_productId: { branchId: branch.id, productId: prod.id } } })
  )!.quantity;
  const cashBefore = (await prisma.paymentAccount.findUnique({ where: { id: cashAcc.id } }))!.currentBalance;

  await expectError(
    () =>
      salesService.postSaleReturn(authAdmin, {
        saleId: walkInSale.id,
        branchId: branch.id,
        shiftId: shift.id,
        refundAmount: 0,
        refundMethod: 'NONE',
        refundAccountId: null,
        reason: 'Walk-in zero refund test',
        idempotencyKey: 'WRT-RET-WALKIN-0',
        lines: [{ productId: prod.id, quantity: 1, condition: 'RESALABLE' }],
      }),
    400,
    'WALKIN_FULL_REFUND_REQUIRED',
    'Walk-in Rs 0 refund on Rs 100 return'
  );
  console.log('PASS [1]: Walk-in Rs 0 refund rejected (400 WALKIN_FULL_REFUND_REQUIRED)');

  await expectError(
    () =>
      salesService.postSaleReturn(authAdmin, {
        saleId: walkInSale.id,
        branchId: branch.id,
        shiftId: shift.id,
        refundAmount: 50,
        refundMethod: 'CASH',
        refundAccountId: cashAcc.id,
        reason: 'Walk-in partial refund test',
        idempotencyKey: 'WRT-RET-WALKIN-50',
        lines: [{ productId: prod.id, quantity: 1, condition: 'RESALABLE' }],
      }),
    400,
    'WALKIN_FULL_REFUND_REQUIRED',
    'Walk-in Rs 50 refund on Rs 100 return'
  );
  console.log('PASS [2]: Walk-in Rs 50 refund rejected (400 WALKIN_FULL_REFUND_REQUIRED)');

  // Confirm atomicity: zero SaleReturn, stock & cash unchanged
  assert.equal(await prisma.saleReturn.count({ where: { saleId: walkInSale.id } }), 0);
  assert.equal(
    (await prisma.branchStock.findUnique({ where: { branchId_productId: { branchId: branch.id, productId: prod.id } } }))!.quantity,
    stockBefore
  );
  assert.equal((await prisma.paymentAccount.findUnique({ where: { id: cashAcc.id } }))!.currentBalance, cashBefore);

  // Case 3: Missing refundAccountId when refundAmount > 0
  for (const accId of ['', null, undefined]) {
    await expectError(
      () =>
        salesService.postSaleReturn(authAdmin, {
          saleId: walkInSale.id,
          branchId: branch.id,
          shiftId: shift.id,
          refundAmount: 100,
          refundMethod: 'CASH',
          refundAccountId: accId as any,
          reason: 'Missing account test',
          idempotencyKey: `WRT-RET-NOACC-${String(accId)}`,
          lines: [{ productId: prod.id, quantity: 1, condition: 'RESALABLE' }],
        }),
      400,
      'REFUND_ACCOUNT_REQUIRED',
      `Missing refundAccountId (${String(accId)})`
    );
  }
  console.log('PASS [3]: Missing refundAccountId ("", null, undefined) rejected (400 REFUND_ACCOUNT_REQUIRED)');

  // Case 4: Valid full refund (Rs 100) on Walk-in sale
  const fullRet = await salesService.postSaleReturn(authAdmin, {
    saleId: walkInSale.id,
    branchId: branch.id,
    shiftId: shift.id,
    refundAmount: 100,
    refundMethod: 'CASH',
    refundAccountId: cashAcc.id,
    reason: 'Valid full walk-in refund',
    idempotencyKey: 'WRT-RET-WALKIN-100',
    lines: [{ productId: prod.id, quantity: 1, condition: 'RESALABLE' }],
  });
  const accLedgerFull = await prisma.accountLedgerEntry.findMany({
    where: { sourceModule: 'SALE_RETURN', sourceId: fullRet.id },
  });
  assert.equal(accLedgerFull.length, 1);
  assert.equal(Number(accLedgerFull[0].debit), 100);
  assert.equal((await prisma.paymentAccount.findUnique({ where: { id: cashAcc.id } }))!.currentBalance, cashBefore - 100);
  assert.equal(
    (await prisma.branchStock.findUnique({ where: { branchId_productId: { branchId: branch.id, productId: prod.id } } }))!.quantity,
    stockBefore + 1
  );
  console.log('PASS [4]: Valid walk-in full refund Rs 100 posted atomically (ledger Dr 100, stock +1, cash -100)');

  // Case 5a: Registered customer A — fully paid sale (Rs 100), return with Rs 0 refund (store credit)
  const regSaleZero = await createPaidSale(customerA, 'WRT-SALE-REG-0');
  const ledABefore = await customerService.getCustomerLedger(authAdmin, customerA.id, branch.id);
  assert.equal(ledABefore.closingBalance, 0);
  const regRetZero = await salesService.postSaleReturn(authAdmin, {
    saleId: regSaleZero.id,
    branchId: branch.id,
    shiftId: shift.id,
    refundAmount: 0,
    refundMethod: 'NONE',
    refundAccountId: null,
    reason: 'Registered customer store credit return',
    idempotencyKey: 'WRT-RET-REG-0',
    lines: [{ productId: prod.id, quantity: 1, condition: 'RESALABLE' }],
  });
  const ledAAfter = await customerService.getCustomerLedger(authAdmin, customerA.id, branch.id);
  const retAEntries = ledAAfter.entries.filter((e: any) => e.referenceNo === regRetZero.returnNo);
  assert.equal(retAEntries.length, 1);
  assert.equal(retAEntries[0].entryType, 'RETURN_CREDIT');
  assert.equal(Number(retAEntries[0].debit), 0);
  assert.equal(Number(retAEntries[0].credit), 100);
  assert.equal(ledAAfter.closingBalance, -100);
  console.log(
    `PASS [5a]: Customer A before=${ledABefore.closingBalance}, after=${ledAAfter.closingBalance} (RETURN_CREDIT dr=0 cr=100, remaining credit Rs 100, ref=${regRetZero.returnNo})`
  );
  console.log(
    '  Entries A:',
    JSON.stringify(ledAAfter.entries.map((e: any) => ({ type: e.entryType, dr: e.debit, cr: e.credit, bal: e.runningBalance })))
  );

  // Case 5b: Fresh registered customer B — fully paid sale (Rs 100), return Rs 100 with Rs 50 cash refund
  const regSaleHalf = await createPaidSale(customerB, 'WRT-SALE-REG-50');
  const ledBBefore = await customerService.getCustomerLedger(authAdmin, customerB.id, branch.id);
  assert.equal(ledBBefore.closingBalance, 0);
  const regRetHalf = await salesService.postSaleReturn(authAdmin, {
    saleId: regSaleHalf.id,
    branchId: branch.id,
    shiftId: shift.id,
    refundAmount: 50,
    refundMethod: 'CASH',
    refundAccountId: cashAcc.id,
    reason: 'Registered customer partial refund + credit',
    idempotencyKey: 'WRT-RET-REG-50',
    lines: [{ productId: prod.id, quantity: 1, condition: 'RESALABLE' }],
  });
  const ledBAfter = await customerService.getCustomerLedger(authAdmin, customerB.id, branch.id);
  const retBEntries = ledBAfter.entries.filter((e: any) => e.referenceNo === regRetHalf.returnNo);
  assert.equal(retBEntries.length, 2);
  const rc = retBEntries.find((e: any) => e.entryType === 'RETURN_CREDIT')!;
  const rp = retBEntries.find((e: any) => e.entryType === 'REFUND_PAID')!;
  assert.equal(Number(rc.debit), 0);
  assert.equal(Number(rc.credit), 100);
  assert.equal(Number(rp.debit), 50);
  assert.equal(Number(rp.credit), 0);
  assert.equal(ledBAfter.closingBalance, -50);
  console.log(
    '  Entries B:',
    JSON.stringify(ledBAfter.entries.map((e: any) => ({ type: e.entryType, dr: e.debit, cr: e.credit, bal: e.runningBalance })))
  );
  const regAccHalf = await prisma.accountLedgerEntry.findMany({
    where: { sourceModule: 'SALE_RETURN', sourceId: regRetHalf.id },
  });
  assert.equal(regAccHalf.length, 1);
  assert.equal(Number(regAccHalf[0].debit), 50);

  // Verify Report Center calculation matches (Customer A credit 100 + Customer B credit 50 = 150)
  const report: any = await reportCenterService.getCenterData(authAdmin, { branchId: branch.id });
  const bs = report.financial.balanceSheet;
  assert.equal(bs.assets.customerReceivables, 0);
  assert.equal(bs.liabilities.customerAdvances, 150);
  assert.equal(bs.difference, 0);
  assert.equal(bs.isBalanced, true);
  const custOutB = report.salesCustomers.receivables.find((c: any) => c.customerId === customerB.id);
  assert.equal(custOutB.receivableBalance, 0);
  assert.equal(custOutB.advanceBalance, 50);
  console.log(
    `PASS [5b]: Customer B before=${ledBBefore.closingBalance}, after=${ledBAfter.closingBalance} (RETURN_CREDIT dr=0 cr=100, REFUND_PAID dr=50 cr=0, remaining credit Rs 50, account Dr 50)`
  );
  console.log(
    `PASS [Report]: Customer A advance=100, Customer B advance=${custOutB.advanceBalance}, BS total customerAdvances=${bs.liabilities.customerAdvances}, BS diff=${bs.difference}, balanced=${bs.isBalanced}`
  );
  console.log(
    '  BS Summary:',
    JSON.stringify({
      assets: bs.assets.totalAssets,
      liabilities: bs.liabilities.totalLiabilities,
      equity: bs.equity.totalEquity,
      LplusE: bs.totalLiabilitiesAndEquity,
      diff: bs.difference,
    })
  );

  console.log('\nALL WALK-IN & REGISTERED CUSTOMER RETURN GUARD TESTS PASSED.');
}

main()
  .catch((err) => {
    console.error('TEST FAILED:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
