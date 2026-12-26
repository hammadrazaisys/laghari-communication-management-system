# Laghari Communication Management System — `aid.md` (Project Handover & Continuation Guide)

> **Authoritative Continuation Guide for Next AI Coding Agent / Developer**  
> **Last Synchronized:** `2026-12-26`  
> **Repository:** `https://github.com/hammadrazaisys/laghari-communication-management-system.git`  
> **Branch / Baseline Before This Handover Commit:** `main` @ `f5c6a30` (`feat: remediate Phase 1 auth, Phase 2 inventory, and Phase 3 purchases/suppliers`)  
> **Primary QA Register (Repo-Local Copy):** [`docs/qa/master_qa_plan.md`](./docs/qa/master_qa_plan.md) *(Complete Sections 1–25)*

> [!IMPORTANT]
> **Start Here — Mandatory Reading Before Any Edit**
> 1. Read this entire `aid.md`.
> 2. Read [`docs/qa/master_qa_plan.md`](./docs/qa/master_qa_plan.md) (especially **Sections 12–17** for Phases 4–9 original bugs, **Section 19** Phase 1, **Section 23** Phase 2, **Sections 24–25** Phase 3).
> 3. Inspect live repo status, `backend/prisma/schema.prisma`, and actual source files before editing anything.
> 4. **DO NOT start Phase 4 automatically.** Wait for explicit user authorization after confirming environment isolation on the new machine.

---

## 1. Project Identity & Architecture

**Project:** Laghari Communication Management System — multi-branch telecom & mobile retail ERP/POS covering retail phones/accessories (with IMEI/serial tracking and FIFO cost layers), supplier purchasing, multi-account cash custody, cashier counter shifts/handovers/settlements, money services (JazzCash / Easypaisa / Bank), Easy Load (airtime & package stock), expenses, AI receipt scanning, and financial reporting.

### Technology Stack
| Layer | Stack |
|---|---|
| **Frontend** | React 19, TypeScript (`vite`), Vite 8, Tailwind CSS v4, Lucide icons, Motion, `xlsx` |
| **Backend** | Node.js (ESM), Express 4, TypeScript (`tsc`), Joi validation, JWT (`jsonwebtoken`) + `bcryptjs`, `helmet`, `cors` |
| **Database / ORM** | PostgreSQL + Prisma 6 (`backend/prisma/schema.prisma`, **19 migrations** in `backend/prisma/migrations/`) |
| **Mobile Wrapper** | Capacitor 8 (`android/`, `capacitor.config.ts`) — existing project, do not reinitialize |
| **AI Scanner** | Backend-only optional Google Gemini extraction (`GEMINI_API_KEY`, `GEMINI_MODEL`) |
| **Deployment Config** | Serverless-compatible Express entrypoint under `backend/api/` (not deployed yet) |

### Folder Structure
```text
.
├── aid.md                                  # This authoritative continuation guide
├── docs/
│   ├── qa/master_qa_plan.md                # Repo-local Master QA Plan (Sections 1–25, sanitized)
│   ├── COMPLETE_TESTING_AND_HANDOVER_GUIDE.md
│   ├── MOCK_ELIMINATION_STATUS.md
│   ├── PHASE_A_AUDIT.md
│   └── PHASE_C_ROLES_TEST_GUIDE.md
├── src/
│   ├── app/
│   │   ├── management/                     # 24 Super Admin / Branch Admin screens
│   │   ├── sales/                          # 13 mobile-first Sales Portal screens
│   │   ├── shared/                         # profile, activity, notifications
│   │   ├── login-screen.tsx
│   │   └── router.tsx
│   ├── components/                         # Feature modals/views (inventory, purchases, reports, layout, etc.)
│   ├── services/                           # API clients + domainMappers.ts (legacy mock helpers still exist for un-migrated modules)
│   ├── store/authContext.tsx
│   └── constants/config.ts
├── backend/
│   ├── api/                                # Serverless Express entrypoint
│   ├── prisma/
│   │   ├── schema.prisma                   # Canonical PostgreSQL schema
│   │   └── migrations/                     # 19 SQL migrations (commit all; apply carefully!)
│   └── src/
│       ├── routes/                         # 14 routers: auth, users, branches, settings, counters, shifts,
│       │                                   #   inventory, purchases, accounts, sales, moneyServices,
│       │                                   #   expenses, reports, health
│       ├── controllers/
│       ├── services/                       # Business logic & atomic PostgreSQL transactions
│       ├── validators/                     # Joi schemas
│       ├── middleware/                     # requireAuth, requireRole, validate*
│       └── server.ts                       # Local HTTP server entrypoint
├── android/                                # Existing Capacitor Android project
├── public/favicon.png
├── .env.example                            # Frontend env template (safe placeholders)
└── backend/.env.example                    # Backend env template (safe placeholders)
```

