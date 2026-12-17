import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FaCategory, FaLedgerEntry } from '../types';
import type { HiddenCategoriesByMonth } from '../lib/monthCategories';
import CategoriesPage from './CategoriesPage';

const listCategories = vi.fn();
const saveCategory = vi.fn();
const updateCategory = vi.fn();
const deleteCategory = vi.fn();
const restoreCategory = vi.fn();
const listLedgerEntries = vi.fn();
const listPayrollLedgerEntries = vi.fn();
const listExcavatorLedgerEntries = vi.fn();
const listMonthHiddenCategories = vi.fn();
const restoreCategoryForMonth = vi.fn();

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

vi.mock('../data/ledger', () => ({
  listLedgerEntries: (...args: unknown[]) => listLedgerEntries(...args),
}));

vi.mock('../data/payrollLedger', () => ({
  listPayrollLedgerEntries: (...args: unknown[]) => listPayrollLedgerEntries(...args),
}));

vi.mock('../data/excavatorLedger', () => ({
  listExcavatorLedgerEntries: (...args: unknown[]) => listExcavatorLedgerEntries(...args),
}));

vi.mock('../data/monthHiddenCategories', () => ({
  listMonthHiddenCategories: (...args: unknown[]) => listMonthHiddenCategories(...args),
  restoreCategoryForMonth: (...args: unknown[]) => restoreCategoryForMonth(...args),
}));

vi.mock('../data/reimbursements', () => ({
  syncAccruedPayerReimbursements: vi.fn().mockResolvedValue({
    syncedCount: 0,
    createdLedgerEntries: [],
    updatedReimbursements: [],
  }),
}));

