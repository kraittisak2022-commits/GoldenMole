# Design: ปุ่ม "เข้าบัญชีหลัก" (เฉพาะรายจ่าย) และสรุปยอดคลาดเคลื่อนในหน้า รายรับ-รายจ่าย

**Date:** 2026-12-04  
**Scope:** `/company-ledger` (`CompanyLedgerPage.tsx`), `src/lib/companyLedger.ts`, `src/data/companyLedgerClosings.ts`, Supabase `fa_company_ledger_closings`

## 1. Intent & Why
ในหน้า **รายรับ-รายจ่าย** (`/company-ledger`) บางรายจ่ายถูกบันทึกไว้ในสมุดแต่ไม่ได้ตัดจากบัญชีหลักในวันหรือรอบเดียวกัน (เช่น จ่ายเงินไม่ตรงวันที่ใน statement บัญชีหลัก หรือเป็นการฝากจ่ายรายการอื่นๆ) ผู้ใช้ต้องการไล่กดยืนยันเฉพาะ **รายจ่าย** ที่ออกจากบัญชีหลักจริง เพื่อให้เห็นทั้ง:
1. **ยอดคงเหลือบัญชีหลัก** (เทียบตรงกับยอดเงินในบัญชีจริง)
2. **ยอดคงเหลือรวมทุกรายการ** (รวมทุกบรรทัดเหมือนเดิม)
3. **ยอดคลาดเคลื่อน** (ผลรวมรายจ่ายที่ยังไม่ได้กดเข้าบัญชีหลัก) เพื่อใช้ไล่เช็คกับบัญชีจริงได้ทันที

## 2. Goals, Non-Goals & Constraints
- **Goals:**
  - โหมดเริ่มต้นแบบที่ 2: รายจ่ายทุกบรรทัดเริ่มต้นที่ **"ยังไม่เข้าบัญชีหลัก"**; **รายรับทุกบรรทัดเข้าบัญชีหลักอัตโนมัติ** (ไม่มีปุ่มกดบนแถวรายรับ)
  - ปุ่มสลับ 1 คลิกเฉพาะแถวรายจ่าย (`+ เข้าบัญชีหลัก` ↔ `✓ เข้าบัญชีหลักแล้ว`) ใช้งานได้กับรายจ่ายทุกแหล่งที่มา (`บริษัทจ่ายเอง`, `จ่ายคืนสำรองจ่าย`, `เงินเดือน (จ่ายแล้ว)`, `คนงานเบิก`, `ต้นทุนรถ (จ่ายแล้ว)`)
  - บันทึกสถานะลง Supabase ถาวรต่อเดือน (`fa_company_ledger_closings.main_account_entry_ids jsonb DEFAULT '[]'::jsonb`) พร้อม `localStorage` fallback และรักษาสถานะไว้ไม่ให้หายเมื่อแก้ไขยอดยกมา/ตัดรอบ/เปิดรอบ
  - แสดงแถบสรุป **กระทบยอดบัญชีหลัก**: ยอดคงเหลือบัญชีหลัก, ยอดรวมทุกรายการ, ยอดคลาดเคลื่อน (จำนวนรายการ + ยอดรายจ่ายที่ยังไม่เข้าบัญชีหลัก) และเทียบกับ `เงินจริงที่ตรวจนับ` (ถ้ามีการกรอก)
  - ตัวกรองมุมมองบัญชีหลัก: `ทั้งหมด` · `เข้าบัญชีหลักแล้ว` (แสดงยอดคงเหลือสะสมไล่ตามบัญชีหลักจริง) · `ยังไม่เข้าบัญชีหลัก (N)` (แสดงเฉพาะรายจ่ายที่เป็นยอดคลาดเคลื่อน) + ปุ่มลัด `นำรายจ่ายทั้งหมดเข้าบัญชีหลัก` / `ล้างการเลือก`
