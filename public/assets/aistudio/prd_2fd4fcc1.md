# Laghari Communication Management System — Product Requirements Document (PRD)

**Version:** 1.0  
**Status:** Pre-Backend / Frontend Integrity Baseline  
**Product:** Laghari Communication Management System  
**Primary Business Type:** Multi-branch telecom/mobile shop management  
**Primary Currency:** PKR (configurable later)  

---

## 1. Purpose

Laghari Communication Management System is a multi-branch retail, telecom-services, inventory, cash-custody, supplier, and reporting platform for a mobile/telecom business. The system must support day-to-day shop operations while keeping stock, cash, digital accounts, supplier balances, shifts, sales, money services, expenses, and management reporting traceable and reconcilable.

The product must prioritize:

- Correct financial and stock calculations.
- Branch isolation with Super Admin cross-branch visibility.
- Strong role-based access.
- Actual-user attribution for every material action.
- Movement/ledger-based accounting instead of direct balance edits.
- Reversal/correction workflows instead of destructive deletion.
- Mobile-first operational UX.
- Canonical reporting based on posted source transactions.
- A clean orange/white/neutral design system.

---

## 2. Documentation Source-of-Truth Order

When implementation details conflict, use this order:

1. `formula-and-calculation.md` for financial formulas, dashboard KPIs, reconciliation, and report calculations.
2. `prd.md` for product scope, business rules, roles, workflows, and expected behavior.
3. `trd.md` for technical architecture, data contracts, service boundaries, and integration requirements.
4. `agent.md` for AI implementation discipline and task rules.
5. `skills.md` for engineering workflow, verification, testing, and quality gates.

No implementation may silently invent or change a business formula. Any new formula must first be added to `formula-and-calculation.md`.

---

## 3. Current Project State

The current exported frontend is a **React + React DOM + Vite + TypeScript** application designed as a phone-first mobile-width interface. It is not currently a React Native/Expo application.

The existing frontend contains broad functional coverage and mock service logic for most planned modules. Before backend integration, the frontend must pass the integrity and calculation requirements defined in this documentation package.

### Current phase

**Frontend Integrity & Calculation Freeze**

### Not allowed yet

- Do not start production backend integration before financial and workflow integrity tests pass.
- Do not migrate the entire UI platform during an unrelated repair batch.
- Do not replace canonical formulas with screen-specific math.

---

## 4. Product Goals

### 4.1 Operational goals

The system must allow authorized users to:

- Run branch sales/POS.
- Perform customer money-service transactions.
- Perform Easy Load transactions.
- Manage shop inventory, IMEI devices, stock movements, physical counts, and transfers.
- Manage suppliers, purchases, supplier payments, purchase returns, and supplier balances.
- Manage payment/custody accounts.
- Open and close shifts/counters.
- Record approved operating expenses.
- Track user cash custody and settlements.
- Review transactions, requests, reversals, and audit history.
- View role/branch-scoped dashboards and reports.

### 4.2 Management goals

Management must be able to:

- See branch and company performance.
- Reconcile physical cash and digital account balances.
- Identify stock, cash, supplier, and transaction discrepancies.
- Review exceptions and reversals.
- Trace who performed each action.
- Compare branches without mixing branch ledgers.

### 4.3 Accounting integrity goals

The system must clearly distinguish:

- Sales revenue.
- Sales tax liability.
- Cost of goods sold (COGS).
- Gross profit.
- Money-service principal.
- Money-service fee income.
- Easy Load face value.
- Easy Load service fee income.
- Provider commission income.
- Operating expenses.
- Supplier payable/advance.
- Internal account transfers.
- User settlements/custody transfers.

Internal transfers and custody settlements are never income or expense.

---

## 5. User Roles and Portal Model

The system has three primary roles.

### 5.1 Super Admin

Scope: company-wide / all branches.

Super Admin can:

- View all branches and cross-branch analytics.
- Create/manage branches.
- Create/manage Admin and Sales users.
- Access all normal management modules.
- Configure global/business settings.
- Review audit and reversal activity.
- Review branch comparison and global overview.

Protected Super Admin access must not be modifiable by a normal Admin.

### 5.2 Admin

