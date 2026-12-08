/**
 * Deterministic Verification Suite for Accounting & Reporting V2 — Batch 1
 * POS Stabilization + Customer Ledger + Partial / Later Payments + 80mm Receipts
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

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { productMockService } from '../services/inventory/productMockService';
import { stockMovementMockService } from '../services/inventory/stockMovementMockService';
import { inventoryStockService } from '../services/inventory/inventoryStockService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { accountLedgerMockService } from '../services/account/accountLedgerMockService';
import { shiftMockService } from '../services/shift/shiftMockService';
import { customerMockService } from '../services/customer/customerMockService';
import { customerLedgerMockService } from '../services/customer/customerLedgerMockService';
import { salesCalculationService } from '../services/sales/salesCalculationService';
import { salesMockService } from '../services/sales/salesMockService';
import { ThermalInvoiceReceipt } from '../components/sales/thermal-invoice-receipt';
import { ThermalPaymentReceipt } from '../components/sales/thermal-payment-receipt';
import { seedLegacyTestData } from './fixtures/seedLegacyTestData';

seedLegacyTestData();

interface TestResult {
  id: number;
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

function makeCartItem(productId: string, name: string, sku: string, qty: number, salePrice: number, cost: number, taxMode: 'NO_TAX' | 'EXCLUSIVE' | 'INCLUSIVE' = 'NO_TAX', taxRate = 0) {
  return {
    id: `ci-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    productId,
    productName: name,
    sku,
    quantity: qty,
    unitSalePrice: salePrice,
    discountType: 'FIXED' as const,
    discountValue: 0,
    taxMode,
    taxRate,
    costBasisSnapshot: cost,
    selectedDeviceIds: [],
    imeis: [],
    availableBranchStock: 100,
  };
}

function runSuite() {
  console.log('\n============================================================');
  console.log('RUNNING V2 BATCH 1 VERIFICATION SUITE (22 DETERMINISTIC TESTS)');
  console.log('============================================================\n');

  const actor = { id: 'USR-SL-001', fullName: 'Tariq Mahmood', role: 'SALES' };
  const adminActor = { id: 'USR-SA-001', fullName: 'Super Admin', role: 'SUPER_ADMIN' };

  // Ensure active shift in BR-001
  let br1Shift = shiftMockService.getActiveShiftForUser('USR-SL-001');
  if (!br1Shift) {
    br1Shift = shiftMockService.startShift({
      userId: 'USR-SL-001',
      userName: 'Tariq Mahmood',
      branchId: 'BR-001',
      branchName: 'Main Branch',
      counterId: 'CNT-001',
      counterName: 'Cash Counter 1',
      openingCash: 10000,
      openingJazzCash: 0,
      openingEasyPaisa: 0,
      openingLoadWallet: 0,
    }).shift!;
  }

  // Ensure active product with stock in BR-001 & BR-002
  const prodA = productMockService.addProduct({
    name: 'V2 Test Charger 25W',
    sku: 'V2-CHG-25',
    categoryId: 'cat-acc',
    brandId: 'brand-other',
    unitId: 'unit-pcs',
    productType: 'ACCESSORY',
    defaultPurchaseCost: 600,
    defaultSalePrice: 1000,
    reorderLevel: 5,
    imeiTracking: false,
    serialTracking: false,
    status: 'ACTIVE',
    createdBy: 'USR-SA-001',
    updatedBy: 'USR-SA-001',
  });

  stockMovementMockService.postMovement({
    productId: prodA.id,
    branchId: 'BR-001',
    movementType: 'PURCHASE_IN',
    quantity: 50,
    unitCostSnapshot: 600,
    sourceType: 'PURCHASE',
    sourceReference: 'V2-INIT-BR1',
    userId: 'USR-SA-001',
  });
  stockMovementMockService.postMovement({
    productId: prodA.id,
    branchId: 'BR-002',
    movementType: 'PURCHASE_IN',
    quantity: 30,
    unitCostSnapshot: 600,
    sourceType: 'PURCHASE',
    sourceReference: 'V2-INIT-BR2',
    userId: 'USR-SA-001',
  });

  const cust1 = customerMockService.addCustomer(
    { name: 'V2 Credit Customer One', mobile: '03007771111', status: 'ACTIVE' },
    'Super Admin'
  );
  const cust2 = customerMockService.addCustomer(
    { name: 'V2 Branch Two Customer', mobile: '03007772222', status: 'ACTIVE' },
    'Super Admin'
  );

  let partialInvoiceId = '';
  let unpaidInvoiceId = '';
  let lastCollectedPaymentId = '';

  // 1. Full cash sale
  try {
    const cashAccBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const shiftCashBefore = br1Shift.expectedBalances.cash;
    const inv = salesMockService.postSale({
      branchId: 'BR-001',
      shiftId: br1Shift.id,
      items: [makeCartItem(prodA.id, prodA.name, prodA.sku, 1, 1000, 600)],
      payments: [{ accountId: 'ACC-001', paymentMethod: 'CASH', appliedAmount: 1000, tenderedAmount: 1000 }],
      user: actor,
    });
    assert(inv.status === 'PAID', `Expected PAID, got ${inv.status}`);
    assert(inv.outstanding === 0, `Expected outstanding 0, got ${inv.outstanding}`);
    assert(inv.amountPaid === 1000, `Expected amountPaid 1000, got ${inv.amountPaid}`);
    assert(
      paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === cashAccBefore + 1000,
      'Cash drawer increased by 1000'
    );
    assert(br1Shift.expectedBalances.cash === shiftCashBefore + 1000, 'Shift cash increased by 1000');
    results.push({ id: 1, name: 'Full Cash Sale', passed: true, details: inv.invoiceNo });
  } catch (e: any) {
    results.push({ id: 1, name: 'Full Cash Sale', passed: false, details: e.message });
  }

  // 2. Partial sale (1000 total, 500 paid)
  try {
    const inv = salesMockService.postSale({
      branchId: 'BR-001',
      shiftId: br1Shift.id,
      items: [makeCartItem(prodA.id, prodA.name, prodA.sku, 1, 1000, 600)],
      customer: cust1,
      payments: [{ accountId: 'ACC-001', paymentMethod: 'CASH', appliedAmount: 500, tenderedAmount: 500 }],
      user: actor,
    });
    partialInvoiceId = inv.id;
    assert(inv.status === 'PARTIALLY_PAID', `Expected PARTIALLY_PAID, got ${inv.status}`);
    assert(inv.grandTotal === 1000, 'GrandTotal is 1000');
    assert(inv.salesRevenue === 1000, 'SalesRevenue is full 1000 on posting');
    assert(inv.amountPaid === 500, 'AmountPaid is 500');
    assert(inv.outstanding === 500, 'Outstanding is 500');
    assert(
      customerLedgerMockService.getCustomerBalance(cust1.id, 'BR-001') === 500,
      'Customer balance is 500'
    );
    results.push({ id: 2, name: 'Partial Sale (1000/500)', passed: true, details: inv.invoiceNo });
  } catch (e: any) {
    results.push({ id: 2, name: 'Partial Sale (1000/500)', passed: false, details: e.message });
  }

  // 3. Unpaid sale with registered customer
  try {
    const inv = salesMockService.postSale({
      branchId: 'BR-001',
      shiftId: br1Shift.id,
      items: [makeCartItem(prodA.id, prodA.name, prodA.sku, 2, 1000, 600)],
      customer: cust1,
      payments: [],
      user: actor,
    });
    unpaidInvoiceId = inv.id;
    assert(inv.status === 'UNPAID', `Expected UNPAID, got ${inv.status}`);
    assert(inv.amountPaid === 0, 'AmountPaid is 0');
    assert(inv.outstanding === 2000, 'Outstanding is 2000');
    assert(
      customerLedgerMockService.getCustomerBalance(cust1.id, 'BR-001') === 2500,
      'Cumulative receivable = 500 + 2000 = 2500'
    );
    results.push({ id: 3, name: 'Unpaid Sale With Customer', passed: true, details: inv.invoiceNo });
  } catch (e: any) {
    results.push({ id: 3, name: 'Unpaid Sale With Customer', passed: false, details: e.message });
  }

  // 4. Walk-in unpaid / partial blocked
  try {
    const stockBefore = inventoryStockService.getAvailableQuantity(prodA.id, 'BR-001');
    let blockedUnpaid = false;
    try {
      salesMockService.postSale({
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        items: [makeCartItem(prodA.id, prodA.name, prodA.sku, 1, 1000, 600)],
        payments: [],
        user: actor,
      });
    } catch {
      blockedUnpaid = true;
    }
    let blockedPartial = false;
    try {
      salesMockService.postSale({
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        items: [makeCartItem(prodA.id, prodA.name, prodA.sku, 1, 1000, 600)],
        payments: [{ accountId: 'ACC-001', paymentMethod: 'CASH', appliedAmount: 300 }],
        user: actor,
      });
    } catch {
      blockedPartial = true;
    }
    assert(blockedUnpaid && blockedPartial, 'Walk-in unpaid and partial must both throw');
    assert(
      inventoryStockService.getAvailableQuantity(prodA.id, 'BR-001') === stockBefore,
      'Stock untouched on blocked walk-in credit'
    );
    results.push({ id: 4, name: 'Walk-in Unpaid Blocked', passed: true, details: 'Strictly blocked with zero stock mutation' });
  } catch (e: any) {
    results.push({ id: 4, name: 'Walk-in Unpaid Blocked', passed: false, details: e.message });
  }

  // 5. Later partial payment
  try {
    const res = salesMockService.collectPayment({
      invoiceId: partialInvoiceId,
      paymentAccountId: 'ACC-001',
      paymentMethod: 'CASH',
      appliedAmount: 200,
      shiftId: br1Shift.id,
      actorUser: actor,
    });
    lastCollectedPaymentId = res.payment.paymentId;
    assert(res.payment.sourceType === 'LATER_CUSTOMER_PAYMENT', 'Source type LATER_CUSTOMER_PAYMENT');
    assert(res.invoice.amountPaid === 700, `Expected amountPaid 700, got ${res.invoice.amountPaid}`);
    assert(res.invoice.outstanding === 300, `Expected outstanding 300, got ${res.invoice.outstanding}`);
    assert(res.invoice.status === 'PARTIALLY_PAID', 'Still PARTIALLY_PAID');
    assert(customerLedgerMockService.getCustomerBalance(cust1.id, 'BR-001') === 2300, 'Customer ledger reduced to 2300');
    results.push({ id: 5, name: 'Later Partial Payment', passed: true, details: res.payment.receiptNo || '' });
  } catch (e: any) {
    results.push({ id: 5, name: 'Later Partial Payment', passed: false, details: e.message });
  }

  // 6. Multiple later payments (prior payment records immutable)
  try {
    const invBefore = salesMockService.getInvoiceById(unpaidInvoiceId)!;
    const res1 = salesMockService.collectPayment({
      invoiceId: unpaidInvoiceId,
      paymentAccountId: 'ACC-001',
      paymentMethod: 'CASH',
      appliedAmount: 600,
      shiftId: br1Shift.id,
      actorUser: actor,
    });
    const firstPmtSnapshot = { ...res1.payment };
    const res2 = salesMockService.collectPayment({
      invoiceId: unpaidInvoiceId,
      paymentAccountId: 'ACC-002',
      paymentMethod: 'JAZZCASH',
      appliedAmount: 400,
      shiftId: br1Shift.id,
      actorUser: actor,
    });
    const invAfter = salesMockService.getInvoiceById(unpaidInvoiceId)!;
    assert(invAfter.payments.length === 2, 'Two later payment records appended');
    assert(invAfter.payments[0].appliedAmount === firstPmtSnapshot.appliedAmount, 'Prior payment immutable');
    assert(invAfter.amountPaid === 1000, 'Total paid is 1000');
    assert(invAfter.outstanding === 1000, 'Remaining is 1000');
    assert(invBefore.id === invAfter.id, 'Same invoice ID');
    results.push({ id: 6, name: 'Multiple Later Payments', passed: true, details: res2.payment.receiptNo || '' });
  } catch (e: any) {
    results.push({ id: 6, name: 'Multiple Later Payments', passed: false, details: e.message });
  }

  // 7. Final later payment -> transitions to PAID
  try {
    const res = salesMockService.collectPayment({
      invoiceId: partialInvoiceId,
      paymentAccountId: 'ACC-001',
      paymentMethod: 'CASH',
      appliedAmount: 300,
      shiftId: br1Shift.id,
      actorUser: actor,
    });
    assert(res.invoice.status === 'PAID', `Expected PAID, got ${res.invoice.status}`);
    assert(res.invoice.outstanding === 0, 'Outstanding must be 0');
    assert(res.invoice.amountPaid === 1000, 'AmountPaid equals 1000');
    results.push({ id: 7, name: 'Final Later Payment -> PAID', passed: true, details: 'Status transitioned to PAID' });
  } catch (e: any) {
    results.push({ id: 7, name: 'Final Later Payment -> PAID', passed: false, details: e.message });
  }

  // 8. Zero new sales revenue created on later payment (distinct from collections)
  try {
    const netSalesBefore = salesMockService.getTodayNetSales('BR-001');
    const collectionsBefore = salesMockService.getTodayCollections('BR-001');
    const invRevBefore = salesMockService.getInvoiceById(unpaidInvoiceId)!.salesRevenue;

    salesMockService.collectPayment({
      invoiceId: unpaidInvoiceId,
      paymentAccountId: 'ACC-005',
      paymentMethod: 'BANK',
      appliedAmount: 500,
      actorUser: adminActor,
      reference: 'FT-V2-TEST8',
    });

    const netSalesAfter = salesMockService.getTodayNetSales('BR-001');
    const collectionsAfter = salesMockService.getTodayCollections('BR-001');
    const invRevAfter = salesMockService.getInvoiceById(unpaidInvoiceId)!.salesRevenue;

    assert(netSalesAfter === netSalesBefore, 'Today net sales revenue MUST NOT change on later payment');
    assert(invRevAfter === invRevBefore, 'Invoice salesRevenue unchanged');
    assert(collectionsAfter === collectionsBefore + 500, 'Today collections increased by 500');
    results.push({ id: 8, name: 'Zero New Sales Revenue On Later Payment', passed: true, details: 'Net sales unchanged; collections +500' });
  } catch (e: any) {
    results.push({ id: 8, name: 'Zero New Sales Revenue On Later Payment', passed: false, details: e.message });
  }

  // 9. Customer outstanding equals sum of unpaid balances
  try {
    const custInvoices = salesMockService.getInvoicesByCustomer(cust1.id, 'BR-001');
    const sumInvoiceOut = custInvoices.reduce((s, inv) => s + salesMockService.getInvoiceOutstanding(inv.id), 0);
    const ledgerBal = customerLedgerMockService.getCustomerBalance(cust1.id, 'BR-001');
    assert(sumInvoiceOut === 500, `Sum of unpaid balances expected 500, got ${sumInvoiceOut}`);
    assert(ledgerBal === sumInvoiceOut, `Ledger balance (${ledgerBal}) === sum(invoice outstandings) (${sumInvoiceOut})`);
    results.push({ id: 9, name: 'Customer Outstanding Reconciles With Invoices', passed: true, details: `Outstanding Rs ${ledgerBal}` });
  } catch (e: any) {
    results.push({ id: 9, name: 'Customer Outstanding Reconciles With Invoices', passed: false, details: e.message });
  }

  // 10. Cash later payment updates drawer / shift
  try {
    const drawerBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const shiftCashBefore = br1Shift.expectedBalances.cash;
    salesMockService.collectPayment({
      invoiceId: unpaidInvoiceId,
      paymentAccountId: 'ACC-001',
      paymentMethod: 'CASH',
      appliedAmount: 200,
      shiftId: br1Shift.id,
      actorUser: actor,
    });
    assert(
      paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === drawerBefore + 200,
      'Cash drawer balance updated'
    );
    assert(br1Shift.expectedBalances.cash === shiftCashBefore + 200, 'Active shift cash updated');
    results.push({ id: 10, name: 'Cash Later Payment Updates Drawer & Shift', passed: true, details: '+200 Cash' });
  } catch (e: any) {
    results.push({ id: 10, name: 'Cash Later Payment Updates Drawer & Shift', passed: false, details: e.message });
  }

  // 11. Digital later payment updates digital account only, NOT cash drawer
  try {
    const drawerBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const bankBefore = paymentAccountMockService.getAccountById('ACC-005')!.currentBalance;
    const shiftCashBefore = br1Shift.expectedBalances.cash;

    salesMockService.collectPayment({
      invoiceId: unpaidInvoiceId,
      paymentAccountId: 'ACC-005',
      paymentMethod: 'BANK',
      appliedAmount: 100,
      actorUser: adminActor,
    });

    assert(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === drawerBefore, 'Cash drawer untouched');
    assert(br1Shift.expectedBalances.cash === shiftCashBefore, 'Shift cash untouched');
    assert(paymentAccountMockService.getAccountById('ACC-005')!.currentBalance === bankBefore + 100, 'Bank account +100');
    results.push({ id: 11, name: 'Digital Later Payment Updates Digital Account Only', passed: true, details: '+100 Bank, Drawer unchanged' });
  } catch (e: any) {
    results.push({ id: 11, name: 'Digital Later Payment Updates Digital Account Only', passed: false, details: e.message });
  }

  // 12. Cross-branch payment account blocked
  try {
    // ACC-006 belongs to BR-002 (North Till Cash)
    let blockedPost = false;
    try {
      salesMockService.postSale({
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        items: [makeCartItem(prodA.id, prodA.name, prodA.sku, 1, 1000, 600)],
        payments: [{ accountId: 'ACC-006', paymentMethod: 'CASH', appliedAmount: 1000 }],
        user: actor,
      });
    } catch {
      blockedPost = true;
    }

    let blockedCollect = false;
    try {
      salesMockService.collectPayment({
        invoiceId: unpaidInvoiceId,
        paymentAccountId: 'ACC-006',
        paymentMethod: 'CASH',
        appliedAmount: 50,
        actorUser: adminActor,
      });
    } catch {
      blockedCollect = true;
    }

    assert(blockedPost && blockedCollect, 'Cross-branch accounts must be blocked on both POS and Collect Payment');
    results.push({ id: 12, name: 'Cross-Branch Account Blocked', passed: true, details: 'ACC-006 (BR-002) rejected for BR-001' });
  } catch (e: any) {
    results.push({ id: 12, name: 'Cross-Branch Account Blocked', passed: false, details: e.message });
  }

  // 13. Overpayment blocked
  try {
    let blockedSaleOver = false;
    try {
      salesMockService.postSale({
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        items: [makeCartItem(prodA.id, prodA.name, prodA.sku, 1, 1000, 600)],
        customer: cust1,
        payments: [{ accountId: 'ACC-001', paymentMethod: 'CASH', appliedAmount: 1200 }],
        user: actor,
      });
    } catch {
      blockedSaleOver = true;
    }

    const rem = salesMockService.getInvoiceOutstanding(unpaidInvoiceId); // 200 left
    let blockedCollectOver = false;
    try {
      salesMockService.collectPayment({
        invoiceId: unpaidInvoiceId,
        paymentAccountId: 'ACC-001',
        paymentMethod: 'CASH',
        appliedAmount: rem + 1,
        shiftId: br1Shift.id,
        actorUser: actor,
      });
    } catch {
      blockedCollectOver = true;
    }
    assert(blockedSaleOver && blockedCollectOver, 'Overpayments must be rejected');
    results.push({ id: 13, name: 'Overpayment Blocked', passed: true, details: 'Excess applied amounts rejected' });
  } catch (e: any) {
    results.push({ id: 13, name: 'Overpayment Blocked', passed: false, details: e.message });
  }

  // 14. Tendered / Change exact math (1000 bill, 2000 tendered -> drawer +1000, change 1000)
  try {
    const drawerBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const shiftCashBefore = br1Shift.expectedBalances.cash;

    const inv = salesMockService.postSale({
      branchId: 'BR-001',
      shiftId: br1Shift.id,
      items: [makeCartItem(prodA.id, prodA.name, prodA.sku, 1, 1000, 600)],
      payments: [{ accountId: 'ACC-001', paymentMethod: 'CASH', appliedAmount: 1000, tenderedAmount: 2000 }],
      user: actor,
    });
    assert(inv.payments[0].appliedAmount === 1000, 'AppliedAmount is 1000');
    assert(inv.payments[0].tenderedAmount === 2000, 'TenderedAmount is 2000');
    assert(inv.payments[0].changeAmount === 1000, 'ChangeAmount is 1000');
    assert(
      paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === drawerBefore + 1000,
      'Drawer credited strictly with 1000 appliedAmount'
    );
    assert(br1Shift.expectedBalances.cash === shiftCashBefore + 1000, 'Shift cash credited strictly with 1000');
    results.push({ id: 14, name: 'Tendered & Change Exact Math', passed: true, details: '2000 tendered on 1000 bill -> +1000 drawer, 1000 change' });
  } catch (e: any) {
    results.push({ id: 14, name: 'Tendered & Change Exact Math', passed: false, details: e.message });
  }

  // 15. Duplicate Collect Payment idempotency prevention
  try {
    const key = 'IDEM-V2-TEST-15';
    const bankBefore = paymentAccountMockService.getAccountById('ACC-005')!.currentBalance;
    const first = salesMockService.collectPayment({
      invoiceId: unpaidInvoiceId,
      paymentAccountId: 'ACC-005',
      paymentMethod: 'BANK',
      appliedAmount: 100,
      actorUser: adminActor,
      idempotencyKey: key,
    });
    const second = salesMockService.collectPayment({
      invoiceId: unpaidInvoiceId,
      paymentAccountId: 'ACC-005',
      paymentMethod: 'BANK',
      appliedAmount: 100,
      actorUser: adminActor,
      idempotencyKey: key,
    });
    assert(first.payment.paymentId === second.payment.paymentId, 'Same payment returned for duplicate key');
    assert(paymentAccountMockService.getAccountById('ACC-005')!.currentBalance === bankBefore + 100, 'Bank credited only ONCE');
    results.push({ id: 15, name: 'Duplicate Collect Payment Idempotency', passed: true, details: 'Second submit returned cached receipt' });
  } catch (e: any) {
    results.push({ id: 15, name: 'Duplicate Collect Payment Idempotency', passed: false, details: e.message });
  }

  // 16 & 17. Final Scope Alignment (Decision A Proportional Invoice Discount + Zero Active Sales Tax)
  try {
    // Gross Eligible 10,000 (split across 6,000 + 4,000 lines), Invoice Discount 1,000 -> Net Retail Sales 9,000, Tax = 0 (OUT OF SCOPE), GrandTotal = 9,000
    const lines = [
      makeCartItem(prodA.id, 'Item 1', 'S1', 6, 1000, 600, 'EXCLUSIVE', 15),
      makeCartItem(prodA.id, 'Item 2', 'S2', 4, 1000, 600, 'EXCLUSIVE', 15),
    ];
    const calc = salesCalculationService.calculateCartTotals(lines, 'FIXED', 1000, []);
    assert(calc.subtotal === 10000, `Expected subtotal 10000, got ${calc.subtotal}`);
    assert(calc.invoiceDiscountAmount === 1000, `Expected discount 1000, got ${calc.invoiceDiscountAmount}`);
    assert(calc.calculatedLines[0].invoiceDiscountAllocated === 600, `Line 1 alloc expected 600, got ${calc.calculatedLines[0].invoiceDiscountAllocated}`);
    assert(calc.calculatedLines[1].invoiceDiscountAllocated === 400, `Line 2 alloc expected 400, got ${calc.calculatedLines[1].invoiceDiscountAllocated}`);
    assert(calc.salesRevenue === 9000, `Expected net salesRevenue 9000, got ${calc.salesRevenue}`);
    assert(calc.taxTotal === 0, `Final No-Tax Policy: Expected taxTotal 0 even with legacy tax args, got ${calc.taxTotal}`);
    assert(calc.grandTotal === 9000, `Expected grandTotal 9000 (No Tax), got ${calc.grandTotal}`);
    results.push({ id: 16, name: 'Proportional Invoice Discount Allocation (No Tax)', passed: true, details: '600 + 400 allocated -> Base 9000, Tax 0, Total 9000' });

    assert(calc.taxLiability === 0, `Final No-Tax Policy: taxLiability must remain 0; got ${calc.taxLiability}`);
    results.push({ id: 17, name: 'No Active Tax Calculation Enforced', passed: true, details: 'Tax Liability = 0 (Tax Management out of scope)' });
  } catch (e: any) {
    results.push({ id: 16, name: 'Proportional Invoice Discount Allocation (No Tax)', passed: false, details: e.message });
    results.push({ id: 17, name: 'No Active Tax Calculation Enforced', passed: false, details: e.message });
  }

  // 18. Customer Ledger Running Balance Consistency
  try {
    const cTest = customerMockService.addCustomer({ name: 'Ledger Running Bal Cust', mobile: '03007773333', status: 'ACTIVE' }, 'Admin');
    customerLedgerMockService.recordOpeningReceivable({
      customerId: cTest.id,
      customerName: cTest.name,
      branchId: 'BR-001',
      amount: 1000,
      actorUserId: 'USR-SA-001',
      actorUserName: 'Super Admin',
    });
    const inv = salesMockService.postSale({
      branchId: 'BR-001',
      shiftId: br1Shift.id,
      items: [makeCartItem(prodA.id, prodA.name, prodA.sku, 2, 1000, 600)],
      customer: cTest,
      payments: [{ accountId: 'ACC-001', paymentMethod: 'CASH', appliedAmount: 500 }],
      user: actor,
    });
    salesMockService.collectPayment({
      invoiceId: inv.id,
      paymentAccountId: 'ACC-001',
      paymentMethod: 'CASH',
      appliedAmount: 700,
      shiftId: br1Shift.id,
      actorUser: actor,
    });
    const entries = customerLedgerMockService.getEntriesForCustomer(cTest.id, 'BR-001');
    // Opening 1000 -> +2000 (3000) -> -500 (2500) -> -700 (1800)
    assert(entries.length === 4, `Expected 4 entries, got ${entries.length}`);
    assert(entries[0].runningBalance === 1000 && entries[0].debitAmount === 1000 && entries[0].sourceType === 'OPENING_RECEIVABLE', 'Step 1 bal 1000 + canonical fields');
    assert(entries[1].runningBalance === 3000 && entries[1].debitAmount === 2000 && entries[1].sourceType === 'SALE_INVOICE', 'Step 2 bal 3000');
    assert(entries[2].runningBalance === 2500 && entries[2].creditAmount === 500 && entries[2].sourceType === 'PAYMENT_RECEIVED', 'Step 3 bal 2500');
    assert(entries[3].runningBalance === 1800 && entries[3].creditAmount === 700 && Boolean(entries[3].reference), 'Step 4 bal 1800');
    results.push({ id: 18, name: 'Customer Ledger Running Balance', passed: true, details: '1000 -> 3000 -> 2500 -> 1800' });
  } catch (e: any) {
    results.push({ id: 18, name: 'Customer Ledger Running Balance', passed: false, details: e.message });
  }

  // 19 & 20. Branch Receivable Isolation + Company Receivable = sum(Branches)
  try {
    const br2Shift = shiftMockService.getActiveShiftForUser('USR-SL-002') || shiftMockService.startShift({
      userId: 'USR-SL-002',
      userName: 'Branch 2 Cashier',
      branchId: 'BR-002',
      branchName: 'North Plaza Branch',
      counterId: 'CNT-002',
      counterName: 'North Counter',
      openingCash: 5000,
      openingJazzCash: 0,
      openingEasyPaisa: 0,
      openingLoadWallet: 0,
    }).shift!;

    const br1Before = salesMockService.getBranchCustomerReceivables('BR-001');
    const br2Before = salesMockService.getBranchCustomerReceivables('BR-002');

    salesMockService.postSale({
      branchId: 'BR-002',
      shiftId: br2Shift.id,
      items: [makeCartItem(prodA.id, prodA.name, prodA.sku, 3, 1000, 600)],
      customer: cust2,
      payments: [{ accountId: 'ACC-006', paymentMethod: 'CASH', appliedAmount: 1000 }],
      user: { id: 'USR-SL-002', fullName: 'Branch 2 Cashier', role: 'SALES' },
    });

    const br1After = salesMockService.getBranchCustomerReceivables('BR-001');
    const br2After = salesMockService.getBranchCustomerReceivables('BR-002');
    const companyAfter = salesMockService.getCompanyCustomerReceivables();

    assert(br1After === br1Before, 'BR-001 receivable isolated from BR-002 sale');
    assert(br2After === br2Before + 2000, `BR-002 receivable increased by 2000 (${br2After})`);
    assert(
      companyAfter === Math.round((br1After + br2After + salesMockService.getBranchCustomerReceivables('BR-003')) * 100) / 100,
      'Company receivables === sum of all branch receivables'
    );
    results.push({ id: 19, name: 'Branch Receivable Isolation', passed: true, details: `BR1=${br1After}, BR2=${br2After}` });
    results.push({ id: 20, name: 'Company Receivable Equals Sum of Branches', passed: true, details: `Company=${companyAfter}` });
  } catch (e: any) {
    results.push({ id: 19, name: 'Branch Receivable Isolation', passed: false, details: e.message });
    results.push({ id: 20, name: 'Company Receivable Equals Sum of Branches', passed: false, details: e.message });
  }

  // 21. Reprint Invoice Receipt creates ZERO financial transactions
  try {
    const ledgerCountBefore = accountLedgerMockService.getAllEntries().length;
    const custLedgerBefore = customerLedgerMockService.getAllEntries().length;
    const inv = salesMockService.getInvoiceById(unpaidInvoiceId)!;
    const html = renderToStaticMarkup(
      React.createElement(ThermalInvoiceReceipt, { invoice: inv, isReprint: true })
    );
    assert(html.includes(inv.invoiceNo), 'Invoice No present on 80mm receipt');
    assert(html.includes('PARTIALLY PAID'), 'Partial banner shown on partial invoice receipt');
    assert(html.includes('Remaining Balance Due'), 'Balance due line shown');
    assert(accountLedgerMockService.getAllEntries().length === ledgerCountBefore, 'Zero account ledger changes');
    assert(customerLedgerMockService.getAllEntries().length === custLedgerBefore, 'Zero customer ledger changes');
    results.push({ id: 21, name: 'Reprint Invoice Receipt Zero Side Effects', passed: true, details: `Rendered ${html.length} chars cleanly` });
  } catch (e: any) {
    results.push({ id: 21, name: 'Reprint Invoice Receipt Zero Side Effects', passed: false, details: e.message });
  }

  // 22. Reprint Payment Receipt creates ZERO financial transactions
  try {
    const ledgerCountBefore = accountLedgerMockService.getAllEntries().length;
    const custLedgerBefore = customerLedgerMockService.getAllEntries().length;
    const found = salesMockService.getPaymentById(lastCollectedPaymentId)!;
    const html = renderToStaticMarkup(
      React.createElement(ThermalPaymentReceipt, {
        payment: found.payment,
        invoice: found.invoice,
        isReprint: true,
      })
    );
    assert(html.includes(found.payment.receiptNo || found.payment.paymentId), 'Payment receipt no present');
    assert(html.includes('Payment Received'), 'Payment Received line shown');
    assert(html.includes('Remaining Outstanding'), 'Remaining Outstanding line shown');
    assert(accountLedgerMockService.getAllEntries().length === ledgerCountBefore, 'Zero account ledger changes');
    assert(customerLedgerMockService.getAllEntries().length === custLedgerBefore, 'Zero customer ledger changes');
    results.push({ id: 22, name: 'Reprint Payment Receipt Zero Side Effects', passed: true, details: `Rendered ${html.length} chars cleanly` });
  } catch (e: any) {
    results.push({ id: 22, name: 'Reprint Payment Receipt Zero Side Effects', passed: false, details: e.message });
  }

  // 23. Golden Chain Scenarios A-G End-to-End (1000->500->300->200 + 1800/2000 tender)
  try {
    const goldCust = customerMockService.addCustomer(
      { name: 'Golden Chain Customer', mobile: '03007779999', status: 'ACTIVE' },
      'Super Admin'
    );
    const netSalesBase = salesMockService.getTodayNetSales('BR-001');
    const colBase = salesMockService.getTodayCollections('BR-001');

    // Scenario B: 1,000 invoice, 500 paid now
    const invB = salesMockService.postSale({
      branchId: 'BR-001',
      shiftId: br1Shift.id,
      items: [makeCartItem(prodA.id, prodA.name, prodA.sku, 1, 1000, 600)],
      customer: goldCust,
      payments: [{ accountId: 'ACC-001', paymentMethod: 'CASH', appliedAmount: 500, tenderedAmount: 500 }],
      user: actor,
    });
    assert(invB.status === 'PARTIALLY_PAID' && invB.outstanding === 500, 'Scenario B status/outstanding');
    assert(salesMockService.getTodayNetSales('BR-001') === netSalesBase + 1000, 'Scenario B net sales +1000');
    assert(salesMockService.getTodayCollections('BR-001') === colBase + 500, 'Scenario B collections +500');

    // Scenario F check on Rs 500 due: attempt Rs 600 collect -> blocked
    let blocked600 = false;
    try {
      salesMockService.collectPayment({
        invoiceId: invB.id,
        paymentAccountId: 'ACC-001',
        paymentMethod: 'CASH',
        appliedAmount: 600,
        shiftId: br1Shift.id,
        actorUser: actor,
      });
    } catch {
      blocked600 = true;
    }
    assert(blocked600, 'Scenario F overpayment 600 on 500 due blocked');

    // Scenario C: later Rs 300 -> 200 left, zero new sales revenue
    salesMockService.collectPayment({
      invoiceId: invB.id,
      paymentAccountId: 'ACC-001',
      paymentMethod: 'CASH',
      appliedAmount: 300,
      shiftId: br1Shift.id,
      actorUser: actor,
    });
    assert(salesMockService.getInvoiceOutstanding(invB.id) === 200, 'Scenario C outstanding 200');
    assert(salesMockService.getTodayNetSales('BR-001') === netSalesBase + 1000, 'Scenario C zero new net sales');
    assert(salesMockService.getTodayCollections('BR-001') === colBase + 800, 'Scenario C collections +300');

    // Scenario D: final Rs 200 -> 0 / PAID, 3 immutable payment rows (500, 300, 200)
    salesMockService.collectPayment({
      invoiceId: invB.id,
      paymentAccountId: 'ACC-001',
      paymentMethod: 'CASH',
      appliedAmount: 200,
      shiftId: br1Shift.id,
      actorUser: actor,
    });
    const finalInv = salesMockService.getInvoiceById(invB.id)!;
    assert(finalInv.status === 'PAID' && finalInv.outstanding === 0, 'Scenario D PAID & 0 due');
    assert(
      finalInv.payments.map((p) => p.appliedAmount).join(',') === '500,300,200',
      'Scenario D payment timeline exact: 500,300,200'
    );

    // Scenario G: 1,800 sale, 2,000 tendered -> change 200, drawer +1,800
    const drawerG0 = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const invG = salesMockService.postSale({
      branchId: 'BR-001',
      shiftId: br1Shift.id,
      items: [makeCartItem(prodA.id, prodA.name, prodA.sku, 1, 1800, 600)],
      payments: [{ accountId: 'ACC-001', paymentMethod: 'CASH', appliedAmount: 1800, tenderedAmount: 2000 }],
      user: actor,
    });
    assert(invG.payments[0].changeAmount === 200, 'Scenario G change 200');
    assert(
      paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === drawerG0 + 1800,
      'Scenario G cash drawer +1800 not +2000'
    );
    results.push({ id: 23, name: 'Golden Scenarios B/C/D/F/G Chain', passed: true, details: '500->300->200 PAID + 1800/2000 tender exact' });
  } catch (e: any) {
    results.push({ id: 23, name: 'Golden Scenarios B/C/D/F/G Chain', passed: false, details: e.message });
  }

  // 24. Split Test A — Full Split (Cash 500 + JazzCash 300 + Bank 200 = 1000, zero row = SPLIT)
  try {
    const cash0 = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const jc0 = paymentAccountMockService.getAccountById('ACC-002')!.currentBalance;
    const bank0 = paymentAccountMockService.getAccountById('ACC-005')!.currentBalance;

    const inv = salesMockService.postSale({
      branchId: 'BR-001',
      shiftId: br1Shift.id,
      items: [makeCartItem(prodA.id, prodA.name, prodA.sku, 1, 1000, 600)],
      customer: cust1,
      payments: [
        { paymentAccountId: 'ACC-001', paymentMethod: 'CASH', appliedAmount: 500 },
        { paymentAccountId: 'ACC-002', paymentMethod: 'JAZZCASH', appliedAmount: 300 },
        { paymentAccountId: 'ACC-005', paymentMethod: 'BANK', appliedAmount: 200 },
      ],
      user: actor,
    });

    assert(inv.status === 'PAID', `Full split must be PAID, got ${inv.status}`);
    assert(inv.outstanding === 0, 'Full split outstanding must be 0');
    assert(inv.payments.length === 3, 'Must create 3 individual immutable payment rows');
    assert(inv.payments.every((p) => (p.paymentMethod as string) !== 'SPLIT'), 'No row may store paymentMethod = SPLIT');
    assert(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === cash0 + 500, 'Cash +500');
    assert(paymentAccountMockService.getAccountById('ACC-002')!.currentBalance === jc0 + 300, 'JazzCash +300');
    assert(paymentAccountMockService.getAccountById('ACC-005')!.currentBalance === bank0 + 200, 'Bank +200');

    // Explicit check: submitting SPLIT as a row method throws
    let rejectedSplitMethod = false;
    try {
      salesMockService.postSale({
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        items: [makeCartItem(prodA.id, prodA.name, prodA.sku, 1, 1000, 600)],
        payments: [{ paymentAccountId: 'ACC-001', paymentMethod: 'SPLIT', appliedAmount: 1000 }],
        user: actor,
      });
    } catch {
      rejectedSplitMethod = true;
    }
    assert(rejectedSplitMethod, 'Individual payment row with paymentMethod = SPLIT must throw');
    results.push({ id: 24, name: 'Split Test A: Full 3-Way Split (500+300+200)', passed: true, details: inv.invoiceNo });
  } catch (e: any) {
    results.push({ id: 24, name: 'Split Test A: Full 3-Way Split (500+300+200)', passed: false, details: e.message });
  }

  // 25-27. Split Tests B, C, D — Partial Split (Cash 200 + Easypaisa 300 = 500/1000) -> Later Bank 200 -> Final Cash 300 -> PAID
  try {
    const splitCust = customerMockService.addCustomer(
      { name: 'Partial Split Customer', mobile: '03008881111', status: 'ACTIVE' },
      'Super Admin'
    );
    const cash0 = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const ep0 = paymentAccountMockService.getAccountById('ACC-003')!.currentBalance;
    const bank0 = paymentAccountMockService.getAccountById('ACC-005')!.currentBalance;

    // Test B: Partial Split
    const inv = salesMockService.postSale({
      branchId: 'BR-001',
      shiftId: br1Shift.id,
      items: [makeCartItem(prodA.id, prodA.name, prodA.sku, 1, 1000, 600)],
      customer: splitCust,
      payments: [
        { paymentAccountId: 'ACC-001', paymentMethod: 'CASH', appliedAmount: 200 },
        { paymentAccountId: 'ACC-003', paymentMethod: 'EASYPAISA', appliedAmount: 300 },
      ],
      user: actor,
    });
    assert(inv.status === 'PARTIALLY_PAID', `Expected PARTIALLY_PAID, got ${inv.status}`);
    assert(inv.amountPaid === 500 && inv.outstanding === 500, 'Paid 500, Outstanding 500');
    assert(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === cash0 + 200, 'Cash +200');
    assert(paymentAccountMockService.getAccountById('ACC-003')!.currentBalance === ep0 + 300, 'Easypaisa +300');
    assert(customerLedgerMockService.getCustomerBalance(splitCust.id, 'BR-001') === 500, 'Customer ledger balance = 500');
    results.push({ id: 25, name: 'Split Test B: Partial Split (Cash 200 + Easypaisa 300)', passed: true, details: 'Paid 500, Outstanding 500' });

    // Test C: Later Bank Payment 200 (Zero new revenue/tax/COGS)
    const netSalesBefore = salesMockService.getTodayNetSales('BR-001');
    const cogsBefore = inv.totalCOGS;
    salesMockService.collectPayment({
      invoiceId: inv.id,
      paymentAccountId: 'ACC-005',
      paymentMethod: 'BANK',
      appliedAmount: 200,
      actorUser: adminActor,
    });
    assert(salesMockService.getInvoiceOutstanding(inv.id) === 300, 'Outstanding dropped to 300');
    assert(salesMockService.getTodayNetSales('BR-001') === netSalesBefore, 'Zero new net sales revenue');
    assert(salesMockService.getInvoiceById(inv.id)!.totalCOGS === cogsBefore, 'COGS immutable');
    assert(paymentAccountMockService.getAccountById('ACC-005')!.currentBalance === bank0 + 200, 'Bank +200');
    results.push({ id: 26, name: 'Split Test C: Later Bank Payment (200 -> 300 due)', passed: true, details: 'Zero new revenue/COGS' });

    // Test D: Final Cash Payment 300 -> PAID + reporting breakdown
    salesMockService.collectPayment({
      invoiceId: inv.id,
      paymentAccountId: 'ACC-001',
      paymentMethod: 'CASH',
      appliedAmount: 300,
      shiftId: br1Shift.id,
      actorUser: actor,
    });
    const finalInv = salesMockService.getInvoiceById(inv.id)!;
    assert(finalInv.status === 'PAID' && finalInv.outstanding === 0, 'Final payment marks PAID with 0 due');
    assert(finalInv.payments.length === 4, '4 immutable payment rows (200 Cash, 300 Easypaisa, 200 Bank, 300 Cash)');
    assert(customerLedgerMockService.getCustomerBalance(splitCust.id, 'BR-001') === 0, 'Customer receivable settled to 0');
    const breakdown = salesMockService.getCollectionsByMethod('BR-001');
    assert(breakdown.CASH > 0 && breakdown.JAZZCASH > 0 && breakdown.EASYPAISA > 0 && breakdown.BANK > 0, 'Reporting breakdown derives totals by real methods');
    results.push({ id: 27, name: 'Split Test D: Final Cash Payment & Reporting Readiness', passed: true, details: 'Outstanding 0, PAID, method totals intact' });
  } catch (e: any) {
    results.push({ id: 25, name: 'Split Test B: Partial Split (Cash 200 + Easypaisa 300)', passed: false, details: e.message });
    results.push({ id: 26, name: 'Split Test C: Later Bank Payment (200 -> 300 due)', passed: false, details: e.message });
    results.push({ id: 27, name: 'Split Test D: Final Cash Payment & Reporting Readiness', passed: false, details: e.message });
  }

  // 28. Split Test E — Split Overpayment Blocked (Cash 600 + JazzCash 500 = 1100 > 1000)
  try {
    const cash0 = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const jc0 = paymentAccountMockService.getAccountById('ACC-002')!.currentBalance;
    let blockedOver = false;
    try {
      salesMockService.postSale({
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        items: [makeCartItem(prodA.id, prodA.name, prodA.sku, 1, 1000, 600)],
        payments: [
          { paymentAccountId: 'ACC-001', paymentMethod: 'CASH', appliedAmount: 600 },
          { paymentAccountId: 'ACC-002', paymentMethod: 'JAZZCASH', appliedAmount: 500 },
        ],
        user: actor,
      });
    } catch {
      blockedOver = true;
    }
    assert(blockedOver, 'Split total 1100 on 1000 invoice must throw');
    assert(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === cash0, 'Cash account unchanged');
    assert(paymentAccountMockService.getAccountById('ACC-002')!.currentBalance === jc0, 'JazzCash unchanged');
    results.push({ id: 28, name: 'Split Test E: Split Overpayment Blocked', passed: true, details: '1100 applied on 1000 bill rejected cleanly' });
  } catch (e: any) {
    results.push({ id: 28, name: 'Split Test E: Split Overpayment Blocked', passed: false, details: e.message });
  }

  // 29. Split Test F — Cash Tender Inside Split (Cash 400 applied / 500 tendered + JazzCash 600) + LOAD_WALLET blocked
  try {
    const cash0 = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;
    const jc0 = paymentAccountMockService.getAccountById('ACC-002')!.currentBalance;
    const inv = salesMockService.postSale({
      branchId: 'BR-001',
      shiftId: br1Shift.id,
      items: [makeCartItem(prodA.id, prodA.name, prodA.sku, 1, 1000, 600)],
      payments: [
        { paymentAccountId: 'ACC-001', paymentMethod: 'CASH', appliedAmount: 400, tenderedAmount: 500 },
        { paymentAccountId: 'ACC-002', paymentMethod: 'JAZZCASH', appliedAmount: 600 },
      ],
      user: actor,
    });
    assert(inv.payments[0].appliedAmount === 400 && inv.payments[0].tenderedAmount === 500 && inv.payments[0].changeAmount === 100, 'Cash tender change = 100');
    assert(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === cash0 + 400, 'Cash drawer +400 only (not +500)');
    assert(paymentAccountMockService.getAccountById('ACC-002')!.currentBalance === jc0 + 600, 'JazzCash +600');

    // Verify LOAD_WALLET is blocked as a retail collection account
    let blockedLoadWallet = false;
    try {
      salesMockService.postSale({
        branchId: 'BR-001',
        shiftId: br1Shift.id,
        items: [makeCartItem(prodA.id, prodA.name, prodA.sku, 1, 1000, 600)],
        payments: [{ paymentAccountId: 'ACC-004', appliedAmount: 1000 }],
        user: actor,
      });
    } catch {
      blockedLoadWallet = true;
    }
    assert(blockedLoadWallet, 'LOAD_WALLET must not be accepted as a retail customer payment account');
    results.push({ id: 29, name: 'Split Test F: Cash Tender Inside Split + LOAD_WALLET Block', passed: true, details: '+400 cash, 100 change, +600 JazzCash' });
  } catch (e: any) {
    results.push({ id: 29, name: 'Split Test F: Cash Tender Inside Split + LOAD_WALLET Block', passed: false, details: e.message });
  }

  console.log('\n---------------- TEST RESULTS SUMMARY ----------------');
  let passCount = 0;
  results.forEach((r) => {
    if (r.passed) passCount++;
    console.log(`[${r.passed ? 'PASS' : 'FAIL'}] Test ${r.id}: ${r.name}`);
    console.log(`       -> ${r.details}`);
  });
  console.log(`\nTOTAL: ${passCount}/${results.length} PASSED\n`);
  if (passCount !== results.length) {
    process.exit(1);
  }
}

runSuite();
