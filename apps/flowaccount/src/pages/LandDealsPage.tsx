import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ExternalLink,
  FolderOpen,
  HardDrive,
  History,
  Landmark,
  LayoutGrid,
  MapPin,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Table2,
} from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import AuditLogModal from '../components/AuditLogModal';
import GoogleDriveStatusModal from '../components/GoogleDriveStatusModal';
import LandDealDetailModal from '../components/LandDealDetailModal';
import LandDealFormModal from '../components/LandDealFormModal';
import LandDealSellModal from '../components/LandDealSellModal';
import LandDealStatusBadge from '../components/LandDealStatusBadge';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import DataTable, { Column } from '../components/ui/DataTable';
import Input from '../components/ui/Input';
import { listGoldenMoleLandItems } from '../data/goldenMoleLand';
import { recordAuditLog } from '../data/auditLogs';
import { formatThaiShortDate } from '../lib/ledgerMonth';
import {
  getGoogleDriveStatus,
  type GoogleDriveConnectionStatus,
} from '../data/landDriveUpload';
import {
  deleteLandDeal,
  listLandDeals,
  saveLandDeal,
  type SaveLandDealInput,
  updateLandDealStatus,
} from '../data/landDeals';
import { diffFields, diffLandDeal } from '../lib/auditLog';
import {
  mergeFlowAccountAndGoldenMoleLandDeals,
  type GoldenMoleLandItem,
  type MergedLandDealRow,
} from '../lib/goldenMoleLand';
import {
  calcLandSaleProfit,
  calcRemainingBalance,
  filterLandDeals,
  formatLandArea,
  getDealDisplayTitle,
  groupByLandProjectZone,
  normalizeMapUrl,
  summarizeLandDeals,
  summarizeLandDealsByProject,
  UNASSIGNED_PROJECT_FILTER,
  UNASSIGNED_PROJECT_ZONE_LABEL,
} from '../lib/landDeals';
import type { FaLandAttachment, FaLandDeal, FaLandSaleInfo, LandDealStatus } from '../types';
import {
  formatMoney,
  LAND_ATTACHMENT_CATEGORY_LABEL,
  LAND_DEAL_STATUS_LABEL,
  LAND_DEAL_STATUS_ORDER,
} from '../types';

type StatusFilter = LandDealStatus | 'sold' | 'all';
type ViewMode = 'table' | 'cards';

function formatChannelBreakdown(cash: number, transfer: number): string {
  const parts: string[] = [];
  if (cash > 0) parts.push(`สด ${formatMoney(cash)}`);
  if (transfer > 0) parts.push(`โอน ${formatMoney(transfer)}`);
  return parts.join(' · ');
}

function summarizeAttachmentsBadge(attachments: FaLandAttachment[]): string {
  if (attachments.length === 0) return '';
  const cats = Array.from(new Set(attachments.map((a) => LAND_ATTACHMENT_CATEGORY_LABEL[a.category])));
  return cats.slice(0, 2).join(', ');
}

