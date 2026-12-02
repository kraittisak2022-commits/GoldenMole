import { isProjectCategory } from './categoryGroups';
import {
  formatLedgerEntryDescription,
  resolveLedgerEntryPayer,
  type LedgerPayerResolveContext,
} from './ledgerPayer';
import type {
  EntryType,
  FaCategory,
  FaLedgerEntry,
  FaReimbPayer,
  FaReimbursement,
  LedgerPaidBy,
} from '../types';

export type ProjectPeriodFilter =
  | { mode: 'all' }
  | { mode: 'year'; yearKey: string }
  | { mode: 'month'; monthKey: string };

export type ProjectSortMode = 'spent_desc' | 'name_asc';

export interface ProjectLineItem {
  id: string;
  origin: 'ledger' | 'unpaid_reimbursement';
  ledgerEntryId?: string;
  reimbursementId?: string;
  date: string;
  description: string;
  entryType: EntryType;
  quantity: number;
  amount: number;
  paidBy: LedgerPaidBy | null;
  payerName: string | null;
  unpaidAdvance: boolean;
  receiptUrl: string | null;
}

export interface ProjectMonthlyStat {
  monthKey: string;
  expense: number;
  income: number;
  count: number;
}

export interface ProjectPartyStat {
  A: number;
  B: number;
  AB: number;
  shareA: number;
  shareB: number;
}

export interface ProjectSummary {
  category: FaCategory;
  items: ProjectLineItem[];
  itemCount: number;
  paidExpense: number;
  unpaidReimbExpense: number;
  totalSpent: number;
  incomeTotal: number;
  netSpent: number;
  firstDate: string | null;
  lastDate: string | null;
  monthlyBreakdown: ProjectMonthlyStat[];
  paidByTotals: ProjectPartyStat;
}

export interface ProjectPortfolioTotals {
  projectCount: number;
  activeProjectCount: number;
  totalItemCount: number;
  grandPaidExpense: number;
  grandUnpaidReimbExpense: number;
  grandTotalSpent: number;
  grandIncomeTotal: number;
  grandNetSpent: number;
  paidByTotals: ProjectPartyStat;
}

export interface ProjectPortfolioResult {
  projects: ProjectSummary[];
  totals: ProjectPortfolioTotals;
  availableMonthKeys: string[];
  availableYearKeys: string[];
}

const thCollator = new Intl.Collator('th', { sensitivity: 'base', numeric: true });

function matchesPeriod(date: string, period: ProjectPeriodFilter): boolean {
  if (period.mode === 'all') return true;
  if (period.mode === 'year') return date.startsWith(period.yearKey);
  return date.startsWith(period.monthKey);
}

function emptyPartyStat(): ProjectPartyStat {
  return { A: 0, B: 0, AB: 0, shareA: 0, shareB: 0 };
}

function addPartyExpense(stat: ProjectPartyStat, paidBy: LedgerPaidBy | null | undefined, amount: number): void {
  if (paidBy === 'A') {
    stat.A += amount;
    stat.shareA += amount;
  } else if (paidBy === 'B') {
    stat.B += amount;
    stat.shareB += amount;
  } else if (paidBy === 'AB') {
    stat.AB += amount;
    stat.shareA += amount / 2;
    stat.shareB += amount / 2;
  }
}

