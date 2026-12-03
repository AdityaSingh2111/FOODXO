-- 00019_reviews_favorites_cart_promos_and_referrals.sql
-- Final roadmap release: verified ratings & reliability metrics, favorites, OAuth-safe cart drafts,
-- anti-fraud promo/coupon & referral engine with atomic release on cancel/expiry, and nudge config.

-- =============================================================================
-- 1. Kitchen Trust Columns & Verified-Buyer Reviews (public.kitchen_reviews)
-- =============================================================================

ALTER TABLE public.kitchens
  ADD COLUMN IF NOT EXISTS avg_rating NUMERIC(3,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS review_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reliability_score SMALLINT;

ALTER TABLE public.kitchens DROP CONSTRAINT IF EXISTS chk_kitchens_avg_rating_bounds;
ALTER TABLE public.kitchens ADD CONSTRAINT chk_kitchens_avg_rating_bounds
  CHECK (avg_rating BETWEEN 0 AND 5);

ALTER TABLE public.kitchens DROP CONSTRAINT IF EXISTS chk_kitchens_review_count_nonneg;
ALTER TABLE public.kitchens ADD CONSTRAINT chk_kitchens_review_count_nonneg
  CHECK (review_count >= 0);

ALTER TABLE public.kitchens DROP CONSTRAINT IF EXISTS chk_kitchens_reliability_bounds;
ALTER TABLE public.kitchens ADD CONSTRAINT chk_kitchens_reliability_bounds
  CHECK (reliability_score IS NULL OR reliability_score BETWEEN 0 AND 100);

CREATE TABLE IF NOT EXISTS public.kitchen_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  kitchen_id UUID NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  tags TEXT[] NOT NULL DEFAULT '{}'::TEXT[] CHECK (cardinality(tags) <= 5),
  comment TEXT CHECK (comment IS NULL OR char_length(btrim(comment)) <= 600),
  chef_reply TEXT CHECK (chef_reply IS NULL OR char_length(btrim(chef_reply)) <= 400),
  chef_replied_at TIMESTAMPTZ,
  is_hidden BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kitchen_reviews_kitchen_visible
  ON public.kitchen_reviews (kitchen_id, created_at DESC)
  WHERE is_hidden = false;

DROP TRIGGER IF EXISTS trg_kitchen_reviews_updated_at ON public.kitchen_reviews;
CREATE TRIGGER trg_kitchen_reviews_updated_at
  BEFORE UPDATE ON public.kitchen_reviews
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public._recompute_kitchen_metrics(p_kitchen_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_avg NUMERIC(3,2) := 0.00;
  v_rev_count INTEGER := 0;
  v_completed INTEGER := 0;
  v_failed INTEGER := 0;
  v_total_outcomes INTEGER := 0;
  v_completion_pct NUMERIC;
  v_blended INTEGER;
BEGIN
  IF p_kitchen_id IS NULL THEN
    RETURN;
  END IF;

  SELECT
    COALESCE(ROUND(AVG(kr.rating)::NUMERIC, 2), 0.00),
    COUNT(*)::INTEGER
  INTO v_avg, v_rev_count
  FROM public.kitchen_reviews kr
  WHERE kr.kitchen_id = p_kitchen_id
    AND kr.is_hidden = false;

  SELECT
    COUNT(*) FILTER (WHERE o.status IN ('delivered'::public.order_status, 'completed'::public.order_status))::INTEGER,
    COUNT(*) FILTER (WHERE o.status IN ('rejected'::public.order_status, 'cancelled'::public.order_status, 'delivery_failed'::public.order_status))::INTEGER
  INTO v_completed, v_failed
  FROM public.orders o
  WHERE o.kitchen_id = p_kitchen_id;

  v_total_outcomes := v_completed + v_failed;

  IF v_completed < 3 AND v_rev_count < 3 THEN
    v_blended := NULL;
  ELSE
    v_completion_pct := CASE
      WHEN v_total_outcomes > 0 THEN (v_completed::NUMERIC / v_total_outcomes::NUMERIC) * 100.0
      ELSE 100.0
    END;
    IF v_rev_count > 0 THEN
      v_blended := LEAST(100, GREATEST(0, ROUND((v_completion_pct * 0.70) + ((v_avg / 5.0) * 100.0 * 0.30))::INTEGER));
    ELSE
      v_blended := LEAST(100, GREATEST(0, ROUND(v_completion_pct)::INTEGER));
    END IF;
  END IF;

  UPDATE public.kitchens
  SET avg_rating = v_avg,
      review_count = v_rev_count,
      reliability_score = v_blended
  WHERE id = p_kitchen_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.recompute_kitchen_trust_metrics()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_TABLE_NAME = 'kitchen_reviews' THEN
    IF TG_OP = 'DELETE' THEN
      PERFORM public._recompute_kitchen_metrics(OLD.kitchen_id);
    ELSE
      PERFORM public._recompute_kitchen_metrics(NEW.kitchen_id);
      IF TG_OP = 'UPDATE' AND OLD.kitchen_id IS DISTINCT FROM NEW.kitchen_id THEN
        PERFORM public._recompute_kitchen_metrics(OLD.kitchen_id);
      END IF;
    END IF;
  ELSIF TG_TABLE_NAME = 'orders' THEN
    IF NEW.status IN (
      'delivered'::public.order_status,
      'completed'::public.order_status,
      'rejected'::public.order_status,
      'cancelled'::public.order_status,
      'delivery_failed'::public.order_status
    ) THEN
      PERFORM public._recompute_kitchen_metrics(NEW.kitchen_id);
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_kitchen_reviews_recompute_metrics ON public.kitchen_reviews;
CREATE TRIGGER trg_kitchen_reviews_recompute_metrics
  AFTER INSERT OR UPDATE OR DELETE ON public.kitchen_reviews
  FOR EACH ROW EXECUTE FUNCTION public.recompute_kitchen_trust_metrics();

DROP TRIGGER IF EXISTS trg_orders_recompute_kitchen_reliability ON public.orders;
CREATE TRIGGER trg_orders_recompute_kitchen_reliability
  AFTER UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.recompute_kitchen_trust_metrics();

ALTER TABLE public.kitchen_reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS kitchen_reviews_select_visible_or_parties ON public.kitchen_reviews;
CREATE POLICY kitchen_reviews_select_visible_or_parties ON public.kitchen_reviews
  FOR SELECT TO anon, authenticated
  USING (
    is_hidden = false
    OR (auth.uid() IS NOT NULL AND auth.uid() = customer_id)
    OR (auth.uid() IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.kitchens k WHERE k.id = kitchen_id AND k.owner_profile_id = auth.uid()
    ))
    OR public.is_admin_aal2()
  );

DROP POLICY IF EXISTS kitchen_reviews_insert_verified_buyer ON public.kitchen_reviews;
CREATE POLICY kitchen_reviews_insert_verified_buyer ON public.kitchen_reviews
  FOR INSERT TO authenticated
  WITH CHECK (
    customer_id = auth.uid()
    AND chef_reply IS NULL
    AND chef_replied_at IS NULL
    AND is_hidden = false
    AND public.is_active_user()
    AND EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_id
        AND o.customer_id = auth.uid()
        AND o.kitchen_id = kitchen_id
        AND o.status IN ('delivered'::public.order_status, 'completed'::public.order_status)
    )
  );

