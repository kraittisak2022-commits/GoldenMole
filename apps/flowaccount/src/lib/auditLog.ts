import {
  AUDIT_MODULE_LABEL,
  AUDIT_MODULE_ORDER,
  AUDIT_OPERATION_LABEL,
  CATEGORY_KIND_LABEL,
  EMPLOYEE_TYPE_LABEL,
  LAND_DEAL_STATUS_LABEL,
  LEDGER_PAID_BY_LABEL,
  WALLET_TRANSFER_DIRECTION_LABEL,
  formatMoney,
  type AuditModule,
  type AuditOperation,
  type FaAuditDiffItem,
  type FaAuditLog,
  type FaCategory,
  type FaEmployee,
  type FaFleetAsset,
  type FaFleetLog,
  type FaLandDeal,
  type FaLandSaleInfo,
  type FaLedgerEntry,
  type FaReimbPayer,
  type FaWalletTransfer,
} from '../types';

export const FA_AUDIT_MARKER = '\n__fa_audit__:';

const VALID_MODULES = new Set<string>(AUDIT_MODULE_ORDER);
const VALID_OPERATIONS = new Set<string>(['create', 'update', 'delete']);

export interface AuditFieldSpec {
  label: string;
  before: unknown;
  after: unknown;
  format?: (value: unknown) => string;
}

export interface AuditDetailsPayload {
  module: AuditModule;
  operation: AuditOperation;
  entityLabel: string;
  entityId?: string;
  summary?: string;
  actorUsername?: string;
  actorRole?: string;
  changes: FaAuditDiffItem[];
}

export interface AdminLogRowLike {
  id: string;
  admin_id?: string | null;
  admin_name?: string | null;
  action?: string | null;
  details?: string | null;
  timestamp?: string | null;
  created_at?: string | null;
}

export interface AuditLogFilter {
  module?: AuditModule | 'all';
  operation?: AuditOperation | 'all';
  monthKey?: string;
  query?: string;
}

function toValidDate(input?: Date | string): Date {
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? new Date() : input;
  }
  if (typeof input === 'string' && input.trim()) {
    const parsed = new Date(input);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

export function formatBangkokTimestamp(input?: Date | string): string {
  const date = toValidDate(input);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const lookup = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';

  const day = String(Number(lookup('day')) || date.getDate()).padStart(2, '0');
  const month = String(Number(lookup('month')) || date.getMonth() + 1).padStart(2, '0');
  const yearCe = Number(lookup('year')) || date.getFullYear();
  const hour = lookup('hour').padStart(2, '0');
  const minute = lookup('minute').padStart(2, '0');
  const second = lookup('second').padStart(2, '0');

  return `${day}/${month}/${yearCe + 543} ${hour}:${minute}:${second}`;
}

export function getBangkokMonthKey(input?: Date | string): string {
  const date = toValidDate(input);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? String(date.getFullYear());
  const month = parts.find((p) => p.type === 'month')?.value ?? String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function formatAuditValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'ใช่' : 'ไม่ใช่';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? formatMoney(value) : '—';
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : '—';
  }
  return String(value);
}

export function diffFields(specs: AuditFieldSpec[]): FaAuditDiffItem[] {
  const diffs: FaAuditDiffItem[] = [];
  for (const spec of specs) {
    const fmt = spec.format ?? formatAuditValue;
    const before = fmt(spec.before);
    const after = fmt(spec.after);
    if (before !== after) {
      diffs.push({
        field: spec.label,
        before,
        after,
      });
    }
  }
  return diffs;
}

const ENTRY_TYPE_LABEL: Record<string, string> = {
  income: 'รายรับ',
  expense: 'รายจ่าย',
};

