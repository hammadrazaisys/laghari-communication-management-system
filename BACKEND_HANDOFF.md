# Backend Developer Handoff Guide

**Project:** Laghari Communication Management System  
**Status:** Frontend finalized & verified cleanly with zero runtime business seed data. **Backend / API / Database NOT started.**

---

## 1. Frontend Stack & Packaging

- **UI Framework:** React `^19.0.1`, TypeScript `^7.0.2`, Vite `^8.3.0`, Tailwind CSS `^4.3.3` (`@tailwindcss/vite`)
- **Mobile Container:** Capacitor `^8.6.3` (`@capacitor/android`, `@capacitor/app`, `@capacitor/filesystem`, `@capacitor/share`)
- **Spreadsheets & Export:** `xlsx` `^0.18.5`
- **Icons / Animation:** `lucide-react`, `motion`
- **Test Runner:** `tsx` (`^4.21.0`) executing standalone deterministic TypeScript verification suites in `src/tests/*.test.ts`
- **Android Application ID:** `com.lagharicommunication.app` (`Laghari Communication`)

---

## 2. Current Architecture & Persistence State

- **Routing & Portals:** Hash-based router (`src/app/router.tsx`) with RBAC guard (`resolveRouteAccess` in `src/constants/routes.ts`) separating:
  - **Management Portal (`#/management/*`):** `SUPER_ADMIN` & `ADMIN` across 12 consolidated modules (`dashboard`, `sales`, `money-services`, `easy-load`, `inventory`, `purchases`, `accounts`, `shifts`, `expenses`, `users`, `reports`, `settings`).
  - **Sales Portal (`#/sales/*`):** `SALES` operators (`home`, `pos` unified Retail/Easy Load/Money Service, `scan-receipt`, `history`, `my-shift`, `my-balance`, `settlement`, `my-reports`, `expenses`, `notifications`).
- **Clean Runtime Boot vs Optional Local QA Mode:** `src/main.tsx` calls `ensureCleanAppDataMigration()` (`src/services/storage/appDataPersistence.ts`, marker `CLEAN_HANDOFF_V1`) so normal/production launch starts with **0 seeded branches, 0 products, 0 customers, 0 suppliers, 0 transactions, 0 balances**. Upgrading over an older seeded `TEST_APK_DATASET_V1` APK automatically wipes obsolete test records once while preserving subsequent real user entries across restarts. For isolated manual QA testing only, setting `VITE_ENABLE_QA_TEST_DATA_V2=true` in gitignored `.env.local` executes `ensureQaTestDataV2Seeded()` (`src/seed/qaTestDataV2.ts`, marker `QA_TEST_DATA_V2`) once per installation; removing `.env.local` automatically triggers a one-time cleanup back to empty `CLEAN_HANDOFF_V1`.
- **Bootstrap Super Admin Credential (Temporary Auth Layer):**
  - **Email:** `admin@gmail.com`
  - **Password:** `admin@123`
  - **Role:** `SUPER_ADMIN` (`PROTECTED_SUPER_ADMIN_TEST_USER`, `isProtected: true`)
  - No other default/demo user exists.

---

## 3. Role Model & Branch Scoping Rules

- **Roles (`src/constants/permissions.ts`):**
  - `SUPER_ADMIN`: Company-wide read visibility (`ALL`), can switch branches, create branches & Admins/Sales users. Operational posting actions (POS sale, Void Sale, Opening Stock, Purchases, etc.) **require selecting a concrete branch**; `'ALL'` scope is strictly read-only.
  - `ADMIN`: Locked to `assignedBranchId`. Manages branch sales, voids, purchases, product returns, inventory, cash custody, expenses, settlements, and branch reports. Blocked from Super Admin routes (`branches`, `fee-rules`, `admin-management`, `global-overview`).
  - `SALES` (Cashier): Locked to `assignedBranchId` and Sales Portal only. May post POS sales, collect customer payments, post eligible `Void Sale` transactions in own branch, record own counter Money Services / Easy Load / Expenses (per permissions), and submit Shift Settlement. Blocked from Management portal, stock/purchase cost & margin views (unless explicitly permitted), and cross-branch data.

---

## 4. Temporary Frontend Data Layer -> Backend API Replacement Map

Services currently persist to `localStorage` via `loadPersistedData` / `savePersistedData` (`src/services/storage/appDataPersistence.ts`). Each service cleanly encapsulates domain validation, ledger side effects, and state subscriptions. Replace storage calls with REST/GraphQL API calls while preserving types (`src/types/*`):

