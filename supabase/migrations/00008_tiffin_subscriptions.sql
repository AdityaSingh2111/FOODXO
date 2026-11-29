-- 00008_tiffin_subscriptions.sql
-- Implements Tiffin Subscription Engine: tables, least-privilege RLS, and atomic SECURITY DEFINER RPCs.

CREATE SEQUENCE IF NOT EXISTS public.tiffin_subscription_seq START 1;

CREATE TABLE IF NOT EXISTS public.tiffin_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kitchen_id uuid NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 100),
  plan_type text NOT NULL CHECK (plan_type IN ('trial_3d', 'weekly_6d', 'monthly_24d')),
  meal_slot text NOT NULL CHECK (meal_slot IN ('lunch', 'dinner')),
  dietary_type text NOT NULL CHECK (dietary_type IN ('veg', 'egg', 'non_veg')),
  meal_credits integer NOT NULL CHECK (meal_credits > 0 AND meal_credits <= 60),
  price_paise integer NOT NULL CHECK (price_paise > 0),
  cutoff_time_ist time NOT NULL DEFAULT '09:00:00',
  weekly_menu jsonb NOT NULL CHECK (
    jsonb_typeof(weekly_menu) = 'object'
    AND weekly_menu ?& ARRAY['mon', 'tue', 'wed', 'thu', 'fri', 'sat']
  ),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tiffin_plans_kitchen_active ON public.tiffin_plans (kitchen_id, is_active);

CREATE TABLE IF NOT EXISTS public.tiffin_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_number text NOT NULL UNIQUE CHECK (char_length(btrim(subscription_number)) >= 4),
  customer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  kitchen_id uuid NOT NULL REFERENCES public.kitchens(id) ON DELETE RESTRICT,
  plan_id uuid NOT NULL REFERENCES public.tiffin_plans(id) ON DELETE RESTRICT,
  address_id uuid NOT NULL REFERENCES public.addresses(id) ON DELETE RESTRICT,
  status text NOT NULL CHECK (status IN ('awaiting_payment', 'payment_submitted', 'active', 'paused', 'completed', 'cancelled')),
  total_paise integer NOT NULL CHECK (total_paise > 0),
  total_credits integer NOT NULL CHECK (total_credits > 0),
  remaining_credits integer NOT NULL CHECK (remaining_credits >= 0 AND remaining_credits <= total_credits),
  start_date date NOT NULL,
  upi_utr text NULL CHECK (upi_utr IS NULL OR upi_utr ~ '^\d{12}$'),
  payment_submitted_at timestamptz NULL,
  verified_by uuid NULL REFERENCES auth.users(id),
  verified_at timestamptz NULL,
  admin_note text NULL CHECK (admin_note IS NULL OR char_length(btrim(admin_note)) <= 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_tiffin_subscriptions_upi_utr
  ON public.tiffin_subscriptions (upi_utr) WHERE upi_utr IS NOT NULL AND status <> 'awaiting_payment';
CREATE INDEX IF NOT EXISTS idx_tiffin_subscriptions_customer ON public.tiffin_subscriptions (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tiffin_subscriptions_kitchen ON public.tiffin_subscriptions (kitchen_id, status);
CREATE INDEX IF NOT EXISTS idx_tiffin_subscriptions_payment_queue
  ON public.tiffin_subscriptions (status, payment_submitted_at) WHERE status = 'payment_submitted';

CREATE TABLE IF NOT EXISTS public.subscription_meal_days (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES public.tiffin_subscriptions(id) ON DELETE CASCADE,
  service_date date NOT NULL,
  meal_slot text NOT NULL CHECK (meal_slot IN ('lunch', 'dinner')),
  status text NOT NULL CHECK (status IN ('scheduled', 'skipped', 'delivered', 'cancelled')),
  cutoff_at timestamptz NOT NULL,
  skipped_at timestamptz NULL,
  CONSTRAINT uq_subscription_meal_days_sub_date_slot UNIQUE (subscription_id, service_date, meal_slot)
);
CREATE INDEX IF NOT EXISTS idx_subscription_meal_days_sub_date ON public.subscription_meal_days (subscription_id, service_date ASC);

ALTER TABLE public.tiffin_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tiffin_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_meal_days ENABLE ROW LEVEL SECURITY;

CREATE POLICY tiffin_plans_select_policy ON public.tiffin_plans FOR SELECT USING (
  (is_active = true AND EXISTS (
    SELECT 1 FROM public.kitchens k JOIN public.localities l ON l.id = k.locality_id
    WHERE k.id = kitchen_id AND k.status = 'approved' AND l.is_active = true
  ))
  OR (public.has_active_role('chef'::public.user_role) AND EXISTS (
    SELECT 1 FROM public.kitchens k WHERE k.id = kitchen_id AND k.owner_profile_id = auth.uid()
  )) OR public.is_admin_aal2()
);

CREATE POLICY tiffin_plans_write_policy ON public.tiffin_plans FOR ALL
  USING ((public.has_active_role('chef'::public.user_role) AND EXISTS (
    SELECT 1 FROM public.kitchens k WHERE k.id = kitchen_id AND k.owner_profile_id = auth.uid()
  )) OR public.is_admin_aal2())
  WITH CHECK ((public.has_active_role('chef'::public.user_role) AND EXISTS (
    SELECT 1 FROM public.kitchens k WHERE k.id = kitchen_id AND k.owner_profile_id = auth.uid()
  )) OR public.is_admin_aal2());

CREATE POLICY tiffin_subscriptions_select_policy ON public.tiffin_subscriptions FOR SELECT USING (
  (customer_id = auth.uid() AND public.is_active_user())
  OR (public.has_active_role('chef'::public.user_role) AND EXISTS (
    SELECT 1 FROM public.kitchens k WHERE k.id = kitchen_id AND k.owner_profile_id = auth.uid()
  )) OR public.is_admin_aal2()
);

CREATE POLICY subscription_meal_days_select_policy ON public.subscription_meal_days FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM public.tiffin_subscriptions ts
    WHERE ts.id = subscription_id AND (
      (ts.customer_id = auth.uid() AND public.is_active_user())
      OR (public.has_active_role('chef'::public.user_role) AND EXISTS (
        SELECT 1 FROM public.kitchens k WHERE k.id = ts.kitchen_id AND k.owner_profile_id = auth.uid()
      )) OR public.is_admin_aal2()
    )
  )
);

