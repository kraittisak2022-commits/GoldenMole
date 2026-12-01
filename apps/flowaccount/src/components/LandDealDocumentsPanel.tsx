import { DragEvent, FormEvent, useRef, useState } from 'react';
import {
  ExternalLink,
  Eye,
  FileText,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Link2,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  createLinkLandAttachment,
  trashLandAttachmentOnDrive,
  uploadLandAttachmentToDrive,
} from '../data/landDriveUpload';
import {
  buildDriveFolderUrl,
  formatFileSize,
  isImageMime,
  isPdfMime,
} from '../lib/googleDrive';
import type { FaLandAttachment, FaLandDeal, LandAttachmentCategory } from '../types';
import { LAND_ATTACHMENT_CATEGORIES, LAND_ATTACHMENT_CATEGORY_LABEL } from '../types';
import LandAttachmentPreviewModal from './LandAttachmentPreviewModal';
import Button from './ui/Button';
import Field from './ui/Field';
import Input from './ui/Input';

interface LandDealDocumentsPanelProps {
  deal: Pick<FaLandDeal, 'projectZone' | 'location' | 'titleDeedNo' | 'previousOwner'>;
  attachments: FaLandAttachment[];
  adminId?: string | null;
  uploadedBy?: string | null;
  disabled?: boolean;
  onChange: (nextAttachments: FaLandAttachment[]) => Promise<void> | void;
}

interface UploadQueueItem {
  key: string;
  fileName: string;
  progress: number;
}

const CATEGORY_BADGE_STYLE: Record<LandAttachmentCategory, string> = {
  deed: 'border-sky-200 bg-sky-50 text-sky-900',
  receipt: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  contract: 'border-amber-200 bg-amber-50 text-amber-900',
  photo: 'border-teal-200 bg-teal-50 text-teal-900',
  other: 'border-slate-200 bg-slate-100 text-slate-700',
};

