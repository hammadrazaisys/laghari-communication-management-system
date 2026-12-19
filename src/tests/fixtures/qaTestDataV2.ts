/**
 * Controlled One-Time QA Test Data Seeder (QA_TEST_DATA_V2)
 * Laghari Communication Management System
 *
 * Strictly isolated manual QA seed for two branches:
 * - BR-001: Defensive View
 * - BR-002: North
 *
 * - Runs ONLY when VITE_ENABLE_QA_TEST_DATA_V2 === 'true' (or called explicitly in tests).
 * - Seeds ONCE per browser/localStorage installation via lc_qa_test_data_version marker.
 * - Preserves manual edits across reloads (never overwrites user changes).
 * - Easily removable without code changes by removing .env.local or setting flag to false.
 */

import { STORAGE_KEYS } from '../../constants/config';
import {
  APP_DATA_VERSION,
  ensureCleanAppDataMigration,
} from '../../services/storage/appDataPersistence';
import { branchMockService } from '../../services/branch/branchMockService';
import {
  PROTECTED_SUPER_ADMIN_TEST_USER,
  inMemoryUserTestService as userMockService,
} from '../helpers/inMemoryUserTestService';
import { counterMockService } from '../../services/counter/counterMockService';
import { paymentAccountMockService } from '../../services/account/paymentAccountMockService';
import { accountLedgerMockService } from '../../services/account/accountLedgerMockService';
import { accountTransferMockService } from '../../services/account/accountTransferMockService';
import { interBranchCashTransferMockService } from '../../services/account/interBranchCashTransferMockService';
import { shiftMockService } from '../../services/shift/shiftMockService';
import { settlementMockService } from '../../services/settlement/settlementMockService';
import { productCategoryMockService } from '../../services/inventory/productCategoryMockService';
import { brandMockService } from '../../services/inventory/brandMockService';
import { unitMockService } from '../../services/inventory/unitMockService';
import { productMockService } from '../../services/inventory/productMockService';
import { inventoryOnboardingService } from '../../services/inventory/inventoryOnboardingService';
import { inventoryDeviceMockService } from '../../services/inventory/inventoryDeviceMockService';
import { stockMovementMockService } from '../../services/inventory/stockMovementMockService';
import { fifoLayerService } from '../../services/inventory/fifoLayerService';
import { physicalCountMockService } from '../../services/inventory/physicalCountMockService';
import { inventoryBulkImportService } from '../../services/inventory/inventoryBulkImportService';
import { branchStockTransferMockService } from '../../services/inventory/branchStockTransferMockService';
import { supplierMockService } from '../../services/purchases/supplierMockService';
import { supplierLedgerMockService } from '../../services/purchases/supplierLedgerMockService';
import { purchaseDraftService } from '../../services/purchases/purchaseDraftService';
import { purchaseMockService } from '../../services/purchases/purchaseMockService';
import { supplierPaymentMockService } from '../../services/purchases/supplierPaymentMockService';
import { purchaseReturnMockService } from '../../services/purchases/purchaseReturnMockService';
import { customerMockService } from '../../services/customer/customerMockService';
import { customerLedgerMockService } from '../../services/customer/customerLedgerMockService';
import { invoiceNumberService } from '../../services/sales/invoiceNumberService';
import { salesMockService } from '../../services/sales/salesMockService';
import { salesReturnMockService } from '../../services/sales/salesReturnMockService';
import { salesReversalMockService } from '../../services/sales/salesReversalMockService';
import { expenseCategoryMockService } from '../../services/expense/expenseCategoryMockService';
import { expenseMockService } from '../../services/expense/expenseMockService';
import { feeRuleMockService } from '../../services/fee/feeRuleMockService';
import { moneyServiceDraftService } from '../../services/moneyService/moneyServiceDraftService';
import { moneyServiceMockService } from '../../services/moneyService/moneyServiceMockService';
import { moneyServiceReversalRequestMockService } from '../../services/moneyService/moneyServiceReversalRequestMockService';
import { serviceFeeIncomeMockService } from '../../services/moneyService/serviceFeeIncomeMockService';
import { loadProviderMockService } from '../../services/easyLoad/loadProviderMockService';
import { loadPackageMockService } from '../../services/easyLoad/loadPackageMockService';
import { loadVendorMockService } from '../../services/easyLoad/loadVendorMockService';
import { loadAccountMockService } from '../../services/easyLoad/loadAccountMockService';
import { loadVendorLedgerMockService } from '../../services/easyLoad/loadVendorLedgerMockService';
import { easyLoadMockService } from '../../services/easyLoad/easyLoadMockService';
import { scannerDraftService } from '../../services/scanner/scannerDraftService';
import { businessSettingsService } from '../../services/settings/businessSettingsService';
import { generalLedgerReportService } from '../../services/reports/generalLedgerReportService';

export const QA_TEST_DATA_VERSION = 'QA_TEST_DATA_V2';
export const QA_TEST_DATA_MARKER_KEY = 'lc_qa_test_data_version';

export interface QaTestDataV2Summary {
  datasetVersion: string;
  branches: number;
  users: number;
  admins: number;
  salesUsers: number;
  counters: number;
  shifts: number;
  paymentAccounts: number;
  customers: number;
  suppliers: number;
  products: number;
  imeis: number;
  purchases: number;
  supplierPayments: number;
  purchaseReturns: number;
  sales: number;
  collections: number;
  voids: number;
  moneyServiceTransactions: number;
  easyLoadProviders: number;
  easyLoadWallets: number;
  easyLoadVendors: number;
  easyLoadPurchases: number;
  easyLoadVendorPayments: number;
  easyLoadPackages: number;
  easyLoadTransactions: number;
  expenses: number;
  stockTransfers: number;
  cashTransfers: number;
  settlements: number;
  ids: {
    br1Id: string;
    br2Id: string;
    br1AdminId: string;
    br1CashierId: string;
    br2AdminId: string;
    br2CashierId: string;
    cableProductId: string;
    powerBankProductId: string;
    phoneProductId: string;
    soldImeiBr1Id: string;
    availableImeiBr1Id: string;
    soldImeiBr2Id: string;
    availableImeiBr2Id: string;
    eligibleSaleBr1Id: string;
    voidedSaleBr1Id: string;
    creditSaleBr1Id: string;
    creditSaleBr2Id: string;
    supDefId: string;
    supNorthId: string;
    custDefId: string;
    custNorthId: string;
    provUfoneId: string;
    provJazzId: string;
    elVendorDefId: string;
    elVendorNorthId: string;
    pkgUfoneWeeklyId: string;
    pkgJazzWeeklyId: string;
    stockTransferId: string;
    cashTransferId: string;
    settlementId: string;
  };
}

export function isQaTestDataEnabled(): boolean {
  try {
    return import.meta.env?.VITE_ENABLE_QA_TEST_DATA_V2 === 'true';
  } catch {
    return false;
  }
}

/**
 * Deterministic QA sentinel integrity check.
 * Returns true ONLY when the marker matches QA_TEST_DATA_V2 AND the core
 * required two-branch entities (branches, users, counters, shifts, products,
 * suppliers, customers, providers, money services) genuinely exist in store/storage.
 */
