-- Wallet (/wallet) schema: payment channel on ledger entries, internal cash/bank transfers, and opening cash splits

-- 1. Optional payment_channel on manual ledger entries (NULL defaults to 'bank')
ALTER TABLE fa_ledger_entries
  ADD COLUMN IF NOT EXISTS payment_channel TEXT
  CHECK (payment_channel IN ('cash', 'bank'));

-- 2. Ensure fa_company_ledger_closings exists and supports per-month opening cash split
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
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE fa_company_ledger_closings
  ADD COLUMN IF NOT EXISTS opening_cash_balance NUMERIC;

ALTER TABLE fa_company_ledger_closings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all on fa_company_ledger_closings" ON fa_company_ledger_closings;
CREATE POLICY "Allow all on fa_company_ledger_closings"
  ON fa_company_ledger_closings FOR ALL USING (true) WITH CHECK (true);

-- 3. Internal cash <-> bank transfers (withdrawals to cash, cash deposits to bank)
-- These move money between cash and bank without affecting total income/expense.
CREATE TABLE IF NOT EXISTS fa_wallet_transfers (
  id TEXT PRIMARY KEY,
  transfer_date TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('bank_to_cash', 'cash_to_bank')),
  amount NUMERIC NOT NULL CHECK (amount > 0),
  description TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fa_wallet_transfers_date
  ON fa_wallet_transfers (transfer_date DESC);

ALTER TABLE fa_wallet_transfers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all on fa_wallet_transfers" ON fa_wallet_transfers;
CREATE POLICY "Allow all on fa_wallet_transfers"
  ON fa_wallet_transfers FOR ALL USING (true) WITH CHECK (true);
