import { useEffect, useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import { bahtText } from '../lib/bahtText';
import {
  buildExcavatorMonthlySummary,
  type ExcavatorGridCell,
  type ExcavatorMachineSummary,
} from '../lib/excavatorSummary';
import { getFleetLogHalf, getFleetLogMonth, parseFleetLogMeta } from '../lib/fleetMeta';
import { formatMonthLabel, formatThaiShortDate } from '../lib/ledgerMonth';
import { dateForDay, daysInMonth, type PayHalf } from '../lib/workSchedule';
import type {
  FaCategory,
  FaEmployee,
  FaFleetAsset,
  FaFleetLog,
  FaLedgerEntry,
  FaWorkPeriodSummary,
} from '../types';
import { formatMoney } from '../types';
import Button from './ui/Button';
import Card from './ui/Card';
import Field from './ui/Field';
import Select from './ui/Select';

export type ExcavatorSlipSelection = 'monthly_bundle' | string;
export type ExcavatorSlipPeriod = 'monthly' | PayHalf;

type Props = {
  monthKey: string;
  monthOptions: string[];
  onMonthChange: (m: string) => void;
  excavators: FaFleetAsset[];
  logs: FaFleetLog[];
  employees?: FaEmployee[];
  periodSummaries?: FaWorkPeriodSummary[];
  monthLedgerExpenses?: FaLedgerEntry[];
  categories?: FaCategory[];
  initialSelection?: ExcavatorSlipSelection;
  initialPeriod?: ExcavatorSlipPeriod;
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function collectWorkedDays(
  grid: Map<string, ExcavatorGridCell>,
  monthKey: string,
  assetId: string,
  startDay: number,
  endDay: number,
): number[] {
  const worked: number[] = [];
  for (let d = startDay; d <= endDay; d += 1) {
    const cell = grid.get(`${dateForDay(monthKey, d)}|${assetId}`);
    if (cell && cell.rental > 0) worked.push(d);
  }
  return worked;
}

function formatDayRanges(days: number[]): string {
  if (days.length === 0) return '—';
  const ranges: string[] = [];
  let start = days[0];
  let prev = days[0];
  for (let i = 1; i < days.length; i += 1) {
    const cur = days[i];
    if (cur === prev + 1) {
      prev = cur;
    } else {
      ranges.push(start === prev ? String(start) : `${start}–${prev}`);
      start = cur;
      prev = cur;
    }
  }
  ranges.push(start === prev ? String(start) : `${start}–${prev}`);
  return ranges.join(', ');
}

export default function ExcavatorSlipPanel({
  monthKey,
  monthOptions,
  onMonthChange,
  excavators,
  logs,
  employees = [],
  periodSummaries = [],
  monthLedgerExpenses = [],
  categories = [],
  initialSelection = 'monthly_bundle',
  initialPeriod = 'monthly',
}: Props) {
  const [selection, setSelection] = useState<ExcavatorSlipSelection>(initialSelection);
  const [period, setPeriod] = useState<ExcavatorSlipPeriod>(initialPeriod);
  const [showWorkDaysDetail, setShowWorkDaysDetail] = useState(true);

  useEffect(() => {
    setSelection(initialSelection);
  }, [initialSelection]);

  useEffect(() => {
    setPeriod(initialPeriod);
  }, [initialPeriod]);

  const numDays = daysInMonth(monthKey) || 31;
  const monthLabel = formatMonthLabel(monthKey);

  const summary = useMemo(
    () =>
      buildExcavatorMonthlySummary({
        monthKey,
        excavators,
        fleetLogs: logs,
        employees,
        periodSummaries,
        ledgerEntries: monthLedgerExpenses,
        categories,
      }),
    [monthKey, excavators, logs, employees, periodSummaries, monthLedgerExpenses, categories],
  );

  const monthlyMachines = useMemo(
    () => summary.machines.filter((m) => m.billingCycle !== 'half_month'),
    [summary.machines],
  );
  const halfMonthMachines = useMemo(
    () => summary.machines.filter((m) => m.billingCycle === 'half_month'),
    [summary.machines],
  );

  // Ensure selection stays valid when excavators change
  const effectiveSelection = useMemo<ExcavatorSlipSelection>(() => {
    if (selection === 'monthly_bundle') {
      if (monthlyMachines.length > 0) return 'monthly_bundle';
      return summary.machines[0]?.asset.id || 'monthly_bundle';
    }
    if (summary.machines.some((m) => m.asset.id === selection)) return selection;
    if (monthlyMachines.length > 0) return 'monthly_bundle';
    return summary.machines[0]?.asset.id || 'monthly_bundle';
  }, [selection, monthlyMachines, summary.machines]);

  const selectedMachine = useMemo<ExcavatorMachineSummary | null>(() => {
    if (effectiveSelection === 'monthly_bundle') return null;
    return summary.machines.find((m) => m.asset.id === effectiveSelection) || null;
  }, [effectiveSelection, summary.machines]);

  const isHalfMonthMachine = selectedMachine?.billingCycle === 'half_month';
  const effectivePeriod: ExcavatorSlipPeriod = isHalfMonthMachine ? period : 'monthly';

  const excLogsByMachine = useMemo(() => {
    const map = new Map<string, { all: FaFleetLog[]; p1: FaFleetLog[]; p2: FaFleetLog[] }>();
    for (const log of logs) {
      if (getFleetLogMonth(log) !== monthKey) continue;
      const meta = parseFleetLogMeta(log.driverName);
      if (meta.kind !== 'excavator_daily') continue;
      const bucket = map.get(log.assetId) || { all: [], p1: [], p2: [] };
      bucket.all.push(log);
      if (getFleetLogHalf(log) === '1-15') bucket.p1.push(log);
      else bucket.p2.push(log);
      map.set(log.assetId, bucket);
    }
    return map;
  }, [logs, monthKey]);

  const checkAllFlag = (list: FaFleetLog[], key: 'paid' | 'rentalDirectPaid'): boolean =>
    list.length > 0 &&
    list.every((l) => {
      const m = parseFleetLogMeta(l.driverName);
      return m.kind === 'excavator_daily' && Boolean(m[key]);
    });

  // Combined 4-car monthly bundle data
  const bundleSlip = useMemo(() => {
    if (effectiveSelection !== 'monthly_bundle') return null;
    let gross = 0;
    let driver = 0;
    let rental = 0;
    let ownerAdvance = 0;
    let workedDays = 0;
    const allLogs: FaFleetLog[] = [];
    const ownerAdvances = monthlyMachines.flatMap((m) => m.ownerAdvances);

    const rows = monthlyMachines.map((m, idx) => {
      gross += m.grossTotal;
      driver += m.driverTotal;
      rental += m.rentalTotal;
      ownerAdvance += m.ownerAdvanceTotal;
      workedDays += m.workedDays;
      const mLogs = excLogsByMachine.get(m.asset.id)?.all || [];
      allLogs.push(...mLogs);
      const dailyGrossRate =
        m.workedDays > 0
          ? round2(m.grossTotal / m.workedDays)
          : round2(m.asset.dailyRate + m.driverRate);
      const workedDayNums = collectWorkedDays(summary.grid, monthKey, m.asset.id, 1, numDays);
      return {
        index: idx + 1,
        machine: m,
        dailyGrossRate,
        workedDayNums,
      };
    });

    const partsItems = summary.unassignedParts;
    const partsDeduction = summary.totals.partsDeduction;
    const totalDeduction = round2(ownerAdvance + partsDeduction);
    const netPay = round2(rental - totalDeduction);

    return {
      rows,
      machineCount: rows.length,
      workedDays: round2(workedDays),
      gross: round2(gross),
      driver: round2(driver),
      rental: round2(rental),
      ownerAdvances,
      ownerAdvance: round2(ownerAdvance),
      partsItems,
      partsDeduction,
      totalDeduction,
      netPay,
      paid: checkAllFlag(allLogs, 'paid'),
      directPaid: checkAllFlag(allLogs, 'rentalDirectPaid'),
      periodLabel: `ประจำเดือน ${monthLabel} (วันที่ 1 – ${numDays} ${monthLabel})`,
    };
  }, [
    effectiveSelection,
    monthlyMachines,
    excLogsByMachine,
    summary.grid,
    summary.unassignedParts,
    summary.totals.partsDeduction,
    monthKey,
    monthLabel,
    numDays,
  ]);

  // Single-machine slip data (supports both monthly machines & half-month machines)
  const singleSlip = useMemo(() => {
    if (!selectedMachine) return null;
    const m = selectedMachine;
    const bucket = excLogsByMachine.get(m.asset.id) || { all: [], p1: [], p2: [] };

    const isP1 = effectivePeriod === '1-15';
    const isP2 = effectivePeriod === '16-end';
    const startDay = isP2 ? 16 : 1;
    const endDay = isP1 ? Math.min(15, numDays) : numDays;

    const workedDays = isP1 ? m.p1.workedDays : isP2 ? m.p2.workedDays : m.workedDays;
    const grossTotal = isP1 ? m.p1.grossTotal : isP2 ? m.p2.grossTotal : m.grossTotal;
    const driverTotal = isP1 ? m.p1.driverTotal : isP2 ? m.p2.driverTotal : m.driverTotal;
    const rentalTotal = isP1 ? m.p1.rentalTotal : isP2 ? m.p2.rentalTotal : m.rentalTotal;
    const ownerAdvanceTotal = isP1
      ? m.p1.ownerAdvanceTotal
      : isP2
        ? m.p2.ownerAdvanceTotal
        : m.ownerAdvanceTotal;
    const netPay = isP1
      ? m.p1.netRentalPayable
      : isP2
        ? m.p2.netRentalPayable
        : m.netRentalPayable;
    const driverOtHours = isP1 ? m.p1.driverOtHours : isP2 ? m.p2.driverOtHours : m.driverOtHours;
    const driverOtAmount = isP1
      ? m.p1.driverOtAmount
      : isP2
        ? m.p2.driverOtAmount
        : m.driverOtAmount;

    const ownerAdvances = isP1
      ? m.ownerAdvances.filter((a) => a.half === '1-15')
      : isP2
        ? m.ownerAdvances.filter((a) => a.half === '16-end')
        : m.ownerAdvances;

    const periodLogs = isP1 ? bucket.p1 : isP2 ? bucket.p2 : bucket.all;
    const workedDayNums = collectWorkedDays(summary.grid, monthKey, m.asset.id, startDay, endDay);
    const dailyGrossRate =
      workedDays > 0 ? round2(grossTotal / workedDays) : round2(m.asset.dailyRate + m.driverRate);
    const dailyRentalRate =
      workedDays > 0 ? round2(rentalTotal / workedDays) : round2(m.asset.dailyRate);

    const periodLabel = isP1
      ? `งวดที่ 1 (วันที่ 1 – ${Math.min(15, numDays)} ${monthLabel})`
      : isP2
        ? `งวดที่ 2 (วันที่ 16 – ${numDays} ${monthLabel})`
        : `ประจำเดือน ${monthLabel} (วันที่ 1 – ${numDays} ${monthLabel})`;

    const cycleLabel =
      m.billingCycle === 'half_month'
        ? isP1
          ? 'ตัดรอบครึ่งเดือน · งวดที่ 1'
          : isP2
            ? 'ตัดรอบครึ่งเดือน · งวดที่ 2'
            : 'ตัดรอบครึ่งเดือน (รวมทั้งเดือน)'
        : 'รายเดือน (ทั้งเดือน)';

    return {
      machine: m,
      workedDays,
      dailyGrossRate,
      dailyRentalRate,
      grossTotal,
      driverTotal,
      rentalTotal,
      ownerAdvances,
      ownerAdvanceTotal,
      netPay,
      driverOtHours,
      driverOtAmount,
      workedDayNums,
      paid: checkAllFlag(periodLogs, 'paid'),
      directPaid: checkAllFlag(periodLogs, 'rentalDirectPaid'),
      periodLabel,
      cycleLabel,
    };
  }, [selectedMachine, effectivePeriod, excLogsByMachine, summary.grid, monthKey, monthLabel, numDays]);

  return (
    <div className="space-y-4">
      <Card className="space-y-4 p-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-ink">
              สลิปรถแม็คโคร (EXCAVATOR RENTAL SLIP)
            </h3>
            <p className="text-xs text-muted">
              คำนวณสดจากตารางรถแม็คโคร (รวมหักค่าคนขับ สำรองจ่ายเจ้าของรถ และอะไหล่รถแมคโคจากบัญชีบริษัท 100%)
            </p>
          </div>
          <Button type="button" onClick={() => window.print()}>
            <Printer size={15} aria-hidden />
            <span>พิมพ์สลิป / บันทึก PDF</span>
          </Button>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field id="eslip-month" label="ประจำเดือน">
            <Select
              id="eslip-month"
              value={monthKey}
              onChange={(e) => onMonthChange(e.target.value)}
            >
              {!monthOptions.includes(monthKey) ? (
                <option value={monthKey}>{monthLabel}</option>
              ) : null}
              {monthOptions.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m)}
                </option>
              ))}
            </Select>
          </Field>

          <Field id="eslip-machine" label="เลือกรูปแบบสลิป / รถแม็คโคร">
            <Select
              id="eslip-machine"
              value={effectiveSelection}
              onChange={(e) => {
                const next = e.target.value;
                setSelection(next);
                const target = summary.machines.find((m) => m.asset.id === next);
                if (target?.billingCycle === 'half_month') {
                  if (period === 'monthly') setPeriod('1-15');
                } else {
                  setPeriod('monthly');
                }
              }}
            >
              {monthlyMachines.length > 0 ? (
                <option value="monthly_bundle">
                  รวมรถแม็คโครรายเดือนทั้งหมด ({monthlyMachines.length} คัน + หักอะไหล่รวม)
                </option>
              ) : null}
              {monthlyMachines.length > 0 ? (
                <optgroup label="รายคัน (ตัดรอบรายเดือน)">
                  {monthlyMachines.map((m, idx) => (
                    <option key={m.asset.id} value={m.asset.id}>
                      {idx + 1}. {m.asset.name} (คนขับ: {m.driverName})
                    </option>
                  ))}
                </optgroup>
              ) : null}
              {halfMonthMachines.length > 0 ? (
                <optgroup label="รายคัน (ตัดรอบครึ่งเดือน)">
                  {halfMonthMachines.map((m, idx) => (
                    <option key={m.asset.id} value={m.asset.id}>
                      {monthlyMachines.length + idx + 1}. {m.asset.name} (คนขับ: {m.driverName})
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </Select>
          </Field>

          <Field id="eslip-period" label="งวดการจ่าย">
            <Select
              id="eslip-period"
              value={effectivePeriod}
              disabled={!isHalfMonthMachine}
              onChange={(e) => setPeriod(e.target.value as ExcavatorSlipPeriod)}
            >
              {isHalfMonthMachine ? (
                <>
                  <option value="1-15">งวดที่ 1 (วันที่ 1 – {Math.min(15, numDays)})</option>
                  <option value="16-end">งวดที่ 2 (วันที่ 16 – {numDays})</option>
                  <option value="monthly">รวมทั้งเดือน (วันที่ 1 – {numDays})</option>
                </>
              ) : (
                <option value="monthly">รายเดือน (วันที่ 1 – {numDays})</option>
              )}
            </Select>
          </Field>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted">
          <input
            type="checkbox"
            checked={showWorkDaysDetail}
            onChange={(e) => setShowWorkDaysDetail(e.target.checked)}
            className="h-4 w-4 accent-accent cursor-pointer"
          />
          <span>แสดงรายละเอียดวันที่ทำงานจริงท้ายสลิป</span>
        </label>
      </Card>

      {summary.machines.length === 0 ? (
        <Card className="p-6 text-sm text-muted">ยังไม่มีข้อมูลรถแม็คโครในเดือนนี้</Card>
      ) : bundleSlip ? (
        <article
          aria-label="สลิปรวมค่าเช่ารถแม็คโครรายเดือน"
          className="mx-auto max-w-[820px] rounded-lg border border-border bg-white p-6 text-ink shadow-sm sm:p-8 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none"
        >
          <header className="border-b-2 border-slate-900 pb-3.5 text-center">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-muted">
              <span aria-hidden className="inline-block h-2.5 w-1 rounded-full bg-gold" />
              GoldenMole · FlowAccount
            </p>
            <h3 className="mt-1 text-xl font-bold tracking-tight text-ink">
              ใบแจ้งยอดค่าเช่ารถแม็คโครประจำเดือน / สลิปรถแม็คโคร
            </h3>
            <p className="text-xs font-medium tracking-wider text-muted">
              EXCAVATOR RENTAL SETTLEMENT SLIP
            </p>
            <p className="mt-1 text-sm text-muted">
              {bundleSlip.periodLabel} · รวม {bundleSlip.machineCount} คัน
              {bundleSlip.directPaid ? ' · ค่าเช่าจ่ายตรง' : ''}
              {bundleSlip.paid ? ' · จ่ายแล้ว' : ''}
            </p>
          </header>

          {/* Per-Machine Earnings & Driver Deduction Breakdown */}
          <div className="mt-5">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">
              1. รายละเอียดค่าเช่ารถแม็คโครแยกตามคัน (รวมสุทธิ − หักค่าคนขับ = ค่าเช่ารถ)
            </h4>
            <div className="mt-2 overflow-x-auto print:overflow-visible">
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-400 bg-slate-100 text-xs text-ink">
                    <th className="w-7 px-2 py-2 text-center font-medium">#</th>
                    <th className="px-2 py-2 font-medium">รุ่น / ชื่อรถแม็คโคร</th>
                    <th className="px-2 py-2 font-medium">คนขับ</th>
                    <th className="px-2 py-2 text-right font-medium whitespace-nowrap">วัน</th>
                    <th className="px-2 py-2 text-right font-medium whitespace-nowrap">รวม/วัน</th>
                    <th className="px-2 py-2 text-right font-medium whitespace-nowrap">รวมสุทธิ</th>
                    <th className="px-2 py-2 text-right font-medium whitespace-nowrap">หักคนขับ</th>
                    <th className="px-2 py-2 text-right font-medium whitespace-nowrap">ค่าเช่ารถ</th>
                  </tr>
                </thead>
                <tbody>
                  {bundleSlip.rows.map(({ index, machine, dailyGrossRate }) => (
                    <tr key={machine.asset.id} className="border-b border-border">
                      <td className="px-2 py-2 text-center tabular-nums text-muted">{index}</td>
                      <td className="px-2 py-2 font-medium text-ink">{machine.asset.name}</td>
                      <td className="px-2 py-2 text-muted">{machine.driverName}</td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {formatMoney(machine.workedDays)}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums text-muted">
                        {formatMoney(dailyGrossRate)}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {formatMoney(machine.grossTotal)}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums text-rose-700">
                        {machine.driverTotal > 0 ? `-${formatMoney(machine.driverTotal)}` : '0'}
                      </td>
                      <td className="px-2 py-2 text-right font-semibold tabular-nums text-ink">
                        {formatMoney(machine.rentalTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 font-semibold text-ink">
                    <td className="px-2 py-2.5" colSpan={3}>
                      รวมค่าเช่ารถก่อนหักรายการเพิ่มเติม ({bundleSlip.machineCount} คัน)
                    </td>
                    <td className="px-2 py-2.5 text-right tabular-nums">
                      {formatMoney(bundleSlip.workedDays)}
                    </td>
                    <td className="px-2 py-2.5 text-right text-muted">—</td>
                    <td className="px-2 py-2.5 text-right tabular-nums">
                      {formatMoney(bundleSlip.gross)}
                    </td>
                    <td className="px-2 py-2.5 text-right tabular-nums text-rose-700">
                      {bundleSlip.driver > 0 ? `-${formatMoney(bundleSlip.driver)}` : '0'}
                    </td>
                    <td className="px-2 py-2.5 text-right tabular-nums">
                      {formatMoney(bundleSlip.rental)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Deductions: Owner Advances + Excavator Parts */}
          <div className="mt-5">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">
              2. รายการหัก (สำรองจ่ายเจ้าของรถ และอะไหล่รถแมคโคจากบัญชีบริษัท)
            </h4>
            <div className="mt-2 overflow-x-auto print:overflow-visible">
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <tbody>
                  {bundleSlip.ownerAdvances.length === 0 && bundleSlip.partsItems.length === 0 ? (
                    <tr className="border-b border-border">
                      <td className="py-2 text-muted">ไม่มีรายการหักเพิ่มเติมในเดือนนี้</td>
                      <td className="py-2 text-right tabular-nums">0</td>
                    </tr>
                  ) : (
                    <>
                      {bundleSlip.ownerAdvances.map((adv) => (
                        <tr key={adv.id} className="border-b border-border">
                          <td className="py-1.5">
                            <span className="tabular-nums text-muted">
                              {formatThaiShortDate(adv.workDate)}
                            </span>{' '}
                            · สำรองจ่าย ({adv.assetName}): {adv.description}
                            {adv.note ? (
                              <span className="ml-1 text-xs text-muted">({adv.note})</span>
                            ) : null}
                          </td>
                          <td className="py-1.5 text-right font-medium tabular-nums text-amber-800 whitespace-nowrap">
                            -{formatMoney(adv.amount)}
                          </td>
                        </tr>
                      ))}
                      {bundleSlip.partsItems.map((part) => (
                        <tr key={part.id} className="border-b border-border">
                          <td className="py-1.5">
                            <span className="tabular-nums text-muted">
                              {formatThaiShortDate(part.workDate)}
                            </span>{' '}
                            · อะไหล่รถแมคโค: {part.description}
                          </td>
                          <td className="py-1.5 text-right font-medium tabular-nums text-amber-800 whitespace-nowrap">
                            -{formatMoney(part.amount)}
                          </td>
                        </tr>
                      ))}
                      <tr className="border-b border-border bg-amber-50/40 font-semibold text-amber-950">
                        <td className="py-2 pl-2">
                          รวมรายการหักทั้งสิ้น (
                          {bundleSlip.ownerAdvances.length + bundleSlip.partsItems.length} รายการ)
                        </td>
                        <td className="py-2 pr-2 text-right tabular-nums">
                          -{formatMoney(bundleSlip.totalDeduction)}
                        </td>
                      </tr>
                    </>
                  )}
                  <tr className="border-t-2 border-slate-900 bg-sky-50/70 font-semibold text-ink">
                    <td className="py-3 pl-2 text-sm sm:text-base">
                      รวมยอดค่าเช่ารถสุทธิที่จ่ายเจ้าของรถ (Net Pay)
                    </td>
                    <td className="py-3 pr-2 text-right text-lg font-bold tabular-nums sm:text-xl whitespace-nowrap">
                      {formatMoney(bundleSlip.netPay)} บาท
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-sm text-muted">
              จำนวนเงินตัวอักษร:{' '}
              <span className="font-medium text-ink">({bahtText(bundleSlip.netPay)})</span>
            </p>
            <p className="mt-1 text-xs text-muted">
              หมายเหตุ: ค่าแรงคนขับและ OT คนขับบริษัทจ่ายแยกผ่านระบบเงินเดือนโดยตรง (หักออกจากรวมสุทธิแล้ว)
            </p>
          </div>

          {showWorkDaysDetail ? (
            <div className="mt-4 rounded-md border border-border bg-slate-50/60 p-3 text-xs">
              <p className="font-semibold text-ink">สรุปวันที่ทำงานจริง ({monthLabel})</p>
              <ul className="mt-1.5 space-y-1 text-muted">
                {bundleSlip.rows.map(({ machine, workedDayNums }) => (
                  <li key={machine.asset.id} className="flex flex-wrap justify-between gap-x-3">
                    <span className="font-medium text-ink">{machine.asset.name}:</span>
                    <span className="tabular-nums">
                      วันที่ {formatDayRanges(workedDayNums)} ({formatMoney(machine.workedDays)} วัน)
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="mt-10 grid grid-cols-1 gap-6 text-center text-xs text-muted xs:grid-cols-2 xs:gap-4 sm:mt-12 sm:gap-8 print:grid-cols-2 print:gap-4">
            <div>
              <div className="mx-auto mb-2 h-10 w-full max-w-[11rem] border-b border-border print:w-36" />
              <p>ผู้จ่ายเงิน / ผู้มีอำนาจอนุมัติ</p>
              <p className="mt-1">วันที่ ...... / ...... / ............</p>
            </div>
            <div>
              <div className="mx-auto mb-2 h-10 w-full max-w-[11rem] border-b border-border print:w-36" />
              <p>ผู้รับเงิน (เจ้าของรถแม็คโคร)</p>
              <p className="mt-1">วันที่ ...... / ...... / ............</p>
            </div>
          </div>
        </article>
      ) : singleSlip ? (
        <article
          aria-label={`สลิปค่าเช่ารถแม็คโคร ${singleSlip.machine.asset.name}`}
          className="mx-auto max-w-[760px] rounded-lg border border-border bg-white p-6 text-ink shadow-sm sm:p-8 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none"
        >
          <header className="border-b-2 border-slate-900 pb-3.5 text-center">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-muted">
              <span aria-hidden className="inline-block h-2.5 w-1 rounded-full bg-gold" />
              GoldenMole · FlowAccount
            </p>
            <h3 className="mt-1 text-xl font-bold tracking-tight text-ink">
              ใบแจ้งค่าเช่ารถแม็คโคร / สลิปรถแม็คโคร
            </h3>
            <p className="text-xs font-medium tracking-wider text-muted">EXCAVATOR RENTAL SLIP</p>
            <p className="mt-1 text-sm text-muted">
              {singleSlip.periodLabel} · แผนกท่าทรายและรถขุด
            </p>
          </header>

          <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-2.5 rounded-md bg-slate-50 p-4 text-sm">
            <div>
              <dt className="text-xs text-muted">รถแม็คโคร / รุ่นเครื่องจักร</dt>
              <dd className="font-semibold text-ink">{singleSlip.machine.asset.name}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">คนขับประจำรถ</dt>
              <dd className="font-medium text-ink">{singleSlip.machine.driverName}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">รอบการตัดบัญชี</dt>
              <dd>{singleSlip.cycleLabel}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">สถานะการจ่าย</dt>
              <dd>
                {singleSlip.directPaid
                  ? 'ค่าเช่าจ่ายตรง'
                  : singleSlip.paid
                    ? 'จ่ายแล้ว'
                    : 'รอสรุปจ่าย'}
              </dd>
            </div>
          </dl>

          <div className="mt-5">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">
              1. รายการได้ (Earnings)
            </h4>
            <div className="mt-2 overflow-x-auto print:overflow-visible">
              <table className="w-full text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted">
                    <th className="py-2 font-medium">รายการ</th>
                    <th className="py-2 text-right font-medium">จำนวนวัน</th>
                    <th className="py-2 text-right font-medium">อัตรา/วัน (บาท)</th>
                    <th className="py-2 text-right font-medium">จำนวนเงิน (บาท)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-border">
                    <td className="py-2">1. ค่าเช่ารถแม็คโครรวมค่าคนขับ (รวมสุทธิ)</td>
                    <td className="py-2 text-right tabular-nums">
                      {formatMoney(singleSlip.workedDays)} วัน
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      {formatMoney(singleSlip.dailyGrossRate)}
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      {formatMoney(singleSlip.grossTotal)}
                    </td>
                  </tr>
                  <tr className="bg-slate-50 font-semibold">
                    <td className="py-2.5 pl-2" colSpan={3}>
                      รวมยอดก่อนหัก (Gross Total)
                    </td>
                    <td className="py-2.5 pr-2 text-right tabular-nums">
                      {formatMoney(singleSlip.grossTotal)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="mt-5">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">
              2. รายการหัก (Deductions)
            </h4>
            <table className="mt-2 w-full text-xs sm:text-sm">
              <tbody>
                <tr className="border-b border-border">
                  <td className="py-2">
                    1. หักค่าแรงคนขับ ({singleSlip.machine.driverName} ·{' '}
                    {formatMoney(singleSlip.workedDays)} วัน ×{' '}
                    {formatMoney(singleSlip.machine.driverRate)} บาท)
                  </td>
                  <td className="py-2 text-right tabular-nums text-rose-700 whitespace-nowrap">
                    {singleSlip.driverTotal > 0 ? `-${formatMoney(singleSlip.driverTotal)}` : '0'}
                  </td>
                </tr>
                {singleSlip.ownerAdvances.length === 0 ? (
                  <tr className="border-b border-border">
                    <td className="py-2">2. หักสำรองจ่ายให้เจ้าของรถ / อะไหล่</td>
                    <td className="py-2 text-right tabular-nums">0</td>
                  </tr>
                ) : (
                  singleSlip.ownerAdvances.map((adv, idx) => (
                    <tr key={adv.id} className="border-b border-border">
                      <td className="py-2">
                        {idx + 2}. หักสำรองจ่าย ({formatThaiShortDate(adv.workDate)}):{' '}
                        {adv.description}
                        {adv.note ? (
                          <span className="ml-1 text-xs text-muted">({adv.note})</span>
                        ) : null}
                      </td>
                      <td className="py-2 text-right tabular-nums text-amber-800 whitespace-nowrap">
                        -{formatMoney(adv.amount)}
                      </td>
                    </tr>
                  ))
                )}
                <tr className="border-t-2 border-slate-900 bg-sky-50/70 font-semibold text-ink">
                  <td className="py-3 pl-2 text-sm sm:text-base">
                    รวมค่าเช่ารถสุทธิที่ได้รับ (Net Pay)
                  </td>
                  <td className="py-3 pr-2 text-right text-lg font-bold tabular-nums sm:text-xl whitespace-nowrap">
                    {formatMoney(singleSlip.netPay)} บาท
                  </td>
                </tr>
              </tbody>
            </table>
            <p className="mt-2 text-sm text-muted">
              จำนวนเงินตัวอักษร:{' '}
              <span className="font-medium text-ink">({bahtText(singleSlip.netPay)})</span>
            </p>
            <p className="mt-1 text-xs text-muted">
              อัตราค่าเช่ารถสุทธิหลังหักคนขับ {formatMoney(singleSlip.dailyRentalRate)} บาท/วัน
              {singleSlip.driverOtAmount > 0
                ? ` · OT คนขับ ${formatMoney(singleSlip.driverOtAmount)} บาท (${formatMoney(singleSlip.driverOtHours)} ชม.) จ่ายแยกทางระบบเงินเดือน`
                : ''}
            </p>
          </div>

          {showWorkDaysDetail ? (
            <div className="mt-4 rounded-md border border-border bg-slate-50/60 p-3 text-xs">
              <span className="font-semibold text-ink">วันที่ทำงานจริง: </span>
              <span className="tabular-nums text-muted">
                วันที่ {formatDayRanges(singleSlip.workedDayNums)} (รวม{' '}
                {formatMoney(singleSlip.workedDays)} วัน)
              </span>
            </div>
          ) : null}

          <div className="mt-10 grid grid-cols-1 gap-6 text-center text-xs text-muted xs:grid-cols-2 xs:gap-4 sm:mt-12 sm:gap-8 print:grid-cols-2 print:gap-4">
            <div>
              <div className="mx-auto mb-2 h-10 w-full max-w-[11rem] border-b border-border print:w-36" />
              <p>ผู้จ่ายเงิน / ผู้มีอำนาจอนุมัติ</p>
              <p className="mt-1">วันที่ ...... / ...... / ............</p>
            </div>
            <div>
              <div className="mx-auto mb-2 h-10 w-full max-w-[11rem] border-b border-border print:w-36" />
              <p>ผู้รับเงิน ({singleSlip.machine.asset.name})</p>
              <p className="mt-1">วันที่ ...... / ...... / ............</p>
            </div>
          </div>
        </article>
      ) : null}
    </div>
  );
}
