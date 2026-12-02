import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  History,
  Loader2,
  Paperclip,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  formatBangkokSubmittedAt,
  type ClaimRoundStatusCode,
  type ClaimSubmissionRound,
  type ItemMoneyStatusCode,
  type PayerClaimHistory,
} from '../lib/claimHistory';
import {
  parseReceiptAttachments,
  type ReimbursementReceipt,
} from '../lib/reimbursementReceipts';
import { formatMoney } from '../types';

interface ClaimHistoryModalProps {
  open: boolean;
  payerName: string;
  history: PayerClaimHistory;
  loading: boolean;
  error: string;
  receiptModalOpen: boolean;
  onRefresh: () => void;
  onClose: () => void;
  onOpenReceipts: (title: string, receipts: ReimbursementReceipt[]) => void;
}

const ROUND_BADGE_STYLES: Record<ClaimRoundStatusCode, string> = {
  pending: 'border-amber-200 bg-amber-50 text-amber-800',
  approved_unpaid: 'border-sky-200 bg-sky-50 text-sky-800',
  partial_repaid: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  repaid: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  rejected: 'border-rose-200 bg-rose-50 text-rose-700',
};

const ITEM_BADGE_STYLES: Record<ItemMoneyStatusCode, string> = {
  pending: 'border-amber-200 bg-amber-50 text-amber-800',
  approved_unpaid: 'border-sky-200 bg-sky-50 text-sky-800',
  repaid: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  rejected: 'border-rose-200 bg-rose-50 text-rose-700',
};

const SHORT_MONTHS = [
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

function formatBillDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const be = Number(m[1]) + 543;
  return `${Number(m[3])} ${SHORT_MONTHS[Number(m[2]) - 1] || m[2]} ${be}`;
}

function defaultExpandedMap(rounds: ClaimSubmissionRound[]): Record<string, boolean> {
  const next: Record<string, boolean> = {};
  rounds.forEach((round, index) => {
    next[round.id] = index === 0 || round.roundStatus !== 'repaid';
  });
  return next;
}

