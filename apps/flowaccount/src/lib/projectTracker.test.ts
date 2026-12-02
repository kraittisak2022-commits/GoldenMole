import { describe, expect, it } from 'vitest';
import type { FaCategory, FaLedgerEntry, FaReimbursement } from '../types';
import { buildProjectPortfolio } from './projectTracker';

describe('buildProjectPortfolio', () => {
  const categories: FaCategory[] = [
    { id: 'cat-ban-pkang', name: 'บ้านพี่กั้ง', kind: 'expense', archived: false, sortOrder: 190 },
    { id: 'cat-tansa', name: 'โครงการต้นสา', kind: 'expense', archived: false, sortOrder: 260 },
    { id: 'cat-mae-suk', name: 'แม่สุข', kind: 'expense', archived: false, sortOrder: 200 },
    { id: 'cat-fuel', name: 'น้ำมัน', kind: 'expense', archived: false, sortOrder: 180 },
  ];

  const ledgerEntries: FaLedgerEntry[] = [
    {
      id: 'l-1',
      date: '2026-10-29',
      description: 'ตู้ไฟชั่วคราว',
      categoryId: 'cat-ban-pkang',
      entryType: 'expense',
      quantity: 1,
      amount: 7500,
      paidBy: 'A',
      source: 'manual',
    },
    {
      id: 'l-2',
      date: '2026-10-30',
      description: 'สายไฟ VCT',
      categoryId: 'cat-ban-pkang',
      entryType: 'expense',
      quantity: 1,
      amount: 5200,
      paidBy: 'AB',
      source: 'manual',
    },
    {
      id: 'l-3',
      date: '2026-10-17',
      description: 'รดน้ำต้นไม้',
      categoryId: 'cat-mae-suk',
      entryType: 'expense',
      quantity: 1,
      amount: 600,
      paidBy: 'A',
      source: 'manual',
    },
    {
      id: 'l-4',
      date: '2026-12-02',
      description: 'ค่าจ้างพ่อรดน้ำ',
      categoryId: 'cat-mae-suk',
      entryType: 'expense',
      quantity: 1,
      amount: 300,
      paidBy: 'B',
      source: 'reimbursement',
      sourceId: 'reimb-repaid-1',
    },
    {
      id: 'l-fuel',
      date: '2026-11-05',
      description: 'เติมดีเซล',
      categoryId: 'cat-fuel',
      entryType: 'expense',
      quantity: 1,
      amount: 3000,
      source: 'manual',
    },
  ];

  const reimbursements: FaReimbursement[] = [
    // Already moved to ledger (has ledgerEntryId) -> MUST NOT double count
    {
      id: 'reimb-repaid-1',
      date: '2026-12-02',
      payerName: 'ตาเปลี่ยน',
      description: 'ค่าจ้างพ่อรดน้ำ',
      quantity: 1,
      amount: 300,
      status: 'approved',
      approvedCategoryId: 'cat-mae-suk',
      ledgerEntryId: 'l-4',
      repaidAt: '2026-12-02T01:00:00Z',
    },
    // Approved for โครงการต้นสา but NOT yet repaid -> MUST be included as unpaidReimbExpense
    {
      id: 'reimb-unpaid-tansa',
      date: '2026-11-23',
      payerName: 'น้าปุ้ม',
      description: 'ค่าตัดหญ้าแปลงทดลองฉำฉา',
      quantity: 4,
      amount: 2400,
      status: 'approved',
      approvedCategoryId: 'cat-tansa',
      ledgerEntryId: null,
      receiptUrl: 'https://example.com/r1.jpg',
    },
  ];

  it('aggregates cumulative multi-month spending per project without double-counting repaid reimbursements', () => {
    const portfolio = buildProjectPortfolio({
      categories,
      ledgerEntries,
      reimbursements,
      period: { mode: 'all' },
      sortBy: 'spent_desc',
    });

    // Only the 3 project categories are included (not น้ำมัน)
    expect(portfolio.projects.map((p) => p.category.name)).toEqual([
      'บ้านพี่กั้ง',
      'โครงการต้นสา',
      'แม่สุข',
    ]);

    expect(portfolio.projects[0]).toMatchObject({
      totalSpent: 12700,
      paidExpense: 12700,
      unpaidReimbExpense: 0,
      itemCount: 2,
    });

    expect(portfolio.projects[1]).toMatchObject({
      totalSpent: 2400,
      paidExpense: 0,
      unpaidReimbExpense: 2400,
      itemCount: 1,
    });

    // แม่สุข spans Oct (600) + Dec (300) = 900, and reimb-repaid-1 is NOT double-counted
    expect(portfolio.projects[2]).toMatchObject({
      totalSpent: 900,
      paidExpense: 900,
      unpaidReimbExpense: 0,
      itemCount: 2,
      firstDate: '2026-10-17',
      lastDate: '2026-12-02',
    });
    expect(portfolio.projects[2].monthlyBreakdown).toEqual([
      { monthKey: '2026-10', expense: 600, income: 0, count: 1 },
      { monthKey: '2026-12', expense: 300, income: 0, count: 1 },
    ]);

    expect(portfolio.totals.grandTotalSpent).toBe(16000);
    expect(portfolio.totals.grandPaidExpense).toBe(13600);
    expect(portfolio.totals.grandUnpaidReimbExpense).toBe(2400);
  });

  it('filters project spending by month or year while keeping all active projects visible', () => {
    const octOnly = buildProjectPortfolio({
      categories,
      ledgerEntries,
      reimbursements,
      period: { mode: 'month', monthKey: '2026-10' },
      sortBy: 'name_asc',
    });

    const byName = new Map(octOnly.projects.map((p) => [p.category.name, p.totalSpent]));
    expect(byName.get('โครงการต้นสา')).toBe(0);
    expect(byName.get('บ้านพี่กั้ง')).toBe(12700);
    expect(byName.get('แม่สุข')).toBe(600);
    expect(octOnly.totals.grandTotalSpent).toBe(13300);
  });
});
