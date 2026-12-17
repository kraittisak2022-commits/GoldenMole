import { localTodayIso } from '../lib/ledgerMonth';
import { isAccruedPayerName } from '../lib/ledgerPayer';
import { supabase } from '../lib/supabase';
import { fetchAllSupabaseRows } from '../lib/supabasePagination';
import type {
  EntryType,
  FaCategory,
  FaLedgerEntry,
  FaReimbPayer,
  FaReimbursement,
  PayerReimbSummary,
} from '../types';
import { newId } from '../types';
import { deleteLedgerEntry, saveLedgerEntry } from './ledger';

export const DEFAULT_REIMBURSE_CATEGORY_ID = 'cat-reimburse';

export function linkedReimbursementIdForLedger(ledgerEntryId: string): string {
  return `reimb-led-${ledgerEntryId}`;
}

export function accruedLedgerIdForReimbursement(reimbursementId: string): string {
  return `led-reimb-${reimbursementId}`;
}

export function resolveFallbackReimburseCategoryId(
  categories?: Pick<FaCategory, 'id' | 'name' | 'kind' | 'archived'>[],
): string {
  if (!categories?.length) return DEFAULT_REIMBURSE_CATEGORY_ID;
  const activeById = categories.find((c) => !c.archived && c.id === DEFAULT_REIMBURSE_CATEGORY_ID);
  if (activeById) return activeById.id;
  const activeByName = categories.find((c) => !c.archived && c.name.trim() === 'สำรองจ่าย');
  if (activeByName) return activeByName.id;
  const anyById = categories.find((c) => c.id === DEFAULT_REIMBURSE_CATEGORY_ID);
  if (anyById) return anyById.id;
  const generalOct = categories.find((c) => !c.archived && c.id === 'cat-oct-general');
  if (generalOct) return generalOct.id;
  const firstExpense = categories.find(
    (c) => !c.archived && (c.kind === 'expense' || c.kind === 'both'),
  );
  return firstExpense?.id || DEFAULT_REIMBURSE_CATEGORY_ID;
}

async function resolveLiveFallbackReimburseCategoryId(): Promise<string> {
  try {
    const q = supabase.from('fa_categories')?.select?.('id, name, kind, archived');
    if (!q) return DEFAULT_REIMBURSE_CATEGORY_ID;
    const { data, error } = await q;
    if (error || !Array.isArray(data)) return DEFAULT_REIMBURSE_CATEGORY_ID;
    return resolveFallbackReimburseCategoryId(
      data.map((r: any) => ({
        id: String(r.id),
        name: String(r.name || ''),
        kind: r.kind,
        archived: Boolean(r.archived),
      })),
    );
  } catch {
    return DEFAULT_REIMBURSE_CATEGORY_ID;
  }
}

const map = (row: any): FaReimbursement => ({
  id: row.id,
  date: row.date,
  payerName: row.payer_name,
  payerId: row.payer_id,
  description: row.description || '',
  quantity: Number(row.quantity) > 0 ? Number(row.quantity) : 1,
  amount: Number(row.amount) || 0,
  status: row.status,
  approvedCategoryId: row.approved_category_id,
  ledgerEntryId: row.ledger_entry_id,
  approvedBy: row.approved_by,
  approvedAt: row.approved_at,
  receiptUrl: row.receipt_url,
  repaymentProofUrl: row.repayment_proof_url,
  repaidAt: row.repaid_at,
  createdAt: row.created_at,
});

export async function listReimbursements(opts?: { payerId?: string }): Promise<FaReimbursement[]> {
  const rows = await fetchAllSupabaseRows(() => {
    let q = supabase
      .from('fa_reimbursements')
      .select('*')
      .order('date', { ascending: false })
      .order('id', { ascending: true });
    if (opts?.payerId) q = q.eq('payer_id', opts.payerId);
    return q;
  });
  return rows.map(map);
}

