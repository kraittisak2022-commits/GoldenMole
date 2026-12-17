import type {
  FaCategory,
  FaEmployee,
  FaEmployeeSalaryReview,
  FaFleetAsset,
  FaFleetLog,
  FaLedgerEntry,
  FaSalaryAdvance,
  FaWorkLog,
  FaWorkPeriodSummary,
} from '../types';
import { isFuelEntry, summarizeFuelEntries, type FuelSummary } from './fuelMeta';
import { buildExcavatorMonthlySummary, collectOverviewExcavators } from './excavatorSummary';
import { getFleetLogHalf, getFleetLogMonth, parseFleetLogMeta } from './fleetMeta';
import { resolveEmployeeBasePayForMonth } from './salaryReviews';
import {
  calcDailyPeriodTotals,
  calcMonthlyPeriodTotals,
  calcNightGuardOnlyTotals,
  isNightGuardOnlyEmployee,
  isPeriodSummaryExcluded,
  monthlyPeriodKey,
  parseDailyPeriodMeta,
  parseMonthlyPeriodMeta,
} from './payrollMeta';
import { dateForDay, daysForHalf, daysInMonth, periodKey } from './workSchedule';

export interface PayrollOverviewBucket {
  label: string;
  periodLabel: string;
  peopleCount: number;
  workDays: number | null;
  totalEarnings: number;
  advances: number;
  netPay: number;
}

export interface FleetOverviewBucket {
  label: string;
  detail: string;
  units: number;
  unitLabel: string;
  avgRate: number;
  totalCost: number;
}

export interface GeneralCategoryRow {
  categoryId: string;
  categoryName: string;
  count: number;
  amount: number;
  share: number;
}

export interface CostRankingRow {
  rank: number;
  key: 'fuel' | 'fleet' | 'payroll' | 'general';
  label: string;
  amount: number;
  share: number;
  avgPerDay: number;
  note: string;
  to: string;
}