| Domain | Temporary Data / Auth Services | Domain Calculation / Validation Helpers (Preserve Rules) | Target Backend Responsibility |
| :--- | :--- | :--- | :--- |
| **Auth & Users** | `src/services/auth/authService.ts`, `src/services/auth/mockAuthRepository.ts`, `src/services/user/userMockService.ts`, `src/services/permission/permissionMockService.ts` | `src/constants/permissions.ts`, `src/constants/routes.ts` | JWT/Session auth, bcrypt password hashing, RBAC, branch-locked user management |
| **Branches & Counters** | `src/services/branch/branchMockService.ts`, `src/services/counter/counterMockService.ts` | — | Multi-branch CRUD, simplified Counter Master (with optional `assignedCashierId`), branch isolation middleware |
| **Payment Accounts & Cash** | `src/services/account/paymentAccountMockService.ts`, `src/services/account/accountLedgerMockService.ts`, `src/services/account/accountTransferMockService.ts`, `src/services/account/interBranchCashTransferMockService.ts` | — | Shared-master bank slices + branch accounts (`openingBalance` + `openingDate` locked after setup), append-only Account Ledger, Cash-in-Transit |
| **Shifts & Settlements** | `src/services/shift/shiftMockService.ts`, `src/services/settlement/settlementMockService.ts` | — | Simplified Shift Master (`Shifts` & `Counters` only in `#/management/shifts`); Shift close/Settlement custody lives strictly in Cash & Settlements (`#/management/accounts`) |
| **Inventory, FIFO & IMEI** | `src/services/inventory/productMockService.ts`, `src/services/inventory/inventoryDeviceMockService.ts`, `src/services/inventory/stockMovementMockService.ts`, `src/services/inventory/inventoryOnboardingService.ts`, `src/services/inventory/physicalCountMockService.ts`, `src/services/inventory/branchStockTransferMockService.ts`, `src/services/inventory/inventoryBulkImportService.ts`, `productCategoryMockService.ts`, `brandMockService.ts`, `unitMockService.ts` | `src/services/inventory/fifoLayerService.ts`, `src/services/inventory/inventoryStockService.ts`, `src/services/inventory/inventoryValuationService.ts`, `src/services/inventory/inventoryAlertService.ts` | Perpetual FIFO layers, serialized IMEI lifecycle, atomic branch stock transfers, CSV/XLSX import |
| **Purchases & Product Returns** | `src/services/purchases/purchaseMockService.ts`, `src/services/purchases/purchaseReturnMockService.ts`, `src/services/purchases/supplierMockService.ts`, `src/services/purchases/supplierPaymentMockService.ts`, `src/services/purchases/supplierLedgerMockService.ts`, `src/services/purchases/purchaseDraftService.ts` | `src/services/purchases/purchaseCalculationService.ts` | Purchase posting, Payable-first Product Return (`min(O_pur, RV)`), simplified Supplier Ledger (5-metric summary, zero internal COA metadata) |
| **Sales, Collections & Voids** | `src/services/sales/salesMockService.ts`, `src/services/sales/salesReturnMockService.ts`, `src/services/sales/salesReversalMockService.ts`, `src/services/sales/invoiceNumberService.ts`, `src/services/sales/posCartService.ts` | `src/services/sales/salesCalculationService.ts`, `src/services/sales/salesReturnCalculationService.ts` | Atomic POS invoicing, cumulative SKU check, Later Collections, Customer Void Sale |
| **Customers & Receivables** | `src/services/customer/customerMockService.ts`, `src/services/customer/customerLedgerMockService.ts` | — | Customer directory, simplified Customer Detail (`Ledger`, `Invoices`, `Collections`, `Voids`, `IMEIs`), append-only AR & Customer Advance subledger |
| **Money Services** | `src/services/moneyService/moneyServiceMockService.ts`, `src/services/fee/feeRuleMockService.ts`, `src/services/moneyService/serviceFeeIncomeMockService.ts`, `src/services/moneyService/moneyServiceReversalRequestMockService.ts`, `src/services/moneyService/moneyServiceDraftService.ts` | — | Send Money / Cash Out principal vs fee separation, fee slabs, reversal approval |
| **Easy Load** | `src/services/easyLoad/easyLoadMockService.ts`, `src/services/easyLoad/loadProviderMockService.ts`, `src/services/easyLoad/loadAccountMockService.ts`, `src/services/easyLoad/loadPackageMockService.ts`, `src/services/easyLoad/loadVendorMockService.ts`, `src/services/easyLoad/loadVendorLedgerMockService.ts` | `src/services/easyLoad/easyLoadCalculation.ts` | Wallet cost-layer consumption vs face value, provider commissions, vendor payable |
| **Expenses & Settings** | `src/services/expense/expenseMockService.ts`, `src/services/expense/expenseCategoryMockService.ts`, `src/services/settings/businessSettingsService.ts` | — | Direct-posted operating expenses (`Expenses` & `Categories` only, no approvals/settlements tab), inventory-purchase block, `LOAD_WALLET` block, business receipt settings |
| **Scanner & Notifications** | `src/services/scanner/receiptExtractionService.ts`, `src/services/scanner/scannerDraftService.ts`, `src/services/notifications/notificationService.ts` | — | Receipt OCR adapter replacement, derived operational alerts & transaction feed |
| **Dashboard & Reports** | `src/services/dashboard/dashboardMockService.ts`, `src/services/accounting/accountingAccountService.ts`, `src/services/accounting/accountingProjectionService.ts`, `src/services/reports/*` | Pure read-only aggregation across financial, trade, service & GL views | Server-side SQL views / accounting projection endpoints matching exact invariants |

