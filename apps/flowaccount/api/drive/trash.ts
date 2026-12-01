import {
  apiRoute,
  DriveApiError,
  isMockDriveMode,
  jsonResponse,
  readJsonBody,
  requireFlowAccountAdmin,
  trashServerDriveFile,
} from '../_lib/landDriveServer.js';

export const POST = apiRoute(async (request) => {
  await requireFlowAccountAdmin(request);
  const body = await readJsonBody(request);
  const fileId = typeof body.fileId === 'string' ? body.fileId.trim() : '';
  if (!/^[A-Za-z0-9_-]{8,200}$/.test(fileId)) {
    throw new DriveApiError('bad_request', 400, 'รหัสไฟล์ไม่ถูกต้อง');
  }

  if (!isMockDriveMode()) {
    await trashServerDriveFile(fileId).catch(() => undefined);
  }
  return jsonResponse({ ok: true });
});
