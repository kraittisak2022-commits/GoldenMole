import { sumLedgerTotals } from '../data/categories';
import type {
  EmployeeType,
  FaCategory,
  FaEmployee,
  FaEmployeeSalaryReview,
  FaFleetAsset,
  FaFleetLog,
  FaLedgerEntry,
  FaSalaryAdvance,
  FaWorkLog,
  FaWorkPeriodSummary,
  LedgerPaidBy,
  LedgerSource,
} from '../types';
import { resolveEmployeeBasePayForMonth } from './salaryReviews';
import {
  buildExcavatorMonthlySummary,
  collectOverviewExcavators,
  type ExcavatorLedgerPartsItem,
  type ExcavatorMachineSummary,
} from './excavatorSummary';
import {
  getFleetLogHalf,
  getFleetLogMonth,
  getTruckTypeLabel,
  parseFleetLogMeta,
} from './fleetMeta';
import { isFuelEntry, parseFuelMeta } from './fuelMeta';
import { sumPaidByTotals } from './ledgerPaidBy';
import { formatLedgerEntryDescription } from './ledgerPayer';
import { buildMonthlyOverview, type GeneralCategoryRow, type MonthlyOverview } from './overviewCalc';
import { buildPayrollLedgerEntries, mergeLedgerWithPayroll } from './payrollLedger';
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
import { dateForDay, daysForHalf, periodKey, type PayHalf } from './workSchedule';

export interface MonthlyPayrollDailyWorkerRow {
  employeeId: string;
  name: string;
  type: EmployeeType;
  basePay: number;
  p1Days: number;
  p2Days: number;
  totalDays: number;
  regularWage: number;
  otHours: number;
  otAmount: number;
  nightCount: number;
  nightAmount: number;
  specialAmount: number;
  totalEarnings: number;
  advances: number;
  netPay: number;
}

export interface MonthlyPayrollStaffRow {
  employeeId: string;
  name: string;
  position: string;
  basePay: number;
  positionAllowance: number;
  otAmount: number;
  otherIncome: number;
  totalEarnings: number;
  advances: number;
  netPay: number;
  paidBy: LedgerPaidBy | null;
  paid: boolean;
}

export interface MonthlyTruckDailySummaryRow {
  assetId: string;
  truckName: string;
  truckType: string;
  dailyRate: number;
  p1Days: number;
  p1Cost: number;
  p2Days: number;
  p2Cost: number;
  totalDays: number;
  totalCost: number;
}

export interface MonthlyTruckTripReportRow {
  id: string;
  workDate: string;
  half: PayHalf;
  truckName: string;
  truckType: string;
  driver: string;
  route: string;
  trips: number;
  ratePerTrip: number;
  totalCost: number;
  advance: number;
  note: string;
}

export interface MonthlyGeneralFleetReportRow {
  id: string;
  workDate: string;
  assetName: string;
  driver: string;
  workDays: number;
  otAmount: number;
  totalCost: number;
}

export interface MonthlyFuelPurchaseReportRow {
  id: string;
  date: string;
  description: string;
  vendor: string;
  fuelType: string;
  liters: number | null;
  pricePerLiter: number | null;
  amount: number;
  paidBy: LedgerPaidBy | null;
}

export interface MonthlyLedgerReportItem {
  id: string;
  date: string;
  description: string;
  categoryId: string;
  categoryName: string;
  source: LedgerSource;
  quantity: number;
  amount: number;
  paidBy: LedgerPaidBy | null;
}

export interface MonthlyGeneralCategoryGroup {
  categoryId: string;
  categoryName: string;
  count: number;
  totalAmount: number;
  share: number;
  items: MonthlyLedgerReportItem[];
}

export interface MonthlyTeamExpenseItem extends MonthlyLedgerReportItem {
  shareA: number;
  shareB: number;
}

export interface MonthlyTeamCategoryRow {
  categoryId: string;
  categoryName: string;
  amountA: number;
  amountB: number;
  amountAB: number;
  totalAssigned: number;
  shareA: number;
  shareB: number;
  count: number;
}

export interface MonthlyTeamABCategoryGroup {
  categoryId: string;
  categoryName: string;
  count: number;
  totalAmount: number;
  halfShare: number;
  items: MonthlyTeamExpenseItem[];
}

