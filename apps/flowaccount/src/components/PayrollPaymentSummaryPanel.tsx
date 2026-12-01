import { useMemo, useState } from 'react';
import { Banknote, Landmark, Printer, Wallet } from 'lucide-react';
import { formatMonthLabel } from '../lib/ledgerMonth';
import {
  normalizePaymentMethod,
  summarizePayrollPaymentMethods,
  type PayrollPaymentEntry,
  type PayrollPaymentMethodBucket,
} from '../lib/payrollMeta';
import { daysInMonth, type PayHalf } from '../lib/workSchedule';
import type { PayrollPaymentMethod } from '../types';
import { formatMoney, PAYROLL_PAYMENT_METHOD_LABEL } from '../types';
import Button from './ui/Button';
import Card from './ui/Card';

type FilterMode = 'all' | 'cash' | 'transfer' | 'unset';

type Props = {
  monthKey: string;
  half: PayHalf;
  dailyEntries: PayrollPaymentEntry[];
  monthlyEntries: PayrollPaymentEntry[];
  includeMonthly: boolean;
  onToggleIncludeMonthly: (next: boolean) => void;
  busy: boolean;
  onChangePaymentMethod: (
    entry: PayrollPaymentEntry,
    next: PayrollPaymentMethod | null,
  ) => Promise<void>;
  onTogglePaid?: (entry: PayrollPaymentEntry, paid: boolean) => Promise<void>;
};

const METHOD_OPTIONS: ReadonlyArray<{ value: '' | PayrollPaymentMethod; label: string }> = [
  { value: '', label: 'ไม่ระบุ' },
  { value: 'cash', label: PAYROLL_PAYMENT_METHOD_LABEL.cash },
  { value: 'transfer', label: PAYROLL_PAYMENT_METHOD_LABEL.transfer },
];

function isPayableEntry(entry: PayrollPaymentEntry): boolean {
  return (
    Math.abs(Number(entry.totalEarnings) || 0) > 0 ||
    Math.abs(Number(entry.netPay) || 0) > 0 ||
    Math.abs(Number(entry.advanceAmount) || 0) > 0
  );
}

