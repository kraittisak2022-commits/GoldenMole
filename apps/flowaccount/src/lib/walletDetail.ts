import type { FaCategory } from '../types';
import { COMPANY_CASH_ORIGIN_LABEL, type CompanyCashOrigin } from './companyLedger';
import type { WalletActivityRow, WalletMonthSummary } from './walletCalc';

export type WalletDetailCardKind = 'cash' | 'bank' | 'total';

export interface WalletOriginBreakdownRow {
  origin: CompanyCashOrigin;
  label: string;
  cashAmount: number;
  bankAmount: number;
  totalAmount: number;
  count: number;
}

export interface WalletCategoryBreakdownRow {
  categoryId: string;
  categoryName: string;
  amount: number;
  count: number;
  sharePct: number;
}

export interface WalletAccountDetailData {
  kind: WalletDetailCardKind;
  rows: WalletActivityRow[];
  originExpenses: WalletOriginBreakdownRow[];
  topExpenseCategories: WalletCategoryBreakdownRow[];
  netMonthDelta: number;
  netTransferToCash: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const EXPENSE_ORIGIN_ORDER: CompanyCashOrigin[] = [
  'company_direct',
  'payroll',
  'salary_advance',
  'reimbursement_repaid',
  'fleet',
];

export function buildWalletAccountDetail(
  month: WalletMonthSummary,
  kind: WalletDetailCardKind,
  catMap: ReadonlyMap<string, Pick<FaCategory, 'id' | 'name'>>,
): WalletAccountDetailData {
  const rows = month.rows.filter((r) => {
    if (kind === 'cash') return r.cashDelta !== 0;
    if (kind === 'bank') return r.bankDelta !== 0;
    return true;
  });

  const originMap = new Map<
    CompanyCashOrigin,
    { cashAmount: number; bankAmount: number; totalAmount: number; count: number }
  >();
  const catExpenseMap = new Map<string, { amount: number; count: number }>();

  for (const row of rows) {
    if (row.kind !== 'ledger' || !row.entry || row.entry.entryType !== 'expense') continue;

    const cashExp = row.cashDelta < 0 ? Math.abs(row.cashDelta) : 0;
    const bankExp = row.bankDelta < 0 ? Math.abs(row.bankDelta) : 0;
    const relevantExp =
      kind === 'cash' ? cashExp : kind === 'bank' ? bankExp : round2(cashExp + bankExp);
    if (relevantExp <= 0) continue;

    if (row.origin) {
      const cur = originMap.get(row.origin) || {
        cashAmount: 0,
        bankAmount: 0,
        totalAmount: 0,
        count: 0,
      };
      cur.cashAmount = round2(cur.cashAmount + cashExp);
      cur.bankAmount = round2(cur.bankAmount + bankExp);
      cur.totalAmount = round2(cur.totalAmount + relevantExp);
      cur.count += 1;
      originMap.set(row.origin, cur);
    }

    const catId = row.entry.categoryId;
    const curCat = catExpenseMap.get(catId) || { amount: 0, count: 0 };
    curCat.amount = round2(curCat.amount + relevantExp);
    curCat.count += 1;
    catExpenseMap.set(catId, curCat);
  }

  const originExpenses: WalletOriginBreakdownRow[] = EXPENSE_ORIGIN_ORDER.map((origin) => {
    const bucket = originMap.get(origin);
    if (!bucket || bucket.totalAmount <= 0) return null;
    return {
      origin,
      label: COMPANY_CASH_ORIGIN_LABEL[origin],
      cashAmount: bucket.cashAmount,
      bankAmount: bucket.bankAmount,
      totalAmount: bucket.totalAmount,
      count: bucket.count,
    };
  }).filter((item): item is WalletOriginBreakdownRow => item !== null);

  const totalCatExpense = round2(
    [...catExpenseMap.values()].reduce((sum, item) => sum + item.amount, 0),
  );

  const topExpenseCategories: WalletCategoryBreakdownRow[] = [...catExpenseMap.entries()]
    .sort((a, b) => b[1].amount - a[1].amount)
    .slice(0, 6)
    .map(([categoryId, data]) => ({
      categoryId,
      categoryName: catMap.get(categoryId)?.name || categoryId,
      amount: data.amount,
      count: data.count,
      sharePct:
        totalCatExpense > 0 ? Math.max(1, Math.round((data.amount / totalCatExpense) * 100)) : 0,
    }));

  const netMonthDelta =
    kind === 'cash'
      ? round2(month.cashClosing - month.cashOpening)
      : kind === 'bank'
        ? round2(month.bankClosing - month.bankOpening)
        : round2(month.totalClosing - month.totalOpening);

  const netTransferToCash = round2(month.transfersToCash - month.transfersToBank);

  return {
    kind,
    rows,
    originExpenses,
    topExpenseCategories,
    netMonthDelta,
    netTransferToCash,
  };
}
