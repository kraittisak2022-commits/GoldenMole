import { supabase } from '../lib/supabase';
import { fetchAllSupabaseRows } from '../lib/supabasePagination';
import type { FaWorkLog } from '../types';
import { newId } from '../types';

const map = (row: any): FaWorkLog => ({
  id: row.id,
  workDate: row.work_date,
  employeeId: row.employee_id,
  workDays: Number(row.work_days) > 0 ? Number(row.work_days) : 1,
  amount: Number(row.amount) || 0,
  otAmount: Number(row.ot_amount) || 0,
  notes: row.notes || '',
  createdAt: row.created_at,
});

export async function listWorkLogs(opts?: {
  monthKey?: string;
  employeeIds?: string[];
}): Promise<FaWorkLog[]> {
  const rows = await fetchAllSupabaseRows(() => {
    let q = supabase
      .from('fa_work_logs')
      .select('*')
      .order('work_date', { ascending: true })
      .order('id', { ascending: true });
    if (opts?.monthKey) {
      const from = `${opts.monthKey}-01`;
      const to = `${opts.monthKey}-31`;
      q = q.gte('work_date', from).lte('work_date', to);
    }
    if (opts?.employeeIds?.length) q = q.in('employee_id', opts.employeeIds);
    return q;
  });
  return rows.map(map);
}

export async function saveWorkLog(input: {
  id?: string;
  workDate: string;
  employeeId: string;
  workDays?: number;
  amount?: number;
  otAmount?: number;
  notes?: string;
}): Promise<FaWorkLog> {
  const id = input.id || newId('wlog');
  const workDays = Number(input.workDays);
  const amount = Number(input.amount);
  const row = {
    id,
    work_date: input.workDate,
    employee_id: input.employeeId,
    work_days: workDays > 0 ? workDays : 1,
    amount: amount >= 0 ? amount : 0,
    ot_amount: Number(input.otAmount) || 0,
    notes: (input.notes || '').trim(),
  };
  const { data, error } = await supabase
    .from('fa_work_logs')
    .upsert(row, { onConflict: 'employee_id,work_date' })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return map(data);
}

export async function deleteWorkLog(id: string): Promise<void> {
  const { error } = await supabase.from('fa_work_logs').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

/** Set or clear a day's wage (or mark leave via notes='ลา'). amount <= 0 without leave deletes the log. */
export async function setWorkDayAmount(input: {
  employeeId: string;
  workDate: string;
  amount: number;
  workDays?: number;
  notes?: string;
  existingId?: string | null;
}): Promise<FaWorkLog | null> {
  const amount = Number(input.amount) || 0;
  const noteText = (input.notes || '').trim();
  const isLeave = noteText === 'ลา';
  if (amount <= 0 && !isLeave) {
    if (input.existingId) {
      await deleteWorkLog(input.existingId);
      return null;
    }
    const { error } = await supabase
      .from('fa_work_logs')
      .delete()
      .eq('employee_id', input.employeeId)
      .eq('work_date', input.workDate);
    if (error) throw new Error(error.message);
    return null;
  }
  const workDays = Number(input.workDays);
  return saveWorkLog({
    id: input.existingId || undefined,
    workDate: input.workDate,
    employeeId: input.employeeId,
    amount: isLeave ? 0 : amount,
    workDays: workDays > 0 ? workDays : 1,
    notes: noteText,
  });
}
