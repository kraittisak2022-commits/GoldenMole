import { FormEvent, useEffect, useMemo, useState } from 'react';
import { formatThaiShortDate, localTodayIso } from '../lib/ledgerMonth';
import {
  addMonthsIso,
  computeNextReviewDate,
  firstDayOfNextMonthIso,
  formatReviewIntervalLabel,
  resolveEmployeeBasePayForDate,
} from '../lib/salaryReviews';
import type { FaEmployee, FaEmployeeSalaryReview, SalaryReviewOutcome } from '../types';
import { EMPLOYEE_TYPE_LABEL, formatMoney, SALARY_REVIEW_OUTCOME_LABEL } from '../types';
import Button from './ui/Button';
import Field from './ui/Field';
import Input from './ui/Input';
import Modal from './ui/Modal';
import MoneyInput from './ui/MoneyInput';
import Select from './ui/Select';

export interface SalaryReviewSubmitPayload {
  reviewDate: string;
  effectiveDate: string;
  outcome: SalaryReviewOutcome;
  newPay: number;
  reviewIntervalMonths: number | null;
  nextReviewDate: string | null;
  reason: string;
}

interface Props {
  open: boolean;
  employee: FaEmployee | null;
  existingReviews: FaEmployeeSalaryReview[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: SalaryReviewSubmitPayload) => Promise<void>;
}

const INTERVAL_PRESETS = [
  { value: '', label: 'ไม่ตั้งรอบอัตโนมัติ' },
  { value: '3', label: 'ทุก 3 เดือน (ทดลองงาน/รายไตรมาส)' },
  { value: '6', label: 'ทุก 6 เดือน (ครึ่งปี)' },
  { value: '12', label: 'ทุก 12 เดือน (รายปี)' },
];

