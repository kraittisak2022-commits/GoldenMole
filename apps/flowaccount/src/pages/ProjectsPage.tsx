import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FolderKanban,
  FolderPlus,
  History,
  Paperclip,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import AuditLogModal from '../components/AuditLogModal';
import ReceiptGalleryModal from '../components/ReceiptGalleryModal';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import DataTable, { Column } from '../components/ui/DataTable';
import Field from '../components/ui/Field';
import Input from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import MoneyInput from '../components/ui/MoneyInput';
import Select from '../components/ui/Select';
import { recordAuditLog } from '../data/auditLogs';
import {
  hasDuplicateCategoryName,
  isLockedCategory,
  listCategories,
  saveCategory,
  updateCategory,
} from '../data/categories';
import {
  listLedgerEntries,
  saveLedgerEntry,
  updateLedgerEntryPaidBy,
} from '../data/ledger';
import { listPayers } from '../data/payers';
import {
  listReimbursements,
  syncLedgerEntryToReimbursement,
} from '../data/reimbursements';
import { diffCategory, diffFields } from '../lib/auditLog';
import { isProjectCategory, resolveSortOrderForGroup } from '../lib/categoryGroups';
import {
  currentMonthKey,
  currentYearKey,
  formatMonthLabel,
  formatThaiShortDate,
  formatYearLabel,
} from '../lib/ledgerMonth';
import { applyPayerToSourceId } from '../lib/ledgerPayer';
import {
  buildProjectPortfolio,
  type ProjectLineItem,
  type ProjectPeriodFilter,
  type ProjectSortMode,
} from '../lib/projectTracker';
import {
  parseReceiptAttachments,
  type ReimbursementReceipt,
} from '../lib/reimbursementReceipts';
import type {
  EntryType,
  FaCategory,
  FaLedgerEntry,
  FaReimbPayer,
  FaReimbursement,
  LedgerPaidBy,
} from '../types';
import { formatMoney, LEDGER_PAID_BY_LABEL } from '../types';

const today = () => new Date().toISOString().slice(0, 10);

