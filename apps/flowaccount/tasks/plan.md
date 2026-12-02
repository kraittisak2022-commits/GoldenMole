# Implementation Plan: Audit History Logging (`ประวัติการแก้ไข`)

## Architecture & Slice Breakdown

### Slice 1: Pure Diff Engine, Formatting & Serialization (`src/lib/auditLog.ts` + `src/lib/auditLog.test.ts`)
- Define core types in `src/types.ts` (and re-export from `src/lib/auditLog.ts`):
  - `AuditModule`: `'payroll' | 'ledger' | 'land' | 'fleet' | 'fuel' | 'reimbursements' | 'categories' | 'masters'`
  - `AuditOperation`: `'create' | 'update' | 'delete'`
  - `FaAuditDiffItem`: `{ field: string; before: string; after: string }`
  - `FaAuditLog`: `{ id, createdAt, timestampLabel, adminId, adminName, actorUsername?, actorRole?, module, operation, entityLabel, entityId?, summary?, changes: FaAuditDiffItem[] }`
- Implement pure functions in `src/lib/auditLog.ts`:
  - `formatBangkokTimestamp(date?: Date | string): string` (`D/M/BBBB HH:mm:ss` in `Asia/Bangkok`)
  - `diffFields(specs)` — normalizes primitives/nulls/numbers/booleans, skips identical values, formats `'' | null | undefined` as `'—'`
  - Domain diff helpers (`diffLedgerEntry`, `diffLandDeal`, `diffFleetLog`, `diffEmployee`, `diffFleetAsset`, `diffReimbPayer`, `diffCategory`)
  - `serializeAuditDetails(meta)` & `parseAuditLogRow(row)` for `public.admin_logs`
  - `filterAuditLogs(logs, filter)` for client-side filtering (module, operation, monthKey, query)

### Slice 2: Persistence & Query Layer (`src/data/auditLogs.ts` + `src/data/auditLogs.test.ts`)
- `recordAuditLog(input)`:
  - Resolves actor from `input.actor ?? readSession()`
  - Skips no-op `update` when `changes.length === 0 && !input.summary`
  - Writes to `supabase.from('admin_logs').insert(...)` when `hasSupabaseConfig` is true; falls back to bounded `localStorage` (`fa_audit_logs_fallback_v1`) on error or missing config
  - Never throws so business mutations cannot fail due to logging
- `listAuditLogs(opts)`:
  - Queries `supabase.from('admin_logs').select('*').like('action', prefix).order('created_at', { ascending: false }).limit(limit)`
  - Merges deduplicated local fallback entries sorted newest-first
- Document schema mapping in `sql/fa-audit-logs.sql` (commented reference + optional index on `admin_logs(action, created_at desc)`).

### Slice 3: Audit History UI & Navigation (`src/components/AuditLogList.tsx`, `src/components/AuditLogModal.tsx`, `src/pages/AuditLogsPage.tsx`, `src/pages/AuditLogsPage.test.tsx`)
- Reusable `AuditLogList` with filters (module, operation, month, search), summary counts, accessible table/cards, and clear `ค่าเดิม → ค่าใหม่` diff badges.
- `AuditLogModal` wrapping `AuditLogList` inside `Modal` (`size="2xl"`) for in-page inspection.
- `AuditLogsPage` routed at `/audit-logs` in `src/App.tsx` and linked in `src/components/AppShell.tsx` (`ประวัติการแก้ไข`).

### Slice 4: Instrument All Editable Modules + Contextual History Buttons
- `WorkSchedulePanel.tsx`, `SalaryAdvancesPanel.tsx`, `PayrollPage.tsx` (+ contextual `ประวัติการแก้ไข` button)
- `LedgerPage.tsx` (+ contextual `ประวัติการแก้ไข` button)
- `LandDealsPage.tsx` (+ contextual `ประวัติการแก้ไข` button)
- `FleetPage.tsx`, `FuelSalesOutSection.tsx`, `ReimbursementsPage.tsx`, `CategoryManagerModal.tsx`, `MastersPage.tsx`
- Add targeted unit/integration tests verifying audit log calls on mutations.

### Slice 5: Verification
- Run `npm run lint`, `npm run build`, and `npm test` to verify zero warnings/errors and all tests green.
