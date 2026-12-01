import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

export const LAND_DRIVE_ROOT_NAME = 'GoldenMole Land';
export const REIMB_DRIVE_ROOT_NAME = 'GoldenMole Reimbursements';
export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file', 'openid', 'email'];

const THAI_MONTHS = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
] as const;

function todayInBangkokIso(now = new Date()): string {
  return new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}

/** Matches apps/photo (photo.goldenmole.pro) Buddhist-year / Thai-month folder convention. */
export function buildThaiYearMonthFolderParts(dateStr?: string): {
  yearKey: string;
  yearName: string;
  monthKey: string;
  monthName: string;
} {
  const clean = typeof dateStr === 'string' ? dateStr.trim() : '';
  const match = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(clean);
  const effective = match ? clean : todayInBangkokIso();
  const effMatch = /^(\d{4})-(\d{2})/.exec(effective);
  const year = effMatch ? Number(effMatch[1]) : new Date().getUTCFullYear();
  const rawMonth = effMatch ? Number(effMatch[2]) : new Date().getUTCMonth() + 1;
  const month = rawMonth >= 1 && rawMonth <= 12 ? rawMonth : 1;
  const be = String(year + 543);
  const mm = String(month).padStart(2, '0');
  return {
    yearKey: be,
    yearName: be,
    monthKey: `${be}/${mm}`,
    monthName: `${mm}-${THAI_MONTHS[month - 1]}`,
  };
}
export const MAX_SERVER_UPLOAD_BYTES = 50 * 1024 * 1024;
export const ALLOWED_SERVER_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
]);

export class DriveApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'DriveApiError';
  }
}

export const jsonResponse = (body: unknown, status = 200, extraHeaders: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });

export function apiRoute(handler: (request: Request) => Promise<Response>) {
  return async (request: Request): Promise<Response> => {
    try {
      return await handler(request);
    } catch (err) {
      if (err instanceof DriveApiError) {
        return jsonResponse({ error: err.code, message: err.message }, err.status);
      }
      console.error('Unhandled Drive API error:', err);
      return jsonResponse({ error: 'server_error', message: 'เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์' }, 500);
    }
  };
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const parsed = await request.json();
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // fall through
  }
  throw new DriveApiError('bad_request', 400, 'รูปแบบคำขอไม่ถูกต้อง');
}

function readEnv(name: string): string {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return (proc?.env?.[name] || '').trim();
}

export function isMockDriveMode(): boolean {
  return readEnv('DRIVE_MOCK_API') === '1';
}

