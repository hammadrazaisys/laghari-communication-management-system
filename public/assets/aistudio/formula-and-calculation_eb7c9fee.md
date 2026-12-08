# Laghari Communication Management System — Formula & Calculation Source of Truth

**Version:** 1.0  
**Status:** Pre-Backend / Frontend Integrity Baseline  
**Authority:** This file is the primary source of truth for all financial calculations, Dashboard KPIs, Reports, balances, reconciliation, tax, COGS, inventory valuation, supplier balances, and settlement calculations.

---

## 1. Mandatory Rule

No screen, report, dashboard card, mock service, backend endpoint, export, or chart may invent a different formula.

If a calculation is changed:

1. Update this file first.
2. Update the centralized calculation service.
3. Update deterministic tests.
4. Make Dashboard/Reports consume the same canonical result.

---

## 2. Calculation Vocabulary

Use the following terms consistently.

### Revenue

Business income earned from goods/services, excluding tax liabilities and principal/custody movements.

### Net Sales

Retail sales amount after valid discounts and returns, **excluding sales tax**.

### Sales Tax

Amount collected on behalf of the tax authority. It is a liability, not revenue.

### COGS

Historical acquisition cost of products actually sold, net of valid returned COGS reversals.

### Gross Retail Profit

```text
Net Retail Sales - Retail COGS
```

### Money Service Principal

Customer principal transferred/received in Send Money/Cash Out. Not revenue.

### Money Service Fee Income

The business fee earned on a Money Service transaction.

### Easy Load Face Value

The digital load principal consumed from the load wallet. Not service revenue.

### Easy Load Service Fee Income

Amount charged to customer above configured face value, where applicable.

### Provider Commission Income

Commission earned from provider on Easy Load or another provider service, recognized only when the provider outcome makes it earned/valid.

### Operating Expense

A genuine business operating cost such as rent, electricity, internet, etc.

### Supplier Payable

Amount currently owed to supplier.

### Supplier Advance

Amount paid/credited in excess of payable; conceptually a negative payable.

### Custody Transfer

Movement of business funds between users/accounts without creating income or expense.

---

## 3. Numeric and Rounding Rules

### 3.1 Currency precision

All posted money values use 2 decimal places.

Example:

```text
Rs 1,250.50
```

### 3.2 Database target

Use exact decimal types such as:

```text
NUMERIC(18,2)
```

Do not use floating-point database types for posted monetary values.

### 3.3 Rounding

Use one centralized decimal-safe rounding function.

Default:

```text
roundMoney(value) = round to 2 decimal places
```

Do not repeatedly round intermediate values unless the formula specifically requires it.

### 3.4 Quantity precision

Serialized/device products use integer quantity.

Other product quantities may use configured unit precision if later required.

---

# PART A — PAYMENT ACCOUNTS & LEDGERS

## 4. Payment Account Balance

For an account over a period:

```text
Closing Balance
= Opening Balance
+ Total Money In
- Total Money Out
```

Where:

- Money In increases the account asset/custody balance.
- Money Out decreases the account asset/custody balance.

A posting must not silently clamp a negative balance to zero.

If `Closing Balance < 0` and negative balance is not explicitly allowed:

```text
Reject Posting
```

### Example

Opening cash = 50,000  
Cash POS collections = 20,000  
Expense paid = 3,000  
Supplier paid = 7,000

```text
Closing = 50,000 + 20,000 - 3,000 - 7,000
        = 60,000
```

---

## 5. Internal Account Transfer

Transfer amount = `T`

Source account:

```text
Source Closing = Source Opening - T
```

Destination account:

```text
Destination Closing = Destination Opening + T
```

Financial classification:

```text
Revenue Impact = 0
Expense Impact = 0
Profit Impact = 0
```

Any real provider/bank transfer charge must be posted separately as an expense/fee according to approved policy.

---

# PART B — FEE RULES

## 6. Fee Rule Types

### 6.1 Fixed fee

```text
Fee = Fixed Amount
```

### 6.2 Percentage fee

```text
Fee = Principal × Fee Rate / 100
```

### 6.3 Slab/tier fee

Find the matching configured slab based on principal/service amount and apply that slab's rule.

### 6.4 Manual fee

Manual fee may only be allowed where the configured service/role permits it.

### 6.5 Fee snapshot

At posting, preserve:

- fee rule ID.
- rule type.
- configured rate/value/slab.
- calculated fee.
- handling mode.

Later master edits must not rewrite old transactions.

---

# PART C — MONEY SERVICES

## 7. Send Money — ADD_ON_TOP

Variables:

- `P` = principal sent digitally.
- `F` = service fee.

Customer gives physical cash:

```text
Customer Cash Collected = P + F
```

Cash account movement:

```text
Cash In = P + F
```

Digital/provider wallet movement:

```text
Digital Wallet Out = P
```

Fee income:

```text
Money Service Fee Income = F
```

Revenue classification:

```text
Principal Revenue = 0
Fee Revenue = F
```

