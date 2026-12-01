-- Per-item price/amount overrides for GoldenMole fuel sales out (นายกเบิก, รถสิบล้อ(นายก))
-- Keeps FuelPage sales pricing isolated from fa_ledger_entries
CREATE TABLE IF NOT EXISTS fa_fuel_sale_overrides (
  tx_id TEXT PRIMARY KEY,
  price_per_liter NUMERIC CHECK (price_per_liter IS NULL OR price_per_liter >= 0),
  amount NUMERIC CHECK (amount IS NULL OR amount >= 0),
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE fa_fuel_sale_overrides ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all on fa_fuel_sale_overrides" ON fa_fuel_sale_overrides;
CREATE POLICY "Allow all on fa_fuel_sale_overrides" ON fa_fuel_sale_overrides FOR ALL USING (true) WITH CHECK (true);
