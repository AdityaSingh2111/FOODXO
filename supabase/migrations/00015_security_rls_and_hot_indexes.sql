-- 00015_security_rls_and_hot_indexes.sql
-- Tightens KYC RLS, enforces cross-rail UTR uniqueness, hybrid PostGIS/locality checks,
-- defers FY invoice numbers until 'placed', aligns 30m expiry, and adds hot indexes.

-- 1. Defensive schema & sequence alignment
ALTER TABLE public.kitchens ADD COLUMN IF NOT EXISTS cover_image_url TEXT;
ALTER TABLE public.kitchens DROP CONSTRAINT IF EXISTS chk_kitchens_cover_image_url;
ALTER TABLE public.kitchens ADD CONSTRAINT chk_kitchens_cover_image_url CHECK (cover_image_url IS NULL OR (cover_image_url ~* '^https://' AND position('/kyc/' in lower(cover_image_url)) = 0 AND char_length(btrim(cover_image_url)) <= 500));
ALTER TABLE public.orders ALTER COLUMN invoice_number DROP NOT NULL;
CREATE SEQUENCE IF NOT EXISTS public.order_number_seq START 1;

-- 2. Tighten chef_verification_requests RLS to enforce auth.uid() KYC key ownership prefix
DROP POLICY IF EXISTS chef_verification_requests_insert_owner_or_admin ON public.chef_verification_requests;
DROP POLICY IF EXISTS chef_verification_requests_update_owner_or_admin ON public.chef_verification_requests;
CREATE POLICY chef_verification_requests_insert_owner_or_admin ON public.chef_verification_requests FOR INSERT TO authenticated WITH CHECK (
  (auth.uid() = user_id AND status = 'pending' AND kyc_matched IS NULL AND fssai_matched IS NULL AND cover_photo_approved IS NULL AND admin_notes IS NULL AND reviewed_by IS NULL AND reviewed_at IS NULL
    AND (proposed_kyc_doc_key IS NULL OR proposed_kyc_doc_key LIKE ('kyc/' || auth.uid()::text || '/%'))
    AND (proposed_fssai_doc_key IS NULL OR proposed_fssai_doc_key LIKE ('kyc/' || auth.uid()::text || '/%'))
    AND (proposed_kitchen_photo_key IS NULL OR proposed_kitchen_photo_key LIKE ('kyc/' || auth.uid()::text || '/%'))
    AND public.has_active_role('chef'::public.user_role) AND EXISTS (SELECT 1 FROM public.kitchens k WHERE k.id = kitchen_id AND k.owner_profile_id = auth.uid())) OR public.is_admin_aal2());
CREATE POLICY chef_verification_requests_update_owner_or_admin ON public.chef_verification_requests FOR UPDATE TO authenticated
  USING ((status = 'pending' AND auth.uid() = user_id AND public.has_active_role('chef'::public.user_role) AND EXISTS (SELECT 1 FROM public.kitchens k WHERE k.id = kitchen_id AND k.owner_profile_id = auth.uid())) OR public.is_admin_aal2())
  WITH CHECK ((status = 'pending' AND auth.uid() = user_id AND kyc_matched IS NULL AND fssai_matched IS NULL AND cover_photo_approved IS NULL AND admin_notes IS NULL AND reviewed_by IS NULL AND reviewed_at IS NULL
    AND (proposed_kyc_doc_key IS NULL OR proposed_kyc_doc_key LIKE ('kyc/' || auth.uid()::text || '/%'))
    AND (proposed_fssai_doc_key IS NULL OR proposed_fssai_doc_key LIKE ('kyc/' || auth.uid()::text || '/%'))
    AND (proposed_kitchen_photo_key IS NULL OR proposed_kitchen_photo_key LIKE ('kyc/' || auth.uid()::text || '/%'))
    AND public.has_active_role('chef'::public.user_role) AND EXISTS (SELECT 1 FROM public.kitchens k WHERE k.id = kitchen_id AND k.owner_profile_id = auth.uid())) OR public.is_admin_aal2());

-- 3. Internal helpers + deferred FY invoice assignment trigger on 'placed'
CREATE OR REPLACE FUNCTION public._compute_ist_fy() RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ist TIMESTAMP := timezone('Asia/Kolkata', now()); v_start INTEGER;
BEGIN
  v_start := CASE WHEN EXTRACT(MONTH FROM v_ist) >= 4 THEN EXTRACT(YEAR FROM v_ist)::INTEGER ELSE EXTRACT(YEAR FROM v_ist)::INTEGER - 1 END;
  RETURN format('%s-%s', v_start, lpad(((v_start + 1) % 100)::TEXT, 2, '0'));
END; $$;