### Golden example

P = 10,000  
F = 100

```text
Customer Cash = 10,100
Cash Account +10,100
Digital Wallet -10,000
Fee Income = 100
```

The Rs 100 fee is a classification of the net economic gain. Do not add an extra Rs 100 cash movement beyond the Rs 10,100 already collected.

---

## 8. Cash Out — DEDUCT_FROM_PAYOUT

Variables:

- `P` = principal received digitally.
- `F` = fee retained.

Digital/provider wallet movement:

```text
Digital Wallet In = P
```

Customer cash payout:

```text
Customer Cash Payout = P - F
```

Cash movement:

```text
Cash Out = P - F
```

Fee income:

```text
Money Service Fee Income = F
```

### Golden example

P = 10,000  
F = 100

```text
Digital Wallet +10,000
Customer Cash Payout = 9,900
Cash Account -9,900
Fee Income = 100
```

---

## 9. Other Money Service

Other service types must declare:

- principal direction.
- cash/digital account direction.
- fee handling mode.
- whether customer pays fee on top or fee is deducted from payout.

Do not post a new service until its formula is represented in this file/configuration model.

---

## 10. Money Service Reversal

A valid reversal posts the exact inverse of the **remaining reversible portion** of the original posted transaction.

For full Send Money reversal:

```text
Cash Out = Original Customer Cash Collected
Digital Wallet In = Original Principal
Fee Income Reversal = Original Fee
```

For full Cash Out reversal:

```text
Digital Wallet Out = Original Principal
Cash In = Original Customer Cash Payout
Fee Income Reversal = Original Fee
```

Rules:

- Original record remains.
- Reversal links to original.
- Required account balances must be sufficient for inverse movement.
- Duplicate/full second reversal is prohibited.

---

# PART D — EASY LOAD

## 11. Easy Load Base Formula

Variables:

- `L` = face value of load delivered.
- `S` = service fee/surcharge charged to customer.
- `C` = provider commission earned.

Customer charge:

```text
Customer Charge = L + S
```

Load wallet movement:

```text
Load Wallet Out = L
```

Collection account movement:

```text
Collection Account In = L + S
```

Service fee income:

```text
Easy Load Service Fee Income = S
```

Provider commission income:

```text
Provider Commission Income = C
```

Total Easy Load service income:

```text
Easy Load Income = S + C
```

Face value is not revenue.

### Golden example

L = 1,000  
S = 20  
C = 5

```text
Customer Charge = 1,020
Load Wallet -1,000
Collection Account +1,020
Service Fee Income = 20
Provider Commission Income = 5
Total Service Income = 25
```

---

## 12. Easy Load Reversal

Full reversal should inverse original posted movements:

```text
Load Wallet In = Original L
Collection Account Out = Original Customer Charge
Service Fee Income Reversal = Original S
Provider Commission Reversal = Original recognized C
```

Before reversal:

```text
Collection Account Available Balance >= Reversal Collection Out
```

unless an approved negative-balance policy exists.

Do not silently clamp the account to zero.

---

# PART E — OPERATING EXPENSES

## 13. Expense Posting

Variables:

- `E` = approved expense amount.

Payment account:

```text
Account Out = E
```

Operating expenses:

```text
Operating Expense +E
```

Profit impact:

```text
Operating Profit decreases by E
```

Inventory purchase is not an operating expense.

Supplier payment is not an operating expense.

Internal transfer is not an operating expense.

Settlement is not an operating expense.

---

# PART F — PURCHASES & SUPPLIERS

## 14. Purchase Line Base

For each line:

- `Q` = quantity.
- `UC` = unit purchase cost.

```text
Line Gross = Q × UC
```

If line discount `D` applies:

```text
Line Net Before Tax = Line Gross - D
```

If purchase tax exists:

```text
Purchase Tax = configured tax calculation on eligible purchase base
```

Purchase header total:

```text
Purchase Total
= Sum(Line Net Before Tax + Purchase Tax)
+ Approved Other Purchase Costs
```

Paid amount:

```text
Paid = sum of posted purchase payments
```

Outstanding credit:

```text
Outstanding = Purchase Total - Paid
```

Validation:

```text
0 <= Paid <= Purchase Total
Outstanding >= 0
```

---

## 15. Purchase Payment Modes

### Cash/Online paid purchase

```text
Payment Account Out = Paid
Supplier Payable Increase = Outstanding only
```

If fully paid:

```text
Outstanding = 0
Supplier Payable Increase = 0
```

### Credit purchase

```text
Paid = 0
Supplier Payable Increase = Purchase Total
```

### Partial purchase

```text
Payment Account Out = Paid
Supplier Payable Increase = Purchase Total - Paid
```

---

## 16. Supplier Payable Formula

Use positive value to represent amount owed to supplier.

```text
Supplier Payable Closing
= Opening Payable
+ Credit Purchases
- Supplier Payments
- Purchase Returns / Supplier Credits
+ Payable-Increasing Adjustments
- Payable-Decreasing Adjustments
```