- **Non-Goals / Anti-Goals:**
  - ไม่เปลี่ยนการคำนวณยอดในหน้า **เป๋าตัง (`/wallet`)**, **บัญชีบริษัท (`/ledger`)**, หรือ **รายงานฝั่ง B (`/partner-b`)** เพื่อไม่ให้ยอดเดือนเก่าเพี้ยนเป็น 0 ระหว่างกำลังทยอยกดเช็ค
  - ไม่ลบหรือซ่อนรายการออกจากตารางเมื่อยังไม่ได้กดเข้าบัญชีหลัก
- **Constraints:**
  - รายการ `payroll`, `salary_advance`, `fleet` เป็น derived entries ที่ไม่ได้อยู่ใน `fa_ledger_entries` จึงต้องเก็บด้วย `entry.id` ใน `fa_company_ledger_closings.main_account_entry_ids` แทนการเพิ่มคอลัมน์บน `fa_ledger_entries`
  - ห้ามเปลี่ยน/ทำลายยอด `closingBalance` เดิมที่ใช้ยกยอดเดือนต่อเดือน

## 3. Approaches Considered
- **แนวทาง A (เลือกใช้):** เก็บ `main_account_entry_ids` (JSONB array ของ `entry.id` ฝั่งรายจ่าย) ต่อเดือนใน `fa_company_ledger_closings` และคำนวณยอดบัญชีหลัก + ยอดคลาดเคลื่อนเป็น layer เพิ่มเติมบน `CompanyMonthSummary` โดยไม่เปลี่ยนการคำนวณของ `/wallet`
  - *Trade-off:* ปลอดภัยต่อยอดเก่าทุกหน้าและรองรับ derived rows 100%, แลกกับการที่ `/wallet` ยังคงคำนวณจากยอดรวมทั้งหมดตามเดิม
- **แนวทาง B (ไม่เลือก):** ตัดรายการที่ยังไม่กดออกจาก `/wallet` ด้วย — ทำให้ยอดในหน้า `/wallet` กลายเป็น 0 ทุกเดือนจนกว่าจะไล่กดครบย้อนหลัง

## 4. Calculation & UI Contract
สำหรับแต่ละเดือนใน `CompanyMonthSummary`:
- `mainAccountIncome = income` (รายรับเข้าบัญชีหลักอัตโนมัติ)
- `mainAccountExpense` = ผลรวม `amount` ของแถว `expense` ที่ `id ∈ mainAccountEntryIds` (`mainAccountExpenseCount` รายการ)
- `pendingMainExpense = round2(expense - mainAccountExpense)` (`pendingMainExpenseCount` รายการ)
- `mainAccountClosingBalance = round2(openingBalance + income - mainAccountExpense)`
- `mainAccountVariance = round2(mainAccountClosingBalance - closingBalance)` (= `pendingMainExpense`)
- `mainAccountCashVariance = actualCashBalance != null ? round2(actualCashBalance - mainAccountClosingBalance) : null`
- ในแถว `CompanyPassbookRow`: เพิ่ม `inMainAccount: boolean` (`true` เสมอสำหรับ `income`, และ `mainAccountEntryIds.has(entry.id)` สำหรับ `expense`) และ `mainAccountRunningBalance: number` (ยอดสะสมตามบัญชีหลักจริง)
- เมื่อเดือนถูก `ตัดรอบแล้ว` (`isClosed === true`) ปุ่มกดเข้า/ออกบัญชีหลักจะถูกล็อคเช่นเดียวกับการแก้ไขรายการอื่น (กด `เปิดรอบแก้ไข` เพื่อปรับได้)

## 5. What's Left to Implementation
- Supabase migration เพิ่มคอลัมน์ `main_account_entry_ids jsonb NOT NULL DEFAULT '[]'::jsonb` ใน `fa_company_ledger_closings`
- อัปเดต `src/lib/companyLedger.ts`, `src/data/companyLedgerClosings.ts`, และ `src/pages/CompanyLedgerPage.tsx`
- เขียน unit & component tests แบบ TDD ใน `companyLedger.test.ts`, `companyLedgerClosings.test.ts`, และ `CompanyLedgerPage.test.tsx`
