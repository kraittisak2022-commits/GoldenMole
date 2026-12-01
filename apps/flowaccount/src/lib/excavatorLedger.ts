import type {
  FaCategory,
  FaEmployee,
  FaFleetAsset,
  FaFleetLog,
  FaLedgerEntry,
  FaWorkPeriodSummary,
  LedgerPaidBy,
} from '../types';
import { formatMoney } from '../types';
import { buildExcavatorMonthlySummary, collectOverviewExcavators } from './excavatorSummary';
import { getFleetLogMonth, parseFleetLogMeta } from './fleetMeta';
import { isMonthKey } from './ledgerMonth';
import { dateForDay, daysInMonth } from './workSchedule';

export const EXCAVATOR_COST_CATEGORY_ID = 'cat-excavator-cost';
export const EXCAVATOR_COST_CATEGORY_NAME = 'ต้นทุนรถขุด';
export const EXCAVATOR_LEDGER_ID_PREFIX = 'excavator-live-';
export const EXCAVATOR_LEDGER_SOURCE_PREFIX = 'excavator-live:';

export function isDerivedExcavatorEntry(
  entry: Pick<FaLedgerEntry, 'id' | 'source' | 'sourceId'>,
): boolean {
  return (
    entry.source === 'fleet' &&
    (entry.id.startsWith(EXCAVATOR_LEDGER_ID_PREFIX) ||
      (entry.sourceId || '').startsWith(EXCAVATOR_LEDGER_SOURCE_PREFIX))
  );
}

export function resolveExcavatorCategoryId(
  categories?: Pick<FaCategory, 'id' | 'name' | 'archived'>[],
): string {
  if (!categories?.length) return EXCAVATOR_COST_CATEGORY_ID;
  if (categories.some((c) => c.id === EXCAVATOR_COST_CATEGORY_ID)) {
    return EXCAVATOR_COST_CATEGORY_ID;
  }
  const activeByName = categories.find(
    (c) => !c.archived && c.name.trim() === EXCAVATOR_COST_CATEGORY_NAME,
  );
  if (activeByName) return activeByName.id;
  const anyByName = categories.find((c) => c.name.trim() === EXCAVATOR_COST_CATEGORY_NAME);
  if (anyByName) return anyByName.id;
  return EXCAVATOR_COST_CATEGORY_ID;
}

export function collectExcavatorMonthKeys(fleetLogs: FaFleetLog[]): string[] {
  const months = new Set<string>();
  for (const log of fleetLogs) {
    const meta = parseFleetLogMeta(log.driverName);
    if (meta.kind !== 'excavator_daily') continue;
    const m = getFleetLogMonth(log);
    if (isMonthKey(m)) months.add(m);
  }
  return [...months].sort((a, b) => b.localeCompare(a));
}

export interface ExcavatorLedgerTarget {
  monthKey: string;
  assetId: string;
}

export function parseExcavatorLedgerSourceId(
  sourceId?: string | null,
): ExcavatorLedgerTarget | null {
  const raw = (sourceId || '').trim();
  if (!raw.startsWith(EXCAVATOR_LEDGER_SOURCE_PREFIX)) return null;
  const rest = raw.slice(EXCAVATOR_LEDGER_SOURCE_PREFIX.length);
  const sepIdx = rest.indexOf(':');
  if (sepIdx <= 0) return null;
  const monthKey = rest.slice(0, sepIdx);
  const assetId = rest.slice(sepIdx + 1).trim();
  if (!isMonthKey(monthKey) || !assetId) return null;
  return { monthKey, assetId };
}

export function resolveExcavatorMachinePaidBy(
  fleetLogs: FaFleetLog[],
  monthKey: string,
  assetId: string,
): LedgerPaidBy | null {
  const assigned = new Set<LedgerPaidBy>();
  for (const log of fleetLogs) {
    if (log.assetId !== assetId || getFleetLogMonth(log) !== monthKey) continue;
    const meta = parseFleetLogMeta(log.driverName);
    if (meta.kind !== 'excavator_daily') continue;
    if (meta.paidBy) assigned.add(meta.paidBy);
  }
  if (assigned.size === 1) return [...assigned][0];
  return null;
}

