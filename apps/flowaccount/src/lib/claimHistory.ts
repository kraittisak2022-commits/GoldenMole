import type { FaReimbPayer, FaReimbursement } from '../types';

export type ItemMoneyStatusCode = 'pending' | 'approved_unpaid' | 'repaid' | 'rejected';

export interface ItemMoneyStatus {
  code: ItemMoneyStatusCode;
  label: string;
  slipUrl: string | null;
}

export type ClaimRoundStatusCode =
  | 'pending'
  | 'approved_unpaid'
  | 'partial_repaid'
  | 'repaid'
  | 'rejected';

export interface ClaimRoundItem {
  row: FaReimbursement;
  moneyStatus: ItemMoneyStatus;
}

export interface ClaimSubmissionRound {
  id: string;
  roundNumber: number;
  date: string;
  submittedAt: string | null;
  items: ClaimRoundItem[];
  totalAmount: number;
  repaidAmount: number;
  waitingAmount: number;
  roundStatus: ClaimRoundStatusCode;
  statusLabel: string;
}

export interface PayerClaimHistory {
  rounds: ClaimSubmissionRound[];
  totalAmount: number;
  repaidAmount: number;
  waitingAmount: number;
}

const ROUND_WINDOW_MS = 2 * 60 * 1000;

function parseTimestampMs(iso?: string | null): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

export function getItemMoneyStatus(row: FaReimbursement): ItemMoneyStatus {
  if (row.status === 'rejected') {
    return { code: 'rejected', label: 'ไม่อนุมัติ', slipUrl: null };
  }

  const isRepaid =
    row.status === 'approved' && Boolean(row.repaidAt || row.repaymentProofUrl);

  if (isRepaid) {
    const rawProof = (row.repaymentProofUrl || '').trim();
    if (rawProof === 'cash') {
      return { code: 'repaid', label: 'รับเงินสดแล้ว', slipUrl: null };
    }
    if (!rawProof || rawProof === 'transfer') {
      return { code: 'repaid', label: 'โอนเงินคืนแล้ว', slipUrl: null };
    }
    return { code: 'repaid', label: 'โอนเงินคืนแล้ว', slipUrl: rawProof };
  }

  if (row.status === 'approved') {
    return { code: 'approved_unpaid', label: 'อนุมัติแล้ว · รอโอนคืน', slipUrl: null };
  }

  return { code: 'pending', label: 'รอตรวจสอบ', slipUrl: null };
}

function computeRoundStatus(items: ClaimRoundItem[]): {
  roundStatus: ClaimRoundStatusCode;
  statusLabel: string;
} {
  const active = items.filter((item) => item.moneyStatus.code !== 'rejected');
  if (active.length === 0) {
    return { roundStatus: 'rejected', statusLabel: 'ไม่อนุมัติ' };
  }

  const repaidCount = active.filter((item) => item.moneyStatus.code === 'repaid').length;
  if (repaidCount === active.length) {
    return { roundStatus: 'repaid', statusLabel: 'ได้รับเงินคืนแล้ว' };
  }
  if (repaidCount > 0) {
    return { roundStatus: 'partial_repaid', statusLabel: 'ได้รับเงินคืนบางส่วน' };
  }

  const allApproved = active.every((item) => item.moneyStatus.code === 'approved_unpaid');
  if (allApproved) {
    return { roundStatus: 'approved_unpaid', statusLabel: 'อนุมัติแล้ว · รอโอนคืน' };
  }

  return { roundStatus: 'pending', statusLabel: 'รอตรวจสอบ' };
}

export function buildPayerClaimHistory(
  rows: FaReimbursement[],
  payer: Pick<FaReimbPayer, 'id' | 'name'>,
): PayerClaimHistory {
  const targetName = payer.name.trim();
  const ownRows = rows.filter((row) =>
    row.payerId ? row.payerId === payer.id : row.payerName.trim() === targetName,
  );

  const sortedAsc = ownRows.slice().sort((a, b) => {
    const aMs = parseTimestampMs(a.createdAt);
    const bMs = parseTimestampMs(b.createdAt);
    if (aMs !== null && bMs !== null && aMs !== bMs) return aMs - bMs;
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (aMs !== null && bMs === null) return 1;
    if (aMs === null && bMs !== null) return -1;
    return a.id.localeCompare(b.id);
  });

  const clusters: FaReimbursement[][] = [];
  for (const row of sortedAsc) {
    const prevCluster = clusters[clusters.length - 1];
    if (!prevCluster) {
      clusters.push([row]);
      continue;
    }

    const lastRow = prevCluster[prevCluster.length - 1];
    const lastMs = parseTimestampMs(lastRow.createdAt);
    const currMs = parseTimestampMs(row.createdAt);
    const sameBatchTime =
      lastMs === null && currMs === null
        ? true
        : lastMs !== null && currMs !== null && Math.abs(currMs - lastMs) <= ROUND_WINDOW_MS;

    if (row.date === lastRow.date && sameBatchTime) {
      prevCluster.push(row);
    } else {
      clusters.push([row]);
    }
  }

  const roundsChronological: ClaimSubmissionRound[] = clusters.map((cluster, idx) => {
    const items: ClaimRoundItem[] = cluster.map((row) => ({
      row,
      moneyStatus: getItemMoneyStatus(row),
    }));

    let totalAmount = 0;
    let repaidAmount = 0;
    let waitingAmount = 0;

    for (const item of items) {
      if (item.moneyStatus.code === 'rejected') continue;
      totalAmount += item.row.amount;
      if (item.moneyStatus.code === 'repaid') {
        repaidAmount += item.row.amount;
      } else {
        waitingAmount += item.row.amount;
      }
    }

    const { roundStatus, statusLabel } = computeRoundStatus(items);
    const firstRow = cluster[0];

    return {
      id: `round-${firstRow.id}`,
      roundNumber: idx + 1,
      date: firstRow.date,
      submittedAt: firstRow.createdAt || null,
      items,
      totalAmount,
      repaidAmount,
      waitingAmount,
      roundStatus,
      statusLabel,
    };
  });

  const rounds = roundsChronological.reverse();
  const totalAmount = rounds.reduce((sum, r) => sum + r.totalAmount, 0);
  const repaidAmount = rounds.reduce((sum, r) => sum + r.repaidAmount, 0);
  const waitingAmount = rounds.reduce((sum, r) => sum + r.waitingAmount, 0);

  return {
    rounds,
    totalAmount,
    repaidAmount,
    waitingAmount,
  };
}

const SHORT_THAI_MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

export function formatBangkokSubmittedAt(iso?: string | null): string | null {
  const ms = parseTimestampMs(iso);
  if (ms === null) return null;
  const bangkok = new Date(ms + 7 * 3600_000);
  const day = bangkok.getUTCDate();
  const month = SHORT_THAI_MONTHS[bangkok.getUTCMonth()] || '';
  const yearBe = bangkok.getUTCFullYear() + 543;
  const hh = String(bangkok.getUTCHours()).padStart(2, '0');
  const mm = String(bangkok.getUTCMinutes()).padStart(2, '0');
  return `${day} ${month} ${yearBe} · ${hh}:${mm} น.`;
}
