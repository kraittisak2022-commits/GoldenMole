import {
  buildDriveFileUrls,
  buildLandDriveFolderTitle,
  extractDriveLinkInfo,
  inferAttachmentMimeType,
  LAND_DRIVE_ROOT_FOLDER,
  uploadResumableToDrive,
  validateLandAttachmentFile,
} from '../lib/googleDrive';
import type { FaLandAttachment, FaLandDeal, LandAttachmentCategory } from '../types';
import { LAND_ATTACHMENT_CATEGORY_LABEL, newId } from '../types';

export interface GoogleDriveConnectionStatus {
  mode: 'server' | 'browser_oauth' | 'mock' | 'unconfigured';
  connected: boolean;
  email: string | null;
  connectedAt: string | null;
  rootFolder: string;
  missingEnv: string[];
  hasBrowserClientId: boolean;
}

function readBrowserGoogleClientId(): string {
  const raw = (import.meta.env as Record<string, unknown>).VITE_GOOGLE_CLIENT_ID;
  return typeof raw === 'string' ? raw.trim() : '';
}

export async function getGoogleDriveStatus(): Promise<GoogleDriveConnectionStatus> {
  const hasBrowserClientId = Boolean(readBrowserGoogleClientId());
  try {
    const res = await fetch('/api/drive/status', { headers: { Accept: 'application/json' } });
    if (res.ok) {
      const data = (await res.json()) as {
        mode?: 'server' | 'mock' | 'unconfigured';
        connected?: boolean;
        email?: string | null;
        connectedAt?: string | null;
        rootFolder?: string;
        missingEnv?: string[];
      };
      if (data.mode === 'unconfigured' && hasBrowserClientId) {
        return {
          mode: 'browser_oauth',
          connected: true,
          email: null,
          connectedAt: null,
          rootFolder: data.rootFolder || LAND_DRIVE_ROOT_FOLDER,
          missingEnv: data.missingEnv ?? [],
          hasBrowserClientId: true,
        };
      }
      return {
        mode: data.mode || 'unconfigured',
        connected: Boolean(data.connected),
        email: data.email ?? null,
        connectedAt: data.connectedAt ?? null,
        rootFolder: data.rootFolder || LAND_DRIVE_ROOT_FOLDER,
        missingEnv: data.missingEnv ?? [],
        hasBrowserClientId,
      };
    }
  } catch {
    // API route unavailable in static preview; fall back gracefully
  }

  return {
    mode: hasBrowserClientId ? 'browser_oauth' : 'unconfigured',
    connected: hasBrowserClientId,
    email: null,
    connectedAt: null,
    rootFolder: LAND_DRIVE_ROOT_FOLDER,
    missingEnv: ['SUPABASE_SERVICE_ROLE_KEY', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
    hasBrowserClientId,
  };
}

export async function startServerGoogleDriveConnect(adminId: string): Promise<string> {
  const res = await fetch('/api/drive/connect', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-fa-admin-id': adminId,
    },
    body: '{}',
  });
  const data = (await res.json().catch(() => ({}))) as { url?: string; message?: string };
  if (!res.ok || !data.url) {
    throw new Error(data.message || 'ไม่สามารถเริ่มต้นการเชื่อมต่อ Google Drive ได้');
  }
  return data.url;
}

// --- Optional Browser-Direct Google Identity Services (GIS) fallback when VITE_GOOGLE_CLIENT_ID is set ---
let gisTokenCache: { accessToken: string; expiresAt: number } | null = null;

function loadGisScript(): Promise<void> {
  const win = window as unknown as { google?: { accounts?: { oauth2?: unknown } } };
  if (win.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-gis-client="1"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('โหลดสคริปต์ Google OAuth ไม่สำเร็จ')), {
        once: true,
      });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.gisClient = '1';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('โหลดสคริปต์ Google OAuth ไม่สำเร็จ'));
    document.head.appendChild(script);
  });
}