export interface MonthlyOverview {
  monthKey: string;
  daysCount: number;
  grandTotal: number;
  payroll: {
    dailyP1: PayrollOverviewBucket;
    dailyP2: PayrollOverviewBucket;
    monthly: PayrollOverviewBucket;
    totalPeople: number;
    totalDays: number;
    totalEarnings: number;
    totalAdvances: number;
    totalNetPay: number;
  };
  fleet: {
    excavator: FleetOverviewBucket & {
      rentalCost: number;
      ownerAdvance: number;
      partsDeduction: number;
      partsCount: number;
      totalDeduction: number;
      netRentalPayable: number;
      driverOtHours: number;
      driverOtAmount: number;
      refDriverWage: number;
      machineCount: number;
    };
    truckDailyP1: FleetOverviewBucket;
    truckDailyP2: FleetOverviewBucket;
    truckTrips: FleetOverviewBucket;
    generalFleetCost: number;
    totalUnits: number;
    totalCost: number;
  };
  fuel: FuelSummary & {
    grossAmount: number;
    grossLiters: number;
    salesOutAmount: number;
    salesOutLiters: number;
    netAmount: number;
    netLiters: number;
  };
  general: {
    totalAmount: number;
    count: number;
    byCategory: GeneralCategoryRow[];
  };
  rankings: CostRankingRow[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildMonthlyOverview(input: {
  monthKey: string;
  ledger: FaLedgerEntry[];
  categories: FaCategory[];
  employees: FaEmployee[];
  workLogs: FaWorkLog[];
  periodSummaries: FaWorkPeriodSummary[];
  advances: FaSalaryAdvance[];
  salaryReviews?: FaEmployeeSalaryReview[];
  fleetAssets: FaFleetAsset[];
  fleetLogs: FaFleetLog[];
  fuelSalesAmount?: number;
  fuelSalesLiters?: number;
}): MonthlyOverview {
  const {
    monthKey,
    ledger,
    categories,
    employees,
    workLogs,
    periodSummaries,
    advances,
    salaryReviews = [],
    fleetAssets,
    fleetLogs,
  } = input;
  const daysCount = daysInMonth(monthKey) || 30;

  // --- 1. Payroll (Daily workers only — excludes excavator daily_driver; plus Monthly staff) ---
  const activeDaily = employees.filter((e) => !e.inactive && e.type === 'daily');
  const activeMonthly = employees.filter((e) => !e.inactive && e.type === 'monthly');

  const p1Key = periodKey(monthKey, '1-15');
  const p2Key = periodKey(monthKey, '16-end');
  const mKey = monthlyPeriodKey(monthKey);

  const summaryMap = new Map<string, FaWorkPeriodSummary>();
  for (const s of periodSummaries) {
    summaryMap.set(`${s.periodKey}|${s.employeeId}`, s);
  }

  const p1Dates = new Set(daysForHalf(monthKey, '1-15').map((d) => dateForDay(monthKey, d)));
  const p2Dates = new Set(daysForHalf(monthKey, '16-end').map((d) => dateForDay(monthKey, d)));

  const sumDailyHalf = (pKey: string, dateSet: Set<string>, label: string, periodLabel: string): PayrollOverviewBucket => {
    let workDays = 0;
    let totalEarnings = 0;
    let totalAdvances = 0;
    let netPay = 0;
    let activeInPeriod = 0;

    for (const emp of activeDaily) {
      const sumRow = summaryMap.get(`${pKey}|${emp.id}`);
      const dayExcluded = isPeriodSummaryExcluded(sumRow);
      if (dayExcluded && isNightGuardOnlyEmployee(emp)) continue;
      const meta = parseDailyPeriodMeta(sumRow?.notes);
      if (dayExcluded && round2(Number(meta.nightAmount) || 0) <= 0) continue;
      const empLogs = dayExcluded
        ? []
        : workLogs.filter((l) => l.employeeId === emp.id && dateSet.has(l.workDate));
      const adv = advances
        .filter((a) => a.employeeId === emp.id && dateSet.has(a.advanceDate))
        .reduce((s, a) => s + (Number(a.amount) || 0), 0);

      const t = dayExcluded
        ? calcNightGuardOnlyTotals(meta, adv)
        : calcDailyPeriodTotals({
            logs: empLogs,
            meta,
            specialAmount: sumRow?.specialAmount || 0,
            advanceAmount: adv,
          });

      if (empLogs.length > 0 || t.totalEarnings > 0 || adv > 0) {
        activeInPeriod += 1;
      }

      workDays += t.workedDays;
      totalEarnings += t.totalEarnings;
      totalAdvances += t.advanceAmount;
      netPay += t.netPay;
    }

    for (const emp of activeMonthly) {
      const sumRow = summaryMap.get(`${pKey}|${emp.id}`);
      if (!sumRow || isPeriodSummaryExcluded(sumRow)) continue;
      const meta = parseDailyPeriodMeta(sumRow.notes);
      const nightAmount = round2(Number(meta.nightAmount) || 0);
      if (nightAmount <= 0) continue;
      totalEarnings += nightAmount;
      netPay += nightAmount;
    }

    return {
      label,
      periodLabel,
      peopleCount: activeInPeriod,
      workDays: round2(workDays),
      totalEarnings: round2(totalEarnings),
      advances: round2(totalAdvances),
      netPay: round2(netPay),
    };
  };

  const dailyP1 = sumDailyHalf(p1Key, p1Dates, 'คนงานรายวัน งวดที่ 1', 'วันที่ 1 – 15');
  const dailyP2 = sumDailyHalf(p2Key, p2Dates, 'คนงานรายวัน งวดที่ 2', `วันที่ 16 – ${daysCount}`);

  let monthlyPeople = 0;
  let monthlyEarnings = 0;
  let monthlyAdvances = 0;
  let monthlyNet = 0;
  for (const emp of activeMonthly) {
    const sumRow = summaryMap.get(`${mKey}|${emp.id}`);
    if (isPeriodSummaryExcluded(sumRow)) continue;
    const hasMonthLog = workLogs.some((l) => l.employeeId === emp.id && l.workDate.startsWith(monthKey));
    if (!sumRow && !hasMonthLog) continue;
    monthlyPeople += 1;
    const meta = parseMonthlyPeriodMeta(sumRow?.notes);
    const adv = advances
      .filter((a) => a.employeeId === emp.id && a.advanceDate.startsWith(monthKey))
      .reduce((s, a) => s + (Number(a.amount) || 0), 0);
    const t = calcMonthlyPeriodTotals({
      basePay: resolveEmployeeBasePayForMonth(emp, monthKey, salaryReviews),
      meta,
      specialAmount: sumRow?.specialAmount || 0,
      advanceAmount: adv,
    });
    monthlyEarnings += t.totalEarnings;
    monthlyAdvances += t.advanceAmount;
    monthlyNet += t.netPay;
  }

  const monthlyBucket: PayrollOverviewBucket = {
    label: 'พนักงานประจำรายเดือน',
    periodLabel: 'ประจำเดือน',
    peopleCount: monthlyPeople,
    workDays: null,
    totalEarnings: round2(monthlyEarnings),
    advances: round2(monthlyAdvances),
    netPay: round2(monthlyNet),
  };

  const payrollTotalEarnings = round2(dailyP1.totalEarnings + dailyP2.totalEarnings + monthlyBucket.totalEarnings);
  const payrollTotalAdvances = round2(dailyP1.advances + dailyP2.advances + monthlyBucket.advances);
  const payrollTotalNetPay = round2(dailyP1.netPay + dailyP2.netPay + monthlyBucket.netPay);
  const payrollTotalDays = round2((dailyP1.workDays || 0) + (dailyP2.workDays || 0));
  const payrollTotalPeople = Math.max(dailyP1.peopleCount, dailyP2.peopleCount) + monthlyBucket.peopleCount;

  // --- 2. Fleet (Excavator rental + driver OT + Truck Daily P1/P2 + Truck Trips + General) ---
  const monthFleet = fleetLogs.filter((l) => getFleetLogMonth(l) === monthKey);
  const overviewExcavators = collectOverviewExcavators(fleetAssets, monthFleet);
  const excSummary = buildExcavatorMonthlySummary({
    monthKey,
    excavators: overviewExcavators,
    fleetLogs: monthFleet,
    employees,
    periodSummaries,
    ledgerEntries: ledger,
    categories,
  });

  let tdP1Days = 0;
  let tdP1Cost = 0;
  let tdP2Days = 0;
  let tdP2Cost = 0;
  let tripCount = 0;
  let tripCost = 0;
  let generalFleetCost = 0;

  for (const log of monthFleet) {
    const meta = parseFleetLogMeta(log.driverName);
    if (meta.kind === 'excavator_daily' || meta.kind === 'excavator_owner_advance') {
      continue;
    } else if (meta.kind === 'truck_daily') {
      if (getFleetLogHalf(log) === '1-15') {
        tdP1Days += Number(log.workDays) || 0;
        tdP1Cost += Number(log.totalCost) || 0;
      } else {
        tdP2Days += Number(log.workDays) || 0;
        tdP2Cost += Number(log.totalCost) || 0;
      }
    } else if (meta.kind === 'truck_trip') {
      tripCount += Number(log.workDays) || 0;
      tripCost += Number(log.totalCost) || 0;
    } else {
      generalFleetCost += Number(log.totalCost) || 0;
    }
  }

  const excavatorBucket = {
    label: 'รถขุดแม็คโคร (ค่าเช่า + ค่าคนขับ + OT)',
    detail: `รายเดือน (${excSummary.totals.activeMachineCount} คัน)`,
    units: excSummary.totals.days,
    unitLabel: 'วัน',
    avgRate:
      excSummary.totals.days > 0
        ? round2(excSummary.totals.overviewTotal / excSummary.totals.days)
        : 0,
    totalCost: excSummary.totals.overviewTotal,
    rentalCost: excSummary.totals.rental,
    ownerAdvance: excSummary.totals.ownerAdvance,
    partsDeduction: excSummary.totals.partsDeduction,
    partsCount: excSummary.unassignedParts.length,
    totalDeduction: excSummary.totals.totalDeduction,
    netRentalPayable: excSummary.totals.netRentalPayable,
    driverOtHours: excSummary.totals.driverOtHours,
    driverOtAmount: excSummary.totals.driverOtAmount,
    refDriverWage: excSummary.totals.driver,
    machineCount: excSummary.totals.activeMachineCount,
  };
  const truckDailyP1: FleetOverviewBucket = {
    label: 'รถบรรทุกเหมาวัน (งวด 1)',
    detail: 'วันที่ 1 – 15',
    units: round2(tdP1Days),
    unitLabel: 'วัน',
    avgRate: tdP1Days > 0 ? round2(tdP1Cost / tdP1Days) : 0,
    totalCost: round2(tdP1Cost),
  };
  const truckDailyP2: FleetOverviewBucket = {
    label: 'รถบรรทุกเหมาวัน (งวด 2)',
    detail: `วันที่ 16 – ${daysCount}`,
    units: round2(tdP2Days),
    unitLabel: 'วัน',
    avgRate: tdP2Days > 0 ? round2(tdP2Cost / tdP2Days) : 0,
    totalCost: round2(tdP2Cost),
  };
  const truckTrips: FleetOverviewBucket = {
    label: 'รถบรรทุกรายเที่ยว (งวด 1+2)',
    detail: 'ขนส่งรายเที่ยว รวม 2 งวด',
    units: round2(tripCount),
    unitLabel: 'เที่ยว',
    avgRate: tripCount > 0 ? round2(tripCost / tripCount) : 0,
    totalCost: round2(tripCost),
  };
  const fleetTotalCost = round2(
    excavatorBucket.totalCost + truckDailyP1.totalCost + truckDailyP2.totalCost + truckTrips.totalCost + generalFleetCost,
  );
  const fleetTotalUnits = round2(excavatorBucket.units + truckDailyP1.units + truckDailyP2.units + truckTrips.units);

  // --- 3. Fuel & General Expenses (from fa_ledger_entries — strictly partitioned, zero double count!) ---
  const monthLedger = ledger.filter((e) => e.date.startsWith(monthKey));
  const fuelSummary = summarizeFuelEntries(monthLedger.filter((e) => Number(e.amount) > 0));
  const fuelSalesOutAmount = round2(Math.max(0, Number(input.fuelSalesAmount) || 0));
  const fuelSalesOutLiters = round2(Math.max(0, Number(input.fuelSalesLiters) || 0));
  const fuelNetAmount = round2(fuelSummary.totalAmount - fuelSalesOutAmount);
  const fuelNetLiters = round2(fuelSummary.totalLiters - fuelSalesOutLiters);
  const fuel = {
    ...fuelSummary,
    grossAmount: fuelSummary.totalAmount,
    grossLiters: fuelSummary.totalLiters,
    salesOutAmount: fuelSalesOutAmount,
    salesOutLiters: fuelSalesOutLiters,
    netAmount: fuelNetAmount,
    netLiters: fuelNetLiters,
  };

  const catNameById = new Map(categories.map((c) => [c.id, c.name]));
  const generalRows = monthLedger.filter(
    (e) =>
      e.entryType === 'expense' &&
      Number(e.amount) > 0 &&
      !isFuelEntry(e) &&
      e.source !== 'payroll' &&
      e.source !== 'fleet',
  );
  const generalTotal = round2(generalRows.reduce((s, e) => s + (Number(e.amount) || 0), 0));

  const byCatMap = new Map<string, { count: number; amount: number }>();
  for (const row of generalRows) {
    const cur = byCatMap.get(row.categoryId) || { count: 0, amount: 0 };
    cur.count += 1;
    cur.amount += Number(row.amount) || 0;
    byCatMap.set(row.categoryId, cur);
  }
  const byCategory: GeneralCategoryRow[] = [...byCatMap.entries()]
    .map(([categoryId, agg]) => ({
      categoryId,
      categoryName: catNameById.get(categoryId) || categoryId,
      count: agg.count,
      amount: round2(agg.amount),
      share: generalTotal > 0 ? agg.amount / generalTotal : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  // --- 4. Grand Total & Cost Structure Ranking ---
  const grandTotal = round2(payrollTotalEarnings + fleetTotalCost + fuel.netAmount + generalTotal);

  const rawRankings: Omit<CostRankingRow, 'rank'>[] = [
    {
      key: 'fuel',
      label: 'ค่าน้ำมันเชื้อเพลิง',
      amount: fuel.netAmount,
      share: grandTotal > 0 ? fuel.netAmount / grandTotal : 0,
      avgPerDay: round2(fuel.netAmount / daysCount),
      note:
        fuel.salesOutAmount > 0
          ? `ยอดซื้อสุทธิ · ${fuel.netLiters.toLocaleString('th-TH')} ลิตร (ซื้อ ${fuel.grossAmount.toLocaleString('th-TH')} − ขายออก ${fuel.salesOutAmount.toLocaleString('th-TH')})`
          : fuel.totalLiters > 0
            ? `${fuel.totalLiters.toLocaleString('th-TH')} ลิตร (${fuel.count} รายการ)`
            : `${fuel.count} รายการ`,
      to: `/fuel?month=${encodeURIComponent(monthKey)}`,
    },
    {
      key: 'fleet',
      label: 'ต้นทุนรถแมคโครและรถดั๊ม',
      amount: fleetTotalCost,
      share: grandTotal > 0 ? fleetTotalCost / grandTotal : 0,
      avgPerDay: round2(fleetTotalCost / daysCount),
      note: `รถขุด ${excavatorBucket.machineCount} คัน (ค่าเช่า + ค่าคนขับ + OT) + รถบรรทุก`,
      to: `/fleet?month=${encodeURIComponent(monthKey)}`,
    },
    {
      key: 'payroll',
      label: 'ค่าแรง & เงินเดือนบุคลากร',
      amount: payrollTotalEarnings,
      share: grandTotal > 0 ? payrollTotalEarnings / grandTotal : 0,
      avgPerDay: round2(payrollTotalEarnings / daysCount),
      note: `คนงาน ${Math.max(dailyP1.peopleCount, dailyP2.peopleCount)} ท่าน + ประจำ ${monthlyBucket.peopleCount} ท่าน`,
      to: `/payroll?month=${encodeURIComponent(monthKey)}`,
    },
    {
      key: 'general',
      label: 'ค่าใช้จ่ายทั่วไป & อะไหล่',
      amount: generalTotal,
      share: grandTotal > 0 ? generalTotal / grandTotal : 0,
      avgPerDay: round2(generalTotal / daysCount),
      note: `${generalRows.length} รายการ (${byCategory.length} หมวดหมู่)`,
      to: `/ledger?month=${encodeURIComponent(monthKey)}`,
    },
  ];

  const rankings: CostRankingRow[] = rawRankings
    .sort((a, b) => b.amount - a.amount)
    .map((item, idx) => ({ ...item, rank: idx + 1 }));

  return {
    monthKey,
    daysCount,
    grandTotal,
    payroll: {
      dailyP1,
      dailyP2,
      monthly: monthlyBucket,
      totalPeople: payrollTotalPeople,
      totalDays: payrollTotalDays,
      totalEarnings: payrollTotalEarnings,
      totalAdvances: payrollTotalAdvances,
      totalNetPay: payrollTotalNetPay,
    },
    fleet: {
      excavator: excavatorBucket,
      truckDailyP1,
      truckDailyP2,
      truckTrips,
      generalFleetCost: round2(generalFleetCost),
      totalUnits: fleetTotalUnits,
      totalCost: fleetTotalCost,
    },
    fuel,
    general: {
      totalAmount: generalTotal,
      count: generalRows.length,
      byCategory,
    },
    rankings,
  };
}