### Role-Based Portals
- **`SUPER_ADMIN`:** Global multi-branch access, branch/user/settings management, global master/supplier management, cross-branch reports, fee rules.
- **`ADMIN` (Branch Admin):** Scoped strictly to `assignedBranchId`; cannot read/edit other branches, cannot manage `SUPER_ADMIN` accounts or global fee rules/suppliers.
- **`SALES`:** Mobile-first POS, own counter shift, assigned payment accounts/wallets, balance sheet, cash handovers, settlements, money services, Easy Load, receipt scanner, own reports/activity. Blocked from Management Portal writes and unauthorized vaults/branches.

### Key Business & Accounting Rules
- **PostgreSQL is the single source of truth** — never substitute `localStorage` MockServices for operational workflows.
- **Immutability:** Never silently edit, delete, or backfill posted historical financial entries or stock movements; use compensating/reversal entries and `AuditLog`.
- **Accounts Payable (`SupplierLedgerEntry`):** `credit` **increases** payable (opening balance, credit purchase, `ADJUSTMENT_CREDIT`, `PURCHASE_REFUND`); `debit` **decreases** payable (payment, purchase return, `ADJUSTMENT_DEBIT`). Closing payable = `SUM(credit) - SUM(debit)` (negative = supplier advance).
- **Payment Accounts (`AccountLedgerEntry`):** `credit` = money **IN**; `debit` = money **OUT**. Opening balance creates an `OPENING_BALANCE` ledger entry.
- **Inventory & FIFO:** `BranchStock.quantity == SUM(FifoCostLayer.remainingQty)`. Purchase returns consume the **originating `PURCHASE_IN` FIFO layer first** (`consumeFifoFromSourceTx`) and require exact unique `AVAILABLE` `deviceIds` for IMEI-tracked items (`→ RETURNED_TO_SUPPLIER`).
- **Actor & Branch Attribution:** Every write persists real authenticated `actorUserId` / `enteredById` / `paidById` and `branchId`.
- **Concurrency Safety:** Use PostgreSQL `FOR UPDATE` row locks, `pg_advisory_xact_lock` (via `$executeRaw`, NOT `$queryRaw`), or atomic `updateMany WHERE status = '...'` claims.

---

## 2. Current QA & Remediation Status (Through `2026-12-26`)

### Original Master QA Audit (Batches 1–9 of 9)
- **Original Audit Verdict:** **`NO-GO`** (`166 / 208` baseline API/DB checks PASS; **`77` unique deduplicated bugs** / `78` raw entries incl. `BUG-EXP-04` duplicating `BUG-RBAC-01`).
- Breakdown: `13` Critical (P0) · `21` High (P1) · `28` Medium (P2) · `15` Low/UI/Schema.

### Completed Phases (DO NOT Re-Do or Regress)

| Phase | Scope | Bugs Covered | Independent QA Verdict | Reference in `docs/qa/master_qa_plan.md` |
|---|---|---|---|---|
| **Phase 1** | Auth, Users, Roles & Settings | `BUG-USER-01`, `BUG-AUTH-01`, `BUG-AUTH-02`, `BUG-RBAC-01` (`4`) | **`VERIFIED PASS`** (`45/45` PASS, `0` FAIL) | Sections **18–19** |
| **Phase 2** | Inventory & Stock Management | `BUG-INV-01..14` (`14`) + `NEW-BUG-INV-01..05` | **`CONDITIONAL PASS`** (`34/34` final independent QA PASS; historical data & migration gates noted) | Sections **20–23** |
| **Phase 3** | Suppliers & Purchases + `BUG-REP-03` FIFO layer fix | `BUG-PUR-01..12` (`12`) + `BUG-REP-03` | **`CONDITIONAL PASS`** (`12/12` + `BUG-REP-03` PASS, `6/6` concurrency PASS, `10/10` visible Chrome E2E PASS, `37/37` suppliers & `8/8` accounts reconciled, `fifoDiffs=0`) | Sections **24–25** |

