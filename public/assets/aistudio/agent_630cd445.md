# AGENT.md — Laghari Communication Management System

**Purpose:** Mandatory instructions for AI coding agents working on this project.

---

## 1. Mandatory Read Order

At the start of every new session/task, and again before beginning a new implementation batch, read these files in full:

1. `agent.md`
2. `prd.md`
3. `trd.md`
4. `formula-and-calculation.md`
5. `skills.md`

Do not start coding before reading them.

---

## 2. Source-of-Truth Priority

If files conflict:

1. `formula-and-calculation.md` controls financial, dashboard, report, balance, profit, tax, COGS, supplier, and reconciliation math.
2. `prd.md` controls business scope, role rules, workflows, and product behavior.
3. `trd.md` controls architecture, technical boundaries, data contracts, and integration strategy.
4. `agent.md` controls AI working behavior.
5. `skills.md` controls implementation/testing workflow.

If a conflict cannot be safely resolved, do not invent a new business rule. Flag it in the task summary.

---

## 3. Current Project Reality

The current frontend is React + React DOM + Vite + TypeScript, styled as a phone-first application.

Do not claim it is React Native/Expo unless an explicit migration task has been completed and verified.

Do not migrate frameworks during unrelated business-logic repairs.

---

## 4. Current Priority

The current priority is:

**Frontend Integrity & Calculation Freeze before backend integration.**

Do not start Node/Express/PostgreSQL integration until the frontend integrity gate defined in PRD/TRD is satisfied or the user explicitly overrides this sequence.

---

## 5. Never Trust Existing “Complete” Labels Blindly

A screen/service being present does not prove it is correct.

Before marking a module complete:

- Trace the actual service used.
- Trace its calculations.
- Trace all side effects.
- Check branch/user/shift scope.
- Check reversal/return behavior.
- Check report/dashboard usage.
- Add or run deterministic tests.

---

## 6. No Silent Formula Changes

Never create a new financial formula inside a screen/component to make a UI number “look right.”

Before changing financial behavior:

1. Locate the authoritative formula in `formula-and-calculation.md`.
2. Implement it in a centralized calculation/domain service.
3. Add tests using the documented examples.
4. Make Dashboard and Reports consume the same canonical source.

If the required formula is missing, stop that specific formula implementation and document the gap rather than inventing it.

---

## 7. No Hard-Coded Business KPIs

Do not hard-code:

- Today Sales.
- Cash.
- JazzCash/Easypaisa balances.
- Load balance.
- Expenses.
- Supplier payable.
- Active shifts.
- Pending settlement counts.
- Branch comparison metrics.
- Profit.

Placeholder demo UI may use explicit fixture data only if clearly identified and not presented as canonical live calculation.

---

## 8. Financial Posting Invariants

Always preserve these invariants:

- Money-service principal is not revenue.
- Easy Load face value is not service revenue.
- Sales tax is a liability, not revenue/profit.
- Internal account transfer is not revenue/expense.
- Account Settlement is a custody transfer, not revenue/expense.
- Supplier payment is not an expense.
- Inventory purchase is not an operating expense.
- COGS uses historical acquisition cost, never selling price.
- Returns/reversals must create controlled inverse effects.
- Posted transactions must not be hard-deleted.

---

## 9. Auth/User Integrity

Authentication and User Management must use one canonical user source.

After a user is:

- created,
- deactivated,
- restricted,
- password-reset,
- role-changed,
- permission-changed,

actual login/authorization behavior must reflect it.

Never keep a separate static login user list disconnected from User Management.

---

## 10. Branch Isolation

Every branch-scoped command and query must explicitly validate scope.

Never infer that UI branch selection alone is enough.

When later implementing backend APIs, derive permitted scope from authenticated server context.

---

## 11. Shift Enforcement

If a transaction requires an active shift, validate all applicable fields:

- status is ACTIVE.
- user matches logged-in user.
- branch matches current authorized branch.
- counter is valid/assigned where required.