export default function PayrollPaymentSummaryPanel({
  monthKey,
  half,
  dailyEntries,
  monthlyEntries,
  includeMonthly,
  onToggleIncludeMonthly,
  busy,
  onChangePaymentMethod,
  onTogglePaid,
}: Props) {
  const [filter, setFilter] = useState<FilterMode>('all');
  const [showZeroRows, setShowZeroRows] = useState(false);

  const combinedAll = useMemo(
    () => (includeMonthly ? [...dailyEntries, ...monthlyEntries] : dailyEntries),
    [dailyEntries, monthlyEntries, includeMonthly],
  );

  const payableEntries = useMemo(
    () => combinedAll.filter(isPayableEntry),
    [combinedAll],
  );

  const zeroCount = combinedAll.length - payableEntries.length;

  const activeEntries = useMemo(() => {
    if (showZeroRows || payableEntries.length === 0) return combinedAll;
    return payableEntries;
  }, [combinedAll, payableEntries, showZeroRows]);

  const summary = useMemo(
    () => summarizePayrollPaymentMethods(activeEntries),
    [activeEntries],
  );

  const periodLabel =
    half === '1-15'
      ? `งวด 1 (วันที่ 1–15 ${formatMonthLabel(monthKey)})`
      : `งวด 2 (วันที่ 16–${daysInMonth(monthKey)} ${formatMonthLabel(monthKey)})`;

  const renderMethodTable = (opts: {
    title: string;
    tableAriaLabel: string;
    emptyText: string;
    bucket: PayrollPaymentMethodBucket;
    accent: 'cash' | 'transfer';
  }) => {
    const isCash = opts.accent === 'cash';
    const headerBg = isCash ? 'bg-emerald-50/80 border-emerald-200/80' : 'bg-sky-50/80 border-sky-200/80';
    const badgeCls = isCash
      ? 'border-emerald-200 bg-white text-emerald-900'
      : 'border-sky-200 bg-white text-sky-900';
    const netColBg = isCash ? 'bg-emerald-50/50' : 'bg-sky-50/50';
    const totalRowBg = isCash ? 'bg-emerald-100/70' : 'bg-sky-100/70';

    return (
      <Card className="overflow-hidden p-0">
        <div className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 ${headerBg}`}>
          <div className="flex items-center gap-2">
            {isCash ? (
              <Banknote size={17} className="text-emerald-700" aria-hidden />
            ) : (
              <Landmark size={17} className="text-sky-700" aria-hidden />
            )}
            <h3 className="text-sm font-semibold text-ink">{opts.title}</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full border border-border bg-white px-2.5 py-1 font-medium tabular-nums text-ink">
              {opts.bucket.count} รายการ
            </span>
            <span className={`rounded-full border px-2.5 py-1 font-semibold tabular-nums ${badgeCls}`}>
              รวมสุทธิ {formatMoney(opts.bucket.totalNetPay)} บาท
            </span>
          </div>
        </div>

        {opts.bucket.items.length === 0 ? (
          <p className="px-4 py-5 text-center text-sm text-muted">{opts.emptyText}</p>
        ) : (
          <div className="overflow-x-auto bg-white">
            <table
              aria-label={opts.tableAriaLabel}
              className="min-w-full border-collapse text-left text-xs sm:text-sm"
            >
              <thead>
                <tr className="border-b border-border bg-slate-100/80 text-xs text-ink">
                  <th className="w-10 px-3 py-2.5 text-center font-medium">#</th>
                  <th className="w-14 px-2 py-2.5 text-center font-medium print:hidden">รับแล้ว</th>
                  <th className="px-3 py-2.5 font-medium">ชื่อ - สกุล</th>
                  <th className="px-3 py-2.5 font-medium">กลุ่ม</th>
                  <th className="px-3 py-2.5 text-right font-medium">รวมเงินได้</th>
                  <th className="px-3 py-2.5 text-right font-medium">หักเบิก</th>
                  <th className={`px-3 py-2.5 text-right font-medium ${netColBg}`}>
                    {isCash ? 'ยอดเงินสดสุทธิ' : 'ยอดโอนสุทธิ'}
                  </th>
                  <th className="px-3 py-2.5 font-medium print:hidden">ช่องทางรับเงิน</th>
                </tr>
              </thead>
              <tbody>
                {opts.bucket.items.map((item, idx) => (
                  <tr
                    key={item.key}
                    className="border-b border-border hover:bg-slate-50/70"
                  >
                    <td className="px-3 py-2 text-center tabular-nums text-muted">{idx + 1}</td>
                    <td className="px-2 py-2 text-center print:hidden">
                      <input
                        type="checkbox"
                        disabled={busy || !onTogglePaid}
                        checked={item.paid}
                        onChange={(e) => void onTogglePaid?.(item, e.target.checked)}
                        aria-label={`สถานะจ่ายเงิน ${item.name}`}
                      />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 font-medium text-ink">
                      <span>{item.name}</span>
                      {item.paid ? (
                        <span className="ml-2 inline-flex rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                          รับแล้ว
                        </span>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-muted">
                      {item.groupLabel}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatMoney(item.totalEarnings)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-muted">
                      {item.advanceAmount > 0 ? formatMoney(item.advanceAmount) : '—'}
                    </td>
                    <td className={`px-3 py-2 text-right font-semibold tabular-nums text-ink ${netColBg}`}>
                      {formatMoney(item.netPay)}
                    </td>
                    <td className="px-3 py-1.5 print:hidden">
                      <select
                        disabled={busy}
                        aria-label={`ช่องทางรับเงิน ${item.name} (${item.groupLabel})`}
                        value={item.paymentMethod ?? ''}
                        onChange={(e) => {
                          const next = normalizePaymentMethod(e.target.value);
                          if (next === item.paymentMethod) return;
                          void onChangePaymentMethod(item, next);
                        }}
                        className={`w-28 rounded border px-2 py-1 text-xs transition-colors ${
                          item.paymentMethod === 'cash'
                            ? 'border-emerald-300 bg-emerald-50/70 font-medium text-emerald-900'
                            : item.paymentMethod === 'transfer'
                              ? 'border-sky-300 bg-sky-50/70 font-medium text-sky-900'
                              : 'border-border bg-white text-muted'
                        }`}
                      >
                        {METHOD_OPTIONS.map((opt) => (
                          <option key={opt.value || 'none'} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className={`border-t-2 border-border font-semibold text-ink ${totalRowBg}`}>
                  <td className="px-3 py-2.5" colSpan={3}>
                    {isCash
                      ? `รวมเตรียมเงินสดทั้งสิ้น (${opts.bucket.count} รายการ)`
                      : `รวมยอดโอนทั้งสิ้น (${opts.bucket.count} รายการ)`}
                  </td>
                  <td className="px-3 py-2.5 print:hidden" />
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {formatMoney(opts.bucket.totalEarnings)}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {formatMoney(opts.bucket.totalAdvances)}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {formatMoney(opts.bucket.totalNetPay)}
                  </td>
                  <td className="px-3 py-2.5 print:hidden" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>
    );
  };

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
              <Wallet size={18} className="text-accent" aria-hidden />
              สรุปรายการเตรียมเงินสด / เงินโอน · {periodLabel}
              {includeMonthly ? ' + รายเดือน' : ''}
            </h3>
            <p className="mt-1 text-xs text-muted">
              คำนวณจากยอดจ่ายสุทธิหลังหักเบิกล่วงหน้า แยกรายการรับเงินสดและโอนเข้าบัญชีชัดเจน — บันทึกครั้งเดียวระบบจำช่องทางรับเงินให้อัตโนมัติในงวดถัดไป
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            className="min-h-10 print:hidden"
            onClick={() => window.print()}
          >
            <Printer size={15} aria-hidden />
            พิมพ์ใบเตรียมเงินสด / โอน
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 print:hidden">
          <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm">
            {monthlyEntries.length > 0 ? (
              <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-ink">
                <input
                  type="checkbox"
                  checked={includeMonthly}
                  onChange={(e) => onToggleIncludeMonthly(e.target.checked)}
                />
                รวมเงินเดือนพนักงานประจำ ({monthlyEntries.length} คน)
              </label>
            ) : null}
            {zeroCount > 0 && payableEntries.length > 0 ? (
              <label className="inline-flex cursor-pointer items-center gap-2 text-muted">
                <input
                  type="checkbox"
                  checked={showZeroRows}
                  onChange={(e) => setShowZeroRows(e.target.checked)}
                />
                แสดงรายชื่อที่ยอดสุทธิ 0 บาทด้วย ({zeroCount} คน)
              </label>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="กรองตามช่องทางรับเงิน">
            {(
              [
                { key: 'all', label: `ทั้งหมด (${summary.grandCount})` },
                { key: 'cash', label: `เงินสด (${summary.cash.count})` },
                { key: 'transfer', label: `เงินโอน (${summary.transfer.count})` },
                { key: 'unset', label: `ยังไม่ระบุ (${summary.unset.count})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setFilter(opt.key)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  filter === opt.key
                    ? 'border-accent bg-accent text-accent-foreground'
                    : 'border-border bg-white text-ink hover:border-accent hover:text-accent'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-emerald-300 bg-emerald-50/70 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-emerald-900">เตรียมเงินสด (สุทธิ)</p>
            <Banknote size={16} className="text-emerald-700" aria-hidden />
          </div>
          <p className="mt-1.5 text-xl font-semibold tabular-nums text-ink">
            {formatMoney(summary.cash.totalNetPay)} บาท
          </p>
          <p className="mt-1 text-xs tabular-nums text-emerald-900/80">
            {summary.cash.count} รายการ
            {summary.cash.paidCount > 0
              ? ` · คงเหลือรอจ่าย ${formatMoney(summary.cash.unpaidNetPay)} บาท`
              : ' · ยอดเงินสดที่ต้องเตรียม'}
          </p>
        </Card>

        <Card className="border-sky-300 bg-sky-50/70 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-sky-900">ยอดเงินโอนทั้งหมด (สุทธิ)</p>
            <Landmark size={16} className="text-sky-700" aria-hidden />
          </div>
          <p className="mt-1.5 text-xl font-semibold tabular-nums text-ink">
            {formatMoney(summary.transfer.totalNetPay)} บาท
          </p>
          <p className="mt-1 text-xs tabular-nums text-sky-900/80">
            {summary.transfer.count} รายการ
            {summary.transfer.paidCount > 0
              ? ` · คงเหลือรอโอน ${formatMoney(summary.transfer.unpaidNetPay)} บาท`
              : ' · ยอดโอนเข้าบัญชี'}
          </p>
        </Card>

        <Card
          className={`p-3.5 ${
            summary.unset.count > 0 ? 'border-amber-300 bg-amber-50/70' : 'border-border bg-white'
          }`}
        >
          <p
            className={`text-xs font-medium ${
              summary.unset.count > 0 ? 'text-amber-900' : 'text-muted'
            }`}
          >
            ยังไม่ระบุช่องทางรับเงิน
          </p>
          <p className="mt-1.5 text-xl font-semibold tabular-nums text-ink">
            {formatMoney(summary.unset.totalNetPay)} บาท
          </p>
          <p className="mt-1 text-xs text-muted">
            {summary.unset.count > 0
              ? `${summary.unset.count} รายการ · กดเลือกเงินสด/โอนด้านล่าง`
              : 'ระบุช่องทางครบทุกคนแล้ว'}
          </p>
        </Card>

        <Card className="border-border bg-white p-3.5">
          <p className="text-xs font-medium text-muted">รวมจ่ายสุทธิทั้งหมด</p>
          <p className="mt-1.5 text-xl font-semibold tabular-nums text-ink">
            {formatMoney(summary.grandNetPay)} บาท
          </p>
          <p className="mt-1 text-xs tabular-nums text-muted">
            {summary.grandCount} รายการ · เงินได้ {formatMoney(summary.grandEarnings)}
            {summary.grandAdvances > 0 ? ` − เบิก ${formatMoney(summary.grandAdvances)}` : ''}
          </p>
        </Card>
      </div>

      {summary.unset.items.length > 0 && (filter === 'all' || filter === 'unset') ? (
        <Card className="overflow-hidden border-amber-200 p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50/70 px-4 py-3">
            <div>
              <h3 className="text-sm font-semibold text-amber-950">
                ยังไม่ระบุช่องทางรับเงิน ({summary.unset.count} รายการ)
              </h3>
              <p className="text-xs text-amber-900/80">
                กดปุ่ม “เงินสด” หรือ “เงินโอน” เพื่อจัดกลุ่มและคำนวณยอดเตรียมเงินสดทันที
              </p>
            </div>
            <span className="rounded-full border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold tabular-nums text-amber-950">
              รวมสุทธิ {formatMoney(summary.unset.totalNetPay)} บาท
            </span>
          </div>
          <div className="overflow-x-auto bg-white">
            <table
              aria-label="ตารางรายชื่อที่ยังไม่ระบุช่องทางรับเงิน"
              className="min-w-full border-collapse text-left text-xs sm:text-sm"
            >
              <thead>
                <tr className="border-b border-border bg-slate-100/80 text-xs text-ink">
                  <th className="w-10 px-3 py-2 text-center font-medium">#</th>
                  <th className="px-3 py-2 font-medium">ชื่อ - สกุล</th>
                  <th className="px-3 py-2 font-medium">กลุ่ม</th>
                  <th className="px-3 py-2 text-right font-medium">ยอดจ่ายสุทธิ</th>
                  <th className="px-3 py-2 text-right font-medium print:hidden">กำหนดช่องทางรับเงิน</th>
                </tr>
              </thead>
              <tbody>
                {summary.unset.items.map((item, idx) => (
                  <tr key={item.key} className="border-b border-border hover:bg-slate-50/70">
                    <td className="px-3 py-2 text-center tabular-nums text-muted">{idx + 1}</td>
                    <td className="whitespace-nowrap px-3 py-2 font-medium text-ink">{item.name}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-muted">
                      {item.groupLabel}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums text-ink">
                      {formatMoney(item.netPay)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-1.5 text-right print:hidden">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`กำหนด เงินสด ให้ ${item.name}`}
                          onClick={() => void onChangePaymentMethod(item, 'cash')}
                          className="rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-900 transition-colors hover:bg-emerald-100 disabled:opacity-50"
                        >
                          เงินสด
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`กำหนด เงินโอน ให้ ${item.name}`}
                          onClick={() => void onChangePaymentMethod(item, 'transfer')}
                          className="rounded border border-sky-300 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-900 transition-colors hover:bg-sky-100 disabled:opacity-50"
                        >
                          เงินโอน
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {filter === 'all' || filter === 'cash'
        ? renderMethodTable({
            title: 'รายการเตรียมเงินสด (รับเงินสด)',
            tableAriaLabel: 'ตารางรายการเตรียมเงินสด',
            emptyText: 'ยังไม่มีพนักงานที่กำหนดรับเงินสดในรายการนี้',
            bucket: summary.cash,
            accent: 'cash',
          })
        : null}

      {filter === 'all' || filter === 'transfer'
        ? renderMethodTable({
            title: 'รายการโอนเข้าบัญชี (รับเงินโอน)',
            tableAriaLabel: 'ตารางรายการเงินโอน',
            emptyText: 'ยังไม่มีพนักงานที่กำหนดรับเงินโอนในรายการนี้',
            bucket: summary.transfer,
            accent: 'transfer',
          })
        : null}
    </div>
  );
}
