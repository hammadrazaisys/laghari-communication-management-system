# Laghari Communication Management System — Complete Testing & Handover Guide

> **Document Purpose:** Permanent, single-source operational reference for resuming this project after a break, running end-to-end QA from 0% to 100%, troubleshooting issues safely, verifying accounting integrity, testing the Android APK, and preparing for production deployment.
>
> **Zero-secret login reference:** For temporary QA usernames, role permissions, login steps, and pre-production account cleanup, see [QA_TEST_USERS_AND_LOGIN.md](./QA_TEST_USERS_AND_LOGIN.md) (passwords stay strictly in local Git-ignored `.env.qa.local`).
>
> **Last Verified State:** `2026-12-24` · Git commit `812be25` (`origin/main`) · `17/17` Prisma migrations applied · Automated/build checks **PASS** · Physical Android device QA & full manual UI write-cycle QA **PENDING**.
>
> **Security Rule:** This guide contains **zero** passwords, tokens, API keys, or private connection strings. Never commit `.env` or `backend/.env` values into documentation or screenshots.

---

## START HERE WHEN RETURNING TO THIS PROJECT

*Break ke baad project dobara shuru karte waqt sabse pehle ye 5 kaam isi order mein karein:*

1. **Open the exact workspace folder** in VS Code (note the nested folder path):
   ```powershell
   code "e:\Projects\Leghari_Project\Leghari Communication Project\Leghari Communication Project\Leghari Communication Project\leghari-communication-management-system"
   ```
2. **Confirm PostgreSQL service (`postgresql-x64-19`) is Running:**
   ```powershell
   Get-Service postgresql-x64-19
   ```
   If `Stopped`, start it (Admin PowerShell): `Start-Service postgresql-x64-19`.
3. **Start the Backend API (Terminal 1) and verify `/api/v1/health`:**
   ```powershell
   Set-Location backend
   npm.cmd run dev
   ```
   Verify in another terminal:
   ```powershell
   (Invoke-WebRequest -UseBasicParsing http://localhost:4010/api/v1/health).Content
   ```
   Expected: `{"success":true,"status":"ok","db":"connected",...}`
4. **Start the Web Frontend (Terminal 2) and open the app:**
   ```powershell
   npm.cmd run dev
   ```
   Open `http://localhost:3000` in Chrome/Edge.
5. **Check the Progress Tracker (Section 11) before touching any data:**
   - Do **NOT** run `prisma migrate reset`, `DROP`, `TRUNCATE`, or edit balances directly in pgAdmin/SQL.
   - If testing on an Android phone, verify your PC's current Wi-Fi IP (`Get-NetIPAddress -AddressFamily IPv4`) still matches `192.168.18.253` (see Section 7).

---

## 1. Documentation & Status Legend

- **PASS:** Verified automatically (TypeScript, build, disposable-DB test) or read-only live DB check — or explicitly verified in browser/device.
- **FAIL:** Tested and produced an unexpected/incorrect result; requires fix + retest.
- **BLOCKED:** Cannot test yet because of an external dependency (e.g., firewall rule, missing test device, unresolved bug).
- **PENDING / NOT TESTED:** Not yet executed on the final build (especially full manual UI regression and physical Android phone QA).

> **Important Distinction:** Automated tests (`CLOSURE=0`, `BLOCKERS=0`), production builds, and APK packaging **PASS** does **NOT** mean physical-device APK QA or complete manual browser QA has passed.

---

## 2. Project Overview

### 2.1 Name & Purpose
**Laghari Communication Management System** is a multi-branch retail + telecom services management application built for mobile/accessories shops operating:
- Retail POS sales (cash, digital wallets, credit, split payments, returns, void approval requests)
- Inventory & IMEI/serial device tracking with FIFO cost layers
- Purchases, supplier directory, supplier ledgers, supplier payments & returns
- Money Services (Send Money, Cash Out, transfers, configurable fee rules, reversal approval queue)
- Easy Load (monetary load float, vendors, purchases, vendor returns, stock-backed packages with FIFO COGS)
- Cash custody, named payment accounts, internal transfers, shared multi-branch external account allocations
- Shifts, shift opening snapshots, partial/full cash handovers, closed-shift reconciliation
- Expenses, operating P&L, Reporting Center (Financial, Sales, Inventory, Purchases, Money Services, Easy Load, Cash & Settlements)
- AI receipt extraction drafts (`backend/.env` supports optional Gemini config; returns **drafts only**, never auto-posts financial transactions)

### 2.2 Architecture

```mermaid
flowchart LR
    WEB["Web Browser (React 19 + Vite 8, :3000)"] -->|HTTP JSON /api/v1| API["Node.js + Express + TS (:4010)"]
    APK["Android Capacitor 8 WebView (com.lagharicommunication.app)"] -->|LAN HTTP /api/v1| API
    API -->|Prisma ORM v6.5 / 6.19| DB[("PostgreSQL 19: leghari_communication_db :5432")]
```

| Layer | Technology | Entry / Key Config |
|---|---|---|
| Frontend (Web) | React 19, TypeScript, Vite 8, Tailwind CSS v4 | `src/app/router.tsx`, `vite.config.ts`, `package.json` |
| Mobile (Android) | Capacitor 8 (`@capacitor/core`, `android`, `app`, `filesystem`, `share`) | `capacitor.config.ts`, `android/` |
| Backend API | Node.js `v26.13.1`, Express 4, TypeScript, Joi, Helmet, CORS | `backend/src/server.ts`, `backend/src/app.ts` |
| Auth & Sessions | `bcryptjs` (12 salt rounds), JWT (`12h` default), DB-backed hashed `Session` table (revocable on logout) | `backend/src/services/authService.ts` |
| Database | PostgreSQL 19 (`localhost:5432`, DB: `leghari_communication_db`) | `backend/prisma/schema.prisma` (63 models, 17 migrations) |

### 2.3 Three Role Portals
1. **Super Admin (`SUPER_ADMIN`)** — Cross-branch (`ALL`) or single-branch operational view; manages branches, Admins, password resets, shared master external account links (`masterAccountId`), cross-branch shared allocation transfers, global settings, and all approvals.
2. **Admin (`ADMIN`)** — Scoped strictly to their `assignedBranchId`; manages branch staff (`SALES` users), inventory, purchases/suppliers, Easy Load vendors/packages, payment accounts, expenses, handovers/settlements, independent approvals (void requests & reversals — cannot self-approve), and branch reports.
3. **Sales (`SALES`)** — Mobile-first Sales Portal (`#/sales/*`) scoped strictly to `assignedBranchId` and assigned payment accounts / active shift; runs POS, Money Services, Easy Load, expenses (if permitted), cash handovers, invoice/MS reversal requests, My Balance, My Shift, My Reports, Profile & Activity.

### 2.4 Actual Project Folder Structure

```text
leghari-communication-management-system/
├── android/                          # Existing Capacitor 8 Android project (do NOT reinitialize)
│   ├── app/src/main/
│   │   ├── AndroidManifest.xml       # INTERNET, CAMERA, READ_MEDIA_IMAGES, READ_EXTERNAL_STORAGE
│   │   ├── assets/public/            # Synced Vite web bundle (updated by `cap sync android`)
│   │   ├── assets/capacitor.config.json
│   │   └── res/xml/network_security_config.xml
│   ├── app/build.gradle              # applicationId com.lagharicommunication.app, v1.0
│   ├── variables.gradle              # minSdk 24, compileSdk 36, targetSdk 36
│   ├── local.properties              # Local SDK pointer (gitignored)
│   └── gradlew.bat                   # Gradle 8.14.3 wrapper
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma             # 63 Prisma models
│   │   └── migrations/               # 17 non-destructive migrations
│   ├── src/
│   │   ├── config/                   # env.ts, prisma.ts
│   │   ├── controllers/              # Express request handlers
│   │   ├── middleware/               # auth, validate, errorHandler
│   │   ├── routes/                   # 14 mounted route modules under /api/v1/*
│   │   ├── services/                 # Canonical business & ledger engines
│   │   ├── tests/                    # 22 integration/regression test files
│   │   ├── validators/               # Joi request schemas
│   │   ├── app.ts                    # Express app & CORS config
│   │   └── server.ts                 # HTTP listener (env.PORT, default 4010)
│   ├── .env                          # Local backend env (gitignored — NEVER commit/share)
│   └── package.json
├── dist/                             # Compiled Vite bundle (gitignored)
├── docs/
│   ├── COMPLETE_TESTING_AND_HANDOVER_GUIDE.md  # This document
│   ├── MOCK_ELIMINATION_STATUS.md    # Historical Dec 22 audit note (partially superseded)
│   ├── PHASE_A_AUDIT.md              # Earlier audit artifact
│   └── PHASE_C_ROLES_TEST_GUIDE.md   # Earlier role test guide
├── release/                          # Local APK copies (gitignored)
│   ├── Laghari-Communication-Real-Backend-QA.apk  # Latest real-backend QA APK (2026-12-24)
│   └── (4 legacy Dec 8–11 frontend APKs preserved untouched)
├── src/
│   ├── app/
│   │   ├── login-screen.tsx
│   │   ├── router.tsx                # Hash-based router (#/management/* & #/sales/*)
│   │   ├── management/               # 24 Management portal screens
│   │   ├── sales/                    # 13 Sales portal screens
│   │   └── shared/                   # my-profile, my-activity, notifications
│   ├── components/                   # Reusable UI, layout, report, modal & workflow components
│   ├── services/                     # API clients (*ApiService.ts) + legacy wrapper/types
│   ├── store/                        # authContext, branchContext
│   ├── types/                        # TypeScript interfaces
│   └── utils/                        # Formatting, financial helpers, pakistanMobileNetwork.ts
├── .env                              # Default Vite API URL (localhost:4010, gitignored)
├── .env.android                      # Android LAN API URL (192.168.18.253:4010, gitignored)
├── .env.example                      # Safe template showing expected Vite variable
├── capacitor.config.ts               # Capacitor config (currently allowMixedContent: true for QA)
└── package.json                      # Root frontend scripts & Capacitor deps
```

