import { describe, expect, it } from 'vitest';
import {
  buildFullPeriodNightDays,
  calcNightAmount,
  calcNightGuardOnlyTotals,
  DEFAULT_NIGHT_RATE,
  hasActiveNightGuardInSummary,
  isPeriodSummaryExcluded,
  parseDailyPeriodMeta,
  parseEmployeePaymentDefault,
  parseMonthlyPeriodMeta,
  resolvePaymentMethod,
  serializeDailyPeriodMeta,
  serializeEmployeePaymentDefault,
  serializeMonthlyPeriodMeta,
  summarizeNightDays,
  summarizePayrollPaymentMethods,
} from './payrollMeta';

describe('payrollMeta night guard helpers', () => {
  it('calculates night amount cleanly for whole and decimal nights', () => {
    expect(DEFAULT_NIGHT_RATE).toBe(200);
    expect(calcNightAmount(5, 200)).toBe(1000);
    expect(calcNightAmount(3, 250)).toBe(750);
    expect(calcNightAmount(2.5, 150)).toBe(375);
    expect(calcNightAmount(0, 200)).toBe(0);
    expect(calcNightAmount(-2, 200)).toBe(0);
  });

  it('preserves custom nightRate in serialized metadata even when nightCount is 0', () => {
    const raw = serializeDailyPeriodMeta({
      otHours: 0,
      otRate: 100,
      otAmount: 0,
      nightCount: 0,
      nightRate: 250,
      nightAmount: 0,
      note: 'นอนเฝ้าท่า',
    });

    const parsed = parseDailyPeriodMeta(raw);
    expect(parsed.nightRate).toBe(250);
    expect(parsed.nightCount).toBe(0);
    expect(parsed.note).toBe('นอนเฝ้าท่า');
  });

  it('still serializes plain note text when all numeric fields are default', () => {
    const raw = serializeDailyPeriodMeta({
      otHours: 0,
      otRate: 100,
      otAmount: 0,
      nightCount: 0,
      nightRate: 200,
      nightAmount: 0,
      note: 'ปกติ',
    });
    expect(raw).toBe('ปกติ');
  });

  it('round-trips per-period excluded flag for daily and monthly summaries', () => {
    const excludedDaily = serializeDailyPeriodMeta({
      otHours: 0,
      otRate: 100,
      otAmount: 0,
      nightCount: 0,
      nightRate: 200,
      nightAmount: 0,
      excluded: true,
      note: '',
    });
    expect(isPeriodSummaryExcluded({ notes: excludedDaily })).toBe(true);
    expect(parseDailyPeriodMeta(excludedDaily).excluded).toBe(true);

    const restoredDaily = serializeDailyPeriodMeta({
      ...parseDailyPeriodMeta(excludedDaily),
      excluded: false,
    });
    expect(restoredDaily).toBe('');
    expect(isPeriodSummaryExcluded({ notes: restoredDaily })).toBe(false);

    const excludedMonthly = serializeMonthlyPeriodMeta({
      position: 'บัญชี',
      positionAllowance: 2000,
      otAmount: 0,
      otherIncome: 0,
      paidBy: 'A',
      excluded: true,
      note: 'ลาพัก',
    });
    expect(isPeriodSummaryExcluded({ notes: excludedMonthly })).toBe(true);
    expect(parseMonthlyPeriodMeta(excludedMonthly)).toMatchObject({
      position: 'บัญชี',
      positionAllowance: 2000,
      paidBy: 'A',
      excluded: true,
      note: 'ลาพัก',
    });

    const restoredMonthly = serializeMonthlyPeriodMeta({
      ...parseMonthlyPeriodMeta(excludedMonthly),
      excluded: false,
    });
    expect(isPeriodSummaryExcluded({ notes: restoredMonthly })).toBe(false);
    expect(parseMonthlyPeriodMeta(restoredMonthly).position).toBe('บัญชี');
    expect(isPeriodSummaryExcluded(undefined)).toBe(false);
    expect(isPeriodSummaryExcluded({ notes: 'plain note' })).toBe(false);
  });

  it('summarizes and round-trips per-day nightDays and nightListed flag without data loss', () => {
    const summary = summarizeNightDays({ '1': 200, '2': 200, '5': 100 }, 200);
    expect(summary).toEqual({ nightCount: 2.5, nightAmount: 500 });

    const raw = serializeDailyPeriodMeta({
      otHours: 0,
      otRate: 100,
      otAmount: 0,
      nightCount: summary.nightCount,
      nightRate: 200,
      nightAmount: summary.nightAmount,
      nightDays: { '1': 200, '2': 200, '5': 100, '6': 0 },
      nightListed: true,
      note: 'เฝ้าท่าเรือ',
    });

    const parsed = parseDailyPeriodMeta(raw);
    expect(parsed.nightDays).toEqual({ '1': 200, '2': 200, '5': 100 });
    expect(parsed.nightListed).toBe(true);
    expect(parsed.nightCount).toBe(2.5);
    expect(parsed.nightAmount).toBe(500);
    expect(parsed.note).toBe('เฝ้าท่าเรือ');
  });

  it('builds full-period nightDays map for 1-15 and 16-end halves', () => {
    const p1Days = Array.from({ length: 15 }, (_, i) => i + 1);
    const fullP1 = buildFullPeriodNightDays(p1Days, 200);
    expect(Object.keys(fullP1)).toHaveLength(15);
    expect(fullP1['1']).toBe(200);
    expect(fullP1['15']).toBe(200);
    expect(summarizeNightDays(fullP1, 200)).toEqual({ nightCount: 15, nightAmount: 3000 });

    const p2OctDays = Array.from({ length: 16 }, (_, i) => i + 16);
    const fullP2 = buildFullPeriodNightDays(p2OctDays, 250);
    expect(Object.keys(fullP2)).toHaveLength(16);
    expect(fullP2['16']).toBe(250);
    expect(fullP2['31']).toBe(250);
    expect(summarizeNightDays(fullP2, 250)).toEqual({ nightCount: 16, nightAmount: 4000 });
  });

  it('round-trips paymentMethod (cash/transfer) in daily, monthly, and employee default metadata', () => {
    const dailyCash = serializeDailyPeriodMeta({
      otHours: 0,
      otRate: 100,
      otAmount: 0,
      nightCount: 0,
      nightRate: 200,
      nightAmount: 0,
      paymentMethod: 'cash',
      note: '',
    });
    expect(parseDailyPeriodMeta(dailyCash).paymentMethod).toBe('cash');

    const dailyCleared = serializeDailyPeriodMeta({
      ...parseDailyPeriodMeta(dailyCash),
      paymentMethod: null,
    });
    expect(dailyCleared).toBe('');
    expect(parseDailyPeriodMeta(dailyCleared).paymentMethod).toBeNull();

    const monthlyTransfer = serializeMonthlyPeriodMeta({
      position: 'ผู้จัดการ',
      positionAllowance: 5000,
      otAmount: 0,
      otherIncome: 0,
      paidBy: 'A',
      paymentMethod: 'transfer',
      note: '',
    });
    expect(parseMonthlyPeriodMeta(monthlyTransfer)).toMatchObject({
      position: 'ผู้จัดการ',
      paidBy: 'A',
      paymentMethod: 'transfer',
    });

    const defRaw = serializeEmployeePaymentDefault('cash');
    expect(parseEmployeePaymentDefault(defRaw)).toBe('cash');
    expect(serializeEmployeePaymentDefault(null)).toBe('');
    expect(resolvePaymentMethod(null, 'cash')).toBe('cash');
    expect(resolvePaymentMethod('transfer', 'cash')).toBe('transfer');
    expect(resolvePaymentMethod(null, null)).toBeNull();
  });

  it('summarizes cash, transfer, and unset payroll payouts with paid vs unpaid net totals', () => {
    const summary = summarizePayrollPaymentMethods([
      {
        key: 'daily:e1',
        employeeId: 'e1',
        name: 'ลุงทองดี',
        groupLabel: 'คนงานรายวัน',
        periodKind: 'daily',
        paymentMethod: 'cash',
        totalEarnings: 5000,
        advanceAmount: 1000,
        netPay: 4000,
        paid: false,
      },
      {
        key: 'daily:e2',
        employeeId: 'e2',
        name: 'วิชัย',
        groupLabel: 'คนงานรายวัน',
        periodKind: 'daily',
        paymentMethod: 'cash',
        totalEarnings: 3000,
        advanceAmount: 0,
        netPay: 3000,
        paid: true,
      },
      {
        key: 'monthly:m1',
        employeeId: 'm1',
        name: 'สมชาย',
        groupLabel: 'ผู้จัดการ',
        periodKind: 'monthly',
        paymentMethod: 'transfer',
        totalEarnings: 30000,
        advanceAmount: 5000,
        netPay: 25000,
        paid: false,
      },
      {
        key: 'daily:d1',
        employeeId: 'd1',
        name: 'นุ',
        groupLabel: 'คนขับรถรายวัน',
        periodKind: 'daily',
        paymentMethod: null,
        totalEarnings: 7000,
        advanceAmount: 0,
        netPay: 7000,
        paid: false,
      },
    ]);

    expect(summary.cash).toMatchObject({
      count: 2,
      totalEarnings: 8000,
      totalAdvances: 1000,
      totalNetPay: 7000,
      paidCount: 1,
      unpaidCount: 1,
      unpaidNetPay: 4000,
    });
    expect(summary.transfer).toMatchObject({
      count: 1,
      totalEarnings: 30000,
      totalAdvances: 5000,
      totalNetPay: 25000,
      paidCount: 0,
      unpaidCount: 1,
      unpaidNetPay: 25000,
    });
    expect(summary.unset).toMatchObject({
      count: 1,
      totalNetPay: 7000,
    });
    expect(summary.grandCount).toBe(4);
    expect(summary.grandEarnings).toBe(45000);
    expect(summary.grandAdvances).toBe(6000);
    expect(summary.grandNetPay).toBe(39000);
  });

  it('detects active night-guard participation and computes night-guard-only totals independently of day exclusion', () => {
    const excludedWithNight = serializeDailyPeriodMeta({
      otHours: 4,
      otRate: 100,
      otAmount: 400,
      nightCount: 15,
      nightRate: 200,
      nightAmount: 3000,
      nightListed: true,
      excluded: true,
      note: 'นอนอย่างเดียว',
    });
    const excludedWithoutNight = serializeDailyPeriodMeta({
      otHours: 2,
      otRate: 100,
      otAmount: 200,
      nightCount: 0,
      nightRate: 200,
      nightAmount: 0,
      excluded: true,
      note: '',
    });

    expect(hasActiveNightGuardInSummary({ notes: excludedWithNight })).toBe(true);
    expect(hasActiveNightGuardInSummary({ notes: excludedWithoutNight })).toBe(false);
    expect(hasActiveNightGuardInSummary(undefined)).toBe(false);

    const totals = calcNightGuardOnlyTotals(parseDailyPeriodMeta(excludedWithNight), 500);
    expect(totals).toEqual({
      workedDays: 0,
      leaveDays: 0,
      regularWage: 0,
      otHours: 0,
      otAmount: 0,
      nightCount: 15,
      nightAmount: 3000,
      specialAmount: 0,
      totalEarnings: 3000,
      advanceAmount: 500,
      netPay: 2500,
    });
  });
});