> **Status Summary:** `4 + 14 + 12 = 30` original bugs resolved & independently verified (plus `BUG-REP-03` verified for all new returns). **`47` unique original bugs** (`48` raw register entries incl. `BUG-EXP-04`) remain in Phases 4–9.

### Minor Non-Blocking Notes Carried From Phases 1–3
- **Phase 1 Low notes:** `NEW-LOW-01` (`isSafeProtectedHash` prefix check `#/management-evil`), `NEW-LOW-02` (`PasswordInput` eye toggle `tabIndex={-1}`), sticky `Create User Account` overlap at `412px`.
- **Phase 3 observations:**
  - `OBS-PUR-01`: `SALES` role retains own-branch read-only `GET` access on `/purchases/:id`, `/suppliers/:id/ledger`, `/suppliers` (all `6` writes and cross-branch reads return `403`, browser shows `Access Restricted`). Review intended policy during Phase 4/6 security hardening.
  - `OBS-PUR-02`: Discounted/taxed purchase (`grandTotal=975` after disc/tax/charges) stores gross FIFO line `unitCost=500` — reconcile during **Phase 9 (`BUG-REP-04`)**.
  - Minor Low-UI cosmetics: bare `,` on empty supplier address row, trailing `•` after `SUP-xxxxxx` when `companyName` empty, `QAA Cash Till` subtitle under `Payment Effect: Rs 0` on `CREDIT` review screen, `Product Returns` right-edge scroll clip on Supplier Detail.
  - Legacy `backend/src/tests/phase3.integration.test.ts` omits `paymentAccountId` on paid purchase/payment (the pre-fix `BUG-PUR-01` bug now rejected with `400`).

---

## 3. Pending Work — Phase 4 Through Phase 9 Original Bug Register

> All bug IDs, severities, and summaries below are taken **verbatim** from [`docs/qa/master_qa_plan.md`](./docs/qa/master_qa_plan.md) (Sections 12–17). Do **not** invent IDs or skip items.

### Phase 4 — Accounts, Cash Custody, Transfers & Shared Allocations (`7` bugs)
| Bug ID | Severity | Summary |
|---|---|---|
| `BUG-ACC-01` | High (P1) | `GET /api/v1/accounts/:id` omits branch auth check (`accountController.ts:16`) → cross-branch `200` leak. |
| `BUG-ACC-02` | High (P1) | `accounts-cash-screen.tsx:268` calls mock `generalLedgerReportService.getBalanceSheet()` → `Balance Sheet Snapshot: Rs 0` & `Load Cost: Rs 0`. |
| `BUG-ACC-03` | Medium (P2) | `InterBranchCashTransferPanel` & `FullCashBreakdownModal` use `localStorage` MockServices (`0` API calls). |
| `BUG-ACC-04` | Medium (P2) | `POST /accounts/transfers/:id/reverse` lacks atomic `updateMany WHERE status='COMPLETED'` claim (`[200,400]` race); `executeTransfer` should sort lock IDs. |
| `BUG-ACC-05` | Medium (P2) | `account-transfer-screen.tsx` has zero Reverse buttons; `SALES` `GET /accounts` exposes unassigned branch vault/inactive accounts. |
| `BUG-ACC-06` | Low (UI) | Account Detail displays raw branch DB ID twice instead of `branchName` + `branchCode`. |
| `BUG-ACC-07` | Low (UI) | Sticky `Confirm & Post Transfer` overlaps Amount input; `ALL (Read-Only)` leaves dropdowns visible; `Transfers` tab label clips. |

