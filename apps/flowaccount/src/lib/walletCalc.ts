import type {
  FaLedgerEntry,
  FaWalletTransfer,
  PaymentChannel,
} from '../types';
import {
  buildCompanyLedgerTimeline,
  type CompanyCashOrigin,
  type CompanyMonthSummary,
  type CompanyPassbookRow,
  type FaCompanyLedgerClosing,
} from './companyLedger';
import { isMonthKey } from './ledgerMonth';
import type { LedgerPayerResolveContext } from './ledgerPayer';
import type { PayrollChannelSplit } from './payrollLedger';

export const WALLET_START_MONTH_KEY = '2026-12';

export type WalletRowChannelKind = 'cash' | 'bank' | 'mixed' | 'transfer';

export interface EntryChannelResolution {
  kind: 'cash' | 'bank' | 'mixed';
  cashAmount: number;
  bankAmount: number;
  source: 'manual' | 'payroll_auto' | 'reimbursement_auto' | 'default_bank';
  canToggleChannel: boolean;
}

export interface WalletActivityRow {
  id: string;
  kind: 'ledger' | 'transfer';
  date: string;
  description: string;
  origin: CompanyCashOrigin | null;
  payerName: string | null;
  channelKind: WalletRowChannelKind;
  channelSource: 'manual' | 'payroll_auto' | 'reimbursement_auto' | 'default_bank' | 'transfer';
  canToggleChannel: boolean;
  entry?: FaLedgerEntry;
  transfer?: FaWalletTransfer;
  cashDelta: number;
  bankDelta: number;
  totalDelta: number;
  runningCash: number;
  runningBank: number;
  runningTotal: number;
  createdAt?: string;
}

export interface WalletMonthSummary {
  monthKey: string;
  companyMonth: CompanyMonthSummary;
  cashOpening: number;
  bankOpening: number;
  totalOpening: number;
  openingSplitSource: 'initial' | 'carried' | 'manual';
  cashIncome: number;
  cashExpense: number;
  bankIncome: number;
  bankExpense: number;
  transfersToCash: number;
  transfersToBank: number;
  transferCount: number;
  cashClosing: number;
  bankClosing: number;
  totalClosing: number;
  cashRowCount: number;
  bankRowCount: number;
  rows: WalletActivityRow[];
}

export interface WalletTimeline {
  months: WalletMonthSummary[];
  byMonth: Map<string, WalletMonthSummary>;
}

