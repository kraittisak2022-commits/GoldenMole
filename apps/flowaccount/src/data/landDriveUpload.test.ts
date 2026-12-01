import { afterEach, describe, expect, it, vi } from 'vitest';
import * as googleDriveLib from '../lib/googleDrive';
import {
  createLinkLandAttachment,
  getGoogleDriveStatus,
  uploadLandAttachmentToDrive,
} from './landDriveUpload';

describe('landDriveUpload', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fetches Google Drive server connection status and falls back gracefully on network failure', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          mode: 'server',
          connected: true,
          email: 'archive@goldenmole.pro',
          connectedAt: '2026-11-28T09:00:00Z',
          rootFolder: 'GoldenMole Land',
          missingEnv: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const status = await getGoogleDriveStatus();
    expect(fetchSpy).toHaveBeenCalledWith('/api/drive/status', expect.any(Object));
    expect(status.connected).toBe(true);
    expect(status.mode).toBe('server');
    expect(status.email).toBe('archive@goldenmole.pro');

    fetchSpy.mockRejectedValueOnce(new Error('offline'));
    const fallback = await getGoogleDriveStatus();
    expect(fallback.rootFolder).toBe('GoldenMole Land');
  });

  it('completes 3-step server resumable upload (/api/drive/start -> XHR PUT -> /api/drive/complete)', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            uploadUrl: 'https://www.googleapis.com/upload/drive/v3/files?upload_id=session123',
            folderId: 'folder-mae-liap-4303',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            driveFileId: 'drive-file-4303',
            driveFolderId: 'folder-mae-liap-4303',
            name: 'receipt.jpg',
            mimeType: 'image/jpeg',
            sizeBytes: 12,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const resumableSpy = vi
      .spyOn(googleDriveLib, 'uploadResumableToDrive')
      .mockImplementationOnce(async (_file, _url, opts) => {
        opts?.onProgress?.(50);
        opts?.onProgress?.(100);
        return { id: 'drive-file-4303' };
      });

    const progressValues: number[] = [];
    const file = new File(['hello-image!'], 'receipt.jpg', { type: 'image/jpeg' });
    const attachment = await uploadLandAttachmentToDrive({
      file,
      category: 'receipt',
      deal: {
        projectZone: 'แม่เลียบ',
        location: '',
        titleDeedNo: '4303',
        previousOwner: 'นายพล มาดี',
      },
      adminId: 'admin-1',
      uploadedBy: 'boss',
      onProgress: (p) => progressValues.push(p),
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(resumableSpy).toHaveBeenCalledWith(
      file,
      'https://www.googleapis.com/upload/drive/v3/files?upload_id=session123',
      expect.any(Object),
    );
    expect(attachment).toMatchObject({
      category: 'receipt',
      name: 'receipt.jpg',
      mimeType: 'image/jpeg',
      driveFileId: 'drive-file-4303',
      driveFolderId: 'folder-mae-liap-4303',
      viewUrl: 'https://drive.google.com/file/d/drive-file-4303/view',
      uploadedBy: 'boss',
    });
    expect(attachment.thumbUrl).toContain('drive-file-4303');
    expect(progressValues).toEqual([50, 100]);
  });

  it('rejects unsupported file extensions before making network requests', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const badFile = new File(['MZ'], 'malware.exe', { type: 'application/x-msdownload' });

    await expect(
      uploadLandAttachmentToDrive({
        file: badFile,
        category: 'other',
        deal: { projectZone: '', location: '', titleDeedNo: '1', previousOwner: '' },
      }),
    ).rejects.toThrow(/รองรับเฉพาะไฟล์รูปภาพ/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('builds file and folder attachments from pasted Google Drive links and validates URLs', () => {
    const fileAtt = createLinkLandAttachment({
      url: 'https://drive.google.com/file/d/1XyZ9876543210AbCdEfGh/view?usp=sharing',
      label: 'สัญญาจะซื้อจะขาย.pdf',
      category: 'contract',
      uploadedBy: 'boss',
    });
    expect(fileAtt.driveFileId).toBe('1XyZ9876543210AbCdEfGh');
    expect(fileAtt.previewUrl).toBe(
      'https://drive.google.com/file/d/1XyZ9876543210AbCdEfGh/preview',
    );

    const folderAtt = createLinkLandAttachment({
      url: 'https://drive.google.com/drive/folders/1FolderIdAbcDefGhiJkLmN?usp=drive_link',
      label: 'โฟลเดอร์เอกสารแปลงวังมน',
      category: 'other',
    });
    expect(folderAtt.driveFolderId).toBe('1FolderIdAbcDefGhiJkLmN');
    expect(folderAtt.mimeType).toBe('application/vnd.google-apps.folder');

    expect(() =>
      createLinkLandAttachment({
        url: 'https://example.com/not-drive.pdf',
        category: 'deed',
      }),
    ).toThrow(/กรุณาวางลิงก์จาก Google Drive/);
  });
});
