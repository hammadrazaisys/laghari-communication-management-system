# Laghari Communication Management System — Developer Business Flow & Calculation Handoff

**Document Status:** Extracted directly from the **Final Frozen Frontend Codebase** & authoritative V2 specifications (`agent.md`, `prd.md`, `trd.md`, `formula-and-calculation.md`, `skills.md`, `BACKEND_HANDOFF.md`)  
**Repository Baseline:** Branch `main` | Commit `6d7dc135845a057dac6ad3cf041079917bfb129e` | Tag `frontend-handoff-v1.0`  
**Verification Baseline:** `npm run lint` (`tsc --noEmit`) PASS | `24 / 24` test suites (`827` assertions) PASS | `npm run build` PASS | **Backend NOT started**  
**Source-of-Truth Priority (on any conflict):** `formula-and-calculation.md` > `prd.md` > `trd.md` > `agent.md` > `skills.md`, with exact current frontend ambiguities flagged explicitly rather than inventing rules.

---

## Table of Contents

- [1. System Overview](#1-system-overview)
- [2. Complete Role / Permission Matrix](#2-complete-role--permission-matrix)
- [3. Branch / User / Shift Flow](#3-branch--user--shift-flow)
- [4. Product / Inventory Master](#4-product--inventory-master)
- [5. Barcode Flow](#5-barcode-flow)
- [6. IMEI / Serial Flow](#6-imei--serial-flow)
- [7. FIFO Inventory Calculation](#7-fifo-inventory-calculation)
- [8. Purchase Flow](#8-purchase-flow)
- [9. Supplier Ledger](#9-supplier-ledger)
- [10. Product Return / Purchase Return](#10-product-return--purchase-return)
- [11. POS / Sales Flow](#11-pos--sales-flow)
- [12. Walk-In vs Registered Customer](#12-walk-in-vs-registered-customer)
- [13. Customer Receivables](#13-customer-receivables)
- [14. Customer Void Sale](#14-customer-void-sale)
- [15. Void Outstanding-First Formula](#15-void-outstanding-first-formula)
- [16. Void Stock Disposition](#16-void-stock-disposition)
- [17. Void Accounting / Report Effect](#17-void-accounting--report-effect)
- [18. Payment Accounts](#18-payment-accounts)
- [19. Money Service Flow](#19-money-service-flow)
- [20. Money Service Account Funding](#20-money-service-account-funding)
- [21. Camera / Receipt Scanner](#21-camera--receipt-scanner)
- [22. Product Barcode Scanner](#22-product-barcode-scanner)
- [23. AI Receipt Scanner](#23-ai-receipt-scanner)
- [24. Money Transfer Receipt Fields](#24-money-transfer-receipt-fields)
- [25. Easy Load / Mobile Load Architecture](#25-easy-load--mobile-load-architecture)
- [26. Easy Load Providers](#26-easy-load-providers)
- [27. Easy Load Wallet](#27-easy-load-wallet)
- [28. Easy Load Purchase Formula](#28-easy-load-purchase-formula)
- [29. Mobile Load Sale](#29-mobile-load-sale)
- [30. Mobile Package Flow](#30-mobile-package-flow)
- [31. Package / Load Profit](#31-package--load-profit)
- [32. Easy Load Receipt Scanner](#32-easy-load-receipt-scanner)
- [33. Easy Load Vendor Ledger](#33-easy-load-vendor-ledger)
- [34. Expense Flow](#34-expense-flow)
- [35. Cash Custody](#35-cash-custody)
- [36. Shift Cash / User Balance](#36-shift-cash--user-balance)
- [37. Settlement Flow](#37-settlement-flow)
- [38. Inter-Branch Cash Transfer](#38-inter-branch-cash-transfer)
- [39. Stock Transfer](#39-stock-transfer)
- [40. Account Transfer](#40-account-transfer)
- [41. Notifications](#41-notifications)
- [42. Dashboard](#42-dashboard)
- [43. Reporting Architecture](#43-reporting-architecture)
- [44. Financial Reports](#44-financial-reports)
- [45. Sales Reports](#45-sales-reports)
- [46. Inventory Reports](#46-inventory-reports)
- [47. Purchase / Supplier Reports](#47-purchase--supplier-reports)
- [48. Money Service Reports](#48-money-service-reports)
- [49. Easy Load Reports](#49-easy-load-reports)
- [50. Cash & Settlement Reports](#50-cash--settlement-reports)
- [51. Operating Profit Formula](#51-operating-profit-formula)
- [52. Trial Balance](#52-trial-balance)
- [53. Balance Sheet](#53-balance-sheet)
- [54. Chart of Accounts](#54-chart-of-accounts)
- [55. User / Actor Attribution](#55-user--actor-attribution)
- [56. Append-Only / History Rules](#56-append-only--history-rules)
- [57. Identity / Branch Snapshots](#57-identity--branch-snapshots)
- [58. Data Entities for Backend](#58-data-entities-for-backend)
- [59. Backend API Replacement Map](#59-backend-api-replacement-map)
- [60. Critical Backend Transaction Boundaries](#60-critical-backend-transaction-boundaries)
- [61. Idempotency / Duplicate Protection](#61-idempotency--duplicate-protection)
- [62. Validation Rules](#62-validation-rules)
- [63. Camera / Mobile Requirements](#63-camera--mobile-requirements)
- [64. Security / Audit Requirements](#64-security--audit-requirements)
- [65. Testing Contract](#65-testing-contract)
- [66. End-to-End Flow Map](#66-end-to-end-flow-map)
- [67. Final Developer Warnings](#67-final-developer-warnings)
- [68. Extraction Summary & Ambiguities Register](#68-extraction-summary--ambiguities-register)

---

## 1. System Overview

### Purpose of the System
Laghari Communication Management System is a multi-branch retail, mobile phone, accessory, telecom Easy Load / mobile package, customer Money Service, inventory, cash custody, supplier/customer ledger, and financial reporting platform for telecom and mobile shops (`PKR`, primary currency symbol `Rs`).

### Frontend Stack (As Frozen)
- **Web App:** React `^19.0.1`, React DOM `^19.0.1`, TypeScript `^7.0.2`, Vite `^8.3.0`, Tailwind CSS `^4.3.3` (`@tailwindcss/vite`)
- **Typography & UI:** Bundled `@fontsource/inter` (`400`, `500`, `600`, `700`) inherited globally with `tabular-nums`, `lucide-react` icons, `motion`, mobile-width frame (`MobileAppFrame`), 80mm print CSS (`@page { size: 80mm auto; margin: 0; }`, `~72–76mm` safe printable width).
- **Mobile Shell:** Capacitor `^8.6.3` (`@capacitor/android`, `@capacitor/app`, `@capacitor/filesystem`, `@capacitor/share`), Android Application ID `com.lagharicommunication.app`.
- **Excel Export / Import:** SheetJS `xlsx` `^0.18.5`.
- **Router:** Hash-based router (`src/app/router.tsx`) with RBAC resolver (`resolveRouteAccess` in `src/constants/routes.ts`).

### Current Local Service / Persistence Architecture
- The frontend currently operates entirely offline/locally without an active server.
- All domain logic lives in centralized TypeScript services (`src/services/*`) persisting state into `localStorage` via `loadPersistedData` / `savePersistedData` (`src/services/storage/appDataPersistence.ts`) under `lc_store_*` keys.
- First boot invokes `ensureCleanAppDataMigration()` (`APP_DATA_VERSION = 'CLEAN_HANDOFF_V1'`), wiping any prior seeded test data (`lc_test_apk_dataset_version`) and leaving **0 branches, 0 products, 0 customers, 0 suppliers, 0 transactions, 0 accounts/balances**, with **only one bootstrap Super Admin user** (`admin@gmail.com` / `admin@123`, `USR-SA-001`, `isProtected: true`).
- **Clean First-Run Runtime & Test-Only QA Fixture:** Normal runtime boots strictly empty under `CLEAN_HANDOFF_V1` (`1` protected `SUPER_ADMIN`, `0` branches, `0` operational records). Upgrading over a browser/device holding legacy `TEST_APK_DATASET_V1` or `QA_TEST_DATA_V2` storage clears obsolete seed data once via `ensureCleanAppDataMigration()`. Deterministic QA fixtures (`src/tests/fixtures/qaTestDataV2.ts`) remain strictly isolated under `src/tests/` and are never imported or executed at application startup.
- Read models (`dashboardMockService`, `accountingProjectionService`, `src/services/reports/*`, `notificationService`) are read-only and compute live values directly from posted canonical records.

### Future Backend Responsibility
- Target stack (`prd.md` / `trd.md`): **Node.js + Express.js + TypeScript + PostgreSQL (`NUMERIC(18,2)`)**.
- The backend must replace the `lc_store_*` mock services incrementally behind API endpoints while preserving:
  1. Server-side JWT/session authentication, password hashing (`bcrypt`), and strict server-derived RBAC & branch isolation.
  2. ACID database transactions across multi-ledger operational postings.
  3. Idempotency keys and duplicate-reference enforcement.
  4. Exact V2 FIFO, IMEI, Customer/Supplier Ledger, Money Service, Easy Load, Custody, and Accounting invariants.
  5. Backend-only storage of any real AI OCR API keys (such as `@google/genai` / Gemini credentials).
- **Out of Scope Rule:** Sales tax is permanently out of scope (`Tax Mode = NO_TAX`, `Tax Rate = 0`, `Tax Amount = 0`).

### Role & Branch Scoping Rules
- **3 Canonical Roles (`UserRole`):** `'SUPER_ADMIN' | 'ADMIN' | 'SALES'` (`Sales / Cashier`).
- **Protected Super Admin Rules:**
  - `USR-SA-001` carries `isProtected: true` and `role: 'SUPER_ADMIN'`.
  - `userMockService.toggleUserStatus` blocks deactivating `isProtected || role === 'SUPER_ADMIN'`.
  - `ADMIN` cannot create, edit, deactivate, reset passwords for, or delete `SUPER_ADMIN` or other `ADMIN` accounts.
  - `ADMIN` and `SALES` cannot manage fee rules (`feeRuleMockService`: `SUPER_ADMIN` only), branches (`branches` route: `SUPER_ADMIN` only), or global company branch comparison.
- **`ALL` Scope Read-Only Rule:**
  - `SUPER_ADMIN` defaults to `currentBranchId = 'ALL'` (`BranchContext`) to view company-wide Dashboards, Reports, Ledgers, and Branch Comparison (computed by aggregating each branch independently and summing results — never pooling branch ledgers first).
  - Operational writes (POS Sale, Void Sale, Purchase, Supplier Payment, Purchase Return, Opening Stock, Stock Movement/Adjustment, Money Service, Easy Load, Expense, Cash Transfer, Account Transfer, Customer Collection) **strictly reject `branchId = 'ALL'`**. A concrete active `branchId` must be resolved/selected before posting.
- **Admin Branch Restrictions:**
  - Locked to `session.assignedBranch` (`assignedBranchId`).
  - Cannot switch branches, view another branch's operational ledgers, or post into any branch other than `assignedBranchId`.
  - Manages only `SALES` users inside their assigned branch.
- **Sales / Cashier Restrictions:**
  - Locked to `session.assignedBranch` and the **Sales Portal (`#/sales/*`)**.
  - Blocked from `#/management/*`, supplier/vendor payables, purchases, opening stock, branch/admin setup, fee rule setup, and other users' drawers/custody (unless explicitly permitted where supported).

---

## 2. Complete Role / Permission Matrix

Roles defined in `src/constants/permissions.ts` (`SUPER_ADMIN_PERMISSIONS`, `ADMIN_PERMISSIONS`, `SALES_PERMISSIONS`) and enforced in `src/constants/routes.ts`, `src/utils/permissions.ts`, and domain services:

> **Important Note on Empty Permission Arrays (`Ambiguity #1` in Section 68):** In code, `hasPermission(session, p)` returns `true` unconditionally for `SUPER_ADMIN`. For `ADMIN` / `SALES`, `userMockService.addUser` may produce `permissions: []` if caller passes an empty array, and several `resolveRouteAccess` checks treat `perms.size === 0` as fallback-allowed on Management sub-routes (except `SALES` expenses). Backend RBAC must assign explicit permission sets or authoritative role defaults and reject unauthorized calls server-side.

| Module | Action | `SUPER_ADMIN` | `ADMIN` | `SALES` (Cashier) |
|---|---|---|---|---|
| **Dashboard & Overview** | View Single Branch / Global Comparison | Yes (`ALL` = sum of branches, or specific branch; `global-overview` / Branch Comparison = `SUPER_ADMIN` only) | Assigned branch only; blocked from `global-overview` | Blocked from Management Dashboard; uses `#/sales/home` |
| **Branches & Settings** | Create / Edit / Deactivate Branches, Fee Rules, Global Config | Yes (`SUPER_ADMIN` only; HQ `isMain` branch cannot be deactivated) | Blocked (`SUPER_ADMIN_ONLY_MANAGEMENT_ROUTES`: `branches`, `fee-rules`, `admin-management`, `global-overview`) | Blocked |
| **Users & Access** | Manage `SUPER_ADMIN` / `ADMIN` / `SALES` | Create/edit/reset/toggle `ADMIN` & `SALES`; protected `SUPER_ADMIN` cannot be deactivated | Create/edit/toggle/reset **only `SALES`** in `assignedBranchId`; cannot see or edit Admins/Super Admins | Blocked |
| **Inventory & Products** | View Stock / Cost / Margin | Yes (all or concrete branch) | Assigned branch only | Own branch POS stock qty/selling price (`VIEW_INVENTORY`); no cost/margin reports |
| **Inventory Onboarding** | Create Product / Opening Stock / Bulk Import | Concrete branch required (blocks `'ALL'`) | Assigned branch only | Blocked (`validateOpeningStockBranchAccess` throws) |
| **Stock Movements / Count / Transfer** | Adjust / Damage / Loss / Physical Count / Branch Transfer | Concrete branch required (`APPROVE_STOCK_ADJUSTMENT`, `APPROVE_PHYSICAL_COUNT`, Dispatch/Receive) | Assigned branch only (`fromBranchId` on dispatch, `toBranchId` on receipt) | Blocked from Management inventory adjustments/transfers |
| **Purchases & Suppliers** | Create Purchase / Pay Supplier / Product Return / Manage Suppliers | Concrete branch required for posting; view all/branch | Assigned branch only | Strictly blocked (Management-only: `SUPER_ADMIN` / `ADMIN`) |
| **POS & Retail Sales** | View / Create & Post Sale / Print 80mm Receipt | Yes — **concrete branch required** (`'ALL'` rejected) | Yes — assigned branch only (`ACTIVE` shift required) | Yes — assigned branch only (`ACTIVE` shift required) |
| **Customers & Collections** | Create Customer / Collect Specific Invoice / Total Balance | Yes — concrete branch required (`collectPayment` / `collectCustomerBalance`) | Assigned branch only | Yes — assigned branch (`CREATE_CUSTOMER`, `OPERATE_POS` / `CREATE_SALE`, `ACTIVE` shift required) |
| **Customer Void Sale** | Immediate `Void Sale` (`salesReturnMockService`) / Request Reversal | Yes — concrete branch matching invoice | Assigned branch matching invoice | Yes — own branch (requires `CREATE_SALES_RETURN` / `REQUEST_SALE_REVERSAL` at route) |
| **Sales Reversal Approval** | Approve / Reject `SalesReversalRequest` (`salesReversalMockService`) | Yes — **no self-approval** | Assigned branch only — **no self-approval** | Blocked (`APPROVE_SALE_REVERSAL` denied) |
| **Money Services** | Post `SEND_MONEY` / `CASH_OUT` / `SERVICE_TRANSFER` | Concrete branch + `ACTIVE` shift | Assigned branch + `ACTIVE` shift | Assigned branch + `ACTIVE` shift |
| **Money Service Reversal** | Request / Approve / Reject | Request & Approve (**no self-approval** enforced in UI/workflow policy) | Request & Approve in assigned branch | Request (`REQUEST_MONEY_REVERSAL`); cannot approve (`APPROVE_MONEY_REVERSAL` denied) |
| **Easy Load & Packages** | Manage Providers / Packages / Vendors / Load Purchases / Vendor Returns | Yes (`SUPER_ADMIN` / `ADMIN` only; concrete branch for postings) | Assigned branch only | Blocked from provider/package/vendor/purchase management |
| **Easy Load Sales & Customer Refund** | Post Load/Package Sale (`SALES`/`ADMIN`/`SUPER_ADMIN`), Post Refund/Reversal | Concrete branch + `ACTIVE` shift for sale; Approve reversal/refund | Assigned branch + `ACTIVE` shift for sale; Approve reversal/refund | Post Easy Load/Package Sale & Request Reversal in assigned branch; cannot approve reversal/refund |
| **Payment Accounts & Shared Masters** | Create/Edit Accounts & Shared Multi-Branch Masters | Yes (concrete branch or shared multi-branch master creation) | View/Manage assigned branch operational accounts | Own assigned cash drawer / POS tender selection only |
| **Account Transfers** | Same-branch (`executeTransfer`) / Shared Allocation (`executeSharedBranchAllocationTransfer`) | Both; `executeSharedBranchAllocationTransfer` is `SUPER_ADMIN` only | Same-branch (`assignedBranchId`) only | Blocked |
| **Inter-Branch Cash Transfer** | Draft / Dispatch / Receive / Cancel-Reverse | Dispatch (`fromBranch`) & Receive (`toBranch`) | Dispatch only from own branch; Receive only at own branch | Blocked |
| **Shifts & Counters** | Start / Close Shift / Review Shift (`APPROVED` / `RETURNED`) | Manage Counters; Start/Close own shift; Review shifts | Manage own branch counters; Start/Close/Review branch shifts | Start/Close own shift (`#/sales/my-shift`), cannot review/approve shifts |
| **Settlements** | Submit Settlement / Accept (`ACCEPTED` / `PARTIALLY_ACCEPTED`) / Reject | Accept/Reject (any branch, **never self-approve**) | Accept/Reject in assigned branch (**never self-approve**) | Submit from assigned `PHYSICAL_CASH` account & shift; **cannot accept/reject** |
| **Operating Expenses** | Create / Approve (> threshold) / Reverse | Concrete branch required; Approve/Reverse | Assigned branch only | Create & view in assigned branch (`CREATE_EXPENSE`, `VIEW_EXPENSES`); cannot approve > threshold without permission |
| **Reports (7 Families)** | Management Reports / Branch Comparison / My Reports | All 7 families + Branch Comparison (`ALL` or branch) | All 7 families for `assignedBranchId` (blocked from cross-branch / cost-profit restricted views per permissions) | `#/sales/my-reports` (`VIEW_MY_REPORTS` — own sales, services, custody, shift) |

---

## 3. Branch / User / Shift Flow

### Flow 3.1 Branch Management (`branchMockService`, `counterMockService`)
- **INPUT:** `{ name, code, city, address?, phone?, openingDate?, defaultCounterName?, notes? }`
- **VALIDATION:**
  - Actor must be `SUPER_ADMIN` (`resolveRouteAccess` / `branches` module guard; Note: `branchMockService` itself does not take an actor param, so route/UI enforces role—backend MUST enforce `SUPER_ADMIN` on API).
  - Non-empty `name`, `code`, `city`.
  - Unique `code` (case-insensitive after `.trim().toUpperCase()`).
  - Deactivation blocks HQ main branch (`branch.isMain === true` throws `'The HQ Main Branch cannot be deactivated.'`).
- **BUSINESS LOGIC & DATA EFFECT:**
  - Creates `Branch` with `id = BR-00{N}`, `status: 'ACTIVE'`, `isMain: false`, `defaultCounterName: defaultCounterName || 'Counter 1'`.
  - Counters (`counterMockService`) belong to a concrete `branchId` (`CTR-001`...) with `status: 'ACTIVE' | 'INACTIVE'` and optional cashier attribution (`assignedCashierId`, `assignedCashierName`). Management's Shifts & Counters screen (`#/management/shifts`) exposes only `Shifts` and `Counters` tabs without review/variance or settlement accounting clutter.
- **ACCOUNTING / REPORT EFFECT:** Branches govern every downstream `branchId` partition in ledgers, Trial Balance, Balance Sheet, Dashboard `ALL` branch-by-branch summation, and Branch Comparison. Historical records keep their `branchId` and are never moved when a branch is renamed or deactivated.
- **ROLE / BRANCH SCOPE:** `SUPER_ADMIN` only for branch creation/edits; `ADMIN` manages counters only in `assignedBranchId`.

### Flow 3.2 User Creation, Authentication & Assignment (`userMockService`, `authService`, `mockAuthRepository`)
- **INPUT:**
  - Create User: `{ fullName, username, password?, phone, email?, role, branchId / assignedBranchId, status, loginEnabled, permissions? }`
  - Login: `{ username (or email), password, role?, branchId?, rememberMe? }`
- **VALIDATION:**
  - Actor creating user: `SALES` rejected (`'Sales personnel cannot create user accounts.'`); `ADMIN` rejected unless `data.role === 'SALES'` AND target branch equals `actorUser.assignedBranchId`.
  - Required fields: `fullName`, `username`, `phone`, unique `username` (case-insensitive), `assignedBranchId` for non-`SUPER_ADMIN`.
  - Auth login checks one canonical `userMockService` store: password match, `status === 'ACTIVE'`, `loginEnabled !== false`, role match (if specified), assigned branch check for non-`SUPER_ADMIN`.
  - Deactivating protected Super Admin (`isProtected || role === 'SUPER_ADMIN'`) is blocked (`'Protected Super Admin accounts cannot be deactivated.'`).
- **BUSINESS LOGIC & DATA EFFECT:**
  - User IDs: `USR-AD-{N}` or `USR-SL-{N}` (seeded Super Admin is `USR-SA-001`). Default password on create if omitted: `'Pass@123'`.
  - Session storage: `rememberMe === true` stores in `localStorage` (`lc_auth_session`); `rememberMe === false` stores in `sessionStorage` so a full browser/app restart does not restore a non-remembered session (`lc_remember_me = 'false'`).
  - `restoreSession()` validates token + reloads latest status, role, permissions, and branch from `userMockService`.
- **ACCOUNTING / REPORT EFFECT:** None directly; governs every `actorUserId` / `createdBy` / `custodianUserId` attribution on financial records and `User Cash` reports.
- **ROLE / BRANCH SCOPE:** Single canonical repository shared by Auth and User Management. Any status deactivation, permission edit, or password reset takes immediate effect on auth restoration and login.

### Flow 3.3 Shift Lifecycle (`shiftMockService`)
- **INPUT:**
  - Start Shift (`startShift`): `{ userId, userName, userRole, branchId, branchName, counterId, counterName, shiftType ('MORNING' | 'EVENING' | ...), openingBalances: { cash, jazzCash, easyPaisa, loadWallet, accounts? }, carryForwardMeta? }`
  - Close Shift (`closeShift`): `{ shiftId, actualCash, actualJazzCash?, actualEasyPaisa?, actualLoadWallet?, varianceReason?, notes? }`
  - Review Shift (`reviewShift`): `{ shiftId, decision: 'APPROVED' | 'RETURNED', reviewerName, notes? }`
- **VALIDATION:**
  - `startShift`: blocks if user already has a shift with `status === 'ACTIVE'`.
  - `closeShift`: requires `shift.status === 'ACTIVE'`. Computes unsigned tolerance variance:
    $$\text{totalAbsVar} = |\text{cashVar}| + |\text{jcVar}| + |\text{epVar}| + |\text{loadVar}|$$
    If $\text{totalAbsVar} > \text{SHIFT\_VARIANCE\_TOLERANCE}$ (`100` PKR), a non-empty `varianceReason` is mandatory.
- **BUSINESS LOGIC & DATA EFFECT:**
  - Opening Carry Forward: `getSuggestedOpeningCarry(userId, branchId)` inspects the user's latest closed/reviewed shift and carries forward non-negative remaining cash (`expectedBalances.cash`) plus wallet balances, tagging `carryForwardMeta` (`source: 'PRIOR_SHIFT_CARRY' | 'MANUAL_OVERRIDE'`, prior shift link, actor, timestamp).
  - During `ACTIVE` shift, cash/digital POS sales, customer collections, Money Service inflows/outflows, Easy Load cash/digital receipts, and counter cash expenses update `expectedBalances` (`cash` clamped `>= 0` in current mock).
  - On close: stores `actualBalances`, computes signed `variances` (`Actual - Expected`), sets `status = 'PENDING_REVIEW'`, `closedAt = nowIso`.
  - On settlement acceptance: `recordShiftSettlementEffect(shiftId, acceptedCashOut)` deducts accepted handover cash from `expectedBalances.cash`.
- **ACCOUNTING / REPORT EFFECT:** Does **not** create revenue or expense. Feeds `Shift Reconciliation` reports, Dashboard `Active Shifts` and `Cash Variance` KPIs, and `DailyReconciliationService`.
- **ROLE / BRANCH SCOPE:** `SALES` operates own shift (`#/sales/my-shift`, `#/sales/my-shift/close`) in `assignedBranchId`; `ADMIN`/`SUPER_ADMIN` configure branch shifts (`Shift Name`, `Branch`, `Start Time`, `End Time`, `Assigned Users`, `Status`) and manage counters (`#/management/shifts`), while shift cash reconciliation & settlements remain inside **Cash & Settlements** (`#/management/accounts`). Transaction services validate `shift.status === 'ACTIVE'`, `shift.branchId === branchId`, and user ownership where required.

---

## 4. Product / Inventory Master

### Canonical Architecture
- **No Direct Stock Quantity Editing:** `Product` holds no editable `stockQuantity` field. On-hand stock is always derived from `StockMovement`, `InventoryFifoLayer` (non-serialized), and `InventoryDevice` (serialized) (`inventoryStockService`).
- **Product Master (`productMockService.ts`):**
  - Core fields: `{ id, sku, barcode?, name, categoryId, brandId, model?, unitId, productType: 'ACCESSORY' | 'NEW_PHONE' | 'USED_PHONE' | 'OTHER', description?, defaultPurchaseCost, defaultSalePrice, reorderLevel, imeiTracking: boolean, serialTracking: boolean, status: 'ACTIVE' | 'INACTIVE', createdAt, createdBy, updatedAt, updatedBy }`.
  - **Categories (`productCategoryMockService`), Brands (`brandMockService`), Units (`unitMockService`):** User-editable master lists with default mobile-shop seed masters (9 categories, 9 brands, 4 units) usable across branches.
  - **Price Snapshot Policy:** `defaultPurchaseCost` and `defaultSalePrice` act only as defaults in Purchase/POS forms. Posted invoices snapshot actual `unitSalePrice`; FIFO layers and `InventoryDevice.purchaseCostSnapshot` preserve historical acquisition costs.
- **Opening Stock (`inventoryOnboardingService` & `inventoryBulkImportService`):**
  - Supports single-product onboarding (`POST /onboarding` equivalent) and `.csv`/`.xlsx` bulk import (`16` template columns).
  - **INPUT → VALIDATION:** Concrete `branchId` required (`'ALL'` rejected); `ADMIN` locked to `assignedBranchId`; `SALES` blocked; `imeiTracking` with `openingQuantity > 0` requires exact `imei1` (`length >= 8`), unique `imei1`/`imei2`/`serialNumber`, and per-unit cost; bulk import blocked if `errorCount > 0`.
  - **DATA & ACCOUNTING EFFECT:** Creates `Product` (if new), registers `InventoryDevice` (`AVAILABLE`, `sourceType: 'OPENING_STOCK'`) for serialized or creates `OPENING_STOCK` FIFO layer for non-serialized, and posts `OPENING_STOCK_IN` stock movement. Projects `OPENING_BASELINE` (`Dr 1050 Inventory Asset`, `Cr 3010 Opening Equity`). Creates **zero** Purchase or Supplier Payable rows.
- **Branch Stock Ownership & Low Stock (`inventoryStockService`, `inventoryAlertService`):**
  - Stock is tracked per `(branchId, productId)`.
  - `stockStatus`: `'INACTIVE'` (product inactive) | `'OUT_OF_STOCK'` (`availableQuantity <= 0`) | `'LOW_STOCK'` (`availableQuantity <= product.reorderLevel`) | `'IN_STOCK'`.
- **Damage, Loss & Adjustments (`stockMovementMockService`, `StockAdjustmentModal`):**
  - Uses explicit movement types (`DAMAGE_OUT`, `LOSS_OUT`, `ADJUSTMENT_IN`, `ADJUSTMENT_OUT`) with mandatory detailed reason notes.
  - Serialized `DAMAGE_OUT` moves device `stockStatus` from `AVAILABLE` to `DAMAGED`. Non-serialized `DAMAGE_OUT` consumes oldest FIFO layers.
  - Writes-off historical cost to COA `5030 Inventory Damage, Loss & Write-Off` (`Cr 1050 Inventory Asset`).
- **Expiry & Quarantine Support (Observed in Code):**
  - **Expiry:** **NOT implemented** in the frozen codebase (no expiry date or batch expiry alert fields exist on `Product`, `InventoryFifoLayer`, or `InventoryDevice`).
  - **Quarantine:** There is no separate `'QUARANTINE'` enum/warehouse status. Damaged returned or written-off items are excluded from sellable stock (`availableQuantity` / FIFO layers) via serialized `DeviceStockStatus = 'DAMAGED'` or non-serialized `DAMAGE_OUT` / `DAMAGED_RETURN` write-offs.
- **ROLE / BRANCH SCOPE:** `SUPER_ADMIN` (concrete branch for opening stock/adjustments) & `ADMIN` (assigned branch). `SALES` can read branch stock (`VIEW_INVENTORY`) for POS without creating products, opening stock, or manual adjustments.

---

## 5. Barcode Flow

### Product Barcode vs IMEI / Serial Number (Critical Distinction)

| Dimension | Product Barcode (`product.barcode`) | IMEI / Serial Number (`InventoryDevice.imei1/imei2/serialNumber`) |
|---|---|---|
| **Scope** | Maps to a **Product / SKU** (many physical units share one product barcode) | Maps to **one single physical unit/handset** |
| **Usage** | Identifies the product model in POS cart lookup, Inventory search, and printed 1D shelf/box stickers | Uniquely identifies an individual phone (`AVAILABLE`, `IN_TRANSIT`, `SOLD`, `DAMAGED`, `LOST`, `RETURNED_TO_SUPPLIER`) with its own exact acquisition cost |
| **Coexistence Rule** | Internal or manufacturer product barcodes **never override or replace** IMEI tracking on serialized items (`imeiTracking = true`) | Serialized phones always require exact IMEI selection on Sale, Void, Return, Purchase, Physical Count, and Transfer |

### Complete Barcode Architecture (`productMockService.ts`, `barcodeCode128.ts`, `barcode-label-print-modal.tsx`, `unified-scanner-view.tsx`)
1. **Creation & Uniqueness:**
   - Users may type an existing manufacturer **Manual Barcode** or auto-generate one (`generateUniqueBarcode`).
   - Format on auto-generation: `LGC-${CLEAN_CODE_MAX8}-${4-digit sequence}` (e.g., `LGC-ACC0001-0001`; note `addProduct()` calls `generateUniqueBarcode()` defaulting prefix to `PRD` unless `ensureProductBarcode` / Add Product UI passes `product.sku`).
   - Uniqueness check (`isBarcodeTaken`): trimmed, case-insensitive uniqueness enforced across all products in `addProduct()`, `updateProduct()`, `inventoryOnboardingService`, and `inventoryBulkImportService`.
2. **CODE128 Generation (`src/utils/barcodeCode128.ts`):**
   - `encodeCode128SvgData(rawValue)` implements pure **CODE128 Set B** encoding (ASCII `32..126`, start code `104`, modulo `103` weighted checksum, stop pattern `106` `'2331112'`), rendering crisp SVG barcode strips (`BarcodeLabelPrintModal`) with configurable copies (`1..50`), business header, price, and optional single IMEI text. Printing uses browser print with **zero** stock/financial writes.
3. **Camera Scanning & Manual Barcode Entry (`UnifiedScannerView`):**
   - In `PRODUCT_BARCODE` mode, live `<video>` frames are scanned every `550ms` via native `window.BarcodeDetector` (`code_128`, `code_39`, `ean_13`, `ean_8`, `upc_a`, `upc_e`, `qr_code`).
   - Manual fallback text box accepts typed/USB-scanner barcode, SKU, or IMEI input.
4. **Lookup Resolution (`lookupProductOrImei`):**
   - **Step 1 — Check IMEI/Serial first:** Calls `inventoryDeviceMockService.getDeviceByImeiOrSerial(code)`.
     - If device exists: verifies linked product is `ACTIVE`, `device.branchId === operationalBranchId`, and `device.stockStatus === 'AVAILABLE'`. On mismatch (sold, damaged, wrong branch, missing product), shows clear error (`Device ... is SOLD` / `belongs to branch ...`) with **zero mutation**.
   - **Step 2 — Check Product Barcode / SKU fallback:** Calls `productMockService.getProductByBarcode(code) || productMockService.getProductBySku(code)`.
     - Verifies product is `ACTIVE` and checks branch stock (`availableQty > 0`).
   - **Step 3 — Unknown Barcode Behavior:** Displays `'No active product, SKU, or IMEI found matching "...". No stock or cart change made.'` with zero side effects.
5. **POS Handoff (`posCartService.setPendingScanCode`):**
   - Stores pending code cleanly and navigates to POS (`#/sales/pos` or `#/management/sales`), where POS resolves the code directly into cart quantity (non-serialized) or opens IMEI selection / auto-selects the scanned `AVAILABLE` handset (serialized).

---

## 6. IMEI / Serial Flow

### Lifecycle & State Machine (`inventoryDeviceMockService.ts`, `src/types/inventory.ts`)
- **Valid `DeviceStockStatus` values:**
  - `'AVAILABLE'` — in active branch stock, sellable/transferable/returnable to supplier.
  - `'IN_TRANSIT'` — dispatched via `branchStockTransferMockService.dispatchTransfer`, awaiting destination receipt.
  - `'SOLD'` — sold on a posted POS invoice.
  - `'DAMAGED'` — marked damaged via `DAMAGE_OUT` stock movement or customer `DAMAGED_RETURN` Void Sale.
  - `'LOST'` — marked lost via `LOSS_OUT` or physical count deficit (`RECONCILIATION_OUT`).
  - `'RETURNED_TO_SUPPLIER'` — returned to vendor via `purchaseReturnMockService` (`SUPPLIER_RETURN_OUT`).
- **Acquisition & Uniqueness:**
  - Acquired via `OPENING_STOCK` (`inventoryOnboardingService` / `inventoryBulkImportService`), `PURCHASE` (`purchaseMockService`), or controlled `ADJUSTMENT_IN`.
  - Global uniqueness enforced on `imei1` (against all `imei1` & `imei2`), `imei2` (against all `imei1` & `imei2`), and `serialNumber` (case-insensitive). Duplicate IMEIs are rejected before posting.
  - Every unit captures immutable `purchaseCostSnapshot` (exact acquisition unit cost), `salePriceSnapshot`, `condition` (`NEW` | `USED`), `grade?`, `sourceType`, `sourceReference`, and appends `DeviceHistoryEvent` entries on every state transition.
- **Exact Specific Costing Rule (CRITICAL):**
  - **Serialized/IMEI COGS MUST ALWAYS use exact unit acquisition cost (`purchaseCostSnapshot`) per sold device:**
    $$\text{Serialized Line COGS} = \sum_{d \in \text{soldDevices}} \text{Cost}(d)$$
  - **Never use FIFO average cost, Moving Weighted Average (WAC), or `quantity × lastDeviceCost`.**
  - Example: Selling IMEI A (`Rs 40,000`) + IMEI B (`Rs 42,000`) on one line yields exact `COGS = 40,000 + 42,000 = 82,000`.
- **State Transitions Across Workflows:**
  - **POS Sale:** `AVAILABLE` $\rightarrow$ `SOLD` (`branchId` stays sale branch).
  - **Customer Void (`RETURN_TO_STOCK` / Reversal):** `SOLD` $\rightarrow$ `AVAILABLE` at original `purchaseCostSnapshot`.
  - **Customer Void (`DAMAGED_RETURN`):** `SOLD` $\rightarrow$ `DAMAGED` (no sellable inventory increase; `damagedWriteOffCost = purchaseCostSnapshot`).
  - **Supplier Product Return:** `AVAILABLE` $\rightarrow$ `RETURNED_TO_SUPPLIER` (never `LOST`).
  - **Stock Transfer:** Dispatch `AVAILABLE` $\rightarrow$ `IN_TRANSIT` (at source); Receipt `IN_TRANSIT` $\rightarrow$ `AVAILABLE` at `toBranchId`, preserving exact `purchaseCostSnapshot`.

---

## 7. FIFO Inventory Calculation

### Perpetual Branch-Isolated FIFO (`fifoLayerService.ts`)
- **Scope:** Applies **only** to non-serialized stock (`imeiTracking = false`).
- **Layer Schema (`InventoryFifoLayer`):** `{ layerId, branchId, productId, sourceType, sourceId, sourceMovementId?, originalAcquisitionDate, quantityReceived, quantityRemaining, unitAcquisitionCost, createdAt, notes? }`.
- **Consumption Ordering (`compareLayersFifo`):** Active layers in `(branchId, productId)` with `quantityRemaining > 0` are consumed strictly oldest-first by:
  1. `originalAcquisitionDate` ascending (`Date.parse`)
  2. `originalAcquisitionDate` string comparison
  3. `layerId` ascending
- **No Negative Stock:** Pre-validates `sum(quantityRemaining) >= requestedQty`. Insufficient stock rejects atomically with zero partial deductions. Moving Weighted Average (WAC) is **prohibited**.

### Golden Worked Example
1. Purchase Lot `L1`: `10 units @ Rs 1,000` (`total = 10,000`)
2. Purchase Lot `L2`: `10 units @ Rs 1,200` (`total = 12,000`) -> Inventory = `20 units`, Value = `22,000`.
3. POS Sell `12 units`:
   - Consumes `10 × 1,000 = 10,000` from `L1` (`L1.quantityRemaining = 0`)
   - Consumes `2 × 1,200 = 2,400` from `L2` (`L2.quantityRemaining = 8`)
   - **COGS** = `10 × 1,000 + 2 × 1,200 = 12,400`
   - **Remaining Inventory** = `8 × 1,200 = 9,600`

### Lifecycle Behavior Across All Stock Workflows
- **Purchase In / Opening Stock (`PURCHASE_IN`, `OPENING_STOCK_IN`):** Creates immutable FIFO layer with exact unit cost and acquisition timestamp.
- **POS Sale (`POS_SALE_OUT`):** Consumes oldest layers and stores exact `consumedLayers: [{ layerId, quantity, unitCost, originalAcquisitionDate }]` on both `StockMovement` and `SalesInvoiceLine`.
- **Customer Void Restoration (`CUSTOMER_RETURN_IN`):** Uses `allocateReturnLayers` + `restoreReturnedLayers` against the original line's `consumedLayers` (offset by prior returned quantity) to restore exact historical sold costs onto original layers (or linked `CUSTOMER_RETURN` restoration layer carrying exact historical `unitAcquisitionCost` & `originalAcquisitionDate`) — **never** uses current master purchase cost.
- **Supplier Return (`SUPPLIER_RETURN_OUT`):** Passes `sourcePurchaseId = purchase.purchaseNo`, prioritizing remaining layers from that originating purchase (`l.sourceId === sourcePurchaseId`) first before falling back to oldest branch layers.
- **Branch Transfer (`BRANCH_TRANSFER_OUT` $\rightarrow$ `BRANCH_TRANSFER_IN`):** Source dispatches oldest layers and captures `transferredLots`; destination creates new `BRANCH_TRANSFER_IN` FIFO layers **only on receipt**, preserving each lot's exact historical `unitAcquisitionCost` and `originalAcquisitionDate`.
- **Damage / Loss / Deficit Count (`DAMAGE_OUT`, `LOSS_OUT`, `ADJUSTMENT_OUT`, `RECONCILIATION_OUT`):** Consumes oldest remaining FIFO layers at historical cost and writes off to COA `5030`.

---

## 8. Purchase Flow

**Canonical Service:** `purchaseMockService.ts` + `purchaseCalculationService.ts`

- **INPUT:** `{ supplierId, supplierInvoiceNo, purchaseDate, branchId, paymentMode ('CASH' | 'ONLINE' | 'CREDIT' | 'PARTIAL'), paidAmount, paymentAccountId?, discount, tax (0), otherCosts, items: [{ productId, quantity, unitCost, lineDiscount?, devices?: [{ imei1, imei2?, serialNumber?, condition, grade?, unitCost, intendedSalePrice? }] }], notes?, attachmentRef?, enteredBy, userId }`.
- **VALIDATION:**
  - Concrete `branchId` required (`'ALL'` rejected); `ADMIN` locked to `assignedBranchId`; `SALES` blocked.
  - Active `Supplier` required; `items.length > 0`; `quantity > 0`; `unitCost >= 0`.
  - If serialized (`imeiTracking`): `devices.length === quantity`, all `imei1 >= 8`, unique IMEIs/serials globally and within batch.
  - Payment modes:
    - `CASH` / `ONLINE`: forces `paidAmount = grandTotal`, `outstandingAmount = 0`, requires active non-`LOAD_WALLET` `paymentAccountId` in `branchId` with sufficient balance (`currentBalance >= grandTotal || allowNegativeBalance`).
    - `CREDIT`: forces `paidAmount = 0`, `outstandingAmount = grandTotal`.
    - `PARTIAL`: requires `0 < paidAmount < grandTotal` and active same-branch non-`LOAD_WALLET` `paymentAccountId` with sufficient balance.
- **BUSINESS LOGIC:**
  - `Line Gross = qty * unitCost`; `Line Total = max(0, Line Gross - lineDiscount + tax + otherCost)`.
  - `Grand Total = max(0, subtotal - discount + tax + otherCosts)`; `Outstanding = max(0, grandTotal - paidAmount)`.
- **DATA EFFECT:**
  - Generates `PUR-YYYY-NNNN` (`status`: `'PAID' | 'CREDIT' | 'PARTIALLY_PAID'`).
  - Serialized: registers `InventoryDevice` (`AVAILABLE`, `purchaseCostSnapshot = d.unitCost`) + posts `PURCHASE_IN` movements. Non-serialized: posts `PURCHASE_IN` creating FIFO layers. Updates `product.defaultPurchaseCost` to `item.unitCost`.
  - If `paidAmount > 0`: deducts `paymentAccount` and appends `PURCHASE_PAYMENT` (`MONEY_OUT`) to `accountLedgerMockService`.
  - Posts to `supplierLedgerMockService`: `CREDIT_PURCHASE` (`credit: grandTotal`) and, if `paidAmount > 0`, `SUPPLIER_PAYMENT` (`debit: paidAmount`).
- **ACCOUNTING EFFECT:**
  - `Dr 1050 Inventory Asset` = `grandTotal`
  - `Cr 1010/1020/1030 Payment Account` = `paidAmount` (if `> 0`)
  - `Cr 2010 Supplier Payables` = `outstandingAmount` (if `> 0`)
  - **CRITICAL:** **Purchase $\ne$ Operating Expense.** **Supplier Payment $\ne$ Operating Expense.** Zero P&L expense impact at purchase time.
- **REPORT EFFECT:** Appears in Purchases & Suppliers (`Purchases`, `Suppliers`, `Payments`), Inventory (`Stock`, `Movement`, `FIFO / IMEI`), Accounts (`Account Ledger`), `Balance Sheet` (`1050` up, Cash/Bank down / `2010` up), and `Dashboard` (`Total Supplier Payables`, `FIFO Inventory Cost Value`, Cash/Digital balances).
- **ROLE / BRANCH SCOPE:** `SUPER_ADMIN` (concrete branch required) and `ADMIN` (own branch). `SALES` strictly blocked.

---

## 9. Supplier Ledger

**Canonical Services:** `supplierLedgerMockService.ts`, `supplierPaymentMockService.ts`, `supplierMockService.ts`

### Formula & Sign Convention
$$\text{Closing Supplier Balance} = \text{Opening Payable} + \text{Credit Purchases} - \text{Supplier Payments} - \text{Purchase Returns / Credits} + \text{Adjustment Credits} - \text{Adjustment Debits}$$
- **`credit`** increases liability owed to supplier (`OPENING_BALANCE` if payable, `CREDIT_PURCHASE`, `ADJUSTMENT_CREDIT`).
- **`debit`** decreases liability (`SUPPLIER_PAYMENT`, `PURCHASE_RETURN`, `ADJUSTMENT_DEBIT`, or opening advance).
- **Positive Closing Balance (`> 0`):** **Supplier Payable** (business owes supplier — COA `2010`).
- **Negative Closing Balance (`< 0`):** **Supplier Advance** (supplier owes business credit — `abs(balance)`, COA `1070`).

### Branch Isolation (No Cross-Branch Netting)
- `getSupplierBalance(supplierId, branchId)` partitions strictly by `(supplierId, branchId)`.
- When aggregating `'ALL'` branches:
  - `Total Supplier Payables` = $\sum_{(s,b)} \max(0, \text{Balance}(s, b))$
  - `Total Supplier Advances` = $\sum_{(s,b)} \max(0, -\text{Balance}(s, b))$
- An advance with Supplier S at Branch A **never** reduces a payable to Supplier S at Branch B.
- **Supplier Payment Invariant (`supplierPaymentMockService.postPayment`):**
  - Debits branch payment account (`accountLedger`: `SUPPLIER_PAYMENT` `MONEY_OUT`) and posts single `SUPPLIER_PAYMENT` `debit` in `supplierLedgerMockService`.
  - **Supplier Payment $\ne$ Operating Expense** (`Dr 2010 Supplier Payables`, `Cr Payment Account`).
  - Running balance decreases **once** (never double-subtracted). Unless `allowAdvance = true`, overpaying beyond payable is rejected.
- **Dashboard & Report Links:** Dashboard `Total Supplier Payables` (`2010`), Reporting Center -> `Purchases & Suppliers` (`Suppliers`, `Payments`), clickable `SupplierDetailModal` (`Overview`, `Purchases`, `Payments`, `Product Returns`, and simplified 5-metric `Ledger`: Opening Balance, Purchases, Payments, Product Returns, Closing Supplier Payable/Advance, operational rows `Date | Reference | Type | Debit | Credit | Running Balance | Processed By` with zero internal COA metadata) & `SupplierStatementModal`.

---

## 10. Product Return / Purchase Return

**Terminology Rule:** Supplier-side return is strictly named **Product Return / Purchase Return** (`purchaseReturnMockService.ts`), completely separate from customer **Void Sale** (`salesReturnMockService.ts`).

- **INPUT:** `{ purchaseId, branchId, resolutionMode ('SUPPLIER_CREDIT' | 'IMMEDIATE_REFUND'), receivingAccountId?, items: [{ purchaseLineId?, productId, quantity, deviceIds? }], reason, notes?, userId, userName, idempotencyKey? }`.
- **VALIDATION:**
  - Concrete `branchId` matching `purchase.branchId`; active `SUPER_ADMIN` or branch-matched `ADMIN` (`SALES` blocked).
  - Purchase exists; `items.length > 0`; `reason` required.
  - Line matched via `purchaseLineId` (mandatory if duplicate product lines exist on purchase); `quantity <= remainingReturnableQty`.
  - Available branch stock `>= quantity`. Serialized returns require exact `deviceIds.length === quantity`, all `AVAILABLE` at `purchase.branchId`, belonging to the line and not already returned.
  - If `resolutionMode === 'IMMEDIATE_REFUND'` and `cashRefundReceived > 0`, requires active non-`LOAD_WALLET` `receivingAccountId` in `purchase.branchId`.
- **BUSINESS LOGIC (`calculatePayableFirstBreakdown` — Mandatory Payable-First Split):**
  - Let $RV$ = `totalReturnValue` (sum of exact returned device acquisition costs for serialized, or `quantity * origItem.unitCost` for non-serialized).
  - Let $O_{\text{pur}} = \text{payableBefore} = \max(0, \min(\text{purchaseOutstanding}, \max(0, \text{supplierBranchBalance})))$.
  - **Step 1:** `payableReduction = min(O_pur, RV)`
  - **Step 2:** `excessReturnValue = max(0, RV - payableReduction)`
  - **Step 3:** Cap refundable cash to genuinely previously paid share: `maxRefundableCash = max(0, purchase.grandTotal - payableBefore - priorCreditToPayable - priorCashRefunded)`.
  - If `resolutionMode === 'IMMEDIATE_REFUND'`: `cashRefundReceived = min(excessReturnValue, maxRefundableCash)`; `supplierAdvanceCreated = excessReturnValue - cashRefundReceived`.
  - If `resolutionMode === 'SUPPLIER_CREDIT'`: `cashRefundReceived = 0`; `supplierAdvanceCreated = excessReturnValue`.
  - *(Guarantees a pure `CREDIT` purchase where `Paid = 0` produces `cashRefundReceived = 0`, never fake cash inflow.)*
- **DATA EFFECT:**
  - Creates `PurchaseReturn` (`PRET-YYYY-NNNN`).
  - Updates returned IMEIs to `stockStatus = 'RETURNED_TO_SUPPLIER'` (never `LOST`).
  - Posts `SUPPLIER_RETURN_OUT` movement (`sourcePurchaseId: purchase.purchaseNo`, FIFO reverses originating purchase layer first).
  - Updates originating `Purchase` (`returnedQuantity`, `returnedDeviceIds`, reduces `outstandingAmount`, updates status to `PAID` if `outstandingAmount === 0`).
  - Appends `PURCHASE_RETURN` in `supplierLedgerMockService` (`debit = payableReduction + supplierAdvanceCreated = RV - cashRefundReceived`).
  - If `cashRefundReceived > 0`, credits `receivingAccountId` (`PURCHASE_REFUND` / `MONEY_IN`, positive cash inflow!).
- **ACCOUNTING EFFECT:**
  - `Dr 2010 Supplier Payables` = `payableReduction`
  - `Dr 1010/1020/1030 Receiving Account` = `cashRefundReceived`
  - `Dr 1070 Supplier Advances` = `supplierAdvanceCreated`
  - `Cr 1050 Inventory Asset` = `RV` (at original acquisition cost; zero operating expense/revenue)
- **REPORT EFFECT:** `Purchases & Suppliers -> Product Returns` & `Suppliers`; `Inventory -> Stock / Movement / Returns`; `Daily Reconciliation` counts `PURCHASE_REFUND` strictly as **Cash In (`+moneyIn`)**.
- **ROLE / BRANCH SCOPE:** `SUPER_ADMIN` & `ADMIN` in concrete `purchase.branchId`.

---

## 11. POS / Sales Flow

**Canonical Services:** `posCartService.ts`, `salesCalculationService.ts`, `salesMockService.ts`, `invoiceNumberService.ts`

- **INPUT:** `{ branchId, branchName, counterId?, shiftId, customer?, cartItems: CartItem[], invoiceDiscountType, invoiceDiscountValue, payments: SalesPaymentInput[], notes?, userId, userName }`
- **VALIDATION BEFORE POSTING (`salesMockService.postSale`):**
  1. Concrete `branchId` (`'ALL'` rejected); non-`SUPER_ADMIN` actor branch must match `branchId`.
  2. Active Register Shift: `shift` exists, `status === 'ACTIVE'`, `shift.branchId === branchId`, `shift.userId === actor.id` (no posting on closed/other user's shift).
  3. Non-empty cart; quantities `> 0`; serialized lines require `selectedDeviceIds.length === quantity`, no duplicate device across cart lines, device `stockStatus === 'AVAILABLE'`, `device.branchId === branchId`.
  4. **Cumulative SKU Stock Check:** aggregates requested quantities per `productId` across multiple cart lines of the same non-serialized SKU so split lines cannot bypass `availableBranchStock`.
  5. **Payment Validation:** rejects `'SPLIT'` as a stored line method (must decompose into real `PaymentAllocation` rows: `CASH | BANK | JAZZCASH | EASYPAISA | ONLINE_ACCOUNT | OTHER`); blocks `LOAD_WALLET`; validates active same-branch account; `appliedAmount > 0`; `CASH` `tenderedAmount >= appliedAmount`.
  6. **No Overpayment at POS:** `totalApplied <= grandTotal`.
  7. **Walk-In Credit Guard:** if `outstanding > 0`, requires registered `customer.id`.
- **BUSINESS LOGIC:**
  - Line gross & line discounts (`FIXED` / `PERCENTAGE`), then proportional invoice-level discount allocation across `eligibleIndices` (last eligible line absorbs rounding residual).
  - **Tax = 0** (`NO_TAX`). `Grand Total = Net Retail Sales = sum(Final Line Net)`.
  - Cash change = `tenderedAmount - appliedAmount` (account receives strictly `appliedAmount`).
  - COGS: FIFO layer consumption (`consumedLayers`) for non-serialized; exact sum of `InventoryDevice.purchaseCostSnapshot` for serialized.
  - `Gross Retail Profit = Net Retail Sales - Total COGS`.
- **DATA EFFECT:**
  - Creates immutable `SalesInvoice` (`INV-{branchCode}-NNNNNN`, `status: 'PAID' | 'PARTIALLY_PAID' | 'UNPAID'`, `returnStatus: 'NOT_RETURNED'`), preserving `unitSalePrice`, `unitCostSnapshot`, `consumedLayers`, `deviceCostSnapshots`, `createdBy`, `branchId`.
  - Updates IMEIs to `SOLD`; posts `POS_SALE_OUT` movements consuming FIFO layers.
  - Appends `SalesPayment` rows (`POS_SALE_PAYMENT`), credits Payment Accounts + `AccountLedger` (`POS_SALE` `MONEY_IN`), updates active `Shift` expected balances (`CASH`, `JAZZCASH`, `EASYPAISA`).
  - If `customer.id` present: appends `SALE_INVOICE` (`debit: grandTotal`) + `PAYMENT_RECEIVED` (`credit: appliedAmount`) to `customerLedgerMockService`.
- **ACCOUNTING EFFECT:**
  - `Dr Payment Account(s)` (`amountPaid`) + `Dr 1060 Customer Receivables` (`outstanding`) = `Cr 4010 Retail Sales Revenue` (`grandTotal`)
  - `Dr 5010 Retail COGS` = `Cr 1050 Inventory Asset` (`totalCOGS`)
- **REPORT & NOTIFICATION EFFECT:** Updates Dashboard (`Today Net Retail Sales`, `Today Collections`, `Today Retail Gross Profit`, `Today Operating Profit`, `Total Customer Receivables`, Cash/Account balances, `FIFO Inventory Cost Value`), Sales/Product/Customer reports, 80mm thermal invoice receipt (zero-side-effect reprints), and Transaction Notifications.
- **ROLE / BRANCH SCOPE:** `SUPER_ADMIN` (concrete branch required), `ADMIN` (assigned branch), `SALES` (assigned branch + active own shift).

---

## 12. Walk-In vs Registered Customer

- **Walk-In Customer (`!customer || !customer.id`):**
  - Permitted **ONLY** when `Initial Applied Payment === Grand Total` (`outstanding === 0`, status `'PAID'`).
  - Creates **zero** entries in `customerLedgerMockService`.
  - `collectPayment` blocks any invoice belonging to Walk-In.
- **Registered Customer (`customer.id` present, created via `customerMockService` with unique normalized mobile):**
  - Permitted for `PAID`, `PARTIALLY_PAID`, and `UNPAID` (Credit) sales.
  - **Why Customer Ledger Is Required:** Partial/credit invoices create an open receivable obligation (`Grand Total - Initial Paid`) tied to a real legal/operational customer identity per branch. Later installment payments (`Specific Invoice` or `Oldest Outstanding Invoice Allocation`), customer advances (`CUSTOMER_ADVANCE`), and Void Sale `RETURN_CREDIT` / `REFUND_PAID` offsets must trace chronologically per customer and branch without mixing Walk-In cash sales into customer receivables.

---

## 13. Customer Receivables

**Canonical Services:** `salesMockService` (`collectPayment`, `collectCustomerBalance`, `previewTotalBalanceAllocation`) & `customerLedgerMockService`

### Worked Formula Example
- **At POS Sale:** Sale = `10,000`, Initial Paid = `4,000`, Outstanding Receivable = `6,000` (`PARTIALLY_PAID`). Revenue = `10,000`, COGS = exact historical cost. Customer Ledger: `SALE_INVOICE +10,000`, `PAYMENT_RECEIVED -4,000`, Running Balance = `+6,000`.
- **At Later Collection (`collectPayment` / `collectCustomerBalance`) of `6,000`:**
  - Payment Account (`Cash`/`Bank`/`Wallet`) `+6,000` (`AccountLedger`: `CUSTOMER_PAYMENT` `MONEY_IN`)
  - Customer Ledger `PAYMENT_RECEIVED -6,000` -> Running Balance = `0` (`PAID`)
  - **New Revenue = `0`, New COGS = `0`, New Profit = `0`**. Initial POS payment record (`4,000`) stays completely untouched; a **new immutable `SalesPayment` (`LATER_CUSTOMER_PAYMENT`)** with `RCPT-...` is appended.

### Two Approved Later Collection Modes
1. **Mode A — Pay Specific Invoice (`collectPayment`):** User selects one open invoice; validates `0 < appliedAmount <= invoice.outstanding`; updates only that invoice.
2. **Mode B — Pay Total Customer Balance (`Oldest Outstanding Invoice Allocation`, `collectCustomerBalance`):**
   - Queries open non-reversed invoices for `(customerId, branchId)` sorted oldest-first: `createdAt ASC`, tie-breaker `id ASC`.
   - Allocates `min(inv.outstanding, remaining)` sequentially from oldest invoice to newest, posting an immutable `SalesPayment` per cleared/partially cleared invoice.
   - **Excess Over Total Open Balance:** Blocked if `!allowExcessAsAdvance`; if `allowExcessAsAdvance === true`, excess creates `CUSTOMER_ADVANCE` (`credit: excessAdvance`, COA `2030 Customer Advances & Overpayments`, negative Customer Ledger balance).

### Invoice Payment Status Derivation
- `Invoice Outstanding = max(0, Grand Total - Sum(Immutable Payments) - ReturnCreditsApplied)`
- `UNPAID`: `Effective Paid = 0 && Outstanding > 0`
- `PARTIALLY_PAID`: `Effective Paid > 0 && Outstanding > 0`
- `PAID`: `Outstanding === 0` (active/non-reversed)
- **Customer Detail & Ledger UI (`CustomerDetailModal`):** Exposes simplified operational views (`Ledger`, `Invoices`, `Collections`, `Voids`, `IMEIs`) and a 5-metric summary (`Opening Balance`, `Credit Sales`, `Collections`, `Voids / Credits`, `Customer Receivable / Advance`) with simple rows (`Date`, `Reference`, `Type`, `Debit`, `Credit`, `Running Balance`, `Processed By`) using `Void Sale` / `Void Credit` terminology cleanly.

---

## 14. Customer Void Sale

**Canonical Terminology:** Customer-side cancelled/returned sale is strictly presented as **Void Sale** (`salesReturnMockService.postVoidSale` / `postReturn` and supervised `salesReversalMockService`). Supplier-side return stays **Product Return / Purchase Return**.

> **Important Code Reality (`Ambiguity #2` in Section 68):** The codebase has both `salesReturnMockService` (primary immediate partial/full **Void Sale** path triggered from `InvoiceDetailModal -> SalesReturnModal` -> `SRET-...` / `VoidRef`) AND `salesReversalMockService` (supervised `PENDING -> APPROVED -> POSTED/REVERSED` whole-remaining-invoice reversal workflow reviewed in `SalesManagementScreen -> Voids`). Reporting (`salesReportService.getCustomerVoidReportRows`) merges both into the `Voids` report!

- **INPUT (`postVoidSale` / `postReturn`):** `{ invoiceId, branchId, actorBranchId?, items: [{ invoiceLineId, productId, quantity, condition: 'RETURN_TO_STOCK' | 'DAMAGED_RETURN', deviceIds? }], voidReasonType: 'WRONG_ENTRY' | 'DUPLICATE_SALE' | 'CUSTOMER_PRODUCT_RETURN' | 'OTHER', narration (reason), refundMethod?, refundAccountId?, refundAllocations?, userId, userName, userRole, idempotencyKey? }`.
- **VALIDATION:**
  - Original invoice required (`invoice.status !== 'REVERSED'`).
  - Concrete branch scope required (`actorBranchId !== 'ALL'`, `actorBranchId === invoice.branchId`, `ADMIN`/`SALES` `assignedBranch === invoice.branchId`).
  - `VoidReasonType` required (`WRONG_ENTRY` | `DUPLICATE_SALE` | `CUSTOMER_PRODUCT_RETURN` | `OTHER`; inferred if legacy caller omits).
  - **Mandatory Narration:** Trimmed `narration || reason` must be `>= 8` characters (`MIN_VOID_NARRATION_LENGTH = 8`).
  - Per line: `invoiceLineId` required if multiple lines share `productId`; `0 < qty <= line.quantity - returnedQuantity - reversedQuantity`; serialized lines require exact `SOLD` `deviceIds` belonging to that line and not previously voided/reversed.
  - Refund validation: when `refundDue > 0`, requires active non-`LOAD_WALLET` refund account(s) in `invoice.branchId` with sufficient `currentBalance >= payout` and exact sum equal to `refundDue`.
- **IMMUTABLE ACTOR & AUDIT SNAPSHOT:** Every Void stores `voidRef` / `returnNo` (`SRET-...`), `originalInvoiceId` / `invoiceNo`, `voidReasonType`, `narration`, `voidedByUserId`, `voidedByName`, `voidedByRole`, `refundedByUserId`, `refundedByName`, `branchId`, `createdAt` (ISO-8601), `stockDispositionSummary`, and `isFullVoid`.

---

## 15. Void Outstanding-First Formula

Implemented identically in `salesReturnCalculationService.ts`, `salesReturnMockService.ts`, and `salesReversalMockService.ts`:

$$\text{OutstandingReduction} = \min(\text{CurrentOutstanding}, \text{VoidValue})$$
$$\text{ActualRefund} = \text{VoidValue} - \text{OutstandingReduction}$$
$$\text{NewOutstanding} = \text{CurrentOutstanding} - \text{OutstandingReduction}$$

### Golden Example
- Original Invoice: `10,000`, Paid = `7,000`, **Current Outstanding ($O$)** = `3,000`.
- Customer Voids items totaling **Void Value ($RV$)** = `5,000`:
  - $\text{OutstandingReduction} = \min(3{,}000,\; 5{,}000) = 3{,}000$
  - $\text{ActualRefund} = 5{,}000 - 3{,}000 = 2{,}000$
  - $\text{NewOutstanding} = 3{,}000 - 3{,}000 = 0$
- Customer gets `Rs 2,000` cash/bank refund (**never** `Rs 5,000` because `Rs 3,000` was never collected).
- On a pure `UNPAID` invoice where $O = 5{,}000$ and $RV = 5{,}000$: `OutstandingReduction = 5,000`, `ActualRefund = 0`, `NewOutstanding = 0`, and zero money leaves any Payment Account.

---

## 16. Void Stock Disposition

Two supported disposition conditions per returned/voided line (`SalesReturnCondition`):
1. **`RETURN_TO_STOCK` (`RESTOCK / SELLABLE`):**
   - **Non-serialized:** Calls `fifoLayerService.allocateReturnLayers(line.consumedLayers, qty, priorReturned)` and posts `CUSTOMER_RETURN_IN` preserving **exact original historical sold layer costs and acquisition dates** (never current master purchase cost).
   - **Serialized (IMEI):** Marks exact `deviceId` status `SOLD -> AVAILABLE` and posts `CUSTOMER_RETURN_IN` at `device.purchaseCostSnapshot`.
   - For `WRONG_ENTRY` or `DUPLICATE_SALE` voids, `SalesReturnModal` forces `'RETURN_TO_STOCK'` (`stockDispositionSummary = 'WRONG_ENTRY_RESTORE'`).
2. **`DAMAGED_RETURN` (`DAMAGED / WRITE-OFF`):**
   - **Non-serialized:** Does **NOT** post `CUSTOMER_RETURN_IN` and does **NOT** restore sellable FIFO layers; records historical cost in `damagedWriteOffCost` (`totalDamagedWriteOffCost`) and expenses via COA `5030`.
   - **Serialized (IMEI):** Transitions exact `deviceId` `SOLD -> DAMAGED` (`damagedWriteOffCost += device.purchaseCostSnapshot`), excluded from `AVAILABLE` sellable count/valuation.
3. **`VoidStockDispositionSummary`:** `'RESTOCK_SELLABLE' | 'DAMAGED' | 'MIXED' | 'WRONG_ENTRY_RESTORE'`.

---

## 17. Void Accounting / Report Effect

### Complete Trace (Original Sale $\rightarrow$ Void $\rightarrow$ GL / Reports)
- **Sales & Invoice:** Reduces `Net Retail Sales` by `totalNetSalesReduction` (`Void Value`, since `Tax = 0`); updates `invoice.returnedQuantity`, `invoice.returnCreditsApplied += outstandingReduction`, `invoice.totalRefunded += refundDue`, `invoice.outstanding = outstandingAfter`, and `invoice.returnStatus` (`PARTIALLY_RETURNED | FULLY_RETURNED`). Original invoice remains immutable.
- **Customer Ledger (if `customerId` present):**
  1. `RETURN_CREDIT` (`credit: VoidValue`)
  2. If `ActualRefund > 0`: `REFUND_PAID` (`debit: ActualRefund`)
  - Net receivable change = `-VoidValue + ActualRefund = -OutstandingReduction`.
- **Payment Account & Ledger (if `ActualRefund > 0`):** Debits chosen branch account(s) by `ActualRefund`; appends `AccountLedger` `MONEY_OUT` (`POS_SALE` / `CUSTOMER_REFUND`, or `REVERSAL` / `POS_SALE_REVERSAL`).
- **Double-Entry Projection (`accountingProjectionService`):**
  - `Dr 4010 Retail Sales Revenue` = `VoidValue`
  - `Cr 1060 Customer Receivables` = `OutstandingReduction`
  - `Cr 1010/1020/1030 Refund Account` = `ActualRefund`
  - `Dr 1050 Inventory Asset` = `RestockedHistoricalCost` (if sellable)
  - `Dr 5030 Inventory Damage, Loss & Write-Off` = `DamagedHistoricalCost` (if damaged)
  - `Cr 5010 Retail COGS` = `TotalReturnedHistoricalCOGS`
- **Reports Updated Automatically:** `Sales -> Voids`, `Sales -> Sales / Product Sales`, `Sales -> Receivables`, `Inventory -> Stock / Movement / Returns / Damage-Loss`, `Financial -> Income & Expense / P&L / Trial Balance / Balance Sheet / Cash Book`.
- **Duplicate Void Protection:**
  - `processedIdempotencyKeys` blocks repeat submission with same `idempotencyKey`.
  - Rejects `invoice.status === 'REVERSED'`.
  - Rejects duplicate `invoiceLineId` or duplicate `deviceId` in request.
  - Enforces `qty <= line.quantity - returnedQuantity - reversedQuantity` and `device.stockStatus === 'SOLD'`.
  - Blocks second open `SalesReversalRequest` when one is `PENDING | REQUESTED | APPROVED`.

---

## 18. Payment Accounts

**Canonical Services:** `paymentAccountMockService.ts`, `accountLedgerMockService.ts`

### Approved Account Types
`'PHYSICAL_CASH' | 'JAZZCASH' | 'EASYPAISA' | 'BANK' | 'ONLINE_ACCOUNT' | 'LOAD_WALLET' | 'OTHER'`

### Canonical Account Rules
- **Single Canonical Account Principle (No Duplicate Balances):**
  - If the same real-world JazzCash/Easypaisa/Bank account handles **both** Business Payments (POS/Purchases/Expenses) and **Money Services**, it remains **ONE single canonical `PaymentAccount` record** (`Master + BranchBalance`), never two separate account records duplicating the same real money.
  - `LOAD_WALLET` is exclusively for Easy Load airtime float and is explicitly **blocked** from POS retail receipts, sales refunds, purchases, purchase refunds, and Money Service flows.
- **Opening / Funding & Running Balance:**
  - Opening balance (`>= 0`) and `openingDate` (`YYYY-MM-DD`, stored as canonical local ISO timestamp) record an initial `OPENING_BALANCE` (`MONEY_IN`) entry in `accountLedgerMockService` (`Opening` locks once created; never counts as revenue or expense).
  - Account Detail exposes `Opening Balance`, `Opening Date`, `Money In`, `Money Out`, `Current Balance`, and plain-language `Transaction History` (`Accounts & Finance` hides internal COA / accounting codes).
  - Balance formula: $\text{Closing} = \text{Opening} + \sum \text{Money In} - \sum \text{Money Out}$.
  - Every `AccountLedgerEntry` preserves `id`, `branchId`, `accountId`, `type`, `sourceType`, `sourceId`, `direction` (`MONEY_IN | MONEY_OUT`), `moneyIn`, `moneyOut`, `balanceAfter`, `actorUserId`, `timestamp` (ISO-8601), `reversalLinkage?`.
  - **No Negative Clamping:** Any `MONEY_OUT` exceeding `currentBalance` (where `allowNegativeBalance !== true`) throws an insufficient-funds error before any state mutation.
- **Shared Multi-Branch Digital Accounts (`PaymentAccountMaster` + `PaymentAccountBranchBalance`):**
  - `createSharedAccount` creates 1 master (`MACC-001`...) and 1 operational slice per authorized branch (`{masterId}-{branchId}`).
  - **Company Operational Balance** = $\sum_{\text{active branch slices}} \text{currentOperationalBalance}$ (never double-counted).
  - `PHYSICAL_CASH` cannot be shared across branches; every cash till/safe belongs strictly to one branch and one custody tier.

---

## 19. Money Service Flow

**Canonical Services:** `moneyServiceMockService.ts`, `feeRuleMockService.ts`, `serviceFeeIncomeMockService.ts`, `moneyServiceReversalRequestMockService.ts`

### Supported Transaction Types & Fee Handling
- `transactionType`: `'SEND_MONEY' | 'CASH_OUT' | 'SERVICE_TRANSFER' | 'OTHER_SERVICE'`
- `direction`: `'OUTBOUND' | 'INBOUND' | 'ACCOUNT_TO_ACCOUNT'`
- `feeHandlingMode`: `'ADD_ON_TOP' | 'DEDUCT_FROM_PAYOUT'`
  - **Send Money (`ADD_ON_TOP`):** Shop sends digital principal $P$ out of Money Service wallet and collects $P + F$ physical cash in.
    $$\text{Cash In} = P + F,\quad \text{Digital Wallet Out} = P,\quad \text{Fee Income} = F$$
  - **Cash Out (`DEDUCT_FROM_PAYOUT`):** Shop receives digital principal $P$ into wallet and hands out $P - F$ physical cash.
    $$\text{Digital Wallet In} = P,\quad \text{Cash Out} = P - F,\quad \text{Fee Income} = F$$
  - **Account-to-Account (`SERVICE_TRANSFER` with `destinationAccountId`):** Source wallet $-P$, Destination wallet $+P$, Cash $+F$ (fee only), Fee Income $= F$.

### Step-by-Step Flow
- **INPUT:** `{ branchId, shiftId, transactionType, direction, providerName, sourceAccountId, destinationAccountId?, cashAccountId?, customerId?, customerName, customerMobile?, recipientName?, recipientMobile?, principalAmount, manualFee?, feeHandlingMode?, officialReference, paidAmount?, source: 'MANUAL' | 'AI_RECEIPT', idempotencyKey?, notes?, userId, userName }`
- **VALIDATION:**
  - Idempotency cache hit returns existing transaction.
  - Concrete `branchId` (`'ALL'` prohibited); active user & branch match (`ADMIN`/`SALES`); `ACTIVE` shift in `branchId`.
  - `principalAmount > 0`; mandatory non-empty `officialReference`; duplicate check blocks matching `(providerName, officialReference)` where `status !== 'CANCELLED'`.
  - `sourceAccount` / `destinationAccount` / `cashAccount` all `ACTIVE`, same `branchId`, non-`LOAD_WALLET`.
  - Balance sufficiency check on wallet if `walletEffect < 0` and on cash account if `effectiveCashEffect < 0`.
  - If customer credit/partial (`outstandingAmount = customerPays - paidAmount > 0` on non-Cash-Out): requires registered `customerId` (`Walk-In` blocked).
- **DATA EFFECT:**
  - Posts `MoneyServiceTransaction` (`MS-YYYY-NNNN`, `taxAmount: 0`, `feeRuleSnapshot`), updates Payment Accounts + `AccountLedger` (`MONEY_SERVICE`), updates `Shift` expected balances, records `ServiceFeeIncomeEntry` (`serviceFeeIncomeMockService`) if `feeAmount > 0`, posts Customer Ledger (`SALE_INVOICE` / `PAYMENT_RECEIVED`) if customer credit applies.
- **ACCOUNTING EFFECT:**
  - Principal moves strictly between `1010 Physical Cash` and `1020/1030 Digital/Bank Accounts` (**Principal $\ne$ Revenue**).
  - Only `feeAmount` credits `4020 Money Service Fee Income` (`Dr Cash/Receivable` vs `Cr Wallet + Cr 4020 Fee Income` on Send Money; `Dr Wallet` vs `Cr Cash + Cr 4020 Fee Income` on Cash Out).
  - Internal `accountTransferMockService` transfers create **0** income & **0** expense.
- **REPORT & NOTIFICATION EFFECT:** Updates `Money Services` reports (`Transactions`, `Providers / Accounts`), `Income Statement` (`4020`), `Dashboard` (`Money Service Fee Income`), and Notifications.
- **ROLE / BRANCH SCOPE:** `SUPER_ADMIN` (concrete branch + active shift), `ADMIN` & `SALES` (assigned branch + active shift). Reversal approvals require supervisor (`ADMIN` / `SUPER_ADMIN`, not `SALES`).

---

## 20. Money Service Account Funding

- **Pre-Condition:** A Money Service wallet/bank account (`JAZZCASH`, `EASYPAISA`, `BANK`, `ONLINE_ACCOUNT`) and physical cash till (`PHYSICAL_CASH`) must already exist and be `ACTIVE` in the selected branch.
- **Opening / Top-Up Requirement:** Accounts are funded via verified `openingBalance` (`OPENING_BALANCE` ledger entry) or `INTERNAL_TRANSFER` (`Cash -> Bank/JazzCash/Easypaisa`) or `BRANCH_ALLOCATION_TRANSFER` (Super Admin moving shared master operational allocation between branches) or prior `CASH_OUT` inflows.
- **Hard Guard Against Unfunded Spending:**
  - Sending money (`walletEffect = -P`) validates `sourceAccount.currentBalance >= P` before posting.
  - Cash Out payout (`cashEffect = -(P - F)`) validates `cashAccount.currentBalance >= (P - F)` before posting.
  - Reversals also validate that returning funds exist in the corresponding account (`currentBalance >= inverseAmount`) before executing.
- **Shared Multi-Branch Allocation:** If multiple branches share one company JazzCash/Bank master (`PaymentAccountMaster`), each branch operates strictly within its own `PaymentAccountBranchBalance` slice (`Company Balance = Sum(Branch Operational Balances)`).

---

## 21. Camera / Receipt Scanner

**Canonical Component & Utilities:** `UnifiedScannerView` (`src/components/scanner/unified-scanner-view.tsx`), `cameraMedia.ts`, `SalesScanScreen`, `ScanAuditDetailPage`

### Single Canonical 3-Mode Scanner Architecture
One shared scanner (`UnifiedScannerMode`) serves `SUPER_ADMIN`, `ADMIN`, and `SALES`:
1. **`PRODUCT_BARCODE`**
2. **`EASY_LOAD_RECEIPT`**
3. **`MONEY_TRANSFER_RECEIPT`**

*(No extra scanner mode exists in production code; every portal/POS/drawer scan action routes here.)*

### Media Lifecycle (`cameraMedia.ts`)
- **Stream Initialization:** Calls `navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } })` (or exact `deviceId` when user switches cameras).
- **Camera States (`CameraStatus`):** `'IDLE' | 'REQUESTING_PERMISSION' | 'READY' | 'PERMISSION_DENIED' | 'UNAVAILABLE' | 'ERROR'`.
- **Capabilities:** Checks `track.getCapabilities().torch` (flashlight toggle) and `navigator.mediaDevices.enumerateDevices()` (front/rear camera switcher when `availableCameraCount > 1`).
- **Safe Error Mapping (`mapCameraErrorToUserMessage`):** Translates raw browser `DOMException` errors (`NotAllowedError`/`PermissionDeniedError` $\rightarrow$ `PERMISSION_DENIED`, `NotFoundError`/`DevicesNotFoundError`/`OverconstrainedError` $\rightarrow$ `UNAVAILABLE`, else `ERROR`) with actionable guidance.
- **Guaranteed Fallbacks:**
  - Native OS camera fallback input: `<input type="file" accept="image/*" capture="environment">`
  - Gallery image upload fallback: `<input type="file" accept="image/*">`
  - Direct manual code/form entry fallback
- **Capture & Preview Flow:** Captures video frame to HTML `<canvas>` $\rightarrow$ previews image with **Retake** (restarts live camera) or **Use Captured Image** (proceeds to Draft/OCR workflow).
- **Mandatory Stream Cleanup (`stopMediaStream`):** Stops all media tracks automatically on: unmount, `visibilitychange` (`hidden`), `pagehide`, user logout, mode switch, and capture freeze (preventing Android camera lockups/battery drain).

---

## 22. Product Barcode Scanner

**Mode:** `PRODUCT_BARCODE` inside `UnifiedScannerView` + `BarcodeDetector` polling (`550ms` interval) + manual entry fallback.

- **INPUT:** Camera-detected string or manually entered Barcode / SKU / IMEI.
- **VALIDATION:**
  - Checks live branch scope (`operationalBranchId`); `ALL` cannot open POS posting directly until a branch is chosen.
  - Step 1: Checks `inventoryDeviceMockService.getDeviceByImeiOrSerial(code)` (must be `ACTIVE` product, matching `branchId`, `stockStatus === 'AVAILABLE'`).
  - Step 2: Checks `productMockService.getProductByBarcode(code) || productMockService.getProductBySku(code)` (must be `ACTIVE` and have available branch stock `> 0`).
- **BUSINESS LOGIC:**
  - **Product / Available IMEI Found:** Calls `posCartService.setPendingScanCode(code)` and navigates cleanly to POS (`#/sales/pos` for `SALES`, `#/management/sales` for Management), where POS auto-resolves the product or exact `AVAILABLE` handset into the active cart.
  - **IMEI Special Handling:** Serialized IMEI matches resolve strictly to **that single specific handset (`quantity = 1`)** at its exact `purchaseCostSnapshot` (never swaps another IMEI or overrides branch checks).
  - **Unknown / Out-of-Stock / Wrong-Branch / Already-Sold Barcode:** Displays clear error state; **zero stock, cart, invoice, or financial mutation occurs on failed scan.**
- **ROLE / BRANCH SCOPE:** `SUPER_ADMIN`, `ADMIN`, `SALES` within branch stock lookup rules.

---

## 23. AI Receipt Scanner

**Canonical Services:** `receiptExtractionService.ts`, `moneyServiceDraftService.ts`, `scannerDraftService.ts`, `ScanAuditDetailPage`

> **Code Note (`Ambiguity #10` in Section 68):** In the frozen frontend, `MockReceiptExtractionAdapter` in `receiptExtractionService.ts` provides simulated OCR extraction (consumed in `ScanAuditDetailPage` & test suites), whereas pressing **Use Image** in `UnifiedScannerView.handleContinueWithPreviewImage` currently initializes a blank `EXTRACTED` draft (`0` confidence/amounts) ready for operator review/manual form completion. In backend production, this adapter call must route through a server-side Gemini/Vision API endpoint (API keys strictly server-side).

### End-to-End Receipt Scan Workflow
- **Step 1 — Capture / Upload (`CAPTURED`):** Camera photo or uploaded receipt image.
- **Step 2 — Extraction (`EXTRACTED`):** `ReceiptExtractionAdapter` extracts provider, official reference, date/time, principal amount, mobile/sender/recipient details, confidence percentages, `lowConfidenceFields` (`< 80%`), and `rawExtractedText`.
- **Step 3 — Duplicate & Draft Creation (`moneyServiceDraftService` / `scannerDraftService`):**
  - Creates a non-posting **Draft** (`status: 'EXTRACTED'`).
  - Checks existing transactions for matching `officialReference` (marking `duplicateCandidate` & `DUPLICATE REFERENCE DETECTED` warning).
  - **Non-Negotiable AI Safety Invariants:**
    1. **AI MUST NEVER auto-post unverified financial data.**
    2. **AI MUST NEVER invent Service Charge (`feeAmount` is forcibly left `undefined` on `AI_RECEIPT` Money Service drafts).**
    3. Fields with `'?'` (blurred characters) fail `verifyDraft` / `verifyEasyLoadDraft` until a human corrects them.
    4. Full manual entry fallback always works even when offline or if OCR fails.
- **Step 4 — Review & Verify (`REVIEWED` $\rightarrow$ `VERIFIED`):** Operator confirms/edits provider, branch, accounts, principal/face value, explicit manual fee/selling price, and reference.
- **Step 5 — Final Post (`POSTED`):** Dispatches strictly through canonical `moneyServiceMockService.postTransaction` or `easyLoadMockService.postTransaction` (which run all branch, active-shift, account-balance, duplicate-reference, and wallet-sufficiency guards).

---

## 24. Money Transfer Receipt Fields

Defined on `ReceiptExtractionResult` (`receiptExtractionService.ts`) & `MoneyServiceDraft` (`src/types/moneyService.ts`):

| Field | Extracted Property & Confidence | Mandatory Before Posting? |
|---|---|---|
| **Provider / Service** | `detectedProvider` (`JazzCash \| Easypaisa \| Bank / 1Link \| Other`), `providerConfidence` | **Yes** |
| **Reference / Transaction ID** | `officialReference`, `referenceConfidence` | **Yes** (must be non-empty, contain no `'?'`, and pass duplicate check) |
| **Date** | `transactionDate` (`YYYY-MM-DD`), `dateConfidence` | Recommended / timestamped ISO on post |
| **Time** | `transactionTime` (`HH:mm`), `timeConfidence` | Optional (timestamped at post) |
| **Amount (Principal)** | `amount`, `amountConfidence` | **Yes** (`> 0`) |
| **Service Charge / Fee** | **Never invented by AI** (`feeAmount: undefined` on draft) | **Yes** — entered/selected by human (`>= 0`) |
| **Sender** | `senderName`, `senderMobile` (`*Confidence`) | Optional / contextual |
| **Recipient** | `recipientName`, `recipientMobile` (`*Confidence`) | Optional / contextual |
| **Direction / Type** | `direction` (`OUTBOUND \| INBOUND \| ACCOUNT_TO_ACCOUNT`), `transactionTypeSuggestion` | **Yes** |
| **Receipt Status** | `transactionStatus` (`SUCCESS \| COMPLETED \| PENDING \| FAILED`), `statusConfidence` | Review warning if non-success |
| **Account(s) & Branch** | `sourceAccountId`, `destinationAccountId?`, `cashAccountId?`, `branchId`, `shiftId` | **Yes** (concrete `branchId`, active shift, active same-branch non-`LOAD_WALLET` accounts) |

---

## 25. Easy Load / Mobile Load Architecture

**Canonical Services (`src/services/easyLoad/*`):** `loadProviderMockService`, `loadPackageMockService`, `loadAccountMockService`, `loadVendorMockService`, `loadVendorLedgerMockService`, `easyLoadCalculation`, `easyLoadMockService`

### Complete Operational Hierarchy
$$\text{Provider Master} \rightarrow \text{Branch Load Wallet (}\texttt{LOAD\_WALLET}\text{)} \leftarrow \text{Load Purchase / Top-Up (Cost Basis)}$$
$$\downarrow$$
$$\text{Available Face Balance} \rightarrow \text{Normal Load Sale / Package Sale} \rightarrow \text{Remaining Face Balance} \rightarrow \text{Refill / Vendor Return}$$

- **Strict Master/Config Driven Design:** Zero hardcoded network names inside business logic or reports; examples (`Ufone`, `Jazz`, `Zong`, `Telenor`, etc.) come purely from `loadProviderMockService`.
- **Dedicated Asset Separation:** Every Load Wallet has `PaymentAccountType = 'LOAD_WALLET'`, tracked as a Service Float asset (`1040 Easy Load Float Inventory (Cost Basis)`) separate from Physical Cash (`1010`) and Bank/JazzCash/Easypaisa accounts (`1020`/`1030`).

---

## 26. Easy Load Providers

**Canonical Service:** `loadProviderMockService.ts`

- **Entity Fields (`LoadProvider`):** `{ id ('PROV-<CODE>'), name, providerCode, prefixRegex?, defaultCommissionRate, supportsLoad, supportsPackages, status: 'ACTIVE' | 'INACTIVE', createdAt, updatedAt }`.
- **Permissions (`validateManagementActor`):**
  - **Create / Edit / Toggle Status:** Strictly `SUPER_ADMIN` or `ADMIN` (`SALES` rejected).
  - **Operational View:** All roles see `ACTIVE` providers; only Management manages provider config and Load Wallet provisioning.
  - **Clean Boot State:** Starts with 0 providers until Management creates them (`CLEAN_HANDOFF_V1`).
- **Branch Provisioning (`loadAccountMockService.ensureBranchLoadWallet`):** Creates/links a branch-specific `LOAD_WALLET` account in `paymentAccountMockService` for `(providerId, branchId)` (blocks `branchId = 'ALL'`).

---

## 27. Easy Load Wallet

**Canonical Service:** `loadAccountMockService.ts`

### Face Balance vs Accounting Cost
| Concept | Face Value (`LOAD_WALLET.currentBalance`) | Accounting Cost Basis (`LoadCostLayer` & COA `1040`) |
|---|---|---|
| **Meaning** | Nominal customer recharge capacity available to send (e.g., `Rs 100,000` airtime) | Actual wholesale money paid/owed for that float (e.g., `Rs 98,000`) |
| **Usage** | Enforces operational sufficiency (`currentBalance >= L`) when selling load/packages; shown operationally in Easy Load Reports & Balance Sheet notes | Carried as Asset value on **Balance Sheet (`1040`)**, Trial Balance, and subtracted as `CB` to compute **Easy Load Margin** |

- **Cost Layer Tracking (`LoadCostLayer`):**
  - Every Load Purchase/Top-Up (`creditLoadTopUp`) appends a layer `{ layerId, loadAccountId, branchId, providerId, purchasedFaceValue, remainingFaceValue, purchaseCost, unitCostFactor = purchaseCost / purchasedFaceValue, createdAt }`.
  - Sales consume layers sequentially (`consumeCostBasisForLoad`) to calculate exact `CB`. Any unpurchased opening balance falls back to par (`unitCostFactor = 1.0`).
  - Movements (`LoadWalletMovement`) are append-only (`PURCHASE_TOP_UP`, `LOAD_SALE`, `PACKAGE_SALE`, `INTERNAL_REVERSAL`, `VENDOR_RETURN`, `APPROVED_ADJUSTMENT`).

---

## 28. Easy Load Purchase Formula

**Canonical Method:** `loadVendorLedgerMockService.recordLoadPurchase`

- **INPUT:** `{ vendorId, providerId, loadAccountId, branchId, faceValue, purchaseCost, paidAmount, paymentAccountId?, reference, actorUserId, actorUserName }`
- **VALIDATION:**
  - `SUPER_ADMIN` (concrete branch required, never `'ALL'`) or branch-matched `ADMIN` (`SALES` blocked).
  - Active vendor & provider; valid `LOAD_WALLET` in `branchId`; `faceValue > 0`; `purchaseCost > 0`; `0 <= paidAmount <= purchaseCost`.
  - If `paidAmount > 0`: active non-`LOAD_WALLET` `paymentAccountId` in same `branchId` with `currentBalance >= paidAmount || allowNegativeBalance`.
- **GOLDEN FORMULA EXAMPLE:**
  - `Face Value = 100,000` (capacity added to Branch Load Wallet)
  - `Purchase Cost = 98,000` (`unitCostFactor = 0.98`)
  - `Paid Now = 50,000` (cash/bank deducted)
  - `Vendor Payable = 98,000 - 50,000 = 48,000`
- **DATA EFFECT:**
  - Generates `LoadPurchaseRecord` (`ELP-${branchId}-${seq}`, `paymentStatus: 'CREDIT' | 'PAID' | 'PARTIAL'`).
  - Load Wallet Balance `+100,000` (`creditLoadTopUp`) + creates `LoadCostLayer` (`unitCostFactor = 0.98`, `purchaseCost = 98,000`).
  - Payment Account `-50,000` (`AccountLedger`: `type: 'ADJUSTMENT'`, `sourceType: 'EASY_LOAD_PURCHASE'`, `MONEY_OUT`).
  - Easy Load Vendor Ledger (`recordLoadPurchase`): when `creditPayable = purchaseCost - paidAmount > 0`, appends a single `CREDIT_LOAD_PURCHASE` entry (`debit: 0`, `credit: 48,000`), setting Closing Vendor Payable `+48,000`.
- **ACCOUNTING EFFECT:**
  - `Dr 1040 Easy Load Float Inventory (Cost Basis)` = `98,000`
  - `Cr 1010/1020/1030 Payment Account` = `50,000`
  - `Cr 2020 Easy Load Vendor Payables` = `48,000`
  - **CRITICAL:** **Load Purchase $\ne$ Operating Expense.** **Vendor Payment $\ne$ Operating Expense.**
- **REPORT & SCOPE:** `Easy Load -> Vendors` & `Providers`, `Balance Sheet` (`1040` + `2020`). Strictly Management (`SUPER_ADMIN` / `ADMIN`).

---

## 29. Mobile Load Sale

**Canonical Service:** `easyLoadMockService.postTransaction` + `easyLoadCalculation.ts`

- **INPUT:** `{ branchId, shiftId, providerId, loadAccountId, saleType: 'LOAD', customerMobile, faceValue (L), customerCharged (P_sell = L + S), collectionAccountId?, paidAmount, customerId?, customerName?, officialReference?, source: 'MANUAL' | 'AI_RECEIPT', idempotencyKey?, userId, userName }`
- **VALIDATION:**
  - Concrete `branchId`; active user & branch check; `ACTIVE` shift in `branchId`.
  - Valid 11-digit Pakistan mobile (`/^03\d{9}$/`).
  - Active provider (`supportsLoad = true`); active `LOAD_WALLET` in `branchId` with `currentBalance >= faceValue` (unless `allowNegativeBalance`).
  - `0 <= paidAmount <= customerCharged`; if `paidAmount < customerCharged`, registered `customerId` is mandatory (Walk-In cannot buy on credit).
  - If `paidAmount > 0`: active collection account in `branchId` and `type !== 'LOAD_WALLET'`.
- **BUSINESS LOGIC:**
  - Consumes `LoadCostLayer` FIFO cost basis `CB` for `faceValue`.
  - `marginProfit = customerCharged - CB` (`= (L - CB) + S`)
  - `providerCommission = providerCommissionRate ? roundMoney(L * rate) : 0`
  - `totalIncome = marginProfit + providerCommission`; `Tax = 0`.
- **DATA / ACCOUNTING / REPORT EFFECT:**
  - Deducts `LOAD_WALLET` by `-L` (`FACE VALUE`); writes `LoadWalletMovement` (`LOAD_SALE`).
  - Credits collection account by `+paidAmount` (`AccountLedger`: `EASY_LOAD` `MONEY_IN`); updates active shift.
  - If `outstandingAmount > 0`: writes `SALE_INVOICE` (`customerCharged`) & `PAYMENT_RECEIVED` (`paidAmount`) to `customerLedgerMockService`.
  - Accounting: `Dr Cash/Account (paid)` + `Dr 1060 Receivables (outstanding)` = `Cr 1040 Load Cost (CB)` + `Cr 4030 Easy Load Income (marginProfit)` (+ `Dr 1085 / Cr 4030` if separate `providerCommission > 0`).
  - Updates `Easy Load -> Transactions` & `Providers`, `Income Statement` (`4030`), `Dashboard` (`Easy Load Income`, `Load Wallet Float`), and Notifications.
- **ROLE / BRANCH SCOPE:** `SUPER_ADMIN` (concrete branch + active shift), `ADMIN`, `SALES` (assigned branch + active own shift).

---

## 30. Mobile Package Flow

**Canonical Services:** `loadPackageMockService.ts` + `easyLoadMockService.ts` (`saleType: 'PACKAGE'`)

- **Package Definition (`LoadPackage`):** `{ id ('PKG-<CODE>-NNN'), providerId, packageCode, packageName, packageType: 'DATA' | 'CALL' | 'SMS' | 'HYBRID' | 'OTHER', faceValue, defaultSellingPrice, validityLabel, status: 'ACTIVE' | 'INACTIVE' }`.
- **CRITICAL ARCHITECTURAL RULE:**
  - **A Package is a service/bundle configuration template — NEVER physical stock inventory with a unit SKU count.**
  - Operational capacity comes strictly from the underlying **Branch Load Wallet balance (`LOAD_WALLET`)** consuming `package.faceValue` (`L`).
  - Selling a package sets `packageId`, defaults `faceValue = pkg.faceValue` and `customerCharged = customPrice ?? pkg.defaultSellingPrice`, validates `provider.supportsPackages === true` & `pkg.status === 'ACTIVE'`, and executes the exact same atomic Load Wallet deduction (`-faceValue`), cost-layer consumption (`CB`), collection/receivable posting, and `LoadWalletMovement` (`PACKAGE_SALE`) as a normal load sale.

---

## 31. Package / Load Profit

Implemented cleanly in `easyLoadCalculation.ts`:

$$\text{Acquisition Margin} = \text{Face Value } (L) - \text{Cost Basis } (CB)$$
$$\text{Surcharge Income } (S) = \max(0,\; \text{Selling Price } (P_{\text{sell}}) - L)$$
$$\text{Easy Load Margin Income} = P_{\text{sell}} - CB = (L - CB) + S$$
$$\text{Recognized Provider Commission } (C) = L \times \text{commissionRate (when configured/earned)}$$
$$\text{Total Easy Load Profit Contribution} = (P_{\text{sell}} - CB) + C$$

- **CRITICAL RULE:** **Face Value ($L$) $\ne$ Profit and $\ne$ Retail Sales Revenue.** Only `Margin Income (P_sell - CB)` + `Provider Commission (C)` count in Operating Income (`4030`).
- **Worked Example:**
  - Wallet purchased `100,000` face for `98,000` (`factor = 0.98`).
  - Customer buys `1,000` load/package (`L = 1,000`, `CB = 980`):
    - Sold at par `P_sell = 1,000`: Margin Income = `1,000 - 980 = 20`.
    - Sold with `Rs 10` service surcharge (`P_sell = 1,010`): Margin Income = `1,010 - 980 = 30`.
    - Optional separate `1%` commission (`C = 10`): Total Easy Load Income = `40`.

---

## 32. Easy Load Receipt Scanner

**Canonical Services:** `UnifiedScannerView` (`EASY_LOAD_RECEIPT`), `receiptExtractionService.extractEasyLoadReceipt`, `scannerDraftService`, `easyLoadMockService`

- **Flow:** Camera Capture / Image Upload $\rightarrow$ `extractEasyLoadReceipt` extracts `providerId`, `providerName`, `officialReference`, `transactionDate`/`Time`, `faceValue`, `customerMobile`, `overallConfidence`, `lowConfidenceFields (< 80%)`, duplicate check $\rightarrow$ saves `EasyLoadDraft` (`EXTRACTED`).
- **Human Review & Verification (`verifyEasyLoadDraft`):** Requires valid 11-digit `03...` mobile number, `faceValue > 0`, clean `officialReference` without `'?'`, concrete `branchId`, `shiftId`, `loadAccountId`, `collectionAccountId`, and customer selling price.
- **Duplicate Check & Post (`postVerifiedEasyLoadDraft`):** Rejects if `officialReference` already exists in non-reversed `easyLoadMockService.getTransactions('ALL')`; posts through canonical `easyLoadMockService.postTransaction`. **AI never auto-posts without human verification.**

---

## 33. Easy Load Vendor Ledger

**Canonical Services:** `loadVendorMockService.ts`, `loadVendorLedgerMockService.ts`

- **Formula & Sign Convention:**
  $$\text{Closing Vendor Balance} = \text{Opening Payable} + \text{Load Purchases} - \text{Vendor Payments} - \text{Vendor Returns/Credits} \pm \text{Approved Adjustments}$$
  - `Positive Balance (> 0)`: **Easy Load Vendor Payable** (`2020`).
  - `Negative Balance (< 0)`: **Easy Load Vendor Advance** (`1080`).
- **Branch Isolation:** Isolated strictly by `(vendorId, branchId)` (`getTotalVendorPayables('ALL')` sums `max(0, branchBal)`; `getTotalVendorAdvances('ALL')` sums `max(0, -branchBal)` — zero cross-branch advance netting).
- **Expense Exclusion:** `recordLoadPurchase` (`1040` vs Cash + `2020`) and `recordVendorPayment` (`2020` vs Cash/Bank) create **ZERO** Operating Expense (`5020`).
- **Vendor Returns (`recordVendorReturn`):** Deducts `returnedFaceValue` from branch `LOAD_WALLET` + consumes cost layers; accepts optional `cashRefundReceived`; posts `VENDOR_RETURN` debit (`min(payable, netCredit)` reduces payable first, remainder creates Vendor Advance).
- **ROLE / BRANCH SCOPE:** Strictly `SUPER_ADMIN` or branch-matched `ADMIN` (`SALES` blocked).

---

## 34. Expense Flow

**Canonical Services:** `expenseMockService.ts`, `expenseCategoryMockService.ts`

- **CLIENT UI STRUCTURE:** Simplified to **2 sections only** (`Expenses` | `Categories`) under `"Operating Expenses"` with a prominent `+ Add Expense` button (`Approvals` and `Settlements` removed from Expenses; internal settlement workflow stays in Cash & Settlements).
- **INPUT:** `{ branchId, expenseDate, categoryId, amount, paymentAccountId, payeeVendor?, reference?, description, attachmentName?, shiftId?, sourcePortal?, userId, userName, userRole }`
- **VALIDATION:**
  - Concrete `branchId` required (`'ALL'` prohibited).
  - `amount > 0`; required `description` (narration) and `ACTIVE` expense category (`approvalThreshold` removed from client UI).
  - Explicitly blocks inventory/phone/accessory stock purchases (`"Inventory purchases must be recorded from Purchases & Suppliers."`).
  - `paymentAccountId` must be `ACTIVE`, in `branchId`, **never** `LOAD_WALLET`, authorized for the acting user (`SALES` cannot spend directly from `MANAGEMENT_SAFE` vaults), and have sufficient `currentBalance >= amount`.
  - Posts directly as `'POSTED'` immediately (no `PENDING_APPROVAL` approval queue).
- **DATA & ACCOUNTING EFFECT:**
  - Deducts `paymentAccount` (`AccountLedger`: `EXPENSE` `MONEY_OUT`, `openingBalance` unchanged).
  - If `PHYSICAL_CASH` and `shiftId` supplied: updates active shift expected cash (`-amount`).
  - Stores automatic immutable actor attribution (`userId`, `userName`, `userRole`, `branchId`, `sourcePortal`, `createdAt`).
  - **Accounting:** `Dr 5020 Operating Expenses` = `amount`, `Cr 1010/1020/1030 Payment Account` = `amount`. Directly reduces `Operating Profit` (`P&L`).
  - **Expense Reversal (`requestReversal` $\rightarrow$ `approveReversal`):** Credits `paymentAccount` (`REVERSAL` `MONEY_IN`), reverses shift cash if `PHYSICAL_CASH`, sets `status: 'REVERSED'`, projects inverse (`Dr Cash/Bank`, `Cr 5020`).
- **NOT AN OPERATING EXPENSE (Explicit Exclusions):** Inventory Purchases, Supplier Payments, Easy Load Purchases, Vendor Payments, Customer Collections, Customer Refunds (`4010` reversal), Internal Transfers, Inter-Branch Transfers, Settlements, and Money Service Principal.
- **ROLE / BRANCH SCOPE:** `SUPER_ADMIN` (must select concrete branch), `ADMIN` (assigned branch only), `SALES` (assigned branch counter expenses from authorized accounts when shift is active and `CREATE_EXPENSE`/`VIEW_EXPENSES` permitted).

---

## 35. Cash Custody

**Canonical Service:** `paymentAccountMockService.getPhysicalCashCustodyBreakdown`

### 4 Mandatory `PHYSICAL_CASH` Custody Tiers + Transit
Every `PHYSICAL_CASH` account carries an explicit `custodyTier: PhysicalCashCustodyTier`:
1. **`MANAGEMENT_SAFE`** — Branch / Company Vault / Management Safe (`isManagementVault = true`)
2. **`SUPER_ADMIN_CUSTODY`** — Cash held directly by Super Admin
3. **`ADMIN_CUSTODY`** — Cash held by Branch Admin (`custodianUserId`)
4. **`SALES_CUSTODY`** — Salesperson / Cashier counter drawer (`assignedUserIds`)
5. **`CASH_IN_TRANSIT`** (`1015`) — Physical cash dispatched between branches (`IN_TRANSIT` transfers), held outside branch tills until receipt.

### Custody Identity Invariant
- **Single Branch:**
  $$\text{Branch Available Physical Cash} = \text{Safe} + \text{Super Admin Custody} + \text{Admin Custody} + \text{Sales Custody}$$
- **Company-Wide (`ALL`):**
  $$\text{Company Total Physical Cash} = \sum_{\text{branches}} \text{Branch Available Physical Cash} + \text{Total Cash In Transit}$$
- Settlements and same-branch cash transfers keep `Total Physical Cash` unchanged ($\Delta = 0$).

---

## 36. Shift Cash / User Balance

**Canonical Services:** `shiftMockService.ts`, `accountReportService.getUserCashCustodyDetails`, `generalLedgerReportService.getUserCashOverview`

- **Formula (Non-Tautological):**
  $$\text{Expected Cash Closing} = \text{Opening Carry Cash} + \text{Cash Inflows} - \text{Cash Outflows}$$
  $$\text{Variance} = \text{Actual Counted Physical Cash} - \text{Expected Cash Closing}$$
  - `Variance = 0`: Balanced | `> 0`: Over | `< 0`: Short.
- **Included Cash Inflows:** POS Cash applied payments (`appliedAmount`, not tendered), Cash Later Customer Collections, Send Money Cash collected, Cash Easy Load collected, Cash Purchase Refunds (`+moneyIn`), Accepted Settlements received (in safe scope), Internal Cash Transfers In, Approved Cash-In adjustments.
- **Included Cash Outflows:** Cash Out customer payouts, Cash Operating Expenses, Cash Purchases, Cash Supplier/Load Vendor payments, Cash Customer Void refunds (`RefundDue > 0`), Accepted Settlements handed over (in sender drawer scope), Internal Cash Transfers Out.
- **Non-Cash Exclusion:** JazzCash, Easypaisa, Bank, and Load Wallet movements are tracked in their separate digital columns — never mixed into Physical Cash Expected Closing.
- **Remaining Carry Forward:** After settlement acceptance/partial acceptance, unaccepted physical cash stays in the user's `SALES_CUSTODY` drawer and populates the next shift's suggested **Opening Carry Cash** (`previousShiftId`, `carryAmount`, `actor`, `timestamp`) — never silently zeroed.

---

## 37. Settlement Flow

**Canonical Service:** `settlementMockService.ts`

- **INPUT:**
  - Submit (`submitSettlement`): `{ userId, userName, branchId, shiftId, sourceAccountId, amount (S), varianceNote? }`
  - Accept / Partial Accept (`acknowledgeSettlement`): `{ settlementId, reviewerId, reviewerName, acceptedAmount (A), destinationAccountId?, verificationNotes? }`
- **VALIDATION:**
  - Sender must be active, belong to `branchId`, own `shiftId` (`branchId` match), own `sourceAccountId` (`PHYSICAL_CASH`, `ACTIVE`, assigned to `SALES` sender, `currentBalance >= S`), `S > 0`.
  - Receiver (`acknowledgeSettlement`): must be active **`ADMIN` or `SUPER_ADMIN`** (`SALES` blocked), `ADMIN` locked to `branchId`, and **strictly blocks self-approval (`reviewer.id === settlement.userId` rejected)**.
  - Accepted amount: $0 < A \le S$ and $A \le \text{sourceAcc.currentBalance}$.
  - **Safe Vault Destination Rule:** `destinationAccountId` must be an active `PHYSICAL_CASH` account in `branchId` with `isManagementVault === true` (or `custodyTier === 'SUPER_ADMIN_CUSTODY'` when `reviewer.role === 'SUPER_ADMIN'`). JazzCash / Easypaisa / Bank / Load Wallet accounts are strictly rejected.
- **GOLDEN PARTIAL ACCEPTANCE EXAMPLE:**
  - Sales Drawer (`SALES_CUSTODY`) = `10,000`, Management Safe (`MANAGEMENT_SAFE`) = `50,000` (Company Cash = `60,000`).
  - Sender submits `S = 10,000`; Admin accepts `A = 8,000`:
    - `sourceAccount` (`SALES_CUSTODY`) `-8,000` $\rightarrow$ Remaining Custody = **`2,000`**
    - `destinationAccount` (`MANAGEMENT_SAFE`) `+8,000` $\rightarrow$ Safe Cash = **`58,000`**
    - Settlement status $\rightarrow$ **`'PARTIALLY_ACCEPTED'`** (`acceptedAmount: 8000`, `remainingAmount: 2000`)
    - Shift `expectedBalances.cash` reduces by `8,000`; remaining `2,000` stays in operator custody and carries forward into next shift Opening Cash.
    - Company Total Physical Cash = `2,000 + 58,000 = 60,000` ($\Delta = 0$).
- **ACCOUNTING EFFECT:** `Dr 1010 Destination Safe`, `Cr 1010 Source Drawer` for `A` only. **Income = `0`, Expense = `0`, Profit = `0`**.
- **REPORT & SCOPE:** `Cash & Settlements -> Settlements` & `User Cash` & `Cash Position`, `Dashboard -> Pending Settlements`.

---

## 38. Inter-Branch Cash Transfer

**Canonical Service:** `interBranchCashTransferMockService.ts`

- **Lifecycle States:** `'DRAFT' -> 'IN_TRANSIT' -> 'RECEIVED'` (plus `'CANCELLED'` from `'DRAFT'`, and `'REVERSED'` from `'IN_TRANSIT'`).
- **Step 1 — Draft (`createDraftTransfer`):** Active `SUPER_ADMIN` or `ADMIN` (must own/control `sourceAccountId` in source branch). Validates distinct concrete branches, both accounts `ACTIVE` & `PHYSICAL_CASH`, `amount > 0`, mandatory `reason`, `sourceAccount.currentBalance >= amount`. Zero balance mutation.
- **Step 2 — Dispatch (`dispatchTransfer`):** Validates `DRAFT` and `ADMIN` branch match to `sourceBranchId`.
  - Deducts `sourceAccountId` (`-amount`), writes `CASH_TRANSFER_OUT` (`MONEY_OUT`) to `accountLedgerMockService`, sets status `'IN_TRANSIT'`.
  - Accounting: `Dr 1015 Cash In Transit`, `Cr 1010 Physical Cash (Source Branch)`.
- **Step 3 — Receive (`receiveTransfer`):** Validates `IN_TRANSIT` and `ADMIN` branch match to `destinationBranchId`.
  - Validates `0 < actualReceivedAmount <= transfer.amount`; if shortage `Math.abs(actual - amount) > 0.01`, requires `discrepancyReason`.
  - Credits `destinationAccountId` (`+actualReceivedAmount`), writes `CASH_TRANSFER_IN` (`MONEY_IN`), sets status `'RECEIVED'`.
  - Accounting: `Dr 1010 Physical Cash (Dest)` (`actual`), `Dr 5040 Cash Variance & Transfer Discrepancy` (`amount - actual` if shortfall), `Cr 1015 Cash In Transit` (`amount`).
- **Cancel / Reverse (`cancelOrReverseTransfer`):** Non-empty `reason` required; `DRAFT -> CANCELLED` (no ledger move); `IN_TRANSIT -> REVERSED` (refunds `sourceAccountId` `+amount` + writes `REVERSAL` ledger entry).
- **Company Cash Invariant:** While `IN_TRANSIT` (no loss), Company Total Physical Cash (`Source + Dest + Transit`) remains unchanged. **Revenue = `0`, Expense = `0`** (unless transfer discrepancy shortfall).

---

## 39. Stock Transfer

**Canonical Service:** `branchStockTransferMockService.ts`

- **Lifecycle States:** `'SUBMITTED' -> 'IN_TRANSIT' -> 'RECEIVED' | 'PARTIALLY_RECEIVED'` (or `'CANCELLED_BEFORE_DISPATCH'` from `'SUBMITTED'`).
- **Step 1 — Create (`createTransfer`):** Requires `fromBranchId !== toBranchId`, concrete branches, `quantity > 0`, `availableBranchStock >= quantity`, and for serialized items exact `deviceIds.length === quantity`.
- **Step 2 — Dispatch (`dispatchTransfer`):**
  - Verifies each serialized device is `AVAILABLE` at `fromBranchId`.
  - Posts `BRANCH_TRANSFER_OUT` at source:
    - **Serialized:** moves devices `AVAILABLE -> IN_TRANSIT` (preserving exact `purchaseCostSnapshot`).
    - **Non-serialized:** consumes oldest source FIFO layers and captures exact `item.transferredLots = mov.consumedLayers` (`[{ layerId, quantity, unitCost, originalAcquisitionDate }]`).
  - **Crucial Rule:** Destination branch inventory does **NOT** increase on dispatch (`Stock In Transit`, COA `1055`).
- **Step 3 — Receive (`receiveTransfer`):**
  - Destination stock posts **only on receipt** (`BRANCH_TRANSFER_IN`):
    - **Serialized:** moves received devices `IN_TRANSIT -> AVAILABLE` at `toBranchId`, keeping **exact `purchaseCostSnapshot` untouched**.
    - **Non-serialized:** creates destination FIFO layer(s) (`createTransferredLayers`) **preserving each lot's exact historical `unitCost` and `originalAcquisitionDate`** (never replaced by destination/product master cost!).
  - Any undelivered shortage (`dispatchCost - receivedCost`) is recorded cleanly in transfer variance & `5030` / `nonRetailWriteOffs`.
- **Accounting / Profit Effect:** `Dr 1055 Stock In Transit / Cr 1050 Source Inventory` on dispatch; `Dr 1050 Dest Inventory / Cr 1055 Stock In Transit` on receipt. **Revenue = `0`, Expense = `0`.**
- **ROLE / BRANCH SCOPE:** Management only (`SUPER_ADMIN` / `ADMIN`).

---

## 40. Account Transfer

**Canonical Service:** `accountTransferMockService.ts`

- **Two Internal Liquidity/Allocation Flows:**
  1. **Same-Branch Account Transfer (`executeTransfer`):** Moves funds between two distinct active accounts in the **same branch** (e.g., Cash Till $\rightarrow$ Bank, Bank $\rightarrow$ Easypaisa, Cash $\rightarrow$ Safe).
     - **Rules:** Active `SUPER_ADMIN` or branch-matched `ADMIN` (`SALES` blocked); concrete `branchId`; `amount > 0`; `fromAccount.currentBalance >= amount || allowNegativeBalance`.
     - **Effect:** `fromAccount -T`, `toAccount +T`; two `INTERNAL_TRANSFER` ledger rows (`MONEY_OUT`, `MONEY_IN`); zero revenue/expense/profit.
  2. **Shared Multi-Branch Allocation Transfer (`executeSharedBranchAllocationTransfer`):**
     - **Rules:** Strictly **`SUPER_ADMIN` only**; transfers balance between two active branch slices sharing the **same `masterAccountId`** (non-`PHYSICAL_CASH`) across different branches.
     - **Effect:** Keeps Company Operational Balance of that shared master account constant (`Sum(Branch Slices)`); posts two `BRANCH_ALLOCATION_TRANSFER` ledger rows; zero income/expense.

---

## 41. Notifications

**Canonical Service:** `notificationService.ts` (subscribes to **21 canonical domain stores**)

- **3 UI Tabs (`NotificationCategory`):** `'ALL' | 'TRANSACTIONS' | 'ALERTS'` (zero Promotional tabs), grouped chronologically (`Today`, `Yesterday`, `DD-MMM-YYYY`), persisting user read state.
- **Role & Branch Visibility:**
  - **`SUPER_ADMIN`:** Sees alerts and transaction notifications for the selected branch or all branches (`ALL`).
  - **`ADMIN`:** Sees alerts and transaction notifications strictly for `assignedBranchId`.
  - **`SALES`:** Strictly isolated to **own branch AND own actor records** (`Sales`, `Collections`, `Voids`, `Money Services`, `Easy Load`, `own Expenses`, `own Settlements`). **Strictly excluded** from Management-only Supplier, Purchase, Vendor, Treasury, Bank/Digital Treasury movements, and Cash/Stock Transfer notifications.
- **Derived Transaction Notification Feeds:** POS Sales, Sales Collections, Customer Void Sales, Money Services, Easy Load Sales, Operating Expenses, Settlements, Load Purchases / Vendor Payments / Vendor Returns (Mgmt), Purchases / Supplier Payments / Purchase Returns (Mgmt), Internal & Inter-Branch Cash Transfers (Mgmt), Stock Transfers (Mgmt), Digital/Bank Ledger movements (Mgmt).
- **Derived Operational Alert Feeds (Sorted `CRITICAL` $\rightarrow$ `WARNING` $\rightarrow$ `INFO`):**
  - Management Alerts (permission-gated): `OUT_OF_STOCK` (Critical), `CASH_VARIANCE` (`|var| > 0.01`, Critical), `LOW_STOCK` (Warning), `PENDING_SETTLEMENT` (Warning), `PENDING_REVERSAL` (Warning), `SCANNER_DRAFT` (Warning), `LOAD_WALLET_LOW` (`< Rs 5,000`, Warning), `INBOUND_CASH_TRANSIT` (Info), `SUPPLIER_OUTSTANDING` (Info), `VENDOR_OUTSTANDING` (Info).
  - Sales Alerts: `CASH_VARIANCE` (Critical), `SHIFT_STATUS` (no active shift, Warning), `PENDING_SETTLEMENT` (Warning), `SCANNER_DRAFT` (Warning), `PENDING_REVERSAL` (Info).

---

## 42. Dashboard

**Canonical Service:** `dashboardMockService.getDashboardData(branchId, independentCounts?)`

### Rules
- Strictly **read-only**; zero hardcoded KPI values or fallback dummy zeroes.
- Date-scoped flow metrics filter strictly on `'TODAY'` using local half-open business day `[startOfDay, startOfNextDay)`.
- Company `'ALL'` aggregates branch-by-branch independently (`Sum(branch KPI)`) plus company-wide transit balances — never pooling branch ledgers first.

### Canonical Dashboard Metrics & Exact Sources

| Metric | Exact Canonical Source |
|---|---|
| **Today Net Retail Sales** | `financialReportService.getIncomeStatement(b, today).netRetailSales` |
| **Today Collections** | `salesReportService.getRetailSummary(b, today).netCollections` (plus `todayGrossCollections`) |
| **Today Retail Gross Profit** | `incomeStatement.retailGrossProfit` (`netRetailSales - retailCOGS`) |
| **Today Operating Profit** | `incomeStatement.operatingProfit` |
| **Today Operating Expenses** | `incomeStatement.operatingExpenses` |
| **Money Service Fee Income** | `incomeStatement.moneyServiceFeeIncome` (`Principal` excluded) |
| **Easy Load Income** | `incomeStatement.easyLoadServiceFeeIncome + incomeStatement.providerCommissionIncome` (`Face Value` excluded) |
| **Total Customer Receivables** | `customerLedgerMockService.getBranchCustomerReceivables(b)` |
| **Total Supplier Payables** | `supplierLedgerMockService.getTotalOutstandingPayable(b)` (+ extended `easyLoadVendorPayables` / `easyLoadVendorAdvances`) |
| **Total Physical Cash** | Single branch: `branchAvailableCash`; `ALL`: `Sum(branchAvailableCash) + cashInTransit` (+ breakdown `branchAvailableCash`, `cashInTransit`, `cashInTransitInbound`, `cashInTransitOutbound`) |
| **Management / Safe Cash** | `paymentAccountMockService.getPhysicalCashCustodyBreakdown(b).managementSafeCash` |
| **Super Admin Custody** | `custodyBreakdown.superAdminCustodyCash` |
| **Admin Custody** | `custodyBreakdown.adminCustodyCash` |
| **Sales Custody** | `custodyBreakdown.salesCustodyCash` |
| **Bank / Online Balances** | Sum of `currentBalance` for `BANK` + `ONLINE_ACCOUNT` accounts |
| **JazzCash Balance** | Sum of `currentBalance` for `JAZZCASH` accounts |
| **Easypaisa Balance** | Sum of `currentBalance` for `EASYPAISA` accounts |
| **Load Wallet / Service Float** | Sum of `currentBalance` for `LOAD_WALLET` accounts (strictly isolated) |
| **FIFO Inventory Cost Value** | `inventoryReportService.getValuationSummary(b).totalCostValuation` |
| **Low Stock** | `inventoryAlertService.getLowStockItems(b).length` |
| **Active Shifts** | Count of shifts with `status === 'ACTIVE'` in branch scope |
| **Pending Settlements** | `settlementMockService.getPendingSettlements(b).length` |
| **Pending Reversals** | `moneyServiceReversalRequestMockService.getPendingRequests(b).length + salesReversalMockService.getRequests(b).filter(PENDING).length` |
| **Cash Variance** | `dailyReconciliationService.getReconciliation(b, today, independentCounts).cashReconciliation.cashVariance` |

Also serves 16 `summaryCards`, 7 derived `attentionItems`, 6 `todayActivity` rows, and `roleCustody` breakdown.

---

## 43. Reporting Architecture

**Canonical UI & Services:** `ReportingCenterScreen` (`src/app/management/reporting-center-screen.tsx`), `src/components/reports/*`, `src/services/reports/*`, `reportExportService.ts`

### Strict 7-Family Structure
Reporting Home renders **ONLY the 7 Report Family cards**. Filter controls (`Branch`, `Date Range` preset/custom, `Search`, `User`) appear **only inside** the opened report views:
1. **Financial**
2. **Sales & Customers**
3. **Inventory & Stock**
4. **Purchases & Suppliers**
5. **Money Services**
6. **Easy Load**
7. **Cash & Settlements**

- **Tax Removal:** Zero Tax Summary or Tax Liability report exists anywhere in Reporting Center.
- **Exports (`reportExportService`):** Export modal binds strictly to `activeExportData` (`CSV / Excel`, `PDF / HTML`, `Print`) using current active filters with zero side effects.
- **Drilldown:** Tapping rows opens canonical detail modals (`InvoiceDetailModal`, `PurchaseDetailModal`, `ProductDetailModal`, `SupplierDetailModal`, `CustomerDetailModal`, `MoneyServiceDetailModal`, etc.).

---

## 44. Financial Reports

**Canonical Services:** `financialReportService.ts`, `generalLedgerReportService.ts`, `branchComparisonService.ts`

1. **Income & Expense (`income-expense`):** Period summary of `Retail Gross Profit + Service Income - Operating Expenses = Operating Profit`, strictly excluding Purchases, Supplier/Vendor Payments, Customer Collections, MS Principal, Easy Load Face Value, Transfers, Settlements, and Tax (`0`).
2. **Detailed Income (`detailed-income`):** 4 canonical income categories (`4010-GP` Retail Gross Profit = `Net Retail Sales - COGS`, `4020` Money Service Fee Income, `4030-M` Easy Load Margin & Surcharge, `4030-C` Provider Commission Income).
3. **Detailed Expenses (`detailed-expenses`):** Chronological `POSTED` operating expenses from `expenseMockService` filtered by `postedAt || createdAt`, category, payee/vendor, payment account, branch, and actor user.
4. **Profit & Loss (`pnl`):** Full bridge (`Gross Sales - Discounts - Returned/Reversed Net Sales = Net Retail Sales`, `- Retail COGS = Retail Gross Profit`, `+ Money Service Fee + Easy Load Income + Provider Commission = Total Operating Income`, `- Operating Expenses = Operating Profit`) plus Super Admin Branch Comparison (`branchComparisonService.getBranchComparisonRows`).
5. **Cash Book (`getCashBook` — Internal Engine Only):** Client-facing Cash Book tab is retired from `ReportingCenterScreen`; internally `generalLedgerReportService.getCashBook` continues to verify chronological `PHYSICAL_CASH` movements (`Opening Cash + Sum(Cash In) - Sum(Cash Out) = Closing Cash`) and account reconciliation.
6. **Trial Balance (`trial`):** Debit/Credit summation over projected `accountingProjectionService` journal entries (`Total Closing Debit === Total Closing Credit`).
7. **Balance Sheet (`bs`):** Point-in-time `Assets === Liabilities + Equity` derived directly from canonical balances (`1010..1090`, `2010..2030`, `3010..3020`).

---

## 45. Sales Reports

**Canonical Service:** `salesReportService.ts`

1. **Sales (`sales`):**
   - `getRetailSummary`: Gross Sales, Line & Invoice Discounts, Returns/Reversals Net, `Net Retail Sales`, FIFO/Exact `Retail COGS`, `Gross Retail Profit`, Invoice Count, Items Sold, Gross vs Net Collections.
   - `getProductSalesRows`: Per-SKU `qtySold`, `netSales`, `cogs`, `grossProfit`, `marginPct`, `imeiCount` reconciling strictly to `Sales Summary` (`Net Retail Sales` & `COGS`).
   - `getFilteredInvoices`: Full searchable list of `SalesInvoice` vouchers.
2. **Receivables (`receivables`):** `getCustomerOutstandingRows` from `customerLedgerMockService` + open invoice count (`Closing Receivable > 0` vs `Customer Advance < 0`).
3. **Collections (`collections`):** `getCustomerCollectionRows` listing every immutable `SalesPayment` (`POS_SALE_PAYMENT` + `LATER_CUSTOMER_PAYMENT` + `CUSTOMER_ADVANCE`), showing payment account, collector actor, method, reference, timestamp, and `remainingOutstandingAfter`.
4. **Voids (`voids` — `getCustomerVoidReportRows`):** Merges `salesReturnMockService` + `salesReversalMockService`. Exact required columns (`CustomerVoidReportRow`):
   - `voidRef` (`SRET-...` / `SREV-...`)
   - `voidReasonType` / `voidReasonTypeLabel` (`Void Type`: Wrong Entry / Duplicate Sale / Product Return / Other)
   - `originalInvoiceNo` (`Invoice`)
   - `customerName` (`Customer`)
   - `productSummary` / `imeisSummary` (`Product / IMEI`)
   - `quantity` (`Qty`)
   - `voidValue` (`Void Value`)
   - `outstandingReduction` (`Outstanding Reduction`)
   - `actualRefund` (`Actual Refund`)
   - `refundSource` (`Refund Source` account name or `'Outstanding Reduction Only'`)
   - `stockResult` (`Stock Result`: Restocked (Sellable) / Damaged (Write-Off) / Mixed / Wrong Entry Stock Restored / Pending Review)
   - `narration` (`Narration`)
   - `voidedBy` / `voidedByRole` (`Voided By`)
   - `branchName` (`Branch`)
   - `timestamp` (`Date / Time`)

---

## 46. Inventory Reports

**Canonical Service:** `inventoryReportService.ts` + `supplierReportService.ts` (`getPurchaseReturnReportRows`)

1. **Stock (`stock` — `getStockReconciliationRows` & `getValuationSummary`):** Per `(branchId, productId)` reconciliation proving `Opening Qty + In Qty - Out Qty = Closing Qty`, `qtyVariance`, `closingCostValue`, and `stockStatus` (`IN_STOCK | LOW_STOCK | OUT_OF_STOCK | INACTIVE`).
2. **Movement (`movement` — `getStockMovementRows`):** Chronological audit of all 15 `StockMovementType` movements (`OPENING_STOCK_IN`, `PURCHASE_IN`, `POS_SALE_OUT`, `CUSTOMER_RETURN_IN`, `SUPPLIER_RETURN_OUT`, `BRANCH_TRANSFER_OUT/IN`, `DAMAGE_OUT`, `LOSS_OUT`, `ADJUSTMENT_IN/OUT`, `RECONCILIATION_IN/OUT`, `REVERSAL_IN/OUT`) with actor, timestamp, and unit cost snapshot.
3. **FIFO / IMEI (`fifo-imei` — `getFifoValuationRows` & `getImeiStockRows`):**
   - Remaining non-serialized FIFO lots (`layerId`, `sourceType`, `sourceId`, `originalAcquisitionDate`, `quantityReceived`, `quantityRemaining`, `unitAcquisitionCost`, `remainingCostValue`).
   - All serialized `InventoryDevice` rows (`imei1`, `imei2`, `serialNumber`, `stockStatus`, `exactCostPrice`, `salePriceSnapshot`, `branch`).
4. **Damage / Loss (`damage-loss` — `getDamageLossRows` + Damaged Customer Voids):** Historical FIFO/IMEI write-off quantities, exact lost cost values, reason codes, and notes.
5. **Returns (`returns`):** Unified Inventory Returns tab pairing Customer Void Stock Restocks (`salesReturnMockService`) with Supplier Product Returns (`supplierReportService.getPurchaseReturnReportRows`) & Branch Transfers (`getBranchTransferRows`).

---

## 47. Purchase / Supplier Reports

**Canonical Service:** `supplierReportService.ts`

1. **Purchases (`purchases` — `getPurchaseVoucherRows` & `getPurchasesSummary`):** Purchase totals, upfront paid, credit payable created, purchase returns value, net purchase value (never classified as Expense).
2. **Suppliers (`suppliers` — `getSupplierOutstandingRows`):** Strict `(supplierId, branchId)` Closing Balance (`Opening + Credit Purchases - Payments - Return Credits +/- Adjustments`), showing Payables (`> 0`) and Advances (`< 0`) distinctly with zero cross-branch netting.
3. **Payments (`payments` — `getSupplierPaymentRows`):** All `SupplierPayment` records (`SPAY-...`) with branch, payment account, reference, actor, and timestamp.
4. **Product Returns (`returns` — `getPurchaseReturnReportRows`):** Supplier `PurchaseReturn` rows (`PRET-...`), detailing `totalReturnValue`, `payableReduction`, `cashRefundReceived`, `supplierAdvanceCreated`, resolution mode, reason, items/IMEIs, and actor.

---

## 48. Money Service Reports

**Canonical Service:** `moneyServiceReportService.ts`

1. **Transactions (`transactions`):** Chronological `MoneyServiceTransaction` feed filtered by branch, date range, user, and search — separating **Principal Volume (`serviceAmount`)** vs **Service Charge (`feeAmount`)**, status (`POSTED`, `REVERSED`), official reference, customer, source/destination/cash accounts, branch, and user actor.
2. **Accounts / Providers (`accounts` — `getProviderRows`):** Per provider/account summary showing principal inflows/outflows, transaction count, fee income earned (net of reversals), and current account operational balances.

---

## 49. Easy Load Reports

**Canonical Service:** `easyLoadReportService.ts`

1. **Providers (`providers` — `getNetworkRows` & `getLoadBalanceRows`):** Dynamically reads active providers from `loadProviderMockService` — displaying **Load Wallet Face Balance (`currentBalance`)**, **Cost Basis Value**, total Load Sold (face), Customer Charges, **Margin Income (`P_sell - CB`)**, and recognized Provider Commission. *(Ambiguity #12 noted in Section 68 on `getLoadBalanceRows` factor estimation).*
2. **Transactions (`transactions` — `getTransactionRows`):** All `EasyLoadTransaction` records (`LOAD` and `PACKAGE`), package details, customer mobile, face value, cost basis, selling price, margin, commission, payment account/outstanding, status, branch, and user.
3. **Vendors (`vendors` — `getVendorPayableRows`):** Branch-isolated `Easy Load Vendor Payable` (`> 0`) and `Vendor Advance` (`< 0`) balances (`Opening + Purchases - Payments - Returns +/- Adjustments`).
4. **Returns (`returns` — `getVendorReturnRows`):** All `VENDOR_RETURN` records from `loadVendorLedgerMockService` (`returnedFaceValue`, `costBasisReversed`, `cashRefundReceived`, `vendorCreditApplied`, `payableBefore -> payableAfter`).

---

## 50. Cash & Settlement Reports

**Canonical Services:** `accountReportService.ts`, `shiftReportService.ts`, `dailyReconciliationService.ts`, `generalLedgerReportService.ts`

1. **Cash Position (`cash-position`):** Live `Physical Cash Custody Breakdown` (`Management/Safe`, `Super Admin Custody`, `Admin Custody`, `Sales Custody`, `Cash In Transit`) + `Daily Reconciliation` (`Opening Cash + Inflows - Outflows = Expected vs Actual Counted -> Cash Variance`, counting `PURCHASE_REFUND` as Cash In `+moneyIn`).
2. **Accounts (`accounts` — `getAccountReconciliationItems`):** Period reconciliation across every `PHYSICAL_CASH`, `BANK`, `ONLINE_ACCOUNT`, `JAZZCASH`, `EASYPAISA`, and `LOAD_WALLET` account (`Opening + Money In - Money Out = Expected Closing`, flagging digital accounts without independent provider statement as `LEDGER_ONLY` instead of fake balanced zero).
3. **Transfers (`transfers`):** Same-branch `Account Transfers`, Super Admin `Shared Allocation Transfers`, and `Inter-Branch Cash Transfers` (`DRAFT / IN_TRANSIT / RECEIVED / CANCELLED / REVERSED`).
4. **Settlements (`settlements`):** Full audit trail of submitted, accepted, partially accepted, and rejected settlements (`submittedAmount`, `acceptedAmount`, remaining carry-forward custody, source drawer, destination safe, non-self-approver reviewer).
5. **User Cash (`user-cash` — `generalLedgerReportService.getUserCashOverview`):** Answers *"Abhi kis user ke paas kitna cash hai?"* showing each custodian's `custodyTier`, `openingCarry`, `cashIn`, `cashOut`, `settlementsOut`, `pendingSettlement`, `currentCashHeld`, and shift `variance`.

---

## 51. Operating Profit Formula

Exact canonical formula implemented across `financialReportService.ts` & `dashboardMockService.ts`:

$$\text{Net Retail Sales} = \text{Gross Retail Sales} - \text{Discounts} - \text{Voided/Returned/Reversed Net Sales}$$
$$\text{Retail Gross Profit} = \text{Net Retail Sales} - \text{Net Retail COGS (FIFO + Exact IMEI)}$$
$$\text{Total Service Income} = \text{Money Service Fee Income} + \text{Easy Load Margin Income} + \text{Provider Commission Income} + \text{Other Approved Operating Income}$$
$$\text{Operating Profit} = \text{Retail Gross Profit} + \text{Total Service Income} - \text{Operating Expenses}$$

### Explicit Permanent Exclusions (NEVER inside Operating Profit)
- **Inventory Purchases** (Asset `1050` capitalization)
- **Supplier Payments & Easy Load Vendor Payments** (Liability `2010` / `2020` settlements)
- **Customer Receivable Collections** (Asset swap: Cash/Account up, Receivable `1060` down)
- **Settlements & Internal Account Transfers & Inter-Branch Transfers** (Zero-sum custody/asset movements)
- **Money Service Principal (`serviceAmount`)** & **Easy Load Face Value (`faceValue`)** (Float/custody volume, not revenue)
- **Sales Tax** (Out of scope: always `0`)

*(Note: Non-retail inventory write-offs `5030` and cash/transfer discrepancies `5040` are deducted from Operating Profit inside Balance Sheet `netRetainedEarnings = operatingProfit - nonRetailWriteOffs` so Balance Sheet `Assets === Liabilities + Equity` holds exactly.)*

---

## 52. Trial Balance

**Canonical Service:** `generalLedgerReportService.getTrialBalance(branchId, range?, userId?)`

- Aggregates every projected double-entry line generated by `accountingProjectionService.getJournalEntries`.
- **Scope Behavior:**
  - Single `branchId`: projects only that branch's canonical transactions.
  - `'ALL'`: aggregates entries across all company branches (preserving inter-branch transit/clearing movements).
  - **Date Range Note (`Ambiguity #13` in Section 68):** Cumulative mode (`!range`) sets `includeOpeningBaselines: true`; passing a bounded `range` projects period journal activity only (`includeOpeningBaselines: false`).
- **Mandatory Invariant (Verified Zero-Plug):**
  $$\sum \text{Total Closing Debits} \equiv \sum \text{Total Closing Credits} \quad (\text{difference} = 0,\; \text{unbalancedEntriesCount} = 0)$$
  No runtime forced balancing plug is permitted.

---

## 53. Balance Sheet

**Canonical Service:** `generalLedgerReportService.getBalanceSheet(branchId, asOfDate)`

- Always computed **branch-by-branch independently** first; company `'ALL'` aggregates branch Balance Sheets (`Sum(branch Assets/Liabilities/Equity)`, canceling net `1090 Inter-Branch Clearing` to `0` company-wide).
- **Mandatory Invariant (Zero-Plug):**
  $$\text{Total Assets} \equiv \text{Total Liabilities} + \text{Total Equity} \quad (|\text{difference}| < 0.02)$$
- **Exact Component Composition:**
  - **Assets:** `1010 Physical Cash` (`branchAvailableCash`) + `1015 Cash In Transit` + `1020 Bank & Online` + `1030 JazzCash & Easypaisa` + `1040 Easy Load Float Asset (Cost Basis)` + `1050 Inventory Asset (FIFO + Exact IMEI)` + `1055 Stock In Transit` + `1060 Customer Receivables` + `1070 Supplier Advances` + `1080 Easy Load Vendor Advances` + `1085 Provider Commission Receivable` + (`1090 Inter-Branch Clearing` per branch if non-zero).
  - **Liabilities:** `2010 Supplier Payables` + `2020 Easy Load Vendor Payables` + `2030 Customer Advances & Overpayments`.
  - **Equity:** `3010 Owner Capital & Opening Equity` (deterministic opening baselines) + `3020 Retained Earnings / Current Profit` (`Cumulative Operating Profit - Non-Retail Inventory Write-Offs & Transfer Shortages`).

---

## 54. Chart of Accounts (Internal Accounting Engine Only — Hidden from Client UI)

**Canonical Service:** `accountingAccountService.ts` (`CORE_ACCOUNTS_SEED` — 24 system-managed protected core accounts; `canDelete = false`, `canEditCodeOrCategory = false`; client-facing COA UI removed from `Accounts & Finance`):

| Category (Normal) | Code | Account Name | Mapped Operational Meaning |
|---|---|---|---|
| **ASSETS** (`DEBIT`) | `1010` | Physical Cash & Tills | All `PHYSICAL_CASH` drawers, custody & safe vaults |
| **ASSETS** (`DEBIT`) | `1015` | Cash In Transit | Outbound `IN_TRANSIT` inter-branch physical cash |
| **ASSETS** (`DEBIT`) | `1020` | Bank & Online Accounts | `BANK`, `ONLINE_ACCOUNT`, `OTHER` accounts |
| **ASSETS** (`DEBIT`) | `1030` | Mobile Wallets (JazzCash & Easypaisa) | `JAZZCASH`, `EASYPAISA` accounts |
| **ASSETS** (`DEBIT`) | `1040` | Easy Load Float Inventory (Cost Basis) | Wholesale cost value of `LOAD_WALLET` airtime |
| **ASSETS** (`DEBIT`) | `1050` | Inventory Asset (FIFO & Serialized IMEI) | Remaining FIFO layers + `AVAILABLE` serialized devices |
| **ASSETS** (`DEBIT`) | `1055` | Stock In Transit (Inter-Branch) | Dispatched `IN_TRANSIT` stock transfers |
| **ASSETS** (`DEBIT`) | `1060` | Customer Receivables | Positive branch balances in Customer Ledger |
| **ASSETS** (`DEBIT`) | `1070` | Supplier Advances | Negative branch balances (`abs`) in Supplier Ledger |
| **ASSETS** (`DEBIT`) | `1080` | Easy Load Vendor Advances | Negative branch balances (`abs`) in EL Vendor Ledger |
| **ASSETS** (`DEBIT`) | `1085` | Provider Commission Receivable | Accrued separate Easy Load provider commissions |
| **ASSETS** (`DEBIT`) | `1090` | Inter-Branch Clearing (Net) | Dynamic net per-branch clearing (sums to `0` at company `ALL`) |
| **LIABILITIES** (`CREDIT`) | `2010` | Supplier Payables | Positive branch balances owed to product suppliers |
| **LIABILITIES** (`CREDIT`) | `2020` | Easy Load Vendor Payables | Positive branch balances owed to Easy Load wholesalers |
| **LIABILITIES** (`CREDIT`) | `2030` | Customer Advances & Overpayments | Negative branch balances (`abs`) / confirmed excess advances |
| **EQUITY** (`CREDIT`) | `3010` | Owner Capital & Opening Equity | Opening stock, cash, bank, receivable/payable baselines |
| **EQUITY** (`CREDIT`) | `3020` | Retained Earnings / Current Profit | `Cumulative Operating Profit - Write-Offs/Shortages` |
| **INCOME** (`CREDIT`) | `4010` | Retail Sales Revenue | Net retail invoice revenue (`Tax = 0`) |
| **INCOME** (`CREDIT`) | `4020` | Money Service Fee Income | Service charges only (principal excluded) |
| **INCOME** (`CREDIT`) | `4030` | Easy Load Margin & Commission Income | `(P_sell - CB) + Provider Commission` (face value excluded) |
| **INCOME** (`CREDIT`) | `4040` | Other Approved Operating Income | Approved ancillary operating income |
| **EXPENSES** (`DEBIT`) | `5010` | Cost of Goods Sold (Retail COGS) | Historical FIFO + Exact IMEI cost net of sellable void reversals |
| **EXPENSES** (`DEBIT`) | `5020` | Operating Expenses | Rent, utilities, staff/misc posted operating expenses |
| **EXPENSES** (`DEBIT`) | `5030` | Inventory Damage, Loss & Write-Off | `DAMAGE_OUT`, `LOSS_OUT`, `DAMAGED_RETURN`, net adjustments, shortages |
| **EXPENSES** (`DEBIT`) | `5040` | Cash Variance & Transfer Discrepancy | Inter-branch cash shortages / approved variance adjustments |

---

## 55. User / Actor Attribution

Every persisted transaction separates **Who performed the action (Actor)** from **Which Payment Account / Custody Tier moved money (Source/Destination)**:

- **Sales & Collections:** `createdBy`, `createdByName`, `actorUserId`, `actorUserName` (`Sold By` / `Collected By`)
- **Customer Void / Reversal:** `voidedByUserId`, `voidedByName`, `voidedByRole`, `refundedByUserId`, `refundedByName`, `requestedBy`, `requestedById`, `requestedByRole`, `approvedBy`, `approvedById`, `postedBy`, `postedById`, `postedByRole`, `rejectedBy`, `rejectedById`
- **Purchases & Returns:** `enteredBy`, `userId`, `userName` (`Purchased/Entered By`, `Paid By`)
- **Inventory & Adjustments:** `userId`, `startedBy`, `approvedBy`, `dispatchedBy`, `receivedBy`, `createdBy`, `updatedBy`
- **Ledgers (`AccountLedger`, `CustomerLedger`, `SupplierLedger`, `LoadVendorLedger`):** `actorUserId` / `userId`, `actorUserName` / `userName`
- **Settlements & Transfers:** `userId` (`Submitted By`), `acceptedBy` / `reviewerId` / `reviewerName` (`Accepted By`), `initiatedByUserId`, `dispatchedByUserId`, `receivedByUserId`, `approvedByUserId`
- **Money Services / Easy Load / Expenses:** `userId`, `userName`, `approvedBy`, `reversedBy`

---

## 56. Append-Only / History Rules

1. **No Hard Deletes:** Posted invoices, initial POS payment rows, later `Collect Payment` installments, ledger entries, stock movements, FIFO layers, serialized IMEI history, Money Service records, Easy Load sales, Purchases, Supplier Payments, Expenses, Settlements, and Transfers are **never deleted or mutated in place to erase history**.
2. **Immutable Payments:** Collecting receivables later appends brand-new `SalesPayment` (`LATER_CUSTOMER_PAYMENT`) records and new ledger lines; original initial payment rows remain untouched.
3. **Controlled Corrections Only:** Business errors are corrected solely via **Void Sale** (`salesReturnMockService` / `salesReversalMockService`), **Product Return** (`purchaseReturnMockService`), **Reversal** (`MONEY_SERVICE_REVERSAL`, `EASY_LOAD` reversal, `EXPENSE_REVERSAL`, `CASH_TRANSFER_REVERSAL`), or **Stock Adjustment / Physical Count** (`ADJUSTMENT_IN/OUT`, `RECONCILIATION_IN/OUT`) linked back to the original document (`originalInvoiceId`, `purchaseId`, `reversalOfMovementId`, `reversalLinkage`).
4. **Side-Effect-Free Reprints & Exports:** Thermal 80mm receipt reprints (`isReprint = true`) and Report Center exports/prints execute **zero** database/store mutations.

---

## 57. Identity / Branch Snapshots

To ensure later edits to Users, Branches, Products, Fees, or Accounts never rewrite historical numbers or reports, posted transactions snapshot:
- **Actor & Branch:** `branchId`, `branchName`, `userId`, `userName` / `actorUserName`, `role` (`voidedByRole`, `requestedByRole`).
- **Product & Costing:** `productName`, `sku`, `barcode`, `unitSalePrice`, `unitCostSnapshot`, `lineCOGS`, `consumedLayers` (`[{ layerId, quantity, unitCost, originalAcquisitionDate }]`), `deviceCostSnapshots`, `imeis`.
- **Device Acquisition:** `InventoryDevice.purchaseCostSnapshot`, `salePriceSnapshot`, `sourceType`, `sourceReference`.
- **Accounts & Transfers:** `paymentAccountName`, `paymentMethod`, `openingBalance` (`OPENING_BALANCE` ledger entry), `custodyTier`, `balanceAfter`.
- **Money Services & Easy Load:** `feeRuleSnapshot`, `providerName`, `packageName`, `costBasisSnapshot`, `unitCostFactor`, `marginProfit`, `providerCommission`.

---

## 58. Data Entities for Backend

Logical entity catalog (matching exact frontend TypeScript models — **SQL table DDL intentionally deferred**):
- **Core Platform:** `User`, `Role`, `Permission`, `Branch`, `Counter`, `ShiftRecord` (`Shift`), `BusinessSettings`
- **Customer & Retail:** `Customer`, `CustomerLedgerEntry`, `SalesInvoice`, `SalesInvoiceLine`, `SalesPayment`, `SalesReturn` (Void Sale), `SalesReturnItem`, `SalesReversalRequest`
- **Inventory & Supply Chain:** `ProductCategory`, `Brand`, `Unit`, `Product`, `InventoryDevice` (`IMEI`), `DeviceHistoryEvent`, `InventoryFifoLayer`, `StockMovement`, `PhysicalCountSession`, `PhysicalCountItem`, `BranchTransfer`, `TransferItem`, `BulkImportHistoryRecord`
- **Purchases & Suppliers:** `Supplier`, `SupplierLedgerEntry`, `Purchase`, `PurchaseItem`, `PurchaseDraft`, `SupplierPayment`, `PurchaseReturn`, `PurchaseReturnItem`
- **Cash, Banking & Accounting:** `PaymentAccountMaster`, `PaymentAccount` (`PaymentAccountBranchBalance`), `AccountLedgerEntry`, `AccountTransfer`, `InterBranchCashTransfer`, `Settlement`, `AccountingAccount` (COA), `JournalEntry`, `JournalLine`
- **Telecom & Services:** `FeeRule`, `FeeSlabTier`, `MoneyServiceTransaction`, `MoneyServiceDraft`, `MoneyServiceReversalRequest`, `ServiceFeeIncomeEntry`, `LoadProvider`, `LoadPackage`, `LoadCostLayer`, `LoadWalletMovement`, `LoadVendor`, `LoadVendorLedgerEntry`, `EasyLoadTransaction`, `EasyLoadDraft`
- **Expenses, Scanner & Alerts:** `ExpenseCategory`, `Expense`, `ReceiptExtractionResult` (`ReceiptScan`), `EasyLoadReceiptExtractionResult`, `NotificationReadState`

---

## 59. Backend API Replacement Map

| Current Frontend Service (`src/services/*`) | Future Backend Responsibility |
|---|---|
| `authService` + `mockAuthRepository` | `/api/v1/auth/*` (JWT/cookie auth, bcrypt verification, live status/branch session check) |
| `userMockService` + `permissionMockService` | `/api/v1/users/*` (canonical user CRUD, RBAC enforcement, protected Super Admin lock) |
| `branchMockService` + `counterMockService` | `/api/v1/branches/*`, `/api/v1/counters/*` (branch CRUD, Super Admin HQ protection) |
| `shiftMockService` + `settlementMockService` | `/api/v1/shifts/*`, `/api/v1/settlements/*` (active shift checks, carry-forward, non-self-approval safe handover) |
| `paymentAccountMockService` + `accountLedgerMockService` + `accountTransferMockService` + `interBranchCashTransferMockService` | `/api/v1/payment-accounts/*`, `/api/v1/transfers/*` (shared master slices, append-only ledger, cash-in-transit) |
| `productMockService` + category/brand/unit + `inventoryDeviceMockService` + `fifoLayerService` + `stockMovementMockService` + `inventoryOnboardingService` + `inventoryBulkImportService` + `physicalCountMockService` + `branchStockTransferMockService` | `/api/v1/inventory/*` (product/barcode uniqueness, exact IMEI state machine, ACID FIFO consumption/restoration, bulk XLSX import, transfers) |
| `supplierMockService` + `supplierLedgerMockService` + `purchaseMockService` + `supplierPaymentMockService` + `purchaseReturnMockService` | `/api/v1/suppliers/*`, `/api/v1/purchases/*` (ACID purchases, branch-isolated supplier ledger, payable-first Product Returns) |
| `customerMockService` + `customerLedgerMockService` + `salesMockService` + `salesReturnMockService` + `salesReversalMockService` | `/api/v1/customers/*`, `/api/v1/customer-ledger/*`, `/api/v1/sales/*` (POS, Specific/Oldest-First collections, Void Sale `min(O, RV)`, reversals) |
| `feeRuleMockService` + `moneyServiceMockService` + `moneyServiceDraftService` + `moneyServiceReversalRequestMockService` + `serviceFeeIncomeMockService` | `/api/v1/money-services/*`, `/api/v1/fee-rules/*` (slabs/rules, principal vs fee posting, duplicate ref check, reversals) |
| `loadProviderMockService` + `loadPackageMockService` + `loadAccountMockService` + `loadVendorMockService` + `loadVendorLedgerMockService` + `easyLoadMockService` + `scannerDraftService` | `/api/v1/easy-load/*` (providers, packages, float cost layers, vendor payables/returns, load/package sales) |
| `expenseMockService` + `expenseCategoryMockService` + `businessSettingsService` | `/api/v1/expenses/*`, `/api/v1/settings/*` (threshold approvals, settings, logo/receipt footer config) |
| `receiptExtractionService` | `/api/v1/scanner/extract` (backend-only Gemini/OCR integration + signed image upload; draft creation only) |
| `dashboardMockService` + `accountingAccountService` + `accountingProjectionService` + `src/services/reports/*` + `notificationService` | `/api/v1/dashboard`, `/api/v1/reports/*`, `/api/v1/notifications` (SQL read views, COA/GL projection, TB/BS/P&L queries) |

---

## 60. Critical Backend Transaction Boundaries

All multi-record writes **MUST execute inside a single ACID PostgreSQL transaction (`BEGIN ... COMMIT`, lock target accounts/layers/devices with `SELECT ... FOR UPDATE`)** so partial state is impossible:

1. **POS Sale Posting:** Active shift check + product/IMEI locks (`AVAILABLE -> SOLD`) + FIFO consumption + `POS_SALE_OUT` movements + `SalesInvoice` + `SalesPayment` rows + `PaymentAccount` increments + `AccountLedger` + `CustomerLedger` (`SALE_INVOICE` + `PAYMENT_RECEIVED`) + `Shift` expected balances.
2. **Customer Collection (Specific / Oldest-First Total Balance):** Open invoice lock + proportional/oldest allocation loop + immutable `SalesPayment` rows + invoice status updates + `PaymentAccount` + `AccountLedger` + `CustomerLedger` (`PAYMENT_RECEIVED` / `CUSTOMER_ADVANCE`) + `Shift`.
3. **Customer Void Sale (`postVoidSale` / Reversal):** Invoice & line locks (`remainingQty >= reqQty`) + `min(O, RV)` calculation + refund account sufficiency check (`>= RefundDue`) + IMEI update (`AVAILABLE` or `DAMAGED`) + FIFO restock restoration + invoice `returnCreditsApplied` / `outstanding` / `returnStatus` + `CustomerLedger` (`RETURN_CREDIT` + `REFUND_PAID`) + `AccountLedger` refund payout.
4. **Purchase Posting:** Device creation (`AVAILABLE`) + `PURCHASE_IN` FIFO layers + `Product.defaultPurchaseCost` update + `Purchase` header/lines + `PaymentAccount` deduction + `AccountLedger` + `SupplierLedger` (`CREDIT_PURCHASE` + optional `SUPPLIER_PAYMENT`).
5. **Supplier Product Return:** Purchase & device locks + stock sufficiency + `min(O_pur, RV)` paid/credit breakdown + IMEI (`RETURNED_TO_SUPPLIER`) + `SUPPLIER_RETURN_OUT` (originating purchase layer priority) + `Purchase` return tracking + `SupplierLedger` (`PURCHASE_RETURN`) + `PaymentAccount` (`PURCHASE_REFUND` `MONEY_IN` if refunded).
6. **Supplier Payment & Easy Load Vendor Purchase/Payment/Return:** Payable check + `PaymentAccount` + `AccountLedger` + `SupplierLedger` / `LoadVendorLedger` + (`LoadWallet` & `LoadCostLayer`).
7. **Money Service Post / Reversal:** Principal & cash account balance locks + duplicate official ref unique constraint + `MoneyServiceTransaction` + both/all `PaymentAccount` legs + `AccountLedger` + `ServiceFeeIncome` + `CustomerLedger` (if credit) + `Shift`.
8. **Easy Load Sale / Reversal / Customer Refund:** `LOAD_WALLET` face lock + `LoadCostLayer` FIFO cost consumption + collection account credit + `AccountLedger` + `LoadWalletMovement` + `CustomerLedger` + `Shift`.
9. **Settlement Acceptance:** Non-self-approval + safe destination check + source `PHYSICAL_CASH` debit + safe `PHYSICAL_CASH` credit + `AccountLedger` pair + `Shift` settlement cash deduction + `Settlement` status (`ACCEPTED` / `PARTIALLY_ACCEPTED`).
10. **Cash Transfer & Stock Transfer Dispatch / Receipt:** Status transition lock (`DRAFT -> IN_TRANSIT -> RECEIVED`) + source stock/cash debit + destination stock/FIFO/IMEI/cash receipt credit + variance/shortage recording.

---

## 61. Idempotency / Duplicate Protection

Backend MUST accept and persist unique `idempotencyKey` constraints (returning stored original result or rejecting replay safely) and database unique indexes across:

1. **Sales (`salesMockService`):** `collectPayment` uses `idempotencyKey` map (note `collectCustomerBalance` should also receive an `idempotencyKey` in API). Invoice numbers `INV-{branchCode}-NNNNNN` & receipt numbers `RCPT-...` unique.
2. **Customer Void Sale (`salesReturnMockService`):** `idempotencyKey` check + return number collision guard + `invoice.status !== 'REVERSED'` + line-level `qty <= remaining` + single-use IMEI check (`SOLD`, not already returned/reversed) + duplicate `SalesReversalRequest` open check.
3. **Purchases & Product Returns (`purchaseMockService`, `purchaseReturnMockService`):** `purchaseReturnMockService` validates `idempotencyKey` (persist keys in DB, not memory-only) and `returnNo` collision loop + remaining line qty / `AVAILABLE` IMEI checks.
4. **Money Services (`moneyServiceMockService`):** `idempotencyKey` cache + **Duplicate Official Reference guard** matching `(providerName, officialReference)` (excluding `CANCELLED`).
5. **Easy Load (`easyLoadMockService`, `scannerDraftService`):** `idempotencyKey` + unique `officialReference` guard for non-reversed transactions when scanned/posted.
6. **Master Uniqueness:** Unique `branch.code`, `user.username`, `customer.mobile` (normalized digits), `product.sku`, `product.barcode` (case-insensitive), and globally unique `imei1` / `imei2` / `serialNumber` across `InventoryDevice`.
7. **State Transition Locks:** Settlements cannot be accepted twice (`SUBMITTED | PENDING_APPROVAL` only); Cash/Stock Transfers only transition `DRAFT/SUBMITTED -> IN_TRANSIT -> RECEIVED` once; Reversals cannot run twice (`status !== 'REVERSED'`).

---

## 62. Validation Rules

Collected hard business validations from domain services:
- **Branch Scope:** `branchId` required and never `'ALL'` on operational posts; `ADMIN`/`SALES` cannot post cross-branch; `ADMIN` cannot access Super Admin modules (`branches`, `fee-rules`, `admin-management`, `global-overview`).
- **Role / Non-Self-Approval:** `SALES` cannot manage branches, fee rules, suppliers, purchases, providers, packages, vendors, settlements acceptance, or reversal approvals; `reviewerId === requesterId` strictly blocked on Settlement acceptance and Sales Reversal approval; Protected `SUPER_ADMIN` cannot be deactivated.
- **Shift Enforcement:** `POS Sale`, `Customer Collection` (cash or Sales role), `Money Service`, and `Easy Load` require an active shift where `shift.status === 'ACTIVE'`, `shift.branchId === branchId`, and (`userId` ownership for POS/shift close). Shift close with `totalAbsVariance > 100` requires `varianceReason`.
- **Inventory & IMEI:** Reject quantity `<= 0`; reject cumulative cart SKU demand exceeding branch stock; reject duplicate IMEIs; reject non-`AVAILABLE` (`SOLD`, `DAMAGED`, `LOST`, `IN_TRANSIT`, `RETURNED_TO_SUPPLIER`) or wrong-branch IMEIs on Sale/Return/Transfer; allow direct quantity adjustments ONLY via `StockMovement` with mandatory notes.
- **Accounts & Balances:** Reject `LOAD_WALLET` on POS sales/collections/refunds, purchases/returns, and Money Services; reject inactive or wrong-branch accounts; reject `MONEY_OUT` exceeding `currentBalance` (no silent clamping to zero); enforce safe/vault custody on Settlement destination; enforce exact non-negative applied `<= Grand Total` at POS and `tendered >= applied`.
- **Customers & Voids:** Walk-In blocked when `outstanding > 0`; excess receivable payment blocked unless `allowExcessAsAdvance = true`; Void Sale requires original invoice, `VoidReasonType`, and `narration.trim().length >= 8`.
- **Money Service & Easy Load:** Principal `> 0`; non-empty & unique official reference on Money Service; valid 11-digit PK mobile (`^03\d{9}$`) on Easy Load; load wallet balance `>= faceValue`.
- **Barcode & Product Master:** Unique SKU & Barcode; bulk import blocked when `errorCount > 0`.

---

## 63. Camera / Mobile Requirements

- **Frontend-Owned:**
  - `getUserMedia` camera lifecycle, rear `environment` preference, permission denied/unavailable error mapping (`cameraMedia.ts`), torch/camera-switch controls, `<canvas>` frame capture preview (**Retake** vs **Use Image**), file upload fallback (`<input accept="image/*">`), immediate stream track release (`stopMediaStream`) on hide/unmount/capture/logout.
  - Native client-side 1D/QR detection via `BarcodeDetector` (`PRODUCT_BARCODE` mode) + offline manual barcode/IMEI entry fallback.
  - Safe retry & Capacitor Android back-button / PDF-CSV share sheet integration (`@capacitor/filesystem`, `@capacitor/share`, `@capacitor/app`).
- **Backend / API-Owned (When Backend Starts):**
  - Accepting uploaded/captured receipt image bytes (multipart or signed object storage URL).
  - Executing `@google/genai` / Gemini Vision OCR extraction strictly server-side (API credentials NEVER bundled into Android APK or React client).
  - Returning structured extracted JSON (`ReceiptExtractionResult` / `EasyLoadReceiptExtractionResult` with confidence scores & `lowConfidenceFields`) to populate a **Draft** for human review — gracefully falling back to manual draft form on network timeout/offline failure without losing captured image or crashing.

---

## 64. Security / Audit Requirements

1. **Server-Side Auth & RBAC:** Hidden navigation tabs in React are UX only; backend APIs MUST verify JWT/session user `status === 'ACTIVE'`, `loginEnabled`, role, granular permissions, and `assignedBranchId` from authenticated server token/DB context on every request.
2. **Protected Super Admin Guard:** `isProtected` Super Admin role cannot be downgraded, deleted, or deactivated by `ADMIN` users.
3. **True Branch Isolation:** Derive permitted branch on server for `ADMIN`/`SALES`; reject `branchId = 'ALL'` on all operational write endpoints.
4. **Independent Supervision:** Block self-approval server-side on `Settlement` acceptance, `SalesReversalRequest` approval, `MoneyService` reversals, `Expense` approvals above threshold, and `PhysicalCount` approvals.
5. **Immutable Audit Trail & Attribution:** Store server-authenticated `actorUserId` separately from `paymentAccountId` and preserve append-only financial/stock/ledger records (`NUMERIC(18,2)` money precision, ISO-8601 UTC timestamps, reversal linkage, narration reasons).

---

## 65. Testing Contract

Current frozen frontend verification baseline: **`24 / 24` test suites passed (`827` total assertions via `tsx src/tests/*.test.ts`), zero TypeScript errors (`npm run lint`), clean `vite build`**.

### Major Suites & Covered Invariants (`src/tests/*.test.ts`)
- **Foundation, Scope & Startup:** `batch1.test.ts`, `clean_mobile_apk_startup.test.ts` (Suite 22: clean zero-seed first boot & single `admin@gmail.com` Super Admin login), `v2_batch4.test.ts`, `final_app_page_surface_audit.test.ts`, `final_workflow_page_ux_audit.test.ts`.
- **Inventory, FIFO, IMEI & Bulk Import:** `v2_batch2b.test.ts` (FIFO 10-workflow engine, `10@1000 + 10@1200` golden COGS `12,400`, exact multi-IMEI COGS), `final_inventory_ux_bulk_import.test.ts` (CODE128, opening stock, XLSX bulk validation).
- **POS, Customer Ledger, Voids & Returns:** `v2_batch1.test.ts`, `v2_batch2c.test.ts`, `final_scope_alignment_a.test.ts` (no-tax `Tax = 0`, Oldest-First `Collect Payment`, carry-forward, barcodes), `final_unified_pos_workflows.test.ts`, `final_release_candidate_acceptance.test.ts` (Suite 24: Customer `Void Sale` vs Supplier `Product Return`, `min(O, RV)` outstanding-first, narration >= 8 chars, duplicate blocks, sellable vs damaged stock).
- **Money Services, Easy Load & Camera Scanner:** `final_scope_alignment_b.test.ts` (Easy Load wallets/cost factors/packages/margins/vendor payables & returns; Money Service account-to-account), `final_scope_alignment_c.test.ts` & `final_payment_source_and_camera.test.ts` (3-mode scanner, drafts, scan-to-cart, camera error/cleanup, actor vs payment source).
- **Custody, Cash, Notifications, Reporting & Accounting Tie-Out:** `v2_batch2a.test.ts`, `v2_batch3.test.ts`, `final_cash_branch_alignment.test.ts`, `final_accounts_finance_reporting.test.ts`, `final_dashboard_connectivity_audit.test.ts`, `final_notifications_center.test.ts`, `final_seeded_apk_flow_reporting.test.ts` (Suite 23: 2-branch operational tie-out), `final_frontend_acceptance.test.ts`, `final_integrated_business_flow_reconciliation.test.ts` (26 scenarios verifying Source = Ledger = Account = Journal = Trial Balance = Balance Sheet = P&L = Dashboard).

Future backend API integration tests MUST satisfy identical numeric and accounting invariants for every one of these scenarios.

---

## 66. End-to-End Flow Map

```text
[A] PURCHASE FLOW
Supplier + Items/IMEIs + Mode(CASH/ONLINE/CREDIT/PARTIAL)
  -> Purchase (PUR-YYYY-NNNN)
  -> Stock In: FIFO Layer(PURCHASE_IN) / Device(AVAILABLE @ purchaseCostSnapshot)
  -> Payment Account -Paid (if >0) + AccountLedger(PURCHASE_PAYMENT OUT)
  -> SupplierLedger: +GrandTotal (CREDIT_PURCHASE), -Paid (SUPPLIER_PAYMENT)
  -> Accounting: Dr 1050 Inventory = Cr Payment Account + Cr 2010 Payable (Expense = 0)
  -> Reports: Purchases, Suppliers, Stock, Movement, FIFO/IMEI, Balance Sheet, Dashboard

[B] POS SALE FLOW
Active Shift + Concrete Branch + Customer/WalkIn + Cart(FIFO/IMEI) + Discounts + Payments(Tax=0)
  -> SalesInvoice (INV-BR-NNNNNN) [PAID | PARTIALLY_PAID | UNPAID]
  -> Stock Out: POS_SALE_OUT (FIFO oldest consumedLayers / Device -> SOLD @ exact cost)
  -> SalesPayment rows -> Payment Account +Applied + AccountLedger(POS_SALE IN) + Shift expected +Applied
  -> Registered Customer: CustomerLedger(+GrandTotal SALE_INVOICE, -Applied PAYMENT_RECEIVED)
  -> Accounting: Dr Payment/1060 AR = Cr 4010 Sales; Dr 5010 COGS = Cr 1050 Inventory
  -> Reports: Sales, Product Sales, Receivables, Collections, P&L, Trial Balance, Balance Sheet, Dashboard

[C] VOID SALE FLOW (CUSTOMER SIDE)
Original Invoice + Line/IMEI Selection + VoidReasonType + Narration(>=8 chars) + Condition(SELLABLE|DAMAGED)
  -> OutstandingReduction = min(O, RV); ActualRefund = RV - OutstandingReduction
  -> Refund Account sufficiency check (if ActualRefund > 0, no LOAD_WALLET)
  -> Stock Disposition:
       SELLABLE: CUSTOMER_RETURN_IN @ exact sold FIFO/IMEI cost (Device -> AVAILABLE)
       DAMAGED : Write-off @ historical cost (Device -> DAMAGED, no sellable FIFO restore)
  -> CustomerLedger: -RV (RETURN_CREDIT) + +ActualRefund (REFUND_PAID)
  -> Payment Account -ActualRefund (if > 0) + Invoice returnStatus/outstanding update
  -> Accounting: Dr 4010 Sales = Cr 1060 AR + Cr Account; Dr 1050/5030 = Cr 5010 COGS
  -> Reports: Sales -> Voids, Sales Summary, Inventory Returns/Damage-Loss, P&L, TB, BS

[D] MONEY SERVICE FLOW
Concrete Branch + Active Shift + Source Wallet/Cash + Principal(P) + Fee(F) + OfficialRef(Unique)
  -> Send Money (ADD_ON_TOP): Cash + (P+F), Wallet - P, Fee Income +F
  -> Cash Out (DEDUCT_FROM_PAYOUT): Wallet + P, Cash - (P-F), Fee Income +F
  -> Payment Accounts + AccountLedger(MONEY_SERVICE) + Shift expected balances + ServiceFeeIncome
  -> Accounting: Cash/Wallet Principal swaps + Cr 4020 Fee Income (F ONLY; Principal = 0 revenue)
  -> Reports: Money Services (Transactions & Accounts), Detailed Income, P&L, TB, BS, Dashboard

[E] EASY LOAD FLOW
Management: Load Purchase (Face=100k, Cost=98k, Paid=50k -> Payable=48k)
  -> LoadWallet +100k Face + LoadCostLayer(factor=0.98)
  -> Account -50k + LoadVendorLedger +48k Payable (Expense = 0)
  -> Accounting: Dr 1040 Float Cost(98k) = Cr Cash(50k) + Cr 2020 Vendor Payable(48k)
Counter Sale (Load/Package Face=L, Sell=P_sell, CB=consumed cost layer):
  -> LoadWallet -L + Collection Account +Paid (or 1060 AR +Outstanding)
  -> Income = (P_sell - CB) + Commission(C) (Face Value = 0 retail revenue)
  -> Accounting: Dr Cash/AR(P_sell) = Cr 1040 Cost(CB) + Cr 4030 Easy Load Income(Margin)
  -> Reports: Easy Load (Providers, Transactions, Vendors), P&L, Balance Sheet (1040 @ Cost), Dashboard

[F] SALES CASH SETTLEMENT FLOW
Sales Shift Cash Drawer -> Submit Settlement(S) -> Supervisor Review(Accepted A <= S, Safe Vault Dest, Non-Self)
  -> Source SALES_CUSTODY -A (Remaining = Drawer - A stays in Sales Custody -> Next Shift Opening Carry)
  -> Destination MANAGEMENT_SAFE +A (Total Company Physical Cash Delta = 0)
  -> AccountLedger(SETTLEMENT OUT/IN) + Shift expected cash -A + Status(ACCEPTED | PARTIALLY_ACCEPTED)
  -> Accounting: Dr 1010 Safe = Cr 1010 Drawer (Revenue = 0, Expense = 0)
  -> Reports: Settlements, Cash Position, User Cash, Cash Book

[G] INTER-BRANCH CASH TRANSFER FLOW
Create Draft (Source Physical Cash -> Dest Safe) [No balance move]
  -> Dispatch (IN_TRANSIT): Source Physical Cash -Amount; Cash In Transit(1015) +Amount
  -> Receive (RECEIVED): Dest Physical Cash +Actual; Cash In Transit -Amount; Variance->5040 if Actual<Amount
  -> Company Total Physical Cash unchanged while in transit (Revenue = 0, Expense = 0)

[H] INTER-BRANCH STOCK TRANSFER FLOW
Create Transfer (SUBMITTED) -> Dispatch (IN_TRANSIT): Source Stock Out (IMEI->IN_TRANSIT / FIFO captured lots)
  -> [Destination Stock NOT increased yet -> 1055 Stock In Transit]
  -> Receive (RECEIVED/PARTIAL): Dest Stock In @ EXACT preserved unitCost & originalAcquisitionDate / Device->AVAILABLE
  -> Revenue = 0, Expense = 0

[I] BARCODE SCAN -> PRODUCT -> POS FLOW
Scanner(PRODUCT_BARCODE) -> Camera BarcodeDetector or Manual Code
  -> Check IMEI(AVAILABLE & branch match) -> Else Check Product Barcode / SKU(ACTIVE & stock>0)
  -> [Failed/Unknown/Sold/Wrong-Branch = Error only, ZERO mutations]
  -> Set PendingScanCode -> Navigate to POS -> Auto-resolve Cart Line / Exact Handset

[J] RECEIPT SCAN -> AI DRAFT -> CANONICAL POST FLOW
Camera Capture / File Upload -> ReceiptExtractionService(OCR Draft, status=EXTRACTED, feeAmount=undefined)
  -> Duplicate Official Reference Check + Confidence Warnings
  -> Human Review & Manual Corrections (clear '?' fields, enter Fee / Price, pick Branch & Accounts)
  -> Verify (VERIFIED) -> Confirm Post -> Canonical MoneyService / EasyLoad Posting Engine -> Ledgers/Reports
```

---

## 67. Final Developer Warnings

1. **DO NOT rewrite formulas from scratch:** Copy `formula-and-calculation.md` and centralized calculation services verbatim.
2. **DO NOT treat Money Service principal, Easy Load face value, internal transfers, inter-branch transfers, customer receivable collections, or custody settlements as Income or Expense.**
3. **DO NOT allow direct Product `stockQuantity` editing:** All stock changes must originate from append-only `StockMovement`s (`FIFO` or `InventoryDevice`).
4. **DO NOT allow direct financial account balance editing or silent negative clamping:** Reject insufficient outflows atomically before mutation; adjust only via controlled ledger entries.
5. **DO NOT use Moving Weighted Average (WAC):** Non-serialized stock uses perpetual branch FIFO layers; serialized IMEIs use exact per-device `purchaseCostSnapshot`.
6. **DO NOT let AI auto-post financial transactions or invent Service Charges:** AI scanner outputs human-reviewed drafts only.
7. **DO NOT duplicate Payment Accounts:** One canonical real-world account handles both Business Payments and Money Services via branch allocations (`PaymentAccountMaster` + branch balance slices), never separate duplicate balances; keep `LOAD_WALLET` strictly isolated.
8. **DO NOT confuse Customer Void Sale with Supplier Product Return:** Keep customer-side `Void Sale` (`min(O, RV)` outstanding-first) strictly separate from supplier-side `Product Return / Purchase Return` (`min(O_pur, RV)` payable-first).
9. **DO NOT post operational transactions with `branchId = 'ALL'`:** `ALL` is strictly read-only for Super Admin; every operational write requires a concrete active `branchId` (and active shift where specified).
10. **DO NOT lose actor attribution or mutate posted history:** Snapshot `actorUserId`, role, branch, prices, and costs onto immutable records; correct errors only via Void, Return, Reversal, or controlled Adjustment.

---

## 68. Extraction Summary & Ambiguities Register

- **Output Document Path:** `f:\Development\Softwares\Leghari Communication Project\Leghari Communication Project\leghari-communication-management-system\DEVELOPER_FLOW_CALCULATION_HANDOFF.md`
- **Total Documented Sections:** `68` (`1` through `68`)

### Major Services & Source Files Inspected
- **Docs & Constants:** `agent.md`, `prd.md`, `trd.md`, `formula-and-calculation.md`, `skills.md`, `BACKEND_HANDOFF.md`, `src/constants/permissions.ts`, `src/constants/routes.ts`, `src/constants/config.ts`, `src/app/router.tsx`, `src/store/authContext.tsx`, `src/store/branchContext.tsx`.
- **Auth, Users, Branches, Shifts, Custody, Accounts, Expenses:** `appDataPersistence.ts`, `authService.ts`, `mockAuthRepository.ts`, `userMockService.ts`, `permissionMockService.ts`, `branchMockService.ts`, `counterMockService.ts`, `shiftMockService.ts`, `settlementMockService.ts`, `paymentAccountMockService.ts`, `accountLedgerMockService.ts`, `accountTransferMockService.ts`, `interBranchCashTransferMockService.ts`, `expenseMockService.ts`, `expenseCategoryMockService.ts`, `businessSettingsService.ts`.
- **Inventory & Purchases:** `productMockService.ts`, `productCategoryMockService.ts`, `brandMockService.ts`, `unitMockService.ts`, `fifoLayerService.ts`, `inventoryDeviceMockService.ts`, `stockMovementMockService.ts`, `inventoryStockService.ts`, `inventoryValuationService.ts`, `inventoryAlertService.ts`, `inventoryOnboardingService.ts`, `inventoryBulkImportService.ts`, `physicalCountMockService.ts`, `branchStockTransferMockService.ts`, `purchaseCalculationService.ts`, `purchaseMockService.ts`, `purchaseReturnMockService.ts`, `supplierMockService.ts`, `supplierPaymentMockService.ts`, `supplierLedgerMockService.ts`.
- **Sales, Customers & Voids:** `posCartService.ts`, `salesCalculationService.ts`, `salesMockService.ts`, `invoiceNumberService.ts`, `salesReturnCalculationService.ts`, `salesReturnMockService.ts`, `salesReversalMockService.ts`, `customerMockService.ts`, `customerLedgerMockService.ts`.
- **Money Services, Easy Load & Scanner:** `feeRuleMockService.ts`, `moneyServiceMockService.ts`, `moneyServiceDraftService.ts`, `moneyServiceReversalRequestMockService.ts`, `serviceFeeIncomeMockService.ts`, `easyLoadCalculation.ts`, `easyLoadMockService.ts`, `loadProviderMockService.ts`, `loadPackageMockService.ts`, `loadAccountMockService.ts`, `loadVendorMockService.ts`, `loadVendorLedgerMockService.ts`, `receiptExtractionService.ts`, `scannerDraftService.ts`, `cameraMedia.ts`, `barcodeCode128.ts`.
- **Dashboard, Accounting, Reporting & Notifications:** `dashboardMockService.ts`, `accountingAccountService.ts`, `accountingProjectionService.ts`, `financialReportService.ts`, `generalLedgerReportService.ts`, `salesReportService.ts`, `inventoryReportService.ts`, `supplierReportService.ts`, `moneyServiceReportService.ts`, `easyLoadReportService.ts`, `accountReportService.ts`, `shiftReportService.ts`, `dailyReconciliationService.ts`, `dailyBusinessSummaryService.ts`, `branchComparisonService.ts`, `controlReportService.ts`, `reportDateRangeService.ts`, `reportExportService.ts`, `notificationService.ts`.
- **Test Suites Inspected:** All `31` files under `src/tests/*.test.ts` (finalized through `final_frontend_freeze_acceptance.test.ts`).

### Exact Ambiguities & Code-vs-Doc Discrepancies Observed (Not Altered)
1. **Empty Permission Set / `PermissionMockService` Mismatch:** `permissionMockService.getDefaultPermissionsForRole` returns legacy smaller sets (`19` for `ADMIN`, `12` for `SALES`) that differ from `ADMIN_PERMISSIONS` (`89`) and `SALES_PERMISSIONS` (`31`) in `src/constants/permissions.ts`. Additionally, `resolveRouteAccess` allows Management sub-routes when `perms.size === 0`, and `#/management/expenses` lacks an explicit sub-route permission check. Backend should enforce explicit role defaults server-side.
2. **Dual Void / Reversal Paths (`salesReturnMockService` vs `salesReversalMockService`):** Both services coexist. Primary UI Void flows (`InvoiceDetailModal -> SalesReturnModal -> postVoidSale`) use `salesReturnMockService` directly (immediate post, sets `returnStatus = 'FULLY_RETURNED'` while `outstanding = 0` sets `invoice.status = 'PAID'`), whereas `salesReversalMockService` handles supervised `PENDING -> APPROVED -> POSTED` reversals reviewed in `SalesManagementScreen -> Voids`. Note: `SalesHistoryScreen` renders a reversal modal (`invoiceForReversal`) with no active trigger, and `salesReturnMockService` does not block posting a Void if an open `SalesReversalRequest` exists.
3. **Shift Expected Balance Not Reduced on Customer Void Refunds:** Unlike `salesMockService.postSale` / `collectPayment`, neither `salesReturnMockService` nor `salesReversalMockService` calls `shiftMockService.recordShiftFinancialEffect` when paying a customer cash/wallet refund.
4. **`SalesReturnModal` & `CollectPaymentModal` `idempotencyKey` Gaps:** `salesReturnMockService` and `purchaseReturnMockService` both expose `idempotencyKey` checks (`processedIdempotencyKeys` — stored in-memory only, not rebuilt on reload), while `SalesReturnModal` and `PurchaseReturnModal` do not generate/pass `idempotencyKey`. `CollectPaymentModal` passes `idempotencyKey` only in `SPECIFIC_INVOICE` mode (not `TOTAL_BALANCE`) and disables submission when `!activeInvoice` even in `TOTAL_BALANCE` advance mode.
5. **Counter Discount Limit Label vs Code Validation:** `SalesPosScreen` displays *"Counter Discount (Authorized Limit: Rs 2,000 / 10%)"*, yet no hard cap enforces Rs 2,000 or 10% in UI or `salesCalculationService` / `salesMockService`.
6. **Non-Serialized Purchase Return Financial `RV` vs Inventory Layer Cost:** `purchaseReturnMockService` calculates `RV` from `origItem.unitCost`, while `stockMovementMockService` values the `SUPPLIER_RETURN_OUT` movement using FIFO layers (which fallback to older lots if the originating lot was partially sold, or diverge if the purchase included line discounts/taxes/otherCosts).
7. **Inter-Branch Cash Transfer Receipt Shortfall vs Ledger Classification:** `interBranchCashTransferMockService.receiveTransfer` validates `discrepancyReason` on shortfall (`actual < amount`), clears `IN_TRANSIT`, and debits COA `5040` inside `accountingProjectionService` / Balance Sheet, but does not post an `AccountLedgerEntry` for the variance.
8. **Product Master Auto-Barcode Prefix & Bulk Import Threshold Discrepancy:** `productMockService.addProduct` calls `generateUniqueBarcode()` defaulting to `LGC-PRD-XXXX`, whereas `ensureProductBarcode` & Add Product UI pass `sku` (`LGC-<SKU8>-XXXX`). Single-product onboarding allows `defaultSalePrice >= 0`, whereas `inventoryBulkImportService` requires `defaultSalePrice > 0`.
9. **Expense Reversal Check (`approveReversal`):** `expenseMockService.approveReversal` safely restores `paymentAccount`, `accountLedgerMockService` (`EXPENSE_REVERSAL`), and shift expected cash for `POSTED` expenses without hard-deletion; operating expenses themselves post directly without supervisor approval queues.
10. **Unified Scanner Capture vs `receiptExtractionService`:** In `UnifiedScannerView.handleContinueWithPreviewImage`, capturing/uploading a receipt currently creates a blank `EXTRACTED` draft with `0` confidence/amounts for manual completion rather than invoking `receiptExtractionService.extractMoneyReceipt()` / `extractEasyLoadReceipt()` directly (`receiptExtractionService` is exercised by `ScanAuditDetailPage` and automated test suites). Relatedly, `dashboardMockService.aiDraftsPending` counts `d.status === 'DRAFT'`, whereas scanned AI drafts initialize with `status: 'EXTRACTED'`.
11. **`feeRuleMockService.getRulesForTransaction` Filter & Money Service `CASH_OUT` Snapshot:** `getRulesForTransaction` accepts `transactionType` without filtering by it (`findApplicableRule` filters properly). In `moneyServiceMockService.postTransaction`, `CASH_OUT` persists `paidAmount: calc.customerPays` even though the shop pays `calc.customerReceives` (`cashEffect = -customerReceives`). Also reversing a credit Money Service txn after partial `collectReceivable` leaves the later collection outside `txn.cashEffect`.
12. **Easy Load Report Cost Valuation & Trial Balance Date Range:** `easyLoadReportService.getLoadBalanceRows` approximates cost value via `currentBalance * currentCostFactor` (first active layer factor) instead of multi-layer `loadAccountMockService.getAccountCostValue(acc.id).costValue`. Also `ReportingCenterScreen` passes active `dateRange` (default `'TODAY'`) to `generalLedgerReportService.getTrialBalance`, which omits opening baselines (`includeOpeningBaselines = !range`) unless cumulative/all-time is requested. Additionally, `easyLoadMockService.processCustomerRefund` (`LEDGER_CREDIT` / `ACCOUNT_REFUND`) has no dedicated projection block inside `accountingProjectionService`.
13. **Reporting Family Count in Legacy Docs vs Final Freeze:** Older sections of `prd.md`, `agent.md`, and `skills.md` still mention "6 Reporting Center families" or dormant tax-reversal lines in older wording, whereas `formula-and-calculation.md` Section 74 and the frozen UI (`ReportingCenterScreen` + test Suites 23–24) enforce **strictly 7 Reporting Families** and **Tax = 0 Out of Scope**.
14. **Section Numbering Note in `formula-and-calculation.md`:** `formula-and-calculation.md` jumps from Section `68` to `Part V` Sections `71–74`, followed by `Part U` Sections `69–70` at file end (organizational only; all formulas remain canonical).
