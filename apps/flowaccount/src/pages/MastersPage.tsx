import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarClock, History, TrendingUp } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import EmployeeSalaryHistoryModal from '../components/EmployeeSalaryHistoryModal';
import EmployeeSalaryReviewModal, {
  type SalaryReviewSubmitPayload,
} from '../components/EmployeeSalaryReviewModal';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import DataTable, { Column } from '../components/ui/DataTable';
import Field from '../components/ui/Field';
import Input from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import MoneyInput from '../components/ui/MoneyInput';
import Select from '../components/ui/Select';
import { recordAuditLog } from '../data/auditLogs';
import {
  listEmployees,
  saveEmployee,
  setEmployeeInactive,
  updateEmployeeReviewSchedule,
} from '../data/employees';
import { listFleetAssets, saveFleetAsset, setFleetAssetInactive } from '../data/fleetAssets';
import {
  deleteEmployeeSalaryReview,
  listEmployeeSalaryReviews,
  recordEmployeeSalaryReview,
} from '../data/salaryReviews';
import { diffEmployee, diffFleetAsset } from '../lib/auditLog';
import { formatThaiShortDate, localTodayIso } from '../lib/ledgerMonth';
import { isNightGuardOnlyEmployee } from '../lib/payrollMeta';
import {
  classifyEmployeeReviewStatus,
  computeNextReviewDate,
  formatReviewIntervalLabel,
  getScheduledFutureRaise,
  resolveEmployeeBasePayForDate,
  summarizeReviewDueBuckets,
  type SalaryReviewDueStatus,
} from '../lib/salaryReviews';
import type {
  EmployeeType,
  FaEmployee,
  FaEmployeeSalaryReview,
  FaFleetAsset,
} from '../types';
import { EMPLOYEE_TYPE_LABEL, formatMoney, SALARY_REVIEW_OUTCOME_LABEL } from '../types';

type EmployeeTypeFilter = 'all' | EmployeeType;
type ReviewStatusFilter = 'all' | 'action_needed' | SalaryReviewDueStatus;

const REVIEW_INTERVAL_OPTIONS = [
  { value: '', label: 'ไม่ตั้งรอบ' },
  { value: '3', label: 'ทุก 3 เดือน' },
  { value: '6', label: 'ทุก 6 เดือน' },
  { value: '12', label: 'ทุก 1 ปี (12 เดือน)' },
];

const STATUS_BADGE_STYLE: Record<SalaryReviewDueStatus, string> = {
  overdue: 'border-rose-200 bg-rose-50 text-rose-800',
  due_soon: 'border-amber-200 bg-amber-50 text-amber-800',
  scheduled: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  unscheduled: 'border-slate-200 bg-slate-100 text-slate-600',
};

