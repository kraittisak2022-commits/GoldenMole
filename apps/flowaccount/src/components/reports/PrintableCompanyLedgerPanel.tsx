import { useMemo, useState } from 'react';
import { ArrowLeft, Printer, Search } from 'lucide-react';
import { sortCategories } from '../../data/categories';
import {
  COMPANY_CASH_ORIGIN_LABEL,
  type CompanyLedgerTimeline,
} from '../../lib/companyLedger';
import {
  formatMonthLabel,
  formatThaiShortDate,
  shiftMonth,
} from '../../lib/ledgerMonth';
import {
  formatLedgerEntryDescription,
  type LedgerPayerResolveContext,
} from '../../lib/ledgerPayer';
import type { FaCategory } from '../../types';
import { formatMoney, LEDGER_PAID_BY_LABEL } from '../../types';
import Button from '../ui/Button';
import Card from '../ui/Card';
import Input from '../ui/Input';
import Select from '../ui/Select';

export type CompanyLedgerPrintOrientation = 'portrait' | 'landscape';
export type CompanyLedgerPrintTypeFilter = 'all' | 'income' | 'expense';

interface PrintableCompanyLedgerPanelProps {
  timeline: CompanyLedgerTimeline;
  initialMonthKey: string;
  initialTypeFilter?: CompanyLedgerPrintTypeFilter;
  initialCategoryFilter?: string;
  initialSearchQuery?: string;
  categories: FaCategory[];
  payerContext: LedgerPayerResolveContext;
  printedBy?: string;
  onSelectMonth?: (monthKey: string) => void;
  onClose: () => void;
}