---

## 5. Critical Accounting & Business Invariants

Backend endpoints **must preserve** these rules verified across all 31 automated suites:

1. **Customer Void Sale vs Supplier Product Return:**
   - **Customer side (`Void Sale`):** Handled strictly via `Void Sale` (`salesReturnMockService.postVoidSale` / `salesReversalMockService`). Requires mandatory narration (`>= 8` chars), stores immutable actor snapshot (`voidedByUserId`, `voidedByName`, `voidedByRole`, timestamp, branch), preserves `voidReasonType` (`CUSTOMER_PRODUCT_RETURN | WRONG_ENTRY | DUPLICATE_SALE | OTHER`), supports partial or full void without hard-deleting invoices, and prevents duplicate void of already voided qty/IMEIs.
   - **Outstanding-First Rule:** `OutstandingReduction = min(CurrentOutstanding, VoidValue)`, `ActualRefund = VoidValue - OutstandingReduction`. Requires an active branch Refund Source account (Cash/Bank/JazzCash/Easypaisa, never `LOAD_WALLET`) only when `ActualRefund > 0`.
   - **Supplier side (`Product Return / Purchase Return`):** Strictly separate (`purchaseReturnMockService`). Reduces inventory at original acquisition cost and settles payable-first (`min(O_pur, RV)`) into supplier credit/advance or immediate cash/bank refund.
2. **Inventory Costing (No Weighted Average):**
   - Non-serialized products consume perpetual branch `(branchId, productId)` **FIFO** layers; sellable Customer Voids restore exact historical consumed FIFO layer costs (never current master price or selling price).
   - Serialized products track exact `InventoryDevice` (`IMEI`) records at exact `purchaseCostSnapshot`: `AVAILABLE -> SOLD -> AVAILABLE` (sellable void) or `DAMAGED` (damaged void write-off without sellable stock restoration), or `RETURNED_TO_SUPPLIER`.
3. **Money Services:** Principal volume (`serviceAmount`) NEVER enters Income / P&L; only `feeAmount` / service charge enters Operating Income. Funded balances validated against active branch accounts before posting.
4. **Easy Load:** Airtime face value sold to customer is excluded from P&L revenue. Income = `(SellingPrice - ConsumedCostBasis) + Surcharge/Commission`. Wallet loads track cost layers separately from face value.
5. **Settlements & Cash Custody:** Tiered physical cash (`SALES_CUSTODY`, `ADMIN_CUSTODY`, `BRANCH_SAFE`, `MANAGEMENT_VAULT`) reconciles with the internal physical cash ledger (`Opening + In - Out = Closing`) and `CashInTransit` for inter-branch transfers. Partial settlements reduce drawer custody by `acceptedAmount` and carry forward remaining balance.
6. **Reporting & Accounting Equations:**
   - Strictly **7 report families**: Financial (`Income & Expense`, `Detailed Income`, `Detailed Expenses`, `Profit & Loss`, `Trial Balance`, `Balance Sheet` — client-facing **Chart of Accounts** and **Cash Book** UIs removed while internal COA/GL calculation engines stay intact), Sales & Customers (`Sales | Receivables | Collections | Voids`), Inventory & Stock, Purchases & Suppliers (`Purchases | Suppliers | Payments | Product Returns`), Money Services, Easy Load, and Cash & Settlements.
   - **Trial Balance:** Total Debits `===` Total Credits (no forced plugs).
   - **Balance Sheet:** Assets `===` Liabilities + Equity across `BR-001`, `BR-002`, and `ALL` (company totals aggregate branch-by-branch independently + inter-branch transit).
   - **P&L:** Operating Profit `===` Dashboard Operating Profit (`Retail GP + Service Fee Income + Provider Commission - Operating Expenses`).

---

## 6. Verification & Build Commands

> All test fixtures live strictly inside `src/tests/` and are never loaded during runtime startup.

```powershell
# 1. Install dependencies
npm.cmd install

# 2. TypeScript typecheck
npm.cmd run lint

# 3. Run clean empty-state & upgrade migration suite
.\node_modules\.bin\tsx.cmd src\tests\clean_mobile_apk_startup.test.ts

# 4. Run full 28-suite regression
Get-ChildItem -Filter *.test.ts src/tests | Sort-Object Name | ForEach-Object { .\node_modules\.bin\tsx.cmd $_.FullName }

# 5. Production Web Build + Android Sync + APK Build
npm.cmd run build
npx.cmd cap sync android
cd android
.\gradlew.bat assembleDebug --no-daemon
```