export async function saveReimbursement(input: {
  id?: string;
  date: string;
  payerName: string;
  payerId?: string | null;
  description: string;
  quantity?: number;
  amount: number;
  receiptUrl?: string | null;
}): Promise<FaReimbursement> {
  const id = input.id || newId('reimb');
  const quantity = Number(input.quantity);
  const row = {
    id,
    date: input.date,
    payer_name: input.payerName.trim(),
    payer_id: input.payerId || null,
    description: input.description.trim(),
    quantity: quantity > 0 ? quantity : 1,
    amount: Number(input.amount) || 0,
    status: 'pending',
    receipt_url: input.receiptUrl || null,
  };
  const { data, error } = await supabase.from('fa_reimbursements').upsert(row).select('*').single();
  if (error) throw new Error(error.message);
  const saved = map(data);

  if (isAccruedPayerName(saved.payerName) && !saved.ledgerEntryId) {
    const fallbackCategoryId = await resolveLiveFallbackReimburseCategoryId();
    const ledger = await saveLedgerEntry({
      id: accruedLedgerIdForReimbursement(saved.id),
      date: saved.date,
      description: saved.description.trim(),
      categoryId: fallbackCategoryId,
      entryType: 'expense',
      quantity: saved.quantity,
      amount: saved.amount,
      source: 'reimbursement',
      sourceId: saved.id,
      createdBy: saved.payerName,
    });
    const { data: linkedData, error: linkErr } = await supabase
      .from('fa_reimbursements')
      .update({ ledger_entry_id: ledger.id })
      .eq('id', saved.id)
      .select('*')
      .single();
    if (linkErr) throw new Error(linkErr.message);
    return map(linkedData);
  }

  return saved;
}

export async function saveReimbursementBatch(input: {
  date: string;
  payerName: string;
  payerId?: string | null;
  items: Array<{ description: string; quantity?: number; amount: number; receiptUrl?: string | null }>;
}): Promise<FaReimbursement[]> {
  const cleaned = input.items
    .map((item) => ({
      description: item.description.trim(),
      quantity: Number(item.quantity) > 0 ? Number(item.quantity) : 1,
      amount: Number(item.amount) || 0,
      receiptUrl: item.receiptUrl || null,
    }))
    .filter((item) => item.description && item.amount > 0);
  if (!cleaned.length) throw new Error('กรุณาเพิ่มอย่างน้อย 1 รายการ');

  const results: FaReimbursement[] = [];
  for (const item of cleaned) {
    results.push(
      await saveReimbursement({
        date: input.date,
        payerName: input.payerName,
        payerId: input.payerId,
        description: item.description,
        quantity: item.quantity,
        amount: item.amount,
        receiptUrl: item.receiptUrl,
      }),
    );
  }
  return results;
}

export async function approveReimbursement(input: {
  reimbursement: FaReimbursement;
  categoryId: string;
  approvedBy: string;
}): Promise<FaReimbursement> {
  if (input.reimbursement.status === 'approved') {
    throw new Error('รายการนี้ถูกอนุมัติแล้ว');
  }

  let ledgerEntryId = input.reimbursement.ledgerEntryId || null;
  if (ledgerEntryId) {
    const { error: ledgerError } = await supabase
      .from('fa_ledger_entries')
      .update({ category_id: input.categoryId })
      .eq('id', ledgerEntryId);
    if (ledgerError) throw new Error(ledgerError.message);
  } else if (isAccruedPayerName(input.reimbursement.payerName)) {
    const ledger = await saveLedgerEntry({
      id: accruedLedgerIdForReimbursement(input.reimbursement.id),
      date: input.reimbursement.date,
      description: input.reimbursement.description.trim(),
      categoryId: input.categoryId,
      entryType: 'expense',
      quantity: input.reimbursement.quantity,
      amount: input.reimbursement.amount,
      source: 'reimbursement',
      sourceId: input.reimbursement.id,
      createdBy: input.approvedBy || null,
    });
    ledgerEntryId = ledger.id;
  }

  // Non-accrued payers post to ledger only after repayment — see markReimbursementRepaid.
  const patch: Record<string, unknown> = {
    status: 'approved',
    approved_category_id: input.categoryId,
    approved_by: input.approvedBy,
    approved_at: new Date().toISOString(),
  };
  if (ledgerEntryId) {
    patch.ledger_entry_id = ledgerEntryId;
  }

  const { data, error } = await supabase
    .from('fa_reimbursements')
    .update(patch)
    .eq('id', input.reimbursement.id)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return map(data);
}

