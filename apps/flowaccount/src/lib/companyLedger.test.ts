import { describe, expect, it } from 'vitest';
import type { FaLedgerEntry, FaReimbursement } from '../types';
import { applyPayerToSourceId } from './ledgerPayer';
import { buildCompanyLedgerTimeline, classifyCompanyCashEntry } from './companyLedger';

describe('companyLedger', () => {
  const repaidClaim: FaReimbursement = {
    id: 'reimb-repaid',
    date: '2026-10-12',
    payerId: 'payer-1',
    payerName: 'พี่เก๋',
    description: 'ค่าอาหารทีมงาน',
    quantity: 1,
    amount: 5000,
    status: 'approved',
    ledgerEntryId: 'led-reimb-1',
    repaidAt: '2026-10-15T10:00:00Z',
    repaymentProofUrl: 'transfer',
  };

  const unpaidClaim: FaReimbursement = {
    id: 'reimb-led-led-unpaid',
    date: '2026-10-14',
    payerId: 'payer-2',
    payerName: 'ก้อปปี้',
    description: 'ซื้อสายไฟ (ยังไม่จ่ายคืน)',
    quantity: 1,
    amount: 3000,
    status: 'approved',
    ledgerEntryId: 'led-unpaid',
    repaidAt: null,
    repaymentProofUrl: null,
  };

  const payerContext = {
    reimbursementsById: new Map([
      [repaidClaim.id, repaidClaim],
      [unpaidClaim.id, unpaidClaim],
    ]),
    reimbursementsByLedgerId: new Map([
      ['led-reimb-1', repaidClaim],
      ['led-unpaid', unpaidClaim],
    ]),
  };

  it('includes income, company-direct expenses, repaid reimbursements, payroll, and fleet while excluding unpaid payer advances', () => {
    const entries: FaLedgerEntry[] = [
      {
        id: 'led-inc',
        date: '2026-10-01',
        description: 'รับโอนจากบริษัท',
        categoryId: 'cat-income',
        entryType: 'income',
        quantity: 1,
        amount: 1000000,
        source: 'manual',
      },
      {
        id: 'led-direct',
        date: '2026-10-05',
        description: 'ซื้อน้ำมันคลัง',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 1,
        amount: 500000,
        source: 'manual',
      },
      {
        id: 'led-reimb-1',
        date: '2026-10-12',
        description: 'ค่าอาหารทีมงาน',
        categoryId: 'cat-food',
        entryType: 'expense',
        quantity: 1,
        amount: 5000,
        source: 'reimbursement',
        sourceId: 'reimb-repaid',
      },
      {
        id: 'led-unpaid',
        date: '2026-10-14',
        description: 'ซื้อสายไฟ (ยังไม่จ่ายคืน)',
        categoryId: 'cat-general',
        entryType: 'expense',
        quantity: 1,
        amount: 3000,
        source: 'manual',
        sourceId: applyPayerToSourceId(null, { payerId: 'payer-2', payerName: 'ก้อปปี้' }),
      },
      {
        id: 'led-payroll',
        date: '2026-10-15',
        description: 'ค่าแรงคนงาน งวด 1',
        categoryId: 'cat-salary',
        entryType: 'expense',
        quantity: 10,
        amount: 300000,
        source: 'payroll',
        sourceId: 'payroll-live:2026-10:1-15',
      },
      {
        id: 'led-fleet',
        date: '2026-10-15',
        description: 'ต้นทุนรถขุด งวด 1',
        categoryId: 'cat-excavator',
        entryType: 'expense',
        quantity: 1,
        amount: 95000,
        source: 'fleet',
        sourceId: 'excavator-live:2026-10:1-15',
      },
    ];

    expect(classifyCompanyCashEntry(entries[0], payerContext)).toEqual({
      included: true,
      origin: 'income',
      payerName: null,
    });
    expect(classifyCompanyCashEntry(entries[1], payerContext)).toEqual({
      included: true,
      origin: 'company_direct',
      payerName: null,
    });
    expect(classifyCompanyCashEntry(entries[2], payerContext)).toEqual({
      included: true,
      origin: 'reimbursement_repaid',
      payerName: 'พี่เก๋',
    });
    expect(classifyCompanyCashEntry(entries[3], payerContext)).toEqual({
      included: false,
      origin: null,
      payerName: 'ก้อปปี้',
    });
    expect(classifyCompanyCashEntry(entries[4], payerContext)).toEqual({
      included: true,
      origin: 'payroll',
      payerName: null,
    });
    expect(classifyCompanyCashEntry(entries[5], payerContext)).toEqual({
      included: true,
      origin: 'fleet',
      payerName: null,
    });
  });

  it('rolls closing balance continuously month-to-month across empty months, computes running balances, and tracks variance/drift', () => {
    const entries: FaLedgerEntry[] = [
      // Month 1 (2026-10): +1,000,000 - 900,000 = 100,000 (plus 3,000 excluded unpaid advance)
      {
        id: 'led-oct-inc',
        date: '2026-10-01',
        description: 'รับเงินงบเดือน ต.ค.',
        categoryId: 'cat-income',
        entryType: 'income',
        quantity: 1,
        amount: 1000000,
        source: 'manual',
      },
      {
        id: 'led-oct-exp-1',
        date: '2026-10-05',
        description: 'ซื้อน้ำมัน',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 1,
        amount: 600000,
        source: 'manual',
      },
      {
        id: 'led-unpaid',
        date: '2026-10-14',
        description: 'ซื้อสายไฟ (ยังไม่จ่ายคืน)',
        categoryId: 'cat-general',
        entryType: 'expense',
        quantity: 1,
        amount: 3000,
        source: 'manual',
        sourceId: applyPayerToSourceId(null, { payerId: 'payer-2', payerName: 'ก้อปปี้' }),
      },
      {
        id: 'led-oct-exp-2',
        date: '2026-10-20',
        description: 'ค่าแรงคนงาน',
        categoryId: 'cat-salary',
        entryType: 'expense',
        quantity: 1,
        amount: 300000,
        source: 'payroll',
      },
      // Month 2 (2026-11): empty month -> carries 100,000 straight through to 2026-12!
      // Month 3 (2026-12): Opening 100,000 + Income 500,000 - Expense 350,000 = 250,000
      {
        id: 'led-dec-inc',
        date: '2026-12-01',
        description: 'รับเงินงบเดือน ธ.ค.',
        categoryId: 'cat-income',
        entryType: 'income',
        quantity: 1,
        amount: 500000,
        source: 'manual',
      },
      {
        id: 'led-dec-exp',
        date: '2026-12-10',
        description: 'จ่ายค่าเช่าเครื่องจักร',
        categoryId: 'cat-fleet',
        entryType: 'expense',
        quantity: 1,
        amount: 350000,
        source: 'manual',
      },
    ];

    const timeline = buildCompanyLedgerTimeline({
      entries,
      payerContext,
      closings: [
        {
          monthKey: '2026-10',
          openingOverride: null,
          actualCashBalance: 100000,
          closedAt: '2026-10-31T23:59:00Z',
          closedBy: 'คุณกบ',
          closedOpeningBalance: 0,
          closedIncome: 1000000,
          closedExpense: 900000,
          closedClosingBalance: 100000,
          notes: 'ยอดตรงกับเงินสดในบัญชีครบถ้วน',
        },
      ],
      targetMonthKey: '2026-12',
      currentMonth: '2026-12',
    });

    expect(timeline.months.map((m) => m.monthKey)).toEqual(['2026-10', '2026-11', '2026-12']);

    const oct = timeline.byMonth.get('2026-10')!;
    expect(oct.openingBalance).toBe(0);
    expect(oct.openingSource).toBe('initial');
    expect(oct.income).toBe(1000000);
    expect(oct.expense).toBe(900000);
    expect(oct.availableFunds).toBe(1000000);
    expect(oct.closingBalance).toBe(100000);
    expect(oct.excludedAdvanceCount).toBe(1);
    expect(oct.excludedAdvanceAmount).toBe(3000);
    expect(oct.isClosed).toBe(true);
    expect(oct.snapshotDrift).toBe(0);
    expect(oct.cashVariance).toBe(0);
    expect(oct.rows.map((r) => ({ id: r.entry.id, bal: r.runningBalance }))).toEqual([
      { id: 'led-oct-inc', bal: 1000000 },
      { id: 'led-oct-exp-1', bal: 400000 },
      { id: 'led-oct-exp-2', bal: 100000 },
    ]);

    const nov = timeline.byMonth.get('2026-11')!;
    expect(nov.openingBalance).toBe(100000);
    expect(nov.openingSource).toBe('carried');
    expect(nov.income).toBe(0);
    expect(nov.expense).toBe(0);
    expect(nov.closingBalance).toBe(100000);
    expect(nov.rows).toHaveLength(0);

    const dec = timeline.byMonth.get('2026-12')!;
    expect(dec.openingBalance).toBe(100000);
    expect(dec.openingSource).toBe('carried');
    expect(dec.availableFunds).toBe(600000);
    expect(dec.income).toBe(500000);
    expect(dec.expense).toBe(350000);
    expect(dec.closingBalance).toBe(250000);
    expect(dec.rows.map((r) => ({ id: r.entry.id, bal: r.runningBalance }))).toEqual([
      { id: 'led-dec-inc', bal: 600000 },
      { id: 'led-dec-exp', bal: 250000 },
    ]);
  });

  it('respects manual openingOverride and detects drift when a closed month changes later', () => {
    const entries: FaLedgerEntry[] = [
      {
        id: 'led-nov-inc',
        date: '2026-11-01',
        description: 'รับเงินโอน',
        categoryId: 'cat-income',
        entryType: 'income',
        quantity: 1,
        amount: 200000,
        source: 'manual',
      },
      {
        id: 'led-nov-exp',
        date: '2026-11-10',
        description: 'จ่ายน้ำมัน',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 1,
        amount: 50000,
        source: 'manual',
      },
    ];

    const timeline = buildCompanyLedgerTimeline({
      entries,
      closings: [
        {
          monthKey: '2026-11',
          openingOverride: 75000,
          actualCashBalance: 220000,
          closedAt: '2026-11-30T18:00:00Z',
          closedBy: 'boss',
          closedOpeningBalance: 75000,
          closedIncome: 200000,
          closedExpense: 40000, // older snapshot before 10k expense added
          closedClosingBalance: 235000,
          notes: '',
        },
      ],
      targetMonthKey: '2026-12',
      currentMonth: '2026-12',
    });

    const nov = timeline.byMonth.get('2026-11')!;
    expect(nov.openingSource).toBe('manual');
    expect(nov.openingBalance).toBe(75000);
    expect(nov.closingBalance).toBe(225000); // 75k + 200k - 50k
    expect(nov.snapshotDrift).toBe(-10000); // live 225k vs snapshot 235k
    expect(nov.cashVariance).toBe(-5000); // actual 220k - live 225k

    // Next month automatically carries the live closing (225,000)
    const dec = timeline.byMonth.get('2026-12')!;
    expect(dec.openingBalance).toBe(225000);
  });

  it('always excludes พี่กั้ง and ก้อปปี้ advances from รายรับ-รายจ่าย even after they are marked repaid, while still including repaid advances from other payers', () => {
    const repaidPkangFuel: FaReimbursement = {
      id: 'reimb-led-led-fuel-pkang',
      date: '2026-11-12',
      payerId: 'payer-pkang',
      payerName: 'พี่กั้ง',
      description: 'รับเข้าถังหลัก (เว็บหลัก) (ดีเซล)',
      quantity: 8000,
      amount: 316000,
      status: 'approved',
      ledgerEntryId: 'led-fuel-pkang',
      repaidAt: '2026-12-03T09:20:47Z',
      repaymentProofUrl: 'transfer',
    };
    const repaidGoppyItem: FaReimbursement = {
      id: 'reimb-goppy-repaid',
      date: '2026-11-15',
      payerId: 'payer-goppy',
      payerName: 'ก้อปปี้',
      description: 'ซื้อสายไฮดรอลิค',
      quantity: 1,
      amount: 4500,
      status: 'approved',
      ledgerEntryId: 'led-reimb-goppy',
      repaidAt: '2026-11-20T05:00:00Z',
      repaymentProofUrl: 'cash',
    };
    const repaidPkaeItem: FaReimbursement = {
      id: 'reimb-pkae-repaid',
      date: '2026-11-18',
      payerId: 'payer-pkae',
      payerName: 'พี่เก๋',
      description: 'ค่าอาหารทีมงาน',
      quantity: 1,
      amount: 2000,
      status: 'approved',
      ledgerEntryId: 'led-reimb-pkae',
      repaidAt: '2026-11-18T10:00:00Z',
      repaymentProofUrl: 'transfer',
    };

    const ctx = {
      reimbursementsById: new Map([
        [repaidPkangFuel.id, repaidPkangFuel],
        [repaidGoppyItem.id, repaidGoppyItem],
        [repaidPkaeItem.id, repaidPkaeItem],
      ]),
      reimbursementsByLedgerId: new Map([
        ['led-fuel-pkang', repaidPkangFuel],
        ['led-reimb-goppy', repaidGoppyItem],
        ['led-reimb-pkae', repaidPkaeItem],
      ]),
    };

    const entries: FaLedgerEntry[] = [
      {
        id: 'led-nov-inc',
        date: '2026-11-01',
        description: 'รับโอนงบ',
        categoryId: 'cat-income',
        entryType: 'income',
        quantity: 1,
        amount: 500000,
        source: 'manual',
      },
      {
        id: 'led-fuel-pkang',
        date: '2026-11-12',
        description: 'รับเข้าถังหลัก (เว็บหลัก) (ดีเซล)',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 8000,
        amount: 316000,
        source: 'manual',
        sourceId: applyPayerToSourceId(null, { payerId: 'payer-pkang', payerName: 'พี่กั้ง' }),
      },
      {
        id: 'led-reimb-goppy',
        date: '2026-11-15',
        description: 'ซื้อสายไฮดรอลิค',
        categoryId: 'cat-parts',
        entryType: 'expense',
        quantity: 1,
        amount: 4500,
        source: 'reimbursement',
        sourceId: 'reimb-goppy-repaid',
      },
      {
        id: 'led-reimb-pkae',
        date: '2026-11-18',
        description: 'ค่าอาหารทีมงาน',
        categoryId: 'cat-food',
        entryType: 'expense',
        quantity: 1,
        amount: 2000,
        source: 'reimbursement',
        sourceId: 'reimb-pkae-repaid',
      },
    ];

    expect(classifyCompanyCashEntry(entries[1], ctx)).toEqual({
      included: false,
      origin: null,
      payerName: 'พี่กั้ง',
    });
    expect(classifyCompanyCashEntry(entries[2], ctx)).toEqual({
      included: false,
      origin: null,
      payerName: 'ก้อปปี้',
    });
    expect(classifyCompanyCashEntry(entries[3], ctx)).toEqual({
      included: true,
      origin: 'reimbursement_repaid',
      payerName: 'พี่เก๋',
    });

    const timeline = buildCompanyLedgerTimeline({
      entries,
      payerContext: ctx,
      currentMonth: '2026-11',
    });
    const nov = timeline.byMonth.get('2026-11')!;
    expect(nov.income).toBe(500000);
    expect(nov.expense).toBe(2000); // Only พี่เก๋ repaid; พี่กั้ง (316,000) & ก้อปปี้ (4,500) excluded!
    expect(nov.closingBalance).toBe(498000);
    expect(nov.excludedAdvanceCount).toBe(2);
    expect(nov.excludedAdvanceAmount).toBe(320500);
    expect(nov.rows.map((r) => r.entry.id)).toEqual(['led-nov-inc', 'led-reimb-pkae']);
  });

  it('omits months before minMonthKey (e.g. September 2569 advances) and does not carry negative balances into the start month', () => {
    const entries: FaLedgerEntry[] = [
      {
        id: 'salary-advance-live-sep-1',
        date: '2026-09-19',
        description: 'เบิกล่วงหน้า · พี่ฝรั่ง',
        categoryId: 'cat-salary',
        entryType: 'expense',
        quantity: 1,
        amount: 1000,
        source: 'payroll',
        sourceId: 'salary-advance-live:sep-1:emp-w11:2026-09',
      },
      {
        id: 'salary-advance-live-sep-2',
        date: '2026-09-20',
        description: 'เบิกล่วงหน้า · ลุงเลื่อน',
        categoryId: 'cat-salary',
        entryType: 'expense',
        quantity: 1,
        amount: 2000,
        source: 'payroll',
        sourceId: 'salary-advance-live:sep-2:emp-w05:2026-09',
      },
      {
        id: 'led-oct-inc',
        date: '2026-10-01',
        description: 'รับเงินงบเดือน ต.ค.',
        categoryId: 'cat-income',
        entryType: 'income',
        quantity: 1,
        amount: 100000,
        source: 'manual',
      },
    ];

    const timeline = buildCompanyLedgerTimeline({
      entries,
      minMonthKey: '2026-10',
      targetMonthKey: '2026-09',
      currentMonth: '2026-10',
    });

    expect(timeline.months.map((m) => m.monthKey)).toEqual(['2026-10']);
    expect(timeline.byMonth.has('2026-09')).toBe(false);
    const oct = timeline.byMonth.get('2026-10')!;
    expect(oct.openingBalance).toBe(0);
    expect(oct.openingSource).toBe('initial');
    expect(oct.closingBalance).toBe(100000);
  });
});
