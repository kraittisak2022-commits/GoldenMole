-- Quotation system (ใบเสนอราคา, QT series) with full parity to orders and bidirectional Order <-> Quotation linkage.

CREATE TABLE IF NOT EXISTS public.ss_quotations (
  id TEXT PRIMARY KEY,
  quotation_no TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL DEFAULT 'shop' CHECK (source IN ('shop', 'pit')),
  quotation_date DATE NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Bangkok')::date,
  valid_until DATE,
  customer_id TEXT NOT NULL REFERENCES public.ss_customers(id),
  customer_snapshot JSONB NOT NULL,
  fulfillment TEXT NOT NULL CHECK (fulfillment IN ('pickup', 'delivery')),
  delivery_address TEXT NOT NULL DEFAULT '',
  pin_lat DOUBLE PRECISION,
  pin_lng DOUBLE PRECISION,
  zone_id TEXT REFERENCES public.ss_zones(id),
  road_distance_km NUMERIC,
  truck_size INTEGER CHECK (truck_size IS NULL OR truck_size IN (3, 5)),
  trips INTEGER NOT NULL DEFAULT 0 CHECK (trips >= 0),
  driver_id TEXT REFERENCES public.ss_drivers(id),
  driver_wage NUMERIC NOT NULL DEFAULT 0 CHECK (driver_wage >= 0),
  driver_wage_manual BOOLEAN NOT NULL DEFAULT FALSE,
  fee_per_cubic NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (fee_per_cubic >= 0),
  fee_per_trip NUMERIC NOT NULL DEFAULT 0 CHECK (fee_per_trip >= 0),
  remote_surcharge NUMERIC NOT NULL DEFAULT 0 CHECK (remote_surcharge >= 0),
  delivery_discount NUMERIC NOT NULL DEFAULT 0 CHECK (delivery_discount >= 0),
  discount_type TEXT NOT NULL DEFAULT 'baht' CHECK (discount_type IN ('baht', 'percent')),
  discount_value NUMERIC NOT NULL DEFAULT 0 CHECK (discount_value >= 0),
  subtotal NUMERIC NOT NULL DEFAULT 0,
  delivery_total NUMERIC NOT NULL DEFAULT 0,
  discount_amount NUMERIC NOT NULL DEFAULT 0,
  total NUMERIC NOT NULL DEFAULT 0 CHECK (total >= 0),
  payment_method TEXT CHECK (payment_method IS NULL OR payment_method IN ('cash', 'transfer', 'cod', 'credit')),
  loads JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'approved', 'ordered', 'cancelled')),
  note TEXT NOT NULL DEFAULT '',
  verify_token TEXT NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text, '-', ''),
  status_log JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  demo_session TEXT
);