CREATE OR REPLACE FUNCTION public.assign_order_invoice_on_placed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.status = 'awaiting_payment'::public.order_status AND NEW.status = 'placed'::public.order_status AND NEW.invoice_number IS NULL THEN
    NEW.invoice_number := public.next_invoice_number(public._compute_ist_fy());
  END IF; RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS trg_orders_z_assign_invoice_on_placed ON public.orders;
CREATE TRIGGER trg_orders_z_assign_invoice_on_placed BEFORE UPDATE OF status ON public.orders FOR EACH ROW EXECUTE FUNCTION public.assign_order_invoice_on_placed();

CREATE OR REPLACE FUNCTION public._assert_kitchen_delivery_area(p_kitchen_id uuid, p_address_id uuid) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_k record; v_a record;
BEGIN
  SELECT locality_id, location, delivery_radius_km INTO v_k FROM public.kitchens WHERE id = p_kitchen_id;
  SELECT locality_id, location INTO v_a FROM public.addresses WHERE id = p_address_id;
  IF NOT FOUND OR v_k IS NULL THEN RAISE EXCEPTION 'Kitchen or delivery address unavailable' USING ERRCODE = 'check_violation'; END IF;
  IF v_k.location IS NOT NULL AND v_a.location IS NOT NULL THEN
    IF NOT ST_DWithin(v_k.location, v_a.location, (v_k.delivery_radius_km::double precision) * 1000.0) THEN RAISE EXCEPTION 'Delivery address is outside kitchen delivery radius (% km)', v_k.delivery_radius_km USING ERRCODE = 'check_violation'; END IF;
  ELSIF v_k.locality_id <> v_a.locality_id THEN RAISE EXCEPTION 'Delivery address locality does not match kitchen service locality' USING ERRCODE = 'check_violation'; END IF;
END; $$;

