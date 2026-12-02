import AuditLogList from '../components/AuditLogList';

export default function AuditLogsPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-ink sm:text-2xl">ประวัติการแก้ไข</h1>
        <p className="mt-1 text-sm text-muted">
          บันทึกประวัติการเปลี่ยนแปลงข้อมูลทุกเมนู — ตรวจสอบได้ว่าใครเป็นคนแก้ไข แก้ไขเวลาเท่าไหร่
          และแก้ไขค่าอะไรจากค่าเดิมเป็นค่าใหม่
        </p>
      </div>

      <AuditLogList />
    </div>
  );
}
