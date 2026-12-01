-- 00012_prevent_duplicate_kitchen_requests.sql
-- Enforces 1 waitlist request per account/email per area via normalized area_key + atomic RPCs,
-- and prevents duplicate/rejected chef onboarding resubmissions and duplicate active FSSAI numbers.

-- =============================================================================
-- 1. Location Demand Waitlist: 1 Request Per Account / Email Per Area
-- =============================================================================

ALTER TABLE public.location_demand_waitlist
  ADD COLUMN IF NOT EXISTS area_key text GENERATED ALWAYS AS (
    lower(btrim(area_label)) || '::' || COALESCE(btrim(postal_code), '')
  ) STORED;

UPDATE public.location_demand_waitlist
SET contact_email = lower(btrim(contact_email))
WHERE contact_email IS NOT NULL
  AND contact_email <> lower(btrim(contact_email));

DELETE FROM public.location_demand_waitlist d
USING (
  SELECT id,
         row_number() OVER (
           PARTITION BY user_id, area_key
           ORDER BY created_at ASC, id ASC
         ) AS rn
  FROM public.location_demand_waitlist
  WHERE user_id IS NOT NULL
) ranked
WHERE d.id = ranked.id
  AND ranked.rn > 1;

DELETE FROM public.location_demand_waitlist d
USING (
  SELECT id,
         row_number() OVER (
           PARTITION BY lower(btrim(contact_email)), area_key
           ORDER BY (user_id IS NULL) ASC, created_at ASC, id ASC
         ) AS rn
  FROM public.location_demand_waitlist
  WHERE contact_email IS NOT NULL
) ranked
WHERE d.id = ranked.id
  AND ranked.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS uq_location_waitlist_user_area
  ON public.location_demand_waitlist (user_id, area_key)
  WHERE user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_location_waitlist_email_area
  ON public.location_demand_waitlist (lower(btrim(contact_email)), area_key)
  WHERE contact_email IS NOT NULL;

-- Authenticated inserts must bind user_id = auth.uid() so callers cannot bypass uq_location_waitlist_user_area.
DROP POLICY IF EXISTS location_demand_waitlist_insert_policy ON public.location_demand_waitlist;
CREATE POLICY location_demand_waitlist_insert_policy
  ON public.location_demand_waitlist
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    (
      auth.uid() IS NULL
      AND user_id IS NULL
      AND contact_email IS NOT NULL
    )
    OR (
      auth.uid() IS NOT NULL
      AND public.is_active_user()
      AND user_id = auth.uid()
    )
  );

