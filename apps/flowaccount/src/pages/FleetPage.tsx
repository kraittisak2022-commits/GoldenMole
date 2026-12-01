import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Calendar, ExternalLink, RefreshCw } from 'lucide-react';
import { calcFleetCost, calcFleetMargin } from '../calc/fleet';
import { listCategories } from '../data/categories';
import { listEmployees } from '../data/employees';
import { listFleetAssets, saveFleetAsset } from '../data/fleetAssets';
import { createFleetLog, deleteFleetLog, listFleetLogs, upsertFleetLog } from '../data/fleetLogs';
import { canSyncGoldenMoleFleetMonth, syncGoldenMoleFleetMonth } from '../data/goldenMoleFleet';
import { listAllWorkPeriodSummaries } from '../data/workPeriodSummaries';
import { resolveExcavatorMachinePaidBy } from '../lib/excavatorLedger';
import {
  classifyFleetAsset,
  encodeFleetLogMeta,
  getFleetLogMonth,
  getTruckTypeLabel,
  parseFleetLogMeta,
} from '../lib/fleetMeta';
import { GOLDENMOLE_FLEET_SYNC_MIN_MONTH_KEY } from '../lib/goldenMoleFleet';
import {
  collectMonthKeys,
  currentMonthKey,
  defaultActiveMonth,
  formatMonthLabel,
  isMonthKey,
  shiftMonth,
} from '../lib/ledgerMonth';
import type { PayHalf } from '../lib/workSchedule';
import type { FaCategory, FaEmployee, FaFleetAsset, FaFleetLog, FaWorkPeriodSummary } from '../types';
import { formatMoney, newId } from '../types';
import { useAuth } from '../auth/AuthProvider';
import ExcavatorMonthlyPanel from '../components/ExcavatorMonthlyPanel';
import TruckRentalPanel from '../components/TruckRentalPanel';
import TruckSlipPanel from '../components/TruckSlipPanel';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import DataTable, { Column } from '../components/ui/DataTable';
import Field from '../components/ui/Field';
import Input from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import MoneyInput from '../components/ui/MoneyInput';
import Select from '../components/ui/Select';

const today = () => new Date().toISOString().slice(0, 10);

type FleetTab = 'trucks' | 'excavators' | 'truck_slip' | 'general';

function parseFleetTab(value: string | null): FleetTab | null {
  if (value === 'trucks' || value === 'excavators' || value === 'truck_slip' || value === 'general') {
    return value;
  }
  return null;
}

