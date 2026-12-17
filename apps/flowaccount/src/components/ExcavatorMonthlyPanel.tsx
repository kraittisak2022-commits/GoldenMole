import { FormEvent, Fragment, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  buildExcavatorMonthlySummary,
  EXCAVATOR_PARTS_CATEGORY_ID,
  isExcavatorPartsCategory,
  resolveExcavatorPartsCategoryIds,
} from '../lib/excavatorSummary';
import { getFleetLogHalf, getFleetLogMonth, parseFleetLogMeta } from '../lib/fleetMeta';
import {
  defaultDateForMonth,
  formatMonthLabel,
  formatThaiShortDate,
  resolvePayCyclePaymentDate,
} from '../lib/ledgerMonth';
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
import Input from './ui/Input';
import Modal from './ui/Modal';
import MoneyInput from './ui/MoneyInput';
import Select from './ui/Select';

const TH_WEEKDAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'] as const;

function CashbookSyncBadge({
  paid,
  directPaid,
  paymentDateIso,
  busy,
  onClearDirectPaid,
}: {
  paid: boolean;
  directPaid: boolean;
  paymentDateIso: string;
  busy: boolean;
  onClearDirectPaid?: () => void;
}) {
  if (directPaid) {
    return (
      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
        <span className="inline-block rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800">
          ค่าเช่าจ่ายตรง
        </span>
        <span className="text-[10px] font-normal text-amber-800">ไม่เข้าสมุดรายรับ-รายจ่าย</span>
        {onClearDirectPaid ? (
          <button
            type="button"
            disabled={busy}
            onClick={onClearDirectPaid}
            className="text-[10px] font-medium text-accent hover:underline cursor-pointer disabled:opacity-50"
          >
            นำเข้าสมุดรายรับ-รายจ่าย
          </button>
        ) : null}
      </div>
    );
  }
  if (paid) {
    const targetMonth = paymentDateIso.slice(0, 7);
    return (
      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
        <span className="inline-block rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-800">
          เข้าสมุดรายรับ-รายจ่ายแล้ว ({formatThaiShortDate(paymentDateIso)})
        </span>
        <Link
          to={`/company-ledger?month=${encodeURIComponent(targetMonth)}`}
          className="text-[10px] font-medium text-accent hover:underline"
        >
          ดูในสมุด →
        </Link>
      </div>
    );
  }
  return null;
}

type Props = {
  monthKey: string;
  excavators: FaFleetAsset[];
  logs: FaFleetLog[];
  employees?: FaEmployee[];
  periodSummaries?: FaWorkPeriodSummary[];
  monthLedgerExpenses?: FaLedgerEntry[];
  categories?: FaCategory[];
  busy: boolean;
  onToggleDay: (input: {
    asset: FaFleetAsset;
    workDate: string;
    driver: string;
    driverRate: number;
    existing?: FaFleetLog;
  }) => Promise<void>;
  onTogglePaid?: (input: {
    asset: FaFleetAsset;
    half?: PayHalf;
    periodLogs: FaFleetLog[];
    paid: boolean;
  }) => Promise<void>;
  onToggleRentalDirectPaid?: (input: {
    asset: FaFleetAsset;
    half?: PayHalf;
    periodLogs: FaFleetLog[];
    rentalDirectPaid: boolean;
  }) => Promise<void>;
  onSaveOwnerAdvance?: (input: {
    asset: FaFleetAsset;
    workDate: string;
    description: string;
    amount: number;
    ledgerEntryId?: string | null;
    note?: string;
  }) => Promise<void>;
  onDeleteOwnerAdvance?: (id: string) => Promise<void>;
  onOpenSlip?: (selection: 'monthly_bundle' | string, period?: 'monthly' | PayHalf) => void;
};

