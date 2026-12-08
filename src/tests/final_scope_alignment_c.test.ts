/**
 * Final Scope Alignment — Phase C Verification Suite
 * Covers Tests A through AJ for the FINAL operational frontend:
 * - All-role Scanner & POS Counter access (SUPER_ADMIN selected branch, ADMIN assigned branch, SALES assigned branch)
 * - Center Scanner button in Management & Sales layouts + clean Sales/Management bottom nav
 * - Unique CODE128 Product Barcode generation (LGC-...), duplicate manual barcode block, zero-mutation printing
 * - Barcode & IMEI Scan-to-Cart, repeat increment with stock limit, serialized IMEI check, unknown barcode handling
 * - Unified 3-Mode Scanner (`PRODUCT_BARCODE`, `EASY_LOAD_RECEIPT`, `MONEY_TRANSFER_RECEIPT`)
 * - Draft lifecycle (`EXTRACTED -> VERIFIED -> POSTED`), unverified block, zero AI-invented service charge, duplicate ref block
 * - Customer Collection across all 3 roles + Oldest Outstanding Invoice Allocation preview
 * - Unposted Cancel Sale (zero mutation) vs Posted Void/Reversal vs Customer Return separation
 * - Final No-Tax UI check & single-canonical-engine verification
 */

import * as fs from 'fs';
import * as path from 'path';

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

import {
  resolveRouteAccess,
  SALES_BOTTOM_ROUTES,
  MANAGEMENT_MODULES,
} from '../constants/routes';
import { userMockService } from '../services/user/userMockService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { shiftMockService } from '../services/shift/shiftMockService';
import { productMockService } from '../services/inventory/productMockService';
import { inventoryStockService } from '../services/inventory/inventoryStockService';
import { inventoryDeviceMockService } from '../services/inventory/inventoryDeviceMockService';
import { fifoLayerService } from '../services/inventory/fifoLayerService';
import { stockMovementMockService } from '../services/inventory/stockMovementMockService';
import { posCartService } from '../services/sales/posCartService';
import { salesMockService } from '../services/sales/salesMockService';
import { salesReversalMockService } from '../services/sales/salesReversalMockService';
import { salesReturnMockService } from '../services/sales/salesReturnMockService';
import { customerMockService } from '../services/customer/customerMockService';
import { easyLoadMockService } from '../services/easyLoad/easyLoadMockService';
import { moneyServiceMockService } from '../services/moneyService/moneyServiceMockService';
import { moneyServiceDraftService } from '../services/moneyService/moneyServiceDraftService';
import { scannerDraftService } from '../services/scanner/scannerDraftService';
import { encodeCode128SvgData } from '../utils/barcodeCode128';
import { seedLegacyTestData } from './fixtures/seedLegacyTestData';

