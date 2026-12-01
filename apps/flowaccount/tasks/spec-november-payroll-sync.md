# Spec: Sync GoldenMole Wage & Leave (`ค่าแรง/ลา`) into FlowAccount November Payroll (`2026-11`)

## Objective
ดึงข้อมูลการลงเวลาทำงาน ค่าแรงคนขับรถแม็คโคร วันลา OT ค่าจ้างพิเศษ และเงินเบิกล่วงหน้า จากฐานข้อมูลเว็บหลัก (`https://www.goldenmole.pro/` — ตาราง `employees` และ `transactions` หมวด `Labor`, `Leave`, `Vehicle`) มาใส่ในเมนู **เงินเดือน (`/payroll`) > เดือนพฤศจิกายน (`2026-11`)** ของ `apps/flowaccount` โดยอัตโนมัติและสามารถกดซิงก์อัปเดตซ้ำแบบ Idempotent ได้ตลอดเวลา โดยข้อมูลเชื่อมต่อไปยังตารางคนงานรายวัน (งวด 1 `1–15` / งวด 2 `16–30`), พนักงานรายเดือน, สลิปเงินเดือน, สมุดรายรับ-รายจ่าย และรายงานประจำเดือนครบถ้วนโดยไม่ซ้ำซ้อน

## Assumptions Surfaced & Verified Against Live DB
1. `apps/flowaccount` และเว็บหลัก `https://www.goldenmole.pro/` ใช้ฐานข้อมูล Supabase โปรเจกต์เดียวกัน (`employees`, `transactions` อยู่ร่วมกับ `fa_employees`, `fa_work_logs`, `fa_work_period_summaries`, `fa_salary_advances`)
2. ในเดือนพฤศจิกายน 2569 (`2026-11`) ข้อมูลการมาทำงานและลางานบนเว็บหลักถูกบันทึกใน `transactions`:
   - พนักงานท่าทรายและคนขับรถที่เช็คชื่อผ่านเมนูค่าแรง/ลา หรือเช็คชื่อมือถือ: `category = 'Labor'`, `labor_status = 'Work'` (`employee_ids`, `work_type`, `work_type_by_employee`, `special_amount`)
   - คนขับรถแม็คโครที่บันทึกผ่านงานใช้รถประจำวัน: `category = 'Vehicle'`, `driver_id` (`work_type = 'FullDay' | 'HalfDay'`)
   - วันลางาน (ลากิจ/ลาป่วย ทั้งวันเดียวและหลายวันต่อเนื่อง): `category = 'Leave'` หรือ `type = 'Leave'` หรือ `labor_status = 'Leave'` (`employee_ids`, `leave_days`, `leave_reason`)
   - OT และเบิกล่วงหน้า (เมื่อมีการบันทึก): `category = 'Labor'` (`sub_category = 'OT'` / `'Advance'`)
3. อัตราค่าแรงต่อวันยึดตาม `fa_employees.base_pay` ของระบบบัญชี FlowAccount เป็นหลัก (เช่น อาวแอร์ 450, อาบูรณ์ 500, พี่ฝรั่ง 450, ลุงสมจิตร 700, พี่นิก 700) เพื่อให้ตรงกับฐานบัญชีจริง และใช้ `employees.base_wage` เฉพาะกรณีพนักงานใหม่ที่ยังไม่มีเรทใน `fa_employees`
4. พนักงานที่ในระบบบัญชี FlowAccount เป็นพนักงานประจำรายเดือน (`type = 'monthly'` เช่น `น้องโจว์` `emp-oct-m05` 12,000 บาท/เดือน) จะไม่ถูกสร้างซ้ำเป็นคนงานรายวัน เพื่อป้องกันการคิดค่าแรงซ้ำสองทาง และจะได้รับการตั้งต้นสรุปรายเดือน `2026-11:monthly` (ค่าตำแหน่งและฝ่ายที่ต้องจ่าย `A`/`B`/`AB` ต่อเนื่องจากเดือนก่อน) อัตโนมัติ

## Tech Stack
- React 18 + TypeScript 5 + Vite 5 + Tailwind CSS 3 (`apps/flowaccount`)
- Supabase JS (`@supabase/supabase-js` v2)
- Vitest 4 + Testing Library (`@testing-library/react`, `@testing-library/user-event`)

## Commands
```bash
Test:  npm test
Lint:  npm run lint
Build: npm run build
Dev:   npm run dev
```

## Project Structure
```text
src/lib/goldenMolePayroll.ts          → Pure employee matching, attendance/leave/OT/advance transformation & merge rules
src/lib/goldenMolePayroll.test.ts     → Unit tests for name/alias matching, conflict precedence, multi-day leave, half-day, OT & monthly carry-forward
src/data/goldenMolePayroll.ts         → Supabase reader (`employees` + `transactions`) & idempotent writer (`fa_work_logs`, `fa_work_period_summaries`, `fa_salary_advances`)
src/data/goldenMolePayroll.test.ts    → Integration/unit tests for DB sync & manual-override preservation
src/components/WorkSchedulePanel.tsx  → Auto-sync for >= 2026-11, "ดึงค่าแรง/ลาจากเว็บหลัก" refresh button, November default selection, and leave summary display
src/components/WorkSchedulePanel.test.tsx → Component tests for November sync & UI controls
```