export interface MonthlyTeamReport {
  totals: {
    A: number;
    B: number;
    AB: number;
    halfAB: number;
    unset: number;
    shareA: number;
    shareB: number;
    assignedTotal: number;
    ledgerExpenseTotal: number;
    countA: number;
    countB: number;
    countAB: number;
    countUnset: number;
    assignedCount: number;
  };
  byCategory: MonthlyTeamCategoryRow[];
  abCategoryGroups: MonthlyTeamABCategoryGroup[];
  itemsA: MonthlyTeamExpenseItem[];
  itemsB: MonthlyTeamExpenseItem[];
  itemsAB: MonthlyTeamExpenseItem[];
  itemsUnset: MonthlyTeamExpenseItem[];
}

export interface MonthlyReportInput {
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
}

export interface MonthlyReportData {
  monthKey: string;
  overview: MonthlyOverview;
  ledgerReconciliation: {
    incomeTotal: number;
    expenseTotal: number;
    netBalance: number;
    entryCount: number;
  };
  payrollDetails: {
    dailyWorkers: MonthlyPayrollDailyWorkerRow[];
    monthlyStaff: MonthlyPayrollStaffRow[];
  };
  fleetDetails: {
    excavators: ExcavatorMachineSummary[];
    monthlyExcavators: ExcavatorMachineSummary[];
    halfMonthExcavators: ExcavatorMachineSummary[];
    partsItems: ExcavatorLedgerPartsItem[];
    partsDeduction: number;
    truckDailyRows: MonthlyTruckDailySummaryRow[];
    truckTripRows: MonthlyTruckTripReportRow[];
    generalFleetRows: MonthlyGeneralFleetReportRow[];
  };
  fuelDetails: {
    purchases: MonthlyFuelPurchaseReportRow[];
    salesOutLiters: number;
    salesOutAmount: number;
    netLiters: number;
    netAmount: number;
  };
  generalDetails: {
    byCategory: GeneralCategoryRow[];
    categoryGroups: MonthlyGeneralCategoryGroup[];
    items: MonthlyLedgerReportItem[];
  };
  teamReport: MonthlyTeamReport;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function byDateAsc<T extends { date: string; id: string }>(a: T, b: T): number {
  return a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
}

function byWorkDateAsc<T extends { workDate: string; id: string }>(a: T, b: T): number {
  return a.workDate.localeCompare(b.workDate) || a.id.localeCompare(b.id);
}

export function buildMonthlyReportData(input: MonthlyReportInput): MonthlyReportData {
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
    fuelSalesAmount,
    fuelSalesLiters,
  } = input;

  const payrollEntries = buildPayrollLedgerEntries({
    employees,
    workLogs,
    periodSummaries,
    salaryReviews,
    categories,
    monthKey,
  });

  const rawMonthLedger = ledger.filter((e) => e.date.startsWith(monthKey));
  const mergedMonthLedger = mergeLedgerWithPayroll(rawMonthLedger, payrollEntries, categories);

  const overview = buildMonthlyOverview({
    monthKey,
    ledger: mergedMonthLedger,
    categories,
    employees,
    workLogs,
    periodSummaries,
    advances,
    salaryReviews,
    fleetAssets,
    fleetLogs,
    fuelSalesAmount,
    fuelSalesLiters,
  });

  const ledgerSums = sumLedgerTotals(mergedMonthLedger);
  const ledgerReconciliation = {
    incomeTotal: round2(ledgerSums.incomeTotal),
    expenseTotal: round2(ledgerSums.expenseTotal),
    netBalance: round2(ledgerSums.incomeTotal - ledgerSums.expenseTotal),
    entryCount: ledgerSums.entryCount,
  };

  const catNameById = new Map(categories.map((c) => [c.id, c.name]));

  // --- 1. Payroll Per-Employee Details (daily workers only — excludes excavator daily_driver) ---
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

