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
      expect(screen.getByText('ลวดอลูมิเนียม')).toBeInTheDocument();
    });

    // Unpaid tab shows ก้อปปี้'s 2 items sorted ascending by date (1/10/69 then 15/10/69) with category name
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

    // Unpaid tab is now empty and repaid tab shows all 3 items
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'ยังไม่จ่ายคืน (0)' })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'จ่ายคืนแล้ว (3)' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('tab', { name: 'จ่ายคืนแล้ว (3)' }));
    expect(screen.getByText('ลวดอลูมิเนียม')).toBeInTheDocument();
    expect(screen.getByText('ค่าน็อตและสกรู')).toBeInTheDocument();
    expect(screen.getByText('ซื้อน้ำดื่ม')).toBeInTheDocument();
    expect(screen.getAllByText('จ่ายเงินสดแล้ว')).toHaveLength(2);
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
    await waitFor(() => {
      expect(screen.getByText('ลวดอลูมิเนียม')).toBeInTheDocument();
    });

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
});
