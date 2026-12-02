import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Check,
  EyeOff,
  Info,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteCategory,
  hasDuplicateCategoryName,
  isLockedCategory,
  restoreCategory,
  saveCategory,
  sortCategories,
  updateCategory,
} from '../data/categories';
import { recordAuditLog } from '../data/auditLogs';
import {
  hideCategoryForMonth,
  restoreCategoryForMonth,
} from '../data/monthHiddenCategories';
import { diffCategory } from '../lib/auditLog';
import {
  groupCategoriesBySection,
  isProjectCategory,
  matchesAutoProjectHeuristic,
  resolveSortOrderForGroup,
} from '../lib/categoryGroups';
import { formatMonthLabel } from '../lib/ledgerMonth';
import type { CategoryKind, FaCategory } from '../types';
import { CATEGORY_KIND_LABEL } from '../types';
import Button from './ui/Button';
import Field from './ui/Field';
import Input from './ui/Input';
import Modal from './ui/Modal';
import Select from './ui/Select';

export type CategoryChangeEvent = {
  created?: FaCategory;
  updated?: FaCategory;
  deletedId?: string;
  restoredId?: string;
  hiddenInMonth?: { monthKey: string; categoryId: string };
  restoredInMonth?: { monthKey: string; categoryId: string };
};

interface CategoryManagerModalProps {
  open: boolean;
  categories: FaCategory[];
  defaultKind?: CategoryKind;
  /** When provided, removing a category hides it only for this YYYY-MM month instead of deleting globally. */
  monthKey?: string;
  hiddenCategoryIds?: string[];
  monthEntryCountByCategory?: Map<string, number>;
  createdBy?: string | null;
  onClose: () => void;
  onChanged: (event?: CategoryChangeEvent) => Promise<void> | void;
}

const KIND_BADGE_CLASS: Record<CategoryKind, string> = {
  income: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  expense: 'border-border bg-slate-100 text-muted',
  both: 'border-sky-200 bg-sky-50 text-sky-800',
};

