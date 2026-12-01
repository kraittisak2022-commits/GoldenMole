import { isLockedCategory } from './categories';
import { isMonthKey } from '../lib/ledgerMonth';
import type { HiddenCategoriesByMonth } from '../lib/monthCategories';
import { supabase } from '../lib/supabase';

const TABLE = 'fa_month_hidden_categories';
const LOCAL_STORAGE_KEY = 'fa_month_hidden_categories_v1';

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === 'PGRST205' || error.code === '42P01') return true;
  const msg = String(error.message ?? '').toLowerCase();
  return msg.includes('could not find the table') || msg.includes('does not exist');
}

function normalizeMap(raw: unknown): HiddenCategoriesByMonth {
  if (!raw || typeof raw !== 'object') return {};
  const out: HiddenCategoriesByMonth = {};
  for (const [monthKey, ids] of Object.entries(raw as Record<string, unknown>)) {
    if (!isMonthKey(monthKey) || !Array.isArray(ids)) continue;
    const unique = [...new Set(ids.map((id) => String(id).trim()).filter(Boolean))];
    if (unique.length > 0) out[monthKey] = unique;
  }
  return out;
}

function readLocalHidden(): HiddenCategoriesByMonth {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return {};
    return normalizeMap(JSON.parse(raw));
  } catch {
    return {};
  }
}

function writeLocalHidden(map: HiddenCategoriesByMonth): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(normalizeMap(map)));
  } catch {
    // Ignore storage quota errors
  }
}

export async function listMonthHiddenCategories(): Promise<HiddenCategoriesByMonth> {
  const { data, error } = await supabase
    .from(TABLE)
    .select('month_key, category_id');
  if (error) {
    if (isMissingTableError(error)) return readLocalHidden();
    throw new Error(error.message);
  }
  const map: Record<string, Set<string>> = {};
  for (const row of (data || []) as Array<{ month_key?: string; category_id?: string }>) {
    const monthKey = String(row.month_key || '').trim();
    const categoryId = String(row.category_id || '').trim();
    if (!isMonthKey(monthKey) || !categoryId) continue;
    if (!map[monthKey]) map[monthKey] = new Set();
    map[monthKey].add(categoryId);
  }
  const out: HiddenCategoriesByMonth = {};
  for (const [monthKey, set] of Object.entries(map)) {
    out[monthKey] = [...set];
  }
  return out;
}

export async function hideCategoryForMonth(
  monthKey: string,
  categoryId: string,
  opts?: { categoryName?: string; createdBy?: string | null },
): Promise<void> {
  if (!isMonthKey(monthKey)) throw new Error('รูปแบบเดือนไม่ถูกต้อง');
  const cleanId = categoryId.trim();
  if (!cleanId) throw new Error('ไม่พบรหัสหมวดหมู่');
  if (isLockedCategory({ id: cleanId, name: opts?.categoryName || '' })) {
    throw new Error('หมวดหมู่นี้ถูกล็อคไว้ ไม่สามารถนำออกได้');
  }

  const { error } = await supabase.from(TABLE).upsert({
    month_key: monthKey,
    category_id: cleanId,
    created_by: opts?.createdBy ?? null,
  });

  if (error) {
    if (isMissingTableError(error)) {
      const local = readLocalHidden();
      const current = new Set(local[monthKey] || []);
      current.add(cleanId);
      local[monthKey] = [...current];
      writeLocalHidden(local);
      return;
    }
    throw new Error(error.message);
  }
}

export async function restoreCategoryForMonth(
  monthKey: string,
  categoryId: string,
): Promise<void> {
  if (!isMonthKey(monthKey)) throw new Error('รูปแบบเดือนไม่ถูกต้อง');
  const cleanId = categoryId.trim();
  if (!cleanId) return;

  const { error } = await supabase
    .from(TABLE)
    .delete()
    .eq('month_key', monthKey)
    .eq('category_id', cleanId);

  if (error) {
    if (isMissingTableError(error)) {
      const local = readLocalHidden();
      const next = (local[monthKey] || []).filter((id) => id !== cleanId);
      if (next.length > 0) local[monthKey] = next;
      else delete local[monthKey];
      writeLocalHidden(local);
      return;
    }
    throw new Error(error.message);
  }
}
