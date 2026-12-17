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
} from '../types';
import {
  resolveExcavatorMachinePaidBy,
  resolveShippingCategoryId,
  SHIPPING_CATEGORY_NAME,
  TRUCK_TRIP_LEDGER_ID_PREFIX,
} from './excavatorLedger';
import { buildExcavatorMonthlySummary, collectOverviewExcavators } from './excavatorSummary';
import {
  getFleetLogMonth,
  getTruckTypeLabel,
  parseFleetLogMeta,
} from './fleetMeta';
import { isFuelEntry, parseFuelMeta } from './fuelMeta';
import { formatThaiShortDate, isMonthKey, localTodayIso } from './ledgerMonth';
import { formatLedgerEntryDescription, type LedgerPayerResolveContext } from './ledgerPayer';
import { SALARY_CATEGORY_ID } from './payrollLedger';
import {
  buildFullPeriodNightDays,
  calcDailyPeriodTotals,
  calcMonthlyPeriodTotals,
  calcNightGuardOnlyTotals,
  isLeaveLog,
  isNightGuardOnlyEmployee,
  isPeriodSummaryExcluded,
  monthlyPeriodKey,
  parseDailyPeriodMeta,
  parseMonthlyPeriodMeta,
  type DailyPeriodMeta,
} from './payrollMeta';
import { applySalaryReviewsForMonth } from './salaryReviews';
import { dateForDay, daysForHalf, daysInMonth, periodKey, type PayHalf } from './workSchedule';

export type PartnerBSectionKey = 'general' | 'payroll' | 'fleet' | 'fuel';

export interface PartnerBItemOverride {
  /** For default-AB items: set false to hide. For opt-in items (e.g. unassigned dump trucks): set true to include. */
  included?: boolean;
  description?: string;
  quantity?: number | null;
  unitRate?: number | null;
  amount?: number | null;
}

export interface PartnerBCustomItem {
  id: string;
  section: PartnerBSectionKey;
  date: string;
  categoryId?: string;
  description: string;
  quantity: number;
  unitRate?: number | null;
  amount: number;
}

export interface PartnerBSettlementIncomeItem {
  id: string;
  date?: string;
  labelTh: string;
  labelZh: string;
  amount: number;
}

export interface PartnerBSettlementConfig {
  /** ISO date YYYY-MM-DD shown in "หัวข้อการประชุม วันที่ ..." & "会议议题 ..." */
  meetingDate?: string;
  /** เงินที่กันส่วนกลางไว้ / 总部预留资金 */
  openingReserve?: number;
  /** รายรับ เช่น ขายทอง / 黄金销售 */
  incomes?: PartnerBSettlementIncomeItem[];
  /** ทีมบีสำรองจ่าย / B组垫付款 */
  teamBAdvance?: number;
}

export interface PartnerBMonthConfig {
  itemOverrides?: Record<string, PartnerBItemOverride>;
  customItems?: PartnerBCustomItem[];
  settlement?: PartnerBSettlementConfig;
}

export interface PartnerBSettlementRow {
  id: string;
  kind: 'opening' | 'income' | 'expense';
  labelTh: string;
  labelZh: string;
  income: number | null;
  expense: number | null;
  balance: number;
  targetTab?: 'fuel' | 'fleet' | 'payroll' | 'categories';
}

export interface PartnerBSettlementTableData {
  meetingDate: string;
  titleTh: string;
  titleZh: string;
  rows: PartnerBSettlementRow[];
  openingReserve: number;
  totalIncome: number;
  totalExpense: number;
  endingBalance: number;
}

export interface PartnerBPayrollMonthlyRow {
  itemKey: string;
  employeeId: string;
  name: string;
  position: string;
  included: boolean;
  isModified: boolean;
  actualAmount: number;
  reportedAmount: number;
  shareB: number;
  basePay: number;
  positionAllowance: number;
  otAndOther: number;
  custom?: boolean;
}

export interface PartnerBPayrollDailyRow {
  itemKey: string;
  employeeId: string;
  half: PayHalf | 'custom';
  periodLabel: string;
  name: string;
  type: EmployeeType | 'custom';
  isNightGuardOnly: boolean;
  workDayCells: Record<number, number | 'ลา'>;
  nightDayCells: Record<number, number>;
  basePay: number;
  regularWage: number;
  otHours: number;
  otAmount: number;
  nightCount: number;
  nightRate: number;
  nightAmount: number;
  specialAmount: number;
  included: boolean;
  isModified: boolean;
  actualDays: number;
  reportedDays: number;
  actualUnitRate: number;
  reportedUnitRate: number;
  otAndSpecial: number;
  actualAmount: number;
  reportedAmount: number;
  shareB: number;
  custom?: boolean;
}

export interface PartnerBFleetExcavatorRow {
  itemKey: string;
  assetId: string;
  machineName: string;
  periodLabel: string;
  driverName: string;
  workDayCells: Record<number, number>;
  included: boolean;
  isModified: boolean;
  actualDays: number;
  reportedDays: number;
  actualUnitRate: number;
  reportedUnitRate: number;
  rentalAmount: number;
  ownerAdvanceAmount: number;
  driverAmount: number;
  driverOtAmount: number;
  actualAmount: number;
  reportedAmount: number;
  shareB: number;
  custom?: boolean;
}

export interface PartnerBFleetTruckRow {
  itemKey: string;
  assetId: string;
  truckName: string;
  truckType: string;
  periodLabel: string;
  workDayCells: Record<number, number>;
  defaultIncluded: boolean;
  included: boolean;
  isModified: boolean;
  actualDays: number;
  reportedDays: number;
  actualUnitRate: number;
  reportedUnitRate: number;
  actualAmount: number;
  reportedAmount: number;
  shareB: number;
}

export interface PartnerBFuelRow {
  itemKey: string;
  id: string;
  date: string;
  description: string;
  vendor: string;
  fuelType: string;
  included: boolean;
  isModified: boolean;
  liters: number | null;
  reportedLiters: number | null;
  actualPricePerLiter: number | null;
  reportedPricePerLiter: number | null;
  actualAmount: number;
  reportedAmount: number;
  shareB: number;
  custom?: boolean;
}

export interface PartnerBGeneralItemRow {
  itemKey: string;
  id: string;
  date: string;
  categoryId: string;
  categoryName: string;
  description: string;
  reportedDescription: string;
  included: boolean;
  isModified: boolean;
  actualQuantity: number;
  reportedQuantity: number;
  actualAmount: number;
  reportedAmount: number;
  shareB: number;
  custom?: boolean;
}

