/**
 * Deterministic Two-Branch Seeded Testing Environment (TEST_APK_DATASET_V1)
 * Laghari Communication Management System
 *
 * Isolates realistic multi-branch operational test seeding strictly from clean production boots.
 * - Executes ONLY once per installation when ENABLE_TEST_APK_SEED is true.
 * - All operational entries flow exclusively through canonical domain services.
 * - Subsequent app restarts preserve persisted mobile test changes without re-seeding.
 */

import { STORAGE_KEYS } from '../../constants/config';
import {
  APP_DATA_VERSION,
  ensureCleanAppDataMigration,
} from '../../services/storage/appDataPersistence';

export const TEST_APK_DATASET_VERSION = 'TEST_APK_DATASET_V1';
const TEST_DATASET_MARKER_KEY = 'lc_test_apk_dataset_version';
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

export interface TestApkSeedSummary {
  datasetVersion: string;
  branches: number;
  admins: number;
  salesUsers: number;
  shifts: number;
  customers: number;
  suppliers: number;
  products: number;
  imeis: number;
  purchases: number;
  sales: number;
  collections: number;
  returns: number;
  reversals: number;
  expenses: number;
  moneyServices: number;
  easyLoadTransactions: number;
  settlements: number;
  cashTransfers: number;
  stockTransfers: number;
  ids: {
    fifoProductId: string;
    accessoryProductId: string;
    newPhoneProductId: string;
    usedPhoneProductId: string;
    soldImei46kDeviceId: string;
    returnedImeiDeviceId: string;
    creditSaleCustomerAId: string;
    outstandingInvoiceBId: string;
    reversedInvoiceId: string;
    reversedRequestId: string;
    supplier1Id: string;
    supplier2Id: string;
    partialSettlementId: string;
    inTransitCashTransferId: string;
  };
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
    throw new Error(`Seed step failed [${label}]: ${res.error || 'Unknown error'}`);
  }
  return res;
}

/**
 * Clears storage cleanly once and executes full deterministic two-branch operational flows
 * through canonical services so all accounts, ledgers, subledgers, FIFO/IMEIs, and reports reconcile.
 */