If the result becomes negative:

```text
Supplier Advance = absolute value of negative payable
```

Keep the ledger branch-specific.

### Golden example

Opening Payable = 20,000  
Credit Purchases = 50,000  
Supplier Payments = 30,000  
Purchase Return Credit = 5,000

```text
Closing Payable = 20,000 + 50,000 - 30,000 - 5,000
                = 35,000
```

---

## 17. Supplier Payment

Supplier payment amount = `SP`

```text
Payment Account Out = SP
Supplier Payable decreases by SP
Operating Expense Impact = 0
```

Ledger running balance after posting must equal the actual new supplier balance exactly once. Do not subtract the payment twice.

---

## 18. Purchase Return

Let:

- `RV` = approved returned purchase value/credit value.
- `OriginalOutstandingShare` = portion of returned value that was still supplier payable.
- `OriginalPaidShare` = portion of returned value previously paid.

General economic rule:

```text
RV = Payable Reduction + Cash/Bank Refund Receivable/Received
```

where the split depends on the original paid-vs-credit composition and the agreed supplier settlement.

### Credit portion returned

```text
Supplier Payable decreases
```

### Previously paid portion refunded immediately

```text
Receiving Account In
```

### Previously paid portion kept as supplier credit/advance

```text
Supplier Payable/Advance ledger adjusts accordingly
No immediate cash/bank movement
```

Do not always post `supplier effect = 0` merely because an immediate refund exists.

Stock effect:

```text
Stock Out at original historical acquisition cost
```

Serialized items must move exact devices to `RETURNED_TO_SUPPLIER` or equivalent approved lifecycle state.

---

# PART G — INVENTORY COST & VALUATION

## 19. Stock Quantity

For a product/branch:

```text
On-Hand Quantity = Sum(Stock In Movements) - Sum(Stock Out Movements)
```

or equivalent signed movement sum.

Never derive authoritative stock from a directly editable quantity field.

---

## 20. Serialized Device Cost

Each IMEI/device retains its exact acquisition cost.

If sold devices are `d1...dn`:

```text
Serialized COGS = Cost(d1) + Cost(d2) + ... + Cost(dn)
```

### Golden example

IMEI A cost = 40,000  
IMEI B cost = 42,000

Both sold:

```text
COGS = 40,000 + 42,000 = 82,000
```

Never calculate:

```text
2 × last selected device cost
```

---

## 21. Non-Serialized Costing

> **PROPOSED V1 POLICY — APPROVAL REQUIRED BEFORE CHANGING CURRENT COST ENGINE:** Use moving weighted-average cost for non-serialized stock.

When receiving new stock:

- `OldQty`
- `OldAvgCost`
- `NewQty`
- `NewUnitCost`

```text
New Average Cost
= ((OldQty × OldAvgCost) + (NewQty × NewUnitCost))
  / (OldQty + NewQty)
```

If old quantity is zero:

```text
New Average Cost = NewUnitCost
```

Sale COGS:

```text
COGS = Sold Qty × Average Cost Snapshot at Sale Posting
```

The sale must preserve that cost snapshot.

### Golden example

Old: 10 units @ 1,000 = 10,000  
New: 5 units @ 1,300 = 6,500

```text
New Qty = 15
New Value = 16,500
Average Cost = 16,500 / 15 = 1,100
```

Sell 3:

```text
COGS = 3 × 1,100 = 3,300
```

---

## 22. Inventory Valuation

### Serialized products

```text
Inventory Value = Sum(exact acquisition cost of AVAILABLE/on-hand devices)
```

### Non-serialized products under proposed moving-average policy

```text
Inventory Value = On-Hand Qty × Current Moving Average Cost
```

Total inventory value:

```text
Total Inventory Value = Sum(all branch/product inventory values)
```

Do not value inventory using selling price.

---

## 23. Damage/Loss/Write-Off

Quantity removed due to damage/loss uses historical cost basis.

```text
Write-Off Cost = Removed Qty/Device Historical Cost
```

This is not sales revenue.

Reporting may classify the cost separately from normal retail COGS.

---

# PART H — POS / SALES

## 24. Sale Line Base

Variables:

- `Q` = quantity.
- `UP` = unit selling price.

```text
Line Gross = Q × UP
```

Line discount:

```text
Line Discount = configured fixed/percentage discount
```

```text
Line Amount After Line Discount = Line Gross - Line Discount
```

---

## 25. Sales Tax — Exclusive Tax

Let taxable base = `B`, tax rate = `R%`.

```text
Tax = B × R / 100
Grand = B + Tax
```

### Example

B = 10,000  
R = 15%

```text
Tax = 1,500
Grand = 11,500
Net Sales = 10,000
Tax Liability = 1,500
```

---

## 26. Sales Tax — Inclusive Tax

Let tax-inclusive line total = `I`, rate = `R%`.