Scope: one assigned branch.

Admin can perform normal branch-management operations but cannot:

- Create/manage/edit/deactivate/delete Super Admin accounts.
- Create/manage/change role/permissions of another Admin unless explicitly granted by future policy.
- Switch to unauthorized branches.
- Access Super Admin-only enterprise controls.

Admin can manage Sales users within the assigned branch.

### 5.3 Sales

Scope: one assigned branch and own authorized work/custody.

Sales users use a focused operational portal for:

- POS.
- Money Services.
- AI receipt scan/review.
- Easy Load.
- Shift.
- My Balance/Custody.
- Settlement.
- Authorized expenses.
- History.
- My Reports.
- My Profile / My Activity.

Sales users must never receive management administration simply by direct routing.

---

## 6. Authentication and Access Rules

### 6.1 Central login

Login must support:

- Super Admin.
- Admin.
- Sales Staff.

Admin and Sales require an authorized assigned branch. Super Admin uses company/all-branch scope.

### 6.2 Single source of truth

User Management and Authentication must use the same canonical user/account source.

Creating, deactivating, restricting, resetting credentials, or changing permissions must affect actual login behavior.

### 6.3 Session rules

- Remember Me must be honored accurately.
- Non-remembered sessions must not be restored as persistent sessions after a full restart.
- Role and branch authorization must be checked on every protected route.
- Frontend hiding is not authorization; backend must later enforce all rules server-side.

---

## 7. Branch Model

Each operational transaction belongs to a branch unless explicitly company-global.

Branch-scoped entities include, as applicable:

- Users.
- Counters.
- Shifts.
- Stock.
- Purchases.
- Sales.
- Payment accounts.
- Expenses.
- Money Services.
- Easy Load.
- Suppliers/ledger scope.
- Settlements/custody.

Super Admin may aggregate authorized branches. Admin and Sales must not read or post into another branch.

---

## 8. Core Modules

### 8.1 Dashboard

Dashboard must be derived from canonical posted data, not hard-coded placeholders.

Management dashboard should include, where relevant:

- Today net sales.
- Today collected amount.
- Today gross profit.
- Money-service fee income.
- Easy Load fee/provider commission.
- Today operating expenses.
- Expected cash.
- Payment account balances.
- Inventory value.
- Low/out-of-stock alerts.
- Supplier payable.
- Active shifts.
- Pending settlements/reversals/approvals.
- Today activity counters.

All KPI definitions are controlled by `formula-and-calculation.md`.

### 8.2 Branches

Super Admin only.

Must support:

- Create branch.
- Edit allowed branch metadata.
- Activate/deactivate branch.
- Branch-specific reporting.
- Cross-branch comparison.

Posted historical transactions must remain associated with their original branch.

### 8.3 Users and Permissions

Must support:

- User creation.
- Role assignment.
- Branch assignment.
- Active/restricted/inactive state.
- Credential reset/change workflow.
- Granular permissions.
- User activity history.

Protected roles must be enforced.

### 8.4 Counters

Must support counter/register master records by branch.

A shift may be linked to a counter where required.

### 8.5 Shift Management

Shift lifecycle:

1. Start shift.
2. Capture opening physical/digital balances where applicable.
3. Operate authorized transactions.
4. Close shift.
5. Enter physical/actual closing values.
6. Calculate expected vs actual.
7. Record variance and reason when outside tolerance.
8. Submit/review according to permissions.

A transaction requiring an active shift must verify:

- Shift is ACTIVE.
- Shift belongs to the logged-in user.
- Shift belongs to the current branch.
- Counter/assignment is valid where required.

### 8.6 Payment Accounts

Account types may include:

- PHYSICAL_CASH.
- JAZZCASH.
- EASYPAISA.
- BANK.
- ONLINE_ACCOUNT.
- LOAD_WALLET.
- OTHER.

All posted balance changes must create ledger movements.

Direct silent balance editing is prohibited.

A negative balance must never be silently clamped to zero. The posting must fail unless the account type explicitly allows controlled negative balances.

### 8.7 Internal Transfers

Transfers between business-owned accounts are custody/asset movements.

They are not:

- Revenue.
- Expense.
- Profit.

