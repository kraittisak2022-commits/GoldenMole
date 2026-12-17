import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lock,
  Plus,
  Printer,
  Search,
  SlidersHorizontal,
  Unlock,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import PrintableCompanyLedgerPanel from '../components/reports/PrintableCompanyLedgerPanel';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import Field from '../components/ui/Field';
import Input from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import MoneyInput from '../components/ui/MoneyInput';
import Select from '../components/ui/Select';
import { recordAuditLog } from '../data/auditLogs';
import { listCategories, sortCategories } from '../data/categories';
import {
  closeCompanyLedgerMonth,
  listCompanyLedgerClosings,
  reopenCompanyLedgerMonth,
  saveCompanyLedgerOpeningOverride,
} from '../data/companyLedgerClosings';
import { listExcavatorLedgerEntries } from '../data/excavatorLedger';
import {
  deleteLedgerEntry,
  listLedgerEntries,
  saveLedgerEntry,
  updateLedgerEntryPaymentChannel,
} from '../data/ledger';
import { listPayers } from '../data/payers';
import { listPayrollLedgerEntries } from '../data/payrollLedger';
import { listReimbursements } from '../data/reimbursements';
import { updateSalaryAdvancePaymentChannel } from '../data/salaryAdvances';
import { diffFields, diffLedgerEntry } from '../lib/auditLog';
import {
  buildCompanyLedgerTimeline,
  COMPANY_CASH_ORIGIN_LABEL,
  COMPANY_LEDGER_START_MONTH_KEY,
  type CompanyCashOrigin,
  type FaCompanyLedgerClosing,
} from '../lib/companyLedger';
import {
  isDerivedExcavatorEntry,
  isDerivedTruckPaidEntry,
  mergeLedgerWithExcavator,
  parseExcavatorLedgerSourceId,
  parsePaidTruckLedgerSourceId,
} from '../lib/excavatorLedger';
import {
  currentMonthKey,
  defaultActiveMonth,
  defaultDateForMonth,
  formatMonthLabel,
  formatThaiShortDate,
  isMonthKey,
  shiftMonth,
} from '../lib/ledgerMonth';
import { formatLedgerEntryDescription } from '../lib/ledgerPayer';
import {
  isDerivedPayrollEntry,
  isDerivedSalaryAdvanceEntry,
  mergeLedgerWithPayroll,
  parsePayrollLedgerSourceId,
  parseSalaryAdvanceLedgerSourceId,
} from '../lib/payrollLedger';
import type {
  EntryType,
  FaCategory,
  FaLedgerEntry,
  FaReimbPayer,
  FaReimbursement,
  LedgerPaidBy,
  PaymentChannel,
} from '../types';
import { formatMoney, LEDGER_PAID_BY_LABEL, PAYMENT_CHANNEL_LABEL } from '../types';

function clampCompanyLedgerMonth(candidate: string): string {
  if (!isMonthKey(candidate)) return COMPANY_LEDGER_START_MONTH_KEY;
  return candidate < COMPANY_LEDGER_START_MONTH_KEY ? COMPANY_LEDGER_START_MONTH_KEY : candidate;
}

function formatSignedMoney(amount: number): string {
  if (amount > 0) return `+${formatMoney(amount)}`;
  if (amount < 0) return `-${formatMoney(Math.abs(amount))}`;
  return '0';
}

const ORIGIN_BADGE_CLASS: Record<CompanyCashOrigin, string> = {
  income: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  company_direct: 'border-slate-200 bg-slate-100 text-slate-700',
  reimbursement_repaid: 'border-sky-200 bg-sky-50 text-sky-800',
  payroll: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  salary_advance: 'border-violet-200 bg-violet-50 text-violet-800',
  fleet: 'border-amber-200 bg-amber-50 text-amber-800',
};

