import { useCallback, useEffect, useMemo, useState } from 'react';
import { listEmployees } from '../data/employees';
import { listSalaryAdvances } from '../data/salaryAdvances';
import { listEmployeeSalaryReviews } from '../data/salaryReviews';
import { listWorkLogs } from '../data/workLogs';
import { listWorkPeriodSummaries, listWorkPeriodSummariesByMonth } from '../data/workPeriodSummaries';
import { bahtText } from '../lib/bahtText';
import {
  collectMonthKeys,
  currentMonthKey,
  defaultActiveMonth,
  formatMonthLabel,
  isMonthKey,
} from '../lib/ledgerMonth';
import {
  calcDailyPeriodTotals,
  calcMonthlyPeriodTotals,
  calcNightGuardOnlyTotals,
  EMPLOYEE_PAYMENT_DEFAULT_PERIOD_KEY,
  hasActiveNightGuardInSummary,
  isNightGuardOnlyEmployee,
  isPeriodSummaryExcluded,
  monthlyPeriodKey,
  parseDailyPeriodMeta,
  parseEmployeePaymentDefault,
  parseMonthlyPeriodMeta,
  resolvePaymentMethod,
  type DailyPeriodMeta,
  type DailyPeriodTotals,
  type MonthlyPeriodMeta,
  type MonthlyPeriodTotals,
} from '../lib/payrollMeta';
import { resolveEmployeeBasePayForMonth } from '../lib/salaryReviews';
import {
  dateForDay,
  daysForHalf,
  daysInMonth,
  periodKey,
  sortEmployeesDriversLast,
  type PayHalf,
} from '../lib/workSchedule';
import type {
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
  PAYROLL_PAYMENT_METHOD_LABEL,
} from '../types';
import Button from './ui/Button';
import Card from './ui/Card';
import Field from './ui/Field';
import Input from './ui/Input';
import Select from './ui/Select';
import PayslipPrintPageStyle from './PayslipPrintPageStyle';

export type SlipMode = 'daily' | 'monthly';

const ALL_EMPLOYEES_VALUE = '__all__';

const TH_MONTHS = [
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

function defaultSlipSignDate(mode: SlipMode, monthKey: string, half: PayHalf): string {
  if (mode === 'daily' && monthKey === '2026-11' && half === '16-end') {
    return '2026-12-01';
  }
  return '';
}

function formatSlipSignDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!m) return 'วันที่ ...... / ...... / ............';
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  const monthName = TH_MONTHS[monthIdx];
  if (!monthName || day < 1 || day > 31) return 'วันที่ ...... / ...... / ............';
  const shortBeYear = String((year + 543) % 100).padStart(2, '0');
  return `วันที่ ${day} ${monthName} ${shortBeYear}`;
}

interface DailySlipItem {
  emp: FaEmployee;
  totals: DailyPeriodTotals;
  meta: DailyPeriodMeta;
  paymentMethod: PayrollPaymentMethod | null;
  paid: boolean;
  offDays: number;
  periodLabel: string;
}

interface MonthlySlipItem {
  emp: FaEmployee;
  totals: MonthlyPeriodTotals;
  meta: MonthlyPeriodMeta;
  paymentMethod: PayrollPaymentMethod | null;
  paid: boolean;
  periodLabel: string;
}

