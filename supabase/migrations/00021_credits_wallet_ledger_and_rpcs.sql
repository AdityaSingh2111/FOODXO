-- 00021_credits_wallet_ledger_and_rpcs.sql
-- RBI-compliant non-withdrawable Platform Credits Wallet: wallet_accounts, immutable wallet_transactions,
-- double-entry ledger extensions, checkout credit deduction/auto-reversal, instant refunds, and expiry sweeper.

-- =============================================================================
-- 1. Ledger Enum Extensions & Core Table Extensions (Orders, Payments, Refunds)
-- =============================================================================

ALTER TYPE public.ledger_account_code ADD VALUE IF NOT EXISTS 'CUSTOMER_WALLET_LIABILITY';
ALTER TYPE public.ledger_account_code ADD VALUE IF NOT EXISTS 'WALLET_PROMO_EXPENSE';

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS wallet_applied_paise INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS wallet_refund_applied_paise INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS wallet_promo_applied_paise INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_orders_wallet_applied_nonneg') THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT chk_orders_wallet_applied_nonneg CHECK (wallet_applied_paise >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_orders_wallet_refund_nonneg') THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT chk_orders_wallet_refund_nonneg CHECK (wallet_refund_applied_paise >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_orders_wallet_promo_nonneg') THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT chk_orders_wallet_promo_nonneg CHECK (wallet_promo_applied_paise >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_orders_wallet_split_sum') THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT chk_orders_wallet_split_sum
      CHECK (wallet_applied_paise = wallet_refund_applied_paise + wallet_promo_applied_paise);
  END IF;
END;
$$;

ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS chk_payments_payment_method;
ALTER TABLE public.payments
  ADD CONSTRAINT chk_payments_payment_method
  CHECK (payment_method IN ('manual_upi', 'razorpay', 'wallet_credits'));

ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_amount_paise_check;
ALTER TABLE public.payments
  ADD CONSTRAINT payments_amount_paise_check
  CHECK (amount_paise > 0 OR (payment_method = 'wallet_credits' AND amount_paise >= 0));

ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS chk_payments_verified_requires_admin;
ALTER TABLE public.payments
  ADD CONSTRAINT chk_payments_verified_requires_admin
  CHECK (
    status <> 'verified'
    OR payment_method IN ('razorpay', 'wallet_credits')
    OR verified_by IS NOT NULL
  );

ALTER TABLE public.refunds
  ADD COLUMN IF NOT EXISTS refund_destination TEXT NOT NULL DEFAULT 'original_source';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_refunds_destination') THEN
    ALTER TABLE public.refunds
      ADD CONSTRAINT chk_refunds_destination
      CHECK (refund_destination IN ('original_source', 'wallet_credits'));
  END IF;
END;
$$;

