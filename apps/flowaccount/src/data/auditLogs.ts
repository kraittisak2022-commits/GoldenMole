import { readSession, type FlowAccountSession } from '../auth/session';
import {
  buildAuditAction,
  formatBangkokTimestamp,
  parseAuditLogRow,
  serializeAuditDetails,
  type AdminLogRowLike,
} from '../lib/auditLog';
import { hasSupabaseConfig, supabase } from '../lib/supabase';
import {
  newId,
  type AuditModule,
  type AuditOperation,
  type FaAuditDiffItem,
  type FaAuditLog,
} from '../types';

const LOCAL_FALLBACK_KEY = 'fa_audit_logs_fallback_v1';
const MAX_LOCAL_FALLBACK = 200;
const IS_VITEST_RUNTIME = Boolean(import.meta.env.VITEST || import.meta.env.MODE === 'test');

function canUseRemoteSupabase(): boolean {
  if (!hasSupabaseConfig) return false;
  if (!IS_VITEST_RUNTIME) return true;
  // During Vitest runs, only call supabase.from when explicitly mocked so component tests never hit live Supabase.
  return typeof supabase.from === 'function' && 'mock' in supabase.from;
}

export type AuditActor = Pick<FlowAccountSession, 'id' | 'displayName'> &
  Partial<Pick<FlowAccountSession, 'username' | 'role'>>;

export interface RecordAuditLogInput {
  module: AuditModule;
  operation: AuditOperation;
  entityLabel: string;
  entityId?: string;
  summary?: string;
  changes?: FaAuditDiffItem[];
  actor?: AuditActor | null;
}

export interface ListAuditLogsOptions {
  module?: AuditModule;
  limit?: number;
}

function readLocalFallbackRows(): AdminLogRowLike[] {
  try {
    const raw = localStorage.getItem(LOCAL_FALLBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as AdminLogRowLike[]) : [];
  } catch {
    return [];
  }
}

function appendLocalFallbackRow(row: AdminLogRowLike): void {
  try {
    const current = readLocalFallbackRows().filter((r) => r.id !== row.id);
    const next = [row, ...current].slice(0, MAX_LOCAL_FALLBACK);
    localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota / private mode
  }
}

export function clearLocalAuditFallback(): void {
  try {
    localStorage.removeItem(LOCAL_FALLBACK_KEY);
  } catch {
    // ignore
  }
}

export async function recordAuditLog(input: RecordAuditLogInput): Promise<FaAuditLog | null> {
  const changes = input.changes ?? [];
  const summary = input.summary?.trim() || undefined;

  if (input.operation === 'update' && changes.length === 0 && !summary) {
    return null;
  }

  const session = input.actor ?? readSession();
  const adminId = session?.id?.trim() || 'system';
  const adminName = session?.displayName?.trim() || session?.username?.trim() || 'ไม่ระบุผู้ใช้งาน';
  const now = new Date();
  const createdAt = now.toISOString();
  const timestamp = formatBangkokTimestamp(now);
  const id = newId('falog');
  const action = buildAuditAction(input.module, input.operation);
  const details = serializeAuditDetails({
    module: input.module,
    operation: input.operation,
    entityLabel: input.entityLabel.trim() || 'รายการ',
    entityId: input.entityId,
    summary,
    actorUsername: session?.username,
    actorRole: session?.role,
    changes,
  });

  const row: AdminLogRowLike = {
    id,
    admin_id: adminId,
    admin_name: adminName,
    action,
    details,
    timestamp,
    created_at: createdAt,
  };

  if (canUseRemoteSupabase()) {
    try {
      const { error } = await supabase.from('admin_logs').insert(row);
      if (error) {
        appendLocalFallbackRow(row);
      }
    } catch {
      appendLocalFallbackRow(row);
    }
  } else {
    appendLocalFallbackRow(row);
  }

  return parseAuditLogRow(row);
}

export async function listAuditLogs(opts?: ListAuditLogsOptions): Promise<FaAuditLog[]> {
  const limit = opts?.limit ?? 300;
  const actionPattern = opts?.module ? `fa:${opts.module}:%` : 'fa:%';
  const mergedById = new Map<string, FaAuditLog>();

  if (canUseRemoteSupabase()) {
    try {
      const { data, error } = await supabase
        .from('admin_logs')
        .select('id, admin_id, admin_name, action, details, timestamp, created_at')
        .like('action', actionPattern)
        .order('created_at', { ascending: false })
        .limit(limit);

      if (!error && Array.isArray(data)) {
        for (const raw of data as AdminLogRowLike[]) {
          const parsed = parseAuditLogRow(raw);
          if (parsed) {
            mergedById.set(parsed.id, parsed);
          }
        }
      }
    } catch {
      // Fall back gracefully to local rows below
    }
  }

  for (const localRow of readLocalFallbackRows()) {
    const parsed = parseAuditLogRow(localRow);
    if (!parsed) continue;
    if (opts?.module && parsed.module !== opts.module) continue;
    if (!mergedById.has(parsed.id)) {
      mergedById.set(parsed.id, parsed);
    }
  }

  return Array.from(mergedById.values())
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, limit);
}