export function seedTestApkDatasetV1(): TestApkSeedSummary {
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
    address: 'Saddar Mobile Market, Karachi',
    receiptFooter: 'Thank you for shopping with Laghari Communication!',
  });

  // -------------------------------------------------------------------------
  // 1. EXACTLY 2 ACTIVE BRANCHES
  // -------------------------------------------------------------------------
  const br1 = mustOk(
    branchMockService.addBranch({
      name: 'Main Branch',
      code: 'MAIN',
      phone: '021-35551001',
      address: 'Shop #14, Regal Mobile Market, Saddar',
      city: 'Karachi',
      status: 'ACTIVE',
      defaultCounterName: 'Main Counter',
    }),
    'Add BR-001'
  ).branch!;

  const br2 = mustOk(
    branchMockService.addBranch({
      name: 'North Plaza Branch',
      code: 'NRTH',
      phone: '021-36662002',
      address: 'Suite #7, North Nazimabad Mobile Plaza',
      city: 'Karachi',
      status: 'ACTIVE',
      defaultCounterName: 'North Counter',
    }),
    'Add BR-002'
  ).branch!;

  const branchMap: Record<string, string> = {
    [br1.id]: br1.name,
    [br2.id]: br2.name,
  };

  // -------------------------------------------------------------------------
  // 2. CANONICAL USERS (1 Super Admin + 2 Branch Admins + 4 Shift Cashiers)
  // -------------------------------------------------------------------------
  const superAdmin = PROTECTED_SUPER_ADMIN_TEST_USER;
  const saActor = { id: superAdmin.id, fullName: superAdmin.fullName, role: 'SUPER_ADMIN' as const };

  const br1Admin = mustOk(
    userMockService.addUser(
      {
        fullName: 'Bilal Ahmed',
        username: 'mainadmin@laghari.test',
        email: 'mainadmin@laghari.test',
        password: 'admin@123',
        phone: '0300-2000101',
        role: 'ADMIN',
        assignedBranchId: br1.id,
        shiftSchedule: 'FULL_DAY',
        shiftHoursLabel: '09:00 - 23:00',
      },
      branchMap,
      saActor
    ),
    'Create BR-001 Admin'
  ).user!;

  const br2Admin = mustOk(
    userMockService.addUser(
      {
        fullName: 'Kamran Siddiqui',
        username: 'northadmin@laghari.test',
        email: 'northadmin@laghari.test',
        password: 'admin@123',
        phone: '0300-2000201',
        role: 'ADMIN',
        assignedBranchId: br2.id,
        shiftSchedule: 'FULL_DAY',
        shiftHoursLabel: '09:00 - 23:00',
      },
      branchMap,
      saActor
    ),
    'Create BR-002 Admin'
  ).user!;

  const br1Morning = mustOk(
    userMockService.addUser(
      {
        fullName: 'Main Morning Cashier',
        username: 'main.morning@laghari.test',
        email: 'main.morning@laghari.test',
        password: 'sales@123',
        phone: '0300-2100101',
        role: 'SALES',
        assignedBranchId: br1.id,
        shiftSchedule: 'MORNING',
        shiftHoursLabel: '09:00 - 17:00',
      },
      branchMap,
      { id: br1Admin.id, role: 'ADMIN', assignedBranchId: br1.id }
    ),
    'Create BR-001 Morning Cashier'
  ).user!;

  const br1Evening = mustOk(
    userMockService.addUser(
      {
        fullName: 'Main Evening Cashier',
        username: 'main.evening@laghari.test',
        email: 'main.evening@laghari.test',
        password: 'sales@123',
        phone: '0300-2100102',
        role: 'SALES',
        assignedBranchId: br1.id,
        shiftSchedule: 'EVENING',
        shiftHoursLabel: '17:00 - 23:00',
      },
      branchMap,
      { id: br1Admin.id, role: 'ADMIN', assignedBranchId: br1.id }
    ),
    'Create BR-001 Evening Cashier'
  ).user!;

  const br2Morning = mustOk(
    userMockService.addUser(
      {
        fullName: 'North Morning Cashier',
        username: 'north.morning@laghari.test',
        email: 'north.morning@laghari.test',
        password: 'sales@123',
        phone: '0300-2200201',
        role: 'SALES',
        assignedBranchId: br2.id,
        shiftSchedule: 'MORNING',
        shiftHoursLabel: '09:00 - 17:00',
      },
      branchMap,
      { id: br2Admin.id, role: 'ADMIN', assignedBranchId: br2.id }
    ),
    'Create BR-002 Morning Cashier'
  ).user!;

  const br2Evening = mustOk(
    userMockService.addUser(
      {
        fullName: 'North Evening Cashier',
        username: 'north.evening@laghari.test',
        email: 'north.evening@laghari.test',
        password: 'sales@123',
        phone: '0300-2200202',
        role: 'SALES',
        assignedBranchId: br2.id,
        shiftSchedule: 'EVENING',
        shiftHoursLabel: '17:00 - 23:00',
      },
      branchMap,
      { id: br2Admin.id, role: 'ADMIN', assignedBranchId: br2.id }
    ),
    'Create BR-002 Evening Cashier'
  ).user!;

  // -------------------------------------------------------------------------
  // 3. COUNTERS & PAYMENT ACCOUNTS (+ SHARED BANK ALLOCATION SLICES)
  // -------------------------------------------------------------------------
  const ctrBr1M = mustOk(
    counterMockService.addCounter(
      { name: 'Main Morning Counter', code: 'M-AM', branchId: br1.id, status: 'ACTIVE' },
      branchMap
    ),
    'BR1 Morning Counter'
  ).counter!;
  const ctrBr1E = mustOk(
    counterMockService.addCounter(
      { name: 'Main Evening Counter', code: 'M-PM', branchId: br1.id, status: 'ACTIVE' },
      branchMap
    ),
    'BR1 Evening Counter'
  ).counter!;
  const ctrBr2M = mustOk(
    counterMockService.addCounter(
      { name: 'North Morning Counter', code: 'N-AM', branchId: br2.id, status: 'ACTIVE' },
      branchMap
    ),
    'BR2 Morning Counter'
  ).counter!;
  const ctrBr2E = mustOk(
    counterMockService.addCounter(
      { name: 'North Evening Counter', code: 'N-PM', branchId: br2.id, status: 'ACTIVE' },
      branchMap
    ),
    'BR2 Evening Counter'
  ).counter!;

  const vaultBr1 = mustOk(
    paymentAccountMockService.addAccount(
      {
        name: 'Management Safe â€” Main',
        type: 'PHYSICAL_CASH',
        custodyTier: 'MANAGEMENT_SAFE',
        custodianUserId: br1Admin.id,
        isManagementVault: true,
        provider: 'Cash Vault',
        accountNumber: 'VAULT-BR1',
        branchId: br1.id,
        openingBalance: 200000,
        status: 'ACTIVE',
        assignedUserIds: [superAdmin.id, br1Admin.id],
      },
      branchMap,
      { id: br1Admin.id, fullName: br1Admin.fullName }
    ),
    'Vault BR1'
  ).account!;

  const tillBr1Morning = mustOk(
    paymentAccountMockService.addAccount(
      {
        name: 'Main Morning Cash Till',
        type: 'PHYSICAL_CASH',
        custodyTier: 'SALES_CUSTODY',
        custodianUserId: br1Morning.id,
        provider: 'Counter Cash',
        accountNumber: 'TILL-BR1-AM',
        branchId: br1.id,
        openingBalance: 15000,
        status: 'ACTIVE',
        assignedUserIds: [br1Morning.id, br1Admin.id, superAdmin.id],
      },
      branchMap,
      { id: br1Admin.id, fullName: br1Admin.fullName }
    ),
    'Morning Till BR1'
  ).account!;

  const tillBr1Evening = mustOk(
    paymentAccountMockService.addAccount(
      {
        name: 'Main Evening Cash Till',
        type: 'PHYSICAL_CASH',
        custodyTier: 'SALES_CUSTODY',
        custodianUserId: br1Evening.id,
        provider: 'Counter Cash',
        accountNumber: 'TILL-BR1-PM',
        branchId: br1.id,
        openingBalance: 12000,
        status: 'ACTIVE',
        assignedUserIds: [br1Evening.id, br1Admin.id, superAdmin.id],
      },
      branchMap,
      { id: br1Admin.id, fullName: br1Admin.fullName }
    ),
    'Evening Till BR1'
  ).account!;

  const jcBr1 = mustOk(
    paymentAccountMockService.addAccount(
      {
        name: 'JazzCash Main Counter',
        type: 'JAZZCASH',
        provider: 'JazzCash',
        accountNumber: '0300-7711001',
        branchId: br1.id,
        openingBalance: 80000,
        status: 'ACTIVE',
        assignedUserIds: [br1Morning.id, br1Evening.id, br1Admin.id, superAdmin.id],
      },
      branchMap,
      { id: br1Admin.id, fullName: br1Admin.fullName }
    ),
    'JazzCash BR1'
  ).account!;

  const epBr1 = mustOk(
    paymentAccountMockService.addAccount(
      {
        name: 'Easypaisa Main Counter',
        type: 'EASYPAISA',
        provider: 'Easypaisa',
        accountNumber: '0345-7711002',
        branchId: br1.id,
        openingBalance: 60000,
        status: 'ACTIVE',
        assignedUserIds: [br1Morning.id, br1Evening.id, br1Admin.id, superAdmin.id],
      },
      branchMap,
      { id: br1Admin.id, fullName: br1Admin.fullName }
    ),
    'Easypaisa BR1'
  ).account!;

  const vaultBr2 = mustOk(
    paymentAccountMockService.addAccount(
      {
        name: 'Management Safe â€” North',
        type: 'PHYSICAL_CASH',
        custodyTier: 'MANAGEMENT_SAFE',
        custodianUserId: br2Admin.id,
        isManagementVault: true,
        provider: 'Cash Vault',
        accountNumber: 'VAULT-BR2',
        branchId: br2.id,
        openingBalance: 150000,
        status: 'ACTIVE',
        assignedUserIds: [superAdmin.id, br2Admin.id],
      },
      branchMap,
      { id: br2Admin.id, fullName: br2Admin.fullName }
    ),
    'Vault BR2'
  ).account!;

  const tillBr2Morning = mustOk(
    paymentAccountMockService.addAccount(
      {
        name: 'North Morning Cash Till',
        type: 'PHYSICAL_CASH',
        custodyTier: 'SALES_CUSTODY',
        custodianUserId: br2Morning.id,
        provider: 'Counter Cash',
        accountNumber: 'TILL-BR2-AM',
        branchId: br2.id,
        openingBalance: 18000,
        status: 'ACTIVE',
        assignedUserIds: [br2Morning.id, br2Admin.id, superAdmin.id],
      },
      branchMap,
      { id: br2Admin.id, fullName: br2Admin.fullName }
    ),
    'Morning Till BR2'
  ).account!;

  const tillBr2Evening = mustOk(
    paymentAccountMockService.addAccount(
      {
        name: 'North Evening Cash Till',
        type: 'PHYSICAL_CASH',
        custodyTier: 'SALES_CUSTODY',
        custodianUserId: br2Evening.id,
        provider: 'Counter Cash',
        accountNumber: 'TILL-BR2-PM',
        branchId: br2.id,
        openingBalance: 10000,
        status: 'ACTIVE',
        assignedUserIds: [br2Evening.id, br2Admin.id, superAdmin.id],
      },
      branchMap,
      { id: br2Admin.id, fullName: br2Admin.fullName }
    ),
    'Evening Till BR2'
  ).account!;

  const jcBr2 = mustOk(
    paymentAccountMockService.addAccount(
      {
        name: 'JazzCash North Counter',
        type: 'JAZZCASH',
        provider: 'JazzCash',
        accountNumber: '0300-8822001',
        branchId: br2.id,
        openingBalance: 55000,
        status: 'ACTIVE',
        assignedUserIds: [br2Morning.id, br2Evening.id, br2Admin.id, superAdmin.id],
      },
      branchMap,
      { id: br2Admin.id, fullName: br2Admin.fullName }
    ),
    'JazzCash BR2'
  ).account!;

  const epBr2 = mustOk(
    paymentAccountMockService.addAccount(
      {
        name: 'Easypaisa North Counter',
        type: 'EASYPAISA',
        provider: 'Easypaisa',
        accountNumber: '0345-8822002',
        branchId: br2.id,
        openingBalance: 50000,
        status: 'ACTIVE',
        assignedUserIds: [br2Morning.id, br2Evening.id, br2Admin.id, superAdmin.id],
      },
      branchMap,
      { id: br2Admin.id, fullName: br2Admin.fullName }
    ),
    'Easypaisa BR2'
  ).account!;

  const sharedBankRes = mustOk(
    paymentAccountMockService.createSharedAccount(
      {
        name: 'Meezan Bank Business',
        type: 'BANK',
        provider: 'Meezan Bank',
        accountNumber: '0101-88990011',
        branchAllocations: [
          {
            branchId: br1.id,
            branchName: br1.name,
            openingBalance: 250000,
            assignedUserIds: [superAdmin.id, br1Admin.id, br1Morning.id, br1Evening.id],
          },
          {
            branchId: br2.id,
            branchName: br2.name,
            openingBalance: 200000,
            assignedUserIds: [superAdmin.id, br2Admin.id, br2Morning.id, br2Evening.id],
          },
        ],
      },
      saActor
    ),
    'Create Shared Meezan Bank'
  );
  const bankBr1Id = sharedBankRes.allocations!.find((a) => a.branchId === br1.id)!.accountId;
  const bankBr2Id = sharedBankRes.allocations!.find((a) => a.branchId === br2.id)!.accountId;

  // -------------------------------------------------------------------------
  // 4. REFERENCE MASTERS, SUPPLIERS, CUSTOMERS & PRODUCTS
  // -------------------------------------------------------------------------
  const categories = productCategoryMockService.getCategories();
  const catPhoneId = categories.find((c) => c.name.toLowerCase().includes('phone'))?.id ||
    productCategoryMockService.addCategory('Smartphones', 'New & Used Mobile Devices').id;
  const catAccId = categories.find((c) => c.name.toLowerCase().includes('accessor'))?.id ||
    productCategoryMockService.addCategory('Accessories', 'Chargers, Cables & Power Banks').id;

  const brands = brandMockService.getBrands();
  const brdSamsungId = brands.find((b) => b.name.toLowerCase() === 'samsung')?.id ||
    brandMockService.addBrand('Samsung').id;
  const brdAppleId = brands.find((b) => b.name.toLowerCase() === 'apple')?.id ||
    brandMockService.addBrand('Apple').id;
  const brdGenericId = brands.find((b) => b.name.toLowerCase().includes('generic') || b.name.toLowerCase().includes('anker'))?.id ||
    brandMockService.addBrand('Anker').id;

  const unitPieceId = unitMockService.getUnits()[0]?.id ||
    unitMockService.addUnit('Piece', 'Pcs').id;

  const expCats = expenseCategoryMockService.getCategories();
  const expElecCatId = expCats.find((e) => e.name.toLowerCase().includes('util'))?.id ||
    expenseCategoryMockService.addCategory({ name: 'Electricity & Utilities', description: 'Shop electricity & internet', approvalThreshold: 25000 }).id;
  const expShopCatId = expCats.find((e) => e.name.toLowerCase().includes('shop') || e.name.toLowerCase().includes('office'))?.id ||
    expenseCategoryMockService.addCategory({ name: 'Shop Expense', description: 'Daily branch counter upkeep', approvalThreshold: 15000 }).id;
  const expTransCatId = expCats.find((e) => e.name.toLowerCase().includes('transport') || e.name.toLowerCase().includes('misc'))?.id ||
    expenseCategoryMockService.addCategory({ name: 'Transport & Misc', description: 'Local dispatch & delivery fares', approvalThreshold: 10000 }).id;

  const sup1 = supplierMockService.addSupplier({
    supplierCode: 'SUP-001',
    name: 'City Telecom Distributors',
    phone: '0300-5001122',
    city: 'Karachi',
    address: 'Hall Road Telecom Block',
    contactPerson: 'Haji Imran',
    openingBalance: 0,
    openingBalanceType: 'NONE',
    status: 'ACTIVE',
  });

  const sup2 = supplierMockService.addSupplier({
    supplierCode: 'SUP-002',
    name: 'National Mobile Traders',
    phone: '0321-5003344',
    city: 'Lahore',
    address: 'Hafeez Center Plaza',
    contactPerson: 'Sajid Mehmood',
    openingBalance: 0,
    openingBalanceType: 'NONE',
    status: 'ACTIVE',
  });

  const custA = customerMockService.addCustomer(
    { name: 'Customer A (Tariq Enterprises)', mobile: '0301-9001101', address: 'Saddar, Karachi', status: 'ACTIVE' },
    br1Admin.fullName
  );
  const custB = customerMockService.addCustomer(
    { name: 'Customer B (Usman Mobile Hub)', mobile: '0312-9002202', address: 'North Nazimabad, Karachi', status: 'ACTIVE' },
    br2Admin.fullName
  );

  // -------------------------------------------------------------------------
  // 5. PRODUCTS & CANONICAL STOCK ACQUISITION (Opening Stock + Purchases)
  // -------------------------------------------------------------------------
  // 5A. FIFO Proof Accessory: Opening 10 @ Rs 1,000 in BR-001
  const fifoCreate = inventoryOnboardingService.createProductWithOpeningStock({
    name: 'Fast USB-C Cable 65W',
    sku: 'ACC-CABLE-65W',
    barcode: '896400100001',
    productType: 'ACCESSORY',
    categoryId: catAccId,
    brandId: brdGenericId,
    unitId: unitPieceId,
    defaultPurchaseCost: 1000,
    defaultSalePrice: 1500,
    reorderLevel: 10,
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
  const prodFifo = fifoCreate.product;

  // Low-stock opening in BR-002 (3 units @ Rs 1,000, reorderLevel 10 -> triggers Low Stock Alert cleanly)
  stockMovementMockService.postMovement({
    productId: prodFifo.id,
    branchId: br2.id,
    movementType: 'OPENING_STOCK_IN',
    quantity: 3,
    unitCostSnapshot: 1000,
    totalCostSnapshot: 3000,
    salePriceSnapshot: 1500,
    sourceType: 'OPENING_STOCK',
    sourceReference: 'OPEN-BR2-CABLE',
    userId: br2Admin.id,
    notes: 'BR-002 opening cable stock',
  });

  // 5B. Accessory #2 (non-serialized PowerBank, 0 opening -> acquired via Partial Purchase & Cash Purchase)
  const prodPower = productMockService.addProduct({
    name: 'Fast PowerBank 10000mAh',
    sku: 'ACC-PWR-10K',
    barcode: '896400100002',
    productType: 'ACCESSORY',
    categoryId: catAccId,
    brandId: brdGenericId,
    unitId: unitPieceId,
    defaultPurchaseCost: 2500,
    defaultSalePrice: 3500,
    reorderLevel: 4,
    imeiTracking: false,
    serialTracking: false,
    status: 'ACTIVE',
    createdBy: br1Admin.id,
    updatedBy: br1Admin.id,
  });

  // 5C. Serialized New Phone (acquired via Credit & Cash Purchases with distinct IMEI costs)
  const prodNewPhone = productMockService.addProduct({
    name: 'Samsung Galaxy A15',
    sku: 'PHN-SAM-A15',
    barcode: '896400200001',
    productType: 'NEW_PHONE',
    categoryId: catPhoneId,
    brandId: brdSamsungId,
    unitId: unitPieceId,
    defaultPurchaseCost: 45000,
    defaultSalePrice: 52000,
    reorderLevel: 2,
    imeiTracking: true,
    serialTracking: true,
    status: 'ACTIVE',
    createdBy: br1Admin.id,
    updatedBy: br1Admin.id,
  });

  // 5D. Serialized Used Phone (acquired via Opening Stock in BR-001)
  const usedCreate = inventoryOnboardingService.createProductWithOpeningStock({
    name: 'iPhone 13 (Used Grade A)',
    sku: 'PHN-USED-IP13',
    barcode: '896400300001',
    productType: 'USED_PHONE',
    categoryId: catPhoneId,
    brandId: brdAppleId,
    unitId: unitPieceId,
    defaultPurchaseCost: 115000,
    defaultSalePrice: 135000,
    reorderLevel: 1,
    imeiTracking: true,
    serialTracking: false,
    branchId: br1.id,
    openingQuantity: 2,
    openingUnitCost: 115000,
    devices: [
      { imei1: '358902000000301', condition: 'USED', grade: 'Grade A', unitCost: 115000 },
      { imei1: '358902000000302', condition: 'USED', grade: 'Grade A', unitCost: 118000 },
    ],
    actorUserId: br1Admin.id,
    actorName: br1Admin.fullName,
    actorRole: 'ADMIN',
    actorAssignedBranchId: br1.id,
    openingNotes: 'Used Grade A opening stock',
  });
  const prodUsedPhone = usedCreate.product;
  const usedPhoneReturnedDeviceId = inventoryDeviceMockService.getDeviceByImei('358902000000301')!.id;

  // Purchase 1 (Cash Purchase in BR-001): FIFO Batch #2 -> 10 units @ Rs 1,200 = Rs 12,000
  purchaseMockService.postPurchase(
    {
      supplierId: sup1.id,
      supplierInvoiceNo: 'SUP1-CASH-001',
      branchId: br1.id,
      paymentMode: 'CASH',
      paidAmount: 12000,
      paymentAccountId: vaultBr1.id,
      items: [
        {
          id: 'pl-fifo-2',
          productId: prodFifo.id,
          productName: prodFifo.name,
          sku: prodFifo.sku,
          quantity: 10,
          unitCost: 1200,
          lineTotal: 12000,
        },
      ],
      notes: 'FIFO batch #2: 10 units @ Rs 1,200',
    },
    { id: br1Admin.id, fullName: br1Admin.fullName, role: 'ADMIN' }
  );

  // Purchase 2 (Partial Purchase in BR-001 from Supplier 2): 10 PowerBanks @ Rs 2,500 = Rs 25,000 (Paid Rs 10,000, Payable Rs 15,000)
  const purPowerBr1 = purchaseMockService.postPurchase(
    {
      supplierId: sup2.id,
      supplierInvoiceNo: 'SUP2-PART-002',
      branchId: br1.id,
      paymentMode: 'PARTIAL',
      paidAmount: 10000,
      paymentAccountId: bankBr1Id,
      items: [
        {
          id: 'pl-pwr-1',
          productId: prodPower.id,
          productName: prodPower.name,
          sku: prodPower.sku,
          quantity: 10,
          unitCost: 2500,
          lineTotal: 25000,
        },
      ],
      notes: 'Partial purchase Rs 10,000 paid, Rs 15,000 credit',
    },
    { id: br1Admin.id, fullName: br1Admin.fullName, role: 'ADMIN' }
  );

  // Purchase 3 (Credit Purchase in BR-001 from Supplier 1): 2 Galaxy A15 with DISTINCT costs Rs 44,000 & Rs 46,000 (= Rs 90,000 credit)
  const purPhonesBr1 = purchaseMockService.postPurchase(
    {
      supplierId: sup1.id,
      supplierInvoiceNo: 'SUP1-CRED-003',
      branchId: br1.id,
      paymentMode: 'CREDIT',
      paidAmount: 0,
      items: [
        {
          id: 'pl-a15-br1',
          productId: prodNewPhone.id,
          productName: prodNewPhone.name,
          sku: prodNewPhone.sku,
          quantity: 2,
          unitCost: 45000,
          lineTotal: 90000,
          devices: [
            { imei1: '358901000000101', serialNumber: 'SN-A15-101', condition: 'NEW', unitCost: 44000, intendedSalePrice: 52000 },
            { imei1: '358901000000102', serialNumber: 'SN-A15-102', condition: 'NEW', unitCost: 46000, intendedSalePrice: 52000 },
          ],
        },
      ],
      notes: 'Credit purchase of 2 Galaxy A15 handsets',
    },
    { id: br1Admin.id, fullName: br1Admin.fullName, role: 'ADMIN' }
  );
  const a15Device102 = inventoryDeviceMockService.getDeviceByImei('358901000000102')!;

  // Purchase 4 (Online Bank Purchase in BR-002 from Supplier 2): 2 Galaxy A15 + 6 PowerBanks
  purchaseMockService.postPurchase(
    {
      supplierId: sup2.id,
      supplierInvoiceNo: 'SUP2-NRTH-004',
      branchId: br2.id,
      paymentMode: 'ONLINE',
      paidAmount: 105000,
      paymentAccountId: bankBr2Id,
      items: [
        {
          id: 'pl-a15-br2',
          productId: prodNewPhone.id,
          productName: prodNewPhone.name,
          sku: prodNewPhone.sku,
          quantity: 2,
          unitCost: 45000,
          lineTotal: 90000,
          devices: [
            { imei1: '358901000000201', serialNumber: 'SN-A15-201', condition: 'NEW', unitCost: 45000, intendedSalePrice: 52000 },
            { imei1: '358901000000202', serialNumber: 'SN-A15-202', condition: 'NEW', unitCost: 45000, intendedSalePrice: 52000 },
          ],
        },
        {
          id: 'pl-pwr-br2',
          productId: prodPower.id,
          productName: prodPower.name,
          sku: prodPower.sku,
          quantity: 6,
          unitCost: 2500,
          lineTotal: 15000,
        },
      ],
      notes: 'BR-002 initial handset & powerbank replenishment',
    },
    { id: br2Admin.id, fullName: br2Admin.fullName, role: 'ADMIN' }
  );
  const a15Device201 = inventoryDeviceMockService.getDeviceByImei('358901000000201')!;

  // Supplier Payment (Supplier 1: Pay Rs 30,000 from BR-001 Bank against Rs 90,000 payable -> Rs 60,000 remaining payable)
  supplierPaymentMockService.postPayment(
    {
      supplierId: sup1.id,
      amount: 30000,
      paymentAccountId: bankBr1Id,
      branchId: br1.id,
      reference: `PAY-${purPhonesBr1.purchaseNo}`,
      notes: 'Partial installment paid to City Telecom Distributors',
    },
    { id: br1Admin.id, fullName: br1Admin.fullName, role: 'ADMIN' }
  );

  // Purchase Return (Return 2 PowerBanks @ Rs 2,500 = Rs 5,000 to Supplier 2 in BR-001 -> Payable drops Rs 15,000 -> Rs 10,000)
  purchaseReturnMockService.postReturn(
    {
      purchaseId: purPowerBr1.id,
      resolutionMode: 'SUPPLIER_CREDIT',
      items: [
        {
          purchaseLineId: 'pl-pwr-1',
          productId: prodPower.id,
          quantity: 2,
          unitCost: 2500,
        },
      ],
      reason: 'Packaging damaged in transit â€” Supplier Credit Note',
    },
    { id: br1Admin.id, fullName: br1Admin.fullName, role: 'ADMIN' }
  );

  // Supplier 2 Advance scenario: Pay Rs 12,000 (Rs 10,000 payable cleared + Rs 2,000 Supplier Advance created)
  supplierPaymentMockService.postPayment(
    {
      supplierId: sup2.id,
      amount: 12000,
      paymentAccountId: bankBr1Id,
      branchId: br1.id,
      allowAdvance: true,
      reference: 'SUP2-ADV-PAY',
      notes: 'Clears Rs 10,000 payable and leaves Rs 2,000 advance credit for next order',
    },
    { id: br1Admin.id, fullName: br1Admin.fullName, role: 'ADMIN' }
  );

  // Damage / Loss Write-off in BR-002 (1 PowerBank @ Rs 2,500)
  stockMovementMockService.postMovement({
    productId: prodPower.id,
    branchId: br2.id,
    movementType: 'DAMAGE_OUT',
    quantity: 1,
    unitCostSnapshot: 2500,
    totalCostSnapshot: 2500,
    sourceType: 'DAMAGE',
    sourceReference: 'DMG-BR2-001',
    userId: br2Admin.id,
    notes: 'Water damaged outer box during shelf display in BR-002',
  });

  // Inter-Branch Stock Transfer (BR-001 -> BR-002: 2 PowerBanks @ Rs 2,500 = Rs 5,000)
  const stockTrf = branchStockTransferMockService.createTransfer(
    br1.id,
    br2.id,
    [{ productId: prodPower.id, quantity: 2 }],
    br1Admin.fullName,
    'Rebalance Fast PowerBank stock to North Plaza Branch'
  );
  branchStockTransferMockService.dispatchTransfer(stockTrf.id, br1Admin.id);
  branchStockTransferMockService.receiveTransfer(
    stockTrf.id,
    [{ productId: prodPower.id, receivedQuantity: 2 }],
    br2Admin.id
  );

  // -------------------------------------------------------------------------
  // 6. EASY LOAD SETUP & CANONICAL WORKFLOWS (4 Providers, Vendors, Packages)
  // -------------------------------------------------------------------------
  const provJazz = mustOk(
    loadProviderMockService.createProvider(
      { name: 'Jazz', providerCode: 'JAZZ', prefixRegex: '^030', defaultCommissionRate: 0.5 },
      { actorUserId: superAdmin.id, actorRole: 'SUPER_ADMIN' }
    ),
    'Create Provider Jazz'
  ).provider!;
  const provZong = mustOk(
    loadProviderMockService.createProvider(
      { name: 'Zong', providerCode: 'ZONG', prefixRegex: '^031', defaultCommissionRate: 0.5 },
      { actorUserId: superAdmin.id, actorRole: 'SUPER_ADMIN' }
    ),
    'Create Provider Zong'
  ).provider!;
  const provUfone = mustOk(
    loadProviderMockService.createProvider(
      { name: 'Ufone', providerCode: 'UFONE', prefixRegex: '^033', defaultCommissionRate: 0.5 },
      { actorUserId: superAdmin.id, actorRole: 'SUPER_ADMIN' }
    ),
    'Create Provider Ufone'
  ).provider!;
  const provTelenor = mustOk(
    loadProviderMockService.createProvider(
      { name: 'Telenor', providerCode: 'TELENOR', prefixRegex: '^034', defaultCommissionRate: 0.5 },
      { actorUserId: superAdmin.id, actorRole: 'SUPER_ADMIN' }
    ),
    'Create Provider Telenor'
  ).provider!;

  const br1StaffIds = [superAdmin.id, br1Admin.id, br1Morning.id, br1Evening.id];
  const br2StaffIds = [superAdmin.id, br2Admin.id, br2Morning.id, br2Evening.id];

  const loadJazzBr1 = mustOk(
    loadAccountMockService.ensureBranchLoadWallet(provJazz.id, br1.id, br1StaffIds),
    'Jazz Load Wallet BR1'
  ).loadAccount!;
  mustOk(loadAccountMockService.ensureBranchLoadWallet(provZong.id, br1.id, br1StaffIds), 'Zong Load Wallet BR1');
  mustOk(loadAccountMockService.ensureBranchLoadWallet(provUfone.id, br1.id, br1StaffIds), 'Ufone Load Wallet BR1');
  const loadTelenorBr2 = mustOk(
    loadAccountMockService.ensureBranchLoadWallet(provTelenor.id, br2.id, br2StaffIds),
    'Telenor Load Wallet BR2'
  ).loadAccount!;
  mustOk(loadAccountMockService.ensureBranchLoadWallet(provZong.id, br2.id, br2StaffIds), 'Zong Load Wallet BR2');

  const pkgJazzWeekly = mustOk(
    loadPackageMockService.createPackage(
      {
        providerId: provJazz.id,
        packageName: 'Jazz Weekly Super Plus',
        packageType: 'HYBRID',
        faceValue: 1200,
        defaultSellingPrice: 1250,
        validityLabel: '7 Days',
      },
      { actorUserId: superAdmin.id, actorRole: 'SUPER_ADMIN' }
    ),
    'Jazz Package'
  ).loadPackage!;

  const pkgTelenorMonthly = mustOk(
    loadPackageMockService.createPackage(
      {
        providerId: provTelenor.id,
        packageName: 'Telenor EasyCard 1000',
        packageType: 'HYBRID',
        faceValue: 1000,
        defaultSellingPrice: 1030,
        validityLabel: '30 Days',
      },
      { actorUserId: superAdmin.id, actorRole: 'SUPER_ADMIN' }
    ),
    'Telenor Package'
  ).loadPackage!;

  const elVendorJazz = mustOk(
    loadVendorMockService.createVendor(
      { vendorName: 'Jazz Regional Distributor', phone: '0300-8001122', providerId: provJazz.id, providerName: provJazz.name },
      { actorUserId: superAdmin.id, actorRole: 'SUPER_ADMIN' }
    ),
    'EL Vendor 1'
  ).vendor!;

  const elVendorMulti = mustOk(
    loadVendorMockService.createVendor(
      { vendorName: 'Karachi Airtime Wholesale', phone: '0345-8002233', providerId: provTelenor.id, providerName: provTelenor.name },
      { actorUserId: superAdmin.id, actorRole: 'SUPER_ADMIN' }
    ),
    'EL Vendor 2'
  ).vendor!;

  // Deterministic Load Purchase: Face Rs 100,000, Cost Rs 98,000, Paid Rs 50,000 -> Vendor Payable Rs 48,000
  mustOk(
    loadVendorLedgerMockService.recordLoadPurchase({
      branchId: br1.id,
      vendorId: elVendorJazz.id,
      providerId: provJazz.id,
      loadAccountId: loadJazzBr1.id,
      faceValue: 100000,
      purchaseCost: 98000,
      paidAmount: 50000,
      paymentAccountId: bankBr1Id,
      reference: 'ELP-BR1-001',
      notes: 'Jazz Rs 100k face @ 2% discount (Rs 98k cost)',
      actorUserId: br1Admin.id,
    }),
    'BR1 Load Purchase'
  );

  // Pay part of Load Vendor Payable: Pay Rs 20,000 -> remaining Vendor Payable = Rs 28,000 (Operating Expense = 0)
  mustOk(
    loadVendorLedgerMockService.recordVendorPayment({
      branchId: br1.id,
      vendorId: elVendorJazz.id,
      paymentAccountId: bankBr1Id,
      amount: 20000,
      reference: 'ELV-PAY-001',
      notes: 'Partial vendor installment to Jazz Regional Distributor',
      actorUserId: br1Admin.id,
    }),
    'BR1 Load Vendor Payment'
  );

  // BR-002 Load Purchase: Face Rs 40,000, Cost Rs 39,200, Paid Rs 39,200 via Bank BR2
  mustOk(
    loadVendorLedgerMockService.recordLoadPurchase({
      branchId: br2.id,
      vendorId: elVendorMulti.id,
      providerId: provTelenor.id,
      loadAccountId: loadTelenorBr2.id,
      faceValue: 40000,
      purchaseCost: 39200,
      paidAmount: 39200,
      paymentAccountId: bankBr2Id,
      reference: 'ELP-BR2-001',
      notes: 'Telenor Rs 40k airtime purchase for North Plaza Branch',
      actorUserId: br2Admin.id,
    }),
    'BR2 Load Purchase'
  );

  // -------------------------------------------------------------------------
  // 7. SHIFT-WISE OPERATIONS IN BR-001 (Morning Cashier -> Partial Settle -> Evening Cashier)
  // -------------------------------------------------------------------------
  const shfBr1Morning = mustOk(
    shiftMockService.startShift({
      branchId: br1.id,
      branchName: br1.name,
      counterId: ctrBr1M.id,
      counterName: `${ctrBr1M.name} (09:00 - 17:00)`,
      userId: br1Morning.id,
      userName: br1Morning.fullName,
      openingCash: 15000,
      openingJazzCash: 80000,
      openingEasyPaisa: 60000,
      openingLoadWallet: 100000,
      notes: 'Main Branch Morning Shift (09:00 -> 17:00)',
    }),
    'Start BR1 Morning Shift'
  ).shift!;

  // 7A. BR-001 Walk-In Cash Sale proving FIFO: 12 units of Fast USB-C Cable 65W -> COGS = 10*1000 + 2*1200 = Rs 12,400
  salesMockService.postSale(
    {
      branchId: br1.id,
      branchName: br1.name,
      shiftId: shfBr1Morning.id,
      customer: { name: 'Walk-in Customer' },
      items: [
        {
          id: 'ci-fifo-12',
          productId: prodFifo.id,
          productName: prodFifo.name,
          sku: prodFifo.sku,
          quantity: 12,
          unitSalePrice: 1500,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 1000,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 20,
        },
      ],
      payments: [{ paymentAccountId: tillBr1Morning.id, paymentMethod: 'CASH', appliedAmount: 18000 }],
      notes: 'FIFO proof sale: 12 units (10 @ 1,000 + 2 @ 1,200)',
    },
    { id: br1Morning.id, fullName: br1Morning.fullName, role: 'SALES' }
  );

  // 7B. BR-001 Split + Serialized IMEI Sale (Device 102 @ exact cost Rs 46,000, sold Rs 52,000 -> Rs 20k Cash + Rs 32k JazzCash)
  salesMockService.postSale(
    {
      branchId: br1.id,
      branchName: br1.name,
      shiftId: shfBr1Morning.id,
      customer: { id: custA.id, name: custA.name, mobile: custA.mobile },
      items: [
        {
          id: 'ci-a15-102',
          productId: prodNewPhone.id,
          productName: prodNewPhone.name,
          sku: prodNewPhone.sku,
          quantity: 1,
          unitSalePrice: 52000,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: a15Device102.purchaseCostSnapshot,
          selectedDeviceIds: [a15Device102.id],
          imeis: [a15Device102.imei1],
          availableBranchStock: 2,
        },
      ],
      payments: [
        { paymentAccountId: tillBr1Morning.id, paymentMethod: 'CASH', appliedAmount: 20000 },
        { paymentAccountId: jcBr1.id, paymentMethod: 'JAZZCASH', appliedAmount: 32000 },
      ],
      notes: 'Split payment + specific IMEI COGS verification',
    },
    { id: br1Morning.id, fullName: br1Morning.fullName, role: 'SALES' }
  );

  // 7C. BR-001 Partial/Credit Sale (Customer A buys 2 PowerBanks @ 3,500 = Rs 7,000; pays Rs 2,000 Cash -> Rs 5,000 due)
  const invCustACredit = salesMockService.postSale(
    {
      branchId: br1.id,
      branchName: br1.name,
      shiftId: shfBr1Morning.id,
      customer: { id: custA.id, name: custA.name, mobile: custA.mobile },
      items: [
        {
          id: 'ci-custA-pwr',
          productId: prodPower.id,
          productName: prodPower.name,
          sku: prodPower.sku,
          quantity: 2,
          unitSalePrice: 3500,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 2500,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 6,
        },
      ],
      payments: [{ paymentAccountId: tillBr1Morning.id, paymentMethod: 'CASH', appliedAmount: 2000 }],
      notes: 'Partial credit sale for Customer A',
    },
    { id: br1Morning.id, fullName: br1Morning.fullName, role: 'SALES' }
  );

  // Void 1 (Outstanding-First Reduction): Customer A returns 1 PowerBank (Rs 3,500) -> reduces due Rs 5,000 -> Rs 1,500, Rs 0 cash out
  salesReturnMockService.postVoidSale({
    invoiceId: invCustACredit.id,
    items: [
      {
        invoiceLineId: invCustACredit.lines[0].id,
        productId: prodPower.id,
        quantity: 1,
        condition: 'RETURN_TO_STOCK',
      },
    ],
    refundMethod: 'CASH',
    refundAccountId: tillBr1Morning.id,
    voidReasonType: 'CUSTOMER_PRODUCT_RETURN',
    reason: 'Ordered one extra unit â€” credit against balance',
    user: { id: br1Morning.id, fullName: br1Morning.fullName, role: 'SALES', branchId: br1.id },
  });

  // Later Customer Collection on Customer A: collect remaining Rs 1,500 into Morning Till
  salesMockService.collectPayment({
    invoiceId: invCustACredit.id,
    appliedAmount: 1500,
    paymentMethod: 'CASH',
    paymentAccountId: tillBr1Morning.id,
    branchId: br1.id,
    shiftId: shfBr1Morning.id,
    actorUser: { id: br1Morning.id, fullName: br1Morning.fullName, role: 'SALES', assignedBranchId: br1.id },
    notes: 'Customer A balance cleared in full',
  });

  // 7D. Used iPhone Sale + Valid IMEI Return (Requiring Actual Refund from Bank BR1)
  const invUsedImei = salesMockService.postSale(
    {
      branchId: br1.id,
      branchName: br1.name,
      shiftId: shfBr1Morning.id,
      customer: { id: custB.id, name: custB.name, mobile: custB.mobile },
      items: [
        {
          id: 'ci-used-ip13',
          productId: prodUsedPhone.id,
          productName: prodUsedPhone.name,
          sku: prodUsedPhone.sku,
          quantity: 1,
          unitSalePrice: 135000,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 115000,
          selectedDeviceIds: [usedPhoneReturnedDeviceId],
          imeis: ['358902000000301'],
          availableBranchStock: 2,
        },
      ],
      payments: [{ paymentAccountId: bankBr1Id, paymentMethod: 'ONLINE_ACCOUNT', appliedAmount: 135000 }],
      notes: 'Used iPhone 13 sale via bank transfer',
    },
    { id: br1Morning.id, fullName: br1Morning.fullName, role: 'SALES' }
  );

  // Valid IMEI Void requiring Actual Bank Refund (Rs 135,000 refunded; IMEI restored AVAILABLE at Rs 115,000)
  salesReturnMockService.postVoidSale({
    invoiceId: invUsedImei.id,
    items: [
      {
        invoiceLineId: invUsedImei.lines[0].id,
        productId: prodUsedPhone.id,
        quantity: 1,
        condition: 'RETURN_TO_STOCK',
        deviceIds: [usedPhoneReturnedDeviceId],
      },
    ],
    refundMethod: 'ONLINE_ACCOUNT',
    refundAccountId: bankBr1Id,
    voidReasonType: 'CUSTOMER_PRODUCT_RETURN',
    reason: 'Customer preferred higher storage variant â€” full bank refund',
    user: { id: br1Morning.id, fullName: br1Morning.fullName, role: 'SALES', branchId: br1.id },
  });

  // 7E. Customer B Paid Sale + Damaged Return (Customer B buys 2 PowerBanks Paid + 1 Damaged Return)
  const invDamagedSource = salesMockService.postSale(
    {
      branchId: br1.id,
      branchName: br1.name,
      shiftId: shfBr1Morning.id,
      customer: { id: custB.id, name: custB.name, mobile: custB.mobile },
      items: [
        {
          id: 'ci-dmg-ret-src',
          productId: prodPower.id,
          productName: prodPower.name,
          sku: prodPower.sku,
          quantity: 1,
          unitSalePrice: 3500,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 2500,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 6,
        },
      ],
      payments: [{ paymentAccountId: tillBr1Morning.id, paymentMethod: 'CASH', appliedAmount: 3500 }],
      notes: 'PowerBank cash purchase before damaged return test',
    },
    { id: br1Morning.id, fullName: br1Morning.fullName, role: 'SALES' }
  );

  salesReturnMockService.postVoidSale({
    invoiceId: invDamagedSource.id,
    items: [
      {
        invoiceLineId: invDamagedSource.lines[0].id,
        productId: prodPower.id,
        quantity: 1,
        condition: 'DAMAGED_RETURN',
      },
    ],
    refundMethod: 'CASH',
    refundAccountId: tillBr1Morning.id,
    voidReasonType: 'CUSTOMER_PRODUCT_RETURN',
    reason: 'Defective port damaged by drop â€” written off on return',
    user: { id: br1Morning.id, fullName: br1Morning.fullName, role: 'SALES', branchId: br1.id },
  });

  // 7F. Proper Sale Reversal Flow (Request -> Approve/Post -> No Double Refund/Stock)
  const invToReverse = salesMockService.postSale(
    {
      branchId: br1.id,
      branchName: br1.name,
      shiftId: shfBr1Morning.id,
      customer: { name: 'Walk-in Customer' },
      items: [
        {
          id: 'ci-rev-pwr',
          productId: prodPower.id,
          productName: prodPower.name,
          sku: prodPower.sku,
          quantity: 1,
          unitSalePrice: 3500,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 2500,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 5,
        },
      ],
      payments: [{ paymentAccountId: tillBr1Morning.id, paymentMethod: 'CASH', appliedAmount: 3500 }],
      notes: 'Mistaken duplicate bill queued for supervisor reversal',
    },
    { id: br1Morning.id, fullName: br1Morning.fullName, role: 'SALES' }
  );
  const revReq = salesReversalMockService.requestReversal(
    invToReverse.id,
    'Cashier billed wrong counter ticket â€” reversed by BR-001 Admin',
    { id: br1Morning.id, fullName: br1Morning.fullName, role: 'SALES' }
  );
  salesReversalMockService.approveAndPostReversal(
    revReq.id,
    { id: br1Admin.id, fullName: br1Admin.fullName, role: 'ADMIN' },
    { refundAccountId: tillBr1Morning.id }
  );

  // 7G. Money Services in BR-001 (SEND_MONEY & CASH_OUT with Manual Service Charges)
  mustOk(
    moneyServiceMockService.postTransaction({
      transactionType: 'SEND_MONEY',
      providerId: 'JazzCash',
      providerName: 'JazzCash',
      sourceAccountId: jcBr1.id,
      cashAccountId: tillBr1Morning.id,
      serviceAmount: 15000,
      paidAmount: 15150,
      customerMobile: '0300-4455661',
      destinationReference: '0300-4455661',
      officialReference: 'JC-TID-10001',
      manualFeeOverride: 150,
      branchId: br1.id,
      branchName: br1.name,
      counterId: ctrBr1M.id,
      counterName: ctrBr1M.name,
      shiftId: shfBr1Morning.id,
      userId: br1Morning.id,
      userName: br1Morning.fullName,
      userRole: 'SALES',
    }),
    'BR1 Send Money'
  );

  mustOk(
    moneyServiceMockService.postTransaction({
      transactionType: 'CASH_OUT',
      providerId: 'Easypaisa',
      providerName: 'Easypaisa',
      sourceAccountId: epBr1.id,
      cashAccountId: tillBr1Morning.id,
      serviceAmount: 8000,
      customerMobile: '0345-4455662',
      officialReference: 'EP-TRX-10002',
      manualFeeOverride: 100,
      branchId: br1.id,
      branchName: br1.name,
      counterId: ctrBr1M.id,
      counterName: ctrBr1M.name,
      shiftId: shfBr1Morning.id,
      userId: br1Morning.id,
      userName: br1Morning.fullName,
      userRole: 'SALES',
    }),
    'BR1 Cash Out'
  );

  // 7H. Easy Load Normal Sale + Package Sale in BR-001
  mustOk(
    easyLoadMockService.postTransaction({
      saleType: 'LOAD',
      providerId: provJazz.id,
      providerName: provJazz.name,
      loadAccountId: loadJazzBr1.id,
      collectionAccountId: tillBr1Morning.id,
      customerMobile: '03001122334',
      faceValue: 1000,
      customerCharged: 1020,
      paidAmount: 1020,
      providerCommissionRate: 0.5,
      officialReference: 'JZ-EL-1001',
      branchId: br1.id,
      branchName: br1.name,
      counterId: ctrBr1M.id,
      counterName: ctrBr1M.name,
      shiftId: shfBr1Morning.id,
      userId: br1Morning.id,
      userName: br1Morning.fullName,
      userRole: 'SALES',
    }),
    'BR1 Normal Load Sale'
  );

  mustOk(
    easyLoadMockService.postTransaction({
      saleType: 'PACKAGE',
      packageId: pkgJazzWeekly.id,
      providerId: provJazz.id,
      providerName: provJazz.name,
      loadAccountId: loadJazzBr1.id,
      collectionAccountId: epBr1.id,
      customerMobile: '03009988776',
      providerCommissionRate: 0.5,
      officialReference: 'JZ-PK-1002',
      branchId: br1.id,
      branchName: br1.name,
      counterId: ctrBr1M.id,
      counterName: ctrBr1M.name,
      shiftId: shfBr1Morning.id,
      userId: br1Morning.id,
      userName: br1Morning.fullName,
      userRole: 'SALES',
    }),
    'BR1 Package Load Sale'
  );

  // 7I. Operating Expenses in BR-001 (Electricity + Shop Expense)
  mustOk(
    expenseMockService.createExpense({
      categoryId: expElecCatId,
      amount: 4500,
      paymentAccountId: epBr1.id,
      payeeVendor: 'K-Electric',
      description: 'Main Branch monthly electricity bill',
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
      categoryId: expShopCatId,
      amount: 1200,
      paymentAccountId: tillBr1Morning.id,
      payeeVendor: 'Saddar Stationery & Supplies',
      description: 'Thermal paper rolls and counter supplies',
      branchId: br1.id,
      branchName: br1.name,
      shiftId: shfBr1Morning.id,
      userId: br1Morning.id,
      userName: br1Morning.fullName,
      userRole: 'SALES',
    }),
    'BR1 Shop Expense'
  );

  // 7J. Internal Same-Branch Transfer (Cash Vault -> Easypaisa Main: Rs 10,000, zero Revenue/Expense/Profit)
  mustOk(
    accountTransferMockService.executeTransfer({
      branchId: br1.id,
      branchName: br1.name,
      fromAccountId: vaultBr1.id,
      toAccountId: epBr1.id,
      amount: 10000,
      reference: 'INT-BR1-001',
      notes: 'Cash float deposit into Easypaisa Main agent wallet',
      userId: br1Admin.id,
      userName: br1Admin.fullName,
    }),
    'BR1 Internal Cash -> Easypaisa Transfer'
  );

  // 7K. BR-001 Partial Cash Settlement (Expected/Submitted Rs 10,000 -> Accepted Rs 8,000 -> Carry Forward Rs 2,000)
  const partialStl = mustOk(
    settlementMockService.submitSettlement({
      shiftId: shfBr1Morning.id,
      branchId: br1.id,
      branchName: br1.name,
      userId: br1Morning.id,
      userName: br1Morning.fullName,
      userRole: 'SALES',
      sourceAccountId: tillBr1Morning.id,
      recipientSupervisorId: br1Admin.id,
      recipientSupervisorName: br1Admin.fullName,
      submittedAmount: 10000,
      expectedTillAmount: 10000,
      notes: 'Morning handover: Rs 10,000 expected for vault drop',
    }),
    'BR1 Submit Partial Settlement'
  ).settlement!;

  mustOk(
    settlementMockService.acknowledgeSettlement({
      settlementId: partialStl.id,
      reviewerId: br1Admin.id,
      reviewerName: br1Admin.fullName,
      acceptedAmount: 8000,
      destinationVaultAccountId: vaultBr1.id,
      notes: 'Accepted Rs 8,000 into Safe; kept Rs 2,000 as next-shift till carry forward',
    }),
    'BR1 Acknowledge Partial Settlement'
  );

  // Close BR-001 Morning Shift cleanly with physical count match & approve
  const br1MExpectedAfter = shiftMockService.getShiftById(shfBr1Morning.id)!.expectedBalances;
  mustOk(
    shiftMockService.closeShift({
      shiftId: shfBr1Morning.id,
      actualCash: br1MExpectedAfter.cash,
      actualJazzCash: br1MExpectedAfter.jazzCash,
      actualEasyPaisa: br1MExpectedAfter.easyPaisa,
      actualLoadWallet: br1MExpectedAfter.loadWallet,
      varianceReason: 'Morning partial settlement accepted (Rs 8,000 safe / Rs 2,000 carry forward)',
    }),
    'Close BR1 Morning Shift'
  );
  mustOk(
    shiftMockService.reviewShift(shfBr1Morning.id, 'APPROVED', br1Admin.fullName, 'Reconciled and approved'),
    'Approve BR1 Morning Shift'
  );

  // Start BR-001 Evening Shift (ACTIVE: Main Evening Cashier 17:00 -> 23:00) + post Evening Digital Sale
  const shfBr1Evening = mustOk(
    shiftMockService.startShift({
      branchId: br1.id,
      branchName: br1.name,
      counterId: ctrBr1E.id,
      counterName: `${ctrBr1E.name} (17:00 - 23:00)`,
      userId: br1Evening.id,
      userName: br1Evening.fullName,
      openingCash: tillBr1Evening.currentBalance,
      openingJazzCash: jcBr1.currentBalance,
      openingEasyPaisa: epBr1.currentBalance,
      openingLoadWallet: paymentAccountMockService.getAccountById(loadJazzBr1.id)!.currentBalance,
      notes: 'Main Branch Evening Shift (17:00 -> 23:00)',
    }),
    'Start BR1 Evening Shift'
  ).shift!;

  salesMockService.postSale(
    {
      branchId: br1.id,
      branchName: br1.name,
      shiftId: shfBr1Evening.id,
      customer: { name: 'Walk-in Customer' },
      items: [
        {
          id: 'ci-br1-eve-1',
          productId: prodPower.id,
          productName: prodPower.name,
          sku: prodPower.sku,
          quantity: 1,
          unitSalePrice: 3500,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 2500,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 5,
        },
      ],
      payments: [{ paymentAccountId: jcBr1.id, paymentMethod: 'JAZZCASH', appliedAmount: 3500 }],
      notes: 'BR-001 Evening digital JazzCash sale',
    },
    { id: br1Evening.id, fullName: br1Evening.fullName, role: 'SALES' }
  );

  // -------------------------------------------------------------------------
  // 8. SHIFT-WISE OPERATIONS IN BR-002 (North Plaza Branch)
  // -------------------------------------------------------------------------
  const shfBr2Morning = mustOk(
    shiftMockService.startShift({
      branchId: br2.id,
      branchName: br2.name,
      counterId: ctrBr2M.id,
      counterName: `${ctrBr2M.name} (09:00 - 17:00)`,
      userId: br2Morning.id,
      userName: br2Morning.fullName,
      openingCash: 18000,
      openingJazzCash: 55000,
      openingEasyPaisa: 50000,
      openingLoadWallet: 40000,
      notes: 'North Plaza Morning Shift (09:00 -> 17:00)',
    }),
    'Start BR2 Morning Shift'
  ).shift!;

  // BR-002 Digital Sale (Samsung Galaxy A15 IMEI 201 via Easypaisa North)
  salesMockService.postSale(
    {
      branchId: br2.id,
      branchName: br2.name,
      shiftId: shfBr2Morning.id,
      customer: { name: 'Walk-in Customer' },
      items: [
        {
          id: 'ci-br2-a15',
          productId: prodNewPhone.id,
          productName: prodNewPhone.name,
          sku: prodNewPhone.sku,
          quantity: 1,
          unitSalePrice: 52000,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: a15Device201.purchaseCostSnapshot,
          selectedDeviceIds: [a15Device201.id],
          imeis: [a15Device201.imei1],
          availableBranchStock: 2,
        },
      ],
      payments: [{ paymentAccountId: epBr2.id, paymentMethod: 'EASYPAISA', appliedAmount: 52000 }],
      notes: 'BR-002 Serialized A15 Easypaisa sale',
    },
    { id: br2Morning.id, fullName: br2Morning.fullName, role: 'SALES' }
  );

  // BR-002 Partial/Credit Sale (Customer B owes Rs 4,500 outstanding receivable!)
  const invCustBReceivable = salesMockService.postSale(
    {
      branchId: br2.id,
      branchName: br2.name,
      shiftId: shfBr2Morning.id,
      customer: { id: custB.id, name: custB.name, mobile: custB.mobile },
      items: [
        {
          id: 'ci-br2-custB',
          productId: prodPower.id,
          productName: prodPower.name,
          sku: prodPower.sku,
          quantity: 2,
          unitSalePrice: 3500,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 2500,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 7,
        },
      ],
      payments: [{ paymentAccountId: tillBr2Morning.id, paymentMethod: 'CASH', appliedAmount: 2500 }],
      notes: 'Customer B credit sale leaving Rs 4,500 receivable',
    },
    { id: br2Morning.id, fullName: br2Morning.fullName, role: 'SALES' }
  );

  // BR-002 Money Service Cash Out + Fee
  mustOk(
    moneyServiceMockService.postTransaction({
      transactionType: 'CASH_OUT',
      providerId: 'JazzCash',
      providerName: 'JazzCash',
      sourceAccountId: jcBr2.id,
      cashAccountId: tillBr2Morning.id,
      serviceAmount: 10000,
      customerMobile: '0301-7788990',
      officialReference: 'JC-NRTH-2001',
      manualFeeOverride: 120,
      branchId: br2.id,
      branchName: br2.name,
      counterId: ctrBr2M.id,
      counterName: ctrBr2M.name,
      shiftId: shfBr2Morning.id,
      userId: br2Morning.id,
      userName: br2Morning.fullName,
      userRole: 'SALES',
    }),
    'BR2 Cash Out'
  );

  // BR-002 Easy Load Sale (Telenor Package) + Normal Load
  mustOk(
    easyLoadMockService.postTransaction({
      saleType: 'PACKAGE',
      packageId: pkgTelenorMonthly.id,
      providerId: provTelenor.id,
      providerName: provTelenor.name,
      loadAccountId: loadTelenorBr2.id,
      collectionAccountId: tillBr2Morning.id,
      customerMobile: '03451234567',
      providerCommissionRate: 0.5,
      officialReference: 'TN-PK-2001',
      branchId: br2.id,
      branchName: br2.name,
      counterId: ctrBr2M.id,
      counterName: ctrBr2M.name,
      shiftId: shfBr2Morning.id,
      userId: br2Morning.id,
      userName: br2Morning.fullName,
      userRole: 'SALES',
    }),
    'BR2 Telenor Package Sale'
  );

  // BR-002 Expense (Transport & Misc Rs 850)
  mustOk(
    expenseMockService.createExpense({
      categoryId: expTransCatId,
      amount: 850,
      paymentAccountId: tillBr2Morning.id,
      payeeVendor: 'Karachi Rider Courier',
      description: 'Inter-plaza courier dispatch charges',
      branchId: br2.id,
      branchName: br2.name,
      shiftId: shfBr2Morning.id,
      userId: br2Morning.id,
      userName: br2Morning.fullName,
      userRole: 'SALES',
    }),
    'BR2 Transport Expense'
  );

  // BR-002 Morning Full Settlement (Rs 5,000 Till -> Vault BR2)
  const fullStlBr2 = mustOk(
    settlementMockService.submitSettlement({
      shiftId: shfBr2Morning.id,
      branchId: br2.id,
      branchName: br2.name,
      userId: br2Morning.id,
      userName: br2Morning.fullName,
      userRole: 'SALES',
      sourceAccountId: tillBr2Morning.id,
      recipientSupervisorId: br2Admin.id,
      recipientSupervisorName: br2Admin.fullName,
      submittedAmount: 5000,
      expectedTillAmount: 5000,
      notes: 'North Plaza morning cash handover to Safe',
    }),
    'BR2 Submit Settlement'
  ).settlement!;

  mustOk(
    settlementMockService.acknowledgeSettlement({
      settlementId: fullStlBr2.id,
      reviewerId: br2Admin.id,
      reviewerName: br2Admin.fullName,
      acceptedAmount: 5000,
      destinationVaultAccountId: vaultBr2.id,
      notes: 'Full amount accepted into North Plaza Vault',
    }),
    'BR2 Acknowledge Settlement'
  );

  const br2MExpectedAfter = shiftMockService.getShiftById(shfBr2Morning.id)!.expectedBalances;
  mustOk(
    shiftMockService.closeShift({
      shiftId: shfBr2Morning.id,
      actualCash: br2MExpectedAfter.cash,
      actualJazzCash: br2MExpectedAfter.jazzCash,
      actualEasyPaisa: br2MExpectedAfter.easyPaisa,
      actualLoadWallet: br2MExpectedAfter.loadWallet,
      varianceReason: 'Matched drawer count',
    }),
    'Close BR2 Morning Shift'
  );
  mustOk(
    shiftMockService.reviewShift(shfBr2Morning.id, 'APPROVED', br2Admin.fullName, 'Verified and approved'),
    'Approve BR2 Morning Shift'
  );

  // Start BR-002 Evening Shift (ACTIVE) + post Evening Cash Sale & Send Money
  const shfBr2Evening = mustOk(
    shiftMockService.startShift({
      branchId: br2.id,
      branchName: br2.name,
      counterId: ctrBr2E.id,
      counterName: `${ctrBr2E.name} (17:00 - 23:00)`,
      userId: br2Evening.id,
      userName: br2Evening.fullName,
      openingCash: tillBr2Evening.currentBalance,
      openingJazzCash: jcBr2.currentBalance,
      openingEasyPaisa: epBr2.currentBalance,
      openingLoadWallet: paymentAccountMockService.getAccountById(loadTelenorBr2.id)!.currentBalance,
      notes: 'North Plaza Evening Shift (17:00 -> 23:00)',
    }),
    'Start BR2 Evening Shift'
  ).shift!;

  salesMockService.postSale(
    {
      branchId: br2.id,
      branchName: br2.name,
      shiftId: shfBr2Evening.id,
      customer: { name: 'Walk-in Customer' },
      items: [
        {
          id: 'ci-br2-eve-cable',
          productId: prodFifo.id,
          productName: prodFifo.name,
          sku: prodFifo.sku,
          quantity: 1,
          unitSalePrice: 1500,
          discountType: 'FIXED',
          discountValue: 0,
          taxMode: 'NO_TAX',
          taxRate: 0,
          costBasisSnapshot: 1000,
          selectedDeviceIds: [],
          imeis: [],
          availableBranchStock: 3,
        },
      ],
      payments: [{ paymentAccountId: tillBr2Evening.id, paymentMethod: 'CASH', appliedAmount: 1500 }],
      notes: 'BR-002 Evening retail sale',
    },
    { id: br2Evening.id, fullName: br2Evening.fullName, role: 'SALES' }
  );

  mustOk(
    moneyServiceMockService.postTransaction({
      transactionType: 'SEND_MONEY',
      providerId: 'Easypaisa',
      providerName: 'Easypaisa',
      sourceAccountId: epBr2.id,
      cashAccountId: tillBr2Evening.id,
      serviceAmount: 6000,
      paidAmount: 6080,
      customerMobile: '0345-7788991',
      destinationReference: '0345-7788991',
      officialReference: 'EP-NRTH-2002',
      manualFeeOverride: 80,
      branchId: br2.id,
      branchName: br2.name,
      counterId: ctrBr2E.id,
      counterName: ctrBr2E.name,
      shiftId: shfBr2Evening.id,
      userId: br2Evening.id,
      userName: br2Evening.fullName,
      userRole: 'SALES',
    }),
    'BR2 Evening Send Money'
  );

  // -------------------------------------------------------------------------
  // 9. INTER-BRANCH PHYSICAL CASH TRANSFERS (Completed + Active Cash In Transit)
  // -------------------------------------------------------------------------
  const cashTrf1 = mustOk(
    interBranchCashTransferMockService.createDraftTransfer({
      sourceAccountId: vaultBr1.id,
      destinationAccountId: vaultBr2.id,
      amount: 25000,
      initiatedByUserId: br1Admin.id,
      reason: 'Replenish North Plaza Safe cash reserves',
      reference: 'IBCT-BR1-BR2-01',
    }),
    'Cash Transfer 1 Draft'
  ).transfer!;

  mustOk(
    interBranchCashTransferMockService.dispatchTransfer(cashTrf1.id, {
      id: br1Admin.id,
      fullName: br1Admin.fullName,
    }),
    'Cash Transfer 1 Dispatch'
  );
  mustOk(
    interBranchCashTransferMockService.receiveTransfer(cashTrf1.id, {
      id: br2Admin.id,
      fullName: br2Admin.fullName,
    }),
    'Cash Transfer 1 Receive'
  );

  // Active In-Transit transfer (Rs 5,000 BR-001 -> In Transit -> BR-002 waiting receipt)
  const cashTrf2 = mustOk(
    interBranchCashTransferMockService.createDraftTransfer({
      sourceAccountId: vaultBr1.id,
      destinationAccountId: vaultBr2.id,
      amount: 5000,
      initiatedByUserId: superAdmin.id,
      reason: 'Scheduled mid-day cash float dispatch (Pending BR-002 Receipt)',
      reference: 'IBCT-BR1-BR2-02',
    }),
    'Cash Transfer 2 Draft'
  ).transfer!;

  mustOk(
    interBranchCashTransferMockService.dispatchTransfer(cashTrf2.id, {
      id: superAdmin.id,
      fullName: superAdmin.fullName,
    }),
    'Cash Transfer 2 Dispatch'
  );

  if (typeof globalThis.localStorage !== 'undefined') {
    globalThis.localStorage.setItem(TEST_DATASET_MARKER_KEY, TEST_APK_DATASET_VERSION);
  }

  const allUsers = userMockService.getUsers('SUPER_ADMIN');
  const allSalesInvoices = salesMockService.getAllInvoices('ALL');
  const collectionCount = allSalesInvoices.reduce(
    (cnt, inv) => cnt + inv.payments.filter((p) => p.appliedAmount > 0).length,
    0
  );

  return {
    datasetVersion: TEST_APK_DATASET_VERSION,
    branches: branchMockService.getBranches().length,
    admins: allUsers.filter((u) => u.role === 'ADMIN').length,
    salesUsers: allUsers.filter((u) => u.role === 'SALES').length,
    shifts: shiftMockService.getShifts('ALL').length,
    customers: customerMockService.getCustomers().length,
    suppliers: supplierMockService.getSuppliers().length,
    products: productMockService.getProducts().length,
    imeis: inventoryDeviceMockService.getAllDevices().length,
    purchases: purchaseMockService.getPurchases('ALL').length,
    sales: allSalesInvoices.length,
    collections: collectionCount,
    returns:
      salesReturnMockService.getAllReturns('ALL').length +
      purchaseReturnMockService.getAllReturns().length,
    reversals: salesReversalMockService.getRequests('ALL').length,
    expenses: expenseMockService.getExpenses('ALL').length,
    moneyServices: moneyServiceMockService.getTransactions('ALL').length,
    easyLoadTransactions: easyLoadMockService.getTransactions('ALL').length,
    settlements: settlementMockService.getSettlements('ALL').length,
    cashTransfers: interBranchCashTransferMockService.getTransfers('ALL').length,
    stockTransfers: branchStockTransferMockService.getTransfers('ALL').length,
    ids: {
      fifoProductId: prodFifo.id,
      accessoryProductId: prodPower.id,
      newPhoneProductId: prodNewPhone.id,
      usedPhoneProductId: prodUsedPhone.id,
      soldImei46kDeviceId: a15Device102.id,
      returnedImeiDeviceId: usedPhoneReturnedDeviceId,
      creditSaleCustomerAId: invCustACredit.id,
      outstandingInvoiceBId: invCustBReceivable.id,
      reversedInvoiceId: invToReverse.id,
      reversedRequestId: revReq.id,
      supplier1Id: sup1.id,
      supplier2Id: sup2.id,
      partialSettlementId: partialStl.id,
      inTransitCashTransferId: cashTrf2.id,
    },
  };
}

/**
 * Ensures TEST_APK_DATASET_V1 is seeded ONCE on first app launch when ENABLE_TEST_APK_SEED is true.
 * Never resets or re-seeds on subsequent app restarts once version marker is present.
 */
export function ensureTestApkSeeded(): boolean {
  if (typeof globalThis === 'undefined' || typeof globalThis.localStorage === 'undefined') {
    return false;
  }
  try {
    const existing = globalThis.localStorage.getItem(TEST_DATASET_MARKER_KEY);
    if (existing === TEST_APK_DATASET_VERSION) {
      return false;
    }
    seedTestApkDatasetV1();
    return true;
  } catch {
    return false;
  }
}

