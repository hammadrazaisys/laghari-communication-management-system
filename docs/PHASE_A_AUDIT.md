# Phase A — Runtime Mock Data and Database Audit

**Project:** Laghari Communication Management System  
**Date:** 2026-12-21  
**Commit Audited:** `e108fe3` (`Complete Easy Load API endpoints and wire real-time reports`)  
**Backend:** Node.js + Express + TypeScript + PostgreSQL (`leghari_communication_db` on `localhost:5432`) + Prisma ORM v6.19.3 + Joi validation (zero Zod)  
**Frontend:** React 19 + TypeScript + Vite + Capacitor 8  
**Running Servers:** Backend `http://localhost:4010/api/v1` (`status: "ok", db: "connected"`) · Frontend `http://localhost:3000` (HTTP `200`)

> **Note:** No database records were deleted during this audit. Demo/test fixture records discovered in PostgreSQL are reported separately below with a safe cleanup proposal.

---

## 1. Roles & Permissions

| Role | Scope | Permissions Summary |
| :--- | :--- | :--- |
| `SUPER_ADMIN` | All branches (`ALL` or specific branch) | Full system visibility across all branches. **ALL scope is read-only for operational posting** (server-side guard blocks posting transactions without selecting a specific branch). Can manage branches, users (`ADMIN` & `SALES`), payment accounts, Easy Load vendors/packages, fee rules, counters, settlements, reports, and view audit logs. |
| `ADMIN` | Assigned branch only | Operational management for assigned branch: inventory, purchases, suppliers, customers, POS, sales, returns, money services, easy load, expenses, shifts, handovers, settlements, branch reports. Cannot manage other `ADMIN` or `SUPER_ADMIN` accounts or other branches. |
| `SALES` | Assigned branch only | POS sales, customer lookup/creation, money services (send/cash-out/other within authorized cash till), easy load, shift open/close/cash count, expenses (within authorized till/shift), handover/settlement submission, sales history & personal reports. Blocked from management-only actions and other branches. |

---

## 2. Module-by-Module Mapping (Frontend → API → Backend → PostgreSQL)

| Module / Submodule | Primary Frontend Screens (`src/app/`) | Backend Route Prefix (`/api/v1/...`) | Route File (`backend/src/routes/`) | Primary PostgreSQL Models |
| :--- | :--- | :--- | :--- | :--- |
| **Health & System** | App startup / status | `/health` | `health.ts` | DB connectivity check |
| **Auth & Sessions** | Login, Profile, Session Restore | `/auth` | `auth.ts` | `User`, `Session`, `AuditLog` |
| **Branches** | `branches-screen.tsx` | `/branches` | `branches.ts` | `Branch` |
| **Users** | `users-screen.tsx` | `/users` | `users.ts` | `User`, `AuditLog` |
| **Counters** | `counters-screen.tsx` | `/counters` | `counters.ts` | `Counter` |
| **Inventory & Stock** | `inventory-screen.tsx`, `inventory-add-product-page.tsx` | `/inventory` | `inventory.ts` | `Category`, `Brand`, `Unit`, `Product`, `BranchStock`, `InventoryDevice`, `FifoCostLayer`, `StockMovement`, `StockTransfer`, `StockCountSession` |
| **Suppliers & Purchases** | `purchases-screen.tsx` | `/purchases` | `purchases.ts` | `Supplier`, `Purchase`, `PurchaseLine`, `PurchaseReturn`, `PurchaseReturnLine`, `SupplierPayment`, `SupplierLedgerEntry` |
| **Accounts & Transfers** | `payment-accounts-screen.tsx`, `account-transfer-screen.tsx` | `/accounts` | `accounts.ts` | `PaymentAccount`, `AccountTransfer`, `AccountLedgerEntry` |
| **POS, Sales & Customers** | `sales-pos-screen.tsx`, `sales-management-screen.tsx`, `sales-history-screen.tsx`, `sales-home-screen.tsx` | `/sales` | `sales.ts` | `Customer`, `CustomerLedgerEntry`, `CustomerPayment`, `Sale`, `SaleLine`, `SalePayment`, `SaleReturn`, `SaleReturnLine` |
| **Money Services & AI Scanner** | `money-services-screen.tsx`, `sales-money-screen.tsx`, `fee-rules-screen.tsx` | `/money-services` | `moneyServices.ts` | `MoneyServiceProvider`, `MoneyServiceFeeRule`, `MoneyServiceFeeSlab`, `MoneyServiceDraft`, `MoneyServiceTransaction`, `MoneyServiceReversal`, `AIReceiptExtraction`, `AIUsageLog` |
| **Easy Load** | `easy-load-screen.tsx`, `sales-easy-load-screen.tsx` | `/money-services` (easy-load sub-routes) | `moneyServices.ts` | `EasyLoadNetwork`, `EasyLoadTransaction`, `EasyLoadVendor`, `EasyLoadPackage`, `EasyLoadVendorPurchase`, `EasyLoadVendorLedgerEntry` |
| **Expenses** | `expenses-management-screen.tsx`, `sales-expense-screen.tsx` | `/expenses` | `expenses.ts` | `ExpenseCategory`, `Expense`, `ExpenseReversal` |
| **Shifts & Settlements** | `shifts-screen.tsx`, `sales-shift-screen.tsx`, `sales-shift-close-page.tsx`, `sales-settlement-submit-page.tsx` | `/shifts` | `shifts.ts` | `Shift`, `ShiftCashCount`, `ShiftClosingSnapshot`, `CashHandover`, `AccountSettlement` |
| **Dashboards & Reports** | `dashboard-screen.tsx`, `reporting-center-screen.tsx`, `sales-reports-screen.tsx`, `sales-balance-screen.tsx` | `/reports` | `reports.ts` | Aggregated read queries across `Sale`, `Purchase`, `Expense`, `MoneyServiceTransaction`, `EasyLoadTransaction`, `AccountLedgerEntry`, `Shift`, `AccountSettlement` |