function DailySlipSheet({
  slip,
  signDateLabel,
  pageBreakBefore,
}: {
  slip: DailySlipItem;
  signDateLabel: string;
  pageBreakBefore: boolean;
}) {
  const { emp, totals, meta, paymentMethod, offDays, periodLabel } = slip;
  const roleLabel =
    isNightGuardOnlyEmployee(emp) || meta.excluded
      ? 'คนนอนเฝ้าท่า'
      : EMPLOYEE_TYPE_LABEL[emp.type];

  return (
    <div
      className={`payslip-sheet mx-auto max-w-[560px] rounded-lg border border-border bg-white p-6 text-ink shadow-sm sm:p-7 print:max-w-none print:border-0 print:p-0 print:shadow-none ${
        pageBreakBefore ? 'report-page-break' : ''
      }`}
    >
      <header className="border-b-2 border-slate-900 pb-4 text-center print:pb-2">
        <p className="text-xs font-medium uppercase tracking-widest text-muted print:text-[10px]">
          GoldenMole · FlowAccount
        </p>
        <h3 className="mt-1 text-xl font-semibold print:mt-0.5 print:text-base">
          ใบแจ้งค่าแรงพนักงาน / สลิปเงินเดือน (PAY SLIP)
        </h3>
        <p className="mt-1 text-sm text-muted print:mt-0.5 print:text-xs">
          {periodLabel} · แผนกท่าทรายและรถขุด
        </p>
      </header>

      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-2.5 rounded-md bg-slate-50 p-4 text-sm print:mt-2.5 print:grid-cols-2 print:gap-x-3 print:gap-y-1.5 print:p-2.5 print:text-xs">
        <div>
          <dt className="text-xs text-muted print:text-[10px]">รายชื่อคนงาน</dt>
          <dd className="font-semibold text-ink">{emp.name}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted print:text-[10px]">แผนก / หน้าที่</dt>
          <dd>{roleLabel}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted print:text-[10px]">อัตราค่าแรง/วัน</dt>
          <dd className="tabular-nums font-medium">{formatMoney(emp.basePay)} บาท</dd>
        </div>
        {paymentMethod ? (
          <div>
            <dt className="text-xs text-muted print:text-[10px]">ช่องทางรับเงิน</dt>
            <dd className="font-medium text-ink">{PAYROLL_PAYMENT_METHOD_LABEL[paymentMethod]}</dd>
          </div>
        ) : null}
      </dl>

      <div className="mt-6 print:mt-3">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted print:text-[10px]">
          รายการได้ (Earnings)
        </h4>
        <div className="mt-2 overflow-x-auto print:mt-1 print:overflow-visible">
        <table className="w-full text-xs sm:text-sm print:text-xs">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted print:text-[11px]">
              <th className="py-2 font-medium print:py-1">รายการ</th>
              <th className="py-2 text-right font-medium print:py-1">จำนวน/หน่วย</th>
              <th className="py-2 text-right font-medium print:py-1">อัตรา (บาท)</th>
              <th className="py-2 text-right font-medium print:py-1">จำนวนเงิน (บาท)</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-border">
              <td className="py-2 print:py-1">1. ค่าแรงทำงานปกติ</td>
              <td className="py-2 text-right tabular-nums print:py-1">{formatMoney(totals.workedDays)} วัน</td>
              <td className="py-2 text-right tabular-nums print:py-1">{formatMoney(emp.basePay)}</td>
              <td className="py-2 text-right tabular-nums print:py-1">{formatMoney(totals.regularWage)}</td>
            </tr>
            <tr className="border-b border-border">
              <td className="py-2 print:py-1">2. ค่าล่วงเวลา (OT)</td>
              <td className="py-2 text-right tabular-nums print:py-1">{formatMoney(totals.otHours)} ชม.</td>
              <td className="py-2 text-right tabular-nums print:py-1">{formatMoney(meta.otRate)}</td>
              <td className="py-2 text-right tabular-nums print:py-1">{formatMoney(totals.otAmount)}</td>
            </tr>
            <tr className="border-b border-border">
              <td className="py-2 print:py-1">3. ค่าคนนอนเฝ้าท่า</td>
              <td className="py-2 text-right tabular-nums print:py-1">{formatMoney(totals.nightCount)} คืน</td>
              <td className="py-2 text-right tabular-nums print:py-1">{formatMoney(meta.nightRate)}</td>
              <td className="py-2 text-right tabular-nums print:py-1">{formatMoney(totals.nightAmount)}</td>
            </tr>
            <tr className="border-b border-border">
              <td className="py-2 print:py-1">4. เงินพิเศษ / เบี้ยขยัน</td>
              <td className="py-2 text-right print:py-1">—</td>
              <td className="py-2 text-right print:py-1">—</td>
              <td className="py-2 text-right tabular-nums print:py-1">{formatMoney(totals.specialAmount)}</td>
            </tr>
            <tr className="bg-slate-50 font-semibold">
              <td className="py-2.5 pl-2 print:py-1.5" colSpan={3}>รวมเงินได้ทั้งสิ้น (Total Earnings)</td>
              <td className="py-2.5 pr-2 text-right tabular-nums print:py-1.5">{formatMoney(totals.totalEarnings)}</td>
            </tr>
          </tbody>
        </table>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 rounded-md border border-border p-3 text-xs sm:grid-cols-4 print:mt-2.5 print:grid-cols-4 print:gap-2 print:p-2 print:text-[11px]">
        <div>
          <p className="text-muted">วันทำงานจริง</p>
          <p className="mt-0.5 font-semibold tabular-nums">{formatMoney(totals.workedDays)} วัน</p>
        </div>
        <div>
          <p className="text-muted">วันหยุด / ไม่มา</p>
          <p className="mt-0.5 font-semibold tabular-nums">{formatMoney(offDays)} วัน</p>
        </div>
        <div>
          <p className="text-muted">บันทึกการลา</p>
          <p className="mt-0.5 font-semibold">
            {totals.leaveDays > 0 ? `ลา ${totals.leaveDays} วัน` : 'ไม่มีบันทึกลา'}
          </p>
        </div>
        <div>
          <p className="text-muted">คืนนอนเฝ้าท่า</p>
          <p className="mt-0.5 font-semibold tabular-nums">{formatMoney(totals.nightCount)} คืน</p>
        </div>
      </div>

      <div className="mt-5 print:mt-3">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted print:text-[10px]">
          รายการหัก (Deductions)
        </h4>
        <table className="mt-2 w-full text-sm print:mt-1 print:text-xs">
          <tbody>
            <tr className="border-b border-border">
              <td className="py-2 print:py-1">1. หักเงินเบิกล่วงหน้า / เงินยืม</td>
              <td className="py-2 text-right tabular-nums print:py-1">{formatMoney(totals.advanceAmount)}</td>
            </tr>
            <tr className="border-t-2 border-slate-900 bg-sky-50/70 font-semibold">
              <td className="py-3 pl-2 text-base print:py-2 print:text-sm">รวมเงินสุทธิที่ได้รับ (Net Pay)</td>
              <td className="py-3 pr-2 text-right text-xl tabular-nums print:py-2 print:text-base">
                {formatMoney(totals.netPay)} บาท
              </td>
            </tr>
          </tbody>
        </table>
        <p className="mt-2 text-sm text-muted print:mt-1.5 print:text-xs">
          จำนวนเงินตัวอักษร: <span className="font-medium text-ink">({bahtText(totals.netPay)})</span>
        </p>
        {meta.note ? <p className="mt-1 text-xs text-muted print:text-[11px]">หมายเหตุ: {meta.note}</p> : null}
      </div>

      <div className="mt-10 grid grid-cols-1 gap-6 text-center text-xs text-muted xs:grid-cols-2 xs:gap-4 sm:mt-14 sm:gap-8 print:mt-6 print:grid-cols-2 print:gap-4 print:text-[11px]">
        <div>
          <div className="mx-auto mb-2 h-10 w-full max-w-[11rem] border-b border-border print:mb-1.5 print:h-7 print:w-36" />
          <p>ผู้จ่ายเงิน / ผู้มีอำนาจอนุมัติ</p>
          <p className="mt-1 print:mt-0.5">{signDateLabel}</p>
        </div>
        <div>
          <div className="mx-auto mb-2 h-10 w-full max-w-[11rem] border-b border-border print:mb-1.5 print:h-7 print:w-36" />
          <p>ผู้รับเงิน ({emp.name})</p>
          <p className="mt-1 print:mt-0.5">{signDateLabel}</p>
        </div>
      </div>
    </div>
  );
}

