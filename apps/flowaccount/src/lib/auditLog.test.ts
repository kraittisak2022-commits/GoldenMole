import { describe, expect, it } from 'vitest';
import {
  buildAuditAction,
  diffCategory,
  diffEmployee,
  diffFields,
  diffFleetLog,
  diffLandDeal,
  diffLedgerEntry,
  filterAuditLogs,
  formatBangkokTimestamp,
  parseAuditLogRow,
  serializeAuditDetails,
} from './auditLog';
import type { FaCategory, FaLandDeal, FaLedgerEntry } from '../types';

describe('auditLog pure helpers', () => {
  it('formats timestamps in Asia/Bangkok Buddhist Era (dd/mm/yyyy HH:mm:ss)', () => {
    const label = formatBangkokTimestamp('2026-12-02T00:30:05.000Z');
    expect(label).toBe('02/12/2569 07:30:05');
  });

  it('diffFields returns only fields whose formatted values actually changed', () => {
    const changes = diffFields([
      { label: 'ค่าแรง/สถานะ', before: '600', after: 'ลา' },
      { label: 'หมายเหตุ', before: '', after: null },
      { label: 'จำนวนเงิน', before: 3200, after: 3500 },
      { label: 'รับแล้ว', before: false, after: true },
      { label: 'ไม่เปลี่ยน', before: 500, after: 500 },
    ]);

    expect(changes).toEqual([
      { field: 'ค่าแรง/สถานะ', before: '600', after: 'ลา' },
      { field: 'จำนวนเงิน', before: '3,200', after: '3,500' },
      { field: 'รับแล้ว', before: 'ไม่ใช่', after: 'ใช่' },
    ]);
  });

  it('diffLedgerEntry resolves human-readable category names, paidBy, and payer changes', () => {
    const catMap = new Map<string, string>([
      ['cat-fuel', 'น้ำมันรถ'],
      ['cat-repair', 'ซ่อมบำรุง'],
    ]);
    const before: FaLedgerEntry = {
      id: 'led-1',
      date: '2026-11-18',
      description: 'เติมน้ำมันแบ็คโฮ',
      categoryId: 'cat-fuel',
      entryType: 'expense',
      quantity: 1,
      amount: 3200,
      paidBy: null,
      source: 'manual',
    };
    const after: FaLedgerEntry = {
      ...before,
      categoryId: 'cat-repair',
      amount: 3800,
      paidBy: 'AB',
    };

    const changes = diffLedgerEntry(before, after, catMap, {
      payerBefore: null,
      payerAfter: 'เฮียก๊อป',
    });

    expect(changes).toEqual([
      { field: 'หมวดหมู่', before: 'น้ำมันรถ', after: 'ซ่อมบำรุง' },
      { field: 'จำนวนเงิน (บาท)', before: '3,200', after: '3,800' },
      { field: 'ฝ่ายที่จ่าย', before: 'ไม่ระบุ', after: 'A และ B' },
      { field: 'ผู้สำรองจ่าย', before: 'ไม่ระบุ (จ่ายตรง)', after: 'เฮียก๊อป' },
    ]);
  });

  it('diffLandDeal detects price, status, zone, and sale updates', () => {
    const base: FaLandDeal = {
      id: 'land-1',
      dealDate: '2026-11-01',
      projectZone: 'แม่เลียบ',
      previousOwner: 'นายสมชาย',
      location: 'แม่เลียบ',
      titleDeedNo: '4303',
      areaRai: 5,
      areaNgan: 2,
      areaSqWah: 10,
      purchasePrice: 1200000,
      paymentCash: 200000,
      paymentTransfer: 1000000,
      depositCash: 0,
      depositTransfer: 0,
      depositAmount: 0,
      transferFeeTax: 15000,
      totalExpense: 1215000,
      parcels: [],
      buyerName: 'บริษัท',
      status: 'deposited',
      sale: null,
      attachments: [],
      notes: '',
    };
    const updated: FaLandDeal = {
      ...base,
      status: 'transferred',
      purchasePrice: 1250000,
      sale: {
        soldTo: 'คุณวิชัย',
        salePrice: 1600000,
        saleDate: '2026-11-28',
      },
    };

    const changes = diffLandDeal(base, updated);
    expect(changes).toEqual([
      { field: 'ราคาซื้อ (บาท)', before: '1,200,000', after: '1,250,000' },
      { field: 'สถานะ', before: 'มัดจำแล้ว', after: 'โอนเสร็จสิ้น' },
      { field: 'สถานะการขายต่อ', before: 'ยังไม่ขาย', after: 'ขายให้ คุณวิชัย (1,600,000 บาท)' },
    ]);
  });

  it('diffEmployee, diffCategory, and diffFleetLog format domain labels cleanly', () => {
    expect(
      diffEmployee(
        { name: 'ลุงส่ง', type: 'daily', basePay: 450, inactive: false },
        { name: 'ลุงส่ง', type: 'daily_driver', basePay: 500, inactive: false },
      ),
    ).toEqual([
      { field: 'ประเภทพนักงาน', before: 'พนักงานรายวัน (คนงาน)', after: 'พนักงานรายวัน (คนขับรถ)' },
      { field: 'อัตราค่าจ้าง (บาท)', before: '450', after: '500' },
    ]);

    const catBefore: FaCategory = { id: 'c1', name: 'น้ำมัน', kind: 'expense', archived: false, sortOrder: 1 };
    const catAfter: FaCategory = { ...catBefore, archived: true };
    expect(diffCategory(catBefore, catAfter)).toEqual([
      { field: 'สถานะหมวดหมู่', before: 'ใช้งานปกติ', after: 'เก็บเข้ากรุ' },
    ]);

    expect(
      diffFleetLog(
        { workDate: '2026-11-10', assetNameSnapshot: '6 ล้อ', driverName: 'ก้อง', workDays: 1, otAmount: 0, incomeAmount: 2500, totalCost: 1500 },
        { workDate: '2026-11-10', assetNameSnapshot: '6 ล้อ', driverName: 'ก้อง', workDays: 1, otAmount: 300, incomeAmount: 2500, totalCost: 1800 },
      ),
    ).toEqual([
      { field: 'ค่า OT (บาท)', before: '0', after: '300' },
      { field: 'ต้นทุนรวม (บาท)', before: '1,500', after: '1,800' },
    ]);
  });

  it('serializes and round-trips admin_logs rows with structured diff metadata', () => {
    const action = buildAuditAction('payroll', 'update');
    expect(action).toBe('fa:payroll:update');

    const details = serializeAuditDetails({
      module: 'payroll',
      operation: 'update',
      entityLabel: 'ลุงทองดี (วันที่ 2026-11-16)',
      entityId: 'emp-1:2026-11-16',
      actorUsername: 'smile',
      actorRole: 'Admin',
      changes: [{ field: 'ค่าแรง/สถานะ', before: '600', after: 'ลา' }],
    });

    expect(details.split('\n')[0]).toContain('[เงินเดือน] แก้ไขข้อมูล ลุงทองดี (วันที่ 2026-11-16)');
    expect(details.split('\n')[0]).toContain('ค่าแรง/สถานะ: "600" → "ลา"');

    const parsed = parseAuditLogRow({
      id: 'falog-1',
      admin_id: 'adm-1',
      admin_name: 'ADMIN Smile',
      action,
      details,
      timestamp: '2/12/2569 07:30:05',
      created_at: '2026-12-02T00:30:05.000Z',
    });

    expect(parsed).toEqual({
      id: 'falog-1',
      createdAt: '2026-12-02T00:30:05.000Z',
      timestampLabel: '2/12/2569 07:30:05',
      adminId: 'adm-1',
      adminName: 'ADMIN Smile',
      actorUsername: 'smile',
      actorRole: 'Admin',
      module: 'payroll',
      operation: 'update',
      entityLabel: 'ลุงทองดี (วันที่ 2026-11-16)',
      entityId: 'emp-1:2026-11-16',
      summary: undefined,
      changes: [{ field: 'ค่าแรง/สถานะ', before: '600', after: 'ลา' }],
    });
  });

  it('returns null for non-FlowAccount admin_logs rows and filters logs accurately', () => {
    expect(
      parseAuditLogRow({
        id: 'other-1',
        admin_id: 'adm-1',
        admin_name: 'ADMIN Smile',
        action: 'login',
        details: 'เข้าสู่ระบบ',
        timestamp: '2/12/2569 07:00:00',
        created_at: '2026-12-02T00:00:00.000Z',
      }),
    ).toBeNull();

    const sampleLogs = [
      parseAuditLogRow({
        id: '1',
        admin_id: 'adm-1',
        admin_name: 'ADMIN Smile',
        action: 'fa:payroll:update',
        details: serializeAuditDetails({
          module: 'payroll',
          operation: 'update',
          entityLabel: 'ลุงทองดี (2026-11-16)',
          changes: [{ field: 'ค่าแรง/สถานะ', before: '600', after: 'ลา' }],
        }),
        timestamp: '16/11/2569 10:00:00',
        created_at: '2026-11-16T03:00:00.000Z',
      })!,
      parseAuditLogRow({
        id: '2',
        admin_id: 'adm-2',
        admin_name: 'DEV Gop',
        action: 'fa:ledger:create',
        details: serializeAuditDetails({
          module: 'ledger',
          operation: 'create',
          entityLabel: 'เติมน้ำมันแบ็คโฮ',
          changes: [{ field: 'จำนวนเงิน (บาท)', before: '—', after: '3,200' }],
        }),
        timestamp: '2/12/2569 08:00:00',
        created_at: '2026-12-02T01:00:00.000Z',
      })!,
    ];

    expect(filterAuditLogs(sampleLogs, { module: 'payroll' })).toHaveLength(1);
    expect(filterAuditLogs(sampleLogs, { operation: 'create' })).toHaveLength(1);
    expect(filterAuditLogs(sampleLogs, { monthKey: '2026-11' })).toHaveLength(1);
    expect(filterAuditLogs(sampleLogs, { query: 'ลุงทองดี' })).toHaveLength(1);
    expect(filterAuditLogs(sampleLogs, { query: 'DEV Gop' })).toHaveLength(1);
    expect(filterAuditLogs(sampleLogs, { query: '3,200' })).toHaveLength(1);
  });
});
