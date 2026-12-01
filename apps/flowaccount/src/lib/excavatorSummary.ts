import { classifyFleetAsset, getFleetLogMonth, parseFleetLogMeta } from './fleetMeta';
import {
  isPeriodSummaryExcluded,
  monthlyPeriodKey,
  parseDailyPeriodMeta,
  parseMonthlyPeriodMeta,
} from './payrollMeta';
import { dateForDay, daysInMonth, periodKey } from './workSchedule';
import type { FaEmployee, FaFleetAsset, FaFleetLog, FaWorkPeriodSummary } from '../types';

export const DEFAULT_DRIVER_BY_ASSET: Record<string, { driver: string; driverRate: number }> = {
  'fleet-exc-golden': { driver: 'ลุงสมจิตร', driverRate: 700 },
  'fleet-exc-yak': { driver: 'นุ', driverRate: 650 },
  'fleet-exc-hulk': { driver: 'ลุงศักดิ์', driverRate: 800 },
  'fleet-exc-titan': { driver: 'โอเว่น', driverRate: 800 },
  'fleet-exc-sdlg': { driver: 'พี่นิก', driverRate: 700 },
};

export interface ExcavatorGridCell {
  log: FaFleetLog;
  rental: number;
  driverWage: number;
  driver: string;
  workDays: number;
}

export interface DriverMonthlyOt {
  p1Hours: number;
  p1Amount: number;
  p2Hours: number;
  p2Amount: number;
  totalHours: number;
  totalAmount: number;
}

export interface ExcavatorMachineSummary {
  asset: FaFleetAsset;
  driverName: string;
  driverRate: number;
  matchedEmployeeId: string | null;
  workedDays: number;
  rentalTotal: number;
  driverTotal: number;
  driverOtP1Hours: number;
  driverOtP1Amount: number;
  driverOtP2Hours: number;
  driverOtP2Amount: number;
  driverOtHours: number;
  driverOtAmount: number;
  /** Machine rental + driver wage + driver OT (counted into Dashboard Overview fleet cost). */
  overviewTotal: number;
  /** Full machine rental + driver wage + driver OT. */
  combinedTotal: number;
}

export interface ExcavatorMonthlyTotals {
  days: number;
  rental: number;
  driver: number;
  driverOtP1Hours: number;
  driverOtP1Amount: number;
  driverOtP2Hours: number;
  driverOtP2Amount: number;
  driverOtHours: number;
  driverOtAmount: number;
  overviewTotal: number;
  combined: number;
  activeMachineCount: number;
}

export interface ExcavatorMonthlySummaryResult {
  grid: Map<string, ExcavatorGridCell>;
  machines: ExcavatorMachineSummary[];
  totals: ExcavatorMonthlyTotals;
}

