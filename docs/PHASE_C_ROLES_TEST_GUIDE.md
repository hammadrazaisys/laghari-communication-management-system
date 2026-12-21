# Phase C — Roles, Permissions & Branch Isolation Test Guide

**Date:** 2026-12-21  
**Backend Verified:** `http://localhost:4010/api/v1`  
**Result:** **19 / 19 automated API checks PASSED**  
**Database State After Cleanup:** `branches: 0`, `users: 1` (`admin` — `SUPER_ADMIN`)

---

## 1. Roles & Permissions Overview

| Role | Branch Scope | Can Access | Blocked From |
| :--- | :--- | :--- | :--- |
| **`SUPER_ADMIN`** | `ALL` (read-only for operational writes) or any specific branch | Manage branches, users (`ADMIN` & `SALES`), business settings, counters, accounts, Easy Load vendors/packages, settlements, all branch reports & audit logs | Posting operational transactions while `branchId = ALL` |
| **`ADMIN`** | Assigned branch only | Manage assigned branch operations: inventory, purchases, suppliers, customers, POS, sales, returns, money services, easy load, expenses, shifts, handovers, branch reports | Other branches, `PUT /settings`, managing other `ADMIN` or `SUPER_ADMIN` accounts |
| **`SALES`** | Assigned branch only | POS checkout, customers, money services & easy load (within authorized till), shift open/close/cash count, expenses (within active shift), handovers, sales history | Creating branches/users, `PUT /settings`, other branches, management-only approvals |

---

## 2. Actual Automated Test Results (19/19 PASS)

| # | Test Case | Expected | Actual | Status |
| :---: | :--- | :--- | :--- | :---: |
| 1 | `SUPER_ADMIN` login (`admin`) | HTTP 200 + JWT | HTTP 200, `role=SUPER_ADMIN` | **PASS** |
| 2 | Create Branch 1 (`PHC-BR1`) | HTTP 201 | HTTP 201 | **PASS** |
| 3 | Create Branch 2 (`PHC-BR2`) | HTTP 201 | HTTP 201 | **PASS** |
| 4 | Create `ADMIN` (`phc_admin1`) | HTTP 201 | HTTP 201 | **PASS** |
| 5 | Create `SALES` (`phc_sales1`) | HTTP 201 | HTTP 201 | **PASS** |
| 6 | Create `ADMIN` (`phc_admin2`) | HTTP 201 | HTTP 201 | **PASS** |
| 7 | Create `SALES` (`phc_sales2`) | HTTP 201 | HTTP 201 | **PASS** |
| 8 | `ADMIN` login (`phc_admin1`) | HTTP 200 + JWT | HTTP 200 | **PASS** |
| 9 | `SALES` login (`phc_sales1`) | HTTP 200 + JWT | HTTP 200 | **PASS** |
| 10 | `ADMIN` session refresh (`GET /auth/me`) | HTTP 200 | HTTP 200 | **PASS** |
| 11 | `ADMIN` blocked from `PUT /settings` | HTTP 403 | HTTP 403 | **PASS** |
| 12 | `SALES` blocked from `PUT /settings` | HTTP 403 | HTTP 403 | **PASS** |
| 13 | `SALES` blocked from `POST /branches` | HTTP 403 | HTTP 403 | **PASS** |
| 14 | `SALES` blocked from `POST /users` | HTTP 403 | HTTP 403 | **PASS** |
| 15 | `ADMIN1` blocked from Branch 2 write (`POST /counters`) | HTTP 403 | HTTP 403 | **PASS** |
| 16 | `SUPER_ADMIN` `ALL` scope blocked from operational write | HTTP 4xx | HTTP 400 | **PASS** |
| 17 | Inactive user login rejected (`phc_sales2`) | HTTP 401/403 | HTTP 403 | **PASS** |
| 18 | Logout succeeds (`POST /auth/logout`) | HTTP 200 | HTTP 200 | **PASS** |
| 19 | Revoked token rejected after logout (`GET /auth/me`) | HTTP 401 | HTTP 401 | **PASS** |

---

## 3. Step-by-Step Manual Testing Instructions

1. **Super Admin Workflow:**
   - Open `http://localhost:3000` and log in as `admin` (`SUPER_ADMIN`).
   - Create two branches (e.g., `Branch A` and `Branch B`) from **Branches**.
   - Create one `ADMIN` and one `SALES` user for each branch from **Users**.
   - Switch branch selector to **`ALL`** — confirm you can view reports/data across branches, and operational posting requires choosing a specific branch.
2. **Admin Branch Isolation:**
   - Log in as `Branch A` Admin. Confirm only `Branch A` data is visible and settings edits are restricted.
3. **Sales Portal:**
   - Log in as `Branch A` Sales. Confirm POS, shift, and customer screens load cleanly while **Branches**, **Users**, and **Settings** management are hidden/blocked.
4. **Session & Inactive User:**
   - Reload the page (`F5`) — confirm session persists via `/auth/me`.
   - Log out — confirm redirecting to login and old token cannot access APIs.
   - Mark a user `INACTIVE` as `SUPER_ADMIN` — confirm login is rejected (`HTTP 403`).

---

## 4. Simple Explanation for Client Demonstrations

> Laghari Communication has three clear security levels: **Owner/Super Admin** sees the whole business across all shops, **Branch Manager/Admin** runs only their own shop, and **Cashier/Sales** handles daily sales and money services inside their own shift. Every action is protected on the server — even if someone tries to open another branch's data or log in with a deactivated account, the system blocks it automatically and keeps a clean audit trail.
