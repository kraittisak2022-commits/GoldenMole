import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveSession, clearSession } from '../auth/session';

const { insertMock, selectOrderLimitMock, fromMock, state } = vi.hoisted(() => {
  const insertFn = vi.fn();
  const limitFn = vi.fn();
  const orderFn = vi.fn(() => ({ limit: limitFn }));
  const likeFn = vi.fn(() => ({ order: orderFn }));
  const selectFn = vi.fn(() => ({ like: likeFn }));
  const fromFn = vi.fn(() => ({
    insert: insertFn,
    select: selectFn,
  }));
  return {
    insertMock: insertFn,
    selectOrderLimitMock: { selectFn, likeFn, orderFn, limitFn },
    fromMock: fromFn,
    state: { hasSupabaseConfig: true },
  };
});

vi.mock('../lib/supabase', () => ({
  get hasSupabaseConfig() {
    return state.hasSupabaseConfig;
  },
  supabase: {
    from: fromMock,
  },
}));

import {
  clearLocalAuditFallback,
  listAuditLogs,
  recordAuditLog,
} from './auditLogs';

describe('auditLogs data service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.hasSupabaseConfig = true;
    clearSession();
    clearLocalAuditFallback();
  });

  it('records actor from active session and persists structured diff into admin_logs', async () => {
    saveSession({
      id: 'adm-smile',
      username: 'smile',
      displayName: 'ADMIN Smile',
      role: 'Admin',
      loginAt: new Date().toISOString(),
    });
    insertMock.mockResolvedValueOnce({ error: null });

    const created = await recordAuditLog({
      module: 'payroll',
      operation: 'update',
      entityLabel: 'ลุงทองดี (วันที่ 2026-11-16)',
      entityId: 'emp-1:2026-11-16',
      changes: [{ field: 'ค่าแรง/สถานะ', before: '600', after: 'ลา' }],
    });

    expect(created).not.toBeNull();
    expect(created?.adminName).toBe('ADMIN Smile');
    expect(created?.adminId).toBe('adm-smile');
    expect(fromMock).toHaveBeenCalledWith('admin_logs');
    expect(insertMock).toHaveBeenCalledTimes(1);

    const payload = insertMock.mock.calls[0][0] as Record<string, unknown>;
    expect(payload.admin_id).toBe('adm-smile');
    expect(payload.admin_name).toBe('ADMIN Smile');
    expect(payload.action).toBe('fa:payroll:update');
    expect(String(payload.details)).toContain('ค่าแรง/สถานะ: "600" → "ลา"');
  });

  it('skips recording no-op updates when changes are empty and summary is absent', async () => {
    const res = await recordAuditLog({
      module: 'ledger',
      operation: 'update',
      entityLabel: 'ค่าปูน',
      changes: [],
    });

    expect(res).toBeNull();
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('falls back to localStorage without throwing if Supabase insert fails, and merges on listAuditLogs', async () => {
    saveSession({
      id: 'adm-gop',
      username: 'gop',
      displayName: 'DEV Gop',
      role: 'SuperAdmin',
      loginAt: new Date().toISOString(),
    });
    insertMock.mockResolvedValueOnce({ error: { message: 'network down' } });

    const localEntry = await recordAuditLog({
      module: 'land',
      operation: 'update',
      entityLabel: 'โฉนด 4303',
      changes: [{ field: 'สถานะ', before: 'มัดจำแล้ว', after: 'โอนเสร็จสิ้น' }],
    });
    expect(localEntry).not.toBeNull();

    selectOrderLimitMock.limitFn.mockResolvedValueOnce({
      data: [
        {
          id: 'falog-remote-1',
          admin_id: 'adm-smile',
          admin_name: 'ADMIN Smile',
          action: 'fa:land:create',
          details:
            '[ซื้อขายที่ดิน] เพิ่มข้อมูล โฉนด 9999\n__fa_audit__:{"v":1,"module":"land","operation":"create","entityLabel":"โฉนด 9999","changes":[{"field":"ราคาซื้อ (บาท)","before":"—","after":"900,000"}]}',
          timestamp: '1/12/2569 10:00:00',
          created_at: '2026-12-01T03:00:00.000Z',
        },
      ],
      error: null,
    });

    const logs = await listAuditLogs({ module: 'land', limit: 50 });
    expect(selectOrderLimitMock.likeFn).toHaveBeenCalledWith('action', 'fa:land:%');
    expect(logs).toHaveLength(2);
    expect(logs[0].entityLabel).toBe('โฉนด 4303');
    expect(logs[1].entityLabel).toBe('โฉนด 9999');
  });
});
