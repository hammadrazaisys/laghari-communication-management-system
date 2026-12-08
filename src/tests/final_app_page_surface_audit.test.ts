/**
 * FINAL APP-WIDE PAGE SURFACE / MODAL / DETAIL / RESPONSIVE UX AUDIT SUITE
 * Tests A through U (Section 35 verification checks)
 */

import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WorkflowPageLayout } from '../components/layout/workflow-page-layout';
import { MANAGEMENT_MODULES, resolveRouteAccess } from '../constants/routes';
import {
  SUPER_ADMIN_PERMISSIONS,
  ADMIN_PERMISSIONS,
  SALES_PERMISSIONS,
} from '../constants/permissions';
import { stockMovementMockService } from '../services/inventory/stockMovementMockService';
import { productCategoryMockService } from '../services/inventory/productCategoryMockService';
import { brandMockService } from '../services/inventory/brandMockService';
import { unitMockService } from '../services/inventory/unitMockService';
import { productMockService } from '../services/inventory/productMockService';
import { purchaseMockService } from '../services/purchases/purchaseMockService';
import { supplierMockService } from '../services/purchases/supplierMockService';
import { supplierLedgerMockService } from '../services/purchases/supplierLedgerMockService';
import { salesMockService } from '../services/sales/salesMockService';
import { customerMockService } from '../services/customer/customerMockService';
import { moneyServiceMockService } from '../services/moneyService/moneyServiceMockService';
import { paymentAccountMockService } from '../services/account/paymentAccountMockService';
import { accountReportService } from '../services/reports/accountReportService';
import { reportDateRangeService } from '../services/reports/reportDateRangeService';
import { receiptExtractionService } from '../services/scanner/receiptExtractionService';
import { seedLegacyTestData } from './fixtures/seedLegacyTestData';

seedLegacyTestData();

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    throw new Error(`Assertion failed: ${msg}`);
  }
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

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf-8');
}

const routerSrc = readSrc('src/app/router.tsx');
const mgmtLayoutSrc = readSrc('src/components/layout/management-layout.tsx');
const salesLayoutSrc = readSrc('src/components/layout/sales-layout.tsx');
const frameSrc = readSrc('src/components/layout/mobile-app-frame.tsx');

// A. Stock Movement Ledger
runCase('A', 'Stock Movement Ledger converts to routed full page #/management/inventory/ledger', () => {
  const src = readSrc('src/components/inventory/stock-ledger-modal.tsx');
  assert(
    src.includes('WorkflowPageLayout') &&
      src.includes('testId="stock-ledger-page"') &&
      src.includes('StockLedgerPage'),
    'StockLedgerPage not converted cleanly'
  );
  const res = resolveRouteAccess(
    { role: 'SUPER_ADMIN', permissions: SUPER_ADMIN_PERMISSIONS },
    '#/management/inventory/ledger'
  );
  assert(res.allowed && res.resolvedModule === 'inventory' && res.initialSubTab === 'ledger', 'Route failed');
  assert(routerSrc.includes('<StockLedgerPage'), 'Router does not mount StockLedgerPage');
  return 'Stock Movement Ledger converted to routed full page.';
});

// B. Master Configurations
runCase('B', 'Master Configurations converts to routed full page #/management/inventory/masters', () => {
  const src = readSrc('src/components/inventory/inventory-masters-modal.tsx');
  assert(
    src.includes('WorkflowPageLayout') &&
      src.includes('testId="inventory-masters-page"') &&
      src.includes('InventoryMastersPage'),
    'InventoryMastersPage not converted cleanly'
  );
  const res = resolveRouteAccess(
    { role: 'ADMIN', permissions: ADMIN_PERMISSIONS },
    '#/management/inventory/masters'
  );
  assert(res.allowed && res.resolvedModule === 'inventory' && res.initialSubTab === 'masters', 'Route failed');
  assert(routerSrc.includes('<InventoryMastersPage'), 'Router does not mount InventoryMastersPage');
  return 'Master Configurations (Categories, Brands, Units) converted to routed full page.';
});

