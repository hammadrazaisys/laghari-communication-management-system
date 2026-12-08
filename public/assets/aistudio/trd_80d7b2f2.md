# Laghari Communication Management System — Technical Requirements Document (TRD)

**Version:** 1.0  
**Status:** Pre-Backend / Frontend Integrity Baseline  

---

## 1. Purpose

This document defines the technical architecture, engineering constraints, service boundaries, data integrity rules, and backend migration path for Laghari Communication Management System.

Business behavior is defined in `prd.md`. Financial/reporting formulas are authoritative in `formula-and-calculation.md`.

---

## 2. Current Audited Frontend Architecture

The current exported codebase is:

- React 19.
- React DOM.
- TypeScript.
- Vite.
- Tailwind CSS.
- Lucide React.
- Mock/in-memory service layer.
- Browser/hash-based routing.
- Mobile-width app frame for phone-first experience.

It is **not currently React Native/Expo**.

### Platform rule for current repair phase

Do not perform an uncontrolled framework migration while repairing financial/business logic.

First:

1. Repair integrity defects.
2. Add deterministic tests.
3. Freeze approved business contracts.

Then a separate approved decision may either:

- keep the application as responsive web/PWA, or
- port the UI shell to React Native + Expo while preserving domain services/contracts.

---

## 3. Target Production Architecture

### 3.1 Frontend

Current implementation: React/Vite web application.

Potential later mobile-native target if approved:

- React Native.
- Expo.
- Expo Router.
- NativeWind / React Native-compatible UI primitives.
- Lucide React Native.

### 3.2 Backend

- Node.js.
- Express.js.
- TypeScript.
- REST API.
- PostgreSQL.

### 3.3 Supporting infrastructure

As needed:

- Object/file storage for attachments/receipts.
- Redis only if required for rate limits, caching, locking, or queues.
- Background worker/queue for AI extraction or other asynchronous server jobs if later needed.
- Centralized structured logging.

---

## 4. Core Architecture Principles

### 4.1 Canonical service ownership

Each domain must have one canonical calculation/posting path.

Examples:

- POS must use `salesCalculationService` + canonical sale posting.
- AI receipt scan must create Money Service Draft and reuse Money Service posting.
- Reports must read canonical posted records, never duplicate posting logic.

### 4.2 No screen-level financial formulas

Screens may display results but must not create alternative calculation logic.

Financial formulas belong in centralized domain utilities/services and must match `formula-and-calculation.md`.

### 4.3 Append-only posted history

Posted transactions are immutable business facts.

Corrections must create linked inverse/correction records.

### 4.4 Branch scope is mandatory

Every branch-scoped query and command must carry an explicit branch scope derived from the authenticated server session/authorization context, not blindly trusted from client input.

### 4.5 Actor attribution is mandatory

Every material command must retain the authenticated actor ID.

---

## 5. Frontend Project Structure Requirements

Recommended logical layers:

```text
src/
  app/                 # routes/screens
  components/          # reusable UI
  constants/           # routes, permissions, theme
  domain/ or services/ # business calculations/posting orchestration
  repositories/        # mock now, HTTP later
  store/               # auth/branch/app state
  types/               # shared domain types
  utils/               # pure helpers
  tests/               # unit/integration domain tests
```

The exact folder names may remain compatible with the current code, but domain logic must stay outside UI components.

---

## 6. Repository Abstraction

Current mock services should be refactored so screens depend on interfaces/contracts rather than hard-coded seed arrays.

Example:

```ts
interface UserRepository {
  getById(id: string): Promise<User | null>;
  findByUsername(username: string): Promise<User | null>;
  list(filter: UserFilter): Promise<User[]>;
  create(input: CreateUserInput): Promise<User>;
  update(id: string, input: UpdateUserInput): Promise<User>;
}
```

During frontend phase:

`MockUserRepository`

During backend phase:

`HttpUserRepository`

