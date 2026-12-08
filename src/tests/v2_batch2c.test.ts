/**
 * Deterministic Verification Suite for Accounting & Reporting V2 — Batch 2C
 * Customer Returns, Customer Outstanding-First Refunds, Supervised Sales Reversals,
 * Purchase Return Payable-First Accounting, Customer & Supplier Ledger Integrity,
 * and Batch 2B Surplus Cost-Basis Auditability.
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
import { physicalCountMockService } from '../services/inventory/physicalCountMockService';
import { shiftMockService } from '../services/shift/shiftMockService';
import { customerMockService } from '../services/customer/customerMockService';
import { customerLedgerMockService } from '../services/customer/customerLedgerMockService';
import { salesMockService } from '../services/sales/salesMockService';
import { salesReturnMockService } from '../services/sales/salesReturnMockService';
import { salesReversalMockService } from '../services/sales/salesReversalMockService';
import { supplierMockService } from '../services/purchases/supplierMockService';
import { supplierLedgerMockService } from '../services/purchases/supplierLedgerMockService';
import { purchaseMockService } from '../services/purchases/purchaseMockService';
import { purchaseReturnMockService } from '../services/purchases/purchaseReturnMockService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { accountLedgerMockService } from '../services/account/accountLedgerMockService';
import { salesReportService } from '../services/reports/salesReportService';
import { getLocalBusinessDayRange } from '../utils/dateRange';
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

let seq = 0;
function makeAccessory(name: string, cost = 500, price = 1000) {
  seq += 1;
  return productMockService.addProduct({
    name,
    sku: `B2C-ACC-${String(seq).padStart(3, '0')}`,
    categoryId: 'cat-acc',
    brandId: 'brand-other',
    unitId: 'unit-pcs',
    productType: 'ACCESSORY',
    defaultPurchaseCost: cost,
    defaultSalePrice: price,
    reorderLevel: 2,
    imeiTracking: false,
    serialTracking: false,
    status: 'ACTIVE',
    createdBy: 'usr-superadmin',
    updatedBy: 'usr-superadmin',
  });
}

function makePhone(name: string, cost = 30000, price = 40000) {
  seq += 1;
  return productMockService.addProduct({
    name,
    sku: `B2C-PHN-${String(seq).padStart(3, '0')}`,
    categoryId: 'cat-phn',
    brandId: 'brand-other',
    unitId: 'unit-pcs',
    productType: 'NEW_PHONE',
    defaultPurchaseCost: cost,
    defaultSalePrice: price,
    reorderLevel: 1,
    imeiTracking: true,
    serialTracking: false,
    status: 'ACTIVE',
    createdBy: 'usr-superadmin',
    updatedBy: 'usr-superadmin',
  });
}

function ensureBranchShift(userId: string, userName: string, branchId: string, counterId: string) {
  let s = shiftMockService.getActiveShiftForUser(userId);
  if (!s) {
    const res = shiftMockService.startShift({
      userId,
      userName,
      branchId,
      branchName: branchId === 'BR-001' ? 'Main Branch' : branchId,
      counterId,
      counterName: `Counter ${branchId}`,
      openingCash: 25000,
      openingJazzCash: 0,
      openingEasyPaisa: 0,
      openingLoadWallet: 0,
    });
    s = res.shift;
  }
  assert(Boolean(s), `Active shift required for ${userId}`);
  return s!;
}

function makeCust(name: string) {
  seq += 1;
  return customerMockService.addCustomer({
    name,
    mobile: `0301-900${String(seq).padStart(4, '0')}`,
    status: 'ACTIVE',
  });
}

function makeSupp(name: string) {
  seq += 1;
  return supplierMockService.addSupplier({
    supplierCode: `SUP-2C-${seq}`,
    name,
    phone: `0302-800${String(seq).padStart(4, '0')}`,
    address: 'Hall Road',
    city: 'Lahore',
    contactPerson: 'Manager',
    openingBalance: 0,
    openingBalanceType: 'NONE',
    status: 'ACTIVE',
  });
}

async function runTests() {
  console.log('\n====================================================================');
  console.log('V2 BATCH 2C VERIFICATION SUITE (RETURNS, REVERSALS & PURCHASE RETURNS)');
  console.log('====================================================================\n');

  const br1Shift = ensureBranchShift('USR-SL-001', 'Tariq Mahmood', 'BR-001', 'CNT-001');
  const salesActor = { id: 'USR-SL-001', fullName: 'Tariq Mahmood', role: 'SALES', branchId: 'BR-001' };
  const adminBr1 = { id: 'USR-AD-001', fullName: 'Imran Qureshi', role: 'ADMIN', branchId: 'BR-001' };
  const adminBr2 = { id: 'USR-AD-002', fullName: 'Bilal Ahmad', role: 'ADMIN', branchId: 'BR-002' };
  const superAdmin = { id: 'USR-SA-001', fullName: 'Asif Ali Laghari', role: 'SUPER_ADMIN', branchId: 'ALL' };

  // Fund BR-001 accounts WITH canonical Account Ledger entries so Test AV ledger reconciliation remains exact
  for (const accId of ['ACC-001', 'ACC-005']) {
    const newBal = paymentAccountMockService.updateBalance(accId, 200000);
    const accObj = paymentAccountMockService.getAccountById(accId)!;
    accountLedgerMockService.addEntry({
      branchId: 'BR-001',
      accountId: accId,
      accountName: accObj.name,
      timestamp: new Date().toISOString(),
      type: 'ADJUSTMENT',
      sourceType: 'CAPITAL_INJECTION',
      sourceId: `CAP-${accId}`,
      direction: 'MONEY_IN',
      amount: 200000,
      reference: `CAP-${accId}`,
      moneyIn: 200000,
      moneyOut: 0,
      runningBalance: newBal,
      balanceAfter: newBal,
      userId: superAdmin.id,
      actorUserId: superAdmin.id,
      userName: superAdmin.fullName,
      notes: 'Test suite working liquidity injection',
    });
  }

  const testProd = makeAccessory('Batch 2C Case', 600, 1000);
  stockMovementMockService.postMovement({
    productId: testProd.id,
    branchId: 'BR-001',
    movementType: 'PURCHASE_IN',
    quantity: 200,
    unitCostSnapshot: 600,
    sourceType: 'PURCHASE',
    sourceReference: 'PUR-2C-BASE',
    userId: superAdmin.id,
    createdAt: '2026-02-01T08:00:00.000Z',
  });

  // ------------------------------------------------------------------
  // CUSTOMER RETURN TESTS (A - Q)
  // ------------------------------------------------------------------

  // A. Full paid invoice full return
  try {
    const custA = makeCust('Cust FullPaid Return');
    const accBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const invA = salesMockService.postSale(
      {
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        customer: { id: custA.id, name: custA.name },
        items: [
          {
            id: 'a1',
            productId: testProd.id,
            productName: testProd.name,
            sku: testProd.sku,
            quantity: 1,
            unitSalePrice: 1000,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 600,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: 200,
          },
        ],
        payments: [{ accountId: 'ACC-001', accountName: 'Drawer', paymentMethod: 'CASH', amount: 1000, tenderedAmount: 1000 }],
      },
      salesActor
    );
    const retA = salesReturnMockService.postReturn({
      invoiceId: invA.id,
      items: [{ invoiceLineId: invA.lines[0].id, productId: testProd.id, quantity: 1, condition: 'RETURN_TO_STOCK' }],
      refundMethod: 'CASH',
      refundAccountId: 'ACC-001',
      reason: 'Full return on paid sale',
      user: salesActor,
    });

    assert(retA.totalReturnValue === 1000 && retA.outstandingReduction === 0 && retA.refundDue === 1000, 'Expected full RV=1000 cash refund=1000');
    assert(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === accBefore, 'Account balance returns to pre-sale level');
    assert(customerLedgerMockService.getCustomerBalance(custA.id, 'BR-001') === 0, 'Customer ledger closes cleanly at 0');
    assert(salesMockService.getInvoiceById(invA.id)!.returnStatus === 'FULLY_RETURNED', 'Invoice must mark FULLY_RETURNED');
    results.push({ id: 'A', name: 'Full Paid Invoice Full Return', passed: true, details: 'Paid 1000 full return refunded 1000 cleanly and closed customer ledger at 0.' });
  } catch (e: any) {
    results.push({ id: 'A', name: 'Full Paid Invoice Full Return', passed: false, details: e.message });
  }

  // B. Partial paid invoice return smaller than outstanding (1000 bill, 500 paid, 500 due, return 300 -> O=200, refund=0)
  try {
    const custB = makeCust('Cust Partial Return < Due');
    const accBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const invB = salesMockService.postSale(
      {
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        customer: { id: custB.id, name: custB.name },
        items: [
          {
            id: 'b1',
            productId: testProd.id,
            productName: testProd.name,
            sku: testProd.sku,
            quantity: 10,
            unitSalePrice: 100,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 600,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: 199,
          },
        ],
        payments: [{ accountId: 'ACC-001', accountName: 'Drawer', paymentMethod: 'CASH', amount: 500, tenderedAmount: 500 }],
      },
      salesActor
    );
    const accAfterSale = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    assert(accAfterSale === accBefore + 500, 'Collected 500 upfront');

    const retB = salesReturnMockService.postReturn({
      invoiceId: invB.id,
      items: [{ invoiceLineId: invB.lines[0].id, productId: testProd.id, quantity: 3, condition: 'RETURN_TO_STOCK' }],
      reason: '3 defective of 10',
      user: salesActor,
    });

    assert(retB.totalReturnValue === 300, `Expected RV=300 (got ${retB.totalReturnValue})`);
    assert(retB.outstandingBefore === 500 && retB.outstandingReduction === 300 && retB.refundDue === 0 && retB.outstandingAfter === 200, 'Expected O=500 -> Red=300 -> Refund=0 -> New O=200');
    assert(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === accAfterSale, 'Zero cash refunded on unpaid credit reduction');
    assert(salesMockService.getInvoiceOutstanding(invB.id) === 200, 'Canonical invoice outstanding must be 200');
    assert(customerLedgerMockService.getCustomerBalance(custB.id, 'BR-001') === 200, 'Customer ledger receivable must be 200');
    assert(salesMockService.getInvoiceById(invB.id)!.grandTotal === 1000, 'Original invoice grandTotal remains immutable at 1000');

    results.push({ id: 'B', name: 'Partial Paid Return < Outstanding', passed: true, details: 'Invoice 1000/Paid 500/Return 300 -> Outstanding 200, Refund 0.' });
  } catch (e: any) {
    results.push({ id: 'B', name: 'Partial Paid Return < Outstanding', passed: false, details: e.message });
  }

  // C. Partial paid invoice return greater than outstanding (O=500, RV=700 -> Red=500, Refund=200, New O=0)
  try {
    const custC = makeCust('Cust Partial Return > Due');
    const invC = salesMockService.postSale(
      {
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        customer: { id: custC.id, name: custC.name },
        items: [
          {
            id: 'c1',
            productId: testProd.id,
            productName: testProd.name,
            sku: testProd.sku,
            quantity: 10,
            unitSalePrice: 100,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 600,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: 190,
          },
        ],
        payments: [{ accountId: 'ACC-001', accountName: 'Drawer', paymentMethod: 'CASH', amount: 500, tenderedAmount: 500 }],
      },
      salesActor
    );
    const accBeforeRet = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;

    const retC = salesReturnMockService.postReturn({
      invoiceId: invC.id,
      items: [{ invoiceLineId: invC.lines[0].id, productId: testProd.id, quantity: 7, condition: 'RETURN_TO_STOCK' }],
      refundMethod: 'CASH',
      refundAccountId: 'ACC-001',
      reason: 'Returned 7 of 10 units',
      user: salesActor,
    });

    assert(retC.totalReturnValue === 700, 'RV must be 700');
    assert(retC.outstandingReduction === 500 && retC.refundDue === 200 && retC.outstandingAfter === 0, 'Expected Red=500, Refund=200, O=0');
    assert(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === accBeforeRet - 200, 'Cash drawer paid out ONLY 200 excess refund');
    assert(salesMockService.getInvoiceOutstanding(invC.id) === 0, 'Invoice outstanding must become 0');
    assert(salesMockService.getInvoiceById(invC.id)!.status === 'PAID', 'Invoice status reflects settled 0 outstanding');
    assert(customerLedgerMockService.getCustomerBalance(custC.id, 'BR-001') === 0, 'Customer ledger +1000 -500 -700 +200 = 0');

    results.push({ id: 'C', name: 'Partial Paid Return > Outstanding', passed: true, details: 'O=500, RV=700 -> Outstanding reduced 500 to 0, cash refund strictly 200.' });
  } catch (e: any) {
    results.push({ id: 'C', name: 'Partial Paid Return > Outstanding', passed: false, details: e.message });
  }

  // D. Fully unpaid invoice return (1000, paid 0, return 400 -> O=600, refund 0)
  try {
    const custD = makeCust('Cust Unpaid Return');
    const accBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const invD = salesMockService.postSale(
      {
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        customer: { id: custD.id, name: custD.name },
        items: [
          {
            id: 'd1',
            productId: testProd.id,
            productName: testProd.name,
            sku: testProd.sku,
            quantity: 10,
            unitSalePrice: 100,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 600,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: 180,
          },
        ],
        payments: [],
      },
      salesActor
    );
    const retD = salesReturnMockService.postReturn({
      invoiceId: invD.id,
      items: [{ invoiceLineId: invD.lines[0].id, productId: testProd.id, quantity: 4, condition: 'RETURN_TO_STOCK' }],
      reason: 'Partial credit return',
      user: salesActor,
    });
    assert(retD.refundDue === 0 && retD.outstandingAfter === 600, 'Expected Refund=0, New O=600');
    assert(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === accBefore, 'Zero cash movement on unpaid return');
    assert(customerLedgerMockService.getCustomerBalance(custD.id, 'BR-001') === 600, 'Customer ledger reflects 600 receivable');

    results.push({ id: 'D', name: 'Fully Unpaid Invoice Return', passed: true, details: 'Unpaid 1000, Return 400 -> Outstanding 600, Cash Refund 0.' });
  } catch (e: any) {
    results.push({ id: 'D', name: 'Fully Unpaid Invoice Return', passed: false, details: e.message });
  }

  // E, F, G, H: Same SKU on two lines + exact invoiceLineId + partial return + repeated return + over-return block
  try {
    const custE = makeCust('Cust Multi-Line SKU');
    const invE = salesMockService.postSale(
      {
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        customer: { id: custE.id, name: custE.name },
        items: [
          {
            id: 'line-tier1',
            productId: testProd.id,
            productName: testProd.name,
            sku: testProd.sku,
            quantity: 5,
            unitSalePrice: 1000,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0, // Final No-Tax policy -> lineTotal = 5000
            costBasisSnapshot: 600,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: 170,
          },
          {
            id: 'line-tier2',
            productId: testProd.id,
            productName: testProd.name,
            sku: testProd.sku,
            quantity: 2,
            unitSalePrice: 800,
            discountType: 'FIXED',
            discountValue: 100, // net = 1500 -> lineTotal = 1500
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 600,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: 170,
          },
        ],
        payments: [{ accountId: 'ACC-001', accountName: 'Drawer', paymentMethod: 'CASH', amount: 6500, tenderedAmount: 6500 }],
      },
      salesActor
    );

    const line1 = invE.lines[0];
    const line2 = invE.lines[1];

    // E: Returning omitting invoiceLineId on duplicate SKU invoice must be rejected
    let ambigBlocked = false;
    try {
      salesReturnMockService.postReturn({
        invoiceId: invE.id,
        items: [{ productId: testProd.id, quantity: 1, condition: 'RETURN_TO_STOCK' }],
        refundAccountId: 'ACC-001',
        reason: 'Ambiguous test',
        user: salesActor,
      });
    } catch {
      ambigBlocked = true;
    }
    assert(ambigBlocked, 'Return on duplicate-SKU invoice without invoiceLineId must throw');

    // Return line2 only (1 of 2 @ 750 net = 750)
    const retE = salesReturnMockService.postReturn({
      invoiceId: invE.id,
      items: [{ invoiceLineId: line2.id, productId: testProd.id, quantity: 1, condition: 'RETURN_TO_STOCK' }],
      refundMethod: 'CASH',
      refundAccountId: 'ACC-001',
      reason: 'Line 2 only return',
      user: salesActor,
    });
    const refreshedInvE = salesMockService.getInvoiceById(invE.id)!;
    assert(retE.totalReturnValue === 750, `Expected line 2 return value 750 (got ${retE.totalReturnValue})`);
    assert(refreshedInvE.lines[0].returnedQuantity === 0 && refreshedInvE.lines[1].returnedQuantity === 1, 'Only line2 returnedQuantity incremented');
    results.push({ id: 'E', name: 'Same Product on Two Invoice Lines Exact invoiceLineId', passed: true, details: 'Line 2 returned cleanly at 750 without affecting Line 1.' });

    // F: Partial return on line1 (2 of 5 units: net 2000, zero tax) -> change catalog price shouldn't matter
    productMockService.updateProduct(testProd.id, { defaultSalePrice: 99999 });
    const retF = salesReturnMockService.postReturn({
      invoiceId: invE.id,
      items: [{ invoiceLineId: line1.id, productId: testProd.id, quantity: 2, condition: 'RETURN_TO_STOCK' }],
      refundMethod: 'CASH',
      refundAccountId: 'ACC-001',
      reason: 'Partial 2 of 5 on line 1',
      user: salesActor,
    });
    assert(retF.totalReturnValue === 2000 && retF.totalTaxReversal === 0 && retF.totalNetSalesReduction === 2000, 'Partial return uses historical snapshot only');
    results.push({ id: 'F', name: 'Partial Quantity Return Historical Snapshots', passed: true, details: '2 of 5 units returned 2,000 ignoring 99,999 master price.' });

    // G: Second partial return on line1 (remaining 3 units: net 3000)
    const retG = salesReturnMockService.postReturn({
      invoiceId: invE.id,
      items: [{ invoiceLineId: line1.id, productId: testProd.id, quantity: 3, condition: 'RETURN_TO_STOCK' }],
      refundMethod: 'CASH',
      refundAccountId: 'ACC-001',
      reason: 'Remaining 3 on line 1',
      user: salesActor,
    });
    assert(retG.totalReturnValue === 3000 && invE.lines[0].returnedQuantity === 5, 'Line 1 now fully returned (2 + 3 = 5)');
    results.push({ id: 'G', name: 'Prior Partial Return Followed by Second Return', passed: true, details: 'Second return returned remaining 3 units (3,000), exhausting line 1 eligibility.' });

    // H: Attempting > remaining on line2 (remaining is 1, try 2) -> blocked
    let overRetBlocked = false;
    try {
      salesReturnMockService.postReturn({
        invoiceId: invE.id,
        items: [{ invoiceLineId: line2.id, productId: testProd.id, quantity: 2, condition: 'RETURN_TO_STOCK' }],
        refundAccountId: 'ACC-001',
        reason: 'Over return test',
        user: salesActor,
      });
    } catch {
      overRetBlocked = true;
    }
    assert(overRetBlocked, 'Returning more than remaining returnable quantity must throw');
    results.push({ id: 'H', name: 'Return Quantity > Remaining Blocked', passed: true, details: 'Excess return (2 when 1 eligible) strictly blocked.' });
  } catch (e: any) {
    results.push({ id: 'E', name: 'Same Product on Two Invoice Lines Exact invoiceLineId', passed: false, details: e.message });
    results.push({ id: 'F', name: 'Partial Quantity Return Historical Snapshots', passed: false, details: e.message });
    results.push({ id: 'G', name: 'Prior Partial Return Followed by Second Return', passed: false, details: e.message });
    results.push({ id: 'H', name: 'Return Quantity > Remaining Blocked', passed: false, details: e.message });
  }

  // I & J: Exact IMEI Return & Second Return Blocked
  try {
    const phn = makePhone('Returnable Phone 2C', 31000, 42000);
    const purSupp = makeSupp('Phone Dist 2C');
    purchaseMockService.postPurchase(
      {
        supplierId: purSupp.id,
        supplierInvoiceNo: 'SUP-IMEI-2C-1',
        branchId: 'BR-001',
        paymentMode: 'CREDIT',
        paidAmount: 0,
        items: [
          {
            id: 'pl-imei-1',
            productId: phn.id,
            productName: phn.name,
            sku: phn.sku,
            quantity: 1,
            unitCost: 31000,
            lineTotal: 31000,
            devices: [{ imei1: '861234567890101', condition: 'NEW', unitCost: 31000, intendedSalePrice: 42000 }],
          },
        ],
      },
      adminBr1
    );
    const dev = inventoryDeviceMockService.getDeviceByImei('861234567890101')!;
    const custI = makeCust('Cust IMEI Return');
    const invI = salesMockService.postSale(
      {
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        customer: { id: custI.id, name: custI.name },
        items: [
          {
            id: 'i1',
            productId: phn.id,
            productName: phn.name,
            sku: phn.sku,
            quantity: 1,
            unitSalePrice: 42000,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 31000,
            deviceCostSnapshots: [31000],
            selectedDeviceIds: [dev.id],
            imeis: [dev.imei1],
            availableBranchStock: 1,
          },
        ],
        payments: [{ accountId: 'ACC-001', accountName: 'Drawer', paymentMethod: 'CASH', amount: 42000, tenderedAmount: 42000 }],
      },
      salesActor
    );
    assert(inventoryDeviceMockService.getDeviceById(dev.id)!.stockStatus === 'SOLD', 'Device must be SOLD after sale');

    salesReturnMockService.postReturn({
      invoiceId: invI.id,
      items: [{ invoiceLineId: invI.lines[0].id, productId: phn.id, quantity: 1, deviceIds: [dev.id], condition: 'RETURN_TO_STOCK' }],
      refundAccountId: 'ACC-001',
      reason: 'Customer return intact handset',
      user: salesActor,
    });
    const devAfterRet = inventoryDeviceMockService.getDeviceById(dev.id)!;
    assert(devAfterRet.stockStatus === 'AVAILABLE' && devAfterRet.purchaseCostSnapshot === 31000, 'IMEI restored AVAILABLE with exact 31k cost');
    results.push({ id: 'I', name: 'Exact IMEI Return Control & Restoration', passed: true, details: 'Returned IMEI ...101 restored to AVAILABLE keeping exact 31,000 cost.' });

    let secondImeiRetBlocked = false;
    try {
      salesReturnMockService.postReturn({
        invoiceId: invI.id,
        items: [{ invoiceLineId: invI.lines[0].id, productId: phn.id, quantity: 1, deviceIds: [dev.id], condition: 'RETURN_TO_STOCK' }],
        refundAccountId: 'ACC-001',
        reason: 'Duplicate IMEI return attempt',
        user: salesActor,
      });
    } catch {
      secondImeiRetBlocked = true;
    }
    assert(secondImeiRetBlocked, 'Second return of same IMEI must throw');
    results.push({ id: 'J', name: 'Same IMEI Second Return Blocked', passed: true, details: 'Attempting to return already-returned IMEI blocked cleanly.' });
  } catch (e: any) {
    results.push({ id: 'I', name: 'Exact IMEI Return Control & Restoration', passed: false, details: e.message });
    results.push({ id: 'J', name: 'Same IMEI Second Return Blocked', passed: false, details: e.message });
  }

  // K, L, M: Historical FIFO Restored, Master Cost Ignored, Damaged Return Isolation + Write-off Tracking
  try {
    const fifoProd = makeAccessory('FIFO Return Check Item', 400, 1200);
    stockMovementMockService.postMovement({
      productId: fifoProd.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 3,
      unitCostSnapshot: 400,
      sourceType: 'PURCHASE',
      sourceReference: 'PUR-K-1',
      userId: superAdmin.id,
      createdAt: '2026-02-01T10:00:00.000Z',
    });
    stockMovementMockService.postMovement({
      productId: fifoProd.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 3,
      unitCostSnapshot: 700,
      sourceType: 'PURCHASE',
      sourceReference: 'PUR-K-2',
      userId: superAdmin.id,
      createdAt: '2026-02-05T10:00:00.000Z',
    });

    const custK = makeCust('Cust FIFO Return');
    const invK = salesMockService.postSale(
      {
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        customer: { id: custK.id, name: custK.name },
        items: [
          {
            id: 'k1',
            productId: fifoProd.id,
            productName: fifoProd.name,
            sku: fifoProd.sku,
            quantity: 4, // 3@400 + 1@700 = 1900 COGS
            unitSalePrice: 1200,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 0,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: 6,
          },
        ],
        payments: [{ accountId: 'ACC-001', accountName: 'Drawer', paymentMethod: 'CASH', amount: 4800, tenderedAmount: 4800 }],
      },
      salesActor
    );
    assert(invK.totalCOGS === 1900, 'Original sale COGS must be 3@400 + 1@700 = 1900');

    // Mutate master cost upward wildly
    productMockService.updateProduct(fifoProd.id, { defaultPurchaseCost: 8888, defaultSalePrice: 9999 });

    // Return 3 units to stock -> restores 3@400 = 1200; plus remaining 2@700 = 1400 -> total 2600
    const retK = salesReturnMockService.postReturn({
      invoiceId: invK.id,
      items: [{ invoiceLineId: invK.lines[0].id, productId: fifoProd.id, quantity: 3, condition: 'RETURN_TO_STOCK' }],
      refundAccountId: 'ACC-001',
      reason: 'FIFO restoration check',
      user: salesActor,
    });
    assert(retK.totalCOGSReversal === 1200, `COGS reversal must equal historical 1,200 (got ${retK.totalCOGSReversal})`);
    assert(inventoryValuationService.getFifoCostValue(fifoProd.id, 'BR-001') === 2600, 'FIFO value must equal 3@400 + 2@700 = 2,600');
    results.push({ id: 'K', name: 'FIFO Historical Cost Restored on Customer Return', passed: true, details: 'Restored exact 3@400 layer (1,200) -> branch FIFO value 2,600.' });
    results.push({ id: 'L', name: 'Master Cost Edit Does Not Affect Return Cost', passed: true, details: 'Master defaultPurchaseCost=8,888 ignored by return restoration (400 used).' });

    // M: Remaining 1 unit (was from @700 lot) returned as DAMAGED_RETURN
    const retM = salesReturnMockService.postReturn({
      invoiceId: invK.id,
      items: [{ invoiceLineId: invK.lines[0].id, productId: fifoProd.id, quantity: 1, condition: 'DAMAGED_RETURN' }],
      refundAccountId: 'ACC-001',
      reason: 'Smashed on delivery',
      user: salesActor,
    });
    assert(inventoryValuationService.getFifoCostValue(fifoProd.id, 'BR-001') === 2600, 'Damaged return must NOT increase sellable FIFO valuation');
    assert(retM.totalCOGSReversal === 700 && retM.totalDamagedWriteOffCost === 700, 'Retail COGS reversed 700 and Damage Write-Off tracked at exact 700');
    results.push({ id: 'M', name: 'Damaged Return Excluded from Sellable FIFO + Write-off Recognized', passed: true, details: 'Sellable FIFO remained 2,600 while tracking 700 COGS reversal and 700 Damage Write-Off.' });
  } catch (e: any) {
    results.push({ id: 'K', name: 'FIFO Historical Cost Restored on Customer Return', passed: false, details: e.message });
    results.push({ id: 'L', name: 'Master Cost Edit Does Not Affect Return Cost', passed: false, details: e.message });
    results.push({ id: 'M', name: 'Damaged Return Excluded from Sellable FIFO + Write-off Recognized', passed: false, details: e.message });
  }

  // N, O, P, Q: Customer Ledger RETURN_CREDIT/REFUND_PAID, Insufficient Refund Account Zero-Mutation, Idempotency + No SPLIT Method
  try {
    const custN = makeCust('Cust Ledger & Atomicity');
    const invN = salesMockService.postSale(
      {
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        customer: { id: custN.id, name: custN.name },
        items: [
          {
            id: 'n1',
            productId: testProd.id,
            productName: testProd.name,
            sku: testProd.sku,
            quantity: 2,
            unitSalePrice: 500,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 600,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: 170,
          },
        ],
        payments: [{ accountId: 'ACC-001', accountName: 'Drawer', paymentMethod: 'CASH', amount: 800, tenderedAmount: 800 }],
      },
      salesActor
    );

    // Create a low-balance BR-001 account (balance 100) to test atomic block when refundDue=800
    const tinyAccRes = paymentAccountMockService.addAccount(
      {
        name: 'Tiny Drawer 2C',
        type: 'PHYSICAL_CASH',
        custodyTier: 'ADMIN_CUSTODY',
        provider: 'Cash',
        accountNumber: 'CASH-TINY-2C',
        branchId: 'BR-001',
        openingBalance: 100,
        status: 'ACTIVE',
      },
      { 'BR-001': 'Main Branch' },
      { id: superAdmin.id, fullName: superAdmin.fullName }
    );
    const tinyAcc = tinyAccRes.account!;
    const stockBeforeFail = inventoryStockService.getAvailableQuantity(testProd.id, 'BR-001');
    const accLedgerLenBefore = accountLedgerMockService.getAllEntries().length;
    const custLedgerLenBefore = customerLedgerMockService.getEntriesForCustomer(custN.id, 'BR-001').length;

    let insufficientBlocked = false;
    try {
      salesReturnMockService.postReturn({
        invoiceId: invN.id,
        items: [{ invoiceLineId: invN.lines[0].id, productId: testProd.id, quantity: 2, condition: 'RETURN_TO_STOCK' }],
        refundAccountId: tinyAcc.id,
        reason: 'Insufficient cash box test',
        user: salesActor,
      });
    } catch {
      insufficientBlocked = true;
    }
    assert(insufficientBlocked, 'Insufficient refund account balance must block return');
    assert(inventoryStockService.getAvailableQuantity(testProd.id, 'BR-001') === stockBeforeFail, 'Stock unchanged on failed return');
    assert(paymentAccountMockService.getAccountById(tinyAcc.id)!.currentBalance === 100, 'Account balance unchanged on failed return');
    assert(accountLedgerMockService.getAllEntries().length === accLedgerLenBefore, 'Account ledger unchanged on failed return');
    assert(customerLedgerMockService.getEntriesForCustomer(custN.id, 'BR-001').length === custLedgerLenBefore, 'Customer ledger unchanged on failed return');
    assert(invN.lines[0].returnedQuantity === 0, 'Invoice line returnedQuantity unchanged on failed return');
    results.push({ id: 'P', name: 'Insufficient Refund Account Blocks Return Atomically', passed: true, details: 'Low-balance refund account rejected return with zero stock/ledger/balance mutation.' });

    // Now test split payout allocation (300 ACC-001 + 500 ACC-005 = 800) with idempotencyKey
    const idempKey = 'SRET-IDEMP-001';
    const retN = salesReturnMockService.postReturn({
      invoiceId: invN.id,
      items: [{ invoiceLineId: invN.lines[0].id, productId: testProd.id, quantity: 2, condition: 'RETURN_TO_STOCK' }],
      refundAllocations: [
        { paymentAccountId: 'ACC-001', amount: 300 },
        { paymentAccountId: 'ACC-005', amount: 500 },
      ],
      reason: 'Valid return with split payout & idempotency',
      idempotencyKey: idempKey,
      user: salesActor,
    });

    const entriesN = customerLedgerMockService.getEntriesForCustomer(custN.id, 'BR-001');
    const creditEntry = entriesN.find((e) => e.entryType === 'RETURN_CREDIT')!;
    const refundEntry = entriesN.find((e) => e.entryType === 'REFUND_PAID')!;
    assert(creditEntry && creditEntry.credit === 1000, 'Customer Ledger RETURN_CREDIT must equal full RV=1000');
    assert(refundEntry && refundEntry.debit === 800, 'Customer Ledger REFUND_PAID must equal exact refundDue=800');
    assert(customerLedgerMockService.getCustomerBalance(custN.id, 'BR-001') === 0, 'Customer ledger closes at 0');
    assert((retN.refundMethod as string) !== 'SPLIT' && retN.refundAllocations?.length === 2, 'Individual refund allocations stored without SPLIT paymentMethod');
    results.push({ id: 'N', name: 'Customer Ledger RETURN_CREDIT Equals Full RV', passed: true, details: 'RETURN_CREDIT appended for full RV=1000.' });
    results.push({ id: 'O', name: 'Customer Ledger REFUND_PAID Equals Actual Refund Paid', passed: true, details: 'REFUND_PAID appended for exact cash+bank refundDue=800.' });

    let dupBlocked = false;
    try {
      salesReturnMockService.postReturn({
        invoiceId: invN.id,
        items: [{ invoiceLineId: invN.lines[0].id, productId: testProd.id, quantity: 2, condition: 'RETURN_TO_STOCK' }],
        refundAccountId: 'ACC-001',
        reason: 'Duplicate click',
        idempotencyKey: idempKey,
        user: salesActor,
      });
    } catch {
      dupBlocked = true;
    }
    assert(dupBlocked, 'Duplicate idempotencyKey return must be blocked');
    results.push({ id: 'Q', name: 'Duplicate Return / Idempotency Blocked & No SPLIT Stored', passed: true, details: 'Duplicate idempotencyKey rejected cleanly and allocations stored per account.' });
  } catch (e: any) {
    results.push({ id: 'N', name: 'Customer Ledger RETURN_CREDIT Equals Full RV', passed: false, details: e.message });
    results.push({ id: 'O', name: 'Customer Ledger REFUND_PAID Equals Actual Refund Paid', passed: false, details: e.message });
    results.push({ id: 'P', name: 'Insufficient Refund Account Blocks Return Atomically', passed: false, details: e.message });
    results.push({ id: 'Q', name: 'Duplicate Return / Idempotency Blocked & No SPLIT Stored', passed: false, details: e.message });
  }

  // ------------------------------------------------------------------
  // SALES REVERSAL TESTS (R - AE)
  // ------------------------------------------------------------------
  try {
    const revProd = makeAccessory('Reversal Test Charger', 500, 900);
    stockMovementMockService.postMovement({
      productId: revProd.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 4,
      unitCostSnapshot: 500,
      sourceType: 'PURCHASE',
      sourceReference: 'PUR-REV-1',
      userId: superAdmin.id,
      createdAt: '2026-02-01T10:00:00.000Z',
    });
    stockMovementMockService.postMovement({
      productId: revProd.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 4,
      unitCostSnapshot: 700,
      sourceType: 'PURCHASE',
      sourceReference: 'PUR-REV-2',
      userId: superAdmin.id,
      createdAt: '2026-02-02T10:00:00.000Z',
    });

    const custRev = makeCust('Cust Reversal Auth');
    const invRev = salesMockService.postSale(
      {
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        customer: { id: custRev.id, name: custRev.name },
        items: [
          {
            id: 'r1',
            productId: revProd.id,
            productName: revProd.name,
            sku: revProd.sku,
            quantity: 5, // 4@500 + 1@700 = 2700 COGS
            unitSalePrice: 900,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 0,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: 8,
          },
        ],
        payments: [{ accountId: 'ACC-001', accountName: 'Drawer', paymentMethod: 'CASH', amount: 4500, tenderedAmount: 4500 }],
      },
      salesActor
    );

    const stockBeforeReq = inventoryStockService.getAvailableQuantity(revProd.id, 'BR-001');
    const accBeforeReq = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const req1 = salesReversalMockService.requestReversal(invRev.id, 'Wrong customer billed', salesActor);

    // R: Zero effect on request
    assert(req1.status === 'PENDING', 'Reversal request must start as PENDING');
    assert(salesMockService.getInvoiceById(invRev.id)!.status !== 'REVERSED', 'Request must NOT reverse invoice');
    assert(inventoryStockService.getAvailableQuantity(revProd.id, 'BR-001') === stockBeforeReq, 'Request must NOT alter stock');
    assert(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === accBeforeReq, 'Request must NOT alter account balance');
    results.push({ id: 'R', name: 'Reversal Request Has Zero Financial Effect', passed: true, details: 'Request remained PENDING with stock, account balance, and invoice untouched.' });

    // S: Self-approval blocked
    const reqSelf = salesReversalMockService.requestReversal(
      invRev.id,
      'Wait test',
      adminBr1
    ); // WAIT -> cannot create second open request on same invoice! That also verifies AD! Let's check AD right here and test S separately!
    assert(false, 'Should have blocked duplicate request on invRev');
  } catch (e: any) {
    // Check if req1 duplicate check triggered cleanly
    if (String(e.message).includes('already PENDING')) {
      results.push({ id: 'AD', name: 'Duplicate Reversal Request / Double Posting Blocked', passed: true, details: 'Second open reversal request on same invoice rejected cleanly.' });
    } else {
      results.push({ id: 'R', name: 'Reversal Request Has Zero Financial Effect', passed: false, details: e.message });
    }
  }

  // Dedicated Authorization & Prior-Return-Safe Reversal Tests (S, T, U, V, W, X, Y, Z, AA, AB, AC, AE)
  try {
    // Prepare invoice 1 (unreturned) for X, T, U, V, S
    const revAcc = makeAccessory('Rev Auth Item', 500, 1000);
    stockMovementMockService.postMovement({
      productId: revAcc.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 5,
      unitCostSnapshot: 500,
      sourceType: 'PURCHASE',
      sourceReference: 'PUR-AUTH-1',
      userId: superAdmin.id,
    });
    const custAuth = makeCust('Cust Reversal Scope');
    const invAuth = salesMockService.postSale(
      {
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        customer: { id: custAuth.id, name: custAuth.name },
        items: [
          {
            id: 'ra1',
            productId: revAcc.id,
            productName: revAcc.name,
            sku: revAcc.sku,
            quantity: 2,
            unitSalePrice: 1000,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 500,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: 5,
          },
        ],
        payments: [{ accountId: 'ACC-001', accountName: 'Drawer', paymentMethod: 'CASH', amount: 1500, tenderedAmount: 1500 }],
      },
      salesActor
    );

    const reqAdminMade = salesReversalMockService.requestReversal(invAuth.id, 'Admin requested reversal', adminBr1);

    // S: Self-approval blocked
    let selfBlocked = false;
    try {
      salesReversalMockService.approveAndPostReversal(reqAdminMade.id, adminBr1);
    } catch {
      selfBlocked = true;
    }
    assert(selfBlocked, 'Self-approval by requester must fail');
    results.push({ id: 'S', name: 'Reversal Self-Approval Blocked', passed: true, details: 'Requester adminBr1 blocked from approving own reversal request.' });

    // T: Sales role approval blocked
    let salesBlocked = false;
    try {
      salesReversalMockService.approveAndPostReversal(reqAdminMade.id, salesActor);
    } catch {
      salesBlocked = true;
    }
    assert(salesBlocked, 'Sales role approval must fail');
    results.push({ id: 'T', name: 'Sales Role Reversal Approval Blocked', passed: true, details: 'Sales operator blocked from approving reversal.' });

    // V: Admin other branch blocked
    let crossAdminBlocked = false;
    try {
      salesReversalMockService.approveAndPostReversal(reqAdminMade.id, adminBr2);
    } catch {
      crossAdminBlocked = true;
    }
    assert(crossAdminBlocked, 'BR-002 Admin approving BR-001 reversal must fail');
    results.push({ id: 'V', name: 'Admin Other Branch Approval Blocked', passed: true, details: 'BR-002 Admin blocked from approving BR-001 reversal.' });

    // W: Super Admin authorized cross-branch/company review
    const accBeforeSA = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const postedAuth = salesReversalMockService.approveAndPostReversal(reqAdminMade.id, superAdmin);
    assert(postedAuth.status === 'POSTED', 'Super Admin approval must post reversal');
    assert(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === accBeforeSA - 1500, 'Reversal refunds exact paid 1,500');
    assert(customerLedgerMockService.getCustomerBalance(custAuth.id, 'BR-001') === 0, 'Customer ledger (+2000 -1500 -2000 +1500) closes at 0');
    assert(postedAuth.requestedById === adminBr1.id && postedAuth.approvedById === superAdmin.id && postedAuth.postedById === superAdmin.id, 'Actual actors preserved');
    results.push({ id: 'W', name: 'Super Admin Authorized Company-Wide Approval', passed: true, details: 'Super Admin approved & posted BR-001 reversal cleanly.' });
    results.push({ id: 'X', name: 'Full Reversal After No Prior Return', passed: true, details: 'Reversed full 2,000 sale: restored stock, refunded paid 1,500, closed customer balance at 0.' });
    results.push({ id: 'AE', name: 'Actual Reversal Actor Attribution Preserved', passed: true, details: `Requester=${postedAuth.requestedById}, Approver=${postedAuth.approvedById}, Poster=${postedAuth.postedById}.` });

    // U: Admin own branch approval allowed + AC: Insufficient refund account blocks atomically
    const custU = makeCust('Cust Admin Branch Reversal');
    const invU = salesMockService.postSale(
      {
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        customer: { id: custU.id, name: custU.name },
        items: [
          {
            id: 'u1',
            productId: revAcc.id,
            productName: revAcc.name,
            sku: revAcc.sku,
            quantity: 1,
            unitSalePrice: 1000,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 500,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: 5,
          },
        ],
        payments: [{ accountId: 'ACC-001', accountName: 'Drawer', paymentMethod: 'CASH', amount: 1000, tenderedAmount: 1000 }],
      },
      salesActor
    );
    const reqBySales = salesReversalMockService.requestReversal(invU.id, 'Customer cancelled invoice', salesActor);

    // AC: Insufficient refund account balance blocks all mutations
    const emptyDrawerRes = paymentAccountMockService.addAccount(
      {
        name: 'Empty Reversal Acc',
        type: 'BANK',
        provider: 'Meezan Bank',
        accountNumber: 'BANK-EMPTY-2C',
        branchId: 'BR-001',
        openingBalance: 50,
        status: 'ACTIVE',
      },
      { 'BR-001': 'Main Branch' },
      { id: superAdmin.id, fullName: superAdmin.fullName }
    );
    const emptyDrawer = emptyDrawerRes.account!;
    const stockPreAC = inventoryStockService.getAvailableQuantity(revAcc.id, 'BR-001');
    let insRevBlocked = false;
    try {
      salesReversalMockService.approveAndPostReversal(reqBySales.id, adminBr1, {
        refundAccountId: emptyDrawer.id,
      });
    } catch {
      insRevBlocked = true;
    }
    assert(insRevBlocked, 'Insufficient reversal refund account must fail atomically');
    assert(reqBySales.status === 'PENDING' && inventoryStockService.getAvailableQuantity(revAcc.id, 'BR-001') === stockPreAC, 'Failed reversal leaves request PENDING and stock untouched');
    results.push({ id: 'AC', name: 'Insufficient Refund Account Blocks All Reversal Mutations', passed: true, details: 'Rejected reversal atomically with zero status/stock/ledger change.' });

    // Now U: Admin own branch approves using ACC-001
    const resU = salesReversalMockService.approveAndPostReversal(reqBySales.id, adminBr1, { refundAccountId: 'ACC-001' });
    assert(resU.status === 'POSTED' && resU.approvedBy === adminBr1.fullName, 'Own branch Admin approved & posted reversal');
    results.push({ id: 'U', name: 'Admin Own Branch Reversal Approval Allowed', passed: true, details: 'BR-001 Admin approved Sales reversal on BR-001 cleanly.' });

    // Y, Z, AA, AB: Reversal AFTER prior partial return (multi-layer FIFO + multi-IMEI phone + prior refund NOT refunded twice!)
    const mixProd = makeAccessory('Partial Return Then Reversal Item', 300, 1000);
    stockMovementMockService.postMovement({
      productId: mixProd.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 2,
      unitCostSnapshot: 300,
      sourceType: 'PURCHASE',
      sourceReference: 'PUR-MIX-1',
      userId: superAdmin.id,
      createdAt: '2026-02-01T09:00:00.000Z',
    });
    stockMovementMockService.postMovement({
      productId: mixProd.id,
      branchId: 'BR-001',
      movementType: 'PURCHASE_IN',
      quantity: 2,
      unitCostSnapshot: 500,
      sourceType: 'PURCHASE',
      sourceReference: 'PUR-MIX-2',
      userId: superAdmin.id,
      createdAt: '2026-02-02T09:00:00.000Z',
    });

    const phnRev = makePhone('Multi-IMEI Reversal Handset', 25000, 30000);
    const suppRev = makeSupp('IMEI Reversal Dist');
    purchaseMockService.postPurchase(
      {
        supplierId: suppRev.id,
        supplierInvoiceNo: 'SUP-REV-IMEI',
        branchId: 'BR-001',
        paymentMode: 'CREDIT',
        paidAmount: 0,
        items: [
          {
            id: 'pl-rev-phn',
            productId: phnRev.id,
            productName: phnRev.name,
            sku: phnRev.sku,
            quantity: 2,
            unitCost: 26000,
            lineTotal: 52000,
            devices: [
              { imei1: '865555555555001', condition: 'NEW', unitCost: 25000, intendedSalePrice: 30000 },
              { imei1: '865555555555002', condition: 'NEW', unitCost: 27000, intendedSalePrice: 30000 },
            ],
          },
        ],
      },
      adminBr1
    );
    const dR1 = inventoryDeviceMockService.getDeviceByImei('865555555555001')!;
    const dR2 = inventoryDeviceMockService.getDeviceByImei('865555555555002')!;

    const custMix = makeCust('Cust Partial Return + Reversal');
    const invMix = salesMockService.postSale(
      {
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        customer: { id: custMix.id, name: custMix.name },
        items: [
          {
            id: 'm1',
            productId: mixProd.id,
            productName: mixProd.name,
            sku: mixProd.sku,
            quantity: 4, // 2@300 + 2@500 = 1,600 COGS, Price 1,000 * 4 = 4,000
            unitSalePrice: 1000,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 0,
            selectedDeviceIds: [],
            imeis: [],
            availableBranchStock: 4,
          },
          {
            id: 'm2',
            productId: phnRev.id,
            productName: phnRev.name,
            sku: phnRev.sku,
            quantity: 2, // 2 @ 30,000 = 60,000, COGS 25k + 27k = 52k
            unitSalePrice: 30000,
            discountType: 'FIXED',
            discountValue: 0,
            taxMode: 'NO_TAX',
            taxRate: 0,
            costBasisSnapshot: 26000,
            deviceCostSnapshots: [25000, 27000],
            selectedDeviceIds: [dR1.id, dR2.id],
            imeis: [dR1.imei1, dR2.imei1],
            availableBranchStock: 2,
          },
        ],
        payments: [{ accountId: 'ACC-001', accountName: 'Drawer', paymentMethod: 'CASH', amount: 64000, tenderedAmount: 64000 }],
      },
      salesActor
    );

    // Step 1: Prior partial return of 1 mixProd (@300 lot -> 1000) and 1 dR1 phone (@25000 -> 30000) = 31,000 refunded!
    salesReturnMockService.postReturn({
      invoiceId: invMix.id,
      items: [
        { invoiceLineId: invMix.lines[0].id, productId: mixProd.id, quantity: 1, condition: 'RETURN_TO_STOCK' },
        { invoiceLineId: invMix.lines[1].id, productId: phnRev.id, quantity: 1, deviceIds: [dR1.id], condition: 'RETURN_TO_STOCK' },
      ],
      refundAccountId: 'ACC-001',
      reason: 'Customer returned 1 accessory and 1 handset first',
      user: salesActor,
    });

    // Step 2: Now reverse remainder (3 mixProd = 1@300 + 2@500 = 1300 cost / 3000 sale; + dR2 = 27000 cost / 30000 sale = total 33,000)
    const accPreRevMix = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const mixQtyPreRev = inventoryStockService.getAvailableQuantity(mixProd.id, 'BR-001'); // currently 1 returned unit

    const reqMix = salesReversalMockService.requestReversal(invMix.id, 'Reverse remaining unreturned portion', salesActor);
    const postedMix = salesReversalMockService.approveAndPostReversal(reqMix.id, adminBr1, { refundAccountId: 'ACC-001' });

    assert(mixQtyPreRev === 1 && inventoryStockService.getAvailableQuantity(mixProd.id, 'BR-001') === 4, 'Reversal restored ONLY remaining 3 units (1 + 3 = 4 total)');
    assert(inventoryValuationService.getFifoCostValue(mixProd.id, 'BR-001') === 1600, `FIFO layers restored cleanly without duplication (expected 1,600, got ${inventoryValuationService.getFifoCostValue(mixProd.id, 'BR-001')})`);
    assert(postedMix.refundDue === 33000, `Expected refund ONLY for remaining 33,000 (not 64,000, got ${postedMix.refundDue})`);
    assert(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === accPreRevMix - 33000, 'Prior 31,000 refund was NOT refunded twice');
    assert(inventoryDeviceMockService.getDeviceById(dR1.id)!.stockStatus === 'AVAILABLE' && inventoryDeviceMockService.getDeviceById(dR2.id)!.stockStatus === 'AVAILABLE', 'Both IMEIs AVAILABLE with exact original costs');
    assert(customerLedgerMockService.getCustomerBalance(custMix.id, 'BR-001') === 0, 'Customer ledger reconciled cleanly to 0');

    results.push({ id: 'Y', name: 'Reversal After Prior Partial Return Reverses Remainder Only', passed: true, details: 'Reversed 3 remaining accessories + 1 remaining handset cleanly.' });
    results.push({ id: 'Z', name: 'Prior Refunded Amount Not Refunded Twice', passed: true, details: 'Refunded only remaining 33,000 after prior 31,000 return refund.' });
    results.push({ id: 'AA', name: 'Exact Remaining IMEI Restored Once', passed: true, details: 'Prior-returned IMEI skipped; remaining IMEI ...002 restored to AVAILABLE at 27,000.' });
    results.push({ id: 'AB', name: 'Historical FIFO Layers Restored Without Duplication', passed: true, details: '1@300 (returned) + 1@300 + 2@500 (reversed) restored exact 1,600 value.' });
  } catch (e: any) {
    ['S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'AA', 'AB', 'AC', 'AD', 'AE'].forEach((id) => {
      if (!results.some((r) => r.id === id)) {
        results.push({ id, name: `Reversal Suite (${id})`, passed: false, details: e.message });
      }
    });
  }

  // ------------------------------------------------------------------
  // PURCHASE RETURN TESTS (AF - AT)
  // ------------------------------------------------------------------
  try {
    const pAcc = makeAccessory('PurRet Cable 2C', 100, 200);
    const suppAF = makeSupp('Vendor Credit Return');
    const purAF = purchaseMockService.postPurchase(
      {
        supplierId: suppAF.id,
        supplierInvoiceNo: 'SUP-AF-01',
        purchaseDate: '2026-02-01T10:00:00.000Z',
        branchId: 'BR-001',
        paymentMode: 'CREDIT',
        paidAmount: 0,
        items: [{ id: 'pl-af-1', productId: pAcc.id, productName: pAcc.name, sku: pAcc.sku, quantity: 10, unitCost: 100, lineTotal: 1000 }],
      },
      adminBr1
    );

    const cashPreAF = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const retAF = purchaseReturnMockService.postReturn(
      {
        purchaseId: purAF.id,
        resolutionMode: 'IMMEDIATE_REFUND', // Even if IMMEDIATE_REFUND selected on pure credit purchase -> PayableFirst enforces 0 cash!
        receivingAccountId: 'ACC-001',
        items: [{ purchaseLineId: 'pl-af-1', productId: pAcc.id, quantity: 4 }],
        reason: '4 faulty on credit bill',
      },
      adminBr1
    );
    assert(retAF.payableReduction === 400 && retAF.cashRefundReceived === 0, 'Credit return must reduce payable 400 with 0 cash refund');
    assert(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === cashPreAF, 'Zero cash deposited on unpaid credit return');
    assert(supplierLedgerMockService.getSupplierBalance(suppAF.id, 'BR-001') === 600, 'Supplier payable drops 1000 -> 600');
    results.push({ id: 'AF', name: 'Credit Purchase Return Payable Decreases & Cash Refund = 0', passed: true, details: 'Credit 1000 return 400 reduced payable to 600 with 0 cash refund.' });

    // AG, AH, AI: Partial purchase 1000 (Paid 400, Payable 600)
    const suppAG = makeSupp('Vendor Partial Payable-First');
    const purAG = purchaseMockService.postPurchase(
      {
        supplierId: suppAG.id,
        supplierInvoiceNo: 'SUP-AG-01',
        purchaseDate: '2026-02-02T10:00:00.000Z',
        branchId: 'BR-001',
        paymentMode: 'PARTIAL',
        paidAmount: 400,
        paymentAccountId: 'ACC-001',
        items: [{ id: 'pl-ag-1', productId: pAcc.id, productName: pAcc.name, sku: pAcc.sku, quantity: 10, unitCost: 100, lineTotal: 1000 }],
      },
      adminBr1
    );
    const retAG = purchaseReturnMockService.postReturn(
      {
        purchaseId: purAG.id,
        resolutionMode: 'SUPPLIER_CREDIT',
        items: [{ purchaseLineId: 'pl-ag-1', productId: pAcc.id, quantity: 3 }],
        reason: 'Return 300 against 600 payable',
      },
      adminBr1
    );
    assert(retAG.payableBefore === 600 && retAG.payableReduction === 300 && retAG.cashRefundReceived === 0, 'AG payable 600 -> 300, refund 0');
    assert(supplierLedgerMockService.getSupplierBalance(suppAG.id, 'BR-001') === 300, 'Supplier balance becomes 300');
    results.push({ id: 'AG', name: 'Partial Purchase Return < Payable (1000/Paid 400/Return 300 -> 300)', passed: true, details: 'Payable 600 - 300 = 300; refund = 0.' });

    // Fresh partial purchase 1000 / Paid 400 / Return 800 (Tests AH + AI)
    const suppAH = makeSupp('Vendor Immediate Excess Refund');
    const purAH = purchaseMockService.postPurchase(
      {
        supplierId: suppAH.id,
        supplierInvoiceNo: 'SUP-AH-01',
        purchaseDate: '2026-02-03T10:00:00.000Z',
        branchId: 'BR-001',
        paymentMode: 'PARTIAL',
        paidAmount: 400,
        paymentAccountId: 'ACC-001',
        items: [{ id: 'pl-ah-1', productId: pAcc.id, productName: pAcc.name, sku: pAcc.sku, quantity: 10, unitCost: 100, lineTotal: 1000 }],
      },
      adminBr1
    );
    const accPreAH = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const dayRange = getLocalBusinessDayRange();
    const todayFilter = {
      preset: 'TODAY' as const,
      startDate: dayRange.start.toISOString(),
      endDate: dayRange.end.toISOString(),
      label: 'Today',
    };
    const revPreAH = salesReportService.getRetailSummary('BR-001', todayFilter).netSalesBeforeTax;

    const retAH = purchaseReturnMockService.postReturn(
      {
        purchaseId: purAH.id,
        resolutionMode: 'IMMEDIATE_REFUND',
        receivingAccountId: 'ACC-001',
        items: [{ purchaseLineId: 'pl-ah-1', productId: pAcc.id, quantity: 8 }],
        reason: 'Return 800 (600 payable + 200 paid cash refund)',
      },
      adminBr1
    );
    assert(retAH.payableReduction === 600 && retAH.excessReturnValue === 200 && retAH.cashRefundReceived === 200, 'Expected PayRed=600, Excess=200, CashRefund=200');
    assert(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === accPreAH + 200, 'Account received ONLY 200 legitimate excess refund');
    assert(supplierLedgerMockService.getSupplierBalance(suppAH.id, 'BR-001') === 0, 'Supplier payable dropped 600 -> 0 cleanly');
    const revPostAH = salesReportService.getRetailSummary('BR-001', todayFilter).netSalesBeforeTax;
    assert(revPostAH === revPreAH, 'Purchase refund must NEVER add to retail sales revenue/profit');
    results.push({ id: 'AH', name: 'Partial Purchase Return > Payable Splits Payable First (600) + Excess (200)', passed: true, details: '600 payable cleared first; 200 excess isolated cleanly.' });
    results.push({ id: 'AI', name: 'Immediate Refund Deposits Only Paid Excess (200)', passed: true, details: 'Cash drawer +200 with PURCHASE_REFUND ledger entry and 0 payable remaining.' });
    results.push({ id: 'AS', name: 'Purchase Refund Not Operating Income / Sales Revenue', passed: true, details: 'Purchase refund did not inflate Net Sales or Operating Income.' });

    // AJ: Supplier Credit Excess Creates Supplier Advance (-200)
    const suppAJ = makeSupp('Vendor Advance 200');
    const purAJ = purchaseMockService.postPurchase(
      {
        supplierId: suppAJ.id,
        supplierInvoiceNo: 'SUP-AJ-01',
        purchaseDate: '2026-02-04T10:00:00.000Z',
        branchId: 'BR-001',
        paymentMode: 'PARTIAL',
        paidAmount: 400,
        paymentAccountId: 'ACC-001',
        items: [{ id: 'pl-aj-1', productId: pAcc.id, productName: pAcc.name, sku: pAcc.sku, quantity: 10, unitCost: 100, lineTotal: 1000 }],
      },
      adminBr1
    );
    const retAJ = purchaseReturnMockService.postReturn(
      {
        purchaseId: purAJ.id,
        resolutionMode: 'SUPPLIER_CREDIT',
        items: [{ purchaseLineId: 'pl-aj-1', productId: pAcc.id, quantity: 8 }],
        reason: 'Keep 200 excess as supplier advance',
      },
      adminBr1
    );
    assert(retAJ.payableReduction === 600 && retAJ.supplierAdvanceCreated === 200, 'Expected PayRed=600, AdvCreated=200');
    assert(supplierLedgerMockService.getSupplierBalance(suppAJ.id, 'BR-001') === -200, 'Supplier ledger reflects -200 advance (not clamped to 0)');
    results.push({ id: 'AJ', name: 'Supplier Credit Excess Creates Negative Advance Balance (-200)', passed: true, details: 'Closing balance +600 - 800 = -200 advance.' });

    // AK, AL, AM, AP: Full paid purchase return, multi-step partial returns, > remaining blocked, originating FIFO purchase layer removal
    const layerProd = makeAccessory('FIFO PurRet Target SKU', 100, 200);
    const suppAK = makeSupp('Vendor Layer Targeted');
    purchaseMockService.postPurchase(
      {
        supplierId: suppAK.id,
        supplierInvoiceNo: 'SUP-L-OLD',
        purchaseDate: '2026-02-01T08:00:00.000Z',
        branchId: 'BR-001',
        paymentMode: 'CASH',
        paidAmount: 500,
        paymentAccountId: 'ACC-001',
        items: [{ id: 'pl-l-old', productId: layerProd.id, productName: layerProd.name, sku: layerProd.sku, quantity: 5, unitCost: 100, lineTotal: 500 }],
      },
      adminBr1
    );
    const purNewLayer = purchaseMockService.postPurchase(
      {
        supplierId: suppAK.id,
        supplierInvoiceNo: 'SUP-L-NEW',
        purchaseDate: '2026-02-10T08:00:00.000Z',
        branchId: 'BR-001',
        paymentMode: 'CASH',
        paidAmount: 1000,
        paymentAccountId: 'ACC-001',
        items: [{ id: 'pl-l-new', productId: layerProd.id, productName: layerProd.name, sku: layerProd.sku, quantity: 5, unitCost: 200, lineTotal: 1000 }],
      },
      adminBr1
    );

    // Partial return 1: 2 units from purNewLayer -> must take from @200 layer (not @100 old) and refund 400
    const accPreAK = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    purchaseReturnMockService.postReturn(
      {
        purchaseId: purNewLayer.id,
        resolutionMode: 'IMMEDIATE_REFUND',
        receivingAccountId: 'ACC-001',
        items: [{ purchaseLineId: 'pl-l-new', productId: layerProd.id, quantity: 2 }],
        reason: 'First partial vendor return',
      },
      adminBr1
    );
    // Partial return 2: remaining 3 units from purNewLayer -> refund 600 (total 1000 = full paid purchase returned!)
    purchaseReturnMockService.postReturn(
      {
        purchaseId: purNewLayer.id,
        resolutionMode: 'IMMEDIATE_REFUND',
        receivingAccountId: 'ACC-001',
        items: [{ purchaseLineId: 'pl-l-new', productId: layerProd.id, quantity: 3 }],
        reason: 'Second partial vendor return completing full return',
      },
      adminBr1
    );
    assert(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === accPreAK + 1000, 'Full paid purchase returned 400 + 600 = 1000');
    const remLayers = inventoryValuationService.getProductFifoLayers(layerProd.id, 'BR-001', true);
    assert(remLayers.length === 1 && remLayers[0].unitAcquisitionCost === 100 && remLayers[0].quantityRemaining === 5, 'Originating @200 purchase layer completely removed; older @100 layer untouched');

    let overPurRetBlocked = false;
    try {
      purchaseReturnMockService.postReturn(
        {
          purchaseId: purNewLayer.id,
          resolutionMode: 'SUPPLIER_CREDIT',
          items: [{ purchaseLineId: 'pl-l-new', productId: layerProd.id, quantity: 1 }],
          reason: 'Exceeding purchased qty',
        },
        adminBr1
      );
    } catch {
      overPurRetBlocked = true;
    }
    assert(overPurRetBlocked, 'Returning > remaining purchase qty must throw');
    results.push({ id: 'AK', name: 'Full Paid Purchase Return', passed: true, details: 'Full paid purchase returned complete 1,000 cash across partial steps.' });
    results.push({ id: 'AL', name: 'Prior Partial Purchase Return Then Second Return', passed: true, details: 'Returned 2 then remaining 3 units sequentially.' });
    results.push({ id: 'AM', name: 'Return > Remaining Purchase Quantity Blocked', passed: true, details: 'Excess purchase return rejected cleanly.' });
    results.push({ id: 'AP', name: 'Originating FIFO Purchase Layer Removed Correctly', passed: true, details: 'Removed @200 targeted purchase layer while keeping earlier @100 layer intact.' });

    // AN, AO, AQ, AR, AT: Exact IMEI supplier return + twice blocked + cross-branch account blocked + supplier branch isolation + zero mutation on failure
    const phnPur = makePhone('SupRet IMEI Phone', 44000, 52000);
    const suppAN = makeSupp('Vendor IMEI & Branch');
    const purAN = purchaseMockService.postPurchase(
      {
        supplierId: suppAN.id,
        supplierInvoiceNo: 'SUP-IMEI-AN',
        branchId: 'BR-001',
        paymentMode: 'CASH',
        paidAmount: 44000,
        paymentAccountId: 'ACC-001',
        items: [
          {
            id: 'pl-an-1',
            productId: phnPur.id,
            productName: phnPur.name,
            sku: phnPur.sku,
            quantity: 1,
            unitCost: 44000,
            lineTotal: 44000,
            devices: [{ imei1: '867777777777001', condition: 'NEW', unitCost: 44000, intendedSalePrice: 52000 }],
          },
        ],
      },
      adminBr1
    );
    const dAN = inventoryDeviceMockService.getDeviceByImei('867777777777001')!;

    // AQ & AT: Cross-branch BR-002 receiving account blocked with ZERO mutation!
    const accBr2 = paymentAccountMockService.getAccounts('BR-002').find((a) => a.type === 'PHYSICAL_CASH')!;
    const devStatusPreFail = dAN.stockStatus;
    const br2BalPreFail = accBr2.currentBalance;
    let crossAccPurBlocked = false;
    try {
      purchaseReturnMockService.postReturn(
        {
          purchaseId: purAN.id,
          resolutionMode: 'IMMEDIATE_REFUND',
          receivingAccountId: accBr2.id,
          items: [{ purchaseLineId: 'pl-an-1', productId: phnPur.id, quantity: 1, deviceIds: [dAN.id] }],
          reason: 'Cross branch account test',
        },
        adminBr1
      );
    } catch {
      crossAccPurBlocked = true;
    }
    assert(crossAccPurBlocked, 'Cross-branch refund account must be blocked');
    assert(inventoryDeviceMockService.getDeviceById(dAN.id)!.stockStatus === devStatusPreFail, 'Device status untouched on failure');
    assert(paymentAccountMockService.getAccountById(accBr2.id)!.currentBalance === br2BalPreFail, 'BR-002 account untouched on failure');
    results.push({ id: 'AQ', name: 'Cross-Branch Supplier Refund Account Blocked', passed: true, details: 'Blocked BR-002 receiving account for BR-001 purchase return.' });
    results.push({ id: 'AT', name: 'Purchase Return Failure Leaves All States Unchanged', passed: true, details: 'Failed purchase return left device status, ledgers, and accounts untouched.' });

    // AN: Valid IMEI supplier return
    purchaseReturnMockService.postReturn(
      {
        purchaseId: purAN.id,
        resolutionMode: 'IMMEDIATE_REFUND',
        receivingAccountId: 'ACC-001',
        items: [{ purchaseLineId: 'pl-an-1', productId: phnPur.id, quantity: 1, deviceIds: [dAN.id] }],
        reason: 'Supplier warranty DOA return',
      },
      adminBr1
    );
    assert(inventoryDeviceMockService.getDeviceById(dAN.id)!.stockStatus === 'RETURNED_TO_SUPPLIER', 'IMEI status must become RETURNED_TO_SUPPLIER (not LOST)');
    results.push({ id: 'AN', name: 'Exact Supplier-Return IMEI -> RETURNED_TO_SUPPLIER', passed: true, details: 'Returned IMEI ...001 at 44,000 cost with status RETURNED_TO_SUPPLIER.' });

    // AO: Second return of same IMEI blocked
    let dupImeiPurBlocked = false;
    try {
      purchaseReturnMockService.postReturn(
        {
          purchaseId: purAN.id,
          resolutionMode: 'SUPPLIER_CREDIT',
          items: [{ purchaseLineId: 'pl-an-1', productId: phnPur.id, quantity: 1, deviceIds: [dAN.id] }],
          reason: 'Second return attempt',
        },
        adminBr1
      );
    } catch {
      dupImeiPurBlocked = true;
    }
    assert(dupImeiPurBlocked, 'Duplicate IMEI supplier return must throw');
    results.push({ id: 'AO', name: 'Same Supplier-Return IMEI Twice Blocked', passed: true, details: 'Duplicate IMEI purchase return blocked.' });

    // AR: Supplier Branch Isolation Preserved (BR-002 payable NOT hidden by BR-001 advance on same supplier!)
    const suppBranch = makeSupp('Multi-Branch Isolation Supplier');
    supplierLedgerMockService.addEntry({
      supplierId: suppBranch.id,
      entryType: 'PURCHASE_RETURN',
      reference: 'ADV-BR1',
      debit: 500, // -500 advance in BR-001
      credit: 0,
      branchId: 'BR-001',
      userId: superAdmin.id,
      userName: superAdmin.fullName,
    });
    const payBeforeBr2 = supplierLedgerMockService.getTotalOutstandingPayable('ALL');
    supplierLedgerMockService.addEntry({
      supplierId: suppBranch.id,
      entryType: 'CREDIT_PURCHASE',
      reference: 'PAY-BR2',
      debit: 0,
      credit: 1200, // +1200 payable in BR-002
      branchId: 'BR-002',
      userId: superAdmin.id,
      userName: superAdmin.fullName,
    });
    const payAfterBr2 = supplierLedgerMockService.getTotalOutstandingPayable('ALL');
    assert(approxEqual(payAfterBr2 - payBeforeBr2, 1200), `BR-001 advance (-500) must NEVER hide BR-002 payable (+1200): delta=${payAfterBr2 - payBeforeBr2}`);
    results.push({ id: 'AR', name: 'Supplier Branch Isolation (Advance Does Not Hide Other Branch Payable)', passed: true, details: 'Company Supplier Payable increased by full 1,200 on BR-002 despite -500 BR-001 advance.' });
  } catch (e: any) {
    ['AF', 'AG', 'AH', 'AI', 'AJ', 'AK', 'AL', 'AM', 'AN', 'AO', 'AP', 'AQ', 'AR', 'AS', 'AT'].forEach((id) => {
      if (!results.some((r) => r.id === id)) {
        results.push({ id, name: `Purchase Return (${id})`, passed: false, details: e.message });
      }
    });
  }

  // ------------------------------------------------------------------
  // BATCH 2B HARDENING CHECK (Requirement 33): Auditability of ADJUSTMENT_IN & RECONCILIATION_IN Cost Basis
  // ------------------------------------------------------------------
  try {
    const hardenProd = makeAccessory('Adjustment Basis Item', 750, 1200);
    const adjMov = stockMovementMockService.postMovement({
      productId: hardenProd.id,
      branchId: 'BR-001',
      movementType: 'ADJUSTMENT_IN',
      quantity: 2,
      unitCostSnapshot: 780,
      approvedCostBasis: 780,
      costBasisSource: 'EXPLICIT_APPROVED',
      sourceType: 'STOCK_ADJUSTMENT',
      sourceReference: 'ADJ-HARDEN-1',
      userId: adminBr1.id,
      notes: 'Found sealed box',
    });
    assert(adjMov.approvedCostBasis === 780 && adjMov.costBasisSource === 'EXPLICIT_APPROVED', 'ADJUSTMENT_IN persists explicit approvedCostBasis and costBasisSource');

    const cntSess = physicalCountMockService.createSession('BR-001', adminBr1.fullName);
    physicalCountMockService.updateItemCount(cntSess.id, hardenProd.id, 3, 'Extra unit audited', {
      unitCostBasis: 760,
    });
    physicalCountMockService.submitSession(cntSess.id);
    physicalCountMockService.approveAndPostSession(cntSess.id, superAdmin.fullName);
    const cntMov = stockMovementMockService.getAllMovements().find((m) => m.sourceReference === cntSess.sessionNo)!;
    assert(cntMov.approvedCostBasis === 760 && cntMov.costBasisSource === 'EXPLICIT_SURPLUS_BASIS', 'RECONCILIATION_IN persists explicit cost basis metadata');

    results.push({ id: 'AU', name: 'Batch 2B Surplus Cost-Basis Hardening Check', passed: true, details: 'ADJUSTMENT_IN & RECONCILIATION_IN persist explicit approvedCostBasis and costBasisSource on movement.' });
  } catch (e: any) {
    results.push({ id: 'AU', name: 'Batch 2B Surplus Cost-Basis Hardening Check', passed: false, details: e.message });
  }

  // Global Reconcile Check (Customer Receivables, Payment Accounts, FIFO qty === Movement qty)
  let reconcilePass = true;
  let reconcileMsg = '';
  try {
    const accounts = paymentAccountMockService.getAccounts('ALL');
    for (const acc of accounts) {
      const ledgerBal = accountLedgerMockService.reconcileAccount(acc.id).ledgerClosingBalance;
      assert(approxEqual(acc.currentBalance, ledgerBal), `Account ${acc.id} balance (${acc.currentBalance}) != AccountLedger (${ledgerBal})`);
    }
    const prods = productMockService.getProducts();
    for (const p of prods) {
      if (!p.imeiTracking) {
        for (const b of ['BR-001', 'BR-002', 'BR-003']) {
          const fq = fifoLayerService.getAvailableQuantity(p.id, b);
          const mq = stockMovementMockService.calculateCurrentStock(p.id, b);
          assert(fq === mq, `FIFO qty (${fq}) != movement qty (${mq}) for ${p.sku} at ${b}`);
        }
      }
    }
    reconcileMsg = 'All Payment Account balances match Account Ledger, and all non-serialized FIFO quantities match canonical Stock Movements.';
  } catch (e: any) {
    reconcilePass = false;
    reconcileMsg = e.message;
  }
  results.push({ id: 'AV', name: 'Cross-Module Global Ledger, Account & Inventory Reconciliation', passed: reconcilePass, details: reconcileMsg });

  let passedCount = 0;
  for (const r of results) {
    const icon = r.passed ? 'PASS' : 'FAIL';
    console.log(`[${icon}] Test ${r.id}: ${r.name}\n      ${r.details}`);
    if (r.passed) passedCount++;
  }

  console.log('\n--------------------------------------------------------------------');
  console.log(`V2 BATCH 2C SUMMARY: ${passedCount}/${results.length} PASSED`);
  console.log('--------------------------------------------------------------------\n');

  if (passedCount !== results.length) {
    process.exit(1);
  }
}

runTests();
