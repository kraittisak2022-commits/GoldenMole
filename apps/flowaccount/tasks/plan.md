# Implementation Plan: Sync GoldenMole Wage & Leave (`ค่าแรง/ลา`) into FlowAccount November Payroll (`2026-11`)

## Overview
เชื่อมต่อข้อมูลเมนู **ค่าแรง/ลา** และงานขับรถแม็คโครจากฐานข้อมูลเว็บหลัก (`https://www.goldenmole.pro/` — ตาราง `employees` และ `transactions`) เข้าสู่เมนู **เงินเดือน (`/payroll`) > เดือนพฤศจิกายน (`2026-11`)** ของระบบบัญชี FlowAccount แบบอัตโนมัติและกดซิงก์ซ้ำได้ (Idempotent Sync) เพื่อให้ตารางคนงานรายวัน (งวด 1–15 และ 16–30), วันลา (`ลา`), พนักงานรายเดือน, สลิปเงินเดือน, สมุดรายรับ-รายจ่าย และรายงานประจำเดือนแสดงตัวเลขตรงกันทั้งหมดโดยไม่เกิดข้อมูลซ้ำ

## Architecture Decisions
- **Persisted Idempotent Sync (`wlog-gm-*` / `adv-gm-*`):** ซิงก์ผลลัพธ์ลง `fa_work_logs`, `fa_work_period_summaries`, และ `fa_salary_advances` ด้วยรหัส Deterministic เพื่อให้ทุกโมดูลใน FlowAccount (`WorkSchedulePanel`, `LivePayslipPanel`, `SalaryAdvancesPanel`, `LedgerPage`, `DashboardPage`, `ReportsPage`) อ่านข้อมูลชุดเดียวกันได้ทันที และผู้ใช้ยังแก้ไขช่องรายวัน/ติ๊กรับเงิน/ใส่คืนนอนเฝ้าท่า/เลือกฝ่าย `A`/`B`/`AB` ต่อได้ตามปกติ
- **Manual Edit Preservation in Auto Mode:** ในโหมดซิงก์อัตโนมัติ (`mode: 'auto'`) ระบบจะอัปเดตเฉพาะแถวที่ซิงก์จากเว็บหลัก (`id` ขึ้นต้นด้วย `wlog-gm-`) หรือวันที่ยังไม่มีข้อมูล โดยไม่ทับช่องที่ผู้ใช้ออกแรงแก้ไขเองใน FlowAccount (`wlog-*`) ส่วนการกดปุ่ม **ดึงค่าแรง/ลาจากเว็บหลัก** (`mode: 'force'`) จะดึงค่าล่าสุดจากเว็บหลักมาอัปเดตทั้งเดือน (แต่ยังคงสถานะ `รับแล้ว`, `ค่าคนนอนเฝ้าท่า`, และ `ฝ่ายที่ต้องจ่าย` เอาไว้)
- **Canonical Employee Matching & Rate Integrity:** จับคู่พนักงานเว็บหลักเข้ากับ `fa_employees` ด้วยชื่อ/ชื่อเล่นที่ผ่านการตัดคำนำหน้าและตารางชื่อพ้อง (`อาวยุทร`↔`อายุทร`, `ลุงดี`/`ทองดี`↔`ลุงทองดี`, `อาวบูรณ์`↔`อาบูรณ์`, `ลุงดิษ`↔`ลุงดิษฐ์`, `พี่หรั่ง`↔`พี่ฝรั่ง`, `พี่โอเว่น`↔`โอเว่น`, `พี่นุ`↔`นุ`, `อ้ายนิก`↔`พี่นิก`, `โจว์`↔`น้องโจว์`) ใช้เรท `fa_employees.base_pay` เป็นหลัก และป้องกันไม่ให้พนักงาน `monthly` ถูกสร้างซ้ำเป็น `daily`
- **October Protection:** จำกัดการซิงก์อัตโนมัติจากเว็บหลักเฉพาะเดือนตั้งแต่ `2026-11` เป็นต้นไป เพื่อไม่ให้กระทบข้อมูลเดือนตุลาคม `2026-10` ที่นำเข้าจากชีตบัญชี

## Dependency Graph
```text
Supabase (`employees`, `transactions`) + Existing `fa_*` payroll tables
  └── src/lib/goldenMolePayroll.ts (+ goldenMolePayroll.test.ts)
        └── src/data/goldenMolePayroll.ts (+ goldenMolePayroll.test.ts)
              └── src/components/WorkSchedulePanel.tsx (+ WorkSchedulePanel.test.tsx)
```

## Task List

### Phase 1: Pure Transformation & Matching Engine (TDD)
- [x] Spec & Plan created (`tasks/spec-november-payroll-sync.md`, `tasks/plan.md`, `tasks/todo.md`)
- [x] Task 1: สร้าง `src/lib/goldenMolePayroll.ts` และชุดทดสอบ `src/lib/goldenMolePayroll.test.ts`

### Checkpoint: Foundation
- [x] Unit tests สำหรับการจับคู่รายชื่อ คำนวณวันทำงาน/ครึ่งวัน/วันลา/คนขับแม็คโคร/OT/เบิกล่วงหน้า และต่อยอดพนักงานรายเดือนผ่านทั้งหมด

### Phase 2: Supabase Sync Service (TDD)
- [x] Task 2: สร้าง `src/data/goldenMolePayroll.ts` และชุดทดสอบ `src/data/goldenMolePayroll.test.ts`

### Phase 3: Payroll Schedule UI & Live November Sync (TDD)
- [x] Task 3: เชื่อมระบบซิงก์อัตโนมัติและปุ่ม **ดึงค่าแรง/ลาจากเว็บหลัก** ใน `src/components/WorkSchedulePanel.tsx` พร้อมอัปเดต `src/components/WorkSchedulePanel.test.tsx`
- [x] Task 4: ซิงก์ข้อมูลเดือนพฤศจิกายน `2026-11` เข้าฐานข้อมูลจริง และรัน `npm test`, `npm run lint`, `npm run build` ยืนยันความถูกต้อง

### Checkpoint: Complete
- [x] ข้อมูลเดือนพฤศจิกายน `2026-11` ปรากฏครบในฐานข้อมูลและหน้า `/payroll`, ชุดทดสอบทั้งหมดผ่าน, `eslint` ไม่มี warning/error, และ `vite build` สำเร็จ

## Risks and Mitigations
| Risk | Impact | Mitigation |
|---|---|---|
| ชื่อเล่นในเว็บหลักสะกดต่างจาก FlowAccount (เช่น `พี่หรั่ง` vs `พี่ฝรั่ง`, `อ้ายนิก` vs `พี่นิก`) | High | สร้างฟังก์ชัน Normalize ชื่อ + Alias Map ที่ตรวจสอบกับข้อมูลจริงครบทั้ง 18 คน และเขียน Unit Test ครอบคลุมทุกชื่อ |
| มีทั้งรายการเช็คชื่อทำงานและรายการลาในวันเดียวกันบนเว็บหลัก | Medium | ใช้กฎเวลาบันทึก (`created_at`) และให้รายการลาที่บันทึกทีหลังหรือพร้อมกันชนะการเช็คชื่อเหมา และให้รายการลาชนะ `Vehicle` default driver เสมอ |
| พนักงานรายเดือน (`น้องโจว์`) มีชื่อเช็คชื่อในท่าทราย ทำให้เสี่ยงคิดเงินซ้ำ | High | หากจับคู่ได้กับ `fa_employees` ที่เป็น `monthly` จะข้ามการลงค่าแรงรายวัน และนำไปตั้งต้นใน `2026-11:monthly` แทน |