export interface PartnerBCategoryGroup {
  categoryId: string;
  categoryName: string;
  count: number;
  actualTotal: number;
  reportedTotal: number;
  shareB: number;
  items: PartnerBGeneralItemRow[];
}

export interface PartnerBReportData {
  monthKey: string;
  daysCount: number;
  payroll: {
    monthlyStaff: PartnerBPayrollMonthlyRow[];
    dailyWorkers: PartnerBPayrollDailyRow[];
    actualTotal: number;
    reportedTotal: number;
    shareB: number;
  };
  fleet: {
    excavators: PartnerBFleetExcavatorRow[];
    trucks: PartnerBFleetTruckRow[];
    actualTotal: number;
    reportedTotal: number;
    shareB: number;
  };
  fuel: {
    items: PartnerBFuelRow[];
    totalLiters: number;
    actualTotal: number;
    reportedTotal: number;
    shareB: number;
  };
  general: {
    items: PartnerBGeneralItemRow[];
    categoryGroups: PartnerBCategoryGroup[];
    actualTotal: number;
    reportedTotal: number;
    shareB: number;
  };
  totals: {
    actualTotal: number;
    actualShareB: number;
    reportedTotal: number;
    reportedShareA: number;
    reportedShareB: number;
    /** Extra profit collected from Party B compared to 50% of actual incurred AB cost. */
    profitFromB: number;
    modifiedCount: number;
    customCount: number;
  };
}

