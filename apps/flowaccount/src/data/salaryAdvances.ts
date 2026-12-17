import { supabase } from '../lib/supabase';
import { fetchAllSupabaseRows } from '../lib/supabasePagination';
import { normalizePaymentChannel } from '../lib/walletCalc';
import type { FaSalaryAdvance, PaymentChannel } from '../types';
import { newId } from '../types';

const map = (row: any): FaSalaryAdvance => ({
  id: row.id,
  advanceDate: row.advance_date,
  employeeId: row.employee_id,
  employeeName: row.employee_name || '',
  amount: Number(row.amount) || 0,
  notes: row.notes || '',
  paymentChannel: normalizePaymentChannel(row.payment_channel),
  createdAt: row.created_at,
});

export async function listSalaryAdvances(opts?: {
  monthKey?: string;
}): Promise<FaSalaryAdvance[]> {
  const rows = await fetchAllSupabaseRows(() => {
    let q = supabase
      .from('fa_salary_advances')
      .select('*')
      .order('advance_date', { ascending: false })
      .order('id', { ascending: true });
    if (opts?.monthKey) {
      q = q.gte('advance_date', `${opts.monthKey}-01`).lte('advance_date', `${opts.monthKey}-31`);
    }
    return q;
  });
  return rows.map(map);
}

export async function saveSalaryAdvance(input: {
  id?: string;
  advanceDate: string;
  employeeId: string;
  employeeName: string;
  amount: number;
  notes?: string;
  paymentChannel?: PaymentChannel | null;
}): Promise<FaSalaryAdvance> {
  const id = input.id || newId('adv');
  const row: Record<string, unknown> = {
    id,
    advance_date: input.advanceDate,
    employee_id: input.employeeId,
    employee_name: input.employeeName.trim(),
    amount: Number(input.amount) || 0,
    notes: (input.notes || '').trim(),
  };
  if (input.paymentChannel !== undefined) {
    row.payment_channel = normalizePaymentChannel(input.paymentChannel);
  }
  const { data, error } = await supabase.from('fa_salary_advances').upsert(row).select('*').single();
  if (error) throw new Error(error.message);
  return map(data);
}

export async function updateSalaryAdvancePaymentChannel(
  id: string,
  paymentChannel: PaymentChannel,
): Promise<void> {
  const normalized = normalizePaymentChannel(paymentChannel);
  if (!normalized) throw new Error('ช่องทางรับ-จ่ายไม่ถูกต้อง');
  const { error } = await supabase
    .from('fa_salary_advances')
    .update({ payment_channel: normalized })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function deleteSalaryAdvance(id: string): Promise<void> {
  const { error } = await supabase.from('fa_salary_advances').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

/** Sum advances per employee for dates in the given set (YYYY-MM-DD). */
export function sumAdvancesByEmployee(
  advances: FaSalaryAdvance[],
  dateSet: Set<string>,
): Map<string, number> {
  const map = new Map<string, number>();
  for (const row of advances) {
    if (!dateSet.has(row.advanceDate)) continue;
    map.set(row.employeeId, (map.get(row.employeeId) || 0) + (Number(row.amount) || 0));
  }
  return map;
}