CREATE OR REPLACE FUNCTION public.submit_location_demand_waitlist(
  p_latitude double precision,
  p_longitude double precision,
  p_area_label text,
  p_postal_code text DEFAULT NULL,
  p_contact_email text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_area_label text := NULLIF(btrim(COALESCE(p_area_label, '')), '');
  v_postal text := NULLIF(btrim(COALESCE(p_postal_code, '')), '');
  v_jwt_email text := NULLIF(lower(btrim(COALESCE(auth.jwt() ->> 'email', ''))), '');
  v_email text := COALESCE(NULLIF(lower(btrim(COALESCE(p_contact_email, ''))), ''), v_jwt_email);
  v_area_key text;
  v_id uuid;
BEGIN
  IF v_uid IS NOT NULL AND NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Account is inactive or unavailable' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_latitude IS NULL OR p_longitude IS NULL
    OR NOT (p_latitude >= -90 AND p_latitude <= 90)
    OR NOT (p_longitude >= -180 AND p_longitude <= 180) THEN
    RAISE EXCEPTION 'Coordinates out of bounds' USING ERRCODE = 'check_violation';
  END IF;

  IF v_area_label IS NULL OR char_length(v_area_label) > 200 THEN
    RAISE EXCEPTION 'Area name must be between 1 and 200 characters' USING ERRCODE = 'check_violation';
  END IF;

  IF v_postal IS NOT NULL AND char_length(v_postal) > 20 THEN
    RAISE EXCEPTION 'Postal code cannot exceed 20 characters' USING ERRCODE = 'check_violation';
  END IF;

  IF v_uid IS NULL AND v_email IS NULL THEN
    RAISE EXCEPTION 'Contact email is required' USING ERRCODE = 'check_violation';
  END IF;

  IF v_email IS NOT NULL AND (
    char_length(v_email) < 5
    OR char_length(v_email) > 320
    OR v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  ) THEN
    RAISE EXCEPTION 'Please enter a valid email address' USING ERRCODE = 'check_violation';
  END IF;

  v_area_key := lower(v_area_label) || '::' || COALESCE(v_postal, '');

  IF v_uid IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.location_demand_waitlist w
    WHERE w.user_id = v_uid
      AND w.area_key = v_area_key
  ) THEN
    RAISE EXCEPTION 'WAITLIST_DUPLICATE_AREA: Kitchens have already been requested for this area'
      USING ERRCODE = 'unique_violation';
  END IF;

  IF v_email IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.location_demand_waitlist w
    WHERE lower(btrim(w.contact_email)) = v_email
      AND w.area_key = v_area_key
  ) THEN
    RAISE EXCEPTION 'WAITLIST_DUPLICATE_AREA: Kitchens have already been requested for this area'
      USING ERRCODE = 'unique_violation';
  END IF;

  BEGIN
    INSERT INTO public.location_demand_waitlist (
      user_id,
      contact_email,
      latitude,
      longitude,
      area_label,
      postal_code
    ) VALUES (
      v_uid,
      v_email,
      p_latitude,
      p_longitude,
      v_area_label,
      v_postal
    )
    RETURNING id INTO v_id;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION 'WAITLIST_DUPLICATE_AREA: Kitchens have already been requested for this area'
        USING ERRCODE = 'unique_violation';
  END;

  RETURN jsonb_build_object('id', v_id, 'area_label', v_area_label);
END;
$$;

