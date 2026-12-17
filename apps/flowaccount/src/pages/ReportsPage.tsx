import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import TeamExpensesReportSheet, {
  type TeamReportFilter,
} from '../components/reports/TeamExpensesReportSheet';
import TotalExpensesReportSheet from '../components/reports/TotalExpensesReportSheet';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import Field from '../components/ui/Field';
import Select from '../components/ui/Select';
import { listCategories } from '../data/categories';
import { listEmployees } from '../data/employees';
import { listFleetAssets } from '../data/fleetAssets';
import { listFleetLogs } from '../data/fleetLogs';
import { listFuelSaleOverrides } from '../data/fuelSaleOverrides';
import { listGoldenMoleFuelRecords } from '../data/goldenMoleFuel';
import { listLedgerEntries } from '../data/ledger';
import { syncAccruedPayerReimbursements } from '../data/reimbursements';
import { listSalaryAdvances } from '../data/salaryAdvances';
import { listEmployeeSalaryReviews } from '../data/salaryReviews';
import { listWorkLogs } from '../data/workLogs';
import { listAllWorkPeriodSummaries } from '../data/workPeriodSummaries';
import { getFleetLogMonth } from '../lib/fleetMeta';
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
  isMonthKey,
  shiftMonth,
} from '../lib/ledgerMonth';
import { buildMonthlyReportData } from '../lib/monthlyReport';
import { buildPayrollLedgerEntries } from '../lib/payrollLedger';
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

type ReportTab = 'total' | 'teams' | 'both';
type ReportPrintOrientation = 'portrait' | 'landscape';