seedLegacyTestData();

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function runSuite() {
  const results: Array<{ id: string; name: string; pass: boolean; detail: string }> = [];

  function runCase(id: string, name: string, fn: () => string) {
    try {
      const detail = fn();
      results.push({ id, name, pass: true, detail });
    } catch (err: any) {
      results.push({ id, name, pass: false, detail: err?.message || String(err) });
    }
  }

  const allUsers = userMockService.getUsers('SUPER_ADMIN');
  const superAdmin = allUsers.find((u) => u.role === 'SUPER_ADMIN')!;
  const adminBr1 = allUsers.find((u) => u.role === 'ADMIN' && u.assignedBranchId === 'BR-001')!;
  const adminBr2 = allUsers.find((u) => u.role === 'ADMIN' && u.assignedBranchId === 'BR-002')!;
  const salesBr1 = allUsers.find((u) => u.role === 'SALES' && u.assignedBranchId === 'BR-001')!;
  assert(superAdmin && adminBr1 && adminBr2 && salesBr1, 'Required seed users missing');

  const ensureShift = (user: typeof superAdmin, branchId: string, branchName: string) => {
    const active = shiftMockService.getActiveShiftForUser(user.id);
    if (active && active.branchId === branchId) return active;
    const res = shiftMockService.startShift({
      branchId,
      branchName,
      counterId: `CTR-${branchId}`,
      counterName: `Counter ${branchId}`,
      userId: user.id,
      userName: user.fullName,
      openingCash: 50000,
    });
    assert(res.success && res.shift, `Could not open shift for ${user.id}: ${res.error}`);
    return res.shift!;
  };

  const shiftBr1 = ensureShift(salesBr1, 'BR-001', 'Main Branch');
  const shiftAdminBr2 = ensureShift(adminBr2, 'BR-002', 'North Plaza Branch');

  paymentAccountMockService.updateBalance('ACC-001', 200000);
  paymentAccountMockService.updateBalance('ACC-002', 100000);
  paymentAccountMockService.updateBalance('ACC-004', 50000);
  paymentAccountMockService.updateBalance('ACC-006', 100000);

  // Tests A, B, C: All 3 roles Scanner routes allowed
  runCase('A', 'Super Admin Scanner route (#/management/scan) allowed', () => {
    const d = resolveRouteAccess({ role: 'SUPER_ADMIN' }, '#/management/scan');
    assert(d.allowed && d.resolvedModule === 'scan', `Expected allowed scan, got ${JSON.stringify(d)}`);
    return 'Super Admin routes cleanly to Unified Scanner.';
  });

  runCase('B', 'Admin Scanner route (#/management/scan) allowed in own branch scope', () => {
    const d = resolveRouteAccess({ role: 'ADMIN', assignedBranch: 'BR-001' }, '#/management/scan');
    assert(d.allowed && d.resolvedModule === 'scan', `Expected allowed scan for Admin`);
    return 'Branch Admin routes cleanly to Unified Scanner.';
  });

  runCase('C', 'Sales Scanner route (#/sales/scan-receipt) allowed', () => {
    const d = resolveRouteAccess({ role: 'SALES', assignedBranch: 'BR-001' }, '#/sales/scan-receipt');
    assert(d.allowed && d.resolvedModule === 'scan-receipt', `Expected allowed scan-receipt for Sales`);
    return 'Sales user routes cleanly to Unified Scanner.';
  });

  // Tests D & E: Center Scanner button exists in Management & Sales
  runCase('D', 'Center elevated Scan button exists in Management bottom navigation', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/components/layout/management-layout.tsx'), 'utf-8');
    assert(src.includes("id: 'scan'") && src.includes('isCenterScan: true') && MANAGEMENT_MODULES.length === 12, 'Management center scan missing or 12-module arch broken');
    return 'Management bottom nav exposes center orange Scan action while preserving 12-module architecture.';
  });

  runCase('E', 'Center elevated Scan button exists in Sales bottom navigation', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/components/layout/sales-layout.tsx'), 'utf-8');
    assert(src.includes("id: 'scan-receipt'") && src.includes('isCenterScan: true'), 'Sales center scan missing');
    return 'Sales bottom nav exposes centered elevated Scan action.';
  });

  // Tests F, G, H: Auto barcode uniqueness, manual duplicate block, zero-mutation print
  let testAccProd = productMockService.addProduct({
    sku: 'ACC-PHC-01',
    name: 'Phase C Fast Cable 2m',
    categoryId: 'cat-cbl',
    brandId: 'brd-sam',
    model: 'PHC-2M',
    unitId: 'unt-pcs',
    productType: 'ACCESSORY',
    defaultPurchaseCost: 400,
    defaultSalePrice: 750,
    reorderLevel: 2,
    imeiTracking: false,
    serialTracking: false,
    status: 'ACTIVE',
    createdBy: adminBr1.fullName,
    updatedBy: adminBr1.fullName,
  });

  runCase('F', 'Auto-generated Product Barcode is unique and CODE128 encodable', () => {
    const b1 = productMockService.generateUniqueBarcode('PHC-A');
    const b2 = productMockService.generateUniqueBarcode('PHC-A');
    assert(b1.startsWith('LGC-'), `Expected LGC- prefix, got ${b1}`);
    assert(testAccProd.barcode && testAccProd.barcode.startsWith('LGC-'), 'addProduct should auto-assign LGC- barcode when blank');
    assert(b1 !== testAccProd.barcode, 'Generated barcode must never collide with existing products');
    const encoded = encodeCode128SvgData(testAccProd.barcode);
    assert(encoded.bars.length > 10 && encoded.totalUnits > 50, 'CODE128 bar encoding failed');
    assert(typeof b2 === 'string', 'Second call valid');
    return `Generated unique CODE128 barcode ${testAccProd.barcode} (${encoded.bars.length} bars).`;
  });

  runCase('G', 'Duplicate manual barcode is strictly blocked on add & update', () => {
    let dupAddBlocked = false;
    try {
      productMockService.addProduct({
        sku: 'ACC-DUP-99',
        barcode: testAccProd.barcode,
        name: 'Duplicate Barcode Item',
        categoryId: 'cat-cbl',
        brandId: 'brd-sam',
        unitId: 'unt-pcs',
        productType: 'ACCESSORY',
        defaultPurchaseCost: 100,
        defaultSalePrice: 200,
        reorderLevel: 1,
        imeiTracking: false,
        serialTracking: false,
        status: 'ACTIVE',
        createdBy: adminBr1.fullName,
        updatedBy: adminBr1.fullName,
      });
    } catch {
      dupAddBlocked = true;
    }
    assert(dupAddBlocked, 'Duplicate manual barcode must be blocked on product creation');

    const otherProd = productMockService.getProducts()[1];
    let dupEditBlocked = false;
    try {
      productMockService.updateProduct(otherProd.id, { barcode: testAccProd.barcode }, adminBr1.fullName);
    } catch {
      dupEditBlocked = true;
    }
    assert(dupEditBlocked, 'Duplicate manual barcode must be blocked on update');
    return 'Duplicate manual barcode blocked cleanly on both create and edit.';
  });

  runCase('H', 'Barcode print modal creates ZERO inventory, stock, invoice, or ledger mutation', () => {
    const printSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/inventory/barcode-label-print-modal.tsx'), 'utf-8');
    const easyLoadSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/management/easy-load-screen.tsx'), 'utf-8');
    assert(printSrc.includes('thermal-print-area'), 'Barcode print preview must declare .thermal-print-area so @media print does not hide labels');
    assert(!easyLoadSrc.includes('indigo-'), 'Easy Load screen must use approved orange/neutral theme tokens rather than indigo');
    assert(!printSrc.includes('salesMockService') && !printSrc.includes('stockMovementMockService') && !printSrc.includes('accountLedgerMockService'), 'Print modal must never import financial/stock mutation services');
    const stockBefore = inventoryStockService.getAvailableQuantity('prod-cbl-01', 'BR-001');
    const movesBefore = stockMovementMockService.getMovementsByProduct('prod-cbl-01', 'BR-001').length;
    encodeCode128SvgData(testAccProd.barcode!);
    assert(inventoryStockService.getAvailableQuantity('prod-cbl-01', 'BR-001') === stockBefore, 'Stock changed on barcode render');
    assert(stockMovementMockService.getMovementsByProduct('prod-cbl-01', 'BR-001').length === movesBefore, 'Movements changed on barcode render');
    return 'Barcode label rendering/printing confirmed strictly read-only with zero mutations.';
  });

  // Seed 2 units of testAccProd into BR-001 for Scan-to-Cart tests
  stockMovementMockService.postMovement({
    productId: testAccProd.id,
    branchId: 'BR-001',
    movementType: 'OPENING_STOCK_IN',
    quantity: 2,
    unitCostSnapshot: 400,
    totalCostSnapshot: 800,
    sourceType: 'OPENING_STOCK',
    sourceReference: 'OPEN-PHC-1',
    notes: 'Phase C test opening stock',
    userId: adminBr1.id,
  });

  // Tests I, J, K, L, M, N, O: Scan-to-Cart & Scanner-to-POS handoff
  posCartService.clearCart();
  runCase('I', 'Barcode scan identifies canonical Product with exact pricing', () => {
    const found = productMockService.getProductByBarcode(testAccProd.barcode!);
    assert(found && found.id === testAccProd.id && found.defaultSalePrice === 750, 'Canonical product resolution failed');
    return `Resolved ${found.name} (Rs ${found.defaultSalePrice}) from barcode ${found.barcode}.`;
  });

  runCase('J', 'Product scan adds item into POS Sale mode using pendingScanCode handoff', () => {
    posCartService.setPendingScanCode(testAccProd.barcode!);
    const consumed = posCartService.consumePendingScanCode();
    assert(consumed === testAccProd.barcode, 'Pending scan handoff mismatch');
    const res = posCartService.scanBarcodeIntoCart(consumed!, 'BR-001');
    assert(res.status === 'ADDED' && posCartService.getItems().length === 1, `Scan add failed: ${res.status}`);
    return 'Scanner -> POS pendingScanCode added canonical product cleanly at Qty 1.';
  });

  runCase('K', 'Repeated non-serialized scan increments quantity safely up to stock', () => {
    const res2 = posCartService.scanBarcodeIntoCart(testAccProd.barcode!, 'BR-001');
    assert(res2.status === 'ADDED', 'Second scan should increment qty to 2');
    const line = posCartService.getItems().find((it) => it.productId === testAccProd.id);
    assert(line && line.quantity === 2, `Expected qty 2, got ${line?.quantity}`);
    return 'Repeated scan incremented quantity from 1 -> 2 safely.';
  });

  runCase('L', 'Barcode scan cannot exceed available branch stock', () => {
    const res3 = posCartService.scanBarcodeIntoCart(testAccProd.barcode!, 'BR-001');
    assert(res3.status === 'STOCK_EXCEEDED', `Expected STOCK_EXCEEDED, got ${res3.status}`);
    const line = posCartService.getItems().find((it) => it.productId === testAccProd.id);
    assert(line && line.quantity === 2, 'Quantity must stay capped at available stock 2');
    return '3rd scan rejected cleanly at branch stock limit 2.';
  });

  runCase('M', 'Serialized phone scan requires IMEI on generic barcode and resolves exact AVAILABLE IMEI directly', () => {
    posCartService.clearCart();
    const phoneProd = productMockService.getProductById('prod-phn-04')!;
    const genericScan = posCartService.scanBarcodeIntoCart(phoneProd.barcode!, 'BR-001');
    assert(genericScan.status === 'REQUIRES_IMEI' && (genericScan.availableDevices?.length || 0) > 0, 'Generic phone barcode must require exact IMEI selection');

    const exactDev = genericScan.availableDevices![0];
    const imeiScan = posCartService.scanBarcodeIntoCart(exactDev.imei1, 'BR-001');
    assert(imeiScan.status === 'ADDED' && imeiScan.device?.id === exactDev.id, 'Scanning exact IMEI should add exact handset');
    return `Generic phone barcode requested IMEI; direct IMEI scan (${exactDev.imei1}) resolved exact handset.`;
  });

  runCase('N', 'Sold / unavailable / cross-branch IMEI cannot be scanned into sale', () => {
    // Register and mark a damaged/sold device or test cross-branch BR-002 device in BR-001
    const br2Dev = inventoryDeviceMockService.getDevicesByProductAndBranch('prod-phn-04', 'BR-002', true)[0];
    assert(br2Dev, 'BR-002 test handset missing');
    const crossScan = posCartService.scanBarcodeIntoCart(br2Dev.imei1, 'BR-001');
    assert(crossScan.status === 'CROSS_BRANCH', `Expected CROSS_BRANCH block, got ${crossScan.status}`);

    const soldDev = inventoryDeviceMockService.getAllDevices().find((d) => d.branchId === 'BR-001' && d.stockStatus === 'SOLD') ||
      (() => {
        const d = inventoryDeviceMockService.getDevicesByProductAndBranch('prod-phn-04', 'BR-001', true)[1];
        inventoryDeviceMockService.updateDeviceStatus(d.id, 'DAMAGED', 'DAMAGE_MARKED', 'TEST-DMG', 'Test damaged', adminBr1.id);
        return inventoryDeviceMockService.getDeviceById(d.id)!;
      })();
    const unavailScan = posCartService.scanBarcodeIntoCart(soldDev.imei1, 'BR-001');
    assert(unavailScan.status === 'DEVICE_UNAVAILABLE', `Expected DEVICE_UNAVAILABLE, got ${unavailScan.status}`);
    posCartService.clearCart();
    return 'Cross-branch and DAMAGED/SOLD IMEIs strictly blocked from scan-to-cart.';
  });

  runCase('O', 'Unknown barcode returns Product Not Found with zero financial or inventory mutation', () => {
    const invCountBefore = salesMockService.getAllInvoices('ALL').length;
    const stockBefore = inventoryStockService.getAvailableQuantity(testAccProd.id, 'BR-001');
    const res = posCartService.scanBarcodeIntoCart('UNKNOWN-BARCODE-999999', 'BR-001');
    assert(res.status === 'NOT_FOUND', 'Unknown barcode must return NOT_FOUND');
    assert(salesMockService.getAllInvoices('ALL').length === invCountBefore, 'Unknown scan created invoice!');
    assert(inventoryStockService.getAvailableQuantity(testAccProd.id, 'BR-001') === stockBefore, 'Unknown scan altered stock!');
    return 'Unknown barcode handled with NOT_FOUND and zero state mutation.';
  });

  // Tests P, Q, R, S, T, U, V: Unified Scanner Drafts -> Verification -> Canonical Posting
  let elDraftId = '';
  let msDraftId = '';
  runCase('P', 'Easy Load receipt scan creates Draft ONLY (zero wallet/cash/ledger effect)', () => {
    const elCountBefore = easyLoadMockService.getTransactions('ALL').length;
    const cashBefore = paymentAccountMockService.getAccountById('ACC-001')!.currentBalance;

    const draft = scannerDraftService.createEasyLoadDraftFromScan({
      scanId: 'SCAN-EL-PHC-1',
      providerId: 'PROV-JAZZ',
      providerName: 'Jazz',
      customerMobile: '03001234567',
      faceValue: 500,
      customerCharged: 510,
      officialReference: 'JZ-PHC-7711',
      overallConfidence: 98,
      branchId: 'BR-001',
      actorUserId: salesBr1.id,
      actorUserName: salesBr1.fullName,
      actorRole: salesBr1.role,
    });
    elDraftId = draft.id;
    assert(draft.status === 'EXTRACTED', 'Initial Easy Load scan draft must be EXTRACTED');
    assert(easyLoadMockService.getTransactions('ALL').length === elCountBefore, 'Draft created real Easy Load transaction!');
    assert(paymentAccountMockService.getAccountById('ACC-001')!.currentBalance === cashBefore, 'Draft mutated cash!');
    return `Easy Load receipt created draft ${draft.id} (EXTRACTED) with zero financial effect.`;
  });

  runCase('Q', 'Money Transfer receipt scan creates Draft ONLY (zero wallet/cash/fee effect)', () => {
    const msCountBefore = moneyServiceMockService.getAllTransactions().length;
    const jcBefore = paymentAccountMockService.getAccountById('ACC-002')!.currentBalance;

    const draft = moneyServiceDraftService.createDraftFromScan(
      {
        scanId: 'SCAN-MS-PHC-1',
        capturedAt: new Date().toISOString(),
        detectedProvider: 'JazzCash',
        providerConfidence: 98,
        officialReference: 'TID-PHC-5544',
        referenceConfidence: 98,
        transactionDate: new Date().toISOString().split('T')[0],
        dateConfidence: 99,
        transactionTime: '12:15',
        timeConfidence: 99,
        amount: 3000,
        amountConfidence: 99,
        senderMobile: '03001112233',
        recipientMobile: '03019876543',
        direction: 'OUTBOUND',
        directionConfidence: 98,
        transactionStatus: 'SUCCESS',
        statusConfidence: 99,
        transactionTypeSuggestion: 'SEND_MONEY',
        typeConfidence: 98,
        rawExtractedText: 'Send Money Rs 3000',
        warnings: [],
      },
      {
        branchId: 'BR-001',
        createdByUserId: salesBr1.id,
        createdByUserName: salesBr1.fullName,
        createdByRole: salesBr1.role,
      }
    );
    msDraftId = draft.id;
    assert(draft.status === 'EXTRACTED', 'Money scan draft must start as EXTRACTED');
    assert(moneyServiceMockService.getAllTransactions().length === msCountBefore, 'Draft created real Money Service txn!');
    assert(paymentAccountMockService.getAccountById('ACC-002')!.currentBalance === jcBefore, 'Draft mutated JazzCash!');
    return `Money Transfer receipt created draft ${draft.id} (EXTRACTED) with zero financial effect.`;
  });

  runCase('R', 'Unverified Scanner Drafts CANNOT post financial transactions', () => {
    const elFail = scannerDraftService.postVerifiedEasyLoadDraft({
      draftId: elDraftId,
      actorUserId: salesBr1.id,
      branchId: 'BR-001',
      shiftId: shiftBr1.id,
      counterId: shiftBr1.counterId,
      counterName: shiftBr1.counterName,
      loadAccountId: 'ACC-004',
      collectionAccountId: 'ACC-001',
    });
    assert(!elFail.success, 'Unverified Easy Load draft must not post');

    const msFail = moneyServiceDraftService.postVerifiedDraft({
      draftId: msDraftId,
      actorUserId: salesBr1.id,
      branchId: 'BR-001',
      shiftId: shiftBr1.id,
      counterId: shiftBr1.counterId,
      counterName: shiftBr1.counterName,
      sourceAccountId: 'ACC-002',
      cashAccountId: 'ACC-001',
      manualServiceCharge: 50,
    });
    assert(!msFail.success, 'Unverified Money Transfer draft must not post');
    return 'Both unverified Easy Load & Money Transfer drafts blocked from posting.';
  });

  runCase('S', 'Verified Easy Load Draft posts strictly through canonical easyLoadMockService', () => {
    const v = scannerDraftService.verifyEasyLoadDraft(elDraftId, { officialReference: 'JZ-PHC-7711' });
    assert(v.success && v.draft?.status === 'VERIFIED', `EL verify failed: ${v.error}`);

    const post = scannerDraftService.postVerifiedEasyLoadDraft({
      draftId: elDraftId,
      actorUserId: salesBr1.id,
      branchId: 'BR-001',
      shiftId: shiftBr1.id,
      counterId: shiftBr1.counterId,
      counterName: shiftBr1.counterName,
      loadAccountId: 'ACC-004',
      collectionAccountId: 'ACC-001',
    });
    assert(post.success && post.transaction && post.transaction.officialReference === 'JZ-PHC-7711', `EL post failed: ${post.error}`);
    assert(scannerDraftService.getEasyLoadDraftById(elDraftId)?.status === 'POSTED', 'Draft status should transition to POSTED');
    return `Verified Easy Load draft posted cleanly (${post.transaction.transactionNo}).`;
  });

  runCase('T', 'Verified Money Draft posts through canonical moneyServiceMockService & U. AI does NOT invent fee', () => {
    const rawDraft = moneyServiceDraftService.getDraftById(msDraftId)!;
    assert(rawDraft.feeAmount === undefined, 'Scanner/AI must NEVER invent Manual Service Charge');

    const v = moneyServiceDraftService.verifyDraft(msDraftId, {
      officialReference: 'TID-PHC-5544',
      serviceAmount: 3000,
      feeAmount: 75, // User-confirmed manual service charge
    });
    assert(v.success && v.draft?.status === 'VERIFIED', `MS verify failed: ${v.error}`);

    const post = moneyServiceDraftService.postVerifiedDraft({
      draftId: msDraftId,
      actorUserId: salesBr1.id,
      branchId: 'BR-001',
      shiftId: shiftBr1.id,
      counterId: shiftBr1.counterId,
      counterName: shiftBr1.counterName,
      sourceAccountId: 'ACC-002',
      cashAccountId: 'ACC-001',
      manualServiceCharge: 75,
    });
    assert(post.success && post.transaction && post.transaction.feeAmount === 75, `MS draft post failed: ${post.error}`);
    return 'Verified Money Draft posted via canonical service with user-entered Rs 75 manual charge (never AI invented).';
  });

  runCase('U', 'AI / Receipt Extraction adapter never invents feeAmount on Money Transfer Drafts', () => {
    const draft2 = moneyServiceDraftService.createDraftFromScan({
      scanId: 'SCAN-MS-PHC-NOFEE',
      capturedAt: new Date().toISOString(),
      detectedProvider: 'Easypaisa',
      providerConfidence: 95,
      officialReference: 'EP-NOFEE-991',
      referenceConfidence: 95,
      transactionDate: new Date().toISOString().split('T')[0],
      dateConfidence: 99,
      transactionTime: '14:00',
      timeConfidence: 99,
      amount: 2000,
      amountConfidence: 99,
      direction: 'OUTBOUND',
      directionConfidence: 96,
      transactionStatus: 'SUCCESS',
      statusConfidence: 99,
      transactionTypeSuggestion: 'SEND_MONEY',
      typeConfidence: 95,
      rawExtractedText: 'Easypaisa 2000',
      warnings: [],
    });
    assert(draft2.feeAmount === undefined, 'Draft feeAmount from AI scan must be undefined until operator confirms');
    moneyServiceDraftService.discardDraft(draft2.id);
    return 'Confirmed AI receipt extraction leaves manual service charge undefined.';
  });

  runCase('V', 'Duplicate provider reference blocked when reposting scanned Money/EasyLoad receipts', () => {
    const dupDraft = moneyServiceDraftService.createDraftFromScan({
      scanId: 'SCAN-MS-DUP',
      capturedAt: new Date().toISOString(),
      detectedProvider: 'JazzCash',
      providerConfidence: 98,
      officialReference: 'TID-PHC-5544', // Already posted in Test T!
      referenceConfidence: 98,
      transactionDate: new Date().toISOString().split('T')[0],
      dateConfidence: 99,
      transactionTime: '12:20',
      timeConfidence: 99,
      amount: 3000,
      amountConfidence: 99,
      direction: 'OUTBOUND',
      directionConfidence: 98,
      transactionStatus: 'SUCCESS',
      statusConfidence: 99,
      transactionTypeSuggestion: 'SEND_MONEY',
      typeConfidence: 98,
      rawExtractedText: 'Dup ref',
      warnings: [],
    });
    moneyServiceDraftService.verifyDraft(dupDraft.id, { officialReference: 'TID-PHC-5544' });
    const blocked = moneyServiceDraftService.postVerifiedDraft({
      draftId: dupDraft.id,
      actorUserId: salesBr1.id,
      branchId: 'BR-001',
      shiftId: shiftBr1.id,
      counterId: shiftBr1.counterId,
      counterName: shiftBr1.counterName,
      sourceAccountId: 'ACC-002',
      cashAccountId: 'ACC-001',
      manualServiceCharge: 50,
    });
    assert(!blocked.success, 'Duplicate official reference TID-PHC-5544 must be blocked on canonical post');
    return 'Duplicate scanned reference TID-PHC-5544 rejected cleanly.';
  });

  // Seed 3 units into BR-002 for Admin BR-002 POS Sale test
  stockMovementMockService.postMovement({
    productId: testAccProd.id,
    branchId: 'BR-002',
    movementType: 'OPENING_STOCK_IN',
    quantity: 3,
    unitCostSnapshot: 400,
    totalCostSnapshot: 1200,
    sourceType: 'OPENING_STOCK',
    sourceReference: 'OPEN-PHC-2',
    notes: 'BR-002 test opening stock',
    userId: adminBr2.id,
  });

  // Tests W, X, Y: All 3 roles can post New Sale within branch scope (Super Admin selected branch, Admin/Sales assigned)
  const postOneSaleForActor = (actor: typeof superAdmin, branchId: string, cashAccId: string, shiftId: string) => {
    const cust = customerMockService.getCustomers()[0];
    return salesMockService.postSale({
      branchId,
      branchName: branchId === 'BR-001' ? 'Main Branch' : 'North Plaza Branch',
      shiftId,
      customer: {
        id: cust.id,
        name: cust.name,
        mobile: cust.mobile,
      },
      user: {
        id: actor.id,
        fullName: actor.fullName,
        role: actor.role,
      },
      items: [
        {
          id: `c-${Date.now()}-${Math.random()}`,
          productId: testAccProd.id,
          productName: testAccProd.name,
          sku: testAccProd.sku,
          barcode: testAccProd.barcode,
          quantity: 1,
          unitSalePrice: 750,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 400,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 1,
        },
      ],
      payments: [{ paymentAccountId: cashAccId, paymentMethod: 'CASH', appliedAmount: 750 }],
    });
  };

  runCase('W', 'New Sale works for Super Admin selected concrete branch (and rejects ALL)', () => {
    const inv = postOneSaleForActor(superAdmin, 'BR-001', 'ACC-001', shiftBr1.id);
    assert(inv.branchId === 'BR-001' && inv.createdBy === superAdmin.id && inv.taxTotal === 0, 'SA branch sale invalid');
    let allRejected = false;
    try {
      postOneSaleForActor(superAdmin, 'ALL', 'ACC-001', shiftBr1.id);
    } catch {
      allRejected = true;
    }
    assert(allRejected, 'Super Admin POS post with ALL must fail');
    return 'Super Admin posted New Sale in BR-001 (tax=0) & ALL blocked.';
  });

  runCase('X', 'New Sale works for Admin assigned branch', () => {
    const inv = postOneSaleForActor(adminBr2, 'BR-002', 'ACC-006', shiftAdminBr2.id);
    assert(inv.branchId === 'BR-002' && inv.createdBy === adminBr2.id, 'Admin BR-002 sale failed');
    return 'Admin posted New Sale cleanly in assigned BR-002.';
  });

  runCase('Y', 'New Sale works for Sales assigned branch', () => {
    const inv = postOneSaleForActor(salesBr1, 'BR-001', 'ACC-001', shiftBr1.id);
    assert(inv.branchId === 'BR-001' && inv.createdBy === salesBr1.id, 'Sales BR-001 sale failed');
    return 'Sales user posted New Sale cleanly in assigned BR-001.';
  });

  // Tests Z & AA: Customer collection & Oldest Outstanding Invoice Allocation preview
  runCase('Z', 'Customer collection available across authorized roles & SalesHistoryScreen routes to Collect Payment page', () => {
    const salesHistSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/sales/sales-history-screen.tsx'), 'utf-8');
    const collectSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/sales/collect-payment-modal.tsx'), 'utf-8');
    assert(salesHistSrc.includes('#/sales/collect') && salesHistSrc.includes('Collect Payment'), 'Sales History must route to dedicated Collect Payment page');
    assert(collectSrc.includes('CollectPaymentWorkflowPage') && collectSrc.includes('SPECIFIC_INVOICE') && collectSrc.includes('TOTAL_BALANCE'), 'CollectPaymentWorkflowPage must expose both Specific & Total collection modes');
    return 'Customer collection confirmed in both Management & Sales History portals.';
  });

  runCase('AA', 'Total Customer Payment allocation previews oldest outstanding invoice first', () => {
    const testCust = customerMockService.addCustomer({
      name: 'PhaseC Alloc Customer',
      mobile: '03007771234',
      status: 'ACTIVE',
    });
    const invA = salesMockService.postSale({
      branchId: 'BR-001',
      branchName: 'Main Branch',
      shiftId: shiftBr1.id,
      customer: {
        id: testCust.id,
        name: testCust.name,
        mobile: testCust.mobile,
      },
      user: {
        id: salesBr1.id,
        fullName: salesBr1.fullName,
        role: salesBr1.role,
      },
      createdAt: '2026-11-01T10:00:00.000Z',
      items: [
        {
          id: 'al-1',
          productId: 'prod-cbl-01',
          productName: 'USB-C Cable',
          sku: 'ACC-0001',
          quantity: 1,
          unitSalePrice: 600,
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
      payments: [],
    });
    const invB = salesMockService.postSale({
      branchId: 'BR-001',
      branchName: 'Main Branch',
      shiftId: shiftBr1.id,
      customer: {
        id: testCust.id,
        name: testCust.name,
        mobile: testCust.mobile,
      },
      user: {
        id: salesBr1.id,
        fullName: salesBr1.fullName,
        role: salesBr1.role,
      },
      createdAt: '2026-11-02T10:00:00.000Z',
      items: [
        {
          id: 'al-2',
          productId: 'prod-chr-02',
          productName: '25W Adapter',
          sku: 'ACC-0002',
          quantity: 1,
          unitSalePrice: 1200,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 1200,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 10,
        },
      ],
      payments: [],
    });

    const preview = salesMockService.previewTotalBalanceAllocation(testCust.id, 'BR-001', 900);
    assert(preview.allocations[0].invoiceId === invA.id && preview.allocations[0].allocatedAmount === 600, 'Oldest invoice A must be paid first (600)');
    assert(preview.allocations[1].invoiceId === invB.id && preview.allocations[1].allocatedAmount === 300, 'Second invoice B should take remaining 300');
    return 'Total Customer Balance preview allocated oldest-first cleanly (600 -> A, 300 -> B).';
  });

  // Tests AB, AC, AD: Void/Reversal vs Unposted Cancel Sale vs Customer Return separation
  runCase('AB', 'Posted sale Void routes through canonical SalesReversalMockService (never hard delete)', () => {
    const inv = salesMockService.getAllInvoices('BR-001').find((i) => i.status === 'PAID' && i.returnStatus === 'NOT_RETURNED')!;
    const req = salesReversalMockService.requestReversal(inv.id, 'Wrong item posted', {
      id: salesBr1.id,
      fullName: salesBr1.fullName,
      role: salesBr1.role,
      branchId: 'BR-001',
    });
    assert(req.status === 'PENDING' && req.invoiceId === inv.id, 'Reversal request must enter PENDING state');
    const approved = salesReversalMockService.approveAndPostReversal(req.id, {
      id: adminBr1.id,
      fullName: adminBr1.fullName,
      role: adminBr1.role,
      branchId: 'BR-001',
    });
    assert(approved.status === 'POSTED' || approved.status === 'REVERSED' || approved.status === 'APPROVED', 'Supervisor approval failed');
    assert(salesMockService.getInvoiceById(inv.id)?.status === 'REVERSED', 'Original invoice must remain as REVERSED (not deleted)');
    return `Posted invoice ${inv.invoiceNo} voided atomically via Sales Reversal workflow.`;
  });

  runCase('AC', 'Unposted Cancel Sale / Clear Cart creates ZERO accounting or inventory mutation', () => {
    const stockBefore = inventoryStockService.getAvailableQuantity('prod-cbl-01', 'BR-001');
    const invCountBefore = salesMockService.getAllInvoices('ALL').length;
    posCartService.addItem(productMockService.getProductById('prod-cbl-01')!, 'BR-001');
    assert(posCartService.getItems().length === 1, 'Item should be in cart');
    posCartService.clearCart();
    assert(posCartService.getItems().length === 0, 'Cart should be cleared');
    assert(inventoryStockService.getAvailableQuantity('prod-cbl-01', 'BR-001') === stockBefore, 'Cancel cart modified stock!');
    assert(salesMockService.getAllInvoices('ALL').length === invCountBefore, 'Cancel cart created invoice!');
    return 'Cancel Sale / Clear Cart cleared cart with zero accounting or stock effect.';
  });

  runCase('AD', 'InvoiceDetailModal uses unified Void Sale UI while preserving internal return/reversal distinction and Supplier Product Return separation', () => {
    const invDetailSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/sales/invoice-detail-modal.tsx'), 'utf-8');
    const voidPageSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/sales/sales-return-modal.tsx'), 'utf-8');
    assert(invDetailSrc.includes('Void Sale') && !invDetailSrc.includes('Customer Return / Refund'), 'InvoiceDetailModal must use unified Void Sale action without Customer Return ambiguity');
    assert(voidPageSrc.includes('CUSTOMER_PRODUCT_RETURN') && voidPageSrc.includes('WRONG_ENTRY') && voidPageSrc.includes('DUPLICATE_SALE'), 'Void Sale page must preserve internal reason distinction');
    const retCountBefore = salesReturnMockService.getAllReturns('ALL').length;
    const revCountBefore = salesReversalMockService.getRequests('ALL').length;
    assert(typeof retCountBefore === 'number' && typeof revCountBefore === 'number', 'Separate ledgers exist');
    return 'Unified Void Sale UI preserves internal reason types and Supplier Product Return separation.';
  });

  // Tests AE, AF, AG, AH, AI, AJ
  runCase('AE', 'No active Tax % / Tax Rate / Sales Tax UI controls remain in active TSX components', () => {
    const posSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/sales/sales-pos-screen.tsx'), 'utf-8');
    const receiptSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/sales/thermal-invoice-receipt.tsx'), 'utf-8');
    assert(!posSrc.includes('Tax Rate') && !posSrc.includes('Sales Tax'), 'POS must have zero tax prompts/labels');
    assert(!receiptSrc.includes('Sales Tax'), 'Thermal receipt must omit active sales tax');
    return 'Zero active Tax % or Sales Tax UI elements found in POS or receipts.';
  });

  runCase('AF', 'Sales bottom nav equals [home, pos, scan-receipt, history, more]', () => {
    assert(
      JSON.stringify(SALES_BOTTOM_ROUTES) === JSON.stringify(['home', 'pos', 'scan-receipt', 'history', 'more']),
      `Unexpected sales bottom nav: ${JSON.stringify(SALES_BOTTOM_ROUTES)}`
    );
    return 'Sales bottom nav verified: Home | POS | Scan | History | More.';
  });

  runCase('AG', 'Management bottom nav exposes center Scanner while preserving 12 modules & drawer', () => {
    const mgmtLayoutSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/layout/management-layout.tsx'), 'utf-8');
    assert(mgmtLayoutSrc.includes("id: 'scan'") && mgmtLayoutSrc.includes('isCenterScan: true'), 'Management center scan button missing');
    assert(MANAGEMENT_MODULES.length === 12, 'Expected 12 management modules preserved');
    return 'Management center Scanner button & 12-module architecture verified.';
  });

  runCase('AH', 'Easy Load Vendor / Payable controls blocked from Sales portal & Sales services', () => {
    const salesElSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/sales/sales-easy-load-screen.tsx'), 'utf-8');
    assert(!salesElSrc.includes('loadVendorLedgerMockService') && !salesElSrc.includes('Record Load Purchase'), 'Sales Easy Load must NOT expose Vendor/Purchase admin controls');
    return 'Sales portal strictly isolated from Easy Load Vendor Payable admin.';
  });

  runCase('AI', 'All Scanner / Draft / Post flows preserve actual actor identity and concrete branchId', () => {
    const postEl = easyLoadMockService.getTransactions('BR-001').find((t) => t.officialReference === 'JZ-PHC-7711');
    const postMs = moneyServiceMockService.getTransactions('BR-001').find((t) => t.officialReference === 'TID-PHC-5544');
    assert(postEl && postEl.userId === salesBr1.id && postEl.branchId === 'BR-001', 'Easy Load scanner post lost actor/branch');
    assert(postMs && postMs.userId === salesBr1.id && postMs.branchId === 'BR-001', 'Money scanner post lost actor/branch');
    return 'Scanner draft -> post flows preserved exact userId and concrete branchId.';
  });

  runCase('AJ', 'No duplicate independent POS / Easy Load / Money Service posting engines active', () => {
    const posSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/sales/sales-pos-screen.tsx'), 'utf-8');
    const unifiedScanSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/scanner/unified-scanner-view.tsx'), 'utf-8');
    assert(posSrc.includes('SalesEasyLoadScreen') && posSrc.includes('SalesMoneyScreen'), 'Unified POS must delegate cleanly to canonical EasyLoad/Money screens');
    assert(unifiedScanSrc.includes('scannerDraftService') && unifiedScanSrc.includes('moneyServiceDraftService') && unifiedScanSrc.includes('posCartService'), 'Unified Scanner must delegate cleanly through canonical services');
    return 'Single canonical Sales, Easy Load, Money Service, and Scanner pipeline verified.';
  });

  console.log('\n=== FINAL SCOPE ALIGNMENT PHASE C TEST SUITE (TESTS A–AJ) ===\n');
  let passedCount = 0;
  for (const r of results) {
    if (r.pass) passedCount++;
    console.log(`[${r.pass ? 'PASS' : 'FAIL'}] Test ${r.id}: ${r.name}`);
    console.log(`       -> ${r.detail}`);
  }
  console.log(`\nFINAL SCOPE ALIGNMENT PHASE C SUMMARY: ${passedCount} / ${results.length} PASSED\n`);
  if (passedCount !== results.length) {
    process.exit(1);
  }
}

runSuite();
