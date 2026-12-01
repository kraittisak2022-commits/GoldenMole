import {
  buildDriveFileUrls,
  inferAttachmentMimeType,
  isImageMime,
  uploadResumableToDrive,
  validateLandAttachmentFile,
} from '../lib/googleDrive';
import type { ReimbursementReceipt } from '../lib/reimbursementReceipts';

export const REIMB_DRIVE_ROOT_FOLDER = 'GoldenMole Reimbursements';

export interface ClaimDriveReadyStatus {
  ready: boolean;
  mode: 'server' | 'mock' | 'unconfigured';
  email: string | null;
  rootFolder: string;
}

const DRIVE_NOT_READY_MESSAGE =
  'ระบบยังไม่ได้เชื่อมต่อ Google Drive สำหรับเก็บใบเสร็จ กรุณาแจ้งแอดมินเชื่อมต่อบัญชี Google Drive ก่อนแนบไฟล์';

function translateDriveApiError(status: number, code?: string, serverMessage?: string): string {
  if (
    status === 503 ||
    code === 'drive_not_connected' ||
    code === 'not_configured'
  ) {
    return DRIVE_NOT_READY_MESSAGE;
  }
  if (status === 401 || code === 'invalid_claim_token') {
    return 'ลิงก์ไม่ถูกต้องหรือถูกปิดใช้งาน กรุณาขอลิงก์ใหม่จากแอดมิน';
  }
  if (serverMessage && serverMessage.trim()) return serverMessage.trim();
  return 'อัปโหลดใบเสร็จไปยัง Google Drive ไม่สำเร็จ กรุณาลองอีกครั้ง';
}

export async function checkClaimDriveReady(): Promise<ClaimDriveReadyStatus> {
  try {
    const res = await fetch('/api/drive/status', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return {
        ready: false,
        mode: 'unconfigured',
        email: null,
        rootFolder: REIMB_DRIVE_ROOT_FOLDER,
      };
    }
    const raw = (await res.json()) as {
      mode?: string;
      connected?: boolean;
      email?: string | null;
    };
    const mode =
      raw.mode === 'mock'
        ? 'mock'
        : raw.mode === 'server'
          ? 'server'
          : 'unconfigured';
    const ready = mode === 'mock' || (mode === 'server' && Boolean(raw.connected));
    return {
      ready,
      mode,
      email: raw.email ?? null,
      rootFolder: REIMB_DRIVE_ROOT_FOLDER,
    };
  } catch {
    return {
      ready: false,
      mode: 'unconfigured',
      email: null,
      rootFolder: REIMB_DRIVE_ROOT_FOLDER,
    };
  }
}

export interface UploadClaimReceiptArgs {
  file: File;
  shareToken: string;
  date?: string;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

export async function uploadClaimReceiptToDrive(
  args: UploadClaimReceiptArgs,
): Promise<ReimbursementReceipt> {
  const validationError = validateLandAttachmentFile(args.file);
  if (validationError) throw new Error(validationError);

  const mimeType = inferAttachmentMimeType(args.file.name, args.file.type);
  const startRes = await fetch('/api/drive/claim-start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      shareToken: args.shareToken,
      name: args.file.name,
      mimeType,
      size: args.file.size,
      date: args.date,
    }),
    signal: args.signal,
  });

  const startData = (await startRes.json().catch(() => ({}))) as {
    uploadUrl?: string;
    folderId?: string;
    mockFileId?: string;
    error?: string;
    message?: string;
  };

  if (!startRes.ok) {
    throw new Error(translateDriveApiError(startRes.status, startData.error, startData.message));
  }

  let uploadedFileId = '';
  const folderId = startData.folderId || '';

  if (startData.mockFileId && !startData.uploadUrl) {
    uploadedFileId = startData.mockFileId;
    args.onProgress?.(100);
  } else if (startData.uploadUrl) {
    const uploaded = await uploadResumableToDrive(args.file, startData.uploadUrl, {
      onProgress: args.onProgress,
      signal: args.signal,
    });
    uploadedFileId = uploaded.id;
  } else {
    throw new Error('ไม่ได้รับลิงก์อัปโหลดจาก Google Drive');
  }

  const completeRes = await fetch('/api/drive/claim-complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      shareToken: args.shareToken,
      fileId: uploadedFileId,
      folderId,
      date: args.date,
      name: args.file.name,
      mimeType,
      sizeBytes: args.file.size,
    }),
    signal: args.signal,
  });

  const completeData = (await completeRes.json().catch(() => ({}))) as {
    driveFileId?: string;
    driveFolderId?: string | null;
    name?: string;
    mimeType?: string;
    sizeBytes?: number;
    error?: string;
    message?: string;
  };

  if (!completeRes.ok || !completeData.driveFileId) {
    throw new Error(
      translateDriveApiError(completeRes.status, completeData.error, completeData.message),
    );
  }

  const resolvedMime = completeData.mimeType || mimeType;
  const urls = buildDriveFileUrls(completeData.driveFileId, resolvedMime);

  return {
    url: urls.viewUrl,
    name: completeData.name || args.file.name,
    mimeType: resolvedMime,
    sizeBytes: completeData.sizeBytes ?? args.file.size,
    driveFileId: completeData.driveFileId,
    driveFolderId: completeData.driveFolderId ?? (folderId || null),
    previewUrl: urls.previewUrl,
    thumbUrl: isImageMime(resolvedMime) ? urls.thumbUrl : null,
    downloadUrl: urls.downloadUrl,
  };
}