Transfer must post equal opposite entries to source and destination accounts.

### 8.8 Money Services

Customer-facing services include:

- Send Money.
- Cash Out.
- Other configured service.

Each transaction must retain:

- Branch.
- User.
- Shift.
- Provider/service type.
- Principal.
- Fee rule snapshot.
- Fee amount.
- Customer collection/payout.
- Source/destination accounts.
- Provider/reference.
- Timestamp.
- Status.
- Reversal linkage if applicable.

Duplicate provider/reference checks must be applied where reference uniqueness is expected.

### 8.9 AI Receipt Scanner

Scanner flow:

1. Capture/select receipt image.
2. Extract candidate fields.
3. Show confidence and duplicate checks.
4. Create draft only.
5. Human reviews/corrects.
6. Draft enters the same canonical Money Service calculation/review/posting flow.

AI extraction must never auto-post financial transactions.

Production Gemini/API credentials must live on the backend, never in browser/mobile client code.

### 8.10 Easy Load

Must support:

- Provider/load accounts.
- Customer number/network detection where available.
- Face value.
- Customer charge.
- Service fee.
- Provider commission.
- Collection account.
- Load wallet account.
- Provider reference.
- Reversal handling.

The system must prevent impossible reversals when the receiving/collection account does not have sufficient reversible balance.

### 8.11 Expenses

Expense Management records genuine operating expenses.

Examples:

- Electricity.
- Rent.
- Internet.
- Transport.
- Other configured operating categories.

Inventory purchases are not operating expenses.

Expense must retain:

- Branch.
- Category.
- Date/time.
- Amount.
- Payment account/method.
- Description/reference.
- Entered By.
- Approval where configured.
- Attachment where applicable.

### 8.12 Inventory

Inventory is movement-based.

No direct stock quantity editing.

Product types include:

- ACCESSORY.
- NEW_PHONE.
- USED_PHONE.
- OTHER.

Must support:

- Product/category/brand/unit masters.
- Opening stock.
- Purchase stock in.
- POS stock out.
- Customer return stock in.
- Supplier return stock out.
- Branch transfer out/in.
- Damage/loss.
- Controlled adjustment.
- Physical count/reconciliation.
- Low/out-of-stock alerts.

### 8.13 IMEI / Serialized Devices

Tracked devices must retain:

- IMEI1.
- IMEI2 where applicable.
- Serial number where applicable.
- Product.
- Branch.
- Purchase source.
- Exact acquisition cost.
- Condition/grade where relevant.
- Current lifecycle status.
- Movement/history.

IMEI must be unique according to the applicable field constraints.

Device lifecycle statuses must distinguish meaningful states such as AVAILABLE, SOLD, IN_TRANSIT, RETURNED_TO_SUPPLIER, DAMAGED, LOST, etc. A supplier return must not be mislabeled as LOST.

### 8.14 Physical Count

Physical count must reconcile both:

- Quantity differences.
- Exact serialized/IMEI differences.

For serialized stock, approval must update exact device lifecycle/status, not only quantity movements.

### 8.15 Branch Stock Transfer

Lifecycle:

1. Create transfer.
2. Validate stock/device availability at source.
3. Dispatch.
4. Mark IN_TRANSIT.
5. Receive at destination.
6. Confirm exact quantities/IMEIs actually dispatched.
7. Post destination stock only upon receipt.
8. Record discrepancies/variance.

### 8.16 Suppliers

Supplier master must support:

- Supplier identity/contact.
- Status.
- Branch/global scope as approved.
- Statement/ledger access.

### 8.17 Purchases

Purchase payment modes:

- CASH.
- ONLINE.
- CREDIT.
- PARTIAL.

Purchase posting must coordinate:

- Purchase record.
- Stock movement.
- Device creation where applicable.
- Exact cost snapshot.
- Account payment movement.
- Supplier ledger outstanding.

### 8.18 Supplier Ledger

Supplier ledger tracks payable/advance per relevant branch scope.

Controlled sources:

- Opening balance.
- Credit purchase.
- Supplier payment.
- Purchase return/credit.
- Approved adjustment.

No unrestricted manual rewriting of historical balances.

