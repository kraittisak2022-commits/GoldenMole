import type { FaLedgerEntry, FaReimbPayer, FaReimbursement } from '../types';

const PAYER_PREFIX = 'payer:';
const FUEL_PREFIX = 'fuel:';

export interface LedgerPayerInfo {
  payerId: string | null;
  payerName: string;
  fromReimbursement: boolean;
}

export interface LedgerPayerResolveContext {
  reimbursementsById?: Map<string, FaReimbursement>;
  reimbursementsByLedgerId?: Map<string, FaReimbursement>;
  payersById?: Map<string, FaReimbPayer>;
}

/**
 * Encode payer metadata into `fa_ledger_entries.source_id` without requiring a schema change.
 * Preserves existing `fuel:{...}` metadata if present.
 */
export function applyPayerToSourceId(
  existingSourceId: string | null | undefined,
  payer: { payerId?: string | null; payerName?: string | null } | null,
): string | null {
  const cleanId = payer?.payerId ? payer.payerId.trim() : null;
  const cleanName = payer?.payerName ? payer.payerName.trim() : '';
  const hasPayer = Boolean(cleanId || cleanName);

  if (existingSourceId && existingSourceId.startsWith(FUEL_PREFIX)) {
    try {
      const parsed = JSON.parse(existingSourceId.slice(FUEL_PREFIX.length)) as Record<string, unknown>;
      if (hasPayer) {
        parsed.payerId = cleanId;
        parsed.payerName = cleanName;
      } else {
        delete parsed.payerId;
        delete parsed.payerName;
      }
      return `${FUEL_PREFIX}${JSON.stringify(parsed)}`;
    } catch {
      // Fall through if malformed
    }
  }

  if (!hasPayer) return null;
  return `${PAYER_PREFIX}${JSON.stringify({ payerId: cleanId, payerName: cleanName })}`;
}

export function parseManualPayerFromSourceId(
  sourceId?: string | null,
): { payerId: string | null; payerName: string } | null {
  if (!sourceId) return null;
  let rawJson: string | null = null;
  if (sourceId.startsWith(PAYER_PREFIX)) {
    rawJson = sourceId.slice(PAYER_PREFIX.length);
  } else if (sourceId.startsWith(FUEL_PREFIX)) {
    rawJson = sourceId.slice(FUEL_PREFIX.length);
  }
  if (!rawJson) return null;

  try {
    const parsed = JSON.parse(rawJson) as { payerId?: unknown; payerName?: unknown };
    const payerId = typeof parsed.payerId === 'string' && parsed.payerId.trim() ? parsed.payerId.trim() : null;
    const payerName = typeof parsed.payerName === 'string' ? parsed.payerName.trim() : '';
    if (!payerId && !payerName) return null;
    return { payerId, payerName };
  } catch {
    return null;
  }
}

