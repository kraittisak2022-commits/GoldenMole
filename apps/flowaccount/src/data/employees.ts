import { supabase } from '../lib/supabase';
import { sortEmployeesDriversLast } from '../lib/workSchedule';
import type { FaEmployee, EmployeeType } from '../types';
import { newId } from '../types';

const map = (row: any): FaEmployee => ({
  id: row.id,
  name: row.name,
  type: row.type,
  basePay: Number(row.base_pay) || 0,
  inactive: !!row.inactive,
  hireDate: row.hire_date ?? null,
  reviewIntervalMonths:
    row.review_interval_months != null && Number(row.review_interval_months) > 0
      ? Number(row.review_interval_months)
      : null,
  nextReviewDate: row.next_review_date ?? null,
});

export async function listEmployees(opts?: { includeInactive?: boolean }): Promise<FaEmployee[]> {
  let q = supabase.from('fa_employees').select('*').order('name', { ascending: true });
  if (!opts?.includeInactive) q = q.eq('inactive', false);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return sortEmployeesDriversLast((data || []).map(map));
}

export async function saveEmployee(input: {
  id?: string;
  name: string;
  type: EmployeeType;
  basePay: number;
  hireDate?: string | null;
  reviewIntervalMonths?: number | null;
  nextReviewDate?: string | null;
}): Promise<FaEmployee> {
  const id = input.id || newId('emp');
  const row: Record<string, unknown> = {
    id,
    name: input.name.trim(),
    type: input.type,
    base_pay: Number(input.basePay) || 0,
    inactive: false,
  };
  if (input.hireDate !== undefined) {
    row.hire_date = input.hireDate?.trim() || null;
  }
  if (input.reviewIntervalMonths !== undefined) {
    row.review_interval_months =
      input.reviewIntervalMonths && Number(input.reviewIntervalMonths) > 0
        ? Math.trunc(Number(input.reviewIntervalMonths))
        : null;
  }
  if (input.nextReviewDate !== undefined) {
    row.next_review_date = input.nextReviewDate?.trim() || null;
  }
  const { data, error } = await supabase.from('fa_employees').upsert(row).select('*').single();
  if (error) throw new Error(error.message);
  return map(data);
}

export async function updateEmployeeReviewSchedule(
  id: string,
  patch: {
    name?: string;
    type?: EmployeeType;
    basePay?: number;
    hireDate?: string | null;
    reviewIntervalMonths?: number | null;
    nextReviewDate?: string | null;
  },
): Promise<FaEmployee> {
  const payload: Record<string, unknown> = {};
  if (patch.name !== undefined) payload.name = patch.name.trim();
  if (patch.type !== undefined) payload.type = patch.type;
  if (patch.basePay !== undefined) payload.base_pay = Number(patch.basePay) || 0;
  if (patch.hireDate !== undefined) payload.hire_date = patch.hireDate?.trim() || null;
  if (patch.reviewIntervalMonths !== undefined) {
    payload.review_interval_months =
      patch.reviewIntervalMonths && Number(patch.reviewIntervalMonths) > 0
        ? Math.trunc(Number(patch.reviewIntervalMonths))
        : null;
  }
  if (patch.nextReviewDate !== undefined) {
    payload.next_review_date = patch.nextReviewDate?.trim() || null;
  }
  const { data, error } = await supabase
    .from('fa_employees')
    .update(payload)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return map(data);
}

export async function setEmployeeInactive(id: string, inactive: boolean): Promise<void> {
  const { error } = await supabase.from('fa_employees').update({ inactive }).eq('id', id);
  if (error) throw new Error(error.message);
}
