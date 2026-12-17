import { bahtText } from '../../lib/bahtText';
import { formatMonthLabel, formatThaiShortDate } from '../../lib/ledgerMonth';
import type { MonthlyReportData, MonthlyTeamExpenseItem } from '../../lib/monthlyReport';
import { formatMoney, type LedgerPaidBy } from '../../types';
import { ReportHeaderBlock, ReportSignatureBlock } from './ReportHeaderBlock';

export type TeamReportFilter = 'all' | LedgerPaidBy;

interface Props {
  report: MonthlyReportData;
  teamFilter: TeamReportFilter;
  includeUnassigned: boolean;
  printedAtLabel: string;
  printedBy?: string;
  pageBreakBefore?: boolean;
  orientation?: 'portrait' | 'landscape';
}

function SingleTeamItemsTable({
  heading,
  items,
  totalAmount,
  emptyText,
}: {
  heading: string;
  items: MonthlyTeamExpenseItem[];
  totalAmount: number;
  emptyText: string;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-xs font-semibold text-ink">
          {heading} ({items.length} รายการ)
        </h4>
        <p className="text-xs font-semibold tabular-nums text-ink">
          รวม {formatMoney(totalAmount)} บาท
        </p>
      </div>
      {items.length === 0 ? (
        <p className="rounded-md border border-border bg-slate-50 px-3 py-2.5 text-xs text-muted">
          {emptyText}
        </p>
      ) : (
        <div className="overflow-x-auto print:overflow-visible">
          <table className="min-w-full border border-border text-left text-xs">
            <thead className="border-b border-border bg-slate-50 font-semibold text-muted">
              <tr>
                <th className="w-10 px-2 py-1.5 text-center">#</th>
                <th className="px-2 py-1.5">วันที่</th>
                <th className="px-2 py-1.5">รายการ</th>
                <th className="px-2 py-1.5">หมวดหมู่</th>
                <th className="px-2 py-1.5 text-right">จำนวน</th>
                <th className="px-2 py-1.5 text-right">จำนวนเงิน (บาท)</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, idx) => (
                <tr key={item.id} className="border-b border-border">
                  <td className="px-2 py-1.5 text-center tabular-nums text-muted">{idx + 1}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">
                    {formatThaiShortDate(item.date)}
                  </td>
                  <td className="px-2 py-1.5 font-medium">{item.description}</td>
                  <td className="px-2 py-1.5 text-muted">{item.categoryName}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {formatMoney(item.quantity)}
                  </td>
                  <td className="px-2 py-1.5 text-right font-medium tabular-nums">
                    {formatMoney(item.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 font-semibold text-ink">
                <td className="px-2 py-2" colSpan={5}>
                  รวมทั้งสิ้น ({items.length} รายการ)
                </td>
                <td className="px-2 py-2 text-right tabular-nums">{formatMoney(totalAmount)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}

export default function TeamExpensesReportSheet({
  report,
  teamFilter,
  includeUnassigned,
  printedAtLabel,
  printedBy,
  pageBreakBefore = false,
  orientation = 'portrait',
}: Props) {
  const { monthKey, overview, teamReport } = report;
  const { totals, byCategory, abCategoryGroups, itemsA, itemsB, itemsAB, itemsUnset } = teamReport;
  const monthLabel = formatMonthLabel(monthKey);

  const showSectionA = teamFilter === 'all' || teamFilter === 'A';
  const showSectionB = teamFilter === 'all' || teamFilter === 'B';
  const showSectionAB = teamFilter === 'all' || teamFilter === 'AB' || teamFilter === 'A' || teamFilter === 'B';

  return (
    <article
      aria-label="รายงานรายจ่ายแยกตามทีม A B และ A และ B"
      className={[
        'report-sheet mx-auto rounded-lg border border-border bg-white p-6 text-ink shadow-sm sm:p-8 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none',
        orientation === 'landscape' ? 'w-full max-w-none' : 'max-w-[980px]',
        pageBreakBefore ? 'report-page-break' : '',
      ].join(' ')}
    >
      <ReportHeaderBlock
        docCode="FA-REP-02"
        title="รายงานรายจ่ายแยกตามทีม (ทีม A · ทีม B · ทีม A และ B)"
        subtitle="สรุปยอดรายจ่ายประจำเดือนแยกตามผู้รับผิดชอบ พร้อมคำนวณแบ่งครึ่งรายการร่วม (A และ B ฝ่ายละ 50%)"
        periodLabel={`1 – ${overview.daysCount} ${monthLabel}`}
        printedAtLabel={printedAtLabel}
        printedBy={printedBy}
      />

      {/* Section 1: Team Settlement Summary */}
      <section className="mt-4 space-y-3 print:mt-3.5">
        <h3 className="text-sm font-bold uppercase tracking-wide text-ink">
          1. ตารางสรุปยอดรายจ่ายและภาระรับผิดชอบสุทธิแยกตามทีม
        </h3>

        <div className="print-avoid-break grid gap-3 sm:grid-cols-3">
          <div className="rounded-md border border-border bg-slate-50 p-3">
            <p className="text-xs font-medium text-muted">ยอดสุทธิ ทีม A (A + 50% ของ A และ B)</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-ink">
              {formatMoney(totals.shareA)} <span className="text-xs font-normal text-muted">บาท</span>
            </p>
            <p className="mt-1 text-xs text-muted">
              จ่ายเฉพาะทีม A {formatMoney(totals.A)} + หารครึ่งร่วม {formatMoney(totals.halfAB)}
            </p>
          </div>
          <div className="rounded-md border border-border bg-slate-50 p-3">
            <p className="text-xs font-medium text-muted">ยอดสุทธิ ทีม B (B + 50% ของ A และ B)</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-ink">
              {formatMoney(totals.shareB)} <span className="text-xs font-normal text-muted">บาท</span>
            </p>
            <p className="mt-1 text-xs text-muted">
              จ่ายเฉพาะทีม B {formatMoney(totals.B)} + หารครึ่งร่วม {formatMoney(totals.halfAB)}
            </p>
          </div>
          <div className="rounded-md border border-border bg-sky-50/60 p-3">
            <p className="text-xs font-medium text-muted">รายจ่ายร่วม ทีม A และ B (ก่อนหารครึ่ง)</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-ink">
              {formatMoney(totals.AB)} <span className="text-xs font-normal text-muted">บาท</span>
            </p>
            <p className="mt-1 text-xs text-muted">
              {totals.countAB} รายการ · แบ่งทีมละ {formatMoney(totals.halfAB)} บาท
            </p>
          </div>
        </div>

        <div className="overflow-x-auto print:overflow-visible">
          <table className="min-w-full border border-border text-left text-xs sm:text-sm">
            <thead className="border-b border-border bg-slate-100 text-xs font-semibold text-ink">
              <tr>
                <th className="px-3 py-2">กลุ่ม / ทีมที่รับผิดชอบ</th>
                <th className="px-3 py-2 text-right">จำนวนรายการ</th>
                <th className="px-3 py-2 text-right">ยอดจ่ายตามกลุ่ม</th>
                <th className="px-3 py-2 text-right">ส่วนแบ่งจาก A และ B (50%)</th>
                <th className="px-3 py-2 text-right">ภาระรับผิดชอบสุทธิ (บาท)</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-border">
                <td className="px-3 py-2 font-medium">ทีม A</td>
                <td className="px-3 py-2 text-right tabular-nums">{totals.countA}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatMoney(totals.A)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-muted">
                  +{formatMoney(totals.halfAB)}
                </td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums">
                  {formatMoney(totals.shareA)}
                </td>
              </tr>
              <tr className="border-b border-border">
                <td className="px-3 py-2 font-medium">ทีม B</td>
                <td className="px-3 py-2 text-right tabular-nums">{totals.countB}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatMoney(totals.B)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-muted">
                  +{formatMoney(totals.halfAB)}
                </td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums">
                  {formatMoney(totals.shareB)}
                </td>
              </tr>
              <tr className="border-b border-border bg-slate-50/60">
                <td className="px-3 py-2 font-medium">
                  ทีม A และ B (จ่ายร่วมกัน — กระจายเข้าทีม A และ B ข้างต้นฝ่ายละครึ่ง)
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{totals.countAB}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatMoney(totals.AB)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-muted">
                  −{formatMoney(totals.AB)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-muted">—</td>
              </tr>
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-900 bg-sky-50/70 font-bold text-ink">
                <td className="px-3 py-2.5">
                  รวมรายจ่ายที่ระบุทีมทั้งสิ้น ({bahtText(totals.assignedTotal)})
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">{totals.assignedCount}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  {formatMoney(totals.assignedTotal)}
                </td>
                <td className="px-3 py-2.5 text-right">—</td>
                <td className="px-3 py-2.5 text-right text-base tabular-nums">
                  {formatMoney(totals.assignedTotal)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <p className="text-xs text-muted">
          กระทบยอดสมุดบัญชีประจำเดือน: รายจ่ายที่ระบุทีมรวม {formatMoney(totals.assignedTotal)} บาท +
          รายจ่ายส่วนกลาง/ไม่ระบุทีม ({totals.countUnset} รายการ) {formatMoney(totals.unset)} บาท =
          รวมรายจ่ายในสมุดบัญชีทั้งสิ้น{' '}
          <strong className="font-semibold text-ink">
            {formatMoney(totals.ledgerExpenseTotal)} บาท
          </strong>
        </p>
      </section>

      {/* Section 2: Category x Team Matrix */}
      <section className="mt-8 space-y-3">
        <h3 className="text-sm font-bold text-ink">
          2. สรุปรายจ่ายแยกตามหมวดหมู่ของแต่ละทีม
        </h3>
        {byCategory.length === 0 ? (
          <p className="rounded-md border border-border bg-slate-50 px-3 py-3 text-xs text-muted">
            ยังไม่มีรายจ่ายที่ระบุทีม A, B หรือ A และ B ในเดือนนี้
          </p>
        ) : (
          <div className="overflow-x-auto print:overflow-visible">
            <table className="min-w-full border border-border text-left text-xs">
              <thead className="border-b border-border bg-slate-50 font-semibold text-muted">
                <tr>
                  <th className="w-10 px-2 py-1.5 text-center">#</th>
                  <th className="px-2 py-1.5">หมวดหมู่รายจ่าย</th>
                  <th className="px-2 py-1.5 text-right">รายการ</th>
                  <th className="px-2 py-1.5 text-right">ทีม A</th>
                  <th className="px-2 py-1.5 text-right">ทีม B</th>
                  <th className="px-2 py-1.5 text-right">ทีม A และ B</th>
                  <th className="px-2 py-1.5 text-right">รวมระบุทีม</th>
                  <th className="px-2 py-1.5 text-right">สุทธิทีม A</th>
                  <th className="px-2 py-1.5 text-right">สุทธิทีม B</th>
                </tr>
              </thead>
              <tbody>
                {byCategory.map((cat, idx) => (
                  <tr key={cat.categoryId} className="border-b border-border">
                    <td className="px-2 py-1.5 text-center tabular-nums text-muted">{idx + 1}</td>
                    <td className="px-2 py-1.5 font-medium">{cat.categoryName}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{cat.count}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">
                      {formatMoney(cat.amountA)}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums">
                      {formatMoney(cat.amountB)}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums">
                      {formatMoney(cat.amountAB)}
                    </td>
                    <td className="px-2 py-1.5 text-right font-medium tabular-nums">
                      {formatMoney(cat.totalAssigned)}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-muted">
                      {formatMoney(cat.shareA)}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-muted">
                      {formatMoney(cat.shareB)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-semibold text-ink">
                  <td className="px-2 py-2" colSpan={2}>
                    รวมทุกหมวดหมู่ที่ระบุทีม
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">{totals.assignedCount}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatMoney(totals.A)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatMoney(totals.B)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatMoney(totals.AB)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">
                    {formatMoney(totals.assignedTotal)}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">
                    {formatMoney(totals.shareA)}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">
                    {formatMoney(totals.shareB)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {/* Section 3: Detailed Chronological Line Items per Team */}
      <section className="mt-8 space-y-5">
        <div className="border-b border-slate-300 pb-1.5">
          <h3 className="text-sm font-bold text-ink">
            3. รายละเอียดรายการจ่ายแยกตามทีม (เรียงลำดับตามวันที่)
          </h3>
        </div>

        {showSectionA ? (
          <SingleTeamItemsTable
            heading="3.1 รายการรายจ่าย ทีม A (รับผิดชอบเต็มจำนวน 100%)"
            items={itemsA}
            totalAmount={totals.A}
            emptyText="ไม่มีรายการรายจ่ายเฉพาะของทีม A ในเดือนนี้"
          />
        ) : null}

        {showSectionB ? (
          <SingleTeamItemsTable
            heading="3.2 รายการรายจ่าย ทีม B (รับผิดชอบเต็มจำนวน 100%)"
            items={itemsB}
            totalAmount={totals.B}
            emptyText="ไม่มีรายการรายจ่ายเฉพาะของทีม B ในเดือนนี้"
          />
        ) : null}

        {showSectionAB ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h4 className="text-xs font-semibold text-ink">
                3.3 รายการรายจ่าย ทีม A และ B (จ่ายร่วมกัน แบ่งครึ่งฝ่ายละ 50% แยกตามหมวดหมู่) (
                {itemsAB.length} รายการ · {abCategoryGroups.length} หมวดหมู่)
              </h4>
              <p className="text-xs font-semibold tabular-nums text-ink">
                ยอดเต็ม {formatMoney(totals.AB)} บาท · แบ่งทีมละ {formatMoney(totals.halfAB)} บาท
              </p>
            </div>
            {itemsAB.length === 0 ? (
              <p className="rounded-md border border-border bg-slate-50 px-3 py-2.5 text-xs text-muted">
                ไม่มีรายการรายจ่ายร่วมของทีม A และ B ในเดือนนี้
              </p>
            ) : (
              <>
                <div className="space-y-4">
                  {abCategoryGroups.map((group, groupIdx) => (
                    <div key={group.categoryId} className="space-y-1.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-t-md border border-b-0 border-border bg-slate-100/80 px-3 py-1.5">
                        <h5 className="text-xs font-semibold text-ink">
                          3.3.{groupIdx + 1} หมวด: {group.categoryName}
                        </h5>
                        <p className="text-xs tabular-nums text-muted">
                          {group.count} รายการ · ยอดเต็ม{' '}
                          <span className="font-semibold text-ink">
                            {formatMoney(group.totalAmount)} บาท
                          </span>{' '}
                          · แบ่งทีมละ{' '}
                          <span className="font-semibold text-ink">
                            {formatMoney(group.halfShare)} บาท
                          </span>
                        </p>
                      </div>

                      <div className="overflow-x-auto print:overflow-visible">
                        <table className="min-w-full border border-border text-left text-xs">
                          <thead className="border-b border-border bg-slate-50 font-semibold text-muted">
                            <tr>
                              <th className="w-10 px-2 py-1.5 text-center">#</th>
                              <th className="w-28 px-2 py-1.5">วันที่</th>
                              <th className="px-2 py-1.5">รายการ</th>
                              <th className="w-20 px-2 py-1.5 text-right">จำนวน</th>
                              <th className="w-28 px-2 py-1.5 text-right">ยอดเต็ม (บาท)</th>
                              <th className="w-28 px-2 py-1.5 text-right">ส่วนแบ่งทีม A (50%)</th>
                              <th className="w-28 px-2 py-1.5 text-right">ส่วนแบ่งทีม B (50%)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {group.items.map((item, idx) => (
                              <tr key={item.id} className="border-b border-border">
                                <td className="px-2 py-1.5 text-center tabular-nums text-muted">
                                  {idx + 1}
                                </td>
                                <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">
                                  {formatThaiShortDate(item.date)}
                                </td>
                                <td className="px-2 py-1.5 font-medium">{item.description}</td>
                                <td className="px-2 py-1.5 text-right tabular-nums">
                                  {formatMoney(item.quantity)}
                                </td>
                                <td className="px-2 py-1.5 text-right font-medium tabular-nums">
                                  {formatMoney(item.amount)}
                                </td>
                                <td className="px-2 py-1.5 text-right tabular-nums text-muted">
                                  {formatMoney(item.shareA)}
                                </td>
                                <td className="px-2 py-1.5 text-right tabular-nums text-muted">
                                  {formatMoney(item.shareB)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className="bg-slate-50 font-semibold text-ink">
                              <td className="px-2 py-1.5" colSpan={4}>
                                รวมหมวด {group.categoryName} ({group.count} รายการ)
                              </td>
                              <td className="px-2 py-1.5 text-right tabular-nums">
                                {formatMoney(group.totalAmount)}
                              </td>
                              <td className="px-2 py-1.5 text-right tabular-nums">
                                {formatMoney(group.halfShare)}
                              </td>
                              <td className="px-2 py-1.5 text-right tabular-nums">
                                {formatMoney(group.halfShare)}
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="print-avoid-break overflow-x-auto print:overflow-visible">
                  <table className="min-w-full border border-slate-300 bg-slate-100 text-left text-xs font-bold text-ink">
                    <tbody>
                      <tr>
                        <td className="px-3 py-2">
                          รวมรายจ่ายร่วม ทีม A และ B ทุกหมวดหมู่ทั้งสิ้น ({itemsAB.length} รายการ ·{' '}
                          {abCategoryGroups.length} หมวดหมู่)
                        </td>
                        <td className="w-28 px-2 py-2 text-right tabular-nums">
                          {formatMoney(totals.AB)}
                        </td>
                        <td className="w-28 px-2 py-2 text-right tabular-nums">
                          {formatMoney(totals.halfAB)}
                        </td>
                        <td className="w-28 px-2 py-2 text-right tabular-nums">
                          {formatMoney(totals.halfAB)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        ) : null}

        {teamFilter === 'A' ? (
          <div className="print-avoid-break rounded-md border-2 border-slate-900 bg-sky-50/70 px-4 py-3 text-sm font-semibold text-ink">
            รวมยอดสุทธิที่ ทีม A ต้องรับผิดชอบทั้งสิ้น: {formatMoney(totals.shareA)} บาท (
            {bahtText(totals.shareA)})
          </div>
        ) : teamFilter === 'B' ? (
          <div className="print-avoid-break rounded-md border-2 border-slate-900 bg-sky-50/70 px-4 py-3 text-sm font-semibold text-ink">
            รวมยอดสุทธิที่ ทีม B ต้องรับผิดชอบทั้งสิ้น: {formatMoney(totals.shareB)} บาท (
            {bahtText(totals.shareB)})
          </div>
        ) : null}

        {includeUnassigned ? (
          <SingleTeamItemsTable
            heading="3.4 รายการรายจ่ายส่วนกลาง / ไม่ระบุทีม (สำหรับตรวจสอบกระทบยอดสมุดบัญชี)"
            items={itemsUnset}
            totalAmount={totals.unset}
            emptyText="ไม่มีรายการรายจ่ายที่ไม่ระบุทีมในเดือนนี้"
          />
        ) : null}
      </section>

      <ReportSignatureBlock
        leftRole="ผู้จัดทำรายงานบัญชี"
        middleRole="ผู้ตรวจสอบ / ผู้แทนทีม A"
        rightRole="ผู้ตรวจสอบ / ผู้แทนทีม B"
      />
    </article>
  );
}
