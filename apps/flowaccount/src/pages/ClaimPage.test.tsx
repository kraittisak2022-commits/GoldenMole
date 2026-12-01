import { StrictMode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FaReimbPayer } from '../types';
import type { ReimbursementReceipt } from '../lib/reimbursementReceipts';
import { parseReceiptAttachments } from '../lib/reimbursementReceipts';
import ClaimPage from './ClaimPage';

const getPayerByToken = vi.fn();
const saveReimbursementBatch = vi.fn();
const checkClaimDriveReady = vi.fn();
const uploadClaimReceiptToDrive = vi.fn();

vi.mock('../data/payers', () => ({
  getPayerByToken: (...args: unknown[]) => getPayerByToken(...args),
}));

vi.mock('../data/reimbursements', () => ({
  saveReimbursementBatch: (...args: unknown[]) => saveReimbursementBatch(...args),
}));

vi.mock('../data/claimDriveUpload', () => ({
  checkClaimDriveReady: (...args: unknown[]) => checkClaimDriveReady(...args),
  uploadClaimReceiptToDrive: (...args: unknown[]) => uploadClaimReceiptToDrive(...args),
}));

function renderClaim(token = 'tok-copy') {
  return render(
    <MemoryRouter initialEntries={[`/claim/${token}`]}>
      <Routes>
        <Route path="/claim/:token" element={<ClaimPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('ClaimPage mobile-first multi-photo Google Drive claim form', () => {
  const payer: FaReimbPayer = {
    id: 'payer-1',
    name: 'ก้อปปี้',
    shareToken: 'tok-copy',
    inactive: false,
  };

  beforeEach(() => {
    getPayerByToken.mockReset();
    saveReimbursementBatch.mockReset();
    checkClaimDriveReady.mockReset();
    uploadClaimReceiptToDrive.mockReset();

    getPayerByToken.mockResolvedValue(payer);
    checkClaimDriveReady.mockResolvedValue({
      ready: true,
      mode: 'server',
      email: 'archive@goldenmole.pro',
      rootFolder: 'GoldenMole Reimbursements',
    });
    saveReimbursementBatch.mockResolvedValue([]);

    vi.spyOn(URL, 'createObjectURL').mockImplementation((obj) => {
      const name = obj instanceof File ? obj.name : 'blob';
      return `blob:mock/${name}`;
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders payer name and labels the submit button "ส่งข้อมูล" instead of "ส่งรายการเบิกคืน"', async () => {
    renderClaim();

    await waitFor(() => {
      expect(screen.getByText('ก้อปปี้')).toBeInTheDocument();
    });

    expect(screen.getByRole('button', { name: 'ส่งข้อมูล' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ส่งรายการเบิกคืน' })).not.toBeInTheDocument();
  });

  it('appends multiple photos across repeated selections, supports removing a single photo, and uploads all to Google Drive', async () => {
    const user = userEvent.setup();
    let seq = 0;
    uploadClaimReceiptToDrive.mockImplementation(
      async ({ file }: { file: File }): Promise<ReimbursementReceipt> => {
        seq += 1;
        return {
          url: `https://drive.google.com/file/d/drive_file_${seq}/view`,
          name: file.name,
          mimeType: file.type || 'image/jpeg',
          sizeBytes: file.size,
          driveFileId: `drive_file_${seq}`,
          driveFolderId: 'folder_reimb_1',
          previewUrl: `https://drive.google.com/file/d/drive_file_${seq}/preview`,
          thumbUrl: `https://lh3.googleusercontent.com/d/drive_file_${seq}=s640`,
          downloadUrl: `https://drive.google.com/uc?export=download&id=drive_file_${seq}`,
        };
      },
    );

    renderClaim();
    await waitFor(() => {
      expect(screen.getByText('ก้อปปี้')).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText('รายการที่จ่าย'), 'ค่าน้ำมันรถดั๊ม');
    const amountInput = screen.getByLabelText('ราคา (บาท)');
    await user.type(amountInput, '1500');

    // First pick: camera photo
    const cameraInput = screen.getByLabelText('ถ่ายรูปใบเสร็จ รายการที่ 1') as HTMLInputElement;
    const photo1 = new File(['p1'], 'camera-1.jpg', { type: 'image/jpeg', lastModified: 100 });
    await user.upload(cameraInput, photo1);

    // Second pick: multiple gallery photos (must append, not overwrite camera-1.jpg)
    const galleryInput = screen.getByLabelText('เลือกรูปหรือไฟล์ใบเสร็จ รายการที่ 1') as HTMLInputElement;
    const photo2 = new File(['p2'], 'slip-2.png', { type: 'image/png', lastModified: 200 });
    const photo3 = new File(['p3'], 'receipt-3.jpg', { type: 'image/jpeg', lastModified: 300 });
    await user.upload(galleryInput, [photo2, photo3]);

    expect(screen.getByRole('button', { name: 'ลบไฟล์ camera-1.jpg' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ลบไฟล์ slip-2.png' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ลบไฟล์ receipt-3.jpg' })).toBeInTheDocument();

    // Remove only the middle photo
    await user.click(screen.getByRole('button', { name: 'ลบไฟล์ slip-2.png' }));
    expect(screen.queryByRole('button', { name: 'ลบไฟล์ slip-2.png' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ลบไฟล์ camera-1.jpg' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ลบไฟล์ receipt-3.jpg' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'ส่งข้อมูล' }));

    await waitFor(() => {
      expect(uploadClaimReceiptToDrive).toHaveBeenCalledTimes(2);
      expect(saveReimbursementBatch).toHaveBeenCalledTimes(1);
    });

    const savedPayload = saveReimbursementBatch.mock.calls[0]?.[0] as {
      items: Array<{ description: string; amount: number; receiptUrl: string | null }>;
    };
    expect(savedPayload.items).toHaveLength(1);
    const storedReceipts = parseReceiptAttachments(savedPayload.items[0].receiptUrl);
    expect(storedReceipts.map((r) => r.name)).toEqual(['camera-1.jpg', 'receipt-3.jpg']);
    expect(storedReceipts.every((r) => r.url.includes('drive.google.com'))).toBe(true);

    // Confirmation state rendered
    expect(await screen.findByText('ส่งข้อมูลเรียบร้อยแล้ว')).toBeInTheDocument();
  });

  it('rejects unsupported file extensions immediately while preserving already-attached valid photos', async () => {
    const user = userEvent.setup();
    renderClaim();
    await waitFor(() => {
      expect(screen.getByText('ก้อปปี้')).toBeInTheDocument();
    });

    const galleryInput = screen.getByLabelText('เลือกรูปหรือไฟล์ใบเสร็จ รายการที่ 1') as HTMLInputElement;
    const validImg = new File(['ok'], 'valid.jpg', { type: 'image/jpeg', lastModified: 10 });
    await user.upload(galleryInput, validImg);
    expect(screen.getByRole('button', { name: 'ลบไฟล์ valid.jpg' })).toBeInTheDocument();

    const invalidFile = new File(['bad'], 'script.exe', { type: 'application/x-msdownload', lastModified: 20 });
    fireEvent.change(galleryInput, { target: { files: [invalidFile] } });

    expect(await screen.findByRole('alert')).toHaveTextContent(/รองรับเฉพาะไฟล์รูปภาพ/);
    expect(screen.getByRole('button', { name: 'ลบไฟล์ valid.jpg' })).toBeInTheDocument();
  });

  it('shows non-blocking Drive warning when disconnected and preserves user inputs when Drive upload fails', async () => {
    const user = userEvent.setup();
    checkClaimDriveReady.mockResolvedValue({
      ready: false,
      mode: 'unconfigured',
      email: null,
      rootFolder: 'GoldenMole Reimbursements',
    });
    uploadClaimReceiptToDrive.mockRejectedValueOnce(
      new Error(
        'ระบบยังไม่ได้เชื่อมต่อ Google Drive สำหรับเก็บใบเสร็จ กรุณาแจ้งแอดมินเชื่อมต่อบัญชี Google Drive ก่อนแนบไฟล์',
      ),
    );

    renderClaim();
    await waitFor(() => {
      expect(screen.getByText(/ยังไม่ได้เชื่อมต่อ Google Drive/)).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText('รายการที่จ่าย'), 'ค่าอะไหล่');
    await user.type(screen.getByLabelText('ราคา (บาท)'), '890');
    const galleryInput = screen.getByLabelText('เลือกรูปหรือไฟล์ใบเสร็จ รายการที่ 1') as HTMLInputElement;
    await user.upload(galleryInput, new File(['img'], 'part.jpg', { type: 'image/jpeg' }));

    await user.click(screen.getByRole('button', { name: 'ส่งข้อมูล' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/กรุณาแจ้งแอดมินเชื่อมต่อบัญชี Google Drive/);
    expect(saveReimbursementBatch).not.toHaveBeenCalled();
    // User-entered values remain intact
    expect(screen.getByLabelText('รายการที่จ่าย')).toHaveValue('ค่าอะไหล่');
    expect(screen.getByRole('button', { name: 'ลบไฟล์ part.jpg' })).toBeInTheDocument();
  });

  it('uses 16px text-base without conflicting text-sm on mobile quantity and price inputs (prevents iOS Safari zoom)', async () => {
    renderClaim();
    await waitFor(() => {
      expect(screen.getByText('ก้อปปี้')).toBeInTheDocument();
    });

    const qtyInput = screen.getByLabelText('จำนวน');
    const amountInput = screen.getByLabelText('ราคา (บาท)');

    expect(qtyInput.className).toContain('text-base');
    expect(qtyInput.className).not.toMatch(/\btext-sm\b/);
    expect(amountInput.className).toContain('text-base');
    expect(amountInput.className).not.toMatch(/\btext-sm\b/);
  });

  it('creates exactly one blob preview URL per file even under React.StrictMode', async () => {
    const user = userEvent.setup();
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL');

    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/claim/tok-copy']}>
          <Routes>
            <Route path="/claim/:token" element={<ClaimPage />} />
          </Routes>
        </MemoryRouter>
      </StrictMode>,
    );

    await waitFor(() => {
      expect(screen.getByText('ก้อปปี้')).toBeInTheDocument();
    });

    const galleryInput = screen.getByLabelText('เลือกรูปหรือไฟล์ใบเสร็จ รายการที่ 1') as HTMLInputElement;
    await user.upload(galleryInput, new File(['img'], 'strict-photo.jpg', { type: 'image/jpeg' }));

    expect(createUrlSpy).toHaveBeenCalledTimes(1);
  });

  it('blocks submission instead of silently dropping an item with amount 0 and preserves its photos', async () => {
    const user = userEvent.setup();
    renderClaim();
    await waitFor(() => {
      expect(screen.getByText('ก้อปปี้')).toBeInTheDocument();
    });

    // Item 1 valid
    await user.type(screen.getByLabelText('รายการที่จ่าย'), 'ค่าน้ำมัน');
    await user.type(screen.getByLabelText('ราคา (บาท)'), '500');

    // Add Item 2 with description + photo + amount 0
    await user.click(screen.getByRole('button', { name: 'เพิ่มรายการ' }));
    const descInputs = screen.getAllByLabelText('รายการที่จ่าย');
    const amountInputs = screen.getAllByLabelText('ราคา (บาท)');
    await user.type(descInputs[1], 'ค่าวัสดุ');
    await user.type(amountInputs[1], '0');

    const galleryInput2 = screen.getByLabelText('เลือกรูปหรือไฟล์ใบเสร็จ รายการที่ 2') as HTMLInputElement;
    await user.upload(galleryInput2, new File(['img'], 'item2-slip.jpg', { type: 'image/jpeg' }));

    await user.click(screen.getByRole('button', { name: 'ส่งข้อมูล' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/รายการที่ 2.*มากกว่า 0/);
    expect(saveReimbursementBatch).not.toHaveBeenCalled();
    expect(uploadClaimReceiptToDrive).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'ลบไฟล์ item2-slip.jpg' })).toBeInTheDocument();
  });
});
