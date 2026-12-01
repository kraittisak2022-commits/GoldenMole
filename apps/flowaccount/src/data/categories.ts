import { supabase } from '../lib/supabase';
import type { FaCategory, CategoryKind, FaLedgerEntry } from '../types';
import { newId } from '../types';

const map = (row: any): FaCategory => ({
  id: row.id,
  name: row.name,
  kind: row.kind,
  archived: !!row.archived,
  sortOrder: Number(row.sort_order) || 0,
});

export type CategorySummary = {
  category: FaCategory;
  entryCount: number;
  incomeTotal: number;
  expenseTotal: number;
};

const thCategoryCollator = new Intl.Collator('th', { sensitivity: 'base', numeric: true });

const CATEGORY_KIND_GROUP_ORDER: Record<CategoryKind, number> = {
  income: 0,
  expense: 1,
  both: 2,
};

/** Sort categories with income first, then expense, then both; Thai ก–ฮ within each group. */
export function sortCategories<T extends Pick<FaCategory, 'name' | 'kind'>>(
  categories: readonly T[],
): T[] {
  return [...categories].sort((a, b) => {
    const groupDiff = CATEGORY_KIND_GROUP_ORDER[a.kind] - CATEGORY_KIND_GROUP_ORDER[b.kind];
    if (groupDiff !== 0) return groupDiff;
    return thCategoryCollator.compare(a.name.trim(), b.name.trim());
  });
}

export function groupCategoriesByKind<T extends Pick<FaCategory, 'name' | 'kind'>>(
  categories: readonly T[],
): { income: T[]; expense: T[]; both: T[] } {
  const sorted = sortCategories(categories);
  return {
    income: sorted.filter((c) => c.kind === 'income'),
    expense: sorted.filter((c) => c.kind === 'expense'),
    both: sorted.filter((c) => c.kind === 'both'),
  };
}

export async function listCategories(opts?: { includeArchived?: boolean }): Promise<FaCategory[]> {
  let q = supabase.from('fa_categories').select('*').order('sort_order', { ascending: true });
  if (!opts?.includeArchived) q = q.eq('archived', false);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return sortCategories((data || []).map(map));
}

export async function saveCategory(input: {
  id?: string;
  name: string;
  kind: CategoryKind;
  sortOrder?: number;
  archived?: boolean;
}): Promise<FaCategory> {
  const name = input.name.trim();
  if (!name) throw new Error('กรุณาระบุชื่อหมวดหมู่');
  const id = input.id || newId('cat');
  const row = {
    id,
    name,
    kind: input.kind,
    sort_order: input.sortOrder ?? 100,
    archived: input.archived ?? false,
  };
  const { data, error } = await supabase.from('fa_categories').upsert(row).select('*').single();
  if (error) throw new Error(error.message);
  return map(data);
}

export async function updateCategory(
  id: string,
  input: {
    name: string;
    kind: CategoryKind;
    sortOrder?: number;
  },
): Promise<FaCategory> {
  const name = input.name.trim();
  if (!name) throw new Error('กรุณาระบุชื่อหมวดหมู่');
  const patch: { name: string; kind: CategoryKind; sort_order?: number } = {
    name,
    kind: input.kind,
  };
  if (input.sortOrder !== undefined) patch.sort_order = input.sortOrder;
  const { data, error } = await supabase
    .from('fa_categories')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return map(data);
}

export function hasDuplicateCategoryName(
  categories: FaCategory[],
  name: string,
  excludeId?: string,
): boolean {
  const normalized = name.trim().toLocaleLowerCase();
  if (!normalized) return false;
  return categories.some(
    (c) => !c.archived && c.id !== excludeId && c.name.trim().toLocaleLowerCase() === normalized,
  );
}

export const LOCKED_CATEGORY_IDS = new Set<string>(['cat-income-other', 'cat-salary']);
export const LOCKED_CATEGORY_NAMES = new Set<string>(['รายรับจากการขาย', 'เงินเดือน']);

export function isLockedCategory(category: Pick<FaCategory, 'id' | 'name'>): boolean {
  return (
    LOCKED_CATEGORY_IDS.has(category.id) ||
    LOCKED_CATEGORY_NAMES.has(category.name.trim())
  );
}

async function assertCategoryNotLocked(id: string): Promise<void> {
  if (LOCKED_CATEGORY_IDS.has(id)) {
    throw new Error('หมวดหมู่นี้ถูกล็อคไว้ ไม่สามารถลบได้');
  }
  const { data, error } = await supabase
    .from('fa_categories')
    .select('id, name')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (data && isLockedCategory({ id: data.id, name: data.name || '' })) {
    throw new Error('หมวดหมู่นี้ถูกล็อคไว้ ไม่สามารถลบได้');
  }
}

async function archiveCategoryUnchecked(id: string): Promise<void> {
  const { error } = await supabase.from('fa_categories').update({ archived: true }).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function archiveCategory(id: string): Promise<void> {
  await assertCategoryNotLocked(id);
  await archiveCategoryUnchecked(id);
}

export async function restoreCategory(id: string): Promise<void> {
  const { error } = await supabase.from('fa_categories').update({ archived: false }).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function countLedgerEntriesForCategory(categoryId: string): Promise<number> {
  const { count, error } = await supabase
    .from('fa_ledger_entries')
    .select('id', { count: 'exact', head: true })
    .eq('category_id', categoryId);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function countReimbursementsForCategory(categoryId: string): Promise<number> {
  const { count, error } = await supabase
    .from('fa_reimbursements')
    .select('id', { count: 'exact', head: true })
    .eq('approved_category_id', categoryId);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

/** Hard-delete when unused; otherwise archive so linked entries stay for summary. */
export async function deleteCategory(id: string): Promise<'deleted' | 'archived'> {
  await assertCategoryNotLocked(id);
  const [ledgerCount, reimbCount] = await Promise.all([
    countLedgerEntriesForCategory(id),
    countReimbursementsForCategory(id),
  ]);
  if (ledgerCount + reimbCount > 0) {
    await archiveCategoryUnchecked(id);
    return 'archived';
  }
  const { error } = await supabase.from('fa_categories').delete().eq('id', id);
  if (error) throw new Error(error.message);
  return 'deleted';
}

export function buildCategorySummaries(
  categories: FaCategory[],
  entries: FaLedgerEntry[],
): CategorySummary[] {
  return categories.map((category) => {
    const rows = entries.filter((e) => e.categoryId === category.id);
    return {
      category,
      entryCount: rows.length,
      incomeTotal: rows.filter((e) => e.entryType === 'income').reduce((s, e) => s + e.amount, 0),
      expenseTotal: rows.filter((e) => e.entryType === 'expense').reduce((s, e) => s + e.amount, 0),
    };
  });
}

export function sumLedgerTotals(entries: FaLedgerEntry[]): {
  entryCount: number;
  incomeTotal: number;
  expenseTotal: number;
} {
  return {
    entryCount: entries.length,
    incomeTotal: entries.filter((e) => e.entryType === 'income').reduce((s, e) => s + e.amount, 0),
    expenseTotal: entries.filter((e) => e.entryType === 'expense').reduce((s, e) => s + e.amount, 0),
  };
}
