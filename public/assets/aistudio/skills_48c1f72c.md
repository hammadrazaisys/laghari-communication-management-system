# SKILLS.md — Engineering Workflow for Laghari Communication Management System

**Purpose:** Define the engineering skills, verification methods, and repeatable workflow AI Studio/Antigravity must use on this project.

---

## 1. Core Working Method

Use a documentation-first, test-driven-by-business-rules workflow.

For every batch:

```text
Read Docs
→ Inspect Existing Code
→ Trace Current Data Flow
→ Define Expected Invariants
→ Implement Small Batch
→ Add Deterministic Tests
→ Run Type Check
→ Run Build
→ Manually Verify Critical Flow
→ Report Result
→ Stop
```

---

## 2. Skill: Codebase Reconnaissance

Before editing a module:

- Find its screen(s).
- Find its domain/calculation service.
- Find its repository/mock source.
- Find its types.
- Find all reports/dashboard consumers.
- Find return/reversal consumers.
- Search for hard-coded account IDs, branch IDs, user lists, and KPI numbers.

Do not patch only the visible screen if the root cause is in a service.

---

## 3. Skill: Financial Invariant Testing

For every financial workflow, explicitly identify:

- What increases?
- What decreases?
- Is it income, liability, asset/custody movement, expense, or stock value?
- Which account/ledger changes?
- What should happen on reversal?
- What should happen on partial return?

Then test the exact before/after balances.

---

## 4. Skill: Golden Test Cases

Maintain deterministic “golden” examples based on `formula-and-calculation.md`.

At minimum maintain tests for:

### Money Services

- Send Money ADD_ON_TOP.
- Cash Out DEDUCT_FROM_PAYOUT.
- Fee 0.
- Percentage fee.
- Slab fee.
- Reversal.
- Duplicate reference.
- Insufficient source balance.

### Easy Load

- Face value + customer surcharge.
- Provider commission.
- Cash collection.
- Digital collection.
- Reversal with sufficient balance.
- Reversal with insufficient balance.
- Duplicate provider reference.

### POS

- One accessory cash sale.
- Tax-exclusive sale.
- Tax-inclusive sale.
- Line discount.
- Invoice discount according to approved tax policy.
- Split payment.
- Tender/change.
- Overpayment rejection.
- Two IMEIs with different acquisition costs.

### Returns/Reversals

- Full return.
- Partial quantity return.
- Exact invoice-line return.
- Exact IMEI return.
- Prior return then reversal.
- Reversal approval flow.

### Purchases/Suppliers

- Cash purchase.
- Credit purchase.
- Partial purchase.
- Supplier payment.
- Purchase return with supplier credit.
- Purchase return with immediate refund.
- Multi-branch same supplier isolation.

### Settlement

- Full acceptance.
- Partial acceptance.
- Reject.
- Return.
- Self-approval blocked.
- Destination physical safe validation.

### Reconciliation

- Perfect reconciliation.
- Positive variance.
- Negative variance.
- Purchase refund counted as cash-in.
- Internal transfer excluded from revenue/expense.

---

## 5. Skill: Cross-Module Reconciliation

Do not test modules in isolation only.

Examples:

### POS cross-check

Invoice net sales should reconcile to Sales Report.

Payments should reconcile to Payment Account Ledger.

Stock OUT should reconcile to Inventory Movement.

COGS should reconcile to Product/Profit reports.

Tax should reconcile to tax liability reporting.

### Purchase cross-check

Purchase quantity should reconcile to stock IN.

Paid portion should reconcile to payment account OUT.

Outstanding portion should reconcile to supplier payable.

### Settlement cross-check

Sender custody decrease must equal accepted amount.

Receiver safe increase must equal accepted amount.

Income/expense impact must remain zero.

---

## 6. Skill: Role and Branch Matrix Testing

For every new route/action, verify:

| Scenario | Expected |
|---|---|
| Super Admin, any branch | Allowed if capability exists |
| Admin, own branch | Allowed if normal management capability exists |
| Admin, other branch | Block |
| Admin, protected admin management | Block |
| Sales, own operational route | Allowed if capability exists |
| Sales, management route | Block |
| Inactive/restricted user | Block according to account state |

Test direct-route access, not only hidden navigation.

---

## 7. Skill: Date/Today Filtering

All “Today” calculations must use one date-range helper and business timezone policy.

Do not implement “today” by aggregating all in-memory records.

Recommended normalized range:

```text
local business day start 00:00:00
through
local business day end < next day 00:00:00
```

Backend should later calculate with explicit timezone handling.

---

## 8. Skill: Costing/COGS Verification

### Serialized devices

Use exact acquisition cost per sold device.

Example:

- IMEI A cost = 40,000
- IMEI B cost = 42,000

Sell both:

COGS = 82,000

Never:

`2 × last selected cost`.

### Non-serialized stock

Use approved moving weighted-average cost unless documentation is changed.

Test multiple stock-ins at different costs.

---

## 9. Skill: Ledger Verification

Every ledger test must check:

- direction/sign.
- amount.
- balance before/after.
- source link.
- branch.
- actor.
- reversal link when applicable.

