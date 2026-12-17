import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { recordAuditLog } from '../data/auditLogs';
import { listEmployees } from '../data/employees';
import {
  deleteSalaryAdvance,
  listSalaryAdvances,
  saveSalaryAdvance,
} from '../data/salaryAdvances';
import { diffFields } from '../lib/auditLog';
import {
  collectMonthKeys,
  currentMonthKey,
  defaultActiveMonth,
  defaultDateForMonth,
  formatMonthLabel,
  formatThaiShortDate,
  isMonthKey,
  shiftMonth,
} from '../lib/ledgerMonth';
import { sortEmployeesDriversLast } from '../lib/workSchedule';
import type { FaEmployee, FaSalaryAdvance, PaymentChannel } from '../types';
import { EMPLOYEE_TYPE_LABEL, formatMoney, PAYMENT_CHANNEL_LABEL } from '../types';
import Button from './ui/Button';
import Card from './ui/Card';
import DataTable, { Column } from './ui/DataTable';
import Field from './ui/Field';
import Input from './ui/Input';
import Modal from './ui/Modal';
import MoneyInput from './ui/MoneyInput';
import Select from './ui/Select';

type Props = {
  onError: (message: string) => void;
  reloadToken?: number;
  onChanged?: () => void;
};

export default function SalaryAdvancesPanel({ onError, reloadToken = 0, onChanged }: Props) {
  const [rows, setRows] = useState<FaSalaryAdvance[]>([]);
  const [employees, setEmployees] = useState<FaEmployee[]>([]);
  const [monthKey, setMonthKey] = useState(() => currentMonthKey());
  const monthResolvedRef = useRef(false);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<FaSalaryAdvance | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState('');

  const [advanceDate, setAdvanceDate] = useState(() => defaultDateForMonth(currentMonthKey()));
  const [employeeId, setEmployeeId] = useState('');
  const [amount, setAmount] = useState<number | ''>('');
  const [paymentChannel, setPaymentChannel] = useState<PaymentChannel>('bank');
  const [notes, setNotes] = useState('');

  const monthOptions = useMemo(
    () => collectMonthKeys(rows.map((r) => r.advanceDate), currentMonthKey()),
    [rows],
  );

  const monthRows = useMemo(
    () => rows.filter((r) => r.advanceDate.startsWith(monthKey)),
    [rows, monthKey],
  );

  const monthTotal = useMemo(
    () => monthRows.reduce((s, r) => s + (Number(r.amount) || 0), 0),
    [monthRows],
  );

  const reload = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) setLoading(true);
      try {
        const [a, e] = await Promise.all([listSalaryAdvances(), listEmployees()]);
        const sortedEmps = sortEmployeesDriversLast(e);
        setRows(a);
        setEmployees(sortedEmps);
        setEmployeeId((prev) =>
          prev && sortedEmps.some((emp) => emp.id === prev) ? prev : sortedEmps[0]?.id || '',
        );
        if (!monthResolvedRef.current) {
          monthResolvedRef.current = true;
          const dates = a.map((x) => x.advanceDate);
          setMonthKey((prev) =>
            a.some((x) => x.advanceDate.startsWith(prev))
              ? prev
              : defaultActiveMonth(dates, currentMonthKey()),
          );
        }
      } catch (err) {
        onError(err instanceof Error ? err.message : 'โหลดรายการเบิกไม่สำเร็จ');
      } finally {
        if (!opts?.silent) setLoading(false);
      }
    },
    [onError],
  );

  useEffect(() => {
    void reload({ silent: monthResolvedRef.current });
  }, [reload, reloadToken]);

  const onMonthChange = (value: string) => {
    if (!isMonthKey(value)) return;
    monthResolvedRef.current = true;
    setMonthKey(value);
  };

  const openCreate = () => {
    setEditing(null);
    setAdvanceDate(defaultDateForMonth(monthKey));
    setEmployeeId((prev) =>
      prev && employees.some((emp) => emp.id === prev) ? prev : employees[0]?.id || '',
    );
    setAmount('');
    setPaymentChannel('bank');
    setNotes('');
    setFormError('');
    setOpen(true);
  };

  const openEdit = (row: FaSalaryAdvance) => {
    setEditing(row);
    setAdvanceDate(row.advanceDate);
    setEmployeeId(row.employeeId);
    setAmount(row.amount);
    setPaymentChannel(
      row.paymentChannel === 'cash' || (!row.paymentChannel && (row.notes || '').includes('เงินสด'))
        ? 'cash'
        : 'bank',
    );
    setNotes(row.notes || '');
    setFormError('');
    setOpen(true);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const matchedEmp = employees.find((x) => x.id === employeeId);
    const targetEmp =
      matchedEmp ||
      (editing && editing.employeeId === employeeId
        ? { id: editing.employeeId, name: editing.employeeName }
        : null);

    if (!advanceDate) {
      setFormError('กรุณาระบุวันที่เบิก');
      return;
    }
    if (!targetEmp) {
      setFormError('กรุณาเลือกรายชื่อคนเบิก');
      return;
    }
    const amt = Number(amount);
    if (amount === '' || !Number.isFinite(amt) || amt <= 0) {
      setFormError('กรุณาระบุจำนวนเงินที่เบิกมากกว่า 0');
      return;
    }

    setBusy(true);
    setFormError('');
    onError('');
    try {
      const savedAdvance = await saveSalaryAdvance({
        id: editing?.id,
        advanceDate,
        employeeId: targetEmp.id,
        employeeName: targetEmp.name,
        amount: amt,
        notes,
        paymentChannel,
      });
      void recordAuditLog({
        module: 'payroll',
        operation: editing ? 'update' : 'create',
        entityLabel: `เบิกเงินล่วงหน้า ${targetEmp.name} (${advanceDate})`,
        entityId: savedAdvance.id,
        changes: diffFields([
          { label: 'รายชื่อผู้เบิก', before: editing?.employeeName, after: targetEmp.name },
          { label: 'วันที่เบิก', before: editing?.advanceDate, after: advanceDate },
          { label: 'จำนวนเงิน (บาท)', before: editing?.amount, after: amt },
          { label: 'หมายเหตุ', before: editing?.notes, after: notes },
        ]),
      });
      const savedMonth = advanceDate.slice(0, 7);
      if (isMonthKey(savedMonth)) {
        monthResolvedRef.current = true;
        setMonthKey(savedMonth);
      }
      setMessage(
        editing
          ? `แก้ไขรายการเบิกของ ${targetEmp.name} (${formatMoney(amt)} บาท) วันที่ ${formatThaiShortDate(advanceDate)} แล้ว`
          : `บันทึกเบิกเงินของ ${targetEmp.name} (${formatMoney(amt)} บาท) วันที่ ${formatThaiShortDate(advanceDate)} แล้ว`,
      );
      setOpen(false);
      setEditing(null);
      setAmount('');
      setNotes('');
      await reload({ silent: true });
      onChanged?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'บันทึกเบิกไม่สำเร็จ';
      setFormError(msg);
      onError(msg);
    } finally {
      setBusy(false);
    }
  };

  const onDelete = async (row: FaSalaryAdvance) => {
    const ok = window.confirm(
      `ลบรายการเบิกของ ${row.employeeName} วันที่ ${formatThaiShortDate(row.advanceDate)}?`,
    );
    if (!ok) return;
    try {
      await deleteSalaryAdvance(row.id);
      void recordAuditLog({
        module: 'payroll',
        operation: 'delete',
        entityLabel: `เบิกเงินล่วงหน้า ${row.employeeName} (${row.advanceDate})`,
        entityId: row.id,
        changes: diffFields([
          { label: 'จำนวนเงิน (บาท)', before: row.amount, after: null },
          { label: 'หมายเหตุ', before: row.notes, after: null },
        ]),
      });
      setMessage(
        `ลบรายการเบิกของ ${row.employeeName} วันที่ ${formatThaiShortDate(row.advanceDate)} แล้ว`,
      );
      await reload({ silent: true });
      onChanged?.();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ลบรายการเบิกไม่สำเร็จ');
    }
  };

  const columns: Column<FaSalaryAdvance>[] = [
    {
      key: 'date',
      header: 'วันที่เบิก',
      className: 'whitespace-nowrap tabular-nums',
      render: (r) => formatThaiShortDate(r.advanceDate),
    },
    {
      key: 'name',
      header: 'รายชื่อคนเบิก',
      render: (r) => r.employeeName,
    },
    {
      key: 'amount',
      header: 'จำนวนเงินที่เบิก',
      className: 'text-right tabular-nums font-medium',
      render: (r) => formatMoney(r.amount),
    },
    {
      key: 'channel',
      header: 'ช่องทางจ่าย',
      className: 'whitespace-nowrap',
      render: (r) => {
        const ch: PaymentChannel =
          r.paymentChannel === 'cash' || (!r.paymentChannel && (r.notes || '').includes('เงินสด'))
            ? 'cash'
            : 'bank';
        return (
          <span
            className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${
              ch === 'cash'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-sky-200 bg-sky-50 text-sky-800'
            }`}
          >
            {PAYMENT_CHANNEL_LABEL[ch]}
          </span>
        );
      },
    },
    {
      key: 'notes',
      header: 'หมายเหตุ',
      render: (r) => r.notes || '—',
    },
    {
      key: 'actions',
      header: '',
      render: (r) => (
        <div className="flex justify-end gap-1">
          <Button
            variant="ghost"
            className="min-h-9 px-2"
            aria-label={`แก้ไขรายการเบิก ${r.employeeName}`}
            onClick={() => openEdit(r)}
          >
            แก้ไข
          </Button>
          <Button
            variant="ghost"
            className="min-h-9 px-2 text-destructive"
            aria-label={`ลบรายการเบิก ${r.employeeName}`}
            onClick={() => void onDelete(r)}
          >
            ลบ
          </Button>
        </div>
      ),
    },
  ];

  const editingEmployeeMissing =
    editing && !employees.some((emp) => emp.id === editing.employeeId);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Card className="min-w-0 flex-1 p-3 sm:px-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex w-full items-center gap-1.5 sm:inline-flex sm:w-auto">
              <Button
                type="button"
                variant="secondary"
                className="min-h-11 min-w-11 shrink-0 px-0 sm:min-h-10 sm:min-w-10"
                aria-label="เดือนก่อน"
                onClick={() => onMonthChange(shiftMonth(monthKey, -1))}
              >
                ‹
              </Button>
              <Select
                className="min-h-11 min-w-0 flex-1 py-2 font-medium sm:min-h-10 sm:w-auto sm:flex-initial sm:min-w-[10.5rem]"
                value={monthKey}
                onChange={(e) => onMonthChange(e.target.value)}
                aria-label="เดือนรายการเบิก"
              >
                {!monthOptions.includes(monthKey) ? (
                  <option value={monthKey}>{formatMonthLabel(monthKey)}</option>
                ) : null}
                {monthOptions.map((m) => (
                  <option key={m} value={m}>
                    {formatMonthLabel(m)}
                  </option>
                ))}
              </Select>
              <Button
                type="button"
                variant="secondary"
                className="min-h-11 min-w-11 shrink-0 px-0 sm:min-h-10 sm:min-w-10"
                aria-label="เดือนถัดไป"
                disabled={
                  shiftMonth(monthKey, 1) > currentMonthKey() &&
                  !monthOptions.includes(shiftMonth(monthKey, 1))
                }
                onClick={() => onMonthChange(shiftMonth(monthKey, 1))}
              >
                ›
              </Button>
            </div>
            <p className="text-sm text-muted">
              รวมเบิกเดือนนี้:{' '}
              <span className="font-semibold tabular-nums text-ink">{formatMoney(monthTotal)}</span> บาท ·{' '}
              {monthRows.length} รายการ
            </p>
          </div>
        </Card>
        <Button onClick={openCreate}>บันทึกเบิกเงิน</Button>
      </div>

      {message ? (
        <p role="status" className="text-sm text-accent">
          {message}
        </p>
      ) : null}

      {loading ? (
        <p className="text-sm text-muted">กำลังโหลด…</p>
      ) : (
        <DataTable
          columns={columns}
          rows={monthRows}
          rowKey={(r) => r.id}
          emptyText="ยังไม่มีรายการเบิกในเดือนนี้"
        />
      )}

      <Modal
        open={open}
        title={editing ? 'แก้ไขรายการเบิกเงิน' : 'บันทึกรายการเบิกเงิน'}
        onClose={() => !busy && setOpen(false)}
        footer={
          <>
            <Button variant="secondary" disabled={busy} onClick={() => setOpen(false)}>
              ยกเลิก
            </Button>
            <Button type="submit" form="adv-form" disabled={busy}>
              {editing ? 'บันทึกการแก้ไข' : 'บันทึก'}
            </Button>
          </>
        }
      >
        <form id="adv-form" className="space-y-4" onSubmit={submit} noValidate>
          {formError ? (
            <p role="alert" className="text-sm text-destructive">
              {formError}
            </p>
          ) : null}
          <Field id="adv-date" label="วันที่เบิก">
            <Input
              id="adv-date"
              type="date"
              value={advanceDate}
              onChange={(e) => setAdvanceDate(e.target.value)}
              required
            />
          </Field>
          <Field id="adv-emp" label="รายชื่อคนเบิก">
            <Select
              id="adv-emp"
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              required
            >
              {employees.length === 0 && !editingEmployeeMissing ? (
                <option value="">ยังไม่มีพนักงาน — เพิ่มในตารางการทำงานก่อน</option>
              ) : (
                <>
                  {editingEmployeeMissing ? (
                    <option value={editing.employeeId}>{editing.employeeName} (ปิดใช้)</option>
                  ) : null}
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({EMPLOYEE_TYPE_LABEL[emp.type]})
                    </option>
                  ))}
                </>
              )}
            </Select>
          </Field>
          <Field id="adv-amt" label="จำนวนเงินที่เบิก (บาท)">
            <MoneyInput id="adv-amt" value={amount} onValueChange={setAmount} required />
          </Field>
          <Field id="adv-channel" label="ช่องทางจ่าย">
            <Select
              id="adv-channel"
              value={paymentChannel}
              onChange={(e) => setPaymentChannel(e.target.value as PaymentChannel)}
            >
              <option value="bank">บัญชีธนาคาร</option>
              <option value="cash">เงินสด</option>
            </Select>
          </Field>
          <Field id="adv-notes" label="หมายเหตุ">
            <Input id="adv-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