export default function MastersPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<'employees' | 'fleet'>('employees');
  const [employees, setEmployees] = useState<FaEmployee[]>([]);
  const [salaryReviews, setSalaryReviews] = useState<FaEmployeeSalaryReview[]>([]);
  const [assets, setAssets] = useState<FaFleetAsset[]>([]);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [busy, setBusy] = useState(false);

  // Filters on Employees tab
  const [typeFilter, setTypeFilter] = useState<EmployeeTypeFilter>('all');
  const [reviewFilter, setReviewFilter] = useState<ReviewStatusFilter>('all');

  // Add employee modal
  const [empOpen, setEmpOpen] = useState(false);
  const [empName, setEmpName] = useState('');
  const [empType, setEmpType] = useState<EmployeeType>('daily');
  const [empPay, setEmpPay] = useState<number | ''>('');
  const [empHireDate, setEmpHireDate] = useState('');
  const [empInterval, setEmpInterval] = useState('');
  const [empNextReview, setEmpNextReview] = useState('');

  // Edit review schedule modal
  const [scheduleTarget, setScheduleTarget] = useState<FaEmployee | null>(null);
  const [schedHireDate, setSchedHireDate] = useState('');
  const [schedInterval, setSchedInterval] = useState('');
  const [schedNextReview, setSchedNextReview] = useState('');

  // Salary raise / review & history modals
  const [reviewTarget, setReviewTarget] = useState<FaEmployee | null>(null);
  const [historyTarget, setHistoryTarget] = useState<FaEmployee | null>(null);

  // Add fleet modal
  const [fleetOpen, setFleetOpen] = useState(false);
  const [fleetName, setFleetName] = useState('');
  const [fleetRate, setFleetRate] = useState<number | ''>('');

  const todayIso = localTodayIso();

  const reload = useCallback(async () => {
    setError('');
    try {
      const [e, a, revs] = await Promise.all([
        listEmployees({ includeInactive: true }),
        listFleetAssets({ includeInactive: true }),
        listEmployeeSalaryReviews().catch(() => [] as FaEmployeeSalaryReview[]),
      ]);
      setEmployees(e);
      setAssets(a);
      setSalaryReviews(revs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'โหลดไม่สำเร็จ');
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const reviewsByEmp = useMemo(() => {
    const map = new Map<string, FaEmployeeSalaryReview[]>();
    for (const r of salaryReviews) {
      const list = map.get(r.employeeId);
      if (list) list.push(r);
      else map.set(r.employeeId, [r]);
    }
    return map;
  }, [salaryReviews]);

  const dueBuckets = useMemo(
    () => summarizeReviewDueBuckets(employees, todayIso, 30),
    [employees, todayIso],
  );

  const actionNeededEmployees = useMemo(
    () => [...dueBuckets.overdue, ...dueBuckets.dueSoon],
    [dueBuckets],
  );

  const filteredEmployees = useMemo(() => {
    return employees.filter((emp) => {
      if (typeFilter !== 'all' && emp.type !== typeFilter) return false;
      if (reviewFilter !== 'all') {
        if (emp.inactive) return false;
        const info = classifyEmployeeReviewStatus(emp, todayIso, 30);
        if (reviewFilter === 'action_needed') {
          if (info.status !== 'overdue' && info.status !== 'due_soon') return false;
        } else if (info.status !== reviewFilter) {
          return false;
        }
      }
      return true;
    });
  }, [employees, typeFilter, reviewFilter, todayIso]);

  const openScheduleModal = (emp: FaEmployee) => {
    setScheduleTarget(emp);
    setSchedHireDate(emp.hireDate || '');
    setSchedInterval(emp.reviewIntervalMonths ? String(emp.reviewIntervalMonths) : '');
    setSchedNextReview(emp.nextReviewDate || '');
  };

  const submitEmp = async (e: FormEvent) => {
    e.preventDefault();
    if (empPay === '') return;
    setBusy(true);
    setError('');
    setStatusMessage('');
    try {
      const intervalNum = empInterval ? Number(empInterval) : null;
      const created = await saveEmployee({
        name: empName,
        type: empType,
        basePay: Number(empPay),
        ...(empHireDate ? { hireDate: empHireDate } : {}),
        ...(intervalNum ? { reviewIntervalMonths: intervalNum } : {}),
        ...(empNextReview ? { nextReviewDate: empNextReview } : {}),
      });
      void recordAuditLog({
        module: 'masters',
        operation: 'create',
        entityLabel: `พนักงาน ${created.name}`,
        entityId: created.id,
        actor: user,
        changes: diffEmployee(null, created),
      });
      setEmpOpen(false);
      setEmpName('');
      setEmpPay('');
      setEmpHireDate('');
      setEmpInterval('');
      setEmpNextReview('');
      setStatusMessage(`เพิ่มพนักงาน ${created.name} เรียบร้อยแล้ว`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const submitSchedule = async (e: FormEvent) => {
    e.preventDefault();
    if (!scheduleTarget) return;
    setBusy(true);
    setError('');
    setStatusMessage('');
    try {
      const nextInterval = schedInterval ? Number(schedInterval) : null;
      const nextDate = schedNextReview.trim() || null;
      const hireDate = schedHireDate.trim() || null;
      const updated = await updateEmployeeReviewSchedule(scheduleTarget.id, {
        hireDate,
        reviewIntervalMonths: nextInterval,
        nextReviewDate: nextDate,
      });
      void recordAuditLog({
        module: 'masters',
        operation: 'update',
        entityLabel: `ตั้งรอบพิจารณา ${updated.name}`,
        entityId: updated.id,
        actor: user,
        changes: [
          {
            field: 'รอบพิจารณาเพิ่มเงิน',
            before: formatReviewIntervalLabel(scheduleTarget.reviewIntervalMonths),
            after: formatReviewIntervalLabel(updated.reviewIntervalMonths),
          },
          {
            field: 'วันครบรอบพิจารณาถัดไป',
            before: scheduleTarget.nextReviewDate
              ? formatThaiShortDate(scheduleTarget.nextReviewDate)
              : '—',
            after: updated.nextReviewDate ? formatThaiShortDate(updated.nextReviewDate) : '—',
          },
        ],
      });
      setScheduleTarget(null);
      setStatusMessage(`อัปเดตรอบพิจารณาของ ${updated.name} เรียบร้อยแล้ว`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกรอบพิจารณาไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitSalaryReview = async (payload: SalaryReviewSubmitPayload) => {
    if (!reviewTarget) return;
    setBusy(true);
    setError('');
    setStatusMessage('');
    try {
      const { review, updatedEmployee } = await recordEmployeeSalaryReview({
        employee: reviewTarget,
        existingReviews: salaryReviews,
        reviewDate: payload.reviewDate,
        effectiveDate: payload.effectiveDate,
        outcome: payload.outcome,
        newPay: payload.newPay,
        reviewIntervalMonths: payload.reviewIntervalMonths,
        nextReviewDate: payload.nextReviewDate,
        reason: payload.reason,
        reviewedBy: user?.displayName || user?.username || null,
        todayIso,
      });
      void recordAuditLog({
        module: 'masters',
        operation: 'update',
        entityLabel: `พิจารณาเงินเดือน ${updatedEmployee.name}`,
        entityId: review.id,
        actor: user,
        changes: [
          {
            field: 'ผลการพิจารณา',
            before: '—',
            after: SALARY_REVIEW_OUTCOME_LABEL[review.outcome],
          },
          ...(review.outcome === 'approved_raise'
            ? [
                {
                  field: 'อัตราค่าจ้าง / เงินเดือน (บาท)',
                  before: formatMoney(review.previousPay),
                  after: `${formatMoney(review.newPay)} (มีผล ${formatThaiShortDate(review.effectiveDate)})`,
                },
              ]
            : []),
          ...(review.nextReviewDate
            ? [
                {
                  field: 'วันครบรอบพิจารณาถัดไป',
                  before: reviewTarget.nextReviewDate
                    ? formatThaiShortDate(reviewTarget.nextReviewDate)
                    : '—',
                  after: formatThaiShortDate(review.nextReviewDate),
                },
              ]
            : []),
        ],
      });
      setReviewTarget(null);
      setStatusMessage(
        review.outcome === 'approved_raise'
          ? `บันทึกขึ้นเงินเดือนให้ ${updatedEmployee.name} (${formatMoney(review.previousPay)} → ${formatMoney(review.newPay)} บาท · มีผล ${formatThaiShortDate(review.effectiveDate)}) เรียบร้อย`
          : `บันทึกผลการพิจารณา (${SALARY_REVIEW_OUTCOME_LABEL[review.outcome]}) ของ ${updatedEmployee.name} เรียบร้อย`,
      );
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกการขึ้นเงินเดือนไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSalaryReview = async (review: FaEmployeeSalaryReview) => {
    const emp = employees.find((e) => e.id === review.employeeId);
    if (!emp) return;
    setBusy(true);
    setError('');
    setStatusMessage('');
    try {
      await deleteEmployeeSalaryReview({
        review,
        employee: emp,
        allReviews: salaryReviews,
        todayIso,
      });
      void recordAuditLog({
        module: 'masters',
        operation: 'delete',
        entityLabel: `ลบประวัติขึ้นเงินเดือน ${emp.name}`,
        entityId: review.id,
        actor: user,
        changes: [
          {
            field: 'รายการที่ลบ',
            before: `${SALARY_REVIEW_OUTCOME_LABEL[review.outcome]} (${formatMoney(review.previousPay)} → ${formatMoney(review.newPay)})`,
            after: 'ลบแล้ว',
          },
        ],
      });
      setStatusMessage(`ลบประวัติการพิจารณาของ ${emp.name} เรียบร้อยแล้ว`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ลบประวัติไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const submitFleet = async (e: FormEvent) => {
    e.preventDefault();
    if (fleetRate === '') return;
    setBusy(true);
    setError('');
    try {
      const created = await saveFleetAsset({ name: fleetName, dailyRate: Number(fleetRate) });
      void recordAuditLog({
        module: 'masters',
        operation: 'create',
        entityLabel: `รถ/เครื่องจักร ${created.name}`,
        entityId: created.id,
        actor: user,
        changes: diffFleetAsset(null, created),
      });
      setFleetOpen(false);
      setFleetName('');
      setFleetRate('');
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const empColumns: Column<FaEmployee>[] = [
    {
      key: 'name',
      header: 'ชื่อ',
      render: (r) => (
        <div>
          <div className="font-medium text-ink">{r.name}</div>
          {r.hireDate ? (
            <div className="text-[11px] tabular-nums text-muted">
              เริ่มงาน {formatThaiShortDate(r.hireDate)}
            </div>
          ) : null}
        </div>
      ),
    },
    {
      key: 'type',
      header: 'ประเภท',
      render: (r) => (isNightGuardOnlyEmployee(r) ? 'คนนอนเฝ้าท่า' : EMPLOYEE_TYPE_LABEL[r.type]),
    },
    {
      key: 'pay',
      header: 'ค่าแรง / เงินเดือน',
      className: 'text-right tabular-nums',
      render: (r) => {
        const empRevs = reviewsByEmp.get(r.id) || [];
        const currentEffective = resolveEmployeeBasePayForDate(r, todayIso, empRevs);
        const upcomingRaise = getScheduledFutureRaise(r.id, empRevs, todayIso);
        return (
          <div>
            <div className="font-medium text-ink">{formatMoney(currentEffective)}</div>
            {upcomingRaise ? (
              <div className="text-[11px] font-medium text-emerald-700">
                ปรับเป็น {formatMoney(upcomingRaise.newPay)} (มีผล{' '}
                {formatThaiShortDate(upcomingRaise.effectiveDate)})
              </div>
            ) : null}
          </div>
        );
      },
    },
    {
      key: 'cycle',
      header: 'รอบพิจารณา',
      className: 'whitespace-nowrap',
      render: (r) => (
        <span className="text-xs text-muted">
          {formatReviewIntervalLabel(r.reviewIntervalMonths)}
        </span>
      ),
    },
    {
      key: 'nextReview',
      header: 'วันครบรอบถัดไป',
      className: 'whitespace-nowrap',
      render: (r) => {
        if (r.inactive) return <span className="text-xs text-muted">—</span>;
        const info = classifyEmployeeReviewStatus(r, todayIso, 30);
        if (info.status === 'unscheduled') {
          return <span className="text-xs text-muted">ยังไม่ตั้งรอบ</span>;
        }
        return (
          <div className="space-y-0.5">
            {r.nextReviewDate ? (
              <div className="text-xs font-medium tabular-nums text-ink">
                {formatThaiShortDate(r.nextReviewDate)}
              </div>
            ) : null}
            <span
              className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium ${STATUS_BADGE_STYLE[info.status]}`}
            >
              {info.badgeText}
            </span>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'สถานะ',
      render: (r) => (r.inactive ? 'ปิดใช้งาน' : 'ใช้งาน'),
    },
    {
      key: 'actions',
      header: '',
      render: (r) => {
        const revCount = (reviewsByEmp.get(r.id) || []).length;
        return (
          <div className="flex flex-wrap justify-end gap-1.5">
            {!r.inactive ? (
              <>
                <Button
                  variant="secondary"
                  className="min-h-8 px-2.5 text-xs"
                  disabled={busy}
                  onClick={() => setReviewTarget(r)}
                >
                  <TrendingUp size={13} className="mr-1" aria-hidden />
                  ขึ้นเงิน / พิจารณา
                </Button>
                <Button
                  variant="ghost"
                  className="min-h-8 px-2 text-xs"
                  disabled={busy}
                  onClick={() => openScheduleModal(r)}
                >
                  <CalendarClock size={13} className="mr-1" aria-hidden />
                  ตั้งรอบ
                </Button>
              </>
            ) : null}
            <Button
              variant="ghost"
              className="min-h-8 px-2 text-xs"
              disabled={busy}
              onClick={() => setHistoryTarget(r)}
            >
              <History size={13} className="mr-1" aria-hidden />
              ประวัติ{revCount > 0 ? ` (${revCount})` : ''}
            </Button>
            <Button
              variant="ghost"
              className="min-h-8 px-2 text-xs"
              disabled={busy}
              onClick={() =>
                void setEmployeeInactive(r.id, !r.inactive).then(() => {
                  void recordAuditLog({
                    module: 'masters',
                    operation: 'update',
                    entityLabel: `พนักงาน ${r.name}`,
                    entityId: r.id,
                    actor: user,
                    changes: [
                      {
                        field: 'สถานะการใช้งาน',
                        before: r.inactive ? 'ปิดใช้งาน' : 'ใช้งานปกติ',
                        after: !r.inactive ? 'ปิดใช้งาน' : 'ใช้งานปกติ',
                      },
                    ],
                  });
                  return reload();
                })
              }
            >
              {r.inactive ? 'เปิดใช้' : 'ปิดใช้'}
            </Button>
          </div>
        );
      },
    },
  ];

  const fleetColumns: Column<FaFleetAsset>[] = [
    { key: 'name', header: 'ชื่อรถ/เครื่องจักร', render: (r) => r.name },
    {
      key: 'rate',
      header: 'ค่าแรงต่อวัน',
      className: 'text-right tabular-nums',
      render: (r) => formatMoney(r.dailyRate),
    },
    {
      key: 'status',
      header: 'สถานะ',
      render: (r) => (r.inactive ? 'ปิดใช้งาน' : 'ใช้งาน'),
    },
    {
      key: 'actions',
      header: '',
      render: (r) => (
        <Button
          variant="ghost"
          className="min-h-9"
          onClick={() =>
            void setFleetAssetInactive(r.id, !r.inactive).then(() => {
              void recordAuditLog({
                module: 'masters',
                operation: 'update',
                entityLabel: `รถ/เครื่องจักร ${r.name}`,
                entityId: r.id,
                actor: user,
                changes: [
                  {
                    field: 'สถานะการใช้งาน',
                    before: r.inactive ? 'ปิดใช้งาน' : 'ใช้งานปกติ',
                    after: !r.inactive ? 'ปิดใช้งาน' : 'ใช้งานปกติ',
                  },
                ],
              });
              return reload();
            })
          }
        >
          {r.inactive ? 'เปิดใช้' : 'ปิดใช้'}
        </Button>
      ),
    },
  ];

  const activeHistoryEmployee = historyTarget
    ? employees.find((e) => e.id === historyTarget.id) || historyTarget
    : null;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">ข้อมูลหลัก</h2>
        <p className="mt-1 text-sm text-muted">
          พนักงาน บันทึกขึ้นเงินเดือน พิจารณาเพิ่มเงินตามรอบ และรถ/เครื่องจักรของ FlowAccount
        </p>
      </div>

      <div className="flex gap-2 border-b border-border pb-2">
        <Button variant={tab === 'employees' ? 'primary' : 'ghost'} onClick={() => setTab('employees')}>
          พนักงาน
        </Button>
        <Button variant={tab === 'fleet' ? 'primary' : 'ghost'} onClick={() => setTab('fleet')}>
          รถ/เครื่องจักร
        </Button>
      </div>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {statusMessage ? (
        <div className="rounded-DEFAULT border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-900">
          {statusMessage}
        </div>
      ) : null}

      {tab === 'employees' ? (
        <div className="space-y-4">
          {/* Review Due Summary Cards */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => setReviewFilter((prev) => (prev === 'overdue' ? 'all' : 'overdue'))}
              className="cursor-pointer text-left"
            >
              <Card
                className={`p-4 transition-colors ${
                  reviewFilter === 'overdue'
                    ? 'border-rose-400 ring-1 ring-rose-400'
                    : dueBuckets.overdue.length > 0
                      ? 'border-rose-200 bg-rose-50/40 hover:border-rose-300'
                      : 'hover:border-slate-300'
                }`}
              >
                <div className="text-xs font-medium text-rose-800">ถึงรอบพิจารณาแล้ว</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums text-ink">
                  {dueBuckets.overdue.length}{' '}
                  <span className="text-xs font-normal text-muted">คน</span>
                </div>
              </Card>
            </button>

            <button
              type="button"
              onClick={() => setReviewFilter((prev) => (prev === 'due_soon' ? 'all' : 'due_soon'))}
              className="cursor-pointer text-left"
            >
              <Card
                className={`p-4 transition-colors ${
                  reviewFilter === 'due_soon'
                    ? 'border-amber-400 ring-1 ring-amber-400'
                    : dueBuckets.dueSoon.length > 0
                      ? 'border-amber-200 bg-amber-50/40 hover:border-amber-300'
                      : 'hover:border-slate-300'
                }`}
              >
                <div className="text-xs font-medium text-amber-800">ใกล้ถึงรอบ (ภายใน 30 วัน)</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums text-ink">
                  {dueBuckets.dueSoon.length}{' '}
                  <span className="text-xs font-normal text-muted">คน</span>
                </div>
              </Card>
            </button>

            <button
              type="button"
              onClick={() => setReviewFilter((prev) => (prev === 'scheduled' ? 'all' : 'scheduled'))}
              className="cursor-pointer text-left"
            >
              <Card
                className={`p-4 transition-colors ${
                  reviewFilter === 'scheduled'
                    ? 'border-emerald-400 ring-1 ring-emerald-400'
                    : 'hover:border-slate-300'
                }`}
              >
                <div className="text-xs font-medium text-emerald-800">ตั้งรอบพิจารณาไว้แล้ว</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums text-ink">
                  {dueBuckets.scheduled.length}{' '}
                  <span className="text-xs font-normal text-muted">คน</span>
                </div>
              </Card>
            </button>

            <button
              type="button"
              onClick={() =>
                setReviewFilter((prev) => (prev === 'unscheduled' ? 'all' : 'unscheduled'))
              }
              className="cursor-pointer text-left"
            >
              <Card
                className={`p-4 transition-colors ${
                  reviewFilter === 'unscheduled'
                    ? 'border-slate-400 ring-1 ring-slate-400'
                    : 'hover:border-slate-300'
                }`}
              >
                <div className="text-xs font-medium text-muted">ยังไม่ตั้งรอบพิจารณา</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums text-ink">
                  {dueBuckets.unscheduled.length}{' '}
                  <span className="text-xs font-normal text-muted">คน</span>
                </div>
              </Card>
            </button>
          </div>

          {/* Actionable Alert Strip for Overdue / Due-Soon Employees */}
          {actionNeededEmployees.length > 0 ? (
            <Card className="border-amber-200 bg-amber-50/50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-amber-950">
                    รายชื่อพนักงานที่ถึงรอบ / ใกล้ถึงรอบพิจารณาเพิ่มเงิน ({actionNeededEmployees.length} คน)
                  </h3>
                  <p className="text-xs text-amber-900/80">
                    กดปุ่ม &ldquo;พิจารณา&rdquo; เพื่อบันทึกอนุมัติขึ้นเงินเดือน คงอัตราเดิม หรือเลื่อนรอบพิจารณา
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {actionNeededEmployees.map((emp) => {
                  const info = classifyEmployeeReviewStatus(emp, todayIso, 30);
                  return (
                    <div
                      key={emp.id}
                      className="flex items-center gap-2 rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-xs"
                    >
                      <span className="font-semibold text-ink">{emp.name}</span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${STATUS_BADGE_STYLE[info.status]}`}
                      >
                        {info.badgeText}
                      </span>
                      <button
                        type="button"
                        onClick={() => setReviewTarget(emp)}
                        className="cursor-pointer font-medium text-accent hover:underline"
                      >
                        พิจารณา →
                      </button>
                    </div>
                  );
                })}
              </div>
            </Card>
          ) : null}

          {/* Filter Toolbar + Add Button */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Select
                aria-label="กรองตามประเภทพนักงาน"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as EmployeeTypeFilter)}
                className="w-auto min-w-[10rem]"
              >
                <option value="all">ทุกประเภท ({employees.length})</option>
                <option value="monthly">พนักงานรายเดือน</option>
                <option value="daily">พนักงานรายวัน (คนงาน)</option>
                <option value="daily_driver">พนักงานรายวัน (คนขับรถ)</option>
              </Select>
              <Select
                aria-label="กรองตามสถานะรอบพิจารณา"
                value={reviewFilter}
                onChange={(e) => setReviewFilter(e.target.value as ReviewStatusFilter)}
                className="w-auto min-w-[11rem]"
              >
                <option value="all">ทุกรอบพิจารณา</option>
                <option value="action_needed">ถึงรอบ / ใกล้ถึงรอบ</option>
                <option value="overdue">ถึงรอบพิจารณาแล้ว</option>
                <option value="due_soon">ใกล้ถึงรอบ (30 วัน)</option>
                <option value="scheduled">ตั้งรอบไว้แล้ว</option>
                <option value="unscheduled">ยังไม่ตั้งรอบ</option>
              </Select>
              {typeFilter !== 'all' || reviewFilter !== 'all' ? (
                <Button
                  variant="ghost"
                  className="min-h-9 text-xs"
                  onClick={() => {
                    setTypeFilter('all');
                    setReviewFilter('all');
                  }}
                >
                  ล้างตัวกรอง
                </Button>
              ) : null}
            </div>
            <Button onClick={() => setEmpOpen(true)}>เพิ่มพนักงาน</Button>
          </div>

          <DataTable columns={empColumns} rows={filteredEmployees} rowKey={(r) => r.id} />
        </div>
      ) : (
        <>
          <div className="flex justify-end">
            <Button onClick={() => setFleetOpen(true)}>เพิ่มรถ/เครื่องจักร</Button>
          </div>
          <DataTable columns={fleetColumns} rows={assets} rowKey={(r) => r.id} />
        </>
      )}

      {/* Add Employee Modal */}
      <Modal
        open={empOpen}
        title="เพิ่มพนักงาน"
        onClose={() => !busy && setEmpOpen(false)}
        footer={
          <>
            <Button variant="secondary" disabled={busy} onClick={() => setEmpOpen(false)}>
              ยกเลิก
            </Button>
            <Button type="submit" form="emp-form" disabled={busy}>
              บันทึก
            </Button>
          </>
        }
      >
        <form id="emp-form" className="space-y-4" onSubmit={submitEmp}>
          <Field id="e-name" label="ชื่อ">
            <Input id="e-name" value={empName} onChange={(e) => setEmpName(e.target.value)} required />
          </Field>
          <Field id="e-type" label="ประเภท">
            <Select id="e-type" value={empType} onChange={(e) => setEmpType(e.target.value as EmployeeType)}>
              <option value="monthly">พนักงานรายเดือน</option>
              <option value="daily">พนักงานรายวัน (คนงาน)</option>
              <option value="daily_driver">พนักงานรายวัน (คนขับรถ)</option>
            </Select>
          </Field>
          <Field id="e-pay" label={empType === 'monthly' ? 'เงินเดือน' : 'ค่าแรงต่อวัน'}>
            <MoneyInput id="e-pay" value={empPay} onValueChange={setEmpPay} required />
          </Field>
          <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
            <Field id="e-hire" label="วันที่เริ่มงาน (ไม่บังคับ)">
              <Input
                id="e-hire"
                type="date"
                value={empHireDate}
                onChange={(e) => {
                  const val = e.target.value;
                  setEmpHireDate(val);
                  if (val && empInterval) {
                    const next = computeNextReviewDate(val, Number(empInterval));
                    if (next) setEmpNextReview(next);
                  }
                }}
              />
            </Field>
            <Field id="e-interval" label="รอบพิจารณาเพิ่มเงิน">
              <Select
                id="e-interval"
                value={empInterval}
                onChange={(e) => {
                  const val = e.target.value;
                  setEmpInterval(val);
                  if (val) {
                    const next = computeNextReviewDate(empHireDate || todayIso, Number(val));
                    if (next) setEmpNextReview(next);
                  }
                }}
              >
                {REVIEW_INTERVAL_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field
            id="e-next-review"
            label="วันครบรอบพิจารณาถัดไป (ไม่บังคับ)"
            hint="คำนวณให้อัตโนมัติเมื่อเลือกวันเริ่มงานและรอบพิจารณา หรือกำหนดเองได้"
          >
            <Input
              id="e-next-review"
              type="date"
              value={empNextReview}
              onChange={(e) => setEmpNextReview(e.target.value)}
            />
          </Field>
        </form>
      </Modal>

      {/* Edit Review Schedule Modal */}
      <Modal
        open={scheduleTarget !== null}
        title={scheduleTarget ? `ตั้งรอบพิจารณาเพิ่มเงิน — ${scheduleTarget.name}` : 'ตั้งรอบพิจารณาเพิ่มเงิน'}
        onClose={() => !busy && setScheduleTarget(null)}
        footer={
          <>
            <Button variant="secondary" disabled={busy} onClick={() => setScheduleTarget(null)}>
              ยกเลิก
            </Button>
            <Button type="submit" form="emp-schedule-form" disabled={busy}>
              บันทึกรอบพิจารณา
            </Button>
          </>
        }
      >
        <form id="emp-schedule-form" className="space-y-4" onSubmit={submitSchedule}>
          <Field id="sched-hire" label="วันที่เริ่มงาน">
            <Input
              id="sched-hire"
              type="date"
              value={schedHireDate}
              disabled={busy}
              onChange={(e) => {
                const val = e.target.value;
                setSchedHireDate(val);
                if (val && schedInterval) {
                  const next = computeNextReviewDate(val, Number(schedInterval));
                  if (next) setSchedNextReview(next);
                }
              }}
            />
          </Field>
          <Field id="sched-interval" label="รอบพิจารณาเพิ่มเงิน">
            <Select
              id="sched-interval"
              value={schedInterval}
              disabled={busy}
              onChange={(e) => {
                const val = e.target.value;
                setSchedInterval(val);
                if (val) {
                  const next = computeNextReviewDate(schedHireDate || todayIso, Number(val));
                  if (next) setSchedNextReview(next);
                }
              }}
            >
              {REVIEW_INTERVAL_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
              {schedInterval && !REVIEW_INTERVAL_OPTIONS.some((o) => o.value === schedInterval) ? (
                <option value={schedInterval}>ทุก {schedInterval} เดือน</option>
              ) : null}
            </Select>
          </Field>
          <Field
            id="sched-next"
            label="วันครบรอบพิจารณาถัดไป"
            hint="ระบบจะแจ้งเตือนล่วงหน้า 30 วันและเมื่อถึงกำหนดพิจารณา"
          >
            <Input
              id="sched-next"
              type="date"
              value={schedNextReview}
              disabled={busy}
              onChange={(e) => setSchedNextReview(e.target.value)}
            />
          </Field>
        </form>
      </Modal>

      {/* Salary Raise & Periodic Review Modal */}
      <EmployeeSalaryReviewModal
        open={reviewTarget !== null}
        employee={reviewTarget}
        existingReviews={salaryReviews}
        busy={busy}
        onClose={() => setReviewTarget(null)}
        onSubmit={handleSubmitSalaryReview}
      />

      {/* Salary History Modal */}
      <EmployeeSalaryHistoryModal
        open={activeHistoryEmployee !== null}
        employee={activeHistoryEmployee}
        reviews={salaryReviews}
        busy={busy}
        onClose={() => setHistoryTarget(null)}
        onAddReview={() => {
          const target = activeHistoryEmployee;
          setHistoryTarget(null);
          if (target) setReviewTarget(target);
        }}
        onDeleteReview={handleDeleteSalaryReview}
      />

      {/* Add Fleet Modal */}
      <Modal
        open={fleetOpen}
        title="เพิ่มรถ/เครื่องจักร"
        onClose={() => !busy && setFleetOpen(false)}
        footer={
          <>
            <Button variant="secondary" disabled={busy} onClick={() => setFleetOpen(false)}>
              ยกเลิก
            </Button>
            <Button type="submit" form="fleet-master-form" disabled={busy}>
              บันทึก
            </Button>
          </>
        }
      >
        <form id="fleet-master-form" className="space-y-4" onSubmit={submitFleet}>
          <Field id="fm-name" label="ชื่อ">
            <Input id="fm-name" value={fleetName} onChange={(e) => setFleetName(e.target.value)} required />
          </Field>
          <Field id="fm-rate" label="ค่าแรงต่อวัน">
            <MoneyInput id="fm-rate" value={fleetRate} onValueChange={setFleetRate} required />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
