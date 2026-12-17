import { describe, expect, it } from 'vitest';
import {
  addMonthsIso,
  applySalaryReviewsForMonth,
  classifyEmployeeReviewStatus,
  computeNextReviewDate,
  formatReviewIntervalLabel,
  getScheduledFutureRaise,
  resolveEmployeeBasePayForDate,
  resolveEmployeeBasePayForMonth,
  summarizeReviewDueBuckets,
} from './salaryReviews';
import { buildPayrollLedgerEntries } from './payrollLedger';
import type { FaEmployee, FaEmployeeSalaryReview, FaWorkPeriodSummary } from '../types';

const EMP_MONTHLY: FaEmployee = {
  id: 'emp-m1',
  name: 'น้องโจว์',
  type: 'monthly',
  basePay: 14000,
  inactive: false,
  hireDate: '2026-06-01',
  reviewIntervalMonths: 6,
  nextReviewDate: '2026-12-01',
};

const EMP_DAILY: FaEmployee = {
  id: 'emp-d1',
  name: 'ลุงหล้า',
  type: 'daily',
  basePay: 500,
  inactive: false,
  hireDate: '2026-06-15',
  reviewIntervalMonths: 6,
  nextReviewDate: '2026-12-15',
};

describe('salaryReviews pure helpers', () => {
  it('adds calendar months with end-of-month clamping and computes next review date', () => {
    expect(addMonthsIso('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsIso('2026-08-31', 3)).toBe('2026-11-30');
    expect(computeNextReviewDate('2026-06-01', 6)).toBe('2026-12-01');
    expect(computeNextReviewDate('2026-06-01', 12)).toBe('2027-06-01');
    expect(computeNextReviewDate('2026-06-01', null)).toBeNull();
    expect(formatReviewIntervalLabel(3)).toBe('ทุก 3 เดือน');
    expect(formatReviewIntervalLabel(6)).toBe('ทุก 6 เดือน');
    expect(formatReviewIntervalLabel(12)).toBe('ทุก 1 ปี');
    expect(formatReviewIntervalLabel(null)).toBe('ยังไม่ตั้งรอบ');
  });

  it('classifies overdue, due_soon (within 30 days), scheduled, and unscheduled employees', () => {
    const today = '2026-12-03';
    expect(classifyEmployeeReviewStatus(EMP_MONTHLY, today)).toEqual({
      status: 'overdue',
      daysUntil: -2,
      badgeText: 'เลยกำหนด 2 วัน',
    });
    expect(classifyEmployeeReviewStatus(EMP_DAILY, today)).toEqual({
      status: 'due_soon',
      daysUntil: 12,
      badgeText: 'อีก 12 วัน',
    });
    const scheduledEmp: FaEmployee = {
      ...EMP_MONTHLY,
      id: 'emp-s1',
      nextReviewDate: '2027-03-01',
    };
    expect(classifyEmployeeReviewStatus(scheduledEmp, today).status).toBe('scheduled');
    const inactiveEmp: FaEmployee = { ...EMP_MONTHLY, id: 'emp-in', inactive: true };
    expect(classifyEmployeeReviewStatus(inactiveEmp, today).status).toBe('unscheduled');

    const buckets = summarizeReviewDueBuckets(
      [EMP_MONTHLY, EMP_DAILY, scheduledEmp, inactiveEmp],
      today,
    );
    expect(buckets.overdue.map((e) => e.id)).toEqual(['emp-m1']);
    expect(buckets.dueSoon.map((e) => e.id)).toEqual(['emp-d1']);
    expect(buckets.scheduled.map((e) => e.id)).toEqual(['emp-s1']);
    expect(buckets.unscheduled).toHaveLength(0);
  });

  it('resolves historical and future monthly basePay by effectiveDate without altering past months', () => {
    const reviews: FaEmployeeSalaryReview[] = [
      {
        id: 'srev-1',
        employeeId: 'emp-m1',
        reviewDate: '2026-12-03',
        effectiveDate: '2027-01-01',
        outcome: 'approved_raise',
        previousPay: 12000,
        newPay: 14000,
        deltaAmount: 2000,
        nextReviewDate: '2027-07-01',
        reason: 'ผ่านรอบประเมิน 6 เดือน',
      },
      {
        id: 'srev-2',
        employeeId: 'emp-m1',
        reviewDate: '2027-07-01',
        effectiveDate: '2027-07-01',
        outcome: 'approved_raise',
        previousPay: 14000,
        newPay: 15500,
        deltaAmount: 1500,
        nextReviewDate: '2028-01-01',
        reason: 'ปรับประจำรอบครึ่งปี',
      },
      {
        id: 'srev-3',
        employeeId: 'emp-m1',
        reviewDate: '2027-10-01',
        effectiveDate: '2027-10-01',
        outcome: 'no_change',
        previousPay: 15500,
        newPay: 15500,
        deltaAmount: 0,
        nextReviewDate: '2028-01-01',
        reason: 'คงเดิม',
      },
    ];

    // Past months before 2027-01 stay at original 12,000 (not overwritten by current basePay!)
    expect(resolveEmployeeBasePayForMonth(EMP_MONTHLY, '2026-10', reviews)).toBe(12000);
    expect(resolveEmployeeBasePayForMonth(EMP_MONTHLY, '2026-12', reviews)).toBe(12000);
    // 2027-01..2027-06 uses first raise (14,000)
    expect(resolveEmployeeBasePayForMonth(EMP_MONTHLY, '2027-01', reviews)).toBe(14000);
    expect(resolveEmployeeBasePayForMonth(EMP_MONTHLY, '2027-06', reviews)).toBe(14000);
    // 2027-07 onwards uses second raise (15,500)
    expect(resolveEmployeeBasePayForMonth(EMP_MONTHLY, '2027-07', reviews)).toBe(15500);
    expect(resolveEmployeeBasePayForMonth(EMP_MONTHLY, '2027-11', reviews)).toBe(15500);

    // Date-based resolution + upcoming scheduled raise detection
    expect(resolveEmployeeBasePayForDate(EMP_MONTHLY, '2026-12-03', reviews)).toBe(12000);
    expect(resolveEmployeeBasePayForDate(EMP_MONTHLY, '2027-01-01', reviews)).toBe(14000);
    expect(getScheduledFutureRaise('emp-m1', reviews, '2026-12-03')?.id).toBe('srev-1');

    // applySalaryReviewsForMonth updates only monthly employees
    const appliedDec = applySalaryReviewsForMonth([EMP_MONTHLY, EMP_DAILY], '2026-12', reviews);
    expect(appliedDec[0].basePay).toBe(12000);
    expect(appliedDec[1].basePay).toBe(500);

    // End-to-end verification in buildPayrollLedgerEntries across Dec 2026 vs Jan 2027
    const summaries: FaWorkPeriodSummary[] = [
      {
        id: 'wps-dec',
        periodKey: '2026-12:monthly',
        employeeId: 'emp-m1',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: '',
      },
      {
        id: 'wps-jan',
        periodKey: '2027-01:monthly',
        employeeId: 'emp-m1',
        paid: true,
        specialAmount: 0,
        advanceAmount: 0,
        notes: '',
      },
    ];
    const decEntries = buildPayrollLedgerEntries({
      employees: [EMP_MONTHLY],
      workLogs: [],
      periodSummaries: summaries,
      salaryReviews: reviews,
      monthKey: '2026-12',
    });
    const janEntries = buildPayrollLedgerEntries({
      employees: [EMP_MONTHLY],
      workLogs: [],
      periodSummaries: summaries,
      salaryReviews: reviews,
      monthKey: '2027-01',
    });
    expect(decEntries[0].amount).toBe(12000);
    expect(janEntries[0].amount).toBe(14000);
  });
});
