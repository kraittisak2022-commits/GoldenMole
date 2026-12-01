import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST as claimStartPost } from '../../api/drive/claim-start';
import { POST as claimCompletePost } from '../../api/drive/claim-complete';
import {
  buildThaiYearMonthFolderParts,
  DriveApiError,
  runWithFolderCacheRecovery,
} from '../../api/_lib/landDriveServer';

function makeJsonRequest(url: string, body: unknown, origin = 'http://localhost:5173'): Request {
  return new Request(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: origin,
    },
    body: JSON.stringify(body),
  });
}

describe('Public claim Google Drive API endpoints (/api/drive/claim-start & claim-complete)', () => {
  const prevMock = process.env.DRIVE_MOCK_API;

  afterEach(() => {
    if (prevMock === undefined) delete process.env.DRIVE_MOCK_API;
    else process.env.DRIVE_MOCK_API = prevMock;
  });

  it('formats Thai Buddhist year and Thai month folders identically to photo.goldenmole.pro', () => {
    expect(buildThaiYearMonthFolderParts('2026-10-15')).toEqual({
      yearKey: '2569',
      yearName: '2569',
      monthKey: '2569/10',
      monthName: '10-ตุลาคม',
    });
    expect(buildThaiYearMonthFolderParts('2026-01-05')).toEqual({
      yearKey: '2569',
      yearName: '2569',
      monthKey: '2569/01',
      monthName: '01-มกราคม',
    });
  });

  it('rejects missing or blank shareToken with 401 invalid_claim_token on both endpoints', async () => {
    process.env.DRIVE_MOCK_API = '1';

    const startRes = await claimStartPost(
      makeJsonRequest('http://localhost:5173/api/drive/claim-start', {
        shareToken: '   ',
        name: 'receipt.jpg',
        mimeType: 'image/jpeg',
        size: 1024,
      }),
    );
    expect(startRes.status).toBe(401);
    const startJson = (await startRes.json()) as { error: string };
    expect(startJson.error).toBe('invalid_claim_token');

    const completeRes = await claimCompletePost(
      makeJsonRequest('http://localhost:5173/api/drive/claim-complete', {
        shareToken: '',
        fileId: 'drive_file_1234567890',
        folderId: 'folder_123',
      }),
    );
    expect(completeRes.status).toBe(401);
    const completeJson = (await completeRes.json()) as { error: string };
    expect(completeJson.error).toBe('invalid_claim_token');
  });

  it('validates file type and size before initiating Drive upload', async () => {
    process.env.DRIVE_MOCK_API = '1';

    const badTypeRes = await claimStartPost(
      makeJsonRequest('http://localhost:5173/api/drive/claim-start', {
        shareToken: 'valid-payer-token',
        name: 'malware.exe',
        mimeType: 'application/x-msdownload',
        size: 1024,
      }),
    );
    expect(badTypeRes.status).toBe(400);
    expect(((await badTypeRes.json()) as { error: string }).error).toBe('bad_type');

    const tooBigRes = await claimStartPost(
      makeJsonRequest('http://localhost:5173/api/drive/claim-start', {
        shareToken: 'valid-payer-token',
        name: 'huge.jpg',
        mimeType: 'image/jpeg',
        size: 60 * 1024 * 1024,
      }),
    );
    expect(tooBigRes.status).toBe(400);
    expect(((await tooBigRes.json()) as { error: string }).error).toBe('file_too_large');
  });

  it('completes start -> complete round-trip in DRIVE_MOCK_API mode and rejects malformed fileId', async () => {
    process.env.DRIVE_MOCK_API = '1';

    const startRes = await claimStartPost(
      makeJsonRequest('http://localhost:5173/api/drive/claim-start', {
        shareToken: 'tok-copy-123',
        name: 'slip-oct.jpg',
        mimeType: 'image/jpeg',
        size: 2048,
        date: '2026-10-15',
      }),
    );
    expect(startRes.status).toBe(200);
    const startData = (await startRes.json()) as {
      uploadUrl: string;
      folderId: string;
      mockFileId?: string;
    };
    expect(startData.folderId).toBe('mock_reimb_folder');
    expect(startData.mockFileId).toMatch(/^mock_claim_drive_/);

    const badComplete = await claimCompletePost(
      makeJsonRequest('http://localhost:5173/api/drive/claim-complete', {
        shareToken: 'tok-copy-123',
        fileId: 'bad',
        folderId: startData.folderId,
      }),
    );
    expect(badComplete.status).toBe(400);

    const completeRes = await claimCompletePost(
      makeJsonRequest('http://localhost:5173/api/drive/claim-complete', {
        shareToken: 'tok-copy-123',
        fileId: startData.mockFileId,
        folderId: startData.folderId,
        name: 'slip-oct.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 2048,
      }),
    );
    expect(completeRes.status).toBe(200);
    const completeData = (await completeRes.json()) as {
      driveFileId: string;
      driveFolderId: string;
      name: string;
      mimeType: string;
      sizeBytes: number;
    };
    expect(completeData).toEqual({
      driveFileId: startData.mockFileId,
      driveFolderId: 'mock_reimb_folder',
      name: 'slip-oct.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 2048,
    });
  });

  it('recovers from stale child folder cache on 404 without deleting reimb/root unless root itself is missing', async () => {
    const deletedBatches: string[][] = [];
    const resolveFolder = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce('stale-payer-folder')
      .mockResolvedValueOnce('rebuilt-payer-folder');
    const operation = vi
      .fn<(folderId: string) => Promise<string>>()
      .mockRejectedValueOnce(new DriveApiError('not_found', 404, 'missing'))
      .mockResolvedValueOnce('upload-session-ok');

    const result = await runWithFolderCacheRecovery({
      childKeys: ['reimb/2569/10/ก้อปปี้', 'reimb/2569/10', 'reimb/2569'],
      rootKey: 'reimb/root',
      deleteCacheKeys: async (keys) => {
        deletedBatches.push(keys);
      },
      resolveFolder,
      operation,
    });

    expect(result).toBe('upload-session-ok');
    expect(deletedBatches).toEqual([
      ['reimb/2569/10/ก้อปปี้', 'reimb/2569/10', 'reimb/2569'],
    ]);
    expect(deletedBatches[0]).not.toContain('reimb/root');

    // When child recovery ALSO hits 404, only then clear rootKey and retry
    const deletedBatches2: string[][] = [];
    const operation2 = vi
      .fn<(folderId: string) => Promise<string>>()
      .mockRejectedValueOnce(new DriveApiError('not_found', 404, 'missing child'))
      .mockRejectedValueOnce(new DriveApiError('not_found', 404, 'missing root'))
      .mockResolvedValueOnce('upload-after-root-rebuild');

    const result2 = await runWithFolderCacheRecovery({
      childKeys: ['reimb/2569/10/ก้อปปี้', 'reimb/2569/10', 'reimb/2569'],
      rootKey: 'reimb/root',
      deleteCacheKeys: async (keys) => {
        deletedBatches2.push(keys);
      },
      resolveFolder: async () => 'folder-id',
      operation: operation2,
    });

    expect(result2).toBe('upload-after-root-rebuild');
    expect(deletedBatches2).toEqual([
      ['reimb/2569/10/ก้อปปี้', 'reimb/2569/10', 'reimb/2569'],
      ['reimb/root'],
    ]);
  });
});
