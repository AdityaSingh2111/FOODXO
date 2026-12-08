-- 00025_fix_onboarding_kyc_key_regex.sql
-- Aligns public.upsert_and_submit_chef_application KYC document key regex with PARTNER_KYC_SLOTS
-- ('fssai_certificate', 'identity_proof', 'kitchen_photo') while retaining legacy aliases and ownership checks.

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
        OR v_key !~ '^kyc/[a-zA-Z0-9_-]{8,128}/(?:fssai_certificate|identity_proof|fssai_cert|gov_id|kitchen_photo)/[\w.-]{1,160}$'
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

REVOKE ALL ON FUNCTION public.upsert_and_submit_chef_application(text, uuid, text, double precision, double precision, numeric, text, text, jsonb, jsonb, boolean, boolean, text, text, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_and_submit_chef_application(text, uuid, text, double precision, double precision, numeric, text, text, jsonb, jsonb, boolean, boolean, text, text, date, text) TO authenticated, service_role;