### 8.19 Purchase Return

Return must support:

- Return to supplier stock movement.
- Exact serialized device return.
- Supplier credit/payable reduction.
- Immediate refund where valid.

Accounting behavior must depend on the original purchase payment composition and returned value. It must not blindly post a cash refund while leaving supplier payable incorrect.

### 8.20 POS / Sales

Must support:

- Product search/category browsing.
- Branch stock validation.
- Exact IMEI selection.
- Cart.
- Customer/walk-in.
- Line discount where supported.
- Invoice discount.
- Tax.
- Cash/card/online/account payment.
- Split payment.
- Tendered amount/change.
- Invoice/receipt.
- Stock deduction only on successful posting.
- Historical cost snapshot.
- Tax liability snapshot.

Backend posting must eventually be transactional/atomic.

### 8.21 Customers

Must support:

- Customer directory.
- Contact/profile details.
- Purchase history.
- Return/refund history.

### 8.22 Sales Returns

Returns must reference the **invoice line ID**, not only product ID.

This is required because the same product can appear multiple times with different:

- Price.
- Discount.
- Tax.
- IMEI.
- Cost basis.

Return must calculate proportional net sale, tax, COGS, refund, and stock/device restoration from the exact original line snapshot.

### 8.23 Sales Reversal

Reversal is different from a legitimate customer return.

Required workflow:

1. Request reversal.
2. Record requester and reason.
3. Authorized independent review/approval where policy requires.
4. Execute inverse postings.
5. Link reversal to original transaction.

A reversal must account for any quantities/amounts already returned/refunded to prevent double stock restoration or double refund.

### 8.24 My Cash Balance / Custody

Per-user custody must represent the user's actual responsibility, not simply the full shared account balance.

May include:

- Opening/carry.
- Cash collections.
- Cash payouts/refunds.
- Petty/approved cash-in where applicable.
- Settlement out.
- Expected cash.
- Physical count.
- Variance.
- Closing/carry-forward.

### 8.25 Account Settlement

Settlement is a custody transfer from one user/account holder to another authorized management receiver.

Required states should include at minimum:

- SUBMITTED.
- PARTIALLY_ACCEPTED where supported.
- ACCEPTED.
- RETURNED.
- REJECTED.

Must preserve:

- Submitted Amount.
- Accepted Amount.
- Returned/remaining amount where relevant.
- Sender.
- Receiver/reviewer.
- Source custody account.
- Destination authorized physical safe/vault account.
- Timestamps.
- Notes/reasons.

Rules:

- No self-approval where policy requires separation.
- Never route physical settlement into a digital account such as JazzCash.
- Settlement is not income or expense.

### 8.26 Reporting Center

Reports must be read-only analytics/history derived from canonical posted records.

Expected report families include:

- Sales.
- Product sales.
- Payments/account movements.
- Money Services.
- Easy Load.
- Expenses.
- Inventory/valuation/movement.
- Purchases.
- Supplier ledger/outstanding.
- Shifts/cash reconciliation.
- Daily Business Summary.
- Daily Reconciliation.
- Branch Comparison.
- Control/audit/reversal reports.

Reports must support authorized filters and export abstraction.

### 8.27 Settings

Settings may include:

- Business profile/branding.
- Branch configuration.
- Categories/brands/units.
- Payment accounts/providers.
- Fee rules.
- Expense categories.
- Tax configuration.
- Discount/tolerance rules.
- Approval thresholds.

Historical posted transactions must retain calculation snapshots so later settings changes do not rewrite history.

---

## 9. UI/UX Requirements

### 9.1 General direction

- Mobile-first.
- Professional business/finance application.
- Orange + white + neutral palette.
- Minimal, consistent Lucide icon system.
- No random rainbow module colors.
- Semantic green/amber/red only for real status meaning.

### 9.2 Branding

Business logo is configuration-driven.

Use contain-style rendering and preserve aspect ratio/transparency.

Do not force crop.

Provider credit text:

**Powered by iSysware Software Solutions**

### 9.3 Operational header

Operational screens should not repeatedly show a distracting business logo if the current design uses a clean text header/avatar approach.

### 9.4 Navigation