export interface BuildPartnerBReportInput {
  monthKey: string;
  ledger: FaLedgerEntry[];
  categories: FaCategory[];
  employees: FaEmployee[];
  salaryReviews?: FaEmployeeSalaryReview[];
  workLogs: FaWorkLog[];
  periodSummaries: FaWorkPeriodSummary[];
  advances: FaSalaryAdvance[];
  fleetAssets: FaFleetAsset[];
  fleetLogs: FaFleetLog[];
  payerContext?: LedgerPayerResolveContext;
  config?: PartnerBMonthConfig | null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function byDateAsc<T extends { date: string; id: string }>(a: T, b: T): number {
  return a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
}

function resolveOverrideNumbers(input: {
  override?: PartnerBItemOverride;
  defaultIncluded: boolean;
  actualQty: number;
  actualUnitRate: number;
  actualAmount: number;
  extraFixed?: number;
}): {
  included: boolean;
  reportedQty: number;
  reportedUnitRate: number;
  reportedAmount: number;
  isModified: boolean;
} {
  const { override, defaultIncluded, actualQty, actualUnitRate, actualAmount, extraFixed = 0 } = input;
  const included = override?.included ?? defaultIncluded;
  const hasQty = override?.quantity != null && Number.isFinite(Number(override.quantity));
  const hasRate = override?.unitRate != null && Number.isFinite(Number(override.unitRate));
  const hasAmt = override?.amount != null && Number.isFinite(Number(override.amount));

  const reportedQty = hasQty ? Math.max(0, round2(Number(override!.quantity))) : actualQty;
  const reportedUnitRate = hasRate
    ? Math.max(0, round2(Number(override!.unitRate)))
    : actualUnitRate;

  let reportedAmount = actualAmount;
  if (hasAmt) {
    reportedAmount = Math.max(0, round2(Number(override!.amount)));
  } else if (hasQty || hasRate) {
    reportedAmount = Math.max(0, round2(reportedQty * reportedUnitRate + extraFixed));
  }

  const hasDesc = Boolean(override?.description && override.description.trim());
  const isModified =
    included !== defaultIncluded ||
    hasDesc ||
    (hasQty && reportedQty !== actualQty) ||
    (hasRate && reportedUnitRate !== actualUnitRate) ||
    reportedAmount !== actualAmount;

  return {
    included,
    reportedQty,
    reportedUnitRate,
    reportedAmount,
    isModified,
  };
}

function buildWorkDayCells(
  empLogs: FaWorkLog[],
  monthKey: string,
  dayNums: number[],
): Record<number, number | 'ลา'> {
  const byDate = new Map(empLogs.map((l) => [l.workDate, l]));
  const cells: Record<number, number | 'ลา'> = {};
  for (const d of dayNums) {
    const log = byDate.get(dateForDay(monthKey, d));
    if (!log) continue;
    if (isLeaveLog(log)) {
      cells[d] = 'ลา';
    } else {
      const amt = round2(Number(log.amount) || 0);
      if (amt > 0) cells[d] = amt;
    }
  }
  return cells;
}

function buildNightDayCells(meta: DailyPeriodMeta, dayNums: number[]): Record<number, number> {
  const cells: Record<number, number> = {};
  const effectiveDays =
    meta.nightDays && Object.keys(meta.nightDays).length > 0
      ? meta.nightDays
      : dayNums.length > 0 && meta.nightCount === dayNums.length && meta.nightAmount > 0
        ? buildFullPeriodNightDays(dayNums, meta.nightRate)
        : undefined;
  if (!effectiveDays) return cells;
  for (const d of dayNums) {
    const amt = round2(Number(effectiveDays[String(d)]) || 0);
    if (amt > 0) cells[d] = amt;
  }
  return cells;
}

function isSalaryCategory(
  categoryId: string | undefined,
  categoryById: Map<string, FaCategory>,
): boolean {
  if (!categoryId) return false;
  if (categoryId === SALARY_CATEGORY_ID) return true;
  const cat = categoryById.get(categoryId);
  if (!cat) return false;
  return cat.name.trim() === 'เงินเดือน';
}

export function buildPartnerBReport(input: BuildPartnerBReportInput): PartnerBReportData {
  const {
    monthKey,
    ledger,
    categories,
    employees: rawEmployees,
    salaryReviews,
    workLogs,
    periodSummaries,
    fleetAssets,
    fleetLogs,
    payerContext,
    config,
  } = input;

  const employees = applySalaryReviewsForMonth(rawEmployees, monthKey, salaryReviews);

  const overrides = config?.itemOverrides || {};
  const customItems = config?.customItems || [];
  const daysCount = daysInMonth(monthKey) || 30;
  const catById = new Map(categories.map((c) => [c.id, c]));
  const catNameById = new Map(categories.map((c) => [c.id, c.name]));

  // --- 1. PAYROLL (ฝ่าย A และ B) ---
  const activeDaily = employees.filter((e) => !e.inactive && e.type === 'daily');
  const activeDrivers = employees.filter((e) => !e.inactive && e.type === 'daily_driver');
  const activeMonthly = employees.filter((e) => !e.inactive && e.type === 'monthly');

  const summaryMap = new Map<string, FaWorkPeriodSummary>();
  for (const s of periodSummaries) {
    summaryMap.set(`${s.periodKey}|${s.employeeId}`, s);
  }

  const mPeriodKey = monthlyPeriodKey(monthKey);
  const monthlyStaff: PartnerBPayrollMonthlyRow[] = [];

  for (const emp of activeMonthly) {
    const sumRow = summaryMap.get(`${mPeriodKey}|${emp.id}`);
    if (isPeriodSummaryExcluded(sumRow)) continue;
    const hasMonthLog = workLogs.some(
      (l) => l.employeeId === emp.id && l.workDate.startsWith(monthKey),
    );
    if (!sumRow && !hasMonthLog) continue;

    const meta = parseMonthlyPeriodMeta(sumRow?.notes);
    if (meta.paidBy !== 'AB') continue;

    const t = calcMonthlyPeriodTotals({
      basePay: emp.basePay,
      meta,
      specialAmount: sumRow?.specialAmount || 0,
      advanceAmount: 0,
    });
    if (t.totalEarnings <= 0) continue;

    const itemKey = `payroll:monthly:${emp.id}`;
    const ov = overrides[itemKey];
    const resolved = resolveOverrideNumbers({
      override: ov,
      defaultIncluded: true,
      actualQty: 1,
      actualUnitRate: round2(t.totalEarnings),
      actualAmount: round2(t.totalEarnings),
    });

    monthlyStaff.push({
      itemKey,
      employeeId: emp.id,
      name: ov?.description?.trim() || emp.name,
      position: meta.position || 'พนักงานประจำ',
      included: resolved.included,
      isModified: resolved.isModified,
      actualAmount: round2(t.totalEarnings),
      reportedAmount: resolved.included ? resolved.reportedAmount : 0,
      shareB: resolved.included ? round2(resolved.reportedAmount / 2) : 0,
      basePay: round2(t.basePay),
      positionAllowance: round2(t.positionAllowance),
      otAndOther: round2(t.otAmount + t.otherIncome),
    });
  }

  const dailyWorkers: PartnerBPayrollDailyRow[] = [];
  const halves: ReadonlyArray<{ half: PayHalf; label: string }> = [
    { half: '1-15', label: 'งวด 1 (1–15)' },
    { half: '16-end', label: `งวด 2 (16–${daysCount})` },
  ];

  for (const { half, label } of halves) {
    const pKey = periodKey(monthKey, half);
    const halfDayNums = daysForHalf(monthKey, half);
    const halfDates = new Set(halfDayNums.map((d) => dateForDay(monthKey, d)));
    let hasABDailyInHalf = false;
    const halfNightRows: PartnerBPayrollDailyRow[] = [];

    const pushNightGuardRow = (emp: FaEmployee, meta: DailyPeriodMeta, nightAmount: number) => {
      const nightCount = round2(Number(meta.nightCount) || 1);
      const nightRate = round2(
        Number(meta.nightRate) > 0
          ? Number(meta.nightRate)
          : nightCount > 0
            ? nightAmount / nightCount
            : nightAmount,
      );
      const nightDayCells = buildNightDayCells(meta, halfDayNums);
      const itemKey = `payroll:night:${half}:${emp.id}`;
      const ov = overrides[itemKey];
      const resolved = resolveOverrideNumbers({
        override: ov,
        defaultIncluded: true,
        actualQty: nightCount,
        actualUnitRate: nightRate,
        actualAmount: nightAmount,
      });

      halfNightRows.push({
        itemKey,
        employeeId: `${emp.id}:night`,
        half,
        periodLabel: label,
        name: ov?.description?.trim() || `${emp.name} (คนนอนเฝ้าท่า)`,
        type: emp.type,
        isNightGuardOnly: true,
        workDayCells: {},
        nightDayCells,
        basePay: nightRate,
        regularWage: 0,
        otHours: 0,
        otAmount: 0,
        nightCount,
        nightRate,
        nightAmount,
        specialAmount: 0,
        included: resolved.included,
        isModified: resolved.isModified,
        actualDays: 0,
        reportedDays: resolved.reportedQty,
        actualUnitRate: nightRate,
        reportedUnitRate: resolved.reportedUnitRate,
        otAndSpecial: nightAmount,
        actualAmount: nightAmount,
        reportedAmount: resolved.included ? resolved.reportedAmount : 0,
        shareB: resolved.included ? round2(resolved.reportedAmount / 2) : 0,
      });
    };

    for (const emp of activeDaily) {
      const sumRow = summaryMap.get(`${pKey}|${emp.id}`);
      const dayExcluded = isPeriodSummaryExcluded(sumRow);
      if (dayExcluded && isNightGuardOnlyEmployee(emp)) continue;
      const meta = parseDailyPeriodMeta(sumRow?.notes);
      if (meta.paidBy !== 'AB') continue;

      const empLogs = dayExcluded
        ? []
        : workLogs.filter((l) => l.employeeId === emp.id && halfDates.has(l.workDate));
      if (!empLogs.length && !sumRow) continue;

      const t = dayExcluded
        ? calcNightGuardOnlyTotals(meta, 0)
        : calcDailyPeriodTotals({
            logs: empLogs,
            meta,
            specialAmount: sumRow?.specialAmount || 0,
            advanceAmount: 0,
          });
      const workOnlyTotal = round2(t.regularWage + t.otAmount + t.specialAmount);
      const nightAmount = round2(t.nightAmount);
      if (workOnlyTotal <= 0 && nightAmount <= 0) continue;

      hasABDailyInHalf = true;

      if (workOnlyTotal > 0) {
        const workDayCells = buildWorkDayCells(empLogs, monthKey, halfDayNums);
        const itemKey = `payroll:daily:${half}:${emp.id}`;
        const ov = overrides[itemKey];
        const otAndSpecial = round2(t.otAmount + t.specialAmount);
        const actualDays = round2(t.workedDays);
        const actualUnitRate =
          actualDays > 0 ? round2(t.regularWage / actualDays) : round2(emp.basePay);

        const resolved = resolveOverrideNumbers({
          override: ov,
          defaultIncluded: true,
          actualQty: actualDays,
          actualUnitRate,
          actualAmount: workOnlyTotal,
          extraFixed: otAndSpecial,
        });

        dailyWorkers.push({
          itemKey,
          employeeId: emp.id,
          half,
          periodLabel: label,
          name: ov?.description?.trim() || emp.name,
          type: emp.type,
          isNightGuardOnly: false,
          workDayCells,
          nightDayCells: {},
          basePay: round2(emp.basePay),
          regularWage: round2(t.regularWage),
          otHours: round2(t.otHours),
          otAmount: round2(t.otAmount),
          nightCount: 0,
          nightRate: 0,
          nightAmount: 0,
          specialAmount: round2(t.specialAmount),
          included: resolved.included,
          isModified: resolved.isModified,
          actualDays,
          reportedDays: resolved.reportedQty,
          actualUnitRate,
          reportedUnitRate: resolved.reportedUnitRate,
          otAndSpecial,
          actualAmount: workOnlyTotal,
          reportedAmount: resolved.included ? resolved.reportedAmount : 0,
          shareB: resolved.included ? round2(resolved.reportedAmount / 2) : 0,
        });
      }

      if (nightAmount > 0) {
        pushNightGuardRow(emp, meta, nightAmount);
      }
    }

    const nightGuardExtraEmployees = [
      ...activeDrivers.map((emp) => ({ emp, allowUnsetPaidBy: true })),
      ...activeMonthly.map((emp) => ({ emp, allowUnsetPaidBy: false })),
    ];

    for (const { emp, allowUnsetPaidBy } of nightGuardExtraEmployees) {
      const sumRow = summaryMap.get(`${pKey}|${emp.id}`);
      if (!sumRow) continue;
      if (isPeriodSummaryExcluded(sumRow) && isNightGuardOnlyEmployee(emp)) continue;
      const meta = parseDailyPeriodMeta(sumRow.notes);
      const paidByMatches =
        meta.paidBy === 'AB' || (allowUnsetPaidBy && !meta.paidBy && hasABDailyInHalf);
      if (!paidByMatches) continue;
      const nightAmount = round2(Number(meta.nightAmount) || 0);
      if (nightAmount <= 0) continue;

      pushNightGuardRow(emp, meta, nightAmount);
    }

    dailyWorkers.push(...halfNightRows);
  }

  for (const c of customItems.filter((item) => item.section === 'payroll')) {
    const amt = Math.max(0, round2(Number(c.amount) || 0));
    const qty = Math.max(0, round2(Number(c.quantity) || 1));
    dailyWorkers.push({
      itemKey: `custom:${c.id}`,
      employeeId: c.id,
      half: 'custom',
      periodLabel: 'เพิ่มเติม',
      name: c.description,
      type: 'custom',
      isNightGuardOnly: false,
      workDayCells: {},
      nightDayCells: {},
      basePay: 0,
      regularWage: 0,
      otHours: 0,
      otAmount: 0,
      nightCount: 0,
      nightRate: 0,
      nightAmount: 0,
      specialAmount: 0,
      included: true,
      isModified: true,
      actualDays: 0,
      reportedDays: qty,
      actualUnitRate: 0,
      reportedUnitRate: c.unitRate != null ? round2(Number(c.unitRate)) : round2(amt / (qty || 1)),
      otAndSpecial: 0,
      actualAmount: 0,
      reportedAmount: amt,
      shareB: round2(amt / 2),
      custom: true,
    });
  }

  // --- 2. FLEET (ฝ่าย A และ B + Opt-in Dump Trucks) ---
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

  const excavators: PartnerBFleetExcavatorRow[] = [];
  let excavatorSeq = 0;
  for (const m of excSummary.machines) {
    let actualDays = 0;
    let rentalAmount = 0;
    let ownerAdvanceAmount = 0;
    let netRentalPayable = 0;
    let driverAmount = 0;
    let driverOtAmount = 0;
    let actualAmount = 0;
    const allowedHalves = new Set<PayHalf>();

    if (m.billingCycle === 'half_month') {
      const abHalves = ([m.p1, m.p2] as const).filter(
        (b) =>
          b.combinedTotal > 0 &&
          resolveExcavatorMachinePaidBy(monthFleet, monthKey, m.asset.id, b.half) === 'AB',
      );
      if (abHalves.length === 0) continue;
      for (const b of abHalves) {
        allowedHalves.add(b.half);
        actualDays = round2(actualDays + b.workedDays);
        rentalAmount = round2(rentalAmount + b.rentalTotal);
        ownerAdvanceAmount = round2(ownerAdvanceAmount + b.ownerAdvanceTotal);
        netRentalPayable = round2(netRentalPayable + b.netRentalPayable);
        driverAmount = round2(driverAmount + b.driverTotal);
        driverOtAmount = round2(driverOtAmount + b.driverOtAmount);
        actualAmount = round2(actualAmount + b.combinedTotal);
      }
    } else {
      if (m.overviewTotal <= 0) continue;
      const paidBy = resolveExcavatorMachinePaidBy(monthFleet, monthKey, m.asset.id);
      if (paidBy !== 'AB') continue;
      allowedHalves.add('1-15');
      allowedHalves.add('16-end');
      actualDays = round2(m.workedDays);
      rentalAmount = round2(m.rentalTotal);
      ownerAdvanceAmount = round2(m.ownerAdvanceTotal);
      netRentalPayable = round2(m.netRentalPayable);
      driverAmount = round2(m.driverTotal);
      driverOtAmount = round2(m.driverOtAmount);
      actualAmount = round2(m.overviewTotal);
    }

    const workDayCells: Record<number, number> = {};
    for (let d = 1; d <= daysCount; d += 1) {
      const half: PayHalf = d <= 15 ? '1-15' : '16-end';
      if (!allowedHalves.has(half)) continue;
      const cell = excSummary.grid.get(`${dateForDay(monthKey, d)}|${m.asset.id}`);
      if (!cell) continue;
      const dayWorked = cell.rental > 0 ? (cell.workDays > 0 ? round2(cell.workDays) : 1) : 0;
      if (dayWorked > 0) workDayCells[d] = dayWorked;
    }

    excavatorSeq += 1;
    const defaultLabel = `รถแมคโครคันที่ ${excavatorSeq}`;
    const itemKey = `fleet:exc:${m.asset.id}`;
    const ov = overrides[itemKey];
    const actualUnitRate =
      actualDays > 0
        ? round2((netRentalPayable + driverAmount) / actualDays)
        : round2(m.asset.dailyRate + m.driverRate);

    const resolved = resolveOverrideNumbers({
      override: ov,
      defaultIncluded: true,
      actualQty: actualDays,
      actualUnitRate,
      actualAmount,
      extraFixed: driverOtAmount,
    });

    excavators.push({
      itemKey,
      assetId: m.asset.id,
      machineName: ov?.description?.trim() || defaultLabel,
      periodLabel: `รายเดือน (1–${daysCount})`,
      driverName: '',
      workDayCells,
      included: resolved.included,
      isModified: resolved.isModified,
      actualDays,
      reportedDays: resolved.reportedQty,
      actualUnitRate,
      reportedUnitRate: resolved.reportedUnitRate,
      rentalAmount,
      ownerAdvanceAmount,
      driverAmount,
      driverOtAmount,
      actualAmount,
      reportedAmount: resolved.included ? resolved.reportedAmount : 0,
      shareB: resolved.included ? round2(resolved.reportedAmount / 2) : 0,
    });
  }

  for (const c of customItems.filter((item) => item.section === 'fleet')) {
    const amt = Math.max(0, round2(Number(c.amount) || 0));
    const qty = Math.max(0, round2(Number(c.quantity) || 1));
    excavators.push({
      itemKey: `custom:${c.id}`,
      assetId: c.id,
      machineName: c.description,
      periodLabel: 'เพิ่มเติม',
      driverName: '—',
      workDayCells: {},
      included: true,
      isModified: true,
      actualDays: 0,
      reportedDays: qty,
      actualUnitRate: 0,
      reportedUnitRate: c.unitRate != null ? round2(Number(c.unitRate)) : round2(amt / (qty || 1)),
      rentalAmount: amt,
      ownerAdvanceAmount: 0,
      driverAmount: 0,
      driverOtAmount: 0,
      actualAmount: 0,
      reportedAmount: amt,
      shareB: round2(amt / 2),
      custom: true,
    });
  }

  // Dump trucks aggregated monthly per assetId so each truck appears as 1 monthly row (รถดั๊มคันที่ 1..N)
  const assetById = new Map(fleetAssets.map((a) => [a.id, a]));
  const assetOrderById = new Map(fleetAssets.map((a, idx) => [a.id, idx]));
  const truckGroupMap = new Map<
    string,
    {
      assetId: string;
      rawName: string;
      truckType: string;
      workDayCells: Record<number, number>;
      days: number;
      cost: number;
      fallbackRate: number;
    }
  >();

  for (const log of monthFleet) {
    const meta = parseFleetLogMeta(log.driverName);
    if (meta.kind !== 'truck_daily') continue;
    const asset = assetById.get(log.assetId);
    const rawName = asset?.name || log.assetNameSnapshot || log.assetId;
    const fallbackRate = asset?.dailyRate || Number(log.dailyRateSnapshot) || 0;
    const key = log.assetId;
    const cur = truckGroupMap.get(key) || {
      assetId: log.assetId,
      rawName,
      truckType:
        meta.truckType ||
        getTruckTypeLabel({ id: log.assetId, name: rawName, dailyRate: fallbackRate }),
      workDayCells: {},
      days: 0,
      cost: 0,
      fallbackRate,
    };
    const logDays = round2(Number(log.workDays) || 0);
    const dayNum = Number(log.workDate.slice(8, 10));
    if (Number.isInteger(dayNum) && dayNum >= 1 && dayNum <= daysCount && logDays > 0) {
      cur.workDayCells[dayNum] = round2((cur.workDayCells[dayNum] || 0) + logDays);
    }
    cur.days = round2(cur.days + logDays);
    cur.cost = round2(cur.cost + (Number(log.totalCost) || 0));
    truckGroupMap.set(key, cur);
  }

  const orderedTruckGroups = [...truckGroupMap.values()]
    .filter((g) => g.cost > 0 || g.days > 0)
    .sort((a, b) => {
      const idxA = assetOrderById.get(a.assetId);
      const idxB = assetOrderById.get(b.assetId);
      if (idxA != null && idxB != null) return idxA - idxB;
      if (idxA != null) return -1;
      if (idxB != null) return 1;
      return a.rawName.localeCompare(b.rawName, 'th') || a.assetId.localeCompare(b.assetId);
    });

  const trucks: PartnerBFleetTruckRow[] = [];
  let truckSeq = 0;
  for (const g of orderedTruckGroups) {
    truckSeq += 1;
    const defaultLabel = `รถบรรทุกคันที่ ${truckSeq}`;
    const itemKey = `fleet:truck:${g.assetId}`;
    const ov = overrides[itemKey];
    const actualUnitRate = g.days > 0 ? round2(g.cost / g.days) : round2(g.fallbackRate);
    const resolved = resolveOverrideNumbers({
      override: ov,
      defaultIncluded: false,
      actualQty: g.days,
      actualUnitRate,
      actualAmount: g.cost,
    });

    trucks.push({
      itemKey,
      assetId: g.assetId,
      truckName: ov?.description?.trim() || defaultLabel,
      truckType: g.truckType,
      periodLabel: `รายเดือน (1–${daysCount})`,
      workDayCells: g.workDayCells,
      defaultIncluded: false,
      included: resolved.included,
      isModified: resolved.isModified,
      actualDays: g.days,
      reportedDays: resolved.reportedQty,
      actualUnitRate,
      reportedUnitRate: resolved.reportedUnitRate,
      actualAmount: g.cost,
      reportedAmount: resolved.included ? resolved.reportedAmount : 0,
      shareB: resolved.included ? round2(resolved.reportedAmount / 2) : 0,
    });
  }

  // --- 3. FUEL (ฝ่าย A และ B) ---
  const monthAbBaseLedger = ledger
    .filter(
      (e) =>
        e.date.startsWith(monthKey) &&
        e.entryType === 'expense' &&
        e.paidBy === 'AB' &&
        e.source !== 'payroll' &&
        e.source !== 'fleet',
    )
    .slice()
    .sort(byDateAsc);

  const fuelItems: PartnerBFuelRow[] = monthAbBaseLedger
    .filter(isFuelEntry)
    .filter((entry) => {
      const amt = round2(Number(entry.amount) || 0);
      if (amt > 0) return true;
      const ov = overrides[`fuel:${entry.id}`];
      return Boolean(
        ov && ((ov.amount != null && ov.amount > 0) || (ov.unitRate != null && ov.unitRate > 0)),
      );
    })
    .map((entry) => {
      const meta = parseFuelMeta(entry);
      const actualAmount = round2(Number(entry.amount) || 0);
      const liters = meta.liters != null && meta.liters > 0 ? round2(meta.liters) : null;
      const actualPricePerLiter =
        liters != null && liters > 0 ? round2(actualAmount / liters) : null;
      const itemKey = `fuel:${entry.id}`;
      const ov = overrides[itemKey];

      if (liters != null && liters > 0 && actualPricePerLiter != null) {
        const resolved = resolveOverrideNumbers({
          override: ov,
          defaultIncluded: true,
          actualQty: liters,
          actualUnitRate: actualPricePerLiter,
          actualAmount,
        });
        const effPpl =
          ov?.amount != null && ov.unitRate == null && resolved.reportedQty > 0
            ? round2(resolved.reportedAmount / resolved.reportedQty)
            : resolved.reportedUnitRate;
        return {
          itemKey,
          id: entry.id,
          date: entry.date,
          description: ov?.description?.trim() || formatLedgerEntryDescription(entry, payerContext),
          vendor: meta.vendor,
          fuelType: meta.fuelType,
          included: resolved.included,
          isModified: resolved.isModified,
          liters,
          reportedLiters: resolved.reportedQty,
          actualPricePerLiter,
          reportedPricePerLiter: effPpl,
          actualAmount,
          reportedAmount: resolved.included ? resolved.reportedAmount : 0,
          shareB: resolved.included ? round2(resolved.reportedAmount / 2) : 0,
        };
      }

      const resolved = resolveOverrideNumbers({
        override: ov,
        defaultIncluded: true,
        actualQty: 1,
        actualUnitRate: actualAmount,
        actualAmount,
      });
      return {
        itemKey,
        id: entry.id,
        date: entry.date,
        description: ov?.description?.trim() || formatLedgerEntryDescription(entry, payerContext),
        vendor: meta.vendor,
        fuelType: meta.fuelType,
        included: resolved.included,
        isModified: resolved.isModified,
        liters: null,
        reportedLiters: null,
        actualPricePerLiter: null,
        reportedPricePerLiter: null,
        actualAmount,
        reportedAmount: resolved.included ? resolved.reportedAmount : 0,
        shareB: resolved.included ? round2(resolved.reportedAmount / 2) : 0,
      };
    });

  for (const c of customItems.filter((item) => item.section === 'fuel')) {
    const amt = Math.max(0, round2(Number(c.amount) || 0));
    const qty = c.quantity > 0 ? round2(Number(c.quantity)) : null;
    const ppl =
      c.unitRate != null
        ? round2(Number(c.unitRate))
        : qty && qty > 0
          ? round2(amt / qty)
          : null;
    fuelItems.push({
      itemKey: `custom:${c.id}`,
      id: c.id,
      date: c.date,
      description: c.description,
      vendor: '—',
      fuelType: 'ดีเซล',
      included: true,
      isModified: true,
      liters: null,
      reportedLiters: qty,
      actualPricePerLiter: null,
      reportedPricePerLiter: ppl,
      actualAmount: 0,
      reportedAmount: amt,
      shareB: round2(amt / 2),
      custom: true,
    });
  }

  // --- 4. GENERAL EXPENSES GROUPED BY CATEGORY (ฝ่าย A และ B) ---
  const shippingCategoryId = resolveShippingCategoryId(categories);
  const shippingCategoryName = catNameById.get(shippingCategoryId) || SHIPPING_CATEGORY_NAME;

  const generalItems: PartnerBGeneralItemRow[] = monthAbBaseLedger
    .filter((e) => !isFuelEntry(e) && !isSalaryCategory(e.categoryId, catById))
    .filter((entry) => {
      const amt = round2(Number(entry.amount) || 0);
      if (amt > 0) return true;
      const ov = overrides[`general:${entry.id}`];
      return Boolean(
        ov && ((ov.amount != null && ov.amount > 0) || (ov.unitRate != null && ov.unitRate > 0)),
      );
    })
    .map((entry) => {
      const actualQty = Number(entry.quantity) > 0 ? round2(Number(entry.quantity)) : 1;
      const actualAmount = round2(Number(entry.amount) || 0);
      const actualUnitRate = actualQty > 0 ? round2(actualAmount / actualQty) : actualAmount;
      const itemKey = `general:${entry.id}`;
      const ov = overrides[itemKey];
      const baseDesc = formatLedgerEntryDescription(entry, payerContext);
      const resolved = resolveOverrideNumbers({
        override: ov,
        defaultIncluded: true,
        actualQty,
        actualUnitRate,
        actualAmount,
      });

      return {
        itemKey,
        id: entry.id,
        date: entry.date,
        categoryId: entry.categoryId,
        categoryName: catNameById.get(entry.categoryId) || entry.categoryId,
        description: baseDesc,
        reportedDescription: ov?.description?.trim() || baseDesc,
        included: resolved.included,
        isModified: resolved.isModified,
        actualQuantity: actualQty,
        reportedQuantity: resolved.reportedQty,
        actualAmount,
        reportedAmount: resolved.included ? resolved.reportedAmount : 0,
        shareB: resolved.included ? round2(resolved.reportedAmount / 2) : 0,
      };
    });

  // Include shared (AB) per-trip dump truck logs under ค่าขนส่ง without leaking internal truck/driver names
  for (const log of monthFleet) {
    const meta = parseFleetLogMeta(log.driverName);
    if (meta.kind !== 'truck_trip') continue;
    if (meta.paidBy !== 'AB') continue;

    const actualQty = Number(log.workDays) > 0 ? round2(Number(log.workDays)) : 1;
    const actualAmount = round2(Number(log.totalCost) || 0);
    const itemKey = `general:fleet-trip:${log.id}`;
    const ov = overrides[itemKey];
    if (
      actualAmount <= 0 &&
      !(ov && ((ov.amount != null && ov.amount > 0) || (ov.unitRate != null && ov.unitRate > 0)))
    ) {
      continue;
    }

    const actualUnitRate = actualQty > 0 ? round2(actualAmount / actualQty) : actualAmount;
    const route = meta.route.trim();
    const truckType = meta.truckType?.trim() || '';
    const baseDesc = route
      ? `${SHIPPING_CATEGORY_NAME} (${route})`
      : truckType
        ? `${SHIPPING_CATEGORY_NAME} (${truckType})`
        : SHIPPING_CATEGORY_NAME;
    const resolved = resolveOverrideNumbers({
      override: ov,
      defaultIncluded: true,
      actualQty,
      actualUnitRate,
      actualAmount,
    });

    generalItems.push({
      itemKey,
      id: `${TRUCK_TRIP_LEDGER_ID_PREFIX}${log.id}`,
      date: log.workDate,
      categoryId: shippingCategoryId,
      categoryName: shippingCategoryName,
      description: baseDesc,
      reportedDescription: ov?.description?.trim() || baseDesc,
      included: resolved.included,
      isModified: resolved.isModified,
      actualQuantity: actualQty,
      reportedQuantity: resolved.reportedQty,
      actualAmount,
      reportedAmount: resolved.included ? resolved.reportedAmount : 0,
      shareB: resolved.included ? round2(resolved.reportedAmount / 2) : 0,
    });
  }

  generalItems.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  for (const c of customItems.filter((item) => item.section === 'general')) {
    const amt = Math.max(0, round2(Number(c.amount) || 0));
    const qty = Number(c.quantity) > 0 ? round2(Number(c.quantity)) : 1;
    const catId = c.categoryId || 'cat-general';
    generalItems.push({
      itemKey: `custom:${c.id}`,
      id: c.id,
      date: c.date,
      categoryId: catId,
      categoryName: catNameById.get(catId) || 'ค่าใช้จ่ายอื่นๆ',
      description: c.description,
      reportedDescription: c.description,
      included: true,
      isModified: true,
      actualQuantity: 0,
      reportedQuantity: qty,
      actualAmount: 0,
      reportedAmount: amt,
      shareB: round2(amt / 2),
      custom: true,
    });
  }

  const catGroupMap = new Map<string, PartnerBGeneralItemRow[]>();
  for (const item of generalItems) {
    const list = catGroupMap.get(item.categoryId);
    if (list) list.push(item);
    else catGroupMap.set(item.categoryId, [item]);
  }

  const categoryGroups: PartnerBCategoryGroup[] = [...catGroupMap.entries()]
    .map(([categoryId, rows]) => {
      const actualTotal = round2(
        rows.reduce((s, r) => s + (r.included || !r.custom ? r.actualAmount : 0), 0),
      );
      const reportedTotal = round2(
        rows.reduce((s, r) => s + (r.included ? r.reportedAmount : 0), 0),
      );
      const includedCount = rows.filter((r) => r.included).length;
      return {
        categoryId,
        categoryName: catNameById.get(categoryId) || rows[0]?.categoryName || categoryId,
        count: includedCount,
        actualTotal,
        reportedTotal,
        shareB: round2(reportedTotal / 2),
        items: rows,
      };
    })
    .sort(
      (a, b) =>
        b.reportedTotal - a.reportedTotal ||
        b.actualTotal - a.actualTotal ||
        a.categoryName.localeCompare(b.categoryName, 'th'),
    );

  // --- SECTION & GRAND TOTALS ---
  const payrollActual = round2(
    monthlyStaff.reduce((s, r) => s + r.actualAmount, 0) +
      dailyWorkers.reduce((s, r) => s + r.actualAmount, 0),
  );
  const payrollReported = round2(
    monthlyStaff.reduce((s, r) => s + (r.included ? r.reportedAmount : 0), 0) +
      dailyWorkers.reduce((s, r) => s + (r.included ? r.reportedAmount : 0), 0),
  );

  // For fleet: excavators are native AB items; opt-in dump trucks count into actualTotal only when included!
  const fleetActual = round2(
    excavators.reduce((s, r) => s + r.actualAmount, 0) +
      trucks.reduce((s, r) => s + (r.included ? r.actualAmount : 0), 0),
  );
  const fleetReported = round2(
    excavators.reduce((s, r) => s + (r.included ? r.reportedAmount : 0), 0) +
      trucks.reduce((s, r) => s + (r.included ? r.reportedAmount : 0), 0),
  );

  const fuelActual = round2(fuelItems.reduce((s, r) => s + r.actualAmount, 0));
  const fuelReported = round2(
    fuelItems.reduce((s, r) => s + (r.included ? r.reportedAmount : 0), 0),
  );
  const fuelTotalLiters = round2(
    fuelItems.reduce((s, r) => s + (r.included && r.reportedLiters ? r.reportedLiters : 0), 0),
  );

  const generalActual = round2(generalItems.reduce((s, r) => s + r.actualAmount, 0));
  const generalReported = round2(
    generalItems.reduce((s, r) => s + (r.included ? r.reportedAmount : 0), 0),
  );

  const actualTotal = round2(payrollActual + fleetActual + fuelActual + generalActual);
  const actualShareB = round2(actualTotal / 2);
  const reportedTotal = round2(payrollReported + fleetReported + fuelReported + generalReported);
  const reportedShareB = round2(reportedTotal / 2);
  const reportedShareA = round2(reportedTotal - reportedShareB);
  const profitFromB = round2(reportedShareB - actualShareB);

  const modifiedCount =
    monthlyStaff.filter((r) => r.isModified).length +
    dailyWorkers.filter((r) => r.isModified && !r.custom).length +
    excavators.filter((r) => r.isModified && !r.custom).length +
    trucks.filter((r) => r.isModified).length +
    fuelItems.filter((r) => r.isModified && !r.custom).length +
    generalItems.filter((r) => r.isModified && !r.custom).length;

  return {
    monthKey,
    daysCount,
    payroll: {
      monthlyStaff,
      dailyWorkers,
      actualTotal: payrollActual,
      reportedTotal: payrollReported,
      shareB: round2(payrollReported / 2),
    },
    fleet: {
      excavators,
      trucks,
      actualTotal: fleetActual,
      reportedTotal: fleetReported,
      shareB: round2(fleetReported / 2),
    },
    fuel: {
      items: fuelItems,
      totalLiters: fuelTotalLiters,
      actualTotal: fuelActual,
      reportedTotal: fuelReported,
      shareB: round2(fuelReported / 2),
    },
    general: {
      items: generalItems,
      categoryGroups,
      actualTotal: generalActual,
      reportedTotal: generalReported,
      shareB: round2(generalReported / 2),
    },
    totals: {
      actualTotal,
      actualShareB,
      reportedTotal,
      reportedShareA,
      reportedShareB,
      profitFromB,
      modifiedCount,
      customCount: customItems.length,
    },
  };
}

const TH_MONTH_NAMES = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
] as const;