export function diffLedgerEntry(
  before: Partial<FaLedgerEntry> | null,
  after: Partial<FaLedgerEntry>,
  categoryNameById: ReadonlyMap<string, string>,
  extra?: { payerBefore?: string | null; payerAfter?: string | null },
): FaAuditDiffItem[] {
  const formatCategory = (v: unknown) => {
    if (typeof v !== 'string' || !v) return '—';
    return categoryNameById.get(v) ?? v;
  };
  const formatEntryType = (v: unknown) =>
    typeof v === 'string' && ENTRY_TYPE_LABEL[v] ? ENTRY_TYPE_LABEL[v] : formatAuditValue(v);
  const formatPaidBy = (v: unknown) => {
    if (!v || typeof v !== 'string') return 'ไม่ระบุ';
    return LEDGER_PAID_BY_LABEL[v as keyof typeof LEDGER_PAID_BY_LABEL] ?? v;
  };
  const formatPayer = (v: unknown) => {
    if (typeof v !== 'string' || !v.trim()) return 'ไม่ระบุ (จ่ายตรง)';
    return v.trim();
  };

  const specs: AuditFieldSpec[] = [
    { label: 'วันที่', before: before?.date, after: after.date },
    { label: 'ประเภท', before: before?.entryType, after: after.entryType, format: formatEntryType },
    { label: 'หมวดหมู่', before: before?.categoryId, after: after.categoryId, format: formatCategory },
    { label: 'รายการ', before: before?.description, after: after.description },
    { label: 'จำนวนหน่วย', before: before?.quantity, after: after.quantity },
    { label: 'จำนวนเงิน (บาท)', before: before?.amount, after: after.amount },
    {
      label: 'ฝ่ายที่จ่าย',
      before: before ? before.paidBy ?? null : '—',
      after: after.paidBy ?? null,
      format: (v) => (v === '—' ? '—' : formatPaidBy(v)),
    },
  ];

  if (extra && (extra.payerBefore !== undefined || extra.payerAfter !== undefined)) {
    specs.push({
      label: 'ผู้สำรองจ่าย',
      before: before ? extra.payerBefore ?? null : '—',
      after: extra.payerAfter ?? null,
      format: (v) => (v === '—' ? '—' : formatPayer(v)),
    });
  }

  return diffFields(specs);
}

export function diffWalletTransfer(
  before: Partial<FaWalletTransfer> | null,
  after: Partial<FaWalletTransfer>,
): FaAuditDiffItem[] {
  const formatDir = (v: unknown) => {
    if (typeof v !== 'string' || !v) return '—';
    return (
      WALLET_TRANSFER_DIRECTION_LABEL[v as keyof typeof WALLET_TRANSFER_DIRECTION_LABEL] ?? v
    );
  };
  return diffFields([
    { label: 'วันที่', before: before?.transferDate, after: after.transferDate },
    { label: 'ประเภทโอนย้าย', before: before?.direction, after: after.direction, format: formatDir },
    { label: 'จำนวนเงิน (บาท)', before: before?.amount, after: after.amount },
    { label: 'รายละเอียด', before: before?.description, after: after.description },
    { label: 'หมายเหตุ', before: before?.note, after: after.note },
  ]);
}

function formatLandArea(deal?: Partial<FaLandDeal> | null): string {
  if (!deal) return '—';
  const r = deal.areaRai ?? 0;
  const n = deal.areaNgan ?? 0;
  const w = deal.areaSqWah ?? 0;
  if (r === 0 && n === 0 && w === 0) return '0-0-0';
  return `${r}-${n}-${w} ไร่-งาน-ตร.ว.`;
}

function formatLandSale(sale?: FaLandSaleInfo | null): string {
  if (!sale || !sale.soldTo) return 'ยังไม่ขาย';
  return `ขายให้ ${sale.soldTo} (${formatMoney(sale.salePrice)} บาท)`;
}

export function diffLandDeal(
  before: Partial<FaLandDeal> | null,
  after: Partial<FaLandDeal>,
): FaAuditDiffItem[] {
  const formatStatus = (v: unknown) => {
    if (typeof v !== 'string' || !v) return '—';
    return LAND_DEAL_STATUS_LABEL[v as keyof typeof LAND_DEAL_STATUS_LABEL] ?? v;
  };

  return diffFields([
    { label: 'วันที่ทำรายการ', before: before?.dealDate, after: after.dealDate },
    { label: 'โครงการที่ดิน', before: before?.projectZone, after: after.projectZone },
    { label: 'เลขโฉนด', before: before?.titleDeedNo, after: after.titleDeedNo },
    { label: 'เจ้าของเดิม', before: before?.previousOwner, after: after.previousOwner },
    { label: 'ผู้ซื้อ', before: before?.buyerName, after: after.buyerName },
    {
      label: 'เนื้อที่',
      before: before ? formatLandArea(before) : '—',
      after: formatLandArea(after),
    },
    { label: 'ราคาซื้อ (บาท)', before: before?.purchasePrice, after: after.purchasePrice },
    { label: 'เงินมัดจำ (บาท)', before: before?.depositAmount, after: after.depositAmount },
    { label: 'ค่าโอน/ภาษี (บาท)', before: before?.transferFeeTax, after: after.transferFeeTax },
    { label: 'รวมค่าใช้จ่าย (บาท)', before: before?.totalExpense, after: after.totalExpense },
    { label: 'สถานะ', before: before?.status, after: after.status, format: formatStatus },
    {
      label: 'สถานะการขายต่อ',
      before: before ? formatLandSale(before.sale) : '—',
      after: formatLandSale(after.sale),
    },
    { label: 'หมายเหตุ', before: before?.notes, after: after.notes },
  ]);
}

