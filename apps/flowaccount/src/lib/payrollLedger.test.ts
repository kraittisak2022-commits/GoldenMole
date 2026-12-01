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
  buildPayrollPaidBySummaryUpdates,
  isDerivedPayrollEntry,
  mergeLedgerWithPayroll,
  parsePayrollLedgerSourceId,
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
    expect(p1.description).toContain('1.5 วัน');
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
});
