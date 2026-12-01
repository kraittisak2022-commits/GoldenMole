import { useState } from 'react';
import { ChevronLeft, ChevronRight, Download, ExternalLink, FileText } from 'lucide-react';
import { formatFileSize, isImageMime } from '../lib/googleDrive';
import type { FaLandAttachment } from '../types';
import { LAND_ATTACHMENT_CATEGORY_LABEL } from '../types';
import Button from './ui/Button';
import Modal from './ui/Modal';

interface LandAttachmentPreviewModalProps {
  attachments: FaLandAttachment[];
  activeIndex: number | null;
  onSelectIndex: (index: number) => void;
  onClose: () => void;
}

export default function LandAttachmentPreviewModal({
  attachments,
  activeIndex,
  onSelectIndex,
  onClose,
}: LandAttachmentPreviewModalProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (activeIndex === null || !attachments[activeIndex]) return null;
  const item = attachments[activeIndex];
  const isImage = isImageMime(item.mimeType);
  const highResImg = item.thumbUrl
    ? item.thumbUrl.replace('=s640', '=s2048').replace('&sz=w640', '&sz=w2048')
    : item.viewUrl;
  const hasMultiple = attachments.length > 1;

  const goPrev = () => {
    setImgFailed(false);
    onSelectIndex((activeIndex - 1 + attachments.length) % attachments.length);
  };

  const goNext = () => {
    setImgFailed(false);
    onSelectIndex((activeIndex + 1) % attachments.length);
  };

  return (
    <Modal
      open={true}
      size="2xl"
      title={item.name}
      onClose={onClose}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-muted">
            <span className="rounded-full border border-border bg-slate-50 px-2.5 py-0.5 font-medium text-ink">
              {LAND_ATTACHMENT_CATEGORY_LABEL[item.category]}
            </span>
            {item.sizeBytes ? <span className="tabular-nums">{formatFileSize(item.sizeBytes)}</span> : null}
            {hasMultiple ? (
              <span className="tabular-nums">
                ไฟล์ที่ {activeIndex + 1} / {attachments.length}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasMultiple ? (
              <div className="flex items-center gap-1">
                <Button
                  variant="secondary"
                  className="min-h-9 px-2.5"
                  aria-label="ไฟล์ก่อนหน้า"
                  onClick={goPrev}
                >
                  <ChevronLeft size={16} aria-hidden />
                </Button>
                <Button
                  variant="secondary"
                  className="min-h-9 px-2.5"
                  aria-label="ไฟล์ถัดไป"
                  onClick={goNext}
                >
                  <ChevronRight size={16} aria-hidden />
                </Button>
              </div>
            ) : null}

            {item.downloadUrl ? (
              <a
                href={item.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-DEFAULT border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-slate-50"
              >
                <Download size={14} aria-hidden />
                ดาวน์โหลด
              </a>
            ) : null}

            <a
              href={item.viewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-DEFAULT bg-accent px-3 py-1.5 text-xs font-medium text-accent-foreground transition-colors hover:bg-sky-800"
            >
              เปิดใน Google Drive
              <ExternalLink size={14} aria-hidden />
            </a>
          </div>
        </div>
      }
    >
      <div className="flex min-h-[55dvh] items-center justify-center rounded-lg border border-border bg-slate-900/5 p-2">
        {isImage && !imgFailed ? (
          <img
            key={item.id}
            src={highResImg}
            alt={item.name}
            onError={() => setImgFailed(true)}
            className="max-h-[68dvh] max-w-full rounded object-contain"
          />
        ) : item.previewUrl ? (
          <iframe
            key={item.id}
            src={item.previewUrl}
            title={item.name}
            className="h-[68dvh] w-full rounded border-0 bg-white"
          />
        ) : (
          <div className="py-16 text-center">
            <FileText size={40} aria-hidden className="mx-auto text-muted" />
            <p className="mt-3 text-sm font-medium text-ink">{item.name}</p>
            <p className="mt-1 text-xs text-muted">
              เปิดดูไฟล์หรือโฟลเดอร์นี้บน Google Drive โดยกดปุ่มด้านล่าง
            </p>
          </div>
        )}
      </div>
    </Modal>
  );
}
