-- 00010_everyday_slots_and_veg_mode.sql
-- Adds Breakfast/Lunch/Dinner 3-slot support, 7-day everyday service_days, skip rollover caps,
-- plan valid_until windows, IST slot cut-offs, and global Pure Veg kitchen flag across onboarding & discovery.

ALTER TABLE public.tiffin_plans
  DROP CONSTRAINT IF EXISTS tiffin_plans_meal_slot_check,
  ADD CONSTRAINT tiffin_plans_meal_slot_check CHECK (meal_slot IN ('breakfast', 'lunch', 'dinner'));

ALTER TABLE public.subscription_meal_days
  DROP CONSTRAINT IF EXISTS subscription_meal_days_meal_slot_check,
  ADD CONSTRAINT subscription_meal_days_meal_slot_check CHECK (meal_slot IN ('breakfast', 'lunch', 'dinner'));

ALTER TABLE public.kitchens ADD COLUMN IF NOT EXISTS is_pure_veg boolean NOT NULL DEFAULT false;
ALTER TABLE public.chef_onboarding_applications ADD COLUMN IF NOT EXISTS is_pure_veg boolean NOT NULL DEFAULT false;

ALTER TABLE public.tiffin_plans
  ADD COLUMN IF NOT EXISTS service_days text NOT NULL DEFAULT 'everyday',
  ADD COLUMN IF NOT EXISTS max_skips integer NOT NULL DEFAULT 2;

UPDATE public.tiffin_plans
SET weekly_menu = weekly_menu || jsonb_build_object('sun', COALESCE(weekly_menu->>'sat', 'Chef Special Homestyle Thali'))
WHERE NOT (weekly_menu ? 'sun');

ALTER TABLE public.tiffin_plans
  DROP CONSTRAINT IF EXISTS tiffin_plans_service_days_check,
  DROP CONSTRAINT IF EXISTS tiffin_plans_max_skips_check,
  DROP CONSTRAINT IF EXISTS tiffin_plans_weekly_menu_check,
  ADD CONSTRAINT tiffin_plans_service_days_check CHECK (service_days IN ('everyday', 'weekdays_6d')),
  ADD CONSTRAINT tiffin_plans_max_skips_check CHECK (max_skips >= 0 AND max_skips <= 15),
  ADD CONSTRAINT tiffin_plans_weekly_menu_check CHECK (
    jsonb_typeof(weekly_menu) = 'object' AND weekly_menu ?& ARRAY['mon', 'tue', 'wed', 'thu', 'fri', 'sat']
    AND (service_days = 'weekdays_6d' OR weekly_menu ? 'sun')
  );

ALTER TABLE public.tiffin_subscriptions
  ADD COLUMN IF NOT EXISTS skips_used integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_skips integer NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS valid_until date;

UPDATE public.tiffin_subscriptions SET valid_until = start_date + (total_credits + max_skips + 4) WHERE valid_until IS NULL;

ALTER TABLE public.tiffin_subscriptions
  ALTER COLUMN valid_until SET NOT NULL,
  DROP CONSTRAINT IF EXISTS tiffin_subscriptions_skips_used_check,
  DROP CONSTRAINT IF EXISTS tiffin_subscriptions_max_skips_check,
  DROP CONSTRAINT IF EXISTS tiffin_subscriptions_skips_cap_check,
  ADD CONSTRAINT tiffin_subscriptions_skips_used_check CHECK (skips_used >= 0),
  ADD CONSTRAINT tiffin_subscriptions_max_skips_check CHECK (max_skips >= 0 AND max_skips <= 15),
  ADD CONSTRAINT tiffin_subscriptions_skips_cap_check CHECK (skips_used <= max_skips);