```text
Net Sales = I / (1 + R/100)
Tax = I - Net Sales
```

### Example

I = 11,500  
R = 15%

```text
Net Sales = 10,000
Tax = 1,500
```

---

## 27. Invoice-Level Discount and Tax

> **PROPOSED V1 POLICY — APPROVAL REQUIRED BEFORE CHANGING CURRENT TAX ENGINE:** Invoice-level discount reduces eligible taxable/net sale base proportionally across eligible lines before final tax calculation.

For each eligible line:

```text
Allocation Weight
= Line Eligible Amount / Total Eligible Amount
```

```text
Allocated Invoice Discount
= Invoice Discount × Allocation Weight
```

Then calculate each line's final taxable base and tax using the allocated discount.

This is required so:

- line totals reconcile to invoice total.
- Product Sales Report can allocate invoice discount.
- tax is not overstated when discount legally reduces taxable consideration.

If business/tax policy requires tax-before-discount instead, this section must be explicitly changed before implementation.

---

## 28. Invoice Totals

After line and approved invoice discounts:

```text
Invoice Net Sales = Sum(final line net sales excluding tax)
```

```text
Invoice Tax = Sum(final line tax)
```

```text
Invoice Grand Total = Invoice Net Sales + Invoice Tax
```

Tax is not included in revenue.

---

## 29. Payment Applied, Tendered, Change

For an invoice grand total `G`:

```text
Applied Payment Total = Sum(payment.appliedAmount)
```

Must satisfy according to payment policy:

```text
Applied Payment Total <= G
```

unless explicit customer-credit/advance functionality is later added.

For cash tender:

```text
Tendered Amount >= Cash Applied Amount
```

```text
Change = Tendered Amount - Cash Applied Amount
```

Cash account increases by **Cash Applied Amount**, not by tendered amount.

### Example

Invoice = 1,800  
Customer tenders 2,000

```text
Cash Applied = 1,800
Change = 200
Cash Account +1,800
```

---

## 30. Payment Status

Before refunds/returns:

```text
Outstanding = max(0, Invoice Grand Total - Effective Paid Amount)
```

Suggested status rules:

```text
UNPAID: Effective Paid = 0 and Outstanding > 0
PARTIALLY_PAID: 0 < Effective Paid < Invoice Grand Total
PAID: Effective Paid >= Invoice Grand Total and invoice active
```

Void/reversal/refund statuses should be represented separately and must not erase original payment history.

---

## 31. Retail COGS

For each posted sale line:

### Serialized

```text
Line COGS = Sum(exact cost of sold device IDs)
```

### Non-serialized

```text
Line COGS = Qty × cost basis snapshot at posting
```

Invoice COGS:

```text
Invoice COGS = Sum(Line COGS)
```

---

## 32. Retail Gross Profit

```text
Retail Gross Profit = Invoice Net Sales - Invoice COGS
```

Tax is excluded.

### Example

Net Sales = 10,000  
Tax = 1,500  
COGS = 7,000

```text
Invoice Grand Total = 11,500
Retail Gross Profit = 10,000 - 7,000 = 3,000
```

Do not calculate profit using 11,500.

---

# PART I — CUSTOMER RETURNS & SALE REVERSALS

## 33. Sales Return — Exact Line Basis

A return references original `invoiceLineId` and exact device IDs where serialized.

For returned quantity `RQ`:

```text
Return Gross/Discount/Tax/Net/COGS
= proportional values from the exact original line snapshot
```

Never recalculate return using today's product price/cost/tax master.

---

## 34. Return Revenue and Tax Effect

```text
Net Sales Reduction = Returned Original Net Sales
Tax Liability Reduction = Returned Original Tax
COGS Reversal = Returned Original COGS
```

Retail gross-profit reversal:

```text
Gross Profit Reduction
= Net Sales Reduction - COGS Reversal
```

Stock/device is restored only if return condition/policy allows it.

---

## 35. Return Value vs Outstanding

If the system permits partially paid/unpaid invoices, use this order unless business policy is changed:

- `RV` = return credit value including tax.
- `O` = outstanding before return.

```text
Outstanding Reduction = min(O, RV)
```

```text
Cash/Account Refund Due = RV - Outstanding Reduction
```

```text
New Outstanding = O - Outstanding Reduction
```

This avoids refunding money that was never collected.

---

## 36. Sale Reversal

A full/partial reversal applies only to the remaining reversible portion after prior legitimate returns/refunds.

```text
Remaining Reversible Qty
= Original Qty - Already Returned Qty - Already Reversed Qty
```

```text
Remaining Reversible Payment
= Original Effective Collected
- Already Refunded
- Already Reversed Payment
```

Reversal creates inverse:

- sale revenue.
- tax liability.
- COGS.
- stock/device state.
- payment account movements.

Original record remains.

---

# PART J — SHIFT / CASH CUSTODY

## 37. Expected Cash

For a user's shift/cash custody period:

```text
Expected Cash Closing
= Opening / Carry Cash
+ Cash Inflows
- Cash Outflows
```