Authentication and User Management must use the same repository/source-of-truth contract.

---

## 7. Identity and Authorization Model

### 7.1 User fields

Minimum conceptual fields:

- id.
- displayName.
- username/email as applicable.
- role: SUPER_ADMIN | ADMIN | SALES.
- branchId nullable only where company-global role permits.
- status: ACTIVE | RESTRICTED | INACTIVE.
- loginEnabled.
- permission set.
- createdAt/updatedAt.
- createdBy/updatedBy.

### 7.2 Authorization

Backend middleware must enforce:

- authenticated user.
- active/login-enabled account.
- route capability.
- branch scope.
- protected-role rules.

Never trust role/branch supplied only by the frontend.

---

## 8. Session Requirements

Frontend session layer must distinguish:

- transient session.
- remembered persistent session.

Backend target should use secure token/session practices appropriate to final deployment.

Remember Me must not be cosmetic.

---

## 9. Branch Scope Rules

Every branch-scoped table/entity should include `branch_id` where appropriate.

Cross-branch aggregation is allowed only to authorized Super Admin/global reporting queries.

Supplier ledgers, account ledgers, inventory, shifts, sales, expenses, and settlements must not accidentally combine branch histories.

---

## 10. Money/Decimal Requirements

### 10.1 Storage

PostgreSQL monetary values should use exact decimal types such as:

```sql
NUMERIC(18,2)
```

or another approved precision.

Do not use floating-point database types for posted currency.

### 10.2 Frontend calculation

Use centralized decimal-safe helpers. Never rely on uncontrolled binary floating-point accumulation for posted totals.

### 10.3 Rounding

Default monetary rounding:

- 2 decimal places.
- deterministic half-up/approved rounding policy.
- round at documented calculation boundaries, not randomly in UI.

Exact rules are in `formula-and-calculation.md`.

---

## 11. Idempotency

Critical posting endpoints must support idempotency.

Applies to at least:

- POS sale posting.
- Money Service posting.
- Easy Load posting.
- Purchase posting.
- Supplier payment.
- Settlement acceptance.
- Reversal execution.
- Branch transfer dispatch/receive.

Client generates/request obtains an idempotency key or stable transaction UUID.

Server guarantees repeated submission does not duplicate financial or stock effects.

---

## 12. Database Transaction Boundaries

The following must be committed atomically in PostgreSQL.

### 12.1 POS

One transaction should coordinate:

- invoice.
- invoice lines.
- payments.
- payment-account ledger.
- stock movements.
- IMEI/device states.
- tax snapshots.
- COGS snapshots.
- audit event.

If any required step fails, rollback all.

### 12.2 Purchase

Coordinate:

- purchase header/lines.
- stock-in movements.
- serialized device creation.
- payment ledger.
- supplier ledger.
- audit.

### 12.3 Money Service / Easy Load

Coordinate all affected accounts, income snapshots, transaction record, and audit.

### 12.4 Settlement

Coordinate sender custody-out and receiver safe/vault cash-in plus settlement status transition.

---

## 13. Payment Account Model

Conceptual fields:

- id.
- branchId.
- name.
- accountType.
- providerType where applicable.
- openingBalance.
- currentBalance (optional cached aggregate; ledger remains authoritative).
- status.
- allowNegativeBalance default false.
- assignedUsers/roles where policy applies.

### Ledger entry fields

- id.
- accountId.
- branchId.
- transactionType.
- sourceType.
- sourceId.
- direction: DEBIT/CREDIT or MONEY_IN/MONEY_OUT according to chosen standard.
- amount.
- balanceAfter.
- actorUserId.
- timestamp.
- reversalOfId nullable.
- metadata/reference.

One sign convention must be used consistently.

---

## 14. Stock Architecture

### 14.1 Quantity source of truth

Stock is derived from posted stock movements.

Do not maintain user-editable quantity fields as authoritative stock.

### 14.2 Stock movement fields