export function diffFleetLog(
  before: Partial<FaFleetLog> | null,
  after: Partial<FaFleetLog>,
): FaAuditDiffItem[] {
  return diffFields([
    { label: 'วันที่วิ่งงาน', before: before?.workDate, after: after.workDate },
    { label: 'รถ/เครื่องจักร', before: before?.assetNameSnapshot, after: after.assetNameSnapshot },
    { label: 'คนขับ', before: before?.driverName, after: after.driverName },
    { label: 'จำนวนวันทำงาน', before: before?.workDays, after: after.workDays },
    { label: 'ค่า OT (บาท)', before: before?.otAmount, after: after.otAmount },
    { label: 'รายรับงานรถ (บาท)', before: before?.incomeAmount, after: after.incomeAmount },
    { label: 'ต้นทุนรวม (บาท)', before: before?.totalCost, after: after.totalCost },
  ]);
}

export function diffEmployee(
  before: Partial<FaEmployee> | null,
  after: Partial<FaEmployee>,
): FaAuditDiffItem[] {
  const formatEmpType = (v: unknown) => {
    if (typeof v !== 'string' || !v) return '—';
    return EMPLOYEE_TYPE_LABEL[v as keyof typeof EMPLOYEE_TYPE_LABEL] ?? v;
  };
  const formatInactive = (v: unknown) => {
    if (v === undefined || v === null) return '—';
    return v ? 'พักงาน/ปิดใช้งาน' : 'ทำงานปกติ';
  };
  return diffFields([
    { label: 'ชื่อพนักงาน', before: before?.name, after: after.name },
    { label: 'ประเภทพนักงาน', before: before?.type, after: after.type, format: formatEmpType },
    { label: 'อัตราค่าจ้าง (บาท)', before: before?.basePay, after: after.basePay },
    { label: 'สถานะ', before: before?.inactive, after: after.inactive, format: formatInactive },
  ]);
}

export function diffFleetAsset(
  before: Partial<FaFleetAsset> | null,
  after: Partial<FaFleetAsset>,
): FaAuditDiffItem[] {
  const formatInactive = (v: unknown) => {
    if (v === undefined || v === null) return '—';
    return v ? 'หยุดใช้งาน' : 'ใช้งานปกติ';
  };
  return diffFields([
    { label: 'ชื่อรถ/เครื่องจักร', before: before?.name, after: after.name },
    { label: 'ค่าเช่า/ต้นทุนต่อวัน (บาท)', before: before?.dailyRate, after: after.dailyRate },
    { label: 'สถานะ', before: before?.inactive, after: after.inactive, format: formatInactive },
  ]);
}

export function diffReimbPayer(
  before: Partial<FaReimbPayer> | null,
  after: Partial<FaReimbPayer>,
): FaAuditDiffItem[] {
  const formatInactive = (v: unknown) => {
    if (v === undefined || v === null) return '—';
    return v ? 'ปิดใช้งาน' : 'ใช้งานปกติ';
  };
  return diffFields([
    { label: 'ชื่อผู้สำรองจ่าย', before: before?.name, after: after.name },
    { label: 'สถานะ', before: before?.inactive, after: after.inactive, format: formatInactive },
  ]);
}

export function diffCategory(
  before: Partial<FaCategory> | null,
  after: Partial<FaCategory>,
): FaAuditDiffItem[] {
  const formatKind = (v: unknown) => {
    if (typeof v !== 'string' || !v) return '—';
    return CATEGORY_KIND_LABEL[v as keyof typeof CATEGORY_KIND_LABEL] ?? v;
  };
  const formatArchived = (v: unknown) => {
    if (v === undefined || v === null) return '—';
    return v ? 'เก็บเข้ากรุ' : 'ใช้งานปกติ';
  };
  return diffFields([
    { label: 'ชื่อหมวดหมู่', before: before?.name, after: after.name },
    { label: 'ประเภทหมวดหมู่', before: before?.kind, after: after.kind, format: formatKind },
    { label: 'สถานะหมวดหมู่', before: before?.archived, after: after.archived, format: formatArchived },
  ]);
}

export function buildAuditAction(module: AuditModule, operation: AuditOperation): string {
  return `fa:${module}:${operation}`;
}

