-- Land purchase / trading records (standalone table, supports single or bundled multi-deed deals)
CREATE TABLE IF NOT EXISTS fa_land_deals (
  id TEXT PRIMARY KEY,
  deal_date TEXT NOT NULL,
  previous_owner TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  title_deed_no TEXT NOT NULL DEFAULT '',
  area_rai NUMERIC NOT NULL DEFAULT 0 CHECK (area_rai >= 0),
  area_ngan NUMERIC NOT NULL DEFAULT 0 CHECK (area_ngan >= 0),
  area_sq_wah NUMERIC NOT NULL DEFAULT 0 CHECK (area_sq_wah >= 0),
  map_url TEXT,
  purchase_price NUMERIC NOT NULL DEFAULT 0 CHECK (purchase_price >= 0),
  payment_cash NUMERIC NOT NULL DEFAULT 0 CHECK (payment_cash >= 0),
  payment_transfer NUMERIC NOT NULL DEFAULT 0 CHECK (payment_transfer >= 0),
  deposit_cash NUMERIC NOT NULL DEFAULT 0 CHECK (deposit_cash >= 0),
  deposit_transfer NUMERIC NOT NULL DEFAULT 0 CHECK (deposit_transfer >= 0),
  deposit_amount NUMERIC NOT NULL DEFAULT 0 CHECK (deposit_amount >= 0),
  payment_date TEXT,
  transfer_fee_tax NUMERIC NOT NULL DEFAULT 0 CHECK (transfer_fee_tax >= 0),
  total_expense NUMERIC NOT NULL DEFAULT 0 CHECK (total_expense >= 0),
  parcels JSONB NOT NULL DEFAULT '[]'::jsonb,
  buyer_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'negotiating'
    CHECK (status IN ('negotiating', 'deposited', 'transferred', 'cancelled')),
  transfer_date TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Upgrade existing fa_land_deals table safely if already created previously
ALTER TABLE fa_land_deals
  ADD COLUMN IF NOT EXISTS payment_cash NUMERIC NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_transfer NUMERIC NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS deposit_cash NUMERIC NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS deposit_transfer NUMERIC NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_date TEXT,
  ADD COLUMN IF NOT EXISTS transfer_fee_tax NUMERIC NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_expense NUMERIC NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS parcels JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_fa_land_deals_status ON fa_land_deals(status);
CREATE INDEX IF NOT EXISTS idx_fa_land_deals_date ON fa_land_deals(deal_date);

ALTER TABLE fa_land_deals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all on fa_land_deals" ON fa_land_deals;
CREATE POLICY "Allow all on fa_land_deals" ON fa_land_deals FOR ALL USING (true) WITH CHECK (true);

-- Seed initial land purchase expense records (4 deeds across 3 deals, idempotent)
INSERT INTO fa_land_deals (
  id, deal_date, previous_owner, location, title_deed_no,
  area_rai, area_ngan, area_sq_wah, map_url,
  purchase_price, payment_cash, payment_transfer,
  deposit_cash, deposit_transfer, deposit_amount,
  payment_date, transfer_fee_tax, total_expense,
  parcels, buyer_name, status, transfer_date, notes, created_by
) VALUES
  (
    'land-deed-4303',
    '2026-11-27',
    'นายพล มาดี',
    '',
    '4303',
    1, 0, 93,
    NULL,
    345000, 0, 0,
    0, 0, 0,
    NULL, 2482, 347482,
    '[{"titleDeedNo":"4303","areaRai":1,"areaNgan":0,"areaSqWah":93,"previousOwner":"นายพล มาดี","transferFeeTax":2482}]'::jsonb,
    '',
    'transferred',
    NULL,
    '',
    'import'
  ),
  (
    'land-deed-26443',
    '2026-11-27',
    'นางโสพิศ ใจชื่น',
    '',
    '26443',
    1, 0, 0,
    NULL,
    345000, 0, 0,
    0, 0, 0,
    NULL, 2160, 347160,
    '[{"titleDeedNo":"26443","areaRai":1,"areaNgan":0,"areaSqWah":0,"previousOwner":"นางโสพิศ ใจชื่น","transferFeeTax":2160}]'::jsonb,
    '',
    'transferred',
    NULL,
    '',
    'import'
  ),
  (
    'land-deed-4328-26444',
    '2026-11-27',
    'นางสาวพิกุล รัตนอำภา, นายแสวง วงศ์เพื่อมใจ',
    '',
    '4328, 26444',
    2, 1, 93,
    NULL,
    765000, 0, 0,
    0, 0, 0,
    NULL, 8157, 773157,
    '[{"titleDeedNo":"4328","areaRai":1,"areaNgan":1,"areaSqWah":93,"previousOwner":"นางสาวพิกุล รัตนอำภา","transferFeeTax":5997},{"titleDeedNo":"26444","areaRai":1,"areaNgan":0,"areaSqWah":0,"previousOwner":"นายแสวง วงศ์เพื่อมใจ","transferFeeTax":2160}]'::jsonb,
    '',
    'transferred',
    NULL,
    'ราคาสองเจ้ารวมกัน',
    'import'
  )
ON CONFLICT (id) DO NOTHING;
