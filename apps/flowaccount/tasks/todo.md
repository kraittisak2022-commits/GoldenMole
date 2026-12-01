# Tasks: Sync GoldenMole Wage & Leave into November Payroll (`2026-11`)

- [x] Task 1: Build GoldenMole payroll matching & transformation engine (`src/lib/goldenMolePayroll.ts` & `src/lib/goldenMolePayroll.test.ts`)
  - Acceptance: Accurately matches all GoldenMole employees to `fa_employees` (handling honorifics, spelling variants, duplicate `fa_employees` preference for canonical `emp-oct-*`, and skipping daily logs for `monthly` staff), resolves daily work vs half-day vs multi-day leave vs macro vehicle driver work with timestamp precedence, aggregates OT/special/advances per half (`1-15` / `16-end`), and carries forward `monthly` period summaries.
  - Verify: `npx vitest run src/lib/goldenMolePayroll.test.ts`
  - Files: `src/lib/goldenMolePayroll.ts`, `src/lib/goldenMolePayroll.test.ts`

- [x] Task 2: Build idempotent Supabase sync service (`src/data/goldenMolePayroll.ts` & `src/data/goldenMolePayroll.test.ts`)
  - Acceptance: Fetches GoldenMole `employees` and `transactions` (`Labor`, `Leave`, `Vehicle` with 14-day lookback for cross-month leave), upserts `wlog-gm-*`, `fa_work_period_summaries`, and `adv-gm-*` idempotently, preserves manual edits in `auto` mode while refreshing in `force` mode, and never modifies months `< '2026-11'`.
  - Verify: `npx vitest run src/data/goldenMolePayroll.test.ts`
  - Files: `src/data/goldenMolePayroll.ts`, `src/data/goldenMolePayroll.test.ts`

- [x] Task 3: Wire auto-sync, November month selection, leave KPI, and refresh button into `WorkSchedulePanel` (`src/components/WorkSchedulePanel.tsx` & `src/components/WorkSchedulePanel.test.tsx`)
  - Acceptance: Opening `/payroll` defaults cleanly to November `2026-11` when current/synced, auto-syncs main-web `ค่าแรง/ลา` for months `>= '2026-11'`, provides a "ดึงค่าแรง/ลาจากเว็บหลัก" button with status feedback, and displays leave count alongside worked days.
  - Verify: `npx vitest run src/components/WorkSchedulePanel.test.tsx`
  - Files: `src/components/WorkSchedulePanel.tsx`, `src/components/WorkSchedulePanel.test.tsx`

- [x] Task 4: Populate live November `2026-11` payroll data and run full verification
  - Acceptance: November `2026-11` wage, leave, and monthly summary records are synced in Supabase, verified against GoldenMole November transactions, and `npm test`, `npm run lint`, and `npm run build` pass with zero errors/warnings.
  - Verify: `npm test && npm run lint && npm run build`
  - Files: `tasks/plan.md`, `tasks/todo.md`
