-- 00017_razorpay_subscriptions_ledger_and_payouts.sql
-- Stage-2 Razorpay payment rails, unified order/subscription payments & ledger RPCs,
-- webhook dead-letter hardening, refund/payout Phase 31-D2 readiness, and runtime flags.

-- =============================================================================
-- 1. Extend public.payments for Orders + Subscriptions + Razorpay Gateway Refs
-- =============================================================================

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS subscription_id UUID REFERENCES public.tiffin_subscriptions(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'manual_upi',
  ADD COLUMN IF NOT EXISTS razorpay_order_id TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_payment_id TEXT,
  ADD COLUMN IF NOT EXISTS gateway_fee_paise INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS gateway_tax_paise INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS failure_reason TEXT;

ALTER TABLE public.payments
  ALTER COLUMN order_id DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_payments_payment_method') THEN
    ALTER TABLE public.payments
      ADD CONSTRAINT chk_payments_payment_method
      CHECK (payment_method IN ('manual_upi', 'razorpay'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_payments_gateway_fee_nonneg') THEN
    ALTER TABLE public.payments
      ADD CONSTRAINT chk_payments_gateway_fee_nonneg
      CHECK (gateway_fee_paise >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_payments_gateway_tax_nonneg') THEN
    ALTER TABLE public.payments
      ADD CONSTRAINT chk_payments_gateway_tax_nonneg
      CHECK (gateway_tax_paise >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_payments_exactly_one_target') THEN
    ALTER TABLE public.payments
      ADD CONSTRAINT chk_payments_exactly_one_target
      CHECK ((order_id IS NOT NULL) <> (subscription_id IS NOT NULL));
  END IF;
END;
$$;

-- Stage-2 Razorpay payments verify via server HMAC-SHA256 / webhooks without verified_by admin ID.
ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS chk_payments_verified_requires_admin;

ALTER TABLE public.payments
  ADD CONSTRAINT chk_payments_verified_requires_admin
  CHECK (status <> 'verified' OR payment_method = 'razorpay' OR verified_by IS NOT NULL);

DROP INDEX IF EXISTS uq_payments_one_active_per_order;
CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_one_active_per_order
  ON public.payments (order_id)
  WHERE order_id IS NOT NULL AND status IN ('initiated', 'submitted', 'under_review', 'verified');

CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_one_active_per_subscription
  ON public.payments (subscription_id)
  WHERE subscription_id IS NOT NULL AND status IN ('initiated', 'submitted', 'under_review', 'verified');

CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_razorpay_order_id
  ON public.payments (razorpay_order_id)
  WHERE razorpay_order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_razorpay_payment_id
  ON public.payments (razorpay_payment_id)
  WHERE razorpay_payment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payments_subscription_id
  ON public.payments (subscription_id)
  WHERE subscription_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payments_razorpay_reconcile
  ON public.payments (payment_method, status, created_at)
  WHERE payment_method = 'razorpay' AND status IN ('initiated', 'submitted');

DROP POLICY IF EXISTS payments_select_customer_or_admin ON public.payments;
CREATE POLICY payments_select_customer_or_admin ON public.payments
  FOR SELECT
  USING (
    (
      public.is_active_user()
      AND (
        (
          order_id IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.orders o
            WHERE o.id = order_id AND o.customer_id = auth.uid()
          )
        )
        OR (
          subscription_id IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.tiffin_subscriptions ts
            WHERE ts.id = subscription_id AND ts.customer_id = auth.uid()
          )
        )
      )
    )
    OR public.is_admin_aal2()
  );

-- =============================================================================
-- 2. Extend public.tiffin_subscriptions for Razorpay Rail Tracking
-- =============================================================================

ALTER TABLE public.tiffin_subscriptions
  ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'manual_upi',
  ADD COLUMN IF NOT EXISTS razorpay_order_id TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_payment_id TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_tiffin_subscriptions_payment_method') THEN
    ALTER TABLE public.tiffin_subscriptions
      ADD CONSTRAINT chk_tiffin_subscriptions_payment_method
      CHECK (payment_method IN ('manual_upi', 'razorpay'));
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_tiffin_subscriptions_razorpay_order_id
  ON public.tiffin_subscriptions (razorpay_order_id)
  WHERE razorpay_order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_tiffin_subscriptions_razorpay_payment_id
  ON public.tiffin_subscriptions (razorpay_payment_id)
  WHERE razorpay_payment_id IS NOT NULL;

-- =============================================================================
-- 3. Harden public.webhook_events (Idempotency, Dead-Letter Status & Strict RLS)
-- =============================================================================

ALTER TABLE public.webhook_events
  ADD COLUMN IF NOT EXISTS external_event_id TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'received',
  ADD COLUMN IF NOT EXISTS error_message TEXT,
  ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

UPDATE public.webhook_events
SET external_event_id = event_id
WHERE external_event_id IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_webhook_events_status') THEN
    ALTER TABLE public.webhook_events
      ADD CONSTRAINT chk_webhook_events_status
      CHECK (status IN ('received', 'processed', 'ignored', 'failed'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_webhook_events_attempt_pos') THEN
    ALTER TABLE public.webhook_events
      ADD CONSTRAINT chk_webhook_events_attempt_pos
      CHECK (attempt_count >= 1);
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_webhook_events_provider_external_id
  ON public.webhook_events (provider, external_event_id)
  WHERE external_event_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_webhook_events_status_created
  ON public.webhook_events (status, created_at DESC);

DROP TRIGGER IF EXISTS trg_webhook_events_updated_at ON public.webhook_events;
CREATE TRIGGER trg_webhook_events_updated_at
  BEFORE UPDATE ON public.webhook_events
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS webhook_events_select_admin ON public.webhook_events;
CREATE POLICY webhook_events_select_admin ON public.webhook_events
  FOR SELECT
  USING (public.is_admin_aal2());

DROP POLICY IF EXISTS webhook_events_update_admin ON public.webhook_events;
CREATE POLICY webhook_events_update_admin ON public.webhook_events
  FOR UPDATE
  USING (public.is_admin_aal2())
  WITH CHECK (public.is_admin_aal2());

REVOKE ALL ON public.webhook_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.webhook_events TO authenticated;
GRANT ALL ON public.webhook_events TO service_role;

-- =============================================================================
-- 4. Phase 31-D2 Readiness: Refunds, Ledger Entries & Kitchen Payouts
-- =============================================================================

ALTER TABLE public.refunds
  ADD COLUMN IF NOT EXISTS subscription_id UUID REFERENCES public.tiffin_subscriptions(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS provider_refund_id TEXT,
  ADD COLUMN IF NOT EXISTS provider_refund_status TEXT,
  ADD COLUMN IF NOT EXISTS failure_reason TEXT;

ALTER TABLE public.refunds
  ALTER COLUMN order_id DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_refunds_exactly_one_target') THEN
    ALTER TABLE public.refunds
      ADD CONSTRAINT chk_refunds_exactly_one_target
      CHECK ((order_id IS NOT NULL) <> (subscription_id IS NOT NULL));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_refunds_provider_refund_status') THEN
    ALTER TABLE public.refunds
      ADD CONSTRAINT chk_refunds_provider_refund_status
      CHECK (
        provider_refund_status IS NULL
        OR provider_refund_status IN ('pending', 'processed', 'failed')
      );
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_refunds_provider_refund_id
  ON public.refunds (provider_refund_id)
  WHERE provider_refund_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_refunds_subscription_id
  ON public.refunds (subscription_id)
  WHERE subscription_id IS NOT NULL;

DROP POLICY IF EXISTS refunds_select_customer_or_admin ON public.refunds;
CREATE POLICY refunds_select_customer_or_admin ON public.refunds
  FOR SELECT
  USING (
    (
      public.is_active_user()
      AND (
        (
          order_id IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.orders o
            WHERE o.id = order_id AND o.customer_id = auth.uid()
          )
        )
        OR (
          subscription_id IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.tiffin_subscriptions ts
            WHERE ts.id = subscription_id AND ts.customer_id = auth.uid()
          )
        )
      )
    )
    OR public.is_admin_aal2()
  );

CREATE OR REPLACE FUNCTION public.enforce_refund_guards()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payment_order_id UUID;
  v_payment_sub_id UUID;
  v_payment_status public.manual_upi_status;
  v_payment_amount BIGINT;
  v_other_reserved BIGINT;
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
    SELECT COALESCE(SUM(r.amount_paise), 0)
    INTO v_other_reserved
    FROM public.refunds r
    WHERE r.id <> NEW.id
      AND r.payment_id = NEW.payment_id
      AND r.status <> 'rejected'::public.manual_refund_status;

    IF v_other_reserved + NEW.amount_paise > v_payment_amount THEN
      RAISE EXCEPTION 'Cumulative refund amount (% + %) exceeds verified payment amount (%)',
        v_other_reserved, NEW.amount_paise, v_payment_amount
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

ALTER TABLE public.ledger_entries
  ADD COLUMN IF NOT EXISTS subscription_id UUID REFERENCES public.tiffin_subscriptions(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_ledger_entries_subscription
  ON public.ledger_entries (subscription_id)
  WHERE subscription_id IS NOT NULL;

ALTER TABLE public.kitchen_payouts
  ADD COLUMN IF NOT EXISTS notes TEXT CHECK (notes IS NULL OR char_length(btrim(notes)) <= 500);

CREATE TABLE IF NOT EXISTS public.kitchen_payout_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payout_id UUID NOT NULL REFERENCES public.kitchen_payouts(id) ON DELETE RESTRICT,
  subscription_id UUID NOT NULL UNIQUE REFERENCES public.tiffin_subscriptions(id) ON DELETE RESTRICT,
  kitchen_net_paise BIGINT NOT NULL CHECK (kitchen_net_paise >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kitchen_payout_subscriptions_payout
  ON public.kitchen_payout_subscriptions (payout_id);

ALTER TABLE public.kitchen_payout_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS kitchen_payout_subscriptions_select_chef_or_admin ON public.kitchen_payout_subscriptions;
CREATE POLICY kitchen_payout_subscriptions_select_chef_or_admin ON public.kitchen_payout_subscriptions
  FOR SELECT
  USING (
    (
      public.has_active_role('chef'::public.user_role)
      AND EXISTS (
        SELECT 1
        FROM public.kitchen_payouts kp
        JOIN public.kitchens k ON k.id = kp.kitchen_id
        WHERE kp.id = payout_id AND k.owner_profile_id = auth.uid()
      )
    )
    OR public.is_admin_aal2()
  );

REVOKE ALL ON public.kitchen_payout_subscriptions FROM PUBLIC, anon;
GRANT SELECT ON public.kitchen_payout_subscriptions TO authenticated;
GRANT ALL ON public.kitchen_payout_subscriptions TO service_role;

-- =============================================================================
-- 5. Runtime Configuration Defaults for Stage-2 Gateway & Circuit Breaker
-- =============================================================================

INSERT INTO public.runtime_configs (key, value, is_public)
VALUES
  ('payments.razorpayEnabled', 'true'::jsonb, true),
  ('payments.manualUpiFallbackEnabled', 'true'::jsonb, true)
ON CONFLICT (key) DO NOTHING;

-- =============================================================================
-- 6. Unified Manual Subscription Verification (Payment + Balanced Ledger Parity)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.verify_subscription_payment(
  p_subscription_id UUID,
  p_approve BOOLEAN,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID := auth.uid();
  v_sub public.tiffin_subscriptions%ROWTYPE;
  v_commission_bps INTEGER := 0;
  v_platform_fee BIGINT := 0;
  v_kitchen_net BIGINT := 0;
  v_payment_id UUID;
  v_journal_id UUID := gen_random_uuid();
  v_note TEXT := NULLIF(btrim(COALESCE(p_note, '')), '');
  v_next_status TEXT;
BEGIN
  IF v_admin IS NULL OR NOT public.is_admin_aal2() THEN
    RAISE EXCEPTION 'Admin AAL2 MFA required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_sub
  FROM public.tiffin_subscriptions
  WHERE id = p_subscription_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subscription not found' USING ERRCODE = 'check_violation';
  END IF;

  IF v_sub.status <> 'payment_submitted' THEN
    RAISE EXCEPTION 'Subscription is not awaiting admin verification' USING ERRCODE = 'check_violation';
  END IF;

  IF p_approve THEN
    v_next_status := 'active';

    UPDATE public.tiffin_subscriptions
    SET status = 'active',
        verified_by = v_admin,
        verified_at = now(),
        admin_note = v_note
    WHERE id = v_sub.id;

    SELECT id INTO v_payment_id
    FROM public.payments
    WHERE subscription_id = v_sub.id
      AND status IN ('initiated', 'submitted', 'under_review', 'verified')
    LIMIT 1
    FOR UPDATE;

    IF v_payment_id IS NULL THEN
      INSERT INTO public.payments (
        order_id,
        subscription_id,
        method_type,
        payment_method,
        status,
        amount_paise,
        submitted_utr,
        utr_submitted_at,
        verified_by,
        verified_at,
        verification_note
      ) VALUES (
        NULL,
        v_sub.id,
        'manual_upi'::public.payment_method_type,
        'manual_upi',
        'verified'::public.manual_upi_status,
        v_sub.total_paise,
        v_sub.upi_utr,
        v_sub.payment_submitted_at,
        v_admin,
        now(),
        COALESCE(v_note, 'Manual UPI subscription payment verified')
      )
      RETURNING id INTO v_payment_id;
    ELSE
      UPDATE public.payments
      SET method_type = 'manual_upi'::public.payment_method_type,
          payment_method = 'manual_upi',
          status = 'verified'::public.manual_upi_status,
          submitted_utr = COALESCE(submitted_utr, v_sub.upi_utr),
          utr_submitted_at = COALESCE(utr_submitted_at, v_sub.payment_submitted_at),
          verified_by = v_admin,
          verified_at = now(),
          verification_note = COALESCE(v_note, verification_note, 'Manual UPI subscription payment verified')
      WHERE id = v_payment_id;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.ledger_journals
      WHERE idempotency_key = format('ledger:sub_verify:%s', v_sub.id)
    ) THEN
      SELECT commission_bps INTO v_commission_bps
      FROM public.kitchens
      WHERE id = v_sub.kitchen_id;

      v_commission_bps := COALESCE(v_commission_bps, 0);
      v_platform_fee := ROUND((v_sub.total_paise::NUMERIC * v_commission_bps::BIGINT) / 10000.0)::BIGINT;
      v_kitchen_net := v_sub.total_paise::BIGINT - v_platform_fee;

      INSERT INTO public.ledger_journals (
        id, reference_type, reference_id, idempotency_key, description, created_by
      ) VALUES (
        v_journal_id,
        'subscription_payment_verified',
        v_sub.id,
        format('ledger:sub_verify:%s', v_sub.id),
        format('Manual UPI verified for subscription %s', v_sub.subscription_number),
        v_admin
      );

      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id
      ) VALUES (
        v_journal_id,
        'PLATFORM_BANK'::public.ledger_account_code,
        'debit',
        v_sub.total_paise,
        NULL,
        NULL,
        v_sub.id
      );

      IF v_kitchen_net > 0 THEN
        INSERT INTO public.ledger_entries (
          journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id
        ) VALUES (
          v_journal_id,
          'KITCHEN_PAYABLE'::public.ledger_account_code,
          'credit',
          v_kitchen_net,
          v_sub.kitchen_id,
          NULL,
          v_sub.id
        );
      END IF;

      IF v_platform_fee > 0 THEN
        INSERT INTO public.ledger_entries (
          journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id
        ) VALUES (
          v_journal_id,
          'PLATFORM_COMMISSION_REVENUE'::public.ledger_account_code,
          'credit',
          v_platform_fee,
          v_sub.kitchen_id,
          NULL,
          v_sub.id
        );
      END IF;
    END IF;
  ELSE
    IF v_note IS NULL OR char_length(v_note) < 3 THEN
      RAISE EXCEPTION 'Rejection reason must be at least 3 characters' USING ERRCODE = 'check_violation';
    END IF;

    v_next_status := 'awaiting_payment';
    UPDATE public.tiffin_subscriptions
    SET status = 'awaiting_payment',
        upi_utr = NULL,
        payment_submitted_at = NULL,
        verified_by = v_admin,
        verified_at = now(),
        admin_note = v_note
    WHERE id = v_sub.id;

    UPDATE public.payments
    SET status = 'rejected'::public.manual_upi_status,
        verified_by = v_admin,
        verified_at = now(),
        verification_note = v_note
    WHERE subscription_id = v_sub.id
      AND status IN ('initiated', 'submitted', 'under_review');
  END IF;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (
    v_admin,
    'admin',
    CASE WHEN p_approve THEN 'subscription.payment_verified' ELSE 'subscription.payment_rejected' END,
    'tiffin_subscriptions',
    v_sub.id::text,
    jsonb_build_object('approve', p_approve, 'note', v_note, 'payment_id', v_payment_id)
  );

  RETURN jsonb_build_object(
    'subscription_id', v_sub.id,
    'subscription_number', v_sub.subscription_number,
    'status', v_next_status
  );
END;
$$;

-- =============================================================================
-- 7. Atomic Idempotent RPC: apply_razorpay_payment_verified
-- =============================================================================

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
SET search_path = public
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
    RAISE EXCEPTION 'Razorpay order and payment identifiers are required'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_currency <> 'INR' THEN
    RAISE EXCEPTION 'Invalid payment currency %, expected INR', v_currency
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Verified Razorpay amount must be positive paise'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE razorpay_order_id = v_rzp_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found for Razorpay order %', v_rzp_order_id
      USING ERRCODE = 'check_violation';
  END IF;

  -- Idempotency: duplicate verify + payment.captured + order.paid races exit cleanly.
  IF v_payment.status = 'verified'::public.manual_upi_status THEN
    IF v_payment.razorpay_payment_id IS NULL OR v_payment.razorpay_payment_id = v_rzp_payment_id THEN
      RETURN jsonb_build_object(
        'applied', false,
        'alreadyProcessed', true,
        'paymentId', v_payment.id,
        'targetType', CASE WHEN v_payment.order_id IS NOT NULL THEN 'order' ELSE 'subscription' END,
        'targetId', COALESCE(v_payment.order_id, v_payment.subscription_id)
      );
    END IF;

    RAISE EXCEPTION 'Razorpay order % is already captured with payment %', v_rzp_order_id, v_payment.razorpay_payment_id
      USING ERRCODE = 'unique_violation';
  END IF;

  IF p_amount_paise::BIGINT <> v_payment.amount_paise THEN
    RAISE EXCEPTION 'amount_mismatch: expected % paise, got % paise',
      v_payment.amount_paise, p_amount_paise
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_gateway_cost > v_payment.amount_paise THEN
    RAISE EXCEPTION 'Gateway fee (%) exceeds payment amount (%)', v_gateway_cost, v_payment.amount_paise
      USING ERRCODE = 'check_violation';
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
    SELECT * INTO v_order
    FROM public.orders
    WHERE id = v_payment.order_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Order % not found for payment %', v_payment.order_id, v_payment.id
        USING ERRCODE = 'check_violation';
    END IF;

    IF v_order.status <> 'awaiting_payment'::public.order_status THEN
      RAISE EXCEPTION 'order_not_awaiting_payment: order % is currently %', v_order.id, v_order.status
        USING ERRCODE = 'check_violation';
    END IF;

    IF v_order.grand_total_paise <> v_payment.amount_paise THEN
      RAISE EXCEPTION 'amount_mismatch: order grand_total_paise (%) <> payment (%)',
        v_order.grand_total_paise, v_payment.amount_paise
        USING ERRCODE = 'check_violation';
    END IF;

    PERFORM set_config('app.actor_role', 'system', true);
    PERFORM set_config('app.actor_id', '', true);
    PERFORM set_config('app.transition_reason', format('Razorpay payment %s verified', v_rzp_payment_id), true);

    UPDATE public.orders
    SET status = 'placed'::public.order_status
    WHERE id = v_order.id
    RETURNING * INTO v_order;

    PERFORM set_config('app.inventory_rpc', 'true', true);

    FOR v_locked_msi IN
      SELECT
        msi.id,
        msi.reserved_portions,
        msi.sold_portions,
        oi.quantity
      FROM (
        SELECT menu_schedule_item_id, SUM(quantity)::INTEGER AS quantity
        FROM public.order_items
        WHERE order_id = v_order.id
        GROUP BY menu_schedule_item_id
      ) oi
      JOIN public.menu_schedule_items msi ON msi.id = oi.menu_schedule_item_id
      ORDER BY msi.id ASC
      FOR UPDATE OF msi
    LOOP
      IF v_locked_msi.reserved_portions < v_locked_msi.quantity THEN
        RAISE EXCEPTION 'Inventory reservation mismatch during Razorpay commit for %', v_locked_msi.id
          USING ERRCODE = 'check_violation';
      END IF;

      UPDATE public.menu_schedule_items
      SET reserved_portions = reserved_portions - v_locked_msi.quantity,
          sold_portions = sold_portions + v_locked_msi.quantity
      WHERE id = v_locked_msi.id;

      INSERT INTO public.inventory_movements (
        menu_schedule_item_id, order_id, movement_type, quantity_delta, reference_key
      ) VALUES (
        v_locked_msi.id,
        v_order.id,
        'commit',
        v_locked_msi.quantity,
        format('commit:%s:%s', v_order.id, v_locked_msi.id)
      );
    END LOOP;

    v_tax_total := v_order.food_tax_paise + v_order.delivery_tax_paise;
    v_kitchen_credit := v_order.kitchen_net_paise + v_order.packaging_fee_paise;

    INSERT INTO public.ledger_journals (
      id, reference_type, reference_id, idempotency_key, description, created_by
    ) VALUES (
      v_journal_id,
      'razorpay_payment_captured',
      v_payment.id,
      format('ledger:razorpay:%s', v_payment.id),
      format('Razorpay capture %s for order %s', v_rzp_payment_id, v_order.order_number),
      NULL
    );

    IF v_clearing_debit > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id
      ) VALUES (
        v_journal_id, 'PG_CLEARING'::public.ledger_account_code, 'debit', v_clearing_debit, NULL, v_order.id, NULL
      );
    END IF;

    IF v_gateway_cost > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id
      ) VALUES (
        v_journal_id, 'GATEWAY_FEE_EXPENSE'::public.ledger_account_code, 'debit', v_gateway_cost, v_order.kitchen_id, v_order.id, NULL
      );
    END IF;

    IF v_order.discount_paise > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id
      ) VALUES (
        v_journal_id, 'PLATFORM_ABSORPTION_EXPENSE'::public.ledger_account_code, 'debit', v_order.discount_paise, v_order.kitchen_id, v_order.id, NULL
      );
    END IF;

    IF v_kitchen_credit > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id
      ) VALUES (
        v_journal_id, 'KITCHEN_PAYABLE'::public.ledger_account_code, 'credit', v_kitchen_credit, v_order.kitchen_id, v_order.id, NULL
      );
    END IF;

    IF v_order.platform_fee_paise > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id
      ) VALUES (
        v_journal_id, 'PLATFORM_COMMISSION_REVENUE'::public.ledger_account_code, 'credit', v_order.platform_fee_paise, v_order.kitchen_id, v_order.id, NULL
      );
    END IF;

    IF v_order.delivery_fee_paise > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id
      ) VALUES (
        v_journal_id, 'DELIVERY_FEE_REVENUE'::public.ledger_account_code, 'credit', v_order.delivery_fee_paise, NULL, v_order.id, NULL
      );
    END IF;

    IF v_tax_total > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id
      ) VALUES (
        v_journal_id, 'TAX_PAYABLE'::public.ledger_account_code, 'credit', v_tax_total, v_order.kitchen_id, v_order.id, NULL
      );
    END IF;

    INSERT INTO public.audit_logs (
      actor_id, actor_role, action, entity_type, entity_id, metadata
    ) VALUES (
      NULL,
      'system',
      'payment.razorpay.captured',
      'payments',
      v_payment.id::TEXT,
      jsonb_build_object(
        'target_type', 'order',
        'order_id', v_order.id,
        'order_number', v_order.order_number,
        'invoice_number', v_order.invoice_number,
        'razorpay_order_id', v_rzp_order_id,
        'razorpay_payment_id', v_rzp_payment_id,
        'event_id', NULLIF(btrim(COALESCE(p_event_id, '')), ''),
        'amount_paise', v_payment.amount_paise,
        'gateway_fee_paise', v_fee_paise,
        'gateway_tax_paise', v_tax_paise,
        'journal_id', v_journal_id
      )
    );

    PERFORM set_config('app.actor_role', '', true);
    PERFORM set_config('app.actor_id', '', true);
    PERFORM set_config('app.transition_reason', '', true);
    PERFORM set_config('app.inventory_rpc', '', true);

    RETURN jsonb_build_object(
      'applied', true,
      'alreadyProcessed', false,
      'paymentId', v_payment.id,
      'targetType', 'order',
      'targetId', v_order.id,
      'orderNumber', v_order.order_number,
      'invoiceNumber', v_order.invoice_number,
      'kitchenId', v_order.kitchen_id,
      'customerId', v_order.customer_id,
      'journalId', v_journal_id
    );
  ELSE
    SELECT * INTO v_sub
    FROM public.tiffin_subscriptions
    WHERE id = v_payment.subscription_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Subscription % not found for payment %', v_payment.subscription_id, v_payment.id
        USING ERRCODE = 'check_violation';
    END IF;

    IF v_sub.status NOT IN ('awaiting_payment', 'payment_submitted') THEN
      RAISE EXCEPTION 'subscription_not_awaiting_payment: subscription % is currently %', v_sub.id, v_sub.status
        USING ERRCODE = 'check_violation';
    END IF;

    IF v_sub.total_paise::BIGINT <> v_payment.amount_paise THEN
      RAISE EXCEPTION 'amount_mismatch: subscription total_paise (%) <> payment (%)',
        v_sub.total_paise, v_payment.amount_paise
        USING ERRCODE = 'check_violation';
    END IF;

    UPDATE public.tiffin_subscriptions
    SET status = 'active',
        payment_method = 'razorpay',
        razorpay_order_id = v_rzp_order_id,
        razorpay_payment_id = v_rzp_payment_id,
        verified_at = COALESCE(verified_at, now()),
        admin_note = COALESCE(admin_note, 'Activated automatically via Razorpay payment')
    WHERE id = v_sub.id
    RETURNING * INTO v_sub;

    SELECT COUNT(*)::INTEGER INTO v_meal_day_count
    FROM public.subscription_meal_days
    WHERE subscription_id = v_sub.id;

    IF v_meal_day_count = 0 THEN
      SELECT tp.meal_slot, tp.meal_credits, tp.cutoff_time_ist, tp.service_days
      INTO v_plan
      FROM public.tiffin_plans tp
      WHERE tp.id = v_sub.plan_id;

      v_dt := v_sub.start_date;
      FOR v_i IN 1..v_sub.total_credits LOOP
        IF COALESCE(v_plan.service_days, 'everyday') = 'weekdays_6d' THEN
          WHILE EXTRACT(ISODOW FROM v_dt) = 7 LOOP
            v_dt := v_dt + 1;
          END LOOP;
        END IF;

        INSERT INTO public.subscription_meal_days (
          subscription_id, service_date, meal_slot, status, cutoff_at
        ) VALUES (
          v_sub.id,
          v_dt,
          COALESCE(v_plan.meal_slot, 'lunch'),
          'scheduled',
          public.compute_tiffin_meal_cutoff(
            v_dt,
            COALESCE(v_plan.meal_slot, 'lunch'),
            COALESCE(v_plan.cutoff_time_ist, '09:00:00'::time)
          )
        )
        ON CONFLICT (subscription_id, service_date, meal_slot) DO NOTHING;

        v_dt := v_dt + 1;
      END LOOP;
    END IF;

    SELECT commission_bps INTO v_commission_bps
    FROM public.kitchens
    WHERE id = v_sub.kitchen_id;

    v_commission_bps := COALESCE(v_commission_bps, 0);
    v_sub_platform_fee := ROUND((v_sub.total_paise::NUMERIC * v_commission_bps::BIGINT) / 10000.0)::BIGINT;
    v_sub_kitchen_net := v_sub.total_paise::BIGINT - v_sub_platform_fee;

    INSERT INTO public.ledger_journals (
      id, reference_type, reference_id, idempotency_key, description, created_by
    ) VALUES (
      v_journal_id,
      'razorpay_payment_captured',
      v_payment.id,
      format('ledger:razorpay:%s', v_payment.id),
      format('Razorpay capture %s for subscription %s', v_rzp_payment_id, v_sub.subscription_number),
      NULL
    );

    IF v_clearing_debit > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id
      ) VALUES (
        v_journal_id, 'PG_CLEARING'::public.ledger_account_code, 'debit', v_clearing_debit, NULL, NULL, v_sub.id
      );
    END IF;

    IF v_gateway_cost > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id
      ) VALUES (
        v_journal_id, 'GATEWAY_FEE_EXPENSE'::public.ledger_account_code, 'debit', v_gateway_cost, v_sub.kitchen_id, NULL, v_sub.id
      );
    END IF;

    IF v_sub_kitchen_net > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id
      ) VALUES (
        v_journal_id, 'KITCHEN_PAYABLE'::public.ledger_account_code, 'credit', v_sub_kitchen_net, v_sub.kitchen_id, NULL, v_sub.id
      );
    END IF;

    IF v_sub_platform_fee > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id, subscription_id
      ) VALUES (
        v_journal_id, 'PLATFORM_COMMISSION_REVENUE'::public.ledger_account_code, 'credit', v_sub_platform_fee, v_sub.kitchen_id, NULL, v_sub.id
      );
    END IF;

    INSERT INTO public.audit_logs (
      actor_id, actor_role, action, entity_type, entity_id, metadata
    ) VALUES (
      NULL,
      'system',
      'payment.razorpay.captured',
      'payments',
      v_payment.id::TEXT,
      jsonb_build_object(
        'target_type', 'subscription',
        'subscription_id', v_sub.id,
        'subscription_number', v_sub.subscription_number,
        'razorpay_order_id', v_rzp_order_id,
        'razorpay_payment_id', v_rzp_payment_id,
        'event_id', NULLIF(btrim(COALESCE(p_event_id, '')), ''),
        'amount_paise', v_payment.amount_paise,
        'gateway_fee_paise', v_fee_paise,
        'gateway_tax_paise', v_tax_paise,
        'journal_id', v_journal_id
      )
    );

    RETURN jsonb_build_object(
      'applied', true,
      'alreadyProcessed', false,
      'paymentId', v_payment.id,
      'targetType', 'subscription',
      'targetId', v_sub.id,
      'subscriptionNumber', v_sub.subscription_number,
      'kitchenId', v_sub.kitchen_id,
      'customerId', v_sub.customer_id,
      'journalId', v_journal_id
    );
  END IF;