function MonthlySlipSheet({
  slip,
  monthKey,
  signDateLabel,
  pageBreakBefore,
}: {
  slip: MonthlySlipItem;
  monthKey: string;
  signDateLabel: string;
  pageBreakBefore: boolean;
}) {
  const { emp, totals, meta, paymentMethod, periodLabel } = slip;

  return (
    <div
      className={`payslip-sheet mx-auto max-w-[560px] rounded-lg border border-border bg-white p-6 text-ink shadow-sm sm:p-7 print:max-w-none print:border-0 print:p-0 print:shadow-none ${
        pageBreakBefore ? 'report-page-break' : ''
      }`}
    >
      <header className="border-b-2 border-slate-900 pb-4 text-center print:pb-2">
        <p className="text-xs font-medium uppercase tracking-widest text-muted print:text-[10px]">
          GoldenMole · FlowAccount
        </p>
        <h3 className="mt-1 text-xl font-semibold print:mt-0.5 print:text-base">
          ใบแจ้งเงินเดือนและค่าตอบแทนพนักงานประจำ (MONTHLY PAY SLIP)
        </h3>
        <p className="mt-1 text-sm text-muted print:mt-0.5 print:text-xs">
          {periodLabel} · แผนกบริหารและสำนักงาน
        </p>
      </header>

      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-2.5 rounded-md bg-slate-50 p-4 text-sm print:mt-2.5 print:grid-cols-2 print:gap-x-3 print:gap-y-1.5 print:p-2.5 print:text-xs">
        <div>
          <dt className="text-xs text-muted print:text-[10px]">รายชื่อพนักงาน</dt>
          <dd className="font-semibold text-ink">{emp.name}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted print:text-[10px]">ตำแหน่ง / แผนก</dt>
          <dd>{meta.position || 'พนักงานประจำ'}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted print:text-[10px]">งวดประจำเดือน</dt>
          <dd>{formatMonthLabel(monthKey)}</dd>
        </div>
        {paymentMethod ? (
          <div>
            <dt className="text-xs text-muted print:text-[10px]">ช่องทางรับเงิน</dt>
            <dd className="font-medium text-ink">{PAYROLL_PAYMENT_METHOD_LABEL[paymentMethod]}</dd>
          </div>
        ) : null}
      </dl>

      <div className="mt-6 print:mt-3">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted print:text-[10px]">
          รายการได้ (Earnings)
        </h4>
        <div className="mt-2 overflow-x-auto print:mt-1 print:overflow-visible">
        <table className="w-full text-xs sm:text-sm print:text-xs">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted print:text-[11px]">
              <th className="py-2 font-medium print:py-1">รายการ</th>
              <th className="py-2 font-medium print:py-1">ประเภท / รายละเอียด</th>
              <th className="py-2 text-right font-medium print:py-1">จำนวนเงิน (บาท)</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-border">
              <td className="py-2 print:py-1">1. เงินเดือนประจำขั้นพื้นฐาน</td>
              <td className="py-2 text-muted print:py-1">รายเดือน</td>
              <td className="py-2 text-right tabular-nums print:py-1">{formatMoney(totals.basePay)}</td>
            </tr>
            <tr className="border-b border-border">
              <td className="py-2 print:py-1">2. เงินประจำตำแหน่ง / ค่าวิชาชีพ</td>
              <td className="py-2 text-muted print:py-1">{meta.position || '—'}</td>
              <td className="py-2 text-right tabular-nums print:py-1">{formatMoney(totals.positionAllowance)}</td>
            </tr>
            <tr className="border-b border-border">
              <td className="py-2 print:py-1">3. ค่าทำงานล่วงเวลา (OT)</td>
              <td className="py-2 text-muted print:py-1">ชั่วโมงพิเศษประจำงวด</td>
              <td className="py-2 text-right tabular-nums print:py-1">{formatMoney(totals.otAmount)}</td>
            </tr>
            <tr className="border-b border-border">
              <td className="py-2 print:py-1">4. เงินพิเศษ / เงินได้อื่นๆ</td>
              <td className="py-2 text-muted print:py-1">เงินพิเศษประจำงวด</td>
              <td className="py-2 text-right tabular-nums print:py-1">{formatMoney(totals.otherIncome)}</td>
            </tr>
            <tr className="bg-slate-50 font-semibold">
              <td className="py-2.5 pl-2 print:py-1.5" colSpan={2}>รวมเงินได้ทั้งสิ้น (Total Earnings)</td>
              <td className="py-2.5 pr-2 text-right tabular-nums print:py-1.5">{formatMoney(totals.totalEarnings)}</td>
            </tr>
          </tbody>
        </table>
        </div>
      </div>

      <div className="mt-5 print:mt-3">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted print:text-[10px]">
          รายการหัก (Deductions)
        </h4>
        <table className="mt-2 w-full text-sm print:mt-1 print:text-xs">
          <tbody>
            <tr className="border-b border-border">
              <td className="py-2 print:py-1">1. หักเงินเบิกล่วงหน้า / เงินยืม</td>
              <td className="py-2 text-right tabular-nums print:py-1">{formatMoney(totals.advanceAmount)}</td>
            </tr>
            <tr className="border-t-2 border-slate-900 bg-sky-50/70 font-semibold">
              <td className="py-3 pl-2 text-base print:py-2 print:text-sm">รวมเงินสุทธิที่ได้รับ (Net Pay)</td>
              <td className="py-3 pr-2 text-right text-xl tabular-nums print:py-2 print:text-base">
                {formatMoney(totals.netPay)} บาท
              </td>
            </tr>
          </tbody>
        </table>
        <p className="mt-2 text-sm text-muted print:mt-1.5 print:text-xs">
          จำนวนเงินตัวอักษร: <span className="font-medium text-ink">({bahtText(totals.netPay)})</span>
        </p>
        {meta.note ? <p className="mt-1 text-xs text-muted print:text-[11px]">หมายเหตุ: {meta.note}</p> : null}
      </div>

      <div className="mt-10 grid grid-cols-1 gap-6 text-center text-xs text-muted xs:grid-cols-2 xs:gap-4 sm:mt-14 sm:gap-8 print:mt-6 print:grid-cols-2 print:gap-4 print:text-[11px]">
        <div>
          <div className="mx-auto mb-2 h-10 w-full max-w-[11rem] border-b border-border print:mb-1.5 print:h-7 print:w-36" />
          <p>ผู้จ่ายเงิน / ผู้มีอำนาจอนุมัติ</p>
          <p className="mt-1 print:mt-0.5">{signDateLabel}</p>
        </div>
        <div>
          <div className="mx-auto mb-2 h-10 w-full max-w-[11rem] border-b border-border print:mb-1.5 print:h-7 print:w-36" />
          <p>ผู้รับเงิน / พนักงาน ({emp.name})</p>
          <p className="mt-1 print:mt-0.5">{signDateLabel}</p>
        </div>
      </div>
    </div>
  );
}

