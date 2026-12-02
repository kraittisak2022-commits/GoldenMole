import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FaCategory, FaLedgerEntry, FaReimbPayer, FaReimbursement } from '../types';
import ProjectsPage from './ProjectsPage';

const listCategories = vi.fn();
const saveCategory = vi.fn();
const updateCategory = vi.fn();
const listLedgerEntries = vi.fn();
const saveLedgerEntry = vi.fn();
const updateLedgerEntryPaidBy = vi.fn();
const listReimbursements = vi.fn();
const syncLedgerEntryToReimbursement = vi.fn();
const listPayers = vi.fn();

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    status: 'authenticated',
    user: { id: 'adm-1', username: 'boss', displayName: 'Boss', role: 'SuperAdmin' },
    signIn: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock('../data/categories', async () => {
  const actual = await vi.importActual<typeof import('../data/categories')>('../data/categories');
  return {
    ...actual,
    listCategories: (...args: unknown[]) => listCategories(...args),
    saveCategory: (...args: unknown[]) => saveCategory(...args),
    updateCategory: (...args: unknown[]) => updateCategory(...args),
  };
});

vi.mock('../data/ledger', () => ({
  listLedgerEntries: (...args: unknown[]) => listLedgerEntries(...args),
  saveLedgerEntry: (...args: unknown[]) => saveLedgerEntry(...args),
  updateLedgerEntryPaidBy: (...args: unknown[]) => updateLedgerEntryPaidBy(...args),
}));

vi.mock('../data/reimbursements', () => ({
  listReimbursements: (...args: unknown[]) => listReimbursements(...args),
  syncLedgerEntryToReimbursement: (...args: unknown[]) => syncLedgerEntryToReimbursement(...args),
}));

vi.mock('../data/payers', () => ({
  listPayers: (...args: unknown[]) => listPayers(...args),
}));

function renderProjects(initialEntry = '/projects') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <ProjectsPage />
    </MemoryRouter>,
  );
}