CREATE OR REPLACE FUNCTION public._assert_utr_unique_across_rails(p_utr text, p_exclude_payment_id uuid DEFAULT NULL, p_exclude_sub_id uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_utr text := upper(btrim(COALESCE(p_utr, '')));
BEGIN
  IF EXISTS (SELECT 1 FROM public.payments p WHERE p.submitted_utr IS NOT NULL AND upper(btrim(p.submitted_utr)) = v_utr AND p.status <> 'rejected'::public.manual_upi_status AND (p_exclude_payment_id IS NULL OR p.id <> p_exclude_payment_id))
    OR EXISTS (SELECT 1 FROM public.tiffin_subscriptions ts WHERE ts.upi_utr IS NOT NULL AND upper(btrim(ts.upi_utr)) = v_utr AND ts.status <> 'awaiting_payment' AND (p_exclude_sub_id IS NULL OR ts.id <> p_exclude_sub_id)) THEN
    RAISE EXCEPTION 'UTR % has already been submitted on another active payment or subscription', v_utr USING ERRCODE = 'unique_violation';
  END IF;
END; $$;

CREATE OR REPLACE FUNCTION public._release_order_inventory(p_order_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_msi record; v_committed boolean;
BEGIN
  FOR v_msi IN SELECT msi.id, msi.reserved_portions, msi.sold_portions, oi.quantity FROM (SELECT menu_schedule_item_id, SUM(quantity)::INTEGER AS quantity FROM public.order_items WHERE order_id = p_order_id GROUP BY menu_schedule_item_id) oi JOIN public.menu_schedule_items msi ON msi.id = oi.menu_schedule_item_id ORDER BY msi.id ASC FOR UPDATE OF msi LOOP
    IF NOT EXISTS (SELECT 1 FROM public.inventory_movements im WHERE im.order_id = p_order_id AND im.menu_schedule_item_id = v_msi.id AND im.movement_type = 'release') THEN
      SELECT EXISTS (SELECT 1 FROM public.inventory_movements im WHERE im.order_id = p_order_id AND im.menu_schedule_item_id = v_msi.id AND im.movement_type = 'commit') INTO v_committed;
      IF v_committed THEN
        IF v_msi.sold_portions < v_msi.quantity THEN RAISE EXCEPTION 'Committed stock underflow for item %', v_msi.id USING ERRCODE = 'check_violation'; END IF;
        UPDATE public.menu_schedule_items SET sold_portions = sold_portions - v_msi.quantity WHERE id = v_msi.id;
      ELSE
        IF v_msi.reserved_portions < v_msi.quantity THEN RAISE EXCEPTION 'Reserved stock underflow for item %', v_msi.id USING ERRCODE = 'check_violation'; END IF;
        UPDATE public.menu_schedule_items SET reserved_portions = reserved_portions - v_msi.quantity WHERE id = v_msi.id;
      END IF;
      INSERT INTO public.inventory_movements (menu_schedule_item_id, order_id, movement_type, quantity_delta, reference_key) VALUES (v_msi.id, p_order_id, 'release', -v_msi.quantity, format('release:%s:%s', p_order_id, v_msi.id));
    END IF;
  END LOOP;
END; $$;

-- 4. Update Order & Subscription Creation (Hybrid Geo + Deferred Invoice)
CREATE OR REPLACE FUNCTION public.rpc_reserve_and_create_order(p_kitchen_id UUID, p_schedule_id UUID, p_address_id UUID, p_items JSONB, p_idempotency_key TEXT) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_cid UUID; v_idem TEXT := btrim(COALESCE(p_idempotency_key, '')); v_ex_ord public.orders%ROWTYPE; v_ex_pay public.payments%ROWTYPE; v_addr RECORD; v_k RECORD; v_sch RECORD; v_ord_num TEXT;
  v_oid UUID := gen_random_uuid(); v_pid UUID := gen_random_uuid(); v_min BIGINT; v_dfee BIGINT; v_fthresh BIGINT; v_ftax BIGINT; v_dtax BIGINT; v_exp_m BIGINT;
  v_sub BIGINT := 0; v_pkg BIGINT := 0; v_deliv BIGINT := 0; v_ftax_p BIGINT := 0; v_dtax_p BIGINT := 0; v_gtot BIGINT := 0; v_pfee BIGINT := 0; v_knet BIGINT := 0; v_exp_at TIMESTAMPTZ; v_req RECORD; v_msi RECORD; v_cnt INTEGER := 0;
BEGIN
  IF NOT public.is_active_user() THEN RAISE EXCEPTION 'Authenticated active user required to place an order' USING ERRCODE = 'insufficient_privilege'; END IF;
  v_cid := auth.uid();
  IF char_length(v_idem) < 8 OR char_length(v_idem) > 128 THEN RAISE EXCEPTION 'idempotency_key must be between 8 and 128 characters' USING ERRCODE = 'check_violation'; END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN RAISE EXCEPTION 'Order must contain a non-empty items array' USING ERRCODE = 'check_violation'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('order_idem:' || v_cid::TEXT || ':' || v_idem));
  SELECT * INTO v_ex_ord FROM public.orders WHERE idempotency_key = v_idem;
  IF FOUND THEN
    IF v_ex_ord.customer_id <> v_cid THEN RAISE EXCEPTION 'Idempotency key belongs to another account' USING ERRCODE = 'insufficient_privilege'; END IF;
    SELECT * INTO v_ex_pay FROM public.payments WHERE order_id = v_ex_ord.id ORDER BY created_at DESC LIMIT 1;
    RETURN jsonb_build_object('order_id', v_ex_ord.id, 'order_number', v_ex_ord.order_number, 'invoice_number', v_ex_ord.invoice_number, 'status', v_ex_ord.status, 'payment_id', v_ex_pay.id, 'payment_status', v_ex_pay.status,
      'subtotal_paise', v_ex_ord.subtotal_paise, 'packaging_fee_paise', v_ex_ord.packaging_fee_paise, 'delivery_fee_paise', v_ex_ord.delivery_fee_paise, 'discount_paise', v_ex_ord.discount_paise,
      'food_tax_paise', v_ex_ord.food_tax_paise, 'delivery_tax_paise', v_ex_ord.delivery_tax_paise, 'grand_total_paise', v_ex_ord.grand_total_paise, 'platform_fee_paise', v_ex_ord.platform_fee_paise, 'kitchen_net_paise', v_ex_ord.kitchen_net_paise, 'expires_at', v_ex_pay.expires_at, 'idempotent_replay', true);
  END IF;
  SELECT a.*, l.is_active AS loc_active, l.name AS loc_name, l.city AS loc_city INTO v_addr FROM public.addresses a JOIN public.localities l ON l.id = a.locality_id WHERE a.id = p_address_id AND a.profile_id = v_cid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Delivery address not found for caller' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF NOT v_addr.loc_active THEN RAISE EXCEPTION 'Delivery locality is not currently active' USING ERRCODE = 'check_violation'; END IF;
  SELECT k.* INTO v_k FROM public.kitchens k JOIN public.localities l ON l.id = k.locality_id WHERE k.id = p_kitchen_id AND k.status = 'approved' AND k.is_accepting_orders = true AND l.is_active = true;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kitchen is not active or not accepting orders' USING ERRCODE = 'check_violation'; END IF;
  PERFORM public._assert_kitchen_delivery_area(p_kitchen_id, p_address_id);
  SELECT * INTO v_sch FROM public.menu_schedules WHERE id = p_schedule_id AND kitchen_id = p_kitchen_id AND status = 'published';
  IF NOT FOUND THEN RAISE EXCEPTION 'Menu schedule is unavailable or not published' USING ERRCODE = 'check_violation'; END IF;
  IF now() >= v_sch.order_cutoff_at THEN RAISE EXCEPTION 'Order cutoff time has passed for this meal schedule' USING ERRCODE = 'check_violation'; END IF;
  IF EXISTS (SELECT 1 FROM (SELECT (e->>'menu_schedule_item_id')::UUID FROM jsonb_array_elements(p_items) e GROUP BY 1 HAVING COUNT(*) > 1) d) THEN RAISE EXCEPTION 'Duplicate menu_schedule_item_id entries are not permitted in order items' USING ERRCODE = 'check_violation'; END IF;
  CREATE TEMP TABLE IF NOT EXISTS _rpc_checkout_lines (menu_schedule_item_id UUID, menu_item_id UUID, item_name TEXT, quantity INTEGER, unit_price_paise BIGINT, packaging_fee_paise BIGINT, line_total_paise BIGINT) ON COMMIT DROP;
  TRUNCATE TABLE _rpc_checkout_lines; PERFORM set_config('app.inventory_rpc', 'true', true);
  FOR v_req IN SELECT (e->>'menu_schedule_item_id')::UUID AS msi_id, (e->>'quantity')::INTEGER AS qty FROM jsonb_array_elements(p_items) e ORDER BY 1 ASC LOOP
    IF v_req.msi_id IS NULL OR v_req.qty IS NULL OR v_req.qty <= 0 THEN RAISE EXCEPTION 'Each order item requires valid id and positive quantity' USING ERRCODE = 'check_violation'; END IF;
    SELECT msi.id, msi.menu_item_id, msi.reserved_portions, msi.sold_portions, msi.total_portions, msi.max_per_order, msi.override_price_paise, mi.name, mi.is_active, mi.kitchen_id, mi.base_price_paise, mi.packaging_fee_paise INTO v_msi FROM public.menu_schedule_items msi JOIN public.menu_items mi ON mi.id = msi.menu_item_id WHERE msi.id = v_req.msi_id AND msi.schedule_id = p_schedule_id FOR UPDATE OF msi;
    IF NOT FOUND OR NOT v_msi.is_active OR v_msi.kitchen_id <> p_kitchen_id THEN RAISE EXCEPTION 'Menu item unavailable for schedule' USING ERRCODE = 'check_violation'; END IF;
    IF v_req.qty > v_msi.max_per_order THEN RAISE EXCEPTION 'Requested quantity exceeds max_per_order (%)', v_msi.max_per_order USING ERRCODE = 'check_violation'; END IF;
    IF v_msi.reserved_portions + v_msi.sold_portions + v_req.qty > v_msi.total_portions THEN RAISE EXCEPTION 'Insufficient stock for item %', v_msi.name USING ERRCODE = 'check_violation'; END IF;
    UPDATE public.menu_schedule_items SET reserved_portions = reserved_portions + v_req.qty WHERE id = v_msi.id;
    INSERT INTO _rpc_checkout_lines VALUES (v_msi.id, v_msi.menu_item_id, v_msi.name, v_req.qty, COALESCE(v_msi.override_price_paise, v_msi.base_price_paise)::BIGINT, v_msi.packaging_fee_paise::BIGINT, (COALESCE(v_msi.override_price_paise, v_msi.base_price_paise)::BIGINT + v_msi.packaging_fee_paise::BIGINT) * v_req.qty);
    v_sub := v_sub + (COALESCE(v_msi.override_price_paise, v_msi.base_price_paise)::BIGINT * v_req.qty); v_pkg := v_pkg + (v_msi.packaging_fee_paise::BIGINT * v_req.qty); v_cnt := v_cnt + 1;
  END LOOP;
  IF v_cnt = 0 THEN RAISE EXCEPTION 'Order must contain at least one valid line item' USING ERRCODE = 'check_violation'; END IF;
  v_min := public._get_runtime_config_int('minOrderPaise', 15000); v_dfee := public._get_runtime_config_int('deliveryFeePaise', 3000); v_fthresh := public._get_runtime_config_int('freeDeliveryThresholdPaise', 49900); v_ftax := public._get_runtime_config_int('foodTaxBps', 0); v_dtax := public._get_runtime_config_int('deliveryTaxBps', 0); v_exp_m := GREATEST(1, public._get_runtime_config_int('paymentUpiExpiryMinutes', 30));
  IF v_sub < v_min THEN RAISE EXCEPTION 'Order subtotal is below minimum order (% paise)', v_min USING ERRCODE = 'check_violation'; END IF;
  v_deliv := CASE WHEN v_fthresh > 0 AND v_sub >= v_fthresh THEN 0 ELSE v_dfee END;
  v_ftax_p := ROUND((v_sub::NUMERIC * v_ftax) / 10000.0)::BIGINT; v_dtax_p := ROUND((v_deliv::NUMERIC * v_dtax) / 10000.0)::BIGINT;
  v_pfee := ROUND((v_sub::NUMERIC * v_k.commission_bps::BIGINT) / 10000.0)::BIGINT; v_knet := v_sub - v_pfee; v_gtot := v_sub + v_pkg + v_deliv + v_ftax_p + v_dtax_p;
  v_ord_num := 'ORD-' || to_char(timezone('Asia/Kolkata', now()), 'YYYYMMDD') || '-' || lpad(nextval('public.order_number_seq')::text, 5, '0');
  v_exp_at := now() + make_interval(mins => v_exp_m::INTEGER);
  INSERT INTO public.orders (id, order_number, invoice_number, customer_id, kitchen_id, locality_id, schedule_id, delivery_address_snapshot, status, subtotal_paise, packaging_fee_paise, delivery_fee_paise, discount_paise, food_tax_paise, delivery_tax_paise, grand_total_paise, platform_fee_paise, kitchen_net_paise, idempotency_key)
  VALUES (v_oid, v_ord_num, NULL, v_cid, p_kitchen_id, v_addr.locality_id, p_schedule_id, jsonb_build_object('address_id', v_addr.id, 'label', v_addr.label, 'recipient_name', v_addr.recipient_name, 'recipient_phone', v_addr.recipient_phone, 'line1', v_addr.line1, 'line2', v_addr.line2, 'landmark', v_addr.landmark, 'pincode', v_addr.pincode, 'locality_name', v_addr.loc_name, 'city', v_addr.loc_city),
    'awaiting_payment'::public.order_status, v_sub, v_pkg, v_deliv, 0, v_ftax_p, v_dtax_p, v_gtot, v_pfee, v_knet, v_idem);
  INSERT INTO public.order_items (order_id, menu_schedule_item_id, menu_item_id, item_name_snapshot, quantity, unit_price_paise, packaging_fee_paise, line_total_paise) SELECT v_oid, menu_schedule_item_id, menu_item_id, item_name, quantity, unit_price_paise, packaging_fee_paise, line_total_paise FROM _rpc_checkout_lines ORDER BY menu_schedule_item_id ASC;
  INSERT INTO public.inventory_movements (menu_schedule_item_id, order_id, movement_type, quantity_delta, reference_key) SELECT menu_schedule_item_id, v_oid, 'reserve', quantity, format('reserve:%s:%s', v_oid, menu_schedule_item_id) FROM _rpc_checkout_lines ORDER BY menu_schedule_item_id ASC;
  INSERT INTO public.payments (id, order_id, method_type, status, amount_paise, expires_at) VALUES (v_pid, v_oid, 'manual_upi'::public.payment_method_type, 'initiated'::public.manual_upi_status, v_gtot, v_exp_at);
  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata) VALUES (v_cid, 'customer', 'order.reserved_and_created', 'orders', v_oid::TEXT, jsonb_build_object('order_number', v_ord_num, 'invoice_number', NULL, 'payment_id', v_pid, 'grand_total_paise', v_gtot, 'kitchen_id', p_kitchen_id));
  RETURN jsonb_build_object('order_id', v_oid, 'order_number', v_ord_num, 'invoice_number', NULL, 'status', 'awaiting_payment', 'payment_id', v_pid, 'payment_status', 'initiated', 'subtotal_paise', v_sub, 'packaging_fee_paise', v_pkg, 'delivery_fee_paise', v_deliv, 'discount_paise', 0, 'food_tax_paise', v_ftax_p, 'delivery_tax_paise', v_dtax_p, 'grand_total_paise', v_gtot, 'platform_fee_paise', v_pfee, 'kitchen_net_paise', v_knet, 'expires_at', v_exp_at, 'idempotent_replay', false);
