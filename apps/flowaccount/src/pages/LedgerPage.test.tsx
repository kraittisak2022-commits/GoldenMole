import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FaCategory, FaLedgerEntry, FaReimbPayer, FaReimbursement } from '../types';
import type { HiddenCategoriesByMonth } from '../lib/monthCategories';
import LedgerPage from './LedgerPage';

const listLedgerEntries = vi.fn();
const saveLedgerEntry = vi.fn();
const deleteLedgerEntry = vi.fn();
const updateLedgerEntryPaidBy = vi.fn();
const updateLedgerEntrySourceId = vi.fn();
const listPayrollLedgerEntries = vi.fn();
const updatePayrollLedgerPaidBy = vi.fn();
const listExcavatorLedgerEntries = vi.fn();
const updateExcavatorLedgerPaidBy = vi.fn();
const listMonthHiddenCategories = vi.fn();
const hideCategoryForMonth = vi.fn();
const restoreCategoryForMonth = vi.fn();
const listPayers = vi.fn();
const listReimbursements = vi.fn();
const syncLedgerEntryToReimbursement = vi.fn();
const detachOrDeleteLinkedReimbursement = vi.fn();
const listCategories = vi.fn();
const saveCategory = vi.fn();
const updateCategory = vi.fn();
const deleteCategory = vi.fn();
const restoreCategory = vi.fn();

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    status: 'authenticated',
    user: { username: 'boss', displayName: 'Boss', role: 'SuperAdmin' },
    signIn: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock('../data/ledger', () => ({
  listLedgerEntries: (...args: unknown[]) => listLedgerEntries(...args),
  saveLedgerEntry: (...args: unknown[]) => saveLedgerEntry(...args),
  deleteLedgerEntry: (...args: unknown[]) => deleteLedgerEntry(...args),
  updateLedgerEntryPaidBy: (...args: unknown[]) => updateLedgerEntryPaidBy(...args),
  updateLedgerEntrySourceId: (...args: unknown[]) => updateLedgerEntrySourceId(...args),
}));

vi.mock('../data/payrollLedger', () => ({
  listPayrollLedgerEntries: (...args: unknown[]) => listPayrollLedgerEntries(...args),
  updatePayrollLedgerPaidBy: (...args: unknown[]) => updatePayrollLedgerPaidBy(...args),
}));

vi.mock('../data/excavatorLedger', () => ({
  listExcavatorLedgerEntries: (...args: unknown[]) => listExcavatorLedgerEntries(...args),
  updateExcavatorLedgerPaidBy: (...args: unknown[]) => updateExcavatorLedgerPaidBy(...args),
}));

vi.mock('../data/monthHiddenCategories', () => ({
  listMonthHiddenCategories: (...args: unknown[]) => listMonthHiddenCategories(...args),
  hideCategoryForMonth: (...args: unknown[]) => hideCategoryForMonth(...args),
  restoreCategoryForMonth: (...args: unknown[]) => restoreCategoryForMonth(...args),
}));

vi.mock('../data/payers', () => ({
  listPayers: (...args: unknown[]) => listPayers(...args),
}));

vi.mock('../data/reimbursements', () => ({
  listReimbursements: (...args: unknown[]) => listReimbursements(...args),
  syncLedgerEntryToReimbursement: (...args: unknown[]) => syncLedgerEntryToReimbursement(...args),
  detachOrDeleteLinkedReimbursement: (...args: unknown[]) =>
    detachOrDeleteLinkedReimbursement(...args),
}));

vi.mock('../data/categories', async () => {
  const actual = await vi.importActual<typeof import('../data/categories')>('../data/categories');
  return {
    ...actual,
    listCategories: (...args: unknown[]) => listCategories(...args),
    saveCategory: (...args: unknown[]) => saveCategory(...args),
    updateCategory: (...args: unknown[]) => updateCategory(...args),
    deleteCategory: (...args: unknown[]) => deleteCategory(...args),
    restoreCategory: (...args: unknown[]) => restoreCategory(...args),
  };
});

function renderLedger(initialEntry = '/ledger?month=2026-08') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <LedgerPage />
    </MemoryRouter>,
  );
}

