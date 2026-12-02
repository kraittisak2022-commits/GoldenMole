import { FormEvent, ReactNode, useMemo, useState } from 'react';
import {
  getFleetLogHalf,
  getFleetLogMonth,
  getTruckTypeLabel,
  parseFleetLogMeta,
} from '../lib/fleetMeta';
import { defaultDateForMonth, formatMonthLabel, formatThaiShortDate } from '../lib/ledgerMonth';
import { dateForDay, daysForHalf, periodKey, type PayHalf } from '../lib/workSchedule';
import type { FaFleetAsset, FaFleetLog } from '../types';
import { formatMoney } from '../types';
import Button from './ui/Button';
import Card from './ui/Card';
import Field from './ui/Field';
import Input from './ui/Input';
import Modal from './ui/Modal';
import MoneyInput from './ui/MoneyInput';
import Select from './ui/Select';

type Props = {
  monthKey: string;
  monthSelector?: ReactNode;
  half: PayHalf;
  onHalfChange: (h: PayHalf) => void;
  trucks: FaFleetAsset[];
  logs: FaFleetLog[];
  busy: boolean;
  onToggleDaily: (input: {
    truck: FaFleetAsset;
    workDate: string;
    existing?: FaFleetLog;
    nextCost: number;
  }) => Promise<void>;
  onTogglePaid?: (input: {
    truck: FaFleetAsset;
    periodLogs: FaFleetLog[];
    paid: boolean;
  }) => Promise<void>;
  onAddTrip: (input: {
    id?: string;
    previousLog?: FaFleetLog;
    truck: FaFleetAsset;
    workDate: string;
    periodKey: string;
    driver: string;
    route: string;
    trips: number;
    ratePerTrip: number;
    advance: number;
    note: string;
  }) => Promise<void>;
  onDeleteLog: (id: string) => Promise<void>;
  onAddTruck: (input: { name: string; dailyRate: number }) => Promise<void>;
  onOpenSlip: (truckId: string) => void;
};

