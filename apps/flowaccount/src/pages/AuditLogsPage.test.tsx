import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FaAuditLog } from '../types';

const listAuditLogsMock = vi.fn<() => Promise<FaAuditLog[]>>();

vi.mock('../data/auditLogs', () => ({
  listAuditLogs: (...args: unknown[]) => listAuditLogsMock(...(args as [])),
}));

import AuditLogsPage from './AuditLogsPage';

const SAMPLE_LOGS: FaAuditLog[] = [
  {
    id: 'falog-1',
    createdAt: '2026-12-02T01:15:00.000Z',
    timestampLabel: '2/12/2569 08:15:00',
    adminId: 'adm-1',
    adminName: 'ADMIN Smile',
    actorUsername: 'smile',
    actorRole: 'Admin',
    module: 'payroll',
    operation: 'update',
    entityLabel: 'ลุงทองดี (วันที่ 2026-11-16)',
    changes: [{ field: 'ค่าแรง/สถานะ', before: '600', after: 'ลา' }],
  },
  {
    id: 'falog-2',
    createdAt: '2026-12-02T00:30:00.000Z',
    timestampLabel: '2/12/2569 07:30:00',
    adminId: 'adm-2',
    adminName: 'DEV Gop',
    actorUsername: 'gop',
    actorRole: 'SuperAdmin',
    module: 'land',
    operation: 'update',
    entityLabel: 'โฉนด 4303 (แม่เลียบ)',
    changes: [{ field: 'ราคาซื้อ (บาท)', before: '1,200,000', after: '1,250,000' }],
  },
];

describe('AuditLogsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listAuditLogsMock.mockResolvedValue(SAMPLE_LOGS);
  });

  it('renders who edited, timestamp, and before -> after field diffs', async () => {
    render(<AuditLogsPage />);

    await waitFor(() => {
      expect(screen.getByText('ADMIN Smile')).toBeInTheDocument();
    });

    expect(screen.getByText('2/12/2569 08:15:00')).toBeInTheDocument();
    expect(screen.getByText('ลุงทองดี (วันที่ 2026-11-16)')).toBeInTheDocument();
    expect(screen.getByText('ค่าแรง/สถานะ:')).toBeInTheDocument();
    expect(screen.getByText('600')).toBeInTheDocument();
    expect(screen.getByText('ลา')).toBeInTheDocument();

    expect(screen.getByText('DEV Gop')).toBeInTheDocument();
    expect(screen.getByText('โฉนด 4303 (แม่เลียบ)')).toBeInTheDocument();
  });

  it('filters logs by module and search query', async () => {
    render(<AuditLogsPage />);

    await waitFor(() => {
      expect(screen.getByText('ADMIN Smile')).toBeInTheDocument();
    });

    const moduleSelect = screen.getByLabelText('กรองตามหมวดเมนู');
    fireEvent.change(moduleSelect, { target: { value: 'land' } });

    expect(screen.queryByText('ลุงทองดี (วันที่ 2026-11-16)')).not.toBeInTheDocument();
    expect(screen.getByText('โฉนด 4303 (แม่เลียบ)')).toBeInTheDocument();

    fireEvent.change(moduleSelect, { target: { value: 'all' } });
    const searchInput = screen.getByLabelText('ค้นหาประวัติการแก้ไข');
    fireEvent.change(searchInput, { target: { value: 'ADMIN Smile' } });

    expect(screen.getByText('ลุงทองดี (วันที่ 2026-11-16)')).toBeInTheDocument();
    expect(screen.queryByText('โฉนด 4303 (แม่เลียบ)')).not.toBeInTheDocument();
  });
});
