import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import FuelSalesOutSection from '../components/FuelSalesOutSection';
import {
  deleteFuelSaleOverride,
  listFuelSaleOverrides,
  saveFuelSaleOverride,
} from '../data/fuelSaleOverrides';
import {
  canSyncGoldenMoleFuelPurchasesMonth,
  isGoldenMoleFuelSalesMonth,
  listGoldenMoleFuelRecords,
  syncGoldenMoleFuelPurchasesMonth,
} from '../data/goldenMoleFuel';
import { deleteLedgerEntry, listLedgerEntries, saveLedgerEntry } from '../data/ledger';
import {
  detachOrDeleteLinkedReimbursement,
  syncLedgerEntryToReimbursement,
} from '../data/reimbursements';
import {
  encodeFuelMeta,
  formatFuelDescription,
  FUEL_CATEGORY_ID,
  isFuelEntry,
  parseFuelMeta,
  summarizeFuelEntries,
} from '../lib/fuelMeta';
import { applyPayerToSourceId, parseManualPayerFromSourceId } from '../lib/ledgerPayer';
import {
  buildFuelPurchasePriceTimeline,
  GOLDENMOLE_FUEL_SALES_MONTH_KEY,
  GOLDENMOLE_FUEL_SYNC_MIN_MONTH_KEY,
  isGoldenMoleFuelLedgerId,
  resolveFuelSales,
  summarizeFuelSales,
  type FuelSaleOverride,
  type GoldenMoleFuelRecord,
} from '../lib/goldenMoleFuel';
import {
  collectMonthKeys,
  currentMonthKey,
  defaultActiveMonth,
  defaultDateForMonth,
  formatMonthLabel,
  isMonthKey,
  shiftMonth,
} from '../lib/ledgerMonth';
import type { FaLedgerEntry } from '../types';
import { formatMoney } from '../types';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import DataTable, { Column } from '../components/ui/DataTable';
import Field from '../components/ui/Field';
import Input from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import MoneyInput from '../components/ui/MoneyInput';
import Select from '../components/ui/Select';

const FUEL_TYPES = ['ดีเซล', 'เบนซิน', 'เบนซิน95', 'เบนซิน91', 'แก๊สโซฮอล์ 95', 'น้ำมันไฮดรอลิก', 'น้ำมันเครื่อง', 'อื่นๆ'];

