import { isMonthKey } from '../lib/ledgerMonth';
import type {
  PartnerBCustomItem,
  PartnerBItemOverride,
  PartnerBMonthConfig,
  PartnerBSectionKey,
  PartnerBSettlementConfig,
  PartnerBSettlementIncomeItem,
} from '../lib/partnerBReport';
import { supabase } from '../lib/supabase';

const TABLE = 'fa_partner_b_reports';
const LOCAL_STORAGE_KEY = 'fa_partner_b_reports_v1';

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === 'PGRST205' || error.code === '42P01') return true;
  const msg = String(error.message ?? '').toLowerCase();
  return msg.includes('could not find the table') || msg.includes('does not exist');
}

function toFiniteOrNull(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

function toSignedFiniteOrNull(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

function normalizeSettlement(raw: unknown): PartnerBSettlementConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const rec = raw as Record<string, unknown>;
  const out: PartnerBSettlementConfig = {};

  if (typeof rec.meetingDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rec.meetingDate.trim())) {
    out.meetingDate = rec.meetingDate.trim();
  }

  const openingReserve = toSignedFiniteOrNull(rec.openingReserve);
  if (openingReserve !== null) {
    out.openingReserve = openingReserve;
  }

  if (Array.isArray(rec.incomes)) {
    const incomes: PartnerBSettlementIncomeItem[] = [];
    for (const item of rec.incomes) {
      if (!item || typeof item !== 'object') continue;
      const inc = item as Record<string, unknown>;
      const id = String(inc.id || '').trim();
      const labelTh = String(inc.labelTh || '').trim();
      const labelZh = String(inc.labelZh || '').trim();
      const amount = toFiniteOrNull(inc.amount);
      if (!id || !labelTh || amount === null) continue;
      const dateStr =
        typeof inc.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(inc.date.trim())
          ? inc.date.trim()
          : undefined;
      incomes.push({
        id,
        ...(dateStr ? { date: dateStr } : {}),
        labelTh,
        labelZh,
        amount,
      });
    }
    out.incomes = incomes;
  }

  const teamBAdvance = toFiniteOrNull(rec.teamBAdvance);
  if (teamBAdvance !== null) {
    out.teamBAdvance = teamBAdvance;
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

function normalizeSection(v: unknown): PartnerBSectionKey {
  if (v === 'payroll' || v === 'fleet' || v === 'fuel' || v === 'general') return v;
  return 'general';
}

export function normalizePartnerBConfig(raw: unknown): PartnerBMonthConfig {
  if (!raw || typeof raw !== 'object') return { itemOverrides: {}, customItems: [] };
  const obj = raw as Record<string, unknown>;
  const itemOverrides: Record<string, PartnerBItemOverride> = {};

  if (obj.itemOverrides && typeof obj.itemOverrides === 'object') {
    for (const [key, val] of Object.entries(obj.itemOverrides as Record<string, unknown>)) {
      if (!key || !val || typeof val !== 'object') continue;
      const rec = val as Record<string, unknown>;
      const next: PartnerBItemOverride = {};
      if (typeof rec.included === 'boolean') next.included = rec.included;
      if (typeof rec.description === 'string' && rec.description.trim()) {
        next.description = rec.description.trim();
      }
      const q = toFiniteOrNull(rec.quantity);
      if (q !== null) next.quantity = q;
      const r = toFiniteOrNull(rec.unitRate);
      if (r !== null) next.unitRate = r;
      const a = toFiniteOrNull(rec.amount);
      if (a !== null) next.amount = a;

      if (Object.keys(next).length > 0) {
        itemOverrides[key] = next;
      }
    }
  }

  const customItems: PartnerBCustomItem[] = [];
  if (Array.isArray(obj.customItems)) {
    for (const item of obj.customItems) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const id = String(rec.id || '').trim();
      const description = String(rec.description || '').trim();
      const amount = toFiniteOrNull(rec.amount);
      if (!id || !description || amount === null || amount <= 0) continue;
      customItems.push({
        id,
        section: normalizeSection(rec.section),
        date: String(rec.date || '').trim(),
        categoryId: typeof rec.categoryId === 'string' && rec.categoryId.trim() ? rec.categoryId.trim() : undefined,
        description,
        quantity: toFiniteOrNull(rec.quantity) ?? 1,
        unitRate: toFiniteOrNull(rec.unitRate),
        amount,
      });
    }
  }

  const settlement = normalizeSettlement(obj.settlement);
  return settlement ? { itemOverrides, customItems, settlement } : { itemOverrides, customItems };
}

function readLocalAll(): Record<string, PartnerBMonthConfig> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, PartnerBMonthConfig> = {};
    for (const [m, val] of Object.entries(parsed || {})) {
      if (isMonthKey(m)) out[m] = normalizePartnerBConfig(val);
    }
    return out;
  } catch {
    return {};
  }
}

function writeLocalAll(all: Record<string, PartnerBMonthConfig>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota errors
  }
}

export async function getPartnerBMonthConfig(monthKey: string): Promise<PartnerBMonthConfig> {
  if (!isMonthKey(monthKey)) return { itemOverrides: {}, customItems: [] };
  const { data, error } = await supabase
    .from(TABLE)
    .select('month_key, config')
    .eq('month_key', monthKey)
    .maybeSingle();

  if (error) {
    if (isMissingTableError(error)) {
      return readLocalAll()[monthKey] || { itemOverrides: {}, customItems: [] };
    }
    throw new Error(error.message);
  }

  if (!data) {
    return readLocalAll()[monthKey] || { itemOverrides: {}, customItems: [] };
  }

  return normalizePartnerBConfig((data as { config?: unknown }).config);
}

export async function savePartnerBMonthConfig(input: {
  monthKey: string;
  config: PartnerBMonthConfig;
  updatedBy?: string | null;
}): Promise<PartnerBMonthConfig> {
  if (!isMonthKey(input.monthKey)) {
    throw new Error('รูปแบบเดือนไม่ถูกต้อง');
  }
  const normalized = normalizePartnerBConfig(input.config);

  const localAll = readLocalAll();
  localAll[input.monthKey] = normalized;
  writeLocalAll(localAll);

  const { data, error } = await supabase
    .from(TABLE)
    .upsert({
      month_key: input.monthKey,
      config: normalized,
      updated_by: input.updatedBy ?? null,
      updated_at: new Date().toISOString(),
    })
    .select('month_key, config')
    .single();

  if (error) {
    if (isMissingTableError(error)) {
      return normalized;
    }
    throw new Error(error.message);
  }

  return normalizePartnerBConfig((data as { config?: unknown }).config);
}