-- =============================================================================
-- 2. Wallet Accounts & Immutable Passbook Ledger Tables + Strict RLS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.wallet_accounts (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  refund_balance_paise INTEGER NOT NULL DEFAULT 0 CHECK (refund_balance_paise >= 0),
  promo_balance_paise INTEGER NOT NULL DEFAULT 0 CHECK (promo_balance_paise >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_wallet_accounts_updated_at ON public.wallet_accounts;
CREATE TRIGGER trg_wallet_accounts_updated_at
  BEFORE UPDATE ON public.wallet_accounts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.wallet_accounts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS wallet_accounts_select_own_or_admin ON public.wallet_accounts;
CREATE POLICY wallet_accounts_select_own_or_admin ON public.wallet_accounts
  FOR SELECT TO authenticated
  USING ((auth.uid() = user_id AND public.is_active_user()) OR public.is_admin_aal2());

REVOKE ALL ON public.wallet_accounts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.wallet_accounts TO authenticated;
GRANT ALL ON public.wallet_accounts TO service_role;

CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  direction TEXT NOT NULL CHECK (direction IN ('credit', 'debit')),
  bucket TEXT NOT NULL CHECK (bucket IN ('refund', 'promo')),
  source_type TEXT NOT NULL CHECK (
    source_type IN (
      'instant_refund',
      'referral_reward',
      'cashback',
      'admin_goodwill',
      'order_redemption',
      'order_reversal',
      'promo_expiry'
    )
  ),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  remaining_paise INTEGER NOT NULL DEFAULT 0 CHECK (remaining_paise >= 0),
  balance_after_paise INTEGER NOT NULL CHECK (balance_after_paise >= 0),
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  subscription_id UUID REFERENCES public.tiffin_subscriptions(id) ON DELETE SET NULL,
  refund_id UUID REFERENCES public.refunds(id) ON DELETE SET NULL,
  description TEXT NOT NULL CHECK (char_length(btrim(description)) BETWEEN 2 AND 240),
  idempotency_key TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wallet_tx_user_created
  ON public.wallet_transactions (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_wallet_tx_promo_expiry
  ON public.wallet_transactions (user_id, expires_at ASC)
  WHERE direction = 'credit' AND bucket = 'promo' AND remaining_paise > 0 AND expires_at IS NOT NULL;

CREATE OR REPLACE FUNCTION public.guard_wallet_transactions_immutable()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'wallet_transactions is append-only; DELETE operations are prohibited'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF current_setting('app.wallet_fifo_rpc', true) IS DISTINCT FROM 'true'
      AND (
        auth.uid() IS NOT NULL
        OR COALESCE(current_setting('request.jwt.claim.role', true), '') IN ('anon', 'authenticated')
      )
    THEN
      RAISE EXCEPTION 'wallet_transactions may only update remaining_paise inside service_role FIFO RPCs'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF NEW.id IS DISTINCT FROM OLD.id
      OR NEW.user_id IS DISTINCT FROM OLD.user_id
      OR NEW.direction IS DISTINCT FROM OLD.direction
      OR NEW.bucket IS DISTINCT FROM OLD.bucket
      OR NEW.source_type IS DISTINCT FROM OLD.source_type
      OR NEW.amount_paise IS DISTINCT FROM OLD.amount_paise
      OR NEW.balance_after_paise IS DISTINCT FROM OLD.balance_after_paise
      OR NEW.order_id IS DISTINCT FROM OLD.order_id
      OR NEW.subscription_id IS DISTINCT FROM OLD.subscription_id
      OR NEW.refund_id IS DISTINCT FROM OLD.refund_id
      OR NEW.description IS DISTINCT FROM OLD.description
      OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
      OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
      OR NEW.created_by IS DISTINCT FROM OLD.created_by
      OR NEW.created_at IS DISTINCT FROM OLD.created_at
    THEN
      RAISE EXCEPTION 'Historical wallet_transactions columns are immutable; only remaining_paise may change'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF NEW.remaining_paise < 0 OR NEW.remaining_paise > OLD.amount_paise THEN
      RAISE EXCEPTION 'remaining_paise (%) must stay within [0..%]', NEW.remaining_paise, OLD.amount_paise
        USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_wallet_transactions_immutable ON public.wallet_transactions;
CREATE TRIGGER trg_wallet_transactions_immutable
  BEFORE UPDATE OR DELETE ON public.wallet_transactions
  FOR EACH ROW EXECUTE FUNCTION public.guard_wallet_transactions_immutable();

ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS wallet_transactions_select_own_or_admin ON public.wallet_transactions;
CREATE POLICY wallet_transactions_select_own_or_admin ON public.wallet_transactions
  FOR SELECT TO authenticated
  USING ((auth.uid() = user_id AND public.is_active_user()) OR public.is_admin_aal2());

REVOKE ALL ON public.wallet_transactions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.wallet_transactions TO authenticated;
GRANT ALL ON public.wallet_transactions TO service_role;

-- =============================================================================
-- 3. Update enforce_refund_guards() to Support Instant Wallet Refund Settlement
-- =============================================================================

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
  v_wallet_applied BIGINT := 0;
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

    IF v_other_reserved + NEW.amount_paise > (v_payment_amount + v_wallet_applied) THEN
      RAISE EXCEPTION 'Cumulative refund amount (% + %) exceeds refundable total (%)',
        v_other_reserved, NEW.amount_paise, (v_payment_amount + v_wallet_applied)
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

-- =============================================================================
-- 4. Atomic Wallet RPCs (service_role Exclusive)
-- =============================================================================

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
SET search_path = public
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
    id,
    user_id,
    direction,
    bucket,
    source_type,
    amount_paise,
    remaining_paise,
    balance_after_paise,
    order_id,
    subscription_id,
    refund_id,
    description,
    idempotency_key,
    expires_at,
    created_by
  ) VALUES (
    v_tx_id,
    p_user_id,
    'credit',
    p_bucket,
    p_source_type,
    p_amount_paise,
    CASE WHEN p_bucket = 'promo' THEN p_amount_paise ELSE 0 END,
    v_balance_after,
    p_order_id,
    p_subscription_id,
    p_refund_id,
    v_desc,
    v_idem,
    CASE WHEN p_bucket = 'promo' THEN v_expires_at ELSE NULL END,
    p_actor_id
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
    p_actor_id,
    v_actor_role,
    format('wallet.credit.%s', p_source_type),
    'wallet_transactions',
    v_tx_id::TEXT,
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

CREATE OR REPLACE FUNCTION public.rpc_apply_wallet_to_order(
  p_order_id UUID,
  p_user_id UUID,
  p_requested_paise INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_acct public.wallet_accounts%ROWTYPE;
  v_expired_unswept INTEGER := 0;
  v_spendable_promo_cap INTEGER := 0;
  v_target_paise INTEGER := 0;
  v_remaining INTEGER := 0;
  v_promo_applied INTEGER := 0;
  v_refund_applied INTEGER := 0;
  v_total_applied INTEGER := 0;
  v_tranche RECORD;
  v_take INTEGER := 0;
  v_running_bal INTEGER := 0;
  v_net_payable BIGINT := 0;
  v_locked_msi RECORD;
  v_journal_id UUID := gen_random_uuid();
  v_tax_total BIGINT := 0;
  v_kitchen_credit BIGINT := 0;
BEGIN
  IF p_order_id IS NULL OR p_user_id IS NULL THEN
    RAISE EXCEPTION 'order_id and user_id are required' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND OR v_order.customer_id <> p_user_id THEN
    RAISE EXCEPTION 'Order % not found for user', p_order_id USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_order.status <> 'awaiting_payment'::public.order_status THEN
    RAISE EXCEPTION 'Wallet credits can only be applied while order is awaiting_payment'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_order.wallet_applied_paise <> 0 THEN
    RAISE EXCEPTION 'Wallet credits are already applied to order %', p_order_id
      USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.wallet_accounts (user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_acct
  FROM public.wallet_accounts
  WHERE user_id = p_user_id
  FOR UPDATE;

  SELECT COALESCE(SUM(wt.remaining_paise), 0)::INTEGER
  INTO v_expired_unswept
  FROM public.wallet_transactions wt
  WHERE wt.user_id = p_user_id
    AND wt.direction = 'credit'
    AND wt.bucket = 'promo'
    AND wt.remaining_paise > 0
    AND wt.expires_at IS NOT NULL
    AND wt.expires_at <= now();

  v_spendable_promo_cap := GREATEST(0, v_acct.promo_balance_paise - v_expired_unswept);
  v_target_paise := LEAST(
    GREATEST(0, COALESCE(p_requested_paise, v_order.grand_total_paise::INTEGER)),
    v_order.grand_total_paise::INTEGER
  );
  v_remaining := v_target_paise;

  IF v_remaining > 0 AND v_spendable_promo_cap > 0 THEN
    PERFORM set_config('app.wallet_fifo_rpc', 'true', true);

    FOR v_tranche IN
      SELECT wt.id, wt.remaining_paise
      FROM public.wallet_transactions wt
      WHERE wt.user_id = p_user_id
        AND wt.direction = 'credit'
        AND wt.bucket = 'promo'
        AND wt.remaining_paise > 0
        AND (wt.expires_at IS NULL OR wt.expires_at > now())
      ORDER BY wt.expires_at ASC NULLS LAST, wt.created_at ASC
      FOR UPDATE OF wt
    LOOP
      EXIT WHEN v_remaining <= 0 OR v_promo_applied >= v_spendable_promo_cap;
      v_take := LEAST(v_remaining, v_spendable_promo_cap - v_promo_applied, v_tranche.remaining_paise);
      IF v_take > 0 THEN
        UPDATE public.wallet_transactions
        SET remaining_paise = remaining_paise - v_take
        WHERE id = v_tranche.id;
        v_promo_applied := v_promo_applied + v_take;
        v_remaining := v_remaining - v_take;
      END IF;
    END LOOP;

    PERFORM set_config('app.wallet_fifo_rpc', '', true);
  END IF;

  IF v_remaining > 0 AND v_acct.refund_balance_paise > 0 THEN
    v_refund_applied := LEAST(v_remaining, v_acct.refund_balance_paise);
    v_remaining := v_remaining - v_refund_applied;
  END IF;

  v_total_applied := v_promo_applied + v_refund_applied;
  IF v_total_applied <= 0 THEN
    RETURN jsonb_build_object(
      'appliedPaise', 0,
      'promoAppliedPaise', 0,
      'refundAppliedPaise', 0,
      'netPayablePaise', v_order.grand_total_paise,
      'orderPlacedImmediately', false,
      'invoiceNumber', v_order.invoice_number,
      'orderNumber', v_order.order_number
    );
  END IF;

  UPDATE public.wallet_accounts
  SET promo_balance_paise = promo_balance_paise - v_promo_applied,
      refund_balance_paise = refund_balance_paise - v_refund_applied
  WHERE user_id = p_user_id;

  v_running_bal := v_acct.promo_balance_paise + v_acct.refund_balance_paise;

  IF v_promo_applied > 0 THEN
    v_running_bal := v_running_bal - v_promo_applied;
    INSERT INTO public.wallet_transactions (
      user_id, direction, bucket, source_type, amount_paise, remaining_paise, balance_after_paise,
      order_id, description, idempotency_key, created_by
    ) VALUES (
      p_user_id, 'debit', 'promo', 'order_redemption', v_promo_applied, 0, v_running_bal,
      v_order.id, format('Applied promo credits to order %s', v_order.order_number),
      format('wallet:order_debit:%s:promo', v_order.id), p_user_id
    );
  END IF;

  IF v_refund_applied > 0 THEN
    v_running_bal := v_running_bal - v_refund_applied;
    INSERT INTO public.wallet_transactions (
      user_id, direction, bucket, source_type, amount_paise, remaining_paise, balance_after_paise,
      order_id, description, idempotency_key, created_by
    ) VALUES (
      p_user_id, 'debit', 'refund', 'order_redemption', v_refund_applied, 0, v_running_bal,
      v_order.id, format('Applied refund credits to order %s', v_order.order_number),
      format('wallet:order_debit:%s:refund', v_order.id), p_user_id
    );
  END IF;

  UPDATE public.orders
  SET wallet_applied_paise = v_total_applied,
      wallet_refund_applied_paise = v_refund_applied,
      wallet_promo_applied_paise = v_promo_applied
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  v_net_payable := v_order.grand_total_paise - v_total_applied;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE order_id = v_order.id
    AND status = 'initiated'::public.manual_upi_status
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pending initiated payment record not found for order %', v_order.id
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_net_payable > 0 THEN
    UPDATE public.payments
    SET amount_paise = v_net_payable
    WHERE id = v_payment.id;

    INSERT INTO public.audit_logs (
      actor_id, actor_role, action, entity_type, entity_id, metadata
    ) VALUES (
      p_user_id,
      'customer',
      'order.wallet_applied',
      'orders',
      v_order.id::TEXT,
      jsonb_build_object(
        'applied_paise', v_total_applied,
        'promo_applied_paise', v_promo_applied,
        'refund_applied_paise', v_refund_applied,
        'net_payable_paise', v_net_payable
      )
    );

    RETURN jsonb_build_object(
      'appliedPaise', v_total_applied,
      'promoAppliedPaise', v_promo_applied,
      'refundAppliedPaise', v_refund_applied,
      'netPayablePaise', v_net_payable,
      'orderPlacedImmediately', false,
      'invoiceNumber', v_order.invoice_number,
      'orderNumber', v_order.order_number
    );
  END IF;

  -- 100% Credit Coverage Path: settle payment, transition order -> placed, commit stock, post ledger.
  UPDATE public.payments
  SET amount_paise = 0,
      method_type = 'gateway'::public.payment_method_type,
      payment_method = 'wallet_credits',
      status = 'verified'::public.manual_upi_status,
      verified_at = now(),
      verification_note = 'Settled 100% using platform wallet credits'
  WHERE id = v_payment.id;

  PERFORM set_config('app.actor_role', 'system', true);
  PERFORM set_config('app.actor_id', p_user_id::TEXT, true);
  PERFORM set_config('app.transition_reason', 'Paid 100% using platform wallet credits', true);

  UPDATE public.orders
  SET status = 'placed'::public.order_status
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  PERFORM set_config('app.inventory_rpc', 'true', true);

  FOR v_locked_msi IN
    SELECT msi.id, msi.reserved_portions, oi.quantity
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
      RAISE EXCEPTION 'Inventory reservation mismatch during wallet commit for %', v_locked_msi.id
        USING ERRCODE = 'check_violation';
    END IF;

    UPDATE public.menu_schedule_items
    SET reserved_portions = reserved_portions - v_locked_msi.quantity,
        sold_portions = sold_portions + v_locked_msi.quantity
    WHERE id = v_locked_msi.id;

    INSERT INTO public.inventory_movements (
      menu_schedule_item_id, order_id, movement_type, quantity_delta, reference_key
    ) VALUES (
      v_locked_msi.id, v_order.id, 'commit', v_locked_msi.quantity,
      format('commit:%s:%s', v_order.id, v_locked_msi.id)
    );
  END LOOP;

  v_tax_total := v_order.food_tax_paise + v_order.delivery_tax_paise;
  v_kitchen_credit := v_order.kitchen_net_paise + v_order.packaging_fee_paise;

  INSERT INTO public.ledger_journals (
    id, reference_type, reference_id, idempotency_key, description, created_by
  ) VALUES (
    v_journal_id,
    'wallet_order_settled',
    v_payment.id,
    format('ledger:wallet_order:%s', v_order.id),
    format('100%% wallet credit settlement for order %s', v_order.order_number),
    p_user_id
  );

  INSERT INTO public.ledger_entries (
    journal_id, account_code, direction, amount_paise, kitchen_id, order_id
  ) VALUES (
    v_journal_id, 'CUSTOMER_WALLET_LIABILITY'::public.ledger_account_code, 'debit',
    v_total_applied, NULL, v_order.id
  );

  IF v_order.discount_paise > 0 THEN
    INSERT INTO public.ledger_entries (
      journal_id, account_code, direction, amount_paise, kitchen_id, order_id
    ) VALUES (
      v_journal_id, 'PLATFORM_ABSORPTION_EXPENSE'::public.ledger_account_code, 'debit',
      v_order.discount_paise, v_order.kitchen_id, v_order.id
    );
  END IF;

  IF v_kitchen_credit > 0 THEN
    INSERT INTO public.ledger_entries (
      journal_id, account_code, direction, amount_paise, kitchen_id, order_id
    ) VALUES (
      v_journal_id, 'KITCHEN_PAYABLE'::public.ledger_account_code, 'credit',
      v_kitchen_credit, v_order.kitchen_id, v_order.id
    );
  END IF;

  IF v_order.platform_fee_paise > 0 THEN
    INSERT INTO public.ledger_entries (
      journal_id, account_code, direction, amount_paise, kitchen_id, order_id
    ) VALUES (
      v_journal_id, 'PLATFORM_COMMISSION_REVENUE'::public.ledger_account_code, 'credit',
      v_order.platform_fee_paise, v_order.kitchen_id, v_order.id
    );
  END IF;

  IF v_order.delivery_fee_paise > 0 THEN
    INSERT INTO public.ledger_entries (
      journal_id, account_code, direction, amount_paise, kitchen_id, order_id
    ) VALUES (
      v_journal_id, 'DELIVERY_FEE_REVENUE'::public.ledger_account_code, 'credit',
      v_order.delivery_fee_paise, NULL, v_order.id
    );
  END IF;

  IF v_tax_total > 0 THEN
    INSERT INTO public.ledger_entries (
      journal_id, account_code, direction, amount_paise, kitchen_id, order_id
    ) VALUES (
      v_journal_id, 'TAX_PAYABLE'::public.ledger_account_code, 'credit',
      v_tax_total, v_order.kitchen_id, v_order.id
    );
  END IF;

  INSERT INTO public.audit_logs (
    actor_id, actor_role, action, entity_type, entity_id, metadata
  ) VALUES (
    p_user_id,
    'customer',
    'order.wallet_settled_full',
    'orders',
    v_order.id::TEXT,
    jsonb_build_object(
      'order_number', v_order.order_number,
      'invoice_number', v_order.invoice_number,
      'applied_paise', v_total_applied,
      'promo_applied_paise', v_promo_applied,
      'refund_applied_paise', v_refund_applied,
      'journal_id', v_journal_id
    )
  );

  PERFORM set_config('app.actor_role', '', true);
  PERFORM set_config('app.actor_id', '', true);
  PERFORM set_config('app.transition_reason', '', true);
  PERFORM set_config('app.inventory_rpc', '', true);

  RETURN jsonb_build_object(
    'appliedPaise', v_total_applied,
    'promoAppliedPaise', v_promo_applied,
    'refundAppliedPaise', v_refund_applied,
    'netPayablePaise', 0,
    'orderPlacedImmediately', true,
    'invoiceNumber', v_order.invoice_number,
    'orderNumber', v_order.order_number,
    'kitchenId', v_order.kitchen_id,
    'customerId', v_order.customer_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_release_order_wallet(p_order_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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
    SELECT GREATEST(
      COALESCE(MAX(wt.expires_at), now() + interval '30 days'),
      now() + interval '30 days'
    )
    INTO v_promo_expires_at
    FROM public.wallet_transactions wt
    WHERE wt.user_id = v_order.customer_id
      AND wt.direction = 'credit'
      AND wt.bucket = 'promo'
      AND wt.created_at <= v_order.created_at;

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

  -- If the wallet tender was already debited against CUSTOMER_WALLET_LIABILITY on placement/capture,
  -- post balanced reversal ledger entries cleanly without overlapping cash refund reversals.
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

CREATE OR REPLACE FUNCTION public.rpc_issue_instant_wallet_refund(
  p_refund_id UUID,
  p_actor_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_refund public.refunds%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_sub public.tiffin_subscriptions%ROWTYPE;
  v_is_valid_admin BOOLEAN := false;
  v_customer_id UUID;
  v_ref_label TEXT;
  v_approval_idem TEXT;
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
  v_commission_bps INTEGER := 0;
  v_credit_res JSONB;
BEGIN
  IF p_refund_id IS NULL OR p_actor_id IS NULL THEN
    RAISE EXCEPTION 'refund_id and actor_id are required' USING ERRCODE = 'check_violation';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.profiles pr ON pr.id = ur.profile_id
    WHERE ur.profile_id = p_actor_id
      AND ur.role = 'admin'::public.user_role
      AND ur.revoked_at IS NULL
      AND pr.is_active = true
  ) INTO v_is_valid_admin;

  IF NOT v_is_valid_admin THEN
    RAISE EXCEPTION 'Only an active administrator may issue instant wallet refunds'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_refund
  FROM public.refunds
  WHERE id = p_refund_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Refund % not found', p_refund_id USING ERRCODE = 'check_violation';
  END IF;

  IF v_refund.status = 'processed'::public.manual_refund_status AND v_refund.refund_destination = 'wallet_credits' THEN
    RETURN jsonb_build_object(
      'refundId', v_refund.id,
      'targetType', CASE WHEN v_refund.order_id IS NOT NULL THEN 'order' ELSE 'subscription' END,
      'targetId', COALESCE(v_refund.order_id, v_refund.subscription_id),
      'amountPaise', v_refund.amount_paise,
      'status', 'processed',
      'refundDestination', 'wallet_credits',
      'alreadyProcessed', true
    );
  END IF;

  IF v_refund.status NOT IN ('requested'::public.manual_refund_status, 'approved'::public.manual_refund_status) THEN
    RAISE EXCEPTION 'Refund % cannot be credited to wallet from status %', v_refund.id, v_refund.status
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE id = v_refund.payment_id
  FOR UPDATE;

  IF NOT FOUND OR v_payment.status <> 'verified'::public.manual_upi_status THEN
    RAISE EXCEPTION 'Verified payment not found for refund %', v_refund.id USING ERRCODE = 'check_violation';
  END IF;

  IF v_refund.order_id IS NOT NULL THEN
    SELECT * INTO v_order FROM public.orders WHERE id = v_refund.order_id FOR UPDATE;
    v_customer_id := v_order.customer_id;
    v_ref_label := v_order.order_number;
  ELSE
    SELECT * INTO v_sub FROM public.tiffin_subscriptions WHERE id = v_refund.subscription_id FOR UPDATE;
    v_customer_id := v_sub.customer_id;
    v_ref_label := v_sub.subscription_number;
  END IF;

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
      VALUES (v_journal_id, 'refund_approved', v_refund.id, v_approval_idem, format('Instant wallet refund approved for %s', v_ref_label), p_actor_id);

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
      VALUES (v_journal_id, 'refund_approved', v_refund.id, v_approval_idem, format('Instant wallet refund approved for %s', v_ref_label), p_actor_id);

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
  END IF;

  v_credit_res := public.rpc_credit_wallet(
    v_customer_id,
    'refund',
    'instant_refund',
    v_refund.amount_paise::INTEGER,
    format('Instant refund credited for %s', v_ref_label),
    format('wallet:instant_refund:%s', v_refund.id),
    v_refund.order_id,
    v_refund.subscription_id,
    v_refund.id,
    NULL,
    p_actor_id
  );

  UPDATE public.refunds
  SET status = 'processed'::public.manual_refund_status,
      refund_destination = 'wallet_credits',
      approved_by = COALESCE(approved_by, p_actor_id),
      approved_at = COALESCE(approved_at, now()),
      processed_by = p_actor_id,
      processed_at = now(),
      external_refund_reference = COALESCE(external_refund_reference, 'WALLET:' || (v_credit_res ->> 'transactionId')),
      failure_reason = NULL,
      admin_notes = COALESCE(admin_notes, 'Settled instantly to customer platform wallet credits')
  WHERE id = v_refund.id
  RETURNING * INTO v_refund;

  INSERT INTO public.audit_logs (
    actor_id, actor_role, action, entity_type, entity_id, metadata
  ) VALUES (
    p_actor_id,
    'admin',
    'admin.refund.instant_wallet',
    'refunds',
    v_refund.id::TEXT,
    jsonb_build_object(
      'target_type', CASE WHEN v_refund.order_id IS NOT NULL THEN 'order' ELSE 'subscription' END,
      'target_id', COALESCE(v_refund.order_id, v_refund.subscription_id),
      'customer_id', v_customer_id,
      'amount_paise', v_refund.amount_paise,
      'wallet_transaction_id', v_credit_res ->> 'transactionId'
    )
  );

  RETURN jsonb_build_object(
    'refundId', v_refund.id,
    'targetType', CASE WHEN v_refund.order_id IS NOT NULL THEN 'order' ELSE 'subscription' END,
    'targetId', COALESCE(v_refund.order_id, v_refund.subscription_id),
    'customerId', v_customer_id,
    'amountPaise', v_refund.amount_paise,
    'status', 'processed',
    'refundDestination', 'wallet_credits',
    'walletTransactionId', v_credit_res ->> 'transactionId',
    'balanceAfterPaise', (v_credit_res ->> 'balanceAfterPaise')::INTEGER,
    'alreadyProcessed', false
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_expire_wallet_promo_credits(p_batch_limit INTEGER DEFAULT 100)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit INTEGER := LEAST(GREATEST(COALESCE(p_batch_limit, 100), 1), 500);
  v_cand RECORD;
  v_acct public.wallet_accounts%ROWTYPE;
  v_tx public.wallet_transactions%ROWTYPE;
  v_expire_paise INTEGER := 0;
  v_next_promo INTEGER := 0;
  v_balance_after INTEGER := 0;
  v_exp_tx_id UUID;
  v_journal_id UUID;
  v_count INTEGER := 0;
  v_total_paise BIGINT := 0;
BEGIN
  PERFORM set_config('app.wallet_fifo_rpc', 'true', true);

  FOR v_cand IN
    SELECT wt.id, wt.user_id
    FROM public.wallet_transactions wt
    WHERE wt.direction = 'credit'
      AND wt.bucket = 'promo'
      AND wt.remaining_paise > 0
      AND wt.expires_at IS NOT NULL
      AND wt.expires_at <= now()
    ORDER BY wt.expires_at ASC
    LIMIT v_limit
  LOOP
    SELECT * INTO v_acct
    FROM public.wallet_accounts
    WHERE user_id = v_cand.user_id
    FOR UPDATE;

    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    SELECT * INTO v_tx
    FROM public.wallet_transactions
    WHERE id = v_cand.id
      AND remaining_paise > 0
      AND expires_at IS NOT NULL
      AND expires_at <= now()
    FOR UPDATE SKIP LOCKED;

    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    v_expire_paise := LEAST(v_tx.remaining_paise, v_acct.promo_balance_paise);

    UPDATE public.wallet_transactions
    SET remaining_paise = 0
    WHERE id = v_tx.id;

    IF v_expire_paise > 0 THEN
      v_next_promo := v_acct.promo_balance_paise - v_expire_paise;
      v_balance_after := v_acct.refund_balance_paise + v_next_promo;

      UPDATE public.wallet_accounts
      SET promo_balance_paise = v_next_promo
      WHERE user_id = v_tx.user_id;

      v_exp_tx_id := gen_random_uuid();
      INSERT INTO public.wallet_transactions (
        id, user_id, direction, bucket, source_type, amount_paise, remaining_paise, balance_after_paise,
        description, idempotency_key
      ) VALUES (
        v_exp_tx_id, v_tx.user_id, 'debit', 'promo', 'promo_expiry', v_expire_paise, 0, v_balance_after,
        'Promotional credits expired', format('wallet:expiry:%s', v_tx.id)
      )
      ON CONFLICT (idempotency_key) DO NOTHING;

      v_journal_id := gen_random_uuid();
      IF NOT EXISTS (
        SELECT 1 FROM public.ledger_journals WHERE idempotency_key = format('ledger:wallet:expiry:%s', v_tx.id)
      ) THEN
        INSERT INTO public.ledger_journals (
          id, reference_type, reference_id, idempotency_key, description
        ) VALUES (
          v_journal_id, 'wallet_promo_expiry', v_exp_tx_id,
          format('ledger:wallet:expiry:%s', v_tx.id),
          format('Expired promotional wallet credits (%s paise)', v_expire_paise)
        );

        INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise)
        VALUES
          (v_journal_id, 'CUSTOMER_WALLET_LIABILITY'::public.ledger_account_code, 'debit', v_expire_paise),
          (v_journal_id, 'WALLET_PROMO_EXPENSE'::public.ledger_account_code, 'credit', v_expire_paise);
      END IF;

      v_count := v_count + 1;
      v_total_paise := v_total_paise + v_expire_paise;
    END IF;
  END LOOP;

  PERFORM set_config('app.wallet_fifo_rpc', '', true);

  RETURN jsonb_build_object(
    'expired_count', v_count,
    'expired_paise', v_total_paise
  );
END;
$$;

-- =============================================================================
-- 5. Update Payment Verification & Order Expiry / SLA Cancel RPCs for Wallet
-- =============================================================================

CREATE OR REPLACE FUNCTION public.rpc_verify_manual_upi_payment(
  p_payment_id UUID,
  p_decision public.manual_upi_status,
  p_note TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID;
  v_note TEXT;
  v_payment public.payments%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_journal_id UUID := gen_random_uuid();
  v_locked_msi RECORD;
  v_tax_total BIGINT;
  v_kitchen_credit BIGINT;
BEGIN
  IF NOT public.is_admin_aal2() THEN
    RAISE EXCEPTION 'Manual UPI verification requires an active admin with aal2 MFA'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_admin_id := auth.uid();

  IF p_decision NOT IN ('verified'::public.manual_upi_status, 'rejected'::public.manual_upi_status) THEN
    RAISE EXCEPTION 'Verification decision must be verified or rejected (got %)', p_decision
      USING ERRCODE = 'check_violation';
  END IF;

  v_note := btrim(COALESCE(p_note, ''));
  IF char_length(v_note) < 3 OR char_length(v_note) > 500 THEN
    RAISE EXCEPTION 'Verification note must be between 3 and 500 characters'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_payment FROM public.payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment % not found', p_payment_id USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_payment.order_id FOR UPDATE;

  IF v_payment.method_type <> 'manual_upi'::public.payment_method_type THEN
    RAISE EXCEPTION 'Manual verification applies only to manual_upi payments' USING ERRCODE = 'check_violation';
  END IF;

  IF v_payment.status NOT IN ('submitted'::public.manual_upi_status, 'under_review'::public.manual_upi_status) THEN
    RAISE EXCEPTION 'Payment % cannot be actioned from status %', p_payment_id, v_payment.status
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_order.status <> 'awaiting_payment'::public.order_status THEN
    RAISE EXCEPTION 'Order % is not awaiting_payment (current status: %)', v_order.id, v_order.status
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_decision = 'verified'::public.manual_upi_status THEN
    UPDATE public.payments
    SET status = 'verified'::public.manual_upi_status,
        verified_by = v_admin_id,
        verified_at = now(),
        verification_note = v_note
    WHERE id = v_payment.id
    RETURNING * INTO v_payment;

    PERFORM set_config('app.actor_role', 'admin', true);
    PERFORM set_config('app.actor_id', v_admin_id::TEXT, true);
    PERFORM set_config('app.transition_reason', v_note, true);

    UPDATE public.orders
    SET status = 'placed'::public.order_status
    WHERE id = v_order.id
    RETURNING * INTO v_order;

    PERFORM set_config('app.inventory_rpc', 'true', true);

    FOR v_locked_msi IN
      SELECT msi.id, msi.reserved_portions, oi.quantity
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
        RAISE EXCEPTION 'Inventory reservation mismatch during commit for schedule item %', v_locked_msi.id
          USING ERRCODE = 'check_violation';
      END IF;

      UPDATE public.menu_schedule_items
      SET reserved_portions = reserved_portions - v_locked_msi.quantity,
          sold_portions = sold_portions + v_locked_msi.quantity
      WHERE id = v_locked_msi.id;

      INSERT INTO public.inventory_movements (
        menu_schedule_item_id, order_id, movement_type, quantity_delta, reference_key
      ) VALUES (
        v_locked_msi.id, v_order.id, 'commit', v_locked_msi.quantity,
        format('commit:%s:%s', v_order.id, v_locked_msi.id)
      );
    END LOOP;

    v_tax_total := v_order.food_tax_paise + v_order.delivery_tax_paise;
    v_kitchen_credit := v_order.kitchen_net_paise + v_order.packaging_fee_paise;

    INSERT INTO public.ledger_journals (
      id, reference_type, reference_id, idempotency_key, description, created_by
    ) VALUES (
      v_journal_id, 'payment_verified', v_payment.id, format('ledger:verify:%s', v_payment.id),
      format('Manual UPI payment verified for order %s', v_order.order_number), v_admin_id
    );

    INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id)
    VALUES (v_journal_id, 'PLATFORM_BANK'::public.ledger_account_code, 'debit', v_payment.amount_paise, NULL, v_order.id);

    IF v_order.wallet_applied_paise > 0 THEN
      INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id)
      VALUES (v_journal_id, 'CUSTOMER_WALLET_LIABILITY'::public.ledger_account_code, 'debit', v_order.wallet_applied_paise, NULL, v_order.id);
    END IF;

    IF v_order.discount_paise > 0 THEN
      INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id)
      VALUES (v_journal_id, 'PLATFORM_ABSORPTION_EXPENSE'::public.ledger_account_code, 'debit', v_order.discount_paise, v_order.kitchen_id, v_order.id);
    END IF;

    IF v_kitchen_credit > 0 THEN
      INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id)
      VALUES (v_journal_id, 'KITCHEN_PAYABLE'::public.ledger_account_code, 'credit', v_kitchen_credit, v_order.kitchen_id, v_order.id);
    END IF;

    IF v_order.platform_fee_paise > 0 THEN
      INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id)
      VALUES (v_journal_id, 'PLATFORM_COMMISSION_REVENUE'::public.ledger_account_code, 'credit', v_order.platform_fee_paise, v_order.kitchen_id, v_order.id);
    END IF;

    IF v_order.delivery_fee_paise > 0 THEN
      INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id)
      VALUES (v_journal_id, 'DELIVERY_FEE_REVENUE'::public.ledger_account_code, 'credit', v_order.delivery_fee_paise, NULL, v_order.id);
    END IF;

    IF v_tax_total > 0 THEN
      INSERT INTO public.ledger_entries (journal_id, account_code, direction, amount_paise, kitchen_id, order_id)
      VALUES (v_journal_id, 'TAX_PAYABLE'::public.ledger_account_code, 'credit', v_tax_total, v_order.kitchen_id, v_order.id);
    END IF;

    INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
    VALUES (
      v_admin_id, 'admin', 'manual_upi.verified', 'payments', v_payment.id::TEXT,
      jsonb_build_object('order_id', v_order.id, 'journal_id', v_journal_id, 'amount_paise', v_payment.amount_paise, 'wallet_applied_paise', v_order.wallet_applied_paise, 'note', v_note)
    );

    INSERT INTO public.notification_outbox (channel, recipient, template_key, payload, idempotency_key)
    VALUES
      ('email', v_order.customer_id::TEXT, 'customer_order_payment_verified', jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number), format('notify-verify-cust:%s', v_payment.id)),
      ('telegram', v_order.kitchen_id::TEXT, 'chef_new_order_placed', jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number), format('notify-verify-chef:%s', v_payment.id))
    ON CONFLICT (idempotency_key) DO NOTHING;

    RETURN jsonb_build_object(
      'payment_id', v_payment.id, 'order_id', v_order.id,
      'payment_status', v_payment.status, 'order_status', v_order.status, 'journal_id', v_journal_id
    );
  ELSE
    UPDATE public.payments
    SET status = 'rejected'::public.manual_upi_status,
        verified_by = v_admin_id, verified_at = now(), verification_note = v_note
    WHERE id = v_payment.id
    RETURNING * INTO v_payment;

    INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
    VALUES (v_admin_id, 'admin', 'manual_upi.rejected', 'payments', v_payment.id::TEXT, jsonb_build_object('order_id', v_order.id, 'note', v_note));

    INSERT INTO public.notification_outbox (channel, recipient, template_key, payload, idempotency_key)
    VALUES ('email', v_order.customer_id::TEXT, 'customer_manual_upi_rejected', jsonb_build_object('order_id', v_order.id, 'note', v_note), format('notify-reject-cust:%s', v_payment.id))
    ON CONFLICT (idempotency_key) DO NOTHING;

    RETURN jsonb_build_object(
      'payment_id', v_payment.id, 'order_id', v_order.id,
      'payment_status', v_payment.status, 'order_status', v_order.status, 'journal_id', NULL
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
    RAISE EXCEPTION 'Razorpay order and payment identifiers are required' USING ERRCODE = 'check_violation';
  END IF;
  IF v_currency <> 'INR' THEN
    RAISE EXCEPTION 'Invalid payment currency %, expected INR', v_currency USING ERRCODE = 'check_violation';
  END IF;
  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Verified Razorpay amount must be positive paise' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_payment FROM public.payments WHERE razorpay_order_id = v_rzp_order_id FOR UPDATE;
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
    SELECT * INTO v_order FROM public.orders WHERE id = v_payment.order_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Order % not found for payment %', v_payment.order_id, v_payment.id USING ERRCODE = 'check_violation';
    END IF;
    IF v_order.status <> 'awaiting_payment'::public.order_status THEN
      RAISE EXCEPTION 'order_not_awaiting_payment: order % is currently %', v_order.id, v_order.status USING ERRCODE = 'check_violation';
    END IF;
    IF (v_order.grand_total_paise - v_order.wallet_applied_paise) <> v_payment.amount_paise THEN
      RAISE EXCEPTION 'amount_mismatch: net payable (%) <> payment (%)',
        (v_order.grand_total_paise - v_order.wallet_applied_paise), v_payment.amount_paise
        USING ERRCODE = 'check_violation';
    END IF;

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
    SELECT * INTO v_sub FROM public.tiffin_subscriptions WHERE id = v_payment.subscription_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Subscription % not found for payment %', v_payment.subscription_id, v_payment.id USING ERRCODE = 'check_violation';
    END IF;
    IF v_sub.status NOT IN ('awaiting_payment', 'payment_submitted') THEN
      RAISE EXCEPTION 'subscription_not_awaiting_payment: subscription % is currently %', v_sub.id, v_sub.status USING ERRCODE = 'check_violation';
    END IF;
    IF v_sub.total_paise::BIGINT <> v_payment.amount_paise THEN
      RAISE EXCEPTION 'amount_mismatch: subscription total_paise (%) <> payment (%)', v_sub.total_paise, v_payment.amount_paise USING ERRCODE = 'check_violation';
    END IF;

    UPDATE public.tiffin_subscriptions
    SET status = 'active', payment_method = 'razorpay', razorpay_order_id = v_rzp_order_id,
        razorpay_payment_id = v_rzp_payment_id, verified_at = COALESCE(verified_at, now()),
        admin_note = COALESCE(admin_note, 'Activated automatically via Razorpay payment')
    WHERE id = v_sub.id RETURNING * INTO v_sub;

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
  v_order public.orders%ROWTYPE;
  v_ids UUID[] := ARRAY[]::UUID[];
BEGIN
  FOR v_order IN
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

    UPDATE public.orders SET status = 'expired'::public.order_status WHERE id = v_order.id;
    UPDATE public.payments SET status = 'expired'::public.manual_upi_status
      WHERE order_id = v_order.id AND status IN ('initiated'::public.manual_upi_status, 'rejected'::public.manual_upi_status);

    PERFORM public._release_order_inventory(v_order.id);
    PERFORM public.rpc_release_order_promo(v_order.id);
    PERFORM public.rpc_release_order_wallet(v_order.id);

    INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
    VALUES (NULL, 'system', 'order.auto_expired', 'orders', v_order.id::TEXT, jsonb_build_object('order_number', v_order.order_number, 'expiry_minutes', v_exp));

    INSERT INTO public.notification_outbox (channel, recipient, template_key, payload, idempotency_key)
    VALUES ('email', v_order.customer_id::TEXT, 'order_expired', jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number, 'expiry_minutes', v_exp), format('notify-order-expired:%s', v_order.id))
    ON CONFLICT (idempotency_key) DO NOTHING;

    v_ids := array_append(v_ids, v_order.id);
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
  PERFORM public.rpc_release_order_wallet(v_order.id);

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (NULL, 'system', 'system.sla.auto_cancelled', 'orders', v_order.id::TEXT, jsonb_build_object('order_number', v_order.order_number, 'kitchen_id', v_order.kitchen_id, 'reason', v_reason));

  RETURN jsonb_build_object('cancelled', true, 'order_id', v_order.id, 'order_number', v_order.order_number, 'customer_id', v_order.customer_id, 'kitchen_id', v_order.kitchen_id);