export default function ExcavatorMonthlyPanel({
  monthKey,
  excavators,
  logs,
  employees = [],
  periodSummaries = [],
  monthLedgerExpenses = [],
  categories = [],
  busy,
  onToggleDay,
  onTogglePaid,
  onToggleRentalDirectPaid,
  onSaveOwnerAdvance,
  onDeleteOwnerAdvance,
  onOpenSlip,
}: Props) {
  const numDays = daysInMonth(monthKey) || 31;
  const days = useMemo(() => Array.from({ length: numDays }, (_, i) => i + 1), [numDays]);

  const [advModalOpen, setAdvModalOpen] = useState(false);
  const [advAssetId, setAdvAssetId] = useState('');
  const [advLedgerId, setAdvLedgerId] = useState('');
  const [advDate, setAdvDate] = useState(() => defaultDateForMonth(monthKey));
  const [advDesc, setAdvDesc] = useState('');
  const [advAmount, setAdvAmount] = useState<number | ''>('');
  const [advNote, setAdvNote] = useState('');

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

  const areLogsAllPaid = (list: FaFleetLog[]): boolean =>
    list.length > 0 &&
    list.every((l) => {
      const m = parseFleetLogMeta(l.driverName);
      return m.kind === 'excavator_daily' && !!m.paid;
    });

  const areLogsAllRentalDirectPaid = (list: FaFleetLog[]): boolean =>
    list.length > 0 &&
    list.every((l) => {
      const m = parseFleetLogMeta(l.driverName);
      return m.kind === 'excavator_daily' && !!m.rentalDirectPaid;
    });

  const { grid, machines: machineSummaries, ownerAdvances, unassignedParts, totals } = useMemo(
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

  const partsCategoryId = useMemo(
    () => categories.find((c) => isExcavatorPartsCategory(c))?.id || EXCAVATOR_PARTS_CATEGORY_ID,
    [categories],
  );

  const partsCategoryIds = useMemo(
    () => resolveExcavatorPartsCategoryIds(categories),
    [categories],
  );

  const linkedLedgerIds = useMemo(
    () => new Set(ownerAdvances.map((a) => a.ledgerEntryId).filter(Boolean) as string[]),
    [ownerAdvances],
  );

  const linkableExpenses = useMemo(
    () =>
      monthLedgerExpenses.filter(
        (e) => !linkedLedgerIds.has(e.id) && !partsCategoryIds.has(e.categoryId),
      ),
    [monthLedgerExpenses, linkedLedgerIds, partsCategoryIds],
  );

  const openAddAdvanceModal = () => {
    setAdvAssetId(excavators[0]?.id || '');
    setAdvLedgerId('');
    setAdvDate(defaultDateForMonth(monthKey));
    setAdvDesc('');
    setAdvAmount('');
    setAdvNote('');
    setAdvModalOpen(true);
  };

  const handleSelectLedgerExpense = (ledgerId: string) => {
    setAdvLedgerId(ledgerId);
    if (!ledgerId) return;
    const found = monthLedgerExpenses.find((e) => e.id === ledgerId);
    if (!found) return;
    setAdvDate(found.date);
    setAdvDesc(found.description);
    setAdvAmount(found.amount);
  };

  const handleSubmitAdvance = async (e: FormEvent) => {
    e.preventDefault();
    if (!onSaveOwnerAdvance) return;
    const targetAsset = excavators.find((a) => a.id === advAssetId);
    if (!targetAsset || !advDesc.trim() || advAmount === '' || Number(advAmount) <= 0) return;
    await onSaveOwnerAdvance({
      asset: targetAsset,
      workDate: advDate,
      description: advDesc.trim(),
      amount: Number(advAmount),
      ledgerEntryId: advLedgerId || null,
      note: advNote.trim(),
    });
    setAdvModalOpen(false);
  };

  const monthlyMachines = useMemo(
    () => machineSummaries.filter((m) => m.billingCycle !== 'half_month'),
    [machineSummaries],
  );

  const halfMonthMachines = useMemo(
    () => machineSummaries.filter((m) => m.billingCycle === 'half_month'),
    [machineSummaries],
  );

  const monthlyTableTotals = useMemo(() => {
    const round2 = (n: number) => Math.round(n * 100) / 100;
    let gross = 0;
    let rental = 0;
    let driver = 0;
    let ownerAdvance = 0;
    let driverOtP1Amount = 0;
    let driverOtP2Amount = 0;
    let driverOtAmount = 0;
    let driverOtHours = 0;
    for (const m of monthlyMachines) {
      gross += m.grossTotal;
      rental += m.rentalTotal;
      driver += m.driverTotal;
      ownerAdvance += m.ownerAdvanceTotal;
      driverOtP1Amount += m.driverOtP1Amount;
      driverOtP2Amount += m.driverOtP2Amount;
      driverOtAmount += m.driverOtAmount;
      driverOtHours += m.driverOtHours;
    }
    const totalDeduction = round2(ownerAdvance + totals.partsDeduction);
    const netRentalPayable = round2(rental - ownerAdvance - totals.partsDeduction);
    return {
      count: monthlyMachines.length,
      gross: round2(gross),
      driver: round2(driver),
      totalDeduction,
      netRentalPayable,
      driverOtP1Amount: round2(driverOtP1Amount),
      driverOtP2Amount: round2(driverOtP2Amount),
      driverOtAmount: round2(driverOtAmount),
      driverOtHours: round2(driverOtHours),
    };
  }, [monthlyMachines, totals.partsDeduction]);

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
            ค่าเช่า {formatMoney(totals.netRentalPayable)} + ค่าคนขับ {formatMoney(totals.driver)} + OT {formatMoney(totals.driverOtAmount)}
          </p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-muted">รวมค่าเช่ารถขุด</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-ink">
            {formatMoney(totals.netRentalPayable)} บาท
          </p>
          {totals.ownerAdvance > 0 || totals.partsDeduction > 0 ? (
            <p className="mt-0.5 text-[11px] tabular-nums text-amber-800">
              ก่อนหัก {formatMoney(totals.rental)}
              {totals.ownerAdvance > 0 ? ` · หักสำรองจ่าย -${formatMoney(totals.ownerAdvance)}` : ''}
              {totals.partsDeduction > 0
                ? ` · หักอะไหล่รถแมคโค -${formatMoney(totals.partsDeduction)}`
                : ''}
            </p>
          ) : null}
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
              คิดจาก รวมสุทธิ − ค่าคนขับ − สำรองจ่ายเจ้าของรถ − อะไหล่รถแมคโค (จากบัญชีบริษัท) = ค่าเช่ารถ (ยอดคงเหลือจ่ายเจ้าของรถจริง) · ยอด OT ดึงอัตโนมัติจากหน้าเงินเดือนคนงาน · ติ๊ก &ldquo;จ่ายตรง&rdquo; หากภายนอก/พี่กั้งจ่ายตรง (จะไม่แสดงรายการนี้ในหน้ารายรับ-รายจ่าย แต่ยังเก็บต้นทุนครบในหน้าบัญชีบริษัท)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {onOpenSlip ? (
              <Button
                type="button"
                variant="secondary"
                className="min-h-8 px-2.5 py-1 text-xs"
                onClick={() => onOpenSlip('monthly_bundle', 'monthly')}
              >
                พิมพ์สลิปรวม ({monthlyTableTotals.count} คัน)
              </Button>
            ) : null}
            <Link
              to={`/payroll?month=${encodeURIComponent(monthKey)}`}
              className="text-xs font-medium text-accent hover:underline"
            >
              จัดการ OT หน้าเงินเดือน →
            </Link>
          </div>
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
                <th className="px-3 py-2 text-right font-medium">หัก สำรองจ่ายเจ้าของรถ</th>
                <th className="bg-indigo-50/40 px-3 py-2 text-right font-medium text-indigo-950">
                  ค่าเช่ารถ
                </th>
                <th className="px-3 py-2 text-right font-medium">OT งวด 1</th>
                <th className="px-3 py-2 text-right font-medium">OT งวด 2</th>
                <th className="px-3 py-2 text-right font-medium">รวม OT คนขับ</th>
                <th
                  className="px-3 py-2 text-center font-medium whitespace-nowrap"
                  title="พี่กั้งหรือภายนอกจ่ายตรง ไม่หักยอดรายการนี้ในหน้ารายรับ-รายจ่าย (ยังเก็บต้นทุนในหน้าบัญชีบริษัท)"
                >
                  <div>จ่ายตรง</div>
                  <div className="text-[10px] font-normal text-amber-800">(ไม่เข้าสมุด)</div>
                </th>
                <th className="px-3 py-2 text-center font-medium whitespace-nowrap">จ่ายแล้ว</th>
                {onOpenSlip ? (
                  <th className="px-3 py-2 text-center font-medium whitespace-nowrap">สลิป</th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {monthlyMachines.map((m) => {
                const dailyGrossRate =
                  m.workedDays > 0
                    ? Math.round((m.grossTotal / m.workedDays) * 100) / 100
                    : m.asset.dailyRate + m.driverRate;
                const machineLogs = excLogsByMachine.get(m.asset.id) || { all: [], p1: [], p2: [] };
                const isMonthlyPaid = areLogsAllPaid(machineLogs.all);
                const isMonthlyDirectPaid = areLogsAllRentalDirectPaid(machineLogs.all);
                return (
                  <tr key={m.asset.id} className="border-b border-border">
                    <td className="px-3 py-2 font-medium text-ink">
                      <div>{m.asset.name}</div>
                      <CashbookSyncBadge
                        paid={isMonthlyPaid}
                        directPaid={isMonthlyDirectPaid}
                        paymentDateIso={resolvePayCyclePaymentDate(monthKey, 'monthly')}
                        busy={busy}
                        onClearDirectPaid={
                          onToggleRentalDirectPaid && machineLogs.all.length > 0
                            ? () =>
                                void onToggleRentalDirectPaid({
                                  asset: m.asset,
                                  periodLogs: machineLogs.all,
                                  rentalDirectPaid: false,
                                })
                            : undefined
                        }
                      />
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
                    <td className="px-3 py-2 text-right tabular-nums text-amber-800">
                      {m.ownerAdvanceTotal > 0 ? `-${formatMoney(m.ownerAdvanceTotal)}` : '0'}
                    </td>
                    <td className="bg-indigo-50/40 px-3 py-2 text-right tabular-nums font-semibold text-indigo-950">
                      <div>{formatMoney(m.netRentalPayable)}</div>
                      {m.ownerAdvanceTotal > 0 ? (
                        <div className="text-[11px] font-normal text-muted">
                          ก่อนหัก {formatMoney(m.rentalTotal)}
                        </div>
                      ) : null}
                    </td>
                    <OtAmountCell amount={m.driverOtP1Amount} hours={m.driverOtP1Hours} />
                    <OtAmountCell amount={m.driverOtP2Amount} hours={m.driverOtP2Hours} />
                    <OtAmountCell amount={m.driverOtAmount} hours={m.driverOtHours} emphasize />
                    <td className="px-3 py-2 text-center whitespace-nowrap">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-amber-600 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                        checked={isMonthlyDirectPaid}
                        disabled={busy || machineLogs.all.length === 0 || !onToggleRentalDirectPaid}
                        aria-label={`ค่าเช่ารถจ่ายตรง ${m.asset.name}`}
                        title="ติ๊กเมื่อพี่กั้ง/ภายนอกจ่ายตรง (ไม่หักยอดรายการนี้ในหน้ารายรับ-รายจ่าย)"
                        onChange={(e) => {
                          if (!onToggleRentalDirectPaid) return;
                          void onToggleRentalDirectPaid({
                            asset: m.asset,
                            periodLogs: machineLogs.all,
                            rentalDirectPaid: e.target.checked,
                          });
                        }}
                      />
                    </td>
                    <td className="px-3 py-2 text-center whitespace-nowrap">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-emerald-600 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                        checked={isMonthlyPaid}
                        disabled={busy || machineLogs.all.length === 0 || !onTogglePaid}
                        aria-label={`จ่ายแล้ว ${m.asset.name}`}
                        onChange={(e) => {
                          if (!onTogglePaid) return;
                          void onTogglePaid({
                            asset: m.asset,
                            periodLogs: machineLogs.all,
                            paid: e.target.checked,
                          });
                        }}
                      />
                    </td>
                    {onOpenSlip ? (
                      <td className="px-3 py-2 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenSlip(m.asset.id, 'monthly')}
                          aria-label={`เปิดสลิป ${m.asset.name}`}
                          className="font-medium text-accent hover:underline cursor-pointer"
                        >
                          สลิป
                        </button>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
              <tr
                className={
                  totals.partsDeduction > 0
                    ? 'border-b border-amber-200/80 bg-amber-50/50 text-amber-950'
                    : 'border-b border-border bg-amber-50/20 text-muted'
                }
              >
                <td className="px-3 py-2 font-medium" colSpan={7}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      หัก อะไหล่รถแมคโคจากบัญชีบริษัท (รวม {unassignedParts.length} รายการ)
                    </span>
                    <Link
                      to={`/ledger?month=${encodeURIComponent(monthKey)}&category=${encodeURIComponent(partsCategoryId)}`}
                      className="text-xs font-medium text-accent hover:underline print:hidden"
                    >
                      ดูหมวดอะไหล่ในบัญชีบริษัท →
                    </Link>
                  </div>
                </td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums text-amber-800">
                  {totals.partsDeduction > 0 ? `-${formatMoney(totals.partsDeduction)}` : '0'}
                </td>
                <td
                  className={
                    totals.partsDeduction > 0
                      ? 'bg-amber-50/80 px-3 py-2 text-right font-semibold tabular-nums text-amber-900'
                      : 'bg-indigo-50/30 px-3 py-2 text-right font-medium tabular-nums text-muted'
                  }
                >
                  {totals.partsDeduction > 0 ? `-${formatMoney(totals.partsDeduction)}` : '0'}
                </td>
                <td className="px-3 py-2 text-right text-muted">—</td>
                <td className="px-3 py-2 text-right text-muted">—</td>
                <td className="px-3 py-2 text-right text-muted">—</td>
                <td className="px-3 py-2 text-center text-xs text-muted">—</td>
                <td className="px-3 py-2 text-center text-xs text-muted">—</td>
                {onOpenSlip ? <td className="px-3 py-2 text-center text-xs text-muted">—</td> : null}
              </tr>
              <tr className="bg-slate-50 font-semibold text-ink">
                <td className="px-3 py-2.5" colSpan={4}>
                  รวมทั้งสิ้น ({monthlyTableTotals.count} คัน)
                </td>
                <td className="px-3 py-2.5 text-right font-normal text-muted">—</td>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  {formatMoney(monthlyTableTotals.gross)}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums text-rose-700">
                  {monthlyTableTotals.driver > 0 ? `-${formatMoney(monthlyTableTotals.driver)}` : '0'}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums text-amber-800">
                  {monthlyTableTotals.totalDeduction > 0
                    ? `-${formatMoney(monthlyTableTotals.totalDeduction)}`
                    : '0'}
                </td>
                <td className="bg-indigo-50/60 px-3 py-2.5 text-right tabular-nums text-indigo-950">
                  {formatMoney(monthlyTableTotals.netRentalPayable)}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  {formatMoney(monthlyTableTotals.driverOtP1Amount)}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  {formatMoney(monthlyTableTotals.driverOtP2Amount)}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  <div>{formatMoney(monthlyTableTotals.driverOtAmount)}</div>
                  {monthlyTableTotals.driverOtHours > 0 ? (
                    <div className="text-[11px] font-normal text-muted">
                      {formatMoney(monthlyTableTotals.driverOtHours)} ชม.
                    </div>
                  ) : null}
                </td>
                <td className="px-3 py-2.5 text-center text-xs font-normal text-muted">—</td>
                <td className="px-3 py-2.5 text-center text-xs font-normal text-muted">—</td>
                {onOpenSlip ? (
                  <td className="px-3 py-2.5 text-center whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onOpenSlip('monthly_bundle', 'monthly')}
                      className="text-xs font-medium text-accent hover:underline cursor-pointer"
                    >
                      สลิปรวม
                    </button>
                  </td>
                ) : null}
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
              คิดจาก รวมสุทธิ − ค่าคนขับ − สำรองจ่ายเจ้าของรถ = ค่าเช่ารถ · ติ๊ก “จ่ายแล้ว” เพื่อส่งค่าเช่ารถเข้าสมุดรายรับ-รายจ่ายแยกตามงวดอัตโนมัติ (ติ๊ก “จ่ายตรง” เฉพาะกรณีภายนอก/พี่กั้งจ่ายตรงและไม่ต้องการให้หักจากสมุดรายรับ-รายจ่าย)
            </p>
          </div>
          <div className="divide-y divide-border">
            {halfMonthMachines.map((m) => {
              const dailyGrossRate =
                m.workedDays > 0
                  ? Math.round((m.grossTotal / m.workedDays) * 100) / 100
                  : m.asset.dailyRate + m.driverRate;
              const dailyRentalRate =
                m.workedDays > 0
                  ? Math.round((m.rentalTotal / m.workedDays) * 100) / 100
                  : m.asset.dailyRate;
              const machineLogs = excLogsByMachine.get(m.asset.id) || { all: [], p1: [], p2: [] };
              const p1Paid = areLogsAllPaid(machineLogs.p1);
              const p2Paid = areLogsAllPaid(machineLogs.p2);
              const p1DirectPaid = areLogsAllRentalDirectPaid(machineLogs.p1);
              const p2DirectPaid = areLogsAllRentalDirectPaid(machineLogs.p2);
              return (
                <div key={m.asset.id} className="overflow-x-auto">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 px-4 py-2 text-xs">
                    <span className="font-semibold text-ink">
                      {m.asset.name}{' '}
                      <span className="font-normal text-muted">
                        (คนขับ: {m.driverName} · รวมสุทธิ {formatMoney(dailyGrossRate)}/วัน · หักค่าคนขับ{' '}
                        {formatMoney(m.driverRate)}/วัน · ค่าเช่ารถ {formatMoney(dailyRentalRate)}/วัน)
                      </span>
                    </span>
                    <span className="font-medium tabular-nums text-indigo-900">
                      ค่าเช่ารถทั้งเดือน {formatMoney(m.netRentalPayable)} บาท{' '}
                      <span className="font-normal text-muted">
                        (รวมสุทธิ {formatMoney(m.grossTotal)} บาท
                        {m.ownerAdvanceTotal > 0
                          ? ` · หักสำรองจ่าย ${formatMoney(m.ownerAdvanceTotal)} บาท`
                          : ''}
                        )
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
                        <th className="px-3 py-2 text-right font-medium">หัก สำรองจ่ายเจ้าของรถ</th>
                        <th className="bg-indigo-50/40 px-3 py-2 text-right font-medium text-indigo-950">
                          ค่าเช่ารถ
                        </th>
                        <th className="px-3 py-2 text-right font-medium">OT คนขับ</th>
                        <th
                          className="px-3 py-2 text-center font-medium whitespace-nowrap"
                          title="พี่กั้งหรือภายนอกจ่ายตรง ไม่หักยอดรายการนี้ในหน้ารายรับ-รายจ่าย (ยังเก็บต้นทุนในหน้าบัญชีบริษัท)"
                        >
                          <div>จ่ายตรง</div>
                          <div className="text-[10px] font-normal text-amber-800">(ไม่เข้าสมุด)</div>
                        </th>
                        <th className="px-3 py-2 text-center font-medium whitespace-nowrap">
                          จ่ายแล้ว
                        </th>
                        {onOpenSlip ? (
                          <th className="px-3 py-2 text-center font-medium whitespace-nowrap">
                            สลิป
                          </th>
                        ) : null}
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b border-border">
                        <td className="px-3 py-2 font-medium text-ink">
                          <div>งวดที่ 1 (วันที่ 1–15 {formatMonthLabel(monthKey)})</div>
                          <CashbookSyncBadge
                            paid={p1Paid}
                            directPaid={p1DirectPaid}
                            paymentDateIso={resolvePayCyclePaymentDate(monthKey, '1-15')}
                            busy={busy}
                            onClearDirectPaid={
                              onToggleRentalDirectPaid && machineLogs.p1.length > 0
                                ? () =>
                                    void onToggleRentalDirectPaid({
                                      asset: m.asset,
                                      half: '1-15',
                                      periodLogs: machineLogs.p1,
                                      rentalDirectPaid: false,
                                    })
                                : undefined
                            }
                          />
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{m.p1.workedDays} วัน</td>
                        <td className="px-3 py-2 text-right tabular-nums font-medium text-ink">
                          {formatMoney(m.p1.grossTotal)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-rose-700">
                          {m.p1.driverTotal > 0 ? `-${formatMoney(m.p1.driverTotal)}` : '0'}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-amber-800">
                          {m.p1.ownerAdvanceTotal > 0
                            ? `-${formatMoney(m.p1.ownerAdvanceTotal)}`
                            : '0'}
                        </td>
                        <td className="bg-indigo-50/40 px-3 py-2 text-right tabular-nums font-semibold text-indigo-950">
                          {formatMoney(m.p1.netRentalPayable)}
                        </td>
                        <OtAmountCell amount={m.p1.driverOtAmount} hours={m.p1.driverOtHours} />
                        <td className="px-3 py-2 text-center whitespace-nowrap">
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-amber-600 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                            checked={p1DirectPaid}
                            disabled={busy || machineLogs.p1.length === 0 || !onToggleRentalDirectPaid}
                            aria-label={`ค่าเช่ารถจ่ายตรง ${m.asset.name} งวดที่ 1`}
                            onChange={(e) => {
                              if (!onToggleRentalDirectPaid) return;
                              void onToggleRentalDirectPaid({
                                asset: m.asset,
                                half: '1-15',
                                periodLogs: machineLogs.p1,
                                rentalDirectPaid: e.target.checked,
                              });
                            }}
                          />
                        </td>
                        <td className="px-3 py-2 text-center whitespace-nowrap">
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-emerald-600 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                            checked={p1Paid}
                            disabled={busy || machineLogs.p1.length === 0 || !onTogglePaid}
                            aria-label={`จ่ายแล้ว ${m.asset.name} งวดที่ 1`}
                            onChange={(e) => {
                              if (!onTogglePaid) return;
                              void onTogglePaid({
                                asset: m.asset,
                                half: '1-15',
                                periodLogs: machineLogs.p1,
                                paid: e.target.checked,
                              });
                            }}
                          />
                        </td>
                        {onOpenSlip ? (
                          <td className="px-3 py-2 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onOpenSlip(m.asset.id, '1-15')}
                              aria-label={`เปิดสลิป ${m.asset.name} งวดที่ 1`}
                              className="font-medium text-accent hover:underline cursor-pointer"
                            >
                              สลิป
                            </button>
                          </td>
                        ) : null}
                      </tr>
                      <tr className="border-b border-border">
                        <td className="px-3 py-2 font-medium text-ink">
                          <div>งวดที่ 2 (วันที่ 16–{numDays} {formatMonthLabel(monthKey)})</div>
                          <CashbookSyncBadge
                            paid={p2Paid}
                            directPaid={p2DirectPaid}
                            paymentDateIso={resolvePayCyclePaymentDate(monthKey, '16-end')}
                            busy={busy}
                            onClearDirectPaid={
                              onToggleRentalDirectPaid && machineLogs.p2.length > 0
                                ? () =>
                                    void onToggleRentalDirectPaid({
                                      asset: m.asset,
                                      half: '16-end',
                                      periodLogs: machineLogs.p2,
                                      rentalDirectPaid: false,
                                    })
                                : undefined
                            }
                          />
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{m.p2.workedDays} วัน</td>
                        <td className="px-3 py-2 text-right tabular-nums font-medium text-ink">
                          {formatMoney(m.p2.grossTotal)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-rose-700">
                          {m.p2.driverTotal > 0 ? `-${formatMoney(m.p2.driverTotal)}` : '0'}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-amber-800">
                          {m.p2.ownerAdvanceTotal > 0
                            ? `-${formatMoney(m.p2.ownerAdvanceTotal)}`
                            : '0'}
                        </td>
                        <td className="bg-indigo-50/40 px-3 py-2 text-right tabular-nums font-semibold text-indigo-950">
                          {formatMoney(m.p2.netRentalPayable)}
                        </td>
                        <OtAmountCell amount={m.p2.driverOtAmount} hours={m.p2.driverOtHours} />
                        <td className="px-3 py-2 text-center whitespace-nowrap">
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-amber-600 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                            checked={p2DirectPaid}
                            disabled={busy || machineLogs.p2.length === 0 || !onToggleRentalDirectPaid}
                            aria-label={`ค่าเช่ารถจ่ายตรง ${m.asset.name} งวดที่ 2`}
                            onChange={(e) => {
                              if (!onToggleRentalDirectPaid) return;
                              void onToggleRentalDirectPaid({
                                asset: m.asset,
                                half: '16-end',
                                periodLogs: machineLogs.p2,
                                rentalDirectPaid: e.target.checked,
                              });
                            }}
                          />
                        </td>
                        <td className="px-3 py-2 text-center whitespace-nowrap">
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-emerald-600 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                            checked={p2Paid}
                            disabled={busy || machineLogs.p2.length === 0 || !onTogglePaid}
                            aria-label={`จ่ายแล้ว ${m.asset.name} งวดที่ 2`}
                            onChange={(e) => {
                              if (!onTogglePaid) return;
                              void onTogglePaid({
                                asset: m.asset,
                                half: '16-end',
                                periodLogs: machineLogs.p2,
                                paid: e.target.checked,
                              });
                            }}
                          />
                        </td>
                        {onOpenSlip ? (
                          <td className="px-3 py-2 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onOpenSlip(m.asset.id, '16-end')}
                              aria-label={`เปิดสลิป ${m.asset.name} งวดที่ 2`}
                              className="font-medium text-accent hover:underline cursor-pointer"
                            >
                              สลิป
                            </button>
                          </td>
                        ) : null}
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
                        <td className="px-3 py-2 text-right tabular-nums text-amber-800">
                          {m.ownerAdvanceTotal > 0 ? `-${formatMoney(m.ownerAdvanceTotal)}` : '0'}
                        </td>
                        <td className="bg-indigo-50/60 px-3 py-2 text-right tabular-nums text-indigo-950">
                          {formatMoney(m.netRentalPayable)}
                        </td>
                        <OtAmountCell amount={m.driverOtAmount} hours={m.driverOtHours} emphasize />
                        <td className="px-3 py-2 text-center text-xs font-normal text-muted">—</td>
                        <td className="px-3 py-2 text-center text-xs font-normal text-muted">—</td>
                        {onOpenSlip ? (
                          <td className="px-3 py-2 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onOpenSlip(m.asset.id, 'monthly')}
                              aria-label={`เปิดสลิป ${m.asset.name} ทั้งเดือน`}
                              className="text-xs font-medium text-accent hover:underline cursor-pointer"
                            >
                              สลิปทั้งเดือน
                            </button>
                          </td>
                        ) : null}
                      </tr>
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}

      {/* Owner Advance & Excavator Parts Deductions Section */}
      {ownerAdvances.length > 0 || unassignedParts.length > 0 || onSaveOwnerAdvance ? (
        <Card className="overflow-hidden border-amber-200/90 p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 bg-amber-50/50 px-4 py-3">
            <div>
              <h4 className="text-sm font-semibold text-amber-950">
                รายการหักสำรองจ่ายให้เจ้าของรถแม็คโคร &amp; อะไหล่รถแมคโค · {formatMonthLabel(monthKey)}
              </h4>
              <p className="text-xs text-amber-900/80">
                ดึงรายการหมวด &ldquo;อะไหล่รถแมคโค&rdquo; จากบัญชีบริษัททั้งหมดมาหักรวมที่ท้ายตารางสรุปค่าเช่ารถ 4 คันด้านบนโดยอัตโนมัติ
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={`/ledger?month=${encodeURIComponent(monthKey)}&category=${encodeURIComponent(partsCategoryId)}`}
                className="text-xs font-medium text-accent hover:underline"
              >
                ดูหมวดอะไหล่ในบัญชีบริษัท →
              </Link>
              {onSaveOwnerAdvance ? (
                <Button
                  type="button"
                  variant="secondary"
                  className="min-h-9 border-amber-300 bg-white px-3 text-xs text-amber-950 hover:bg-amber-50"
                  disabled={busy || excavators.length === 0}
                  onClick={openAddAdvanceModal}
                >
                  + เพิ่มรายการหักเจ้าของรถ
                </Button>
              ) : null}
            </div>
          </div>
          {ownerAdvances.length === 0 && unassignedParts.length === 0 ? (
            <p className="px-4 py-4 text-xs text-muted">
              ยังไม่มีรายการหักสำรองจ่ายให้เจ้าของรถหรืออะไหล่รถแมคโคในเดือนนี้
            </p>
          ) : (
            <div className="divide-y divide-border">
              {ownerAdvances.length > 0 ? (
                <div className="overflow-x-auto">
                  <table
                    aria-label="รายการหักสำรองจ่ายให้เจ้าของรถแม็คโคร"
                    className="min-w-full text-left text-xs sm:text-sm"
                  >
                    <thead className="border-b border-border bg-white text-xs text-muted">
                      <tr>
                        <th className="whitespace-nowrap px-3 py-2 font-medium">วันที่</th>
                        <th className="whitespace-nowrap px-3 py-2 font-medium">รถแม็คโคร</th>
                        <th className="px-3 py-2 font-medium">รายการ</th>
                        <th className="whitespace-nowrap px-3 py-2 text-right font-medium">
                          ยอดหัก (บาท)
                        </th>
                        {onDeleteOwnerAdvance ? (
                          <th className="w-[1%] whitespace-nowrap px-3 py-2 text-right font-medium" />
                        ) : null}
                      </tr>
                    </thead>
                    <tbody>
                      {ownerAdvances.map((adv) => (
                        <tr key={adv.id} className="border-b border-border last:border-0">
                          <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted">
                            {formatThaiShortDate(adv.workDate)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 font-medium text-ink">
                            {adv.assetName}
                          </td>
                          <td className="px-3 py-2 text-ink">
                            <div>{adv.description}</div>
                            {adv.note ? <div className="text-[11px] text-muted">{adv.note}</div> : null}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums text-amber-800">
                            -{formatMoney(adv.amount)}
                          </td>
                          {onDeleteOwnerAdvance ? (
                            <td className="whitespace-nowrap px-3 py-2 text-right">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  if (!window.confirm(`ลบรายการหัก "${adv.description}" ออกจาก ${adv.assetName}?`)) {
                                    return;
                                  }
                                  void onDeleteOwnerAdvance(adv.id);
                                }}
                                className="min-h-8 text-xs font-medium text-destructive hover:underline disabled:opacity-50 cursor-pointer"
                              >
                                ลบ
                              </button>
                            </td>
                          ) : null}
                        </tr>
                      ))}
                      <tr className="bg-amber-50/50 font-semibold text-ink">
                        <td className="px-3 py-2" colSpan={3}>
                          รวมหักสำรองจ่ายให้เจ้าของรถ ({ownerAdvances.length} รายการ)
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-amber-900">
                          -{formatMoney(totals.ownerAdvance)}
                        </td>
                        {onDeleteOwnerAdvance ? <td className="px-3 py-2" /> : null}
                      </tr>
                    </tbody>
                  </table>
                </div>
              ) : null}

              {unassignedParts.length > 0 ? (
                <div className="overflow-x-auto">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50/80 px-4 py-2 text-xs">
                    <span className="font-semibold text-amber-950">
                      อะไหล่รถแมคโคจากบัญชีบริษัท ({unassignedParts.length} รายการ · หักรวมในตารางรถ 4 คันด้านบนแล้ว)
                    </span>
                  </div>
                  <table
                    aria-label="รายการอะไหล่รถแมคโคจากบัญชีบริษัทที่หักอัตโนมัติ"
                    className="min-w-full text-left text-xs sm:text-sm"
                  >
                    <thead className="border-b border-border bg-white text-xs text-muted">
                      <tr>
                        <th className="whitespace-nowrap px-3 py-2 font-medium">วันที่</th>
                        <th className="px-3 py-2 font-medium">รายการ (หมวดอะไหล่รถแมคโค)</th>
                        <th className="whitespace-nowrap px-3 py-2 text-right font-medium">
                          ยอดหัก (บาท)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {unassignedParts.map((item) => (
                        <tr key={item.id} className="border-b border-border last:border-0">
                          <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted">
                            {formatThaiShortDate(item.workDate)}
                          </td>
                          <td className="px-3 py-2 text-ink">{item.description}</td>
                          <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums text-amber-800">
                            -{formatMoney(item.amount)}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-amber-50/50 font-semibold text-ink">
                        <td className="px-3 py-2" colSpan={2}>
                          รวมหักอะไหล่รถแมคโค ({unassignedParts.length} รายการ)
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-amber-900">
                          -{formatMoney(totals.partsDeduction)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          )}
        </Card>
      ) : null}

      <Modal
        open={advModalOpen}
        title="เพิ่มรายการหักสำรองจ่ายให้เจ้าของรถแม็คโคร"
        onClose={() => setAdvModalOpen(false)}
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setAdvModalOpen(false)}
              disabled={busy}
            >
              ยกเลิก
            </Button>
            <Button type="submit" form="exc-owner-advance-form" disabled={busy}>
              บันทึกยอดหักเจ้าของรถ
            </Button>
          </>
        }
      >
        <form id="exc-owner-advance-form" className="space-y-4" onSubmit={handleSubmitAdvance}>
          <Field id="exc-adv-asset" label="รถแม็คโครที่ต้องการหักค่าเช่า">
            <Select
              id="exc-adv-asset"
              value={advAssetId}
              onChange={(e) => setAdvAssetId(e.target.value)}
              required
            >
              {excavators.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </Field>

          {linkableExpenses.length > 0 ? (
            <Field
              id="exc-adv-ledger"
              label="ดึงจากรายการในสมุดบัญชีเดือนนี้ (ไม่บังคับ)"
              hint="เลือกเพื่อเติมวันที่ รายการ และยอดเงินอัตโนมัติ"
            >
              <Select
                id="exc-adv-ledger"
                value={advLedgerId}
                onChange={(e) => handleSelectLedgerExpense(e.target.value)}
              >
                <option value="">— กรอกข้อมูลเอง —</option>
                {linkableExpenses.map((e) => (
                  <option key={e.id} value={e.id}>
                    {formatThaiShortDate(e.date)} · {e.description} ({formatMoney(e.amount)} บาท)
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="exc-adv-date" label="วันที่จ่าย">
              <Input
                id="exc-adv-date"
                type="date"
                value={advDate}
                onChange={(e) => setAdvDate(e.target.value)}
                required
              />
            </Field>
            <Field id="exc-adv-amount" label="จำนวนเงินหัก (บาท)">
              <MoneyInput
                id="exc-adv-amount"
                value={advAmount}
                onValueChange={setAdvAmount}
                placeholder="เช่น 2600"
                required
              />
            </Field>
          </div>

          <Field id="exc-adv-desc" label="รายการที่สำรองจ่ายให้เจ้าของรถ">
            <Input
              id="exc-adv-desc"
              value={advDesc}
              onChange={(e) => setAdvDesc(e.target.value)}
              placeholder="เช่น การ์ดรถแมคโคร / ค่าซ่อมรถ"
              required
            />
          </Field>

          <Field id="exc-adv-note" label="หมายเหตุ (ถ้ามี)">
            <Input
              id="exc-adv-note"
              value={advNote}
              onChange={(e) => setAdvNote(e.target.value)}
              placeholder="เช่น สำรองจ่ายแทนเจ้าของรถ หักออกจากค่าเช่างวดนี้"
            />
          </Field>
        </form>
      </Modal>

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
