import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Banknote, Landmark, Printer, RefreshCw } from 'lucide-react';
import { recordAuditLog } from '../data/auditLogs';
import { listEmployees, saveEmployee } from '../data/employees';
import {
  canSyncGoldenMolePayrollMonth,
  syncGoldenMolePayrollMonth,
} from '../data/goldenMolePayroll';
import { listSalaryAdvances, sumAdvancesByEmployee } from '../data/salaryAdvances';
import { listEmployeeSalaryReviews } from '../data/salaryReviews';
import { listWorkLogs, setWorkDayAmount } from '../data/workLogs';
import {
  listWorkPeriodSummaries,
  listWorkPeriodSummariesByMonth,
  saveWorkPeriodSummary,
} from '../data/workPeriodSummaries';
import { diffFields } from '../lib/auditLog';
import {
  collectMonthKeys,
  currentMonthKey,
  defaultActiveMonth,
  formatMonthLabel,
  isMonthKey,
  shiftMonth,
} from '../lib/ledgerMonth';
import {
  buildFullPeriodNightDays,
  calcDailyPeriodTotals,
  calcMonthlyPeriodTotals,
  calcNightGuardOnlyTotals,
  DEFAULT_NIGHT_RATE,
  EMPLOYEE_PAYMENT_DEFAULT_PERIOD_KEY,
  hasActiveNightGuardInSummary,
  isLeaveLog,
  isNightGuardOnlyEmployee,
  isPeriodSummaryExcluded,
  monthlyPeriodKey,
  normalizePaymentMethod,
  parseDailyPeriodMeta,
  parseEmployeePaymentDefault,
  parseMonthlyPeriodMeta,
  resolvePaymentMethod,
  serializeDailyPeriodMeta,
  serializeEmployeePaymentDefault,
  serializeMonthlyPeriodMeta,
  summarizeNightDays,
  summarizePayrollPaymentMethods,
  type DailyPeriodMeta,
  type PayrollPaymentEntry,
} from '../lib/payrollMeta';
import { applySalaryReviewsForMonth } from '../lib/salaryReviews';
import {
  buildAmountByEmployeeDate,
  dateForDay,
  daysForHalf,
  periodKey,
  sortEmployeesDriversLast,
  type PayHalf,
} from '../lib/workSchedule';
import type {
  EmployeeType,
  FaEmployee,
  FaEmployeeSalaryReview,
  FaSalaryAdvance,
  FaWorkLog,
  FaWorkPeriodSummary,
  PayrollPaymentMethod,
} from '../types';
import {
  EMPLOYEE_TYPE_LABEL,
  formatMoney,
  LEDGER_PAID_BY_LABEL,
  newId,
  PAYROLL_PAYMENT_METHOD_LABEL,
} from '../types';
import MonthlyPayrollPanel from './MonthlyPayrollPanel';
import NightGuardTablePanel, { type NightGuardRowData } from './NightGuardTablePanel';
import PayrollPaymentSummaryPanel from './PayrollPaymentSummaryPanel';
import PrintablePayrollTablePanel, {
  type PrintableDailyWorkerRow,
  type PrintableMonthlyWorkerRow,
} from './PrintablePayrollTablePanel';
import WorkDayCell from './WorkDayCell';
import Button from './ui/Button';
import Card from './ui/Card';
import Field from './ui/Field';
import Input from './ui/Input';
import Modal from './ui/Modal';
import MoneyInput from './ui/MoneyInput';
import Select from './ui/Select';

type ScheduleTab =
  | 'all_daily'
  | 'daily'
  | 'daily_driver'
  | 'night_guard'
  | 'monthly'
  | 'payment_summary'
  | 'print_table';
type AddEmployeeOption = EmployeeType | 'night_guard';

const SCHEDULE_TABS: { key: ScheduleTab; label: string }[] = [
  { key: 'all_daily', label: 'คนงานทั้งหมด (รายวัน+คนขับ)' },
  { key: 'daily', label: 'คนงานรายวัน' },
  { key: 'daily_driver', label: 'คนขับรถรายวัน' },
  { key: 'night_guard', label: 'คนนอนเฝ้าท่า' },
  { key: 'monthly', label: 'พนักงานรายเดือน' },
  { key: 'payment_summary', label: 'สรุปเงินสด / โอน' },
  { key: 'print_table', label: 'ตารางพิมพ์ทั้งหมด' },
];

const PAYMENT_METHOD_OPTIONS: ReadonlyArray<{ value: '' | PayrollPaymentMethod; label: string }> = [
  { value: '', label: 'ไม่ระบุ' },
  { value: 'cash', label: PAYROLL_PAYMENT_METHOD_LABEL.cash },
  { value: 'transfer', label: PAYROLL_PAYMENT_METHOD_LABEL.transfer },
];

const EMPTY_LOGS: FaWorkLog[] = [];

function applyPeriodSummaryUpdate(
  list: FaWorkPeriodSummary[],
  next: FaWorkPeriodSummary,
): FaWorkPeriodSummary[] {
  const idx = list.findIndex(
    (s) => s.periodKey === next.periodKey && s.employeeId === next.employeeId,
  );
  if (idx === -1) return [...list, next];
  const copy = [...list];
  copy[idx] = next;
  return copy;
}

function applyCellLogUpdate(
  list: FaWorkLog[],
  employeeId: string,
  workDate: string,
  nextLog: FaWorkLog | null,
): FaWorkLog[] {
  const idx = list.findIndex((l) => l.employeeId === employeeId && l.workDate === workDate);
  if (!nextLog) {
    if (idx === -1) return list;
    return [...list.slice(0, idx), ...list.slice(idx + 1)];
  }
  if (idx === -1) return [...list, nextLog];
  const copy = [...list];
  copy[idx] = nextLog;
  return copy;
}

function formatWorkCellAuditValue(log: FaWorkLog | null | undefined): string {
  if (!log) return 'ว่าง';
  if (isLeaveLog(log)) return 'ลา';
  const amt = Number(log.amount) || 0;
  return amt > 0 ? `${formatMoney(amt)} บาท` : 'ว่าง';
}

function formatPaymentMethodAudit(method: PayrollPaymentMethod | null | undefined): string {
  if (!method) return 'ไม่ระบุ';
  return PAYROLL_PAYMENT_METHOD_LABEL[method] ?? method;
}

function formatPaidByAudit(paidBy: string | null | undefined): string {
  if (!paidBy) return 'ไม่ระบุ';
  return LEDGER_PAID_BY_LABEL[paidBy as keyof typeof LEDGER_PAID_BY_LABEL] ?? paidBy;
}

type Props = {
  initialMonthKey?: string;
  onError: (message: string) => void;
  onEmployeesChanged?: () => void;
  onOpenSlip?: (opts: { mode: 'daily' | 'monthly'; monthKey: string; half: PayHalf; employeeId: string }) => void;
  reloadToken?: number;
};

