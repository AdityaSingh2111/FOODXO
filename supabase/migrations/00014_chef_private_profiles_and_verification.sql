-- 00014_chef_private_profiles_and_verification.sql
-- Hardens public.kitchens (is_verified_chef + cover_image_url guard), extends onboarding PII,
-- adds strict-RLS public.chef_private_profiles & chef_verification_requests, and AAL2 approval RPCs.

-- 1. public.kitchens verification flag & tamper guard
ALTER TABLE public.kitchens ADD COLUMN IF NOT EXISTS is_verified_chef BOOLEAN NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION public.guard_kitchen_sensitive_columns()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin_aal2() THEN
    IF NEW.owner_profile_id IS DISTINCT FROM OLD.owner_profile_id
      OR NEW.locality_id IS DISTINCT FROM OLD.locality_id OR NEW.status IS DISTINCT FROM OLD.status
      OR NEW.commission_bps IS DISTINCT FROM OLD.commission_bps OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
      OR NEW.approved_at IS DISTINCT FROM OLD.approved_at OR NEW.suspension_reason IS DISTINCT FROM OLD.suspension_reason
      OR NEW.is_verified_chef IS DISTINCT FROM OLD.is_verified_chef OR NEW.cover_image_url IS DISTINCT FROM OLD.cover_image_url
    THEN
      RAISE EXCEPTION 'Only an aal2 admin may alter kitchen verification, cover image, approval, ownership, or commission fields' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- 2. Extend public.chef_onboarding_applications with nullable/backfill-safe private PII
ALTER TABLE public.chef_onboarding_applications
  ADD COLUMN IF NOT EXISTS legal_full_name TEXT, ADD COLUMN IF NOT EXISTS gender TEXT,
  ADD COLUMN IF NOT EXISTS date_of_birth DATE, ADD COLUMN IF NOT EXISTS private_phone TEXT;
ALTER TABLE public.chef_onboarding_applications
  DROP CONSTRAINT IF EXISTS chk_chef_app_legal_name, DROP CONSTRAINT IF EXISTS chk_chef_app_gender,
  DROP CONSTRAINT IF EXISTS chk_chef_app_dob_18plus, DROP CONSTRAINT IF EXISTS chk_chef_app_private_phone,
  ADD CONSTRAINT chk_chef_app_legal_name CHECK (legal_full_name IS NULL OR char_length(btrim(legal_full_name)) BETWEEN 2 AND 120),
  ADD CONSTRAINT chk_chef_app_gender CHECK (gender IS NULL OR gender IN ('female', 'male', 'other', 'prefer_not_to_say')),
  ADD CONSTRAINT chk_chef_app_dob_18plus CHECK (date_of_birth IS NULL OR (date_of_birth <= (CURRENT_DATE - INTERVAL '18 years')::date AND date_of_birth >= DATE '1900-01-01')),
  ADD CONSTRAINT chk_chef_app_private_phone CHECK (private_phone IS NULL OR private_phone ~ '^\+91[6-9]\d{9}$');

-- 3. Strict PII vault: public.chef_private_profiles
CREATE TABLE IF NOT EXISTS public.chef_private_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  kitchen_id UUID UNIQUE REFERENCES public.kitchens(id) ON DELETE CASCADE,
  legal_full_name TEXT NOT NULL CHECK (char_length(btrim(legal_full_name)) BETWEEN 2 AND 120),
  gender TEXT NOT NULL CHECK (gender IN ('female', 'male', 'other', 'prefer_not_to_say')),
  date_of_birth DATE NOT NULL CHECK (date_of_birth <= (CURRENT_DATE - INTERVAL '18 years')::date AND date_of_birth >= DATE '1900-01-01'),
  private_phone TEXT NOT NULL CHECK (private_phone ~ '^\+91[6-9]\d{9}$'),
  kyc_doc_key TEXT CHECK (kyc_doc_key IS NULL OR char_length(btrim(kyc_doc_key)) BETWEEN 3 AND 500),
  fssai_doc_key TEXT CHECK (fssai_doc_key IS NULL OR char_length(btrim(fssai_doc_key)) BETWEEN 3 AND 500),
  kitchen_photo_key TEXT CHECK (kitchen_photo_key IS NULL OR char_length(btrim(kitchen_photo_key)) BETWEEN 3 AND 500),
  kyc_verified_at TIMESTAMPTZ, fssai_verified_at TIMESTAMPTZ, verified_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS trg_chef_private_profiles_updated_at ON public.chef_private_profiles;
