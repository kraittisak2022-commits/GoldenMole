import { AUDIT_MODULE_LABEL, type AuditModule } from '../types';
import AuditLogList from './AuditLogList';
import Button from './ui/Button';
import Modal from './ui/Modal';

interface AuditLogModalProps {
  open: boolean;
  onClose: () => void;
  module?: AuditModule;
  title?: string;
}

export default function AuditLogModal({ open, onClose, module, title }: AuditLogModalProps) {
  const modalTitle =
    title ??
    (module ? `ประวัติการแก้ไข — ${AUDIT_MODULE_LABEL[module]}` : 'ประวัติการเปลี่ยนแปลงแก้ไข');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={modalTitle}
      size="2xl"
      footer={
        <Button variant="secondary" onClick={onClose}>
          ปิดหน้าต่าง
        </Button>
      }
    >
      <AuditLogList initialModule={module ?? 'all'} compact />
    </Modal>
  );
}
