# Spec: Monthly Printable Expense Reports (`/reports`)

## Objective
เพิ่มเมนู **รายงาน** (`/reports`) ในระบบ FlowAccount เพื่อให้ผู้บริหารและฝ่ายบัญชีสามารถตรวจสอบและสั่งพิมพ์ (Print / Save as PDF ขนาด A4) ข้อมูลรายจ่ายประจำเดือนเก็บเข้าแฟ้มได้อย่างละเอียด ครบถ้วน และถูกต้องตรงตามหลักบัญชีของระบบ (ไม่นับซ้ำ) โดยประกอบด้วย 2 รายงานหลัก:
1. **รายงานรวมรายจ่ายทั้งหมดประจำเดือน** — สรุปและแจกแจงรายละเอียดครบทั้ง 4 หมวดต้นทุนหลัก (ค่าแรงและเงินเดือน, ต้นทุนรถแมคโครและรถดั๊ม, ค่าน้ำมันเชื้อเพลิงสุทธิ, ค่าใช้จ่ายทั่วไปแยกหมวดหมู่และรายรายการ) พร้อมตารางกระทบยอดสมุดบัญชีรายรับ-รายจ่าย
2. **รายงานรายจ่ายแยกตามทีม (ทีม A, ทีม B, และ ทีม A และ B)** — สรุปยอดจ่ายแยกแต่ละทีม การหารครึ่งรายการ `A และ B` (50:50) ยอดสุทธิที่แต่ละทีมรับผิดชอบ (`shareA`, `shareB`) ตารางสรุปแยกตามหมวดหมู่ของแต่ละทีม และตารางรายการย่อยเรียงตามวันที่ครบทุกทีม

## Tech Stack
- React 18.2 + TypeScript 5.2 + Vite 5
- React Router DOM 6.30
- Tailwind CSS 3.4 + `@media print` A4 stylesheet
- Lucide React icons
- Vitest 4 + React Testing Library 16

## Commands
```bash
Build: npm run build
Test: npm test
Lint: npm run lint
Dev: npm run dev
```

## Project Structure
```text
src/lib/monthlyReport.ts        → Pure calculation & aggregation engine for Report 1 & Report 2
src/lib/monthlyReport.test.ts   → Unit tests for totals, zero-duplication, chronological sorting, and A/B/AB split
src/pages/ReportsPage.tsx       → Printable monthly reports UI (Report 1, Report 2, Combined pack)
src/pages/ReportsPage.test.tsx  → Component & interaction tests for ReportsPage
src/components/AppShell.tsx     → Main navigation menu entry ("รายงาน")
src/App.tsx                     → `/reports` route registration
src/styles/index.css            → `@media print` A4 page/table pagination rules
```

## Code Style
- Pure domain calculations live in `src/lib/` with deterministic outputs and zero side effects.
- Monetary values formatted via `formatMoney(n)` (`tabular-nums`) and Thai words via `bahtText(n)`.
- Chronological ascending order (`YYYY-MM-01` → end of month) for printable line-item tables.

```ts
export interface TeamExpenseSection {
  team: LedgerPaidBy;
  label: string;
  items: MonthlyLedgerReportItem[];
  totalAmount: number;
}
```

## Testing Strategy
- **Unit tests (`src/lib/monthlyReport.test.ts`):** Verify 4-pillar grand total matches `buildMonthlyOverview`, payroll/fleet/fuel/general line items sum to exact section totals, and `A` / `B` / `AB` totals, category matrix, and `shareA` / `shareB` (50:50 split) reconcile with `sumPaidByTotals`.
- **Component tests (`src/pages/ReportsPage.test.tsx`):** Verify switching between Report 1 (`รายงานรวมรายจ่ายทั้งหมด`), Report 2 (`รายจ่ายแยกทีม A / B / A และ B`), and Combined mode, month selection (`?month=YYYY-MM`), team filter, accurate numbers rendered, and `window.print()` invocation.

## Boundaries
- **Always:** Reuse `buildMonthlyOverview`, `buildPayrollLedgerEntries`, `mergeLedgerWithPayroll`, and `sumPaidByTotals` so numbers match Dashboard, Ledger, and Categories 100%; run `npm test`, `npm run lint`, and `npm run build`.
- **Ask first:** Changing database schema or altering existing calculation formulas in `overviewCalc.ts` or `ledgerPaidBy.ts`.
- **Never:** Double-count excavator reference driver wages or duplicate payroll/fuel rows in general expenses; never hide inactive team tabs during full-report printing.

## Success Criteria
- มีเมนู **รายงาน** (`/reports`) ในแถบเมนูหลักทั้งเดสก์ท็อปและมือถือ
- รายงานที่ 1 แสดงยอดรวมรายจ่ายทั้งสิ้นตรงกับหน้าแดชบอร์ด 100% พร้อมตารางแจกแจงรายบรรทัดครบทั้ง 4 หมวดหลัก และกระทบยอดสมุดบัญชี
- รายงานที่ 2 แสดงยอดรายจ่ายแยก **ทีม A**, **ทีม B**, และ **ทีม A และ B** พร้อมคำนวณแบ่งครึ่ง `A และ B` เข้า `ทีม A` และ `ทีม B` อย่างถูกต้อง มีตารางสรุปตามหมวดหมู่และรายการย่อยเรียงตามวันที่ครบทุกทีม
- รองรับการสั่งพิมพ์ (`window.print()`) แบบ A4 หัวตารางซ้ำทุกหน้า แถวไม่ขาดกลางหน้า และซ่อนปุ่มควบคุมอัตโนมัติขณะพิมพ์