### Phase 5 — Counters, Shifts & Settlements (`5` bugs)
| Bug ID | Severity | Summary |
|---|---|---|
| `BUG-SHF-01` | Medium (P2) | `POST /shifts/close` allows non-zero cash variance (`-300`) with `varianceReason: null`. |
| `BUG-SHF-02` | Medium (P2) | Management `Shifts` tab displays closed session as schedule template (`12:00 AM - 12:00 PM · Inactive · Activate`) + raw user DB ID. |
| `BUG-SHF-03` | Medium (P2) | `sales-shift-screen.tsx:169` silently drops JazzCash/Easypaisa/Load Wallet opening baseline inputs on Start Shift. |
| `BUG-SHF-04` | Low (Schema) | `ShiftClosingSnapshot` omits 5 breakdown fields (`managementCashIn`, `cashTransfersOut`, `cashPurchasesOut`, `supplierPaymentsOut`, `supplierRefundsIn`). |
| `BUG-SHF-05` | Low (API) | `listShifts`/`listHandovers`/`listClosingSnapshots`/`listSettlements` silently override cross-branch `branchId` query instead of `403`. |

### Phase 6 — Retail POS, Customers, Credit, Returns & Voids (`10` bugs)
| Bug ID | Severity | Summary |
|---|---|---|
| `BUG-POS-01` | Critical (P0) | `POST /sales/returns` allows `refundAmount > 0` without `refundAccountId` (phantom refund) and lacks role guard on direct `SALES` returns. |
| `BUG-POS-02` | Critical (P0) | `collect-payment-modal.tsx` and `sales-return-modal.tsx` make `0` API calls (`localStorage` MockServices). |
| `BUG-POS-03` | Critical (P0) | Cross-branch leaks: `GET`/`PATCH /sales/customers/:id` and `GET /sales/:id` return `200` across branches. |
| `BUG-POS-04` | High (P1) | `SALES` `POST /sales` accepts missing `shiftId` and unassigned `isManagementVault` safe (`201`). |
| `BUG-POS-05` | High (P1) | Management Sales KPIs show `COGS: Rs 0`, include `REVERSED` `Rs 25,000` invoice, and use `grandTotal` (incl. tax) instead of `netSales`. |
| `BUG-POS-06` | High (P1) | Voided (`status: REVERSED`) invoice displays green `PAID` badge on Management Sales, Sales History, and Invoice Detail. |
| `BUG-POS-07` | High (P1) | `POST /sales` accepts `unitPrice: 0` server-side (`201`). |
| `BUG-POS-08` | Medium (P2) | IMEI sale return omits `deviceIds` validation; global customer opening balance w/o `branchId` lacks ledger entry; missing customer ledger returns `200 []`. |
| `BUG-POS-09` | Medium (P2) | Unallocated `POST /sales/customers/collect` does not validate customer balance/advance authorization. |
| `BUG-POS-10` | Low (UI) | Sales History & Invoice Detail display raw branch/shift/account IDs, generic `Sold By: Sales Staff`, and `Bal After: Rs 0`. |

### Phase 7 — Money Services (`6` bugs)
| Bug ID | Severity | Summary |
|---|---|---|
| `BUG-MS-01` | High (P1) | `POST /money-services/fee-rules` allows `ADMIN` to create fee rules targeting another branch (`201`) — restrict to `SUPER_ADMIN`. |
| `BUG-MS-02` | High (P1) | `calculateServiceFee` (`moneyServiceEngine.ts:215`) applies another branch's fee rule across branches. |
| `BUG-MS-03` | Medium (P2) | `SALES` `POST /money-services/transactions` allows omitting `shiftId` (`201`). |
| `BUG-MS-04` | Medium (P2) | Legacy `moneyServiceReportService.ts` imports `moneyServiceMockService`. |
| `BUG-MS-05` | Low (UI) | Money Service account cards render raw branch DB IDs. |
| `BUG-MS-06` | Low (UI) | Fee Rule cards render blank `Updated:` label. |