type FuelRow = {
  entry: FaLedgerEntry;
  vendor: string;
  fuelType: string;
  liters: number | null;
  pricePerLiter: number | null;
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export default function FuelPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlMonth = searchParams.get('month') || '';

  const [entries, setEntries] = useState<FaLedgerEntry[]>([]);
  const [gmRecords, setGmRecords] = useState<GoldenMoleFuelRecord[]>([]);
  const [saleOverrides, setSaleOverrides] = useState<Record<string, FuelSaleOverride>>({});
  const [monthKey, setMonthKey] = useState(() => (isMonthKey(urlMonth) ? urlMonth : currentMonthKey()));
  const [monthResolved, setMonthResolved] = useState(isMonthKey(urlMonth));
  const [loading, setLoading] = useState(true);
  const [gmLoading, setGmLoading] = useState(true);
  const [syncingGm, setSyncingGm] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  const [syncWarning, setSyncWarning] = useState('');
  const [error, setError] = useState('');
  const [gmError, setGmError] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<FaLedgerEntry | null>(null);
  const autoSyncedMonthsRef = useRef<Set<string>>(new Set());

  const [date, setDate] = useState(() => defaultDateForMonth(currentMonthKey()));
  const [vendor, setVendor] = useState('');
  const [fuelType, setFuelType] = useState('ดีเซล');
  const [liters, setLiters] = useState<number | ''>('');
  const [amount, setAmount] = useState<number | ''>('');

  const reload = useCallback(async (opts?: { silent?: boolean; skipAutoSync?: boolean }) => {
    if (!opts?.silent) {
      setLoading(true);
      setGmLoading(true);
    }
    setError('');
    setGmError('');

    const candidateMonth = monthResolved ? monthKey : currentMonthKey();
    if (
      !opts?.skipAutoSync &&
      canSyncGoldenMoleFuelPurchasesMonth(candidateMonth) &&
      !autoSyncedMonthsRef.current.has(candidateMonth)
    ) {
      autoSyncedMonthsRef.current.add(candidateMonth);
      try {
        await syncGoldenMoleFuelPurchasesMonth(candidateMonth, { mode: 'auto' });
        setSyncWarning('');
      } catch (syncErr) {
        setSyncWarning(
          syncErr instanceof Error
            ? syncErr.message
            : 'ดึงข้อมูลรับน้ำมันจากเว็บหลักไม่สำเร็จ',
        );
      }
    }

    const [ledgerRes, gmRes, overridesRes] = await Promise.allSettled([
      listLedgerEntries(),
      isGoldenMoleFuelSalesMonth(candidateMonth)
        ? listGoldenMoleFuelRecords(candidateMonth)
        : Promise.resolve([] as GoldenMoleFuelRecord[]),
      listFuelSaleOverrides(),
    ]);

    let fuelOnly: FaLedgerEntry[] = [];
    if (ledgerRes.status === 'fulfilled') {
      fuelOnly = ledgerRes.value.filter(isFuelEntry);
      setEntries(fuelOnly);
    } else {
      setError(
        ledgerRes.reason instanceof Error
          ? ledgerRes.reason.message
          : 'โหลดรายการซื้อน้ำมันไม่สำเร็จ',
      );
    }

    let gmList: GoldenMoleFuelRecord[] = [];
    if (gmRes.status === 'fulfilled') {
      gmList = gmRes.value;
      setGmRecords(gmList);
    } else {
      setGmError(
        gmRes.reason instanceof Error
          ? gmRes.reason.message
          : 'เชื่อมต่อฐานข้อมูลเว็บหลักไม่สำเร็จ',
      );
    }

    if (overridesRes.status === 'fulfilled') {
      setSaleOverrides(overridesRes.value);
    }

    const activeMonth = monthResolved
      ? monthKey
      : defaultActiveMonth(
          [...fuelOnly.map((e) => e.date), ...gmList.map((r) => r.date)],
          currentMonthKey(),
        );
    if (!monthResolved) {
      setMonthKey(activeMonth);
      setMonthResolved(true);
    }

    if (activeMonth !== candidateMonth) {
      if (
        !opts?.skipAutoSync &&
        canSyncGoldenMoleFuelPurchasesMonth(activeMonth) &&
        !autoSyncedMonthsRef.current.has(activeMonth)
      ) {
        autoSyncedMonthsRef.current.add(activeMonth);
        try {
          await syncGoldenMoleFuelPurchasesMonth(activeMonth, { mode: 'auto' });
          setSyncWarning('');
          const refreshed = await listLedgerEntries();
          setEntries(refreshed.filter(isFuelEntry));
        } catch (syncErr) {
          setSyncWarning(
            syncErr instanceof Error
              ? syncErr.message
              : 'ดึงข้อมูลรับน้ำมันจากเว็บหลักไม่สำเร็จ',
          );
        }
      }
      if (isGoldenMoleFuelSalesMonth(activeMonth)) {
        try {
          const salesForActive = await listGoldenMoleFuelRecords(activeMonth);
          setGmRecords(salesForActive);
          setGmError('');
        } catch (err) {
          setGmError(err instanceof Error ? err.message : 'เชื่อมต่อฐานข้อมูลเว็บหลักไม่สำเร็จ');
        }
      } else {
        setGmRecords([]);
      }
    }

    setLoading(false);
    setGmLoading(false);
  }, [monthKey, monthResolved]);

  const reloadGoldenMole = useCallback(async () => {
    if (!isGoldenMoleFuelSalesMonth(monthKey)) {
      setGmRecords([]);
      return;
    }
    setGmLoading(true);
    setGmError('');
    try {
      const [gmList, overrides] = await Promise.all([
        listGoldenMoleFuelRecords(monthKey),
        listFuelSaleOverrides().catch(() => saleOverrides),
      ]);
      setGmRecords(gmList);
      setSaleOverrides(overrides);
    } catch (err) {
      setGmError(err instanceof Error ? err.message : 'เชื่อมต่อฐานข้อมูลเว็บหลักไม่สำเร็จ');
    } finally {
      setGmLoading(false);
    }
  }, [monthKey, saleOverrides]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const monthOptions = useMemo(
    () =>
      collectMonthKeys(
        [
          ...entries.map((e) => e.date),
          `${GOLDENMOLE_FUEL_SALES_MONTH_KEY}-01`,
          `${GOLDENMOLE_FUEL_SYNC_MIN_MONTH_KEY}-01`,
        ],
        currentMonthKey(),
      ),
    [entries],
  );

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
    if (!canSyncGoldenMoleFuelPurchasesMonth(monthKey)) return;
    setSyncingGm(true);
    setSyncMessage('');
    setSyncWarning('');
    try {
      const res = await syncGoldenMoleFuelPurchasesMonth(monthKey, { mode: 'force' });
      await reload({ silent: true, skipAutoSync: true });
      const unpricedNote =
        res.stats.unpricedRecords > 0
          ? ` · รอใส่ยอดเงิน ${res.stats.unpricedRecords} รายการ`
          : '';
      setSyncMessage(
        `ดึงข้อมูลน้ำมันจากเว็บหลักประจำเดือน ${formatMonthLabel(monthKey)} แล้ว · รับเข้าถังหลัก ${res.stats.stockInRecords} รายการ (${formatMoney(res.stats.totalLiters)} ลิตร)${unpricedNote}`,
      );
    } catch (err) {
      setSyncWarning(
        err instanceof Error ? err.message : 'ดึงข้อมูลรับน้ำมันจากเว็บหลักไม่สำเร็จ',
      );
    } finally {
      setSyncingGm(false);
    }
  };

  const monthEntries = useMemo(
    () =>
      entries
        .filter((e) => e.date.startsWith(monthKey))
        .slice()
        .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)),
    [entries, monthKey],
  );

  const isSalesMonth = isGoldenMoleFuelSalesMonth(monthKey);

  const purchaseTimeline = useMemo(
    () => buildFuelPurchasePriceTimeline(entries),
    [entries],
  );

  const monthFuelSales = useMemo(() => {
    if (!isSalesMonth) return [];
    const monthRecords = gmRecords.filter((r) => r.date.startsWith(monthKey));
    return resolveFuelSales(monthRecords, purchaseTimeline, saleOverrides);
  }, [isSalesMonth, gmRecords, monthKey, purchaseTimeline, saleOverrides]);

  const summary = useMemo(() => summarizeFuelEntries(monthEntries), [monthEntries]);
  const salesSummary = useMemo(() => summarizeFuelSales(monthFuelSales), [monthFuelSales]);
  const netPurchaseAmount = round2(summary.totalAmount - salesSummary.totalAmount);
  const netPurchaseLiters = round2(summary.totalLiters - salesSummary.totalLiters);

  const rows: FuelRow[] = useMemo(
    () =>
      monthEntries.map((entry) => {
        const meta = parseFuelMeta(entry);
        const pricePerLiter =
          meta.liters != null && meta.liters > 0 && entry.amount > 0
            ? Math.round((entry.amount / meta.liters) * 100) / 100
            : null;
        return {
          entry,
          vendor: meta.vendor,
          fuelType: meta.fuelType,
          liters: meta.liters,
          pricePerLiter,
        };
      }),
    [monthEntries],
  );

  const openCreate = () => {
    setEditing(null);
    setDate(defaultDateForMonth(monthKey));
    setVendor('');
    setFuelType('ดีเซล');
    setLiters('');
    setAmount('');
    setOpen(true);
  };

  const openEdit = (row: FuelRow) => {
    setEditing(row.entry);
    setDate(row.entry.date);
    setVendor(row.vendor);
    setFuelType(row.fuelType || 'ดีเซล');
    setLiters(row.liters ?? '');
    setAmount(row.entry.amount > 0 ? row.entry.amount : '');
    setOpen(true);
  };

  const handleSaveSaleOverride = async (
    txId: string,
    pricePerLiter: number | null,
    overrideAmount: number | null,
  ) => {
    const saved = await saveFuelSaleOverride({
      txId,
      pricePerLiter,
      amount: overrideAmount,
      updatedBy: user?.username,
    });
    setSaleOverrides((prev) => ({ ...prev, [saved.txId]: saved }));
  };

  const handleResetSaleOverride = async (txId: string) => {
    await deleteFuelSaleOverride(txId);
    setSaleOverrides((prev) => {
      const next = { ...prev };
      delete next[txId];
      return next;
    });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!vendor.trim() || amount === '' || Number(amount) <= 0) return;
    const litersNum = liters !== '' && Number(liters) > 0 ? Number(liters) : null;
    const meta = { vendor: vendor.trim(), fuelType: fuelType.trim() || 'ดีเซล', liters: litersNum };
    const existingPayer = parseManualPayerFromSourceId(editing?.sourceId);
    try {
      const saved = await saveLedgerEntry({
        id: editing?.id,
        date,
        description: formatFuelDescription(meta),
        categoryId: FUEL_CATEGORY_ID,
        entryType: 'expense',
        quantity: litersNum ?? 1,
        amount: Number(amount),
        paidBy: editing?.paidBy ?? null,
        source: 'manual',
        sourceId: applyPayerToSourceId(encodeFuelMeta(meta), existingPayer),
        createdBy: user?.username,
      });
      const savedId = saved?.id || editing?.id;
      if (savedId && existingPayer) {
        await syncLedgerEntryToReimbursement({
          ledgerEntryId: savedId,
          date: saved?.date ?? date,
          description: saved?.description ?? formatFuelDescription(meta),
          categoryId: FUEL_CATEGORY_ID,
          quantity: saved?.quantity ?? (litersNum ?? 1),
          amount: saved?.amount ?? Number(amount),
          entryType: 'expense',
          payer: existingPayer,
          approvedBy: user?.username || user?.displayName || 'admin',
        });
      }
      setOpen(false);
      const entryMonth = date.slice(0, 7);
      if (isMonthKey(entryMonth) && entryMonth !== monthKey) {
        onMonthChange(entryMonth);
      }
      await reload({ silent: true, skipAutoSync: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  };

  const previewRate =
    liters !== '' && Number(liters) > 0 && amount !== '' && Number(amount) > 0
      ? Math.round((Number(amount) / Number(liters)) * 100) / 100
      : null;

  const columns: Column<FuelRow>[] = [
    { key: 'date', header: 'วันที่', className: 'whitespace-nowrap', render: (r) => r.entry.date },
    {
      key: 'vendor',
      header: 'แหล่งซื้อ / ปั๊มน้ำมัน',
      render: (r) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium text-ink">{r.vendor}</span>
          {isGoldenMoleFuelLedgerId(r.entry.id) ? (
            <span className="inline-flex rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-800">
              จากเว็บหลัก
            </span>
          ) : null}
        </div>
      ),
    },
    {
      key: 'type',
      header: 'ประเภทน้ำมัน',
      className: 'whitespace-nowrap',
      render: (r) => (
        <span className="inline-flex rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-900">
          {r.fuelType}
        </span>
      ),
    },
    {
      key: 'liters',
      header: 'ปริมาณ (ลิตร)',
      className: 'text-right tabular-nums whitespace-nowrap',
      render: (r) => (r.liters != null ? formatMoney(r.liters) : '—'),
    },
    {
      key: 'price',
      header: 'ราคา/ลิตร (บาท)',
      className: 'text-right tabular-nums whitespace-nowrap',
      render: (r) => (r.pricePerLiter != null ? formatMoney(r.pricePerLiter) : '—'),
    },
    {
      key: 'amount',
      header: 'รวมเป็นเงิน (บาท)',
      className: 'text-right tabular-nums font-semibold whitespace-nowrap',
      render: (r) =>
        r.entry.amount > 0 ? (
          formatMoney(r.entry.amount)
        ) : (
          <span className="inline-flex rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">
            รอใส่ยอดเงิน
          </span>
        ),
    },
    {
      key: 'actions',
      header: '',
      className: 'w-[1%] whitespace-nowrap',
      render: (r) => (
        <div className="flex justify-end gap-1">
          <Button
            variant="ghost"
            className={`min-h-9 px-2 ${r.entry.amount <= 0 ? 'font-medium text-accent' : ''}`}
            onClick={() => openEdit(r)}
          >
            {r.entry.amount > 0 ? 'แก้ไข' : 'ใส่ยอดเงิน'}
          </Button>
          <Button
            variant="ghost"
            className="min-h-9 px-2 text-destructive"
            onClick={() => {
              if (!window.confirm(`ลบรายการ "${r.vendor}" วันที่ ${r.entry.date}?`)) return;
              void detachOrDeleteLinkedReimbursement(r.entry.id)
                .then(() => deleteLedgerEntry(r.entry.id))
                .then(() => reload({ silent: true, skipAutoSync: true }))
                .catch((err) => setError(err instanceof Error ? err.message : 'ลบรายการไม่สำเร็จ'));
            }}
          >
            ลบ
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">รายการซื้อน้ำมัน</h2>
          <p className="mt-1 text-sm text-muted">
            บันทึกรายการซื้อน้ำมัน (เชื่อมสมุดรายรับ-รายจ่าย) · ดึงรายการขายน้ำมันออกตั้งแต่เดือน{formatMonthLabel(GOLDENMOLE_FUEL_SALES_MONTH_KEY)} และดึงรายการรับน้ำมันเข้าถังหลักตั้งแต่เดือน{formatMonthLabel(GOLDENMOLE_FUEL_SYNC_MIN_MONTH_KEY)} จากเว็บหลัก
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to={`/ledger?month=${encodeURIComponent(monthKey)}&category=${FUEL_CATEGORY_ID}`}
            className="inline-flex min-h-11 items-center justify-center rounded-DEFAULT border border-border bg-white px-3 text-sm font-medium text-ink transition-colors hover:bg-slate-50"
          >
            ดูในรายรับ-รายจ่าย
          </Link>
          <Button onClick={openCreate}>บันทึกซื้อน้ำมัน</Button>
        </div>
      </div>

      <Card className="p-4">
        <Field id="fuel-month" label="เดือน">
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
              id="fuel-month"
              className="w-auto min-w-[10rem] max-w-[16rem]"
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
              disabled={shiftMonth(monthKey, 1) > currentMonthKey() && !monthOptions.includes(shiftMonth(monthKey, 1))}
              onClick={() => onMonthChange(shiftMonth(monthKey, 1))}
            >
              ›
            </Button>
            <span className="ml-2 text-sm text-muted">{formatMonthLabel(monthKey)}</span>
          </div>
        </Field>
      </Card>

      {canSyncGoldenMoleFuelPurchasesMonth(monthKey) ? (
        <Card className="space-y-1.5 border-sky-200/80 bg-sky-50/40 p-3 sm:px-4">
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
              ประจำเดือน {formatMonthLabel(monthKey)} · ดึงรายการรับน้ำมันเข้าถังหลัก (กด “ใส่ยอดเงิน” เพื่อกรอกชื่อปั๊มและยอดบิล) และรายการขายน้ำมันออก
            </p>
            <Button
              type="button"
              variant="secondary"
              className="min-h-10 text-xs sm:text-sm"
              disabled={syncingGm || loading}
              onClick={() => void handleManualSync()}
            >
              <RefreshCw size={15} aria-hidden className={syncingGm ? 'animate-spin' : ''} />
              {syncingGm ? 'กำลังดึงจากเว็บหลัก…' : 'ดึงข้อมูลน้ำมันจากเว็บหลัก'}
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

      {isSalesMonth ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <Card className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted">ยอดซื้อน้ำมัน (สมุดบัญชี)</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">
              {formatMoney(summary.totalAmount)}
              <span className="ml-1 text-sm font-normal text-muted">บาท</span>
            </p>
            <p className="mt-1 text-xs text-muted tabular-nums">
              {formatMoney(summary.totalLiters)} ลิตร · {summary.count} รายการ
              {summary.avgPricePerLiter > 0 ? ` · เฉลี่ย ${formatMoney(summary.avgPricePerLiter)} บ./ลิตร` : ''}
            </p>
          </Card>

          <Card className="border-emerald-200 bg-emerald-50/50 p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-emerald-900">
              ขายน้ำมันออก (นายกเบิก · รถสิบล้อ(นายก))
            </p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-emerald-800">
              {formatMoney(salesSummary.totalAmount)}
              <span className="ml-1 text-sm font-normal text-muted">บาท</span>
            </p>
            <p className="mt-1 text-xs text-muted tabular-nums">
              {formatMoney(salesSummary.totalLiters)} ลิตร · {salesSummary.count} รายการ
              {salesSummary.avgPricePerLiter > 0 ? ` · เฉลี่ย ${formatMoney(salesSummary.avgPricePerLiter)} บ./ลิตร` : ''}
            </p>
          </Card>

          <Card className="border-amber-200 bg-amber-50/50 p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-amber-900">
              ยอดซื้อสุทธิ (ซื้อ − ขายออก)
            </p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">
              {formatMoney(netPurchaseAmount)}
              <span className="ml-1 text-sm font-normal text-muted">บาท</span>
            </p>
            <p className="mt-1 text-xs text-muted tabular-nums">
              {summary.totalLiters > 0
                ? `สุทธิ ${formatMoney(netPurchaseLiters)} ลิตร · เฉพาะหน้านี้`
                : 'คำนวณเฉพาะหน้านี้ (ไม่ลงสมุดบัญชี)'}
            </p>
          </Card>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted">ยอดรวมปริมาณน้ำมัน</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">
              {formatMoney(summary.totalLiters)}
              <span className="ml-1 text-sm font-normal text-muted">ลิตร</span>
            </p>
          </Card>
          <Card className="border-amber-200 bg-amber-50/50 p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-amber-900">รวมค่าใช้จ่ายทั้งหมด</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">
              {formatMoney(summary.totalAmount)}
              <span className="ml-1 text-sm font-normal text-muted">บาท</span>
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted">ราคาเฉลี่ย / ลิตร</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">
              {summary.avgPricePerLiter > 0 ? formatMoney(summary.avgPricePerLiter) : '—'}
              {summary.avgPricePerLiter > 0 ? <span className="ml-1 text-sm font-normal text-muted">บาท</span> : null}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted">จำนวนรายการซื้อ</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">
              {summary.count}
              <span className="ml-1 text-sm font-normal text-muted">รายการ</span>
            </p>
          </Card>
        </div>
      )}

      <Card className="overflow-hidden p-0">
        <div className="border-b border-border px-4 py-3.5 sm:px-5">
          <h3 className="text-base font-semibold text-ink">
            รายการซื้อน้ำมัน (สมุดบัญชี) · {formatMonthLabel(monthKey)}
          </h3>
          <p className="mt-0.5 text-xs text-muted">
            เชื่อมกับหมวด “น้ำมัน” ในหน้ารายรับ-รายจ่ายโดยตรง
          </p>
        </div>
        <div className="p-4 sm:p-5">
          {error ? <p className="mb-3 text-sm text-destructive">{error}</p> : null}
          {loading ? (
            <p className="text-sm text-muted">กำลังโหลด…</p>
          ) : (
            <DataTable
              columns={columns}
              rows={rows}
              rowKey={(r) => r.entry.id}
              emptyText={`ยังไม่มีรายการซื้อน้ำมันในเดือน${formatMonthLabel(monthKey)}`}
            />
          )}
        </div>
      </Card>

      {isSalesMonth ? (
        <FuelSalesOutSection
          monthKey={monthKey}
          sales={monthFuelSales}
          loading={gmLoading}
          error={gmError}
          onRetry={() => void reloadGoldenMole()}
          onSaveOverride={handleSaveSaleOverride}
          onResetOverride={handleResetSaleOverride}
        />
      ) : (
        <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm text-muted">
            รายการขายน้ำมันออก (นายกเบิก · รถสิบล้อ(นายก)) จากเว็บหลัก goldenmole.pro แสดงตั้งแต่เดือน
            {formatMonthLabel(GOLDENMOLE_FUEL_SALES_MONTH_KEY)} เป็นต้นไป
          </p>
          <Button
            type="button"
            variant="secondary"
            className="min-h-10 px-3 text-xs"
            onClick={() => onMonthChange(GOLDENMOLE_FUEL_SALES_MONTH_KEY)}
          >
            ดูเดือน{formatMonthLabel(GOLDENMOLE_FUEL_SALES_MONTH_KEY)}
          </Button>
        </Card>
      )}

      <Modal
        open={open}
        title={editing ? 'แก้ไขรายการซื้อน้ำมัน' : 'บันทึกรายการซื้อน้ำมัน'}
        onClose={() => setOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              ยกเลิก
            </Button>
            <Button type="submit" form="fuel-form">
              บันทึก
            </Button>
          </>
        }
      >
        <form id="fuel-form" className="space-y-4" onSubmit={submit}>
          <Field id="fuel-date" label="วันที่">
            <Input id="fuel-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
          <Field id="fuel-vendor" label="แหล่งซื้อ / ปั๊มน้ำมัน">
            <Input
              id="fuel-vendor"
              placeholder="เช่น คลังน้ำมันลำปาง / ปั๊ม PT / ค่าเดินทาง"
              value={vendor}
              onChange={(e) => setVendor(e.target.value)}
              required
            />
          </Field>
          <Field id="fuel-type" label="ประเภทน้ำมัน">
            <Select id="fuel-type" value={fuelType} onChange={(e) => setFuelType(e.target.value)}>
              {FUEL_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="fuel-liters" label="ปริมาณ (ลิตร)" hint="เว้นว่างได้หากเป็นยอดเหมาไม่ระบุลิตร">
              <MoneyInput id="fuel-liters" placeholder="เช่น 12000" value={liters} onValueChange={setLiters} />
            </Field>
            <Field id="fuel-amt" label="รวมเป็นเงิน (บาท)">
              <MoneyInput id="fuel-amt" placeholder="0" value={amount} onValueChange={setAmount} required />
            </Field>
          </div>
          {previewRate != null ? (
            <p className="text-sm text-muted">
              คำนวณราคาเฉลี่ย:{' '}
              <span className="font-semibold tabular-nums text-ink">{formatMoney(previewRate)}</span> บาท/ลิตร
            </p>
          ) : null}
        </form>
      </Modal>
    </div>
  );
}
