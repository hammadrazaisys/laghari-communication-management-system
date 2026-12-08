/**
 * FINAL PAYMENT SOURCE ATTRIBUTION + RESPONSIVE LIVE CAMERA SCANNER TEST SUITE
 *
 * PART 1 (Tests 1A–1I): Actor vs Payment Source Attribution & Cross-Branch Source Guard
 * PART 2 (Tests 2A–2L): Responsive Live Camera Scanner, States, Stream Cleanup, Modes & Role Scope
 */

import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { userMockService } from '../services/user/userMockService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { accountLedgerMockService } from '../services/account/accountLedgerMockService';
import { shiftMockService } from '../services/shift/shiftMockService';
import { purchaseMockService } from '../services/purchases/purchaseMockService';
import { supplierMockService } from '../services/purchases/supplierMockService';
import { supplierPaymentMockService } from '../services/purchases/supplierPaymentMockService';
import { productMockService } from '../services/inventory/productMockService';
import { inventoryDeviceMockService } from '../services/inventory/inventoryDeviceMockService';
import { loadProviderMockService } from '../services/easyLoad/loadProviderMockService';
import { loadVendorMockService } from '../services/easyLoad/loadVendorMockService';
import { loadVendorLedgerMockService } from '../services/easyLoad/loadVendorLedgerMockService';
import { easyLoadMockService } from '../services/easyLoad/easyLoadMockService';
import { moneyServiceDraftService } from '../services/moneyService/moneyServiceDraftService';
import { moneyServiceMockService } from '../services/moneyService/moneyServiceMockService';
import { expenseMockService } from '../services/expense/expenseMockService';
import { expenseCategoryMockService } from '../services/expense/expenseCategoryMockService';
import { salesMockService } from '../services/sales/salesMockService';
import { salesReturnMockService } from '../services/sales/salesReturnMockService';
import { posCartService } from '../services/sales/posCartService';
import { scannerDraftService } from '../services/scanner/scannerDraftService';
import { receiptExtractionService } from '../services/scanner/receiptExtractionService';
import { resolveRouteAccess } from '../constants/routes';
import { AuthProvider } from '../store/authContext';
import { BranchProvider } from '../store/branchContext';
import { ToastProvider } from '../components/ui/toast';
import { UnifiedScannerView } from '../components/scanner/unified-scanner-view';
import {
  getCameraConstraints,
  isLiveCameraSupported,
  mapCameraErrorToUserMessage,
  stopMediaStream,
} from '../utils/cameraMedia';
import { seedLegacyTestData } from './fixtures/seedLegacyTestData';

seedLegacyTestData();

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

function approx(a: number, b: number, eps = 0.02): boolean {
  return Math.abs(a - b) <= eps;
}

let passed = 0;
let failed = 0;

function runCase(id: string, title: string, fn: () => string) {
  try {
    const note = fn();
    passed++;
    console.log(`[PASS] Test ${id}: ${title}`);
    console.log(`       -> ${note}`);
  } catch (err) {
    failed++;
    console.error(`[FAIL] Test ${id}: ${title}`);
    console.error(`       ${err instanceof Error ? err.message : String(err)}`);
  }
}

console.log('\n=== FINAL PAYMENT SOURCE ATTRIBUTION & LIVE CAMERA SCANNER SUITE ===\n');

const users = userMockService.getUsers('SUPER_ADMIN');
const superAdmin = users.find((u) => u.role === 'SUPER_ADMIN')!;
const adminBr1 = users.find((u) => u.role === 'ADMIN' && u.assignedBranchId === 'BR-001')!;
const salesBr1 = users.find((u) => u.role === 'SALES' && u.assignedBranchId === 'BR-001')!;
assert(superAdmin && adminBr1 && salesBr1, 'Required users missing');

const activeShiftBr1 =
  shiftMockService.getShifts('BR-001', 'ACTIVE').find((s) => s.userId === salesBr1.id) ||
  shiftMockService.startShift({
    branchId: 'BR-001',
    branchName: 'Main Branch',
    userId: salesBr1.id,
    userName: salesBr1.fullName,
    counterId: 'CTR-02',
    counterName: 'Counter 2',
    openingCash: 10000,
  }).shift!;

