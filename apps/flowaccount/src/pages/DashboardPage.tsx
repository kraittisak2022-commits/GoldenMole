import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { listCategories, sumLedgerTotals } from '../data/categories';
import { listEmployees } from '../data/employees';
import { listFleetAssets } from '../data/fleetAssets';
import { listFleetLogs } from '../data/fleetLogs';
import { listFuelSaleOverrides } from '../data/fuelSaleOverrides';
import { listGoldenMoleFuelRecords } from '../data/goldenMoleFuel';
import { listLedgerEntries } from '../data/ledger';
import { listReimbursements, syncAccruedPayerReimbursements } from '../data/reimbursements';
import { listSalaryAdvances } from '../data/salaryAdvances';
import { listEmployeeSalaryReviews } from '../data/salaryReviews';
import { listWorkLogs } from '../data/workLogs';
import { listAllWorkPeriodSummaries } from '../data/workPeriodSummaries';
import { getFleetLogMonth, parseFleetLogMeta } from '../lib/fleetMeta';
import {
  buildFuelPurchasePriceTimeline,
  isGoldenMoleFuelSalesMonth,
  resolveFuelSales,
  summarizeFuelSales,
  type FuelSaleOverride,
  type GoldenMoleFuelRecord,
} from '../lib/goldenMoleFuel';
import {
  collectMonthKeys,
  currentMonthKey,
  defaultActiveMonth,
  formatMonthLabel,
  formatThaiShortDate,
  isMonthKey,
  shiftMonth,
} from '../lib/ledgerMonth';
import { buildExcavatorLedgerEntries, mergeLedgerWithExcavator } from '../lib/excavatorLedger';
import { buildMonthlyOverview } from '../lib/overviewCalc';
import { buildPayrollLedgerEntries, mergeLedgerWithPayroll } from '../lib/payrollLedger';
import type {
  FaCategory,
  FaEmployee,
  FaEmployeeSalaryReview,
  FaFleetAsset,
  FaFleetLog,
  FaLedgerEntry,
  FaSalaryAdvance,
  FaWorkLog,
  FaWorkPeriodSummary,
} from '../types';
import { formatMoney } from '../types';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import Field from '../components/ui/Field';
import Input from '../components/ui/Input';
import Select from '../components/ui/Select';

type PeriodMode = 'month' | 'range';

