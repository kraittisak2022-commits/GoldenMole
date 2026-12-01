import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FaCategory, FaLedgerEntry } from '../types';

const single = vi.fn();
const maybeSingle = vi.fn();
const catSelectEq = vi.fn(() => ({ maybeSingle }));
const catSelect = vi.fn(() => ({ eq: catSelectEq }));
const updateEq = vi.fn();
const update = vi.fn();
const upsertSelect = vi.fn(() => ({ single }));
const upsert = vi.fn(() => ({ select: upsertSelect }));
const deleteEq = vi.fn();
const del = vi.fn(() => ({ eq: deleteEq }));
const ledgerCountEq = vi.fn();
const reimbCountEq = vi.fn();

const from = vi.fn((table: string) => {
  if (table === 'fa_categories') {
    return { select: catSelect, upsert, update, delete: del };
  }
  if (table === 'fa_ledger_entries') {
    return { select: () => ({ eq: ledgerCountEq }) };
  }
  if (table === 'fa_reimbursements') {
    return { select: () => ({ eq: reimbCountEq }) };
  }
  return {};
});

vi.mock('../lib/supabase', () => ({
  supabase: { from: (t: string) => from(t) },
}));

describe('buildCategorySummaries', () => {
  const categories: FaCategory[] = [
    { id: 'cat-a', name: 'A', kind: 'expense', archived: false, sortOrder: 1 },
    { id: 'cat-b', name: 'B', kind: 'income', archived: false, sortOrder: 2 },
  ];

  const entries: FaLedgerEntry[] = [
    {
      id: '1',
      date: '2026-07-01',
      description: 'x',
      categoryId: 'cat-a',
      entryType: 'expense',
      quantity: 1,
      amount: 100,
      source: 'manual',
    },
    {
      id: '2',
      date: '2026-07-02',
      description: 'y',
      categoryId: 'cat-a',
      entryType: 'expense',
      quantity: 2,
      amount: 50,
      source: 'manual',
    },
    {
      id: '3',
      date: '2026-07-03',
      description: 'z',
      categoryId: 'cat-b',
      entryType: 'income',
      quantity: 1,
      amount: 200,
      source: 'manual',
    },
  ];

  it('aggregates entry counts and totals per category', async () => {
    const { buildCategorySummaries } = await import('./categories');
    const rows = buildCategorySummaries(categories, entries);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      entryCount: 2,
      incomeTotal: 0,
      expenseTotal: 150,
    });
    expect(rows[1]).toMatchObject({
      entryCount: 1,
      incomeTotal: 200,
      expenseTotal: 0,
    });
  });

  it('sums income and expense across all ledger rows', async () => {
    const { sumLedgerTotals } = await import('./categories');
    expect(sumLedgerTotals(entries)).toEqual({
      entryCount: 3,
      incomeTotal: 200,
      expenseTotal: 150,
    });
  });
});

