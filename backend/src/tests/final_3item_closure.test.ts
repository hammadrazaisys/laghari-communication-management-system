import assert from 'node:assert/strict';
import { prisma } from '../config/prisma.js';
import { accountService } from '../services/accountService.js';
import { supplierService } from '../services/supplierService.js';
import { customerService } from '../services/customerService.js';
import { easyLoadAdminService } from '../services/easyLoadAdminService.js';
import { moneyServiceEngine } from '../services/moneyServiceEngine.js';
import { reportService } from '../services/reportService.js';
import { reportCenterService } from '../services/reportCenterService.js';
import type { AuthContext } from '../types/auth.js';

async function expectError(fn: () => Promise<any>, codeOrStatus: string | number, label: string) {
  try {
    await fn();
    assert.fail(`Expected error (${codeOrStatus}) for: ${label}`);
  } catch (err: any) {
    if (typeof codeOrStatus === 'number') {
      assert.equal(
        err?.statusCode,
        codeOrStatus,
        `${label}: expected status ${codeOrStatus}, got ${err?.statusCode} (${err?.message})`
      );
    } else {
      assert.ok(
        err?.code === codeOrStatus || String(err?.message || '').includes(codeOrStatus),
        `${label}: expected code "${codeOrStatus}", got "${err?.code}" (${err?.message})`
      );
    }
  }
}