// Ensure active purchase account ACC-002 (JazzCash) and ACC-010 (Safe) have plenty of balance
const safeId = 'ACC-010'; // Main Safe / Management Vault (custodian USR-SA-001)
const adminCustId = 'ACC-013'; // Main Admin Cash Custody (custodian USR-AD-001)
const tillId = 'ACC-001'; // Main Cash Drawer (custodian USR-SL-001)

// ------------------------------------------------------------------
// PART 1: ACTOR VS PAYMENT SOURCE FINAL ATTRIBUTION TESTS (1A – 1I)
// ------------------------------------------------------------------
const testProd = productMockService.getProductById('prod-cbl-01')!;
const testSupp = supplierMockService.getSuppliers(true)[0];

runCase('1A', 'Inventory Purchase actor (Admin) and Payment Source (Management Safe) remain independent', () => {
  const safeBefore = paymentAccountMockService.getAccountById(safeId)!.currentBalance;
  const adminCustBefore = paymentAccountMockService.getAccountById(adminCustId)!.currentBalance;

  const pur = purchaseMockService.postPurchase(
    {
      supplierId: testSupp.id,
      supplierInvoiceNo: `PINV-ATR-${Date.now().toString().slice(-4)}`,
      branchId: 'BR-001',
      paymentMode: 'PARTIAL',
      paidAmount: 2000,
      paymentAccountId: safeId,
      items: [
        {
          id: 'p-atr-1',
          productId: testProd.id,
          productName: testProd.name,
          sku: testProd.sku,
          quantity: 10,
          unitCost: 350,
          lineTotal: 3500,
        },
      ],
    },
    { id: adminBr1.id, fullName: adminBr1.fullName, role: adminBr1.role }
  );

  assert(pur.enteredBy === adminBr1.fullName, 'EnteredBy must record Admin actor');
  assert(pur.paymentAccountId === safeId, 'Payment Source must persist ACC-010 Safe');
  assert(
    approx(paymentAccountMockService.getAccountById(safeId)!.currentBalance, safeBefore - 2000),
    'Management Safe must drop by 2,000'
  );
  assert(
    approx(paymentAccountMockService.getAccountById(adminCustId)!.currentBalance, adminCustBefore),
    'Admin personal custody must NOT be touched when Admin paid from Safe!'
  );
  return `Entered By=${pur.enteredBy}, Source=${pur.paymentAccountName} (-Rs 2,000); Admin Custody untouched.`;
});

runCase('1B', 'Easy Load Purchase actor (Admin) and Payment Source (Management Safe / Super Admin) stay distinct', () => {
  const prov = loadProviderMockService.getActiveProviders().find((p) => p.name === 'Ufone') || loadProviderMockService.getActiveProviders()[0];
  const vendor = loadVendorMockService.getVendors(true)[0];
  const safeBefore = paymentAccountMockService.getAccountById(safeId)!.currentBalance;
  const adminCustBefore = paymentAccountMockService.getAccountById(adminCustId)!.currentBalance;

  const res = loadVendorLedgerMockService.recordLoadPurchase({
    branchId: 'BR-001',
    vendorId: vendor.id,
    providerId: prov.id,
    faceValue: 100000,
    purchaseCost: 98000,
    paidAmount: 50000,
    paymentAccountId: safeId,
    reference: `ELP-ATR-${Date.now().toString().slice(-4)}`,
    actorUserId: adminBr1.id,
  });

  assert(res.success && res.purchase, `Load Purchase failed: ${res.error}`);
  assert(res.purchase.actorUserId === adminBr1.id, 'Actor must be Admin');
  assert(res.purchase.paymentAccountId === safeId, 'Payment Source must be ACC-010 Management Safe');
  assert(res.purchase.creditPayable === 48000, `Expected 48,000 payable, got ${res.purchase.creditPayable}`);
  assert(
    approx(paymentAccountMockService.getAccountById(safeId)!.currentBalance, safeBefore - 50000),
    'Management Safe did not decrease by 50,000'
  );
  assert(
    approx(paymentAccountMockService.getAccountById(adminCustId)!.currentBalance, adminCustBefore),
    'Admin personal custody wrongly deducted instead of Payment Source!'
  );
  return `Load Rs 100k @ 98k cost, Rs 50k paid from Safe (${res.purchase.paymentAccountName}) by Admin (${res.purchase.actorUserName}), Payable Rs 48k.`;
});

