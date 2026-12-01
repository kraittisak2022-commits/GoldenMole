import {
  buildGoldenMoleMonthSyncPlan,
  GOLDENMOLE_SYNC_MIN_MONTH_KEY,
  type GoldenMoleEmployeeRow,
  type GoldenMolePayrollTxRow,
  type GoldenMoleSyncMode,
  type GoldenMoleSyncStats,
} from '../lib/goldenMolePayroll';
import { isMonthKey } from '../lib/ledgerMonth';
import { supabase } from '../lib/supabase';
import { daysInMonth } from '../lib/workSchedule';
import { listEmployees } from './employees';
import { listSalaryAdvances } from './salaryAdvances';
import { listWorkLogs } from './workLogs';
import { listAllWorkPeriodSummaries, upsertWorkPeriodSummaries } from './workPeriodSummaries';

const PAGE_SIZE = 1000;
const BATCH_SIZE = 200;

const GM_EMP_COLUMNS =
  'id, name, nickname, type, base_wage, position, positions, inactive, salary_history';

const GM_TX_COLUMNS =
  'id, date, created_at, type, category, sub_category, description, amount, employee_id, employee_ids, driver_id, driver_name, driver_wage, vehicle_id, vehicle_name, labor_status, work_type, work_type_by_employee, ot_amount, ot_hours, ot_description, advance_amount, special_amount, leave_reason, leave_days';

export interface SyncGoldenMolePayrollResult {
  synced: boolean;
  stats: GoldenMoleSyncStats;
  upsertedWorkLogCount: number;
  deletedWorkLogCount: number;
  upsertedSummaryCount: number;
  upsertedAdvanceCount: number;
  createdEmployeeCount: number;
}

export function canSyncGoldenMolePayrollMonth(monthKey: string): boolean {
  return isMonthKey(monthKey) && monthKey >= GOLDENMOLE_SYNC_MIN_MONTH_KEY;
}

function monthQueryBounds(monthKey: string): { lookbackStart: string; end: string } {
  const [y, m] = monthKey.split('-').map(Number);
  const lookback = new Date(Date.UTC(y, m - 1, 1 - 14));
  const ly = lookback.getUTCFullYear();
  const lm = String(lookback.getUTCMonth() + 1).padStart(2, '0');
  const ld = String(lookback.getUTCDate()).padStart(2, '0');
  const lastDay = daysInMonth(monthKey) || 30;
  return {
    lookbackStart: `${ly}-${lm}-${ld}`,
    end: `${monthKey}-${String(lastDay).padStart(2, '0')}`,
  };
}

async function fetchGoldenMoleEmployees(): Promise<GoldenMoleEmployeeRow[]> {
  const { data, error } = await supabase
    .from('employees')
    .select(GM_EMP_COLUMNS)
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data || []) as GoldenMoleEmployeeRow[];
}