async function main() {
  const bA = await prisma.branch.create({
    data: { code: 'CL-A', name: 'Closure Branch A', city: 'Karachi', status: 'ACTIVE' },
  });
  const bB = await prisma.branch.create({
    data: { code: 'CL-B', name: 'Closure Branch B', city: 'Lahore', status: 'ACTIVE' },
  });

  const makeUser = (username: string, role: 'SUPER_ADMIN' | 'ADMIN' | 'SALES', branchId: string | null) =>
    prisma.user.create({
      data: {
        username,
        fullName: `User ${username}`,
        passwordHash: 'hash',
        role,
        assignedBranchId: branchId,
        permissions: [],
        status: 'ACTIVE',
      },
    });

  const sa = await makeUser('sa_cl', 'SUPER_ADMIN', null);
  const adminA = await makeUser('admin_cl_a', 'ADMIN', bA.id);
  const adminB = await makeUser('admin_cl_b', 'ADMIN', bB.id);
  const salesA = await makeUser('sales_cl_a', 'SALES', bA.id);

  const authSA: AuthContext = { userId: sa.id, username: sa.username, fullName: sa.fullName, role: 'SUPER_ADMIN', assignedBranchId: null, permissions: [], sessionId: 'c0' };
  const authAdminA: AuthContext = { userId: adminA.id, username: adminA.username, fullName: adminA.fullName, role: 'ADMIN', assignedBranchId: bA.id, permissions: [], sessionId: 'c1' };
  const authAdminB: AuthContext = { userId: adminB.id, username: adminB.username, fullName: adminB.fullName, role: 'ADMIN', assignedBranchId: bB.id, permissions: [], sessionId: 'c2' };
  const authSalesA: AuthContext = { userId: salesA.id, username: salesA.username, fullName: salesA.fullName, role: 'SALES', assignedBranchId: bA.id, permissions: [], sessionId: 'c3' };

  // =========================================================================
  // 1. BALANCE SHEET: EASY LOAD PACKAGE FIFO + OPENING EQUITY + HONEST DIFF
  // =========================================================================
  const tillA = await accountService.createAccount(authSA, {
    name: 'Cash Till A',
    type: 'PHYSICAL_CASH',
    provider: 'Cash',
    accountNumber: 'CL-TILL-A',
    branchId: bA.id,
    openingBalance: 1000,
    assignedUserIds: [salesA.id],
  });
  const walletA = await accountService.createAccount(authSA, {
    name: 'JazzCash A',
    type: 'JAZZCASH',
    provider: 'JazzCash',
    accountNumber: '03001112223',
    branchId: bA.id,
    openingBalance: 500,
    assignedUserIds: [salesA.id],
  });
  const loadWalletA = await accountService.createAccount(authSA, {
    name: 'Load Wallet A',
    type: 'LOAD_WALLET',
    provider: 'Jazz',
    accountNumber: 'LW-CL-A',
    branchId: bA.id,
    openingBalance: 0,
    assignedUserIds: [salesA.id],
  });

  // Opening supplier payable (200), customer receivable (150), EL vendor payable (50), retail inventory (200)
  await supplierService.createSupplier(authSA, {
    name: 'Open Sup',
    phone: '03009998881',
    openingBalance: 200,
    branchId: bA.id,
  });
  await customerService.createCustomer(authSA, {
    name: 'Open Cust',
    mobile: '03009998882',
    customerType: 'REGULAR',
    openingBalance: 150,
    branchId: bA.id,
  });
  const elVendor = await easyLoadAdminService.createVendor(authSA, {
    code: 'ELV-CL-01',
    name: 'Open EL Vendor',
    phone: '03009998883',
    openingBalance: 50,
    branchId: bA.id,
  });

  const cat = await prisma.category.create({ data: { name: 'Phones' } });
  const brand = await prisma.brand.create({ data: { name: 'TestBrand' } });
  const unit = await prisma.unit.create({ data: { name: 'Piece', shortName: 'pc' } });
  const prod = await prisma.product.create({
    data: {
      sku: 'CL-OPEN-1',
      name: 'Opening Item',
      categoryId: cat.id,
      brandId: brand.id,
      unitId: unit.id,
      defaultPurchaseCost: 100,
      defaultSellingPrice: 200,
      reorderLevel: 1,
    },
  });
  await prisma.branchStock.create({ data: { branchId: bA.id, productId: prod.id, quantity: 2 } });
  await prisma.fifoCostLayer.create({
    data: {
      branchId: bA.id,
      productId: prod.id,
      initialQty: 2,
      remainingQty: 2,
      unitCost: 100,
      sourceType: 'OPENING',
      sourceReference: 'OPEN-INV-CL',
    },
  });

  const bsOpen = (await reportCenterService.getCenterData(authSA, { branchId: bA.id })).financial.balanceSheet;
  // Assets: Cash 1000 + JC 500 + RetailInv 200 + CustRec 150 = 1850
  // Liab: Sup 200 + ELVendor 50 = 250
  // Opening Equity: 1500 + 200 + 150 - 200 - 50 = 1600
  assert.equal(bsOpen.assets.totalAssets, 1850);
  assert.equal(bsOpen.liabilities.totalLiabilities, 250);
  assert.equal(bsOpen.equity.openingCapitalAndSeedBaseline, 1600);
  assert.equal(bsOpen.difference, 0);
  assert.equal(bsOpen.isBalanced, true);

  // Easy Load Package with wildly different defaultCost (999) to prove FIFO purchase layers are used
  const net = await moneyServiceEngine.createEasyLoadNetwork(authSA, { code: 'JAZZ', name: 'Jazz', commissionRate: 2 });
  const pkg = await easyLoadAdminService.createPackage(authSA, {
    networkId: net.id,
    code: 'CL-PKG-1',
    name: 'Closure Weekly',
    packageType: 'HYBRID',
    faceValue: 100,
    defaultCost: 999,
    defaultSalePrice: 130,
    status: 'ACTIVE',
  });

  const shiftA = await prisma.shift.create({
    data: { shiftNo: 'SHF-CL-1', branchId: bA.id, userId: salesA.id, counterName: 'C1', status: 'ACTIVE', openingCash: 1000 },
  });

  // Two distinct cost layers: 5 @ 90 (=450), then 5 @ 110 (=550)
  await easyLoadAdminService.postVendorPurchase(authSA, {
    branchId: bA.id,
    vendorId: elVendor.id,
    networkId: net.id,
    purchaseType: 'PACKAGE',
    packageId: pkg.id,
    packageQuantity: 5,
    unitCost: 90,
    purchaseCost: 450,
    faceValue: 500,
    paidAmount: 0,
    idempotencyKey: 'cl-pkg-p1',
  });
  await easyLoadAdminService.postVendorPurchase(authSA, {
    branchId: bA.id,
    vendorId: elVendor.id,
    networkId: net.id,
    purchaseType: 'PACKAGE',
    packageId: pkg.id,
    packageQuantity: 5,
    unitCost: 110,
    purchaseCost: 550,
    faceValue: 500,
    paidAmount: 0,
    idempotencyKey: 'cl-pkg-p2',
  });

  // Sell 6 units at Rs 130 -> consumes 5 @ 90 + 1 @ 110 = 560 COGS, margin = 220
  // Remaining 4 units strictly @ 110 = Rs 440
  await moneyServiceEngine.postEasyLoad(authSalesA, {
    branchId: bA.id,
    networkId: net.id,
    saleType: 'PACKAGE',
    packageId: pkg.id,
    packageQuantity: 6,
    customerPhone: '03001234567',
    loadAmount: 600,
    customerPaid: 780,
    cashAccountId: tillA.id,
    walletAccountId: loadWalletA.id,
    shiftId: shiftA.id,
    idempotencyKey: 'cl-pkg-s1',
  });

  const bsPkg = (await reportCenterService.getCenterData(authSA, { branchId: bA.id })).financial.balanceSheet;
  assert.equal(bsPkg.assets.easyLoadPackageStockValue, 440, 'Remaining 4 units must be valued at FIFO layer 2 (4 × 110 = 440), NOT defaultCost 999 or avg 100');
  const pkgLine = bsPkg.assets.items.find((i: any) => i.accountCode === '1210');
  assert.equal(pkgLine?.amount, 440, 'Balance sheet line 1210 matches FIFO package stock value');
  assert.equal(bsPkg.equity.currentPeriodOperatingProfit, 220);
  assert.equal(bsPkg.difference, 0, 'Package stock FIFO purchase & sale must balance exactly to 0');
  assert.equal(bsPkg.isBalanced, true);

  // Period filter (from=tomorrow, to=tomorrow) must NOT break Balance Sheet cumulative profit
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const centerFuture = await reportCenterService.getCenterData(authSA, { branchId: bA.id, from: tomorrow, to: tomorrow });
  assert.equal(centerFuture.financial.incomeStatement.totalIncome, 0, 'Period Income Statement respects date filter');
  assert.equal(centerFuture.financial.balanceSheet.equity.currentPeriodOperatingProfit, 220, 'Balance Sheet profit stays cumulative through asOfDate');
  assert.equal(centerFuture.financial.balanceSheet.difference, 0);
  assert.equal(centerFuture.financial.balanceSheet.isBalanced, true);

  // Purchase discount recognition: faceValue 500 vs cost 480 (+20 discount recognized in P&L/Equity, wallet stays 500 face value)
  await easyLoadAdminService.postVendorPurchase(authSA, {
    branchId: bA.id,
    vendorId: elVendor.id,
    networkId: net.id,
    purchaseType: 'LOAD',
    walletAccountId: loadWalletA.id,
    faceValue: 500,
    purchaseCost: 480,
    paidAmount: 0,
    idempotencyKey: 'cl-load-disc',
  });
  const centerDisc = await reportCenterService.getCenterData(authSA, { branchId: bA.id });
  const bsDisc = centerDisc.financial.balanceSheet;
  const incDisc = centerDisc.financial.incomeStatement;
  const tbDisc = centerDisc.financial.trialBalance;
  const pnlDisc = await reportService.getProfitAndLoss(authSA, { branchId: bA.id });
  assert.equal(bsDisc.assets.easyLoadOperationalFaceValue, 500, 'Wallet keeps operational face value 500');
  assert.equal(bsDisc.assets.easyLoadCostBasis, 480, 'Implied cost basis is 480');
  assert.equal(incDisc.easyLoadPurchaseDiscounts, 20);
  assert.equal(incDisc.easyLoadVendorReturnLosses, 0);
  assert.equal(incDisc.operatingProfit, 240, '220 pkg margin + 20 load discount = 240');
  assert.equal(pnlDisc.netOperatingProfit, 240, 'reportService P&L matches reportCenter P&L');
  assert.equal(bsDisc.difference, 0, 'Recognized purchase discount balances Balance Sheet to 0');
  assert.equal(bsDisc.isBalanced, true);
  assert.equal(tbDisc.difference, 0, 'Trial Balance Dr = Cr = 0 diff');
  assert.equal(tbDisc.isBalanced, true);
  const floatLine = bsDisc.assets.items.find((i: any) => i.accountCode === '1040');
  assert.ok(String(floatLine?.note || '').includes('+20'), 'Line 1040 discloses recognized discount vs cost basis');

  // Partial vendor return loss: return faceValue 50 for vendor credit 45 (-5 loss)
  await easyLoadAdminService.postVendorReturn(authSA, elVendor.id, {
    branchId: bA.id,
    walletAccountId: loadWalletA.id,
    networkId: net.id,
    faceValue: 50,
    creditAmount: 45,
    reason: 'Partial cost-based return loss test',
    idempotencyKey: 'cl-load-ret-loss',
  });
  const centerRet = await reportCenterService.getCenterData(authSA, { branchId: bA.id });
  const bsRet = centerRet.financial.balanceSheet;
  const incRet = centerRet.financial.incomeStatement;
  const tbRet = centerRet.financial.trialBalance;
  const pnlRet = await reportService.getProfitAndLoss(authSA, { branchId: bA.id });
  assert.equal(bsRet.assets.easyLoadOperationalFaceValue, 450, 'Wallet reduced by returned face value 50 -> 450');
  assert.equal(bsRet.assets.easyLoadCostBasis, 435, 'Implied cost basis 480 - 45 = 435');
  assert.equal(incRet.easyLoadPurchaseDiscounts, 20);
  assert.equal(incRet.easyLoadVendorReturnLosses, 5);
  assert.equal(incRet.easyLoadNetLoadAdjustment, 15, 'Net +20 - 5 = +15');
  assert.equal(incRet.operatingProfit, 235, '220 + 20 - 5 = 235');
  assert.equal(pnlRet.easyLoadVendorReturnLosses, 5);
  assert.equal(pnlRet.netOperatingProfit, 235, 'reportService P&L matches reportCenter after return loss');
  assert.equal(bsRet.difference, 0, 'Return loss keeps Balance Sheet exactly balanced at 0');
  assert.equal(bsRet.isBalanced, true);
  assert.equal(tbRet.difference, 0, 'Trial Balance stays balanced after return loss');
  assert.equal(tbRet.isBalanced, true);
  const tb4050 = tbRet.rows.find((r: any) => r.accountCode === '4050');
  const tb5030 = tbRet.rows.find((r: any) => r.accountCode === '5030');
  assert.equal(tb4050?.closingCredit, 20);
  assert.equal(tb5030?.closingDebit, 5);

  // Purchase premium edge case: faceValue 100 vs cost 105 (-5 premium on debit side 5030)
  await easyLoadAdminService.postVendorPurchase(authSA, {
    branchId: bA.id,
    vendorId: elVendor.id,
    networkId: net.id,
    purchaseType: 'LOAD',
    walletAccountId: loadWalletA.id,
    faceValue: 100,
    purchaseCost: 105,
    paidAmount: 0,
    idempotencyKey: 'cl-load-prem',
  });
  const centerPrem = await reportCenterService.getCenterData(authSA, { branchId: bA.id });
  assert.equal(centerPrem.financial.incomeStatement.easyLoadVendorReturnLosses, 10, '5 return loss + 5 purchase premium = 10');
  assert.equal(centerPrem.financial.incomeStatement.operatingProfit, 230);
  assert.equal(centerPrem.financial.balanceSheet.difference, 0);
  assert.equal(centerPrem.financial.balanceSheet.isBalanced, true);
  assert.equal(centerPrem.financial.trialBalance.difference, 0);

  // Date-filter check: future range yields 0 period income while cumulative BS stays balanced at 0
  const centerFuture2 = await reportCenterService.getCenterData(authSA, { branchId: bA.id, from: tomorrow, to: tomorrow });
  assert.equal(centerFuture2.financial.incomeStatement.totalIncome, 0);
  assert.equal(centerFuture2.financial.balanceSheet.equity.currentPeriodOperatingProfit, 230);
  assert.equal(centerFuture2.financial.balanceSheet.difference, 0);
  assert.equal(centerFuture2.financial.balanceSheet.isBalanced, true);

  // Unpaired vendor return (missing wallet debit) must NOT be fabricated; BS honestly goes out of balance
  await prisma.easyLoadVendorLedgerEntry.create({
    data: {
      branchId: bA.id,
      vendorId: elVendor.id,
      entryType: 'RETURN',
      referenceNo: 'ELVR-UNPAIRED-TEST',
      description: 'Simulated unpaired vendor credit without wallet debit',
      debit: 0,
      credit: 10,
      runningBalance: 0,
      actorUserId: sa.id,
    },
  });
  const bsUnpaired = (await reportCenterService.getCenterData(authSA, { branchId: bA.id })).financial.balanceSheet;
  assert.equal(bsUnpaired.isBalanced, false, 'Unpaired vendor return must NOT be hidden by a plug');
  assert.equal(bsUnpaired.difference, 10, 'Unpaired Rs 10 liability reduction exposes +10 BS diff');
  const unpairedFloatNote = String(bsUnpaired.assets.items.find((i: any) => i.accountCode === '1040')?.note || '');
  assert.ok(unpairedFloatNote.includes('1 vendor return(s) lack a paired LOAD_WALLET debit'), 'Line 1040 warns about unpaired return');

  // Missing OPENING_BALANCE ledger disclosure (no fabricated ledger row)
  await prisma.paymentAccount.create({
    data: {
      name: 'Legacy Missing Open Acc',
      type: 'BANK',
      provider: 'HBL',
      accountNumber: 'LEG-001',
      branchId: bA.id,
      openingBalance: 1000,
      currentBalance: 1000,
      createdById: sa.id,
    },
  });
  const bsMiss = (await reportCenterService.getCenterData(authSA, { branchId: bA.id })).financial.balanceSheet;
  const openLine = bsMiss.equity.items.find((i: any) => i.accountCode === '3010');
  assert.ok(String(openLine?.note || '').includes('Legacy Missing Open Acc'), 'Line 3010 discloses missing opening ledger entry');
  assert.ok(String(openLine?.note || '').includes('No ledger entry was fabricated'));
  console.log('PASS: 1. Balance Sheet FIFO package valuation, purchase discounts, return losses, premiums, unpaired warning & opening disclosures');

  // =========================================================================
  // 2. masterAccountId RBAC ON CREATE & UPDATE
  // =========================================================================
  await expectError(
    () =>
      accountService.createAccount(authAdminA, {
        name: 'Admin Shared Try',
        type: 'BANK',
        provider: 'Meezan',
        accountNumber: 'ADM-01',
        branchId: bA.id,
        openingBalance: 0,
        masterAccountId: 'MEZ-CL-01',
      }),
    403,
    'ADMIN cannot link masterAccountId on createAccount'
  );

  const bankA = await accountService.createAccount(authSA, {
    name: 'Meezan Slice A',
    type: 'BANK',
    provider: 'Meezan',
    accountNumber: 'MEZ-111',
    branchId: bA.id,
    openingBalance: 100,
    masterAccountId: 'MEZ-CL-01',
  });
  const bankBStandalone = await accountService.createAccount(authSA, {
    name: 'Meezan Slice B',
    type: 'BANK',
    provider: 'Meezan',
    accountNumber: 'MEZ-111',
    branchId: bB.id,
    openingBalance: 250,
  });
  assert.equal(bankBStandalone.masterAccountId, null);

  await expectError(
    () => accountService.updateAccount(authAdminB, bankBStandalone.id, { masterAccountId: 'MEZ-CL-01' }),
    403,
    'ADMIN cannot link masterAccountId on updateAccount'
  );
  await expectError(
    () => accountService.updateAccount(authSA, tillA.id, { masterAccountId: 'MEZ-CL-01' }),
    'INVALID_SHARED_ACCOUNT_TYPE',
    'SUPER_ADMIN cannot link PHYSICAL_CASH to masterAccountId via updateAccount'
  );
  await expectError(
    () => accountService.updateAccount(authSA, loadWalletA.id, { masterAccountId: 'MEZ-CL-01' }),
    'INVALID_SHARED_ACCOUNT_TYPE',
    'SUPER_ADMIN cannot link LOAD_WALLET to masterAccountId via updateAccount'
  );

  await accountService.updateAccount(authSA, bankBStandalone.id, { masterAccountId: 'MEZ-CL-01' });
  let masters = await accountService.listSharedMasters(authSA);
  let mez = masters.find((m) => m.masterAccountId === 'MEZ-CL-01');
  assert.equal(mez?.slices.length, 2);
  assert.equal(mez?.companyTotalBalance, 350);

  // Unlink back to standalone via empty string
  const unlinked = await accountService.updateAccount(authSA, bankBStandalone.id, { masterAccountId: '' });
  assert.equal(unlinked.masterAccountId, null);
  masters = await accountService.listSharedMasters(authSA);
  mez = masters.find((m) => m.masterAccountId === 'MEZ-CL-01');
  assert.equal(mez?.slices.length, 1);
  assert.equal(bankA.masterAccountId, 'MEZ-CL-01');
  console.log('PASS: 2. masterAccountId RBAC (ADMIN 403, CASH/LOAD_WALLET 400, SA link/unlink works)');

  // =========================================================================
  // 3. MONEY SERVICE DETAIL REVERSAL STATUS & REQUEST LIFECYCLE
  // =========================================================================
  const msTxn = await moneyServiceEngine.postMoneyService(authSalesA, {
    branchId: bA.id,
    providerName: 'JazzCash',
    serviceType: 'SEND_MONEY',
    direction: 'OUTBOUND',
    principalAmount: 100,
    serviceChargeOverride: 10,
    cashAccountId: tillA.id,
    digitalAccountId: walletA.id,
    recipientPhone: '03005556667',
  });

  let detail = await moneyServiceEngine.getTransactionById(authSalesA, msTxn.id);
  assert.equal(detail.reversalStatus, 'NONE');
  assert.equal(detail.reversalRequest, null);

  await expectError(
    () => moneyServiceEngine.getTransactionById(authAdminB, msTxn.id),
    403,
    'Cross-branch ADMIN blocked from getTransactionById'
  );

  const req1 = await moneyServiceEngine.createReversalRequest(authSalesA, {
    transactionId: msTxn.id,
    reason: 'Wrong destination phone',
    idempotencyKey: 'cl-msrev-1',
  });
  await expectError(
    () => moneyServiceEngine.createReversalRequest(authSalesA, { transactionId: msTxn.id, reason: 'Second dup' }),
    'DUPLICATE_PENDING_REQUEST',
    'Duplicate pending request blocked'
  );

  detail = await moneyServiceEngine.getTransactionById(authSalesA, msTxn.id);
  assert.equal(detail.reversalStatus, 'REQUESTED');
  assert.equal(detail.reversalRequest?.id, req1.id);
  assert.equal(detail.reversalRequest?.requestedByName, salesA.fullName);

  await moneyServiceEngine.rejectReversalRequest(authAdminA, req1.id, { resolutionNotes: 'Need customer confirmation' });
  detail = await moneyServiceEngine.getTransactionById(authSalesA, msTxn.id);
  assert.equal(detail.reversalStatus, 'REJECTED');
  assert.equal(detail.reversalRequest?.reviewedByName, adminA.fullName);
  assert.equal(detail.reversalRequest?.resolutionNotes, 'Need customer confirmation');

  const req2 = await moneyServiceEngine.createReversalRequest(authSalesA, {
    transactionId: msTxn.id,
    reason: 'Customer confirmed wrong number',
    idempotencyKey: 'cl-msrev-2',
  });
  detail = await moneyServiceEngine.getTransactionById(authAdminA, msTxn.id);
  assert.equal(detail.reversalStatus, 'REQUESTED');
  assert.equal(detail.reversalRequest?.id, req2.id);

  await moneyServiceEngine.approveReversalRequest(authSA, req2.id, { resolutionNotes: 'Approved' });
  detail = await moneyServiceEngine.getTransactionById(authSalesA, msTxn.id);
  assert.equal(detail.status, 'REVERSED');
  assert.equal(detail.reversalStatus, 'REVERSED');
  assert.equal(detail.reversedByName, sa.fullName);
  assert.ok(detail.reversal?.id);

  await expectError(
    () => moneyServiceEngine.createReversalRequest(authSalesA, { transactionId: msTxn.id, reason: 'After reversed' }),
    'ALREADY_REVERSED',
    'Reversal request blocked after reversal'
  );
  console.log('PASS: 3. Money Service detail reversal lifecycle (NONE → REQUESTED → REJECTED → REQUESTED → REVERSED, RBAC, dup block)');

  console.log('ALL 3 FINAL CLOSURE DISPOSABLE-DB TESTS PASSED!');
}

main()
  .catch((err) => {
    console.error('CLOSURE TEST FAILED:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
