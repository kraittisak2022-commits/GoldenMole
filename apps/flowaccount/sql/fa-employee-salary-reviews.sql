-- Employee salary adjustment history and periodic salary review schedule
ALTER TABLE fa_employees
  ADD COLUMN IF NOT EXISTS hire_date TEXT,
  ADD COLUMN IF NOT EXISTS review_interval_months INTEGER,
  ADD COLUMN IF NOT EXISTS next_review_date TEXT;

CREATE TABLE IF NOT EXISTS fa_employee_salary_reviews (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES fa_employees(id) ON DELETE CASCADE,
  review_date TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('approved_raise', 'no_change', 'deferred')),
  previous_pay NUMERIC NOT NULL,
  new_pay NUMERIC NOT NULL,
  delta_amount NUMERIC NOT NULL,
  next_review_date TEXT,
  reason TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fa_emp_salary_reviews_emp_eff
  ON fa_employee_salary_reviews (employee_id, effective_date DESC, created_at DESC);

ALTER TABLE fa_employee_salary_reviews ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all on fa_employee_salary_reviews" ON fa_employee_salary_reviews;
CREATE POLICY "Allow all on fa_employee_salary_reviews"
  ON fa_employee_salary_reviews FOR ALL USING (true) WITH CHECK (true);