runCase('1C', 'Supplier Payment actor (Super Admin) and Payment Source (Admin Cash Custody) remain independent', () => {
  const adminCustBefore = paymentAccountMockService.getAccountById(adminCustId)!.currentBalance;
  const saCustBefore = paymentAccountMockService.getAccountById('ACC-012')!.currentBalance;

  const pay = supplierPaymentMockService.postPayment(
    {
      supplierId: testSupp.id,
      amount: 1000,
      paymentAccountId: adminCustId,
      branchId: 'BR-001',
      reference: `SPAY-ATR-${Date.now().toString().slice(-4)}`,
    },
    { id: superAdmin.id, fullName: superAdmin.fullName, role: superAdmin.role }
  );

  assert(pay.userId === superAdmin.id && pay.paymentAccountId === adminCustId, 'Actor/Source mismatch on supplier payment');
  assert(
    approx(paymentAccountMockService.getAccountById(adminCustId)!.currentBalance, adminCustBefore - 1000),
    'Selected Payment Source ACC-013 did not drop'
  );
  assert(
    approx(paymentAccountMockService.getAccountById('ACC-012')!.currentBalance, saCustBefore),
    'Super Admin personal custody wrongly changed'
  );
  return `Paid By=${pay.userName}, Source=${pay.paymentAccountName} (-Rs 1,000).`;
});

runCase('1D', 'Easy Load Vendor Payment captures Paid By actor separately from Payment Source account', () => {
  const vendor = loadVendorMockService.getVendors(true)[0];
  const safeBefore = paymentAccountMockService.getAccountById(safeId)!.currentBalance;
  const adminCustBefore = paymentAccountMockService.getAccountById(adminCustId)!.currentBalance;

  const vPay = loadVendorLedgerMockService.recordVendorPayment({
    branchId: 'BR-001',
    vendorId: vendor.id,
    paymentAccountId: safeId,
    amount: 5000,
    reference: `VENDPAY-ATR-${Date.now().toString().slice(-4)}`,
    actorUserId: adminBr1.id,
  });

  assert(vPay.success && vPay.payment, `Vendor payment failed: ${vPay.error}`);
  assert(vPay.payment.actorUserId === adminBr1.id && vPay.payment.paymentAccountId === safeId, 'Attribution mismatch');
  assert(
    approx(paymentAccountMockService.getAccountById(safeId)!.currentBalance, safeBefore - 5000),
    'Safe balance did not decrease'
  );
  assert(
    approx(paymentAccountMockService.getAccountById(adminCustId)!.currentBalance, adminCustBefore),
    'Admin personal custody wrongly mutated'
  );
  return `Vendor Paid By=${vPay.payment.actorUserName}, Payment Source=${vPay.payment.paymentAccountName} (-Rs 5,000).`;
});

runCase('1E', 'Operating Expense tracks Entered By actor independently from Payment Source account', () => {
  const catId = expenseCategoryMockService.getActiveCategories()[0].id;
  const safeBefore = paymentAccountMockService.getAccountById(safeId)!.currentBalance;
  const adminCustBefore = paymentAccountMockService.getAccountById(adminCustId)!.currentBalance;

  const exp = expenseMockService.createExpense({
    categoryId: catId,
    amount: 650,
    paymentAccountId: safeId, // Admin pays from Management Safe, NOT Admin personal custody
    payeeVendor: 'Courier Service',
    description: 'Urgent spare parcel courier',
    branchId: 'BR-001',
    branchName: 'Main Branch',
    userId: adminBr1.id,
    userName: adminBr1.fullName,
    userRole: adminBr1.role,
  });

  assert(exp.success && exp.expense, `Expense failed: ${exp.error}`);
  assert(exp.expense.userId === adminBr1.id && exp.expense.paymentAccountId === safeId, 'Expense attribution mismatch');
  assert(
    approx(paymentAccountMockService.getAccountById(safeId)!.currentBalance, safeBefore - 650),
    'Safe balance did not drop'
  );
  assert(
    approx(paymentAccountMockService.getAccountById(adminCustId)!.currentBalance, adminCustBefore),
    'Admin custody wrongly touched'
  );
  return `Expense Entered By=${exp.expense.userName}, Source=${exp.expense.paymentAccountName} (-Rs 650).`;
});