### 2.5 Backend API Modules (`/api/v1/*`)
Verified in `backend/src/app.ts` and `backend/src/routes/*.ts`:
- `/api/v1/health` (1 route)
- `/api/v1/auth` (4 routes: login, logout, bootstrap, me/session)
- `/api/v1/branches` (2+ routes: list, create, update — `branchesRouter`)
- `/api/v1/counters` (3 routes)
- `/api/v1/users` (5 routes: `PATCH /me/profile`, `GET /`, `POST /`, `PATCH /:id`, `POST /:id/reset-password`)
- `/api/v1/inventory` (26 routes)
- `/api/v1/purchases` (13 routes)
- `/api/v1/accounts` (13 routes — includes shared masters & shared allocations)
- `/api/v1/sales` (17 routes — includes void approval requests)
- `/api/v1/money-services` (38 routes — includes MS reversal requests, Easy Load networks/vendors/packages/purchases/returns/reversal requests, AI receipt extraction draft)
- `/api/v1/expenses` (6 routes)
- `/api/v1/shifts` (14 routes — shifts, opening snapshots, handovers, settlements)
- `/api/v1/reports` (7 routes: `/center`, `/dashboard`, `/profit-and-loss`, `/sales`, `/inventory`, `/receivables-payables`, `/cash-flow`)
- `/api/v1/settings` (3 routes)

### 2.6 Implementation Status Summary
| Area | Current Status |
|---|---|
| Core Auth, Branches, Users, Settings | Implemented & backend verified (`PASS`) |
| Accounts, Transfers, Shared External Allocations, `masterAccountId` UI/RBAC | Implemented & disposable-DB verified (`PASS`); manual UI retest `PENDING` |
| Inventory, Products, SKU/Barcode auto-gen, FIFO, Devices/IMEI, Counts, Transfers | Implemented & live read-verified (`PASS`); full write regression `PENDING` |
| Purchases, Suppliers, Supplier Ledger, Payments, Returns | Implemented & live QA tested (`PASS` for credit purchase & partial payment); returns manual retest `PENDING` |
| Sales POS, Invoices, Credit/Returns, Void Approval Queue | Implemented & disposable-DB verified (`PASS`); void queue manual UI QA `PENDING` |
| Money Services, Fee Rules, Reversal Approval Queue, Detail Request Reversal | Implemented & disposable-DB verified (`PASS`); reversal queue manual UI QA `PENDING` |
| Easy Load (Load Float, Vendors, Returns, Package Stock & FIFO Package Sales, Reversals) | Implemented & verified (`PASS`); purchase discount & return loss accounting reconciled (`diff: 0`) |
| Reporting Center & Financial Statements (P&L, Trial Balance, Balance Sheet) | Migrated to PostgreSQL APIs (`GET /api/v1/reports/center`); live DB `diff: 0` (`PASS`) |
| Legacy `MockService.subscribe(` in `src/app/` | Only **2** remain (`branches-screen.tsx:74`, `users-screen.tsx:82`) — both are API-backed wrappers (not localStorage mock stores) |
| Legacy `appDataPersistence.ts` / `*MockService.ts` files | Still present in `src/services/` for shared types/wrappers; active operational UI reads/writes use PostgreSQL APIs |
| Android QA APK Build | Built & ZIP-verified (`PASS`); **Physical phone QA `PENDING`** |

### 2.7 Known Limitations & Remaining Risks
1. **`TEST JazzCash Wallet` opening-ledger discrepancy** (documented QA-data exception — see Section 4.7).
2. **`capacitor.config.ts` has `allowMixedContent: true`** strictly for LAN HTTP QA testing. Must be reverted to `false` for HTTPS production.
3. **Windows Firewall rule for TCP `4010`** was not configured during read-only inspection; physical Android phones may time out until inbound TCP `4010` is allowed.
4. **Hardcoded LAN IP in `.env.android` & `network_security_config.xml`** (`192.168.18.253`) — breaks if the PC gets a different DHCP IP.
5. **No release signing config** (`signingConfigs.release` absent in `android/app/build.gradle`) — only debug APKs are currently buildable.
6. **Easy Load `commissionRate` double-counting caution:** Upfront purchase discounts (`faceValue - purchaseCost`) are now recognized in `4050`. Only configure `EasyLoadNetwork.commissionRate` for *separate* post-paid telco commissions outside the purchase discount.
7. **Live QA database currently holds QA records** (`1` branch, `4` active users, `4` accounts, `2` products, `1` supplier, `1` EL vendor, `1` EL package, `3` shifts, `1` sale, `1` MS txn, `2` EL txns) — must **not** be confused with clean production opening data.

---

## 3. How to Resume the Project (Windows PowerShell 5.1)

> **Shell Note:** Windows PowerShell 5.1 does **not** support `&&` or `||`. Use `;` and check `$LASTEXITCODE`, and use `npm.cmd` / `npx.cmd`.

### 3.1 Open Project in VS Code
```powershell
Set-Location "e:\Projects\Leghari_Project\Leghari Communication Project\Leghari Communication Project\Leghari Communication Project\leghari-communication-management-system"
code .
```

### 3.2 Check Node.js & npm
```powershell
node -v
npm.cmd -v
```
Verified working versions: `Node v26.13.1`, `npm 11.20.0`.

### 3.3 Start PostgreSQL Service
```powershell
Get-Service postgresql-x64-19
```
If status is not `Running`, open PowerShell **as Administrator**:
```powershell
Start-Service postgresql-x64-19
```

### 3.4 Check Database Connectivity (Read-Only)
```powershell
Set-Location backend
npx.cmd prisma validate
node -e "const { PrismaClient } = require('@prisma/client'); const p = new PrismaClient(); p.\$queryRaw\`SELECT current_database(), current_user\`.then(r => { console.log(r); return p.\$disconnect(); });"
```
*(In PowerShell double quotes, keep backticks escaped, or run Prisma status directly:)*
```powershell
Set-Location backend
npx.cmd prisma migrate status
```
Expected: `17 migrations found in prisma/migrations` and `Database schema is up to date!`.

### 3.5 Start the Backend API (Terminal 1)
Working directory: `backend/`

**Development mode (auto-reload via `tsx watch`):**
```powershell
Set-Location backend
npm.cmd run dev
```
**Compiled production-style mode (`dist/server.js`):**
```powershell
Set-Location backend
npm.cmd run build
npm.cmd start
```
Expected log: `Laghari Communication Backend listening on port 4010`

### 3.6 Start the Frontend Web App (Terminal 2)
Working directory: project root (scripts verified from root `package.json`: `vite --port=3000 --host=0.0.0.0`):
```powershell
npm.cmd run dev
```
Expected: Vite listens on `http://localhost:3000` (and LAN `http://192.168.18.253:3000`).

### 3.7 Verify API Health
```powershell
# Local check:
(Invoke-WebRequest -UseBasicParsing http://localhost:4010/api/v1/health).Content

# LAN check (same URL the Android APK calls):
(Invoke-WebRequest -UseBasicParsing http://192.168.18.253:4010/api/v1/health).Content
```
Expected: `{"success":true,"status":"ok","db":"connected","timestamp":"..."}`

