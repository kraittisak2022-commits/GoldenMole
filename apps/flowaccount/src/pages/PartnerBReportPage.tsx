import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  FileText,
  Fuel,
  LayoutDashboard,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Tags,
  Trash2,
  Truck,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import PartnerBDailyPayrollScheduleTable from '../components/reports/PartnerBDailyPayrollScheduleTable';
import PartnerBFleetWorkScheduleTable from '../components/reports/PartnerBFleetWorkScheduleTable';
import PartnerBReportSheet from '../components/reports/PartnerBReportSheet';
import PartnerBSummaryDashboard from '../components/reports/PartnerBSummaryDashboard';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import Field from '../components/ui/Field';
import Input from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import Select from '../components/ui/Select';
import { recordAuditLog } from '../data/auditLogs';
import { listCategories, sortCategories } from '../data/categories';
import { listEmployees } from '../data/employees';
import { listFleetAssets } from '../data/fleetAssets';
import { listFleetLogs } from '../data/fleetLogs';
import { syncGoldenMoleFleetMonth } from '../data/goldenMoleFleet';
import { syncGoldenMoleFuelPurchasesMonth } from '../data/goldenMoleFuel';
import { syncGoldenMolePayrollMonth } from '../data/goldenMolePayroll';
import { listLedgerEntries } from '../data/ledger';
import { getPartnerBMonthConfig, savePartnerBMonthConfig } from '../data/partnerBReport';
import { listPayers } from '../data/payers';
import { listReimbursements, syncAccruedPayerReimbursements } from '../data/reimbursements';
import { listSalaryAdvances } from '../data/salaryAdvances';
import { listEmployeeSalaryReviews } from '../data/salaryReviews';
import { listWorkLogs } from '../data/workLogs';
import { listAllWorkPeriodSummaries } from '../data/workPeriodSummaries';
import { getFleetLogMonth } from '../lib/fleetMeta';
import {
  collectMonthKeys,
  currentMonthKey,
  defaultActiveMonth,
  defaultDateForMonth,
  formatMonthLabel,
  formatThaiShortDate,
  isMonthKey,
  shiftMonth,
} from '../lib/ledgerMonth';
import {
  buildPartnerBReport,
  type PartnerBCustomItem,
  type PartnerBItemOverride,
  type PartnerBMonthConfig,
  type PartnerBSectionKey,
  type PartnerBSettlementConfig,
} from '../lib/partnerBReport';
import { buildPayrollLedgerEntries } from '../lib/payrollLedger';
import { hasSupabaseConfig, supabase } from '../lib/supabase';
import {
  formatMoney,
  newId,
  type FaCategory,
  type FaEmployee,
  type FaEmployeeSalaryReview,
  type FaFleetAsset,
  type FaFleetLog,
  type FaLedgerEntry,
  type FaReimbPayer,
  type FaReimbursement,
  type FaSalaryAdvance,
  type FaWorkLog,
  type FaWorkPeriodSummary,
} from '../types';

type PartnerBTab = 'dashboard' | 'categories' | 'payroll' | 'fleet' | 'fuel' | 'print';

interface EditModalState {
  itemKey: string;
  label: string;
  actualDescription: string;
  actualQty: number | null;
  actualUnitRate: number | null;
  actualAmount: number;
  extraFixed?: number;
  qtyUnitLabel: string;
  rateLabel: string;
  supportsRate: boolean;
  defaultIncluded: boolean;
}