CREATE TRIGGER trg_chef_private_profiles_updated_at BEFORE UPDATE ON public.chef_private_profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
ALTER TABLE public.chef_private_profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS chef_private_profiles_select_owner_or_admin ON public.chef_private_profiles;
DROP POLICY IF EXISTS chef_private_profiles_insert_admin ON public.chef_private_profiles;
DROP POLICY IF EXISTS chef_private_profiles_update_admin ON public.chef_private_profiles;
DROP POLICY IF EXISTS chef_private_profiles_delete_admin ON public.chef_private_profiles;
CREATE POLICY chef_private_profiles_select_owner_or_admin ON public.chef_private_profiles FOR SELECT TO authenticated USING ((auth.uid() = user_id AND public.is_active_user()) OR public.is_admin_aal2());
CREATE POLICY chef_private_profiles_insert_admin ON public.chef_private_profiles FOR INSERT TO authenticated WITH CHECK (public.is_admin_aal2());
CREATE POLICY chef_private_profiles_update_admin ON public.chef_private_profiles FOR UPDATE TO authenticated USING (public.is_admin_aal2()) WITH CHECK (public.is_admin_aal2());
CREATE POLICY chef_private_profiles_delete_admin ON public.chef_private_profiles FOR DELETE TO authenticated USING (public.is_admin_aal2());
REVOKE ALL ON public.chef_private_profiles FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chef_private_profiles TO authenticated;
GRANT ALL ON public.chef_private_profiles TO service_role;

