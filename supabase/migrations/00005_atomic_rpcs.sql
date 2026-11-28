-- 00005_atomic_rpcs.sql
-- Implements atomic, concurrency-safe SECURITY DEFINER RPCs for order checkout & stock reservation,
-- customer manual UPI UTR submission, aal2 admin UTR verification with balanced PLATFORM_BANK
-- ledger posting, order state transitions with idempotent stock release, and manual 4-state refunds.

-- =============================================================================
-- Fix check_ledger_journal_balanced(): replace single-expression CASE with IF/ELSE
-- so PL/pgSQL never binds NEW.journal_id against ledger_journals records (42703).
-- =============================================================================

CREATE OR REPLACE FUNCTION public.check_ledger_journal_balanced()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_journal_id UUID;
  v_entry_count BIGINT;
  v_debit_sum BIGINT;
  v_credit_sum BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'ledger_journals' THEN
    v_journal_id := NEW.id;
  ELSE
    v_journal_id := NEW.journal_id;
  END IF;

  SELECT
    COUNT(*),
    COALESCE(SUM(CASE WHEN direction = 'debit' THEN amount_paise ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN direction = 'credit' THEN amount_paise ELSE 0 END), 0)
  INTO v_entry_count, v_debit_sum, v_credit_sum
  FROM public.ledger_entries
  WHERE journal_id = v_journal_id;

  IF v_entry_count < 2 THEN
    RAISE EXCEPTION 'Ledger journal % must contain at least 2 entries (found %)',
      v_journal_id, v_entry_count
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_debit_sum <= 0 OR v_debit_sum <> v_credit_sum THEN
    RAISE EXCEPTION 'Ledger journal % is unbalanced: debits (%) <> credits (%)',
      v_journal_id, v_debit_sum, v_credit_sum
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NULL;
END;
$$;

-- =============================================================================
-- Internal Runtime Config Scalar Helper
-- =============================================================================

CREATE OR REPLACE FUNCTION public._get_runtime_config_int(p_key TEXT, p_default BIGINT)
RETURNS BIGINT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_raw TEXT;
BEGIN
  SELECT value #>> '{}' INTO v_raw
  FROM public.runtime_configs
  WHERE key = p_key;

  IF v_raw IS NULL OR btrim(v_raw) = '' THEN
    RETURN p_default;
  END IF;

  RETURN btrim(v_raw)::BIGINT;
EXCEPTION
  WHEN OTHERS THEN
    RETURN p_default;
END;
$$;

CREATE OR REPLACE FUNCTION public._get_runtime_config_bool(p_key TEXT, p_default BOOLEAN)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_raw TEXT;
BEGIN
  SELECT value #>> '{}' INTO v_raw
  FROM public.runtime_configs
  WHERE key = p_key;

  IF v_raw IS NULL OR btrim(v_raw) = '' THEN
    RETURN p_default;
  END IF;

  RETURN btrim(v_raw)::BOOLEAN;
EXCEPTION
  WHEN OTHERS THEN
    RETURN p_default;
END;
$$;