END; $$;

CREATE OR REPLACE FUNCTION public.create_tiffin_subscription(p_plan_id uuid, p_address_id uuid, p_start_date date, p_idempotency_key text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_uid uuid := auth.uid(); v_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date; v_idem text := NULLIF(btrim(COALESCE(p_idempotency_key, '')), ''); v_ex public.tiffin_subscriptions%ROWTYPE; v_plan record; v_aid uuid; v_sid uuid; v_snum text; v_vu date; v_dt date; v_i integer;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_user() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF v_idem IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('sub_idem:' || v_idem)); SELECT * INTO v_ex FROM public.tiffin_subscriptions WHERE idempotency_key = v_idem;
    IF FOUND THEN IF v_ex.customer_id <> v_uid THEN RAISE EXCEPTION 'Idempotency key belongs to another account' USING ERRCODE = 'insufficient_privilege'; END IF;
      RETURN jsonb_build_object('subscription_id', v_ex.id, 'subscription_number', v_ex.subscription_number, 'status', v_ex.status, 'total_paise', v_ex.total_paise, 'max_skips', v_ex.max_skips, 'valid_until', v_ex.valid_until);
    END IF;
  END IF;
  IF p_start_date IS NULL OR p_start_date < v_today OR p_start_date > (v_today + 60) THEN RAISE EXCEPTION 'Start date must be between today and 60 days ahead' USING ERRCODE = 'check_violation'; END IF;
  SELECT tp.id, tp.kitchen_id, tp.meal_slot, tp.meal_credits, tp.price_paise, tp.cutoff_time_ist, tp.service_days, tp.max_skips INTO v_plan FROM public.tiffin_plans tp JOIN public.kitchens k ON k.id = tp.kitchen_id JOIN public.localities l ON l.id = k.locality_id WHERE tp.id = p_plan_id AND tp.is_active = true AND k.status = 'approved' AND l.is_active = true;
  IF NOT FOUND THEN RAISE EXCEPTION 'Active tiffin plan not found' USING ERRCODE = 'check_violation'; END IF;
  SELECT id INTO v_aid FROM public.addresses WHERE id = p_address_id AND profile_id = v_uid; IF NOT FOUND THEN RAISE EXCEPTION 'Customer address not found' USING ERRCODE = 'insufficient_privilege'; END IF;
  PERFORM public._assert_kitchen_delivery_area(v_plan.kitchen_id, v_aid);
  v_vu := p_start_date + (v_plan.meal_credits + v_plan.max_skips + 4); v_snum := 'SUB-' || to_char((now() AT TIME ZONE 'Asia/Kolkata'), 'YYYYMMDD') || '-' || lpad(nextval('public.tiffin_subscription_seq')::text, 4, '0');
  INSERT INTO public.tiffin_subscriptions (subscription_number, customer_id, kitchen_id, plan_id, address_id, status, total_paise, total_credits, remaining_credits, start_date, skips_used, max_skips, valid_until, idempotency_key) VALUES (v_snum, v_uid, v_plan.kitchen_id, v_plan.id, v_aid, 'awaiting_payment', v_plan.price_paise, v_plan.meal_credits, v_plan.meal_credits, p_start_date, 0, v_plan.max_skips, v_vu, v_idem) RETURNING id INTO v_sid;
  v_dt := p_start_date;
  FOR v_i IN 1..v_plan.meal_credits LOOP
    IF v_plan.service_days = 'weekdays_6d' THEN WHILE EXTRACT(ISODOW FROM v_dt) = 7 LOOP v_dt := v_dt + 1; END LOOP; END IF;
    INSERT INTO public.subscription_meal_days (subscription_id, service_date, meal_slot, status, cutoff_at) VALUES (v_sid, v_dt, v_plan.meal_slot, 'scheduled', public.compute_tiffin_meal_cutoff(v_dt, v_plan.meal_slot, v_plan.cutoff_time_ist)); v_dt := v_dt + 1;
  END LOOP;
  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata) VALUES (v_uid, 'customer', 'subscription.created', 'tiffin_subscriptions', v_sid::text, jsonb_build_object('plan_id', v_plan.id, 'total_paise', v_plan.price_paise, 'service_days', v_plan.service_days, 'valid_until', v_vu));
  RETURN jsonb_build_object('subscription_id', v_sid, 'subscription_number', v_snum, 'status', 'awaiting_payment', 'total_paise', v_plan.price_paise, 'max_skips', v_plan.max_skips, 'valid_until', v_vu);
