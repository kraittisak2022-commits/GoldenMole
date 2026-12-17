import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FaCategory, FaLedgerEntry, FaReimbPayer, FaReimbursement } from '../types';
import ReimbursementsPage from './ReimbursementsPage';

const listReimbursements = vi.fn();
const listLedgerEntries = vi.fn();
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
const syncAccruedPayerReimbursements = vi.fn();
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

vi.mock('../data/ledger', () => ({
  listLedgerEntries: (...args: unknown[]) => listLedgerEntries(...args),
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
    syncAccruedPayerReimbursements: (...args: unknown[]) =>
      syncAccruedPayerReimbursements(...args),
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
  let ledgerDb: FaLedgerEntry[];
  let payersDb: FaReimbPayer[];
  let categoriesDb: FaCategory[];

  beforeEach(() => {
    categoriesDb = [
      { id: 'cat-oct-general', name: 'ค่าอุปกรณ์อื่นๆ', kind: 'expense', archived: false, sortOrder: 10 },
      { id: 'cat-food', name: 'ค่าอาหาร', kind: 'expense', archived: false, sortOrder: 20 },
    ];
    ledgerDb = [];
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
    listLedgerEntries.mockImplementation(async () => [...ledgerDb]);
    listCategories.mockImplementation(async () => [...categoriesDb]);
    listPayers.mockImplementation(async () => [...payersDb]);
    approveReimbursement.mockReset();
    approveReimbursementsBatch.mockReset();
    updateReimbursementCategory.mockReset();
    markReimbursementsRepaidBatch.mockReset();
    syncAccruedPayerReimbursements.mockReset();
    syncAccruedPayerReimbursements.mockImplementation(async (opts?: { reimbursements?: FaReimbursement[] }) => ({
      syncedCount: 0,
      createdLedgerEntries: [],
      updatedReimbursements: opts?.reimbursements ?? [],
    }));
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
    expect(bodyRows.map((tr) => tr.querySelector('td')?.textContent)).toEqual(['01/10/2569', '15/10/2569']);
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
        repaidDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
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
        repaidDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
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

  it('wraps the batch-approve modal table in an overflow-x-auto scroll container so category dropdowns never clip on mobile', async () => {
    const user = userEvent.setup();
    reimbDb = [
      {
        id: 'reimb-p1',
        date: '2026-12-01',
        payerId: 'payer-3',
        payerName: 'น้าปุ้ม',
        description: 'ข้อต่อ PE',
        quantity: 2,
        amount: 320,
        status: 'pending',
      },
      {
        id: 'reimb-p2',
        date: '2026-12-02',
        payerId: 'payer-3',
        payerName: 'น้าปุ้ม',
        description: 'น้ำมันดีเซล',
        quantity: 1,
        amount: 500,
        status: 'pending',
      },
    ];

    renderReimbursements();
    await user.click(await screen.findByRole('button', { name: /น้าปุ้ม.*2 รายการ/ }));
    await user.click(screen.getByRole('button', { name: /อนุมัติทั้งหมด \(2 รายการ/ }));

    const dialog = screen.getByRole('dialog', { name: 'อนุมัติการเบิกเงินทั้งหมด' });
    const table = within(dialog).getByRole('table');
    expect(table.parentElement?.className).toContain('overflow-x-auto');
  });

  it('combines payer claim links into clean cards without raw URLs, shows idle payers compactly, and supports copy + restore', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);

    payersDb = [
      { id: 'payer-1', name: 'ก้อปปี้', shareToken: 'tok-copy-123456', inactive: false },
      { id: 'payer-2', name: 'พี่เก๋', shareToken: 'tok-kae-654321', inactive: false },
      { id: 'payer-3', name: 'ตาเปลี่ยน', shareToken: 'tok-taplian-9999', inactive: false },
      { id: 'payer-4', name: 'แม่หลอด', shareToken: 'tok-maelod-8888', inactive: true },
    ];
    setPayerInactive.mockImplementation(async (id: string, inactive = true) => {
      payersDb = payersDb.map((p) => (p.id === id ? { ...p, inactive } : p));
    });

    renderReimbursements();
    await screen.findByRole('button', { name: /ก้อปปี้.*2 รายการ/ });

    // Raw full claim URLs should NOT be dumped as visible text clutter
    expect(screen.queryByText('https://example.com/claim/tok-copy-123456')).not.toBeInTheDocument();

    // Active claim card has integrated copy link button with instant copied state
    const copyGoppyBtn = screen.getByRole('button', { name: 'คัดลอกลิงก์ของ ก้อปปี้' });
    await user.click(copyGoppyBtn);
    expect(writeText).toHaveBeenCalledWith('https://example.com/claim/tok-copy-123456');
    expect(within(copyGoppyBtn).getByText('คัดลอกแล้ว')).toBeInTheDocument();

    // Idle active payer (ตาเปลี่ยน - 0 unpaid claims) still appears in compact link grid
    expect(screen.getByText('ตาเปลี่ยน')).toBeInTheDocument();
    const copyTaBtn = screen.getByRole('button', { name: 'คัดลอกลิงก์ของ ตาเปลี่ยน' });
    await user.click(copyTaBtn);
    expect(writeText).toHaveBeenCalledWith('https://example.com/claim/tok-taplian-9999');

    // Inactive payers are tucked behind a toggle and can be re-enabled
    const showInactiveBtn = screen.getByRole('button', { name: /รายชื่อที่ปิดใช้ \(1\)/ });
    await user.click(showInactiveBtn);
    await user.click(screen.getByRole('button', { name: 'เปิดใช้ลิงก์ของ แม่หลอด' }));
    await waitFor(() => {
      expect(setPayerInactive).toHaveBeenCalledWith('payer-4', false);
    });

    confirmSpy.mockRestore();
  });

  it('allows confirming bank transfer repayment in batch and single mode without attaching a slip', async () => {
    const user = userEvent.setup();
    markReimbursementsRepaidBatch.mockImplementation(
      async ({ ids, method }: { ids: string[]; method: 'cash' | 'transfer' | 'slip' }) => {
        const now = '2026-12-02T03:00:00.000Z';
        reimbDb = reimbDb.map((r) =>
          ids.includes(r.id)
            ? { ...r, repaidAt: now, repaymentProofUrl: method === 'transfer' ? 'transfer' : null }
            : r,
        );
        return reimbDb.filter((r) => ids.includes(r.id));
      },
    );

    renderReimbursements();
    await user.click(await screen.findByRole('button', { name: /ก้อปปี้.*2 รายการ/ }));

    await user.click(
      screen.getByRole('button', { name: /บันทึกจ่ายคืนทั้งหมด \(2 รายการ · 1,850 บาท\)/ }),
    );
    const modal = screen.getByRole('dialog', { name: 'บันทึกการจ่ายคืนทั้งหมด' });
    const repayDateInput = within(modal).getByLabelText('วันที่จ่ายคืน (บันทึกประวัติจ่ายคืนแยก)');
    await user.clear(repayDateInput);
    await user.type(repayDateInput, '2026-12-02');
    await user.click(within(modal).getByRole('button', { name: 'ยืนยันโอนจ่ายทั้งหมด' }));

    await waitFor(() => {
      expect(uploadReimbProof).not.toHaveBeenCalled();
      expect(markReimbursementsRepaidBatch).toHaveBeenCalledWith({
        ids: ['reimb-led-led-01', 'reimb-led-led-15'],
        method: 'transfer',
        repaidDate: '2026-12-02',
      });
    });

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'จ่ายคืนแล้ว (3)' })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('tab', { name: 'จ่ายคืนแล้ว (3)' }));
    await user.click(screen.getByRole('button', { name: /ก้อปปี้.*2 รายการ/ }));
    expect(screen.getAllByText('โอนจ่ายแล้ว')).toHaveLength(2);
    expect(screen.getAllByText('จ่ายคืน 02/12/2569')).toHaveLength(2);
  });

  it('allows editing category inline on already-repaid items in the repaid history tab and syncs to ledger', async () => {
    const user = userEvent.setup();
    updateReimbursementCategory.mockImplementation(
      async ({ id, categoryId }: { id: string; categoryId: string }) => {
        reimbDb = reimbDb.map((r) => (r.id === id ? { ...r, approvedCategoryId: categoryId } : r));
        return reimbDb.find((r) => r.id === id)!;
      },
    );

    renderReimbursements();
    await user.click(await screen.findByRole('tab', { name: 'จ่ายคืนแล้ว (1)' }));
    await user.click(screen.getByRole('button', { name: /พี่เก๋.*1 รายการ/ }));

    const select = screen.getByLabelText('หมวดหมู่ ซื้อน้ำดื่ม') as HTMLSelectElement;
    expect(select.value).toBe('cat-food');

    await user.selectOptions(select, 'cat-oct-general');
    await waitFor(() => {
      expect(updateReimbursementCategory).toHaveBeenCalledWith({
        id: 'reimb-paid-1',
        categoryId: 'cat-oct-general',
        ledgerEntryId: 'led-paid-1',
      });
    });
  });

  it('allows editing already-repaid cash items in the repaid tab to bank transfer while preserving their original repaid date', async () => {
    const user = userEvent.setup();
    reimbDb = [
      {
        id: 'reimb-maelod-1',
        date: '2026-12-01',
        payerId: 'payer-4',
        payerName: 'แม่หลอด',
        description: 'น้ำปะปา',
        quantity: 1,
        amount: 42,
        status: 'approved',
        approvedCategoryId: 'cat-oct-general',
        ledgerEntryId: 'led-maelod-1',
        repaidAt: '2026-12-01T07:16:07.359Z',
        repaymentProofUrl: 'cash',
      },
      {
        id: 'reimb-maelod-2',
        date: '2026-12-01',
        payerId: 'payer-4',
        payerName: 'แม่หลอด',
        description: 'ค่าทิ้งขยะ',
        quantity: 1,
        amount: 35,
        status: 'approved',
        approvedCategoryId: 'cat-oct-general',
        ledgerEntryId: 'led-maelod-2',
        repaidAt: '2026-12-01T07:16:10.766Z',
        repaymentProofUrl: 'cash',
      },
    ];
    markReimbursementRepaid.mockImplementation(
      async ({ id, method, repaidDate }: { id: string; method: 'cash' | 'transfer' | 'slip'; repaidDate?: string }) => {
        reimbDb = reimbDb.map((r) =>
          r.id === id
            ? {
                ...r,
                repaidAt: `${repaidDate || '2026-12-01'}T12:00:00+07:00`,
                repaymentProofUrl: method === 'transfer' ? 'transfer' : 'cash',
              }
            : r,
        );
        return reimbDb.find((r) => r.id === id)!;
      },
    );
    markReimbursementsRepaidBatch.mockImplementation(
      async ({ ids, method, repaidDate }: { ids: string[]; method: 'cash' | 'transfer' | 'slip'; repaidDate?: string }) => {
        reimbDb = reimbDb.map((r) =>
          ids.includes(r.id)
            ? {
                ...r,
                repaidAt: `${repaidDate || '2026-12-01'}T12:00:00+07:00`,
                repaymentProofUrl: method === 'transfer' ? 'transfer' : 'cash',
              }
            : r,
        );
        return reimbDb.filter((r) => ids.includes(r.id));
      },
    );

    renderReimbursements();
    await user.click(await screen.findByRole('tab', { name: 'จ่ายคืนแล้ว (2)' }));
    await user.click(screen.getByRole('button', { name: /แม่หลอด.*2 รายการ/ }));
    expect(screen.getAllByText('จ่ายเงินสดแล้ว')).toHaveLength(2);

    // Edit single row น้ำปะปา from cash -> transfer, pre-filled with 2026-12-01
    await user.click(screen.getByRole('button', { name: 'แก้ไขการจ่ายคืน น้ำปะปา' }));
    const singleModal = screen.getByRole('dialog', { name: 'แก้ไขการจ่ายคืน' });
    const dateInput = within(singleModal).getByLabelText('วันที่โอนจ่ายคืน (วันที่ลงบัญชี)') as HTMLInputElement;
    expect(dateInput.value).toBe('01/12/2569');
    await user.click(within(singleModal).getByRole('button', { name: 'ยืนยันโอนจ่าย' }));

    await waitFor(() => {
      expect(markReimbursementRepaid).toHaveBeenCalledWith({
        id: 'reimb-maelod-1',
        method: 'transfer',
        repaidDate: '2026-12-01',
      });
    });

    // Also supports batch edit on the group header
    await user.click(
      await screen.findByRole('button', { name: /แก้ไขการจ่ายคืนทั้งหมด \(2 รายการ · 77 บาท\)/ }),
    );
    const batchModal = screen.getByRole('dialog', { name: 'แก้ไขการจ่ายคืนทั้งหมด' });
    expect(
      (within(batchModal).getByLabelText('วันที่โอนจ่ายคืน (วันที่ลงบัญชี)') as HTMLInputElement).value,
    ).toBe('01/12/2569');
    await user.click(within(batchModal).getByRole('button', { name: 'ยืนยันโอนจ่ายทั้งหมด' }));

    await waitFor(() => {
      expect(markReimbursementsRepaidBatch).toHaveBeenCalledWith({
        ids: ['reimb-maelod-1', 'reimb-maelod-2'],
        method: 'transfer',
        repaidDate: '2026-12-01',
      });
    });
    await waitFor(() => {
      expect(screen.getAllByText('โอนจ่ายแล้ว')).toHaveLength(2);
    });
  });

  it('pre-selects categories chosen in บัญชีบริษัท on pending rows, approves with 1 click, and syncs edits back to บัญชีบริษัท', async () => {
    const user = userEvent.setup();
    categoriesDb = [
      ...categoriesDb,
      {
        id: 'cat-door-frame',
        name: 'ประตูครอบโต๊ะสั่น',
        kind: 'expense',
        archived: false,
        sortOrder: 30,
      },
    ];
    reimbDb = [
      {
        id: 'reimb-tw-1',
        date: '2026-11-03',
        payerId: 'payer-1',
        payerName: 'ก้อปปี้',
        description: 'เหล็กแผ่นลาย 2 มม. TMT (+/-)',
        quantity: 1,
        amount: 2257,
        status: 'pending',
        approvedCategoryId: 'cat-door-frame',
        ledgerEntryId: 'led-reimb-reimb-tw-1',
      },
      {
        id: 'reimb-tw-2',
        date: '2026-11-03',
        payerId: 'payer-1',
        payerName: 'ก้อปปี้',
        description: 'เหล็กแผ่นดำ 1.4 มม. มอก. (+/-)',
        quantity: 7,
        amount: 6685,
        status: 'pending',
        approvedCategoryId: null,
        ledgerEntryId: 'led-reimb-reimb-tw-2',
      },
    ];
    ledgerDb = [
      {
        id: 'led-reimb-reimb-tw-1',
        date: '2026-11-03',
        description: 'เหล็กแผ่นลาย 2 มม. TMT (+/-)',
        categoryId: 'cat-door-frame',
        entryType: 'expense',
        quantity: 1,
        amount: 2257,
        source: 'reimbursement',
        sourceId: 'reimb-tw-1',
      },
      {
        id: 'led-reimb-reimb-tw-2',
        date: '2026-11-03',
        description: 'เหล็กแผ่นดำ 1.4 มม. มอก. (+/-)',
        categoryId: 'cat-door-frame',
        entryType: 'expense',
        quantity: 7,
        amount: 6685,
        source: 'reimbursement',
        sourceId: 'reimb-tw-2',
      },
    ];

    updateReimbursementCategory.mockImplementation(
      async ({ id, categoryId }: { id: string; categoryId: string }) => {
        reimbDb = reimbDb.map((r) => (r.id === id ? { ...r, approvedCategoryId: categoryId } : r));
        return reimbDb.find((r) => r.id === id)!;
      },
    );
    approveReimbursement.mockImplementation(
      async ({ reimbursement, categoryId }: { reimbursement: FaReimbursement; categoryId: string }) => {
        reimbDb = reimbDb.map((r) =>
          r.id === reimbursement.id
            ? { ...r, status: 'approved', approvedCategoryId: categoryId }
            : r,
        );
        return reimbDb.find((r) => r.id === reimbursement.id)!;
      },
    );

    renderReimbursements();
    await user.click(await screen.findByRole('button', { name: /ก้อปปี้.*2 รายการ/ }));

    const select1 = screen.getByLabelText(
      'หมวดหมู่ เหล็กแผ่นลาย 2 มม. TMT (+/-)',
    ) as HTMLSelectElement;
    const select2 = screen.getByLabelText(
      'หมวดหมู่ เหล็กแผ่นดำ 1.4 มม. มอก. (+/-)',
    ) as HTMLSelectElement;

    // Both pending rows display ประตูครอบโต๊ะสั่น linked from บัญชีบริษัท
    expect(select1.value).toBe('cat-door-frame');
    expect(select2.value).toBe('cat-door-frame');

    // Clicking อนุมัติ on row 1 approves directly in 1 click without opening the modal
    const row1 = screen.getByText('เหล็กแผ่นลาย 2 มม. TMT (+/-)').closest('tr')!;
    await user.click(within(row1).getByRole('button', { name: 'อนุมัติ' }));
    await waitFor(() => {
      expect(approveReimbursement).toHaveBeenCalledWith(
        expect.objectContaining({
          reimbursement: expect.objectContaining({ id: 'reimb-tw-1' }),
          categoryId: 'cat-door-frame',
        }),
      );
    });

    // Changing pending row 2 category syncs back to บัญชีบริษัท immediately
    await user.selectOptions(select2, 'cat-oct-general');
    await waitFor(() => {
      expect(updateReimbursementCategory).toHaveBeenCalledWith({
        id: 'reimb-tw-2',
        categoryId: 'cat-oct-general',
        ledgerEntryId: 'led-reimb-reimb-tw-2',
      });
    });
  });

  it('opens printable A4 reimbursement sheet from header or per-person card, filters by status/payer/month, and calls window.print', async () => {
    const user = userEvent.setup();
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => undefined);

    try {
      renderReimbursements();
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /ก้อปปี้.*2 รายการ/ })).toBeInTheDocument();
      });

      // Open print preview from top header (defaults to active unpaid tab -> ก้อปปี้ 2 items = 1,850)
      await user.click(screen.getByRole('button', { name: /พิมพ์รายการสำรองจ่าย/ }));

      const sheet = screen.getByRole('article', { name: 'ใบสรุปรายการเบิกสำรองจ่าย' });
      expect(within(sheet).getByText('ลวดอลูมิเนียม')).toBeInTheDocument();
      expect(within(sheet).getByText('ค่าน็อตและสกรู')).toBeInTheDocument();
      expect(within(sheet).getAllByText('ค่าอุปกรณ์อื่นๆ').length).toBeGreaterThanOrEqual(2);
      expect(
        within(sheet).queryByRole('columnheader', { name: 'สถานะ / การจ่ายคืน' }),
      ).not.toBeInTheDocument();
      expect(within(sheet).queryByText(/อนุมัติแล้ว · ค้างจ่ายคืน/)).not.toBeInTheDocument();
      expect(within(sheet).queryByText(/เอกสารเบิกสำรองจ่าย \(FA-REIMB\)/)).not.toBeInTheDocument();
      expect(within(sheet).queryByText(/วันที่พิมพ์:/)).not.toBeInTheDocument();
      expect(within(sheet).queryByText(/ผู้จัดพิมพ์:/)).not.toBeInTheDocument();
      expect(within(sheet).queryByText(/งวดเดือน:/)).not.toBeInTheDocument();
      expect(
        document.querySelector('style[data-reimb-print-page-size="portrait"]')?.textContent,
      ).toContain('font-size: 14px');
      expect(within(sheet).queryByText('ผู้เบิก / ผู้รับเงินคืน')).not.toBeInTheDocument();
      expect(within(sheet).queryByText('ผู้ตรวจสอบ / อนุมัติ')).not.toBeInTheDocument();
      expect(within(sheet).queryByText('ผู้จ่ายเงิน')).not.toBeInTheDocument();
      expect(within(sheet).queryByText('ซื้อน้ำดื่ม')).not.toBeInTheDocument();
      expect(within(sheet).getAllByText('1,850').length).toBeGreaterThan(0);
      expect(sheet.querySelectorAll('[data-a4-page]').length).toBeGreaterThanOrEqual(1);

      // Switch status filter to ทั้งหมด -> includes both ก้อปปี้ (1,850) and พี่เก๋ (300) = 2,150
      await user.click(screen.getByRole('button', { name: /ทั้งหมด \(3\)/ }));
      expect(within(sheet).getByText('ซื้อน้ำดื่ม')).toBeInTheDocument();
      expect(within(sheet).getAllByText('2,150').length).toBeGreaterThan(0);

      // Filter by specific month (2026-10) keeps all 3 October items
      await user.selectOptions(screen.getByLabelText('เลือกเดือนที่ต้องการพิมพ์'), '2026-10');
      expect(within(sheet).getAllByText('2,150').length).toBeGreaterThan(0);

      // Filter by specific payer พี่เก๋
      await user.selectOptions(screen.getByLabelText('เลือกผู้สำรองจ่ายที่ต้องการพิมพ์'), 'payer-2');
      expect(within(sheet).getByText('ซื้อน้ำดื่ม')).toBeInTheDocument();
      expect(within(sheet).queryByText('ลวดอลูมิเนียม')).not.toBeInTheDocument();

      // Toggle orientation to A4 landscape and trigger window.print
      await user.click(screen.getByRole('button', { name: 'แนวนอน (A4)' }));
      expect(
        document.querySelector('style[data-reimb-print-page-size="landscape"]')?.textContent,
      ).toContain('size: A4 landscape');

      await user.click(screen.getByRole('button', { name: /สั่งพิมพ์ \/ บันทึก PDF/ }));
      expect(printSpy).toHaveBeenCalledTimes(1);

      // Return to management view and use quick per-person print button on จ่ายคืนแล้ว tab
      await user.click(screen.getByRole('button', { name: /กลับหน้าจัดการ/ }));
      expect(screen.queryByRole('article', { name: 'ใบสรุปรายการเบิกสำรองจ่าย' })).not.toBeInTheDocument();

      await user.click(screen.getByRole('tab', { name: 'จ่ายคืนแล้ว (1)' }));
      await user.click(screen.getByRole('button', { name: /พี่เก๋.*1 รายการ/ }));
      await user.click(screen.getByRole('button', { name: /พิมพ์รายการของ พี่เก๋/ }));

      const personSheet = screen.getByRole('article', { name: 'ใบสรุปรายการเบิกสำรองจ่าย' });
      expect(within(personSheet).getByText('ซื้อน้ำดื่ม')).toBeInTheDocument();
      expect(within(personSheet).queryByText('ลวดอลูมิเนียม')).not.toBeInTheDocument();
    } finally {
      printSpy.mockRestore();
    }
  });

  it('shows per-month summary breakdown on each payer card and inside the detail panel, filtering table, batch repay, and print by month', async () => {
    const user = userEvent.setup();
    reimbDb = [
      ...reimbDb,
      {
        id: 'reimb-nov-1',
        date: '2026-11-05',
        payerId: 'payer-1',
        payerName: 'ก้อปปี้',
        description: 'ค่าปูนซ่อมถนน พ.ย.',
        quantity: 3,
        amount: 4500,
        status: 'approved',
        approvedCategoryId: 'cat-oct-general',
        ledgerEntryId: 'led-nov-1',
        repaidAt: null,
        repaymentProofUrl: null,
      },
      {
        id: 'reimb-nov-2',
        date: '2026-11-18',
        payerId: 'payer-1',
        payerName: 'ก้อปปี้',
        description: 'ค่าน้ำมันเครื่อง พ.ย.',
        quantity: 1,
        amount: 1500,
        status: 'pending',
        approvedCategoryId: null,
        ledgerEntryId: null,
        repaidAt: null,
        repaymentProofUrl: null,
      },
      {
        id: 'reimb-dec-1',
        date: '2026-12-02',
        payerId: 'payer-1',
        payerName: 'ก้อปปี้',
        description: 'ค่าอะไหล่ ธ.ค.',
        quantity: 1,
        amount: 2200,
        status: 'approved',
        approvedCategoryId: 'cat-oct-general',
        ledgerEntryId: 'led-dec-1',
        repaidAt: null,
        repaymentProofUrl: null,
      },
    ];
    markReimbursementsRepaidBatch.mockResolvedValue(undefined);

    renderReimbursements();

    // Payer card displays grand total (5 items = 10,050) AND compact per-month breakdown pills right on the card
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /ก้อปปี้.*5 รายการ/ })).toBeInTheDocument();
    });
    const cardMonthStrip = screen.getByRole('group', { name: 'สรุปรายเดือนของ ก้อปปี้' });
    expect(within(cardMonthStrip).getByRole('button', { name: /ต\.ค\. 69.*1,850.*2/ })).toBeInTheDocument();
    expect(within(cardMonthStrip).getByRole('button', { name: /พ\.ย\. 69.*6,000.*2/ })).toBeInTheDocument();
    expect(within(cardMonthStrip).getByRole('button', { name: /ธ\.ค\. 69.*2,200.*1/ })).toBeInTheDocument();

    // Clicking พ.ย. 69 pill on the card opens detail panel pre-filtered to November
    await user.click(within(cardMonthStrip).getByRole('button', { name: /พ\.ย\. 69/ }));

    expect(screen.getByText('ค่าปูนซ่อมถนน พ.ย.')).toBeInTheDocument();
    expect(screen.getByText('ค่าน้ำมันเครื่อง พ.ย.')).toBeInTheDocument();
    expect(screen.queryByText('ลวดอลูมิเนียม')).not.toBeInTheDocument();
    expect(screen.queryByText('ค่าอะไหล่ ธ.ค.')).not.toBeInTheDocument();

    // Expanded detail panel shows full monthly summary cards with pending badge for พ.ย.
    const detailMonthGroup = screen.getByRole('group', { name: 'สรุปแยกแต่ละเดือนของ ก้อปปี้' });
    expect(within(detailMonthGroup).getByRole('button', { name: /ทุกเดือน.*5 รายการ.*10,050/ })).toBeInTheDocument();
    expect(within(detailMonthGroup).getByRole('button', { name: /ตุลาคม 2569.*2 รายการ.*1,850/ })).toBeInTheDocument();
    const novDetailBtn = within(detailMonthGroup).getByRole('button', {
      name: /พฤศจิกายน 2569.*2 รายการ.*6,000/,
    });
    expect(novDetailBtn).toHaveAttribute('aria-pressed', 'true');
    expect(novDetailBtn).toHaveTextContent('รออนุมัติ 1');

    // Batch repay button scopes ONLY to November's unpaid approved row (4,500), NOT all 4 unpaid approved rows
    await user.click(
      screen.getByRole('button', { name: /บันทึกจ่ายคืนทั้งหมด \(1 รายการ · 4,500 บาท\)/ }),
    );
    const repayDialog = screen.getByRole('dialog');
    await user.click(within(repayDialog).getByRole('button', { name: 'ยืนยันจ่ายเงินสดทั้งหมด' }));
    await waitFor(() => {
      expect(markReimbursementsRepaidBatch).toHaveBeenCalledWith(
        expect.objectContaining({
          ids: ['reimb-nov-1'],
          method: 'cash',
        }),
      );
    });

    // Clicking พิมพ์รายการของ ก้อปปี้ while filtered to November opens print panel pre-filtered to 2026-11
    await user.click(screen.getByRole('button', { name: /พิมพ์รายการของ ก้อปปี้/ }));
    expect(screen.getByLabelText('เลือกเดือนที่ต้องการพิมพ์')).toHaveValue('2026-11');
    const sheet = screen.getByRole('article', { name: 'ใบสรุปรายการเบิกสำรองจ่าย' });
    expect(within(sheet).getByText('ค่าปูนซ่อมถนน พ.ย.')).toBeInTheDocument();
    expect(within(sheet).queryByText('ลวดอลูมิเนียม')).not.toBeInTheDocument();

    // Close print view and switch back to ทุกเดือน -> all 5 items appear again
    await user.click(screen.getByRole('button', { name: /กลับหน้าจัดการ/ }));
    const reopenedDetailGroup = screen.getByRole('group', { name: 'สรุปแยกแต่ละเดือนของ ก้อปปี้' });
    await user.click(within(reopenedDetailGroup).getByRole('button', { name: /ทุกเดือน/ }));
    expect(screen.getByText('ลวดอลูมิเนียม')).toBeInTheDocument();
    expect(screen.getByText('ค่าปูนซ่อมถนน พ.ย.')).toBeInTheDocument();
    expect(screen.getByText('ค่าอะไหล่ ธ.ค.')).toBeInTheDocument();
  });
});