- id.
- branchId.
- productId.
- movementType.
- quantity signed or direction+quantity.
- unitCostSnapshot.
- totalCostSnapshot.
- sourceType.
- sourceId.
- actorUserId.
- timestamp.
- reversal linkage.

### 14.3 Costing

Non-serialized products require an approved historical costing method. Default recommendation for this system is **moving weighted-average cost** unless explicitly changed in `formula-and-calculation.md`.

Serialized devices use exact unit acquisition cost per device.

---

## 15. Serialized Device Architecture

Device record conceptual fields:

- id.
- productId.
- branchId.
- imei1.
- imei2 nullable.
- serialNumber nullable.
- acquisitionCost.
- condition/grade.
- lifecycleStatus.
- currentStockLocation/branch.
- purchaseLineId/source.
- createdAt.

Device history records each transition.

Receive/transfer/return operations must validate exact device IDs against the previous lifecycle state.

---

## 16. Supplier Ledger Architecture

Supplier ledger must be append-only and branch-aware.

Each entry should include:

- supplierId.
- branchId.
- entryType.
- debitAmount.
- creditAmount.
- signed impact or standard debit/credit semantics.
- running balance calculated consistently.
- sourceId/sourceType.
- timestamp.
- actor.

Do not calculate a branch entry using a previous running balance from another branch.

---

## 17. Sale/Return/Reversal Architecture

### 17.1 Invoice line identity

Every invoice line has a stable unique ID.

Returns reference invoice line ID and, for serialized items, exact device IDs.

### 17.2 Historical snapshots

Preserve at posting:

- unit selling price.
- discount.
- taxable value.
- tax rate.
- tax amount.
- net sales value.
- unit/exact cost basis.
- COGS.

### 17.3 Reversal

A reversal posts inverse effects based on the remaining reversible portion after any prior returns/refunds.

---

## 18. Settlement Architecture

Settlement must never hard-code a destination account ID.

Destination must be selected/resolved from an authorized account of type PHYSICAL_CASH / MANAGEMENT_SAFE / VAULT according to configured policy.

Server validates:

- sender != reviewer where separation required.
- submitted amount <= sender available custody.
- accepted amount <= submitted amount.
- receiver account is authorized and active.
- branch relationship is allowed.

---

## 19. Dashboard Architecture

Dashboard is a query/read-model layer only.

It must not contain hard-coded business totals.

Each KPI must be assembled from canonical report/query services using the definitions in `formula-and-calculation.md`.

Preferred pattern:

```ts
DashboardService.getManagementDashboard({
  branchScope,
  dateRange,
  userScope
})
```

Response includes value + supporting metadata/drilldown target where useful.

---

## 20. Reporting Architecture

Reporting services are read-only.

They must not mutate transactions.

All reports should use:

- normalized date range.
- authorized branch scope.
- optional user/provider/category filters.
- canonical posted statuses.
- reversal/return handling.

### Exports

Export layer should receive already-calculated report data and metadata, not reimplement calculations.

---

## 21. Daily Reconciliation Architecture

Reconciliation must compare independent sources.

Correct conceptual model:

```text
Opening Balance
+ Posted Inflows
- Posted Outflows
= Expected Closing

Actual/Counted Closing
- Expected Closing
= Variance
```

Do not back-solve opening balance from the current balance and then compare the same current balance against itself.

For cash, actual closing must come from an actual physical count/declared close value when reconciliation is performed.

---

## 22. AI Scanner Architecture

Frontend responsibilities:

- camera/file input.
- upload.
- show extraction result/confidence.
- human edit/review.
- submit approved draft to canonical service.

Backend responsibilities:

- Gemini/provider API key.
- OCR/AI call.
- structured extraction.
- duplicate/reference analysis support.
- audit/logging.

No production AI secret in frontend environment variables.

---

## 23. REST API Contract Style

Recommended base:

