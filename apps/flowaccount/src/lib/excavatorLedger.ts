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
import { getFleetLogHalf, getFleetLogMonth, parseFleetLogMeta } from './fleetMeta';
import { isMonthKey } from './ledgerMonth';
import { dateForDay, daysInMonth, type PayHalf } from './workSchedule';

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
  half?: PayHalf;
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
  const tail = rest.slice(sepIdx + 1).trim();
  if (!isMonthKey(monthKey) || !tail) return null;

  const secondSepIdx = tail.indexOf(':');
  if (secondSepIdx > 0) {
    const maybeHalf = tail.slice(0, secondSepIdx);
    const assetId = tail.slice(secondSepIdx + 1).trim();
    if ((maybeHalf === '1-15' || maybeHalf === '16-end') && assetId) {
      return { monthKey, half: maybeHalf, assetId };
    }
  }

  return { monthKey, assetId: tail };
}

export function resolveExcavatorMachinePaidBy(
  fleetLogs: FaFleetLog[],
  monthKey: string,
  assetId: string,
  half?: PayHalf,
): LedgerPaidBy | null {
  const assigned = new Set<LedgerPaidBy>();
  for (const log of fleetLogs) {
    if (log.assetId !== assetId || getFleetLogMonth(log) !== monthKey) continue;
    if (half && getFleetLogHalf(log) !== half) continue;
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
      const driverPart =
        machine.driverName && machine.driverName !== '—' && machine.driverName !== '-'
          ? `คนขับ: ${machine.driverName}`
          : '';

      if (machine.billingCycle === 'half_month') {
        const periods = [
          {
            breakdown: machine.p1,
            date: dateForDay(mKey, 15),
            label: 'งวด 1–15',
          },
          {
            breakdown: machine.p2,
            date: endOfMonthDate,
            label: `งวด 16–${lastDay}`,
          },
        ] as const;

        for (const { breakdown, date, label } of periods) {
          if (breakdown.combinedTotal <= 0) continue;
          const costParts: string[] = [];
          if (breakdown.rentalTotal > 0) costParts.push(`ค่าเช่า ${formatMoney(breakdown.rentalTotal)}`);
          if (breakdown.driverTotal > 0) costParts.push(`ค่าคนขับ ${formatMoney(breakdown.driverTotal)}`);
          if (breakdown.driverOtAmount > 0) costParts.push(`OT ${formatMoney(breakdown.driverOtAmount)}`);
          const detailText = [costParts.join(' + '), driverPart].filter(Boolean).join(' · ');
          const detailSuffix = detailText ? ` (${detailText})` : '';
          const paidBy = resolveExcavatorMachinePaidBy(
            monthExcLogs,
            mKey,
            machine.asset.id,
            breakdown.half,
          );

          entries.push({
            id: `${EXCAVATOR_LEDGER_ID_PREFIX}${mKey}-${breakdown.half}-${machine.asset.id}`,
            date,
            description: `ต้นทุนรถขุด ${machine.asset.name} (${label}) · ${formatMoney(breakdown.workedDays)} วัน${detailSuffix}`,
            categoryId: excavatorCategoryId,
            entryType: 'expense',
            quantity: breakdown.workedDays > 0 ? breakdown.workedDays : 1,
            amount: breakdown.combinedTotal,
            paidBy,
            source: 'fleet',
            sourceId: `${EXCAVATOR_LEDGER_SOURCE_PREFIX}${mKey}:${breakdown.half}:${machine.asset.id}`,
            createdBy: 'fleet',
          });
        }
        continue;
      }

      const costParts: string[] = [];
      if (machine.rentalTotal > 0) costParts.push(`ค่าเช่า ${formatMoney(machine.rentalTotal)}`);
      if (machine.driverTotal > 0) costParts.push(`ค่าคนขับ ${formatMoney(machine.driverTotal)}`);
      if (machine.driverOtAmount > 0) costParts.push(`OT ${formatMoney(machine.driverOtAmount)}`);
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
