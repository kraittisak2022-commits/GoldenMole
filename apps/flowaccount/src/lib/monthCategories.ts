import { isLockedCategory } from '../data/categories';
import type { FaCategory, FaLedgerEntry } from '../types';

export type HiddenCategoriesByMonth = Record<string, string[]>;

export function getHiddenCategoryIdSet(
  hiddenByMonth: HiddenCategoriesByMonth,
  monthKey: string,
): Set<string> {
  return new Set(hiddenByMonth[monthKey] || []);
}

/** Active (non-archived) categories visible for a given month. Locked categories are always visible. */
export function filterCategoriesForMonth(
  categories: FaCategory[],
  hiddenByMonth: HiddenCategoriesByMonth,
  monthKey: string,
): FaCategory[] {
  const hiddenSet = getHiddenCategoryIdSet(hiddenByMonth, monthKey);
  return categories.filter(
    (c) => !c.archived && (isLockedCategory(c) || !hiddenSet.has(c.id)),
  );
}

/** Active (non-archived) non-locked categories currently hidden in the specified month. */
export function getHiddenCategoriesForMonth(
  categories: FaCategory[],
  hiddenByMonth: HiddenCategoriesByMonth,
  monthKey: string,
): FaCategory[] {
  const hiddenSet = getHiddenCategoryIdSet(hiddenByMonth, monthKey);
  return categories.filter(
    (c) => !c.archived && !isLockedCategory(c) && hiddenSet.has(c.id),
  );
}

/** Count ledger entries per category within a specific YYYY-MM month. */
export function countEntriesByCategoryInMonth(
  entries: Pick<FaLedgerEntry, 'date' | 'categoryId'>[],
  monthKey: string,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of entries) {
    if (!row.date.startsWith(monthKey)) continue;
    counts.set(row.categoryId, (counts.get(row.categoryId) || 0) + 1);
  }
  return counts;
}