  const dailyWorkers: MonthlyPayrollDailyWorkerRow[] = [];
  for (const emp of activeDaily) {
    const rawP1Sum = summaryMap.get(`${p1Key}|${emp.id}`);
    const rawP2Sum = summaryMap.get(`${p2Key}|${emp.id}`);
    const isNightOnly = isNightGuardOnlyEmployee(emp);
    const p1Excluded = isPeriodSummaryExcluded(rawP1Sum);
    const p2Excluded = isPeriodSummaryExcluded(rawP2Sum);
    const rawP1Meta = parseDailyPeriodMeta(rawP1Sum?.notes);
    const rawP2Meta = parseDailyPeriodMeta(rawP2Sum?.notes);
    const p1NightOnly = p1Excluded && !isNightOnly && round2(Number(rawP1Meta.nightAmount) || 0) > 0;
    const p2NightOnly = p2Excluded && !isNightOnly && round2(Number(rawP2Meta.nightAmount) || 0) > 0;
    const p1Sum = p1Excluded && !p1NightOnly ? undefined : rawP1Sum;
    const p2Sum = p2Excluded && !p2NightOnly ? undefined : rawP2Sum;
    const p1Logs = p1Excluded
      ? []
      : workLogs.filter((l) => l.employeeId === emp.id && p1Dates.has(l.workDate));
    const p2Logs = p2Excluded
      ? []
      : workLogs.filter((l) => l.employeeId === emp.id && p2Dates.has(l.workDate));
    const p1Adv =
      p1Excluded && !p1NightOnly
        ? 0
        : advances
            .filter((a) => a.employeeId === emp.id && p1Dates.has(a.advanceDate))
            .reduce((s, a) => s + (Number(a.amount) || 0), 0);
    const p2Adv =
      p2Excluded && !p2NightOnly
        ? 0
        : advances
            .filter((a) => a.employeeId === emp.id && p2Dates.has(a.advanceDate))
            .reduce((s, a) => s + (Number(a.amount) || 0), 0);

    if (
      p1Logs.length === 0 &&
      p2Logs.length === 0 &&
      !p1Sum &&
      !p2Sum &&
      p1Adv === 0 &&
      p2Adv === 0
    ) {
      continue;
    }

    const t1 = p1NightOnly
      ? calcNightGuardOnlyTotals(rawP1Meta, p1Adv)
      : calcDailyPeriodTotals({
          logs: p1Logs,
          meta: parseDailyPeriodMeta(p1Sum?.notes),
          specialAmount: p1Sum?.specialAmount || 0,
          advanceAmount: p1Adv,
        });
    const t2 = p2NightOnly
      ? calcNightGuardOnlyTotals(rawP2Meta, p2Adv)
      : calcDailyPeriodTotals({
          logs: p2Logs,
          meta: parseDailyPeriodMeta(p2Sum?.notes),
          specialAmount: p2Sum?.specialAmount || 0,
          advanceAmount: p2Adv,
        });

    if (
      p1Logs.length === 0 &&
      p2Logs.length === 0 &&
      p1Adv === 0 &&
      p2Adv === 0 &&
      t1.totalEarnings === 0 &&
      t2.totalEarnings === 0
    ) {
      continue;
    }

    dailyWorkers.push({
      employeeId: emp.id,
      name: emp.name,
      type: emp.type,
      basePay: emp.basePay,
      p1Days: round2(t1.workedDays),
      p2Days: round2(t2.workedDays),
      totalDays: round2(t1.workedDays + t2.workedDays),
      regularWage: round2(t1.regularWage + t2.regularWage),
      otHours: round2(t1.otHours + t2.otHours),
      otAmount: round2(t1.otAmount + t2.otAmount),
      nightCount: round2(t1.nightCount + t2.nightCount),
      nightAmount: round2(t1.nightAmount + t2.nightAmount),
      specialAmount: round2(t1.specialAmount + t2.specialAmount),
      totalEarnings: round2(t1.totalEarnings + t2.totalEarnings),
      advances: round2(t1.advanceAmount + t2.advanceAmount),
      netPay: round2(t1.netPay + t2.netPay),
    });
  }

  for (const emp of activeMonthly) {
    const rawP1Sum = summaryMap.get(`${p1Key}|${emp.id}`);
    const rawP2Sum = summaryMap.get(`${p2Key}|${emp.id}`);
    const p1Sum = isPeriodSummaryExcluded(rawP1Sum) ? undefined : rawP1Sum;
    const p2Sum = isPeriodSummaryExcluded(rawP2Sum) ? undefined : rawP2Sum;
    const m1 = parseDailyPeriodMeta(p1Sum?.notes);
    const m2 = parseDailyPeriodMeta(p2Sum?.notes);
    const nightCount = round2((Number(m1.nightCount) || 0) + (Number(m2.nightCount) || 0));
    const nightAmount = round2((Number(m1.nightAmount) || 0) + (Number(m2.nightAmount) || 0));
    if (nightAmount <= 0) continue;

    dailyWorkers.push({
      employeeId: `${emp.id}:night`,
      name: `${emp.name} (ค่าคนนอนเฝ้าท่า)`,
      type: emp.type,
      basePay: 0,
      p1Days: 0,
      p2Days: 0,
      totalDays: 0,
      regularWage: 0,
      otHours: 0,
      otAmount: 0,
      nightCount,
      nightAmount,
      specialAmount: 0,
      totalEarnings: nightAmount,
      advances: 0,
      netPay: nightAmount,
    });
  }

