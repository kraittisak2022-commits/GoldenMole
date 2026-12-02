# FlowAccount Mobile Responsive UX/UI & Layout Fix Design

**Date:** 2026-12-02  
**App:** `apps/flowaccount`  
**Target Viewports:** Mobile `375px–430px` (iOS Safari / Android Chrome) with zero visual/functional regressions on `md+` (`>= 768px`) desktop and `@media print`.

## 1. Intent & Chosen Direction
- **User Goal:** Make FlowAccount display accurately and feel clean, minimal, and effortless to use on mobile screens without layout overflow, clipped modals, overlapping sticky columns, or unwanted browser zoom.
- **Chosen Approaches (User-Approved):**
  - **Scope — Approach B (Fix Responsive & Polish Across All Pages):** Fix every mobile layout defect, horizontal overflow, modal clipping, signature overflow, broken mid-table sticky column, iOS Safari auto-zoom, and cramped control while **preserving the familiar scrollable table layout** across pages.
  - **Mobile Navigation — Clean Header + Hamburger Drawer (No Bottom Bar):** Maximize vertical viewport height on mobile for tables and forms by using a crisp top header with current page title + hamburger drawer listing all 10 navigation sections.

## 2. Approaches Considered
1. **Approach A — Full Mobile Card-View Rewrite + Bottom Nav:** Replace major tables (`LedgerPage`, `ReimbursementsPage`, `FuelPage`, `LandDealsPage`) with mobile card layouts and add a persistent bottom tab bar. Rejected by user because tables are faster to scan when scrollable cleanly and a bottom bar sacrifices vertical screen height.
2. **Approach B — System-Wide Responsive Polish + Clean Hamburger Drawer (Selected):** Fix the shared shell, UI primitives, modals, filters, print/slip signature blocks, and sticky table columns across all 13 pages so mobile `375px–430px` renders accurately with zero horizontal page overflow while preserving desktop & print fidelity.

## 3. Architecture & Concrete Changes

### 3.1 Mobile App Shell & Hamburger Drawer (`src/components/AppShell.tsx`)
- **Mobile Top Header (`md:hidden`):**
  - Sticky top header (`sticky top-0 z-30`) respecting iOS notch via `pt-[env(safe-area-inset-top)]`.
  - Left: `44px × 44px` (`min-h-11 min-w-11`) Hamburger menu button (`aria-label="เปิดเมนูนำทาง"`, `aria-expanded`) + Brand/Active Page title (`truncate` inside `min-w-0 flex-1`).
  - Right: Compact `min-h-11` Sign-Out icon button (`aria-label="ออกจากระบบ"`).
  - Removes the cramped 10-link inline horizontal strip from the mobile header.
- **Slide-Over Mobile Drawer (`md:hidden`):**
  - Accessible `role="dialog" aria-modal="true" aria-label="เมนูนำทาง"` drawer sliding from the left (`w-72 max-w-[85vw]`), with backdrop click-to-close, `Escape` key close, body scroll lock while open, safe-area top/bottom padding, and automatic close on route change.
  - Displays user identity (`displayName` + `role`), all 10 navigation items in exact menu order (`min-h-11` touch rows with icons and active highlight), and full-width `"ออกจากระบบ"` footer button.
- **Desktop (`md+`):** Keeps the existing `w-60` left sidebar and desktop header unchanged.
- **Root Containment:** Ensure `<div className="flex min-w-0 flex-1 flex-col">` and `<main className="min-w-0 flex-1 px-3 py-4 sm:p-6 print:p-0">` prevent child tables from expanding page width past `100vw`.

### 3.2 Shared UI Primitives (Zero iOS Safari Zoom + Mobile-Safe Modals & Tables)
- **`Input.tsx`, `Select.tsx`, `MoneyInput.tsx`:**
  - Switch default font size from `text-sm` to `text-base sm:text-sm` (`16px` on `< 640px` mobile to prevent iOS Safari focus zoom, keeping crisp `14px` on `sm+` desktop) unless overridden by `className`.
  - Apply `text-base sm:text-sm` to modal `<textarea>` controls (`LandDealFormModal.tsx`, `LandDealSellModal.tsx`).
- **`Modal.tsx`:**
  - Use compact mobile outer padding (`p-2.5 sm:p-4`) and inner padding (`px-4 py-3.5 sm:px-5 sm:py-4`).
  - Add `flex-wrap` and `pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:pb-4` to the modal `footer` so 3-button footers (`LandDealDetailModal`, `FuelSalesOutSection`) wrap cleanly on `375px` without horizontal overflow.
  - Keep `min-w-0` on modal header title so long titles never push the `×` close button out of bounds.
- **`DataTable.tsx`:**
  - Keep `overflow-x-auto` with smooth iOS momentum scroll (`[-webkit-overflow-scrolling:touch]`) and compact mobile cell padding (`px-3 py-2.5 sm:px-4 sm:py-3`) so more columns fit cleanly on `375px`.

