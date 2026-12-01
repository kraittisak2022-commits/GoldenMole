import {
  ALLOWED_SERVER_MIMES,
  apiRoute,
  DriveApiError,
  getServerDriveFile,
  isMockDriveMode,
  jsonResponse,
  readJsonBody,
  requireFlowAccountAdmin,
  shareWithAnyoneReader,
} from '../_lib/landDriveServer.js';

export const POST = apiRoute(async (request) => {
  await requireFlowAccountAdmin(request);
  const body = await readJsonBody(request);

  const fileId = typeof body.fileId === 'string' ? body.fileId.trim() : '';
  const folderId = typeof body.folderId === 'string' ? body.folderId.trim() : '';

  if (!/^[A-Za-z0-9_-]{8,200}$/.test(fileId)) {
    throw new DriveApiError('bad_request', 400, 'รหัสไฟล์ Google Drive ไม่ถูกต้อง');
  }

  if (isMockDriveMode()) {
    return jsonResponse({
      driveFileId: fileId,
      driveFolderId: folderId || 'mock_land_folder',
      name: typeof body.name === 'string' ? body.name : 'document.pdf',
      mimeType: typeof body.mimeType === 'string' ? body.mimeType : 'application/pdf',
      sizeBytes: typeof body.sizeBytes === 'number' ? body.sizeBytes : 0,
    });
  }

  const file = await getServerDriveFile(fileId);
  if (file.trashed || (folderId && !file.parents.includes(folderId))) {
    throw new DriveApiError('wrong_folder', 400, 'ไม่พบไฟล์ในโฟลเดอร์ที่ดินบน Google Drive');
  }
  if (!ALLOWED_SERVER_MIMES.has(file.mimeType.toLowerCase())) {
    throw new DriveApiError('bad_type', 400, 'ประเภทไฟล์ไม่รองรับ');
  }

  await shareWithAnyoneReader(file.id);

  return jsonResponse(
    {
      driveFileId: file.id,
      driveFolderId: folderId || file.parents[0] || null,
      name: file.name,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
    },
    201,
  );
});
