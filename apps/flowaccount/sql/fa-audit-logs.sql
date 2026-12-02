-- FlowAccount Audit History Logging
-- FlowAccount stores audit logs directly in the shared `public.admin_logs` table
-- using `action` values prefixed with `'fa:<module>:<operation>'` (e.g. `'fa:payroll:update'`).
-- No manual table creation is required if `public.admin_logs` already exists.

CREATE TABLE IF NOT EXISTS public.admin_logs (
  id text PRIMARY KEY,
  admin_id text,
  admin_name text,
  action text NOT NULL,
  details text,
  timestamp text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Optional performance index for FlowAccount audit queries:
CREATE INDEX IF NOT EXISTS idx_admin_logs_fa_action_created_at
  ON public.admin_logs (action text_pattern_ops, created_at DESC);
