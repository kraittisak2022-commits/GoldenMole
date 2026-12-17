import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Landmark,
  Search,
  SlidersHorizontal,
  WalletCards,
} from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import WalletBalanceChart from '../components/WalletBalanceChart';
import WalletCardDetailModal from '../components/WalletCardDetailModal';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import Field from '../components/ui/Field';
import Input from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import MoneyInput from '../components/ui/MoneyInput';
import Select from '../components/ui/Select';
import { recordAuditLog } from '../data/auditLogs';
import { listCategories } from '../data/categories';
import {
  listCompanyLedgerClosings,
  saveWalletOpeningSplit,
} from '../data/companyLedgerClosings';
import { listExcavatorLedgerEntries } from '../data/excavatorLedger';
import {
  deleteLedgerEntry,
  listLedgerEntries,
  updateLedgerEntryPaymentChannel,
} from '../data/ledger';
import { listPayers } from '../data/payers';
import { listPayrollLedgerWithChannelSplits } from '../data/payrollLedger';
import { listReimbursements } from '../data/reimbursements';
import { updateSalaryAdvancePaymentChannel } from '../data/salaryAdvances';
import {
  deleteWalletTransfer,
  listWalletTransfers,
  saveWalletTransfer,
} from '../data/walletTransfers';
import { diffFields, diffLedgerEntry, diffWalletTransfer } from '../lib/auditLog';
import {
  COMPANY_CASH_ORIGIN_LABEL,
  type CompanyCashOrigin,
  type FaCompanyLedgerClosing,
} from '../lib/companyLedger';
import {
  isDerivedExcavatorEntry,
  isDerivedTruckPaidEntry,
  mergeLedgerWithExcavator,
  parseExcavatorLedgerSourceId,
  parsePaidTruckLedgerSourceId,
} from '../lib/excavatorLedger';
import {
  currentMonthKey,
  defaultActiveMonth,
  defaultDateForMonth,
  formatMonthLabel,
  formatThaiShortDate,
  isMonthKey,
  shiftMonth,
} from '../lib/ledgerMonth';
import { formatLedgerEntryDescription } from '../lib/ledgerPayer';
import {
  isDerivedPayrollEntry,
  isDerivedSalaryAdvanceEntry,
  mergeLedgerWithPayroll,
  parsePayrollLedgerSourceId,
  parseSalaryAdvanceLedgerSourceId,
  type PayrollChannelSplit,
} from '../lib/payrollLedger';
import {
  buildWalletTimeline,
  WALLET_START_MONTH_KEY,
  type WalletActivityRow,
} from '../lib/walletCalc';
import type { WalletDetailCardKind } from '../lib/walletDetail';
import type {
  FaCategory,
  FaLedgerEntry,
  FaReimbPayer,
  FaReimbursement,
  FaWalletTransfer,
  PaymentChannel,
  WalletTransferDirection,
} from '../types';
import {
  formatMoney,
  PAYMENT_CHANNEL_LABEL,
  WALLET_TRANSFER_DIRECTION_LABEL,
} from '../types';

type WalletFilterTab = 'all' | 'cash' | 'bank' | 'transfer';

const QUICK_TRANSFER_AMOUNTS = [5000, 10000, 20000, 50000, 100000] as const;

function clampWalletMonth(candidate: string): string {
  if (!isMonthKey(candidate)) return WALLET_START_MONTH_KEY;
  return candidate < WALLET_START_MONTH_KEY ? WALLET_START_MONTH_KEY : candidate;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function formatSignedMoney(amount: number): string {
  if (amount > 0) return `+${formatMoney(amount)}`;
  if (amount < 0) return `−${formatMoney(Math.abs(amount))}`;
  return '0';
}

const ORIGIN_BADGE_CLASS: Record<CompanyCashOrigin, string> = {
  income: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  company_direct: 'border-slate-200 bg-slate-100 text-slate-700',
  reimbursement_repaid: 'border-sky-200 bg-sky-50 text-sky-800',
  payroll: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  salary_advance: 'border-violet-200 bg-violet-50 text-violet-800',
  fleet: 'border-amber-200 bg-amber-50 text-amber-800',
};

function ChannelPillSwitch(props: {
  label: string;
  value: PaymentChannel;
  disabled?: boolean;
  onChange: (next: PaymentChannel) => void;
}) {
  const { label, value, disabled, onChange } = props;
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex rounded-lg border border-slate-200 bg-slate-100/90 p-0.5 text-[11px]"
    >
      <button
        type="button"
        disabled={disabled}
        aria-pressed={value === 'bank'}
        onClick={() => onChange('bank')}
        className={[
          'min-h-7 rounded-md px-2 py-0.5 font-medium transition-all cursor-pointer disabled:opacity-60',
          value === 'bank'
            ? 'bg-sky-700 text-white shadow-sm'
            : 'text-slate-600 hover:text-slate-900',
        ].join(' ')}
      >
        ธนาคาร
      </button>
      <button
        type="button"
        disabled={disabled}
        aria-pressed={value === 'cash'}
        onClick={() => onChange('cash')}
        className={[
          'min-h-7 rounded-md px-2 py-0.5 font-medium transition-all cursor-pointer disabled:opacity-60',
          value === 'cash'
            ? 'bg-emerald-700 text-white shadow-sm'
            : 'text-slate-600 hover:text-slate-900',
        ].join(' ')}
      >
        เงินสด
      </button>
    </div>
  );
}

