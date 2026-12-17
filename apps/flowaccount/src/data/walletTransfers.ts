import { supabase } from '../lib/supabase';
import type { FaWalletTransfer, WalletTransferDirection } from '../types';
import { newId } from '../types';

const TABLE = 'fa_wallet_transfers';
const LOCAL_STORAGE_KEY = 'fa_wallet_transfers_v1';

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === 'PGRST205' || error.code === '42P01') return true;
  const msg = String(error.message ?? '').toLowerCase();
  return msg.includes('could not find the table') || msg.includes('does not exist');
}

function normalizeDirection(value: unknown): WalletTransferDirection {
  return value === 'cash_to_bank' ? 'cash_to_bank' : 'bank_to_cash';
}

function mapRow(row: Record<string, unknown>): FaWalletTransfer {
  return {
    id: String(row.id || ''),
    transferDate: String(row.transfer_date ?? row.transferDate ?? ''),
    direction: normalizeDirection(row.direction),
    amount: Math.round((Number(row.amount) || 0) * 100) / 100,
    description: String(row.description ?? ''),
    note: String(row.note ?? ''),
    createdBy:
      typeof (row.created_by ?? row.createdBy) === 'string' &&
      String(row.created_by ?? row.createdBy).trim()
        ? String(row.created_by ?? row.createdBy).trim()
        : null,
    createdAt:
      typeof (row.created_at ?? row.createdAt) === 'string'
        ? String(row.created_at ?? row.createdAt)
        : undefined,
  };
}

function readLocalList(): FaWalletTransfer[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Array<Record<string, unknown>>;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(mapRow)
      .filter((t) => Boolean(t.id) && Boolean(t.transferDate) && t.amount > 0);
  } catch {
    return [];
  }
}

function writeLocalList(items: FaWalletTransfer[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export async function listWalletTransfers(): Promise<FaWalletTransfer[]> {
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .order('transfer_date', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) {
    if (isMissingTableError(error)) {
      return readLocalList().sort((a, b) => b.transferDate.localeCompare(a.transferDate));
    }
    throw new Error(error.message);
  }
  return ((data || []) as Array<Record<string, unknown>>).map(mapRow);
}

export async function saveWalletTransfer(input: {
  id?: string;
  transferDate: string;
  direction: WalletTransferDirection;
  amount: number;
  description?: string;
  note?: string;
  createdBy?: string | null;
}): Promise<FaWalletTransfer> {
  const transferDate = input.transferDate.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(transferDate)) {
    throw new Error('กรุณาระบุวันที่ให้ถูกต้อง');
  }
  const amount = Math.round((Number(input.amount) || 0) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('กรุณาระบุจำนวนเงินมากกว่า 0 บาท');
  }
  const direction = normalizeDirection(input.direction);
  const id = input.id || newId('wtr');
  const description =
    (input.description || '').trim() ||
    (direction === 'bank_to_cash' ? 'เบิก/ถอนเป็นเงินสด' : 'ฝากเงินสดเข้าธนาคาร');
  const note = (input.note || '').trim();

  const row = {
    id,
    transfer_date: transferDate,
    direction,
    amount,
    description,
    note,
    created_by: input.createdBy ?? null,
  };

  const { data, error } = await supabase.from(TABLE).upsert(row).select('*').single();
  if (error) {
    if (isMissingTableError(error)) {
      const saved: FaWalletTransfer = {
        id,
        transferDate,
        direction,
        amount,
        description,
        note,
        createdBy: input.createdBy ?? null,
        createdAt: new Date().toISOString(),
      };
      const existing = readLocalList().filter((item) => item.id !== id);
      writeLocalList([saved, ...existing]);
      return saved;
    }
    throw new Error(error.message);
  }
  return mapRow(data as Record<string, unknown>);
}

export async function deleteWalletTransfer(id: string): Promise<void> {
  const { error } = await supabase.from(TABLE).delete().eq('id', id);
  if (error) {
    if (isMissingTableError(error)) {
      writeLocalList(readLocalList().filter((item) => item.id !== id));
      return;
    }
    throw new Error(error.message);
  }
}
