-- 00007_postgis_location_engine.sql
-- Enables PostGIS geospatial matching on kitchens and addresses, creates the
-- unserviceable-area demand waitlist table with least-privilege RLS, and adds
-- list_nearby_active_kitchens RPC ordered by Haversine/spheroid distance_km.

-- =============================================================================
-- 1. Enable PostGIS Extension
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;

-- =============================================================================
-- 2. Kitchen & Address Geospatial Columns, GIST Indexes & Sync Triggers
-- =============================================================================

ALTER TABLE public.kitchens
  ADD COLUMN IF NOT EXISTS latitude double precision,
  ADD COLUMN IF NOT EXISTS longitude double precision,
  ADD COLUMN IF NOT EXISTS delivery_radius_km numeric(4,2) NOT NULL DEFAULT 5.0,
  ADD COLUMN IF NOT EXISTS location geography(Point, 4326);

ALTER TABLE public.kitchens
  DROP CONSTRAINT IF EXISTS chk_kitchens_latitude_bounds,
  DROP CONSTRAINT IF EXISTS chk_kitchens_longitude_bounds,
  DROP CONSTRAINT IF EXISTS chk_kitchens_delivery_radius_km;

ALTER TABLE public.kitchens
  ADD CONSTRAINT chk_kitchens_latitude_bounds
    CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90)),
  ADD CONSTRAINT chk_kitchens_longitude_bounds
    CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180)),
  ADD CONSTRAINT chk_kitchens_delivery_radius_km
    CHECK (delivery_radius_km > 0 AND delivery_radius_km <= 25);

CREATE INDEX IF NOT EXISTS idx_kitchens_location_gist
  ON public.kitchens
  USING GIST (location);

ALTER TABLE public.addresses
  ADD COLUMN IF NOT EXISTS latitude double precision,
  ADD COLUMN IF NOT EXISTS longitude double precision,
  ADD COLUMN IF NOT EXISTS location geography(Point, 4326);

ALTER TABLE public.addresses
  DROP CONSTRAINT IF EXISTS chk_addresses_latitude_bounds,
  DROP CONSTRAINT IF EXISTS chk_addresses_longitude_bounds;

ALTER TABLE public.addresses
  ADD CONSTRAINT chk_addresses_latitude_bounds
    CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90)),
  ADD CONSTRAINT chk_addresses_longitude_bounds
    CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180));

CREATE INDEX IF NOT EXISTS idx_addresses_location_gist
  ON public.addresses
  USING GIST (location);

CREATE OR REPLACE FUNCTION public.sync_geopoint_from_lat_lng()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
BEGIN
  IF NEW.latitude IS NOT NULL AND NEW.longitude IS NOT NULL THEN
    NEW.location := ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)::geography;
  ELSE
    NEW.location := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_kitchens_sync_location ON public.kitchens;
CREATE TRIGGER trg_kitchens_sync_location
  BEFORE INSERT OR UPDATE OF latitude, longitude ON public.kitchens
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_geopoint_from_lat_lng();

DROP TRIGGER IF EXISTS trg_addresses_sync_location ON public.addresses;
CREATE TRIGGER trg_addresses_sync_location
  BEFORE INSERT OR UPDATE OF latitude, longitude ON public.addresses
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_geopoint_from_lat_lng();

-- Backfill location column if any rows already hold latitude/longitude values.
UPDATE public.kitchens
SET location = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography
WHERE latitude IS NOT NULL AND longitude IS NOT NULL AND location IS NULL;

UPDATE public.addresses
SET location = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography
WHERE latitude IS NOT NULL AND longitude IS NOT NULL AND location IS NULL;

-- =============================================================================
-- 3. Unserviceable-Area Demand Waitlist Table & Least-Privilege RLS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.location_demand_waitlist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  contact_email text NULL,
  latitude double precision NOT NULL CHECK (latitude >= -90 AND latitude <= 90),
  longitude double precision NOT NULL CHECK (longitude >= -180 AND longitude <= 180),
  area_label text NOT NULL CHECK (char_length(btrim(area_label)) BETWEEN 1 AND 200),
  postal_code text NULL CHECK (postal_code IS NULL OR char_length(btrim(postal_code)) <= 20),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_location_waitlist_contact_present CHECK (
    user_id IS NOT NULL OR (contact_email IS NOT NULL AND char_length(btrim(contact_email)) >= 5)
  ),
  CONSTRAINT chk_location_waitlist_email_format CHECK (
    contact_email IS NULL OR (
      char_length(btrim(contact_email)) BETWEEN 5 AND 320
      AND contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    )
  )
);

CREATE INDEX IF NOT EXISTS idx_location_demand_waitlist_created
  ON public.location_demand_waitlist (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_location_demand_waitlist_coords
  ON public.location_demand_waitlist (latitude, longitude);

ALTER TABLE public.location_demand_waitlist ENABLE ROW LEVEL SECURITY;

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
      AND (user_id IS NULL OR user_id = auth.uid())
      AND (user_id IS NOT NULL OR contact_email IS NOT NULL)
    )
  );

DROP POLICY IF EXISTS location_demand_waitlist_select_admin ON public.location_demand_waitlist;
CREATE POLICY location_demand_waitlist_select_admin
  ON public.location_demand_waitlist
  FOR SELECT
  TO authenticated
  USING (public.is_admin_aal2());

GRANT INSERT ON public.location_demand_waitlist TO anon, authenticated;
GRANT SELECT ON public.location_demand_waitlist TO authenticated;
GRANT ALL ON public.location_demand_waitlist TO service_role;

-- =============================================================================
-- 4. Nearby Kitchens PostGIS Radius Discovery RPC
-- =============================================================================

CREATE OR REPLACE FUNCTION public.list_nearby_active_kitchens(
  p_lat double precision,
  p_lng double precision,
  p_limit integer DEFAULT 30
)
RETURNS TABLE (
  id uuid,
  slug text,
  display_name text,
  description text,
  locality_id uuid,
  locality_name text,
  is_accepting_orders boolean,
  fssai_number text,
  latitude double precision,
  longitude double precision,
  delivery_radius_km numeric,
  distance_km numeric
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
DECLARE
  v_limit integer;
  v_origin geography;
BEGIN
  IF p_lat IS NULL OR p_lng IS NULL OR p_lat < -90 OR p_lat > 90 OR p_lng < -180 OR p_lng > 180 THEN
    RAISE EXCEPTION 'Coordinates out of bounds (lat: %, lng: %)', p_lat, p_lng
      USING ERRCODE = 'check_violation';
  END IF;

  v_limit := LEAST(GREATEST(COALESCE(p_limit, 30), 1), 100);
  v_origin := ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography;

  RETURN QUERY
  SELECT
    k.id,
    k.slug,
    k.display_name,
    k.description,
    k.locality_id,
    l.name AS locality_name,
    k.is_accepting_orders,
    k.fssai_number,
    k.latitude,
    k.longitude,
    k.delivery_radius_km,
    ROUND((ST_Distance(k.location, v_origin) / 1000.0)::numeric, 2) AS distance_km
  FROM public.kitchens k
  JOIN public.localities l ON l.id = k.locality_id
  WHERE k.status = 'approved'
    AND l.is_active = true
    AND k.location IS NOT NULL
    AND ST_DWithin(k.location, v_origin, (k.delivery_radius_km * 1000.0)::double precision)
  ORDER BY distance_km ASC, k.is_accepting_orders DESC, k.display_name ASC
  LIMIT v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.list_nearby_active_kitchens(double precision, double precision, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_nearby_active_kitchens(double precision, double precision, integer)
  TO anon, authenticated, service_role;