## Code Style
```typescript
export function resolveGoldenMoleDailyCell(input: {
  workFraction: number;
  workTimestampMs: number;
  hasExplicitLeave: boolean;
  leaveTimestampMs: number;
  hasVehicleWorkOnly: boolean;
  dailyRate: number;
}): { workDays: number; amount: number; notes: string } | null {
  if (input.hasExplicitLeave) {
    const workRecordedLater =
      !input.hasVehicleWorkOnly && input.workFraction > 0 && input.workTimestampMs > input.leaveTimestampMs + 5_000;
    if (!workRecordedLater) {
      return { workDays: 1, amount: 0, notes: 'ลา' };
    }
  }
  if (input.workFraction <= 0) return null;
  return {
    workDays: input.workFraction,
    amount: Math.round(input.dailyRate * input.workFraction * 100) / 100,
    notes: '',
  };
}
```

## Testing Strategy
- **Unit (`src/lib/goldenMolePayroll.test.ts`):** ทดสอบการจับคู่ชื่อ/ชื่อเล่น (`อาวยุทร`→`อายุทร`, `ลุงดี`/`ทองดี`→`ลุงทองดี`, `อาวบูรณ์`→`อาบูรณ์`, `ลุงดิษ`→`ลุงดิษฐ์`, `พี่หรั่ง`→`พี่ฝรั่ง`, `พี่โอเว่น`→`โอเว่น`, `พี่นุ`→`นุ`, `อ้ายนิก`→`พี่นิก`, `โจว์`→`น้องโจว์` รายเดือน), การคิดเต็มวัน/ครึ่งวัน, การรวมคนขับแม็คโครจาก `Vehicle`, กฎตัดสินเมื่อมีทั้งทำงานและลาในวันเดียวกัน, การลาต่อเนื่องหลายวันข้ามงวด/ข้ามเดือน, การรวม OT/พิเศษ/เบิกล่วงหน้า และการต่อยอด `2026-11:monthly`
- **Data Sync (`src/data/goldenMolePayroll.test.ts`):** ทดสอบการซิงก์เข้าตาราง Supabase แบบ Idempotent, การคงค่าที่ผู้ใช้แก้เองใน FlowAccount (`mode: 'auto'`) และการรีเฟรชทับเมื่อกดปุ่มดึงข้อมูลใหม่ (`mode: 'force'`)
- **Component (`src/components/WorkSchedulePanel.test.tsx`):** ทดสอบการเปิดหน้าเงินเดือนเดือนพฤศจิกายน 2569 (`2026-11`) พร้อมข้อมูลจากเว็บหลักและปุ่มกดซิงก์

## Boundaries
- **Always:** รักษาข้อมูลเดือนตุลาคม `2026-10` เดิมไว้ 100% ห้ามเขียนทับข้อมูลเดือน `2026-10`; ใช้รหัสแถวแบบ Deterministic (`wlog-gm-...`, `adv-gm-...`); รัน `npm test`, `npm run lint`, และ `npm run build` ให้ผ่านทั้งหมด
- **Ask first:** การแก้ไขโครงสร้างตาราง SQL (`ALTER TABLE`) หรือการลบพนักงานเดิมใน `fa_employees`
- **Never:** สร้างพนักงานรายวันซ้ำกับพนักงานรายเดือนที่มีอยู่แล้ว หรือนับค่าแรงคนขับรถซ้ำสองครั้งในวันเดียวกัน

## Success Criteria
- เมื่อเปิดเมนู **เงินเดือน (`/payroll`)** เดือน **พฤศจิกายน 2569 (`2026-11`)** ตารางคนงานทั้งงวด 1 (`1–15`) และงวด 2 (`16–30`) แสดงค่าแรงรายวันและวัน `"ลา"` ของพนักงานท่าทรายและคนขับรถแม็คโครครบถ้วนตามฐานข้อมูลเว็บหลัก
- แท็บ **พนักงานรายเดือน** เดือนพฤศจิกายน 2569 มีข้อมูลสรุปประจำเดือนพร้อมใช้งานต่อเนื่อง
- มีปุ่ม **ดึงค่าแรง/ลาจากเว็บหลัก** ในหน้าตารางการทำงานเพื่อดึงข้อมูลล่าสุดจาก `goldenmole.pro` ได้ทุกเมื่อ พร้อมแสดงจำนวนวันทำงานและวันลาที่ซิงก์แล้ว
- สลิปเงินเดือน (`LivePayslipPanel`), สมุดรายรับ-รายจ่าย (`LedgerPage`), แดชบอร์ด (`DashboardPage`), และรายงาน (`ReportsPage`) เห็นยอดเงินเดือนพฤศจิกายน 2569 ตรงกันทั้งหมด
