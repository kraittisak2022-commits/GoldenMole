import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FaCategory, FaReimbPayer, FaReimbursement } from '../types';
import ReimbursementsPage from './ReimbursementsPage';

const listReimbursements = vi.fn();
const listCategories = vi.fn();
const listPayers = vi.fn();
const savePayer = vi.fn();
const setPayerInactive = vi.fn();
const saveReimbursementBatch = vi.fn();
const approveReimbursement = vi.fn();
const approveReimbursementsBatch = vi.fn();
const updateReimbursementCategory = vi.fn();
const rejectReimbursement = vi.fn();
const markReimbursementRepaid = vi.fn();
const attachRepaymentProof = vi.fn();
const markReimbursementsRepaidBatch = vi.fn();
const uploadReimbProof = vi.fn();

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    status: 'authenticated',
    user: { username: 'boss', displayName: 'Boss', role: 'SuperAdmin' },
    signIn: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock('../data/categories', () => ({
  listCategories: (...args: unknown[]) => listCategories(...args),
}));

vi.mock('../data/payers', () => ({
  listPayers: (...args: unknown[]) => listPayers(...args),
  savePayer: (...args: unknown[]) => savePayer(...args),
  setPayerInactive: (...args: unknown[]) => setPayerInactive(...args),
  payerClaimUrl: (token: string) => `https://example.com/claim/${token}`,
}));

vi.mock('../data/reimbProof', () => ({
  uploadReimbProof: (...args: unknown[]) => uploadReimbProof(...args),
}));

vi.mock('../data/reimbursements', async () => {
  const actual = await vi.importActual<typeof import('../data/reimbursements')>(
    '../data/reimbursements',
  );
  return {
    ...actual,
    listReimbursements: (...args: unknown[]) => listReimbursements(...args),
    saveReimbursementBatch: (...args: unknown[]) => saveReimbursementBatch(...args),
    approveReimbursement: (...args: unknown[]) => approveReimbursement(...args),
    approveReimbursementsBatch: (...args: unknown[]) => approveReimbursementsBatch(...args),
    updateReimbursementCategory: (...args: unknown[]) => updateReimbursementCategory(...args),
    rejectReimbursement: (...args: unknown[]) => rejectReimbursement(...args),
    markReimbursementRepaid: (...args: unknown[]) => markReimbursementRepaid(...args),
    attachRepaymentProof: (...args: unknown[]) => attachRepaymentProof(...args),
    markReimbursementsRepaidBatch: (...args: unknown[]) => markReimbursementsRepaidBatch(...args),
  };
});

function renderReimbursements() {
  return render(
    <MemoryRouter initialEntries={['/reimbursements']}>
      <ReimbursementsPage />
    </MemoryRouter>,
  );
}

