# Company Ledger Main Account Expense Toggle & Reconciliation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an expense-only "เข้าบัญชีหลัก" toggle per row on `/company-ledger` (mode 2: unchecked by default, income auto-included), persist selected IDs per month in Supabase (`fa_company_ledger_closings.main_account_entry_ids`), and surface the live main-account balance, variance (`ยอดคลาดเคลื่อน`), and reconciliation filter views without altering `/wallet` calculations.

**Architecture:** Persist `main_account_entry_ids` (JSONB string array of checked expense `entry.id`s per `month_key`) on `fa_company_ledger_closings` with graceful `localStorage` fallback so manual, reimbursement, payroll, salary-advance, and fleet rows all work uniformly. Compute main-account totals, running balance, and variance as an additive layer inside `buildCompanyLedgerTimeline` (`src/lib/companyLedger.ts`), keeping `closingBalance` and `buildWalletTimeline` unchanged.

**Tech Stack:** React 18, TypeScript, Tailwind CSS, Vitest + Testing Library, Supabase Postgres (`fa_company_ledger_closings`).

**Spec:** `docs/superpowers/specs/2026-12-04-company-ledger-main-account-design.md`

## Global Constraints

- Mode 2 default: every expense row starts unchecked (`inMainAccount = false`); every income row is automatically included (`inMainAccount = true`) with NO toggle button.
- Supports all expense origins (`company_direct`, `reimbursement_repaid`, `payroll`, `salary_advance`, `fleet`).
- Must NOT alter `closingBalance`, month-to-month auto carryover, or `/wallet` (`buildWalletTimeline`) numbers.
- Persistence uses `fa_company_ledger_closings.main_account_entry_ids jsonb NOT NULL DEFAULT '[]'::jsonb` with `localStorage` fallback when column/table is unavailable.
- Toggle buttons lock when `activeMonth.isClosed === true` (consistent with existing inline edit lock).

## Review Focus

1. **No clobbering across closing writes:** Saving opening override, wallet opening split, month cutoff, or reopening a month must preserve existing `mainAccountEntryIds` (pinned in Task 3).
2. **Stale/deleted expense IDs ignored:** An ID stored in `mainAccountEntryIds` that no longer exists in that month's expense rows must not inflate `mainAccountExpenseCount` or distort totals (pinned in Task 2).
3. **Income rows strictly auto-included and button-free:** Putting an income ID in `mainAccountEntryIds` never counts it as expense, income always has `inMainAccount: true`, and UI renders a static badge (no button) on income rows (pinned in Task 2 & Task 4).
4. **Sequential/optimistic toggle integrity:** Toggling multiple expenses rapidly preserves all selected IDs without race-overwriting previous clicks, and rolls back cleanly on save error (pinned in Task 4).
5. **Graceful column/table fallback:** When Supabase returns missing table (`PGRST205`/`42P01`) or missing column (`42703`/`PGRST204`), `companyLedgerClosings` falls back cleanly to `localStorage` without throwing (pinned in Task 3).

---

### Task 1: Add `main_account_entry_ids` column to `fa_company_ledger_closings`

**Files:**
- Database migration via Supabase MCP `apply_migration` on project `cocvespahjymyrvmqzcs`

**Interfaces:**
- Produces: Postgres column `public.fa_company_ledger_closings.main_account_entry_ids jsonb NOT NULL DEFAULT '[]'::jsonb`

- [ ] **Step 1: Apply additive migration**
  Run `apply_migration` (`name: "add_company_ledger_main_account_entry_ids"`) with:
  ```sql
  ALTER TABLE public.fa_company_ledger_closings
  ADD COLUMN IF NOT EXISTS main_account_entry_ids jsonb NOT NULL DEFAULT '[]'::jsonb;
  ```
- [ ] **Step 2: Verify column exists**
  Run `execute_sql` querying `information_schema.columns` for `table_name = 'fa_company_ledger_closings'` and `column_name = 'main_account_entry_ids'`.
  Expected: 1 row with `data_type = 'jsonb'`, `is_nullable = 'NO'`.

---

### Task 2: Compute Main-Account Totals, Running Balance & Variance in `src/lib/companyLedger.ts`

**Files:**
- Modify: `src/lib/companyLedger.ts`
- Test: `src/lib/companyLedger.test.ts`

**Interfaces:**
- Produces on `FaCompanyLedgerClosing`:
  `mainAccountEntryIds?: string[];`
- Produces on `CompanyPassbookRow`:
  `inMainAccount: boolean;`
  `mainAccountRunningBalance: number;`
- Produces on `CompanyMonthSummary`:
  `mainAccountEntryIds: string[];`
  `mainAccountExpense: number;`
  `mainAccountExpenseCount: number;`
  `pendingMainExpense: number;`
  `pendingMainExpenseCount: number;`
  `mainAccountClosingBalance: number;`
  `mainAccountVariance: number;`
  `mainAccountCashVariance: number | null;`