---

## 3. Remaining Mock Service References & `localStorage` Audit

### 3.1 `MockService` Call Counts in `src/app/`
Note: Many imports named `*MockService` in this repo were previously converted to **API-backed wrappers** or **shared TypeScript type/utility modules** during Phases 9.1–9.9. The raw call counts across `src/app/` are:

| Screen File | `*MockService` References | Priority for Follow-up Cleanup / Rename |
| :--- | :---: | :--- |
| `sales-home-screen.tsx` | 20 | High — verify all reads hit APIs; rename wrappers |
| `expenses-management-screen.tsx` | 17 | High |
| `sales-shift-screen.tsx` | 16 | High |
| `money-services-screen.tsx` | 15 | High |
| `sales-management-screen.tsx` | 15 | High |
| `sales-history-screen.tsx` | 15 | High |
| `router.tsx` | 15 | High — detail-page lookups |
| `purchases-screen.tsx` | 12 | Medium |
| `sales-expense-screen.tsx` | 12 | Medium |
| `inventory-screen.tsx` | 12 | Medium |
| `users-screen.tsx` | 11 | Medium |
| `payment-accounts-screen.tsx` | 11 | Medium |
| `sales-balance-screen.tsx` | 10 | Medium |
| `account-transfer-screen.tsx` | 10 | Medium |
| `easy-load-screen.tsx` | 9 | Low (updated in `e108fe3`) |
| `sales-money-screen.tsx` | 9 | Medium |
| `branches-screen.tsx` | 7 | Low |
| `sales-easy-load-screen.tsx` | 7 | Low |
| `inventory-add-product-page.tsx` | 4 | Low |
| `reporting-center-screen.tsx` | 2 | Low (updated in `e108fe3`) |
| `sales-pos-screen.tsx` | 2 | Low |
| `shifts-screen.tsx` | 2 | Low |
| `dashboard-screen.tsx` | 2 | Low |
| `counters-screen.tsx` | 1 | Low |

### 3.2 `localStorage` Usage in Runtime `src/` (excluding `src/tests/`)

| File | Occurrences | Classification |
| :--- | :---: | :--- |
| `authService.ts` | 10 | Legitimate — auth session / token persistence |
| `branchContext.tsx` | 3 | Legitimate — active branch UI preference |
| `apiClient.ts` | 1 | Legitimate — reading auth token header |
| `businessSettingsService.ts` | 3 | **Pending backend persistence** — settings stored locally |
| `appDataPersistence.ts` | 2 | **Legacy mock helper** — remove once all mock callers are retired |

---

## 4. PostgreSQL Database Audit (Read-Only)

Current record counts in `leghari_communication_db`:

