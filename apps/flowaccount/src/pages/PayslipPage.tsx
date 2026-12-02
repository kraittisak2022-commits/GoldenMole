import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getPayrollSlip } from '../data/payroll';
import { formatThaiShortDate } from '../lib/ledgerMonth';
import type { FaPayrollSlip } from '../types';
import { EMPLOYEE_TYPE_LABEL, formatMoney } from '../types';
import Button from '../components/ui/Button';
import PayslipPrintPageStyle from '../components/PayslipPrintPageStyle';

export default function PayslipPage() {
  const { id } = useParams<{ id: string }>();
  const [slip, setSlip] = useState<FaPayrollSlip | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    void getPayrollSlip(id)
      .then((s) => setSlip(s))
      .catch((err) => setError(err instanceof Error ? err.message : 'โหลดไม่สำเร็จ'));
  }, [id]);

  if (error) {
    return <p className="p-8 text-sm text-destructive">{error}</p>;
  }
  if (!slip) {
    return <p className="p-8 text-sm text-muted">กำลังโหลดสลิป…</p>;
  }

  const baseLine =
    slip.employeeType === 'monthly'
      ? slip.basePay
      : slip.basePay * slip.workDays;

  return (
    <div className="payslip-sheet mx-auto max-w-[560px] bg-white p-8 text-ink print:max-w-none print:p-0">
      <PayslipPrintPageStyle />
      <div className="mb-6 flex items-start justify-between gap-4 print:hidden">
        <Link to="/payroll" className="text-sm text-accent hover:underline">
          ← กลับ
        </Link>
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800">
            ขนาดพิมพ์: กระดาษ A5
          </span>
          <Button onClick={() => window.print()}>พิมพ์</Button>
        </div>
      </div>

      <header className="border-b border-border pb-4 print:pb-2">
        <p className="text-xs uppercase tracking-wider text-muted print:text-[10px]">GoldenMole · FlowAccount</p>
        <h1 className="mt-1 text-2xl font-semibold print:mt-0.5 print:text-lg">ใบจ่ายเงินเดือนรายบุคคล</h1>
        <p className="mt-1 text-sm text-muted print:mt-0.5 print:text-xs">Payslip</p>
      </header>

      <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 text-sm print:mt-3 print:gap-y-2 print:text-xs">
        <div>
          <dt className="text-muted">ชื่อพนักงาน</dt>
          <dd className="font-medium">{slip.employeeName}</dd>
        </div>
        <div>
          <dt className="text-muted">ประเภท</dt>
          <dd>{EMPLOYEE_TYPE_LABEL[slip.employeeType]}</dd>
        </div>
        <div>
          <dt className="text-muted">วันที่จ่าย</dt>
          <dd className="tabular-nums">{formatThaiShortDate(slip.payDate)}</dd>
        </div>
        <div>
          <dt className="text-muted">วันทำงาน</dt>
          <dd className="tabular-nums">{slip.workDays} วัน</dd>
        </div>
      </dl>

      <table className="mt-8 w-full text-sm print:mt-4 print:text-xs">
        <thead>
          <tr className="border-b border-border text-left text-muted">
            <th className="py-2 font-medium print:py-1">รายการ</th>
            <th className="py-2 text-right font-medium print:py-1">จำนวนเงิน</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b border-border">
            <td className="py-2 print:py-1.5">
              {slip.employeeType === 'monthly'
                ? 'เงินเดือนพื้นฐาน'
                : `ค่าแรง (${formatMoney(slip.basePay)} × ${slip.workDays} วัน)`}
            </td>
            <td className="py-2 text-right tabular-nums print:py-1.5">{formatMoney(baseLine)}</td>
          </tr>
          <tr className="border-b border-border">
            <td className="py-2 print:py-1.5">ค่า OT</td>
            <td className="py-2 text-right tabular-nums print:py-1.5">{formatMoney(slip.otAmount)}</td>
          </tr>
          <tr className="border-b border-border">
            <td className="py-2 print:py-1.5">เงินพิเศษ</td>
            <td className="py-2 text-right tabular-nums print:py-1.5">{formatMoney(slip.specialAmount)}</td>
          </tr>
          <tr>
            <td className="py-3 font-semibold print:py-2">รวมสุทธิ</td>
            <td className="py-3 text-right text-lg font-semibold tabular-nums print:py-2 print:text-base">
              {formatMoney(slip.total)} บาท
            </td>
          </tr>
        </tbody>
      </table>

      <div className="mt-12 grid grid-cols-1 gap-6 text-center text-sm text-muted xs:grid-cols-2 xs:gap-4 sm:mt-16 sm:gap-8 print:mt-8 print:grid-cols-2 print:gap-4 print:text-xs">
        <div>
          <div className="mx-auto mb-2 h-12 w-full max-w-[10rem] border-b border-border print:h-8 print:w-36" />
          ผู้รับเงิน
        </div>
        <div>
          <div className="mx-auto mb-2 h-12 w-full max-w-[10rem] border-b border-border print:h-8 print:w-36" />
          ผู้จ่ายเงิน
        </div>
      </div>
    </div>
  );
}