export default function TruckRentalPanel({
  monthKey,
  monthSelector,
  half,
  onHalfChange,
  trucks,
  logs,
  busy,
  onToggleDaily,
  onTogglePaid,
  onAddTrip,
  onDeleteLog,
  onAddTruck,
  onOpenSlip,
}: Props) {
  const [tripOpen, setTripOpen] = useState(false);
  const [editingTrip, setEditingTrip] = useState<FaFleetLog | null>(null);
  const [truckOpen, setTruckOpen] = useState(false);

  const [tripTruckId, setTripTruckId] = useState('');
  const [tripDate, setTripDate] = useState(() => defaultDateForMonth(monthKey));
  const [tripDriver, setTripDriver] = useState('');
  const [tripRoute, setTripRoute] = useState('');
  const [tripCount, setTripCount] = useState<number | ''>(1);
  const [tripRate, setTripRate] = useState<number | ''>(300);
  const [tripAdvance, setTripAdvance] = useState<number | ''>(0);
  const [tripNote, setTripNote] = useState('');

  const [newTruckName, setNewTruckName] = useState('');
  const [newTruckRate, setNewTruckRate] = useState<number | ''>(3000);

  const dayNums = useMemo(() => daysForHalf(monthKey, half), [monthKey, half]);
  const pKey = useMemo(() => periodKey(monthKey, half), [monthKey, half]);

  const dailyLogsByTruckDate = useMemo(() => {
    const map = new Map<string, Map<string, FaFleetLog>>();
    for (const log of logs) {
      if (getFleetLogMonth(log) !== monthKey || getFleetLogHalf(log) !== half) continue;
      const meta = parseFleetLogMeta(log.driverName);
      if (meta.kind !== 'truck_daily') continue;
      const byDate = map.get(log.assetId) || new Map<string, FaFleetLog>();
      byDate.set(log.workDate, log);
      map.set(log.assetId, byDate);
    }
    return map;
  }, [logs, monthKey, half]);

  const tripLogs = useMemo(
    () =>
      logs
        .filter((log) => {
          if (getFleetLogMonth(log) !== monthKey || getFleetLogHalf(log) !== half) return false;
          return parseFleetLogMeta(log.driverName).kind === 'truck_trip';
        })
        .sort((a, b) => a.workDate.localeCompare(b.workDate) || a.id.localeCompare(b.id)),
    [logs, monthKey, half],
  );

  const truckRows = useMemo(
    () =>
      trucks.map((truck, idx) => {
        const byDate = dailyLogsByTruckDate.get(truck.id);
        const periodLogs: FaFleetLog[] = [];
        let days = 0;
        let cost = 0;
        let statusNote = '';
        let paidCount = 0;
        for (const d of dayNums) {
          const log = byDate?.get(dateForDay(monthKey, d));
          if (!log) continue;
          periodLogs.push(log);
          days += Number(log.workDays) || 0;
          cost += Number(log.totalCost) || 0;
          const m = parseFleetLogMeta(log.driverName);
          if (m.kind === 'truck_daily') {
            if (m.paid) paidCount += 1;
            if (m.note) statusNote = m.note;
          }
        }
        return {
          index: idx + 1,
          truck,
          truckType: getTruckTypeLabel(truck),
          byDate,
          periodLogs,
          paid: periodLogs.length > 0 && paidCount === periodLogs.length,
          days: Math.round(days * 100) / 100,
          cost,
          statusNote,
        };
      }),
    [trucks, dailyLogsByTruckDate, dayNums, monthKey],
  );

  const dailyTotals = useMemo(() => {
    const perDay: Record<number, number> = {};
    for (const d of dayNums) perDay[d] = 0;
    let totalDays = 0;
    let totalCost = 0;
    let activeCount = 0;
    for (const r of truckRows) {
      if (r.days > 0) activeCount += 1;
      totalDays += r.days;
      totalCost += r.cost;
      for (const d of dayNums) {
        const log = r.byDate?.get(dateForDay(monthKey, d));
        perDay[d] += Number(log?.totalCost) || 0;
      }
    }
    return { perDay, totalDays: Math.round(totalDays * 100) / 100, totalCost, activeCount };
  }, [truckRows, dayNums, monthKey]);

  const tripTotals = useMemo(() => {
    let trips = 0;
    let cost = 0;
    let advance = 0;
    const uniqueTrucks = new Set<string>();
    for (const log of tripLogs) {
      const m = parseFleetLogMeta(log.driverName);
      uniqueTrucks.add(log.assetId);
      trips += Number(log.workDays) || 0;
      cost += Number(log.totalCost) || 0;
      if (m.kind === 'truck_trip') advance += m.advance;
    }
    return { trips, truckCount: uniqueTrucks.size, cost, advance, net: cost - advance };
  }, [tripLogs]);

  const monthTruckTotals = useMemo(() => {
    let dailyCost = 0;
    let tripCost = 0;
    for (const log of logs) {
      if (getFleetLogMonth(log) !== monthKey) continue;
      const meta = parseFleetLogMeta(log.driverName);
      if (meta.kind === 'truck_daily') {
        dailyCost += Number(log.totalCost) || 0;
      } else if (meta.kind === 'truck_trip') {
        tripCost += Number(log.totalCost) || 0;
      }
    }
    return {
      dailyCost: Math.round(dailyCost * 100) / 100,
      tripCost: Math.round(tripCost * 100) / 100,
      total: Math.round((dailyCost + tripCost) * 100) / 100,
    };
  }, [logs, monthKey]);

  const openAddTrip = () => {
    setEditingTrip(null);
    setTripTruckId(trucks[0]?.id || '');
    setTripDate(defaultDateForMonth(monthKey));
    setTripDriver('');
    setTripRoute('');
    setTripCount(1);
    setTripRate(300);
    setTripAdvance(0);
    setTripNote('');
    setTripOpen(true);
  };

  const openEditTrip = (log: FaFleetLog) => {
    const meta = parseFleetLogMeta(log.driverName);
    const tripMeta = meta.kind === 'truck_trip' ? meta : null;
    setEditingTrip(log);
    setTripTruckId(log.assetId);
    setTripDate(log.workDate);
    setTripDriver(tripMeta?.driver || '');
    setTripRoute(tripMeta?.route || '');
    setTripCount(log.workDays || 1);
    setTripRate(log.dailyRateSnapshot);
    setTripAdvance(tripMeta?.advance || 0);
    setTripNote(tripMeta?.note || '');
    setTripOpen(true);
  };

  const closeTripModal = () => {
    setTripOpen(false);
    setEditingTrip(null);
  };

  const editingTripMeta = useMemo(() => {
    if (!editingTrip) return null;
    const meta = parseFleetLogMeta(editingTrip.driverName);
    return meta.kind === 'truck_trip' ? meta : null;
  }, [editingTrip]);

  const submitTrip = async (e: FormEvent) => {
    e.preventDefault();
    const targetTruckId = tripTruckId || trucks[0]?.id || editingTrip?.assetId || '';
    const truck =
      trucks.find((t) => t.id === targetTruckId) ??
      (editingTrip && targetTruckId === editingTrip.assetId
        ? {
            id: editingTrip.assetId,
            name: editingTrip.assetNameSnapshot,
            dailyRate: editingTrip.dailyRateSnapshot,
            inactive: false,
          }
        : undefined);
    if (!truck) return;
    await onAddTrip({
      ...(editingTrip ? { id: editingTrip.id, previousLog: editingTrip } : {}),
      truck,
      workDate: tripDate,
      periodKey: editingTripMeta?.periodKey || pKey,
      driver: tripDriver,
      route: tripRoute,
      trips: Number(tripCount) || 1,
      ratePerTrip: Number(tripRate) || 0,
      advance: Number(tripAdvance) || 0,
      note: tripNote,
    });
    closeTripModal();
    setTripDriver('');
    setTripRoute('');
    setTripCount(1);
    setTripAdvance(0);
    setTripNote('');
  };

  const submitTruck = async (e: FormEvent) => {
    e.preventDefault();
    if (!newTruckName.trim()) return;
    await onAddTruck({ name: newTruckName.trim(), dailyRate: Number(newTruckRate) || 3000 });
    setTruckOpen(false);
    setNewTruckName('');
  };

  return (
    <div className="space-y-6">
      <Card className="p-3 sm:px-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {monthSelector ? (
              <>
                {monthSelector}
                <span className="hidden h-6 w-px bg-border sm:inline-block" aria-hidden />
              </>
            ) : null}
            <div
              className="grid w-full grid-cols-2 gap-1 rounded-DEFAULT border border-border bg-slate-100/80 p-1 sm:inline-flex sm:w-auto sm:items-center"
              role="group"
              aria-label="เลือกงวด"
            >
              <button
                type="button"
                aria-pressed={half === '1-15'}
                onClick={() => onHalfChange('1-15')}
                className={`min-h-10 rounded-sm px-2.5 py-1.5 text-xs font-medium transition-colors sm:min-h-9 sm:px-3 sm:text-sm ${
                  half === '1-15'
                    ? 'bg-accent text-white shadow-sm'
                    : 'text-muted hover:text-ink'
                }`}
              >
                งวด 1 (วันที่ 1–15)
              </button>
              <button
                type="button"
                aria-pressed={half === '16-end'}
                onClick={() => onHalfChange('16-end')}
                className={`min-h-10 rounded-sm px-2.5 py-1.5 text-xs font-medium transition-colors sm:min-h-9 sm:px-3 sm:text-sm ${
                  half === '16-end'
                    ? 'bg-accent text-white shadow-sm'
                    : 'text-muted hover:text-ink'
                }`}
              >
                งวด 2 (วันที่ 16–สิ้นเดือน)
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="secondary" className="min-h-10" onClick={() => setTruckOpen(true)}>
              + เพิ่มรถบรรทุก
            </Button>
            <Button
              type="button"
              className="min-h-10"
              onClick={openAddTrip}
            >
              + เพิ่มงานรายเที่ยว
            </Button>
          </div>
        </div>
      </Card>

      {/* Section 1: Daily Truck Rental */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-ink">
              ตารางค่าเช่ารถบรรทุก (แบบเหมาวัน) · {formatMonthLabel(monthKey)} งวด {half === '1-15' ? '1–15' : '16–สิ้นเดือน'}
            </h3>
            <p className="text-xs text-muted">คลิกช่องวันที่เพื่อสลับบันทึก/ยกเลิกค่าเช่าตามเรทรถ</p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-3">
            <p className="text-xs text-muted">รถที่มีวันวิ่งในงวดนี้</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-ink">
              {dailyTotals.activeCount} / {trucks.length} คัน
            </p>
          </Card>
          <Card className="p-3">
            <p className="text-xs text-muted">รวมค่ารถทั้งเดือน</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-ink">
              {formatMoney(monthTruckTotals.total)} บาท
            </p>
            <p className="mt-0.5 text-[11px] tabular-nums text-muted">
              งวด 1 + 2 · เหมาวัน {formatMoney(monthTruckTotals.dailyCost)} + รายเที่ยว{' '}
              {formatMoney(monthTruckTotals.tripCost)}
            </p>
          </Card>
          <Card className="p-3">
            <p className="text-xs text-muted">รวมค่าเช่าเหมาวัน</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-ink">
              {formatMoney(dailyTotals.totalCost)} บาท
            </p>
          </Card>
          <Card className="border-sky-200 bg-sky-50/60 p-3">
            <p className="text-xs font-medium text-sky-900">รวมงวดนี้ (เหมาวัน + รายเที่ยว)</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-ink">
              {formatMoney(dailyTotals.totalCost + tripTotals.cost)} บาท
            </p>
          </Card>
        </div>

        <div className="overflow-x-auto rounded-lg border border-border bg-white">
          <table className="min-w-full border-collapse text-left text-xs">
            <thead>
              <tr className="bg-slate-100 text-ink">
                <th className="px-2 py-2 text-center font-medium">#</th>
                <th className="px-2 py-2 text-center font-medium whitespace-nowrap">รับเงินแล้ว</th>
                <th className="px-2 py-2 font-medium whitespace-nowrap">ประเภทรถ</th>
                <th className="md:sticky md:left-0 md:z-10 bg-slate-100 px-2 py-2 font-medium whitespace-nowrap">ชื่อรถ</th>
                <th className="px-2 py-2 text-right font-medium whitespace-nowrap">ค่าเช่า/วัน</th>
                {dayNums.map((d) => (
                  <th key={d} className="min-w-12 px-1 py-2 text-center font-medium tabular-nums">
                    {d}
                  </th>
                ))}
                <th className="bg-amber-100 px-2 py-2 text-right font-medium">วัน</th>
                <th className="bg-emerald-50 px-2 py-2 text-right font-medium">รวมสุทธิ</th>
                <th className="px-2 py-2 font-medium">หมายเหตุ</th>
                <th className="px-2 py-2 text-center font-medium">สลิป</th>
              </tr>
            </thead>
            <tbody>
              {truckRows.map((row) => (
                <tr key={row.truck.id} className={row.index % 2 === 1 ? 'bg-white' : 'bg-slate-50/70'}>
                  <td className="px-2 py-1.5 text-center tabular-nums text-muted">{row.index}</td>
                  <td className="px-2 py-1.5 text-center">
                    <input
                      type="checkbox"
                      checked={row.paid}
                      disabled={busy || row.periodLogs.length === 0 || !onTogglePaid}
                      onChange={(e) =>
                        void onTogglePaid?.({
                          truck: row.truck,
                          periodLogs: row.periodLogs,
                          paid: e.target.checked,
                        })
                      }
                      aria-label={`รับเงินแล้ว ${row.truck.name}`}
                      className="h-4 w-4 cursor-pointer accent-accent disabled:cursor-not-allowed disabled:opacity-40"
                    />
                  </td>
                  <td className="px-2 py-1.5 whitespace-nowrap text-muted">{row.truckType}</td>
                  <td className="md:sticky md:left-0 md:z-10 bg-inherit px-2 py-1.5 font-medium text-ink whitespace-nowrap">
                    {row.truck.name}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-muted">
                    {formatMoney(row.truck.dailyRate)}
                  </td>
                  {dayNums.map((d) => {
                    const workDate = dateForDay(monthKey, d);
                    const existing = row.byDate?.get(workDate);
                    const val = Number(existing?.totalCost) || 0;
                    return (
                      <td key={d} className="px-0.5 py-1 text-center">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void onToggleDaily({
                              truck: row.truck,
                              workDate,
                              existing,
                              nextCost: val > 0 ? 0 : row.truck.dailyRate,
                            })
                          }
                          className={`min-h-8 w-12 rounded border px-0.5 text-center tabular-nums transition-colors ${
                            val > 0
                              ? 'border-sky-300 bg-sky-50 font-medium text-ink hover:bg-sky-100'
                              : 'border-transparent text-slate-300 hover:border-border hover:bg-slate-50'
                          }`}
                          title={`คลิกเพื่อ${val > 0 ? 'ลบ' : 'บันทึก'} ${row.truck.name} วันที่ ${d}`}
                        >
                          {val > 0 ? formatMoney(val) : '—'}
                        </button>
                      </td>
                    );
                  })}
                  <td className="bg-amber-50 px-2 py-1.5 text-right tabular-nums font-medium">
                    {row.days || '—'}
                  </td>
                  <td className="bg-emerald-50/60 px-2 py-1.5 text-right tabular-nums font-semibold text-ink">
                    {formatMoney(row.cost)}
                  </td>
                  <td className="px-2 py-1.5 whitespace-nowrap text-muted">{row.statusNote || '—'}</td>
                  <td className="px-2 py-1.5 text-center whitespace-nowrap">
                    <button
                      type="button"
                      className="font-medium text-accent hover:underline"
                      onClick={() => onOpenSlip(row.truck.id)}
                    >
                      สลิป
                    </button>
                  </td>
                </tr>
              ))}
              <tr className="border-t-2 border-border bg-orange-100 font-semibold text-ink">
                <td className="md:sticky md:left-0 md:z-10 bg-orange-100 px-2 py-2" colSpan={5}>
                  รวมทั้งหมด
                </td>
                {dayNums.map((d) => (
                  <td key={d} className="px-0.5 py-2 text-center tabular-nums text-[11px]">
                    {dailyTotals.perDay[d] ? formatMoney(dailyTotals.perDay[d]) : '—'}
                  </td>
                ))}
                <td className="px-2 py-2 text-right tabular-nums">{formatMoney(dailyTotals.totalDays)}</td>
                <td className="px-2 py-2 text-right tabular-nums">{formatMoney(dailyTotals.totalCost)}</td>
                <td colSpan={2} />
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 2: Per-Trip Truck Wages */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-ink">
              ตารางบันทึกค่าจ้างรถบรรทุก (แบบจ้างรายเที่ยว) · งวด {half === '1-15' ? '1–15' : '16–สิ้นเดือน'}
            </h3>
            <p className="text-xs text-muted">
              {tripTotals.trips} เที่ยว · {tripTotals.truckCount} คัน · รวมสุทธิ {formatMoney(tripTotals.net)} บาท
            </p>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-border bg-white">
          <table className="min-w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-border bg-slate-50 text-xs text-muted">
                <th className="px-3 py-2 font-medium">#</th>
                <th className="px-3 py-2 font-medium">วันที่</th>
                <th className="px-3 py-2 font-medium">ชื่อรถ</th>
                <th className="px-3 py-2 font-medium">ประเภทรถ</th>
                <th className="px-3 py-2 font-medium">คนขับ / ผู้รับจ้าง</th>
                <th className="px-3 py-2 font-medium">เส้นทาง / สถานที่ไป</th>
                <th className="px-3 py-2 text-right font-medium">จำนวนเที่ยว</th>
                <th className="px-3 py-2 text-right font-medium">ค่าจ้าง/เที่ยว</th>
                <th className="px-3 py-2 text-right font-medium">รวมค่าจ้าง</th>
                <th className="px-3 py-2 text-right font-medium">หักเบิก</th>
                <th className="px-3 py-2 text-right font-medium">รวมจ่ายสุทธิ</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {tripLogs.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-6 text-center text-muted">
                    ยังไม่มีรายการจ้างรายเที่ยวในงวดนี้
                  </td>
                </tr>
              ) : (
                tripLogs.map((log, idx) => {
                  const meta = parseFleetLogMeta(log.driverName);
                  const tripMeta = meta.kind === 'truck_trip' ? meta : null;
                  const net = log.totalCost - (tripMeta?.advance || 0);
                  return (
                    <tr key={log.id} className="border-b border-border">
                      <td className="px-3 py-2 tabular-nums text-muted">{idx + 1}</td>
                      <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                        {formatThaiShortDate(log.workDate)}
                      </td>
                      <td className="px-3 py-2 font-medium text-ink">{log.assetNameSnapshot}</td>
                      <td className="px-3 py-2 text-muted">{tripMeta?.truckType || 'รถหกล้อ'}</td>
                      <td className="px-3 py-2">{tripMeta?.driver || '—'}</td>
                      <td className="px-3 py-2">{tripMeta?.route || '—'}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatMoney(log.workDays)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatMoney(log.dailyRateSnapshot)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatMoney(log.totalCost)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-muted">
                        {tripMeta?.advance ? formatMoney(tripMeta.advance) : '0'}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold">{formatMoney(net)}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-3">
                          <button
                            type="button"
                            className="min-h-8 text-xs font-medium text-accent hover:underline disabled:opacity-50"
                            disabled={busy}
                            onClick={() => openEditTrip(log)}
                          >
                            แก้ไข
                          </button>
                          <button
                            type="button"
                            className="min-h-8 text-xs text-destructive hover:underline disabled:opacity-50"
                            disabled={busy}
                            onClick={() => {
                              if (!window.confirm('ลบรายการเที่ยววิ่งนี้?')) return;
                              void onDeleteLog(log.id);
                            }}
                          >
                            ลบ
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
              {tripLogs.length > 0 ? (
                <tr className="bg-slate-50 font-semibold text-ink">
                  <td className="px-3 py-2.5" colSpan={6}>รวมทั้งหมด (รายเที่ยว)</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatMoney(tripTotals.trips)}</td>
                  <td className="px-3 py-2.5 text-right">—</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatMoney(tripTotals.cost)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatMoney(tripTotals.advance)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatMoney(tripTotals.net)}</td>
                  <td />
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Trip Modal */}
      <Modal
        open={tripOpen}
        title={
          editingTrip
            ? 'แก้ไขรายการค่าจ้างรถบรรทุก (รายเที่ยว)'
            : 'เพิ่มรายการค่าจ้างรถบรรทุก (รายเที่ยว)'
        }
        onClose={closeTripModal}
        footer={
          <>
            <Button variant="secondary" onClick={closeTripModal}>ยกเลิก</Button>
            <Button type="submit" form="truck-trip-form" disabled={busy}>บันทึก</Button>
          </>
        }
      >
        <form id="truck-trip-form" className="space-y-4" onSubmit={(e) => void submitTrip(e)}>
          <Field id="tt-truck" label="ชื่อรถบรรทุก">
            <Select id="tt-truck" value={tripTruckId} onChange={(e) => setTripTruckId(e.target.value)} required>
              {editingTrip && !trucks.some((t) => t.id === editingTrip.assetId) ? (
                <option value={editingTrip.assetId}>
                  {editingTrip.assetNameSnapshot} ({editingTripMeta?.truckType || 'รถหกล้อ'})
                </option>
              ) : null}
              {trucks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({getTruckTypeLabel(t)})
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="tt-date" label="วันที่วิ่งงาน">
              <Input id="tt-date" type="date" value={tripDate} onChange={(e) => setTripDate(e.target.value)} required />
            </Field>
            <Field id="tt-driver" label="คนขับ / ผู้รับจ้าง">
              <Input id="tt-driver" value={tripDriver} onChange={(e) => setTripDriver(e.target.value)} required placeholder="เช่น พี่ไมค์" />
            </Field>
          </div>
          <Field id="tt-route" label="เส้นทาง / สถานที่ไป">
            <Input id="tt-route" value={tripRoute} onChange={(e) => setTripRoute(e.target.value)} required placeholder="เช่น บ้านปลวก" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field id="tt-cnt" label="จำนวนเที่ยว">
              <MoneyInput id="tt-cnt" value={tripCount} onValueChange={setTripCount} required />
            </Field>
            <Field id="tt-rate" label="ค่าจ้าง/เที่ยว">
              <MoneyInput id="tt-rate" value={tripRate} onValueChange={setTripRate} required />
            </Field>
            <Field id="tt-adv" label="หักเบิกล่วงหน้า">
              <MoneyInput id="tt-adv" value={tripAdvance} onValueChange={setTripAdvance} />
            </Field>
          </div>
          <Field id="tt-note" label="หมายเหตุ">
            <Input id="tt-note" value={tripNote} onChange={(e) => setTripNote(e.target.value)} />
          </Field>
          <p className="text-xs text-muted">
            บันทึกเข้างวด: {formatMonthLabel(monthKey)} ({half === '1-15' ? '1–15' : '16–สิ้นเดือน'}) · รวมสุทธิ{' '}
            <strong className="tabular-nums text-ink">
              {formatMoney((Number(tripCount) || 0) * (Number(tripRate) || 0) - (Number(tripAdvance) || 0))}
            </strong>{' '}
            บาท
          </p>
        </form>
      </Modal>

      {/* Add Truck Modal */}
      <Modal
        open={truckOpen}
        title="เพิ่มรถบรรทุก"
        onClose={() => setTruckOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setTruckOpen(false)}>ยกเลิก</Button>
            <Button type="submit" form="add-truck-form" disabled={busy}>บันทึก</Button>
          </>
        }
      >
        <form id="add-truck-form" className="space-y-4" onSubmit={(e) => void submitTruck(e)}>
          <Field id="nt-name" label="ชื่อรถบรรทุก">
            <Input id="nt-name" value={newTruckName} onChange={(e) => setNewTruckName(e.target.value)} required placeholder="เช่น รถหกล้อ พี่เอ" />
          </Field>
          <Field id="nt-rate" label="ค่าเช่าต่อวัน (บาท)">
            <MoneyInput id="nt-rate" value={newTruckRate} onValueChange={setNewTruckRate} required />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
