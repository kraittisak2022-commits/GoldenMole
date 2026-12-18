# Quotation System & Bidirectional Order ↔ Quotation Linkage — Spec

## Overview
Add a full-featured Quotation (`ใบเสนอราคา`, `QTYYMM-XXXX`) module to `apps/stone-sand` with pricing/delivery parity to normal orders and bidirectional linkage between Quotations and Orders.

## Core Requirements
1. **Document Series & Sources**
   - Document prefix `QT` via `ss_next_doc_no('QT')` (`QTYYMM-0001`).
   - Supports both sources: `shop` (`ร้านวัสดุก่อสร้าง`) and `pit` (`ท่าทราย`).
   - Respects `sourceScope` (`scoped(...)`) for source-locked accounts and `demo_session` isolation.

2. **Quotation Data & Order Parity**
   - Same pricing, item lines (`discount_per_unit`), `fulfillment` (`pickup` | `delivery`), map pin (`pin_lat`, `pin_lng`), `zone_id`, `road_distance_km`, `truck_size` (3 or 5), `trips`, `fee_per_cubic`, `fee_per_trip`, `remote_surcharge`, `delivery_discount`, `discount_type` (`baht` | `percent`), `discount_value`, `subtotal`, `delivery_total`, `discount_amount`, `total`, `loads` JSONB, `note`.
   - **Differences from Orders**:
     - `driver_id` is **optional** on delivery quotations (and `driver_wage`, `driver_wage_manual` default to `0` / `false` when unset).
     - `payment_method` is **optional** (`null` allowed) on quotations.
     - `valid_until` (`DATE | null`) indicates quote expiration (default +30 days from `quotation_date`).
     - No `payment_status`, `delivery_status`, `cleared`, statements, or driver payouts on quotations directly.

3. **Quotation Status Lifecycle**
   - `open` (`เปิดอยู่`) — newly created quote, awaiting customer decision.
   - `approved` (`อนุมัติแล้ว`) — customer accepted; also the target state if all linked active orders are cancelled/unlinked/deleted.
   - `ordered` (`เปิดออเดอร์แล้ว`) — automatically synced when at least one non-cancelled linked `ss_orders` row exists (`ss_orders_sync_quotation_trg`).
   - `cancelled` (`ยกเลิก`) — cancelled quote; preserved by sync trigger.
   - Expiration (`หมดอายุ`) is derived visually from `validUntil < today` while status is `open` or `approved`.

4. **Bidirectional Order ↔ Quotation Linkage**
   - `ss_orders.quotation_id` (`REFERENCES ss_quotations(id) ON DELETE SET NULL`) links an order to at most one quotation; one quotation can have multiple linked orders (`orders[]`).
   - **Quote → Order**: creating an order from a quotation pre-fills source, customer, fulfillment, loads/items, delivery pin/zone/truck/trips/fees (`feeTouched: true`), driver (if any), discounts, payment method, and note; sets `OrderDraft.quotationId`; logs `from_quotation:<QT>` on the order and `ordered:<DO/TS>` on the quotation.
   - **Order → Quote**: creating a quotation from an existing order (or linking via `linkOrderQuotation`) copies fields from the order, enforces matching `source` (`เชื่อมใบเสนอราคาข้ามประเภทร้านวัสดุกับท่าทรายไม่ได้`), rejects cancelled docs, updates `ss_orders.quotation_id`, and syncs quotation status to `ordered`.
   - **Attach / Detach**: existing orders can be linked or unlinked (`p_quotation_id = null`) via `ss_link_order_quotation`.
   - **DocumentPickerModal**: reusable modal (`mode: 'both' | 'quotation-only' | 'order-only'`) allowing search by doc number, customer name, aliases, phone, or item names, excluding cancelled documents.

5. **Printable Document & Public QR Verification**
   - Printable `ใบเสนอราคา` (`QUOTATION`) using `BillDocument` with `verifyToken`.
   - `ss_verify_document(p_token)` supports `ss_quotations` returning `kind: 'quotation'`, `docNo`, `date`, `validUntil`, masked `customer`, `total`, `quotationStatus`, `paymentStatus: 'unpaid'`, `cleared: (status = 'ordered')`, `cancelled: (status = 'cancelled')`.
