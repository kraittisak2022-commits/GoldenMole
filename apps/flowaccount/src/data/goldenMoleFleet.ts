import {
  buildGoldenMoleFleetMonthSyncPlan,
  canSyncGoldenMoleFleetMonth,
  type GoldenMoleFleetSyncStats,
  type GoldenMoleFleetTxRow,
  type GoldenMoleVehicleRow,
} from '../lib/goldenMoleFleet';
import type { GoldenMoleEmployeeRow, GoldenMoleSyncMode } from '../lib/goldenMolePayroll';
import { supabase } from '../lib/supabase';
import { daysInMonth } from '../lib/workSchedule';
import { listEmployees } from './employees';
import { listFleetAssets } from './fleetAssets';
import { listFleetLogs } from './fleetLogs';

export { canSyncGoldenMoleFleetMonth };

const PAGE_SIZE = 1000;
const BATCH_SIZE = 200;

const GM_VEHICLE_COLUMNS = 'id, name, default_driver_id, sort_order';

const GM_EMP_COLUMNS =
  'id, name, nickname, type, base_wage, position, positions, inactive, salary_history';

const GM_FLEET_TX_COLUMNS =
  'id, date, created_at, type, category, sub_category, description, amount, vehicle_id, vehicle_name, driver_id, driver_name, driver_wage, vehicle_wage, work_type, work_details, trip_billing_mode, per_car_trips, trip_count, per_car_cubic, total_cubic';

export interface SyncGoldenMoleFleetResult {
  synced: boolean;
  stats: GoldenMoleFleetSyncStats;
  upsertedLogCount: number;
  deletedLogCount: number;
  createdAssetCount: number;
}

function monthBounds(monthKey: string): { start: string; end: string } {
  const lastDay = daysInMonth(monthKey) || 30;
  return {
    start: `${monthKey}-01`,
    end: `${monthKey}-${String(lastDay).padStart(2, '0')}`,
  };
}

async function fetchGoldenMoleVehicles(): Promise<GoldenMoleVehicleRow[]> {
  const { data, error } = await supabase
    .from('vehicles')
    .select(GM_VEHICLE_COLUMNS)
    .order('sort_order', { ascending: true });
  if (error) throw new Error(error.message);
  return (data || []) as GoldenMoleVehicleRow[];
}

async function fetchGoldenMoleEmployees(): Promise<GoldenMoleEmployeeRow[]> {
  const { data, error } = await supabase
    .from('employees')
    .select(GM_EMP_COLUMNS)
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data || []) as GoldenMoleEmployeeRow[];
}

async function fetchGoldenMoleFleetTransactions(
  monthKey: string,
): Promise<GoldenMoleFleetTxRow[]> {
  const { start, end } = monthBounds(monthKey);
  const rows: GoldenMoleFleetTxRow[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('transactions')
      .select(GM_FLEET_TX_COLUMNS)
      .in('category', ['Vehicle', 'DailyLog'])
      .gte('date', start)
      .lte('date', end)
      .order('date', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw new Error(error.message);
    const page = (data || []) as GoldenMoleFleetTxRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }

  return rows;
}

/**
 * Fetches main-web GoldenMole `รายงาน > รายงานการใช้รถ` (`vehicles` + `employees` + `transactions`
 * in Vehicle/DailyLog) and idempotently syncs truck daily rentals and excavator daily usage into
 * FlowAccount `fa_fleet_assets` & `fa_fleet_logs` for the given month (`>= 2026-11`).
 */
export async function syncGoldenMoleFleetMonth(
  monthKey: string,
  opts?: { mode?: GoldenMoleSyncMode },
): Promise<SyncGoldenMoleFleetResult> {
  if (!canSyncGoldenMoleFleetMonth(monthKey)) {
    return {
      synced: false,
      stats: {
        monthKey,
        truckDayRecords: 0,
        excavatorDayRecords: 0,
        activeTruckCount: 0,
        activeExcavatorCount: 0,
        createdAssetCount: 0,
      },
      upsertedLogCount: 0,
      deletedLogCount: 0,
      createdAssetCount: 0,
    };
  }

  const [gmVehicles, gmEmployees, transactions, faAssets, existingFleetLogs, faEmployees] =
    await Promise.all([
      fetchGoldenMoleVehicles(),
      fetchGoldenMoleEmployees(),
      fetchGoldenMoleFleetTransactions(monthKey),
      listFleetAssets({ includeInactive: true }),
      listFleetLogs(),
      listEmployees({ includeInactive: true }),
    ]);

  const plan = buildGoldenMoleFleetMonthSyncPlan({
    monthKey,
    gmVehicles,
    gmEmployees,
    faAssets,
    faEmployees,
    transactions,
    existingFleetLogs,
    mode: opts?.mode || 'auto',
  });

  if (plan.newAssets.length > 0) {
    const assetRows = plan.newAssets.map((a) => ({
      id: a.id,
      name: a.name,
      daily_rate: a.dailyRate,
      inactive: a.inactive,
    }));
    const { error } = await supabase
      .from('fa_fleet_assets')
      .upsert(assetRows, { onConflict: 'id' });
    if (error) throw new Error(error.message);
  }

  if (plan.logIdsToDelete.length > 0) {
    for (let i = 0; i < plan.logIdsToDelete.length; i += BATCH_SIZE) {
      const chunk = plan.logIdsToDelete.slice(i, i + BATCH_SIZE);
      const { error } = await supabase.from('fa_fleet_logs').delete().in('id', chunk);
      if (error) throw new Error(error.message);
    }
  }

  if (plan.logsToUpsert.length > 0) {
    for (let i = 0; i < plan.logsToUpsert.length; i += BATCH_SIZE) {
      const chunk = plan.logsToUpsert.slice(i, i + BATCH_SIZE).map((item) => ({
        id: item.id,
        work_date: item.workDate,
        asset_id: item.assetId,
        driver_name: item.driverName,
        work_days: item.workDays,
        ot_amount: 0,
        income_amount: 0,
        total_cost: item.totalCost,
        daily_rate_snapshot: item.dailyRateSnapshot,
        asset_name_snapshot: item.assetNameSnapshot,
        ledger_entry_id: null,
      }));
      const { error } = await supabase
        .from('fa_fleet_logs')
        .upsert(chunk, { onConflict: 'id' });
      if (error) throw new Error(error.message);
    }
  }

  return {
    synced: true,
    stats: plan.stats,
    upsertedLogCount: plan.logsToUpsert.length,
    deletedLogCount: plan.logIdsToDelete.length,
    createdAssetCount: plan.newAssets.length,
  };
}
