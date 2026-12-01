import type { FaLandDeal } from '../types';
import { getDealDisplayTitle } from './landDeals';

export const LAND_DRIVE_ROOT_FOLDER = 'GoldenMole Land';
export const MAX_ATTACHMENT_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB
export const DRIVE_CHUNK_SIZE = 8 * 256 * 1024; // 2 MiB (multiple of 256 KiB required by Google Drive)

export const ALLOWED_ATTACHMENT_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
]);

const EXT_TO_MIME: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
};

export function inferAttachmentMimeType(fileName: string, rawType?: string | null): string {
  const cleanType = String(rawType ?? '').trim().toLowerCase();
  if (ALLOWED_ATTACHMENT_MIMES.has(cleanType)) return cleanType;
  const ext = fileName.split('.').pop()?.trim().toLowerCase() || '';
  return EXT_TO_MIME[ext] || cleanType || 'application/octet-stream';
}

export function isPdfMime(mimeType?: string | null): boolean {
  return String(mimeType ?? '').toLowerCase() === 'application/pdf';
}

export function isImageMime(mimeType?: string | null): boolean {
  return String(mimeType ?? '').toLowerCase().startsWith('image/');
}

export function validateLandAttachmentFile(file: {
  name: string;
  type?: string | null;
  size: number;
}): string | null {
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return 'ไฟล์ว่างเปล่า กรุณาเลือกไฟล์ใหม่';
  }
  if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
    return 'ขนาดไฟล์เกินกำหนด (สูงสุด 50 MB ต่อไฟล์)';
  }
  const mime = inferAttachmentMimeType(file.name, file.type);
  if (!ALLOWED_ATTACHMENT_MIMES.has(mime)) {
    return 'รองรับเฉพาะไฟล์รูปภาพ (JPG, PNG, WEBP, GIF, HEIC) และไฟล์ PDF เท่านั้น';
  }
  return null;
}

export interface ParsedDriveLink {
  kind: 'file' | 'folder';
  id: string;
  url: string;
}

const DRIVE_ID_RE = /^[A-Za-z0-9_-]{10,200}$/;

export function extractDriveLinkInfo(rawUrl?: string | null): ParsedDriveLink | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.toLowerCase();
  if (
    host !== 'drive.google.com' &&
    host !== 'docs.google.com' &&
    !host.endsWith('.drive.google.com')
  ) {
    return null;
  }

  const folderMatch = /\/folders\/([A-Za-z0-9_-]{10,200})/.exec(parsed.pathname);
  if (folderMatch) {
    const id = folderMatch[1];
    return {
      kind: 'folder',
      id,
      url: `https://drive.google.com/drive/folders/${encodeURIComponent(id)}`,
    };
  }

  const fileMatch = /\/(?:file|document|spreadsheets|presentation)\/d\/([A-Za-z0-9_-]{10,200})/.exec(
    parsed.pathname,
  );
  if (fileMatch) {
    const id = fileMatch[1];
    return {
      kind: 'file',
      id,
      url: `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`,
    };
  }

  const queryId = parsed.searchParams.get('id') || '';
  if (DRIVE_ID_RE.test(queryId)) {
    return {
      kind: 'file',
      id: queryId,
      url: `https://drive.google.com/file/d/${encodeURIComponent(queryId)}/view`,
    };
  }

  return null;
}

export function buildDriveFileUrls(driveFileId: string, mimeType?: string | null) {
  const id = encodeURIComponent(driveFileId);
  const image = isImageMime(mimeType);
  return {
    viewUrl: `https://drive.google.com/file/d/${id}/view`,
    previewUrl: `https://drive.google.com/file/d/${id}/preview`,
    downloadUrl: `https://drive.google.com/uc?export=download&id=${id}`,
    thumbUrl: image
      ? `https://lh3.googleusercontent.com/d/${id}=s640`
      : `https://drive.google.com/thumbnail?id=${id}&sz=w640`,
  };
}

export function buildDriveFolderUrl(folderId: string): string {
  return `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`;
}