### Phase 8 — Easy Load & Expenses (`6` unique + `1` duplicate raw entry)
| Bug ID | Severity | Summary |
|---|---|---|
| `BUG-EXP-01` | High (P1) | Concurrent `POST /expenses/reversals` returns `[201, 500]` (missing atomic `updateMany WHERE status='POSTED'` + ledger `idempotencyKey`). |
| `BUG-EXP-02` | High (P1) | `SALES` without `CREATE_EXPENSE` permission can call `POST /expenses` paying from unassigned `QAA Admin Safe` (`201`). |
| `BUG-EL-01` | Medium (P2) | `SALES` `POST /money-services/easyload/transactions` allows omitting `shiftId` (`201`). |
| `BUG-EL-02` | Medium (P2) | Sales POS → Easy Load shows `Package Sale (0)` despite active branch package stock. |
| `BUG-EXP-03` | Medium (P2) | `ADMIN` `POST /expenses/categories` omitting `branchId` creates global duplicate `Electricity` category (`201`). |
| `BUG-EL-03` | Medium (P2) | Legacy `easyLoadReportService.ts` & `expenseReportService.ts` read `localStorage` MockServices. |
| `BUG-EXP-04` | Low (UI) *(dup of `BUG-RBAC-01`)* | Tracked duplicate of Access Restricted raw branch ID (already fixed in shared component during Phase 1; verify regression only). |

### Phase 9 — Reporting Center, Scanners, Audit Trail & Cross-Module Reconciliation (`12` remaining + `BUG-REP-03` verified for new returns)
| Bug ID | Severity | Summary |
|---|---|---|
| `BUG-REP-01` | Critical (P0) | `Joi.date().iso()` turns `to` string into `Date(00:00Z)` so `typeof to === 'string'` fails → Today/This Month reports cut off at `05:00 AM PKT` (`Rs 0`). |
| `BUG-REP-02` | Critical (P0) | Expanding `Super Admin Branch P&L Comparison` crashes entire React tree to blank white screen (`financial-family-views.tsx:695`; no Error Boundary). |
| `BUG-REP-03` | Critical (P0) — **NEW RETURNS FIXED** | New purchase returns passed independently in Phase 3 (§25B); **historical `PHN-0001` & `PRET-1798288881934`/`1971` remain untouched** + verify `PURCHASE_REFUND` / AP treatment in Balance Sheet. |
| `BUG-REP-04` | Critical (P0) | Trial Balance / Balance Sheet omits `'OPENING_IN'`, sets `inventoryAndVarianceAdjustments: 0`, lacks inter-branch elimination, and still reflects historical data / gross discount FIFO cost (`OBS-PUR-02`). |
| `BUG-REP-05` | High (P1) | P&L renders `Rs NaN` for `Less: Discounts & Returns / Reversals` (`financial-family-views.tsx:249`). |
| `BUG-REP-06` | High (P1) | `sales-reports-screen.tsx` field mismatches (`soldById` vs `userId`, `openedAt` vs `startedAt`, `submittedAmount`/`approvedByName`/`APPROVED`). |
| `BUG-REP-07` | High (P1) | No backend `AuditLog` query endpoint; `#/management/scanner/audit` (`scan-audit-page.tsx`) is 100% `localStorage` mock. |
| `BUG-REP-08` | High (P1) | `branchComparisons` omits returns, MS fees, and EL margin in `netSales` / `operatingProfit`. |
| `BUG-REP-09` | Medium (P2) | Cross-report KPI/tax mismatches (`/inventory` vs `/center` low/OOS counts, inactive digital balance, EL income `35` vs `40`, `taxCollected: 0`). |
| `BUG-REP-10` | Medium (P2) | Hardcoded blanks/zeros in `reportCenterService.ts` (`payeeVendor`, `destinationAccountName`, `variance`, `outstandingReceivables`, `cashTransfers`, `quantity: 1`). |
| `BUG-REP-11` | Medium (P2) | `reportExportService.ts` outputs `.csv` as Excel, `.html` as PDF, reads `businessName` from `localStorage`. |
| `BUG-REP-12` | Medium (P2) | `GET /inventory/devices?search=` ignores `search` filter. |
| `BUG-REP-13` | Low (UI) | `my-activity-screen.tsx` shows raw branch ID & ISO timestamps; report subtitles truncate at `412px`. |

*Additional cross-cutting cleanup after Phase 9:*
- Out-of-scope legacy mock import: `src/app/shared/notifications-screen.tsx:32` (`purchaseMockService`).
- **Final full-system regression** (all portals, roles, scanners, financial reconciliation across ALL modules).
- **Approved historical QA-data reconciliation** (only if user explicitly authorizes repairing `leghari_master_qa_db`).
- **Production release checks:** pre-check & apply pending migrations on `leghari_communication_db`, real `.env` verification, CORS/rate-limit/build check, Android APK LAN/HTTPS URL check.

---