- [ ] **Step 1: Write failing unit tests in `src/lib/companyLedger.test.ts`**
  Add tests verifying:
  - Default mode 2: when `mainAccountEntryIds` is omitted/empty, all income rows have `inMainAccount: true`, all expense rows have `inMainAccount: false`, `mainAccountExpense === 0`, `pendingMainExpense === expense`, `mainAccountClosingBalance === openingBalance + income`, `mainAccountVariance === expense`.
  - Selective expense check-off (including derived `payroll` / `fleet` rows): only checked expenses subtract from `mainAccountRunningBalance` and `mainAccountClosingBalance`; `pendingMainExpense` equals unchecked expense sum; `mainAccountVariance === mainAccountClosingBalance - closingBalance === pendingMainExpense`; `closingBalance` remains unchanged.
  - Review Focus #2 & #3: stale/deleted IDs and income IDs inside `mainAccountEntryIds` are ignored when computing `mainAccountExpense`, `mainAccountExpenseCount`, and `mainAccountEntryIds` (normalized to valid unique expense IDs present in that month).
  - `mainAccountCashVariance` equals `actualCashBalance - mainAccountClosingBalance` when `actualCashBalance != null`, else `null`.

- [ ] **Step 2: Run test to verify RED**
  Run: `npx vitest run src/lib/companyLedger.test.ts`
  Expected: FAIL on missing new fields.

- [ ] **Step 3: Implement main-account calculation in `src/lib/companyLedger.ts`**
  Update `FaCompanyLedgerClosing`, `CompanyPassbookRow`, `CompanyMonthSummary`, and `buildCompanyLedgerTimeline` loop to track `mainRunning` alongside `running`, normalize `mainIdSet` from `closing?.mainAccountEntryIds`, ignore non-expense / stale IDs, and emit all new summary metrics without altering `closingBalance` or `previousClosing`.

- [ ] **Step 4: Run test to verify GREEN**
  Run: `npx vitest run src/lib/companyLedger.test.ts src/lib/walletCalc.test.ts`
  Expected: PASS (both `companyLedger.test.ts` and `walletCalc.test.ts` green).

---

### Task 3: Persist `mainAccountEntryIds` Safely in `src/data/companyLedgerClosings.ts`

**Files:**
- Modify: `src/data/companyLedgerClosings.ts`
- Test: `src/data/companyLedgerClosings.test.ts`

**Interfaces:**
- Consumes: `FaCompanyLedgerClosing` (from Task 2)
- Produces:
  ```ts
  export async function saveCompanyLedgerMainAccountEntryIds(input: {
    monthKey: string;
    entryIds: string[];
    existing?: FaCompanyLedgerClosing | null;
  }): Promise<FaCompanyLedgerClosing>
  ```
  And updates `closeCompanyLedgerMonth` to accept optional `mainAccountEntryIds?: string[]` (or `existing?: FaCompanyLedgerClosing | null`), while `saveCompanyLedgerOpeningOverride`, `saveWalletOpeningSplit`, and `reopenCompanyLedgerMonth` preserve `prev?.mainAccountEntryIds ?? []`.

- [ ] **Step 1: Write failing unit tests in `src/data/companyLedgerClosings.test.ts`**
  Add tests verifying:
  - `saveCompanyLedgerMainAccountEntryIds` deduplicates/trims IDs, upserts `main_account_entry_ids` to `fa_company_ledger_closings`, preserves existing `openingOverride`, `openingCashBalance`, `actualCashBalance`, `notes`, and maps returned `main_account_entry_ids` into `mainAccountEntryIds`.
  - Review Focus #1: `saveCompanyLedgerOpeningOverride`, `saveWalletOpeningSplit`, `closeCompanyLedgerMonth`, and `reopenCompanyLedgerMonth` preserve `mainAccountEntryIds`.
  - Review Focus #5: when Supabase returns missing-column error (`42703` or `PGRST204` mentioning `main_account_entry_ids`) or missing-table error (`PGRST205`), `saveCompanyLedgerMainAccountEntryIds` and `listCompanyLedgerClosings` fall back cleanly to `localStorage` and still merge stored `mainAccountEntryIds`.

- [ ] **Step 2: Run test to verify RED**
  Run: `npx vitest run src/data/companyLedgerClosings.test.ts`
  Expected: FAIL (`saveCompanyLedgerMainAccountEntryIds` not defined).

- [ ] **Step 3: Implement persistence & fallback in `src/data/companyLedgerClosings.ts`**
  Add `normalizeIdArray`, extend `mapRow` and `toDbRow`, detect missing-column error on `main_account_entry_ids` to fallback-merge localStorage seamlessly, implement `saveCompanyLedgerMainAccountEntryIds`, and preserve `mainAccountEntryIds` in all other save helpers.

- [ ] **Step 4: Run test to verify GREEN**
  Run: `npx vitest run src/data/companyLedgerClosings.test.ts`
  Expected: PASS.

---

### Task 4: Expense-Only "เข้าบัญชีหลัก" Toggle, Filter & Variance Summary on `CompanyLedgerPage.tsx`

**Files:**
- Modify: `src/pages/CompanyLedgerPage.tsx`
- Test: `src/pages/CompanyLedgerPage.test.tsx`

