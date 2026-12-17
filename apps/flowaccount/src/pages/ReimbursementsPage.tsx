import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Link2,
  Paperclip,
  Printer,
  RotateCcw,
  UserPlus,
} from 'lucide-react';
import { recordAuditLog } from '../data/auditLogs';
import { listCategories } from '../data/categories';
import { listLedgerEntries } from '../data/ledger';
import { listPayers, payerClaimUrl, savePayer, setPayerInactive } from '../data/payers';
import { uploadReimbProof } from '../data/reimbProof';
import { diffFields } from '../lib/auditLog';
import {
  approveReimbursement,
  approveReimbursementsBatch,
  attachRepaymentProof,
  buildPayerSummaries,
  DEFAULT_REIMBURSE_CATEGORY_ID,
  isCashRepayment,
  isReimbursementMovedToLedger,
  isTransferWithoutSlipRepayment,
  listReimbursements,
  markReimbursementRepaid,
  markReimbursementsRepaidBatch,
  rejectReimbursement,
  saveReimbursementBatch,
  syncAccruedPayerReimbursements,
  updateReimbursementCategory,
} from '../data/reimbursements';
import {
  extractIsoDateFromTimestamp,
  formatMonthLabel,
  formatMonthShortLabel,
  formatThaiShortDate,
  isMonthKey,
  localTodayIso,
} from '../lib/ledgerMonth';
import { isAccruedPayerName } from '../lib/ledgerPayer';
import {
  parseReceiptAttachments,
  type ReimbursementReceipt,
} from '../lib/reimbursementReceipts';
import type { FaCategory, FaLedgerEntry, FaReimbPayer, FaReimbursement } from '../types';
import { formatMoney } from '../types';
import { useAuth } from '../auth/AuthProvider';
import CategorySelectOptions from '../components/CategorySelectOptions';
import ReceiptGalleryModal from '../components/ReceiptGalleryModal';
import PrintableReimbursementsPanel, {
  type ReimbursementPrintStatusFilter,
} from '../components/reports/PrintableReimbursementsPanel';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import DataTable, { Column } from '../components/ui/DataTable';
import Field from '../components/ui/Field';
import Input from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import MoneyInput from '../components/ui/MoneyInput';
import Select from '../components/ui/Select';
import StatusBadge from '../components/ui/StatusBadge';

const today = () => localTodayIso();

type LineItem = { description: string; quantity: number | ''; amount: number | '' };

type RepayTarget =
  | { mode: 'single'; row: FaReimbursement }
  | { mode: 'batch'; payerName: string; rows: FaReimbursement[]; total: number };

type BatchApproveTarget = {
  groupKey: string;
  payerName: string;
  rows: FaReimbursement[];
  total: number;
};

type MonthlyClaimSummary = {
  monthKey: string;
  label: string;
  shortLabel: string;
  rows: FaReimbursement[];
  total: number;
  pendingRows: FaReimbursement[];
  pendingTotal: number;
  unpaidApprovedRows: FaReimbursement[];
  unpaidApprovedTotal: number;
};

