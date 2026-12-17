import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, Copy, FolderKanban, History, Search, Table, X } from 'lucide-react';
import { recordAuditLog } from '../data/auditLogs';
import { listCategories, sortCategories } from '../data/categories';
import { listExcavatorLedgerEntries, updateExcavatorLedgerPaidBy } from '../data/excavatorLedger';
import {
  deleteLedgerEntry,
  listLedgerEntries,
  saveLedgerEntry,
  updateLedgerEntryCategory,
  updateLedgerEntryDescription,
  updateLedgerEntryPaidBy,
  updateLedgerEntrySourceId,
} from '../data/ledger';
import { listMonthHiddenCategories } from '../data/monthHiddenCategories';
import { listPayers } from '../data/payers';
import { listPayrollLedgerEntries, updatePayrollLedgerPaidBy } from '../data/payrollLedger';
import {
  detachOrDeleteLinkedReimbursement,
  listReimbursements,
  syncAccruedPayerReimbursements,
  syncLedgerEntryToReimbursement,
  updateReimbursementCategory,
  updateReimbursementDescription,
} from '../data/reimbursements';
import {
  copyTextToClipboard,
  formatLedgerEntriesForLine,
  formatLedgerEntriesForTsv,
} from '../lib/ledgerCopy';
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
import { sumPaidByTotals } from '../lib/ledgerPaidBy';
import {
  applyPayerToSourceId,
  formatLedgerEntryDescription,
  getPayerFilterKey,
  isAccruedPayerName,
  isUnpaidPayerAdvance,
  resolveLedgerEntryPayer,
  summarizeLedgerBalance,
  type LedgerPayerInfo,
} from '../lib/ledgerPayer';
import {
  countEntriesByCategoryInMonth,
  filterCategoriesForMonth,
  getHiddenCategoryIdSet,
  type HiddenCategoriesByMonth,
} from '../lib/monthCategories';
import {
  isDerivedExcavatorEntry,
  isDerivedFleetEntry,
  isDerivedTruckPaidEntry,
  isDerivedTruckTripEntry,
  mergeLedgerWithExcavator,
} from '../lib/excavatorLedger';
import { diffFields, diffLedgerEntry } from '../lib/auditLog';
import { isProjectCategory } from '../lib/categoryGroups';
import { isDerivedPayrollEntry, mergeLedgerWithPayroll } from '../lib/payrollLedger';
import type {
  EntryType,
  FaCategory,
  FaLedgerEntry,
  FaReimbPayer,
  FaReimbursement,
  LedgerPaidBy,
} from '../types';
import { formatMoney, LEDGER_PAID_BY_LABEL } from '../types';
import { useAuth } from '../auth/AuthProvider';
import AuditLogModal from '../components/AuditLogModal';
import CategoryManagerModal, { type CategoryChangeEvent } from '../components/CategoryManagerModal';
import CategorySelectOptions from '../components/CategorySelectOptions';
import LedgerSummaryStrip from '../components/LedgerSummaryStrip';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import DataTable, { Column } from '../components/ui/DataTable';
import Field from '../components/ui/Field';
import Input from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import MoneyInput from '../components/ui/MoneyInput';
import Select from '../components/ui/Select';