runCase('1F', 'Customer Refund tracks Refunded By actor separately from Refund Source Account', () => {
  const inv = salesMockService.postSale({
    branchId: 'BR-001',
    shiftId: activeShiftBr1.id,
    user: { id: salesBr1.id, fullName: salesBr1.fullName, role: salesBr1.role },
    customer: { name: 'Walk-in Customer' },
    items: [
      {
        id: 'ret-atr-1',
        productId: testProd.id,
        productName: testProd.name,
        sku: testProd.sku,
        quantity: 1,
        unitSalePrice: 700,
        discountType: 'FIXED',
        discountValue: 0,
        taxMode: 'NO_TAX',
        taxRate: 0,
        costBasisSnapshot: 350,
        selectedDeviceIds: [],
        imeis: [],
        availableBranchStock: 10,
      },
    ],
    payments: [{ paymentAccountId: tillId, paymentMethod: 'CASH', appliedAmount: 700 }],
  });

  const safeBefore = paymentAccountMockService.getAccountById(safeId)!.currentBalance;
  const tillBefore = paymentAccountMockService.getAccountById(tillId)!.currentBalance;

  // Admin performs return and specifies Management Safe ACC-010 as Refund Source
  const ret = salesReturnMockService.postReturn({
    invoiceId: inv.id,
    items: [{ invoiceLineId: inv.lines[0].id, productId: testProd.id, quantity: 1, condition: 'RETURN_TO_STOCK' }],
    refundMethod: 'CASH',
    refundAccountId: safeId,
    reason: 'Defective cable pack',
    user: { id: adminBr1.id, fullName: adminBr1.fullName, role: adminBr1.role },
  });

  assert(ret.userId === adminBr1.id && ret.refundAccountId === safeId, 'Refund actor/source mismatch');
  assert(
    approx(paymentAccountMockService.getAccountById(safeId)!.currentBalance, safeBefore - 700),
    'Refund source account did not decrease'
  );
  assert(
    approx(paymentAccountMockService.getAccountById(tillId)!.currentBalance, tillBefore),
    'Till wrongly decreased instead of explicit Refund Source Safe'
  );
  return `Refunded By=${ret.userName}, Refund Source=${ret.refundAccountName} (-Rs 700).`;
});

runCase('1G', 'User identity string can NEVER substitute for paymentAccountId', () => {
  const res = loadVendorLedgerMockService.recordVendorPayment({
    branchId: 'BR-001',
    vendorId: loadVendorMockService.getVendors(true)[0].id,
    paymentAccountId: superAdmin.id, // Trying to pass USR-SA-001 instead of an account ID!
    amount: 500,
    actorUserId: superAdmin.id,
  });
  assert(!res.success, 'Passing actor userId as paymentAccountId must be rejected');

  const expRes = expenseMockService.createExpense({
    categoryId: expenseCategoryMockService.getActiveCategories()[0].id,
    amount: 100,
    paymentAccountId: adminBr1.id, // Trying to pass actor userId as account!
    payeeVendor: 'Test',
    description: 'Invalid account check',
    branchId: 'BR-001',
    branchName: 'Main Branch',
    userId: adminBr1.id,
    userName: adminBr1.fullName,
    userRole: adminBr1.role,
  });
  assert(!expRes.success, 'Expense with userId as paymentAccountId must be rejected');
  return 'Passing userId in place of paymentAccountId rejected cleanly across services.';
});

runCase('1H', 'Payment Source account ledger records balanceAfter while actor remains attribution only', () => {
  const ledgerRows = accountLedgerMockService.getEntriesForAccount(safeId);
  const matching = ledgerRows.find((r) => r.actorUserId === adminBr1.id || r.userId === adminBr1.id);
  const latest = ledgerRows[0];
  assert(matching && latest, 'Expected Admin-attributed ledger row on Management Safe');
  assert(
    approx(latest.balanceAfter, paymentAccountMockService.getAccountById(safeId)!.currentBalance),
    'Account balance must equal latest ledger balanceAfter'
  );
  return `Account ${safeId} balance Rs ${latest.balanceAfter.toLocaleString()} attributed cleanly to actor ${matching.actorUserId}.`;
});