function formatPrintTimestamp(now = new Date()): string {
  return new Intl.DateTimeFormat('th-TH', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(now);
}

export default function ReportsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlMonth = searchParams.get('month') || '';
  const urlTab = searchParams.get('tab');

  const [reportTab, setReportTab] = useState<ReportTab>(() =>
    urlTab === 'teams' || urlTab === 'both' ? urlTab : 'total',
  );
  const [monthKey, setMonthKey] = useState(() =>
    isMonthKey(urlMonth) ? urlMonth : currentMonthKey(),
  );
  const [teamFilter, setTeamFilter] = useState<TeamReportFilter>('all');
  const [includeUnassigned, setIncludeUnassigned] = useState(false);
  const [printOrientation, setPrintOrientation] = useState<ReportPrintOrientation>('portrait');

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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    void (async () => {
      setLoading(true);
      setError('');
      try {
        const [led, cats, emps, wlogs, ps, advs, fAssets, flogs, saleOvs, sRevs] =
          await Promise.all([
            listLedgerEntries(),
            listCategories({ includeArchived: true }),
            listEmployees({ includeInactive: true }),
            listWorkLogs(),
            listAllWorkPeriodSummaries(),
            listSalaryAdvances(),
            listFleetAssets({ includeInactive: true }),
            listFleetLogs(),
            listFuelSaleOverrides().catch(() => ({} as Record<string, FuelSaleOverride>)),
            listEmployeeSalaryReviews().catch(() => [] as FaEmployeeSalaryReview[]),
          ]);
        const syncRes = await syncAccruedPayerReimbursements({ categories: cats }).catch(
          () => null,
        );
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

        if (!isMonthKey(urlMonth)) {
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
          setMonthKey(defaultActiveMonth(allDates, currentMonthKey()));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'โหลดข้อมูลรายงานไม่สำเร็จ');
      } finally {
        setLoading(false);
      }
    })();
  }, [urlMonth]);

  const monthOptions = useMemo(() => {
    const payrollLed = buildPayrollLedgerEntries({
      employees,
      workLogs,
      periodSummaries,
      salaryReviews,
      categories,
    });
    const allDates = [
      ...ledger.map((e) => e.date),
      ...payrollLed.map((e) => e.date),
      ...workLogs.map((w) => w.workDate),
      ...fleetLogs.map((f) => `${getFleetLogMonth(f)}-01`),
    ];
    return collectMonthKeys(allDates, currentMonthKey());
  }, [ledger, employees, workLogs, periodSummaries, salaryReviews, categories, fleetLogs]);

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

  const reportData = useMemo(
    () =>
      buildMonthlyReportData({
        monthKey,
        ledger,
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
      ledger,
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

  const printedAtLabel = useMemo(() => formatPrintTimestamp(), []);

  useEffect(() => {
    const prevTitle = document.title;
    const label = formatMonthLabel(monthKey).replace(/\s+/g, '-');
    const prefix =
      reportTab === 'teams'
        ? 'รายงานรายจ่ายแยกทีม'
        : reportTab === 'both'
          ? 'ชุดรายงานรายจ่ายประจำเดือน'
          : 'รายงานรวมรายจ่ายทั้งหมด';
    document.title = `${prefix}-${label}`;
    return () => {
      document.title = prevTitle;
    };
  }, [monthKey, reportTab]);

  const updateUrl = (nextMonth: string, nextTab: ReportTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('month', nextMonth);
    if (nextTab === 'total') next.delete('tab');
    else next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };

  const onMonthChange = (value: string) => {
    if (!isMonthKey(value)) return;
    setMonthKey(value);
    updateUrl(value, reportTab);
  };

  const onTabChange = (nextTab: ReportTab) => {
    setReportTab(nextTab);
    updateUrl(monthKey, nextTab);
  };

  const canGoNext =
    shiftMonth(monthKey, 1) <= currentMonthKey() || monthOptions.includes(shiftMonth(monthKey, 1));
  const isLandscape = printOrientation === 'landscape';
  const pageCss = isLandscape
    ? '@media print { @page { size: A4 landscape; margin: 10mm; } }'
    : '@media print { @page { size: A4 portrait; margin: 12mm; } }';

  return (
    <div
      className={`mx-auto ${isLandscape ? 'max-w-7xl' : 'max-w-6xl'} space-y-6 print:max-w-none print:space-y-0`}
    >
      <style data-reports-page-size={printOrientation}>{pageCss}</style>

      <div className="flex flex-wrap items-end justify-between gap-4 print:hidden">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-ink">
            รายงานประจำเดือน (สำหรับพิมพ์เก็บเข้าแฟ้ม)
          </h2>
          <p className="mt-1 text-sm text-muted">
            จัดรูปแบบมาตรฐานกระดาษ A4 (เลือกพิมพ์ได้ทั้งแนวตั้งและแนวนอน) · คำนวณยอดตรงกับแดชบอร์ดและสมุดบัญชี 100%
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="เลือกแนวกระดาษสำหรับพิมพ์"
            className="inline-flex items-center rounded-lg border border-slate-300 bg-slate-100 p-0.5"
          >
            <button
              type="button"
              aria-pressed={!isLandscape}
              onClick={() => setPrintOrientation('portrait')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                !isLandscape ? 'bg-accent text-white shadow-sm' : 'text-slate-700 hover:text-ink'
              }`}
            >
              <span
                className="inline-block h-3.5 w-2.5 rounded-[2px] border-[1.5px] border-current"
                aria-hidden
              />
              แนวตั้ง (A4)
            </button>
            <button
              type="button"
              aria-pressed={isLandscape}
              onClick={() => setPrintOrientation('landscape')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                isLandscape ? 'bg-accent text-white shadow-sm' : 'text-slate-700 hover:text-ink'
              }`}
            >
              <span
                className="inline-block h-2.5 w-3.5 rounded-[2px] border-[1.5px] border-current"
                aria-hidden
              />
              แนวนอน (A4)
            </button>
          </div>
          <Button type="button" onClick={() => window.print()}>
            <Printer size={16} aria-hidden />
            พิมพ์รายงาน / บันทึก PDF
          </Button>
        </div>
      </div>

      <Card className="space-y-4 p-4 print:hidden">
        <div
          className="flex flex-wrap gap-2 border-b border-border pb-3"
          role="tablist"
          aria-label="เลือกรูปแบบรายงาน"
        >
          <Button
            type="button"
            role="tab"
            aria-selected={reportTab === 'total'}
            variant={reportTab === 'total' ? 'primary' : 'secondary'}
            onClick={() => onTabChange('total')}
          >
            1. รายงานรวมรายจ่ายทั้งหมด
          </Button>
          <Button
            type="button"
            role="tab"
            aria-selected={reportTab === 'teams'}
            variant={reportTab === 'teams' ? 'primary' : 'secondary'}
            onClick={() => onTabChange('teams')}
          >
            2. รายจ่ายแยกทีม A / B / A และ B
          </Button>
          <Button
            type="button"
            role="tab"
            aria-selected={reportTab === 'both'}
            variant={reportTab === 'both' ? 'primary' : 'secondary'}
            onClick={() => onTabChange('both')}
          >
            พิมพ์ครบทั้งชุด (1 + 2)
          </Button>
        </div>

        <div className="flex flex-wrap items-end gap-4">
          <div className="min-w-[240px]">
            <Field id="rep-month" label="ประจำเดือน">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  className="min-h-11 min-w-11 px-0"
                  aria-label="เดือนก่อนหน้า"
                  onClick={() => onMonthChange(shiftMonth(monthKey, -1))}
                >
                  ‹
                </Button>
                <Select
                  id="rep-month"
                  value={monthOptions.includes(monthKey) ? monthKey : monthOptions[0] || monthKey}
                  onChange={(e) => onMonthChange(e.target.value)}
                  aria-label="เลือกเดือนรายงาน"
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
                  className="min-h-11 min-w-11 px-0"
                  aria-label="เดือนถัดไป"
                  disabled={!canGoNext}
                  onClick={() => onMonthChange(shiftMonth(monthKey, 1))}
                >
                  ›
                </Button>
              </div>
            </Field>
          </div>

          {reportTab === 'teams' || reportTab === 'both' ? (
            <>
              <div className="min-w-[240px]">
                <Field id="rep-team-filter" label="ตัวเลือกแสดงผลทีม">
                  <Select
                    id="rep-team-filter"
                    value={teamFilter}
                    onChange={(e) => setTeamFilter(e.target.value as TeamReportFilter)}
                    aria-label="กรองทีมสำหรับพิมพ์"
                  >
                    <option value="all">ครบทุกทีม (ทีม A · ทีม B · ทีม A และ B)</option>
                    <option value="A">เฉพาะทีม A (รวมส่วนแบ่ง A และ B 50%)</option>
                    <option value="B">เฉพาะทีม B (รวมส่วนแบ่ง A และ B 50%)</option>
                    <option value="AB">เฉพาะรายการร่วม ทีม A และ B</option>
                  </Select>
                </Field>
              </div>
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  className="size-4 accent-sky-700"
                  checked={includeUnassigned}
                  onChange={(e) => setIncludeUnassigned(e.target.checked)}
                />
                แนบรายการส่วนกลาง / ไม่ระบุทีมท้ายรายงาน
              </label>
            </>
          ) : null}
        </div>
      </Card>

      {error ? <p className="text-sm text-destructive print:hidden">{error}</p> : null}

      {loading ? (
        <Card className="p-6 text-sm text-muted print:hidden">กำลังประมวลผลข้อมูลรายงานประจำเดือน…</Card>
      ) : (
        <div className="space-y-8 print:space-y-0">
          {reportTab === 'total' || reportTab === 'both' ? (
            <TotalExpensesReportSheet
              report={reportData}
              printedAtLabel={printedAtLabel}
              printedBy={user?.displayName}
              orientation={printOrientation}
            />
          ) : null}

          {reportTab === 'teams' || reportTab === 'both' ? (
            <TeamExpensesReportSheet
              report={reportData}
              teamFilter={teamFilter}
              includeUnassigned={includeUnassigned}
              printedAtLabel={printedAtLabel}
              printedBy={user?.displayName}
              pageBreakBefore={reportTab === 'both'}
              orientation={printOrientation}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