DROP POLICY IF EXISTS kitchen_reviews_update_admin_only ON public.kitchen_reviews;
CREATE POLICY kitchen_reviews_update_admin_only ON public.kitchen_reviews
  FOR UPDATE TO authenticated
  USING (public.is_admin_aal2())
  WITH CHECK (public.is_admin_aal2());

REVOKE ALL ON public.kitchen_reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.kitchen_reviews TO anon, authenticated;
GRANT INSERT, UPDATE ON public.kitchen_reviews TO authenticated;
GRANT ALL ON public.kitchen_reviews TO service_role;

-- =============================================================================
-- 2. Favorite Kitchens (public.favorite_kitchens)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.favorite_kitchens (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kitchen_id UUID NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kitchen_id)
);

CREATE INDEX IF NOT EXISTS idx_favorite_kitchens_user_created
  ON public.favorite_kitchens (user_id, created_at DESC);

ALTER TABLE public.favorite_kitchens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS favorite_kitchens_owner_select ON public.favorite_kitchens;
CREATE POLICY favorite_kitchens_owner_select ON public.favorite_kitchens
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id AND public.is_active_user());

DROP POLICY IF EXISTS favorite_kitchens_owner_insert ON public.favorite_kitchens;
CREATE POLICY favorite_kitchens_owner_insert ON public.favorite_kitchens
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND public.is_active_user());

