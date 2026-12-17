import { useMemo, useState } from 'react';
import { ArrowLeft, Printer } from 'lucide-react';
import { isReimbursementMovedToLedger } from '../../data/reimbursements';
import {
  formatMonthLabel,
  formatThaiShortDate,
  isMonthKey,
} from '../../lib/ledgerMonth';
import type { FaReimbursement } from '../../types';
import { formatMoney } from '../../types';
import Button from '../ui/Button';
import Card from '../ui/Card';
import Select from '../ui/Select';

export type ReimbursementPrintStatusFilter = 'unpaid' | 'repaid' | 'all';
export type ReimbursementPrintOrientation = 'portrait' | 'landscape';

interface PrintableReimbursementsPanelProps {
  rows: FaReimbursement[];
  initialStatusFilter: ReimbursementPrintStatusFilter;
  initialPayerKey: string;
  initialMonthFilter?: string;
  resolveCategoryName: (row: FaReimbursement) => string;
  printedBy?: string;
  onClose: () => void;
}

interface PrintablePayerGroup {
  key: string;
  name: string;
  rows: FaReimbursement[];
  total: number;
  unpaidTotal: number;
  repaidTotal: number;
}

function getPayerGroupKey(row: FaReimbursement): string {
  return row.payerId || `name:${row.payerName}`;
}