export function buildLandDriveFolderTitle(
  deal: Pick<FaLandDeal, 'location' | 'titleDeedNo' | 'previousOwner'>,
): string {
  const primary = getDealDisplayTitle(deal);
  const owner = deal.previousOwner.trim();
  const combined =
    owner && !primary.includes(owner) ? `${primary} - ${owner}` : primary;
  return combined
    .replace(/[\u0000-\u001f\u007f/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || 'แปลงที่ดิน';
}

export function formatFileSize(bytes?: number | null): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function nextOffsetFromRange(range: string | null): number {
  const m = range ? /bytes=(\d+)-(\d+)/.exec(range) : null;
  return m ? Number(m[2]) + 1 : 0;
}

interface PutChunkResult {
  status: number;
  body: string;
  range: string | null;
}

function putChunk(
  url: string,
  body: Blob | null,
  contentRange: string,
  onProgress: (loaded: number) => void,
  signal?: AbortSignal,
): Promise<PutChunkResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Range', contentRange);
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => {
      signal?.removeEventListener('abort', abort);
      resolve({
        status: xhr.status,
        body: xhr.responseText,
        range: xhr.getResponseHeader('Range'),
      });
    };
    xhr.onerror = () => {
      signal?.removeEventListener('abort', abort);
      resolve({ status: 0, body: '', range: null });
    };
    xhr.onabort = () => {
      signal?.removeEventListener('abort', abort);
      reject(new Error('ยกเลิกการอัปโหลดแล้ว'));
    };
    signal?.addEventListener('abort', abort);
    xhr.send(body);
  });
}

export async function uploadResumableToDrive(
  file: Blob,
  uploadUrl: string,
  opts: {
    onProgress?: (percent: number) => void;
    signal?: AbortSignal;
    chunkSize?: number;
  } = {},
): Promise<{ id: string }> {
  const total = file.size;
  const chunkSize = opts.chunkSize ?? DRIVE_CHUNK_SIZE;
  let offset = 0;
  let attempt = 0;

  while (true) {
    if (opts.signal?.aborted) throw new Error('ยกเลิกการอัปโหลดแล้ว');
    const end = Math.min(offset + chunkSize, total);
    const res = await putChunk(
      uploadUrl,
      file.slice(offset, end),
      `bytes ${offset}-${end - 1}/${total}`,
      (loaded) => {
        const pct = total > 0 ? Math.min(99, Math.round(((offset + loaded) / total) * 100)) : 0;
        opts.onProgress?.(pct);
      },
      opts.signal,
    );

    if (res.status === 200 || res.status === 201) {
      opts.onProgress?.(100);
      const parsed = JSON.parse(res.body) as { id?: string };
      if (!parsed?.id) throw new Error('Google Drive ไม่ส่งรหัสไฟล์กลับมา');
      return { id: parsed.id };
    }

    if (res.status === 308) {
      offset = res.range ? nextOffsetFromRange(res.range) : end;
      attempt = 0;
      continue;
    }

    if (res.status === 404 || res.status === 410) {
      throw new Error('เซสชันอัปโหลด Google Drive หมดอายุ กรุณาลองอัปโหลดใหม่อีกครั้ง');
    }

    const retryable = res.status === 0 || res.status === 429 || res.status >= 500;
    if (!retryable || attempt >= 5) {
      throw new Error('อัปโหลดไฟล์ไปยัง Google Drive ไม่สำเร็จ กรุณาลองอีกครั้ง');
    }

    const delayMs = Math.min(1000 * 2 ** attempt, 15_000);
    attempt += 1;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, delayMs);
      opts.signal?.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(new Error('ยกเลิกการอัปโหลดแล้ว'));
        },
        { once: true },
      );
    });

    // Query Drive for committed byte offset (matches apps/photo/src/lib/resumable.ts)
    const statusRes = await putChunk(uploadUrl, null, `bytes */${total}`, () => undefined, opts.signal);
    if (statusRes.status === 200 || statusRes.status === 201) {
      opts.onProgress?.(100);
      const parsed = JSON.parse(statusRes.body) as { id?: string };
      if (!parsed?.id) throw new Error('Google Drive ไม่ส่งรหัสไฟล์กลับมา');
      return { id: parsed.id };
    }
    if (statusRes.status === 404 || statusRes.status === 410) {
      throw new Error('เซสชันอัปโหลด Google Drive หมดอายุ กรุณาลองอัปโหลดใหม่อีกครั้ง');
    }
    if (statusRes.status === 308) {
      offset = nextOffsetFromRange(statusRes.range);
    }
  }
}
