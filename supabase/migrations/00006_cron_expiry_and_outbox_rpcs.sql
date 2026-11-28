-- 00006_cron_expiry_and_outbox_rpcs.sql
-- Implements service-role-only cron RPCs for automated unpaid-order expiry (with atomic
-- inventory release) and concurrency-safe notification outbox claiming with 'retry' support.

-- =============================================================================
-- 1. Align notification_outbox status constraint & dispatch index with 'retry'
-- =============================================================================

DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  SELECT c.conname INTO v_constraint_name
  FROM pg_constraint c
  WHERE c.conrelid = 'public.notification_outbox'::regclass
    AND c.contype = 'c'
    AND pg_get_constraintdef(c.oid) ~* '\mstatus\M'
    AND pg_get_constraintdef(c.oid) ~* 'dead_letter';

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.notification_outbox DROP CONSTRAINT %I', v_constraint_name);
  END IF;
END;
$$;

ALTER TABLE public.notification_outbox
  DROP CONSTRAINT IF EXISTS chk_notification_outbox_status;

ALTER TABLE public.notification_outbox
  ADD CONSTRAINT chk_notification_outbox_status
  CHECK (status IN ('pending', 'retry', 'processing', 'sent', 'failed', 'dead_letter'));

DROP INDEX IF EXISTS idx_notification_outbox_dispatch;
CREATE INDEX idx_notification_outbox_dispatch
  ON public.notification_outbox (status, next_attempt_at)
  WHERE status IN ('pending', 'retry', 'failed');

