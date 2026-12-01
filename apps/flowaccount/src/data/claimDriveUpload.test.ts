import { afterEach, describe, expect, it, vi } from 'vitest';
import * as googleDriveLib from '../lib/googleDrive';
import { checkClaimDriveReady, uploadClaimReceiptToDrive } from './claimDriveUpload';

describe('claimDriveUpload', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('checks Google Drive readiness from /api/drive/status', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            mode: 'server',
            connected: true,
            email: 'archive@goldenmole.pro',
            rootFolder: 'GoldenMole Land',
            missingEnv: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            mode: 'unconfigured',
            connected: false,
            email: null,
            rootFolder: 'GoldenMole Land',
            missingEnv: ['GOOGLE_CLIENT_ID'],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockRejectedValueOnce(new Error('network error'));

    const ready = await checkClaimDriveReady();
    expect(fetchSpy).toHaveBeenCalledWith('/api/drive/status', expect.any(Object));
    expect(ready).toMatchObject({ ready: true, mode: 'server', email: 'archive@goldenmole.pro' });

    const notReady = await checkClaimDriveReady();
    expect(notReady).toMatchObject({ ready: false, mode: 'unconfigured' });

    const offline = await checkClaimDriveReady();
    expect(offline.ready).toBe(false);
  });

  it('completes 3-step resumable Google Drive upload (/api/drive/claim-start -> PUT -> /api/drive/claim-complete)', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            uploadUrl: 'https://www.googleapis.com/upload/drive/v3/files?upload_id=claim123',
            folderId: 'folder-reimb-oct',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            driveFileId: 'drive-receipt-777',
            driveFolderId: 'folder-reimb-oct',
            name: 'bill-fuel.jpg',
            mimeType: 'image/jpeg',
            sizeBytes: 15,
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const resumableSpy = vi
      .spyOn(googleDriveLib, 'uploadResumableToDrive')
      .mockImplementationOnce(async (_file, _url, opts) => {
        opts?.onProgress?.(40);
        opts?.onProgress?.(100);
        return { id: 'drive-receipt-777' };
      });

    const progress: number[] = [];
    const file = new File(['fuel-slip-bytes'], 'bill-fuel.jpg', { type: 'image/jpeg' });
    const receipt = await uploadClaimReceiptToDrive({
      file,
      shareToken: 'tok-copy-123',
      date: '2026-10-15',
      onProgress: (p) => progress.push(p),
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(fetchSpy.mock.calls[0]?.[0]).toBe('/api/drive/claim-start');
    expect(fetchSpy.mock.calls[1]?.[0]).toBe('/api/drive/claim-complete');
    expect(resumableSpy).toHaveBeenCalledWith(
      file,
      'https://www.googleapis.com/upload/drive/v3/files?upload_id=claim123',
      expect.any(Object),
    );
    expect(progress).toEqual([40, 100]);
    expect(receipt).toMatchObject({
      driveFileId: 'drive-receipt-777',
      driveFolderId: 'folder-reimb-oct',
      name: 'bill-fuel.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 15,
      url: 'https://drive.google.com/file/d/drive-receipt-777/view',
      previewUrl: 'https://drive.google.com/file/d/drive-receipt-777/preview',
      thumbUrl: 'https://lh3.googleusercontent.com/d/drive-receipt-777=s640',
    });
  });

  it('completes cleanly in DRIVE_MOCK_API mode without XHR PUT', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            uploadUrl: '',
            folderId: 'mock_reimb_folder',
            mockFileId: 'mock_claim_drive_999',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            driveFileId: 'mock_claim_drive_999',
            driveFolderId: 'mock_reimb_folder',
            name: 'slip.png',
            mimeType: 'image/png',
            sizeBytes: 10,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    const resumableSpy = vi.spyOn(googleDriveLib, 'uploadResumableToDrive');

    const progress: number[] = [];
    const file = new File(['0123456789'], 'slip.png', { type: 'image/png' });
    const receipt = await uploadClaimReceiptToDrive({
      file,
      shareToken: 'tok-copy-123',
      onProgress: (p) => progress.push(p),
    });

    expect(resumableSpy).not.toHaveBeenCalled();
    expect(progress).toEqual([100]);
    expect(receipt.driveFileId).toBe('mock_claim_drive_999');
  });

  it('rejects unsupported file extensions before making any network request', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const badFile = new File(['MZ'], 'virus.exe', { type: 'application/x-msdownload' });

    await expect(
      uploadClaimReceiptToDrive({
        file: badFile,
        shareToken: 'tok-copy-123',
      }),
    ).rejects.toThrow(/รองรับเฉพาะไฟล์รูปภาพ/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('returns clear Thai admin instruction when Google Drive is disconnected or unconfigured (503)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: 'drive_not_connected',
          message: 'ยังไม่ได้เชื่อมต่อบัญชี Google Drive',
        }),
        { status: 503, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const file = new File(['img'], 'receipt.jpg', { type: 'image/jpeg' });
    await expect(
      uploadClaimReceiptToDrive({
        file,
        shareToken: 'tok-copy-123',
      }),
    ).rejects.toThrow(/ยังไม่ได้เชื่อมต่อ Google Drive.*แอดมิน/);
  });
});