### Typical Cash Inflows

- Cash POS applied payments.
- Send Money customer cash collection.
- Cash Easy Load customer collection.
- Approved cash-in adjustments.
- Purchase/supplier cash refunds.
- Accepted settlement received into management safe/custody.
- Internal transfer into the cash account.

### Typical Cash Outflows

- Cash Out customer payout.
- Cash operating expenses.
- Cash purchase payments.
- Cash supplier payments.
- Customer refunds.
- Accepted settlement handed over by sender.
- Internal transfer out of cash account.
- Approved cash-out adjustments.

Do not include noncash account movements in physical cash expected balance.

---

## 38. Physical Cash Variance

```text
Variance = Actual Counted Cash - Expected Cash Closing
```

Interpretation:

```text
0 = balanced
positive = cash over
negative = cash short
```

Actual must be an independent physical count/declared closing value.

---

## 39. Shift Closing

At close:

```text
Expected Closing = Opening + Inflows - Outflows
```

```text
Variance = Actual Closing - Expected Closing
```

If variance exceeds tolerance, require reason/approval according to policy.

Never use `expected closing` itself as `actual closing` for reconciliation.

---

# PART K — ACCOUNT SETTLEMENT

## 40. Settlement Submission

Let:

- `S` = submitted amount.
- `A` = accepted amount.

Validation:

```text
S > 0
A >= 0
A <= S
```

Submission alone does not create income or expense.

Recommended posting policy:

- Financial custody ledger moves on acceptance/partial acceptance, not merely on draft/submission.

---

## 41. Full Settlement Acceptance

If `A = S`:

Sender custody:

```text
Sender Cash/Custody Out = A
```

Receiver authorized physical safe/vault:

```text
Receiver Safe/Cash In = A
```

```text
Revenue Impact = 0
Expense Impact = 0
```

---

## 42. Partial Settlement Acceptance

Example:

Submitted = 50,000  
Accepted = 40,000

```text
Sender Custody Out = 40,000
Receiver Safe In = 40,000
Unaccepted Portion = 10,000
```

Unaccepted portion must remain clearly represented according to status/workflow, e.g. pending remainder or returned amount.

Do not silently treat full 50,000 as accepted.

---

## 43. Settlement Destination Rule

Physical cash settlement must resolve an authorized account with physical safe/vault/cash semantics.

It must **not** use a hard-coded digital account ID.

A JazzCash/Easypaisa account is not a physical management safe.

---

# PART L — DASHBOARD KPI DEFINITIONS

## 44. General Dashboard Rules

Every Dashboard KPI must define:

- date range.
- branch scope.
- user scope where applicable.
- included statuses.
- excluded/reversed/returned treatment.

No hard-coded operational KPI values.

---

## 45. Today Net Retail Sales

```text
Today Net Retail Sales
= Posted Invoice Net Sales
- Valid Returned Net Sales
- Valid Reversed Net Sales
```

Date range = current business day.

Tax excluded.

---

## 46. Today Retail COGS

```text
Today Retail COGS
= Posted Sale COGS
- COGS Reversed by Valid Returns/Reversals
```

---

## 47. Today Retail Gross Profit

```text
Today Retail Gross Profit
= Today Net Retail Sales - Today Retail COGS
```

---

## 48. Today Sales Tax Liability

```text
Today Net Sales Tax
= Posted Sales Tax
- Returned/Reversed Sales Tax
```

Not revenue.

---

## 49. Today Sales Collections

```text
Gross Sales Collections
= Sum(posted invoice payment applied amounts received today)
```

If presenting net cash/account collections after refunds:

```text
Net Sales Collections
= Gross Sales Collections - Sales Refund Payments Today
```

Dashboard label must make clear which measure is shown.

---

## 50. Today Money Service Fee Income

```text
Money Service Fee Income
= Posted fees
- Reversed fees
```

Principal excluded.

---

## 51. Today Easy Load Income

```text
Easy Load Income
= Net Service Fee Income
+ Net Recognized Provider Commission
```

Face value excluded.

---

## 52. Today Operating Expenses

```text
Today Operating Expenses
= Posted operating expenses
- Valid expense reversals/refunds if such workflow exists
```

Exclude:

- inventory purchases.
- supplier payments.
- internal transfers.
- settlements.

---

## 53. Today Operating Profit

```text
Operating Profit
= Retail Gross Profit
+ Money Service Fee Income
+ Easy Load Service Fee Income
+ Provider Commission Income
- Operating Expenses
```

This formula intentionally excludes:

- sales tax.
- Money Service principal.
- Easy Load face value.
- inventory purchases as expense.
- supplier payments.
- internal transfers.
- settlements.

### Golden example

Retail Net Sales = 100,000  
Retail COGS = 70,000  
Money Service Fee = 3,000  
Easy Load Service Fee = 1,000  
Provider Commission = 500  
Operating Expenses = 8,000

