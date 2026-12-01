import { describe, expect, it } from 'vitest';
import {
  isImageReceipt,
  parseReceiptAttachments,
  serializeReceiptAttachments,
  type ReimbursementReceipt,
} from './reimbursementReceipts';

describe('reimbursementReceipts', () => {
  it('returns empty array for empty or null input', () => {
    expect(parseReceiptAttachments(null)).toEqual([]);
    expect(parseReceiptAttachments(undefined)).toEqual([]);
    expect(parseReceiptAttachments('   ')).toEqual([]);
    expect(serializeReceiptAttachments([])).toBeNull();
  });

  it('parses legacy plain Supabase/HTTP URL into a single normalized receipt', () => {
    const parsed = parseReceiptAttachments(
      'https://cocvespahjymyrvmqzcs.supabase.co/storage/v1/object/public/fa-reimb-proofs/claims/p1/proof-123.jpg',
    );
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({
      url: 'https://cocvespahjymyrvmqzcs.supabase.co/storage/v1/object/public/fa-reimb-proofs/claims/p1/proof-123.jpg',
      name: 'proof-123.jpg',
      mimeType: 'image/jpeg',
    });
    expect(isImageReceipt(parsed[0])).toBe(true);
  });

  it('enriches legacy Google Drive file URL with driveFileId, thumbUrl, and previewUrl', () => {
    const parsed = parseReceiptAttachments(
      'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrSt/view?usp=sharing',
    );
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({
      driveFileId: '1AbCdEfGhIjKlMnOpQrSt',
      url: 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrSt/view',
      previewUrl: 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrSt/preview',
    });
    expect(parsed[0].thumbUrl).toContain('1AbCdEfGhIjKlMnOpQrSt');
  });

  it('serializes and parses multiple Google Drive receipts round-trip', () => {
    const input: ReimbursementReceipt[] = [
      {
        url: 'https://drive.google.com/file/d/fileAAA111222333/view',
        name: 'slip-1.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 240_000,
        driveFileId: 'fileAAA111222333',
        driveFolderId: 'folder-reimb-1',
        previewUrl: 'https://drive.google.com/file/d/fileAAA111222333/preview',
        thumbUrl: 'https://drive.google.com/thumbnail?id=fileAAA111222333&sz=w1000',
        downloadUrl: 'https://drive.google.com/uc?export=download&id=fileAAA111222333',
      },
      {
        url: 'https://drive.google.com/file/d/fileBBB444555666/view',
        name: 'invoice.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 512_000,
        driveFileId: 'fileBBB444555666',
        driveFolderId: 'folder-reimb-1',
        previewUrl: 'https://drive.google.com/file/d/fileBBB444555666/preview',
        thumbUrl: null,
        downloadUrl: 'https://drive.google.com/uc?export=download&id=fileBBB444555666',
      },
    ];

    const serialized = serializeReceiptAttachments(input);
    expect(serialized).toBeTruthy();
    const parsed = parseReceiptAttachments(serialized);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({
      name: 'slip-1.jpg',
      mimeType: 'image/jpeg',
      driveFileId: 'fileAAA111222333',
    });
    expect(parsed[1]).toMatchObject({
      name: 'invoice.pdf',
      mimeType: 'application/pdf',
      driveFileId: 'fileBBB444555666',
    });
    expect(isImageReceipt(parsed[0])).toBe(true);
    expect(isImageReceipt(parsed[1])).toBe(false);
  });

  it('handles JSON array of plain URL strings and ignores malformed non-URL JSON safely', () => {
    const fromStrings = parseReceiptAttachments(
      JSON.stringify(['https://example.com/a.png', 'https://example.com/b.pdf']),
    );
    expect(fromStrings.map((r) => r.name)).toEqual(['a.png', 'b.pdf']);
    expect(isImageReceipt(fromStrings[0])).toBe(true);
    expect(isImageReceipt(fromStrings[1])).toBe(false);

    expect(parseReceiptAttachments('{not valid json')).toEqual([]);
    expect(parseReceiptAttachments('[]')).toEqual([]);
  });
});
