import { formatMonthShortLabel } from '../lib/ledgerMonth';
import type { WalletMonthSummary } from '../lib/walletCalc';
import { formatMoney } from '../types';

interface WalletBalanceChartProps {
  months: WalletMonthSummary[];
  activeMonthKey: string;
  onSelectMonth: (monthKey: string) => void;
}

function compactBaht(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? '−' : '';
  if (abs >= 1_000_000) {
    const val = Math.round((abs / 1_000_000) * 10) / 10;
    return `${sign}${val}M`;
  }
  if (abs >= 1_000) {
    const val = Math.round(abs / 1_000);
    return `${sign}${val}k`;
  }
  return `${sign}${Math.round(abs)}`;
}

export default function WalletBalanceChart({
  months,
  activeMonthKey,
  onSelectMonth,
}: WalletBalanceChartProps) {
  const visible = months.slice(-6);
  if (visible.length === 0) return null;

  const maxMagnitude = Math.max(
    1,
    ...visible.flatMap((m) => [
      Math.abs(m.cashClosing),
      Math.abs(m.bankClosing),
      Math.abs(m.totalClosing),
    ]),
  );

  return (
    <div
      aria-label="แนวโน้มเงินสดและบัญชีธนาคารรายเดือน"
      className="rounded-xl border border-border bg-white p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold text-ink">
            แนวโน้มยอดคงเหลือรายเดือน ({visible.length} เดือนล่าสุด)
          </h3>
          <p className="text-[11px] text-muted">คลิกแต่ละเดือนเพื่อสลับดูรายละเอียด</p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" aria-hidden />
            เงินสด
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-sky-700" aria-hidden />
            ธนาคาร
          </span>
        </div>
      </div>

      <div className="mt-3.5 grid gap-2" style={{ gridTemplateColumns: `repeat(${visible.length}, minmax(0, 1fr))` }}>
        {visible.map((m) => {
          const isSelected = m.monthKey === activeMonthKey;
          const cashPct = Math.max(
            m.cashClosing === 0 ? 0 : 8,
            Math.round((Math.abs(m.cashClosing) / maxMagnitude) * 100),
          );
          const bankPct = Math.max(
            m.bankClosing === 0 ? 0 : 8,
            Math.round((Math.abs(m.bankClosing) / maxMagnitude) * 100),
          );
          const shortLabel = formatMonthShortLabel(m.monthKey);

          return (
            <button
              key={m.monthKey}
              type="button"
              onClick={() => onSelectMonth(m.monthKey)}
              aria-pressed={isSelected}
              title={`${shortLabel} — เงินสด ${formatMoney(m.cashClosing)} / ธนาคาร ${formatMoney(m.bankClosing)} / รวม ${formatMoney(m.totalClosing)} บาท`}
              className={[
                'group flex flex-col items-center rounded-lg border px-1.5 pb-2 pt-2.5 transition-colors cursor-pointer',
                isSelected
                  ? 'border-slate-900 bg-slate-50 shadow-sm'
                  : 'border-transparent hover:border-slate-200 hover:bg-slate-50/60',
              ].join(' ')}
            >
              <span
                className={`mb-2 text-[10px] font-semibold tabular-nums ${
                  m.totalClosing < 0 ? 'text-rose-700' : isSelected ? 'text-ink' : 'text-muted'
                }`}
              >
                {compactBaht(m.totalClosing)}
              </span>

              <div className="flex h-16 w-full items-end justify-center gap-1 px-1">
                <div className="flex h-full w-3.5 max-w-[40%] items-end sm:w-4">
                  <div
                    className={`w-full rounded-t transition-all duration-300 ${
                      m.cashClosing < 0
                        ? 'bg-rose-400'
                        : isSelected
                          ? 'bg-emerald-600'
                          : 'bg-emerald-500/75 group-hover:bg-emerald-600'
                    }`}
                    style={{ height: `${cashPct}%` }}
                  />
                </div>
                <div className="flex h-full w-3.5 max-w-[40%] items-end sm:w-4">
                  <div
                    className={`w-full rounded-t transition-all duration-300 ${
                      m.bankClosing < 0
                        ? 'bg-rose-500'
                        : isSelected
                          ? 'bg-sky-700'
                          : 'bg-sky-600/75 group-hover:bg-sky-700'
                    }`}
                    style={{ height: `${bankPct}%` }}
                  />
                </div>
              </div>

              <span
                className={`mt-2 w-full truncate text-center text-[11px] ${
                  isSelected ? 'font-semibold text-ink' : 'font-normal text-muted'
                }`}
              >
                {shortLabel}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