END; $$;

-- 5. Cross-Rail UTR Replay Guard & 30-Minute Order Expiry Fix
CREATE OR REPLACE FUNCTION public.rpc_submit_manual_upi_utr(p_payment_id UUID, p_utr TEXT, p_idempotency_key TEXT DEFAULT NULL) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid UUID; v_utr TEXT := btrim(COALESCE(p_utr, '')); v_idem TEXT := NULLIF(btrim(COALESCE(p_idempotency_key, '')), ''); v_pay public.payments%ROWTYPE; v_ord public.orders%ROWTYPE;
BEGIN
  IF NOT public.is_active_user() THEN RAISE EXCEPTION 'Authenticated active user required to submit UTR' USING ERRCODE = 'insufficient_privilege'; END IF;
  v_uid := auth.uid(); IF v_utr !~ '^\d{12}$' THEN RAISE EXCEPTION 'UTR must be an exact 12-digit numeric reference' USING ERRCODE = 'check_violation'; END IF;
  IF v_idem IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('pay_idem:' || v_idem)); SELECT * INTO v_pay FROM public.payments WHERE idempotency_key = v_idem;
    IF FOUND THEN SELECT * INTO v_ord FROM public.orders WHERE id = v_pay.order_id;
      IF v_ord.customer_id <> v_uid THEN RAISE EXCEPTION 'Idempotency key belongs to another account' USING ERRCODE = 'insufficient_privilege'; END IF;
      RETURN jsonb_build_object('payment_id', v_pay.id, 'order_id', v_ord.id, 'payment_status', v_pay.status, 'order_status', v_ord.status, 'submitted_utr', v_pay.submitted_utr, 'utr_submitted_at', v_pay.utr_submitted_at);
    END IF;
  END IF;
  SELECT * INTO v_pay FROM public.payments WHERE id = p_payment_id FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Payment % not found', p_payment_id USING ERRCODE = 'check_violation'; END IF;
  SELECT * INTO v_ord FROM public.orders WHERE id = v_pay.order_id FOR UPDATE;
  IF v_ord.customer_id <> v_uid THEN RAISE EXCEPTION 'Caller does not own order for payment %', p_payment_id USING ERRCODE = 'insufficient_privilege'; END IF;
  IF v_ord.status <> 'awaiting_payment'::public.order_status OR v_pay.method_type <> 'manual_upi'::public.payment_method_type THEN RAISE EXCEPTION 'Invalid order/payment state for UTR' USING ERRCODE = 'check_violation'; END IF;
  IF v_pay.expires_at IS NOT NULL AND now() > v_pay.expires_at THEN RAISE EXCEPTION 'Payment initiation window has expired' USING ERRCODE = 'check_violation'; END IF;
  IF NOT (v_pay.status = 'initiated'::public.manual_upi_status OR (v_pay.status = 'rejected'::public.manual_upi_status AND public._get_runtime_config_bool('ops.allow_rejected_utr_resubmission', false))) THEN RAISE EXCEPTION 'Cannot submit UTR when payment status is %', v_pay.status USING ERRCODE = 'check_violation'; END IF;
  PERFORM public._assert_utr_unique_across_rails(v_utr, v_pay.id, NULL);
  UPDATE public.payments SET submitted_utr = v_utr, utr_submitted_at = now(), status = 'submitted'::public.manual_upi_status, idempotency_key = COALESCE(v_idem, idempotency_key) WHERE id = v_pay.id RETURNING * INTO v_pay;
  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata) VALUES (v_uid, 'customer', 'manual_upi.utr_submitted', 'payments', v_pay.id::TEXT, jsonb_build_object('order_id', v_ord.id, 'utr_last4', right(v_utr, 4), 'status', v_pay.status));
  INSERT INTO public.notification_outbox (channel, recipient, template_key, payload, idempotency_key) VALUES ('telegram', 'admin_ops', 'admin_manual_upi_verification_needed', jsonb_build_object('order_id', v_ord.id, 'order_number', v_ord.order_number, 'payment_id', v_pay.id, 'amount_paise', v_pay.amount_paise), format('utr-submit:%s:%s', v_pay.id, v_utr)) ON CONFLICT (idempotency_key) DO NOTHING;
  RETURN jsonb_build_object('payment_id', v_pay.id, 'order_id', v_ord.id, 'payment_status', v_pay.status, 'order_status', v_ord.status, 'submitted_utr', v_pay.submitted_utr, 'utr_submitted_at', v_pay.utr_submitted_at);