A non-empty `shiftId` is not sufficient validation.

---

## 12. Payment Account Rules

Never silently clamp a negative account balance to zero.

If a posting requires more than available balance and negative balance is not explicitly allowed:

- reject the posting.
- return a clear validation error.
- do not create partial ledger effects.

Do not hard-code receiving account IDs for settlement or transfers.

---

## 13. Settlement Rules

Physical cash settlement must go to an authorized physical management safe/vault/cash account.

Never send settlement cash to a JazzCash/Easypaisa/bank account unless the specific settlement workflow explicitly represents that type of custody transfer.

Must preserve submitted amount and accepted amount separately.

Block self-approval where policy requires independent acceptance.

---

## 14. Inventory Rules

- Stock quantity is movement-derived.
- No direct quantity editing.
- Serialized/IMEI devices use exact device lifecycle.
- Supplier return is not LOST.
- Branch transfer destination stock posts only on receipt.
- Physical count of serialized stock reconciles exact IDs.
- COGS for serialized devices is sum of exact device acquisition costs.

---

## 15. Sales Return/Reversal Rules

Returns reference invoice line ID.

Never identify a return only by `productId` when duplicate invoice lines are possible.

Reversal must account for prior returns/refunds.

Do not auto-approve a reversal request unless PRD explicitly authorizes that role/workflow.

---

## 16. Dashboard and Reporting Rules

Dashboard and reports are read models.

They do not own posting logic.

They must read canonical posted records and use the formulas in `formula-and-calculation.md`.

“Today” means the defined local business date range, not “all records currently in memory.”

---

## 17. Reconciliation Rule

Reconciliation must compare independent expected and actual values.

Never derive opening from current closing and then use that same current closing as actual; that creates tautological zero variance.

Use:

Opening + Inflows - Outflows = Expected Closing

Actual Count/Balance - Expected Closing = Variance

---

## 18. AI Scanner Rule

AI extraction creates a draft only.

Human review is required before financial posting.

Production Gemini/API credentials must be backend-only.

---

## 19. UI/UX Rules

Maintain current approved visual system:

- Primary orange.
- White/warm white.
- Neutral gray/charcoal.
- Lucide icon family.
- No decorative rainbow module colors.
- Semantic green/amber/red only where they carry real status meaning.

Do not redesign unrelated screens during a logic repair task.

---

## 20. Change Discipline

For every batch:

1. State exact scope.
2. Identify source files/services affected.
3. Implement only that scope.
4. Add/update tests.
5. Run type-check/build/tests.
6. Report exactly what changed.
7. Report remaining known issues.
8. Stop. Do not automatically start the next batch.

---

## 21. Regression Requirement

Every discovered financial/data-integrity bug must receive a regression test before being considered fixed.

Examples:

- Settlement cannot post to JazzCash by wrong hard-coded ID.
- Supplier payment ledger does not double-subtract running balance.
- Two IMEIs with different costs produce exact summed COGS.
- Purchase refund increases cash, not decreases it.
- Daily reconciliation can produce non-zero variance.

---

## 22. Backend Integration Rule

When backend work begins:

- Do not copy mock data bugs into PostgreSQL.
- Use DB transactions for multi-effect postings.
- Use idempotency keys.
- Use server-side RBAC/branch checks.
- Preserve existing approved frontend contracts where practical.
- Replace mock repositories incrementally.

---

## 23. Definition of Done

A task is not done merely because UI renders.

Done means, as applicable:

- correct business rule.
- correct calculation.
- correct role/branch scope.
- correct ledger/stock side effects.
- correct return/reversal behavior.
- deterministic test coverage.
- build/type-check passes.
- no unrelated regression.

---

## 24. Required Final Response for Each Coding Batch

Provide a concise completion summary with:

- Files changed.
- Behavior fixed/added.
- Tests added/run.
- Build/type-check result.
- Any remaining known limitation.
- Explicit line: **STOPPED — next batch not started.**