export default function EmployeeSalaryReviewModal({
  open,
  employee,
  existingReviews,
  busy,
  onClose,
  onSubmit,
}: Props) {
  const [outcome, setOutcome] = useState<SalaryReviewOutcome>('approved_raise');
  const [reviewDate, setReviewDate] = useState(() => localTodayIso());
  const [effectiveDate, setEffectiveDate] = useState(() => localTodayIso());
  const [newPay, setNewPay] = useState<number | ''>('');
  const [intervalStr, setIntervalStr] = useState<string>('');
  const [nextReviewDate, setNextReviewDate] = useState<string>('');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState('');

  const empReviews = useMemo(
    () => (employee ? existingReviews.filter((r) => r.employeeId === employee.id) : []),
    [employee, existingReviews],
  );

  const baselinePay = useMemo(() => {
    if (!employee) return 0;
    return resolveEmployeeBasePayForDate(employee, effectiveDate || localTodayIso(), empReviews);
  }, [employee, effectiveDate, empReviews]);

  useEffect(() => {
    if (!open || !employee) return;
    const today = localTodayIso();
    const defaultEff = employee.type === 'monthly' ? firstDayOfNextMonthIso() : today;
    const currentEffective = resolveEmployeeBasePayForDate(employee, today, empReviews);
    const interval = employee.reviewIntervalMonths ? String(employee.reviewIntervalMonths) : '';
    const autoNext = computeNextReviewDate(today, employee.reviewIntervalMonths) || '';

    setOutcome('approved_raise');
    setReviewDate(today);
    setEffectiveDate(defaultEff);
    setNewPay(currentEffective);
    setIntervalStr(interval);
    setNextReviewDate(autoNext);
    setReason('');
    setFormError('');
  }, [open, employee, empReviews]);

  if (!employee) return null;

  const isMonthly = employee.type === 'monthly';
  const unitLabel = isMonthly ? 'บาท/เดือน' : 'บาท/วัน';
  const numericNewPay = outcome === 'approved_raise' ? Number(newPay) || 0 : baselinePay;
  const delta = Math.round((numericNewPay - baselinePay) * 100) / 100;
  const deltaPercent = baselinePay > 0 ? Math.round((delta / baselinePay) * 1000) / 10 : 0;

  const handleReviewDateChange = (nextDate: string) => {
    setReviewDate(nextDate);
    if (intervalStr) {
      const computed = computeNextReviewDate(nextDate, Number(intervalStr));
      if (computed) setNextReviewDate(computed);
    }
  };

  const handleIntervalChange = (nextInterval: string) => {
    setIntervalStr(nextInterval);
    if (nextInterval) {
      const computed = computeNextReviewDate(reviewDate, Number(nextInterval));
      if (computed) setNextReviewDate(computed);
    }
  };

  const handleOutcomeChange = (next: SalaryReviewOutcome) => {
    setOutcome(next);
    setFormError('');
    if (next === 'deferred') {
      const anchor = employee.nextReviewDate || reviewDate;
      setNextReviewDate(addMonthsIso(anchor, 3));
    } else if (intervalStr) {
      const computed = computeNextReviewDate(reviewDate, Number(intervalStr));
      if (computed) setNextReviewDate(computed);
    }
  };

  const applyQuickDelta = (addAmount: number) => {
    setNewPay(Math.max(0, Math.round((baselinePay + addAmount) * 100) / 100));
  };

  const applyQuickPercent = (pct: number) => {
    const raw = baselinePay * (1 + pct / 100);
    setNewPay(Math.round(raw));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (outcome === 'approved_raise' && (newPay === '' || Number(newPay) <= 0)) {
      setFormError('กรุณาระบุเงินเดือน/ค่าแรงใหม่ที่มากกว่า 0');
      return;
    }
    const parsedInterval = intervalStr ? Number(intervalStr) : null;
    await onSubmit({
      reviewDate: reviewDate || localTodayIso(),
      effectiveDate: outcome === 'approved_raise' ? effectiveDate || reviewDate : reviewDate,
      outcome,
      newPay: outcome === 'approved_raise' ? Number(newPay) : baselinePay,
      reviewIntervalMonths:
        parsedInterval && parsedInterval > 0 ? Math.trunc(parsedInterval) : null,
      nextReviewDate: nextReviewDate.trim() || null,
      reason: reason.trim(),
    });
  };

  return (
    <Modal
      open={open}
      size="lg"
      title={`พิจารณา / บันทึกขึ้นเงินเดือน — ${employee.name}`}
      onClose={() => !busy && onClose()}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            ยกเลิก
          </Button>
          <Button type="submit" form="salary-review-form" disabled={busy}>
            {busy ? 'กำลังบันทึก…' : 'บันทึกผลการพิจารณา'}
          </Button>
        </>
      }
    >
      <form id="salary-review-form" className="space-y-4" onSubmit={handleSubmit}>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-slate-50 px-3.5 py-2.5 text-xs">
          <div>
            <span className="font-semibold text-ink">{employee.name}</span>
            <span className="ml-2 text-muted">({EMPLOYEE_TYPE_LABEL[employee.type]})</span>
            <div className="mt-0.5 text-muted">
              รอบปัจจุบัน: {formatReviewIntervalLabel(employee.reviewIntervalMonths)}
              {employee.nextReviewDate
                ? ` · กำหนดรอบ ${formatThaiShortDate(employee.nextReviewDate)}`
                : ''}
            </div>
          </div>
          <div className="text-right">
            <div className="text-muted">อัตราฐานเดิม</div>
            <div className="text-sm font-semibold tabular-nums text-ink">
              {formatMoney(baselinePay)} {unitLabel}
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-medium text-ink">ผลการพิจารณา</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {(['approved_raise', 'no_change', 'deferred'] as const).map((opt) => {
              const active = outcome === opt;
              const desc =
                opt === 'approved_raise'
                  ? 'ปรับอัตราใหม่ตามวันที่มีผล'
                  : opt === 'no_change'
                    ? 'คงอัตราเดิมและเลื่อนรอบถัดไป'
                    : 'ยังไม่อนุมัติ ขอเลื่อนวันพิจารณา';
              return (
                <button
                  key={opt}
                  type="button"
                  disabled={busy}
                  onClick={() => handleOutcomeChange(opt)}
                  className={`cursor-pointer rounded-lg border px-3 py-2.5 text-left transition-colors ${
                    active
                      ? 'border-accent bg-sky-50/70 text-ink ring-1 ring-accent'
                      : 'border-border bg-white text-muted hover:border-slate-300'
                  }`}
                >
                  <div className="text-sm font-semibold text-ink">
                    {SALARY_REVIEW_OUTCOME_LABEL[opt]}
                  </div>
                  <div className="mt-0.5 text-[11px] text-muted">{desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        {outcome === 'approved_raise' ? (
          <div className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/40 p-3.5">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                id="srev-new-pay"
                label={isMonthly ? 'เงินเดือนใหม่ (บาท/เดือน)' : 'ค่าแรงใหม่ (บาท/วัน)'}
              >
                <MoneyInput
                  id="srev-new-pay"
                  value={newPay}
                  onValueChange={setNewPay}
                  disabled={busy}
                  required
                />
              </Field>
              <Field
                id="srev-effective-date"
                label="วันที่มีผลบังคับใช้"
                hint={
                  isMonthly
                    ? 'เดือนก่อนหน้าวันที่มีผลจะยังคงใช้ฐานเดิม ไม่เปลี่ยนแปลงย้อนหลัง'
                    : 'มีผลกับวันทำงานตั้งแต่วันนี้เป็นต้นไป'
                }
              >
                <Input
                  id="srev-effective-date"
                  type="date"
                  value={effectiveDate}
                  disabled={busy}
                  onChange={(e) => setEffectiveDate(e.target.value)}
                  required
                />
              </Field>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted">ปรับด่วน:</span>
              {isMonthly ? (
                <>
                  {[500, 1000, 2000, 3000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      disabled={busy}
                      onClick={() => applyQuickDelta(amt)}
                      className="cursor-pointer rounded-full border border-emerald-300 bg-white px-2.5 py-0.5 text-xs font-medium text-emerald-900 hover:bg-emerald-50"
                    >
                      +{formatMoney(amt)}
                    </button>
                  ))}
                  {[5, 10].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      disabled={busy}
                      onClick={() => applyQuickPercent(pct)}
                      className="cursor-pointer rounded-full border border-sky-300 bg-white px-2.5 py-0.5 text-xs font-medium text-sky-900 hover:bg-sky-50"
                    >
                      +{pct}%
                    </button>
                  ))}
                </>
              ) : (
                [20, 50, 100].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    disabled={busy}
                    onClick={() => applyQuickDelta(amt)}
                    className="cursor-pointer rounded-full border border-emerald-300 bg-white px-2.5 py-0.5 text-xs font-medium text-emerald-900 hover:bg-emerald-50"
                  >
                    +{amt} บ./วัน
                  </button>
                ))
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-200/70 pt-2 text-xs">
              <span className="text-muted">ส่วนต่างที่ปรับ:</span>
              <span
                className={`font-semibold tabular-nums ${
                  delta > 0 ? 'text-emerald-800' : delta < 0 ? 'text-destructive' : 'text-muted'
                }`}
              >
                {delta > 0 ? `+${formatMoney(delta)}` : formatMoney(delta)} บาท
                {baselinePay > 0 ? ` (${delta > 0 ? '+' : ''}${deltaPercent}%)` : ''}
                {effectiveDate ? ` · มีผล ${formatThaiShortDate(effectiveDate)}` : ''}
              </span>
            </div>
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-3">
          <Field id="srev-review-date" label="วันที่พิจารณา">
            <Input
              id="srev-review-date"
              type="date"
              value={reviewDate}
              disabled={busy}
              onChange={(e) => handleReviewDateChange(e.target.value)}
              required
            />
          </Field>
          <Field id="srev-interval" label="รอบพิจารณาถัดไป">
            <Select
              id="srev-interval"
              value={intervalStr}
              disabled={busy}
              onChange={(e) => handleIntervalChange(e.target.value)}
            >
              {INTERVAL_PRESETS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
              {intervalStr && !INTERVAL_PRESETS.some((o) => o.value === intervalStr) ? (
                <option value={intervalStr}>ทุก {intervalStr} เดือน</option>
              ) : null}
            </Select>
          </Field>
          <Field id="srev-next-date" label="วันครบรอบพิจารณาถัดไป">
            <Input
              id="srev-next-date"
              type="date"
              value={nextReviewDate}
              disabled={busy}
              onChange={(e) => setNextReviewDate(e.target.value)}
            />
          </Field>
        </div>

        <Field id="srev-reason" label="เหตุผล / หมายเหตุการพิจารณา">
          <Input
            id="srev-reason"
            value={reason}
            disabled={busy}
            onChange={(e) => setReason(e.target.value)}
            placeholder="เช่น ผ่านทดลองงาน 3 เดือน / ปรับประจำปีตามผลงาน / เลื่อนพิจารณาอีก 3 เดือน"
          />
        </Field>

        {formError ? <p className="text-xs font-medium text-destructive">{formError}</p> : null}
      </form>
    </Modal>
  );
}
