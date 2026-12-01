import { describe, expect, it } from 'vitest';
import {
  buildDriveFileUrls,
  buildLandDriveFolderTitle,
  extractDriveLinkInfo,
  formatFileSize,
  inferAttachmentMimeType,
  nextOffsetFromRange,
  validateLandAttachmentFile,
} from './googleDrive';

describe('extractDriveLinkInfo', () => {
  it('parses Google Drive file and folder share links', () => {
    expect(
      extractDriveLinkInfo('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz123456/view?usp=sharing'),
    ).toEqual({
      kind: 'file',
      id: '1AbCdEfGhIjKlMnOpQrStUvWxYz123456',
      url: 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz123456/view',
    });

    expect(
      extractDriveLinkInfo('https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUvWxYz123456'),
    ).toEqual({
      kind: 'file',
      id: '1AbCdEfGhIjKlMnOpQrStUvWxYz123456',
      url: 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz123456/view',
    });

    expect(
      extractDriveLinkInfo('https://drive.google.com/drive/folders/1FoLdErId9876543210AbCdEf?usp=drive_link'),
    ).toEqual({
      kind: 'folder',
      id: '1FoLdErId9876543210AbCdEf',
      url: 'https://drive.google.com/drive/folders/1FoLdErId9876543210AbCdEf',
    });
  });

  it('rejects non-Google-Drive or unsafe links', () => {
    expect(extractDriveLinkInfo('javascript:alert(1)')).toBeNull();
    expect(extractDriveLinkInfo('https://example.com/file.pdf')).toBeNull();
    expect(extractDriveLinkInfo('   ')).toBeNull();
  });
});

describe('buildDriveFileUrls', () => {
  it('builds view, preview, download, and image thumbnail URLs', () => {
    const img = buildDriveFileUrls('file_12345', 'image/jpeg');
    expect(img.viewUrl).toBe('https://drive.google.com/file/d/file_12345/view');
    expect(img.previewUrl).toBe('https://drive.google.com/file/d/file_12345/preview');
    expect(img.downloadUrl).toBe('https://drive.google.com/uc?export=download&id=file_12345');
    expect(img.thumbUrl).toBe('https://lh3.googleusercontent.com/d/file_12345=s640');

    const pdf = buildDriveFileUrls('pdf_99999', 'application/pdf');
    expect(pdf.previewUrl).toBe('https://drive.google.com/file/d/pdf_99999/preview');
    expect(pdf.thumbUrl).toBe('https://drive.google.com/thumbnail?id=pdf_99999&sz=w640');
  });
});

describe('inferAttachmentMimeType & validateLandAttachmentFile', () => {
  it('infers PDF and image MIME types from filename extensions when browser omits type', () => {
    expect(inferAttachmentMimeType('โฉนด-4303.PDF', '')).toBe('application/pdf');
    expect(inferAttachmentMimeType('receipt.jpg', '')).toBe('image/jpeg');
    expect(inferAttachmentMimeType('land.heic', '')).toBe('image/heic');
  });

  it('accepts valid images and PDFs up to 50 MB and rejects unsupported or oversized files', () => {
    expect(
      validateLandAttachmentFile({ name: 'deed.pdf', type: 'application/pdf', size: 2 * 1024 * 1024 }),
    ).toBeNull();
    expect(
      validateLandAttachmentFile({ name: 'slip.png', type: 'image/png', size: 500_000 }),
    ).toBeNull();
    expect(
      validateLandAttachmentFile({ name: 'empty.pdf', type: 'application/pdf', size: 0 }),
    ).toBe('ไฟล์ว่างเปล่า กรุณาเลือกไฟล์ใหม่');
    expect(
      validateLandAttachmentFile({ name: 'huge.pdf', type: 'application/pdf', size: 60 * 1024 * 1024 }),
    ).toBe('ขนาดไฟล์เกินกำหนด (สูงสุด 50 MB ต่อไฟล์)');
    expect(
      validateLandAttachmentFile({ name: 'malware.exe', type: 'application/x-msdownload', size: 1024 }),
    ).toBe('รองรับเฉพาะไฟล์รูปภาพ (JPG, PNG, WEBP, GIF, HEIC) และไฟล์ PDF เท่านั้น');
  });
});

describe('buildLandDriveFolderTitle, formatFileSize & nextOffsetFromRange', () => {
  it('formats clean Drive folder titles and byte sizes', () => {
    expect(
      buildLandDriveFolderTitle({
        location: '',
        titleDeedNo: '4328, 26444',
        previousOwner: 'นางสาวพิกุล รัตนอำภา',
      }),
    ).toBe('โฉนด 4328, 26444 - นางสาวพิกุล รัตนอำภา');

    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(1536)).toBe('1.5 KB');
    expect(formatFileSize(2.5 * 1024 * 1024)).toBe('2.50 MB');
    expect(nextOffsetFromRange('bytes=0-1048575')).toBe(1048576);
    expect(nextOffsetFromRange(null)).toBe(0);
  });
});