async function fetchGoldenMolePayrollTransactions(
  monthKey: string,
): Promise<GoldenMolePayrollTxRow[]> {
  const { lookbackStart, end } = monthQueryBounds(monthKey);
  const rows: GoldenMolePayrollTxRow[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('transactions')
      .select(GM_TX_COLUMNS)
      .in('category', ['Labor', 'Leave', 'Vehicle'])
      .gte('date', lookbackStart)
      .lte('date', end)
      .order('date', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw new Error(error.message);
    const page = (data || []) as GoldenMolePayrollTxRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }

  return rows;
}

/**
 * Fetches main-web GoldenMole `ค่าแรง/ลา` (`employees` + `transactions` in Labor/Leave/Vehicle)
 * and idempotently syncs work logs, leave records, OT/special/monthly summaries, and salary advances
 * into FlowAccount tables for the given month (`>= 2026-11`).
 */
export async function syncGoldenMolePayrollMonth(
  monthKey: string,
  opts?: { mode?: GoldenMoleSyncMode },
): Promise<SyncGoldenMolePayrollResult> {
  if (!canSyncGoldenMolePayrollMonth(monthKey)) {
    return {
      synced: false,
      stats: {
        monthKey,
        matchedEmployeeCount: 0,
        activeEmployeeCount: 0,
        workedDayRecords: 0,
        leaveDayRecords: 0,
        advanceRecords: 0,
        monthlySeededCount: 0,
      },
      upsertedWorkLogCount: 0,
      deletedWorkLogCount: 0,
      upsertedSummaryCount: 0,
      upsertedAdvanceCount: 0,
      createdEmployeeCount: 0,
    };
  }

  const [gmEmployees, transactions, faEmployees, existingWorkLogs, allPeriodSummaries, existingAdvances] =
    await Promise.all([
      fetchGoldenMoleEmployees(),
      fetchGoldenMolePayrollTransactions(monthKey),
      listEmployees({ includeInactive: true }),
      listWorkLogs({ monthKey }),
      listAllWorkPeriodSummaries(),
      listSalaryAdvances({ monthKey }),
    ]);

  const existingMonthSummaries = allPeriodSummaries.filter((s) =>
    s.periodKey.startsWith(`${monthKey}:`),
  );

  const plan = buildGoldenMoleMonthSyncPlan({
    monthKey,
    gmEmployees,
    faEmployees,
    transactions,
    existingWorkLogs,
    existingMonthSummaries,
    allPeriodSummaries,
    existingAdvances,
    mode: opts?.mode || 'auto',
  });

  if (plan.newEmployees.length > 0) {
    const empRows = plan.newEmployees.map((emp) => ({
      id: emp.id,
      name: emp.name,
      type: emp.type,
      base_pay: emp.basePay,
      inactive: emp.inactive,
    }));
    const { error } = await supabase.from('fa_employees').upsert(empRows, { onConflict: 'id' });
    if (error) throw new Error(error.message);
  }

  if (plan.workLogIdsToDelete.length > 0) {
    for (let i = 0; i < plan.workLogIdsToDelete.length; i += BATCH_SIZE) {
      const chunk = plan.workLogIdsToDelete.slice(i, i + BATCH_SIZE);
      const { error } = await supabase.from('fa_work_logs').delete().in('id', chunk);
      if (error) throw new Error(error.message);
    }
  }

  if (plan.workLogsToUpsert.length > 0) {
    for (let i = 0; i < plan.workLogsToUpsert.length; i += BATCH_SIZE) {
      const chunk = plan.workLogsToUpsert.slice(i, i + BATCH_SIZE).map((item) => ({
        id: item.id,
        work_date: item.workDate,
        employee_id: item.employeeId,
        work_days: item.workDays,
        amount: item.amount,
        ot_amount: item.otAmount,
        notes: item.notes,
      }));
      const { error } = await supabase
        .from('fa_work_logs')
        .upsert(chunk, { onConflict: 'employee_id,work_date' });
      if (error) throw new Error(error.message);
    }
  }

  if (plan.summariesToUpsert.length > 0) {
    await upsertWorkPeriodSummaries(plan.summariesToUpsert);
  }

  if (plan.advancesToUpsert.length > 0) {
    for (let i = 0; i < plan.advancesToUpsert.length; i += BATCH_SIZE) {
      const chunk = plan.advancesToUpsert.slice(i, i + BATCH_SIZE).map((adv) => ({
        id: adv.id,
        advance_date: adv.advanceDate,
        employee_id: adv.employeeId,
        employee_name: adv.employeeName,
        amount: adv.amount,
        notes: adv.notes,
      }));
      const { error } = await supabase
        .from('fa_salary_advances')
        .upsert(chunk, { onConflict: 'id' });
      if (error) throw new Error(error.message);
    }
  }

  return {
    synced: true,
    stats: plan.stats,
    upsertedWorkLogCount: plan.workLogsToUpsert.length,
    deletedWorkLogCount: plan.workLogIdsToDelete.length,
    upsertedSummaryCount: plan.summariesToUpsert.length,
    upsertedAdvanceCount: plan.advancesToUpsert.length,
    createdEmployeeCount: plan.newEmployees.length,
  };
}
