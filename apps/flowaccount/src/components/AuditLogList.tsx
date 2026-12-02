import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Clock, History, RefreshCw, Search, User, X } from 'lucide-react';
import { listAuditLogs } from '../data/auditLogs';
import { filterAuditLogs } from '../lib/auditLog';
import {
  AUDIT_MODULE_LABEL,
  AUDIT_MODULE_ORDER,
  AUDIT_OPERATION_LABEL,
  type AuditModule,
  type AuditOperation,
  type FaAuditLog,
} from '../types';
import Button from './ui/Button';

interface AuditLogListProps {
  initialModule?: AuditModule | 'all';
  limit?: number;
  compact?: boolean;
}

const OPERATION_BADGE_CLASS: Record<AuditOperation, string> = {
  create: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  update: 'bg-sky-50 text-sky-800 border-sky-200',
  delete: 'bg-rose-50 text-rose-800 border-rose-200',
};

export default function AuditLogList({
  initialModule = 'all',
  limit = 300,
  compact = false,
}: AuditLogListProps) {
  const [logs, setLogs] = useState<FaAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [moduleFilter, setModuleFilter] = useState<AuditModule | 'all'>(initialModule);
  const [operationFilter, setOperationFilter] = useState<AuditOperation | 'all'>('all');
  const [monthKey, setMonthKey] = useState<string>('');
  const [query, setQuery] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    void listAuditLogs({ limit })
      .then((rows) => {
        if (!cancelled) setLogs(rows);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [limit]);

  const handleRefresh = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await listAuditLogs({ limit });
      setLogs(rows);
    } finally {
      setLoading(false);
    }
  }, [limit]);

  const filtered = useMemo(
    () =>
      filterAuditLogs(logs, {
        module: moduleFilter,
        operation: operationFilter,
        monthKey,
        query,
      }),
    [logs, moduleFilter, operationFilter, monthKey, query],
  );

  const counts = useMemo(() => {
    let create = 0;
    let update = 0;
    let del = 0;
    for (const item of filtered) {
      if (item.operation === 'create') create += 1;
      else if (item.operation === 'update') update += 1;
      else if (item.operation === 'delete') del += 1;
    }
    return { total: filtered.length, create, update, delete: del };
  }, [filtered]);

  const hasActiveFilters =
    moduleFilter !== initialModule ||
    operationFilter !== 'all' ||
    monthKey !== '' ||
    query.trim() !== '';

  const resetFilters = () => {
    setModuleFilter(initialModule);
    setOperationFilter('all');
    setMonthKey('');
    setQuery('');
  };

  return (
    <div className="space-y-4">
      {!compact && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-DEFAULT border border-border bg-surface p-3.5">
            <p className="text-xs text-muted">รายการทั้งหมด (ตามตัวกรอง)</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-ink">{counts.total}</p>
          </div>
          <div className="rounded-DEFAULT border border-border bg-surface p-3.5">
            <p className="text-xs text-muted">แก้ไขข้อมูล</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-sky-700">{counts.update}</p>
          </div>
          <div className="rounded-DEFAULT border border-border bg-surface p-3.5">
            <p className="text-xs text-muted">เพิ่มข้อมูล</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-emerald-700">
              {counts.create}
            </p>
          </div>
          <div className="rounded-DEFAULT border border-border bg-surface p-3.5">
            <p className="text-xs text-muted">ลบข้อมูล</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-rose-700">{counts.delete}</p>
          </div>
        </div>
      )}

      <div className="rounded-DEFAULT border border-border bg-surface p-3.5">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search
              size={16}
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="ค้นหาประวัติการแก้ไข"
              placeholder="ค้นหาผู้แก้ไข, ชื่อรายการ, ฟิลด์, ค่าเดิม หรือค่าใหม่..."
              className="min-h-11 w-full rounded-DEFAULT border border-border bg-white pl-9 pr-3 text-base sm:text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <select
              value={moduleFilter}
              onChange={(e) => setModuleFilter(e.target.value as AuditModule | 'all')}
              aria-label="กรองตามหมวดเมนู"
              className="min-h-11 w-full rounded-DEFAULT border border-border bg-white px-3 text-base sm:text-sm text-ink focus:border-accent focus:outline-none"
            >
              <option value="all">ทุกหมวดเมนู</option>
              {AUDIT_MODULE_ORDER.map((m) => (
                <option key={m} value={m}>
                  {AUDIT_MODULE_LABEL[m]}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={operationFilter}
              onChange={(e) => setOperationFilter(e.target.value as AuditOperation | 'all')}
              aria-label="กรองตามประเภทการกระทำ"
              className="min-h-11 w-full rounded-DEFAULT border border-border bg-white px-3 text-base sm:text-sm text-ink focus:border-accent focus:outline-none"
            >
              <option value="all">ทุกการกระทำ</option>
              <option value="update">แก้ไขข้อมูล</option>
              <option value="create">เพิ่มข้อมูล</option>
              <option value="delete">ลบข้อมูล</option>
            </select>
          </div>

          <div className="flex items-center gap-2 md:col-span-3">
            <input
              type="month"
              value={monthKey}
              onChange={(e) => setMonthKey(e.target.value)}
              aria-label="กรองตามเดือนที่แก้ไข"
              className="min-h-11 min-w-0 flex-1 rounded-DEFAULT border border-border bg-white px-3 text-base sm:text-sm text-ink focus:border-accent focus:outline-none"
            />
            {hasActiveFilters && (
              <Button
                variant="ghost"
                onClick={resetFilters}
                aria-label="ล้างตัวกรอง"
                title="ล้างตัวกรอง"
                className="px-2.5"
              >
                <X size={16} aria-hidden />
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() => void handleRefresh()}
              disabled={loading}
              aria-label="รีเฟรชประวัติการแก้ไข"
              className="px-3"
            >
              <RefreshCw size={15} aria-hidden className={loading ? 'animate-spin' : ''} />
              <span className="hidden lg:inline">รีเฟรช</span>
            </Button>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-DEFAULT border border-border bg-surface">
        {loading ? (
          <div className="p-8 text-center text-sm text-muted">กำลังโหลดประวัติการแก้ไข...</div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 p-10 text-center">
            <History size={28} aria-hidden className="text-muted" />
            <p className="text-sm font-medium text-ink">ไม่พบประวัติการแก้ไขตามเงื่อนไขที่เลือก</p>
            <p className="text-xs text-muted">
              ทุกครั้งที่มีการเพิ่ม แก้ไข หรือลบข้อมูล ระบบจะบันทึกชื่อผู้แก้ไข เวลา และค่าเดิม →
              ค่าใหม่ไว้ที่นี่โดยอัตโนมัติ
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-muted">
                  <th className="whitespace-nowrap px-4 py-3">วัน-เวลาที่แก้ไข</th>
                  <th className="whitespace-nowrap px-4 py-3">ผู้แก้ไข</th>
                  <th className="px-4 py-3">หมวด / รายการ</th>
                  <th className="px-4 py-3">รายละเอียดการเปลี่ยนแปลง (ค่าเดิม → ค่าใหม่)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((log) => (
                  <tr key={log.id} className="align-top hover:bg-slate-50/60">
                    <td className="whitespace-nowrap px-4 py-3.5 text-xs text-muted tabular-nums">
                      <div className="inline-flex items-center gap-1.5 font-medium text-ink">
                        <Clock size={13} aria-hidden className="text-muted" />
                        <span>{log.timestampLabel}</span>
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700">
                          <User size={14} aria-hidden />
                        </span>
                        <div>
                          <p className="font-medium text-ink">{log.adminName}</p>
                          {(log.actorUsername || log.actorRole) && (
                            <p className="text-xs text-muted">
                              {log.actorUsername ? `@${log.actorUsername}` : ''}
                              {log.actorUsername && log.actorRole ? ' · ' : ''}
                              {log.actorRole ?? ''}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center rounded border border-border bg-slate-50 px-2 py-0.5 text-xs font-medium text-ink">
                          {AUDIT_MODULE_LABEL[log.module]}
                        </span>
                        <span
                          className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium ${OPERATION_BADGE_CLASS[log.operation]}`}
                        >
                          {AUDIT_OPERATION_LABEL[log.operation]}
                        </span>
                      </div>
                      <p className="mt-1.5 font-medium text-ink">{log.entityLabel}</p>
                    </td>

                    <td className="px-4 py-3.5">
                      {log.changes.length > 0 ? (
                        <ul className="space-y-1.5">
                          {log.changes.map((change, idx) => (
                            <li
                              key={`${log.id}-${change.field}-${idx}`}
                              className="flex flex-wrap items-center gap-1.5 text-xs leading-relaxed"
                            >
                              <span className="font-medium text-ink">{change.field}:</span>
                              <span className="rounded border border-rose-200/80 bg-rose-50 px-1.5 py-0.5 text-rose-900 line-through">
                                {change.before}
                              </span>
                              <ArrowRight size={13} aria-hidden className="shrink-0 text-muted" />
                              <span className="rounded border border-emerald-200/80 bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-900">
                                {change.after}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      {log.summary && (
                        <p
                          className={`text-xs text-muted ${log.changes.length > 0 ? 'mt-1.5' : ''}`}
                        >
                          {log.summary}
                        </p>
                      )}
                      {log.changes.length === 0 && !log.summary && (
                        <span className="text-xs text-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
