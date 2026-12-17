import {
  ChangeEvent,
  DragEvent,
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  CloudOff,
  FileText,
  History,
  ImagePlus,
  Loader2,
  Plus,
  Receipt,
  Trash2,
  User,
  X,
} from 'lucide-react';
import ThaiDateInput from '../components/ui/ThaiDateInput';
import {
  checkClaimDriveReady,
  uploadClaimReceiptToDrive,
  type ClaimDriveReadyStatus,
} from '../data/claimDriveUpload';
import { getPayerByToken } from '../data/payers';
import { listReimbursements, saveReimbursementBatch } from '../data/reimbursements';
import { buildPayerClaimHistory } from '../lib/claimHistory';
import {
  formatFileSize,
  inferAttachmentMimeType,
  isImageMime,
  validateLandAttachmentFile,
} from '../lib/googleDrive';
import {
  serializeReceiptAttachments,
  type ReimbursementReceipt,
} from '../lib/reimbursementReceipts';
import type { FaReimbPayer, FaReimbursement } from '../types';
import { formatMoney } from '../types';
import ClaimHistoryModal from '../components/ClaimHistoryModal';
import ReceiptGalleryModal from '../components/ReceiptGalleryModal';
import MoneyInput from '../components/ui/MoneyInput';

const todayInBangkok = () =>
  new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

const fileFingerprint = (file: File) => `${file.name}:${file.size}:${file.lastModified}`;

interface PendingReceiptFile {
  id: string;
  file: File;
  mimeType: string;
  previewUrl: string | null;
  progress: number;
  status: 'idle' | 'uploading' | 'uploaded' | 'error';
  uploadedReceipt?: ReimbursementReceipt;
}

interface ClaimLineItem {
  id: string;
  description: string;
  quantity: number | '';
  amount: number | '';
  files: PendingReceiptFile[];
  fileError: string;
}

interface SubmittedSummary {
  date: string;
  itemCount: number;
  receiptCount: number;
  total: number;
}

let idCounter = 0;
const nextLocalId = (prefix: string) => `${prefix}-${++idCounter}`;

const createEmptyItem = (): ClaimLineItem => ({
  id: nextLocalId('item'),
  description: '',
  quantity: 1,
  amount: '',
  files: [],
  fileError: '',
});

function formatDisplayDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const months = [
    'ม.ค.',
    'ก.พ.',
    'มี.ค.',
    'เม.ย.',
    'พ.ค.',
    'มิ.ย.',
    'ก.ค.',
    'ส.ค.',
    'ก.ย.',
    'ต.ค.',
    'พ.ย.',
    'ธ.ค.',
  ];
  const be = Number(m[1]) + 543;
  return `${Number(m[3])} ${months[Number(m[2]) - 1] || m[2]} ${be}`;
}

interface ReceiptPickerProps {
  itemIndex: number;
  files: PendingReceiptFile[];
  fileError: string;
  disabled: boolean;
  onAddFiles: (picked: File[]) => void;
  onRemoveFile: (fileId: string) => void;
  onPreviewFile: (fileIndex: number) => void;
}