END; $$;

CREATE OR REPLACE FUNCTION public.submit_subscription_utr(p_subscription_id uuid, p_utr text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_sub record; v_utr text := btrim(COALESCE(p_utr, ''));
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_user() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege'; END IF;
  SELECT * INTO v_sub FROM public.tiffin_subscriptions WHERE id = p_subscription_id FOR UPDATE;
  IF NOT FOUND OR v_sub.customer_id <> v_uid THEN RAISE EXCEPTION 'Subscription not found for caller' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF v_sub.status <> 'awaiting_payment' THEN RAISE EXCEPTION 'UTR submission only allowed when awaiting payment' USING ERRCODE = 'check_violation'; END IF;
  IF v_utr !~ '^\d{12}$' THEN RAISE EXCEPTION 'UTR must be a 12-digit numeric reference' USING ERRCODE = 'check_violation'; END IF;
  PERFORM public._assert_utr_unique_across_rails(v_utr, NULL, v_sub.id);
  UPDATE public.tiffin_subscriptions SET status = 'payment_submitted', upi_utr = v_utr, payment_submitted_at = now(), admin_note = NULL WHERE id = v_sub.id;
  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata) VALUES (v_uid, 'customer', 'subscription.utr_submitted', 'tiffin_subscriptions', v_sub.id::text, jsonb_build_object('upi_utr', v_utr));
  RETURN jsonb_build_object('subscription_id', v_sub.id, 'subscription_number', v_sub.subscription_number, 'status', 'payment_submitted', 'upi_utr', v_utr);