```text
Retail Gross Profit = 30,000
Operating Profit = 30,000 + 3,000 + 1,000 + 500 - 8,000
                 = 26,500
```

---

## 54. Dashboard Expected Cash

For selected branch/user/shift scope:

```text
Expected Cash = Opening Cash + Valid Cash Inflows - Valid Cash Outflows
```

Use the cash custody/shift formula, not a hard-coded or unrelated payment account total.

---

## 55. Dashboard Payment Account Balance

For each named account:

```text
Current Balance = Opening Balance + Ledger Money In - Ledger Money Out
```

Dashboard may display current balance from a validated cached account field only if it reconciles to ledger.

---

## 56. Dashboard Inventory Value

```text
Inventory Value = Current historical-cost valuation of on-hand stock
```

Never retail/selling-price valuation unless a separately labeled “Retail Potential Value” metric is explicitly requested.

---

## 57. Dashboard Supplier Payable

```text
Supplier Payable KPI
= Sum(max(0, supplier branch payable balances))
```

If supplier advances are shown:

```text
Supplier Advance KPI
= Sum(abs(min(0, supplier balances)))
```

Do not net unrelated supplier advances against other suppliers' payables unless the report explicitly labels net supplier position.

---

## 58. Dashboard Active Shifts

```text
Active Shifts = Count(shifts with status ACTIVE in authorized scope)
```

Not a hard-coded count.

---

## 59. Dashboard Pending Settlements

```text
Pending Settlements
= Count(settlements in actionable pending/submitted/partial state according to workflow)
```

Accepted/rejected/fully returned settlements are not pending.

---

# PART M — REPORT FORMULAS

## 60. Sales Summary Report

For selected range/scope:

```text
Gross Line Sales = Sum(original line gross before discounts)
```

```text
Total Discounts = Sum(valid line + allocated invoice discounts)
```

```text
Net Retail Sales = Posted Net Sales - Return/Reversal Net Sales
```

```text
Net Tax = Posted Tax - Returned/Reversed Tax
```

```text
Net Invoice Value = Net Retail Sales + Net Tax
```

```text
Net COGS = Posted COGS - Returned/Reversed COGS
```

```text
Gross Profit = Net Retail Sales - Net COGS
```

---

## 61. Product Sales Report

For each product:

```text
Net Qty Sold
= Posted Sold Qty - Valid Returned/Reversed Qty
```

```text
Product Net Sales
= Posted Product Net Sales
- Product Returned/Reversed Net Sales
```

```text
Product COGS
= Posted Product COGS
- Product Returned/Reversed COGS
```

```text
Product Gross Profit = Product Net Sales - Product COGS
```

Invoice-level discount must be allocated to lines using the approved allocation policy so product totals reconcile to overall Sales Summary.

Serialized product COGS must use exact device cost, not one repeated line cost for all IMEIs.

---

## 62. Payment Account Report

For each account:

```text
Opening Balance = balance immediately before report start
```

```text
Money In = Sum(valid inflows within range)
```

```text
Money Out = Sum(valid outflows within range)
```

```text
Closing Balance = Opening + Money In - Money Out
```

Running balance should follow the same sequence of posted ledger entries.

---

## 63. Money Service Report

Show separately:

```text
Total Principal
Total Customer Cash Collected/Paid
Total Fee Income
Reversal Principal
Reversed Fee
Net Fee Income
```

Do not report principal as revenue.

---

## 64. Easy Load Report

Show separately:

```text
Face Value Delivered
Customer Charges
Service Fee Income
Provider Commission Income
Reversals
Net Service Income
```

```text
Net Easy Load Service Income
= Net Service Fee + Net Provider Commission
```

Face value excluded from service revenue.

---

## 65. Expense Report

```text
Total Operating Expenses = Sum(valid posted operating expenses)
```

Group by:

- category.
- branch.
- user.
- payment account/method.
- date.

Exclude purchases, supplier payments, settlements, and internal transfers.

---

## 66. Purchase Report

Metrics may include:

```text
Purchase Gross/Net Total
Paid Amount
Credit/Outstanding Created
Purchase Returns
Net Purchased Value
```

Do not mix purchase value into operating expense.

---

## 67. Supplier Outstanding Report

Per supplier/branch:

```text
Closing Payable
= Opening + Credit Purchases - Payments - Return Credits +/- Approved Adjustments
```

Report payable and advance distinctly where useful.

---

## 68. Stock Movement Report

For each product/branch:

```text
Opening Qty
+ Stock In
- Stock Out
= Closing Qty
```

Movement types must remain visible/drillable.

---

## 69. Inventory Valuation Report

```text
Closing Inventory Cost Value
= historical-cost value of current on-hand stock
```

Serialized devices use exact costs.

Non-serialized uses approved costing method.

---

## 70. Shift Report

Per shift:

```text
Expected Closing = Opening + Cash Inflows - Cash Outflows
```

```text
Variance = Actual Counted Closing - Expected Closing
```

Show:

