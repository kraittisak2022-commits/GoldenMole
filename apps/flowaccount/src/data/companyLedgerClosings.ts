import type { FaCompanyLedgerClosing } from '../lib/companyLedger';
import { isMonthKey } from '../lib/ledgerMonth';
import { supabase } from '../lib/supabase';

const TABLE = 'fa_company_ledger_closings';
const LOCAL_STORAGE_KEY = 'fa_company_ledger_closings_v1';

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === '42703' || error.code === 'PGRST204') return false;
  if (error.code === 'PGRST205' || error.code === '42P01') return true;
  const msg = String(error.message ?? '').toLowerCase();
  return (
    msg.includes('could not find the table') ||
    (msg.includes('relation') && msg.includes('does not exist'))
  );
}

function toNullableNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : null;
}

function mapRow(row: Record<string, unknown>): FaCompanyLedgerClosing {
  return {
    monthKey: String(row.month_key || row.monthKey || '').trim(),
    openingOverride: toNullableNumber(row.opening_override ?? row.openingOverride),
    openingCashBalance: toNullableNumber(row.opening_cash_balance ?? row.openingCashBalance),
    actualCashBalance: toNullableNumber(row.actual_cash_balance ?? row.actualCashBalance),
    closedAt:
      typeof (row.closed_at ?? row.closedAt) === 'string' && String(row.closed_at ?? row.closedAt).trim()
        ? String(row.closed_at ?? row.closedAt).trim()
        : null,
    closedBy:
      typeof (row.closed_by ?? row.closedBy) === 'string' && String(row.closed_by ?? row.closedBy).trim()
        ? String(row.closed_by ?? row.closedBy).trim()
        : null,
    closedOpeningBalance: toNullableNumber(row.closed_opening_balance ?? row.closedOpeningBalance),
    closedIncome: toNullableNumber(row.closed_income ?? row.closedIncome),
    closedExpense: toNullableNumber(row.closed_expense ?? row.closedExpense),
    closedClosingBalance: toNullableNumber(row.closed_closing_balance ?? row.closedClosingBalance),
    notes: String(row.notes ?? '').trim(),
    updatedAt:
      typeof (row.updated_at ?? row.updatedAt) === 'string'
        ? String(row.updated_at ?? row.updatedAt)
        : undefined,
  };
}

function readLocalMap(): Record<string, FaCompanyLedgerClosing> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Record<string, unknown>>;
    const out: Record<string, FaCompanyLedgerClosing> = {};
    for (const [k, v] of Object.entries(parsed || {})) {
      if (!isMonthKey(k) || !v || typeof v !== 'object') continue;
      out[k] = mapRow({ ...v, monthKey: k });
    }
    return out;
  } catch {
    return {};
  }
}

