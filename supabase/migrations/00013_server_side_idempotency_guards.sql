-- 00013_server_side_idempotency_guards.sql
-- Enforces server-side idempotency across checkout, UPI UTR confirmations, and tiffin subscriptions.

-- =============================================================================
-- 1. Idempotency Audit & Response Cache Table (RLS Enabled)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.idempotency_records (
  key TEXT PRIMARY KEY CHECK (char_length(btrim(key)) BETWEEN 8 AND 128),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  operation TEXT NOT NULL CHECK (char_length(btrim(operation)) BETWEEN 2 AND 80),
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed')),
  response_payload JSONB NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_idempotency_records_user_created
  ON public.idempotency_records (user_id, created_at DESC);

ALTER TABLE public.idempotency_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS idempotency_records_select_policy ON public.idempotency_records;
CREATE POLICY idempotency_records_select_policy
  ON public.idempotency_records FOR SELECT
  USING ((user_id = auth.uid() AND public.is_active_user()) OR public.is_admin_aal2());

REVOKE ALL ON public.idempotency_records FROM PUBLIC, anon;
GRANT SELECT ON public.idempotency_records TO authenticated;
GRANT ALL ON public.idempotency_records TO service_role;

-- =============================================================================
-- 2. Unique Idempotency Columns on Payments & Tiffin Subscriptions
-- =============================================================================
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT UNIQUE
  CHECK (idempotency_key IS NULL OR char_length(btrim(idempotency_key)) BETWEEN 8 AND 128);

ALTER TABLE public.tiffin_subscriptions
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT UNIQUE
  CHECK (idempotency_key IS NULL OR char_length(btrim(idempotency_key)) BETWEEN 8 AND 128);

-- =============================================================================
-- 3. Atomic Claim / Complete / Release Idempotency Helpers
-- =============================================================================
CREATE OR REPLACE FUNCTION public._resolve_idem_actor(p_user_id UUID)
RETURNS UUID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NOT NULL THEN
    IF NOT public.is_active_user() THEN RAISE EXCEPTION 'Active user account required' USING ERRCODE = 'insufficient_privilege'; END IF;
    IF p_user_id IS NOT NULL AND p_user_id <> v_uid THEN RAISE EXCEPTION 'Idempotency actor mismatch' USING ERRCODE = 'insufficient_privilege'; END IF;
    RETURN v_uid;
  ELSIF COALESCE(auth.jwt() ->> 'role', '') = 'service_role' AND p_user_id IS NOT NULL THEN
    RETURN p_user_id;
  END IF;
  RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_idempotency_key(
  p_key TEXT,
  p_operation TEXT DEFAULT 'server_action',
  p_user_id UUID DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid UUID := public._resolve_idem_actor(p_user_id);
  v_key TEXT := btrim(COALESCE(p_key, ''));
  v_op TEXT := btrim(COALESCE(p_operation, 'server_action'));
  v_existing public.idempotency_records%ROWTYPE;
BEGIN
  IF char_length(v_key) < 8 OR char_length(v_key) > 128 THEN RAISE EXCEPTION 'Invalid idempotency key length' USING ERRCODE = 'check_violation'; END IF;
  IF char_length(v_op) < 2 OR char_length(v_op) > 80 THEN RAISE EXCEPTION 'Invalid idempotency operation' USING ERRCODE = 'check_violation'; END IF;

  PERFORM pg_advisory_xact_lock(hashtext('idem_rec:' || v_key));
  SELECT * INTO v_existing FROM public.idempotency_records WHERE key = v_key FOR UPDATE;
  IF FOUND THEN
    IF v_existing.user_id <> v_uid THEN RAISE EXCEPTION 'Idempotency key belongs to another account' USING ERRCODE = 'insufficient_privilege'; END IF;
    IF v_existing.operation <> v_op THEN RAISE EXCEPTION 'Idempotency key operation mismatch' USING ERRCODE = 'unique_violation'; END IF;
    IF v_existing.status = 'completed' THEN RETURN jsonb_build_object('state', 'completed', 'response_payload', v_existing.response_payload); END IF;
    IF v_existing.updated_at >= now() - interval '60 seconds' THEN RETURN jsonb_build_object('state', 'in_progress'); END IF;
    UPDATE public.idempotency_records SET updated_at = now() WHERE key = v_key;
    RETURN jsonb_build_object('state', 'claimed');
  END IF;

  INSERT INTO public.idempotency_records (key, user_id, operation, status) VALUES (v_key, v_uid, v_op, 'in_progress');
  RETURN jsonb_build_object('state', 'claimed');
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_idempotency_key(p_key TEXT, p_response_payload JSONB, p_user_id UUID DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid UUID := public._resolve_idem_actor(p_user_id); v_key TEXT := btrim(COALESCE(p_key, ''));
BEGIN
  UPDATE public.idempotency_records SET status = 'completed', response_payload = p_response_payload, updated_at = now() WHERE key = v_key AND user_id = v_uid;
END;
$$;

CREATE OR REPLACE FUNCTION public.release_idempotency_key(p_key TEXT, p_user_id UUID DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid UUID := public._resolve_idem_actor(p_user_id); v_key TEXT := btrim(COALESCE(p_key, ''));
BEGIN
  DELETE FROM public.idempotency_records WHERE key = v_key AND user_id = v_uid AND status = 'in_progress';
END;
$$;

-- =============================================================================
-- 4. Upgrade Payment UTR & Subscription RPCs with Idempotency Key Support
-- =============================================================================
DROP FUNCTION IF EXISTS public.rpc_submit_manual_upi_utr(UUID, TEXT);
CREATE OR REPLACE FUNCTION public.rpc_submit_manual_upi_utr(p_payment_id UUID, p_utr TEXT, p_idempotency_key TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid UUID; v_utr TEXT; v_idem TEXT := NULLIF(btrim(COALESCE(p_idempotency_key, '')), '');
  v_payment public.payments%ROWTYPE; v_order public.orders%ROWTYPE; v_allow_resubmission BOOLEAN;
BEGIN
  IF NOT public.is_active_user() THEN RAISE EXCEPTION 'Authenticated active user required to submit UTR' USING ERRCODE = 'insufficient_privilege'; END IF;
  v_uid := auth.uid(); v_utr := btrim(COALESCE(p_utr, ''));
  IF v_utr !~ '^\d{12}$' THEN RAISE EXCEPTION 'UTR must be an exact 12-digit numeric reference' USING ERRCODE = 'check_violation'; END IF;
  IF v_idem IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('pay_idem:' || v_idem));
    SELECT p.* INTO v_payment FROM public.payments p WHERE p.idempotency_key = v_idem;
    IF FOUND THEN
      SELECT * INTO v_order FROM public.orders WHERE id = v_payment.order_id;
      IF v_order.customer_id <> v_uid THEN RAISE EXCEPTION 'Idempotency key belongs to another account' USING ERRCODE = 'insufficient_privilege'; END IF;
      RETURN jsonb_build_object('payment_id', v_payment.id, 'order_id', v_order.id, 'payment_status', v_payment.status,
        'order_status', v_order.status, 'submitted_utr', v_payment.submitted_utr, 'utr_submitted_at', v_payment.utr_submitted_at);
    END IF;
  END IF;

  SELECT * INTO v_payment FROM public.payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment % not found', p_payment_id USING ERRCODE = 'check_violation'; END IF;
  SELECT * INTO v_order FROM public.orders WHERE id = v_payment.order_id FOR UPDATE;
  IF v_order.customer_id <> v_uid THEN RAISE EXCEPTION 'Caller does not own order for payment %', p_payment_id USING ERRCODE = 'insufficient_privilege'; END IF;
  IF v_order.status <> 'awaiting_payment'::public.order_status THEN RAISE EXCEPTION 'Cannot submit UTR when order status is %', v_order.status USING ERRCODE = 'check_violation'; END IF;
  IF v_payment.method_type <> 'manual_upi'::public.payment_method_type THEN RAISE EXCEPTION 'UTR submission applies only to manual_upi payments' USING ERRCODE = 'check_violation'; END IF;
  IF v_payment.expires_at IS NOT NULL AND now() > v_payment.expires_at THEN RAISE EXCEPTION 'Payment initiation window has expired' USING ERRCODE = 'check_violation'; END IF;

  v_allow_resubmission := public._get_runtime_config_bool('ops.allow_rejected_utr_resubmission', false);
  IF NOT (v_payment.status = 'initiated'::public.manual_upi_status OR (v_payment.status = 'rejected'::public.manual_upi_status AND v_allow_resubmission)) THEN
    RAISE EXCEPTION 'Cannot submit UTR when payment status is %', v_payment.status USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM public.payments p WHERE p.submitted_utr = v_utr AND p.status <> 'rejected'::public.manual_upi_status AND p.id <> v_payment.id) THEN
    RAISE EXCEPTION 'UTR % has already been submitted on another active payment', v_utr USING ERRCODE = 'unique_violation';
  END IF;

  UPDATE public.payments
  SET submitted_utr = v_utr, utr_submitted_at = now(), status = 'submitted'::public.manual_upi_status, idempotency_key = COALESCE(v_idem, idempotency_key)
  WHERE id = v_payment.id RETURNING * INTO v_payment;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (v_uid, 'customer', 'manual_upi.utr_submitted', 'payments', v_payment.id::TEXT, jsonb_build_object('order_id', v_order.id, 'utr_last4', right(v_utr, 4), 'status', v_payment.status));
  INSERT INTO public.notification_outbox (channel, recipient, template_key, payload, idempotency_key)
  VALUES ('telegram', 'admin_ops', 'admin_manual_upi_verification_needed', jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number, 'payment_id', v_payment.id, 'amount_paise', v_payment.amount_paise), format('utr-submit:%s:%s', v_payment.id, v_utr))
  ON CONFLICT (idempotency_key) DO NOTHING;

  RETURN jsonb_build_object('payment_id', v_payment.id, 'order_id', v_order.id, 'payment_status', v_payment.status,
    'order_status', v_order.status, 'submitted_utr', v_payment.submitted_utr, 'utr_submitted_at', v_payment.utr_submitted_at);
END;
$$;

DROP FUNCTION IF EXISTS public.create_tiffin_subscription(uuid, uuid, date);
CREATE OR REPLACE FUNCTION public.create_tiffin_subscription(p_plan_id uuid, p_address_id uuid, p_start_date date, p_idempotency_key text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); v_today_ist date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_idem text := NULLIF(btrim(COALESCE(p_idempotency_key, '')), '');
  v_existing public.tiffin_subscriptions%ROWTYPE;
  v_plan record; v_addr_id uuid; v_sub_id uuid; v_sub_num text; v_valid_until date; v_date date; v_i integer;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_user() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF v_idem IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('sub_idem:' || v_idem));
    SELECT * INTO v_existing FROM public.tiffin_subscriptions WHERE idempotency_key = v_idem;
    IF FOUND THEN
      IF v_existing.customer_id <> v_uid THEN RAISE EXCEPTION 'Idempotency key belongs to another account' USING ERRCODE = 'insufficient_privilege'; END IF;
      RETURN jsonb_build_object('subscription_id', v_existing.id, 'subscription_number', v_existing.subscription_number,
        'status', v_existing.status, 'total_paise', v_existing.total_paise, 'max_skips', v_existing.max_skips, 'valid_until', v_existing.valid_until);
    END IF;
  END IF;
  IF p_start_date IS NULL OR p_start_date < v_today_ist OR p_start_date > (v_today_ist + 60) THEN RAISE EXCEPTION 'Start date must be between today and 60 days ahead' USING ERRCODE = 'check_violation'; END IF;
  SELECT tp.id, tp.kitchen_id, tp.meal_slot, tp.meal_credits, tp.price_paise, tp.cutoff_time_ist, tp.service_days, tp.max_skips INTO v_plan
  FROM public.tiffin_plans tp JOIN public.kitchens k ON k.id = tp.kitchen_id JOIN public.localities l ON l.id = k.locality_id
  WHERE tp.id = p_plan_id AND tp.is_active = true AND k.status = 'approved' AND l.is_active = true;
  IF NOT FOUND THEN RAISE EXCEPTION 'Active tiffin plan not found' USING ERRCODE = 'check_violation'; END IF;
  SELECT id INTO v_addr_id FROM public.addresses WHERE id = p_address_id AND profile_id = v_uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Customer address not found' USING ERRCODE = 'insufficient_privilege'; END IF;

  v_valid_until := p_start_date + (v_plan.meal_credits + v_plan.max_skips + 4);
  v_sub_num := 'SUB-' || to_char((now() AT TIME ZONE 'Asia/Kolkata'), 'YYYYMMDD') || '-' || lpad(nextval('public.tiffin_subscription_seq')::text, 4, '0');
  INSERT INTO public.tiffin_subscriptions (
    subscription_number, customer_id, kitchen_id, plan_id, address_id, status,
    total_paise, total_credits, remaining_credits, start_date, skips_used, max_skips, valid_until, idempotency_key
  ) VALUES (
    v_sub_num, v_uid, v_plan.kitchen_id, v_plan.id, v_addr_id, 'awaiting_payment',
    v_plan.price_paise, v_plan.meal_credits, v_plan.meal_credits, p_start_date, 0, v_plan.max_skips, v_valid_until, v_idem
  ) RETURNING id INTO v_sub_id;

  v_date := p_start_date;
  FOR v_i IN 1..v_plan.meal_credits LOOP
    IF v_plan.service_days = 'weekdays_6d' THEN WHILE EXTRACT(ISODOW FROM v_date) = 7 LOOP v_date := v_date + 1; END LOOP; END IF;
    INSERT INTO public.subscription_meal_days (subscription_id, service_date, meal_slot, status, cutoff_at)
    VALUES (v_sub_id, v_date, v_plan.meal_slot, 'scheduled', public.compute_tiffin_meal_cutoff(v_date, v_plan.meal_slot, v_plan.cutoff_time_ist));
    v_date := v_date + 1;
  END LOOP;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (v_uid, 'customer', 'subscription.created', 'tiffin_subscriptions', v_sub_id::text,
    jsonb_build_object('plan_id', v_plan.id, 'total_paise', v_plan.price_paise, 'service_days', v_plan.service_days, 'valid_until', v_valid_until));
  RETURN jsonb_build_object('subscription_id', v_sub_id, 'subscription_number', v_sub_num, 'status', 'awaiting_payment',
    'total_paise', v_plan.price_paise, 'max_skips', v_plan.max_skips, 'valid_until', v_valid_until);
END;
$$;

REVOKE ALL ON FUNCTION public._resolve_idem_actor(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_idempotency_key(TEXT, TEXT, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.complete_idempotency_key(TEXT, JSONB, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.release_idempotency_key(TEXT, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_submit_manual_upi_utr(UUID, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_tiffin_subscription(uuid, uuid, date, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.claim_idempotency_key(TEXT, TEXT, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.complete_idempotency_key(TEXT, JSONB, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.release_idempotency_key(TEXT, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.rpc_submit_manual_upi_utr(UUID, TEXT, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_tiffin_subscription(uuid, uuid, date, text) TO authenticated, service_role;

-- =============================================================================
-- 5. Kitchen Public Cover Image Column & HTTPS Guard (merged from duplicate 00013)
-- =============================================================================
ALTER TABLE public.kitchens
  ADD COLUMN IF NOT EXISTS cover_image_url TEXT;

ALTER TABLE public.kitchens
  DROP CONSTRAINT IF EXISTS chk_kitchens_cover_image_url;

ALTER TABLE public.kitchens
  ADD CONSTRAINT chk_kitchens_cover_image_url
  CHECK (
    cover_image_url IS NULL
    OR (
      cover_image_url ~* '^https://'
      AND position('/kyc/' in lower(cover_image_url)) = 0
      AND char_length(btrim(cover_image_url)) <= 500
    )
  );