export function serializeAuditDetails(meta: AuditDetailsPayload): string {
  const moduleLabel = AUDIT_MODULE_LABEL[meta.module];
  const opLabel = AUDIT_OPERATION_LABEL[meta.operation];
  const diffPreview = meta.changes
    .slice(0, 4)
    .map((c) => `${c.field}: "${c.before}" → "${c.after}"`)
    .join(', ');
  const moreSuffix = meta.changes.length > 4 ? ` (+อีก ${meta.changes.length - 4} รายการ)` : '';
  const detailSuffix = diffPreview
    ? ` — ${diffPreview}${moreSuffix}`
    : meta.summary
      ? ` — ${meta.summary}`
      : '';

  const headline = `[${moduleLabel}] ${opLabel} ${meta.entityLabel}${detailSuffix}`;
  const jsonPayload = JSON.stringify({
    v: 1,
    module: meta.module,
    operation: meta.operation,
    entityLabel: meta.entityLabel,
    entityId: meta.entityId,
    summary: meta.summary,
    actorUsername: meta.actorUsername,
    actorRole: meta.actorRole,
    changes: meta.changes,
  });

  return `${headline}${FA_AUDIT_MARKER}${jsonPayload}`;
}

export function parseAuditLogRow(row: AdminLogRowLike): FaAuditLog | null {
  if (!row?.id || typeof row.action !== 'string' || !row.action.startsWith('fa:')) {
    return null;
  }
  const parts = row.action.split(':');
  const rawModule = parts[1] ?? '';
  const rawOperation = parts[2] ?? '';
  if (!VALID_MODULES.has(rawModule) || !VALID_OPERATIONS.has(rawOperation)) {
    return null;
  }

  const module = rawModule as AuditModule;
  const operation = rawOperation as AuditOperation;
  const createdAt =
    typeof row.created_at === 'string' && row.created_at.trim()
      ? row.created_at
      : new Date().toISOString();
  const timestampLabel =
    typeof row.timestamp === 'string' && row.timestamp.trim()
      ? row.timestamp
      : formatBangkokTimestamp(createdAt);
  const adminId = row.admin_id?.trim() || 'unknown';
  const adminName = row.admin_name?.trim() || 'ไม่ทราบผู้ใช้งาน';

  const rawDetails = row.details ?? '';
  const markerIdx = rawDetails.indexOf(FA_AUDIT_MARKER);
  if (markerIdx >= 0) {
    const jsonPart = rawDetails.slice(markerIdx + FA_AUDIT_MARKER.length).trim();
    try {
      const parsed = JSON.parse(jsonPart) as Partial<AuditDetailsPayload>;
      const safeChanges = Array.isArray(parsed.changes)
        ? parsed.changes
            .filter(
              (c): c is FaAuditDiffItem =>
                Boolean(c) &&
                typeof c.field === 'string' &&
                typeof c.before === 'string' &&
                typeof c.after === 'string',
            )
            .map((c) => ({ field: c.field, before: c.before, after: c.after }))
        : [];

      return {
        id: row.id,
        createdAt,
        timestampLabel,
        adminId,
        adminName,
        actorUsername: typeof parsed.actorUsername === 'string' ? parsed.actorUsername : undefined,
        actorRole: typeof parsed.actorRole === 'string' ? parsed.actorRole : undefined,
        module,
        operation,
        entityLabel:
          typeof parsed.entityLabel === 'string' && parsed.entityLabel.trim()
            ? parsed.entityLabel
            : rawDetails.slice(0, markerIdx).trim() || AUDIT_MODULE_LABEL[module],
        entityId: typeof parsed.entityId === 'string' ? parsed.entityId : undefined,
        summary: typeof parsed.summary === 'string' ? parsed.summary : undefined,
        changes: safeChanges,
      };
    } catch {
      // Fall through to plain-text fallback below
    }
  }

  const fallbackText =
    markerIdx >= 0 ? rawDetails.slice(0, markerIdx).trim() : rawDetails.trim();

  return {
    id: row.id,
    createdAt,
    timestampLabel,
    adminId,
    adminName,
    module,
    operation,
    entityLabel: fallbackText || AUDIT_MODULE_LABEL[module],
    summary: fallbackText || undefined,
    changes: [],
  };
}

export function filterAuditLogs(logs: FaAuditLog[], filter: AuditLogFilter): FaAuditLog[] {
  const q = (filter.query ?? '').trim().toLowerCase();
  const wantModule = filter.module && filter.module !== 'all' ? filter.module : null;
  const wantOp = filter.operation && filter.operation !== 'all' ? filter.operation : null;
  const wantMonth = filter.monthKey?.trim() || null;

  return logs.filter((log) => {
    if (wantModule && log.module !== wantModule) return false;
    if (wantOp && log.operation !== wantOp) return false;
    if (wantMonth && getBangkokMonthKey(log.createdAt) !== wantMonth) return false;
    if (!q) return true;

    const haystacks = [
      log.adminName,
      log.actorUsername ?? '',
      log.entityLabel,
      log.summary ?? '',
      AUDIT_MODULE_LABEL[log.module],
      AUDIT_OPERATION_LABEL[log.operation],
      ...log.changes.flatMap((c) => [c.field, c.before, c.after]),
    ];
    return haystacks.some((item) => item.toLowerCase().includes(q));
  });
}
