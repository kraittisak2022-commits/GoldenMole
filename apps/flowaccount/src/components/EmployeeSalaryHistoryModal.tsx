import { formatThaiShortDate } from '../lib/ledgerMonth';
import { formatReviewIntervalLabel } from '../lib/salaryReviews';
import type { FaEmployee, FaEmployeeSalaryReview, SalaryReviewOutcome } from '../types';
import { EMPLOYEE_TYPE_LABEL, formatMoney, SALARY_REVIEW_OUTCOME_LABEL } from '../types';
import Button from './ui/Button';
import Modal from './ui/Modal';

const OUTCOME_BADGE_CLASS: Record<SalaryReviewOutcome, string> = {
  approved_raise: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  no_change: 'border-slate-200 bg-slate-100 text-slate-700',
  deferred: 'border-amber-200 bg-amber-50 text-amber-800',
};

interface Props {
  open: boolean;
  employee: FaEmployee | null;
  reviews: FaEmployeeSalaryReview[];
  busy: boolean;
  onClose: () => void;
  onAddReview: () => void;
  onDeleteReview: (review: FaEmployeeSalaryReview) => Promise<void>;
}

export default function EmployeeSalaryHistoryModal({
  open,
  employee,
  reviews,
  busy,
  onClose,
  onAddReview,
  onDeleteReview,
}: Props) {
  if (!employee) return null;

  const empReviews = reviews
    .filter((r) => r.employeeId === employee.id)
    .slice()
    .sort(
      (a, b) =>
        b.effectiveDate.localeCompare(a.effectiveDate) ||
        b.reviewDate.localeCompare(a.reviewDate) ||
        (b.createdAt || '').localeCompare(a.createdAt || ''),
    );

  const unit = employee.type === 'monthly' ? 'บาท/เดือน' : 'บาท/วัน';

  return (
    <Modal
      open={open}
      size="lg"
      title={`ประวัติขึ้นเงินเดือนและรอบพิจารณา — ${employee.name}`}
      onClose={() => !busy && onClose()}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            ปิด
          </Button>
          <Button disabled={busy} onClick={onAddReview}>
            + พิจารณา / บันทึกขึ้นเงินเดือน
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-slate-50 px-3.5 py-2.5 text-xs">
          <div>
            <span className="font-semibold text-ink">{employee.name}</span>
            <span className="ml-2 text-muted">({EMPLOYEE_TYPE_LABEL[employee.type]})</span>
            <div className="mt-0.5 text-muted">
              {employee.hireDate ? `เริ่มงาน ${formatThaiShortDate(employee.hireDate)} · ` : ''}
              รอบพิจารณา: {formatReviewIntervalLabel(employee.reviewIntervalMonths)}
              {employee.nextReviewDate
                ? ` · ครบรอบถัดไป ${formatThaiShortDate(employee.nextReviewDate)}`
                : ''}
            </div>
          </div>
          <div className="text-right">
            <div className="text-muted">อัตราปัจจุบัน</div>
            <div className="text-sm font-semibold tabular-nums text-ink">
              {formatMoney(employee.basePay)} {unit}
            </div>
          </div>
        </div>

        {empReviews.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted">
            ยังไม่มีประวัติการขึ้นเงินเดือนหรือการพิจารณาตามรอบของพนักงานคนนี้
          </div>
        ) : (
          <div className="max-h-96 overflow-x-auto overflow-y-auto rounded-lg border border-border">
            <table className="min-w-full divide-y divide-border text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 font-medium text-muted">
                <tr>
                  <th className="whitespace-nowrap px-3 py-2">วันที่พิจารณา</th>
                  <th className="whitespace-nowrap px-3 py-2">วันที่มีผล</th>
                  <th className="whitespace-nowrap px-3 py-2">ผลการพิจารณา</th>
                  <th className="whitespace-nowrap px-3 py-2 text-right">อัตราเดิม → ใหม่</th>
                  <th className="whitespace-nowrap px-3 py-2 text-right">ส่วนต่าง</th>
                  <th className="px-3 py-2">เหตุผล / หมายเหตุ</th>
                  <th className="w-[1%] px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-white">
                {empReviews.map((rev) => {
                  const pct =
                    rev.previousPay > 0
                      ? Math.round((rev.deltaAmount / rev.previousPay) * 1000) / 10
                      : 0;
                  return (
                    <tr key={rev.id}>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted">
                        {formatThaiShortDate(rev.reviewDate)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums font-medium text-ink">
                        {formatThaiShortDate(rev.effectiveDate)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${OUTCOME_BADGE_CLASS[rev.outcome]}`}
                        >
                          {SALARY_REVIEW_OUTCOME_LABEL[rev.outcome]}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-ink">
                        {rev.outcome === 'approved_raise' ? (
                          <span>
                            {formatMoney(rev.previousPay)} →{' '}
                            <span className="font-semibold">{formatMoney(rev.newPay)}</span>
                          </span>
                        ) : (
                          <span className="text-muted">{formatMoney(rev.previousPay)}</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                        {rev.outcome === 'approved_raise' ? (
                          <span
                            className={
                              rev.deltaAmount >= 0
                                ? 'font-semibold text-emerald-700'
                                : 'font-semibold text-destructive'
                            }
                          >
                            {rev.deltaAmount > 0
                              ? `+${formatMoney(rev.deltaAmount)}`
                              : formatMoney(rev.deltaAmount)}
                            {rev.previousPay > 0 ? ` (${rev.deltaAmount > 0 ? '+' : ''}${pct}%)` : ''}
                          </span>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-ink">
                        <div>{rev.reason || '—'}</div>
                        {rev.nextReviewDate ? (
                          <div className="text-[11px] text-muted">
                            รอบถัดไป: {formatThaiShortDate(rev.nextReviewDate)}
                          </div>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            if (
                              !window.confirm(
                                `ลบประวัติ "${SALARY_REVIEW_OUTCOME_LABEL[rev.outcome]}" วันที่ ${formatThaiShortDate(rev.reviewDate)} ของ ${employee.name}?`,
                              )
                            ) {
                              return;
                            }
                            void onDeleteReview(rev);
                          }}
                          className="cursor-pointer text-xs font-medium text-destructive hover:underline disabled:opacity-50"
                        >
                          ลบ
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
}