export default function CategoryManagerModal({
  open,
  categories,
  defaultKind = 'expense',
  monthKey,
  hiddenCategoryIds,
  monthEntryCountByCategory,
  createdBy,
  onClose,
  onChanged,
}: CategoryManagerModalProps) {
  const [newName, setNewName] = useState('');
  const [newKind, setNewKind] = useState<CategoryKind>(defaultKind);
  const [newIsProject, setNewIsProject] = useState<boolean | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editKind, setEditKind] = useState<CategoryKind>('expense');
  const [editIsProject, setEditIsProject] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const isMonthScoped = Boolean(monthKey);
  const monthLabel = monthKey ? formatMonthLabel(monthKey) : '';

  useEffect(() => {
    if (!open) return;
    setNewName('');
    setNewKind(defaultKind);
    setNewIsProject(null);
    setSearchQuery('');
    setEditingId(null);
    setError('');
    setMessage('');
  }, [open, defaultKind, monthKey]);

  const hiddenSet = useMemo(() => new Set(hiddenCategoryIds || []), [hiddenCategoryIds]);

  const archivedCount = useMemo(
    () => categories.filter((c) => c.archived).length,
    [categories],
  );

  const visibleCategories = useMemo(() => {
    const filtered = isMonthScoped
      ? categories.filter((c) => !c.archived && (isLockedCategory(c) || !hiddenSet.has(c.id)))
      : categories.filter((c) => (showArchived ? true : !c.archived));
    return sortCategories(filtered);
  }, [categories, isMonthScoped, hiddenSet, showArchived]);

  const normalizedQuery = searchQuery.trim().toLocaleLowerCase();

  const filteredVisibleCategories = useMemo(() => {
    if (!normalizedQuery) return visibleCategories;
    return visibleCategories.filter((c) =>
      c.name.toLocaleLowerCase().includes(normalizedQuery),
    );
  }, [visibleCategories, normalizedQuery]);

  const groupedVisibleSections = useMemo(() => {
    const grouped = groupCategoriesBySection(filteredVisibleCategories);
    return (
      [
        {
          key: 'income' as const,
          label: 'รายรับ',
          headerClass: 'bg-emerald-50/70 text-emerald-950',
          dotClass: 'bg-emerald-500',
          countClass: 'bg-emerald-100/80 text-emerald-800',
          items: grouped.income,
        },
        {
          key: 'project' as const,
          label: 'กลุ่มโครงการ / พื้นที่',
          headerClass: 'bg-amber-50/80 text-amber-950',
          dotClass: 'bg-amber-500',
          countClass: 'bg-amber-100/80 text-amber-900',
          items: grouped.project,
        },
        {
          key: 'expense' as const,
          label: 'รายจ่ายทั่วไป',
          headerClass: 'bg-slate-50 text-ink',
          dotClass: 'bg-rose-500',
          countClass: 'bg-slate-200/70 text-ink',
          items: grouped.expense,
        },
        {
          key: 'both' as const,
          label: 'รับ/จ่าย',
          headerClass: 'bg-sky-50/70 text-sky-950',
          dotClass: 'bg-sky-500',
          countClass: 'bg-sky-100/80 text-sky-800',
          items: grouped.both,
        },
      ] as const
    ).filter((s) => s.items.length > 0);
  }, [filteredVisibleCategories]);

  const hiddenInMonthCategories = useMemo(() => {
    if (!isMonthScoped) return [];
    const list = sortCategories(
      categories.filter((c) => !c.archived && !isLockedCategory(c) && hiddenSet.has(c.id)),
    );
    if (!normalizedQuery) return list;
    return list.filter((c) => c.name.toLocaleLowerCase().includes(normalizedQuery));
  }, [categories, isMonthScoped, hiddenSet, normalizedQuery]);

  const totalHiddenInMonthCount = useMemo(() => {
    if (!isMonthScoped) return 0;
    return categories.filter((c) => !c.archived && !isLockedCategory(c) && hiddenSet.has(c.id)).length;
  }, [categories, isMonthScoped, hiddenSet]);

  const nextSortOrder = useMemo(
    () =>
      (categories.reduce(
        (max, c) => Math.max(max, Math.abs(c.sortOrder) % 1000),
        0,
      ) || 0) + 10,
    [categories],
  );

  const effectiveNewIsProject =
    newIsProject !== null
      ? newIsProject
      : matchesAutoProjectHeuristic({ id: '', name: newName });

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    setError('');
    setMessage('');
    if (!trimmed) {
      setError('กรุณาระบุชื่อหมวดหมู่');
      return;
    }
    if (hasDuplicateCategoryName(categories, trimmed)) {
      const normalized = trimmed.toLocaleLowerCase();
      const hiddenMatch = categories.find(
        (c) =>
          !c.archived &&
          !isLockedCategory(c) &&
          hiddenSet.has(c.id) &&
          c.name.trim().toLocaleLowerCase() === normalized,
      );
      if (isMonthScoped && hiddenMatch) {
        setError(
          `มีหมวดหมู่ "${trimmed}" อยู่แล้ว (ถูกนำออกจากเดือนนี้ — กด "นำกลับมาใช้" ด้านล่างได้)`,
        );
      } else {
        setError(`มีหมวดหมู่ "${trimmed}" อยู่แล้ว`);
      }
      return;
    }
    setBusy(true);
    try {
      const autoProj = matchesAutoProjectHeuristic({ id: '', name: trimmed });
      const chosenSortOrder =
        effectiveNewIsProject === autoProj
          ? nextSortOrder
          : resolveSortOrderForGroup(effectiveNewIsProject, nextSortOrder);
      const created = await saveCategory({
        name: trimmed,
        kind: newKind,
        sortOrder: chosenSortOrder,
      });
      void recordAuditLog({
        module: 'categories',
        operation: 'create',
        entityLabel: created.name,
        entityId: created.id,
        changes: diffCategory(null, created),
      });
      setNewName('');
      setNewIsProject(null);
      setMessage(`เพิ่มหมวด "${created.name}" แล้ว`);
      await onChanged({ created });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เพิ่มหมวดไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (cat: FaCategory) => {
    setError('');
    setMessage('');
    setEditingId(cat.id);
    setEditName(cat.name);
    setEditKind(cat.kind);
    setEditIsProject(isProjectCategory(cat));
  };

  const cancelEdit = () => {
    setEditingId(null);
    setError('');
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingId) return;
    const trimmed = editName.trim();
    setError('');
    setMessage('');
    if (!trimmed) {
      setError('กรุณาระบุชื่อหมวดหมู่');
      return;
    }
    if (hasDuplicateCategoryName(categories, trimmed, editingId)) {
      setError(`มีหมวดหมู่ "${trimmed}" อยู่แล้ว`);
      return;
    }
    const prevCat = categories.find((c) => c.id === editingId) ?? null;
    const prevIsProject = prevCat ? isProjectCategory(prevCat) : false;
    setBusy(true);
    try {
      const patch: { name: string; kind: CategoryKind; sortOrder?: number } = {
        name: trimmed,
        kind: editKind,
      };
      if (editIsProject !== prevIsProject) {
        patch.sortOrder = resolveSortOrderForGroup(editIsProject, prevCat?.sortOrder ?? 100);
      }
      const updated = await updateCategory(editingId, patch);
      void recordAuditLog({
        module: 'categories',
        operation: 'update',
        entityLabel: updated.name,
        entityId: updated.id,
        changes: diffCategory(prevCat, updated),
      });
      setEditingId(null);
      setMessage(`แก้ไขหมวด "${updated.name}" แล้ว`);
      await onChanged({ updated });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'แก้ไขหมวดไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleHideInMonth = async (cat: FaCategory) => {
    if (!monthKey || isLockedCategory(cat)) return;
    const entryCount = monthEntryCountByCategory?.get(cat.id) || 0;
    if (entryCount > 0) {
      const ok = window.confirm(
        `หมวด "${cat.name}" มี ${entryCount} รายการในเดือน${monthLabel}\n\nหากนำออกจากเดือนนี้ รายการเดิมจะยังคงอยู่ครบ แต่จะไม่แสดงในตัวเลือกเพิ่มรายการใหม่ของเดือนนี้\nต้องการนำออกหรือไม่?`,
      );
      if (!ok) return;
    }
    setError('');
    setMessage('');
    setBusy(true);
    try {
      await hideCategoryForMonth(monthKey, cat.id, {
        categoryName: cat.name,
        createdBy,
      });
      void recordAuditLog({
        module: 'categories',
        operation: 'update',
        entityLabel: `${cat.name} (เดือน${monthLabel})`,
        entityId: cat.id,
        changes: [{ field: 'การแสดงผลในเดือนนี้', before: 'แสดงปกติ', after: 'นำออกจากเดือนนี้' }],
      });
      if (editingId === cat.id) setEditingId(null);
      setMessage(`นำหมวด "${cat.name}" ออกจากเดือน${monthLabel} แล้ว (เดือนอื่นยังใช้งานได้ปกติ)`);
      await onChanged({ hiddenInMonth: { monthKey, categoryId: cat.id } });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'นำหมวดออกจากเดือนนี้ไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreInMonth = async (cat: FaCategory) => {
    if (!monthKey) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      await restoreCategoryForMonth(monthKey, cat.id);
      void recordAuditLog({
        module: 'categories',
        operation: 'update',
        entityLabel: `${cat.name} (เดือน${monthLabel})`,
        entityId: cat.id,
        changes: [{ field: 'การแสดงผลในเดือนนี้', before: 'นำออกจากเดือนนี้', after: 'นำกลับมาใช้' }],
      });
      setMessage(`นำหมวด "${cat.name}" กลับมาใช้ในเดือน${monthLabel} แล้ว`);
      await onChanged({ restoredInMonth: { monthKey, categoryId: cat.id } });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'นำหมวดกลับมาใช้ไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (cat: FaCategory) => {
    if (isLockedCategory(cat)) return;
    const ok = window.confirm(
      `ลบหมวด "${cat.name}"?\n\nถ้ายังมีรายการในหมวด ระบบจะเก็บหมวดไว้ในสถานะปิดใช้งาน เพื่อให้ดูสรุปรายการย้อนหลังได้\nถ้าไม่มีรายการ จะลบหมวดออกจากระบบ`,
    );
    if (!ok) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const result = await deleteCategory(cat.id);
      void recordAuditLog({
        module: 'categories',
        operation: result === 'deleted' ? 'delete' : 'update',
        entityLabel: cat.name,
        entityId: cat.id,
        changes: [
          {
            field: 'สถานะหมวดหมู่',
            before: 'ใช้งานปกติ',
            after: result === 'deleted' ? 'ลบออกจากระบบ' : 'ปิดใช้งาน (เก็บเข้ากรุ)',
          },
        ],
      });
      if (editingId === cat.id) setEditingId(null);
      setMessage(
        result === 'deleted'
          ? `ลบหมวด "${cat.name}" แล้ว`
          : `ปิดใช้งานหมวด "${cat.name}" แล้ว — รายการเดิมยังเก็บไว้ดูย้อนหลังได้`,
      );
      await onChanged({ deletedId: cat.id });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ลบหมวดไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (cat: FaCategory) => {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      await restoreCategory(cat.id);
      void recordAuditLog({
        module: 'categories',
        operation: 'update',
        entityLabel: cat.name,
        entityId: cat.id,
        changes: [{ field: 'สถานะหมวดหมู่', before: 'ปิดใช้งาน (เก็บเข้ากรุ)', after: 'ใช้งานปกติ' }],
      });
      setMessage(`เปิดใช้หมวด "${cat.name}" อีกครั้งแล้ว`);
      await onChanged({ restoredId: cat.id });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เปิดใช้หมวดไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      size="lg"
      title={isMonthScoped ? `จัดการหมวดหมู่ · ${monthLabel}` : 'จัดการหมวดหมู่'}
      onClose={onClose}
      footer={
        <Button variant="secondary" onClick={onClose}>
          ปิด
        </Button>
      }
    >
      <div className="space-y-4">
        <form
          className="space-y-2.5 rounded-lg border border-border bg-slate-50/80 p-3"
          onSubmit={handleAdd}
          noValidate
        >
          <p className="text-xs font-semibold text-muted">เพิ่มหมวดหมู่ใหม่</p>
          <div className="grid gap-2 sm:grid-cols-[1fr_7.5rem_auto] sm:items-end">
            <Field id="cat-mgr-new-name" label="ชื่อหมวดใหม่">
              <Input
                id="cat-mgr-new-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="เช่น ค่าวัสดุก่อสร้าง"
                className="min-h-10 py-2"
                disabled={busy}
              />
            </Field>
            <Field id="cat-mgr-new-kind" label="ใช้กับ">
              <Select
                id="cat-mgr-new-kind"
                value={newKind}
                onChange={(e) => setNewKind(e.target.value as CategoryKind)}
                className="min-h-10 py-2"
                disabled={busy}
              >
                <option value="expense">รายจ่าย</option>
                <option value="income">รายรับ</option>
                <option value="both">รับ/จ่าย</option>
              </Select>
            </Field>
            <Button
              type="submit"
              disabled={busy}
              className="min-h-10 w-full whitespace-nowrap px-3.5 py-2 sm:w-auto"
            >
              <Plus size={15} aria-hidden />
              เพิ่มหมวด
            </Button>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 pt-0.5 text-xs text-ink">
            <input
              type="checkbox"
              className="size-4 accent-amber-600"
              checked={effectiveNewIsProject}
              disabled={busy}
              onChange={(e) => setNewIsProject(e.target.checked)}
            />
            <span>จัดอยู่ในกลุ่มโครงการ / พื้นที่ (แยกออกจากรายจ่ายทั่วไป)</span>
          </label>
        </form>

        {isMonthScoped ? (
          <p className="flex items-start gap-2 rounded-md border border-sky-200/80 bg-sky-50/60 px-3 py-2 text-xs text-sky-900">
            <Info size={14} className="mt-0.5 shrink-0 text-sky-700" aria-hidden />
            <span>
              กด <span className="font-semibold">ซ่อนเดือนนี้</span> เพื่อซ่อนหมวดที่ไม่ใช้ในเดือน
              {monthLabel} ได้โดยไม่ลบถาวรและไม่กระทบเดือนอื่น
            </span>
          </p>
        ) : null}

        {message ? (
          <p
            role="status"
            className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-xs font-medium text-emerald-900"
          >
            <Check size={14} className="shrink-0 text-emerald-600" aria-hidden />
            <span>{message}</span>
          </p>
        ) : null}
        {error ? (
          <p
            role="alert"
            className="rounded-md border border-rose-200 bg-rose-50/80 px-3 py-2 text-xs font-medium text-destructive"
          >
            {error}
          </p>
        ) : null}

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-ink">
                {isMonthScoped ? `หมวดหมู่ที่ใช้ในเดือน${monthLabel}` : 'รายการหมวดหมู่'}
              </h3>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-ink">
                {visibleCategories.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {visibleCategories.length + totalHiddenInMonthCount > 5 ? (
                <div className="relative">
                  <Search
                    size={14}
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"
                    aria-hidden
                  />
                  <input
                    type="search"
                    aria-label="ค้นหาหมวดหมู่"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ค้นหาหมวดหมู่…"
                    className="h-10 w-44 rounded-md border border-border bg-white pl-8 pr-7 text-base sm:h-8 sm:text-xs text-ink placeholder:text-muted focus:border-accent focus:outline-none sm:w-52"
                  />
                  {searchQuery ? (
                    <button
                      type="button"
                      aria-label="ล้างคำค้นหา"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted hover:bg-slate-100 hover:text-ink cursor-pointer"
                    >
                      <X size={12} aria-hidden />
                    </button>
                  ) : null}
                </div>
              ) : null}

              {!isMonthScoped && archivedCount > 0 ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-8 px-2.5 py-1 text-xs"
                  onClick={() => setShowArchived((v) => !v)}
                >
                  {showArchived ? 'ซ่อนหมวดที่ปิดใช้' : `แสดงหมวดที่ปิดใช้ (${archivedCount})`}
                </Button>
              ) : null}
            </div>
          </div>

          {visibleCategories.length === 0 ? (
            <p className="rounded-lg border border-border bg-slate-50/50 px-4 py-6 text-center text-sm text-muted">
              {isMonthScoped
                ? `ไม่มีหมวดหมู่ที่เปิดใช้ในเดือน${monthLabel} — เพิ่มหมวดด้านบนหรือนำหมวดที่ซ่อนกลับมาใช้`
                : 'ยังไม่มีหมวดหมู่ — เพิ่มหมวดหมู่ด้านบนเพื่อเริ่มต้น'}
            </p>
          ) : groupedVisibleSections.length === 0 ? (
            <p className="rounded-lg border border-border bg-slate-50/50 px-4 py-5 text-center text-xs text-muted">
              ไม่พบหมวดหมู่ที่ตรงกับ “{searchQuery.trim()}”
            </p>
          ) : (
            <div className="space-y-3">
              {groupedVisibleSections.map((section) => (
                <div
                  key={section.key}
                  className="overflow-hidden rounded-lg border border-border bg-white"
                >
                  <div
                    className={`flex items-center justify-between border-b border-border px-3.5 py-2 text-xs font-semibold ${section.headerClass}`}
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className={`inline-block size-2 rounded-full ${section.dotClass}`}
                        aria-hidden
                      />
                      {section.label}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${section.countClass}`}
                    >
                      {section.items.length} หมวด
                    </span>
                  </div>
                  <ul
                    role="list"
                    aria-label={`หมวดหมู่${section.label}`}
                    className="divide-y divide-border/80"
                  >
                    {section.items.map((cat) => {
                      const isEditing = editingId === cat.id;
                      const entryCount = isMonthScoped
                        ? monthEntryCountByCategory?.get(cat.id) || 0
                        : 0;
                      return (
                        <li
                          key={cat.id}
                          className="px-3.5 py-2 transition-colors hover:bg-slate-50/80"
                        >
                          {isEditing ? (
                            <form
                              className="flex flex-col gap-2 py-0.5 sm:flex-row sm:items-center"
                              onSubmit={handleSaveEdit}
                              noValidate
                            >
                              <Input
                                aria-label="แก้ไขชื่อหมวดหมู่"
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                disabled={busy}
                                className="min-h-10 flex-1 py-1.5 sm:min-h-9"
                              />
                              <Select
                                aria-label="แก้ไขประเภทหมวดหมู่"
                                value={editKind}
                                onChange={(e) => setEditKind(e.target.value as CategoryKind)}
                                disabled={busy}
                                className="min-h-10 py-1.5 sm:min-h-9 sm:w-28"
                              >
                                <option value="expense">รายจ่าย</option>
                                <option value="income">รายรับ</option>
                                <option value="both">รับ/จ่าย</option>
                              </Select>
                              <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-amber-200/80 bg-amber-50/60 px-2.5 py-1.5 text-xs font-medium text-amber-950">
                                <input
                                  type="checkbox"
                                  className="size-3.5 accent-amber-600"
                                  checked={editIsProject}
                                  disabled={busy}
                                  onChange={(e) => setEditIsProject(e.target.checked)}
                                />
                                <span>กลุ่มโครงการ</span>
                              </label>
                              <div className="flex justify-end gap-1.5">
                                <Button
                                  type="submit"
                                  disabled={busy}
                                  className="min-h-9 px-3 py-1.5 text-xs"
                                >
                                  บันทึก
                                </Button>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  disabled={busy}
                                  className="min-h-9 px-3 py-1.5 text-xs"
                                  onClick={cancelEdit}
                                >
                                  ยกเลิก
                                </Button>
                              </div>
                            </form>
                          ) : (
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex min-w-0 flex-1 items-center gap-2">
                                <span
                                  className="truncate text-sm font-medium text-ink"
                                  title={cat.name}
                                >
                                  {cat.name}
                                </span>
                                {entryCount > 0 ? (
                                  <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted">
                                    {entryCount} รายการ
                                  </span>
                                ) : null}
                                {!isMonthScoped && cat.archived ? (
                                  <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-muted">
                                    ปิดใช้
                                  </span>
                                ) : null}
                              </div>

                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busy}
                                  aria-label={`แก้ไขหมวด ${cat.name}`}
                                  onClick={() => startEdit(cat)}
                                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-border bg-white px-2.5 text-xs font-medium text-ink transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  <Pencil size={13} className="text-muted" aria-hidden />
                                  <span>แก้ไข</span>
                                </button>

                                {isMonthScoped ? (
                                  isLockedCategory(cat) ? (
                                    <span
                                      className="inline-flex h-8 items-center gap-1 rounded-md bg-slate-100 px-2.5 text-xs font-medium text-muted"
                                      title="หมวดหมู่นี้ถูกล็อค ไม่สามารถนำออกได้"
                                      aria-label={`หมวด ${cat.name} ถูกล็อค ไม่สามารถลบได้`}
                                    >
                                      <Lock size={13} aria-hidden />
                                      <span>ล็อค</span>
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      aria-label={`เอาหมวด ${cat.name} ออกจากเดือนนี้`}
                                      title={`ซ่อนหมวด "${cat.name}" เฉพาะเดือน${monthLabel} (ไม่ลบถาวร)`}
                                      onClick={() => void handleHideInMonth(cat)}
                                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-transparent px-2.5 text-xs font-medium text-rose-700 transition-colors hover:border-rose-200 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                      <EyeOff size={13} aria-hidden />
                                      <span>ซ่อนเดือนนี้</span>
                                    </button>
                                  )
                                ) : cat.archived ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    aria-label={`เปิดใช้หมวด ${cat.name}`}
                                    onClick={() => void handleRestore(cat)}
                                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-sky-200 bg-white px-2.5 text-xs font-medium text-accent transition-colors hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-50"
                                  >
                                    <RotateCcw size={13} aria-hidden />
                                    <span>เปิดใช้</span>
                                  </button>
                                ) : isLockedCategory(cat) ? (
                                  <span
                                    className="inline-flex h-8 items-center gap-1 rounded-md bg-slate-100 px-2.5 text-xs font-medium text-muted"
                                    title="หมวดหมู่นี้ถูกล็อค ไม่สามารถลบได้"
                                    aria-label={`หมวด ${cat.name} ถูกล็อค ไม่สามารถลบได้`}
                                  >
                                    <Lock size={13} aria-hidden />
                                    <span>ล็อค</span>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    aria-label={`ลบหมวด ${cat.name}`}
                                    onClick={() => void handleDelete(cat)}
                                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-transparent px-2.5 text-xs font-medium text-rose-700 transition-colors hover:border-rose-200 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                                  >
                                    <Trash2 size={13} aria-hidden />
                                    <span>ลบ</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>

        {isMonthScoped && hiddenInMonthCategories.length > 0 ? (
          <div className="space-y-2 pt-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-muted">
              <EyeOff size={13} aria-hidden />
              <h3>
                หมวดที่ซ่อนในเดือน{monthLabel} ({hiddenInMonthCategories.length})
              </h3>
            </div>
            <ul
              role="list"
              aria-label={`หมวดที่เอาออกจากเดือน${monthLabel}`}
              className="divide-y divide-border/80 overflow-hidden rounded-lg border border-dashed border-border bg-slate-50/70"
            >
              {hiddenInMonthCategories.map((cat) => (
                <li
                  key={cat.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="truncate text-sm text-muted" title={cat.name}>
                      {cat.name}
                    </span>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${KIND_BADGE_CLASS[cat.kind]}`}
                    >
                      {CATEGORY_KIND_LABEL[cat.kind]}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`นำหมวด ${cat.name} กลับมาใช้ในเดือนนี้`}
                    onClick={() => void handleRestoreInMonth(cat)}
                    className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-sky-200 bg-white px-2.5 text-xs font-medium text-accent transition-colors hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <RotateCcw size={13} aria-hidden />
                    <span>นำกลับมาใช้</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
