import { beforeEach, describe, expect, it, vi } from 'vitest';

const selectFn = vi.fn();
const upsertFn = vi.fn();
const deleteEq2 = vi.fn();
const deleteEq1 = vi.fn(() => ({ eq: deleteEq2 }));
const deleteFn = vi.fn(() => ({ eq: deleteEq1 }));

const from = vi.fn(() => ({
  select: selectFn,
  upsert: upsertFn,
  delete: deleteFn,
}));

vi.mock('../lib/supabase', () => ({
  supabase: { from: (t: string) => from(t) },
}));

describe('monthHiddenCategories data module', () => {
  beforeEach(() => {
    window.localStorage.clear();
    from.mockClear();
    selectFn.mockReset();
    upsertFn.mockReset();
    deleteFn.mockClear();
    deleteEq1.mockClear();
    deleteEq2.mockReset();
  });

  it('lists, hides, and restores month hidden categories via Supabase', async () => {
    selectFn.mockResolvedValueOnce({
      data: [
        { month_key: '2026-11', category_id: 'cat-ban-pkang' },
        { month_key: '2026-11', category_id: 'cat-mae-suk' },
      ],
      error: null,
    });
    upsertFn.mockResolvedValueOnce({ error: null });
    deleteEq2.mockResolvedValueOnce({ error: null });

    const mod = await import('./monthHiddenCategories');
    const list = await mod.listMonthHiddenCategories();
    expect(list).toEqual({ '2026-11': ['cat-ban-pkang', 'cat-mae-suk'] });

    await mod.hideCategoryForMonth('2026-11', 'cat-sand-yard', { createdBy: 'boss' });
    expect(upsertFn).toHaveBeenCalledWith(
      expect.objectContaining({
        month_key: '2026-11',
        category_id: 'cat-sand-yard',
        created_by: 'boss',
      }),
    );

    await mod.restoreCategoryForMonth('2026-11', 'cat-ban-pkang');
    expect(deleteEq1).toHaveBeenCalledWith('month_key', '2026-11');
    expect(deleteEq2).toHaveBeenCalledWith('category_id', 'cat-ban-pkang');
  });

  it('blocks hiding locked categories (รายรับจากการขาย, เงินเดือน)', async () => {
    const mod = await import('./monthHiddenCategories');
    await expect(mod.hideCategoryForMonth('2026-11', 'cat-salary')).rejects.toThrow(/ล็อค/);
    await expect(
      mod.hideCategoryForMonth('2026-11', 'cat-custom', { categoryName: 'รายรับจากการขาย' }),
    ).rejects.toThrow(/ล็อค/);
    expect(upsertFn).not.toHaveBeenCalled();
  });

  it('falls back seamlessly to localStorage when fa_month_hidden_categories table does not exist yet', async () => {
    const missingErr = { code: 'PGRST205', message: 'Could not find the table fa_month_hidden_categories' };
    upsertFn.mockResolvedValueOnce({ error: missingErr });
    selectFn.mockResolvedValueOnce({ data: null, error: missingErr });
    deleteEq2.mockResolvedValueOnce({ error: missingErr });
    selectFn.mockResolvedValueOnce({ data: null, error: missingErr });

    const mod = await import('./monthHiddenCategories');
    await mod.hideCategoryForMonth('2026-11', 'cat-ban-pkang');
    expect(await mod.listMonthHiddenCategories()).toEqual({ '2026-11': ['cat-ban-pkang'] });

    await mod.restoreCategoryForMonth('2026-11', 'cat-ban-pkang');
    expect(await mod.listMonthHiddenCategories()).toEqual({});
  });
});
