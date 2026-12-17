import { beforeEach, describe, expect, it, vi } from 'vitest';

const order = vi.fn();
const select = vi.fn();
const upsert = vi.fn();
const single = vi.fn();
const from = vi.fn();

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (...args: unknown[]) => from(...args),
  },
}));

describe('companyLedgerClosings data layer', () => {
  beforeEach(() => {
    window.localStorage.clear();
    order.mockReset();
    select.mockReset();
    upsert.mockReset();
    single.mockReset();
    from.mockReset();

    from.mockImplementation(() => ({
      select: (...args: unknown[]) => {
        select(...args);
        return { order };
      },
      upsert: (...args: unknown[]) => {
        upsert(...args);
        return {
          select: () => ({ single }),
        };
      },
    }));
  });

  it('persists closing snapshot to Supabase when table exists', async () => {
    single.mockResolvedValueOnce({
      data: {
        month_key: '2026-11',
        opening_override: null,
        actual_cash_balance: 100000,
        closed_at: '2026-11-30T17:00:00Z',
        closed_by: 'คุณกบ',
        closed_opening_balance: 0,
        closed_income: 1000000,
        closed_expense: 900000,
        closed_closing_balance: 100000,
        notes: 'ครบตรงตามกระเป๋า',
        updated_at: '2026-11-30T17:00:00Z',
      },
      error: null,
    });

    const { closeCompanyLedgerMonth } = await import('./companyLedgerClosings');
    const saved = await closeCompanyLedgerMonth({
      monthKey: '2026-11',
      openingBalance: 0,
      income: 1000000,
      expense: 900000,
      closingBalance: 100000,
      actualCashBalance: 100000,
      closedBy: 'คุณกบ',
      notes: 'ครบตรงตามกระเป๋า',
    });

    expect(from).toHaveBeenCalledWith('fa_company_ledger_closings');
    expect(saved.monthKey).toBe('2026-11');
    expect(saved.closedClosingBalance).toBe(100000);
    expect(saved.actualCashBalance).toBe(100000);
  });

  it('falls back cleanly to localStorage when table is missing (PGRST205)', async () => {
    const missingErr = { code: 'PGRST205', message: 'Could not find the table fa_company_ledger_closings' };
    single.mockResolvedValue({ data: null, error: missingErr });
    order.mockResolvedValue({ data: null, error: missingErr });

    const {
      closeCompanyLedgerMonth,
      listCompanyLedgerClosings,
      reopenCompanyLedgerMonth,
      saveCompanyLedgerOpeningOverride,
    } = await import('./companyLedgerClosings');

    await saveCompanyLedgerOpeningOverride({ monthKey: '2026-10', openingOverride: 250000 });
    const closed = await closeCompanyLedgerMonth({
      monthKey: '2026-10',
      openingOverride: 250000,
      openingBalance: 250000,
      income: 1000000,
      expense: 900000,
      closingBalance: 350000,
      actualCashBalance: 350000,
      closedBy: 'boss',
      notes: 'ตรวจครบ',
    });
    expect(closed.closedAt).toBeTruthy();

    const rows = await listCompanyLedgerClosings();
    expect(rows).toHaveLength(1);
    expect(rows[0].openingOverride).toBe(250000);
    expect(rows[0].closedClosingBalance).toBe(350000);

    const reopened = await reopenCompanyLedgerMonth({ monthKey: '2026-10', existing: rows[0] });
    expect(reopened.closedAt).toBeNull();
    expect(reopened.openingOverride).toBe(250000);
  });
});