describe('ReimbursementsPage per-person advances & batch repayment', () => {
  let reimbDb: FaReimbursement[];
  let payersDb: FaReimbPayer[];
  let categoriesDb: FaCategory[];

  beforeEach(() => {
    categoriesDb = [
      { id: 'cat-oct-general', name: 'ค่าอุปกรณ์อื่นๆ', kind: 'expense', archived: false, sortOrder: 10 },
      { id: 'cat-food', name: 'ค่าอาหาร', kind: 'expense', archived: false, sortOrder: 20 },
    ];
    payersDb = [
      { id: 'payer-1', name: 'ก้อปปี้', shareToken: 'tok-copy', inactive: false },
      { id: 'payer-2', name: 'พี่เก๋', shareToken: 'tok-kae', inactive: false },
    ];
    reimbDb = [
      {
        id: 'reimb-led-led-15',
        date: '2026-10-15',
        payerId: 'payer-1',
        payerName: 'ก้อปปี้',
        description: 'ค่าน็อตและสกรู',
        quantity: 2,
        amount: 650,
        status: 'approved',
        approvedCategoryId: 'cat-oct-general',
        ledgerEntryId: 'led-15',
        approvedBy: 'ledger-sync',
        approvedAt: '2026-11-28T00:00:00.000Z',
        repaidAt: null,
        repaymentProofUrl: null,
      },
      {
        id: 'reimb-led-led-01',
        date: '2026-10-01',
        payerId: 'payer-1',
        payerName: 'ก้อปปี้',
        description: 'ลวดอลูมิเนียม',
        quantity: 1,
        amount: 1200,
        status: 'approved',
        approvedCategoryId: 'cat-oct-general',
        ledgerEntryId: 'led-01',
        approvedBy: 'ledger-sync',
        approvedAt: '2026-11-28T00:00:00.000Z',
        repaidAt: null,
        repaymentProofUrl: null,
      },
      {
        id: 'reimb-paid-1',
        date: '2026-10-02',
        payerId: 'payer-2',
        payerName: 'พี่เก๋',
        description: 'ซื้อน้ำดื่ม',
        quantity: 1,
        amount: 300,
        status: 'approved',
        approvedCategoryId: 'cat-food',
        ledgerEntryId: 'led-paid-1',
        repaidAt: '2026-10-05T00:00:00.000Z',
        repaymentProofUrl: 'https://example.com/slip-paid.jpg',
      },
    ];

    listReimbursements.mockImplementation(async () => [...reimbDb]);
    listCategories.mockImplementation(async () => [...categoriesDb]);
    listPayers.mockImplementation(async () => [...payersDb]);
    approveReimbursement.mockReset();
    approveReimbursementsBatch.mockReset();
    updateReimbursementCategory.mockReset();
    markReimbursementsRepaidBatch.mockReset();
    uploadReimbProof.mockReset();
  });

  it('displays each person’s synced advances sorted chronologically (1/10/69–31/10/69) with category and supports batch cash repayment', async () => {
    const user = userEvent.setup();
    markReimbursementsRepaidBatch.mockImplementation(
      async ({ ids, method, proofUrl }: { ids: string[]; method: 'cash' | 'slip'; proofUrl?: string | null }) => {
        const now = '2026-11-28T12:00:00.000Z';
        reimbDb = reimbDb.map((r) =>
          ids.includes(r.id)
            ? { ...r, repaidAt: now, repaymentProofUrl: method === 'cash' ? 'cash' : proofUrl || null }
            : r,
        );
        return reimbDb.filter((r) => ids.includes(r.id));
      },
    );

    renderReimbursements();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /ก้อปปี้.*2 รายการ/ })).toBeInTheDocument();
    });

    // Collapsed by default so the page stays short until the user clicks a person's name
    expect(screen.queryByText('ลวดอลูมิเนียม')).not.toBeInTheDocument();

    // Click ก้อปปี้ to open their items sorted ascending by date (1/10/69 then 15/10/69) with category name
    await user.click(screen.getByRole('button', { name: /ก้อปปี้.*2 รายการ/ }));
    expect(screen.getByText('ลวดอลูมิเนียม')).toBeInTheDocument();

    const heading = screen.getByRole('heading', { name: 'ก้อปปี้' });
    const card = heading.closest('div')?.parentElement?.parentElement as HTMLElement;
    const bodyRows = Array.from(card.querySelectorAll('tbody tr'));
    expect(bodyRows.map((tr) => tr.querySelector('td')?.textContent)).toEqual(['1/10/69', '15/10/69']);
    expect(within(card).getAllByText('ค่าอุปกรณ์อื่นๆ')).toHaveLength(2);

    // Click bulk repay button for ก้อปปี้
    await user.click(
      screen.getByRole('button', { name: /บันทึกจ่ายคืนทั้งหมด \(2 รายการ · 1,850 บาท\)/ }),
    );
    const modal = screen.getByRole('dialog', { name: 'บันทึกการจ่ายคืนทั้งหมด' });
    expect(within(modal).getByText(/ก้อปปี้ — 2 รายการที่อนุมัติแล้ว/)).toBeInTheDocument();

    await user.click(within(modal).getByRole('button', { name: 'ยืนยันจ่ายเงินสดทั้งหมด' }));

    await waitFor(() => {
      expect(markReimbursementsRepaidBatch).toHaveBeenCalledWith({
        ids: ['reimb-led-led-01', 'reimb-led-led-15'],
        method: 'cash',
      });
    });

    // Unpaid tab is now empty and repaid tab shows all 3 items across 2 people (collapsed until clicked)
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'ยังไม่จ่ายคืน (0)' })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'จ่ายคืนแล้ว (3)' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('tab', { name: 'จ่ายคืนแล้ว (3)' }));
    // Selecting ก้อปปี้ shows only ก้อปปี้'s repaid items (not พี่เก๋'s)
    await user.click(screen.getByRole('button', { name: /ก้อปปี้.*2 รายการ/ }));
    expect(screen.getByText('ลวดอลูมิเนียม')).toBeInTheDocument();
    expect(screen.getByText('ค่าน็อตและสกรู')).toBeInTheDocument();
    expect(screen.queryByText('ซื้อน้ำดื่ม')).not.toBeInTheDocument();
    expect(screen.getAllByText('จ่ายเงินสดแล้ว')).toHaveLength(2);

    // Clicking พี่เก๋ switches cleanly to พี่เก๋'s repaid items
    await user.click(screen.getByRole('button', { name: /พี่เก๋.*1 รายการ/ }));
    expect(screen.getByText('ซื้อน้ำดื่ม')).toBeInTheDocument();
    expect(screen.queryByText('ลวดอลูมิเนียม')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'จ่ายคืนแล้ว (สลิป)' })).toHaveAttribute(
      'href',
      'https://example.com/slip-paid.jpg',
    );
  });

  it('uploads one slip file and marks all unpaid approved items repaid in batch mode', async () => {
    const user = userEvent.setup();
    uploadReimbProof.mockResolvedValueOnce('https://example.com/batch-slip.png');
    markReimbursementsRepaidBatch.mockImplementation(
      async ({ ids, proofUrl }: { ids: string[]; method: 'cash' | 'slip'; proofUrl?: string | null }) => {
        reimbDb = reimbDb.map((r) =>
          ids.includes(r.id) ? { ...r, repaidAt: '2026-11-28T12:00:00.000Z', repaymentProofUrl: proofUrl || null } : r,
        );
        return reimbDb.filter((r) => ids.includes(r.id));
      },
    );

    renderReimbursements();
    await user.click(await screen.findByRole('button', { name: /ก้อปปี้.*2 รายการ/ }));
    expect(screen.getByText('ลวดอลูมิเนียม')).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /บันทึกจ่ายคืนทั้งหมด \(2 รายการ · 1,850 บาท\)/ }),
    );
    const modal = screen.getByRole('dialog', { name: 'บันทึกการจ่ายคืนทั้งหมด' });
    const fileInput = within(modal).getByLabelText('ไฟล์สลิปหรือหลักฐาน');
    const slip = new File(['dummy'], 'slip.png', { type: 'image/png' });
    await user.upload(fileInput, slip);

    await waitFor(() => {
      expect(uploadReimbProof).toHaveBeenCalledTimes(1);
      expect(markReimbursementsRepaidBatch).toHaveBeenCalledWith({
        ids: ['reimb-led-led-01', 'reimb-led-led-15'],
        method: 'slip',
        proofUrl: 'https://example.com/batch-slip.png',
      });
    });
  });

  it('displays legacy single-URL and multi-photo Google Drive receipts and opens gallery modal', async () => {
    const user = userEvent.setup();
    reimbDb[0] = {
      ...reimbDb[0],
      receiptUrl: JSON.stringify([
        {
          url: 'https://drive.google.com/file/d/drive_slip_aaa/view',
          name: 'bill-1.jpg',
          mimeType: 'image/jpeg',
          driveFileId: 'drive_slip_aaa',
          previewUrl: 'https://drive.google.com/file/d/drive_slip_aaa/preview',
          thumbUrl: 'https://lh3.googleusercontent.com/d/drive_slip_aaa=s640',
        },
        {
          url: 'https://drive.google.com/file/d/drive_slip_bbb/view',
          name: 'bill-2.jpg',
          mimeType: 'image/jpeg',
          driveFileId: 'drive_slip_bbb',
          previewUrl: 'https://drive.google.com/file/d/drive_slip_bbb/preview',
          thumbUrl: 'https://lh3.googleusercontent.com/d/drive_slip_bbb=s640',
        },
      ]),
    };
    reimbDb[1] = {
      ...reimbDb[1],
      receiptUrl: 'https://example.com/legacy-receipt.jpg',
    };

    renderReimbursements();
    await user.click(await screen.findByRole('button', { name: /ก้อปปี้.*2 รายการ/ }));
    expect(screen.getByText('ค่าน็อตและสกรู')).toBeInTheDocument();

    const multiBtn = screen.getByRole('button', { name: /ดูใบเสร็จ \(2\)/ });
    const legacyBtn = screen.getByRole('button', { name: /ดูใบเสร็จ \(1\)/ });
    expect(multiBtn).toBeInTheDocument();
    expect(legacyBtn).toBeInTheDocument();

    await user.click(multiBtn);
    const modal = screen.getByRole('dialog', { name: /ค่าน็อตและสกรู \(1\/2\)/ });
    expect(within(modal).getByText('bill-1.jpg')).toBeInTheDocument();
    expect(within(modal).getByRole('link', { name: /เปิดใน Google Drive/ })).toHaveAttribute(
      'href',
      'https://drive.google.com/file/d/drive_slip_aaa/view',
    );

    await user.click(within(modal).getByRole('button', { name: 'รูปถัดไป' }));
    expect(within(modal).getByText('bill-2.jpg')).toBeInTheDocument();
    await user.click(within(modal).getByRole('button', { name: 'ปิด' }));

    await user.click(legacyBtn);
    const legacyModal = screen.getByRole('dialog', { name: 'ลวดอลูมิเนียม' });
    expect(within(legacyModal).getByRole('link', { name: /เปิดไฟล์เต็ม/ })).toHaveAttribute(
      'href',
      'https://example.com/legacy-receipt.jpg',
    );
  });

  it('toggles detail table closed when clicking the active person again or clicking ซ่อนรายการ, and opens from summary table name', async () => {
    const user = userEvent.setup();
    renderReimbursements();

    const personBtn = await screen.findByRole('button', { name: /ก้อปปี้.*2 รายการ/ });
    expect(personBtn).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByText('ลวดอลูมิเนียม')).not.toBeInTheDocument();

    await user.click(personBtn);
    expect(personBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('ลวดอลูมิเนียม')).toBeInTheDocument();

    // Clicking ซ่อนรายการ collapses the detail table back cleanly
    await user.click(screen.getByRole('button', { name: 'ซ่อนรายการ' }));
    expect(screen.queryByText('ลวดอลูมิเนียม')).not.toBeInTheDocument();

    // Clicking พี่เก๋ in the top summary table jumps to repaid tab and opens พี่เก๋'s items
    const summaryHeading = screen.getByRole('heading', { name: 'สรุปตามผู้สำรองจ่าย' });
    const summaryCard = summaryHeading.closest('div')?.parentElement as HTMLElement;
    await user.click(within(summaryCard).getByRole('button', { name: 'พี่เก๋' }));

    expect(screen.getByRole('tab', { name: 'จ่ายคืนแล้ว (1)' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText('ซื้อน้ำดื่ม')).toBeInTheDocument();
  });

  it('lets admin pick categories inline or in bulk for a payer and approve all pending items at once', async () => {
    const user = userEvent.setup();
    reimbDb = [
      {
        id: 'reimb-p1',
        date: '2026-12-01',
        payerId: 'payer-3',
        payerName: 'น้าปุ้ม',
        description: 'ข้อต่อ PE',
        quantity: 3,
        amount: 26,
        status: 'pending',
      },
      {
        id: 'reimb-p2',
        date: '2026-12-01',
        payerId: 'payer-3',
        payerName: 'น้าปุ้ม',
        description: 'หน่อกล้วย',
        quantity: 12,
        amount: 1350,
        status: 'pending',
      },
    ];
    approveReimbursementsBatch.mockImplementation(
      async ({
        items,
      }: {
        items: Array<{ reimbursement: FaReimbursement; categoryId: string }>;
        approvedBy: string;
      }) => {
        const byId = new Map(items.map((x) => [x.reimbursement.id, x.categoryId]));
        reimbDb = reimbDb.map((r) =>
          byId.has(r.id) ? { ...r, status: 'approved', approvedCategoryId: byId.get(r.id)! } : r,
        );
        return reimbDb.filter((r) => byId.has(r.id));
      },
    );

    renderReimbursements();
    await user.click(await screen.findByRole('button', { name: /น้าปุ้ม.*2 รายการ/ }));
    expect(screen.getByText('ข้อต่อ PE')).toBeInTheDocument();

    // Pick a batch category in น้าปุ้ม's header -> fills every pending row's inline selector
    const headerSelect = screen.getByLabelText('เลือกหมวดหมู่ทั้งหมดสำหรับ น้าปุ้ม');
    await user.selectOptions(headerSelect, 'cat-oct-general');
    expect(screen.getByLabelText('หมวดหมู่ ข้อต่อ PE')).toHaveValue('cat-oct-general');
    expect(screen.getByLabelText('หมวดหมู่ หน่อกล้วย')).toHaveValue('cat-oct-general');

    // Override second row inline to ค่าอาหาร
    await user.selectOptions(screen.getByLabelText('หมวดหมู่ หน่อกล้วย'), 'cat-food');
    expect(screen.getByLabelText('หมวดหมู่ หน่อกล้วย')).toHaveValue('cat-food');

    // Open Approve All modal -> both rows keep their selected categories and confirm is enabled
    await user.click(
      screen.getByRole('button', { name: /อนุมัติทั้งหมด \(2 รายการ · 1,376 บาท\)/ }),
    );
    const modal = screen.getByRole('dialog', { name: 'อนุมัติการเบิกเงินทั้งหมด' });
    expect(within(modal).getByLabelText('เลือกหมวดหมู่ในหน้าต่างอนุมัติ ข้อต่อ PE')).toHaveValue(
      'cat-oct-general',
    );
    expect(within(modal).getByLabelText('เลือกหมวดหมู่ในหน้าต่างอนุมัติ หน่อกล้วย')).toHaveValue(
      'cat-food',
    );

    await user.click(within(modal).getByRole('button', { name: 'ยืนยันอนุมัติทั้งหมด (2 รายการ)' }));

    await waitFor(() => {
      expect(approveReimbursementsBatch).toHaveBeenCalledWith({
        items: [
          expect.objectContaining({
            reimbursement: expect.objectContaining({ id: 'reimb-p1' }),
            categoryId: 'cat-oct-general',
          }),
          expect.objectContaining({
            reimbursement: expect.objectContaining({ id: 'reimb-p2' }),
            categoryId: 'cat-food',
          }),
        ],
        approvedBy: 'boss',
      });
    });

    // After batch approval, Approve All button disappears and Batch Repay button appears
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /อนุมัติทั้งหมด/ })).not.toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /บันทึกจ่ายคืนทั้งหมด \(2 รายการ · 1,376 บาท\)/ }),
      ).toBeInTheDocument();
    });
  });

  it('approves immediately when inline category is selected and lets user change category on approved unpaid rows', async () => {
    const user = userEvent.setup();
    reimbDb = [
      {
        id: 'reimb-p1',
        date: '2026-12-01',
        payerId: 'payer-3',
        payerName: 'น้าปุ้ม',
        description: 'น็อต+โซ่',
        quantity: 2,
        amount: 100,
        status: 'pending',
      },
      ...reimbDb,
    ];
    approveReimbursement.mockImplementation(
      async ({ reimbursement, categoryId }: { reimbursement: FaReimbursement; categoryId: string }) => {
        const next: FaReimbursement = {
          ...reimbursement,
          status: 'approved',
          approvedCategoryId: categoryId,
        };
        reimbDb = reimbDb.map((r) => (r.id === reimbursement.id ? next : r));
        return next;
      },
    );
    updateReimbursementCategory.mockImplementation(
      async ({ id, categoryId }: { id: string; categoryId: string }) => {
        reimbDb = reimbDb.map((r) => (r.id === id ? { ...r, approvedCategoryId: categoryId } : r));
        return reimbDb.find((r) => r.id === id)!;
      },
    );

    renderReimbursements();
    await user.click(await screen.findByRole('button', { name: /น้าปุ้ม.*1 รายการ/ }));
    expect(screen.getByText('น็อต+โซ่')).toBeInTheDocument();

    // Select inline category on pending row and click อนุมัติ -> approves directly without modal
    await user.selectOptions(screen.getByLabelText('หมวดหมู่ น็อต+โซ่'), 'cat-oct-general');
    await user.click(screen.getByRole('button', { name: 'อนุมัติ' }));

    expect(screen.queryByRole('dialog', { name: 'อนุมัติการเบิกเงิน' })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(approveReimbursement).toHaveBeenCalledWith(
        expect.objectContaining({
          reimbursement: expect.objectContaining({ id: 'reimb-p1' }),
          categoryId: 'cat-oct-general',
          approvedBy: 'boss',
        }),
      );
    });

    // Switch to ก้อปปี้ and change category inline on an already-approved unpaid row
    await user.click(screen.getByRole('button', { name: /ก้อปปี้.*2 รายการ/ }));
    await user.selectOptions(screen.getByLabelText('หมวดหมู่ ลวดอลูมิเนียม'), 'cat-food');
    await waitFor(() => {
      expect(updateReimbursementCategory).toHaveBeenCalledWith({
        id: 'reimb-led-led-01',
        categoryId: 'cat-food',
        ledgerEntryId: 'led-01',
      });
    });
  });
});