CREATE OR REPLACE FUNCTION public.compute_tiffin_meal_cutoff(p_service_date date, p_meal_slot text, p_plan_cutoff time DEFAULT NULL)
RETURNS timestamptz LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE
    WHEN p_meal_slot = 'breakfast' THEN ((p_service_date - 1)::timestamp + CASE WHEN p_plan_cutoff IS NOT NULL AND p_plan_cutoff >= time '12:00:00' THEN p_plan_cutoff ELSE time '20:00:00' END) AT TIME ZONE 'Asia/Kolkata'
    WHEN p_meal_slot = 'dinner' THEN (p_service_date::timestamp + CASE WHEN p_plan_cutoff IS NOT NULL AND p_plan_cutoff <> time '09:00:00' THEN p_plan_cutoff ELSE time '16:00:00' END) AT TIME ZONE 'Asia/Kolkata'
    ELSE (p_service_date::timestamp + COALESCE(p_plan_cutoff, time '09:00:00')) AT TIME ZONE 'Asia/Kolkata'
  END;
$$;

CREATE OR REPLACE FUNCTION public.create_tiffin_subscription(p_plan_id uuid, p_address_id uuid, p_start_date date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); v_today_ist date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_plan record; v_addr_id uuid; v_sub_id uuid; v_sub_num text; v_valid_until date; v_date date; v_i integer;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_user() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege'; END IF;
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
    total_paise, total_credits, remaining_credits, start_date, skips_used, max_skips, valid_until
  ) VALUES (
    v_sub_num, v_uid, v_plan.kitchen_id, v_plan.id, v_addr_id, 'awaiting_payment',
    v_plan.price_paise, v_plan.meal_credits, v_plan.meal_credits, p_start_date, 0, v_plan.max_skips, v_valid_until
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

CREATE OR REPLACE FUNCTION public.toggle_subscription_meal_skip(p_meal_day_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); v_day record; v_sub record; v_plan record;
  v_max_date date; v_next_date date; v_rollover_id uuid; v_trailing record; v_next_skips integer;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_user() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege'; END IF;
  SELECT * INTO v_day FROM public.subscription_meal_days WHERE id = p_meal_day_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Meal day not found' USING ERRCODE = 'check_violation'; END IF;
  SELECT * INTO v_sub FROM public.tiffin_subscriptions WHERE id = v_day.subscription_id FOR UPDATE;
  IF v_sub.customer_id <> v_uid THEN RAISE EXCEPTION 'Forbidden meal day access' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF v_sub.status <> 'active' THEN RAISE EXCEPTION 'Only active subscriptions can skip meals' USING ERRCODE = 'check_violation'; END IF;
  IF now() >= v_day.cutoff_at THEN RAISE EXCEPTION 'Cut-off time has passed for this meal' USING ERRCODE = 'check_violation'; END IF;
  SELECT service_days, cutoff_time_ist INTO v_plan FROM public.tiffin_plans WHERE id = v_sub.plan_id;
  IF v_day.status = 'scheduled' THEN
    IF v_sub.skips_used >= v_sub.max_skips THEN RAISE EXCEPTION 'SKIP_LIMIT_REACHED: Maximum skip allowance (% of %) reached', v_sub.skips_used, v_sub.max_skips USING ERRCODE = 'check_violation'; END IF;
    SELECT COALESCE(MAX(service_date), v_day.service_date) INTO v_max_date FROM public.subscription_meal_days WHERE subscription_id = v_sub.id;
    v_next_date := v_max_date + 1;
    IF v_plan.service_days = 'weekdays_6d' THEN WHILE EXTRACT(ISODOW FROM v_next_date) = 7 LOOP v_next_date := v_next_date + 1; END LOOP; END IF;
    IF v_next_date > v_sub.valid_until THEN RAISE EXCEPTION 'PLAN_VALIDITY_EXCEEDED: Rollover date % exceeds valid_until %', v_next_date, v_sub.valid_until USING ERRCODE = 'check_violation'; END IF;
    v_next_skips := v_sub.skips_used + 1;
    UPDATE public.subscription_meal_days SET status = 'skipped', skipped_at = now() WHERE id = v_day.id;
    UPDATE public.tiffin_subscriptions SET skips_used = v_next_skips WHERE id = v_sub.id;
    INSERT INTO public.subscription_meal_days (subscription_id, service_date, meal_slot, status, cutoff_at)
    VALUES (v_sub.id, v_next_date, v_day.meal_slot, 'scheduled', public.compute_tiffin_meal_cutoff(v_next_date, v_day.meal_slot, v_plan.cutoff_time_ist)) RETURNING id INTO v_rollover_id;
    INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
    VALUES (v_uid, 'customer', 'subscription.meal_skipped', 'subscription_meal_days', v_day.id::text, jsonb_build_object('rollover_service_date', v_next_date, 'skips_used', v_next_skips, 'max_skips', v_sub.max_skips));
    RETURN jsonb_build_object('meal_day_id', v_day.id, 'new_status', 'skipped', 'rollover_meal_day_id', v_rollover_id, 'rollover_service_date', v_next_date, 'skips_used', v_next_skips, 'max_skips', v_sub.max_skips);
  ELSIF v_day.status = 'skipped' THEN
    SELECT id, service_date INTO v_trailing FROM public.subscription_meal_days
    WHERE subscription_id = v_sub.id AND status = 'scheduled' AND service_date > v_day.service_date ORDER BY service_date DESC LIMIT 1 FOR UPDATE;
    IF FOUND THEN DELETE FROM public.subscription_meal_days WHERE id = v_trailing.id; END IF;
    v_next_skips := GREATEST(0, v_sub.skips_used - 1);
    UPDATE public.subscription_meal_days SET status = 'scheduled', skipped_at = NULL WHERE id = v_day.id;
    UPDATE public.tiffin_subscriptions SET skips_used = v_next_skips WHERE id = v_sub.id;
    INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
    VALUES (v_uid, 'customer', 'subscription.meal_restored', 'subscription_meal_days', v_day.id::text, jsonb_build_object('removed_rollover_date', v_trailing.service_date, 'skips_used', v_next_skips));
    RETURN jsonb_build_object('meal_day_id', v_day.id, 'new_status', 'scheduled', 'removed_rollover_date', v_trailing.service_date, 'skips_used', v_next_skips, 'max_skips', v_sub.max_skips);
  END IF;
  RAISE EXCEPTION 'Only scheduled or skipped meals can be updated' USING ERRCODE = 'check_violation';
END;
$$;

DROP FUNCTION IF EXISTS public.upsert_and_submit_chef_application(text, uuid, text, double precision, double precision, numeric, text, text, jsonb, jsonb, boolean);
CREATE OR REPLACE FUNCTION public.upsert_and_submit_chef_application(
  p_kitchen_name text, p_locality_id uuid, p_address_line text, p_latitude double precision, p_longitude double precision,
  p_delivery_radius_km numeric, p_fssai_number text, p_cuisine_summary text, p_guidelines_checklist jsonb,
  p_kyc_doc_keys jsonb DEFAULT '{}'::jsonb, p_submit boolean DEFAULT true, p_is_pure_veg boolean DEFAULT false
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); v_existing_status text; v_fssai text := btrim(COALESCE(p_fssai_number, ''));
  v_docs jsonb := COALESCE(p_kyc_doc_keys, '{}'::jsonb); v_all_accepted boolean; v_next_status text; v_app_id uuid; v_pure_veg boolean := COALESCE(p_is_pure_veg, false);
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_user() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege'; END IF;
  SELECT status INTO v_existing_status FROM public.chef_onboarding_applications WHERE user_id = v_uid FOR UPDATE;
  IF FOUND AND v_existing_status IN ('submitted', 'approved') THEN RAISE EXCEPTION 'Submitted or approved application cannot be edited' USING ERRCODE = 'check_violation'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.localities WHERE id = p_locality_id AND is_active = true) THEN RAISE EXCEPTION 'Selected service locality is unavailable' USING ERRCODE = 'check_violation'; END IF;
  IF v_fssai !~ '^\d{14}$' THEN RAISE EXCEPTION 'FSSAI registration number must be 14 digits' USING ERRCODE = 'check_violation'; END IF;
  v_all_accepted := COALESCE((p_guidelines_checklist->>'kitchenHygiene')::boolean, false) AND COALESCE((p_guidelines_checklist->>'fssaiCompliance')::boolean, false)
    AND COALESCE((p_guidelines_checklist->>'leakProofPackaging')::boolean, false) AND COALESCE((p_guidelines_checklist->>'slotReadiness')::boolean, false) AND COALESCE((p_guidelines_checklist->>'freshCookedOnly')::boolean, false);
  IF p_submit AND NOT v_all_accepted THEN RAISE EXCEPTION 'All hygiene, FSSAI, and packaging guidelines must be accepted' USING ERRCODE = 'check_violation'; END IF;
  v_next_status := CASE WHEN p_submit THEN 'submitted' ELSE 'draft' END;
  INSERT INTO public.chef_onboarding_applications (
    user_id, kitchen_name, locality_id, address_line, latitude, longitude, delivery_radius_km, fssai_number, cuisine_summary, is_pure_veg, guidelines_checklist, guidelines_accepted_at, kyc_doc_keys, status, admin_note
  ) VALUES (
    v_uid, btrim(p_kitchen_name), p_locality_id, btrim(p_address_line), p_latitude, p_longitude, p_delivery_radius_km, v_fssai, btrim(p_cuisine_summary), v_pure_veg, p_guidelines_checklist, CASE WHEN v_all_accepted THEN now() ELSE NULL END, v_docs, v_next_status, NULL
  ) ON CONFLICT (user_id) DO UPDATE SET
    kitchen_name = EXCLUDED.kitchen_name, locality_id = EXCLUDED.locality_id, address_line = EXCLUDED.address_line, latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude, delivery_radius_km = EXCLUDED.delivery_radius_km,
    fssai_number = EXCLUDED.fssai_number, cuisine_summary = EXCLUDED.cuisine_summary, is_pure_veg = EXCLUDED.is_pure_veg, guidelines_checklist = EXCLUDED.guidelines_checklist, guidelines_accepted_at = EXCLUDED.guidelines_accepted_at,
    kyc_doc_keys = EXCLUDED.kyc_doc_keys, status = EXCLUDED.status, admin_note = NULL, updated_at = now()
  RETURNING id INTO v_app_id;
  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (v_uid, 'customer', CASE WHEN p_submit THEN 'chef_application.submitted' ELSE 'chef_application.draft_saved' END, 'chef_onboarding_applications', v_app_id::text, jsonb_build_object('status', v_next_status, 'locality_id', p_locality_id, 'is_pure_veg', v_pure_veg));
  RETURN jsonb_build_object('application_id', v_app_id, 'status', v_next_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.review_chef_application(p_application_id uuid, p_decision text, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin uuid := auth.uid(); v_app record; v_note text := NULLIF(btrim(COALESCE(p_note, '')), ''); v_kitchen_id uuid; v_base_slug text; v_slug text;
BEGIN
  IF v_admin IS NULL OR NOT public.is_admin_aal2() THEN RAISE EXCEPTION 'Admin AAL2 MFA required' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF p_decision NOT IN ('approved', 'changes_requested', 'rejected') THEN RAISE EXCEPTION 'Invalid review decision' USING ERRCODE = 'check_violation'; END IF;
  SELECT * INTO v_app FROM public.chef_onboarding_applications WHERE id = p_application_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Application not found' USING ERRCODE = 'check_violation'; END IF;
  IF v_app.status <> 'submitted' THEN RAISE EXCEPTION 'Application must be in submitted state' USING ERRCODE = 'check_violation'; END IF;
  IF p_decision <> 'approved' AND (v_note IS NULL OR char_length(v_note) < 3) THEN RAISE EXCEPTION 'Feedback note of at least 3 characters is required' USING ERRCODE = 'check_violation'; END IF;
  IF p_decision = 'approved' THEN
    SELECT id INTO v_kitchen_id FROM public.kitchens WHERE owner_profile_id = v_app.user_id ORDER BY created_at ASC LIMIT 1 FOR UPDATE;
    IF v_kitchen_id IS NULL THEN
      v_base_slug := COALESCE(NULLIF(rtrim(trim(both '-' from regexp_replace(lower(v_app.kitchen_name), '[^a-z0-9]+', '-', 'g')), '-'), ''), 'kitchen');
      v_slug := left(v_base_slug, 60) || '-' || substr(replace(v_app.id::text, '-', ''), 1, 8);
      INSERT INTO public.kitchens (owner_profile_id, locality_id, slug, display_name, description, fssai_number, is_pure_veg, status, is_accepting_orders, approved_by, approved_at, latitude, longitude, delivery_radius_km)
      VALUES (v_app.user_id, v_app.locality_id, v_slug, v_app.kitchen_name, v_app.cuisine_summary, v_app.fssai_number, v_app.is_pure_veg, 'approved', true, v_admin, now(), v_app.latitude, v_app.longitude, v_app.delivery_radius_km) RETURNING id INTO v_kitchen_id;
    ELSE
      UPDATE public.kitchens SET status = 'approved', is_accepting_orders = true, approved_by = v_admin, approved_at = now(), locality_id = v_app.locality_id,
        fssai_number = v_app.fssai_number, is_pure_veg = v_app.is_pure_veg, latitude = v_app.latitude, longitude = v_app.longitude, delivery_radius_km = v_app.delivery_radius_km WHERE id = v_kitchen_id;
    END IF;
    INSERT INTO public.user_roles (profile_id, role, granted_by) VALUES (v_app.user_id, 'chef'::public.user_role, v_admin) ON CONFLICT (profile_id, role) WHERE revoked_at IS NULL DO NOTHING;
  END IF;
  UPDATE public.chef_onboarding_applications SET status = p_decision, admin_note = v_note, reviewed_by = v_admin, reviewed_at = now(), created_kitchen_id = COALESCE(v_kitchen_id, created_kitchen_id), updated_at = now() WHERE id = v_app.id;
  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (v_admin, 'admin', 'chef_application.reviewed', 'chef_onboarding_applications', v_app.id::text, jsonb_build_object('decision', p_decision, 'created_kitchen_id', v_kitchen_id, 'note', v_note, 'is_pure_veg', v_app.is_pure_veg));
  RETURN jsonb_build_object('application_id', v_app.id, 'status', p_decision, 'created_kitchen_id', v_kitchen_id);
END;
$$;

DROP FUNCTION IF EXISTS public.list_nearby_active_kitchens(double precision, double precision, integer);
CREATE OR REPLACE FUNCTION public.list_nearby_active_kitchens(p_lat double precision, p_lng double precision, p_limit integer DEFAULT 30)
RETURNS TABLE (
  id uuid, slug text, display_name text, description text, locality_id uuid, locality_name text, is_accepting_orders boolean,
  is_pure_veg boolean, fssai_number text, latitude double precision, longitude double precision, delivery_radius_km numeric, distance_km numeric
) LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public, extensions AS $$
DECLARE v_limit integer; v_origin geography;
BEGIN
  IF p_lat IS NULL OR p_lng IS NULL OR p_lat < -90 OR p_lat > 90 OR p_lng < -180 OR p_lng > 180 THEN RAISE EXCEPTION 'Coordinates out of bounds (lat: %, lng: %)', p_lat, p_lng USING ERRCODE = 'check_violation'; END IF;
  v_limit := LEAST(GREATEST(COALESCE(p_limit, 30), 1), 100); v_origin := ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography;
  RETURN QUERY SELECT k.id, k.slug, k.display_name, k.description, k.locality_id, l.name, k.is_accepting_orders,
    k.is_pure_veg, k.fssai_number, k.latitude, k.longitude, k.delivery_radius_km, ROUND((ST_Distance(k.location, v_origin) / 1000.0)::numeric, 2)
  FROM public.kitchens k JOIN public.localities l ON l.id = k.locality_id
  WHERE k.status = 'approved' AND l.is_active = true AND k.location IS NOT NULL AND ST_DWithin(k.location, v_origin, (k.delivery_radius_km * 1000.0)::double precision)
  ORDER BY 13 ASC, k.is_accepting_orders DESC, k.display_name ASC LIMIT v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.compute_tiffin_meal_cutoff(date, text, time) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.compute_tiffin_meal_cutoff(date, text, time) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.upsert_and_submit_chef_application(text, uuid, text, double precision, double precision, numeric, text, text, jsonb, jsonb, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_and_submit_chef_application(text, uuid, text, double precision, double precision, numeric, text, text, jsonb, jsonb, boolean, boolean) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.list_nearby_active_kitchens(double precision, double precision, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_nearby_active_kitchens(double precision, double precision, integer) TO anon, authenticated, service_role;