### 3.8 Open the Web Application
Open Chrome or Edge and navigate to:
- `http://localhost:3000`
- Management Portal routes use `#/management/...`
- Sales Portal routes use `#/sales/...`

### 3.9 Stopping & Restarting Services Safely
- **Foreground terminals:** Press `Ctrl + C` in the backend and/or frontend terminal.
- **Background/orphaned processes:** Never kill PostgreSQL while active transactions are running. Restart Node processes cleanly after `backend` builds (`npm.cmd run build`) so `node dist/server.js` serves fresh code.

### 3.10 What to Do If Port `3000` or `4010` Is Already Occupied
```powershell
# Find process owning port 3000 or 4010:
Get-NetTCPConnection -LocalPort 3000,4010 -State Listen -ErrorAction SilentlyContinue |
  Select-Object LocalAddress, LocalPort, OwningProcess

# Check what that PID actually is before stopping it:
Get-Process -Id <PID> | Select-Object Id, ProcessName, Path, StartTime

# Only if it is your stale node process:
Stop-Process -Id <PID> -Force
```
*Agar backend pehle se chal raha ho aur aap naya code build kar chuke hain, toh purani `node.exe` process stop karke dobara `npm.cmd start` (ya `npm.cmd run dev`) chalayein.*

---

## 4. Database Safety & Recovery

### 4.1 Verified PostgreSQL Configuration
- **Engine:** PostgreSQL 19 (Windows service: `postgresql-x64-19`)
- **Host / Port:** `localhost:5432`
- **Database Name:** `leghari_communication_db`
- **Configuration File:** `backend/.env` (gitignored) — contains only these variable **keys**:
  `PORT`, `NODE_ENV`, `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CORS_ORIGIN`, `BOOTSTRAP_SUPER_ADMIN_TOKEN`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `BOOTSTRAP_ADMIN_PASSWORD`.
- **PG CLI Tools Location:** `C:\Program Files\PostgreSQL\19\bin\` (`pg_dump.exe` and `psql.exe` are installed; they are **not** on Windows `PATH` by default).

### 4.2 Safe Backup Procedure (`pg_dump`)
*(Reference command — NOT executed during documentation.)*
```powershell
New-Item -ItemType Directory -Force -Path "$env:USERPROFILE\Documents\LaghariBackups" | Out-Null
$ts = Get-Date -Format "yyyyMMdd_HHmmss"
$outFile = "$env:USERPROFILE\Documents\LaghariBackups\leghari_communication_db_$ts.dump"

# Prompts safely for the PostgreSQL user password without putting it in command history:
& "C:\Program Files\PostgreSQL\19\bin\pg_dump.exe" `
  -h localhost -p 5432 -U postgres -d leghari_communication_db `
  -F c -f $outFile
```
Replace `-U postgres` with your actual PostgreSQL username if different. Store backups outside the Git repo (never commit `.dump` or `.sql` files containing business data).

### 4.3 Verify a Backup File
```powershell
# Confirm non-zero file size and valid custom-format archive TOC:
Get-Item $outFile | Select-Object Name, Length, LastWriteTime
& "C:\Program Files\PostgreSQL\19\bin\pg_restore.exe" --list $outFile | Select-Object -First 30
```
If `--list` prints the schema/table TOC cleanly with no errors, the archive structure is readable.

### 4.4 Safe Restore Procedure (INTO A SEPARATE TEST DATABASE ONLY)
Never restore directly over `leghari_communication_db` unless you have taken a fresh backup first and explicitly approved replacing it.
```powershell
$testDb = "leghari_restore_verify_$(Get-Date -Format 'yyyyMMdd')"

# 1. Create a separate empty DB:
& "C:\Program Files\PostgreSQL\19\bin\createdb.exe" -h localhost -p 5432 -U postgres $testDb

# 2. Restore into the separate DB:
& "C:\Program Files\PostgreSQL\19\bin\pg_restore.exe" `
  -h localhost -p 5432 -U postgres -d $testDb --no-owner --no-acl $outFile

# 3. Verify row counts (read-only):
& "C:\Program Files\PostgreSQL\19\bin\psql.exe" `
  -h localhost -p 5432 -U postgres -d $testDb `
  -c "SELECT count(*) AS sales FROM \"Sale\"; SELECT count(*) AS ledger FROM \"AccountLedgerEntry\";"
```
Drop the temporary restore database after verification when no longer needed.

### 4.5 User Credentials Behavior Across Web & Android APK
- Both Web (`http://localhost:3000`) and Android APK (`http://192.168.18.253:4010/api/v1`) authenticate against the **exact same PostgreSQL `User` table**.
- Login accepts either **username** or **email** (trimmed, lowercased) + password.
- No fake/hardcoded login accounts exist in the UI. Verify/list existing usernames via the Users screen (as `SUPER_ADMIN` / `ADMIN`) or read-only DB query (never query/print `passwordHash`!).
- Current verified active role counts in `leghari_communication_db`: `1` `SUPER_ADMIN`, `1` `ADMIN`, `2` `SALES` (total `4` active users).
- For temporary QA usernames, portal access matrix, login steps, and cleanup policy (passwords stored **only** in local Git-ignored `.env.qa.local`), see [QA_TEST_USERS_AND_LOGIN.md](./QA_TEST_USERS_AND_LOGIN.md).

### 4.6 Password Hashing & Authentication Behavior
- Passwords hashed with `bcryptjs` (`12` salt rounds).
- Successful login creates a `Session` row in PostgreSQL with `expiresAt = now + 12h` (default `JWT_EXPIRES_IN=12h`) and stores the **hashed** JWT (`hashToken(token)`).
- Every authenticated API request validates JWT signature + active `Session` (not revoked/expired) + `User.status === 'ACTIVE'`.
- `POST /api/v1/auth/logout` sets `Session.revokedAt` in PostgreSQL immediately (server-side revocation).
- Inactive users receive `403 USER_INACTIVE`; bad credentials receive `401 INVALID_CREDENTIALS`.
- Only `SUPER_ADMIN` can call `POST /api/v1/users/:id/reset-password`.

### 4.7 Test-Data Handling & Prohibited Operations
**STRICTLY PROHIBITED (Database Integrity Rules):**
- ❌ **Never** run `DELETE`, `TRUNCATE`, `DROP`, or `prisma migrate reset` on `leghari_communication_db`.
- ❌ **Never** manually edit `PaymentAccount.currentBalance`, `BranchStock.quantity`, `EasyLoadPackageStock.quantity`, or `runningBalance` columns in SQL/pgAdmin.
- ❌ **Never** insert fake `OPENING_BALANCE` or adjustment rows to make a report look balanced.
- ✅ Always perform **corrections** through canonical API workflows (returns, reversals, approved reversal requests, controlled adjustments) so immutable audit logs and ledger entries stay linked.
- ✅ For destructive/automated tests, always use a **disposable temporary PostgreSQL database** (matching `scratch/run_closure_test.js` / `run_blockers_test.js`) and drop only the temporary DB afterward.

### 4.8 Known Financial Exception — `TEST JazzCash Wallet`
- **Account:** `TEST JazzCash Wallet` (`03000009999`, type `JAZZCASH`)
- **State (verified read-only):** `openingBalance: Rs 10,000`, `currentBalance: Rs 8,910`, sum of posted `AccountLedgerEntry` rows: `-Rs 1,090` (**missing `OPENING_BALANCE` ledger row** for the initial `Rs 10,000`).
- **Handling Policy:** Intentionally preserved **untouched** as a documented QA-data exception. Both Payment Accounts reconciliation (`MISSING_OPENING_ENTRY`) and Balance Sheet line `3010` explicitly disclose this without fabricating a ledger entry.

---

## 5. Complete Functional QA Checklist

*Use this checklist during full manual browser and Android QA. Fill in Status (`PASS` / `FAIL` / `BLOCKED` / `PENDING`) and record invoice/ref numbers or screenshot filenames under Evidence / Notes.*

### 5.1 Super Admin Portal (`#/management/*`)