describe('LedgerPage category management', () => {
  let categoriesDb: FaCategory[];
  let entriesDb: FaLedgerEntry[];
  let payrollDb: FaLedgerEntry[];
  let excavatorDb: FaLedgerEntry[];
  let hiddenByMonthDb: HiddenCategoriesByMonth;
  let payersDb: FaReimbPayer[];
  let reimbursementsDb: FaReimbursement[];

  beforeEach(() => {
    categoriesDb = [
      { id: 'cat-fuel', name: 'น้ำมันรถ', kind: 'expense', archived: false, sortOrder: 10 },
      { id: 'cat-supplies', name: 'ของใช้ทั่วไป', kind: 'expense', archived: false, sortOrder: 20 },
      { id: 'cat-salary', name: 'เงินเดือน', kind: 'expense', archived: false, sortOrder: 40 },
      { id: 'cat-income', name: 'รายรับงาน', kind: 'income', archived: false, sortOrder: 30 },
    ];
    entriesDb = [
      {
        id: 'led-1',
        date: '2026-08-05',
        description: 'เติมน้ำมัน',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 1,
        amount: 1200,
        source: 'manual',
      },
    ];
    payrollDb = [];
    excavatorDb = [];
    hiddenByMonthDb = {};
    payersDb = [
      { id: 'payer-1', name: 'ก้อปปี้', shareToken: 'tok-1', inactive: false },
      { id: 'payer-2', name: 'พี่เก๋', shareToken: 'tok-2', inactive: false },
    ];
    reimbursementsDb = [];

    listLedgerEntries.mockImplementation(async () => entriesDb);
    listPayrollLedgerEntries.mockImplementation(async () => payrollDb);
    listExcavatorLedgerEntries.mockImplementation(async () => excavatorDb);
    updateLedgerEntryPaidBy.mockReset();
    updateLedgerEntrySourceId.mockReset();
    updatePayrollLedgerPaidBy.mockReset();
    updateExcavatorLedgerPaidBy.mockReset();
    listMonthHiddenCategories.mockImplementation(async () => ({ ...hiddenByMonthDb }));
    listPayers.mockImplementation(async () => [...payersDb]);
    listReimbursements.mockImplementation(async () => [...reimbursementsDb]);
    syncLedgerEntryToReimbursement.mockReset();
    syncLedgerEntryToReimbursement.mockResolvedValue(null);
    detachOrDeleteLinkedReimbursement.mockReset();
    detachOrDeleteLinkedReimbursement.mockResolvedValue(undefined);
    hideCategoryForMonth.mockReset();
    hideCategoryForMonth.mockImplementation(async (mKey: string, catId: string) => {
      const cur = new Set(hiddenByMonthDb[mKey] || []);
      cur.add(catId);
      hiddenByMonthDb = { ...hiddenByMonthDb, [mKey]: [...cur] };
    });
    restoreCategoryForMonth.mockReset();
    restoreCategoryForMonth.mockImplementation(async (mKey: string, catId: string) => {
      const next = (hiddenByMonthDb[mKey] || []).filter((id) => id !== catId);
      const copy = { ...hiddenByMonthDb };
      if (next.length) copy[mKey] = next;
      else delete copy[mKey];
      hiddenByMonthDb = copy;
    });
    deleteCategory.mockReset();
    listCategories.mockImplementation(async (opts?: { includeArchived?: boolean }) =>
      opts?.includeArchived ? [...categoriesDb] : categoriesDb.filter((c) => !c.archived),
    );
    saveCategory.mockImplementation(async (input: { name: string; kind: FaCategory['kind']; sortOrder?: number }) => {
      const created: FaCategory = {
        id: 'cat-new',
        name: input.name.trim(),
        kind: input.kind,
        archived: false,
        sortOrder: input.sortOrder ?? 100,
      };
      categoriesDb = [...categoriesDb, created];
      return created;
    });
    updateCategory.mockImplementation(async (id: string, input: { name: string; kind: FaCategory['kind'] }) => {
      categoriesDb = categoriesDb.map((c) =>
        c.id === id ? { ...c, name: input.name.trim(), kind: input.kind } : c,
      );
      return categoriesDb.find((c) => c.id === id)!;
    });
    deleteCategory.mockImplementation(async (id: string) => {
      const hasEntries = entriesDb.some((e) => e.categoryId === id);
      if (hasEntries) {
        categoriesDb = categoriesDb.map((c) => (c.id === id ? { ...c, archived: true } : c));
        return 'archived';
      }
      categoriesDb = categoriesDb.filter((c) => c.id !== id);
      return 'deleted';
    });
    restoreCategory.mockImplementation(async (id: string) => {
      categoriesDb = categoriesDb.map((c) => (c.id === id ? { ...c, archived: false } : c));
    });
  });

  it('adds, edits, and hides/restores categories per month without affecting other months', async () => {
    const user = userEvent.setup();

    renderLedger();
    await waitFor(() => {
      expect(screen.getByText('เติมน้ำมัน')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'จัดการหมวดหมู่' }));
    const dialog = screen.getByRole('dialog', { name: /จัดการหมวดหมู่ · สิงหาคม 2569/ });

    // Add a new category (available across months)
    await user.type(within(dialog).getByLabelText('ชื่อหมวดใหม่'), 'ค่าวัสดุก่อสร้าง');
    await user.click(within(dialog).getByRole('button', { name: 'เพิ่มหมวด' }));

    await waitFor(() => {
      expect(within(dialog).getByText('ค่าวัสดุก่อสร้าง')).toBeInTheDocument();
    });

    // Edit the existing category "น้ำมันรถ" -> "ค่าน้ำมันเชื้อเพลิง"
    await user.click(within(dialog).getByRole('button', { name: 'แก้ไขหมวด น้ำมันรถ' }));
    const editInput = within(dialog).getByLabelText('แก้ไขชื่อหมวดหมู่');
    await user.clear(editInput);
    await user.type(editInput, 'ค่าน้ำมันเชื้อเพลิง');
    await user.click(within(dialog).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => {
      expect(within(dialog).getByText('ค่าน้ำมันเชื้อเพลิง')).toBeInTheDocument();
    });

    // Remove irrelevant category "ของใช้ทั่วไป" from August 2026 ONLY (no global delete)
    await user.click(within(dialog).getByRole('button', { name: 'เอาหมวด ของใช้ทั่วไป ออกจากเดือนนี้' }));
    await waitFor(() => {
      expect(hideCategoryForMonth).toHaveBeenCalledWith('2026-08', 'cat-supplies', {
        categoryName: 'ของใช้ทั่วไป',
        createdBy: 'boss',
      });
    });
    expect(deleteCategory).not.toHaveBeenCalled();

    // Close modal and verify updated dropdown for August 2026
    await user.click(within(dialog).getByRole('button', { name: 'ปิด' }));
    const filterSelect = screen.getByLabelText('เลือกหมวดหมู่เพื่อกรองตาราง');
    expect(within(filterSelect).getByRole('option', { name: 'ค่าวัสดุก่อสร้าง' })).toBeInTheDocument();
    expect(within(filterSelect).getByRole('option', { name: 'ค่าน้ำมันเชื้อเพลิง' })).toBeInTheDocument();
    expect(within(filterSelect).queryByRole('option', { name: 'ของใช้ทั่วไป' })).not.toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'ค่าน้ำมันเชื้อเพลิง' })).toBeInTheDocument();

    // Switch to September 2026 -> "ของใช้ทั่วไป" is STILL available in other months!
    await user.click(screen.getByRole('button', { name: 'เดือนถัดไป' }));
    expect(within(filterSelect).getByRole('option', { name: 'ของใช้ทั่วไป' })).toBeInTheDocument();
    expect(within(filterSelect).getByRole('option', { name: 'ค่าวัสดุก่อสร้าง' })).toBeInTheDocument();

    // Go back to August and restore "ของใช้ทั่วไป"
    await user.click(screen.getByRole('button', { name: 'เดือนก่อนหน้า' }));
    await user.click(screen.getByRole('button', { name: 'จัดการหมวดหมู่' }));
    const reopenedDialog = screen.getByRole('dialog', { name: /จัดการหมวดหมู่ · สิงหาคม 2569/ });
    await user.click(
      within(reopenedDialog).getByRole('button', { name: 'นำหมวด ของใช้ทั่วไป กลับมาใช้ในเดือนนี้' }),
    );
    await waitFor(() => {
      expect(restoreCategoryForMonth).toHaveBeenCalledWith('2026-08', 'cat-supplies');
    });
    await user.click(within(reopenedDialog).getByRole('button', { name: 'ปิด' }));
    expect(within(filterSelect).getByRole('option', { name: 'ของใช้ทั่วไป' })).toBeInTheDocument();
  });

  it('clears the active category filter when hidden for the current month and keeps existing row names readable', async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);

    renderLedger('/ledger?month=2026-08&category=cat-fuel');
    await waitFor(() => {
      expect(screen.getByText('เติมน้ำมัน')).toBeInTheDocument();
    });

    const filterSelect = screen.getByLabelText('เลือกหมวดหมู่เพื่อกรองตาราง');
    expect(filterSelect).toHaveValue('cat-fuel');

    await user.click(screen.getByRole('button', { name: 'จัดการหมวดหมู่' }));
    const dialog = screen.getByRole('dialog', { name: /จัดการหมวดหมู่ · สิงหาคม 2569/ });
    await user.click(within(dialog).getByRole('button', { name: 'เอาหมวด น้ำมันรถ ออกจากเดือนนี้' }));
    await waitFor(() => {
      expect(hideCategoryForMonth).toHaveBeenCalledWith('2026-08', 'cat-fuel', {
        categoryName: 'น้ำมันรถ',
        createdBy: 'boss',
      });
    });
    await user.click(within(dialog).getByRole('button', { name: 'ปิด' }));

    expect(filterSelect).toHaveValue('');
    // Ledger row still shows the Thai category name instead of raw "cat-fuel"
    expect(screen.getByRole('cell', { name: 'น้ำมันรถ' })).toBeInTheDocument();

    confirmSpy.mockRestore();
  });

  it('lets user manage categories from inside the add-entry modal and returns with the new category selected', async () => {
    const user = userEvent.setup();

    renderLedger();
    await waitFor(() => {
      expect(screen.getByText('เติมน้ำมัน')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'เพิ่มรายการ' }));
    const entryDialog = screen.getByRole('dialog', { name: 'เพิ่มรายการ' });
    await user.type(within(entryDialog).getByLabelText('รายการ'), 'ซื้อปูนซีเมนต์');

    await user.click(within(entryDialog).getByRole('button', { name: 'จัดการหมวดหมู่' }));
    const catDialog = screen.getByRole('dialog', { name: /จัดการหมวดหมู่ · สิงหาคม 2569/ });
    await user.type(within(catDialog).getByLabelText('ชื่อหมวดใหม่'), 'วัสดุก่อสร้าง');
    await user.click(within(catDialog).getByRole('button', { name: 'เพิ่มหมวด' }));

    await waitFor(() => {
      expect(within(catDialog).getByText('วัสดุก่อสร้าง')).toBeInTheDocument();
    });
    await user.click(within(catDialog).getByRole('button', { name: 'ปิด' }));

    const reopenedEntryDialog = screen.getByRole('dialog', { name: 'เพิ่มรายการ' });
    expect(within(reopenedEntryDialog).getByLabelText('รายการ')).toHaveValue('ซื้อปูนซีเมนต์');
    expect(within(reopenedEntryDialog).getByLabelText('หมวดหมู่')).toHaveValue('cat-new');
  });

  it('pulls payroll entries into the เงินเดือน category as read-only rows with link to PayrollPage and includes them in totals', async () => {
    const user = userEvent.setup();
    payrollDb = [
      {
        id: 'payroll-live-2026-08-monthly',
        date: '2026-08-31',
        description: 'เงินเดือนพนักงานประจำรายเดือน · 2 คน',
        categoryId: 'cat-salary',
        entryType: 'expense',
        quantity: 2,
        amount: 50000,
        paidBy: null,
        source: 'payroll',
        sourceId: 'payroll-live:2026-08:monthly',
      },
      {
        id: 'payroll-live-2026-08-1-15',
        date: '2026-08-15',
        description: 'ค่าแรงคนงานรายวัน งวดที่ 1 (1–15) · 5 คน (60 วัน)',
        categoryId: 'cat-salary',
        entryType: 'expense',
        quantity: 5,
        amount: 30000,
        paidBy: null,
        source: 'payroll',
        sourceId: 'payroll-live:2026-08:1-15',
      },
    ];

    renderLedger('/ledger?month=2026-08');
    await waitFor(() => {
      expect(screen.getByText('เงินเดือนพนักงานประจำรายเดือน · 2 คน')).toBeInTheDocument();
    });
    expect(screen.getByText('ค่าแรงคนงานรายวัน งวดที่ 1 (1–15) · 5 คน (60 วัน)')).toBeInTheDocument();

    // Total expense = 1,200 (fuel) + 50,000 + 30,000 = 81,200; 3 rows
    expect(screen.getByText('3 รายการ')).toBeInTheDocument();
    expect(screen.getByLabelText('ยอดรายจ่าย')).toHaveTextContent('81,200');

    // Payroll rows link to /payroll?month=2026-08 and have no edit/delete button
    const payrollLinks = screen.getAllByRole('link', { name: 'หน้าเงินเดือน →' });
    expect(payrollLinks).toHaveLength(2);
    expect(payrollLinks[0]).toHaveAttribute('href', '/payroll?month=2026-08');

    const monthlyRow = screen.getByText('เงินเดือนพนักงานประจำรายเดือน · 2 คน').closest('tr')!;
    expect(within(monthlyRow).queryByRole('button', { name: 'แก้ไข' })).not.toBeInTheDocument();
    expect(within(monthlyRow).queryByRole('button', { name: 'ลบ' })).not.toBeInTheDocument();

    // Filtering by category เงินเดือน shows only payroll rows and sums 80,000
    const filterSelect = screen.getByLabelText('เลือกหมวดหมู่เพื่อกรองตาราง');
    await user.selectOptions(filterSelect, 'cat-salary');
    expect(screen.queryByText('เติมน้ำมัน')).not.toBeInTheDocument();
    expect(screen.getByText('2 รายการ')).toBeInTheDocument();
    expect(screen.getByLabelText('ยอดรายจ่าย')).toHaveTextContent('80,000');
  });

  it('groups income categories on top in filter dropdown and sorts options Thai ก–ฮ', async () => {
    categoriesDb = [
      { id: 'cat-parts', name: 'อะไหล่รถแมคโค', kind: 'expense', archived: false, sortOrder: 1 },
      { id: 'cat-salary', name: 'เงินเดือน', kind: 'expense', archived: false, sortOrder: 2 },
      { id: 'cat-inc-b', name: 'รายรับจากบัญชีบริษัท', kind: 'income', archived: false, sortOrder: 3 },
      { id: 'cat-ship', name: 'ค่าขนส่ง', kind: 'expense', archived: false, sortOrder: 4 },
      { id: 'cat-inc-a', name: 'รายรับจากการขาย', kind: 'income', archived: false, sortOrder: 5 },
    ];

    renderLedger('/ledger?month=2026-08');
    await waitFor(() => {
      expect(screen.getByText('เติมน้ำมัน')).toBeInTheDocument();
    });

    const filterSelect = screen.getByLabelText('เลือกหมวดหมู่เพื่อกรองตาราง');
    const optgroups = Array.from(filterSelect.querySelectorAll('optgroup'));
    expect(optgroups.map((g) => g.label)).toEqual(['── รายรับ ──', '── รายจ่าย ──']);

    const incomeLabels = Array.from(optgroups[0].querySelectorAll('option')).map((o) => o.textContent);
    expect(incomeLabels).toEqual(['รายรับจากการขาย', 'รายรับจากบัญชีบริษัท']);

    const expenseLabels = Array.from(optgroups[1].querySelectorAll('option')).map((o) => o.textContent);
    expect(expenseLabels).toEqual(['ค่าขนส่ง', 'เงินเดือน', 'อะไหล่รถแมคโค']);
  });

  it('duplicates a manual row into a new entry without overwriting the original', async () => {
    const user = userEvent.setup();
    saveLedgerEntry.mockReset();
    saveLedgerEntry.mockImplementation(async (input: Omit<FaLedgerEntry, 'id'> & { id?: string }) => {
      const saved: FaLedgerEntry = {
        id: input.id || 'led-dup-1',
        date: input.date,
        description: input.description,
        categoryId: input.categoryId,
        entryType: input.entryType,
        quantity: input.quantity ?? 1,
        amount: input.amount,
        paidBy: input.paidBy ?? null,
        source: input.source ?? 'manual',
      };
      entriesDb = [saved, ...entriesDb];
      return saved;
    });

    renderLedger('/ledger?month=2026-08');
    await waitFor(() => {
      expect(screen.getByText('เติมน้ำมัน')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'คัดลอกรายการ เติมน้ำมัน' }));
    const dialog = screen.getByRole('dialog', { name: 'คัดลอกเป็นรายการใหม่' });

    expect(within(dialog).getByLabelText('วันที่')).toHaveValue('2026-08-05');
    expect(within(dialog).getByLabelText('รายการ')).toHaveValue('เติมน้ำมัน');
    expect(within(dialog).getByLabelText('หมวดหมู่')).toHaveValue('cat-fuel');

    await user.click(within(dialog).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => {
      expect(saveLedgerEntry).toHaveBeenCalledWith(
        expect.objectContaining({
          id: undefined,
          date: '2026-08-05',
          description: 'เติมน้ำมัน',
          categoryId: 'cat-fuel',
          entryType: 'expense',
          quantity: 1,
          amount: 1200,
          source: 'manual',
        }),
      );
    });
  });

  it('copies filtered ledger rows to clipboard in LINE text and Excel TSV formats', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    renderLedger('/ledger?month=2026-08');
    await waitFor(() => {
      expect(screen.getByText('เติมน้ำมัน')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'คัดลอกรายการ' }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
    expect(writeText.mock.calls[0][0]).toContain('รายรับ-รายจ่าย · สิงหาคม 2569 (ทั้งหมด)');
    expect(writeText.mock.calls[0][0]).toContain('1. 5/8/69 | [จ่าย] เติมน้ำมัน (น้ำมันรถ) = 1,200 บาท');
    expect(screen.getByRole('button', { name: 'คัดลอกแล้ว' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'คัดลอกตาราง (Excel)' }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(2);
    });
    expect(writeText.mock.calls[1][0]).toContain('วันที่\tรายการ\tหมวดหมู่\tประเภท\tจำนวน\tจำนวนเงิน\tผู้จ่าย\tฝ่าย');
    expect(writeText.mock.calls[1][0]).toContain('5/8/69\tเติมน้ำมัน\tน้ำมันรถ\tจ่าย\t1\t1200\t\t');
    expect(screen.getByRole('button', { name: 'คัดลอกตารางแล้ว' })).toBeInTheDocument();
  });

  it('sorts month rows ascending from day 1 to end of month and formats dates as D/M/YY (1/10/69–31/10/69)', async () => {
    entriesDb = [
      {
        id: 'led-31',
        date: '2026-10-31',
        description: 'รายการวันสิ้นเดือน',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 1,
        amount: 300,
        source: 'manual',
      },
      {
        id: 'led-01',
        date: '2026-10-01',
        description: 'รายการต้นเดือน',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 1,
        amount: 100,
        source: 'manual',
      },
      {
        id: 'led-15',
        date: '2026-10-15',
        description: 'รายการกลางเดือน',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 1,
        amount: 200,
        source: 'manual',
      },
    ];

    renderLedger('/ledger?month=2026-10');
    await waitFor(() => {
      expect(screen.getByText('รายการต้นเดือน')).toBeInTheDocument();
    });

    const bodyRows = Array.from(document.querySelectorAll('tbody tr'));
    const dates = bodyRows.map((tr) => tr.querySelector('td')?.textContent);
    expect(dates).toEqual(['1/10/69', '15/10/69', '31/10/69']);
  });

  it('shows payer pulled from reimbursements, allows selecting payer on manual entries, and filters by payer', async () => {
    const user = userEvent.setup();
    saveLedgerEntry.mockReset();
    saveLedgerEntry.mockImplementation(
      async (input: Omit<FaLedgerEntry, 'id'> & { id?: string }) => {
        const saved: FaLedgerEntry = {
          id: input.id || 'led-new-payer',
          date: input.date,
          description: input.description,
          categoryId: input.categoryId,
          entryType: input.entryType,
          quantity: input.quantity ?? 1,
          amount: input.amount,
          paidBy: input.paidBy ?? null,
          source: input.source ?? 'manual',
          sourceId: input.sourceId ?? null,
        };
        entriesDb = [...entriesDb, saved];
        return saved;
      },
    );

    reimbursementsDb = [
      {
        id: 'reimb-1',
        date: '2026-08-10',
        payerId: 'payer-1',
        payerName: 'ก้อปปี้',
        description: 'ซื้อสายไฟ',
        quantity: 1,
        amount: 450,
        status: 'approved',
        approvedCategoryId: 'cat-supplies',
        ledgerEntryId: 'led-reimb-1',
        repaidAt: '2026-08-11T00:00:00Z',
      },
    ];
    entriesDb = [
      ...entriesDb,
      {
        id: 'led-reimb-1',
        date: '2026-08-10',
        description: 'เบิกสำรองจ่าย: ซื้อสายไฟ (ก้อปปี้)',
        categoryId: 'cat-supplies',
        entryType: 'expense',
        quantity: 1,
        amount: 450,
        source: 'reimbursement',
        sourceId: 'reimb-1',
      },
    ];

    renderLedger('/ledger?month=2026-08');
    await waitFor(() => {
      expect(screen.getByText('เบิกสำรองจ่าย: ซื้อสายไฟ (ก้อปปี้)')).toBeInTheDocument();
    });

    // Reimbursement row displays ก้อปปี้ in ผู้จ่าย column and links to /reimbursements
    const reimbRow = screen.getByText('เบิกสำรองจ่าย: ซื้อสายไฟ (ก้อปปี้)').closest('tr')!;
    expect(within(reimbRow).getByText('ก้อปปี้')).toBeInTheDocument();
    expect(within(reimbRow).getByRole('link', { name: 'เบิกสำรองจ่าย →' })).toHaveAttribute(
      'href',
      '/reimbursements',
    );

    // Add a manual entry and assign พี่เก๋ from fa_reimb_payers
    await user.click(screen.getByRole('button', { name: 'เพิ่มรายการ' }));
    const entryDialog = screen.getByRole('dialog', { name: 'เพิ่มรายการ' });
    await user.type(within(entryDialog).getByLabelText('รายการ'), 'ซื้อข้าวเที่ยง');
    await user.type(within(entryDialog).getByLabelText('จำนวนเงิน (บาท)'), '300');
    await user.selectOptions(within(entryDialog).getByLabelText('ผู้จ่าย / ผู้สำรองจ่าย'), 'id:payer-2');
    await user.click(within(entryDialog).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => {
      expect(screen.getByText('ซื้อข้าวเที่ยง')).toBeInTheDocument();
    });
    expect(syncLedgerEntryToReimbursement).toHaveBeenCalledWith(
      expect.objectContaining({
        ledgerEntryId: 'led-new-payer',
        description: 'ซื้อข้าวเที่ยง',
        amount: 300,
        entryType: 'expense',
        payer: { payerId: 'payer-2', payerName: 'พี่เก๋' },
      }),
    );
    const manualRow = screen.getByText('ซื้อข้าวเที่ยง').closest('tr')!;
    expect(within(manualRow).getByText('พี่เก๋')).toBeInTheDocument();

    // Deleting a manual row detaches/deletes linked reimbursement before deleting ledger entry
    deleteLedgerEntry.mockReset();
    deleteLedgerEntry.mockImplementation(async (id: string) => {
      entriesDb = entriesDb.filter((e) => e.id !== id);
    });
    await user.click(within(manualRow).getByRole('button', { name: 'ลบ' }));
    await waitFor(() => {
      expect(detachOrDeleteLinkedReimbursement).toHaveBeenCalledWith('led-new-payer');
      expect(deleteLedgerEntry).toHaveBeenCalledWith('led-new-payer');
    });

    // Filter by ผู้จ่าย = ก้อปปี้ shows only the 450 baht row
    const payerFilter = screen.getByLabelText('เลือกผู้จ่ายเพื่อกรองตาราง');
    await user.selectOptions(payerFilter, 'id:payer-1');
    expect(screen.getByText('เบิกสำรองจ่าย: ซื้อสายไฟ (ก้อปปี้)')).toBeInTheDocument();
    expect(screen.queryByText('ซื้อข้าวเที่ยง')).not.toBeInTheDocument();
    expect(screen.queryByText('เติมน้ำมัน')).not.toBeInTheDocument();
    expect(screen.getByLabelText('ยอดรายจ่าย')).toHaveTextContent('450');
  });

  it('renders structured income/expense/net KPI tiles alongside party breakdown with 50:50 split', async () => {
    entriesDb = [
      {
        id: 'led-inc',
        date: '2026-08-01',
        description: 'รายรับงวดงาน',
        categoryId: 'cat-income',
        entryType: 'income',
        quantity: 1,
        amount: 50000,
        source: 'manual',
      },
      {
        id: 'led-exp-a',
        date: '2026-08-05',
        description: 'ค่าซ่อมรถ',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 1,
        amount: 10000,
        paidBy: 'A',
        source: 'manual',
      },
      {
        id: 'led-exp-ab',
        date: '2026-08-08',
        description: 'ของใช้ไซต์งาน',
        categoryId: 'cat-supplies',
        entryType: 'expense',
        quantity: 1,
        amount: 60000,
        paidBy: 'AB',
        source: 'manual',
      },
    ];

    renderLedger('/ledger?month=2026-08');
    await waitFor(() => {
      expect(screen.getByText('รายรับงวดงาน')).toBeInTheDocument();
    });

    expect(screen.getByLabelText('ยอดรายรับ')).toHaveTextContent('50,000');
    expect(screen.getByLabelText('ยอดรายจ่าย')).toHaveTextContent('70,000');
    expect(screen.getByLabelText('ยอดคงเหลือสุทธิ')).toHaveTextContent('-20,000');

    const partyBox = screen.getByLabelText('สรุปรายจ่ายของฝ่าย');
    expect(within(partyBox).getByText('10,000')).toBeInTheDocument();
    expect(within(partyBox).getByText('60,000')).toBeInTheDocument();
    expect(within(partyBox).getByText('ฝ่ายละ 30,000')).toBeInTheDocument();
    expect(within(partyBox).getByText('40,000')).toBeInTheDocument();
    expect(within(partyBox).getByText('30,000')).toBeInTheDocument();
  });

  it('shows only expense summary without income or negative net when filtering an expense category', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    renderLedger('/ledger?month=2026-08&category=cat-fuel');
    await waitFor(() => {
      expect(screen.getByText('เติมน้ำมัน')).toBeInTheDocument();
    });

    const expenseTile = screen.getByLabelText('ยอดรายจ่าย');
    expect(expenseTile).toHaveTextContent('ยอดสรุปรายจ่าย');
    expect(expenseTile).toHaveTextContent('1,200');
    expect(screen.queryByLabelText('ยอดรายรับ')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('ยอดคงเหลือสุทธิ')).not.toBeInTheDocument();
    expect(screen.queryByText(/-1,200/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'คัดลอกรายการ' }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
    expect(writeText.mock.calls[0][0]).toContain('รวมรายจ่าย: 1,200 บาท');
    expect(writeText.mock.calls[0][0]).not.toContain('รวมรายรับ:');
    expect(writeText.mock.calls[0][0]).not.toContain('คงเหลือ:');
  });

  it('allows editing ฝ่าย inline on derived payroll rows and regular expense rows, updating totals live', async () => {
    const user = userEvent.setup();
    payrollDb = [
      {
        id: 'payroll-live-2026-08-1-15',
        date: '2026-08-15',
        description: 'ค่าแรงคนงานรายวัน งวดที่ 1 (1–15) · 5 คน (60 วัน)',
        categoryId: 'cat-salary',
        entryType: 'expense',
        quantity: 5,
        amount: 30000,
        paidBy: null,
        source: 'payroll',
        sourceId: 'payroll-live:2026-08:1-15',
      },
      {
        id: 'payroll-live-2026-08-monthly-A',
        date: '2026-08-31',
        description: 'เงินเดือนพนักงานประจำรายเดือน (ฝ่าย A) · 2 คน (น้องโจว์, พี่เก๋)',
        categoryId: 'cat-salary',
        entryType: 'expense',
        quantity: 2,
        amount: 42000,
        paidBy: 'A',
        source: 'payroll',
        sourceId: 'payroll-live:2026-08:monthly:A',
      },
    ];

    updatePayrollLedgerPaidBy.mockImplementation(
      async (entry: FaLedgerEntry, nextPaidBy: FaLedgerEntry['paidBy']) => {
        payrollDb = payrollDb.map((row) =>
          row.id === entry.id ? { ...row, paidBy: nextPaidBy ?? null } : row,
        );
      },
    );
    updateLedgerEntryPaidBy.mockImplementation(
      async (id: string, nextPaidBy: FaLedgerEntry['paidBy']) => {
        entriesDb = entriesDb.map((row) =>
          row.id === id ? { ...row, paidBy: nextPaidBy ?? null } : row,
        );
      },
    );

    renderLedger('/ledger?month=2026-08');
    await waitFor(() => {
      expect(screen.getByText('ค่าแรงคนงานรายวัน งวดที่ 1 (1–15) · 5 คน (60 วัน)')).toBeInTheDocument();
    });

    // Change daily payroll row ฝ่าย from unset -> AB
    const dailySelect = screen.getByLabelText(
      'ฝ่าย ค่าแรงคนงานรายวัน งวดที่ 1 (1–15) · 5 คน (60 วัน)',
    ) as HTMLSelectElement;
    expect(dailySelect.value).toBe('');
    await user.selectOptions(dailySelect, 'AB');

    await waitFor(() => {
      expect(updatePayrollLedgerPaidBy).toHaveBeenCalledWith(
        expect.objectContaining({ sourceId: 'payroll-live:2026-08:1-15' }),
        'AB',
      );
    });

    // Change monthly payroll row ฝ่าย from A -> B
    const monthlySelect = screen.getByLabelText(
      'ฝ่าย เงินเดือนพนักงานประจำรายเดือน (ฝ่าย A) · 2 คน (น้องโจว์, พี่เก๋)',
    ) as HTMLSelectElement;
    expect(monthlySelect.value).toBe('A');
    await user.selectOptions(monthlySelect, 'B');

    await waitFor(() => {
      expect(updatePayrollLedgerPaidBy).toHaveBeenCalledWith(
        expect.objectContaining({ sourceId: 'payroll-live:2026-08:monthly:A' }),
        'B',
      );
    });

    // Change manual expense row ฝ่าย from unset -> A
    const manualSelect = screen.getByLabelText('ฝ่าย เติมน้ำมัน') as HTMLSelectElement;
    await user.selectOptions(manualSelect, 'A');

    await waitFor(() => {
      expect(updateLedgerEntryPaidBy).toHaveBeenCalledWith('led-1', 'A');
    });

    // Party breakdown reflects A=1,200, B=42,000, AB=30,000 -> shareA=16,200, shareB=57,000
    const partyBox = screen.getByLabelText('สรุปรายจ่ายของฝ่าย');
    expect(within(partyBox).getByText('16,200')).toBeInTheDocument();
    expect(within(partyBox).getByText('57,000')).toBeInTheDocument();
  });

  it('pulls excavator costs into ต้นทุนรถขุด with link to FleetPage excavator tab and supports inline ฝ่าย updates', async () => {
    const user = userEvent.setup();
    categoriesDb = [
      ...categoriesDb,
      { id: 'cat-excavator-cost', name: 'ต้นทุนรถขุด', kind: 'expense', archived: false, sortOrder: 45 },
    ];
    excavatorDb = [
      {
        id: 'excavator-live-2026-08-fleet-exc-golden',
        date: '2026-08-31',
        description: 'ค่าเช่ารถขุด SK200-8 (น้องโกลเด้น) · 10 วัน × 3,800 บาท (คนขับ: ลุงสมจิตร)',
        categoryId: 'cat-excavator-cost',
        entryType: 'expense',
        quantity: 10,
        amount: 38000,
        paidBy: null,
        source: 'fleet',
        sourceId: 'excavator-live:2026-08:fleet-exc-golden',
      },
    ];
    updateExcavatorLedgerPaidBy.mockImplementation(
      async (entry: Pick<FaLedgerEntry, 'sourceId'>, nextPaidBy: FaLedgerEntry['paidBy']) => {
        excavatorDb = excavatorDb.map((row) =>
          row.sourceId === entry.sourceId ? { ...row, paidBy: nextPaidBy } : row,
        );
      },
    );

    renderLedger('/ledger?month=2026-08&category=cat-excavator-cost');
    await waitFor(() => {
      expect(
        screen.getByText('ค่าเช่ารถขุด SK200-8 (น้องโกลเด้น) · 10 วัน × 3,800 บาท (คนขับ: ลุงสมจิตร)'),
      ).toBeInTheDocument();
    });

    // Expense-only summary shows 38,000 without negative net
    expect(screen.getByLabelText('ยอดรายจ่าย')).toHaveTextContent('38,000');
    expect(screen.queryByLabelText('ยอดคงเหลือสุทธิ')).not.toBeInTheDocument();

    // Links directly to FleetPage excavator tab and has no manual edit/delete buttons
    const fleetLink = screen.getByRole('link', { name: 'หน้าต้นทุนรถ →' });
    expect(fleetLink).toHaveAttribute('href', '/fleet?month=2026-08&tab=excavators');
    const row = fleetLink.closest('tr')!;
    expect(within(row).queryByRole('button', { name: 'แก้ไข' })).not.toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: 'ลบ' })).not.toBeInTheDocument();

    // Changing ฝ่าย inline calls updateExcavatorLedgerPaidBy
    const partySelect = screen.getByLabelText(
      'ฝ่าย ค่าเช่ารถขุด SK200-8 (น้องโกลเด้น) · 10 วัน × 3,800 บาท (คนขับ: ลุงสมจิตร)',
    );
    await user.selectOptions(partySelect, 'AB');

    await waitFor(() => {
      expect(updateExcavatorLedgerPaidBy).toHaveBeenCalledWith(
        expect.objectContaining({ sourceId: 'excavator-live:2026-08:fleet-exc-golden' }),
        'AB',
      );
    });
  });

  it('excludes unpaid payer advances from all-category account balance while keeping repaid reimbursements and showing all rows', async () => {
    const user = userEvent.setup();
    reimbursementsDb = [
      {
        id: 'reimb-repaid-1',
        date: '2026-08-06',
        payerId: 'payer-1',
        payerName: 'ก้อปปี้',
        description: 'ซื้อสายไฟ',
        quantity: 1,
        amount: 450,
        status: 'approved',
        approvedCategoryId: 'cat-supplies',
        ledgerEntryId: 'led-reimb-repaid',
        repaidAt: '2026-08-07T00:00:00Z',
      },
      {
        id: 'reimb-led-led-unpaid-1',
        date: '2026-08-08',
        payerId: 'payer-2',
        payerName: 'พี่เก๋',
        description: 'ซื้อของใช้ไซต์',
        quantity: 1,
        amount: 800,
        status: 'approved',
        approvedCategoryId: 'cat-supplies',
        ledgerEntryId: 'led-unpaid-1',
        repaidAt: null,
        repaymentProofUrl: null,
      },
    ];
    entriesDb = [
      {
        id: 'led-inc-1',
        date: '2026-08-01',
        description: 'รายรับงวดงาน',
        categoryId: 'cat-income',
        entryType: 'income',
        quantity: 1,
        amount: 10000,
        source: 'manual',
      },
      {
        id: 'led-comp-1',
        date: '2026-08-05',
        description: 'เติมน้ำมัน',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 1,
        amount: 1200,
        source: 'manual',
      },
      {
        id: 'led-reimb-repaid',
        date: '2026-08-06',
        description: 'เบิกสำรองจ่าย: ซื้อสายไฟ (ก้อปปี้)',
        categoryId: 'cat-supplies',
        entryType: 'expense',
        quantity: 1,
        amount: 450,
        source: 'reimbursement',
        sourceId: 'reimb-repaid-1',
      },
      {
        id: 'led-unpaid-1',
        date: '2026-08-08',
        description: 'ซื้อของใช้ไซต์',
        categoryId: 'cat-supplies',
        entryType: 'expense',
        quantity: 1,
        amount: 800,
        source: 'manual',
        sourceId: 'payer:{"payerId":"payer-2","payerName":"พี่เก๋"}',
      },
    ];

    renderLedger('/ledger?month=2026-08');
    await waitFor(() => {
      expect(screen.getByText('ซื้อของใช้ไซต์')).toBeInTheDocument();
    });

    // All 4 rows remain visible in the table
    expect(screen.getByText('4 รายการ')).toBeInTheDocument();
    expect(screen.getByText('ซื้อของใช้ไซต์')).toBeInTheDocument();

    // Account balance excludes unpaid 800 baht advance: expense = 1,200 + 450 = 1,650; net = 10,000 - 1,650 = +8,350
    expect(screen.getByLabelText('ยอดรายรับ')).toHaveTextContent('10,000');
    expect(screen.getByLabelText('ยอดรายจ่าย')).toHaveTextContent('1,650');
    expect(screen.getByLabelText('ยอดคงเหลือสุทธิ')).toHaveTextContent('+8,350');

    // Note shows excluded unpaid advance count and amount
    const note = screen.getByLabelText('หมายเหตุยอดผู้สำรองจ่ายที่ยังไม่รวม');
    expect(note).toHaveTextContent('1 รายการ');
    expect(note).toHaveTextContent('800');

    // Selecting a specific category (ของใช้ทั่วไป) includes all expenses in that category (450 + 800 = 1,250)
    const catSelect = screen.getByLabelText('เลือกหมวดหมู่เพื่อกรองตาราง');
    await user.selectOptions(catSelect, 'cat-supplies');
    expect(screen.getByLabelText('ยอดรายจ่าย')).toHaveTextContent('1,250');
    expect(screen.queryByLabelText('หมายเหตุยอดผู้สำรองจ่ายที่ยังไม่รวม')).not.toBeInTheDocument();
  });

  it('allows selecting and clearing ผู้จ่าย inline on manual expense rows without opening edit modal, syncing reimbursement and balance live', async () => {
    const user = userEvent.setup();
    entriesDb = [
      {
        id: 'led-fuel-meta',
        date: '2026-08-05',
        description: 'เติมน้ำมัน',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 30,
        amount: 1200,
        source: 'manual',
        sourceId: 'fuel:{"vendor":"ปั๊ม PT","fuelType":"ดีเซล","liters":30}',
      },
    ];

    updateLedgerEntrySourceId.mockImplementation(async (id: string, nextSourceId: string | null) => {
      entriesDb = entriesDb.map((row) =>
        row.id === id ? { ...row, sourceId: nextSourceId } : row,
      );
    });

    renderLedger('/ledger?month=2026-08');
    await waitFor(() => {
      expect(screen.getByText('เติมน้ำมัน')).toBeInTheDocument();
    });

    // Initially company-paid (1,200 counted in account balance)
    const payerSelect = screen.getByLabelText('ผู้จ่าย เติมน้ำมัน') as HTMLSelectElement;
    expect(payerSelect.value).toBe('');
    expect(screen.getByLabelText('ยอดรายจ่าย')).toHaveTextContent('1,200');

    // Select พี่เก๋ inline without opening the edit modal -> preserves fuel metadata, syncs reimbursement, excludes from account balance
    await user.selectOptions(payerSelect, 'id:payer-2');

    await waitFor(() => {
      expect(updateLedgerEntrySourceId).toHaveBeenCalledWith(
        'led-fuel-meta',
        'fuel:{"vendor":"ปั๊ม PT","fuelType":"ดีเซล","liters":30,"payerId":"payer-2","payerName":"พี่เก๋"}',
      );
    });
    expect(syncLedgerEntryToReimbursement).toHaveBeenCalledWith(
      expect.objectContaining({
        ledgerEntryId: 'led-fuel-meta',
        amount: 1200,
        payer: { payerId: 'payer-2', payerName: 'พี่เก๋' },
      }),
    );

    await waitFor(() => {
      expect(screen.getByLabelText('ยอดรายจ่าย')).toHaveTextContent('0');
    });
    expect(screen.getByLabelText('หมายเหตุยอดผู้สำรองจ่ายที่ยังไม่รวม')).toHaveTextContent('1,200');

    // Clear payer back to "" -> removes payer from fuel metadata and restores 1,200 into account balance
    await user.selectOptions(screen.getByLabelText('ผู้จ่าย เติมน้ำมัน'), '');
    await waitFor(() => {
      expect(updateLedgerEntrySourceId).toHaveBeenCalledWith(
        'led-fuel-meta',
        'fuel:{"vendor":"ปั๊ม PT","fuelType":"ดีเซล","liters":30}',
      );
    });
    expect(syncLedgerEntryToReimbursement).toHaveBeenLastCalledWith(
      expect.objectContaining({
        ledgerEntryId: 'led-fuel-meta',
        payer: null,
      }),
    );
    await waitFor(() => {
      expect(screen.getByLabelText('ยอดรายจ่าย')).toHaveTextContent('1,200');
    });
  });

  it('keeps the ledger table mounted without showing loading fallback when changing ผู้จ่าย or ฝ่าย inline (prevents scroll-to-top jump)', async () => {
    const user = userEvent.setup();
    renderLedger('/ledger?month=2026-08');
    await waitFor(() => {
      expect(screen.getByText('เติมน้ำมัน')).toBeInTheDocument();
    });

    // Hold the post-update listLedgerEntries reload promise pending to observe intermediate UI
    let resolveReload!: (rows: FaLedgerEntry[]) => void;
    const pendingReload = new Promise<FaLedgerEntry[]>((resolve) => {
      resolveReload = resolve;
    });
    updateLedgerEntryPaidBy.mockResolvedValue(undefined);
    updateLedgerEntrySourceId.mockResolvedValue(undefined);

    listLedgerEntries.mockImplementationOnce(() => pendingReload);
    await user.selectOptions(screen.getByLabelText('ฝ่าย เติมน้ำมัน'), 'A');

    await waitFor(() => {
      expect(updateLedgerEntryPaidBy).toHaveBeenCalledWith('led-1', 'A');
    });
    // Table must remain mounted while silent reload is in-flight (no กำลังโหลด… replacing table)
    expect(screen.queryByText('กำลังโหลด…')).not.toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByText('เติมน้ำมัน')).toBeInTheDocument();

    resolveReload(entriesDb.map((e) => (e.id === 'led-1' ? { ...e, paidBy: 'A' } : e)));
    await waitFor(() => {
      expect((screen.getByLabelText('ฝ่าย เติมน้ำมัน') as HTMLSelectElement).value).toBe('A');
    });

    // Repeat check for inline ผู้จ่าย change
    let resolvePayerReload!: (rows: FaLedgerEntry[]) => void;
    const pendingPayerReload = new Promise<FaLedgerEntry[]>((resolve) => {
      resolvePayerReload = resolve;
    });
    listLedgerEntries.mockImplementationOnce(() => pendingPayerReload);
    await user.selectOptions(screen.getByLabelText('ผู้จ่าย เติมน้ำมัน'), 'id:payer-1');

    await waitFor(() => {
      expect(updateLedgerEntrySourceId).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByText('กำลังโหลด…')).not.toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByText('เติมน้ำมัน')).toBeInTheDocument();

    resolvePayerReload(
      entriesDb.map((e) =>
        e.id === 'led-1'
          ? { ...e, paidBy: 'A', sourceId: 'payer:{"payerId":"payer-1","payerName":"ก้อปปี้"}' }
          : e,
      ),
    );
    await waitFor(() => {
      expect((screen.getByLabelText('ผู้จ่าย เติมน้ำมัน') as HTMLSelectElement).value).toBe('id:payer-1');
    });
  });
});