export default function CompanyLedgerPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlMonth = searchParams.get('month') || '';

  const [entries, setEntries] = useState<FaLedgerEntry[]>([]);
  const [categories, setCategories] = useState<FaCategory[]>([]);
  const [reimbursements, setReimbursements] = useState<FaReimbursement[]>([]);
  const [payers, setPayers] = useState<FaReimbPayer[]>([]);
  const [closings, setClosings] = useState<FaCompanyLedgerClosing[]>([]);

  const [monthKey, setMonthKey] = useState(() =>
    clampCompanyLedgerMonth(isMonthKey(urlMonth) ? urlMonth : currentMonthKey()),
  );
  const [monthResolved, setMonthResolved] = useState(isMonthKey(urlMonth));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  // Table filters
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Entry modal
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<FaLedgerEntry | null>(null);
  const [entryType, setEntryType] = useState<EntryType>('expense');
  const [entryDate, setEntryDate] = useState(() => defaultDateForMonth(currentMonthKey()));
  const [entryDesc, setEntryDesc] = useState('');
  const [entryCategoryId, setEntryCategoryId] = useState('');
  const [entryQty, setEntryQty] = useState<number | ''>(1);
  const [entryAmount, setEntryAmount] = useState<number | ''>('');
  const [entryPaidBy, setEntryPaidBy] = useState<LedgerPaidBy | ''>('');
  const [entryChannel, setEntryChannel] = useState<PaymentChannel>('bank');
  const [entryBusy, setEntryBusy] = useState(false);
  const [channelBusyId, setChannelBusyId] = useState<string | null>(null);

  // Opening balance override modal
  const [openingModalOpen, setOpeningModalOpen] = useState(false);
  const [openingInput, setOpeningInput] = useState('');
  const [openingBusy, setOpeningBusy] = useState(false);

  // Cutoff / month-end closing modal
  const [cutoffModalOpen, setCutoffModalOpen] = useState(false);
  const [actualCashInput, setActualCashInput] = useState('');
  const [cutoffNotes, setCutoffNotes] = useState('');
  const [cutoffBusy, setCutoffBusy] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);

  const reload = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    setError('');
    try {
      const [led, payrollLed, excLed, cats, reimbs, payerList, closingList] = await Promise.all([
        listLedgerEntries(),
        listPayrollLedgerEntries({
          paidOnly: true,
          excludeDirectPaid: true,
          deductAdvances: true,
          includeAdvances: true,
          includeDrivers: true,
          combineMonthly: true,
          dateMode: 'payment_date',
        }).catch(() => [] as FaLedgerEntry[]),
        listExcavatorLedgerEntries({
          paidOnly: true,
          includePaidTrucks: true,
          excludeDirectPaidRental: true,
          rentalOnly: true,
          compactLabel: true,
          dateMode: 'payment_date',
        }).catch(() => [] as FaLedgerEntry[]),
        listCategories({ includeArchived: true }),
        listReimbursements().catch(() => [] as FaReimbursement[]),
        listPayers({ includeInactive: true }).catch(() => [] as FaReimbPayer[]),
        listCompanyLedgerClosings().catch(() => [] as FaCompanyLedgerClosing[]),
      ]);
      const merged = mergeLedgerWithExcavator(mergeLedgerWithPayroll(led, payrollLed), excLed);
      setEntries(merged);
      setCategories(cats);
      setReimbursements(reimbs);
      setPayers(payerList);
      setClosings(closingList);

      if (!monthResolved) {
        const candidateDates = [
          ...merged.map((e) => e.date),
          ...closingList.map((c) => `${c.monthKey}-01`),
        ].filter((d) => (d || '').slice(0, 7) >= COMPANY_LEDGER_START_MONTH_KEY);
        const active = clampCompanyLedgerMonth(
          defaultActiveMonth(candidateDates, clampCompanyLedgerMonth(currentMonthKey())),
        );
        setMonthKey(active);
        setMonthResolved(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'โหลดข้อมูลรายรับ-รายจ่ายไม่สำเร็จ');
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, [monthResolved]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (isMonthKey(urlMonth)) {
      const clamped = clampCompanyLedgerMonth(urlMonth);
      if (clamped !== monthKey) {
        setMonthKey(clamped);
        setMonthResolved(true);
      }
    }
  }, [urlMonth, monthKey]);

  const setActiveMonth = useCallback(
    (nextMonth: string) => {
      if (!isMonthKey(nextMonth)) return;
      const clamped = clampCompanyLedgerMonth(nextMonth);
      setMonthKey(clamped);
      setMonthResolved(true);
      setCategoryFilter('');
      setTypeFilter('all');
      setSearchQuery('');
      const next = new URLSearchParams(searchParams);
      next.set('month', clamped);
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const catNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories],
  );

  const payersById = useMemo(() => new Map(payers.map((p) => [p.id, p])), [payers]);
  const reimbursementsById = useMemo(
    () => new Map(reimbursements.map((r) => [r.id, r])),
    [reimbursements],
  );
  const reimbursementsByLedgerId = useMemo(() => {
    const map = new Map<string, FaReimbursement>();
    for (const r of reimbursements) {
      if (r.ledgerEntryId) map.set(r.ledgerEntryId, r);
    }
    return map;
  }, [reimbursements]);

  const payerContext = useMemo(
    () => ({ reimbursementsById, reimbursementsByLedgerId, payersById }),
    [reimbursementsById, reimbursementsByLedgerId, payersById],
  );

  const timeline = useMemo(
    () =>
      buildCompanyLedgerTimeline({
        entries,
        payerContext,
        closings,
        targetMonthKey: monthKey,
        minMonthKey: COMPANY_LEDGER_START_MONTH_KEY,
        currentMonth: currentMonthKey(),
      }),
    [entries, payerContext, closings, monthKey],
  );

  const activeMonth = useMemo(() => {
    const found = timeline.byMonth.get(monthKey);
    if (found) return found;
    return (
      timeline.months[timeline.months.length - 1] || {
        monthKey,
        openingBalance: 0,
        openingSource: 'initial' as const,
        autoCarriedOpening: 0,
        income: 0,
        expense: 0,
        monthlyNet: 0,
        availableFunds: 0,
        closingBalance: 0,
        entryCount: 0,
        incomeCount: 0,
        expenseCount: 0,
        excludedAdvanceCount: 0,
        excludedAdvanceAmount: 0,
        closing: null,
        isClosed: false,
        snapshotDrift: 0,
        cashVariance: null,
        rows: [],
      }
    );
  }, [timeline, monthKey]);

  const monthOptionsDesc = useMemo(
    () => timeline.months.map((m) => m.monthKey).slice().reverse(),
    [timeline.months],
  );

  const prevMonthKey = useMemo(() => shiftMonth(monthKey, -1), [monthKey]);
  const nextMonthKey = useMemo(() => shiftMonth(monthKey, 1), [monthKey]);
  const monthLabel = useMemo(() => formatMonthLabel(monthKey), [monthKey]);
  const prevMonthLabel = useMemo(() => formatMonthLabel(prevMonthKey), [prevMonthKey]);
  const nextMonthLabel = useMemo(() => formatMonthLabel(nextMonthKey), [nextMonthKey]);

  const filterCategoryOptions = useMemo(() => {
    const usedIds = new Set(activeMonth.rows.map((r) => r.entry.categoryId));
    const usedCats = categories.filter((c) => usedIds.has(c.id));
    return sortCategories(usedCats);
  }, [activeMonth.rows, categories]);

  const isFiltered =
    typeFilter !== 'all' || categoryFilter !== '' || searchQuery.trim() !== '';

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeMonth.rows.filter((row) => {
      if (typeFilter !== 'all' && row.entry.entryType !== typeFilter) return false;
      if (categoryFilter && row.entry.categoryId !== categoryFilter) return false;
      if (q) {
        const desc = formatLedgerEntryDescription(row.entry, payerContext).toLowerCase();
        const catName = (catMap.get(row.entry.categoryId)?.name || '').toLowerCase();
        if (!desc.includes(q) && !catName.includes(q)) return false;
      }
      return true;
    });
  }, [activeMonth.rows, typeFilter, categoryFilter, searchQuery, payerContext, catMap]);

  const filteredTotals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const r of filteredRows) {
      if (r.entry.entryType === 'income') income += r.entry.amount;
      else expense += r.entry.amount;
    }
    return {
      income: Math.round(income * 100) / 100,
      expense: Math.round(expense * 100) / 100,
    };
  }, [filteredRows]);

  const entryCategories = useMemo(() => {
    const activeCats = categories.filter((c) => !c.archived);
    const matched = sortCategories(
      activeCats.filter((c) => c.kind === 'both' || c.kind === entryType),
    );
    if (editingEntry) {
      const current = catMap.get(editingEntry.categoryId);
      if (current && !matched.some((c) => c.id === current.id)) {
        return [current, ...matched];
      }
    }
    return matched;
  }, [categories, entryType, editingEntry, catMap]);

  useEffect(() => {
    if (!entryModalOpen) return;
    if (!entryCategories.length) {
      setEntryCategoryId('');
      return;
    }
    if (!entryCategories.some((c) => c.id === entryCategoryId)) {
      setEntryCategoryId(entryCategories[0].id);
    }
  }, [entryModalOpen, entryCategories, entryCategoryId]);

  const openCreateEntry = (defaultType: EntryType = 'expense') => {
    setEditingEntry(null);
    setEntryType(defaultType);
    setEntryDate(defaultDateForMonth(monthKey));
    setEntryDesc('');
    const candidates = sortCategories(
      categories.filter((c) => !c.archived && (c.kind === 'both' || c.kind === defaultType)),
    );
    setEntryCategoryId(candidates[0]?.id || '');
    setEntryQty(1);
    setEntryAmount('');
    setEntryPaidBy('');
    setEntryChannel('bank');
    setEntryModalOpen(true);
  };

  const openEditEntry = (entry: FaLedgerEntry) => {
    setEditingEntry(entry);
    setEntryType(entry.entryType);
    setEntryDate(entry.date);
    setEntryDesc(entry.description);
    setEntryCategoryId(entry.categoryId);
    setEntryQty(entry.quantity || 1);
    setEntryAmount(entry.amount);
    setEntryPaidBy(entry.paidBy ?? '');
    setEntryChannel(entry.paymentChannel === 'cash' ? 'cash' : 'bank');
    setEntryModalOpen(true);
  };

  const handleSaveEntry = async (e: FormEvent) => {
    e.preventDefault();
    if (!entryDesc.trim() || !entryCategoryId || entryAmount === '' || Number(entryAmount) <= 0) {
      return;
    }
    setEntryBusy(true);
    setError('');
    setStatusMessage('');
    try {
      const normalizedQty = entryQty === '' || Number(entryQty) <= 0 ? 1 : Number(entryQty);
      const normalizedPaidBy = entryType === 'expense' ? entryPaidBy || null : null;
      const saved = await saveLedgerEntry({
        id: editingEntry?.id,
        date: entryDate,
        description: entryDesc.trim(),
        categoryId: entryCategoryId,
        entryType,
        quantity: normalizedQty,
        amount: Number(entryAmount),
        paidBy: normalizedPaidBy,
        paymentChannel: entryChannel,
        source: 'manual',
        sourceId: editingEntry?.sourceId ?? null,
        createdBy: user?.username,
      });

      void recordAuditLog({
        module: 'ledger',
        operation: editingEntry ? 'update' : 'create',
        entityLabel: `${saved.description} (${formatThaiShortDate(saved.date)})`,
        entityId: saved.id,
        actor: user,
        summary: editingEntry ? 'แก้ไขจากหน้ารายรับ-รายจ่าย' : 'เพิ่มรายการในหน้ารายรับ-รายจ่าย',
        changes: diffLedgerEntry(editingEntry, saved, catNameById),
      });

      setEntryModalOpen(false);
      setStatusMessage(
        editingEntry
          ? `แก้ไขรายการ "${saved.description}" เรียบร้อย`
          : `บันทึกรายการ "${saved.description}" เข้ารายรับ-รายจ่ายเรียบร้อย`,
      );
      const savedMonth = saved.date.slice(0, 7);
      if (isMonthKey(savedMonth) && savedMonth !== monthKey) {
        setActiveMonth(savedMonth);
      }
      await reload({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกรายการไม่สำเร็จ');
    } finally {
      setEntryBusy(false);
    }
  };

  const handleDeleteEntry = async (entry: FaLedgerEntry) => {
    const cleanDesc = formatLedgerEntryDescription(entry, payerContext);
    if (!window.confirm(`ลบรายการ "${cleanDesc}" วันที่ ${formatThaiShortDate(entry.date)} ออกจากสมุดบัญชี?`)) {
      return;
    }
    setError('');
    setStatusMessage('');
    try {
      await deleteLedgerEntry(entry.id);
      void recordAuditLog({
        module: 'ledger',
        operation: 'delete',
        entityLabel: `${cleanDesc} (${formatThaiShortDate(entry.date)})`,
        entityId: entry.id,
        actor: user,
        summary: 'ลบรายการจากหน้าบัญชีบริษัท',
        changes: diffLedgerEntry(entry, {}, catNameById),
      });
      setStatusMessage(`ลบรายการ "${cleanDesc}" แล้ว`);
      await reload({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ลบรายการไม่สำเร็จ');
    }
  };

  const handleInlineChannelChange = async (
    entry: FaLedgerEntry,
    nextChannel: PaymentChannel,
  ) => {
    const prevChannel: PaymentChannel = entry.paymentChannel === 'cash' ? 'cash' : 'bank';
    if (prevChannel === nextChannel) return;
    setChannelBusyId(entry.id);
    setError('');
    setStatusMessage('');
    try {
      const advTarget = isDerivedSalaryAdvanceEntry(entry)
        ? parseSalaryAdvanceLedgerSourceId(entry.sourceId)
        : null;
      if (advTarget) {
        await updateSalaryAdvancePaymentChannel(advTarget.advanceId, nextChannel);
      } else {
        await updateLedgerEntryPaymentChannel(entry.id, nextChannel);
      }
      setEntries((prev) =>
        prev.map((item) =>
          item.id === entry.id ? { ...item, paymentChannel: nextChannel } : item,
        ),
      );
      const cleanDesc = formatLedgerEntryDescription(entry, payerContext);
      void recordAuditLog({
        module: 'ledger',
        operation: 'update',
        entityLabel: `${cleanDesc} (${formatThaiShortDate(entry.date)})`,
        entityId: entry.id,
        actor: user,
        summary: `เปลี่ยนช่องทางรับ-จ่ายเป็น${PAYMENT_CHANNEL_LABEL[nextChannel]}`,
        changes: diffFields([
          {
            label: 'ช่องทางรับ-จ่าย',
            before: PAYMENT_CHANNEL_LABEL[prevChannel],
            after: PAYMENT_CHANNEL_LABEL[nextChannel],
          },
        ]),
      });
      setStatusMessage(
        `เปลี่ยนช่องทาง "${cleanDesc}" เป็น${PAYMENT_CHANNEL_LABEL[nextChannel]}เรียบร้อย`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เปลี่ยนช่องทางรับ-จ่ายไม่สำเร็จ');
    } finally {
      setChannelBusyId(null);
    }
  };

  const openOpeningModal = () => {
    setOpeningInput(
      activeMonth.openingSource === 'manual' ? String(activeMonth.openingBalance) : '',
    );
    setOpeningModalOpen(true);
  };

  const handleSaveOpening = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = openingInput.trim();
    const numeric = trimmed === '' ? null : Number(trimmed);
    if (trimmed !== '' && !Number.isFinite(numeric)) return;
    setOpeningBusy(true);
    setError('');
    setStatusMessage('');
    try {
      const saved = await saveCompanyLedgerOpeningOverride({
        monthKey,
        openingOverride: numeric,
        existing: activeMonth.closing,
      });
      setClosings((prev) => {
        const rest = prev.filter((c) => c.monthKey !== saved.monthKey);
        return [...rest, saved].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
      });
      setOpeningModalOpen(false);
      setStatusMessage(
        numeric === null
          ? `คืนค่ายอดยกมาเดือน${monthLabel}ให้ยกมาจากเดือนก่อนอัตโนมัติแล้ว`
          : `ตั้งยอดยกมาเดือน${monthLabel}เป็น ${formatMoney(numeric)} บาทแล้ว`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกยอดยกมาไม่สำเร็จ');
    } finally {
      setOpeningBusy(false);
    }
  };

  const openCutoffModal = () => {
    setActualCashInput(
      activeMonth.closing?.actualCashBalance != null
        ? String(activeMonth.closing.actualCashBalance)
        : '',
    );
    setCutoffNotes(activeMonth.closing?.notes || '');
    setCutoffModalOpen(true);
  };

  const previewActualCash =
    actualCashInput.trim() !== '' && Number.isFinite(Number(actualCashInput.trim()))
      ? Math.round(Number(actualCashInput.trim()) * 100) / 100
      : null;
  const previewVariance =
    previewActualCash !== null
      ? Math.round((previewActualCash - activeMonth.closingBalance) * 100) / 100
      : null;

  const handleConfirmCutoff = async (e: FormEvent) => {
    e.preventDefault();
    setCutoffBusy(true);
    setError('');
    setStatusMessage('');
    try {
      const saved = await closeCompanyLedgerMonth({
        monthKey,
        openingOverride: activeMonth.closing?.openingOverride ?? null,
        openingCashBalance: activeMonth.closing?.openingCashBalance ?? null,
        openingBalance: activeMonth.openingBalance,
        income: activeMonth.income,
        expense: activeMonth.expense,
        closingBalance: activeMonth.closingBalance,
        actualCashBalance: previewActualCash,
        closedBy: user?.displayName || user?.username || null,
        notes: cutoffNotes,
      });
      setClosings((prev) => {
        const rest = prev.filter((c) => c.monthKey !== saved.monthKey);
        return [...rest, saved].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
      });
      setCutoffModalOpen(false);
      setStatusMessage(
        `ตัดรอบเดือน${monthLabel}แล้ว · ยกยอด ${formatMoney(activeMonth.closingBalance)} บาทไปเดือน${nextMonthLabel}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ตัดรอบเดือนไม่สำเร็จ');
    } finally {
      setCutoffBusy(false);
    }
  };

  const handleReopenMonth = async () => {
    setCutoffBusy(true);
    setError('');
    setStatusMessage('');
    try {
      const saved = await reopenCompanyLedgerMonth({
        monthKey,
        existing: activeMonth.closing,
      });
      setClosings((prev) => {
        const rest = prev.filter((c) => c.monthKey !== saved.monthKey);
        return [...rest, saved].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
      });
      setStatusMessage(`เปิดรอบเดือน${monthLabel}เพื่อแก้ไขรายการแล้ว`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เปิดรอบเดือนไม่สำเร็จ');
    } finally {
      setCutoffBusy(false);
    }
  };

  const closingHeroClass =
    activeMonth.closingBalance > 0
      ? 'border-emerald-700/30 bg-slate-900 text-white'
      : activeMonth.closingBalance < 0
        ? 'border-rose-300 bg-rose-950 text-white'
        : 'border-slate-300 bg-slate-900 text-white';

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 print:max-w-none print:space-y-0">
      {/* Page header */}
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-ink">
            รายรับ-รายจ่าย
          </h2>
          <p className="mt-1 text-sm text-muted">
            สมุดเงินเข้าและจ่ายออกจริง (นับเงินเดือนและต้นทุนรถเฉพาะงวดที่ตัดรอบจ่ายแล้ว) พร้อมยกยอดคงเหลือเดือนต่อเดือน
          </p>
        </div>

        {!printOpen ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setPrintOpen(true)}
              className="min-h-10 px-3 text-sm"
            >
              <Printer size={15} aria-hidden />
              พิมพ์เอกสาร
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={openOpeningModal}
              className="min-h-10 px-3 text-sm"
            >
              <SlidersHorizontal size={15} aria-hidden />
              ตั้งยอดยกมา
            </Button>
            {activeMonth.isClosed ? (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void handleReopenMonth()}
                  disabled={cutoffBusy}
                  className="min-h-10 px-3 text-sm"
                >
                  <Unlock size={15} aria-hidden />
                  เปิดรอบแก้ไข
                </Button>
                {activeMonth.snapshotDrift !== 0 ? (
                  <Button
                    type="button"
                    onClick={openCutoffModal}
                    className="min-h-10 px-3.5 text-sm"
                  >
                    <CheckCircle2 size={15} aria-hidden />
                    อัปเดตตัดรอบ
                  </Button>
                ) : (
                  <Button
                    type="button"
                    onClick={() => setActiveMonth(nextMonthKey)}
                    className="min-h-10 px-3.5 text-sm"
                  >
                    ไปเดือน{nextMonthLabel}
                    <ArrowRight size={15} aria-hidden />
                  </Button>
                )}
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={openCutoffModal}
                  className="min-h-10 border-emerald-300 bg-emerald-50/70 px-3.5 text-sm text-emerald-900 hover:bg-emerald-100"
                >
                  <CheckCircle2 size={15} aria-hidden />
                  ตัดรอบสิ้นเดือน
                </Button>
                <Button
                  type="button"
                  onClick={() => openCreateEntry('expense')}
                  className="min-h-10 px-3.5 text-sm"
                >
                  <Plus size={16} aria-hidden />
                  เพิ่มรายการ
                </Button>
              </>
            )}
          </div>
        ) : null}
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-DEFAULT border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-destructive print:hidden"
        >
          {error}
        </p>
      ) : null}

      {statusMessage ? (
        <p
          role="status"
          className="rounded-DEFAULT border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900 print:hidden"
        >
          {statusMessage}
        </p>
      ) : null}

      {printOpen ? (
        <PrintableCompanyLedgerPanel
          timeline={timeline}
          initialMonthKey={monthKey}
          initialTypeFilter={typeFilter}
          initialCategoryFilter={categoryFilter}
          initialSearchQuery={searchQuery}
          categories={categories}
          payerContext={payerContext}
          printedBy={user?.displayName || user?.username}
          onSelectMonth={(nextMonth) => setActiveMonth(nextMonth)}
          onClose={() => setPrintOpen(false)}
        />
      ) : (
        <>
      {/* Month navigation & Cashflow Rollover Equation */}
      <Card className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              aria-label="เดือนก่อนหน้า"
              disabled={prevMonthKey < COMPANY_LEDGER_START_MONTH_KEY}
              onClick={() => setActiveMonth(prevMonthKey)}
              className="min-h-10 min-w-10 px-2.5"
            >
              <ChevronLeft size={18} aria-hidden />
            </Button>
            <Select
              aria-label="เลือกเดือนบัญชีบริษัท"
              value={monthKey}
              onChange={(e) => setActiveMonth(e.target.value)}
              className="min-h-10 w-auto min-w-[11rem] font-medium"
            >
              {monthOptionsDesc.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m)}
                </option>
              ))}
            </Select>
            <Button
              type="button"
              variant="secondary"
              aria-label="เดือนถัดไป"
              onClick={() => setActiveMonth(nextMonthKey)}
              className="min-h-10 min-w-10 px-2.5"
            >
              <ChevronRight size={18} aria-hidden />
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeMonth.isClosed ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-900">
                <Lock size={13} aria-hidden />
                ตัดรอบแล้ว
                {activeMonth.closing?.closedBy ? ` โดย ${activeMonth.closing.closedBy}` : ''}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                กำลังบันทึก · ยังไม่ตัดรอบสิ้นเดือน
              </span>
            )}
            <Link
              to={`/wallet?month=${encodeURIComponent(monthKey)}`}
              className="text-xs font-medium text-emerald-700 hover:underline"
            >
              ดูเป๋าตัง (สด/ธนาคาร)
            </Link>
            <Link
              to={`/ledger?month=${encodeURIComponent(monthKey)}`}
              className="text-xs font-medium text-accent hover:underline"
            >
              ดูบัญชีบริษัทรวม
            </Link>
          </div>
        </div>

        {/* Closed month drift warning */}
        {activeMonth.isClosed && activeMonth.snapshotDrift !== 0 ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-DEFAULT border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950"
          >
            <span className="flex items-center gap-2">
              <AlertTriangle size={15} className="shrink-0 text-amber-700" aria-hidden />
              ข้อมูลในเดือนนี้มีการเปลี่ยนแปลงหลังตัดรอบ ({formatSignedMoney(activeMonth.snapshotDrift)} บาท จากยอดที่ตัดรอบไว้{' '}
              {formatMoney(activeMonth.closing?.closedClosingBalance ?? 0)} บาท)
            </span>
            <button
              type="button"
              onClick={openCutoffModal}
              className="font-semibold text-amber-900 underline hover:text-amber-700 cursor-pointer"
            >
              อัปเดตยอดตัดรอบใหม่
            </button>
          </div>
        ) : null}

        {/* Signature Cashflow Rollover Equation Strip */}
        <section
          aria-label="สมการสรุปยอดบัญชีบริษัทประจำเดือน"
          className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1.2fr] lg:items-stretch"
        >
          {/* 1. Opening Balance */}
          <div
            aria-label="ยอดยกมาจากเดือนก่อน"
            className="flex flex-col justify-between rounded-lg border border-border bg-slate-50/80 px-4 py-3"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted">ยอดยกมา</p>
              <button
                type="button"
                onClick={openOpeningModal}
                className="text-[11px] font-medium text-accent hover:underline cursor-pointer"
              >
                {activeMonth.openingSource === 'manual' ? 'กำหนดเอง' : 'แก้ไข'}
              </button>
            </div>
            <p className="mt-2 text-lg font-semibold tabular-nums text-ink xl:text-xl">
              {formatMoney(activeMonth.openingBalance)}
              <span className="ml-1 text-xs font-normal text-muted">บาท</span>
            </p>
            <p className="mt-1 text-[11px] text-muted">
              {activeMonth.openingSource === 'manual'
                ? 'ตั้งยอดยกมาเริ่มต้นเอง'
                : activeMonth.openingSource === 'carried'
                  ? `ยกมาจาก ${prevMonthLabel}`
                  : 'ยอดตั้งต้นเดือนแรก'}
            </p>
          </div>

          <div
            aria-hidden
            className="hidden items-center justify-center text-lg font-semibold text-slate-400 lg:flex"
          >
            +
          </div>

          {/* 2. Monthly Income */}
          <div
            aria-label="รายรับเดือนนี้"
            className="flex flex-col justify-between rounded-lg border border-emerald-200/80 bg-white px-4 py-3"
          >
            <p className="flex items-center gap-1.5 text-xs font-medium text-muted">
              <ArrowDownLeft size={14} className="shrink-0 text-emerald-600" aria-hidden />
              รายรับเดือนนี้
            </p>
            <p className="mt-2 text-lg font-semibold tabular-nums text-emerald-700 xl:text-xl">
              {formatMoney(activeMonth.income)}
              <span className="ml-1 text-xs font-normal text-muted">บาท</span>
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted">
              {activeMonth.incomeCount} รายการ · เงินพร้อมใช้ {formatMoney(activeMonth.availableFunds)}
            </p>
          </div>

          <div
            aria-hidden
            className="hidden items-center justify-center text-lg font-semibold text-slate-400 lg:flex"
          >
            −
          </div>

          {/* 3. Company-Paid Expense */}
          <div
            aria-label="รายจ่ายบริษัทเดือนนี้"
            className="flex flex-col justify-between rounded-lg border border-rose-200/80 bg-white px-4 py-3"
          >
            <p className="flex items-center gap-1.5 text-xs font-medium text-muted">
              <ArrowUpRight size={14} className="shrink-0 text-rose-600" aria-hidden />
              รายจ่ายเดือนนี้
            </p>
            <p className="mt-2 text-lg font-semibold tabular-nums text-rose-700 xl:text-xl">
              {formatMoney(activeMonth.expense)}
              <span className="ml-1 text-xs font-normal text-muted">บาท</span>
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted">
              {activeMonth.expenseCount} รายการที่เงินออกจากบัญชีจริง
            </p>
          </div>

          <div
            aria-hidden
            className="hidden items-center justify-center text-lg font-semibold text-slate-400 lg:flex"
          >
            =
          </div>

          {/* 4. Closing Balance Hero */}
          <div
            aria-label="ยอดคงเหลือยกไปเดือนถัดไป"
            className={`flex flex-col justify-between rounded-lg border px-4 py-3 ${closingHeroClass}`}
          >
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Wallet size={14} className="shrink-0 text-emerald-300" aria-hidden />
              คงเหลือยกไป {nextMonthLabel}
            </p>
            <p className="mt-2 text-xl font-bold tabular-nums xl:text-2xl">
              {formatMoney(activeMonth.closingBalance)}
              <span className="ml-1.5 text-xs font-normal text-slate-300">บาท</span>
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-slate-300">
              สุทธิเฉพาะเดือนนี้ {formatSignedMoney(activeMonth.monthlyNet)} บาท
            </p>
          </div>
        </section>

        {/* Reconciliation + Excluded Advances Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {activeMonth.closing?.actualCashBalance != null ? (
              <>
                <span className="text-muted">
                  เงินจริงที่ตรวจนับ:{' '}
                  <strong className="font-semibold tabular-nums text-ink">
                    {formatMoney(activeMonth.closing.actualCashBalance)} บาท
                  </strong>
                </span>
                {activeMonth.cashVariance === 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 font-medium text-emerald-800">
                    <CheckCircle2 size={12} aria-hidden />
                    ยอดตรงกับเงินจริงครบถ้วน
                  </span>
                ) : activeMonth.cashVariance != null && activeMonth.cashVariance > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 font-medium tabular-nums text-amber-900">
                    เงินจริงเกินบัญชี {formatSignedMoney(activeMonth.cashVariance)} บาท
                  </span>
                ) : activeMonth.cashVariance != null ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-2.5 py-0.5 font-medium tabular-nums text-rose-800">
                    เงินจริงขาดจากบัญชี {formatSignedMoney(activeMonth.cashVariance)} บาท
                  </span>
                ) : null}
                {activeMonth.closing.notes ? (
                  <span className="text-muted">({activeMonth.closing.notes})</span>
                ) : null}
                <button
                  type="button"
                  onClick={openCutoffModal}
                  className="font-medium text-accent hover:underline cursor-pointer"
                >
                  แก้ไขยอดตรวจนับ
                </button>
              </>
            ) : (
              <span className="text-muted">
                เช็คเงินจริงในกระเป๋าหรือบัญชีเทียบกับยอดคงเหลือได้ผ่านปุ่ม{' '}
                <button
                  type="button"
                  onClick={openCutoffModal}
                  className="font-medium text-accent hover:underline cursor-pointer"
                >
                  ตัดรอบสิ้นเดือน
                </button>
              </span>
            )}
          </div>

          {activeMonth.excludedAdvanceCount > 0 ? (
            <div
              aria-label="ยอดสำรองจ่ายที่ยังไม่หักจากบัญชีบริษัท"
              className="flex flex-wrap items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50/70 px-3 py-1 text-amber-950"
            >
              <span>
                ไม่รวมรายการสำรองจ่าย (ค้างคืน / พี่กั้ง·ก้อปปี้จ่ายแยก){' '}
                <strong className="tabular-nums">{activeMonth.excludedAdvanceCount} รายการ</strong> (
                <span className="tabular-nums">
                  {formatMoney(activeMonth.excludedAdvanceAmount)}
                </span>{' '}
                บาท)
              </span>
            </div>
          ) : null}
        </div>
      </Card>

      {/* Passbook Statement Table */}
      <Card className="overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-5">
          <div>
            <h3 className="text-base font-semibold text-ink">
              รายการเคลื่อนไหวรายรับ-รายจ่าย · {monthLabel}
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              เรียงตามวันที่พร้อมยอดคงเหลือสะสมทุกบรรทัดเหมือนสมุดบัญชี
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex rounded-DEFAULT border border-border bg-slate-50 p-0.5 text-xs"
              role="group"
              aria-label="กรองประเภทรายการ"
            >
              {(
                [
                  { id: 'all', label: `ทั้งหมด (${activeMonth.entryCount})` },
                  { id: 'income', label: `รายรับ (${activeMonth.incomeCount})` },
                  { id: 'expense', label: `รายจ่าย (${activeMonth.expenseCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={typeFilter === tab.id}
                  onClick={() => setTypeFilter(tab.id)}
                  className={[
                    'min-h-8 rounded px-2.5 py-1 font-medium transition-colors cursor-pointer',
                    typeFilter === tab.id
                      ? 'bg-white text-ink shadow-sm'
                      : 'text-muted hover:text-ink',
                  ].join(' ')}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <Select
              aria-label="กรองตามหมวดหมู่"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="min-h-9 w-auto min-w-[9.5rem] py-1.5 text-xs"
            >
              <option value="">ทุกหมวดหมู่</option>
              {filterCategoryOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>

            <div className="relative">
              <Search
                size={14}
                aria-hidden
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"
              />
              <Input
                aria-label="ค้นหารายการในบัญชีบริษัท"
                placeholder="ค้นหารายการ..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="min-h-9 w-44 pl-8 py-1.5 text-xs sm:w-52"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <p className="px-5 py-8 text-sm text-muted">กำลังโหลดรายการรายรับ-รายจ่าย…</p>
        ) : (
          <div className="overflow-x-auto [-webkit-overflow-scrolling:touch]">
            <table className="min-w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-border bg-slate-50/80 text-xs font-medium text-muted">
                <tr>
                  <th className="w-24 whitespace-nowrap px-3 py-2.5 sm:px-4">วันที่</th>
                  <th className="min-w-[14rem] px-3 py-2.5 sm:px-4">รายการ</th>
                  <th className="whitespace-nowrap px-3 py-2.5 sm:px-4">หมวดหมู่</th>
                  <th className="whitespace-nowrap px-3 py-2.5 sm:px-4">ช่องทาง</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-right sm:px-4">รายรับ (+)</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-right sm:px-4">รายจ่าย (−)</th>
                  {!isFiltered ? (
                    <th className="whitespace-nowrap px-3 py-2.5 text-right sm:px-4">คงเหลือ</th>
                  ) : null}
                  <th className="w-[1%] whitespace-nowrap px-3 py-2.5 text-right sm:px-4" />
                </tr>
              </thead>
              <tbody>
                {/* Opening Balance Row */}
                {!isFiltered ? (
                  <tr className="border-b border-border bg-slate-50/60 font-medium text-ink">
                    <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-muted sm:px-4">
                      {formatThaiShortDate(`${monthKey}-01`)}
                    </td>
                    <td className="px-3 py-2.5 sm:px-4">
                      <span>
                        {activeMonth.openingSource === 'manual'
                          ? 'ยอดยกมาเริ่มต้น (กำหนดเอง)'
                          : activeMonth.openingSource === 'carried'
                            ? `ยอดยกมาจากเดือน${prevMonthLabel}`
                            : 'ยอดยกมาตั้งต้น'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-muted sm:px-4">—</td>
                    <td className="px-3 py-2.5 text-muted sm:px-4">—</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-muted sm:px-4">—</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-muted sm:px-4">—</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums text-ink sm:px-4">
                      {formatMoney(activeMonth.openingBalance)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right sm:px-4">
                      <button
                        type="button"
                        onClick={openOpeningModal}
                        className="text-xs font-medium text-accent hover:underline cursor-pointer"
                      >
                        ตั้งยอดยกมา
                      </button>
                    </td>
                  </tr>
                ) : null}

                {/* Transaction Rows */}
                {filteredRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isFiltered ? 7 : 8}
                      className="px-4 py-8 text-center text-sm text-muted"
                    >
                      {isFiltered
                        ? 'ไม่พบรายการที่ตรงกับตัวกรองในเดือนนี้'
                        : `ยังไม่มีรายการเงินเข้า-ออกในเดือน${monthLabel}`}
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row) => {
                    const { entry, origin, payerName, runningBalance } = row;
                    const displayDesc = formatLedgerEntryDescription(entry, payerContext);
                    const catName = catMap.get(entry.categoryId)?.name || entry.categoryId;
                    const isDerivedPayroll = isDerivedPayrollEntry(entry);
                    const isDerivedAdvance = isDerivedSalaryAdvanceEntry(entry);
                    const isDerivedExc = isDerivedExcavatorEntry(entry);
                    const isDerivedTruck = isDerivedTruckPaidEntry(entry);
                    const canEditDirectly =
                      entry.source === 'manual' &&
                      !isDerivedPayroll &&
                      !isDerivedAdvance &&
                      !isDerivedExc &&
                      !isDerivedTruck &&
                      origin !== 'reimbursement_repaid' &&
                      !activeMonth.isClosed;
                    const canToggleChannel =
                      canEditDirectly || (isDerivedAdvance && !activeMonth.isClosed);
                    const linkedReimb =
                      origin === 'reimbursement_repaid'
                        ? (reimbursementsByLedgerId.get(entry.id) ??
                          (entry.sourceId ? reimbursementsById.get(entry.sourceId) : undefined))
                        : undefined;
                    const effectiveChannel: PaymentChannel =
                      origin === 'reimbursement_repaid'
                        ? linkedReimb?.repaymentProofUrl === 'cash'
                          ? 'cash'
                          : 'bank'
                        : entry.paymentChannel === 'cash'
                          ? 'cash'
                          : 'bank';

                    return (
                      <tr
                        key={entry.id}
                        className="border-b border-border last:border-0 hover:bg-slate-50/60"
                      >
                        <td className="whitespace-nowrap px-3 py-2.5 align-middle tabular-nums text-muted sm:px-4">
                          {formatThaiShortDate(entry.date)}
                        </td>
                        <td className="px-3 py-2.5 align-middle sm:px-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium text-ink break-words">{displayDesc}</span>
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${ORIGIN_BADGE_CLASS[origin]}`}
                            >
                              {COMPANY_CASH_ORIGIN_LABEL[origin]}
                              {origin === 'reimbursement_repaid' && payerName
                                ? ` · ${payerName}`
                                : ''}
                            </span>
                            {entry.paidBy ? (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-muted">
                                ฝ่าย {LEDGER_PAID_BY_LABEL[entry.paidBy]}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 align-middle text-muted sm:px-4">
                          {catName}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 align-middle sm:px-4">
                          {canToggleChannel ? (
                            <Select
                              aria-label={`ช่องทางของ ${displayDesc}`}
                              value={effectiveChannel}
                              disabled={channelBusyId === entry.id}
                              onChange={(e) =>
                                void handleInlineChannelChange(
                                  entry,
                                  e.target.value as PaymentChannel,
                                )
                              }
                              className={[
                                'min-h-8 w-auto min-w-[7.25rem] py-1 text-xs font-medium',
                                effectiveChannel === 'cash'
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                                  : 'border-sky-200 bg-sky-50/70 text-sky-900',
                              ].join(' ')}
                            >
                              <option value="bank">บัญชีธนาคาร</option>
                              <option value="cash">เงินสด</option>
                            </Select>
                          ) : isDerivedPayroll ? (
                            <span className="inline-flex rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-800">
                              ตามหน้าเงินเดือน
                            </span>
                          ) : effectiveChannel === 'cash' ? (
                            <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                              เงินสด
                            </span>
                          ) : (
                            <span className="inline-flex rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-800">
                              บัญชีธนาคาร
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right align-middle font-medium tabular-nums text-emerald-700 sm:px-4">
                          {entry.entryType === 'income' ? formatMoney(entry.amount) : '—'}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right align-middle font-medium tabular-nums text-rose-700 sm:px-4">
                          {entry.entryType === 'expense' ? formatMoney(entry.amount) : '—'}
                        </td>
                        {!isFiltered ? (
                          <td
                            className={`whitespace-nowrap px-3 py-2.5 text-right align-middle font-semibold tabular-nums sm:px-4 ${
                              runningBalance < 0 ? 'text-rose-700' : 'text-ink'
                            }`}
                          >
                            {formatMoney(runningBalance)}
                          </td>
                        ) : null}
                        <td className="whitespace-nowrap px-3 py-2.5 text-right align-middle sm:px-4">
                          {isDerivedAdvance ? (
                            <Link
                              to={`/payroll?tab=advances&month=${encodeURIComponent(parseSalaryAdvanceLedgerSourceId(entry.sourceId)?.monthKey || monthKey)}`}
                              className="text-xs font-medium text-accent hover:underline"
                            >
                              รายการเบิกเงิน
                            </Link>
                          ) : isDerivedPayroll ? (
                            <Link
                              to={`/payroll?month=${encodeURIComponent(parsePayrollLedgerSourceId(entry.sourceId)?.monthKey || monthKey)}`}
                              className="text-xs font-medium text-accent hover:underline"
                            >
                              หน้าเงินเดือน
                            </Link>
                          ) : isDerivedExc ? (
                            <Link
                              to={`/fleet?month=${encodeURIComponent(parseExcavatorLedgerSourceId(entry.sourceId)?.monthKey || monthKey)}&tab=excavators`}
                              className="text-xs font-medium text-accent hover:underline"
                            >
                              หน้าต้นทุนรถ
                            </Link>
                          ) : isDerivedTruck ? (
                            <Link
                              to={`/fleet?month=${encodeURIComponent(parsePaidTruckLedgerSourceId(entry.sourceId)?.monthKey || monthKey)}&tab=trucks`}
                              className="text-xs font-medium text-accent hover:underline"
                            >
                              หน้าต้นทุนรถ
                            </Link>
                          ) : origin === 'reimbursement_repaid' ? (
                            <Link
                              to="/reimbursements"
                              className="text-xs font-medium text-accent hover:underline"
                            >
                              เบิกสำรองจ่าย
                            </Link>
                          ) : canEditDirectly ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openEditEntry(entry)}
                                className="min-h-8 text-xs font-medium text-accent hover:underline cursor-pointer"
                              >
                                แก้ไข
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteEntry(entry)}
                                className="min-h-8 text-xs font-medium text-destructive hover:underline cursor-pointer"
                              >
                                ลบ
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-muted">ล็อครอบแล้ว</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              <tfoot>
                {isFiltered ? (
                  <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-ink">
                    <td colSpan={4} className="px-3 py-3 sm:px-4">
                      รวมตามตัวกรอง ({filteredRows.length} รายการ)
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-emerald-700 sm:px-4">
                      {formatMoney(filteredTotals.income)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-rose-700 sm:px-4">
                      {formatMoney(filteredTotals.expense)}
                    </td>
                    <td className="px-3 py-3 sm:px-4" />
                  </tr>
                ) : (
                  <tr className="border-t-2 border-slate-300 bg-slate-100/90 font-semibold text-ink">
                    <td className="whitespace-nowrap px-3 py-3 text-xs text-muted sm:px-4">
                      สิ้นเดือน
                    </td>
                    <td colSpan={3} className="px-3 py-3 sm:px-4">
                      ยอดคงเหลือสิ้นเดือน{monthLabel} · ยกไปเดือน{nextMonthLabel}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-emerald-700 sm:px-4">
                      {formatMoney(activeMonth.income)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-rose-700 sm:px-4">
                      {formatMoney(activeMonth.expense)}
                    </td>
                    <td
                      className={`whitespace-nowrap px-3 py-3 text-right text-sm font-bold tabular-nums sm:px-4 ${
                        activeMonth.closingBalance < 0 ? 'text-rose-700' : 'text-ink'
                      }`}
                    >
                      {formatMoney(activeMonth.closingBalance)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right sm:px-4">
                      <button
                        type="button"
                        onClick={
                          activeMonth.isClosed && activeMonth.snapshotDrift === 0
                            ? () => setActiveMonth(nextMonthKey)
                            : openCutoffModal
                        }
                        className="text-xs font-semibold text-accent hover:underline cursor-pointer"
                      >
                        {activeMonth.isClosed && activeMonth.snapshotDrift === 0
                          ? 'ไปเดือนถัดไป'
                          : 'ตัดรอบเดือนนี้'}
                      </button>
                    </td>
                  </tr>
                )}
              </tfoot>
            </table>
          </div>
        )}
      </Card>

      {/* Month-to-Month Rollover Summary Table */}
      <Card className="overflow-hidden p-0">
        <div className="border-b border-border px-4 py-3.5 sm:px-5">
          <h3 className="text-base font-semibold text-ink">สรุปตัดรอบเดือนต่อเดือน</h3>
          <p className="mt-0.5 text-xs text-muted">
            ยอดคงเหลือสิ้นเดือนของแต่ละเดือนจะยกไปเป็นยอดยกมาของเดือนถัดไปโดยอัตโนมัติ (คลิกที่แถวเพื่อเปิดดูเดือนนั้น)
          </p>
        </div>
        <div className="overflow-x-auto [-webkit-overflow-scrolling:touch]">
          <table className="min-w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-border bg-slate-50/80 text-xs font-medium text-muted">
              <tr>
                <th className="whitespace-nowrap px-3 py-2.5 sm:px-4">เดือน</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right sm:px-4">ยอดยกมา</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right sm:px-4">รายรับ</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right sm:px-4">รายจ่าย</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right sm:px-4">
                  คงเหลือยกไป
                </th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right sm:px-4">
                  เงินจริงที่ตรวจ
                </th>
                <th className="whitespace-nowrap px-3 py-2.5 sm:px-4">สถานะตัดรอบ</th>
              </tr>
            </thead>
            <tbody>
              {timeline.months.map((m) => {
                const isSelected = m.monthKey === monthKey;
                return (
                  <tr
                    key={m.monthKey}
                    onClick={() => setActiveMonth(m.monthKey)}
                    className={[
                      'cursor-pointer border-b border-border last:border-0 transition-colors',
                      isSelected ? 'bg-sky-50/70' : 'hover:bg-slate-50/70',
                    ].join(' ')}
                  >
                    <td className="whitespace-nowrap px-3 py-2.5 font-medium text-ink sm:px-4">
                      <span>{formatMonthLabel(m.monthKey)}</span>
                      {m.openingSource === 'manual' ? (
                        <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-normal text-muted">
                          ตั้งยอดยกมาเอง
                        </span>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-muted sm:px-4">
                      {formatMoney(m.openingBalance)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-emerald-700 sm:px-4">
                      {m.income > 0 ? formatMoney(m.income) : '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-rose-700 sm:px-4">
                      {m.expense > 0 ? formatMoney(m.expense) : '—'}
                    </td>
                    <td
                      className={`whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums sm:px-4 ${
                        m.closingBalance < 0 ? 'text-rose-700' : 'text-ink'
                      }`}
                    >
                      {formatMoney(m.closingBalance)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums sm:px-4">
                      {m.closing?.actualCashBalance != null ? (
                        <div>
                          <span className="font-medium text-ink">
                            {formatMoney(m.closing.actualCashBalance)}
                          </span>
                          {m.cashVariance === 0 ? (
                            <span className="ml-1.5 text-[11px] font-medium text-emerald-700">
                              ตรง
                            </span>
                          ) : m.cashVariance != null ? (
                            <span className="ml-1.5 text-[11px] font-medium text-rose-700">
                              ({formatSignedMoney(m.cashVariance)})
                            </span>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 sm:px-4">
                      {m.isClosed ? (
                        m.snapshotDrift !== 0 ? (
                          <span className="inline-flex rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-900">
                            ยอดเปลี่ยนหลังตัดรอบ
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800">
                            ตัดรอบแล้ว
                          </span>
                        )
                      ) : (
                        <span className="inline-flex rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] text-muted">
                          เปิดอยู่
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
        </>
      )}

      {/* Modal 1: Add / Edit Company-Paid Entry */}
      <Modal
        open={entryModalOpen}
        title={editingEntry ? 'แก้ไขรายการรายรับ-รายจ่าย' : 'เพิ่มรายการรายรับ-รายจ่าย'}
        onClose={() => setEntryModalOpen(false)}
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setEntryModalOpen(false)}
              disabled={entryBusy}
            >
              ยกเลิก
            </Button>
            <Button type="submit" form="company-ledger-entry-form" disabled={entryBusy}>
              {entryBusy ? 'กำลังบันทึก…' : editingEntry ? 'บันทึกการแก้ไข' : 'บันทึกรายการ'}
            </Button>
          </>
        }
      >
        <form id="company-ledger-entry-form" className="space-y-4" onSubmit={handleSaveEntry}>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="เลือกประเภทรายการ">
            <button
              type="button"
              aria-pressed={entryType === 'income'}
              onClick={() => setEntryType('income')}
              className={[
                'min-h-11 rounded-DEFAULT border px-3 py-2 text-sm font-medium transition-colors cursor-pointer',
                entryType === 'income'
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-border bg-surface text-ink hover:bg-slate-50',
              ].join(' ')}
            >
              รายรับเข้าบัญชี
            </button>
            <button
              type="button"
              aria-pressed={entryType === 'expense'}
              onClick={() => setEntryType('expense')}
              className={[
                'min-h-11 rounded-DEFAULT border px-3 py-2 text-sm font-medium transition-colors cursor-pointer',
                entryType === 'expense'
                  ? 'border-rose-600 bg-rose-600 text-white'
                  : 'border-border bg-surface text-ink hover:bg-slate-50',
              ].join(' ')}
            >
              รายจ่ายบริษัทจ่ายเอง
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="cl-date" label="วันที่">
              <Input
                id="cl-date"
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                required
              />
            </Field>
            <Field id="cl-amount" label="จำนวนเงิน (บาท)">
              <MoneyInput
                id="cl-amount"
                value={entryAmount}
                onValueChange={setEntryAmount}
                placeholder="เช่น 1000000"
                required
              />
            </Field>
          </div>

          <Field id="cl-desc" label="รายการ">
            <Input
              id="cl-desc"
              value={entryDesc}
              onChange={(e) => setEntryDesc(e.target.value)}
              placeholder={
                entryType === 'income'
                  ? 'เช่น รับเงินโอนจากบริษัทงวดเดือนนี้'
                  : 'เช่น โอนจ่ายค่าน้ำมัน / ค่าอุปกรณ์'
              }
              required
            />
          </Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="cl-cat" label="หมวดหมู่">
              <Select
                id="cl-cat"
                value={entryCategoryId}
                onChange={(e) => setEntryCategoryId(e.target.value)}
                required
              >
                {entryCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>

            <Field id="cl-qty" label="จำนวน">
              <MoneyInput
                id="cl-qty"
                value={entryQty}
                onValueChange={setEntryQty}
                min={entryQty !== '' && entryQty > 0 && entryQty < 1 ? 0.01 : 1}
                step={entryQty !== '' && !Number.isInteger(entryQty) ? 'any' : 1}
                inputMode="numeric"
              />
            </Field>
          </div>

          <Field id="cl-channel" label="ช่องทางรับ-จ่าย">
            <Select
              id="cl-channel"
              value={entryChannel}
              onChange={(e) => setEntryChannel(e.target.value as PaymentChannel)}
            >
              <option value="bank">บัญชีธนาคาร</option>
              <option value="cash">เงินสด</option>
            </Select>
          </Field>

          {entryType === 'expense' ? (
            <Field id="cl-paidby" label="ฝ่าย (ถ้ามี)">
              <Select
                id="cl-paidby"
                value={entryPaidBy}
                onChange={(e) => setEntryPaidBy(e.target.value as LedgerPaidBy | '')}
              >
                <option value="">— ไม่ระบุ —</option>
                <option value="A">ฝ่าย A</option>
                <option value="B">ฝ่าย B</option>
                <option value="AB">ฝ่าย A และ B</option>
              </Select>
            </Field>
          ) : null}

          <p className="rounded-DEFAULT border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-muted">
            รายการที่บันทึกจากหน้านี้จะลงเป็นยอดที่จ่าย/รับเองโดยตรง และแสดงในหน้าบัญชีบริษัทรวมให้อัตโนมัติ
          </p>
        </form>
      </Modal>

      {/* Modal 2: Opening Balance Override */}
      <Modal
        open={openingModalOpen}
        title={`ตั้งยอดยกมา · ${monthLabel}`}
        onClose={() => setOpeningModalOpen(false)}
        footer={
          <>
            {activeMonth.openingSource === 'manual' ? (
              <Button
                type="button"
                variant="secondary"
                disabled={openingBusy}
                onClick={async () => {
                  setOpeningBusy(true);
                  try {
                    const saved = await saveCompanyLedgerOpeningOverride({
                      monthKey,
                      openingOverride: null,
                      existing: activeMonth.closing,
                    });
                    setClosings((prev) => {
                      const rest = prev.filter((c) => c.monthKey !== saved.monthKey);
                      return [...rest, saved].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
                    });
                    setOpeningModalOpen(false);
                    setStatusMessage(`คืนค่ายอดยกมาเดือน${monthLabel}ให้อัตโนมัติจากเดือนก่อนแล้ว`);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'คืนค่ายอดยกมาไม่สำเร็จ');
                  } finally {
                    setOpeningBusy(false);
                  }
                }}
              >
                ใช้ยอดยกจากเดือนก่อนอัตโนมัติ
              </Button>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              onClick={() => setOpeningModalOpen(false)}
              disabled={openingBusy}
            >
              ยกเลิก
            </Button>
            <Button type="submit" form="company-opening-form" disabled={openingBusy}>
              {openingBusy ? 'กำลังบันทึก…' : 'บันทึกยอดยกมา'}
            </Button>
          </>
        }
      >
        <form id="company-opening-form" className="space-y-4" onSubmit={handleSaveOpening}>
          <div className="rounded-DEFAULT border border-border bg-slate-50 px-3.5 py-2.5 text-xs text-muted">
            ยอดยกมาอัตโนมัติจากเดือน{prevMonthLabel}:{' '}
            <strong className="font-semibold tabular-nums text-ink">
              {formatMoney(activeMonth.autoCarriedOpening)} บาท
            </strong>
          </div>

          <Field
            id="cl-opening-override"
            label="ยอดยกมาเริ่มต้นของเดือนนี้ (บาท)"
            hint="เว้นว่างไว้หากต้องการให้ดึงยอดคงเหลือจากเดือนก่อนมาให้อัตโนมัติ"
          >
            <Input
              id="cl-opening-override"
              type="number"
              step="0.01"
              inputMode="decimal"
              value={openingInput}
              onChange={(e) => setOpeningInput(e.target.value)}
              placeholder={`เช่น ${activeMonth.autoCarriedOpening}`}
            />
          </Field>
        </form>
      </Modal>

      {/* Modal 3: Month-End Cutoff & Cash Verification */}
      <Modal
        open={cutoffModalOpen}
        title={`ตัดรอบสิ้นเดือน · ${monthLabel}`}
        onClose={() => setCutoffModalOpen(false)}
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setCutoffModalOpen(false)}
              disabled={cutoffBusy}
            >
              ยกเลิก
            </Button>
            <Button type="submit" form="company-cutoff-form" disabled={cutoffBusy}>
              {cutoffBusy
                ? 'กำลังตัดรอบ…'
                : `ยืนยันตัดรอบและยกยอดไปเดือน${nextMonthLabel}`}
            </Button>
          </>
        }
      >
        <form id="company-cutoff-form" className="space-y-4" onSubmit={handleConfirmCutoff}>
          <dl className="divide-y divide-border rounded-lg border border-border bg-slate-50/70 text-sm">
            <div className="flex items-center justify-between px-3.5 py-2.5">
              <dt className="text-muted">ยอดยกมา</dt>
              <dd className="font-medium tabular-nums text-ink">
                {formatMoney(activeMonth.openingBalance)} บาท
              </dd>
            </div>
            <div className="flex items-center justify-between px-3.5 py-2.5">
              <dt className="text-muted">(+) รายรับเดือนนี้</dt>
              <dd className="font-medium tabular-nums text-emerald-700">
                +{formatMoney(activeMonth.income)} บาท
              </dd>
            </div>
            <div className="flex items-center justify-between px-3.5 py-2.5">
              <dt className="text-muted">(−) รายจ่ายเดือนนี้</dt>
              <dd className="font-medium tabular-nums text-rose-700">
                −{formatMoney(activeMonth.expense)} บาท
              </dd>
            </div>
            <div className="flex items-center justify-between bg-slate-900 px-3.5 py-3 text-white">
              <dt className="font-medium">คงเหลือยกไปเดือน{nextMonthLabel}</dt>
              <dd className="text-base font-bold tabular-nums">
                {formatMoney(activeMonth.closingBalance)} บาท
              </dd>
            </div>
          </dl>

          <Field
            id="cl-actual-cash"
            label="ยอดเงินจริงที่มีในกระเป๋า / บัญชี (บาท)"
            hint="กรอกยอดเงินจริงที่นับได้เพื่อเทียบกับยอดคงเหลือตามบัญชี (ไม่บังคับ)"
          >
            <div className="flex gap-2">
              <Input
                id="cl-actual-cash"
                type="number"
                step="0.01"
                inputMode="decimal"
                value={actualCashInput}
                onChange={(e) => setActualCashInput(e.target.value)}
                placeholder={String(activeMonth.closingBalance)}
              />
              <Button
                type="button"
                variant="secondary"
                className="shrink-0 text-xs"
                onClick={() => setActualCashInput(String(activeMonth.closingBalance))}
              >
                ตรงตามบัญชี
              </Button>
            </div>
          </Field>

          {previewVariance !== null ? (
            <div
              className={[
                'rounded-DEFAULT border px-3.5 py-2 text-xs font-medium',
                previewVariance === 0
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : previewVariance > 0
                    ? 'border-amber-200 bg-amber-50 text-amber-900'
                    : 'border-rose-200 bg-rose-50 text-rose-800',
              ].join(' ')}
            >
              {previewVariance === 0
                ? 'ยอดเงินจริงตรงกับยอดคงเหลือตามบัญชีครบถ้วน'
                : previewVariance > 0
                  ? `เงินจริงเกินกว่าบัญชี ${formatSignedMoney(previewVariance)} บาท`
                  : `เงินจริงขาดจากบัญชี ${formatSignedMoney(previewVariance)} บาท`}
            </div>
          ) : null}

          <Field id="cl-cutoff-notes" label="หมายเหตุการตัดรอบ (ถ้ามี)">
            <Input
              id="cl-cutoff-notes"
              value={cutoffNotes}
              onChange={(e) => setCutoffNotes(e.target.value)}
              placeholder="เช่น ตรวจนับเงินสดและยอดโอนครบถ้วนแล้ว"
            />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
