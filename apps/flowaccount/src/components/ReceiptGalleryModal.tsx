import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, FileText, Image as ImageIcon } from 'lucide-react';
import { formatFileSize } from '../lib/googleDrive';
import { isImageReceipt, type ReimbursementReceipt } from '../lib/reimbursementReceipts';
import Modal from './ui/Modal';

interface ReceiptGalleryModalProps {
  open: boolean;
  title: string;
  receipts: ReimbursementReceipt[];
  initialIndex?: number;
  onClose: () => void;
}

function resolveLargeImageCandidates(receipt: ReimbursementReceipt): string[] {
  const urls: string[] = [];
  if (receipt.driveFileId) {
    const id = encodeURIComponent(receipt.driveFileId);
    urls.push(`https://lh3.googleusercontent.com/d/${id}=s2048`);
    urls.push(`https://drive.google.com/thumbnail?id=${id}&sz=w1600`);
  }
  if (receipt.thumbUrl && !urls.includes(receipt.thumbUrl)) urls.push(receipt.thumbUrl);
  if (receipt.url && !receipt.driveFileId && !urls.includes(receipt.url)) urls.push(receipt.url);
  return urls;
}

function resolveThumbCandidates(receipt: ReimbursementReceipt): string[] {
  const urls: string[] = [];
  if (receipt.driveFileId) {
    const id = encodeURIComponent(receipt.driveFileId);
    urls.push(`https://lh3.googleusercontent.com/d/${id}=s640`);
    urls.push(`https://drive.google.com/thumbnail?id=${id}&sz=w640`);
  }
  if (receipt.thumbUrl && !urls.includes(receipt.thumbUrl)) urls.push(receipt.thumbUrl);
  if (receipt.url && !receipt.driveFileId && !urls.includes(receipt.url)) urls.push(receipt.url);
  return urls;
}

function ResilientReceiptImage({
  candidates,
  alt,
  className,
}: {
  candidates: string[];
  alt: string;
  className: string;
}) {
  const [idx, setIdx] = useState(0);
  const firstKey = candidates[0] || '';

  useEffect(() => {
    setIdx(0);
  }, [firstKey]);

  const src = candidates[idx];
  if (!src) {
    return (
      <div className="flex h-60 flex-col items-center justify-center gap-2 text-muted">
        <ImageIcon size={28} strokeWidth={1.5} aria-hidden />
        <p className="text-xs">ไม่สามารถแสดงตัวอย่างรูปภาพได้ กดเปิดไฟล์ด้านล่าง</p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setIdx((prev) => prev + 1)}
      className={className}
    />
  );
}

export default function ReceiptGalleryModal({
  open,
  title,
  receipts,
  initialIndex = 0,
  onClose,
}: ReceiptGalleryModalProps) {
  const [index, setIndex] = useState(initialIndex);

  useEffect(() => {
    if (open) {
      setIndex(Math.min(Math.max(initialIndex, 0), Math.max(receipts.length - 1, 0)));
    }
  }, [open, initialIndex, receipts.length]);

  useEffect(() => {
    if (!open || receipts.length <= 1) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') setIndex((prev) => (prev - 1 + receipts.length) % receipts.length);
      if (e.key === 'ArrowRight') setIndex((prev) => (prev + 1) % receipts.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, receipts.length]);

  const active = receipts[index] ?? null;
  const isExternal = Boolean(active?.url && /^https?:\/\//i.test(active.url));

  return (
    <Modal
      open={open && receipts.length > 0}
      title={receipts.length > 1 ? `${title} (${index + 1}/${receipts.length})` : title}
      onClose={onClose}
      size="xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-ink">{active?.name || 'ใบเสร็จ'}</p>
            {active?.sizeBytes ? (
              <p className="text-xs text-muted">{formatFileSize(active.sizeBytes)}</p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isExternal && active ? (
              <a
                href={active.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-DEFAULT border border-border bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:bg-slate-50"
              >
                <ExternalLink size={15} aria-hidden />
                {active.driveFileId ? 'เปิดใน Google Drive' : 'เปิดไฟล์เต็ม'}
              </a>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-11 cursor-pointer items-center rounded-DEFAULT bg-ink px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800"
            >
              ปิด
            </button>
          </div>
        </div>
      }
    >
      {active ? (
        <div className="space-y-4">
          <div className="relative flex min-h-[260px] items-center justify-center overflow-hidden rounded-xl bg-slate-100/90 p-2 sm:min-h-[360px]">
            {isImageReceipt(active) ? (
              <ResilientReceiptImage
                candidates={resolveLargeImageCandidates(active)}
                alt={active.name}
                className="max-h-[62dvh] w-auto max-w-full rounded-lg object-contain"
              />
            ) : active.previewUrl && /^https?:\/\//i.test(active.previewUrl) ? (
              <iframe
                title={active.name}
                src={active.previewUrl}
                className="h-[62dvh] w-full rounded-lg border border-border bg-white"
              />
            ) : (
              <div className="flex flex-col items-center gap-2 py-12 text-muted">
                <FileText size={36} strokeWidth={1.5} aria-hidden />
                <p className="text-sm font-medium text-ink">{active.name}</p>
                <p className="text-xs text-muted">ไฟล์ PDF พร้อมอัปโหลด</p>
              </div>
            )}

            {receipts.length > 1 ? (
              <>
                <button
                  type="button"
                  aria-label="รูปก่อนหน้า"
                  onClick={() => setIndex((prev) => (prev - 1 + receipts.length) % receipts.length)}
                  className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/90 text-ink shadow-sm ring-1 ring-slate-200 transition hover:bg-white"
                >
                  <ChevronLeft size={20} aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label="รูปถัดไป"
                  onClick={() => setIndex((prev) => (prev + 1) % receipts.length)}
                  className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/90 text-ink shadow-sm ring-1 ring-slate-200 transition hover:bg-white"
                >
                  <ChevronRight size={20} aria-hidden />
                </button>
              </>
            ) : null}
          </div>

          {receipts.length > 1 ? (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {receipts.map((item, idx) => {
                const selected = idx === index;
                return (
                  <button
                    key={`${item.driveFileId || item.url}-${idx}`}
                    type="button"
                    onClick={() => setIndex(idx)}
                    aria-label={`ดูใบเสร็จ ${idx + 1}: ${item.name}`}
                    className={`relative h-16 w-16 shrink-0 cursor-pointer overflow-hidden rounded-lg border-2 bg-slate-100 transition ${
                      selected
                        ? 'border-accent ring-2 ring-sky-200'
                        : 'border-transparent opacity-75 hover:opacity-100'
                    }`}
                  >
                    {isImageReceipt(item) ? (
                      <ResilientReceiptImage
                        candidates={resolveThumbCandidates(item)}
                        alt={item.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="flex h-full w-full flex-col items-center justify-center gap-0.5 text-slate-600">
                        <FileText size={18} strokeWidth={1.75} aria-hidden />
                        <span className="text-[10px] font-medium">PDF</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
