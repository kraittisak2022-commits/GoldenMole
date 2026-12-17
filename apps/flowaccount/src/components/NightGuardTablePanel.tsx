import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Moon } from 'lucide-react';
import { formatMonthLabel } from '../lib/ledgerMonth';
import {
  buildFullPeriodNightDays,
  calcNightAmount,
  DEFAULT_NIGHT_RATE,
  isNightGuardOnlyEmployee,
  normalizePaymentMethod,
  summarizeNightDays,
  type DailyPeriodMeta,
  type DailyPeriodTotals,
} from '../lib/payrollMeta';
import { daysForHalf, daysInMonth, type PayHalf } from '../lib/workSchedule';
import type { FaEmployee, FaWorkPeriodSummary, PayrollPaymentMethod } from '../types';
import { formatMoney, PAYROLL_PAYMENT_METHOD_LABEL } from '../types';
import WorkDayCell from './WorkDayCell';
import Button from './ui/Button';
import Card from './ui/Card';
import Input from './ui/Input';
import Select from './ui/Select';

const CUSTOM_OPTION_VALUE = '__custom__';

export interface NightGuardRowData {
  emp: FaEmployee;
  summary?: FaWorkPeriodSummary;
  meta: DailyPeriodMeta;
  paymentMethod?: PayrollPaymentMethod | null;
  totals: DailyPeriodTotals;
}

const NIGHT_PAYMENT_OPTIONS: ReadonlyArray<{ value: '' | PayrollPaymentMethod; label: string }> = [
  { value: '', label: 'ไม่ระบุ' },
  { value: 'cash', label: PAYROLL_PAYMENT_METHOD_LABEL.cash },
  { value: 'transfer', label: PAYROLL_PAYMENT_METHOD_LABEL.transfer },
];

interface NightGuardTablePanelProps {
  monthKey: string;
  half: PayHalf;
  rows: NightGuardRowData[];
  busy: boolean;
  onUpdateNight: (
    emp: FaEmployee,
    patch: {
      nightCount: number;
      nightRate: number;
      nightAmount: number;
      nightDays?: Record<string, number>;
      nightListed?: boolean;
    },
  ) => Promise<void>;
  onSetNightDay?: (emp: FaEmployee, day: number, amount: number | null) => void;
  onUpdateNote?: (emp: FaEmployee, note: string) => Promise<void>;
  onUpdatePaymentMethod?: (emp: FaEmployee, next: PayrollPaymentMethod | null) => Promise<void>;
  onAddCustomNightGuard?: (input: {
    name: string;
    nightCount: number;
    nightRate: number;
    nightAmount: number;
    nightDays?: Record<string, number>;
  }) => Promise<void>;
  onTogglePaid?: (emp: FaEmployee, paid: boolean) => Promise<void>;
  onOpenSlip?: (empId: string) => void;
  onOpenFullTab?: () => void;
  defaultShowAll?: boolean;
}

function parseNumber(raw: string): number {
  return Number(String(raw).replace(/,/g, '').trim()) || 0;
}

function employeeOptionSuffix(emp: FaEmployee): string {
  if (emp.type === 'daily_driver') return ' (คนขับ)';
  if (emp.type === 'monthly') return ' (รายเดือน)';
  if (isNightGuardOnlyEmployee(emp)) return ' (คนนอนเฝ้าท่า)';
  return '';
}

function isInNightRoster(r: NightGuardRowData): boolean {
  return (
    r.meta.nightCount > 0 ||
    r.totals.nightAmount > 0 ||
    r.meta.nightListed === true ||
    isNightGuardOnlyEmployee(r.emp)
  );
}