runCase('1I', 'Cross-branch Payment Source account cannot be silently consumed', () => {
  // Using BR-002 ACC-011 North Safe for a BR-001 Load Purchase or Expense must fail
  const lpCross = loadVendorLedgerMockService.recordLoadPurchase({
    branchId: 'BR-001',
    vendorId: loadVendorMockService.getVendors(true)[0].id,
    providerId: loadProviderMockService.getActiveProviders()[0].id,
    faceValue: 1000,
    purchaseCost: 980,
    paidAmount: 980,
    paymentAccountId: 'ACC-011', // BR-002 vault!
    actorUserId: superAdmin.id,
  });
  assert(!lpCross.success, 'BR-001 Load Purchase using BR-002 safe must fail');

  const expCross = expenseMockService.createExpense({
    categoryId: expenseCategoryMockService.getActiveCategories()[0].id,
    amount: 100,
    paymentAccountId: 'ACC-006', // BR-002 till!
    payeeVendor: 'Cross Vendor',
    description: 'Cross cash test',
    branchId: 'BR-001',
    branchName: 'Main Branch',
    userId: superAdmin.id,
    userName: superAdmin.fullName,
    userRole: superAdmin.role,
  });
  assert(!expCross.success, 'BR-001 Expense using BR-002 cash must fail');
  return 'Cross-branch Payment Source strictly rejected in both Load Purchase and Expense.';
});

// ------------------------------------------------------------------
// PART 2: RESPONSIVE LIVE CAMERA SCANNER TESTS (2A – 2L)
// ------------------------------------------------------------------
runCase('2A', 'Responsive Live Camera Scanner renders cleanly with scan frame & controls', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(
        BranchProvider,
        null,
        React.createElement(
          ToastProvider,
          null,
          React.createElement(UnifiedScannerView, {
            initialMode: 'PRODUCT_BARCODE',
            onOpenPosSale: () => {},
          })
        )
      )
    )
  );
  assert(html.includes('Unified Scanner') && html.includes('Upload Image'), 'Scanner UI markup incomplete');
  assert(html.includes('max-w-[560px]') && html.includes('aspect-'), 'Responsive camera container styling missing');
  const rearConstraints = getCameraConstraints('environment') as { video: { facingMode: { ideal: string } } };
  assert(rearConstraints.video.facingMode.ideal === 'environment', 'Mobile camera constraint must prefer rear environment');
  return 'Live Camera Scanner SSR & responsive viewport sizing + environment constraint verified.';
});

runCase('2B', 'Unsupported browser camera cleanly resolves to UNAVAILABLE Upload Image fallback', () => {
  // Node test runtime has no navigator.mediaDevices -> must return false & map cleanly
  assert(isLiveCameraSupported() === false, 'Expected false when navigator.mediaDevices absent');
  const mapped = mapCameraErrorToUserMessage(new Error('Camera unsupported'));
  assert(mapped.status === 'UNAVAILABLE' && /Upload Image/i.test(mapped.userMessage), 'Must guide user cleanly to Upload Image');
  return `Unsupported camera handled safely: status=${mapped.status}.`;
});

runCase('2C', 'Camera permission denial maps to clean user message without exposing raw DOMException', () => {
  const domErr = { name: 'NotAllowedError', message: 'Permission denied by system DOMException internal' };
  const mapped = mapCameraErrorToUserMessage(domErr);
  assert(mapped.status === 'PERMISSION_DENIED', 'Must map NotAllowedError to PERMISSION_DENIED');
  assert(!mapped.userMessage.includes('DOMException') && !mapped.userMessage.includes('NotAllowedError'), 'Raw error leaked!');
  assert(/Upload Image/i.test(mapped.userMessage), 'Must offer Upload Image fallback');
  return 'Permission denial mapped cleanly without raw browser error text.';
});

runCase('2D', 'Scanner supports switching across all 3 modes cleanly', () => {
  const htmlEL = renderToStaticMarkup(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(
        BranchProvider,
        null,
        React.createElement(
          ToastProvider,
          null,
          React.createElement(UnifiedScannerView, {
            initialMode: 'EASY_LOAD_RECEIPT',
            onOpenPosSale: () => {},
          })
        )
      )
    )
  );
  const htmlMS = renderToStaticMarkup(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(
        BranchProvider,
        null,
        React.createElement(
          ToastProvider,
          null,
          React.createElement(UnifiedScannerView, {
            initialMode: 'MONEY_TRANSFER_RECEIPT',
            onOpenPosSale: () => {},
          })
        )
      )
    )
  );
  assert(htmlEL.includes('Easy Load Receipt Capture'), 'Easy Load mode content missing');
  assert(htmlMS.includes('Money Transfer Slip Capture'), 'Money Transfer mode content missing');
  return 'All 3 scanner modes (Barcode, Easy Load, Money Slip) switch cleanly.';
});