function extractPayerFromReimbDescription(description: string): string {
  const match = /\(([^()]+)\)\s*$/.exec((description || '').trim());
  return match ? match[1].trim() : '';
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const REIMBURSEMENT_PREFIX_RE = /^เบิกสำรองจ่าย:\s*/;

export function formatLedgerEntryDescription(
  entry: Pick<FaLedgerEntry, 'id' | 'source' | 'sourceId' | 'description'>,
  context?: LedgerPayerResolveContext,
  knownPayerName?: string | null,
): string {
  const raw = entry.description || '';
  if (entry.source !== 'reimbursement') return raw;

  const trimmed = raw.trim();
  const hasLegacyPrefix = REIMBURSEMENT_PREFIX_RE.test(trimmed);
  let cleaned = trimmed;

  const claim =
    (entry.sourceId ? context?.reimbursementsById?.get(entry.sourceId) : undefined) ||
    context?.reimbursementsByLedgerId?.get(entry.id);

  const candidateNames = new Set<string>();
  if (claim?.payerName?.trim()) candidateNames.add(claim.payerName.trim());
  if (claim?.payerId) {
    const latest = context?.payersById?.get(claim.payerId)?.name?.trim();
    if (latest) candidateNames.add(latest);
  }
  if (knownPayerName?.trim()) candidateNames.add(knownPayerName.trim());

  if (candidateNames.size > 0) {
    for (const name of candidateNames) {
      const pattern = new RegExp(`\\s*\\(${escapeRegex(name)}\\)\\s*$`);
      if (pattern.test(cleaned)) {
        cleaned = cleaned.replace(pattern, '').trimEnd();
        break;
      }
    }
  } else if (hasLegacyPrefix) {
    cleaned = cleaned.replace(/\s+\([^()]+\)\s*$/, '').trimEnd();
  }

  if (hasLegacyPrefix) {
    cleaned = cleaned.replace(REIMBURSEMENT_PREFIX_RE, '').trim();
  }

  return cleaned;
}

export function resolveLedgerEntryPayer(
  entry: Pick<FaLedgerEntry, 'id' | 'source' | 'sourceId' | 'description'>,
  context?: LedgerPayerResolveContext,
): LedgerPayerInfo | null {
  const payersById = context?.payersById;

  if (entry.source === 'reimbursement') {
    const claim =
      (entry.sourceId ? context?.reimbursementsById?.get(entry.sourceId) : undefined) ||
      context?.reimbursementsByLedgerId?.get(entry.id);
    if (claim) {
      const payerId = claim.payerId || null;
      const latestName = payerId ? payersById?.get(payerId)?.name : undefined;
      const payerName = (latestName || claim.payerName || '').trim();
      if (payerName) {
        return { payerId, payerName, fromReimbursement: true };
      }
    }
    const fallbackName = extractPayerFromReimbDescription(entry.description);
    if (fallbackName) {
      return { payerId: null, payerName: fallbackName, fromReimbursement: true };
    }
    return null;
  }

  if (entry.source === 'manual') {
    const parsed = parseManualPayerFromSourceId(entry.sourceId);
    if (!parsed) return null;
    const latestName = parsed.payerId ? payersById?.get(parsed.payerId)?.name : undefined;
    const payerName = (latestName || parsed.payerName || '').trim();
    if (!payerName) return null;
    return {
      payerId: parsed.payerId,
      payerName,
      fromReimbursement: false,
    };
  }

  return null;
}

export function getPayerFilterKey(payer: Pick<LedgerPayerInfo, 'payerId' | 'payerName'>): string {
  if (payer.payerId) return `id:${payer.payerId}`;
  return `name:${payer.payerName.trim()}`;
}

function isClaimRepaid(claim: Pick<FaReimbursement, 'repaidAt' | 'repaymentProofUrl'>): boolean {
  return Boolean(claim.repaidAt || claim.repaymentProofUrl);
}

const ACCRUED_PAYER_NAMES = new Set(['ก้อปปี้', 'กอปปี้', 'ก๊อปปี้', 'พี่กั้ง']);

/**
 * True for payers whose expenses must be accrued into total ledger expenses immediately
 * even before the company repays them later.
 */
export function isAccruedPayerName(name?: string | null): boolean {
  if (!name) return false;
  const normalized = name.trim().replace(/\s+/g, ' ');
  return ACCRUED_PAYER_NAMES.has(normalized);
}

/**
 * True when an expense entry has a payer/advance-payer (`ผู้สำรองจ่าย`) that has NOT yet
 * been repaid by the company account. Repaid reimbursements return false because cash has
 * already left the company account.
 */
export function isUnpaidPayerAdvance(
  entry: Pick<FaLedgerEntry, 'id' | 'entryType' | 'source' | 'sourceId' | 'description'>,
  context?: LedgerPayerResolveContext,
): boolean {
  if (entry.entryType !== 'expense') return false;
  const payer = resolveLedgerEntryPayer(entry, context);
  if (!payer) return false;

  if (entry.source === 'reimbursement') {
    const claim =
      (entry.sourceId ? context?.reimbursementsById?.get(entry.sourceId) : undefined) ||
      context?.reimbursementsByLedgerId?.get(entry.id);
    if (!claim) return false;
    return !isClaimRepaid(claim);
  }

  if (entry.source === 'manual') {
    const claim =
      context?.reimbursementsByLedgerId?.get(entry.id) ||
      context?.reimbursementsById?.get(`reimb-led-${entry.id}`);
    if (claim && isClaimRepaid(claim)) return false;
    return true;
  }

  return false;
}

/**
 * True when an unpaid payer advance should be held out of the ledger expense total until repaid.
 * Accrued payers (`ก้อปปี้` and `พี่กั้ง`) return false so their expenses are included immediately.
 */
export function isExcludedUnpaidAdvance(
  entry: Pick<FaLedgerEntry, 'id' | 'entryType' | 'source' | 'sourceId' | 'description'>,
  context?: LedgerPayerResolveContext,
): boolean {
  if (!isUnpaidPayerAdvance(entry, context)) return false;
  const payer = resolveLedgerEntryPayer(entry, context);
  if (payer && isAccruedPayerName(payer.payerName)) return false;
  return true;
}

export interface LedgerBalanceSummary {
  count: number;
  income: number;
  expense: number;
  excludedAdvanceCount: number;
  excludedAdvanceAmount: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function summarizeLedgerBalance(input: {
  entries: FaLedgerEntry[];
  excludeUnpaidAdvances: boolean;
  payerContext?: LedgerPayerResolveContext;
}): LedgerBalanceSummary {
  const { entries, excludeUnpaidAdvances, payerContext } = input;
  let income = 0;
  let expense = 0;
  let excludedAdvanceCount = 0;
  let excludedAdvanceAmount = 0;

  for (const e of entries) {
    const amt = Number(e.amount) || 0;
    if (e.entryType === 'income') {
      income += amt;
      continue;
    }
    if (excludeUnpaidAdvances && isExcludedUnpaidAdvance(e, payerContext)) {
      excludedAdvanceCount += 1;
      excludedAdvanceAmount += amt;
      continue;
    }
    expense += amt;
  }

  return {
    count: entries.length,
    income: round2(income),
    expense: round2(expense),
    excludedAdvanceCount,
    excludedAdvanceAmount: round2(excludedAdvanceAmount),
  };
}