const SETTLEMENT_MONEY_FMT = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatSettlementMoney(amount: number): string {
  const safe = Number.isFinite(amount) ? (Object.is(amount, -0) ? 0 : amount) : 0;
  return SETTLEMENT_MONEY_FMT.format(safe);
}

export function formatThaiFullDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!match) return isoDate;
  const yearBe = Number(match[1]) + 543;
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthName = TH_MONTH_NAMES[monthIdx] ?? match[2];
  return `${day} ${monthName} ${yearBe}`;
}

export function formatChineseDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!match) return isoDate;
  return `${Number(match[1])}年${Number(match[2])}月${Number(match[3])}日`;
}

export function formatGoldSaleLabels(isoDate: string): { labelTh: string; labelZh: string } {
  const trimmed = (isoDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return {
      labelTh: 'ขายทอง',
      labelZh: '黄金销售',
    };
  }
  return {
    labelTh: `ขายทอง วันที่ ${formatThaiShortDate(trimmed)}`,
    labelZh: `黄金销售日期: ${formatChineseDate(trimmed)}`,
  };
}

export function formatSettlementTitles(
  monthKey: string,
  daysCount: number,
  meetingDate: string,
): { titleTh: string; titleZh: string } {
  const safeMeetingDate = /^\d{4}-\d{2}-\d{2}$/.test((meetingDate || '').trim())
    ? meetingDate.trim()
    : localTodayIso();

  let cycleTh = monthKey;
  let cycleZh = monthKey;
  if (isMonthKey(monthKey)) {
    const [y, m] = monthKey.split('-').map(Number);
    const shortBe = String(y + 543).slice(-2);
    const thMonth = TH_MONTH_NAMES[m - 1] ?? String(m);
    cycleTh = `1-${daysCount} ${thMonth} ${shortBe}`;
    cycleZh = `${m}月1-${daysCount}日`;
  }

  return {
    titleTh: `หัวข้อการประชุม วันที่ ${formatThaiFullDate(safeMeetingDate)} (คิดเงินรอบวันที่ ${cycleTh})`,
    titleZh: `会议议题 ${formatChineseDate(safeMeetingDate)} (结算周期: ${cycleZh})`,
  };
}