-- =============================================================================
-- 2. rpc_expire_unpaid_orders (service_role exclusive)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.rpc_expire_unpaid_orders(
  p_batch_limit INTEGER DEFAULT 50
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit INTEGER;
  v_expiry_minutes INTEGER;
  v_cutoff TIMESTAMPTZ;
  v_order public.orders%ROWTYPE;
  v_locked_msi RECORD;
  v_committed_exists BOOLEAN;
  v_expired_ids UUID[] := ARRAY[]::UUID[];
BEGIN
  v_limit := LEAST(GREATEST(COALESCE(p_batch_limit, 50), 1), 500);
  v_expiry_minutes := GREATEST(1, public._get_runtime_config_int('paymentUpiExpiryMinutes', 20))::INTEGER;
  v_cutoff := now() - make_interval(mins => v_expiry_minutes);

  -- Lock eligible awaiting_payment orders whose payment remains initiated/rejected.
  -- Never expire orders where a customer has submitted a UTR ('submitted', 'under_review', 'verified').
  FOR v_order IN
    SELECT o.*
    FROM public.orders o
    WHERE o.status = 'awaiting_payment'::public.order_status
      AND o.created_at <= v_cutoff
      AND NOT EXISTS (
        SELECT 1
        FROM public.payments p_active
        WHERE p_active.order_id = o.id
          AND p_active.status IN (
            'submitted'::public.manual_upi_status,
            'under_review'::public.manual_upi_status,
            'verified'::public.manual_upi_status
          )
      )
      AND EXISTS (
        SELECT 1
        FROM public.payments p_expirable
        WHERE p_expirable.order_id = o.id
          AND p_expirable.status IN (
            'initiated'::public.manual_upi_status,
            'rejected'::public.manual_upi_status
          )
      )
    ORDER BY o.created_at ASC
    LIMIT v_limit
    FOR UPDATE OF o SKIP LOCKED
  LOOP
    PERFORM set_config('app.actor_role', 'system', true);
    PERFORM set_config('app.actor_id', '', true);
    PERFORM set_config('app.transition_reason', 'Unpaid UPI payment window expired automatically', true);
    PERFORM set_config('app.inventory_rpc', 'true', true);

    UPDATE public.orders
    SET status = 'expired'::public.order_status
    WHERE id = v_order.id;

    UPDATE public.payments
    SET status = 'expired'::public.manual_upi_status
    WHERE order_id = v_order.id
      AND status IN (
        'initiated'::public.manual_upi_status,
        'rejected'::public.manual_upi_status
      );

    -- Deterministic lock order (ORDER BY msi.id ASC) matches reservation/transition RPCs.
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
      IF NOT EXISTS (
        SELECT 1
        FROM public.inventory_movements im
        WHERE im.order_id = v_order.id
          AND im.menu_schedule_item_id = v_locked_msi.id
          AND im.movement_type = 'release'
      ) THEN
        SELECT EXISTS (
          SELECT 1
          FROM public.inventory_movements im
          WHERE im.order_id = v_order.id
            AND im.menu_schedule_item_id = v_locked_msi.id
            AND im.movement_type = 'commit'
        ) INTO v_committed_exists;

        IF v_committed_exists THEN
          IF v_locked_msi.sold_portions < v_locked_msi.quantity THEN
            RAISE EXCEPTION 'Committed stock underflow while expiring schedule item %', v_locked_msi.id
              USING ERRCODE = 'check_violation';
          END IF;

          UPDATE public.menu_schedule_items
          SET sold_portions = sold_portions - v_locked_msi.quantity
          WHERE id = v_locked_msi.id;
        ELSE
          IF v_locked_msi.reserved_portions < v_locked_msi.quantity THEN
            RAISE EXCEPTION 'Reserved stock underflow while expiring schedule item %', v_locked_msi.id
              USING ERRCODE = 'check_violation';
          END IF;

          UPDATE public.menu_schedule_items
          SET reserved_portions = reserved_portions - v_locked_msi.quantity
          WHERE id = v_locked_msi.id;
        END IF;

        INSERT INTO public.inventory_movements (
          menu_schedule_item_id,
          order_id,
          movement_type,
          quantity_delta,
          reference_key
        ) VALUES (
          v_locked_msi.id,
          v_order.id,
          'release',
          -v_locked_msi.quantity,
          format('release:%s:%s', v_order.id, v_locked_msi.id)
        );
      END IF;
    END LOOP;

    INSERT INTO public.audit_logs (
      actor_id,
      actor_role,
      action,
      entity_type,
      entity_id,
      metadata
    ) VALUES (
      NULL,
      'system',
      'order.auto_expired',
      'orders',
      v_order.id::TEXT,
      jsonb_build_object(
        'order_number', v_order.order_number,
        'expiry_minutes', v_expiry_minutes
      )
    );

    INSERT INTO public.notification_outbox (
      channel,
      recipient,
      template_key,
      payload,
      idempotency_key
    ) VALUES (
      'email',
      v_order.customer_id::TEXT,
      'order_expired',
      jsonb_build_object(
        'order_id', v_order.id,
        'order_number', v_order.order_number,
        'expiry_minutes', v_expiry_minutes
      ),
      format('notify-order-expired:%s', v_order.id)
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    v_expired_ids := array_append(v_expired_ids, v_order.id);
  END LOOP;

  -- Clear transaction-local GUC overrides before returning control to caller session.
  PERFORM set_config('app.actor_role', '', true);
  PERFORM set_config('app.actor_id', '', true);
  PERFORM set_config('app.transition_reason', '', true);
  PERFORM set_config('app.inventory_rpc', '', true);

  RETURN jsonb_build_object(
    'expired_count', COALESCE(array_length(v_expired_ids, 1), 0),
    'expired_order_ids', COALESCE(to_jsonb(v_expired_ids), '[]'::jsonb)
  );
END;
$$;

-- =============================================================================
-- 3. rpc_claim_outbox_notifications (service_role exclusive)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.rpc_claim_outbox_notifications(
  p_batch_limit INTEGER DEFAULT 25
)
RETURNS SETOF public.notification_outbox
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit INTEGER;
BEGIN
  v_limit := LEAST(GREATEST(COALESCE(p_batch_limit, 25), 1), 100);

  RETURN QUERY
  WITH claimed AS (
    SELECT n.id
    FROM public.notification_outbox n
    WHERE n.status IN ('pending', 'retry')
      AND (n.next_attempt_at IS NULL OR n.next_attempt_at <= now())
      AND n.attempts < 5
    ORDER BY n.next_attempt_at ASC NULLS FIRST, n.created_at ASC
    LIMIT v_limit
    FOR UPDATE OF n SKIP LOCKED
  )
  UPDATE public.notification_outbox n
  SET
    status = 'processing',
    attempts = n.attempts + 1,
    updated_at = now()
  FROM claimed
  WHERE n.id = claimed.id
  RETURNING n.*;
END;
$$;

-- =============================================================================
-- 4. Strict Service-Role Execution Permissions
-- =============================================================================

REVOKE ALL ON FUNCTION public.rpc_expire_unpaid_orders(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_expire_unpaid_orders(INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_claim_outbox_notifications(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_claim_outbox_notifications(INTEGER) TO service_role;
