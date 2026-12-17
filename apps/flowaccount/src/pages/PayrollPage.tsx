import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { History } from 'lucide-react';
import { calcPayrollTotal } from '../calc/payroll';
import { recordAuditLog } from '../data/auditLogs';
import { listCategories } from '../data/categories';
import { listEmployees } from '../data/employees';
import { createPayrollSlip, listPayrollSlips } from '../data/payroll';
import { diffFields } from '../lib/auditLog';
import { formatThaiShortDate, isMonthKey } from '../lib/ledgerMonth';
import { sortEmployeesDriversLast, type PayHalf } from '../lib/workSchedule';
import type { FaCategory, FaEmployee, FaPayrollSlip } from '../types';
import { EMPLOYEE_TYPE_LABEL, formatMoney } from '../types';
import { useAuth } from '../auth/AuthProvider';
import AuditLogModal from '../components/AuditLogModal';
import LivePayslipPanel, { type SlipMode } from '../components/LivePayslipPanel';
import SalaryAdvancesPanel from '../components/SalaryAdvancesPanel';
import WorkSchedulePanel from '../components/WorkSchedulePanel';
import Button from '../components/ui/Button';
import DataTable, { Column } from '../components/ui/DataTable';
import Field from '../components/ui/Field';
import Input from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import MoneyInput from '../components/ui/MoneyInput';
import Select from '../components/ui/Select';

const today = () => new Date().toISOString().slice(0, 10);

type MainTab = 'schedule' | 'advances' | 'slips';