function formatPrintTimestamp(now = new Date()): string {
  return new Intl.DateTimeFormat('th-TH', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(now);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export default function PartnerBReportPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlMonth = searchParams.get('month') || '';
  const urlTab = searchParams.get('tab') || '';

  const [activeTab, setActiveTab] = useState<PartnerBTab>(() =>
    urlTab === 'categories' ||
    urlTab === 'payroll' ||
    urlTab === 'fleet' ||
    urlTab === 'fuel' ||
    urlTab === 'print'
      ? urlTab
      : 'dashboard',
  );
  const [monthKey, setMonthKey] = useState(() =>
    isMonthKey(urlMonth) ? urlMonth : currentMonthKey(),
  );
  const [previewAsB, setPreviewAsB] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);

  useEffect(() => {
    const onBeforePrint = () => setIsPrinting(true);
    const onAfterPrint = () => setIsPrinting(false);
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
    };
  }, []);

  const [ledger, setLedger] = useState<FaLedgerEntry[]>([]);
  const [categories, setCategories] = useState<FaCategory[]>([]);
  const [employees, setEmployees] = useState<FaEmployee[]>([]);
  const [salaryReviews, setSalaryReviews] = useState<FaEmployeeSalaryReview[]>([]);
  const [workLogs, setWorkLogs] = useState<FaWorkLog[]>([]);
  const [periodSummaries, setPeriodSummaries] = useState<FaWorkPeriodSummary[]>([]);
  const [advances, setAdvances] = useState<FaSalaryAdvance[]>([]);
  const [fleetAssets, setFleetAssets] = useState<FaFleetAsset[]>([]);
  const [fleetLogs, setFleetLogs] = useState<FaFleetLog[]>([]);
  const [payers, setPayers] = useState<FaReimbPayer[]>([]);
  const [reimbursements, setReimbursements] = useState<FaReimbursement[]>([]);
  const [config, setConfig] = useState<PartnerBMonthConfig>({ itemOverrides: {}, customItems: [] });

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [printedAtLabel, setPrintedAtLabel] = useState(() => formatPrintTimestamp());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [dailyHalfFilter, setDailyHalfFilter] = useState<'all' | '1-15' | '16-end'>('all');

  const loadSeqRef = useRef(0);
  const hasLoadedOnceRef = useRef(false);
  const initialMonthResolvedRef = useRef(isMonthKey(urlMonth));
  const monthKeyRef = useRef(monthKey);

  useEffect(() => {
    monthKeyRef.current = monthKey;
  }, [monthKey]);

  // Edit modal state
  const [editTarget, setEditTarget] = useState<EditModalState | null>(null);
  const [editDesc, setEditDesc] = useState('');
  const [editQty, setEditQty] = useState('');
  const [editRate, setEditRate] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [amountTouchedManually, setAmountTouchedManually] = useState(false);

  // Custom item modal state
  const [customModalSection, setCustomModalSection] = useState<PartnerBSectionKey | null>(null);
  const [customDate, setCustomDate] = useState(() => defaultDateForMonth(currentMonthKey()));
  const [customCategoryId, setCustomCategoryId] = useState('');
  const [customDesc, setCustomDesc] = useState('');
  const [customQty, setCustomQty] = useState('1');
  const [customRate, setCustomRate] = useState('');
  const [customAmount, setCustomAmount] = useState('');

  // Quick fuel markup helper (+฿/liter)
  const [fuelMarkupInput, setFuelMarkupInput] = useState('');

  const reloadLatestData = useCallback(
    async (
      targetMonth: string,
      opts?: { silent?: boolean; skipGoldenMoleSync?: boolean },
    ): Promise<void> => {
      const seq = ++loadSeqRef.current;
      if (opts?.silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError('');

      try {
        if (!opts?.skipGoldenMoleSync && isMonthKey(targetMonth)) {
          await syncGoldenMolePayrollMonth(targetMonth, { mode: 'auto' }).catch(() => null);
          await Promise.all([
            syncGoldenMoleFleetMonth(targetMonth, { mode: 'auto' }).catch(() => null),
            syncGoldenMoleFuelPurchasesMonth(targetMonth, { mode: 'auto' }).catch(() => null),
          ]);
        }

        const [
          led,
          cats,
          emps,
          sRevs,
          wlogs,
          ps,
          advs,
          fAssets,
          flogs,
          payerRows,
          reimbRows,
          loadedConfig,
        ] = await Promise.all([
          listLedgerEntries(),
          listCategories({ includeArchived: true }),
          listEmployees({ includeInactive: true }),
          listEmployeeSalaryReviews().catch(() => [] as FaEmployeeSalaryReview[]),
          listWorkLogs(),
          listAllWorkPeriodSummaries(),
          listSalaryAdvances(),
          listFleetAssets({ includeInactive: true }),
          listFleetLogs(),
          listPayers({ includeInactive: true }).catch(() => [] as FaReimbPayer[]),
          listReimbursements().catch(() => [] as FaReimbursement[]),
          getPartnerBMonthConfig(targetMonth).catch(
            () => ({ itemOverrides: {}, customItems: [] }) as PartnerBMonthConfig,
          ),
        ]);

        const syncRes = await syncAccruedPayerReimbursements({
          reimbursements: reimbRows,
          categories: cats,
          payers: payerRows,
        }).catch(() => null);

        if (seq !== loadSeqRef.current) return;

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
        setSalaryReviews(sRevs);
        setWorkLogs(wlogs);
        setPeriodSummaries(ps);
        setAdvances(advs);
        setFleetAssets(fAssets);
        setFleetLogs(flogs);
        setPayers(payerRows);
        setReimbursements(syncRes?.updatedReimbursements ?? reimbRows);
        setConfig(loadedConfig);
        setPrintedAtLabel(formatPrintTimestamp());
        hasLoadedOnceRef.current = true;

        if (!initialMonthResolvedRef.current) {
          initialMonthResolvedRef.current = true;
          const payrollLed = buildPayrollLedgerEntries({
            employees: emps,
            salaryReviews: sRevs,
            workLogs: wlogs,
            periodSummaries: ps,
            categories: cats,
          });
          const allDates = [
            ...effectiveLed.map((e) => e.date),
            ...payrollLed.map((e) => e.date),
            ...wlogs.map((w) => w.workDate),
            ...flogs.map((f) => `${getFleetLogMonth(f)}-01`),
          ];
          const bestMonth = defaultActiveMonth(allDates, currentMonthKey());
          if (bestMonth !== targetMonth) {
            setMonthKey(bestMonth);
          }
        }
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        setError(err instanceof Error ? err.message : 'โหลดข้อมูลรายงานฝั่ง B ไม่สำเร็จ');
      } finally {
        if (seq === loadSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    void reloadLatestData(monthKey, { silent: hasLoadedOnceRef.current });
  }, [monthKey, reloadLatestData]);

  useEffect(() => {
    if (isMonthKey(urlMonth) && urlMonth !== monthKeyRef.current) {
      initialMonthResolvedRef.current = true;
      setMonthKey(urlMonth);
    }
  }, [urlMonth]);

  useEffect(() => {
    const refreshOnVisible = () => {
      if (document.visibilityState === 'visible') {
        void reloadLatestData(monthKeyRef.current, { silent: true });
      }
    };
    const refreshOnFocus = () => {
      void reloadLatestData(monthKeyRef.current, { silent: true });
    };

    window.addEventListener('focus', refreshOnFocus);
    document.addEventListener('visibilitychange', refreshOnVisible);
    return () => {
      window.removeEventListener('focus', refreshOnFocus);
      document.removeEventListener('visibilitychange', refreshOnVisible);
    };
  }, [reloadLatestData]);

  useEffect(() => {
    if (!hasSupabaseConfig || import.meta.env.MODE === 'test') return;
    if (typeof supabase?.channel !== 'function') return;

    let debounceTimer: number | null = null;
    const scheduleRefresh = () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        void reloadLatestData(monthKeyRef.current, {
          silent: true,
          skipGoldenMoleSync: true,
        });
      }, 350);
    };

    const tables = [
      'fa_ledger_entries',
      'fa_categories',
      'fa_employees',
      'fa_employee_salary_reviews',
      'fa_work_logs',
      'fa_work_period_summaries',
      'fa_salary_advances',
      'fa_fleet_assets',
      'fa_fleet_logs',
      'fa_reimbursements',
      'fa_reimb_payers',
      'fa_partner_b_reports',
    ];

    let ch = supabase.channel(`partner-b-live-${Math.random().toString(36).slice(2, 8)}`);
    for (const table of tables) {
      ch = ch.on('postgres_changes', { event: '*', schema: 'public', table }, scheduleRefresh);
    }
    ch.subscribe();

    return () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      void supabase.removeChannel(ch);
    };
  }, [reloadLatestData]);

  const monthOptions = useMemo(() => {
    const payrollLed = buildPayrollLedgerEntries({
      employees,
      salaryReviews,
      workLogs,
      periodSummaries,
      categories,
    });
    const allDates = [
      ...ledger.map((e) => e.date),
      ...payrollLed.map((e) => e.date),
      ...workLogs.map((w) => w.workDate),
      ...fleetLogs.map((f) => `${getFleetLogMonth(f)}-01`),
    ];
    return collectMonthKeys(allDates, currentMonthKey());
  }, [ledger, employees, salaryReviews, workLogs, periodSummaries, categories, fleetLogs]);

  const payerContext = useMemo(() => {
    const payersById = new Map(payers.map((p) => [p.id, p]));
    const reimbursementsById = new Map(reimbursements.map((r) => [r.id, r]));
    const reimbursementsByLedgerId = new Map<string, FaReimbursement>();
    for (const r of reimbursements) {
      if (r.ledgerEntryId) reimbursementsByLedgerId.set(r.ledgerEntryId, r);
    }
    return { payersById, reimbursementsById, reimbursementsByLedgerId };
  }, [payers, reimbursements]);

  const report = useMemo(
    () =>
      buildPartnerBReport({
        monthKey,
        ledger,
        categories,
        employees,
        salaryReviews,
        workLogs,
        periodSummaries,
        advances,
        fleetAssets,
        fleetLogs,
        payerContext,
        config,
      }),
    [
      monthKey,
      ledger,
      categories,
      employees,
      salaryReviews,
      workLogs,
      periodSummaries,
      advances,
      fleetAssets,
      fleetLogs,
      payerContext,
      config,
    ],
  );

  const expenseCategories = useMemo(
    () =>
      sortCategories(
        categories.filter(
          (c) =>
            !c.archived &&
            (c.kind === 'expense' || c.kind === 'both') &&
            c.id !== 'cat-salary' &&
            c.name.trim() !== 'เงินเดือน',
        ),
      ),
    [categories],
  );

  useEffect(() => {
    const prev = document.title;
    document.title = `รายงานค่าใช้จ่ายร่วม-ฝ่าย-A-และ-B-${formatMonthLabel(monthKey).replace(/\s+/g, '-')}`;
    return () => {
      document.title = prev;
    };
  }, [monthKey]);

  const updateUrl = useCallback(
    (nextMonth: string, nextTab: PartnerBTab) => {
      const next = new URLSearchParams(searchParams);
      next.set('month', nextMonth);
      if (nextTab === 'dashboard') next.delete('tab');
      else next.set('tab', nextTab);
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const onMonthChange = (nextMonth: string) => {
    if (!isMonthKey(nextMonth)) return;
    setMonthKey(nextMonth);
    setStatusMessage('');
    updateUrl(nextMonth, activeTab);
  };

  const onTabChange = (nextTab: PartnerBTab) => {
    setActiveTab(nextTab);
    updateUrl(monthKey, nextTab);
    void reloadLatestData(monthKey, { silent: true, skipGoldenMoleSync: true });
  };

  const persistConfig = async (nextConfig: PartnerBMonthConfig, summaryText?: string) => {
    setSaving(true);
    setError('');
    try {
      const saved = await savePartnerBMonthConfig({
        monthKey,
        config: nextConfig,
        updatedBy: user?.username ?? null,
      });
      setConfig(saved);
      if (summaryText) {
        setStatusMessage(summaryText);
        void recordAuditLog({
          module: 'ledger',
          operation: 'update',
          entityLabel: `รายงานฝั่ง B (${formatMonthLabel(monthKey)})`,
          entityId: monthKey,
          actor: user,
          changes: [{ field: 'ปรับปรุงรายงานฝั่ง B', before: '—', after: summaryText }],
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกยอดรายงานฝั่ง B ไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const toggleItemIncluded = async (
    itemKey: string,
    nextIncluded: boolean,
    defaultIncluded = true,
    label = '',
  ) => {
    const prevOverrides = { ...(config.itemOverrides || {}) };
    const current = { ...(prevOverrides[itemKey] || {}) };
    if (nextIncluded === defaultIncluded) {
      delete current.included;
    } else {
      current.included = nextIncluded;
    }
    if (Object.keys(current).length === 0) delete prevOverrides[itemKey];
    else prevOverrides[itemKey] = current;

    await persistConfig(
      { ...config, itemOverrides: prevOverrides },
      label
        ? `${nextIncluded ? 'นำเข้ารายงานฝั่ง B' : 'ซ่อนจากรายงานฝั่ง B'}: ${label}`
        : undefined,
    );
  };

  const openEditModal = (target: EditModalState) => {
    const ov = config.itemOverrides?.[target.itemKey];
    setEditTarget(target);
    setEditDesc(ov?.description || target.actualDescription);
    setEditQty(
      ov?.quantity != null
        ? String(ov.quantity)
        : target.actualQty != null
          ? String(target.actualQty)
          : '',
    );
    setEditRate(
      ov?.unitRate != null
        ? String(ov.unitRate)
        : target.actualUnitRate != null
          ? String(target.actualUnitRate)
          : '',
    );
    const initialAmt =
      ov?.amount != null
        ? ov.amount
        : ov?.unitRate != null || ov?.quantity != null
          ? round2(
              (ov?.quantity ?? target.actualQty ?? 1) *
                (ov?.unitRate ?? target.actualUnitRate ?? 0) +
                (target.extraFixed ?? 0),
            )
          : target.actualAmount;
    setEditAmount(String(initialAmt));
    setAmountTouchedManually(ov?.amount != null);
  };

  const handleQtyOrRateChange = (nextQtyStr: string, nextRateStr: string) => {
    setEditQty(nextQtyStr);
    setEditRate(nextRateStr);
    if (!editTarget || !editTarget.supportsRate) return;
    setAmountTouchedManually(false);
    const q = Number(nextQtyStr);
    const r = Number(nextRateStr);
    if (Number.isFinite(q) && q >= 0 && Number.isFinite(r) && r >= 0) {
      setEditAmount(String(round2(q * r + (editTarget.extraFixed ?? 0))));
    }
  };

  const submitEditModal = async (e: FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;

    const prevOverrides = { ...(config.itemOverrides || {}) };
    const existing = prevOverrides[editTarget.itemKey] || {};
    const nextOv: PartnerBItemOverride = {};

    if (typeof existing.included === 'boolean') {
      nextOv.included = existing.included;
    }

    const cleanDesc = editDesc.trim();
    if (cleanDesc && cleanDesc !== editTarget.actualDescription) {
      nextOv.description = cleanDesc;
    }

    const parsedQty = editQty.trim() !== '' ? Number(editQty) : null;
    if (
      parsedQty != null &&
      Number.isFinite(parsedQty) &&
      parsedQty >= 0 &&
      round2(parsedQty) !== editTarget.actualQty
    ) {
      nextOv.quantity = round2(parsedQty);
    }

    const parsedRate = editRate.trim() !== '' ? Number(editRate) : null;
    if (
      editTarget.supportsRate &&
      parsedRate != null &&
      Number.isFinite(parsedRate) &&
      parsedRate >= 0 &&
      round2(parsedRate) !== editTarget.actualUnitRate
    ) {
      nextOv.unitRate = round2(parsedRate);
    }

    const parsedAmt = Number(editAmount);
    if (Number.isFinite(parsedAmt) && parsedAmt >= 0) {
      const autoFromRate =
        editTarget.supportsRate && !amountTouchedManually && (nextOv.unitRate != null || nextOv.quantity != null);
      if (!autoFromRate && round2(parsedAmt) !== editTarget.actualAmount) {
        nextOv.amount = round2(parsedAmt);
      }
    }

    if (Object.keys(nextOv).length === 0) {
      delete prevOverrides[editTarget.itemKey];
    } else {
      prevOverrides[editTarget.itemKey] = nextOv;
    }

    const targetLabel = editTarget.label;
    setEditTarget(null);
    await persistConfig(
      { ...config, itemOverrides: prevOverrides },
      `แก้ไขยอดรายงาน "${targetLabel}" เรียบร้อย`,
    );
  };

  const resetSingleOverride = async (itemKey: string, label: string) => {
    const prevOverrides = { ...(config.itemOverrides || {}) };
    delete prevOverrides[itemKey];
    setEditTarget(null);
    await persistConfig(
      { ...config, itemOverrides: prevOverrides },
      `คืนค่าต้นทุนจริงของ "${label}" แล้ว`,
    );
  };

  const openCustomModal = (section: PartnerBSectionKey) => {
    setCustomModalSection(section);
    setCustomDate(defaultDateForMonth(monthKey));
    setCustomCategoryId(expenseCategories[0]?.id || 'cat-general');
    setCustomDesc('');
    setCustomQty('1');
    setCustomRate('');
    setCustomAmount('');
  };

  const submitCustomItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!customModalSection) return;
    const desc = customDesc.trim();
    const amt = Number(customAmount);
    if (!desc || !Number.isFinite(amt) || amt <= 0) return;
    const qty = Number(customQty) > 0 ? round2(Number(customQty)) : 1;
    const rate = customRate.trim() !== '' && Number.isFinite(Number(customRate))
      ? round2(Number(customRate))
      : null;

    const item: PartnerBCustomItem = {
      id: newId('pb'),
      section: customModalSection,
      date: customDate || defaultDateForMonth(monthKey),
      categoryId: customModalSection === 'general' ? customCategoryId : undefined,
      description: desc,
      quantity: qty,
      unitRate: rate,
      amount: round2(amt),
    };

    setCustomModalSection(null);
    await persistConfig(
      {
        ...config,
        customItems: [...(config.customItems || []), item],
      },
      `เพิ่มรายการ "${desc}" (${formatMoney(item.amount)} บาท) ในรายงานฝั่ง B แล้ว`,
    );
  };

  const deleteCustomItem = async (customId: string, label: string) => {
    const nextList = (config.customItems || []).filter((c) => c.id !== customId);
    await persistConfig(
      { ...config, customItems: nextList },
      `ลบรายการเพิ่มเติม "${label}" แล้ว`,
    );
  };

  const applyBatchFuelMarkup = async () => {
    const delta = Number(fuelMarkupInput);
    if (!Number.isFinite(delta)) return;
    const prevOverrides = { ...(config.itemOverrides || {}) };
    let count = 0;
    for (const row of report.fuel.items) {
      if (row.custom || row.actualPricePerLiter == null) continue;
      const nextRate = Math.max(0, round2(row.actualPricePerLiter + delta));
      const cur = { ...(prevOverrides[row.itemKey] || {}) };
      delete cur.amount;
      if (delta === 0) {
        delete cur.unitRate;
      } else {
        cur.unitRate = nextRate;
      }
      if (Object.keys(cur).length === 0) delete prevOverrides[row.itemKey];
      else prevOverrides[row.itemKey] = cur;
      count += 1;
    }
    if (count === 0) return;
    setFuelMarkupInput('');
    await persistConfig(
      { ...config, itemOverrides: prevOverrides },
      delta === 0
        ? `คืนค่าราคาน้ำมันตามจริงครบ ${count} บิลแล้ว`
        : `ปรับบวกราคาน้ำมัน ${delta > 0 ? `+${formatMoney(delta)}` : formatMoney(delta)} บาท/ลิตร ครบ ${count} บิลแล้ว`,
    );
  };

  const saveSettlementConfig = async (nextSettlement: PartnerBSettlementConfig) => {
    await persistConfig(
      { ...config, settlement: nextSettlement },
      `บันทึกข้อมูลตารางสรุปการประชุม (${formatMonthLabel(monthKey)}) แล้ว`,
    );
  };

  const resetAllMonthOverrides = async () => {
    await persistConfig(
      {
        itemOverrides: {},
        customItems: [],
        ...(config.settlement ? { settlement: config.settlement } : {}),
      },
      `รีเซ็ตยอดรายงานฝั่ง B เดือน ${formatMonthLabel(monthKey)} กลับเป็นต้นทุนจริงทั้งหมดแล้ว`,
    );
  };

  const canGoNext =
    shiftMonth(monthKey, 1) <= currentMonthKey() || monthOptions.includes(shiftMonth(monthKey, 1));

  const profitSignText =
    report.totals.profitFromB > 0
      ? `+${formatMoney(report.totals.profitFromB)}`
      : formatMoney(report.totals.profitFromB);

  return (
    <div className="mx-auto max-w-6xl space-y-6 print:max-w-none print:space-y-0">
      {/* Top Header (Hidden in Print) */}
      <div className="flex flex-wrap items-end justify-between gap-4 print:hidden">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-ink">
            ฝ่าย A และ B · รายงานส่งฝั่ง B
          </h2>
          <p className="mt-1 text-sm text-muted">
            แยกเฉพาะค่าใช้จ่ายร่วม ฝ่าย A และ B ครบทุกหน้า (หมวดหมู่ · คนงาน · รถ · น้ำมัน) · แก้ไขยอดเพื่อคิดกำไรได้โดยไม่กระทบบัญชีบริษัทจริง
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={loading || refreshing}
            onClick={() => void reloadLatestData(monthKey, { silent: true })}
          >
            <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} aria-hidden />
            ดึงข้อมูลล่าสุด
          </Button>
          <Button
            type="button"
            variant={previewAsB ? 'primary' : 'secondary'}
            onClick={() => setPreviewAsB((v) => !v)}
          >
            {previewAsB ? <Eye size={16} aria-hidden /> : <EyeOff size={16} aria-hidden />}
            {previewAsB ? 'แสดงต้นทุนจริง / ปุ่มแก้ไข' : 'มุมมองฝั่ง B (ซ่อนต้นทุน/กำไร)'}
          </Button>
          <Button
            type="button"
            onClick={() => {
              void (async () => {
                await reloadLatestData(monthKey, { silent: true });
                if (activeTab !== 'print') {
                  setActiveTab('print');
                  updateUrl(monthKey, 'print');
                  window.setTimeout(() => window.print(), 50);
                } else {
                  window.print();
                }
              })();
            }}
          >
            <Printer size={16} aria-hidden />
            พิมพ์รายงาน / บันทึก PDF
          </Button>
        </div>
      </div>

      {/* Month Selector + Navigation Tabs (Hidden in Print) */}
      <Card className="space-y-4 p-4 print:hidden">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-[240px]">
            <Field id="pb-month" label="ประจำเดือน">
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
                  id="pb-month"
                  value={monthOptions.includes(monthKey) ? monthKey : monthOptions[0] || monthKey}
                  onChange={(e) => onMonthChange(e.target.value)}
                  aria-label="เลือกเดือนรายงานฝั่ง B"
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

          {!previewAsB && (report.totals.modifiedCount > 0 || report.totals.customCount > 0) ? (
            <Button
              type="button"
              variant="ghost"
              disabled={saving}
              onClick={() => void resetAllMonthOverrides()}
            >
              <RotateCcw size={14} aria-hidden />
              คืนค่าต้นทุนจริงทั้งเดือน
            </Button>
          ) : null}
        </div>

        {/* Internal Admin Profit & Cost Summary (Hidden in Print and in Party B Preview Mode) */}
        {!previewAsB ? (
          <div
            aria-label="สรุปต้นทุนจริงและกำไรจากฝั่ง B"
            className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <div className="rounded-lg border border-border bg-slate-50/80 p-3">
              <p className="text-xs font-medium text-muted">ต้นทุนจริงรวม (A และ B 100%)</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-ink">
                {formatMoney(report.totals.actualTotal)}{' '}
                <span className="text-xs font-normal text-muted">บาท</span>
              </p>
              <p className="mt-0.5 text-[11px] tabular-nums text-muted">
                50% ตามต้นทุนจริง = {formatMoney(report.totals.actualShareB)} บาท
              </p>
            </div>

            <div className="rounded-lg border border-border bg-white p-3">
              <p className="text-xs font-medium text-muted">ยอดรวมที่ใช้รายงานฝั่ง B (100%)</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-ink">
                {formatMoney(report.totals.reportedTotal)}{' '}
                <span className="text-xs font-normal text-muted">บาท</span>
              </p>
              <p className="mt-0.5 text-[11px] text-muted">
                แก้ไขยอด {report.totals.modifiedCount} รายการ · เพิ่มเติม {report.totals.customCount}{' '}
                รายการ
              </p>
            </div>

            <div className="rounded-lg border border-sky-200 bg-sky-50/60 p-3">
              <p className="text-xs font-medium text-sky-900">ยอดเรียกเก็บฝั่ง B สุทธิ (50%)</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-sky-950">
                {formatMoney(report.totals.reportedShareB)}{' '}
                <span className="text-xs font-normal text-sky-800">บาท</span>
              </p>
              <p className="mt-0.5 text-[11px] text-sky-800">ยอดที่จะแสดงในใบรายงานส่งฝั่ง B</p>
            </div>

            <div
              className={`rounded-lg border p-3 ${
                report.totals.profitFromB > 0
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : 'border-border bg-slate-50/80'
              }`}
            >
              <p className="text-xs font-medium text-muted">
                ส่วนต่าง / กำไรที่ได้จากฝั่ง B (เฉพาะเรามองเห็น)
              </p>
              <p
                className={`mt-1 text-xl font-bold tabular-nums ${
                  report.totals.profitFromB > 0
                    ? 'text-emerald-700'
                    : report.totals.profitFromB < 0
                      ? 'text-rose-700'
                      : 'text-ink'
                }`}
              >
                {profitSignText}{' '}
                <span className="text-xs font-normal text-muted">บาท</span>
              </p>
              <p className="mt-0.5 text-[11px] text-muted">ซ่อนอัตโนมัติเมื่อกดพิมพ์รายงาน PDF</p>
            </div>
          </div>
        ) : null}

        {/* Sub-Pages Matching Main App */}
        <div
          className="flex flex-wrap gap-2 border-t border-border pt-3"
          role="tablist"
          aria-label="เลือกหน้ารายละเอียดฝ่าย A และ B"
        >
          <Button
            type="button"
            role="tab"
            aria-selected={activeTab === 'dashboard'}
            variant={activeTab === 'dashboard' ? 'primary' : 'secondary'}
            onClick={() => onTabChange('dashboard')}
          >
            <LayoutDashboard size={15} aria-hidden />
            แดชบอร์ดสรุป
          </Button>
          <Button
            type="button"
            role="tab"
            aria-selected={activeTab === 'categories'}
            variant={activeTab === 'categories' ? 'primary' : 'secondary'}
            onClick={() => onTabChange('categories')}
          >
            <Tags size={15} aria-hidden />
            หมวดหมู่รายจ่าย ({formatMoney(report.general.reportedTotal)})
          </Button>
          <Button
            type="button"
            role="tab"
            aria-selected={activeTab === 'payroll'}
            variant={activeTab === 'payroll' ? 'primary' : 'secondary'}
            onClick={() => onTabChange('payroll')}
          >
            <Wallet size={15} aria-hidden />
            หน้าคนงาน ({formatMoney(report.payroll.reportedTotal)})
          </Button>
          <Button
            type="button"
            role="tab"
            aria-selected={activeTab === 'fleet'}
            variant={activeTab === 'fleet' ? 'primary' : 'secondary'}
            onClick={() => onTabChange('fleet')}
          >
            <Truck size={15} aria-hidden />
            หน้ารถ ({formatMoney(report.fleet.reportedTotal)})
          </Button>
          <Button
            type="button"
            role="tab"
            aria-selected={activeTab === 'fuel'}
            variant={activeTab === 'fuel' ? 'primary' : 'secondary'}
            onClick={() => onTabChange('fuel')}
          >
            <Fuel size={15} aria-hidden />
            หน้าน้ำมัน ({formatMoney(report.fuel.reportedTotal)})
          </Button>
          <Button
            type="button"
            role="tab"
            aria-selected={activeTab === 'print'}
            variant={activeTab === 'print' ? 'primary' : 'secondary'}
            onClick={() => onTabChange('print')}
          >
            <FileText size={15} aria-hidden />
            พิมพ์รายงาน PDF ส่งฝั่ง B
          </Button>
        </div>
      </Card>

      {error ? <p className="text-sm text-destructive print:hidden">{error}</p> : null}
      {statusMessage ? <p className="text-sm text-accent print:hidden">{statusMessage}</p> : null}

      {loading ? (
        <Card className="p-6 text-sm text-muted print:hidden">กำลังโหลดข้อมูลฝ่าย A และ B…</Card>
      ) : (
        <>
          {/* TAB 0: SUMMARY DASHBOARD (ตารางสรุปหัวข้อการประชุม ไทย-จีน) */}
          {activeTab === 'dashboard' ? (
            <PartnerBSummaryDashboard
              report={report}
              settlement={config.settlement}
              previewAsB={previewAsB}
              saving={saving}
              onSelectTab={onTabChange}
              onSaveSettlement={saveSettlementConfig}
            />
          ) : null}

          {/* TAB 1: CATEGORIES & GENERAL EXPENSES */}
          {activeTab === 'categories' ? (
            <div className="space-y-6 print:hidden">
              {/* 4-Pillar Overview Card */}
              <Card className="space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-ink">
                    ภาพรวมค่าใช้จ่ายร่วม ฝ่าย A และ B ทั้ง 4 หน้า ({formatMonthLabel(monthKey)})
                  </h3>
                  {!previewAsB ? (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => openCustomModal('general')}
                    >
                      <Plus size={15} aria-hidden />
                      เพิ่มรายการหมวดทั่วไป
                    </Button>
                  ) : null}
                </div>

                <div className="overflow-x-auto">
                  <table className="min-w-full border border-border text-left text-xs sm:text-sm">
                    <thead className="border-b border-border bg-slate-50 font-semibold text-muted">
                      <tr>
                        <th className="px-3 py-2">หมวดหลัก</th>
                        {!previewAsB ? (
                          <th className="px-3 py-2 text-right">ต้นทุนจริง (100%)</th>
                        ) : null}
                        <th className="px-3 py-2 text-right">ยอดรายงาน (100%)</th>
                        <th className="px-3 py-2 text-right">ส่วนแบ่งฝั่ง B (50%)</th>
                        {!previewAsB ? (
                          <th className="px-3 py-2 text-right">กำไรจากฝั่ง B</th>
                        ) : null}
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        {
                          label: '1. หน้าคนงาน (เงินเดือน + รายวัน)',
                          actual: report.payroll.actualTotal,
                          reported: report.payroll.reportedTotal,
                          shareB: report.payroll.shareB,
                          tab: 'payroll' as PartnerBTab,
                        },
                        {
                          label: '2. หน้ารถ (แม็คโคร + รถบรรทุก)',
                          actual: report.fleet.actualTotal,
                          reported: report.fleet.reportedTotal,
                          shareB: report.fleet.shareB,
                          tab: 'fleet' as PartnerBTab,
                        },
                        {
                          label: '3. หน้าน้ำมันเชื้อเพลิง',
                          actual: report.fuel.actualTotal,
                          reported: report.fuel.reportedTotal,
                          shareB: report.fuel.shareB,
                          tab: 'fuel' as PartnerBTab,
                        },
                        {
                          label: `4. ค่าใช้จ่ายทั่วไป (${report.general.categoryGroups.length} หมวดหมู่)`,
                          actual: report.general.actualTotal,
                          reported: report.general.reportedTotal,
                          shareB: report.general.shareB,
                          tab: 'categories' as PartnerBTab,
                        },
                      ].map((row) => {
                        const diffB = round2(row.shareB - round2(row.actual / 2));
                        return (
                          <tr key={row.label} className="border-b border-border">
                            <td className="px-3 py-2 font-medium">
                              <button
                                type="button"
                                onClick={() => onTabChange(row.tab)}
                                className="cursor-pointer text-left text-ink hover:text-accent hover:underline"
                              >
                                {row.label}
                              </button>
                            </td>
                            {!previewAsB ? (
                              <td className="px-3 py-2 text-right tabular-nums text-muted">
                                {formatMoney(row.actual)}
                              </td>
                            ) : null}
                            <td className="px-3 py-2 text-right font-medium tabular-nums">
                              {formatMoney(row.reported)}
                            </td>
                            <td className="px-3 py-2 text-right font-semibold tabular-nums text-sky-900">
                              {formatMoney(row.shareB)}
                            </td>
                            {!previewAsB ? (
                              <td
                                className={`px-3 py-2 text-right font-medium tabular-nums ${
                                  diffB > 0 ? 'text-emerald-700' : 'text-muted'
                                }`}
                              >
                                {diffB > 0 ? `+${formatMoney(diffB)}` : formatMoney(diffB)}
                              </td>
                            ) : null}
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100 font-bold text-ink">
                        <td className="px-3 py-2.5">รวมทั้งสิ้น</td>
                        {!previewAsB ? (
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {formatMoney(report.totals.actualTotal)}
                          </td>
                        ) : null}
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {formatMoney(report.totals.reportedTotal)}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-sky-900">
                          {formatMoney(report.totals.reportedShareB)}
                        </td>
                        {!previewAsB ? (
                          <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700">
                            {profitSignText}
                          </td>
                        ) : null}
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </Card>

              {/* Category-Grouped General Expenses */}
              {report.general.categoryGroups.length === 0 ? (
                <Card className="p-6 text-center text-sm text-muted">
                  ไม่มีรายการค่าใช้จ่ายทั่วไปของฝ่าย A และ B ในเดือนนี้
                </Card>
              ) : (
                report.general.categoryGroups.map((group) => (
                  <Card key={group.categoryId} className="overflow-hidden p-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-slate-50 px-4 py-3">
                      <div>
                        <h4 className="text-sm font-semibold text-ink">
                          หมวดหมู่: {group.categoryName}
                        </h4>
                        <p className="text-xs text-muted">{group.count} รายการที่แสดงในรายงาน</p>
                      </div>
                      <p className="text-xs tabular-nums text-muted">
                        ยอดรายงานรวม{' '}
                        <span className="font-semibold text-ink">
                          {formatMoney(group.reportedTotal)} บาท
                        </span>{' '}
                        · ฝั่ง B (50%){' '}
                        <span className="font-semibold text-sky-900">
                          {formatMoney(group.shareB)} บาท
                        </span>
                      </p>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="min-w-full text-left text-xs sm:text-sm">
                        <thead className="border-b border-border bg-white font-medium text-muted">
                          <tr>
                            {!previewAsB ? <th className="w-12 px-3 py-2 text-center">แสดง</th> : null}
                            <th className="w-24 px-3 py-2">วันที่</th>
                            <th className="px-3 py-2">รายการ</th>
                            <th className="w-20 px-3 py-2 text-right">จำนวน</th>
                            {!previewAsB ? (
                              <th className="w-28 px-3 py-2 text-right">ต้นทุนจริง</th>
                            ) : null}
                            <th className="w-28 px-3 py-2 text-right">ยอดรายงาน (100%)</th>
                            <th className="w-28 px-3 py-2 text-right">ฝั่ง B (50%)</th>
                            {!previewAsB ? <th className="w-24 px-3 py-2 text-right" /> : null}
                          </tr>
                        </thead>
                        <tbody>
                          {group.items
                            .filter((item) => !previewAsB || item.included)
                            .map((item) => (
                              <tr
                                key={item.itemKey}
                                className={`border-b border-border last:border-0 ${
                                  !item.included ? 'bg-slate-50/70 opacity-60' : ''
                                }`}
                              >
                                {!previewAsB ? (
                                  <td className="px-3 py-2 text-center">
                                    {item.custom ? (
                                      <span className="text-[10px] font-semibold text-emerald-700">
                                        เพิ่มเอง
                                      </span>
                                    ) : (
                                      <input
                                        type="checkbox"
                                        className="size-4 accent-sky-700"
                                        checked={item.included}
                                        aria-label={`แสดงรายการ ${item.reportedDescription}`}
                                        onChange={(e) =>
                                          void toggleItemIncluded(
                                            item.itemKey,
                                            e.target.checked,
                                            true,
                                            item.reportedDescription,
                                          )
                                        }
                                      />
                                    )}
                                  </td>
                                ) : null}
                                <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted">
                                  {formatThaiShortDate(item.date)}
                                </td>
                                <td className="px-3 py-2 font-medium text-ink">
                                  {item.reportedDescription}
                                  {!previewAsB && item.isModified && !item.custom ? (
                                    <span className="ml-1.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800">
                                      ปรับยอดแล้ว
                                    </span>
                                  ) : null}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums">
                                  {formatMoney(item.reportedQuantity)}
                                </td>
                                {!previewAsB ? (
                                  <td className="px-3 py-2 text-right tabular-nums text-muted">
                                    {formatMoney(item.actualAmount)}
                                  </td>
                                ) : null}
                                <td className="px-3 py-2 text-right font-medium tabular-nums">
                                  {formatMoney(item.reportedAmount)}
                                </td>
                                <td className="px-3 py-2 text-right font-semibold tabular-nums text-sky-900">
                                  {formatMoney(item.shareB)}
                                </td>
                                {!previewAsB ? (
                                  <td className="px-3 py-2 text-right">
                                    {item.custom ? (
                                      <button
                                        type="button"
                                        aria-label={`ลบรายการ ${item.reportedDescription}`}
                                        onClick={() =>
                                          void deleteCustomItem(item.id, item.reportedDescription)
                                        }
                                        className="inline-flex cursor-pointer items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                                      >
                                        <Trash2 size={12} aria-hidden />
                                        ลบ
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        aria-label={`แก้ไขยอดรายงาน ${item.description}`}
                                        onClick={() =>
                                          openEditModal({
                                            itemKey: item.itemKey,
                                            label: item.description,
                                            actualDescription: item.description,
                                            actualQty: item.actualQuantity,
                                            actualUnitRate:
                                              item.actualQuantity > 0
                                                ? round2(item.actualAmount / item.actualQuantity)
                                                : item.actualAmount,
                                            actualAmount: item.actualAmount,
                                            qtyUnitLabel: 'จำนวน',
                                            rateLabel: 'ราคาต่อหน่วย (บาท)',
                                            supportsRate: true,
                                            defaultIncluded: true,
                                          })
                                        }
                                        className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-ink hover:border-accent hover:text-accent"
                                      >
                                        <Pencil size={12} aria-hidden />
                                        แก้ไขยอด
                                      </button>
                                    )}
                                  </td>
                                ) : null}
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                ))
              )}
            </div>
          ) : null}

          {/* TAB 2: PAYROLL (หน้าคนงาน) */}
          {activeTab === 'payroll' ? (
            <div className="space-y-6 print:hidden">
              {(() => {
                const visibleMonthly = report.payroll.monthlyStaff.filter(
                  (emp) => !previewAsB || emp.included,
                );
                const includedMonthly = report.payroll.monthlyStaff.filter((emp) => emp.included);
                const monthlyReportedTotal = round2(
                  includedMonthly.reduce((sum, emp) => sum + emp.reportedAmount, 0),
                );
                const dailyReportedTotal = round2(
                  report.payroll.dailyWorkers
                    .filter((w) => w.included)
                    .reduce((sum, w) => sum + w.reportedAmount, 0),
                );

                return (
                  <>
                    <section
                      aria-label="สรุปยอดรวมหน้าคนงาน"
                      className="rounded-xl border-2 border-slate-300 bg-white p-5 shadow-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="space-y-2">
                          <h3 className="text-xl font-bold tracking-tight text-slate-950 sm:text-2xl">
                            หน้าคนงาน · {formatMonthLabel(monthKey)}
                          </h3>
                          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-base font-medium text-slate-700">
                            <span>
                              พนักงานประจำ {includedMonthly.length} คน:{' '}
                              <strong className="tabular-nums text-slate-950">
                                {formatMoney(monthlyReportedTotal)} บาท
                              </strong>
                            </span>
                            <span>
                              คนงานรายวัน / คนนอนเฝ้าท่า:{' '}
                              <strong className="tabular-nums text-slate-950">
                                {formatMoney(dailyReportedTotal)} บาท
                              </strong>
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          <div className="rounded-xl border-2 border-slate-900 bg-sky-50/90 px-5 py-3 text-right">
                            <div className="text-sm font-semibold text-slate-700 sm:text-base">
                              ยอดรวมค่าแรงทั้งหมด
                            </div>
                            <div className="mt-0.5 flex items-baseline justify-end gap-1.5">
                              <span className="text-3xl font-extrabold tabular-nums tracking-tight text-slate-950 sm:text-4xl">
                                {formatMoney(report.payroll.reportedTotal)}
                              </span>
                              <span className="text-lg font-bold text-slate-700">บาท</span>
                            </div>
                          </div>
                          {!previewAsB ? (
                            <Button
                              type="button"
                              variant="secondary"
                              onClick={() => openCustomModal('payroll')}
                            >
                              <Plus size={15} aria-hidden />
                              เพิ่มรายการคนงานเพิ่มเติม
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </section>

                    <Card className="overflow-hidden border-2 border-slate-300 p-0 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-slate-300 bg-slate-100 px-5 py-4">
                        <h4 className="text-lg font-bold text-slate-950 sm:text-xl">
                          1. พนักงานประจำรายเดือน ({includedMonthly.length} คน)
                        </h4>
                        <div className="flex items-baseline gap-1.5 tabular-nums">
                          <span className="text-base font-semibold text-slate-700">รวม</span>
                          <span className="text-xl font-extrabold text-slate-950 sm:text-2xl">
                            {formatMoney(monthlyReportedTotal)}
                          </span>
                          <span className="text-base font-bold text-slate-700">บาท</span>
                        </div>
                      </div>
                      {visibleMonthly.length === 0 ? (
                        <p className="p-6 text-base text-slate-600">
                          ไม่มีพนักงานประจำรายเดือนของฝ่าย A และ B ในเดือนนี้
                        </p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table
                            aria-label="ตารางพนักงานประจำรายเดือน"
                            className="min-w-full border-collapse text-left"
                          >
                            <thead className="border-b-2 border-slate-300 bg-slate-50 text-base font-bold text-slate-800">
                              <tr>
                                {!previewAsB ? (
                                  <th className="w-16 px-4 py-3.5 text-center">แสดง</th>
                                ) : null}
                                <th className="px-4 py-3.5">ชื่อพนักงาน</th>
                                <th className="px-4 py-3.5">ตำแหน่ง</th>
                                {!previewAsB ? (
                                  <th className="px-4 py-3.5 text-right text-slate-600">
                                    ต้นทุนจริง
                                  </th>
                                ) : null}
                                <th className="bg-sky-50/80 px-5 py-3.5 text-right text-slate-950">
                                  เงินเดือน (บาท)
                                </th>
                                {!previewAsB ? <th className="w-32 px-4 py-3.5 text-right" /> : null}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {visibleMonthly.map((emp, idx) => (
                                <tr
                                  key={emp.itemKey}
                                  className={`${
                                    idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/80'
                                  } ${!previewAsB && !emp.included ? 'opacity-50' : ''} transition-colors hover:bg-sky-50/40`}
                                >
                                  {!previewAsB ? (
                                    <td className="px-4 py-4 text-center">
                                      <input
                                        type="checkbox"
                                        className="size-5 accent-sky-700"
                                        checked={emp.included}
                                        aria-label={`แสดงพนักงาน ${emp.name}`}
                                        onChange={(e) =>
                                          void toggleItemIncluded(
                                            emp.itemKey,
                                            e.target.checked,
                                            true,
                                            emp.name,
                                          )
                                        }
                                      />
                                    </td>
                                  ) : null}
                                  <td className="px-4 py-4 text-lg font-bold text-slate-950">
                                    {emp.name}
                                    {!previewAsB && emp.isModified ? (
                                      <span className="ml-2 rounded bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                                        ปรับยอดแล้ว
                                      </span>
                                    ) : null}
                                  </td>
                                  <td className="px-4 py-4 text-base font-medium text-slate-700">
                                    {emp.position || '—'}
                                  </td>
                                  {!previewAsB ? (
                                    <td className="px-4 py-4 text-right text-base tabular-nums text-slate-600">
                                      {formatMoney(emp.actualAmount)}
                                    </td>
                                  ) : null}
                                  <td className="bg-sky-50/40 px-5 py-4 text-right text-xl font-extrabold tabular-nums text-slate-950">
                                    {formatMoney(emp.reportedAmount)}
                                  </td>
                                  {!previewAsB ? (
                                    <td className="px-4 py-4 text-right">
                                      <button
                                        type="button"
                                        aria-label={`แก้ไขยอดรายงาน ${emp.name}`}
                                        onClick={() =>
                                          openEditModal({
                                            itemKey: emp.itemKey,
                                            label: emp.name,
                                            actualDescription: emp.name,
                                            actualQty: 1,
                                            actualUnitRate: emp.actualAmount,
                                            actualAmount: emp.actualAmount,
                                            qtyUnitLabel: 'งวดเดือน',
                                            rateLabel: 'ราคาต่อหน่วย / เงินเดือน (บาท)',
                                            supportsRate: false,
                                            defaultIncluded: true,
                                          })
                                        }
                                        className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-ink hover:border-accent hover:text-accent"
                                      >
                                        <Pencil size={13} aria-hidden />
                                        แก้ไขยอด
                                      </button>
                                    </td>
                                  ) : null}
                                </tr>
                              ))}
                            </tbody>
                            <tfoot>
                              <tr className="border-t-2 border-slate-900 bg-slate-100">
                                <td
                                  colSpan={!previewAsB ? 4 : 2}
                                  className="px-4 py-4 text-base font-bold text-slate-900 sm:text-lg"
                                >
                                  รวมเงินเดือนพนักงานประจำ ({includedMonthly.length} คน)
                                </td>
                                <td className="bg-sky-100/70 px-5 py-4 text-right text-2xl font-extrabold tabular-nums text-slate-950">
                                  {formatMoney(monthlyReportedTotal)}
                                </td>
                                {!previewAsB ? <td /> : null}
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      )}
                    </Card>
                  </>
                );
              })()}

              {(() => {
                const p1Rows = report.payroll.dailyWorkers.filter((w) => w.half === '1-15');
                const p2Rows = report.payroll.dailyWorkers.filter((w) => w.half === '16-end');
                const customRows = report.payroll.dailyWorkers.filter((w) => w.half === 'custom');
                const hasBothHalves = p1Rows.length > 0 && p2Rows.length > 0;
                const showP1 = p1Rows.length > 0 && (dailyHalfFilter === 'all' || dailyHalfFilter === '1-15');
                const showP2 = p2Rows.length > 0 && (dailyHalfFilter === 'all' || dailyHalfFilter === '16-end');

                const handleOpenDailyEdit = (w: (typeof report.payroll.dailyWorkers)[number]) => {
                  openEditModal({
                    itemKey: w.itemKey,
                    label: `${w.name} (${w.periodLabel})`,
                    actualDescription: w.name,
                    actualQty: w.isNightGuardOnly ? w.nightCount || 1 : w.actualDays,
                    actualUnitRate: w.actualUnitRate,
                    actualAmount: w.actualAmount,
                    extraFixed: w.isNightGuardOnly
                      ? round2(w.otAmount + w.specialAmount)
                      : w.otAndSpecial,
                    qtyUnitLabel: w.isNightGuardOnly ? 'จำนวนคืนที่นอน' : 'จำนวนวันทำงาน',
                    rateLabel: w.isNightGuardOnly
                      ? 'เรทค่าคนนอนต่อคืน (บาท)'
                      : 'ราคาต่อหน่วย / ค่าแรงต่อวัน (บาท)',
                    supportsRate: true,
                    defaultIncluded: true,
                  });
                };

                return (
                  <Card className="overflow-hidden border-2 border-slate-300 p-0 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-slate-300 bg-slate-100 px-5 py-4">
                      <div>
                        <h4 className="text-lg font-bold text-slate-950 sm:text-xl">
                          2. ตารางคนงานรายวันและคนนอนเฝ้าท่า ({p1Rows.length + p2Rows.length} รายการ
                          {customRows.length > 0 ? ` · เพิ่มเติม ${customRows.length}` : ''})
                        </h4>
                        <p className="mt-0.5 text-sm text-slate-700">
                          คนงานรายวันและคนนอนเฝ้าท่า แยกตามงวด (ไม่รวมคนขับรถรายวัน)
                        </p>
                      </div>
                      {hasBothHalves ? (
                        <div
                          role="group"
                          aria-label="เลือกงวดตารางคนงานรายวัน"
                          className="inline-flex rounded-DEFAULT border border-slate-300 bg-white p-1 text-sm"
                        >
                          {(
                            [
                              { key: 'all', label: 'ทั้ง 2 งวด' },
                              { key: '1-15', label: 'งวด 1 (1–15)' },
                              { key: '16-end', label: 'งวด 2 (16–สิ้นเดือน)' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.key}
                              type="button"
                              aria-pressed={dailyHalfFilter === opt.key}
                              onClick={() => setDailyHalfFilter(opt.key)}
                              className={`cursor-pointer rounded-sm px-3 py-1.5 font-semibold transition-colors ${
                                dailyHalfFilter === opt.key
                                  ? 'bg-accent text-white'
                                  : 'text-slate-700 hover:text-slate-950'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>

                    {p1Rows.length === 0 && p2Rows.length === 0 && customRows.length === 0 ? (
                      <p className="p-6 text-base text-slate-600">
                        ไม่มีคนงานรายวันและคนนอนเฝ้าท่าของฝ่าย A และ B ในเดือนนี้
                      </p>
                    ) : (
                      <div>
                        {showP1 ? (
                          <PartnerBDailyPayrollScheduleTable
                            monthKey={monthKey}
                            half="1-15"
                            rows={p1Rows}
                            mode="workspace"
                            previewAsB={previewAsB}
                            onToggleIncluded={(row, next) =>
                              void toggleItemIncluded(row.itemKey, next, true, row.name)
                            }
                            onEditRow={handleOpenDailyEdit}
                          />
                        ) : null}

                        {showP2 ? (
                          <PartnerBDailyPayrollScheduleTable
                            monthKey={monthKey}
                            half="16-end"
                            rows={p2Rows}
                            mode="workspace"
                            previewAsB={previewAsB}
                            onToggleIncluded={(row, next) =>
                              void toggleItemIncluded(row.itemKey, next, true, row.name)
                            }
                            onEditRow={handleOpenDailyEdit}
                          />
                        ) : null}

                        {customRows.length > 0 ? (
                          <div className="border-t-2 border-slate-300">
                            <div className="border-b border-slate-300 bg-slate-100 px-5 py-3 text-base font-bold text-slate-950">
                              รายการคนงานเพิ่มเติม ({customRows.length} รายการ)
                            </div>
                            <div className="overflow-x-auto">
                              <table className="min-w-full border-collapse text-left text-base">
                                <thead className="border-b-2 border-slate-300 bg-slate-50 font-bold text-slate-800">
                                  <tr>
                                    {!previewAsB ? (
                                      <th className="w-20 px-4 py-3 text-center">ที่มา</th>
                                    ) : null}
                                    <th className="px-4 py-3">รายการ</th>
                                    <th className="px-4 py-3 text-right">จำนวน</th>
                                    <th className="bg-sky-50/80 px-5 py-3 text-right text-slate-950">
                                      จำนวนเงิน (บาท)
                                    </th>
                                    {!previewAsB ? <th className="w-28 px-4 py-3 text-right" /> : null}
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200">
                                  {customRows.map((w, idx) => (
                                    <tr
                                      key={w.itemKey}
                                      className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/80'}
                                    >
                                      {!previewAsB ? (
                                        <td className="px-4 py-3.5 text-center">
                                          <span className="text-xs font-semibold text-emerald-700">
                                            เพิ่มเอง
                                          </span>
                                        </td>
                                      ) : null}
                                      <td className="px-4 py-3.5 text-lg font-bold text-slate-950">
                                        {w.name}
                                      </td>
                                      <td className="px-4 py-3.5 text-right tabular-nums text-slate-800">
                                        {formatMoney(w.reportedDays)}
                                      </td>
                                      <td className="bg-sky-50/40 px-5 py-3.5 text-right text-xl font-extrabold tabular-nums text-slate-950">
                                        {formatMoney(w.reportedAmount)}
                                      </td>
                                      {!previewAsB ? (
                                        <td className="px-4 py-3.5 text-right">
                                          <button
                                            type="button"
                                            aria-label={`ลบรายการ ${w.name}`}
                                            onClick={() => void deleteCustomItem(w.employeeId, w.name)}
                                            className="inline-flex cursor-pointer items-center gap-1 rounded border border-rose-200 bg-rose-50 px-3 py-1.5 text-sm font-medium text-rose-700 hover:bg-rose-100"
                                          >
                                            <Trash2 size={13} aria-hidden />
                                            ลบ
                                          </button>
                                        </td>
                                      ) : null}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    )}
                  </Card>
                );
              })()}
            </div>
          ) : null}

          {/* TAB 3: FLEET (หน้ารถ) */}
          {activeTab === 'fleet' ? (
            <div className="space-y-6 print:hidden">
              {(() => {
                const includedExcavators = report.fleet.excavators.filter((m) => m.included);
                const includedTrucks = report.fleet.trucks.filter((t) => t.included);
                const excavatorReportedTotal = round2(
                  includedExcavators.reduce((sum, m) => sum + m.reportedAmount, 0),
                );
                const truckReportedTotal = round2(
                  includedTrucks.reduce((sum, t) => sum + t.reportedAmount, 0),
                );

                return (
                  <section
                    aria-label="สรุปยอดรวมหน้ารถ"
                    className="rounded-xl border-2 border-slate-300 bg-white p-5 shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="space-y-2">
                        <h3 className="text-xl font-bold tracking-tight text-slate-950 sm:text-2xl">
                          หน้ารถ · {formatMonthLabel(monthKey)}
                        </h3>
                        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-base font-medium text-slate-700">
                          <span>
                            รถแมคโคร {includedExcavators.length} คัน:{' '}
                            <strong className="tabular-nums text-slate-950">
                              {formatMoney(excavatorReportedTotal)} บาท
                            </strong>
                          </span>
                          {includedTrucks.length > 0 ? (
                            <span>
                              รถบรรทุก {includedTrucks.length} คัน:{' '}
                              <strong className="tabular-nums text-slate-950">
                                {formatMoney(truckReportedTotal)} บาท
                              </strong>
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <div className="rounded-xl border-2 border-slate-900 bg-sky-50/90 px-5 py-3 text-right">
                          <div className="text-sm font-semibold text-slate-700 sm:text-base">
                            ยอดรวมค่ารถทั้งหมด
                          </div>
                          <div className="mt-0.5 flex items-baseline justify-end gap-1.5">
                            <span className="text-3xl font-extrabold tabular-nums tracking-tight text-slate-950 sm:text-4xl">
                              {formatMoney(report.fleet.reportedTotal)}
                            </span>
                            <span className="text-lg font-bold text-slate-700">บาท</span>
                          </div>
                        </div>
                        {!previewAsB ? (
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => openCustomModal('fleet')}
                          >
                            <Plus size={15} aria-hidden />
                            เพิ่มรายการค่ารถเพิ่มเติม
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </section>
                );
              })()}

              <Card className="overflow-hidden p-0">
                <div className="border-b border-border bg-slate-50 px-4 py-3">
                  <h4 className="text-sm font-semibold text-ink">รถแมคโคร</h4>
                </div>
                {report.fleet.excavators.length === 0 ? (
                  <p className="p-4 text-xs text-muted">ไม่มีรถขุดของฝ่าย A และ B ในเดือนนี้</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full text-left text-xs sm:text-sm">
                      <thead className="border-b border-border bg-white font-medium text-muted">
                        <tr>
                          {!previewAsB ? <th className="w-12 px-3 py-2 text-center">แสดง</th> : null}
                          <th className="px-3 py-2">เครื่องจักร / รายการ</th>
                          <th className="px-3 py-2">งวด</th>
                          <th className="px-3 py-2 text-right">วันทำงาน</th>
                          <th className="px-3 py-2 text-right">เรท/วัน</th>
                          {!previewAsB ? (
                            <th className="px-3 py-2 text-right">ต้นทุนจริง</th>
                          ) : null}
                          <th className="px-3 py-2 text-right">ยอดรายงาน (100%)</th>
                          {!previewAsB ? <th className="w-28 px-3 py-2 text-right" /> : null}
                        </tr>
                      </thead>
                      <tbody>
                        {report.fleet.excavators
                          .filter((m) => !previewAsB || m.included)
                          .map((m) => (
                            <tr key={m.itemKey} className="border-b border-border last:border-0">
                              {!previewAsB ? (
                                <td className="px-3 py-2 text-center">
                                  {m.custom ? (
                                    <span className="text-[10px] font-semibold text-emerald-700">
                                      เพิ่มเอง
                                    </span>
                                  ) : (
                                    <input
                                      type="checkbox"
                                      className="size-4 accent-sky-700"
                                      checked={m.included}
                                      aria-label={`แสดงรถขุด ${m.machineName}`}
                                      onChange={(e) =>
                                        void toggleItemIncluded(
                                          m.itemKey,
                                          e.target.checked,
                                          true,
                                          m.machineName,
                                        )
                                      }
                                    />
                                  )}
                                </td>
                              ) : null}
                              <td className="px-3 py-2 font-medium text-ink">
                                {m.machineName}
                                {!previewAsB && m.isModified && !m.custom ? (
                                  <span className="ml-1.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800">
                                    ปรับยอดแล้ว
                                  </span>
                                ) : null}
                              </td>
                              <td className="px-3 py-2 text-muted">{m.periodLabel}</td>
                              <td className="px-3 py-2 text-right tabular-nums">
                                {formatMoney(m.reportedDays)} วัน
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums">
                                {formatMoney(m.reportedUnitRate)}
                              </td>
                              {!previewAsB ? (
                                <td className="px-3 py-2 text-right tabular-nums text-muted">
                                  {formatMoney(m.actualAmount)}
                                </td>
                              ) : null}
                              <td className="px-3 py-2 text-right font-semibold tabular-nums text-ink">
                                {formatMoney(m.reportedAmount)}
                              </td>
                              {!previewAsB ? (
                                <td className="px-3 py-2 text-right">
                                  {m.custom ? (
                                    <button
                                      type="button"
                                      aria-label={`ลบรายการ ${m.machineName}`}
                                      onClick={() =>
                                        void deleteCustomItem(m.assetId, m.machineName)
                                      }
                                      className="inline-flex cursor-pointer items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                                    >
                                      <Trash2 size={12} aria-hidden />
                                      ลบ
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      aria-label={`แก้ไขยอดรายงาน ${m.machineName}`}
                                      onClick={() =>
                                        openEditModal({
                                          itemKey: m.itemKey,
                                          label: `${m.machineName} (${m.periodLabel})`,
                                          actualDescription: m.machineName,
                                          actualQty: m.actualDays,
                                          actualUnitRate: m.actualUnitRate,
                                          actualAmount: m.actualAmount,
                                          extraFixed: m.driverOtAmount,
                                          qtyUnitLabel: 'จำนวนวันทำงาน',
                                          rateLabel: 'ราคาต่อหน่วย / เรทรถ+คนขับต่อวัน (บาท)',
                                          supportsRate: true,
                                          defaultIncluded: true,
                                        })
                                      }
                                      className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-ink hover:border-accent hover:text-accent"
                                    >
                                      <Pencil size={12} aria-hidden />
                                      แก้ไขยอด
                                    </button>
                                  )}
                                </td>
                              ) : null}
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>

              {/* Optional Opt-in Dump Trucks */}
              {(!previewAsB && report.fleet.trucks.length > 0) ||
              report.fleet.trucks.some((t) => t.included) ? (
                <Card className="overflow-hidden p-0">
                  <div className="border-b border-border bg-slate-50 px-4 py-3">
                    <h4 className="text-sm font-semibold text-ink">รถบรรทุก</h4>
                    {!previewAsB ? (
                      <p className="text-xs text-muted">
                        ติ๊กเลือกคันที่ใช้ในงานร่วม ฝ่าย A และ B และปรับเรทต่อวันเพื่อคิดกำไรได้ทันที
                      </p>
                    ) : null}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="min-w-full text-left text-xs sm:text-sm">
                      <thead className="border-b border-border bg-white font-medium text-muted">
                        <tr>
                          {!previewAsB ? <th className="w-12 px-3 py-2 text-center">รวม</th> : null}
                          <th className="px-3 py-2">ชื่อรถ</th>
                          <th className="px-3 py-2">ประเภท</th>
                          <th className="px-3 py-2">งวด</th>
                          <th className="px-3 py-2 text-right">วันทำงาน</th>
                          <th className="px-3 py-2 text-right">เรท/วันที่รายงาน</th>
                          {!previewAsB ? (
                            <th className="px-3 py-2 text-right">ต้นทุนจริง</th>
                          ) : null}
                          <th className="px-3 py-2 text-right">ยอดรายงาน (100%)</th>
                          {!previewAsB ? <th className="w-28 px-3 py-2 text-right" /> : null}
                        </tr>
                      </thead>
                      <tbody>
                        {report.fleet.trucks
                          .filter((t) => !previewAsB || t.included)
                          .map((t) => (
                            <tr
                              key={t.itemKey}
                              className={`border-b border-border last:border-0 ${
                                !t.included ? 'bg-slate-50/60 text-muted' : ''
                              }`}
                            >
                              {!previewAsB ? (
                                <td className="px-3 py-2 text-center">
                                  <input
                                    type="checkbox"
                                    className="size-4 accent-sky-700"
                                    checked={t.included}
                                    aria-label={`รวมรถบรรทุก ${t.truckName} (${t.periodLabel})`}
                                    onChange={(e) =>
                                      void toggleItemIncluded(
                                        t.itemKey,
                                        e.target.checked,
                                        false,
                                        `${t.truckName} (${t.periodLabel})`,
                                      )
                                    }
                                  />
                                </td>
                              ) : null}
                              <td className="px-3 py-2 font-medium text-ink">{t.truckName}</td>
                              <td className="px-3 py-2">{t.truckType}</td>
                              <td className="px-3 py-2">{t.periodLabel}</td>
                              <td className="px-3 py-2 text-right tabular-nums">
                                {formatMoney(t.reportedDays)} วัน
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums">
                                {formatMoney(t.reportedUnitRate)}
                              </td>
                              {!previewAsB ? (
                                <td className="px-3 py-2 text-right tabular-nums">
                                  {formatMoney(t.actualAmount)}
                                </td>
                              ) : null}
                              <td className="px-3 py-2 text-right font-semibold tabular-nums text-ink">
                                {formatMoney(t.reportedAmount)}
                              </td>
                              {!previewAsB ? (
                                <td className="px-3 py-2 text-right">
                                  <button
                                    type="button"
                                    aria-label={`แก้ไขยอดรายงาน ${t.truckName}`}
                                    onClick={() =>
                                      openEditModal({
                                        itemKey: t.itemKey,
                                        label: `${t.truckName} (${t.periodLabel})`,
                                        actualDescription: t.truckName,
                                        actualQty: t.actualDays,
                                        actualUnitRate: t.actualUnitRate,
                                        actualAmount: t.actualAmount,
                                        qtyUnitLabel: 'จำนวนวันทำงาน',
                                        rateLabel: 'ราคาต่อหน่วย / เรทเหมาต่อวัน (บาท)',
                                        supportsRate: true,
                                        defaultIncluded: false,
                                      })
                                    }
                                    className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-ink hover:border-accent hover:text-accent"
                                  >
                                    <Pencil size={12} aria-hidden />
                                    แก้ไขเรท
                                  </button>
                                </td>
                              ) : null}
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              ) : null}

              {/* Daily Work Schedule Table for Active Excavators & Dump Trucks */}
              {report.fleet.excavators.some(
                (m) => m.included && !m.custom && Object.keys(m.workDayCells).length > 0,
              ) ||
              report.fleet.trucks.some(
                (t) => t.included && Object.keys(t.workDayCells).length > 0,
              ) ? (
                <Card className="overflow-hidden p-0">
                  <PartnerBFleetWorkScheduleTable
                    monthKey={monthKey}
                    excavators={report.fleet.excavators}
                    trucks={report.fleet.trucks}
                    mode="workspace"
                  />
                </Card>
              ) : null}
            </div>
          ) : null}

          {/* TAB 4: FUEL (หน้าน้ำมัน) */}
          {activeTab === 'fuel' ? (
            <div className="space-y-6 print:hidden">
              <section
                aria-label="สรุปยอดรวมหน้าน้ำมัน"
                className="rounded-xl border-2 border-slate-300 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1.5">
                    <h3 className="text-xl font-bold tracking-tight text-slate-950 sm:text-2xl">
                      หน้าน้ำมัน · {formatMonthLabel(monthKey)}
                    </h3>
                    <p className="text-sm font-medium text-slate-600">
                      จำนวน {report.fuel.items.filter((f) => f.included).length} บิล
                      {report.fuel.totalLiters > 0
                        ? ` · เฉลี่ย ${formatMoney(round2(report.fuel.reportedTotal / report.fuel.totalLiters))} บาท/ลิตร`
                        : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-stretch gap-3">
                    <div className="rounded-xl border-2 border-amber-300 bg-amber-50/80 px-5 py-3 text-right">
                      <div className="text-sm font-semibold text-amber-950 sm:text-base">
                        ปริมาณรวม
                      </div>
                      <div className="mt-0.5 flex items-baseline justify-end gap-1.5">
                        <span className="text-3xl font-extrabold tabular-nums tracking-tight text-slate-950 sm:text-4xl">
                          {formatMoney(report.fuel.totalLiters)}
                        </span>
                        <span className="text-lg font-bold text-amber-900">ลิตร</span>
                      </div>
                    </div>
                    <div className="rounded-xl border-2 border-slate-900 bg-sky-50/90 px-5 py-3 text-right">
                      <div className="text-sm font-semibold text-slate-700 sm:text-base">
                        ยอดรวมค่าน้ำมัน
                      </div>
                      <div className="mt-0.5 flex items-baseline justify-end gap-1.5">
                        <span className="text-3xl font-extrabold tabular-nums tracking-tight text-slate-950 sm:text-4xl">
                          {formatMoney(report.fuel.reportedTotal)}
                        </span>
                        <span className="text-lg font-bold text-slate-700">บาท</span>
                      </div>
                    </div>
                  </div>
                </div>

                {!previewAsB ? (
                  <div className="mt-4 flex flex-wrap items-end justify-end gap-2 border-t border-slate-200 pt-3">
                    <div className="flex items-end gap-1.5 rounded-lg border border-border bg-white p-2">
                      <div className="w-36">
                        <label
                          htmlFor="fuel-batch-markup"
                          className="block text-[11px] font-medium text-muted"
                        >
                          บวกเพิ่มทุกบิล (บาท/ลิตร)
                        </label>
                        <Input
                          id="fuel-batch-markup"
                          type="number"
                          step="0.01"
                          placeholder="เช่น 1.50"
                          value={fuelMarkupInput}
                          onChange={(e) => setFuelMarkupInput(e.target.value)}
                          className="mt-0.5 h-9 text-xs"
                        />
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        className="min-h-9"
                        disabled={saving || fuelMarkupInput.trim() === ''}
                        onClick={() => void applyBatchFuelMarkup()}
                      >
                        ปรับทุกบิล
                      </Button>
                    </div>
                    <Button type="button" variant="secondary" onClick={() => openCustomModal('fuel')}>
                      <Plus size={15} aria-hidden />
                      เพิ่มบิลน้ำมัน
                    </Button>
                  </div>
                ) : null}
              </section>

              <Card className="overflow-hidden p-0">
                {report.fuel.items.length === 0 ? (
                  <p className="p-6 text-center text-sm text-muted">
                    ไม่มีรายการซื้อน้ำมันของฝ่าย A และ B ในเดือนนี้
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full text-left text-xs sm:text-sm">
                      <thead className="border-b border-border bg-slate-50 font-medium text-muted">
                        <tr>
                          {!previewAsB ? <th className="w-12 px-3 py-2 text-center">แสดง</th> : null}
                          <th className="w-24 px-3 py-2">วันที่</th>
                          <th className="px-3 py-2">รายการ / ปั๊มน้ำมัน</th>
                          <th className="px-3 py-2 text-right">ลิตร</th>
                          {!previewAsB ? (
                            <th className="px-3 py-2 text-right">ราคาซื้อจริง/ลิตร</th>
                          ) : null}
                          <th className="px-3 py-2 text-right">ราคา/ลิตร</th>
                          {!previewAsB ? (
                            <th className="px-3 py-2 text-right">ต้นทุนจริง</th>
                          ) : null}
                          <th className="px-3 py-2 text-right">ราคา</th>
                          {!previewAsB ? <th className="w-28 px-3 py-2 text-right" /> : null}
                        </tr>
                      </thead>
                      <tbody>
                        {report.fuel.items
                          .filter((f) => !previewAsB || f.included)
                          .map((f) => (
                            <tr key={f.itemKey} className="border-b border-border last:border-0">
                              {!previewAsB ? (
                                <td className="px-3 py-2 text-center">
                                  {f.custom ? (
                                    <span className="text-[10px] font-semibold text-emerald-700">
                                      เพิ่มเอง
                                    </span>
                                  ) : (
                                    <input
                                      type="checkbox"
                                      className="size-4 accent-sky-700"
                                      checked={f.included}
                                      aria-label={`แสดงบิลน้ำมัน ${f.description}`}
                                      onChange={(e) =>
                                        void toggleItemIncluded(
                                          f.itemKey,
                                          e.target.checked,
                                          true,
                                          f.description,
                                        )
                                      }
                                    />
                                  )}
                                </td>
                              ) : null}
                              <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted">
                                {formatThaiShortDate(f.date)}
                              </td>
                              <td className="px-3 py-2 font-medium text-ink">
                                {f.description}
                                {!previewAsB && f.isModified && !f.custom ? (
                                  <span className="ml-1.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800">
                                    ปรับยอดแล้ว
                                  </span>
                                ) : null}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums">
                                {f.reportedLiters != null ? formatMoney(f.reportedLiters) : '—'}
                              </td>
                              {!previewAsB ? (
                                <td className="px-3 py-2 text-right tabular-nums text-muted">
                                  {f.actualPricePerLiter != null
                                    ? formatMoney(f.actualPricePerLiter)
                                    : '—'}
                                </td>
                              ) : null}
                              <td className="px-3 py-2 text-right font-medium tabular-nums">
                                {f.reportedPricePerLiter != null
                                  ? formatMoney(f.reportedPricePerLiter)
                                  : '—'}
                              </td>
                              {!previewAsB ? (
                                <td className="px-3 py-2 text-right tabular-nums text-muted">
                                  {formatMoney(f.actualAmount)}
                                </td>
                              ) : null}
                              <td className="px-3 py-2 text-right font-semibold tabular-nums text-ink">
                                {formatMoney(f.reportedAmount)}
                              </td>
                              {!previewAsB ? (
                                <td className="px-3 py-2 text-right">
                                  {f.custom ? (
                                    <button
                                      type="button"
                                      aria-label={`ลบรายการ ${f.description}`}
                                      onClick={() => void deleteCustomItem(f.id, f.description)}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                                    >
                                      <Trash2 size={12} aria-hidden />
                                      ลบ
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      aria-label={`แก้ไขยอดรายงาน ${f.description}`}
                                      onClick={() =>
                                        openEditModal({
                                          itemKey: f.itemKey,
                                          label: f.description,
                                          actualDescription: f.description,
                                          actualQty: f.liters,
                                          actualUnitRate: f.actualPricePerLiter,
                                          actualAmount: f.actualAmount,
                                          qtyUnitLabel: 'ปริมาณน้ำมัน (ลิตร)',
                                          rateLabel: 'ราคาต่อหน่วย / ราคาต่อลิตร (บาท)',
                                          supportsRate: f.liters != null && f.liters > 0,
                                          defaultIncluded: true,
                                        })
                                      }
                                      className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-ink hover:border-accent hover:text-accent"
                                    >
                                      <Pencil size={12} aria-hidden />
                                      แก้ไขยอด
                                    </button>
                                  )}
                                </td>
                              ) : null}
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>
          ) : null}

          {/* TAB 5: PRINTABLE A4 REPORT FOR PARTY B */}
          {activeTab === 'print' || isPrinting ? (
            <PartnerBReportSheet
              report={report}
              printedAtLabel={printedAtLabel}
              printedBy={user?.displayName}
            />
          ) : null}
        </>
      )}

      {/* Modal: Edit Single Item for Partner B Report */}
      <Modal
        open={editTarget !== null}
        title="แก้ไขยอดสำหรับรายงานฝั่ง B"
        onClose={() => !saving && setEditTarget(null)}
        footer={
          <>
            {editTarget && config.itemOverrides?.[editTarget.itemKey] ? (
              <Button
                type="button"
                variant="ghost"
                disabled={saving}
                onClick={() => void resetSingleOverride(editTarget.itemKey, editTarget.label)}
              >
                คืนค่าต้นทุนจริง
              </Button>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              disabled={saving}
              onClick={() => setEditTarget(null)}
            >
              ยกเลิก
            </Button>
            <Button type="submit" form="pb-edit-form" disabled={saving}>
              {saving ? 'กำลังบันทึก…' : 'บันทึกยอดรายงาน'}
            </Button>
          </>
        }
      >
        {editTarget ? (
          <form id="pb-edit-form" className="space-y-4" onSubmit={submitEditModal}>
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-muted">
              <p className="font-medium text-ink">{editTarget.label}</p>
              <p className="mt-0.5">
                ต้นทุนจริงในบัญชี: <strong>{formatMoney(editTarget.actualAmount)} บาท</strong> (50% ={' '}
                {formatMoney(round2(editTarget.actualAmount / 2))} บาท) · การแก้ไขนี้มีผลเฉพาะใบรายงานฝั่ง B เท่านั้น
              </p>
            </div>

            <Field id="pb-edit-desc" label="ชื่อรายการที่แสดงในรายงานฝั่ง B">
              <Input
                id="pb-edit-desc"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                required
              />
            </Field>

            {editTarget.supportsRate ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field id="pb-edit-qty" label={editTarget.qtyUnitLabel}>
                  <Input
                    id="pb-edit-qty"
                    type="number"
                    step="0.01"
                    min="0"
                    value={editQty}
                    onChange={(e) => handleQtyOrRateChange(e.target.value, editRate)}
                  />
                </Field>
                <Field id="pb-edit-rate" label={editTarget.rateLabel}>
                  <Input
                    id="pb-edit-rate"
                    type="number"
                    step="0.01"
                    min="0"
                    value={editRate}
                    onChange={(e) => handleQtyOrRateChange(editQty, e.target.value)}
                  />
                </Field>
              </div>
            ) : null}

            <Field
              id="pb-edit-amount"
              label="ยอดรวมที่รายงาน (100% · บาท)"
              hint={`ฝั่ง B จะรับผิดชอบ 50% = ${formatMoney(round2((Number(editAmount) || 0) / 2))} บาท`}
            >
              <Input
                id="pb-edit-amount"
                type="number"
                step="0.01"
                min="0"
                value={editAmount}
                onChange={(e) => {
                  setEditAmount(e.target.value);
                  setAmountTouchedManually(true);
                }}
                required
              />
            </Field>
          </form>
        ) : null}
      </Modal>

      {/* Modal: Add Custom Item for Partner B Report */}
      <Modal
        open={customModalSection !== null}
        title="เพิ่มรายการเพิ่มเติมเฉพาะรายงานฝั่ง B"
        onClose={() => !saving && setCustomModalSection(null)}
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={saving}
              onClick={() => setCustomModalSection(null)}
            >
              ยกเลิก
            </Button>
            <Button type="submit" form="pb-custom-form" disabled={saving}>
              เพิ่มเข้ารายงานฝั่ง B
            </Button>
          </>
        }
      >
        {customModalSection ? (
          <form id="pb-custom-form" className="space-y-4" onSubmit={submitCustomItem}>
            <Field id="pb-cust-date" label="วันที่">
              <Input
                id="pb-cust-date"
                type="date"
                value={customDate}
                onChange={(e) => setCustomDate(e.target.value)}
                required
              />
            </Field>

            {customModalSection === 'general' ? (
              <Field id="pb-cust-cat" label="หมวดหมู่รายจ่าย">
                <Select
                  id="pb-cust-cat"
                  value={customCategoryId}
                  onChange={(e) => setCustomCategoryId(e.target.value)}
                >
                  {expenseCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}

            <Field id="pb-cust-desc" label="ชื่อรายการ">
              <Input
                id="pb-cust-desc"
                value={customDesc}
                onChange={(e) => setCustomDesc(e.target.value)}
                placeholder="เช่น ค่าบริหารจัดการ / ค่าขนย้ายเครื่องจักร"
                required
              />
            </Field>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="pb-cust-qty" label="จำนวน / วัน / ลิตร">
                <Input
                  id="pb-cust-qty"
                  type="number"
                  step="0.01"
                  min="0"
                  value={customQty}
                  onChange={(e) => {
                    const q = e.target.value;
                    setCustomQty(q);
                    if (customRate.trim() !== '' && Number.isFinite(Number(q))) {
                      setCustomAmount(String(round2(Number(q) * Number(customRate))));
                    }
                  }}
                />
              </Field>
              <Field id="pb-cust-rate" label="ราคาต่อหน่วย (ไม่บังคับ)">
                <Input
                  id="pb-cust-rate"
                  type="number"
                  step="0.01"
                  min="0"
                  value={customRate}
                  onChange={(e) => {
                    const r = e.target.value;
                    setCustomRate(r);
                    if (r.trim() !== '' && Number.isFinite(Number(r))) {
                      setCustomAmount(String(round2((Number(customQty) || 1) * Number(r))));
                    }
                  }}
                />
              </Field>
            </div>

            <Field
              id="pb-cust-amt"
              label="ยอดรวมที่รายงาน (100% · บาท)"
              hint={`ฝั่ง B จะจ่าย 50% = ${formatMoney(round2((Number(customAmount) || 0) / 2))} บาท (ไม่เพิ่มรายจ่ายในบัญชีบริษัทจริง)`}
            >
              <Input
                id="pb-cust-amt"
                type="number"
                step="0.01"
                min="0.01"
                value={customAmount}
                onChange={(e) => setCustomAmount(e.target.value)}
                required
              />
            </Field>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}