describe('category mutations', () => {
  beforeEach(() => {
    single.mockReset();
    maybeSingle.mockReset();
    maybeSingle.mockResolvedValue({ data: null, error: null });
    catSelect.mockClear();
    catSelectEq.mockClear();
    updateEq.mockReset();
    update.mockReset();
    upsert.mockClear();
    upsertSelect.mockClear();
    deleteEq.mockReset();
    del.mockClear();
    ledgerCountEq.mockReset();
    reimbCountEq.mockReset();
    from.mockClear();

    update.mockImplementation(() => ({
      eq: updateEq.mockImplementation(() => ({
        select: () => ({ single }),
        error: null,
      })),
    }));
  });

  it('updateCategory trims name and updates name and kind without clobbering archived or sort_order', async () => {
    single.mockResolvedValueOnce({
      data: {
        id: 'cat-fuel',
        name: 'ค่าน้ำมันเชื้อเพลิง',
        kind: 'both',
        archived: false,
        sort_order: 10,
      },
      error: null,
    });

    const { updateCategory } = await import('./categories');
    const updated = await updateCategory('cat-fuel', {
      name: '  ค่าน้ำมันเชื้อเพลิง  ',
      kind: 'both',
    });

    expect(update).toHaveBeenCalledWith({
      name: 'ค่าน้ำมันเชื้อเพลิง',
      kind: 'both',
    });
    expect(updateEq).toHaveBeenCalledWith('id', 'cat-fuel');
    expect(updated).toEqual({
      id: 'cat-fuel',
      name: 'ค่าน้ำมันเชื้อเพลิง',
      kind: 'both',
      archived: false,
      sortOrder: 10,
    });
  });

  it('updateCategory rejects blank names', async () => {
    const { updateCategory } = await import('./categories');
    await expect(updateCategory('cat-fuel', { name: '   ', kind: 'expense' })).rejects.toThrow(
      /กรุณาระบุชื่อหมวดหมู่/,
    );
    expect(update).not.toHaveBeenCalled();
  });

  it('saveCategory rejects blank names', async () => {
    const { saveCategory } = await import('./categories');
    await expect(saveCategory({ name: '   ', kind: 'expense' })).rejects.toThrow(/กรุณาระบุชื่อหมวดหมู่/);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('deleteCategory hard-deletes when unused by ledger and reimbursements', async () => {
    ledgerCountEq.mockResolvedValueOnce({ count: 0, error: null });
    reimbCountEq.mockResolvedValueOnce({ count: 0, error: null });
    deleteEq.mockResolvedValueOnce({ error: null });

    const { deleteCategory } = await import('./categories');
    const result = await deleteCategory('cat-unused');

    expect(result).toBe('deleted');
    expect(del).toHaveBeenCalledTimes(1);
    expect(deleteEq).toHaveBeenCalledWith('id', 'cat-unused');
  });

  it('deleteCategory archives when ledger entries reference the category', async () => {
    ledgerCountEq.mockResolvedValueOnce({ count: 2, error: null });
    reimbCountEq.mockResolvedValueOnce({ count: 0, error: null });
    updateEq.mockResolvedValueOnce({ error: null });

    const { deleteCategory } = await import('./categories');
    const result = await deleteCategory('cat-used');

    expect(result).toBe('archived');
    expect(update).toHaveBeenCalledWith({ archived: true });
    expect(del).not.toHaveBeenCalled();
  });

  it('deleteCategory archives when approved reimbursements reference the category', async () => {
    ledgerCountEq.mockResolvedValueOnce({ count: 0, error: null });
    reimbCountEq.mockResolvedValueOnce({ count: 1, error: null });
    updateEq.mockResolvedValueOnce({ error: null });

    const { deleteCategory } = await import('./categories');
    const result = await deleteCategory('cat-reimb-only');

    expect(result).toBe('archived');
    expect(update).toHaveBeenCalledWith({ archived: true });
    expect(del).not.toHaveBeenCalled();
  });

  it('blocks deleting locked seeded categories รายรับจากการขาย and เงินเดือน', async () => {
    const { deleteCategory } = await import('./categories');
    await expect(deleteCategory('cat-income-other')).rejects.toThrow(/ล็อค/);
    await expect(deleteCategory('cat-salary')).rejects.toThrow(/ล็อค/);
    expect(del).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('blocks deleting custom-id categories named รายรับจากการขาย or เงินเดือน', async () => {
    maybeSingle.mockResolvedValueOnce({
      data: { id: 'cat-custom-1', name: 'รายรับจากการขาย' },
      error: null,
    });

    const { deleteCategory } = await import('./categories');
    await expect(deleteCategory('cat-custom-1')).rejects.toThrow(/ล็อค/);
    expect(del).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('blocks archiving locked categories', async () => {
    const { archiveCategory } = await import('./categories');
    await expect(archiveCategory('cat-salary')).rejects.toThrow(/ล็อค/);
    await expect(archiveCategory('cat-income-other')).rejects.toThrow(/ล็อค/);
    expect(update).not.toHaveBeenCalled();
  });
});

describe('isLockedCategory', () => {
  it('locks รายรับจากการขาย and เงินเดือน by id or name', async () => {
    const { isLockedCategory } = await import('./categories');
    expect(isLockedCategory({ id: 'cat-income-other', name: 'รายรับจากการขาย' })).toBe(true);
    expect(isLockedCategory({ id: 'cat-salary', name: 'เงินเดือน' })).toBe(true);
    expect(isLockedCategory({ id: 'cat-uuid', name: ' รายรับจากการขาย ' })).toBe(true);
    expect(isLockedCategory({ id: 'cat-uuid', name: 'เงินเดือน' })).toBe(true);
    expect(isLockedCategory({ id: 'cat-fuel', name: 'น้ำมันรถ' })).toBe(false);
    expect(isLockedCategory({ id: 'cat-income-job', name: 'รายรับจากบัญชีบริษัท' })).toBe(false);
  });
});

describe('hasDuplicateCategoryName', () => {
  const categories: FaCategory[] = [
    { id: 'cat-1', name: 'น้ำมันรถ', kind: 'expense', archived: false, sortOrder: 10 },
    { id: 'cat-2', name: 'หมวดเก่า', kind: 'expense', archived: true, sortOrder: 20 },
  ];

  it('detects duplicate active category names ignoring whitespace and case', async () => {
    const { hasDuplicateCategoryName } = await import('./categories');
    expect(hasDuplicateCategoryName(categories, '  น้ำมันรถ  ')).toBe(true);
    expect(hasDuplicateCategoryName(categories, 'ค่าวัสดุ')).toBe(false);
  });

  it('ignores the category being edited and archived categories', async () => {
    const { hasDuplicateCategoryName } = await import('./categories');
    expect(hasDuplicateCategoryName(categories, 'น้ำมันรถ', 'cat-1')).toBe(false);
    expect(hasDuplicateCategoryName(categories, 'หมวดเก่า')).toBe(false);
  });
});

describe('sortCategories & groupCategoriesByKind', () => {
  it('places income categories on top and sorts Thai ก–ฮ properly (including leading vowels เ/แ)', async () => {
    const { sortCategories, groupCategoriesByKind } = await import('./categories');
    const unsorted: FaCategory[] = [
      { id: 'c1', name: 'อะไหล่รถแมคโค', kind: 'expense', archived: false, sortOrder: 1 },
      { id: 'c2', name: 'เงินเดือน', kind: 'expense', archived: false, sortOrder: 2 },
      { id: 'c3', name: 'รายรับจากบัญชีบริษัท', kind: 'income', archived: false, sortOrder: 3 },
      { id: 'c4', name: 'แม่สุข', kind: 'expense', archived: false, sortOrder: 4 },
      { id: 'c5', name: 'ค่าขนส่ง', kind: 'expense', archived: false, sortOrder: 5 },
      { id: 'c6', name: 'รายรับจากการขาย', kind: 'income', archived: false, sortOrder: 6 },
      { id: 'c7', name: 'บ้านพี่กั้ง', kind: 'expense', archived: false, sortOrder: 7 },
      { id: 'c8', name: 'รับจ่ายทั่วไป', kind: 'both', archived: false, sortOrder: 8 },
    ];

    const sorted = sortCategories(unsorted);
    expect(sorted.map((c) => c.name)).toEqual([
      'รายรับจากการขาย',
      'รายรับจากบัญชีบริษัท',
      'ค่าขนส่ง',
      'เงินเดือน',
      'บ้านพี่กั้ง',
      'แม่สุข',
      'อะไหล่รถแมคโค',
      'รับจ่ายทั่วไป',
    ]);

    const grouped = groupCategoriesByKind(unsorted);
    expect(grouped.income.map((c) => c.name)).toEqual(['รายรับจากการขาย', 'รายรับจากบัญชีบริษัท']);
    expect(grouped.expense.map((c) => c.name)).toEqual([
      'ค่าขนส่ง',
      'เงินเดือน',
      'บ้านพี่กั้ง',
      'แม่สุข',
      'อะไหล่รถแมคโค',
    ]);
    expect(grouped.both.map((c) => c.name)).toEqual(['รับจ่ายทั่วไป']);
  });
});
