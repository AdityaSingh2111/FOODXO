-- 00022_security_onboarding_and_payment_hardening.sql
-- Hardens kitchen onboarding/FSSAI immutability/KYC key ownership, closes DB-level 2x refund
-- and promo-expiry loopholes, prevents late payment captures after order expiry, and adds
-- atomic service_role RPCs for refund approval+ledger posting and post-payout clawbacks.

-- =============================================================================
-- 1. Kitchen FSSAI Immutability Trigger & Tighter Structural CHECK Constraint
-- =============================================================================

CREATE OR REPLACE FUNCTION public.guard_kitchen_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin_aal2() THEN
    IF NEW.owner_profile_id IS DISTINCT FROM OLD.owner_profile_id
      OR NEW.locality_id IS DISTINCT FROM OLD.locality_id
      OR NEW.status IS DISTINCT FROM OLD.status
      OR NEW.commission_bps IS DISTINCT FROM OLD.commission_bps
      OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
      OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
      OR NEW.suspension_reason IS DISTINCT FROM OLD.suspension_reason
      OR NEW.is_verified_chef IS DISTINCT FROM OLD.is_verified_chef
      OR NEW.cover_image_url IS DISTINCT FROM OLD.cover_image_url
      OR NEW.fssai_number IS DISTINCT FROM OLD.fssai_number
    THEN
      RAISE EXCEPTION 'Only an aal2 admin may alter kitchen verification, FSSAI, cover image, approval, ownership, or commission fields'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  v_con RECORD;
