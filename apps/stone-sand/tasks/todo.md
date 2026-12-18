# Quotation System — Wave 1 Todo

- [x] Inspect live Supabase functions (`ss_create_order`, `ss_next_doc_no`, `ss_verify_document`, `ss_delete_demo`, `ss_delete_stale_demo`)
- [x] Write `tasks/spec.md`, `tasks/plan.md`, `tasks/todo.md`
- [x] Create `supabase/migrations/20261218113000_ss_quotations.sql` and apply to `cocvespahjymyrvmqzcs`
- [x] Update `src/types.ts` with Quotation interfaces and `Order.quotationId` / `Order.quotationNo`
- [x] Update `src/lib/format.ts` & `src/lib/format.test.ts` for `QT` document numbers
- [x] Update `src/data/orders.ts` & `src/data/statements.ts`
- [x] Create `src/data/quotations.ts` & `src/data/quotations.test.ts`
- [x] Create `src/lib/quotationLink.ts` & `src/lib/quotationLink.test.ts`
- [x] Create `src/components/DocumentPickerModal.tsx` & `src/components/DocumentPickerModal.test.tsx`
- [x] Run targeted `vitest`, `tsc --noEmit`, and `eslint --max-warnings 0`
