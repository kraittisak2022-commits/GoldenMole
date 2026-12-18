# Quotation System — Implementation Plan

## Wave 1: Foundation Contract & Supabase Migration
1. **Database Migration (`supabase/migrations/20261218113000_ss_quotations.sql`)**
   - Create `public.ss_quotations` and `public.ss_quotation_items` with constraints, indexes, and permissive RLS policies matching existing `ss_*` tables.
   - Add `quotation_id` column and partial index on `public.ss_orders`.
   - Update `ss_next_doc_no` to allow `'QT'`.
   - Add `ss_sync_quotation_status` + `ss_orders_sync_quotation_trg` on `ss_orders`.
   - Add quotation RPCs: `ss_create_quotation`, `ss_update_quotation`, `ss_set_quotation_status`, `ss_delete_quotation`, `ss_link_order_quotation`.
   - Update `ss_create_order` to accept `quotation_id`, validate source & status, log linkage, and preserve all existing columns (`fee_per_cubic`, `delivery_discount`, `driver_wage_manual`, `demo_session`, etc.).
   - Update `ss_verify_document`, `ss_delete_demo`, and `ss_delete_stale_demo`.

2. **TypeScript Types & Data Layer (`apps/stone-sand/src/`)**
   - `src/types.ts`: `QuotationStatus`, `QUOTATION_STATUS_LABEL`, `LinkedQuotationOrder`, `Quotation`, and `Order.quotationId` / `Order.quotationNo`.
   - `src/lib/format.ts`: `DocKind` `'quotation'`, `DOC_TITLE.quotation`, `DOC_NO_RE` & `parseDocNo` for `QT`.
   - `src/data/orders.ts`: join `quo:ss_quotations(id, quotation_no)`, map `quotationId` / `quotationNo`, pass `quotation_id` in `createOrder`.
   - `src/data/statements.ts`: extend `VerifyResult` with `'quotation'`, `validUntil`, `quotationStatus`.
   - `src/data/quotations.ts`: `QuotationDraft`, `QuotationEdit`, `mapQuotation`, `listQuotations`, `getQuotation`, `createQuotation`, `updateQuotation`, `setQuotationStatus`, `deleteQuotation`, `linkOrderQuotation` using `scoped(...)`.

3. **Pure Helpers & Reusable Picker**
   - `src/lib/quotationLink.ts`: `deriveLoadsFromItems`, `pullFieldsFromQuotation`, `pullFieldsFromOrder` (with `feeTouched: true`), `QuotationFilter`, `QUOTATION_FILTERS`, `isQuotationExpired`, `quotationBadge`, `matchesQuotationFilter`, `matchesQuotationSearch`, `defaultValidUntil`.
   - `src/components/DocumentPickerModal.tsx`: reusable modal supporting quotation/order picking with search, source/customer filters, and clean `react-refresh` exports.

## Wave 2 (Downstream Consumers — Outside Wave 1 Scope)
- Quotation Wizard / Creation & Edit pages, Quotations List & Detail pages.
- `NewOrderPage` integration (`fromQuotation` / `DocumentPickerModal`).
- `OrderDetailPage` link/unlink quotation UI and `BillPage` / `BillDocument` / `VerifyPage` quotation rendering.