| ID | Workflow | Prerequisites | Steps | Expected Result | Role / Branch Scope | Financial / Stock Impact | Status | Evidence / Notes |
|---|---|---|---|---|---|---|---|---|
| SA-01 | Login & Session Persistence | Active `SUPER_ADMIN` user | Login with username or email → refresh page → logout → try back button | Dashboard loads; persists across refresh; logout revokes `Session` and forces login | `SUPER_ADMIN`, global (`ALL`) | Audit `AUTH_LOGIN` / `AUTH_LOGOUT` | `[ ] PENDING` | |
| SA-02 | Invalid Login & Inactive User Block | Active + test inactive user (optional) | Attempt wrong password; attempt inactive login | `401 INVALID_CREDENTIALS`; `403 USER_INACTIVE` | Any | No session created | `[ ] PENDING` | |
| SA-03 | Branch Management (`#/management/settings` → Branches) | Logged in as `SUPER_ADMIN` | View branches, create/edit branch with `openingDate` & `notes`, try duplicate code | List loads from PG; duplicate rejected `409`; updates persist after refresh | `SUPER_ADMIN` only (`ADMIN`/`SALES` blocked) | Audit logged | `[ ] PENDING` | |
| SA-04 | Global Overview & Cross-Branch Dashboard (`#/management/dashboard`) | Switch branch selector between `ALL` and single branch | Verify KPIs, Today cards, cash custody breakdown, wallet totals | Live PG values update per scope; no NaN/mock figures | `SUPER_ADMIN` sees all branches | Read-only | `[ ] PENDING` | |
| SA-05 | User / Admin Management (`#/management/users`) | `SUPER_ADMIN` | List users, create test `ADMIN`/`SALES` user, update status/phone, test password reset | Visible/copy password flow works; duplicate email `409`; reset password works only for `SUPER_ADMIN` | `SUPER_ADMIN` manages all; `ADMIN` only branch `SALES` | Audit logged | `[ ] PENDING` | |
| SA-06 | Shared Master Account Link (`#/management/accounts`) | Existing external (`BANK`/`JAZZCASH`/etc.) account | Open Create/Edit Payment Account → inspect `Shared Master Account (Optional)` dropdown | Shows only existing eligible external masters; `PHYSICAL_CASH`/`LOAD_WALLET` hidden; link/unlink saves | `SUPER_ADMIN` only (`403` for `ADMIN`) | Metadata only (no balance change) | `[ ] PENDING` | |
| SA-07 | Cross-Branch Shared Allocation Transfer (`#/management/accounts` → Transfers) | 2+ branch slices sharing same `masterAccountId` | Execute allocation transfer A → B, retry same key, reverse | Company total unchanged; slice balances update atomically; duplicate blocked; reversal restores | `SUPER_ADMIN` only (`403` for `ADMIN`) | Atomic `SharedAccountAllocationTransfer` + audit | `[ ] PENDING` | |
| SA-08 | Global Business Settings (`#/management/settings`) | `SUPER_ADMIN` | Update business setting, hard refresh | Persists via PostgreSQL `/api/v1/settings` | `SUPER_ADMIN` / authorized | Audit logged | `[ ] PENDING` | |
| SA-09 | Reporting Center Cross-Branch (`#/management/reports`) | `ALL` and single-branch scope | Open Financial (Income & Expense, Detailed Income, Detailed Expenses, P&L, Trial Balance, Balance Sheet) + Sales/Inventory/Purchases/MS/EL/Cash tabs | All load from `/api/v1/reports/center`; BS & TB reconciled (`diff: 0` on clean books) | `SUPER_ADMIN` sees all; `SALES` blocked `403` | Read-only | `[ ] PENDING` | |
| SA-10 | Independent Approval Queues (Void / MS Reversal / EL Reversal) | Pending request created by another user | Open Sales / Money Services / Easy Load → review pending request → approve or reject | Self-approval blocked `403`; peer approval posts atomic reversal once; concurrent/duplicate blocked | Cross-branch or branch-scoped `ADMIN`/`SUPER_ADMIN` | Atomic reversal entries + stock/wallet restore | `[ ] PENDING` | |

### 5.2 Admin Portal (`#/management/*`)

| ID | Workflow | Prerequisites | Steps | Expected Result | Role / Branch Scope | Financial / Stock Impact | Status | Evidence / Notes |
|---|---|---|---|---|---|---|---|---|
| AD-01 | Branch-Scoped Login & Cross-Branch Block | Active `ADMIN` user | Login → check branch selector locked to assigned branch → attempt cross-branch API/URL | Sees only own branch; cross-branch returns `403` | `ADMIN`, `assignedBranchId` only | Read-only | `[ ] PENDING` | |
| AD-02 | Dashboard (`#/management/dashboard`) | Branch data exists | Check Today profit, sales, expenses, EL income, cash custody, low stock | Matches Reporting Center `TODAY` figures | `ADMIN` own branch | Read-only | `[ ] PENDING` | |
| AD-03 | Staff Management (`#/management/users`) | `ADMIN` | View branch users, create/edit `SALES` user; attempt editing `ADMIN`/`SUPER_ADMIN` | `SALES` CRUD works; cannot manage `ADMIN`/`SUPER_ADMIN` or reset passwords | `ADMIN` branch `SALES` only | Audit logged | `[ ] PENDING` | |
| AD-04 | Product Master, Add Product & SKU/Barcode Auto-Gen (`#/management/inventory`) | Category, Brand, Unit exist | Open Add Product → click Auto-Generate SKU & Barcode twice → save valid product (try duplicate SKU) | Fresh unique SKU/barcode from PG; duplicate rejected `409`; field errors shown clearly | `ADMIN` / `SUPER_ADMIN` | Master row only (or opening layer if qty > 0) | `[ ] PENDING` | |
| AD-05 | Bulk Import (`#/management/inventory/bulk-import`) | Valid CSV/Excel sample | Review preview → validate errors | Validates server-side; no silent partial mock import | `ADMIN` / `SUPER_ADMIN` | Creates approved items only | `[ ] PENDING` | |
| AD-06 | Inventory Sub-Tabs (Overview, Devices/IMEI, Movements, Counts, Transfers, Full Ledger) | Posted purchase/stock | Inspect every tab + `/management/inventory/ledger` + Product Detail | Quantities, cost valuation, branch names, actor names, running balances match PG | Branch-scoped | Read-only (mutations create movements) | `[ ] PENDING` | |
| AD-07 | Stock Adjustment & Physical Count Reconciliation | Product with stock | Perform controlled adjustment/count with reason → refresh ledger | Immutable movement recorded; FIFO/stock updated atomically | `ADMIN` / `SUPER_ADMIN` | `StockMovement` + `BranchStock` delta | `[ ] PENDING` | |
| AD-08 | Supplier Directory, Create & Detail (`#/management/purchases`) | Active branch | Create supplier → refresh → open detail page → inspect ledger | Appears immediately & after refresh; card payable == ledger closing balance | Branch-scoped | Opening payable ledger entry if > 0 | `[ ] PENDING` | |
| AD-09 | New Purchase Entry (CASH / PARTIAL / CREDIT) | Active supplier + product | Open `/management/purchases/new` → verify line total & summary → confirm & post | Stock increases atomically, FIFO layer created, supplier ledger updated (Rs 0 shown explicitly) | Branch-scoped | `Purchase`, `StockMovement`, `FifoCostLayer`, `SupplierLedgerEntry`, optional payment debit | `[ ] PENDING` | |
| AD-10 | Pay Supplier & Purchase Return | Supplier with payable | Open Pay Supplier → verify code & payable → post partial payment → check Directory/KPI/Ledger/Account | Payable KPI, card, detail & ledger all reconcile; payment account debited; no expense created | Branch-scoped | `SupplierPayment` + `AccountLedgerEntry` | `[ ] PENDING` | |
| AD-11 | Sales Management & Invoice Void Queue (`#/management/sales`) | Posted sale & pending void request | Review void request → test self-approval block → reject once → resubmit & approve by peer | Rejected keeps sale `POSTED`; approved reverses sale, restores stock & refunds payment account once | Branch-scoped, peer only | `Sale.status = REVERSED`, stock restore, refund ledger | `[ ] PENDING` | |
| AD-12 | Money Services Providers, Fee Rules & Reversal Queue (`#/management/money-services`) | Provider + fee rule | Create/edit fee rule → inspect posted txns → approve/reject pending reversal request | Fee rules persist in PG; reversal restores cash & digital accounts atomically | Branch-scoped | Paired `MONEY_SERVICE_REVERSAL` entries | `[ ] PENDING` | |
| AD-13 | Easy Load Vendors, Load Purchases & Vendor Returns (`#/management/easy-load`) | Active `LOAD_WALLET` + vendor | Create vendor → view ledger → post discounted load purchase (e.g., face 500, cost 490) → post partial return (e.g., face 50, credit 45) | Wallet keeps face value (`+500`, `-50`); payable uses cost/credit (`+490`, `-45`); discount/loss reflected in P&L | `ADMIN` / `SUPER_ADMIN` | `EasyLoadVendorPurchase`, `AccountLedgerEntry`, `EasyLoadVendorLedgerEntry` | `[ ] PENDING` | |
| AD-14 | Easy Load Package Master & Package Purchase | Active network, vendor, package | Create/select package → purchase qty on credit → inspect package stock & vendor payable | `EasyLoadPackageStock` increases; `PURCHASE_IN` movement stores **actual** unit cost (NOT `defaultCost`); monetary wallet untouched | `ADMIN` / `SUPER_ADMIN` | `EasyLoadPackageStockMovement`, vendor payable | `[ ] PENDING` | |
| AD-15 | Easy Load Reversal Request Queue | Pending EL reversal request | Open Easy Load → Reversals → review reason → approve/reject | Sales cannot approve; peer approval restores wallet/cash or package stock atomically | `ADMIN` / `SUPER_ADMIN` | `EASY_LOAD_REVERSAL` + audit | `[ ] PENDING` | |
| AD-16 | Payment Accounts, Ledger & Staff Assignment (`#/management/accounts`) | Active branch | Inspect account overview, history, staff tab → assign/unassign Sales user → try `masterAccountId` edit as `ADMIN` | Ledger matches opening + in - out (except flagged `TEST JazzCash Wallet`); `ADMIN` blocked from changing `masterAccountId` | Branch-scoped | Assignment updates `assignedUserIds` | `[ ] PENDING` | |
| AD-17 | Internal Transfers & Cash Custody (`#/management/accounts`) | 2 active branch accounts | Execute cash/digital transfer → inspect both ledgers & custody overview → reverse | Paired debit/credit; total branch liquidity preserved | Branch-scoped | `AccountTransfer` + paired `AccountLedgerEntry` | `[ ] PENDING` | |
| AD-18 | Expenses & Categories (`#/management/accounts` / Expenses) | Active cash/digital account | Create/edit expense category → post expense → inspect P&L → reverse | Debits payment account; reduces operating profit; excluded from stock | Branch-scoped | `Expense` + `AccountLedgerEntry` | `[ ] PENDING` | |
| AD-19 | Shifts, Pending Handover Inbox & Closed-Shift Reconciliation (`#/management/shifts`, `accounts`) | Sales submitted handover / closed shift | Inspect pending handover → Accept or Reject → inspect closed-shift reconciliation list | Pending holds reservation; Accept atomically debits sender & credits receiver; closed-shift shows snapshot (no auto-transfer) | Branch-scoped, receiver-validated | `CashHandover` atomic transfer on Accept only | `[ ] PENDING` | |
| AD-20 | Reporting Center (All 6 Financial Tabs + Operational Tabs) | Posted data | Check Income & Expense, Detailed Income, Detailed Expenses, P&L, Trial Balance, Balance Sheet | Matches `reportService`; `TODAY` filter keeps BS cumulative | `ADMIN` own branch | Read-only | `[ ] PENDING` | |
| AD-21 | AI Receipt Scanner Audit (`#/management/scanner/audit`) | Gemini configured (optional) | Inspect extraction logs/drafts | Draft-only review; zero auto-posted financial entries | `ADMIN` / `SUPER_ADMIN` | Read-only / draft only | `[ ] PENDING` | |