REVOKE ALL ON FUNCTION public._get_runtime_config_int(TEXT, BIGINT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._get_runtime_config_bool(TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;

-- =============================================================================
-- 1. Customer Checkout: Atomic Inventory Reservation & Order Creation
-- =============================================================================

CREATE OR REPLACE FUNCTION public.rpc_reserve_and_create_order(
  p_kitchen_id UUID,
  p_schedule_id UUID,
  p_address_id UUID,
  p_items JSONB,
  p_idempotency_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_customer_id UUID;
  v_idem_key TEXT;
  v_existing_order public.orders%ROWTYPE;
  v_existing_payment public.payments%ROWTYPE;
  v_address RECORD;
  v_kitchen RECORD;
  v_schedule RECORD;
  v_ist_now TIMESTAMP;
  v_fy_start INTEGER;
  v_fy TEXT;
  v_invoice_number TEXT;
  v_order_number TEXT;
  v_order_id UUID := gen_random_uuid();
  v_payment_id UUID := gen_random_uuid();
  v_min_order_paise BIGINT;
  v_cfg_delivery_fee BIGINT;
  v_free_delivery_threshold BIGINT;
  v_food_tax_bps BIGINT;
  v_delivery_tax_bps BIGINT;
  v_payment_expiry_mins BIGINT;
  v_subtotal_paise BIGINT := 0;
  v_packaging_fee_paise BIGINT := 0;
  v_delivery_fee_paise BIGINT := 0;
  v_discount_paise BIGINT := 0;
  v_food_tax_paise BIGINT := 0;
  v_delivery_tax_paise BIGINT := 0;
  v_grand_total_paise BIGINT := 0;
  v_platform_fee_paise BIGINT := 0;
  v_kitchen_net_paise BIGINT := 0;
  v_commission_bps BIGINT;
  v_expires_at TIMESTAMPTZ;
  v_item_req RECORD;
  v_locked_item RECORD;
  v_unit_price BIGINT;
  v_line_pkg BIGINT;
  v_item_count INTEGER := 0;
BEGIN
  IF NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Authenticated active user required to place an order'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_customer_id := auth.uid();
  v_idem_key := btrim(COALESCE(p_idempotency_key, ''));
  IF char_length(v_idem_key) < 8 OR char_length(v_idem_key) > 128 THEN
    RAISE EXCEPTION 'idempotency_key must be between 8 and 128 characters'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Order must contain a non-empty items array'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Serialize concurrent idempotency replays for the same customer and key.
  PERFORM pg_advisory_xact_lock(hashtext('order_idem:' || v_customer_id::TEXT || ':' || v_idem_key));

  SELECT * INTO v_existing_order
  FROM public.orders
  WHERE idempotency_key = v_idem_key;

  IF FOUND THEN
    IF v_existing_order.customer_id <> v_customer_id THEN
      RAISE EXCEPTION 'Idempotency key belongs to another account'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    SELECT * INTO v_existing_payment
    FROM public.payments
    WHERE order_id = v_existing_order.id
    ORDER BY created_at DESC
    LIMIT 1;

    RETURN jsonb_build_object(
      'order_id', v_existing_order.id,
      'order_number', v_existing_order.order_number,
      'invoice_number', v_existing_order.invoice_number,
      'status', v_existing_order.status,
      'payment_id', v_existing_payment.id,
      'payment_status', v_existing_payment.status,
      'subtotal_paise', v_existing_order.subtotal_paise,
      'packaging_fee_paise', v_existing_order.packaging_fee_paise,
      'delivery_fee_paise', v_existing_order.delivery_fee_paise,
      'discount_paise', v_existing_order.discount_paise,
      'food_tax_paise', v_existing_order.food_tax_paise,
      'delivery_tax_paise', v_existing_order.delivery_tax_paise,
      'grand_total_paise', v_existing_order.grand_total_paise,
      'platform_fee_paise', v_existing_order.platform_fee_paise,
      'kitchen_net_paise', v_existing_order.kitchen_net_paise,
      'expires_at', v_existing_payment.expires_at,
      'idempotent_replay', true
    );
  END IF;

  -- Verify address ownership and active service locality.
  SELECT a.*, l.is_active AS locality_is_active, l.name AS locality_name, l.city AS locality_city
  INTO v_address
  FROM public.addresses a
  JOIN public.localities l ON l.id = a.locality_id
  WHERE a.id = p_address_id
    AND a.profile_id = v_customer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Delivery address not found for caller'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NOT v_address.locality_is_active THEN
    RAISE EXCEPTION 'Delivery locality is not currently active'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Verify kitchen is approved, accepting orders, and serves the delivery locality.
  SELECT k.*
  INTO v_kitchen
  FROM public.kitchens k
  JOIN public.localities l ON l.id = k.locality_id
  WHERE k.id = p_kitchen_id
    AND k.status = 'approved'
    AND k.is_accepting_orders = true
    AND l.is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kitchen is not active or not accepting orders'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_kitchen.locality_id <> v_address.locality_id THEN
    RAISE EXCEPTION 'Delivery address locality does not match kitchen service locality'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Verify published menu schedule and cutoff boundary.
  SELECT ms.*
  INTO v_schedule
  FROM public.menu_schedules ms
  WHERE ms.id = p_schedule_id
    AND ms.kitchen_id = p_kitchen_id
    AND ms.status = 'published';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Menu schedule is unavailable or not published'
      USING ERRCODE = 'check_violation';
  END IF;

  IF now() >= v_schedule.order_cutoff_at THEN
    RAISE EXCEPTION 'Order cutoff time has passed for this meal schedule'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Parse items, validate uniqueness, and lock rows deterministically by UUID ASC.
  CREATE TEMP TABLE IF NOT EXISTS _rpc_checkout_lines (
    menu_schedule_item_id UUID NOT NULL,
    menu_item_id UUID NOT NULL,
    item_name TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    unit_price_paise BIGINT NOT NULL,
    packaging_fee_paise BIGINT NOT NULL,
    line_total_paise BIGINT NOT NULL
  ) ON COMMIT DROP;
  TRUNCATE TABLE _rpc_checkout_lines;

  -- Detect duplicate menu_schedule_item_id entries in payload.
  IF EXISTS (
    SELECT 1
    FROM (
      SELECT (elem ->> 'menu_schedule_item_id')::UUID AS msi_id, COUNT(*) AS cnt
      FROM jsonb_array_elements(p_items) AS elem
      GROUP BY 1
      HAVING COUNT(*) > 1
    ) dup
  ) THEN
    RAISE EXCEPTION 'Duplicate menu_schedule_item_id entries are not permitted in order items'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Guard triggered updates on menu_schedule_items as inventory RPC.
  PERFORM set_config('app.inventory_rpc', 'true', true);

  FOR v_item_req IN
    SELECT
      (elem ->> 'menu_schedule_item_id')::UUID AS menu_schedule_item_id,
      (elem ->> 'quantity')::INTEGER AS quantity
    FROM jsonb_array_elements(p_items) AS elem
    ORDER BY (elem ->> 'menu_schedule_item_id')::UUID ASC
  LOOP
    IF v_item_req.menu_schedule_item_id IS NULL OR v_item_req.quantity IS NULL OR v_item_req.quantity <= 0 THEN
      RAISE EXCEPTION 'Each order item requires a valid menu_schedule_item_id and positive integer quantity'
        USING ERRCODE = 'check_violation';
    END IF;

    SELECT
      msi.id,
      msi.schedule_id,
      msi.menu_item_id,
      msi.total_portions,
      msi.reserved_portions,
      msi.sold_portions,
      msi.max_per_order,
      msi.override_price_paise,
      mi.name AS item_name,
      mi.is_active AS item_is_active,
      mi.kitchen_id AS item_kitchen_id,
      mi.base_price_paise,
      mi.packaging_fee_paise
    INTO v_locked_item
    FROM public.menu_schedule_items msi
    JOIN public.menu_items mi ON mi.id = msi.menu_item_id
    WHERE msi.id = v_item_req.menu_schedule_item_id
      AND msi.schedule_id = p_schedule_id
    FOR UPDATE OF msi;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Scheduled menu item % does not belong to schedule %',
        v_item_req.menu_schedule_item_id, p_schedule_id
        USING ERRCODE = 'check_violation';
    END IF;

    IF NOT v_locked_item.item_is_active OR v_locked_item.item_kitchen_id <> p_kitchen_id THEN
      RAISE EXCEPTION 'Menu item % is inactive or does not belong to kitchen %',
        v_locked_item.menu_item_id, p_kitchen_id
        USING ERRCODE = 'check_violation';
    END IF;

    IF v_item_req.quantity > v_locked_item.max_per_order THEN
      RAISE EXCEPTION 'Requested quantity (%) exceeds max_per_order (%) for %',
        v_item_req.quantity, v_locked_item.max_per_order, v_locked_item.item_name
        USING ERRCODE = 'check_violation';
    END IF;

    IF v_locked_item.reserved_portions + v_locked_item.sold_portions + v_item_req.quantity > v_locked_item.total_portions THEN
      RAISE EXCEPTION 'Insufficient stock for item % (requested %, remaining %)',
        v_locked_item.item_name,
        v_item_req.quantity,
        (v_locked_item.total_portions - v_locked_item.reserved_portions - v_locked_item.sold_portions)
        USING ERRCODE = 'check_violation';
    END IF;

    UPDATE public.menu_schedule_items
    SET reserved_portions = reserved_portions + v_item_req.quantity
    WHERE id = v_locked_item.id;

    v_unit_price := COALESCE(v_locked_item.override_price_paise, v_locked_item.base_price_paise)::BIGINT;
    v_line_pkg := v_locked_item.packaging_fee_paise::BIGINT;

    v_subtotal_paise := v_subtotal_paise + (v_unit_price * v_item_req.quantity);
    v_packaging_fee_paise := v_packaging_fee_paise + (v_line_pkg * v_item_req.quantity);
    v_item_count := v_item_count + 1;

    INSERT INTO _rpc_checkout_lines (
      menu_schedule_item_id,
      menu_item_id,
      item_name,
      quantity,
      unit_price_paise,
      packaging_fee_paise,
      line_total_paise
    ) VALUES (
      v_locked_item.id,
      v_locked_item.menu_item_id,
      v_locked_item.item_name,
      v_item_req.quantity,
      v_unit_price,
      v_line_pkg,
      (v_unit_price + v_line_pkg) * v_item_req.quantity
    );
  END LOOP;

  IF v_item_count = 0 THEN
    RAISE EXCEPTION 'Order must contain at least one valid line item'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Load centralised runtime config thresholds with safe compile fallbacks.
  v_min_order_paise := public._get_runtime_config_int('minOrderPaise', 15000);
  v_cfg_delivery_fee := public._get_runtime_config_int('deliveryFeePaise', 3000);
  v_free_delivery_threshold := public._get_runtime_config_int('freeDeliveryThresholdPaise', 49900);
  v_food_tax_bps := public._get_runtime_config_int('foodTaxBps', 0);
  v_delivery_tax_bps := public._get_runtime_config_int('deliveryTaxBps', 0);
  v_payment_expiry_mins := GREATEST(1, public._get_runtime_config_int('paymentUpiExpiryMinutes', 30));

  IF v_subtotal_paise < v_min_order_paise THEN
    RAISE EXCEPTION 'Order subtotal (% paise) is below minimum order (% paise)',
      v_subtotal_paise, v_min_order_paise
      USING ERRCODE = 'check_violation';
  END IF;

  v_delivery_fee_paise := CASE
    WHEN v_free_delivery_threshold > 0 AND v_subtotal_paise >= v_free_delivery_threshold THEN 0
    ELSE v_cfg_delivery_fee
  END;

  v_food_tax_paise := ROUND(((v_subtotal_paise - v_discount_paise)::NUMERIC * v_food_tax_bps) / 10000.0)::BIGINT;
  v_delivery_tax_paise := ROUND((v_delivery_fee_paise::NUMERIC * v_delivery_tax_bps) / 10000.0)::BIGINT;
  v_commission_bps := v_kitchen.commission_bps::BIGINT;
  v_platform_fee_paise := ROUND((v_subtotal_paise::NUMERIC * v_commission_bps) / 10000.0)::BIGINT;
  v_kitchen_net_paise := v_subtotal_paise - v_platform_fee_paise;
  v_grand_total_paise :=
    v_subtotal_paise + v_packaging_fee_paise + v_delivery_fee_paise - v_discount_paise + v_food_tax_paise + v_delivery_tax_paise;

  -- Generate gap-free Indian FY invoice & order identifiers in Asia/Kolkata timezone.
  v_ist_now := timezone('Asia/Kolkata', now());
  v_fy_start := CASE
    WHEN EXTRACT(MONTH FROM v_ist_now) >= 4 THEN EXTRACT(YEAR FROM v_ist_now)::INTEGER
    ELSE EXTRACT(YEAR FROM v_ist_now)::INTEGER - 1
  END;
  v_fy := format('%s-%s', v_fy_start, lpad(((v_fy_start + 1) % 100)::TEXT, 2, '0'));
  v_invoice_number := public.next_invoice_number(v_fy);
  v_order_number := replace(v_invoice_number, 'INV-', 'ORD-');
  v_expires_at := now() + make_interval(mins => v_payment_expiry_mins::INTEGER);

  INSERT INTO public.orders (
    id,
    order_number,
    invoice_number,
    customer_id,
    kitchen_id,
    locality_id,
    schedule_id,
    delivery_address_snapshot,
    status,
    subtotal_paise,
    packaging_fee_paise,
    delivery_fee_paise,
    discount_paise,
    food_tax_paise,
    delivery_tax_paise,
    grand_total_paise,
    platform_fee_paise,
    kitchen_net_paise,
    idempotency_key
  ) VALUES (
    v_order_id,
    v_order_number,
    v_invoice_number,
    v_customer_id,
    p_kitchen_id,
    v_address.locality_id,
    p_schedule_id,
    jsonb_build_object(
      'address_id', v_address.id,
      'label', v_address.label,
      'recipient_name', v_address.recipient_name,
      'recipient_phone', v_address.recipient_phone,
      'line1', v_address.line1,
      'line2', v_address.line2,
      'landmark', v_address.landmark,
      'pincode', v_address.pincode,
      'locality_name', v_address.locality_name,
      'city', v_address.locality_city
    ),
    'awaiting_payment'::public.order_status,
    v_subtotal_paise,
    v_packaging_fee_paise,
    v_delivery_fee_paise,
    v_discount_paise,
    v_food_tax_paise,
    v_delivery_tax_paise,
    v_grand_total_paise,
    v_platform_fee_paise,
    v_kitchen_net_paise,
    v_idem_key
  );

  INSERT INTO public.order_items (
    order_id,
    menu_schedule_item_id,
    menu_item_id,
    item_name_snapshot,
    quantity,
    unit_price_paise,
    packaging_fee_paise,
    line_total_paise
  )
  SELECT
    v_order_id,
    menu_schedule_item_id,
    menu_item_id,
    item_name,
    quantity,
    unit_price_paise,
    packaging_fee_paise,
    line_total_paise
  FROM _rpc_checkout_lines
  ORDER BY menu_schedule_item_id ASC;

  INSERT INTO public.inventory_movements (
    menu_schedule_item_id,
    order_id,
    movement_type,
    quantity_delta,
    reference_key
  )
  SELECT
    menu_schedule_item_id,
    v_order_id,
    'reserve',
    quantity,
    format('reserve:%s:%s', v_order_id, menu_schedule_item_id)
  FROM _rpc_checkout_lines
  ORDER BY menu_schedule_item_id ASC;

  INSERT INTO public.payments (
    id,
    order_id,
    method_type,
    status,
    amount_paise,
    expires_at
  ) VALUES (
    v_payment_id,
    v_order_id,
    'manual_upi'::public.payment_method_type,
    'initiated'::public.manual_upi_status,
    v_grand_total_paise,
    v_expires_at
  );

  INSERT INTO public.audit_logs (
    actor_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    metadata
  ) VALUES (
    v_customer_id,
    'customer',
    'order.reserved_and_created',
    'orders',
    v_order_id::TEXT,
    jsonb_build_object(
      'order_number', v_order_number,
      'invoice_number', v_invoice_number,
      'payment_id', v_payment_id,
      'grand_total_paise', v_grand_total_paise,
      'kitchen_id', p_kitchen_id
    )
  );

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'invoice_number', v_invoice_number,
    'status', 'awaiting_payment',
    'payment_id', v_payment_id,
    'payment_status', 'initiated',
    'subtotal_paise', v_subtotal_paise,
    'packaging_fee_paise', v_packaging_fee_paise,
    'delivery_fee_paise', v_delivery_fee_paise,
    'discount_paise', v_discount_paise,
    'food_tax_paise', v_food_tax_paise,
    'delivery_tax_paise', v_delivery_tax_paise,
    'grand_total_paise', v_grand_total_paise,
    'platform_fee_paise', v_platform_fee_paise,
    'kitchen_net_paise', v_kitchen_net_paise,
    'expires_at', v_expires_at,
    'idempotent_replay', false
  );
END;
$$;

-- =============================================================================
-- 2. Customer Manual UPI 12-Digit UTR Submission (Never Confirms Payment)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.rpc_submit_manual_upi_utr(
  p_payment_id UUID,
  p_utr TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID;
  v_utr TEXT;
  v_payment public.payments%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_allow_resubmission BOOLEAN;
BEGIN
  IF NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Authenticated active user required to submit UTR'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_uid := auth.uid();
  v_utr := btrim(COALESCE(p_utr, ''));

  IF v_utr !~ '^\d{12}$' THEN
    RAISE EXCEPTION 'UTR must be an exact 12-digit numeric reference'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Lock hierarchy: payments -> orders (identical across payment RPCs to prevent deadlocks).
  SELECT * INTO v_payment
  FROM public.payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment % not found', p_payment_id
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = v_payment.order_id
  FOR UPDATE;

  IF v_order.customer_id <> v_uid THEN
    RAISE EXCEPTION 'Caller does not own order for payment %', p_payment_id
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_order.status <> 'awaiting_payment'::public.order_status THEN
    RAISE EXCEPTION 'Cannot submit UTR when order status is %', v_order.status
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_payment.method_type <> 'manual_upi'::public.payment_method_type THEN
    RAISE EXCEPTION 'UTR submission applies only to manual_upi payments'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_payment.expires_at IS NOT NULL AND now() > v_payment.expires_at THEN
    RAISE EXCEPTION 'Payment initiation window has expired'
      USING ERRCODE = 'check_violation';
  END IF;

  v_allow_resubmission := public._get_runtime_config_bool('ops.allow_rejected_utr_resubmission', false);

  IF v_payment.status = 'initiated'::public.manual_upi_status THEN
    NULL;
  ELSIF v_payment.status = 'rejected'::public.manual_upi_status AND v_allow_resubmission THEN
    NULL;
  ELSE
    RAISE EXCEPTION 'Cannot submit UTR when payment status is %', v_payment.status
      USING ERRCODE = 'check_violation';
  END IF;

  -- Check duplicate UTR across active/non-rejected payments (also enforced by unique index).
  IF EXISTS (
    SELECT 1
    FROM public.payments p
    WHERE p.submitted_utr = v_utr
      AND p.status <> 'rejected'::public.manual_upi_status
      AND p.id <> v_payment.id
  ) THEN
    RAISE EXCEPTION 'UTR % has already been submitted on another active payment', v_utr
      USING ERRCODE = 'unique_violation';
  END IF;

  UPDATE public.payments
  SET submitted_utr = v_utr,
      utr_submitted_at = now(),
      status = 'submitted'::public.manual_upi_status
  WHERE id = v_payment.id
  RETURNING * INTO v_payment;

  INSERT INTO public.audit_logs (
    actor_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    metadata
  ) VALUES (
    v_uid,
    'customer',
    'manual_upi.utr_submitted',
    'payments',
    v_payment.id::TEXT,
    jsonb_build_object(
      'order_id', v_order.id,
      'utr_last4', right(v_utr, 4),
      'status', v_payment.status
    )
  );

  INSERT INTO public.notification_outbox (
    channel,
    recipient,
    template_key,
    payload,
    idempotency_key
  ) VALUES (
    'telegram',
    'admin_ops',
    'admin_manual_upi_verification_needed',
    jsonb_build_object(
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'payment_id', v_payment.id,
      'amount_paise', v_payment.amount_paise
    ),
    format('utr-submit:%s:%s', v_payment.id, v_utr)
  )
  ON CONFLICT (idempotency_key) DO NOTHING;

  RETURN jsonb_build_object(
    'payment_id', v_payment.id,
    'order_id', v_order.id,
    'payment_status', v_payment.status,
    'order_status', v_order.status,
    'submitted_utr', v_payment.submitted_utr,
    'utr_submitted_at', v_payment.utr_submitted_at
  );
END;
$$;

-- =============================================================================
-- 3. Admin (aal2) Concurrent-Safe Manual UPI Verification + Ledger Posting
-- =============================================================================

CREATE OR REPLACE FUNCTION public.rpc_verify_manual_upi_payment(
  p_payment_id UUID,
  p_decision public.manual_upi_status,
  p_note TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID;
  v_note TEXT;
  v_payment public.payments%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_journal_id UUID := gen_random_uuid();
  v_locked_msi RECORD;
  v_tax_total BIGINT;
  v_kitchen_credit BIGINT;
BEGIN
  IF NOT public.is_admin_aal2() THEN
    RAISE EXCEPTION 'Manual UPI verification requires an active admin with aal2 MFA'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_admin_id := auth.uid();

  IF p_decision NOT IN ('verified'::public.manual_upi_status, 'rejected'::public.manual_upi_status) THEN
    RAISE EXCEPTION 'Verification decision must be verified or rejected (got %)', p_decision
      USING ERRCODE = 'check_violation';
  END IF;

  v_note := btrim(COALESCE(p_note, ''));
  IF char_length(v_note) < 3 OR char_length(v_note) > 500 THEN
    RAISE EXCEPTION 'Verification note must be between 3 and 500 characters'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Lock payments -> orders in consistent hierarchy.
  SELECT * INTO v_payment
  FROM public.payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment % not found', p_payment_id
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = v_payment.order_id
  FOR UPDATE;

  IF v_payment.method_type <> 'manual_upi'::public.payment_method_type THEN
    RAISE EXCEPTION 'Manual verification applies only to manual_upi payments'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_payment.status NOT IN ('submitted'::public.manual_upi_status, 'under_review'::public.manual_upi_status) THEN
    RAISE EXCEPTION 'Payment % cannot be actioned from status %', p_payment_id, v_payment.status
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_order.status <> 'awaiting_payment'::public.order_status THEN
    RAISE EXCEPTION 'Order % is not awaiting_payment (current status: %)', v_order.id, v_order.status
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_decision = 'verified'::public.manual_upi_status THEN
    UPDATE public.payments
    SET status = 'verified'::public.manual_upi_status,
        verified_by = v_admin_id,
        verified_at = now(),
        verification_note = v_note
    WHERE id = v_payment.id
    RETURNING * INTO v_payment;

    -- Transition order from awaiting_payment -> placed (logged automatically by order trigger).
    PERFORM set_config('app.actor_role', 'admin', true);
    PERFORM set_config('app.actor_id', v_admin_id::TEXT, true);
    PERFORM set_config('app.transition_reason', v_note, true);

    UPDATE public.orders
    SET status = 'placed'::public.order_status
    WHERE id = v_order.id
    RETURNING * INTO v_order;

    -- Commit reserved portions -> sold portions deterministically in UUID ASC order.
    PERFORM set_config('app.inventory_rpc', 'true', true);

    FOR v_locked_msi IN
      SELECT
        msi.id,
        msi.reserved_portions,
        msi.sold_portions,
        oi.quantity
      FROM (
        SELECT menu_schedule_item_id, SUM(quantity)::INTEGER AS quantity
        FROM public.order_items
        WHERE order_id = v_order.id
        GROUP BY menu_schedule_item_id
      ) oi
      JOIN public.menu_schedule_items msi ON msi.id = oi.menu_schedule_item_id
      ORDER BY msi.id ASC
      FOR UPDATE OF msi
    LOOP
      IF v_locked_msi.reserved_portions < v_locked_msi.quantity THEN
        RAISE EXCEPTION 'Inventory reservation mismatch during commit for schedule item %', v_locked_msi.id
          USING ERRCODE = 'check_violation';
      END IF;

      UPDATE public.menu_schedule_items
      SET reserved_portions = reserved_portions - v_locked_msi.quantity,
          sold_portions = sold_portions + v_locked_msi.quantity
      WHERE id = v_locked_msi.id;

      INSERT INTO public.inventory_movements (
        menu_schedule_item_id,
        order_id,
        movement_type,
        quantity_delta,
        reference_key
      ) VALUES (
        v_locked_msi.id,
        v_order.id,
        'commit',
        v_locked_msi.quantity,
        format('commit:%s:%s', v_order.id, v_locked_msi.id)
      );
    END LOOP;

    -- Post balanced double-entry journal to PLATFORM_BANK (never PG_CLEARING or GATEWAY_FEE_EXPENSE).
    v_tax_total := v_order.food_tax_paise + v_order.delivery_tax_paise;
    v_kitchen_credit := v_order.kitchen_net_paise + v_order.packaging_fee_paise;

    INSERT INTO public.ledger_journals (
      id,
      reference_type,
      reference_id,
      idempotency_key,
      description,
      created_by
    ) VALUES (
      v_journal_id,
      'payment_verified',
      v_payment.id,
      format('ledger:verify:%s', v_payment.id),
      format('Manual UPI payment verified for order %s', v_order.order_number),
      v_admin_id
    );

    INSERT INTO public.ledger_entries (
      journal_id, account_code, direction, amount_paise, kitchen_id, order_id
    ) VALUES (
      v_journal_id,
      'PLATFORM_BANK'::public.ledger_account_code,
      'debit',
      v_payment.amount_paise,
      NULL,
      v_order.id
    );

    IF v_order.discount_paise > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id
      ) VALUES (
        v_journal_id,
        'PLATFORM_ABSORPTION_EXPENSE'::public.ledger_account_code,
        'debit',
        v_order.discount_paise,
        v_order.kitchen_id,
        v_order.id
      );
    END IF;

    IF v_kitchen_credit > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id
      ) VALUES (
        v_journal_id,
        'KITCHEN_PAYABLE'::public.ledger_account_code,
        'credit',
        v_kitchen_credit,
        v_order.kitchen_id,
        v_order.id
      );
    END IF;

    IF v_order.platform_fee_paise > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id
      ) VALUES (
        v_journal_id,
        'PLATFORM_COMMISSION_REVENUE'::public.ledger_account_code,
        'credit',
        v_order.platform_fee_paise,
        v_order.kitchen_id,
        v_order.id
      );
    END IF;

    IF v_order.delivery_fee_paise > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id
      ) VALUES (
        v_journal_id,
        'DELIVERY_FEE_REVENUE'::public.ledger_account_code,
        'credit',
        v_order.delivery_fee_paise,
        NULL,
        v_order.id
      );
    END IF;

    IF v_tax_total > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id
      ) VALUES (
        v_journal_id,
        'TAX_PAYABLE'::public.ledger_account_code,
        'credit',
        v_tax_total,
        v_order.kitchen_id,
        v_order.id
      );
    END IF;

    INSERT INTO public.audit_logs (
      actor_id, actor_role, action, entity_type, entity_id, metadata
    ) VALUES (
      v_admin_id,
      'admin',
      'manual_upi.verified',
      'payments',
      v_payment.id::TEXT,
      jsonb_build_object(
        'order_id', v_order.id,
        'journal_id', v_journal_id,
        'amount_paise', v_payment.amount_paise,
        'note', v_note
      )
    );

    INSERT INTO public.notification_outbox (
      channel, recipient, template_key, payload, idempotency_key
    ) VALUES
      (
        'email',
        v_order.customer_id::TEXT,
        'customer_order_payment_verified',
        jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number),
        format('notify-verify-cust:%s', v_payment.id)
      ),
      (
        'telegram',
        v_order.kitchen_id::TEXT,
        'chef_new_order_placed',
        jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number),
        format('notify-verify-chef:%s', v_payment.id)
      )
    ON CONFLICT (idempotency_key) DO NOTHING;

    RETURN jsonb_build_object(
      'payment_id', v_payment.id,
      'order_id', v_order.id,
      'payment_status', v_payment.status,
      'order_status', v_order.status,
      'journal_id', v_journal_id
    );
  ELSE
    UPDATE public.payments
    SET status = 'rejected'::public.manual_upi_status,
        verified_by = v_admin_id,
        verified_at = now(),
        verification_note = v_note
    WHERE id = v_payment.id
    RETURNING * INTO v_payment;

    INSERT INTO public.audit_logs (
      actor_id, actor_role, action, entity_type, entity_id, metadata
    ) VALUES (
      v_admin_id,
      'admin',
      'manual_upi.rejected',
      'payments',
      v_payment.id::TEXT,
      jsonb_build_object('order_id', v_order.id, 'note', v_note)
    );

    INSERT INTO public.notification_outbox (
      channel, recipient, template_key, payload, idempotency_key
    ) VALUES (
      'email',
      v_order.customer_id::TEXT,
      'customer_manual_upi_rejected',
      jsonb_build_object('order_id', v_order.id, 'note', v_note),
      format('notify-reject-cust:%s', v_payment.id)
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    RETURN jsonb_build_object(
      'payment_id', v_payment.id,
      'order_id', v_order.id,
      'payment_status', v_payment.status,
      'order_status', v_order.status,
      'journal_id', NULL
    );
  END IF;
END;
$$;

-- =============================================================================
-- 4. Authorised Order State Transitions & Idempotent Stock Release
-- =============================================================================

CREATE OR REPLACE FUNCTION public.rpc_transition_order_status(
  p_order_id UUID,
  p_to_status public.order_status,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID;
  v_order public.orders%ROWTYPE;
  v_from_status public.order_status;
  v_actor_role public.state_machine_actor;
  v_reason TEXT;
  v_cancel_before_accept BOOLEAN;
  v_cancel_cutoff_mins BIGINT;
  v_delivery_start TIMESTAMPTZ;
  v_locked_msi RECORD;
  v_committed_exists BOOLEAN;
BEGIN
  IF NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Authenticated active user required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_uid := auth.uid();
  v_reason := NULLIF(left(btrim(COALESCE(p_reason, '')), 500), '');

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % not found', p_order_id
      USING ERRCODE = 'check_violation';
  END IF;

  v_from_status := v_order.status;

  -- Resolve caller's highest-privilege valid actor role for this order & transition.
  IF public.is_admin_aal2()
    AND EXISTS (
      SELECT 1 FROM public.order_state_transitions t
      WHERE t.from_status = v_from_status AND t.to_status = p_to_status AND t.allowed_actor = 'admin'::public.state_machine_actor
    )
  THEN
    v_actor_role := 'admin'::public.state_machine_actor;
  ELSIF public.has_active_role('chef'::public.user_role)
    AND EXISTS (
      SELECT 1 FROM public.kitchens k
      WHERE k.id = v_order.kitchen_id AND k.owner_profile_id = v_uid
    )
    AND EXISTS (
      SELECT 1 FROM public.order_state_transitions t
      WHERE t.from_status = v_from_status AND t.to_status = p_to_status AND t.allowed_actor = 'chef'::public.state_machine_actor
    )
  THEN
    v_actor_role := 'chef'::public.state_machine_actor;
  ELSIF public.has_active_role('delivery_operator'::public.user_role)
    AND EXISTS (
      SELECT 1 FROM public.order_state_transitions t
      WHERE t.from_status = v_from_status AND t.to_status = p_to_status AND t.allowed_actor = 'delivery_operator'::public.state_machine_actor
    )
  THEN
    v_actor_role := 'delivery_operator'::public.state_machine_actor;
  ELSIF v_order.customer_id = v_uid
    AND EXISTS (
      SELECT 1 FROM public.order_state_transitions t
      WHERE t.from_status = v_from_status AND t.to_status = p_to_status AND t.allowed_actor = 'customer'::public.state_machine_actor
    )
  THEN
    v_actor_role := 'customer'::public.state_machine_actor;
  ELSE
    RAISE EXCEPTION 'Caller is not authorised to transition order % from % to %',
      p_order_id, v_from_status, p_to_status
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Enforce customer self-cancellation cutoff rule on placed orders (aligned with policy.engine.ts).
  IF v_actor_role = 'customer'::public.state_machine_actor
    AND v_from_status = 'placed'::public.order_status
    AND p_to_status = 'cancelled'::public.order_status
  THEN
    v_cancel_before_accept := public._get_runtime_config_bool('customerCancelBeforeAccept', true);
    IF NOT v_cancel_before_accept THEN
      RAISE EXCEPTION 'Customer self-cancellation before chef acceptance is currently disabled'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    v_cancel_cutoff_mins := public._get_runtime_config_int('customerCancelCutoffMinutes', 90);
    SELECT ms.delivery_window_start INTO v_delivery_start
    FROM public.menu_schedules ms
    WHERE ms.id = v_order.schedule_id;

    IF v_delivery_start IS NOT NULL
      AND (now() + make_interval(mins => v_cancel_cutoff_mins::INTEGER)) > v_delivery_start
    THEN
      RAISE EXCEPTION 'Customer cancellation cutoff window has passed for this delivery slot'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  PERFORM set_config('app.actor_role', v_actor_role::TEXT, true);
  PERFORM set_config('app.actor_id', v_uid::TEXT, true);
  PERFORM set_config('app.transition_reason', COALESCE(v_reason, ''), true);

  UPDATE public.orders
  SET status = p_to_status
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  -- Idempotently release stock on rejected / cancelled / expired transitions.
  IF p_to_status IN (
    'rejected'::public.order_status,
    'cancelled'::public.order_status,
    'expired'::public.order_status
  ) THEN
    PERFORM set_config('app.inventory_rpc', 'true', true);

    FOR v_locked_msi IN
      SELECT
        msi.id,
        msi.reserved_portions,
        msi.sold_portions,
        oi.quantity
      FROM (
        SELECT menu_schedule_item_id, SUM(quantity)::INTEGER AS quantity
        FROM public.order_items
        WHERE order_id = v_order.id
        GROUP BY menu_schedule_item_id
      ) oi
      JOIN public.menu_schedule_items msi ON msi.id = oi.menu_schedule_item_id
      ORDER BY msi.id ASC
      FOR UPDATE OF msi
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM public.inventory_movements im
        WHERE im.order_id = v_order.id
          AND im.menu_schedule_item_id = v_locked_msi.id
          AND im.movement_type = 'release'
      ) THEN
        SELECT EXISTS (
          SELECT 1 FROM public.inventory_movements im
          WHERE im.order_id = v_order.id
            AND im.menu_schedule_item_id = v_locked_msi.id
            AND im.movement_type = 'commit'
        ) INTO v_committed_exists;

        IF v_committed_exists THEN
          IF v_locked_msi.sold_portions < v_locked_msi.quantity THEN
            RAISE EXCEPTION 'Committed stock underflow while releasing schedule item %', v_locked_msi.id
              USING ERRCODE = 'check_violation';
          END IF;

          UPDATE public.menu_schedule_items
          SET sold_portions = sold_portions - v_locked_msi.quantity
          WHERE id = v_locked_msi.id;
        ELSE
          IF v_locked_msi.reserved_portions < v_locked_msi.quantity THEN
            RAISE EXCEPTION 'Reserved stock underflow while releasing schedule item %', v_locked_msi.id
              USING ERRCODE = 'check_violation';
          END IF;

          UPDATE public.menu_schedule_items
          SET reserved_portions = reserved_portions - v_locked_msi.quantity
          WHERE id = v_locked_msi.id;
        END IF;

        INSERT INTO public.inventory_movements (
          menu_schedule_item_id,
          order_id,
          movement_type,
          quantity_delta,
          reference_key
        ) VALUES (
          v_locked_msi.id,
          v_order.id,
          'release',
          -v_locked_msi.quantity,
          format('release:%s:%s', v_order.id, v_locked_msi.id)
        );
      END IF;
    END LOOP;

    -- Expire any unsubmitted initiated payment when awaiting_payment order is cancelled or expired.
    UPDATE public.payments
    SET status = 'expired'::public.manual_upi_status
    WHERE order_id = v_order.id
      AND status = 'initiated'::public.manual_upi_status;
  END IF;

  INSERT INTO public.audit_logs (
    actor_id, actor_role, action, entity_type, entity_id, metadata
  ) VALUES (
    v_uid,
    v_actor_role::TEXT,
    'order.status_transitioned',
    'orders',
    v_order.id::TEXT,
    jsonb_build_object(
      'from_status', v_from_status,
      'to_status', v_order.status,
      'reason', v_reason
    )
  );

  INSERT INTO public.notification_outbox (
    channel, recipient, template_key, payload, idempotency_key
  ) VALUES (
    'email',
    v_order.customer_id::TEXT,
    'order_status_updated',
    jsonb_build_object(
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'from_status', v_from_status,
      'to_status', v_order.status
    ),
    format('notify-order:%s:%s:%s', v_order.id, v_from_status, v_order.status)
  )
  ON CONFLICT (idempotency_key) DO NOTHING;

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'from_status', v_from_status,
    'status', v_order.status,
    'actor_role', v_actor_role
  );