export default function LandDealDocumentsPanel({
  deal,
  attachments,
  adminId,
  uploadedBy,
  disabled = false,
  onChange,
}: LandDealDocumentsPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<LandAttachmentCategory>('deed');
  const [filterCategory, setFilterCategory] = useState<LandAttachmentCategory | 'all'>('all');
  const [dragOver, setDragOver] = useState(false);
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [error, setError] = useState('');

  const [linkFormOpen, setLinkFormOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkLabel, setLinkLabel] = useState('');
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);

  const folderId = attachments.find((a) => Boolean(a.driveFolderId))?.driveFolderId ?? null;
  const visibleAttachments =
    filterCategory === 'all'
      ? attachments
      : attachments.filter((item) => item.category === filterCategory);

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0 || disabled) return;

    setError('');
    const newlyUploaded: FaLandAttachment[] = [];

    for (const file of files) {
      const itemKey = `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setQueue((prev) => [...prev, { key: itemKey, fileName: file.name, progress: 5 }]);

      try {
        const uploaded = await uploadLandAttachmentToDrive({
          file,
          category: selectedCategory,
          deal,
          adminId,
          uploadedBy,
          onProgress: (pct) => {
            setQueue((prev) =>
              prev.map((q) => (q.key === itemKey ? { ...q, progress: pct } : q)),
            );
          },
        });
        newlyUploaded.push(uploaded);
      } catch (err) {
        setError(err instanceof Error ? err.message : `อัปโหลด "${file.name}" ไม่สำเร็จ`);
      } finally {
        setQueue((prev) => prev.filter((q) => q.key !== itemKey));
      }
    }

    if (newlyUploaded.length > 0) {
      await onChange([...newlyUploaded, ...attachments]);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files?.length) {
      void handleFiles(e.dataTransfer.files);
    }
  };

  const handleAddLink = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const created = createLinkLandAttachment({
        url: linkUrl,
        label: linkLabel,
        category: selectedCategory,
        uploadedBy,
      });
      setLinkUrl('');
      setLinkLabel('');
      setLinkFormOpen(false);
      await onChange([created, ...attachments]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เพิ่มลิงก์ไม่สำเร็จ');
    }
  };

  const handleRemove = async (target: FaLandAttachment) => {
    if (!window.confirm(`ลบไฟล์แนบ "${target.name}" ออกจากรายการนี้?`)) return;
    setError('');
    await trashLandAttachmentOnDrive(target, adminId);
    await onChange(attachments.filter((item) => item.id !== target.id));
  };

  return (
    <div className="space-y-4">
      {/* Header with Google Drive Folder Shortcut */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HardDrive size={16} className="text-accent" aria-hidden />
          <h4 className="text-sm font-semibold text-ink">
            เอกสารและหลักฐานบน Google Drive ({attachments.length})
          </h4>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {folderId && folderId !== 'mock_land_folder' ? (
            <a
              href={buildDriveFolderUrl(folderId)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
            >
              <FolderOpen size={13} aria-hidden />
              เปิดโฟลเดอร์ใน Drive
              <ExternalLink size={11} aria-hidden />
            </a>
          ) : null}
          <Button
            type="button"
            variant="secondary"
            className="min-h-8 px-2.5 py-1 text-xs"
            disabled={disabled}
            onClick={() => setLinkFormOpen((v) => !v)}
          >
            <Link2 size={13} aria-hidden />
            แนบลิงก์ Drive
          </Button>
        </div>
      </div>

      {/* Category Tag Selector for New Uploads */}
      <div className="space-y-1.5">
        <p className="text-xs text-muted">เลือกประเภทเอกสารก่อนอัปโหลดหรือแนบลิงก์</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="เลือกประเภทเอกสารที่ต้องการแนบ">
          {LAND_ATTACHMENT_CATEGORIES.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedCategory(cat)}
                className={[
                  'rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                  active
                    ? 'border-accent bg-accent text-accent-foreground'
                    : 'border-border bg-surface text-muted hover:bg-slate-50 hover:text-ink',
                ].join(' ')}
              >
                {LAND_ATTACHMENT_CATEGORY_LABEL[cat]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Drag-and-Drop / Click Upload Box */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        className={[
          'rounded-lg border-2 border-dashed p-4 text-center transition-colors',
          dragOver
            ? 'border-accent bg-sky-50/60'
            : 'border-slate-300 bg-slate-50/50 hover:border-slate-400',
        ].join(' ')}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,application/pdf,.pdf,.heic,.heif"
          aria-label="เลือกไฟล์รูปภาพหรือ PDF เพื่ออัปโหลดขึ้น Google Drive"
          className="sr-only"
          disabled={disabled}
          onChange={(e) => {
            if (e.target.files?.length) {
              void handleFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />
        <Upload size={22} className="mx-auto text-muted" aria-hidden />
        <p className="mt-1.5 text-xs font-medium text-ink">
          ลากไฟล์มาวางที่นี่ หรือ{' '}
          <button
            type="button"
            disabled={disabled}
            onClick={() => fileInputRef.current?.click()}
            className="font-semibold text-accent underline hover:text-sky-800 cursor-pointer"
          >
            เลือกไฟล์จากเครื่อง
          </button>
        </p>
        <p className="mt-0.5 text-[11px] text-muted">
          รองรับรูปภาพ (JPG, PNG, WEBP, HEIC) และ PDF · เก็บเข้า Google Drive หมวด “
          {LAND_ATTACHMENT_CATEGORY_LABEL[selectedCategory]}”
        </p>
      </div>

      {/* Optional Paste Existing Google Drive Link Form */}
      {linkFormOpen ? (
        <form
          onSubmit={(e) => void handleAddLink(e)}
          className="space-y-3 rounded-lg border border-border bg-slate-50 p-3"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="drive-link-url" label="ลิงก์ไฟล์หรือโฟลเดอร์ Google Drive">
              <Input
                id="drive-link-url"
                placeholder="https://drive.google.com/file/d/..."
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                required
              />
            </Field>
            <Field id="drive-link-label" label="ชื่อเรียกเอกสาร (ไม่บังคับ)">
              <Input
                id="drive-link-label"
                placeholder={`เช่น ${LAND_ATTACHMENT_CATEGORY_LABEL[selectedCategory]}`}
                value={linkLabel}
                onChange={(e) => setLinkLabel(e.target.value)}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              className="min-h-9 px-3 text-xs"
              onClick={() => setLinkFormOpen(false)}
            >
              ยกเลิก
            </Button>
            <Button type="submit" className="min-h-9 px-3 text-xs">
              บันทึกลิงก์เอกสาร
            </Button>
          </div>
        </form>
      ) : null}

      {/* Active Upload Queue */}
      {queue.length > 0 ? (
        <div className="space-y-2" role="status" aria-live="polite">
          {queue.map((item) => (
            <div key={item.key} className="rounded-DEFAULT border border-border bg-white px-3 py-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="truncate font-medium text-ink">กำลังอัปโหลด {item.fileName}…</span>
                <span className="tabular-nums text-muted">{item.progress}%</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full bg-accent transition-all duration-200"
                  style={{ width: `${item.progress}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="rounded-DEFAULT border border-red-200 bg-red-50 px-3 py-2 text-xs text-destructive"
        >
          {error}
        </p>
      ) : null}

      {/* Filter Tabs When Attachments Exist */}
      {attachments.length > 1 ? (
        <div className="flex flex-wrap gap-1 border-t border-border pt-3">
          <button
            type="button"
            onClick={() => setFilterCategory('all')}
            className={[
              'rounded-DEFAULT px-2 py-1 text-xs font-medium cursor-pointer',
              filterCategory === 'all' ? 'bg-slate-200/80 text-ink' : 'text-muted hover:text-ink',
            ].join(' ')}
          >
            ทั้งหมด ({attachments.length})
          </button>
          {LAND_ATTACHMENT_CATEGORIES.map((cat) => {
            const count = attachments.filter((a) => a.category === cat).length;
            if (count === 0) return null;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterCategory(cat)}
                className={[
                  'rounded-DEFAULT px-2 py-1 text-xs font-medium cursor-pointer',
                  filterCategory === cat ? 'bg-slate-200/80 text-ink' : 'text-muted hover:text-ink',
                ].join(' ')}
              >
                {LAND_ATTACHMENT_CATEGORY_LABEL[cat]} ({count})
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Attached Files List / Gallery */}
      {visibleAttachments.length === 0 ? (
        <p className="py-3 text-center text-xs text-muted">
          ยังไม่มีไฟล์แนบในรายการนี้ — อัปโหลดรูปโฉนด PDF หรือสลิปใบเสร็จไว้เป็นหลักฐานได้ทันที
        </p>
      ) : (
        <ul className="grid gap-2.5 sm:grid-cols-2" role="list">
          {visibleAttachments.map((att) => {
            const fullIdx = attachments.findIndex((x) => x.id === att.id);
            const isImg = isImageMime(att.mimeType);
            const isPdf = isPdfMime(att.mimeType);
            const isFolder = att.mimeType === 'application/vnd.google-apps.folder';

            return (
              <li
                key={att.id}
                className="group flex items-start gap-3 rounded-lg border border-border bg-white p-2.5 transition-colors hover:border-slate-300"
              >
                {/* Thumbnail or File Type Badge */}
                <button
                  type="button"
                  onClick={() => setPreviewIndex(fullIdx >= 0 ? fullIdx : 0)}
                  aria-label={`ดูตัวอย่าง ${att.name}`}
                  className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-DEFAULT border border-border bg-slate-100 text-muted hover:opacity-90 cursor-pointer"
                >
                  {isImg && att.thumbUrl ? (
                    <img
                      src={att.thumbUrl}
                      alt={att.name}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : isPdf ? (
                    <div className="flex flex-col items-center text-red-700">
                      <FileText size={20} aria-hidden />
                      <span className="text-[9px] font-bold">PDF</span>
                    </div>
                  ) : isFolder ? (
                    <FolderOpen size={20} className="text-amber-700" aria-hidden />
                  ) : isImg ? (
                    <ImageIcon size={20} className="text-sky-700" aria-hidden />
                  ) : (
                    <FileText size={20} aria-hidden />
                  )}
                </button>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-start justify-between gap-1">
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium ${CATEGORY_BADGE_STYLE[att.category]}`}
                    >
                      {LAND_ATTACHMENT_CATEGORY_LABEL[att.category]}
                    </span>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => void handleRemove(att)}
                      aria-label={`ลบไฟล์ ${att.name}`}
                      className="rounded p-1 text-muted opacity-70 transition-opacity hover:bg-red-50 hover:text-destructive group-hover:opacity-100 cursor-pointer"
                    >
                      <Trash2 size={13} aria-hidden />
                    </button>
                  </div>

                  <p className="truncate text-xs font-medium text-ink" title={att.name}>
                    {att.name}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-muted">
                    {att.sizeBytes ? <span className="tabular-nums">{formatFileSize(att.sizeBytes)}</span> : null}
                    <button
                      type="button"
                      onClick={() => setPreviewIndex(fullIdx >= 0 ? fullIdx : 0)}
                      className="inline-flex items-center gap-0.5 font-medium text-ink hover:text-accent cursor-pointer"
                    >
                      <Eye size={11} aria-hidden />
                      พรีวิว
                    </button>
                    <a
                      href={att.viewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 font-medium text-accent hover:underline"
                    >
                      Drive
                      <ExternalLink size={10} aria-hidden />
                    </a>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <LandAttachmentPreviewModal
        attachments={attachments}
        activeIndex={previewIndex}
        onSelectIndex={setPreviewIndex}
        onClose={() => setPreviewIndex(null)}
      />
    </div>
  );
}
