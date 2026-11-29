-- 00009_chef_onboarding_and_prep.sql
-- Self-serve chef onboarding applications, hygiene/FSSAI/packaging sign-off, AAL2 approval RPC,
-- and chef batch prep delivery credit decrement RPC.

CREATE TABLE IF NOT EXISTS public.chef_onboarding_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  kitchen_name text NOT NULL CHECK (char_length(btrim(kitchen_name)) BETWEEN 2 AND 100),
  locality_id uuid NOT NULL REFERENCES public.localities(id) ON DELETE RESTRICT,
  address_line text NOT NULL CHECK (char_length(btrim(address_line)) BETWEEN 5 AND 240),
  latitude double precision NOT NULL CHECK (latitude >= -90 AND latitude <= 90),
  longitude double precision NOT NULL CHECK (longitude >= -180 AND longitude <= 180),
  delivery_radius_km numeric(4,2) NOT NULL DEFAULT 5.0 CHECK (delivery_radius_km > 0 AND delivery_radius_km <= 25),
  fssai_number text NOT NULL CHECK (fssai_number ~ '^\d{14}$'),
  cuisine_summary text NOT NULL CHECK (char_length(btrim(cuisine_summary)) BETWEEN 5 AND 400),
  guidelines_checklist jsonb NOT NULL CHECK (jsonb_typeof(guidelines_checklist) = 'object'),
  guidelines_accepted_at timestamptz NULL,
  kyc_doc_keys jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(kyc_doc_keys) = 'object'),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'changes_requested', 'approved', 'rejected')),
  admin_note text NULL CHECK (admin_note IS NULL OR char_length(btrim(admin_note)) <= 500),
  reviewed_by uuid NULL REFERENCES auth.users(id),
  reviewed_at timestamptz NULL,
  created_kitchen_id uuid NULL REFERENCES public.kitchens(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chef_onboarding_status ON public.chef_onboarding_applications (status, updated_at DESC);

ALTER TABLE public.chef_onboarding_applications ENABLE ROW LEVEL SECURITY;

CREATE POLICY chef_onboarding_select_owner_or_admin ON public.chef_onboarding_applications
  FOR SELECT TO authenticated USING ((user_id = auth.uid() AND public.is_active_user()) OR public.is_admin_aal2());

GRANT SELECT ON public.chef_onboarding_applications TO authenticated;
GRANT ALL ON public.chef_onboarding_applications TO service_role;

CREATE OR REPLACE FUNCTION public.upsert_and_submit_chef_application(
  p_kitchen_name text, p_locality_id uuid, p_address_line text,
  p_latitude double precision, p_longitude double precision,
  p_delivery_radius_km numeric, p_fssai_number text, p_cuisine_summary text,
  p_guidelines_checklist jsonb, p_kyc_doc_keys jsonb DEFAULT '{}'::jsonb, p_submit boolean DEFAULT true
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_existing_status text;
  v_fssai text := btrim(COALESCE(p_fssai_number, ''));
  v_docs jsonb := COALESCE(p_kyc_doc_keys, '{}'::jsonb);
  v_all_accepted boolean;
  v_next_status text;
  v_app_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT status INTO v_existing_status FROM public.chef_onboarding_applications WHERE user_id = v_uid FOR UPDATE;
  IF FOUND AND v_existing_status IN ('submitted', 'approved') THEN
    RAISE EXCEPTION 'Submitted or approved application cannot be edited' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.localities WHERE id = p_locality_id AND is_active = true) THEN
    RAISE EXCEPTION 'Selected service locality is unavailable' USING ERRCODE = 'check_violation';
  END IF;
  IF v_fssai !~ '^\d{14}$' THEN
    RAISE EXCEPTION 'FSSAI registration number must be 14 digits' USING ERRCODE = 'check_violation';
  END IF;

  v_all_accepted :=
    COALESCE((p_guidelines_checklist->>'kitchenHygiene')::boolean, false)
    AND COALESCE((p_guidelines_checklist->>'fssaiCompliance')::boolean, false)
    AND COALESCE((p_guidelines_checklist->>'leakProofPackaging')::boolean, false)
    AND COALESCE((p_guidelines_checklist->>'slotReadiness')::boolean, false)
    AND COALESCE((p_guidelines_checklist->>'freshCookedOnly')::boolean, false);
  IF p_submit AND NOT v_all_accepted THEN
    RAISE EXCEPTION 'All hygiene, FSSAI, and packaging guidelines must be accepted' USING ERRCODE = 'check_violation';
  END IF;

  v_next_status := CASE WHEN p_submit THEN 'submitted' ELSE 'draft' END;
  INSERT INTO public.chef_onboarding_applications (
    user_id, kitchen_name, locality_id, address_line, latitude, longitude, delivery_radius_km,
    fssai_number, cuisine_summary, guidelines_checklist, guidelines_accepted_at, kyc_doc_keys, status, admin_note
  ) VALUES (
    v_uid, btrim(p_kitchen_name), p_locality_id, btrim(p_address_line), p_latitude, p_longitude,
    p_delivery_radius_km, v_fssai, btrim(p_cuisine_summary), p_guidelines_checklist,
    CASE WHEN v_all_accepted THEN now() ELSE NULL END, v_docs, v_next_status, NULL
  ) ON CONFLICT (user_id) DO UPDATE SET
    kitchen_name = EXCLUDED.kitchen_name, locality_id = EXCLUDED.locality_id, address_line = EXCLUDED.address_line,
    latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude, delivery_radius_km = EXCLUDED.delivery_radius_km,
    fssai_number = EXCLUDED.fssai_number, cuisine_summary = EXCLUDED.cuisine_summary,
    guidelines_checklist = EXCLUDED.guidelines_checklist, guidelines_accepted_at = EXCLUDED.guidelines_accepted_at,
    kyc_doc_keys = EXCLUDED.kyc_doc_keys, status = EXCLUDED.status, admin_note = NULL, updated_at = now()
  RETURNING id INTO v_app_id;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (v_uid, 'customer', CASE WHEN p_submit THEN 'chef_application.submitted' ELSE 'chef_application.draft_saved' END,
    'chef_onboarding_applications', v_app_id::text, jsonb_build_object('status', v_next_status, 'locality_id', p_locality_id));
  RETURN jsonb_build_object('application_id', v_app_id, 'status', v_next_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.review_chef_application(p_application_id uuid, p_decision text, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin uuid := auth.uid();
  v_app record;
  v_note text := NULLIF(btrim(COALESCE(p_note, '')), '');
  v_kitchen_id uuid;
  v_base_slug text;
  v_slug text;
BEGIN
  IF v_admin IS NULL OR NOT public.is_admin_aal2() THEN
    RAISE EXCEPTION 'Admin AAL2 MFA required' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_decision NOT IN ('approved', 'changes_requested', 'rejected') THEN
    RAISE EXCEPTION 'Invalid review decision' USING ERRCODE = 'check_violation';
  END IF;
  SELECT * INTO v_app FROM public.chef_onboarding_applications WHERE id = p_application_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Application not found' USING ERRCODE = 'check_violation'; END IF;
  IF v_app.status <> 'submitted' THEN
    RAISE EXCEPTION 'Application must be in submitted state' USING ERRCODE = 'check_violation';
  END IF;
  IF p_decision <> 'approved' AND (v_note IS NULL OR char_length(v_note) < 3) THEN
    RAISE EXCEPTION 'Feedback note of at least 3 characters is required' USING ERRCODE = 'check_violation';
  END IF;

  IF p_decision = 'approved' THEN
    SELECT id INTO v_kitchen_id FROM public.kitchens WHERE owner_profile_id = v_app.user_id ORDER BY created_at ASC LIMIT 1 FOR UPDATE;
    IF v_kitchen_id IS NULL THEN
      v_base_slug := rtrim(trim(both '-' from regexp_replace(lower(v_app.kitchen_name), '[^a-z0-9]+', '-', 'g')), '-');
      IF v_base_slug = '' THEN v_base_slug := 'kitchen'; END IF;
      v_slug := left(v_base_slug, 60) || '-' || substr(replace(v_app.id::text, '-', ''), 1, 8);
      INSERT INTO public.kitchens (
        owner_profile_id, locality_id, slug, display_name, description, fssai_number,
        status, is_accepting_orders, approved_by, approved_at, latitude, longitude, delivery_radius_km
      ) VALUES (
        v_app.user_id, v_app.locality_id, v_slug, v_app.kitchen_name, v_app.cuisine_summary, v_app.fssai_number,
        'approved', true, v_admin, now(), v_app.latitude, v_app.longitude, v_app.delivery_radius_km
      ) RETURNING id INTO v_kitchen_id;
    ELSE
      UPDATE public.kitchens
      SET status = 'approved', is_accepting_orders = true, approved_by = v_admin, approved_at = now(),
        locality_id = v_app.locality_id, fssai_number = v_app.fssai_number,
        latitude = v_app.latitude, longitude = v_app.longitude, delivery_radius_km = v_app.delivery_radius_km
      WHERE id = v_kitchen_id;
    END IF;
    INSERT INTO public.user_roles (profile_id, role, granted_by)
    VALUES (v_app.user_id, 'chef'::public.user_role, v_admin)
    ON CONFLICT (profile_id, role) WHERE revoked_at IS NULL DO NOTHING;
  END IF;

  UPDATE public.chef_onboarding_applications
  SET status = p_decision, admin_note = v_note, reviewed_by = v_admin, reviewed_at = now(),
    created_kitchen_id = COALESCE(v_kitchen_id, created_kitchen_id), updated_at = now()
  WHERE id = v_app.id;
  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (v_admin, 'admin', 'chef_application.reviewed', 'chef_onboarding_applications', v_app.id::text,
    jsonb_build_object('decision', p_decision, 'created_kitchen_id', v_kitchen_id, 'note', v_note));
  RETURN jsonb_build_object('application_id', v_app.id, 'status', p_decision, 'created_kitchen_id', v_kitchen_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_subscription_meal_delivered(p_meal_day_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_today_ist date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_day record;
  v_sub record;
  v_remaining integer;
  v_sub_status text;
BEGIN
  IF v_uid IS NULL OR NOT public.has_active_role('chef'::public.user_role) THEN
    RAISE EXCEPTION 'Active chef role required' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO v_day FROM public.subscription_meal_days WHERE id = p_meal_day_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Meal day not found' USING ERRCODE = 'check_violation'; END IF;
  SELECT * INTO v_sub FROM public.tiffin_subscriptions WHERE id = v_day.subscription_id FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM public.kitchens k WHERE k.id = v_sub.kitchen_id AND k.owner_profile_id = v_uid) THEN
    RAISE EXCEPTION 'Forbidden meal day access' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_sub.status <> 'active' OR v_day.status <> 'scheduled' THEN
    RAISE EXCEPTION 'Only scheduled meals on active subscriptions can be delivered' USING ERRCODE = 'check_violation';
  END IF;
  IF v_day.service_date > v_today_ist THEN
    RAISE EXCEPTION 'Future scheduled meals cannot be marked delivered early' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.subscription_meal_days SET status = 'delivered' WHERE id = v_day.id;
  v_remaining := GREATEST(0, v_sub.remaining_credits - 1);
  v_sub_status := CASE WHEN v_remaining = 0 THEN 'completed' ELSE v_sub.status END;
  UPDATE public.tiffin_subscriptions SET remaining_credits = v_remaining, status = v_sub_status WHERE id = v_sub.id;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (v_uid, 'chef', 'subscription.meal_delivered', 'subscription_meal_days', v_day.id::text,
    jsonb_build_object('subscription_id', v_sub.id, 'remaining_credits', v_remaining));
  RETURN jsonb_build_object('meal_day_id', v_day.id, 'status', 'delivered', 'remaining_credits', v_remaining, 'subscription_status', v_sub_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.list_chef_prep_subscription_meals(p_kitchen_id uuid, p_service_date date)
RETURNS TABLE (
  meal_day_id uuid, subscription_number text, plan_name text, dietary_type text,
  meal_slot text, status text, cutoff_at timestamptz, customer_name text, area_label text
) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT public.has_active_role('chef'::public.user_role) THEN
    RAISE EXCEPTION 'Active chef role required' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.kitchens k WHERE k.id = p_kitchen_id AND k.owner_profile_id = v_uid) THEN
    RAISE EXCEPTION 'Forbidden kitchen prep access' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT smd.id, ts.subscription_number, tp.name, tp.dietary_type, smd.meal_slot, smd.status, smd.cutoff_at,
    COALESCE(p.full_name, 'Subscriber'),
    COALESCE(a.label || ' — ' || a.line1 || ' (' || a.pincode || ')', 'Saved address')
  FROM public.subscription_meal_days smd
  JOIN public.tiffin_subscriptions ts ON ts.id = smd.subscription_id
  JOIN public.tiffin_plans tp ON tp.id = ts.plan_id
  LEFT JOIN public.profiles p ON p.id = ts.customer_id
  LEFT JOIN public.addresses a ON a.id = ts.address_id
  WHERE ts.kitchen_id = p_kitchen_id AND ts.status = 'active'
    AND smd.service_date = p_service_date AND smd.status IN ('scheduled', 'skipped', 'delivered')
  ORDER BY smd.meal_slot ASC, tp.name ASC, ts.subscription_number ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_and_submit_chef_application(text, uuid, text, double precision, double precision, numeric, text, text, jsonb, jsonb, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.review_chef_application(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mark_subscription_meal_delivered(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_chef_prep_subscription_meals(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_and_submit_chef_application(text, uuid, text, double precision, double precision, numeric, text, text, jsonb, jsonb, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.review_chef_application(uuid, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mark_subscription_meal_delivered(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.list_chef_prep_subscription_meals(uuid, date) TO authenticated, service_role;
