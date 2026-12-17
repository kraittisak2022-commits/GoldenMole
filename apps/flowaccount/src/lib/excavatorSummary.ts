import { classifyFleetAsset, getFleetLogHalf, getFleetLogMonth, parseFleetLogMeta } from './fleetMeta';
import {
  isPeriodSummaryExcluded,
  monthlyPeriodKey,
  parseDailyPeriodMeta,
  parseMonthlyPeriodMeta,
} from './payrollMeta';
import { dateForDay, daysInMonth, periodKey, type PayHalf } from './workSchedule';
import type {
  FaCategory,
  FaEmployee,
  FaFleetAsset,
  FaFleetLog,
  FaLedgerEntry,
  FaWorkPeriodSummary,
} from '../types';

export const EXCAVATOR_PARTS_CATEGORY_ID = 'cat-excavator-parts';
export const EXCAVATOR_PARTS_CATEGORY_NAMES = [
  'อะไหล่รถแมคโค',
  'อะไหล่รถแมคโคร',
  'อะไหล่รถแม็คโคร',
  'อะไหล่รถแม็คโค',
] as const;

export function isExcavatorPartsCategory(
  cat?: Pick<FaCategory, 'id' | 'name'> | null,
): boolean {
  if (!cat) return false;
  if (cat.id === EXCAVATOR_PARTS_CATEGORY_ID) return true;
  const name = (cat.name || '').trim();
  return EXCAVATOR_PARTS_CATEGORY_NAMES.some((n) => n === name);
}

export function resolveExcavatorPartsCategoryIds(
  categories?: readonly Pick<FaCategory, 'id' | 'name'>[],
): Set<string> {
  const ids = new Set<string>([EXCAVATOR_PARTS_CATEGORY_ID]);
  for (const c of categories || []) {
    if (isExcavatorPartsCategory(c)) ids.add(c.id);
  }
  return ids;
}

export type ExcavatorBillingCycle = 'monthly' | 'half_month';

export function getExcavatorBillingCycle(
  asset: Pick<FaFleetAsset, 'id' | 'name'>,
  monthKey?: string,
): ExcavatorBillingCycle {
  if (monthKey && /^\d{4}-\d{2}$/.test(monthKey) && monthKey <= '2026-09') {
    return 'monthly';
  }
  if (asset.id === 'fleet-exc-sdlg') return 'half_month';
  const name = (asset.name || '').toLowerCase();
  if (name.includes('พ่อหลวงพูล') || name.includes('e6210h')) return 'half_month';
  return 'monthly';
}

export interface ExcavatorOwnerAdvanceItem {
  id: string;
  workDate: string;
  half: PayHalf;
  assetId: string;
  assetName: string;
  amount: number;
  description: string;
  ledgerEntryId: string | null;
  note: string;
}

export interface ExcavatorLedgerPartsItem {
  id: string;
  workDate: string;
  description: string;
  amount: number;
  quantity: number;
  categoryId: string;
}

export interface ExcavatorPeriodBreakdown {
  half: PayHalf;
  workedDays: number;
  /** Gross rental + driver wage before deducting driver wage (e.g. 4,700/day). */
  grossTotal: number;
  /** Vehicle rental before deducting owner advances (grossTotal - driverTotal, e.g. 4,000/day). */
  rentalTotal: number;
  /** Sum of company-paid advances/parts paid on behalf of the excavator owner in this half. */
  ownerAdvanceTotal: number;
  /** Net vehicle rental payable to owner after deducting owner advances (rentalTotal - ownerAdvanceTotal). */
  netRentalPayable: number;
  driverTotal: number;
  driverOtHours: number;
  driverOtAmount: number;
  combinedTotal: number;
}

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
  billingCycle: ExcavatorBillingCycle;
  driverName: string;
  driverRate: number;
  matchedEmployeeId: string | null;
  workedDays: number;
  /** Gross rental + driver wage before deducting driver wage (rentalTotal + driverTotal). */
  grossTotal: number;
  rentalTotal: number;
  /** Sum of company-paid advances/parts paid on behalf of the excavator owner in this month. */
  ownerAdvanceTotal: number;
  /** Individual owner-advance deduction items for this machine in this month. */
  ownerAdvances: ExcavatorOwnerAdvanceItem[];
  /** Net rental payable to owner after deducting owner advances (rentalTotal - ownerAdvanceTotal). */
  netRentalPayable: number;
  driverTotal: number;
  driverOtP1Hours: number;
  driverOtP1Amount: number;
  driverOtP2Hours: number;
  driverOtP2Amount: number;
  driverOtHours: number;
  driverOtAmount: number;
  /** Period 1 (days 1–15) breakdown */
  p1: ExcavatorPeriodBreakdown;
  /** Period 2 (days 16–end of month) breakdown */
  p2: ExcavatorPeriodBreakdown;
  /** Net payable machine rental + driver wage + driver OT (counted into Dashboard Overview fleet cost). */
  overviewTotal: number;
  /** Full net payable machine rental + driver wage + driver OT. */
  combinedTotal: number;
}