END;
$$;

-- =============================================================================
-- 6. Strict Least-Privilege Function Grants & Runtime Config Defaults
-- =============================================================================

REVOKE ALL ON FUNCTION public.guard_wallet_transactions_immutable() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_credit_wallet(UUID, TEXT, TEXT, INTEGER, TEXT, TEXT, UUID, UUID, UUID, TIMESTAMPTZ, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_credit_wallet(UUID, TEXT, TEXT, INTEGER, TEXT, TEXT, UUID, UUID, UUID, TIMESTAMPTZ, UUID) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_apply_wallet_to_order(UUID, UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_apply_wallet_to_order(UUID, UUID, INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_release_order_wallet(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_release_order_wallet(UUID) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_issue_instant_wallet_refund(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_issue_instant_wallet_refund(UUID, UUID) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_expire_wallet_promo_credits(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_expire_wallet_promo_credits(INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_verify_manual_upi_payment(UUID, public.manual_upi_status, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_verify_manual_upi_payment(UUID, public.manual_upi_status, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.apply_razorpay_payment_verified(TEXT, TEXT, INTEGER, TEXT, INTEGER, INTEGER, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_razorpay_payment_verified(TEXT, TEXT, INTEGER, TEXT, INTEGER, INTEGER, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_expire_unpaid_orders(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_expire_unpaid_orders(INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_system_cancel_unaccepted_order(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_system_cancel_unaccepted_order(UUID, TEXT) TO service_role;

INSERT INTO public.runtime_configs (key, value, is_public)
VALUES
  ('wallet.enabled', 'true'::jsonb, true),
  ('wallet.promoExpiryDays', '180'::jsonb, true),
  ('wallet.maxGoodwillCreditPaise', '200000'::jsonb, false),
  ('wallet.referralRewardToWallet', 'true'::jsonb, false)
ON CONFLICT (key) DO NOTHING;