export default function LandDealsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [deals, setDeals] = useState<FaLandDeal[]>([]);
  const [gmItems, setGmItems] = useState<GoldenMoleLandItem[]>([]);
  const [driveStatus, setDriveStatus] = useState<GoogleDriveConnectionStatus | null>(null);
  const [driveModalOpen, setDriveModalOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [gmLoading, setGmLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [importingAll, setImportingAll] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [error, setError] = useState('');
  const [gmError, setGmError] = useState('');
  const [message, setMessage] = useState('');

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('table');

  const [formOpen, setFormOpen] = useState(false);
  const [editingDeal, setEditingDeal] = useState<FaLandDeal | null>(null);
  const [createDefaultZone, setCreateDefaultZone] = useState('');
  const [sellDeal, setSellDeal] = useState<FaLandDeal | null>(null);
  const [sellSaving, setSellSaving] = useState(false);
  const [detailDealId, setDetailDealId] = useState<string | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);

  const refreshDriveStatus = useCallback(async () => {
    const st = await getGoogleDriveStatus();
    setDriveStatus(st);
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    setGmLoading(true);
    setError('');
    setGmError('');

    const [dealsRes, gmRes] = await Promise.allSettled([
      listLandDeals(),
      listGoldenMoleLandItems(),
    ]);

    if (dealsRes.status === 'fulfilled') {
      setDeals(dealsRes.value);
    } else {
      setError(
        dealsRes.reason instanceof Error
          ? dealsRes.reason.message
          : 'โหลดรายการซื้อขายที่ดินไม่สำเร็จ',
      );
    }
    setLoading(false);

    if (gmRes.status === 'fulfilled') {
      setGmItems(gmRes.value);
    } else {
      setGmError(
        gmRes.reason instanceof Error
          ? gmRes.reason.message
          : 'ดึงข้อมูลเมนูที่ดินจากเว็บหลักไม่สำเร็จ',
      );
    }
    setGmLoading(false);
  }, []);

  const reloadGoldenMole = useCallback(async () => {
    setGmLoading(true);
    setGmError('');
    try {
      const list = await listGoldenMoleLandItems();
      setGmItems(list);
    } catch (err) {
      setGmError(err instanceof Error ? err.message : 'ดึงข้อมูลเมนูที่ดินจากเว็บหลักไม่สำเร็จ');
    } finally {
      setGmLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    void refreshDriveStatus();
  }, [reload, refreshDriveStatus]);

  useEffect(() => {
    const driveParam = searchParams.get('drive');
    if (!driveParam) return;
    if (driveParam === 'connected') {
      setMessage('เชื่อมต่อบัญชี Google Drive สำหรับจัดเก็บเอกสารที่ดินเรียบร้อยแล้ว');
      void refreshDriveStatus();
    } else if (driveParam === 'denied') {
      setError('ยกเลิกการเชื่อมต่อบัญชี Google Drive');
    } else if (driveParam === 'error') {
      setError('เชื่อมต่อ Google Drive ไม่สำเร็จ กรุณาลองอีกครั้ง');
    }
    const next = new URLSearchParams(searchParams);
    next.delete('drive');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, refreshDriveStatus]);

  const mergedRows = useMemo(
    () => mergeFlowAccountAndGoldenMoleLandDeals(deals, gmItems),
    [deals, gmItems],
  );
  const allMergedDeals = useMemo(() => mergedRows.map((row) => row.deal), [mergedRows]);
  const liveGmRows = useMemo(
    () => mergedRows.filter((row) => row.origin === 'goldenmole_live'),
    [mergedRows],
  );
  const detailRow = useMemo(
    () => (detailDealId ? mergedRows.find((r) => r.deal.id === detailDealId) ?? null : null),
    [mergedRows, detailDealId],
  );

  const summary = useMemo(() => summarizeLandDeals(allMergedDeals), [allMergedDeals]);
  const projectSummaries = useMemo(
    () => summarizeLandDealsByProject(allMergedDeals),
    [allMergedDeals],
  );
  const maxProjectExpense = useMemo(
    () => Math.max(1, ...projectSummaries.map((p) => p.summary.totalExpense)),
    [projectSummaries],
  );

  const filteredRows = useMemo(() => {
    const allowedIds = new Set(
      filterLandDeals(allMergedDeals, {
        status: statusFilter,
        projectZone: projectFilter,
        query: searchQuery,
      }).map((d) => d.id),
    );
    return mergedRows.filter((row) => allowedIds.has(row.deal.id));
  }, [allMergedDeals, mergedRows, statusFilter, projectFilter, searchQuery]);

  const projectGroups = useMemo(() => groupByLandProjectZone(filteredRows), [filteredRows]);

  const filteredSummary = useMemo(
    () => summarizeLandDeals(filteredRows.map((row) => row.deal)),
    [filteredRows],
  );

  const openCreate = (zone?: string) => {
    const fallbackZone =
      zone !== undefined
        ? zone
        : projectFilter !== 'all' && projectFilter !== UNASSIGNED_PROJECT_FILTER
          ? projectFilter
          : '';
    setEditingDeal(null);
    setCreateDefaultZone(fallbackZone);
    setMessage('');
    setError('');
    setFormOpen(true);
  };

  const openEdit = (deal: FaLandDeal) => {
    setEditingDeal(deal);
    setCreateDefaultZone('');
    setMessage('');
    setError('');
    setFormOpen(true);
  };

  const buildPersistPayload = (
    deal: FaLandDeal,
    overrides: Partial<SaveLandDealInput> = {},
  ): SaveLandDealInput => ({
    id: deal.id,
    dealDate: deal.dealDate,
    projectZone: deal.projectZone,
    location: deal.location,
    mapUrl: deal.mapUrl,
    parcels: deal.parcels,
    purchasePrice: deal.purchasePrice,
    paymentCash: deal.paymentCash,
    paymentTransfer: deal.paymentTransfer,
    depositCash: deal.depositCash > 0 ? deal.depositCash : deal.depositAmount,
    depositTransfer: deal.depositTransfer,
    paymentDate: deal.paymentDate,
    buyerName: deal.buyerName,
    status: deal.status,
    transferDate: deal.transferDate,
    sale: deal.sale ?? null,
    attachments: deal.attachments ?? [],
    notes: deal.notes,
    createdBy: deal.createdBy ?? user?.username ?? user?.displayName ?? null,
    ...overrides,
  });

  const handleSave = async (input: Omit<SaveLandDealInput, 'createdBy'>) => {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const saved = await saveLandDeal({
        ...input,
        createdBy: editingDeal?.createdBy ?? user?.username ?? user?.displayName ?? null,
      });
      const label = getDealDisplayTitle(saved);
      void recordAuditLog({
        module: 'land',
        operation: editingDeal ? 'update' : 'create',
        entityLabel: label,
        entityId: saved.id,
        actor: user,
        changes: diffLandDeal(editingDeal, saved),
      });
      setFormOpen(false);
      setEditingDeal(null);
      setMessage(
        input.id
          ? `บันทึกรายการ "${label}" แล้ว`
          : `เพิ่มรายการซื้อขายที่ดิน "${label}" แล้ว`,
      );
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกรายการไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const handleImportAllFromGoldenMole = async () => {
    if (liveGmRows.length === 0) return;
    setImportingAll(true);
    setError('');
    setMessage('');
    try {
      for (const row of liveGmRows) {
        await saveLandDeal(
          buildPersistPayload(row.deal, {
            createdBy: user?.username ?? user?.displayName ?? 'goldenmole',
          }),
        );
      }
      void recordAuditLog({
        module: 'land',
        operation: 'create',
        entityLabel: 'นำเข้าที่ดินจากเว็บหลัก GoldenMole',
        actor: user,
        summary: `บันทึกเข้าบัญชีรวม ${liveGmRows.length} รายการ`,
      });
      setMessage(`บันทึกข้อมูลที่ดินจากเว็บหลักเข้าบัญชีแล้ว ${liveGmRows.length} รายการ`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'นำเข้าข้อมูลจากเว็บหลักไม่สำเร็จ');
    } finally {
      setImportingAll(false);
    }
  };

  const handleStatusChange = async (deal: FaLandDeal, nextStatus: LandDealStatus) => {
    setStatusBusy(true);
    setError('');
    setMessage('');
    try {
      const targetRow = mergedRows.find((r) => r.deal.id === deal.id);
      const updated =
        targetRow?.origin === 'goldenmole_live'
          ? await saveLandDeal(
              buildPersistPayload(deal, {
                status: nextStatus,
                createdBy: user?.username ?? user?.displayName ?? 'goldenmole',
              }),
            )
          : await updateLandDealStatus(deal.id, nextStatus);

      void recordAuditLog({
        module: 'land',
        operation: 'update',
        entityLabel: getDealDisplayTitle(updated),
        entityId: updated.id,
        actor: user,
        changes: [
          {
            field: 'สถานะ',
            before: LAND_DEAL_STATUS_LABEL[deal.status],
            after: LAND_DEAL_STATUS_LABEL[nextStatus],
          },
        ],
      });
      setDetailDealId(updated.id);
      setMessage(
        `เปลี่ยนสถานะ "${getDealDisplayTitle(updated)}" เป็น ${LAND_DEAL_STATUS_LABEL[nextStatus]} แล้ว`,
      );
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'อัปเดตสถานะไม่สำเร็จ');
    } finally {
      setStatusBusy(false);
    }
  };

  const handleProjectZoneChange = async (deal: FaLandDeal, nextZone: string) => {
    setStatusBusy(true);
    setError('');
    setMessage('');
    try {
      const updated = await saveLandDeal(buildPersistPayload(deal, { projectZone: nextZone }));
      void recordAuditLog({
        module: 'land',
        operation: 'update',
        entityLabel: getDealDisplayTitle(updated),
        entityId: updated.id,
        actor: user,
        changes: [
          {
            field: 'โครงการที่ดิน',
            before: deal.projectZone || UNASSIGNED_PROJECT_ZONE_LABEL,
            after: nextZone || UNASSIGNED_PROJECT_ZONE_LABEL,
          },
        ],
      });
      setDetailDealId(updated.id);
      setMessage(
        nextZone
          ? `จัดกลุ่ม "${getDealDisplayTitle(updated)}" เข้าโครงการ ${nextZone} แล้ว`
          : `ล้างโครงการของ "${getDealDisplayTitle(updated)}" แล้ว`,
      );
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เปลี่ยนโครงการไม่สำเร็จ');
    } finally {
      setStatusBusy(false);
    }
  };

  const handleAttachmentsChange = async (
    deal: FaLandDeal,
    nextAttachments: FaLandAttachment[],
  ) => {
    setStatusBusy(true);
    setError('');
    try {
      const prevAttachments = deal.attachments || [];
      const updated = await saveLandDeal(
        buildPersistPayload(deal, { attachments: nextAttachments }),
      );
      void recordAuditLog({
        module: 'land',
        operation: 'update',
        entityLabel: getDealDisplayTitle(updated),
        entityId: updated.id,
        actor: user,
        changes: [
          {
            field: 'เอกสารแนบ Google Drive',
            before: `${prevAttachments.length} ไฟล์`,
            after: `${nextAttachments.length} ไฟล์`,
          },
        ],
      });
      setDetailDealId(updated.id);
      setMessage(`บันทึกเอกสารแนบของ "${getDealDisplayTitle(updated)}" แล้ว (${nextAttachments.length} ไฟล์)`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกเอกสารแนบไม่สำเร็จ');
    } finally {
      setStatusBusy(false);
    }
  };

  const handleSaveSale = async (deal: FaLandDeal, sale: FaLandSaleInfo) => {
    setSellSaving(true);
    setError('');
    setMessage('');
    try {
      const updated = await saveLandDeal(buildPersistPayload(deal, { sale }));
      void recordAuditLog({
        module: 'land',
        operation: 'update',
        entityLabel: getDealDisplayTitle(updated),
        entityId: updated.id,
        actor: user,
        changes: diffLandDeal(deal, updated),
      });
      setSellDeal(null);
      setMessage(
        `บันทึกการขาย "${getDealDisplayTitle(updated)}" ให้ ${sale.soldTo} ราคา ${formatMoney(sale.salePrice)} บาท แล้ว`,
      );
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกการขายที่ดินไม่สำเร็จ');
    } finally {
      setSellSaving(false);
    }
  };

  const handleCancelSale = async (deal: FaLandDeal) => {
    setSellSaving(true);
    setError('');
    setMessage('');
    try {
      const updated = await saveLandDeal(buildPersistPayload(deal, { sale: null }));
      void recordAuditLog({
        module: 'land',
        operation: 'update',
        entityLabel: getDealDisplayTitle(updated),
        entityId: updated.id,
        actor: user,
        changes: diffLandDeal(deal, updated),
      });
      setSellDeal(null);
      setMessage(`ยกเลิกข้อมูลการขายของ "${getDealDisplayTitle(updated)}" แล้ว`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ยกเลิกการขายไม่สำเร็จ');
    } finally {
      setSellSaving(false);
    }
  };

  const handleDelete = async (deal: FaLandDeal) => {
    const label = getDealDisplayTitle(deal);
    if (!window.confirm(`ลบรายการซื้อขายที่ดิน "${label}" (เจ้าของเดิม: ${deal.previousOwner || '—'})?`)) {
      return;
    }
    setError('');
    setMessage('');
    try {
      await deleteLandDeal(deal.id);
      void recordAuditLog({
        module: 'land',
        operation: 'delete',
        entityLabel: label,
        entityId: deal.id,
        actor: user,
        changes: diffFields([
          { label: 'เจ้าของเดิม', before: deal.previousOwner, after: null },
          { label: 'ราคาซื้อ (บาท)', before: deal.purchasePrice, after: null },
        ]),
      });
      setDetailDealId((prev) => (prev === deal.id ? null : prev));
      setMessage(`ลบรายการ "${label}" แล้ว`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ลบรายการไม่สำเร็จ');
    }
  };

  const columns: Column<MergedLandDealRow>[] = [
    {
      key: 'deed',
      header: 'โฉนด / ที่ตั้ง',
      render: (row) => {
        const r = row.deal;
        const safeMapUrl = normalizeMapUrl(r.mapUrl);
        const parcels = r.parcels.length > 0 ? r.parcels : [];
        const isBundled = parcels.length > 1;
        return (
          <div className="min-w-[11.5rem] space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDetailDealId(r.id)}
                className="text-left font-semibold text-ink hover:text-accent hover:underline cursor-pointer"
              >
                {getDealDisplayTitle(r)}
              </button>
              {isBundled ? (
                <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-800">
                  รวม {parcels.length} โฉนด
                </span>
              ) : null}
              {row.origin !== 'flowaccount' ? (
                <span className="rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-800">
                  จากเว็บหลัก
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
              {r.location && r.titleDeedNo ? (
                <span className="tabular-nums">โฉนด {r.titleDeedNo}</span>
              ) : null}
              {!r.location && row.gmItem?.deal.location ? (
                <span>เว็บหลัก: {row.gmItem.deal.location}</span>
              ) : !r.location && !r.projectZone ? (
                <span>ยังไม่ระบุตำแหน่ง</span>
              ) : null}
              {safeMapUrl ? (
                <a
                  href={safeMapUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-accent hover:underline"
                >
                  <MapPin size={12} aria-hidden />
                  แผนที่
                  <ExternalLink size={11} aria-hidden />
                </a>
              ) : null}
            </div>
          </div>
        );
      },
    },
    {
      key: 'area',
      header: 'เนื้อที่',
      className: 'whitespace-nowrap tabular-nums',
      render: ({ deal: r }) => {
        if (r.parcels.length > 1) {
          return (
            <div className="space-y-0.5 text-xs">
              {r.parcels.map((p, idx) => (
                <p key={`${p.titleDeedNo}-${idx}`} className="text-muted">
                  {p.titleDeedNo ? `${p.titleDeedNo}: ` : ''}
                  {formatLandArea(p.areaRai, p.areaNgan, p.areaSqWah)}
                </p>
              ))}
              <p className="font-medium text-ink">
                รวม {formatLandArea(r.areaRai, r.areaNgan, r.areaSqWah)}
              </p>
            </div>
          );
        }
        return <span className="text-ink">{formatLandArea(r.areaRai, r.areaNgan, r.areaSqWah)}</span>;
      },
    },
    {
      key: 'owner',
      header: 'เจ้าของเดิม / ผู้ถือกรรมสิทธิ์',
      render: ({ deal: r }) => (
        <div className="min-w-[10rem] space-y-0.5">
          {r.parcels.length > 0 ? (
            r.parcels.map((p, idx) => (
              <p key={`${p.titleDeedNo}-${idx}`} className="text-sm font-medium text-ink">
                <span>{p.previousOwner || '—'}</span>
                {p.previousOwnerNickname ? (
                  <span className="ml-1 text-xs font-normal text-muted">
                    ({p.previousOwnerNickname})
                  </span>
                ) : null}
              </p>
            ))
          ) : (
            <p className="font-medium text-ink">{r.previousOwner || '—'}</p>
          )}
          {r.buyerName ? (
            <p className="text-xs text-muted">ซื้อในชื่อ: {r.buyerName}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'purchasePrice',
      header: 'ราคาซื้อ-ขาย',
      className: 'text-right tabular-nums whitespace-nowrap',
      render: ({ deal: r }) => {
        const payBreakdown = formatChannelBreakdown(r.paymentCash, r.paymentTransfer);
        return (
          <div>
            <p className="font-medium text-ink">{formatMoney(r.purchasePrice)}</p>
            {payBreakdown ? <p className="text-xs text-muted">{payBreakdown}</p> : null}
            {r.paymentDate ? (
              <p className="text-xs text-muted">ชำระ {formatThaiShortDate(r.paymentDate)}</p>
            ) : null}
          </div>
        );
      },
    },
    {
      key: 'deposit',
      header: 'มัดจำ / ภาษีโอน',
      className: 'text-right tabular-nums whitespace-nowrap',
      render: ({ deal: r }) => {
        const parcelTaxes = r.parcels.filter((p) => p.transferFeeTax > 0);
        return (
          <div className="space-y-0.5">
            {r.depositAmount > 0 ? (
              <p className="text-xs text-amber-800">มัดจำ {formatMoney(r.depositAmount)}</p>
            ) : null}
            {r.transferFeeTax > 0 ? (
              <div>
                <p className="text-ink">{formatMoney(r.transferFeeTax)}</p>
                {r.parcels.length > 1 && parcelTaxes.length > 1 ? (
                  <p className="text-[11px] text-muted">
                    {parcelTaxes.map((p) => formatMoney(p.transferFeeTax)).join(' + ')}
                  </p>
                ) : null}
              </div>
            ) : r.depositAmount <= 0 ? (
              <span className="text-muted">—</span>
            ) : null}
          </div>
        );
      },
    },
    {
      key: 'totalExpense',
      header: 'รวมค่าใช้จ่าย',
      className: 'text-right tabular-nums whitespace-nowrap',
      render: ({ deal: r }) => {
        const remaining = calcRemainingBalance(
          r.purchasePrice,
          r.depositAmount,
          r.paymentCash + r.paymentTransfer,
        );
        return (
          <div>
            <p className="font-semibold text-ink">{formatMoney(r.totalExpense)}</p>
            {r.status === 'negotiating' || r.status === 'deposited' ? (
              <p className="text-xs text-muted">คงเหลือ {formatMoney(remaining)}</p>
            ) : null}
          </div>
        );
      },
    },
    {
      key: 'documents',
      header: 'เอกสาร Drive',
      className: 'whitespace-nowrap',
      render: ({ deal: r }) => {
        const docs = r.attachments || [];
        return docs.length > 0 ? (
          <button
            type="button"
            onClick={() => setDetailDealId(r.id)}
            title={summarizeAttachmentsBadge(docs)}
            className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-900 transition-colors hover:bg-sky-100 cursor-pointer"
          >
            <Paperclip size={12} aria-hidden />
            <span className="tabular-nums">{docs.length} ไฟล์</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setDetailDealId(r.id)}
            className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-2.5 py-1 text-xs text-muted transition-colors hover:border-accent hover:text-accent cursor-pointer"
          >
            <Paperclip size={12} aria-hidden />
            แนบไฟล์
          </button>
        );
      },
    },
    {
      key: 'status',
      header: 'สถานะ / การขาย',
      render: ({ deal: r }) => {
        const saleProfit = calcLandSaleProfit(r);
        return (
          <div className="min-w-[9rem] space-y-1">
            <div className="flex flex-wrap items-center gap-1">
              <LandDealStatusBadge status={r.status} />
              {r.sale ? (
                <span className="inline-flex items-center rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                  ขายแล้ว
                </span>
              ) : null}
            </div>
            {r.sale ? (
              <div className="space-y-0.5 text-xs">
                <p className="font-medium text-ink">ขายให้: {r.sale.soldTo}</p>
                <p className="tabular-nums text-emerald-800">
                  ราคาขาย {formatMoney(r.sale.salePrice)} บาท
                  {saleProfit !== null ? (
                    <span className={saleProfit < 0 ? ' ml-1 text-destructive' : ' ml-1'}>
                      ({saleProfit > 0 ? '+' : ''}
                      {formatMoney(saleProfit)})
                    </span>
                  ) : null}
                </p>
              </div>
            ) : null}
            {r.transferDate ? (
              <p className="text-xs tabular-nums text-muted">
                นัดโอน {formatThaiShortDate(r.transferDate)}
              </p>
            ) : null}
            {r.notes ? <p className="text-xs text-muted">{r.notes}</p> : null}
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: '',
      className: 'w-[1%] whitespace-nowrap',
      render: (row) => (
        <div className="flex justify-end gap-1">
          {row.deal.status !== 'cancelled' ? (
            <Button
              variant="secondary"
              className="min-h-9 px-2.5 text-xs"
              onClick={() => setSellDeal(row.deal)}
            >
              {row.deal.sale ? 'แก้ไขการขาย' : 'ขายที่ดิน'}
            </Button>
          ) : null}
          <Button variant="ghost" className="min-h-9 px-2" onClick={() => setDetailDealId(row.deal.id)}>
            รายละเอียด
          </Button>
          <Button variant="ghost" className="min-h-9 px-2" onClick={() => openEdit(row.deal)}>
            {row.origin === 'goldenmole_live' ? 'แก้ไข/บันทึก' : 'แก้ไข'}
          </Button>
          {row.origin !== 'goldenmole_live' ? (
            <Button
              variant="ghost"
              className="min-h-9 px-2 text-destructive"
              onClick={() => void handleDelete(row.deal)}
            >
              ลบ
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  const filterTabs: Array<{ key: StatusFilter; label: string; count: number }> = [
    { key: 'all', label: 'ทั้งหมด', count: summary.totalCount },
    ...LAND_DEAL_STATUS_ORDER.filter((s) => s !== 'cancelled').map((status) => ({
      key: status as StatusFilter,
      label: LAND_DEAL_STATUS_LABEL[status],
      count: summary.countByStatus[status],
    })),
    { key: 'sold', label: 'ขายแล้ว', count: summary.soldCount },
    { key: 'cancelled', label: LAND_DEAL_STATUS_LABEL.cancelled, count: summary.countByStatus.cancelled },
  ];

  const activeProjectLabel =
    projectFilter === UNASSIGNED_PROJECT_FILTER
      ? UNASSIGNED_PROJECT_ZONE_LABEL
      : projectFilter === 'all'
        ? ''
        : projectFilter;

  const activeTotal = Math.max(1, summary.activeCount);
  const transferredShare = Math.round((summary.countByStatus.transferred / activeTotal) * 100);
  const depositedShare = Math.round((summary.countByStatus.deposited / activeTotal) * 100);
  const negotiatingShare = Math.max(0, 100 - transferredShare - depositedShare);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Top Executive Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-ink">ซื้อขายที่ดิน</h2>
          <p className="mt-1 text-sm text-muted">
            ทะเบียนทรัพย์สินและค่าใช้จ่ายซื้อขายที่ดิน แยกตามโครงการ พร้อมจัดเก็บโฉนด ใบเสร็จ และหลักฐานบน Google Drive
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDriveModalOpen(true)}
            className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-DEFAULT border border-border bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-slate-50 cursor-pointer"
          >
            <span
              className={[
                'h-2 w-2 shrink-0 rounded-full',
                driveStatus?.connected ? 'bg-emerald-600' : 'bg-amber-500',
              ].join(' ')}
              aria-hidden
            />
            <HardDrive size={15} aria-hidden className="shrink-0 text-muted" />
            <span className="truncate">
              {driveStatus?.connected
                ? driveStatus.email
                  ? `Drive: ${driveStatus.email}`
                  : 'Google Drive พร้อมใช้'
                : 'ตั้งค่า Google Drive'}
            </span>
          </button>

          <Button variant="secondary" onClick={() => setAuditOpen(true)}>
            <History size={15} aria-hidden />
            ประวัติการแก้ไข
          </Button>
          <Button
            variant="secondary"
            disabled={gmLoading}
            onClick={() => void reloadGoldenMole()}
          >
            <RefreshCw size={15} aria-hidden className={gmLoading ? 'animate-spin' : ''} />
            รีเฟรชเว็บหลัก
          </Button>
          <Button onClick={() => openCreate()}>
            <Plus size={16} aria-hidden />
            เพิ่มรายการซื้อขายที่ดิน
          </Button>
        </div>
      </div>

      {/* Main-web sync info bar when live items are pulled from GoldenMole */}
      {liveGmRows.length > 0 ? (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-teal-200 bg-teal-50/60 px-4 py-3 text-sm">
          <p className="text-teal-950">
            ดึงข้อมูลจากเมนู <strong>ที่ดิน</strong> เว็บหลักมาแสดงเพิ่ม{' '}
            <strong className="tabular-nums">{liveGmRows.length}</strong> รายการ (รวมในตารางและยอดสรุปแล้ว)
          </p>
          <Button
            variant="secondary"
            className="min-h-9 border-teal-300 bg-white text-teal-900 hover:bg-teal-50"
            disabled={importingAll}
            onClick={() => void handleImportAllFromGoldenMole()}
          >
            {importingAll
              ? 'กำลังบันทึก…'
              : `บันทึกทั้งหมดเข้าบัญชี (${liveGmRows.length})`}
          </Button>
        </Card>
      ) : null}

      {gmError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-DEFAULT border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <span>ดึงข้อมูลเมนู “ที่ดิน” จากเว็บหลักไม่สำเร็จ: {gmError}</span>
          <Button variant="secondary" className="min-h-9" onClick={() => void reloadGoldenMole()}>
            ลองดึงใหม่
          </Button>
        </div>
      ) : null}

      {/* Executive Portfolio Command Ledger (One Memorable Contrast Anchor) */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-sm">
        <div className="grid divide-y divide-slate-200 lg:grid-cols-[1.25fr_1fr_1fr_1fr] lg:divide-x lg:divide-y-0">
          {/* Dark Slate Anchor Cell */}
          <div className="bg-slate-900 p-5 text-white">
            <p className="text-xs font-medium text-slate-300">รวมค่าใช้จ่ายลงทุนที่ดินทั้งสิ้น</p>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
              {formatMoney(summary.totalExpense)}
              <span className="ml-1.5 text-sm font-normal text-slate-300">บาท</span>
            </p>
            <p className="mt-2 text-xs tabular-nums text-slate-300">
              ราคาซื้อ-ขาย {formatMoney(summary.totalPurchasePrice)} + ภาษี/ค่าโอน{' '}
              {formatMoney(summary.totalTransferFeeTax)} บาท
            </p>
          </div>

          {/* Portfolio Scale & Stage Distribution */}
          <div className="p-5">
            <p className="text-xs font-medium text-muted">ขนาดพอร์ตที่ดิน &amp; เนื้อที่รวม</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">
              {summary.totalParcelCount}
              <span className="ml-1.5 text-sm font-normal text-muted">โฉนด</span>
            </p>
            <p className="mt-1 text-xs font-medium tabular-nums text-ink">
              {formatLandArea(
                summary.totalArea.areaRai,
                summary.totalArea.areaNgan,
                summary.totalArea.areaSqWah,
              )}
            </p>
            {summary.activeCount > 0 ? (
              <div className="mt-2.5 flex h-1.5 w-full overflow-hidden rounded-full bg-slate-100" aria-hidden>
                <div className="bg-emerald-600" style={{ width: `${transferredShare}%` }} />
                <div className="bg-amber-500" style={{ width: `${depositedShare}%` }} />
                <div className="bg-sky-500" style={{ width: `${negotiatingShare}%` }} />
              </div>
            ) : null}
          </div>

          {/* Pending Obligation & Deposits */}
          <div className="p-5">
            <p className="text-xs font-medium text-muted">ยอดคงเหลือรอโอนกรรมสิทธิ์</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">
              {formatMoney(summary.totalRemainingPending)}
              <span className="ml-1.5 text-sm font-normal text-muted">บาท</span>
            </p>
            <p className="mt-1.5 text-xs tabular-nums text-muted">
              เงินมัดจำรวม {formatMoney(summary.totalDepositAmount)} บาท
            </p>
          </div>

          {/* Sales Performance & Google Drive Vault Telemetry */}
          <div className="p-5">
            <p className="text-xs font-medium text-muted">
              {summary.soldCount > 0 ? 'ยอดขายที่ดิน & กำไรสุทธิ' : 'คลังเอกสาร Google Drive'}
            </p>
            {summary.soldCount > 0 ? (
              <>
                <p className="mt-2 text-2xl font-semibold tabular-nums text-emerald-800">
                  {formatMoney(summary.totalSalePrice)}
                  <span className="ml-1.5 text-sm font-normal text-muted">บาท</span>
                </p>
                <p className="mt-1 text-xs tabular-nums text-muted">
                  ขายแล้ว {summary.soldCount} รายการ ·{' '}
                  <span
                    className={
                      summary.totalSaleProfit < 0
                        ? 'font-medium text-destructive'
                        : 'font-medium text-emerald-800'
                    }
                  >
                    {summary.totalSaleProfit > 0 ? '+' : ''}
                    {formatMoney(summary.totalSaleProfit)}
                  </span>{' '}
                  · เอกสาร {summary.totalAttachmentCount} ไฟล์
                </p>
              </>
            ) : (
              <>
                <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">
                  {summary.totalAttachmentCount}
                  <span className="ml-1.5 text-sm font-normal text-muted">ไฟล์แนบ</span>
                </p>
                <p className="mt-1.5 text-xs text-muted">
                  เก็บโฉนด ใบเสร็จ และสัญญาแยกตามแปลงใน Drive
                </p>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Per-Project Summary Matrix */}
      <section aria-label="สรุปแยกตามโครงการ" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-ink">สรุปแยกตามโครงการ (พื้นที่และราคา)</h3>
            <p className="text-xs text-muted">
              คลิกการ์ดโครงการเพื่อกรองดูเฉพาะพื้นที่นั้น หรือคลิกซ้ำเพื่อดูครบทุกโครงการ
            </p>
          </div>
          {projectFilter !== 'all' ? (
            <Button
              variant="secondary"
              className="min-h-9 px-3 text-xs"
              onClick={() => setProjectFilter('all')}
            >
              แสดงทุกโครงการ
            </Button>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {projectSummaries.map((proj) => {
            const filterKey = proj.zone === '' ? UNASSIGNED_PROJECT_FILTER : proj.zone;
            const isSelected = projectFilter === filterKey;
            const hasDeals = proj.summary.activeCount > 0;
            const shareWidth = hasDeals
              ? Math.max(6, Math.round((proj.summary.totalExpense / maxProjectExpense) * 100))
              : 0;
            const areaLabel = hasDeals
              ? formatLandArea(
                  proj.summary.totalArea.areaRai,
                  proj.summary.totalArea.areaNgan,
                  proj.summary.totalArea.areaSqWah,
                )
              : '0 ไร่';

            return (
              <button
                key={filterKey}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setProjectFilter((prev) => (prev === filterKey ? 'all' : filterKey))}
                className={[
                  'group relative flex flex-col overflow-hidden rounded-xl border p-4 text-left transition-all cursor-pointer',
                  isSelected
                    ? 'border-accent bg-sky-50/70 shadow-sm ring-1 ring-accent/25'
                    : 'border-border bg-surface hover:border-slate-300 hover:bg-slate-50/50',
                ].join(' ')}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                    <FolderOpen
                      size={15}
                      aria-hidden
                      className={isSelected ? 'text-accent' : 'text-muted'}
                    />
                    {proj.label}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {proj.summary.totalAttachmentCount > 0 ? (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium tabular-nums text-sky-800">
                        <Paperclip size={10} aria-hidden />
                        {proj.summary.totalAttachmentCount}
                      </span>
                    ) : null}
                    <span
                      className={[
                        'rounded-full px-2 py-0.5 text-xs tabular-nums',
                        hasDeals ? 'bg-slate-100 font-medium text-ink' : 'bg-slate-50 text-muted',
                      ].join(' ')}
                    >
                      {proj.summary.totalParcelCount} โฉนด
                    </span>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border/80 pt-3">
                  <div>
                    <p className="text-[11px] text-muted">พื้นที่รวม</p>
                    <p
                      className={[
                        'mt-0.5 text-sm font-semibold tabular-nums',
                        hasDeals ? 'text-ink' : 'text-muted',
                      ].join(' ')}
                    >
                      {areaLabel}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-muted">ราคาซื้อ-ขาย</p>
                    <p
                      className={[
                        'mt-0.5 text-sm font-semibold tabular-nums',
                        hasDeals ? 'text-ink' : 'text-muted',
                      ].join(' ')}
                    >
                      {formatMoney(proj.summary.totalPurchasePrice)} บาท
                    </p>
                  </div>
                </div>

                <p className="mt-2 text-xs tabular-nums text-muted">
                  {hasDeals ? (
                    <>
                      {proj.summary.activeCount} รายการ · รวมค่าใช้จ่าย{' '}
                      <span className="font-medium text-ink">
                        {formatMoney(proj.summary.totalExpense)}
                      </span>{' '}
                      บาท
                      {proj.summary.soldCount > 0 ? (
                        <span className="ml-1 text-emerald-800">
                          · ขายแล้ว {proj.summary.soldCount} ({formatMoney(proj.summary.totalSalePrice)})
                        </span>
                      ) : null}
                    </>
                  ) : (
                    'ยังไม่มีรายการในโครงการนี้'
                  )}
                </p>

                {/* Subtle proportional investment bar */}
                <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-slate-100" aria-hidden>
                  {shareWidth > 0 ? (
                    <div
                      className={isSelected ? 'h-full bg-accent' : 'h-full bg-slate-400/70'}
                      style={{ width: `${shareWidth}%` }}
                    />
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Unified Filter, Search & View Mode Toolbar */}
      <Card className="p-3.5">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div
            className="flex flex-wrap gap-1.5"
            role="tablist"
            aria-label="กรองตามสถานะการซื้อขายที่ดิน"
          >
            {filterTabs.map((tab) => {
              const selected = statusFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setStatusFilter(tab.key)}
                  className={[
                    'inline-flex min-h-9 items-center gap-1.5 rounded-DEFAULT border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer sm:text-sm',
                    selected
                      ? 'border-accent bg-accent text-accent-foreground'
                      : 'border-border bg-surface text-muted hover:bg-slate-50 hover:text-ink',
                  ].join(' ')}
                >
                  <span>{tab.label}</span>
                  <span
                    className={[
                      'rounded-full px-1.5 py-0.5 text-xs tabular-nums',
                      selected ? 'bg-white/20 text-white' : 'bg-slate-100 text-muted',
                    ].join(' ')}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[15rem] flex-1 sm:w-72">
              <Search
                size={16}
                aria-hidden
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
              />
              <Input
                type="search"
                aria-label="ค้นหารายการซื้อขายที่ดิน"
                placeholder="ค้นหาโครงการ โฉนด เจ้าของเดิม ชื่อเล่น ผู้ซื้อ…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </div>

            <div
              className="inline-flex rounded-DEFAULT border border-border bg-slate-50 p-0.5"
              role="group"
              aria-label="รูปแบบการแสดงผล"
            >
              <button
                type="button"
                aria-pressed={viewMode === 'table'}
                onClick={() => setViewMode('table')}
                className={[
                  'inline-flex min-h-9 items-center gap-1.5 rounded-[6px] px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  viewMode === 'table' ? 'bg-white text-ink shadow-xs' : 'text-muted hover:text-ink',
                ].join(' ')}
              >
                <Table2 size={14} aria-hidden />
                ตาราง
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'cards'}
                onClick={() => setViewMode('cards')}
                className={[
                  'inline-flex min-h-9 items-center gap-1.5 rounded-[6px] px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  viewMode === 'cards' ? 'bg-white text-ink shadow-xs' : 'text-muted hover:text-ink',
                ].join(' ')}
              >
                <LayoutGrid size={14} aria-hidden />
                การ์ดโฉนด
              </button>
            </div>
          </div>
        </div>
      </Card>

      {message ? (
        <p role="status" className="text-sm font-medium text-accent">
          {message}
        </p>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-DEFAULT border border-red-200 bg-red-50 px-4 py-3 text-sm text-destructive"
        >
          <span>{error}</span>
          <Button variant="secondary" className="min-h-9" onClick={() => void reload()}>
            ลองใหม่
          </Button>
        </div>
      ) : null}

      {loading && gmLoading ? (
        <Card className="space-y-3 p-4" aria-busy="true" aria-label="กำลังโหลดรายการซื้อขายที่ดิน">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="h-12 animate-pulse rounded-DEFAULT bg-slate-100" />
          ))}
        </Card>
      ) : mergedRows.length === 0 && !error ? (
        <Card className="px-6 py-12 text-center">
          <Landmark size={36} aria-hidden className="mx-auto text-muted" />
          <h3 className="mt-3 text-base font-semibold text-ink">ยังไม่มีรายการซื้อขายที่ดิน</h3>
          <p className="mt-1 text-sm text-muted">
            เริ่มต้นบันทึกรายการแรกเพื่อติดตามโฉนด เจ้าของเดิม ราคา มัดจำ ภาษีค่าโอน และแนบเอกสารใน Google Drive
          </p>
          <Button className="mt-4" onClick={() => openCreate()}>
            <Plus size={16} aria-hidden />
            เพิ่มรายการซื้อขายที่ดิน
          </Button>
        </Card>
      ) : projectGroups.length === 0 ? (
        <Card className="px-6 py-10 text-center">
          <p className="text-sm font-medium text-ink">
            {activeProjectLabel
              ? `ยังไม่มีรายการในโครงการ "${activeProjectLabel}" ตามตัวกรองที่เลือก`
              : 'ไม่พบรายการซื้อขายที่ดินที่ตรงกับเงื่อนไขที่เลือก'}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {projectFilter !== 'all' && projectFilter !== UNASSIGNED_PROJECT_FILTER ? (
              <Button onClick={() => openCreate(projectFilter)}>
                <Plus size={16} aria-hidden />
                เพิ่มรายการในโครงการ{projectFilter}
              </Button>
            ) : null}
            <Button
              variant="secondary"
              onClick={() => {
                setProjectFilter('all');
                setStatusFilter('all');
                setSearchQuery('');
              }}
            >
              แสดงทุกรายการ
            </Button>
          </div>
        </Card>
      ) : (
        <div className="space-y-5">
          {projectGroups.map((group) => (
            <Card key={group.zone || '__unassigned__'} className="overflow-hidden rounded-xl p-0">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-slate-50/90 px-4 py-3.5">
                <div>
                  <h3 className="text-base font-semibold text-ink">
                    {group.zone ? `โครงการ${group.label}` : group.label}
                  </h3>
                  <p className="text-xs tabular-nums text-muted">
                    {group.summary.totalParcelCount} โฉนด · {group.summary.activeCount} รายการ
                    {group.summary.totalAttachmentCount > 0
                      ? ` · เอกสารแนบ ${group.summary.totalAttachmentCount} ไฟล์`
                      : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm tabular-nums">
                  <span className="text-muted">
                    พื้นที่รวม{' '}
                    <strong className="text-ink">
                      {formatLandArea(
                        group.summary.totalArea.areaRai,
                        group.summary.totalArea.areaNgan,
                        group.summary.totalArea.areaSqWah,
                      )}
                    </strong>
                  </span>
                  <span className="text-muted">
                    ราคาซื้อ-ขาย{' '}
                    <strong className="text-ink">
                      {formatMoney(group.summary.totalPurchasePrice)}
                    </strong>{' '}
                    บาท
                  </span>
                  <span className="text-muted">
                    รวมค่าใช้จ่าย{' '}
                    <strong className="text-ink">
                      {formatMoney(group.summary.totalExpense)}
                    </strong>{' '}
                    บาท
                  </span>
                  {group.zone ? (
                    <Button
                      variant="secondary"
                      className="min-h-9 px-2.5 text-xs"
                      onClick={() => openCreate(group.zone)}
                    >
                      + เพิ่มในโครงการนี้
                    </Button>
                  ) : null}
                </div>
              </div>

              {viewMode === 'table' ? (
                <DataTable
                  columns={columns}
                  rows={group.rows}
                  rowKey={(row) => row.deal.id}
                />
              ) : (
                <div className="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
                  {group.rows.map((row) => {
                    const r = row.deal;
                    const docs = r.attachments || [];
                    const saleProfit = calcLandSaleProfit(r);
                    return (
                      <div
                        key={r.id}
                        className="flex flex-col justify-between rounded-xl border border-border bg-white p-4 transition-colors hover:border-slate-300"
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setDetailDealId(r.id)}
                              className="text-left text-base font-semibold text-ink hover:text-accent hover:underline cursor-pointer"
                            >
                              {getDealDisplayTitle(r)}
                            </button>
                            <div className="flex shrink-0 items-center gap-1">
                              <LandDealStatusBadge status={r.status} />
                            </div>
                          </div>

                          <div className="space-y-1 text-xs text-muted">
                            <p className="font-medium text-ink">
                              เจ้าของเดิม:{' '}
                              {r.parcels
                                .map((p) =>
                                  p.previousOwnerNickname
                                    ? `${p.previousOwner} (${p.previousOwnerNickname})`
                                    : p.previousOwner,
                                )
                                .filter(Boolean)
                                .join(', ') || '—'}
                            </p>
                            <p className="tabular-nums">
                              พื้นที่: {formatLandArea(r.areaRai, r.areaNgan, r.areaSqWah)}
                              {r.parcels.length > 1 ? ` (${r.parcels.length} โฉนด)` : ''}
                            </p>
                            {r.buyerName ? <p>ซื้อในชื่อ: {r.buyerName}</p> : null}
                          </div>

                          <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2.5 text-xs tabular-nums">
                            <div>
                              <p className="text-muted">ราคาซื้อ-ขาย</p>
                              <p className="mt-0.5 font-semibold text-ink">
                                {formatMoney(r.purchasePrice)} บาท
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="text-muted">รวมค่าใช้จ่าย</p>
                              <p className="mt-0.5 font-semibold text-ink">
                                {formatMoney(r.totalExpense)} บาท
                              </p>
                            </div>
                          </div>

                          {r.sale ? (
                            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs">
                              <p className="font-semibold text-emerald-900">
                                ขายให้: {r.sale.soldTo} · {formatMoney(r.sale.salePrice)} บาท
                              </p>
                              {saleProfit !== null ? (
                                <p className="tabular-nums text-emerald-800">
                                  {saleProfit >= 0 ? 'กำไร' : 'ขาดทุน'} {saleProfit > 0 ? '+' : ''}
                                  {formatMoney(saleProfit)} บาท
                                </p>
                              ) : null}
                            </div>
                          ) : null}
                        </div>

                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                          <button
                            type="button"
                            onClick={() => setDetailDealId(r.id)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline cursor-pointer"
                          >
                            <Paperclip size={13} aria-hidden />
                            {docs.length > 0 ? `เอกสาร Drive (${docs.length})` : 'แนบโฉนด / ใบเสร็จ'}
                          </button>

                          <div className="flex items-center gap-1">
                            {r.status !== 'cancelled' ? (
                              <Button
                                variant="secondary"
                                className="min-h-8 px-2.5 py-1 text-xs"
                                onClick={() => setSellDeal(r)}
                              >
                                {r.sale ? 'แก้ไขการขาย' : 'ขายที่ดิน'}
                              </Button>
                            ) : null}
                            <Button
                              variant="ghost"
                              className="min-h-8 px-2 py-1 text-xs"
                              onClick={() => openEdit(r)}
                            >
                              แก้ไข
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          ))}

          {filteredSummary.activeCount > 0 ? (
            <Card className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900 px-5 py-3.5 text-sm text-white">
              <div className="text-slate-300">
                รวมตามรายการที่แสดง ({filteredSummary.activeCount} รายการ ·{' '}
                {filteredSummary.totalParcelCount} โฉนด · พื้นที่รวม{' '}
                <span className="font-medium tabular-nums text-white">
                  {formatLandArea(
                    filteredSummary.totalArea.areaRai,
                    filteredSummary.totalArea.areaNgan,
                    filteredSummary.totalArea.areaSqWah,
                  )}
                </span>
                )
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 tabular-nums">
                <span className="text-slate-300">
                  ราคาซื้อ-ขาย{' '}
                  <strong className="text-white">{formatMoney(filteredSummary.totalPurchasePrice)}</strong>
                </span>
                <span className="text-slate-300">
                  ภาษี+ค่าโอน{' '}
                  <strong className="text-white">{formatMoney(filteredSummary.totalTransferFeeTax)}</strong>
                </span>
                <span className="text-white">
                  รวมค่าใช้จ่าย{' '}
                  <strong className="text-base">{formatMoney(filteredSummary.totalExpense)}</strong> บาท
                </span>
              </div>
            </Card>
          ) : null}
        </div>
      )}

      <LandDealFormModal
        open={formOpen}
        initialDeal={editingDeal}
        defaultProjectZone={createDefaultZone}
        adminId={user?.id}
        uploadedBy={user?.username ?? user?.displayName ?? null}
        saving={saving}
        onClose={() => {
          setFormOpen(false);
          setEditingDeal(null);
          setCreateDefaultZone('');
        }}
        onSubmit={handleSave}
      />

      <LandDealDetailModal
        deal={detailRow?.deal ?? null}
        origin={detailRow?.origin}
        gmItem={detailRow?.gmItem}
        adminId={user?.id}
        uploadedBy={user?.username ?? user?.displayName ?? null}
        busy={statusBusy}
        onClose={() => setDetailDealId(null)}
        onEdit={openEdit}
        onSell={(deal) => setSellDeal(deal)}
        onStatusChange={handleStatusChange}
        onProjectZoneChange={handleProjectZoneChange}
        onAttachmentsChange={handleAttachmentsChange}
      />

      <LandDealSellModal
        deal={sellDeal}
        saving={sellSaving}
        onClose={() => setSellDeal(null)}
        onSaveSale={handleSaveSale}
        onCancelSale={handleCancelSale}
      />

      <GoogleDriveStatusModal
        open={driveModalOpen}
        status={driveStatus}
        adminId={user?.id}
        isSuperAdmin={user?.role === 'SuperAdmin'}
        onClose={() => setDriveModalOpen(false)}
        onRefreshStatus={() => void refreshDriveStatus()}
      />

      <AuditLogModal
        open={auditOpen}
        onClose={() => setAuditOpen(false)}
        module="land"
      />
    </div>
  );
}
