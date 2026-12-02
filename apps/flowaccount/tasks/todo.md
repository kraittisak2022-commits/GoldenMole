# Todo: ระบบบันทึกประวัติการเปลี่ยนแปลงแก้ไข (Audit Log)

- [x] เขียน Spec และ Plan (`tasks/spec-audit-logs.md`, `tasks/plan.md`)
- [x] Slice 1: สร้าง `src/lib/auditLog.ts` และ `src/lib/auditLog.test.ts` (TDD)
- [x] Slice 2: สร้าง `src/data/auditLogs.ts` และ `src/data/auditLogs.test.ts` (TDD)
- [x] Slice 3: สร้าง `AuditLogList`, `AuditLogModal`, `AuditLogsPage` + ผูกเมนูใน `App.tsx` / `AppShell.tsx` พร้อม `AuditLogsPage.test.tsx` (TDD)
- [x] Slice 4: ผูก `recordAuditLog` ในหน้า `Payroll`, `Ledger`, `Land`, `Fleet`, `Fuel`, `Reimbursements`, `Categories`, `Masters` พร้อมปุ่มดูประวัติย่อย
- [x] Slice 5: รัน `npm run lint`, `npm run build`, `npm test` ตรวจสอบทั้งหมด