export function buildProjectPortfolio(input: {
  categories: readonly FaCategory[];
  ledgerEntries: readonly FaLedgerEntry[];
  reimbursements: readonly FaReimbursement[];
  payers?: readonly FaReimbPayer[];
  period?: ProjectPeriodFilter;
  sortBy?: ProjectSortMode;
  includeArchivedProjects?: boolean;
}): ProjectPortfolioResult {
  const period = input.period ?? { mode: 'all' };
  const sortBy = input.sortBy ?? 'spent_desc';

  const projectCategories = input.categories.filter(
    (c) => (input.includeArchivedProjects ? true : !c.archived) && isProjectCategory(c),
  );
  const projectIds = new Set(projectCategories.map((c) => c.id));

  const reimbursementsById = new Map<string, FaReimbursement>();
  const reimbursementsByLedgerId = new Map<string, FaReimbursement>();
  for (const r of input.reimbursements) {
    reimbursementsById.set(r.id, r);
    if (r.ledgerEntryId) {
      reimbursementsByLedgerId.set(r.ledgerEntryId, r);
    }
  }
  const payersById = new Map((input.payers || []).map((p) => [p.id, p]));
  const payerContext: LedgerPayerResolveContext = {
    reimbursementsById,
    reimbursementsByLedgerId,
    payersById,
  };

  const monthSet = new Set<string>();
  const yearSet = new Set<string>();
  const itemsByProjectId = new Map<string, ProjectLineItem[]>();
  for (const c of projectCategories) {
    itemsByProjectId.set(c.id, []);
  }

  for (const entry of input.ledgerEntries) {
    if (!projectIds.has(entry.categoryId)) continue;
    const mKey = entry.date.slice(0, 7);
    const yKey = entry.date.slice(0, 4);
    if (mKey.length === 7) monthSet.add(mKey);
    if (yKey.length === 4) yearSet.add(yKey);

    if (!matchesPeriod(entry.date, period)) continue;

    const linkedReimb =
      reimbursementsByLedgerId.get(entry.id) ??
      (entry.source === 'reimbursement' && entry.sourceId
        ? reimbursementsById.get(entry.sourceId)
        : undefined);
    const payerInfo = resolveLedgerEntryPayer(entry, payerContext);
    const unpaidAdvance = Boolean(
      linkedReimb &&
        linkedReimb.status === 'approved' &&
        !linkedReimb.repaidAt &&
        !linkedReimb.repaymentProofUrl,
    );

    itemsByProjectId.get(entry.categoryId)?.push({
      id: `led:${entry.id}`,
      origin: 'ledger',
      ledgerEntryId: entry.id,
      reimbursementId: linkedReimb?.id,
      date: entry.date,
      description: formatLedgerEntryDescription(entry, payerContext, payerInfo?.payerName),
      entryType: entry.entryType,
      quantity: entry.quantity ?? 1,
      amount: entry.amount,
      paidBy: entry.paidBy ?? null,
      payerName: payerInfo?.payerName ?? null,
      unpaidAdvance,
      receiptUrl: linkedReimb?.receiptUrl ?? null,
    });
  }

  // Include approved reimbursements assigned to a project that haven't created a ledger entry yet
  for (const reimb of input.reimbursements) {
    if (reimb.status !== 'approved') continue;
    if (reimb.ledgerEntryId) continue;
    const catId = reimb.approvedCategoryId || '';
    if (!projectIds.has(catId)) continue;

    const mKey = reimb.date.slice(0, 7);
    const yKey = reimb.date.slice(0, 4);
    if (mKey.length === 7) monthSet.add(mKey);
    if (yKey.length === 4) yearSet.add(yKey);

    if (!matchesPeriod(reimb.date, period)) continue;

    itemsByProjectId.get(catId)?.push({
      id: `reimb:${reimb.id}`,
      origin: 'unpaid_reimbursement',
      reimbursementId: reimb.id,
      date: reimb.date,
      description: reimb.description,
      entryType: 'expense',
      quantity: reimb.quantity ?? 1,
      amount: reimb.amount,
      paidBy: null,
      payerName: reimb.payerName || null,
      unpaidAdvance: !reimb.repaidAt && !reimb.repaymentProofUrl,
      receiptUrl: reimb.receiptUrl ?? null,
    });
  }

  const grandParty = emptyPartyStat();
  let grandPaidExpense = 0;
  let grandUnpaidReimbExpense = 0;
  let grandIncomeTotal = 0;
  let totalItemCount = 0;

  const projects: ProjectSummary[] = projectCategories.map((category) => {
    const rawItems = itemsByProjectId.get(category.id) || [];
    const items = [...rawItems].sort(
      (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
    );

    let paidExpense = 0;
    let unpaidReimbExpense = 0;
    let incomeTotal = 0;
    const party = emptyPartyStat();
    const byMonth = new Map<string, ProjectMonthlyStat>();

    for (const item of items) {
      const mKey = item.date.slice(0, 7);
      const bucket = byMonth.get(mKey) || { monthKey: mKey, expense: 0, income: 0, count: 0 };
      bucket.count += 1;

      if (item.entryType === 'income') {
        incomeTotal += item.amount;
        bucket.income += item.amount;
      } else {
        bucket.expense += item.amount;
        if (item.origin === 'unpaid_reimbursement' || item.unpaidAdvance) {
          unpaidReimbExpense += item.amount;
        } else {
          paidExpense += item.amount;
        }
        addPartyExpense(party, item.paidBy, item.amount);
        addPartyExpense(grandParty, item.paidBy, item.amount);
      }

      byMonth.set(mKey, bucket);
    }

    const totalSpent = paidExpense + unpaidReimbExpense;
    grandPaidExpense += paidExpense;
    grandUnpaidReimbExpense += unpaidReimbExpense;
    grandIncomeTotal += incomeTotal;
    totalItemCount += items.length;

    const monthlyBreakdown = [...byMonth.values()].sort((a, b) =>
      a.monthKey.localeCompare(b.monthKey),
    );

    return {
      category,
      items,
      itemCount: items.length,
      paidExpense,
      unpaidReimbExpense,
      totalSpent,
      incomeTotal,
      netSpent: totalSpent - incomeTotal,
      firstDate: items[0]?.date ?? null,
      lastDate: items[items.length - 1]?.date ?? null,
      monthlyBreakdown,
      paidByTotals: party,
    };
  });

  projects.sort((a, b) => {
    if (sortBy === 'spent_desc') {
      if (b.totalSpent !== a.totalSpent) return b.totalSpent - a.totalSpent;
      if (b.itemCount !== a.itemCount) return b.itemCount - a.itemCount;
    }
    return thCollator.compare(a.category.name.trim(), b.category.name.trim());
  });

  const grandTotalSpent = grandPaidExpense + grandUnpaidReimbExpense;
  const activeProjectCount = projects.filter((p) => p.totalSpent > 0 || p.incomeTotal > 0).length;

  return {
    projects,
    totals: {
      projectCount: projects.length,
      activeProjectCount,
      totalItemCount,
      grandPaidExpense,
      grandUnpaidReimbExpense,
      grandTotalSpent,
      grandIncomeTotal,
      grandNetSpent: grandTotalSpent - grandIncomeTotal,
      paidByTotals: grandParty,
    },
    availableMonthKeys: [...monthSet].sort((a, b) => b.localeCompare(a)),
    availableYearKeys: [...yearSet].sort((a, b) => b.localeCompare(a)),
  };
}