export default function WorkSchedulePanel({
  initialMonthKey,
  onError,
  onEmployeesChanged,
  onOpenSlip,
  reloadToken = 0,
}: Props) {
  const [employees, setEmployees] = useState<FaEmployee[]>([]);
  const [salaryReviews, setSalaryReviews] = useState<FaEmployeeSalaryReview[]>([]);
  const [allLogDates, setAllLogDates] = useState<string[]>([]);
  const [logs, setLogs] = useState<FaWorkLog[]>([]);
  const [monthSummaries, setMonthSummaries] = useState<FaWorkPeriodSummary[]>([]);
  const [paymentDefaults, setPaymentDefaults] = useState<FaWorkPeriodSummary[]>([]);
  const [advances, setAdvances] = useState<FaSalaryAdvance[]>([]);
  const [monthKey, setMonthKey] = useState(() => initialMonthKey || currentMonthKey());
  const [monthResolved, setMonthResolved] = useState(!!initialMonthKey);
  const [half, setHalf] = useState<PayHalf>(() =>
    initialMonthKey === '2026-09' ? '16-end' : '1-15',
  );
  const [tab, setTab] = useState<ScheduleTab>('all_daily');
  const [includeMonthlyInPaymentSummary, setIncludeMonthlyInPaymentSummary] = useState(false);
  const [pendingTablePrint, setPendingTablePrint] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingCellSaves, setPendingCellSaves] = useState(0);
  const [loading, setLoading] = useState(true);
  const [syncingGm, setSyncingGm] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  const [syncWarning, setSyncWarning] = useState('');
  const autoSyncedMonthsRef = useRef<Set<string>>(new Set());
  const logsRef = useRef<FaWorkLog[]>(logs);
  const monthKeyRef = useRef(monthKey);
  const halfRef = useRef<PayHalf>(half);
  const monthSummariesRef = useRef<FaWorkPeriodSummary[]>(monthSummaries);
  const paymentDefaultsRef = useRef<FaWorkPeriodSummary[]>(paymentDefaults);
  useEffect(() => {
    logsRef.current = logs;
  }, [logs]);
  useEffect(() => {
    monthKeyRef.current = monthKey;
  }, [monthKey]);
  useEffect(() => {
    halfRef.current = half;
  }, [half]);
  useEffect(() => {
    monthSummariesRef.current = monthSummaries;
  }, [monthSummaries]);
  useEffect(() => {
    paymentDefaultsRef.current = paymentDefaults;
  }, [paymentDefaults]);
  const persistedIdRef = useRef<Map<string, string>>(new Map());
  const cellQueueRef = useRef<Map<string, Promise<void>>>(new Map());
  const cellVersionRef = useRef<Map<string, number>>(new Map());
  const summaryIdRef = useRef<Map<string, string>>(new Map());
  const summaryQueueRef = useRef<Map<string, Promise<void>>>(new Map());
  const isDragFillingRef = useRef(false);
  const dayHeaderRefs = useRef<Map<number, HTMLTableCellElement>>(new Map());
  const hoveredDayRef = useRef<number | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<AddEmployeeOption>('daily');
  const [newBasePay, setNewBasePay] = useState<number | ''>('');
  const [newPaymentMethod, setNewPaymentMethod] = useState<PayrollPaymentMethod | ''>('');

  useEffect(() => {
    if (initialMonthKey && isMonthKey(initialMonthKey)) {
      setMonthKey(initialMonthKey);
      setMonthResolved(true);
      if (initialMonthKey === '2026-09') setHalf('16-end');
    }
  }, [initialMonthKey]);

  const reload = useCallback(async (opts?: { silent?: boolean; skipAutoSync?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    try {
      const candidateMonth = monthResolved ? monthKey : currentMonthKey();
      if (
        !opts?.skipAutoSync &&
        canSyncGoldenMolePayrollMonth(candidateMonth) &&
        !autoSyncedMonthsRef.current.has(candidateMonth)
      ) {
        autoSyncedMonthsRef.current.add(candidateMonth);
        try {
          await syncGoldenMolePayrollMonth(candidateMonth, { mode: 'auto' });
          setSyncWarning('');
        } catch (syncErr) {
          setSyncWarning(
            syncErr instanceof Error
              ? syncErr.message
              : 'ดึงข้อมูลค่าแรง/ลาจากเว็บหลักไม่สำเร็จ',
          );
        }
      }

      const [emps, allLogs, allAdvs, payDefs, sRevs] = await Promise.all([
        listEmployees(),
        listWorkLogs(),
        listSalaryAdvances(),
        typeof listWorkPeriodSummaries === 'function'
          ? listWorkPeriodSummaries(EMPLOYEE_PAYMENT_DEFAULT_PERIOD_KEY)
          : Promise.resolve([]),
        listEmployeeSalaryReviews().catch(() => [] as FaEmployeeSalaryReview[]),
      ]);
      setEmployees(emps);
      setSalaryReviews(sRevs);
      paymentDefaultsRef.current = payDefs;
      setPaymentDefaults(payDefs);
      const dates = [...allLogs.map((l) => l.workDate), ...allAdvs.map((a) => a.advanceDate)];
      setAllLogDates(dates);

      const activeMonth = monthResolved
        ? monthKey
        : defaultActiveMonth(dates, currentMonthKey());
      if (!monthResolved) {
        setMonthKey(activeMonth);
        setMonthResolved(true);
      }

      if (
        !opts?.skipAutoSync &&
        canSyncGoldenMolePayrollMonth(activeMonth) &&
        !autoSyncedMonthsRef.current.has(activeMonth)
      ) {
        autoSyncedMonthsRef.current.add(activeMonth);
        try {
          await syncGoldenMolePayrollMonth(activeMonth, { mode: 'auto' });
        } catch {
          // Non-blocking fallback
        }
      }

      const [w, s, a] = await Promise.all([
        listWorkLogs({ monthKey: activeMonth }),
        listWorkPeriodSummariesByMonth(activeMonth),
        listSalaryAdvances({ monthKey: activeMonth }),
      ]);
      for (const [key] of persistedIdRef.current) {
        if (key.includes(`:${activeMonth}-`)) persistedIdRef.current.delete(key);
      }
      for (const item of w) {
        persistedIdRef.current.set(`${item.employeeId}:${item.workDate}`, item.id);
      }
      for (const [key] of summaryIdRef.current) {
        if (key.startsWith(`${activeMonth}:`)) summaryIdRef.current.delete(key);
      }
      for (const item of s) {
        summaryIdRef.current.set(`${item.periodKey}|${item.employeeId}`, item.id);
      }
      logsRef.current = w;
      monthSummariesRef.current = s;
      setLogs(w);
      setMonthSummaries(s);
      setAdvances(a);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'โหลดตารางงานไม่สำเร็จ');
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, [monthKey, monthResolved, onError]);

  useEffect(() => {
    void reload();
  }, [reload, reloadToken]);

  const monthOptions = useMemo(
    () => collectMonthKeys([...allLogDates, '2026-09', '2026-11'], currentMonthKey()),
    [allLogDates],
  );

  const pKey = useMemo(() => periodKey(monthKey, half), [monthKey, half]);
  const mKey = useMemo(() => monthlyPeriodKey(monthKey), [monthKey]);
  const dayNums = useMemo(() => daysForHalf(monthKey, half), [monthKey, half]);
  const periodDates = useMemo(
    () => new Set(dayNums.map((d) => dateForDay(monthKey, d))),
    [dayNums, monthKey],
  );

  const logIndex = useMemo(() => buildAmountByEmployeeDate(logs), [logs]);

  const halfSummaryIndex = useMemo(() => {
    const map = new Map<string, FaWorkPeriodSummary>();
    for (const s of monthSummaries) {
      if (s.periodKey === pKey) map.set(s.employeeId, s);
    }
    return map;
  }, [monthSummaries, pKey]);

  const monthlySummaries = useMemo(
    () => monthSummaries.filter((s) => s.periodKey === mKey),
    [monthSummaries, mKey],
  );

  const monthlySummaryIndex = useMemo(() => {
    const map = new Map<string, FaWorkPeriodSummary>();
    for (const s of monthlySummaries) {
      map.set(s.employeeId, s);
    }
    return map;
  }, [monthlySummaries]);

  const paymentDefaultByEmployee = useMemo(() => {
    const map = new Map<string, PayrollPaymentMethod>();
    for (const s of paymentDefaults) {
      const m = parseEmployeePaymentDefault(s.notes);
      if (m) map.set(s.employeeId, m);
    }
    return map;
  }, [paymentDefaults]);

  const advanceByEmpHalf = useMemo(
    () => sumAdvancesByEmployee(advances, periodDates),
    [advances, periodDates],
  );

  const activeEmployees = useMemo(
    () => sortEmployeesDriversLast(employees.filter((e) => !e.inactive)),
    [employees],
  );
  const allMonthlyEmployees = useMemo(
    () =>
      applySalaryReviewsForMonth(
        activeEmployees.filter((e) => e.type === 'monthly'),
        monthKey,
        salaryReviews,
      ),
    [activeEmployees, monthKey, salaryReviews],
  );
  const monthlyEmployees = useMemo(
    () => allMonthlyEmployees.filter((e) => !isPeriodSummaryExcluded(monthlySummaryIndex.get(e.id))),
    [allMonthlyEmployees, monthlySummaryIndex],
  );
  const excludedMonthlyEmployees = useMemo(
    () => allMonthlyEmployees.filter((e) => isPeriodSummaryExcluded(monthlySummaryIndex.get(e.id))),
    [allMonthlyEmployees, monthlySummaryIndex],
  );
  const nightGuardOnlyEmployees = useMemo(
    () => activeEmployees.filter((e) => isNightGuardOnlyEmployee(e)),
    [activeEmployees],
  );
  const excludedNightGuardOnlyEmployees = useMemo(
    () => nightGuardOnlyEmployees.filter((e) => isPeriodSummaryExcluded(halfSummaryIndex.get(e.id))),
    [nightGuardOnlyEmployees, halfSummaryIndex],
  );
  const allDailyEmployeesBase = useMemo(
    () =>
      activeEmployees.filter(
        (e) =>
          (e.type === 'daily' || e.type === 'daily_driver') && !isNightGuardOnlyEmployee(e),
      ),
    [activeEmployees],
  );
  const allDailyEmployees = useMemo(
    () => allDailyEmployeesBase.filter((e) => !isPeriodSummaryExcluded(halfSummaryIndex.get(e.id))),
    [allDailyEmployeesBase, halfSummaryIndex],
  );
  const excludedDailyEmployees = useMemo(
    () => allDailyEmployeesBase.filter((e) => isPeriodSummaryExcluded(halfSummaryIndex.get(e.id))),
    [allDailyEmployeesBase, halfSummaryIndex],
  );
  const excludedDailyEmployeeIds = useMemo(
    () => new Set(excludedDailyEmployees.map((e) => e.id)),
    [excludedDailyEmployees],
  );
  const visibleDailyEmployees = useMemo(() => {
    if (tab === 'daily') return allDailyEmployees.filter((e) => e.type === 'daily');
    if (tab === 'daily_driver') return allDailyEmployees.filter((e) => e.type === 'daily_driver');
    return allDailyEmployees;
  }, [allDailyEmployees, tab]);
  const excludedVisibleDailyEmployees = useMemo(() => {
    if (tab === 'daily') return excludedDailyEmployees.filter((e) => e.type === 'daily');
    if (tab === 'daily_driver') {
      return excludedDailyEmployees.filter((e) => e.type === 'daily_driver');
    }
    return excludedDailyEmployees;
  }, [excludedDailyEmployees, tab]);
  const excludedInCurrentView = useMemo(
    () =>
      tab === 'monthly'
        ? excludedMonthlyEmployees
        : tab === 'night_guard'
          ? excludedNightGuardOnlyEmployees
          : excludedVisibleDailyEmployees,
    [tab, excludedMonthlyEmployees, excludedNightGuardOnlyEmployees, excludedVisibleDailyEmployees],
  );

  const periodLogsByEmployee = useMemo(() => {
    const map = new Map<string, FaWorkLog[]>();
    for (const l of logs) {
      if (!periodDates.has(l.workDate)) continue;
      const bucket = map.get(l.employeeId);
      if (bucket) bucket.push(l);
      else map.set(l.employeeId, [l]);
    }
    return map;
  }, [logs, periodDates]);

  const allDailyRowData = useMemo(
    () =>
      allDailyEmployees.map((emp, idx) => {
        const empLogs = periodLogsByEmployee.get(emp.id) || EMPTY_LOGS;
        const summary = halfSummaryIndex.get(emp.id);
        const meta = parseDailyPeriodMeta(summary?.notes);
        const paymentMethod = resolvePaymentMethod(
          meta.paymentMethod,
          paymentDefaultByEmployee.get(emp.id),
        );
        const advance = advanceByEmpHalf.get(emp.id) || 0;
        const totals = calcDailyPeriodTotals({
          logs: empLogs,
          meta,
          specialAmount: summary?.specialAmount || 0,
          advanceAmount: advance,
        });
        return { index: idx + 1, emp, summary, meta, paymentMethod, totals };
      }),
    [allDailyEmployees, periodLogsByEmployee, halfSummaryIndex, paymentDefaultByEmployee, advanceByEmpHalf],
  );

  const allDailyRowById = useMemo(
    () => new Map(allDailyRowData.map((r) => [r.emp.id, r])),
    [allDailyRowData],
  );

  const nightGuardRowData = useMemo<NightGuardRowData[]>(() => {
    // Keep night-guard roster independent from daytime worker removal:
    // excluded daily/driver workers stay available & preserve their night-guard rows.
    const dailyAndExcludedNightRows: NightGuardRowData[] = allDailyEmployeesBase.map((emp) => {
      const existingRow = allDailyRowById.get(emp.id);
      if (existingRow) return existingRow;
      const summary = halfSummaryIndex.get(emp.id);
      const meta = parseDailyPeriodMeta(summary?.notes);
      const paymentMethod = resolvePaymentMethod(
        meta.paymentMethod,
        paymentDefaultByEmployee.get(emp.id),
      );
      const advance = meta.nightAmount > 0 ? advanceByEmpHalf.get(emp.id) || 0 : 0;
      const totals = calcNightGuardOnlyTotals(meta, advance);
      return { emp, summary, meta, paymentMethod, totals };
    });
    const extraEmployees = [
      ...monthlyEmployees,
      ...excludedMonthlyEmployees.filter((emp) =>
        hasActiveNightGuardInSummary(halfSummaryIndex.get(emp.id)),
      ),
      ...nightGuardOnlyEmployees,
    ].filter((emp) => !isPeriodSummaryExcluded(halfSummaryIndex.get(emp.id)));
    const extraRows: NightGuardRowData[] = extraEmployees.map((emp) => {
      const summary = halfSummaryIndex.get(emp.id);
      const meta = parseDailyPeriodMeta(summary?.notes);
      const paymentMethod = resolvePaymentMethod(
        meta.paymentMethod,
        paymentDefaultByEmployee.get(emp.id),
      );
      const totals = calcNightGuardOnlyTotals(meta, 0);
      return { emp, summary, meta, paymentMethod, totals };
    });
    return [...dailyAndExcludedNightRows, ...extraRows];
  }, [
    allDailyEmployeesBase,
    allDailyRowById,
    monthlyEmployees,
    excludedMonthlyEmployees,
    nightGuardOnlyEmployees,
    halfSummaryIndex,
    paymentDefaultByEmployee,
    advanceByEmpHalf,
  ]);

  const isSeparateNightGuardRow = useCallback(
    (emp: FaEmployee) =>
      emp.type === 'monthly' ||
      isNightGuardOnlyEmployee(emp) ||
      excludedDailyEmployeeIds.has(emp.id),
    [excludedDailyEmployeeIds],
  );

  const extraNightGuardSummary = useMemo(() => {
    let amount = 0;
    let advance = 0;
    for (const row of nightGuardRowData) {
      if (!isSeparateNightGuardRow(row.emp)) continue;
      if (row.totals.nightAmount <= 0) continue;
      amount += row.totals.nightAmount;
      advance += row.totals.advanceAmount;
    }
    return {
      amount: Math.round(amount * 100) / 100,
      advance: Math.round(advance * 100) / 100,
    };
  }, [nightGuardRowData, isSeparateNightGuardRow]);
  const kpiExtraNight = tab === 'all_daily' || tab === 'daily' ? extraNightGuardSummary.amount : 0;
  const kpiExtraNightAdvance =
    tab === 'all_daily' || tab === 'daily' ? extraNightGuardSummary.advance : 0;

  const nightGuardKpis = useMemo(() => {
    let activeCount = 0;
    let listedCount = 0;
    let nights = 0;
    let amount = 0;
    let paidCount = 0;
    let unpaidCount = 0;
    for (const r of nightGuardRowData) {
      const hasNight = r.meta.nightCount > 0 || r.totals.nightAmount > 0;
      const listed = hasNight || r.meta.nightListed === true || isNightGuardOnlyEmployee(r.emp);
      if (listed) listedCount += 1;
      if (hasNight) {
        activeCount += 1;
        nights += r.totals.nightCount;
        amount += r.totals.nightAmount;
        if (r.summary?.paid) paidCount += 1;
        else unpaidCount += 1;
      }
    }
    return {
      activeCount,
      listedCount,
      nights: Math.round(nights * 100) / 100,
      amount: Math.round(amount * 100) / 100,
      paidCount,
      unpaidCount,
    };
  }, [nightGuardRowData]);

  /**
   * When the separate night-guard table is shown under the daily table, night money
   * (ค่าคนนอน) lives in that table only — the daily table's รวมเงินได้/จ่ายสุทธิ show
   * wage + OT + special only. On tabs without the night table, keep it in the row.
   */
  const separateNightTable = tab === 'all_daily' || tab === 'daily';

  const dailyRowData = useMemo(() => {
    const rows =
      tab === 'all_daily'
        ? allDailyRowData
        : allDailyRowData
            .filter((row) => row.emp.type === tab)
            .map((row, idx) => ({ ...row, index: idx + 1 }));
    return rows.map((row) => {
      const night = separateNightTable ? row.totals.nightAmount : 0;
      return {
        ...row,
        excludedNightAmount: night,
        tableEarnings: Math.round((row.totals.totalEarnings - night) * 100) / 100,
        tableNetPay: Math.round((row.totals.netPay - night) * 100) / 100,
      };
    });
  }, [allDailyRowData, tab, separateNightTable]);

  const dailyPaymentEntries = useMemo<PayrollPaymentEntry[]>(() => {
    const entries: PayrollPaymentEntry[] = allDailyRowData.map((row) => ({
      key: `daily:${row.emp.id}`,
      employeeId: row.emp.id,
      name: row.emp.name,
      groupLabel: row.emp.type === 'daily_driver' ? 'คนขับรถรายวัน' : 'คนงานรายวัน',
      periodKind: 'daily',
      paymentMethod: row.paymentMethod,
      totalEarnings: row.totals.totalEarnings,
      advanceAmount: row.totals.advanceAmount,
      netPay: row.totals.netPay,
      paid: !!row.summary?.paid,
    }));

    for (const row of nightGuardRowData) {
      if (!isSeparateNightGuardRow(row.emp)) continue;
      if (row.totals.nightAmount <= 0 && !isNightGuardOnlyEmployee(row.emp)) continue;
      entries.push({
        key: `night:${row.emp.id}`,
        employeeId: row.emp.id,
        name: row.emp.type === 'monthly' ? `${row.emp.name} (ค่าคนนอนเฝ้าท่า)` : row.emp.name,
        groupLabel: row.emp.type === 'monthly' ? 'คนนอนเฝ้าท่า (รายเดือน)' : 'คนนอนเฝ้าท่า',
        periodKind: 'daily',
        paymentMethod: row.paymentMethod ?? null,
        totalEarnings: row.totals.nightAmount,
        advanceAmount: row.totals.advanceAmount,
        netPay: row.totals.netPay,
        paid: !!row.summary?.paid,
      });
    }

    return entries;
  }, [allDailyRowData, nightGuardRowData, isSeparateNightGuardRow]);

  const monthlyPaymentEntries = useMemo<PayrollPaymentEntry[]>(
    () =>
      monthlyEmployees.map((emp) => {
        const s = monthlySummaryIndex.get(emp.id);
        const meta = parseMonthlyPeriodMeta(s?.notes);
        const paymentMethod = resolvePaymentMethod(
          meta.paymentMethod,
          paymentDefaultByEmployee.get(emp.id),
        );
        const adv = advances
          .filter((a) => a.employeeId === emp.id && a.advanceDate.startsWith(monthKey))
          .reduce((sum, a) => sum + (Number(a.amount) || 0), 0);
        const totals = calcMonthlyPeriodTotals({
          basePay: emp.basePay,
          meta,
          specialAmount: s?.specialAmount || 0,
          advanceAmount: adv,
        });
        return {
          key: `monthly:${emp.id}`,
          employeeId: emp.id,
          name: emp.name,
          groupLabel: meta.position || 'พนักงานรายเดือน',
          periodKind: 'monthly',
          paymentMethod,
          totalEarnings: totals.totalEarnings,
          advanceAmount: totals.advanceAmount,
          netPay: totals.netPay,
          paid: !!s?.paid,
        };
      }),
    [monthlyEmployees, monthlySummaryIndex, paymentDefaultByEmployee, advances, monthKey],
  );

  const printableDailyRows = useMemo<PrintableDailyWorkerRow[]>(() => {
    const rows: PrintableDailyWorkerRow[] = allDailyRowData.map((row) => {
      const byDate = logIndex.get(row.emp.id);
      const dayCells: Record<number, string> = {};
      for (const d of dayNums) {
        const cell = byDate?.get(dateForDay(monthKey, d));
        const amt = Number(cell?.amount) || 0;
        if (isLeaveLog(cell)) {
          dayCells[d] = 'ลา';
        } else if (amt > 0) {
          dayCells[d] = formatMoney(amt);
        }
      }
      return {
        emp: row.emp,
        groupLabel: row.emp.type === 'daily_driver' ? 'คนขับรถ' : 'รายวัน',
        basePay: row.emp.basePay,
        dayCells,
        workedDays: row.totals.workedDays,
        leaveDays: row.totals.leaveDays,
        regularWage: row.totals.regularWage,
        otHours: row.totals.otHours,
        otAmount: row.totals.otAmount,
        nightCount: row.totals.nightCount,
        nightAmount: row.totals.nightAmount,
        specialAmount: row.totals.specialAmount,
        totalEarnings: row.totals.totalEarnings,
        advanceAmount: row.totals.advanceAmount,
        netPay: row.totals.netPay,
        paymentMethod: row.paymentMethod,
        paid: !!row.summary?.paid,
        note: row.meta.note,
      };
    });

    for (const row of nightGuardRowData) {
      if (!isSeparateNightGuardRow(row.emp)) continue;
      if (row.totals.nightAmount <= 0 && !isNightGuardOnlyEmployee(row.emp)) continue;
      const effectiveNightDays =
        row.meta.nightDays && Object.keys(row.meta.nightDays).length > 0
          ? row.meta.nightDays
          : dayNums.length > 0 && row.meta.nightCount === dayNums.length
            ? buildFullPeriodNightDays(dayNums, row.meta.nightRate)
            : {};
      const dayCells: Record<number, string> = {};
      for (const d of dayNums) {
        const amt = Number(effectiveNightDays[String(d)]) || 0;
        if (amt > 0) dayCells[d] = formatMoney(amt);
      }
      rows.push({
        emp: row.emp,
        groupLabel: row.emp.type === 'monthly' ? 'เฝ้าท่า (รายเดือน)' : 'เฝ้าท่า',
        basePay: row.meta.nightRate,
        dayCells,
        workedDays: 0,
        leaveDays: 0,
        regularWage: 0,
        otHours: 0,
        otAmount: 0,
        nightCount: row.totals.nightCount,
        nightAmount: row.totals.nightAmount,
        specialAmount: 0,
        totalEarnings: row.totals.nightAmount,
        advanceAmount: row.totals.advanceAmount,
        netPay: row.totals.netPay,
        paymentMethod: row.paymentMethod ?? null,
        paid: !!row.summary?.paid,
        note: row.meta.note,
      });
    }

    return rows;
  }, [allDailyRowData, nightGuardRowData, isSeparateNightGuardRow, logIndex, dayNums, monthKey]);

  const printableMonthlyRows = useMemo<PrintableMonthlyWorkerRow[]>(
    () =>
      monthlyEmployees.map((emp) => {
        const s = monthlySummaryIndex.get(emp.id);
        const meta = parseMonthlyPeriodMeta(s?.notes);
        const paymentMethod = resolvePaymentMethod(
          meta.paymentMethod,
          paymentDefaultByEmployee.get(emp.id),
        );
        const adv = advances
          .filter((a) => a.employeeId === emp.id && a.advanceDate.startsWith(monthKey))
          .reduce((sum, a) => sum + (Number(a.amount) || 0), 0);
        const totals = calcMonthlyPeriodTotals({
          basePay: emp.basePay,
          meta,
          specialAmount: s?.specialAmount || 0,
          advanceAmount: adv,
        });
        return {
          emp,
          position: meta.position || 'พนักงานประจำ',
          paidByLabel: meta.paidBy ? LEDGER_PAID_BY_LABEL[meta.paidBy] : '',
          basePay: totals.basePay,
          positionAllowance: totals.positionAllowance,
          otAmount: totals.otAmount,
          otherIncome: totals.otherIncome,
          totalEarnings: totals.totalEarnings,
          advanceAmount: totals.advanceAmount,
          netPay: totals.netPay,
          paymentMethod,
          paid: !!s?.paid,
          note: meta.note,
        };
      }),
    [monthlyEmployees, monthlySummaryIndex, paymentDefaultByEmployee, advances, monthKey],
  );

  const visibleDailyPaymentSummary = useMemo(() => {
    const baseEntries: PayrollPaymentEntry[] =
      tab === 'daily_driver'
        ? dailyPaymentEntries.filter((e) => e.groupLabel === 'คนขับรถรายวัน')
        : tab === 'daily'
          ? dailyPaymentEntries.filter((e) => e.groupLabel !== 'คนขับรถรายวัน')
          : tab === 'night_guard'
            ? nightGuardRowData
                .filter((r) => r.totals.nightAmount > 0)
                .map((r) => ({
                  key: `ng-strip:${r.emp.id}`,
                  employeeId: r.emp.id,
                  name: r.emp.name,
                  groupLabel: 'คนนอนเฝ้าท่า',
                  periodKind: 'daily' as const,
                  paymentMethod: r.paymentMethod ?? null,
                  totalEarnings: r.totals.nightAmount,
                  advanceAmount: 0,
                  netPay: r.totals.nightAmount,
                  paid: !!r.summary?.paid,
                }))
            : dailyPaymentEntries;

    const payable = baseEntries.filter(
      (e) =>
        Math.abs(e.totalEarnings) > 0 || Math.abs(e.netPay) > 0 || Math.abs(e.advanceAmount) > 0,
    );
    return summarizePayrollPaymentMethods(payable);
  }, [tab, dailyPaymentEntries, nightGuardRowData]);

  // KPI totals across ALL daily workers + monthly staff for the selected half/month
  const kpis = useMemo(() => {
    const emptyAcc = () => ({
      days: 0,
      regular: 0,
      ot: 0,
      night: 0,
      special: 0,
      earnings: 0,
      advance: 0,
      net: 0,
    });
    const dailyOnly = emptyAcc();
    const driversOnly = emptyAcc();

    for (const row of allDailyRowData) {
      const target = row.emp.type === 'daily_driver' ? driversOnly : dailyOnly;
      target.days += row.totals.workedDays;
      target.regular += row.totals.regularWage;
      target.ot += row.totals.otAmount;
      target.night += row.totals.nightAmount;
      target.special += row.totals.specialAmount;
      target.earnings += row.totals.totalEarnings;
      target.advance += row.totals.advanceAmount;
      target.net += row.totals.netPay;
    }

    const allDaily = {
      days: Math.round((dailyOnly.days + driversOnly.days) * 100) / 100,
      regular: dailyOnly.regular + driversOnly.regular,
      earnings: dailyOnly.earnings + driversOnly.earnings,
      advance: dailyOnly.advance + driversOnly.advance,
      net: dailyOnly.net + driversOnly.net,
    };

    const mSumMap = new Map(monthlySummaries.map((s) => [s.employeeId, s]));
    let monthlyEarnings = 0;
    let monthlyNet = 0;
    for (const emp of monthlyEmployees) {
      const s = mSumMap.get(emp.id);
      if (!s) continue;
      const meta = parseMonthlyPeriodMeta(s.notes);
      const adv = advances
        .filter((a) => a.employeeId === emp.id && a.advanceDate.startsWith(monthKey))
        .reduce((sum, a) => sum + (Number(a.amount) || 0), 0);
      const t = calcMonthlyPeriodTotals({ basePay: emp.basePay, meta, specialAmount: s.specialAmount, advanceAmount: adv });
      monthlyEarnings += t.totalEarnings;
      monthlyNet += t.netPay;
    }

    return { dailyOnly, driversOnly, allDaily, monthlyEarnings, monthlyNet };
  }, [allDailyRowData, monthlyEmployees, monthlySummaries, advances, monthKey]);

  const tableTotals = useMemo(() => {
    const perDay: Record<number, number> = {};
    for (const d of dayNums) perDay[d] = 0;
    let workedDays = 0;
    let leaveDays = 0;
    let regularWage = 0;
    let otHours = 0;
    let otAmount = 0;
    let nightCount = 0;
    let nightAmount = 0;
    let specialAmount = 0;
    let advanceAmount = 0;
    let totalEarnings = 0;
    let netPay = 0;
    let tableEarnings = 0;
    let tableNetPay = 0;
    let excludedNightAmount = 0;

    for (const row of dailyRowData) {
      const byDate = logIndex.get(row.emp.id);
      for (const d of dayNums) {
        const cell = byDate?.get(dateForDay(monthKey, d));
        perDay[d] += Number(cell?.amount) || 0;
      }
      workedDays += row.totals.workedDays;
      leaveDays += row.totals.leaveDays;
      regularWage += row.totals.regularWage;
      otHours += row.totals.otHours;
      otAmount += row.totals.otAmount;
      nightCount += row.totals.nightCount;
      nightAmount += row.totals.nightAmount;
      specialAmount += row.totals.specialAmount;
      advanceAmount += row.totals.advanceAmount;
      totalEarnings += row.totals.totalEarnings;
      netPay += row.totals.netPay;
      tableEarnings += row.tableEarnings;
      tableNetPay += row.tableNetPay;
      excludedNightAmount += row.excludedNightAmount;
    }
    return {
      perDay,
      workedDays: Math.round(workedDays * 100) / 100,
      leaveDays,
      regularWage,
      otHours: Math.round(otHours * 100) / 100,
      otAmount,
      nightCount,
      nightAmount,
      specialAmount,
      advanceAmount,
      totalEarnings,
      netPay,
      tableEarnings: Math.round(tableEarnings * 100) / 100,
      tableNetPay: Math.round(tableNetPay * 100) / 100,
      excludedNightAmount: Math.round(excludedNightAmount * 100) / 100,
    };
  }, [dailyRowData, dayNums, logIndex, monthKey]);

  const onMonthChange = (value: string) => {
    if (!isMonthKey(value)) return;
    setSyncMessage('');
    setMonthKey(value);
    setMonthResolved(true);
    if (value === '2026-09') setHalf('16-end');
  };

  const handleManualSync = async () => {
    if (!canSyncGoldenMolePayrollMonth(monthKey)) return;
    setSyncingGm(true);
    setSyncMessage('');
    setSyncWarning('');
    try {
      if (cellQueueRef.current.size > 0) {
        await Promise.allSettled(cellQueueRef.current.values());
      }
      const res = await syncGoldenMolePayrollMonth(monthKey, { mode: 'force' });
      void recordAuditLog({
        module: 'payroll',
        operation: 'update',
        entityLabel: `ดึงข้อมูลค่าแรง/ลาจากเว็บหลัก (${formatMonthLabel(monthKey)})`,
        entityId: monthKey,
        summary: `มาทำงาน ${res.stats.workedDayRecords} วันทำการ · ลา ${res.stats.leaveDayRecords} วัน · เบิก ${res.stats.advanceRecords} รายการ`,
      });
      await reload({ silent: true, skipAutoSync: true });
      onEmployeesChanged?.();
      const advSuffix =
        res.stats.advanceRecords > 0 ? ` · เบิก ${res.stats.advanceRecords} รายการ` : '';
      setSyncMessage(
        `ดึงข้อมูลค่าแรง/ลาจากเว็บหลักประจำเดือน ${formatMonthLabel(monthKey)} แล้ว · มาทำงาน ${res.stats.workedDayRecords} วันทำการ · ลา ${res.stats.leaveDayRecords} วัน${advSuffix}`,
      );
    } catch (err) {
      setSyncWarning(
        err instanceof Error ? err.message : 'ดึงข้อมูลค่าแรง/ลาจากเว็บหลักไม่สำเร็จ',
      );
    } finally {
      setSyncingGm(false);
    }
  };

  const openAddModal = () => {
    const nextType: AddEmployeeOption =
      tab === 'monthly'
        ? 'monthly'
        : tab === 'daily_driver'
          ? 'daily_driver'
          : tab === 'night_guard'
            ? 'night_guard'
            : 'daily';
    setNewType(nextType);
    setNewName('');
    setNewBasePay(nextType === 'night_guard' ? DEFAULT_NIGHT_RATE : '');
    setNewPaymentMethod('');
    setAddOpen(true);
  };

  const setEmployeeExcludedForPeriod = async (emp: FaEmployee, excluded: boolean) => {
    const isMonthly = emp.type === 'monthly';
    const targetPeriodKey = isMonthly ? mKey : pKey;
    const current = isMonthly ? monthlySummaryIndex.get(emp.id) : halfSummaryIndex.get(emp.id);
    const nextNotes = isMonthly
      ? serializeMonthlyPeriodMeta({
          ...parseMonthlyPeriodMeta(current?.notes),
          excluded,
        })
      : serializeDailyPeriodMeta({
          ...parseDailyPeriodMeta(current?.notes),
          excluded,
        });

    await saveWorkPeriodSummary({
      id: current?.id,
      periodKey: targetPeriodKey,
      employeeId: emp.id,
      paid: current?.paid ?? false,
      specialAmount: current?.specialAmount ?? 0,
      advanceAmount: current?.advanceAmount ?? 0,
      notes: nextNotes,
    });
  };

  const submitAddEmployee = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    if (newType === 'night_guard') {
      await handleAddCustomNightGuard({
        name: trimmed,
        nightCount: 0,
        nightRate: Number(newBasePay) || DEFAULT_NIGHT_RATE,
        nightAmount: 0,
        paymentMethod: normalizePaymentMethod(newPaymentMethod),
      });
      setAddOpen(false);
      return;
    }
    setBusy(true);
    try {
      const excludedPool = newType === 'monthly' ? excludedMonthlyEmployees : excludedDailyEmployees;
      const excludedMatch = excludedPool.find(
        (emp) => emp.type === newType && emp.name.trim().toLowerCase() === trimmed.toLowerCase(),
      );
      if (excludedMatch) {
        await setEmployeeExcludedForPeriod(excludedMatch, false);
        void recordAuditLog({
          module: 'payroll',
          operation: 'update',
          entityLabel: excludedMatch.name,
          entityId: excludedMatch.id,
          changes: [{ field: 'สถานะรายชื่อในงวด', before: 'ซ่อนจากงวดนี้', after: 'แสดงในงวดนี้' }],
        });
        setAddOpen(false);
        await reload({ silent: true, skipAutoSync: true });
        onEmployeesChanged?.();
        return;
      }
      const created = await saveEmployee({
        name: trimmed,
        type: newType,
        basePay: Number(newBasePay) || 0,
      });
      const initialPayMethod = normalizePaymentMethod(newPaymentMethod);
      if (initialPayMethod) {
        await saveWorkPeriodSummary({
          periodKey: EMPLOYEE_PAYMENT_DEFAULT_PERIOD_KEY,
          employeeId: created.id,
          paid: false,
          specialAmount: 0,
          advanceAmount: 0,
          notes: serializeEmployeePaymentDefault(initialPayMethod),
        });
      }
      void recordAuditLog({
        module: 'payroll',
        operation: 'create',
        entityLabel: created.name,
        entityId: created.id,
        changes: diffFields([
          { label: 'ประเภทพนักงาน', before: null, after: EMPLOYEE_TYPE_LABEL[created.type] },
          { label: 'เรทค่าจ้าง (บาท)', before: null, after: created.basePay },
          {
            label: 'ช่องทางรับเงินเริ่มต้น',
            before: null,
            after: initialPayMethod ? PAYROLL_PAYMENT_METHOD_LABEL[initialPayMethod] : null,
          },
        ]),
      });
      setAddOpen(false);
      await reload({ skipAutoSync: true });
      onEmployeesChanged?.();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'เพิ่มพนักงานไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const onDeleteEmployee = async (emp: FaEmployee) => {
    const isMonthly = emp.type === 'monthly';
    const lastDay = dayNums[dayNums.length - 1] ?? (half === '1-15' ? 15 : 30);
    const periodLabel = isMonthly
      ? `เดือน ${formatMonthLabel(monthKey)}`
      : half === '1-15'
        ? `งวด 1 (วันที่ 1–15 ${formatMonthLabel(monthKey)})`
        : `งวด 2 (วันที่ 16–${lastDay} ${formatMonthLabel(monthKey)})`;
    const hasNightGuard =
      !isMonthly &&
      !isNightGuardOnlyEmployee(emp) &&
      hasActiveNightGuardInSummary(halfSummaryIndex.get(emp.id));
    const ok = window.confirm(
      hasNightGuard
        ? `ลบรายชื่อ "${emp.name}" ออกจากตารางคนทำงานใน${periodLabel} เท่านั้น?\n(รายชื่อและยอดค่าคนนอนในตารางคนนอนเฝ้าท่าจะยังคงอยู่ และสามารถดึงรายชื่อกลับมาในตารางคนทำงานได้ภายหลัง)`
        : `ลบรายชื่อ "${emp.name}" ออกจาก${periodLabel} เท่านั้น?\n(${
            isMonthly
              ? 'เดือนอื่นจะไม่ถูกลบ'
              : 'งวดอื่นและเดือนอื่นจะไม่ถูกลบ และไม่กระทบตารางคนนอนเฝ้าท่า'
          } และสามารถดึงรายชื่อกลับมาได้ภายหลัง)`,
    );
    if (!ok) return;
    setBusy(true);
    try {
      if (cellQueueRef.current.size > 0) {
        await Promise.allSettled(cellQueueRef.current.values());
      }
      await setEmployeeExcludedForPeriod(emp, true);
      void recordAuditLog({
        module: 'payroll',
        operation: 'delete',
        entityLabel: `${emp.name} (${periodLabel})`,
        entityId: emp.id,
        changes: [{ field: 'สถานะรายชื่อในงวด', before: 'แสดงในงวดนี้', after: 'นำออกจากงวดนี้' }],
      });
      await reload({ silent: true, skipAutoSync: true });
      onEmployeesChanged?.();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ลบรายชื่อออกจากงวดนี้ไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const onRestoreEmployeeInPeriod = async (emp: FaEmployee) => {
    setBusy(true);
    try {
      await setEmployeeExcludedForPeriod(emp, false);
      void recordAuditLog({
        module: 'payroll',
        operation: 'update',
        entityLabel: emp.name,
        entityId: emp.id,
        changes: [{ field: 'สถานะรายชื่อในงวด', before: 'นำออกจากงวดนี้', after: 'ดึงรายชื่อกลับมา' }],
      });
      await reload({ silent: true, skipAutoSync: true });
      onEmployeesChanged?.();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ดึงรายชื่อกลับมาไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const updateEmployeeBasePay = async (emp: FaEmployee, nextRate: number) => {
    if (nextRate <= 0 || nextRate === emp.basePay) return;
    const previous = emp.basePay;
    setEmployees((prev) =>
      prev.map((e) => (e.id === emp.id ? { ...e, basePay: nextRate } : e)),
    );
    try {
      const saved = await saveEmployee({
        id: emp.id,
        name: emp.name,
        type: emp.type,
        basePay: nextRate,
      });
      void recordAuditLog({
        module: 'payroll',
        operation: 'update',
        entityLabel: emp.name,
        entityId: emp.id,
        changes: [
          {
            field: 'เรทค่าจ้างต่อวัน (บาท)',
            before: formatMoney(previous),
            after: formatMoney(nextRate),
          },
        ],
      });
      setEmployees((prev) => prev.map((e) => (e.id === saved.id ? saved : e)));
      onEmployeesChanged?.();
    } catch (err) {
      setEmployees((prev) =>
        prev.map((e) => (e.id === emp.id ? { ...e, basePay: previous } : e)),
      );
      onError(err instanceof Error ? err.message : 'บันทึกเรทต่อวันไม่สำเร็จ');
    }
  };

  const commitCellUpdate = useCallback(
    (
      emp: FaEmployee,
      day: number,
      target:
        | { kind: 'work'; amount: number; workDays: number }
        | { kind: 'leave' }
        | { kind: 'clear' },
      errorFallback: string,
    ) => {
      const targetMonth = monthKeyRef.current;
      const workDate = dateForDay(targetMonth, day);
      const cellKey = `${emp.id}:${workDate}`;

      const previousLog =
        logsRef.current.find((l) => l.employeeId === emp.id && l.workDate === workDate) ?? null;

      const nextSeq = (cellVersionRef.current.get(cellKey) ?? 0) + 1;
      cellVersionRef.current.set(cellKey, nextSeq);

      const optimisticLog: FaWorkLog | null =
        target.kind === 'clear'
          ? null
          : {
              id: previousLog?.id || `optimistic-${emp.id}-${workDate}`,
              workDate,
              employeeId: emp.id,
              workDays: target.kind === 'leave' ? 1 : target.workDays,
              amount: target.kind === 'leave' ? 0 : target.amount,
              otAmount: previousLog?.otAmount ?? 0,
              notes: target.kind === 'leave' ? 'ลา' : '',
            };

      logsRef.current = applyCellLogUpdate(logsRef.current, emp.id, workDate, optimisticLog);
      setLogs((current) => applyCellLogUpdate(current, emp.id, workDate, optimisticLog));

      if (optimisticLog) {
        setAllLogDates((prev) => (prev.includes(workDate) ? prev : [...prev, workDate]));
      }

      setPendingCellSaves((n) => n + 1);
      const prevTask = cellQueueRef.current.get(cellKey) ?? Promise.resolve();
      const task = prevTask
        .catch(() => undefined)
        .then(async () => {
          const persistedId =
            persistedIdRef.current.get(cellKey) ??
            (previousLog && !previousLog.id.startsWith('optimistic-') ? previousLog.id : undefined);

          try {
            const saved = await setWorkDayAmount({
              employeeId: emp.id,
              workDate,
              amount: target.kind === 'work' ? target.amount : 0,
              workDays: target.kind === 'work' ? target.workDays : 1,
              notes: target.kind === 'leave' ? 'ลา' : '',
              existingId: persistedId,
            });

            const beforeCell = formatWorkCellAuditValue(previousLog);
            const afterCell = formatWorkCellAuditValue(
              target.kind === 'clear' ? null : (saved ?? optimisticLog),
            );
            if (beforeCell !== afterCell) {
              void recordAuditLog({
                module: 'payroll',
                operation:
                  target.kind === 'clear' ? 'delete' : previousLog ? 'update' : 'create',
                entityLabel: `${emp.name} (วันที่ ${workDate})`,
                entityId: cellKey,
                changes: [
                  {
                    field: 'ค่าแรง/สถานะรายวัน',
                    before: beforeCell,
                    after: afterCell,
                  },
                ],
              });
            }

            if (saved) persistedIdRef.current.set(cellKey, saved.id);
            else persistedIdRef.current.delete(cellKey);

            if (
              monthKeyRef.current === targetMonth &&
              cellVersionRef.current.get(cellKey) === nextSeq
            ) {
              logsRef.current = applyCellLogUpdate(logsRef.current, emp.id, workDate, saved);
              setLogs((current) => applyCellLogUpdate(current, emp.id, workDate, saved));
            }
          } catch (err) {
            if (
              monthKeyRef.current === targetMonth &&
              cellVersionRef.current.get(cellKey) === nextSeq
            ) {
              logsRef.current = applyCellLogUpdate(logsRef.current, emp.id, workDate, previousLog);
              setLogs((current) => applyCellLogUpdate(current, emp.id, workDate, previousLog));
            }
            onError(err instanceof Error ? err.message : errorFallback);
          } finally {
            setPendingCellSaves((n) => Math.max(0, n - 1));
          }
        });

      const tracked = task.finally(() => {
        if (cellQueueRef.current.get(cellKey) === tracked) {
          cellQueueRef.current.delete(cellKey);
        }
      });
      cellQueueRef.current.set(cellKey, tracked);
    },
    [onError],
  );

  const quickSetDay = useCallback(
    (emp: FaEmployee, day: number) => {
      if (emp.basePay <= 0) return;
      const workDate = dateForDay(monthKeyRef.current, day);
      const existing = logsRef.current.find(
        (l) => l.employeeId === emp.id && l.workDate === workDate,
      );
      const alreadyHasValue =
        existing && (isLeaveLog(existing) || (Number(existing.amount) || 0) > 0);
      if (alreadyHasValue) return;
      commitCellUpdate(
        emp,
        day,
        { kind: 'work', amount: emp.basePay, workDays: 1 },
        'บันทึกวันไม่สำเร็จ',
      );
    },
    [commitCellUpdate],
  );

  const stopDragFill = useCallback(() => {
    isDragFillingRef.current = false;
  }, []);

  useEffect(() => {
    window.addEventListener('pointerup', stopDragFill);
    window.addEventListener('pointercancel', stopDragFill);
    window.addEventListener('mouseup', stopDragFill);
    window.addEventListener('blur', stopDragFill);
    return () => {
      window.removeEventListener('pointerup', stopDragFill);
      window.removeEventListener('pointercancel', stopDragFill);
      window.removeEventListener('mouseup', stopDragFill);
      window.removeEventListener('blur', stopDragFill);
    };
  }, [stopDragFill]);

  const handleStartDragFill = useCallback(
    (emp: FaEmployee, day: number) => {
      isDragFillingRef.current = true;
      quickSetDay(emp, day);
    },
    [quickSetDay],
  );

  const handleDragEnterEmpty = useCallback(
    (emp: FaEmployee, day: number) => {
      if (!isDragFillingRef.current) return;
      quickSetDay(emp, day);
    },
    [quickSetDay],
  );

  const editDayCell = useCallback(
    (emp: FaEmployee, day: number, raw: string) => {
      const trimmed = raw.trim();
      if (trimmed === 'ลา') {
        commitCellUpdate(emp, day, { kind: 'leave' }, 'บันทึกยอดวันไม่สำเร็จ');
        return;
      }
      const amount = Number(trimmed.replace(/,/g, '')) || 0;
      if (amount <= 0) {
        commitCellUpdate(emp, day, { kind: 'clear' }, 'บันทึกยอดวันไม่สำเร็จ');
        return;
      }
      const workDays =
        emp.basePay > 0 ? Math.round((amount / emp.basePay) * 100) / 100 : 1;
      commitCellUpdate(
        emp,
        day,
        { kind: 'work', amount, workDays: workDays > 0 ? workDays : 1 },
        'บันทึกยอดวันไม่สำเร็จ',
      );
    },
    [commitCellUpdate],
  );

  const handleHoverDay = useCallback((day: number | null) => {
    const prev = hoveredDayRef.current;
    if (prev === day) return;
    if (prev !== null) {
      dayHeaderRefs.current.get(prev)?.classList.remove('bg-sky-100', 'text-sky-900');
    }
    hoveredDayRef.current = day;
    if (day !== null) {
      dayHeaderRefs.current.get(day)?.classList.add('bg-sky-100', 'text-sky-900');
    }
  }, []);

  const commitNightDayCell = useCallback(
    (emp: FaEmployee, day: number, amount: number | null) => {
      const targetPeriodKey = periodKey(monthKeyRef.current, halfRef.current);
      const currentPeriodDays = daysForHalf(monthKeyRef.current, halfRef.current);
      const queueKey = `${targetPeriodKey}|${emp.id}`;
      const currentSummary = monthSummariesRef.current.find(
        (s) => s.periodKey === targetPeriodKey && s.employeeId === emp.id,
      );
      const curMeta = parseDailyPeriodMeta(currentSummary?.notes);
      const baseDays =
        curMeta.nightDays && Object.keys(curMeta.nightDays).length > 0
          ? curMeta.nightDays
          : currentPeriodDays.length > 0 && curMeta.nightCount === currentPeriodDays.length
            ? buildFullPeriodNightDays(currentPeriodDays, curMeta.nightRate)
            : {};
      const nextDays: Record<string, number> = { ...baseDays };
      const beforeNightAmt = Number(baseDays[String(day)]) || 0;
      const afterNightAmt = amount != null && amount > 0 ? Math.round(amount * 100) / 100 : 0;
      if (afterNightAmt > 0) {
        nextDays[String(day)] = afterNightAmt;
      } else {
        delete nextDays[String(day)];
      }
      const normalizedDays = Object.keys(nextDays).length > 0 ? nextDays : undefined;
      const { nightCount, nightAmount } = summarizeNightDays(normalizedDays, curMeta.nightRate);
      const nextMeta: DailyPeriodMeta = {
        ...curMeta,
        nightDays: normalizedDays,
        nightCount,
        nightAmount,
        nightListed: curMeta.nightListed || Boolean(normalizedDays),
        excluded: isNightGuardOnlyEmployee(emp) ? false : curMeta.excluded,
      };
      const optimisticSummary: FaWorkPeriodSummary = {
        id:
          currentSummary?.id ||
          summaryIdRef.current.get(queueKey) ||
          `optimistic-${targetPeriodKey}-${emp.id}`,
        periodKey: targetPeriodKey,
        employeeId: emp.id,
        paid: currentSummary?.paid ?? false,
        specialAmount: currentSummary?.specialAmount ?? 0,
        advanceAmount: currentSummary?.advanceAmount ?? 0,
        notes: serializeDailyPeriodMeta(nextMeta),
      };

      monthSummariesRef.current = applyPeriodSummaryUpdate(
        monthSummariesRef.current,
        optimisticSummary,
      );
      setMonthSummaries((prev) => applyPeriodSummaryUpdate(prev, optimisticSummary));

      setPendingCellSaves((n) => n + 1);
      const prevTask = summaryQueueRef.current.get(queueKey) ?? Promise.resolve();
      const task = prevTask
        .catch(() => undefined)
        .then(async () => {
          const persistedId =
            summaryIdRef.current.get(queueKey) ??
            (currentSummary && !currentSummary.id.startsWith('optimistic-')
              ? currentSummary.id
              : undefined);
          try {
            const saved = await saveWorkPeriodSummary({
              id: persistedId,
              periodKey: targetPeriodKey,
              employeeId: emp.id,
              paid: optimisticSummary.paid,
              specialAmount: optimisticSummary.specialAmount,
              advanceAmount: optimisticSummary.advanceAmount,
              notes: optimisticSummary.notes,
            });
            if (beforeNightAmt !== afterNightAmt) {
              void recordAuditLog({
                module: 'payroll',
                operation: 'update',
                entityLabel: `คนนอนเฝ้าท่า ${emp.name} (วันที่ ${dateForDay(monthKeyRef.current, day)})`,
                entityId: queueKey,
                changes: [
                  {
                    field: 'ค่าเฝ้าท่ารายคืน',
                    before: beforeNightAmt > 0 ? `${formatMoney(beforeNightAmt)} บาท` : 'ว่าง',
                    after: afterNightAmt > 0 ? `${formatMoney(afterNightAmt)} บาท` : 'ว่าง',
                  },
                ],
              });
            }
            summaryIdRef.current.set(queueKey, saved.id);
            const patchId = (list: FaWorkPeriodSummary[]) =>
              list.map((s) =>
                s.periodKey === saved.periodKey && s.employeeId === saved.employeeId
                  ? { ...s, id: saved.id }
                  : s,
              );
            monthSummariesRef.current = patchId(monthSummariesRef.current);
            setMonthSummaries(patchId);
          } catch (err) {
            onError(err instanceof Error ? err.message : 'บันทึกวันนอนเฝ้าท่าไม่สำเร็จ');
          } finally {
            setPendingCellSaves((n) => Math.max(0, n - 1));
          }
        });

      const tracked = task.finally(() => {
        if (summaryQueueRef.current.get(queueKey) === tracked) {
          summaryQueueRef.current.delete(queueKey);
        }
      });
      summaryQueueRef.current.set(queueKey, tracked);
    },
    [onError],
  );

  const patchDailySummary = async (
    emp: FaEmployee,
    patch: { paid?: boolean; specialAmount?: number; metaPatch?: Partial<DailyPeriodMeta> },
  ) => {
    const queueKey = `${pKey}|${emp.id}`;
    const queued = summaryQueueRef.current.get(queueKey);
    if (queued) {
      await queued.catch(() => undefined);
    }
    const current =
      monthSummariesRef.current.find((s) => s.periodKey === pKey && s.employeeId === emp.id) ??
      halfSummaryIndex.get(emp.id);
    const curMeta = parseDailyPeriodMeta(current?.notes);
    const nextMeta = patch.metaPatch ? { ...curMeta, ...patch.metaPatch } : curMeta;
    const beforePaid = current?.paid ?? false;
    const afterPaid = patch.paid ?? beforePaid;
    const beforeSpecial = current?.specialAmount ?? 0;
    const afterSpecial = patch.specialAmount ?? beforeSpecial;
    setBusy(true);
    try {
      await saveWorkPeriodSummary({
        id:
          summaryIdRef.current.get(queueKey) ??
          (current && !current.id.startsWith('optimistic-') ? current.id : undefined),
        periodKey: pKey,
        employeeId: emp.id,
        paid: afterPaid,
        specialAmount: afterSpecial,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta(nextMeta),
      });
      void recordAuditLog({
        module: 'payroll',
        operation: 'update',
        entityLabel: `สรุปงวด ${pKey} — ${emp.name}`,
        entityId: queueKey,
        changes: diffFields([
          { label: 'สถานะจ่ายเงินแล้ว', before: beforePaid, after: afterPaid },
          { label: 'เงินพิเศษ (บาท)', before: beforeSpecial, after: afterSpecial },
          { label: 'ชั่วโมง OT', before: curMeta.otHours, after: nextMeta.otHours },
          { label: 'เงิน OT (บาท)', before: curMeta.otAmount, after: nextMeta.otAmount },
          { label: 'จำนวนคืนเฝ้าท่า', before: curMeta.nightCount, after: nextMeta.nightCount },
          { label: 'เรทเฝ้าท่า/คืน (บาท)', before: curMeta.nightRate, after: nextMeta.nightRate },
          { label: 'รวมค่าเฝ้าท่า (บาท)', before: curMeta.nightAmount, after: nextMeta.nightAmount },
          {
            label: 'ฝ่ายที่ต้องจ่าย',
            before: curMeta.paidBy ?? null,
            after: nextMeta.paidBy ?? null,
            format: (v) => formatPaidByAudit(v as string | null),
          },
          { label: 'หมายเหตุ', before: curMeta.note, after: nextMeta.note },
        ]),
      });
      await reload({ silent: true });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'บันทึกสรุปไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleAddCustomNightGuard = async (input: {
    name: string;
    nightCount: number;
    nightRate: number;
    nightAmount: number;
    nightDays?: Record<string, number>;
    paymentMethod?: PayrollPaymentMethod | null;
  }) => {
    const trimmed = input.name.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      const existing = activeEmployees.find(
        (e) => e.name.trim().toLowerCase() === trimmed.toLowerCase(),
      );
      const targetEmp =
        existing ??
        (await saveEmployee({
          id: newId('emp-night'),
          name: trimmed,
          type: 'daily',
          basePay: 0,
        }));
      const current =
        monthSummariesRef.current.find(
          (s) => s.periodKey === pKey && s.employeeId === targetEmp.id,
        ) ?? halfSummaryIndex.get(targetEmp.id);
      const curMeta = parseDailyPeriodMeta(current?.notes);
      const nextPaymentMethod =
        input.paymentMethod !== undefined
          ? normalizePaymentMethod(input.paymentMethod)
          : (curMeta.paymentMethod ?? null);
      const nextMeta: DailyPeriodMeta = {
        ...curMeta,
        nightCount: input.nightCount,
        nightRate: input.nightRate,
        nightAmount: input.nightAmount,
        ...(input.nightDays ? { nightDays: input.nightDays } : {}),
        ...(nextPaymentMethod ? { paymentMethod: nextPaymentMethod } : {}),
        nightListed: true,
        excluded: isNightGuardOnlyEmployee(targetEmp) ? false : curMeta.excluded,
      };
      await saveWorkPeriodSummary({
        id: current && !current.id.startsWith('optimistic-') ? current.id : undefined,
        periodKey: pKey,
        employeeId: targetEmp.id,
        paid: current?.paid ?? false,
        specialAmount: current?.specialAmount ?? 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta(nextMeta),
      });
      if (nextPaymentMethod) {
        await saveWorkPeriodSummary({
          periodKey: EMPLOYEE_PAYMENT_DEFAULT_PERIOD_KEY,
          employeeId: targetEmp.id,
          paid: false,
          specialAmount: 0,
          advanceAmount: 0,
          notes: serializeEmployeePaymentDefault(nextPaymentMethod),
        });
      }
      void recordAuditLog({
        module: 'payroll',
        operation: existing ? 'update' : 'create',
        entityLabel: `คนนอนเฝ้าท่า ${targetEmp.name} (${pKey})`,
        entityId: targetEmp.id,
        changes: diffFields([
          { label: 'จำนวนคืนเฝ้าท่า', before: curMeta.nightCount, after: nextMeta.nightCount },
          { label: 'เรทต่อคืน (บาท)', before: curMeta.nightRate, after: nextMeta.nightRate },
          { label: 'รวมค่าเฝ้าท่า (บาท)', before: curMeta.nightAmount, after: nextMeta.nightAmount },
        ]),
      });
      await reload({ silent: true, skipAutoSync: true });
      if (!existing) {
        onEmployeesChanged?.();
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'เพิ่มคนนอนเฝ้าท่าไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const patchMonthlySummary = async (emp: FaEmployee, patch: { paid?: boolean; notes?: string }) => {
    const current = monthlySummaries.find((s) => s.employeeId === emp.id);
    const beforePaid = current?.paid ?? false;
    const afterPaid = patch.paid ?? beforePaid;
    const beforeNotes = current?.notes ?? '';
    const afterNotes = patch.notes ?? beforeNotes;
    const beforeMeta = parseMonthlyPeriodMeta(beforeNotes);
    const afterMeta = parseMonthlyPeriodMeta(afterNotes);
    setBusy(true);
    try {
      await saveWorkPeriodSummary({
        id: current?.id,
        periodKey: mKey,
        employeeId: emp.id,
        paid: afterPaid,
        specialAmount: current?.specialAmount ?? 0,
        advanceAmount: 0,
        notes: afterNotes,
      });
      void recordAuditLog({
        module: 'payroll',
        operation: 'update',
        entityLabel: `เงินเดือน ${formatMonthLabel(monthKey)} — ${emp.name}`,
        entityId: `${mKey}|${emp.id}`,
        changes: diffFields([
          { label: 'สถานะจ่ายเงินแล้ว', before: beforePaid, after: afterPaid },
          { label: 'ตำแหน่ง', before: beforeMeta.position, after: afterMeta.position },
          {
            label: 'ค่าตำแหน่ง (บาท)',
            before: beforeMeta.positionAllowance,
            after: afterMeta.positionAllowance,
          },
          { label: 'ค่า OT (บาท)', before: beforeMeta.otAmount, after: afterMeta.otAmount },
          { label: 'รายได้อื่นๆ (บาท)', before: beforeMeta.otherIncome, after: afterMeta.otherIncome },
          {
            label: 'ฝ่ายที่ต้องจ่าย',
            before: beforeMeta.paidBy ?? null,
            after: afterMeta.paidBy ?? null,
            format: (v) => formatPaidByAudit(v as string | null),
          },
          { label: 'หมายเหตุ', before: beforeMeta.note, after: afterMeta.note },
        ]),
      });
      await reload({ silent: true, skipAutoSync: true });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'บันทึกข้อมูลรายเดือนไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const updateEmployeePaymentMethod = async (
    emp: FaEmployee,
    periodKind: 'daily' | 'monthly',
    nextMethod: PayrollPaymentMethod | null,
  ) => {
    const targetPeriodKey = periodKind === 'monthly' ? mKey : pKey;
    const queueKey = `${targetPeriodKey}|${emp.id}`;
    const queued = summaryQueueRef.current.get(queueKey);
    if (queued) {
      await queued.catch(() => undefined);
    }

    const previousMonthSummaries = monthSummariesRef.current;
    const previousDefaults = paymentDefaultsRef.current;

    const current =
      previousMonthSummaries.find(
        (s) => s.periodKey === targetPeriodKey && s.employeeId === emp.id,
      ) ?? (periodKind === 'monthly' ? monthlySummaryIndex.get(emp.id) : halfSummaryIndex.get(emp.id));

    const nextNotes =
      periodKind === 'monthly'
        ? serializeMonthlyPeriodMeta({
            ...parseMonthlyPeriodMeta(current?.notes),
            paymentMethod: nextMethod,
          })
        : serializeDailyPeriodMeta({
            ...parseDailyPeriodMeta(current?.notes),
            paymentMethod: nextMethod,
          });

    const optimisticPeriodSummary: FaWorkPeriodSummary = {
      id:
        summaryIdRef.current.get(queueKey) ??
        (current && !current.id.startsWith('optimistic-')
          ? current.id
          : `optimistic-${targetPeriodKey}-${emp.id}`),
      periodKey: targetPeriodKey,
      employeeId: emp.id,
      paid: current?.paid ?? false,
      specialAmount: current?.specialAmount ?? 0,
      advanceAmount: current?.advanceAmount ?? 0,
      notes: nextNotes,
    };

    const currentDefault = previousDefaults.find((s) => s.employeeId === emp.id);
    const prevEffectiveMethod = resolvePaymentMethod(
      periodKind === 'monthly'
        ? parseMonthlyPeriodMeta(current?.notes).paymentMethod
        : parseDailyPeriodMeta(current?.notes).paymentMethod,
      parseEmployeePaymentDefault(currentDefault?.notes),
    );
    const optimisticDefaultSummary: FaWorkPeriodSummary = {
      id:
        currentDefault && !currentDefault.id.startsWith('optimistic-')
          ? currentDefault.id
          : `optimistic-paydef-${emp.id}`,
      periodKey: EMPLOYEE_PAYMENT_DEFAULT_PERIOD_KEY,
      employeeId: emp.id,
      paid: false,
      specialAmount: 0,
      advanceAmount: 0,
      notes: serializeEmployeePaymentDefault(nextMethod),
    };

    monthSummariesRef.current = applyPeriodSummaryUpdate(
      previousMonthSummaries,
      optimisticPeriodSummary,
    );
    setMonthSummaries(monthSummariesRef.current);

    paymentDefaultsRef.current = applyPeriodSummaryUpdate(
      previousDefaults,
      optimisticDefaultSummary,
    );
    setPaymentDefaults(paymentDefaultsRef.current);

    try {
      const [savedPeriod, savedDefault] = await Promise.all([
        saveWorkPeriodSummary({
          id:
            summaryIdRef.current.get(queueKey) ??
            (current && !current.id.startsWith('optimistic-') ? current.id : undefined),
          periodKey: targetPeriodKey,
          employeeId: emp.id,
          paid: optimisticPeriodSummary.paid,
          specialAmount: optimisticPeriodSummary.specialAmount,
          advanceAmount: optimisticPeriodSummary.advanceAmount,
          notes: optimisticPeriodSummary.notes,
        }),
        saveWorkPeriodSummary({
          id:
            currentDefault && !currentDefault.id.startsWith('optimistic-')
              ? currentDefault.id
              : undefined,
          periodKey: EMPLOYEE_PAYMENT_DEFAULT_PERIOD_KEY,
          employeeId: emp.id,
          paid: false,
          specialAmount: 0,
          advanceAmount: 0,
          notes: optimisticDefaultSummary.notes,
        }),
      ]);
      summaryIdRef.current.set(queueKey, savedPeriod.id);
      monthSummariesRef.current = applyPeriodSummaryUpdate(monthSummariesRef.current, savedPeriod);
      setMonthSummaries(monthSummariesRef.current);
      paymentDefaultsRef.current = applyPeriodSummaryUpdate(
        paymentDefaultsRef.current,
        savedDefault,
      );
      setPaymentDefaults(paymentDefaultsRef.current);
      if (prevEffectiveMethod !== nextMethod) {
        void recordAuditLog({
          module: 'payroll',
          operation: 'update',
          entityLabel: `${emp.name} (${targetPeriodKey})`,
          entityId: queueKey,
          changes: [
            {
              field: 'ช่องทางรับเงิน',
              before: formatPaymentMethodAudit(prevEffectiveMethod),
              after: formatPaymentMethodAudit(nextMethod),
            },
          ],
        });
      }
    } catch (err) {
      monthSummariesRef.current = previousMonthSummaries;
      setMonthSummaries(previousMonthSummaries);
      paymentDefaultsRef.current = previousDefaults;
      setPaymentDefaults(previousDefaults);
      onError(err instanceof Error ? err.message : 'บันทึกช่องทางรับเงินไม่สำเร็จ');
    }
  };

  const handlePaymentSummaryMethodChange = async (
    entry: PayrollPaymentEntry,
    nextMethod: PayrollPaymentMethod | null,
  ) => {
    const emp = employees.find((e) => e.id === entry.employeeId);
    if (!emp) return;
    await updateEmployeePaymentMethod(emp, entry.periodKind, nextMethod);
  };

  const handlePaymentSummaryTogglePaid = async (entry: PayrollPaymentEntry, paid: boolean) => {
    const emp = employees.find((e) => e.id === entry.employeeId);
    if (!emp) return;
    if (entry.periodKind === 'monthly') {
      await patchMonthlySummary(emp, { paid });
    } else {
      await patchDailySummary(emp, { paid });
    }
  };

  useEffect(() => {
    if (!pendingTablePrint || loading || tab !== 'print_table') return;
    setPendingTablePrint(false);
    window.print();
  }, [pendingTablePrint, loading, tab]);

  const handleOpenAndPrintTable = () => {
    if (tab !== 'print_table') {
      setTab('print_table');
      setPendingTablePrint(true);
    } else {
      window.print();
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="ประเภทพนักงาน">
          {SCHEDULE_TABS.map((t) => (
            <Button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              variant={tab === t.key ? 'primary' : 'ghost'}
              onClick={() => setTab(t.key)}
            >
              {t.label}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={loading}
            onClick={handleOpenAndPrintTable}
          >
            <Printer size={15} aria-hidden />
            พิมพ์ตารางทั้งหมด
          </Button>
          <Button type="button" onClick={openAddModal}>
            เพิ่มรายชื่อ
          </Button>
        </div>
      </div>

      <Card className="space-y-3 p-3 sm:px-4 print:hidden">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex flex-nowrap items-center gap-1.5">
            <Button
              type="button"
              variant="secondary"
              className="min-h-10 min-w-10 shrink-0 px-0"
              onClick={() => onMonthChange(shiftMonth(monthKey, -1))}
              aria-label="เดือนก่อน"
            >
              ‹
            </Button>
            <Select
              className="min-h-10 w-auto min-w-[10.5rem] py-2 font-medium"
              value={monthOptions.includes(monthKey) ? monthKey : monthOptions[0] || monthKey}
              onChange={(e) => onMonthChange(e.target.value)}
              aria-label="เดือน"
            >
              {!monthOptions.includes(monthKey) ? (
                <option value={monthKey}>{formatMonthLabel(monthKey)}</option>
              ) : null}
              {monthOptions.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m)}
                </option>
              ))}
            </Select>
            <Button
              type="button"
              variant="secondary"
              className="min-h-10 min-w-10 shrink-0 px-0"
              onClick={() => onMonthChange(shiftMonth(monthKey, 1))}
              aria-label="เดือนถัดไป"
              disabled={shiftMonth(monthKey, 1) > currentMonthKey() && !monthOptions.includes(shiftMonth(monthKey, 1))}
            >
              ›
            </Button>
          </div>

          {tab !== 'monthly' ? (
            <div className="flex gap-2">
              <Button
                type="button"
                variant={half === '1-15' ? 'primary' : 'secondary'}
                onClick={() => {
                  setHalf('1-15');
                  setIncludeMonthlyInPaymentSummary(false);
                }}
              >
                งวด 1 (วันที่ 1–15)
              </Button>
              <Button
                type="button"
                variant={half === '16-end' ? 'primary' : 'secondary'}
                onClick={() => {
                  setHalf('16-end');
                  setIncludeMonthlyInPaymentSummary(true);
                }}
              >
                งวด 2 (วันที่ 16–สิ้นเดือน)
              </Button>
            </div>
          ) : null}

          <span className="text-sm text-muted">{formatMonthLabel(monthKey)}</span>

          {pendingCellSaves > 0 ? (
            <span aria-live="polite" className="text-xs font-medium text-sky-700">
              กำลังบันทึก ({pendingCellSaves})…
            </span>
          ) : null}

          {canSyncGoldenMolePayrollMonth(monthKey) ? (
            <Button
              type="button"
              variant="secondary"
              className="ml-auto min-h-10 text-xs sm:text-sm"
              disabled={syncingGm || busy}
              onClick={() => void handleManualSync()}
            >
              <RefreshCw size={15} aria-hidden className={syncingGm ? 'animate-spin' : ''} />
              {syncingGm ? 'กำลังดึงจากเว็บหลัก…' : 'ดึงค่าแรง/ลาจากเว็บหลัก'}
            </Button>
          ) : null}
        </div>
        {tab === 'monthly' ? (
          <p className="text-xs text-muted">
            ตารางสรุปเงินเดือนพนักงานประจำ (รายเดือน) · หักเบิกล่วงหน้าดึงจากแท็บ “รายการเบิกเงิน” อัตโนมัติ · กำหนดฝ่ายที่ต้องจ่าย (A / B / A และ B) และช่องทางรับเงิน (เงินสด / เงินโอน) ได้โดยตรง
          </p>
        ) : tab === 'print_table' ? (
          <p className="text-xs text-muted">
            ตารางพร้อมพิมพ์เงินเดือนและค่าแรงพนักงานทั้งหมด — เลือกพิมพ์ตารางเต็มพร้อมวันที่รายวัน (A4 แนวนอน) หรือตารางสรุปยอด (A4 แนวตั้ง) และติ๊กรวมพนักงานประจำรายเดือนได้
          </p>
        ) : tab === 'payment_summary' ? (
          <p className="text-xs text-muted">
            สรุปยอดเตรียมเงินสดและยอดเงินโอนแยกตามรายชื่อพนักงานทั้งหมด — สามารถเลือกงวด 1 / งวด 2 และติ๊กรวมพนักงานประจำรายเดือนเพื่อเตรียมจ่ายพร้อมกันได้
          </p>
        ) : tab === 'night_guard' ? (
          <p className="text-xs text-muted">
            คลิกหรือลากเมาส์ผ่านช่องวันที่เพื่อลงค่าคนนอนเฝ้าท่าได้ทันที (ค่าเริ่มต้น 200 บาท/คืน) · คลิกช่องที่มีตัวเลขเพื่อแก้หรือลบ · กด “แสดงทุกคนทั้งหมด” เพื่อลงรายวันให้ทุกคนพร้อมกัน หรือเพิ่มชื่อคนนอนใหม่ได้โดยตรง
          </p>
        ) : (
          <p className="text-xs text-muted">
            คลิกหรือลากเมาส์ผ่านช่องว่างเพื่อลงค่าแรงเต็มวันได้ทันที · คลิกช่องที่มีตัวเลขเพื่อแก้ (เช่น 250, ลา หรือลบให้ว่าง) · คอลัมน์เบิกดึงจากแท็บ “รายการเบิกเงิน” อัตโนมัติ
            {canSyncGoldenMolePayrollMonth(monthKey)
              ? ' · เชื่อมข้อมูลเมนู “ค่าแรง/ลา” และคนขับรถแม็คโครจากเว็บหลักอัตโนมัติ'
              : ''}
          </p>
        )}
        {syncMessage ? (
          <p role="status" className="text-xs font-medium text-accent">
            {syncMessage}
          </p>
        ) : null}
        {syncWarning ? (
          <p role="alert" className="text-xs text-amber-800">
            หมายเหตุการเชื่อมต่อเว็บหลัก: {syncWarning}
          </p>
        ) : null}
      </Card>

      {tab === 'print_table' ? (
        loading ? (
          <p className="text-sm text-muted">กำลังโหลดตารางพิมพ์เงินเดือนและค่าแรง…</p>
        ) : (
          <PrintablePayrollTablePanel
            monthKey={monthKey}
            half={half}
            dayNums={dayNums}
            dailyRows={printableDailyRows}
            monthlyRows={printableMonthlyRows}
            includeMonthly={includeMonthlyInPaymentSummary}
            onToggleIncludeMonthly={setIncludeMonthlyInPaymentSummary}
          />
        )
      ) : tab === 'payment_summary' ? (
        loading ? (
          <p className="text-sm text-muted">กำลังโหลดสรุปรายการเตรียมเงินสด / เงินโอน…</p>
        ) : (
          <PayrollPaymentSummaryPanel
            monthKey={monthKey}
            half={half}
            dailyEntries={dailyPaymentEntries}
            monthlyEntries={monthlyPaymentEntries}
            includeMonthly={includeMonthlyInPaymentSummary}
            onToggleIncludeMonthly={setIncludeMonthlyInPaymentSummary}
            busy={busy}
            onChangePaymentMethod={handlePaymentSummaryMethodChange}
            onTogglePaid={handlePaymentSummaryTogglePaid}
          />
        )
      ) : tab === 'monthly' ? (
        loading ? (
          <p className="text-sm text-muted">กำลังโหลดตารางพนักงานรายเดือน…</p>
        ) : (
          <div className="space-y-4">
            <MonthlyPayrollPanel
              monthKey={monthKey}
              employees={monthlyEmployees}
              summaries={monthlySummaries}
              advances={advances}
              busy={busy}
              paymentDefaults={paymentDefaultByEmployee}
              onSaveSummary={patchMonthlySummary}
              onChangePaymentMethod={(emp, next) =>
                updateEmployeePaymentMethod(emp, 'monthly', next)
              }
              onDeleteEmployee={onDeleteEmployee}
              onOpenSlip={(empId) =>
                onOpenSlip?.({ mode: 'monthly', monthKey, half, employeeId: empId })
              }
              onOpenPaymentSummary={() => {
                setIncludeMonthlyInPaymentSummary(true);
                setTab('payment_summary');
              }}
            />
            {excludedInCurrentView.length > 0 ? (
              <Card className="flex flex-wrap items-center gap-2 border-amber-200/80 bg-amber-50/40 px-3.5 py-2.5 text-xs">
                <span className="font-medium text-amber-950">
                  รายชื่อที่ลบออกจากเดือนนี้ ({excludedInCurrentView.length} คน):
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {excludedInCurrentView.map((emp) => (
                    <button
                      key={emp.id}
                      type="button"
                      disabled={busy}
                      onClick={() => void onRestoreEmployeeInPeriod(emp)}
                      aria-label={`ดึง ${emp.name} กลับมาในเดือนนี้`}
                      className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
                    >
                      + ดึงกลับ: {emp.name}
                    </button>
                  ))}
                </div>
              </Card>
            ) : null}
          </div>
        )
      ) : tab === 'night_guard' ? (
        loading ? (
          <p className="text-sm text-muted">กำลังโหลดตารางคนนอนเฝ้าท่า…</p>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Card className="p-3">
                <p className="text-xs text-muted">คนนอนในงวดนี้</p>
                <p className="mt-1 text-lg font-semibold tabular-nums text-ink">
                  {nightGuardKpis.activeCount} คน · {formatMoney(nightGuardKpis.nights)} คืน
                </p>
                <p className="text-xs text-muted">
                  รายชื่อในตาราง {nightGuardKpis.listedCount} คน (ทั้งหมด {nightGuardRowData.length} คน)
                </p>
              </Card>
              <Card className="p-3">
                <p className="text-xs text-muted">สถานะจ่ายค่าคนนอน</p>
                <p className="mt-1 text-lg font-semibold tabular-nums text-ink">
                  รับแล้ว {nightGuardKpis.paidCount} คน
                </p>
                <p className="text-xs text-muted">รอจ่าย {nightGuardKpis.unpaidCount} คน</p>
              </Card>
              <Card className="p-3">
                <p className="text-xs text-muted">ค่าคนนอนเฉลี่ยต่อคืน</p>
                <p className="mt-1 text-lg font-semibold tabular-nums text-ink">
                  {nightGuardKpis.nights > 0
                    ? `${formatMoney(Math.round(nightGuardKpis.amount / nightGuardKpis.nights))} บาท`
                    : '—'}
                </p>
              </Card>
              <Card className="border-orange-200 bg-orange-50 p-3">
                <p className="text-xs font-medium text-orange-900">รวมค่าคนนอนเฝ้าท่างวดนี้</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-ink">
                  {formatMoney(nightGuardKpis.amount)}
                </p>
                <p className="text-xs text-muted">ซิงก์เข้ายอดค่าแรงงวดนี้และรายงานอัตโนมัติ</p>
              </Card>
            </div>

            <NightGuardTablePanel
              monthKey={monthKey}
              half={half}
              rows={nightGuardRowData}
              busy={busy}
              onUpdateNight={(emp, patch) => patchDailySummary(emp, { metaPatch: patch })}
              onSetNightDay={commitNightDayCell}
              onUpdateNote={(emp, note) => patchDailySummary(emp, { metaPatch: { note } })}
              onUpdatePaymentMethod={(emp, next) =>
                updateEmployeePaymentMethod(emp, 'daily', next)
              }
              onAddCustomNightGuard={handleAddCustomNightGuard}
              onTogglePaid={(emp, paid) => patchDailySummary(emp, { paid })}
              onOpenSlip={
                onOpenSlip
                  ? (empId) => {
                      const target = employees.find((e) => e.id === empId);
                      onOpenSlip({
                        mode: target?.type === 'monthly' ? 'monthly' : 'daily',
                        monthKey,
                        half,
                        employeeId: empId,
                      });
                    }
                  : undefined
              }
            />

            {excludedInCurrentView.length > 0 ? (
              <Card className="flex flex-wrap items-center gap-2 border-amber-200/80 bg-amber-50/40 px-3.5 py-2.5 text-xs">
                <span className="font-medium text-amber-950">
                  รายชื่อคนนอนเฝ้าท่าที่ลบออกจากงวดนี้ ({excludedInCurrentView.length} คน):
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {excludedInCurrentView.map((emp) => (
                    <button
                      key={emp.id}
                      type="button"
                      disabled={busy}
                      onClick={() => void onRestoreEmployeeInPeriod(emp)}
                      aria-label={`ดึง ${emp.name} กลับมาในงวดนี้`}
                      className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
                    >
                      + ดึงกลับ: {emp.name}
                    </button>
                  ))}
                </div>
              </Card>
            ) : null}
          </div>
        )
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Card className="p-3">
              <p className="text-xs text-muted">คนงานในงวดนี้</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-ink">
                {visibleDailyEmployees.length} คน
              </p>
            </Card>
            <Card className="p-3">
              <p className="text-xs text-muted">รวมค่าแรงปกติ</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-ink">
                {formatMoney(tableTotals.regularWage)}
              </p>
            </Card>
            <Card className="p-3">
              <p className="text-xs text-muted">OT + ค่าคนนอน + พิเศษ</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-ink">
                {formatMoney(
                  tableTotals.otAmount +
                    tableTotals.nightAmount +
                    kpiExtraNight +
                    tableTotals.specialAmount,
                )}
              </p>
              <p className="text-xs text-muted">
                OT {formatMoney(tableTotals.otAmount)} · นอน{' '}
                {formatMoney(tableTotals.nightAmount + kpiExtraNight)}
              </p>
            </Card>
            <Card className="p-3">
              <p className="text-xs text-muted">รวมเบิกล่วงหน้า</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-ink">
                {formatMoney(tableTotals.advanceAmount + kpiExtraNightAdvance)}
              </p>
            </Card>
            <Card className="border-orange-200 bg-orange-50 p-3">
              <p className="text-xs font-medium text-orange-900">รวมเงินได้งวดนี้ (ต้นทุนจริง)</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-ink">
                {formatMoney(tableTotals.totalEarnings + kpiExtraNight)}
              </p>
              <p className="text-xs text-muted">
                จ่ายสุทธิหลังหักเบิก{' '}
                {formatMoney(tableTotals.netPay + kpiExtraNight - kpiExtraNightAdvance)} · รายเดือน{' '}
                {formatMoney(kpis.monthlyEarnings)}
              </p>
            </Card>
          </div>

          {!loading ? (
            <Card className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-semibold text-ink">สรุปเตรียมจ่าย (สุทธิ):</span>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-medium tabular-nums text-emerald-900">
                  <Banknote size={13} aria-hidden />
                  เงินสด {visibleDailyPaymentSummary.cash.count} คน ·{' '}
                  {formatMoney(visibleDailyPaymentSummary.cash.totalNetPay)} บาท
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 font-medium tabular-nums text-sky-900">
                  <Landmark size={13} aria-hidden />
                  เงินโอน {visibleDailyPaymentSummary.transfer.count} คน ·{' '}
                  {formatMoney(visibleDailyPaymentSummary.transfer.totalNetPay)} บาท
                </span>
                {visibleDailyPaymentSummary.unset.count > 0 ? (
                  <span className="tabular-nums text-amber-800">
                    ยังไม่ระบุ {visibleDailyPaymentSummary.unset.count} คน (
                    {formatMoney(visibleDailyPaymentSummary.unset.totalNetPay)} บาท)
                  </span>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => setTab('payment_summary')}
                className="font-medium text-accent hover:underline"
              >
                เปิดสรุปเตรียมเงินสด / โอนทั้งหมด →
              </button>
            </Card>
          ) : null}

          {loading ? (
            <p className="text-sm text-muted">กำลังโหลดตาราง…</p>
          ) : dailyRowData.length === 0 ? (
            <Card className="p-4">
              <p className="text-sm text-muted">ยังไม่มีรายชื่อคนงานในกลุ่มนี้ — กด “เพิ่มรายชื่อ” เพื่อเริ่มต้น</p>
            </Card>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border bg-white">
              <table className="min-w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-slate-100 text-ink">
                    <th className="px-1.5 py-2 text-center font-medium">#</th>
                    <th className="px-1.5 py-2 text-center font-medium">รับแล้ว</th>
                    <th className="md:sticky md:left-0 md:z-10 bg-slate-100 px-2 py-2 font-medium">รายชื่อ</th>
                    <th className="px-1.5 py-2 text-right font-medium">เรท/วัน</th>
                    {dayNums.map((d) => (
                      <th
                        key={d}
                        ref={(el) => {
                          if (el) dayHeaderRefs.current.set(d, el);
                          else dayHeaderRefs.current.delete(d);
                        }}
                        className="min-w-11 px-0.5 py-2 text-center font-medium tabular-nums transition-colors duration-100"
                      >
                        {d}
                      </th>
                    ))}
                    <th className="bg-amber-100 px-1.5 py-2 text-right font-medium">วัน</th>
                    <th className="px-1.5 py-2 text-right font-medium">ค่าแรงปกติ</th>
                    <th className="px-1.5 py-2 text-right font-medium">ชม.OT</th>
                    <th className="px-1.5 py-2 text-right font-medium">เงินOT</th>
                    <th className="px-1.5 py-2 text-right font-medium">พิเศษ</th>
                    <th className="px-1.5 py-2 text-right font-medium">เบิก</th>
                    <th className="bg-sky-50 px-2 py-2 text-right font-medium">รวมเงินได้</th>
                    <th className="bg-emerald-50 px-2 py-2 text-right font-medium">จ่ายสุทธิ</th>
                    <th className="px-2 py-2 font-medium">รับเงิน</th>
                    <th className="px-2 py-2 font-medium">หมายเหตุ</th>
                    <th className="px-2 py-2 text-center font-medium">สลิป</th>
                  </tr>
                </thead>
                <tbody onMouseLeave={() => handleHoverDay(null)}>
                  {dailyRowData.map(
                    ({ index, emp, summary, meta, paymentMethod, totals, tableEarnings, tableNetPay, excludedNightAmount }) => {
                    const byDate = logIndex.get(emp.id);
                    const payMethodVal = paymentMethod ?? '';
                    return (
                      <tr
                        key={emp.id}
                        className={`group transition-colors duration-75 hover:bg-sky-50/45 ${
                          index % 2 === 1 ? 'bg-white' : 'bg-slate-50/70'
                        }`}
                      >
                        <td className="px-1.5 py-1.5 text-center tabular-nums text-muted">{index}</td>
                        <td className="px-1.5 py-1.5 text-center">
                          <input
                            type="checkbox"
                            disabled={busy}
                            checked={!!summary?.paid}
                            onChange={(e) => void patchDailySummary(emp, { paid: e.target.checked })}
                            aria-label={`รับเงินแล้ว ${emp.name}`}
                          />
                        </td>
                        <td
                          className={`md:sticky md:left-0 md:z-10 px-2 py-1.5 font-medium text-ink whitespace-nowrap transition-colors duration-75 group-hover:bg-sky-50 ${
                            index % 2 === 1 ? 'bg-white' : 'bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <span>{emp.name}</span>
                            {emp.type === 'daily_driver' ? (
                              <span className="rounded bg-sky-100 px-1 py-0.5 text-[10px] font-normal text-sky-800">
                                คนขับ
                              </span>
                            ) : null}
                            <button
                              type="button"
                              className="text-[11px] text-destructive hover:underline disabled:opacity-50"
                              disabled={busy}
                              title="ลบออกจากงวดนี้เท่านั้น"
                              aria-label={`ลบ ${emp.name} ออกจากงวดนี้`}
                              onClick={() => void onDeleteEmployee(emp)}
                            >
                              ลบ
                            </button>
                          </div>
                        </td>
                        <td className="px-1 py-1 text-right">
                          <input
                            type="text"
                            inputMode="decimal"
                            disabled={busy}
                            className="w-14 rounded border border-transparent bg-transparent px-1 py-1 text-right tabular-nums text-muted transition-colors hover:border-border hover:bg-white focus:border-accent focus:bg-white focus:text-ink focus:outline-none"
                            defaultValue={emp.basePay || ''}
                            key={`rate-${emp.id}-${emp.basePay}`}
                            aria-label={`เรทต่อวัน ${emp.name}`}
                            title="คลิกเพื่อแก้ไขเรทค่าแรงต่อวัน"
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') e.currentTarget.blur();
                            }}
                            onBlur={(e) => {
                              const nextRate =
                                Number(String(e.target.value).replace(/,/g, '').trim()) || 0;
                              if (nextRate <= 0) {
                                e.target.value = String(emp.basePay || '');
                                return;
                              }
                              if (nextRate === emp.basePay) return;
                              void updateEmployeeBasePay(emp, nextRate);
                            }}
                          />
                        </td>
                        {dayNums.map((d) => {
                          const workDate = dateForDay(monthKey, d);
                          const cell = byDate?.get(workDate);
                          const amount = Number(cell?.amount) || 0;
                          const leave = isLeaveLog(cell);
                          const displayVal = leave ? 'ลา' : amount > 0 ? String(amount) : '';
                          return (
                            <WorkDayCell
                              key={d}
                              employee={emp}
                              day={d}
                              displayVal={displayVal}
                              isLeave={leave}
                              isFilled={amount > 0}
                              disabled={busy}
                              onQuickFill={quickSetDay}
                              onCommitValue={editDayCell}
                              onStartDragFill={handleStartDragFill}
                              onDragEnterEmpty={handleDragEnterEmpty}
                              onHoverDay={handleHoverDay}
                            />
                          );
                        })}
                        <td className="bg-amber-50 px-1.5 py-1.5 text-right tabular-nums font-medium">
                          {totals.workedDays || ''}
                        </td>
                        <td className="px-1.5 py-1.5 text-right tabular-nums">
                          {formatMoney(totals.regularWage)}
                        </td>
                        <td className="px-1 py-1">
                          <input
                            type="text"
                            inputMode="decimal"
                            disabled={busy}
                            className="w-12 rounded border border-border bg-white px-1 py-1 text-right tabular-nums"
                            defaultValue={meta.otHours || ''}
                            key={`oth-${emp.id}-${meta.otHours}`}
                            onBlur={(e) => {
                              const hrs = Number(String(e.target.value).replace(/,/g, '')) || 0;
                              if (hrs === meta.otHours) return;
                              void patchDailySummary(emp, {
                                metaPatch: { otHours: hrs, otAmount: Math.round(hrs * meta.otRate) },
                              });
                            }}
                            aria-label={`ชั่วโมง OT ${emp.name}`}
                          />
                        </td>
                        <td className="px-1.5 py-1.5 text-right tabular-nums">
                          {totals.otAmount ? formatMoney(totals.otAmount) : '—'}
                        </td>
                        <td className="px-1 py-1">
                          <input
                            type="text"
                            inputMode="decimal"
                            disabled={busy}
                            className="w-14 rounded border border-border bg-white px-1 py-1 text-right tabular-nums"
                            defaultValue={totals.specialAmount || ''}
                            key={`sp-${emp.id}-${totals.specialAmount}`}
                            onBlur={(e) => {
                              const next = Number(String(e.target.value).replace(/,/g, '')) || 0;
                              if (next === totals.specialAmount) return;
                              void patchDailySummary(emp, { specialAmount: next });
                            }}
                            aria-label={`พิเศษ ${emp.name}`}
                          />
                        </td>
                        <td className="px-1.5 py-1.5 text-right tabular-nums text-muted">
                          {totals.advanceAmount > 0 ? formatMoney(totals.advanceAmount) : '—'}
                        </td>
                        <td
                          className="bg-sky-50/50 px-2 py-1.5 text-right tabular-nums font-semibold text-ink"
                          title={
                            excludedNightAmount > 0
                              ? `ไม่รวมค่าคนนอน ${formatMoney(excludedNightAmount)} บาท (อยู่ในตารางคนนอนเฝ้าท่า)`
                              : undefined
                          }
                        >
                          {formatMoney(tableEarnings)}
                        </td>
                        <td
                          className="bg-emerald-50/50 px-2 py-1.5 text-right tabular-nums font-semibold text-ink"
                          title={
                            excludedNightAmount > 0
                              ? `ไม่รวมค่าคนนอน ${formatMoney(excludedNightAmount)} บาท (อยู่ในตารางคนนอนเฝ้าท่า)`
                              : undefined
                          }
                        >
                          {formatMoney(tableNetPay)}
                        </td>
                        <td className="px-1 py-1">
                          <select
                            disabled={busy}
                            aria-label={`ช่องทางรับเงิน ${emp.name}`}
                            value={payMethodVal}
                            onChange={(e) => {
                              const next = normalizePaymentMethod(e.target.value);
                              if (next === paymentMethod) return;
                              void updateEmployeePaymentMethod(emp, 'daily', next);
                            }}
                            className={`w-20 rounded border px-1.5 py-1 text-xs transition-colors ${
                              payMethodVal === 'cash'
                                ? 'border-emerald-300 bg-emerald-50/70 font-medium text-emerald-900'
                                : payMethodVal === 'transfer'
                                  ? 'border-sky-300 bg-sky-50/70 font-medium text-sky-900'
                                  : 'border-border bg-white text-muted'
                            }`}
                          >
                            {PAYMENT_METHOD_OPTIONS.map((opt) => (
                              <option key={opt.value || 'none'} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-1 py-1">
                          <input
                            type="text"
                            disabled={busy}
                            className="w-24 rounded border border-border bg-white px-1 py-1"
                            defaultValue={meta.note}
                            key={`note-${emp.id}-${meta.note}`}
                            onBlur={(e) => {
                              if (e.target.value.trim() === meta.note) return;
                              void patchDailySummary(emp, { metaPatch: { note: e.target.value } });
                            }}
                            aria-label={`หมายเหตุ ${emp.name}`}
                          />
                        </td>
                        <td className="px-2 py-1.5 text-center whitespace-nowrap">
                          <button
                            type="button"
                            className="font-medium text-accent hover:underline"
                            onClick={() =>
                              onOpenSlip?.({ mode: 'daily', monthKey, half, employeeId: emp.id })
                            }
                          >
                            สลิป
                          </button>
                        </td>
                      </tr>
                    );
                    },
                  )}
                  <tr className="border-t-2 border-border bg-orange-100 font-semibold text-ink">
                    <td className="md:sticky md:left-0 md:z-10 bg-orange-100 px-2 py-2" colSpan={4}>
                      รวมทั้งหมด ({dailyRowData.length} คน)
                    </td>
                    {dayNums.map((d) => (
                      <td key={d} className="px-0.5 py-2 text-center tabular-nums text-[11px]">
                        {tableTotals.perDay[d] ? formatMoney(tableTotals.perDay[d]) : '—'}
                      </td>
                    ))}
                    <td className="px-1.5 py-2 text-right tabular-nums">{formatMoney(tableTotals.workedDays)}</td>
                    <td className="px-1.5 py-2 text-right tabular-nums">{formatMoney(tableTotals.regularWage)}</td>
                    <td className="px-1.5 py-2 text-right tabular-nums">{formatMoney(tableTotals.otHours)}</td>
                    <td className="px-1.5 py-2 text-right tabular-nums">{formatMoney(tableTotals.otAmount)}</td>
                    <td className="px-1.5 py-2 text-right tabular-nums">{formatMoney(tableTotals.specialAmount)}</td>
                    <td className="px-1.5 py-2 text-right tabular-nums">{formatMoney(tableTotals.advanceAmount)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{formatMoney(tableTotals.tableEarnings)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{formatMoney(tableTotals.tableNetPay)}</td>
                    <td colSpan={3} className="px-2 py-2 text-[11px] font-normal text-muted">
                      {tableTotals.excludedNightAmount + kpiExtraNight > 0
                        ? `ไม่รวมค่าคนนอน ${formatMoney(
                            Math.round((tableTotals.excludedNightAmount + kpiExtraNight) * 100) / 100,
                          )} บาท (ดูตารางคนนอนเฝ้าท่าด้านล่าง)`
                        : null}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {!loading && excludedInCurrentView.length > 0 ? (
            <Card className="flex flex-wrap items-center gap-2 border-amber-200/80 bg-amber-50/40 px-3.5 py-2.5 text-xs">
              <span className="font-medium text-amber-950">
                รายชื่อที่ลบออกจากงวดนี้ ({excludedInCurrentView.length} คน):
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {excludedInCurrentView.map((emp) => (
                  <button
                    key={emp.id}
                    type="button"
                    disabled={busy}
                    onClick={() => void onRestoreEmployeeInPeriod(emp)}
                    aria-label={`ดึง ${emp.name} กลับมาในงวดนี้`}
                    className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
                  >
                    + ดึงกลับ: {emp.name}
                  </button>
                ))}
              </div>
            </Card>
          ) : null}

          {!loading && (tab === 'all_daily' || tab === 'daily') ? (
            <NightGuardTablePanel
              monthKey={monthKey}
              half={half}
              rows={nightGuardRowData}
              busy={busy}
              onUpdateNight={(emp, patch) => patchDailySummary(emp, { metaPatch: patch })}
              onSetNightDay={commitNightDayCell}
              onUpdateNote={(emp, note) => patchDailySummary(emp, { metaPatch: { note } })}
              onUpdatePaymentMethod={(emp, next) =>
                updateEmployeePaymentMethod(emp, 'daily', next)
              }
              onAddCustomNightGuard={handleAddCustomNightGuard}
              onTogglePaid={(emp, paid) => patchDailySummary(emp, { paid })}
              onOpenFullTab={() => setTab('night_guard')}
              onOpenSlip={
                onOpenSlip
                  ? (empId) => {
                      const target = employees.find((e) => e.id === empId);
                      onOpenSlip({
                        mode: target?.type === 'monthly' ? 'monthly' : 'daily',
                        monthKey,
                        half,
                        employeeId: empId,
                      });
                    }
                  : undefined
              }
            />
          ) : null}
        </>
      )}

      <Modal
        open={addOpen}
        title="เพิ่มรายชื่อพนักงาน"
        onClose={() => !busy && setAddOpen(false)}
        footer={
          <>
            <Button variant="secondary" disabled={busy} onClick={() => setAddOpen(false)}>
              ยกเลิก
            </Button>
            <Button type="submit" form="add-emp-form" disabled={busy}>
              บันทึกรายชื่อ
            </Button>
          </>
        }
      >
        <form id="add-emp-form" className="space-y-4" onSubmit={submitAddEmployee}>
          <Field id="new-emp-name" label="ชื่อพนักงาน">
            <Input
              id="new-emp-name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              required
              placeholder="เช่น ลุงทองดี"
            />
          </Field>
          <Field id="new-emp-type" label="ประเภท">
            <Select
              id="new-emp-type"
              value={newType}
              onChange={(e) => {
                const next = e.target.value as AddEmployeeOption;
                setNewType(next);
                if (next === 'night_guard' && newBasePay === '') {
                  setNewBasePay(DEFAULT_NIGHT_RATE);
                }
              }}
            >
              <option value="daily">{EMPLOYEE_TYPE_LABEL.daily}</option>
              <option value="daily_driver">{EMPLOYEE_TYPE_LABEL.daily_driver}</option>
              <option value="night_guard">คนนอนเฝ้าท่า</option>
              <option value="monthly">{EMPLOYEE_TYPE_LABEL.monthly}</option>
            </Select>
          </Field>
          <Field
            id="new-emp-pay"
            label={
              newType === 'monthly'
                ? 'เงินเดือนพื้นฐาน (บาท)'
                : newType === 'night_guard'
                  ? 'เรทค่าคนนอนต่อคืน (บาท)'
                  : 'ค่าแรงต่อวัน (บาท)'
            }
          >
            <MoneyInput id="new-emp-pay" value={newBasePay} onValueChange={setNewBasePay} required />
          </Field>
          <Field id="new-emp-payment-method" label="ช่องทางรับเงิน (ไม่บังคับ)">
            <Select
              id="new-emp-payment-method"
              value={newPaymentMethod}
              onChange={(e) =>
                setNewPaymentMethod((normalizePaymentMethod(e.target.value) ?? '') as PayrollPaymentMethod | '')
              }
            >
              <option value="">ยังไม่ระบุ</option>
              <option value="cash">{PAYROLL_PAYMENT_METHOD_LABEL.cash}</option>
              <option value="transfer">{PAYROLL_PAYMENT_METHOD_LABEL.transfer}</option>
            </Select>
          </Field>
        </form>
      </Modal>
    </div>
  );
}