GRANT SELECT ON public.tiffin_plans TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.tiffin_plans TO authenticated;
GRANT SELECT ON public.tiffin_subscriptions, public.subscription_meal_days TO authenticated;
GRANT ALL ON public.tiffin_plans, public.tiffin_subscriptions, public.subscription_meal_days TO service_role;

CREATE OR REPLACE FUNCTION public.create_tiffin_subscription(p_plan_id uuid, p_address_id uuid, p_start_date date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_today_ist date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_plan record;
  v_addr_id uuid;
  v_sub_id uuid;
  v_sub_num text;
  v_date date;
  v_i integer;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_user() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF p_start_date IS NULL OR p_start_date < v_today_ist OR p_start_date > (v_today_ist + 60) THEN
    RAISE EXCEPTION 'Start date must be between today and 60 days ahead' USING ERRCODE = 'check_violation';
  END IF;
  SELECT tp.id, tp.kitchen_id, tp.meal_slot, tp.meal_credits, tp.price_paise, tp.cutoff_time_ist INTO v_plan
  FROM public.tiffin_plans tp JOIN public.kitchens k ON k.id = tp.kitchen_id JOIN public.localities l ON l.id = k.locality_id
  WHERE tp.id = p_plan_id AND tp.is_active = true AND k.status = 'approved' AND l.is_active = true;
  IF NOT FOUND THEN RAISE EXCEPTION 'Active tiffin plan not found' USING ERRCODE = 'check_violation'; END IF;
  SELECT id INTO v_addr_id FROM public.addresses WHERE id = p_address_id AND profile_id = v_uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Customer address not found' USING ERRCODE = 'insufficient_privilege'; END IF;

  v_sub_num := 'SUB-' || to_char((now() AT TIME ZONE 'Asia/Kolkata'), 'YYYYMMDD') || '-' || lpad(nextval('public.tiffin_subscription_seq')::text, 4, '0');
  INSERT INTO public.tiffin_subscriptions (
    subscription_number, customer_id, kitchen_id, plan_id, address_id,
    status, total_paise, total_credits, remaining_credits, start_date
  ) VALUES (
    v_sub_num, v_uid, v_plan.kitchen_id, v_plan.id, v_addr_id,
    'awaiting_payment', v_plan.price_paise, v_plan.meal_credits, v_plan.meal_credits, p_start_date
  ) RETURNING id INTO v_sub_id;

  v_date := p_start_date;
  FOR v_i IN 1..v_plan.meal_credits LOOP
    WHILE EXTRACT(ISODOW FROM v_date) = 7 LOOP v_date := v_date + 1; END LOOP;
    INSERT INTO public.subscription_meal_days (subscription_id, service_date, meal_slot, status, cutoff_at)
    VALUES (v_sub_id, v_date, v_plan.meal_slot, 'scheduled', ((v_date::timestamp + v_plan.cutoff_time_ist) AT TIME ZONE 'Asia/Kolkata'));
    v_date := v_date + 1;
  END LOOP;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (v_uid, 'customer', 'subscription.created', 'tiffin_subscriptions', v_sub_id::text, jsonb_build_object('plan_id', v_plan.id, 'total_paise', v_plan.price_paise));
  RETURN jsonb_build_object('subscription_id', v_sub_id, 'subscription_number', v_sub_num, 'status', 'awaiting_payment', 'total_paise', v_plan.price_paise);
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_subscription_utr(p_subscription_id uuid, p_utr text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sub record;
  v_utr text := btrim(COALESCE(p_utr, ''));
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_user() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege'; END IF;
  SELECT * INTO v_sub FROM public.tiffin_subscriptions WHERE id = p_subscription_id FOR UPDATE;
  IF NOT FOUND OR v_sub.customer_id <> v_uid THEN RAISE EXCEPTION 'Subscription not found for caller' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF v_sub.status <> 'awaiting_payment' THEN RAISE EXCEPTION 'UTR submission only allowed when awaiting payment' USING ERRCODE = 'check_violation'; END IF;
  IF v_utr !~ '^\d{12}$' THEN RAISE EXCEPTION 'UTR must be a 12-digit numeric reference' USING ERRCODE = 'check_violation'; END IF;
  IF EXISTS (SELECT 1 FROM public.payments WHERE submitted_utr = v_utr AND status <> 'rejected') THEN
    RAISE EXCEPTION 'Duplicate UTR reference' USING ERRCODE = 'unique_violation';
  END IF;
  UPDATE public.tiffin_subscriptions SET status = 'payment_submitted', upi_utr = v_utr, payment_submitted_at = now(), admin_note = NULL WHERE id = v_sub.id;
  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (v_uid, 'customer', 'subscription.utr_submitted', 'tiffin_subscriptions', v_sub.id::text, jsonb_build_object('upi_utr', v_utr));
  RETURN jsonb_build_object('subscription_id', v_sub.id, 'subscription_number', v_sub.subscription_number, 'status', 'payment_submitted', 'upi_utr', v_utr);
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_subscription_payment(p_subscription_id uuid, p_approve boolean, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin uuid := auth.uid();
  v_sub record;
  v_note text := NULLIF(btrim(COALESCE(p_note, '')), '');
  v_next_status text;
BEGIN
  IF v_admin IS NULL OR NOT public.is_admin_aal2() THEN RAISE EXCEPTION 'Admin AAL2 MFA required' USING ERRCODE = 'insufficient_privilege'; END IF;
  SELECT * INTO v_sub FROM public.tiffin_subscriptions WHERE id = p_subscription_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Subscription not found' USING ERRCODE = 'check_violation'; END IF;
  IF v_sub.status <> 'payment_submitted' THEN RAISE EXCEPTION 'Subscription is not awaiting admin verification' USING ERRCODE = 'check_violation'; END IF;
  IF p_approve THEN
    v_next_status := 'active';
    UPDATE public.tiffin_subscriptions SET status = 'active', verified_by = v_admin, verified_at = now(), admin_note = v_note WHERE id = v_sub.id;
  ELSE
    IF v_note IS NULL OR char_length(v_note) < 3 THEN RAISE EXCEPTION 'Rejection reason must be at least 3 characters' USING ERRCODE = 'check_violation'; END IF;
    v_next_status := 'awaiting_payment';
    UPDATE public.tiffin_subscriptions
    SET status = 'awaiting_payment', upi_utr = NULL, payment_submitted_at = NULL, verified_by = v_admin, verified_at = now(), admin_note = v_note
    WHERE id = v_sub.id;
  END IF;
  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (v_admin, 'admin', CASE WHEN p_approve THEN 'subscription.payment_verified' ELSE 'subscription.payment_rejected' END,
    'tiffin_subscriptions', v_sub.id::text, jsonb_build_object('approve', p_approve, 'note', v_note));
  RETURN jsonb_build_object('subscription_id', v_sub.id, 'subscription_number', v_sub.subscription_number, 'status', v_next_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_subscription_meal_skip(p_meal_day_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_day record;
  v_sub record;
  v_max_date date;
  v_next_date date;
  v_cutoff_time time;
  v_rollover_id uuid;
  v_trailing record;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_user() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege'; END IF;
  SELECT * INTO v_day FROM public.subscription_meal_days WHERE id = p_meal_day_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Meal day not found' USING ERRCODE = 'check_violation'; END IF;
  SELECT * INTO v_sub FROM public.tiffin_subscriptions WHERE id = v_day.subscription_id FOR UPDATE;
  IF v_sub.customer_id <> v_uid THEN RAISE EXCEPTION 'Forbidden meal day access' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF v_sub.status <> 'active' THEN RAISE EXCEPTION 'Only active subscriptions can skip meals' USING ERRCODE = 'check_violation'; END IF;
  IF now() >= v_day.cutoff_at THEN RAISE EXCEPTION 'Cut-off time has passed for this meal' USING ERRCODE = 'check_violation'; END IF;

  IF v_day.status = 'scheduled' THEN
    UPDATE public.subscription_meal_days SET status = 'skipped', skipped_at = now() WHERE id = v_day.id;
    SELECT COALESCE(MAX(service_date), v_day.service_date) INTO v_max_date FROM public.subscription_meal_days WHERE subscription_id = v_sub.id;
    v_next_date := v_max_date + 1;
    WHILE EXTRACT(ISODOW FROM v_next_date) = 7 LOOP v_next_date := v_next_date + 1; END LOOP;
    SELECT cutoff_time_ist INTO v_cutoff_time FROM public.tiffin_plans WHERE id = v_sub.plan_id;
    INSERT INTO public.subscription_meal_days (subscription_id, service_date, meal_slot, status, cutoff_at)
    VALUES (v_sub.id, v_next_date, v_day.meal_slot, 'scheduled', ((v_next_date::timestamp + v_cutoff_time) AT TIME ZONE 'Asia/Kolkata'))
    RETURNING id INTO v_rollover_id;
    INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
    VALUES (v_uid, 'customer', 'subscription.meal_skipped', 'subscription_meal_days', v_day.id::text, jsonb_build_object('rollover_service_date', v_next_date));
    RETURN jsonb_build_object('meal_day_id', v_day.id, 'new_status', 'skipped', 'rollover_meal_day_id', v_rollover_id, 'rollover_service_date', v_next_date);
  ELSIF v_day.status = 'skipped' THEN
    SELECT id, service_date INTO v_trailing FROM public.subscription_meal_days
    WHERE subscription_id = v_sub.id AND status = 'scheduled' AND service_date > v_day.service_date ORDER BY service_date DESC LIMIT 1 FOR UPDATE;
    IF FOUND THEN DELETE FROM public.subscription_meal_days WHERE id = v_trailing.id; END IF;
    UPDATE public.subscription_meal_days SET status = 'scheduled', skipped_at = NULL WHERE id = v_day.id;
    INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
    VALUES (v_uid, 'customer', 'subscription.meal_restored', 'subscription_meal_days', v_day.id::text, jsonb_build_object('removed_rollover_date', v_trailing.service_date));
    RETURN jsonb_build_object('meal_day_id', v_day.id, 'new_status', 'scheduled', 'removed_rollover_date', v_trailing.service_date);
  END IF;
  RAISE EXCEPTION 'Only scheduled or skipped meals can be updated' USING ERRCODE = 'check_violation';
END;
$$;

REVOKE ALL ON FUNCTION public.create_tiffin_subscription(uuid, uuid, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_subscription_utr(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.verify_subscription_payment(uuid, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.toggle_subscription_meal_skip(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_tiffin_subscription(uuid, uuid, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.submit_subscription_utr(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.verify_subscription_payment(uuid, boolean, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.toggle_subscription_meal_skip(uuid) TO authenticated, service_role;