async function requestBrowserDriveToken(clientId: string): Promise<string> {
  if (gisTokenCache && gisTokenCache.expiresAt - 30_000 > Date.now()) {
    return gisTokenCache.accessToken;
  }
  await loadGisScript();
  type TokenClient = { requestAccessToken: (opts?: { prompt?: string }) => void };
  const oauth2 = (
    window as unknown as {
      google?: {
        accounts?: {
          oauth2?: {
            initTokenClient: (cfg: {
              client_id: string;
              scope: string;
              callback: (resp: { access_token?: string; expires_in?: number; error?: string }) => void;
              error_callback?: () => void;
            }) => TokenClient;
          };
        };
      };
    }
  ).google?.accounts?.oauth2;

  if (!oauth2) throw new Error('ไม่สามารถเปิดหน้าต่างยืนยันตัวตน Google ได้');

  return new Promise((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/drive.file',
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error('ยกเลิกหรือไม่สำเร็จในการเข้าสู่ระบบ Google Drive'));
          return;
        }
        gisTokenCache = {
          accessToken: resp.access_token,
          expiresAt: Date.now() + (resp.expires_in ?? 3600) * 1000,
        };
        resolve(resp.access_token);
      },
      error_callback: () => reject(new Error('หน้าต่างเข้าสู่ระบบ Google ถูกปิด')),
    });
    client.requestAccessToken({ prompt: '' });
  });
}

async function findOrCreateBrowserFolder(
  token: string,
  name: string,
  parentId?: string,
): Promise<string> {
  const escaped = name.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const parentClause = parentId ? ` and '${parentId}' in parents` : '';
  const q = `mimeType = 'application/vnd.google-apps.folder' and trashed = false and name = '${escaped}'${parentClause}`;
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=1`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (searchRes.ok) {
    const found = (await searchRes.json()) as { files?: Array<{ id: string }> };
    if (found.files?.[0]?.id) return found.files[0].id;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  if (!createRes.ok) throw new Error('สร้างโฟลเดอร์บน Google Drive ไม่สำเร็จ');
  return ((await createRes.json()) as { id: string }).id;
}

async function uploadViaBrowserOAuth(args: {
  clientId: string;
  file: File;
  mimeType: string;
  deal: Pick<FaLandDeal, 'projectZone' | 'location' | 'titleDeedNo' | 'previousOwner'>;
  category: LandAttachmentCategory;
  uploadedBy?: string | null;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}): Promise<FaLandAttachment> {
  const token = await requestBrowserDriveToken(args.clientId);
  const rootId = await findOrCreateBrowserFolder(token, LAND_DRIVE_ROOT_FOLDER);
  const zoneId = await findOrCreateBrowserFolder(
    token,
    args.deal.projectZone.trim() || 'ทั่วไป',
    rootId,
  );
  const dealFolderId = await findOrCreateBrowserFolder(
    token,
    buildLandDriveFolderTitle(args.deal),
    zoneId,
  );

  const sessionRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,size',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': args.mimeType,
        'X-Upload-Content-Length': String(args.file.size),
      },
      body: JSON.stringify({
        name: args.file.name,
        mimeType: args.mimeType,
        parents: [dealFolderId],
      }),
    },
  );
  const uploadUrl = sessionRes.headers.get('location');
  if (!sessionRes.ok || !uploadUrl) {
    throw new Error('เริ่มต้นอัปโหลดไปยัง Google Drive ไม่สำเร็จ');
  }

  const uploaded = await uploadResumableToDrive(args.file, uploadUrl, {
    onProgress: args.onProgress,
    signal: args.signal,
  });

  await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(uploaded.id)}/permissions`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ role: 'reader', type: 'anyone', allowFileDiscovery: false }),
    },
  ).catch(() => undefined);

  const urls = buildDriveFileUrls(uploaded.id, args.mimeType);
  return {
    id: newId('att'),
    category: args.category,
    name: args.file.name,
    mimeType: args.mimeType,
    sizeBytes: args.file.size,
    driveFileId: uploaded.id,
    driveFolderId: dealFolderId,
    viewUrl: urls.viewUrl,
    previewUrl: urls.previewUrl,
    downloadUrl: urls.downloadUrl,
    thumbUrl: urls.thumbUrl,
    uploadedAt: new Date().toISOString(),
    uploadedBy: args.uploadedBy ?? null,
  };
}