- opening.
- inflow categories.
- outflow categories.
- expected.
- actual.
- variance.
- reason/approval.

---

# PART N — DAILY BUSINESS SUMMARY

## 71. Daily Business Summary

For selected business day and scope:

### Retail

```text
Retail Net Sales
Retail COGS
Retail Gross Profit = Net Sales - COGS
```

### Services

```text
Money Service Fee Income
Easy Load Service Fee Income
Provider Commission Income
```

### Expenses

```text
Operating Expenses
```

### Final operating result

```text
Operating Profit
= Retail Gross Profit
+ Money Service Fee Income
+ Easy Load Service Fee Income
+ Provider Commission Income
- Operating Expenses
```

Exclude:

- tax.
- service principal.
- load face value.
- supplier payments.
- purchases as operating expenses.
- internal transfers.
- settlements.

---

# PART O — DAILY RECONCILIATION

## 72. Correct Reconciliation Principle

Expected and actual must come from independent sources.

For every reconciled account/cash scope:

```text
Expected Closing
= Opening Balance
+ Posted Inflows
- Posted Outflows
```

```text
Variance
= Actual Closing - Expected Closing
```

A system that calculates:

```text
Opening = Current - In + Out
```

and then:

```text
Expected = Opening + In - Out
```

is tautological and does not provide an independent reconciliation. Do not use that model.

---

## 73. Cash Reconciliation Categories

### Cash In examples

- cash POS applied payments.
- Send Money cash collected.
- cash Easy Load collected.
- purchase refund received in cash.
- supplier refund received in cash.
- accepted settlement received.
- cash transfer in.
- approved cash-in adjustment.

### Cash Out examples

- Cash Out payout.
- cash customer sales refund.
- cash expense.
- cash purchase payment.
- cash supplier payment.
- accepted settlement sent.
- cash transfer out.
- approved cash-out adjustment.

Important:

```text
Purchase Refund = Cash In
```

It must not be subtracted as cash out.

---

## 74. Digital Account Reconciliation

For JazzCash/Easypaisa/Bank/Online/Load Wallet:

```text
Expected Closing
= Opening
+ Valid Ledger Inflows
- Valid Ledger Outflows
```

```text
Variance = Actual Provider/Counted/Reconciled Balance - Expected Closing
```

If no independent actual provider balance exists, report the ledger-calculated closing balance but do **not** label the variance as independently verified zero.

---

# PART P — BRANCH COMPARISON

## 75. Branch Comparison Metrics

For each branch in the same selected range:

- Net Retail Sales.
- Retail COGS.
- Retail Gross Profit.
- Money Service Fee Income.
- Easy Load Service Fee Income.
- Provider Commission.
- Operating Expenses.
- Operating Profit.
- Inventory Value.
- Supplier Payable.
- Active shifts or shift count as labeled.
- Actual Cash Variance from shift/reconciliation data.

### Branch Operating Profit

```text
Branch Operating Profit
= Branch Retail Gross Profit
+ Branch Money Service Fee Income
+ Branch Easy Load Service Fee Income
+ Branch Provider Commission
- Branch Operating Expenses
```

Cash variance must not be hard-coded to zero.

---

# PART Q — DATE, STATUS & SCOPE RULES

## 76. Date Range

All report/dashboard services use one normalized date-range service.

“Today” means current local business day according to configured business timezone.

Recommended interval representation:

```text
[startOfDay, startOfNextDay)
```

This avoids duplicate/missing records at 23:59:59 boundaries.

---

## 77. Status Inclusion

Default calculations include only posted/effective transactions.

Draft, cancelled-before-posting, or failed records have zero accounting effect.

Reversed records must either:

- be excluded together with their inverse entry, or
- included gross with the inverse reversal,

but never counted twice.

Reports should preserve audit visibility even when net accounting effect is zero.

---

## 78. Branch Scope

All calculations apply explicit authorized branch scope.

Super Admin company-wide report:

```text
Company Metric = Sum(authorized branch metrics)
```

Branch-level supplier/account/stock balances must first be calculated per branch before aggregation.

---

## 79. User Scope

“My” reports/custody use the authenticated user's own eligible transactions/custody, not full shared branch account totals unless the metric is explicitly labeled as a branch account balance.

---

# PART R — DASHBOARD/REPORT RECONCILIATION TESTS

## 80. Mandatory Reconciliation Checks

### Sales

```text
Sales Summary Net Sales
= Sum(Product Sales Report Net Sales)
```

subject to the same filters/allocation rules.

### Sales COGS

```text
Sales Summary COGS
= Sum(Product Sales Report COGS)
```

### Payment accounts

```text
Opening + In - Out = Closing
```

### Supplier

```text
Opening + Credit Purchases - Payments - Returns +/- Adjustments = Closing
```

### Inventory

```text
Opening Qty + In - Out = Closing Qty
```

### Daily business summary

```text
Retail Gross Profit + Service Income - Operating Expenses = Operating Profit
```

