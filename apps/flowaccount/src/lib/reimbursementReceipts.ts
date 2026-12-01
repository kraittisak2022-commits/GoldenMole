import {
  buildDriveFileUrls,
  extractDriveLinkInfo,
  inferAttachmentMimeType,
  isImageMime,
  isPdfMime,
} from './googleDrive';

export interface ReimbursementReceipt {
  url: string;
  name: string;
  mimeType: string;
  sizeBytes?: number;
  driveFileId?: string | null;
  driveFolderId?: string | null;
  previewUrl?: string | null;
  thumbUrl?: string | null;
  downloadUrl?: string | null;
}

function filenameFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const segment = parsed.pathname.split('/').filter(Boolean).pop() || '';
    const decoded = decodeURIComponent(segment);
    if (decoded && decoded !== 'view' && decoded !== 'preview') return decoded;
  } catch {
    // ignore malformed URL
  }
  return 'ใบเสร็จ';
}

function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

function normalizeUrlReceipt(rawUrl: string): ReimbursementReceipt | null {
  const trimmed = rawUrl.trim();
  if (!isHttpUrl(trimmed)) return null;

  const drive = extractDriveLinkInfo(trimmed);
  if (drive && drive.kind === 'file') {
    const urls = buildDriveFileUrls(drive.id, 'image/jpeg');
    return {
      url: urls.viewUrl,
      name: 'ใบเสร็จ (Google Drive)',
      mimeType: 'image/jpeg',
      driveFileId: drive.id,
      previewUrl: urls.previewUrl,
      thumbUrl: urls.thumbUrl,
      downloadUrl: urls.downloadUrl,
    };
  }

  const name = filenameFromUrl(trimmed);
  const mimeType = inferAttachmentMimeType(name);
  return {
    url: trimmed,
    name,
    mimeType,
    thumbUrl: isImageMime(mimeType) ? trimmed : null,
    previewUrl: trimmed,
    downloadUrl: trimmed,
  };
}

function normalizeObjectReceipt(raw: Record<string, unknown>): ReimbursementReceipt | null {
  const url = typeof raw.url === 'string' ? raw.url.trim() : '';
  const driveFileId =
    typeof raw.driveFileId === 'string' && raw.driveFileId.trim()
      ? raw.driveFileId.trim()
      : extractDriveLinkInfo(url)?.id ?? null;

  if (!url && !driveFileId) return null;

  const rawName = typeof raw.name === 'string' ? raw.name.trim() : '';
  const name = rawName || (url ? filenameFromUrl(url) : 'ใบเสร็จ');
  const rawMime = typeof raw.mimeType === 'string' ? raw.mimeType.trim() : '';
  const mimeType = inferAttachmentMimeType(name, rawMime || undefined);
  const driveUrls = driveFileId ? buildDriveFileUrls(driveFileId, mimeType) : null;

  const resolvedUrl = url || driveUrls?.viewUrl || '';
  if (!isHttpUrl(resolvedUrl) && !resolvedUrl.startsWith('blob:')) return null;

  const sizeBytes =
    typeof raw.sizeBytes === 'number' && Number.isFinite(raw.sizeBytes) && raw.sizeBytes >= 0
      ? raw.sizeBytes
      : undefined;

  return {
    url: resolvedUrl,
    name,
    mimeType,
    ...(sizeBytes !== undefined ? { sizeBytes } : {}),
    ...(driveFileId ? { driveFileId } : {}),
    ...(typeof raw.driveFolderId === 'string' && raw.driveFolderId.trim()
      ? { driveFolderId: raw.driveFolderId.trim() }
      : {}),
    previewUrl:
      typeof raw.previewUrl === 'string' && raw.previewUrl.trim()
        ? raw.previewUrl.trim()
        : driveUrls?.previewUrl ?? resolvedUrl,
    thumbUrl:
      raw.thumbUrl === null
        ? null
        : typeof raw.thumbUrl === 'string' && raw.thumbUrl.trim()
          ? raw.thumbUrl.trim()
          : isImageMime(mimeType)
            ? driveUrls?.thumbUrl ?? resolvedUrl
            : null,
    downloadUrl:
      typeof raw.downloadUrl === 'string' && raw.downloadUrl.trim()
        ? raw.downloadUrl.trim()
        : driveUrls?.downloadUrl ?? resolvedUrl,
  };
}

export function isImageReceipt(
  receipt: Pick<ReimbursementReceipt, 'mimeType' | 'name' | 'url'>,
): boolean {
  if (isPdfMime(receipt.mimeType)) return false;
  if (isImageMime(receipt.mimeType)) return true;
  const inferred = inferAttachmentMimeType(receipt.name || filenameFromUrl(receipt.url));
  return isImageMime(inferred);
}

export function parseReceiptAttachments(raw?: string | null): ReimbursementReceipt[] {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      const out: ReimbursementReceipt[] = [];
      for (const entry of list) {
        if (typeof entry === 'string') {
          const item = normalizeUrlReceipt(entry);
          if (item) out.push(item);
        } else if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
          const item = normalizeObjectReceipt(entry as Record<string, unknown>);
          if (item) out.push(item);
        }
      }
      return out;
    } catch {
      return [];
    }
  }

  const single = normalizeUrlReceipt(trimmed);
  return single ? [single] : [];
}

export function serializeReceiptAttachments(receipts: ReimbursementReceipt[]): string | null {
  const cleaned = receipts
    .map((item) => normalizeObjectReceipt(item as unknown as Record<string, unknown>))
    .filter((item): item is ReimbursementReceipt => item !== null);
  if (cleaned.length === 0) return null;
  return JSON.stringify(cleaned);
}
