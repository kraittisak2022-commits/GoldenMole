import type { FuelSaleOverride } from '../lib/goldenMoleFuel';
import { supabase } from '../lib/supabase';

const TABLE = 'fa_fuel_sale_overrides';
const LOCAL_STORAGE_KEY = 'fa_fuel_sale_overrides_v1';

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === 'PGRST205' || error.code === '42P01') return true;
  const msg = String(error.message ?? '').toLowerCase();
  return msg.includes('could not find the table') || msg.includes('does not exist');
}

function toNumberOrNull(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

function readLocalOverrides(): Record<string, FuelSaleOverride> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<FuelSaleOverride>>;
    const out: Record<string, FuelSaleOverride> = {};
    for (const [txId, val] of Object.entries(parsed || {})) {
      if (!txId || !val) continue;
      out[txId] = {
        txId,
        pricePerLiter: toNumberOrNull(val.pricePerLiter),
        amount: toNumberOrNull(val.amount),
      };
    }
    return out;
  } catch {
    return {};
  }
}

function writeLocalOverrides(map: Record<string, FuelSaleOverride>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota/storage errors
  }
}

function mapDbRow(row: Record<string, unknown>): FuelSaleOverride {
  return {
    txId: String(row.tx_id ?? '').trim(),
    pricePerLiter: toNumberOrNull(row.price_per_liter),
    amount: toNumberOrNull(row.amount),
  };
}

export async function listFuelSaleOverrides(): Promise<Record<string, FuelSaleOverride>> {
  const { data, error } = await supabase.from(TABLE).select('tx_id, price_per_liter, amount');
  if (error) {
    if (isMissingTableError(error)) return readLocalOverrides();
    throw new Error(error.message);
  }
  const map: Record<string, FuelSaleOverride> = {};
  for (const raw of (data || []) as Record<string, unknown>[]) {
    const mapped = mapDbRow(raw);
    if (mapped.txId) map[mapped.txId] = mapped;
  }
  return map;
}

export async function saveFuelSaleOverride(input: {
  txId: string;
  pricePerLiter: number | null;
  amount: number | null;
  updatedBy?: string | null;
}): Promise<FuelSaleOverride> {
  const clean: FuelSaleOverride = {
    txId: input.txId.trim(),
    pricePerLiter: toNumberOrNull(input.pricePerLiter),
    amount: toNumberOrNull(input.amount),
  };

  const { data, error } = await supabase
    .from(TABLE)
    .upsert({
      tx_id: clean.txId,
      price_per_liter: clean.pricePerLiter,
      amount: clean.amount,
      updated_by: input.updatedBy ?? null,
      updated_at: new Date().toISOString(),
    })
    .select('tx_id, price_per_liter, amount')
    .single();

  if (error) {
    if (isMissingTableError(error)) {
      const local = readLocalOverrides();
      local[clean.txId] = clean;
      writeLocalOverrides(local);
      return clean;
    }
    throw new Error(error.message);
  }

  return mapDbRow(data as Record<string, unknown>);
}

export async function deleteFuelSaleOverride(txId: string): Promise<void> {
  const { error } = await supabase.from(TABLE).delete().eq('tx_id', txId);
  if (error) {
    if (isMissingTableError(error)) {
      const local = readLocalOverrides();
      delete local[txId];
      writeLocalOverrides(local);
      return;
    }
    throw new Error(error.message);
  }
}