function formatPrintedAtTimestamp(now = new Date()): string {
  const day = String(now.getDate()).padStart(2, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const buddhistYear = now.getFullYear() + 543;
  const hours = String(now.getHours()).padStart(2, '0');
  const mins = String(now.getMinutes()).padStart(2, '0');
  return `${day}/${month}/${buddhistYear} ${hours}:${mins}`;
}

export default function PrintableCompanyLedgerPanel({
  timeline,
  initialMonthKey,
  initialTypeFilter = 'all',
  initialCategoryFilter = '',
  initialSearchQuery = '',
  categories,
  payerContext,
  printedBy,
  onSelectMonth,
  onClose,
}: PrintableCompanyLedgerPanelProps) {
  const [selectedMonth, setSelectedMonth] = useState(initialMonthKey);
  const [typeFilter, setTypeFilter] =
    useState<CompanyLedgerPrintTypeFilter>(initialTypeFilter);
  const [categoryFilter, setCategoryFilter] = useState(initialCategoryFilter);
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [orientation, setOrientation] =
    useState<CompanyLedgerPrintOrientation>('portrait');

  const printedAtLabel = useMemo(() => formatPrintedAtTimestamp(), []);

  const catMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const monthOptionsDesc = useMemo(
    () => timeline.months.map((m) => m.monthKey).slice().reverse(),
    [timeline.months],
  );

  const activeMonth = useMemo(() => {
    const found = timeline.byMonth.get(selectedMonth);
    if (found) return found;
    return (
      timeline.months[timeline.months.length - 1] || {
        monthKey: selectedMonth,
        openingBalance: 0,
        openingSource: 'initial' as const,
        autoCarriedOpening: 0,
        income: 0,
        expense: 0,
        monthlyNet: 0,
        availableFunds: 0,
        closingBalance: 0,
        entryCount: 0,
        incomeCount: 0,
        expenseCount: 0,
        excludedAdvanceCount: 0,
        excludedAdvanceAmount: 0,
        closing: null,
        isClosed: false,
        snapshotDrift: 0,
        cashVariance: null,
        rows: [],
      }
    );
  }, [timeline, selectedMonth]);

  const monthLabel = useMemo(
    () => formatMonthLabel(activeMonth.monthKey),
    [activeMonth.monthKey],
  );
  const nextMonthLabel = useMemo(
    () => formatMonthLabel(shiftMonth(activeMonth.monthKey, 1)),
    [activeMonth.monthKey],
  );

  const filterCategoryOptions = useMemo(() => {
    const usedIds = new Set(activeMonth.rows.map((r) => r.entry.categoryId));
    return sortCategories(categories.filter((c) => usedIds.has(c.id)));
  }, [activeMonth.rows, categories]);

  const isFiltered =
    typeFilter !== 'all' || categoryFilter !== '' || searchQuery.trim() !== '';

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeMonth.rows.filter((row) => {
      if (typeFilter !== 'all' && row.entry.entryType !== typeFilter) return false;
      if (categoryFilter && row.entry.categoryId !== categoryFilter) return false;
      if (q) {
        const desc = formatLedgerEntryDescription(row.entry, payerContext).toLowerCase();
        const catName = (catMap.get(row.entry.categoryId)?.name || '').toLowerCase();
        if (!desc.includes(q) && !catName.includes(q)) return false;
      }
      return true;
    });
  }, [activeMonth.rows, typeFilter, categoryFilter, searchQuery, payerContext, catMap]);

  const filteredTotals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const r of filteredRows) {
      if (r.entry.entryType === 'income') income += r.entry.amount;
      else expense += r.entry.amount;
    }
    return {
      income: Math.round(income * 100) / 100,
      expense: Math.round(expense * 100) / 100,
      net: Math.round((income - expense) * 100) / 100,
    };
  }, [filteredRows]);

  const handleMonthChange = (nextMonth: string) => {
    setSelectedMonth(nextMonth);
    setCategoryFilter('');
    onSelectMonth?.(nextMonth);
  };

  const activeFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (typeFilter === 'income') parts.push('เฉพาะรายรับ');
    else if (typeFilter === 'expense') parts.push('เฉพาะรายจ่าย');
    if (categoryFilter) {
      const cName = catMap.get(categoryFilter)?.name;
      if (cName) parts.push(`หมวด: ${cName}`);
    }
    if (searchQuery.trim()) {
      parts.push(`คำค้น: "${searchQuery.trim()}"`);
    }
    return parts.join(' · ');
  }, [typeFilter, categoryFilter, searchQuery, catMap]);

  return (
    <div className="space-y-4 print:space-y-0">
      <style data-company-ledger-print-page-size={orientation}>
        {`
          .cl-print-sheet {
            font-size: 13px;
            line-height: 1.28;
          }
          .cl-print-sheet table,
          .cl-print-sheet th,
          .cl-print-sheet td {
            font-size: 12.5px;
            line-height: 1.24;
          }
          @media screen {
            .cl-print-page-portrait {
              width: 100%;
              max-width: 210mm;
              margin: 0 auto;
              padding: 9mm 10mm;
              background: #ffffff;
              border: 1px solid #cbd5e1;
              box-shadow: 0 4px 16px rgba(15, 23, 42, 0.08);
            }
            .cl-print-page-landscape {
              width: 100%;
              max-width: 297mm;
              margin: 0 auto;
              padding: 9mm 10mm;
              background: #ffffff;
              border: 1px solid #cbd5e1;
              box-shadow: 0 4px 16px rgba(15, 23, 42, 0.08);
            }
          }
          @media print {
            @page { size: A4 ${orientation}; margin: 7mm 8mm; }
            .cl-print-sheet,
            .cl-print-page-portrait,
            .cl-print-page-landscape {
              width: 100% !important;
              max-width: none !important;
              margin: 0 !important;
              padding: 0 !important;
              border: 0 !important;
              box-shadow: none !important;
              font-size: 12px !important;
              line-height: 1.22 !important;
            }
            .cl-print-sheet th,
            .cl-print-sheet td {
              font-size: 11.5px !important;
              line-height: 1.2 !important;
              padding: 2.5px 5px !important;
            }
            .cl-print-sheet thead {
              display: table-header-group;
            }
            .cl-print-sheet tfoot {
              display: table-row-group;
            }
            .cl-print-sheet tr,
            .cl-print-avoid-break {
              break-inside: avoid;
              page-break-inside: avoid;
            }
            .cl-print-keep-with-next {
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
              พิมพ์ใบสรุปรายรับ-รายจ่ายประจำเดือน (A4)
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              เลือกงวดเดือน ตัวกรองรายการ และแนวกระดาษก่อนกดสั่งพิมพ์หรือบันทึกเป็น PDF
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              <ArrowLeft size={15} aria-hidden />
              <span>กลับหน้ารายรับ-รายจ่าย</span>
            </Button>
            <Button type="button" onClick={() => window.print()}>
              <Printer size={15} aria-hidden />
              <span>สั่งพิมพ์ / บันทึก PDF</span>
            </Button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <label
              htmlFor="cl-print-month"
              className="block text-xs font-medium text-muted"
            >
              งวดเดือน
            </label>
            <Select
              id="cl-print-month"
              aria-label="เลือกเดือนที่ต้องการพิมพ์"
              value={activeMonth.monthKey}
              onChange={(e) => handleMonthChange(e.target.value)}
            >
              {monthOptionsDesc.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m)}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-medium text-muted">ประเภทรายการ</p>
            <div
              role="group"
              aria-label="กรองประเภทรายการสำหรับพิมพ์"
              className="inline-flex w-full flex-wrap rounded-DEFAULT border border-border bg-slate-50 p-1"
            >
              {(
                [
                  { id: 'all', label: `ทั้งหมด (${activeMonth.entryCount})` },
                  { id: 'income', label: `รายรับ (${activeMonth.incomeCount})` },
                  { id: 'expense', label: `รายจ่าย (${activeMonth.expenseCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={typeFilter === tab.id}
                  onClick={() => setTypeFilter(tab.id)}
                  className={`flex-1 cursor-pointer rounded-sm px-2 py-1.5 text-xs font-medium transition-colors ${
                    typeFilter === tab.id
                      ? 'bg-ink text-white shadow-sm'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="cl-print-category"
              className="block text-xs font-medium text-muted"
            >
              หมวดหมู่ / ค้นหา
            </label>
            <div className="flex gap-1.5">
              <Select
                id="cl-print-category"
                aria-label="กรองหมวดหมู่สำหรับพิมพ์"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="min-w-0 flex-1"
              >
                <option value="">ทุกหมวดหมู่</option>
                {filterCategoryOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
              <div className="relative w-32 shrink-0">
                <Search
                  size={13}
                  aria-hidden
                  className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-muted"
                />
                <Input
                  aria-label="ค้นหารายการสำหรับพิมพ์"
                  placeholder="ค้นหา..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-6 pr-2 text-xs"
                />
              </div>
            </div>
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
        aria-label="ใบสรุปรายรับ-รายจ่ายประจำเดือน"
        className="cl-print-sheet mx-auto text-slate-900 print:max-w-none"
      >
        <div
          data-a4-page={1}
          className={[
            'space-y-3 text-slate-900',
            orientation === 'landscape'
              ? 'cl-print-page-landscape'
              : 'cl-print-page-portrait',
          ].join(' ')}
        >
          <header className="cl-print-keep-with-next flex flex-wrap items-start justify-between gap-x-4 gap-y-1 border-b-2 border-slate-900 pb-2">
            <div>
              <h2 className="text-[17px] font-bold leading-tight text-slate-900">
                สมุดรายรับ-รายจ่ายประจำเดือน · {monthLabel}
              </h2>
              <p className="mt-0.5 text-[12px] text-slate-700">
                สถานะรอบบัญชี:{' '}
                <span className="font-semibold text-slate-900">
                  {activeMonth.isClosed
                    ? `ตัดรอบสิ้นเดือนแล้ว${activeMonth.closing?.closedBy ? ` (โดย ${activeMonth.closing.closedBy})` : ''}`
                    : 'กำลังบันทึก (ยังไม่ตัดรอบสิ้นเดือน)'}
                </span>
                {activeFilterSummary ? ` · ตัวกรอง: ${activeFilterSummary}` : ''}
              </p>
            </div>

            <div className="text-right text-[11.5px] leading-snug text-slate-700">
              <p>พิมพ์เมื่อ: {printedAtLabel}</p>
              {printedBy ? <p>ผู้จัดพิมพ์: {printedBy}</p> : null}
            </div>
          </header>

          <div className="overflow-x-auto print:overflow-visible">
            <table className="min-w-full border-collapse border border-slate-500 text-left">
              <thead className="bg-slate-100 font-semibold text-slate-900">
                <tr>
                  <th className="w-8 border border-slate-500 px-1.5 py-1 text-center">#</th>
                  <th className="w-20 whitespace-nowrap border border-slate-500 px-2 py-1">
                    วันที่
                  </th>
                  <th className="border border-slate-500 px-2 py-1">รายการ</th>
                  <th className="whitespace-nowrap border border-slate-500 px-2 py-1">
                    หมวดหมู่
                  </th>
                  <th className="w-28 whitespace-nowrap border border-slate-500 px-2 py-1 text-right">
                    รายรับ (+)
                  </th>
                  <th className="w-28 whitespace-nowrap border border-slate-500 px-2 py-1 text-right">
                    รายจ่าย (−)
                  </th>
                </tr>
              </thead>

              <tbody>
                {filteredRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="border border-slate-400 px-4 py-5 text-center text-slate-600"
                    >
                      {isFiltered
                        ? 'ไม่พบรายการที่ตรงกับตัวกรองในเดือนนี้'
                        : `ยังไม่มีรายการเงินเข้า-ออกในเดือน${monthLabel}`}
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row, idx) => {
                    const { entry, origin, payerName } = row;
                    const displayDesc = formatLedgerEntryDescription(entry, payerContext);
                    const catName = catMap.get(entry.categoryId)?.name || entry.categoryId;
                    const originText =
                      COMPANY_CASH_ORIGIN_LABEL[origin] +
                      (origin === 'reimbursement_repaid' && payerName
                        ? ` · ${payerName}`
                        : '') +
                      (entry.paidBy ? ` · ฝ่าย ${LEDGER_PAID_BY_LABEL[entry.paidBy]}` : '');

                    return (
                      <tr key={entry.id}>
                        <td className="border border-slate-400 px-1.5 py-1 text-center tabular-nums text-slate-600">
                          {idx + 1}
                        </td>
                        <td className="whitespace-nowrap border border-slate-400 px-2 py-1 tabular-nums">
                          {formatThaiShortDate(entry.date)}
                        </td>
                        <td className="border border-slate-400 px-2 py-1">
                          <span className="font-medium text-slate-900">{displayDesc}</span>
                          <span className="ml-1.5 text-[11px] text-slate-600">
                            ({originText})
                          </span>
                        </td>
                        <td className="whitespace-nowrap border border-slate-400 px-2 py-1 text-slate-800">
                          {catName}
                        </td>
                        <td className="whitespace-nowrap border border-slate-400 px-2 py-1 text-right font-medium tabular-nums text-emerald-800">
                          {entry.entryType === 'income' ? formatMoney(entry.amount) : '—'}
                        </td>
                        <td className="whitespace-nowrap border border-slate-400 px-2 py-1 text-right font-medium tabular-nums text-rose-800">
                          {entry.entryType === 'expense' ? formatMoney(entry.amount) : '—'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>

              <tfoot>
                {isFiltered ? (
                  <>
                    <tr className="bg-slate-100 font-semibold text-slate-900">
                      <td className="border border-slate-500 px-2 py-1.5" colSpan={4}>
                        รวมตามตัวกรอง ({filteredRows.length} รายการ)
                      </td>
                      <td className="whitespace-nowrap border border-slate-500 px-2 py-1.5 text-right tabular-nums text-emerald-800">
                        {formatMoney(filteredTotals.income)}
                      </td>
                      <td className="whitespace-nowrap border border-slate-500 px-2 py-1.5 text-right tabular-nums text-rose-800">
                        {formatMoney(filteredTotals.expense)}
                      </td>
                    </tr>
                    <tr className="border-t-2 border-slate-700 bg-slate-200/75 font-bold text-slate-950">
                      <td className="border border-slate-500 px-2 py-1.5" colSpan={4}>
                        ยอดสุทธิตามตัวกรอง
                      </td>
                      <td
                        colSpan={2}
                        className={`whitespace-nowrap border border-slate-500 px-2 py-1.5 text-right text-[13.5px] tabular-nums print:text-[12.5px] ${
                          filteredTotals.net < 0 ? 'text-rose-800' : 'text-slate-950'
                        }`}
                      >
                        {formatMoney(filteredTotals.net)} บาท
                      </td>
                    </tr>
                  </>
                ) : (
                  <>
                    <tr className="bg-slate-100 font-semibold text-slate-900">
                      <td className="border border-slate-500 px-2 py-1.5" colSpan={4}>
                        รวมรายการเดือน{monthLabel} ({activeMonth.entryCount} รายการ)
                      </td>
                      <td className="whitespace-nowrap border border-slate-500 px-2 py-1.5 text-right tabular-nums text-emerald-800">
                        {formatMoney(activeMonth.income)}
                      </td>
                      <td className="whitespace-nowrap border border-slate-500 px-2 py-1.5 text-right tabular-nums text-rose-800">
                        {formatMoney(activeMonth.expense)}
                      </td>
                    </tr>
                    <tr className="border-t-2 border-slate-700 bg-slate-200/75 font-bold text-slate-950">
                      <td className="border border-slate-500 px-2 py-1.5" colSpan={4}>
                        ยอดคงเหลือสิ้นเดือน{monthLabel} · ยกไปเดือน{nextMonthLabel}
                      </td>
                      <td
                        colSpan={2}
                        className={`whitespace-nowrap border border-slate-500 px-2 py-1.5 text-right text-[13.5px] tabular-nums print:text-[12.5px] ${
                          activeMonth.closingBalance < 0 ? 'text-rose-800' : 'text-slate-950'
                        }`}
                      >
                        {formatMoney(activeMonth.closingBalance)} บาท
                      </td>
                    </tr>
                  </>
                )}
              </tfoot>
            </table>
          </div>
        </div>
      </article>
    </div>
  );
}