export default function ClaimHistoryModal({
  open,
  payerName,
  history,
  loading,
  error,
  receiptModalOpen,
  onRefresh,
  onClose,
  onOpenReceipts,
}: ClaimHistoryModalProps) {
  const [expandedById, setExpandedById] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!open) return;
    setExpandedById((prev) => {
      const defaults = defaultExpandedMap(history.rounds);
      const merged: Record<string, boolean> = {};
      for (const round of history.rounds) {
        merged[round.id] = round.id in prev ? prev[round.id] : defaults[round.id];
      }
      return merged;
    });
  }, [open, history.rounds]);

  useEffect(() => {
    if (!open || receiptModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, receiptModalOpen, onClose]);

  if (!open) return null;

  const toggleRound = (roundId: string) => {
    setExpandedById((prev) => ({ ...prev, [roundId]: !prev[roundId] }));
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`สถานะรายการสำรองจ่าย ของ ${payerName}`}
    >
      <div
        className="absolute inset-0 cursor-pointer bg-slate-900/45 backdrop-blur-[1px]"
        aria-hidden="true"
        onClick={onClose}
      />

      <div className="relative z-10 flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-slate-200/80 bg-[#F6F7F9] shadow-xl sm:rounded-2xl">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-white px-4 py-3.5">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-ink">
              สถานะรายการสำรองจ่าย
            </h2>
            <p className="mt-0.5 truncate text-xs text-muted">
              ผู้สำรองจ่าย: <span className="font-medium text-ink">{payerName}</span> ·{' '}
              {history.rounds.length} รอบ
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              aria-label="รีเฟรชสถานะ"
              className="inline-flex min-h-10 min-w-10 cursor-pointer items-center justify-center rounded-xl text-muted transition hover:bg-slate-100 hover:text-ink disabled:opacity-50"
            >
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} aria-hidden />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่างสถานะ"
              className="inline-flex min-h-10 min-w-10 cursor-pointer items-center justify-center rounded-xl text-muted transition hover:bg-slate-100 hover:text-ink"
            >
              <X size={18} aria-hidden />
            </button>
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-3 overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3.5">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl border border-amber-200/80 bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <p className="text-xs text-muted">รอรับเงินคืน</p>
              <p className="mt-1 text-base font-semibold tabular-nums text-amber-800">
                {formatMoney(history.waitingAmount)}{' '}
                <span className="text-xs font-normal text-muted">บาท</span>
              </p>
            </div>
            <div className="rounded-2xl border border-emerald-200/80 bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <p className="text-xs text-muted">ได้รับเงินคืนแล้ว</p>
              <p className="mt-1 text-base font-semibold tabular-nums text-emerald-700">
                {formatMoney(history.repaidAmount)}{' '}
                <span className="text-xs font-normal text-muted">บาท</span>
              </p>
            </div>
          </div>

          {error ? (
            <div
              role="alert"
              className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-destructive"
            >
              {error}
            </div>
          ) : null}

          {loading && history.rounds.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-slate-200/80 bg-white py-12 text-muted">
              <Loader2 size={22} className="animate-spin text-accent" aria-hidden />
              <p className="text-xs">กำลังโหลดประวัติการส่งรายการ…</p>
            </div>
          ) : history.rounds.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-slate-200/80 bg-white px-4 py-12 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                <History size={20} aria-hidden />
              </span>
              <p className="text-sm font-medium text-ink">ยังไม่มีรายการที่กรอกไว้ก่อนหน้า</p>
              <p className="text-xs text-muted">
                เมื่อส่งข้อมูลสำรองจ่ายแล้ว สามารถกลับมาเช็คสถานะการโอนเงินคืนของแต่ละรอบได้ที่นี่
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {history.rounds.map((round) => {
                const isExpanded = Boolean(expandedById[round.id]);
                const submittedText = formatBangkokSubmittedAt(round.submittedAt);

                return (
                  <section
                    key={round.id}
                    className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                  >
                    <button
                      type="button"
                      onClick={() => toggleRound(round.id)}
                      aria-expanded={isExpanded}
                      className="flex w-full cursor-pointer items-start justify-between gap-3 px-3.5 py-3 text-left transition hover:bg-slate-50/80"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 text-sm font-semibold text-ink">
                            {isExpanded ? (
                              <ChevronDown size={15} className="text-slate-500" aria-hidden />
                            ) : (
                              <ChevronRight size={15} className="text-slate-500" aria-hidden />
                            )}
                            รอบที่ {round.roundNumber}
                          </span>
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${ROUND_BADGE_STYLES[round.roundStatus]}`}
                          >
                            {round.statusLabel}
                          </span>
                        </div>
                        <p className="mt-1 pl-5 text-xs text-muted">
                          วันที่จ่ายบิล {formatBillDate(round.date)} · {round.items.length} รายการ
                          {submittedText ? ` · ส่งเมื่อ ${submittedText}` : ''}
                        </p>
                      </div>

                      <div className="shrink-0 text-right">
                        <p className="text-sm font-semibold tabular-nums text-ink">
                          {formatMoney(round.totalAmount)}{' '}
                          <span className="text-xs font-normal text-muted">บาท</span>
                        </p>
                        {round.roundStatus === 'partial_repaid' ? (
                          <p className="mt-0.5 text-[11px] tabular-nums text-amber-800">
                            รอคืน {formatMoney(round.waitingAmount)} บ.
                          </p>
                        ) : null}
                      </div>
                    </button>

                    {isExpanded ? (
                      <ul className="divide-y divide-slate-100 border-t border-slate-100 bg-slate-50/40 px-3.5">
                        {round.items.map(({ row, moneyStatus }) => {
                          const receipts = parseReceiptAttachments(row.receiptUrl);
                          return (
                            <li key={row.id} className="py-2.5">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <p
                                    className={`text-sm font-medium ${
                                      moneyStatus.code === 'rejected'
                                        ? 'text-muted line-through'
                                        : 'text-ink'
                                    }`}
                                  >
                                    {row.description || 'รายการสำรองจ่าย'}
                                    {row.quantity > 1 ? (
                                      <span className="ml-1.5 text-xs font-normal text-muted">
                                        × {formatMoney(row.quantity)}
                                      </span>
                                    ) : null}
                                  </p>
                                </div>
                                <p className="shrink-0 text-sm font-semibold tabular-nums text-ink">
                                  {formatMoney(row.amount)} บาท
                                </p>
                              </div>

                              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                                <span
                                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${ITEM_BADGE_STYLES[moneyStatus.code]}`}
                                >
                                  {moneyStatus.label}
                                </span>

                                <div className="flex flex-wrap items-center gap-2">
                                  {receipts.length > 0 ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onOpenReceipts(row.description || 'ใบเสร็จ', receipts)
                                      }
                                      className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-700 transition hover:border-sky-300 hover:text-accent"
                                    >
                                      <Paperclip size={11} aria-hidden />
                                      <span>ใบเสร็จ ({receipts.length})</span>
                                    </button>
                                  ) : null}

                                  {moneyStatus.slipUrl ? (
                                    <a
                                      href={moneyStatus.slipUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex min-h-7 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 transition hover:bg-emerald-100"
                                    >
                                      <ExternalLink size={11} aria-hidden />
                                      <span>ดูสลิปโอนคืน</span>
                                    </a>
                                  ) : null}
                                </div>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