BEGIN
  FOR v_con IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'public.kitchens'::regclass
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%fssai_number%'
  LOOP
    EXECUTE format('ALTER TABLE public.kitchens DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;

  ALTER TABLE public.kitchens
    ADD CONSTRAINT chk_kitchens_fssai_number_valid CHECK (
      fssai_number IS NULL
      OR (
        fssai_number ~ '^[12]\d{13}$'
        AND fssai_number !~ '^(\d)\1{13}$'
        AND RIGHT(fssai_number, 6) <> '000000'
      )
    );
END;
$$;

-- =============================================================================
-- 2. Onboarding Application & Verification Request Hardening
-- =============================================================================

CREATE OR REPLACE FUNCTION public.upsert_and_submit_chef_application(
  p_kitchen_name text,
  p_locality_id uuid,
  p_address_line text,
  p_latitude double precision,
  p_longitude double precision,
  p_delivery_radius_km numeric,
  p_fssai_number text,
  p_cuisine_summary text,
  p_guidelines_checklist jsonb,
  p_kyc_doc_keys jsonb DEFAULT '{}'::jsonb,
  p_submit boolean DEFAULT true,
  p_is_pure_veg boolean DEFAULT false,
  p_legal_full_name text DEFAULT NULL,
  p_gender text DEFAULT NULL,
  p_date_of_birth date DEFAULT NULL,
  p_private_phone text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_existing_status text;
  v_fssai text := btrim(COALESCE(p_fssai_number, ''));
  v_docs jsonb := COALESCE(p_kyc_doc_keys, '{}'::jsonb);
  v_all_accepted boolean;
  v_next_status text;
  v_app_id uuid;
  v_pure_veg boolean := COALESCE(p_is_pure_veg, false);
  v_legal_name text := NULLIF(btrim(COALESCE(p_legal_full_name, '')), '');
  v_gender text := NULLIF(btrim(COALESCE(p_gender, '')), '');
  v_phone text := NULLIF(btrim(COALESCE(p_private_phone, '')), '');
  v_expected_prefix text;
  v_key text;
  v_keys text[];
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT status INTO v_existing_status
  FROM public.chef_onboarding_applications
  WHERE user_id = v_uid
  FOR UPDATE;

  IF FOUND AND v_existing_status IN ('submitted', 'approved', 'rejected') THEN
    RAISE EXCEPTION 'Application in status % cannot be edited or resubmitted', v_existing_status
      USING ERRCODE = 'check_violation';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.kitchens k
    WHERE k.owner_profile_id = v_uid
      AND k.status <> 'archived'
  ) THEN
    RAISE EXCEPTION 'CHEF_KITCHEN_ALREADY_EXISTS: Account already owns a registered kitchen'
      USING ERRCODE = 'unique_violation';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.localities WHERE id = p_locality_id AND is_active = true) THEN
    RAISE EXCEPTION 'Selected service locality is unavailable' USING ERRCODE = 'check_violation';
  END IF;

  IF v_fssai !~ '^[12]\d{13}$'
    OR v_fssai ~ '^(\d)\1{13}$'
    OR RIGHT(v_fssai, 6) = '000000'
  THEN
    RAISE EXCEPTION 'Invalid 14-digit FSSAI registration number' USING ERRCODE = 'check_violation';
  END IF;

  -- Enforce KYC storage key ownership and prevent path traversal on all supplied doc keys.
  v_expected_prefix := 'kyc/' || v_uid::text || '/';
  v_keys := ARRAY[
    NULLIF(btrim(COALESCE(v_docs->>'fssaiCertKey', '')), ''),
    NULLIF(btrim(COALESCE(v_docs->>'govIdKey', '')), ''),
    NULLIF(btrim(COALESCE(v_docs->>'kitchenPhotoKey', '')), '')
  ];
  FOREACH v_key IN ARRAY v_keys LOOP
    IF v_key IS NOT NULL THEN
      IF position('..' in v_key) > 0
        OR left(v_key, char_length(v_expected_prefix)) <> v_expected_prefix
        OR v_key !~ '^kyc/[a-zA-Z0-9_-]{8,128}/(?:fssai_cert|gov_id|kitchen_photo)/[\w.-]{1,160}$'
      THEN
        RAISE EXCEPTION 'Invalid or unauthorized KYC document key'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
    END IF;
  END LOOP;

  IF v_legal_name IS NOT NULL AND char_length(v_legal_name) NOT BETWEEN 2 AND 120 THEN
    RAISE EXCEPTION 'Legal full name must be between 2 and 120 characters' USING ERRCODE = 'check_violation';
  END IF;
  IF v_gender IS NOT NULL AND v_gender NOT IN ('female', 'male', 'other', 'prefer_not_to_say') THEN
    RAISE EXCEPTION 'Invalid gender option' USING ERRCODE = 'check_violation';
  END IF;
  IF p_date_of_birth IS NOT NULL
    AND (p_date_of_birth > (CURRENT_DATE - INTERVAL '18 years')::date OR p_date_of_birth < DATE '1900-01-01')
  THEN
    RAISE EXCEPTION 'Chef must be at least 18 years old' USING ERRCODE = 'check_violation';
  END IF;
  IF v_phone IS NOT NULL AND v_phone !~ '^\+91[6-9]\d{9}$' THEN
    RAISE EXCEPTION 'Private mobile number must use +91XXXXXXXXXX format' USING ERRCODE = 'check_violation';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.kitchens k
    WHERE k.fssai_number IS NOT NULL
      AND btrim(k.fssai_number) = v_fssai
      AND k.owner_profile_id <> v_uid
      AND k.status <> 'archived'
  ) OR EXISTS (
    SELECT 1 FROM public.chef_onboarding_applications a
    WHERE btrim(a.fssai_number) = v_fssai
      AND a.user_id <> v_uid
      AND a.status IN ('submitted', 'changes_requested', 'approved')
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_FSSAI: An active application or kitchen already uses this FSSAI number'
      USING ERRCODE = 'unique_violation';
  END IF;

  v_all_accepted := COALESCE((p_guidelines_checklist->>'kitchenHygiene')::boolean, false)
    AND COALESCE((p_guidelines_checklist->>'fssaiCompliance')::boolean, false)
    AND COALESCE((p_guidelines_checklist->>'leakProofPackaging')::boolean, false)
    AND COALESCE((p_guidelines_checklist->>'slotReadiness')::boolean, false)
    AND COALESCE((p_guidelines_checklist->>'freshCookedOnly')::boolean, false);
  IF p_submit AND NOT v_all_accepted THEN
    RAISE EXCEPTION 'All hygiene, FSSAI, and packaging guidelines must be accepted'
      USING ERRCODE = 'check_violation';
  END IF;

  v_next_status := CASE WHEN p_submit THEN 'submitted' ELSE 'draft' END;

  INSERT INTO public.chef_onboarding_applications (
    user_id, kitchen_name, locality_id, address_line, latitude, longitude,
    delivery_radius_km, fssai_number, cuisine_summary, is_pure_veg,
    guidelines_checklist, guidelines_accepted_at, kyc_doc_keys, status, admin_note,
    legal_full_name, gender, date_of_birth, private_phone
  ) VALUES (
    v_uid, btrim(p_kitchen_name), p_locality_id, btrim(p_address_line), p_latitude, p_longitude,
    p_delivery_radius_km, v_fssai, btrim(p_cuisine_summary), v_pure_veg,
    p_guidelines_checklist, CASE WHEN v_all_accepted THEN now() ELSE NULL END, v_docs, v_next_status, NULL,
    v_legal_name, v_gender, p_date_of_birth, v_phone
  )
  ON CONFLICT (user_id) DO UPDATE SET
    kitchen_name = EXCLUDED.kitchen_name,
    locality_id = EXCLUDED.locality_id,
    address_line = EXCLUDED.address_line,
    latitude = EXCLUDED.latitude,
    longitude = EXCLUDED.longitude,
    delivery_radius_km = EXCLUDED.delivery_radius_km,
    fssai_number = EXCLUDED.fssai_number,
    cuisine_summary = EXCLUDED.cuisine_summary,
    is_pure_veg = EXCLUDED.is_pure_veg,
    guidelines_checklist = EXCLUDED.guidelines_checklist,
    guidelines_accepted_at = EXCLUDED.guidelines_accepted_at,
    kyc_doc_keys = EXCLUDED.kyc_doc_keys,
    status = EXCLUDED.status,
    admin_note = NULL,
    legal_full_name = COALESCE(EXCLUDED.legal_full_name, public.chef_onboarding_applications.legal_full_name),
    gender = COALESCE(EXCLUDED.gender, public.chef_onboarding_applications.gender),
    date_of_birth = COALESCE(EXCLUDED.date_of_birth, public.chef_onboarding_applications.date_of_birth),
    private_phone = COALESCE(EXCLUDED.private_phone, public.chef_onboarding_applications.private_phone),
    updated_at = now()
  WHERE public.chef_onboarding_applications.status IN ('draft', 'changes_requested')
  RETURNING id INTO v_app_id;

  IF v_app_id IS NULL THEN
    RAISE EXCEPTION 'Application cannot be edited or resubmitted' USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.audit_logs (
    actor_id, actor_role, action, entity_type, entity_id, metadata
  ) VALUES (
    v_uid,
    'customer',
    CASE WHEN p_submit THEN 'chef_application.submitted' ELSE 'chef_application.draft_saved' END,
    'chef_onboarding_applications',
    v_app_id::text,
    jsonb_build_object('status', v_next_status, 'locality_id', p_locality_id, 'is_pure_veg', v_pure_veg)
  );

  RETURN jsonb_build_object('application_id', v_app_id, 'status', v_next_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.review_chef_application(
  p_application_id uuid,
  p_decision text,
  p_note text DEFAULT NULL,
  p_grant_verified_badge boolean DEFAULT false,
  p_fssai_verified boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin uuid := auth.uid();
  v_app record;
  v_note text := NULLIF(btrim(COALESCE(p_note, '')), '');
  v_kitchen_id uuid;
  v_base_slug text;
  v_slug text;
  v_grant boolean := COALESCE(p_grant_verified_badge, false);
  v_fssai_ok boolean := COALESCE(p_fssai_verified, false);
BEGIN
  IF v_admin IS NULL OR NOT public.is_admin_aal2() THEN
    RAISE EXCEPTION 'Admin AAL2 MFA required' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_decision NOT IN ('approved', 'changes_requested', 'rejected') THEN
    RAISE EXCEPTION 'Invalid review decision' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_app
  FROM public.chef_onboarding_applications
  WHERE id = p_application_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Application not found' USING ERRCODE = 'check_violation';
  END IF;
  IF v_app.status <> 'submitted' THEN
    RAISE EXCEPTION 'Application must be in submitted state' USING ERRCODE = 'check_violation';
  END IF;
  IF p_decision <> 'approved' AND (v_note IS NULL OR char_length(v_note) < 3) THEN
    RAISE EXCEPTION 'Feedback note of at least 3 characters is required' USING ERRCODE = 'check_violation';
  END IF;

  IF p_decision = 'approved' THEN
    SELECT id INTO v_kitchen_id
    FROM public.kitchens
    WHERE owner_profile_id = v_app.user_id
      AND status <> 'archived'
    ORDER BY created_at ASC
    LIMIT 1
    FOR UPDATE;

    IF v_kitchen_id IS NULL THEN
      v_base_slug := COALESCE(
        NULLIF(rtrim(trim(both '-' from regexp_replace(lower(v_app.kitchen_name), '[^a-z0-9]+', '-', 'g')), '-'), ''),
        'kitchen'
      );
      v_slug := left(v_base_slug, 60) || '-' || substr(replace(v_app.id::text, '-', ''), 1, 8);
      INSERT INTO public.kitchens (
        owner_profile_id, locality_id, slug, display_name, description, fssai_number,
        is_pure_veg, is_verified_chef, status, is_accepting_orders, approved_by, approved_at,
        latitude, longitude, delivery_radius_km
      ) VALUES (
        v_app.user_id, v_app.locality_id, v_slug, v_app.kitchen_name, v_app.cuisine_summary, v_app.fssai_number,
        v_app.is_pure_veg, v_grant, 'approved', true, v_admin, now(),
        v_app.latitude, v_app.longitude, v_app.delivery_radius_km
      ) RETURNING id INTO v_kitchen_id;
    ELSE
      UPDATE public.kitchens
      SET status = 'approved',
          is_accepting_orders = true,
          approved_by = v_admin,
          approved_at = now(),
          locality_id = v_app.locality_id,
          fssai_number = v_app.fssai_number,
          is_pure_veg = v_app.is_pure_veg,
          is_verified_chef = COALESCE(is_verified_chef, false) OR v_grant,
          latitude = v_app.latitude,
          longitude = v_app.longitude,
          delivery_radius_km = v_app.delivery_radius_km
      WHERE id = v_kitchen_id;
    END IF;

    IF v_app.legal_full_name IS NOT NULL
      AND v_app.gender IS NOT NULL
      AND v_app.date_of_birth IS NOT NULL
      AND v_app.private_phone IS NOT NULL
    THEN
      INSERT INTO public.chef_private_profiles (
        user_id, kitchen_id, legal_full_name, gender, date_of_birth, private_phone,
        kyc_doc_key, fssai_doc_key, kitchen_photo_key, kyc_verified_at, fssai_verified_at, verified_by
      ) VALUES (
        v_app.user_id, v_kitchen_id, btrim(v_app.legal_full_name), v_app.gender, v_app.date_of_birth, v_app.private_phone,
        NULLIF(btrim(COALESCE(v_app.kyc_doc_keys->>'govIdKey', '')), ''),
        NULLIF(btrim(COALESCE(v_app.kyc_doc_keys->>'fssaiCertKey', '')), ''),
        NULLIF(btrim(COALESCE(v_app.kyc_doc_keys->>'kitchenPhotoKey', '')), ''),
        CASE WHEN v_grant THEN now() ELSE NULL END,
        CASE WHEN v_fssai_ok THEN now() ELSE NULL END,
        CASE WHEN v_grant OR v_fssai_ok THEN v_admin ELSE NULL END
      )
      ON CONFLICT (user_id) DO UPDATE SET
        kitchen_id = EXCLUDED.kitchen_id,
        legal_full_name = EXCLUDED.legal_full_name,
        gender = EXCLUDED.gender,
        date_of_birth = EXCLUDED.date_of_birth,
        private_phone = EXCLUDED.private_phone,
        kyc_doc_key = COALESCE(EXCLUDED.kyc_doc_key, public.chef_private_profiles.kyc_doc_key),
        fssai_doc_key = COALESCE(EXCLUDED.fssai_doc_key, public.chef_private_profiles.fssai_doc_key),
        kitchen_photo_key = COALESCE(EXCLUDED.kitchen_photo_key, public.chef_private_profiles.kitchen_photo_key),
        kyc_verified_at = CASE WHEN v_grant THEN COALESCE(public.chef_private_profiles.kyc_verified_at, now()) ELSE public.chef_private_profiles.kyc_verified_at END,
        fssai_verified_at = CASE WHEN v_fssai_ok THEN COALESCE(public.chef_private_profiles.fssai_verified_at, now()) ELSE public.chef_private_profiles.fssai_verified_at END,
        verified_by = CASE WHEN v_grant OR v_fssai_ok THEN v_admin ELSE public.chef_private_profiles.verified_by END,
        updated_at = now();
    ELSIF v_grant THEN
      RAISE EXCEPTION 'Chef personal details are required before granting Verified Chef badge'
        USING ERRCODE = 'check_violation';
    END IF;

    INSERT INTO public.user_roles (profile_id, role, granted_by)
    VALUES (v_app.user_id, 'chef'::public.user_role, v_admin)
    ON CONFLICT (profile_id, role) WHERE revoked_at IS NULL DO NOTHING;
  END IF;

  UPDATE public.chef_onboarding_applications
  SET status = p_decision,
      admin_note = v_note,
      reviewed_by = v_admin,
      reviewed_at = now(),
      created_kitchen_id = COALESCE(v_kitchen_id, created_kitchen_id),
      updated_at = now()
  WHERE id = v_app.id;

  INSERT INTO public.audit_logs (
    actor_id, actor_role, action, entity_type, entity_id, metadata
  ) VALUES (
    v_admin, 'admin', 'chef_application.reviewed', 'chef_onboarding_applications', v_app.id::text,
    jsonb_build_object('decision', p_decision, 'created_kitchen_id', v_kitchen_id, 'is_verified_chef', v_grant, 'fssai_verified', v_fssai_ok, 'note', v_note)
  );

  RETURN jsonb_build_object('application_id', v_app.id, 'status', p_decision, 'created_kitchen_id', v_kitchen_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.review_chef_verification_request(
  p_request_id uuid,
  p_decision text,
  p_grant_verified_badge boolean DEFAULT false,
  p_fssai_verified boolean DEFAULT false,
  p_cover_image_url text DEFAULT NULL,
  p_admin_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin uuid := auth.uid();
  v_req record;
  v_prof public.chef_private_profiles%ROWTYPE;
  v_app record;
  v_notes text := NULLIF(btrim(COALESCE(p_admin_notes, '')), '');
  v_cover text := NULLIF(btrim(COALESCE(p_cover_image_url, '')), '');
  v_grant boolean := COALESCE(p_grant_verified_badge, false);
  v_fssai_ok boolean := COALESCE(p_fssai_verified, false);
  v_name text;
  v_gender text;
  v_dob date;
  v_phone text;
  v_cover_after text;
  v_existing_verified boolean := false;
  v_effective_verified boolean := false;
  v_effective_fssai boolean := false;
BEGIN
  IF v_admin IS NULL OR NOT public.is_admin_aal2() THEN
    RAISE EXCEPTION 'Admin AAL2 MFA required' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Invalid review decision' USING ERRCODE = 'check_violation';
  END IF;
  IF p_decision = 'rejected' AND (v_notes IS NULL OR char_length(v_notes) < 3) THEN
    RAISE EXCEPTION 'Rejection notes of at least 3 characters are required' USING ERRCODE = 'check_violation';
  END IF;
  IF v_cover IS NOT NULL AND (v_cover !~* '^https://' OR position('/kyc/' in lower(v_cover)) > 0 OR char_length(v_cover) > 500) THEN
    RAISE EXCEPTION 'Cover image URL must be a valid public HTTPS URL' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_req
  FROM public.chef_verification_requests
  WHERE id = p_request_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Verification request not found' USING ERRCODE = 'check_violation';
  END IF;
  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'Verification request is no longer pending' USING ERRCODE = 'check_violation';
  END IF;

  IF p_decision = 'approved' THEN
    SELECT is_verified_chef INTO v_existing_verified
    FROM public.kitchens
    WHERE id = v_req.kitchen_id
    FOR UPDATE;

    v_effective_verified := COALESCE(v_existing_verified, false) OR v_grant;
    v_effective_fssai := v_fssai_ok;

    SELECT * INTO v_prof
    FROM public.chef_private_profiles
    WHERE user_id = v_req.user_id
    FOR UPDATE;

    IF FOUND THEN
      v_effective_verified := v_effective_verified OR (v_prof.kyc_verified_at IS NOT NULL);
      v_effective_fssai := v_effective_fssai OR (v_prof.fssai_verified_at IS NOT NULL);

      UPDATE public.chef_private_profiles
      SET kitchen_id = v_req.kitchen_id,
          legal_full_name = COALESCE(NULLIF(btrim(v_req.proposed_legal_full_name), ''), legal_full_name),
          gender = COALESCE(v_req.proposed_gender, gender),
          date_of_birth = COALESCE(v_req.proposed_date_of_birth, date_of_birth),
          private_phone = COALESCE(v_req.proposed_private_phone, private_phone),
          kyc_doc_key = COALESCE(v_req.proposed_kyc_doc_key, kyc_doc_key),
          fssai_doc_key = COALESCE(v_req.proposed_fssai_doc_key, fssai_doc_key),
          kitchen_photo_key = COALESCE(v_req.proposed_kitchen_photo_key, kitchen_photo_key),
          kyc_verified_at = CASE WHEN v_grant THEN COALESCE(kyc_verified_at, now()) ELSE kyc_verified_at END,
          fssai_verified_at = CASE WHEN v_fssai_ok THEN COALESCE(fssai_verified_at, now()) ELSE fssai_verified_at END,
          verified_by = CASE WHEN v_grant OR v_fssai_ok THEN v_admin ELSE verified_by END,
          updated_at = now()
      WHERE user_id = v_req.user_id;
    ELSE
      SELECT legal_full_name, gender, date_of_birth, private_phone
      INTO v_app
      FROM public.chef_onboarding_applications
      WHERE user_id = v_req.user_id;

      v_name := COALESCE(NULLIF(btrim(v_req.proposed_legal_full_name), ''), v_app.legal_full_name);
      v_gender := COALESCE(v_req.proposed_gender, v_app.gender);
      v_dob := COALESCE(v_req.proposed_date_of_birth, v_app.date_of_birth);
      v_phone := COALESCE(v_req.proposed_private_phone, v_app.private_phone);

      IF v_name IS NOT NULL AND v_gender IS NOT NULL AND v_dob IS NOT NULL AND v_phone IS NOT NULL THEN
        INSERT INTO public.chef_private_profiles (
          user_id, kitchen_id, legal_full_name, gender, date_of_birth, private_phone,
          kyc_doc_key, fssai_doc_key, kitchen_photo_key, kyc_verified_at, fssai_verified_at, verified_by
        ) VALUES (
          v_req.user_id, v_req.kitchen_id, v_name, v_gender, v_dob, v_phone,
          v_req.proposed_kyc_doc_key, v_req.proposed_fssai_doc_key, v_req.proposed_kitchen_photo_key,
          CASE WHEN v_grant THEN now() ELSE NULL END,
          CASE WHEN v_fssai_ok THEN now() ELSE NULL END,
          CASE WHEN v_grant OR v_fssai_ok THEN v_admin ELSE NULL END
        );
      ELSIF v_grant THEN
        RAISE EXCEPTION 'Chef personal details are required before granting Verified Chef badge'
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;

    UPDATE public.kitchens
    SET is_verified_chef = v_effective_verified,
        cover_image_url = COALESCE(v_cover, cover_image_url),
        updated_at = now()
    WHERE id = v_req.kitchen_id
    RETURNING cover_image_url INTO v_cover_after;

    UPDATE public.chef_verification_requests
    SET status = 'approved',
        kyc_matched = v_effective_verified,
        fssai_matched = v_effective_fssai,
        cover_photo_approved = (v_cover IS NOT NULL),
        admin_notes = v_notes,
        reviewed_by = v_admin,
        reviewed_at = now(),
        updated_at = now()
    WHERE id = v_req.id;
  ELSE
    UPDATE public.chef_verification_requests
    SET status = 'rejected',
        kyc_matched = false,
        fssai_matched = false,
        cover_photo_approved = false,
        admin_notes = v_notes,
        reviewed_by = v_admin,
        reviewed_at = now(),
        updated_at = now()
    WHERE id = v_req.id;
  END IF;

  INSERT INTO public.audit_logs (
    actor_id, actor_role, action, entity_type, entity_id, metadata
  ) VALUES (
    v_admin, 'admin', 'chef_verification_request.reviewed', 'chef_verification_requests', v_req.id::text,
    jsonb_build_object(
      'kitchen_id', v_req.kitchen_id,
      'decision', p_decision,
      'is_verified_chef', v_effective_verified,
      'fssai_verified', v_effective_fssai,
      'cover_photo_approved', (v_cover IS NOT NULL)
    )
  );

  RETURN jsonb_build_object(
    'request_id', v_req.id,
    'kitchen_id', v_req.kitchen_id,
    'status', p_decision,
    'is_verified_chef', v_effective_verified,
    'cover_image_url', v_cover_after
  );
END;
$$;

-- =============================================================================
-- 3. Close 2x Refund Capacity Loophole & Harden Wallet/Razorpay Guards
-- =============================================================================

CREATE OR REPLACE FUNCTION public.enforce_refund_guards()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_payment_order_id UUID;
  v_payment_sub_id UUID;
  v_payment_status public.manual_upi_status;
  v_payment_amount BIGINT;
  v_wallet_applied BIGINT := 0;
  v_wallet_reversed BIGINT := 0;
  v_refundable_cap BIGINT := 0;
  v_other_reserved BIGINT;
  v_other_original BIGINT;
BEGIN
  SELECT p.order_id, p.subscription_id, p.status, p.amount_paise
  INTO v_payment_order_id, v_payment_sub_id, v_payment_status, v_payment_amount
  FROM public.payments p
  WHERE p.id = NEW.payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Referenced payment % does not exist', NEW.payment_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF NEW.order_id IS NOT NULL THEN
    SELECT COALESCE(o.wallet_applied_paise, 0)::BIGINT
    INTO v_wallet_applied
    FROM public.orders o
    WHERE o.id = NEW.order_id;

    -- Subtract prior order_reversal wallet credits so auto-reversed wallet tender cannot be re-refunded.
    SELECT COALESCE(SUM(wt.amount_paise), 0)::BIGINT
    INTO v_wallet_reversed
    FROM public.wallet_transactions wt
    WHERE wt.order_id = NEW.order_id
      AND wt.direction = 'credit'
      AND wt.source_type = 'order_reversal';
  END IF;

  IF v_payment_order_id IS DISTINCT FROM NEW.order_id
    OR v_payment_sub_id IS DISTINCT FROM NEW.subscription_id
  THEN
    RAISE EXCEPTION 'Refund payment % does not match target order or subscription', NEW.payment_id
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_payment_status <> 'verified'::public.manual_upi_status THEN
    RAISE EXCEPTION 'Refunds are only allowed against verified payments (current status: %)', v_payment_status
      USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'requested'::public.manual_refund_status THEN
      RAISE EXCEPTION 'New refunds must originate in requested status (got %)', NEW.status
        USING ERRCODE = 'check_violation';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.order_id IS DISTINCT FROM OLD.order_id
      OR NEW.subscription_id IS DISTINCT FROM OLD.subscription_id
      OR NEW.payment_id <> OLD.payment_id
      OR NEW.amount_paise <> OLD.amount_paise
    THEN
      RAISE EXCEPTION 'Refund target, payment_id, and amount_paise are immutable after creation'
        USING ERRCODE = 'check_violation';
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status THEN
      IF OLD.status = 'requested'::public.manual_refund_status
        AND NEW.status IN ('approved'::public.manual_refund_status, 'rejected'::public.manual_refund_status)
      THEN
        NULL;
      ELSIF OLD.status = 'requested'::public.manual_refund_status
        AND NEW.status = 'processed'::public.manual_refund_status
        AND NEW.refund_destination = 'wallet_credits'
      THEN
        NULL;
      ELSIF OLD.status = 'approved'::public.manual_refund_status
        AND NEW.status IN ('processed'::public.manual_refund_status, 'rejected'::public.manual_refund_status)
      THEN
        NULL;
      ELSE
        RAISE EXCEPTION 'Invalid refund transition from % to %', OLD.status, NEW.status
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  END IF;

  IF NEW.status <> 'rejected'::public.manual_refund_status THEN
    SELECT
      COALESCE(SUM(r.amount_paise), 0),
      COALESCE(SUM(CASE WHEN r.refund_destination = 'original_source' THEN r.amount_paise ELSE 0 END), 0)
    INTO v_other_reserved, v_other_original
    FROM public.refunds r
    WHERE r.id <> NEW.id
      AND r.payment_id = NEW.payment_id
      AND r.status <> 'rejected'::public.manual_refund_status;

    v_refundable_cap := GREATEST(0::BIGINT, (v_payment_amount + v_wallet_applied) - v_wallet_reversed);

    IF v_other_reserved + NEW.amount_paise > v_refundable_cap THEN
      RAISE EXCEPTION 'Cumulative refund amount (% + %) exceeds remaining refundable total (% after % wallet reversal)',
        v_other_reserved, NEW.amount_paise, v_refundable_cap, v_wallet_reversed
        USING ERRCODE = 'check_violation';
    END IF;

    IF NEW.refund_destination = 'original_source'
      AND (v_other_original + NEW.amount_paise > v_payment_amount)
    THEN
      RAISE EXCEPTION 'Cumulative original-source refund (% + %) exceeds cash payment amount (%)',
        v_other_original, NEW.amount_paise, v_payment_amount
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_release_order_wallet(p_order_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_acct public.wallet_accounts%ROWTYPE;
  v_promo_idem TEXT;
  v_refund_idem TEXT;
  v_promo_already BOOLEAN := false;
  v_refund_already BOOLEAN := false;
  v_promo_returned INTEGER := 0;
  v_refund_returned INTEGER := 0;
  v_running_bal INTEGER := 0;
  v_orig_promo_exp TIMESTAMPTZ;
  v_promo_expires_at TIMESTAMPTZ;
  v_has_wallet_ledger_debit BOOLEAN := false;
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
  IF p_order_id IS NULL THEN
    RETURN jsonb_build_object('released', false, 'reason', 'missing_order_id');
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('released', false, 'reason', 'order_not_found');
  END IF;

  IF v_order.wallet_applied_paise <= 0 THEN
    RETURN jsonb_build_object('released', false, 'reason', 'no_wallet_applied', 'orderId', v_order.id);
  END IF;

  IF v_order.status NOT IN (
    'cancelled'::public.order_status,
    'rejected'::public.order_status,
    'expired'::public.order_status
  ) THEN
    RAISE EXCEPTION 'Wallet credits can only be released for cancelled, rejected, or expired orders (status: %)', v_order.status
      USING ERRCODE = 'check_violation';
  END IF;

  v_promo_idem := format('wallet:order_reversal:%s:promo', v_order.id);
  v_refund_idem := format('wallet:order_reversal:%s:refund', v_order.id);

  SELECT EXISTS (SELECT 1 FROM public.wallet_transactions WHERE idempotency_key = v_promo_idem) INTO v_promo_already;
  SELECT EXISTS (SELECT 1 FROM public.wallet_transactions WHERE idempotency_key = v_refund_idem) INTO v_refund_already;

  IF (v_order.wallet_promo_applied_paise = 0 OR v_promo_already)
    AND (v_order.wallet_refund_applied_paise = 0 OR v_refund_already)
  THEN
    RETURN jsonb_build_object(
      'released', false,
      'alreadyReleased', true,
      'orderId', v_order.id,
      'releasedPaise', 0
    );
  END IF;

  INSERT INTO public.wallet_accounts (user_id)
  VALUES (v_order.customer_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_acct
  FROM public.wallet_accounts
  WHERE user_id = v_order.customer_id
  FOR UPDATE;

  v_running_bal := v_acct.refund_balance_paise + v_acct.promo_balance_paise;

  IF v_order.wallet_promo_applied_paise > 0 AND NOT v_promo_already THEN
    -- Preserve original consumed promo expiry rather than extending every reversal to +30 days.
    SELECT MAX(wt.expires_at)
    INTO v_orig_promo_exp
    FROM public.wallet_transactions wt
    WHERE wt.user_id = v_order.customer_id
      AND wt.direction = 'credit'
      AND wt.bucket = 'promo'
      AND wt.created_at <= v_order.created_at
      AND wt.expires_at IS NOT NULL
      AND wt.remaining_paise < wt.amount_paise;

    IF v_orig_promo_exp IS NULL THEN
      SELECT MAX(wt.expires_at)
      INTO v_orig_promo_exp
      FROM public.wallet_transactions wt
      WHERE wt.user_id = v_order.customer_id
        AND wt.direction = 'credit'
        AND wt.bucket = 'promo'
        AND wt.created_at <= v_order.created_at
        AND wt.expires_at IS NOT NULL;
    END IF;

    IF v_orig_promo_exp IS NULL THEN
      v_promo_expires_at := now() + interval '3 days';
    ELSIF v_orig_promo_exp <= now() AND v_order.created_at <= v_orig_promo_exp THEN
      v_promo_expires_at := now() + interval '3 days';
    ELSE
      v_promo_expires_at := v_orig_promo_exp;
    END IF;

    v_promo_returned := v_order.wallet_promo_applied_paise;
    v_running_bal := v_running_bal + v_promo_returned;

    INSERT INTO public.wallet_transactions (
      user_id, direction, bucket, source_type, amount_paise, remaining_paise, balance_after_paise,
      order_id, description, idempotency_key, expires_at
    ) VALUES (
      v_order.customer_id, 'credit', 'promo', 'order_reversal', v_promo_returned, v_promo_returned, v_running_bal,
      v_order.id, format('Returned promo credits from %s order %s', v_order.status, v_order.order_number),
      v_promo_idem, v_promo_expires_at
    );
  END IF;

  IF v_order.wallet_refund_applied_paise > 0 AND NOT v_refund_already THEN
    v_refund_returned := v_order.wallet_refund_applied_paise;
    v_running_bal := v_running_bal + v_refund_returned;

    INSERT INTO public.wallet_transactions (
      user_id, direction, bucket, source_type, amount_paise, remaining_paise, balance_after_paise,
      order_id, description, idempotency_key, expires_at
    ) VALUES (
      v_order.customer_id, 'credit', 'refund', 'order_reversal', v_refund_returned, 0, v_running_bal,
      v_order.id, format('Returned refund credits from %s order %s', v_order.status, v_order.order_number),
      v_refund_idem, NULL
    );
  END IF;

  UPDATE public.wallet_accounts
  SET promo_balance_paise = promo_balance_paise + v_promo_returned,
      refund_balance_paise = refund_balance_paise + v_refund_returned
  WHERE user_id = v_order.customer_id;

  SELECT EXISTS (
    SELECT 1 FROM public.ledger_entries le
    WHERE le.order_id = v_order.id
      AND le.account_code = 'CUSTOMER_WALLET_LIABILITY'::public.ledger_account_code
      AND le.direction = 'debit'
  ) INTO v_has_wallet_ledger_debit;

  IF v_has_wallet_ledger_debit
    AND (v_promo_returned + v_refund_returned) > 0
    AND NOT EXISTS (
      SELECT 1 FROM public.ledger_journals
      WHERE idempotency_key = format('ledger:wallet_reversal:%s', v_order.id)
    )
  THEN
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
    WHERE lj.reference_type IN ('refund_approved', 'wallet_order_reversal')
      AND le.order_id = v_order.id
      AND le.direction = 'debit';

    v_rem_kitchen := GREATEST(0::BIGINT, v_cap_kitchen - v_prev_kitchen);
    v_rem_comm := GREATEST(0::BIGINT, v_cap_comm - v_prev_comm);
    v_rem_deliv := GREATEST(0::BIGINT, v_cap_deliv - v_prev_deliv);
    v_rem_tax := GREATEST(0::BIGINT, v_cap_tax - v_prev_tax);
    v_rem_total := v_rem_kitchen + v_rem_comm + v_rem_deliv + v_rem_tax;

    IF v_rem_total > 0 AND (v_promo_returned + v_refund_returned) <= v_rem_total THEN
      v_d_kitchen := LEAST(v_rem_kitchen, ROUND((((v_promo_returned + v_refund_returned)::NUMERIC) * v_rem_kitchen) / v_rem_total)::BIGINT);
      v_d_comm := LEAST(v_rem_comm, ROUND((((v_promo_returned + v_refund_returned)::NUMERIC) * v_rem_comm) / v_rem_total)::BIGINT);
      v_d_deliv := LEAST(v_rem_deliv, ROUND((((v_promo_returned + v_refund_returned)::NUMERIC) * v_rem_deliv) / v_rem_total)::BIGINT);
      v_d_tax := LEAST(v_rem_tax, ROUND((((v_promo_returned + v_refund_returned)::NUMERIC) * v_rem_tax) / v_rem_total)::BIGINT);
      v_unallocated := (v_promo_returned + v_refund_returned) - (v_d_kitchen + v_d_comm + v_d_deliv + v_d_tax);

      IF v_unallocated > 0 THEN
        v_take := LEAST(v_unallocated, v_rem_kitchen - v_d_kitchen);
        v_d_kitchen := v_d_kitchen + v_take; v_unallocated := v_unallocated - v_take;
        v_take := LEAST(v_unallocated, v_rem_comm - v_d_comm);
        v_d_comm := v_d_comm + v_take; v_unallocated := v_unallocated - v_take;
        v_take := LEAST(v_unallocated, v_rem_deliv - v_d_deliv);
        v_d_deliv := v_d_deliv + v_take; v_unallocated := v_unallocated - v_take;
        v_take := LEAST(v_unallocated, v_rem_tax - v_d_tax);
        v_d_tax := v_d_tax + v_take; v_unallocated := v_unallocated - v_take;
      ELSIF v_unallocated < 0 THEN
        v_take := LEAST(-v_unallocated, v_d_kitchen);
        v_d_kitchen := v_d_kitchen - v_take; v_unallocated := v_unallocated + v_take;
        v_take := LEAST(-v_unallocated, v_d_comm);
        v_d_comm := v_d_comm - v_take; v_unallocated := v_unallocated + v_take;
        v_take := LEAST(-v_unallocated, v_d_deliv);
        v_d_deliv := v_d_deliv - v_take; v_unallocated := v_unallocated + v_take;
        v_take := LEAST(-v_unallocated, v_d_tax);
        v_d_tax := v_d_tax - v_take; v_unallocated := v_unallocated + v_take;
      END IF;
      v_d_abs := GREATEST(0::BIGINT, v_unallocated);
    ELSE
      v_d_abs := v_promo_returned + v_refund_returned;
    END IF;

    INSERT INTO public.ledger_journals (
      id, reference_type, reference_id, idempotency_key, description, created_by
    ) VALUES (
      v_journal_id,
      'wallet_order_reversal',
      v_order.id,
      format('ledger:wallet_reversal:%s', v_order.id),
      format('Wallet credit reversal for %s order %s', v_order.status, v_order.order_number),
      NULL
    );

    IF v_d_kitchen > 0 THEN
      INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id)
      VALUES (v_journal_id, 'KITCHEN_PAYABLE'::public.ledger_account_code, 'debit', v_d_kitchen, v_order.kitchen_id, v_order.id);
    END IF;
    IF v_d_comm > 0 THEN
      INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id)
      VALUES (v_journal_id, 'PLATFORM_COMMISSION_REVENUE'::public.ledger_account_code, 'debit', v_d_comm, v_order.kitchen_id, v_order.id);
    END IF;
    IF v_d_deliv > 0 THEN
      INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id)
      VALUES (v_journal_id, 'DELIVERY_FEE_REVENUE'::public.ledger_account_code, 'debit', v_d_deliv, NULL, v_order.id);
    END IF;
    IF v_d_tax > 0 THEN
      INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id)
      VALUES (v_journal_id, 'TAX_PAYABLE'::public.ledger_account_code, 'debit', v_d_tax, v_order.kitchen_id, v_order.id);
    END IF;
    IF v_d_abs > 0 THEN
      INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id)
      VALUES (v_journal_id, 'PLATFORM_ABSORPTION_EXPENSE'::public.ledger_account_code, 'debit', v_d_abs, v_order.kitchen_id, v_order.id);
    END IF;

    INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id)
    VALUES (v_journal_id, 'CUSTOMER_WALLET_LIABILITY'::public.ledger_account_code, 'credit', v_promo_returned + v_refund_returned, NULL, v_order.id);
  END IF;

  INSERT INTO public.audit_logs (
    actor_id, actor_role, action, entity_type, entity_id, metadata
  ) VALUES (
    NULL,
    'system',
    'wallet.order_reversal',
    'orders',
    v_order.id::TEXT,
    jsonb_build_object(
      'order_number', v_order.order_number,
      'order_status', v_order.status,
      'promo_returned_paise', v_promo_returned,
      'refund_returned_paise', v_refund_returned
    )
  );

  RETURN jsonb_build_object(
    'released', true,
    'alreadyReleased', false,
    'orderId', v_order.id,
    'releasedPaise', v_promo_returned + v_refund_returned,
    'promoReturnedPaise', v_promo_returned,
    'refundReturnedPaise', v_refund_returned
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_credit_wallet(
  p_user_id UUID,
  p_bucket TEXT,
  p_source_type TEXT,
  p_amount_paise INTEGER,
  p_description TEXT,
  p_idempotency_key TEXT,
  p_order_id UUID DEFAULT NULL,
  p_subscription_id UUID DEFAULT NULL,
  p_refund_id UUID DEFAULT NULL,
  p_expires_at TIMESTAMPTZ DEFAULT NULL,
  p_actor_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_idem TEXT := btrim(COALESCE(p_idempotency_key, ''));
  v_desc TEXT := btrim(COALESCE(p_description, ''));
  v_existing public.wallet_transactions%ROWTYPE;
  v_acct public.wallet_accounts%ROWTYPE;
  v_expires_at TIMESTAMPTZ := p_expires_at;
  v_promo_days INTEGER;
  v_next_refund INTEGER;
  v_next_promo INTEGER;
  v_balance_after INTEGER;
  v_tx_id UUID := gen_random_uuid();
  v_journal_id UUID := gen_random_uuid();
  v_ledger_idem TEXT;
  v_debit_acct public.ledger_account_code;
  v_actor_role TEXT;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'user_id is required' USING ERRCODE = 'check_violation';
  END IF;

  IF p_bucket NOT IN ('refund', 'promo') THEN
    RAISE EXCEPTION 'Invalid wallet bucket: %', p_bucket USING ERRCODE = 'check_violation';
  END IF;

  IF p_source_type NOT IN ('instant_refund', 'referral_reward', 'cashback', 'admin_goodwill', 'order_reversal') THEN
    RAISE EXCEPTION 'Invalid wallet credit source_type: %', p_source_type USING ERRCODE = 'check_violation';
  END IF;

  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Wallet credit amount_paise must be positive' USING ERRCODE = 'check_violation';
  END IF;

  IF char_length(v_desc) < 2 OR char_length(v_desc) > 240 THEN
    RAISE EXCEPTION 'Description must be between 2 and 240 characters' USING ERRCODE = 'check_violation';
  END IF;

  IF char_length(v_idem) < 8 OR char_length(v_idem) > 160 THEN
    RAISE EXCEPTION 'Idempotency key must be between 8 and 160 characters' USING ERRCODE = 'check_violation';
  END IF;

  IF p_bucket = 'refund' AND p_expires_at IS NOT NULL THEN
    RAISE EXCEPTION 'Refund wallet credits must never expire (expires_at must be NULL)'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_bucket = 'promo' AND v_expires_at IS NULL THEN
    v_promo_days := GREATEST(1, public._get_runtime_config_int('wallet.promoExpiryDays', 180))::INTEGER;
    v_expires_at := now() + make_interval(days => v_promo_days);
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('wallet_credit:' || v_idem));

  SELECT * INTO v_existing
  FROM public.wallet_transactions
  WHERE idempotency_key = v_idem;

  IF FOUND THEN
    IF v_existing.user_id IS DISTINCT FROM p_user_id THEN
      RAISE EXCEPTION 'Idempotency key % is already bound to a different user', v_idem
        USING ERRCODE = '22023';
    END IF;

    RETURN jsonb_build_object(
      'transactionId', v_existing.id,
      'userId', v_existing.user_id,
      'bucket', v_existing.bucket,
      'sourceType', v_existing.source_type,
      'amountPaise', v_existing.amount_paise,
      'balanceAfterPaise', v_existing.balance_after_paise,
      'expiresAt', v_existing.expires_at,
      'idempotentReplay', true
    );
  END IF;

  INSERT INTO public.wallet_accounts (user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_acct
  FROM public.wallet_accounts
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF p_bucket = 'refund' THEN
    v_next_refund := v_acct.refund_balance_paise + p_amount_paise;
    v_next_promo := v_acct.promo_balance_paise;
  ELSE
    v_next_refund := v_acct.refund_balance_paise;
    v_next_promo := v_acct.promo_balance_paise + p_amount_paise;
  END IF;
  v_balance_after := v_next_refund + v_next_promo;

  UPDATE public.wallet_accounts
  SET refund_balance_paise = v_next_refund,
      promo_balance_paise = v_next_promo
  WHERE user_id = p_user_id;

  INSERT INTO public.wallet_transactions (
    id, user_id, direction, bucket, source_type, amount_paise, remaining_paise,
    balance_after_paise, order_id, subscription_id, refund_id, description,
    idempotency_key, expires_at, created_by
  ) VALUES (
    v_tx_id, p_user_id, 'credit', p_bucket, p_source_type, p_amount_paise,
    CASE WHEN p_bucket = 'promo' THEN p_amount_paise ELSE 0 END,
    v_balance_after, p_order_id, p_subscription_id, p_refund_id, v_desc,
    v_idem, CASE WHEN p_bucket = 'promo' THEN v_expires_at ELSE NULL END, p_actor_id
  );

  v_ledger_idem := CASE
    WHEN p_source_type = 'instant_refund' AND p_refund_id IS NOT NULL
      THEN format('ledger:refund_processed:%s', p_refund_id)
    ELSE format('ledger:wallet_credit:%s', v_idem)
  END;

  v_debit_acct := CASE
    WHEN p_source_type = 'instant_refund' THEN 'CUSTOMER_REFUND_PAYABLE'::public.ledger_account_code
    WHEN p_source_type = 'order_reversal' THEN 'PLATFORM_ABSORPTION_EXPENSE'::public.ledger_account_code
    ELSE 'WALLET_PROMO_EXPENSE'::public.ledger_account_code
  END;

  IF NOT EXISTS (SELECT 1 FROM public.ledger_journals WHERE idempotency_key = v_ledger_idem) THEN
    INSERT INTO public.ledger_journals (
      id, reference_type, reference_id, idempotency_key, description, created_by
    ) VALUES (
      v_journal_id,
      CASE WHEN p_source_type = 'instant_refund' THEN 'refund_processed' ELSE 'wallet_credit' END,
      COALESCE(p_refund_id, v_tx_id),
      v_ledger_idem,
      left(format('Wallet credit (%s): %s', p_source_type, v_desc), 300),
      p_actor_id
    );

    INSERT INTO public.ledger_entries (
      journal_id, account_code, direction, amount_paise, order_id, subscription_id
    ) VALUES
      (v_journal_id, v_debit_acct, 'debit', p_amount_paise, p_order_id, p_subscription_id),
      (v_journal_id, 'CUSTOMER_WALLET_LIABILITY'::public.ledger_account_code, 'credit', p_amount_paise, p_order_id, p_subscription_id);
  END IF;

  v_actor_role := CASE WHEN p_actor_id IS NOT NULL AND p_source_type IN ('admin_goodwill', 'instant_refund') THEN 'admin' ELSE 'system' END;

  INSERT INTO public.audit_logs (
    actor_id, actor_role, action, entity_type, entity_id, metadata
  ) VALUES (
    p_actor_id, v_actor_role, format('wallet.credit.%s', p_source_type), 'wallet_transactions', v_tx_id::TEXT,
    jsonb_build_object(
      'user_id', p_user_id,
      'bucket', p_bucket,
      'source_type', p_source_type,
      'amount_paise', p_amount_paise,
      'balance_after_paise', v_balance_after,
      'order_id', p_order_id,
      'subscription_id', p_subscription_id,
      'refund_id', p_refund_id
    )
  );

  RETURN jsonb_build_object(
    'transactionId', v_tx_id,
    'userId', p_user_id,
    'bucket', p_bucket,
    'sourceType', p_source_type,
    'amountPaise', p_amount_paise,
    'balanceAfterPaise', v_balance_after,
    'expiresAt', CASE WHEN p_bucket = 'promo' THEN v_expires_at ELSE NULL END,
    'idempotentReplay', false
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_razorpay_refund_processed(
  p_razorpay_payment_id TEXT,
  p_razorpay_refund_id TEXT,
  p_amount_paise INTEGER,
  p_status TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rzp_pay_id TEXT := btrim(COALESCE(p_razorpay_payment_id, ''));
  v_rzp_ref_id TEXT := btrim(COALESCE(p_razorpay_refund_id, ''));
  v_status TEXT := LOWER(btrim(COALESCE(p_status, '')));
  v_payment public.payments%ROWTYPE;
  v_refund public.refunds%ROWTYPE;
  v_journal_id UUID := gen_random_uuid();
  v_customer_id UUID;
BEGIN
  IF char_length(v_rzp_pay_id) < 4 OR char_length(v_rzp_ref_id) < 4 THEN
    RAISE EXCEPTION 'Razorpay payment and refund identifiers are required'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_status NOT IN ('processed', 'failed') THEN
    RAISE EXCEPTION 'Unsupported Razorpay refund webhook status: %', v_status
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Refund amount must be positive paise'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE razorpay_payment_id = v_rzp_pay_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'applied', false,
      'alreadyProcessed', false,
      'reason', 'payment_not_found'
    );
  END IF;

  -- Only match unbound approved rows on fallback so partial refunds with an existing provider_refund_id cannot collide.
  SELECT * INTO v_refund
  FROM public.refunds
  WHERE payment_id = v_payment.id
    AND (
      provider_refund_id = v_rzp_ref_id
      OR (
        provider_refund_id IS NULL
        AND status = 'approved'::public.manual_refund_status
        AND amount_paise = p_amount_paise::BIGINT
      )
    )
  ORDER BY created_at ASC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'applied', false,
      'alreadyProcessed', false,
      'reason', 'refund_record_not_found'
    );
  END IF;

  IF p_amount_paise::BIGINT <> v_refund.amount_paise THEN
    RAISE EXCEPTION 'refund_amount_mismatch: expected % paise, got % paise',
      v_refund.amount_paise, p_amount_paise
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_refund.order_id IS NOT NULL THEN
    SELECT customer_id INTO v_customer_id FROM public.orders WHERE id = v_refund.order_id;
  ELSE
    SELECT customer_id INTO v_customer_id FROM public.tiffin_subscriptions WHERE id = v_refund.subscription_id;
  END IF;

  IF v_status = 'processed' THEN
    IF v_refund.status = 'processed'::public.manual_refund_status
      AND v_refund.provider_refund_status = 'processed'
    THEN
      RETURN jsonb_build_object(
        'applied', false,
        'alreadyProcessed', true,
        'refundId', v_refund.id,
        'targetType', CASE WHEN v_refund.order_id IS NOT NULL THEN 'order' ELSE 'subscription' END,
        'targetId', COALESCE(v_refund.order_id, v_refund.subscription_id),
        'customerId', v_customer_id,
        'amountPaise', v_refund.amount_paise
      );
    END IF;

    UPDATE public.refunds
    SET status = 'processed'::public.manual_refund_status,
        approved_by = COALESCE(approved_by, requested_by),
        approved_at = COALESCE(approved_at, now()),
        processed_by = COALESCE(processed_by, approved_by, requested_by),
        processed_at = COALESCE(processed_at, now()),
        external_refund_reference = COALESCE(external_refund_reference, v_rzp_ref_id),
        provider_refund_id = v_rzp_ref_id,
        provider_refund_status = 'processed',
        failure_reason = NULL,
        admin_notes = COALESCE(admin_notes, 'Settled via Razorpay refund webhook')
    WHERE id = v_refund.id
    RETURNING * INTO v_refund;

    IF NOT EXISTS (
      SELECT 1 FROM public.ledger_journals
      WHERE idempotency_key = format('ledger:refund_processed:%s', v_refund.id)
    ) THEN
      INSERT INTO public.ledger_journals (
        id, reference_type, reference_id, idempotency_key, description, created_by
      ) VALUES (
        v_journal_id,
        'refund_processed',
        v_refund.id,
        format('ledger:refund_processed:%s', v_refund.id),
        format('Razorpay refund %s settled', v_rzp_ref_id),
        NULL
      );

      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id
      ) VALUES
        (v_journal_id, 'CUSTOMER_REFUND_PAYABLE'::public.ledger_account_code, 'debit', v_refund.amount_paise, NULL, v_refund.order_id, v_refund.subscription_id),
        (v_journal_id, 'PG_CLEARING'::public.ledger_account_code, 'credit', v_refund.amount_paise, NULL, v_refund.order_id, v_refund.subscription_id);
    END IF;

    INSERT INTO public.audit_logs (
      actor_id, actor_role, action, entity_type, entity_id, metadata
    ) VALUES (
      NULL, 'system', 'payment.razorpay.refund_processed', 'refunds', v_refund.id::TEXT,
      jsonb_build_object('razorpay_payment_id', v_rzp_pay_id, 'razorpay_refund_id', v_rzp_ref_id, 'amount_paise', v_refund.amount_paise, 'journal_id', v_journal_id)
    );

    RETURN jsonb_build_object(
      'applied', true,
      'alreadyProcessed', false,
      'refundId', v_refund.id,
      'status', 'processed',
      'targetType', CASE WHEN v_refund.order_id IS NOT NULL THEN 'order' ELSE 'subscription' END,
      'targetId', COALESCE(v_refund.order_id, v_refund.subscription_id),
      'customerId', v_customer_id,
      'amountPaise', v_refund.amount_paise
    );
  ELSE
    UPDATE public.refunds
    SET provider_refund_id = v_rzp_ref_id,
        provider_refund_status = 'failed',
        failure_reason = COALESCE(failure_reason, 'Razorpay reported refund failure; manual follow-up required')
    WHERE id = v_refund.id
    RETURNING * INTO v_refund;

    INSERT INTO public.audit_logs (
      actor_id, actor_role, action, entity_type, entity_id, metadata
    ) VALUES (
      NULL, 'system', 'payment.razorpay.refund_failed', 'refunds', v_refund.id::TEXT,
      jsonb_build_object('razorpay_payment_id', v_rzp_pay_id, 'razorpay_refund_id', v_rzp_ref_id, 'amount_paise', v_refund.amount_paise)
    );

    RETURN jsonb_build_object(
      'applied', true,
      'alreadyProcessed', false,
      'refundId', v_refund.id,
      'status', 'failed',
      'targetType', CASE WHEN v_refund.order_id IS NOT NULL THEN 'order' ELSE 'subscription' END,
      'targetId', COALESCE(v_refund.order_id, v_refund.subscription_id),
      'customerId', v_customer_id,
      'amountPaise', v_refund.amount_paise
    );
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_razorpay_payment_verified(
  p_razorpay_order_id TEXT,
  p_razorpay_payment_id TEXT,
  p_amount_paise INTEGER,
  p_currency TEXT,
  p_gateway_fee_paise INTEGER DEFAULT 0,
  p_gateway_tax_paise INTEGER DEFAULT 0,
  p_event_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rzp_order_id TEXT := btrim(COALESCE(p_razorpay_order_id, ''));
  v_rzp_payment_id TEXT := btrim(COALESCE(p_razorpay_payment_id, ''));
  v_currency TEXT := UPPER(btrim(COALESCE(p_currency, '')));
  v_fee_paise BIGINT := GREATEST(0, COALESCE(p_gateway_fee_paise, 0))::BIGINT;
  v_tax_paise BIGINT := GREATEST(0, COALESCE(p_gateway_tax_paise, 0))::BIGINT;
  v_gateway_cost BIGINT := v_fee_paise + v_tax_paise;
  v_clearing_debit BIGINT;
  v_payment public.payments%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_sub public.tiffin_subscriptions%ROWTYPE;
  v_plan RECORD;
  v_locked_msi RECORD;
  v_journal_id UUID := gen_random_uuid();
  v_tax_total BIGINT := 0;
  v_kitchen_credit BIGINT := 0;
  v_commission_bps INTEGER := 0;
  v_sub_platform_fee BIGINT := 0;
  v_sub_kitchen_net BIGINT := 0;
  v_meal_day_count INTEGER := 0;
  v_dt DATE;
  v_i INTEGER;
BEGIN
  IF char_length(v_rzp_order_id) < 4 OR char_length(v_rzp_payment_id) < 4 THEN
    RAISE EXCEPTION 'Razorpay order and payment identifiers are required' USING ERRCODE = 'check_violation';
  END IF;
  IF v_currency <> 'INR' THEN
    RAISE EXCEPTION 'Invalid payment currency %, expected INR', v_currency USING ERRCODE = 'check_violation';
  END IF;
  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Verified Razorpay amount must be positive paise' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE razorpay_order_id = v_rzp_order_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found for Razorpay order %', v_rzp_order_id USING ERRCODE = 'check_violation';
  END IF;

  IF v_payment.status = 'verified'::public.manual_upi_status THEN
    IF v_payment.razorpay_payment_id IS NULL OR v_payment.razorpay_payment_id = v_rzp_payment_id THEN
      RETURN jsonb_build_object(
        'applied', false, 'alreadyProcessed', true, 'paymentId', v_payment.id,
        'targetType', CASE WHEN v_payment.order_id IS NOT NULL THEN 'order' ELSE 'subscription' END,
        'targetId', COALESCE(v_payment.order_id, v_payment.subscription_id)
      );
    END IF;
    RAISE EXCEPTION 'Razorpay order % is already captured with payment %', v_rzp_order_id, v_payment.razorpay_payment_id
      USING ERRCODE = 'unique_violation';
  END IF;

  IF p_amount_paise::BIGINT <> v_payment.amount_paise THEN
    RAISE EXCEPTION 'amount_mismatch: expected % paise, got % paise', v_payment.amount_paise, p_amount_paise
      USING ERRCODE = 'check_violation';
  END IF;
  IF v_gateway_cost > v_payment.amount_paise THEN
    RAISE EXCEPTION 'Gateway fee (%) exceeds payment amount (%)', v_gateway_cost, v_payment.amount_paise
      USING ERRCODE = 'check_violation';
  END IF;

  -- Lock and verify target eligibility + payment expiry BEFORE flipping payment status to verified.
  IF v_payment.status = 'expired'::public.manual_upi_status
    OR (v_payment.expires_at IS NOT NULL AND v_payment.expires_at <= now())
  THEN
    RAISE EXCEPTION 'ORDER_EXPIRED_LATE_CAPTURE: payment % has expired (status: %, expires_at: %)',
      v_payment.id, v_payment.status, v_payment.expires_at
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_payment.order_id IS NOT NULL THEN
    SELECT * INTO v_order FROM public.orders WHERE id = v_payment.order_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Order % not found for payment %', v_payment.order_id, v_payment.id USING ERRCODE = 'check_violation';
    END IF;
    IF v_order.status IN ('expired'::public.order_status, 'cancelled'::public.order_status) THEN
      RAISE EXCEPTION 'ORDER_EXPIRED_LATE_CAPTURE: order % is already %', v_order.id, v_order.status
        USING ERRCODE = 'check_violation';
    END IF;
    IF v_order.status <> 'awaiting_payment'::public.order_status THEN
      RAISE EXCEPTION 'order_not_awaiting_payment: order % is currently %', v_order.id, v_order.status
        USING ERRCODE = 'check_violation';
    END IF;
    IF (v_order.grand_total_paise - v_order.wallet_applied_paise) <> v_payment.amount_paise THEN
      RAISE EXCEPTION 'amount_mismatch: net payable (%) <> payment (%)',
        (v_order.grand_total_paise - v_order.wallet_applied_paise), v_payment.amount_paise
        USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    SELECT * INTO v_sub FROM public.tiffin_subscriptions WHERE id = v_payment.subscription_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Subscription % not found for payment %', v_payment.subscription_id, v_payment.id USING ERRCODE = 'check_violation';
    END IF;
    IF v_sub.status = 'cancelled' THEN
      RAISE EXCEPTION 'ORDER_EXPIRED_LATE_CAPTURE: subscription % is already cancelled', v_sub.id
        USING ERRCODE = 'check_violation';
    END IF;
    IF v_sub.status NOT IN ('awaiting_payment', 'payment_submitted') THEN
      RAISE EXCEPTION 'subscription_not_awaiting_payment: subscription % is currently %', v_sub.id, v_sub.status
        USING ERRCODE = 'check_violation';
    END IF;
    IF v_sub.total_paise::BIGINT <> v_payment.amount_paise THEN
      RAISE EXCEPTION 'amount_mismatch: subscription total_paise (%) <> payment (%)', v_sub.total_paise, v_payment.amount_paise
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  v_clearing_debit := v_payment.amount_paise - v_gateway_cost;

  UPDATE public.payments
  SET status = 'verified'::public.manual_upi_status,
      method_type = 'gateway'::public.payment_method_type,
      payment_method = 'razorpay',
      razorpay_payment_id = v_rzp_payment_id,
      provider_reference = v_rzp_payment_id,
      gateway_fee_paise = v_fee_paise::INTEGER,
      gateway_tax_paise = v_tax_paise::INTEGER,
      failure_reason = NULL,
      verified_at = COALESCE(verified_at, now()),
      verification_note = COALESCE(verification_note, 'Verified via Razorpay payment gateway')
  WHERE id = v_payment.id
  RETURNING * INTO v_payment;

  IF v_payment.order_id IS NOT NULL THEN
    PERFORM set_config('app.actor_role', 'system', true);
    PERFORM set_config('app.actor_id', '', true);
    PERFORM set_config('app.transition_reason', format('Razorpay payment %s verified', v_rzp_payment_id), true);

    UPDATE public.orders SET status = 'placed'::public.order_status WHERE id = v_order.id RETURNING * INTO v_order;
    PERFORM set_config('app.inventory_rpc', 'true', true);

    FOR v_locked_msi IN
      SELECT msi.id, msi.reserved_portions, oi.quantity
      FROM (
        SELECT menu_schedule_item_id, SUM(quantity)::INTEGER AS quantity
        FROM public.order_items WHERE order_id = v_order.id GROUP BY menu_schedule_item_id
      ) oi
      JOIN public.menu_schedule_items msi ON msi.id = oi.menu_schedule_item_id
      ORDER BY msi.id ASC
      FOR UPDATE OF msi
    LOOP
      IF v_locked_msi.reserved_portions < v_locked_msi.quantity THEN
        RAISE EXCEPTION 'Inventory reservation mismatch during Razorpay commit for %', v_locked_msi.id USING ERRCODE = 'check_violation';
      END IF;
      UPDATE public.menu_schedule_items
      SET reserved_portions = reserved_portions - v_locked_msi.quantity, sold_portions = sold_portions + v_locked_msi.quantity
      WHERE id = v_locked_msi.id;
      INSERT INTO public.inventory_movements (menu_schedule_item_id, order_id, movement_type, quantity_delta, reference_key)
      VALUES (v_locked_msi.id, v_order.id, 'commit', v_locked_msi.quantity, format('commit:%s:%s', v_order.id, v_locked_msi.id));
    END LOOP;

    v_tax_total := v_order.food_tax_paise + v_order.delivery_tax_paise;
    v_kitchen_credit := v_order.kitchen_net_paise + v_order.packaging_fee_paise;

    INSERT INTO public.ledger_journals (id, reference_type, reference_id, idempotency_key, description, created_by)
    VALUES (v_journal_id, 'razorpay_payment_captured', v_payment.id, format('ledger:razorpay:%s', v_payment.id), format('Razorpay capture %s for order %s', v_rzp_payment_id, v_order.order_number), NULL);

    IF v_clearing_debit > 0 THEN
      INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id)
      VALUES (v_journal_id, 'PG_CLEARING'::public.ledger_account_code, 'debit', v_clearing_debit, NULL, v_order.id, NULL);
    END IF;
    IF v_gateway_cost > 0 THEN
      INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id)
      VALUES (v_journal_id, 'GATEWAY_FEE_EXPENSE'::public.ledger_account_code, 'debit', v_gateway_cost, v_order.kitchen_id, v_order.id, NULL);
    END IF;
    IF v_order.wallet_applied_paise > 0 THEN
      INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id)
      VALUES (v_journal_id, 'CUSTOMER_WALLET_LIABILITY'::public.ledger_account_code, 'debit', v_order.wallet_applied_paise, NULL, v_order.id, NULL);
    END IF;
    IF v_order.discount_paise > 0 THEN
      INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id)
      VALUES (v_journal_id, 'PLATFORM_ABSORPTION_EXPENSE'::public.ledger_account_code, 'debit', v_order.discount_paise, v_order.kitchen_id, v_order.id, NULL);
    END IF;
    IF v_kitchen_credit > 0 THEN
      INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id)
      VALUES (v_journal_id, 'KITCHEN_PAYABLE'::public.ledger_account_code, 'credit', v_kitchen_credit, v_order.kitchen_id, v_order.id, NULL);
    END IF;
    IF v_order.platform_fee_paise > 0 THEN
      INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id)
      VALUES (v_journal_id, 'PLATFORM_COMMISSION_REVENUE'::public.ledger_account_code, 'credit', v_order.platform_fee_paise, v_order.kitchen_id, v_order.id, NULL);
    END IF;
    IF v_order.delivery_fee_paise > 0 THEN
      INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id)
      VALUES (v_journal_id, 'DELIVERY_FEE_REVENUE'::public.ledger_account_code, 'credit', v_order.delivery_fee_paise, NULL, v_order.id, NULL);
    END IF;
    IF v_tax_total > 0 THEN
      INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id)
      VALUES (v_journal_id, 'TAX_PAYABLE'::public.ledger_account_code, 'credit', v_tax_total, v_order.kitchen_id, v_order.id, NULL);
    END IF;

    INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
    VALUES (
      NULL, 'system', 'payment.razorpay.captured', 'payments', v_payment.id::TEXT,
      jsonb_build_object(
        'target_type', 'order', 'order_id', v_order.id, 'order_number', v_order.order_number,
        'invoice_number', v_order.invoice_number, 'razorpay_order_id', v_rzp_order_id,
        'razorpay_payment_id', v_rzp_payment_id, 'event_id', NULLIF(btrim(COALESCE(p_event_id, '')), ''),
        'amount_paise', v_payment.amount_paise, 'wallet_applied_paise', v_order.wallet_applied_paise,
        'gateway_fee_paise', v_fee_paise, 'gateway_tax_paise', v_tax_paise, 'journal_id', v_journal_id
      )
    );

    PERFORM set_config('app.actor_role', '', true);
    PERFORM set_config('app.actor_id', '', true);
    PERFORM set_config('app.transition_reason', '', true);
    PERFORM set_config('app.inventory_rpc', '', true);

    RETURN jsonb_build_object(
      'applied', true, 'alreadyProcessed', false, 'paymentId', v_payment.id,
      'targetType', 'order', 'targetId', v_order.id, 'orderNumber', v_order.order_number,
      'invoiceNumber', v_order.invoice_number, 'kitchenId', v_order.kitchen_id,
      'customerId', v_order.customer_id, 'journalId', v_journal_id
    );
  ELSE
    UPDATE public.tiffin_subscriptions
    SET status = 'active',
        payment_method = 'razorpay',
        razorpay_order_id = v_rzp_order_id,
        razorpay_payment_id = v_rzp_payment_id,
        verified_at = COALESCE(verified_at, now()),
        admin_note = COALESCE(admin_note, 'Activated automatically via Razorpay payment')
    WHERE id = v_sub.id
    RETURNING * INTO v_sub;

    SELECT COUNT(*)::INTEGER INTO v_meal_day_count FROM public.subscription_meal_days WHERE subscription_id = v_sub.id;
    IF v_meal_day_count = 0 THEN
      SELECT tp.meal_slot, tp.meal_credits, tp.cutoff_time_ist, tp.service_days INTO v_plan FROM public.tiffin_plans tp WHERE tp.id = v_sub.plan_id;
      v_dt := v_sub.start_date;
      FOR v_i IN 1..v_sub.total_credits LOOP
        IF COALESCE(v_plan.service_days, 'everyday') = 'weekdays_6d' THEN
          WHILE EXTRACT(ISODOW FROM v_dt) = 7 LOOP v_dt := v_dt + 1; END LOOP;
        END IF;
        INSERT INTO public.subscription_meal_days (subscription_id, service_date, meal_slot, status, cutoff_at)
        VALUES (v_sub.id, v_dt, COALESCE(v_plan.meal_slot, 'lunch'), 'scheduled', public.compute_tiffin_meal_cutoff(v_dt, COALESCE(v_plan.meal_slot, 'lunch'), COALESCE(v_plan.cutoff_time_ist, '09:00:00'::time)))
        ON CONFLICT (subscription_id, service_date, meal_slot) DO NOTHING;
        v_dt := v_dt + 1;
      END LOOP;
    END IF;

    SELECT commission_bps INTO v_commission_bps FROM public.kitchens WHERE id = v_sub.kitchen_id;
    v_commission_bps := COALESCE(v_commission_bps, 0);
    v_sub_platform_fee := ROUND((v_sub.total_paise::NUMERIC * v_commission_bps::BIGINT) / 10000.0)::BIGINT;
    v_sub_kitchen_net := v_sub.total_paise::BIGINT - v_sub_platform_fee;

    INSERT INTO public.ledger_journals (id, reference_type, reference_id, idempotency_key, description, created_by)
    VALUES (v_journal_id, 'razorpay_payment_captured', v_payment.id, format('ledger:razorpay:%s', v_payment.id), format('Razorpay capture %s for subscription %s', v_rzp_payment_id, v_sub.subscription_number), NULL);

    IF v_clearing_debit > 0 THEN
      INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id)
      VALUES (v_journal_id, 'PG_CLEARING'::public.ledger_account_code, 'debit', v_clearing_debit, NULL, NULL, v_sub.id);
    END IF;
    IF v_gateway_cost > 0 THEN
      INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id)
      VALUES (v_journal_id, 'GATEWAY_FEE_EXPENSE'::public.ledger_account_code, 'debit', v_gateway_cost, v_sub.kitchen_id, NULL, v_sub.id);
    END IF;
    IF v_sub_kitchen_net > 0 THEN
      INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id)
      VALUES (v_journal_id, 'KITCHEN_PAYABLE'::public.ledger_account_code, 'credit', v_sub_kitchen_net, v_sub.kitchen_id, NULL, v_sub.id);
    END IF;
    IF v_sub_platform_fee > 0 THEN
      INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id)
      VALUES (v_journal_id, 'PLATFORM_COMMISSION_REVENUE'::public.ledger_account_code, 'credit', v_sub_platform_fee, v_sub.kitchen_id, NULL, v_sub.id);
    END IF;

    INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
    VALUES (
      NULL, 'system', 'payment.razorpay.captured', 'payments', v_payment.id::TEXT,
      jsonb_build_object(
        'target_type', 'subscription', 'subscription_id', v_sub.id, 'subscription_number', v_sub.subscription_number,
        'razorpay_order_id', v_rzp_order_id, 'razorpay_payment_id', v_rzp_payment_id,
        'event_id', NULLIF(btrim(COALESCE(p_event_id, '')), ''), 'amount_paise', v_payment.amount_paise,
        'gateway_fee_paise', v_fee_paise, 'gateway_tax_paise', v_tax_paise, 'journal_id', v_journal_id
      )
    );

    RETURN jsonb_build_object(
      'applied', true, 'alreadyProcessed', false, 'paymentId', v_payment.id,
      'targetType', 'subscription', 'targetId', v_sub.id, 'subscriptionNumber', v_sub.subscription_number,
      'kitchenId', v_sub.kitchen_id, 'customerId', v_sub.customer_id, 'journalId', v_journal_id
    );
  END IF;