```text
/api/v1/auth/*
/api/v1/branches/*
/api/v1/users/*
/api/v1/shifts/*
/api/v1/payment-accounts/*
/api/v1/money-services/*
/api/v1/easy-load/*
/api/v1/expenses/*
/api/v1/inventory/*
/api/v1/transfers/*
/api/v1/suppliers/*
/api/v1/purchases/*
/api/v1/sales/*
/api/v1/settlements/*
/api/v1/reports/*
/api/v1/settings/*
```

### Error format

Use one consistent API error envelope, e.g.:

```json
{
  "error": {
    "code": "INSUFFICIENT_ACCOUNT_BALANCE",
    "message": "Insufficient balance for this posting.",
    "fieldErrors": null,
    "requestId": "..."
  }
}
```

---

## 24. Validation Requirements

Validation must exist in both:

- frontend for UX.
- backend for authority/security.

Backend validation wins.

Examples:

- Positive monetary values.
- Required shift.
- Sufficient account balance.
- Sufficient stock.
- Valid IMEI state.
- Unique provider reference where required.
- Payment total rules.
- Branch ownership.
- Role/capability.

---

## 25. Audit Logging

Audit events should capture:

- actorUserId.
- role.
- branchId.
- action.
- entityType.
- entityId.
- before/after metadata where appropriate.
- reason.
- timestamp.
- request/session/device metadata where appropriate.

Sensitive credentials must never be written to audit logs.

---

## 26. Security Requirements

- Passwords hashed on backend using a modern approved password hashing method.
- No plaintext password persistence.
- Protected Super Admin rules.
- Server-side RBAC.
- Server-side branch scope.
- Input validation/sanitization.
- Rate limits on sensitive authentication endpoints.
- AI/API secrets backend-only.
- Secure file upload validation.
- No trust in frontend-calculated balances for posting authority.

---

## 27. Offline/Sync Readiness

Offline-first behavior is **not automatically enabled by this TRD** unless separately approved.

However IDs and posting APIs should be designed to remain sync-friendly:

- UUID primary/public IDs.
- idempotency keys.
- createdAt + server timestamps.
- immutable posted transactions.
- version/status fields where needed.

A future offline-first design must define conflict policy before implementation.

---

## 28. Testing Requirements

### 28.1 Unit tests

Required for pure calculations:

- Fee rules.
- Money Service calculations.
- Easy Load calculations.
- Purchase totals.
- Sales tax/discount totals.
- Sales returns.
- COGS.
- Supplier payable.
- Dashboard/report KPI formulas.
- Reconciliation.

### 28.2 Domain integration tests

Test complete mock posting flows:

- Sale posts stock + account + invoice correctly.
- Return inverses only eligible portion.
- Settlement moves custody to correct account.
- Purchase affects stock/supplier/account correctly.

### 28.3 Role/scope tests

Test:

- Sales cannot access Management.
- Admin cannot access Super Admin-only enterprise control.
- Branch A user cannot mutate Branch B data.

### 28.4 Regression tests

Every audited bug fixed must receive a regression test.

---

## 29. Frontend Freeze Gate

Do not begin API replacement until:

- all critical tests pass.
- TypeScript build passes.
- no placeholder critical routes remain.
- dashboard has no hard-coded business KPIs.
- report totals reconcile with transaction source records.
- financial formulas match `formula-and-calculation.md`.

---

## 30. Backend Integration Sequence

Recommended order:

1. Project/backend foundation.
2. PostgreSQL schema + migrations.
3. Auth/users/permissions/branches.
4. Settings/master data.
5. Shifts/counters/payment accounts.
6. Money Services.
7. Easy Load.
8. Expenses.
9. Inventory/IMEI.
10. Suppliers/purchases.
11. POS/customers/returns/reversals.
12. Settlements/custody.
13. Reporting/dashboard.
14. AI scanner backend.
15. End-to-end reconciliation and production hardening.

Replace mock repositories incrementally; do not rewrite approved UI/business behavior during backend integration.
