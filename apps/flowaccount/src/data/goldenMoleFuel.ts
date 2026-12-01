import { supabase } from '../lib/supabase';
import {
  buildGoldenMoleFuelPurchaseSyncPlan,
  canSyncGoldenMoleFuelPurchasesMonth,
  GOLDENMOLE_FUEL_SALES_MONTH_KEY,
  isGoldenMoleFuelSalesMonth,
  transformGoldenMoleFuelRows,
  type GoldenMoleFuelDbRow,
  type GoldenMoleFuelPurchaseSyncStats,
  type GoldenMoleFuelRecord,
  type GoldenMoleVehicleRow,
} from '../lib/goldenMoleFuel';
import type { GoldenMoleSyncMode } from '../lib/goldenMolePayroll';
import { listLedgerEntries } from './ledger';

export { canSyncGoldenMoleFuelPurchasesMonth, isGoldenMoleFuelSalesMonth };

const PAGE_SIZE = 1000;
const BATCH_SIZE = 200;
const FUEL_TX_COLUMNS =
  'id, date, type, category, sub_category, description, amount, vehicle_id, vehicle_name, quantity, unit, unit_price, work_type, work_details, fuel_type, fuel_movement, fuel_tank, created_at';

export interface SyncGoldenMoleFuelPurchasesResult {
  synced: boolean;
  stats: GoldenMoleFuelPurchaseSyncStats;
  upsertedCount: number;
  deletedCount: number;
}

function monthDateBounds(monthKey: string): { start: string; end: string } {
  const [y, m] = monthKey.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    start: `${monthKey}-01`,
    end: `${monthKey}-${String(lastDay).padStart(2, '0')}`,
  };
}

async function fetchVehicleCatalog(): Promise<GoldenMoleVehicleRow[]> {
  const { data, error } = await supabase.from('vehicles').select('id, name');
  if (error || !data) return [];
  return data
    .map((row) => ({
      id: String((row as Record<string, unknown>).id ?? '').trim(),
      name: String((row as Record<string, unknown>).name ?? '').trim(),
    }))
    .filter((v) => v.id && v.name);
}

async function fetchFuelTransactionsForMonth(monthKey: string): Promise<GoldenMoleFuelDbRow[]> {
  const { start, end } = monthDateBounds(monthKey);
  const rows: GoldenMoleFuelDbRow[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('transactions')
      .select(FUEL_TX_COLUMNS)
      .eq('category', 'Fuel')
      .eq('type', 'Expense')
      .gte('date', start)
      .lte('date', end)
      .order('date', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) {
      throw new Error(error.message);
    }

    const page = (data || []) as GoldenMoleFuelDbRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }

  return rows;
}

/**
 * Fetches fuel sales-out transactions from the main GoldenMole database (`transactions` + `vehicles`)
 * for the given month (`>= 2026-10`) and keeps only นายกเบิก and รถสิบล้อ(นายก).
 */
export async function listGoldenMoleFuelRecords(
  monthKey: string = GOLDENMOLE_FUEL_SALES_MONTH_KEY,
): Promise<GoldenMoleFuelRecord[]> {
  const [rows, catalog] = await Promise.all([
    fetchFuelTransactionsForMonth(monthKey),
    fetchVehicleCatalog(),
  ]);
  return transformGoldenMoleFuelRows(rows, catalog, monthKey);
}

/**
 * Fetches main-web GoldenMole main-tank `StockIn` fuel deliveries for `monthKey >= 2026-11`
 * and idempotently syncs them into `fa_ledger_entries` (`cat-fuel`) while preserving
 * accountant-edited vendor names, invoice amounts, payers, and `paid_by` values.
 */
export async function syncGoldenMoleFuelPurchasesMonth(
  monthKey: string,
  opts?: { mode?: GoldenMoleSyncMode },
): Promise<SyncGoldenMoleFuelPurchasesResult> {
  if (!canSyncGoldenMoleFuelPurchasesMonth(monthKey)) {
    return {
      synced: false,
      stats: {
        monthKey,
        stockInRecords: 0,
        totalLiters: 0,
        unpricedRecords: 0,
      },
      upsertedCount: 0,
      deletedCount: 0,
    };
  }

  const [transactions, existingLedgerEntries] = await Promise.all([
    fetchFuelTransactionsForMonth(monthKey),
    listLedgerEntries(),
  ]);

  const plan = buildGoldenMoleFuelPurchaseSyncPlan({
    monthKey,
    transactions,
    existingLedgerEntries,
    mode: opts?.mode || 'auto',
  });

  if (plan.entryIdsToDelete.length > 0) {
    for (let i = 0; i < plan.entryIdsToDelete.length; i += BATCH_SIZE) {
      const chunk = plan.entryIdsToDelete.slice(i, i + BATCH_SIZE);
      const { error } = await supabase.from('fa_ledger_entries').delete().in('id', chunk);
      if (error) throw new Error(error.message);
    }
  }

  if (plan.entriesToUpsert.length > 0) {
    for (let i = 0; i < plan.entriesToUpsert.length; i += BATCH_SIZE) {
      const chunk = plan.entriesToUpsert.slice(i, i + BATCH_SIZE).map((item) => ({
        id: item.id,
        date: item.date,
        description: item.description,
        category_id: item.categoryId,
        entry_type: item.entryType,
        quantity: item.quantity,
        amount: item.amount,
        paid_by: item.paidBy,
        source: item.source,
        source_id: item.sourceId,
        created_by: item.createdBy,
      }));
      const { error } = await supabase
        .from('fa_ledger_entries')
        .upsert(chunk, { onConflict: 'id' });
      if (error) throw new Error(error.message);
    }
  }

  return {
    synced: true,
    stats: plan.stats,
    upsertedCount: plan.entriesToUpsert.length,
    deletedCount: plan.entryIdsToDelete.length,
  };
}
