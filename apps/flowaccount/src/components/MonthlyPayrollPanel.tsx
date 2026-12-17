import { useMemo } from 'react';
import { Banknote, Landmark } from 'lucide-react';
import {
  calcMonthlyPeriodTotals,
  normalizePaidBy,
  normalizePaymentMethod,
  parseMonthlyPeriodMeta,
  resolvePaymentMethod,
  serializeMonthlyPeriodMeta,
  summarizeMonthlyPaidBy,
  summarizePayrollPaymentMethods,
  type MonthlyPeriodMeta,
} from '../lib/payrollMeta';
import { formatMonthLabel } from '../lib/ledgerMonth';
import type {
  FaEmployee,
  FaSalaryAdvance,
  FaWorkPeriodSummary,
  LedgerPaidBy,
  PayrollPaymentMethod,
} from '../types';
import { formatMoney, LEDGER_PAID_BY_LABEL, PAYROLL_PAYMENT_METHOD_LABEL } from '../types';
import Card from './ui/Card';

const PAID_BY_OPTIONS: ReadonlyArray<{ value: '' | LedgerPaidBy; label: string }> = [
  { value: '', label: 'ไม่ระบุ' },
  { value: 'A', label: `ฝ่าย ${LEDGER_PAID_BY_LABEL.A}` },
  { value: 'B', label: `ฝ่าย ${LEDGER_PAID_BY_LABEL.B}` },
  { value: 'AB', label: `ฝ่าย ${LEDGER_PAID_BY_LABEL.AB}` },
];

const PAYMENT_METHOD_OPTIONS: ReadonlyArray<{ value: '' | PayrollPaymentMethod; label: string }> = [
  { value: '', label: 'ไม่ระบุ' },
  { value: 'cash', label: PAYROLL_PAYMENT_METHOD_LABEL.cash },
  { value: 'transfer', label: PAYROLL_PAYMENT_METHOD_LABEL.transfer },
];

type Props = {
  monthKey: string;
  employees: FaEmployee[];
  summaries: FaWorkPeriodSummary[];
  advances: FaSalaryAdvance[];
  busy: boolean;
  paymentDefaults?: ReadonlyMap<string, PayrollPaymentMethod>;
  onSaveSummary: (emp: FaEmployee, patch: { paid?: boolean; notes?: string }) => Promise<void>;
  onChangePaymentMethod?: (emp: FaEmployee, next: PayrollPaymentMethod | null) => Promise<void>;
  onDeleteEmployee: (emp: FaEmployee) => Promise<void>;
  onOpenSlip: (empId: string) => void;
  onOpenPaymentSummary?: () => void;
};