## 4. Mandatory Continuation Workflow (Per Phase)

Repeat strictly for **one phase at a time** (do **NOT** auto-advance between phases):

1. **Read** the phase's exact original registered bugs from [`docs/qa/master_qa_plan.md`](./docs/qa/master_qa_plan.md) and inspect actual source files + Git state.
2. **Implement controlled fixes** for **ONLY** the current phase (preserve all previously passed phases).
3. **Run preliminary verification:** backend `tsc` & `npm run build`, frontend `npx tsc --noEmit` & `npm run build`, API/concurrency tests, SQL reconciliation, and visible browser smoke tests on the **isolated QA DB only**.
4. **Produce one consolidated remediation report** in `docs/qa/master_qa_plan.md`, marking every bug **`FIX IMPLEMENTED — AWAITING INDEPENDENT QA`** (never `VERIFIED PASS`).
5. **Run a separate STRICT TESTING-ONLY independent QA pass** (zero code/build/schema/config edits during QA!). Test positive, negative, cross-branch RBAC, concurrency/idempotency, real UI submission + hard-refresh persistence, and SQL reconciliation.
6. **Report `PASS` / `FAIL` / `BLOCKED`** for every registered bug + newly discovered bugs + original DB safety + final gate verdict (`VERIFIED PASS`, `CONDITIONAL PASS`, or `NO-GO`).
7. If any check fails, **fix failed cases in a new targeted remediation batch**, rebuild, and restart `:4011`.
8. **Independently retest** every targeted fix + affected regressions.
9. **STOP and wait for explicit user approval** before starting the next phase or committing/pushing.

---

## 5. Environment Setup & PostgreSQL Safety (New Computer)

> [!CAUTION]
> **GitHub Does NOT Transfer Localhost Services, `.env` Files, or PostgreSQL Databases!**  
> Never commit `.env`, `.env.local`, `.env.qa.local`, `.env.android`, `backend/.env`, PostgreSQL dumps, `node_modules/`, `dist/`, `*.apk`, `release/`, logs, temp QA scripts, or browser profiles.

### Reserved Local Ports & Database Names
| Role | Target | Notes |
|---|---|---|
| **QA Frontend** | `http://localhost:3001` | Started with `VITE_API_BASE_URL=http://localhost:4011/api/v1` |
| **QA Backend** | `http://localhost:4011` | Must connect **exclusively** to `leghari_master_qa_db` |
| **Isolated QA DB** | `leghari_master_qa_db` | Safe for write-based QA testing (contains Phases 1–3 QA fixtures) |
| **Protected Original DB** | `leghari_communication_db` | **DO NOT mutate, reset, migrate, or seed** without explicit user approval! Baseline counts on author's PC: `branches=1, users=4, auditLogs=169, accounts=4, sales=1` |

### Environment Variables (Placeholders Only — Copy Templates Locally)
Frontend `.env` (from `.env.example`):
```env
VITE_API_BASE_URL=http://localhost:4011/api/v1
```
Backend `backend/.env` (from `backend/.env.example`):
```env
PORT=4011
NODE_ENV=development
DATABASE_URL="postgresql://<DB_USER>:<DB_PASSWORD>@localhost:5432/leghari_master_qa_db?schema=public"
DIRECT_URL="postgresql://<DB_USER>:<DB_PASSWORD>@localhost:5432/leghari_master_qa_db?schema=public"
JWT_SECRET="<STRONG_RANDOM_SECRET>"
JWT_EXPIRES_IN="12h"
CORS_ORIGIN="http://localhost:3001,http://localhost:3000"
BOOTSTRAP_SUPER_ADMIN_TOKEN="<ONE_TIME_BOOTSTRAP_TOKEN>"
GEMINI_API_KEY=""
GEMINI_MODEL="gemini-2.5-flash-lite"
```

### Clone & Start Steps on a Different Computer
1. **Clone & install:**
   ```bash
   git clone https://github.com/hammadrazaisys/laghari-communication-management-system.git
   cd laghari-communication-management-system
   npm install
   cd backend && npm install && cd ..
   ```
2. **Create isolated PostgreSQL DB** (`leghari_master_qa_db`), configure `backend/.env` (placeholders replaced locally — never committed).
3. **Generate Prisma client & apply migrations ONLY to `leghari_master_qa_db`:**
   ```bash
   cd backend
   npx prisma generate
   npx prisma migrate deploy
   npm run build
   ```