function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('อ่านไฟล์ไม่สำเร็จ'));
    reader.readAsDataURL(file);
  });
}

export async function uploadLandAttachmentToDrive(args: {
  file: File;
  category: LandAttachmentCategory;
  deal: Pick<FaLandDeal, 'projectZone' | 'location' | 'titleDeedNo' | 'previousOwner'>;
  adminId?: string | null;
  uploadedBy?: string | null;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}): Promise<FaLandAttachment> {
  const validationError = validateLandAttachmentFile(args.file);
  if (validationError) throw new Error(validationError);

  const mimeType = inferAttachmentMimeType(args.file.name, args.file.type);
  const folderTitle = buildLandDriveFolderTitle(args.deal);

  const startRes = await fetch('/api/drive/start', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(args.adminId ? { 'x-fa-admin-id': args.adminId } : {}),
    },
    body: JSON.stringify({
      name: args.file.name,
      mimeType,
      size: args.file.size,
      projectZone: args.deal.projectZone,
      folderTitle,
    }),
    signal: args.signal,
  }).catch(() => null);

  if (startRes && startRes.ok) {
    const started = (await startRes.json()) as {
      uploadUrl: string;
      folderId: string;
      mockFileId?: string;
    };

    if (started.mockFileId) {
      args.onProgress?.(60);
      const localUrl = args.file.size <= 4 * 1024 * 1024 ? await fileToDataUrl(args.file) : URL.createObjectURL(args.file);
      args.onProgress?.(100);
      return {
        id: newId('att'),
        category: args.category,
        name: args.file.name,
        mimeType,
        sizeBytes: args.file.size,
        driveFileId: started.mockFileId,
        driveFolderId: started.folderId,
        viewUrl: localUrl,
        previewUrl: localUrl,
        downloadUrl: localUrl,
        thumbUrl: mimeType.startsWith('image/') ? localUrl : null,
        uploadedAt: new Date().toISOString(),
        uploadedBy: args.uploadedBy ?? null,
      };
    }

    const uploaded = await uploadResumableToDrive(args.file, started.uploadUrl, {
      onProgress: args.onProgress,
      signal: args.signal,
    });

    const completeRes = await fetch('/api/drive/complete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(args.adminId ? { 'x-fa-admin-id': args.adminId } : {}),
      },
      body: JSON.stringify({
        fileId: uploaded.id,
        folderId: started.folderId,
      }),
      signal: args.signal,
    });

    const completed = (await completeRes.json().catch(() => ({}))) as {
      driveFileId?: string;
      driveFolderId?: string | null;
      name?: string;
      mimeType?: string;
      sizeBytes?: number;
      message?: string;
    };
    if (!completeRes.ok || !completed.driveFileId) {
      throw new Error(completed.message || 'ยืนยันไฟล์บน Google Drive ไม่สำเร็จ');
    }

    const urls = buildDriveFileUrls(completed.driveFileId, completed.mimeType || mimeType);
    return {
      id: newId('att'),
      category: args.category,
      name: completed.name || args.file.name,
      mimeType: completed.mimeType || mimeType,
      sizeBytes: completed.sizeBytes || args.file.size,
      driveFileId: completed.driveFileId,
      driveFolderId: completed.driveFolderId ?? started.folderId,
      viewUrl: urls.viewUrl,
      previewUrl: urls.previewUrl,
      downloadUrl: urls.downloadUrl,
      thumbUrl: urls.thumbUrl,
      uploadedAt: new Date().toISOString(),
      uploadedBy: args.uploadedBy ?? null,
    };
  }

  // Fallback to browser OAuth when server is unconfigured and VITE_GOOGLE_CLIENT_ID is present
  const startErr = startRes
    ? ((await startRes.json().catch(() => ({}))) as { error?: string; message?: string })
    : { error: 'not_configured', message: '' };

  const browserClientId = readBrowserGoogleClientId();
  if (
    browserClientId &&
    (!startRes || startRes.status === 404 || startErr.error === 'not_configured')
  ) {
    return uploadViaBrowserOAuth({
      clientId: browserClientId,
      file: args.file,
      mimeType,
      deal: args.deal,
      category: args.category,
      uploadedBy: args.uploadedBy,
      onProgress: args.onProgress,
      signal: args.signal,
    });
  }

  if (startErr.error === 'drive_not_connected') {
    throw new Error(
      'ยังไม่ได้เชื่อมต่อบัญชี Google Drive — กดปุ่ม "ตั้งค่า Google Drive" ด้านบนเพื่อเชื่อมต่อก่อนอัปโหลด',
    );
  }
  if (startErr.error === 'not_configured' || !startRes || startRes.status === 404) {
    throw new Error(
      'ยังไม่ได้ตั้งค่าคีย์ Google Drive API บนเซิร์ฟเวอร์ (ดูวิธีตั้งค่าได้ที่ปุ่ม "ตั้งค่า Google Drive" หรือใช้ปุ่ม "แนบลิงก์ Google Drive" แทนได้ทันที)',
    );
  }
  throw new Error(startErr.message || 'อัปโหลดไฟล์ไปยัง Google Drive ไม่สำเร็จ');
}