export function getDriveServerConfig() {
  const supabaseUrl = readEnv('SUPABASE_URL') || readEnv('VITE_SUPABASE_URL');
  const serviceRoleKey = readEnv('SUPABASE_SERVICE_ROLE_KEY');
  const googleClientId = readEnv('GOOGLE_CLIENT_ID');
  const googleClientSecret = readEnv('GOOGLE_CLIENT_SECRET');
  const sessionSecret =
    readEnv('FLOWACCOUNT_SESSION_SECRET') ||
    readEnv('PHOTO_SESSION_SECRET') ||
    serviceRoleKey.slice(0, 48);

  const missing: string[] = [];
  if (!supabaseUrl) missing.push('SUPABASE_URL');
  if (!serviceRoleKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  if (!googleClientId) missing.push('GOOGLE_CLIENT_ID');
  if (!googleClientSecret) missing.push('GOOGLE_CLIENT_SECRET');

  return {
    configured: missing.length === 0,
    missing,
    supabaseUrl,
    serviceRoleKey,
    googleClientId,
    googleClientSecret,
    sessionSecret,
  };
}

let cachedAdminClient: SupabaseClient | null = null;

export function adminDb(): SupabaseClient {
  const cfg = getDriveServerConfig();
  if (!cfg.supabaseUrl || !cfg.serviceRoleKey) {
    throw new DriveApiError('not_configured', 503, 'ยังไม่ได้ตั้งค่า SUPABASE_SERVICE_ROLE_KEY บนเซิร์ฟเวอร์');
  }
  if (!cachedAdminClient) {
    cachedAdminClient = createClient(cfg.supabaseUrl, cfg.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cachedAdminClient;
}

export function resolvePublicOrigin(request: Request): string {
  const explicit = readEnv('FLOWACCOUNT_PUBLIC_ORIGIN') || readEnv('PUBLIC_ORIGIN');
  if (explicit && !explicit.includes('photo.goldenmole.pro')) {
    return explicit.replace(/\/+$/, '');
  }
  const url = new URL(request.url);
  const proto = request.headers.get('x-forwarded-proto') || url.protocol.replace(':', '') || 'https';
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || url.host;
  return `${proto}://${host}`.replace(/\/+$/, '');
}

export function resolveUploadOrigin(request: Request): string {
  const origin = (request.headers.get('origin') || '').replace(/\/+$/, '');
  if (origin) return origin;
  return resolvePublicOrigin(request);
}

export function redirectUriFor(request: Request): string {
  return `${resolvePublicOrigin(request)}/api/drive/callback`;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function hmacSign(message: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return toBase64Url(new Uint8Array(sig));
}

export async function signOAuthState(adminId: string, secret: string): Promise<string> {
  const nonceBytes = new Uint8Array(8);
  crypto.getRandomValues(nonceBytes);
  const payload = JSON.stringify({
    sub: adminId,
    nonce: toBase64Url(nonceBytes),
    exp: Date.now() + 10 * 60 * 1000,
  });
  const encoded = toBase64Url(new TextEncoder().encode(payload));
  const sig = await hmacSign(encoded, secret);
  return `${encoded}.${sig}`;
}

export async function verifyOAuthState(
  state: string,
  secret: string,
): Promise<{ sub: string } | null> {
  const [encoded, sig] = state.split('.');
  if (!encoded || !sig) return null;
  const expected = await hmacSign(encoded, secret);
  if (expected !== sig) return null;
  try {
    const jsonText = new TextDecoder().decode(fromBase64Url(encoded));
    const parsed = JSON.parse(jsonText) as { sub?: string; exp?: number };
    if (!parsed?.sub || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return { sub: parsed.sub };
  } catch {
    return null;
  }
}

export async function requireFlowAccountAdmin(
  request: Request,
  opts: { superAdmin?: boolean } = {},
): Promise<{ id: string; username: string; role: string }> {
  const adminId = (request.headers.get('x-fa-admin-id') || '').trim();
  if (!adminId) {
    throw new DriveApiError('unauthorized', 401, 'กรุณาเข้าสู่ระบบ FlowAccount ก่อนใช้งาน');
  }
  if (isMockDriveMode()) {
    return { id: adminId, username: 'mock', role: 'SuperAdmin' };
  }

  const { data, error } = await adminDb()
    .from('admin_users')
    .select('id, username, role, allowed_apps')
    .eq('id', adminId)
    .maybeSingle();

  if (error || !data) {
    throw new DriveApiError('unauthorized', 401, 'ไม่พบบัญชีผู้ใช้งาน');
  }

  const row = data as {
    id: string;
    username: string;
    role: string;
    allowed_apps?: string[] | null;
  };
  const allowed =
    row.role === 'SuperAdmin' ||
    (Array.isArray(row.allowed_apps) && row.allowed_apps.includes('flowaccount'));
  if (!allowed) {
    throw new DriveApiError('forbidden', 403, 'บัญชีนี้ไม่มีสิทธิ์ใช้งาน FlowAccount');
  }
  if (opts.superAdmin && row.role !== 'SuperAdmin') {
    throw new DriveApiError('forbidden', 403, 'เฉพาะ SuperAdmin เท่านั้นที่เชื่อมต่อบัญชี Google Drive ได้');
  }

  return { id: row.id, username: row.username, role: row.role };
}

export async function requireActiveClaimPayer(
  shareToken: string,
): Promise<{ id: string; name: string }> {
  const token = shareToken.trim();
  if (!token) {
    throw new DriveApiError('invalid_claim_token', 401, 'ลิงก์ไม่ถูกต้องหรือถูกปิดใช้งาน');
  }
  if (isMockDriveMode()) {
    return { id: 'mock-payer', name: 'ผู้สำรองจ่าย (ทดสอบ)' };
  }

  const { data, error } = await adminDb()
    .from('fa_reimb_payers')
    .select('id, name, inactive')
    .eq('share_token', token)
    .eq('inactive', false)
    .maybeSingle();

  if (error || !data) {
    throw new DriveApiError('invalid_claim_token', 401, 'ลิงก์ไม่ถูกต้องหรือถูกปิดใช้งาน');
  }

  const row = data as { id: string; name: string };
  return { id: row.id, name: row.name };
}

export function buildGoogleConsentUrl(request: Request, state: string): string {
  const cfg = getDriveServerConfig();
  if (!cfg.googleClientId) {
    throw new DriveApiError('not_configured', 503, 'ยังไม่ได้ตั้งค่า GOOGLE_CLIENT_ID');
  }
  const params = new URLSearchParams({
    client_id: cfg.googleClientId,
    redirect_uri: redirectUriFor(request),
    response_type: 'code',
    scope: DRIVE_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  });
  return `${AUTH_URL}?${params}`;
}

function emailFromIdToken(idToken?: string): string | null {
  const part = idToken?.split('.')[1];
  if (!part) return null;
  try {
    const jsonText = new TextDecoder().decode(fromBase64Url(part));
    const parsed = JSON.parse(jsonText) as { email?: unknown };
    return typeof parsed.email === 'string' ? parsed.email : null;
  } catch {
    return null;
  }
}

export async function exchangeGoogleCode(
  request: Request,
  code: string,
): Promise<{ refreshToken: string; email: string | null }> {
  const cfg = getDriveServerConfig();
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: cfg.googleClientId,
      client_secret: cfg.googleClientSecret,
      redirect_uri: redirectUriFor(request),
      grant_type: 'authorization_code',
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    refresh_token?: string;
    id_token?: string;
    error?: string;
  };
  if (!res.ok || !data.refresh_token) {
    console.error('Google OAuth code exchange error:', res.status, data.error);
    throw new DriveApiError('drive_oauth_failed', 502, 'แลกรหัสเชื่อมต่อ Google Drive ไม่สำเร็จ');
  }
  return {
    refreshToken: data.refresh_token,
    email: emailFromIdToken(data.id_token),
  };
}

export async function readConnectedGoogleStatus(): Promise<{
  connected: boolean;
  email: string | null;
  connectedAt: string | null;
  refreshToken: string | null;
}> {
  const { data, error } = await adminDb()
    .from('ph_settings')
    .select('google_refresh_token, google_email, connected_at')
    .eq('id', 1)
    .maybeSingle();

  if (error || !data) {
    return { connected: false, email: null, connectedAt: null, refreshToken: null };
  }
  const row = data as {
    google_refresh_token?: string | null;
    google_email?: string | null;
    connected_at?: string | null;
  };
  return {
    connected: Boolean(row.google_refresh_token),
    email: row.google_email ?? null,
    connectedAt: row.connected_at ?? null,
    refreshToken: row.google_refresh_token ?? null,
  };
}

let cachedAccess: { refreshToken: string; accessToken: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string> {
  const cfg = getDriveServerConfig();
  if (!cfg.configured) {
    throw new DriveApiError('not_configured', 503, 'เซิร์ฟเวอร์ยังไม่ได้ตั้งค่า Google Drive API');
  }
  const status = await readConnectedGoogleStatus();
  if (!status.refreshToken) {
    throw new DriveApiError('drive_not_connected', 503, 'ยังไม่ได้เชื่อมต่อบัญชี Google Drive');
  }

  const now = Date.now();
  if (
    cachedAccess &&
    cachedAccess.refreshToken === status.refreshToken &&
    cachedAccess.expiresAt - 60_000 > now
  ) {
    return cachedAccess.accessToken;
  }

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      refresh_token: status.refreshToken,
      client_id: cfg.googleClientId,
      client_secret: cfg.googleClientSecret,
      grant_type: 'refresh_token',
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
  };
  if (res.status === 400 || res.status === 401) {
    cachedAccess = null;
    throw new DriveApiError('drive_not_connected', 503, 'สิทธิ์เชื่อมต่อ Google Drive หมดอายุ กรุณาเชื่อมต่อใหม่');
  }
  if (!res.ok || !data.access_token) {
    throw new DriveApiError('drive_error', 502, 'ขอรหัสเข้าถึง Google Drive ไม่สำเร็จ');
  }
  cachedAccess = {
    refreshToken: status.refreshToken,
    accessToken: data.access_token,
    expiresAt: now + (data.expires_in ?? 3600) * 1000,
  };
  return cachedAccess.accessToken;
}

async function driveFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const send = async () => {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${await getAccessToken()}`);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return fetch(url, { ...init, headers });
  };

  let res = await send();
  if (res.status === 401) {
    cachedAccess = null;
    res = await send();
  }
  if (res.status === 401) {
    cachedAccess = null;
    throw new DriveApiError('drive_not_connected', 503, 'บัญชี Google Drive ถูกยกเลิกการเชื่อมต่อ');
  }
  if (res.status === 404) {
    throw new DriveApiError('not_found', 404, 'ไม่พบไฟล์หรือโฟลเดอร์บน Google Drive');
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    console.error('Google Drive API error:', res.status, detail);
    throw new DriveApiError('drive_error', 502, 'เชื่อมต่อ Google Drive ไม่สำเร็จ');
  }
  return res;
}

async function createDriveFolder(name: string, parentId?: string): Promise<string> {
  const res = await driveFetch(`${DRIVE_API}/files?fields=id&supportsAllDrives=true`, {
    method: 'POST',
    body: JSON.stringify({
      name,
      mimeType: FOLDER_MIME,
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  return ((await res.json()) as { id: string }).id;
}

export async function shareWithAnyoneReader(fileId: string): Promise<void> {
  await driveFetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}/permissions?supportsAllDrives=true`, {
    method: 'POST',
    body: JSON.stringify({ role: 'reader', type: 'anyone', allowFileDiscovery: false }),
  });
}

async function ensureCachedFolder(
  pathKey: string,
  folderName: string,
  parentId?: string,
  opts: { shareOnCreate?: boolean } = {},
): Promise<string> {
  const { data: existing } = await adminDb()
    .from('ph_drive_folders')
    .select('folder_id')
    .eq('path_key', pathKey)
    .maybeSingle();

  const existingId = (existing as { folder_id?: string } | null)?.folder_id;
  if (existingId) return existingId;

  const created = await createDriveFolder(folderName, parentId);
  const { data: inserted, error } = await adminDb()
    .from('ph_drive_folders')
    .upsert({ path_key: pathKey, folder_id: created }, { onConflict: 'path_key', ignoreDuplicates: true })
    .select('folder_id');
  if (error) {
    // Table ph_drive_folders might not exist yet; still return the created folder cleanly
    console.warn('ph_drive_folders cache skipped:', error.message);
    if (opts.shareOnCreate) await shareWithAnyoneReader(created);
    return created;
  }
  if (Array.isArray(inserted) && inserted.length > 0) {
    if (opts.shareOnCreate) await shareWithAnyoneReader(created);
    return created;
  }
  // Another concurrent upload won the race (same pattern as apps/photo/api/_lib/drive.ts)
  await trashServerDriveFile(created).catch(() => undefined);
  const { data: winner } = await adminDb()
    .from('ph_drive_folders')
    .select('folder_id')
    .eq('path_key', pathKey)
    .maybeSingle();
  return (winner as { folder_id?: string } | null)?.folder_id ?? created;
}

function sanitizeSegment(raw: string, fallback: string): string {
  const clean = raw
    .replace(/[\u0000-\u001f\u007f/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
  return clean || fallback;
}

export async function ensureLandDealDriveFolder(
  projectZone: string,
  dealTitle: string,
): Promise<string> {
  const zoneName = sanitizeSegment(projectZone, 'ทั่วไป');
  const folderTitle = sanitizeSegment(dealTitle, 'เอกสารที่ดิน');

  const rootKey = 'land/root';
  const zoneKey = `land/zone/${zoneName}`;
  const dealKey = `land/deal/${zoneName}/${folderTitle}`;

  const resolveChain = async () => {
    const rootId = await ensureCachedFolder(rootKey, LAND_DRIVE_ROOT_NAME);
    const zoneId = await ensureCachedFolder(zoneKey, zoneName, rootId);
    const dealFolderId = await ensureCachedFolder(dealKey, folderTitle, zoneId);
    await shareWithAnyoneReader(dealFolderId);
    return dealFolderId;
  };

  try {
    return await resolveChain();
  } catch (err) {
    if (err instanceof DriveApiError && err.code === 'not_found') {
      await adminDb().from('ph_drive_folders').delete().in('path_key', [dealKey, zoneKey, rootKey]);
      return resolveChain();
    }
    throw err;
  }
}

const isDriveNotFound = (err: unknown): boolean =>
  err instanceof DriveApiError && err.code === 'not_found';

/**
 * 2-stage folder cache recovery (mirrors apps/photo/api/_lib/drive.ts monthFolderForRoot):
 * First clears child keys on 404 (preserving root so sibling folders stay linked);
 * only clears rootKey if the rebuilt child attempt still hits 404.
 */
export async function runWithFolderCacheRecovery<T>(args: {
  childKeys: string[];
  rootKey: string;
  deleteCacheKeys: (keys: string[]) => Promise<void>;
  resolveFolder: () => Promise<string>;
  operation: (folderId: string) => Promise<T>;
}): Promise<T> {
  try {
    return await args.operation(await args.resolveFolder());
  } catch (err) {
    if (!isDriveNotFound(err)) throw err;
  }

  await args.deleteCacheKeys(args.childKeys);
  try {
    return await args.operation(await args.resolveFolder());
  } catch (err) {
    if (!isDriveNotFound(err)) throw err;
  }

  await args.deleteCacheKeys([args.rootKey]);
  return args.operation(await args.resolveFolder());
}

/**
 * `GoldenMole Reimbursements / <พ.ศ.> / <MM-เดือน> / <ชื่อผู้สำรองจ่าย>`
 * Matches photo.goldenmole.pro folder structure, shares the payer folder as anyone-with-link reader,
 * and self-heals stale ph_drive_folders cache if Drive returns 404 during `operation`.
 */
export async function withReimbursementDriveFolder<T>(
  payerName: string,
  dateStr: string | undefined,
  operation: (folderId: string) => Promise<T>,
): Promise<T> {
  const cleanPayer = sanitizeSegment(payerName, 'ผู้สำรองจ่าย');
  const { yearKey, yearName, monthKey, monthName } = buildThaiYearMonthFolderParts(dateStr);

  const rootKey = 'reimb/root';
  const fullYearKey = `reimb/${yearKey}`;
  const fullMonthKey = `reimb/${monthKey}`;
  const payerKey = `reimb/${monthKey}/${cleanPayer}`;

  return runWithFolderCacheRecovery({
    childKeys: [payerKey, fullMonthKey, fullYearKey],
    rootKey,
    deleteCacheKeys: async (keys) => {
      await adminDb().from('ph_drive_folders').delete().in('path_key', keys);
    },
    resolveFolder: async () => {
      const rootId = await ensureCachedFolder(rootKey, REIMB_DRIVE_ROOT_NAME);
      const yearId = await ensureCachedFolder(fullYearKey, yearName, rootId);
      const monthId = await ensureCachedFolder(fullMonthKey, monthName, yearId);
      return ensureCachedFolder(payerKey, cleanPayer, monthId, { shareOnCreate: true });
    },
    operation,
  });
}

export async function ensureReimbursementDriveFolder(
  payerName: string,
  dateStr?: string,
): Promise<string> {
  return withReimbursementDriveFolder(payerName, dateStr, async (folderId) => folderId);
}

export async function startServerResumableUpload(args: {
  name: string;
  mimeType: string;
  size: number;
  parentId: string;
  origin: string;
}): Promise<string> {
  const cleanName = sanitizeSegment(args.name, 'document');
  const res = await driveFetch(
    `${DRIVE_UPLOAD_API}/files?uploadType=resumable&supportsAllDrives=true&fields=id,name,mimeType,size,parents`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': args.mimeType,
        'X-Upload-Content-Length': String(args.size),
        Origin: args.origin,
      },
      body: JSON.stringify({
        name: cleanName,
        mimeType: args.mimeType,
        parents: [args.parentId],
      }),
    },
  );
  const location = res.headers.get('location');
  if (!location) {
    throw new DriveApiError('drive_error', 502, 'ไม่ได้รับลิงก์อัปโหลดจาก Google Drive');
  }
  return location;
}

export interface ServerDriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  parents: string[];
  trashed: boolean;
}

export async function getServerDriveFile(fileId: string): Promise<ServerDriveFileMeta> {
  const res = await driveFetch(
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size,parents,trashed&supportsAllDrives=true`,
  );
  const raw = (await res.json()) as {
    id: string;
    name: string;
    mimeType: string;
    size?: string;
    parents?: string[];
    trashed?: boolean;
  };
  return {
    id: raw.id,
    name: raw.name,
    mimeType: raw.mimeType,
    sizeBytes: Number(raw.size) || 0,
    parents: raw.parents ?? [],
    trashed: Boolean(raw.trashed),
  };
}

export async function trashServerDriveFile(fileId: string): Promise<void> {
  await driveFetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`, {
    method: 'PATCH',
    body: JSON.stringify({ trashed: true }),
  });
}