4. **Provision QA test fixtures** (2 branches `QAA`/`QAB`, roles `SUPER_ADMIN`, `ADMIN` per branch, `SALES` per branch, accounts, wallets, stock, suppliers) using strong local-only passwords stored outside Git.
5. **Run QA backend (`:4011`) and QA frontend (`:3001`):**
   - PowerShell:
     ```powershell
     # Terminal 1 (Backend on :4011 -> leghari_master_qa_db)
     cd backend; $env:PORT='4011'; $env:CORS_ORIGIN='http://localhost:3001,http://localhost:3000'; node dist/server.js
     # Terminal 2 (Frontend on :3001 -> :4011)
     $env:VITE_API_BASE_URL='http://localhost:4011/api/v1'; npx vite --port=3001 --host=0.0.0.0 --force
     ```
6. **Before ANY write test:** Verify `GET http://localhost:4011/api/v1/health` returns `db: "connected"`, `SELECT current_database()` equals `leghari_master_qa_db`, and browser network hits `:4011` (`0` hits to `:4010`).

---

## 6. Historical Exceptions (Do NOT Silently Repair!)

These pre-fix QA artifacts existed in the author's `leghari_master_qa_db` and were intentionally preserved untouched for audit integrity (do not fabricate entries or mutate them without explicit user approval):

1. **`PHN-0001` (`QAA`, `stock=2, availDevs=3`):** Pre-fix `PRET-1798288881990` left `InventoryDevice` `358811008810041` as `AVAILABLE` and drained `OPEN-4 @ Rs 20,000` instead of `PUR-1798288881830 @ Rs 18,000` (`-Rs 2,000` BS impact). Controlled repair plan documented in `docs/qa/master_qa_plan.md` §24D (**not executed**).
2. **`PRET-1798288881934` / `PRET-1798288881971` (`ACC-0001 @ Rs 250`):** Pre-fix over-refund (`Rs 9,999` on `Rs 250` return) + drained `OPEN-1 @ Rs 500` (`-Rs 500`).
3. **`PUR-1798288881717` (`paidAmount=100`) & `SPAY-1798288881897` (`amount=50`):** Pre-fix phantom payments without `paymentAccountId`.
4. **`QAGLB-881004` (`branchId: null`):** Pre-fix global supplier with `openingBalance=5,000` and `0` `SupplierLedgerEntry` rows.
5. **`QAIMEI-428827` (`QAA`, `stock=0, availDevs=1`):** Pre-fix Batch 2 `BUG-INV-03` IMEI artifact.
6. **`PHN-0002`:** Pre-fix Batch 2 `BUG-INV-01` orphan product (`0` `BranchStock` rows).
7. **`ADJ-MY4HPTRI`:** Historical `DAMAGE:` reason text on an `ADJUSTMENT_IN` row (`NEW-BUG-INV-05`).
8. **Phase 9 FIFO cost / accounting dependency (`OBS-PUR-02`):** Gross FIFO line cost stored on discounted/taxed purchases (`grandTotal` vs `FifoCostLayer.unitCost`).
9. **Production DB migrations pending:** `20261226140000_phase2_inventory_remediation` and `20261226150000_add_device_status_removed` were applied **only** to `leghari_master_qa_db` — check existing `imei2`/`serialNumber` uniqueness on `leghari_communication_db` before applying with explicit approval.
10. *(Known historical note on original QA DB from earlier testing)*: `TEST JazzCash Wallet` opening balance ledger exception remains a documented QA-data exception — do not alter without approval.

---

## 7. Quick Resume Prompt for the Next AI Agent

Paste this to the next coding agent after cloning the repo:

> Read `aid.md` and `docs/qa/master_qa_plan.md` (Sections 12–25) completely. Verify the repository status, environment isolation (`localhost:3001` → `localhost:4011` → `leghari_master_qa_db`), and confirm `leghari_communication_db` is protected. Do NOT re-do Phases 1–3, do NOT alter historical QA artifacts, and do NOT modify any code until I explicitly authorize starting **Phase 4 — Accounts, Cash Custody, Transfers & Shared Allocations**.