export function createLinkLandAttachment(input: {
  url: string;
  label?: string;
  category: LandAttachmentCategory;
  mimeHint?: 'pdf' | 'image' | 'auto';
  uploadedBy?: string | null;
}): FaLandAttachment {
  const parsed = extractDriveLinkInfo(input.url);
  if (!parsed) {
    throw new Error('กรุณาวางลิงก์จาก Google Drive ที่ถูกต้อง (เช่น https://drive.google.com/file/d/...)');
  }

  const fallbackLabel = `${LAND_ATTACHMENT_CATEGORY_LABEL[input.category]} (${parsed.id.slice(0, 6)})`;
  const cleanName = (input.label || '').trim() || fallbackLabel;

  if (parsed.kind === 'folder') {
    return {
      id: newId('att'),
      category: input.category,
      name: cleanName,
      mimeType: 'application/vnd.google-apps.folder',
      driveFileId: null,
      driveFolderId: parsed.id,
      viewUrl: parsed.url,
      previewUrl: null,
      downloadUrl: null,
      thumbUrl: null,
      uploadedAt: new Date().toISOString(),
      uploadedBy: input.uploadedBy ?? null,
    };
  }

  const inferredMime =
    input.mimeHint === 'pdf'
      ? 'application/pdf'
      : input.mimeHint === 'image'
        ? 'image/jpeg'
        : cleanName.toLowerCase().endsWith('.pdf')
          ? 'application/pdf'
          : 'application/pdf';

  const urls = buildDriveFileUrls(parsed.id, inferredMime);
  return {
    id: newId('att'),
    category: input.category,
    name: cleanName,
    mimeType: inferredMime,
    driveFileId: parsed.id,
    driveFolderId: null,
    viewUrl: urls.viewUrl,
    previewUrl: urls.previewUrl,
    downloadUrl: urls.downloadUrl,
    thumbUrl: urls.thumbUrl,
    uploadedAt: new Date().toISOString(),
    uploadedBy: input.uploadedBy ?? null,
  };
}

export async function trashLandAttachmentOnDrive(
  attachment: Pick<FaLandAttachment, 'driveFileId'>,
  adminId?: string | null,
): Promise<void> {
  if (!attachment.driveFileId) return;
  await fetch('/api/drive/trash', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(adminId ? { 'x-fa-admin-id': adminId } : {}),
    },
    body: JSON.stringify({ fileId: attachment.driveFileId }),
  }).catch(() => undefined);
}