export function buildPartnerBSettlementTable(
  report: PartnerBReportData,
  settlement?: PartnerBSettlementConfig,
  defaultMeetingDate?: string,
): PartnerBSettlementTableData {
  const meetingDate =
    settlement?.meetingDate && /^\d{4}-\d{2}-\d{2}$/.test(settlement.meetingDate)
      ? settlement.meetingDate
      : defaultMeetingDate && /^\d{4}-\d{2}-\d{2}$/.test(defaultMeetingDate)
        ? defaultMeetingDate
        : localTodayIso();

  const { titleTh, titleZh } = formatSettlementTitles(
    report.monthKey,
    report.daysCount,
    meetingDate,
  );

  const openingReserve = round2(
    Number.isFinite(settlement?.openingReserve) ? Number(settlement?.openingReserve) : 0,
  );
  const teamBAdvance = round2(
    Number.isFinite(settlement?.teamBAdvance) && Number(settlement?.teamBAdvance) > 0
      ? Number(settlement?.teamBAdvance)
      : 0,
  );

  let runningBalance = openingReserve;
  const rows: PartnerBSettlementRow[] = [
    {
      id: 'opening-reserve',
      kind: 'opening',
      labelTh: 'เงินที่กันส่วนกลางไว้',
      labelZh: '总部预留资金',
      income: null,
      expense: null,
      balance: runningBalance,
    },
  ];

  let totalIncome = 0;
  for (const item of settlement?.incomes ?? []) {
    const amount = round2(Number.isFinite(item.amount) && item.amount >= 0 ? item.amount : 0);
    totalIncome = round2(totalIncome + amount);
    runningBalance = round2(runningBalance + amount);
    rows.push({
      id: item.id,
      kind: 'income',
      labelTh: item.labelTh,
      labelZh: item.labelZh,
      income: amount,
      expense: null,
      balance: runningBalance,
    });
  }

  const expenseItems: Array<{
    id: string;
    labelTh: string;
    labelZh: string;
    amount: number;
    targetTab?: 'fuel' | 'fleet' | 'payroll' | 'categories';
  }> = [
    {
      id: 'expense-fuel',
      labelTh: 'ค่าน้ำมันเชื้อเพลิง',
      labelZh: '燃油费',
      amount: round2(report.fuel.reportedTotal),
      targetTab: 'fuel',
    },
    {
      id: 'expense-fleet',
      labelTh: 'ค่าเช่ารถขุดและหกล้อ',
      labelZh: '挖掘机及六轮车租赁费',
      amount: round2(report.fleet.reportedTotal),
      targetTab: 'fleet',
    },
    {
      id: 'expense-payroll',
      labelTh: 'ค่าแรง & เงินเดือนบุคลากร',
      labelZh: '人工及员工薪资',
      amount: round2(report.payroll.reportedTotal),
      targetTab: 'payroll',
    },
    {
      id: 'expense-general',
      labelTh: 'ค่าใช้จ่ายทั่วไป & อะไหล่',
      labelZh: '日常开支及配件费',
      amount: round2(report.general.reportedTotal),
      targetTab: 'categories',
    },
    {
      id: 'expense-team-b-advance',
      labelTh: 'ทีมบีสำรองจ่าย',
      labelZh: 'B组垫付款',
      amount: teamBAdvance,
    },
  ];

  let totalExpense = 0;
  for (const exp of expenseItems) {
    totalExpense = round2(totalExpense + exp.amount);
    runningBalance = round2(runningBalance - exp.amount);
    rows.push({
      id: exp.id,
      kind: 'expense',
      labelTh: exp.labelTh,
      labelZh: exp.labelZh,
      income: null,
      expense: exp.amount,
      balance: runningBalance,
      targetTab: exp.targetTab,
    });
  }

  return {
    meetingDate,
    titleTh,
    titleZh,
    rows,
    openingReserve,
    totalIncome,
    totalExpense,
    endingBalance: runningBalance,
  };
}
