import { describe, expect, it } from 'vitest';
import type { FaCategory, FaEmployee, FaLedgerEntry, FaWorkLog, FaWorkPeriodSummary } from '../types';
import { sumPaidByTotals } from './ledgerPaidBy';
import {
  parseDailyPeriodMeta,
  parseMonthlyPeriodMeta,
  serializeDailyPeriodMeta,
  serializeMonthlyPeriodMeta,
  summarizeMonthlyPaidBy,
} from './payrollMeta';
import { buildMonthlyOverview } from './overviewCalc';
import {
  buildPayrollLedgerEntries,
  buildPayrollLedgerWithChannelSplits,
  buildPayrollPaidBySummaryUpdates,
  buildSalaryAdvanceLedgerEntries,
  isDerivedPayrollEntry,
  isDerivedSalaryAdvanceEntry,
  mergeLedgerWithPayroll,
  parsePayrollLedgerSourceId,
  parseSalaryAdvanceLedgerSourceId,
  resolveSalaryCategoryId,
  SALARY_CATEGORY_ID,
} from './payrollLedger';

describe('payrollLedger', () => {
  const categories: FaCategory[] = [
    { id: 'cat-fuel', name: 'น้ำมันรถ', kind: 'expense', archived: false, sortOrder: 10 },
    { id: 'cat-salary', name: 'เงินเดือน', kind: 'expense', archived: false, sortOrder: 40 },
    { id: 'cat-general', name: 'ค่าใช้จ่ายรวม', kind: 'expense', archived: false, sortOrder: 90 },
  ];

  const employees: FaEmployee[] = [
    { id: 'emp-w1', name: 'วิชัย ขยัน', type: 'daily', basePay: 500, inactive: false },
    { id: 'emp-d1', name: 'ลุงสมจิตร', type: 'daily_driver', basePay: 700, inactive: false },
    { id: 'emp-m1', name: 'สมชาย บริหาร', type: 'monthly', basePay: 30000, inactive: false },
    { id: 'emp-m2', name: 'สุดา บัญชี', type: 'monthly', basePay: 18000, inactive: false },
    { id: 'emp-old', name: 'พนักงานลาออก', type: 'daily', basePay: 500, inactive: true },
  ];

  it('builds 3 grouped expense entries per month using totalEarnings (gross cost before advances)', () => {
    const workLogs: FaWorkLog[] = [
      // P1 (1-15): emp-w1 works 1.5 days (750), emp-d1 works 1 day (700), emp-old ignored (inactive)
      { id: 'w1', workDate: '2026-10-01', employeeId: 'emp-w1', workDays: 1, amount: 500, otAmount: 0, notes: '' },
      { id: 'w2', workDate: '2026-10-02', employeeId: 'emp-w1', workDays: 0.5, amount: 250, otAmount: 0, notes: '' },
      { id: 'w3', workDate: '2026-10-03', employeeId: 'emp-w1', workDays: 1, amount: 0, otAmount: 0, notes: 'ลา' },
      { id: 'w4', workDate: '2026-10-05', employeeId: 'emp-d1', workDays: 1, amount: 700, otAmount: 0, notes: '' },
      { id: 'w-old', workDate: '2026-10-05', employeeId: 'emp-old', workDays: 1, amount: 500, otAmount: 0, notes: '' },
      // P2 (16-31): emp-w1 works 2 days (1000)
      { id: 'w5', workDate: '2026-10-16', employeeId: 'emp-w1', workDays: 1, amount: 500, otAmount: 0, notes: '' },
      { id: 'w6', workDate: '2026-10-17', employeeId: 'emp-w1', workDays: 1, amount: 500, otAmount: 0, notes: '' },
    ];

    const periodSummaries: FaWorkPeriodSummary[] = [
      // P1 extras: emp-w1 OT 300 + night 200 + special 100 = +600; advance 400 (ignored in totalEarnings)
      {
        id: 'wps-1',
        periodKey: '2026-10:1-15',
        employeeId: 'emp-w1',
        paid: true,
        specialAmount: 100,
        advanceAmount: 400,
        notes: serializeDailyPeriodMeta({
          otHours: 3,
          otRate: 100,
          otAmount: 300,
          nightCount: 1,
          nightRate: 200,
          nightAmount: 200,
          note: '',
        }),
      },
      // P2 extras: emp-d1 has no workLogs in P2, only OT 200 -> still counted in P2
      {
        id: 'wps-2',
        periodKey: '2026-10:16-end',
        employeeId: 'emp-d1',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 2,
          otRate: 100,
          otAmount: 200,
          nightCount: 0,
          nightRate: 200,
          nightAmount: 0,
          note: '',
        }),
      },
      // Monthly: emp-m1 base 30,000 + pos 10,000 + ot 500 + other 1,000 = 41,500
      {
        id: 'wps-m1',
        periodKey: '2026-10:monthly',
        employeeId: 'emp-m1',
        paid: false,
        specialAmount: 0,
        advanceAmount: 5000,
        notes: serializeMonthlyPeriodMeta({
          position: 'ผู้จัดการ',
          positionAllowance: 10000,
          otAmount: 500,
          otherIncome: 1000,
          note: '',
        }),
      },
      // Monthly: emp-m2 base 18,000 + specialAmount 500 = 18,500
      {
        id: 'wps-m2',
        periodKey: '2026-10:monthly',
        employeeId: 'emp-m2',
        paid: false,
        specialAmount: 500,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: 'บัญชี',
          positionAllowance: 0,
          otAmount: 0,
          otherIncome: 0,
          note: '',
        }),
      },
    ];

    const entries = buildPayrollLedgerEntries({
      employees,
      workLogs,
      periodSummaries,
      categories,
    });

    expect(entries).toHaveLength(3);

    const bySourceId = new Map(entries.map((e) => [e.sourceId, e]));
    const p1 = bySourceId.get('payroll-live:2026-10:1-15')!;
    const p2 = bySourceId.get('payroll-live:2026-10:16-end')!;
    const monthly = bySourceId.get('payroll-live:2026-10:monthly')!;

    // P1: daily worker emp-w1 only (500 + 250 + 300 + 200 + 100 = 1350, 1 person, 1.5 days) — emp-d1 (daily_driver) excluded!
    expect(p1).toMatchObject({
      id: 'payroll-live-2026-10-1-15',
      date: '2026-10-15',
      categoryId: SALARY_CATEGORY_ID,
      entryType: 'expense',
      quantity: 1,
      amount: 1350,
      paidBy: null,
      source: 'payroll',
    });
    expect(p1.description).toContain('งวดที่ 1');
    expect(p1.description).toContain('1 คน');
    expect(p1.description).not.toContain('วัน)');
    expect(isDerivedPayrollEntry(p1)).toBe(true);

    // P2: daily worker emp-w1 only (500 + 500 = 1000, 1 person, 2 days) — emp-d1 (daily_driver) excluded!
    expect(p2).toMatchObject({
      id: 'payroll-live-2026-10-16-end',
      date: '2026-10-31',
      categoryId: SALARY_CATEGORY_ID,
      entryType: 'expense',
      quantity: 1,
      amount: 1000,
      paidBy: null,
      source: 'payroll',
    });
    expect(p2.description).toContain('งวดที่ 2');
    expect(p2.description).toContain('16–31');
    expect(p2.description).toContain('1 คน');

    // Monthly: 41,500 + 18,500 = 60,000, 2 people
    expect(monthly).toMatchObject({
      id: 'payroll-live-2026-10-monthly',
      date: '2026-10-31',
      categoryId: SALARY_CATEGORY_ID,
      entryType: 'expense',
      quantity: 2,
      amount: 60000,
      paidBy: null,
      source: 'payroll',
    });
    expect(monthly.description).toContain('พนักงานประจำรายเดือน');
    expect(monthly.description).toContain('2 คน');
  });

  it('uses exact end-of-month dates (Feb 28 / leap Feb 29) and omits zero-amount buckets', () => {
    const workLogs: FaWorkLog[] = [
      // Feb 2026: only leave in P1 (0 baht -> omitted), real work in P2 (Feb 28)
      { id: 'w-leave', workDate: '2026-02-05', employeeId: 'emp-w1', workDays: 1, amount: 0, otAmount: 0, notes: 'ลา' },
      { id: 'w-feb2', workDate: '2026-02-20', employeeId: 'emp-w1', workDays: 1, amount: 500, otAmount: 0, notes: '' },
      // Leap year Feb 2028: P2 work -> 2028-02-29
      { id: 'w-feb28', workDate: '2028-02-29', employeeId: 'emp-w1', workDays: 1, amount: 500, otAmount: 0, notes: '' },
    ];

    const entries = buildPayrollLedgerEntries({
      employees,
      workLogs,
      periodSummaries: [],
      categories,
    });

    // No monthly summary exists -> no phantom monthly entries!
    // P1 Feb 2026 has 0 earnings -> omitted!
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      id: 'payroll-live-2028-02-16-end',
      date: '2028-02-29',
      amount: 500,
    });
    expect(entries[1]).toMatchObject({
      id: 'payroll-live-2026-02-16-end',
      date: '2026-02-28',
      amount: 500,
    });
    expect(entries[1].description).toContain('16–28');
  });

  it('resolves custom-id เงินเดือน category when cat-salary is absent', () => {
    const customCats: FaCategory[] = [
      { id: 'cat-custom-sal', name: 'เงินเดือน', kind: 'expense', archived: false, sortOrder: 10 },
    ];
    expect(resolveSalaryCategoryId(customCats)).toBe('cat-custom-sal');
    expect(resolveSalaryCategoryId(categories)).toBe('cat-salary');
    expect(resolveSalaryCategoryId([])).toBe('cat-salary');
  });

  it('merges manual and payroll entries newest-first and never double-counts in buildMonthlyOverview', () => {
    const manualLedger: FaLedgerEntry[] = [
      {
        id: 'led-1',
        date: '2026-10-20',
        description: 'ซื้อลวดเชื่อม',
        categoryId: 'cat-general',
        entryType: 'expense',
        quantity: 1,
        amount: 500,
        source: 'manual',
      },
      {
        id: 'led-2',
        date: '2026-10-05',
        description: 'ค่าน้ำดื่ม',
        categoryId: 'cat-general',
        entryType: 'expense',
        quantity: 1,
        amount: 200,
        source: 'manual',
      },
    ];

    const workLogs: FaWorkLog[] = [
      { id: 'w1', workDate: '2026-10-01', employeeId: 'emp-w1', workDays: 1, amount: 500, otAmount: 0, notes: '' },
    ];
    const periodSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'wps-m1',
        periodKey: '2026-10:monthly',
        employeeId: 'emp-m1',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: 'บริหาร',
          positionAllowance: 5000,
          otAmount: 0,
          otherIncome: 0,
          note: '',
        }),
      },
    ];

    const payrollEntries = buildPayrollLedgerEntries({
      employees,
      workLogs,
      periodSummaries,
      categories,
    });

    const merged = mergeLedgerWithPayroll(manualLedger, payrollEntries, categories);
    expect(merged.map((r) => r.date)).toEqual(['2026-10-31', '2026-10-20', '2026-10-15', '2026-10-05']);

    // Verify Dashboard buildMonthlyOverview still computes exact totals without double-counting payroll
    const overview = buildMonthlyOverview({
      monthKey: '2026-10',
      ledger: merged,
      categories,
      employees,
      workLogs,
      periodSummaries,
      advances: [],
      fleetAssets: [],
      fleetLogs: [],
    });
    expect(overview.payroll.totalEarnings).toBe(35500);
    expect(overview.general.totalAmount).toBe(700);
    expect(overview.grandTotal).toBe(36200);
  });

  it('round-trips monthly paidBy metadata and splits derived monthly ledger entries by party (A, B, AB, unset)', () => {
    const rawA = serializeMonthlyPeriodMeta({
      position: 'ผู้จัดการ',
      positionAllowance: 5000,
      otAmount: 0,
      otherIncome: 0,
      paidBy: 'A',
      note: '',
    });
    expect(parseMonthlyPeriodMeta(rawA).paidBy).toBe('A');

    const rawUnset = serializeMonthlyPeriodMeta({
      position: 'ทั่วไป',
      positionAllowance: 0,
      otAmount: 0,
      otherIncome: 0,
      paidBy: null,
      note: '',
    });
    expect(parseMonthlyPeriodMeta(rawUnset).paidBy).toBeNull();

    const extraEmployees: FaEmployee[] = [
      ...employees,
      { id: 'emp-m3', name: 'ก้อง ฝ่ายช่าง', type: 'monthly', basePay: 20000, inactive: false },
      { id: 'emp-m4', name: 'ฟ้า ธุรการ', type: 'monthly', basePay: 15000, inactive: false },
    ];

    const periodSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'wps-m1',
        periodKey: '2026-10:monthly',
        employeeId: 'emp-m1', // 30,000 + 5,000 = 35,000 -> A
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: rawA,
      },
      {
        id: 'wps-m2',
        periodKey: '2026-10:monthly',
        employeeId: 'emp-m2', // 18,000 -> B
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: 'บัญชี',
          positionAllowance: 0,
          otAmount: 0,
          otherIncome: 0,
          paidBy: 'B',
          note: '',
        }),
      },
      {
        id: 'wps-m3',
        periodKey: '2026-10:monthly',
        employeeId: 'emp-m3', // 20,000 -> AB (10,000 each)
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: 'หัวหน้าช่าง',
          positionAllowance: 0,
          otAmount: 0,
          otherIncome: 0,
          paidBy: 'AB',
          note: '',
        }),
      },
      {
        id: 'wps-m4',
        periodKey: '2026-10:monthly',
        employeeId: 'emp-m4', // 15,000 -> unset
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: rawUnset,
      },
    ];

    const entries = buildPayrollLedgerEntries({
      employees: extraEmployees,
      workLogs: [],
      periodSummaries,
      categories,
    });

    expect(entries).toHaveLength(4);
    expect(entries.every((e) => isDerivedPayrollEntry(e))).toBe(true);

    const byParty = new Map(entries.map((e) => [e.paidBy ?? 'unset', e]));
    expect(byParty.get('A')).toMatchObject({
      id: 'payroll-live-2026-10-monthly-A',
      paidBy: 'A',
      amount: 35000,
      quantity: 1,
    });
    expect(byParty.get('A')?.description).toContain('สมชาย บริหาร');

    expect(byParty.get('B')).toMatchObject({
      id: 'payroll-live-2026-10-monthly-B',
      paidBy: 'B',
      amount: 18000,
      quantity: 1,
    });

    expect(byParty.get('AB')).toMatchObject({
      id: 'payroll-live-2026-10-monthly-AB',
      paidBy: 'AB',
      amount: 20000,
      quantity: 1,
    });

    expect(byParty.get('unset')).toMatchObject({
      id: 'payroll-live-2026-10-monthly-unset',
      paidBy: null,
      amount: 15000,
      quantity: 1,
    });

    // PaidBy breakdown flows identically through sumPaidByTotals (used by LedgerPage, CategoriesPage, ReportsPage)
    const totals = sumPaidByTotals(entries);
    expect(totals).toEqual({
      A: 35000,
      B: 18000,
      AB: 20000,
      unset: 15000,
      shareA: 45000,
      shareB: 28000,
    });

    // Helper summary for MonthlyPayrollPanel matches gross and net shares
    const panelTotals = summarizeMonthlyPaidBy([
      { paidBy: 'A', totalEarnings: 35000, netPay: 30000 },
      { paidBy: 'B', totalEarnings: 18000, netPay: 18000 },
      { paidBy: 'AB', totalEarnings: 20000, netPay: 16000 },
      { paidBy: null, totalEarnings: 15000, netPay: 15000 },
    ]);
    expect(panelTotals).toMatchObject({
      A: 35000,
      B: 18000,
      AB: 20000,
      unset: 15000,
      shareA: 45000,
      shareB: 28000,
      shareNetA: 38000,
      shareNetB: 26000,
      countA: 1,
      countB: 1,
      countAB: 1,
      countUnset: 1,
    });
  });

  it('round-trips daily paidBy even with zero OT/night and propagates daily paidBy to derived ledger entries', () => {
    const rawDaily = serializeDailyPeriodMeta({
      otHours: 0,
      otRate: 100,
      otAmount: 0,
      nightCount: 0,
      nightRate: 200,
      nightAmount: 0,
      paidBy: 'AB',
      note: '',
    });
    expect(parseDailyPeriodMeta(rawDaily).paidBy).toBe('AB');

    const workLogs: FaWorkLog[] = [
      { id: 'w1', workDate: '2026-10-02', employeeId: 'emp-w1', workDays: 1, amount: 500, otAmount: 0, notes: '' },
      { id: 'w2', workDate: '2026-10-03', employeeId: 'emp-d1', workDays: 1, amount: 700, otAmount: 0, notes: '' },
      { id: 'w3', workDate: '2026-10-20', employeeId: 'emp-w1', workDays: 1, amount: 500, otAmount: 0, notes: '' },
    ];
    const periodSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'wps-p1-w1',
        periodKey: '2026-10:1-15',
        employeeId: 'emp-w1',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: rawDaily,
      },
      {
        id: 'wps-p1-d1',
        periodKey: '2026-10:1-15',
        employeeId: 'emp-d1',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: rawDaily,
      },
    ];

    const entries = buildPayrollLedgerEntries({
      employees,
      workLogs,
      periodSummaries,
      categories,
    });

    const p1 = entries.find((e) => e.sourceId?.startsWith('payroll-live:2026-10:1-15'))!;
    const p2 = entries.find((e) => e.sourceId?.startsWith('payroll-live:2026-10:16-end'))!;

    expect(p1).toMatchObject({
      paidBy: 'AB',
      amount: 500,
      quantity: 1,
      sourceId: 'payroll-live:2026-10:1-15:AB',
    });
    expect(p2).toMatchObject({
      paidBy: null,
      amount: 500,
      quantity: 1,
      sourceId: 'payroll-live:2026-10:16-end',
    });
  });

  it('parses payroll sourceIds and builds summary upserts for editing daily and monthly paidBy', () => {
    expect(parsePayrollLedgerSourceId('payroll-live:2026-10:1-15')).toEqual({
      monthKey: '2026-10',
      bucket: '1-15',
      party: null,
    });
    expect(parsePayrollLedgerSourceId('payroll-live:2026-10:16-end:AB')).toEqual({
      monthKey: '2026-10',
      bucket: '16-end',
      party: 'AB',
    });
    expect(parsePayrollLedgerSourceId('payroll-live:2026-10:monthly:A')).toEqual({
      monthKey: '2026-10',
      bucket: 'monthly',
      party: 'A',
    });
    expect(parsePayrollLedgerSourceId('payroll-live:2026-10:monthly:unset')).toEqual({
      monthKey: '2026-10',
      bucket: 'monthly',
      party: null,
    });
    expect(parsePayrollLedgerSourceId('manual:other')).toBeNull();

    const workLogs: FaWorkLog[] = [
      { id: 'w1', workDate: '2026-10-02', employeeId: 'emp-w1', workDays: 1, amount: 500, otAmount: 0, notes: '' },
      { id: 'w2', workDate: '2026-10-03', employeeId: 'emp-d1', workDays: 1, amount: 700, otAmount: 0, notes: '' },
    ];
    const existingSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'wps-p1-w1',
        periodKey: '2026-10:1-15',
        employeeId: 'emp-w1',
        paid: true,
        specialAmount: 100,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 2,
          otRate: 100,
          otAmount: 200,
          nightCount: 0,
          nightRate: 200,
          nightAmount: 0,
          note: 'ขยัน',
        }),
      },
      {
        id: 'wps-m1',
        periodKey: '2026-10:monthly',
        employeeId: 'emp-m1',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: 'ผู้จัดการ',
          positionAllowance: 5000,
          otAmount: 0,
          otherIncome: 0,
          paidBy: 'A',
          note: '',
        }),
      },
      {
        id: 'wps-m2',
        periodKey: '2026-10:monthly',
        employeeId: 'emp-m2',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: 'บัญชี',
          positionAllowance: 0,
          otAmount: 0,
          otherIncome: 0,
          paidBy: 'AB',
          note: '',
        }),
      },
    ];

    // Daily P1 update: includes daily worker emp-w1 only (excludes daily_driver emp-d1)
    const dailyUpdates = buildPayrollPaidBySummaryUpdates({
      target: { monthKey: '2026-10', bucket: '1-15', party: null },
      nextPaidBy: 'A',
      employees,
      workLogs,
      periodSummaries: existingSummaries,
    });
    expect(dailyUpdates).toHaveLength(1);
    const w1Up = dailyUpdates.find((u) => u.employeeId === 'emp-w1')!;
    expect(w1Up.id).toBe('wps-p1-w1');
    expect(w1Up.paid).toBe(true);
    expect(w1Up.specialAmount).toBe(100);
    expect(parseDailyPeriodMeta(w1Up.notes)).toMatchObject({
      otHours: 2,
      otAmount: 200,
      note: 'ขยัน',
      paidBy: 'A',
    });

    // Monthly party A -> B: updates ONLY emp-m1 (party A), leaving emp-m2 (party AB) untouched
    const monthlyUpdates = buildPayrollPaidBySummaryUpdates({
      target: { monthKey: '2026-10', bucket: 'monthly', party: 'A' },
      nextPaidBy: 'B',
      employees,
      workLogs,
      periodSummaries: existingSummaries,
    });
    expect(monthlyUpdates).toHaveLength(1);
    expect(monthlyUpdates[0].employeeId).toBe('emp-m1');
    expect(monthlyUpdates[0].id).toBe('wps-m1');
    expect(parseMonthlyPeriodMeta(monthlyUpdates[0].notes)).toMatchObject({
      position: 'ผู้จัดการ',
      positionAllowance: 5000,
      paidBy: 'B',
    });
  });

  it('includes night-guard-only workers and monthly staff night-guard pay in daily half totals without double-counting monthly salary', () => {
    const extEmployees: FaEmployee[] = [
      ...employees,
      { id: 'emp-night-1', name: 'ลุงสม', type: 'daily', basePay: 0, inactive: false },
    ];
    const periodSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'wps-night-ext',
        periodKey: '2026-10:1-15',
        employeeId: 'emp-night-1',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 0,
          otRate: 100,
          otAmount: 0,
          nightCount: 4,
          nightRate: 200,
          nightAmount: 800,
          note: '',
        }),
      },
      {
        id: 'wps-night-m1',
        periodKey: '2026-10:1-15',
        employeeId: 'emp-m1',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 0,
          otRate: 100,
          otAmount: 0,
          nightCount: 2,
          nightRate: 200,
          nightAmount: 400,
          note: '',
        }),
      },
      {
        id: 'wps-m1-monthly',
        periodKey: '2026-10:monthly',
        employeeId: 'emp-m1',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: 'บริหาร',
          positionAllowance: 0,
          otAmount: 0,
          otherIncome: 0,
          note: '',
        }),
      },
    ];

    const entries = buildPayrollLedgerEntries({
      employees: extEmployees,
      workLogs: [],
      periodSummaries,
      categories,
    });
    const p1 = entries.find((e) => e.sourceId === 'payroll-live:2026-10:1-15')!;
    const monthly = entries.find((e) => e.sourceId === 'payroll-live:2026-10:monthly')!;
    expect(p1.amount).toBe(1200); // 800 (ลุงสม) + 400 (สมชาย ค่าคนนอนเท่านั้น)
    expect(monthly.amount).toBe(30000); // monthly base salary only

    const overview = buildMonthlyOverview({
      monthKey: '2026-10',
      ledger: [],
      categories,
      employees: extEmployees,
      workLogs: [],
      periodSummaries,
      advances: [],
      fleetAssets: [],
      fleetLogs: [],
    });
    expect(overview.payroll.dailyP1.totalEarnings).toBe(1200);
    expect(overview.payroll.monthly.totalEarnings).toBe(30000);
    expect(overview.payroll.totalEarnings).toBe(31200);
  });

  it('skips employees excluded in a single period without removing them from other periods', () => {
    const workLogs: FaWorkLog[] = [
      { id: 'w1', workDate: '2026-10-02', employeeId: 'emp-w1', workDays: 1, amount: 500, otAmount: 0, notes: '' },
      { id: 'w2', workDate: '2026-10-18', employeeId: 'emp-w1', workDays: 1, amount: 500, otAmount: 0, notes: '' },
    ];
    const periodSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'wps-p1-ex',
        periodKey: '2026-10:1-15',
        employeeId: 'emp-w1',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 0,
          otRate: 100,
          otAmount: 0,
          nightCount: 0,
          nightRate: 200,
          nightAmount: 0,
          excluded: true,
          note: '',
        }),
      },
      {
        id: 'wps-m1-ex',
        periodKey: '2026-10:monthly',
        employeeId: 'emp-m1',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: 'ผู้จัดการ',
          positionAllowance: 5000,
          otAmount: 0,
          otherIncome: 0,
          excluded: true,
          note: '',
        }),
      },
    ];

    const entries = buildPayrollLedgerEntries({
      employees,
      workLogs,
      periodSummaries,
      categories,
    });

    expect(entries.find((e) => e.sourceId?.startsWith('payroll-live:2026-10:1-15'))).toBeUndefined();
    expect(entries.find((e) => e.sourceId?.startsWith('payroll-live:2026-10:monthly'))).toBeUndefined();
    expect(entries.find((e) => e.sourceId === 'payroll-live:2026-10:16-end')).toMatchObject({
      amount: 500,
      quantity: 1,
    });

    const monthlyUpdates = buildPayrollPaidBySummaryUpdates({
      target: { monthKey: '2026-10', bucket: 'monthly', party: null },
      nextPaidBy: 'A',
      employees,
      workLogs,
      periodSummaries,
    });
    expect(monthlyUpdates).toHaveLength(0);
  });

  it('includes only paid employees when paidOnly is true (ignoring unpaid daily & monthly rows)', () => {
    const testEmployees: FaEmployee[] = [
      ...employees,
      { id: 'emp-w2', name: 'มานะ คนงาน', type: 'daily', basePay: 600, inactive: false },
    ];
    const workLogs: FaWorkLog[] = [
      { id: 'wl-1', workDate: '2026-10-05', employeeId: 'emp-w1', workDays: 1, amount: 500, otAmount: 0, notes: '' },
      { id: 'wl-2', workDate: '2026-10-05', employeeId: 'emp-w2', workDays: 1, amount: 600, otAmount: 0, notes: '' },
    ];
    const periodSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'wps-w1',
        periodKey: '2026-10:1-15',
        employeeId: 'emp-w1',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: '',
      },
      {
        id: 'wps-w2',
        periodKey: '2026-10:1-15',
        employeeId: 'emp-w2',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: '',
      },
      {
        id: 'wps-m1',
        periodKey: '2026-10:monthly',
        employeeId: 'emp-m1',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: '',
      },
      {
        id: 'wps-m2',
        periodKey: '2026-10:monthly',
        employeeId: 'emp-m2',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: '',
      },
    ];

    const paidEntries = buildPayrollLedgerEntries({
      employees: testEmployees,
      workLogs,
      periodSummaries,
      categories,
      paidOnly: true,
    });

    // Only emp-w1 (500) from daily P1 and emp-m2 (18,000) from monthly are included
    const dailyP1 = paidEntries.find((e) => e.sourceId === 'payroll-live:2026-10:1-15');
    expect(dailyP1).toMatchObject({ amount: 500, quantity: 1 });
    const monthly = paidEntries.find((e) => e.sourceId === 'payroll-live:2026-10:monthly');
    expect(monthly).toMatchObject({ amount: 18000, quantity: 1 });
  });

  it('dates 1-15 on the 16th and 16-end / monthly on the 1st of next month when dateMode is payment_date', () => {
    const workLogs: FaWorkLog[] = [
      { id: 'nv-1', workDate: '2026-11-05', employeeId: 'emp-w1', workDays: 1, amount: 500, otAmount: 0, notes: '' },
      { id: 'nv-2', workDate: '2026-11-20', employeeId: 'emp-w1', workDays: 2, amount: 1000, otAmount: 0, notes: '' },
    ];
    const periodSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'wps-nv-p1',
        periodKey: '2026-11:1-15',
        employeeId: 'emp-w1',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: '',
      },
      {
        id: 'wps-nv-p2',
        periodKey: '2026-11:16-end',
        employeeId: 'emp-w1',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: '',
      },
      {
        id: 'wps-nv-m',
        periodKey: '2026-11:monthly',
        employeeId: 'emp-m1',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: 'ผู้จัดการ',
          positionAllowance: 0,
          otAmount: 0,
          otherIncome: 0,
          paidBy: 'A',
          note: '',
        }),
      },
    ];

    const paymentEntries = buildPayrollLedgerEntries({
      employees,
      workLogs,
      periodSummaries,
      categories,
      paidOnly: true,
      dateMode: 'payment_date',
    });

    const p1 = paymentEntries.find((e) => e.sourceId === 'payroll-live:2026-11:1-15')!;
    const p2 = paymentEntries.find((e) => e.sourceId === 'payroll-live:2026-11:16-end')!;
    const monthly = paymentEntries.find((e) => e.sourceId === 'payroll-live:2026-11:monthly:A')!;

    expect(p1.date).toBe('2026-11-16');
    expect(p1.description).toContain('1–15/11/69');

    expect(p2.date).toBe('2026-12-01');
    expect(p2.description).toContain('16–30/11/69');

    expect(monthly.date).toBe('2026-12-01');
    expect(monthly.description).toContain('1–30/11/69');
  });

  it('omits directPaid monthly employees from cashbook when excludeDirectPaid is true while keeping full cost in company books', () => {
    const employees: FaEmployee[] = [
      { id: 'emp-joe', name: 'น้องโจว์', type: 'monthly', basePay: 12000, inactive: false },
      { id: 'emp-kae', name: 'พี่เก๋', type: 'monthly', basePay: 30000, inactive: false },
    ];
    const categories: FaCategory[] = [
      { id: 'cat-salary', name: 'เงินเดือน', kind: 'expense', archived: false, sortOrder: 10 },
    ];
    const periodSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'wps-joe',
        periodKey: '2026-10:monthly',
        employeeId: 'emp-joe',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: 'ผู้ช่วยผู้จัดการ',
          positionAllowance: 0,
          otAmount: 0,
          otherIncome: 0,
          paidBy: 'A',
          note: '',
        }),
      },
      {
        id: 'wps-kae',
        periodKey: '2026-10:monthly',
        employeeId: 'emp-kae',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: 'เจ้าหน้าที่ธุรการและประสานงาน',
          positionAllowance: 0,
          otAmount: 0,
          otherIncome: 0,
          paidBy: 'A',
          directPaid: true,
          note: '',
        }),
      },
    ];

    // Company books (/ledger, default excludeDirectPaid=false): keeps full cost of both employees (42,000)
    const fullEntries = buildPayrollLedgerEntries({
      employees,
      workLogs: [],
      periodSummaries,
      categories,
    });
    expect(fullEntries).toHaveLength(1);
    expect(fullEntries[0].amount).toBe(42000);
    expect(fullEntries[0].description).toContain('2 คน (น้องโจว์, พี่เก๋)');

    // Cashbook (/company-ledger, excludeDirectPaid=true): includes ONLY น้องโจว์ (12,000), omits direct-paid พี่เก๋
    const cashbookEntries = buildPayrollLedgerEntries({
      employees,
      workLogs: [],
      periodSummaries,
      categories,
      paidOnly: true,
      excludeDirectPaid: true,
      dateMode: 'payment_date',
    });
    expect(cashbookEntries).toHaveLength(1);
    expect(cashbookEntries[0].date).toBe('2026-11-01');
    expect(cashbookEntries[0].amount).toBe(12000);
    expect(cashbookEntries[0].description).toBe(
      'เงินเดือนพนักงานประจำรายเดือน (1–31/10/69) (ฝ่าย A) · 1 คน (น้องโจว์)',
    );
  });

  it('includes salary advances on advanceDate and deducts them from paid payroll so total cash outflow never double-counts', () => {
    const testEmployees: FaEmployee[] = [
      { id: 'emp-w11', name: 'พี่ฝรั่ง', type: 'daily', basePay: 500, inactive: false },
      { id: 'emp-d02', name: 'นุ', type: 'daily_driver', basePay: 650, inactive: false },
      { id: 'emp-m03', name: 'พี่เยม', type: 'monthly', basePay: 23000, inactive: false },
    ];
    const workLogs: FaWorkLog[] = [
      { id: 'w1', workDate: '2026-11-16', employeeId: 'emp-w11', workDays: 1, amount: 5000, otAmount: 0, notes: '' },
    ];
    const periodSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'sum-w11',
        periodKey: '2026-11:16-end',
        employeeId: 'emp-w11',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 0,
          otRate: 100,
          otAmount: 0,
          nightCount: 0,
          nightRate: 200,
          nightAmount: 0,
          paidBy: 'AB',
          paymentMethod: 'cash',
          note: '',
        }),
      },
      {
        id: 'sum-m03',
        periodKey: '2026-11:monthly',
        employeeId: 'emp-m03',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: 'ผู้จัดการ',
          positionAllowance: 0,
          otAmount: 0,
          otherIncome: 0,
          paidBy: 'AB',
          paymentMethod: 'transfer',
          note: '',
        }),
      },
    ];
    const salaryAdvances = [
      {
        id: 'adv-nov-m03',
        advanceDate: '2026-11-10',
        employeeId: 'emp-m03',
        employeeName: 'พี่เยม',
        amount: 11500,
        notes: 'หักเบิกล่วงหน้า · พี่เยม',
      },
      {
        id: 'adv-nov-w11',
        advanceDate: '2026-11-22',
        employeeId: 'emp-w11',
        employeeName: 'พี่ฝรั่ง',
        amount: 2000,
        notes: 'คำขอเบิกเงิน · เงินสด',
      },
      {
        id: 'adv-dec-d02',
        advanceDate: '2026-12-01',
        employeeId: 'emp-d02',
        employeeName: 'นุ',
        amount: 3000,
        notes: '',
      },
    ];

    const standaloneAdvances = buildSalaryAdvanceLedgerEntries({
      advances: salaryAdvances,
      employees: testEmployees,
      categories,
    });
    expect(standaloneAdvances).toHaveLength(3);
    expect(isDerivedSalaryAdvanceEntry(standaloneAdvances[0])).toBe(true);
    expect(parseSalaryAdvanceLedgerSourceId(standaloneAdvances[2].sourceId)).toEqual({
      advanceId: 'adv-dec-d02',
      employeeId: 'emp-d02',
      monthKey: '2026-12',
    });
    expect(standaloneAdvances[1].paymentChannel).toBe('cash'); // inferred from 'เงินสด' in notes
    expect(standaloneAdvances[2].description).toBe('เบิกล่วงหน้า · นุ');

    const { entries, channelSplits } = buildPayrollLedgerWithChannelSplits({
      employees: testEmployees,
      workLogs,
      periodSummaries,
      salaryAdvances,
      categories,
      paidOnly: true,
      excludeDirectPaid: true,
      deductAdvances: true,
      includeAdvances: true,
      dateMode: 'payment_date',
    });

    // Monthly payout on 2026-12-01 for พี่เยม = 23,000 - 11,500 = 11,500 (not 23,000!)
    const monthlyRow = entries.find((e) => e.id === 'payroll-live-2026-11-monthly-AB')!;
    expect(monthlyRow.date).toBe('2026-12-01');
    expect(monthlyRow.amount).toBe(11500);
    expect(channelSplits.get(monthlyRow.id)).toEqual({
      cashAmount: 0,
      bankAmount: 11500,
      cashCount: 0,
      bankCount: 1,
    });

    // Daily payout on 2026-12-01 for พี่ฝรั่ง = 5,000 - 2,000 = 3,000 (not 5,000!)
    const dailyRow = entries.find((e) => e.id === 'payroll-live-2026-11-16-end-AB')!;
    expect(dailyRow.date).toBe('2026-12-01');
    expect(dailyRow.amount).toBe(3000);
    expect(channelSplits.get(dailyRow.id)).toEqual({
      cashAmount: 3000,
      bankAmount: 0,
      cashCount: 1,
      bankCount: 0,
    });

    // Advance rows appear on their exact withdrawal dates (including Dec 1 daily_driver นุ 3,000!)
    const decNuAdvance = entries.find((e) => e.id === 'salary-advance-live-adv-dec-d02')!;
    expect(decNuAdvance.date).toBe('2026-12-01');
    expect(decNuAdvance.amount).toBe(3000);

    // Total outflow across all Nov+Dec rows = 11,500 + 11,500 (พี่เยม) + 2,000 + 3,000 (พี่ฝรั่ง) + 3,000 (นุ) = 31,000 (zero double-counting!)
    const grandTotal = entries.reduce((sum, e) => sum + e.amount, 0);
    expect(grandTotal).toBe(31000);
  });

  it('combines daily + daily_driver + night-guard workers (including OT and special pay) into one net payday row when includeDrivers is true', () => {
    const testEmployees: FaEmployee[] = [
      { id: 'emp-w1', name: 'ลุงหล้า', type: 'daily', basePay: 500, inactive: false },
      { id: 'emp-w2', name: 'พ่อนา', type: 'daily', basePay: 0, inactive: false },
      { id: 'emp-d2', name: 'นุ', type: 'daily_driver', basePay: 650, inactive: false },
      { id: 'emp-night-extra', name: 'ลุงสม', type: 'daily', basePay: 0, inactive: false },
    ];
    const workLogs: FaWorkLog[] = [
      { id: 'w1', workDate: '2026-11-16', employeeId: 'emp-w1', workDays: 10, amount: 5000, otAmount: 0, notes: '' },
      { id: 'w2', workDate: '2026-11-16', employeeId: 'emp-d2', workDays: 15, amount: 9750, otAmount: 0, notes: '' },
    ];
    const periodSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'sum-w1',
        periodKey: '2026-11:16-end',
        employeeId: 'emp-w1',
        paid: true,
        specialAmount: 500,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 2,
          otRate: 100,
          otAmount: 200,
          nightCount: 0,
          nightRate: 200,
          nightAmount: 0,
          paidBy: 'AB',
          paymentMethod: 'cash',
          note: '',
        }),
      },
      {
        id: 'sum-w2',
        periodKey: '2026-11:16-end',
        employeeId: 'emp-w2',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 0,
          otRate: 100,
          otAmount: 0,
          nightCount: 15,
          nightRate: 200,
          nightAmount: 3000,
          paidBy: 'AB',
          paymentMethod: 'cash',
          note: '',
        }),
      },
      {
        id: 'sum-d2',
        periodKey: '2026-11:16-end',
        employeeId: 'emp-d2',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 12,
          otRate: 100,
          otAmount: 1200,
          nightCount: 12,
          nightRate: 100,
          nightAmount: 1200,
          paymentMethod: 'transfer',
          note: '',
        }),
      },
      {
        id: 'sum-night-extra',
        periodKey: '2026-11:16-end',
        employeeId: 'emp-night-extra',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 0,
          otRate: 100,
          otAmount: 0,
          nightCount: 5,
          nightRate: 200,
          nightAmount: 1000,
          paymentMethod: 'cash',
          note: '',
        }),
      },
    ];
    const salaryAdvances = [
      {
        id: 'adv-d2',
        advanceDate: '2026-11-23',
        employeeId: 'emp-d2',
        employeeName: 'นุ',
        amount: 6000,
        notes: '',
      },
    ];

    const { entries, channelSplits } = buildPayrollLedgerWithChannelSplits({
      employees: testEmployees,
      workLogs,
      periodSummaries,
      salaryAdvances,
      categories,
      paidOnly: true,
      excludeDirectPaid: true,
      deductAdvances: true,
      includeDrivers: true,
      dateMode: 'payment_date',
    });

    // All 4 workers (daily + night-guard + daily_driver + night-only) combined into ONE unified payday row:
    // ลุงหล้า: 5,000 + 200 OT + 500 special = 5,700 (cash)
    // พ่อนา: 3,000 night = 3,000 (cash)
    // ลุงสม (emp-night-*): 1,000 night = 1,000 (cash)
    // นุ: 9,750 + 1,200 OT + 1,200 night - 6,000 adv = 6,150 (transfer)
    // Total net = 15,850 (cash 9,700 + bank 6,150)
    expect(entries).toHaveLength(1);
    expect(entries[0].date).toBe('2026-12-01');
    expect(entries[0].amount).toBe(15850);
    expect(entries[0].description).toBe(
      'ค่าแรงคนงาน+คนขับ+คนนอน งวดที่ 2 (16–30/11/69) · 4 คน · หักเบิก 6,000',
    );
    expect(entries[0].description).not.toContain('วัน)');
    expect(channelSplits.get(entries[0].id)).toEqual({
      cashAmount: 9700,
      bankAmount: 6150,
      cashCount: 3,
      bankCount: 1,
    });
  });

  it('combines all monthly staff across different paidBy parties into one single row when combineMonthly is true', () => {
    const testEmployees: FaEmployee[] = [
      { id: 'emp-joe', name: 'น้องโจว์', type: 'monthly', basePay: 12000, inactive: false },
      { id: 'emp-champ', name: 'น้าแชมป์', type: 'monthly', basePay: 15000, inactive: false },
      { id: 'emp-yem', name: 'พี่เยม', type: 'monthly', basePay: 23000, inactive: false },
    ];
    const periodSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'm1',
        periodKey: '2026-11:monthly',
        employeeId: 'emp-joe',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: '',
          positionAllowance: 0,
          otAmount: 0,
          otherIncome: 0,
          paidBy: 'A',
          paymentMethod: 'transfer',
          note: '',
        }),
      },
      {
        id: 'm2',
        periodKey: '2026-11:monthly',
        employeeId: 'emp-champ',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: '',
          positionAllowance: 0,
          otAmount: 0,
          otherIncome: 0,
          paidBy: 'A',
          paymentMethod: 'cash',
          note: '',
        }),
      },
      {
        id: 'm3',
        periodKey: '2026-11:monthly',
        employeeId: 'emp-yem',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: '',
          positionAllowance: 0,
          otAmount: 0,
          otherIncome: 0,
          paidBy: 'AB',
          paymentMethod: 'transfer',
          note: '',
        }),
      },
    ];

    // Default (LedgerPage / บัญชีบริษัท): stays split into 2 rows (ฝ่าย A + ฝ่าย A และ B)
    const splitEntries = buildPayrollLedgerEntries({
      employees: testEmployees,
      workLogs: [],
      periodSummaries,
      categories,
    });
    expect(splitEntries).toHaveLength(2);

    // Cashbook (combineMonthly: true): merges into 1 combined row with accurate cash/bank split
    const { entries, channelSplits } = buildPayrollLedgerWithChannelSplits({
      employees: testEmployees,
      workLogs: [],
      periodSummaries,
      categories,
      paidOnly: true,
      excludeDirectPaid: true,
      combineMonthly: true,
      dateMode: 'payment_date',
    });
    expect(entries).toHaveLength(1);
    expect(entries[0].amount).toBe(50000);
    expect(entries[0].description).toBe(
      'เงินเดือนพนักงานประจำรายเดือน (1–30/11/69) · 3 คน (น้องโจว์, น้าแชมป์, พี่เยม)',
    );
    expect(channelSplits.get(entries[0].id)).toEqual({
      cashAmount: 15000,
      bankAmount: 35000,
      cashCount: 1,
      bankCount: 2,
    });
  });

  it('deducts advances only from daily and daily_driver workers (keeping monthly gross) when deductDailyAdvances + includeDrivers are enabled', () => {
    const testEmployees: FaEmployee[] = [
      { id: 'emp-w1', name: 'พี่ฝรั่ง', type: 'daily', basePay: 450, inactive: false },
      { id: 'emp-d1', name: 'โอเว่น', type: 'daily_driver', basePay: 700, inactive: false },
      { id: 'emp-m1', name: 'พี่เยม', type: 'monthly', basePay: 30000, inactive: false },
    ];
    const workLogs: FaWorkLog[] = [
      { id: 'w1', workDate: '2026-11-01', employeeId: 'emp-w1', workDays: 12, amount: 5400, otAmount: 0, notes: '' },
      { id: 'w2', workDate: '2026-11-01', employeeId: 'emp-d1', workDays: 16, amount: 11200, otAmount: 0, notes: '' },
    ];
    const periodSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'sum-d1',
        periodKey: '2026-11:1-15',
        employeeId: 'emp-d1',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 3.5,
          otRate: 100,
          otAmount: 350,
          nightCount: 0,
          nightRate: 200,
          nightAmount: 0,
          note: '',
        }),
      },
      {
        id: 'sum-m1',
        periodKey: '2026-11:monthly',
        employeeId: 'emp-m1',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({
          position: '',
          positionAllowance: 0,
          otAmount: 0,
          otherIncome: 0,
          paidBy: 'AB',
          note: '',
        }),
      },
    ];
    const salaryAdvances = [
      {
        id: 'adv-w1',
        advanceDate: '2026-11-15',
        employeeId: 'emp-w1',
        employeeName: 'พี่ฝรั่ง',
        amount: 3000,
        notes: '',
      },
      {
        id: 'adv-d1',
        advanceDate: '2026-11-15',
        employeeId: 'emp-d1',
        employeeName: 'โอเว่น',
        amount: 7000,
        notes: '',
      },
      {
        id: 'adv-m1',
        advanceDate: '2026-11-10',
        employeeId: 'emp-m1',
        employeeName: 'พี่เยม',
        amount: 11500,
        notes: '',
      },
    ];

    const entries = buildPayrollLedgerEntries({
      employees: testEmployees,
      workLogs,
      periodSummaries,
      salaryAdvances,
      categories,
      includeDrivers: true,
      deductDailyAdvances: true,
    });

    const p1 = entries.find((e) => e.sourceId === 'payroll-live:2026-11:1-15')!;
    const monthly = entries.find((e) => e.sourceId === 'payroll-live:2026-11:monthly:AB')!;

    // Daily + driver combined, deducting advances: (5400 - 3000) + (11200 + 350 - 7000) = 2400 + 4550 = 6950
    expect(p1).toBeDefined();
    expect(p1.quantity).toBe(2);
    expect(p1.amount).toBe(6950);
    expect(p1.description).toContain('2 คน');

    // Monthly staff stays gross 30,000 (11,500 advance NOT deducted when only deductDailyAdvances is set)
    expect(monthly).toBeDefined();
    expect(monthly.amount).toBe(30000);
  });

  it('updates paidBy for both daily workers and daily drivers across mixed prior parties when includeDrivers is true', () => {
    const testEmployees: FaEmployee[] = [
      { id: 'emp-w1', name: 'ลุงหล้า', type: 'daily', basePay: 500, inactive: false },
      { id: 'emp-d1', name: 'โอเว่น', type: 'daily_driver', basePay: 700, inactive: false },
    ];
    const workLogs: FaWorkLog[] = [
      { id: 'w1', workDate: '2026-11-16', employeeId: 'emp-w1', workDays: 1, amount: 500, otAmount: 0, notes: '' },
      { id: 'w2', workDate: '2026-11-16', employeeId: 'emp-d1', workDays: 1, amount: 700, otAmount: 0, notes: '' },
    ];
    const periodSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'sum-w1',
        periodKey: '2026-11:16-end',
        employeeId: 'emp-w1',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 0,
          otRate: 100,
          otAmount: 0,
          nightCount: 0,
          nightRate: 200,
          nightAmount: 0,
          paidBy: 'AB',
          note: '',
        }),
      },
    ];

    const target = parsePayrollLedgerSourceId('payroll-live:2026-11:16-end')!;
    const updates = buildPayrollPaidBySummaryUpdates({
      target,
      nextPaidBy: 'A',
      employees: testEmployees,
      workLogs,
      periodSummaries,
      includeDrivers: true,
    });

    expect(updates.map((u) => u.employeeId).sort()).toEqual(['emp-d1', 'emp-w1']);
    for (const u of updates) {
      expect(parseDailyPeriodMeta(u.notes).paidBy).toBe('A');
    }
  });

  it('skips unpaid employees when updating payroll paidBy with paidOnly enabled', () => {
    const testEmployees: FaEmployee[] = [
      { id: 'emp-m-paid', name: 'พี่เยม', type: 'monthly', basePay: 23000, inactive: false },
      { id: 'emp-m-unpaid', name: 'พี่บี', type: 'monthly', basePay: 50000, inactive: false },
      { id: 'emp-w-paid', name: 'ลุงหล้า', type: 'daily', basePay: 500, inactive: false },
      { id: 'emp-w-unpaid', name: 'อาวาส', type: 'daily', basePay: 350, inactive: false },
    ];
    const workLogs: FaWorkLog[] = [
      { id: 'wl-1', workDate: '2026-11-05', employeeId: 'emp-w-paid', workDays: 1, amount: 500, otAmount: 0, notes: '' },
      { id: 'wl-2', workDate: '2026-11-05', employeeId: 'emp-w-unpaid', workDays: 1, amount: 350, otAmount: 0, notes: '' },
    ];
    const periodSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'sum-m-paid',
        periodKey: '2026-11:monthly',
        employeeId: 'emp-m-paid',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: '',
      },
      {
        id: 'sum-m-unpaid',
        periodKey: '2026-11:monthly',
        employeeId: 'emp-m-unpaid',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: '',
      },
      {
        id: 'sum-w-paid',
        periodKey: '2026-11:1-15',
        employeeId: 'emp-w-paid',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: '',
      },
      {
        id: 'sum-w-unpaid',
        periodKey: '2026-11:1-15',
        employeeId: 'emp-w-unpaid',
        paid: false,
        specialAmount: 0,
        advanceAmount: 0,
        notes: '',
      },
    ];

    const monthlyUpdates = buildPayrollPaidBySummaryUpdates({
      target: { monthKey: '2026-11', bucket: 'monthly', party: null },
      nextPaidBy: 'AB',
      employees: testEmployees,
      workLogs,
      periodSummaries,
      paidOnly: true,
    });
    expect(monthlyUpdates.map((u) => u.employeeId)).toEqual(['emp-m-paid']);

    const dailyUpdates = buildPayrollPaidBySummaryUpdates({
      target: { monthKey: '2026-11', bucket: '1-15', party: null },
      nextPaidBy: 'AB',
      employees: testEmployees,
      workLogs,
      periodSummaries,
      includeDrivers: true,
      paidOnly: true,
    });
    expect(dailyUpdates.map((u) => u.employeeId)).toEqual(['emp-w-paid']);
  });

  it('keeps monthly permanent staff salary at full gross amount (130,400 on 01/12/2569) and omits monthly advances when deductDailyAdvances + includeAdvances are used', () => {
    const testEmployees: FaEmployee[] = [
      { id: 'emp-m-joe', name: 'น้องโจว์', type: 'monthly', basePay: 12000, inactive: false },
      { id: 'emp-m-champ', name: 'น้าแชมป์', type: 'monthly', basePay: 15000, inactive: false },
      { id: 'emp-m-pum', name: 'น้าปุ้ม', type: 'monthly', basePay: 15000, inactive: false },
      { id: 'emp-m-bee', name: 'พี่บี', type: 'monthly', basePay: 50000, inactive: false },
      { id: 'emp-m-yem', name: 'พี่เยม', type: 'monthly', basePay: 23000, inactive: false },
      { id: 'emp-w-frang', name: 'พี่ฝรั่ง', type: 'daily', basePay: 500, inactive: false },
    ];
    const workLogs: FaWorkLog[] = [
      { id: 'w-frang', workDate: '2026-11-20', employeeId: 'emp-w-frang', workDays: 1, amount: 5000, otAmount: 0, notes: '' },
    ];
    const periodSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'sum-joe',
        periodKey: '2026-11:monthly',
        employeeId: 'emp-m-joe',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({ position: '', positionAllowance: 0, otAmount: 0, otherIncome: 400, paidBy: 'A', paymentMethod: 'transfer', note: '' }),
      },
      {
        id: 'sum-champ',
        periodKey: '2026-11:monthly',
        employeeId: 'emp-m-champ',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({ position: '', positionAllowance: 0, otAmount: 0, otherIncome: 0, paidBy: 'A', paymentMethod: 'transfer', note: '' }),
      },
      {
        id: 'sum-pum',
        periodKey: '2026-11:monthly',
        employeeId: 'emp-m-pum',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({ position: '', positionAllowance: 15000, otAmount: 0, otherIncome: 0, paidBy: 'A', paymentMethod: 'transfer', note: '' }),
      },
      {
        id: 'sum-bee',
        periodKey: '2026-11:monthly',
        employeeId: 'emp-m-bee',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({ position: '', positionAllowance: 0, otAmount: 0, otherIncome: 0, paidBy: 'AB', paymentMethod: 'cash', note: '' }),
      },
      {
        id: 'sum-yem',
        periodKey: '2026-11:monthly',
        employeeId: 'emp-m-yem',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeMonthlyPeriodMeta({ position: 'ผู้จัดการ', positionAllowance: 0, otAmount: 0, otherIncome: 0, paidBy: 'AB', paymentMethod: 'transfer', note: '' }),
      },
      {
        id: 'sum-frang',
        periodKey: '2026-11:16-end',
        employeeId: 'emp-w-frang',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({ otHours: 0, otRate: 100, otAmount: 0, nightCount: 0, nightRate: 200, nightAmount: 0, paidBy: 'AB', paymentMethod: 'cash', note: '' }),
      },
    ];
    const salaryAdvances = [
      {
        id: 'adv-yem-nov',
        advanceDate: '2026-11-10',
        employeeId: 'emp-m-yem',
        employeeName: 'พี่เยม',
        amount: 11500,
        notes: 'หักเบิกล่วงหน้า (พนักงานรายเดือน) · พี่เยม',
      },
      {
        id: 'adv-frang-nov',
        advanceDate: '2026-11-22',
        employeeId: 'emp-w-frang',
        employeeName: 'พี่ฝรั่ง',
        amount: 2000,
        notes: 'คำขอเบิกเงิน · เงินสด',
      },
    ];

    const { entries, channelSplits } = buildPayrollLedgerWithChannelSplits({
      employees: testEmployees,
      workLogs,
      periodSummaries,
      salaryAdvances,
      categories,
      paidOnly: true,
      excludeDirectPaid: true,
      deductDailyAdvances: true,
      includeAdvances: true,
      includeDrivers: true,
      combineMonthly: true,
      dateMode: 'payment_date',
    });

    // Monthly row on 2026-12-01 is full gross 130,400 (12,400 + 15,000 + 30,000 + 50,000 + 23,000), NOT 118,900
    const monthlyRow = entries.find((e) => e.id === 'payroll-live-2026-11-monthly')!;
    expect(monthlyRow.date).toBe('2026-12-01');
    expect(monthlyRow.amount).toBe(130400);
    expect(channelSplits.get(monthlyRow.id)).toEqual({
      cashAmount: 50000,
      bankAmount: 80400,
      cashCount: 1,
      bankCount: 4,
    });

    // Monthly employee advance (พี่เยม 11,500) is NOT emitted as a standalone advance row
    expect(entries.find((e) => e.id === 'salary-advance-live-adv-yem-nov')).toBeUndefined();

    // Daily worker advance (พี่ฝรั่ง 2,000) IS emitted on 2026-11-22 and deducted from 2026-12-01 daily payday (5,000 - 2,000 = 3,000)
    expect(entries.find((e) => e.id === 'salary-advance-live-adv-frang-nov')?.amount).toBe(2000);
    expect(entries.find((e) => e.id === 'payroll-live-2026-11-16-end')?.amount).toBe(3000);

    // Conversely, when deductAdvances + includeAdvances are used (company-ledger & wallet),
    // พี่เยม's 11,500 advance IS deducted from the 01/12/2569 payout (130,400 -> 118,900) and emitted on 10/11/2569.
    const netResult = buildPayrollLedgerWithChannelSplits({
      employees: testEmployees,
      workLogs,
      periodSummaries,
      salaryAdvances,
      categories,
      paidOnly: true,
      excludeDirectPaid: true,
      deductAdvances: true,
      includeAdvances: true,
      includeDrivers: true,
      combineMonthly: true,
      dateMode: 'payment_date',
    });
    const netMonthlyRow = netResult.entries.find((e) => e.id === 'payroll-live-2026-11-monthly')!;
    expect(netMonthlyRow.date).toBe('2026-12-01');
    expect(netMonthlyRow.amount).toBe(118900);
    expect(netResult.channelSplits.get(netMonthlyRow.id)).toEqual({
      cashAmount: 50000,
      bankAmount: 68900,
      cashCount: 1,
      bankCount: 4,
    });
    const yemAdvRow = netResult.entries.find((e) => e.id === 'salary-advance-live-adv-yem-nov');
    expect(yemAdvRow?.date).toBe('2026-11-10');
    expect(yemAdvRow?.amount).toBe(11500);
  });

  it('preserves night-guard pay (and paidBy updates) for a daily worker removed from the daytime table (excluded: true)', () => {
    const testEmployees: FaEmployee[] = [
      { id: 'emp-na', name: 'พ่อนา', type: 'daily', basePay: 450, inactive: false },
      { id: 'emp-w1', name: 'ลุงหล้า', type: 'daily', basePay: 500, inactive: false },
    ];
    const workLogs: FaWorkLog[] = [
      // Daytime log for พ่อนา should be ignored because excluded: true
      { id: 'w-na-1', workDate: '2026-12-01', employeeId: 'emp-na', workDays: 1, amount: 450, otAmount: 0, notes: '' },
      { id: 'w-lha-1', workDate: '2026-12-01', employeeId: 'emp-w1', workDays: 1, amount: 500, otAmount: 0, notes: '' },
    ];
    const periodSummaries: FaWorkPeriodSummary[] = [
      {
        id: 'sum-na',
        periodKey: '2026-12:1-15',
        employeeId: 'emp-na',
        paid: true,
        specialAmount: 200,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 2,
          otRate: 100,
          otAmount: 200,
          nightCount: 15,
          nightRate: 200,
          nightAmount: 3000,
          nightListed: true,
          paidBy: 'AB',
          excluded: true,
          note: '',
        }),
      },
      {
        id: 'sum-lha',
        periodKey: '2026-12:1-15',
        employeeId: 'emp-w1',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: serializeDailyPeriodMeta({
          otHours: 0,
          otRate: 100,
          otAmount: 0,
          nightCount: 0,
          nightRate: 200,
          nightAmount: 0,
          paidBy: 'AB',
          note: '',
        }),
      },
    ];

    const entries = buildPayrollLedgerEntries({
      employees: testEmployees,
      workLogs,
      periodSummaries,
      categories,
      paidOnly: true,
    });
    const p1 = entries.find((e) => e.id === 'payroll-live-2026-12-1-15-AB')!;
    expect(p1).toBeDefined();
    // 500 (ลุงหล้า) + 3,000 (พ่อนา night-guard only; excludes 450 wage, 200 OT, 200 special) = 3,500
    expect(p1.amount).toBe(3500);

    const target = parsePayrollLedgerSourceId(p1.sourceId!)!;
    const updates = buildPayrollPaidBySummaryUpdates({
      target,
      nextPaidBy: 'A',
      employees: testEmployees,
      workLogs,
      periodSummaries,
      paidOnly: true,
    });
    expect(updates.map((u) => u.employeeId).sort()).toEqual(['emp-na', 'emp-w1']);
    const naUpdate = updates.find((u) => u.employeeId === 'emp-na')!;
    expect(parseDailyPeriodMeta(naUpdate.notes)).toMatchObject({
      paidBy: 'A',
      excluded: true,
      nightAmount: 3000,
    });
  });
});
