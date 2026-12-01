import { useMemo } from 'react';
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
            <p className="text-xs text-muted">ยอด OT ดึงอัตโนมัติจากหน้าเงินเดือนคนงานตามชื่อคนขับประจำรถ</p>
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
                <th className="px-3 py-2 text-right font-medium">ค่าเช่า/วัน</th>
                <th className="px-3 py-2 text-right font-medium">ค่าคนขับ/วัน</th>
                <th className="px-3 py-2 text-right font-medium">วันทำงาน</th>
                <th className="px-3 py-2 text-right font-medium">รวมค่าเช่ารถ</th>
                <th className="px-3 py-2 text-right font-medium">รวมค่าคนขับ</th>
                <th className="px-3 py-2 text-right font-medium">OT งวด 1</th>
                <th className="px-3 py-2 text-right font-medium">OT งวด 2</th>
                <th className="px-3 py-2 text-right font-medium">รวม OT คนขับ</th>
                <th className="px-3 py-2 text-right font-medium">รวมทั้งหมด</th>
              </tr>
            </thead>
            <tbody>
              {machineSummaries.map((m) => (
                <tr key={m.asset.id} className="border-b border-border">
                  <td className="px-3 py-2 font-medium text-ink">{m.asset.name}</td>
                  <td className="px-3 py-2 text-muted">{m.driverName}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatMoney(m.asset.dailyRate)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-muted">{formatMoney(m.driverRate)}</td>
                  <td className="px-3 py-2 text-right tabular-nums font-medium">{m.workedDays} วัน</td>
                  <td className="px-3 py-2 text-right tabular-nums font-semibold text-ink">
                    {formatMoney(m.rentalTotal)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-ink">{formatMoney(m.driverTotal)}</td>
                  <OtAmountCell amount={m.driverOtP1Amount} hours={m.driverOtP1Hours} />
                  <OtAmountCell amount={m.driverOtP2Amount} hours={m.driverOtP2Hours} />
                  <OtAmountCell amount={m.driverOtAmount} hours={m.driverOtHours} emphasize />
                  <td className="px-3 py-2 text-right tabular-nums font-medium">{formatMoney(m.combinedTotal)}</td>
                </tr>
              ))}
              <tr className="bg-slate-50 font-semibold text-ink">
                <td className="px-3 py-2.5" colSpan={4}>
                  รวมทั้งสิ้น ({excavators.length} คัน)
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">{totals.days} วัน</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{formatMoney(totals.rental)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{formatMoney(totals.driver)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{formatMoney(totals.driverOtP1Amount)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{formatMoney(totals.driverOtP2Amount)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  <div>{formatMoney(totals.driverOtAmount)}</div>
                  {totals.driverOtHours > 0 ? (
                    <div className="text-[11px] font-normal text-muted">
                      {formatMoney(totals.driverOtHours)} ชม.
                    </div>
                  ) : null}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">{formatMoney(totals.combined)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      {/* Daily Matrix 1..31 */}
      <div className="overflow-x-auto rounded-lg border border-border bg-white">
        <table className="min-w-full border-collapse text-left text-xs">
          <thead>
            <tr className="bg-slate-100 text-ink">
              <th className="sticky left-0 z-10 bg-slate-100 px-2 py-2 text-center font-medium" rowSpan={2}>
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
                <tr key={d} className={d % 2 === 1 ? 'bg-white' : 'bg-slate-50/50'}>
                  <td className="sticky left-0 z-10 bg-inherit px-2 py-1.5 text-center font-medium tabular-nums">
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
              );
            })}
            <tr className="border-t-2 border-border bg-orange-100 font-semibold text-ink">
              <td className="sticky left-0 z-10 bg-orange-100 px-2 py-2" colSpan={2}>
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
              <td className="sticky left-0 z-10 bg-amber-50 px-2 py-2" colSpan={2}>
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