describe('CategoriesPage category editing', () => {
  let categoriesDb: FaCategory[];
  const entriesDb: FaLedgerEntry[] = [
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

  let payrollDb: FaLedgerEntry[];
  let excavatorDb: FaLedgerEntry[];
  let hiddenByMonthDb: HiddenCategoriesByMonth;

  beforeEach(() => {
    categoriesDb = [
      { id: 'cat-fuel', name: 'น้ำมันรถ', kind: 'expense', archived: false, sortOrder: 10 },
      { id: 'cat-income', name: 'รายรับงาน', kind: 'income', archived: false, sortOrder: 20 },
    ];
    payrollDb = [];
    excavatorDb = [];
    hiddenByMonthDb = {};
    listCategories.mockImplementation(async () => [...categoriesDb]);
    listLedgerEntries.mockImplementation(async () => entriesDb);
    listPayrollLedgerEntries.mockImplementation(async () => payrollDb);
    listExcavatorLedgerEntries.mockImplementation(async () => excavatorDb);
    listMonthHiddenCategories.mockImplementation(async () => ({ ...hiddenByMonthDb }));
    restoreCategoryForMonth.mockReset();
    restoreCategoryForMonth.mockImplementation(async (mKey: string, catId: string) => {
      const next = (hiddenByMonthDb[mKey] || []).filter((id) => id !== catId);
      const copy = { ...hiddenByMonthDb };
      if (next.length) copy[mKey] = next;
      else delete copy[mKey];
      hiddenByMonthDb = copy;
    });
    saveCategory.mockReset();
    updateCategory.mockReset();
    updateCategory.mockImplementation(async (id: string, input: { name: string; kind: FaCategory['kind'] }) => {
      categoriesDb = categoriesDb.map((c) =>
        c.id === id ? { ...c, name: input.name.trim(), kind: input.kind } : c,
      );
      return categoriesDb.find((c) => c.id === id)!;
    });
    deleteCategory.mockReset();
    restoreCategory.mockReset();
  });

  it('edits an existing category name and kind from the summary table', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <CategoriesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('น้ำมันรถ')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'แก้ไขหมวด น้ำมันรถ' }));
    const dialog = screen.getByRole('dialog', { name: 'แก้ไขหมวดหมู่' });

    const nameInput = within(dialog).getByLabelText('ชื่อหมวด');
    expect(nameInput).toHaveValue('น้ำมันรถ');
    await user.clear(nameInput);
    await user.type(nameInput, 'ค่าน้ำมันเชื้อเพลิง');
    await user.selectOptions(within(dialog).getByLabelText('ใช้กับ'), 'both');
    await user.click(within(dialog).getByRole('button', { name: 'บันทึกการแก้ไข' }));

    await waitFor(() => {
      expect(updateCategory).toHaveBeenCalledWith('cat-fuel', {
        name: 'ค่าน้ำมันเชื้อเพลิง',
        kind: 'both',
      });
    });
    await waitFor(() => {
      expect(screen.getByText('ค่าน้ำมันเชื้อเพลิง')).toBeInTheDocument();
    });
  });

  it('blocks renaming to a duplicate active category name', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <CategoriesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('น้ำมันรถ')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'แก้ไขหมวด น้ำมันรถ' }));
    const dialog = screen.getByRole('dialog', { name: 'แก้ไขหมวดหมู่' });

    const nameInput = within(dialog).getByLabelText('ชื่อหมวด');
    await user.clear(nameInput);
    await user.type(nameInput, 'รายรับงาน');
    await user.click(within(dialog).getByRole('button', { name: 'บันทึกการแก้ไข' }));

    expect(updateCategory).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('มีหมวดหมู่ "รายรับงาน" อยู่แล้ว');
  });

  it('hides delete button and shows lock indicator for รายรับจากการขาย and เงินเดือน', async () => {
    categoriesDb = [
      { id: 'cat-income-other', name: 'รายรับจากการขาย', kind: 'income', archived: false, sortOrder: 6 },
      { id: 'cat-salary', name: 'เงินเดือน', kind: 'expense', archived: false, sortOrder: 40 },
      { id: 'cat-fuel', name: 'น้ำมันรถ', kind: 'expense', archived: false, sortOrder: 10 },
    ];

    render(
      <MemoryRouter>
        <CategoriesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('รายรับจากการขาย')).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: 'ลบหมวด รายรับจากการขาย' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ลบหมวด เงินเดือน' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('หมวด รายรับจากการขาย ถูกล็อค ไม่สามารถลบได้')).toBeInTheDocument();
    expect(screen.getByLabelText('หมวด เงินเดือน ถูกล็อค ไม่สามารถลบได้')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ลบหมวด น้ำมันรถ' })).toBeInTheDocument();
  });

  it('includes live payroll entries in the เงินเดือน category summary and total expenses', async () => {
    categoriesDb = [
      { id: 'cat-fuel', name: 'น้ำมันรถ', kind: 'expense', archived: false, sortOrder: 10 },
      { id: 'cat-salary', name: 'เงินเดือน', kind: 'expense', archived: false, sortOrder: 40 },
    ];
    payrollDb = [
      {
        id: 'payroll-live-2026-08-1-15',
        date: '2026-08-15',
        description: 'ค่าแรงคนงานรายวัน งวดที่ 1 (1–15) · 4 คน (40 วัน)',
        categoryId: 'cat-salary',
        entryType: 'expense',
        quantity: 4,
        amount: 20000,
        paidBy: null,
        source: 'payroll',
        sourceId: 'payroll-live:2026-08:1-15',
      },
      {
        id: 'payroll-live-2026-08-monthly',
        date: '2026-08-31',
        description: 'เงินเดือนพนักงานประจำรายเดือน · 2 คน',
        categoryId: 'cat-salary',
        entryType: 'expense',
        quantity: 2,
        amount: 45000,
        paidBy: null,
        source: 'payroll',
        sourceId: 'payroll-live:2026-08:monthly',
      },
    ];

    render(
      <MemoryRouter>
        <CategoriesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('เงินเดือน')).toBeInTheDocument();
    });

    const salaryRow = screen.getByRole('link', { name: 'เงินเดือน' }).closest('tr')!;
    expect(within(salaryRow).getByText('2')).toBeInTheDocument();
    expect(within(salaryRow).getByText('65,000')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'เงินเดือน' })).toHaveAttribute(
      'href',
      '/ledger?category=cat-salary&month=2026-08',
    );

    // Total expenses card = 1,200 (fuel) + 65,000 (payroll) = 66,200; 3 items
    expect(screen.getByText('66,200')).toBeInTheDocument();
    expect(screen.getByText('3 รายการ')).toBeInTheDocument();
    expect(listPayrollLedgerEntries).toHaveBeenCalledWith({
      paidOnly: true,
      includeDrivers: true,
      deductDailyAdvances: true,
    });
  });

  it('hides month-excluded zero-entry categories in monthly mode while keeping them in yearly mode and restorable', async () => {
    const user = userEvent.setup();
    categoriesDb = [
      { id: 'cat-fuel', name: 'น้ำมันรถ', kind: 'expense', archived: false, sortOrder: 10 },
      { id: 'cat-ban-pkang', name: 'บ้านพี่กั้ง', kind: 'expense', archived: false, sortOrder: 20 },
    ];
    hiddenByMonthDb = { '2026-08': ['cat-ban-pkang'] };

    render(
      <MemoryRouter>
        <CategoriesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('น้ำมันรถ')).toBeInTheDocument();
    });

    // Monthly mode hides บ้านพี่กั้ง (0 entries in 2026-08)
    expect(screen.queryByRole('link', { name: 'บ้านพี่กั้ง' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'แสดงหมวดที่ซ่อนในเดือนนี้ (1)' })).toBeInTheDocument();

    // Yearly mode still shows all active categories
    await user.click(screen.getByRole('tab', { name: 'รายปี' }));
    expect(screen.getByRole('link', { name: 'บ้านพี่กั้ง' })).toBeInTheDocument();

    // Back to monthly mode: toggle show hidden & restore
    await user.click(screen.getByRole('tab', { name: 'รายเดือน' }));
    await user.click(screen.getByRole('button', { name: 'แสดงหมวดที่ซ่อนในเดือนนี้ (1)' }));
    expect(screen.getByText('บ้านพี่กั้ง')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'นำหมวด บ้านพี่กั้ง กลับมาใช้ในเดือนนี้' }));
    await waitFor(() => {
      expect(restoreCategoryForMonth).toHaveBeenCalledWith('2026-08', 'cat-ban-pkang');
    });
  });

  it('displays หมวดรายรับ section on top and sorts categories Thai ก–ฮ in each section', async () => {
    categoriesDb = [
      { id: 'cat-parts', name: 'อะไหล่รถแมคโค', kind: 'expense', archived: false, sortOrder: 1 },
      { id: 'cat-salary', name: 'เงินเดือน', kind: 'expense', archived: false, sortOrder: 2 },
      { id: 'cat-inc-b', name: 'รายรับจากบัญชีบริษัท', kind: 'income', archived: false, sortOrder: 3 },
      { id: 'cat-ship', name: 'ค่าขนส่ง', kind: 'expense', archived: false, sortOrder: 4 },
      { id: 'cat-inc-a', name: 'รายรับจากการขาย', kind: 'income', archived: false, sortOrder: 5 },
    ];

    render(
      <MemoryRouter>
        <CategoriesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('หมวดรายรับ (2 หมวด)')).toBeInTheDocument();
    });
    expect(screen.getByText('หมวดรายจ่าย (3 หมวด)')).toBeInTheDocument();

    const links = screen.getAllByRole('link').map((a) => a.textContent);
    expect(links).toEqual([
      'รายรับจากการขาย',
      'รายรับจากบัญชีบริษัท',
      'ค่าขนส่ง',
      'เงินเดือน',
      'อะไหล่รถแมคโค',
    ]);
  });

  it('does not show negative net balance for expense categories in the summary table', async () => {
    render(
      <MemoryRouter>
        <CategoriesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('น้ำมันรถ')).toBeInTheDocument();
    });

    const fuelRow = screen.getByRole('link', { name: 'น้ำมันรถ' }).closest('tr')!;
    expect(within(fuelRow).getByText('1,200')).toBeInTheDocument();
    expect(within(fuelRow).queryByText(/-1,200/)).not.toBeInTheDocument();
    expect(screen.getByText(/หมวดรายจ่าย \(1 หมวด\)/)).toBeInTheDocument();
    expect(screen.getByText(/รวมรายจ่าย 1,200 บาท/)).toBeInTheDocument();
  });

  it('includes live excavator costs in the ต้นทุนรถขุด category summary and totals', async () => {
    categoriesDb = [
      { id: 'cat-fuel', name: 'น้ำมันรถ', kind: 'expense', archived: false, sortOrder: 10 },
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

    render(
      <MemoryRouter>
        <CategoriesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('ต้นทุนรถขุด')).toBeInTheDocument();
    });

    const excRow = screen.getByRole('link', { name: 'ต้นทุนรถขุด' }).closest('tr')!;
    expect(within(excRow).getByText('38,000')).toBeInTheDocument();
    expect(within(excRow).queryByText(/-38,000/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ต้นทุนรถขุด' })).toHaveAttribute(
      'href',
      '/ledger?category=cat-excavator-cost&month=2026-08',
    );
    expect(screen.getByText('39,200')).toBeInTheDocument();
  });

  it('separates project categories into กลุ่มโครงการ / พื้นที่ with dedicated project subtotal', async () => {
    categoriesDb = [
      { id: 'cat-fuel', name: 'น้ำมันรถ', kind: 'expense', archived: false, sortOrder: 10 },
      { id: 'cat-tansa', name: 'โครงการต้นสา', kind: 'expense', archived: false, sortOrder: 260 },
      { id: 'cat-mae-suk', name: 'แม่สุข', kind: 'expense', archived: false, sortOrder: 200 },
    ];
    listLedgerEntries.mockImplementation(async () => [
      ...entriesDb,
      {
        id: 'led-proj-1',
        date: '2026-08-12',
        description: 'ค่าปรับพื้นที่ต้นสา',
        categoryId: 'cat-tansa',
        entryType: 'expense' as const,
        quantity: 1,
        amount: 15000,
        source: 'manual' as const,
      },
    ]);

    render(
      <MemoryRouter>
        <CategoriesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/กลุ่มโครงการ \/ พื้นที่ \(2 หมวด\)/)).toBeInTheDocument();
    });

    expect(screen.getByText(/หมวดรายจ่ายทั่วไป \(1 หมวด\)/)).toBeInTheDocument();
    expect(screen.getByText('รวมรายจ่ายโครงการ 15,000 บาท')).toBeInTheDocument();
    expect(screen.getByText('รวมรายจ่ายทั่วไป 1,200 บาท')).toBeInTheDocument();
  });
});