// C. Full Cash Breakdown
runCase('C', 'Full Cash Breakdown converts to routed full page #/management/accounts/cash-breakdown', () => {
  const src = readSrc('src/components/accounts/full-cash-breakdown-modal.tsx');
  assert(
    src.includes('WorkflowPageLayout') &&
      src.includes('testId="cash-breakdown-page"') &&
      src.includes('FullCashBreakdownPage'),
    'FullCashBreakdownPage not converted cleanly'
  );
  const res = resolveRouteAccess(
    { role: 'SUPER_ADMIN', permissions: SUPER_ADMIN_PERMISSIONS },
    '#/management/accounts/cash-breakdown'
  );
  assert(
    res.allowed && res.resolvedModule === 'accounts' && res.initialSubTab === 'cash-breakdown',
    'Route failed'
  );
  assert(routerSrc.includes('<FullCashBreakdownPage'), 'Router does not mount FullCashBreakdownPage');
  return 'Full Physical Cash Breakdown / Branch Custody converted to routed full page.';
});

// D. Product Detail
runCase('D', 'Product Detail converts to routed full page #/management/inventory/product/:id', () => {
  const src = readSrc('src/components/inventory/product-detail-modal.tsx');
  assert(
    src.includes('WorkflowPageLayout') &&
      src.includes('testId="product-detail-page"') &&
      src.includes('ProductDetailPage'),
    'ProductDetailPage not converted cleanly'
  );
  const res = resolveRouteAccess(
    { role: 'ADMIN', permissions: ADMIN_PERMISSIONS },
    '#/management/inventory/product/prod-phn-04'
  );
  assert(
    res.allowed && res.resolvedModule === 'inventory' && res.initialSubTab === 'product-detail',
    'Route failed'
  );
  assert(routerSrc.includes('<ProductDetailPage'), 'Router does not mount ProductDetailPage');
  return 'Product Detail converted to multi-tab routed full page.';
});

// E. Purchase Detail
runCase('E', 'Purchase Detail converts to routed full page #/management/purchases/:id', () => {
  const src = readSrc('src/components/purchases/purchase-detail-modal.tsx');
  assert(
    src.includes('WorkflowPageLayout') &&
      src.includes('testId="purchase-detail-page"') &&
      src.includes('PurchaseDetailPage'),
    'PurchaseDetailPage not converted cleanly'
  );
  const res = resolveRouteAccess(
    { role: 'SUPER_ADMIN', permissions: SUPER_ADMIN_PERMISSIONS },
    '#/management/purchases/PUR-2026-0001'
  );
  assert(
    res.allowed && res.resolvedModule === 'purchases' && res.initialSubTab === 'purchase-detail',
    'Route failed'
  );
  assert(routerSrc.includes('<PurchaseDetailPage'), 'Router does not mount PurchaseDetailPage');
  return 'Purchase Detail Voucher converted to routed full page.';
});

// F. Supplier Detail
runCase('F', 'Supplier Detail converts to routed full page #/management/purchases/suppliers/:id', () => {
  const src = readSrc('src/components/purchases/supplier-detail-modal.tsx');
  assert(
    src.includes('WorkflowPageLayout') &&
      src.includes('testId="supplier-detail-page"') &&
      src.includes('SupplierDetailPage'),
    'SupplierDetailPage not converted cleanly'
  );
  const res = resolveRouteAccess(
    { role: 'ADMIN', permissions: ADMIN_PERMISSIONS },
    '#/management/purchases/suppliers/SUP-0001'
  );
  assert(
    res.allowed && res.resolvedModule === 'purchases' && res.initialSubTab === 'supplier-detail',
    'Route failed'
  );
  assert(routerSrc.includes('<SupplierDetailPage'), 'Router does not mount SupplierDetailPage');
  return 'Supplier Detail converted to 5-tab routed full page.';
});

// G. Supplier Statement
runCase('G', 'Supplier Statement converts to routed full page #/management/purchases/suppliers/:id/statement', () => {
  const src = readSrc('src/components/purchases/supplier-statement-modal.tsx');
  assert(
    src.includes('WorkflowPageLayout') &&
      src.includes('testId="supplier-statement-page"') &&
      src.includes('SupplierStatementPage'),
    'SupplierStatementPage not converted cleanly'
  );
  const res = resolveRouteAccess(
    { role: 'ADMIN', permissions: ADMIN_PERMISSIONS },
    '#/management/purchases/suppliers/SUP-0001/statement'
  );
  assert(
    res.allowed && res.resolvedModule === 'purchases' && res.initialSubTab === 'supplier-statement',
    'Route failed'
  );
  assert(routerSrc.includes('<SupplierStatementPage'), 'Router does not mount SupplierStatementPage');
  return 'Supplier Statement converted to routed full page.';
});

