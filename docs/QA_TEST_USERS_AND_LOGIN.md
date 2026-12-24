# Laghari Communication — Temporary QA Test Users & Login Guide

> **Security Notice:** Actual plaintext passwords are **NOT** stored in this file or in Git. They are kept exclusively in your local Git-ignored `.env.qa.local` file at the project root (verified ignored by `.gitignore` rule `.env*`).
>
> **Scope:** Temporary QA reference only. See [COMPLETE_TESTING_AND_HANDOVER_GUIDE.md](./COMPLETE_TESTING_AND_HANDOVER_GUIDE.md) for full system startup, backup/recovery, APK testing, accounting checks, and production readiness checklists.

---

## 1. Temporary QA Test Accounts

Verified read-only against PostgreSQL (`leghari_communication_db`, `2026-12-24` — no password hashes queried or modified):

| Portal | Role | Username | Display Name | Assigned Branch | Status | Password Reference (`.env.qa.local`) |
|---|---|---|---|---|---|---|
| Sales (`#/sales/*`) | `SALES` | `ipsum cont` | `Example De` | `Placeholde` (`LCM-001`) | `ACTIVE` | `QA_SALES_PASSWORD` |
| Branch Admin (`#/management/*`) | `ADMIN` | `placeholde` | `Branch Admin` | `Placeholde` (`LCM-001`) | `ACTIVE` | `QA_ADMIN_PASSWORD` |
| Super Admin (`#/management/*`) | `SUPER_ADMIN` | `admin` | `Super Admin` | Global (`ALL` / unassigned) | `ACTIVE` | `QA_SUPER_ADMIN_PASSWORD` |

**Additional notes:**
- The Sales username `ipsum cont` contains a **literal space** between `ipsum` and `cont`. `authService.login` trims leading/trailing spaces and lowercases identifiers, so keep the internal space when logging in.
- An additional isolated verification account (`test_shift_snap_user`, display name `TEST Shift Snapshot User`, role `SALES`, branch `Placeholde`, status `ACTIVE`) also exists from earlier Shift Opening Balance QA. Its password is not recorded in `.env.qa.local`; leave it untouched during QA and review it during pre-production cleanup.
- The Branch Admin QA password stored under `QA_ADMIN_PASSWORD` is a **weak temporary testing password** — never reuse it in staging or production.

### How to View Your Local Passwords Safely (Local Machine Only)
Open `.env.qa.local` locally in VS Code (or inspect in a private terminal — never paste output into chats, tickets, or screenshots):
```powershell
Get-Content .env.qa.local
```

---

## 2. Login Instructions (Web & Android APK)

Both Web and Android authenticate against the **exact same PostgreSQL `User` table**.

### Prerequisites
1. PostgreSQL service (`postgresql-x64-19`) is `Running`.
2. Backend API is running on port `4010` and `http://localhost:4010/api/v1/health` returns `{"success":true,"status":"ok","db":"connected",...}`.
3. For **Android APK**, the phone is on the same Wi-Fi LAN (`192.168.18.x`), TCP `4010` Private inbound rule is open in Windows Firewall, and `http://192.168.18.253:4010/api/v1/health` responds in the phone's browser.

### Steps
1. Open the app:
   - **Web:** `http://localhost:3000`
   - **Android QA APK:** `Laghari Communication` (`release/Laghari-Communication-Real-Backend-QA.apk`)