export async function approveReimbursementsBatch(input: {
  items: Array<{ reimbursement: FaReimbursement; categoryId: string }>;
  approvedBy: string;
}): Promise<FaReimbursement[]> {
  if (input.items.length === 0) {
    throw new Error('ไม่พบรายการที่ต้องการอนุมัติ');
  }
  for (const item of input.items) {
    if (item.reimbursement.status === 'approved') {
      throw new Error('มีรายการที่ถูกอนุมัติไปแล้ว');
    }
    if (!item.categoryId.trim()) {
      throw new Error('กรุณาเลือกหมวดหมู่ให้ครบทุกรายการ');
    }
  }
  return Promise.all(
    input.items.map((item) =>
      approveReimbursement({
        reimbursement: item.reimbursement,
        categoryId: item.categoryId.trim(),
        approvedBy: input.approvedBy,
      }),
    ),
  );
}

export async function updateReimbursementCategory(input: {
  id: string;
  categoryId: string;
  ledgerEntryId?: string | null;
}): Promise<FaReimbursement> {
  const categoryId = input.categoryId.trim();
  if (!categoryId) {
    throw new Error('กรุณาเลือกหมวดหมู่');
  }

  const { data, error } = await supabase
    .from('fa_reimbursements')
    .update({ approved_category_id: categoryId })
    .eq('id', input.id)
    .select('*')
    .single();
  if (error) throw new Error(error.message);

  const ledgerId = input.ledgerEntryId ?? data.ledger_entry_id ?? null;
  if (ledgerId) {
    const { error: ledgerError } = await supabase
      .from('fa_ledger_entries')
      .update({ category_id: categoryId })
      .eq('id', ledgerId);
    if (ledgerError) throw new Error(ledgerError.message);
  }

  return map(data);
}

export async function updateReimbursementDescription(input: {
  id: string;
  description: string;
  ledgerEntryId?: string | null;
}): Promise<FaReimbursement> {
  const trimmed = input.description.trim();
  if (!trimmed) {
    throw new Error('กรุณาระบุชื่อรายการ');
  }

  const { data, error } = await supabase
    .from('fa_reimbursements')
    .update({ description: trimmed })
    .eq('id', input.id)
    .select('*')
    .single();
  if (error) throw new Error(error.message);

  const ledgerId = input.ledgerEntryId ?? data.ledger_entry_id ?? null;
  if (ledgerId) {
    const { error: ledgerError } = await supabase
      .from('fa_ledger_entries')
      .update({ description: trimmed })
      .eq('id', ledgerId);
    if (ledgerError) throw new Error(ledgerError.message);
  }

  return map(data);
}

export async function rejectReimbursement(id: string): Promise<void> {
  const { data: existing } = await supabase
    .from('fa_reimbursements')
    .select('id, ledger_entry_id, status, repaid_at, repayment_proof_url')
    .eq('id', id)
    .maybeSingle();

  const { error } = await supabase
    .from('fa_reimbursements')
    .update({ status: 'rejected', ledger_entry_id: null })
    .eq('id', id)
    .eq('status', 'pending');
  if (error) throw new Error(error.message);

  if (
    existing?.status === 'pending' &&
    existing?.ledger_entry_id &&
    !existing.repaid_at &&
    !existing.repayment_proof_url
  ) {
    await deleteLedgerEntry(existing.ledger_entry_id);
  }
}

/**
 * Ensures any non-rejected reimbursement rows belonging to accrued payers (`ก้อปปี้` / `พี่กั้ง`)
 * that do not yet have a `ledger_entry_id` are deterministically synced into `fa_ledger_entries`.
 */
