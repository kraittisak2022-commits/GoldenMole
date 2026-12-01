import { ArrowDownLeft, ArrowUpRight, Calendar, Users, Wallet } from 'lucide-react';
import type { PaidByTotals } from '../lib/ledgerPaidBy';
import type { CategoryKind } from '../types';
import { formatMoney } from '../types';

type Props = {
  monthLabel: string;
  filterCategoryName?: string | null;
  filterCategoryKind?: CategoryKind | null;
  filterPayerLabel?: string | null;
  count: number;
  income: number;
  expense: number;
  excludedAdvanceCount?: number;
  excludedAdvanceAmount?: number;
  paidByTotals: PaidByTotals;
};

export default function LedgerSummaryStrip({
  monthLabel,
  filterCategoryName,
  filterCategoryKind,
  filterPayerLabel,
  count,
  income,
  expense,
  excludedAdvanceCount = 0,
  excludedAdvanceAmount = 0,
  paidByTotals,
}: Props) {
  const isExpenseOnlyCategory = filterCategoryKind === 'expense' && income === 0;
  const netBalance = income - expense;
  const hasPaidByBreakdown =
    paidByTotals.A > 0 || paidByTotals.B > 0 || paidByTotals.AB > 0;

  const netTone =
    netBalance > 0
      ? {
          card: 'border-emerald-200/80 bg-emerald-50/50',
          icon: 'text-emerald-600',
          value: 'text-emerald-800',
        }
      : netBalance < 0
        ? {
            card: 'border-rose-200/80 bg-rose-50/50',
            icon: 'text-rose-600',
            value: 'text-rose-700',
          }
        : {
            card: 'border-border bg-white',
            icon: 'text-muted',
            value: 'text-ink',
          };

  return (
    <section
      aria-label="สรุปยอดรายรับ-รายจ่าย"
      className={`border-t border-border pt-4 ${
        hasPaidByBreakdown ? 'grid items-stretch gap-4 lg:grid-cols-12' : ''
      }`}
    >
      {/* Left: Filter scope + Income / Expense / Net KPI tiles */}
      <div
        aria-label="สรุปยอดรวมตามตัวกรอง"
        className={`flex flex-col justify-between gap-3 rounded-lg border border-border bg-slate-50/70 p-3.5 ${
          hasPaidByBreakdown ? 'lg:col-span-7' : 'w-full'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Calendar size={14} className="shrink-0 text-muted" aria-hidden />
            <span className="text-sm font-semibold text-ink">{monthLabel}</span>
            {filterCategoryName ? (
              <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-ink ring-1 ring-inset ring-border">
                หมวด: {filterCategoryName}
              </span>
            ) : null}
            {filterPayerLabel ? (
              <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-ink ring-1 ring-inset ring-border">
                ผู้จ่าย: {filterPayerLabel}
              </span>
            ) : null}
            {!filterCategoryName && !filterPayerLabel ? (
              <span className="rounded-full bg-white/80 px-2 py-0.5 text-xs text-muted ring-1 ring-inset ring-border/70">
                ทุกหมวดหมู่
              </span>
            ) : null}
          </div>
          <span className="rounded-full border border-border bg-white px-2.5 py-0.5 text-xs font-medium tabular-nums text-ink">
            {count} รายการ
          </span>
        </div>

        {isExpenseOnlyCategory ? (
          <div
            aria-label="ยอดรายจ่าย"
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-rose-200/80 bg-white px-4 py-3"
          >
            <div>
              <p className="flex items-center gap-1.5 text-xs font-medium text-muted">
                <ArrowUpRight size={14} className="shrink-0 text-rose-600" aria-hidden />
                ยอดสรุปรายจ่าย
              </p>
              <p className="mt-1 whitespace-nowrap text-xl font-bold tabular-nums text-rose-700 xl:text-2xl">
                {formatMoney(expense)}
                <span className="ml-1.5 text-xs font-normal text-muted">บาท</span>
              </p>
            </div>
            <span className="rounded-full bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-800 ring-1 ring-inset ring-rose-200/80">
              หมวดรายจ่าย · {count} รายการ
            </span>
          </div>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-3">
            <div
              aria-label="ยอดรายรับ"
              className="rounded-md border border-emerald-200/70 bg-white px-3 py-2.5"
            >
              <p className="flex items-center gap-1.5 text-xs font-medium text-muted">
                <ArrowDownLeft size={14} className="shrink-0 text-emerald-600" aria-hidden />
                รายรับ
              </p>
              <p className="mt-1 whitespace-nowrap text-base font-semibold tabular-nums text-emerald-700 xl:text-lg">
                {formatMoney(income)}
                <span className="ml-1 text-xs font-normal text-muted">บาท</span>
              </p>
            </div>

            <div
              aria-label="ยอดรายจ่าย"
              className="rounded-md border border-rose-200/70 bg-white px-3 py-2.5"
            >
              <p className="flex items-center gap-1.5 text-xs font-medium text-muted">
                <ArrowUpRight size={14} className="shrink-0 text-rose-600" aria-hidden />
                รายจ่าย
              </p>
              <p className="mt-1 whitespace-nowrap text-base font-semibold tabular-nums text-rose-700 xl:text-lg">
                {formatMoney(expense)}
                <span className="ml-1 text-xs font-normal text-muted">บาท</span>
              </p>
            </div>

            <div
              aria-label="ยอดคงเหลือสุทธิ"
              className={`rounded-md border px-3 py-2.5 ${netTone.card}`}
            >
              <p className="flex items-center gap-1.5 text-xs font-medium text-muted">
                <Wallet size={14} className={`shrink-0 ${netTone.icon}`} aria-hidden />
                {excludedAdvanceCount > 0 ? 'สมดุลบัญชี' : 'คงเหลือสุทธิ'}
              </p>
              <p
                className={`mt-1 whitespace-nowrap text-base font-bold tabular-nums xl:text-lg ${netTone.value}`}
              >
                {netBalance > 0 ? `+${formatMoney(netBalance)}` : formatMoney(netBalance)}
                <span className="ml-1 text-xs font-normal text-muted">บาท</span>
              </p>
            </div>
          </div>
        )}

        {excludedAdvanceCount > 0 ? (
          <div
            aria-label="หมายเหตุยอดผู้สำรองจ่ายที่ยังไม่รวม"
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200/80 bg-amber-50/70 px-3 py-1.5 text-xs text-amber-950"
          >
            <span>
              ยังไม่รวมผู้สำรองจ่ายรอจ่ายคืน{' '}
              <strong className="font-semibold tabular-nums">{excludedAdvanceCount} รายการ</strong>{' '}
              (จ่ายคืนแล้วจึงหักจากสมดุลบัญชี)
            </span>
            <span className="font-semibold tabular-nums">
              {formatMoney(excludedAdvanceAmount)} บาท
            </span>
          </div>
        ) : null}
      </div>

      {/* Right: Party expense breakdown (A / B / A และ B) */}
      {hasPaidByBreakdown ? (
        <div
          aria-label="สรุปรายจ่ายของฝ่าย"
          className="flex flex-col justify-between gap-3 rounded-lg border border-sky-200/80 bg-sky-50/40 p-3.5 lg:col-span-5"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-sky-950">
              <Users size={14} className="shrink-0 text-sky-700" aria-hidden />
              รายจ่ายของฝ่าย
            </p>
            <span className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-medium text-sky-800 ring-1 ring-inset ring-sky-200/80">
              เฉพาะรายจ่าย
            </span>
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
            <div className="rounded-md border border-border/80 bg-white px-2.5 py-2">
              <p className="text-[11px] text-muted">ฝ่าย A</p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
                {formatMoney(paidByTotals.A)}
              </p>
            </div>
            <div className="rounded-md border border-border/80 bg-white px-2.5 py-2">
              <p className="text-[11px] text-muted">ฝ่าย B</p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
                {formatMoney(paidByTotals.B)}
              </p>
            </div>
            <div className="rounded-md border border-border/80 bg-white px-2.5 py-2">
              <p className="text-[11px] text-muted">ฝ่าย A และ B</p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
                {formatMoney(paidByTotals.AB)}
              </p>
              {paidByTotals.AB > 0 ? (
                <p className="mt-0.5 text-[11px] tabular-nums text-muted">
                  ฝ่ายละ {formatMoney(paidByTotals.AB / 2)}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-sky-200/80 bg-white px-3 py-2 text-xs">
            <span className="font-medium text-muted">รวมหลังแบ่งครึ่ง</span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums text-ink">
                <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[11px] font-semibold text-sky-800">
                  A
                </span>
                {formatMoney(paidByTotals.shareA)}
              </span>
              <span className="text-muted" aria-hidden>
                ·
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums text-ink">
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
                  B
                </span>
                {formatMoney(paidByTotals.shareB)}
              </span>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
