import { supabase } from '../lib/supabase';
import { fetchAllSupabaseRows } from '../lib/supabasePagination';
import { normalizePaymentChannel } from '../lib/walletCalc';
import type {
  EntryType,
  FaLedgerEntry,
  LedgerPaidBy,
  LedgerSource,
  PaymentChannel,
} from '../types';
import { newId } from '../types';

function normalizePaidBy(value: unknown): LedgerPaidBy | null {
  if (value === 'A' || value === 'B' || value === 'AB') return value;
  return null;
}

const map = (row: any): FaLedgerEntry => ({
  id: row.id,
  date: row.date,
  description: row.description || '',
  categoryId: row.category_id,
  entryType: row.entry_type,
  quantity: Number(row.quantity) > 0 ? Number(row.quantity) : 1,
  amount: Number(row.amount) || 0,
  paidBy: normalizePaidBy(row.paid_by),
  paymentChannel: normalizePaymentChannel(row.payment_channel),
  source: row.source || 'manual',
  sourceId: row.source_id,
  createdBy: row.created_by,
  createdAt: row.created_at,
});

export async function listLedgerEntries(): Promise<FaLedgerEntry[]> {
  const rows = await fetchAllSupabaseRows(() =>
    supabase
      .from('fa_ledger_entries')
      .select('*')
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: true }),
  );
  return rows.map(map);
}

export async function saveLedgerEntry(input: {
  id?: string;
  date: string;
  description: string;
  categoryId: string;
  entryType: EntryType;
  quantity?: number;
  amount: number;
  paidBy?: LedgerPaidBy | null;
  paymentChannel?: PaymentChannel | null;
  source?: LedgerSource;
  sourceId?: string | null;
  createdBy?: string | null;
}): Promise<FaLedgerEntry> {
  const id = input.id || newId('led');
  const quantity = Number(input.quantity);
  const row: Record<string, unknown> = {
    id,
    date: input.date,
    description: input.description.trim(),
    category_id: input.categoryId,
    entry_type: input.entryType,
    quantity: quantity > 0 ? quantity : 1,
    amount: Number(input.amount) || 0,
    paid_by: normalizePaidBy(input.paidBy),
    source: input.source || 'manual',
    source_id: input.sourceId ?? null,
    created_by: input.createdBy ?? null,
  };
  if (input.paymentChannel !== undefined) {
    row.payment_channel = normalizePaymentChannel(input.paymentChannel);
  }
  const { data, error } = await supabase.from('fa_ledger_entries').upsert(row).select('*').single();
  if (error) throw new Error(error.message);
  return map(data);
}

export async function deleteLedgerEntry(id: string): Promise<void> {
  const { error } = await supabase.from('fa_ledger_entries').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function updateLedgerEntryPaidBy(
  id: string,
  paidBy: LedgerPaidBy | null,
): Promise<void> {
  const { error } = await supabase
    .from('fa_ledger_entries')
    .update({ paid_by: normalizePaidBy(paidBy) })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function updateLedgerEntrySourceId(
  id: string,
  sourceId: string | null,
): Promise<void> {
  const { error } = await supabase
    .from('fa_ledger_entries')
    .update({ source_id: sourceId })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function updateLedgerEntryCategory(
  id: string,
  categoryId: string,
): Promise<void> {
  const trimmed = categoryId.trim();
  if (!trimmed) throw new Error('กรุณาเลือกหมวดหมู่');
  const { error } = await supabase
    .from('fa_ledger_entries')
    .update({ category_id: trimmed })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function updateLedgerEntryDescription(
  id: string,
  description: string,
): Promise<void> {
  const trimmed = description.trim();
  if (!trimmed) throw new Error('กรุณาระบุชื่อรายการ');
  const { error } = await supabase
    .from('fa_ledger_entries')
    .update({ description: trimmed })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function updateLedgerEntryPaymentChannel(
  id: string,
  paymentChannel: PaymentChannel,
): Promise<void> {
  const normalized = normalizePaymentChannel(paymentChannel);
  if (!normalized) throw new Error('ช่องทางรับ-จ่ายไม่ถูกต้อง');
  const { error } = await supabase
    .from('fa_ledger_entries')
    .update({ payment_channel: normalized })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function getLedgerById(id: string): Promise<FaLedgerEntry | null> {
  const { data, error } = await supabase.from('fa_ledger_entries').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? map(data) : null;
}