### 5.3 Sales Portal (`#/sales/*`)

| ID | Workflow | Prerequisites | Steps | Expected Result | Role / Branch Scope | Financial / Stock Impact | Status | Evidence / Notes |
|---|---|---|---|---|---|---|---|---|
| SL-01 | Login, Redirect & Portal Lock | Active `SALES` user | Login → attempt navigating to `#/management/dashboard` | Redirects to `#/sales/home`; blocked from Management Portal | `SALES`, `assignedBranchId` | Audit `AUTH_LOGIN` | `[ ] PENDING` | |
| SL-02 | Sales Home (`#/sales/home`) | Active shift (or inactive) | Verify greeting, branch, counter, shift badge, shortcuts, no blank/TypeError crash | Loads cleanly with real authenticated user & branch | `SALES` | Read-only | `[ ] PENDING` | |
| SL-03 | Start Shift with Opening Snapshots (`#/sales/my-shift`) | No active shift; assigned wallets | Enter opening cash + assigned wallet counts → start → refresh browser | `Shift` + `ShiftOpeningBalance` persisted; expected/declared/variance shown accurately; no duplicate wallet credit | `SALES`, branch & assigned accounts validated | Shift created; account balance unchanged | `[ ] PENDING` | |
| SL-04 | My Balance & Ledger (`#/sales/my-balance`) | Active shift + posted POS sale | Check Cash Till ledger balance vs Shift Opening Cash vs Expected Shift Cash; check Ledger & Reconcile tabs | Clear separation (e.g., Account Ledger Balance vs Opening Cash vs Expected Cash); readable `+Rs`/`-Rs` cards | `SALES` own shift/assigned accounts | Read-only | `[ ] PENDING` | |
| SL-05 | POS Sale Checkout (`#/sales/pos`) | Active shift + stocked product + valid price | Add product (block > stock & missing price) → choose payment account → Confirm & Post → refresh | No blank screen; invoice created; stock deducted; cash/wallet credited; receipt renders | `SALES` assigned accounts | `Sale`, `SaleLine`, `SalePayment`, `StockMovement`, FIFO COGS, `AccountLedgerEntry` | `[ ] PENDING` | |
| SL-06 | Sales History, Invoice Detail & Return/Collect (`#/sales/history`, `invoices/:id`) | Posted sale | Open invoice directly by URL & refresh → print/preview receipt → test Return/Collect workflows | Loads from PG (never "Record Not Found"); return/collection posts atomically | `SALES` branch-scoped | `SaleReturn` / `CustomerPayment` | `[ ] PENDING` | |
| SL-07 | Money Services (`#/sales/money-services/new`, `money-services/:id`) | Active shift + assigned digital wallet & cash till | Post `SEND_MONEY` or `CASH_OUT` → click Done → open detail page → click **Request Reversal** → try duplicate request | Done returns cleanly to POS Money tab; detail loads from PG; **Request Reversal** creates `REQUESTED` status banner; duplicate blocked `409`; `SALES` cannot direct-reverse | `SALES` assigned accounts & branch | `MoneyServiceTransaction`, paired ledger entries; reversal request moves **no funds** | `[ ] PENDING` | |
| SL-08 | Easy Load Airtime (`#/sales/pos?mode=easy-load`) | Active shift + assigned `LOAD_WALLET` & cash till | Enter `03001234567` → verify auto-detect `Jazz` (plus manual override test) → review & post → open Logs → Details → Request Reversal | Correct network auto-detected; Details shows wallet/cash/shift/actor (no `Rs NaN`); reversal creates pending request (`REQUESTED`) | `SALES` assigned accounts | `EasyLoadTransaction`, wallet debit, cash credit | `[ ] PENDING` | |
| SL-09 | Easy Load Stock-Backed Package Sale | Stocked package (qty > 0) | Sell 1 unit → check package stock, monetary `LOAD_WALLET`, cash till, Details labels | Stock decrements by 1; monetary wallet **unchanged**; cash increases by sale price; shows **Gross Margin** (not "Service Fee Income") using actual FIFO cost | `SALES` assigned cash till | `EasyLoadPackageStockMovement` (`SALE_OUT`), cash credit | `[ ] PENDING` | |
| SL-10 | Expenses (`#/sales/expenses`) | Permission enabled | Submit branch expense (if allowed) | If unauthorized, blocked cleanly; if allowed, posts & debits assigned account | Permission-gated | `Expense` + ledger debit | `[ ] PENDING` | |
| SL-11 | Partial Cash Handover (`#/sales/settlement`, `settlement/new`) | Active shift + ledger-backed cash available | Submit partial handover (e.g., Rs 200) → hard refresh | Pending handover reservation visible; available cash reduced; sender balance **unchanged** until Admin accepts | `SALES` active shift & assigned source account | `CashHandover` (`PENDING`, zero money moved yet) | `[ ] PENDING` | |
| SL-12 | Close Shift (`#/sales/shift/close`) | Active shift | Enter actual counted cash + float counts → close shift | `Shift` becomes `CLOSED`, `ShiftClosingSnapshot` saved, visible in Management closed-shift reconciliation; no automatic transfer | `SALES` own shift | Snapshot only | `[ ] PENDING` | |
| SL-13 | My Reports, AI Scan Draft (`#/sales/scan-receipt`), Notifications | Active `SALES` | Check operator-scoped reports; test AI receipt scan (if Gemini configured) | Reports scoped to operator (blocked from `/reports/center`); scanner produces **draft only** | `SALES` | Read-only / draft only | `[ ] PENDING` | |

