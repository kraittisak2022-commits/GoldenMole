import { bahtText } from '../../lib/bahtText';
import { formatMonthLabel, formatThaiShortDate } from '../../lib/ledgerMonth';
import type { MonthlyReportData } from '../../lib/monthlyReport';
import {
  EMPLOYEE_TYPE_LABEL,
  formatMoney,
  LEDGER_PAID_BY_LABEL,
  type LedgerSource,
} from '../../types';
import { ReportHeaderBlock } from './ReportHeaderBlock';

const SOURCE_LABEL: Record<LedgerSource, string> = {
  manual: 'บันทึกบัญชี',
  reimbursement: 'เบิกสำรองจ่าย',
  payroll: 'เงินเดือน',
  fleet: 'ต้นทุนรถ',
};

function pct(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`;
}

interface Props {
  report: MonthlyReportData;
  printedAtLabel: string;
  printedBy?: string;
  orientation?: 'portrait' | 'landscape';
}

export default function TotalExpensesReportSheet({
  report,
  printedAtLabel,
  printedBy,
  orientation = 'portrait',
}: Props) {
  const {
    monthKey,
    overview,
    payrollDetails,
    fleetDetails,
    fuelDetails,
    generalDetails,
  } = report;
  const monthLabel = formatMonthLabel(monthKey);

  const shareOfGrand = (amount: number) =>
    overview.grandTotal > 0 ? pct(amount / overview.grandTotal) : '0.0%';

  const round2 = (n: number) => Math.round(n * 100) / 100;
  const monthlyExcTotals = (() => {
    let rental = 0;
    let ownerAdvance = 0;
    let driver = 0;
    let otAmount = 0;
    for (const m of fleetDetails.monthlyExcavators) {
      rental += m.rentalTotal;
      ownerAdvance += m.ownerAdvanceTotal;
      driver += m.driverTotal;
      otAmount += m.driverOtAmount;
    }
    const totalDeduction = round2(ownerAdvance + fleetDetails.partsDeduction);
    const netRental = round2(rental - totalDeduction);
    const totalCost = round2(netRental + driver + otAmount);
    return {
      rental: round2(rental),
      totalDeduction,
      netRental,
      driver: round2(driver),
      otAmount: round2(otAmount),
      totalCost,
    };
  })();

  return (
    <article
      aria-label="รายงานรวมรายจ่ายทั้งหมดประจำเดือน"
      className={[
        'report-sheet mx-auto rounded-lg border border-border bg-white p-6 text-ink shadow-sm sm:p-8 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none',
        orientation === 'landscape' ? 'w-full max-w-none' : 'max-w-[980px]',
      ].join(' ')}
    >
      <ReportHeaderBlock
        docCode="FA-REP-01"
        title="รายงานรวมรายจ่ายทั้งหมดประจำเดือน"
        subtitle="สรุปและแจกแจงรายละเอียดต้นทุนดำเนินงานครบทุกหมวด (คำนวณแบบไม่นับซ้ำ สำหรับเก็บเข้าแฟ้มบัญชี)"
        periodLabel={`1 – ${overview.daysCount} ${monthLabel}`}
        printedAtLabel={printedAtLabel}
        printedBy={printedBy}
      />

      {/* Executive Summary */}
      <section className="mt-4 space-y-3 print:mt-3.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-bold uppercase tracking-wide text-ink">
            สรุปภาพรวมรายจ่ายดำเนินงานทั้งสิ้น 4 หมวดหลัก
          </h3>
          <p className="text-xs text-muted">จำนวนวันในเดือน {overview.daysCount} วัน</p>
        </div>

        <div className="overflow-x-auto print:overflow-visible">
          <table className="min-w-full border border-border text-left text-xs sm:text-sm">
            <thead className="border-b border-border bg-slate-100 text-xs font-semibold text-ink">
              <tr>
                <th className="w-12 px-3 py-2 text-center">หมวด</th>
                <th className="px-3 py-2">โครงสร้างรายจ่ายประจำเดือน</th>
                <th className="px-3 py-2">รายละเอียดสรุป</th>
                <th className="px-3 py-2 text-right">สัดส่วน</th>
                <th className="px-3 py-2 text-right">เฉลี่ย/วัน</th>
                <th className="px-3 py-2 text-right">จำนวนเงิน (บาท)</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-border">
                <td className="px-3 py-2 text-center tabular-nums">1</td>
                <td className="px-3 py-2 font-medium">ค่าแรงและเงินเดือนบุคลากร</td>
                <td className="px-3 py-2 text-xs text-muted">
                  บุคลากรรวม {overview.payroll.totalPeople} คน · วันทำงานรวม{' '}
                  {formatMoney(overview.payroll.totalDays)} วัน
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-muted">
                  {shareOfGrand(overview.payroll.totalEarnings)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-muted">
                  {formatMoney(overview.payroll.totalEarnings / overview.daysCount)}
                </td>
                <td className="px-3 py-2 text-right font-medium tabular-nums">
                  {formatMoney(overview.payroll.totalEarnings)}
                </td>
              </tr>
              <tr className="border-b border-border">
                <td className="px-3 py-2 text-center tabular-nums">2</td>
                <td className="px-3 py-2 font-medium">ต้นทุนรถแมคโครและรถดั๊ม</td>
                <td className="px-3 py-2 text-xs text-muted">
                  รถขุด {overview.fleet.excavator.machineCount} คัน (ค่าเช่า + ค่าคนขับ + OT) และรถบรรทุกเหมาวัน/รายเที่ยว
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-muted">
                  {shareOfGrand(overview.fleet.totalCost)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-muted">
                  {formatMoney(overview.fleet.totalCost / overview.daysCount)}
                </td>
                <td className="px-3 py-2 text-right font-medium tabular-nums">
                  {formatMoney(overview.fleet.totalCost)}
                </td>
              </tr>
              <tr className="border-b border-border">
                <td className="px-3 py-2 text-center tabular-nums">3</td>
                <td className="px-3 py-2 font-medium">
                  {overview.fuel.salesOutAmount > 0
                    ? 'ค่าน้ำมันเชื้อเพลิง (ยอดซื้อสุทธิ)'
                    : 'ค่าน้ำมันเชื้อเพลิง'}
                </td>
                <td className="px-3 py-2 text-xs text-muted">
                  {overview.fuel.salesOutAmount > 0
                    ? `ซื้อรวม ${formatMoney(overview.fuel.grossAmount)} − ขายออก ${formatMoney(overview.fuel.salesOutAmount)} บาท (${formatMoney(overview.fuel.netLiters)} ลิตรสุทธิ)`
                    : `${formatMoney(overview.fuel.totalLiters)} ลิตร · ${overview.fuel.count} รายการ`}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-muted">
                  {shareOfGrand(overview.fuel.netAmount)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-muted">
                  {formatMoney(overview.fuel.netAmount / overview.daysCount)}
                </td>
                <td className="px-3 py-2 text-right font-medium tabular-nums">
                  {formatMoney(overview.fuel.netAmount)}
                </td>
              </tr>
              <tr className="border-b border-border">
                <td className="px-3 py-2 text-center tabular-nums">4</td>
                <td className="px-3 py-2 font-medium">ค่าใช้จ่ายทั่วไปและหมวดอื่นๆ</td>
                <td className="px-3 py-2 text-xs text-muted">
                  {overview.general.count} รายการ · {overview.general.byCategory.length} หมวดหมู่
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-muted">
                  {shareOfGrand(overview.general.totalAmount)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-muted">
                  {formatMoney(overview.general.totalAmount / overview.daysCount)}
                </td>
                <td className="px-3 py-2 text-right font-medium tabular-nums">
                  {formatMoney(overview.general.totalAmount)}
                </td>
              </tr>
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-900 bg-sky-50/70 font-bold text-ink">
                <td className="px-3 py-3" colSpan={3}>
                  รวมรายจ่ายดำเนินงานทั้งสิ้นประจำเดือน ({bahtText(overview.grandTotal)})
                </td>
                <td className="px-3 py-3 text-right tabular-nums">100.0%</td>
                <td className="px-3 py-3 text-right tabular-nums">
                  {formatMoney(overview.grandTotal / overview.daysCount)}
                </td>
                <td className="px-3 py-3 text-right text-base tabular-nums">
                  {formatMoney(overview.grandTotal)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* Section 1: Payroll */}
      <section className="mt-8 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-300 pb-1.5">
          <h3 className="text-sm font-bold text-ink">
            หมวดที่ 1: รายละเอียดค่าแรงและเงินเดือนบุคลากร
          </h3>
          <p className="text-xs font-semibold tabular-nums text-ink">
            รวมหมวดที่ 1: {formatMoney(overview.payroll.totalEarnings)} บาท
          </p>
        </div>

        <div className="overflow-x-auto print:overflow-visible">
          <table className="min-w-full border border-border text-left text-xs">
            <thead className="border-b border-border bg-slate-50 font-semibold text-muted">
              <tr>
                <th className="px-2.5 py-2">กลุ่มบุคลากร</th>
                <th className="px-2.5 py-2">งวดการจ่าย</th>
                <th className="px-2.5 py-2 text-right">จำนวนคน</th>
                <th className="px-2.5 py-2 text-right">วันทำงาน</th>
                <th className="px-2.5 py-2 text-right">รวมเงินได้ (ต้นทุนจริง)</th>
                <th className="px-2.5 py-2 text-right">หักเบิกล่วงหน้า</th>
                <th className="px-2.5 py-2 text-right">ยอดจ่ายสุทธิ</th>
              </tr>
            </thead>
            <tbody>
              {[overview.payroll.dailyP1, overview.payroll.dailyP2, overview.payroll.monthly].map(
                (b) => (
                  <tr key={b.label} className="border-b border-border">
                    <td className="px-2.5 py-1.5 font-medium">{b.label}</td>
                    <td className="px-2.5 py-1.5 text-muted">{b.periodLabel}</td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums">{b.peopleCount}</td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums">
                      {b.workDays != null ? formatMoney(b.workDays) : '—'}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-medium tabular-nums">
                      {formatMoney(b.totalEarnings)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums text-muted">
                      {formatMoney(b.advances)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums">
                      {formatMoney(b.netPay)}
                    </td>
                  </tr>
                ),
              )}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 font-semibold text-ink">
                <td className="px-2.5 py-2" colSpan={2}>
                  รวมค่าแรงและเงินเดือนบุคลากรทั้งสิ้น
                </td>
                <td className="px-2.5 py-2 text-right tabular-nums">
                  {overview.payroll.totalPeople}
                </td>
                <td className="px-2.5 py-2 text-right tabular-nums">
                  {formatMoney(overview.payroll.totalDays)}
                </td>
                <td className="px-2.5 py-2 text-right tabular-nums">
                  {formatMoney(overview.payroll.totalEarnings)}
                </td>
                <td className="px-2.5 py-2 text-right tabular-nums">
                  {formatMoney(overview.payroll.totalAdvances)}
                </td>
                <td className="px-2.5 py-2 text-right tabular-nums">
                  {formatMoney(overview.payroll.totalNetPay)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {payrollDetails.monthlyStaff.length > 0 ? (
          <div className="space-y-1.5">
            <h4 className="text-xs font-semibold text-muted">
              1.1 รายชื่อพนักงานประจำรายเดือน ({payrollDetails.monthlyStaff.length} คน)
            </h4>
            <div className="overflow-x-auto print:overflow-visible">
              <table className="min-w-full border border-border text-left text-xs">
                <thead className="border-b border-border bg-slate-50 font-semibold text-muted">
                  <tr>
                    <th className="w-10 px-2 py-1.5 text-center">#</th>
                    <th className="px-2 py-1.5">ชื่อพนักงาน</th>
                    <th className="px-2 py-1.5">ตำแหน่ง</th>
                    <th className="px-2 py-1.5 text-right">เงินเดือน</th>
                    <th className="px-2 py-1.5 text-right">ค่าตำแหน่ง</th>
                    <th className="px-2 py-1.5 text-right">OT / อื่นๆ</th>
                    <th className="px-2 py-1.5 text-right">รวมเงินได้</th>
                    <th className="px-2 py-1.5 text-right">เบิกล่วงหน้า</th>
                    <th className="px-2 py-1.5 text-right">จ่ายสุทธิ</th>
                    <th className="px-2 py-1.5 text-center">ฝ่ายที่จ่าย</th>
                  </tr>
                </thead>
                <tbody>
                  {payrollDetails.monthlyStaff.map((emp, idx) => (
                    <tr key={emp.employeeId} className="border-b border-border">
                      <td className="px-2 py-1.5 text-center tabular-nums text-muted">{idx + 1}</td>
                      <td className="px-2 py-1.5 font-medium">{emp.name}</td>
                      <td className="px-2 py-1.5 text-muted">{emp.position}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        {formatMoney(emp.basePay)}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        {formatMoney(emp.positionAllowance)}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        {formatMoney(emp.otAmount + emp.otherIncome)}
                      </td>
                      <td className="px-2 py-1.5 text-right font-medium tabular-nums">
                        {formatMoney(emp.totalEarnings)}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-muted">
                        {formatMoney(emp.advances)}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        {formatMoney(emp.netPay)}
                      </td>
                      <td className="px-2 py-1.5 text-center text-muted">
                        {emp.paidBy ? LEDGER_PAID_BY_LABEL[emp.paidBy] : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {payrollDetails.dailyWorkers.length > 0 ? (
          <div className="space-y-1.5">
            <h4 className="text-xs font-semibold text-muted">
              1.2 รายชื่อคนงานรายวันและคนขับรถ ({payrollDetails.dailyWorkers.length} คน)
            </h4>
            <div className="overflow-x-auto print:overflow-visible">
              <table className="min-w-full border border-border text-left text-xs">
                <thead className="border-b border-border bg-slate-50 font-semibold text-muted">
                  <tr>
                    <th className="w-10 px-2 py-1.5 text-center">#</th>
                    <th className="px-2 py-1.5">ชื่อคนงาน</th>
                    <th className="px-2 py-1.5">ประเภท</th>
                    <th className="px-2 py-1.5 text-right">วันรวม (งวด1+2)</th>
                    <th className="px-2 py-1.5 text-right">ค่าแรงปกติ</th>
                    <th className="px-2 py-1.5 text-right">OT</th>
                    <th className="px-2 py-1.5 text-right">เฝ้าท่า/พิเศษ</th>
                    <th className="px-2 py-1.5 text-right">รวมเงินได้</th>
                    <th className="px-2 py-1.5 text-right">เบิกล่วงหน้า</th>
                    <th className="px-2 py-1.5 text-right">จ่ายสุทธิ</th>
                  </tr>
                </thead>
                <tbody>
                  {payrollDetails.dailyWorkers.map((w, idx) => (
                    <tr key={w.employeeId} className="border-b border-border">
                      <td className="px-2 py-1.5 text-center tabular-nums text-muted">{idx + 1}</td>
                      <td className="px-2 py-1.5 font-medium">{w.name}</td>
                      <td className="px-2 py-1.5 text-muted">{EMPLOYEE_TYPE_LABEL[w.type]}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        {formatMoney(w.totalDays)} ({formatMoney(w.p1Days)}+{formatMoney(w.p2Days)})
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        {formatMoney(w.regularWage)}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        {formatMoney(w.otAmount)}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        {formatMoney(w.nightAmount + w.specialAmount)}
                      </td>
                      <td className="px-2 py-1.5 text-right font-medium tabular-nums">
                        {formatMoney(w.totalEarnings)}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-muted">
                        {formatMoney(w.advances)}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        {formatMoney(w.netPay)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </section>

      {/* Section 2: Fleet */}
      <section className="mt-8 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-300 pb-1.5">
          <h3 className="text-sm font-bold text-ink">
            หมวดที่ 2: รายละเอียดต้นทุนรถแมคโครและรถดั๊ม
          </h3>
          <p className="text-xs font-semibold tabular-nums text-ink">
            รวมหมวดที่ 2: {formatMoney(overview.fleet.totalCost)} บาท
          </p>
        </div>

        {fleetDetails.excavators.length === 0 &&
        fleetDetails.partsDeduction === 0 &&
        fleetDetails.truckDailyRows.length === 0 &&
        fleetDetails.truckTripRows.length === 0 &&
        fleetDetails.generalFleetRows.length === 0 ? (
          <p className="rounded-md border border-border bg-slate-50 px-3 py-3 text-xs text-muted">
            ไม่มีรายการต้นทุนรถและเครื่องจักรในเดือนนี้
          </p>
        ) : (
          <>
            {fleetDetails.excavators.length > 0 || fleetDetails.partsDeduction > 0 ? (
              <div className="space-y-3">
                {fleetDetails.monthlyExcavators.length > 0 || fleetDetails.partsDeduction > 0 ? (
                  <div className="space-y-1.5">
                    <h4 className="text-xs font-semibold text-muted">
                      2.1 รถขุดแม็คโครรายเดือน — ท่าทราย ({fleetDetails.monthlyExcavators.length} คัน · ค่าเช่าสุทธิหลังหักอะไหล่ + ค่าคนขับ + OT)
                    </h4>
                    <div className="overflow-x-auto print:overflow-visible">
                      <table
                        aria-label="ตารางสรุปรถขุดแม็คโครรายเดือน (ท่าทราย)"
                        className="min-w-full border border-border text-left text-xs"
                      >
                        <thead className="border-b border-border bg-slate-50 font-semibold text-muted">
                          <tr>
                            <th className="w-10 px-2 py-1.5 text-center">#</th>
                            <th className="px-2 py-1.5">เครื่องจักร / รุ่น</th>
                            <th className="px-2 py-1.5">คนขับประจำรถ</th>
                            <th className="px-2 py-1.5 text-right">วันทำงาน</th>
                            <th className="px-2 py-1.5 text-right">ค่าเช่ารถ</th>
                            <th className="px-2 py-1.5 text-right text-amber-800">
                              หักสำรองจ่าย/อะไหล่
                            </th>
                            <th className="px-2 py-1.5 text-right">ค่าเช่าสุทธิ</th>
                            <th className="px-2 py-1.5 text-right">ค่าคนขับ</th>
                            <th className="px-2 py-1.5 text-right">OT คนขับ</th>
                            <th className="px-2 py-1.5 text-right">รวมต้นทุนรถขุด</th>
                          </tr>
                        </thead>
                        <tbody>
                          {fleetDetails.monthlyExcavators.map((m, idx) => (
                            <tr key={m.asset.id} className="border-b border-border">
                              <td className="px-2 py-1.5 text-center tabular-nums text-muted">
                                {idx + 1}
                              </td>
                              <td className="px-2 py-1.5 font-medium">{m.asset.name}</td>
                              <td className="px-2 py-1.5 text-muted">{m.driverName}</td>
                              <td className="px-2 py-1.5 text-right tabular-nums">
                                {formatMoney(m.workedDays)} วัน
                              </td>
                              <td className="px-2 py-1.5 text-right tabular-nums">
                                {formatMoney(m.rentalTotal)}
                              </td>
                              <td className="px-2 py-1.5 text-right tabular-nums text-amber-800">
                                {m.ownerAdvanceTotal > 0
                                  ? `-${formatMoney(m.ownerAdvanceTotal)}`
                                  : '0'}
                              </td>
                              <td className="px-2 py-1.5 text-right font-medium tabular-nums">
                                {formatMoney(m.netRentalPayable)}
                              </td>
                              <td className="px-2 py-1.5 text-right tabular-nums">
                                {formatMoney(m.driverTotal)}
                              </td>
                              <td className="px-2 py-1.5 text-right tabular-nums">
                                {formatMoney(m.driverOtAmount)}
                                {m.driverOtHours > 0
                                  ? ` (${formatMoney(m.driverOtHours)} ชม.)`
                                  : ''}
                              </td>
                              <td className="px-2 py-1.5 text-right font-medium tabular-nums">
                                {formatMoney(m.overviewTotal)}
                              </td>
                            </tr>
                          ))}
                          <tr
                            className={
                              fleetDetails.partsDeduction > 0
                                ? 'border-b border-amber-200 bg-amber-50/50 text-amber-950'
                                : 'border-b border-border bg-amber-50/20 text-muted'
                            }
                          >
                            <td className="px-2 py-1.5 font-medium" colSpan={5}>
                              หัก อะไหล่รถแมคโคจากบัญชีบริษัท (รวม {fleetDetails.partsItems.length}{' '}
                              รายการ)
                            </td>
                            <td className="px-2 py-1.5 text-right font-semibold tabular-nums text-amber-800">
                              {fleetDetails.partsDeduction > 0
                                ? `-${formatMoney(fleetDetails.partsDeduction)}`
                                : '0'}
                            </td>
                            <td className="px-2 py-1.5 text-right font-semibold tabular-nums text-amber-900">
                              {fleetDetails.partsDeduction > 0
                                ? `-${formatMoney(fleetDetails.partsDeduction)}`
                                : '0'}
                            </td>
                            <td className="px-2 py-1.5 text-right text-muted">—</td>
                            <td className="px-2 py-1.5 text-right text-muted">—</td>
                            <td className="px-2 py-1.5 text-right font-semibold tabular-nums text-amber-900">
                              {fleetDetails.partsDeduction > 0
                                ? `-${formatMoney(fleetDetails.partsDeduction)}`
                                : '0'}
                            </td>
                          </tr>
                        </tbody>
                        <tfoot>
                          <tr className="bg-slate-100 font-semibold text-ink">
                            <td className="px-2 py-1.5" colSpan={4}>
                              รวมรถขุดแม็คโครรายเดือน ({fleetDetails.monthlyExcavators.length} คัน)
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums">
                              {formatMoney(monthlyExcTotals.rental)}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-amber-800">
                              {monthlyExcTotals.totalDeduction > 0
                                ? `-${formatMoney(monthlyExcTotals.totalDeduction)}`
                                : '0'}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums">
                              {formatMoney(monthlyExcTotals.netRental)}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums">
                              {formatMoney(monthlyExcTotals.driver)}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums">
                              {formatMoney(monthlyExcTotals.otAmount)}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums">
                              {formatMoney(monthlyExcTotals.totalCost)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                ) : null}

                {fleetDetails.halfMonthExcavators.map((m) => (
                  <div key={m.asset.id} className="space-y-1.5">
                    <h4 className="text-xs font-semibold text-muted">
                      สรุปตัดรอบครึ่งเดือน · {m.asset.name} (คนขับ: {m.driverName})
                    </h4>
                    <div className="overflow-x-auto print:overflow-visible">
                      <table
                        aria-label={`ตารางสรุปตัดรอบครึ่งเดือน ${m.asset.name}`}
                        className="min-w-full border border-border text-left text-xs"
                      >
                        <thead className="border-b border-border bg-slate-50 font-semibold text-muted">
                          <tr>
                            <th className="px-2 py-1.5">รอบตัดบัญชี</th>
                            <th className="px-2 py-1.5 text-right">วันทำงาน</th>
                            <th className="px-2 py-1.5 text-right">ค่าเช่ารถ</th>
                            <th className="px-2 py-1.5 text-right text-amber-800">หักสำรองจ่าย</th>
                            <th className="px-2 py-1.5 text-right">ค่าเช่าสุทธิ</th>
                            <th className="px-2 py-1.5 text-right">ค่าคนขับ</th>
                            <th className="px-2 py-1.5 text-right">OT คนขับ</th>
                            <th className="px-2 py-1.5 text-right">รวมต้นทุนรถขุด</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr className="border-b border-border">
                            <td className="px-2 py-1.5 font-medium">
                              งวดที่ 1 (วันที่ 1–15 {monthLabel})
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums">
                              {formatMoney(m.p1.workedDays)} วัน
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums">
                              {formatMoney(m.p1.rentalTotal)}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-amber-800">
                              {m.p1.ownerAdvanceTotal > 0
                                ? `-${formatMoney(m.p1.ownerAdvanceTotal)}`
                                : '0'}
                            </td>
                            <td className="px-2 py-1.5 text-right font-medium tabular-nums">
                              {formatMoney(m.p1.netRentalPayable)}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums">
                              {formatMoney(m.p1.driverTotal)}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums">
                              {formatMoney(m.p1.driverOtAmount)}
                              {m.p1.driverOtHours > 0
                                ? ` (${formatMoney(m.p1.driverOtHours)} ชม.)`
                                : ''}
                            </td>
                            <td className="px-2 py-1.5 text-right font-medium tabular-nums">
                              {formatMoney(m.p1.combinedTotal)}
                            </td>
                          </tr>
                          <tr className="border-b border-border">
                            <td className="px-2 py-1.5 font-medium">
                              งวดที่ 2 (วันที่ 16–{overview.daysCount} {monthLabel})
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums">
                              {formatMoney(m.p2.workedDays)} วัน
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums">
                              {formatMoney(m.p2.rentalTotal)}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-amber-800">
                              {m.p2.ownerAdvanceTotal > 0
                                ? `-${formatMoney(m.p2.ownerAdvanceTotal)}`
                                : '0'}
                            </td>
                            <td className="px-2 py-1.5 text-right font-medium tabular-nums">
                              {formatMoney(m.p2.netRentalPayable)}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums">
                              {formatMoney(m.p2.driverTotal)}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums">
                              {formatMoney(m.p2.driverOtAmount)}
                              {m.p2.driverOtHours > 0
                                ? ` (${formatMoney(m.p2.driverOtHours)} ชม.)`
                                : ''}
                            </td>
                            <td className="px-2 py-1.5 text-right font-medium tabular-nums">
                              {formatMoney(m.p2.combinedTotal)}
                            </td>
                          </tr>
                        </tbody>
                        <tfoot>
                          <tr className="bg-slate-100 font-semibold text-ink">
                            <td className="px-2 py-1.5">รวมทั้งเดือน ({m.asset.name})</td>
                            <td className="px-2 py-1.5 text-right tabular-nums">
                              {formatMoney(m.workedDays)} วัน
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums">
                              {formatMoney(m.rentalTotal)}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-amber-800">
                              {m.ownerAdvanceTotal > 0
                                ? `-${formatMoney(m.ownerAdvanceTotal)}`
                                : '0'}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums">
                              {formatMoney(m.netRentalPayable)}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums">
                              {formatMoney(m.driverTotal)}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums">
                              {formatMoney(m.driverOtAmount)}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums">
                              {formatMoney(m.overviewTotal)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                ))}

                {fleetDetails.halfMonthExcavators.length > 0 ? (
                  <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-md border border-border bg-slate-50 px-3 py-2 text-xs">
                    <span className="font-semibold text-ink">
                      รวมต้นทุนรถขุดแม็คโครทั้งสิ้น ({overview.fleet.excavator.machineCount} คัน)
                    </span>
                    <span className="font-semibold tabular-nums text-ink">
                      ค่าเช่าสุทธิ {formatMoney(overview.fleet.excavator.netRentalPayable)} + ค่าคนขับ{' '}
                      {formatMoney(overview.fleet.excavator.refDriverWage)} + OT{' '}
                      {formatMoney(overview.fleet.excavator.driverOtAmount)} ={' '}
                      {formatMoney(overview.fleet.excavator.totalCost)} บาท
                    </span>
                  </div>
                ) : null}

                {overview.fleet.excavator.totalDeduction > 0 ? (
                  <p className="text-xs text-muted">
                    * ยอดหักอะไหล่รถแมคโคและสำรองจ่ายเจ้าของรถ (
                    {formatMoney(overview.fleet.excavator.totalDeduction)} บาท)
                    บันทึกเป็นรายจ่ายจริงไว้ในหมวดที่ 4 (ค่าใช้จ่ายทั่วไป) แล้ว จึงนำมาหักออกจากค่าเช่ารถขุดเพื่อไม่ให้นับรายจ่ายซ้ำ
                  </p>
                ) : null}
                {overview.fleet.excavator.refDriverWage > 0 ? (
                  <p className="text-xs text-muted">
                    * หมายเหตุ: ค่าแรงคนขับรถแม็คโคร ({formatMoney(overview.fleet.excavator.refDriverWage)} บาท) นับรวมอยู่ในหมวดเครื่องจักรนี้แล้ว และไม่นับรวมในหมวดที่ 1 (ค่าแรงคนงานรายวัน)
                  </p>
                ) : null}
              </div>
            ) : null}

            {fleetDetails.truckDailyRows.length > 0 ? (
              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold text-muted">
                  2.2 รถบรรทุกเช่าเหมาวันรายคัน
                </h4>
                <div className="overflow-x-auto print:overflow-visible">
                  <table className="min-w-full border border-border text-left text-xs">
                    <thead className="border-b border-border bg-slate-50 font-semibold text-muted">
                      <tr>
                        <th className="w-10 px-2 py-1.5 text-center">#</th>
                        <th className="px-2 py-1.5">รถบรรทุก / ทะเบียน</th>
                        <th className="px-2 py-1.5">ประเภท</th>
                        <th className="px-2 py-1.5 text-right">งวด 1 (1–15)</th>
                        <th className="px-2 py-1.5 text-right">งวด 2 (16–สิ้นเดือน)</th>
                        <th className="px-2 py-1.5 text-right">รวมวันทำงาน</th>
                        <th className="px-2 py-1.5 text-right">รวมเป็นเงิน (บาท)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fleetDetails.truckDailyRows.map((row, idx) => (
                        <tr key={row.assetId} className="border-b border-border">
                          <td className="px-2 py-1.5 text-center tabular-nums text-muted">
                            {idx + 1}
                          </td>
                          <td className="px-2 py-1.5 font-medium">{row.truckName}</td>
                          <td className="px-2 py-1.5 text-muted">{row.truckType}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">
                            {formatMoney(row.p1Cost)} ({formatMoney(row.p1Days)} วัน)
                          </td>
                          <td className="px-2 py-1.5 text-right tabular-nums">
                            {formatMoney(row.p2Cost)} ({formatMoney(row.p2Days)} วัน)
                          </td>
                          <td className="px-2 py-1.5 text-right tabular-nums">
                            {formatMoney(row.totalDays)} วัน
                          </td>
                          <td className="px-2 py-1.5 text-right font-medium tabular-nums">
                            {formatMoney(row.totalCost)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100 font-semibold text-ink">
                        <td className="px-2 py-1.5" colSpan={5}>
                          รวมรถบรรทุกเช่าเหมาวัน (งวด 1 + งวด 2)
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums">
                          {formatMoney(
                            overview.fleet.truckDailyP1.units + overview.fleet.truckDailyP2.units,
                          )}{' '}
                          วัน
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums">
                          {formatMoney(
                            overview.fleet.truckDailyP1.totalCost +
                              overview.fleet.truckDailyP2.totalCost,
                          )}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            ) : null}

            {fleetDetails.truckTripRows.length > 0 ? (
              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold text-muted">
                  2.3 รถบรรทุกจ้างรายเที่ยว ({fleetDetails.truckTripRows.length} รายการ)
                </h4>
                <div className="overflow-x-auto print:overflow-visible">
                  <table className="min-w-full border border-border text-left text-xs">
                    <thead className="border-b border-border bg-slate-50 font-semibold text-muted">
                      <tr>
                        <th className="w-10 px-2 py-1.5 text-center">#</th>
                        <th className="px-2 py-1.5">วันที่</th>
                        <th className="px-2 py-1.5">รถบรรทุก</th>
                        <th className="px-2 py-1.5">คนขับ</th>
                        <th className="px-2 py-1.5">เส้นทาง</th>
                        <th className="px-2 py-1.5 text-right">เที่ยว</th>
                        <th className="px-2 py-1.5 text-right">อัตรา/เที่ยว</th>
                        <th className="px-2 py-1.5 text-right">จำนวนเงิน (บาท)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fleetDetails.truckTripRows.map((row, idx) => (
                        <tr key={row.id} className="border-b border-border">
                          <td className="px-2 py-1.5 text-center tabular-nums text-muted">
                            {idx + 1}
                          </td>
                          <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">
                            {formatThaiShortDate(row.workDate)}
                          </td>
                          <td className="px-2 py-1.5 font-medium">{row.truckName}</td>
                          <td className="px-2 py-1.5 text-muted">{row.driver}</td>
                          <td className="px-2 py-1.5 text-muted">{row.route}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">
                            {formatMoney(row.trips)}
                          </td>
                          <td className="px-2 py-1.5 text-right tabular-nums text-muted">
                            {formatMoney(row.ratePerTrip)}
                          </td>
                          <td className="px-2 py-1.5 text-right font-medium tabular-nums">
                            {formatMoney(row.totalCost)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100 font-semibold text-ink">
                        <td className="px-2 py-1.5" colSpan={5}>
                          รวมรถบรรทุกจ้างรายเที่ยวทั้งสิ้น
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums">
                          {formatMoney(overview.fleet.truckTrips.units)}
                        </td>
                        <td className="px-2 py-1.5 text-right">—</td>
                        <td className="px-2 py-1.5 text-right tabular-nums">
                          {formatMoney(overview.fleet.truckTrips.totalCost)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            ) : null}

            {fleetDetails.generalFleetRows.length > 0 ? (
              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold text-muted">
                  2.4 รายการต้นทุนเครื่องจักรอื่นๆ
                </h4>
                <div className="overflow-x-auto print:overflow-visible">
                  <table className="min-w-full border border-border text-left text-xs">
                    <thead className="border-b border-border bg-slate-50 font-semibold text-muted">
                      <tr>
                        <th className="w-10 px-2 py-1.5 text-center">#</th>
                        <th className="px-2 py-1.5">วันที่</th>
                        <th className="px-2 py-1.5">เครื่องจักร</th>
                        <th className="px-2 py-1.5">คนขับ</th>
                        <th className="px-2 py-1.5 text-right">วันทำงาน</th>
                        <th className="px-2 py-1.5 text-right">จำนวนเงิน (บาท)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fleetDetails.generalFleetRows.map((row, idx) => (
                        <tr key={row.id} className="border-b border-border">
                          <td className="px-2 py-1.5 text-center tabular-nums text-muted">
                            {idx + 1}
                          </td>
                          <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">
                            {formatThaiShortDate(row.workDate)}
                          </td>
                          <td className="px-2 py-1.5 font-medium">{row.assetName}</td>
                          <td className="px-2 py-1.5 text-muted">{row.driver}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">
                            {formatMoney(row.workDays)}
                          </td>
                          <td className="px-2 py-1.5 text-right font-medium tabular-nums">
                            {formatMoney(row.totalCost)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </>
        )}
      </section>

      {/* Section 3: Fuel */}
      <section className="mt-8 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-300 pb-1.5">
          <h3 className="text-sm font-bold text-ink">
            หมวดที่ 3: รายละเอียดค่าน้ำมันเชื้อเพลิง ({fuelDetails.purchases.length} รายการ)
          </h3>
          <p className="text-xs font-semibold tabular-nums text-ink">
            รวมหมวดที่ 3: {formatMoney(fuelDetails.netAmount)} บาท
          </p>
        </div>

        {fuelDetails.purchases.length === 0 ? (
          <p className="rounded-md border border-border bg-slate-50 px-3 py-3 text-xs text-muted">
            ไม่มีรายการซื้อน้ำมันเชื้อเพลิงในเดือนนี้
          </p>
        ) : (
          <div className="overflow-x-auto print:overflow-visible">
            <table className="min-w-full border border-border text-left text-xs">
              <thead className="border-b border-border bg-slate-50 font-semibold text-muted">
                <tr>
                  <th className="w-10 px-2 py-1.5 text-center">#</th>
                  <th className="px-2 py-1.5">วันที่</th>
                  <th className="px-2 py-1.5">ผู้จำหน่าย / สถานีบริการ</th>
                  <th className="px-2 py-1.5">ประเภทน้ำมัน</th>
                  <th className="px-2 py-1.5 text-right">ปริมาณ (ลิตร)</th>
                  <th className="px-2 py-1.5 text-right">ราคา/ลิตร</th>
                  <th className="px-2 py-1.5 text-center">ทีม</th>
                  <th className="px-2 py-1.5 text-right">จำนวนเงิน (บาท)</th>
                </tr>
              </thead>
              <tbody>
                {fuelDetails.purchases.map((row, idx) => (
                  <tr key={row.id} className="border-b border-border">
                    <td className="px-2 py-1.5 text-center tabular-nums text-muted">{idx + 1}</td>
                    <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">
                      {formatThaiShortDate(row.date)}
                    </td>
                    <td className="px-2 py-1.5 font-medium">{row.vendor}</td>
                    <td className="px-2 py-1.5 text-muted">{row.fuelType}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">
                      {row.liters != null ? formatMoney(row.liters) : '—'}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-muted">
                      {row.pricePerLiter != null ? formatMoney(row.pricePerLiter) : '—'}
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      {row.paidBy ? LEDGER_PAID_BY_LABEL[row.paidBy] : '—'}
                    </td>
                    <td className="px-2 py-1.5 text-right font-medium tabular-nums">
                      {formatMoney(row.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-border bg-slate-50 font-semibold text-ink">
                  <td className="px-2 py-1.5" colSpan={4}>
                    รวมยอดซื้อน้ำมันเชื้อเพลิงทั้งหมด
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {formatMoney(overview.fuel.grossLiters)}
                  </td>
                  <td className="px-2 py-1.5" colSpan={2} />
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {formatMoney(overview.fuel.grossAmount)}
                  </td>
                </tr>
                {fuelDetails.salesOutAmount > 0 ? (
                  <>
                    <tr className="border-t border-border bg-slate-50 text-muted">
                      <td className="px-2 py-1.5" colSpan={4}>
                        หัก ยอดขายน้ำมันออกประจำเดือน
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        −{formatMoney(fuelDetails.salesOutLiters)}
                      </td>
                      <td className="px-2 py-1.5" colSpan={2} />
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        −{formatMoney(fuelDetails.salesOutAmount)}
                      </td>
                    </tr>
                    <tr className="border-t border-slate-300 bg-slate-100 font-bold text-ink">
                      <td className="px-2 py-2" colSpan={4}>
                        รวมค่าน้ำมันเชื้อเพลิงสุทธิ
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {formatMoney(fuelDetails.netLiters)}
                      </td>
                      <td className="px-2 py-2" colSpan={2} />
                      <td className="px-2 py-2 text-right tabular-nums">
                        {formatMoney(fuelDetails.netAmount)}
                      </td>
                    </tr>
                  </>
                ) : null}
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {/* Section 4: General Expenses */}
      <section className="mt-8 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-300 pb-1.5">
          <h3 className="text-sm font-bold text-ink">
            หมวดที่ 4: รายละเอียดค่าใช้จ่ายทั่วไปและหมวดอื่นๆ ({generalDetails.items.length} รายการ)
          </h3>
          <p className="text-xs font-semibold tabular-nums text-ink">
            รวมหมวดที่ 4: {formatMoney(overview.general.totalAmount)} บาท
          </p>
        </div>

        {generalDetails.items.length === 0 ? (
          <p className="rounded-md border border-border bg-slate-50 px-3 py-3 text-xs text-muted">
            ไม่มีรายการค่าใช้จ่ายทั่วไปในเดือนนี้
          </p>
        ) : (
          <>
            <div className="space-y-1.5">
              <h4 className="text-xs font-semibold text-muted">
                4.1 สรุปค่าใช้จ่ายทั่วไปแยกตามหมวดหมู่
              </h4>
              <div className="overflow-x-auto print:overflow-visible">
                <table className="min-w-full border border-border text-left text-xs">
                  <thead className="border-b border-border bg-slate-50 font-semibold text-muted">
                    <tr>
                      <th className="w-10 px-2 py-1.5 text-center">#</th>
                      <th className="px-2 py-1.5">หมวดหมู่</th>
                      <th className="px-2 py-1.5 text-right">จำนวนรายการ</th>
                      <th className="px-2 py-1.5 text-right">สัดส่วนในหมวดทั่วไป</th>
                      <th className="px-2 py-1.5 text-right">จำนวนเงิน (บาท)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {generalDetails.byCategory.map((cat, idx) => (
                      <tr key={cat.categoryId} className="border-b border-border">
                        <td className="px-2 py-1.5 text-center tabular-nums text-muted">
                          {idx + 1}
                        </td>
                        <td className="px-2 py-1.5 font-medium">{cat.categoryName}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{cat.count}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums text-muted">
                          {pct(cat.share)}
                        </td>
                        <td className="px-2 py-1.5 text-right font-medium tabular-nums">
                          {formatMoney(cat.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-muted">
                4.2 รายการค่าใช้จ่ายทั่วไปแยกตามหมวดหมู่ (เรียงตามวันที่ครบทุกรายการ)
              </h4>

              <div className="space-y-4">
                {generalDetails.categoryGroups.map((group, groupIdx) => (
                  <div key={group.categoryId} className="space-y-1.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-t-md border border-b-0 border-border bg-slate-100/80 px-3 py-1.5">
                      <h5 className="text-xs font-semibold text-ink">
                        4.2.{groupIdx + 1} หมวด: {group.categoryName}
                      </h5>
                      <p className="text-xs tabular-nums text-muted">
                        {group.count} รายการ · {pct(group.share)} · รวม{' '}
                        <span className="font-semibold text-ink">
                          {formatMoney(group.totalAmount)} บาท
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
                            <th className="w-28 px-2 py-1.5">ที่มา</th>
                            <th className="w-20 px-2 py-1.5 text-right">จำนวน</th>
                            <th className="w-20 px-2 py-1.5 text-center">ทีม</th>
                            <th className="w-28 px-2 py-1.5 text-right">จำนวนเงิน (บาท)</th>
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
                              <td className="px-2 py-1.5 text-muted">
                                {SOURCE_LABEL[item.source]}
                              </td>
                              <td className="px-2 py-1.5 text-right tabular-nums">
                                {formatMoney(item.quantity)}
                              </td>
                              <td className="px-2 py-1.5 text-center">
                                {item.paidBy ? LEDGER_PAID_BY_LABEL[item.paidBy] : '—'}
                              </td>
                              <td className="px-2 py-1.5 text-right font-medium tabular-nums">
                                {formatMoney(item.amount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="bg-slate-50 font-semibold text-ink">
                            <td className="px-2 py-1.5" colSpan={6}>
                              รวมหมวด {group.categoryName} ({group.count} รายการ)
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums">
                              {formatMoney(group.totalAmount)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                ))}
              </div>

              <div className="print-avoid-break flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-300 bg-slate-100 px-3 py-2 text-xs font-bold text-ink">
                <span>
                  รวมค่าใช้จ่ายทั่วไปทุกหมวดหมู่ทั้งสิ้น ({generalDetails.items.length} รายการ ·{' '}
                  {generalDetails.categoryGroups.length} หมวดหมู่)
                </span>
                <span className="text-sm tabular-nums">
                  {formatMoney(overview.general.totalAmount)} บาท
                </span>
              </div>
            </div>
          </>
        )}
      </section>
    </article>
  );
}
