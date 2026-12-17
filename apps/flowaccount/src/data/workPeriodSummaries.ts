import { supabase } from '../lib/supabase';
import { fetchAllSupabaseRows } from '../lib/supabasePagination';
import type { FaWorkPeriodSummary } from '../types';
import { newId } from '../types';

const map = (row: any): FaWorkPeriodSummary => ({
  id: row.id,
  periodKey: row.period_key,
  employeeId: row.employee_id,
  paid: !!row.paid,
  specialAmount: Number(row.special_amount) || 0,
  advanceAmount: Number(row.advance_amount) || 0,
  notes: row.notes || '',
  createdAt: row.created_at,
});

export async function listWorkPeriodSummaries(periodKey: string): Promise<FaWorkPeriodSummary[]> {
  const rows = await fetchAllSupabaseRows(() =>
    supabase
      .from('fa_work_period_summaries')
      .select('*')
      .eq('period_key', periodKey)
      .order('id', { ascending: true }),
  );
  return rows.map(map);
}

export async function listWorkPeriodSummariesByMonth(monthKey: string): Promise<FaWorkPeriodSummary[]> {
  const rows = await fetchAllSupabaseRows(() =>
    supabase
      .from('fa_work_period_summaries')
      .select('*')
      .like('period_key', `${monthKey}:%`)
      .order('id', { ascending: true }),
  );
  return rows.map(map);
}

export async function listAllWorkPeriodSummaries(): Promise<FaWorkPeriodSummary[]> {
  const rows = await fetchAllSupabaseRows(() =>
    supabase.from('fa_work_period_summaries').select('*').order('id', { ascending: true }),
  );
  return rows.map(map);
}

export async function saveWorkPeriodSummary(input: {
  id?: string;
  periodKey: string;
  employeeId: string;
  paid?: boolean;
  specialAmount?: number;
  advanceAmount?: number;
  notes?: string;
}): Promise<FaWorkPeriodSummary> {
  let id = input.id;
  if (!id) {
    const { data: existing } = await supabase
      .from('fa_work_period_summaries')
      .select('id')
      .eq('period_key', input.periodKey)
      .eq('employee_id', input.employeeId)
      .maybeSingle();
    id = existing?.id || newId('wps');
  }
  const row = {
    id,
    period_key: input.periodKey,
    employee_id: input.employeeId,
    paid: !!input.paid,
    special_amount: Number(input.specialAmount) || 0,
    advance_amount: Number(input.advanceAmount) || 0,
    notes: (input.notes || '').trim(),
  };
  const { data, error } = await supabase
    .from('fa_work_period_summaries')
    .upsert(row)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return map(data);
}

export async function upsertWorkPeriodSummaries(
  items: Array<{
    id?: string;
    periodKey: string;
    employeeId: string;
    paid?: boolean;
    specialAmount?: number;
    advanceAmount?: number;
    notes?: string;
  }>,
): Promise<void> {
  if (items.length === 0) return;
  const rows = items.map((item) => ({
    id: item.id || newId('wps'),
    period_key: item.periodKey,
    employee_id: item.employeeId,
    paid: !!item.paid,
    special_amount: Number(item.specialAmount) || 0,
    advance_amount: Number(item.advanceAmount) || 0,
    notes: (item.notes || '').trim(),
  }));
  const { error } = await supabase
    .from('fa_work_period_summaries')
    .upsert(rows, { onConflict: 'period_key,employee_id' });
  if (error) throw new Error(error.message);
}
