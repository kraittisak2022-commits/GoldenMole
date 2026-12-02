import { useEffect, useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import { formatMonthLabel } from '../lib/ledgerMonth';
import { summarizePayrollPaymentMethods, type PayrollPaymentEntry } from '../lib/payrollMeta';
import { daysInMonth, type PayHalf } from '../lib/workSchedule';
import type { FaEmployee, PayrollPaymentMethod } from '../types';
import { formatMoney } from '../types';
import Button from './ui/Button';
import Card from './ui/Card';
import Input from './ui/Input';

export type PrintTableLayoutMode = 'landscape' | 'portrait';

export interface PrintableDailyWorkerRow {
  emp: FaEmployee;
  groupLabel: string;
  basePay: number;
  dayCells: Record<number, string>;
  workedDays: number;
  leaveDays: number;
  regularWage: number;
  otHours: number;
  otAmount: number;
  nightCount: number;
  nightAmount: number;
  specialAmount: number;
  totalEarnings: number;
  advanceAmount: number;
  netPay: number;
  paymentMethod: PayrollPaymentMethod | null;
  paid: boolean;
  note: string;
}

export interface PrintableMonthlyWorkerRow {
  emp: FaEmployee;
  position: string;
  paidByLabel: string;
  basePay: number;
  positionAllowance: number;
  otAmount: number;
  otherIncome: number;
  totalEarnings: number;
  advanceAmount: number;
  netPay: number;
  paymentMethod: PayrollPaymentMethod | null;
  paid: boolean;
  note: string;
}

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

function defaultSignDate(monthKey: string, half: PayHalf): string {
  if (monthKey === '2026-11' && half === '16-end') {
    return '2026-12-01';
  }
  return '';
}

function formatSignDateLabel(isoDate: string): string {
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

function isActiveDailyRow(row: PrintableDailyWorkerRow): boolean {
  return (
    Math.abs(row.totalEarnings) > 0 ||
    Math.abs(row.advanceAmount) > 0 ||
    row.workedDays > 0 ||
    row.leaveDays > 0 ||
    row.nightCount > 0
  );
}

function isActiveMonthlyRow(row: PrintableMonthlyWorkerRow): boolean {
  return Math.abs(row.totalEarnings) > 0 || Math.abs(row.advanceAmount) > 0;
}

function shortMethodLabel(method: PayrollPaymentMethod | null): string {
  if (method === 'cash') return 'เงินสด';
  if (method === 'transfer') return 'โอน';
  return '—';
}

interface Props {
  monthKey: string;
  half: PayHalf;
  dayNums: number[];
  dailyRows: PrintableDailyWorkerRow[];
  monthlyRows: PrintableMonthlyWorkerRow[];
  includeMonthly: boolean;
  onToggleIncludeMonthly: (next: boolean) => void;
}

export default function PrintablePayrollTablePanel({
  monthKey,
  half,
  dayNums,
  dailyRows,
  monthlyRows,
  includeMonthly,
  onToggleIncludeMonthly,
}: Props) {
  const [layoutMode, setLayoutMode] = useState<PrintTableLayoutMode>('landscape');
  const [showZeroRows, setShowZeroRows] = useState(false);
  const [signDate, setSignDate] = useState(() => defaultSignDate(monthKey, half));

  useEffect(() => {
    setSignDate(defaultSignDate(monthKey, half));
  }, [monthKey, half]);

  const activeDailyRows = useMemo(() => dailyRows.filter(isActiveDailyRow), [dailyRows]);
  const zeroDailyCount = dailyRows.length - activeDailyRows.length;

  const visibleDailyRows = useMemo(() => {
    if (showZeroRows || activeDailyRows.length === 0) return dailyRows;
    return activeDailyRows;
  }, [dailyRows, activeDailyRows, showZeroRows]);

  const activeMonthlyRows = useMemo(() => monthlyRows.filter(isActiveMonthlyRow), [monthlyRows]);
  const visibleMonthlyRows = useMemo(() => {
    if (showZeroRows || activeMonthlyRows.length === 0) return monthlyRows;
    return activeMonthlyRows;
  }, [monthlyRows, activeMonthlyRows, showZeroRows]);

  const dailyTotals = useMemo(() => {
    const perDay: Record<number, number> = {};
    for (const d of dayNums) perDay[d] = 0;
    let workedDays = 0;
    let regularWage = 0;
    let otHours = 0;
    let otAmount = 0;
    let nightCount = 0;
    let nightAmount = 0;
    let specialAmount = 0;
    let totalEarnings = 0;
    let advanceAmount = 0;
    let netPay = 0;

    for (const r of visibleDailyRows) {
      for (const d of dayNums) {
        const val = r.dayCells[d];
        if (val && val !== 'ลา') {
          perDay[d] += Number(val.replace(/,/g, '')) || 0;
        }
      }
      workedDays += r.workedDays;
      regularWage += r.regularWage;
      otHours += r.otHours;
      otAmount += r.otAmount;
      nightCount += r.nightCount;
      nightAmount += r.nightAmount;
      specialAmount += r.specialAmount;
      totalEarnings += r.totalEarnings;
      advanceAmount += r.advanceAmount;
      netPay += r.netPay;
    }

    return {
      perDay,
      workedDays: Math.round(workedDays * 100) / 100,
      regularWage,
      otHours: Math.round(otHours * 100) / 100,
      otAmount,
      nightCount: Math.round(nightCount * 100) / 100,
      nightAmount,
      specialAmount,
      totalEarnings,
      advanceAmount,
      netPay,
    };
  }, [visibleDailyRows, dayNums]);

  const monthlyTotals = useMemo(() => {
    let basePay = 0;
    let positionAllowance = 0;
    let otAmount = 0;
    let otherIncome = 0;
    let totalEarnings = 0;
    let advanceAmount = 0;
    let netPay = 0;

    for (const r of visibleMonthlyRows) {
      basePay += r.basePay;
      positionAllowance += r.positionAllowance;
      otAmount += r.otAmount;
      otherIncome += r.otherIncome;
      totalEarnings += r.totalEarnings;
      advanceAmount += r.advanceAmount;
      netPay += r.netPay;
    }

    return {
      basePay,
      positionAllowance,
      otAmount,
      otherIncome,
      totalEarnings,
      advanceAmount,
      netPay,
    };
  }, [visibleMonthlyRows]);

  const paymentSummary = useMemo(() => {
    const entries: PayrollPaymentEntry[] = visibleDailyRows.map((r) => ({
      key: `d:${r.emp.id}`,
      employeeId: r.emp.id,
      name: r.emp.name,
      groupLabel: r.groupLabel,
      periodKind: 'daily',
      paymentMethod: r.paymentMethod,
      totalEarnings: r.totalEarnings,
      advanceAmount: r.advanceAmount,
      netPay: r.netPay,
      paid: r.paid,
    }));
    if (includeMonthly) {
      for (const r of visibleMonthlyRows) {
        entries.push({
          key: `m:${r.emp.id}`,
          employeeId: r.emp.id,
          name: r.emp.name,
          groupLabel: r.position || 'รายเดือน',
          periodKind: 'monthly',
          paymentMethod: r.paymentMethod,
          totalEarnings: r.totalEarnings,
          advanceAmount: r.advanceAmount,
          netPay: r.netPay,
          paid: r.paid,
        });
      }
    }
    return summarizePayrollPaymentMethods(entries);
  }, [visibleDailyRows, visibleMonthlyRows, includeMonthly]);

  const totalWorkersCount =
    visibleDailyRows.length + (includeMonthly ? visibleMonthlyRows.length : 0);

  const periodLabel =
    half === '1-15'
      ? `งวดที่ 1 (วันที่ 1 – 15 ${formatMonthLabel(monthKey)})`
      : `งวดที่ 2 (วันที่ 16 – ${daysInMonth(monthKey)} ${formatMonthLabel(monthKey)})`;

  const signDateLabel = useMemo(() => formatSignDateLabel(signDate), [signDate]);

  const pageCss =
    layoutMode === 'landscape'
      ? '@media print { @page { size: A4 landscape; margin: 8mm; } }'
      : '@media print { @page { size: A4 portrait; margin: 10mm; } }';

  return (
    <div className="space-y-4">
      <style data-payroll-table-page-size={layoutMode}>{pageCss}</style>

      <Card className="space-y-3 p-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={layoutMode === 'landscape' ? 'primary' : 'secondary'}
              onClick={() => setLayoutMode('landscape')}
            >
              ตารางเต็มรายวัน (A4 แนวนอน)
            </Button>
            <Button
              type="button"
              variant={layoutMode === 'portrait' ? 'primary' : 'secondary'}
              onClick={() => setLayoutMode('portrait')}
            >
              ตารางสรุปยอด (A4 แนวตั้ง)
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800">
              {layoutMode === 'landscape' ? 'ขนาดพิมพ์: A4 แนวนอน' : 'ขนาดพิมพ์: A4 แนวตั้ง'}
            </span>
            <Button
              type="button"
              disabled={totalWorkersCount === 0}
              onClick={() => window.print()}
            >
              <Printer size={15} aria-hidden />
              พิมพ์ตารางค่าแรง ({totalWorkersCount} คน)
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-3 text-xs sm:text-sm">
          <div className="flex flex-wrap items-center gap-4">
            {monthlyRows.length > 0 ? (
              <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-ink">
                <input
                  type="checkbox"
                  checked={includeMonthly}
                  onChange={(e) => onToggleIncludeMonthly(e.target.checked)}
                />
                รวมพนักงานประจำรายเดือน ({monthlyRows.length} คน)
              </label>
            ) : null}
            {zeroDailyCount > 0 && activeDailyRows.length > 0 ? (
              <label className="inline-flex cursor-pointer items-center gap-2 text-muted">
                <input
                  type="checkbox"
                  checked={showZeroRows}
                  onChange={(e) => setShowZeroRows(e.target.checked)}
                />
                แสดงรายชื่อที่ยอด 0 บาทด้วย ({zeroDailyCount} คน)
              </label>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="payroll-table-sign-date" className="text-xs font-medium text-muted">
              วันที่ลงนาม:
            </label>
            <Input
              id="payroll-table-sign-date"
              type="date"
              className="min-h-10 w-44 py-1 text-base sm:min-h-9 sm:w-40 sm:text-xs"
              value={signDate}
              onChange={(e) => setSignDate(e.target.value)}
            />
          </div>
        </div>
      </Card>

      <div className="report-sheet rounded-lg border border-border bg-white p-4 text-ink shadow-sm sm:p-6 print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <header className="border-b-2 border-slate-900 pb-3 print:pb-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-muted print:text-[9px]">
                GoldenMole · FlowAccount · ทะเบียนจ่ายเงินเดือนและค่าแรงพนักงาน
              </p>
              <h3 className="mt-0.5 text-lg font-bold tracking-tight text-ink sm:text-xl print:text-base">
                ตารางสรุปเงินเดือนและค่าแรงพนักงานทั้งหมด
              </h3>
              <p className="mt-0.5 text-xs text-muted print:text-[10px]">
                {periodLabel}
                {includeMonthly ? ' · รวมพนักงานประจำรายเดือน' : ' · คนงานรายวัน คนขับรถขุด และคนนอนเฝ้าท่า'}
              </p>
            </div>

            <div className="flex flex-wrap gap-2 text-xs print:text-[10px]">
              <div className="rounded border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 text-right">
                <p className="text-[10px] text-emerald-900">เตรียมเงินสด</p>
                <p className="font-semibold tabular-nums text-ink">
                  {formatMoney(paymentSummary.cash.totalNetPay)} บาท ({paymentSummary.cash.count} คน)
                </p>
              </div>
              <div className="rounded border border-sky-200 bg-sky-50/70 px-2.5 py-1 text-right">
                <p className="text-[10px] text-sky-900">ยอดเงินโอน</p>
                <p className="font-semibold tabular-nums text-ink">
                  {formatMoney(paymentSummary.transfer.totalNetPay)} บาท ({paymentSummary.transfer.count} คน)
                </p>
              </div>
              <div className="rounded border border-slate-300 bg-slate-50 px-2.5 py-1 text-right">
                <p className="text-[10px] text-muted">รวมจ่ายสุทธิ</p>
                <p className="font-bold tabular-nums text-ink">
                  {formatMoney(paymentSummary.grandNetPay)} บาท ({paymentSummary.grandCount} คน)
                </p>
              </div>
            </div>
          </div>
        </header>

        <div className="mt-3 overflow-x-auto print:mt-2 print:overflow-visible">
          <table
            aria-label="ตารางพิมพ์เงินเดือนและค่าแรงพนักงาน"
            className="w-full border-collapse border border-slate-300 text-left text-[11px] print:text-[9.5px]"
          >
            <thead>
              <tr className="bg-slate-100 text-ink">
                <th className="border border-slate-300 px-1 py-1.5 text-center font-semibold">#</th>
                <th className="border border-slate-300 px-1.5 py-1.5 font-semibold">รายชื่อพนักงาน</th>
                <th className="border border-slate-300 px-1 py-1.5 text-center font-semibold">กลุ่ม</th>
                <th className="border border-slate-300 px-1 py-1.5 text-right font-semibold">เรท</th>
                {layoutMode === 'landscape'
                  ? dayNums.map((d) => (
                      <th
                        key={d}
                        className="border border-slate-300 px-0.5 py-1.5 text-center font-semibold tabular-nums"
                      >
                        {d}
                      </th>
                    ))
                  : null}
                <th className="border border-slate-300 bg-amber-50 px-1 py-1.5 text-right font-semibold">
                  วัน
                </th>
                <th className="border border-slate-300 px-1.5 py-1.5 text-right font-semibold">
                  ค่าแรงปกติ
                </th>
                <th className="border border-slate-300 px-1 py-1.5 text-right font-semibold">OT</th>
                <th className="border border-slate-300 px-1 py-1.5 text-right font-semibold">
                  ค่านอน
                </th>
                <th className="border border-slate-300 px-1 py-1.5 text-right font-semibold">
                  พิเศษ
                </th>
                <th className="border border-slate-300 bg-sky-50 px-1.5 py-1.5 text-right font-semibold">
                  รวมเงินได้
                </th>
                <th className="border border-slate-300 px-1.5 py-1.5 text-right font-semibold">
                  หักเบิก
                </th>
                <th className="border border-slate-300 bg-emerald-50 px-1.5 py-1.5 text-right font-semibold">
                  จ่ายสุทธิ
                </th>
                <th className="border border-slate-300 px-1 py-1.5 text-center font-semibold">
                  รับเงิน
                </th>
                {layoutMode === 'portrait' ? (
                  <th className="border border-slate-300 px-1.5 py-1.5 font-semibold">หมายเหตุ</th>
                ) : null}
                <th className="w-20 border border-slate-300 px-1.5 py-1.5 text-center font-semibold">
                  ลายเซ็นผู้รับเงิน
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleDailyRows.map((row, idx) => (
                <tr key={row.emp.id} className={idx % 2 === 1 ? 'bg-slate-50/50' : 'bg-white'}>
                  <td className="border border-slate-300 px-1 py-1 text-center tabular-nums text-muted">
                    {idx + 1}
                  </td>
                  <td className="whitespace-nowrap border border-slate-300 px-1.5 py-1 font-medium text-ink">
                    {row.emp.name}
                  </td>
                  <td className="whitespace-nowrap border border-slate-300 px-1 py-1 text-center text-[10px] text-muted print:text-[9px]">
                    {row.groupLabel}
                  </td>
                  <td className="border border-slate-300 px-1 py-1 text-right tabular-nums text-muted">
                    {row.basePay > 0 ? formatMoney(row.basePay) : '—'}
                  </td>
                  {layoutMode === 'landscape'
                    ? dayNums.map((d) => {
                        const val = row.dayCells[d] || '';
                        const isLeave = val === 'ลา';
                        return (
                          <td
                            key={d}
                            className={`border border-slate-300 px-0.5 py-1 text-center tabular-nums ${
                              isLeave
                                ? 'bg-amber-50 font-medium text-amber-800'
                                : val
                                  ? 'text-ink'
                                  : 'text-slate-300'
                            }`}
                          >
                            {val}
                          </td>
                        );
                      })
                    : null}
                  <td className="border border-slate-300 bg-amber-50/60 px-1 py-1 text-right font-medium tabular-nums">
                    {row.workedDays > 0 ? formatMoney(row.workedDays) : '—'}
                  </td>
                  <td className="border border-slate-300 px-1.5 py-1 text-right tabular-nums">
                    {row.regularWage > 0 ? formatMoney(row.regularWage) : '—'}
                  </td>
                  <td className="border border-slate-300 px-1 py-1 text-right tabular-nums">
                    {row.otAmount > 0 ? formatMoney(row.otAmount) : '—'}
                  </td>
                  <td className="border border-slate-300 px-1 py-1 text-right tabular-nums">
                    {row.nightAmount > 0 ? formatMoney(row.nightAmount) : '—'}
                  </td>
                  <td className="border border-slate-300 px-1 py-1 text-right tabular-nums">
                    {row.specialAmount > 0 ? formatMoney(row.specialAmount) : '—'}
                  </td>
                  <td className="border border-slate-300 bg-sky-50/50 px-1.5 py-1 text-right font-semibold tabular-nums text-ink">
                    {formatMoney(row.totalEarnings)}
                  </td>
                  <td className="border border-slate-300 px-1.5 py-1 text-right tabular-nums text-muted">
                    {row.advanceAmount > 0 ? formatMoney(row.advanceAmount) : '—'}
                  </td>
                  <td className="border border-slate-300 bg-emerald-50/50 px-1.5 py-1 text-right font-semibold tabular-nums text-ink">
                    {formatMoney(row.netPay)}
                  </td>
                  <td className="whitespace-nowrap border border-slate-300 px-1 py-1 text-center text-[10px] print:text-[9px]">
                    {shortMethodLabel(row.paymentMethod)}
                  </td>
                  {layoutMode === 'portrait' ? (
                    <td className="border border-slate-300 px-1.5 py-1 text-[10px] text-muted">
                      {row.note || ''}
                    </td>
                  ) : null}
                  <td className="border border-slate-300 px-1.5 py-1 text-center text-[10px] text-muted">
                    {row.paid ? 'รับแล้ว' : ''}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-900 bg-slate-100 font-semibold text-ink">
                <td className="border border-slate-300 px-1.5 py-1.5" colSpan={4}>
                  รวมค่าแรงงวดนี้ ({visibleDailyRows.length} คน)
                </td>
                {layoutMode === 'landscape'
                  ? dayNums.map((d) => (
                      <td
                        key={d}
                        className="border border-slate-300 px-0.5 py-1.5 text-center text-[9px] tabular-nums"
                      >
                        {dailyTotals.perDay[d] > 0 ? formatMoney(dailyTotals.perDay[d]) : ''}
                      </td>
                    ))
                  : null}
                <td className="border border-slate-300 bg-amber-100/80 px-1 py-1.5 text-right tabular-nums">
                  {formatMoney(dailyTotals.workedDays)}
                </td>
                <td className="border border-slate-300 px-1.5 py-1.5 text-right tabular-nums">
                  {formatMoney(dailyTotals.regularWage)}
                </td>
                <td className="border border-slate-300 px-1 py-1.5 text-right tabular-nums">
                  {formatMoney(dailyTotals.otAmount)}
                </td>
                <td className="border border-slate-300 px-1 py-1.5 text-right tabular-nums">
                  {formatMoney(dailyTotals.nightAmount)}
                </td>
                <td className="border border-slate-300 px-1 py-1.5 text-right tabular-nums">
                  {formatMoney(dailyTotals.specialAmount)}
                </td>
                <td className="border border-slate-300 bg-sky-100/80 px-1.5 py-1.5 text-right tabular-nums">
                  {formatMoney(dailyTotals.totalEarnings)}
                </td>
                <td className="border border-slate-300 px-1.5 py-1.5 text-right tabular-nums">
                  {formatMoney(dailyTotals.advanceAmount)}
                </td>
                <td className="border border-slate-300 bg-emerald-100/80 px-1.5 py-1.5 text-right tabular-nums">
                  {formatMoney(dailyTotals.netPay)}
                </td>
                <td
                  className="border border-slate-300 px-1 py-1.5"
                  colSpan={layoutMode === 'portrait' ? 3 : 2}
                />
              </tr>
            </tfoot>
          </table>
        </div>

        {includeMonthly && visibleMonthlyRows.length > 0 ? (
          <div className="print-avoid-break mt-5 space-y-2 print:mt-3">
            <h4 className="text-xs font-semibold text-ink print:text-[10.5px]">
              ตารางเงินเดือนพนักงานประจำ (รายเดือน · {formatMonthLabel(monthKey)})
            </h4>
            <div className="overflow-x-auto print:overflow-visible">
              <table
                aria-label="ตารางพิมพ์เงินเดือนพนักงานประจำ"
                className="w-full border-collapse border border-slate-300 text-left text-[11px] print:text-[9.5px]"
              >
                <thead>
                  <tr className="bg-slate-100 text-ink">
                    <th className="w-8 border border-slate-300 px-1 py-1.5 text-center font-semibold">
                      #
                    </th>
                    <th className="border border-slate-300 px-2 py-1.5 font-semibold">
                      รายชื่อพนักงานประจำ
                    </th>
                    <th className="border border-slate-300 px-2 py-1.5 font-semibold">ตำแหน่ง</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right font-semibold">
                      เงินเดือนพื้นฐาน
                    </th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right font-semibold">
                      ค่าตำแหน่ง
                    </th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right font-semibold">
                      OT
                    </th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right font-semibold">
                      เงินพิเศษ
                    </th>
                    <th className="border border-slate-300 bg-sky-50 px-2 py-1.5 text-right font-semibold">
                      รวมเงินได้
                    </th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right font-semibold">
                      หักเบิก
                    </th>
                    <th className="border border-slate-300 bg-emerald-50 px-2 py-1.5 text-right font-semibold">
                      จ่ายสุทธิ
                    </th>
                    <th className="border border-slate-300 px-1.5 py-1.5 text-center font-semibold">
                      รับเงิน
                    </th>
                    <th className="w-24 border border-slate-300 px-2 py-1.5 text-center font-semibold">
                      ลายเซ็นผู้รับเงิน
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleMonthlyRows.map((row, idx) => (
                    <tr key={row.emp.id} className={idx % 2 === 1 ? 'bg-slate-50/50' : 'bg-white'}>
                      <td className="border border-slate-300 px-1 py-1 text-center tabular-nums text-muted">
                        {idx + 1}
                      </td>
                      <td className="whitespace-nowrap border border-slate-300 px-2 py-1 font-medium text-ink">
                        {row.emp.name}
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-muted">
                        {row.position || 'พนักงานประจำ'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-right tabular-nums">
                        {formatMoney(row.basePay)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-right tabular-nums">
                        {row.positionAllowance > 0 ? formatMoney(row.positionAllowance) : '—'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-right tabular-nums">
                        {row.otAmount > 0 ? formatMoney(row.otAmount) : '—'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-right tabular-nums">
                        {row.otherIncome > 0 ? formatMoney(row.otherIncome) : '—'}
                      </td>
                      <td className="border border-slate-300 bg-sky-50/50 px-2 py-1 text-right font-semibold tabular-nums">
                        {formatMoney(row.totalEarnings)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-right tabular-nums text-muted">
                        {row.advanceAmount > 0 ? formatMoney(row.advanceAmount) : '—'}
                      </td>
                      <td className="border border-slate-300 bg-emerald-50/50 px-2 py-1 text-right font-semibold tabular-nums">
                        {formatMoney(row.netPay)}
                      </td>
                      <td className="border border-slate-300 px-1.5 py-1 text-center">
                        {shortMethodLabel(row.paymentMethod)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-center text-[10px] text-muted">
                        {row.paid ? 'รับแล้ว' : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-900 bg-slate-100 font-semibold text-ink">
                    <td className="border border-slate-300 px-2 py-1.5" colSpan={3}>
                      รวมเงินเดือนพนักงานประจำ ({visibleMonthlyRows.length} คน)
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">
                      {formatMoney(monthlyTotals.basePay)}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">
                      {formatMoney(monthlyTotals.positionAllowance)}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">
                      {formatMoney(monthlyTotals.otAmount)}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">
                      {formatMoney(monthlyTotals.otherIncome)}
                    </td>
                    <td className="border border-slate-300 bg-sky-100/80 px-2 py-1.5 text-right tabular-nums">
                      {formatMoney(monthlyTotals.totalEarnings)}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">
                      {formatMoney(monthlyTotals.advanceAmount)}
                    </td>
                    <td className="border border-slate-300 bg-emerald-100/80 px-2 py-1.5 text-right tabular-nums">
                      {formatMoney(monthlyTotals.netPay)}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5" colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded border-2 border-slate-900 bg-slate-50 px-3 py-2 text-xs font-semibold text-ink print:text-[10.5px]">
              <span>
                รวมจ่ายสุทธิทั้งสิ้น (รายวัน + รายเดือน) · {totalWorkersCount} คน
              </span>
              <div className="flex flex-wrap items-center gap-4 tabular-nums">
                <span className="text-muted">
                  รวมเงินได้ {formatMoney(dailyTotals.totalEarnings + monthlyTotals.totalEarnings)} บาท
                </span>
                <span className="text-muted">
                  หักเบิกรวม {formatMoney(dailyTotals.advanceAmount + monthlyTotals.advanceAmount)} บาท
                </span>
                <span className="text-sm font-bold text-ink print:text-xs">
                  {formatMoney(dailyTotals.netPay + monthlyTotals.netPay)} บาท
                </span>
              </div>
            </div>
          </div>
        ) : null}

        <footer className="print-avoid-break mt-6 grid grid-cols-1 gap-6 pt-4 text-center text-xs text-muted sm:grid-cols-3 print:mt-4 print:grid-cols-3 print:pt-2 print:text-[10px]">
          <div>
            <div className="mx-auto mb-1.5 h-8 w-full max-w-[10rem] border-b border-slate-400 print:h-6 print:w-32" />
            <p className="font-medium text-ink">ผู้จัดทำบัญชีค่าแรง</p>
            <p className="mt-0.5">{signDateLabel}</p>
          </div>
          <div>
            <div className="mx-auto mb-1.5 h-8 w-full max-w-[10rem] border-b border-slate-400 print:h-6 print:w-32" />
            <p className="font-medium text-ink">ผู้ตรวจสอบ</p>
            <p className="mt-0.5">{signDateLabel}</p>
          </div>
          <div>
            <div className="mx-auto mb-1.5 h-8 w-full max-w-[10rem] border-b border-slate-400 print:h-6 print:w-32" />
            <p className="font-medium text-ink">ผู้อนุมัติจ่ายเงิน</p>
            <p className="mt-0.5">{signDateLabel}</p>
          </div>
        </footer>
      </div>
    </div>
  );
}