DROP POLICY IF EXISTS favorite_kitchens_owner_delete ON public.favorite_kitchens;
CREATE POLICY favorite_kitchens_owner_delete ON public.favorite_kitchens
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id AND public.is_active_user());

REVOKE ALL ON public.favorite_kitchens FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.favorite_kitchens TO authenticated;
GRANT ALL ON public.favorite_kitchens TO service_role;

-- =============================================================================
-- 3. Persistent OAuth-Safe Cart Drafts (public.cart_drafts)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.cart_drafts (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  kitchen_id UUID REFERENCES public.kitchens(id) ON DELETE SET NULL,
  meal_slot TEXT CHECK (meal_slot IS NULL OR meal_slot IN ('lunch', 'dinner', 'breakfast', 'snacks')),
  service_date DATE,
  items JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(items) = 'array'),
  promo_code TEXT CHECK (promo_code IS NULL OR char_length(btrim(promo_code)) <= 32),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_cart_drafts_updated_at ON public.cart_drafts;
CREATE TRIGGER trg_cart_drafts_updated_at
  BEFORE UPDATE ON public.cart_drafts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.cart_drafts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cart_drafts_owner_all ON public.cart_drafts;
CREATE POLICY cart_drafts_owner_all ON public.cart_drafts
  FOR ALL TO authenticated
  USING (auth.uid() = user_id AND public.is_active_user())
  WITH CHECK (auth.uid() = user_id AND public.is_active_user());

REVOKE ALL ON public.cart_drafts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cart_drafts TO authenticated;
GRANT ALL ON public.cart_drafts TO service_role;