| Model | Count | Observation |
| :--- | :---: | :--- |
| `auditLog` | 1332 | Includes historical automated test runs |
| `accountLedgerEntry` | 786 | Includes historical automated test runs |
| `paymentAccount` | 237 | Includes historical automated test runs |
| `stockMovement` | 232 | Includes historical automated test runs |
| `session` | 204 | Includes historical automated test runs |
| `user` | 204 | Includes historical automated test runs |
| `supplierLedgerEntry` | 156 | Includes historical automated test runs |
| `branch` | 128 | **Test fixture buildup**: e.g., `P5A-*`, `P5B-*`, `P6-*`, `P6A-*`, `P7-*`, `P7A-*`, `P8A-*`, `P8B-*` |
| `moneyServiceTransaction` | 124 | Includes historical automated test runs |
| `fifoCostLayer` | 123 | Includes historical automated test runs |
| `customerLedgerEntry` | 117 | Includes historical automated test runs |
| `purchase` / `purchaseLine` | 103 / 103 | Includes historical automated test runs |
| `sale` / `saleLine` | 99 / 99 | Includes historical automated test runs |
| `product` | 85 | Includes historical automated test runs |
| `branchStock` | 72 | Includes historical automated test runs |
| `salePayment` | 72 | Includes historical automated test runs |
| `brand` / `category` / `unit` / `supplier` | 58 each | Includes historical automated test runs |
| `shift` | 43 | Includes historical automated test runs |
| `shiftCashCount` | 33 | Includes historical automated test runs |
| `customer` / `expense` / `expenseCategory` | 31 each | Includes historical automated test runs |
| `customerPayment` | 30 | Includes historical automated test runs |
| `moneyServiceDraft` | 29 | Includes historical automated test runs |
| `easyLoadNetwork` / `easyLoadTransaction` | 24 / 24 | Includes historical automated test runs |
| `cashHandover` | 21 | Includes historical automated test runs |
| `saleReturn` / `saleReturnLine` | 20 / 20 | Includes historical automated test runs |
| `aIReceiptExtraction` / `aIUsageLog` | 14 each | Includes historical automated test runs |
| `moneyServiceFeeRule` / `moneyServiceProvider` / `moneyServiceReversal` | 14 each | Includes historical automated test runs |
| `accountSettlement` / `expenseReversal` / `shiftClosingSnapshot` | 11 each | Includes historical automated test runs |
| `accountTransfer` / `purchaseReturn` / `purchaseReturnLine` / `supplierPayment` | 10 each | Includes historical automated test runs |
| `counter` | 0 | No counters created yet |
| `easyLoadVendor` | 0 | No vendors created yet |
| `easyLoadPackage` | 0 | No packages created yet |
| `easyLoadVendorPurchase` | 0 | No vendor purchases yet |
| `easyLoadVendorLedgerEntry` | 0 | No vendor ledger entries yet |
| `inventoryDevice` | 0 | No IMEI/serialized devices created yet |
| `stockTransfer` | 0 | No branch transfers created yet |
| `stockCountSession` | 0 | No stock count sessions created yet |
| `moneyServiceFeeSlab` | 0 | No fee slabs created yet |

### Safe Demo/Test Record Cleanup Proposal (Not Executed)
1. **Back up** `leghari_communication_db` using `pg_dump` before any cleanup.
2. **Isolate future tests** to a dedicated `leghari_communication_test` database via `DATABASE_URL` in test scripts so dev/demo data stays clean.
3. **Selective cleanup (optional):** Identify non-production branches by code prefix (`P5A-`, `P5B-`, `P6-`, `P6A-`, `P7-`, `P7A-`, `P8A-`, `P8B-`) and delete only after user confirmation, or re-seed a clean database with only real branches and one `SUPER_ADMIN` account.

---

## 5. Actual Verification Results (Run in This Audit)

| Check | Command | Result |
| :--- | :--- | :--- |
| Prisma Schema Validation | `cd backend; npx.cmd prisma validate` | **PASS** — `The schema at prisma\schema.prisma is valid` |
| Prisma Migration Status | `cd backend; npx.cmd prisma migrate status` | **PASS** — `9 migrations found in prisma/migrations`, `Database schema is up to date!` |
| Frontend TypeScript Check | `npm.cmd run lint` (`tsc --noEmit`) | **PASS** — Exit code `0`, `0` errors |
| Frontend Production Build | `npm.cmd run build` (`vite build`) | **PASS** — Built in `3.27s` (`dist/assets/App-DkfTVyj5.js` 2.25 MB, `index.css` 97.78 kB) |
| Backend TypeScript Build | `cd backend; npm.cmd run build` (`tsc`) | **PASS** — Exit code `0`, `0` errors |
| Backend Unit Tests | `cd backend; npm.cmd test` (`tsx src/tests/phase1.test.ts`) | **PASS** — `PHASE 1 UNIT TESTS PASSED: Branch isolation and ALL read-only guards verified.` |
| Live Health Endpoint | `GET http://localhost:4010/api/v1/health` | **PASS** — `status: "ok", db: "connected"` |
| Live Frontend Server | `GET http://localhost:3000` | **PASS** — HTTP `200` |