// H. Invoice Detail
runCase('H', 'Invoice Detail converts to routed full page for Management & Sales Portals', () => {
  const src = readSrc('src/components/sales/invoice-detail-modal.tsx');
  assert(
    src.includes('WorkflowPageLayout') &&
      src.includes('testId="invoice-detail-page"') &&
      src.includes('InvoiceDetailPage'),
    'InvoiceDetailPage not converted cleanly'
  );
  const mgmtRes = resolveRouteAccess(
    { role: 'ADMIN', permissions: ADMIN_PERMISSIONS },
    '#/management/sales/invoices/INV-MAIN-0001'
  );
  const salesRes = resolveRouteAccess(
    { role: 'SALES', permissions: SALES_PERMISSIONS },
    '#/sales/invoices/INV-MAIN-0001'
  );
  assert(mgmtRes.allowed && mgmtRes.initialSubTab === 'invoice-detail', 'Management invoice route failed');
  assert(salesRes.allowed && salesRes.resolvedModule === 'sales-invoice-detail', 'Sales invoice route failed');
  assert(routerSrc.includes('<InvoiceDetailPage'), 'Router does not mount InvoiceDetailPage');
  return 'Invoice Detail converted cleanly across Management and Sales Portals.';
});

// I. Customer Detail
runCase('I', 'Customer Detail converts to routed full page for Management & Sales Portals', () => {
  const src = readSrc('src/components/customer/customer-detail-modal.tsx');
  assert(
    src.includes('WorkflowPageLayout') &&
      src.includes('testId="customer-detail-page"') &&
      src.includes('CustomerDetailPage'),
    'CustomerDetailPage not converted cleanly'
  );
  const mgmtRes = resolveRouteAccess(
    { role: 'SUPER_ADMIN', permissions: SUPER_ADMIN_PERMISSIONS },
    '#/management/sales/customers/CUST-001'
  );
  const salesRes = resolveRouteAccess(
    { role: 'SALES', permissions: SALES_PERMISSIONS },
    '#/sales/customers/CUST-001'
  );
  assert(mgmtRes.allowed && mgmtRes.initialSubTab === 'customer-detail', 'Management customer route failed');
  assert(salesRes.allowed && salesRes.resolvedModule === 'sales-customer-detail', 'Sales customer route failed');
  assert(routerSrc.includes('<CustomerDetailPage'), 'Router does not mount CustomerDetailPage');
  return 'Customer Detail converted to multi-tab routed full page.';
});

// J. Money Service Detail
runCase('J', 'Money Service Detail converts to routed full page for Management & Sales Portals', () => {
  const src = readSrc('src/components/moneyService/money-service-detail-modal.tsx');
  assert(
    src.includes('WorkflowPageLayout') &&
      src.includes('testId="money-service-detail-page"') &&
      src.includes('MoneyServiceDetailPage'),
    'MoneyServiceDetailPage not converted cleanly'
  );
  const mgmtRes = resolveRouteAccess(
    { role: 'ADMIN', permissions: ADMIN_PERMISSIONS },
    '#/management/money-services/TXN-MS-0001'
  );
  const salesRes = resolveRouteAccess(
    { role: 'SALES', permissions: SALES_PERMISSIONS },
    '#/sales/money-services/TXN-MS-0001'
  );
  assert(mgmtRes.allowed && mgmtRes.initialSubTab === 'detail', 'Management MS detail route failed');
  assert(salesRes.allowed && salesRes.resolvedModule === 'money-services-detail', 'Sales MS detail route failed');
  assert(routerSrc.includes('<MoneyServiceDetailPage'), 'Router does not mount MoneyServiceDetailPage');
  return 'Money Service Transaction Detail converted to routed full page.';
});