-- 4. Staged verification & profile update requests: public.chef_verification_requests
CREATE TABLE IF NOT EXISTS public.chef_verification_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kitchen_id UUID NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  proposed_legal_full_name TEXT CHECK (proposed_legal_full_name IS NULL OR char_length(btrim(proposed_legal_full_name)) BETWEEN 2 AND 120),
  proposed_gender TEXT CHECK (proposed_gender IS NULL OR proposed_gender IN ('female', 'male', 'other', 'prefer_not_to_say')),
  proposed_date_of_birth DATE CHECK (proposed_date_of_birth IS NULL OR (proposed_date_of_birth <= (CURRENT_DATE - INTERVAL '18 years')::date AND proposed_date_of_birth >= DATE '1900-01-01')),
  proposed_private_phone TEXT CHECK (proposed_private_phone IS NULL OR proposed_private_phone ~ '^\+91[6-9]\d{9}$'),
  proposed_kyc_doc_key TEXT CHECK (proposed_kyc_doc_key IS NULL OR (char_length(btrim(proposed_kyc_doc_key)) BETWEEN 3 AND 500 AND proposed_kyc_doc_key LIKE 'kyc/%')),
  proposed_fssai_doc_key TEXT CHECK (proposed_fssai_doc_key IS NULL OR (char_length(btrim(proposed_fssai_doc_key)) BETWEEN 3 AND 500 AND proposed_fssai_doc_key LIKE 'kyc/%')),
  proposed_kitchen_photo_key TEXT CHECK (proposed_kitchen_photo_key IS NULL OR (char_length(btrim(proposed_kitchen_photo_key)) BETWEEN 3 AND 500 AND proposed_kitchen_photo_key LIKE 'kyc/%')),
  publish_kitchen_photo BOOLEAN NOT NULL DEFAULT true, kyc_matched BOOLEAN, fssai_matched BOOLEAN, cover_photo_approved BOOLEAN,
  admin_notes TEXT CHECK (admin_notes IS NULL OR char_length(btrim(admin_notes)) <= 500),
  reviewed_by UUID REFERENCES auth.users(id), reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_chef_verification_requests_one_pending_per_kitchen ON public.chef_verification_requests (kitchen_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_chef_verification_requests_status_updated ON public.chef_verification_requests (status, updated_at DESC);
DROP TRIGGER IF EXISTS trg_chef_verification_requests_updated_at ON public.chef_verification_requests;
CREATE TRIGGER trg_chef_verification_requests_updated_at BEFORE UPDATE ON public.chef_verification_requests FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
ALTER TABLE public.chef_verification_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS chef_verification_requests_select_owner_or_admin ON public.chef_verification_requests;
DROP POLICY IF EXISTS chef_verification_requests_insert_owner_or_admin ON public.chef_verification_requests;
DROP POLICY IF EXISTS chef_verification_requests_update_owner_or_admin ON public.chef_verification_requests;
CREATE POLICY chef_verification_requests_select_owner_or_admin ON public.chef_verification_requests FOR SELECT TO authenticated USING (
  (auth.uid() = user_id AND public.has_active_role('chef'::public.user_role) AND EXISTS (SELECT 1 FROM public.kitchens k WHERE k.id = kitchen_id AND k.owner_profile_id = auth.uid())) OR public.is_admin_aal2());
CREATE POLICY chef_verification_requests_insert_owner_or_admin ON public.chef_verification_requests FOR INSERT TO authenticated WITH CHECK (
  (auth.uid() = user_id AND status = 'pending' AND kyc_matched IS NULL AND fssai_matched IS NULL AND cover_photo_approved IS NULL AND admin_notes IS NULL AND reviewed_by IS NULL AND reviewed_at IS NULL
    AND public.has_active_role('chef'::public.user_role) AND EXISTS (SELECT 1 FROM public.kitchens k WHERE k.id = kitchen_id AND k.owner_profile_id = auth.uid())) OR public.is_admin_aal2());
CREATE POLICY chef_verification_requests_update_owner_or_admin ON public.chef_verification_requests FOR UPDATE TO authenticated
  USING ((status = 'pending' AND auth.uid() = user_id AND public.has_active_role('chef'::public.user_role) AND EXISTS (SELECT 1 FROM public.kitchens k WHERE k.id = kitchen_id AND k.owner_profile_id = auth.uid())) OR public.is_admin_aal2())
  WITH CHECK ((status = 'pending' AND auth.uid() = user_id AND kyc_matched IS NULL AND fssai_matched IS NULL AND cover_photo_approved IS NULL AND admin_notes IS NULL AND reviewed_by IS NULL AND reviewed_at IS NULL
    AND public.has_active_role('chef'::public.user_role) AND EXISTS (SELECT 1 FROM public.kitchens k WHERE k.id = kitchen_id AND k.owner_profile_id = auth.uid())) OR public.is_admin_aal2());
REVOKE ALL ON public.chef_verification_requests FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.chef_verification_requests TO authenticated;
GRANT ALL ON public.chef_verification_requests TO service_role;

-- 5. Updated onboarding upsert RPC capturing personal PII
DROP FUNCTION IF EXISTS public.upsert_and_submit_chef_application(text, uuid, text, double precision, double precision, numeric, text, text, jsonb, jsonb, boolean, boolean);
CREATE OR REPLACE FUNCTION public.upsert_and_submit_chef_application(
  p_kitchen_name text, p_locality_id uuid, p_address_line text, p_latitude double precision, p_longitude double precision,
  p_delivery_radius_km numeric, p_fssai_number text, p_cuisine_summary text, p_guidelines_checklist jsonb,
  p_kyc_doc_keys jsonb DEFAULT '{}'::jsonb, p_submit boolean DEFAULT true, p_is_pure_veg boolean DEFAULT false,
  p_legal_full_name text DEFAULT NULL, p_gender text DEFAULT NULL, p_date_of_birth date DEFAULT NULL, p_private_phone text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); v_existing_status text; v_fssai text := btrim(COALESCE(p_fssai_number, ''));
  v_docs jsonb := COALESCE(p_kyc_doc_keys, '{}'::jsonb); v_all_accepted boolean; v_next_status text; v_app_id uuid; v_pure_veg boolean := COALESCE(p_is_pure_veg, false);
  v_legal_name text := NULLIF(btrim(COALESCE(p_legal_full_name, '')), ''); v_gender text := NULLIF(btrim(COALESCE(p_gender, '')), ''); v_phone text := NULLIF(btrim(COALESCE(p_private_phone, '')), '');
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_user() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege'; END IF;
  SELECT status INTO v_existing_status FROM public.chef_onboarding_applications WHERE user_id = v_uid FOR UPDATE;
  IF FOUND AND v_existing_status IN ('submitted', 'approved', 'rejected') THEN RAISE EXCEPTION 'Application in status % cannot be edited or resubmitted', v_existing_status USING ERRCODE = 'check_violation'; END IF;
  IF EXISTS (SELECT 1 FROM public.kitchens k WHERE k.owner_profile_id = v_uid AND k.status <> 'archived') THEN RAISE EXCEPTION 'CHEF_KITCHEN_ALREADY_EXISTS: Account already owns a registered kitchen' USING ERRCODE = 'unique_violation'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.localities WHERE id = p_locality_id AND is_active = true) THEN RAISE EXCEPTION 'Selected service locality is unavailable' USING ERRCODE = 'check_violation'; END IF;
  IF v_fssai !~ '^\d{14}$' THEN RAISE EXCEPTION 'FSSAI registration number must be 14 digits' USING ERRCODE = 'check_violation'; END IF;
  IF v_legal_name IS NOT NULL AND char_length(v_legal_name) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'Legal full name must be between 2 and 120 characters' USING ERRCODE = 'check_violation'; END IF;
  IF v_gender IS NOT NULL AND v_gender NOT IN ('female', 'male', 'other', 'prefer_not_to_say') THEN RAISE EXCEPTION 'Invalid gender option' USING ERRCODE = 'check_violation'; END IF;
  IF p_date_of_birth IS NOT NULL AND (p_date_of_birth > (CURRENT_DATE - INTERVAL '18 years')::date OR p_date_of_birth < DATE '1900-01-01') THEN RAISE EXCEPTION 'Chef must be at least 18 years old' USING ERRCODE = 'check_violation'; END IF;
  IF v_phone IS NOT NULL AND v_phone !~ '^\+91[6-9]\d{9}$' THEN RAISE EXCEPTION 'Private mobile number must use +91XXXXXXXXXX format' USING ERRCODE = 'check_violation'; END IF;
  IF EXISTS (SELECT 1 FROM public.kitchens k WHERE k.fssai_number IS NOT NULL AND btrim(k.fssai_number) = v_fssai AND k.owner_profile_id <> v_uid AND k.status <> 'archived')
    OR EXISTS (SELECT 1 FROM public.chef_onboarding_applications a WHERE btrim(a.fssai_number) = v_fssai AND a.user_id <> v_uid AND a.status IN ('submitted', 'changes_requested', 'approved')) THEN
    RAISE EXCEPTION 'DUPLICATE_FSSAI: An active application or kitchen already uses this FSSAI number' USING ERRCODE = 'unique_violation';
  END IF;
  v_all_accepted := COALESCE((p_guidelines_checklist->>'kitchenHygiene')::boolean, false) AND COALESCE((p_guidelines_checklist->>'fssaiCompliance')::boolean, false)
    AND COALESCE((p_guidelines_checklist->>'leakProofPackaging')::boolean, false) AND COALESCE((p_guidelines_checklist->>'slotReadiness')::boolean, false) AND COALESCE((p_guidelines_checklist->>'freshCookedOnly')::boolean, false);
  IF p_submit AND NOT v_all_accepted THEN RAISE EXCEPTION 'All hygiene, FSSAI, and packaging guidelines must be accepted' USING ERRCODE = 'check_violation'; END IF;
  v_next_status := CASE WHEN p_submit THEN 'submitted' ELSE 'draft' END;
  INSERT INTO public.chef_onboarding_applications (user_id, kitchen_name, locality_id, address_line, latitude, longitude, delivery_radius_km, fssai_number, cuisine_summary, is_pure_veg, guidelines_checklist, guidelines_accepted_at, kyc_doc_keys, status, admin_note, legal_full_name, gender, date_of_birth, private_phone)
  VALUES (v_uid, btrim(p_kitchen_name), p_locality_id, btrim(p_address_line), p_latitude, p_longitude, p_delivery_radius_km, v_fssai, btrim(p_cuisine_summary), v_pure_veg, p_guidelines_checklist, CASE WHEN v_all_accepted THEN now() ELSE NULL END, v_docs, v_next_status, NULL, v_legal_name, v_gender, p_date_of_birth, v_phone)
  ON CONFLICT (user_id) DO UPDATE SET kitchen_name = EXCLUDED.kitchen_name, locality_id = EXCLUDED.locality_id, address_line = EXCLUDED.address_line, latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude, delivery_radius_km = EXCLUDED.delivery_radius_km,
    fssai_number = EXCLUDED.fssai_number, cuisine_summary = EXCLUDED.cuisine_summary, is_pure_veg = EXCLUDED.is_pure_veg, guidelines_checklist = EXCLUDED.guidelines_checklist, guidelines_accepted_at = EXCLUDED.guidelines_accepted_at, kyc_doc_keys = EXCLUDED.kyc_doc_keys,
    status = EXCLUDED.status, admin_note = NULL, legal_full_name = COALESCE(EXCLUDED.legal_full_name, public.chef_onboarding_applications.legal_full_name), gender = COALESCE(EXCLUDED.gender, public.chef_onboarding_applications.gender),
    date_of_birth = COALESCE(EXCLUDED.date_of_birth, public.chef_onboarding_applications.date_of_birth), private_phone = COALESCE(EXCLUDED.private_phone, public.chef_onboarding_applications.private_phone), updated_at = now()
  WHERE public.chef_onboarding_applications.status IN ('draft', 'changes_requested') RETURNING id INTO v_app_id;
  IF v_app_id IS NULL THEN RAISE EXCEPTION 'Application cannot be edited or resubmitted' USING ERRCODE = 'check_violation'; END IF;
  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata) VALUES (v_uid, 'customer', CASE WHEN p_submit THEN 'chef_application.submitted' ELSE 'chef_application.draft_saved' END, 'chef_onboarding_applications', v_app_id::text, jsonb_build_object('status', v_next_status, 'locality_id', p_locality_id, 'is_pure_veg', v_pure_veg));
  RETURN jsonb_build_object('application_id', v_app_id, 'status', v_next_status);