-- Returns only a boolean for the authenticated caller so non-admin SELECT remains blocked.
CREATE OR REPLACE FUNCTION public.has_location_demand_waitlist_request(
  p_area_label text,
  p_postal_code text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_area_label text := NULLIF(btrim(COALESCE(p_area_label, '')), '');
  v_postal text := NULLIF(btrim(COALESCE(p_postal_code, '')), '');
  v_jwt_email text := NULLIF(lower(btrim(COALESCE(auth.jwt() ->> 'email', ''))), '');
  v_area_key text;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_user() OR v_area_label IS NULL THEN
    RETURN false;
  END IF;

  v_area_key := lower(v_area_label) || '::' || COALESCE(v_postal, '');

  RETURN EXISTS (
    SELECT 1
    FROM public.location_demand_waitlist w
    WHERE w.area_key = v_area_key
      AND (
        w.user_id = v_uid
        OR (
          v_jwt_email IS NOT NULL
          AND w.contact_email IS NOT NULL
          AND lower(btrim(w.contact_email)) = v_jwt_email
        )
      )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_location_demand_waitlist(double precision, double precision, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_location_demand_waitlist(double precision, double precision, text, text, text) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.has_location_demand_waitlist_request(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_location_demand_waitlist_request(text, text) TO authenticated, service_role;

-- =============================================================================
-- 2. Chef Partner Onboarding: Prevent Rejected Resubmits, Multi-Kitchen & Duplicate FSSAI
-- =============================================================================

CREATE UNIQUE INDEX IF NOT EXISTS uq_chef_onboarding_fssai_active
  ON public.chef_onboarding_applications (btrim(fssai_number))
  WHERE status IN ('submitted', 'changes_requested', 'approved');

CREATE UNIQUE INDEX IF NOT EXISTS uq_kitchens_fssai_active
  ON public.kitchens (btrim(fssai_number))
  WHERE fssai_number IS NOT NULL AND status <> 'archived';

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
  p_is_pure_veg boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT status
  INTO v_existing_status
  FROM public.chef_onboarding_applications
  WHERE user_id = v_uid
  FOR UPDATE;

  IF FOUND AND v_existing_status IN ('submitted', 'approved', 'rejected') THEN
    RAISE EXCEPTION 'Application in status % cannot be edited or resubmitted', v_existing_status
      USING ERRCODE = 'check_violation';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.kitchens k
    WHERE k.owner_profile_id = v_uid
      AND k.status <> 'archived'
  ) THEN
    RAISE EXCEPTION 'CHEF_KITCHEN_ALREADY_EXISTS: Account already owns a registered kitchen'
      USING ERRCODE = 'unique_violation';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.localities
    WHERE id = p_locality_id
      AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Selected service locality is unavailable' USING ERRCODE = 'check_violation';
  END IF;

  IF v_fssai !~ '^\d{14}$' THEN
    RAISE EXCEPTION 'FSSAI registration number must be 14 digits' USING ERRCODE = 'check_violation';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.kitchens k
    WHERE k.fssai_number IS NOT NULL
      AND btrim(k.fssai_number) = v_fssai
      AND k.owner_profile_id <> v_uid
      AND k.status <> 'archived'
  ) OR EXISTS (
    SELECT 1
    FROM public.chef_onboarding_applications a
    WHERE btrim(a.fssai_number) = v_fssai
      AND a.user_id <> v_uid
      AND a.status IN ('submitted', 'changes_requested', 'approved')
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_FSSAI: An active application or kitchen already uses this FSSAI number'
      USING ERRCODE = 'unique_violation';
  END IF;

  v_all_accepted :=
    COALESCE((p_guidelines_checklist->>'kitchenHygiene')::boolean, false)
    AND COALESCE((p_guidelines_checklist->>'fssaiCompliance')::boolean, false)
    AND COALESCE((p_guidelines_checklist->>'leakProofPackaging')::boolean, false)
    AND COALESCE((p_guidelines_checklist->>'slotReadiness')::boolean, false)
    AND COALESCE((p_guidelines_checklist->>'freshCookedOnly')::boolean, false);

  IF p_submit AND NOT v_all_accepted THEN
    RAISE EXCEPTION 'All hygiene, FSSAI, and packaging guidelines must be accepted'
      USING ERRCODE = 'check_violation';
  END IF;

  v_next_status := CASE WHEN p_submit THEN 'submitted' ELSE 'draft' END;

  BEGIN
    INSERT INTO public.chef_onboarding_applications (
      user_id, kitchen_name, locality_id, address_line, latitude, longitude, delivery_radius_km,
      fssai_number, cuisine_summary, is_pure_veg, guidelines_checklist, guidelines_accepted_at,
      kyc_doc_keys, status, admin_note
    ) VALUES (
      v_uid, btrim(p_kitchen_name), p_locality_id, btrim(p_address_line), p_latitude, p_longitude,
      p_delivery_radius_km, v_fssai, btrim(p_cuisine_summary), v_pure_veg, p_guidelines_checklist,
      CASE WHEN v_all_accepted THEN now() ELSE NULL END, v_docs, v_next_status, NULL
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
      updated_at = now()
    WHERE public.chef_onboarding_applications.status IN ('draft', 'changes_requested')
    RETURNING id INTO v_app_id;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION 'DUPLICATE_FSSAI: An active application or kitchen already uses this FSSAI number'
        USING ERRCODE = 'unique_violation';
  END;

  IF v_app_id IS NULL THEN
    RAISE EXCEPTION 'Application cannot be edited or resubmitted' USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (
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

REVOKE ALL ON FUNCTION public.upsert_and_submit_chef_application(text, uuid, text, double precision, double precision, numeric, text, text, jsonb, jsonb, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_and_submit_chef_application(text, uuid, text, double precision, double precision, numeric, text, text, jsonb, jsonb, boolean, boolean) TO authenticated, service_role;