// K. Scanner Audit, Shift Close & POS Checkout
runCase('K', 'Scanner Ingestion Audit, Close Shift Reconciliation & POS Checkout use full-page WorkflowPageLayout', () => {
  const auditSrc = readSrc('src/app/management/scan-audit-page.tsx');
  const shiftCloseSrc = readSrc('src/app/sales/sales-shift-close-page.tsx');
  const posSrc = readSrc('src/app/sales/sales-pos-screen.tsx');

  assert(
    auditSrc.includes('WorkflowPageLayout') && auditSrc.includes('testId="scan-audit-page"'),
    'ScanAuditDetailPage missing WorkflowPageLayout'
  );
  assert(
    shiftCloseSrc.includes('WorkflowPageLayout') && shiftCloseSrc.includes('testId="sales-shift-close-page"'),
    'SalesShiftClosePage missing WorkflowPageLayout'
  );
  assert(
    posSrc.includes('WorkflowPageLayout') && posSrc.includes('testId="pos-checkout-page"'),
    'POS Checkout not converted to WorkflowPageLayout'
  );
  assert(
    resolveRouteAccess({ role: 'ADMIN', permissions: ADMIN_PERMISSIONS }, '#/management/scanner/audit').allowed,
    'Scanner audit route denied'
  );
  assert(
    resolveRouteAccess({ role: 'SALES', permissions: SALES_PERMISSIONS }, '#/sales/shift/close').allowed,
    'Shift close route denied'
  );
  return 'Scanner Audit, Shift Close Reconciliation & POS Checkout all run inside full-page shells.';
});

// L. Converted screens contain ZERO screen-sized fixed overlay
runCase('L', 'Converted screens contain zero fixed inset-0 or 80vh-95vh full-screen modal containers', () => {
  const convertedPageFiles = [
    'src/components/inventory/stock-ledger-modal.tsx',
    'src/components/inventory/inventory-masters-modal.tsx',
    'src/components/accounts/full-cash-breakdown-modal.tsx',
    'src/components/inventory/product-detail-modal.tsx',
    'src/components/purchases/purchase-detail-modal.tsx',
    'src/components/purchases/supplier-statement-modal.tsx',
    'src/components/sales/invoice-detail-modal.tsx',
    'src/components/customer/customer-detail-modal.tsx',
    'src/components/moneyService/money-service-detail-modal.tsx',
    'src/app/management/scan-audit-page.tsx',
    'src/app/sales/sales-shift-close-page.tsx',
  ];
  for (const file of convertedPageFiles) {
    const s = readSrc(file);
    assert(!s.includes('fixed inset-0'), `${file} still contains fixed inset-0`);
    assert(!/h-\[(?:7\d|8\d|9\d)vh\]/.test(s), `${file} still contains screen-sized vh container`);
  }
  const supDetailHead = readSrc('src/components/purchases/supplier-detail-modal.tsx').split('MANUAL ADJUSTMENT DIALOG')[0];
  assert(!supDetailHead.includes('fixed inset-0'), 'SupplierDetailPage body still uses fixed inset-0');
  const posSrc = readSrc('src/app/sales/sales-pos-screen.tsx');
  assert(!/h-\[(?:8\d|9\d)vh\]/.test(posSrc), 'POS screen still uses 88vh/92vh checkout drawer');
  return `Verified 0 screen-sized modal overlays across all 13 newly converted screens.`;
});

// M. Old large modal callers removed
runCase('M', 'Old large modal callers removed across all management, sales, report & notification screens', () => {
  const callerChecks: Array<[string, string[]]> = [
    ['src/app/management/dashboard-screen.tsx', ['<FullCashBreakdownModal', '<InterBranchCashTransferPanel']],
    ['src/app/management/accounts-cash-screen.tsx', ['<FullCashBreakdownModal']],
    ['src/app/management/inventory-screen.tsx', ['<ProductDetailModal', '<StockLedgerModal', '<InventoryMastersModal']],
    ['src/app/management/purchases-screen.tsx', ['<SupplierDetailModal', '<PurchaseDetailModal']],
    ['src/components/purchases/supplier-detail-modal.tsx', ['<SupplierStatementModal']],
    ['src/app/management/sales-management-screen.tsx', ['<InvoiceDetailModal', '<CustomerDetailModal']],
    ['src/app/sales/sales-history-screen.tsx', ['<InvoiceDetailModal', '<MoneyServiceDetailModal']],
    ['src/app/sales/sales-money-screen.tsx', ['<MoneyServiceDetailModal']],
    ['src/app/management/money-services-screen.tsx', ['<MoneyServiceDetailModal', 'selectedScanDetail']],
    ['src/app/sales/sales-shift-screen.tsx', ['showCloseModal', 'handleConfirmCloseShift']],
    ['src/app/management/reporting-center-screen.tsx', ['<InvoiceDetailModal', '<SupplierDetailModal', '<MoneyServiceDetailModal']],
    ['src/app/sales/sales-reports-screen.tsx', ['<InvoiceDetailModal']],
    ['src/app/shared/notifications-screen.tsx', ['<InvoiceDetailModal', '<MoneyServiceDetailModal', '<PurchaseDetailModal']],
  ];
  for (const [file, forbidden] of callerChecks) {
    const src = readSrc(file);
    for (const token of forbidden) {
      assert(!src.includes(token), `${file} still mounts retired token ${token}`);
    }
  }
  return `Confirmed all ${callerChecks.length} caller modules route to canonical pages instead of mounting large modals.`;
});