END;
$$;

-- =============================================================================
-- 4. Atomic service_role RPCs: Create+Approve Refund & Open-Batch Clawback
-- =============================================================================

CREATE OR REPLACE FUNCTION public.rpc_create_and_approve_refund(
  p_target_type TEXT,
  p_target_id UUID,
  p_payment_id UUID,
  p_amount_paise BIGINT,
  p_reason_code TEXT,
  p_reason_note TEXT,
  p_idempotency_key TEXT,
  p_admin_id UUID,
  p_admin_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_idem TEXT := btrim(COALESCE(p_idempotency_key, ''));
  v_note TEXT := btrim(COALESCE(p_reason_note, ''));
  v_admin_notes TEXT := NULLIF(left(btrim(COALESCE(p_admin_notes, '')), 500), '');
  v_is_valid_admin BOOLEAN := false;
  v_order public.orders%ROWTYPE;
  v_sub public.tiffin_subscriptions%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_refund public.refunds%ROWTYPE;
  v_journal_id UUID := gen_random_uuid();
  v_approval_idem TEXT;
  v_customer_id UUID;
  v_ref_label TEXT;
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
  v_commission_bps INTEGER := 0;
BEGIN
  IF p_target_type NOT IN ('order', 'subscription') THEN
    RAISE EXCEPTION 'Invalid refund target_type: %', p_target_type USING ERRCODE = 'check_violation';
  END IF;
  IF p_target_id IS NULL OR p_payment_id IS NULL OR p_admin_id IS NULL THEN
    RAISE EXCEPTION 'target_id, payment_id, and admin_id are required' USING ERRCODE = 'check_violation';
  END IF;
  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Refund amount_paise must be positive' USING ERRCODE = 'check_violation';
  END IF;
  IF char_length(v_idem) < 8 OR char_length(v_idem) > 128 THEN
    RAISE EXCEPTION 'Refund idempotency_key must be between 8 and 128 characters' USING ERRCODE = 'check_violation';
  END IF;
  IF char_length(v_note) < 5 OR char_length(v_note) > 500 THEN
    RAISE EXCEPTION 'Refund reason_note must be between 5 and 500 characters' USING ERRCODE = 'check_violation';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.profiles pr ON pr.id = ur.profile_id
    WHERE ur.profile_id = p_admin_id
      AND ur.role = 'admin'::public.user_role
      AND ur.revoked_at IS NULL
      AND pr.is_active = true
  ) INTO v_is_valid_admin;

  IF NOT v_is_valid_admin THEN
    RAISE EXCEPTION 'Only an active administrator may create and approve refunds'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('refund_create_approve:' || v_idem));

  SELECT * INTO v_payment FROM public.payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND OR v_payment.status <> 'verified'::public.manual_upi_status THEN
    RAISE EXCEPTION 'Verified payment % not found', p_payment_id USING ERRCODE = 'check_violation';
  END IF;

  IF p_target_type = 'order' THEN
    SELECT * INTO v_order FROM public.orders WHERE id = p_target_id FOR UPDATE;
    IF NOT FOUND OR v_payment.order_id IS DISTINCT FROM v_order.id THEN
      RAISE EXCEPTION 'Order % does not match payment %', p_target_id, p_payment_id USING ERRCODE = 'check_violation';
    END IF;
    v_customer_id := v_order.customer_id;
    v_ref_label := v_order.order_number;
  ELSE
    SELECT * INTO v_sub FROM public.tiffin_subscriptions WHERE id = p_target_id FOR UPDATE;
    IF NOT FOUND OR v_payment.subscription_id IS DISTINCT FROM v_sub.id THEN
      RAISE EXCEPTION 'Subscription % does not match payment %', p_target_id, p_payment_id USING ERRCODE = 'check_violation';
    END IF;
    v_customer_id := v_sub.customer_id;
    v_ref_label := v_sub.subscription_number;
  END IF;

  SELECT * INTO v_refund
  FROM public.refunds
  WHERE idempotency_key = v_idem
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.refunds (
      order_id, subscription_id, payment_id, amount_paise, reason_code,
      reason_note, status, idempotency_key, requested_by
    ) VALUES (
      CASE WHEN p_target_type = 'order' THEN p_target_id ELSE NULL END,
      CASE WHEN p_target_type = 'subscription' THEN p_target_id ELSE NULL END,
      p_payment_id,
      p_amount_paise,
      p_reason_code,
      v_note,
      'requested'::public.manual_refund_status,
      v_idem,
      p_admin_id
    )
    RETURNING * INTO v_refund;
  ELSE
    IF v_refund.payment_id <> p_payment_id
      OR v_refund.order_id IS DISTINCT FROM (CASE WHEN p_target_type = 'order' THEN p_target_id ELSE NULL END)
      OR v_refund.subscription_id IS DISTINCT FROM (CASE WHEN p_target_type = 'subscription' THEN p_target_id ELSE NULL END)
      OR v_refund.amount_paise <> p_amount_paise
    THEN
      RAISE EXCEPTION 'Idempotency key % does not match existing refund parameters', v_idem
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF v_refund.status = 'requested'::public.manual_refund_status THEN
    UPDATE public.refunds
    SET status = 'approved'::public.manual_refund_status,
        approved_by = p_admin_id,
        approved_at = COALESCE(approved_at, now()),
        admin_notes = COALESCE(v_admin_notes, admin_notes)
    WHERE id = v_refund.id
    RETURNING * INTO v_refund;
  END IF;

  IF v_refund.status IN ('approved'::public.manual_refund_status, 'processed'::public.manual_refund_status) THEN
    v_approval_idem := format('ledger:refund_approved:%s', v_refund.id);
    IF NOT EXISTS (SELECT 1 FROM public.ledger_journals WHERE idempotency_key = v_approval_idem) THEN
      IF v_refund.order_id IS NOT NULL THEN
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
        WHERE lj.reference_type IN ('refund_approved', 'wallet_order_reversal')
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
          v_unallocated := v_refund.amount_paise - (v_d_kitchen + v_d_comm + v_d_deliv + v_d_tax);

          IF v_unallocated > 0 THEN
            v_take := LEAST(v_unallocated, v_rem_kitchen - v_d_kitchen);
            v_d_kitchen := v_d_kitchen + v_take; v_unallocated := v_unallocated - v_take;
            v_take := LEAST(v_unallocated, v_rem_comm - v_d_comm);
            v_d_comm := v_d_comm + v_take; v_unallocated := v_unallocated - v_take;
            v_take := LEAST(v_unallocated, v_rem_deliv - v_d_deliv);
            v_d_deliv := v_d_deliv + v_take; v_unallocated := v_unallocated - v_take;
            v_take := LEAST(v_unallocated, v_rem_tax - v_d_tax);
            v_d_tax := v_d_tax + v_take; v_unallocated := v_unallocated - v_take;
          ELSIF v_unallocated < 0 THEN
            v_take := LEAST(-v_unallocated, v_d_kitchen);
            v_d_kitchen := v_d_kitchen - v_take; v_unallocated := v_unallocated + v_take;
            v_take := LEAST(-v_unallocated, v_d_comm);
            v_d_comm := v_d_comm - v_take; v_unallocated := v_unallocated + v_take;
            v_take := LEAST(-v_unallocated, v_d_deliv);
            v_d_deliv := v_d_deliv - v_take; v_unallocated := v_unallocated + v_take;
            v_take := LEAST(-v_unallocated, v_d_tax);
            v_d_tax := v_d_tax - v_take; v_unallocated := v_unallocated + v_take;
          END IF;
          v_d_abs := GREATEST(0::BIGINT, v_unallocated);
        ELSE
          v_d_abs := v_refund.amount_paise;
        END IF;

        INSERT INTO public.ledger_journals (id, reference_type, reference_id, idempotency_key, description, created_by)
        VALUES (v_journal_id, 'refund_approved', v_refund.id, v_approval_idem, format('Refund approved for order %s', v_ref_label), p_admin_id);

        IF v_d_kitchen > 0 THEN
          INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id)
          VALUES (v_journal_id, 'KITCHEN_PAYABLE'::public.ledger_account_code, 'debit', v_d_kitchen, v_order.kitchen_id, v_order.id);
        END IF;
        IF v_d_comm > 0 THEN
          INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id)
          VALUES (v_journal_id, 'PLATFORM_COMMISSION_REVENUE'::public.ledger_account_code, 'debit', v_d_comm, v_order.kitchen_id, v_order.id);
        END IF;
        IF v_d_deliv > 0 THEN
          INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id)
          VALUES (v_journal_id, 'DELIVERY_FEE_REVENUE'::public.ledger_account_code, 'debit', v_d_deliv, NULL, v_order.id);
        END IF;
        IF v_d_tax > 0 THEN
          INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id)
          VALUES (v_journal_id, 'TAX_PAYABLE'::public.ledger_account_code, 'debit', v_d_tax, v_order.kitchen_id, v_order.id);
        END IF;
        IF v_d_abs > 0 THEN
          INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id)
          VALUES (v_journal_id, 'PLATFORM_ABSORPTION_EXPENSE'::public.ledger_account_code, 'debit', v_d_abs, v_order.kitchen_id, v_order.id);
        END IF;

        INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id)
        VALUES (v_journal_id, 'CUSTOMER_REFUND_PAYABLE'::public.ledger_account_code, 'credit', v_refund.amount_paise, NULL, v_order.id);
      ELSE
        SELECT COALESCE(commission_bps, 0) INTO v_commission_bps FROM public.kitchens WHERE id = v_sub.kitchen_id;
        v_d_comm := ROUND((v_refund.amount_paise::NUMERIC * v_commission_bps::BIGINT) / 10000.0)::BIGINT;
        v_d_kitchen := v_refund.amount_paise - v_d_comm;

        INSERT INTO public.ledger_journals (id, reference_type, reference_id, idempotency_key, description, created_by)
        VALUES (v_journal_id, 'refund_approved', v_refund.id, v_approval_idem, format('Refund approved for subscription %s', v_ref_label), p_admin_id);

        IF v_d_kitchen > 0 THEN
          INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, subscription_id)
          VALUES (v_journal_id, 'KITCHEN_PAYABLE'::public.ledger_account_code, 'debit', v_d_kitchen, v_sub.kitchen_id, v_sub.id);
        END IF;
        IF v_d_comm > 0 THEN
          INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, subscription_id)
          VALUES (v_journal_id, 'PLATFORM_COMMISSION_REVENUE'::public.ledger_account_code, 'debit', v_d_comm, v_sub.kitchen_id, v_sub.id);
        END IF;

        INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, subscription_id)
        VALUES (v_journal_id, 'CUSTOMER_REFUND_PAYABLE'::public.ledger_account_code, 'credit', v_refund.amount_paise, NULL, v_sub.id);
      END IF;

      INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
      VALUES (
        p_admin_id, 'admin', 'refund.created_and_approved', 'refunds', v_refund.id::TEXT,
        jsonb_build_object(
          'target_type', p_target_type,
          'target_id', p_target_id,
          'journal_id', v_journal_id,
          'amount_paise', v_refund.amount_paise
        )
      );

      INSERT INTO public.notification_outbox (channel, recipient, template_key, payload, idempotency_key)
      VALUES (
        'email',
        v_customer_id::TEXT,
        'customer_refund_approved',
        jsonb_build_object('refund_id', v_refund.id, 'target_type', p_target_type, 'target_id', p_target_id, 'amount_paise', v_refund.amount_paise),
        format('notify-refund-app:%s', v_refund.id)
      )
      ON CONFLICT (idempotency_key) DO NOTHING;
    END IF;
  END IF;

  RETURN row_to_json(v_refund)::JSONB;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_attach_open_batch_clawback(
  p_kitchen_id UUID,
  p_admin_id UUID,
  p_refund_id UUID,
  p_reference_label TEXT,
  p_clawback_paise BIGINT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_is_valid_admin BOOLEAN := false;
  v_tag TEXT;
  v_existing_adj_id UUID;
  v_batch public.kitchen_payouts%ROWTYPE;
  v_adj_id UUID := gen_random_uuid();
  v_next_adjustments BIGINT;
  v_next_net BIGINT;
  v_label TEXT := COALESCE(NULLIF(btrim(COALESCE(p_reference_label, '')), ''), 'refund');
  v_reason TEXT;
BEGIN
  IF p_clawback_paise IS NULL OR p_clawback_paise <= 0 THEN
    RETURN jsonb_build_object('attached', false, 'reason', 'non_positive_clawback');
  END IF;
  IF p_kitchen_id IS NULL OR p_admin_id IS NULL OR p_refund_id IS NULL THEN
    RAISE EXCEPTION 'kitchen_id, admin_id, and refund_id are required' USING ERRCODE = 'check_violation';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.profiles pr ON pr.id = ur.profile_id
    WHERE ur.profile_id = p_admin_id
      AND ur.role = 'admin'::public.user_role
      AND ur.revoked_at IS NULL
      AND pr.is_active = true
  ) INTO v_is_valid_admin;

  IF NOT v_is_valid_admin THEN
    RAISE EXCEPTION 'Only an active administrator may record post-payout clawbacks'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('clawback:' || p_refund_id::text));

  v_tag := format('refund:%s', p_refund_id);
  SELECT id INTO v_existing_adj_id
  FROM public.kitchen_payout_adjustments
  WHERE kitchen_id = p_kitchen_id
    AND reason ILIKE ('%' || v_tag || '%')
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object('attached', true, 'alreadyAttached', true, 'adjustmentId', v_existing_adj_id);
  END IF;

  SELECT * INTO v_batch
  FROM public.kitchen_payouts
  WHERE kitchen_id = p_kitchen_id
    AND status IN ('pending', 'approved')
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND OR v_batch.net_payout_paise < p_clawback_paise THEN
    RETURN jsonb_build_object('attached', false, 'reason', 'no_open_batch_with_headroom');
  END IF;

  v_reason := left(format('Post-payout refund clawback [%s] for %s', v_tag, v_label), 500);

  INSERT INTO public.kitchen_payout_adjustments (
    id, payout_id, kitchen_id, amount_paise, reason, created_by
  ) VALUES (
    v_adj_id, v_batch.id, p_kitchen_id, -p_clawback_paise, v_reason, p_admin_id
  );

  v_next_adjustments := v_batch.adjustments_paise - p_clawback_paise;
  v_next_net := v_batch.gross_paise - v_batch.commission_paise + v_next_adjustments;

  UPDATE public.kitchen_payouts
  SET adjustments_paise = v_next_adjustments,
      net_payout_paise = v_next_net
  WHERE id = v_batch.id;

  INSERT INTO public.audit_logs (
    actor_id, actor_role, action, entity_type, entity_id, metadata
  ) VALUES (
    p_admin_id, 'admin', 'payout.clawback.attached', 'kitchen_payout_adjustments', v_adj_id::TEXT,
    jsonb_build_object(
      'payout_id', v_batch.id,
      'kitchen_id', p_kitchen_id,
      'refund_id', p_refund_id,
      'clawback_paise', p_clawback_paise,
      'next_net_payout_paise', v_next_net
    )
  );

  RETURN jsonb_build_object('attached', true, 'alreadyAttached', false, 'payoutId', v_batch.id, 'adjustmentId', v_adj_id);