  const monthlyStaff: MonthlyPayrollStaffRow[] = [];
  for (const emp of activeMonthly) {
    const sumRow = summaryMap.get(`${mKey}|${emp.id}`);
    if (isPeriodSummaryExcluded(sumRow)) continue;
    const hasMonthLog = workLogs.some(
      (l) => l.employeeId === emp.id && l.workDate.startsWith(monthKey),
    );
    if (!sumRow && !hasMonthLog) continue;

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

    monthlyStaff.push({
      employeeId: emp.id,
      name: emp.name,
      position: meta.position || 'พนักงานประจำ',
      basePay: round2(t.basePay),
      positionAllowance: round2(t.positionAllowance),
      otAmount: round2(t.otAmount),
      otherIncome: round2(t.otherIncome),
      totalEarnings: round2(t.totalEarnings),
      advances: round2(t.advanceAmount),
      netPay: round2(t.netPay),
      paidBy: meta.paidBy ?? null,
      paid: !!sumRow?.paid,
    });
  }

  // --- 2. Fleet Details ---
  const monthFleet = fleetLogs.filter((l) => getFleetLogMonth(l) === monthKey);
  const excSummary = buildExcavatorMonthlySummary({
    monthKey,
    excavators: collectOverviewExcavators(fleetAssets, monthFleet),
    fleetLogs: monthFleet,
    employees,
    periodSummaries,
    ledgerEntries: ledger,
    categories,
  });
  const activeExcavators = excSummary.machines.filter(
    (m) =>
      m.workedDays > 0 ||
      m.rentalTotal > 0 ||
      m.ownerAdvanceTotal > 0 ||
      m.driverOtAmount > 0 ||
      m.driverTotal > 0,
  );
  const monthlyExcavators = activeExcavators.filter((m) => m.billingCycle !== 'half_month');
  const halfMonthExcavators = activeExcavators.filter((m) => m.billingCycle === 'half_month');

  const assetById = new Map(fleetAssets.map((a) => [a.id, a]));
  const truckDailyMap = new Map<string, MonthlyTruckDailySummaryRow>();
  const truckTripRows: MonthlyTruckTripReportRow[] = [];
  const generalFleetRows: MonthlyGeneralFleetReportRow[] = [];

  for (const log of monthFleet.slice().sort(byWorkDateAsc)) {
    const meta = parseFleetLogMeta(log.driverName);
    const asset = assetById.get(log.assetId);
    const truckName = asset?.name || log.assetNameSnapshot || log.assetId;
    const fallbackRate = asset?.dailyRate || Number(log.dailyRateSnapshot) || 0;

    if (meta.kind === 'excavator_daily' || meta.kind === 'excavator_owner_advance') {
      continue;
    } else if (meta.kind === 'truck_daily') {
      const half = getFleetLogHalf(log);
      const days = Number(log.workDays) || 0;
      const cost = Number(log.totalCost) || 0;
      const cur = truckDailyMap.get(log.assetId) || {
        assetId: log.assetId,
        truckName,
        truckType:
          meta.truckType ||
          getTruckTypeLabel({ id: log.assetId, name: truckName, dailyRate: fallbackRate }),
        dailyRate: fallbackRate,
        p1Days: 0,
        p1Cost: 0,
        p2Days: 0,
        p2Cost: 0,
        totalDays: 0,
        totalCost: 0,
      };
      if (half === '1-15') {
        cur.p1Days = round2(cur.p1Days + days);
        cur.p1Cost = round2(cur.p1Cost + cost);
      } else {
        cur.p2Days = round2(cur.p2Days + days);
        cur.p2Cost = round2(cur.p2Cost + cost);
      }
      cur.totalDays = round2(cur.p1Days + cur.p2Days);
      cur.totalCost = round2(cur.p1Cost + cur.p2Cost);
      truckDailyMap.set(log.assetId, cur);
    } else if (meta.kind === 'truck_trip') {
      const trips = Number(log.workDays) || 0;
      const totalCost = round2(Number(log.totalCost) || 0);
      truckTripRows.push({
        id: log.id,
        workDate: log.workDate,
        half: getFleetLogHalf(log),
        truckName,
        truckType:
          meta.truckType ||
          getTruckTypeLabel({ id: log.assetId, name: truckName, dailyRate: fallbackRate }),
        driver: meta.driver || '—',
        route: meta.route || '—',
        trips: round2(trips),
        ratePerTrip: trips > 0 ? round2(totalCost / trips) : 0,
        totalCost,
        advance: round2(Number(meta.advance) || 0),
        note: meta.note || '',
      });
    } else {
      generalFleetRows.push({
        id: log.id,
        workDate: log.workDate,
        assetName: truckName,
        driver: meta.driver || '—',
        workDays: round2(Number(log.workDays) || 0),
        otAmount: round2(Number(log.otAmount) || 0),
        totalCost: round2(Number(log.totalCost) || 0),
      });
    }
  }