export default function MonthlyPayrollPanel({
  monthKey,
  employees,
  summaries,
  advances,
  busy,
  paymentDefaults,
  onSaveSummary,
  onChangePaymentMethod,
  onDeleteEmployee,
  onOpenSlip,
  onOpenPaymentSummary,
}: Props) {
  const summaryMap = useMemo(() => new Map(summaries.map((s) => [s.employeeId, s])), [summaries]);

  const advanceByEmp = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of advances) {
      if (!a.advanceDate.startsWith(monthKey)) continue;
      map.set(a.employeeId, (map.get(a.employeeId) || 0) + (Number(a.amount) || 0));
    }
    return map;
  }, [advances, monthKey]);

  const rows = useMemo(
    () =>
      employees.map((emp, index) => {
        const summary = summaryMap.get(emp.id);
        const meta = parseMonthlyPeriodMeta(summary?.notes);
        const paymentMethod = resolvePaymentMethod(meta.paymentMethod, paymentDefaults?.get(emp.id));
        const advance = advanceByEmp.get(emp.id) || 0;
        const totals = calcMonthlyPeriodTotals({
          basePay: emp.basePay,
          meta,
          specialAmount: summary?.specialAmount || 0,
          advanceAmount: advance,
        });
        return { index: index + 1, emp, summary, meta, paymentMethod, totals };
      }),
    [employees, summaryMap, paymentDefaults, advanceByEmp],
  );

  const grand = useMemo(
    () =>
      rows.reduce(
        (acc, r) => ({
          basePay: acc.basePay + r.totals.basePay,
          positionAllowance: acc.positionAllowance + r.totals.positionAllowance,
          otAmount: acc.otAmount + r.totals.otAmount,
          otherIncome: acc.otherIncome + r.totals.otherIncome,
          totalEarnings: acc.totalEarnings + r.totals.totalEarnings,
          advanceAmount: acc.advanceAmount + r.totals.advanceAmount,
          netPay: acc.netPay + r.totals.netPay,
        }),
        {
          basePay: 0,
          positionAllowance: 0,
          otAmount: 0,
          otherIncome: 0,
          totalEarnings: 0,
          advanceAmount: 0,
          netPay: 0,
        },
      ),
    [rows],
  );

  const paidBySummary = useMemo(
    () =>
      summarizeMonthlyPaidBy(
        rows.map((r) => ({
          paidBy: r.meta.paidBy ?? null,
          totalEarnings: r.totals.totalEarnings,
          netPay: r.totals.netPay,
        })),
      ),
    [rows],
  );

  const paymentSummary = useMemo(
    () =>
      summarizePayrollPaymentMethods(
        rows.map((r) => ({
          key: `monthly:${r.emp.id}`,
          employeeId: r.emp.id,
          name: r.emp.name,
          groupLabel: r.meta.position || 'พนักงานรายเดือน',
          periodKind: 'monthly' as const,
          paymentMethod: r.paymentMethod,
          totalEarnings: r.totals.totalEarnings,
          advanceAmount: r.totals.advanceAmount,
          netPay: r.totals.netPay,
          paid: !!r.summary?.paid,
        })),
      ),
    [rows],
  );

  const hasAssignedParty =
    paidBySummary.countA > 0 || paidBySummary.countB > 0 || paidBySummary.countAB > 0;

  const updateMeta = (emp: FaEmployee, current: MonthlyPeriodMeta, patch: Partial<MonthlyPeriodMeta>) => {
    const next: MonthlyPeriodMeta = { ...current, ...patch };
    void onSaveSummary(emp, { notes: serializeMonthlyPeriodMeta(next) });
  };

  if (employees.length === 0) {
    return (
      <Card className="p-4">
        <p className="text-sm text-muted">ยังไม่มีพนักงานรายเดือน — กด “เพิ่มรายชื่อ” เพื่อเริ่มต้น</p>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-3">
          <p className="text-xs text-muted">จำนวนพนักงานประจำ · {formatMonthLabel(monthKey)}</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-ink">{employees.length} คน</p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-muted">รวมเงินได้ทั้งสิ้น</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-ink">{formatMoney(grand.totalEarnings)} บาท</p>
          <p className="text-xs text-muted">
            ฐาน {formatMoney(grand.basePay)} + ตำแหน่ง {formatMoney(grand.positionAllowance)}
          </p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-muted">หักเบิกล่วงหน้า</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-ink">{formatMoney(grand.advanceAmount)} บาท</p>
        </Card>
        <Card className="border-emerald-200 bg-emerald-50/60 p-3">
          <p className="text-xs font-medium text-emerald-900">รวมจ่ายสุทธิทั้งสิ้น</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-ink">{formatMoney(grand.netPay)} บาท</p>
        </Card>
      </div>

      {/* Paying Party Summary (A / B / A และ B) */}
      <Card className="space-y-2.5 p-3.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-xs font-semibold text-ink">สรุปยอดเงินเดือนแยกตามฝ่ายที่ต้องจ่าย</p>
          <p className="text-xs text-muted">
            แยกยอดเข้าสมุดรายรับ-รายจ่าย, สรุปหมวดหมู่ และรายงานแยกทีมอัตโนมัติ (ฝ่าย A และ B แบ่งครึ่ง 50:50)
          </p>
        </div>

        {!hasAssignedParty ? (
          <p className="text-xs text-muted">
            ยังไม่ได้กำหนดฝ่ายที่ต้องจ่ายในเดือนนี้ — เลือกฝ่าย A, B หรือ A และ B ในคอลัมน์ “ฝ่ายที่ต้องจ่าย” ของตารางด้านล่าง
          </p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-md border border-border bg-slate-50/70 px-3 py-2">
                <p className="text-xs text-muted">ฝ่าย A ({paidBySummary.countA} คน)</p>
                <p className="mt-0.5 text-base font-semibold tabular-nums text-ink">
                  {formatMoney(paidBySummary.A)} บาท
                </p>
              </div>
              <div className="rounded-md border border-border bg-slate-50/70 px-3 py-2">
                <p className="text-xs text-muted">ฝ่าย B ({paidBySummary.countB} คน)</p>
                <p className="mt-0.5 text-base font-semibold tabular-nums text-ink">
                  {formatMoney(paidBySummary.B)} บาท
                </p>
              </div>
              <div className="rounded-md border border-border bg-slate-50/70 px-3 py-2">
                <p className="text-xs text-muted">ฝ่าย A และ B ({paidBySummary.countAB} คน)</p>
                <p className="mt-0.5 text-base font-semibold tabular-nums text-ink">
                  {formatMoney(paidBySummary.AB)} บาท
                </p>
                {paidBySummary.AB > 0 ? (
                  <p className="text-[11px] tabular-nums text-muted">
                    แบ่งฝ่ายละ {formatMoney(paidBySummary.AB / 2)} บาท
                  </p>
                ) : null}
              </div>
              <div className="rounded-md border border-sky-200 bg-sky-50/60 px-3 py-2">
                <p className="text-xs font-medium text-sky-900">ยอดรับผิดชอบสุทธิ (หลังแบ่งครึ่ง)</p>
                <p className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
                  ฝ่าย A {formatMoney(paidBySummary.shareA)} · ฝ่าย B {formatMoney(paidBySummary.shareB)} บาท
                </p>
                {grand.advanceAmount > 0 ? (
                  <p className="mt-0.5 text-[11px] tabular-nums text-muted">
                    โอนจ่ายหลังหักเบิก: A {formatMoney(paidBySummary.shareNetA)} · B{' '}
                    {formatMoney(paidBySummary.shareNetB)}
                  </p>
                ) : null}
              </div>
            </div>
            {paidBySummary.countUnset > 0 ? (
              <p className="text-xs tabular-nums text-muted">
                ยังไม่ระบุฝ่าย {paidBySummary.countUnset} คน ({formatMoney(paidBySummary.unset)} บาท)
              </p>
            ) : null}
          </>
        )}
      </Card>

      {/* Cash / Bank Transfer Summary for Monthly Staff */}
      <Card className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-semibold text-ink">ช่องทางรับเงิน (สุทธิ):</span>
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-medium tabular-nums text-emerald-900">
            <Banknote size={13} aria-hidden />
            เงินสด {paymentSummary.cash.count} คน · {formatMoney(paymentSummary.cash.totalNetPay)} บาท
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 font-medium tabular-nums text-sky-900">
            <Landmark size={13} aria-hidden />
            เงินโอน {paymentSummary.transfer.count} คน · {formatMoney(paymentSummary.transfer.totalNetPay)} บาท
          </span>
          {paymentSummary.unset.count > 0 ? (
            <span className="tabular-nums text-amber-800">
              ยังไม่ระบุ {paymentSummary.unset.count} คน ({formatMoney(paymentSummary.unset.totalNetPay)} บาท)
            </span>
          ) : null}
        </div>
        {onOpenPaymentSummary ? (
          <button
            type="button"
            onClick={onOpenPaymentSummary}
            className="font-medium text-accent hover:underline"
          >
            เปิดสรุปเตรียมเงินสด / โอนทั้งหมด →
          </button>
        ) : null}
      </Card>

      <div className="overflow-x-auto rounded-lg border border-border bg-white">
        <table className="min-w-full border-collapse text-left text-xs sm:text-sm">
          <thead>
            <tr className="bg-slate-100 text-xs text-ink">
              <th className="px-2 py-2.5 text-center font-medium">ลำดับ</th>
              <th className="px-2 py-2.5 text-center font-medium whitespace-nowrap">จ่ายแล้ว</th>
              <th
                className="px-2 py-2.5 text-center font-medium whitespace-nowrap"
                title="ภายนอก/พี่กั้งจ่ายตรง ไม่หักยอดในหน้ารายรับ-รายจ่าย (ยังเก็บต้นทุนในหน้าบัญชีบริษัท)"
              >
                จ่ายตรง
              </th>
              <th className="md:sticky md:left-0 md:z-10 bg-slate-100 px-3 py-2.5 font-medium">ชื่อ - สกุล</th>
              <th className="px-2 py-2.5 font-medium">ตำแหน่ง</th>
              <th className="px-2 py-2.5 text-right font-medium">เงินเดือนพื้นฐาน</th>
              <th className="px-2 py-2.5 text-right font-medium">ค่าตำแหน่ง</th>
              <th className="px-2 py-2.5 text-right font-medium">OT</th>
              <th className="px-2 py-2.5 text-right font-medium">เงินได้อื่นๆ</th>
              <th className="px-2 py-2.5 text-right font-medium">รวมเงินได้</th>
              <th className="px-2 py-2.5 text-right font-medium">หักเบิกล่วงหน้า</th>
              <th className="bg-emerald-50 px-2 py-2.5 text-right font-medium">รวมจ่ายสุทธิ</th>
              <th className="px-2 py-2.5 font-medium">รับเงิน</th>
              <th className="px-2 py-2.5 font-medium">ฝ่ายที่ต้องจ่าย</th>
              <th className="px-2 py-2.5 font-medium">หมายเหตุ</th>
              <th className="px-2 py-2.5 text-center font-medium">สลิป</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ index, emp, summary, meta, paymentMethod, totals }) => {
              const paidByVal = meta.paidBy ?? '';
              const payMethodVal = paymentMethod ?? '';
              return (
                <tr key={emp.id} className="border-t border-border hover:bg-slate-50/70">
                  <td className="px-2 py-2 text-center tabular-nums text-muted">{index}</td>
                  <td className="px-2 py-2 text-center">
                    <input
                      type="checkbox"
                      className="h-4 w-4 cursor-pointer accent-emerald-600 disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={busy}
                      checked={!!summary?.paid}
                      onChange={(e) => void onSaveSummary(emp, { paid: e.target.checked })}
                      aria-label={`จ่ายแล้ว ${emp.name}`}
                    />
                  </td>
                  <td className="px-2 py-2 text-center">
                    <input
                      type="checkbox"
                      className="h-4 w-4 cursor-pointer accent-amber-600 disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={busy}
                      checked={!!meta.directPaid}
                      onChange={(e) => updateMeta(emp, meta, { directPaid: e.target.checked })}
                      aria-label={`จ่ายตรง ${emp.name}`}
                      title="ติ๊กเมื่อภายนอก/พี่กั้งจ่ายตรง (ไม่หักยอดในหน้ารายรับ-รายจ่าย แต่ยังเก็บต้นทุนในหน้าบัญชีบริษัท)"
                    />
                  </td>
                  <td className="md:sticky md:left-0 md:z-10 whitespace-nowrap bg-white px-3 py-2 font-medium text-ink">
                    <div className="flex items-center gap-2">
                      <span>{emp.name}</span>
                      {meta.directPaid ? (
                        <span className="inline-block rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                          จ่ายตรง
                        </span>
                      ) : null}
                      <button
                        type="button"
                        className="text-xs text-destructive hover:underline disabled:opacity-50"
                        disabled={busy}
                        title="ลบออกจากเดือนนี้เท่านั้น"
                        aria-label={`ลบ ${emp.name} ออกจากเดือนนี้`}
                        onClick={() => void onDeleteEmployee(emp)}
                      >
                        ลบ
                      </button>
                    </div>
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="text"
                      disabled={busy}
                      className="w-40 rounded border border-border bg-white px-2 py-1 text-xs"
                      defaultValue={meta.position}
                      key={`pos-${emp.id}-${meta.position}`}
                      placeholder="ตำแหน่ง"
                      onBlur={(e) => {
                        if (e.target.value.trim() === meta.position) return;
                        updateMeta(emp, meta, { position: e.target.value });
                      }}
                    />
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatMoney(totals.basePay)}</td>
                  <td className="px-1.5 py-1.5">
                    <input
                      type="text"
                      inputMode="decimal"
                      disabled={busy}
                      className="w-24 rounded border border-border bg-white px-2 py-1 text-right text-xs tabular-nums"
                      defaultValue={meta.positionAllowance || ''}
                      key={`pa-${emp.id}-${meta.positionAllowance}`}
                      onBlur={(e) => {
                        const next = Number(String(e.target.value).replace(/,/g, '')) || 0;
                        if (next === meta.positionAllowance) return;
                        updateMeta(emp, meta, { positionAllowance: next });
                      }}
                    />
                  </td>
                  <td className="px-1.5 py-1.5">
                    <input
                      type="text"
                      inputMode="decimal"
                      disabled={busy}
                      className="w-20 rounded border border-border bg-white px-2 py-1 text-right text-xs tabular-nums"
                      defaultValue={meta.otAmount || ''}
                      key={`mot-${emp.id}-${meta.otAmount}`}
                      onBlur={(e) => {
                        const next = Number(String(e.target.value).replace(/,/g, '')) || 0;
                        if (next === meta.otAmount) return;
                        updateMeta(emp, meta, { otAmount: next });
                      }}
                    />
                  </td>
                  <td className="px-1.5 py-1.5">
                    <input
                      type="text"
                      inputMode="decimal"
                      disabled={busy}
                      className="w-20 rounded border border-border bg-white px-2 py-1 text-right text-xs tabular-nums"
                      defaultValue={meta.otherIncome || ''}
                      key={`moth-${emp.id}-${meta.otherIncome}`}
                      onBlur={(e) => {
                        const next = Number(String(e.target.value).replace(/,/g, '')) || 0;
                        if (next === meta.otherIncome) return;
                        updateMeta(emp, meta, { otherIncome: next });
                      }}
                    />
                  </td>
                  <td className="px-2 py-2 text-right font-medium tabular-nums">
                    {formatMoney(totals.totalEarnings)}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-muted">
                    {totals.advanceAmount > 0 ? formatMoney(totals.advanceAmount) : '—'}
                  </td>
                  <td className="bg-emerald-50/50 px-2 py-2 text-right font-semibold tabular-nums text-ink">
                    {formatMoney(totals.netPay)}
                  </td>
                  <td className="px-1.5 py-1.5">
                    <select
                      disabled={busy}
                      aria-label={`ช่องทางรับเงิน ${emp.name}`}
                      value={payMethodVal}
                      onChange={(e) => {
                        const next = normalizePaymentMethod(e.target.value);
                        if (next === paymentMethod) return;
                        if (onChangePaymentMethod) {
                          void onChangePaymentMethod(emp, next);
                        } else {
                          updateMeta(emp, meta, { paymentMethod: next });
                        }
                      }}
                      className={`w-24 rounded border px-2 py-1 text-xs transition-colors ${
                        payMethodVal === 'cash'
                          ? 'border-emerald-300 bg-emerald-50/70 font-medium text-emerald-900'
                          : payMethodVal === 'transfer'
                            ? 'border-sky-300 bg-sky-50/70 font-medium text-sky-900'
                            : 'border-border bg-white text-muted'
                      }`}
                    >
                      {PAYMENT_METHOD_OPTIONS.map((opt) => (
                        <option key={opt.value || 'none'} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-1.5 py-1.5">
                    <select
                      disabled={busy}
                      aria-label={`ฝ่ายที่ต้องจ่าย ${emp.name}`}
                      value={paidByVal}
                      onChange={(e) => {
                        const next = normalizePaidBy(e.target.value);
                        if (next === (meta.paidBy ?? null)) return;
                        updateMeta(emp, meta, { paidBy: next });
                      }}
                      className={`w-28 rounded border px-2 py-1 text-xs transition-colors ${
                        paidByVal
                          ? 'border-sky-300 bg-sky-50/70 font-medium text-sky-900'
                          : 'border-border bg-white text-muted'
                      }`}
                    >
                      {PAID_BY_OPTIONS.map((opt) => (
                        <option key={opt.value || 'none'} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-1.5 py-1.5">
                    <input
                      type="text"
                      disabled={busy}
                      className="w-28 rounded border border-border bg-white px-2 py-1 text-xs"
                      defaultValue={meta.note}
                      key={`mnote-${emp.id}-${meta.note}`}
                      onBlur={(e) => {
                        if (e.target.value.trim() === meta.note) return;
                        updateMeta(emp, meta, { note: e.target.value });
                      }}
                    />
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-center">
                    <button
                      type="button"
                      className="text-xs font-medium text-accent hover:underline"
                      onClick={() => onOpenSlip(emp.id)}
                    >
                      ดูสลิป
                    </button>
                  </td>
                </tr>
              );
            })}
            <tr className="border-t-2 border-border bg-orange-100/80 font-semibold text-ink">
              <td className="px-3 py-2.5" colSpan={5}>
                รวมทั้งหมด ({employees.length} คน)
              </td>
              <td className="px-2 py-2.5 text-right tabular-nums">{formatMoney(grand.basePay)}</td>
              <td className="px-2 py-2.5 text-right tabular-nums">{formatMoney(grand.positionAllowance)}</td>
              <td className="px-2 py-2.5 text-right tabular-nums">{formatMoney(grand.otAmount)}</td>
              <td className="px-2 py-2.5 text-right tabular-nums">{formatMoney(grand.otherIncome)}</td>
              <td className="px-2 py-2.5 text-right tabular-nums">{formatMoney(grand.totalEarnings)}</td>
              <td className="px-2 py-2.5 text-right tabular-nums">{formatMoney(grand.advanceAmount)}</td>
              <td className="px-2 py-2.5 text-right tabular-nums">{formatMoney(grand.netPay)}</td>
              <td colSpan={4} />
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
