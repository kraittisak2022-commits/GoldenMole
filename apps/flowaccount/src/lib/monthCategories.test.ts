import { describe, expect, it } from 'vitest';
import type { FaCategory, FaLedgerEntry } from '../types';
import {
  countEntriesByCategoryInMonth,
  filterCategoriesForMonth,
  getHiddenCategoriesForMonth,
  getHiddenCategoryIdSet,
  type HiddenCategoriesByMonth,
} from './monthCategories';

describe('monthCategories', () => {
  const categories: FaCategory[] = [
    { id: 'cat-income-other', name: 'รายรับจากการขาย', kind: 'income', archived: false, sortOrder: 6 },
    { id: 'cat-fuel', name: 'น้ำมัน', kind: 'expense', archived: false, sortOrder: 10 },
    { id: 'cat-salary', name: 'เงินเดือน', kind: 'expense', archived: false, sortOrder: 40 },
    { id: 'cat-ban-pkang', name: 'บ้านพี่กั้ง', kind: 'expense', archived: false, sortOrder: 94 },
    { id: 'cat-mae-suk', name: 'แม่สุข', kind: 'expense', archived: false, sortOrder: 96 },
    { id: 'cat-old', name: 'หมวดปิดใช้', kind: 'expense', archived: true, sortOrder: 100 },
  ];

  const hiddenByMonth: HiddenCategoriesByMonth = {
    '2026-11': ['cat-ban-pkang', 'cat-mae-suk', 'cat-salary'],
  };

  it('excludes hidden categories only in the specified month while keeping them in other months', () => {
    const nov = filterCategoriesForMonth(categories, hiddenByMonth, '2026-11');
    const oct = filterCategoriesForMonth(categories, hiddenByMonth, '2026-10');

    expect(nov.map((c) => c.id)).toEqual(['cat-income-other', 'cat-fuel', 'cat-salary']);
    expect(oct.map((c) => c.id)).toEqual([
      'cat-income-other',
      'cat-fuel',
      'cat-salary',
      'cat-ban-pkang',
      'cat-mae-suk',
    ]);
  });

  it('never hides locked categories even if present in hidden map', () => {
    const hiddenNov = getHiddenCategoriesForMonth(categories, hiddenByMonth, '2026-11');
    expect(hiddenNov.map((c) => c.id)).toEqual(['cat-ban-pkang', 'cat-mae-suk']);
  });

  it('returns hidden category id set for a month', () => {
    const set = getHiddenCategoryIdSet(hiddenByMonth, '2026-11');
    expect(set.has('cat-ban-pkang')).toBe(true);
    expect(set.has('cat-fuel')).toBe(false);
    expect(getHiddenCategoryIdSet(hiddenByMonth, '2026-10').size).toBe(0);
  });

  it('counts entries per category within the specified month only', () => {
    const entries: FaLedgerEntry[] = [
      {
        id: '1',
        date: '2026-10-05',
        description: 'a',
        categoryId: 'cat-ban-pkang',
        entryType: 'expense',
        quantity: 1,
        amount: 100,
        source: 'manual',
      },
      {
        id: '2',
        date: '2026-10-10',
        description: 'b',
        categoryId: 'cat-ban-pkang',
        entryType: 'expense',
        quantity: 1,
        amount: 200,
        source: 'manual',
      },
      {
        id: '3',
        date: '2026-11-01',
        description: 'c',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 1,
        amount: 300,
        source: 'manual',
      },
    ];

    const octCounts = countEntriesByCategoryInMonth(entries, '2026-10');
    expect(octCounts.get('cat-ban-pkang')).toBe(2);
    expect(octCounts.get('cat-fuel')).toBeUndefined();

    const novCounts = countEntriesByCategoryInMonth(entries, '2026-11');
    expect(novCounts.get('cat-ban-pkang')).toBeUndefined();
    expect(novCounts.get('cat-fuel')).toBe(1);
  });
});
