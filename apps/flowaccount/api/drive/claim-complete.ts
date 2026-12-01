import {
  ALLOWED_SERVER_MIMES,
  apiRoute,
  DriveApiError,
  ensureReimbursementDriveFolder,
  getServerDriveFile,
  isMockDriveMode,
  jsonResponse,
  readJsonBody,
  requireActiveClaimPayer,
  shareWithAnyoneReader,
} from '../_lib/landDriveServer.js';

/**
 * POST { shareToken, fileId, folderId?, date?, name?, mimeType?, sizeBytes? } → Drive file descriptor
 * Mirrors apps/photo/api/feed/uploads/complete.ts: independently resolves the payer's Drive folder,
 * verifies the uploaded file sits in it, and shares it anyone-with-link reader.
 */
export const POST = apiRoute(async (request) => {
  const body = await readJsonBody(request);
  const shareToken = typeof body.shareToken === 'string' ? body.shareToken : '';
  const payer = await requireActiveClaimPayer(shareToken);

  const fileId = typeof body.fileId === 'string' ? body.fileId.trim() : '';
  const folderId = typeof body.folderId === 'string' ? body.folderId.trim() : '';
  const date = typeof body.date === 'string' ? body.date.trim() : undefined;

  if (!/^[A-Za-z0-9_-]{8,200}$/.test(fileId)) {
    throw new DriveApiError('bad_request', 400, 'รหัสไฟล์ Google Drive ไม่ถูกต้อง');
  }

  if (isMockDriveMode()) {
    return jsonResponse({
      driveFileId: fileId,
      driveFolderId: folderId || 'mock_reimb_folder',
      name: typeof body.name === 'string' ? body.name : 'receipt.jpg',
      mimeType: typeof body.mimeType === 'string' ? body.mimeType : 'image/jpeg',
      sizeBytes: typeof body.sizeBytes === 'number' ? body.sizeBytes : 0,
    });
  }

  const expectedFolderId = await ensureReimbursementDriveFolder(payer.name, date);
  const file = await getServerDriveFile(fileId);
  if (file.trashed || !file.parents.includes(expectedFolderId)) {
    throw new DriveApiError('wrong_folder', 400, 'ไม่พบไฟล์ใบเสร็จในโฟลเดอร์บน Google Drive');
  }
  if (!ALLOWED_SERVER_MIMES.has(file.mimeType.toLowerCase())) {
    throw new DriveApiError('bad_type', 400, 'ประเภทไฟล์ไม่รองรับ');
  }

  await shareWithAnyoneReader(file.id);

  return jsonResponse(
    {
      driveFileId: file.id,
      driveFolderId: expectedFolderId,
      name: file.name,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
    },
    201,
  );
});
