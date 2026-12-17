-- Monthly cutoff & cash-in-hand reconciliation for the company-paid ledger
CREATE TABLE IF NOT EXISTS fa_company_ledger_closings (
  month_key TEXT PRIMARY KEY,
  opening_override NUMERIC,
  opening_cash_balance NUMERIC,
  actual_cash_balance NUMERIC,
  closed_at TIMESTAMPTZ,
  closed_by TEXT,
  closed_opening_balance NUMERIC,
  closed_income NUMERIC,
  closed_expense NUMERIC,
  closed_closing_balance NUMERIC,
  notes TEXT NOT NULL DEFAULT '',
  main_account_entry_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE fa_company_ledger_closings
  ADD COLUMN IF NOT EXISTS main_account_entry_ids JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE fa_company_ledger_closings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all on fa_company_ledger_closings" ON fa_company_ledger_closings;
CREATE POLICY "Allow all on fa_company_ledger_closings"
  ON fa_company_ledger_closings FOR ALL USING (true) WITH CHECK (true);