export async function syncAccruedPayerReimbursements(opts?: {
  reimbursements?: FaReimbursement[];
  categories?: FaCategory[];
  payers?: FaReimbPayer[];
}): Promise<{
  syncedCount: number;
  createdLedgerEntries: FaLedgerEntry[];
  updatedReimbursements: FaReimbursement[];
}> {
  const reimbRows = opts?.reimbursements ?? (await listReimbursements());
  const payersById = new Map((opts?.payers ?? []).map((p) => [p.id, p]));
  const candidates = reimbRows.filter((row) => {
    if (row.status === 'rejected' || row.ledgerEntryId) return false;
    const latestName = row.payerId ? payersById.get(row.payerId)?.name : undefined;
    return isAccruedPayerName(latestName || row.payerName) || isAccruedPayerName(row.payerName);
  });

  if (candidates.length === 0) {
    return {
      syncedCount: 0,
      createdLedgerEntries: [],
      updatedReimbursements: reimbRows,
    };
  }

  const fallbackCategoryId = opts?.categories?.length
    ? resolveFallbackReimburseCategoryId(opts.categories)
    : await resolveLiveFallbackReimburseCategoryId();

  const createdLedgerEntries: FaLedgerEntry[] = [];
  const updatedById = new Map<string, FaReimbursement>();

  for (const claim of candidates) {
    const categoryId = claim.approvedCategoryId?.trim() || fallbackCategoryId;
    const ledger = await saveLedgerEntry({
      id: accruedLedgerIdForReimbursement(claim.id),
      date: claim.date,
      description: claim.description.trim(),
      categoryId,
      entryType: 'expense',
      quantity: claim.quantity,
      amount: claim.amount,
      source: 'reimbursement',
      sourceId: claim.id,
      createdBy: claim.approvedBy || claim.payerName || null,
    });
    createdLedgerEntries.push(ledger);

    const { data, error } = await supabase
      .from('fa_reimbursements')
      .update({ ledger_entry_id: ledger.id })
      .eq('id', claim.id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    updatedById.set(claim.id, map(data));
  }

  return {
    syncedCount: createdLedgerEntries.length,
    createdLedgerEntries,
    updatedReimbursements: reimbRows.map((r) => updatedById.get(r.id) ?? r),
  };
}

/** True when company has repaid the advance and the claim should leave the active list. */
export function isReimbursementMovedToLedger(row: FaReimbursement): boolean {
  return Boolean(row.repaidAt || row.repaymentProofUrl);
}

/** Marker stored in repayment_proof_url when repaid in cash (no slip file). */
export const CASH_REPAYMENT_MARKER = 'cash';

/** Marker stored in repayment_proof_url when repaid by bank transfer without attaching a slip file. */
export const TRANSFER_REPAYMENT_MARKER = 'transfer';

export function isCashRepayment(row: FaReimbursement): boolean {
  return row.repaymentProofUrl === CASH_REPAYMENT_MARKER;
}

export function isTransferWithoutSlipRepayment(row: FaReimbursement): boolean {
  return (
    row.repaymentProofUrl === TRANSFER_REPAYMENT_MARKER ||
    (!row.repaymentProofUrl && Boolean(row.repaidAt))
  );
}

export function resolveRepaidDateAndTimestamp(
  repaidDate?: string | null,
  now = new Date(),
): { date: string; repaidAt: string } {
  const todayStr = localTodayIso(now);
  const candidate = (repaidDate || '').trim();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(candidate) ? candidate : todayStr;
  // Store noon Bangkok time (+07:00 = 05:00Z) for custom/backdated dates so date never drifts across UTC/TH timezones.
  const repaidAt = date === todayStr ? now.toISOString() : `${date}T12:00:00+07:00`;
  return { date, repaidAt };
}

export async function markReimbursementRepaid(input: {
  id: string;
  method: 'slip' | 'transfer' | 'cash';
  proofUrl?: string | null;
  /** YYYY-MM-DD date of repayment transfer/cash (used as fa_ledger_entries.date to match bank statement). Defaults to local today. */
  repaidDate?: string;
}): Promise<FaReimbursement> {
  if (input.method === 'slip' && !input.proofUrl) {
    throw new Error('กรุณาแนบไฟล์สลิป');
  }

  const { data: existing, error: fetchError } = await supabase
    .from('fa_reimbursements')
    .select('*')
    .eq('id', input.id)
    .single();
  if (fetchError) throw new Error(fetchError.message);
  if (!existing) throw new Error('ไม่พบรายการเบิก');

  const claim = map(existing);
  if (claim.status !== 'approved') {
    throw new Error('ต้องอนุมัติรายการก่อนบันทึกการจ่ายคืน');
  }
  if (!claim.approvedCategoryId) {
    throw new Error('รายการยังไม่มีหมวดหมู่ที่อนุมัติ');
  }

  const { date: repaidDateIso, repaidAt } = resolveRepaidDateAndTimestamp(input.repaidDate);
  const isAccruedPayer = isAccruedPayerName(claim.payerName);
  // Accrued payers (พี่กั้ง / ก้อปปี้) settle separately outside รายรับ-รายจ่าย and
  // keep their actual recorded transaction date (claim.date) in บัญชีบริษัท.
  const ledgerDate = isAccruedPayer ? claim.date : repaidDateIso;

  let ledgerEntryId = claim.ledgerEntryId || null;
  if (!ledgerEntryId) {
    const ledger = await saveLedgerEntry({
      date: ledgerDate,
      description: claim.description.trim(),
      categoryId: claim.approvedCategoryId,
      entryType: 'expense',
      quantity: claim.quantity,
      amount: claim.amount,
      source: 'reimbursement',
      sourceId: claim.id,
      createdBy: claim.approvedBy || null,
    });
    ledgerEntryId = ledger.id;
  } else if (!isAccruedPayer) {
    const { error: ledgerDateError } = await supabase
      .from('fa_ledger_entries')
      .update({ date: ledgerDate })
      .eq('id', ledgerEntryId);
    if (ledgerDateError) throw new Error(ledgerDateError.message);
  }

  const proofValue =
    input.method === 'cash'
      ? CASH_REPAYMENT_MARKER
      : input.method === 'transfer'
        ? input.proofUrl || TRANSFER_REPAYMENT_MARKER
        : input.proofUrl!;

  const { data, error } = await supabase
    .from('fa_reimbursements')
    .update({
      repayment_proof_url: proofValue,
      repaid_at: repaidAt,
      ledger_entry_id: ledgerEntryId,
    })
    .eq('id', input.id)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return map(data);
}

export async function attachRepaymentProof(input: {
  id: string;
  proofUrl: string;
  repaidDate?: string;
}): Promise<FaReimbursement> {
  return markReimbursementRepaid({
    id: input.id,
    method: 'slip',
    proofUrl: input.proofUrl,
    repaidDate: input.repaidDate,
  });
}

export async function markReimbursementsRepaidBatch(input: {
  ids: string[];
  method: 'slip' | 'transfer' | 'cash';
  proofUrl?: string | null;
  repaidDate?: string;
}): Promise<FaReimbursement[]> {
  const uniqueIds = [...new Set(input.ids.filter(Boolean))];
  if (uniqueIds.length === 0) {
    throw new Error('ไม่พบรายการที่ต้องการบันทึกการจ่ายคืน');
  }
  if (input.method === 'slip' && !input.proofUrl) {
    throw new Error('กรุณาแนบไฟล์สลิป');
  }

  const results: FaReimbursement[] = [];
  for (const id of uniqueIds) {
    results.push(
      await markReimbursementRepaid({
        id,
        method: input.method,
        proofUrl: input.proofUrl,
        repaidDate: input.repaidDate,
      }),
    );
  }
  return results;
}

/**
 * Syncs a manual ledger expense entry that has a selected payer into fa_reimbursements
 * as an approved, unpaid claim linked via ledger_entry_id (preventing duplicate ledger
 * entries when repaid). Clearing the payer removes the linked row only while unpaid.
 */
export async function syncLedgerEntryToReimbursement(input: {
  ledgerEntryId: string;
  date: string;
  description: string;
  categoryId: string;
  quantity?: number;
  amount: number;
  entryType?: EntryType;
  payer: { payerId: string | null; payerName: string } | null;
  approvedBy?: string | null;
}): Promise<FaReimbursement | null> {
  const linkedId = linkedReimbursementIdForLedger(input.ledgerEntryId);
  const { data: existing, error: fetchError } = await supabase
    .from('fa_reimbursements')
    .select('*')
    .eq('id', linkedId)
    .maybeSingle();
  if (fetchError) throw new Error(fetchError.message);

  const payerName = input.payer?.payerName?.trim() || '';
  const shouldSync = Boolean(payerName) && input.entryType !== 'income';

  if (!shouldSync) {
    if (existing && !existing.repaid_at && !existing.repayment_proof_url) {
      const { error: delError } = await supabase
        .from('fa_reimbursements')
        .delete()
        .eq('id', linkedId);
      if (delError) throw new Error(delError.message);
      return null;
    }
    return existing ? map(existing) : null;
  }

  const qty = Number(input.quantity);
  const normalizedQty = qty > 0 ? qty : 1;
  const normalizedAmount = Number(input.amount) || 0;

  if (existing) {
    const { data, error } = await supabase
      .from('fa_reimbursements')
      .update({
        date: input.date,
        payer_id: input.payer?.payerId || null,
        payer_name: payerName,
        description: input.description.trim(),
        quantity: normalizedQty,
        amount: normalizedAmount,
        approved_category_id: input.categoryId,
      })
      .eq('id', linkedId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return map(data);
  }

  const row = {
    id: linkedId,
    date: input.date,
    payer_id: input.payer?.payerId || null,
    payer_name: payerName,
    description: input.description.trim(),
    quantity: normalizedQty,
    amount: normalizedAmount,
    status: 'approved' as const,
    approved_category_id: input.categoryId,
    ledger_entry_id: input.ledgerEntryId,
    approved_by: input.approvedBy || 'admin',
    approved_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('fa_reimbursements')
    .upsert(row)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return map(data);
}

/**
 * Cleans up foreign-key references in fa_reimbursements before deleting a ledger entry:
 * deletes unpaid ledger-synced rows, and clears ledger_entry_id on already-repaid or
 * claim-originated rows so repayment history stays intact.
 */
export async function detachOrDeleteLinkedReimbursement(ledgerEntryId: string): Promise<void> {
  const linkedId = linkedReimbursementIdForLedger(ledgerEntryId);
  const { data: linkedRows, error: fetchError } = await supabase
    .from('fa_reimbursements')
    .select('*')
    .eq('ledger_entry_id', ledgerEntryId);
  if (fetchError) throw new Error(fetchError.message);

  for (const row of linkedRows || []) {
    const isUnpaidLedgerSync =
      row.id === linkedId && !row.repaid_at && !row.repayment_proof_url;
    if (isUnpaidLedgerSync) {
      const { error: delError } = await supabase
        .from('fa_reimbursements')
        .delete()
        .eq('id', row.id);
      if (delError) throw new Error(delError.message);
    } else {
      const { error: updError } = await supabase
        .from('fa_reimbursements')
        .update({ ledger_entry_id: null })
        .eq('id', row.id);
      if (updError) throw new Error(updError.message);
    }
  }
}

export function buildPayerSummaries(rows: FaReimbursement[]): PayerReimbSummary[] {
  const mapByKey = new Map<string, PayerReimbSummary>();
  for (const row of rows) {
    if (row.status === 'rejected') continue;
    const key = row.payerId || `name:${row.payerName}`;
    const current = mapByKey.get(key) || {
      payerId: row.payerId || null,
      payerName: row.payerName,
      totalPaid: 0,
      pendingAmount: 0,
      approvedAmount: 0,
      repaidAmount: 0,
      unpaidApprovedAmount: 0,
      claimCount: 0,
    };
    current.totalPaid += row.amount;
    current.claimCount += 1;
    if (row.status === 'pending') current.pendingAmount += row.amount;
    if (row.status === 'approved') {
      current.approvedAmount += row.amount;
      if (row.repaidAt || row.repaymentProofUrl) current.repaidAmount += row.amount;
      else current.unpaidApprovedAmount += row.amount;
    }
    mapByKey.set(key, current);
  }
  return [...mapByKey.values()].sort((a, b) => b.totalPaid - a.totalPaid || a.payerName.localeCompare(b.payerName, 'th'));
}