### 5.4 Shared Screens (`#/management/*` and `#/sales/*`)

| ID | Workflow | Steps | Expected Result | Status | Evidence / Notes |
|---|---|---|---|---|---|
| SH-01 | My Profile Name Update (`my-profile`) | Change Full Name → Save Changes → hard refresh → re-login | Calls `PATCH /api/v1/users/me/profile`; persists in PG; header & profile sync; cannot alter role/branch/permissions | `[ ] PENDING` | |
| SH-02 | My Activity & Notifications | Open `my-activity` and `notifications` | Loads real records; links navigate cleanly (no blank routes) | `[ ] PENDING` | |

---

## 6. Accounting & Data Integrity QA

Verify every invariant below whenever testing financial modules:

| # | Accounting Check | Canonical Rule / Formula | How to Verify |
|---|---|---|---|
| 1 | Physical Cash Balances | Each `PHYSICAL_CASH` account `currentBalance` == `OPENING_BALANCE` + credits − debits | Payment Accounts → Detail → History |
| 2 | Digital Wallet Balances | Separate from physical cash; no silent mixing of wallets and cash tills | Payment Accounts + My Balance |
| 3 | Named Account Reconciliation | `openingBalance + totalMoneyIn − totalMoneyOut == currentBalance` | Flagged explicitly if missing opening row (`TEST JazzCash Wallet`) |
| 4 | Supplier Payable Balances | Directory card, Supplier Detail, Supplier Ledger & Payable KPI all use **branch-scoped ledger closing balance** | Purchases & Vendors screen |
| 5 | Easy Load Wallet Face vs Cost | Wallet (`1040`) carried at operational **face value**; implied cost basis = `faceValue − netLoadAdjustment` | Reporting Center → Balance Sheet line `1040` |
| 6 | Easy Load Purchase Discounts & Return Losses | Load purchase: `faceValue − purchaseCost` → `4050` Cr (or `5030` Dr if premium). **Paired** vendor return: `creditAmount − faceValue` → `5030` Dr (loss) or `4050` Cr (gain). Unpaired returns are **never** fabricated | Reporting Center → P&L / Detailed Income / Trial Balance |
| 7 | Easy Load Package FIFO Inventory | `1210` valued strictly from posted `PURCHASE_IN`/`OPENING` cost layers (`computeActualPackageCostFifo`), **never** `defaultCost` | Reporting Center → Balance Sheet line `1210` |
| 8 | Balance Sheet Equation | `Total Assets == Total Liabilities + Total Equity` (`Opening Equity + Cumulative Operating Profit` through `asOfDate`) | Reporting Center → Balance Sheet |
| 9 | Trial Balance Equation | `Total Closing Debits == Total Closing Credits` (`diff == 0`) | Reporting Center → Trial Balance |
| 10 | Profit & Loss Consistency | `reportService.getProfitAndLoss`, `dashboard.today`, and `reportCenterService.incomeStatement` produce identical profit for the same scope/date range | Compare Dashboard vs Reporting Center |
| 11 | Expenses Purity | Operating expenses exclude stock purchases, supplier payments, wallet transfers, and cash handovers | Reporting Center → Detailed Expenses |
| 12 | Shift Cash Reconciliation | `Expected Shift Cash = Opening Cash + Posted Shift Cash Inflows − Outflows`; Account Ledger Balance shown distinctly from Opening Cash | Sales → My Balance & My Shift |
| 13 | Settlements & Handovers | `CashHandover` moves money **only** when authorized receiver accepts; `AccountSettlement` / shift close is reconciliation metadata only | Sales Settlement + Management Settlements |
| 14 | Stock Movement Integrity | Every stock delta has an immutable `StockMovement` (or `EasyLoadPackageStockMovement`) with actor, timestamp, cost, and reference | Inventory Ledger + Product Detail |
| 15 | Idempotency / Duplicate Protection | Retrying with the same `idempotencyKey` returns the existing record; partial unique indexes block duplicate pending void/reversal requests (`409`) | Disposable-DB suites + double-click QA |
| 16 | Reversals & Audit History | Posted records are never deleted; reversals post paired offsetting entries with linked references & `AuditLog` rows | Detail modals + Audit logs |

### Latest Historical Verified QA Snapshot (`2026-12-24`, Commit `812be25`)

> **Caveat:** These are **historical verified QA results** on the `2026-12-24` database state — they are **NOT** a guarantee that future database states will always reconcile automatically after new manual/live transactions. Always re-verify after QA runs.

| Metric | Verified Value (`2026-12-24`) | Result |
|---|---|---|
| Total Assets | **`Rs 11,620`** (`Cash 1,010` + `JazzCash 8,910` + `EL Float 800` [cost basis `795`] + `EL Pkg FIFO 900`) | PASS |
| Total Liabilities | **`Rs 1,305`** (`Supplier 300` + `EL Vendor 1,005`) | PASS |
| Total Equity | **`Rs 10,315`** (`Opening Baseline 10,000` + `Cumulative Profit 315`) | PASS |
| Liabilities + Equity | **`Rs 11,620`** | PASS |
| **Balance Sheet Difference** | **`Rs 0`** (`isBalanced: true`) | **PASS** |
| **Trial Balance Debit / Credit** | **`Rs 12,135` / `Rs 12,135`** | **PASS** |
| **Trial Balance Difference** | **`Rs 0`** (`isBalanced: true`) | **PASS** |
| Backend Typecheck & Build (`tsc`) | `BACKEND_TSC=0`, `BACKEND_BUILD=0` | **PASS** |
| Frontend Typecheck & Build (`tsc` + `vite build`) | `FRONTEND_TSC=0`, `FRONTEND_BUILD=0` | **PASS** |
| Disposable-DB Suite: `final_3item_closure.test.ts` | `CLOSURE=0` (3/3 passed; temp DB dropped) | **PASS** |
| Disposable-DB Suite: `production_blockers.test.ts` | `BLOCKERS=0` (4/4 passed; temp DB dropped) | **PASS** |
| Earlier Disposable-DB Suites (`easyload_reversal_safety`, `vendor_return`, `package_purchase`, `package_sale`) | Previously passed on same branch migrations (`REV=0`, `VR=0`, `PKG=0`, `SALE=0`) | **PASS (historical)** |
| Documented QA-Data Exception | `TEST JazzCash Wallet` (`opening: 10000`, `current: 8910`, missing `OPENING_BALANCE` ledger row) | **PRESERVED / DISCLOSED** |

---

## 7. Android APK Installation & Testing

> **Status Warning:** The APK built and passed ZIP/URL verification, **but physical Android device QA is still `PENDING`**. A passing APK build does **NOT** guarantee real-device login, firewall access, camera behavior, or UI layout have passed.

### 7.1 Verified QA APK Details
- **Path:** `release/Laghari-Communication-Real-Backend-QA.apk`
- **Package ID:** `com.lagharicommunication.app`
- **App Name:** `Laghari Communication`
- **Version:** `1.0` (`versionCode 1`)
- **Size:** `6,604,381` bytes (`~6.3 MB`)
- **SHA-256:** `1DDC7DB908C2AEDA8F43BAC95A06D752A77A41B17E6D4F71311C982AB267549B`
- **Embedded API Base URL:** `http://192.168.18.253:4010/api/v1` (confirmed `localhost:4010` **NOT** present)
- **Mixed Content:** `allowMixedContent: true` (dev QA only)
- **Legacy APKs:** 4 older Dec 8–11 APKs remain untouched in `release/` — do **not** install those by mistake.

### 7.2 Prepare the PC Backend & Firewall
1. Start PostgreSQL (`postgresql-x64-19`) and backend (`node dist/server.js` or `npm.cmd run dev` on port `4010`).
2. Verify current PC Wi-Fi IPv4 address:
   ```powershell
   Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -ne '127.0.0.1' -and $_.PrefixOrigin -ne 'WellKnown' } | Select-Object InterfaceAlias, IPAddress
   ```
   **Important:** Wi-Fi routers reassign IPs via DHCP. If IP is no longer `192.168.18.253`, update `.env.android` + `network_security_config.xml` + `backend/.env` `CORS_ORIGIN` and rebuild the APK (Section 8).