2. Enter the exact **Username** from Section 1 (or the account's registered email, if configured).
3. Copy the matching **Password** from your local `.env.qa.local` file.
4. Click **Sign In**.
5. To switch portals/roles, **log out first** (do not overwrite local session storage manually).

*Agar login fail ho:* verify `INVALID_CREDENTIALS` (wrong username/space/password) vs `USER_INACTIVE` (account deactivated) vs `NETWORK_ERROR` (backend stopped / firewall blocking port `4010` on Android).

---

## 3. Portal Verification After Login

| Account | Expected Landing Route | Header / Identity Check | Management Route Access |
|---|---|---|---|
| `ipsum cont` (`SALES`) | `#/sales/home` | Name `Example De`, Branch `Placeholde` (`LCM-001`) | **Blocked** — redirects back to `#/sales/*` |
| `placeholde` (`ADMIN`) | `#/management/dashboard` | Name `Branch Admin`, Branch locked to `Placeholde` (`LCM-001`) | Allowed for own branch only |
| `admin` (`SUPER_ADMIN`) | `#/management/dashboard` | Name `Super Admin`, Branch selector allows `ALL` + any branch | Allowed globally across all branches |

---

## 4. Branch Permissions & RBAC Matrix

| Capability | `SALES` (`ipsum cont`) | `ADMIN` (`placeholde`) | `SUPER_ADMIN` (`admin`) |
|---|---|---|---|
| Cross-branch viewing / filtering (`ALL`) | ❌ `403` | ❌ `403` (locked to `LCM-001`) | ✅ Allowed |
| Manage branches (`POST`/`PATCH /branches`) | ❌ `403` | ❌ `403` | ✅ Allowed |
| Manage users (`GET`/`POST`/`PATCH /users`) | ❌ `403` | ✅ Branch `SALES` users only | ✅ All roles & branches |
| Reset user password (`POST /users/:id/reset-password`) | ❌ `403` | ❌ `403` | ✅ Allowed |
| Edit own `fullName` / `phone` (`PATCH /users/me/profile`) | ✅ Self only | ✅ Self only | ✅ Self only |
| Link/unlink `masterAccountId` on Payment Accounts | ❌ `403` | ❌ `403` | ✅ External accounts only |
| Cross-branch shared account allocation transfers | ❌ `403` | ❌ `403` | ✅ Allowed |
| Open/close own shift & submit partial cash handovers | ✅ Assigned accounts | N/A | N/A |
| Accept/reject cash handovers & closed-shift review | ❌ | ✅ Branch-scoped | ✅ Allowed |
| Submit Invoice Void / MS Reversal / EL Reversal request | ✅ Branch-scoped | ✅ Branch-scoped | ✅ Allowed |
| Approve/reject Void / MS Reversal / EL Reversal request | ❌ `403` | ✅ Peer only (cannot self-approve!) | ✅ Peer only (cannot self-approve!) |
| Reporting Center (`GET /api/v1/reports/center`) | ❌ `403` | ✅ Own branch only | ✅ Own branch or `ALL` |
| Operator-scoped `My Reports` | ✅ Own data | Uses Management reports | Uses Management reports |

---

## 5. Logout & Session Behavior

1. Click **Logout** in the profile/navigation menu.
2. Backend calls `POST /api/v1/auth/logout`, setting `Session.revokedAt` in PostgreSQL immediately (JWTs are invalidated server-side, not just cleared in the browser).
3. Browser/WebView clears stored session state and redirects to Login.
4. Sessions expire by default after `12h` (`JWT_EXPIRES_IN=12h`).
5. **Test check:** After logging out, pressing browser/Android **Back** or refreshing must NOT show protected data or succeed on authenticated API requests.

---

## 6. Quick Account-by-Account QA Checklists

### A. Sales (`ipsum cont` / `Example De`)
- [ ] Logs in and lands on `#/sales/home` with branch `Placeholde (LCM-001)`
- [ ] Blocked from opening `#/management/dashboard` and `/api/v1/reports/center`
- [ ] Opens Shift / views active shift opening snapshots (`#/sales/my-shift`)
- [ ] Checks `#/sales/my-balance` (Cash Till ledger vs Shift Opening Cash vs Expected Cash)
- [ ] Verifies POS (`#/sales/pos`) loads real branch stock & prices (no `Rs NaN` / blank screen)
- [ ] Tests Money Services detail → **Request Reversal** creates pending `REQUESTED` banner (duplicate blocked `409`)
- [ ] Tests Easy Load airtime auto-detect (`0300` → Jazz) & stock-backed package gross margin labels
- [ ] Submits partial cash handover (`#/sales/settlement`) and confirms pending reservation persists after refresh
- [ ] Updates own profile name (`my-profile`) and confirms persistence after refresh
- [ ] Logs out cleanly and confirms session revoked

### B. Branch Admin (`placeholde` / `Branch Admin`)
- [ ] Logs in and lands on `#/management/dashboard` locked to `Placeholde (LCM-001)`
- [ ] Cannot switch branch to `ALL` or access another branch
- [ ] Cannot edit `ADMIN`/`SUPER_ADMIN` accounts or reset passwords
- [ ] Cannot change `masterAccountId` on Payment Accounts (`Shared Master Account` field read-only/hidden)
- [ ] Inspects Inventory, Purchases & Suppliers (directory payable == supplier ledger closing balance)
- [ ] Inspects Payment Accounts (`TEST JazzCash Wallet` shows `MISSING_OPENING_ENTRY` warning accurately)
- [ ] Tests independent approval/rejection on Sales Void, Money Service Reversal, and Easy Load Reversal queues (cannot self-approve!)
- [ ] Reviews pending Cash Handover inbox & Closed-Shift Reconciliation records
- [ ] Checks Reporting Center (`#/management/reports`) Balance Sheet & Trial Balance reconciliation
- [ ] Logs out cleanly

### C. Super Admin (`admin` / `Super Admin`)
- [ ] Logs in and lands on `#/management/dashboard` with `ALL` branch selector enabled
- [ ] Switches between `ALL` and `Placeholde (LCM-001)` and confirms KPIs update accurately
- [ ] Views Branches, Users, Global Settings, and Password Reset controls
- [ ] Confirms `Shared Master Account (Optional)` dropdown appears for `SUPER_ADMIN` on external Payment Account types only (hidden on `PHYSICAL_CASH` / `LOAD_WALLET`)
- [ ] Approves/rejects a peer-submitted Void or Reversal request (cannot self-approve own request)
- [ ] Confirms Reporting Center Balance Sheet & Trial Balance reconcile (`diff = Rs 0` on verified baseline; known `TEST JazzCash Wallet` note disclosed on line `3010`)
- [ ] Logs out cleanly

---

## 7. Temporary Account Cleanup Before Production Go-Live

> **CRITICAL REMINDER:** All accounts listed above (plus `test_shift_snap_user`) are **temporary QA accounts**. Before launching real business operations:

1. **Create strong, named production accounts** (real owner Super Admin, named Branch Admins, named Sales cashiers) with strong unique passwords.
2. **Deactivate — do NOT hard-delete — temporary QA accounts** (`status: INACTIVE` via Users management) if any historical `AuditLog`, `Shift`, `Sale`, `Purchase`, `CashHandover`, `EasyLoadTransaction`, or `AccountLedgerEntry` row references their `userId`. Hard-deleting referenced users breaks audit attribution and referential integrity.
3. **Verify revocation:** Confirm inactive QA users receive `403 USER_INACTIVE` on login and any active sessions are revoked.
4. **Rotate/remove local QA file:** Delete `.env.qa.local` from developer/test machines once QA sign-off is complete.
5. **Re-check production DB state:** Follow Section 10 (*Production Readiness Checklist*) in [COMPLETE_TESTING_AND_HANDOVER_GUIDE.md](./COMPLETE_TESTING_AND_HANDOVER_GUIDE.md) before go-live.