-- =============================================================================
-- 4. Anti-Fraud Promo Codes & Atomic Redemptions
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.promo_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE CHECK (code = upper(btrim(code)) AND char_length(code) BETWEEN 3 AND 32),
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 120),
  description TEXT,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('flat_paise', 'percent_bps')),
  discount_value INTEGER NOT NULL CHECK (discount_value > 0),
  max_discount_paise INTEGER CHECK (max_discount_paise IS NULL OR max_discount_paise > 0),
  min_order_paise INTEGER NOT NULL DEFAULT 0 CHECK (min_order_paise >= 0),
  first_order_only BOOLEAN NOT NULL DEFAULT false,
  assigned_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  max_total_redemptions INTEGER CHECK (max_total_redemptions IS NULL OR max_total_redemptions > 0),
  max_per_user INTEGER NOT NULL DEFAULT 1 CHECK (max_per_user >= 1),
  redemption_count INTEGER NOT NULL DEFAULT 0 CHECK (redemption_count >= 0),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.promo_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  promo_id UUID NOT NULL REFERENCES public.promo_codes(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  order_id UUID NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  discount_paise INTEGER NOT NULL CHECK (discount_paise > 0),
  address_fingerprint_hash TEXT,
  status TEXT NOT NULL DEFAULT 'applied' CHECK (status IN ('applied', 'released')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_promo_codes_active_code
  ON public.promo_codes (code)
  WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_promo_redemptions_promo_user_active
  ON public.promo_redemptions (promo_id, user_id)
  WHERE status = 'applied';

CREATE INDEX IF NOT EXISTS idx_promo_redemptions_promo_addr_active
  ON public.promo_redemptions (promo_id, address_fingerprint_hash)
  WHERE status = 'applied' AND address_fingerprint_hash IS NOT NULL;

DROP TRIGGER IF EXISTS trg_promo_codes_updated_at ON public.promo_codes;
CREATE TRIGGER trg_promo_codes_updated_at
  BEFORE UPDATE ON public.promo_codes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.promo_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_redemptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS promo_codes_select_eligible_or_admin ON public.promo_codes;
CREATE POLICY promo_codes_select_eligible_or_admin ON public.promo_codes
  FOR SELECT TO authenticated
  USING (
    (is_active = true AND (assigned_user_id IS NULL OR assigned_user_id = auth.uid()) AND public.is_active_user())
    OR public.is_admin_aal2()
  );

DROP POLICY IF EXISTS promo_codes_write_admin_only ON public.promo_codes;
CREATE POLICY promo_codes_write_admin_only ON public.promo_codes
  FOR ALL TO authenticated
  USING (public.is_admin_aal2())
  WITH CHECK (public.is_admin_aal2());

DROP POLICY IF EXISTS promo_redemptions_select_owner_or_admin ON public.promo_redemptions;
CREATE POLICY promo_redemptions_select_owner_or_admin ON public.promo_redemptions
  FOR SELECT TO authenticated
  USING ((auth.uid() = user_id AND public.is_active_user()) OR public.is_admin_aal2());

REVOKE ALL ON public.promo_codes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.promo_redemptions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.promo_codes TO authenticated;
GRANT SELECT ON public.promo_redemptions TO authenticated;
GRANT ALL ON public.promo_codes, public.promo_redemptions TO service_role;

CREATE OR REPLACE FUNCTION public.rpc_apply_promo_to_order(
  p_order_id UUID,
  p_user_id UUID,
  p_promo_code TEXT,
  p_address_fingerprint_hash TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code TEXT := upper(btrim(COALESCE(p_promo_code, '')));
  v_addr_hash TEXT := NULLIF(btrim(COALESCE(p_address_fingerprint_hash, '')), '');
  v_order public.orders%ROWTYPE;
  v_promo public.promo_codes%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_user_applied_count INTEGER := 0;
  v_raw_discount BIGINT := 0;
  v_discount_paise BIGINT := 0;
  v_food_tax_bps BIGINT := 0;
  v_food_tax_paise BIGINT := 0;
  v_grand_total_paise BIGINT := 0;
  v_max_payable_discount BIGINT := 0;
BEGIN
  IF p_order_id IS NULL OR p_user_id IS NULL OR char_length(v_code) < 3 THEN
    RAISE EXCEPTION 'Valid order ID, user ID, and promo code are required'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.customer_id <> p_user_id THEN
    RAISE EXCEPTION 'Order not found for promo application' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_order.status <> 'awaiting_payment'::public.order_status THEN
    RAISE EXCEPTION 'Promos can only be applied while order is awaiting payment' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM public.promo_redemptions WHERE order_id = v_order.id) THEN
    RAISE EXCEPTION 'A promo code has already been applied to this order' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_promo FROM public.promo_codes WHERE code = v_code FOR UPDATE;
  IF NOT FOUND OR NOT v_promo.is_active THEN
    RAISE EXCEPTION 'Promo code is invalid or inactive' USING ERRCODE = 'check_violation';
  END IF;
  IF v_promo.starts_at > now() OR (v_promo.ends_at IS NOT NULL AND v_promo.ends_at <= now()) THEN
    RAISE EXCEPTION 'Promo code is outside its validity window' USING ERRCODE = 'check_violation';
  END IF;
  IF v_promo.assigned_user_id IS NOT NULL AND v_promo.assigned_user_id <> p_user_id THEN
    RAISE EXCEPTION 'This promo code is assigned to another account' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_order.subtotal_paise < v_promo.min_order_paise THEN
    RAISE EXCEPTION 'Order subtotal does not meet promo minimum order requirement' USING ERRCODE = 'check_violation';
  END IF;
  IF v_promo.max_total_redemptions IS NOT NULL AND v_promo.redemption_count >= v_promo.max_total_redemptions THEN
    RAISE EXCEPTION 'Promo redemption limit reached' USING ERRCODE = 'check_violation';
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_user_applied_count
  FROM public.promo_redemptions
  WHERE promo_id = v_promo.id AND user_id = p_user_id AND status = 'applied';

  IF v_user_applied_count >= v_promo.max_per_user THEN
    RAISE EXCEPTION 'You have already redeemed this promo code' USING ERRCODE = 'check_violation';
  END IF;

  IF v_promo.first_order_only THEN
    IF EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.customer_id = p_user_id
        AND o.id <> v_order.id
        AND o.status NOT IN ('cancelled'::public.order_status, 'expired'::public.order_status, 'rejected'::public.order_status)
    ) THEN
      RAISE EXCEPTION 'This promo is valid strictly on your first order' USING ERRCODE = 'check_violation';
    END IF;

    IF v_addr_hash IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.promo_redemptions pr
      WHERE pr.promo_id = v_promo.id
        AND pr.address_fingerprint_hash = v_addr_hash
        AND pr.status = 'applied'
    ) THEN
      RAISE EXCEPTION 'First-order promo already redeemed at this delivery address' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF v_promo.discount_type = 'flat_paise' THEN
    v_raw_discount := v_promo.discount_value::BIGINT;
  ELSE
    v_raw_discount := ROUND((v_order.subtotal_paise::NUMERIC * v_promo.discount_value::NUMERIC) / 10000.0)::BIGINT;
  END IF;

  IF v_promo.max_discount_paise IS NOT NULL THEN
    v_raw_discount := LEAST(v_raw_discount, v_promo.max_discount_paise::BIGINT);
  END IF;

  v_max_payable_discount := GREATEST(0, v_order.subtotal_paise + v_order.packaging_fee_paise + v_order.delivery_fee_paise + v_order.delivery_tax_paise - 100);
  v_discount_paise := LEAST(v_raw_discount, v_order.subtotal_paise, v_max_payable_discount);

  IF v_discount_paise <= 0 THEN
    RAISE EXCEPTION 'Order total cannot support additional promo discount' USING ERRCODE = 'check_violation';
  END IF;

  v_food_tax_bps := public._get_runtime_config_int('foodTaxBps', 0);
  v_food_tax_paise := ROUND(((v_order.subtotal_paise - v_discount_paise)::NUMERIC * v_food_tax_bps::NUMERIC) / 10000.0)::BIGINT;
  v_grand_total_paise := v_order.subtotal_paise + v_order.packaging_fee_paise + v_order.delivery_fee_paise - v_discount_paise + v_food_tax_paise + v_order.delivery_tax_paise;

  IF v_grand_total_paise <= 0 THEN
    RAISE EXCEPTION 'Discounted grand total must remain positive' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.orders
  SET discount_paise = v_discount_paise,
      food_tax_paise = v_food_tax_paise,
      grand_total_paise = v_grand_total_paise
  WHERE id = v_order.id;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE order_id = v_order.id
    AND status = 'initiated'::public.manual_upi_status
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    UPDATE public.payments
    SET amount_paise = v_grand_total_paise
    WHERE id = v_payment.id;
  END IF;

  INSERT INTO public.promo_redemptions (
    promo_id, user_id, order_id, discount_paise, address_fingerprint_hash, status
  ) VALUES (
    v_promo.id, p_user_id, v_order.id, v_discount_paise::INTEGER, v_addr_hash, 'applied'
  );

  UPDATE public.promo_codes
  SET redemption_count = redemption_count + 1
  WHERE id = v_promo.id;

  INSERT INTO public.audit_logs (
    actor_id, actor_role, action, entity_type, entity_id, metadata
  ) VALUES (
    p_user_id,
    'customer',
    'promo.applied_to_order',
    'orders',
    v_order.id::TEXT,
    jsonb_build_object('promo_id', v_promo.id, 'code', v_promo.code, 'discount_paise', v_discount_paise, 'grand_total_paise', v_grand_total_paise)
  );

  RETURN jsonb_build_object(
    'promo_id', v_promo.id,
    'code', v_promo.code,
    'discount_paise', v_discount_paise,
    'food_tax_paise', v_food_tax_paise,
    'grand_total_paise', v_grand_total_paise
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_release_order_promo(p_order_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_redemption public.promo_redemptions%ROWTYPE;
BEGIN
  IF p_order_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT * INTO v_redemption
  FROM public.promo_redemptions
  WHERE order_id = p_order_id
    AND status = 'applied'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  UPDATE public.promo_redemptions
  SET status = 'released'
  WHERE id = v_redemption.id;

  UPDATE public.promo_codes
  SET redemption_count = GREATEST(0, redemption_count - 1)
  WHERE id = v_redemption.promo_id;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_apply_promo_to_order(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_apply_promo_to_order(UUID, UUID, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_release_order_promo(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_release_order_promo(UUID) TO service_role;

-- Re-wire rpc_expire_unpaid_orders (from 00015) and rpc_system_cancel_unaccepted_order (from 00018) to release promos atomically.
CREATE OR REPLACE FUNCTION public.rpc_expire_unpaid_orders(p_batch_limit INTEGER DEFAULT 50)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit INTEGER := LEAST(GREATEST(COALESCE(p_batch_limit, 50), 1), 500);
  v_exp INTEGER := GREATEST(1, public._get_runtime_config_int('paymentUpiExpiryMinutes', 30))::INTEGER;
  v_cutoff TIMESTAMPTZ := now() - make_interval(mins => v_exp);
  v_ord public.orders%ROWTYPE;
  v_ids UUID[] := ARRAY[]::UUID[];
BEGIN
  FOR v_ord IN
    SELECT o.* FROM public.orders o
    WHERE o.status = 'awaiting_payment'::public.order_status
      AND NOT EXISTS (
        SELECT 1 FROM public.payments pa
        WHERE pa.order_id = o.id
          AND pa.status IN ('submitted'::public.manual_upi_status, 'under_review'::public.manual_upi_status, 'verified'::public.manual_upi_status)
      )
      AND EXISTS (
        SELECT 1 FROM public.payments pe
        WHERE pe.order_id = o.id
          AND pe.status IN ('initiated'::public.manual_upi_status, 'rejected'::public.manual_upi_status)
          AND ((pe.expires_at IS NOT NULL AND pe.expires_at <= now()) OR (pe.expires_at IS NULL AND o.created_at <= v_cutoff))
      )
    ORDER BY o.created_at ASC
    LIMIT v_limit
    FOR UPDATE OF o SKIP LOCKED
  LOOP
    PERFORM set_config('app.actor_role', 'system', true);
    PERFORM set_config('app.actor_id', '', true);
    PERFORM set_config('app.transition_reason', 'Unpaid UPI payment window expired automatically', true);
    PERFORM set_config('app.inventory_rpc', 'true', true);

    UPDATE public.orders SET status = 'expired'::public.order_status WHERE id = v_ord.id;
    UPDATE public.payments SET status = 'expired'::public.manual_upi_status
      WHERE order_id = v_ord.id AND status IN ('initiated'::public.manual_upi_status, 'rejected'::public.manual_upi_status);

    PERFORM public._release_order_inventory(v_ord.id);
    PERFORM public.rpc_release_order_promo(v_ord.id);

    INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
    VALUES (NULL, 'system', 'order.auto_expired', 'orders', v_ord.id::TEXT, jsonb_build_object('order_number', v_ord.order_number, 'expiry_minutes', v_exp));

    INSERT INTO public.notification_outbox (channel, recipient, template_key, payload, idempotency_key)
    VALUES ('email', v_ord.customer_id::TEXT, 'order_expired', jsonb_build_object('order_id', v_ord.id, 'order_number', v_ord.order_number, 'expiry_minutes', v_exp), format('notify-order-expired:%s', v_ord.id))
    ON CONFLICT (idempotency_key) DO NOTHING;

    v_ids := array_append(v_ids, v_ord.id);
  END LOOP;

  PERFORM set_config('app.actor_role', '', true);
  PERFORM set_config('app.actor_id', '', true);
  PERFORM set_config('app.transition_reason', '', true);
  PERFORM set_config('app.inventory_rpc', '', true);
  RETURN jsonb_build_object('expired_count', COALESCE(array_length(v_ids, 1), 0), 'expired_order_ids', COALESCE(to_jsonb(v_ids), '[]'::jsonb));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_system_cancel_unaccepted_order(
  p_order_id UUID,
  p_reason TEXT DEFAULT 'Kitchen did not accept within 15 minutes'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_reason TEXT := COALESCE(NULLIF(left(btrim(COALESCE(p_reason, '')), 500), ''), 'Kitchen did not accept within 15 minutes');
BEGIN
  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'Order ID is required' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('cancelled', false, 'reason', 'order_not_found');
  END IF;

  IF v_order.status <> 'placed'::public.order_status THEN
    RETURN jsonb_build_object('cancelled', false, 'reason', format('status_%s', v_order.status), 'order_id', v_order.id);
  END IF;

  PERFORM set_config('app.actor_role', 'system', true);
  PERFORM set_config('app.actor_id', '', true);
  PERFORM set_config('app.transition_reason', v_reason, true);

  UPDATE public.orders
  SET status = 'cancelled'::public.order_status,
      cancellation_reason = v_reason
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  PERFORM set_config('app.inventory_rpc', 'true', true);
  PERFORM public._release_order_inventory(v_order.id);
  PERFORM public.rpc_release_order_promo(v_order.id);

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (NULL, 'system', 'system.sla.auto_cancelled', 'orders', v_order.id::TEXT, jsonb_build_object('order_number', v_order.order_number, 'kitchen_id', v_order.kitchen_id, 'reason', v_reason));

  RETURN jsonb_build_object('cancelled', true, 'order_id', v_order.id, 'order_number', v_order.order_number, 'customer_id', v_order.customer_id, 'kitchen_id', v_order.kitchen_id);
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_expire_unpaid_orders(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_expire_unpaid_orders(INTEGER) TO service_role;
REVOKE ALL ON FUNCTION public.rpc_system_cancel_unaccepted_order(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_system_cancel_unaccepted_order(UUID, TEXT) TO service_role;

-- =============================================================================
-- 5. Anti-Fraud Referrals & Deterministic Profile Referral Code
-- =============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS referral_code TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_profiles_referral_code
  ON public.profiles (referral_code)
  WHERE referral_code IS NOT NULL;

CREATE OR REPLACE FUNCTION public._generate_referral_code()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_candidate TEXT;
  v_attempt INTEGER := 0;
BEGIN
  LOOP
    v_attempt := v_attempt + 1;
    v_candidate := 'REF' || upper(substr(encode(extensions.gen_random_bytes(5), 'hex'), 1, 7));
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.profiles WHERE referral_code = v_candidate)
      OR v_attempt >= 10;
  END LOOP;
  RETURN v_candidate;
END;
$$;

UPDATE public.profiles
SET referral_code = public._generate_referral_code()
WHERE referral_code IS NULL;

CREATE OR REPLACE FUNCTION public.assign_profile_referral_code()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.referral_code IS NULL OR btrim(NEW.referral_code) = '' THEN
    NEW.referral_code := public._generate_referral_code();
  ELSE
    NEW.referral_code := upper(btrim(NEW.referral_code));
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_assign_referral_code ON public.profiles;
CREATE TRIGGER trg_profiles_assign_referral_code
  BEFORE INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.assign_profile_referral_code();

CREATE TABLE IF NOT EXISTS public.referrals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  referee_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  referral_code TEXT NOT NULL,
  qualifying_order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  reward_promo_id UUID REFERENCES public.promo_codes(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'rewarded', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  rewarded_at TIMESTAMPTZ,
  CONSTRAINT chk_referrals_no_self CHECK (referrer_id <> referee_id)
);

ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS referrals_select_parties_or_admin ON public.referrals;
CREATE POLICY referrals_select_parties_or_admin ON public.referrals
  FOR SELECT TO authenticated
  USING ((auth.uid() IN (referrer_id, referee_id) AND public.is_active_user()) OR public.is_admin_aal2());

REVOKE ALL ON public.referrals FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.referrals TO authenticated;
GRANT ALL ON public.referrals TO service_role;

REVOKE ALL ON FUNCTION public._recompute_kitchen_metrics(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.recompute_kitchen_trust_metrics() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._generate_referral_code() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.assign_profile_referral_code() FROM PUBLIC, anon, authenticated;

-- =============================================================================
-- 6. Growth Runtime Config Defaults
-- =============================================================================

INSERT INTO public.runtime_configs (key, value, is_public)
VALUES
  ('growth.referralRewardPaise', '10000'::jsonb, true),
  ('growth.referralMinOrderPaise', '29900'::jsonb, true),
  ('growth.nudgesEnabled', 'true'::jsonb, false)
ON CONFLICT (key) DO NOTHING;