function groupRowsByPayer(items: FaReimbursement[]): PrintablePayerGroup[] {
  const map = new Map<string, PrintablePayerGroup>();
  for (const row of items) {
    const key = getPayerGroupKey(row);
    const group = map.get(key) || {
      key,
      name: row.payerName,
      rows: [],
      total: 0,
      unpaidTotal: 0,
      repaidTotal: 0,
    };
    group.rows.push(row);
    group.total += row.amount;
    if (isReimbursementMovedToLedger(row)) {
      group.repaidTotal += row.amount;
    } else {
      group.unpaidTotal += row.amount;
    }
    map.set(key, group);
  }

  return [...map.values()]
    .map((group) => ({
      ...group,
      rows: group.rows
        .slice()
        .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'th'));
}

export default function PrintableReimbursementsPanel({
  rows,
  initialStatusFilter,
  initialPayerKey,
  initialMonthFilter,
  resolveCategoryName,
  onClose,
}: PrintableReimbursementsPanelProps) {
  const [statusFilter, setStatusFilter] =
    useState<ReimbursementPrintStatusFilter>(initialStatusFilter);
  const [payerFilter, setPayerFilter] = useState<string>(initialPayerKey || 'all');
  const [monthFilter, setMonthFilter] = useState<string>(
    initialMonthFilter && isMonthKey(initialMonthFilter) ? initialMonthFilter : 'all',
  );
  const [orientation, setOrientation] =
    useState<ReimbursementPrintOrientation>('portrait');

  const validRows = useMemo(
    () => rows.filter((row) => row.status !== 'rejected'),
    [rows],
  );

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const row of validRows) {
      const monthKey = (row.date || '').slice(0, 7);
      if (isMonthKey(monthKey)) {
        set.add(monthKey);
      }
    }
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [validRows]);

  const monthFilteredRows = useMemo(() => {
    if (monthFilter === 'all') return validRows;
    return validRows.filter((row) => (row.date || '').slice(0, 7) === monthFilter);
  }, [validRows, monthFilter]);

  const statusCounts = useMemo(() => {
    let unpaid = 0;
    let repaid = 0;
    for (const row of monthFilteredRows) {
      if (isReimbursementMovedToLedger(row)) repaid += 1;
      else unpaid += 1;
    }
    return {
      unpaid,
      repaid,
      all: monthFilteredRows.length,
    };
  }, [monthFilteredRows]);

  const statusAndMonthRows = useMemo(() => {
    if (statusFilter === 'unpaid') {
      return monthFilteredRows.filter((row) => !isReimbursementMovedToLedger(row));
    }
    if (statusFilter === 'repaid') {
      return monthFilteredRows.filter((row) => isReimbursementMovedToLedger(row));
    }
    return monthFilteredRows;
  }, [monthFilteredRows, statusFilter]);

  const groupsForStatusAndMonth = useMemo(
    () => groupRowsByPayer(statusAndMonthRows),
    [statusAndMonthRows],
  );

  const allPayerNameByKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of validRows) {
      const key = getPayerGroupKey(row);
      if (!map.has(key)) map.set(key, row.payerName);
    }
    return map;
  }, [validRows]);

  const payerSelectOptions = useMemo(() => {
    const list = groupsForStatusAndMonth.map((g) => ({
      key: g.key,
      label: `${g.name} (${g.rows.length} รายการ · ${formatMoney(g.total)} บาท)`,
    }));
    if (
      payerFilter !== 'all' &&
      !list.some((opt) => opt.key === payerFilter) &&
      allPayerNameByKey.has(payerFilter)
    ) {
      list.push({
        key: payerFilter,
        label: `${allPayerNameByKey.get(payerFilter)} (0 รายการ)`,
      });
    }
    return list;
  }, [groupsForStatusAndMonth, payerFilter, allPayerNameByKey]);

  const filteredGroups = useMemo(() => {
    if (payerFilter === 'all') return groupsForStatusAndMonth;
    return groupsForStatusAndMonth.filter((g) => g.key === payerFilter);
  }, [groupsForStatusAndMonth, payerFilter]);

  const filteredRows = useMemo(
    () => filteredGroups.flatMap((g) => g.rows),
    [filteredGroups],
  );

  const totals = useMemo(() => {
    let grandTotal = 0;
    let unpaidTotal = 0;
    let repaidTotal = 0;
    for (const group of filteredGroups) {
      grandTotal += group.total;
      unpaidTotal += group.unpaidTotal;
      repaidTotal += group.repaidTotal;
    }
    return { grandTotal, unpaidTotal, repaidTotal };
  }, [filteredGroups]);

  const statusLabel =
    statusFilter === 'unpaid'
      ? 'รายการยังไม่จ่ายคืน'
      : statusFilter === 'repaid'
        ? 'รายการจ่ายคืนแล้ว'
        : 'ทุกรายการ';
  const payerLabel =
    payerFilter === 'all'
      ? `ทุกคน (${filteredGroups.length} คน)`
      : allPayerNameByKey.get(payerFilter) || filteredGroups[0]?.name || '—';
  const periodLabel =
    monthFilter === 'all' ? '' : formatMonthLabel(monthFilter);

  return (
    <div className="space-y-4 print:space-y-0">
      <style data-reimb-print-page-size={orientation}>
        {`
          .reimb-print-sheet {
            font-size: 14px !important;
            line-height: 1.25 !important;
          }
          .reimb-print-sheet table,
          .reimb-print-sheet th,
          .reimb-print-sheet td {
            font-size: 14px !important;
            line-height: 1.22 !important;
          }
          @media screen {
            .reimb-print-page-portrait {
              width: 100%;
              max-width: 210mm;
              margin: 0 auto;
              padding: 8mm 10mm;
              background: #ffffff;
              border: 1px solid #cbd5e1;
              box-shadow: 0 4px 16px rgba(15, 23, 42, 0.08);
            }
            .reimb-print-page-landscape {
              width: 100%;
              max-width: 297mm;
              margin: 0 auto;
              padding: 8mm 10mm;
              background: #ffffff;
              border: 1px solid #cbd5e1;
              box-shadow: 0 4px 16px rgba(15, 23, 42, 0.08);
            }
          }
          @media print {
            @page { size: A4 ${orientation}; margin: 6mm 8mm; }
            .reimb-print-sheet,
            .reimb-print-page-portrait,
            .reimb-print-page-landscape {
              width: 100% !important;
              max-width: none !important;
              margin: 0 !important;
              padding: 0 !important;
              border: 0 !important;
              box-shadow: none !important;
              font-size: 14px !important;
              line-height: 1.2 !important;
            }
            .reimb-print-sheet th,
            .reimb-print-sheet td {
              font-size: 14px !important;
              line-height: 1.2 !important;
              padding: 2px 6px !important;
            }
            .reimb-print-sheet thead {
              display: table-header-group;
            }
            .reimb-print-sheet tfoot {
              display: table-row-group;
            }
            .reimb-print-sheet tr,
            .reimb-print-avoid-break {
              break-inside: avoid;
              page-break-inside: avoid;
            }
            .reimb-print-keep-with-next {
              break-after: avoid;
              page-break-after: avoid;
            }
          }
        `}
      </style>

      <Card className="space-y-4 p-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div>
            <h3 className="text-base font-semibold text-ink">
              ตั้งค่าพิมพ์ใบสรุปรายการเบิกสำรองจ่าย (A4 · ฟอนต์ 14 ประหยัดกระดาษ)
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              เลือกสถานะ ผู้สำรองจ่าย งวดเดือน และแนวกระดาษก่อนกดสั่งพิมพ์หรือบันทึกเป็น PDF
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={onClose}>
              <ArrowLeft size={15} aria-hidden />
              <span>กลับหน้าจัดการ</span>
            </Button>
            <Button onClick={() => window.print()}>
              <Printer size={15} aria-hidden />
              <span>สั่งพิมพ์ / บันทึก PDF</span>
            </Button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted">สถานะรายการ</p>
            <div
              role="group"
              aria-label="กรองสถานะรายการสำรองจ่าย"
              className="inline-flex w-full flex-wrap rounded-DEFAULT border border-border bg-slate-50 p-1"
            >
              <button
                type="button"
                aria-pressed={statusFilter === 'unpaid'}
                onClick={() => setStatusFilter('unpaid')}
                className={`flex-1 cursor-pointer rounded-sm px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  statusFilter === 'unpaid'
                    ? 'bg-ink text-white shadow-sm'
                    : 'text-muted hover:text-ink'
                }`}
              >
                ยังไม่จ่ายคืน ({statusCounts.unpaid})
              </button>
              <button
                type="button"
                aria-pressed={statusFilter === 'repaid'}
                onClick={() => setStatusFilter('repaid')}
                className={`flex-1 cursor-pointer rounded-sm px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  statusFilter === 'repaid'
                    ? 'bg-ink text-white shadow-sm'
                    : 'text-muted hover:text-ink'
                }`}
              >
                จ่ายคืนแล้ว ({statusCounts.repaid})
              </button>
              <button
                type="button"
                aria-pressed={statusFilter === 'all'}
                onClick={() => setStatusFilter('all')}
                className={`flex-1 cursor-pointer rounded-sm px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  statusFilter === 'all'
                    ? 'bg-ink text-white shadow-sm'
                    : 'text-muted hover:text-ink'
                }`}
              >
                ทั้งหมด ({statusCounts.all})
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="reimb-print-payer"
              className="block text-xs font-medium text-muted"
            >
              ผู้สำรองจ่าย
            </label>
            <Select
              id="reimb-print-payer"
              aria-label="เลือกผู้สำรองจ่ายที่ต้องการพิมพ์"
              value={payerFilter}
              onChange={(e) => setPayerFilter(e.target.value)}
            >
              <option value="all">
                ทุกคน ({groupsForStatusAndMonth.length} คน)
              </option>
              {payerSelectOptions.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="reimb-print-month"
              className="block text-xs font-medium text-muted"
            >
              งวดเดือน
            </label>
            <Select
              id="reimb-print-month"
              aria-label="เลือกเดือนที่ต้องการพิมพ์"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
            >
              <option value="all">ทุกเดือน</option>
              {availableMonths.map((monthKey) => (
                <option key={monthKey} value={monthKey}>
                  {formatMonthLabel(monthKey)}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-medium text-muted">แนวกระดาษ</p>
            <div
              role="group"
              aria-label="เลือกแนวกระดาษสำหรับพิมพ์"
              className="inline-flex w-full rounded-DEFAULT border border-border bg-slate-50 p-1"
            >
              <button
                type="button"
                aria-pressed={orientation === 'portrait'}
                onClick={() => setOrientation('portrait')}
                className={`flex-1 cursor-pointer rounded-sm px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  orientation === 'portrait'
                    ? 'bg-ink text-white shadow-sm'
                    : 'text-muted hover:text-ink'
                }`}
              >
                แนวตั้ง (A4)
              </button>
              <button
                type="button"
                aria-pressed={orientation === 'landscape'}
                onClick={() => setOrientation('landscape')}
                className={`flex-1 cursor-pointer rounded-sm px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  orientation === 'landscape'
                    ? 'bg-ink text-white shadow-sm'
                    : 'text-muted hover:text-ink'
                }`}
              >
                แนวนอน (A4)
              </button>
            </div>
          </div>
        </div>
      </Card>

      <article
        aria-label="ใบสรุปรายการเบิกสำรองจ่าย"
        className="reimb-print-sheet mx-auto text-slate-900 print:max-w-none"
      >
        <div
          data-a4-page={1}
          className={[
            'space-y-2.5 text-slate-900',
            orientation === 'landscape'
              ? 'reimb-print-page-landscape'
              : 'reimb-print-page-portrait',
          ].join(' ')}
        >
          <header className="reimb-print-keep-with-next flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b-2 border-slate-900 pb-1">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <h2 className="text-[16px] font-bold leading-tight text-slate-900">
                ใบสรุปรายการเบิกสำรองจ่าย
              </h2>
              <span className="text-[14px] text-slate-700">
                ({payerLabel} · {statusLabel}
                {periodLabel ? ` · ${periodLabel}` : ''})
              </span>
            </div>
            <div className="text-right text-[14px] leading-tight text-slate-900">
              <span className="font-semibold">รวม {filteredRows.length} รายการ: </span>
              <span className="font-bold tabular-nums">{formatMoney(totals.grandTotal)}</span>
              <span> บาท</span>
            </div>
          </header>

          {filteredGroups.length > 1 ? (
            <section className="space-y-1">
              <h3 className="reimb-print-keep-with-next text-[14px] font-bold leading-tight text-slate-900">
                สรุปยอดแยกตามผู้สำรองจ่าย ({filteredGroups.length} คน)
              </h3>
              <div className="overflow-x-auto print:overflow-visible">
                <table className="min-w-full border-collapse border border-slate-500 text-left text-[14px]">
                  <thead className="bg-slate-100 font-semibold text-slate-900">
                    <tr>
                      <th className="w-8 border border-slate-500 px-1.5 py-0.5 text-center">#</th>
                      <th className="border border-slate-500 px-2 py-0.5">ผู้สำรองจ่าย</th>
                      <th className="whitespace-nowrap border border-slate-500 px-2 py-0.5 text-right">
                        รายการ
                      </th>
                      <th className="whitespace-nowrap border border-slate-500 px-2 py-0.5 text-right">
                        ค้างจ่ายคืน
                      </th>
                      <th className="whitespace-nowrap border border-slate-500 px-2 py-0.5 text-right">
                        จ่ายคืนแล้ว
                      </th>
                      <th className="whitespace-nowrap border border-slate-500 px-2 py-0.5 text-right">
                        ยอดรวม (บาท)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredGroups.map((group, idx) => (
                      <tr key={group.key}>
                        <td className="border border-slate-400 px-1.5 py-0.5 text-center tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="border border-slate-400 px-2 py-0.5 font-medium">
                          {group.name}
                        </td>
                        <td className="border border-slate-400 px-2 py-0.5 text-right tabular-nums">
                          {group.rows.length}
                        </td>
                        <td className="border border-slate-400 px-2 py-0.5 text-right tabular-nums">
                          {formatMoney(group.unpaidTotal)}
                        </td>
                        <td className="border border-slate-400 px-2 py-0.5 text-right tabular-nums">
                          {formatMoney(group.repaidTotal)}
                        </td>
                        <td className="border border-slate-400 px-2 py-0.5 text-right font-semibold tabular-nums">
                          {formatMoney(group.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 font-bold text-slate-900">
                      <td className="border border-slate-500 px-2 py-0.5" colSpan={2}>
                        รวมทั้งสิ้น
                      </td>
                      <td className="border border-slate-500 px-2 py-0.5 text-right tabular-nums">
                        {filteredRows.length}
                      </td>
                      <td className="border border-slate-500 px-2 py-0.5 text-right tabular-nums">
                        {formatMoney(totals.unpaidTotal)}
                      </td>
                      <td className="border border-slate-500 px-2 py-0.5 text-right tabular-nums">
                        {formatMoney(totals.repaidTotal)}
                      </td>
                      <td className="border border-slate-500 px-2 py-0.5 text-right tabular-nums">
                        {formatMoney(totals.grandTotal)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          ) : null}

          {filteredGroups.length === 0 ? (
            <div className="rounded border border-slate-300 bg-slate-50 px-4 py-4 text-center text-[14px] text-slate-600">
              ไม่มีรายการสำรองจ่ายตามเงื่อนไขที่เลือก
            </div>
          ) : (
            filteredGroups.map((group) => (
              <section key={group.key} className="space-y-1">
                <div className="reimb-print-keep-with-next flex flex-wrap items-baseline justify-between gap-2 pt-0.5">
                  <h3 className="text-[14px] font-bold leading-tight text-slate-900">
                    ผู้สำรองจ่าย: {group.name} ({group.rows.length} รายการ)
                  </h3>
                  <p className="text-[14px] font-semibold leading-tight tabular-nums text-slate-900">
                    รวม {formatMoney(group.total)} บาท
                  </p>
                </div>
                <div className="overflow-x-auto print:overflow-visible">
                  <table className="min-w-full border-collapse border border-slate-500 text-left text-[14px]">
                    <thead className="bg-slate-100 font-semibold text-slate-900">
                      <tr>
                        <th className="w-8 border border-slate-500 px-1.5 py-0.5 text-center">
                          #
                        </th>
                        <th className="w-24 whitespace-nowrap border border-slate-500 px-2 py-0.5">
                          วันที่
                        </th>
                        <th className="border border-slate-500 px-2 py-0.5">รายการ</th>
                        <th className="whitespace-nowrap border border-slate-500 px-2 py-0.5">
                          หมวดหมู่
                        </th>
                        <th className="w-14 whitespace-nowrap border border-slate-500 px-1.5 py-0.5 text-right">
                          จำนวน
                        </th>
                        <th className="w-24 whitespace-nowrap border border-slate-500 px-2 py-0.5 text-right">
                          จำนวนเงิน (บาท)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.rows.map((row, idx) => (
                        <tr key={row.id}>
                          <td className="border border-slate-400 px-1.5 py-0.5 text-center tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="whitespace-nowrap border border-slate-400 px-2 py-0.5 tabular-nums">
                            {formatThaiShortDate(row.date)}
                          </td>
                          <td className="border border-slate-400 px-2 py-0.5 font-medium">
                            {row.description}
                          </td>
                          <td className="whitespace-nowrap border border-slate-400 px-2 py-0.5 text-slate-800">
                            {resolveCategoryName(row)}
                          </td>
                          <td className="whitespace-nowrap border border-slate-400 px-1.5 py-0.5 text-right tabular-nums">
                            {formatMoney(row.quantity)}
                          </td>
                          <td className="whitespace-nowrap border border-slate-400 px-2 py-0.5 text-right font-medium tabular-nums">
                            {formatMoney(row.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100 font-bold text-slate-900">
                        <td className="border border-slate-500 px-2 py-0.5" colSpan={5}>
                          รวมของ {group.name} ({group.rows.length} รายการ)
                        </td>
                        <td className="whitespace-nowrap border border-slate-500 px-2 py-0.5 text-right tabular-nums">
                          {formatMoney(group.total)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </section>
            ))
          )}
        </div>
      </article>
    </div>
  );
}