Management bottom navigation:

1. Home
2. Sales
3. Money
4. Inventory
5. Reports

Sales bottom navigation:

1. Home
2. POS
3. Money
4. Scan
5. History

Less-frequent functions belong in the profile/navigation drawer.

### 9.5 Profile drawer

- Clean account/profile header.
- Avatar/initials.
- My Profile and My Activity are real routes.
- Security & PIN is not a user-facing drawer item.
- Role-based grouped navigation.
- Enterprise Control visible only to Super Admin.

---

## 10. Audit and Data Integrity Rules

Every material transaction must preserve actual actor attribution, including as applicable:

- Created By.
- Posted By.
- Collected By.
- Entered By.
- Approved By.
- Reversed By.
- Received By.

Posted financial/stock records must not be hard-deleted.

Corrections use:

- Reversal.
- Return.
- Controlled adjustment.
- Approved reconciliation.

Each correction must preserve original transaction history.

---

## 11. Frontend Integrity Repair Requirements Before Backend

The current frontend must not be frozen until these audited issues are resolved:

1. Auth/User/Permissions use one source of truth.
2. Remember Me works correctly.
3. Settlement receiving account is valid physical safe/vault, not JazzCash.
4. Partial/accepted/returned settlement logic exists as required.
5. Self-approval is blocked where required.
6. Dashboard and Global Overview remove hard-coded KPI placeholders.
7. Supplier payment ledger running balance is correct.
8. Supplier ledger is branch-safe.
9. Purchase return/refund accounting reconciles payable and cash/bank correctly.
10. Supplier-return IMEI state is distinct from LOST.
11. Non-IMEI inventory valuation/COGS uses canonical historical cost method.
12. Multi-IMEI sale COGS sums exact device costs.
13. Physical count reconciles exact serialized devices.
14. Branch transfer validates exact dispatched/received devices.
15. Required shift ownership/branch/counter checks are enforced.
16. POS overpayment is blocked.
17. Invoice discount/tax policy is explicitly defined and implemented.
18. Sales returns are invoice-line based.
19. Reversal requires proper approval and respects prior partial returns.
20. Easy Load reversal validates available reversible balance.
21. Today metrics actually filter by selected day/date range.
22. Daily Reconciliation is rebuilt from independent opening, movement, and actual data.
23. Purchase refund cash-flow sign is correct.
24. Product sales report reconciles returns and invoice-level discount allocation.
25. Branch comparison uses real cash variance.
26. Negative account balance is not silently clamped.
27. Opening ledger balances reconcile with account opening balances.
28. Per-user custody does not expose unrelated shared account balances.
29. Production AI keys remain backend-only.
30. Audit & Reversals and remaining placeholder flows are completed before frontend freeze.

---

## 12. Product Acceptance Gate Before Backend

Frontend is ready for backend contract freeze only when:

- All critical workflows have deterministic tests.
- All dashboard/report calculations reconcile to source transactions.
- No financial KPI is hard-coded.
- No critical route is a placeholder.
- Role and branch scopes are verified.
- All reversals/returns produce correct inverse effects.
- Inventory quantity and valuation reconcile.
- Supplier balance reconciles.
- Payment-account balances reconcile.
- Shift/cash reconciliation independently detects variance.
- Build/type-check passes.

---

## 13. Backend Phase (After Frontend Freeze)

Target backend:

- Node.js.
- Express.js.
- TypeScript.
- PostgreSQL.

Backend must become authoritative for:

- Authentication.
- Authorization/RBAC.
- Branch scope.
- Financial posting.
- Stock posting.
- Idempotency.
- Database transactions.
- Audit logging.
- AI integration secrets.
- Reporting query source.

Mock services will be replaced incrementally by API repositories/services without changing approved business formulas.

---

## 14. Out of Scope Until Separately Approved

Do not silently add:

- Public signup.
- Social login.
- Cryptocurrency.
- Uncontrolled negative balances.
- Direct stock quantity edits.
- Direct supplier balance edits.
- Automatic AI financial posting.
- Unapproved accounting modules.
- Platform migration during unrelated bug-fix work.

Any new business module or formula requires explicit scope approval and documentation update first.