END;
$$;

-- =============================================================================
-- 5. Manual Four-State Refund Workflow (Zero Automated Refund Workers)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.rpc_manage_manual_refund(
  p_action TEXT,
  p_order_id UUID DEFAULT NULL,
  p_refund_id UUID DEFAULT NULL,
  p_amount_paise BIGINT DEFAULT NULL,
  p_reason_code TEXT DEFAULT NULL,
  p_reason_note TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL,
  p_external_refund_reference TEXT DEFAULT NULL,
  p_admin_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID;
  v_action TEXT;
  v_idem_key TEXT;
  v_reason_note TEXT;
  v_admin_notes TEXT;
  v_ext_ref TEXT;
  v_refund public.refunds%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_reserved_paise BIGINT := 0;
  v_journal_id UUID := gen_random_uuid();
  v_cap_kitchen BIGINT;
  v_cap_comm BIGINT;
  v_cap_deliv BIGINT;
  v_cap_tax BIGINT;
  v_prev_kitchen BIGINT;
  v_prev_comm BIGINT;
  v_prev_deliv BIGINT;
  v_prev_tax BIGINT;
  v_rem_kitchen BIGINT;
  v_rem_comm BIGINT;
  v_rem_deliv BIGINT;
  v_rem_tax BIGINT;
  v_rem_total BIGINT;
  v_d_kitchen BIGINT := 0;
  v_d_comm BIGINT := 0;
  v_d_deliv BIGINT := 0;
  v_d_tax BIGINT := 0;
  v_d_abs BIGINT := 0;
  v_unallocated BIGINT := 0;
  v_take BIGINT := 0;
BEGIN
  IF NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Authenticated active user required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_uid := auth.uid();
  v_action := btrim(COALESCE(p_action, ''));

  IF v_action NOT IN ('request', 'approve', 'process', 'reject') THEN
    RAISE EXCEPTION 'Unsupported refund action: %', v_action
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_action = 'request' THEN
    IF p_order_id IS NULL OR p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
      RAISE EXCEPTION 'Refund request requires valid order_id and positive amount_paise'
        USING ERRCODE = 'check_violation';
    END IF;

    v_reason_note := btrim(COALESCE(p_reason_note, ''));
    IF char_length(v_reason_note) < 5 OR char_length(v_reason_note) > 500 THEN
      RAISE EXCEPTION 'Refund reason_note must be between 5 and 500 characters'
        USING ERRCODE = 'check_violation';
    END IF;

    v_idem_key := btrim(COALESCE(p_idempotency_key, ''));
    IF char_length(v_idem_key) < 8 OR char_length(v_idem_key) > 128 THEN
      RAISE EXCEPTION 'Refund idempotency_key must be between 8 and 128 characters'
        USING ERRCODE = 'check_violation';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('refund_idem:' || v_idem_key));

    SELECT * INTO v_refund
    FROM public.refunds
    WHERE idempotency_key = v_idem_key;

    IF FOUND THEN
      IF v_refund.order_id <> p_order_id OR (v_refund.requested_by <> v_uid AND NOT public.is_admin_aal2()) THEN
        RAISE EXCEPTION 'Refund idempotency key mismatch or unauthorised'
          USING ERRCODE = 'insufficient_privilege';
      END IF;

      RETURN jsonb_build_object(
        'refund_id', v_refund.id,
        'order_id', v_refund.order_id,
        'payment_id', v_refund.payment_id,
        'status', v_refund.status,
        'amount_paise', v_refund.amount_paise,
        'journal_id', NULL,
        'idempotent_replay', true
      );
    END IF;

    SELECT * INTO v_order
    FROM public.orders
    WHERE id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Order % not found', p_order_id
        USING ERRCODE = 'check_violation';
    END IF;

    IF v_order.customer_id <> v_uid AND NOT public.is_admin_aal2() THEN
      RAISE EXCEPTION 'Only order owner or aal2 admin may request a refund'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    SELECT * INTO v_payment
    FROM public.payments
    WHERE order_id = v_order.id
      AND status = 'verified'::public.manual_upi_status
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'No verified payment found for order %', v_order.id
        USING ERRCODE = 'check_violation';
    END IF;

    SELECT COALESCE(SUM(amount_paise), 0)::BIGINT
    INTO v_reserved_paise
    FROM public.refunds
    WHERE order_id = v_order.id
      AND status <> 'rejected'::public.manual_refund_status;

    IF v_reserved_paise + p_amount_paise > v_payment.amount_paise THEN
      RAISE EXCEPTION 'Cumulative refunds (% + %) exceed verified payment amount (%)',
        v_reserved_paise, p_amount_paise, v_payment.amount_paise
        USING ERRCODE = 'check_violation';
    END IF;

    INSERT INTO public.refunds (
      order_id,
      payment_id,
      amount_paise,
      reason_code,
      reason_note,
      status,
      idempotency_key,
      requested_by
    ) VALUES (
      v_order.id,
      v_payment.id,
      p_amount_paise,
      p_reason_code,
      v_reason_note,
      'requested'::public.manual_refund_status,
      v_idem_key,
      v_uid
    )
    RETURNING * INTO v_refund;

    INSERT INTO public.audit_logs (
      actor_id,
      actor_role,
      action,
      entity_type,
      entity_id,
      metadata
    ) VALUES (
      v_uid,
      CASE WHEN public.is_admin_aal2() THEN 'admin' ELSE 'customer' END,
      'manual_refund.requested',
      'refunds',
      v_refund.id::TEXT,
      jsonb_build_object(
        'order_id', v_order.id,
        'payment_id', v_payment.id,
        'amount_paise', v_refund.amount_paise,
        'reason_code', v_refund.reason_code
      )
    );

    INSERT INTO public.notification_outbox (
      channel, recipient, template_key, payload, idempotency_key
    ) VALUES (
      'telegram',
      'admin_ops',
      'admin_manual_refund_requested',
      jsonb_build_object(
        'refund_id', v_refund.id,
        'order_id', v_order.id,
        'amount_paise', v_refund.amount_paise
      ),
      format('notify-refund-req:%s', v_refund.id)
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    RETURN jsonb_build_object(
      'refund_id', v_refund.id,
      'order_id', v_refund.order_id,
      'payment_id', v_refund.payment_id,
      'status', v_refund.status,
      'amount_paise', v_refund.amount_paise,
      'journal_id', NULL,
      'idempotent_replay', false
    );
  END IF;

  -- All approve / process / reject actions require strict aal2 admin authorisation.
  IF NOT public.is_admin_aal2() THEN
    RAISE EXCEPTION 'Manual refund % requires an active admin with aal2 MFA', v_action
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_refund_id IS NULL THEN
    RAISE EXCEPTION 'refund_id is required for action %', v_action
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_refund
  FROM public.refunds
  WHERE id = p_refund_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Refund % not found', p_refund_id
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE id = v_refund.payment_id
  FOR UPDATE;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = v_refund.order_id
  FOR UPDATE;

  IF v_action = 'approve' THEN
    IF v_refund.status <> 'requested'::public.manual_refund_status THEN
      RAISE EXCEPTION 'Refund % must be in requested status to approve (current: %)',
        v_refund.id, v_refund.status
        USING ERRCODE = 'check_violation';
    END IF;

    v_admin_notes := NULLIF(btrim(COALESCE(p_admin_notes, '')), '');

    UPDATE public.refunds
    SET status = 'approved'::public.manual_refund_status,
        approved_by = v_uid,
        approved_at = now(),
        admin_notes = COALESCE(v_admin_notes, admin_notes)
    WHERE id = v_refund.id
    RETURNING * INTO v_refund;

    -- Allocate refund debits cleanly across remaining order components and credit CUSTOMER_REFUND_PAYABLE.
    v_cap_kitchen := v_order.kitchen_net_paise + v_order.packaging_fee_paise;
    v_cap_comm := v_order.platform_fee_paise;
    v_cap_deliv := v_order.delivery_fee_paise;
    v_cap_tax := v_order.food_tax_paise + v_order.delivery_tax_paise;

    SELECT
      COALESCE(SUM(CASE WHEN le.account_code = 'KITCHEN_PAYABLE'::public.ledger_account_code THEN le.amount_paise ELSE 0 END), 0)::BIGINT,
      COALESCE(SUM(CASE WHEN le.account_code = 'PLATFORM_COMMISSION_REVENUE'::public.ledger_account_code THEN le.amount_paise ELSE 0 END), 0)::BIGINT,
      COALESCE(SUM(CASE WHEN le.account_code = 'DELIVERY_FEE_REVENUE'::public.ledger_account_code THEN le.amount_paise ELSE 0 END), 0)::BIGINT,
      COALESCE(SUM(CASE WHEN le.account_code = 'TAX_PAYABLE'::public.ledger_account_code THEN le.amount_paise ELSE 0 END), 0)::BIGINT
    INTO v_prev_kitchen, v_prev_comm, v_prev_deliv, v_prev_tax
    FROM public.ledger_entries le
    JOIN public.ledger_journals lj ON lj.id = le.journal_id
    WHERE lj.reference_type = 'refund_approved'
      AND le.order_id = v_order.id
      AND le.direction = 'debit';

    v_rem_kitchen := GREATEST(0::BIGINT, v_cap_kitchen - v_prev_kitchen);
    v_rem_comm := GREATEST(0::BIGINT, v_cap_comm - v_prev_comm);
    v_rem_deliv := GREATEST(0::BIGINT, v_cap_deliv - v_prev_deliv);
    v_rem_tax := GREATEST(0::BIGINT, v_cap_tax - v_prev_tax);
    v_rem_total := v_rem_kitchen + v_rem_comm + v_rem_deliv + v_rem_tax;

    IF v_rem_total > 0 AND v_refund.amount_paise <= v_rem_total THEN
      v_d_kitchen := LEAST(v_rem_kitchen, ROUND((v_refund.amount_paise::NUMERIC * v_rem_kitchen) / v_rem_total)::BIGINT);
      v_d_comm := LEAST(v_rem_comm, ROUND((v_refund.amount_paise::NUMERIC * v_rem_comm) / v_rem_total)::BIGINT);
      v_d_deliv := LEAST(v_rem_deliv, ROUND((v_refund.amount_paise::NUMERIC * v_rem_deliv) / v_rem_total)::BIGINT);
      v_d_tax := LEAST(v_rem_tax, ROUND((v_refund.amount_paise::NUMERIC * v_rem_tax) / v_rem_total)::BIGINT);

      -- Reconcile any positive/negative 1-paise rounding residual strictly within remaining capacity.
      v_unallocated := v_refund.amount_paise - (v_d_kitchen + v_d_comm + v_d_deliv + v_d_tax);

      IF v_unallocated > 0 THEN
        v_take := LEAST(v_unallocated, v_rem_kitchen - v_d_kitchen);
        v_d_kitchen := v_d_kitchen + v_take;
        v_unallocated := v_unallocated - v_take;

        v_take := LEAST(v_unallocated, v_rem_comm - v_d_comm);
        v_d_comm := v_d_comm + v_take;
        v_unallocated := v_unallocated - v_take;

        v_take := LEAST(v_unallocated, v_rem_deliv - v_d_deliv);
        v_d_deliv := v_d_deliv + v_take;
        v_unallocated := v_unallocated - v_take;

        v_take := LEAST(v_unallocated, v_rem_tax - v_d_tax);
        v_d_tax := v_d_tax + v_take;
        v_unallocated := v_unallocated - v_take;
      ELSIF v_unallocated < 0 THEN
        v_take := LEAST(-v_unallocated, v_d_kitchen);
        v_d_kitchen := v_d_kitchen - v_take;
        v_unallocated := v_unallocated + v_take;

        v_take := LEAST(-v_unallocated, v_d_comm);
        v_d_comm := v_d_comm - v_take;
        v_unallocated := v_unallocated + v_take;

        v_take := LEAST(-v_unallocated, v_d_deliv);
        v_d_deliv := v_d_deliv - v_take;
        v_unallocated := v_unallocated + v_take;

        v_take := LEAST(-v_unallocated, v_d_tax);
        v_d_tax := v_d_tax - v_take;
        v_unallocated := v_unallocated + v_take;
      END IF;

      v_d_abs := v_unallocated;
    ELSE
      v_d_abs := v_refund.amount_paise;
    END IF;

    INSERT INTO public.ledger_journals (
      id, reference_type, reference_id, idempotency_key, description, created_by
    ) VALUES (
      v_journal_id,
      'refund_approved',
      v_refund.id,
      format('ledger:refund_approved:%s', v_refund.id),
      format('Manual refund approved for order %s', v_order.order_number),
      v_uid
    );

    IF v_d_kitchen > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id
      ) VALUES (
        v_journal_id, 'KITCHEN_PAYABLE'::public.ledger_account_code, 'debit', v_d_kitchen, v_order.kitchen_id, v_order.id
      );
    END IF;

    IF v_d_comm > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id
      ) VALUES (
        v_journal_id, 'PLATFORM_COMMISSION_REVENUE'::public.ledger_account_code, 'debit', v_d_comm, v_order.kitchen_id, v_order.id
      );
    END IF;

    IF v_d_deliv > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id
      ) VALUES (
        v_journal_id, 'DELIVERY_FEE_REVENUE'::public.ledger_account_code, 'debit', v_d_deliv, NULL, v_order.id
      );
    END IF;

    IF v_d_tax > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id
      ) VALUES (
        v_journal_id, 'TAX_PAYABLE'::public.ledger_account_code, 'debit', v_d_tax, v_order.kitchen_id, v_order.id
      );
    END IF;

    IF v_d_abs > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id
      ) VALUES (
        v_journal_id, 'PLATFORM_ABSORPTION_EXPENSE'::public.ledger_account_code, 'debit', v_d_abs, v_order.kitchen_id, v_order.id
      );
    END IF;

    INSERT INTO public.ledger_entries (
      journal_id, account_code, direction, amount_paise, kitchen_id, order_id
    ) VALUES (
      v_journal_id, 'CUSTOMER_REFUND_PAYABLE'::public.ledger_account_code, 'credit', v_refund.amount_paise, NULL, v_order.id
    );

    INSERT INTO public.audit_logs (
      actor_id, actor_role, action, entity_type, entity_id, metadata
    ) VALUES (
      v_uid,
      'admin',
      'manual_refund.approved',
      'refunds',
      v_refund.id::TEXT,
      jsonb_build_object('order_id', v_order.id, 'journal_id', v_journal_id, 'amount_paise', v_refund.amount_paise)
    );

    INSERT INTO public.notification_outbox (
      channel, recipient, template_key, payload, idempotency_key
    ) VALUES (
      'email',
      v_order.customer_id::TEXT,
      'customer_refund_approved',
      jsonb_build_object('refund_id', v_refund.id, 'order_id', v_order.id, 'amount_paise', v_refund.amount_paise),
      format('notify-refund-app:%s', v_refund.id)
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    RETURN jsonb_build_object(
      'refund_id', v_refund.id,
      'order_id', v_refund.order_id,
      'payment_id', v_refund.payment_id,
      'status', v_refund.status,
      'amount_paise', v_refund.amount_paise,
      'journal_id', v_journal_id
    );

  ELSIF v_action = 'process' THEN
    IF v_refund.status <> 'approved'::public.manual_refund_status THEN
      RAISE EXCEPTION 'Refund % must be in approved status to process (current: %)',
        v_refund.id, v_refund.status
        USING ERRCODE = 'check_violation';
    END IF;

    v_ext_ref := btrim(COALESCE(p_external_refund_reference, ''));
    IF char_length(v_ext_ref) < 1 OR char_length(v_ext_ref) > 120 THEN
      RAISE EXCEPTION 'external_refund_reference is required (1 to 120 characters) when processing a refund'
        USING ERRCODE = 'check_violation';
    END IF;

    v_admin_notes := btrim(COALESCE(p_admin_notes, ''));
    IF char_length(v_admin_notes) < 3 OR char_length(v_admin_notes) > 500 THEN
      RAISE EXCEPTION 'admin_notes must be between 3 and 500 characters when processing a refund'
        USING ERRCODE = 'check_violation';
    END IF;

    UPDATE public.refunds
    SET status = 'processed'::public.manual_refund_status,
        processed_by = v_uid,
        processed_at = now(),
        external_refund_reference = v_ext_ref,
        admin_notes = v_admin_notes
    WHERE id = v_refund.id
    RETURNING * INTO v_refund;

    -- Settle approved refund liability against PLATFORM_BANK (never PG_CLEARING).
    INSERT INTO public.ledger_journals (
      id, reference_type, reference_id, idempotency_key, description, created_by
    ) VALUES (
      v_journal_id,
      'refund_processed',
      v_refund.id,
      format('ledger:refund_processed:%s', v_refund.id),
      format('Manual refund paid for order %s (%s)', v_order.order_number, v_ext_ref),
      v_uid
    );

    INSERT INTO public.ledger_entries (
      journal_id, account_code, direction, amount_paise, kitchen_id, order_id
    ) VALUES
      (v_journal_id, 'CUSTOMER_REFUND_PAYABLE'::public.ledger_account_code, 'debit', v_refund.amount_paise, NULL, v_order.id),
      (v_journal_id, 'PLATFORM_BANK'::public.ledger_account_code, 'credit', v_refund.amount_paise, NULL, v_order.id);

    INSERT INTO public.audit_logs (
      actor_id, actor_role, action, entity_type, entity_id, metadata
    ) VALUES (
      v_uid,
      'admin',
      'manual_refund.processed',
      'refunds',
      v_refund.id::TEXT,
      jsonb_build_object(
        'order_id', v_order.id,
        'journal_id', v_journal_id,
        'external_refund_reference', v_ext_ref,
        'amount_paise', v_refund.amount_paise
      )
    );

    INSERT INTO public.notification_outbox (
      channel, recipient, template_key, payload, idempotency_key
    ) VALUES (
      'email',
      v_order.customer_id::TEXT,
      'customer_refund_processed',
      jsonb_build_object(
        'refund_id', v_refund.id,
        'order_id', v_order.id,
        'external_refund_reference', v_ext_ref,
        'amount_paise', v_refund.amount_paise
      ),
      format('notify-refund-proc:%s', v_refund.id)
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    RETURN jsonb_build_object(
      'refund_id', v_refund.id,
      'order_id', v_refund.order_id,
      'payment_id', v_refund.payment_id,
      'status', v_refund.status,
      'amount_paise', v_refund.amount_paise,
      'external_refund_reference', v_refund.external_refund_reference,
      'journal_id', v_journal_id
    );

  ELSE
    -- Reject requested refund ('requested' -> 'rejected'), releasing cumulative refund capacity.
    IF v_refund.status <> 'requested'::public.manual_refund_status THEN
      RAISE EXCEPTION 'Refund % must be in requested status to reject (current: %)',
        v_refund.id, v_refund.status
        USING ERRCODE = 'check_violation';
    END IF;

    v_admin_notes := btrim(COALESCE(p_admin_notes, ''));
    IF char_length(v_admin_notes) < 5 OR char_length(v_admin_notes) > 500 THEN
      RAISE EXCEPTION 'Rejection admin_notes must be between 5 and 500 characters'
        USING ERRCODE = 'check_violation';
    END IF;

    UPDATE public.refunds
    SET status = 'rejected'::public.manual_refund_status,
        admin_notes = v_admin_notes
    WHERE id = v_refund.id
    RETURNING * INTO v_refund;

    INSERT INTO public.audit_logs (
      actor_id, actor_role, action, entity_type, entity_id, metadata
    ) VALUES (
      v_uid,
      'admin',
      'manual_refund.rejected',
      'refunds',
      v_refund.id::TEXT,
      jsonb_build_object('order_id', v_order.id, 'admin_notes', v_admin_notes)
    );

    INSERT INTO public.notification_outbox (
      channel, recipient, template_key, payload, idempotency_key
    ) VALUES (
      'email',
      v_order.customer_id::TEXT,
      'customer_refund_rejected',
      jsonb_build_object('refund_id', v_refund.id, 'order_id', v_order.id, 'reason', v_admin_notes),
      format('notify-refund-rej:%s', v_refund.id)
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    RETURN jsonb_build_object(
      'refund_id', v_refund.id,
      'order_id', v_refund.order_id,
      'payment_id', v_refund.payment_id,
      'status', v_refund.status,
      'amount_paise', v_refund.amount_paise,
      'journal_id', NULL
    );
  END IF;
END;
$$;

-- =============================================================================
-- 6. RPC Execution Permissions (Strict Least-Privilege)
-- =============================================================================

REVOKE ALL ON FUNCTION public.rpc_reserve_and_create_order(UUID, UUID, UUID, JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_reserve_and_create_order(UUID, UUID, UUID, JSONB, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.rpc_submit_manual_upi_utr(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_submit_manual_upi_utr(UUID, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.rpc_verify_manual_upi_payment(UUID, public.manual_upi_status, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_verify_manual_upi_payment(UUID, public.manual_upi_status, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.rpc_transition_order_status(UUID, public.order_status, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_transition_order_status(UUID, public.order_status, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.rpc_manage_manual_refund(TEXT, UUID, UUID, BIGINT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_manage_manual_refund(TEXT, UUID, UUID, BIGINT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;