export default function ProjectsPage() {
  const { user } = useAuth();
  const [categories, setCategories] = useState<FaCategory[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<FaLedgerEntry[]>([]);
  const [reimbursements, setReimbursements] = useState<FaReimbursement[]>([]);
  const [payers, setPayers] = useState<FaReimbPayer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  // Filters & view state
  const [periodMode, setPeriodMode] = useState<'all' | 'year' | 'month'>('all');
  const [yearKey, setYearKey] = useState(() => currentYearKey());
  const [monthKey, setMonthKey] = useState(() => currentMonthKey());
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<ProjectSortMode>('spent_desc');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const detailRef = useRef<HTMLDivElement | null>(null);

  // Modals
  const [auditOpen, setAuditOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [togglingCatId, setTogglingCatId] = useState<string | null>(null);

  const [projectFormOpen, setProjectFormOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<FaCategory | null>(null);
  const [projectName, setProjectName] = useState('');
  const [projectFormError, setProjectFormError] = useState('');
  const [projectBusy, setProjectBusy] = useState(false);

  const [expenseOpen, setExpenseOpen] = useState(false);
  const [expProjectId, setExpProjectId] = useState('');
  const [expDate, setExpDate] = useState(today());
  const [expDesc, setExpDesc] = useState('');
  const [expType, setExpType] = useState<EntryType>('expense');
  const [expQty, setExpQty] = useState<number | ''>(1);
  const [expAmount, setExpAmount] = useState<number | ''>('');
  const [expPayerId, setExpPayerId] = useState('');
  const [expPaidBy, setExpPaidBy] = useState<LedgerPaidBy | ''>('');
  const [expBusy, setExpBusy] = useState(false);

  const [updatingPaidById, setUpdatingPaidById] = useState<string | null>(null);
  const [receiptViewer, setReceiptViewer] = useState<{
    title: string;
    receipts: ReimbursementReceipt[];
  } | null>(null);

  const reload = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    setError('');
    try {
      const [cats, led, reimb, payerRows] = await Promise.all([
        listCategories({ includeArchived: true }),
        listLedgerEntries(),
        listReimbursements(),
        listPayers({ includeInactive: true }),
      ]);
      setCategories(cats);
      setLedgerEntries(led);
      setReimbursements(reimb);
      setPayers(payerRows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'โหลดข้อมูลโครงการไม่สำเร็จ');
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const periodFilter = useMemo<ProjectPeriodFilter>(() => {
    if (periodMode === 'year') return { mode: 'year', yearKey };
    if (periodMode === 'month') return { mode: 'month', monthKey };
    return { mode: 'all' };
  }, [periodMode, yearKey, monthKey]);

  const portfolio = useMemo(
    () =>
      buildProjectPortfolio({
        categories,
        ledgerEntries,
        reimbursements,
        payers,
        period: periodFilter,
        sortBy,
      }),
    [categories, ledgerEntries, reimbursements, payers, periodFilter, sortBy],
  );

  const yearOptions = useMemo(() => {
    const set = new Set([currentYearKey(), ...portfolio.availableYearKeys]);
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [portfolio.availableYearKeys]);

  const monthOptions = useMemo(() => {
    const set = new Set([currentMonthKey(), ...portfolio.availableMonthKeys]);
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [portfolio.availableMonthKeys]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return portfolio.projects;
    return portfolio.projects.filter(
      (p) =>
        p.category.name.toLowerCase().includes(q) ||
        p.items.some(
          (item) =>
            item.description.toLowerCase().includes(q) ||
            (item.payerName || '').toLowerCase().includes(q),
        ),
    );
  }, [portfolio.projects, searchQuery]);

  const selectedProject = useMemo(
    () => portfolio.projects.find((p) => p.category.id === selectedProjectId) ?? null,
    [portfolio.projects, selectedProjectId],
  );

  const maxProjectSpent = useMemo(
    () => Math.max(1, ...portfolio.projects.map((p) => p.totalSpent)),
    [portfolio.projects],
  );

  const topProject = useMemo(
    () =>
      [...portfolio.projects].sort((a, b) => b.totalSpent - a.totalSpent)[0] ?? null,
    [portfolio.projects],
  );

  const activePayers = useMemo(
    () => payers.filter((p) => !p.inactive).sort((a, b) => a.name.localeCompare(b.name, 'th')),
    [payers],
  );

  const candidateCategoriesForManage = useMemo(
    () =>
      categories
        .filter((c) => !c.archived && c.kind !== 'income' && !isLockedCategory(c))
        .sort((a, b) => {
          const aProj = isProjectCategory(a) ? 0 : 1;
          const bProj = isProjectCategory(b) ? 0 : 1;
          if (aProj !== bProj) return aProj - bProj;
          return a.name.localeCompare(b.name, 'th');
        }),
    [categories],
  );

  const entryCountByCatId = useMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    for (const e of ledgerEntries) {
      if (e.entryType !== 'expense') continue;
      const cur = map.get(e.categoryId) || { count: 0, total: 0 };
      cur.count += 1;
      cur.total += e.amount;
      map.set(e.categoryId, cur);
    }
    for (const r of reimbursements) {
      if (r.status !== 'approved' || r.ledgerEntryId || !r.approvedCategoryId) continue;
      const cur = map.get(r.approvedCategoryId) || { count: 0, total: 0 };
      cur.count += 1;
      cur.total += r.amount;
      map.set(r.approvedCategoryId, cur);
    }
    return map;
  }, [ledgerEntries, reimbursements]);

  const periodBadgeLabel =
    periodMode === 'all'
      ? 'สะสมทั้งหมดตั้งแต่เริ่ม'
      : periodMode === 'year'
        ? formatYearLabel(yearKey)
        : formatMonthLabel(monthKey);

  const openCreateProject = () => {
    setEditingProject(null);
    setProjectName('');
    setProjectFormError('');
    setProjectFormOpen(true);
  };

  const openEditProject = (cat: FaCategory) => {
    setEditingProject(cat);
    setProjectName(cat.name);
    setProjectFormError('');
    setProjectFormOpen(true);
  };

  const submitProjectForm = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = projectName.trim();
    if (!trimmed) {
      setProjectFormError('กรุณาระบุชื่อโครงการ');
      return;
    }
    if (hasDuplicateCategoryName(categories, trimmed, editingProject?.id)) {
      setProjectFormError(`มีชื่อโครงการ/หมวดหมู่ "${trimmed}" อยู่แล้ว`);
      return;
    }
    setProjectBusy(true);
    setProjectFormError('');
    try {
      if (editingProject) {
        const updated = await updateCategory(editingProject.id, {
          name: trimmed,
          kind: editingProject.kind,
          sortOrder: resolveSortOrderForGroup(true, editingProject.sortOrder),
        });
        void recordAuditLog({
          module: 'projects',
          operation: 'update',
          entityLabel: updated.name,
          entityId: updated.id,
          actor: user,
          changes: diffCategory(editingProject, updated),
        });
        setMessage(`แก้ไขชื่อโครงการเป็น "${updated.name}" แล้ว`);
      } else {
        const nextBase =
          (categories.reduce((m, c) => Math.max(m, Math.abs(c.sortOrder) % 1000), 0) || 0) + 10;
        const created = await saveCategory({
          name: trimmed,
          kind: 'expense',
          sortOrder: resolveSortOrderForGroup(true, nextBase),
        });
        void recordAuditLog({
          module: 'projects',
          operation: 'create',
          entityLabel: created.name,
          entityId: created.id,
          actor: user,
          changes: [{ field: 'ชื่อโครงการ', before: '—', after: created.name }],
        });
        setSelectedProjectId(created.id);
        setMessage(`สร้างโครงการ "${created.name}" เรียบร้อยแล้ว`);
      }
      setProjectFormOpen(false);
      await reload({ silent: true });
    } catch (err) {
      setProjectFormError(err instanceof Error ? err.message : 'บันทึกโครงการไม่สำเร็จ');
    } finally {
      setProjectBusy(false);
    }
  };

  const handleToggleCategoryAsProject = async (cat: FaCategory, wantProject: boolean) => {
    setTogglingCatId(cat.id);
    setError('');
    try {
      const nextSortOrder = resolveSortOrderForGroup(wantProject, cat.sortOrder);
      const updated = await updateCategory(cat.id, {
        name: cat.name,
        kind: cat.kind,
        sortOrder: nextSortOrder,
      });
      void recordAuditLog({
        module: 'projects',
        operation: 'update',
        entityLabel: updated.name,
        entityId: updated.id,
        actor: user,
        changes: [
          {
            field: 'การจัดกลุ่มโครงการ',
            before: wantProject ? 'หมวดรายจ่ายทั่วไป' : 'กลุ่มโครงการ',
            after: wantProject ? 'กลุ่มโครงการ' : 'หมวดรายจ่ายทั่วไป',
          },
        ],
      });
      if (!wantProject && selectedProjectId === cat.id) {
        setSelectedProjectId(null);
      }
      await reload({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'อัปเดตรายชื่อโครงการไม่สำเร็จ');
    } finally {
      setTogglingCatId(null);
    }
  };

  const openAddExpense = (targetProjectId?: string) => {
    const defaultProjId =
      targetProjectId ||
      selectedProjectId ||
      portfolio.projects[0]?.category.id ||
      '';
    setExpProjectId(defaultProjId);
    setExpDate(today());
    setExpDesc('');
    setExpType('expense');
    setExpQty(1);
    setExpAmount('');
    setExpPayerId('');
    setExpPaidBy('');
    setExpenseOpen(true);
  };

  const submitProjectExpense = async (e: FormEvent) => {
    e.preventDefault();
    if (!expProjectId || expAmount === '' || Number(expAmount) <= 0) return;
    const chosenPayer = activePayers.find((p) => p.id === expPayerId) || null;
    const qty = Number(expQty) > 0 ? Number(expQty) : 1;
    const amt = Number(expAmount);
    const sourceId = applyPayerToSourceId(
      null,
      chosenPayer ? { payerId: chosenPayer.id, payerName: chosenPayer.name } : null,
    );
    setExpBusy(true);
    setError('');
    try {
      const saved = await saveLedgerEntry({
        date: expDate,
        description: expDesc.trim(),
        categoryId: expProjectId,
        entryType: expType,
        quantity: qty,
        amount: amt,
        paidBy: expType === 'expense' ? expPaidBy || null : null,
        source: 'manual',
        sourceId,
        createdBy: user?.username,
      });
      if (saved?.id) {
        await syncLedgerEntryToReimbursement({
          ledgerEntryId: saved.id,
          date: saved.date,
          description: saved.description,
          categoryId: saved.categoryId,
          quantity: saved.quantity,
          amount: saved.amount,
          entryType: saved.entryType,
          payer: chosenPayer ? { payerId: chosenPayer.id, payerName: chosenPayer.name } : null,
          approvedBy: user?.username || user?.displayName || 'admin',
        });
      }
      const projName =
        categories.find((c) => c.id === expProjectId)?.name || 'โครงการ';
      void recordAuditLog({
        module: 'projects',
        operation: 'create',
        entityLabel: `[${projName}] ${expDesc.trim()} (${expDate})`,
        entityId: saved?.id,
        actor: user,
        changes: diffFields([
          { label: 'โครงการ', before: null, after: projName },
          { label: 'จำนวนเงิน (บาท)', before: null, after: amt },
          { label: 'ผู้สำรองจ่าย', before: null, after: chosenPayer?.name ?? null },
        ]),
      });
      setExpenseOpen(false);
      setSelectedProjectId(expProjectId);
      setMessage(`บันทึกรายการใน "${projName}" จำนวน ${formatMoney(amt)} บาท แล้ว`);
      await reload({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกรายการโครงการไม่สำเร็จ');
    } finally {
      setExpBusy(false);
    }
  };

  const handleInlinePaidBy = async (
    item: ProjectLineItem,
    nextPaidBy: LedgerPaidBy | null,
  ) => {
    if (!item.ledgerEntryId) return;
    const prevPaidBy = item.paidBy;
    setUpdatingPaidById(item.id);
    setLedgerEntries((prev) =>
      prev.map((row) => (row.id === item.ledgerEntryId ? { ...row, paidBy: nextPaidBy } : row)),
    );
    try {
      await updateLedgerEntryPaidBy(item.ledgerEntryId, nextPaidBy);
      void recordAuditLog({
        module: 'projects',
        operation: 'update',
        entityLabel: `${item.description} (${item.date})`,
        entityId: item.ledgerEntryId,
        actor: user,
        changes: [
          {
            field: 'ฝ่ายที่จ่าย',
            before: prevPaidBy ? LEDGER_PAID_BY_LABEL[prevPaidBy] : 'ไม่ระบุ',
            after: nextPaidBy ? LEDGER_PAID_BY_LABEL[nextPaidBy] : 'ไม่ระบุ',
          },
        ],
      });
      await reload({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'อัปเดตฝ่ายไม่สำเร็จ');
      await reload({ silent: true });
    } finally {
      setUpdatingPaidById(null);
    }
  };

  const detailColumns: Column<ProjectLineItem>[] = [
    {
      key: 'date',
      header: 'วันที่',
      className: 'whitespace-nowrap tabular-nums w-[6.5rem]',
      render: (r) => formatThaiShortDate(r.date),
    },
    {
      key: 'desc',
      header: 'รายการค่าใช้จ่าย / รายรับ',
      render: (r) => (
        <div className="space-y-0.5">
          <span className="font-medium text-ink">{r.description}</span>
          {r.entryType === 'income' ? (
            <span className="ml-2 inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
              รายรับโครงการ
            </span>
          ) : null}
        </div>
      ),
    },
    {
      key: 'qty',
      header: 'จำนวน',
      className: 'text-right tabular-nums whitespace-nowrap',
      render: (r) => formatMoney(r.quantity),
    },
    {
      key: 'amount',
      header: 'จำนวนเงิน (บาท)',
      className: 'text-right tabular-nums whitespace-nowrap font-semibold',
      render: (r) => (
        <span className={r.entryType === 'income' ? 'text-emerald-700' : 'text-ink'}>
          {r.entryType === 'income' ? `+${formatMoney(r.amount)}` : formatMoney(r.amount)}
        </span>
      ),
    },
    {
      key: 'payer',
      header: 'ผู้จ่าย / สถานะ',
      className: 'whitespace-nowrap',
      render: (r) => {
        if (!r.payerName) return <span className="text-xs text-muted">บริษัทจ่ายตรง</span>;
        return (
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
              r.unpaidAdvance
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            {r.payerName} · {r.unpaidAdvance ? 'รอโอนคืน' : 'โอนคืนแล้ว'}
          </span>
        );
      },
    },
    {
      key: 'receipt',
      header: 'ใบเสร็จ',
      className: 'whitespace-nowrap',
      render: (r) => {
        const receipts = parseReceiptAttachments(r.receiptUrl);
        if (receipts.length === 0) return <span className="text-xs text-muted">—</span>;
        return (
          <button
            type="button"
            onClick={() => setReceiptViewer({ title: r.description || 'ใบเสร็จโครงการ', receipts })}
            className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800 transition-colors hover:bg-sky-100"
          >
            <Paperclip size={12} aria-hidden />
            <span>ดูใบเสร็จ ({receipts.length})</span>
          </button>
        );
      },
    },
    {
      key: 'paidBy',
      header: 'ฝ่าย',
      className: 'whitespace-nowrap w-[7.5rem]',
      render: (r) =>
        r.entryType !== 'expense' || !r.ledgerEntryId ? (
          <span className="text-xs text-muted">—</span>
        ) : (
          <select
            aria-label={`ฝ่าย ${r.description}`}
            value={r.paidBy ?? ''}
            disabled={updatingPaidById === r.id}
            onChange={(e) => {
              const raw = e.target.value;
              const next: LedgerPaidBy | null =
                raw === 'A' || raw === 'B' || raw === 'AB' ? raw : null;
              void handleInlinePaidBy(r, next);
            }}
            className={`min-h-8 w-full cursor-pointer rounded-md border px-2 py-1 text-xs transition-colors focus:border-accent focus:outline-none ${
              r.paidBy
                ? 'border-sky-200 bg-sky-50 font-medium text-sky-900'
                : 'border-border bg-white text-muted'
            }`}
          >
            <option value="">— ไม่ระบุ</option>
            <option value="A">{LEDGER_PAID_BY_LABEL.A}</option>
            <option value="B">{LEDGER_PAID_BY_LABEL.B}</option>
            <option value="AB">{LEDGER_PAID_BY_LABEL.AB}</option>
          </select>
        ),
    },
  ];

  const { totals } = portfolio;
  const topSharePct =
    topProject && totals.grandTotalSpent > 0
      ? Math.round((topProject.totalSpent / totals.grandTotalSpent) * 100)
      : 0;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-ink">โครงการ</h2>
          <p className="mt-1 text-sm text-muted">
            สรุปต้นทุนและค่าใช้จ่ายสะสมแยกตามโครงการ — ตรวจสอบได้ทันทีว่าแต่ละโครงการใช้เงินหมดไปเท่าไหร่แล้ว
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => setAuditOpen(true)}>
            <History size={15} aria-hidden />
            ประวัติการแก้ไข
          </Button>
          <Button variant="secondary" onClick={() => setManageOpen(true)}>
            <SlidersHorizontal size={15} aria-hidden />
            จัดการรายชื่อโครงการ
          </Button>
          <Button variant="secondary" onClick={openCreateProject}>
            <FolderPlus size={16} aria-hidden />
            สร้างโครงการใหม่
          </Button>
          <Button
            onClick={() => openAddExpense()}
            disabled={portfolio.projects.length === 0}
          >
            <Plus size={16} aria-hidden />
            บันทึกรายจ่ายโครงการ
          </Button>
        </div>
      </div>

      {message ? <p className="text-sm text-accent">{message}</p> : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      {/* Executive Portfolio Command Strip */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-sm">
        <div className="grid divide-y divide-slate-200 lg:grid-cols-[1.3fr_1fr_1fr_1fr] lg:divide-x lg:divide-y-0">
          <div className="bg-slate-900 p-5 text-white">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-300">รวมค่าใช้จ่ายทุกโครงการ</p>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
                {periodBadgeLabel}
              </span>
            </div>
            <p
              aria-label="ยอดรวมใช้จ่ายทุกโครงการ"
              className="mt-2 text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl"
            >
              {formatMoney(totals.grandTotalSpent)}
              <span className="ml-1.5 text-sm font-normal text-slate-300">บาท</span>
            </p>
            <p className="mt-2 text-xs tabular-nums text-slate-300">
              {totals.grandUnpaidReimbExpense > 0
                ? `จ่ายแล้ว ${formatMoney(totals.grandPaidExpense)} · รอโอนคืนผู้สำรองจ่าย ${formatMoney(totals.grandUnpaidReimbExpense)} บาท`
                : `รวม ${totals.totalItemCount} รายการ จากโครงการที่มีความเคลื่อนไหว`}
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-muted">จำนวนโครงการทั้งหมด</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">
              {totals.projectCount}
              <span className="ml-1.5 text-sm font-normal text-muted">โครงการ</span>
            </p>
            <p className="mt-1 text-xs text-muted">
              มีการเบิกจ่ายแล้ว {totals.activeProjectCount} โครงการ · {totals.totalItemCount} รายการ
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-muted">แบ่งยอดตามฝ่าย (รวมหารครึ่ง A&amp;B)</p>
            <div className="mt-2 flex items-baseline gap-3 tabular-nums">
              <div>
                <span className="text-xs text-muted">A: </span>
                <span className="text-lg font-semibold text-ink">
                  {formatMoney(totals.paidByTotals.shareA)}
                </span>
              </div>
              <span className="text-slate-300">|</span>
              <div>
                <span className="text-xs text-muted">B: </span>
                <span className="text-lg font-semibold text-ink">
                  {formatMoney(totals.paidByTotals.shareB)}
                </span>
              </div>
            </div>
            <p className="mt-1 text-xs text-muted">
              A เดี่ยว {formatMoney(totals.paidByTotals.A)} · B เดี่ยว{' '}
              {formatMoney(totals.paidByTotals.B)} · ร่วม {formatMoney(totals.paidByTotals.AB)}
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-muted">โครงการที่ใช้จ่ายสูงสุด</p>
            {topProject && topProject.totalSpent > 0 ? (
              <>
                <p className="mt-2 truncate text-base font-semibold text-ink">
                  {topProject.category.name}
                </p>
                <p className="mt-1 text-sm font-semibold tabular-nums text-amber-800">
                  {formatMoney(topProject.totalSpent)} บาท{' '}
                  <span className="text-xs font-normal text-muted">({topSharePct}%)</span>
                </p>
              </>
            ) : (
              <p className="mt-2 text-sm text-muted">ยังไม่มีรายการใช้จ่าย</p>
            )}
          </div>
        </div>
      </div>

      {/* Period & Search Filter Bar */}
      <Card className="p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex rounded-DEFAULT border border-border bg-slate-50 p-1"
              role="tablist"
              aria-label="ช่วงเวลาโครงการ"
            >
              {(
                [
                  { key: 'all' as const, label: 'สะสมทั้งหมด' },
                  { key: 'year' as const, label: 'รายปี' },
                  { key: 'month' as const, label: 'รายเดือน' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={periodMode === tab.key}
                  onClick={() => setPeriodMode(tab.key)}
                  className={`cursor-pointer rounded-sm px-3 py-1.5 text-xs font-medium transition-colors ${
                    periodMode === tab.key
                      ? 'bg-ink text-white shadow-xs'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {periodMode === 'year' ? (
              <Select
                aria-label="เลือกปีโครงการ"
                value={yearKey}
                onChange={(e) => setYearKey(e.target.value)}
                className="min-h-9 py-1.5 text-xs"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {formatYearLabel(y)}
                  </option>
                ))}
              </Select>
            ) : null}

            {periodMode === 'month' ? (
              <Select
                aria-label="เลือกเดือนโครงการ"
                value={monthKey}
                onChange={(e) => setMonthKey(e.target.value)}
                className="min-h-9 py-1.5 text-xs"
              >
                {monthOptions.map((m) => (
                  <option key={m} value={m}>
                    {formatMonthLabel(m)}
                  </option>
                ))}
              </Select>
            ) : null}
          </div>

          <div className="flex flex-1 flex-wrap items-center justify-end gap-2 sm:flex-initial">
            <div className="relative min-w-[200px] flex-1 sm:w-64 sm:flex-initial">
              <Search
                size={15}
                aria-hidden
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="ค้นหาโครงการหรือรายการ"
                placeholder="ค้นหาชื่อโครงการ หรือรายการจ่าย..."
                className="min-h-10 w-full rounded-DEFAULT border border-border bg-white pl-9 pr-3 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none"
              />
            </div>

            <Select
              aria-label="เรียงลำดับโครงการ"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as ProjectSortMode)}
              className="min-h-10 py-1.5 text-xs"
            >
              <option value="spent_desc">ยอดใช้จ่ายสูงสุดก่อน</option>
              <option value="name_asc">เรียงชื่อ ก–ฮ</option>
            </Select>
          </div>
        </div>
      </Card>

      {/* Main Content */}
      {loading ? (
        <Card className="p-8 text-center text-sm text-muted">กำลังโหลดข้อมูลโครงการ…</Card>
      ) : filteredProjects.length === 0 ? (
        <Card className="flex flex-col items-center justify-center gap-3 p-10 text-center">
          <FolderKanban size={30} aria-hidden className="text-muted" />
          <div>
            <p className="text-sm font-semibold text-ink">
              {searchQuery.trim()
                ? `ไม่พบโครงการที่ตรงกับ "${searchQuery.trim()}"`
                : 'ยังไม่มีโครงการในระบบ'}
            </p>
            <p className="mt-1 text-xs text-muted">
              กด “สร้างโครงการใหม่” หรือกด “จัดการรายชื่อโครงการ” เพื่อดึงหมวดหมู่ที่มีอยู่มาคำนวณเป็นโครงการ
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setManageOpen(true)}>
              จัดการรายชื่อโครงการ
            </Button>
            <Button onClick={openCreateProject}>สร้างโครงการใหม่</Button>
          </div>
        </Card>
      ) : (
        <>
          {/* Project Cards Grid */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredProjects.map((proj) => {
              const isSelected = selectedProject?.category.id === proj.category.id;
              const barWidth =
                proj.totalSpent > 0
                  ? Math.max(4, Math.round((proj.totalSpent / maxProjectSpent) * 100))
                  : 0;
              const portfolioPct =
                totals.grandTotalSpent > 0 && proj.totalSpent > 0
                  ? Math.round((proj.totalSpent / totals.grandTotalSpent) * 100)
                  : 0;

              return (
                <div
                  key={proj.category.id}
                  className={`flex flex-col overflow-hidden rounded-xl border bg-white transition-all ${
                    isSelected
                      ? 'border-accent shadow-sm ring-1 ring-accent'
                      : 'border-border hover:border-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    aria-label={`ดูรายละเอียดโครงการ ${proj.category.name}`}
                    aria-pressed={isSelected}
                    onClick={() => {
                      const nextId = isSelected ? null : proj.category.id;
                      setSelectedProjectId(nextId);
                      if (nextId) {
                        window.setTimeout(() => {
                          detailRef.current?.scrollIntoView?.({
                            behavior: 'smooth',
                            block: 'nearest',
                          });
                        }, 50);
                      }
                    }}
                    className={`flex flex-1 cursor-pointer flex-col justify-between p-4 text-left transition-colors ${
                      isSelected ? 'bg-sky-50/40' : 'hover:bg-slate-50/60'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            aria-hidden
                            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                              isSelected
                                ? 'bg-accent text-white'
                                : 'bg-amber-100/80 text-amber-900'
                            }`}
                          >
                            <FolderKanban size={18} />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-base font-semibold text-ink">
                              {proj.category.name}
                            </p>
                            <p className="text-xs text-muted">
                              {proj.firstDate && proj.lastDate
                                ? proj.firstDate === proj.lastDate
                                  ? `วันที่ ${formatThaiShortDate(proj.firstDate)}`
                                  : `${formatThaiShortDate(proj.firstDate)} – ${formatThaiShortDate(proj.lastDate)}`
                                : 'ยังไม่มีรายการเบิกจ่าย'}
                            </p>
                          </div>
                        </div>

                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium tabular-nums text-ink">
                          {proj.itemCount} รายการ
                          {isSelected ? (
                            <ChevronDown size={14} className="text-accent" aria-hidden />
                          ) : (
                            <ChevronRight size={14} className="text-muted" aria-hidden />
                          )}
                        </span>
                      </div>

                      <div className="mt-4">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-xs text-muted">หมดไปแล้วทั้งสิ้น</span>
                          {portfolioPct > 0 ? (
                            <span className="text-[11px] tabular-nums text-muted">
                              {portfolioPct}% ของงบรวม
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-0.5 text-2xl font-semibold tracking-tight tabular-nums text-ink">
                          {formatMoney(proj.totalSpent)}{' '}
                          <span className="text-xs font-normal text-muted">บาท</span>
                        </p>
                        <div
                          className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
                          aria-hidden
                        >
                          <div
                            className={`h-full rounded-full transition-all ${
                              isSelected ? 'bg-accent' : 'bg-amber-500'
                            }`}
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-1.5 pt-1">
                      {proj.unpaidReimbExpense > 0 ? (
                        <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                          รอโอนคืน {formatMoney(proj.unpaidReimbExpense)} ฿
                        </span>
                      ) : null}
                      {proj.incomeTotal > 0 ? (
                        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                          รายรับ {formatMoney(proj.incomeTotal)} ฿
                        </span>
                      ) : null}
                      {proj.paidByTotals.shareA > 0 || proj.paidByTotals.shareB > 0 ? (
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] tabular-nums text-muted">
                          A {formatMoney(proj.paidByTotals.shareA)} · B{' '}
                          {formatMoney(proj.paidByTotals.shareB)}
                        </span>
                      ) : null}
                    </div>
                  </button>

                  <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-3.5 py-2">
                    <button
                      type="button"
                      onClick={() => openAddExpense(proj.category.id)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:border-accent hover:text-accent"
                    >
                      <Plus size={12} aria-hidden />
                      <span>เพิ่มรายจ่าย</span>
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={`แก้ไขชื่อโครงการ ${proj.category.name}`}
                        onClick={() => openEditProject(proj.category)}
                        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-white hover:text-ink"
                        title="แก้ไขชื่อโครงการ"
                      >
                        <Pencil size={13} aria-hidden />
                      </button>
                      <Link
                        to={`/ledger?category=${encodeURIComponent(proj.category.id)}`}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-accent transition-colors hover:bg-sky-50"
                      >
                        <span>สมุดบัญชี</span>
                        <ExternalLink size={12} aria-hidden />
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Expanded Project Detail Workspace */}
          {selectedProject ? (
            <div ref={detailRef}>
              <Card className="overflow-hidden p-0">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-slate-50 px-4 py-3.5 sm:px-5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-semibold text-ink">
                        รายละเอียดโครงการ: {selectedProject.category.name}
                      </h3>
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-amber-950">
                        รวมใช้ไป {formatMoney(selectedProject.totalSpent)} บาท
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted">
                      ทั้งหมด {selectedProject.itemCount} รายการ ({periodBadgeLabel})
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="primary"
                      className="min-h-9 text-xs"
                      onClick={() => openAddExpense(selectedProject.category.id)}
                    >
                      <Plus size={14} aria-hidden />
                      เพิ่มรายจ่ายเข้า {selectedProject.category.name}
                    </Button>
                    <Button
                      variant="ghost"
                      className="min-h-9 px-2.5 text-xs text-muted"
                      onClick={() => setSelectedProjectId(null)}
                    >
                      ซ่อนรายละเอียด
                    </Button>
                  </div>
                </div>

                {selectedProject.monthlyBreakdown.length > 0 ? (
                  <div className="border-b border-border bg-white px-4 py-3 sm:px-5">
                    <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted">
                      <Calendar size={13} aria-hidden />
                      <span>สรุปยอดใช้จ่ายรายเดือนของโครงการนี้</span>
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {selectedProject.monthlyBreakdown.map((m) => (
                        <div
                          key={m.monthKey}
                          className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs"
                        >
                          <span className="font-medium text-ink">
                            {formatMonthLabel(m.monthKey)}
                          </span>
                          <span className="ml-2 font-semibold tabular-nums text-amber-900">
                            {formatMoney(m.expense)} บาท
                          </span>
                          <span className="ml-1.5 text-muted">({m.count} รายการ)</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                <DataTable
                  columns={detailColumns}
                  rows={selectedProject.items}
                  rowKey={(r) => r.id}
                  emptyText={`ยังไม่มีรายการค่าใช้จ่ายในโครงการ "${selectedProject.category.name}"`}
                />
              </Card>
            </div>
          ) : null}
        </>
      )}

      {/* Create / Rename Project Modal */}
      <Modal
        open={projectFormOpen}
        title={editingProject ? 'แก้ไขชื่อโครงการ' : 'สร้างโครงการใหม่'}
        onClose={() => !projectBusy && setProjectFormOpen(false)}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={projectBusy}
              onClick={() => setProjectFormOpen(false)}
            >
              ยกเลิก
            </Button>
            <Button type="submit" form="project-create-form" disabled={projectBusy}>
              {editingProject ? 'บันทึกชื่อโครงการ' : 'บันทึกโครงการ'}
            </Button>
          </>
        }
      >
        <form id="project-create-form" className="space-y-4" onSubmit={submitProjectForm}>
          {projectFormError ? (
            <p role="alert" className="text-sm text-destructive">
              {projectFormError}
            </p>
          ) : null}
          <Field
            id="proj-name-input"
            label="ชื่อโครงการ"
            hint="เมื่อสร้างแล้วจะปรากฏทั้งในเมนูโครงการ หน้ารายรับ-รายจ่าย และหน้าเบิกสำรองจ่ายโดยอัตโนมัติ"
          >
            <Input
              id="proj-name-input"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="เช่น โครงการต้นสา, วังมน, บ้านพี่กั้ง"
              required
              disabled={projectBusy}
            />
          </Field>
        </form>
      </Modal>

      {/* Manage Which Categories Count as Projects Modal */}
      <Modal
        open={manageOpen}
        size="lg"
        title="จัดการรายชื่อโครงการ"
        onClose={() => setManageOpen(false)}
        footer={
          <Button variant="primary" onClick={() => setManageOpen(false)}>
            เสร็จสิ้น
          </Button>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-muted">
            ติ๊กเลือกหมวดหมู่ที่ต้องการให้นับเป็น <strong>โครงการ</strong> เพื่อนำยอดมาคำนวณรวมในหน้านี้
            (เช่น ดึงหมวดที่มีรายการอยู่แล้วอย่าง พัฒนาพื้นที่ เข้ามาดูเป็นโครงการได้ทันที)
          </p>
          <div className="max-h-96 divide-y divide-border overflow-y-auto rounded-lg border border-border bg-white">
            {candidateCategoriesForManage.map((cat) => {
              const checked = isProjectCategory(cat);
              const stat = entryCountByCatId.get(cat.id);
              const isBusy = togglingCatId === cat.id;
              return (
                <label
                  key={cat.id}
                  className={`flex cursor-pointer items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-slate-50 ${
                    checked ? 'bg-amber-50/40' : ''
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <input
                      type="checkbox"
                      aria-label={`นับหมวด ${cat.name} เป็นโครงการ`}
                      className="size-4 accent-amber-600"
                      checked={checked}
                      disabled={isBusy}
                      onChange={(e) => void handleToggleCategoryAsProject(cat, e.target.checked)}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">{cat.name}</p>
                      <p className="text-xs text-muted">
                        {stat
                          ? `${stat.count} รายการ · รวม ${formatMoney(stat.total)} บาท`
                          : 'ยังไม่มีรายการ'}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      checked
                        ? 'border border-amber-200 bg-amber-100 text-amber-950'
                        : 'bg-slate-100 text-muted'
                    }`}
                  >
                    {checked ? 'โครงการ' : 'หมวดทั่วไป'}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      </Modal>

      {/* Quick Add Project Expense Modal */}
      <Modal
        open={expenseOpen}
        title="บันทึกรายจ่ายโครงการ"
        onClose={() => !expBusy && setExpenseOpen(false)}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={expBusy}
              onClick={() => setExpenseOpen(false)}
            >
              ยกเลิก
            </Button>
            <Button type="submit" form="project-expense-form" disabled={expBusy}>
              {expBusy ? 'กำลังบันทึก…' : 'บันทึกรายการ'}
            </Button>
          </>
        }
      >
        <form id="project-expense-form" className="space-y-4" onSubmit={submitProjectExpense}>
          <Field id="pe-proj" label="โครงการ">
            <Select
              id="pe-proj"
              value={expProjectId}
              onChange={(e) => setExpProjectId(e.target.value)}
              required
            >
              {portfolio.projects.map((p) => (
                <option key={p.category.id} value={p.category.id}>
                  {p.category.name}
                </option>
              ))}
            </Select>
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="pe-date" label="วันที่">
              <Input
                id="pe-date"
                type="date"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                required
              />
            </Field>
            <Field id="pe-type" label="ประเภท">
              <Select
                id="pe-type"
                value={expType}
                onChange={(e) => setExpType(e.target.value as EntryType)}
              >
                <option value="expense">รายจ่ายโครงการ</option>
                <option value="income">รายรับโครงการ</option>
              </Select>
            </Field>
          </div>

          <Field id="pe-desc" label="รายละเอียดรายการ">
            <Input
              id="pe-desc"
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              placeholder="เช่น ค่าปรับพื้นที่, ค่าท่อ PE, ค่าแรงเหมา"
              required
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="pe-qty" label="จำนวน (หน่วย)">
              <MoneyInput
                id="pe-qty"
                placeholder="1"
                value={expQty}
                onValueChange={(v) => setExpQty(v === '' ? '' : v)}
                required
              />
            </Field>
            <Field id="pe-amt" label="จำนวนเงิน (บาท)">
              <MoneyInput
                id="pe-amt"
                placeholder="0"
                value={expAmount}
                onValueChange={setExpAmount}
                required
              />
            </Field>
          </div>

          {expType === 'expense' ? (
            <>
              <Field id="pe-payer" label="ผู้สำรองจ่าย (ถ้ามี)">
                <Select
                  id="pe-payer"
                  value={expPayerId}
                  onChange={(e) => setExpPayerId(e.target.value)}
                >
                  <option value="">ไม่ระบุ (บริษัทจ่ายตรง)</option>
                  {activePayers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field id="pe-party" label="รายจ่ายของฝ่าย">
                <div className="flex flex-wrap gap-3 pt-1" role="radiogroup" aria-label="รายจ่ายของฝ่าย">
                  {(
                    [
                      { value: '', label: 'ไม่ระบุ' },
                      { value: 'A' as const, label: 'A' },
                      { value: 'B' as const, label: 'B' },
                      { value: 'AB' as const, label: 'A และ B' },
                    ] as const
                  ).map((opt) => (
                    <label
                      key={opt.value || 'none'}
                      className="inline-flex cursor-pointer items-center gap-2 text-sm text-ink"
                    >
                      <input
                        type="radio"
                        name="pe-party"
                        className="size-4 accent-sky-600"
                        checked={expPaidBy === opt.value}
                        onChange={() => setExpPaidBy(opt.value)}
                      />
                      {opt.label}
                    </label>
                  ))}
                </div>
              </Field>
            </>
          ) : null}
        </form>
      </Modal>

      <ReceiptGalleryModal
        open={receiptViewer !== null}
        title={receiptViewer?.title || 'ใบเสร็จ'}
        receipts={receiptViewer?.receipts || []}
        onClose={() => setReceiptViewer(null)}
      />

      <AuditLogModal
        open={auditOpen}
        onClose={() => setAuditOpen(false)}
        module="projects"
      />
    </div>
  );
}