export interface BuildWalletTimelineInput {
  entries: FaLedgerEntry[];
  transfers: FaWalletTransfer[];
  payerContext?: LedgerPayerResolveContext;
  closings?: FaCompanyLedgerClosing[];
  payrollChannelSplits?: ReadonlyMap<string, PayrollChannelSplit>;
  targetMonthKey?: string;
  minMonthKey?: string;
  currentMonth: string;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function normalizePaymentChannel(value: unknown): PaymentChannel | null {
  if (value === 'cash' || value === 'bank') return value;
  return null;
}

export function resolveEntryChannelSplit(
  row: Pick<CompanyPassbookRow, 'entry' | 'origin'>,
  payerContext?: LedgerPayerResolveContext,
  payrollChannelSplits?: ReadonlyMap<string, PayrollChannelSplit>,
): EntryChannelResolution {
  const { entry, origin } = row;
  const amount = round2(Number(entry.amount) || 0);

  if (origin === 'payroll') {
    const split = payrollChannelSplits?.get(entry.id);
    if (split && round2(split.cashAmount + split.bankAmount) === amount) {
      if (split.cashAmount > 0 && split.bankAmount > 0) {
        return {
          kind: 'mixed',
          cashAmount: round2(split.cashAmount),
          bankAmount: round2(split.bankAmount),
          source: 'payroll_auto',
          canToggleChannel: false,
        };
      }
      if (split.cashAmount > 0) {
        return {
          kind: 'cash',
          cashAmount: amount,
          bankAmount: 0,
          source: 'payroll_auto',
          canToggleChannel: false,
        };
      }
      return {
        kind: 'bank',
        cashAmount: 0,
        bankAmount: amount,
        source: 'payroll_auto',
        canToggleChannel: false,
      };
    }
    const ch = normalizePaymentChannel(entry.paymentChannel);
    if (ch === 'cash') {
      return {
        kind: 'cash',
        cashAmount: amount,
        bankAmount: 0,
        source: 'payroll_auto',
        canToggleChannel: false,
      };
    }
    return {
      kind: 'bank',
      cashAmount: 0,
      bankAmount: amount,
      source: 'payroll_auto',
      canToggleChannel: false,
    };
  }

  if (origin === 'reimbursement_repaid') {
    const linked =
      payerContext?.reimbursementsByLedgerId?.get(entry.id) ??
      (entry.sourceId ? payerContext?.reimbursementsById?.get(entry.sourceId) : undefined);
    if (linked) {
      const isCash = linked.repaymentProofUrl === 'cash';
      return isCash
        ? {
            kind: 'cash',
            cashAmount: amount,
            bankAmount: 0,
            source: 'reimbursement_auto',
            canToggleChannel: false,
          }
        : {
            kind: 'bank',
            cashAmount: 0,
            bankAmount: amount,
            source: 'reimbursement_auto',
            canToggleChannel: false,
          };
    }
    const ch = normalizePaymentChannel(entry.paymentChannel);
    return ch === 'cash'
      ? {
          kind: 'cash',
          cashAmount: amount,
          bankAmount: 0,
          source: 'manual',
          canToggleChannel: false,
        }
      : {
          kind: 'bank',
          cashAmount: 0,
          bankAmount: amount,
          source: 'reimbursement_auto',
          canToggleChannel: false,
        };
  }

  if (origin === 'fleet') {
    const ch = normalizePaymentChannel(entry.paymentChannel);
    return ch === 'cash'
      ? {
          kind: 'cash',
          cashAmount: amount,
          bankAmount: 0,
          source: 'manual',
          canToggleChannel: false,
        }
      : {
          kind: 'bank',
          cashAmount: 0,
          bankAmount: amount,
          source: 'default_bank',
          canToggleChannel: false,
        };
  }

  // Manual company income, direct expense, or worker salary advance -> default bank, toggleable per row
  const ch = normalizePaymentChannel(entry.paymentChannel);
  if (ch === 'cash') {
    return {
      kind: 'cash',
      cashAmount: amount,
      bankAmount: 0,
      source: 'manual',
      canToggleChannel: true,
    };
  }
  return {
    kind: 'bank',
    cashAmount: 0,
    bankAmount: amount,
    source: ch === 'bank' ? 'manual' : 'default_bank',
    canToggleChannel: true,
  };
}

interface RawWalletEvent {
  id: string;
  kind: 'ledger' | 'transfer';
  date: string;
  /** 0 = income, 1 = internal transfer (e.g. withdraw before spend), 2 = expense */
  sortPriority: number;
  createdAt: string;
  description: string;
  origin: CompanyCashOrigin | null;
  payerName: string | null;
  channelKind: WalletRowChannelKind;
  channelSource: WalletActivityRow['channelSource'];
  canToggleChannel: boolean;
  entry?: FaLedgerEntry;
  transfer?: FaWalletTransfer;
  cashDelta: number;
  bankDelta: number;
  totalDelta: number;
}

function compareWalletEvents(a: RawWalletEvent, b: RawWalletEvent): number {
  const dateDiff = a.date.localeCompare(b.date);
  if (dateDiff !== 0) return dateDiff;
  if (a.sortPriority !== b.sortPriority) return a.sortPriority - b.sortPriority;
  const createdDiff = a.createdAt.localeCompare(b.createdAt);
  if (createdDiff !== 0) return createdDiff;
  return a.id.localeCompare(b.id);
}

export function buildWalletTimeline(input: BuildWalletTimelineInput): WalletTimeline {
  const {
    entries,
    transfers,
    payerContext,
    closings = [],
    payrollChannelSplits,
    targetMonthKey,
    minMonthKey,
    currentMonth,
  } = input;

  const validMinMonth = minMonthKey && isMonthKey(minMonthKey) ? minMonthKey : null;
  const effectiveCurrentMonth =
    validMinMonth && currentMonth < validMinMonth ? validMinMonth : currentMonth;
  const effectiveTargetMonthKey =
    validMinMonth && targetMonthKey && targetMonthKey < validMinMonth
      ? validMinMonth
      : targetMonthKey;

  const transfersByMonth = new Map<string, FaWalletTransfer[]>();
  const extraMonthKeys: string[] = validMinMonth ? [validMinMonth] : [];
  for (const t of transfers) {
    const mKey = (t.transferDate || '').slice(0, 7);
    if (!isMonthKey(mKey)) continue;
    extraMonthKeys.push(mKey);
    const list = transfersByMonth.get(mKey);
    if (list) list.push(t);
    else transfersByMonth.set(mKey, [t]);
  }

  const companyTimeline = buildCompanyLedgerTimeline({
    entries,
    payerContext,
    closings,
    targetMonthKey: effectiveTargetMonthKey,
    extraMonthKeys,
    currentMonth: effectiveCurrentMonth,
  });

  const months: WalletMonthSummary[] = [];
  const byMonth = new Map<string, WalletMonthSummary>();
  let prevMonth: WalletMonthSummary | null = null;

  for (const companyMonth of companyTimeline.months) {
    if (validMinMonth && companyMonth.monthKey < validMinMonth) {
      continue;
    }
    const { monthKey, closing } = companyMonth;
    const totalOpening = round2(companyMonth.openingBalance);

    let cashOpening = 0;
    let bankOpening = totalOpening;
    let openingSplitSource: WalletMonthSummary['openingSplitSource'] = 'initial';

    if (closing?.openingCashBalance != null && Number.isFinite(Number(closing.openingCashBalance))) {
      cashOpening = round2(Number(closing.openingCashBalance));
      bankOpening = round2(totalOpening - cashOpening);
      openingSplitSource = 'manual';
    } else if (prevMonth !== null) {
      if (companyMonth.openingSource === 'manual') {
        const delta = round2(totalOpening - prevMonth.totalClosing);
        cashOpening = prevMonth.cashClosing;
        bankOpening = round2(prevMonth.bankClosing + delta);
      } else {
        cashOpening = prevMonth.cashClosing;
        bankOpening = prevMonth.bankClosing;
      }
      openingSplitSource = 'carried';
    } else {
      cashOpening = 0;
      bankOpening = totalOpening;
      openingSplitSource = 'initial';
    }

    const rawEvents: RawWalletEvent[] = [];

    for (const row of companyMonth.rows) {
      const res = resolveEntryChannelSplit(row, payerContext, payrollChannelSplits);
      const sign = row.entry.entryType === 'income' ? 1 : -1;
      const cashDelta = round2(sign * res.cashAmount);
      const bankDelta = round2(sign * res.bankAmount);
      rawEvents.push({
        id: row.entry.id,
        kind: 'ledger',
        date: row.entry.date,
        sortPriority: row.entry.entryType === 'income' ? 0 : 2,
        createdAt: row.entry.createdAt || '',
        description: row.entry.description,
        origin: row.origin,
        payerName: row.payerName,
        channelKind: res.kind,
        channelSource: res.source,
        canToggleChannel: res.canToggleChannel,
        entry: row.entry,
        cashDelta,
        bankDelta,
        totalDelta: round2(cashDelta + bankDelta),
      });
    }

    const monthTransfers = transfersByMonth.get(monthKey) || [];
    for (const t of monthTransfers) {
      const amt = round2(Number(t.amount) || 0);
      if (amt <= 0) continue;
      const isWithdraw = t.direction === 'bank_to_cash';
      rawEvents.push({
        id: t.id,
        kind: 'transfer',
        date: t.transferDate,
        sortPriority: 1,
        createdAt: t.createdAt || '',
        description:
          t.description.trim() ||
          (isWithdraw ? 'เบิก/ถอนเป็นเงินสด' : 'ฝากเงินสดเข้าธนาคาร'),
        origin: null,
        payerName: null,
        channelKind: 'transfer',
        channelSource: 'transfer',
        canToggleChannel: false,
        transfer: t,
        cashDelta: isWithdraw ? amt : -amt,
        bankDelta: isWithdraw ? -amt : amt,
        totalDelta: 0,
      });
    }

    rawEvents.sort(compareWalletEvents);

    let runningCash = cashOpening;
    let runningBank = bankOpening;
    let cashIncome = 0;
    let cashExpense = 0;
    let bankIncome = 0;
    let bankExpense = 0;
    let transfersToCash = 0;
    let transfersToBank = 0;
    let transferCount = 0;
    let cashRowCount = 0;
    let bankRowCount = 0;

    const rows: WalletActivityRow[] = [];

    for (const ev of rawEvents) {
      runningCash = round2(runningCash + ev.cashDelta);
      runningBank = round2(runningBank + ev.bankDelta);
      const runningTotal = round2(runningCash + runningBank);

      if (ev.kind === 'transfer') {
        transferCount += 1;
        if (ev.cashDelta > 0) {
          transfersToCash = round2(transfersToCash + ev.cashDelta);
        } else if (ev.cashDelta < 0) {
          transfersToBank = round2(transfersToBank + Math.abs(ev.cashDelta));
        }
        cashRowCount += 1;
        bankRowCount += 1;
      } else {
        if (ev.cashDelta > 0) cashIncome = round2(cashIncome + ev.cashDelta);
        else if (ev.cashDelta < 0) cashExpense = round2(cashExpense + Math.abs(ev.cashDelta));

        if (ev.bankDelta > 0) bankIncome = round2(bankIncome + ev.bankDelta);
        else if (ev.bankDelta < 0) bankExpense = round2(bankExpense + Math.abs(ev.bankDelta));

        if (ev.cashDelta !== 0) cashRowCount += 1;
        if (ev.bankDelta !== 0) bankRowCount += 1;
      }

      rows.push({
        id: ev.id,
        kind: ev.kind,
        date: ev.date,
        description: ev.description,
        origin: ev.origin,
        payerName: ev.payerName,
        channelKind: ev.channelKind,
        channelSource: ev.channelSource,
        canToggleChannel: ev.canToggleChannel,
        entry: ev.entry,
        transfer: ev.transfer,
        cashDelta: ev.cashDelta,
        bankDelta: ev.bankDelta,
        totalDelta: ev.totalDelta,
        runningCash,
        runningBank,
        runningTotal,
        createdAt: ev.createdAt || undefined,
      });
    }

    const cashClosing = round2(
      cashOpening + cashIncome + transfersToCash - cashExpense - transfersToBank,
    );
    const bankClosing = round2(
      bankOpening + bankIncome + transfersToBank - bankExpense - transfersToCash,
    );
    const totalClosing = round2(cashClosing + bankClosing);

    const summary: WalletMonthSummary = {
      monthKey,
      companyMonth,
      cashOpening,
      bankOpening,
      totalOpening,
      openingSplitSource,
      cashIncome,
      cashExpense,
      bankIncome,
      bankExpense,
      transfersToCash,
      transfersToBank,
      transferCount,
      cashClosing,
      bankClosing,
      totalClosing,
      cashRowCount,
      bankRowCount,
      rows,
    };

    months.push(summary);
    byMonth.set(monthKey, summary);
    prevMonth = summary;
  }

  return { months, byMonth };
}