function inRange(date: string, from: string, to: string) {
  if (!from && !to) return true;
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

function pct(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`;
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [ledger, setLedger] = useState<FaLedgerEntry[]>([]);
  const [categories, setCategories] = useState<FaCategory[]>([]);
  const [employees, setEmployees] = useState<FaEmployee[]>([]);
  const [workLogs, setWorkLogs] = useState<FaWorkLog[]>([]);
  const [periodSummaries, setPeriodSummaries] = useState<FaWorkPeriodSummary[]>([]);
  const [advances, setAdvances] = useState<FaSalaryAdvance[]>([]);
  const [fleetAssets, setFleetAssets] = useState<FaFleetAsset[]>([]);
  const [fleetLogs, setFleetLogs] = useState<FaFleetLog[]>([]);
  const [salaryReviews, setSalaryReviews] = useState<FaEmployeeSalaryReview[]>([]);
  const [gmFuelRecords, setGmFuelRecords] = useState<GoldenMoleFuelRecord[]>([]);
  const [fuelSaleOverrides, setFuelSaleOverrides] = useState<Record<string, FuelSaleOverride>>({});
  const [pendingReimb, setPendingReimb] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const [periodMode, setPeriodMode] = useState<PeriodMode>('month');
  const [monthKey, setMonthKey] = useState(() => currentMonthKey());
  const [rangeFrom, setRangeFrom] = useState(() => `${currentMonthKey()}-01`);
  const [rangeTo, setRangeTo] = useState(() => new Date().toISOString().slice(0, 10));

  useEffect(() => {
    void (async () => {
      setLoading(true);
      try {
        const [led, cats, emps, wlogs, ps, advs, fAssets, flogs, reimb, saleOvs, sRevs] =
          await Promise.all([
            listLedgerEntries(),
            listCategories({ includeArchived: true }),
            listEmployees({ includeInactive: true }),
            listWorkLogs(),
            listAllWorkPeriodSummaries(),
            listSalaryAdvances(),
            listFleetAssets({ includeInactive: true }),
            listFleetLogs(),
            listReimbursements(),
            listFuelSaleOverrides().catch(() => ({} as Record<string, FuelSaleOverride>)),
            listEmployeeSalaryReviews().catch(() => [] as FaEmployeeSalaryReview[]),
          ]);
        const syncRes = await syncAccruedPayerReimbursements({
          reimbursements: reimb,
          categories: cats,
        }).catch(() => null);
        const effectiveLed =
          syncRes && syncRes.syncedCount > 0
            ? [
                ...led,
                ...syncRes.createdLedgerEntries.filter(
                  (row) => !led.some((existing) => existing.id === row.id),
                ),
              ]
            : led;
        setLedger(effectiveLed);
        setCategories(cats);
        setEmployees(emps);
        setWorkLogs(wlogs);
        setPeriodSummaries(ps);
        setAdvances(advs);
        setFleetAssets(fAssets);
        setFleetLogs(flogs);
        setSalaryReviews(sRevs);
        setFuelSaleOverrides(saleOvs);
        setPendingReimb(reimb.filter((r) => r.status === 'pending').length);

        const payrollLed = buildPayrollLedgerEntries({
          employees: emps,
          workLogs: wlogs,
          periodSummaries: ps,
          salaryReviews: sRevs,
          categories: cats,
        });
        const allDates = [
          ...effectiveLed.map((e) => e.date),
          ...payrollLed.map((e) => e.date),
          ...wlogs.map((w) => w.workDate),
          ...flogs.map((f) => `${getFleetLogMonth(f)}-01`),
        ];
        const bestMonth = defaultActiveMonth(allDates, currentMonthKey());
        setMonthKey(bestMonth);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'โหลดแดชบอร์ดไม่สำเร็จ');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const payrollLedgerEntries = useMemo(
    () =>
      buildPayrollLedgerEntries({
        employees,
        workLogs,
        periodSummaries,
        salaryReviews,
        categories,
      }),
    [employees, workLogs, periodSummaries, salaryReviews, categories],
  );

  const excavatorLedgerEntries = useMemo(
    () =>
      buildExcavatorLedgerEntries({
        fleetAssets,
        fleetLogs,
        employees,
        periodSummaries,
        categories,
      }),
    [fleetAssets, fleetLogs, employees, periodSummaries, categories],
  );

  const mergedLedger = useMemo(
    () =>
      mergeLedgerWithExcavator(
        mergeLedgerWithPayroll(ledger, payrollLedgerEntries, categories),
        excavatorLedgerEntries,
        categories,
      ),
    [ledger, payrollLedgerEntries, excavatorLedgerEntries, categories],
  );

  const monthOptions = useMemo(() => {
    const allDates = [
      ...mergedLedger.map((e) => e.date),
      ...workLogs.map((w) => w.workDate),
      ...fleetLogs.map((f) => `${getFleetLogMonth(f)}-01`),
    ];
    return collectMonthKeys(allDates, currentMonthKey());
  }, [mergedLedger, workLogs, fleetLogs]);

  useEffect(() => {
    if (!isGoldenMoleFuelSalesMonth(monthKey)) {
      setGmFuelRecords([]);
      return;
    }
    let cancelled = false;
    void listGoldenMoleFuelRecords(monthKey)
      .then((rows) => {
        if (!cancelled) setGmFuelRecords(rows);
      })
      .catch(() => {
        if (!cancelled) setGmFuelRecords([]);
      });
    return () => {
      cancelled = true;
    };
  }, [monthKey]);

  const fuelPurchaseTimeline = useMemo(
    () => buildFuelPurchasePriceTimeline(ledger),
    [ledger],
  );

  const fuelSalesSummary = useMemo(() => {
    if (!isGoldenMoleFuelSalesMonth(monthKey)) return null;
    const monthRecords = gmFuelRecords.filter((r) => r.date.startsWith(monthKey));
    const resolved = resolveFuelSales(monthRecords, fuelPurchaseTimeline, fuelSaleOverrides);
    return summarizeFuelSales(resolved);
  }, [monthKey, gmFuelRecords, fuelPurchaseTimeline, fuelSaleOverrides]);

  const overview = useMemo(
    () =>
      buildMonthlyOverview({
        monthKey,
        ledger: mergedLedger,
        categories,
        employees,
        workLogs,
        periodSummaries,
        advances,
        salaryReviews,
        fleetAssets,
        fleetLogs,
        fuelSalesAmount: fuelSalesSummary?.totalAmount ?? 0,
        fuelSalesLiters: fuelSalesSummary?.totalLiters ?? 0,
      }),
    [
      monthKey,
      mergedLedger,
      categories,
      employees,
      workLogs,
      periodSummaries,
      advances,
      salaryReviews,
      fleetAssets,
      fleetLogs,
      fuelSalesSummary,
    ],
  );

  const rangeLedger = useMemo(
    () => mergedLedger.filter((e) => e.source !== 'fleet' && inRange(e.date, rangeFrom, rangeTo)),
    [mergedLedger, rangeFrom, rangeTo],
  );
  const rangeTotals = useMemo(() => sumLedgerTotals(rangeLedger), [rangeLedger]);
  const rangeFleetCost = useMemo(
    () =>
      fleetLogs
        .filter((f) => inRange(f.workDate, rangeFrom, rangeTo))
        .reduce((s, f) => {
          const meta = parseFleetLogMeta(f.driverName);
          if (meta.kind === 'excavator_owner_advance') return s - (Number(f.totalCost) || 0);
          const driverWage = meta.kind === 'excavator_daily' ? meta.driverWage : 0;
          return s + f.totalCost + driverWage;
        }, 0),
    [fleetLogs, rangeFrom, rangeTo],
  );

  const allLedgerTotals = useMemo(() => sumLedgerTotals(mergedLedger), [mergedLedger]);

  const onMonthChange = (value: string) => {
    if (!isMonthKey(value)) return;
    setMonthKey(value);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-ink">
            สรุปภาพรวมค่าใช้จ่ายและผลการดำเนินงาน
          </h2>
          <p className="mt-1 text-sm text-muted">
            ยินดีต้อนรับ {user?.displayName} · คำนวณอัตโนมัติจากทุกหน้าแบบเรียลไทม์ (ไม่นับข้อมูลซ้ำ)
          </p>
        </div>

        <Card className="w-full space-y-3 p-3 lg:max-w-xl">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="โหมดช่วงเวลา">
            <Button
              type="button"
              role="tab"
              aria-selected={periodMode === 'month'}
              variant={periodMode === 'month' ? 'primary' : 'ghost'}
              className="min-h-11 flex-1 sm:flex-initial"
              onClick={() => setPeriodMode('month')}
            >
              รายเดือน (ภาพรวมครบทุกหมวด)
            </Button>
            <Button
              type="button"
              role="tab"
              aria-selected={periodMode === 'range'}
              variant={periodMode === 'range' ? 'primary' : 'ghost'}
              className="min-h-11"
              onClick={() => setPeriodMode('range')}
            >
              ช่วงวันที่
            </Button>
          </div>

          {periodMode === 'month' ? (
            <Field id="dash-month" label="ประจำเดือน">
              <div className="flex flex-nowrap items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  className="min-h-11 min-w-11 shrink-0 px-0"
                  aria-label="เดือนก่อนหน้า"
                  onClick={() => onMonthChange(shiftMonth(monthKey, -1))}
                >
                  ‹
                </Button>
                <Select
                  id="dash-month"
                  className="w-auto min-w-0 flex-1 sm:max-w-[16rem]"
                  value={monthOptions.includes(monthKey) ? monthKey : monthOptions[0] || monthKey}
                  onChange={(e) => onMonthChange(e.target.value)}
                >
                  {!monthOptions.includes(monthKey) ? (
                    <option value={monthKey}>{formatMonthLabel(monthKey)}</option>
                  ) : null}
                  {monthOptions.map((m) => (
                    <option key={m} value={m}>
                      {formatMonthLabel(m)}
                    </option>
                  ))}
                </Select>
                <Button
                  type="button"
                  variant="secondary"
                  className="min-h-11 min-w-11 shrink-0 px-0"
                  aria-label="เดือนถัดไป"
                  disabled={
                    shiftMonth(monthKey, 1) > currentMonthKey() &&
                    !monthOptions.includes(shiftMonth(monthKey, 1))
                  }
                  onClick={() => onMonthChange(shiftMonth(monthKey, 1))}
                >
                  ›
                </Button>
              </div>
            </Field>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="dash-from" label="ตั้งแต่">
                <Input
                  id="dash-from"
                  type="date"
                  value={rangeFrom}
                  max={rangeTo || undefined}
                  onChange={(e) => setRangeFrom(e.target.value)}
                />
              </Field>
              <Field id="dash-to" label="ถึงวันที่">
                <Input
                  id="dash-to"
                  type="date"
                  value={rangeTo}
                  min={rangeFrom || undefined}
                  onChange={(e) => setRangeTo(e.target.value)}
                />
              </Field>
            </div>
          )}
        </Card>
      </div>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {loading ? <p className="text-sm text-muted">กำลังโหลดภาพรวม…</p> : null}

      {periodMode === 'range' ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Link to="/ledger" className="block">
            <Card className="h-full p-5 hover:border-accent/40">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">
                รายรับ ({formatThaiShortDate(rangeFrom)} → {formatThaiShortDate(rangeTo)})
              </p>
              <p className="mt-3 text-2xl font-semibold tabular-nums text-ink">
                {formatMoney(rangeTotals.incomeTotal)} <span className="text-sm font-normal text-muted">บาท</span>
              </p>
            </Card>
          </Link>
          <Link to="/ledger" className="block">
            <Card className="h-full p-5 hover:border-accent/40">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">รายจ่ายสมุดบัญชี</p>
              <p className="mt-3 text-2xl font-semibold tabular-nums text-ink">
                {formatMoney(rangeTotals.expenseTotal)} <span className="text-sm font-normal text-muted">บาท</span>
              </p>
            </Card>
          </Link>
          <Link to="/fleet" className="block">
            <Card className="h-full p-5 hover:border-accent/40">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">ต้นทุนรถแมคโครและรถดั๊ม</p>
              <p className="mt-3 text-2xl font-semibold tabular-nums text-ink">
                {formatMoney(rangeFleetCost)} <span className="text-sm font-normal text-muted">บาท</span>
              </p>
            </Card>
          </Link>
          <Link to="/reimbursements" className="block">
            <Card className="h-full p-5 hover:border-accent/40">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">รออนุมัติเบิก</p>
              <p className="mt-3 text-2xl font-semibold tabular-nums text-ink">
                {pendingReimb} <span className="text-sm font-normal text-muted">รายการ</span>
              </p>
            </Card>
          </Link>
        </div>
      ) : (
        <>
          {/* Top 5 Executive KPI Cards matching Sheet 1 สรุปภาพรวม */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <Card className="border-slate-300 p-5 text-black sm:col-span-2 xl:col-span-1">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-900">
                ยอดรวมค่าใช้จ่ายทั้งสิ้น
              </p>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-black">
                {formatMoney(overview.grandTotal)}
              </p>
              <p className="mt-1 text-xs text-slate-800">
                {formatMonthLabel(monthKey)} · เฉลี่ย {formatMoney(overview.grandTotal / overview.daysCount)} / วัน
              </p>
            </Card>

            <Link to={`/payroll?month=${encodeURIComponent(monthKey)}`} className="block">
              <Card className="h-full p-5 transition-colors hover:border-accent/40">
                <p className="text-xs font-medium uppercase tracking-wide text-muted">ค่าแรง & เงินเดือน</p>
                <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">
                  {formatMoney(overview.payroll.totalEarnings)}
                </p>
                <p className="mt-1 text-xs text-muted">
                  {overview.payroll.totalPeople} คน · {formatMoney(overview.payroll.totalDays)} วัน
                </p>
              </Card>
            </Link>

            <Link to={`/fleet?month=${encodeURIComponent(monthKey)}`} className="block">
              <Card className="h-full p-5 transition-colors hover:border-accent/40">
                <p className="text-xs font-medium uppercase tracking-wide text-muted">ต้นทุนรถแมคโครและรถดั๊ม</p>
                <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">
                  {formatMoney(overview.fleet.totalCost)}
                </p>
                <p className="mt-1 text-xs text-muted">
                  รถขุด {overview.fleet.excavator.machineCount} คัน (ค่าเช่า + ค่าคนขับ + OT) + รถบรรทุก
                </p>
              </Card>
            </Link>

            <Link to={`/fuel?month=${encodeURIComponent(monthKey)}`} className="block">
              <Card className="h-full p-5 transition-colors hover:border-accent/40">
                <p className="text-xs font-medium uppercase tracking-wide text-muted">
                  {overview.fuel.salesOutAmount > 0 ? 'ค่าน้ำมันเชื้อเพลิง (ซื้อสุทธิ)' : 'ค่าน้ำมันเชื้อเพลิง (รวม)'}
                </p>
                <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">
                  {formatMoney(overview.fuel.netAmount)}
                </p>
                <p className="mt-1 text-xs text-muted">
                  {overview.fuel.salesOutAmount > 0
                    ? `สุทธิ ${formatMoney(overview.fuel.netLiters)} ลิตร · ขายออก ${formatMoney(overview.fuel.salesOutAmount)} บ.`
                    : `${formatMoney(overview.fuel.totalLiters)} ลิตร · ${overview.fuel.count} รายการ`}
                </p>
              </Card>
            </Link>

            <Link to={`/ledger?month=${encodeURIComponent(monthKey)}`} className="block">
              <Card className="h-full p-5 transition-colors hover:border-accent/40">
                <p className="text-xs font-medium uppercase tracking-wide text-muted">ค่าใช้จ่ายทั่วไป แยกหมวด</p>
                <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">
                  {formatMoney(overview.general.totalAmount)}
                </p>
                <p className="mt-1 text-xs text-muted">
                  {overview.general.count} รายการ · {overview.general.byCategory.length} หมวดหมู่
                </p>
              </Card>
            </Link>
          </div>

          {/* Row 1 Breakdown: Payroll + Fleet */}
          <div className="grid gap-6 xl:grid-cols-2">
            <Card className="min-w-0 overflow-hidden p-0">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-ink">ค่าตอบแทนบุคลากร · {formatMonthLabel(monthKey)}</h3>
                  <p className="text-xs text-muted">ดึงจากตารางคนงานรายวัน (ไม่รวมคนขับรถแม็คโคร) และพนักงานประจำรายเดือน</p>
                </div>
                <Link to={`/payroll?month=${encodeURIComponent(monthKey)}`} className="shrink-0 whitespace-nowrap text-xs font-medium text-accent hover:underline">
                  เปิดหน้าเงินเดือน →
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-xs sm:text-sm">
                  <thead className="border-b border-border bg-slate-50 text-xs text-muted">
                    <tr>
                      <th className="whitespace-nowrap px-3 py-2 font-medium">หมวดหมู่ค่าตอบแทน</th>
                      <th className="whitespace-nowrap px-3 py-2 font-medium">งวด</th>
                      <th className="whitespace-nowrap px-3 py-2 text-right font-medium">คน</th>
                      <th className="whitespace-nowrap px-3 py-2 text-right font-medium">วัน</th>
                      <th className="whitespace-nowrap px-3 py-2 text-right font-medium">รวมเงินได้</th>
                      <th className="whitespace-nowrap px-3 py-2 text-right font-medium">จ่ายสุทธิ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[overview.payroll.dailyP1, overview.payroll.dailyP2, overview.payroll.monthly].map((row) => (
                      <tr key={row.label} className="border-b border-border">
                        <td className="px-3 py-2 font-medium text-ink">{row.label}</td>
                        <td className="px-3 py-2 text-muted">{row.periodLabel}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{row.peopleCount}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {row.workDays != null ? formatMoney(row.workDays) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatMoney(row.totalEarnings)}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-muted">{formatMoney(row.netPay)}</td>
                      </tr>
                    ))}
                    <tr className="bg-slate-50 font-semibold text-ink">
                      <td className="px-3 py-2.5" colSpan={2}>รวมค่าตอบแทนบุคลากร</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{overview.payroll.totalPeople}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatMoney(overview.payroll.totalDays)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatMoney(overview.payroll.totalEarnings)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatMoney(overview.payroll.totalNetPay)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              {overview.payroll.totalAdvances > 0 ? (
                <p className="border-t border-border bg-slate-50/50 px-4 py-2 text-xs text-muted">
                  หมายเหตุ: รวมเบิกล่วงหน้า {formatMoney(overview.payroll.totalAdvances)} บาท · ภาพรวมใช้ยอดรวมเงินได้ ({formatMoney(overview.payroll.totalEarnings)} บาท) เป็นต้นทุนจริงของเดือน
                </p>
              ) : null}
            </Card>

            <Card className="min-w-0 overflow-hidden p-0">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-ink">ต้นทุนรถแมคโครและรถดั๊ม · {formatMonthLabel(monthKey)}</h3>
                  <p className="text-xs text-muted">ค่าเช่ารถขุด + ค่าคนขับ + OT คนขับรถแม็คโคร + รถบรรทุกเหมาวัน/รายเที่ยว</p>
                </div>
                <Link to={`/fleet?month=${encodeURIComponent(monthKey)}`} className="shrink-0 whitespace-nowrap text-xs font-medium text-accent hover:underline">
                  เปิดหน้าต้นทุนรถ →
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-xs sm:text-sm">
                  <thead className="border-b border-border bg-slate-50 text-xs text-muted">
                    <tr>
                      <th className="whitespace-nowrap px-3 py-2 font-medium">ประเภทเครื่องจักร / ขนส่ง</th>
                      <th className="whitespace-nowrap px-3 py-2 font-medium">รูปแบบ</th>
                      <th className="whitespace-nowrap px-3 py-2 text-right font-medium">เฉลี่ย</th>
                      <th className="whitespace-nowrap px-3 py-2 text-right font-medium">รวมเป็นเงิน</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      overview.fleet.excavator,
                      overview.fleet.truckDailyP1,
                      overview.fleet.truckDailyP2,
                      overview.fleet.truckTrips,
                    ].map((row) => (
                      <tr key={row.label} className="border-b border-border">
                        <td className="px-3 py-2 font-medium text-ink">{row.label}</td>
                        <td className="px-3 py-2 text-muted">
                          {row.unitLabel === 'เที่ยว' && row.units > 0
                            ? `${row.detail} (${formatMoney(row.units)} เที่ยว)`
                            : row.detail}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-muted">
                          {row.avgRate > 0 ? formatMoney(row.avgRate) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatMoney(row.totalCost)}</td>
                      </tr>
                    ))}
                    <tr className="bg-slate-50 font-semibold text-ink">
                      <td className="px-3 py-2.5" colSpan={2}>รวมต้นทุนรถแมคโครและรถดั๊ม</td>
                      <td className="px-3 py-2.5 text-right">—</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatMoney(overview.fleet.totalCost)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              {overview.fleet.excavator.driverOtAmount > 0 ||
              overview.fleet.excavator.refDriverWage > 0 ||
              overview.fleet.excavator.ownerAdvance > 0 ? (
                <p className="border-t border-border bg-slate-50/50 px-4 py-2 text-xs text-muted">
                  รวมในยอดรถขุดแล้ว: ค่าเช่ารถ {formatMoney(overview.fleet.excavator.rentalCost)} บาท
                  {overview.fleet.excavator.ownerAdvance > 0
                    ? ` − หักสำรองจ่ายเจ้าของรถ ${formatMoney(overview.fleet.excavator.ownerAdvance)} บาท`
                    : null}
                  {overview.fleet.excavator.refDriverWage > 0
                    ? ` + ค่าคนขับรถขุด ${formatMoney(overview.fleet.excavator.refDriverWage)} บาท`
                    : null}
                  {overview.fleet.excavator.driverOtAmount > 0
                    ? ` + OT คนขับ ${formatMoney(overview.fleet.excavator.driverOtAmount)} บาท (${formatMoney(overview.fleet.excavator.driverOtHours)} ชม.)`
                    : null}
                  {' · ไม่นับซ้ำในหมวดค่าแรงคนงานรายวัน'}
                </p>
              ) : null}
            </Card>
          </div>

          {/* Row 2 Breakdown: General Expense Categories + Cost Structure Ranking */}
          <div className="grid gap-6 xl:grid-cols-2">
            <Card className="min-w-0 overflow-hidden p-0">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-ink">ค่าใช้จ่ายทั่วไปแยกหมวดหมู่ · {formatMonthLabel(monthKey)}</h3>
                  <p className="text-xs text-muted">ดึงจากหน้ารายรับ-รายจ่าย (ไม่รวมหมวดน้ำมันที่แยกสรุปแล้ว)</p>
                </div>
                <Link to={`/ledger?month=${encodeURIComponent(monthKey)}`} className="shrink-0 whitespace-nowrap text-xs font-medium text-accent hover:underline">
                  ดูทั้งหมด →
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-xs sm:text-sm">
                  <thead className="border-b border-border bg-slate-50 text-xs text-muted">
                    <tr>
                      <th className="whitespace-nowrap px-3 py-2 font-medium">หมวดหมู่</th>
                      <th className="whitespace-nowrap px-3 py-2 text-right font-medium">รายการ</th>
                      <th className="whitespace-nowrap px-3 py-2 text-right font-medium">สัดส่วน</th>
                      <th className="whitespace-nowrap px-3 py-2 text-right font-medium">ยอดรวม (บาท)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.general.byCategory.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-muted">
                          ยังไม่มีค่าใช้จ่ายทั่วไปในเดือนนี้
                        </td>
                      </tr>
                    ) : (
                      overview.general.byCategory.map((cat) => (
                        <tr key={cat.categoryId} className="border-b border-border hover:bg-slate-50/60">
                          <td className="px-3 py-2">
                            <Link
                              to={`/ledger?month=${encodeURIComponent(monthKey)}&category=${encodeURIComponent(cat.categoryId)}`}
                              className="font-medium text-ink hover:underline"
                            >
                              {cat.categoryName}
                            </Link>
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-muted">{cat.count}</td>
                          <td className="px-3 py-2 text-right tabular-nums text-muted">{pct(cat.share)}</td>
                          <td className="px-3 py-2 text-right tabular-nums font-medium">{formatMoney(cat.amount)}</td>
                        </tr>
                      ))
                    )}
                    <tr className="bg-slate-50 font-semibold text-ink">
                      <td className="px-3 py-2.5">รวมค่าใช้จ่ายทั่วไปทั้งสิ้น</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{overview.general.count}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">100.0%</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatMoney(overview.general.totalAmount)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </Card>

            <Card className="min-w-0 overflow-hidden p-0">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-ink">จัดอันดับโครงสร้างต้นทุนหลัก · {formatMonthLabel(monthKey)}</h3>
                  <p className="text-xs text-muted">สัดส่วนและค่าเฉลี่ยต่อวัน ({overview.daysCount} วัน)</p>
                </div>
                <Link to={`/fuel?month=${encodeURIComponent(monthKey)}`} className="shrink-0 whitespace-nowrap text-xs font-medium text-accent hover:underline">
                  เปิดหน้าน้ำมัน →
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-xs sm:text-sm">
                  <thead className="border-b border-border bg-slate-50 text-xs text-muted">
                    <tr>
                      <th className="whitespace-nowrap px-3 py-2 font-medium">อันดับ</th>
                      <th className="whitespace-nowrap px-3 py-2 font-medium">หมวดหมู่หลัก</th>
                      <th className="whitespace-nowrap px-3 py-2 text-right font-medium">จำนวนเงิน</th>
                      <th className="whitespace-nowrap px-3 py-2 text-right font-medium">สัดส่วน</th>
                      <th className="whitespace-nowrap px-3 py-2 text-right font-medium">เฉลี่ย/วัน</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.rankings.map((row) => (
                      <tr key={row.key} className="border-b border-border hover:bg-slate-50/60">
                        <td className="px-3 py-2 whitespace-nowrap text-muted">อันดับ {row.rank}</td>
                        <td className="px-3 py-2">
                          <Link to={row.to} className="font-medium text-ink hover:underline">
                            {row.label}
                          </Link>
                          <p className="text-xs text-muted">{row.note}</p>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums font-medium">{formatMoney(row.amount)}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-muted">{pct(row.share)}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-muted">{formatMoney(row.avgPerDay)}</td>
                      </tr>
                    ))}
                    <tr className="bg-slate-50 font-semibold text-ink">
                      <td className="px-3 py-2.5" colSpan={2}>รวมค่าใช้จ่ายดำเนินงานทั้งสิ้น</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatMoney(overview.grandTotal)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">100.0%</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {formatMoney(overview.grandTotal / overview.daysCount)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          {/* Account cash balance & Reimbursements */}
          <div className="grid gap-4 sm:grid-cols-2">
            <Link to="/ledger" className="block">
              <Card className="border-accent/30 bg-sky-50/60 p-5 transition-colors hover:border-accent/50">
                <p className="text-xs font-medium uppercase tracking-wide text-muted">
                  เงินคงเหลือในสมุดบัญชีสะสม (ทุกเดือน)
                </p>
                <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">
                  {formatMoney(allLedgerTotals.incomeTotal - allLedgerTotals.expenseTotal)}
                  <span className="ml-2 text-sm font-normal text-muted">บาท</span>
                </p>
                <p className="mt-1 text-xs text-muted">
                  รายรับรวม {formatMoney(allLedgerTotals.incomeTotal)} − รายจ่ายรวม {formatMoney(allLedgerTotals.expenseTotal)}
                </p>
              </Card>
            </Link>
            <Link to="/reimbursements" className="block">
              <Card className="p-5 transition-colors hover:border-accent/40">
                <p className="text-xs font-medium uppercase tracking-wide text-muted">รออนุมัติเบิกสำรองจ่าย</p>
                <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">
                  {pendingReimb} <span className="text-sm font-normal text-muted">รายการ</span>
                </p>
                <p className="mt-1 text-xs text-muted">คลิกเพื่อตรวจสอบและอนุมัติรายการสำรองจ่าย</p>
              </Card>
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