END; $$;

CREATE OR REPLACE FUNCTION public.rpc_expire_unpaid_orders(p_batch_limit INTEGER DEFAULT 50) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_limit INTEGER := LEAST(GREATEST(COALESCE(p_batch_limit, 50), 1), 500); v_exp INTEGER := GREATEST(1, public._get_runtime_config_int('paymentUpiExpiryMinutes', 30))::INTEGER; v_cutoff TIMESTAMPTZ := now() - make_interval(mins => v_exp); v_ord public.orders%ROWTYPE; v_ids UUID[] := ARRAY[]::UUID[];
BEGIN
  FOR v_ord IN SELECT o.* FROM public.orders o WHERE o.status = 'awaiting_payment'::public.order_status
    AND NOT EXISTS (SELECT 1 FROM public.payments pa WHERE pa.order_id = o.id AND pa.status IN ('submitted'::public.manual_upi_status, 'under_review'::public.manual_upi_status, 'verified'::public.manual_upi_status))
    AND EXISTS (SELECT 1 FROM public.payments pe WHERE pe.order_id = o.id AND pe.status IN ('initiated'::public.manual_upi_status, 'rejected'::public.manual_upi_status) AND ((pe.expires_at IS NOT NULL AND pe.expires_at <= now()) OR (pe.expires_at IS NULL AND o.created_at <= v_cutoff)))
    ORDER BY o.created_at ASC LIMIT v_limit FOR UPDATE OF o SKIP LOCKED LOOP
    PERFORM set_config('app.actor_role', 'system', true); PERFORM set_config('app.actor_id', '', true); PERFORM set_config('app.transition_reason', 'Unpaid UPI payment window expired automatically', true); PERFORM set_config('app.inventory_rpc', 'true', true);
    UPDATE public.orders SET status = 'expired'::public.order_status WHERE id = v_ord.id;
    UPDATE public.payments SET status = 'expired'::public.manual_upi_status WHERE order_id = v_ord.id AND status IN ('initiated'::public.manual_upi_status, 'rejected'::public.manual_upi_status);
    PERFORM public._release_order_inventory(v_ord.id);
    INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata) VALUES (NULL, 'system', 'order.auto_expired', 'orders', v_ord.id::TEXT, jsonb_build_object('order_number', v_ord.order_number, 'expiry_minutes', v_exp));
    INSERT INTO public.notification_outbox (channel, recipient, template_key, payload, idempotency_key) VALUES ('email', v_ord.customer_id::TEXT, 'order_expired', jsonb_build_object('order_id', v_ord.id, 'order_number', v_ord.order_number, 'expiry_minutes', v_exp), format('notify-order-expired:%s', v_ord.id)) ON CONFLICT (idempotency_key) DO NOTHING;
    v_ids := array_append(v_ids, v_ord.id);
  END LOOP;
  PERFORM set_config('app.actor_role', '', true); PERFORM set_config('app.actor_id', '', true); PERFORM set_config('app.transition_reason', '', true); PERFORM set_config('app.inventory_rpc', '', true);
  RETURN jsonb_build_object('expired_count', COALESCE(array_length(v_ids, 1), 0), 'expired_order_ids', COALESCE(to_jsonb(v_ids), '[]'::jsonb));
