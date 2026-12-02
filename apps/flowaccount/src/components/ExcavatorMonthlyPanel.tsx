import { Fragment, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { buildExcavatorMonthlySummary } from '../lib/excavatorSummary';
import { formatMonthLabel } from '../lib/ledgerMonth';
import { dateForDay, daysInMonth } from '../lib/workSchedule';
import type { FaEmployee, FaFleetAsset, FaFleetLog, FaWorkPeriodSummary } from '../types';
import { formatMoney } from '../types';
import Card from './ui/Card';

const TH_WEEKDAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'] as const;

type Props = {
  monthKey: string;
  excavators: FaFleetAsset[];
  logs: FaFleetLog[];
  employees?: FaEmployee[];
  periodSummaries?: FaWorkPeriodSummary[];
  busy: boolean;
  onToggleDay: (input: {
    asset: FaFleetAsset;
    workDate: string;
    driver: string;
    driverRate: number;
    existing?: FaFleetLog;
  }) => Promise<void>;
};

export default function ExcavatorMonthlyPanel({
  monthKey,
  excavators,
  logs,
  employees = [],
  periodSummaries = [],
  busy,
  onToggleDay,
}: Props) {
  const numDays = daysInMonth(monthKey) || 31;
  const days = useMemo(() => Array.from({ length: numDays }, (_, i) => i + 1), [numDays]);

  const { grid, machines: machineSummaries, totals } = useMemo(
    () =>
      buildExcavatorMonthlySummary({
        monthKey,
        excavators,
        fleetLogs: logs,
        employees,
        periodSummaries,
      }),
    [monthKey, excavators, logs, employees, periodSummaries],
  );

  const halfMonthMachines = useMemo(
    () => machineSummaries.filter((m) => m.billingCycle === 'half_month'),
    [machineSummaries],
  );

  const periodTotals = useMemo(() => {
    let p1Rental = 0;
    let p1Driver = 0;
    let p2Rental = 0;
    let p2Driver = 0;
    for (const m of machineSummaries) {
      p1Rental += m.p1.rentalTotal;
      p1Driver += m.p1.driverTotal;
      p2Rental += m.p2.rentalTotal;
      p2Driver += m.p2.driverTotal;
    }
    return {
      p1Rental: Math.round(p1Rental * 100) / 100,
      p1Driver: Math.round(p1Driver * 100) / 100,
      p2Rental: Math.round(p2Rental * 100) / 100,
      p2Driver: Math.round(p2Driver * 100) / 100,
    };
  }, [machineSummaries]);

  const weekdayLabel = (day: number): string => {
    const [y, m] = monthKey.split('-').map(Number);
    const dt = new Date(y, m - 1, day);
    return TH_WEEKDAYS[dt.getDay()] || '';
  };

  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-base font-semibold text-ink">
          ตารางค่าเช่ารถแม็คโคร (รายเดือน) · {formatMonthLabel(monthKey)}
        </h3>
        <p className="text-xs text-muted">
          บันทึกค่าเช่ารถขุดและค่าคนขับรายวันพร้อมดึง OT คนขับอัตโนมัติจากหน้าเงินเดือน (งวด 1–15 และ 16–สิ้นเดือน) — ในภาพรวมจะนับรวมค่าเช่ารถ + ค่าคนขับ + OT (ไม่นับซ้ำในค่าแรงคนงานรายวัน)
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="p-3">
          <p className="text-xs text-muted">จำนวนรถแม็คโคร</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-ink">{excavators.length} คัน</p>
        </Card>
        <Card className="border-sky-200 bg-sky-50/60 p-3">
          <p className="text-xs font-medium text-sky-900">รวมต้นทุนรถขุด (เข้าภาพรวม)</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-ink">
            {formatMoney(totals.overviewTotal)} บาท
          </p>
          <p className="mt-0.5 text-[11px] tabular-nums text-muted">
            ค่าเช่า {formatMoney(totals.rental)} + ค่าคนขับ {formatMoney(totals.driver)} + OT {formatMoney(totals.driverOtAmount)}
          </p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-muted">รวมค่าเช่ารถขุด</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-ink">{formatMoney(totals.rental)} บาท</p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-muted">รวมค่าคนขับรถขุด</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-ink">{formatMoney(totals.driver)} บาท</p>
        </Card>
        <Card className="border-amber-200 bg-amber-50/50 p-3">
          <p className="text-xs font-medium text-amber-900">OT คนขับรถ (จากเงินเดือน)</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-ink">
            {formatMoney(totals.driverOtAmount)} บาท
          </p>
          <p className="mt-0.5 text-[11px] tabular-nums text-muted">
            {totals.driverOtHours > 0
              ? `${formatMoney(totals.driverOtHours)} ชม. (งวด 1+2)`
              : 'รวมงวด 1–15 และ 16–สิ้นเดือน'}
          </p>
        </Card>
      </div>

      {/* Per-machine Summary Table */}
      <Card className="overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div>
            <h4 className="text-sm font-semibold text-ink">สรุปค่าเช่ารถ ค่าคนขับ และ OT แยกตามคัน</h4>
            <p className="text-xs text-muted">
              คิดจาก รวมสุทธิ − ค่าคนขับ = ค่าเช่ารถ (ยอดจ่ายเจ้าของรถหลังหักค่าแรงคนขับที่บริษัทจ่ายให้ก่อน) · ยอด OT ดึงอัตโนมัติจากหน้าเงินเดือนคนงาน
            </p>
          </div>
          <Link
            to={`/payroll?month=${encodeURIComponent(monthKey)}`}
            className="text-xs font-medium text-accent hover:underline"
          >
            จัดการ OT หน้าเงินเดือน →
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-border bg-slate-50 text-xs text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">รหัส / รุ่นเครื่องจักร</th>
                <th className="px-3 py-2 font-medium">คนขับประจำรถ</th>
                <th className="px-3 py-2 text-right font-medium">รวมสุทธิ/วัน</th>
                <th className="px-3 py-2 text-right font-medium">ค่าคนขับ/วัน</th>
                <th className="px-3 py-2 text-right font-medium">วันทำงาน</th>
                <th className="px-3 py-2 text-right font-medium">รวมสุทธิ</th>
                <th className="px-3 py-2 text-right font-medium">หัก ค่าคนขับ</th>
                <th className="bg-indigo-50/40 px-3 py-2 text-right font-medium text-indigo-950">
                  ค่าเช่ารถ
                </th>
                <th className="px-3 py-2 text-right font-medium">OT งวด 1</th>
                <th className="px-3 py-2 text-right font-medium">OT งวด 2</th>
                <th className="px-3 py-2 text-right font-medium">รวม OT คนขับ</th>
              </tr>
            </thead>
            <tbody>
              {machineSummaries.map((m) => {
                const dailyGrossRate = m.asset.dailyRate + m.driverRate;
                const ownerRental = Math.round((m.grossTotal - m.driverTotal) * 100) / 100;
                return (
                  <tr key={m.asset.id} className="border-b border-border">
                    <td className="px-3 py-2 font-medium text-ink">
                      <div>{m.asset.name}</div>
                      {m.billingCycle === 'half_month' ? (
                        <span className="mt-0.5 inline-block rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-800">
                          ตัดรอบ งวด 1–15 และ 16–สิ้นเดือน
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 text-muted">{m.driverName}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatMoney(dailyGrossRate)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-muted">
                      {formatMoney(m.driverRate)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums font-medium">
                      {m.workedDays} วัน
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums font-medium text-ink">
                      {formatMoney(m.grossTotal)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-rose-700">
                      {m.driverTotal > 0 ? `-${formatMoney(m.driverTotal)}` : '0'}
                    </td>
                    <td className="bg-indigo-50/40 px-3 py-2 text-right tabular-nums font-semibold text-indigo-950">
                      {formatMoney(ownerRental)}
                    </td>
                    <OtAmountCell amount={m.driverOtP1Amount} hours={m.driverOtP1Hours} />
                    <OtAmountCell amount={m.driverOtP2Amount} hours={m.driverOtP2Hours} />
                    <OtAmountCell amount={m.driverOtAmount} hours={m.driverOtHours} emphasize />
                  </tr>
                );
              })}
              <tr className="bg-slate-50 font-semibold text-ink">
                <td className="px-3 py-2.5" colSpan={4}>
                  รวมทั้งสิ้น ({excavators.length} คัน)
                </td>
                <td className="px-3 py-2.5 text-right font-normal text-muted">—</td>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  {formatMoney(totals.gross)}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums text-rose-700">
                  {totals.driver > 0 ? `-${formatMoney(totals.driver)}` : '0'}
                </td>
                <td className="bg-indigo-50/60 px-3 py-2.5 text-right tabular-nums text-indigo-950">
                  {formatMoney(Math.round((totals.gross - totals.driver) * 100) / 100)}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  {formatMoney(totals.driverOtP1Amount)}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  {formatMoney(totals.driverOtP2Amount)}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  <div>{formatMoney(totals.driverOtAmount)}</div>
                  {totals.driverOtHours > 0 ? (
                    <div className="text-[11px] font-normal text-muted">
                      {formatMoney(totals.driverOtHours)} ชม.
                    </div>
                  ) : null}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      {/* Half-Month Cutoff Breakdown (e.g. พ่อหลวงพูล SDLG E6210H) */}
      {halfMonthMachines.length > 0 ? (
        <Card className="overflow-hidden border-indigo-200 p-0">
          <div className="border-b border-indigo-100 bg-indigo-50/50 px-4 py-3">
            <h4 className="text-sm font-semibold text-indigo-950">
              สรุปตัดรอบครึ่งเดือน (งวด 1–15 และ 16–สิ้นเดือน) · {formatMonthLabel(monthKey)}
            </h4>
            <p className="text-xs text-indigo-900/80">
              คิดจาก รวมสุทธิ − ค่าคนขับ = ค่าเช่ารถ (ยอดจ่ายเจ้าของรถหลังหักค่าแรงคนขับที่บริษัทจ่ายให้ก่อน) พร้อมส่งเข้าสมุดรายรับ-รายจ่ายแยกเป็น 2 งวดอัตโนมัติ
            </p>
          </div>
          <div className="divide-y divide-border">
            {halfMonthMachines.map((m) => {
              const dailyGrossRate = m.asset.dailyRate + m.driverRate;
              const p1OwnerRental = Math.round((m.p1.grossTotal - m.p1.driverTotal) * 100) / 100;
              const p2OwnerRental = Math.round((m.p2.grossTotal - m.p2.driverTotal) * 100) / 100;
              const monthOwnerRental = Math.round((m.grossTotal - m.driverTotal) * 100) / 100;
              return (
                <div key={m.asset.id} className="overflow-x-auto">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 px-4 py-2 text-xs">
                    <span className="font-semibold text-ink">
                      {m.asset.name}{' '}
                      <span className="font-normal text-muted">
                        (คนขับ: {m.driverName} · รวมสุทธิ {formatMoney(dailyGrossRate)}/วัน · หักค่าคนขับ{' '}
                        {formatMoney(m.driverRate)}/วัน · ค่าเช่ารถ {formatMoney(m.asset.dailyRate)}/วัน)
                      </span>
                    </span>
                    <span className="font-medium tabular-nums text-indigo-900">
                      ค่าเช่ารถทั้งเดือน {formatMoney(monthOwnerRental)} บาท{' '}
                      <span className="font-normal text-muted">
                        (รวมสุทธิ {formatMoney(m.grossTotal)} บาท)
                      </span>
                    </span>
                  </div>
                  <table
                    aria-label={`สรุปตัดรอบครึ่งเดือน ${m.asset.name}`}
                    className="min-w-full text-left text-xs sm:text-sm"
                  >
                    <thead className="border-b border-border bg-white text-xs text-muted">
                      <tr>
                        <th className="px-3 py-2 font-medium">รอบตัดบัญชี</th>
                        <th className="px-3 py-2 text-right font-medium">วันทำงาน</th>
                        <th className="px-3 py-2 text-right font-medium">รวมสุทธิ</th>
                        <th className="px-3 py-2 text-right font-medium">หัก ค่าคนขับ</th>
                        <th className="bg-indigo-50/40 px-3 py-2 text-right font-medium text-indigo-950">
                          ค่าเช่ารถ
                        </th>
                        <th className="px-3 py-2 text-right font-medium">OT คนขับ</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b border-border">
                        <td className="px-3 py-2 font-medium text-ink">
                          งวดที่ 1 (วันที่ 1–15 {formatMonthLabel(monthKey)})
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{m.p1.workedDays} วัน</td>
                        <td className="px-3 py-2 text-right tabular-nums font-medium text-ink">
                          {formatMoney(m.p1.grossTotal)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-rose-700">
                          {m.p1.driverTotal > 0 ? `-${formatMoney(m.p1.driverTotal)}` : '0'}
                        </td>
                        <td className="bg-indigo-50/40 px-3 py-2 text-right tabular-nums font-semibold text-indigo-950">
                          {formatMoney(p1OwnerRental)}
                        </td>
                        <OtAmountCell amount={m.p1.driverOtAmount} hours={m.p1.driverOtHours} />
                      </tr>
                      <tr className="border-b border-border">
                        <td className="px-3 py-2 font-medium text-ink">
                          งวดที่ 2 (วันที่ 16–{numDays} {formatMonthLabel(monthKey)})
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{m.p2.workedDays} วัน</td>
                        <td className="px-3 py-2 text-right tabular-nums font-medium text-ink">
                          {formatMoney(m.p2.grossTotal)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-rose-700">
                          {m.p2.driverTotal > 0 ? `-${formatMoney(m.p2.driverTotal)}` : '0'}
                        </td>
                        <td className="bg-indigo-50/40 px-3 py-2 text-right tabular-nums font-semibold text-indigo-950">
                          {formatMoney(p2OwnerRental)}
                        </td>
                        <OtAmountCell amount={m.p2.driverOtAmount} hours={m.p2.driverOtHours} />
                      </tr>
                      <tr className="bg-slate-50 font-semibold text-ink">
                        <td className="px-3 py-2">รวมทั้งเดือน</td>
                        <td className="px-3 py-2 text-right tabular-nums">{m.workedDays} วัน</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {formatMoney(m.grossTotal)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-rose-700">
                          {m.driverTotal > 0 ? `-${formatMoney(m.driverTotal)}` : '0'}
                        </td>
                        <td className="bg-indigo-50/60 px-3 py-2 text-right tabular-nums text-indigo-950">
                          {formatMoney(monthOwnerRental)}
                        </td>
                        <OtAmountCell amount={m.driverOtAmount} hours={m.driverOtHours} emphasize />
                      </tr>
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}

      {/* Daily Matrix 1..31 */}
      <div className="overflow-x-auto rounded-lg border border-border bg-white">
        <table className="min-w-full border-collapse text-left text-xs">
          <thead>
            <tr className="bg-slate-100 text-ink">
              <th className="md:sticky md:left-0 md:z-10 bg-slate-100 px-2 py-2 text-center font-medium" rowSpan={2}>
                วันที่
              </th>
              <th className="px-2 py-2 font-medium" rowSpan={2}>
                วัน
              </th>
              {machineSummaries.map((m) => (
                <th
                  key={m.asset.id}
                  colSpan={2}
                  className="border-l border-border px-2 py-1.5 text-center font-semibold"
                >
                  <div>{m.asset.name}</div>
                  <div className="text-[11px] font-normal text-muted">({m.driverName})</div>
                </th>
              ))}
              <th className="border-l border-border bg-sky-50 px-2 py-2 text-right font-medium" rowSpan={2}>
                รวมค่าเช่ารถ
              </th>
              <th className="px-2 py-2 text-right font-medium" rowSpan={2}>
                รวมค่าคนขับ
              </th>
              <th className="bg-slate-100 px-2 py-2 text-right font-medium" rowSpan={2}>
                รวม/วัน
              </th>
            </tr>
            <tr className="border-b border-border bg-slate-50 text-[11px] text-muted">
              {machineSummaries.map((m) => (
                <FragmentCells key={m.asset.id} />
              ))}
            </tr>
          </thead>
          <tbody>
            {days.map((d) => {
              const workDate = dateForDay(monthKey, d);
              let dayRent = 0;
              let dayDrv = 0;
              for (const m of machineSummaries) {
                const cell = grid.get(`${workDate}|${m.asset.id}`);
                if (cell) {
                  dayRent += cell.rental;
                  dayDrv += cell.driverWage;
                }
              }
              return (
                <Fragment key={d}>
                  <tr className={d % 2 === 1 ? 'bg-white' : 'bg-slate-50/50'}>
                    <td className="md:sticky md:left-0 md:z-10 bg-inherit px-2 py-1.5 text-center font-medium tabular-nums">
                      {d}
                    </td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-muted">{weekdayLabel(d)}</td>
                    {machineSummaries.map((m) => {
                      const cell = grid.get(`${workDate}|${m.asset.id}`);
                      const active = !!cell && cell.rental > 0;
                      return (
                        <DayMachineCells
                          key={m.asset.id}
                          rental={cell?.rental || 0}
                          driverWage={cell?.driverWage || 0}
                          active={active}
                          busy={busy}
                          onToggle={() =>
                            void onToggleDay({
                              asset: m.asset,
                              workDate,
                              driver: m.driverName,
                              driverRate: m.driverRate,
                              existing: cell?.log,
                            })
                          }
                        />
                      );
                    })}
                    <td className="border-l border-border bg-sky-50/40 px-2 py-1.5 text-right font-medium tabular-nums">
                      {dayRent ? formatMoney(dayRent) : '0'}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-muted">
                      {dayDrv ? formatMoney(dayDrv) : '0'}
                    </td>
                    <td className="px-2 py-1.5 text-right font-semibold tabular-nums">
                      {dayRent + dayDrv ? formatMoney(dayRent + dayDrv) : '0'}
                    </td>
                  </tr>
                  {d === 15 ? (
                    <tr className="border-y border-indigo-200 bg-indigo-50/60 font-medium text-indigo-950">
                      <td className="md:sticky md:left-0 md:z-10 bg-indigo-50/90 px-2 py-1.5" colSpan={2}>
                        รวมงวด 1 (1–15)
                      </td>
                      {machineSummaries.map((m) => (
                        <SummaryPairCells
                          key={m.asset.id}
                          a={formatMoney(m.p1.rentalTotal)}
                          b={formatMoney(m.p1.driverTotal)}
                        />
                      ))}
                      <td className="border-l border-border px-2 py-1.5 text-right tabular-nums">
                        {formatMoney(periodTotals.p1Rental)}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        {formatMoney(periodTotals.p1Driver)}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        {formatMoney(periodTotals.p1Rental + periodTotals.p1Driver)}
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
            <tr className="border-t border-indigo-200 bg-indigo-50/60 font-medium text-indigo-950">
              <td className="md:sticky md:left-0 md:z-10 bg-indigo-50/90 px-2 py-1.5" colSpan={2}>
                รวมงวด 2 (16–{numDays})
              </td>
              {machineSummaries.map((m) => (
                <SummaryPairCells
                  key={m.asset.id}
                  a={formatMoney(m.p2.rentalTotal)}
                  b={formatMoney(m.p2.driverTotal)}
                />
              ))}
              <td className="border-l border-border px-2 py-1.5 text-right tabular-nums">
                {formatMoney(periodTotals.p2Rental)}
              </td>
              <td className="px-2 py-1.5 text-right tabular-nums">
                {formatMoney(periodTotals.p2Driver)}
              </td>
              <td className="px-2 py-1.5 text-right tabular-nums">
                {formatMoney(periodTotals.p2Rental + periodTotals.p2Driver)}
              </td>
            </tr>
            <tr className="border-t-2 border-border bg-orange-100 font-semibold text-ink">
              <td className="md:sticky md:left-0 md:z-10 bg-orange-100 px-2 py-2" colSpan={2}>
                รวมค่าใช้จ่าย (บาท)
              </td>
              {machineSummaries.map((m) => (
                <SummaryPairCells key={m.asset.id} a={formatMoney(m.rentalTotal)} b={formatMoney(m.driverTotal)} />
              ))}
              <td className="border-l border-border px-2 py-2 text-right tabular-nums">{formatMoney(totals.rental)}</td>
              <td className="px-2 py-2 text-right tabular-nums">{formatMoney(totals.driver)}</td>
              <td className="px-2 py-2 text-right tabular-nums">{formatMoney(totals.rental + totals.driver)}</td>
            </tr>
            <tr className="bg-amber-50 font-medium text-ink">
              <td className="md:sticky md:left-0 md:z-10 bg-amber-50 px-2 py-2" colSpan={2}>
                รวมวันทำงาน (วัน)
              </td>
              {machineSummaries.map((m) => (
                <SummaryPairCells key={m.asset.id} a={`${m.workedDays}`} b={`${m.workedDays}`} />
              ))}
              <td className="border-l border-border px-2 py-2 text-right text-muted">—</td>
              <td className="px-2 py-2 text-right text-muted">—</td>
              <td className="px-2 py-2 text-right text-muted">—</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function OtAmountCell({
  amount,
  hours,
  emphasize = false,
}: {
  amount: number;
  hours: number;
  emphasize?: boolean;
}) {
  if (amount <= 0) {
    return (
      <td className="px-3 py-2 text-right tabular-nums text-muted">
        {emphasize ? '0' : '—'}
      </td>
    );
  }
  return (
    <td className="px-3 py-2 text-right tabular-nums">
      <div className={emphasize ? 'font-semibold text-ink' : 'text-ink'}>{formatMoney(amount)}</div>
      {hours > 0 ? <div className="text-[11px] text-muted">{formatMoney(hours)} ชม.</div> : null}
    </td>
  );
}

function FragmentCells() {
  return (
    <>
      <th className="border-l border-border px-1.5 py-1 text-right font-medium">ค่าเช่ารถ</th>
      <th className="px-1.5 py-1 text-right font-medium">ค่าคนขับ</th>
    </>
  );
}

function DayMachineCells({
  rental,
  driverWage,
  active,
  busy,
  onToggle,
}: {
  rental: number;
  driverWage: number;
  active: boolean;
  busy: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <td className="border-l border-border px-1 py-1 text-right">
        <button
          type="button"
          disabled={busy}
          onClick={onToggle}
          className={`w-full rounded px-1 py-0.5 text-right tabular-nums transition-colors ${
            active
              ? 'bg-sky-50 font-medium text-ink hover:bg-sky-100'
              : 'text-slate-300 hover:bg-slate-100'
          }`}
        >
          {rental > 0 ? formatMoney(rental) : '0'}
        </button>
      </td>
      <td className="px-1.5 py-1 text-right tabular-nums text-muted">
        {driverWage > 0 ? formatMoney(driverWage) : '0'}
      </td>
    </>
  );
}

function SummaryPairCells({ a, b }: { a: string; b: string }) {
  return (
    <>
      <td className="border-l border-border px-1.5 py-2 text-right tabular-nums">{a}</td>
      <td className="px-1.5 py-2 text-right tabular-nums text-muted">{b}</td>
    </>
  );
}