type GroupedClaims = {
  key: string;
  name: string;
  rows: FaReimbursement[];
  total: number;
  pendingRows: FaReimbursement[];
  pendingTotal: number;
  unpaidApprovedRows: FaReimbursement[];
  unpaidApprovedTotal: number;
  months: MonthlyClaimSummary[];
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function getPayerInitial(name: string): string {
  const cleaned = name
    .trim()
    .replace(/^(พี่|น้า|ลุง|ป้า|อา|ตา|ยาย|แม่|พ่อ|คุณ|เฮีย|เจ๊)\s*/u, '');
  const source = cleaned || name.trim();
  const match = source.match(/[^\u0E40-\u0E44\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\s]/u);
  return (match ? match[0] : source.charAt(0) || '?').toUpperCase();
}

function buildMonthlyClaimSummaries(sortedRows: FaReimbursement[]): MonthlyClaimSummary[] {
  const monthMap = new Map<string, MonthlyClaimSummary>();
  for (const row of sortedRows) {
    const rawMonth = (row.date || '').slice(0, 7);
    const monthKey = isMonthKey(rawMonth) ? rawMonth : 'unknown';
    const bucket = monthMap.get(monthKey) || {
      monthKey,
      label: monthKey === 'unknown' ? 'ไม่ระบุเดือน' : formatMonthLabel(monthKey),
      shortLabel: monthKey === 'unknown' ? 'ไม่ระบุเดือน' : formatMonthShortLabel(monthKey),
      rows: [],
      total: 0,
      pendingRows: [],
      pendingTotal: 0,
      unpaidApprovedRows: [],
      unpaidApprovedTotal: 0,
    };
    bucket.rows.push(row);
    bucket.total = round2(bucket.total + row.amount);
    if (row.status === 'pending') {
      bucket.pendingRows.push(row);
      bucket.pendingTotal = round2(bucket.pendingTotal + row.amount);
    }
    if (row.status === 'approved' && !isReimbursementMovedToLedger(row)) {
      bucket.unpaidApprovedRows.push(row);
      bucket.unpaidApprovedTotal = round2(bucket.unpaidApprovedTotal + row.amount);
    }
    monthMap.set(monthKey, bucket);
  }
  return [...monthMap.values()].sort((a, b) => {
    if (a.monthKey === 'unknown') return 1;
    if (b.monthKey === 'unknown') return -1;
    return a.monthKey.localeCompare(b.monthKey);
  });
}

function groupClaimsByPayer(items: FaReimbursement[]): GroupedClaims[] {
  const map = new Map<string, GroupedClaims>();
  for (const row of items) {
    const key = row.payerId || `name:${row.payerName}`;
    const group = map.get(key) || {
      key,
      name: row.payerName,
      rows: [],
      total: 0,
      pendingRows: [],
      pendingTotal: 0,
      unpaidApprovedRows: [],
      unpaidApprovedTotal: 0,
      months: [],
    };
    group.rows.push(row);
    group.total = round2(group.total + row.amount);
    if (row.status === 'pending') {
      group.pendingRows.push(row);
      group.pendingTotal = round2(group.pendingTotal + row.amount);
    }
    if (row.status === 'approved' && !isReimbursementMovedToLedger(row)) {
      group.unpaidApprovedRows.push(row);
      group.unpaidApprovedTotal = round2(group.unpaidApprovedTotal + row.amount);
    }
    map.set(key, group);
  }
  return [...map.values()]
    .map((g) => {
      const sortedRows = g.rows
        .slice()
        .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
      return {
        ...g,
        rows: sortedRows,
        pendingRows: sortedRows.filter((row) => row.status === 'pending'),
        unpaidApprovedRows: sortedRows.filter(
          (row) => row.status === 'approved' && !isReimbursementMovedToLedger(row),
        ),
        months: buildMonthlyClaimSummaries(sortedRows),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'th'));
}

export default function ReimbursementsPage() {
  const { user } = useAuth();
  const [rows, setRows] = useState<FaReimbursement[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<FaLedgerEntry[]>([]);
  const [payers, setPayers] = useState<FaReimbPayer[]>([]);
  const [allCategories, setAllCategories] = useState<FaCategory[]>([]);
  const [listTab, setListTab] = useState<'unpaid' | 'repaid'>('unpaid');
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);
  const [selectedMonthFilter, setSelectedMonthFilter] = useState<string>('all');
  const [printConfig, setPrintConfig] = useState<{
    status: ReimbursementPrintStatusFilter;
    payerKey: string;
    monthKey?: string;
  } | null>(null);
  const claimsSectionRef = useRef<HTMLDivElement | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [payerOpen, setPayerOpen] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const [batchApproveTarget, setBatchApproveTarget] = useState<BatchApproveTarget | null>(null);
  const [batchModalCategories, setBatchModalCategories] = useState<Record<string, string>>({});
  const [batchModalDefaultCat, setBatchModalDefaultCat] = useState('');
  const [pendingCategoryById, setPendingCategoryById] = useState<Record<string, string>>({});
  const [groupBatchCategoryByKey, setGroupBatchCategoryByKey] = useState<Record<string, string>>({});
  const [approveBusy, setApproveBusy] = useState(false);
  const [rowBusyIds, setRowBusyIds] = useState<Record<string, boolean>>({});
  const [repayTarget, setRepayTarget] = useState<RepayTarget | null>(null);
  const [repayDate, setRepayDate] = useState<string>(() => today());
  const [selected, setSelected] = useState<FaReimbursement | null>(null);
  const [receiptViewer, setReceiptViewer] = useState<{
    title: string;
    receipts: ReimbursementReceipt[];
  } | null>(null);
  const [categoryId, setCategoryId] = useState('');
  const [proofBusy, setProofBusy] = useState(false);
  const [copiedPayerId, setCopiedPayerId] = useState<string | null>(null);
  const [showInactivePayers, setShowInactivePayers] = useState(false);
  const copyResetTimerRef = useRef<number | null>(null);

  const [date, setDate] = useState(today());
  const [payerId, setPayerId] = useState('');
  const [items, setItems] = useState<LineItem[]>([{ description: '', quantity: 1, amount: '' }]);
  const [newPayerName, setNewPayerName] = useState('');

  const reload = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    setError('');
    try {
      const [r, c, p, led] = await Promise.all([
        listReimbursements(),
        listCategories({ includeArchived: true }),
        listPayers({ includeInactive: true }),
        listLedgerEntries().catch(() => [] as FaLedgerEntry[]),
      ]);
      const syncRes = await syncAccruedPayerReimbursements({
        reimbursements: r,
        categories: c,
        payers: p,
      }).catch(() => null);
      setRows(syncRes && syncRes.syncedCount > 0 ? syncRes.updatedReimbursements : r);
      setLedgerEntries(
        syncRes && syncRes.createdLedgerEntries.length > 0
          ? [...led, ...syncRes.createdLedgerEntries]
          : led,
      );
      setAllCategories(c);
      setPayers(p);
      setPayerId((prev) => prev || p.find((x) => !x.inactive)?.id || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'โหลดไม่สำเร็จ');
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const categories = useMemo(
    () => allCategories.filter((x) => !x.archived && (x.kind === 'expense' || x.kind === 'both')),
    [allCategories],
  );
  const categoryMap = useMemo(() => new Map(allCategories.map((c) => [c.id, c])), [allCategories]);
  const ledgerCategoryMaps = useMemo(() => {
    const byEntryId = new Map<string, string>();
    const byReimbId = new Map<string, string>();
    for (const entry of ledgerEntries) {
      const catId = entry.categoryId?.trim() || '';
      if (!catId || catId === DEFAULT_REIMBURSE_CATEGORY_ID) continue;
      byEntryId.set(entry.id, catId);
      if (entry.source === 'reimbursement' && entry.sourceId) {
        byReimbId.set(entry.sourceId, catId);
      }
    }
    return { byEntryId, byReimbId };
  }, [ledgerEntries]);

  const resolvePendingRowCategoryId = useCallback(
    (row: FaReimbursement): string => {
      if (row.id in pendingCategoryById) {
        return pendingCategoryById[row.id];
      }
      const fromApproved = row.approvedCategoryId?.trim() || '';
      if (fromApproved && fromApproved !== DEFAULT_REIMBURSE_CATEGORY_ID) {
        return fromApproved;
      }
      const fromLedger =
        (row.ledgerEntryId ? ledgerCategoryMaps.byEntryId.get(row.ledgerEntryId) : undefined) ||
        ledgerCategoryMaps.byReimbId.get(row.id) ||
        '';
      if (fromLedger) {
        return fromLedger;
      }
      return fromApproved;
    },
    [pendingCategoryById, ledgerCategoryMaps],
  );

  const resolvePrintableCategoryName = useCallback(
    (row: FaReimbursement): string => {
      const catId =
        row.status === 'pending'
          ? resolvePendingRowCategoryId(row)
          : row.approvedCategoryId?.trim() ||
            (row.ledgerEntryId ? ledgerCategoryMaps.byEntryId.get(row.ledgerEntryId) : undefined) ||
            ledgerCategoryMaps.byReimbId.get(row.id) ||
            '';
      if (!catId || catId === DEFAULT_REIMBURSE_CATEGORY_ID) return '—';
      return categoryMap.get(catId)?.name || catId;
    },
    [resolvePendingRowCategoryId, categoryMap, ledgerCategoryMaps],
  );
  const activePayers = useMemo(
    () => payers.filter((p) => !p.inactive).sort((a, b) => a.name.localeCompare(b.name, 'th')),
    [payers],
  );
  const inactivePayers = useMemo(
    () => payers.filter((p) => p.inactive).sort((a, b) => a.name.localeCompare(b.name, 'th')),
    [payers],
  );
  const activePayerById = useMemo(
    () => new Map(activePayers.map((p) => [p.id, p])),
    [activePayers],
  );
  const activePayerByName = useMemo(
    () => new Map(activePayers.map((p) => [p.name.trim(), p])),
    [activePayers],
  );
  const summaries = useMemo(() => buildPayerSummaries(rows), [rows]);
  const unpaidRows = useMemo(
    () => rows.filter((row) => row.status !== 'rejected' && !isReimbursementMovedToLedger(row)),
    [rows],
  );
  const repaidRows = useMemo(
    () => rows.filter((row) => row.status !== 'rejected' && isReimbursementMovedToLedger(row)),
    [rows],
  );
  const unpaidGroups = useMemo(() => groupClaimsByPayer(unpaidRows), [unpaidRows]);
  const repaidGroups = useMemo(() => groupClaimsByPayer(repaidRows), [repaidRows]);
  const visibleGroups = listTab === 'unpaid' ? unpaidGroups : repaidGroups;
  const selectedGroup = useMemo(
    () => visibleGroups.find((g) => g.key === selectedGroupKey) || null,
    [visibleGroups, selectedGroupKey],
  );
  const activeMonthSummary = useMemo(() => {
    if (!selectedGroup || selectedMonthFilter === 'all') return null;
    return selectedGroup.months.find((m) => m.monthKey === selectedMonthFilter) || null;
  }, [selectedGroup, selectedMonthFilter]);
  const effectiveMonthFilter = activeMonthSummary ? activeMonthSummary.monthKey : 'all';
  const activeGroupScope = useMemo(() => {
    if (!selectedGroup) return null;
    if (!activeMonthSummary) return selectedGroup;
    return {
      ...selectedGroup,
      rows: activeMonthSummary.rows,
      total: activeMonthSummary.total,
      pendingRows: activeMonthSummary.pendingRows,
      pendingTotal: activeMonthSummary.pendingTotal,
      unpaidApprovedRows: activeMonthSummary.unpaidApprovedRows,
      unpaidApprovedTotal: activeMonthSummary.unpaidApprovedTotal,
    };
  }, [selectedGroup, activeMonthSummary]);
  const resolveGroupPayer = useCallback(
    (group: GroupedClaims): FaReimbPayer | null => {
      if (!group.key.startsWith('name:')) {
        const byId = activePayerById.get(group.key);
        if (byId) return byId;
      }
      return activePayerByName.get(group.name.trim()) ?? null;
    },
    [activePayerById, activePayerByName],
  );
  const idleActivePayers = useMemo(() => {
    const shownIds = new Set<string>();
    for (const g of visibleGroups) {
      const matched = resolveGroupPayer(g);
      if (matched) shownIds.add(matched.id);
    }
    return activePayers.filter((p) => !shownIds.has(p.id));
  }, [activePayers, visibleGroups, resolveGroupPayer]);
  useEffect(() => {
    return () => {
      if (copyResetTimerRef.current !== null) {
        window.clearTimeout(copyResetTimerRef.current);
      }
    };
  }, []);
  const jumpToPayer = (targetPayerId: string | null | undefined, targetPayerName: string) => {
    const key = targetPayerId || `name:${targetPayerName}`;
    if (unpaidGroups.some((g) => g.key === key)) {
      setListTab('unpaid');
    } else if (repaidGroups.some((g) => g.key === key)) {
      setListTab('repaid');
    }
    setSelectedGroupKey(key);
    setSelectedMonthFilter('all');
    claimsSectionRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };
  const itemsTotal = useMemo(
    () => items.reduce((s, item) => s + (typeof item.amount === 'number' ? item.amount : 0), 0),
    [items],
  );

  const selectedPayer = activePayers.find((p) => p.id === payerId) || null;

  const openCreate = () => {
    setDate(today());
    setItems([{ description: '', quantity: 1, amount: '' }]);
    setCreateOpen(true);
  };

  const submitCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedPayer) {
      setError('กรุณาเลือกหรือเพิ่มผู้สำรองจ่าย');
      return;
    }
    try {
      const validItems = items.filter((i) => i.description && i.amount);
      await saveReimbursementBatch({
        date,
        payerName: selectedPayer.name,
        payerId: selectedPayer.id,
        items: items.map((item) => ({
          description: item.description,
          quantity: Number(item.quantity) > 0 ? Number(item.quantity) : 1,
          amount: Number(item.amount) || 0,
        })),
      });
      void recordAuditLog({
        module: 'reimbursements',
        operation: 'create',
        entityLabel: `สำรองจ่ายโดย ${selectedPayer.name} (${date})`,
        actor: user,
        changes: diffFields([
          { label: 'จำนวนรายการ', before: null, after: validItems.length },
          { label: 'ยอดรวม (บาท)', before: null, after: itemsTotal },
        ]),
      });
      setCreateOpen(false);
      setMessage(`บันทึก ${validItems.length} รายการแล้ว · รวม ${formatMoney(itemsTotal)} บาท`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  };

  const submitPayer = async (e: FormEvent) => {
    e.preventDefault();
    if (!newPayerName.trim()) return;
    try {
      const created = await savePayer({ name: newPayerName });
      void recordAuditLog({
        module: 'reimbursements',
        operation: 'create',
        entityLabel: `ผู้สำรองจ่าย ${created.name}`,
        entityId: created.id,
        actor: user,
        changes: [{ field: 'ชื่อผู้สำรองจ่าย', before: '—', after: created.name }],
      });
      setNewPayerName('');
      setPayerOpen(false);
      setMessage(`เพิ่มผู้สำรองจ่าย "${created.name}" แล้ว`);
      await reload();
      setPayerId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เพิ่มชื่อไม่สำเร็จ');
    }
  };

  const copyLink = async (payer: FaReimbPayer) => {
    const url = payerClaimUrl(payer.shareToken);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedPayerId(payer.id);
      if (copyResetTimerRef.current !== null) {
        window.clearTimeout(copyResetTimerRef.current);
      }
      copyResetTimerRef.current = window.setTimeout(() => {
        setCopiedPayerId((cur) => (cur === payer.id ? null : cur));
      }, 2200);
      setMessage(`คัดลอกลิงก์ของ ${payer.name} แล้ว`);
    } catch {
      setMessage(url);
    }
  };

  const togglePayerActive = async (payer: FaReimbPayer, nextInactive: boolean) => {
    if (nextInactive) {
      const ok = window.confirm(
        `ปิดใช้งานลิงก์กรอกเบิกเองของ "${payer.name}" หรือไม่?\n(สามารถกดเปิดใช้งานใหม่ได้ภายหลัง)`,
      );
      if (!ok) return;
    }
    setError('');
    try {
      await setPayerInactive(payer.id, nextInactive);
      void recordAuditLog({
        module: 'reimbursements',
        operation: 'update',
        entityLabel: `ผู้สำรองจ่าย ${payer.name}`,
        entityId: payer.id,
        actor: user,
        changes: [
          {
            field: 'สถานะ',
            before: nextInactive ? 'ใช้งานปกติ' : 'ปิดใช้งาน',
            after: nextInactive ? 'ปิดใช้งาน' : 'ใช้งานปกติ',
          },
        ],
      });
      setMessage(
        nextInactive
          ? `ปิดใช้งานลิงก์ของ "${payer.name}" แล้ว`
          : `เปิดใช้งานลิงก์ของ "${payer.name}" อีกครั้งแล้ว`,
      );
      await reload({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'อัปเดตสถานะผู้สำรองจ่ายไม่สำเร็จ');
    }
  };

  const approvedByName = user?.username || user?.displayName || 'admin';

  const setPendingRowCategory = (row: FaReimbursement, nextCatId: string) => {
    setPendingCategoryById((prev) => ({
      ...prev,
      [row.id]: nextCatId,
    }));
    if (nextCatId && row.ledgerEntryId) {
      setRows((prev) =>
        prev.map((item) =>
          item.id === row.id ? { ...item, approvedCategoryId: nextCatId } : item,
        ),
      );
      setLedgerEntries((prev) =>
        prev.map((entry) =>
          entry.id === row.ledgerEntryId ? { ...entry, categoryId: nextCatId } : entry,
        ),
      );
      void updateReimbursementCategory({
        id: row.id,
        categoryId: nextCatId,
        ledgerEntryId: row.ledgerEntryId,
      }).catch(() => undefined);
    }
  };

  const applyGroupBatchCategory = (group: GroupedClaims, nextCatId: string) => {
    setGroupBatchCategoryByKey((prev) => {
      const next = { ...prev };
      if (nextCatId) next[group.key] = nextCatId;
      else delete next[group.key];
      return next;
    });
    if (!nextCatId) return;
    setPendingCategoryById((prev) => {
      const next = { ...prev };
      for (const row of group.pendingRows) {
        next[row.id] = nextCatId;
      }
      return next;
    });
    const linkedPending = group.pendingRows.filter((row) => Boolean(row.ledgerEntryId));
    if (linkedPending.length > 0) {
      const linkedIds = new Set(linkedPending.map((r) => r.id));
      const linkedLedgerIds = new Set(
        linkedPending.map((r) => r.ledgerEntryId).filter((id): id is string => Boolean(id)),
      );
      setRows((prev) =>
        prev.map((item) =>
          linkedIds.has(item.id) ? { ...item, approvedCategoryId: nextCatId } : item,
        ),
      );
      setLedgerEntries((prev) =>
        prev.map((entry) =>
          linkedLedgerIds.has(entry.id) ? { ...entry, categoryId: nextCatId } : entry,
        ),
      );
      for (const row of linkedPending) {
        void updateReimbursementCategory({
          id: row.id,
          categoryId: nextCatId,
          ledgerEntryId: row.ledgerEntryId,
        }).catch(() => undefined);
      }
    }
  };

  const approveSingleInline = async (row: FaReimbursement, chosenCatId: string) => {
    setRowBusyIds((prev) => ({ ...prev, [row.id]: true }));
    setError('');
    try {
      await approveReimbursement({
        reimbursement: row,
        categoryId: chosenCatId,
        approvedBy: approvedByName,
      });
      setPendingCategoryById((prev) => {
        const next = { ...prev };
        delete next[row.id];
        return next;
      });
      const catName = categoryMap.get(chosenCatId)?.name;
      void recordAuditLog({
        module: 'reimbursements',
        operation: 'update',
        entityLabel: `${row.description} (${row.payerName} · ${row.date})`,
        entityId: row.id,
        actor: user,
        changes: [
          { field: 'สถานะ', before: 'รออนุมัติ', after: 'อนุมัติแล้ว' },
          { field: 'หมวดหมู่', before: '—', after: catName || chosenCatId },
        ],
      });
      const accrued = isAccruedPayerName(row.payerName);
      setMessage(
        accrued
          ? catName
            ? `อนุมัติ "${row.description}" (${catName}) แล้ว — นำรายการรวมในรายรับ-รายจ่ายทันที (รอจ่ายคืนภายหลัง)`
            : 'อนุมัติแล้ว — นำรายการรวมในรายรับ-รายจ่ายทันที (รอจ่ายคืนภายหลัง)'
          : catName
            ? `อนุมัติ "${row.description}" (${catName}) แล้ว — เมื่อบันทึกจ่ายคืน ระบบจะย้ายไปรายรับ-รายจ่ายตามวันที่บันทึก`
            : 'อนุมัติแล้ว — เมื่อแนบสลิปจ่ายคืน ระบบจะย้ายไปรายรับ-รายจ่ายตามวันที่บันทึก',
      );
      await reload({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'อนุมัติไม่สำเร็จ');
    } finally {
      setRowBusyIds((prev) => {
        const next = { ...prev };
        delete next[row.id];
        return next;
      });
    }
  };

  const changeApprovedRowCategory = async (row: FaReimbursement, nextCatId: string) => {
    if (!nextCatId || nextCatId === row.approvedCategoryId) return;
    const prevCatId = row.approvedCategoryId ?? null;
    setRowBusyIds((prev) => ({ ...prev, [row.id]: true }));
    setError('');
    setRows((prev) =>
      prev.map((item) => (item.id === row.id ? { ...item, approvedCategoryId: nextCatId } : item)),
    );
    try {
      await updateReimbursementCategory({
        id: row.id,
        categoryId: nextCatId,
        ledgerEntryId: row.ledgerEntryId,
      });
      const catName = categoryMap.get(nextCatId)?.name || nextCatId;
      const prevCatName = prevCatId ? categoryMap.get(prevCatId)?.name || prevCatId : '—';
      void recordAuditLog({
        module: 'reimbursements',
        operation: 'update',
        entityLabel: `${row.description} (${row.payerName})`,
        entityId: row.id,
        actor: user,
        changes: [{ field: 'หมวดหมู่ที่อนุมัติ', before: prevCatName, after: catName }],
      });
      setMessage(`เปลี่ยนหมวดหมู่ "${row.description}" เป็น ${catName} แล้ว`);
      await reload({ silent: true });
    } catch (err) {
      setRows((prev) =>
        prev.map((item) =>
          item.id === row.id ? { ...item, approvedCategoryId: prevCatId } : item,
        ),
      );
      setError(err instanceof Error ? err.message : 'เปลี่ยนหมวดหมู่ไม่สำเร็จ');
    } finally {
      setRowBusyIds((prev) => {
        const next = { ...prev };
        delete next[row.id];
        return next;
      });
    }
  };

  const openApprove = (row: FaReimbursement) => {
    const inlineCat = resolvePendingRowCategoryId(row);
    if (inlineCat) {
      void approveSingleInline(row, inlineCat);
      return;
    }
    setSelected(row);
    setCategoryId(categories[0]?.id || '');
    setApproveOpen(true);
  };

  const submitApprove = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected || !categoryId) return;
    setApproveBusy(true);
    setError('');
    try {
      await approveReimbursement({
        reimbursement: selected,
        categoryId,
        approvedBy: approvedByName,
      });
      void recordAuditLog({
        module: 'reimbursements',
        operation: 'update',
        entityLabel: `${selected.description} (${selected.payerName} · ${selected.date})`,
        entityId: selected.id,
        actor: user,
        changes: [
          { field: 'สถานะ', before: 'รออนุมัติ', after: 'อนุมัติแล้ว' },
          { field: 'หมวดหมู่', before: '—', after: categoryMap.get(categoryId)?.name || categoryId },
        ],
      });
      const wasAccrued = isAccruedPayerName(selected.payerName);
      setApproveOpen(false);
      setSelected(null);
      setMessage(
        wasAccrued
          ? 'อนุมัติแล้ว — นำรายการรวมในรายรับ-รายจ่ายทันที (รอจ่ายคืนภายหลัง)'
          : 'อนุมัติแล้ว — เมื่อแนบสลิปจ่ายคืน ระบบจะย้ายไปรายรับ-รายจ่ายตามวันที่บันทึก',
      );
      await reload({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'อนุมัติไม่สำเร็จ');
    } finally {
      setApproveBusy(false);
    }
  };

  const openBatchApprove = (group: GroupedClaims) => {
    if (group.pendingRows.length === 0) return;
    const fallbackGroupCat = groupBatchCategoryByKey[group.key] || '';
    const initialMap: Record<string, string> = {};
    for (const row of group.pendingRows) {
      initialMap[row.id] = resolvePendingRowCategoryId(row) || fallbackGroupCat;
    }
    const chosenSet = new Set(Object.values(initialMap).filter(Boolean));
    const allMatchSame =
      chosenSet.size === 1 && Object.values(initialMap).every((val) => Boolean(val));
    setBatchModalCategories(initialMap);
    setBatchModalDefaultCat(allMatchSame ? [...chosenSet][0] : fallbackGroupCat);
    setBatchApproveTarget({
      groupKey: group.key,
      payerName: group.name,
      rows: group.pendingRows,
      total: group.pendingTotal,
    });
  };

  const applyBatchModalDefaultCategory = (nextCatId: string) => {
    setBatchModalDefaultCat(nextCatId);
    if (!batchApproveTarget || !nextCatId) return;
    setBatchModalCategories((prev) => {
      const next = { ...prev };
      for (const row of batchApproveTarget.rows) {
        next[row.id] = nextCatId;
      }
      return next;
    });
  };

  const submitBatchApprove = async (e: FormEvent) => {
    e.preventDefault();
    if (!batchApproveTarget) return;
    const missing = batchApproveTarget.rows.filter((r) => !batchModalCategories[r.id]);
    if (missing.length > 0) {
      setError(`กรุณาเลือกหมวดหมู่ให้ครบอีก ${missing.length} รายการ`);
      return;
    }
    setApproveBusy(true);
    setError('');
    try {
      await approveReimbursementsBatch({
        items: batchApproveTarget.rows.map((r) => ({
          reimbursement: r,
          categoryId: batchModalCategories[r.id],
        })),
        approvedBy: approvedByName,
      });
      void recordAuditLog({
        module: 'reimbursements',
        operation: 'update',
        entityLabel: `อนุมัติกลุ่มของ ${batchApproveTarget.payerName} (${batchApproveTarget.rows.length} รายการ)`,
        actor: user,
        changes: [
          { field: 'สถานะ', before: 'รออนุมัติ', after: 'อนุมัติแล้ว' },
          { field: 'ยอดรวม (บาท)', before: '—', after: formatMoney(batchApproveTarget.total) },
        ],
      });
      const approvedIds = new Set(batchApproveTarget.rows.map((r) => r.id));
      setPendingCategoryById((prev) => {
        const next = { ...prev };
        for (const id of approvedIds) delete next[id];
        return next;
      });
      setGroupBatchCategoryByKey((prev) => {
        const next = { ...prev };
        delete next[batchApproveTarget.groupKey];
        return next;
      });
      setMessage(
        `อนุมัติครบ ${batchApproveTarget.rows.length} รายการของ ${batchApproveTarget.payerName} แล้ว (รวม ${formatMoney(batchApproveTarget.total)} บาท)`,
      );
      setBatchApproveTarget(null);
      await reload({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'อนุมัติทั้งหมดไม่สำเร็จ');
    } finally {
      setApproveBusy(false);
    }
  };

  const openProof = (row: FaReimbursement) => {
    setRepayDate(extractIsoDateFromTimestamp(row.repaidAt) || today());
    setRepayTarget({ mode: 'single', row });
  };

  const openBatchRepay = (payerName: string, batchRows: FaReimbursement[], total: number) => {
    if (batchRows.length === 0) return;
    const existingRepaidDate = extractIsoDateFromTimestamp(batchRows[0].repaidAt);
    setRepayDate(existingRepaidDate || today());
    setRepayTarget({ mode: 'batch', payerName, rows: batchRows, total });
  };

  const isEditingRepaid =
    repayTarget !== null &&
    (repayTarget.mode === 'single'
      ? isReimbursementMovedToLedger(repayTarget.row)
      : repayTarget.rows.every((r) => isReimbursementMovedToLedger(r)));

  const describeRepayState = (row: FaReimbursement): string => {
    if (!isReimbursementMovedToLedger(row)) return 'ยังไม่จ่ายคืน';
    const d = extractIsoDateFromTimestamp(row.repaidAt);
    const datePart = d ? ` · วันที่ ${formatThaiShortDate(d)}` : '';
    if (isCashRepayment(row)) return `จ่ายเงินสดแล้ว${datePart}`;
    if (isTransferWithoutSlipRepayment(row)) return `โอนจ่ายแล้ว${datePart}`;
    return `จ่ายคืนแล้ว (สลิป${datePart})`;
  };

  const resolveChosenRepayDate = () =>
    /^\d{4}-\d{2}-\d{2}$/.test(repayDate.trim()) ? repayDate.trim() : today();

  const onProofFile = async (file: File | null) => {
    if (!repayTarget || !file) return;
    const chosenRepayDate = resolveChosenRepayDate();
    const chosenDateTh = formatThaiShortDate(chosenRepayDate);
    setProofBusy(true);
    setError('');
    try {
      if (repayTarget.mode === 'batch') {
        const url = await uploadReimbProof(file, `repay/batch-${Date.now()}`);
        await markReimbursementsRepaidBatch({
          ids: repayTarget.rows.map((r) => r.id),
          method: 'slip',
          proofUrl: url,
          repaidDate: chosenRepayDate,
        });
        void recordAuditLog({
          module: 'reimbursements',
          operation: 'update',
          entityLabel: `จ่ายคืนกลุ่ม ${repayTarget.payerName} (${repayTarget.rows.length} รายการ)`,
          actor: user,
          changes: [
            {
              field: 'สถานะการจ่ายคืน',
              before: isEditingRepaid ? describeRepayState(repayTarget.rows[0]) : 'ยังไม่จ่ายคืน',
              after: `จ่ายคืนแล้ว (สลิป · วันที่ ${chosenDateTh} · ${formatMoney(repayTarget.total)} บาท)`,
            },
          ],
        });
        setMessage(
          `จ่ายคืนครบ ${repayTarget.rows.length} รายการของ ${repayTarget.payerName} แล้ว (สลิป · ลงบัญชีวันที่ ${chosenDateTh} · รวม ${formatMoney(repayTarget.total)} บาท)`,
        );
      } else {
        const beforeState = describeRepayState(repayTarget.row);
        const url = await uploadReimbProof(file, `repay/${repayTarget.row.id}`);
        await attachRepaymentProof({
          id: repayTarget.row.id,
          proofUrl: url,
          repaidDate: chosenRepayDate,
        });
        void recordAuditLog({
          module: 'reimbursements',
          operation: 'update',
          entityLabel: `${repayTarget.row.description} (${repayTarget.row.payerName})`,
          entityId: repayTarget.row.id,
          actor: user,
          changes: [{ field: 'สถานะการจ่ายคืน', before: beforeState, after: `จ่ายคืนแล้ว (สลิป · วันที่ ${chosenDateTh})` }],
        });
        setMessage(
          repayTarget.row.ledgerEntryId
            ? `จ่ายคืนแล้ว (สลิป) — อัปเดตวันที่ลงบัญชีเป็น ${chosenDateTh} แล้วโดยไม่สร้างรายการซ้ำ`
            : `จ่ายคืนแล้ว (สลิป) — ลงบัญชีวันที่ ${chosenDateTh} เรียบร้อย`,
        );
      }
      setRepayTarget(null);
      await reload({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'อัปโหลดไม่สำเร็จ');
    } finally {
      setProofBusy(false);
    }
  };

  const onCashRepay = async () => {
    if (!repayTarget) return;
    const chosenRepayDate = resolveChosenRepayDate();
    const chosenDateTh = formatThaiShortDate(chosenRepayDate);
    setProofBusy(true);
    setError('');
    try {
      if (repayTarget.mode === 'batch') {
        const beforeState = isEditingRepaid
          ? describeRepayState(repayTarget.rows[0])
          : 'ยังไม่จ่ายคืน';
        await markReimbursementsRepaidBatch({
          ids: repayTarget.rows.map((r) => r.id),
          method: 'cash',
          repaidDate: chosenRepayDate,
        });
        void recordAuditLog({
          module: 'reimbursements',
          operation: 'update',
          entityLabel: `จ่ายคืนกลุ่ม ${repayTarget.payerName} (${repayTarget.rows.length} รายการ)`,
          actor: user,
          changes: [{ field: 'สถานะการจ่ายคืน', before: beforeState, after: `จ่ายคืนแล้ว (เงินสด · วันที่ ${chosenDateTh} · ${formatMoney(repayTarget.total)} บาท)` }],
        });
        setMessage(
          `จ่ายคืนครบ ${repayTarget.rows.length} รายการของ ${repayTarget.payerName} แล้ว (เงินสด · ลงบัญชีวันที่ ${chosenDateTh} · รวม ${formatMoney(repayTarget.total)} บาท)`,
        );
      } else {
        const beforeState = describeRepayState(repayTarget.row);
        await markReimbursementRepaid({
          id: repayTarget.row.id,
          method: 'cash',
          repaidDate: chosenRepayDate,
        });
        void recordAuditLog({
          module: 'reimbursements',
          operation: 'update',
          entityLabel: `${repayTarget.row.description} (${repayTarget.row.payerName})`,
          entityId: repayTarget.row.id,
          actor: user,
          changes: [{ field: 'สถานะการจ่ายคืน', before: beforeState, after: `จ่ายคืนแล้ว (เงินสด · วันที่ ${chosenDateTh})` }],
        });
        setMessage(
          repayTarget.row.ledgerEntryId
            ? `จ่ายคืนแล้ว (เงินสด) — อัปเดตวันที่ลงบัญชีเป็น ${chosenDateTh} แล้วโดยไม่สร้างรายการซ้ำ`
            : `จ่ายคืนแล้ว (เงินสด) — ลงบัญชีวันที่ ${chosenDateTh} เรียบร้อย`,
        );
      }
      setRepayTarget(null);
      await reload({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    } finally {
      setProofBusy(false);
    }
  };

  const onTransferRepay = async () => {
    if (!repayTarget) return;
    const chosenRepayDate = resolveChosenRepayDate();
    const chosenDateTh = formatThaiShortDate(chosenRepayDate);
    setProofBusy(true);
    setError('');
    try {
      if (repayTarget.mode === 'batch') {
        const beforeState = isEditingRepaid
          ? describeRepayState(repayTarget.rows[0])
          : 'ยังไม่จ่ายคืน';
        await markReimbursementsRepaidBatch({
          ids: repayTarget.rows.map((r) => r.id),
          method: 'transfer',
          repaidDate: chosenRepayDate,
        });
        void recordAuditLog({
          module: 'reimbursements',
          operation: 'update',
          entityLabel: `จ่ายคืนกลุ่ม ${repayTarget.payerName} (${repayTarget.rows.length} รายการ)`,
          actor: user,
          changes: [{ field: 'สถานะการจ่ายคืน', before: beforeState, after: `โอนจ่ายแล้ว (วันที่ ${chosenDateTh} · ${formatMoney(repayTarget.total)} บาท)` }],
        });
        setMessage(
          `จ่ายคืนครบ ${repayTarget.rows.length} รายการของ ${repayTarget.payerName} แล้ว (โอนจ่าย · ลงบัญชีวันที่ ${chosenDateTh} · รวม ${formatMoney(repayTarget.total)} บาท)`,
        );
      } else {
        const beforeState = describeRepayState(repayTarget.row);
        await markReimbursementRepaid({
          id: repayTarget.row.id,
          method: 'transfer',
          repaidDate: chosenRepayDate,
        });
        void recordAuditLog({
          module: 'reimbursements',
          operation: 'update',
          entityLabel: `${repayTarget.row.description} (${repayTarget.row.payerName})`,
          entityId: repayTarget.row.id,
          actor: user,
          changes: [{ field: 'สถานะการจ่ายคืน', before: beforeState, after: `โอนจ่ายแล้ว (วันที่ ${chosenDateTh})` }],
        });
        setMessage(
          repayTarget.row.ledgerEntryId
            ? `โอนจ่ายแล้ว — อัปเดตวันที่ลงบัญชีเป็น ${chosenDateTh} แล้วโดยไม่สร้างรายการซ้ำ`
            : `โอนจ่ายแล้ว — ลงบัญชีวันที่ ${chosenDateTh} เรียบร้อย`,
        );
      }
      setRepayTarget(null);
      await reload({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    } finally {
      setProofBusy(false);
    }
  };

  const summaryColumns: Column<(typeof summaries)[number]>[] = [
    {
      key: 'name',
      header: 'ผู้สำรองจ่าย',
      render: (r) => (
        <button
          type="button"
          onClick={() => jumpToPayer(r.payerId, r.payerName)}
          className="cursor-pointer font-medium text-accent hover:underline"
        >
          {r.payerName}
        </button>
      ),
    },
    {
      key: 'total',
      header: 'จ่ายไปแล้ว',
      className: 'text-right tabular-nums',
      render: (r) => formatMoney(r.totalPaid),
    },
    {
      key: 'pending',
      header: 'รอเบิก',
      className: 'text-right tabular-nums',
      render: (r) => formatMoney(r.pendingAmount),
    },
    {
      key: 'approved',
      header: 'อนุมัติแล้ว',
      className: 'text-right tabular-nums',
      render: (r) => formatMoney(r.approvedAmount),
    },
    {
      key: 'repaid',
      header: 'จ่ายคืนแล้ว',
      className: 'text-right tabular-nums',
      render: (r) => formatMoney(r.repaidAmount),
    },
    {
      key: 'unpaid',
      header: 'ยังไม่จ่ายคืน',
      className: 'text-right tabular-nums font-medium',
      render: (r) => formatMoney(r.unpaidApprovedAmount),
    },
  ];

  const columns: Column<FaReimbursement>[] = [
    {
      key: 'date',
      header: 'วันที่',
      className: 'whitespace-nowrap tabular-nums',
      render: (r) => formatThaiShortDate(r.date),
    },
    { key: 'desc', header: 'รายการ', render: (r) => r.description },
    {
      key: 'cat',
      header: 'หมวดหมู่',
      className: 'whitespace-nowrap',
      render: (r) => {
        if (listTab === 'unpaid' && r.status === 'pending') {
          const chosenId = resolvePendingRowCategoryId(r);
          const hasChosenInList = !chosenId || categories.some((c) => c.id === chosenId);
          const fallbackName = chosenId ? categoryMap.get(chosenId)?.name || chosenId : '';
          return (
            <select
              value={chosenId}
              disabled={Boolean(rowBusyIds[r.id]) || approveBusy}
              onChange={(e) => setPendingRowCategory(r, e.target.value)}
              aria-label={`หมวดหมู่ ${r.description}`}
              className={`h-8 max-w-[11rem] rounded border px-2 text-xs transition-colors focus:border-accent focus:bg-white focus:outline-none ${
                chosenId
                  ? 'border-sky-200 bg-sky-50/70 font-medium text-ink'
                  : 'border-border bg-white text-muted hover:border-slate-300'
              }`}
            >
              <option value="">— เลือกหมวดหมู่ —</option>
              {chosenId && !hasChosenInList ? (
                <option value={chosenId}>{fallbackName}</option>
              ) : null}
              <CategorySelectOptions categories={categories} />
            </select>
          );
        }

        if (r.status === 'approved') {
          const currentId = r.approvedCategoryId || '';
          const hasCurrentInList = categories.some((c) => c.id === currentId);
          const fallbackName = currentId
            ? categoryMap.get(currentId)?.name || currentId
            : '';
          return (
            <select
              value={currentId}
              disabled={Boolean(rowBusyIds[r.id]) || approveBusy}
              onChange={(e) => void changeApprovedRowCategory(r, e.target.value)}
              aria-label={`หมวดหมู่ ${r.description}`}
              className="h-8 max-w-[11rem] rounded border border-border bg-white px-2 text-xs text-ink transition-colors hover:border-sky-300 focus:border-accent focus:outline-none"
            >
              {!currentId ? <option value="">— เลือกหมวดหมู่ —</option> : null}
              {currentId && !hasCurrentInList ? (
                <option value={currentId}>{fallbackName}</option>
              ) : null}
              <CategorySelectOptions categories={categories} />
            </select>
          );
        }

        return r.approvedCategoryId ? (
          <span className="text-xs text-muted">
            {categoryMap.get(r.approvedCategoryId)?.name || r.approvedCategoryId}
          </span>
        ) : (
          <span className="text-xs text-muted">—</span>
        );
      },
    },
    {
      key: 'qty',
      header: 'จำนวน',
      className: 'text-right tabular-nums',
      render: (r) => formatMoney(r.quantity),
    },
    {
      key: 'amount',
      header: 'ราคา (บาท)',
      className: 'text-right tabular-nums',
      render: (r) => formatMoney(r.amount),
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
            onClick={() => setReceiptViewer({ title: r.description || 'ใบเสร็จ', receipts })}
            className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800 transition-colors hover:bg-sky-100"
          >
            <Paperclip size={12} aria-hidden />
            <span>ดูใบเสร็จ ({receipts.length})</span>
          </button>
        );
      },
    },
    {
      key: 'status',
      header: 'สถานะเบิก',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'repay',
      header: 'จ่ายคืน',
      render: (r) => {
        if (r.status !== 'approved') {
          return <span className="text-xs text-muted">—</span>;
        }
        if (r.repaidAt || r.repaymentProofUrl) {
          const repaidDateIso = extractIsoDateFromTimestamp(r.repaidAt);
          return (
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {isCashRepayment(r) ? (
                  <span className="text-sm text-accent">จ่ายเงินสดแล้ว</span>
                ) : isTransferWithoutSlipRepayment(r) ? (
                  <span className="text-sm text-accent">โอนจ่ายแล้ว</span>
                ) : (
                  <a
                    className="text-sm text-accent hover:underline"
                    href={r.repaymentProofUrl || undefined}
                    target="_blank"
                    rel="noreferrer"
                  >
                    จ่ายคืนแล้ว (สลิป)
                  </a>
                )}
                <button
                  type="button"
                  aria-label={`แก้ไขการจ่ายคืน ${r.description}`}
                  disabled={proofBusy}
                  onClick={() => openProof(r)}
                  className="cursor-pointer rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-medium text-muted transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
                >
                  แก้ไข
                </button>
              </div>
              {repaidDateIso ? (
                <span className="block text-[11px] tabular-nums text-muted">
                  {isAccruedPayerName(r.payerName) ? 'จ่ายคืน' : 'ลงบัญชี'}{' '}
                  {formatThaiShortDate(repaidDateIso)}
                </span>
              ) : null}
            </div>
          );
        }
        return <span className="text-sm text-destructive">ยังไม่จ่ายคืน</span>;
      },
    },
    ...(listTab === 'unpaid'
      ? [
          {
            key: 'actions',
            header: '',
            render: (r: FaReimbursement) => (
              <div className="flex flex-wrap justify-end gap-2">
                {r.status === 'pending' ? (
                  <>
                    <Button
                      className="min-h-9"
                      disabled={Boolean(rowBusyIds[r.id]) || approveBusy}
                      onClick={() => openApprove(r)}
                    >
                      อนุมัติ
                    </Button>
                    <Button
                      variant="ghost"
                      className="min-h-9"
                      disabled={Boolean(rowBusyIds[r.id]) || approveBusy}
                      onClick={() =>
                        void rejectReimbursement(r.id).then(() => {
                          void recordAuditLog({
                            module: 'reimbursements',
                            operation: 'update',
                            entityLabel: `${r.description} (${r.payerName} · ${r.date})`,
                            entityId: r.id,
                            actor: user,
                            changes: [{ field: 'สถานะ', before: 'รออนุมัติ', after: 'ปฏิเสธ' }],
                          });
                          return reload({ silent: true });
                        })
                      }
                    >
                      ปฏิเสธ
                    </Button>
                  </>
                ) : null}
                {r.status === 'approved' && !isReimbursementMovedToLedger(r) ? (
                  <Button variant="secondary" className="min-h-9" onClick={() => openProof(r)}>
                    บันทึกจ่ายคืน
                  </Button>
                ) : null}
              </div>
            ),
          } satisfies Column<FaReimbursement>,
        ]
      : []),
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 print:max-w-none print:space-y-0">
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">เบิกสำรองจ่าย</h2>
          <p className="mt-1 text-sm text-muted">
            รวมรายการสำรองจ่ายแยกตามชื่อ (ทั้งที่กรอกในหน้านี้และที่ระบุผู้จ่ายจากหน้ารายรับ-รายจ่าย) · จ่ายคืนแล้วไม่สร้างรายการซ้ำ
          </p>
        </div>
        {printConfig === null ? (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() =>
                setPrintConfig({
                  status: listTab,
                  payerKey: selectedGroup?.key || 'all',
                  monthKey:
                    effectiveMonthFilter !== 'all' && isMonthKey(effectiveMonthFilter)
                      ? effectiveMonthFilter
                      : undefined,
                })
              }
            >
              <Printer size={15} aria-hidden />
              <span>พิมพ์รายการสำรองจ่าย</span>
            </Button>
            <Button variant="secondary" onClick={() => setPayerOpen(true)}>
              เพิ่มผู้สำรองจ่าย
            </Button>
            <Button onClick={openCreate}>บันทึกสำรองจ่าย</Button>
          </div>
        ) : null}
      </div>

      {message ? <p className="text-sm text-accent print:hidden">{message}</p> : null}
      {error ? <p className="text-sm text-destructive print:hidden">{error}</p> : null}

      {loading ? (
        <p className="text-sm text-muted print:hidden">กำลังโหลด…</p>
      ) : printConfig !== null ? (
        <PrintableReimbursementsPanel
          key={`${printConfig.status}:${printConfig.payerKey}:${printConfig.monthKey || 'all'}`}
          rows={rows}
          initialStatusFilter={printConfig.status}
          initialPayerKey={printConfig.payerKey}
          initialMonthFilter={printConfig.monthKey}
          resolveCategoryName={resolvePrintableCategoryName}
          printedBy={user?.displayName || user?.username}
          onClose={() => setPrintConfig(null)}
        />
      ) : (
        <>
          <Card className="overflow-hidden p-0">
            <div className="border-b border-border px-4 py-3">
              <h3 className="text-sm font-medium text-ink">สรุปตามผู้สำรองจ่าย</h3>
              <p className="mt-1 text-xs text-muted">ใครจ่ายไปเท่าไร · เบิกแล้วหรือยัง · จ่ายคืนแล้วหรือยัง</p>
            </div>
            <DataTable
              columns={summaryColumns}
              rows={summaries}
              rowKey={(r) => r.payerId || r.payerName}
              emptyText="ยังไม่มีรายการสำรองจ่าย"
            />
          </Card>

          <div ref={claimsSectionRef} className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-semibold text-ink">รายการเบิกแยกตามชื่อ</h3>
                  {activePayers.length > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-white px-2.5 py-0.5 text-xs text-muted">
                      <Link2 size={12} aria-hidden />
                      ลิงก์พร้อมใช้ {activePayers.length} คน
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-xs text-muted">
                  {listTab === 'unpaid'
                    ? 'คลิกการ์ดเพื่อเปิดดูรายการค้างจ่ายคืน · กดคัดลอกลิงก์บนการ์ดเพื่อส่งให้เจ้าตัวกรอกเบิกเอง'
                    : 'คลิกการ์ดเพื่อเปิดดูประวัติที่จ่ายคืนแล้ว · กดคัดลอกลิงก์บนการ์ดเพื่อส่งให้กรอกรอบถัดไปได้ทันที'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="inline-flex rounded-DEFAULT border border-border bg-white p-1"
                  role="tablist"
                  aria-label="สถานะการจ่ายคืน"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={listTab === 'unpaid'}
                    className={`cursor-pointer rounded-sm px-3 py-1.5 text-xs font-medium transition-colors ${
                      listTab === 'unpaid'
                        ? 'bg-ink text-white'
                        : 'text-muted hover:text-ink'
                    }`}
                    onClick={() => {
                      setListTab('unpaid');
                      setSelectedGroupKey(null);
                      setSelectedMonthFilter('all');
                    }}
                  >
                    ยังไม่จ่ายคืน ({unpaidRows.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={listTab === 'repaid'}
                    className={`cursor-pointer rounded-sm px-3 py-1.5 text-xs font-medium transition-colors ${
                      listTab === 'repaid'
                        ? 'bg-ink text-white'
                        : 'text-muted hover:text-ink'
                    }`}
                    onClick={() => {
                      setListTab('repaid');
                      setSelectedGroupKey(null);
                      setSelectedMonthFilter('all');
                    }}
                  >
                    จ่ายคืนแล้ว ({repaidRows.length})
                  </button>
                </div>
              </div>
            </div>

            {visibleGroups.length === 0 ? (
              <Card className="p-4">
                <p className="text-sm text-muted">
                  {listTab === 'unpaid' ? 'ยังไม่มีรายการค้างจ่ายคืน' : 'ยังไม่มีรายการที่จ่ายคืนแล้ว'}
                </p>
              </Card>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {visibleGroups.map((group) => {
                    const isSelected = selectedGroup?.key === group.key;
                    const linkedPayer = resolveGroupPayer(group);
                    const isCopied = Boolean(linkedPayer && copiedPayerId === linkedPayer.id);
                    return (
                      <div
                        key={group.key}
                        className={`flex flex-col overflow-hidden rounded-xl border bg-white transition-all ${
                          isSelected
                            ? 'border-accent shadow-sm ring-1 ring-accent'
                            : 'border-border hover:border-slate-300'
                        }`}
                      >
                        <button
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => {
                            setSelectedGroupKey((prev) => (prev === group.key ? null : group.key));
                            setSelectedMonthFilter('all');
                          }}
                          className={`flex min-h-16 w-full flex-1 cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
                            isSelected ? 'bg-sky-50/50' : 'hover:bg-slate-50/70'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              aria-hidden
                              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-semibold transition-colors ${
                                isSelected
                                  ? 'bg-accent text-white'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {getPayerInitial(group.name)}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="truncate text-sm font-semibold text-ink">
                                  {group.name}
                                </p>
                                {listTab === 'unpaid' && group.pendingRows.length > 0 ? (
                                  <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                                    รออนุมัติ {group.pendingRows.length}
                                  </span>
                                ) : null}
                              </div>
                              <p className="mt-0.5 text-xs text-muted">{group.rows.length} รายการ</p>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="text-sm font-semibold tabular-nums text-ink">
                              {formatMoney(group.total)} บาท
                            </span>
                            {isSelected ? (
                              <ChevronDown size={16} className="text-accent" aria-hidden />
                            ) : (
                              <ChevronRight size={16} className="text-muted" aria-hidden />
                            )}
                          </div>
                        </button>

                        {group.months.length > 0 ? (
                          <div
                            role="group"
                            aria-label={`สรุปรายเดือนของ ${group.name}`}
                            className="flex flex-wrap gap-1.5 border-t border-slate-100 bg-slate-50/40 px-3.5 py-2"
                          >
                            {group.months.map((m) => {
                              const isMonthActive =
                                isSelected && effectiveMonthFilter === m.monthKey;
                              return (
                                <button
                                  key={m.monthKey}
                                  type="button"
                                  aria-pressed={isMonthActive}
                                  onClick={() => {
                                    if (isMonthActive) {
                                      setSelectedMonthFilter('all');
                                    } else {
                                      setSelectedGroupKey(group.key);
                                      setSelectedMonthFilter(m.monthKey);
                                    }
                                  }}
                                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] tabular-nums transition-colors ${
                                    isMonthActive
                                      ? 'border-accent bg-sky-50 font-semibold text-accent'
                                      : 'border-slate-200/90 bg-white text-ink hover:border-sky-300 hover:bg-sky-50/40'
                                  }`}
                                >
                                  <span className="font-medium">{m.shortLabel}</span>
                                  <span className="font-semibold">{formatMoney(m.total)}</span>
                                  <span className="text-muted">({m.rows.length})</span>
                                </button>
                              );
                            })}
                          </div>
                        ) : null}

                        {linkedPayer ? (
                          <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-3.5 py-1.5">
                            <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-[11px] text-muted">
                              <Link2 size={12} aria-hidden className="shrink-0" />
                              <span className="truncate">ลิงก์กรอกเบิกเอง</span>
                            </span>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                aria-label={`คัดลอกลิงก์ของ ${linkedPayer.name}`}
                                onClick={() => void copyLink(linkedPayer)}
                                className={`inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                                  isCopied
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                    : 'border-slate-200 bg-white text-ink hover:border-slate-300 hover:bg-slate-50'
                                }`}
                              >
                                {isCopied ? (
                                  <>
                                    <Check size={12} aria-hidden />
                                    <span>คัดลอกแล้ว</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy size={12} aria-hidden />
                                    <span>คัดลอกลิงก์</span>
                                  </>
                                )}
                              </button>
                              <a
                                href={payerClaimUrl(linkedPayer.shareToken)}
                                target="_blank"
                                rel="noreferrer"
                                aria-label={`เปิดหน้ากรอกเบิกของ ${linkedPayer.name}`}
                                title="เปิดหน้าฟอร์มในแท็บใหม่"
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-muted transition-colors hover:border-slate-200 hover:bg-white hover:text-ink"
                              >
                                <ExternalLink size={13} aria-hidden />
                              </a>
                              <button
                                type="button"
                                aria-label={`ปิดใช้ลิงก์ของ ${linkedPayer.name}`}
                                onClick={() => void togglePayerActive(linkedPayer, true)}
                                className="inline-flex min-h-7 cursor-pointer items-center rounded-md px-1.5 text-[11px] text-muted transition-colors hover:bg-rose-50 hover:text-destructive"
                              >
                                ปิดใช้
                              </button>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>

                {selectedGroup && activeGroupScope ? (
                  <Card key={selectedGroup.key} className="overflow-hidden p-0">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-slate-50 px-4 py-3">
                      <div>
                        <h4 className="text-base font-semibold text-ink">{selectedGroup.name}</h4>
                        <p className="text-xs text-muted">
                          {activeGroupScope.rows.length} รายการ
                          {activeMonthSummary ? ` · เฉพาะ${activeMonthSummary.label}` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2.5">
                        <p className="text-sm tabular-nums text-muted">
                          รวม{' '}
                          <span className="font-semibold text-ink">
                            {formatMoney(activeGroupScope.total)}
                          </span>{' '}
                          บาท
                        </p>
                        {listTab === 'unpaid' && activeGroupScope.pendingRows.length > 0 ? (
                          <>
                            <select
                              value={groupBatchCategoryByKey[selectedGroup.key] || ''}
                              disabled={approveBusy}
                              onChange={(e) =>
                                applyGroupBatchCategory(activeGroupScope, e.target.value)
                              }
                              aria-label={`เลือกหมวดหมู่ทั้งหมดสำหรับ ${selectedGroup.name}`}
                              className="h-10 w-full rounded-DEFAULT border border-border bg-white px-2.5 text-base text-ink transition-colors hover:border-sky-300 focus:border-accent focus:outline-none sm:h-9 sm:w-auto sm:max-w-[14rem] sm:text-xs"
                            >
                              <option value="">เลือกหมวดหมู่รายรับ-รายจ่าย…</option>
                              <CategorySelectOptions categories={categories} />
                            </select>
                            <Button
                              className="min-h-9"
                              disabled={approveBusy}
                              onClick={() => openBatchApprove(activeGroupScope)}
                            >
                              อนุมัติทั้งหมด ({activeGroupScope.pendingRows.length} รายการ ·{' '}
                              {formatMoney(activeGroupScope.pendingTotal)} บาท)
                            </Button>
                          </>
                        ) : null}
                        {listTab === 'unpaid' && activeGroupScope.unpaidApprovedRows.length > 0 ? (
                          <Button
                            className="min-h-9"
                            variant={
                              activeGroupScope.pendingRows.length > 0 ? 'secondary' : 'primary'
                            }
                            onClick={() =>
                              openBatchRepay(
                                selectedGroup.name,
                                activeGroupScope.unpaidApprovedRows,
                                activeGroupScope.unpaidApprovedTotal,
                              )
                            }
                          >
                            บันทึกจ่ายคืนทั้งหมด ({activeGroupScope.unpaidApprovedRows.length}{' '}
                            รายการ · {formatMoney(activeGroupScope.unpaidApprovedTotal)} บาท)
                          </Button>
                        ) : null}
                        {listTab === 'repaid' && activeGroupScope.rows.length > 0 ? (
                          <Button
                            className="min-h-9"
                            variant="secondary"
                            onClick={() =>
                              openBatchRepay(
                                selectedGroup.name,
                                activeGroupScope.rows,
                                activeGroupScope.total,
                              )
                            }
                          >
                            แก้ไขการจ่ายคืนทั้งหมด ({activeGroupScope.rows.length} รายการ ·{' '}
                            {formatMoney(activeGroupScope.total)} บาท)
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          variant="secondary"
                          className="min-h-9"
                          onClick={() =>
                            setPrintConfig({
                              status: listTab,
                              payerKey: selectedGroup.key,
                              monthKey:
                                effectiveMonthFilter !== 'all' &&
                                isMonthKey(effectiveMonthFilter)
                                  ? effectiveMonthFilter
                                  : undefined,
                            })
                          }
                        >
                          <Printer size={14} aria-hidden />
                          <span>พิมพ์รายการของ {selectedGroup.name}</span>
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          className="min-h-9 px-2 text-xs text-muted"
                          onClick={() => {
                            setSelectedGroupKey(null);
                            setSelectedMonthFilter('all');
                          }}
                        >
                          ซ่อนรายการ
                        </Button>
                      </div>
                    </div>

                    {selectedGroup.months.length > 0 ? (
                      <div
                        role="group"
                        aria-label={`สรุปแยกแต่ละเดือนของ ${selectedGroup.name}`}
                        className="flex flex-wrap gap-2 border-b border-border bg-white px-4 py-3"
                      >
                        <button
                          type="button"
                          aria-pressed={effectiveMonthFilter === 'all'}
                          onClick={() => setSelectedMonthFilter('all')}
                          className={`flex cursor-pointer flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors ${
                            effectiveMonthFilter === 'all'
                              ? 'border-accent bg-sky-50/70 text-ink ring-1 ring-accent/30'
                              : 'border-border bg-slate-50/60 text-muted hover:border-slate-300 hover:bg-slate-50 hover:text-ink'
                          }`}
                        >
                          <span className="text-xs font-semibold text-ink">ทุกเดือน</span>
                          <span className="mt-0.5 text-xs tabular-nums text-muted">
                            {selectedGroup.rows.length} รายการ ·{' '}
                            <strong className="font-semibold text-ink">
                              {formatMoney(selectedGroup.total)}
                            </strong>{' '}
                            บาท
                          </span>
                        </button>
                        {selectedGroup.months.map((m) => {
                          const isActive = effectiveMonthFilter === m.monthKey;
                          return (
                            <button
                              key={m.monthKey}
                              type="button"
                              aria-pressed={isActive}
                              onClick={() => setSelectedMonthFilter(m.monthKey)}
                              className={`flex cursor-pointer flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors ${
                                isActive
                                  ? 'border-accent bg-sky-50/70 text-ink ring-1 ring-accent/30'
                                  : 'border-border bg-white text-muted hover:border-sky-300 hover:bg-sky-50/30 hover:text-ink'
                              }`}
                            >
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-semibold text-ink">{m.label}</span>
                                {listTab === 'unpaid' && m.pendingRows.length > 0 ? (
                                  <span className="rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                                    รออนุมัติ {m.pendingRows.length}
                                  </span>
                                ) : null}
                              </div>
                              <span className="mt-0.5 text-xs tabular-nums text-muted">
                                {m.rows.length} รายการ ·{' '}
                                <strong className="font-semibold text-ink">
                                  {formatMoney(m.total)}
                                </strong>{' '}
                                บาท
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : null}

                    <DataTable
                      columns={columns}
                      rows={activeGroupScope.rows}
                      rowKey={(r) => r.id}
                    />
                  </Card>
                ) : null}
              </>
            )}

            {(idleActivePayers.length > 0 || inactivePayers.length > 0 || activePayers.length === 0) ? (
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Link2 size={14} aria-hidden className="text-muted" />
                    <p className="text-xs font-medium text-ink">
                      {activePayers.length === 0
                        ? 'ยังไม่มีรายชื่อผู้สำรองจ่ายสำหรับส่งลิงก์กรอกเอง'
                        : idleActivePayers.length > 0
                          ? `รายชื่อพร้อมส่งลิงก์กรอกเบิก · ไม่มีรายการในแท็บนี้ (${idleActivePayers.length})`
                          : 'จัดการรายชื่อผู้สำรองจ่าย'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {inactivePayers.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setShowInactivePayers((v) => !v)}
                        className="cursor-pointer rounded-md px-2 py-1 text-xs font-medium text-muted transition-colors hover:bg-white hover:text-ink"
                      >
                        {showInactivePayers
                          ? `ซ่อนรายชื่อที่ปิดใช้ (${inactivePayers.length})`
                          : `รายชื่อที่ปิดใช้ (${inactivePayers.length})`}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setPayerOpen(true)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:border-slate-300 hover:bg-slate-50"
                    >
                      <UserPlus size={12} aria-hidden />
                      <span>เพิ่มชื่อ</span>
                    </button>
                  </div>
                </div>

                {idleActivePayers.length > 0 ? (
                  <div className="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {idleActivePayers.map((p) => {
                      const isCopied = copiedPayerId === p.id;
                      return (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/90 bg-white px-3 py-2"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              aria-hidden
                              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-slate-100 text-xs font-semibold text-slate-600"
                            >
                              {getPayerInitial(p.name)}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-ink">{p.name}</p>
                              <p className="text-[11px] text-muted">
                                {listTab === 'unpaid' ? 'ไม่มีรายการค้าง' : 'ยังไม่มีประวัติจ่ายคืน'}
                              </p>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              aria-label={`คัดลอกลิงก์ของ ${p.name}`}
                              onClick={() => void copyLink(p)}
                              className={`inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                                isCopied
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : 'border-slate-200 bg-slate-50 text-ink hover:border-slate-300 hover:bg-white'
                              }`}
                            >
                              {isCopied ? (
                                <>
                                  <Check size={12} aria-hidden />
                                  <span>คัดลอกแล้ว</span>
                                </>
                              ) : (
                                <>
                                  <Copy size={12} aria-hidden />
                                  <span>คัดลอกลิงก์</span>
                                </>
                              )}
                            </button>
                            <a
                              href={payerClaimUrl(p.shareToken)}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={`เปิดหน้ากรอกเบิกของ ${p.name}`}
                              title="เปิดหน้าฟอร์มในแท็บใหม่"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-slate-100 hover:text-ink"
                            >
                              <ExternalLink size={13} aria-hidden />
                            </a>
                            <button
                              type="button"
                              aria-label={`ปิดใช้ลิงก์ของ ${p.name}`}
                              onClick={() => void togglePayerActive(p, true)}
                              className="inline-flex min-h-7 cursor-pointer items-center rounded-md px-1.5 text-[11px] text-muted transition-colors hover:bg-rose-50 hover:text-destructive"
                            >
                              ปิดใช้
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : null}

                {showInactivePayers && inactivePayers.length > 0 ? (
                  <div className="mt-3 border-t border-slate-200/80 pt-2.5">
                    <p className="mb-2 text-[11px] font-medium text-muted">
                      รายชื่อที่ปิดใช้งานลิงก์ชั่วคราว
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {inactivePayers.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-slate-200 bg-white/70 px-3 py-2"
                        >
                          <span className="truncate text-sm text-muted">{p.name}</span>
                          <button
                            type="button"
                            aria-label={`เปิดใช้ลิงก์ของ ${p.name}`}
                            onClick={() => void togglePayerActive(p, false)}
                            className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:border-accent hover:text-accent"
                          >
                            <RotateCcw size={12} aria-hidden />
                            <span>เปิดใช้</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </>
      )}

      <Modal
        open={payerOpen}
        title="เพิ่มผู้สำรองจ่าย"
        onClose={() => setPayerOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPayerOpen(false)}>
              ยกเลิก
            </Button>
            <Button type="submit" form="payer-form">
              บันทึกชื่อ
            </Button>
          </>
        }
      >
        <form id="payer-form" className="space-y-4" onSubmit={submitPayer}>
          <Field id="payer-name" label="ชื่อผู้สำรองเงินจ่ายก่อน">
            <Input
              id="payer-name"
              value={newPayerName}
              onChange={(e) => setNewPayerName(e.target.value)}
              required
              placeholder="เช่น สมชาย"
            />
          </Field>
        </form>
      </Modal>

      <Modal
        open={createOpen}
        title="บันทึกสำรองจ่าย"
        onClose={() => setCreateOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              ยกเลิก
            </Button>
            <Button type="submit" form="reimb-form">
              บันทึก
            </Button>
          </>
        }
      >
        <form id="reimb-form" className="space-y-4" onSubmit={submitCreate}>
          <Field id="r-date" label="วันที่">
            <Input id="r-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
          <Field id="r-payer" label="ผู้สำรองจ่าย">
            <Select id="r-payer" value={payerId} onChange={(e) => setPayerId(e.target.value)} required>
              <option value="">— เลือกชื่อ —</option>
              {activePayers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-ink">รายการที่จ่าย</p>
              <Button
                type="button"
                variant="secondary"
                className="min-h-9"
                onClick={() => setItems((prev) => [...prev, { description: '', quantity: 1, amount: '' }])}
              >
                + เพิ่มรายการ
              </Button>
            </div>
            {items.map((item, index) => (
              <div key={index} className="space-y-3 rounded-DEFAULT border border-border p-3">
                <Field id={`admin-item-${index}`} label="รายการ">
                  <Input
                    id={`admin-item-${index}`}
                    placeholder="เช่น ค่าน้ำมัน / ค่าวัสดุ"
                    value={item.description}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((row, i) => (i === index ? { ...row, description: e.target.value } : row)),
                      )
                    }
                    required
                  />
                </Field>
                <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                  <Field id={`admin-qty-${index}`} label="จำนวน">
                    <MoneyInput
                      id={`admin-qty-${index}`}
                      placeholder="1"
                      value={item.quantity}
                      onValueChange={(v) =>
                        setItems((prev) =>
                          prev.map((row, i) => (i === index ? { ...row, quantity: v === '' ? '' : v } : row)),
                        )
                      }
                      required
                    />
                  </Field>
                  <Field id={`admin-amount-${index}`} label="ราคา (บาท)">
                    <MoneyInput
                      id={`admin-amount-${index}`}
                      placeholder="0"
                      value={item.amount}
                      onValueChange={(v) =>
                        setItems((prev) => prev.map((row, i) => (i === index ? { ...row, amount: v } : row)))
                      }
                      required
                    />
                  </Field>
                  <Button
                    type="button"
                    variant="ghost"
                    className="min-h-11"
                    disabled={items.length <= 1}
                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))}
                  >
                    ลบ
                  </Button>
                </div>
              </div>
            ))}
            <p className="text-sm text-muted">
              รวมเงินที่จ่าย:{' '}
              <span className="font-semibold tabular-nums text-ink">{formatMoney(itemsTotal)}</span> บาท
            </p>
          </div>
        </form>
      </Modal>

      <Modal
        open={approveOpen}
        title="อนุมัติการเบิกเงิน"
        onClose={() => !approveBusy && setApproveOpen(false)}
        footer={
          <>
            <Button variant="secondary" disabled={approveBusy} onClick={() => setApproveOpen(false)}>
              ยกเลิก
            </Button>
            <Button type="submit" form="approve-form" disabled={approveBusy}>
              {approveBusy ? 'กำลังอนุมัติ…' : 'ยืนยันอนุมัติ'}
            </Button>
          </>
        }
      >
        <form id="approve-form" className="space-y-4" onSubmit={submitApprove}>
          <p className="text-sm text-muted">
            {selected?.payerName} — {selected?.description} ({formatMoney(selected?.amount || 0)} บาท)
          </p>
          <Field id="a-cat" label="หมวดหมู่รายรับ-รายจ่าย">
            <Select id="a-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} required>
              <CategorySelectOptions categories={categories} />
            </Select>
          </Field>
        </form>
      </Modal>

      {(() => {
        const missingCount = batchApproveTarget
          ? batchApproveTarget.rows.filter((r) => !batchModalCategories[r.id]).length
          : 0;
        return (
          <Modal
            open={batchApproveTarget !== null}
            size="lg"
            title="อนุมัติการเบิกเงินทั้งหมด"
            onClose={() => !approveBusy && setBatchApproveTarget(null)}
            footer={
              <>
                <Button
                  variant="secondary"
                  disabled={approveBusy}
                  onClick={() => setBatchApproveTarget(null)}
                >
                  ยกเลิก
                </Button>
                <Button
                  type="submit"
                  form="batch-approve-form"
                  disabled={approveBusy || !batchApproveTarget || missingCount > 0}
                >
                  {approveBusy
                    ? 'กำลังอนุมัติ…'
                    : `ยืนยันอนุมัติทั้งหมด (${batchApproveTarget?.rows.length || 0} รายการ)`}
                </Button>
              </>
            }
          >
            {batchApproveTarget ? (
              <form id="batch-approve-form" className="space-y-4" onSubmit={submitBatchApprove}>
                <div className="space-y-1">
                  <p className="text-sm font-medium text-ink">
                    {batchApproveTarget.payerName} — {batchApproveTarget.rows.length} รายการรออนุมัติ
                    (รวม {formatMoney(batchApproveTarget.total)} บาท)
                  </p>
                  <p className="text-xs text-muted">
                    เลือกหมวดหมู่รายรับ-รายจ่ายเดียวกันให้ทุกรายการ หรือปรับหมวดหมู่แยกรายรายการได้ด้านล่าง
                  </p>
                </div>

                <div className="rounded-DEFAULT border border-border bg-slate-50 p-3">
                  <Field id="batch-approve-default-cat" label="กำหนดหมวดหมู่รายรับ-รายจ่ายให้ทุกรายการ">
                    <Select
                      id="batch-approve-default-cat"
                      value={batchModalDefaultCat}
                      disabled={approveBusy}
                      onChange={(e) => applyBatchModalDefaultCategory(e.target.value)}
                    >
                      <option value="">— เลือกหมวดหมู่เพื่อใช้กับทุกรายการ —</option>
                      <CategorySelectOptions categories={categories} />
                    </Select>
                  </Field>
                </div>

                <div className="max-h-72 overflow-x-auto overflow-y-auto [-webkit-overflow-scrolling:touch] rounded-DEFAULT border border-border">
                  <table className="min-w-full divide-y divide-border text-xs">
                    <thead className="sticky top-0 bg-slate-50 text-muted">
                      <tr>
                        <th className="px-3 py-2 text-left font-medium">วันที่</th>
                        <th className="px-3 py-2 text-left font-medium">รายการ</th>
                        <th className="px-3 py-2 text-right font-medium">ราคา</th>
                        <th className="px-3 py-2 text-left font-medium">หมวดหมู่รายรับ-รายจ่าย</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-white">
                      {batchApproveTarget.rows.map((row) => {
                        const rowCatId = batchModalCategories[row.id] || '';
                        return (
                          <tr key={row.id}>
                            <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted">
                              {formatThaiShortDate(row.date)}
                            </td>
                            <td className="px-3 py-2 text-ink">{row.description}</td>
                            <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums font-medium text-ink">
                              {formatMoney(row.amount)}
                            </td>
                            <td className="px-3 py-2">
                              <select
                                value={rowCatId}
                                disabled={approveBusy}
                                required
                                onChange={(e) => {
                                  const nextVal = e.target.value;
                                  setBatchModalCategories((prev) => ({ ...prev, [row.id]: nextVal }));
                                  setBatchModalDefaultCat('');
                                }}
                                aria-label={`เลือกหมวดหมู่ในหน้าต่างอนุมัติ ${row.description}`}
                                className={`h-10 w-full min-w-[10rem] rounded border px-2 text-base transition-colors focus:border-accent focus:bg-white focus:outline-none sm:h-8 sm:text-xs ${
                                  rowCatId
                                    ? 'border-sky-200 bg-sky-50/70 font-medium text-ink'
                                    : 'border-amber-300 bg-amber-50/60 text-muted'
                                }`}
                              >
                                <option value="">— เลือกหมวดหมู่ —</option>
                                <CategorySelectOptions categories={categories} />
                              </select>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {missingCount > 0 ? (
                  <p className="text-xs font-medium text-amber-800">
                    ยังไม่ได้เลือกหมวดหมู่ {missingCount} รายการ — เลือกด้านบนเพื่อให้ครบทุกรายการหรือเลือกทีละแถว
                  </p>
                ) : null}
              </form>
            ) : null}
          </Modal>
        );
      })()}

      {(() => {
        const isAccruedRepayTarget =
          repayTarget?.mode === 'batch'
            ? isAccruedPayerName(repayTarget.payerName)
            : repayTarget?.mode === 'single'
              ? isAccruedPayerName(repayTarget.row.payerName)
              : false;
        return (
          <Modal
            open={repayTarget !== null}
            title={
              repayTarget?.mode === 'batch'
                ? isEditingRepaid
                  ? 'แก้ไขการจ่ายคืนทั้งหมด'
                  : 'บันทึกการจ่ายคืนทั้งหมด'
                : isEditingRepaid
                  ? 'แก้ไขการจ่ายคืน'
                  : 'บันทึกการจ่ายคืน'
            }
            onClose={() => !proofBusy && setRepayTarget(null)}
            footer={
              <Button variant="secondary" disabled={proofBusy} onClick={() => setRepayTarget(null)}>
                ปิด
              </Button>
            }
          >
            <div className="space-y-4">
              {repayTarget?.mode === 'batch' ? (
                <div className="space-y-1">
                  <p className="text-sm font-medium text-ink">
                    {repayTarget.payerName} — {repayTarget.rows.length} รายการที่อนุมัติแล้ว (รวม{' '}
                    {formatMoney(repayTarget.total)} บาท)
                  </p>
                  <p className="text-xs text-muted">
                    {isAccruedRepayTarget
                      ? 'รายการของพี่กั้งและก้อปปี้จะคงวันที่บันทึกจริงไว้ในบัญชีบริษัท และไม่นำไปหักในรายรับ-รายจ่าย (จ่ายแยกเอง)'
                      : 'กดยืนยันโอนจ่าย (แนบสลิปหรือไม่แนบก็ได้) หรือยืนยันจ่ายเงินสดเพื่อปิดยอดค้างจ่ายคืนทั้งหมดของคนนี้ (รายการที่อยู่ในรายรับ-รายจ่ายแล้วจะไม่ถูกสร้างซ้ำ)'}
                  </p>
                </div>
              ) : repayTarget?.mode === 'single' ? (
                <div className="space-y-1">
                  <p className="text-sm text-muted">
                    {repayTarget.row.payerName} — {repayTarget.row.description} (
                    {formatMoney(repayTarget.row.amount)} บาท)
                  </p>
                  {repayTarget.row.ledgerEntryId ? (
                    <p className="text-xs text-muted">
                      {isAccruedRepayTarget
                        ? 'รายการนี้เชื่อมกับบัญชีบริษัทแล้ว การบันทึกจ่ายคืนจะคงวันที่บันทึกจริงไว้และไม่นำไปหักในรายรับ-รายจ่าย (จ่ายแยกเอง)'
                        : 'รายการนี้เชื่อมกับสมุดบัญชีแล้ว การบันทึกจ่ายคืนจะอัปเดตสถานะและวันที่ลงบัญชีให้ตรงกับวันที่จ่ายคืนโดยไม่สร้างรายการซ้ำ'}
                    </p>
                  ) : null}
                </div>
              ) : null}
              <div className="rounded-lg border border-sky-200 bg-sky-50/50 px-3 py-3">
                <Field
                  id="repay-date"
                  label={
                    isAccruedRepayTarget
                      ? 'วันที่จ่ายคืน (บันทึกประวัติจ่ายคืนแยก)'
                      : 'วันที่โอนจ่ายคืน (วันที่ลงบัญชี)'
                  }
                  hint={
                    isAccruedRepayTarget
                      ? 'รายการของพี่กั้งและก้อปปี้คิดในบัญชีบริษัทตามวันที่บันทึกจริง (ไม่เปลี่ยนวันที่และไม่หักในรายรับ-รายจ่าย)'
                      : 'ระบบจะนำรายการไปลงบัญชีตามวันที่นี้เพื่อให้ตรงกับสเตตเม้นธนาคาร (แก้ย้อนหลังได้)'
                  }
                >
              <Input
                id="repay-date"
                type="date"
                value={repayDate}
                disabled={proofBusy}
                onChange={(e) => setRepayDate(e.target.value)}
                required
              />
            </Field>
          </div>
          <div className="rounded-lg border border-border px-3 py-3 space-y-3">
            <div className="space-y-1">
              <p className="text-sm font-medium text-ink">โอนจ่าย</p>
              <p className="text-xs text-muted">
                กดยืนยันโอนจ่ายได้ทันทีโดยไม่ต้องแนบสลิป หรือเลือกไฟล์สลิปด้านล่าง (ไม่บังคับ)
              </p>
            </div>
            <Button disabled={proofBusy} onClick={() => void onTransferRepay()}>
              {repayTarget?.mode === 'batch' ? 'ยืนยันโอนจ่ายทั้งหมด' : 'ยืนยันโอนจ่าย'}
            </Button>
            <div className="border-t border-border pt-3">
              <Field id="proof-file" label="ไฟล์สลิปหรือหลักฐาน" hint="ไม่บังคับ — เลือกไฟล์หากต้องการแนบสลิป">
                <Input
                  id="proof-file"
                  type="file"
                  accept="image/*,.pdf"
                  disabled={proofBusy}
                  onChange={(e) => void onProofFile(e.target.files?.[0] || null)}
                />
              </Field>
            </div>
          </div>
          <div className="rounded-lg border border-border px-3 py-3 space-y-3">
            <p className="text-sm font-medium text-ink">จ่ายเงินสด</p>
            <p className="text-xs text-muted">ไม่ต้องแนบสลิป — กดยืนยันเมื่อจ่ายเป็นเงินสดแล้ว</p>
            <Button variant="secondary" disabled={proofBusy} onClick={() => void onCashRepay()}>
              {repayTarget?.mode === 'batch' ? 'ยืนยันจ่ายเงินสดทั้งหมด' : 'ยืนยันจ่ายเงินสด'}
            </Button>
          </div>
          {proofBusy ? <p className="text-sm text-muted">กำลังบันทึก…</p> : null}
        </div>
      </Modal>
        );
      })()}

      <ReceiptGalleryModal
        open={receiptViewer !== null}
        title={receiptViewer?.title || 'ใบเสร็จ'}
        receipts={receiptViewer?.receipts || []}
        onClose={() => setReceiptViewer(null)}
      />
    </div>
  );
}