### Settlement

```text
Sender Accepted Settlement Out = Receiver Accepted Settlement In
```

for the same settlement accepted amount.

---

# PART S — REQUIRED GOLDEN EXAMPLES

## 81. Golden Example — Send Money

```text
Principal = 10,000
Fee = 100

Cash +10,100
Wallet -10,000
Fee Income +100
```

---

## 82. Golden Example — Cash Out

```text
Principal = 10,000
Fee = 100

Wallet +10,000
Cash -9,900
Fee Income +100
```

---

## 83. Golden Example — POS

```text
Net Sales = 10,000
Tax 15% exclusive = 1,500
Grand Total = 11,500
COGS = 7,000

Revenue = 10,000
Tax Liability = 1,500
Retail Gross Profit = 3,000
```

---

## 84. Golden Example — Split Payment

Invoice grand total = 11,500

```text
Cash Applied = 5,000
JazzCash Applied = 6,500
Total Applied = 11,500
Outstanding = 0
```

If cash customer tenders 5,500 for the 5,000 cash portion:

```text
Change = 500
Cash Ledger In = 5,000
```

---

## 85. Golden Example — Supplier

```text
Opening Payable = 20,000
Credit Purchase = 50,000
Payment = 30,000
Return Credit = 5,000

Closing Payable = 35,000
```

---

## 86. Golden Example — Moving Average (Proposed)

```text
10 units @ 1,000 = 10,000
5 units @ 1,300 = 6,500

Total Qty = 15
Total Cost = 16,500
Average = 1,100

Sell 3
COGS = 3,300
```

---

## 87. Golden Example — Settlement Partial Acceptance

```text
Submitted = 50,000
Accepted = 40,000

Sender Cash/Custody -40,000
Management Safe +40,000
Unaccepted Portion = 10,000
Revenue = 0
Expense = 0
```

---

## 88. Golden Example — Shift Reconciliation

```text
Opening Cash = 20,000
POS Cash = +30,000
Send Money Cash = +10,100
Cash Out Payout = -9,900
Expense = -2,000
Supplier Payment = -5,000
Purchase Refund = +1,000
Accepted Settlement Sent = -20,000

Expected Closing
= 20,000 + 30,000 + 10,100 - 9,900 - 2,000 - 5,000 + 1,000 - 20,000
= 24,200
```

If actual counted cash = 24,000:

```text
Variance = 24,000 - 24,200 = -200
```

Cash is short by Rs 200.

---

## 89. Golden Example — Daily Operating Profit

```text
Retail Net Sales = 100,000
Retail COGS = 70,000
Money Service Fee = 3,000
Easy Load Fee = 1,000
Provider Commission = 500
Operating Expense = 8,000

Retail Gross Profit = 30,000
Operating Profit = 26,500
```

---

# PART T — OPEN BUSINESS DECISIONS

## 90. Decision A — Invoice Discount vs Tax

Current audited frontend behavior does not clearly define the business policy for invoice-level discount and tax order.

Recommended v1 policy in this document:

**Allocate invoice discount proportionally to eligible lines before final tax calculation.**

Status:

**APPROVAL REQUIRED before deliberately changing current tax engine.**

Until approved, AI must not silently change tax behavior solely to match this recommendation.

---

## 91. Decision B — Non-Serialized Costing Method

Current audited frontend does not maintain a true historical weighted cost for accessories/non-serialized stock.

Recommended v1 policy in this document:

**Moving weighted-average cost.**

Status:

**APPROVAL REQUIRED before implementing the replacement cost engine.**

Serialized device exact-cost rules are already required and are not pending this decision.

---

## 92. Decision Control Rule

When either open business decision is approved:

1. Change its status to `APPROVED` in this file.
2. Update PRD/TRD if required.
3. Implement centrally.
4. Add golden tests.
5. Reconcile reports/dashboard.

---

# PART U — IMPLEMENTATION CHECKLIST

## 93. Before Any Financial Batch Is Marked Done

Confirm:

- [ ] Formula matches this file.
- [ ] Branch scope is correct.
- [ ] User/actor is correct.
- [ ] Shift scope is correct where required.
- [ ] Payment-account movements reconcile.
- [ ] Supplier ledger reconciles where applicable.
- [ ] Stock quantity reconciles.
- [ ] IMEI/device lifecycle reconciles.
- [ ] Tax is not revenue.
- [ ] Principal is not revenue.
- [ ] Internal transfers/settlements are not income/expense.
- [ ] Return/reversal behavior is tested.
- [ ] Dashboard/report reads the same canonical data.
- [ ] Golden tests pass.

---

## 94. Final Principle

The system is financially correct only when the following all reconcile to the same posted business reality:

```text
Operational Transaction
↕
Payment Account Ledger
↕
Stock / Device Movement
↕
Supplier / Custody Ledger
↕
Dashboard
↕
Reports
↕
Reconciliation
```

No layer is allowed to maintain a contradictory version of the truth.