---

## 6. Pending Issues

1. **Test fixture pollution in `leghari_communication_db`:** 128 branches and 204 users exist due to prior integration test runs writing to the dev database.
2. **Legacy `*MockService` naming:** Many `src/app/` screens still import files named `*MockService` (even when wired to APIs or used only for types). A systematic rename/cleanup pass is recommended in Phase B.
3. **`businessSettingsService.ts` uses `localStorage`:** No backend settings persistence table is wired yet for those 3 localStorage calls.
4. **`appDataPersistence.ts` still exists:** Legacy helper with 2 `localStorage` calls should be removed after verifying zero runtime callers.
5. **Vite bundle size warning:** `App-DkfTVyj5.js` is ~2.25 MB (528 kB gzip); consider route-level code splitting before production release.
6. **Vite config warning:** `__dirname` in `vite.config.ts:12` triggers a future-major deprecation warning (switch to `import.meta.dirname`).
7. **Full integration suites (`phase2`–`phase9`) not re-run in this audit** to avoid adding more fixture rows into `leghari_communication_db`.

---

## 7. Business Workflows, Manual Testing Steps & Report Effects

| Module | Simple Business Workflow | Step-by-Step Manual Test | Expected Result & Report Effect |
| :--- | :--- | :--- | :--- |
| **Auth & Branches** | Admin/Sales sign in → scoped to assigned branch; Super Admin can switch branch (`ALL` is read-only). | 1. Login as `SUPER_ADMIN`. 2. Select `ALL`. 3. Try posting a sale/expense. 4. Switch to a specific branch. | `ALL` blocks operational writes; selecting a branch enables posting. Logged in `AuditLog`. |
| **Inventory** | Create Category/Brand/Unit → Add Product → Receive Stock via Purchase or Opening Stock → Track FIFO & IMEI. | 1. Open Inventory → Add Product. 2. Reload page. 3. Check branch stock & movement history. | Product persists in PostgreSQL. Appears in POS and Inventory Valuation reports. |
| **Suppliers & Purchases** | Create Supplier → Post Purchase (Cash/Credit/Partial) → Update Stock + FIFO + Supplier Ledger + Account Ledger. | 1. Open Purchases → New Purchase. 2. Select product, qty, payment method. 3. Post & reload. | Stock increases, FIFO layer added, supplier payable/payment updates, cash/bank balance decreases. |
| **Accounts & Transfers** | Maintain Cash, Bank, JazzCash, Easypaisa, Easy Load wallets → Transfer between accounts with zero P&L impact. | 1. Open Account Transfer. 2. Transfer Rs. 1,000 Cash → JazzCash. 3. Check both account ledgers. | Source -1,000, Destination +1,000, combined balance unchanged, Income/Expense impact Rs. 0. |
| **POS & Sales** | Open Shift → Add products to cart → Select Cash/Digital/Credit/Split → Post Sale → Print 80mm Receipt. | 1. Login as `SALES`, ensure shift open. 2. Checkout 1 product in POS. 3. Check Invoice & Stock. | Sale recorded, stock deducted (FIFO COGS), payment account or customer receivable updated, shift cash updated. |
| **Money Services & Easy Load** | Send Money / Cash Out / Other Service / Easy Load → Principal moves between wallet & cash till; only Fee is revenue. | 1. Post Send Money (Principal Rs. 1,000, Fee Rs. 20). 2. Check Cash Till, Wallet & Reports. | Cash Till +1,020, Wallet -1,000, Service Fee Revenue +20. |
| **Expenses** | Record operational expense against authorized account/shift → Reverse if entered in error. | 1. Create Expense Rs. 200 (Cash). 2. Reload Expense list & check Cash Till. | Cash balance -200, Expense Report & P&L reflect -200. |
| **Shifts & Settlements** | Open Shift → Record Sales/Services/Expenses → Count Cash → Close Shift → Submit Handover/Settlement → Admin Approves. | 1. Close shift with counted cash. 2. Submit settlement. 3. Approve as `SUPER_ADMIN`. | Variance = Actual - Expected cash. Reflected in Shift Closing Snapshot & Settlement Report. |
