import { useState } from 'react';
import { AlertCircle, CheckCircle2, FolderOpen, HardDrive } from 'lucide-react';
import {
  startServerGoogleDriveConnect,
  type GoogleDriveConnectionStatus,
} from '../data/landDriveUpload';
import Button from './ui/Button';
import Modal from './ui/Modal';

interface GoogleDriveStatusModalProps {
  open: boolean;
  status: GoogleDriveConnectionStatus | null;
  adminId?: string | null;
  isSuperAdmin: boolean;
  onClose: () => void;
  onRefreshStatus: () => void;
}

export default function GoogleDriveStatusModal({
  open,
  status,
  adminId,
  isSuperAdmin,
  onClose,
  onRefreshStatus,
}: GoogleDriveStatusModalProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleConnect = async () => {
    if (!adminId) return;
    setBusy(true);
    setError('');
    try {
      const url = await startServerGoogleDriveConnect(adminId);
      window.location.assign(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เริ่มต้นเชื่อมต่อ Google Drive ไม่สำเร็จ');
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      size="lg"
      title="การเชื่อมต่อ Google Drive สำหรับเก็บเอกสารที่ดิน"
      onClose={() => !busy && onClose()}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onRefreshStatus}>
            ตรวจสอบสถานะใหม่
          </Button>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            ปิด
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        {error ? (
          <p
            role="alert"
            className="rounded-DEFAULT border border-red-200 bg-red-50 px-3 py-2 text-destructive"
          >
            {error}
          </p>
        ) : null}

        <div className="rounded-lg border border-border bg-slate-50/70 p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-white text-ink">
              <HardDrive size={20} aria-hidden />
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              {status?.connected ? (
                <div className="flex items-start gap-2">
                  <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-700" aria-hidden />
                  <div>
                    <p className="font-semibold text-ink">
                      พร้อมอัปโหลดไฟล์เข้า Google Drive แล้ว
                      {status.mode === 'mock' ? ' (โหมดจำลองในเครื่อง)' : ''}
                    </p>
                    <p className="text-xs text-muted">
                      {status.email
                        ? `บัญชีที่เชื่อมต่อ: ${status.email}`
                        : status.mode === 'browser_oauth'
                          ? 'อัปโหลดผ่านสิทธิ์ Google OAuth ในเบราว์เซอร์'
                          : 'ใช้บัญชี Google Drive ส่วนกลางของระบบ'}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2">
                  <AlertCircle size={18} className="mt-0.5 shrink-0 text-amber-700" aria-hidden />
                  <div>
                    <p className="font-semibold text-ink">
                      {status?.mode === 'unconfigured'
                        ? 'ยังไม่ได้ตั้งค่าคีย์เชื่อมต่อ Google Drive API ในสภาพแวดล้อมนี้'
                        : 'ยังไม่ได้ผูกบัญชี Google Drive'}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      ระหว่างที่ยังไม่ได้เชื่อมต่อการอัปโหลดอัตโนมัติ คุณสามารถอัปโหลดไฟล์ขึ้น Google Drive เองแล้วกด{' '}
                      <strong className="text-ink">แนบลิงก์ Google Drive</strong> ในแต่ละรายการได้ทันที
                    </p>
                  </div>
                </div>
              )}

              {status?.mode === 'server' && isSuperAdmin ? (
                <div className="pt-1">
                  <Button disabled={busy} onClick={() => void handleConnect()}>
                    {busy
                      ? 'กำลังเปิดหน้าต่าง Google…'
                      : status.connected
                        ? 'เปลี่ยนบัญชี Google Drive'
                        : 'เชื่อมต่อบัญชี Google Drive'}
                  </Button>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {/* Folder hierarchy preview */}
        <div className="rounded-lg border border-border p-4 space-y-2">
          <p className="flex items-center gap-2 font-semibold text-ink">
            <FolderOpen size={16} className="text-accent" aria-hidden />
            การจัดระเบียบโฟลเดอร์อัตโนมัติบน Google Drive
          </p>
          <p className="rounded-DEFAULT bg-slate-100 px-3 py-2 font-mono text-xs text-ink">
            {status?.rootFolder || 'GoldenMole Land'} / &lt;ชื่อโครงการ เช่น แม่เลียบ&gt; / &lt;เลขโฉนด - เจ้าของเดิม&gt;
          </p>
          <p className="text-xs text-muted">
            รองรับไฟล์รูปภาพ (JPG, PNG, WEBP, GIF, HEIC) และไฟล์ PDF ขนาดสูงสุด 50 MB ต่อไฟล์ แยกหมวดหมู่ โฉนด, ใบเสร็จ/สลิปโอน, สัญญาซื้อขาย และภาพถ่ายที่ดิน
          </p>
        </div>

        {status?.mode === 'unconfigured' ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-950 space-y-1.5">
            <p className="font-semibold">วิธีเปิดใช้อัปโหลดขึ้น Google Drive โดยตรง</p>
            <p>
              คัดลอกตัวแปรเดียวกับที่ใช้ในโปรเจกต์ <code>photo.goldenmole.pro</code> ใส่ใน Vercel (หรือไฟล์{' '}
              <code>apps/flowaccount/.env</code>):
            </p>
            <ul className="list-inside list-disc font-mono text-[11px]">
              <li>SUPABASE_SERVICE_ROLE_KEY</li>
              <li>GOOGLE_CLIENT_ID</li>
              <li>GOOGLE_CLIENT_SECRET</li>
            </ul>
            <p className="text-amber-900/80">
              ระบบจะใช้บัญชี Google Drive เดียวกันที่เชื่อมต่อไว้แล้วใน <code>ph_settings</code> ทันทีโดยไม่ต้องล็อกอินซ้ำ
            </p>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
