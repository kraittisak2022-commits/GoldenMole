import { Link } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  Filter,
  Landmark,
  SlidersHorizontal,
  WalletCards,
} from 'lucide-react';
import { formatMonthLabel, formatThaiShortDate } from '../lib/ledgerMonth';
import {
  formatLedgerEntryDescription,
  type LedgerPayerResolveContext,
} from '../lib/ledgerPayer';
import type { WalletMonthSummary } from '../lib/walletCalc';
import {
  buildWalletAccountDetail,
  type WalletDetailCardKind,
} from '../lib/walletDetail';
import type { FaCategory, WalletTransferDirection } from '../types';
import { formatMoney, WALLET_TRANSFER_DIRECTION_LABEL } from '../types';
import Button from './ui/Button';
import Modal from './ui/Modal';

interface WalletCardDetailModalProps {
  open: boolean;
  kind: WalletDetailCardKind;
  onChangeKind: (next: WalletDetailCardKind) => void;
  onClose: () => void;
  month: WalletMonthSummary;
  catMap: ReadonlyMap<string, FaCategory>;
  payerContext: LedgerPayerResolveContext;
  onOpenTransfer: (direction: WalletTransferDirection) => void;
  onOpenOpeningSplit: () => void;
  onApplyTableFilter: (tab: 'all' | 'cash' | 'bank') => void;
}

function formatSignedMoney(amount: number): string {
  if (amount > 0) return `+${formatMoney(amount)}`;
  if (amount < 0) return `−${formatMoney(Math.abs(amount))}`;
  return '0';
}

const MODAL_TITLE: Record<WalletDetailCardKind, string> = {
  cash: 'รายละเอียดเงินสดคงเหลือ',
  bank: 'รายละเอียดเงินในบัญชีธนาคารคงเหลือ',
  total: 'รายละเอียดและกระทบยอดรวมทั้งหมด',
};