  // --- 3. Fuel Details ---
  const fuelPurchases: MonthlyFuelPurchaseReportRow[] = mergedMonthLedger
    .filter((e) => isFuelEntry(e) && Number(e.amount) > 0)
    .slice()
    .sort(byDateAsc)
    .map((entry) => {
      const meta = parseFuelMeta(entry);
      const amount = round2(Number(entry.amount) || 0);
      const pricePerLiter =
        meta.liters != null && meta.liters > 0 ? round2(amount / meta.liters) : null;
      return {
        id: entry.id,
        date: entry.date,
        description: formatLedgerEntryDescription(entry),
        vendor: meta.vendor,
        fuelType: meta.fuelType,
        liters: meta.liters,
        pricePerLiter,
        amount,
        paidBy: entry.paidBy ?? null,
      };
    });

  // --- 4. General Ledger Expense Details ---
  const generalItems: MonthlyLedgerReportItem[] = mergedMonthLedger
    .filter(
      (e) =>
        e.entryType === 'expense' &&
        Number(e.amount) > 0 &&
        !isFuelEntry(e) &&
        e.source !== 'payroll' &&
        e.source !== 'fleet',
    )
    .slice()
    .sort(byDateAsc)
    .map((e) => ({
      id: e.id,
      date: e.date,
      description: formatLedgerEntryDescription(e),
      categoryId: e.categoryId,
      categoryName: catNameById.get(e.categoryId) || e.categoryId,
      source: e.source,
      quantity: Number(e.quantity) > 0 ? Number(e.quantity) : 1,
      amount: round2(Number(e.amount) || 0),
      paidBy: e.paidBy ?? null,
    }));

  const generalItemsByCat = new Map<string, MonthlyLedgerReportItem[]>();
  for (const item of generalItems) {
    const list = generalItemsByCat.get(item.categoryId);
    if (list) list.push(item);
    else generalItemsByCat.set(item.categoryId, [item]);
  }

  const generalCategoryGroups: MonthlyGeneralCategoryGroup[] = overview.general.byCategory.map(
    (cat) => ({
      categoryId: cat.categoryId,
      categoryName: cat.categoryName,
      count: cat.count,
      totalAmount: cat.amount,
      share: cat.share,
      items: generalItemsByCat.get(cat.categoryId) || [],
    }),
  );

  // --- 5. Team Expenses Report (A, B, A และ B) ---
  const allExpenseEntries = mergedMonthLedger
    .filter((e) => e.entryType === 'expense' && Number(e.amount) > 0)
    .slice()
    .sort(byDateAsc);

  const paidByTotals = sumPaidByTotals(allExpenseEntries);

  const toTeamItem = (e: FaLedgerEntry): MonthlyTeamExpenseItem => {
    const amount = round2(Number(e.amount) || 0);
    const paidBy = e.paidBy ?? null;
    return {
      id: e.id,
      date: e.date,
      description: formatLedgerEntryDescription(e),
      categoryId: e.categoryId,
      categoryName: catNameById.get(e.categoryId) || e.categoryId,
      source: e.source,
      quantity: Number(e.quantity) > 0 ? Number(e.quantity) : 1,
      amount,
      paidBy,
      shareA: paidBy === 'A' ? amount : paidBy === 'AB' ? round2(amount / 2) : 0,
      shareB: paidBy === 'B' ? amount : paidBy === 'AB' ? round2(amount / 2) : 0,
    };
  };

  const itemsA = allExpenseEntries.filter((e) => e.paidBy === 'A').map(toTeamItem);
  const itemsB = allExpenseEntries.filter((e) => e.paidBy === 'B').map(toTeamItem);
  const itemsAB = allExpenseEntries.filter((e) => e.paidBy === 'AB').map(toTeamItem);
  const itemsUnset = allExpenseEntries.filter((e) => !e.paidBy).map(toTeamItem);