export interface ExcavatorMonthlyTotals {
  days: number;
  gross: number;
  rental: number;
  ownerAdvance: number;
  /** Unlinked อะไหล่รถแมคโค expenses from บัญชีบริษัท auto-deducted from monthly total. */
  partsDeduction: number;
  /** Combined deductions = ownerAdvance + partsDeduction. */
  totalDeduction: number;
  netRentalPayable: number;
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
  ownerAdvances: ExcavatorOwnerAdvanceItem[];
  unassignedParts: ExcavatorLedgerPartsItem[];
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
  ledgerEntries?: readonly FaLedgerEntry[];
  categories?: readonly Pick<FaCategory, 'id' | 'name'>[];
}): ExcavatorMonthlySummaryResult {
  const {
    monthKey,
    excavators,
    fleetLogs,
    employees,
    periodSummaries,
    ledgerEntries = [],
    categories,
  } = input;
  const numDays = daysInMonth(monthKey) || 31;

  const grid = new Map<string, ExcavatorGridCell>();
  const ownerAdvancesByAsset = new Map<string, ExcavatorOwnerAdvanceItem[]>();
  const allOwnerAdvances: ExcavatorOwnerAdvanceItem[] = [];
  const assetById = new Map(excavators.map((a) => [a.id, a]));
  const assetNameById = new Map(excavators.map((a) => [a.id, a.name]));
  const partsCategoryIds = resolveExcavatorPartsCategoryIds(categories);
  const partsLedgerIds = new Set(
    ledgerEntries
      .filter(
        (e) =>
          e.entryType === 'expense' &&
          e.source !== 'fleet' &&
          e.source !== 'payroll' &&
          e.date.startsWith(monthKey) &&
          partsCategoryIds.has(e.categoryId) &&
          Number(e.amount) > 0,
      )
      .map((e) => e.id),
  );

  for (const log of fleetLogs) {
    if (getFleetLogMonth(log) !== monthKey) continue;
    const meta = parseFleetLogMeta(log.driverName);
    if (meta.kind === 'excavator_daily') {
      grid.set(`${log.workDate}|${log.assetId}`, {
        log,
        rental: Number(log.totalCost) || 0,
        driverWage: Number(meta.driverWage) || 0,
        driver: meta.driver,
        workDays: Number(log.workDays) || 0,
      });
    } else if (meta.kind === 'excavator_owner_advance') {
      const amount = round2(Number(log.totalCost) || 0);
      if (amount <= 0) continue;
      const resolvedLedgerEntryId = meta.ledgerEntryId ?? log.ledgerEntryId ?? null;
      const targetAsset = assetById.get(log.assetId) ?? {
        id: log.assetId,
        name: log.assetNameSnapshot || log.assetId,
      };
      const isMonthlySandYard = getExcavatorBillingCycle(targetAsset, monthKey) !== 'half_month';
      // All อะไหล่รถแมคโค ledger items are deducted together once at the 4-car monthly table total
      // using their latest live บัญชีบริษัท amounts rather than stale per-car snapshots.
      if (isMonthlySandYard && resolvedLedgerEntryId && partsLedgerIds.has(resolvedLedgerEntryId)) {
        continue;
      }
      const item: ExcavatorOwnerAdvanceItem = {
        id: log.id,
        workDate: log.workDate,
        half: getFleetLogHalf(log),
        assetId: log.assetId,
        assetName: assetNameById.get(log.assetId) || log.assetNameSnapshot || log.assetId,
        amount,
        description: meta.description || 'สำรองจ่ายให้เจ้าของรถ',
        ledgerEntryId: resolvedLedgerEntryId,
        note: meta.note || '',
      };
      allOwnerAdvances.push(item);
      const list = ownerAdvancesByAsset.get(log.assetId);
      if (list) list.push(item);
      else ownerAdvancesByAsset.set(log.assetId, [item]);
    }
  }

  allOwnerAdvances.sort((a, b) => a.workDate.localeCompare(b.workDate) || a.id.localeCompare(b.id));

  const seenEmployeeIds = new Set<string>();

  const machines: ExcavatorMachineSummary[] = excavators.map((asset) => {
    const defaults = DEFAULT_DRIVER_BY_ASSET[asset.id] || { driver: '—', driverRate: 700 };
    const billingCycle = getExcavatorBillingCycle(asset, monthKey);
    let workedDays = 0;
    let rentalTotal = 0;
    let driverTotal = 0;
    let p1WorkedDays = 0;
    let p1RentalTotal = 0;
    let p1DriverTotal = 0;
    let p2WorkedDays = 0;
    let p2RentalTotal = 0;
    let p2DriverTotal = 0;
    let driverName = defaults.driver;

    for (let d = 1; d <= numDays; d += 1) {
      const cell = grid.get(`${dateForDay(monthKey, d)}|${asset.id}`);
      if (!cell) continue;
      const dayWorked = cell.rental > 0 ? (cell.workDays > 0 ? cell.workDays : 1) : 0;
      workedDays += dayWorked;
      rentalTotal += cell.rental;
      driverTotal += cell.driverWage;
      if (d <= 15) {
        p1WorkedDays += dayWorked;
        p1RentalTotal += cell.rental;
        p1DriverTotal += cell.driverWage;
      } else {
        p2WorkedDays += dayWorked;
        p2RentalTotal += cell.rental;
        p2DriverTotal += cell.driverWage;
      }
      if (cell.driver) driverName = cell.driver;
    }

    const driverRate =
      workedDays > 0
        ? driverTotal > 0
          ? round2(driverTotal / workedDays)
          : 0
        : defaults.driverRate;

    const matchedEmployee = resolveExcavatorDriverEmployee(driverName, employees);
    let ot = ZERO_OT;
    if (matchedEmployee && !seenEmployeeIds.has(matchedEmployee.id)) {
      seenEmployeeIds.add(matchedEmployee.id);
      ot = sumEmployeeMonthlyOt(matchedEmployee, monthKey, periodSummaries);
    }

    const machineAdvances = (ownerAdvancesByAsset.get(asset.id) || [])
      .slice()
      .sort((a, b) => a.workDate.localeCompare(b.workDate) || a.id.localeCompare(b.id));
    const p1OwnerAdvance = round2(
      machineAdvances.filter((a) => a.half === '1-15').reduce((s, a) => s + a.amount, 0),
    );
    const p2OwnerAdvance = round2(
      machineAdvances.filter((a) => a.half === '16-end').reduce((s, a) => s + a.amount, 0),
    );
    const ownerAdvanceTotal = round2(p1OwnerAdvance + p2OwnerAdvance);

    const roundedRental = round2(rentalTotal);
    const netRentalPayable = round2(roundedRental - ownerAdvanceTotal);
    const roundedDriver = round2(driverTotal);
    const grossTotal = round2(roundedRental + roundedDriver);
    const combinedTotal = round2(netRentalPayable + roundedDriver + ot.totalAmount);
    const overviewTotal = combinedTotal;

    const p1Rental = round2(p1RentalTotal);
    const p1NetRental = round2(p1Rental - p1OwnerAdvance);
    const p1Driver = round2(p1DriverTotal);
    const p1Gross = round2(p1Rental + p1Driver);
    const p2Rental = round2(p2RentalTotal);
    const p2NetRental = round2(p2Rental - p2OwnerAdvance);
    const p2Driver = round2(p2DriverTotal);
    const p2Gross = round2(p2Rental + p2Driver);
    const p1: ExcavatorPeriodBreakdown = {
      half: '1-15',
      workedDays: round2(p1WorkedDays),
      grossTotal: p1Gross,
      rentalTotal: p1Rental,
      ownerAdvanceTotal: p1OwnerAdvance,
      netRentalPayable: p1NetRental,
      driverTotal: p1Driver,
      driverOtHours: ot.p1Hours,
      driverOtAmount: ot.p1Amount,
      combinedTotal: round2(p1NetRental + p1Driver + ot.p1Amount),
    };
    const p2: ExcavatorPeriodBreakdown = {
      half: '16-end',
      workedDays: round2(p2WorkedDays),
      grossTotal: p2Gross,
      rentalTotal: p2Rental,
      ownerAdvanceTotal: p2OwnerAdvance,
      netRentalPayable: p2NetRental,
      driverTotal: p2Driver,
      driverOtHours: ot.p2Hours,
      driverOtAmount: ot.p2Amount,
      combinedTotal: round2(p2NetRental + p2Driver + ot.p2Amount),
    };

    return {
      asset,
      billingCycle,
      driverName,
      driverRate,
      matchedEmployeeId: matchedEmployee?.id ?? null,
      workedDays: round2(workedDays),
      grossTotal,
      rentalTotal: roundedRental,
      ownerAdvanceTotal,
      ownerAdvances: machineAdvances,
      netRentalPayable,
      driverTotal: roundedDriver,
      driverOtP1Hours: ot.p1Hours,
      driverOtP1Amount: ot.p1Amount,
      driverOtP2Hours: ot.p2Hours,
      driverOtP2Amount: ot.p2Amount,
      driverOtHours: ot.totalHours,
      driverOtAmount: ot.totalAmount,
      p1,
      p2,
      overviewTotal,
      combinedTotal,
    };
  });

  const linkedLedgerIds = new Set(
    allOwnerAdvances.map((a) => a.ledgerEntryId).filter(Boolean) as string[],
  );
  const unassignedParts: ExcavatorLedgerPartsItem[] = ledgerEntries
    .filter(
      (e) =>
        e.entryType === 'expense' &&
        e.source !== 'fleet' &&
        e.source !== 'payroll' &&
        e.date.startsWith(monthKey) &&
        partsCategoryIds.has(e.categoryId) &&
        Number(e.amount) > 0 &&
        !linkedLedgerIds.has(e.id),
    )
    .map((e) => ({
      id: e.id,
      workDate: e.date,
      description: e.description || 'อะไหล่รถแมคโค',
      amount: round2(Number(e.amount) || 0),
      quantity: Number(e.quantity) > 0 ? Number(e.quantity) : 1,
      categoryId: e.categoryId,
    }))
    .sort((a, b) => a.workDate.localeCompare(b.workDate) || a.id.localeCompare(b.id));

  const partsDeduction = round2(unassignedParts.reduce((s, item) => s + item.amount, 0));

  const rawTotals = machines.reduce<ExcavatorMonthlyTotals>(
    (acc, m) => ({
      days: round2(acc.days + m.workedDays),
      gross: round2(acc.gross + m.grossTotal),
      rental: round2(acc.rental + m.rentalTotal),
      ownerAdvance: round2(acc.ownerAdvance + m.ownerAdvanceTotal),
      partsDeduction: 0,
      totalDeduction: round2(acc.ownerAdvance + m.ownerAdvanceTotal),
      netRentalPayable: round2(acc.netRentalPayable + m.netRentalPayable),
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
      gross: 0,
      rental: 0,
      ownerAdvance: 0,
      partsDeduction: 0,
      totalDeduction: 0,
      netRentalPayable: 0,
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

  const netRentalAfterParts = round2(rawTotals.netRentalPayable - partsDeduction);
  const overviewAfterParts = round2(rawTotals.overviewTotal - partsDeduction);
  const totals: ExcavatorMonthlyTotals = {
    ...rawTotals,
    partsDeduction,
    totalDeduction: round2(rawTotals.ownerAdvance + partsDeduction),
    netRentalPayable: netRentalAfterParts,
    overviewTotal: overviewAfterParts,
    combined: overviewAfterParts,
  };

  return { grid, machines, ownerAdvances: allOwnerAdvances, unassignedParts, totals };
}