END;
$$;

-- =============================================================================
-- 5. Least-Privilege Function Grants
-- =============================================================================

REVOKE ALL ON FUNCTION public.guard_kitchen_sensitive_columns() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.upsert_and_submit_chef_application(text, uuid, text, double precision, double precision, numeric, text, text, jsonb, jsonb, boolean, boolean, text, text, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_and_submit_chef_application(text, uuid, text, double precision, double precision, numeric, text, text, jsonb, jsonb, boolean, boolean, text, text, date, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.review_chef_application(uuid, text, text, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_chef_application(uuid, text, text, boolean, boolean) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.review_chef_verification_request(uuid, text, boolean, boolean, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_chef_verification_request(uuid, text, boolean, boolean, text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.enforce_refund_guards() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_release_order_wallet(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_release_order_wallet(UUID) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_credit_wallet(UUID, TEXT, TEXT, INTEGER, TEXT, TEXT, UUID, UUID, UUID, TIMESTAMPTZ, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_credit_wallet(UUID, TEXT, TEXT, INTEGER, TEXT, TEXT, UUID, UUID, UUID, TIMESTAMPTZ, UUID) TO service_role;

REVOKE ALL ON FUNCTION public.apply_razorpay_refund_processed(TEXT, TEXT, INTEGER, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_razorpay_refund_processed(TEXT, TEXT, INTEGER, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.apply_razorpay_payment_verified(TEXT, TEXT, INTEGER, TEXT, INTEGER, INTEGER, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_razorpay_payment_verified(TEXT, TEXT, INTEGER, TEXT, INTEGER, INTEGER, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_create_and_approve_refund(TEXT, UUID, UUID, BIGINT, TEXT, TEXT, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_create_and_approve_refund(TEXT, UUID, UUID, BIGINT, TEXT, TEXT, TEXT, UUID, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_attach_open_batch_clawback(UUID, UUID, UUID, TEXT, BIGINT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_attach_open_batch_clawback(UUID, UUID, UUID, TEXT, BIGINT) TO service_role;
