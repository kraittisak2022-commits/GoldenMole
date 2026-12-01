-- Per-month hidden categories: exclude irrelevant/project-specific categories per month without deleting globally
CREATE TABLE IF NOT EXISTS fa_month_hidden_categories (
  month_key TEXT NOT NULL,
  category_id TEXT NOT NULL REFERENCES fa_categories(id) ON DELETE CASCADE,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (month_key, category_id)
);

CREATE INDEX IF NOT EXISTS idx_fa_month_hidden_categories_month
  ON fa_month_hidden_categories(month_key);

ALTER TABLE fa_month_hidden_categories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all on fa_month_hidden_categories" ON fa_month_hidden_categories;
CREATE POLICY "Allow all on fa_month_hidden_categories"
  ON fa_month_hidden_categories FOR ALL USING (true) WITH CHECK (true);