3. Allow inbound TCP `4010` on Windows Firewall (**Run PowerShell as Administrator**, Private Wi-Fi profile only):
   ```powershell
   New-NetFirewallRule -DisplayName "Laghari Backend QA 4010" `
     -Direction Inbound -Protocol TCP -LocalPort 4010 -Action Allow -Profile Private
   ```
4. Verify locally:
   ```powershell
   (Invoke-WebRequest -UseBasicParsing http://192.168.18.253:4010/api/v1/health).Content
   ```

### 7.3 Transfer & Install on Android Phone
1. Connect phone to the **exact same Wi-Fi network** as this PC (`192.168.18.x`).
2. First sanity check on the phone's Chrome browser — open:
   `http://192.168.18.253:4010/api/v1/health`
   Must display `{"success":true,"status":"ok","db":"connected",...}`. *(Agar ye phone browser mein open na ho toh Firewall, Wi-Fi client isolation, ya IP change check karein.)*
3. Transfer `release/Laghari-Communication-Real-Backend-QA.apk` to the phone via USB cable, Quick Share, Google Drive, or local share.
4. Tap the APK → allow **"Install unknown apps"** for your File Manager/Browser when prompted → install.
5. Uninstall any older `Laghari Communication` APK first if you hit a signature conflict (`App not installed`).

### 7.4 Real-Device Testing Checklist
| ID | Mobile QA Check | Status | Notes |
|---|---|---|---|
| MOB-01 | Phone browser reaches `http://192.168.18.253:4010/api/v1/health` | `[ ] PENDING` | |
| MOB-02 | App installs cleanly & launches without splash hang or blank screen | `[ ] PENDING` | |
| MOB-03 | Login with existing PG `SUPER_ADMIN` / `ADMIN` / `SALES` account | `[ ] PENDING` | |
| MOB-04 | Real backend data loads (branches, accounts, products, reports — zero mock data) | `[ ] PENDING` | |
| MOB-05 | Authorized portal workflows (POS, Money Services, Easy Load, Shift, Settlement, Reports) | `[ ] PENDING` | |
| MOB-06 | Camera / AI scanner permission prompt & receipt photo selection (`CAMERA`, `READ_MEDIA_IMAGES`) | `[ ] PENDING` | |
| MOB-07 | Share/PDF/export permissions (`@capacitor/filesystem`, `@capacitor/share`) | `[ ] PENDING` | |
| MOB-08 | Android hardware Back button behavior (`@capacitor/app`) | `[ ] PENDING` | |
| MOB-09 | Soft keyboard resize (`adjustResize`) does not cover form submit buttons | `[ ] PENDING` | |
| MOB-10 | Network interruption (toggle Airplane Mode → error toast → reconnect → retry works, no duplicate posting) | `[ ] PENDING` | |
| MOB-11 | App force-close & reopen preserves valid session; Logout revokes session | `[ ] PENDING` | |
| MOB-12 | Mixed-content check: no failed `fetch()` due to `https://localhost` → `http://192.168.18.253:4010` | `[ ] PENDING` | |

---

## 8. APK Rebuild Procedure

### 8.1 Existing Toolchain Specs (Verified)
- **Java:** Temurin OpenJDK `21.0.13.1` (`javac 21.0.13.1` on `PATH`)
- **Android SDK:** `C:\Users\u ser\AppData\Local\Android\Sdk` (`platforms/android-36`, `build-tools/36.0.0`, `platform-tools`)
- **Local SDK Pointer:** `android/local.properties` (`sdk.dir=C:/Users/u ser/AppData/Local/Android/Sdk`, gitignored)
- **Gradle Wrapper:** `gradle-8.14.3-all.zip` (cached locally in `$env:USERPROFILE\.gradle\wrapper\dists`)
- **SDK Levels:** `minSdkVersion 24`, `compileSdkVersion 36`, `targetSdkVersion 36`

### 8.2 Verified Rebuild Commands (Never Reinitialize Capacitor!)
```powershell
# 1. Build frontend using .env.android (LAN API URL):
npx.cmd vite build --mode android

# 2. Sync fresh dist/ and capacitor.config.ts into existing android/:
npx.cmd cap sync android

# 3. Build debug APK via Gradle wrapper:
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
Set-Location android
.\gradlew.bat assembleDebug --no-daemon
Set-Location ..

# 4. Copy to release/ with a UNIQUE timestamped/versioned name (never overwrite legacy APKs!):
$ts = Get-Date -Format "yyyyMMdd_HHmm"
Copy-Item "android\app\build\outputs\apk\debug\app-debug.apk" "release\Laghari-Communication-QA-$ts.apk"
```

### 8.3 Verify Embedded API URL Inside the APK (Prevent Shipping `localhost:4010`!)
```powershell
$apk = (Get-Item "android\app\build\outputs\apk\debug\app-debug.apk").FullName
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead($apk)
try {
  foreach ($e in ($zip.Entries | Where-Object { $_.FullName -like "assets/public/assets/*.js" })) {
    $sr = New-Object System.IO.StreamReader($e.Open()); $txt = $sr.ReadToEnd(); $sr.Close()
    if ($txt.Contains("localhost:4010")) { Write-Host "FAIL: localhost:4010 found in $($e.FullName)" }
    if ($txt.Contains("192.168.18.253:4010/api/v1")) { Write-Host "PASS: LAN URL found in $($e.FullName)" }
  }
} finally { $zip.Dispose() }
```
*Agar `localhost:4010` mil jaye, toh iska matlab aapne `--mode android` ke baghair build chala diya — dobara Step 1 se run karein.*

### 8.4 Build Types Comparison
| Build Type | Command / Env | `VITE_API_BASE_URL` | Use Case |
|---|---|---|---|
| Browser Frontend Build | `npm.cmd run build` (uses `.env`) | `http://localhost:4010/api/v1` | PC web browser only |
| Android LAN Testing APK | `npx.cmd vite build --mode android` (`.env.android`) | `http://<PC_LAN_IP>:4010/api/v1` | Physical phone on same Wi-Fi |
| Android Emulator Testing Build | `.env.android` set to `10.0.2.2` | `http://10.0.2.2:4010/api/v1` | Android Studio Emulator on same PC |
| Signed Production APK / AAB | HTTPS env + `allowMixedContent: false` + `signingConfigs.release` + `assembleRelease`/`bundleRelease` | `https://<YOUR_PROD_DOMAIN>/api/v1` | Real business / Play Store release |

---

## 9. Troubleshooting Playbook

| Symptom | Likely Causes | Diagnostic Command | Safe Fix |
|---|---|---|---|
| **Backend not starting** | Missing/invalid `backend/.env`, bad `JWT_SECRET`, stale build, DB down | `Set-Location backend; npm.cmd run build; node dist/server.js` | Check Joi env validation message; ensure `backend/.env` keys exist; rebuild `tsc` |
| **PostgreSQL connection failure** | `postgresql-x64-19` stopped or wrong `DATABASE_URL` port/creds | `Get-Service postgresql-x64-19; Set-Location backend; npx.cmd prisma migrate status` | Start `postgresql-x64-19`; verify host/port `5432` and DB name `leghari_communication_db` |
| **Port 3000 or 4010 occupied** | Previous Vite/Node server still running | `Get-NetTCPConnection -LocalPort 3000,4010 -State Listen` | Check owning PID with `Get-Process -Id <PID>`, stop stale Node process only |
| **Incorrect username/password** | Wrong casing/typo or password changed | Check Users screen as `SUPER_ADMIN` | Use username or email; `SUPER_ADMIN` can reset password via Users screen |
| **Inactive user / role restriction (`403`)** | `status != ACTIVE`, cross-branch request, `SALES` opening Management route | Check browser DevTools Network response JSON (`code`) | Reactivate user or assign proper branch/role via `SUPER_ADMIN` |
| **Mobile cannot reach LAN API** | Different Wi-Fi, router AP isolation, backend down, wrong IP | Open `http://<PC_IP>:4010/api/v1/health` in phone Chrome | Join same Wi-Fi; turn off hotspot/AP isolation; verify backend listens on `::` port `4010` |
| **Windows Firewall blocking traffic** | No inbound rule for TCP `4010` (or network set to Public) | `Get-NetFirewallPortFilter -Protocol TCP \| Where LocalPort -eq 4010` | Add Private-profile inbound TCP `4010` rule (Section 7.2) |
| **Mixed-content / CORS errors** | `allowMixedContent: false` with HTTP LAN API, or origin missing from `CORS_ORIGIN` | Check Chrome DevTools / `chrome://inspect` WebView console | Confirm `allowMixedContent: true` in QA build and `capacitor://localhost,http://localhost,https://localhost` in `CORS_ORIGIN` |
| **APK installation failure** | Older APK signed with different key, low storage, unknown-sources blocked | Check exact Android prompt message | Uninstall old QA build first; enable Install unknown apps; free space |
| **Old APK or stale frontend assets** | Installed Dec 8–19 APK, or forgot `vite build --mode android` / `cap sync android` | Run in-APK URL & filename check (Section 8.3) | Rebuild with Section 8.2 and copy to new filename |
| **Android build / Gradle failure** | Missing `android/local.properties`, SDK mismatch, JDK issue | `java -version; Get-Content android\local.properties` | Ensure JDK 21 on `PATH` and `sdk.dir=C:/Users/u ser/AppData/Local/Android/Sdk` |
| **PC LAN IP address changed** | Router DHCP lease renewed | `Get-NetIPAddress -AddressFamily IPv4` | Update `.env.android`, `network_security_config.xml`, `backend/.env` `CORS_ORIGIN`, rebuild APK |
| **Empty dashboards or reports** | Wrong branch filter (`ALL` vs branch), narrow date range (`TODAY`), expired session (`401`) | Inspect `/api/v1/reports/center` status in DevTools Network | Clear filters / pick All Dates; re-login if `401` |
| **Incorrect balances** | Pending handover not accepted, missing `OPENING_BALANCE` row, comparing face value vs cost basis | Check Account Detail → Ledger & Balance Sheet notes | Do **NOT** edit SQL; inspect canonical ledger entries & documented exceptions |
| **Failed transaction / duplicate posting** | Network drop mid-request or double-tap | Check Invoice/MS/EL History & PostgreSQL read-only before retrying | Never blindly repost; check existing reference/idempotency key first |
| **App crash or blank screen** | Runtime JS error, stale bundle, unhandled API shape | Open DevTools Console (Web) or `chrome://inspect` via USB debugging (Android) | Capture exact stack trace + route + user role before fixing |

### Collecting Logs & Screenshots Safely (No Secrets!)
- **Web:** Chrome DevTools → Console & Network tab (export error JSON/screenshot, blur `Authorization: Bearer ...` headers and cookies!).
- **Android WebView:** Enable USB Debugging → connect phone → open `chrome://inspect` on PC Chrome → Inspect `Laghari Communication` WebView.
- **Backend:** Copy terminal output (remove any `.env` lines, passwords, or JWT tokens).
- **Never** share `backend/.env`, full `DATABASE_URL`, `JWT_SECRET`, `GEMINI_API_KEY`, or raw `Authorization` headers in tickets or screenshots.

---

## 10. Production Readiness Checklist

**Do NOT deploy or declare production-ready until EVERY item below is checked `PASS`:**

- [ ] **Physical Android device QA passed** (all `MOB-01` through `MOB-12` checks on real target phones).
- [ ] **Full manual Web QA passed** across Super Admin, Admin, and Sales portals (Section 5).
- [ ] **Production database initialized & backed up** — fresh backup verified via `pg_restore --list`.
- [ ] **Controlled QA-data decision completed** — separate clean production DB created (or approved controlled cutover; never blind `TRUNCATE` on live business records).
- [ ] **Opening balances & ledger postings verified** — every opening cash/bank/wallet/inventory/payable/receivable has its canonical opening ledger entry (zero `MISSING_OPENING_ENTRY` items like `TEST JazzCash Wallet`).
- [ ] **HTTPS backend deployed** with valid TLS certificate & reverse proxy (never expose plain HTTP port `4010` publicly).
- [ ] **Production API configuration set** — `VITE_API_BASE_URL=https://<prod-domain>/api/v1` and strict `CORS_ORIGIN` (no `*`, no dev IPs).
- [ ] **Development-only `allowMixedContent` disabled** — revert `capacitor.config.ts` `android.allowMixedContent` to `false`.
- [ ] **Production environment secrets managed securely** — strong unique `JWT_SECRET`, rotated DB password, `NODE_ENV=production`, `BOOTSTRAP_SUPER_ADMIN_TOKEN` removed/disabled after bootstrap, `GEMINI_API_KEY` restricted.
- [ ] **Android release signing configured** — keystore stored safely outside Git, `signingConfigs.release` added, signed `.apk`/`.aab` built & tested.
- [ ] **Security, RBAC, branch isolation & financial acceptance sign-off** completed by business owner + QA lead.
- [ ] **Final go-live approval** recorded below.

---

## 11. Progress Tracker & Handover

### 11.1 Overall QA Progress Checklist
- [x] Backend mock elimination & PostgreSQL integration (code complete)
- [x] Easy Load purchase discount & vendor return loss accounting reconciliation (`BS/TB diff = 0` on `2026-12-24`)
- [x] Final 3-item QA closure (BS FIFO package stock, `masterAccountId` UI/RBAC, MS Detail Request Reversal)
- [x] TypeScript checks & production builds (`BACKEND_TSC=0`, `BACKEND_BUILD=0`, `FRONTEND_TSC=0`, `FRONTEND_BUILD=0`)
- [x] Disposable-DB automated regression suites (`CLOSURE=0`, `BLOCKERS=0`)
- [x] Code pushed to `origin/main` (`812be25`)
- [x] Real-backend Android QA debug APK built & ZIP-verified (`Laghari-Communication-Real-Backend-QA.apk`)
- [ ] Full manual Web UI write-workflow QA (Section 5)
- [ ] Physical Android device QA (Section 7.4)
- [ ] Production environment & HTTPS deployment (Section 10)
- [ ] Final business sign-off

### 11.2 Module-Wise Progress Tracker
| Module | Auto / Build QA | Live Read QA | Manual UI Write QA | Android Phone QA |
|---|---|---|---|---|
| Auth, Users, Branches, Settings | PASS | PASS | PENDING | NOT TESTED |
| Inventory & FIFO / Devices | PASS | PASS | PENDING | NOT TESTED |
| Purchases & Suppliers | PASS | PASS | PENDING (credit/pay verified earlier) | NOT TESTED |
| POS, Sales, Returns & Void Queue | PASS | PASS | PENDING | NOT TESTED |
| Money Services & Reversal Queue | PASS | PASS | PENDING | NOT TESTED |
| Easy Load (Float, Vendors, Packages, Returns) | PASS | PASS | PENDING (pkg sale verified earlier) | NOT TESTED |
| Accounts, Transfers & Shared Allocations | PASS | PASS | PENDING | NOT TESTED |
| Shifts, Handovers & Settlements | PASS | PASS | PENDING | NOT TESTED |
| Expenses | PASS | PASS | PENDING | NOT TESTED |
| Reporting Center & Financial Statements | PASS | PASS (`diff: 0`) | PENDING | NOT TESTED |

### 11.3 Defect Log Template
| Defect ID | Date | Module / Screen | Role / Platform | Severity | Steps to Reproduce | Expected | Actual | Evidence / Screenshot | Status |
|---|---|---|---|---|---|---|---|---|---|
| `DEF-001` | | | Web / Android | Blocker / High / Med / Low | | | | | Open / Fixed / Retest / Closed |

### 11.4 Retest Log Template
| Defect ID | Retest Date | Build / Commit | Tester | Result (`PASS`/`FAIL`) | Notes |
|---|---|---|---|---|---|
| `DEF-001` | | | | | |

### 11.5 Final Sign-Off Checklist
- [ ] Zero Open `Blocker` or `High` defects.
- [ ] Balance Sheet & Trial Balance reconciled (`diff = 0`) after final acceptance run.
- [ ] Backup verified and stored safely off-repo.
- [ ] QA Owner Sign-off: `____________________` Date: `__________`
- [ ] Business Owner Sign-off: `____________________` Date: `__________`

### 11.6 Last Verified Project State & Immediate Next Action
- **Last Git Push:** Commit `812be25` on `origin/main` (`2026-12-24`).
- **Running Environment When Handed Over:** Backend on `:4010`, Vite dev on `:3000`, PostgreSQL `postgresql-x64-19` on `:5432`, DB `leghari_communication_db`.
- **Latest APK:** `release/Laghari-Communication-Real-Backend-QA.apk` (`6.3 MB`, `http://192.168.18.253:4010/api/v1`).
- **Immediate Next Action When Returning:**
  1. Follow **START HERE** (top of this file).
  2. Add the Windows Firewall Private inbound rule for TCP `4010` (Section 7.2).
  3. Install `release/Laghari-Communication-Real-Backend-QA.apk` on a physical Android phone connected to the same Wi-Fi, verify `http://192.168.18.253:4010/api/v1/health`, and execute **MOB-01 → MOB-12** plus the manual **Section 5** QA checklist.
