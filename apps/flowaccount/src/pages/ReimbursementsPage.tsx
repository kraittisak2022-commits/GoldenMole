import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Paperclip } from 'lucide-react';
import { listCategories } from '../data/categories';
import { listPayers, payerClaimUrl, savePayer, setPayerInactive } from '../data/payers';
import { uploadReimbProof } from '../data/reimbProof';
import {
  approveReimbursement,
  approveReimbursementsBatch,
  attachRepaymentProof,
  buildPayerSummaries,
  isCashRepayment,
  isReimbursementMovedToLedger,
  listReimbursements,
  markReimbursementRepaid,
  markReimbursementsRepaidBatch,
  rejectReimbursement,
  saveReimbursementBatch,
  updateReimbursementCategory,
} from '../data/reimbursements';
import { formatThaiShortDate } from '../lib/ledgerMonth';
import {
  parseReceiptAttachments,
  type ReimbursementReceipt,
} from '../lib/reimbursementReceipts';
import type { FaCategory, FaReimbPayer, FaReimbursement } from '../types';
import { formatMoney } from '../types';
import { useAuth } from '../auth/AuthProvider';
import ReceiptGalleryModal from '../components/ReceiptGalleryModal';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import DataTable, { Column } from '../components/ui/DataTable';
import Field from '../components/ui/Field';
import Input from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import MoneyInput from '../components/ui/MoneyInput';
import Select from '../components/ui/Select';
import StatusBadge from '../components/ui/StatusBadge';

const today = () => new Date().toISOString().slice(0, 10);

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

type GroupedClaims = {
  key: string;
  name: string;
  rows: FaReimbursement[];
  total: number;
  pendingRows: FaReimbursement[];
  pendingTotal: number;
  unpaidApprovedRows: FaReimbursement[];
  unpaidApprovedTotal: number;
};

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
    };
    group.rows.push(row);
    group.total += row.amount;
    if (row.status === 'pending') {
      group.pendingRows.push(row);
      group.pendingTotal += row.amount;
    }
    if (row.status === 'approved' && !isReimbursementMovedToLedger(row)) {
      group.unpaidApprovedRows.push(row);
      group.unpaidApprovedTotal += row.amount;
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
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'th'));
}