END; $$;

-- 6. Hot Composite & Partial Indexes + Strict Permissions
CREATE INDEX IF NOT EXISTS idx_orders_awaiting_payment_created ON public.orders (status, created_at) WHERE status = 'awaiting_payment';
CREATE INDEX IF NOT EXISTS idx_orders_customer_status_created ON public.orders (customer_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_subscription_meal_days_date_status ON public.subscription_meal_days (service_date, status);
CREATE INDEX IF NOT EXISTS idx_menu_schedules_published_date ON public.menu_schedules (service_date) WHERE status = 'published';
CREATE INDEX IF NOT EXISTS idx_webhook_events_provider_event_id ON public.webhook_events (provider, event_id);
REVOKE ALL ON FUNCTION public._compute_ist_fy() FROM PUBLIC, anon, authenticated; REVOKE ALL ON FUNCTION public.assign_order_invoice_on_placed() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._assert_kitchen_delivery_area(uuid, uuid) FROM PUBLIC, anon, authenticated; REVOKE ALL ON FUNCTION public._assert_utr_unique_across_rails(text, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._release_order_inventory(uuid) FROM PUBLIC, anon, authenticated; REVOKE ALL ON FUNCTION public.rpc_expire_unpaid_orders(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_expire_unpaid_orders(INTEGER) TO service_role;
REVOKE ALL ON FUNCTION public.rpc_reserve_and_create_order(UUID, UUID, UUID, JSONB, TEXT) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.rpc_reserve_and_create_order(UUID, UUID, UUID, JSONB, TEXT) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.rpc_submit_manual_upi_utr(UUID, TEXT, TEXT) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.rpc_submit_manual_upi_utr(UUID, TEXT, TEXT) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.create_tiffin_subscription(uuid, uuid, date, text) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.create_tiffin_subscription(uuid, uuid, date, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.submit_subscription_utr(uuid, text) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.submit_subscription_utr(uuid, text) TO authenticated, service_role;