**Interfaces:**
- Consumes: Task 2 `CompanyMonthSummary` / `CompanyPassbookRow` fields and Task 3 `saveCompanyLedgerMainAccountEntryIds`.

- [ ] **Step 1: Write failing integration tests in `src/pages/CompanyLedgerPage.test.tsx`**
  Add tests verifying:
  - Default mode 2: expense rows (manual, reimbursement repaid, derived payroll, salary advance, fleet) each render a button `เข้าบัญชีหลัก` (`aria-pressed="false"`), while income rows render `เข้าอัตโนมัติ` with NO toggle button.
  - Clicking `+ เข้าบัญชีหลัก` on an expense row toggles it to `เข้าบัญชีหลักแล้ว` (`aria-pressed="true"`), calls `saveCompanyLedgerMainAccountEntryIds`, updates `ยอดคงเหลือบัญชีหลัก` and `ยอดคลาดเคลื่อน` live, and clicking again unchecks it cleanly.
  - Rapid toggles on two different expense rows keep both checked (no race clobbering) and roll back cleanly if save rejects (Review Focus #4).
  - Filter pills `ทั้งหมด` / `เข้าบัญชีหลักแล้ว` / `ยังไม่เข้าบัญชีหลัก` filter rows accurately, and `เข้าบัญชีหลักแล้ว` shows the main-account running balance column ending at `mainAccountClosingBalance`.
  - Bulk actions `นำรายจ่ายทั้งหมดเข้าบัญชีหลัก` and `ล้างการเลือก` update all expense rows for the active month.
  - Month cutoff (`ตัดรอบสิ้นเดือน`) preserves `mainAccountEntryIds` and disables expense toggles while closed; cutoff modal & reconciliation bar show comparison vs main-account balance when `actualCashBalance` is entered.

- [ ] **Step 2: Run test to verify RED**
  Run: `npx vitest run src/pages/CompanyLedgerPage.test.tsx`
  Expected: FAIL on missing main-account UI elements.

- [ ] **Step 3: Implement UI in `src/pages/CompanyLedgerPage.tsx`**
  - Add `mainAccountFilter: 'all' | 'in_main' | 'pending_main'` state (reset on month switch).
  - Add optimistic serialized `persistMainAccountIds` helper using a ref to always compute next IDs against latest pending state, calling `saveCompanyLedgerMainAccountEntryIds`, recording audit log, and rolling back on error.
  - Add compact **Main Account Reconciliation Summary Card/Strip** inside the top summary card showing:
    - `ยอดคงเหลือบัญชีหลัก` (`openingBalance + income - mainAccountExpense`)
    - `รายจ่ายเข้าบัญชีหลักแล้ว` (`mainAccountExpenseCount / expenseCount รายการ · mainAccountExpense บาท`)
    - `ยอดคลาดเคลื่อน (รายจ่ายยังไม่เข้าบัญชีหลัก)` (`pendingMainExpense` บาท · `pendingMainExpenseCount` รายการ) + clickable shortcut to filter `ยังไม่เข้าบัญชีหลัก`
    - Quick bulk buttons (`นำรายจ่ายทั้งหมดเข้าบัญชีหลัก` / `ล้างการเลือก`) when `!activeMonth.isClosed`
    - When `actualCashBalance != null`, also show `เทียบยอดบัญชีหลัก` variance pill.
  - Add filter pills `บัญชีหลัก`: `ทั้งหมด`, `เข้าบัญชีหลักแล้ว`, `ยังไม่เข้าบัญชีหลัก (N)`.
  - Add `บัญชีหลัก` column to the statement table:
    - Income row: non-clickable badge `เข้าอัตโนมัติ`
    - Expense row: toggle button (`aria-label={`เข้าบัญชีหลัก ${displayDesc}`}`, `aria-pressed={row.inMainAccount}`, disabled when `activeMonth.isClosed`), styled crisp emerald when checked (`เข้าบัญชีหลักแล้ว`) and subtle outline when unchecked (`เข้าบัญชีหลัก`).
  - When `mainAccountFilter === 'in_main'` (and no other filters), display running `row.mainAccountRunningBalance` and footer ending at `activeMonth.mainAccountClosingBalance`.
  - Pass `mainAccountEntryIds: activeMonth.closing?.mainAccountEntryIds` into `closeCompanyLedgerMonth`.

- [ ] **Step 4: Run full verification**
  Run:
  ```powershell
  npx eslint src/lib/companyLedger.ts src/lib/companyLedger.test.ts src/data/companyLedgerClosings.ts src/data/companyLedgerClosings.test.ts src/pages/CompanyLedgerPage.tsx src/pages/CompanyLedgerPage.test.tsx; if ($LASTEXITCODE -eq 0) { npm run build }; if ($LASTEXITCODE -eq 0) { npx vitest run src/lib/companyLedger.test.ts src/lib/walletCalc.test.ts src/data/companyLedgerClosings.test.ts src/pages/CompanyLedgerPage.test.tsx src/pages/WalletPage.test.tsx }
  ```
  Expected: 0 ESLint errors/warnings, clean `tsc --noEmit && vite build`, all tests passing 100%.