export default function ReimbursementsPage() {
  const { user } = useAuth();
  const [rows, setRows] = useState<FaReimbursement[]>([]);
  const [payers, setPayers] = useState<FaReimbPayer[]>([]);
  const [allCategories, setAllCategories] = useState<FaCategory[]>([]);
  const [listTab, setListTab] = useState<'unpaid' | 'repaid'>('unpaid');
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);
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
  const [selected, setSelected] = useState<FaReimbursement | null>(null);
  const [receiptViewer, setReceiptViewer] = useState<{
    title: string;
    receipts: ReimbursementReceipt[];
  } | null>(null);
  const [categoryId, setCategoryId] = useState('');
  const [proofBusy, setProofBusy] = useState(false);

  const [date, setDate] = useState(today());
  const [payerId, setPayerId] = useState('');
  const [items, setItems] = useState<LineItem[]>([{ description: '', quantity: 1, amount: '' }]);
  const [newPayerName, setNewPayerName] = useState('');

  const reload = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    setError('');
    try {
      const [r, c, p] = await Promise.all([
        listReimbursements(),
        listCategories({ includeArchived: true }),
        listPayers({ includeInactive: true }),
      ]);
      setRows(r);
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
  const activePayers = useMemo(() => payers.filter((p) => !p.inactive), [payers]);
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
  const jumpToPayer = (targetPayerId: string | null | undefined, targetPayerName: string) => {
    const key = targetPayerId || `name:${targetPayerName}`;
    if (unpaidGroups.some((g) => g.key === key)) {
      setListTab('unpaid');
    } else if (repaidGroups.some((g) => g.key === key)) {
      setListTab('repaid');
    }
    setSelectedGroupKey(key);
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
      setCreateOpen(false);
      setMessage(`บันทึก ${items.filter((i) => i.description && i.amount).length} รายการแล้ว · รวม ${formatMoney(itemsTotal)} บาท`);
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
      setMessage(`คัดลอกลิงก์ของ ${payer.name} แล้ว`);
    } catch {
      setMessage(url);
    }
  };

  const approvedByName = user?.username || user?.displayName || 'admin';

  const setPendingRowCategory = (rowId: string, nextCatId: string) => {
    setPendingCategoryById((prev) => {
      const next = { ...prev };
      if (nextCatId) next[rowId] = nextCatId;
      else delete next[rowId];
      return next;
    });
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
      setMessage(
        catName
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
    const inlineCat = pendingCategoryById[row.id];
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
      setApproveOpen(false);
      setSelected(null);
      setMessage('อนุมัติแล้ว — เมื่อแนบสลิปจ่ายคืน ระบบจะย้ายไปรายรับ-รายจ่ายตามวันที่บันทึก');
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
      initialMap[row.id] = pendingCategoryById[row.id] || fallbackGroupCat;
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
    setRepayTarget({ mode: 'single', row });
  };

  const openBatchRepay = (payerName: string, batchRows: FaReimbursement[], total: number) => {
    if (batchRows.length === 0) return;
    setRepayTarget({ mode: 'batch', payerName, rows: batchRows, total });
  };

  const onProofFile = async (file: File | null) => {
    if (!repayTarget || !file) return;
    setProofBusy(true);
    setError('');
    try {
      if (repayTarget.mode === 'batch') {
        const url = await uploadReimbProof(file, `repay/batch-${Date.now()}`);
        await markReimbursementsRepaidBatch({
          ids: repayTarget.rows.map((r) => r.id),
          method: 'slip',
          proofUrl: url,
        });
        setMessage(
          `จ่ายคืนครบ ${repayTarget.rows.length} รายการของ ${repayTarget.payerName} แล้ว (สลิป · รวม ${formatMoney(repayTarget.total)} บาท)`,
        );
      } else {
        const url = await uploadReimbProof(file, `repay/${repayTarget.row.id}`);
        await attachRepaymentProof({ id: repayTarget.row.id, proofUrl: url });
        setMessage(
          repayTarget.row.ledgerEntryId
            ? 'จ่ายคืนแล้ว (สลิป) — อัปเดตสถานะแล้วโดยไม่สร้างรายการซ้ำในรายรับ-รายจ่าย'
            : 'จ่ายคืนแล้ว (สลิป) — ย้ายไปรายรับ-รายจ่ายตามวันที่บันทึก',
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
    setProofBusy(true);
    setError('');
    try {
      if (repayTarget.mode === 'batch') {
        await markReimbursementsRepaidBatch({
          ids: repayTarget.rows.map((r) => r.id),
          method: 'cash',
        });
        setMessage(
          `จ่ายคืนครบ ${repayTarget.rows.length} รายการของ ${repayTarget.payerName} แล้ว (เงินสด · รวม ${formatMoney(repayTarget.total)} บาท)`,
        );
      } else {
        await markReimbursementRepaid({ id: repayTarget.row.id, method: 'cash' });
        setMessage(
          repayTarget.row.ledgerEntryId
            ? 'จ่ายคืนแล้ว (เงินสด) — อัปเดตสถานะแล้วโดยไม่สร้างรายการซ้ำในรายรับ-รายจ่าย'
            : 'จ่ายคืนแล้ว (เงินสด) — ย้ายไปรายรับ-รายจ่ายตามวันที่บันทึก',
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
          const chosenId = pendingCategoryById[r.id] || '';
          return (
            <select
              value={chosenId}
              disabled={Boolean(rowBusyIds[r.id]) || approveBusy}
              onChange={(e) => setPendingRowCategory(r.id, e.target.value)}
              aria-label={`หมวดหมู่ ${r.description}`}
              className={`h-8 max-w-[11rem] rounded border px-2 text-xs transition-colors focus:border-accent focus:bg-white focus:outline-none ${
                chosenId
                  ? 'border-sky-200 bg-sky-50/70 font-medium text-ink'
                  : 'border-border bg-white text-muted hover:border-sky-300'
              }`}
            >
              <option value="">— เลือกหมวดหมู่ —</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          );
        }

        if (listTab === 'unpaid' && r.status === 'approved' && !isReimbursementMovedToLedger(r)) {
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
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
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
      render: (r) =>
        r.status !== 'approved' ? (
          <span className="text-xs text-muted">—</span>
        ) : r.repaidAt || r.repaymentProofUrl ? (
          isCashRepayment(r) ? (
            <span className="text-sm text-accent">จ่ายเงินสดแล้ว</span>
          ) : (
            <a
              className="text-sm text-accent hover:underline"
              href={r.repaymentProofUrl || undefined}
              target="_blank"
              rel="noreferrer"
            >
              จ่ายคืนแล้ว (สลิป)
            </a>
          )
        ) : (
          <span className="text-sm text-destructive">ยังไม่จ่ายคืน</span>
        ),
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
                      onClick={() => void rejectReimbursement(r.id).then(() => reload({ silent: true }))}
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
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">เบิกสำรองจ่าย</h2>
          <p className="mt-1 text-sm text-muted">
            รวมรายการสำรองจ่ายแยกตามชื่อ (ทั้งที่กรอกในหน้านี้และที่ระบุผู้จ่ายจากหน้ารายรับ-รายจ่าย) · จ่ายคืนแล้วไม่สร้างรายการซ้ำ
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setPayerOpen(true)}>
            เพิ่มผู้สำรองจ่าย
          </Button>
          <Button onClick={openCreate}>บันทึกสำรองจ่าย</Button>
        </div>
      </div>

      {message ? <p className="text-sm text-accent">{message}</p> : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      {loading ? (
        <p className="text-sm text-muted">กำลังโหลด…</p>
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

          <Card className="p-4">
            <h3 className="text-sm font-medium text-ink">ลิงก์ให้ผู้สำรองจ่ายกรอกเอง</h3>
            <ul className="mt-3 space-y-2">
              {activePayers.length === 0 ? (
                <li className="text-sm text-muted">ยังไม่มีรายชื่อ — กดเพิ่มผู้สำรองจ่ายก่อน</li>
              ) : (
                activePayers.map((p) => (
                  <li
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-DEFAULT border border-border px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink">{p.name}</p>
                      <p className="truncate text-xs text-muted">{payerClaimUrl(p.shareToken)}</p>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="secondary" className="min-h-9" onClick={() => void copyLink(p)}>
                        คัดลอกลิงก์
                      </Button>
                      <Button
                        variant="ghost"
                        className="min-h-9 text-destructive"
                        onClick={() => void setPayerInactive(p.id).then(() => reload())}
                      >
                        ปิดใช้
                      </Button>
                    </div>
                  </li>
                ))
              )}
            </ul>
          </Card>

          <div ref={claimsSectionRef} className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 className="text-sm font-medium text-ink">รายการเบิกแยกตามชื่อ</h3>
                <p className="mt-1 text-xs text-muted">
                  {listTab === 'unpaid'
                    ? 'คลิกที่ชื่อผู้สำรองจ่ายเพื่อเปิดดูรายการค้างจ่ายคืน · อนุมัติและจ่ายคืนรายรายการหรือทั้งหมดได้'
                    : 'คลิกที่ชื่อผู้สำรองจ่ายเพื่อเปิดดูประวัติรายการที่จ่ายคืนเรียบร้อยแล้ว'}
                </p>
              </div>
              <div
                className="inline-flex rounded-DEFAULT border border-border bg-white p-1"
                role="tablist"
                aria-label="สถานะการจ่ายคืน"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={listTab === 'unpaid'}
                  className={`rounded-sm px-3 py-1.5 text-xs font-medium transition-colors ${
                    listTab === 'unpaid'
                      ? 'bg-ink text-white'
                      : 'text-muted hover:text-ink'
                  }`}
                  onClick={() => {
                    setListTab('unpaid');
                    setSelectedGroupKey(null);
                  }}
                >
                  ยังไม่จ่ายคืน ({unpaidRows.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={listTab === 'repaid'}
                  className={`rounded-sm px-3 py-1.5 text-xs font-medium transition-colors ${
                    listTab === 'repaid'
                      ? 'bg-ink text-white'
                      : 'text-muted hover:text-ink'
                  }`}
                  onClick={() => {
                    setListTab('repaid');
                    setSelectedGroupKey(null);
                  }}
                >
                  จ่ายคืนแล้ว ({repaidRows.length})
                </button>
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
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {visibleGroups.map((group) => {
                    const isSelected = selectedGroup?.key === group.key;
                    return (
                      <button
                        key={group.key}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() =>
                          setSelectedGroupKey((prev) => (prev === group.key ? null : group.key))
                        }
                        className={`flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 rounded-DEFAULT border px-4 py-3 text-left transition-colors ${
                          isSelected
                            ? 'border-accent bg-sky-50/70 ring-1 ring-accent'
                            : 'border-border bg-white hover:border-slate-300 hover:bg-slate-50/70'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-sm font-semibold text-ink">{group.name}</p>
                            {listTab === 'unpaid' && group.pendingRows.length > 0 ? (
                              <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                                รออนุมัติ {group.pendingRows.length}
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-0.5 text-xs text-muted">{group.rows.length} รายการ</p>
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
                    );
                  })}
                </div>

                {selectedGroup ? (
                  <Card key={selectedGroup.key} className="overflow-hidden p-0">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-slate-50 px-4 py-3">
                      <div>
                        <h4 className="text-base font-semibold text-ink">{selectedGroup.name}</h4>
                        <p className="text-xs text-muted">{selectedGroup.rows.length} รายการ</p>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2.5">
                        <p className="text-sm tabular-nums text-muted">
                          รวม{' '}
                          <span className="font-semibold text-ink">
                            {formatMoney(selectedGroup.total)}
                          </span>{' '}
                          บาท
                        </p>
                        {listTab === 'unpaid' && selectedGroup.pendingRows.length > 0 ? (
                          <>
                            <select
                              value={groupBatchCategoryByKey[selectedGroup.key] || ''}
                              disabled={approveBusy}
                              onChange={(e) =>
                                applyGroupBatchCategory(selectedGroup, e.target.value)
                              }
                              aria-label={`เลือกหมวดหมู่ทั้งหมดสำหรับ ${selectedGroup.name}`}
                              className="h-9 max-w-[14rem] rounded-DEFAULT border border-border bg-white px-2.5 text-xs text-ink transition-colors hover:border-sky-300 focus:border-accent focus:outline-none"
                            >
                              <option value="">เลือกหมวดหมู่รายรับ-รายจ่าย…</option>
                              {categories.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                            <Button
                              className="min-h-9"
                              disabled={approveBusy}
                              onClick={() => openBatchApprove(selectedGroup)}
                            >
                              อนุมัติทั้งหมด ({selectedGroup.pendingRows.length} รายการ ·{' '}
                              {formatMoney(selectedGroup.pendingTotal)} บาท)
                            </Button>
                          </>
                        ) : null}
                        {listTab === 'unpaid' && selectedGroup.unpaidApprovedRows.length > 0 ? (
                          <Button
                            className="min-h-9"
                            variant={selectedGroup.pendingRows.length > 0 ? 'secondary' : 'primary'}
                            onClick={() =>
                              openBatchRepay(
                                selectedGroup.name,
                                selectedGroup.unpaidApprovedRows,
                                selectedGroup.unpaidApprovedTotal,
                              )
                            }
                          >
                            บันทึกจ่ายคืนทั้งหมด ({selectedGroup.unpaidApprovedRows.length} รายการ ·{' '}
                            {formatMoney(selectedGroup.unpaidApprovedTotal)} บาท)
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          variant="ghost"
                          className="min-h-9 px-2 text-xs text-muted"
                          onClick={() => setSelectedGroupKey(null)}
                        >
                          ซ่อนรายการ
                        </Button>
                      </div>
                    </div>
                    <DataTable columns={columns} rows={selectedGroup.rows} rowKey={(r) => r.id} />
                  </Card>
                ) : (
                  <Card className="p-4 text-center text-sm text-muted">
                    คลิกชื่อด้านบนเพื่อดูรายการเบิกของคนนั้น
                  </Card>
                )}
              </>
            )}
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
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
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
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                <div className="max-h-72 overflow-y-auto rounded-DEFAULT border border-border">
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
                                className={`h-8 w-full min-w-[10rem] rounded border px-2 text-xs transition-colors focus:border-accent focus:bg-white focus:outline-none ${
                                  rowCatId
                                    ? 'border-sky-200 bg-sky-50/70 font-medium text-ink'
                                    : 'border-amber-300 bg-amber-50/60 text-muted'
                                }`}
                              >
                                <option value="">— เลือกหมวดหมู่ —</option>
                                {categories.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name}
                                  </option>
                                ))}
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

      <Modal
        open={repayTarget !== null}
        title={repayTarget?.mode === 'batch' ? 'บันทึกการจ่ายคืนทั้งหมด' : 'บันทึกการจ่ายคืน'}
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
                แนบสลิปรวมใบเดียวหรือยืนยันจ่ายเงินสดเพื่อปิดยอดค้างจ่ายคืนทั้งหมดของคนนี้ (รายการที่อยู่ในรายรับ-รายจ่ายแล้วจะไม่ถูกสร้างซ้ำ)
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
                  รายการนี้เชื่อมกับสมุดรายรับ-รายจ่ายแล้ว การบันทึกจ่ายคืนจะอัปเดตเฉพาะสถานะโดยไม่สร้างรายการซ้ำ
                </p>
              ) : null}
            </div>
          ) : null}
          <div className="rounded-lg border border-border px-3 py-3 space-y-3">
            <p className="text-sm font-medium text-ink">โอน / แนบสลิป</p>
            <Field id="proof-file" label="ไฟล์สลิปหรือหลักฐาน">
              <Input
                id="proof-file"
                type="file"
                accept="image/*,.pdf"
                disabled={proofBusy}
                onChange={(e) => void onProofFile(e.target.files?.[0] || null)}
              />
            </Field>
          </div>
          <div className="rounded-lg border border-border px-3 py-3 space-y-3">
            <p className="text-sm font-medium text-ink">จ่ายเงินสด</p>
            <p className="text-xs text-muted">ไม่ต้องแนบสลิป — กดยืนยันเมื่อจ่ายเป็นเงินสดแล้ว</p>
            <Button disabled={proofBusy} onClick={() => void onCashRepay()}>
              {repayTarget?.mode === 'batch' ? 'ยืนยันจ่ายเงินสดทั้งหมด' : 'ยืนยันจ่ายเงินสด'}
            </Button>
          </div>
          {proofBusy ? <p className="text-sm text-muted">กำลังบันทึก…</p> : null}
        </div>
      </Modal>

      <ReceiptGalleryModal
        open={receiptViewer !== null}
        title={receiptViewer?.title || 'ใบเสร็จ'}
        receipts={receiptViewer?.receipts || []}
        onClose={() => setReceiptViewer(null)}
      />
    </div>
  );
}