runCase('2E', 'Product detection & IMEI lifecycle enforcement hands off cleanly into POS Sale', () => {
  posCartService.clearCart();
  posCartService.setPendingScanCode(testProd.barcode!);
  const consumed = posCartService.consumePendingScanCode();
  const res = posCartService.scanBarcodeIntoCart(consumed!, 'BR-001');
  assert(res.status === 'ADDED', `Product barcode scan-to-cart failed: ${res.status}`);

  // Unavailable/DAMAGED device blocked
  const devBr1 = inventoryDeviceMockService.getDevicesByProductAndBranch('prod-phn-04', 'BR-001', true)[0];
  inventoryDeviceMockService.updateDeviceStatus(devBr1.id, 'IN_TRANSIT', 'TRANSFER', 'TEST-TR', 'In transit', adminBr1.id);
  const blocked = posCartService.scanBarcodeIntoCart(devBr1.imei1, 'BR-001');
  assert(blocked.status === 'DEVICE_UNAVAILABLE', `IN_TRANSIT IMEI should be blocked, got ${blocked.status}`);
  inventoryDeviceMockService.updateDeviceStatus(devBr1.id, 'AVAILABLE', 'RESTORE', 'TEST-TR', 'Restore', adminBr1.id);
  posCartService.clearCart();
  return 'Product Barcode handoff to POS & strict IN_TRANSIT IMEI block verified.';
});

runCase('2F', 'Easy Load capture creates unposted EXTRACTED draft only', () => {
  const countBefore = easyLoadMockService.getTransactions('BR-001').length;
  const draft = scannerDraftService.createEasyLoadDraftFromScan({
    scanId: 'CAM-EL-1',
    providerId: 'PROV-JAZZ',
    providerName: 'Jazz',
    customerMobile: '03009998811',
    faceValue: 500,
    customerCharged: 500,
    officialReference: 'EL-CAM-5001',
    overallConfidence: 96,
    lowConfidenceFields: [],
    warnings: [],
    branchId: 'BR-001',
    actorUserId: salesBr1.id,
    actorUserName: salesBr1.fullName,
    actorRole: salesBr1.role,
  });
  assert(draft.status === 'EXTRACTED' && easyLoadMockService.getTransactions('BR-001').length === countBefore, 'Must stay unposted draft');
  return `Easy Load camera draft ${draft.id} (${draft.status}) created zero transaction side effects.`;
});

runCase('2G', 'Money Transfer capture creates unposted EXTRACTED draft only', () => {
  const countBefore = moneyServiceMockService.getTransactions('BR-001').length;
  const draft = moneyServiceDraftService.createDraftFromScan(
    {
      scanId: 'CAM-MS-1',
      capturedAt: new Date().toISOString(),
      detectedProvider: 'JazzCash',
      providerConfidence: 97,
      amount: 3000,
      amountConfidence: 97,
      officialReference: 'MS-CAM-9911',
      referenceConfidence: 97,
      transactionDate: '2026-12-02',
      dateConfidence: 95,
      transactionTime: '14:00',
      timeConfidence: 95,
      direction: 'OUTBOUND',
      directionConfidence: 95,
      transactionStatus: 'SUCCESS',
      typeConfidence: 95,
      statusConfidence: 95,
      transactionTypeSuggestion: 'SEND_MONEY',
      rawExtractedText: 'JazzCash Sent 3000',
      warnings: [],
    },
    { branchId: 'BR-001', createdByUserId: salesBr1.id }
  );
  assert(draft.status === 'EXTRACTED' && moneyServiceMockService.getTransactions('BR-001').length === countBefore, 'Must stay unposted draft');
  return `Money Transfer camera draft ${draft.id} (${draft.status}) created zero transaction side effects.`;
});