  const abByCatMap = new Map<string, { items: MonthlyTeamExpenseItem[]; sum: number }>();
  for (const item of itemsAB) {
    const cur = abByCatMap.get(item.categoryId) || { items: [], sum: 0 };
    cur.items.push(item);
    cur.sum += item.amount;
    abByCatMap.set(item.categoryId, cur);
  }

  const abCategoryGroups: MonthlyTeamABCategoryGroup[] = [...abByCatMap.entries()]
    .map(([categoryId, agg]) => {
      const totalAmount = round2(agg.sum);
      return {
        categoryId,
        categoryName: catNameById.get(categoryId) || categoryId,
        count: agg.items.length,
        totalAmount,
        halfShare: round2(totalAmount / 2),
        items: agg.items,
      };
    })
    .sort(
      (a, b) =>
        b.totalAmount - a.totalAmount || a.categoryName.localeCompare(b.categoryName, 'th'),
    );

  const teamCatMap = new Map<
    string,
    { amountA: number; amountB: number; amountAB: number; count: number }
  >();
  for (const e of allExpenseEntries) {
    if (e.paidBy !== 'A' && e.paidBy !== 'B' && e.paidBy !== 'AB') continue;
    const cur = teamCatMap.get(e.categoryId) || { amountA: 0, amountB: 0, amountAB: 0, count: 0 };
    const amt = Number(e.amount) || 0;
    if (e.paidBy === 'A') cur.amountA += amt;
    else if (e.paidBy === 'B') cur.amountB += amt;
    else cur.amountAB += amt;
    cur.count += 1;
    teamCatMap.set(e.categoryId, cur);
  }

  const teamByCategory: MonthlyTeamCategoryRow[] = [...teamCatMap.entries()]
    .map(([categoryId, agg]) => {
      const amountA = round2(agg.amountA);
      const amountB = round2(agg.amountB);
      const amountAB = round2(agg.amountAB);
      return {
        categoryId,
        categoryName: catNameById.get(categoryId) || categoryId,
        amountA,
        amountB,
        amountAB,
        totalAssigned: round2(amountA + amountB + amountAB),
        shareA: round2(amountA + amountAB / 2),
        shareB: round2(amountB + amountAB / 2),
        count: agg.count,
      };
    })
    .sort(
      (a, b) =>
        b.totalAssigned - a.totalAssigned || a.categoryName.localeCompare(b.categoryName, 'th'),
    );

  const teamReport: MonthlyTeamReport = {
    totals: {
      A: round2(paidByTotals.A),
      B: round2(paidByTotals.B),
      AB: round2(paidByTotals.AB),
      halfAB: round2(paidByTotals.AB / 2),
      unset: round2(paidByTotals.unset),
      shareA: round2(paidByTotals.shareA),
      shareB: round2(paidByTotals.shareB),
      assignedTotal: round2(paidByTotals.A + paidByTotals.B + paidByTotals.AB),
      ledgerExpenseTotal: round2(
        paidByTotals.A + paidByTotals.B + paidByTotals.AB + paidByTotals.unset,
      ),
      countA: itemsA.length,
      countB: itemsB.length,
      countAB: itemsAB.length,
      countUnset: itemsUnset.length,
      assignedCount: itemsA.length + itemsB.length + itemsAB.length,
    },
    byCategory: teamByCategory,
    abCategoryGroups,
    itemsA,
    itemsB,
    itemsAB,
    itemsUnset,
  };

  return {
    monthKey,
    overview,
    ledgerReconciliation,
    payrollDetails: {
      dailyWorkers,
      monthlyStaff,
    },
    fleetDetails: {
      excavators: activeExcavators,
      monthlyExcavators,
      halfMonthExcavators,
      partsItems: excSummary.unassignedParts,
      partsDeduction: excSummary.totals.partsDeduction,
      truckDailyRows: [...truckDailyMap.values()],
      truckTripRows,
      generalFleetRows,
    },
    fuelDetails: {
      purchases: fuelPurchases,
      salesOutLiters: overview.fuel.salesOutLiters,
      salesOutAmount: overview.fuel.salesOutAmount,
      netLiters: overview.fuel.netLiters,
      netAmount: overview.fuel.netAmount,
    },
    generalDetails: {
      byCategory: overview.general.byCategory,
      categoryGroups: generalCategoryGroups,
      items: generalItems,
    },
    teamReport,
  };
}