function RowDirectionIcon({ row }: { row: WalletActivityRow }) {
  if (row.kind === 'transfer') {
    return (
      <span
        aria-hidden
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-amber-200 bg-amber-50 text-amber-700"
      >
        <ArrowLeftRight size={14} />
      </span>
    );
  }
  if (row.entry?.entryType === 'income') {
    return (
      <span
        aria-hidden
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700"
      >
        <ArrowDownLeft size={14} />
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-rose-200 bg-rose-50 text-rose-700"
    >
      <ArrowUpRight size={14} />
    </span>
  );
}

export default function WalletPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlMonth = searchParams.get('month') || '';

  const [entries, setEntries] = useState<FaLedgerEntry[]>([]);
  const [payrollSplits, setPayrollSplits] = useState<Map<string, PayrollChannelSplit>>(
    () => new Map(),
  );
  const [categories, setCategories] = useState<FaCategory[]>([]);
  const [reimbursements, setReimbursements] = useState<FaReimbursement[]>([]);
  const [payers, setPayers] = useState<FaReimbPayer[]>([]);
  const [closings, setClosings] = useState<FaCompanyLedgerClosing[]>([]);
  const [transfers, setTransfers] = useState<FaWalletTransfer[]>([]);

  const [monthKey, setMonthKey] = useState(() =>
    isMonthKey(urlMonth) ? clampWalletMonth(urlMonth) : clampWalletMonth(currentMonthKey()),
  );
  const [monthResolved, setMonthResolved] = useState(isMonthKey(urlMonth));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [channelBusyId, setChannelBusyId] = useState<string | null>(null);
  const [deletingEntryId, setDeletingEntryId] = useState<string | null>(null);

  // Filters
  const [channelFilter, setChannelFilter] = useState<WalletFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Transfer modal (Withdraw bank->cash / Deposit cash->bank / Exchange cash<->bank)
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferModalMode, setTransferModalMode] = useState<'standard' | 'exchange'>('standard');
  const [editingTransfer, setEditingTransfer] = useState<FaWalletTransfer | null>(null);
  const [transferDirection, setTransferDirection] =
    useState<WalletTransferDirection>('bank_to_cash');
  const [transferDate, setTransferDate] = useState(() => defaultDateForMonth(currentMonthKey()));
  const [transferAmount, setTransferAmount] = useState<number | ''>('');
  const [transferDesc, setTransferDesc] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [transferBusy, setTransferBusy] = useState(false);

  // Opening split modal (Cash / Bank opening)
  const [openingModalOpen, setOpeningModalOpen] = useState(false);
  const [openingCashInput, setOpeningCashInput] = useState('');
  const [openingBankInput, setOpeningBankInput] = useState('');
  const [openingBusy, setOpeningBusy] = useState(false);

  // Interactive card detail modal (cash | bank | total)
  const [detailCardKind, setDetailCardKind] = useState<WalletDetailCardKind | null>(null);

  const reload = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) setLoading(true);
      setError('');
      try {
        const [led, payrollResult, excLed, cats, reimbs, payerList, closingList, transferList] =
          await Promise.all([
            listLedgerEntries(),
            listPayrollLedgerWithChannelSplits({
              paidOnly: true,
              excludeDirectPaid: true,
              deductAdvances: true,
              includeAdvances: true,
              includeDrivers: true,
              combineMonthly: true,
              dateMode: 'payment_date',
            }).catch(() => ({
              entries: [] as FaLedgerEntry[],
              channelSplits: new Map<string, PayrollChannelSplit>(),
            })),
            listExcavatorLedgerEntries({
              paidOnly: true,
              includePaidTrucks: true,
              excludeDirectPaidRental: true,
              rentalOnly: true,
              compactLabel: true,
              dateMode: 'payment_date',
            }).catch(() => [] as FaLedgerEntry[]),
            listCategories({ includeArchived: true }),
            listReimbursements().catch(() => [] as FaReimbursement[]),
            listPayers({ includeInactive: true }).catch(() => [] as FaReimbPayer[]),
            listCompanyLedgerClosings().catch(() => [] as FaCompanyLedgerClosing[]),
            listWalletTransfers().catch(() => [] as FaWalletTransfer[]),
          ]);

        const merged = mergeLedgerWithExcavator(
          mergeLedgerWithPayroll(led, payrollResult.entries),
          excLed,
        );
        setEntries(merged);
        setPayrollSplits(payrollResult.channelSplits);
        setCategories(cats);
        setReimbursements(reimbs);
        setPayers(payerList);
        setClosings(closingList);
        setTransfers(transferList);

        if (!monthResolved) {
          const candidateDates = [
            ...merged.map((e) => e.date),
            ...transferList.map((t) => t.transferDate),
            ...closingList.map((c) => `${c.monthKey}-01`),
          ].filter((d) => (d || '').slice(0, 7) >= WALLET_START_MONTH_KEY);
          const active = clampWalletMonth(
            defaultActiveMonth(candidateDates, clampWalletMonth(currentMonthKey())),
          );
          setMonthKey(active);
          setMonthResolved(true);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'โหลดข้อมูลเป๋าตังไม่สำเร็จ');
      } finally {
        if (!opts?.silent) setLoading(false);
      }
    },
    [monthResolved],
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (isMonthKey(urlMonth)) {
      const clamped = clampWalletMonth(urlMonth);
      if (clamped !== monthKey) {
        setMonthKey(clamped);
        setMonthResolved(true);
      }
    }
  }, [urlMonth, monthKey]);

  const setActiveMonth = useCallback(
    (nextMonth: string) => {
      if (!isMonthKey(nextMonth)) return;
      const clamped = clampWalletMonth(nextMonth);
      setMonthKey(clamped);
      setMonthResolved(true);
      setChannelFilter('all');
      setSearchQuery('');
      const next = new URLSearchParams(searchParams);
      next.set('month', clamped);
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const catNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories],
  );
  const payersById = useMemo(() => new Map(payers.map((p) => [p.id, p])), [payers]);
  const reimbursementsById = useMemo(
    () => new Map(reimbursements.map((r) => [r.id, r])),
    [reimbursements],
  );
  const reimbursementsByLedgerId = useMemo(() => {
    const map = new Map<string, FaReimbursement>();
    for (const r of reimbursements) {
      if (r.ledgerEntryId) map.set(r.ledgerEntryId, r);
    }
    return map;
  }, [reimbursements]);

  const payerContext = useMemo(
    () => ({ reimbursementsById, reimbursementsByLedgerId, payersById }),
    [reimbursementsById, reimbursementsByLedgerId, payersById],
  );

  const walletTimeline = useMemo(
    () =>
      buildWalletTimeline({
        entries,
        transfers,
        payerContext,
        closings,
        payrollChannelSplits: payrollSplits,
        targetMonthKey: monthKey,
        minMonthKey: WALLET_START_MONTH_KEY,
        currentMonth: clampWalletMonth(currentMonthKey()),
      }),
    [entries, transfers, payerContext, closings, payrollSplits, monthKey],
  );

  const activeMonth = useMemo(() => {
    const found = walletTimeline.byMonth.get(monthKey);
    if (found) return found;
    return walletTimeline.months[walletTimeline.months.length - 1]!;
  }, [walletTimeline, monthKey]);

  const monthOptionsDesc = useMemo(
    () => walletTimeline.months.map((m) => m.monthKey).slice().reverse(),
    [walletTimeline.months],
  );

  const prevMonthKey = useMemo(() => shiftMonth(monthKey, -1), [monthKey]);
  const canGoPrevMonth = monthKey > WALLET_START_MONTH_KEY;
  const nextMonthKey = useMemo(() => shiftMonth(monthKey, 1), [monthKey]);
  const monthLabel = useMemo(() => formatMonthLabel(monthKey), [monthKey]);
  const prevMonthLabel = useMemo(() => formatMonthLabel(prevMonthKey), [prevMonthKey]);

  // Liquidity ratio between cash and bank
  const liquidityRatio = useMemo(() => {
    const positiveCash = Math.max(0, activeMonth.cashClosing);
    const positiveBank = Math.max(0, activeMonth.bankClosing);
    const sumPositive = positiveCash + positiveBank;
    if (sumPositive <= 0) {
      return { cashPct: 0, bankPct: 0, hasPositiveSplit: false };
    }
    const cashPct = Math.round((positiveCash / sumPositive) * 100);
    return {
      cashPct,
      bankPct: 100 - cashPct,
      hasPositiveSplit: true,
    };
  }, [activeMonth.cashClosing, activeMonth.bankClosing]);

  const cashInflowTotal = round2(activeMonth.cashIncome + activeMonth.transfersToCash);
  const cashOutflowTotal = round2(activeMonth.cashExpense + activeMonth.transfersToBank);
  const bankInflowTotal = round2(activeMonth.bankIncome + activeMonth.transfersToBank);
  const bankOutflowTotal = round2(activeMonth.bankExpense + activeMonth.transfersToCash);
  const cashNetMonth = round2(activeMonth.cashClosing - activeMonth.cashOpening);
  const bankNetMonth = round2(activeMonth.bankClosing - activeMonth.bankOpening);
  const cashFlowSum = cashInflowTotal + cashOutflowTotal;
  const cashInflowBarPct =
    cashFlowSum > 0 ? Math.round((cashInflowTotal / cashFlowSum) * 100) : 50;
  const bankFlowSum = bankInflowTotal + bankOutflowTotal;
  const bankInflowBarPct =
    bankFlowSum > 0 ? Math.round((bankInflowTotal / bankFlowSum) * 100) : 50;

  const isFiltered = channelFilter !== 'all' || searchQuery.trim() !== '';

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeMonth.rows.filter((row) => {
      if (channelFilter === 'cash' && row.cashDelta === 0) return false;
      if (channelFilter === 'bank' && row.bankDelta === 0) return false;
      if (channelFilter === 'transfer' && row.kind !== 'transfer') return false;
      if (q) {
        const desc =
          row.kind === 'ledger' && row.entry
            ? formatLedgerEntryDescription(row.entry, payerContext).toLowerCase()
            : `${row.description} ${row.transfer?.note || ''}`.toLowerCase();
        const catName = row.entry ? (catMap.get(row.entry.categoryId)?.name || '').toLowerCase() : '';
        if (!desc.includes(q) && !catName.includes(q)) return false;
      }
      return true;
    });
  }, [activeMonth.rows, channelFilter, searchQuery, payerContext, catMap]);

  const filteredSums = useMemo(() => {
    let cashNet = 0;
    let bankNet = 0;
    for (const r of filteredRows) {
      cashNet += r.cashDelta;
      bankNet += r.bankDelta;
    }
    return { cashNet: round2(cashNet), bankNet: round2(bankNet) };
  }, [filteredRows]);

  const openCreateTransfer = (direction: WalletTransferDirection) => {
    setEditingTransfer(null);
    setTransferModalMode('standard');
    setTransferDirection(direction);
    setTransferDate(defaultDateForMonth(monthKey));
    setTransferAmount('');
    setTransferDesc('');
    setTransferNote('');
    setTransferModalOpen(true);
  };

  const openCreateExchangeTransfer = () => {
    setEditingTransfer(null);
    setTransferModalMode('exchange');
    setTransferDirection('cash_to_bank');
    setTransferDate(defaultDateForMonth(monthKey));
    setTransferAmount('');
    setTransferDesc('');
    setTransferNote('');
    setTransferModalOpen(true);
  };

  const openEditTransfer = (transfer: FaWalletTransfer) => {
    setEditingTransfer(transfer);
    setTransferModalMode(transfer.description.trim().startsWith('แลกเงินโอน') ? 'exchange' : 'standard');
    setTransferDirection(transfer.direction);
    setTransferDate(transfer.transferDate);
    setTransferAmount(transfer.amount);
    setTransferDesc(transfer.description);
    setTransferNote(transfer.note);
    setTransferModalOpen(true);
  };

  // Live before -> after balance preview inside transfer modal
  const transferPreview = useMemo(() => {
    const amt = transferAmount === '' ? 0 : round2(Number(transferAmount) || 0);
    // If editing an existing transfer in the active month, unwind its previous delta first
    let baseCash = activeMonth.cashClosing;
    let baseBank = activeMonth.bankClosing;
    if (editingTransfer && editingTransfer.transferDate.slice(0, 7) === monthKey) {
      if (editingTransfer.direction === 'bank_to_cash') {
        baseCash = round2(baseCash - editingTransfer.amount);
        baseBank = round2(baseBank + editingTransfer.amount);
      } else {
        baseCash = round2(baseCash + editingTransfer.amount);
        baseBank = round2(baseBank - editingTransfer.amount);
      }
    }
    const nextCash =
      transferDirection === 'bank_to_cash' ? round2(baseCash + amt) : round2(baseCash - amt);
    const nextBank =
      transferDirection === 'bank_to_cash' ? round2(baseBank - amt) : round2(baseBank + amt);
    const sourceAvailable = transferDirection === 'bank_to_cash' ? baseBank : baseCash;
    const sourceWillGoNegative =
      amt > 0 && (transferDirection === 'bank_to_cash' ? nextBank < 0 : nextCash < 0);
    return {
      amt,
      baseCash,
      baseBank,
      nextCash,
      nextBank,
      sourceAvailable,
      sourceWillGoNegative,
    };
  }, [
    transferAmount,
    transferDirection,
    activeMonth.cashClosing,
    activeMonth.bankClosing,
    editingTransfer,
    monthKey,
  ]);

  const handleSaveTransfer = async (e: FormEvent) => {
    e.preventDefault();
    if (transferAmount === '' || Number(transferAmount) <= 0 || !transferDate) return;
    setTransferBusy(true);
    setError('');
    setStatusMessage('');
    try {
      const effectiveDesc =
        transferDesc.trim() ||
        (transferModalMode === 'exchange'
          ? transferDirection === 'cash_to_bank'
            ? 'แลกเงินโอน (จ่ายเงินสด รับเงินโอนเข้าบัญชี)'
            : 'แลกเงินโอน (โอนจากบัญชี รับเงินสด)'
          : '');
      const saved = await saveWalletTransfer({
        id: editingTransfer?.id,
        transferDate,
        direction: transferDirection,
        amount: Number(transferAmount),
        description: effectiveDesc,
        note: transferNote.trim(),
        createdBy: user?.displayName || user?.username || null,
      });

      void recordAuditLog({
        module: 'wallet',
        operation: editingTransfer ? 'update' : 'create',
        entityLabel: `${saved.description} (${formatThaiShortDate(saved.transferDate)})`,
        entityId: saved.id,
        actor: user,
        summary: WALLET_TRANSFER_DIRECTION_LABEL[saved.direction],
        changes: diffWalletTransfer(editingTransfer, saved),
      });

      setTransferModalOpen(false);
      setStatusMessage(
        editingTransfer
          ? `แก้ไขรายการโอนย้าย "${saved.description}" เรียบร้อย`
          : transferModalMode === 'exchange'
            ? saved.direction === 'cash_to_bank'
              ? `บันทึกแลกเงินโอน (เงินสด → ธนาคาร) ${formatMoney(saved.amount)} บาทเรียบร้อย`
              : `บันทึกแลกเงินโอน (ธนาคาร → เงินสด) ${formatMoney(saved.amount)} บาทเรียบร้อย`
            : saved.direction === 'bank_to_cash'
              ? `บันทึกเบิก/ถอนเป็นเงินสด ${formatMoney(saved.amount)} บาทเรียบร้อย`
              : `บันทึกฝากเงินสดเข้าธนาคาร ${formatMoney(saved.amount)} บาทเรียบร้อย`,
      );
      const savedMonth = saved.transferDate.slice(0, 7);
      if (isMonthKey(savedMonth) && savedMonth !== monthKey) {
        setActiveMonth(savedMonth);
      }
      await reload({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกรายการโอนย้ายไม่สำเร็จ');
    } finally {
      setTransferBusy(false);
    }
  };

  const handleDeleteTransfer = async (transfer: FaWalletTransfer) => {
    if (
      !window.confirm(
        `ลบรายการ "${transfer.description}" (${formatMoney(transfer.amount)} บาท) วันที่ ${formatThaiShortDate(transfer.transferDate)}?`,
      )
    ) {
      return;
    }
    setError('');
    setStatusMessage('');
    try {
      await deleteWalletTransfer(transfer.id);
      void recordAuditLog({
        module: 'wallet',
        operation: 'delete',
        entityLabel: `${transfer.description} (${formatThaiShortDate(transfer.transferDate)})`,
        entityId: transfer.id,
        actor: user,
        summary: `ลบรายการ${WALLET_TRANSFER_DIRECTION_LABEL[transfer.direction]}`,
        changes: diffWalletTransfer(transfer, {}),
      });
      setStatusMessage(`ลบรายการ "${transfer.description}" แล้ว`);
      await reload({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ลบรายการโอนย้ายไม่สำเร็จ');
    }
  };

  const handleDeleteLedgerEntry = async (entry: FaLedgerEntry) => {
    if (activeMonth.companyMonth.isClosed) return;
    const cleanDesc = formatLedgerEntryDescription(entry, payerContext);
    if (
      !window.confirm(
        `ลบรายการ "${cleanDesc}" (${formatMoney(entry.amount)} บาท) วันที่ ${formatThaiShortDate(entry.date)} ออกจากสมุดบัญชี?`,
      )
    ) {
      return;
    }
    setDeletingEntryId(entry.id);
    setError('');
    setStatusMessage('');
    try {
      await deleteLedgerEntry(entry.id);
      void recordAuditLog({
        module: 'ledger',
        operation: 'delete',
        entityLabel: `${cleanDesc} (${formatThaiShortDate(entry.date)})`,
        entityId: entry.id,
        actor: user,
        summary: 'ลบรายการจากหน้าเป๋าตัง',
        changes: diffLedgerEntry(entry, {}, catNameById),
      });
      setStatusMessage(`ลบรายการ "${cleanDesc}" แล้ว`);
      await reload({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ลบรายการไม่สำเร็จ');
    } finally {
      setDeletingEntryId(null);
    }
  };

  const handleToggleRowChannel = async (row: WalletActivityRow, nextChannel: PaymentChannel) => {
    const entry = row.entry;
    if (!entry || !row.canToggleChannel || activeMonth.companyMonth.isClosed) return;
    const prevChannel: PaymentChannel = entry.paymentChannel === 'cash' ? 'cash' : 'bank';
    if (prevChannel === nextChannel) return;

    setChannelBusyId(entry.id);
    setError('');
    setStatusMessage('');
    try {
      const advTarget = isDerivedSalaryAdvanceEntry(entry)
        ? parseSalaryAdvanceLedgerSourceId(entry.sourceId)
        : null;
      if (advTarget) {
        await updateSalaryAdvancePaymentChannel(advTarget.advanceId, nextChannel);
      } else {
        await updateLedgerEntryPaymentChannel(entry.id, nextChannel);
      }
      setEntries((prev) =>
        prev.map((item) =>
          item.id === entry.id ? { ...item, paymentChannel: nextChannel } : item,
        ),
      );
      const cleanDesc = formatLedgerEntryDescription(entry, payerContext);
      void recordAuditLog({
        module: 'wallet',
        operation: 'update',
        entityLabel: `${cleanDesc} (${formatThaiShortDate(entry.date)})`,
        entityId: entry.id,
        actor: user,
        summary: `เปลี่ยนช่องทางรับ-จ่ายเป็น${PAYMENT_CHANNEL_LABEL[nextChannel]}`,
        changes: diffFields([
          {
            label: 'ช่องทางรับ-จ่าย',
            before: PAYMENT_CHANNEL_LABEL[prevChannel],
            after: PAYMENT_CHANNEL_LABEL[nextChannel],
          },
        ]),
      });
      setStatusMessage(
        `เปลี่ยน "${cleanDesc}" เป็น${PAYMENT_CHANNEL_LABEL[nextChannel]}เรียบร้อย`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เปลี่ยนช่องทางรับ-จ่ายไม่สำเร็จ');
    } finally {
      setChannelBusyId(null);
    }
  };

  const openOpeningSplitModal = () => {
    setOpeningCashInput(String(activeMonth.cashOpening));
    setOpeningBankInput(String(activeMonth.bankOpening));
    setOpeningModalOpen(true);
  };

  const previewOpeningCash =
    openingCashInput.trim() !== '' && Number.isFinite(Number(openingCashInput.trim()))
      ? round2(Number(openingCashInput.trim()))
      : 0;
  const previewOpeningBank =
    openingBankInput.trim() !== '' && Number.isFinite(Number(openingBankInput.trim()))
      ? round2(Number(openingBankInput.trim()))
      : 0;
  const previewOpeningTotal = round2(previewOpeningCash + previewOpeningBank);

  const handleSaveOpeningSplit = async (e: FormEvent) => {
    e.preventDefault();
    if (
      !Number.isFinite(Number(openingCashInput.trim() || 0)) ||
      !Number.isFinite(Number(openingBankInput.trim() || 0))
    ) {
      return;
    }
    setOpeningBusy(true);
    setError('');
    setStatusMessage('');
    try {
      const nextTotal = previewOpeningTotal;
      const shouldSetOverride =
        activeMonth.companyMonth.openingSource === 'manual' ||
        nextTotal !== activeMonth.companyMonth.autoCarriedOpening;
      const saved = await saveWalletOpeningSplit({
        monthKey,
        openingCashBalance: previewOpeningCash,
        openingOverride: shouldSetOverride ? nextTotal : null,
        existing: activeMonth.companyMonth.closing,
      });
      setClosings((prev) => {
        const rest = prev.filter((c) => c.monthKey !== saved.monthKey);
        return [...rest, saved].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
      });
      setOpeningModalOpen(false);
      setStatusMessage(
        `ตั้งยอดยกมาเดือน${monthLabel} (เงินสด ${formatMoney(previewOpeningCash)} / ธนาคาร ${formatMoney(previewOpeningBank)} บาท) เรียบร้อย`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกยอดยกมาไม่สำเร็จ');
    } finally {
      setOpeningBusy(false);
    }
  };

  const handleResetOpeningSplit = async () => {
    setOpeningBusy(true);
    setError('');
    setStatusMessage('');
    try {
      const saved = await saveWalletOpeningSplit({
        monthKey,
        openingCashBalance: null,
        openingOverride: null,
        existing: activeMonth.companyMonth.closing,
      });
      setClosings((prev) => {
        const rest = prev.filter((c) => c.monthKey !== saved.monthKey);
        return [...rest, saved].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
      });
      setOpeningModalOpen(false);
      setStatusMessage(`คืนค่ายอดยกมาเดือน${monthLabel}ให้ยกมาจากเดือนก่อนอัตโนมัติแล้ว`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'คืนค่ายอดยกมาไม่สำเร็จ');
    } finally {
      setOpeningBusy(false);
    }
  };

  const renderChannelControl = (row: WalletActivityRow, displayDesc: string) => {
    const entry = row.entry;
    const transfer = row.transfer;
    const currentChannel: PaymentChannel = entry?.paymentChannel === 'cash' ? 'cash' : 'bank';

    if (row.kind === 'transfer' && transfer) {
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50/70 px-2 py-0.5 text-[11px] font-medium text-amber-900">
          {transfer.direction === 'bank_to_cash' ? 'ธนาคาร → เงินสด' : 'เงินสด → ธนาคาร'}
        </span>
      );
    }
    if (row.canToggleChannel && entry && !activeMonth.companyMonth.isClosed) {
      return (
        <ChannelPillSwitch
          label={`ช่องทางของ ${displayDesc}`}
          value={currentChannel}
          disabled={channelBusyId === entry.id}
          onChange={(next) => void handleToggleRowChannel(row, next)}
        />
      );
    }
    if (row.channelKind === 'mixed') {
      return (
        <span className="inline-flex rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-800">
          เงินสด + โอน
        </span>
      );
    }
    if (row.channelKind === 'cash') {
      return (
        <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800">
          เงินสด
        </span>
      );
    }
    return (
      <span className="inline-flex rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-medium text-sky-800">
        บัญชีธนาคาร
      </span>
    );
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      {/* Top Executive Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-ink">เป๋าตัง</h2>
          <p className="mt-0.5 text-sm text-muted">
            บริหารเงินสดในมือและเงินในบัญชีธนาคาร เชื่อมยอดตรงกับสมุดรายรับ-รายจ่าย
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-lg border border-border bg-white p-1 shadow-sm">
            <button
              type="button"
              aria-label="เดือนก่อนหน้า"
              disabled={!canGoPrevMonth}
              onClick={() => canGoPrevMonth && setActiveMonth(prevMonthKey)}
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-slate-100 hover:text-ink cursor-pointer disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent"
            >
              <ChevronLeft size={16} aria-hidden />
            </button>
            <Select
              aria-label="เลือกเดือนเป๋าตัง"
              value={monthKey}
              onChange={(e) => setActiveMonth(e.target.value)}
              className="h-8 min-w-[9.5rem] border-0 bg-transparent py-0 text-sm font-semibold text-ink shadow-none focus:ring-0"
            >
              {monthOptionsDesc.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m)}
                </option>
              ))}
            </Select>
            <button
              type="button"
              aria-label="เดือนถัดไป"
              onClick={() => setActiveMonth(nextMonthKey)}
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-slate-100 hover:text-ink cursor-pointer"
            >
              <ChevronRight size={16} aria-hidden />
            </button>
          </div>

          <Link
            to={`/company-ledger?month=${encodeURIComponent(monthKey)}`}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-border bg-white px-3.5 text-xs font-medium text-ink shadow-sm transition-colors hover:border-slate-300 hover:bg-slate-50"
          >
            สมุดรายรับ-รายจ่าย
            <ArrowRight size={13} aria-hidden />
          </Link>
        </div>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-DEFAULT border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}

      {statusMessage ? (
        <p
          role="status"
          className="rounded-DEFAULT border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900"
        >
          {statusMessage}
        </p>
      ) : null}

      {/* Asymmetric Executive Treasury Command Grid */}
      <section
        aria-label="สรุปยอดคงเหลือในเป๋าตัง"
        className="grid gap-4 lg:grid-cols-12 lg:items-stretch"
      >
        {/* Left Hero: Total Liquidity Vault Card (Obsidian & Brushed Gold — Clickable) */}
        <div
          aria-label="ยอดรวมเงินทั้งหมดที่เหลืออยู่"
          onClick={() => setDetailCardKind('total')}
          className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-800 bg-[radial-gradient(ellipse_at_top_right,_rgba(197,165,90,0.22),_transparent_56%),linear-gradient(155deg,#080f1c_0%,#0f1c31_58%,#0b1424_100%)] text-white shadow-md transition-all duration-200 hover:-translate-y-0.5 hover:border-[#c5a55a]/60 hover:shadow-lg cursor-pointer lg:col-span-5"
        >
          {/* Signature GoldenMole brushed gold top bezel */}
          <div
            aria-hidden
            className="h-1 w-full bg-gradient-to-r from-[#c5a55a] via-[#ecd596] to-[#c5a55a]/30"
          />

          <div className="relative flex flex-1 flex-col justify-between p-5 sm:p-6">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#c5a55a]/25 to-[#c5a55a]/5 text-[#ebd18c] ring-1 ring-[#c5a55a]/40 shadow-inner">
                    <WalletCards size={17} aria-hidden />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-white">
                      ยอดรวมเงินทั้งหมดที่เหลืออยู่
                    </p>
                    <p className="inline-flex items-center gap-1 text-[11px] text-emerald-300/90">
                      <CheckCircle2 size={11} aria-hidden />
                      ตรงกับรายรับ-รายจ่าย 100%
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  aria-label="ดูรายละเอียดยอดรวมเงินทั้งหมดที่เหลืออยู่"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDetailCardKind('total');
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] px-2.5 py-1 text-[11px] font-medium text-[#ebd18c] ring-1 ring-white/15 transition-colors hover:bg-white/[0.16] cursor-pointer"
                >
                  ดูรายละเอียด
                  <ChevronRight size={13} aria-hidden />
                </button>
              </div>

              <div className="mt-6">
                <p
                  className={`text-3xl font-bold tabular-nums tracking-tight sm:text-[38px] sm:leading-none ${
                    activeMonth.totalClosing < 0 ? 'text-rose-300' : 'text-white'
                  }`}
                >
                  <span className="mr-1 text-xl font-medium text-[#c5a55a]">฿</span>
                  {formatMoney(activeMonth.totalClosing)}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs tabular-nums">
                  <span
                    className={`inline-flex items-center rounded-md px-2 py-0.5 font-medium ${
                      activeMonth.companyMonth.monthlyNet >= 0
                        ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/25'
                        : 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/25'
                    }`}
                  >
                    สุทธิเดือนนี้ {formatSignedMoney(activeMonth.companyMonth.monthlyNet)} บ.
                  </span>
                  <span className="text-slate-400">
                    ยกมา {formatMoney(activeMonth.totalOpening)} บ.
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] tabular-nums">
                  <div className="rounded-lg bg-white/[0.04] px-3 py-2 ring-1 ring-white/10">
                    <span className="text-slate-400">รายรับรวมเดือนนี้</span>
                    <p className="mt-0.5 font-semibold text-emerald-300">
                      +{formatMoney(activeMonth.companyMonth.income)} บ.
                    </p>
                  </div>
                  <div className="rounded-lg bg-white/[0.04] px-3 py-2 ring-1 ring-white/10">
                    <span className="text-slate-400">รายจ่ายรวมเดือนนี้</span>
                    <p className="mt-0.5 font-semibold text-rose-300">
                      −{formatMoney(activeMonth.companyMonth.expense)} บ.
                    </p>
                  </div>
                </div>
              </div>

              {/* Cash vs Bank Proportion Meter */}
              <div className="mt-4 rounded-xl bg-white/[0.05] p-3.5 ring-1 ring-white/10">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">สัดส่วนเงินสด / บัญชีธนาคาร</span>
                  {liquidityRatio.hasPositiveSplit ? (
                    <span className="tabular-nums text-slate-300">
                      สด <strong className="text-emerald-300">{liquidityRatio.cashPct}%</strong>
                      {' · '}
                      ธนาคาร <strong className="text-sky-300">{liquidityRatio.bankPct}%</strong>
                    </span>
                  ) : (
                    <span className="text-slate-400">ยังไม่มียอดคงเหลือบวก</span>
                  )}
                </div>

                <div className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-800/90">
                  {liquidityRatio.hasPositiveSplit ? (
                    <>
                      <div
                        className="h-full bg-gradient-to-r from-emerald-500 to-emerald-300 transition-all duration-300"
                        style={{ width: `${liquidityRatio.cashPct}%` }}
                      />
                      <div
                        className="h-full bg-gradient-to-r from-sky-500 to-cyan-300 transition-all duration-300"
                        style={{ width: `${liquidityRatio.bankPct}%` }}
                      />
                    </>
                  ) : null}
                </div>

                {activeMonth.cashClosing < 0 ? (
                  <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-amber-300">
                    <AlertTriangle size={12} className="shrink-0" aria-hidden />
                    ยอดเงินสดติดลบ {formatMoney(activeMonth.cashClosing)} บาท — บันทึกเบิก/ถอนเงินสดเพื่อปรับให้ตรงเงินจริง
                  </p>
                ) : null}
              </div>
            </div>

            {/* Primary Treasury Commands */}
            <div className="mt-5 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openCreateTransfer('bank_to_cash');
                  }}
                  className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#c5a55a] to-[#d9bc73] px-3 py-2.5 text-xs font-semibold text-slate-950 shadow-sm transition-all hover:brightness-105 cursor-pointer sm:text-sm"
                >
                  <Banknote size={16} aria-hidden />
                  เบิก/ถอนเป็นเงินสด
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openCreateExchangeTransfer();
                  }}
                  className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-sky-500/20 px-3 py-2.5 text-xs font-semibold text-sky-100 ring-1 ring-sky-400/40 shadow-sm transition-all hover:bg-sky-500/30 cursor-pointer sm:text-sm"
                >
                  <ArrowLeftRight size={16} aria-hidden />
                  แลกเงินโอน
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openCreateTransfer('cash_to_bank');
                  }}
                  className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-white/[0.08] px-3 py-2 text-xs font-medium text-slate-100 ring-1 ring-white/15 transition-colors hover:bg-white/[0.16] cursor-pointer"
                >
                  <Landmark size={14} aria-hidden />
                  ฝากเข้าธนาคาร
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openOpeningSplitModal();
                  }}
                  className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-white/[0.08] px-3 py-2 text-xs font-medium text-slate-100 ring-1 ring-white/15 transition-colors hover:bg-white/[0.16] cursor-pointer"
                >
                  <SlidersHorizontal size={14} aria-hidden />
                  ตั้งยอดยกมา
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right Side: 2 Clickable Executive Account Vault Cards + Monthly Trend Chart */}
        <div className="flex flex-col justify-between gap-4 lg:col-span-7">
          <div className="grid gap-4 sm:grid-cols-2">
            {/* Vault 1: Cash In Hand (Clickable Emerald Cash Vault Card) */}
            <div
              aria-label="เงินสดคงเหลือ"
              onClick={() => setDetailCardKind('cash')}
              className={`group relative flex flex-col justify-between overflow-hidden rounded-2xl border shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md cursor-pointer ${
                activeMonth.cashClosing < 0
                  ? 'border-rose-200 bg-[radial-gradient(circle_at_top_right,_rgba(244,63,94,0.12),_transparent_60%),linear-gradient(160deg,#ffffff_0%,#fff5f6_100%)] hover:border-rose-300'
                  : 'border-emerald-200/90 bg-[radial-gradient(circle_at_top_right,_rgba(16,185,129,0.15),_transparent_58%),linear-gradient(160deg,#ffffff_0%,#f1fbf5_100%)] hover:border-emerald-400/80'
              }`}
            >
              <div
                aria-hidden
                className={`h-1 w-full ${
                  activeMonth.cashClosing < 0
                    ? 'bg-gradient-to-r from-rose-600 via-rose-400 to-rose-200'
                    : 'bg-gradient-to-r from-emerald-700 via-emerald-500 to-teal-300'
                }`}
              />

              <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-sm ring-1 ${
                          activeMonth.cashClosing < 0
                            ? 'bg-rose-600 text-white ring-rose-500/40'
                            : 'bg-gradient-to-br from-emerald-700 to-emerald-600 text-white ring-emerald-500/30'
                        }`}
                      >
                        <Banknote size={19} aria-hidden />
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-ink">เงินสดคงเหลือ</p>
                        <p className="text-[11px] tabular-nums text-emerald-800/80">
                          {liquidityRatio.hasPositiveSplit
                            ? `${liquidityRatio.cashPct}% ของยอดรวม`
                            : 'กระเป๋าเงินสดในมือ'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      aria-label="ดูรายละเอียดเงินสดคงเหลือ"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDetailCardKind('cash');
                      }}
                      className="inline-flex items-center gap-0.5 rounded-full border border-emerald-200/90 bg-white/90 px-2.5 py-1 text-[11px] font-medium text-emerald-900 shadow-sm transition-colors group-hover:border-emerald-400 group-hover:bg-emerald-700 group-hover:text-white cursor-pointer"
                    >
                      รายละเอียด
                      <ChevronRight size={12} aria-hidden />
                    </button>
                  </div>

                  <div className="mt-4">
                    <p
                      className={`text-2xl font-bold tabular-nums tracking-tight sm:text-[30px] sm:leading-tight ${
                        activeMonth.cashClosing < 0 ? 'text-rose-700' : 'text-ink'
                      }`}
                    >
                      <span className="mr-0.5 text-lg font-medium text-emerald-700/80">฿</span>
                      {formatMoney(activeMonth.cashClosing)}
                    </p>
                    <p className="mt-1 text-[11px] tabular-nums text-muted">
                      เดือนนี้{' '}
                      <strong
                        className={
                          cashNetMonth >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }
                      >
                        {formatSignedMoney(cashNetMonth)} บ.
                      </strong>
                    </p>
                  </div>

                  {/* Mini Inflow / Outflow Ratio Meter */}
                  <div className="mt-3.5">
                    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-300"
                        style={{ width: `${cashInflowBarPct}%` }}
                      />
                      <div
                        className="h-full bg-rose-400 transition-all duration-300"
                        style={{ width: `${100 - cashInflowBarPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl border border-emerald-200/60 bg-white/80 px-2.5 py-2">
                      <p className="text-[11px] text-emerald-900/70">เงินสดเข้า</p>
                      <p className="mt-0.5 font-semibold tabular-nums text-emerald-800">
                        +{formatMoney(cashInflowTotal)}
                      </p>
                      <p className="mt-0.5 text-[10px] tabular-nums text-muted">
                        รับ {formatMoney(activeMonth.cashIncome)} / ถอน{' '}
                        {formatMoney(activeMonth.transfersToCash)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-rose-200/50 bg-white/80 px-2.5 py-2">
                      <p className="text-[11px] text-rose-900/70">เงินสดออก</p>
                      <p className="mt-0.5 font-semibold tabular-nums text-rose-700">
                        −{formatMoney(cashOutflowTotal)}
                      </p>
                      <p className="mt-0.5 text-[10px] tabular-nums text-muted">
                        จ่าย {formatMoney(activeMonth.cashExpense)} / ฝาก{' '}
                        {formatMoney(activeMonth.transfersToBank)}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-3.5 flex items-center justify-between border-t border-emerald-200/60 pt-2.5 text-[11px] text-muted">
                  <span className="tabular-nums">
                    ยกมา {formatMoney(activeMonth.cashOpening)} บ.
                  </span>
                  <span className="font-medium text-emerald-800">
                    {activeMonth.cashRowCount} รายการ
                  </span>
                </div>
              </div>
            </div>

            {/* Vault 2: Bank Account (Clickable Corporate Bank Platinum Card) */}
            <div
              aria-label="เงินในบัญชีธนาคารคงเหลือ"
              onClick={() => setDetailCardKind('bank')}
              className={`group relative flex flex-col justify-between overflow-hidden rounded-2xl border shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md cursor-pointer ${
                activeMonth.bankClosing < 0
                  ? 'border-rose-200 bg-[radial-gradient(circle_at_top_right,_rgba(244,63,94,0.12),_transparent_60%),linear-gradient(160deg,#ffffff_0%,#fff5f6_100%)] hover:border-rose-300'
                  : 'border-sky-200/90 bg-[radial-gradient(circle_at_top_right,_rgba(3,105,161,0.15),_transparent_58%),linear-gradient(160deg,#ffffff_0%,#f0f7fd_100%)] hover:border-sky-400/80'
              }`}
            >
              <div
                aria-hidden
                className={`h-1 w-full ${
                  activeMonth.bankClosing < 0
                    ? 'bg-gradient-to-r from-rose-600 via-rose-400 to-rose-200'
                    : 'bg-gradient-to-r from-sky-800 via-sky-600 to-cyan-400'
                }`}
              />

              <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-sm ring-1 ${
                          activeMonth.bankClosing < 0
                            ? 'bg-rose-600 text-white ring-rose-500/40'
                            : 'bg-gradient-to-br from-sky-800 to-sky-600 text-white ring-sky-500/30'
                        }`}
                      >
                        <Landmark size={19} aria-hidden />
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-ink">
                          เงินในบัญชีธนาคารคงเหลือ
                        </p>
                        <p className="text-[11px] tabular-nums text-sky-900/80">
                          {liquidityRatio.hasPositiveSplit
                            ? `${liquidityRatio.bankPct}% ของยอดรวม`
                            : 'บัญชีธนาคารบริษัท'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      aria-label="ดูรายละเอียดเงินในบัญชีธนาคารคงเหลือ"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDetailCardKind('bank');
                      }}
                      className="inline-flex items-center gap-0.5 rounded-full border border-sky-200/90 bg-white/90 px-2.5 py-1 text-[11px] font-medium text-sky-900 shadow-sm transition-colors group-hover:border-sky-500 group-hover:bg-sky-700 group-hover:text-white cursor-pointer"
                    >
                      รายละเอียด
                      <ChevronRight size={12} aria-hidden />
                    </button>
                  </div>

                  <div className="mt-4">
                    <p
                      className={`text-2xl font-bold tabular-nums tracking-tight sm:text-[30px] sm:leading-tight ${
                        activeMonth.bankClosing < 0 ? 'text-rose-700' : 'text-ink'
                      }`}
                    >
                      <span className="mr-0.5 text-lg font-medium text-sky-700/80">฿</span>
                      {formatMoney(activeMonth.bankClosing)}
                    </p>
                    <p className="mt-1 text-[11px] tabular-nums text-muted">
                      เดือนนี้{' '}
                      <strong
                        className={
                          bankNetMonth >= 0 ? 'text-sky-800' : 'text-rose-700'
                        }
                      >
                        {formatSignedMoney(bankNetMonth)} บ.
                      </strong>
                    </p>
                  </div>

                  {/* Mini Inflow / Outflow Ratio Meter */}
                  <div className="mt-3.5">
                    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                      <div
                        className="h-full bg-sky-600 transition-all duration-300"
                        style={{ width: `${bankInflowBarPct}%` }}
                      />
                      <div
                        className="h-full bg-rose-400 transition-all duration-300"
                        style={{ width: `${100 - bankInflowBarPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl border border-sky-200/60 bg-white/80 px-2.5 py-2">
                      <p className="text-[11px] text-sky-900/70">เงินเข้าบัญชี</p>
                      <p className="mt-0.5 font-semibold tabular-nums text-sky-800">
                        +{formatMoney(bankInflowTotal)}
                      </p>
                      <p className="mt-0.5 text-[10px] tabular-nums text-muted">
                        รับ {formatMoney(activeMonth.bankIncome)} / ฝาก{' '}
                        {formatMoney(activeMonth.transfersToBank)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200/70 bg-white/80 px-2.5 py-2">
                      <p className="text-[11px] text-slate-700">เงินออกบัญชี</p>
                      <p className="mt-0.5 font-semibold tabular-nums text-rose-700">
                        −{formatMoney(bankOutflowTotal)}
                      </p>
                      <p className="mt-0.5 text-[10px] tabular-nums text-muted">
                        จ่าย {formatMoney(activeMonth.bankExpense)} / ถอน{' '}
                        {formatMoney(activeMonth.transfersToCash)}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-3.5 flex items-center justify-between border-t border-sky-200/60 pt-2.5 text-[11px] text-muted">
                  <span className="tabular-nums">
                    ยกมา {formatMoney(activeMonth.bankOpening)} บ.
                  </span>
                  <span className="font-medium text-sky-900">
                    {activeMonth.bankRowCount} รายการ
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Monthly Balance Trend Chart */}
          <WalletBalanceChart
            months={walletTimeline.months}
            activeMonthKey={monthKey}
            onSelectMonth={setActiveMonth}
          />
        </div>
      </section>

      {/* Internal Transfers & Excluded Advances Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-white px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2 text-muted">
          <ArrowLeftRight size={14} className="shrink-0 text-amber-600" aria-hidden />
          {activeMonth.transferCount > 0 ? (
            <span className="tabular-nums">
              เดือนนี้มีการโอนย้ายเงินสด/ธนาคาร{' '}
              <strong className="text-ink">{activeMonth.transferCount} รายการ</strong> (ถอนสด{' '}
              <strong className="text-emerald-800">
                {formatMoney(activeMonth.transfersToCash)}
              </strong>{' '}
              / ฝากธนาคาร{' '}
              <strong className="text-sky-800">
                {formatMoney(activeMonth.transfersToBank)}
              </strong>{' '}
              บาท) — ไม่นับเป็นรายจ่ายซ้ำ
            </span>
          ) : (
            <span>
              การเบิก/ถอนเป็นเงินสดและการฝากเข้าธนาคารเป็นการย้ายเงินภายใน ไม่นับเป็นรายรับหรือรายจ่ายซ้ำในหน้ารายรับ-รายจ่าย
            </span>
          )}
          {activeMonth.transferCount > 0 && channelFilter !== 'transfer' ? (
            <button
              type="button"
              onClick={() => setChannelFilter('transfer')}
              className="font-semibold text-accent hover:underline cursor-pointer"
            >
              ดูรายการโอนย้าย
            </button>
          ) : null}
        </div>

        {activeMonth.companyMonth.excludedAdvanceCount > 0 ? (
          <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-0.5 text-[11px] font-medium text-amber-950">
            ไม่หักสำรองจ่ายค้างคืน {activeMonth.companyMonth.excludedAdvanceCount} รายการ (
            {formatMoney(activeMonth.companyMonth.excludedAdvanceAmount)} บาท)
          </span>
        ) : null}
      </div>

      {/* Statement Ledger Card */}
      <Card className="overflow-hidden rounded-2xl p-0 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-5">
          <div>
            <h3 className="text-base font-semibold text-ink">
              รายการเคลื่อนไหวเป๋าตัง เดือน{monthLabel}
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              แตะสลับ ธนาคาร / เงินสด ได้ทันทีในแถวรายการทั่วไป ส่วนเงินเดือนและสำรองจ่ายดึงช่องทางให้อัตโนมัติ
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex rounded-lg border border-border bg-slate-100/80 p-0.5 text-xs"
              role="group"
              aria-label="กรองตามช่องทางเงิน"
            >
              {(
                [
                  { id: 'all', label: `ทั้งหมด (${activeMonth.rows.length})` },
                  { id: 'cash', label: `เงินสด (${activeMonth.cashRowCount})` },
                  { id: 'bank', label: `บัญชีธนาคาร (${activeMonth.bankRowCount})` },
                  { id: 'transfer', label: `โอนย้าย (${activeMonth.transferCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={channelFilter === tab.id}
                  onClick={() => setChannelFilter(tab.id)}
                  className={[
                    'min-h-8 rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer',
                    channelFilter === tab.id
                      ? 'bg-white text-ink shadow-sm'
                      : 'text-muted hover:text-ink',
                  ].join(' ')}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search
                size={14}
                aria-hidden
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"
              />
              <Input
                aria-label="ค้นหารายการในเป๋าตัง"
                placeholder="ค้นหารายการ..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="min-h-9 w-44 pl-8 py-1.5 text-xs sm:w-52"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <p className="px-5 py-10 text-sm text-muted">กำลังโหลดข้อมูลเป๋าตัง…</p>
        ) : (
          <>
            {/* Mobile Banking Feed View (< md) */}
            <div className="divide-y divide-border md:hidden">
              {!isFiltered ? (
                <div className="flex items-center justify-between bg-slate-50/70 px-4 py-3 text-xs">
                  <div>
                    <p className="font-semibold text-ink">
                      {activeMonth.openingSplitSource === 'manual'
                        ? 'ยอดยกมาเริ่มต้น (กำหนดเอง)'
                        : activeMonth.openingSplitSource === 'carried'
                          ? `ยอดยกมาจาก${prevMonthLabel}`
                          : 'ยอดยกมาตั้งต้น'}
                    </p>
                    <p className="mt-0.5 tabular-nums text-muted">
                      สด {formatMoney(activeMonth.cashOpening)} / ธนาคาร{' '}
                      {formatMoney(activeMonth.bankOpening)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openOpeningSplitModal}
                    className="font-medium text-accent hover:underline cursor-pointer"
                  >
                    แก้ไข
                  </button>
                </div>
              ) : null}

              {filteredRows.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-muted">
                  {isFiltered
                    ? 'ไม่พบรายการที่ตรงกับตัวกรองในเดือนนี้'
                    : `ยังไม่มีรายการเคลื่อนไหวในเดือน${monthLabel}`}
                </p>
              ) : (
                filteredRows.map((row) => {
                  const entry = row.entry;
                  const transfer = row.transfer;
                  const displayDesc =
                    row.kind === 'ledger' && entry
                      ? formatLedgerEntryDescription(entry, payerContext)
                      : row.description;
                  const catName = entry
                    ? catMap.get(entry.categoryId)?.name || entry.categoryId
                    : null;
                  const canDeleteEntry =
                    row.kind === 'ledger' &&
                    Boolean(entry) &&
                    entry!.source === 'manual' &&
                    !isDerivedPayrollEntry(entry!) &&
                    !isDerivedSalaryAdvanceEntry(entry!) &&
                    !isDerivedExcavatorEntry(entry!) &&
                    !isDerivedTruckPaidEntry(entry!) &&
                    row.origin !== 'reimbursement_repaid' &&
                    !activeMonth.companyMonth.isClosed;
                  return (
                    <div
                      key={`mob-${row.kind}-${row.id}`}
                      className={`space-y-2.5 px-4 py-3.5 ${
                        row.kind === 'transfer' ? 'bg-amber-50/25' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex min-w-0 items-start gap-2.5">
                          <RowDirectionIcon row={row} />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-ink break-words">
                              {displayDesc}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                              <span className="tabular-nums">{formatThaiShortDate(row.date)}</span>
                              {catName ? (
                                <span className="rounded bg-slate-100 px-1.5 py-0.5">
                                  {catName}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        <div className="shrink-0 text-right tabular-nums">
                          {row.cashDelta !== 0 ? (
                            <p
                              className={`text-sm font-semibold ${
                                row.cashDelta > 0 ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              สด {formatSignedMoney(row.cashDelta)}
                            </p>
                          ) : null}
                          {row.bankDelta !== 0 ? (
                            <p
                              className={`text-sm font-semibold ${
                                row.bankDelta > 0 ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              ธนาคาร {formatSignedMoney(row.bankDelta)}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pl-10">
                        <div>{renderChannelControl(row, displayDesc)}</div>
                        <div className="flex items-center gap-2 text-[11px]">
                          {row.kind === 'transfer' && transfer ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditTransfer(transfer)}
                                className="font-medium text-accent hover:underline cursor-pointer"
                              >
                                แก้ไข
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteTransfer(transfer)}
                                className="font-medium text-destructive hover:underline cursor-pointer"
                              >
                                ลบ
                              </button>
                            </>
                          ) : (
                            <>
                              {!isFiltered ? (
                                <span className="tabular-nums text-muted">
                                  คงเหลือ สด {formatMoney(row.runningCash)} / ธนาคาร{' '}
                                  {formatMoney(row.runningBank)}
                                </span>
                              ) : null}
                              {canDeleteEntry && entry ? (
                                <button
                                  type="button"
                                  disabled={deletingEntryId === entry.id}
                                  aria-label={`ลบรายการ ${displayDesc}`}
                                  onClick={() => void handleDeleteLedgerEntry(entry)}
                                  className="font-medium text-destructive hover:underline cursor-pointer disabled:opacity-50"
                                >
                                  ลบ
                                </button>
                              ) : null}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Private-Banking Statement Table (>= md) */}
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-border bg-slate-50/90 text-xs font-medium text-muted">
                  <tr>
                    <th className="w-24 whitespace-nowrap px-4 py-3">วันที่</th>
                    <th className="min-w-[16rem] px-4 py-3">รายการ</th>
                    <th className="whitespace-nowrap px-4 py-3">ช่องทาง</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">เงินสด (+/−)</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">ธนาคาร (+/−)</th>
                    {!isFiltered ? (
                      <th className="whitespace-nowrap px-4 py-3 text-right">
                        คงเหลือสะสม
                      </th>
                    ) : null}
                    <th className="w-[1%] whitespace-nowrap px-4 py-3 text-right" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {!isFiltered ? (
                    <tr className="bg-slate-50/70 font-medium text-ink">
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted">
                        {formatThaiShortDate(`${monthKey}-01`)}
                      </td>
                      <td className="px-4 py-3">
                        {activeMonth.openingSplitSource === 'manual'
                          ? 'ยอดยกมาเริ่มต้น (กำหนดแยกสด/ธนาคาร)'
                          : activeMonth.openingSplitSource === 'carried'
                            ? `ยอดยกมาจากเดือน${prevMonthLabel}`
                            : 'ยอดยกมาตั้งต้น'}
                      </td>
                      <td className="px-4 py-3 text-muted">—</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-muted">
                        —
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-muted">
                        —
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                        <div className="text-xs font-semibold text-emerald-800">
                          สด {formatMoney(activeMonth.cashOpening)}
                        </div>
                        <div className="text-[11px] font-medium text-sky-800">
                          ธนาคาร {formatMoney(activeMonth.bankOpening)}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={openOpeningSplitModal}
                          className="text-xs font-medium text-accent hover:underline cursor-pointer"
                        >
                          ตั้งยอดยกมา
                        </button>
                      </td>
                    </tr>
                  ) : null}

                  {filteredRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={isFiltered ? 6 : 7}
                        className="px-4 py-10 text-center text-sm text-muted"
                      >
                        {isFiltered
                          ? 'ไม่พบรายการที่ตรงกับตัวกรองในเดือนนี้'
                          : `ยังไม่มีรายการเคลื่อนไหวในเดือน${monthLabel}`}
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((row) => {
                      const entry = row.entry;
                      const transfer = row.transfer;
                      const displayDesc =
                        row.kind === 'ledger' && entry
                          ? formatLedgerEntryDescription(entry, payerContext)
                          : row.description;
                      const catName = entry
                        ? catMap.get(entry.categoryId)?.name || entry.categoryId
                        : null;
                      const isDerivedPayroll = entry ? isDerivedPayrollEntry(entry) : false;
                      const isDerivedAdvance = entry ? isDerivedSalaryAdvanceEntry(entry) : false;
                      const isDerivedExc = entry ? isDerivedExcavatorEntry(entry) : false;
                      const isDerivedTruck = entry ? isDerivedTruckPaidEntry(entry) : false;
                      const canDeleteEntry =
                        row.kind === 'ledger' &&
                        Boolean(entry) &&
                        entry!.source === 'manual' &&
                        !isDerivedPayroll &&
                        !isDerivedAdvance &&
                        !isDerivedExc &&
                        !isDerivedTruck &&
                        row.origin !== 'reimbursement_repaid' &&
                        !activeMonth.companyMonth.isClosed;

                      return (
                        <tr
                          key={`${row.kind}-${row.id}`}
                          className={[
                            'transition-colors hover:bg-slate-50/80',
                            row.kind === 'transfer' ? 'bg-amber-50/25' : '',
                          ].join(' ')}
                        >
                          <td className="whitespace-nowrap px-4 py-3 align-middle tabular-nums text-muted">
                            {formatThaiShortDate(row.date)}
                          </td>
                          <td className="px-4 py-3 align-middle">
                            <div className="flex items-center gap-3">
                              <RowDirectionIcon row={row} />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-medium text-ink break-words">
                                    {displayDesc}
                                  </span>
                                  {row.kind === 'transfer' && transfer ? (
                                    <span className="inline-flex rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                                      {WALLET_TRANSFER_DIRECTION_LABEL[transfer.direction]}
                                    </span>
                                  ) : row.origin ? (
                                    <span
                                      className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${ORIGIN_BADGE_CLASS[row.origin]}`}
                                    >
                                      {COMPANY_CASH_ORIGIN_LABEL[row.origin]}
                                      {row.origin === 'reimbursement_repaid' && row.payerName
                                        ? ` (${row.payerName})`
                                        : ''}
                                    </span>
                                  ) : null}
                                  {catName ? (
                                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-muted">
                                      {catName}
                                    </span>
                                  ) : null}
                                </div>
                                {transfer?.note ? (
                                  <p className="mt-0.5 text-[11px] text-muted">{transfer.note}</p>
                                ) : null}
                              </div>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 align-middle">
                            {renderChannelControl(row, displayDesc)}
                          </td>
                          <td
                            className={`whitespace-nowrap px-4 py-3 text-right align-middle font-semibold tabular-nums ${
                              row.cashDelta > 0
                                ? 'text-emerald-700'
                                : row.cashDelta < 0
                                  ? 'text-rose-700'
                                  : 'text-slate-300 font-normal'
                            }`}
                          >
                            {row.cashDelta !== 0 ? formatSignedMoney(row.cashDelta) : '—'}
                          </td>
                          <td
                            className={`whitespace-nowrap px-4 py-3 text-right align-middle font-semibold tabular-nums ${
                              row.bankDelta > 0
                                ? 'text-emerald-700'
                                : row.bankDelta < 0
                                  ? 'text-rose-700'
                                  : 'text-slate-300 font-normal'
                            }`}
                          >
                            {row.bankDelta !== 0 ? formatSignedMoney(row.bankDelta) : '—'}
                          </td>
                          {!isFiltered ? (
                            <td className="whitespace-nowrap px-4 py-3 text-right align-middle tabular-nums">
                              <div
                                className={`text-xs font-semibold ${
                                  row.runningCash < 0 ? 'text-rose-700' : 'text-emerald-800'
                                }`}
                              >
                                สด {formatMoney(row.runningCash)}
                              </div>
                              <div
                                className={`text-[11px] font-medium ${
                                  row.runningBank < 0 ? 'text-rose-700' : 'text-sky-800'
                                }`}
                              >
                                ธนาคาร {formatMoney(row.runningBank)}
                              </div>
                            </td>
                          ) : null}
                          <td className="whitespace-nowrap px-4 py-3 text-right align-middle">
                            {row.kind === 'transfer' && transfer ? (
                              <div className="inline-flex items-center gap-2.5">
                                <button
                                  type="button"
                                  onClick={() => openEditTransfer(transfer)}
                                  className="min-h-8 text-xs font-medium text-accent hover:underline cursor-pointer"
                                >
                                  แก้ไข
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteTransfer(transfer)}
                                  className="min-h-8 text-xs font-medium text-destructive hover:underline cursor-pointer"
                                >
                                  ลบ
                                </button>
                              </div>
                            ) : isDerivedAdvance && entry ? (
                              <Link
                                to={`/payroll?tab=advances&month=${encodeURIComponent(parseSalaryAdvanceLedgerSourceId(entry.sourceId)?.monthKey || monthKey)}`}
                                className="text-xs font-medium text-accent hover:underline"
                              >
                                รายการเบิกเงิน
                              </Link>
                            ) : isDerivedPayroll && entry ? (
                              <Link
                                to={`/payroll?month=${encodeURIComponent(parsePayrollLedgerSourceId(entry.sourceId)?.monthKey || monthKey)}`}
                                className="text-xs font-medium text-accent hover:underline"
                              >
                                หน้าเงินเดือน
                              </Link>
                            ) : isDerivedExc && entry ? (
                              <Link
                                to={`/fleet?month=${encodeURIComponent(parseExcavatorLedgerSourceId(entry.sourceId)?.monthKey || monthKey)}&tab=excavators`}
                                className="text-xs font-medium text-accent hover:underline"
                              >
                                หน้าต้นทุนรถ
                              </Link>
                            ) : isDerivedTruck && entry ? (
                              <Link
                                to={`/fleet?month=${encodeURIComponent(parsePaidTruckLedgerSourceId(entry.sourceId)?.monthKey || monthKey)}&tab=trucks`}
                                className="text-xs font-medium text-accent hover:underline"
                              >
                                หน้าต้นทุนรถ
                              </Link>
                            ) : row.origin === 'reimbursement_repaid' ? (
                              <Link
                                to="/reimbursements"
                                className="text-xs font-medium text-accent hover:underline"
                              >
                                เบิกสำรองจ่าย
                              </Link>
                            ) : canDeleteEntry && entry ? (
                              <div className="inline-flex items-center gap-2.5">
                                <Link
                                  to={`/company-ledger?month=${encodeURIComponent(monthKey)}`}
                                  className="text-xs font-medium text-muted hover:text-accent hover:underline"
                                >
                                  ดูในสมุด
                                </Link>
                                <button
                                  type="button"
                                  disabled={deletingEntryId === entry.id}
                                  aria-label={`ลบรายการ ${displayDesc}`}
                                  onClick={() => void handleDeleteLedgerEntry(entry)}
                                  className="min-h-8 text-xs font-medium text-destructive hover:underline cursor-pointer disabled:opacity-50"
                                >
                                  ลบ
                                </button>
                              </div>
                            ) : (
                              <Link
                                to={`/company-ledger?month=${encodeURIComponent(monthKey)}`}
                                className="text-xs font-medium text-muted hover:text-accent hover:underline"
                              >
                                ดูในสมุด
                              </Link>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                <tfoot>
                  {isFiltered ? (
                    <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-ink">
                      <td colSpan={3} className="px-4 py-3">
                        รวมสุทธิตามตัวกรอง ({filteredRows.length} รายการ)
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                        {formatSignedMoney(filteredSums.cashNet)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                        {formatSignedMoney(filteredSums.bankNet)}
                      </td>
                      <td className="px-4 py-3" />
                    </tr>
                  ) : (
                    <tr className="border-t-2 border-slate-300 bg-slate-100/90 font-semibold text-ink">
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-muted">คงเหลือ</td>
                      <td colSpan={2} className="px-4 py-3">
                        ยอดคงเหลือสิ้นเดือน{monthLabel} (รวม{' '}
                        <span className="tabular-nums">
                          {formatMoney(activeMonth.totalClosing)}
                        </span>{' '}
                        บาท)
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-emerald-800">
                        {formatMoney(activeMonth.cashClosing)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-sky-900">
                        {formatMoney(activeMonth.bankClosing)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-bold tabular-nums text-ink">
                        {formatMoney(activeMonth.totalClosing)}
                      </td>
                      <td className="px-4 py-3" />
                    </tr>
                  )}
                </tfoot>
              </table>
            </div>
          </>
        )}
      </Card>

      {/* Month-to-Month Rollover Comparison Table */}
      <Card className="overflow-hidden rounded-2xl p-0 shadow-sm">
        <div className="border-b border-border px-4 py-3.5 sm:px-5">
          <h3 className="text-base font-semibold text-ink">สรุปเป๋าตังเปรียบเทียบรายเดือน</h3>
          <p className="mt-0.5 text-xs text-muted">
            ยอดเงินสดและเงินในบัญชีธนาคารจะยกไปเดือนถัดไปแยกกันอัตโนมัติ คลิกแถวเพื่อเปิดดูเดือนนั้น
          </p>
        </div>
        <div className="overflow-x-auto [-webkit-overflow-scrolling:touch]">
          <table className="min-w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-border bg-slate-50/80 text-xs font-medium text-muted">
              <tr>
                <th className="whitespace-nowrap px-3 py-2.5 sm:px-4">เดือน</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right sm:px-4">ถอนเป็นเงินสด</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right sm:px-4">ฝากเข้าธนาคาร</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right sm:px-4">เงินสดคงเหลือ</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right sm:px-4">
                  บัญชีธนาคารคงเหลือ
                </th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right sm:px-4">ยอดรวมทั้งหมด</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {walletTimeline.months.map((m) => {
                const isSelected = m.monthKey === monthKey;
                return (
                  <tr
                    key={m.monthKey}
                    onClick={() => setActiveMonth(m.monthKey)}
                    className={[
                      'cursor-pointer transition-colors',
                      isSelected ? 'bg-sky-50/70' : 'hover:bg-slate-50/70',
                    ].join(' ')}
                  >
                    <td className="whitespace-nowrap px-3 py-2.5 font-medium text-ink sm:px-4">
                      {formatMonthLabel(m.monthKey)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-amber-800 sm:px-4">
                      {m.transfersToCash > 0 ? formatMoney(m.transfersToCash) : '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-sky-800 sm:px-4">
                      {m.transfersToBank > 0 ? formatMoney(m.transfersToBank) : '—'}
                    </td>
                    <td
                      className={`whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums sm:px-4 ${
                        m.cashClosing < 0 ? 'text-rose-700' : 'text-emerald-800'
                      }`}
                    >
                      {formatMoney(m.cashClosing)}
                    </td>
                    <td
                      className={`whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums sm:px-4 ${
                        m.bankClosing < 0 ? 'text-rose-700' : 'text-sky-900'
                      }`}
                    >
                      {formatMoney(m.bankClosing)}
                    </td>
                    <td
                      className={`whitespace-nowrap px-3 py-2.5 text-right font-bold tabular-nums sm:px-4 ${
                        m.totalClosing < 0 ? 'text-rose-700' : 'text-ink'
                      }`}
                    >
                      {formatMoney(m.totalClosing)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Modal 1: Pro Internal Transfer with Quick Amount Chips & Live Before->After Simulator */}
      <Modal
        open={transferModalOpen}
        title={
          editingTransfer
            ? transferModalMode === 'exchange'
              ? 'แก้ไขรายการแลกเงินโอน (สด ⇄ ธนาคาร)'
              : 'แก้ไขรายการโอนย้ายเงิน (สด / ธนาคาร)'
            : transferModalMode === 'exchange'
              ? 'แลกเงินโอน (เงินสด ⇄ บัญชีธนาคาร)'
              : transferDirection === 'bank_to_cash'
                ? 'เบิก / ถอนเงินสดจากบัญชีธนาคาร'
                : 'ฝากเงินสดเข้าบัญชีธนาคาร'
        }
        onClose={() => setTransferModalOpen(false)}
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setTransferModalOpen(false)}
              disabled={transferBusy}
            >
              ยกเลิก
            </Button>
            <Button type="submit" form="wallet-transfer-form" disabled={transferBusy}>
              {transferBusy
                ? 'กำลังบันทึก…'
                : editingTransfer
                  ? 'บันทึกการแก้ไข'
                  : 'บันทึกรายการ'}
            </Button>
          </>
        }
      >
        <form id="wallet-transfer-form" className="space-y-4" onSubmit={handleSaveTransfer}>
          {transferModalMode === 'exchange' ? (
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="เลือกทิศทางการแลกเงินโอน">
              <button
                type="button"
                aria-pressed={transferDirection === 'cash_to_bank'}
                onClick={() => setTransferDirection('cash_to_bank')}
                className={[
                  'flex min-h-12 flex-col items-center justify-center rounded-xl border px-3 py-2 text-center transition-colors cursor-pointer',
                  transferDirection === 'cash_to_bank'
                    ? 'border-sky-700 bg-sky-700 text-white shadow-sm'
                    : 'border-border bg-surface text-ink hover:bg-slate-50',
                ].join(' ')}
              >
                <span className="text-xs font-semibold sm:text-sm">จ่ายเงินสด → รับเงินโอน</span>
                <span
                  className={`mt-0.5 text-[11px] ${
                    transferDirection === 'cash_to_bank' ? 'text-sky-100' : 'text-muted'
                  }`}
                >
                  เงินสด − / ธนาคาร +
                </span>
              </button>
              <button
                type="button"
                aria-pressed={transferDirection === 'bank_to_cash'}
                onClick={() => setTransferDirection('bank_to_cash')}
                className={[
                  'flex min-h-12 flex-col items-center justify-center rounded-xl border px-3 py-2 text-center transition-colors cursor-pointer',
                  transferDirection === 'bank_to_cash'
                    ? 'border-emerald-700 bg-emerald-700 text-white shadow-sm'
                    : 'border-border bg-surface text-ink hover:bg-slate-50',
                ].join(' ')}
              >
                <span className="text-xs font-semibold sm:text-sm">โอนออก → รับเงินสด</span>
                <span
                  className={`mt-0.5 text-[11px] ${
                    transferDirection === 'bank_to_cash' ? 'text-emerald-100' : 'text-muted'
                  }`}
                >
                  ธนาคาร − / เงินสด +
                </span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="เลือกประเภทการโอนย้าย">
              <button
                type="button"
                aria-pressed={transferDirection === 'bank_to_cash'}
                onClick={() => setTransferDirection('bank_to_cash')}
                className={[
                  'min-h-11 rounded-xl border px-3 py-2 text-sm font-medium transition-colors cursor-pointer',
                  transferDirection === 'bank_to_cash'
                    ? 'border-emerald-700 bg-emerald-700 text-white shadow-sm'
                    : 'border-border bg-surface text-ink hover:bg-slate-50',
                ].join(' ')}
              >
                เบิก/ถอนเป็นเงินสด
              </button>
              <button
                type="button"
                aria-pressed={transferDirection === 'cash_to_bank'}
                onClick={() => setTransferDirection('cash_to_bank')}
                className={[
                  'min-h-11 rounded-xl border px-3 py-2 text-sm font-medium transition-colors cursor-pointer',
                  transferDirection === 'cash_to_bank'
                    ? 'border-sky-700 bg-sky-700 text-white shadow-sm'
                    : 'border-border bg-surface text-ink hover:bg-slate-50',
                ].join(' ')}
              >
                ฝากเงินสดเข้าธนาคาร
              </button>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="wt-date" label="วันที่">
              <Input
                id="wt-date"
                type="date"
                value={transferDate}
                onChange={(e) => setTransferDate(e.target.value)}
                required
              />
            </Field>
            <Field id="wt-amount" label="จำนวนเงิน (บาท)">
              <MoneyInput
                id="wt-amount"
                value={transferAmount}
                onValueChange={setTransferAmount}
                placeholder="เช่น 50000"
                required
              />
            </Field>
          </div>

          {/* Quick Amount Preset Chips */}
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted">เลือกจำนวนเงินด่วน</p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_TRANSFER_AMOUNTS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTransferAmount(preset)}
                  className={[
                    'rounded-lg border px-2.5 py-1 text-xs font-medium tabular-nums transition-colors cursor-pointer',
                    transferAmount === preset
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-border bg-slate-50 text-ink hover:border-slate-300 hover:bg-slate-100',
                  ].join(' ')}
                >
                  {formatMoney(preset)}
                </button>
              ))}
              {transferPreview.sourceAvailable > 0 ? (
                <button
                  type="button"
                  onClick={() => setTransferAmount(transferPreview.sourceAvailable)}
                  className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium tabular-nums text-amber-900 transition-colors hover:bg-amber-100 cursor-pointer"
                >
                  เต็มจำนวน ({formatMoney(transferPreview.sourceAvailable)})
                </button>
              ) : null}
            </div>
          </div>

          {/* Live Before -> After Balance Simulator */}
          <div
            aria-label="จำลองยอดคงเหลือหลังโอนย้าย"
            className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
          >
            <p className="font-semibold text-ink">ยอดคงเหลือหลังทำรายการ</p>
            <div className="mt-2.5 grid grid-cols-2 gap-2.5">
              <div className="rounded-lg border border-sky-200/80 bg-white px-3 py-2">
                <p className="text-[11px] text-muted">บัญชีธนาคาร</p>
                <p className="mt-0.5 tabular-nums text-muted">
                  {formatMoney(transferPreview.baseBank)} →{' '}
                  <strong
                    className={
                      transferPreview.nextBank < 0 ? 'text-rose-700' : 'text-sky-900'
                    }
                  >
                    {formatMoney(transferPreview.nextBank)}
                  </strong>
                </p>
              </div>
              <div className="rounded-lg border border-emerald-200/80 bg-white px-3 py-2">
                <p className="text-[11px] text-muted">เงินสด</p>
                <p className="mt-0.5 tabular-nums text-muted">
                  {formatMoney(transferPreview.baseCash)} →{' '}
                  <strong
                    className={
                      transferPreview.nextCash < 0 ? 'text-rose-700' : 'text-emerald-800'
                    }
                  >
                    {formatMoney(transferPreview.nextCash)}
                  </strong>
                </p>
              </div>
            </div>
            {transferPreview.sourceWillGoNegative ? (
              <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-amber-800">
                <AlertTriangle size={12} className="shrink-0" aria-hidden />
                จำนวนที่โอนมากกว่ายอดคงเหลือในช่องทางต้นทาง (ยังบันทึกได้หากยอดจริงในมือมีอยู่แล้ว)
              </p>
            ) : null}
          </div>

          <Field id="wt-desc" label="รายละเอียด">
            <Input
              id="wt-desc"
              value={transferDesc}
              onChange={(e) => setTransferDesc(e.target.value)}
              placeholder={
                transferModalMode === 'exchange'
                  ? transferDirection === 'cash_to_bank'
                    ? 'เช่น แลกเงินโอนกับพี่เก๋ (จ่ายเงินสด รับโอนเข้าบัญชี)'
                    : 'เช่น โอนให้ร้านค้าแลกเงินสดมาถือหน้างาน'
                  : transferDirection === 'bank_to_cash'
                    ? 'เช่น ถอนเงินสดไว้จ่ายค่าแรงคนงานหน้างาน'
                    : 'เช่น นำเงินสดคงเหลือฝากเข้าบัญชีบริษัท'
              }
            />
          </Field>

          <Field id="wt-note" label="หมายเหตุ (ไม่บังคับ)">
            <Input
              id="wt-note"
              value={transferNote}
              onChange={(e) => setTransferNote(e.target.value)}
              placeholder="เช่น สาขาธนาคาร หรือชื่อผู้เบิก"
            />
          </Field>

          <p className="rounded-DEFAULT border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-muted">
            การโอนย้ายระหว่างเงินสดและบัญชีธนาคารไม่กระทบยอดรวม และไม่นับเป็นรายจ่ายซ้ำในหน้ารายรับ-รายจ่าย
          </p>
        </form>
      </Modal>

      {/* Modal 2: Opening Cash / Bank Split */}
      <Modal
        open={openingModalOpen}
        title={`ตั้งยอดยกมาเริ่มต้น · ${monthLabel}`}
        onClose={() => setOpeningModalOpen(false)}
        footer={
          <>
            {activeMonth.openingSplitSource === 'manual' ||
            activeMonth.companyMonth.openingSource === 'manual' ? (
              <Button
                type="button"
                variant="secondary"
                disabled={openingBusy}
                onClick={() => void handleResetOpeningSplit()}
              >
                ยกมาจากเดือนก่อนอัตโนมัติ
              </Button>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              onClick={() => setOpeningModalOpen(false)}
              disabled={openingBusy}
            >
              ยกเลิก
            </Button>
            <Button type="submit" form="wallet-opening-form" disabled={openingBusy}>
              {openingBusy ? 'กำลังบันทึก…' : 'บันทึกยอดยกมา'}
            </Button>
          </>
        }
      >
        <form id="wallet-opening-form" className="space-y-4" onSubmit={handleSaveOpeningSplit}>
          <div className="rounded-DEFAULT border border-border bg-slate-50 px-3.5 py-2.5 text-xs text-muted">
            ยอดรวมยกมาปัจจุบันของเดือน{monthLabel}:{' '}
            <strong className="font-semibold tabular-nums text-ink">
              {formatMoney(activeMonth.totalOpening)} บาท
            </strong>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="wo-cash" label="เงินสดยกมา (บาท)">
              <Input
                id="wo-cash"
                type="number"
                step="0.01"
                inputMode="decimal"
                value={openingCashInput}
                onChange={(e) => setOpeningCashInput(e.target.value)}
                placeholder="0"
              />
            </Field>
            <Field id="wo-bank" label="เงินในบัญชีธนาคารยกมา (บาท)">
              <Input
                id="wo-bank"
                type="number"
                step="0.01"
                inputMode="decimal"
                value={openingBankInput}
                onChange={(e) => setOpeningBankInput(e.target.value)}
                placeholder="0"
              />
            </Field>
          </div>

          <div className="flex items-center justify-between rounded-xl bg-[#0B1320] px-4 py-3 text-sm text-white">
            <span>ยอดรวมยกมา (เงินสด + ธนาคาร)</span>
            <strong className="tabular-nums text-[#e2c67c]">
              {formatMoney(previewOpeningTotal)} บาท
            </strong>
          </div>

          <p className="text-xs text-muted">
            ยอดรวมยกมานี้จะเชื่อมตรงกับยอดยกมาในหน้ารายรับ-รายจ่ายของเดือน{monthLabel}ให้อัตโนมัติ
          </p>
        </form>
      </Modal>

      {/* Modal 3: Interactive Account Detail Breakdown (Cash / Bank / Total) */}
      <WalletCardDetailModal
        open={detailCardKind !== null}
        kind={detailCardKind ?? 'total'}
        onChangeKind={setDetailCardKind}
        onClose={() => setDetailCardKind(null)}
        month={activeMonth}
        catMap={catMap}
        payerContext={payerContext}
        onOpenTransfer={openCreateTransfer}
        onOpenOpeningSplit={openOpeningSplitModal}
        onApplyTableFilter={(tab) => setChannelFilter(tab)}
      />
    </div>
  );
}
