import { FormEvent, ReactNode, useMemo, useState } from 'react';
import { Pencil } from 'lucide-react';
import {
  defaultTruckHourlyRate,
  formatTruckDailyNoteSummary,
  getFleetLogHalf,
  getFleetLogMonth,
  getTruckBillingCycle,
  getTruckTypeLabel,
  parseFleetLogMeta,
  resolveTruckDailyBillingMode,
  type TruckDailyBillingMode,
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
  inactiveTrucks?: FaFleetAsset[];
  logs: FaFleetLog[];
  busy: boolean;
  onToggleDaily: (input: {
    truck: FaFleetAsset;
    workDate: string;
    existing?: FaFleetLog;
    nextCost: number;
    workDays?: number;
    billingMode?: TruckDailyBillingMode;
    hours?: number;
    hourlyRate?: number;
    note?: string;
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
  onUpdateTruck?: (input: { truck: FaFleetAsset; name: string; dailyRate: number }) => Promise<void>;
  onToggleTruckInactive?: (input: { truck: FaFleetAsset; inactive: boolean }) => Promise<void>;
  onOpenSlip: (truckId: string) => void;
};

export default function TruckRentalPanel({
  monthKey,
  monthSelector,
  half,
  onHalfChange,
  trucks,
  inactiveTrucks = [],
  logs,
  busy,
  onToggleDaily,
  onTogglePaid,
  onAddTrip,
  onDeleteLog,
  onAddTruck,
  onUpdateTruck,
  onToggleTruckInactive,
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

  // Edit truck asset modal (rename, change daily rate, or mark inactive / restore)
  const [editingTruck, setEditingTruck] = useState<FaFleetAsset | null>(null);
  const [editTruckName, setEditTruckName] = useState('');
  const [editTruckRate, setEditTruckRate] = useState<number | ''>(3000);
  const [showInactiveTrucks, setShowInactiveTrucks] = useState(false);

  const canManageTruck = Boolean(onUpdateTruck || onToggleTruckInactive);

  const openEditTruck = (truck: FaFleetAsset) => {
    setEditingTruck(truck);
    setEditTruckName(truck.name);
    setEditTruckRate(truck.dailyRate);
  };

  const closeEditTruck = () => {
    setEditingTruck(null);
  };

  const submitEditTruck = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingTruck || !onUpdateTruck || !editTruckName.trim()) return;
    await onUpdateTruck({
      truck: editingTruck,
      name: editTruckName.trim(),
      dailyRate: Number(editTruckRate) || editingTruck.dailyRate,
    });
    closeEditTruck();
  };

  const handleToggleInactiveFromModal = async () => {
    if (!editingTruck || !onToggleTruckInactive) return;
    await onToggleTruckInactive({
      truck: editingTruck,
      inactive: !editingTruck.inactive,
    });
    closeEditTruck();
  };

  // Per-day modal state (full day / half day / hourly breakdown + note)
  const [dayEditor, setDayEditor] = useState<{
    truck: FaFleetAsset;
    workDate: string;
    existing?: FaFleetLog;
  } | null>(null);
  const [dayMode, setDayMode] = useState<TruckDailyBillingMode>('daily');
  const [dayHours, setDayHours] = useState<number | ''>(4);
  const [dayHourlyRate, setDayHourlyRate] = useState<number | ''>(375);
  const [dayNote, setDayNote] = useState('');

  const openDayEditor = (truck: FaFleetAsset, workDate: string, existing?: FaFleetLog) => {
    const existingMeta = existing ? parseFleetLogMeta(existing.driverName) : null;
    const truckMeta = existingMeta?.kind === 'truck_daily' ? existingMeta : null;
    const initialMode: TruckDailyBillingMode = existing
      ? resolveTruckDailyBillingMode(existing)
      : 'daily';
    const rawNote = (truckMeta?.note || '').trim();
    const cleanedNote = rawNote === 'จ่ายแล้ว' ? '' : rawNote;

    setDayEditor({ truck, workDate, existing });
    setDayMode(initialMode);
    setDayHours(truckMeta?.hours && truckMeta.hours > 0 ? truckMeta.hours : 4);
    setDayHourlyRate(
      truckMeta?.hourlyRate && truckMeta.hourlyRate > 0
        ? truckMeta.hourlyRate
        : defaultTruckHourlyRate(truck.dailyRate),
    );
    setDayNote(cleanedNote);
  };

  const closeDayEditor = () => {
    setDayEditor(null);
  };

  const handleSelectDayMode = (nextMode: TruckDailyBillingMode) => {
    setDayMode(nextMode);
    if (nextMode === 'hourly' && !dayNote.trim()) {
      setDayNote('รถเสีย');
    } else if (nextMode !== 'hourly' && dayNote.trim() === 'รถเสีย') {
      setDayNote('');
    }
  };

  const dayEditorPreviewCost = useMemo(() => {
    if (!dayEditor) return 0;
    const rate = Number(dayEditor.truck.dailyRate) || 0;
    if (dayMode === 'daily') return Math.round(rate * 100) / 100;
    if (dayMode === 'half_day') return Math.round((rate / 2) * 100) / 100;
    const h = Number(dayHours) || 0;
    const hr = Number(dayHourlyRate) || 0;
    return h > 0 && hr > 0 ? Math.round(h * hr * 100) / 100 : 0;
  }, [dayEditor, dayMode, dayHours, dayHourlyRate]);

  const submitDayEditor = async (e: FormEvent) => {
    e.preventDefault();
    if (!dayEditor || dayEditorPreviewCost <= 0) return;
    const workDays = dayMode === 'daily' ? 1 : dayMode === 'half_day' ? 0.5 : 0;
    await onToggleDaily({
      truck: dayEditor.truck,
      workDate: dayEditor.workDate,
      existing: dayEditor.existing,
      nextCost: dayEditorPreviewCost,
      workDays,
      billingMode: dayMode,
      ...(dayMode === 'hourly'
        ? {
            hours: Number(dayHours) || 0,
            hourlyRate: Number(dayHourlyRate) || 0,
          }
        : {}),
      note: dayNote.trim(),
    });
    closeDayEditor();
  };

  const clearDayFromEditor = async () => {
    if (!dayEditor?.existing) return;
    await onToggleDaily({
      truck: dayEditor.truck,
      workDate: dayEditor.workDate,
      existing: dayEditor.existing,
      nextCost: 0,
    });
    closeDayEditor();
  };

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

  const monthDailyLogsByTruck = useMemo(() => {
    const map = new Map<string, FaFleetLog[]>();
    for (const log of logs) {
      if (getFleetLogMonth(log) !== monthKey) continue;
      const meta = parseFleetLogMeta(log.driverName);
      if (meta.kind !== 'truck_daily') continue;
      const list = map.get(log.assetId);
      if (list) list.push(log);
      else map.set(log.assetId, [log]);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.workDate.localeCompare(b.workDate) || a.id.localeCompare(b.id));
    }
    return map;
  }, [logs, monthKey]);

  const truckRows = useMemo(
    () =>
      trucks.map((truck, idx) => {
        const isMonthly = getTruckBillingCycle(truck) === 'monthly';
        const byDate = dailyLogsByTruckDate.get(truck.id);
        const periodLogs: FaFleetLog[] = [];
        let days = 0;
        let fullDays = 0;
        let halfDays = 0;
        let hourlyCount = 0;
        let hourlyHours = 0;
        let cost = 0;
        let paidCount = 0;
        for (const d of dayNums) {
          const log = byDate?.get(dateForDay(monthKey, d));
          if (!log) continue;
          periodLogs.push(log);
          const mode = resolveTruckDailyBillingMode(log);
          const m = parseFleetLogMeta(log.driverName);
          if (mode === 'hourly') {
            hourlyCount += 1;
            if (m.kind === 'truck_daily' && m.hours) hourlyHours += m.hours;
          } else if (mode === 'half_day') {
            halfDays += 1;
            days += Number(log.workDays) || 0.5;
          } else {
            fullDays += 1;
            days += Number(log.workDays) || 1;
          }
          cost += Number(log.totalCost) || 0;
          if (m.kind === 'truck_daily' && m.paid) paidCount += 1;
        }
        const statusNote = formatTruckDailyNoteSummary(periodLogs);
        const monthLogs = isMonthly ? monthDailyLogsByTruck.get(truck.id) || [] : periodLogs;
        let monthDays = 0;
        let monthCost = 0;
        let monthPaidCount = 0;
        if (isMonthly) {
          for (const log of monthLogs) {
            monthDays += Number(log.workDays) || 0;
            monthCost += Number(log.totalCost) || 0;
            const m = parseFleetLogMeta(log.driverName);
            if (m.kind === 'truck_daily' && m.paid) monthPaidCount += 1;
          }
        }
        const effectivePaidLogs = isMonthly ? monthLogs : periodLogs;
        const effectivePaid = isMonthly
          ? monthLogs.length > 0 && monthPaidCount === monthLogs.length
          : periodLogs.length > 0 && paidCount === periodLogs.length;
        return {
          index: idx + 1,
          truck,
          isMonthly,
          truckType: getTruckTypeLabel(truck),
          byDate,
          periodLogs: effectivePaidLogs,
          paid: effectivePaid,
          days: Math.round(days * 100) / 100,
          fullDays,
          halfDays,
          hourlyCount,
          hourlyHours: Math.round(hourlyHours * 100) / 100,
          cost: Math.round(cost * 100) / 100,
          monthDays: Math.round(monthDays * 100) / 100,
          monthCost: Math.round(monthCost * 100) / 100,
          statusNote,
        };
      }),
    [trucks, dailyLogsByTruckDate, monthDailyLogsByTruck, dayNums, monthKey],
  );

  const dailyTotals = useMemo(() => {
    const perDay: Record<number, number> = {};
    for (const d of dayNums) perDay[d] = 0;
    let totalDays = 0;
    let totalFullDays = 0;
    let totalHalfDays = 0;
    let totalHourlyHours = 0;
    let totalCost = 0;
    let activeCount = 0;
    for (const r of truckRows) {
      if (r.days > 0 || r.hourlyHours > 0 || r.cost > 0) activeCount += 1;
      totalDays += r.days;
      totalFullDays += r.fullDays;
      totalHalfDays += r.halfDays;
      totalHourlyHours += r.hourlyHours;
      totalCost += r.cost;
      for (const d of dayNums) {
        const log = r.byDate?.get(dateForDay(monthKey, d));
        perDay[d] += Number(log?.totalCost) || 0;
      }
    }
    return {
      perDay,
      totalDays: Math.round(totalDays * 100) / 100,
      totalFullDays,
      totalHalfDays,
      totalHourlyHours: Math.round(totalHourlyHours * 100) / 100,
      totalCost: Math.round(totalCost * 100) / 100,
      activeCount,
    };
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
            <p className="text-xs text-muted">
              คลิกช่องวันที่เพื่อบันทึกเต็มวัน / ครึ่งวัน / รายชั่วโมง (กรณีรถเสีย) พร้อมใส่หมายเหตุ
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-3">
            <p className="text-xs text-muted">รถที่มีวันวิ่งในงวดนี้</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-ink">
              {dailyTotals.activeCount} / {trucks.length} คัน
            </p>
            {dailyTotals.totalHalfDays > 0 || dailyTotals.totalHourlyHours > 0 ? (
              <p className="mt-0.5 text-[11px] tabular-nums text-muted">
                เต็มวัน {dailyTotals.totalFullDays}
                {dailyTotals.totalHalfDays > 0 ? ` · ครึ่งวัน ${dailyTotals.totalHalfDays}` : ''}
                {dailyTotals.totalHourlyHours > 0
                  ? ` · รายชม. ${formatMoney(dailyTotals.totalHourlyHours)} ชม.`
                  : ''}
              </p>
            ) : null}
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
                <th className="bg-amber-100 px-2 py-2 text-right font-medium whitespace-nowrap">วัน</th>
                <th className="bg-amber-100/70 px-2 py-2 text-right font-medium whitespace-nowrap">ครึ่งวัน</th>
                <th className="bg-emerald-50 px-2 py-2 text-right font-medium whitespace-nowrap">รวมสุทธิ</th>
                <th className="px-2 py-2 font-medium whitespace-nowrap">หมายเหตุ</th>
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
                    <span className="inline-flex items-center gap-1.5">
                      {canManageTruck ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => openEditTruck(row.truck)}
                          aria-label={`แก้ไขข้อมูลรถ ${row.truck.name}`}
                          title="คลิกเพื่อแก้ไขชื่อรถ ค่าเช่า หรือซ่อนรถที่หยุดวิ่งแล้ว"
                          className="group inline-flex items-center gap-1 rounded px-1 py-0.5 text-left font-medium text-ink transition-colors hover:bg-slate-100 hover:text-accent cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <span>{row.truck.name}</span>
                          <Pencil
                            size={11}
                            aria-hidden
                            className="shrink-0 text-slate-400 transition-colors group-hover:text-accent"
                          />
                        </button>
                      ) : (
                        <span>{row.truck.name}</span>
                      )}
                      {row.isMonthly ? (
                        <span className="rounded-full border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-800">
                          ทั้งเดือน
                        </span>
                      ) : null}
                      {row.truck.inactive ? (
                        <span className="rounded-full border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                          หยุดวิ่ง
                        </span>
                      ) : null}
                    </span>
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-muted">
                    {formatMoney(row.truck.dailyRate)}
                  </td>
                  {dayNums.map((d) => {
                    const workDate = dateForDay(monthKey, d);
                    const existing = row.byDate?.get(workDate);
                    const val = Number(existing?.totalCost) || 0;
                    const meta = existing ? parseFleetLogMeta(existing.driverName) : null;
                    const truckMeta = meta?.kind === 'truck_daily' ? meta : null;
                    const mode = existing ? resolveTruckDailyBillingMode(existing) : null;
                    const rawNote = (truckMeta?.note || '').trim();
                    const customNote = rawNote === 'จ่ายแล้ว' ? '' : rawNote;
                    const modeTooltip =
                      mode === 'hourly'
                        ? `รายชั่วโมง ${truckMeta?.hours ? `${formatMoney(truckMeta.hours)} ชม.` : ''}${truckMeta?.hourlyRate ? ` × ${formatMoney(truckMeta.hourlyRate)}` : ''} = ${formatMoney(val)} บาท`
                        : mode === 'half_day'
                          ? `ครึ่งวัน (${formatMoney(val)} บาท)`
                          : val > 0
                            ? `เต็มวัน (${formatMoney(val)} บาท)`
                            : 'ยังไม่บันทึก';

                    return (
                      <td key={d} className="px-0.5 py-1 text-center">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => openDayEditor(row.truck, workDate, existing)}
                          aria-label={`บันทึกค่าเช่า ${row.truck.name} วันที่ ${d}`}
                          className={`relative min-h-8 w-12 rounded border px-0.5 py-0.5 text-center tabular-nums transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                            val <= 0
                              ? 'border-transparent text-slate-300 hover:border-border hover:bg-slate-50'
                              : mode === 'hourly'
                                ? 'border-rose-300 bg-rose-50 font-medium text-rose-950 hover:bg-rose-100'
                                : mode === 'half_day'
                                  ? 'border-amber-300 bg-amber-50 font-medium text-amber-950 hover:bg-amber-100'
                                  : 'border-sky-300 bg-sky-50 font-medium text-ink hover:bg-sky-100'
                          }`}
                          title={`${row.truck.name} วันที่ ${d} · ${modeTooltip}${customNote ? ` · ${customNote}` : ''}`}
                        >
                          {val > 0 ? (
                            <span className="flex flex-col items-center leading-tight">
                              <span>{formatMoney(val)}</span>
                              {mode === 'half_day' ? (
                                <span className="text-[9px] font-medium text-amber-700">ครึ่งวัน</span>
                              ) : mode === 'hourly' ? (
                                <span className="text-[9px] font-medium text-rose-700">
                                  {truckMeta?.hours ? `${formatMoney(truckMeta.hours)} ชม.` : 'รายชม.'}
                                </span>
                              ) : null}
                            </span>
                          ) : (
                            '—'
                          )}
                          {customNote && val > 0 ? (
                            <span
                              aria-hidden
                              className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-amber-500"
                            />
                          ) : null}
                        </button>
                      </td>
                    );
                  })}
                  <td className="bg-amber-50 px-2 py-1.5 text-right tabular-nums font-medium whitespace-nowrap">
                    <div>{row.days > 0 ? formatMoney(row.days) : '—'}</div>
                    {row.hourlyHours > 0 ? (
                      <div className="text-[10px] font-medium text-rose-700">
                        +{formatMoney(row.hourlyHours)} ชม.
                      </div>
                    ) : null}
                  </td>
                  <td className="bg-amber-50/50 px-2 py-1.5 text-right tabular-nums font-medium text-amber-900 whitespace-nowrap">
                    {row.halfDays > 0 ? formatMoney(row.halfDays) : '—'}
                  </td>
                  <td className="bg-emerald-50/60 px-2 py-1.5 text-right tabular-nums font-semibold text-ink">
                    <div>{formatMoney(row.cost)}</div>
                    {row.isMonthly && row.monthCost > 0 ? (
                      <div className="text-[10px] font-medium text-sky-800">
                        ทั้งเดือน {formatMoney(row.monthCost)}
                      </div>
                    ) : null}
                  </td>
                  <td className="max-w-[220px] px-2 py-1.5 text-[11px] leading-snug text-muted">
                    {row.statusNote || '—'}
                  </td>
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
                <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap">
                  <div>{formatMoney(dailyTotals.totalDays)}</div>
                  {dailyTotals.totalHourlyHours > 0 ? (
                    <div className="text-[10px] font-medium text-rose-800">
                      +{formatMoney(dailyTotals.totalHourlyHours)} ชม.
                    </div>
                  ) : null}
                </td>
                <td className="px-2 py-2 text-right tabular-nums text-amber-950 whitespace-nowrap">
                  {dailyTotals.totalHalfDays > 0 ? formatMoney(dailyTotals.totalHalfDays) : '—'}
                </td>
                <td className="px-2 py-2 text-right tabular-nums">{formatMoney(dailyTotals.totalCost)}</td>
                <td colSpan={2} />
              </tr>
            </tbody>
          </table>
        </div>

        {inactiveTrucks.length > 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-3 py-2 text-xs print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-muted">
                รถที่หยุดวิ่ง / ซ่อนไว้ ({inactiveTrucks.length} คัน)
              </span>
              <button
                type="button"
                onClick={() => setShowInactiveTrucks((v) => !v)}
                className="font-medium text-accent hover:underline cursor-pointer"
              >
                {showInactiveTrucks ? 'ซ่อนรายการ' : 'ดู / เปิดใช้งานกลับ'}
              </button>
            </div>
            {showInactiveTrucks ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {inactiveTrucks.map((t) => (
                  <div
                    key={t.id}
                    className="inline-flex items-center gap-2 rounded-md border border-border bg-white px-2.5 py-1.5"
                  >
                    <span className="font-medium text-ink">{t.name}</span>
                    <span className="tabular-nums text-muted">
                      ({formatMoney(t.dailyRate)} บ./วัน)
                    </span>
                    {onUpdateTruck ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openEditTruck(t)}
                        className="font-medium text-muted hover:text-ink hover:underline cursor-pointer"
                      >
                        แก้ไข
                      </button>
                    ) : null}
                    {onToggleTruckInactive ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void onToggleTruckInactive({ truck: t, inactive: false })
                        }
                        className="font-medium text-accent hover:underline cursor-pointer"
                      >
                        เปิดใช้งาน
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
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

      {/* Daily Cell Editor Modal (Full Day / Half Day / Hourly Breakdown + Note) */}
      <Modal
        open={dayEditor !== null}
        title={
          dayEditor
            ? `บันทึกค่าเช่า · ${dayEditor.truck.name} (${formatThaiShortDate(dayEditor.workDate)})`
            : 'บันทึกค่าเช่ารถรายวัน'
        }
        onClose={closeDayEditor}
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div>
              {dayEditor?.existing ? (
                <Button
                  type="button"
                  variant="danger"
                  disabled={busy}
                  onClick={() => void clearDayFromEditor()}
                >
                  ล้างวัน / ไม่วิ่ง
                </Button>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="secondary" onClick={closeDayEditor}>
                ยกเลิก
              </Button>
              <Button
                type="submit"
                form="truck-day-editor-form"
                disabled={busy || dayEditorPreviewCost <= 0}
              >
                บันทึก
              </Button>
            </div>
          </div>
        }
      >
        {dayEditor ? (
          <form
            id="truck-day-editor-form"
            className="space-y-4"
            onSubmit={(e) => void submitDayEditor(e)}
          >
            <div>
              <p className="mb-1.5 text-xs font-medium text-muted">รูปแบบการคิดเงินวันนี้</p>
              <div
                role="group"
                aria-label="รูปแบบคิดค่าเช่ารถวันนี้"
                className="grid grid-cols-3 gap-2"
              >
                <button
                  type="button"
                  aria-pressed={dayMode === 'daily'}
                  onClick={() => handleSelectDayMode('daily')}
                  className={`rounded-DEFAULT border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                    dayMode === 'daily'
                      ? 'border-sky-600 bg-sky-50 text-sky-950 ring-1 ring-sky-600'
                      : 'border-border bg-white text-ink hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-semibold">เต็มวัน</div>
                  <div className="mt-0.5 text-[11px] tabular-nums text-muted">
                    1 วัน · {formatMoney(dayEditor.truck.dailyRate)} บ.
                  </div>
                </button>
                <button
                  type="button"
                  aria-pressed={dayMode === 'half_day'}
                  onClick={() => handleSelectDayMode('half_day')}
                  className={`rounded-DEFAULT border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                    dayMode === 'half_day'
                      ? 'border-amber-600 bg-amber-50 text-amber-950 ring-1 ring-amber-600'
                      : 'border-border bg-white text-ink hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-semibold">ครึ่งวัน</div>
                  <div className="mt-0.5 text-[11px] tabular-nums text-muted">
                    0.5 วัน · {formatMoney(Math.round((dayEditor.truck.dailyRate / 2) * 100) / 100)} บ.
                  </div>
                </button>
                <button
                  type="button"
                  aria-pressed={dayMode === 'hourly'}
                  onClick={() => handleSelectDayMode('hourly')}
                  className={`rounded-DEFAULT border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                    dayMode === 'hourly'
                      ? 'border-rose-600 bg-rose-50 text-rose-950 ring-1 ring-rose-600'
                      : 'border-border bg-white text-ink hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-semibold">รายชั่วโมง (รถเสีย)</div>
                  <div className="mt-0.5 text-[11px] text-muted">คิดตามชั่วโมงจริง</div>
                </button>
              </div>
            </div>

            {dayMode === 'hourly' ? (
              <div className="space-y-3 rounded-DEFAULT border border-rose-200 bg-rose-50/50 p-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field id="td-hours" label="จำนวนชั่วโมงที่วิ่งได้">
                    <MoneyInput
                      id="td-hours"
                      value={dayHours}
                      onValueChange={setDayHours}
                      min={0.5}
                      step={0.5}
                      required
                    />
                  </Field>
                  <Field
                    id="td-hourly-rate"
                    label="ค่าเช่าต่อชั่วโมง (บาท)"
                    hint={`ค่าเริ่มต้น = ${formatMoney(dayEditor.truck.dailyRate)} ÷ 8 ชม.`}
                  >
                    <MoneyInput
                      id="td-hourly-rate"
                      value={dayHourlyRate}
                      onValueChange={setDayHourlyRate}
                      min={1}
                      required
                    />
                  </Field>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-muted">เลือกด่วน:</span>
                  {[1, 2, 3, 4, 5, 6].map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setDayHours(h)}
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                        Number(dayHours) === h
                          ? 'border-rose-600 bg-rose-600 text-white'
                          : 'border-rose-200 bg-white text-rose-900 hover:bg-rose-100'
                      }`}
                    >
                      {h} ชม.
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <Field id="td-note" label="หมายเหตุ">
              <Input
                id="td-note"
                value={dayNote}
                onChange={(e) => setDayNote(e.target.value)}
                placeholder={
                  dayMode === 'hourly'
                    ? 'เช่น รถเสีย ยางแตก / ไฮดรอลิกพัง วิ่งได้ 3 ชม.'
                    : dayMode === 'half_day'
                      ? 'เช่น มาครึ่งวันเช้า / ครึ่งวันบ่าย'
                      : 'ระบุหมายเหตุเพิ่มเติม (ถ้ามี)'
                }
              />
            </Field>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted">ข้อความด่วน:</span>
              {(dayMode === 'hourly'
                ? ['รถเสีย', 'รถเสีย ยางแตก', 'รถเสีย ระบบไฮดรอลิก', 'รถเสีย คิดรายชั่วโมง']
                : dayMode === 'half_day'
                  ? ['มาครึ่งวันเช้า', 'มาครึ่งวันบ่าย', 'ฝนตกเลิกครึ่งวัน']
                  : ['วิ่งงานปกติ', 'รถเสียซ่อมแล้ววิ่งต่อ']
              ).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDayNote(preset)}
                  className="rounded-full border border-border bg-slate-50 px-2.5 py-0.5 text-[11px] text-slate-700 transition-colors hover:bg-slate-100 cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between rounded-DEFAULT border border-border bg-slate-50 px-3 py-2.5 text-sm">
              <span className="text-muted">ยอดค่าเช่าวันนี้</span>
              <span className="text-base font-bold tabular-nums text-ink">
                {formatMoney(dayEditorPreviewCost)} บาท
              </span>
            </div>
          </form>
        ) : null}
      </Modal>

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

      {/* Edit Truck Modal (Rename / Change Rate / Hide Inactive Truck) */}
      <Modal
        open={editingTruck !== null}
        title={editingTruck ? `แก้ไขข้อมูลรถ · ${editingTruck.name}` : 'แก้ไขข้อมูลรถบรรทุก'}
        onClose={closeEditTruck}
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div>
              {editingTruck && onToggleTruckInactive ? (
                editingTruck.inactive ? (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void handleToggleInactiveFromModal()}
                  >
                    เปิดใช้งานรถคันนี้อีกครั้ง
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="danger"
                    disabled={busy}
                    onClick={() => void handleToggleInactiveFromModal()}
                  >
                    หยุดวิ่ง / ซ่อนรถคันนี้
                  </Button>
                )
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="secondary" onClick={closeEditTruck}>
                ยกเลิก
              </Button>
              {onUpdateTruck ? (
                <Button
                  type="submit"
                  form="edit-truck-form"
                  disabled={busy || !editTruckName.trim()}
                >
                  บันทึกการแก้ไข
                </Button>
              ) : null}
            </div>
          </div>
        }
      >
        {editingTruck ? (
          <form
            id="edit-truck-form"
            className="space-y-4"
            onSubmit={(e) => void submitEditTruck(e)}
          >
            <Field id="et-name" label="ชื่อรถบรรทุก">
              <Input
                id="et-name"
                value={editTruckName}
                onChange={(e) => setEditTruckName(e.target.value)}
                required
                placeholder="เช่น รถหกล้อ พี่เอ"
              />
            </Field>
            <Field id="et-rate" label="ค่าเช่าต่อวัน (บาท)">
              <MoneyInput
                id="et-rate"
                value={editTruckRate}
                onValueChange={setEditTruckRate}
                required
              />
            </Field>
            {onToggleTruckInactive ? (
              <p className="rounded-DEFAULT border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-muted">
                {editingTruck.inactive
                  ? 'รถคันนี้ถูกซ่อนอยู่ในเดือนที่ไม่มีวันวิ่ง กด "เปิดใช้งานรถคันนี้อีกครั้ง" หากกลับมาวิ่งงาน'
                  : 'หากรถคันนี้ไม่มาวิ่งงานแล้ว กด "หยุดวิ่ง / ซ่อนรถคันนี้" เพื่อซ่อนออกจากเดือนที่ไม่มีวันวิ่ง โดยประวัติเดือนเก่าที่เคยวิ่งจะยังคงอยู่ครบและเปิดใช้งานกลับได้ทุกเมื่อ'}
              </p>
            ) : null}
          </form>
        ) : null}
      </Modal>
    </div>
  );
}