export default function LedgerPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [entries, setEntries] = useState<FaLedgerEntry[]>([]);
  const [allCategories, setAllCategories] = useState<FaCategory[]>([]);
  const [payers, setPayers] = useState<FaReimbPayer[]>([]);
  const [reimbursements, setReimbursements] = useState<FaReimbursement[]>([]);
  const [hiddenByMonth, setHiddenByMonth] = useState<HiddenCategoriesByMonth>({});
  const [monthKey, setMonthKey] = useState(() => currentMonthKey());
  const [filterCategoryId, setFilterCategoryId] = useState('');
  const [filterPayerKey, setFilterPayerKey] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchAllMonths, setSearchAllMonths] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [entryOpen, setEntryOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [catManagerOpen, setCatManagerOpen] = useState(false);
  const [reopenEntryAfterCatManager, setReopenEntryAfterCatManager] = useState(false);
  const [editing, setEditing] = useState<FaLedgerEntry | null>(null);
  const [duplicating, setDuplicating] = useState(false);
  const [updatingPaidById, setUpdatingPaidById] = useState<string | null>(null);
  const [updatingPayerId, setUpdatingPayerId] = useState<string | null>(null);
  const [updatingCategoryId, setUpdatingCategoryId] = useState<string | null>(null);
  const [editingDescId, setEditingDescId] = useState<string | null>(null);
  const [editingDescValue, setEditingDescValue] = useState('');
  const [updatingDescId, setUpdatingDescId] = useState<string | null>(null);
  const [copiedMode, setCopiedMode] = useState<'line' | 'tsv' | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    },
    [],
  );

  const [date, setDate] = useState(() => defaultDateForMonth(currentMonthKey()));
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [entryType, setEntryType] = useState<EntryType>('expense');
  const [quantity, setQuantity] = useState<number | ''>(1);
  const [amount, setAmount] = useState<number | ''>('');
  const [payerKey, setPayerKey] = useState('');
  const [paidBy, setPaidBy] = useState<LedgerPaidBy | ''>('');

  const monthActiveCategories = useMemo(
    () => filterCategoriesForMonth(allCategories, hiddenByMonth, monthKey),
    [allCategories, hiddenByMonth, monthKey],
  );

  const inlineExpenseCategories = useMemo(
    () => sortCategories(monthActiveCategories.filter((c) => c.kind === 'both' || c.kind === 'expense')),
    [monthActiveCategories],
  );

  const inlineIncomeCategories = useMemo(
    () => sortCategories(monthActiveCategories.filter((c) => c.kind === 'both' || c.kind === 'income')),
    [monthActiveCategories],
  );

  const catMap = useMemo(() => new Map(allCategories.map((c) => [c.id, c])), [allCategories]);

  const monthHiddenSet = useMemo(
    () => getHiddenCategoryIdSet(hiddenByMonth, monthKey),
    [hiddenByMonth, monthKey],
  );

  const filterCategoryOptions = useMemo(() => {
    if (!filterCategoryId) return sortCategories(monthActiveCategories);
    const selected = catMap.get(filterCategoryId);
    if (selected && !monthActiveCategories.some((c) => c.id === selected.id)) {
      return sortCategories([...monthActiveCategories, selected]);
    }
    return sortCategories(monthActiveCategories);
  }, [monthActiveCategories, catMap, filterCategoryId]);

  const projectQuickFilterCategories = useMemo(
    () => filterCategoryOptions.filter((c) => !c.archived && isProjectCategory(c)),
    [filterCategoryOptions],
  );

  const monthOptions = useMemo(
    () => collectMonthKeys(entries.map((e) => e.date), currentMonthKey()),
    [entries],
  );

  const entryMonthKey = useMemo(() => {
    const candidate = date.slice(0, 7);
    return isMonthKey(candidate) ? candidate : monthKey;
  }, [date, monthKey]);

  const entryCategories = useMemo(() => {
    const forMonth = filterCategoriesForMonth(allCategories, hiddenByMonth, entryMonthKey);
    const matched = sortCategories(forMonth.filter((c) => c.kind === 'both' || c.kind === entryType));
    if (editing) {
      const current = catMap.get(editing.categoryId);
      if (current && !matched.some((c) => c.id === current.id)) {
        return [current, ...matched];
      }
    }
    return matched;
  }, [allCategories, hiddenByMonth, entryMonthKey, catMap, editing, entryType]);

  const catManagerMonthKey = reopenEntryAfterCatManager ? entryMonthKey : monthKey;

  const catManagerEntryCounts = useMemo(
    () => countEntriesByCategoryInMonth(entries, catManagerMonthKey),
    [entries, catManagerMonthKey],
  );

  useEffect(() => {
    if (!entryCategories.length) {
      setCategoryId('');
      return;
    }
    if (!entryCategories.some((c) => c.id === categoryId)) {
      setCategoryId(entryCategories[0].id);
    }
  }, [entryCategories, categoryId]);

  const monthEntries = useMemo(
    () =>
      entries
        .filter((e) => e.date.startsWith(monthKey))
        .slice()
        .sort((a, b) => {
          const dateDiff = a.date.localeCompare(b.date);
          if (dateDiff !== 0) return dateDiff;
          const aDerived = isDerivedPayrollEntry(a) || isDerivedFleetEntry(a) ? 1 : 0;
          const bDerived = isDerivedPayrollEntry(b) || isDerivedFleetEntry(b) ? 1 : 0;
          if (aDerived !== bDerived) return aDerived - bDerived;
          const createdDiff = (a.createdAt || '').localeCompare(b.createdAt || '');
          if (createdDiff !== 0) return createdDiff;
          return a.id.localeCompare(b.id);
        }),
    [entries, monthKey],
  );

  const payersById = useMemo(() => new Map(payers.map((p) => [p.id, p])), [payers]);

  const activePayers = useMemo(
    () =>
      payers
        .filter((p) => !p.inactive)
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name, 'th')),
    [payers],
  );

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

  const entryPayerMap = useMemo(() => {
    const map = new Map<string, LedgerPayerInfo>();
    for (const entry of entries) {
      const info = resolveLedgerEntryPayer(entry, payerContext);
      if (info) map.set(entry.id, info);
    }
    return map;
  }, [entries, payerContext]);

  const filterPayerOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of activePayers) {
      map.set(`id:${p.id}`, p.name);
    }
    for (const entry of monthEntries) {
      const info = entryPayerMap.get(entry.id);
      if (!info) continue;
      const key = getPayerFilterKey(info);
      if (!map.has(key)) map.set(key, info.payerName);
    }
    if (filterPayerKey && filterPayerKey !== '__none__' && !map.has(filterPayerKey)) {
      if (filterPayerKey.startsWith('id:')) {
        const p = payersById.get(filterPayerKey.slice(3));
        if (p) map.set(filterPayerKey, p.inactive ? `${p.name} (ปิดใช้)` : p.name);
      } else if (filterPayerKey.startsWith('name:')) {
        map.set(filterPayerKey, filterPayerKey.slice(5));
      }
    }
    return [...map.entries()]
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'th'));
  }, [activePayers, monthEntries, entryPayerMap, filterPayerKey, payersById]);

  const formPayerOptions = useMemo(() => {
    const options: Array<{ key: string; label: string; payerId: string | null; payerName: string }> =
      activePayers.map((p) => ({
        key: `id:${p.id}`,
        label: p.name,
        payerId: p.id,
        payerName: p.name,
      }));
    if (payerKey && !options.some((o) => o.key === payerKey)) {
      if (payerKey.startsWith('id:')) {
        const id = payerKey.slice(3);
        const p = payersById.get(id);
        const name = p?.name || id;
        options.push({
          key: payerKey,
          label: p?.inactive ? `${name} (ปิดใช้)` : name,
          payerId: id,
          payerName: name,
        });
      } else if (payerKey.startsWith('name:')) {
        const name = payerKey.slice(5);
        options.push({ key: payerKey, label: name, payerId: null, payerName: name });
      }
    }
    return options;
  }, [activePayers, payerKey, payersById]);

  const trimmedSearch = searchQuery.trim();
  const isCrossMonthSearch = Boolean(trimmedSearch) && searchAllMonths;

  const filteredEntries = useMemo(() => {
    const baseEntries = isCrossMonthSearch
      ? entries
          .slice()
          .sort((a, b) => {
            const dateDiff = b.date.localeCompare(a.date);
            if (dateDiff !== 0) return dateDiff;
            const createdDiff = (b.createdAt || '').localeCompare(a.createdAt || '');
            if (createdDiff !== 0) return createdDiff;
            return b.id.localeCompare(a.id);
          })
      : monthEntries;

    const keywords = trimmedSearch
      ? trimmedSearch.toLowerCase().split(/\s+/).filter(Boolean)
      : [];

    return baseEntries.filter((e) => {
      if (filterCategoryId && e.categoryId !== filterCategoryId) return false;
      if (filterPayerKey === '__none__') {
        if (entryPayerMap.has(e.id)) return false;
      } else if (filterPayerKey) {
        const info = entryPayerMap.get(e.id);
        if (!info || getPayerFilterKey(info) !== filterPayerKey) return false;
      }
      if (keywords.length > 0) {
        const info = entryPayerMap.get(e.id);
        const displayDesc = formatLedgerEntryDescription(e, payerContext, info?.payerName);
        const catName = catMap.get(e.categoryId)?.name || '';
        const haystack = [
          displayDesc,
          e.description,
          catName,
          info?.payerName || '',
          formatThaiShortDate(e.date),
          e.date,
          String(e.amount),
          formatMoney(e.amount),
        ]
          .join(' ')
          .toLowerCase();
        if (!keywords.every((kw) => haystack.includes(kw))) return false;
      }
      return true;
    });
  }, [
    isCrossMonthSearch,
    entries,
    monthEntries,
    trimmedSearch,
    filterCategoryId,
    filterPayerKey,
    entryPayerMap,
    payerContext,
    catMap,
  ]);

  const filterCategoryName = filterCategoryId
    ? catMap.get(filterCategoryId)?.name || 'หมวดที่เลือก'
    : 'ทั้งหมด';

  const filterCategoryKind = filterCategoryId ? catMap.get(filterCategoryId)?.kind ?? null : null;

  const filterPayerLabel =
    filterPayerKey === '__none__'
      ? 'ไม่ระบุผู้จ่าย'
      : filterPayerKey
        ? filterPayerOptions.find((o) => o.key === filterPayerKey)?.label || ''
        : '';

  const excludeUnpaidAdvances = !filterCategoryId && !filterPayerKey && !trimmedSearch;

  const categoryTotals = useMemo(
    () =>
      summarizeLedgerBalance({
        entries: filteredEntries,
        excludeUnpaidAdvances,
        payerContext,
      }),
    [filteredEntries, excludeUnpaidAdvances, payerContext],
  );

  const paidByTotals = useMemo(() => sumPaidByTotals(filteredEntries), [filteredEntries]);

  const patchParams = useCallback(
    (patch: { month?: string; category?: string | null; payer?: string | null }) => {
      const next = new URLSearchParams(searchParams);
      if (patch.month !== undefined) {
        if (patch.month) next.set('month', patch.month);
        else next.delete('month');
      }
      if (patch.category !== undefined) {
        if (patch.category) next.set('category', patch.category);
        else next.delete('category');
      }
      if (patch.payer !== undefined) {
        if (patch.payer) next.set('payer', patch.payer);
        else next.delete('payer');
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const reload = useCallback(async (opts?: { silent?: boolean; preserveError?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    if (!opts?.preserveError) setError('');
    try {
      const [ledgerRows, c, payrollRows, excavatorRows, hiddenMap, payerRows, reimbRows] =
        await Promise.all([
          listLedgerEntries(),
          listCategories({ includeArchived: true }),
          listPayrollLedgerEntries({ paidOnly: true, includeDrivers: true, deductDailyAdvances: true }),
          listExcavatorLedgerEntries({ rentalOnly: true, includeAllTrucks: true }),
          listMonthHiddenCategories(),
          listPayers({ includeInactive: true }),
          listReimbursements(),
        ]);

      let effectiveLedgerRows = ledgerRows;
      let effectiveReimbRows = reimbRows;
      const syncRes = await syncAccruedPayerReimbursements({
        reimbursements: reimbRows,
        categories: c,
        payers: payerRows,
      }).catch(() => null);
      if (syncRes && syncRes.syncedCount > 0) {
        const existingIds = new Set(ledgerRows.map((row) => row.id));
        effectiveLedgerRows = [
          ...ledgerRows,
          ...syncRes.createdLedgerEntries.filter((row) => !existingIds.has(row.id)),
        ];
        effectiveReimbRows = syncRes.updatedReimbursements;
      }

      const e = mergeLedgerWithExcavator(
        mergeLedgerWithPayroll(effectiveLedgerRows, payrollRows, c),
        excavatorRows,
        c,
      );
      setEntries(e);
      setAllCategories(c);
      setHiddenByMonth(hiddenMap);
      setPayers(payerRows);
      setReimbursements(effectiveReimbRows);

      const dates = e.map((row) => row.date);
      const months = collectMonthKeys(dates, currentMonthKey());
      const urlMonth = searchParams.get('month') || '';
      setMonthKey((prev) => {
        if (isMonthKey(urlMonth) && (months.includes(urlMonth) || urlMonth <= currentMonthKey())) {
          return urlMonth;
        }
        if (e.some((row) => row.date.startsWith(prev))) return prev;
        return defaultActiveMonth(dates, currentMonthKey());
      });

      const fromUrl = searchParams.get('category') || '';
      setFilterCategoryId((prev) => {
        const preferred = fromUrl || prev;
        if (preferred === '') return '';
        if (preferred && c.some((x) => x.id === preferred)) return preferred;
        return '';
      });
      const payerFromUrl = searchParams.get('payer') || '';
      setFilterPayerKey((prev) => payerFromUrl || prev);
      const firstActive = c.find((x) => !x.archived);
      setCategoryId((prev) => prev || firstActive?.id || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'โหลดข้อมูลไม่สำเร็จ');
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, [searchParams]);

  const openCategoryManager = (opts?: { returnToEntry?: boolean }) => {
    if (opts?.returnToEntry) {
      setReopenEntryAfterCatManager(true);
      setEntryOpen(false);
    } else {
      setReopenEntryAfterCatManager(false);
    }
    setCatManagerOpen(true);
  };

  const closeCategoryManager = () => {
    setCatManagerOpen(false);
    if (reopenEntryAfterCatManager) {
      setReopenEntryAfterCatManager(false);
      setEntryOpen(true);
    }
  };

  const handleCategoriesChanged = async (event?: CategoryChangeEvent) => {
    const [nextCats, nextHidden] = await Promise.all([
      listCategories({ includeArchived: true }),
      listMonthHiddenCategories(),
    ]);
    setAllCategories(nextCats);
    setHiddenByMonth(nextHidden);
    const removedCategoryId =
      event?.deletedId ||
      (event?.hiddenInMonth?.monthKey === monthKey ? event.hiddenInMonth.categoryId : undefined);
    if (removedCategoryId && filterCategoryId === removedCategoryId) {
      setFilterCategoryId('');
      patchParams({ category: null });
    }
    if (
      event?.created &&
      reopenEntryAfterCatManager &&
      (event.created.kind === 'both' || event.created.kind === entryType)
    ) {
      setCategoryId(event.created.id);
    }
  };

  useEffect(() => {
    void reload();
  }, [reload]);

  const onMonthChange = (value: string) => {
    if (!isMonthKey(value)) return;
    setMonthKey(value);
    const nextHidden = getHiddenCategoryIdSet(hiddenByMonth, value);
    if (filterCategoryId && nextHidden.has(filterCategoryId)) {
      setFilterCategoryId('');
      patchParams({ month: value, category: null });
      return;
    }
    patchParams({ month: value });
  };

  const onFilterChange = (value: string) => {
    setFilterCategoryId(value);
    patchParams({ category: value || null });
  };

  const onFilterPayerChange = (value: string) => {
    setFilterPayerKey(value);
    patchParams({ payer: value || null });
  };

  const goPrevMonth = () => onMonthChange(shiftMonth(monthKey, -1));
  const goNextMonth = () => {
    const next = shiftMonth(monthKey, 1);
    if (next > currentMonthKey() && !monthOptions.includes(next)) return;
    onMonthChange(next);
  };
  const canGoNext =
    shiftMonth(monthKey, 1) <= currentMonthKey() || monthOptions.includes(shiftMonth(monthKey, 1));

  const openCreate = () => {
    setEditing(null);
    setDuplicating(false);
    setDate(defaultDateForMonth(monthKey));
    setDescription('');
    setEntryType('expense');
    setQuantity(1);
    setAmount('');
    setPayerKey(filterPayerKey && filterPayerKey !== '__none__' ? filterPayerKey : '');
    setPaidBy('');
    const defaultCat = monthActiveCategories.some((c) => c.id === filterCategoryId)
      ? filterCategoryId
      : monthActiveCategories[0]?.id || '';
    setCategoryId(defaultCat);
    setEntryOpen(true);
  };

  const openEdit = (row: FaLedgerEntry) => {
    if (row.source !== 'manual') return;
    setEditing(row);
    setDuplicating(false);
    setDate(row.date);
    setDescription(row.description);
    setEntryType(row.entryType);
    setQuantity(row.quantity || 1);
    setAmount(row.amount);
    const info = entryPayerMap.get(row.id);
    setPayerKey(info ? getPayerFilterKey(info) : '');
    setPaidBy(row.paidBy || '');
    setCategoryId(row.categoryId);
    setEntryOpen(true);
  };

  const openDuplicate = (row: FaLedgerEntry) => {
    if (row.source !== 'manual') return;
    setEditing(null);
    setDuplicating(true);
    setDate(row.date);
    setDescription(row.description);
    setEntryType(row.entryType);
    setQuantity(row.quantity || 1);
    setAmount(row.amount);
    const info = entryPayerMap.get(row.id);
    setPayerKey(info ? getPayerFilterKey(info) : '');
    setPaidBy(row.paidBy || '');
    setCategoryId(row.categoryId);
    setEntryOpen(true);
  };

  const handleCopyEntries = async (mode: 'line' | 'tsv') => {
    if (filteredEntries.length === 0) return;
    setError('');
    try {
      const categoryNameById = new Map(allCategories.map((c) => [c.id, c.name]));
      const payerNameByEntryId = new Map<string, string>();
      for (const entry of filteredEntries) {
        const info = entryPayerMap.get(entry.id);
        if (info) payerNameByEntryId.set(entry.id, info.payerName);
      }
      const text =
        mode === 'line'
          ? formatLedgerEntriesForLine({
              monthLabel: isCrossMonthSearch ? 'ทุกเดือน' : formatMonthLabel(monthKey),
              filterCategoryName: filterCategoryId ? filterCategoryName : null,
              filterCategoryKind,
              filterPayerName: filterPayerLabel || null,
              entries: filteredEntries,
              categoryNameById,
              payerNameByEntryId,
              excludedAdvanceCount: categoryTotals.excludedAdvanceCount,
              excludedAdvanceAmount: categoryTotals.excludedAdvanceAmount,
            })
          : formatLedgerEntriesForTsv({
              entries: filteredEntries,
              categoryNameById,
              payerNameByEntryId,
            });
      await copyTextToClipboard(text);
      setCopiedMode(mode);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedMode(null), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'คัดลอกรายการไม่สำเร็จ');
    }
  };

  const submitEntry = async (e: FormEvent) => {
    e.preventDefault();
    if (!categoryId || amount === '' || Number(amount) < 0) return;
    const qty = Number(quantity);
    const chosenPayer = formPayerOptions.find((o) => o.key === payerKey) || null;
    const payerBefore = editing ? entryPayerMap.get(editing.id)?.payerName ?? null : null;
    const nextSourceId = applyPayerToSourceId(
      editing?.sourceId,
      chosenPayer ? { payerId: chosenPayer.payerId, payerName: chosenPayer.payerName } : null,
    );
    try {
      const saved = await saveLedgerEntry({
        id: editing?.id,
        date,
        description,
        categoryId,
        entryType,
        quantity: qty > 0 ? qty : 1,
        amount: Number(amount),
        paidBy: paidBy || null,
        source: 'manual',
        sourceId: nextSourceId,
        createdBy: user?.username,
      });
      const savedId = saved?.id || editing?.id;
      const afterEntry = {
        date: saved?.date ?? date,
        description: saved?.description ?? description,
        categoryId: saved?.categoryId ?? categoryId,
        entryType: saved?.entryType ?? entryType,
        quantity: saved?.quantity ?? (qty > 0 ? qty : 1),
        amount: saved?.amount ?? Number(amount),
        paidBy: (paidBy || null) as LedgerPaidBy | null,
      };
      const categoryNameById = new Map(allCategories.map((c) => [c.id, c.name]));
      void recordAuditLog({
        module: 'ledger',
        operation: editing ? 'update' : 'create',
        entityLabel: `${afterEntry.description || 'รายการบัญชี'} (${afterEntry.date})`,
        entityId: savedId,
        actor: user,
        changes: diffLedgerEntry(editing, afterEntry, categoryNameById, {
          payerBefore,
          payerAfter: chosenPayer?.payerName ?? null,
        }),
      });
      if (savedId) {
        await syncLedgerEntryToReimbursement({
          ledgerEntryId: savedId,
          date: saved?.date ?? date,
          description: saved?.description ?? description,
          categoryId: saved?.categoryId ?? categoryId,
          quantity: saved?.quantity ?? (qty > 0 ? qty : 1),
          amount: saved?.amount ?? Number(amount),
          entryType: saved?.entryType ?? entryType,
          payer: chosenPayer
            ? { payerId: chosenPayer.payerId, payerName: chosenPayer.payerName }
            : null,
          approvedBy: user?.username || user?.displayName || 'admin',
        });
      }
      setEntryOpen(false);
      const entryMonth = date.slice(0, 7);
      if (isMonthKey(entryMonth) && entryMonth !== monthKey) {
        setMonthKey(entryMonth);
        patchParams({ month: entryMonth });
      }
      await reload({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  };

  const handleDeleteEntry = async (id: string) => {
    setError('');
    const deletedRow = entries.find((r) => r.id === id);
    try {
      await detachOrDeleteLinkedReimbursement(id);
      await deleteLedgerEntry(id);
      void recordAuditLog({
        module: 'ledger',
        operation: 'delete',
        entityLabel: deletedRow ? `${deletedRow.description} (${deletedRow.date})` : id,
        entityId: id,
        actor: user,
        changes: deletedRow
          ? diffFields([
              {
                label: 'หมวดหมู่',
                before: catMap.get(deletedRow.categoryId)?.name ?? deletedRow.categoryId,
                after: null,
              },
              { label: 'จำนวนเงิน (บาท)', before: deletedRow.amount, after: null },
            ])
          : [],
      });
      await reload({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ลบรายการไม่สำเร็จ');
    }
  };

  const handleInlinePaidByChange = async (
    entry: FaLedgerEntry,
    nextPaidBy: LedgerPaidBy | null,
  ) => {
    const prevPaidBy = entry.paidBy ?? null;
    setError('');
    setUpdatingPaidById(entry.id);
    setEntries((prev) =>
      prev.map((row) => (row.id === entry.id ? { ...row, paidBy: nextPaidBy } : row)),
    );
    try {
      if (isDerivedPayrollEntry(entry)) {
        await updatePayrollLedgerPaidBy(entry, nextPaidBy, { includeDrivers: true, paidOnly: true });
      } else if (isDerivedFleetEntry(entry)) {
        await updateExcavatorLedgerPaidBy(entry, nextPaidBy);
      } else {
        await updateLedgerEntryPaidBy(entry.id, nextPaidBy);
      }
      if (prevPaidBy !== nextPaidBy) {
        void recordAuditLog({
          module: 'ledger',
          operation: 'update',
          entityLabel: `${entry.description} (${entry.date})`,
          entityId: entry.id,
          actor: user,
          changes: [
            {
              field: 'ฝ่ายที่จ่าย',
              before: prevPaidBy ? LEDGER_PAID_BY_LABEL[prevPaidBy] : 'ไม่ระบุ',
              after: nextPaidBy ? LEDGER_PAID_BY_LABEL[nextPaidBy] : 'ไม่ระบุ',
            },
          ],
        });
      }
      await reload({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกฝ่ายไม่สำเร็จ');
      await reload({ silent: true });
    } finally {
      setUpdatingPaidById((cur) => (cur === entry.id ? null : cur));
    }
  };

  const handleInlinePayerChange = async (entry: FaLedgerEntry, nextKey: string) => {
    const prevPayerName = entryPayerMap.get(entry.id)?.payerName ?? null;
    setError('');
    setUpdatingPayerId(entry.id);
    try {
      let chosenPayer: { payerId: string | null; payerName: string } | null = null;
      if (nextKey.startsWith('id:')) {
        const id = nextKey.slice(3);
        const found = payersById.get(id);
        chosenPayer = { payerId: id, payerName: found?.name || id };
      } else if (nextKey.startsWith('name:')) {
        const name = nextKey.slice(5).trim();
        if (name) chosenPayer = { payerId: null, payerName: name };
      }

      const nextSourceId = applyPayerToSourceId(entry.sourceId, chosenPayer);
      setEntries((prev) =>
        prev.map((row) => (row.id === entry.id ? { ...row, sourceId: nextSourceId } : row)),
      );
      await updateLedgerEntrySourceId(entry.id, nextSourceId);
      await syncLedgerEntryToReimbursement({
        ledgerEntryId: entry.id,
        date: entry.date,
        description: entry.description,
        categoryId: entry.categoryId,
        quantity: entry.quantity,
        amount: entry.amount,
        entryType: entry.entryType,
        payer: chosenPayer,
        approvedBy: user?.username || user?.displayName || 'admin',
      });
      if ((prevPayerName || '') !== (chosenPayer?.payerName || '')) {
        void recordAuditLog({
          module: 'ledger',
          operation: 'update',
          entityLabel: `${entry.description} (${entry.date})`,
          entityId: entry.id,
          actor: user,
          changes: [
            {
              field: 'ผู้สำรองจ่าย',
              before: prevPayerName || 'ไม่ระบุ (จ่ายตรง)',
              after: chosenPayer?.payerName || 'ไม่ระบุ (จ่ายตรง)',
            },
          ],
        });
      }
      await reload({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกผู้จ่ายไม่สำเร็จ');
      await reload({ silent: true });
    } finally {
      setUpdatingPayerId((cur) => (cur === entry.id ? null : cur));
    }
  };

  const handleInlineCategoryChange = async (entry: FaLedgerEntry, nextCategoryId: string) => {
    const trimmed = nextCategoryId.trim();
    if (!trimmed || trimmed === entry.categoryId) return;
    if (isDerivedPayrollEntry(entry) || isDerivedFleetEntry(entry)) return;

    const prevCategoryId = entry.categoryId;
    const linkedReimb =
      reimbursementsByLedgerId.get(entry.id) ??
      (entry.source === 'reimbursement' && entry.sourceId
        ? reimbursementsById.get(entry.sourceId)
        : undefined);

    setError('');
    setUpdatingCategoryId(entry.id);
    setEntries((prev) =>
      prev.map((row) => (row.id === entry.id ? { ...row, categoryId: trimmed } : row)),
    );
    if (linkedReimb) {
      setReimbursements((prev) =>
        prev.map((item) =>
          item.id === linkedReimb.id ? { ...item, approvedCategoryId: trimmed } : item,
        ),
      );
    }

    try {
      if (linkedReimb) {
        await updateReimbursementCategory({
          id: linkedReimb.id,
          categoryId: trimmed,
          ledgerEntryId: entry.id,
        });
      } else {
        await updateLedgerEntryCategory(entry.id, trimmed);
      }

      void recordAuditLog({
        module: 'ledger',
        operation: 'update',
        entityLabel: `${entry.description} (${entry.date})`,
        entityId: entry.id,
        actor: user,
        changes: [
          {
            field: 'หมวดหมู่',
            before: catMap.get(prevCategoryId)?.name || prevCategoryId,
            after: catMap.get(trimmed)?.name || trimmed,
          },
        ],
      });
      await reload({ silent: true });
    } catch (err) {
      setEntries((prev) =>
        prev.map((row) => (row.id === entry.id ? { ...row, categoryId: prevCategoryId } : row)),
      );
      if (linkedReimb) {
        setReimbursements((prev) =>
          prev.map((item) =>
            item.id === linkedReimb.id ? { ...item, approvedCategoryId: prevCategoryId } : item,
          ),
        );
      }
      setError(err instanceof Error ? err.message : 'บันทึกหมวดหมู่ไม่สำเร็จ');
      await reload({ silent: true, preserveError: true });
    } finally {
      setUpdatingCategoryId((cur) => (cur === entry.id ? null : cur));
    }
  };

  const startInlineRename = (entry: FaLedgerEntry) => {
    if (isDerivedPayrollEntry(entry) || isDerivedFleetEntry(entry)) return;
    setEditingDescId(entry.id);
    setEditingDescValue(formatLedgerEntryDescription(entry, payerContext));
    setError('');
  };

  const cancelInlineRename = () => {
    setEditingDescId(null);
    setEditingDescValue('');
  };

  const submitInlineRename = async (entry: FaLedgerEntry) => {
    const trimmed = editingDescValue.trim();
    if (!trimmed) return;
    const prevDisplay = formatLedgerEntryDescription(entry, payerContext);
    if (trimmed === prevDisplay && trimmed === entry.description) {
      cancelInlineRename();
      return;
    }

    const prevRawDesc = entry.description;
    const linkedReimb =
      reimbursementsByLedgerId.get(entry.id) ??
      (entry.source === 'reimbursement' && entry.sourceId
        ? reimbursementsById.get(entry.sourceId)
        : undefined);
    const prevReimbDesc = linkedReimb?.description;

    setError('');
    setUpdatingDescId(entry.id);
    setEntries((prev) =>
      prev.map((row) => (row.id === entry.id ? { ...row, description: trimmed } : row)),
    );
    if (linkedReimb) {
      setReimbursements((prev) =>
        prev.map((item) =>
          item.id === linkedReimb.id ? { ...item, description: trimmed } : item,
        ),
      );
    }
    setEditingDescId(null);
    setEditingDescValue('');

    try {
      if (linkedReimb) {
        await updateReimbursementDescription({
          id: linkedReimb.id,
          description: trimmed,
          ledgerEntryId: entry.id,
        });
      } else {
        await updateLedgerEntryDescription(entry.id, trimmed);
      }

      void recordAuditLog({
        module: 'ledger',
        operation: 'update',
        entityLabel: `${trimmed} (${entry.date})`,
        entityId: entry.id,
        actor: user,
        changes: [
          {
            field: 'รายการ',
            before: prevDisplay,
            after: trimmed,
          },
        ],
      });
      await reload({ silent: true });
    } catch (err) {
      setEntries((prev) =>
        prev.map((row) => (row.id === entry.id ? { ...row, description: prevRawDesc } : row)),
      );
      if (linkedReimb && prevReimbDesc !== undefined) {
        setReimbursements((prev) =>
          prev.map((item) =>
            item.id === linkedReimb.id ? { ...item, description: prevReimbDesc } : item,
          ),
        );
      }
      setError(err instanceof Error ? err.message : 'บันทึกชื่อรายการไม่สำเร็จ');
      await reload({ silent: true, preserveError: true });
    } finally {
      setUpdatingDescId((cur) => (cur === entry.id ? null : cur));
    }
  };

  const columns: Column<FaLedgerEntry>[] = [
    {
      key: 'date',
      header: 'วันที่',
      className: 'w-[6.5rem] whitespace-nowrap px-2 sm:px-3 tabular-nums',
      render: (r) => formatThaiShortDate(r.date),
    },
    {
      key: 'desc',
      header: 'รายการ',
      className: 'min-w-[14rem] w-[36%] max-w-xl px-2 sm:px-3',
      render: (r) =>
        editingDescId === r.id ? (
          <form
            className="flex flex-wrap items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              void submitInlineRename(r);
            }}
          >
            <input
              type="text"
              aria-label="แก้ไขชื่อรายการ"
              value={editingDescValue}
              disabled={updatingDescId === r.id}
              autoFocus
              onChange={(e) => setEditingDescValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  cancelInlineRename();
                }
              }}
              className="min-h-8 min-w-[12rem] flex-1 rounded-md border border-accent bg-white px-2 py-1 text-sm text-ink focus:outline-none"
            />
            <Button
              type="submit"
              aria-label="บันทึกชื่อ"
              disabled={!editingDescValue.trim() || updatingDescId === r.id}
              className="min-h-8 px-2.5 py-1 text-xs"
            >
              บันทึก
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={updatingDescId === r.id}
              onClick={cancelInlineRename}
              className="min-h-8 px-2 py-1 text-xs"
            >
              ยกเลิก
            </Button>
          </form>
        ) : (
          <span className="break-words leading-snug">
            {formatLedgerEntryDescription(r, payerContext)}
          </span>
        ),
    },
    {
      key: 'cat',
      header: 'หมวดหมู่',
      className: 'w-[10.5rem] whitespace-nowrap px-2',
      render: (r: FaLedgerEntry) => {
        const currentName = catMap.get(r.categoryId)?.name || r.categoryId;
        if (isDerivedPayrollEntry(r) || isDerivedFleetEntry(r)) {
          return <span className="line-clamp-2 break-words">{currentName}</span>;
        }
        const baseOptions =
          r.entryType === 'income' ? inlineIncomeCategories : inlineExpenseCategories;
        const hasCurrent = baseOptions.some((c) => c.id === r.categoryId);
        const currentCat = catMap.get(r.categoryId);
        const isProjCat = currentCat ? isProjectCategory(currentCat) : false;
        const displayDesc = formatLedgerEntryDescription(r, payerContext);
        return (
          <select
            aria-label={`หมวดหมู่ ${displayDesc}`}
            value={r.categoryId}
            disabled={updatingCategoryId === r.id}
            title={currentName}
            onChange={(e) => {
              const nextCatId = e.target.value;
              if (!nextCatId || nextCatId === r.categoryId) return;
              void handleInlineCategoryChange(r, nextCatId);
            }}
            className={`min-h-8 w-full min-w-[8.75rem] max-w-[11rem] cursor-pointer rounded-md border px-2 py-1 text-xs transition-colors focus:border-accent focus:outline-none disabled:cursor-wait disabled:opacity-60 ${
              isProjCat
                ? 'border-amber-200 bg-amber-50/70 font-medium text-amber-950 hover:bg-amber-100/60'
                : 'border-border bg-white text-ink hover:border-slate-300'
            }`}
          >
            {!hasCurrent && r.categoryId ? (
              <option value={r.categoryId}>{currentName}</option>
            ) : null}
            <CategorySelectOptions categories={baseOptions} />
          </select>
        );
      },
    },
    {
      key: 'qty',
      header: 'จำนวน',
      className: 'w-[4rem] whitespace-nowrap px-2 text-right tabular-nums',
      render: (r) => formatMoney(r.quantity ?? 1),
    },
    {
      key: 'amount',
      header: 'จำนวนเงิน',
      className: 'w-[6rem] whitespace-nowrap px-2 text-right tabular-nums',
      render: (r) => formatMoney(r.amount),
    },
    {
      key: 'payer',
      header: 'ผู้จ่าย',
      className: 'w-[8.5rem] whitespace-nowrap px-2',
      render: (r) => {
        const payer = entryPayerMap.get(r.id);
        const unpaidAdvance = isUnpaidPayerAdvance(r, payerContext);
        const accruedPayer = payer ? isAccruedPayerName(payer.payerName) : false;

        if (r.source === 'manual' && r.entryType === 'expense') {
          const currentKey = payer ? getPayerFilterKey(payer) : '';
          const hasCurrentInActive =
            !currentKey || activePayers.some((p) => `id:${p.id}` === currentKey);
          const extraLabel =
            !hasCurrentInActive && payer
              ? payer.payerId && payersById.get(payer.payerId)?.inactive
                ? `${payer.payerName} (ปิดใช้)`
                : payer.payerName
              : null;

          return (
            <select
              aria-label={`ผู้จ่าย ${r.description}`}
              value={currentKey}
              disabled={updatingPayerId === r.id}
              title={
                payer
                  ? unpaidAdvance
                    ? accruedPayer
                      ? `สำรองจ่ายโดย ${payer.payerName} · รอจ่ายคืนภายหลัง (นับรวมในรายจ่ายแล้ว)`
                      : `สำรองจ่ายโดย ${payer.payerName} · รอจ่ายคืน (ยังไม่หักจากสมดุลบัญชี)`
                    : `จ่ายคืนให้ ${payer.payerName} แล้ว (นับเข้าสมดุลบัญชี)`
                  : 'ไม่ระบุผู้จ่าย (บริษัทจ่ายเอง)'
              }
              onChange={(e) => {
                const nextKey = e.target.value;
                if (nextKey === currentKey) return;
                void handleInlinePayerChange(r, nextKey);
              }}
              className={`min-h-8 w-full min-w-[6.75rem] cursor-pointer rounded-md border px-2 py-1 text-xs transition-colors focus:border-accent focus:outline-none disabled:cursor-wait disabled:opacity-60 ${
                !payer
                  ? 'border-border bg-white text-muted hover:border-slate-300'
                  : unpaidAdvance
                    ? 'border-amber-200 bg-amber-50 font-medium text-amber-900 hover:bg-amber-100/70'
                    : 'border-emerald-200 bg-emerald-50 font-medium text-emerald-800 hover:bg-emerald-100/70'
              }`}
            >
              <option value="">— ไม่ระบุ</option>
              {activePayers.map((p) => (
                <option key={p.id} value={`id:${p.id}`}>
                  {p.name}
                </option>
              ))}
              {!hasCurrentInActive && extraLabel ? (
                <option value={currentKey}>{extraLabel}</option>
              ) : null}
            </select>
          );
        }

        if (!payer) return <span className="text-muted">—</span>;
        return (
          <span
            className={`inline-flex max-w-full truncate rounded-full border px-2 py-0.5 text-xs font-medium ${
              unpaidAdvance
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
            title={
              unpaidAdvance
                ? accruedPayer
                  ? `สำรองจ่ายโดย ${payer.payerName} · รอจ่ายคืนภายหลัง (นับรวมในรายจ่ายแล้ว)`
                  : `สำรองจ่ายโดย ${payer.payerName} · รอจ่ายคืน (ยังไม่หักจากสมดุลบัญชี)`
                : `จ่ายคืนให้ ${payer.payerName} แล้ว (นับเข้าสมดุลบัญชี)`
            }
          >
            {payer.payerName}
          </span>
        );
      },
    },
    {
      key: 'paidBy',
      header: 'ฝ่าย',
      className: 'w-[7.5rem] whitespace-nowrap px-2',
      render: (r) =>
        r.entryType !== 'expense' ? (
          <span className="text-muted">—</span>
        ) : (
          <select
            aria-label={`ฝ่าย ${formatLedgerEntryDescription(r, payerContext)}`}
            value={r.paidBy ?? ''}
            disabled={updatingPaidById === r.id}
            onChange={(e) => {
              const raw = e.target.value;
              const next: LedgerPaidBy | null =
                raw === 'A' || raw === 'B' || raw === 'AB' ? raw : null;
              if (next === (r.paidBy ?? null)) return;
              void handleInlinePaidByChange(r, next);
            }}
            className={`min-h-8 w-full min-w-[6.25rem] cursor-pointer rounded-md border px-2 py-1 text-xs transition-colors focus:border-accent focus:outline-none disabled:cursor-wait disabled:opacity-60 ${
              r.paidBy
                ? 'border-sky-200 bg-sky-50 font-medium text-sky-900 hover:bg-sky-100/70'
                : 'border-border bg-white text-muted hover:border-slate-300'
            }`}
          >
            <option value="">— ไม่ระบุ</option>
            <option value="A">{LEDGER_PAID_BY_LABEL.A}</option>
            <option value="B">{LEDGER_PAID_BY_LABEL.B}</option>
            <option value="AB">{LEDGER_PAID_BY_LABEL.AB}</option>
          </select>
        ),
    },
    {
      key: 'actions',
      header: '',
      className: 'w-[1%] whitespace-nowrap px-2',
      render: (r) =>
        r.source === 'manual' ? (
          <div className="flex gap-1 justify-end">
            <Button variant="ghost" className="min-h-9 px-2" onClick={() => openEdit(r)}>
              แก้ไข
            </Button>
            <Button
              variant="ghost"
              className="min-h-9 px-2 text-accent"
              aria-label={`คัดลอกรายการ ${r.description}`}
              onClick={() => openDuplicate(r)}
            >
              คัดลอก
            </Button>
            <Button
              variant="ghost"
              className="min-h-9 px-2 text-destructive"
              onClick={() => {
                void handleDeleteEntry(r.id);
              }}
            >
              ลบ
            </Button>
          </div>
        ) : isDerivedPayrollEntry(r) || r.source === 'payroll' ? (
          <Link
            to={`/payroll?month=${encodeURIComponent(r.date.slice(0, 7))}`}
            className="inline-flex min-h-9 items-center px-2 text-xs font-medium text-accent hover:underline"
          >
            หน้าเงินเดือน →
          </Link>
        ) : isDerivedTruckPaidEntry(r) || isDerivedTruckTripEntry(r) ? (
          <Link
            to={`/fleet?month=${encodeURIComponent(r.date.slice(0, 7))}&tab=trucks`}
            className="inline-flex min-h-9 items-center px-2 text-xs font-medium text-accent hover:underline"
          >
            หน้าต้นทุนรถ →
          </Link>
        ) : isDerivedExcavatorEntry(r) || r.source === 'fleet' ? (
          <Link
            to={`/fleet?month=${encodeURIComponent(r.date.slice(0, 7))}&tab=excavators`}
            className="inline-flex min-h-9 items-center px-2 text-xs font-medium text-accent hover:underline"
          >
            หน้าต้นทุนรถ →
          </Link>
        ) : r.source === 'reimbursement' ? (
          <div className="flex items-center justify-end gap-1">
            <Button
              type="button"
              variant="ghost"
              className="min-h-9 px-2"
              aria-label={`แก้ไขชื่อ ${formatLedgerEntryDescription(r, payerContext)}`}
              disabled={updatingDescId === r.id}
              onClick={() => startInlineRename(r)}
            >
              แก้ไขชื่อ
            </Button>
            <Link
              to="/reimbursements"
              className="inline-flex min-h-9 items-center px-2 text-xs font-medium text-accent hover:underline"
            >
              เบิกสำรองจ่าย →
            </Link>
          </div>
        ) : (
          <span className="text-xs text-muted">{r.source}</span>
        ),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">บัญชีบริษัท</h2>
          <p className="mt-1 text-sm text-muted">
            รวมรายการทั้งหมดแยกตามหมวดหมู่และฝ่าย · ดึงยอดเงินเดือนและต้นทุนรถขุดอัตโนมัติ
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setAuditOpen(true)}
          >
            <History size={16} aria-hidden />
            ประวัติการแก้ไข
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={filteredEntries.length === 0}
            onClick={() => void handleCopyEntries('line')}
          >
            {copiedMode === 'line' ? (
              <>
                <Check size={16} aria-hidden />
                คัดลอกแล้ว
              </>
            ) : (
              <>
                <Copy size={16} aria-hidden />
                คัดลอกรายการ
              </>
            )}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={filteredEntries.length === 0}
            onClick={() => void handleCopyEntries('tsv')}
          >
            {copiedMode === 'tsv' ? (
              <>
                <Check size={16} aria-hidden />
                คัดลอกตารางแล้ว
              </>
            ) : (
              <>
                <Table size={16} aria-hidden />
                คัดลอกตาราง (Excel)
              </>
            )}
          </Button>
          <Link
            to={`/company-ledger?month=${encodeURIComponent(monthKey)}`}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-DEFAULT border border-border bg-white px-3 text-sm font-medium text-ink transition-colors hover:bg-slate-50"
          >
            รายรับ-รายจ่าย
          </Link>
          <Link
            to="/categories"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-DEFAULT border border-border bg-white px-3 text-sm font-medium text-ink transition-colors hover:bg-slate-50"
          >
            สรุปรายรับ-จ่าย
          </Link>
          <Button onClick={openCreate}>เพิ่มรายการ</Button>
        </div>
      </div>

      <Card className="space-y-4 p-4">
        <div className="flex flex-wrap items-end gap-4">
          <div className="min-w-[240px]">
            <Field id="ledger-filter-month" label="เดือน">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  className="min-h-11 min-w-11 px-0"
                  aria-label="เดือนก่อนหน้า"
                  onClick={goPrevMonth}
                >
                  ‹
                </Button>
                <Select
                  id="ledger-filter-month"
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
                  className="min-h-11 min-w-11 px-0"
                  aria-label="เดือนถัดไป"
                  disabled={!canGoNext}
                  onClick={goNextMonth}
                >
                  ›
                </Button>
              </div>
            </Field>
          </div>
          <div className="w-full min-w-0 sm:min-w-[260px] sm:flex-1">
            <Field id="ledger-filter-cat" label="หมวดหมู่">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Select
                  id="ledger-filter-cat"
                  className="min-w-0 flex-1"
                  value={filterCategoryId}
                  onChange={(e) => onFilterChange(e.target.value)}
                  aria-label="เลือกหมวดหมู่เพื่อกรองตาราง"
                >
                  <option value="">ทั้งหมด</option>
                  <CategorySelectOptions
                    categories={filterCategoryOptions}
                    hiddenCategoryIds={monthHiddenSet}
                  />
                </Select>
                <Button
                  type="button"
                  variant="secondary"
                  className="shrink-0 whitespace-nowrap"
                  onClick={() => openCategoryManager()}
                >
                  จัดการหมวดหมู่
                </Button>
              </div>
            </Field>
          </div>
          <div className="w-full sm:w-auto sm:min-w-[190px]">
            <Field id="ledger-filter-payer" label="ผู้จ่าย / ผู้สำรองจ่าย">
              <Select
                id="ledger-filter-payer"
                value={filterPayerKey}
                onChange={(e) => onFilterPayerChange(e.target.value)}
                aria-label="เลือกผู้จ่ายเพื่อกรองตาราง"
              >
                <option value="">ทั้งหมด</option>
                <option value="__none__">ไม่ระบุผู้จ่าย</option>
                {filterPayerOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </div>

        <div className="flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search
              size={16}
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              id="ledger-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="ค้นหารายการ"
              placeholder="ค้นหาชื่อรายการ สินค้า ราคา หรือผู้จ่าย เช่น ข้อต่อ PE, ปูน, 1,200..."
              className="min-h-11 w-full rounded-DEFAULT border border-border bg-white pl-9 pr-9 text-base text-ink placeholder:text-muted focus:border-accent focus:outline-none sm:text-sm"
            />
            {searchQuery ? (
              <button
                type="button"
                aria-label="ล้างคำค้นหา"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-slate-100 hover:text-ink"
              >
                <X size={15} aria-hidden />
              </button>
            ) : null}
          </div>
          <div
            role="group"
            aria-label="ขอบเขตการค้นหา"
            className="inline-flex shrink-0 self-start rounded-DEFAULT border border-border bg-slate-100/80 p-1 sm:self-auto"
          >
            <button
              type="button"
              aria-pressed={searchAllMonths}
              onClick={() => setSearchAllMonths(true)}
              className={`min-h-9 cursor-pointer rounded-sm px-3 text-xs font-medium transition-colors ${
                searchAllMonths
                  ? 'bg-accent text-white shadow-xs'
                  : 'text-muted hover:text-ink'
              }`}
            >
              ทุกเดือน
            </button>
            <button
              type="button"
              aria-pressed={!searchAllMonths}
              onClick={() => setSearchAllMonths(false)}
              className={`min-h-9 cursor-pointer rounded-sm px-3 text-xs font-medium transition-colors ${
                !searchAllMonths
                  ? 'bg-accent text-white shadow-xs'
                  : 'text-muted hover:text-ink'
              }`}
            >
              เฉพาะเดือนนี้
            </button>
          </div>
        </div>

        {projectQuickFilterCategories.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
            <span className="mr-1 inline-flex items-center gap-1 text-xs font-medium text-amber-900">
              <FolderKanban size={13} aria-hidden className="text-amber-700" />
              โครงการ:
            </span>
            {projectQuickFilterCategories.map((c) => {
              const active = filterCategoryId === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-label={`กรองเฉพาะโครงการ ${c.name}`}
                  aria-pressed={active}
                  onClick={() => onFilterChange(active ? '' : c.id)}
                  className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'border-amber-400 bg-amber-100 text-amber-950 shadow-xs'
                      : 'border-amber-200/80 bg-amber-50/50 text-amber-900 hover:border-amber-300 hover:bg-amber-50'
                  }`}
                >
                  {c.name}
                </button>
              );
            })}
            {projectQuickFilterCategories.some((c) => c.id === filterCategoryId) ? (
              <button
                type="button"
                onClick={() => onFilterChange('')}
                className="cursor-pointer rounded-full px-2 py-1 text-xs text-muted transition-colors hover:bg-slate-100 hover:text-ink"
              >
                ดูทุกหมวด
              </button>
            ) : null}
          </div>
        ) : null}

        <LedgerSummaryStrip
          monthLabel={isCrossMonthSearch ? 'ทุกเดือน' : formatMonthLabel(monthKey)}
          filterCategoryName={filterCategoryId ? filterCategoryName : null}
          filterCategoryKind={filterCategoryKind}
          filterPayerLabel={filterPayerLabel || null}
          searchQuery={trimmedSearch || null}
          count={categoryTotals.count}
          income={categoryTotals.income}
          expense={categoryTotals.expense}
          excludedAdvanceCount={categoryTotals.excludedAdvanceCount}
          excludedAdvanceAmount={categoryTotals.excludedAdvanceAmount}
          paidByTotals={paidByTotals}
        />
      </Card>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {loading ? (
        <p className="text-sm text-muted">กำลังโหลด…</p>
      ) : (
        <DataTable
          columns={columns}
          rows={filteredEntries}
          rowKey={(r) => r.id}
          emptyText={
            trimmedSearch
              ? `ไม่พบรายการที่ตรงกับ "${trimmedSearch}"${isCrossMonthSearch ? ' ในทุกเดือน' : ` ในเดือน${formatMonthLabel(monthKey)}`}`
              : filterCategoryId
                ? `ยังไม่มีรายการในหมวด "${filterCategoryName}" เดือน${formatMonthLabel(monthKey)}`
                : `ยังไม่มีรายการบัญชีบริษัทในเดือน${formatMonthLabel(monthKey)}`
          }
        />
      )}

      <Modal
        open={entryOpen}
        title={editing ? 'แก้ไขรายการ' : duplicating ? 'คัดลอกเป็นรายการใหม่' : 'เพิ่มรายการ'}
        onClose={() => setEntryOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEntryOpen(false)}>
              ยกเลิก
            </Button>
            <Button type="submit" form="ledger-form">
              บันทึก
            </Button>
          </>
        }
      >
        <form id="ledger-form" className="space-y-4" onSubmit={submitEntry}>
          <Field id="led-date" label="วันที่">
            <Input id="led-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
          <Field id="led-desc" label="รายการ">
            <Input id="led-desc" value={description} onChange={(e) => setDescription(e.target.value)} required />
          </Field>
          <Field id="led-type" label="ประเภท">
            <Select id="led-type" value={entryType} onChange={(e) => setEntryType(e.target.value as EntryType)}>
              <option value="expense">จ่าย</option>
              <option value="income">รับ</option>
            </Select>
          </Field>
          <Field id="led-cat" label="หมวดหมู่">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Select
                id="led-cat"
                className="min-w-0 flex-1"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                required
              >
                <CategorySelectOptions categories={entryCategories} />
              </Select>
              <Button
                type="button"
                variant="secondary"
                className="shrink-0 whitespace-nowrap"
                onClick={() => openCategoryManager({ returnToEntry: true })}
              >
                จัดการหมวดหมู่
              </Button>
            </div>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="led-qty" label="จำนวน (ชิ้น)">
              <MoneyInput
                id="led-qty"
                placeholder="1"
                value={quantity}
                onValueChange={(v) => setQuantity(v === '' ? '' : v)}
                required
              />
            </Field>
            <Field id="led-amt" label="จำนวนเงิน (บาท)">
              <MoneyInput id="led-amt" placeholder="0" value={amount} onValueChange={setAmount} required />
            </Field>
          </div>
          <Field
            id="led-payer"
            label="ผู้จ่าย / ผู้สำรองจ่าย"
            hint="ดึงรายชื่อจากหน้าเบิกสำรองจ่าย และซิงก์รายจ่ายนี้ไปแสดงในหน้าเบิกสำรองจ่ายอัตโนมัติ (ไม่สร้างรายการซ้ำเมื่อจ่ายคืน)"
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Select
                id="led-payer"
                className="min-w-0 flex-1"
                value={payerKey}
                onChange={(e) => setPayerKey(e.target.value)}
              >
                <option value="">ไม่ระบุ (บริษัทจ่ายเอง)</option>
                {formPayerOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </Select>
              <Link
                to="/reimbursements"
                className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-DEFAULT border border-border bg-white px-3 text-xs font-medium text-ink transition-colors hover:bg-slate-50"
              >
                รายชื่อเบิกสำรองจ่าย →
              </Link>
            </div>
          </Field>
          <Field
            id="led-paid-by"
            label="รายจ่ายของฝ่าย"
            hint="รายการที่บริษัทจ่ายไปแล้ว — เลือกฝ่ายที่รับผิดชอบ เช่น ของใช้ 200 บาท เลือก A และ B = ฝ่ายละ 100 บาท"
          >
            <div id="led-paid-by" className="flex flex-wrap gap-3 pt-1" role="radiogroup" aria-label="รายจ่ายของฝ่าย">
              {(
                [
                  { value: '', label: 'ไม่ระบุ' },
                  { value: 'A' as const, label: 'A' },
                  { value: 'B' as const, label: 'B' },
                  { value: 'AB' as const, label: 'A และ B' },
                ] as const
              ).map((opt) => (
                <label key={opt.value || 'none'} className="inline-flex cursor-pointer items-center gap-2 text-sm text-ink">
                  <input
                    type="radio"
                    name="led-paid-by"
                    className="size-4 accent-sky-600"
                    checked={paidBy === opt.value}
                    onChange={() => setPaidBy(opt.value)}
                  />
                  {opt.label}
                </label>
              ))}
            </div>
          </Field>
        </form>
      </Modal>

      <CategoryManagerModal
        open={catManagerOpen}
        categories={allCategories}
        defaultKind={reopenEntryAfterCatManager ? entryType : 'expense'}
        monthKey={catManagerMonthKey}
        hiddenCategoryIds={hiddenByMonth[catManagerMonthKey] || []}
        monthEntryCountByCategory={catManagerEntryCounts}
        createdBy={user?.username}
        onClose={closeCategoryManager}
        onChanged={handleCategoriesChanged}
      />

      <AuditLogModal
        open={auditOpen}
        onClose={() => setAuditOpen(false)}
        module="ledger"
      />
    </div>
  );
}