function writeLocalMap(map: Record<string, FaCompanyLedgerClosing>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function toDbRow(record: FaCompanyLedgerClosing) {
  return {
    month_key: record.monthKey,
    opening_override: record.openingOverride,
    opening_cash_balance: record.openingCashBalance ?? null,
    actual_cash_balance: record.actualCashBalance,
    closed_at: record.closedAt,
    closed_by: record.closedBy,
    closed_opening_balance: record.closedOpeningBalance,
    closed_income: record.closedIncome,
    closed_expense: record.closedExpense,
    closed_closing_balance: record.closedClosingBalance,
    notes: record.notes,
    updated_at: record.updatedAt || new Date().toISOString(),
  };
}

async function upsertClosing(record: FaCompanyLedgerClosing): Promise<FaCompanyLedgerClosing> {
  const { data, error } = await supabase
    .from(TABLE)
    .upsert(toDbRow(record))
    .select('*')
    .single();
  if (error) {
    if (isMissingTableError(error)) {
      const local = readLocalMap();
      local[record.monthKey] = record;
      writeLocalMap(local);
      return record;
    }
    throw new Error(error.message);
  }
  return mapRow(data as Record<string, unknown>);
}

export async function listCompanyLedgerClosings(): Promise<FaCompanyLedgerClosing[]> {
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .order('month_key', { ascending: true });
  if (error) {
    if (isMissingTableError(error)) {
      return Object.values(readLocalMap()).sort((a, b) => a.monthKey.localeCompare(b.monthKey));
    }
    throw new Error(error.message);
  }
  return ((data || []) as Array<Record<string, unknown>>)
    .map(mapRow)
    .filter((r) => isMonthKey(r.monthKey));
}

export async function saveCompanyLedgerOpeningOverride(input: {
  monthKey: string;
  openingOverride: number | null;
  existing?: FaCompanyLedgerClosing | null;
}): Promise<FaCompanyLedgerClosing> {
  if (!isMonthKey(input.monthKey)) throw new Error('รูปแบบเดือนไม่ถูกต้อง');
  const prev = input.existing;
  const record: FaCompanyLedgerClosing = {
    monthKey: input.monthKey,
    openingOverride: toNullableNumber(input.openingOverride),
    openingCashBalance: prev?.openingCashBalance ?? null,
    actualCashBalance: prev?.actualCashBalance ?? null,
    closedAt: prev?.closedAt ?? null,
    closedBy: prev?.closedBy ?? null,
    closedOpeningBalance: prev?.closedOpeningBalance ?? null,
    closedIncome: prev?.closedIncome ?? null,
    closedExpense: prev?.closedExpense ?? null,
    closedClosingBalance: prev?.closedClosingBalance ?? null,
    notes: prev?.notes ?? '',
    updatedAt: new Date().toISOString(),
  };
  return upsertClosing(record);
}

export async function saveWalletOpeningSplit(input: {
  monthKey: string;
  openingCashBalance: number | null;
  openingOverride?: number | null;
  existing?: FaCompanyLedgerClosing | null;
}): Promise<FaCompanyLedgerClosing> {
  if (!isMonthKey(input.monthKey)) throw new Error('รูปแบบเดือนไม่ถูกต้อง');
  const prev = input.existing;
  const record: FaCompanyLedgerClosing = {
    monthKey: input.monthKey,
    openingOverride:
      input.openingOverride !== undefined
        ? toNullableNumber(input.openingOverride)
        : (prev?.openingOverride ?? null),
    openingCashBalance: toNullableNumber(input.openingCashBalance),
    actualCashBalance: prev?.actualCashBalance ?? null,
    closedAt: prev?.closedAt ?? null,
    closedBy: prev?.closedBy ?? null,
    closedOpeningBalance: prev?.closedOpeningBalance ?? null,
    closedIncome: prev?.closedIncome ?? null,
    closedExpense: prev?.closedExpense ?? null,
    closedClosingBalance: prev?.closedClosingBalance ?? null,
    notes: prev?.notes ?? '',
    updatedAt: new Date().toISOString(),
  };
  return upsertClosing(record);
}

export async function closeCompanyLedgerMonth(input: {
  monthKey: string;
  openingOverride?: number | null;
  openingCashBalance?: number | null;
  openingBalance: number;
  income: number;
  expense: number;
  closingBalance: number;
  actualCashBalance?: number | null;
  closedBy?: string | null;
  notes?: string;
}): Promise<FaCompanyLedgerClosing> {
  if (!isMonthKey(input.monthKey)) throw new Error('รูปแบบเดือนไม่ถูกต้อง');
  const nowIso = new Date().toISOString();
  const record: FaCompanyLedgerClosing = {
    monthKey: input.monthKey,
    openingOverride: toNullableNumber(input.openingOverride),
    openingCashBalance: toNullableNumber(input.openingCashBalance),
    actualCashBalance: toNullableNumber(input.actualCashBalance),
    closedAt: nowIso,
    closedBy: input.closedBy?.trim() || null,
    closedOpeningBalance: toNullableNumber(input.openingBalance),
    closedIncome: toNullableNumber(input.income),
    closedExpense: toNullableNumber(input.expense),
    closedClosingBalance: toNullableNumber(input.closingBalance),
    notes: (input.notes || '').trim(),
    updatedAt: nowIso,
  };
  return upsertClosing(record);
}

export async function reopenCompanyLedgerMonth(input: {
  monthKey: string;
  existing?: FaCompanyLedgerClosing | null;
}): Promise<FaCompanyLedgerClosing> {
  if (!isMonthKey(input.monthKey)) throw new Error('รูปแบบเดือนไม่ถูกต้อง');
  const prev = input.existing;
  const record: FaCompanyLedgerClosing = {
    monthKey: input.monthKey,
    openingOverride: prev?.openingOverride ?? null,
    openingCashBalance: prev?.openingCashBalance ?? null,
    actualCashBalance: prev?.actualCashBalance ?? null,
    closedAt: null,
    closedBy: null,
    closedOpeningBalance: null,
    closedIncome: null,
    closedExpense: null,
    closedClosingBalance: null,
    notes: prev?.notes ?? '',
    updatedAt: new Date().toISOString(),
  };
  return upsertClosing(record);
}