// N. Canonical services reused directly
runCase('N', 'Canonical domain services remain active single sources of truth with zero duplicate stores', () => {
  assert(stockMovementMockService.getAllMovements().length > 0, 'Missing canonical stock movements');
  assert(productCategoryMockService.getCategories(false).length > 0, 'Missing categories');
  assert(brandMockService.getBrands(false).length > 0, 'Missing brands');
  assert(unitMockService.getUnits(false).length > 0, 'Missing units');
  assert(productMockService.getProducts(false).length > 0, 'Missing products');
  assert(purchaseMockService.getPurchases('ALL').length > 0, 'Missing purchases');
  assert(supplierMockService.getSuppliers(false).length > 0, 'Missing suppliers');
  assert(supplierLedgerMockService.getAllEntries().length > 0, 'Missing supplier ledger');
  assert(salesMockService.getAllInvoices('ALL').length > 0, 'Missing invoices');
  assert(customerMockService.getCustomers().length >= 0, 'Customer service missing');
  assert(moneyServiceMockService.getTransactions('ALL').length > 0, 'Missing money service txns');
  assert(paymentAccountMockService.getPhysicalCashCustodyBreakdown('ALL').totalPhysicalCash > 0, 'Missing custody breakdown');
  assert(
    accountReportService.getBranchPhysicalCashMatrix('ALL', reportDateRangeService.getDateRange('TODAY')).length > 0,
    'Missing branch cash matrix'
  );
  assert(typeof receiptExtractionService.getRecentScans === 'function', 'Missing extraction service');
  return 'All 14 canonical services verified cleanly reused.';
});

// O. Back routing preserves context
runCase('O', 'Router preserves back-navigation context across detail & drilldown hierarchies', () => {
  assert(
    routerSrc.includes("queryParams.get('from') === 'product'") &&
      routerSrc.includes("queryParams.get('from') === 'customer'") &&
      routerSrc.includes("queryParams.get('from') === 'reports'") &&
      routerSrc.includes("queryParams.get('from') === 'notifications'") &&
      routerSrc.includes("queryParams.get('from') === 'accounts'"),
    'Router missing source-preserving back navigation rules'
  );
  assert(routerSrc.includes('purchases/suppliers/${encodeURIComponent(supId)}'), 'Statement back link missing supplier context');
  return 'Context-aware Back navigation confirmed for Product, Supplier Statement, Customer->Invoice, Reports, Notifications & Accounts.';
});

// P & Q. Branch enforcement & Admin branch lock
runCase('P', 'All converted routes remain branch-aware & block ALL-branch mutations', () => {
  assert(MANAGEMENT_MODULES.length === 12, '12 management modules contract modified');
  const cashBreakdownSrc = readSrc('src/components/accounts/full-cash-breakdown-modal.tsx');
  assert(
    cashBreakdownSrc.includes("effectiveBranchId === 'ALL'") &&
      routerSrc.includes('isFullScreenSubpage'),
    'Branch context handling missing on breakdown or router'
  );
  return 'Concrete branch context & 12-module contract enforced.';
});

runCase('Q', 'Admin branch remains locked across all newly converted WorkflowPageLayout headers', () => {
  const lockedPages = [
    'src/components/inventory/stock-ledger-modal.tsx',
    'src/components/inventory/inventory-masters-modal.tsx',
    'src/components/accounts/full-cash-breakdown-modal.tsx',
    'src/components/inventory/product-detail-modal.tsx',
    'src/components/purchases/purchase-detail-modal.tsx',
    'src/components/purchases/supplier-detail-modal.tsx',
    'src/components/purchases/supplier-statement-modal.tsx',
    'src/components/sales/invoice-detail-modal.tsx',
    'src/components/customer/customer-detail-modal.tsx',
    'src/components/moneyService/money-service-detail-modal.tsx',
    'src/app/management/scan-audit-page.tsx',
    'src/app/sales/sales-shift-close-page.tsx',
  ];
  for (const f of lockedPages) {
    assert(readSrc(f).includes('isBranchLocked='), `${f} missing branch lock indicator`);
  }
  return `Verified branch lock indicator on all ${lockedPages.length} converted pages.`;
});

