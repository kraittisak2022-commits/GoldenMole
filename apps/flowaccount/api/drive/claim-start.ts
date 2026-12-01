import {
  ALLOWED_SERVER_MIMES,
  apiRoute,
  DriveApiError,
  isMockDriveMode,
  jsonResponse,
  MAX_SERVER_UPLOAD_BYTES,
  readJsonBody,
  requireActiveClaimPayer,
  resolveUploadOrigin,
  startServerResumableUpload,
  withReimbursementDriveFolder,
} from '../_lib/landDriveServer.js';

/**
 * POST { shareToken, name, mimeType, size, date? } → { uploadUrl, folderId, mockFileId? }
 * Same resumable Google Drive flow as apps/photo, authorized by active payer share_token.
 */
export const POST = apiRoute(async (request) => {
  const body = await readJsonBody(request);
  const shareToken = typeof body.shareToken === 'string' ? body.shareToken : '';
  const payer = await requireActiveClaimPayer(shareToken);

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
  const size = typeof body.size === 'number' ? body.size : NaN;
  const date = typeof body.date === 'string' ? body.date.trim() : undefined;

  if (!name) throw new DriveApiError('bad_request', 400, 'กรุณาระบุชื่อไฟล์');
  if (!ALLOWED_SERVER_MIMES.has(mimeType)) {
    throw new DriveApiError('bad_type', 400, 'รองรับเฉพาะไฟล์รูปภาพและ PDF เท่านั้น');
  }
  if (!Number.isFinite(size) || size <= 0 || size > MAX_SERVER_UPLOAD_BYTES) {
    throw new DriveApiError('file_too_large', 400, 'ขนาดไฟล์ต้องไม่เกิน 50 MB');
  }

  if (isMockDriveMode()) {
    const mockId = `mock_claim_drive_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    return jsonResponse({
      uploadUrl: '',
      folderId: 'mock_reimb_folder',
      mockFileId: mockId,
    });
  }

  const { uploadUrl, folderId } = await withReimbursementDriveFolder(
    payer.name,
    date,
    async (resolvedFolderId) => {
      const sessionUrl = await startServerResumableUpload({
        name,
        mimeType,
        size,
        parentId: resolvedFolderId,
        origin: resolveUploadOrigin(request),
      });
      return { uploadUrl: sessionUrl, folderId: resolvedFolderId };
    },
  );

  return jsonResponse({ uploadUrl, folderId });
});