END;
$$;

-- =============================================================================
-- 8. Atomic Idempotent RPC: apply_razorpay_refund_processed
-- =============================================================================

CREATE OR REPLACE FUNCTION public.apply_razorpay_refund_processed(
  p_razorpay_payment_id TEXT,
  p_razorpay_refund_id TEXT,
  p_amount_paise INTEGER,
  p_status TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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

  SELECT * INTO v_refund
  FROM public.refunds
  WHERE payment_id = v_payment.id
    AND (
      provider_refund_id = v_rzp_ref_id
      OR (status = 'approved'::public.manual_refund_status AND amount_paise = p_amount_paise::BIGINT)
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
        (
          v_journal_id,
          'CUSTOMER_REFUND_PAYABLE'::public.ledger_account_code,
          'debit',
          v_refund.amount_paise,
          NULL,
          v_refund.order_id,
          v_refund.subscription_id
        ),
        (
          v_journal_id,
          'PG_CLEARING'::public.ledger_account_code,
          'credit',
          v_refund.amount_paise,
          NULL,
          v_refund.order_id,
          v_refund.subscription_id
        );
    END IF;

    INSERT INTO public.audit_logs (
      actor_id, actor_role, action, entity_type, entity_id, metadata
    ) VALUES (
      NULL,
      'system',
      'payment.razorpay.refund_processed',
      'refunds',
      v_refund.id::TEXT,
      jsonb_build_object(
        'razorpay_payment_id', v_rzp_pay_id,
        'razorpay_refund_id', v_rzp_ref_id,
        'amount_paise', v_refund.amount_paise,
        'journal_id', v_journal_id
      )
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
      NULL,
      'system',
      'payment.razorpay.refund_failed',
      'refunds',
      v_refund.id::TEXT,
      jsonb_build_object(
        'razorpay_payment_id', v_rzp_pay_id,
        'razorpay_refund_id', v_rzp_ref_id,
        'amount_paise', v_refund.amount_paise
      )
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

REVOKE ALL ON FUNCTION public.apply_razorpay_payment_verified(TEXT, TEXT, INTEGER, TEXT, INTEGER, INTEGER, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_razorpay_payment_verified(TEXT, TEXT, INTEGER, TEXT, INTEGER, INTEGER, TEXT)
  TO service_role;

REVOKE ALL ON FUNCTION public.apply_razorpay_refund_processed(TEXT, TEXT, INTEGER, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_razorpay_refund_processed(TEXT, TEXT, INTEGER, TEXT)
  TO service_role;