CREATE INDEX IF NOT EXISTS ss_quotations_customer_idx ON public.ss_quotations (customer_id, quotation_date DESC);
CREATE INDEX IF NOT EXISTS ss_quotations_source_date_idx ON public.ss_quotations (source, quotation_date DESC);
CREATE INDEX IF NOT EXISTS ss_quotations_status_idx ON public.ss_quotations (status);
CREATE INDEX IF NOT EXISTS ss_quotations_demo_idx ON public.ss_quotations (demo_session) WHERE demo_session IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.ss_quotation_items (
  id TEXT PRIMARY KEY,
  quotation_id TEXT NOT NULL REFERENCES public.ss_quotations(id) ON DELETE CASCADE,
  product_id TEXT,
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'คิว',
  unit_price NUMERIC NOT NULL CHECK (unit_price >= 0),
  quantity NUMERIC NOT NULL CHECK (quantity > 0),
  amount NUMERIC NOT NULL CHECK (amount >= 0),
  discount_per_unit NUMERIC NOT NULL DEFAULT 0 CHECK (discount_per_unit >= 0),
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS ss_quotation_items_quotation_idx ON public.ss_quotation_items (quotation_id);

ALTER TABLE public.ss_orders
  ADD COLUMN IF NOT EXISTS quotation_id TEXT CONSTRAINT ss_orders_quotation_id_fkey REFERENCES public.ss_quotations(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS ss_orders_quotation_idx ON public.ss_orders (quotation_id) WHERE quotation_id IS NOT NULL;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['ss_quotations', 'ss_quotation_items'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS "Allow all on %s" ON public.%I', t, t);
    EXECUTE format('CREATE POLICY "Allow all on %s" ON public.%I FOR ALL TO public USING (true) WITH CHECK (true)', t, t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO anon, authenticated', t);
  END LOOP;
END $$;

-- Allow QT document number prefix alongside DO / TS / RE / BL / DP
CREATE OR REPLACE FUNCTION public.ss_next_doc_no(p_prefix TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_period TEXT := to_char(now() AT TIME ZONE 'Asia/Bangkok', 'YYMM');
  v_no INTEGER;
BEGIN
  IF p_prefix NOT IN ('DO', 'TS', 'RE', 'BL', 'DP', 'QT') THEN
    RAISE EXCEPTION 'invalid document prefix %', p_prefix;
  END IF;
  INSERT INTO ss_doc_counters (prefix, period, last_no)
  VALUES (p_prefix, v_period, 1)
  ON CONFLICT (prefix, period) DO UPDATE SET last_no = ss_doc_counters.last_no + 1
  RETURNING last_no INTO v_no;
  RETURN p_prefix || v_period || '-' || lpad(v_no::TEXT, 4, '0');
END $$;

-- Keep quotation status in sync with active (non-cancelled) linked orders, preserving 'cancelled'.
CREATE OR REPLACE FUNCTION public.ss_sync_quotation_status(p_quotation_id TEXT)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_quo ss_quotations;
  v_active INTEGER;
BEGIN
  IF p_quotation_id IS NULL THEN
    RETURN;
  END IF;

  SELECT * INTO v_quo FROM ss_quotations WHERE id = p_quotation_id FOR UPDATE;
  IF NOT FOUND OR v_quo.status = 'cancelled' THEN
    RETURN;
  END IF;

  SELECT count(*) INTO v_active
  FROM ss_orders
  WHERE quotation_id = p_quotation_id AND NOT cancelled;

  IF v_active > 0 AND v_quo.status <> 'ordered' THEN
    UPDATE ss_quotations SET status = 'ordered' WHERE id = p_quotation_id;
  ELSIF v_active = 0 AND v_quo.status = 'ordered' THEN
    UPDATE ss_quotations SET status = 'approved' WHERE id = p_quotation_id;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.ss_orders_sync_quotation_trg_fn()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM ss_sync_quotation_status(OLD.quotation_id);
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.quotation_id IS DISTINCT FROM NEW.quotation_id THEN
    PERFORM ss_sync_quotation_status(OLD.quotation_id);
  END IF;

  PERFORM ss_sync_quotation_status(NEW.quotation_id);
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS ss_orders_sync_quotation_trg ON public.ss_orders;
CREATE TRIGGER ss_orders_sync_quotation_trg
  AFTER INSERT OR UPDATE OF quotation_id, cancelled OR DELETE ON public.ss_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.ss_orders_sync_quotation_trg_fn();

CREATE OR REPLACE FUNCTION public.ss_create_quotation(p_quotation JSONB, p_items JSONB, p_by TEXT)
RETURNS public.ss_quotations
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_id TEXT := 'quo-' || replace(gen_random_uuid()::text, '-', '');
  v_row ss_quotations;
  v_item JSONB;
  v_idx INTEGER := 0;
  v_source TEXT := coalesce(nullif(p_quotation->>'source', ''), 'shop');
  v_fulfillment TEXT := p_quotation->>'fulfillment';
  v_delivery BOOLEAN := v_fulfillment = 'delivery';
  v_date DATE := coalesce(nullif(p_quotation->>'quotation_date', '')::date, (now() AT TIME ZONE 'Asia/Bangkok')::date);
  v_valid_until DATE := nullif(p_quotation->>'valid_until', '')::date;
  v_status TEXT := coalesce(nullif(p_quotation->>'status', ''), 'open');
  v_demo TEXT := nullif(p_quotation->>'demo_session', '');
  v_link_order_id TEXT := nullif(p_quotation->>'link_order_id', '');
  v_ord ss_orders;
  v_log JSONB;
BEGIN
  IF jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 THEN
    RAISE EXCEPTION 'ใบเสนอราคาต้องมีสินค้าอย่างน้อย 1 รายการ';
  END IF;
  IF v_source NOT IN ('shop', 'pit') THEN
    RAISE EXCEPTION 'invalid quotation source %', v_source;
  END IF;
  IF v_fulfillment NOT IN ('pickup', 'delivery') THEN
    RAISE EXCEPTION 'invalid fulfillment %', v_fulfillment;
  END IF;
  IF v_status NOT IN ('open', 'approved', 'ordered', 'cancelled') THEN
    RAISE EXCEPTION 'invalid quotation status %', v_status;
  END IF;

  IF v_link_order_id IS NOT NULL THEN
    SELECT * INTO v_ord FROM ss_orders WHERE id = v_link_order_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'ไม่พบออเดอร์ที่ต้องการเชื่อม';
    END IF;
    IF v_ord.cancelled THEN
      RAISE EXCEPTION 'เชื่อมใบเสนอราคากับออเดอร์ที่ถูกยกเลิกไม่ได้';
    END IF;
    IF v_ord.source <> v_source THEN
      RAISE EXCEPTION 'เชื่อมใบเสนอราคาข้ามประเภทร้านวัสดุกับท่าทรายไม่ได้';
    END IF;
    IF v_ord.quotation_id IS NOT NULL THEN
      RAISE EXCEPTION 'ออเดอร์นี้เชื่อมกับใบเสนอราคาอื่นอยู่แล้ว';
    END IF;
    IF coalesce(v_ord.demo_session, '') <> coalesce(v_demo, '') THEN
      RAISE EXCEPTION 'เชื่อมใบเสนอราคาสาธิตกับออเดอร์จริงไม่ได้';
    END IF;
  END IF;

  v_log := ss_log_entry(p_by, 'created');
  IF v_link_order_id IS NOT NULL THEN
    v_log := v_log || ss_log_entry(p_by, 'ordered:' || v_ord.order_no);
  END IF;

  INSERT INTO ss_quotations (
    id, quotation_no, source, quotation_date, valid_until, customer_id, customer_snapshot,
    fulfillment, delivery_address, pin_lat, pin_lng, zone_id, road_distance_km, truck_size,
    trips, driver_id, driver_wage, driver_wage_manual, fee_per_cubic, fee_per_trip,
    remote_surcharge, delivery_discount, discount_type, discount_value, subtotal,
    delivery_total, discount_amount, total, payment_method, loads, status, note,
    status_log, created_by, demo_session
  ) VALUES (
    v_id,
    ss_doc_no('QT', v_demo IS NOT NULL),
    v_source,
    v_date,
    v_valid_until,
    p_quotation->>'customer_id',
    p_quotation->'customer_snapshot',
    v_fulfillment,
    CASE WHEN v_delivery THEN coalesce(p_quotation->>'delivery_address', '') ELSE '' END,
    CASE WHEN v_delivery THEN (p_quotation->>'pin_lat')::double precision END,
    CASE WHEN v_delivery THEN (p_quotation->>'pin_lng')::double precision END,
    CASE WHEN v_delivery THEN nullif(p_quotation->>'zone_id', '') END,
    CASE WHEN v_delivery THEN (p_quotation->>'road_distance_km')::numeric END,
    CASE WHEN v_delivery THEN (p_quotation->>'truck_size')::integer END,
    CASE WHEN v_delivery THEN coalesce((p_quotation->>'trips')::integer, 0) ELSE 0 END,
    CASE WHEN v_delivery THEN nullif(p_quotation->>'driver_id', '') END,
    CASE WHEN v_delivery THEN greatest(coalesce((p_quotation->>'driver_wage')::numeric, 0), 0) ELSE 0 END,
    CASE WHEN v_delivery THEN coalesce((p_quotation->>'driver_wage_manual')::boolean, FALSE) ELSE FALSE END,
    CASE WHEN v_delivery THEN greatest(coalesce((p_quotation->>'fee_per_cubic')::numeric, 0), 0) ELSE 0 END,
    CASE WHEN v_delivery THEN greatest(coalesce((p_quotation->>'fee_per_trip')::numeric, 0), 0) ELSE 0 END,
    CASE WHEN v_delivery THEN greatest(coalesce((p_quotation->>'remote_surcharge')::numeric, 0), 0) ELSE 0 END,
    CASE WHEN v_delivery THEN greatest(coalesce((p_quotation->>'delivery_discount')::numeric, 0), 0) ELSE 0 END,
    coalesce(p_quotation->>'discount_type', 'baht'),
    greatest(coalesce((p_quotation->>'discount_value')::numeric, 0), 0),
    coalesce((p_quotation->>'subtotal')::numeric, 0),
    CASE WHEN v_delivery THEN coalesce((p_quotation->>'delivery_total')::numeric, 0) ELSE 0 END,
    coalesce((p_quotation->>'discount_amount')::numeric, 0),
    greatest(coalesce((p_quotation->>'total')::numeric, 0), 0),
    nullif(p_quotation->>'payment_method', ''),
    coalesce(p_quotation->'loads', '{}'::jsonb),
    v_status,
    coalesce(p_quotation->>'note', ''),
    v_log,
    p_by,
    v_demo
  ) RETURNING * INTO v_row;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    INSERT INTO ss_quotation_items (
      id, quotation_id, product_id, name, unit, unit_price, quantity, amount, discount_per_unit, sort_order
    ) VALUES (
      'qit-' || replace(gen_random_uuid()::text, '-', ''),
      v_id,
      v_item->>'product_id',
      v_item->>'name',
      coalesce(v_item->>'unit', 'คิว'),
      (v_item->>'unit_price')::numeric,
      (v_item->>'quantity')::numeric,
      (v_item->>'amount')::numeric,
      greatest(coalesce((v_item->>'discount_per_unit')::numeric, 0), 0),
      v_idx
    );
    v_idx := v_idx + 1;
  END LOOP;

  IF v_link_order_id IS NOT NULL THEN
    UPDATE ss_orders SET
      quotation_id = v_id,
      status_log = status_log || ss_log_entry(p_by, 'quotation_linked:' || v_row.quotation_no)
    WHERE id = v_link_order_id;
    SELECT * INTO v_row FROM ss_quotations WHERE id = v_id;
  END IF;

  RETURN v_row;
END $$;

CREATE OR REPLACE FUNCTION public.ss_update_quotation(
  p_quotation_id TEXT, p_quotation JSONB, p_items JSONB, p_by TEXT
)
RETURNS public.ss_quotations
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_row ss_quotations;
  v_item JSONB;
  v_idx INTEGER := 0;
  v_fulfillment TEXT;
  v_delivery BOOLEAN;
BEGIN
  IF jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 THEN
    RAISE EXCEPTION 'ใบเสนอราคาต้องมีสินค้าอย่างน้อย 1 รายการ';
  END IF;

  SELECT * INTO v_row FROM ss_quotations WHERE id = p_quotation_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'quotation not found';
  END IF;

  v_fulfillment := coalesce(nullif(p_quotation->>'fulfillment', ''), v_row.fulfillment);
  IF v_fulfillment NOT IN ('pickup', 'delivery') THEN
    RAISE EXCEPTION 'invalid fulfillment %', v_fulfillment;
  END IF;
  v_delivery := v_fulfillment = 'delivery';

  UPDATE ss_quotations SET
    quotation_date = coalesce(nullif(p_quotation->>'quotation_date', '')::date, quotation_date),
    valid_until = CASE WHEN p_quotation ? 'valid_until' THEN nullif(p_quotation->>'valid_until', '')::date ELSE valid_until END,
    customer_id = coalesce(nullif(p_quotation->>'customer_id', ''), customer_id),
    customer_snapshot = coalesce(p_quotation->'customer_snapshot', customer_snapshot),
    fulfillment = v_fulfillment,
    delivery_address = CASE WHEN v_delivery THEN coalesce(p_quotation->>'delivery_address', delivery_address) ELSE '' END,
    pin_lat = CASE WHEN v_delivery THEN (CASE WHEN p_quotation ? 'pin_lat' THEN (p_quotation->>'pin_lat')::double precision ELSE pin_lat END) ELSE NULL END,
    pin_lng = CASE WHEN v_delivery THEN (CASE WHEN p_quotation ? 'pin_lng' THEN (p_quotation->>'pin_lng')::double precision ELSE pin_lng END) ELSE NULL END,
    zone_id = CASE WHEN v_delivery THEN (CASE WHEN p_quotation ? 'zone_id' THEN nullif(p_quotation->>'zone_id', '') ELSE zone_id END) ELSE NULL END,
    road_distance_km = CASE WHEN v_delivery THEN (CASE WHEN p_quotation ? 'road_distance_km' THEN (p_quotation->>'road_distance_km')::numeric ELSE road_distance_km END) ELSE NULL END,
    truck_size = CASE WHEN v_delivery THEN (CASE WHEN p_quotation ? 'truck_size' THEN (p_quotation->>'truck_size')::integer ELSE truck_size END) ELSE NULL END,
    trips = CASE WHEN v_delivery THEN coalesce((p_quotation->>'trips')::integer, trips) ELSE 0 END,
    driver_id = CASE WHEN v_delivery THEN (CASE WHEN p_quotation ? 'driver_id' THEN nullif(p_quotation->>'driver_id', '') ELSE driver_id END) ELSE NULL END,
    driver_wage = CASE WHEN v_delivery THEN greatest(coalesce((p_quotation->>'driver_wage')::numeric, driver_wage), 0) ELSE 0 END,
    driver_wage_manual = CASE WHEN v_delivery THEN coalesce((p_quotation->>'driver_wage_manual')::boolean, driver_wage_manual) ELSE FALSE END,
    fee_per_cubic = CASE WHEN v_delivery THEN greatest(coalesce((p_quotation->>'fee_per_cubic')::numeric, fee_per_cubic), 0) ELSE 0 END,
    fee_per_trip = CASE WHEN v_delivery THEN greatest(coalesce((p_quotation->>'fee_per_trip')::numeric, fee_per_trip), 0) ELSE 0 END,
    remote_surcharge = CASE WHEN v_delivery THEN greatest(coalesce((p_quotation->>'remote_surcharge')::numeric, remote_surcharge), 0) ELSE 0 END,
    delivery_discount = CASE WHEN v_delivery THEN greatest(coalesce((p_quotation->>'delivery_discount')::numeric, delivery_discount), 0) ELSE 0 END,
    discount_type = coalesce(p_quotation->>'discount_type', discount_type),
    discount_value = greatest(coalesce((p_quotation->>'discount_value')::numeric, discount_value), 0),
    subtotal = (p_quotation->>'subtotal')::numeric,
    delivery_total = CASE WHEN v_delivery THEN (p_quotation->>'delivery_total')::numeric ELSE 0 END,
    discount_amount = (p_quotation->>'discount_amount')::numeric,
    total = greatest((p_quotation->>'total')::numeric, 0),
    payment_method = CASE WHEN p_quotation ? 'payment_method' THEN nullif(p_quotation->>'payment_method', '') ELSE payment_method END,
    loads = coalesce(p_quotation->'loads', loads),
    note = coalesce(p_quotation->>'note', note),
    status_log = status_log || ss_log_entry(p_by, 'edited')
  WHERE id = p_quotation_id
  RETURNING * INTO v_row;

  DELETE FROM ss_quotation_items WHERE quotation_id = p_quotation_id;
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    INSERT INTO ss_quotation_items (
      id, quotation_id, product_id, name, unit, unit_price, quantity, amount, discount_per_unit, sort_order
    ) VALUES (
      'qit-' || replace(gen_random_uuid()::text, '-', ''),
      p_quotation_id,
      v_item->>'product_id',
      v_item->>'name',
      coalesce(v_item->>'unit', 'คิว'),
      (v_item->>'unit_price')::numeric,
      (v_item->>'quantity')::numeric,
      (v_item->>'amount')::numeric,
      greatest(coalesce((v_item->>'discount_per_unit')::numeric, 0), 0),
      v_idx
    );
    v_idx := v_idx + 1;
  END LOOP;

  RETURN v_row;
END $$;

CREATE OR REPLACE FUNCTION public.ss_set_quotation_status(p_quotation_id TEXT, p_status TEXT, p_by TEXT)
RETURNS public.ss_quotations
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_row ss_quotations;
  v_next TEXT := p_status;
  v_has_orders BOOLEAN;
BEGIN
  IF p_status NOT IN ('open', 'approved', 'ordered', 'cancelled') THEN
    RAISE EXCEPTION 'invalid quotation status %', p_status;
  END IF;

  SELECT * INTO v_row FROM ss_quotations WHERE id = p_quotation_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'quotation not found';
  END IF;

  IF p_status IN ('open', 'approved') THEN
    SELECT EXISTS (SELECT 1 FROM ss_orders WHERE quotation_id = p_quotation_id AND NOT cancelled) INTO v_has_orders;
    IF v_has_orders THEN
      v_next := 'ordered';
    END IF;
  END IF;

  UPDATE ss_quotations SET
    status = v_next,
    status_log = status_log || ss_log_entry(p_by, 'status:' || v_next)
  WHERE id = p_quotation_id
  RETURNING * INTO v_row;

  RETURN v_row;
END $$;

CREATE OR REPLACE FUNCTION public.ss_delete_quotation(p_quotation_id TEXT)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  DELETE FROM ss_quotations WHERE id = p_quotation_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'quotation not found';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.ss_link_order_quotation(p_order_id TEXT, p_quotation_id TEXT, p_by TEXT)
RETURNS public.ss_orders
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_ord ss_orders;
  v_quo ss_quotations;
  v_quo_id TEXT := nullif(p_quotation_id, '');
  v_old_quo_id TEXT;
  v_old_quo_no TEXT;
BEGIN
  SELECT * INTO v_ord FROM ss_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ไม่พบออเดอร์';
  END IF;

  v_old_quo_id := v_ord.quotation_id;

  IF v_quo_id IS NULL THEN
    IF v_old_quo_id IS NOT NULL THEN
      SELECT quotation_no INTO v_old_quo_no FROM ss_quotations WHERE id = v_old_quo_id;
      UPDATE ss_orders SET
        quotation_id = NULL,
        status_log = status_log || ss_log_entry(p_by, 'quotation_unlinked:' || coalesce(v_old_quo_no, v_old_quo_id))
      WHERE id = p_order_id
      RETURNING * INTO v_ord;

      UPDATE ss_quotations SET
        status_log = status_log || ss_log_entry(p_by, 'unlinked:' || v_ord.order_no)
      WHERE id = v_old_quo_id;
    END IF;
    RETURN v_ord;
  END IF;

  IF v_ord.cancelled THEN
    RAISE EXCEPTION 'เชื่อมใบเสนอราคากับออเดอร์ที่ถูกยกเลิกไม่ได้';
  END IF;

  SELECT * INTO v_quo FROM ss_quotations WHERE id = v_quo_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ไม่พบใบเสนอราคา';
  END IF;
  IF v_quo.status = 'cancelled' THEN
    RAISE EXCEPTION 'เชื่อมกับใบเสนอราคาที่ถูกยกเลิกไม่ได้';
  END IF;
  IF v_quo.source <> v_ord.source THEN
    RAISE EXCEPTION 'เชื่อมใบเสนอราคาข้ามประเภทร้านวัสดุกับท่าทรายไม่ได้';
  END IF;
  IF coalesce(v_quo.demo_session, '') <> coalesce(v_ord.demo_session, '') THEN
    RAISE EXCEPTION 'เชื่อมใบเสนอราคาสาธิตกับออเดอร์จริงไม่ได้';
  END IF;

  IF v_old_quo_id IS DISTINCT FROM v_quo_id THEN
    IF v_old_quo_id IS NOT NULL THEN
      UPDATE ss_quotations SET
        status_log = status_log || ss_log_entry(p_by, 'unlinked:' || v_ord.order_no)
      WHERE id = v_old_quo_id;
    END IF;

    UPDATE ss_orders SET
      quotation_id = v_quo_id,
      status_log = status_log || ss_log_entry(p_by, 'quotation_linked:' || v_quo.quotation_no)
    WHERE id = p_order_id
    RETURNING * INTO v_ord;

    UPDATE ss_quotations SET
      status_log = status_log || ss_log_entry(p_by, 'ordered:' || v_ord.order_no)
    WHERE id = v_quo_id;
  END IF;

  RETURN v_ord;
END $$;

-- Update ss_create_order preserving all existing columns and adding quotation_id linkage.
CREATE OR REPLACE FUNCTION public.ss_create_order(p_order jsonb, p_items jsonb, p_by text)
RETURNS ss_orders
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  v_id TEXT := 'ord-' || replace(gen_random_uuid()::text, '-', '');
  v_row ss_orders;
  v_item JSONB;
  v_idx INTEGER := 0;
  v_paid BOOLEAN := coalesce((p_order->>'payment_status') = 'paid', FALSE);
  v_source TEXT := coalesce(nullif(p_order->>'source', ''), 'shop');
  v_date DATE := coalesce(nullif(p_order->>'order_date', '')::date, (now() AT TIME ZONE 'Asia/Bangkok')::date);
  v_demo TEXT := nullif(p_order->>'demo_session', '');
  v_quo_id TEXT := nullif(p_order->>'quotation_id', '');
  v_quo ss_quotations;
  v_log JSONB;
BEGIN
  IF jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 THEN
    RAISE EXCEPTION 'order must have at least one item';
  END IF;
  IF v_source NOT IN ('shop', 'pit') THEN
    RAISE EXCEPTION 'invalid order source %', v_source;
  END IF;

  IF v_quo_id IS NOT NULL THEN
    SELECT * INTO v_quo FROM ss_quotations WHERE id = v_quo_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'ไม่พบใบเสนอราคา';
    END IF;
    IF v_quo.status = 'cancelled' THEN
      RAISE EXCEPTION 'สร้างออเดอร์จากใบเสนอราคาที่ถูกยกเลิกไม่ได้';
    END IF;
    IF v_quo.source <> v_source THEN
      RAISE EXCEPTION 'เชื่อมใบเสนอราคาข้ามประเภทร้านวัสดุกับท่าทรายไม่ได้';
    END IF;
    IF coalesce(v_quo.demo_session, '') <> coalesce(v_demo, '') THEN
      RAISE EXCEPTION 'เชื่อมใบเสนอราคาสาธิตกับออเดอร์จริงไม่ได้';
    END IF;
  END IF;

  v_log := ss_log_entry(p_by, 'created');
  IF v_quo_id IS NOT NULL THEN
    v_log := v_log || ss_log_entry(p_by, 'from_quotation:' || v_quo.quotation_no);
  END IF;

  INSERT INTO ss_orders (
    id, order_no, receipt_no, order_date, source, customer_id, customer_snapshot, fulfillment, delivery_address,
    pin_lat, pin_lng, zone_id, road_distance_km, truck_size, trips, driver_id, fee_per_trip, fee_per_cubic,
    remote_surcharge, delivery_discount, discount_type, discount_value, subtotal, delivery_total, discount_amount,
    total, payment_method, payment_status, paid_at, delivery_status, cleared, cleared_at,
    driver_wage, driver_wage_manual, note, status_log, created_by, demo_session, quotation_id
  ) VALUES (
    v_id,
    ss_doc_no(CASE WHEN v_source = 'pit' THEN 'TS' ELSE 'DO' END, v_demo IS NOT NULL),
    CASE WHEN v_paid THEN ss_doc_no('RE', v_demo IS NOT NULL) END,
    v_date,
    v_source,
    p_order->>'customer_id',
    p_order->'customer_snapshot',
    p_order->>'fulfillment',
    coalesce(p_order->>'delivery_address', ''),
    (p_order->>'pin_lat')::double precision,
    (p_order->>'pin_lng')::double precision,
    nullif(p_order->>'zone_id', ''),
    (p_order->>'road_distance_km')::numeric,
    (p_order->>'truck_size')::integer,
    coalesce((p_order->>'trips')::integer, 0),
    nullif(p_order->>'driver_id', ''),
    coalesce((p_order->>'fee_per_trip')::numeric, 0),
    greatest(coalesce((p_order->>'fee_per_cubic')::numeric, 0), 0),
    coalesce((p_order->>'remote_surcharge')::numeric, 0),
    greatest(coalesce((p_order->>'delivery_discount')::numeric, 0), 0),
    coalesce(p_order->>'discount_type', 'baht'),
    coalesce((p_order->>'discount_value')::numeric, 0),
    coalesce((p_order->>'subtotal')::numeric, 0),
    coalesce((p_order->>'delivery_total')::numeric, 0),
    coalesce((p_order->>'discount_amount')::numeric, 0),
    coalesce((p_order->>'total')::numeric, 0),
    p_order->>'payment_method',
    coalesce(p_order->>'payment_status', 'unpaid'),
    CASE WHEN v_paid THEN now() END,
    p_order->>'delivery_status',
    v_paid,
    CASE WHEN v_paid THEN now() END,
    greatest(coalesce((p_order->>'driver_wage')::numeric, 0), 0),
    coalesce((p_order->>'driver_wage_manual')::boolean, FALSE),
    coalesce(p_order->>'note', ''),
    v_log,
    p_by,
    v_demo,
    v_quo_id
  ) RETURNING * INTO v_row;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    INSERT INTO ss_order_items (id, order_id, product_id, name, unit, unit_price, quantity, amount, discount_per_unit, sort_order)
    VALUES (
      'itm-' || replace(gen_random_uuid()::text, '-', ''),
      v_id,
      v_item->>'product_id',
      v_item->>'name',
      coalesce(v_item->>'unit', 'คิว'),
      (v_item->>'unit_price')::numeric,
      (v_item->>'quantity')::numeric,
      (v_item->>'amount')::numeric,
      greatest(coalesce((v_item->>'discount_per_unit')::numeric, 0), 0),
      v_idx
    );
    v_idx := v_idx + 1;
  END LOOP;

  IF v_paid THEN
    INSERT INTO ss_payments (order_id, amount, method, created_by)
    VALUES (v_id, v_row.total, CASE WHEN v_row.payment_method IN ('cash', 'transfer', 'cod') THEN v_row.payment_method ELSE 'cash' END, p_by);
  END IF;

  IF v_quo_id IS NOT NULL THEN
    UPDATE ss_quotations SET
      status_log = status_log || ss_log_entry(p_by, 'ordered:' || v_row.order_no)
    WHERE id = v_quo_id;
  END IF;

  RETURN v_row;
END $function$;

-- Update ss_verify_document to also verify quotations.
CREATE OR REPLACE FUNCTION public.ss_verify_document(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v JSONB;
BEGIN
  SELECT jsonb_build_object(
    'kind', 'order',
    'docNo', o.order_no,
    'receiptNo', o.receipt_no,
    'date', o.order_date,
    'customer', left(o.customer_snapshot->>'name', 3) || '***',
    'total', o.total,
    'paymentStatus', o.payment_status,
    'cleared', o.cleared,
    'cancelled', o.cancelled
  ) INTO v FROM ss_orders o WHERE o.verify_token = p_token;
  IF v IS NOT NULL THEN RETURN v; END IF;

  SELECT jsonb_build_object(
    'kind', 'statement',
    'docNo', s.statement_no,
    'date', s.created_at::date,
    'customer', left(s.customer_snapshot->>'name', 3) || '***',
    'total', s.total,
    'paymentStatus', CASE WHEN s.status = 'cleared' THEN 'paid' ELSE 'credit' END,
    'cleared', s.status = 'cleared',
    'cancelled', FALSE
  ) INTO v FROM ss_statements s WHERE s.verify_token = p_token;
  IF v IS NOT NULL THEN RETURN v; END IF;

  SELECT jsonb_build_object(
    'kind', 'quotation',
    'docNo', q.quotation_no,
    'date', q.quotation_date,
    'validUntil', q.valid_until,
    'customer', left(q.customer_snapshot->>'name', 3) || '***',
    'total', q.total,
    'quotationStatus', q.status,
    'paymentStatus', 'unpaid',
    'cleared', q.status = 'ordered',
    'cancelled', q.status = 'cancelled'
  ) INTO v FROM ss_quotations q WHERE q.verify_token = p_token;
  RETURN v;
END $$;

CREATE OR REPLACE FUNCTION public.ss_delete_demo(p_session TEXT)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF coalesce(p_session, '') NOT LIKE 'demo-%' THEN
    RAISE EXCEPTION 'invalid demo session';
  END IF;
  DELETE FROM ss_statements WHERE demo_session = p_session;
  DELETE FROM ss_statement_orders so USING ss_orders o WHERE so.order_id = o.id AND o.demo_session = p_session;
  DELETE FROM ss_orders WHERE demo_session = p_session;
  DELETE FROM ss_quotations WHERE demo_session = p_session;
  DELETE FROM ss_customers c
  WHERE c.demo_session = p_session
    AND NOT EXISTS (SELECT 1 FROM ss_orders o WHERE o.customer_id = c.id)
    AND NOT EXISTS (SELECT 1 FROM ss_statements s WHERE s.customer_id = c.id)
    AND NOT EXISTS (SELECT 1 FROM ss_quotations q WHERE q.customer_id = c.id);
END $$;

CREATE OR REPLACE FUNCTION public.ss_delete_stale_demo()
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE v_session TEXT;
BEGIN
  FOR v_session IN
    SELECT demo_session FROM ss_customers WHERE demo_session IS NOT NULL AND created_at < now() - INTERVAL '1 day'
    UNION
    SELECT demo_session FROM ss_orders WHERE demo_session IS NOT NULL AND created_at < now() - INTERVAL '1 day'
    UNION
    SELECT demo_session FROM ss_statements WHERE demo_session IS NOT NULL AND created_at < now() - INTERVAL '1 day'
    UNION
    SELECT demo_session FROM ss_quotations WHERE demo_session IS NOT NULL AND created_at < now() - INTERVAL '1 day'
  LOOP
    PERFORM ss_delete_demo(v_session);
  END LOOP;
END $$;

GRANT EXECUTE ON FUNCTION
  public.ss_next_doc_no(TEXT),
  public.ss_sync_quotation_status(TEXT),
  public.ss_orders_sync_quotation_trg_fn(),
  public.ss_create_quotation(JSONB, JSONB, TEXT),
  public.ss_update_quotation(TEXT, JSONB, JSONB, TEXT),
  public.ss_set_quotation_status(TEXT, TEXT, TEXT),
  public.ss_delete_quotation(TEXT),
  public.ss_link_order_quotation(TEXT, TEXT, TEXT),
  public.ss_create_order(JSONB, JSONB, TEXT),
  public.ss_verify_document(TEXT),
  public.ss_delete_demo(TEXT),
  public.ss_delete_stale_demo()
TO anon, authenticated;