/**
 * Builds monthly per-machine cost ledger entries from excavator_daily fleet logs.
 * Includes machine rental + driver wage + driver OT (since daily_driver is excluded from Payroll)
 * and marks source='fleet' so Dashboard MonthlyOverview never double-counts into general expenses.
 */
export function buildExcavatorLedgerEntries(input: {
  fleetAssets: FaFleetAsset[];
  fleetLogs: FaFleetLog[];
  employees?: FaEmployee[];
  periodSummaries?: FaWorkPeriodSummary[];
  categories?: Pick<FaCategory, 'id' | 'name' | 'archived'>[];
  monthKey?: string;
}): FaLedgerEntry[] {
  const { fleetAssets, fleetLogs, employees = [], periodSummaries = [], categories } = input;
  const excavatorCategoryId = resolveExcavatorCategoryId(categories);

  const monthKeys =
    input.monthKey && isMonthKey(input.monthKey)
      ? [input.monthKey]
      : collectExcavatorMonthKeys(fleetLogs);

  const entries: FaLedgerEntry[] = [];

  for (const mKey of monthKeys) {
    const monthExcLogs = fleetLogs.filter(
      (l) => getFleetLogMonth(l) === mKey && parseFleetLogMeta(l.driverName).kind === 'excavator_daily',
    );
    if (monthExcLogs.length === 0) continue;

    const excavators = collectOverviewExcavators(fleetAssets, monthExcLogs);
    const summary = buildExcavatorMonthlySummary({
      monthKey: mKey,
      excavators,
      fleetLogs: monthExcLogs,
      employees,
      periodSummaries,
    });

    const lastDay = daysInMonth(mKey) || 30;
    const endOfMonthDate = dateForDay(mKey, lastDay);

    for (const machine of summary.machines) {
      if (machine.overviewTotal <= 0) continue;
      const costParts: string[] = [];
      if (machine.rentalTotal > 0) costParts.push(`ค่าเช่า ${formatMoney(machine.rentalTotal)}`);
      if (machine.driverTotal > 0) costParts.push(`ค่าคนขับ ${formatMoney(machine.driverTotal)}`);
      if (machine.driverOtAmount > 0) costParts.push(`OT ${formatMoney(machine.driverOtAmount)}`);
      const driverPart =
        machine.driverName && machine.driverName !== '—' && machine.driverName !== '-'
          ? `คนขับ: ${machine.driverName}`
          : '';
      const detailText = [costParts.join(' + '), driverPart].filter(Boolean).join(' · ');
      const detailSuffix = detailText ? ` (${detailText})` : '';
      const paidBy = resolveExcavatorMachinePaidBy(monthExcLogs, mKey, machine.asset.id);

      entries.push({
        id: `${EXCAVATOR_LEDGER_ID_PREFIX}${mKey}-${machine.asset.id}`,
        date: endOfMonthDate,
        description: `ต้นทุนรถขุด ${machine.asset.name} · ${formatMoney(machine.workedDays)} วัน${detailSuffix}`,
        categoryId: excavatorCategoryId,
        entryType: 'expense',
        quantity: machine.workedDays > 0 ? machine.workedDays : 1,
        amount: machine.overviewTotal,
        paidBy,
        source: 'fleet',
        sourceId: `${EXCAVATOR_LEDGER_SOURCE_PREFIX}${mKey}:${machine.asset.id}`,
        createdBy: 'fleet',
      });
    }
  }

  return entries;
}

export function mergeLedgerWithExcavator(
  ledgerEntries: FaLedgerEntry[],
  excavatorEntries: FaLedgerEntry[],
  categories?: Pick<FaCategory, 'id' | 'name' | 'archived'>[],
): FaLedgerEntry[] {
  const baseEntries = ledgerEntries.filter((e) => !isDerivedExcavatorEntry(e));
  const excavatorCategoryId = categories ? resolveExcavatorCategoryId(categories) : null;
  const aligned = excavatorCategoryId
    ? excavatorEntries.map((e) =>
        e.categoryId === excavatorCategoryId ? e : { ...e, categoryId: excavatorCategoryId },
      )
    : excavatorEntries;
  return [...baseEntries, ...aligned].sort((a, b) => b.date.localeCompare(a.date));
}