function ItemReceiptPicker({
  itemIndex,
  files,
  fileError,
  disabled,
  onAddFiles,
  onRemoveFile,
  onPreviewFile,
}: ReceiptPickerProps) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const totalBytes = useMemo(
    () => files.reduce((sum, entry) => sum + entry.file.size, 0),
    [files],
  );

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    if (picked.length > 0) onAddFiles(picked);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    const picked = Array.from(e.dataTransfer.files ?? []);
    if (picked.length > 0) onAddFiles(picked);
  };

  const labelIndex = itemIndex + 1;

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={`rounded-xl border transition-colors ${
        dragging
          ? 'border-accent bg-sky-50/70'
          : 'border-slate-200/80 bg-slate-50/60'
      } p-3`}
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-sm font-medium text-ink">
          <Receipt size={15} className="text-slate-500" aria-hidden />
          <span>ใบเสร็จ / หลักฐาน</span>
          <span className="text-xs font-normal text-muted">(ถ้ามี)</span>
        </div>
        {files.length > 0 ? (
          <span className="rounded-full bg-sky-100/80 px-2 py-0.5 text-[11px] font-medium tabular-nums text-sky-800">
            {files.length} ไฟล์ · {formatFileSize(totalBytes)}
          </span>
        ) : null}
      </div>

      {files.length > 0 ? (
        <ul className="mb-3 grid grid-cols-3 gap-2 xs:grid-cols-4">
          {files.map((entry, idx) => {
            const isImg = isImageMime(entry.mimeType);
            return (
              <li
                key={entry.id}
                className="relative aspect-square overflow-hidden rounded-xl border border-slate-200/90 bg-white"
              >
                <button
                  type="button"
                  onClick={() => onPreviewFile(idx)}
                  aria-label={`ดูตัวอย่าง ${entry.file.name}`}
                  className="block h-full w-full cursor-pointer text-left"
                >
                  {isImg && entry.previewUrl ? (
                    <img
                      src={entry.previewUrl}
                      alt={entry.file.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="flex h-full w-full flex-col items-center justify-center gap-1 px-1.5 text-center text-slate-600">
                      <FileText size={22} className="text-rose-500" strokeWidth={1.75} aria-hidden />
                      <span className="line-clamp-2 w-full break-all text-[10px] leading-tight">
                        {entry.file.name}
                      </span>
                    </span>
                  )}
                </button>

                {entry.status === 'uploading' ? (
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-slate-900/55 px-2 text-white">
                    <span className="text-xs font-semibold tabular-nums">{entry.progress}%</span>
                    <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/30">
                      <div
                        className="h-full bg-white transition-all duration-150"
                        style={{ width: `${Math.max(8, entry.progress)}%` }}
                      />
                    </div>
                  </div>
                ) : null}

                {entry.status === 'uploaded' ? (
                  <span
                    aria-label="อัปโหลดแล้ว"
                    className="pointer-events-none absolute bottom-1 left-1 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white shadow-sm"
                  >
                    <Check size={12} strokeWidth={2.75} aria-hidden />
                  </span>
                ) : null}

                {!disabled ? (
                  <button
                    type="button"
                    onClick={() => onRemoveFile(entry.id)}
                    aria-label={`ลบไฟล์ ${entry.file.name}`}
                    className="absolute right-0 top-0 flex h-9 w-9 cursor-pointer items-start justify-end p-1"
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900/70 text-white shadow-sm backdrop-blur-sm transition hover:bg-slate-900">
                      <X size={13} strokeWidth={2.5} aria-hidden />
                    </span>
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => cameraRef.current?.click()}
          className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-ink transition hover:border-sky-300 hover:bg-sky-50/50 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Camera size={16} className="text-accent" aria-hidden />
          <span>ถ่ายรูป</span>
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => galleryRef.current?.click()}
          className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-sky-300 bg-sky-50/40 px-3 py-2 text-sm font-medium text-sky-900 transition hover:border-accent hover:bg-sky-50 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ImagePlus size={16} className="text-accent" aria-hidden />
          <span>{files.length > 0 ? 'เพิ่มรูปอีก' : 'เลือกรูป / ไฟล์'}</span>
        </button>
      </div>

      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        aria-label={`ถ่ายรูปใบเสร็จ รายการที่ ${labelIndex}`}
        disabled={disabled}
        onChange={handleInputChange}
        className="sr-only"
      />
      <input
        ref={galleryRef}
        type="file"
        accept="image/*,.pdf"
        multiple
        aria-label={`เลือกรูปหรือไฟล์ใบเสร็จ รายการที่ ${labelIndex}`}
        disabled={disabled}
        onChange={handleInputChange}
        className="sr-only"
      />

      {fileError ? (
        <p role="alert" className="mt-2 flex items-start gap-1.5 text-xs text-destructive">
          <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden />
          <span>{fileError}</span>
        </p>
      ) : null}
    </div>
  );
}

export default function ClaimPage() {
  const { token = '' } = useParams();
  const [payer, setPayer] = useState<FaReimbPayer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [driveStatus, setDriveStatus] = useState<ClaimDriveReadyStatus | null>(null);
  const [submitted, setSubmitted] = useState<SubmittedSummary | null>(null);
  const [saving, setSaving] = useState(false);
  const [savingText, setSavingText] = useState('');
  const [date, setDate] = useState(todayInBangkok);
  const [items, setItems] = useState<ClaimLineItem[]>(() => [createEmptyItem()]);
  const [previewState, setPreviewState] = useState<{
    title: string;
    receipts: ReimbursementReceipt[];
    index: number;
  } | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyRows, setHistoryRows] = useState<FaReimbursement[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');

  const loadHistory = useCallback(async (targetPayer: FaReimbPayer) => {
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const rows = await listReimbursements({ payerId: targetPayer.id });
      setHistoryRows(rows);
    } catch (err) {
      setHistoryError(
        err instanceof Error ? err.message : 'โหลดประวัติรายการไม่สำเร็จ กรุณาลองใหม่',
      );
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const payerHistory = useMemo(
    () =>
      payer
        ? buildPayerClaimHistory(historyRows, payer)
        : { rounds: [], totalAmount: 0, repaidAmount: 0, waitingAmount: 0 },
    [historyRows, payer],
  );

  const objectUrlsRef = useRef<Set<string>>(new Set());

  const revokePreviewUrl = (url?: string | null) => {
    if (!url) return;
    objectUrlsRef.current.delete(url);
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
      urls.clear();
    };
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      setLoading(true);
      setError('');
      setHistoryRows([]);
      try {
        const [p, drive] = await Promise.all([
          getPayerByToken(token),
          checkClaimDriveReady(),
        ]);
        if (!active) return;
        setPayer(p);
        setDriveStatus(drive);
        if (!p) {
          setError('ลิงก์ไม่ถูกต้องหรือถูกปิดใช้งาน');
        } else {
          void loadHistory(p);
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'โหลดข้อมูลไม่สำเร็จ');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [token, loadHistory]);

  // Prevent accidental navigation & keep mobile screen awake during Google Drive uploads (matches apps/photo)
  useEffect(() => {
    if (!saving) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);

    let wakeLock: { release: () => Promise<void> } | null = null;
    let stopped = false;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (nav.wakeLock && document.visibilityState === 'visible') {
      nav.wakeLock
        .request('screen')
        .then((sentinel) => {
          if (stopped) void sentinel.release();
          else wakeLock = sentinel;
        })
        .catch(() => undefined);
    }

    return () => {
      stopped = true;
      window.removeEventListener('beforeunload', warn);
      void wakeLock?.release().catch(() => undefined);
    };
  }, [saving]);

  const total = useMemo(
    () => items.reduce((sum, item) => sum + (typeof item.amount === 'number' ? item.amount : 0), 0),
    [items],
  );

  const totalFiles = useMemo(
    () => items.reduce((sum, item) => sum + item.files.length, 0),
    [items],
  );

  const updateItem = (itemId: string, updater: (item: ClaimLineItem) => ClaimLineItem) => {
    setItems((prev) => prev.map((item) => (item.id === itemId ? updater(item) : item)));
  };

  const addFilesToItem = (itemId: string, picked: File[]) => {
    setError('');
    const currentItem = items.find((item) => item.id === itemId);
    if (!currentItem) return;

    const existingKeys = new Set(currentItem.files.map((entry) => fileFingerprint(entry.file)));
    const addedEntries: PendingReceiptFile[] = [];
    let firstError = '';

    for (const file of picked) {
      const validationError = validateLandAttachmentFile(file);
      if (validationError) {
        if (!firstError) firstError = validationError;
        continue;
      }
      const key = fileFingerprint(file);
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);

      const mimeType = inferAttachmentMimeType(file.name, file.type);
      const previewUrl = isImageMime(mimeType) ? URL.createObjectURL(file) : null;
      if (previewUrl) objectUrlsRef.current.add(previewUrl);
      addedEntries.push({
        id: nextLocalId('file'),
        file,
        mimeType,
        previewUrl,
        progress: 0,
        status: 'idle',
      });
    }

    updateItem(itemId, (item) => ({
      ...item,
      files: addedEntries.length > 0 ? [...item.files, ...addedEntries] : item.files,
      fileError: firstError,
    }));
  };

  const removeFileFromItem = (itemId: string, fileId: string) => {
    const currentItem = items.find((item) => item.id === itemId);
    const target = currentItem?.files.find((f) => f.id === fileId);
    revokePreviewUrl(target?.previewUrl);

    updateItem(itemId, (item) => ({
      ...item,
      files: item.files.filter((f) => f.id !== fileId),
      fileError: '',
    }));
  };

  const removeItem = (itemId: string) => {
    if (items.length <= 1) return;
    const target = items.find((item) => item.id === itemId);
    if (target) {
      for (const entry of target.files) {
        revokePreviewUrl(entry.previewUrl);
      }
    }
    setItems((prev) => (prev.length > 1 ? prev.filter((item) => item.id !== itemId) : prev));
  };

  const openLocalPreview = (item: ClaimLineItem, itemIndex: number, fileIndex: number) => {
    const receipts: ReimbursementReceipt[] = item.files.map((entry) => {
      if (entry.uploadedReceipt) return entry.uploadedReceipt;
      return {
        url: entry.previewUrl || '',
        name: entry.file.name,
        mimeType: entry.mimeType,
        sizeBytes: entry.file.size,
        thumbUrl: entry.previewUrl,
        previewUrl: entry.previewUrl,
      };
    });
    setPreviewState({
      title: item.description.trim() || `ใบเสร็จ รายการที่ ${itemIndex + 1}`,
      receipts,
      index: fileIndex,
    });
  };

  const updateFileState = (
    itemId: string,
    fileId: string,
    patch: Partial<PendingReceiptFile>,
  ) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id !== itemId
          ? item
          : {
              ...item,
              files: item.files.map((entry) =>
                entry.id === fileId ? { ...entry, ...patch } : entry,
              ),
            },
      ),
    );
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!payer || saving) return;

    const normalizedItems = items.map((item, idx) => ({
      item,
      index: idx + 1,
      description: item.description.trim(),
      quantity: Number(item.quantity) > 0 ? Number(item.quantity) : 1,
      amount: Number(item.amount) || 0,
    }));

    const incomplete = normalizedItems.find((row) => !row.description || row.amount <= 0);
    if (incomplete) {
      setError(
        `รายการที่ ${incomplete.index}: กรุณากรอกชื่อรายการและราคาให้มากกว่า 0 บาท`,
      );
      return;
    }
    const validItems = normalizedItems;

    setSaving(true);
    setError('');

    try {
      const pendingUploads = validItems.flatMap((row) =>
        row.item.files.map((entry) => ({ itemId: row.item.id, entry })),
      );
      const totalToUpload = pendingUploads.length;
      let uploadedCount = 0;

      const prepared: Array<{
        description: string;
        quantity: number;
        amount: number;
        receiptUrl: string | null;
      }> = [];

      for (const row of validItems) {
        const uploadedReceipts: ReimbursementReceipt[] = [];

        for (const entry of row.item.files) {
          uploadedCount += 1;
          if (entry.uploadedReceipt) {
            uploadedReceipts.push(entry.uploadedReceipt);
            continue;
          }

          setSavingText(`กำลังอัปโหลดใบเสร็จ ${uploadedCount}/${totalToUpload}…`);
          updateFileState(row.item.id, entry.id, { status: 'uploading', progress: 0 });
          try {
            const receipt = await uploadClaimReceiptToDrive({
              file: entry.file,
              shareToken: token,
              date,
              onProgress: (percent) => {
                updateFileState(row.item.id, entry.id, { progress: percent });
              },
            });
            updateFileState(row.item.id, entry.id, {
              status: 'uploaded',
              progress: 100,
              uploadedReceipt: receipt,
            });
            uploadedReceipts.push(receipt);
          } catch (uploadErr) {
            updateFileState(row.item.id, entry.id, { status: 'error' });
            throw uploadErr;
          }
        }

        prepared.push({
          description: row.description,
          quantity: row.quantity,
          amount: row.amount,
          receiptUrl: serializeReceiptAttachments(uploadedReceipts),
        });
      }

      setSavingText('กำลังบันทึกข้อมูล…');
      await saveReimbursementBatch({
        date,
        payerName: payer.name,
        payerId: payer.id,
        items: prepared,
      });

      const submittedTotal = prepared.reduce((sum, row) => sum + row.amount, 0);
      for (const item of items) {
        for (const entry of item.files) {
          revokePreviewUrl(entry.previewUrl);
        }
      }

      setSubmitted({
        date,
        itemCount: prepared.length,
        receiptCount: totalToUpload,
        total: submittedTotal,
      });
      setItems([createEmptyItem()]);
      void loadHistory(payer);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกข้อมูลไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setSaving(false);
      setSavingText('');
    }
  };

  const openHistoryModal = () => {
    setHistoryOpen(true);
    if (payer) void loadHistory(payer);
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-ink">
      <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-white/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center justify-between px-4 py-2">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent text-white">
              <Receipt size={15} aria-hidden />
            </span>
            <span className="text-sm font-semibold tracking-tight text-ink">GoldenMole</span>
          </div>
          <Link
            to="/login"
            className="inline-flex min-h-11 items-center rounded-lg px-2.5 text-xs font-medium text-muted transition hover:bg-slate-100 hover:text-ink"
          >
            แอดมิน
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-lg px-4 pb-36 pt-5">
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-20 text-muted">
            <Loader2 size={24} className="animate-spin text-accent" aria-hidden />
            <p className="text-sm">กำลังโหลดข้อมูล…</p>
          </div>
        ) : !payer ? (
          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 text-center shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-destructive">
              <AlertCircle size={22} aria-hidden />
            </div>
            <h1 className="text-lg font-semibold text-ink">ไม่สามารถเปิดลิงก์นี้ได้</h1>
            <p className="mt-1.5 text-sm text-muted">
              {error || 'ลิงก์ไม่ถูกต้องหรือถูกปิดใช้งาน กรุณาติดต่อแอดมินเพื่อขอลิงก์ใหม่'}
            </p>
          </div>
        ) : submitted ? (
          <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="flex flex-col items-center text-center">
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                <CheckCircle2 size={30} strokeWidth={2} aria-hidden />
              </div>
              <h1 className="text-xl font-semibold tracking-tight text-ink">ส่งข้อมูลเรียบร้อยแล้ว</h1>
              <p className="mt-1 text-sm text-muted">
                บันทึกเข้าระบบให้คุณ <span className="font-medium text-ink">{payer.name}</span> แล้ว
                รอแอดมินตรวจสอบและโอนเบิกคืน
              </p>
            </div>

            <dl className="mt-6 space-y-2.5 rounded-xl bg-slate-50/90 p-4 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-muted">วันที่จ่าย</dt>
                <dd className="font-medium text-ink">{formatDisplayDate(submitted.date)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-muted">จำนวนรายการ</dt>
                <dd className="font-medium tabular-nums text-ink">{submitted.itemCount} รายการ</dd>
              </div>
              {submitted.receiptCount > 0 ? (
                <div className="flex items-center justify-between">
                  <dt className="text-muted">ใบเสร็จบน Google Drive</dt>
                  <dd className="font-medium tabular-nums text-emerald-700">
                    อัปโหลดแล้ว {submitted.receiptCount} ไฟล์
                  </dd>
                </div>
              ) : null}
              <div className="flex items-center justify-between border-t border-slate-200/80 pt-2.5">
                <dt className="font-medium text-ink">ยอดรวมทั้งหมด</dt>
                <dd className="text-base font-semibold tabular-nums text-accent">
                  {formatMoney(submitted.total)} บาท
                </dd>
              </div>
            </dl>

            <button
              type="button"
              onClick={() => {
                setSubmitted(null);
                setError('');
              }}
              className="mt-5 inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent px-4 py-3 text-base font-medium text-white shadow-sm transition hover:bg-sky-800 active:scale-[0.99]"
            >
              <Plus size={18} aria-hidden />
              ส่งรายการเพิ่ม
            </button>

            <button
              type="button"
              onClick={openHistoryModal}
              className="mt-2.5 inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-sm font-medium text-ink transition hover:border-sky-300 hover:bg-sky-50/50 active:scale-[0.99]"
            >
              <History size={16} className="text-accent" aria-hidden />
              <span>สถานะรายการที่ส่งแล้ว</span>
              {payerHistory.rounds.length > 0 ? (
                <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-sky-900">
                  {payerHistory.rounds.length} รอบ
                </span>
              ) : null}
            </button>
          </section>
        ) : (
          <form id="claim-form" onSubmit={submit} className="space-y-4">
            <section className="space-y-2 px-0.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-200/80 bg-sky-50 px-3 py-1 text-xs font-medium text-sky-900">
                  <User size={13} aria-hidden />
                  <span>ผู้สำรองจ่าย:</span>
                  <span className="font-semibold">{payer.name}</span>
                </div>

                <button
                  type="button"
                  onClick={openHistoryModal}
                  className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-slate-200/90 bg-white px-3 py-1.5 text-xs font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:border-sky-300 hover:bg-sky-50/60 active:scale-[0.99]"
                >
                  <History size={14} className="text-accent" aria-hidden />
                  <span>สถานะรายการที่ส่งแล้ว</span>
                  {payerHistory.rounds.length > 0 ? (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                        payerHistory.waitingAmount > 0
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {payerHistory.rounds.length} รอบ
                    </span>
                  ) : null}
                </button>
              </div>
              <h1 className="text-2xl font-semibold tracking-tight text-ink">
                แจ้งรายการสำรองจ่าย
              </h1>
              <p className="text-sm leading-relaxed text-muted">
                กรอกรายการที่จ่ายไปและแนบใบเสร็จได้หลายรูป ระบบจะจัดเก็บไฟล์ลง Google Drive ให้อัตโนมัติ
              </p>
            </section>

            {driveStatus && !driveStatus.ready ? (
              <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs leading-relaxed text-amber-900">
                <CloudOff size={16} className="mt-0.5 shrink-0 text-amber-600" aria-hidden />
                <div>
                  <p className="font-medium">ระบบยังไม่ได้เชื่อมต่อ Google Drive</p>
                  <p className="mt-0.5 text-amber-800/90">
                    สามารถส่งรายการแบบไม่แนบใบเสร็จได้ หรือแจ้งแอดมินเชื่อมต่อบัญชี Google Drive ก่อนแนบรูปใบเสร็จ
                  </p>
                </div>
              </div>
            ) : null}

            <section className="rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <label
                htmlFor="claim-date"
                className="flex items-center justify-between gap-3"
              >
                <span className="flex items-center gap-2 text-sm font-medium text-ink">
                  <Calendar size={16} className="text-accent" aria-hidden />
                  วันที่จ่าย
                </span>
                <ThaiDateInput
                  id="claim-date"
                  value={date}
                  disabled={saving}
                  onChange={(e) => setDate(e.target.value)}
                  required
                  className="min-h-11 w-44 rounded-xl border border-slate-200 bg-slate-50/70 pl-3 py-2 text-base font-medium tabular-nums text-ink transition focus:border-accent focus:bg-white"
                />
              </label>
            </section>

            <div className="space-y-3.5">
              {items.map((item, index) => (
                <section
                  key={item.id}
                  className="space-y-3.5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                      รายการที่ {index + 1}
                    </span>
                    {items.length > 1 ? (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => removeItem(item.id)}
                        aria-label={`ลบรายการที่ ${index + 1}`}
                        className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted transition hover:bg-rose-50 hover:text-destructive disabled:opacity-50"
                      >
                        <Trash2 size={14} aria-hidden />
                        <span>ลบ</span>
                      </button>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor={`claim-item-${item.id}`}
                      className="block text-sm font-medium text-ink"
                    >
                      รายการที่จ่าย
                    </label>
                    <input
                      id={`claim-item-${item.id}`}
                      type="text"
                      placeholder="เช่น ค่าน้ำมัน, ค่าอุปกรณ์, ค่าอาหาร"
                      value={item.description}
                      disabled={saving}
                      onChange={(e) =>
                        updateItem(item.id, (prev) => ({ ...prev, description: e.target.value }))
                      }
                      required
                      className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-base text-ink placeholder:text-slate-400 transition focus:border-accent focus:bg-white"
                    />
                  </div>

                  <div className="grid grid-cols-[5.5rem_1fr] gap-2.5">
                    <div className="space-y-1.5">
                      <label
                        htmlFor={`claim-qty-${item.id}`}
                        className="block text-sm font-medium text-ink"
                      >
                        จำนวน
                      </label>
                      <MoneyInput
                        id={`claim-qty-${item.id}`}
                        placeholder="1"
                        value={item.quantity}
                        disabled={saving}
                        onValueChange={(v) =>
                          updateItem(item.id, (prev) => ({ ...prev, quantity: v === '' ? '' : v }))
                        }
                        required
                        className="min-h-[46px] rounded-xl border-slate-200 bg-slate-50/50 text-center text-base focus:bg-white"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor={`claim-amount-${item.id}`}
                        className="block text-sm font-medium text-ink"
                      >
                        ราคา (บาท)
                      </label>
                      <MoneyInput
                        id={`claim-amount-${item.id}`}
                        placeholder="0.00"
                        value={item.amount}
                        disabled={saving}
                        onValueChange={(v) =>
                          updateItem(item.id, (prev) => ({ ...prev, amount: v }))
                        }
                        required
                        className="min-h-[46px] rounded-xl border-slate-200 bg-slate-50/50 text-right text-base font-medium focus:bg-white"
                      />
                    </div>
                  </div>

                  <ItemReceiptPicker
                    itemIndex={index}
                    files={item.files}
                    fileError={item.fileError}
                    disabled={saving}
                    onAddFiles={(picked) => addFilesToItem(item.id, picked)}
                    onRemoveFile={(fileId) => removeFileFromItem(item.id, fileId)}
                    onPreviewFile={(fileIndex) => openLocalPreview(item, index, fileIndex)}
                  />
                </section>
              ))}
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={() => setItems((prev) => [...prev, createEmptyItem()])}
              className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-white/80 px-4 py-3 text-sm font-medium text-slate-700 transition hover:border-accent hover:bg-sky-50/40 hover:text-accent active:scale-[0.99] disabled:opacity-50"
            >
              <Plus size={17} aria-hidden />
              เพิ่มรายการ
            </button>

            {error ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-destructive"
              >
                <AlertCircle size={17} className="mt-0.5 shrink-0" aria-hidden />
                <span>{error}</span>
              </div>
            ) : null}
          </form>
        )}
      </main>

      {!loading && payer && !submitted ? (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/80 bg-white/95 shadow-[0_-4px_20px_rgba(15,23,42,0.05)] backdrop-blur-md">
          <div className="mx-auto max-w-lg px-4 pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-3">
            <div className="mb-2.5 flex items-baseline justify-between gap-2">
              <p className="text-xs text-muted">
                {items.length} รายการ
                {totalFiles > 0 ? ` · ${totalFiles} ไฟล์ใบเสร็จ` : ''}
              </p>
              <p className="text-sm text-muted">
                รวม{' '}
                <span className="text-lg font-semibold tabular-nums text-ink">
                  {formatMoney(total)}
                </span>{' '}
                บาท
              </p>
            </div>
            <button
              type="submit"
              form="claim-form"
              disabled={saving}
              className="inline-flex min-h-[50px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-base font-medium text-white shadow-sm transition hover:bg-sky-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? (
                <>
                  <Loader2 size={18} className="animate-spin" aria-hidden />
                  <span>{savingText || 'กำลังส่งข้อมูล…'}</span>
                </>
              ) : (
                'ส่งข้อมูล'
              )}
            </button>
          </div>
        </div>
      ) : null}

      {payer ? (
        <ClaimHistoryModal
          open={historyOpen}
          payerName={payer.name}
          history={payerHistory}
          loading={historyLoading}
          error={historyError}
          receiptModalOpen={previewState !== null}
          onRefresh={() => void loadHistory(payer)}
          onClose={() => setHistoryOpen(false)}
          onOpenReceipts={(title, receipts) =>
            setPreviewState({ title, receipts, index: 0 })
          }
        />
      ) : null}

      <ReceiptGalleryModal
        open={previewState !== null}
        title={previewState?.title || 'ใบเสร็จ'}
        receipts={previewState?.receipts || []}
        initialIndex={previewState?.index || 0}
        onClose={() => setPreviewState(null)}
      />
    </div>
  );
}
