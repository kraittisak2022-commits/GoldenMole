# Spec: Pay-Cycle Cutoff & Payment Dates (16th and 1st) in `รายรับ-รายจ่าย`

## Objective
1. **Menu & Page Name Swap:**
   - `/ledger` (`LedgerPage`) → **`บัญชีบริษัท`** (all scheduled company income/expenses by work month, grouped by category and Team A·B·AB).
   - `/company-ledger` (`CompanyLedgerPage`) → **`รายรับ-รายจ่าย`** (actual cashflow passbook with opening balance, running balance, and month-end closing rollover).
2. **Pay-Cycle Cutoff & Actual Payment Dates (`วันที่ 16 และ วันที่ 1 ของเดือนถัดไป`):**
   - Only include payroll and vehicle rental/excavator costs in **`รายรับ-รายจ่าย`** (`/company-ledger`) once marked **`จ่ายแล้ว / รับแล้ว`** (`paidOnly: true`).
   - Record those paid entries in **`รายรับ-รายจ่าย`** (`dateMode: 'payment_date'`) on their actual payout dates:
     - **Period `1–15` (`YYYY-MM`):** Paid on **`YYYY-MM-16`** (e.g., `1–15/11/69` → `16/11/69` / `2026-11-16`).
     - **Period `16–สิ้นเดือน` (`YYYY-MM`):** Paid on **`${shiftMonth(YYYY-MM, 1)}-01`** (e.g., `16–30/11/69` → `01/12/69` / `2026-12-01`).
     - **Monthly permanent staff & monthly excavators (`YYYY-MM`):** Paid on **`${shiftMonth(YYYY-MM, 1)}-01`** (e.g., `1–30/11/69` → `01/12/69` / `2026-12-01`).
   - Keep **`บัญชีบริษัท`** (`/ledger`), **`แดชบอร์ด`**, **`สรุปรายรับ-จ่าย`**, and **`รายงานประจำเดือน`** using default `dateMode: 'work_period'` so costs remain attributed to the month worked.
   - Include the work-period range (`1–15/11/69`, `16–30/11/69`, `1–30/11/69`) in `payment_date` descriptions and link `หน้าเงินเดือน` / `หน้าต้นทุนรถ` on `CompanyLedgerPage` to the originating work month (`2026-11`), even when displayed in next month's passbook (`2026-12`).

## Commands
- Test: `npm test`
- Lint: `npm run lint`
- Build: `npm run build`

## Success Criteria
- [x] `AppShell`, `LedgerPage` (`บัญชีบริษัท`), and `CompanyLedgerPage` (`รายรับ-รายจ่าย`) reflect swapped names.
- [x] `MonthlyPayrollPanel` provides inline `จ่ายแล้ว` checkboxes per employee.
- [ ] `buildPayrollLedgerEntries`, `buildExcavatorLedgerEntries`, and `buildPaidTruckRentalLedgerEntries` support `dateMode: 'payment_date'` emitting `YYYY-MM-16` for `1-15` and `nextMonth-01` for `16-end` and `monthly`.
- [ ] `CompanyLedgerPage` requests `{ paidOnly: true, dateMode: 'payment_date' }` (and `includePaidTrucks: true`) and routes `หน้าเงินเดือน` / `หน้าต้นทุนรถ` links to the entry's work `monthKey`.
- [ ] Full test suite, ESLint, and Vite production build pass with zero errors/warnings.