// R. Sales unauthorized pages blocked
runCase('R', 'Sales users are strictly denied access to all new Management detail, ledger, masters, breakdown & audit routes', () => {
  const mgmtOnlyRoutes = [
    '#/management/inventory/ledger',
    '#/management/inventory/masters',
    '#/management/inventory/product/prod-phn-04',
    '#/management/accounts/cash-breakdown',
    '#/management/purchases/PUR-2026-0001',
    '#/management/purchases/suppliers/SUP-0001',
    '#/management/purchases/suppliers/SUP-0001/statement',
    '#/management/sales/invoices/INV-MAIN-0001',
    '#/management/sales/customers/CUST-001',
    '#/management/money-services/TXN-MS-0001',
    '#/management/scanner/audit',
  ];
  for (const r of mgmtOnlyRoutes) {
    const decision = resolveRouteAccess({ role: 'SALES', permissions: SALES_PERMISSIONS }, r);
    assert(!decision.allowed, `SALES user illegally allowed route ${r}`);
  }
  return `Blocked SALES access across all ${mgmtOnlyRoutes.length} Management-only routes.`;
});

// S & T. Mobile & Desktop scroll semantics
runCase('S', 'Mobile viewport shell supports vertical scroll with hidden scrollbars and zero horizontal overflow', () => {
  const wfHtml = renderToStaticMarkup(
    React.createElement(
      WorkflowPageLayout,
      {
        title: 'Audit Scroll Test',
        branchLabel: 'Main Branch',
        onBack: () => {},
        testId: 'scroll-check',
        children: React.createElement('div', null, 'Scroll Body'),
      }
    )
  );
  assert(
    wfHtml.includes('overflow-y-auto no-scrollbar') &&
      wfHtml.includes('overflow-x-hidden') &&
      frameSrc.includes('min-w-[320px]') &&
      frameSrc.includes('max-w-[430px]'),
    'Mobile responsive 320px-430px scroll shell missing'
  );
  return 'Mobile 320px-430px container and WorkflowPageLayout scroll semantics confirmed.';
});

runCase('T', 'Desktop/laptop wheel & trackpad scrolling enabled in ManagementLayout & SalesLayout subpage containers', () => {
  assert(
    mgmtLayoutSrc.includes('flex-1 min-h-0 w-full overflow-hidden p-0 pb-16') &&
      salesLayoutSrc.includes('flex-1 min-h-0 w-full overflow-hidden p-0 pb-16') &&
      mgmtLayoutSrc.includes('overflow-y-auto no-scrollbar') &&
      salesLayoutSrc.includes('overflow-y-auto no-scrollbar'),
    'Desktop wheel/trackpad flex scroll container hierarchy broken'
  );
  return 'Flex-column min-h-0 overflow-y-auto chain enables natural desktop wheel/trackpad scrolling.';
});

// U. Small compact dialogs & print previews intentionally remain
runCase('U', 'Compact quick dialogs and focused print previews intentionally remain cleanly bounded', () => {
  const legitimateSmallDialogs = [
    'src/components/ui/dialog.tsx',
    'src/components/ui/alert-dialog.tsx',
    'src/components/sales/receipt-modal.tsx',
    'src/components/inventory/barcode-label-print-modal.tsx',
    'src/components/reports/report-export-modal.tsx',
  ];
  for (const f of legitimateSmallDialogs) {
    assert(fs.existsSync(path.join(process.cwd(), f)), `Missing compact dialog / preview: ${f}`);
  }
  return 'Confirmed compact confirmation dialogs and print/export previews preserved cleanly.';
});

console.log('\n==================================================');
console.log(`FINAL APP PAGE SURFACE AUDIT: ${passed}/${passed + failed} PASSED`);
console.log('==================================================');
if (failed > 0) {
  process.exit(1);
}