export function isQaTestDataV2Present(): boolean {
  if (typeof globalThis.localStorage === 'undefined') return false;
  try {
    if (globalThis.localStorage.getItem(QA_TEST_DATA_MARKER_KEY) !== QA_TEST_DATA_VERSION) {
      return false;
    }

    const branches = branchMockService.getBranches();
    const hasBr1 = branches.some((b) => b.id === 'BR-001' && b.name === 'Defensive View' && b.status === 'ACTIVE');
    const hasBr2 = branches.some((b) => b.id === 'BR-002' && b.name === 'North' && b.status === 'ACTIVE');
    if (!hasBr1 || !hasBr2 || branches.length < 2) return false;

    const rawBranches = globalThis.localStorage.getItem('lc_store_branches');
    if (!rawBranches || !rawBranches.includes('Defensive View') || !rawBranches.includes('North')) {
      return false;
    }

    const users = userMockService.getUsers('SUPER_ADMIN');
    const requiredEmails = [
      'admin@gmail.com',
      'defensive.admin@laghari.test',
      'defensive.cashier@laghari.test',
      'north.admin@laghari.test',
      'north.cashier@laghari.test',
    ];
    for (const em of requiredEmails) {
      if (!users.some((u) => (u.email || u.username).toLowerCase() === em)) {
        return false;
      }
    }

    const counters = counterMockService.getCounters('ALL');
    const hasCtr1 = counters.some((c) => c.branchId === 'BR-001' && c.name === 'Counter 1');
    const hasCtr2 = counters.some((c) => c.branchId === 'BR-002' && c.name === 'Counter 1');
    if (!hasCtr1 || !hasCtr2) return false;

    const shifts = shiftMockService.getShifts('ALL');
    const hasSh1 = shifts.some((s) => s.branchId === 'BR-001' && (s.shiftName || 'Day Shift') === 'Day Shift');
    const hasSh2 = shifts.some((s) => s.branchId === 'BR-002' && (s.shiftName || 'Day Shift') === 'Day Shift');
    if (!hasSh1 || !hasSh2) return false;

    if (
      productMockService.getProducts().length < 3 ||
      supplierMockService.getSuppliers().length < 2 ||
      customerMockService.getCustomers().length < 2 ||
      loadProviderMockService.getProviders().length < 2 ||
      moneyServiceMockService.getTransactions('ALL').length < 2
    ) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

function resetAllDomainStoresClean(): void {
  userMockService._hydrateForTests([{ ...PROTECTED_SUPER_ADMIN_TEST_USER }]);
  branchMockService._hydrateForTests([]);
  counterMockService._hydrateForTests([]);
  paymentAccountMockService._hydrateForTests([]);
  accountLedgerMockService._hydrateForTests([]);
  accountTransferMockService._hydrateForTests([]);
  interBranchCashTransferMockService._hydrateForTests([]);
  shiftMockService._hydrateForTests([]);
  settlementMockService._hydrateForTests([]);
  productMockService._hydrateForTests([]);
  inventoryDeviceMockService._hydrateForTests([], []);
  stockMovementMockService._hydrateForTests([]);
  fifoLayerService._hydrateForTests([]);
  physicalCountMockService._hydrateForTests([]);
  inventoryBulkImportService._hydrateForTests([]);
  branchStockTransferMockService._hydrateForTests([]);
  supplierMockService._hydrateForTests([]);
  supplierLedgerMockService._hydrateForTests([]);
  purchaseDraftService._hydrateForTests([]);
  purchaseMockService._hydrateForTests([]);
  supplierPaymentMockService._hydrateForTests([]);
  purchaseReturnMockService._hydrateForTests([]);
  customerMockService._hydrateForTests([]);
  customerLedgerMockService._hydrateForTests([]);
  invoiceNumberService._hydrateForTests();
  salesMockService._hydrateForTests([]);
  salesReturnMockService._hydrateForTests([]);
  salesReversalMockService._hydrateForTests([]);
  expenseMockService._hydrateForTests([]);
  feeRuleMockService._hydrateForTests([]);
  moneyServiceDraftService._hydrateForTests([]);
  moneyServiceMockService._hydrateForTests([]);
  moneyServiceReversalRequestMockService._hydrateForTests([]);
  serviceFeeIncomeMockService._hydrateForTests([]);
  loadProviderMockService._hydrateForTests([]);
  loadPackageMockService._hydrateForTests([]);
  loadVendorMockService._hydrateForTests([]);
  loadAccountMockService._hydrateForTests([], []);
  loadVendorLedgerMockService._hydrateForTests();
  easyLoadMockService._hydrateForTests([]);
  scannerDraftService._hydrateForTests([]);
  generalLedgerReportService.recomputeBootSeedBaseline();
}

function mustOk<T extends { success: boolean; error?: string }>(res: T, label: string): T {
  if (!res.success) {
    throw new Error(`QA seed step failed [${label}]: ${res.error || 'Unknown error'}`);
  }
  return res;
}

/**
 * Seeds isolated two-branch manual QA test dataset (QA_TEST_DATA_V2).
 * Uses ONLY canonical services so all stock, IMEIs, FIFO, ledgers, shifts, and reports reconcile.
 */
export function seedQaTestDataV2(): QaTestDataV2Summary {
  if (typeof globalThis.localStorage !== 'undefined') {
    const ls = globalThis.localStorage;
    const toRemove: string[] = [];
    for (let i = 0; i < ls.length; i += 1) {
      const k = ls.key(i);
      if (k && k.startsWith('lc_')) toRemove.push(k);
    }
    toRemove.forEach((k) => ls.removeItem(k));
    ls.setItem(STORAGE_KEYS.APP_DATA_VERSION, APP_DATA_VERSION);
  }

  ensureCleanAppDataMigration();
  resetAllDomainStoresClean();

  businessSettingsService.updateSettings({
    businessName: 'Laghari Communication',
    phone: '021-35551000',
    email: 'admin@gmail.com',
    city: 'Karachi',
    address: 'Defensive View & North Branches, Karachi',
    receiptFooter: 'Thank you for choosing Laghari Communication!',
  });

  // -------------------------------------------------------------------------
  // 1. EXACTLY TWO ACTIVE BRANCHES: BR-001 (Defensive View), BR-002 (North)
  // -------------------------------------------------------------------------
  const br1 = mustOk(
    branchMockService.addBranch({
      name: 'Defensive View',
      code: 'BR-001',
      phone: '021-35551001',
      address: 'Shop #14, Defensive View Commercial Market',
      city: 'Karachi',
      status: 'ACTIVE',
      defaultCounterName: 'Counter 1',
    }),
    'Add BR-001 Defensive View'
  ).branch!;

  const br2 = mustOk(
    branchMockService.addBranch({
      name: 'North',
      code: 'BR-002',
      phone: '021-35552002',
      address: 'Suite #7, North Nazimabad Mobile Market',
      city: 'Karachi',
      status: 'ACTIVE',
      defaultCounterName: 'Counter 1',
    }),
    'Add BR-002 North'
  ).branch!;

  const branchMap: Record<string, string> = {
    [br1.id]: br1.name,
    [br2.id]: br2.name,
  };

  // -------------------------------------------------------------------------
  // 2. USERS (Protected Super Admin + 1 Admin & 1 Cashier per branch)
  // -------------------------------------------------------------------------
  const superAdmin = PROTECTED_SUPER_ADMIN_TEST_USER;
  const saActor = { id: superAdmin.id, fullName: superAdmin.fullName, role: 'SUPER_ADMIN' as const };

  const br1Admin = mustOk(
    userMockService.addUser(
      {
        fullName: 'Defensive View Admin',
        username: 'defensive.admin@laghari.test',
        email: 'defensive.admin@laghari.test',
        password: 'admin@123',
        phone: '0300-1110001',
        role: 'ADMIN',
        assignedBranchId: br1.id,
        shiftSchedule: 'FULL_DAY',
        shiftHoursLabel: '09:00 AM - 09:00 PM',
      },
      branchMap,
      saActor
    ),
    'Create Defensive View Admin'
  ).user!;

  const br1Cashier = mustOk(
    userMockService.addUser(
      {
        fullName: 'Defensive View Cashier',
        username: 'defensive.cashier@laghari.test',
        email: 'defensive.cashier@laghari.test',
        password: 'sales@123',
        phone: '0300-1110002',
        role: 'SALES',
        assignedBranchId: br1.id,
        shiftSchedule: 'MORNING',
        shiftHoursLabel: '12:00 AM - 12:00 PM (12 hours)',
      },
      branchMap,
      { id: br1Admin.id, role: 'ADMIN', assignedBranchId: br1.id }
    ),
    'Create Defensive View Cashier'
  ).user!;

  const br2Admin = mustOk(
    userMockService.addUser(
      {
        fullName: 'North Admin',
        username: 'north.admin@laghari.test',
        email: 'north.admin@laghari.test',
        password: 'admin@123',
        phone: '0300-2220001',
        role: 'ADMIN',
        assignedBranchId: br2.id,
        shiftSchedule: 'FULL_DAY',
        shiftHoursLabel: '09:00 AM - 09:00 PM',
      },
      branchMap,
      saActor
    ),
    'Create North Admin'
  ).user!;

  const br2Cashier = mustOk(
    userMockService.addUser(
      {
        fullName: 'North Cashier',
        username: 'north.cashier@laghari.test',
        email: 'north.cashier@laghari.test',
        password: 'sales@123',
        phone: '0300-2220002',
        role: 'SALES',
        assignedBranchId: br2.id,
        shiftSchedule: 'MORNING',
        shiftHoursLabel: '12:00 AM - 12:00 PM (12 hours)',
      },
      branchMap,
      { id: br2Admin.id, role: 'ADMIN', assignedBranchId: br2.id }
    ),
    'Create North Cashier'
  ).user!;

  // -------------------------------------------------------------------------
  // 3. ONE COUNTER PER BRANCH (Counter 1)
  // -------------------------------------------------------------------------
  const ctrBr1 = mustOk(
    counterMockService.addCounter(
      {
        name: 'Counter 1',
        code: 'DV-CTR-01',
        branchId: br1.id,
        assignedCashierId: br1Cashier.id,
        assignedCashierName: br1Cashier.fullName,
        status: 'ACTIVE',
        notes: `Assigned cashier: ${br1Cashier.fullName} (Day Shift 12:00 AM - 12:00 PM)`,
      },
      branchMap
    ),
    'Add Defensive View Counter 1'
  ).counter!;

  const ctrBr2 = mustOk(
    counterMockService.addCounter(
      {
        name: 'Counter 1',
        code: 'NR-CTR-01',
        branchId: br2.id,
        assignedCashierId: br2Cashier.id,
        assignedCashierName: br2Cashier.fullName,
        status: 'ACTIVE',
        notes: `Assigned cashier: ${br2Cashier.fullName} (Day Shift 12:00 AM - 12:00 PM)`,
      },
      branchMap
    ),
    'Add North Counter 1'
  ).counter!;

  // -------------------------------------------------------------------------
  // 4. PAYMENT ACCOUNTS & MONEY SERVICE ACCOUNTS (Cash Separate From Digital)
  // -------------------------------------------------------------------------
  const vaultBr1 = mustOk(
    paymentAccountMockService.addAccount(
      {
        name: 'Defensive View Cash Vault',
        type: 'PHYSICAL_CASH',
        custodyTier: 'MANAGEMENT_SAFE',
        custodianUserId: br1Admin.id,
        isManagementVault: true,
        provider: 'Cash Vault',
        accountNumber: 'VAULT-BR001',
        branchId: br1.id,
        openingBalance: 100000,
        status: 'ACTIVE',
        assignedUserIds: [superAdmin.id, br1Admin.id],
      },
      branchMap,
      { id: br1Admin.id, fullName: br1Admin.fullName }
    ),
    'Defensive View Vault'
  ).account!;

  const tillBr1 = mustOk(
    paymentAccountMockService.addAccount(
      {
        name: 'Defensive View Cash Till',
        type: 'PHYSICAL_CASH',
        custodyTier: 'SALES_CUSTODY',
        custodianUserId: br1Cashier.id,
        provider: 'Counter Cash',
        accountNumber: 'TILL-BR001-C1',
        branchId: br1.id,
        openingBalance: 20000,
        status: 'ACTIVE',
        assignedUserIds: [br1Cashier.id, br1Admin.id, superAdmin.id],
      },
      branchMap,
      { id: br1Admin.id, fullName: br1Admin.fullName }
    ),
    'Defensive View Cash Till'
  ).account!;

  const bankBr1 = mustOk(
    paymentAccountMockService.addAccount(
      {
        name: 'Meezan Bank - Defensive View',
        type: 'BANK',
        provider: 'Meezan Bank',
        accountNumber: '0101-44550011',
        branchId: br1.id,
        openingBalance: 150000,
        status: 'ACTIVE',
        assignedUserIds: [br1Admin.id, br1Cashier.id, superAdmin.id],
      },
      branchMap,
      { id: br1Admin.id, fullName: br1Admin.fullName }
    ),
    'Meezan Bank BR1'
  ).account!;

  const epBr1 = mustOk(
    paymentAccountMockService.addAccount(
      {
        name: 'Easypaisa - Defensive View',
        type: 'EASYPAISA',
        provider: 'Easypaisa',
        accountNumber: '0345-1001001',
        branchId: br1.id,
        openingBalance: 50000,
        status: 'ACTIVE',
        assignedUserIds: [br1Cashier.id, br1Admin.id, superAdmin.id],
        notes: 'Branch digital & Money Service account',
      },
      branchMap,
      { id: br1Admin.id, fullName: br1Admin.fullName }
    ),
    'Easypaisa BR1'
  ).account!;

  const vaultBr2 = mustOk(
    paymentAccountMockService.addAccount(
      {
        name: 'North Cash Vault',
        type: 'PHYSICAL_CASH',
        custodyTier: 'MANAGEMENT_SAFE',
        custodianUserId: br2Admin.id,
        isManagementVault: true,
        provider: 'Cash Vault',
        accountNumber: 'VAULT-BR002',
        branchId: br2.id,
        openingBalance: 80000,
        status: 'ACTIVE',
        assignedUserIds: [superAdmin.id, br2Admin.id],
      },
      branchMap,
      { id: br2Admin.id, fullName: br2Admin.fullName }
    ),
    'North Vault'
  ).account!;

  const tillBr2 = mustOk(
    paymentAccountMockService.addAccount(
      {
        name: 'North Cash Till',
        type: 'PHYSICAL_CASH',
        custodyTier: 'SALES_CUSTODY',
        custodianUserId: br2Cashier.id,
        provider: 'Counter Cash',
        accountNumber: 'TILL-BR002-C1',
        branchId: br2.id,
        openingBalance: 15000,
        status: 'ACTIVE',
        assignedUserIds: [br2Cashier.id, br2Admin.id, superAdmin.id],
      },
      branchMap,
      { id: br2Admin.id, fullName: br2Admin.fullName }
    ),
    'North Cash Till'
  ).account!;

  const bankBr2 = mustOk(
    paymentAccountMockService.addAccount(
      {
        name: 'HBL Bank - North',
        type: 'BANK',
        provider: 'HBL',
        accountNumber: '0202-66770022',
        branchId: br2.id,
        openingBalance: 120000,
        status: 'ACTIVE',
        assignedUserIds: [br2Admin.id, br2Cashier.id, superAdmin.id],
      },
      branchMap,
      { id: br2Admin.id, fullName: br2Admin.fullName }
    ),
    'HBL Bank BR2'
  ).account!;

  const jcBr2 = mustOk(
    paymentAccountMockService.addAccount(
      {
        name: 'JazzCash - North',
        type: 'JAZZCASH',
        provider: 'JazzCash',
        accountNumber: '0300-2002002',
        branchId: br2.id,
        openingBalance: 45000,
        status: 'ACTIVE',
        assignedUserIds: [br2Cashier.id, br2Admin.id, superAdmin.id],
        notes: 'Branch digital & Money Service account',
      },
      branchMap,
      { id: br2Admin.id, fullName: br2Admin.fullName }
    ),
    'JazzCash BR2'
  ).account!;

  // -------------------------------------------------------------------------
  // 5. CATALOG MASTERS, SUPPLIERS & CUSTOMERS
  // -------------------------------------------------------------------------
  const cats = productCategoryMockService.getCategories();
  const catAccId =
    cats.find((c) => c.name.toLowerCase().includes('accessor'))?.id ||
    productCategoryMockService.addCategory('Mobile Accessories', 'Cables, chargers, and powerbanks').id;
  const catPhoneId =
    cats.find((c) => c.name.toLowerCase().includes('phone'))?.id ||
    productCategoryMockService.addCategory('Smartphones', 'Serialized IMEI mobile handsets').id;

  const brands = brandMockService.getBrands();
  const brdSamsungId =
    brands.find((b) => b.name.toLowerCase().includes('samsung'))?.id ||
    brandMockService.addBrand('Samsung').id;
  const brdAnkerId =
    brands.find((b) => b.name.toLowerCase().includes('generic') || b.name.toLowerCase().includes('anker'))?.id ||
    brandMockService.addBrand('Anker').id;

  const units = unitMockService.getUnits();
  const unitPieceId =
    units.find((u) => u.shortName.toLowerCase() === 'pcs' || u.name.toLowerCase() === 'piece')?.id ||
    unitMockService.addUnit('Piece', 'Pcs').id;

  const expCats = expenseCategoryMockService.getCategories();
  const expElecCatId =
    expCats.find((e) => e.name.toLowerCase().includes('electric') || e.name.toLowerCase().includes('util'))?.id ||
    expenseCategoryMockService.addCategory({
      name: 'Electricity & Utilities',
      description: 'Branch electricity and internet expenses',
      approvalThreshold: 25000,
    }).id;

  const supDef = supplierMockService.addSupplier({
    supplierCode: 'SUP-DV-01',
    name: 'Defensive Telecom Suppliers',
    phone: '0300-4110011',
    city: 'Karachi',
    address: 'Saddar Electronics Plaza, Karachi',
    contactPerson: 'Asif Mahmood',
    openingBalance: 0,
    openingBalanceType: 'NONE',
    status: 'ACTIVE',
  });

  const supNorth = supplierMockService.addSupplier({
    supplierCode: 'SUP-NR-01',
    name: 'North Mobile Distributors',
    phone: '0321-4220022',
    city: 'Karachi',
    address: 'North Nazimabad Trade Center',
    contactPerson: 'Farhan Raza',
    openingBalance: 0,
    openingBalanceType: 'NONE',
    status: 'ACTIVE',
  });

  const custDef = customerMockService.addCustomer(
    {
      name: 'Tariq Communication (Defensive)',
      mobile: '0301-7001101',
      address: 'Phase 2, Defensive View, Karachi',
      status: 'ACTIVE',
    },
    br1Admin.fullName
  );

  const custNorth = customerMockService.addCustomer(
    {
      name: 'Zainab Mobile Point (North)',
      mobile: '0312-7002202',
      address: 'Block H, North Nazimabad, Karachi',
      status: 'ACTIVE',
    },
    br2Admin.fullName
  );

  // -------------------------------------------------------------------------
  // 6. COMPACT PRODUCTS (Non-Serialized Accessory + Retail Product + IMEI Phone)
  // -------------------------------------------------------------------------
  const cableCreate = inventoryOnboardingService.createProductWithOpeningStock({
    name: 'Fast USB-C Cable 65W',
    sku: 'ACC-CABLE-65W',
    barcode: '896400100001',
    productType: 'ACCESSORY',
    categoryId: catAccId,
    brandId: brdAnkerId,
    unitId: unitPieceId,
    defaultPurchaseCost: 1000,
    defaultSalePrice: 1500,
    reorderLevel: 5,
    imeiTracking: false,
    serialTracking: false,
    branchId: br1.id,
    openingQuantity: 10,
    openingUnitCost: 1000,
    actorUserId: br1Admin.id,
    actorName: br1Admin.fullName,
    actorRole: 'ADMIN',
    actorAssignedBranchId: br1.id,
    openingNotes: 'Opening FIFO batch #1: 10 units @ Rs 1,000',
  });
  const prodCable = cableCreate.product;

  const prodPowerBank = productMockService.addProduct({
    name: 'PowerBank 10000mAh',
    sku: 'ACC-PWR-10K',
    barcode: '896400100002',
    productType: 'ACCESSORY',
    categoryId: catAccId,
    brandId: brdAnkerId,
    unitId: unitPieceId,
    defaultPurchaseCost: 2000,
    defaultSalePrice: 3000,
    reorderLevel: 4,
    imeiTracking: false,
    serialTracking: false,
    status: 'ACTIVE',
    createdBy: br1Admin.id,
    updatedBy: br1Admin.id,
  });

  const prodPhone = productMockService.addProduct({
    name: 'Samsung Galaxy A15',
    sku: 'PHN-SAM-A15',
    barcode: '896400200001',
    productType: 'NEW_PHONE',
    categoryId: catPhoneId,
    brandId: brdSamsungId,
    unitId: unitPieceId,
    defaultPurchaseCost: 43000,
    defaultSalePrice: 52000,
    reorderLevel: 1,
    imeiTracking: true,
    serialTracking: true,
    status: 'ACTIVE',
    createdBy: br1Admin.id,
    updatedBy: br1Admin.id,
  });

  // -------------------------------------------------------------------------
  // 7. ADMIN PURCHASES, SUPPLIER PAYMENT, PRODUCT RETURN & STOCK TRANSFER
  // -------------------------------------------------------------------------
  // BR-001 Purchase 1 (Paid Cash/Bank Purchase from Defensive Supplier: FIFO Layer #2 Cable + PowerBank partial)
  purchaseMockService.postPurchase(
    {
      supplierId: supDef.id,
      supplierInvoiceNo: 'DV-SUP-001',
      branchId: br1.id,
      paymentMode: 'ONLINE',
      paidAmount: 6000,
      paymentAccountId: bankBr1.id,
      items: [
        {
          id: 'pl-dv-cbl-2',
          productId: prodCable.id,
          productName: prodCable.name,
          sku: prodCable.sku,
          quantity: 5,
          unitCost: 1200,
          lineTotal: 6000,
        },
      ],
      notes: 'FIFO batch #2: 5 cables @ Rs 1,200 (Paid via Meezan Bank)',
    },
    { id: br1Admin.id, fullName: br1Admin.fullName, role: 'ADMIN' }
  );

  // BR-001 Purchase 2 (Partial Purchase from Defensive Supplier: 10 PowerBanks @ Rs 2,000 = Rs 20,000; Paid Rs 8,000, Payable Rs 12,000)
  const purPowerDef = purchaseMockService.postPurchase(
    {
      supplierId: supDef.id,
      supplierInvoiceNo: 'DV-SUP-002',
      branchId: br1.id,
      paymentMode: 'PARTIAL',
      paidAmount: 8000,
      paymentAccountId: bankBr1.id,
      items: [
        {
          id: 'pl-dv-pwr-1',
          productId: prodPowerBank.id,
          productName: prodPowerBank.name,
          sku: prodPowerBank.sku,
          quantity: 10,
          unitCost: 2000,
          lineTotal: 20000,
        },
      ],
      notes: 'PowerBank partial purchase (Paid Rs 8,000, Payable Rs 12,000)',
    },
    { id: br1Admin.id, fullName: br1Admin.fullName, role: 'ADMIN' }
  );

  // BR-001 Purchase 3 (Credit Purchase of 2 IMEI Phones: Rs 42,000 + Rs 44,000 = Rs 86,000 Credit)
  purchaseMockService.postPurchase(
    {
      supplierId: supDef.id,
      supplierInvoiceNo: 'DV-SUP-003',
      branchId: br1.id,
      paymentMode: 'CREDIT',
      paidAmount: 0,
      items: [
        {
          id: 'pl-dv-a15',
          productId: prodPhone.id,
          productName: prodPhone.name,
          sku: prodPhone.sku,
          quantity: 2,
          unitCost: 43000,
          lineTotal: 86000,
          devices: [
            {
              imei1: '359001000000101',
              serialNumber: 'SN-DV-101',
              condition: 'NEW',
              unitCost: 42000,
              intendedSalePrice: 52000,
            },
            {
              imei1: '359001000000102',
              serialNumber: 'SN-DV-102',
              condition: 'NEW',
              unitCost: 44000,
              intendedSalePrice: 52000,
            },
          ],
        },
      ],
      notes: 'Credit handset purchase in Defensive View',
    },
    { id: br1Admin.id, fullName: br1Admin.fullName, role: 'ADMIN' }
  );
  const br1PhoneSoldDevice = inventoryDeviceMockService.getDeviceByImei('359001000000101')!;
  const br1PhoneAvailDevice = inventoryDeviceMockService.getDeviceByImei('359001000000102')!;

  // BR-001 Supplier Payment: Pay Rs 30,000 via Meezan Bank (Expense = 0; Payable 98,000 -> 68,000)
  supplierPaymentMockService.postPayment(
    {
      supplierId: supDef.id,
      amount: 30000,
      paymentAccountId: bankBr1.id,
      branchId: br1.id,
      reference: 'DV-PAY-001',
      notes: 'Partial installment paid to Defensive Telecom Suppliers',
    },
    { id: br1Admin.id, fullName: br1Admin.fullName, role: 'ADMIN' }
  );

  // BR-001 Supplier Product Return / Purchase Return: Return 2 PowerBanks @ Rs 2,000 = Rs 4,000 credit (Payable 68,000 -> 64,000)
  purchaseReturnMockService.postReturn(
    {
      purchaseId: purPowerDef.id,
      resolutionMode: 'SUPPLIER_CREDIT',
      items: [
        {
          purchaseLineId: 'pl-dv-pwr-1',
          productId: prodPowerBank.id,
          quantity: 2,
          unitCost: 2000,
        },
      ],
      reason: 'Damaged outer cartons returned to Defensive Telecom Suppliers',
    },
    { id: br1Admin.id, fullName: br1Admin.fullName, role: 'ADMIN' }
  );

  // BR-002 Purchase 1 (Paid Purchase from North Supplier: 8 Cables + 6 PowerBanks = Rs 20,000)
  purchaseMockService.postPurchase(
    {
      supplierId: supNorth.id,
      supplierInvoiceNo: 'NR-SUP-001',
      branchId: br2.id,
      paymentMode: 'ONLINE',
      paidAmount: 20000,
      paymentAccountId: bankBr2.id,
      items: [
        {
          id: 'pl-nr-cbl-1',
          productId: prodCable.id,
          productName: prodCable.name,
          sku: prodCable.sku,
          quantity: 8,
          unitCost: 1000,
          lineTotal: 8000,
        },
        {
          id: 'pl-nr-pwr-1',
          productId: prodPowerBank.id,
          productName: prodPowerBank.name,
          sku: prodPowerBank.sku,
          quantity: 6,
          unitCost: 2000,
          lineTotal: 12000,
        },
      ],
      notes: 'Initial Paid Purchase for North branch',
    },
    { id: br2Admin.id, fullName: br2Admin.fullName, role: 'ADMIN' }
  );

  // BR-002 Purchase 2 (Partial Purchase of 2 IMEI Phones: Rs 86,000 total; Paid Rs 46,000 via HBL Bank, Payable Rs 40,000)
  purchaseMockService.postPurchase(
    {
      supplierId: supNorth.id,
      supplierInvoiceNo: 'NR-SUP-002',
      branchId: br2.id,
      paymentMode: 'PARTIAL',
      paidAmount: 46000,
      paymentAccountId: bankBr2.id,
      items: [
        {
          id: 'pl-nr-a15',
          productId: prodPhone.id,
          productName: prodPhone.name,
          sku: prodPhone.sku,
          quantity: 2,
          unitCost: 43000,
          lineTotal: 86000,
          devices: [
            {
              imei1: '359002000000201',
              serialNumber: 'SN-NR-201',
              condition: 'NEW',
              unitCost: 43000,
              intendedSalePrice: 52000,
            },
            {
              imei1: '359002000000202',
              serialNumber: 'SN-NR-202',
              condition: 'NEW',
              unitCost: 43000,
              intendedSalePrice: 52000,
            },
          ],
        },
      ],
      notes: 'North Galaxy A15 partial purchase (Payable Rs 40,000)',
    },
    { id: br2Admin.id, fullName: br2Admin.fullName, role: 'ADMIN' }
  );
  const br2PhoneSoldDevice = inventoryDeviceMockService.getDeviceByImei('359002000000201')!;
  const br2PhoneAvailDevice = inventoryDeviceMockService.getDeviceByImei('359002000000202')!;

  // Stock Transfer: Defensive View -> North (2 Fast USB-C Cable 65W)
  const stockTrf = branchStockTransferMockService.createTransfer(
    br1.id,
    br2.id,
    [{ productId: prodCable.id, quantity: 2 }],
    br1Admin.fullName,
    'Rebalance Fast USB-C cables from Defensive View to North'
  );
  branchStockTransferMockService.dispatchTransfer(stockTrf.id, br1Admin.id);
  branchStockTransferMockService.receiveTransfer(
    stockTrf.id,
    [{ productId: prodCable.id, receivedQuantity: 2 }],
    br2Admin.id
  );

  // Inter-Branch Physical Cash Transfer: Defensive View Vault -> North Vault (Rs 10,000)
  const cashTrf = mustOk(
    interBranchCashTransferMockService.createDraftTransfer({
      sourceAccountId: vaultBr1.id,
      destinationAccountId: vaultBr2.id,
      amount: 10000,
      initiatedByUserId: br1Admin.id,
      reason: 'Cash vault support from Defensive View to North',
      reference: 'IBCT-DV-NR-01',
    }),
    'Cash Transfer Draft'
  ).transfer!;
  mustOk(
    interBranchCashTransferMockService.dispatchTransfer(cashTrf.id, {
      id: br1Admin.id,
      fullName: br1Admin.fullName,
    }),
    'Cash Transfer Dispatch'
  );
  mustOk(
    interBranchCashTransferMockService.receiveTransfer(cashTrf.id, {
      id: br2Admin.id,
      fullName: br2Admin.fullName,
    }),
    'Cash Transfer Receive'
  );

  // -------------------------------------------------------------------------
  // 8. EASY LOAD SETUP (Ufone + Jazz, Branch Wallets Rs 20k-50k, Vendors, Packages, Refill, Payment)
  // -------------------------------------------------------------------------
  const provUfone = mustOk(
    loadProviderMockService.createProvider(
      { name: 'Ufone', providerCode: 'UFONE', prefixRegex: '^033', defaultCommissionRate: 0.5 },
      { actorUserId: superAdmin.id, actorRole: 'SUPER_ADMIN' }
    ),
    'Create Provider Ufone'
  ).provider!;

  const provJazz = mustOk(
    loadProviderMockService.createProvider(
      { name: 'Jazz', providerCode: 'JAZZ', prefixRegex: '^030', defaultCommissionRate: 0.5 },
      { actorUserId: superAdmin.id, actorRole: 'SUPER_ADMIN' }
    ),
    'Create Provider Jazz'
  ).provider!;

  const br1StaffIds = [superAdmin.id, br1Admin.id, br1Cashier.id];
  const br2StaffIds = [superAdmin.id, br2Admin.id, br2Cashier.id];

  const loadUfoneBr1 = mustOk(
    loadAccountMockService.ensureBranchLoadWallet(provUfone.id, br1.id, br1StaffIds, {
      openingLoadBalance: 25000,
      openingCostValue: 24500,
      actorUserId: br1Admin.id,
      actorUserName: br1Admin.fullName,
      actorRole: 'ADMIN',
    }),
    'Ufone Wallet BR1'
  ).loadAccount!;

  mustOk(
    loadAccountMockService.ensureBranchLoadWallet(provJazz.id, br1.id, br1StaffIds, {
      openingLoadBalance: 30000,
      openingCostValue: 29400,
      actorUserId: br1Admin.id,
      actorUserName: br1Admin.fullName,
      actorRole: 'ADMIN',
    }),
    'Jazz Wallet BR1'
  );

  mustOk(
    loadAccountMockService.ensureBranchLoadWallet(provUfone.id, br2.id, br2StaffIds, {
      openingLoadBalance: 20000,
      openingCostValue: 19600,
      actorUserId: br2Admin.id,
      actorUserName: br2Admin.fullName,
      actorRole: 'ADMIN',
    }),
    'Ufone Wallet BR2'
  );

  const loadJazzBr2 = mustOk(
    loadAccountMockService.ensureBranchLoadWallet(provJazz.id, br2.id, br2StaffIds, {
      openingLoadBalance: 25000,
      openingCostValue: 24500,
      actorUserId: br2Admin.id,
      actorUserName: br2Admin.fullName,
      actorRole: 'ADMIN',
    }),
    'Jazz Wallet BR2'
  ).loadAccount!;

  const elVendorDef = mustOk(
    loadVendorMockService.createVendor(
      {
        vendorName: 'Defensive Load Distributors',
        phone: '0333-8001100',
        providerId: provUfone.id,
        providerName: provUfone.name,
        notes: 'Branch load vendor for Defensive View',
      },
      { actorUserId: superAdmin.id, actorRole: 'SUPER_ADMIN' }
    ),
    'EL Vendor Defensive'
  ).vendor!;

  const elVendorNorth = mustOk(
    loadVendorMockService.createVendor(
      {
        vendorName: 'North Airtime Traders',
        phone: '0300-8002200',
        providerId: provJazz.id,
        providerName: provJazz.name,
        notes: 'Branch load vendor for North',
      },
      { actorUserId: superAdmin.id, actorRole: 'SUPER_ADMIN' }
    ),
    'EL Vendor North'
  ).vendor!;

  // Exact Requested Refill Example in BR-001:
  // Face Value Rs 20,000, Purchase Cost Rs 19,000, Paid Rs 10,000 -> Vendor Payable Rs 9,000
  mustOk(
    loadVendorLedgerMockService.recordLoadPurchase({
      branchId: br1.id,
      vendorId: elVendorDef.id,
      providerId: provUfone.id,
      loadAccountId: loadUfoneBr1.id,
      faceValue: 20000,
      purchaseCost: 19000,
      paidAmount: 10000,
      paymentAccountId: bankBr1.id,
      reference: 'ELP-DV-001',
      notes: 'Ufone refill Rs 20,000 face @ Rs 19,000 cost (Paid Rs 10,000, Payable Rs 9,000)',
      actorUserId: br1Admin.id,
    }),
    'BR1 Ufone Load Refill'
  );

  // Exact Requested Vendor Payment in BR-001:
  // Payable Rs 9,000 -> Pay Rs 4,000 -> Remaining Payable Rs 5,000 (Expense = 0)
  mustOk(
    loadVendorLedgerMockService.recordVendorPayment({
      branchId: br1.id,
      vendorId: elVendorDef.id,
      paymentAccountId: bankBr1.id,
      amount: 4000,
      reference: 'ELV-DV-PAY-001',
      notes: 'Partial Easy Load vendor payment leaving Rs 5,000 payable',
      actorUserId: br1Admin.id,
    }),
    'BR1 EL Vendor Payment'
  );

  // BR-002 Load Refill: Face Rs 10,000, Cost Rs 9,500, Paid Rs 5,000 -> Payable Rs 4,500
  mustOk(
    loadVendorLedgerMockService.recordLoadPurchase({
      branchId: br2.id,
      vendorId: elVendorNorth.id,
      providerId: provJazz.id,
      loadAccountId: loadJazzBr2.id,
      faceValue: 10000,
      purchaseCost: 9500,
      paidAmount: 5000,
      paymentAccountId: bankBr2.id,
      reference: 'ELP-NR-001',
      notes: 'Jazz refill Rs 10,000 face @ Rs 9,500 cost (Paid Rs 5,000, Payable Rs 4,500)',
      actorUserId: br2Admin.id,
    }),
    'BR2 Jazz Load Refill'
  );

  // Packages (Ufone Weekly & Jazz Weekly) with discrete purchased qty = 10 each
  const pkgUfoneWeekly = mustOk(
    loadPackageMockService.createPackage(
      {
        providerId: provUfone.id,
        packageName: 'Ufone Weekly',
        packageCode: 'UF-WKLY',
        packageType: 'HYBRID',
        faceValue: 750,
        purchaseCost: 700,
        defaultSellingPrice: 780,
        validityLabel: '7 Days',
      },
      { actorUserId: superAdmin.id, actorRole: 'SUPER_ADMIN' }
    ),
    'Create Ufone Weekly Package'
  ).loadPackage!;

  const pkgJazzWeekly = mustOk(
    loadPackageMockService.createPackage(
      {
        providerId: provJazz.id,
        packageName: 'Jazz Weekly',
        packageCode: 'JZ-WKLY',
        packageType: 'HYBRID',
        faceValue: 900,
        purchaseCost: 850,
        defaultSellingPrice: 950,
        validityLabel: '7 Days',
      },
      { actorUserId: superAdmin.id, actorRole: 'SUPER_ADMIN' }
    ),
    'Create Jazz Weekly Package'
  ).loadPackage!;

  mustOk(
    loadVendorLedgerMockService.recordPackagePurchase({
      branchId: br1.id,
      vendorId: elVendorDef.id,
      providerId: provUfone.id,
      packageId: pkgUfoneWeekly.id,
      quantity: 10,
      unitCost: 700,
      paidAmount: 7000,
      paymentAccountId: bankBr1.id,
      reference: 'EL-PKGPUR-DV-01',
      notes: '10x Ufone Weekly packages purchased for Defensive View',
      actorUserId: br1Admin.id,
    }),
    'Purchase Ufone Weekly Qty BR1'
  );

  mustOk(
    loadVendorLedgerMockService.recordPackagePurchase({
      branchId: br2.id,
      vendorId: elVendorNorth.id,
      providerId: provJazz.id,
      packageId: pkgJazzWeekly.id,
      quantity: 10,
      unitCost: 850,
      paidAmount: 8500,
      paymentAccountId: bankBr2.id,
      reference: 'EL-PKGPUR-NR-01',
      notes: '10x Jazz Weekly packages purchased for North',
      actorUserId: br2Admin.id,
    }),
    'Purchase Jazz Weekly Qty BR2'
  );

  // Genuine Operating Expenses in both branches (Admin posted)
  mustOk(
    expenseMockService.createExpense({
      categoryId: expElecCatId,
      amount: 3500,
      paymentAccountId: bankBr1.id,
      payeeVendor: 'K-Electric',
      description: 'Defensive View monthly electricity bill',
      branchId: br1.id,
      branchName: br1.name,
      userId: br1Admin.id,
      userName: br1Admin.fullName,
      userRole: 'ADMIN',
    }),
    'BR1 Electricity Expense'
  );

  mustOk(
    expenseMockService.createExpense({
      categoryId: expElecCatId,
      amount: 2500,
      paymentAccountId: bankBr2.id,
      payeeVendor: 'PTCL Fiber',
      description: 'North branch monthly internet bill',
      branchId: br2.id,
      branchName: br2.name,
      userId: br2Admin.id,
      userName: br2Admin.fullName,
      userRole: 'ADMIN',
    }),
    'BR2 Internet Expense'
  );

  // -------------------------------------------------------------------------
  // 9. ACTIVE DAY SHIFT PER BRANCH + CASHIER OPERATIONAL FLOWS
  // -------------------------------------------------------------------------
  const shfBr1 = mustOk(
    shiftMockService.startShift({
      shiftName: 'Day Shift',
      startTimeLabel: '12:00 AM',
      endTimeLabel: '12:00 PM',
      assignedUserIds: [br1Cashier.id],
      branchId: br1.id,
      branchName: br1.name,
      counterId: ctrBr1.id,
      counterName: 'Counter 1',
      userId: br1Cashier.id,
      userName: br1Cashier.fullName,
      openingCash: tillBr1.currentBalance,
      openingJazzCash: 0,
      openingEasyPaisa: epBr1.currentBalance,
      openingLoadWallet: paymentAccountMockService.getAccountById(loadUfoneBr1.id)!.currentBalance,
      notes: 'Day Shift (12:00 AM - 12:00 PM | 12 hours)',
    }),
    'Start BR1 Day Shift'
  ).shift!;

  const shfBr2 = mustOk(
    shiftMockService.startShift({
      shiftName: 'Day Shift',
      startTimeLabel: '12:00 AM',
      endTimeLabel: '12:00 PM',
      assignedUserIds: [br2Cashier.id],
      branchId: br2.id,
      branchName: br2.name,
      counterId: ctrBr2.id,
      counterName: 'Counter 1',
      userId: br2Cashier.id,
      userName: br2Cashier.fullName,
      openingCash: tillBr2.currentBalance,
      openingJazzCash: jcBr2.currentBalance,
      openingEasyPaisa: 0,
      openingLoadWallet: paymentAccountMockService.getAccountById(loadJazzBr2.id)!.currentBalance,
      notes: 'Day Shift (12:00 AM - 12:00 PM | 12 hours)',
    }),
    'Start BR2 Day Shift'
  ).shift!;

  // BR-001 Sale 1 (Walk-In Cash Sale): 2x Fast USB-C Cable 65W @ Rs 1,500 = Rs 3,000
  salesMockService.postSale(
    {
      branchId: br1.id,
      branchName: br1.name,
      shiftId: shfBr1.id,
      customer: { name: 'Walk-in Customer' },
      items: [
        {
          id: 'qa-dv-s1',
          productId: prodCable.id,
          productName: prodCable.name,
          sku: prodCable.sku,
          quantity: 2,
          unitSalePrice: 1500,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 1000,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 13,
        },
      ],
      payments: [{ paymentAccountId: tillBr1.id, paymentMethod: 'CASH', appliedAmount: 3000 }],
      notes: 'Walk-in cash sale at Counter 1',
    },
    { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES' }
  );

  // BR-001 Sale 2 (Digital + Serialized IMEI Sale): Samsung Galaxy A15 IMEI 101 @ Rs 52,000 via Easypaisa
  salesMockService.postSale(
    {
      branchId: br1.id,
      branchName: br1.name,
      shiftId: shfBr1.id,
      customer: { id: custDef.id, name: custDef.name, mobile: custDef.mobile },
      items: [
        {
          id: 'qa-dv-s2',
          productId: prodPhone.id,
          productName: prodPhone.name,
          sku: prodPhone.sku,
          quantity: 1,
          unitSalePrice: 52000,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: br1PhoneSoldDevice.purchaseCostSnapshot,
          selectedDeviceIds: [br1PhoneSoldDevice.id],
          imeis: [br1PhoneSoldDevice.imei1],
          availableBranchStock: 2,
        },
      ],
      payments: [{ paymentAccountId: epBr1.id, paymentMethod: 'EASYPAISA', appliedAmount: 52000 }],
      notes: 'Digital Easypaisa serialized IMEI handset sale',
    },
    { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES' }
  );

  // BR-001 Sale 3 (Credit/Partial Sale + Later Collection): 2 PowerBanks @ Rs 3,000 = Rs 6,000 (Paid 2,000, Due 4,000 -> Collect 1,500 -> Remaining 2,500)
  const creditSaleBr1 = salesMockService.postSale(
    {
      branchId: br1.id,
      branchName: br1.name,
      shiftId: shfBr1.id,
      customer: { id: custDef.id, name: custDef.name, mobile: custDef.mobile },
      items: [
        {
          id: 'qa-dv-s3',
          productId: prodPowerBank.id,
          productName: prodPowerBank.name,
          sku: prodPowerBank.sku,
          quantity: 2,
          unitSalePrice: 3000,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 2000,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 8,
        },
      ],
      payments: [{ paymentAccountId: tillBr1.id, paymentMethod: 'CASH', appliedAmount: 2000 }],
      notes: 'Partial credit sale leaving customer receivable',
    },
    { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES' }
  );

  salesMockService.collectPayment({
    invoiceId: creditSaleBr1.id,
    appliedAmount: 1500,
    paymentMethod: 'CASH',
    paymentAccountId: tillBr1.id,
    branchId: br1.id,
    shiftId: shfBr1.id,
    actorUser: { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES', assignedBranchId: br1.id },
    notes: 'Partial receivable recovery (Rs 2,500 remains open)',
  });

  // BR-001 Sale 4 (Eligible Sale kept un-voided) + Sale 5 (Voided via Customer Product Return with mandatory narration)
  const eligibleSaleBr1 = salesMockService.postSale(
    {
      branchId: br1.id,
      branchName: br1.name,
      shiftId: shfBr1.id,
      customer: { name: 'Walk-in Customer' },
      items: [
        {
          id: 'qa-dv-s4',
          productId: prodPowerBank.id,
          productName: prodPowerBank.name,
          sku: prodPowerBank.sku,
          quantity: 1,
          unitSalePrice: 3000,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 2000,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 6,
        },
      ],
      payments: [{ paymentAccountId: tillBr1.id, paymentMethod: 'CASH', appliedAmount: 3000 }],
      notes: 'Eligible cash sale ready for manual Void testing',
    },
    { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES' }
  );

  const voidSourceSaleBr1 = salesMockService.postSale(
    {
      branchId: br1.id,
      branchName: br1.name,
      shiftId: shfBr1.id,
      customer: { name: 'Walk-in Customer' },
      items: [
        {
          id: 'qa-dv-s5',
          productId: prodPowerBank.id,
          productName: prodPowerBank.name,
          sku: prodPowerBank.sku,
          quantity: 1,
          unitSalePrice: 3000,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 2000,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 5,
        },
      ],
      payments: [{ paymentAccountId: tillBr1.id, paymentMethod: 'CASH', appliedAmount: 3000 }],
      notes: 'Cash sale returned by customer at Defensive View counter',
    },
    { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES' }
  );

  salesReturnMockService.postVoidSale({
    invoiceId: voidSourceSaleBr1.id,
    items: [
      {
        invoiceLineId: voidSourceSaleBr1.lines[0].id,
        productId: prodPowerBank.id,
        quantity: 1,
        condition: 'RETURN_TO_STOCK',
      },
    ],
    refundMethod: 'CASH',
    refundAccountId: tillBr1.id,
    voidReasonType: 'CUSTOMER_PRODUCT_RETURN',
    reason: 'Customer returned unopened PowerBank in good condition',
    user: { id: br1Cashier.id, fullName: br1Cashier.fullName, role: 'SALES', branchId: br1.id },
  });

  // BR-001 Money Service SEND_MONEY (Principal Rs 10,000, Service Charge Rs 150)
  mustOk(
    moneyServiceMockService.postTransaction({
      transactionType: 'SEND_MONEY',
      providerId: 'Easypaisa',
      providerName: 'Easypaisa',
      sourceAccountId: epBr1.id,
      cashAccountId: tillBr1.id,
      serviceAmount: 10000,
      paidAmount: 10150,
      customerMobile: '0345-5551101',
      destinationReference: '0345-5551101',
      officialReference: 'EP-DV-SEND-001',
      manualFeeOverride: 150,
      branchId: br1.id,
      branchName: br1.name,
      counterId: ctrBr1.id,
      counterName: ctrBr1.name,
      shiftId: shfBr1.id,
      userId: br1Cashier.id,
      userName: br1Cashier.fullName,
      userRole: 'SALES',
    }),
    'BR1 MS Send Money'
  );

  // BR-001 Easy Load Normal Load Sale + Package Sale (Ufone)
  mustOk(
    easyLoadMockService.postTransaction({
      saleType: 'LOAD',
      providerId: provUfone.id,
      providerName: provUfone.name,
      loadAccountId: loadUfoneBr1.id,
      collectionAccountId: tillBr1.id,
      customerMobile: '03331234567',
      faceValue: 500,
      customerCharged: 510,
      paidAmount: 510,
      providerCommissionRate: 0.5,
      officialReference: 'UF-DV-LD-01',
      branchId: br1.id,
      branchName: br1.name,
      counterId: ctrBr1.id,
      counterName: ctrBr1.name,
      shiftId: shfBr1.id,
      userId: br1Cashier.id,
      userName: br1Cashier.fullName,
      userRole: 'SALES',
    }),
    'BR1 Normal Load Sale'
  );

  mustOk(
    easyLoadMockService.postTransaction({
      saleType: 'PACKAGE',
      packageId: pkgUfoneWeekly.id,
      providerId: provUfone.id,
      providerName: provUfone.name,
      loadAccountId: loadUfoneBr1.id,
      collectionAccountId: epBr1.id,
      customerMobile: '03339876543',
      providerCommissionRate: 0.5,
      officialReference: 'UF-DV-PK-01',
      branchId: br1.id,
      branchName: br1.name,
      counterId: ctrBr1.id,
      counterName: ctrBr1.name,
      shiftId: shfBr1.id,
      userId: br1Cashier.id,
      userName: br1Cashier.fullName,
      userRole: 'SALES',
    }),
    'BR1 Package Sale'
  );

  // BR-001 Small Cashier Cash Settlement (Till -> Defensive View Cash Vault: Rs 5,000, Day Shift stays ACTIVE)
  const stlBr1 = mustOk(
    settlementMockService.submitSettlement({
      shiftId: shfBr1.id,
      branchId: br1.id,
      branchName: br1.name,
      userId: br1Cashier.id,
      userName: br1Cashier.fullName,
      userRole: 'SALES',
      sourceAccountId: tillBr1.id,
      recipientSupervisorId: br1Admin.id,
      recipientSupervisorName: br1Admin.fullName,
      submittedAmount: 5000,
      expectedTillAmount: 5000,
      notes: 'Mid-day cash drop to Defensive View Vault',
    }),
    'BR1 Submit Settlement'
  ).settlement!;

  mustOk(
    settlementMockService.acknowledgeSettlement({
      settlementId: stlBr1.id,
      reviewerId: br1Admin.id,
      reviewerName: br1Admin.fullName,
      acceptedAmount: 5000,
      destinationVaultAccountId: vaultBr1.id,
      notes: 'Accepted Rs 5,000 into Defensive View Vault',
    }),
    'BR1 Acknowledge Settlement'
  );

  // -------------------------------------------------------------------------
  // 10. NORTH BRANCH (BR-002) CASHIER FLOWS
  // -------------------------------------------------------------------------
  // BR-002 Sale 1 (Walk-In Cash Sale): 2x Fast USB-C Cable 65W @ Rs 1,500 = Rs 3,000
  salesMockService.postSale(
    {
      branchId: br2.id,
      branchName: br2.name,
      shiftId: shfBr2.id,
      customer: { name: 'Walk-in Customer' },
      items: [
        {
          id: 'qa-nr-s1',
          productId: prodCable.id,
          productName: prodCable.name,
          sku: prodCable.sku,
          quantity: 2,
          unitSalePrice: 1500,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 1000,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 10,
        },
      ],
      payments: [{ paymentAccountId: tillBr2.id, paymentMethod: 'CASH', appliedAmount: 3000 }],
      notes: 'North Walk-in cash sale at Counter 1',
    },
    { id: br2Cashier.id, fullName: br2Cashier.fullName, role: 'SALES' }
  );

  // BR-002 Sale 2 (Serialized IMEI + Partial Credit Sale): Samsung A15 IMEI 201 @ Rs 52,000; Paid Rs 40,000 JazzCash, Due Rs 12,000
  const creditSaleBr2 = salesMockService.postSale(
    {
      branchId: br2.id,
      branchName: br2.name,
      shiftId: shfBr2.id,
      customer: { id: custNorth.id, name: custNorth.name, mobile: custNorth.mobile },
      items: [
        {
          id: 'qa-nr-s2',
          productId: prodPhone.id,
          productName: prodPhone.name,
          sku: prodPhone.sku,
          quantity: 1,
          unitSalePrice: 52000,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: br2PhoneSoldDevice.purchaseCostSnapshot,
          selectedDeviceIds: [br2PhoneSoldDevice.id],
          imeis: [br2PhoneSoldDevice.imei1],
          availableBranchStock: 2,
        },
      ],
      payments: [{ paymentAccountId: jcBr2.id, paymentMethod: 'JAZZCASH', appliedAmount: 40000 }],
      notes: 'North Galaxy A15 partial digital sale (Rs 12,000 receivable)',
    },
    { id: br2Cashier.id, fullName: br2Cashier.fullName, role: 'SALES' }
  );

  // BR-002 Money Service CASH_OUT (Principal Rs 8,000, Service Charge Rs 120)
  mustOk(
    moneyServiceMockService.postTransaction({
      transactionType: 'CASH_OUT',
      providerId: 'JazzCash',
      providerName: 'JazzCash',
      sourceAccountId: jcBr2.id,
      cashAccountId: tillBr2.id,
      serviceAmount: 8000,
      customerMobile: '0300-7788990',
      officialReference: 'JC-NR-CO-001',
      manualFeeOverride: 120,
      branchId: br2.id,
      branchName: br2.name,
      counterId: ctrBr2.id,
      counterName: ctrBr2.name,
      shiftId: shfBr2.id,
      userId: br2Cashier.id,
      userName: br2Cashier.fullName,
      userRole: 'SALES',
    }),
    'BR2 MS Cash Out'
  );

  // BR-002 Easy Load Normal Load Sale + Package Sale (Jazz)
  mustOk(
    easyLoadMockService.postTransaction({
      saleType: 'LOAD',
      providerId: provJazz.id,
      providerName: provJazz.name,
      loadAccountId: loadJazzBr2.id,
      collectionAccountId: tillBr2.id,
      customerMobile: '03005556677',
      faceValue: 500,
      customerCharged: 510,
      paidAmount: 510,
      providerCommissionRate: 0.5,
      officialReference: 'JZ-NR-LD-01',
      branchId: br2.id,
      branchName: br2.name,
      counterId: ctrBr2.id,
      counterName: ctrBr2.name,
      shiftId: shfBr2.id,
      userId: br2Cashier.id,
      userName: br2Cashier.fullName,
      userRole: 'SALES',
    }),
    'BR2 Normal Load Sale'
  );

  mustOk(
    easyLoadMockService.postTransaction({
      saleType: 'PACKAGE',
      packageId: pkgJazzWeekly.id,
      providerId: provJazz.id,
      providerName: provJazz.name,
      loadAccountId: loadJazzBr2.id,
      collectionAccountId: jcBr2.id,
      customerMobile: '03004443322',
      providerCommissionRate: 0.5,
      officialReference: 'JZ-NR-PK-01',
      branchId: br2.id,
      branchName: br2.name,
      counterId: ctrBr2.id,
      counterName: ctrBr2.name,
      shiftId: shfBr2.id,
      userId: br2Cashier.id,
      userName: br2Cashier.fullName,
      userRole: 'SALES',
    }),
    'BR2 Package Sale'
  );

  if (typeof globalThis.localStorage !== 'undefined') {
    globalThis.localStorage.setItem(QA_TEST_DATA_MARKER_KEY, QA_TEST_DATA_VERSION);
  }

  const allUsers = userMockService.getUsers('SUPER_ADMIN');
  const allAccounts = paymentAccountMockService.getAccounts('ALL');
  const allSales = salesMockService.getAllInvoices('ALL');
  const allPurchases = purchaseMockService.getPurchases('ALL');
  const allSupPayments = supplierPaymentMockService.getAllPayments();
  const allPurReturns = purchaseReturnMockService.getAllReturns();
  const allVoids = salesReturnMockService.getAllReturns('ALL');
  const allMs = moneyServiceMockService.getTransactions('ALL');
  const allElPurchases = loadVendorLedgerMockService.getPurchases('ALL');
  const allElVendorPays = loadVendorLedgerMockService.getVendorPayments('ALL');
  const allElTxns = easyLoadMockService.getTransactions('ALL');

  return {
    datasetVersion: QA_TEST_DATA_VERSION,
    branches: branchMockService.getBranches().length,
    users: allUsers.length,
    admins: allUsers.filter((u) => u.role === 'ADMIN').length,
    salesUsers: allUsers.filter((u) => u.role === 'SALES').length,
    counters: counterMockService.getCounters('ALL').length,
    shifts: shiftMockService.getShifts('ALL').length,
    paymentAccounts: allAccounts.length,
    customers: customerMockService.getCustomers().length,
    suppliers: supplierMockService.getSuppliers().length,
    products: productMockService.getProducts().length,
    imeis: inventoryDeviceMockService.getAllDevices().length,
    purchases: allPurchases.length,
    supplierPayments: allSupPayments.length,
    purchaseReturns: allPurReturns.length,
    sales: allSales.length,
    collections: allSales.reduce((s, inv) => s + inv.payments.filter((p) => p.appliedAmount > 0).length, 0),
    voids: allVoids.length,
    moneyServiceTransactions: allMs.length,
    easyLoadProviders: loadProviderMockService.getProviders().length,
    easyLoadWallets: loadAccountMockService.getLoadAccounts('ALL').length,
    easyLoadVendors: loadVendorMockService.getVendors().length,
    easyLoadPurchases: allElPurchases.length,
    easyLoadVendorPayments: allElVendorPays.length,
    easyLoadPackages: loadPackageMockService.getPackages().length,
    easyLoadTransactions: allElTxns.length,
    expenses: expenseMockService.getExpenses('ALL').length,
    stockTransfers: branchStockTransferMockService.getTransfers('ALL').length,
    cashTransfers: interBranchCashTransferMockService.getTransfers('ALL').length,
    settlements: settlementMockService.getSettlements('ALL').length,
    ids: {
      br1Id: br1.id,
      br2Id: br2.id,
      br1AdminId: br1Admin.id,
      br1CashierId: br1Cashier.id,
      br2AdminId: br2Admin.id,
      br2CashierId: br2Cashier.id,
      cableProductId: prodCable.id,
      powerBankProductId: prodPowerBank.id,
      phoneProductId: prodPhone.id,
      soldImeiBr1Id: br1PhoneSoldDevice.id,
      availableImeiBr1Id: br1PhoneAvailDevice.id,
      soldImeiBr2Id: br2PhoneSoldDevice.id,
      availableImeiBr2Id: br2PhoneAvailDevice.id,
      eligibleSaleBr1Id: eligibleSaleBr1.id,
      voidedSaleBr1Id: voidSourceSaleBr1.id,
      creditSaleBr1Id: creditSaleBr1.id,
      creditSaleBr2Id: creditSaleBr2.id,
      supDefId: supDef.id,
      supNorthId: supNorth.id,
      custDefId: custDef.id,
      custNorthId: custNorth.id,
      provUfoneId: provUfone.id,
      provJazzId: provJazz.id,
      elVendorDefId: elVendorDef.id,
      elVendorNorthId: elVendorNorth.id,
      pkgUfoneWeeklyId: pkgUfoneWeekly.id,
      pkgJazzWeeklyId: pkgJazzWeekly.id,
      stockTransferId: stockTrf.id,
      cashTransferId: cashTrf.id,
      settlementId: stlBr1.id,
    },
  };
}

/**
 * Safe one-time / self-healing startup trigger.
 * - Executes ONLY when QA mode is enabled.
 * - Verifies actual sentinel records via isQaTestDataV2Present() (never trusts marker alone).
 * - Repairs/seeds if marker or sentinels are missing; preserves user edits otherwise.
 */
export function ensureQaTestDataV2Seeded(forceEnable?: boolean): QaTestDataV2Summary | null {
  const enabled = forceEnable ?? isQaTestDataEnabled();
  if (!enabled) return null;
  if (typeof globalThis.localStorage === 'undefined') return null;

  if (isQaTestDataV2Present()) {
    return null;
  }

  return seedQaTestDataV2();
}

/**
 * Explicitly clears QA_TEST_DATA_V2 state and restores clean Super-Admin-only empty runtime.
 */
export function clearQaTestDataV2(): void {
  if (typeof globalThis.localStorage !== 'undefined') {
    const ls = globalThis.localStorage;
    const toRemove: string[] = [];
    for (let i = 0; i < ls.length; i += 1) {
      const k = ls.key(i);
      if (k && k.startsWith('lc_')) toRemove.push(k);
    }
    toRemove.forEach((k) => ls.removeItem(k));
    ls.setItem(STORAGE_KEYS.APP_DATA_VERSION, APP_DATA_VERSION);
  }
  resetAllDomainStoresClean();
}
