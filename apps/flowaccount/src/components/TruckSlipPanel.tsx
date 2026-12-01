import { useEffect, useMemo, useState } from 'react';
import { bahtText } from '../lib/bahtText';
import {
  getFleetLogHalf,
  getFleetLogMonth,
  getTruckTypeLabel,
  parseFleetLogMeta,
} from '../lib/fleetMeta';
import { formatMonthLabel } from '../lib/ledgerMonth';
import { daysForHalf, type PayHalf } from '../lib/workSchedule';
import type { FaFleetAsset, FaFleetLog } from '../types';
import { formatMoney } from '../types';
import Button from './ui/Button';
import Card from './ui/Card';
import Field from './ui/Field';
import Select from './ui/Select';

type Props = {
  monthKey: string;
  monthOptions: string[];
  onMonthChange: (m: string) => void;
  half: PayHalf;
  onHalfChange: (h: PayHalf) => void;
  trucks: FaFleetAsset[];
  logs: FaFleetLog[];
  initialTruckId?: string;
};

export default function TruckSlipPanel({
  monthKey,
  monthOptions,
  onMonthChange,
  half,
  onHalfChange,
  trucks,
  logs,
  initialTruckId = '',
}: Props) {
  const [truckId, setTruckId] = useState(initialTruckId);

  useEffect(() => {
    if (initialTruckId) setTruckId(initialTruckId);
  }, [initialTruckId]);

  useEffect(() => {
    if (!trucks.length) return;
    if (!trucks.some((t) => t.id === truckId)) {
      setTruckId(trucks[0].id);
    }
  }, [trucks, truckId]);

  const truck = useMemo(
    () => trucks.find((t) => t.id === truckId) || trucks[0] || null,
    [trucks, truckId],
  );
  const truckIndex = useMemo(
    () => (truck ? trucks.findIndex((t) => t.id === truck.id) + 1 : 0),
    [trucks, truck],
  );

  const dayNums = useMemo(() => daysForHalf(monthKey, half), [monthKey, half]);

  const slip = useMemo(() => {
    if (!truck) return null;
    const periodLogs = logs.filter(
      (l) =>
        l.assetId === truck.id &&
        getFleetLogMonth(l) === monthKey &&
        getFleetLogHalf(l) === half,
    );

    let dailyDays = 0;
    let dailyCost = 0;
    let paidFlag = false;
    let dailyNote = '';

    let tripCount = 0;
    let tripCost = 0;
    let tripAdvance = 0;
    const drivers = new Set<string>();
    const routes = new Set<string>();

    for (const log of periodLogs) {
      const meta = parseFleetLogMeta(log.driverName);
      if (meta.kind === 'truck_daily') {
        dailyDays += Number(log.workDays) || 0;
        dailyCost += Number(log.totalCost) || 0;
        if (meta.paid) paidFlag = true;
        if (meta.note) dailyNote = meta.note;
      } else if (meta.kind === 'truck_trip') {
        tripCount += Number(log.workDays) || 0;
        tripCost += Number(log.totalCost) || 0;
        tripAdvance += Number(meta.advance) || 0;
        if (meta.driver) drivers.add(meta.driver);
        if (meta.route) routes.add(meta.route);
      }
    }

    const totalEarnings = dailyCost + tripCost;
    const netPay = totalEarnings - tripAdvance;
    const avgTripRate = tripCount > 0 ? Math.round((tripCost / tripCount) * 100) / 100 : 0;

    let hireMode = 'เช่าเหมาวัน';
    if (dailyDays > 0 && tripCount > 0) hireMode = 'เช่าเหมาวัน + รายเที่ยว';
    else if (tripCount > 0) hireMode = 'จ้างรายเที่ยว';

    return {
      truckType: getTruckTypeLabel(truck),
      hireMode,
      dailyDays: Math.round(dailyDays * 100) / 100,
      dailyCost,
      tripCount,
      avgTripRate,
      tripCost,
      totalEarnings,
      deductions: tripAdvance,
      netPay,
      paid: paidFlag,
      driverText: drivers.size ? [...drivers].join(', ') : '—',
      routeText: routes.size ? [...routes].join(', ') : 'วิ่งงานภายในท่าทราย/ไซต์งาน',
      note: dailyNote || '—',
      periodLabel: `งวดวันที่ ${dayNums[0] ?? 1} – ${dayNums[dayNums.length - 1] ?? 15} ${formatMonthLabel(monthKey)}`,
    };
  }, [truck, logs, monthKey, half, dayNums]);

  return (
    <div className="space-y-4">
      <Card className="space-y-4 p-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-ink">สลิปรถบรรทุก (TRUCK RENTAL & WAGE SLIP)</h3>
            <p className="text-xs text-muted">คำนวณรวมค่าเช่าเหมาวันและค่าจ้างรายเที่ยวสดจากตารางรถบรรทุก (ไม่สร้างข้อมูลซ้ำ)</p>
          </div>
          <Button type="button" onClick={() => window.print()}>
            พิมพ์สลิป
          </Button>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field id="tslip-month" label="ประจำเดือน">
            <Select id="tslip-month" value={monthKey} onChange={(e) => onMonthChange(e.target.value)}>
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
          <Field id="tslip-half" label="งวดการจ่าย">
            <Select id="tslip-half" value={half} onChange={(e) => onHalfChange(e.target.value as PayHalf)}>
              <option value="1-15">งวดที่ 1 (วันที่ 1 – 15)</option>
              <option value="16-end">งวดที่ 2 (วันที่ 16 – สิ้นเดือน)</option>
            </Select>
          </Field>
          <Field id="tslip-truck" label="เลือกรถบรรทุก / ทะเบียน">
            <Select id="tslip-truck" value={truck?.id || ''} onChange={(e) => setTruckId(e.target.value)}>
              {trucks.map((t, idx) => (
                <option key={t.id} value={t.id}>
                  {idx + 1}. {t.name} ({getTruckTypeLabel(t)})
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Card>

      {!truck || !slip ? (
        <Card className="p-6 text-sm text-muted">ยังไม่มีข้อมูลรถบรรทุก</Card>
      ) : (
        <div className="mx-auto max-w-[760px] rounded-lg border border-border bg-white p-6 text-ink shadow-sm sm:p-8 print:max-w-none print:border-0 print:p-6 print:shadow-none">
          <header className="border-b-2 border-slate-900 pb-4 text-center">
            <p className="text-xs font-medium uppercase tracking-widest text-muted">GoldenMole · FlowAccount</p>
            <h3 className="mt-1 text-xl font-semibold">ใบแจ้งค่าเช่าและค่าจ้างรถบรรทุก / สลิปรถดั๊ม</h3>
            <p className="text-xs text-muted">TRUCK RENTAL & WAGE SLIP</p>
            <p className="mt-1 text-sm text-muted">{slip.periodLabel} · แผนกท่าทรายและรถขุด</p>
          </header>

          <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-2.5 rounded-md bg-slate-50 p-4 text-sm">
            <div>
              <dt className="text-xs text-muted">รถบรรทุก / ทะเบียน</dt>
              <dd className="font-semibold text-ink">{truck.name}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">รหัส / ลำดับ</dt>
              <dd className="tabular-nums">{truckIndex}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">ประเภทรถ / ผู้รับจ้าง</dt>
              <dd>{slip.truckType} ({truck.name})</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">รูปแบบการจ้าง</dt>
              <dd>{slip.hireMode}</dd>
            </div>
          </dl>

          <div className="mt-6">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">รายการได้ (Earnings)</h4>
            <table className="mt-2 w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted">
                  <th className="py-2 font-medium">รายการ</th>
                  <th className="py-2 text-right font-medium">จำนวน / หน่วย</th>
                  <th className="py-2 text-right font-medium">อัตรา (บาท)</th>
                  <th className="py-2 text-right font-medium">จำนวนเงิน (บาท)</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-border">
                  <td className="py-2">1. ค่าเช่ารถบรรทุก (เหมาวัน)</td>
                  <td className="py-2 text-right tabular-nums">{formatMoney(slip.dailyDays)} วัน</td>
                  <td className="py-2 text-right tabular-nums">{formatMoney(truck.dailyRate)}</td>
                  <td className="py-2 text-right tabular-nums">{formatMoney(slip.dailyCost)}</td>
                </tr>
                <tr className="border-b border-border">
                  <td className="py-2">2. ค่าจ้างขนส่ง (รายเที่ยว)</td>
                  <td className="py-2 text-right tabular-nums">{formatMoney(slip.tripCount)} เที่ยว</td>
                  <td className="py-2 text-right tabular-nums">
                    {slip.avgTripRate > 0 ? formatMoney(slip.avgTripRate) : '—'}
                  </td>
                  <td className="py-2 text-right tabular-nums">{formatMoney(slip.tripCost)}</td>
                </tr>
                <tr className="border-b border-border">
                  <td className="py-2">3. ค่าทำงานล่วงเวลา / กะพิเศษ (OT)</td>
                  <td className="py-2 text-right">—</td>
                  <td className="py-2 text-right">—</td>
                  <td className="py-2 text-right tabular-nums">0</td>
                </tr>
                <tr className="border-b border-border">
                  <td className="py-2">4. เงินพิเศษ / เบี้ยช่วยงาน</td>
                  <td className="py-2 text-right">—</td>
                  <td className="py-2 text-right">—</td>
                  <td className="py-2 text-right tabular-nums">0</td>
                </tr>
                <tr className="bg-slate-50 font-semibold">
                  <td className="py-2.5 pl-2" colSpan={3}>รวมเงินได้ทั้งสิ้น (Total Earnings)</td>
                  <td className="py-2.5 pr-2 text-right tabular-nums">{formatMoney(slip.totalEarnings)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 rounded-md border border-border p-3 text-xs sm:grid-cols-4">
            <div>
              <p className="text-muted">จำนวนวันที่ทำงานจริง</p>
              <p className="mt-0.5 font-semibold tabular-nums">{formatMoney(slip.dailyDays)} วัน</p>
            </div>
            <div>
              <p className="text-muted">จำนวนเที่ยววิ่งขนส่ง</p>
              <p className="mt-0.5 font-semibold tabular-nums">{formatMoney(slip.tripCount)} เที่ยว</p>
            </div>
            <div>
              <p className="text-muted">คนขับ / ผู้รับจ้าง</p>
              <p className="mt-0.5 font-semibold">{slip.driverText}</p>
            </div>
            <div>
              <p className="text-muted">เส้นทาง / สถานที่ไป</p>
              <p className="mt-0.5 font-semibold">{slip.routeText}</p>
            </div>
          </div>

          <div className="mt-5">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">รายการหัก (Deductions)</h4>
            <table className="mt-2 w-full text-sm">
              <tbody>
                <tr className="border-b border-border">
                  <td className="py-2">1. หักเงินเบิกล่วงหน้า / ค่าใช้จ่ายค้างหัก</td>
                  <td className="py-2 text-right tabular-nums">{formatMoney(slip.deductions)}</td>
                </tr>
                <tr className="border-t-2 border-slate-900 bg-sky-50/70 font-semibold">
                  <td className="py-3 pl-2 text-base">รวมเงินสุทธิที่ได้รับ (Net Pay)</td>
                  <td className="py-3 pr-2 text-right text-xl tabular-nums">
                    {formatMoney(slip.netPay)} บาท
                  </td>
                </tr>
              </tbody>
            </table>
            <p className="mt-2 text-sm text-muted">
              จำนวนเงินตัวอักษร: <span className="font-medium text-ink">({bahtText(slip.netPay)})</span>
            </p>
            <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-muted">
              <span>
                สถานะการจ่ายเงิน:{' '}
                <strong className={slip.paid ? 'text-emerald-700' : 'text-amber-700'}>
                  {slip.netPay <= 0
                    ? 'ไม่มีรายการค้างจ่าย'
                    : slip.paid
                      ? 'จ่ายแล้ว'
                      : 'รอการจ่ายเงิน'}
                </strong>
              </span>
              <span>หมายเหตุ: {slip.note}</span>
            </div>
          </div>

          <div className="mt-14 grid grid-cols-2 gap-8 text-center text-xs text-muted">
            <div>
              <div className="mx-auto mb-2 h-10 w-44 border-b border-border" />
              <p>ผู้จ่ายเงิน / ผู้มีอำนาจอนุมัติ</p>
              <p className="mt-1">วันที่ ...... / ...... / ............</p>
            </div>
            <div>
              <div className="mx-auto mb-2 h-10 w-44 border-b border-border" />
              <p>ผู้รับเงิน ({truck.name})</p>
              <p className="mt-1">วันที่ ...... / ...... / ............</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