export default function PayrollPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const urlMonth = searchParams.get('month') || '';
  const urlTab = searchParams.get('tab') || '';
  const initialMonthKey = isMonthKey(urlMonth) ? urlMonth : undefined;

  const [mainTab, setMainTab] = useState<MainTab>(() =>
    urlTab === 'advances' || urlTab === 'slips' ? urlTab : 'schedule',
  );
  const [empReloadToken, setEmpReloadToken] = useState(0);
  const [slipTarget, setSlipTarget] = useState<{
    mode: SlipMode;
    monthKey?: string;
    half: PayHalf;
    employeeId: string;
  }>({ mode: 'daily', monthKey: initialMonthKey, half: '1-15', employeeId: '' });

  const [slips, setSlips] = useState<FaPayrollSlip[]>([]);
  const [employees, setEmployees] = useState<FaEmployee[]>([]);
  const [categories, setCategories] = useState<FaCategory[]>([]);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);

  const [employeeId, setEmployeeId] = useState('');
  const [payDate, setPayDate] = useState(today());
  const [workDays, setWorkDays] = useState<number | ''>(0);
  const [otAmount, setOtAmount] = useState<number | ''>(0);
  const [specialAmount, setSpecialAmount] = useState<number | ''>(0);
  const [postToLedger, setPostToLedger] = useState(true);
  const [salaryCategoryId, setSalaryCategoryId] = useState('');

  const employee = useMemo(
    () => employees.find((e) => e.id === employeeId) || null,
    [employees, employeeId],
  );

  const previewTotal = useMemo(() => {
    if (!employee) return 0;
    return calcPayrollTotal({
      employeeType: employee.type,
      basePay: employee.basePay,
      workDays: Number(workDays) || 0,
      otAmount: Number(otAmount) || 0,
      specialAmount: Number(specialAmount) || 0,
    });
  }, [employee, workDays, otAmount, specialAmount]);

  const reload = useCallback(async () => {
    setError('');
    try {
      const [s, e, c] = await Promise.all([listPayrollSlips(), listEmployees(), listCategories()]);
      const sortedEmps = sortEmployeesDriversLast(e);
      setSlips(s);
      setEmployees(sortedEmps);
      const expenseCats = c.filter((x) => x.kind === 'expense' || x.kind === 'both');
      setCategories(expenseCats);
      const salary = expenseCats.find((x) => x.id === 'cat-salary') || expenseCats[0];
      if (salary) setSalaryCategoryId(salary.id);
      if (!employeeId && sortedEmps[0]) setEmployeeId(sortedEmps[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'โหลดไม่สำเร็จ');
    }
  }, [employeeId]);

  useEffect(() => {
    void reload();
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!employee) return;
    try {
      const slip = await createPayrollSlip({
        employee,
        payDate,
        workDays: Number(workDays) || 0,
        otAmount: Number(otAmount) || 0,
        specialAmount: Number(specialAmount) || 0,
        postToLedger,
        salaryCategoryId,
        createdBy: user?.username,
      });
      void recordAuditLog({
        module: 'payroll',
        operation: 'create',
        entityLabel: `สลิปเงินเดือนแยก ${employee.name} (${payDate})`,
        entityId: slip.id,
        actor: user,
        changes: diffFields([
          { label: 'วันทำงาน', before: null, after: Number(workDays) || 0 },
          { label: 'ค่า OT (บาท)', before: null, after: Number(otAmount) || 0 },
          { label: 'เงินพิเศษ (บาท)', before: null, after: Number(specialAmount) || 0 },
          { label: 'รวมสุทธิ (บาท)', before: null, after: slip.total },
        ]),
      });
      setOpen(false);
      await reload();
      window.open(`/payroll/${slip.id}/payslip`, '_blank');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  };

  const columns: Column<FaPayrollSlip>[] = [
    {
      key: 'date',
      header: 'วันที่จ่าย',
      className: 'whitespace-nowrap tabular-nums',
      render: (r) => formatThaiShortDate(r.payDate),
    },
    { key: 'name', header: 'พนักงาน', render: (r) => r.employeeName },
    {
      key: 'type',
      header: 'ประเภท',
      render: (r) => EMPLOYEE_TYPE_LABEL[r.employeeType],
    },
    {
      key: 'days',
      header: 'วันทำงาน',
      className: 'tabular-nums',
      render: (r) => r.workDays,
    },
    {
      key: 'total',
      header: 'รวม',
      className: 'text-right tabular-nums',
      render: (r) => formatMoney(r.total),
    },
    {
      key: 'actions',
      header: '',
      render: (r) => (
        <Link to={`/payroll/${r.id}/payslip`} className="text-sm text-accent hover:underline">
          เปิดสลิป
        </Link>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">เงินเดือนและค่าแรงพนักงาน</h2>
          <p className="mt-1 text-sm text-muted">
            ตารางคนงานรายวัน (งวด 1–15 / 16–สิ้นเดือน) · พนักงานประจำรายเดือน · รายการเบิกล่วงหน้า · และสลิปพร้อมพิมพ์
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => setAuditOpen(true)}>
            <History size={16} aria-hidden />
            ประวัติการแก้ไข
          </Button>
          {mainTab === 'slips' ? (
            <Button variant="secondary" onClick={() => setOpen(true)}>
              สร้างสลิปบันทึกแยก
            </Button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-border pb-2 print:hidden" role="tablist" aria-label="เงินเดือน">
        <Button
          type="button"
          role="tab"
          aria-selected={mainTab === 'schedule'}
          variant={mainTab === 'schedule' ? 'primary' : 'ghost'}
          onClick={() => setMainTab('schedule')}
        >
          ตารางการทำงาน & รายเดือน
        </Button>
        <Button
          type="button"
          role="tab"
          aria-selected={mainTab === 'advances'}
          variant={mainTab === 'advances' ? 'primary' : 'ghost'}
          onClick={() => setMainTab('advances')}
        >
          รายการเบิกล่วงหน้า
        </Button>
        <Button
          type="button"
          role="tab"
          aria-selected={mainTab === 'slips'}
          variant={mainTab === 'slips' ? 'primary' : 'ghost'}
          onClick={() => setMainTab('slips')}
        >
          สลิปเงินเดือน
        </Button>
      </div>

      {error ? <p className="text-sm text-destructive print:hidden">{error}</p> : null}

      {mainTab === 'schedule' ? (
        <WorkSchedulePanel
          initialMonthKey={initialMonthKey}
          onError={setError}
          reloadToken={empReloadToken}
          onEmployeesChanged={() => {
            setEmpReloadToken((n) => n + 1);
            void reload();
          }}
          onOpenSlip={(opts) => {
            setSlipTarget(opts);
            setMainTab('slips');
          }}
        />
      ) : mainTab === 'advances' ? (
        <SalaryAdvancesPanel
          onError={setError}
          reloadToken={empReloadToken}
          onChanged={() => setEmpReloadToken((n) => n + 1)}
        />
      ) : (
        <div className="space-y-8">
          <LivePayslipPanel
            initialMonthKey={slipTarget.monthKey}
            initialMode={slipTarget.mode}
            initialHalf={slipTarget.half}
            initialEmployeeId={slipTarget.employeeId}
            onError={setError}
          />
          {slips.length > 0 ? (
            <div className="space-y-2 print:hidden">
              <h3 className="text-sm font-semibold text-ink">ประวัติสลิปที่บันทึกแยกไว้</h3>
              <DataTable columns={columns} rows={slips} rowKey={(r) => r.id} />
            </div>
          ) : null}
        </div>
      )}

      <Modal
        open={open}
        title="สร้างใบจ่ายเงินเดือน (บันทึกแยก)"
        onClose={() => setOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              ยกเลิก
            </Button>
            <Button type="submit" form="pay-form">
              บันทึกและเปิดสลิป
            </Button>
          </>
        }
      >
        <form id="pay-form" className="space-y-4" onSubmit={submit}>
          <Field id="p-emp" label="พนักงาน">
            <Select id="p-emp" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} required>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} ({EMPLOYEE_TYPE_LABEL[emp.type]})
                </option>
              ))}
            </Select>
          </Field>
          <Field id="p-date" label="วันที่จ่าย">
            <Input id="p-date" type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} required />
          </Field>
          <Field id="p-days" label="จำนวนวันทำงาน">
            <MoneyInput id="p-days" value={workDays} onValueChange={setWorkDays} />
          </Field>
          <Field id="p-ot" label="ค่า OT">
            <MoneyInput id="p-ot" value={otAmount} onValueChange={setOtAmount} />
          </Field>
          <Field id="p-special" label="เงินพิเศษ">
            <MoneyInput id="p-special" value={specialAmount} onValueChange={setSpecialAmount} />
          </Field>
          <label className="flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={postToLedger}
              onChange={(e) => setPostToLedger(e.target.checked)}
            />
            บันทึกลงสมุดรายจ่าย (หมวดเงินเดือน)
          </label>
          {postToLedger ? (
            <Field id="p-cat" label="หมวดบัญชี">
              <Select
                id="p-cat"
                value={salaryCategoryId}
                onChange={(e) => setSalaryCategoryId(e.target.value)}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <p className="text-sm text-muted">
            รวมสุทธิ:{' '}
            <span className="font-semibold tabular-nums text-ink">{formatMoney(previewTotal)}</span> บาท
          </p>
        </form>
      </Modal>

      <AuditLogModal
        open={auditOpen}
        onClose={() => setAuditOpen(false)}
        module="payroll"
      />
    </div>
  );
}