describe('ProjectsPage', () => {
  let categoriesDb: FaCategory[];
  let ledgerDb: FaLedgerEntry[];
  let reimbDb: FaReimbursement[];
  let payersDb: FaReimbPayer[];

  beforeEach(() => {
    categoriesDb = [
      { id: 'cat-ban-pkang', name: 'บ้านพี่กั้ง', kind: 'expense', archived: false, sortOrder: 190 },
      { id: 'cat-tansa', name: 'โครงการต้นสา', kind: 'expense', archived: false, sortOrder: 260 },
      { id: 'cat-mae-suk', name: 'แม่สุข', kind: 'expense', archived: false, sortOrder: 200 },
      { id: 'cat-dev', name: 'พัฒนาพื้นที่', kind: 'expense', archived: false, sortOrder: 280 },
      { id: 'cat-fuel', name: 'น้ำมัน', kind: 'expense', archived: false, sortOrder: 180 },
    ];
    ledgerDb = [
      {
        id: 'led-1',
        date: '2026-10-29',
        description: 'ตู้ไฟชั่วคราว NANO 3P',
        categoryId: 'cat-ban-pkang',
        entryType: 'expense',
        quantity: 1,
        amount: 7500,
        paidBy: 'A',
        source: 'manual',
      },
      {
        id: 'led-2',
        date: '2026-10-30',
        description: 'สายไฟ VCT 2x4',
        categoryId: 'cat-ban-pkang',
        entryType: 'expense',
        quantity: 1,
        amount: 5200,
        paidBy: 'B',
        source: 'manual',
      },
      {
        id: 'led-3',
        date: '2026-10-17',
        description: 'รดน้ำต้นไม้',
        categoryId: 'cat-mae-suk',
        entryType: 'expense',
        quantity: 1,
        amount: 600,
        paidBy: 'A',
        source: 'manual',
      },
      {
        id: 'led-4',
        date: '2026-12-02',
        description: 'ค่าจ้างพ่อรดน้ำ',
        categoryId: 'cat-mae-suk',
        entryType: 'expense',
        quantity: 1,
        amount: 300,
        paidBy: 'A',
        source: 'manual',
      },
      {
        id: 'led-dev-1',
        date: '2026-12-01',
        description: 'ทุ่น 7 นิ้ว',
        categoryId: 'cat-dev',
        entryType: 'expense',
        quantity: 1,
        amount: 2497,
        paidBy: 'A',
        source: 'manual',
      },
    ];
    reimbDb = [
      {
        id: 'reimb-tansa-1',
        date: '2026-11-23',
        payerName: 'น้าปุ้ม',
        description: 'ค่าตัดหญ้าแปลงทดลองฉำฉา',
        quantity: 4,
        amount: 2400,
        status: 'approved',
        approvedCategoryId: 'cat-tansa',
        ledgerEntryId: null,
      },
    ];
    payersDb = [{ id: 'payer-1', name: 'ก้อปปี้', shareToken: 'tok-1', inactive: false }];

    listCategories.mockImplementation(async () => [...categoriesDb]);
    listLedgerEntries.mockImplementation(async () => [...ledgerDb]);
    listReimbursements.mockImplementation(async () => [...reimbDb]);
    listPayers.mockImplementation(async () => [...payersDb]);

    saveCategory.mockImplementation(
      async (input: { name: string; kind: FaCategory['kind']; sortOrder?: number }) => {
        const created: FaCategory = {
          id: `cat-${Date.now()}`,
          name: input.name.trim(),
          kind: input.kind,
          archived: false,
          sortOrder: input.sortOrder ?? 1100,
        };
        categoriesDb = [...categoriesDb, created];
        return created;
      },
    );
    updateCategory.mockImplementation(
      async (id: string, patch: { name: string; kind: FaCategory['kind']; sortOrder?: number }) => {
        categoriesDb = categoriesDb.map((c) =>
          c.id === id
            ? {
                ...c,
                name: patch.name,
                kind: patch.kind,
                sortOrder: patch.sortOrder !== undefined ? patch.sortOrder : c.sortOrder,
              }
            : c,
        );
        return categoriesDb.find((c) => c.id === id)!;
      },
    );
    saveLedgerEntry.mockImplementation(async (input: Partial<FaLedgerEntry>) => {
      const saved: FaLedgerEntry = {
        id: 'led-new-1',
        date: input.date || '2026-12-02',
        description: input.description || '',
        categoryId: input.categoryId || 'cat-tansa',
        entryType: input.entryType || 'expense',
        quantity: input.quantity ?? 1,
        amount: input.amount ?? 0,
        paidBy: input.paidBy ?? null,
        source: 'manual',
      };
      ledgerDb = [...ledgerDb, saved];
      return saved;
    });
    syncLedgerEntryToReimbursement.mockResolvedValue(undefined);
  });

  it('displays cumulative total spent per project, opens itemized breakdown with monthly timeline, and excludes general expenses', async () => {
    const user = userEvent.setup();
    renderProjects();

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'ดูรายละเอียดโครงการ บ้านพี่กั้ง' }),
      ).toBeInTheDocument();
    });

    // Portfolio grand total = 12,700 (บ้านพี่กั้ง) + 2,400 (โครงการต้นสา) + 900 (แม่สุข) = 16,000
    expect(screen.getByLabelText('ยอดรวมใช้จ่ายทุกโครงการ')).toHaveTextContent('16,000');
    expect(screen.queryByText('น้ำมัน')).not.toBeInTheDocument();

    // Click แม่สุข card to inspect multi-month items (Oct + Dec = 900)
    await user.click(screen.getByRole('button', { name: 'ดูรายละเอียดโครงการ แม่สุข' }));
    expect(screen.getByText('รดน้ำต้นไม้')).toBeInTheDocument();
    expect(screen.getByText('ค่าจ้างพ่อรดน้ำ')).toBeInTheDocument();
  });

  it('lets user create a new project and pull an existing category (เช่น พัฒนาพื้นที่) into the Projects menu', async () => {
    const user = userEvent.setup();
    renderProjects();

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'ดูรายละเอียดโครงการ บ้านพี่กั้ง' }),
      ).toBeInTheDocument();
    });

    // Pull existing category "พัฒนาพื้นที่" (2,497 Baht) into Projects
    await user.click(screen.getByRole('button', { name: 'จัดการรายชื่อโครงการ' }));
    const manageDialog = screen.getByRole('dialog', { name: 'จัดการรายชื่อโครงการ' });
    await user.click(within(manageDialog).getByLabelText('นับหมวด พัฒนาพื้นที่ เป็นโครงการ'));
    await waitFor(() => {
      expect(updateCategory).toHaveBeenCalled();
    });
    await user.click(within(manageDialog).getByRole('button', { name: 'เสร็จสิ้น' }));

    // Grand total now includes พัฒนาพื้นที่ (16,000 + 2,497 = 18,497)
    await waitFor(() => {
      expect(screen.getByLabelText('ยอดรวมใช้จ่ายทุกโครงการ')).toHaveTextContent('18,497');
    });

    // Create a brand-new project
    await user.click(screen.getByRole('button', { name: 'สร้างโครงการใหม่' }));
    const createDialog = screen.getByRole('dialog', { name: 'สร้างโครงการใหม่' });
    await user.type(within(createDialog).getByLabelText('ชื่อโครงการ'), 'โครงการสวนลำไย');
    await user.click(within(createDialog).getByRole('button', { name: 'บันทึกโครงการ' }));

    await waitFor(() => {
      expect(screen.getByText('โครงการสวนลำไย')).toBeInTheDocument();
    });
  });
});