const ZERO_OT: DriverMonthlyOt = {
  p1Hours: 0,
  p1Amount: 0,
  p2Hours: 0,
  p2Amount: 0,
  totalHours: 0,
  totalAmount: 0,
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function normalizeDriverName(name: string): string {
  return (name || '')
    .replace(/พี่่นิก/g, 'พี่นิก')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveExcavatorDriverEmployee(
  driverName: string,
  employees: FaEmployee[],
): FaEmployee | null {
  const target = normalizeDriverName(driverName);
  if (!target || target === '-' || target === '—') return null;

  const matches = employees.filter((e) => normalizeDriverName(e.name) === target);
  if (matches.length === 0) return null;

  return (
    matches.find((e) => !e.inactive && e.type === 'daily_driver') ||
    matches.find((e) => !e.inactive) ||
    matches.find((e) => e.type === 'daily_driver') ||
    matches[0]
  );
}

export function sumEmployeeMonthlyOt(
  employee: FaEmployee | null,
  monthKey: string,
  periodSummaries: FaWorkPeriodSummary[],
): DriverMonthlyOt {
  if (!employee) return ZERO_OT;

  const p1Key = periodKey(monthKey, '1-15');
  const p2Key = periodKey(monthKey, '16-end');
  const mKey = monthlyPeriodKey(monthKey);

  let p1Hours = 0;
  let p1Amount = 0;
  let p2Hours = 0;
  let p2Amount = 0;
  let monthlyOt = 0;

  for (const s of periodSummaries) {
    if (s.employeeId !== employee.id) continue;
    if (isPeriodSummaryExcluded(s)) continue;
    if (s.periodKey === p1Key) {
      const meta = parseDailyPeriodMeta(s.notes);
      p1Hours += meta.otHours;
      p1Amount += meta.otAmount;
    } else if (s.periodKey === p2Key) {
      const meta = parseDailyPeriodMeta(s.notes);
      p2Hours += meta.otHours;
      p2Amount += meta.otAmount;
    } else if (employee.type === 'monthly' && s.periodKey === mKey) {
      const meta = parseMonthlyPeriodMeta(s.notes);
      monthlyOt += meta.otAmount;
    }
  }

  return {
    p1Hours: round2(p1Hours),
    p1Amount: round2(p1Amount),
    p2Hours: round2(p2Hours),
    p2Amount: round2(p2Amount),
    totalHours: round2(p1Hours + p2Hours),
    totalAmount: round2(p1Amount + p2Amount + monthlyOt),
  };
}

/**
 * Collect excavator assets for overview calculation: active excavator assets
 * plus any excavator asset referenced by logs in the target month.
 */
export function collectOverviewExcavators(
  fleetAssets: FaFleetAsset[],
  monthFleetLogs: FaFleetLog[],
): FaFleetAsset[] {
  const byId = new Map<string, FaFleetAsset>();
  for (const asset of fleetAssets) {
    if (!asset.inactive && classifyFleetAsset(asset) === 'excavator') {
      byId.set(asset.id, asset);
    }
  }

  const allAssetsById = new Map(fleetAssets.map((a) => [a.id, a]));
  for (const log of monthFleetLogs) {
    const meta = parseFleetLogMeta(log.driverName);
    if (meta.kind !== 'excavator_daily') continue;
    if (byId.has(log.assetId)) continue;
    const known = allAssetsById.get(log.assetId);
    byId.set(
      log.assetId,
      known || {
        id: log.assetId,
        name: log.assetNameSnapshot || log.assetId,
        dailyRate: Number(log.dailyRateSnapshot) || 0,
        inactive: false,
      },
    );
  }

  return [...byId.values()];
}

export function buildExcavatorMonthlySummary(input: {
  monthKey: string;
  excavators: FaFleetAsset[];
  fleetLogs: FaFleetLog[];
  employees: FaEmployee[];
  periodSummaries: FaWorkPeriodSummary[];
}): ExcavatorMonthlySummaryResult {
  const { monthKey, excavators, fleetLogs, employees, periodSummaries } = input;
  const numDays = daysInMonth(monthKey) || 31;

  const grid = new Map<string, ExcavatorGridCell>();
  for (const log of fleetLogs) {
    if (getFleetLogMonth(log) !== monthKey) continue;
    const meta = parseFleetLogMeta(log.driverName);
    if (meta.kind !== 'excavator_daily') continue;
    grid.set(`${log.workDate}|${log.assetId}`, {
      log,
      rental: Number(log.totalCost) || 0,
      driverWage: Number(meta.driverWage) || 0,
      driver: meta.driver,
      workDays: Number(log.workDays) || 0,
    });
  }

  const seenEmployeeIds = new Set<string>();

  const machines: ExcavatorMachineSummary[] = excavators.map((asset) => {
    const defaults = DEFAULT_DRIVER_BY_ASSET[asset.id] || { driver: '—', driverRate: 700 };
    let workedDays = 0;
    let rentalTotal = 0;
    let driverTotal = 0;
    let driverName = defaults.driver;
    let driverRate = defaults.driverRate;

    for (let d = 1; d <= numDays; d += 1) {
      const cell = grid.get(`${dateForDay(monthKey, d)}|${asset.id}`);
      if (!cell) continue;
      if (cell.rental > 0) {
        workedDays += cell.workDays > 0 ? cell.workDays : 1;
      }
      rentalTotal += cell.rental;
      driverTotal += cell.driverWage;
      if (cell.driver) driverName = cell.driver;
      if (cell.driverWage > 0) driverRate = cell.driverWage;
    }

    const matchedEmployee = resolveExcavatorDriverEmployee(driverName, employees);
    let ot = ZERO_OT;
    if (matchedEmployee && !seenEmployeeIds.has(matchedEmployee.id)) {
      seenEmployeeIds.add(matchedEmployee.id);
      ot = sumEmployeeMonthlyOt(matchedEmployee, monthKey, periodSummaries);
    }

    const roundedRental = round2(rentalTotal);
    const roundedDriver = round2(driverTotal);
    const combinedTotal = round2(roundedRental + roundedDriver + ot.totalAmount);
    const overviewTotal = combinedTotal;

    return {
      asset,
      driverName,
      driverRate,
      matchedEmployeeId: matchedEmployee?.id ?? null,
      workedDays: round2(workedDays),
      rentalTotal: roundedRental,
      driverTotal: roundedDriver,
      driverOtP1Hours: ot.p1Hours,
      driverOtP1Amount: ot.p1Amount,
      driverOtP2Hours: ot.p2Hours,
      driverOtP2Amount: ot.p2Amount,
      driverOtHours: ot.totalHours,
      driverOtAmount: ot.totalAmount,
      overviewTotal,
      combinedTotal,
    };
  });

  const totals = machines.reduce<ExcavatorMonthlyTotals>(
    (acc, m) => ({
      days: round2(acc.days + m.workedDays),
      rental: round2(acc.rental + m.rentalTotal),
      driver: round2(acc.driver + m.driverTotal),
      driverOtP1Hours: round2(acc.driverOtP1Hours + m.driverOtP1Hours),
      driverOtP1Amount: round2(acc.driverOtP1Amount + m.driverOtP1Amount),
      driverOtP2Hours: round2(acc.driverOtP2Hours + m.driverOtP2Hours),
      driverOtP2Amount: round2(acc.driverOtP2Amount + m.driverOtP2Amount),
      driverOtHours: round2(acc.driverOtHours + m.driverOtHours),
      driverOtAmount: round2(acc.driverOtAmount + m.driverOtAmount),
      overviewTotal: round2(acc.overviewTotal + m.overviewTotal),
      combined: round2(acc.combined + m.combinedTotal),
      activeMachineCount:
        acc.activeMachineCount +
        (m.workedDays > 0 || m.rentalTotal > 0 || m.driverTotal > 0 || m.driverOtAmount > 0 ? 1 : 0),
    }),
    {
      days: 0,
      rental: 0,
      driver: 0,
      driverOtP1Hours: 0,
      driverOtP1Amount: 0,
      driverOtP2Hours: 0,
      driverOtP2Amount: 0,
      driverOtHours: 0,
      driverOtAmount: 0,
      overviewTotal: 0,
      combined: 0,
      activeMachineCount: 0,
    },
  );

  return { grid, machines, totals };
}