export default function FleetPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlMonth = searchParams.get('month') || '';
  const urlTab = parseFleetTab(searchParams.get('tab'));

  const [tab, setTab] = useState<FleetTab>(() => urlTab ?? 'trucks');
  const [monthKey, setMonthKey] = useState(() => (isMonthKey(urlMonth) ? urlMonth : currentMonthKey()));
  const [monthResolved, setMonthResolved] = useState(isMonthKey(urlMonth));
  const [half, setHalf] = useState<PayHalf>('1-15');
  const [slipTruckId, setSlipTruckId] = useState('');

  const [logs, setLogs] = useState<FaFleetLog[]>([]);
  const [assets, setAssets] = useState<FaFleetAsset[]>([]);
  const [categories, setCategories] = useState<FaCategory[]>([]);
  const [employees, setEmployees] = useState<FaEmployee[]>([]);
  const [periodSummaries, setPeriodSummaries] = useState<FaWorkPeriodSummary[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [syncingGm, setSyncingGm] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  const [syncWarning, setSyncWarning] = useState('');
  const [open, setOpen] = useState(false);
  const autoSyncedMonthsRef = useRef<Set<string>>(new Set());

  // Legacy general modal state
  const [assetId, setAssetId] = useState('');
  const [workDate, setWorkDate] = useState(today());
  const [driverName, setDriverName] = useState('');
  const [workDays, setWorkDays] = useState<number | ''>(1);
  const [otAmount, setOtAmount] = useState<number | ''>(0);
  const [incomeAmount, setIncomeAmount] = useState<number | ''>(0);
  const [postToLedger, setPostToLedger] = useState(false);
  const [costCategoryId, setCostCategoryId] = useState('');

  const reload = useCallback(async (opts?: { silent?: boolean; skipAutoSync?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    setError('');
    try {
      const candidateMonth = monthResolved ? monthKey : currentMonthKey();
      if (
        !opts?.skipAutoSync &&
        canSyncGoldenMoleFleetMonth(candidateMonth) &&
        !autoSyncedMonthsRef.current.has(candidateMonth)
      ) {
        autoSyncedMonthsRef.current.add(candidateMonth);
        try {
          await syncGoldenMoleFleetMonth(candidateMonth, { mode: 'auto' });
          setSyncWarning('');
        } catch (syncErr) {
          setSyncWarning(
            syncErr instanceof Error
              ? syncErr.message
              : 'ดึงข้อมูลการใช้รถจากเว็บหลักไม่สำเร็จ',
          );
        }
      }

      let [l, a, c, emps, summaries] = await Promise.all([
        listFleetLogs(),
        listFleetAssets(),
        listCategories(),
        listEmployees({ includeInactive: true }),
        listAllWorkPeriodSummaries(),
      ]);

      const activeMonth = monthResolved
        ? monthKey
        : defaultActiveMonth(
            l.map((row) => `${getFleetLogMonth(row)}-01`),
            currentMonthKey(),
          );
      if (!monthResolved) {
        setMonthKey(activeMonth);
        setMonthResolved(true);
      }

      if (
        !opts?.skipAutoSync &&
        canSyncGoldenMoleFleetMonth(activeMonth) &&
        !autoSyncedMonthsRef.current.has(activeMonth)
      ) {
        autoSyncedMonthsRef.current.add(activeMonth);
        try {
          await syncGoldenMoleFleetMonth(activeMonth, { mode: 'auto' });
          setSyncWarning('');
          [l, a] = await Promise.all([listFleetLogs(), listFleetAssets()]);
        } catch (syncErr) {
          setSyncWarning(
            syncErr instanceof Error
              ? syncErr.message
              : 'ดึงข้อมูลการใช้รถจากเว็บหลักไม่สำเร็จ',
          );
        }
      }

      setLogs(l);
      setAssets(a);
      setEmployees(emps);
      setPeriodSummaries(summaries);
      const expenseCats = c.filter((x) => x.kind === 'expense' || x.kind === 'both');
      setCategories(expenseCats);
      setAssetId((prev) => prev || a[0]?.id || '');
      setCostCategoryId((prev) => prev || expenseCats[0]?.id || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'โหลดข้อมูลรถและเครื่องจักรไม่สำเร็จ');
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, [monthKey, monthResolved]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const monthOptions = useMemo(() => {
    const dates = logs.map((l) => `${getFleetLogMonth(l)}-01`);
    return collectMonthKeys(
      [...dates, GOLDENMOLE_FLEET_SYNC_MIN_MONTH_KEY],
      currentMonthKey(),
    );
  }, [logs]);

  const onMonthChange = (value: string) => {
    if (!isMonthKey(value)) return;
    setSyncMessage('');
    setSyncWarning('');
    setMonthKey(value);
    setMonthResolved(true);
    const next = new URLSearchParams(searchParams);
    next.set('month', value);
    setSearchParams(next, { replace: true });
  };

  const handleManualSync = async () => {
    if (!canSyncGoldenMoleFleetMonth(monthKey)) return;
    setSyncingGm(true);
    setSyncMessage('');
    setSyncWarning('');
    try {
      const res = await syncGoldenMoleFleetMonth(monthKey, { mode: 'force' });
      await reload({ silent: true, skipAutoSync: true });
      setSyncMessage(
        `ดึงข้อมูลการใช้รถจากเว็บหลักประจำเดือน ${formatMonthLabel(monthKey)} แล้ว · รถบรรทุก ${res.stats.truckDayRecords} วัน (${res.stats.activeTruckCount} คัน) · รถแม็คโคร ${res.stats.excavatorDayRecords} วัน (${res.stats.activeExcavatorCount} คัน)`,
      );
    } catch (err) {
      setSyncWarning(
        err instanceof Error ? err.message : 'ดึงข้อมูลการใช้รถจากเว็บหลักไม่สำเร็จ',
      );
    } finally {
      setSyncingGm(false);
    }
  };

  const trucks = useMemo(
    () => assets.filter((a) => !a.inactive && classifyFleetAsset(a) === 'truck'),
    [assets],
  );
  const excavators = useMemo(
    () => assets.filter((a) => !a.inactive && classifyFleetAsset(a) === 'excavator'),
    [assets],
  );
  const generalLogs = useMemo(
    () => logs.filter((l) => parseFleetLogMeta(l.driverName).kind === 'general'),
    [logs],
  );

  const asset = useMemo(() => assets.find((a) => a.id === assetId) || null, [assets, assetId]);
  const previewCost = useMemo(() => {
    if (!asset) return 0;
    return calcFleetCost({
      dailyRate: asset.dailyRate,
      workDays: Number(workDays) || 0,
      otAmount: Number(otAmount) || 0,
    });
  }, [asset, workDays, otAmount]);
  const previewMargin = useMemo(
    () => calcFleetMargin(Number(incomeAmount) || 0, previewCost),
    [incomeAmount, previewCost],
  );

  const submitGeneral = async (e: FormEvent) => {
    e.preventDefault();
    if (!asset) return;
    try {
      const log = await createFleetLog({
        asset,
        workDate,
        driverName,
        workDays: Number(workDays) || 0,
        otAmount: Number(otAmount) || 0,
        incomeAmount: Number(incomeAmount) || 0,
        postToLedger,
        costCategoryId,
        createdBy: user?.username,
      });
      setOpen(false);
      await reload({ silent: true, skipAutoSync: true });
      window.open(`/fleet/${log.id}/statement`, '_blank');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  };

  const handleToggleTruckDay = async (input: {
    truck: FaFleetAsset;
    workDate: string;
    existing?: FaFleetLog;
    nextCost: number;
  }) => {
    setBusy(true);
    setError('');
    try {
      if (input.nextCost <= 0 && input.existing) {
        await deleteFleetLog(input.existing.id);
      } else if (input.nextCost > 0) {
        const ttype = getTruckTypeLabel(input.truck);
        await upsertFleetLog({
          id: input.existing?.id || `flog-td-${input.workDate}-${input.truck.id.replace('fleet-truck-', '')}`,
          workDate: input.workDate,
          assetId: input.truck.id,
          driverName: encodeFleetLogMeta({ kind: 'truck_daily', truckType: ttype, paid: false, note: '' }),
          workDays: 1,
          totalCost: input.nextCost,
          dailyRateSnapshot: input.truck.dailyRate,
          assetNameSnapshot: input.truck.name,
        });
      }
      await reload({ silent: true, skipAutoSync: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกวันวิ่งรถบรรทุกไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleAddTrip = async (input: {
    truck: FaFleetAsset;
    workDate: string;
    periodKey: string;
    driver: string;
    route: string;
    trips: number;
    ratePerTrip: number;
    advance: number;
    note: string;
  }) => {
    setBusy(true);
    setError('');
    try {
      await upsertFleetLog({
        id: newId('flog-tt'),
        workDate: input.workDate,
        assetId: input.truck.id,
        driverName: encodeFleetLogMeta({
          kind: 'truck_trip',
          periodKey: input.periodKey,
          truckType: getTruckTypeLabel(input.truck),
          driver: input.driver.trim(),
          route: input.route.trim(),
          advance: input.advance,
          note: input.note.trim(),
        }),
        workDays: input.trips,
        totalCost: Math.round(input.trips * input.ratePerTrip * 100) / 100,
        dailyRateSnapshot: input.ratePerTrip,
        assetNameSnapshot: input.truck.name,
      });
      await reload({ silent: true, skipAutoSync: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกงานรายเที่ยวไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleAddTruck = async (input: { name: string; dailyRate: number }) => {
    setBusy(true);
    setError('');
    try {
      await saveFleetAsset({
        id: newId('fleet-truck'),
        name: input.name,
        dailyRate: input.dailyRate,
      });
      await reload({ silent: true, skipAutoSync: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เพิ่มรถบรรทุกไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleExcavatorDay = async (input: {
    asset: FaFleetAsset;
    workDate: string;
    driver: string;
    driverRate: number;
    existing?: FaFleetLog;
  }) => {
    setBusy(true);
    setError('');
    try {
      if (input.existing) {
        await deleteFleetLog(input.existing.id);
      } else {
        const inheritedPaidBy = resolveExcavatorMachinePaidBy(logs, monthKey, input.asset.id);
        await upsertFleetLog({
          id: `flog-exc-${input.workDate}-${input.asset.id.replace('fleet-exc-', '')}`,
          workDate: input.workDate,
          assetId: input.asset.id,
          driverName: encodeFleetLogMeta({
            kind: 'excavator_daily',
            driver: input.driver,
            driverWage: input.driverRate,
            paidBy: inheritedPaidBy,
          }),
          workDays: 1,
          totalCost: input.asset.dailyRate,
          dailyRateSnapshot: input.asset.dailyRate,
          assetNameSnapshot: input.asset.name,
        });
      }
      await reload({ silent: true, skipAutoSync: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกวันรถแม็คโครไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteLog = async (id: string) => {
    setBusy(true);
    setError('');
    try {
      await deleteFleetLog(id);
      await reload({ silent: true, skipAutoSync: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ลบรายการไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const generalColumns: Column<FaFleetLog>[] = [
    { key: 'date', header: 'วันที่', render: (r) => r.workDate },
    { key: 'asset', header: 'รถ/เครื่องจักร', render: (r) => r.assetNameSnapshot },
    { key: 'driver', header: 'คนขับ', render: (r) => r.driverName },
    { key: 'days', header: 'วัน', className: 'tabular-nums', render: (r) => r.workDays },
    { key: 'cost', header: 'ต้นทุน', className: 'text-right tabular-nums', render: (r) => formatMoney(r.totalCost) },
    { key: 'income', header: 'รายได้', className: 'text-right tabular-nums', render: (r) => formatMoney(r.incomeAmount) },
    {
      key: 'actions',
      header: '',
      render: (r) => (
        <Link to={`/fleet/${r.id}/statement`} className="text-sm text-accent hover:underline">
          สรุปรายคัน
        </Link>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">ต้นทุนรถและเครื่องจักร</h2>
          <p className="mt-1 text-sm text-muted">
            ค่าเช่ารถบรรทุก (เหมาวัน + รายเที่ยว) · ค่าเช่ารถแม็คโครรายเดือน · และสลิปรถบรรทุกพร้อมพิมพ์
          </p>
        </div>
        {tab === 'general' ? <Button onClick={() => setOpen(true)}>บันทึกรายการทั่วไป</Button> : null}
      </div>

      <div className="flex flex-wrap gap-2 border-b border-border pb-2 print:hidden" role="tablist" aria-label="หมวดต้นทุนรถ">
        <Button
          type="button"
          role="tab"
          aria-selected={tab === 'trucks'}
          variant={tab === 'trucks' ? 'primary' : 'ghost'}
          onClick={() => setTab('trucks')}
        >
          ค่าเช่ารถบรรทุก
        </Button>
        <Button
          type="button"
          role="tab"
          aria-selected={tab === 'excavators'}
          variant={tab === 'excavators' ? 'primary' : 'ghost'}
          onClick={() => setTab('excavators')}
        >
          รถแม็คโคร (รายเดือน)
        </Button>
        <Button
          type="button"
          role="tab"
          aria-selected={tab === 'truck_slip'}
          variant={tab === 'truck_slip' ? 'primary' : 'ghost'}
          onClick={() => setTab('truck_slip')}
        >
          สลิปรถบรรทุก
        </Button>
        <Button
          type="button"
          role="tab"
          aria-selected={tab === 'general'}
          variant={tab === 'general' ? 'primary' : 'ghost'}
          onClick={() => setTab('general')}
        >
          บันทึกทั่วไป ({generalLogs.length})
        </Button>
      </div>

      {tab !== 'general' && canSyncGoldenMoleFleetMonth(monthKey) ? (
        <Card className="space-y-1.5 border-sky-200/80 bg-sky-50/40 p-3 sm:px-4 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-700">
              เชื่อมข้อมูลอัตโนมัติจาก{' '}
              <a
                href="https://www.goldenmole.pro/"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-0.5 font-medium text-accent hover:underline"
              >
                goldenmole.pro
                <ExternalLink size={12} aria-hidden />
              </a>{' '}
              (รายงาน &gt; รายงานการใช้รถ) ประจำเดือน {formatMonthLabel(monthKey)} · รถบรรทุกเหมาวันและรถแม็คโคร
            </p>
            <Button
              type="button"
              variant="secondary"
              className="min-h-10 text-xs sm:text-sm"
              disabled={syncingGm || busy}
              onClick={() => void handleManualSync()}
            >
              <RefreshCw size={15} aria-hidden className={syncingGm ? 'animate-spin' : ''} />
              {syncingGm ? 'กำลังดึงจากเว็บหลัก…' : 'ดึงการใช้รถจากเว็บหลัก'}
            </Button>
          </div>
          {syncMessage ? (
            <p role="status" className="text-xs font-medium text-accent">
              {syncMessage}
            </p>
          ) : null}
          {syncWarning ? (
            <p role="alert" className="text-xs text-amber-800">
              หมายเหตุการเชื่อมต่อเว็บหลัก: {syncWarning}
            </p>
          ) : null}
        </Card>
      ) : null}

      {tab === 'excavators' ? (
        <Card className="p-3 sm:px-4 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-nowrap items-center gap-1.5">
              <Calendar size={16} className="mr-1 shrink-0 text-muted" aria-hidden />
              <Button
                type="button"
                variant="secondary"
                className="min-h-10 min-w-10 shrink-0 px-0"
                aria-label="เดือนก่อน"
                onClick={() => onMonthChange(shiftMonth(monthKey, -1))}
              >
                ‹
              </Button>
              <Select
                className="min-h-10 w-auto min-w-[10.5rem] py-2 font-medium"
                value={monthOptions.includes(monthKey) ? monthKey : monthOptions[0] || monthKey}
                onChange={(e) => onMonthChange(e.target.value)}
                aria-label="เลือกเดือน"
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
                className="min-h-10 min-w-10 shrink-0 px-0"
                aria-label="เดือนถัดไป"
                disabled={shiftMonth(monthKey, 1) > currentMonthKey() && !monthOptions.includes(shiftMonth(monthKey, 1))}
                onClick={() => onMonthChange(shiftMonth(monthKey, 1))}
              >
                ›
              </Button>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-muted">
              สรุปรายเดือน · รถแม็คโคร {excavators.length} คัน
            </span>
          </div>
        </Card>
      ) : null}

      {error ? <p className="text-sm text-destructive print:hidden">{error}</p> : null}

      {loading ? (
        <p className="text-sm text-muted">กำลังโหลด…</p>
      ) : tab === 'trucks' ? (
        <TruckRentalPanel
          monthKey={monthKey}
          monthSelector={
            <div className="inline-flex flex-nowrap items-center gap-1.5">
              <Calendar size={16} className="mr-1 shrink-0 text-muted" aria-hidden />
              <Button
                type="button"
                variant="secondary"
                className="min-h-10 min-w-10 shrink-0 px-0"
                aria-label="เดือนก่อน"
                onClick={() => onMonthChange(shiftMonth(monthKey, -1))}
              >
                ‹
              </Button>
              <Select
                className="min-h-10 w-auto min-w-[10.5rem] py-2 font-medium"
                value={monthOptions.includes(monthKey) ? monthKey : monthOptions[0] || monthKey}
                onChange={(e) => onMonthChange(e.target.value)}
                aria-label="เลือกเดือน"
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
                className="min-h-10 min-w-10 shrink-0 px-0"
                aria-label="เดือนถัดไป"
                disabled={shiftMonth(monthKey, 1) > currentMonthKey() && !monthOptions.includes(shiftMonth(monthKey, 1))}
                onClick={() => onMonthChange(shiftMonth(monthKey, 1))}
              >
                ›
              </Button>
            </div>
          }
          half={half}
          onHalfChange={setHalf}
          trucks={trucks}
          logs={logs}
          busy={busy}
          onToggleDaily={handleToggleTruckDay}
          onAddTrip={handleAddTrip}
          onDeleteLog={handleDeleteLog}
          onAddTruck={handleAddTruck}
          onOpenSlip={(id) => {
            setSlipTruckId(id);
            setTab('truck_slip');
          }}
        />
      ) : tab === 'excavators' ? (
        <ExcavatorMonthlyPanel
          monthKey={monthKey}
          excavators={excavators}
          logs={logs}
          employees={employees}
          periodSummaries={periodSummaries}
          busy={busy}
          onToggleDay={handleToggleExcavatorDay}
        />
      ) : tab === 'truck_slip' ? (
        <TruckSlipPanel
          monthKey={monthKey}
          monthOptions={monthOptions}
          onMonthChange={onMonthChange}
          half={half}
          onHalfChange={setHalf}
          trucks={trucks}
          logs={logs}
          initialTruckId={slipTruckId}
        />
      ) : (
        <DataTable columns={generalColumns} rows={generalLogs} rowKey={(r) => r.id} />
      )}

      <Modal
        open={open}
        title="บันทึกต้นทุนรถ (ทั่วไป)"
        onClose={() => setOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>ยกเลิก</Button>
            <Button type="submit" form="fleet-form">บันทึกและเปิดสรุป</Button>
          </>
        }
      >
        <form id="fleet-form" className="space-y-4" onSubmit={submitGeneral}>
          <Field id="f-asset" label="รถ/เครื่องจักร">
            <Select id="f-asset" value={assetId} onChange={(e) => setAssetId(e.target.value)} required>
              {assets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({formatMoney(a.dailyRate)}/วัน)
                </option>
              ))}
            </Select>
          </Field>
          <Field id="f-date" label="วันที่ทำงาน">
            <Input id="f-date" type="date" value={workDate} onChange={(e) => setWorkDate(e.target.value)} required />
          </Field>
          <Field id="f-driver" label="ชื่อคนขับ">
            <Input id="f-driver" value={driverName} onChange={(e) => setDriverName(e.target.value)} required />
          </Field>
          <Field id="f-days" label="จำนวนวัน">
            <MoneyInput id="f-days" value={workDays} onValueChange={setWorkDays} />
          </Field>
          <Field id="f-ot" label="ค่า OT ของรถ">
            <MoneyInput id="f-ot" value={otAmount} onValueChange={setOtAmount} />
          </Field>
          <Field id="f-income" label="รายได้ที่เกี่ยวเนื่อง (ถ้ามี)">
            <MoneyInput id="f-income" value={incomeAmount} onValueChange={setIncomeAmount} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={postToLedger} onChange={(e) => setPostToLedger(e.target.checked)} />
            บันทึกต้นทุนลงสมุดรายจ่าย
          </label>
          {postToLedger ? (
            <Field id="f-cat" label="หมวดบัญชี">
              <Select id="f-cat" value={costCategoryId} onChange={(e) => setCostCategoryId(e.target.value)}>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
            </Field>
          ) : null}
          <p className="text-sm text-muted">
            ต้นทุนรวม <span className="tabular-nums font-medium text-ink">{formatMoney(previewCost)}</span>
            {' · '}กำไรขั้นต้น{' '}
            <span className="tabular-nums font-medium text-ink">{formatMoney(previewMargin)}</span>
          </p>
        </form>
      </Modal>
    </div>
  );
}
