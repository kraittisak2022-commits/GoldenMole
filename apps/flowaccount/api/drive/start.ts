import {
  ALLOWED_SERVER_MIMES,
  apiRoute,
  DriveApiError,
  ensureLandDealDriveFolder,
  isMockDriveMode,
  jsonResponse,
  MAX_SERVER_UPLOAD_BYTES,
  readJsonBody,
  requireFlowAccountAdmin,
  resolveUploadOrigin,
  startServerResumableUpload,
} from '../_lib/landDriveServer.js';

export const POST = apiRoute(async (request) => {
  await requireFlowAccountAdmin(request);
  const body = await readJsonBody(request);

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
  const size = typeof body.size === 'number' ? body.size : NaN;
  const projectZone = typeof body.projectZone === 'string' ? body.projectZone.trim() : '';
  const folderTitle = typeof body.folderTitle === 'string' ? body.folderTitle.trim() : 'เอกสารที่ดิน';

  if (!name) throw new DriveApiError('bad_request', 400, 'กรุณาระบุชื่อไฟล์');
  if (!ALLOWED_SERVER_MIMES.has(mimeType)) {
    throw new DriveApiError('bad_type', 400, 'รองรับเฉพาะไฟล์รูปภาพและ PDF เท่านั้น');
  }
  if (!Number.isFinite(size) || size <= 0 || size > MAX_SERVER_UPLOAD_BYTES) {
    throw new DriveApiError('file_too_large', 400, 'ขนาดไฟล์ต้องไม่เกิน 50 MB');
  }

  if (isMockDriveMode()) {
    const mockId = `mock_drive_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    return jsonResponse({
      uploadUrl: '',
      folderId: 'mock_land_folder',
      mockFileId: mockId,
    });
  }

  const folderId = await ensureLandDealDriveFolder(projectZone, folderTitle);
  const uploadUrl = await startServerResumableUpload({
    name,
    mimeType,
    size,
    parentId: folderId,
    origin: resolveUploadOrigin(request),
  });

  return jsonResponse({ uploadUrl, folderId });
});