Never calculate a ledger `runningBalance` by subtracting/adding the transaction twice after the underlying balance has already been mutated.

---

## 10. Skill: Reversal Design

A reversal is an inverse transaction, not deletion.

Checklist:

- Original remains visible.
- Reversal links to original.
- Reversal amount/quantity cannot exceed remaining reversible amount.
- Prior partial returns are considered.
- Account movements inverse correctly.
- Stock/IMEI states inverse correctly.
- Reports exclude/counterbalance reversed effects correctly.

---

## 11. Skill: Safe Mock Transactions

The current frontend uses in-memory/mock services, which do not provide real database rollback.

Before mutating any mock state:

1. Validate all preconditions.
2. Calculate all effects.
3. Ensure all required references exist.
4. Only then perform mutations.

Where feasible, stage mutations and commit together.

The backend must later use real PostgreSQL transactions.

---

## 12. Skill: Report Verification

Every report should document:

- source records.
- included statuses.
- excluded statuses.
- date field used.
- branch filter.
- user filter.
- formula.
- return/reversal treatment.

For each report, add at least one fixture where manual calculation is easy to verify.

---

## 13. Skill: Dashboard Verification

Dashboard cards must be treated as report summaries.

Every card needs:

- exact definition from Formula file.
- data source.
- date range.
- scope.
- drilldown/report destination where applicable.

No card may use a magic number or dummy zero in production-mode logic.

---

## 14. Skill: UI Consistency

For UI changes:

- Use existing theme tokens.
- Use Lucide icons only.
- Primary operational color = orange.
- White/warm-white surfaces.
- Neutral text/borders.
- Semantic colors only for real statuses.
- Preserve mobile-first layout.

Do not mix UI redesign with financial logic changes unless the task explicitly combines them.

---

## 15. Skill: Error and Empty State Quality

Every important screen must handle:

- loading.
- empty.
- validation error.
- permission denied.
- posting failure.
- retry where safe.

Financial posting failure must not leave a UI that falsely indicates success.

---

## 16. Skill: Build Verification

At the end of every batch run, as available:

```bash
npm run lint
npm run build
```

If tests are configured:

```bash
npm test
```

or the project-specific deterministic test command.

Do not claim success if a command was not run. State exactly what was and was not verified.

---

## 17. Skill: Regression Log

Maintain a simple list of important fixed regressions in code/tests.

Current mandatory regression cases from audit include:

- Auth/User shared source.
- Remember Me persistence.
- Settlement wrong destination account.
- Settlement self-approval.
- Supplier payment double running-balance subtraction.
- Supplier branch ledger isolation.
- Immediate purchase-refund payable treatment.
- Supplier-return device status.
- Non-IMEI historical cost valuation.
- Multi-IMEI exact COGS.
- Physical-count exact IMEI reconciliation.
- Transfer exact IMEI validation.
- Shift ownership validation.
- POS overpayment.
- Invoice discount/tax policy.
- Invoice-line return identity.
- Reversal after prior return.
- Easy Load reversal insufficient balance.
- Easy Load reversal running balance.
- Duplicate provider reference.
- Today metrics date filter.
- Daily reconciliation non-tautological behavior.
- Purchase refund sign.
- Product report return/discount reconciliation.
- Branch comparison real cash variance.
- Negative account balance rejection.
- Opening ledger/account balance reconciliation.
- Per-user custody isolation.

---

## 18. Recommended Repair Batch Order

### Batch 1 — Identity, Settlement, Dashboard Foundations

- Unify Auth/User/Permissions.
- Fix Remember Me.
- Fix settlement destination and state model.
- Add partial acceptance/self-approval protection.
- Replace dashboard/global-overview hard-coded values with canonical aggregates where dependencies are ready.

### Batch 2 — Account/Supplier/Inventory Cost Integrity

- Payment account safety.
- Supplier ledger branch isolation.
- Supplier payment running balance.
- Purchase return/refund accounting.
- Non-IMEI costing.
- Exact IMEI COGS.

### Batch 3 — Stock/Return/Reversal Integrity

- Physical count exact IMEI.
- Transfer exact IMEI.
- POS shift ownership.
- Invoice-line returns.
- Reversal approval + prior-return awareness.
- Easy Load reversal/reference controls.

### Batch 4 — Reporting/Reconciliation Integrity

- Today filters.
- Daily reconciliation rebuild.
- Product report return/discount allocation.
- Branch comparison cash variance.
- Dashboard/report reconciliation.

### Batch 5 — Automated Full Frontend Verification

Run golden tests and freeze frontend contract.

---

## 19. Backend Skill Requirements Later

When backend phase starts, use:

- PostgreSQL migrations.
- exact NUMERIC currency types.
- DB transactions.
- idempotency.
- row-level branch scoping in queries/services.
- server-side RBAC.
- structured validation/errors.
- audit events.
- integration tests against a test database.

Do not implement backend formulas independently from the Formula file.

---

## 20. Completion Standard

The goal is not maximum code volume.

The goal is:

**small verified batches + reconciled calculations + no hidden side effects + documented business truth.**