export default function NightGuardTablePanel({
  monthKey,
  half,
  rows,
  busy,
  onUpdateNight,
  onSetNightDay,
  onUpdateNote,
  onUpdatePaymentMethod,
  onAddCustomNightGuard,
  onTogglePaid,
  onOpenSlip,
  onOpenFullTab,
  defaultShowAll = false,
}: NightGuardTablePanelProps) {
  const [addMode, setAddMode] = useState<'existing' | 'custom'>('existing');
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [customName, setCustomName] = useState('');
  const [addNights, setAddNights] = useState('1');
  const [addRate, setAddRate] = useState(String(DEFAULT_NIGHT_RATE));
  const [formError, setFormError] = useState('');
  const [showAll, setShowAll] = useState(defaultShowAll);

  const isDragFillingRef = useRef(false);
  const dayHeaderRefs = useRef<Map<number, HTMLTableCellElement>>(new Map());
  const hoveredDayRef = useRef<number | null>(null);
  const rowsByEmpIdRef = useRef<Map<string, NightGuardRowData>>(new Map());

  const dayNums = useMemo(() => daysForHalf(monthKey, half), [monthKey, half]);

  const rosterRows = useMemo(() => rows.filter(isInNightRoster), [rows]);

  const displayedRows = useMemo(
    () => (showAll ? rows : rosterRows),
    [showAll, rows, rosterRows],
  );

  const availableToAdd = useMemo(
    () => rows.filter((r) => !isInNightRoster(r)),
    [rows],
  );

  useEffect(() => {
    const map = new Map<string, NightGuardRowData>();
    for (const r of rows) map.set(r.emp.id, r);
    rowsByEmpIdRef.current = map;
  }, [rows]);

  const effectiveAddMode: 'existing' | 'custom' =
    addMode === 'custom' || (availableToAdd.length === 0 && Boolean(onAddCustomNightGuard))
      ? 'custom'
      : 'existing';

  const summary = useMemo(() => {
    const perDay: Record<number, number> = {};
    const perDayPeople: Record<number, number> = {};
    for (const d of dayNums) {
      perDay[d] = 0;
      perDayPeople[d] = 0;
    }
    let activePeople = 0;
    let nights = 0;
    let amount = 0;

    for (const r of displayedRows) {
      if (r.meta.nightCount > 0 || r.totals.nightAmount > 0) {
        activePeople += 1;
      }
      nights += r.totals.nightCount;
      amount += r.totals.nightAmount;
      const effectiveDays =
        r.meta.nightDays && Object.keys(r.meta.nightDays).length > 0
          ? r.meta.nightDays
          : dayNums.length > 0 && r.meta.nightCount === dayNums.length
            ? buildFullPeriodNightDays(dayNums, r.meta.nightRate || DEFAULT_NIGHT_RATE)
            : undefined;
      if (effectiveDays) {
        for (const d of dayNums) {
          const val = Number(effectiveDays[String(d)]) || 0;
          if (val > 0) {
            perDay[d] = Math.round((perDay[d] + val) * 100) / 100;
            perDayPeople[d] += 1;
          }
        }
      }
    }

    return {
      activePeople,
      nights: Math.round(nights * 100) / 100,
      amount: Math.round(amount * 100) / 100,
      perDay,
      perDayPeople,
    };
  }, [displayedRows, dayNums]);

  const periodLabel =
    half === '1-15'
      ? `งวด 1 (1–15 ${formatMonthLabel(monthKey)})`
      : `งวด 2 (16–${daysInMonth(monthKey)} ${formatMonthLabel(monthKey)})`;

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

  const commitNightDay = useCallback(
    (emp: FaEmployee, day: number, amount: number | null) => {
      if (onSetNightDay) {
        onSetNightDay(emp, day, amount);
        return;
      }
      const row = rowsByEmpIdRef.current.get(emp.id);
      const rate = row?.meta.nightRate || DEFAULT_NIGHT_RATE;
      const nextDays: Record<string, number> = { ...(row?.meta.nightDays || {}) };
      if (amount != null && amount > 0) {
        nextDays[String(day)] = Math.round(amount * 100) / 100;
      } else {
        delete nextDays[String(day)];
      }
      const normalized = Object.keys(nextDays).length > 0 ? nextDays : undefined;
      const totals = summarizeNightDays(normalized, rate);
      void onUpdateNight(emp, {
        nightCount: totals.nightCount,
        nightRate: rate,
        nightAmount: totals.nightAmount,
        nightDays: normalized ?? {},
        nightListed: true,
      });
    },
    [onSetNightDay, onUpdateNight],
  );

  const quickSetNightDay = useCallback(
    (emp: FaEmployee, day: number) => {
      const row = rowsByEmpIdRef.current.get(emp.id);
      const rate = row?.meta.nightRate || DEFAULT_NIGHT_RATE;
      if (rate <= 0) return;
      const existingVal = Number(row?.meta.nightDays?.[String(day)]) || 0;
      if (existingVal > 0) return;
      commitNightDay(emp, day, rate);
    },
    [commitNightDay],
  );

  const handleStartDragFill = useCallback(
    (emp: FaEmployee, day: number) => {
      isDragFillingRef.current = true;
      quickSetNightDay(emp, day);
    },
    [quickSetNightDay],
  );

  const handleDragEnterEmpty = useCallback(
    (emp: FaEmployee, day: number) => {
      if (!isDragFillingRef.current) return;
      quickSetNightDay(emp, day);
    },
    [quickSetNightDay],
  );

  const handleCommitDayValue = useCallback(
    (emp: FaEmployee, day: number, raw: string) => {
      const amount = parseNumber(raw);
      commitNightDay(emp, day, amount > 0 ? amount : null);
    },
    [commitNightDay],
  );

  const onSelectCandidate = (empId: string) => {
    if (empId === CUSTOM_OPTION_VALUE) {
      setAddMode('custom');
      setSelectedEmpId('');
      setFormError('');
      return;
    }
    setSelectedEmpId(empId);
    setFormError('');
    const candidate = availableToAdd.find((r) => r.emp.id === empId);
    if (candidate) {
      setAddRate(String(candidate.meta.nightRate || DEFAULT_NIGHT_RATE));
    }
  };

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    const nights = Math.max(0, parseNumber(addNights));
    const rate = parseNumber(addRate);
    if (rate <= 0) {
      setFormError('กรุณาระบุเรทต่อคืนมากกว่า 0');
      return;
    }

    const isFullPeriod = dayNums.length > 0 && nights === dayNums.length;
    const fullNightDays = isFullPeriod ? buildFullPeriodNightDays(dayNums, rate) : undefined;

    if (effectiveAddMode === 'custom') {
      if (!onAddCustomNightGuard) return;
      const trimmed = customName.trim();
      if (!trimmed) {
        setFormError('กรุณาระบุชื่อคนนอนเฝ้าท่า');
        return;
      }
      setFormError('');
      await onAddCustomNightGuard({
        name: trimmed,
        nightCount: nights,
        nightRate: rate,
        nightAmount: calcNightAmount(nights, rate),
        ...(fullNightDays ? { nightDays: fullNightDays } : {}),
      });
      setCustomName('');
      setAddNights('1');
      setAddRate(String(DEFAULT_NIGHT_RATE));
      setAddMode('existing');
      return;
    }

    const candidate = availableToAdd.find((r) => r.emp.id === selectedEmpId);
    if (!candidate) return;
    setFormError('');
    const amount = calcNightAmount(nights, rate);
    if (nights > 0) {
      await onUpdateNight(candidate.emp, {
        nightCount: nights,
        nightRate: rate,
        nightAmount: amount,
        ...(fullNightDays ? { nightDays: fullNightDays } : {}),
      });
    } else {
      await onUpdateNight(candidate.emp, {
        nightCount: 0,
        nightRate: rate,
        nightAmount: 0,
        nightListed: true,
      });
    }
    setSelectedEmpId('');
    setAddNights('1');
    setAddRate(String(DEFAULT_NIGHT_RATE));
  };

  const canSubmit =
    !busy && (effectiveAddMode === 'custom' ? customName.trim().length > 0 : Boolean(selectedEmpId));

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border bg-slate-50/70 px-4 py-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Moon size={16} className="text-accent" aria-hidden />
            ตารางคนนอนเฝ้าท่า · {periodLabel}
          </h3>
          <p className="mt-1 text-xs text-muted">
            คลิกหรือลากเมาส์ผ่านช่องวันที่เพื่อลงค่าคนนอนเฝ้าท่าได้ทันทีเหมือนตารางคนงานทั้งหมด · เลือกได้ทั้งคนงานรายวัน, คนขับ, พนักงานรายเดือน หรือพิมพ์เพิ่มชื่อคนอื่นได้โดยตรง (ไม่นับซ้ำ)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {rows.length > rosterRows.length || showAll ? (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className={`rounded-full border px-2.5 py-1 font-medium transition-colors ${
                showAll
                  ? 'border-accent bg-accent text-accent-foreground'
                  : 'border-border bg-surface text-ink hover:border-accent hover:text-accent'
              }`}
            >
              {showAll
                ? `เฉพาะคนนอนในตาราง (${rosterRows.length} คน)`
                : `แสดงทุกคนทั้งหมด (${rows.length} คน)`}
            </button>
          ) : null}
          <span className="rounded-full border border-border bg-surface px-2.5 py-1 font-medium tabular-nums text-ink">
            {summary.activePeople} คน
          </span>
          <span className="rounded-full border border-border bg-surface px-2.5 py-1 font-medium tabular-nums text-ink">
            {formatMoney(summary.nights)} คืน
          </span>
          <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 font-semibold tabular-nums text-sky-900">
            รวม {formatMoney(summary.amount)} บาท
          </span>
          {onOpenFullTab ? (
            <button
              type="button"
              onClick={onOpenFullTab}
              className="rounded-full border border-sky-200 bg-white px-2.5 py-1 font-medium text-accent hover:bg-sky-50"
            >
              เปิดแท็บคนนอน →
            </button>
          ) : null}
        </div>
      </div>

      {availableToAdd.length > 0 || onAddCustomNightGuard ? (
        <form
          onSubmit={(e) => void handleAdd(e)}
          className="border-b border-border bg-surface px-4 py-3 space-y-2"
          noValidate
        >
          <div className="grid gap-2 sm:grid-cols-[1fr_9.5rem_7.5rem_auto] sm:items-end">
            <div className="flex flex-col gap-1">
              {effectiveAddMode === 'custom' ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="night-add-custom-name" className="text-xs font-medium text-muted">
                      ชื่อคนนอนเฝ้าท่าคนใหม่
                    </label>
                    {availableToAdd.length > 0 ? (
                      <button
                        type="button"
                        disabled={busy}
                        className="text-xs font-medium text-accent hover:underline disabled:opacity-50"
                        onClick={() => {
                          setAddMode('existing');
                          setCustomName('');
                          setFormError('');
                        }}
                      >
                        เลือกจากรายชื่อเดิม
                      </button>
                    ) : null}
                  </div>
                  <Input
                    id="night-add-custom-name"
                    aria-label="ชื่อคนนอนเฝ้าท่าคนใหม่"
                    placeholder="พิมพ์ชื่อ เช่น ลุงสม / พี่เอก"
                    className="min-h-10 py-2"
                    value={customName}
                    disabled={busy}
                    onChange={(e) => {
                      setCustomName(e.target.value);
                      setFormError('');
                    }}
                  />
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="night-add-emp" className="text-xs font-medium text-muted">
                      เพิ่มคนเข้าตารางคนนอน
                    </label>
                    {onAddCustomNightGuard ? (
                      <button
                        type="button"
                        disabled={busy}
                        className="text-xs font-medium text-accent hover:underline disabled:opacity-50"
                        onClick={() => {
                          setAddMode('custom');
                          setSelectedEmpId('');
                          setFormError('');
                        }}
                      >
                        + พิมพ์ชื่อใหม่
                      </button>
                    ) : null}
                  </div>
                  <Select
                    id="night-add-emp"
                    aria-label="เลือกคนงานเพื่อเพิ่มในตารางคนนอน"
                    className="min-h-10 py-2"
                    value={selectedEmpId}
                    disabled={busy}
                    onChange={(e) => onSelectCandidate(e.target.value)}
                  >
                    <option value="">— เลือกรายชื่อคนงาน / พนักงาน —</option>
                    {availableToAdd.map(({ emp }) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name}
                        {employeeOptionSuffix(emp)}
                      </option>
                    ))}
                    {onAddCustomNightGuard ? (
                      <option value={CUSTOM_OPTION_VALUE}>
                        + พิมพ์ชื่อใหม่ (คนอื่นนอกเหนือรายชื่อ)…
                      </option>
                    ) : null}
                  </Select>
                </>
              )}
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="night-add-count" className="text-xs font-medium text-muted">
                คืนนอน (ครบ {dayNums.length} = ทุกวัน)
              </label>
              <Input
                id="night-add-count"
                aria-label="จำนวนคืนที่นอน"
                type="text"
                inputMode="decimal"
                placeholder={`0–${dayNums.length}`}
                title={`ใส่ ${dayNums.length} คืนเพื่อป้อนครบทุกวันในงวดนี้อัตโนมัติ`}
                className="min-h-10 py-2 text-right tabular-nums"
                value={addNights}
                disabled={busy}
                onChange={(e) => setAddNights(e.target.value)}
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="night-add-rate" className="text-xs font-medium text-muted">
                เรท/คืน (บาท)
              </label>
              <Input
                id="night-add-rate"
                aria-label="เรทค่าคนนอนต่อคืน"
                type="text"
                inputMode="decimal"
                className="min-h-10 py-2 text-right tabular-nums"
                value={addRate}
                disabled={busy}
                onChange={(e) => setAddRate(e.target.value)}
              />
            </div>

            <Button
              type="submit"
              variant="secondary"
              className="min-h-10 whitespace-nowrap"
              disabled={!canSubmit}
            >
              เพิ่มคนนอน
            </Button>
          </div>
          {formError ? (
            <p role="alert" className="text-xs text-destructive">
              {formError}
            </p>
          ) : null}
        </form>
      ) : null}

      {displayedRows.length === 0 ? (
        <div className="px-4 py-6 text-center text-sm text-muted space-y-2">
          <p>ยังไม่มีคนนอนเฝ้าท่าในงวดนี้ — เลือกรายชื่อ พิมพ์ชื่อใหม่ หรือกดแสดงทุกคนทั้งหมดเพื่อลงรายวัน</p>
        </div>
      ) : (
        <div className="overflow-x-auto bg-white">
          <table
            aria-label="ตารางคนนอนเฝ้าท่า"
            className="min-w-full border-collapse text-left text-xs"
          >
            <thead>
              <tr className="bg-slate-100 text-ink">
                <th className="px-1.5 py-2 text-center font-medium">#</th>
                <th className="px-1.5 py-2 text-center font-medium">รับแล้ว</th>
                <th className="md:sticky md:left-0 md:z-10 bg-slate-100 px-2 py-2 font-medium">รายชื่อ</th>
                <th className="px-1.5 py-2 text-right font-medium">เรท/คืน</th>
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
                <th className="bg-amber-100 px-1.5 py-2 text-right font-medium">คืน</th>
                <th className="bg-sky-50 px-2 py-2 text-right font-medium">รวมค่าคนนอน</th>
                <th className="px-2 py-2 font-medium">รับเงิน</th>
                <th className="px-2 py-2 font-medium">หมายเหตุ</th>
                <th className="px-2 py-2 text-center font-medium">สลิป</th>
              </tr>
            </thead>
            <tbody onMouseLeave={() => handleHoverDay(null)}>
              {displayedRows.map(({ emp, summary: empSummary, meta, paymentMethod, totals }, idx) => {
                const rowNum = idx + 1;
                const resolvedPayMethod =
                  paymentMethod !== undefined ? paymentMethod : (meta.paymentMethod ?? null);
                const payMethodVal = resolvedPayMethod ?? '';
                const hasPerDayEntries = Boolean(meta.nightDays && Object.keys(meta.nightDays).length > 0);
                const rate = meta.nightRate || DEFAULT_NIGHT_RATE;
                const canRemove =
                  meta.nightCount > 0 ||
                  totals.nightAmount > 0 ||
                  meta.nightListed === true ||
                  hasPerDayEntries;

                return (
                  <tr
                    key={emp.id}
                    className={`group transition-colors duration-75 hover:bg-sky-50/45 ${
                      rowNum % 2 === 1 ? 'bg-white' : 'bg-slate-50/70'
                    }`}
                  >
                    <td className="px-1.5 py-1.5 text-center tabular-nums text-muted">{rowNum}</td>
                    <td className="px-1.5 py-1.5 text-center">
                      <input
                        type="checkbox"
                        disabled={busy || !onTogglePaid}
                        checked={!!empSummary?.paid}
                        onChange={(e) => void onTogglePaid?.(emp, e.target.checked)}
                        aria-label={`สถานะจ่ายค่าคนนอน ${emp.name}`}
                      />
                    </td>
                    <td
                      className={`md:sticky md:left-0 md:z-10 px-2 py-1.5 font-medium text-ink whitespace-nowrap transition-colors duration-75 group-hover:bg-sky-50 ${
                        rowNum % 2 === 1 ? 'bg-white' : 'bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span>{emp.name}</span>
                        {emp.type === 'monthly' ? (
                          <span className="rounded bg-violet-100 px-1 py-0.5 text-[10px] font-normal text-violet-800">
                            รายเดือน
                          </span>
                        ) : isNightGuardOnlyEmployee(emp) || meta.excluded ? (
                          <span className="rounded bg-amber-100 px-1 py-0.5 text-[10px] font-normal text-amber-800">
                            คนนอนเฝ้าท่า
                          </span>
                        ) : emp.type === 'daily_driver' ? (
                          <span className="rounded bg-sky-100 px-1 py-0.5 text-[10px] font-normal text-sky-800">
                            คนขับ
                          </span>
                        ) : null}
                        {canRemove ? (
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`เอา ${emp.name} ออกจากตารางคนนอน`}
                            className="text-[11px] font-normal text-destructive hover:underline disabled:opacity-50"
                            onClick={() =>
                              void onUpdateNight(emp, {
                                nightCount: 0,
                                nightRate: meta.nightRate,
                                nightAmount: 0,
                                ...(hasPerDayEntries ? { nightDays: {} } : {}),
                                ...(meta.nightListed ? { nightListed: false } : {}),
                              })
                            }
                          >
                            เอาออก
                          </button>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-1 py-1 text-right">
                      <input
                        type="text"
                        inputMode="decimal"
                        disabled={busy}
                        className="w-14 rounded border border-border bg-white px-1 py-1 text-right tabular-nums"
                        defaultValue={rate}
                        key={`ng-rate-${emp.id}-${rate}`}
                        aria-label={`เรทต่อคืน ${emp.name}`}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur();
                        }}
                        onBlur={(e) => {
                          const nextRate = parseNumber(e.target.value);
                          if (nextRate <= 0) {
                            e.target.value = String(rate);
                            return;
                          }
                          if (nextRate === meta.nightRate) return;
                          if (hasPerDayEntries && meta.nightDays) {
                            const updatedDays: Record<string, number> = {};
                            for (const [k, v] of Object.entries(meta.nightDays)) {
                              updatedDays[k] = v === meta.nightRate ? nextRate : v;
                            }
                            const nextTotals = summarizeNightDays(updatedDays, nextRate);
                            void onUpdateNight(emp, {
                              nightCount: nextTotals.nightCount,
                              nightRate: nextRate,
                              nightAmount: nextTotals.nightAmount,
                              nightDays: updatedDays,
                            });
                          } else {
                            void onUpdateNight(emp, {
                              nightCount: meta.nightCount,
                              nightRate: nextRate,
                              nightAmount: calcNightAmount(meta.nightCount, nextRate),
                            });
                          }
                        }}
                      />
                    </td>
                    {dayNums.map((d) => {
                      const effectiveNightDays = hasPerDayEntries
                        ? meta.nightDays
                        : dayNums.length > 0 && meta.nightCount === dayNums.length
                          ? buildFullPeriodNightDays(dayNums, rate)
                          : undefined;
                      const amount = Number(effectiveNightDays?.[String(d)]) || 0;
                      const displayVal = amount > 0 ? String(amount) : '';
                      return (
                        <WorkDayCell
                          key={d}
                          employee={emp}
                          day={d}
                          displayVal={displayVal}
                          isLeave={false}
                          isFilled={amount > 0}
                          disabled={busy}
                          quickFillAmount={rate}
                          ariaLabelPrefix={`คนนอน ${emp.name}`}
                          onQuickFill={quickSetNightDay}
                          onCommitValue={handleCommitDayValue}
                          onStartDragFill={handleStartDragFill}
                          onDragEnterEmpty={handleDragEnterEmpty}
                          onHoverDay={handleHoverDay}
                        />
                      );
                    })}
                    <td className="bg-amber-50 px-1 py-1 text-right tabular-nums font-medium">
                      <input
                        type="text"
                        inputMode="decimal"
                        disabled={busy}
                        className="w-12 rounded border border-amber-200/80 bg-white/80 px-1 py-1 text-right tabular-nums"
                        defaultValue={totals.nightCount || ''}
                        key={`ng-cnt-${emp.id}-${totals.nightCount}-${hasPerDayEntries ? 'd' : 's'}`}
                        aria-label={`คืนนอน (ตารางคนนอน) ${emp.name}`}
                        title={`ใส่ครบ ${dayNums.length} คืนเพื่อป้อนครบทุกวันในงวดนี้อัตโนมัติ หรือคลิกช่องวันที่ด้านซ้ายเพื่อลงรายวัน`}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur();
                        }}
                        onBlur={(e) => {
                          const nextCount = Math.max(0, parseNumber(e.target.value));
                          const isFullPeriod = dayNums.length > 0 && nextCount === dayNums.length;
                          if (nextCount === meta.nightCount && !(isFullPeriod && !hasPerDayEntries)) {
                            return;
                          }
                          if (isFullPeriod) {
                            const fullDays = buildFullPeriodNightDays(dayNums, rate);
                            void onUpdateNight(emp, {
                              nightCount: nextCount,
                              nightRate: rate,
                              nightAmount: calcNightAmount(nextCount, rate),
                              nightDays: fullDays,
                            });
                            return;
                          }
                          void onUpdateNight(emp, {
                            nightCount: nextCount,
                            nightRate: meta.nightRate,
                            nightAmount: calcNightAmount(nextCount, meta.nightRate),
                            ...(hasPerDayEntries ? { nightDays: {} } : {}),
                          });
                        }}
                      />
                    </td>
                    <td className="bg-sky-50/50 px-2 py-1.5 text-right tabular-nums font-semibold text-ink">
                      {formatMoney(totals.nightAmount)}
                    </td>
                    <td className="px-1 py-1">
                      <select
                        disabled={busy || !onUpdatePaymentMethod}
                        aria-label={`ช่องทางรับเงิน (ตารางคนนอน) ${emp.name}`}
                        value={payMethodVal}
                        onChange={(e) => {
                          if (!onUpdatePaymentMethod) return;
                          const next = normalizePaymentMethod(e.target.value);
                          if (next === resolvedPayMethod) return;
                          void onUpdatePaymentMethod(emp, next);
                        }}
                        className={`w-20 rounded border px-1.5 py-1 text-xs transition-colors ${
                          payMethodVal === 'cash'
                            ? 'border-emerald-300 bg-emerald-50/70 font-medium text-emerald-900'
                            : payMethodVal === 'transfer'
                              ? 'border-sky-300 bg-sky-50/70 font-medium text-sky-900'
                              : 'border-border bg-white text-muted'
                        }`}
                      >
                        {NIGHT_PAYMENT_OPTIONS.map((opt) => (
                          <option key={opt.value || 'none'} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-1 py-1">
                      <input
                        type="text"
                        disabled={busy || !onUpdateNote}
                        className="w-24 rounded border border-border bg-white px-1 py-1"
                        defaultValue={meta.note}
                        key={`ng-note-${emp.id}-${meta.note}`}
                        aria-label={`หมายเหตุคนนอน ${emp.name}`}
                        onBlur={(e) => {
                          if (!onUpdateNote || e.target.value.trim() === meta.note) return;
                          void onUpdateNote(emp, e.target.value);
                        }}
                      />
                    </td>
                    <td className="px-2 py-1.5 text-center whitespace-nowrap">
                      {onOpenSlip ? (
                        <button
                          type="button"
                          className="font-medium text-accent hover:underline"
                          onClick={() => onOpenSlip(emp.id)}
                        >
                          สลิป
                        </button>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              <tr className="border-t-2 border-border bg-sky-100/80 font-semibold text-ink">
                <td className="md:sticky md:left-0 md:z-10 bg-sky-100/80 px-2 py-2" colSpan={4}>
                  รวมคนนอนเฝ้าท่า ({displayedRows.length} คน)
                </td>
                {dayNums.map((d) => (
                  <td
                    key={d}
                    className="px-0.5 py-2 text-center tabular-nums text-[11px]"
                    title={
                      summary.perDayPeople[d] > 0
                        ? `วันที่ ${d}: ${summary.perDayPeople[d]} คน`
                        : undefined
                    }
                  >
                    {summary.perDay[d] ? formatMoney(summary.perDay[d]) : '—'}
                  </td>
                ))}
                <td className="px-1.5 py-2 text-right tabular-nums">{formatMoney(summary.nights)}</td>
                <td className="px-2 py-2 text-right tabular-nums">{formatMoney(summary.amount)}</td>
                <td colSpan={3} />
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