### 3.3 Page-by-Page Mobile Overflow & Layout Fixes
1. **`DashboardPage.tsx`:**
   - Period mode `tablist`: change `flex-nowrap` → `flex-wrap` so both `"รายเดือน (ภาพรวมครบทุกหมวด)"` and `"ช่วงวันที่"` fit comfortably at `375px`.
   - Month selector: `min-w-0 flex-1` on `<Select>` instead of rigid `min-w-[10rem]`.
   - Breakdown card headers (`ค่าตอบแทนบุคลากร`, `ต้นทุนรถแมคโครและรถดั๊ม`, `ค่าใช้จ่ายทั่วไปแยกหมวดหมู่`, `จัดอันดับโครงสร้างต้นทุนหลัก`): add `flex-wrap gap-2` and `shrink-0 whitespace-nowrap` on right-hand `<Link>` actions, plus `whitespace-nowrap` on summary `<th>` headers.
2. **`FuelPage.tsx`:**
   - Month selector row: replace `flex-nowrap` with `flex-wrap items-center gap-2`, use `min-w-0 flex-1 sm:flex-initial sm:min-w-[10rem]` on `<Select>`, and drop/hide redundant trailing month label on `< sm` (`hidden sm:inline`) so the row never overflows `375px`.
3. **`LedgerPage.tsx`:**
   - Filter bar & Entry Modal category/payer rows: replace rigid `flex-nowrap` with `flex-col gap-2 sm:flex-row sm:items-center` (or `flex-wrap`) so `"จัดการหมวดหมู่"` / `"รายชื่อเบิกสำรองจ่าย →"` don't crush the `<Select>` to ~135px on mobile, and remove fixed `min-w-[190px]` wrapper constraints on mobile (`w-full sm:w-auto sm:min-w-[190px]`).
4. **`ReimbursementsPage.tsx` & `ReceiptGalleryModal.tsx`:**
   - Batch Approve Modal table wrapper: add `overflow-x-auto` alongside `max-h-72 overflow-y-auto` so the 4-column category table scrolls cleanly instead of clipping the `<select>` off the right edge.
   - `ReceiptGalleryModal.tsx`: ensure `min-h-11` (`44px`) footer buttons and `h-11 w-11` prev/next controls on mobile.
5. **`LandDealsPage.tsx` & `LandDealDetailModal.tsx`:**
   - Truncate Drive status badge (`max-w-full` + `<span className="truncate">`) so long emails never overflow `375px`.
   - In `LandDealDetailModal.tsx`, replace fixed `grid-cols-[8.5rem_1fr]` with responsive `grid-cols-1 gap-0.5 sm:grid-cols-[8.5rem_1fr] sm:gap-2` so key-value rows stay readable at `375px`.
   - In `LandDealFormModal.tsx`, keep 3-column parcel area grid clean with `min-w-0` and compact mobile padding.
6. **Slip & Report Signature Blocks (No Horizontal Overflow on `375px–430px`, Print Layout Preserved):**
   - `LivePayslipPanel.tsx`, `PayslipPage.tsx`, `TruckSlipPanel.tsx`: change fixed `w-44`/`w-40` signature lines inside `grid-cols-2 gap-8` to `grid-cols-1 gap-6 xs:grid-cols-2 xs:gap-4 sm:gap-8 print:grid-cols-2 print:gap-8` with responsive line width `w-full max-w-[10rem] sm:max-w-[11rem]`, and wrap slip earnings `<table>` in `overflow-x-auto`.
   - `PrintablePayrollTablePanel.tsx` & `ReportHeaderBlock.tsx`: change `grid-cols-3 gap-6` + `w-40` to `grid-cols-1 gap-6 sm:grid-cols-3 sm:gap-6 print:grid-cols-3 print:gap-6` with `w-full max-w-[10rem]` signature lines.
7. **Mid-Table `sticky left-0` Column Overlap Fix (`WorkSchedulePanel`, `NightGuardTablePanel`, `MonthlyPayrollPanel`, `TruckRentalPanel`, `ExcavatorMonthlyPanel`) & Fleet Mobile Controls:**
   - Scope mid-table `sticky left-0` cells (and sticky summary `colSpan` cells) to `md:sticky md:left-0` so mobile `< 768px` horizontal scrolling glides cleanly without the name column covering `#` / checkbox / vehicle-type columns or consuming half the screen.
   - `TruckRentalPanel.tsx`: replace overflowing `inline-flex flex-wrap` half-month segmented pill with `grid w-full grid-cols-2 gap-1 sm:inline-flex sm:w-auto` so both half-month tabs sit cleanly side-by-side on `375px`.
   - `SalaryAdvancesPanel.tsx`: add `min-w-0` to `<Card className="min-w-0 flex-1">`.
8. **`ClaimPage.tsx` Polish:**
   - Add `pt-[env(safe-area-inset-top)]` to the sticky top header and give the `"แอดมิน"` link a comfortable `min-h-11 inline-flex items-center px-2.5` touch target.

## 4. Non-Goals & Constraints
- Do NOT convert existing admin tables into separate mobile card components (user selected Approach B).
- Do NOT add a mobile bottom navigation bar (user selected Header + Hamburger Drawer only).
- Preserve all existing desktop layouts (`md+`), `@media print` A4/A5 print styles, and all 323+ existing Vitest tests.
- Must pass `npm run lint` (`--max-warnings 0`), `npm run build`, and `npm test`.