END;
$$;

-- 6. Updated onboarding approval RPC + new verification request approval RPC
DROP FUNCTION IF EXISTS public.review_chef_application(uuid, text, text);
CREATE OR REPLACE FUNCTION public.review_chef_application(
  p_application_id uuid, p_decision text, p_note text DEFAULT NULL, p_grant_verified_badge boolean DEFAULT false, p_fssai_verified boolean DEFAULT false
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin uuid := auth.uid(); v_app record; v_note text := NULLIF(btrim(COALESCE(p_note, '')), '');
  v_kitchen_id uuid; v_base_slug text; v_slug text; v_grant boolean := COALESCE(p_grant_verified_badge, false); v_fssai_ok boolean := COALESCE(p_fssai_verified, false);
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
      INSERT INTO public.kitchens (owner_profile_id, locality_id, slug, display_name, description, fssai_number, is_pure_veg, is_verified_chef, status, is_accepting_orders, approved_by, approved_at, latitude, longitude, delivery_radius_km)
      VALUES (v_app.user_id, v_app.locality_id, v_slug, v_app.kitchen_name, v_app.cuisine_summary, v_app.fssai_number, v_app.is_pure_veg, v_grant, 'approved', true, v_admin, now(), v_app.latitude, v_app.longitude, v_app.delivery_radius_km) RETURNING id INTO v_kitchen_id;
    ELSE
      UPDATE public.kitchens SET status = 'approved', is_accepting_orders = true, approved_by = v_admin, approved_at = now(), locality_id = v_app.locality_id, fssai_number = v_app.fssai_number,
        is_pure_veg = v_app.is_pure_veg, is_verified_chef = v_grant, latitude = v_app.latitude, longitude = v_app.longitude, delivery_radius_km = v_app.delivery_radius_km WHERE id = v_kitchen_id;
    END IF;
    IF v_app.legal_full_name IS NOT NULL AND v_app.gender IS NOT NULL AND v_app.date_of_birth IS NOT NULL AND v_app.private_phone IS NOT NULL THEN
      INSERT INTO public.chef_private_profiles (user_id, kitchen_id, legal_full_name, gender, date_of_birth, private_phone, kyc_doc_key, fssai_doc_key, kitchen_photo_key, kyc_verified_at, fssai_verified_at, verified_by)
      VALUES (v_app.user_id, v_kitchen_id, btrim(v_app.legal_full_name), v_app.gender, v_app.date_of_birth, v_app.private_phone,
        NULLIF(btrim(COALESCE(v_app.kyc_doc_keys->>'govIdKey', '')), ''), NULLIF(btrim(COALESCE(v_app.kyc_doc_keys->>'fssaiCertKey', '')), ''), NULLIF(btrim(COALESCE(v_app.kyc_doc_keys->>'kitchenPhotoKey', '')), ''),
        CASE WHEN v_grant THEN now() ELSE NULL END, CASE WHEN v_fssai_ok THEN now() ELSE NULL END, CASE WHEN v_grant OR v_fssai_ok THEN v_admin ELSE NULL END)
      ON CONFLICT (user_id) DO UPDATE SET kitchen_id = EXCLUDED.kitchen_id, legal_full_name = EXCLUDED.legal_full_name, gender = EXCLUDED.gender, date_of_birth = EXCLUDED.date_of_birth, private_phone = EXCLUDED.private_phone,
        kyc_doc_key = COALESCE(EXCLUDED.kyc_doc_key, public.chef_private_profiles.kyc_doc_key), fssai_doc_key = COALESCE(EXCLUDED.fssai_doc_key, public.chef_private_profiles.fssai_doc_key), kitchen_photo_key = COALESCE(EXCLUDED.kitchen_photo_key, public.chef_private_profiles.kitchen_photo_key),
        kyc_verified_at = CASE WHEN v_grant THEN COALESCE(public.chef_private_profiles.kyc_verified_at, now()) ELSE NULL END, fssai_verified_at = CASE WHEN v_fssai_ok THEN COALESCE(public.chef_private_profiles.fssai_verified_at, now()) ELSE NULL END,
        verified_by = CASE WHEN v_grant OR v_fssai_ok THEN v_admin ELSE public.chef_private_profiles.verified_by END, updated_at = now();
    ELSIF v_grant THEN RAISE EXCEPTION 'Chef personal details are required before granting Verified Chef badge' USING ERRCODE = 'check_violation'; END IF;
    INSERT INTO public.user_roles (profile_id, role, granted_by) VALUES (v_app.user_id, 'chef'::public.user_role, v_admin) ON CONFLICT (profile_id, role) WHERE revoked_at IS NULL DO NOTHING;
  END IF;
  UPDATE public.chef_onboarding_applications SET status = p_decision, admin_note = v_note, reviewed_by = v_admin, reviewed_at = now(), created_kitchen_id = COALESCE(v_kitchen_id, created_kitchen_id), updated_at = now() WHERE id = v_app.id;
  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata) VALUES (v_admin, 'admin', 'chef_application.reviewed', 'chef_onboarding_applications', v_app.id::text, jsonb_build_object('decision', p_decision, 'created_kitchen_id', v_kitchen_id, 'is_verified_chef', v_grant, 'fssai_verified', v_fssai_ok, 'note', v_note));
  RETURN jsonb_build_object('application_id', v_app.id, 'status', p_decision, 'created_kitchen_id', v_kitchen_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.review_chef_verification_request(
  p_request_id uuid, p_decision text, p_grant_verified_badge boolean DEFAULT false, p_fssai_verified boolean DEFAULT false, p_cover_image_url text DEFAULT NULL, p_admin_notes text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin uuid := auth.uid(); v_req record; v_prof record; v_app record; v_notes text := NULLIF(btrim(COALESCE(p_admin_notes, '')), '');
  v_cover text := NULLIF(btrim(COALESCE(p_cover_image_url, '')), ''); v_grant boolean := COALESCE(p_grant_verified_badge, false); v_fssai_ok boolean := COALESCE(p_fssai_verified, false);
  v_name text; v_gender text; v_dob date; v_phone text; v_cover_after text;
BEGIN
  IF v_admin IS NULL OR NOT public.is_admin_aal2() THEN RAISE EXCEPTION 'Admin AAL2 MFA required' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF p_decision NOT IN ('approved', 'rejected') THEN RAISE EXCEPTION 'Invalid review decision' USING ERRCODE = 'check_violation'; END IF;
  IF p_decision = 'rejected' AND (v_notes IS NULL OR char_length(v_notes) < 3) THEN RAISE EXCEPTION 'Rejection notes of at least 3 characters are required' USING ERRCODE = 'check_violation'; END IF;
  IF v_cover IS NOT NULL AND (v_cover !~* '^https://' OR position('/kyc/' in lower(v_cover)) > 0 OR char_length(v_cover) > 500) THEN RAISE EXCEPTION 'Cover image URL must be a valid public HTTPS URL' USING ERRCODE = 'check_violation'; END IF;
  SELECT * INTO v_req FROM public.chef_verification_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Verification request not found' USING ERRCODE = 'check_violation'; END IF;
  IF v_req.status <> 'pending' THEN RAISE EXCEPTION 'Verification request is no longer pending' USING ERRCODE = 'check_violation'; END IF;
  IF p_decision = 'approved' THEN
    SELECT * INTO v_prof FROM public.chef_private_profiles WHERE user_id = v_req.user_id FOR UPDATE;
    IF FOUND THEN
      UPDATE public.chef_private_profiles SET kitchen_id = v_req.kitchen_id, legal_full_name = COALESCE(NULLIF(btrim(v_req.proposed_legal_full_name), ''), legal_full_name),
        gender = COALESCE(v_req.proposed_gender, gender), date_of_birth = COALESCE(v_req.proposed_date_of_birth, date_of_birth), private_phone = COALESCE(v_req.proposed_private_phone, private_phone),
        kyc_doc_key = COALESCE(v_req.proposed_kyc_doc_key, kyc_doc_key), fssai_doc_key = COALESCE(v_req.proposed_fssai_doc_key, fssai_doc_key), kitchen_photo_key = COALESCE(v_req.proposed_kitchen_photo_key, kitchen_photo_key),
        kyc_verified_at = CASE WHEN v_grant THEN COALESCE(kyc_verified_at, now()) ELSE NULL END, fssai_verified_at = CASE WHEN v_fssai_ok THEN COALESCE(fssai_verified_at, now()) ELSE NULL END,
        verified_by = CASE WHEN v_grant OR v_fssai_ok THEN v_admin ELSE verified_by END, updated_at = now() WHERE user_id = v_req.user_id;
    ELSE
      SELECT legal_full_name, gender, date_of_birth, private_phone INTO v_app FROM public.chef_onboarding_applications WHERE user_id = v_req.user_id;
      v_name := COALESCE(NULLIF(btrim(v_req.proposed_legal_full_name), ''), v_app.legal_full_name); v_gender := COALESCE(v_req.proposed_gender, v_app.gender);
      v_dob := COALESCE(v_req.proposed_date_of_birth, v_app.date_of_birth); v_phone := COALESCE(v_req.proposed_private_phone, v_app.private_phone);
      IF v_name IS NOT NULL AND v_gender IS NOT NULL AND v_dob IS NOT NULL AND v_phone IS NOT NULL THEN
        INSERT INTO public.chef_private_profiles (user_id, kitchen_id, legal_full_name, gender, date_of_birth, private_phone, kyc_doc_key, fssai_doc_key, kitchen_photo_key, kyc_verified_at, fssai_verified_at, verified_by)
        VALUES (v_req.user_id, v_req.kitchen_id, v_name, v_gender, v_dob, v_phone, v_req.proposed_kyc_doc_key, v_req.proposed_fssai_doc_key, v_req.proposed_kitchen_photo_key,
          CASE WHEN v_grant THEN now() ELSE NULL END, CASE WHEN v_fssai_ok THEN now() ELSE NULL END, CASE WHEN v_grant OR v_fssai_ok THEN v_admin ELSE NULL END);
      ELSIF v_grant THEN RAISE EXCEPTION 'Chef personal details are required before granting Verified Chef badge' USING ERRCODE = 'check_violation'; END IF;
    END IF;
    UPDATE public.kitchens SET is_verified_chef = v_grant, cover_image_url = COALESCE(v_cover, cover_image_url), updated_at = now() WHERE id = v_req.kitchen_id RETURNING cover_image_url INTO v_cover_after;
    UPDATE public.chef_verification_requests SET status = 'approved', kyc_matched = v_grant, fssai_matched = v_fssai_ok, cover_photo_approved = (v_cover IS NOT NULL), admin_notes = v_notes, reviewed_by = v_admin, reviewed_at = now(), updated_at = now() WHERE id = v_req.id;
  ELSE
    UPDATE public.chef_verification_requests SET status = 'rejected', kyc_matched = false, fssai_matched = false, cover_photo_approved = false, admin_notes = v_notes, reviewed_by = v_admin, reviewed_at = now(), updated_at = now() WHERE id = v_req.id;
  END IF;
  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata) VALUES (v_admin, 'admin', 'chef_verification_request.reviewed', 'chef_verification_requests', v_req.id::text, jsonb_build_object('kitchen_id', v_req.kitchen_id, 'decision', p_decision, 'is_verified_chef', v_grant, 'fssai_verified', v_fssai_ok, 'cover_photo_approved', (v_cover IS NOT NULL)));
  RETURN jsonb_build_object('request_id', v_req.id, 'kitchen_id', v_req.kitchen_id, 'status', p_decision, 'is_verified_chef', v_grant, 'cover_image_url', v_cover_after);
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_and_submit_chef_application(text, uuid, text, double precision, double precision, numeric, text, text, jsonb, jsonb, boolean, boolean, text, text, date, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.review_chef_application(uuid, text, text, boolean, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.review_chef_verification_request(uuid, text, boolean, boolean, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_and_submit_chef_application(text, uuid, text, double precision, double precision, numeric, text, text, jsonb, jsonb, boolean, boolean, text, text, date, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.review_chef_application(uuid, text, text, boolean, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.review_chef_verification_request(uuid, text, boolean, boolean, text, text) TO authenticated, service_role;