type Props = {
  initialMonthKey?: string;
  initialMode?: SlipMode;
  initialHalf?: PayHalf;
  initialEmployeeId?: string;
  onError: (message: string) => void;
};

export default function LivePayslipPanel({
  initialMonthKey,
  initialMode = 'daily',
  initialHalf = '1-15',
  initialEmployeeId = '',
  onError,
}: Props) {
  const [mode, setMode] = useState<SlipMode>(initialMode);
  const [monthKey, setMonthKey] = useState(() => initialMonthKey || currentMonthKey());
  const [half, setHalf] = useState<PayHalf>(initialHalf);
  const [employeeId, setEmployeeId] = useState(initialEmployeeId);
  const [viewAll, setViewAll] = useState(false);
  const [pendingPrint, setPendingPrint] = useState(false);
  const [signDate, setSignDate] = useState(() =>
    defaultSlipSignDate(initialMode, initialMonthKey || currentMonthKey(), initialHalf),
  );

  const [employees, setEmployees] = useState<FaEmployee[]>([]);
  const [salaryReviews, setSalaryReviews] = useState<FaEmployeeSalaryReview[]>([]);
  const [allLogDates, setAllLogDates] = useState<string[]>([]);
  const [workLogs, setWorkLogs] = useState<FaWorkLog[]>([]);
  const [summaries, setSummaries] = useState<FaWorkPeriodSummary[]>([]);
  const [paymentDefaults, setPaymentDefaults] = useState<FaWorkPeriodSummary[]>([]);
  const [advances, setAdvances] = useState<FaSalaryAdvance[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (initialMode) setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (initialHalf) setHalf(initialHalf);
  }, [initialHalf]);

  useEffect(() => {
    if (initialMonthKey && isMonthKey(initialMonthKey)) setMonthKey(initialMonthKey);
  }, [initialMonthKey]);

  useEffect(() => {
    if (initialEmployeeId) {
      setEmployeeId(initialEmployeeId);
      setViewAll(false);
    }
  }, [initialEmployeeId]);

  useEffect(() => {
    setSignDate(defaultSlipSignDate(mode, monthKey, half));
  }, [mode, monthKey, half]);

  const signDateLabel = useMemo(() => formatSlipSignDate(signDate), [signDate]);

  useEffect(() => {
    void (async () => {
      try {
        const [emps, allLogs, payDefs, sRevs] = await Promise.all([
          listEmployees(),
          listWorkLogs(),
          typeof listWorkPeriodSummaries === 'function'
            ? listWorkPeriodSummaries(EMPLOYEE_PAYMENT_DEFAULT_PERIOD_KEY)
            : Promise.resolve([]),
          listEmployeeSalaryReviews().catch(() => [] as FaEmployeeSalaryReview[]),
        ]);
        setEmployees(emps);
        setSalaryReviews(sRevs);
        setPaymentDefaults(payDefs);
        const dates = allLogs.map((l) => l.workDate);
        setAllLogDates(dates);
        if (!initialMonthKey) {
          setMonthKey((prev) =>
            allLogs.some((l) => l.workDate.startsWith(prev))
              ? prev
              : defaultActiveMonth(dates, currentMonthKey()),
          );
        }
      } catch (err) {
        onError(err instanceof Error ? err.message : 'โหลดรายชื่อพนักงานไม่สำเร็จ');
      }
    })();
  }, [initialMonthKey, onError]);

  const reloadMonth = useCallback(async () => {
    setLoading(true);
    try {
      const [w, s, a] = await Promise.all([
        listWorkLogs({ monthKey }),
        listWorkPeriodSummariesByMonth(monthKey),
        listSalaryAdvances({ monthKey }),
      ]);
      setWorkLogs(w);
      setSummaries(s);
      setAdvances(a);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'โหลดข้อมูลสลิปไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, [monthKey, onError]);

  useEffect(() => {
    void reloadMonth();
  }, [reloadMonth]);

  const monthOptions = useMemo(
    () => collectMonthKeys(allLogDates, currentMonthKey()),
    [allLogDates],
  );

  const activePeriodKey = useMemo(
    () => (mode === 'monthly' ? monthlyPeriodKey(monthKey) : periodKey(monthKey, half)),
    [mode, monthKey, half],
  );

  const activePeriodSummaryByEmp = useMemo(() => {
    const map = new Map<string, FaWorkPeriodSummary>();
    for (const s of summaries) {
      if (s.periodKey === activePeriodKey) {
        map.set(s.employeeId, s);
      }
    }
    return map;
  }, [summaries, activePeriodKey]);

  const filteredEmployees = useMemo(
    () =>
      sortEmployeesDriversLast(
        employees.filter((e) => {
          const matchesMode =
            mode === 'monthly'
              ? e.type === 'monthly'
              : e.type === 'daily' || e.type === 'daily_driver';
          if (!matchesMode) return false;
          const sumRow = activePeriodSummaryByEmp.get(e.id);
          if (!isPeriodSummaryExcluded(sumRow)) return true;
          // Independent night-guard roster: a worker removed from the daytime table still gets a night-guard payslip.
          return (
            mode === 'daily' &&
            !isNightGuardOnlyEmployee(e) &&
            hasActiveNightGuardInSummary(sumRow)
          );
        }),
      ),
    [employees, activePeriodSummaryByEmp, mode],
  );

  useEffect(() => {
    if (!filteredEmployees.length) return;
    if (!filteredEmployees.some((e) => e.id === employeeId)) {
      setEmployeeId(filteredEmployees[0].id);
    }
  }, [filteredEmployees, employeeId]);

  const selectedEmp = useMemo(
    () => filteredEmployees.find((e) => e.id === employeeId) || filteredEmployees[0] || null,
    [filteredEmployees, employeeId],
  );

  const dayNums = useMemo(() => daysForHalf(monthKey, half), [monthKey, half]);
  const periodDateSet = useMemo(
    () => new Set(dayNums.map((d) => dateForDay(monthKey, d))),
    [dayNums, monthKey],
  );

  const paymentDefaultByEmployee = useMemo(() => {
    const map = new Map<string, PayrollPaymentMethod>();
    for (const s of paymentDefaults) {
      const m = parseEmployeePaymentDefault(s.notes);
      if (m) map.set(s.employeeId, m);
    }
    return map;
  }, [paymentDefaults]);

  const allDailySlips = useMemo<DailySlipItem[]>(() => {
    if (mode !== 'daily') return [];
    const periodLabel = `งวดวันที่ ${dayNums[0] ?? 1} – ${dayNums[dayNums.length - 1] ?? 15} ${formatMonthLabel(monthKey)}`;
    return filteredEmployees.map((emp) => {
      const sumRow = activePeriodSummaryByEmp.get(emp.id);
      const meta = parseDailyPeriodMeta(sumRow?.notes);
      const dayExcluded = isPeriodSummaryExcluded(sumRow);
      const empLogs = dayExcluded
        ? []
        : workLogs.filter((l) => l.employeeId === emp.id && periodDateSet.has(l.workDate));
      const paymentMethod = resolvePaymentMethod(
        meta.paymentMethod,
        paymentDefaultByEmployee.get(emp.id),
      );
      const adv = advances
        .filter((a) => a.employeeId === emp.id && periodDateSet.has(a.advanceDate))
        .reduce((s, a) => s + (Number(a.amount) || 0), 0);
      const totals = dayExcluded
        ? calcNightGuardOnlyTotals(meta, meta.nightAmount > 0 ? adv : 0)
        : calcDailyPeriodTotals({
            logs: empLogs,
            meta,
            specialAmount: sumRow?.specialAmount || 0,
            advanceAmount: adv,
          });
      const offDays = Math.max(0, dayNums.length - totals.workedDays);
      return {
        emp,
        totals,
        meta,
        paymentMethod,
        paid: !!sumRow?.paid,
        offDays: Math.round(offDays * 10) / 10,
        periodLabel,
      };
    });
  }, [
    mode,
    filteredEmployees,
    monthKey,
    workLogs,
    periodDateSet,
    activePeriodSummaryByEmp,
    paymentDefaultByEmployee,
    advances,
    dayNums,
  ]);

  const printableDailySlips = useMemo(() => {
    const active = allDailySlips.filter(
      (s) =>
        s.totals.totalEarnings > 0 ||
        s.totals.advanceAmount > 0 ||
        s.totals.workedDays > 0 ||
        s.totals.leaveDays > 0,
    );
    return active.length > 0 ? active : allDailySlips;
  }, [allDailySlips]);

  const allMonthlySlips = useMemo<MonthlySlipItem[]>(() => {
    if (mode !== 'monthly') return [];
    const mKey = monthlyPeriodKey(monthKey);
    const periodLabel = `งวดวันที่ 1 – ${daysInMonth(monthKey)} ${formatMonthLabel(monthKey)}`;
    return filteredEmployees.map((emp) => {
      const sumRow = summaries.find((s) => s.periodKey === mKey && s.employeeId === emp.id);
      const meta = parseMonthlyPeriodMeta(sumRow?.notes);
      const paymentMethod = resolvePaymentMethod(
        meta.paymentMethod,
        paymentDefaultByEmployee.get(emp.id),
      );
      const adv = advances
        .filter((a) => a.employeeId === emp.id && a.advanceDate.startsWith(monthKey))
        .reduce((s, a) => s + (Number(a.amount) || 0), 0);
      const effectiveBasePay = resolveEmployeeBasePayForMonth(emp, monthKey, salaryReviews);
      const effectiveEmp = effectiveBasePay === emp.basePay ? emp : { ...emp, basePay: effectiveBasePay };
      const totals = calcMonthlyPeriodTotals({
        basePay: effectiveBasePay,
        meta,
        specialAmount: sumRow?.specialAmount || 0,
        advanceAmount: adv,
      });
      return {
        emp: effectiveEmp,
        totals,
        meta,
        paymentMethod,
        paid: !!sumRow?.paid,
        periodLabel,
      };
    });
  }, [mode, filteredEmployees, monthKey, summaries, paymentDefaultByEmployee, advances, salaryReviews]);

  const printableMonthlySlips = useMemo(() => {
    const active = allMonthlySlips.filter(
      (s) => s.totals.totalEarnings > 0 || s.totals.advanceAmount > 0,
    );
    return active.length > 0 ? active : allMonthlySlips;
  }, [allMonthlySlips]);

  const printableCount =
    mode === 'daily' ? printableDailySlips.length : printableMonthlySlips.length;

  const selectedDailySlip = useMemo(
    () =>
      selectedEmp ? allDailySlips.find((s) => s.emp.id === selectedEmp.id) || null : null,
    [allDailySlips, selectedEmp],
  );

  const selectedMonthlySlip = useMemo(
    () =>
      selectedEmp ? allMonthlySlips.find((s) => s.emp.id === selectedEmp.id) || null : null,
    [allMonthlySlips, selectedEmp],
  );

  useEffect(() => {
    if (!pendingPrint || loading) return;
    setPendingPrint(false);
    window.print();
  }, [pendingPrint, loading, viewAll]);

  const handlePrintSingle = () => {
    if (viewAll) {
      setViewAll(false);
      setPendingPrint(true);
    } else {
      window.print();
    }
  };

  const handlePrintAll = () => {
    if (printableCount === 0) return;
    if (!viewAll) {
      setViewAll(true);
      setPendingPrint(true);
    } else {
      window.print();
    }
  };

  const dailySlipsToRender = viewAll
    ? printableDailySlips
    : selectedDailySlip
      ? [selectedDailySlip]
      : [];

  const monthlySlipsToRender = viewAll
    ? printableMonthlySlips
    : selectedMonthlySlip
      ? [selectedMonthlySlip]
      : [];

  return (
    <div className="space-y-4">
      <PayslipPrintPageStyle />
      <Card className="space-y-4 p-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="ประเภทสลิป">
            <Button
              type="button"
              role="tab"
              aria-selected={mode === 'daily'}
              variant={mode === 'daily' ? 'primary' : 'secondary'}
              onClick={() => setMode('daily')}
            >
              สลิปคนงานรายวัน (งวด 1 / 2)
            </Button>
            <Button
              type="button"
              role="tab"
              aria-selected={mode === 'monthly'}
              variant={mode === 'monthly' ? 'primary' : 'secondary'}
              onClick={() => setMode('monthly')}
            >
              สลิปพนักงานประจำ (รายเดือน)
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800">
              ขนาดพิมพ์: กระดาษ A5
            </span>
            <Button
              type="button"
              variant="secondary"
              disabled={loading || !selectedEmp}
              onClick={handlePrintSingle}
            >
              พิมพ์สลิปคนนี้
            </Button>
            <Button
              type="button"
              disabled={loading || printableCount === 0}
              onClick={handlePrintAll}
            >
              พิมพ์ทั้งหมด ({printableCount} คน)
            </Button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field id="slip-month" label="ประจำเดือน">
            <Select id="slip-month" value={monthKey} onChange={(e) => setMonthKey(e.target.value)}>
              {!monthOptions.includes(monthKey) ? (
                <option value={monthKey}>{formatMonthLabel(monthKey)}</option>
              ) : null}
              {monthOptions.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m)}
                </option>
              ))}
            </Select>
          </Field>

          {mode === 'daily' ? (
            <Field id="slip-half" label="งวดการจ่าย">
              <Select id="slip-half" value={half} onChange={(e) => setHalf(e.target.value as PayHalf)}>
                <option value="1-15">งวดที่ 1 (วันที่ 1 – 15)</option>
                <option value="16-end">งวดที่ 2 (วันที่ 16 – สิ้นเดือน)</option>
              </Select>
            </Field>
          ) : (
            <Field id="slip-cycle" label="รอบการจ่าย">
              <div className="flex min-h-11 items-center rounded-DEFAULT border border-border bg-slate-50 px-3 text-sm text-muted">
                รายเดือน (1 – {daysInMonth(monthKey)})
              </div>
            </Field>
          )}

          <Field id="slip-emp" label={mode === 'monthly' ? 'เลือกรายชื่อพนักงานประจำ' : 'เลือกรายชื่อคนงาน'}>
            <Select
              id="slip-emp"
              value={viewAll ? ALL_EMPLOYEES_VALUE : selectedEmp?.id || ''}
              onChange={(e) => {
                if (e.target.value === ALL_EMPLOYEES_VALUE) {
                  setViewAll(true);
                } else {
                  setViewAll(false);
                  setEmployeeId(e.target.value);
                }
              }}
            >
              {printableCount > 0 ? (
                <option value={ALL_EMPLOYEES_VALUE}>
                  — แสดงทุกคนที่มีรายการ ({printableCount} คน) —
                </option>
              ) : null}
              {filteredEmployees.map((emp, idx) => (
                <option key={emp.id} value={emp.id}>
                  {idx + 1}. {emp.name}
                </option>
              ))}
            </Select>
          </Field>

          <Field id="slip-sign-date" label="วันที่ลงนามในสลิป">
            <Input
              id="slip-sign-date"
              type="date"
              value={signDate}
              onChange={(e) => setSignDate(e.target.value)}
            />
          </Field>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <p>คำนวณสดจากตารางการทำงานและรายการเบิกเงินโดยอัตโนมัติ (ไม่สร้างข้อมูลซ้ำ)</p>
          {viewAll && printableCount > 0 ? (
            <div className="flex items-center gap-2">
              <span className="font-medium text-sky-800">
                กำลังแสดงสลิปทั้งหมด {printableCount} คน (1 คนต่อ 1 หน้า A5)
              </span>
              <button
                type="button"
                className="font-medium text-accent hover:underline"
                onClick={() => setViewAll(false)}
              >
                กลับไปดูทีละคน
              </button>
            </div>
          ) : null}
        </div>
      </Card>

      {loading ? (
        <p className="text-sm text-muted">กำลังโหลดสลิป…</p>
      ) : !selectedEmp ? (
        <Card className="p-6 text-sm text-muted">ยังไม่มีรายชื่อพนักงานในกลุ่มนี้</Card>
      ) : mode === 'daily' ? (
        <div className="space-y-6 print:space-y-0">
          {dailySlipsToRender.map((slip, idx) => (
            <DailySlipSheet
              key={slip.emp.id}
              slip={slip}
              signDateLabel={signDateLabel}
              pageBreakBefore={idx > 0}
            />
          ))}
        </div>
      ) : (
        <div className="space-y-6 print:space-y-0">
          {monthlySlipsToRender.map((slip, idx) => (
            <MonthlySlipSheet
              key={slip.emp.id}
              slip={slip}
              monthKey={monthKey}
              signDateLabel={signDateLabel}
              pageBreakBefore={idx > 0}
            />
          ))}
        </div>
      )}
    </div>
  );
}