export default function WalletCardDetailModal({
  open,
  kind,
  onChangeKind,
  onClose,
  month,
  catMap,
  payerContext,
  onOpenTransfer,
  onOpenOpeningSplit,
  onApplyTableFilter,
}: WalletCardDetailModalProps) {
  const monthLabel = formatMonthLabel(month.monthKey);
  const detail = buildWalletAccountDetail(month, kind, catMap);

  const positiveSum = Math.max(0, month.cashClosing) + Math.max(0, month.bankClosing);
  const cashSharePct =
    positiveSum > 0 && month.cashClosing > 0
      ? Math.round((month.cashClosing / positiveSum) * 100)
      : 0;
  const bankSharePct =
    positiveSum > 0 && month.bankClosing > 0
      ? 100 - cashSharePct
      : 0;

  const isCash = kind === 'cash';
  const isBank = kind === 'bank';
  const isTotal = kind === 'total';

  const heroBalance = isCash
    ? month.cashClosing
    : isBank
      ? month.bankClosing
      : month.totalClosing;

  const heroOpening = isCash
    ? month.cashOpening
    : isBank
      ? month.bankOpening
      : month.totalOpening;

  const heroClass = isTotal
    ? 'border-slate-800 bg-[radial-gradient(ellipse_at_top_right,_rgba(197,165,90,0.2),_transparent_60%),linear-gradient(155deg,#09101d_0%,#112036_100%)] text-white'
    : isCash
      ? 'border-emerald-700/30 bg-[radial-gradient(ellipse_at_top_right,_rgba(52,211,153,0.22),_transparent_60%),linear-gradient(155deg,#064e3b_0%,#065f46_100%)] text-white'
      : 'border-sky-800/30 bg-[radial-gradient(ellipse_at_top_right,_rgba(56,189,248,0.22),_transparent_60%),linear-gradient(155deg,#0c4a6e_0%,#075985_100%)] text-white';

  return (
    <Modal
      open={open}
      size="xl"
      title={`${MODAL_TITLE[kind]} · ${monthLabel}`}
      onClose={onClose}
      footer={
        <>
          {isCash ? (
            <>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  onClose();
                  onApplyTableFilter('cash');
                }}
              >
                <Filter size={14} aria-hidden />
                กรองตารางเฉพาะเงินสด
              </Button>
              <Button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenTransfer('bank_to_cash');
                }}
              >
                <Banknote size={15} aria-hidden />
                เบิก/ถอนเป็นเงินสด
              </Button>
            </>
          ) : isBank ? (
            <>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  onClose();
                  onApplyTableFilter('bank');
                }}
              >
                <Filter size={14} aria-hidden />
                กรองตารางเฉพาะธนาคาร
              </Button>
              <Button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenTransfer('cash_to_bank');
                }}
              >
                <Landmark size={15} aria-hidden />
                ฝากเงินสดเข้าธนาคาร
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  onClose();
                  onOpenOpeningSplit();
                }}
              >
                <SlidersHorizontal size={14} aria-hidden />
                ตั้งยอดยกมา (สด/ธนาคาร)
              </Button>
              <Link
                to={`/company-ledger?month=${encodeURIComponent(month.monthKey)}`}
                onClick={onClose}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-DEFAULT bg-ink px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800"
              >
                เปิดสมุดรายรับ-รายจ่าย
                <ArrowRight size={14} aria-hidden />
              </Link>
            </>
          )}
        </>
      }
    >
      <div className="space-y-5">
        {/* Account Switcher Tabs inside Detail Modal */}
        <div
          role="tablist"
          aria-label="สลับดูรายละเอียดบัญชี"
          className="grid grid-cols-3 gap-1.5 rounded-xl border border-border bg-slate-100/90 p-1 text-xs"
        >
          {(
            [
              { id: 'cash', label: 'เงินสดคงเหลือ', icon: Banknote },
              { id: 'bank', label: 'บัญชีธนาคาร', icon: Landmark },
              { id: 'total', label: 'ยอดรวมทั้งหมด', icon: WalletCards },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = kind === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeKind(tab.id)}
                className={[
                  'flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 font-medium transition-all cursor-pointer',
                  active
                    ? 'bg-white text-ink shadow-sm'
                    : 'text-muted hover:text-ink',
                ].join(' ')}
              >
                <Icon size={14} aria-hidden />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Account Hero Summary */}
        <div className={`rounded-2xl border p-5 ${heroClass}`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-white/75">
                {isCash
                  ? `เงินสดในมือ ณ สิ้นเดือน${monthLabel}`
                  : isBank
                    ? `ยอดบัญชีธนาคารบริษัท ณ สิ้นเดือน${monthLabel}`
                    : `สภาพคล่องรวมทั้งหมด ณ สิ้นเดือน${monthLabel}`}
              </p>
              <p className="mt-1.5 text-3xl font-bold tabular-nums tracking-tight">
                {formatMoney(heroBalance)}
                <span className="ml-1.5 text-sm font-normal text-white/70">บาท</span>
              </p>
            </div>

            <div className="flex flex-col items-end gap-1.5 text-xs">
              {isTotal ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/20 px-2.5 py-1 font-medium text-emerald-200 ring-1 ring-emerald-300/30">
                  <CheckCircle2 size={12} aria-hidden />
                  ตรงกับรายรับ-รายจ่าย 100%
                </span>
              ) : (
                <span className="rounded-full bg-white/15 px-2.5 py-1 font-medium tabular-nums text-white ring-1 ring-white/20">
                  {isCash ? `${cashSharePct}%` : `${bankSharePct}%`} ของยอดรวม
                </span>
              )}
              <span className="tabular-nums text-white/80">
                เปลี่ยนแปลงเดือนนี้{' '}
                <strong className="font-semibold text-white">
                  {formatSignedMoney(detail.netMonthDelta)}
                </strong>{' '}
                บาท (ยกมา {formatMoney(heroOpening)})
              </span>
            </div>
          </div>
        </div>

        {/* Waterfall Equation (Cash / Bank) OR Side-by-Side Reconciliation Matrix (Total) */}
        {isTotal ? (
          <section aria-label="ตารางกระทบยอดรวมเงินสดและธนาคาร" className="space-y-2">
            <h3 className="text-sm font-semibold text-ink">
              ตารางกระทบยอด (เงินสด + บัญชีธนาคาร = รายรับ-รายจ่าย)
            </h3>
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="min-w-full text-left text-xs sm:text-sm">
                <thead className="border-b border-border bg-slate-50 text-xs font-medium text-muted">
                  <tr>
                    <th className="px-3.5 py-2.5">องค์ประกอบยอดเงิน</th>
                    <th className="px-3.5 py-2.5 text-right">เงินสด</th>
                    <th className="px-3.5 py-2.5 text-right">บัญชีธนาคาร</th>
                    <th className="px-3.5 py-2.5 text-right">รวมทั้งหมด</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  <tr>
                    <td className="px-3.5 py-2.5 text-muted">ยอดยกมาต้นเดือน</td>
                    <td className="px-3.5 py-2.5 text-right font-medium text-ink">
                      {formatMoney(month.cashOpening)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-medium text-ink">
                      {formatMoney(month.bankOpening)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-semibold text-ink">
                      {formatMoney(month.totalOpening)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3.5 py-2.5 text-emerald-800">(+) รายรับเดือนนี้</td>
                    <td className="px-3.5 py-2.5 text-right font-medium text-emerald-700">
                      +{formatMoney(month.cashIncome)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-medium text-emerald-700">
                      +{formatMoney(month.bankIncome)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-semibold text-emerald-700">
                      +{formatMoney(month.companyMonth.income)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3.5 py-2.5 text-rose-800">(−) รายจ่ายเดือนนี้</td>
                    <td className="px-3.5 py-2.5 text-right font-medium text-rose-700">
                      −{formatMoney(month.cashExpense)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-medium text-rose-700">
                      −{formatMoney(month.bankExpense)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-semibold text-rose-700">
                      −{formatMoney(month.companyMonth.expense)}
                    </td>
                  </tr>
                  <tr className="bg-amber-50/40">
                    <td className="px-3.5 py-2.5 text-amber-900">
                      (⇄) โอนย้ายสุทธิ (ถอน {formatMoney(month.transfersToCash)} / ฝาก{' '}
                      {formatMoney(month.transfersToBank)})
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-medium text-amber-900">
                      {formatSignedMoney(detail.netTransferToCash)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-medium text-amber-900">
                      {formatSignedMoney(-detail.netTransferToCash)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right text-muted">0 (หักล้างกัน)</td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-300 bg-slate-900 font-semibold text-white tabular-nums">
                    <td className="px-3.5 py-3">คงเหลือสุทธิ ณ สิ้นเดือน</td>
                    <td className="px-3.5 py-3 text-right text-emerald-300">
                      {formatMoney(month.cashClosing)}
                    </td>
                    <td className="px-3.5 py-3 text-right text-sky-300">
                      {formatMoney(month.bankClosing)}
                    </td>
                    <td className="px-3.5 py-3 text-right text-[#e2c67c]">
                      {formatMoney(month.totalClosing)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        ) : (
          <section aria-label="สมการที่มาของยอดคงเหลือ" className="space-y-2">
            <h3 className="text-sm font-semibold text-ink">
              {isCash ? 'สมการที่มาของเงินสดคงเหลือ' : 'สมการที่มาของเงินในบัญชีธนาคาร'}
            </h3>
            <dl className="divide-y divide-slate-100 rounded-xl border border-border bg-white text-sm">
              <div className="flex items-center justify-between px-4 py-2.5">
                <dt className="text-muted">ยอดยกมาต้นเดือน</dt>
                <dd className="font-semibold tabular-nums text-ink">
                  {formatMoney(heroOpening)} บาท
                </dd>
              </div>
              <div className="flex items-center justify-between px-4 py-2.5">
                <dt className="text-emerald-800">
                  {isCash ? '(+) รายรับเป็นเงินสด' : '(+) รายรับเข้าบัญชีธนาคาร'}
                </dt>
                <dd className="font-semibold tabular-nums text-emerald-700">
                  +{formatMoney(isCash ? month.cashIncome : month.bankIncome)} บาท
                </dd>
              </div>
              <div className="flex items-center justify-between bg-amber-50/35 px-4 py-2.5">
                <dt className="text-amber-900">
                  {isCash
                    ? '(+) เบิก / ถอนจากธนาคารเป็นเงินสด'
                    : '(+) ฝากเงินสดเข้าบัญชีธนาคาร'}
                </dt>
                <dd className="font-semibold tabular-nums text-emerald-700">
                  +{formatMoney(isCash ? month.transfersToCash : month.transfersToBank)} บาท
                </dd>
              </div>
              <div className="flex items-center justify-between px-4 py-2.5">
                <dt className="text-rose-800">
                  {isCash ? '(−) รายจ่ายเป็นเงินสด' : '(−) รายจ่ายออกจากบัญชีธนาคาร'}
                </dt>
                <dd className="font-semibold tabular-nums text-rose-700">
                  −{formatMoney(isCash ? month.cashExpense : month.bankExpense)} บาท
                </dd>
              </div>
              <div className="flex items-center justify-between bg-amber-50/35 px-4 py-2.5">
                <dt className="text-amber-900">
                  {isCash ? '(−) ฝากเงินสดเข้าธนาคาร' : '(−) เบิก / ถอนออกเป็นเงินสด'}
                </dt>
                <dd className="font-semibold tabular-nums text-rose-700">
                  −{formatMoney(isCash ? month.transfersToBank : month.transfersToCash)} บาท
                </dd>
              </div>
              <div className="flex items-center justify-between bg-slate-900 px-4 py-3 text-white">
                <dt className="font-medium">
                  {isCash ? '(=) เงินสดคงเหลือสุทธิ' : '(=) เงินในบัญชีธนาคารคงเหลือสุทธิ'}
                </dt>
                <dd className="text-base font-bold tabular-nums">
                  {formatMoney(heroBalance)} บาท
                </dd>
              </div>
            </dl>
          </section>
        )}

        {/* Spending Breakdown by Origin & Top Categories */}
        {detail.originExpenses.length > 0 || detail.topExpenseCategories.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {detail.originExpenses.length > 0 ? (
              <div className="rounded-xl border border-border bg-slate-50/60 p-4">
                <h4 className="text-xs font-semibold text-ink">
                  รายจ่ายแยกตามแหล่งที่มา
                </h4>
                <ul className="mt-3 space-y-2.5 text-xs">
                  {detail.originExpenses.map((item) => (
                    <li key={item.origin} className="space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-ink">
                          {item.label}{' '}
                          <span className="font-normal text-muted">({item.count})</span>
                        </span>
                        <span className="font-semibold tabular-nums text-rose-700">
                          {formatMoney(item.totalAmount)} บ.
                        </span>
                      </div>
                      {isTotal ? (
                        <p className="text-[11px] tabular-nums text-muted">
                          สด {formatMoney(item.cashAmount)} / ธนาคาร {formatMoney(item.bankAmount)}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {detail.topExpenseCategories.length > 0 ? (
              <div className="rounded-xl border border-border bg-slate-50/60 p-4">
                <h4 className="text-xs font-semibold text-ink">
                  หมวดหมู่ที่ใช้จ่ายสูงสุด
                </h4>
                <ul className="mt-3 space-y-2.5 text-xs">
                  {detail.topExpenseCategories.map((cat) => (
                    <li key={cat.categoryId} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium text-ink">
                          {cat.categoryName}
                        </span>
                        <span className="shrink-0 font-semibold tabular-nums text-ink">
                          {formatMoney(cat.amount)} บ.{' '}
                          <span className="font-normal text-muted">({cat.sharePct}%)</span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className={`h-full rounded-full ${
                            isCash ? 'bg-emerald-600' : isBank ? 'bg-sky-700' : 'bg-slate-800'
                          }`}
                          style={{ width: `${cat.sharePct}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Chronological Transactions Inside Modal */}
        <section aria-label="รายการเคลื่อนไหวในบัญชีนี้" className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-ink">
              รายการเคลื่อนไหว ({detail.rows.length} รายการ)
            </h3>
            {month.companyMonth.excludedAdvanceCount > 0 ? (
              <span className="text-[11px] text-amber-900">
                ไม่รวมสำรองจ่ายค้างคืน {month.companyMonth.excludedAdvanceCount} รายการ (
                {formatMoney(month.companyMonth.excludedAdvanceAmount)} บ.)
              </span>
            ) : null}
          </div>

          {detail.rows.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border py-6 text-center text-xs text-muted">
              ยังไม่มีรายการเคลื่อนไหวในช่องทางนี้สำหรับเดือน{monthLabel}
            </p>
          ) : (
            <div className="max-h-72 overflow-y-auto rounded-xl border border-border">
              <table className="min-w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-border bg-slate-50 font-medium text-muted">
                  <tr>
                    <th className="whitespace-nowrap px-3 py-2">วันที่</th>
                    <th className="px-3 py-2">รายการ</th>
                    <th className="whitespace-nowrap px-3 py-2 text-right">จำนวน</th>
                    <th className="whitespace-nowrap px-3 py-2 text-right">คงเหลือ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detail.rows.map((row) => {
                    const displayDesc =
                      row.kind === 'ledger' && row.entry
                        ? formatLedgerEntryDescription(row.entry, payerContext)
                        : row.description;
                    const delta = isCash
                      ? row.cashDelta
                      : isBank
                        ? row.bankDelta
                        : row.totalDelta;
                    const running = isCash
                      ? row.runningCash
                      : isBank
                        ? row.runningBank
                        : row.runningTotal;

                    return (
                      <tr
                        key={`detail-${row.kind}-${row.id}`}
                        className={row.kind === 'transfer' ? 'bg-amber-50/35' : ''}
                      >
                        <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted">
                          {formatThaiShortDate(row.date)}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1.5">
                            {row.kind === 'transfer' ? (
                              <ArrowLeftRight
                                size={12}
                                className="shrink-0 text-amber-600"
                                aria-hidden
                              />
                            ) : delta > 0 ? (
                              <ArrowDownLeft
                                size={12}
                                className="shrink-0 text-emerald-600"
                                aria-hidden
                              />
                            ) : (
                              <ArrowUpRight
                                size={12}
                                className="shrink-0 text-rose-600"
                                aria-hidden
                              />
                            )}
                            <span className="font-medium text-ink break-words">
                              {displayDesc}
                            </span>
                            {row.kind === 'transfer' && row.transfer ? (
                              <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-900">
                                {WALLET_TRANSFER_DIRECTION_LABEL[row.transfer.direction]}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td
                          className={`whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums ${
                            delta > 0
                              ? 'text-emerald-700'
                              : delta < 0
                                ? 'text-rose-700'
                                : 'text-amber-800'
                          }`}
                        >
                          {row.kind === 'transfer' && isTotal
                            ? `โอน ${formatMoney(row.transfer?.amount ?? 0)}`
                            : formatSignedMoney(delta)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-medium tabular-nums text-ink">
                          {formatMoney(running)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}
