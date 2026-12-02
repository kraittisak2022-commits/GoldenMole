# FlowAccount Mobile Responsive UX/UI & Layout Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans with superpowers:test-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every page, modal, form control, slip/report signature block, and scrollable table in `apps/flowaccount` display accurately and cleanly on `375px–430px` mobile viewports with a Hamburger Drawer shell (no bottom bar) and zero desktop or print regressions.

**Architecture:** Replace the cramped mobile top nav strip in `AppShell.tsx` with a sticky safe-area header + accessible slide-over Hamburger Drawer; upgrade shared form/modal/table primitives (`Input`, `Select`, `MoneyInput`, `Modal`, `DataTable`) to prevent iOS Safari zoom (`text-base sm:text-sm`) and footer clipping (`flex-wrap`); fix page-specific horizontal overflows (`DashboardPage`, `FuelPage`, `LedgerPage`, `ReimbursementsPage`, `LandDealsPage`, `LandDealDetailModal`, `ClaimPage`), responsive slip/report signature blocks (`print:` preserved), and scope mid-table `sticky left-0` columns to `md:sticky md:left-0`.

**Tech Stack:** React 18, TypeScript, Tailwind CSS 3, Lucide React icons, React Router 6, Vitest + React Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-02-mobile-responsive-polish-design.md`

## Global Constraints
- Preserve scrollable tables (Approach B — do NOT convert admin tables into separate card-view rewrites).
- Mobile navigation MUST be Clean Sticky Header + Hamburger Drawer (NO bottom navigation bar).
- Standard form controls (`Input`, `Select`, `MoneyInput`, modal textareas) MUST compute to `16px` (`text-base`) on `< 640px` mobile and `14px` (`sm:text-sm`) on desktop unless explicitly overridden via `className`.
- Desktop (`md+`) layout and `@media print` A4/A5 outputs MUST remain intact (`print:grid-cols-2` / `print:grid-cols-3` preserved on signature blocks).
- Must pass `npm run lint` (`--max-warnings 0`), `npm run build`, and full `npm test`.

## Review Focus
1. Opening the mobile Hamburger Drawer locks body scroll, renders all 10 nav items in exact order, closes on backdrop click / `Escape` / route navigation, and restores body scroll on unmount — pinned in Task 1 (`AppShell.test.tsx`).
2. `Input`, `Select`, and `MoneyInput` emit `text-base sm:text-sm` by default (preventing iOS Safari zoom) while still honoring explicit `className` text-size overrides (e.g. `ClaimPage`'s `text-base` without `sm:text-sm` conflict), and `Modal` footer wraps cleanly on 3+ buttons — pinned in Task 2 (`MobilePrimitives.test.tsx`).
3. `ReimbursementsPage` Batch Approve Modal table wrapper includes `overflow-x-auto` alongside `overflow-y-auto`, and `FuelPage` / `DashboardPage` / `LedgerPage` filter controls never use rigid `flex-nowrap` that overflows `375px` — pinned in Task 3.
4. Slip and report signature blocks (`LivePayslipPanel`, `PayslipPage`, `TruckSlipPanel`, `PrintablePayrollTablePanel`, `ReportHeaderBlock`) remove fixed `w-44`/`w-40` overflow widths on mobile while preserving `print:grid-cols-2` / `print:grid-cols-3` — pinned in Task 4 (`MobileSignatures.test.tsx`).
5. Mid-table sticky name cells in `WorkSchedulePanel`, `NightGuardTablePanel`, `MonthlyPayrollPanel`, `TruckRentalPanel`, and `ExcavatorMonthlyPanel` use `md:sticky md:left-0` (never unprefixed `sticky left-0`) so mobile horizontal scrolling never overlaps earlier columns — pinned in Task 5.

---

### Task 1: Mobile AppShell Header + Accessible Hamburger Drawer

**Files:**
- Modify: `src/components/AppShell.tsx`
- Create: `src/components/AppShell.test.tsx`

- [ ] **Step 1: Write failing tests in `src/components/AppShell.test.tsx`** verifying:
  - Mobile header renders Hamburger button (`aria-label="เปิดเมนูนำทาง"`), active page title, sign-out button, and does NOT render a bottom nav bar or cramped 10-link mobile header bar.
  - Clicking Hamburger opens `role="dialog" aria-modal="true" aria-label="เมนูนำทาง"` displaying user displayName/role and all 10 menu links in exact order (`แดชบอร์ด`, `รายรับ-รายจ่าย`, `เงินเดือน`, `ต้นทุนรถ`, `ซื้อน้ำมัน`, `เบิกสำรองจ่าย`, `ซื้อขายที่ดิน`, `สรุปรายรับ-จ่าย`, `รายงาน`, `ข้อมูลหลัก`).
  - Pressing `Escape`, clicking close/backdrop, or navigating to a link closes the drawer and unlocks `document.body.style.overflow`.
  - Print routes (`/payroll/1/payslip`, `/fleet/1/statement`) still bypass shell chrome.
- [ ] **Step 2: Run `npx vitest run src/components/AppShell.test.tsx`** — expect FAIL.
- [ ] **Step 3: Implement mobile sticky safe-area header + slide-over Hamburger Drawer in `src/components/AppShell.tsx`**.
- [ ] **Step 4: Run `npx vitest run src/components/AppShell.test.tsx`** — expect PASS.

---

### Task 2: Mobile-Safe UI Primitives (`Input`, `Select`, `MoneyInput`, `Modal`, `DataTable`, `ReceiptGalleryModal`) + `ClaimPage` Safe-Area

**Files:**
- Modify: `src/components/ui/Input.tsx`
- Modify: `src/components/ui/Select.tsx`
- Modify: `src/components/ui/MoneyInput.tsx`
- Modify: `src/components/ui/Modal.tsx`
- Modify: `src/components/ui/DataTable.tsx`
- Modify: `src/components/ReceiptGalleryModal.tsx`
- Modify: `src/pages/ClaimPage.tsx`
- Create: `src/components/ui/MobilePrimitives.test.tsx`

- [ ] **Step 1: Write failing tests in `src/components/ui/MobilePrimitives.test.tsx`** covering:
  - `Input`, `Select`, `MoneyInput` default to `text-base sm:text-sm` (and respect explicit `text-*` class override without duplicate `text-sm`).
  - `Modal` footer has `flex-wrap` and safe-area bottom padding; header title container has `min-w-0`.
  - `DataTable` renders compact mobile cell padding (`px-3 py-2.5 sm:px-4 sm:py-3`) inside `overflow-x-auto`.
  - `ReceiptGalleryModal` uses `min-h-11` action buttons and `h-11 w-11` prev/next controls.
  - `ClaimPage` sticky header carries `safe-area-inset-top` and `แอดมิน` link has `min-h-11`.
- [ ] **Step 2: Run `npx vitest run src/components/ui/MobilePrimitives.test.tsx`** — expect FAIL.
- [ ] **Step 3: Apply updates across all 7 files**.
- [ ] **Step 4: Run `npx vitest run src/components/ui/MobilePrimitives.test.tsx src/pages/ClaimPage.test.tsx`** — expect PASS.

---

### Task 3: Page Filter, Header, and Modal Mobile Overflow Fixes

**Files:**
- Modify: `src/pages/DashboardPage.tsx`
- Modify: `src/pages/FuelPage.tsx`
- Modify: `src/pages/LedgerPage.tsx`
- Modify: `src/pages/ReimbursementsPage.tsx`
- Modify: `src/pages/LandDealsPage.tsx`
- Modify: `src/components/LandDealDetailModal.tsx`
- Modify: `src/components/LandDealFormModal.tsx`
- Modify: `src/components/LandDealSellModal.tsx`
- Modify: `src/pages/ReimbursementsPage.test.tsx`
- Modify: `src/pages/FuelPage.test.tsx` (or dedicated assertion in existing page tests)

- [ ] **Step 1: Add failing mobile-overflow regression tests** in `src/pages/ReimbursementsPage.test.tsx` (Batch Approve Modal table wrapper includes `overflow-x-auto`) and `src/pages/FuelPage.test.tsx` (month filter row allows wrapping / `min-w-0` select without overflowing trailing text on mobile).
- [ ] **Step 2: Run targeted tests** — expect FAIL.
- [ ] **Step 3: Update all 8 page/modal files cleanly** (`DashboardPage`, `FuelPage`, `LedgerPage`, `ReimbursementsPage`, `LandDealsPage`, `LandDealDetailModal`, `LandDealFormModal`, `LandDealSellModal`).
- [ ] **Step 4: Run `npx vitest run src/pages/DashboardPage.test.tsx src/pages/FuelPage.test.tsx src/pages/LedgerPage.test.tsx src/pages/ReimbursementsPage.test.tsx src/pages/LandDealsPage.test.tsx`** — expect PASS.

---

### Task 4: Responsive Slip & Report Signature Blocks + Slip Table Overflow

**Files:**
- Modify: `src/components/LivePayslipPanel.tsx`
- Modify: `src/pages/PayslipPage.tsx`
- Modify: `src/components/TruckSlipPanel.tsx`
- Modify: `src/components/PrintablePayrollTablePanel.tsx`
- Modify: `src/components/reports/ReportHeaderBlock.tsx`
- Create: `src/components/reports/MobileSignatures.test.tsx`

- [ ] **Step 1: Write failing tests in `src/components/reports/MobileSignatures.test.tsx`** verifying:
  - `ReportSignatureBlock` stacks on mobile (`grid-cols-1 sm:grid-cols-3 print:grid-cols-3`) and uses responsive `w-full max-w-[10rem]` lines (no fixed `w-40`).
  - `PayslipPage` signature grid uses responsive `w-full max-w-[10rem]` lines and preserves `print:grid-cols-2`.
- [ ] **Step 2: Run `npx vitest run src/components/reports/MobileSignatures.test.tsx`** — expect FAIL.
- [ ] **Step 3: Update all 5 slip/report components** (responsive signature grids with `print:` preservation + `overflow-x-auto` around slip earnings tables).
- [ ] **Step 4: Run `npx vitest run src/components/reports/MobileSignatures.test.tsx src/components/LivePayslipPanel.test.tsx src/pages/PayslipPage.test.tsx src/components/PrintablePayrollTablePanel.test.tsx`** — expect PASS.

---

### Task 5: Scope Mid-Table `sticky left-0` Columns to `md+` & Polish Fleet/Payroll Mobile Controls

**Files:**
- Modify: `src/components/WorkSchedulePanel.tsx`
- Modify: `src/components/NightGuardTablePanel.tsx`
- Modify: `src/components/MonthlyPayrollPanel.tsx`
- Modify: `src/components/TruckRentalPanel.tsx`
- Modify: `src/components/ExcavatorMonthlyPanel.tsx`
- Modify: `src/components/SalaryAdvancesPanel.tsx`
- Create: `src/components/MobileTableSticky.test.tsx`

- [ ] **Step 1: Write failing test in `src/components/MobileTableSticky.test.tsx`** asserting:
  - `MonthlyPayrollPanel` name header/cell uses `md:sticky md:left-0` (no bare `sticky` / `left-0` on mobile).
  - `TruckRentalPanel` half-month selector uses mobile 2-column grid (`grid-cols-2`) and name column uses `md:sticky md:left-0`.
  - `NightGuardTablePanel` name column uses `md:sticky md:left-0`.
- [ ] **Step 2: Run `npx vitest run src/components/MobileTableSticky.test.tsx`** — expect FAIL.
- [ ] **Step 3: Update all 6 fleet/payroll panels** (`md:sticky md:left-0` on mid-table sticky cells, responsive `TruckRentalPanel` half-month control, `min-w-0` on `SalaryAdvancesPanel`).
- [ ] **Step 4: Run `npx vitest run src/components/MobileTableSticky.test.tsx src/components/WorkSchedulePanel.test.tsx src/components/NightGuardTablePanel.test.tsx src/components/ExcavatorMonthlyPanel.test.tsx src/pages/FleetPage.test.tsx`** — expect PASS.

---

### Task 6: Independent Code Review & Full Fresh Verification

- [ ] **Step 1: Dispatch independent `research` Code Reviewer subagent (`pro`)** to audit all changes against the Spec, Global Constraints, and Review Focus.
- [ ] **Step 2: Fix any Critical/Important findings via TDD (RED -> GREEN)**.
- [ ] **Step 3: Run fresh `npm run lint`, `npm run build`, and full `npm test`** — confirm 0 errors, 0 warnings, and 100% passing tests.
