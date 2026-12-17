import { localTodayIso } from '../lib/ledgerMonth';
import { resolveEmployeeBasePayForDate } from '../lib/salaryReviews';
import { supabase } from '../lib/supabase';
import type { FaEmployee, FaEmployeeSalaryReview, SalaryReviewOutcome } from '../types';
import { newId } from '../types';
import { updateEmployeeReviewSchedule } from './employees';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const mapReview = (row: any): FaEmployeeSalaryReview => ({
  id: row.id,
  employeeId: row.employee_id,
  reviewDate: row.review_date,
  effectiveDate: row.effective_date,
  outcome: row.outcome as SalaryReviewOutcome,
  previousPay: Number(row.previous_pay) || 0,
  newPay: Number(row.new_pay) || 0,
  deltaAmount: Number(row.delta_amount) || 0,
  nextReviewDate: row.next_review_date ?? null,
  reason: row.reason || '',
  reviewedBy: row.reviewed_by ?? null,
  createdAt: row.created_at,
});

export async function listEmployeeSalaryReviews(opts?: {
  employeeId?: string;
}): Promise<FaEmployeeSalaryReview[]> {
  let q = supabase
    .from('fa_employee_salary_reviews')
    .select('*')
    .order('effective_date', { ascending: false })
    .order('created_at', { ascending: false });
  if (opts?.employeeId) {
    q = q.eq('employee_id', opts.employeeId);
  }
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data || []).map(mapReview);
}

export async function recordEmployeeSalaryReview(input: {
  employee: FaEmployee;
  existingReviews?: readonly FaEmployeeSalaryReview[];
  reviewDate: string;
  effectiveDate: string;
  outcome: SalaryReviewOutcome;
  newPay?: number;
  reviewIntervalMonths?: number | null;
  nextReviewDate?: string | null;
  reason?: string;
  reviewedBy?: string | null;
  todayIso?: string;
}): Promise<{ review: FaEmployeeSalaryReview; updatedEmployee: FaEmployee }> {
  const reviewDate = input.reviewDate.trim();
  const effectiveDate = input.effectiveDate.trim() || reviewDate;
  const todayIso = input.todayIso || localTodayIso();
  const existingForEmp = (input.existingReviews || []).filter(
    (r) => r.employeeId === input.employee.id,
  );

  // Determine the baseline pay right before this effective date
  const previousPay = resolveEmployeeBasePayForDate(input.employee, effectiveDate, existingForEmp);
  const targetNewPay =
    input.outcome === 'approved_raise'
      ? round2(Number(input.newPay) || 0)
      : previousPay;

  if (input.outcome === 'approved_raise' && targetNewPay <= 0) {
    throw new Error('กรุณาระบุเงินเดือน/ค่าแรงใหม่ที่มากกว่า 0');
  }

  const deltaAmount = round2(targetNewPay - previousPay);
  const id = newId('srev');
  const nextReviewDate =
    input.nextReviewDate !== undefined ? input.nextReviewDate?.trim() || null : undefined;

  const insertRow = {
    id,
    employee_id: input.employee.id,
    review_date: reviewDate,
    effective_date: effectiveDate,
    outcome: input.outcome,
    previous_pay: previousPay,
    new_pay: targetNewPay,
    delta_amount: deltaAmount,
    next_review_date: nextReviewDate ?? input.employee.nextReviewDate ?? null,
    reason: (input.reason || '').trim(),
    reviewed_by: input.reviewedBy?.trim() || null,
  };

  const { data, error } = await supabase
    .from('fa_employee_salary_reviews')
    .insert(insertRow)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  const savedReview = mapReview(data);

  const combinedReviews = [...existingForEmp, savedReview];
  const employeePatch: {
    basePay?: number;
    reviewIntervalMonths?: number | null;
    nextReviewDate?: string | null;
  } = {};

  if (nextReviewDate !== undefined) {
    employeePatch.nextReviewDate = nextReviewDate;
  }
  if (input.reviewIntervalMonths !== undefined) {
    employeePatch.reviewIntervalMonths = input.reviewIntervalMonths;
  }
  if (input.outcome === 'approved_raise' && effectiveDate <= todayIso) {
    employeePatch.basePay = resolveEmployeeBasePayForDate(
      input.employee,
      todayIso,
      combinedReviews,
    );
  }

  const updatedEmployee =
    Object.keys(employeePatch).length > 0
      ? await updateEmployeeReviewSchedule(input.employee.id, employeePatch)
      : input.employee;

  return { review: savedReview, updatedEmployee };
}

export async function deleteEmployeeSalaryReview(input: {
  review: FaEmployeeSalaryReview;
  employee: FaEmployee;
  allReviews: readonly FaEmployeeSalaryReview[];
  todayIso?: string;
}): Promise<FaEmployee> {
  const { error } = await supabase
    .from('fa_employee_salary_reviews')
    .delete()
    .eq('id', input.review.id);
  if (error) throw new Error(error.message);

  if (input.review.outcome !== 'approved_raise') {
    return input.employee;
  }

  const remaining = input.allReviews.filter(
    (r) => r.employeeId === input.employee.id && r.id !== input.review.id,
  );
  const remainingRaises = remaining.filter((r) => r.outcome === 'approved_raise');
  const todayIso = input.todayIso || localTodayIso();

  const restoredPay =
    remainingRaises.length > 0
      ? resolveEmployeeBasePayForDate(input.employee, todayIso, remaining)
      : round2(Number(input.review.previousPay) || input.employee.basePay);

  if (restoredPay === input.employee.basePay) {
    return input.employee;
  }
  return updateEmployeeReviewSchedule(input.employee.id, { basePay: restoredPay });
}