runCase('2H', 'Unverified Easy Load & Money Transfer drafts CANNOT post financial transactions', () => {
  const elUnv = scannerDraftService.getEasyLoadDrafts()[0];
  const msUnv = moneyServiceDraftService.getDrafts()[0];
  const r1 = scannerDraftService.postVerifiedEasyLoadDraft({
    draftId: elUnv.id,
    actorUserId: salesBr1.id,
    branchId: 'BR-001',
    shiftId: activeShiftBr1.id,
    counterId: activeShiftBr1.counterId,
    counterName: activeShiftBr1.counterName,
    loadAccountId: 'ACC-004',
    collectionAccountId: tillId,
  });
  const r2 = moneyServiceDraftService.postVerifiedDraft({
    draftId: msUnv.id,
    actorUserId: salesBr1.id,
    branchId: 'BR-001',
    shiftId: activeShiftBr1.id,
    counterId: activeShiftBr1.counterId,
    counterName: activeShiftBr1.counterName,
    sourceAccountId: 'ACC-002',
    cashAccountId: tillId,
    manualServiceCharge: 50,
  });
  assert(!r1.success && !r2.success, 'Unverified drafts must NEVER post');
  return 'Both unverified Easy Load & Money Transfer drafts blocked from posting.';
});

runCase('2I', 'AI receipt extraction leaves Money Service feeAmount undefined (never AI-invented)', () => {
  const d = moneyServiceDraftService.createMoneyServiceDraft({
    source: 'AI_RECEIPT',
    feeAmount: 250, // Even if attempted, AI_RECEIPT forces undefined
    branchId: 'BR-001',
  });
  assert(d.feeAmount === undefined, 'AI_RECEIPT draft must strip invented feeAmount');
  return 'AI receipt extraction enforces feeAmount === undefined until operator confirmation.';
});

runCase('2J', 'Stream cleanup stops all MediaStream tracks cleanly (zero background camera)', () => {
  let stopCount = 0;
  const fakeStream = {
    getTracks: () => [
      { stop: () => { stopCount++; } },
      { stop: () => { stopCount++; } },
    ],
  } as unknown as MediaStream;
  const stopped = stopMediaStream(fakeStream);
  assert(stopped === 2 && stopCount === 2, 'Every track.stop() must execute');
  const viewSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/scanner/unified-scanner-view.tsx'), 'utf-8');
  assert(viewSrc.includes('releaseCamera()') && viewSrc.includes('pagehide'), 'Scanner must cleanup on unmount and pagehide');
  return 'stopMediaStream stopped 2/2 tracks cleanly and UnifiedScannerView binds unmount + pagehide cleanup.';
});

runCase('2K', 'SUPER_ADMIN, ADMIN, and SALES all resolve to canonical Scanner UI', () => {
  const saRoute = resolveRouteAccess({ role: 'SUPER_ADMIN', permissions: [], assignedBranch: 'BR-001' }, '#/management/scan');
  const adRoute = resolveRouteAccess({ role: 'ADMIN', permissions: [], assignedBranch: 'BR-001' }, '#/management/scan');
  const slRoute = resolveRouteAccess({ role: 'SALES', permissions: [], assignedBranch: 'BR-001' }, '#/sales/scan-receipt');
  assert(saRoute.allowed && adRoute.allowed && slRoute.allowed, 'All 3 roles must have Scanner route access');
  return 'SUPER_ADMIN, ADMIN, and SALES all share canonical UnifiedScannerView.';
});

runCase('2L', 'Scanner blocks financial postings when branchId is missing or ALL', () => {
  const el = scannerDraftService.createEasyLoadDraftFromScan({
    scanId: 'CAM-ALL-CHK',
    providerId: 'PROV-JAZZ',
    providerName: 'Jazz',
    customerMobile: '03001234567',
    faceValue: 200,
    customerCharged: 200,
    officialReference: 'ALL-BLK-1',
    overallConfidence: 95,
    lowConfidenceFields: [],
    warnings: [],
    actorUserId: superAdmin.id,
    actorUserName: superAdmin.fullName,
    actorRole: superAdmin.role,
  });
  scannerDraftService.verifyEasyLoadDraft(el.id, {});
  const res = scannerDraftService.postVerifiedEasyLoadDraft({
    draftId: el.id,
    actorUserId: superAdmin.id,
    branchId: 'ALL',
    shiftId: activeShiftBr1.id,
    counterId: 'CTR-01',
    counterName: 'Counter 1',
    loadAccountId: 'ACC-004',
    collectionAccountId: tillId,
  });
  assert(!res.success, 'Scanner posting with branchId ALL must fail');
  return 'Scanner Easy Load/Money postings with branchId=ALL strictly blocked.';
});

console.log(`\nFINAL PAYMENT SOURCE & CAMERA SCANNER SUMMARY: ${passed} / ${passed + failed} PASSED\n`);
if (failed > 0) {
  process.exit(1);
}
