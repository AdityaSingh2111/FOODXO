-- 00023_email_outbox_reliability_and_dedupe.sql
-- Adds provider_message_id observability, 5-minute stale-lock recovery in rpc_claim_outbox_notifications,
-- removes legacy dead-letter chef Telegram inserts, and eliminates duplicate SQL outbox writes.

-- =============================================================================
-- 1. Notification Outbox Observability Column & Stale-Processing Index
-- =============================================================================

ALTER TABLE public.notification_outbox
  ADD COLUMN IF NOT EXISTS provider_message_id TEXT;

CREATE INDEX IF NOT EXISTS idx_notification_outbox_stale_processing
  ON public.notification_outbox (updated_at)
  WHERE status = 'processing';

-- =============================================================================
-- 2. rpc_claim_outbox_notifications with 5-Minute Stale-Lock Recovery
-- =============================================================================

CREATE OR REPLACE FUNCTION public.rpc_claim_outbox_notifications(
  p_batch_limit INTEGER DEFAULT 25
)
RETURNS SETOF public.notification_outbox
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_limit INTEGER;
BEGIN
  v_limit := LEAST(GREATEST(COALESCE(p_batch_limit, 25), 1), 100);

  -- Close out orphaned processing locks that already exhausted max attempts.
  UPDATE public.notification_outbox n
  SET
    status = 'failed',
    last_error = COALESCE(n.last_error, 'Processing lock timed out after max attempts'),
    updated_at = now()
  WHERE n.status = 'processing'
    AND n.updated_at < now() - interval '5 minutes'
    AND n.attempts >= 5;

  RETURN QUERY
  WITH claimed AS (
    SELECT n.id
    FROM public.notification_outbox n
    WHERE (
      (
        n.status IN ('pending', 'retry')
        AND (n.next_attempt_at IS NULL OR n.next_attempt_at <= now())
        AND n.attempts < 5
      )
      OR (
        n.status = 'processing'
        AND n.updated_at < now() - interval '5 minutes'
        AND n.attempts < 5
      )
    )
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
-- 3. rpc_verify_manual_upi_payment: Remove Invalid Kitchen-UUID Telegram Row
-- =============================================================================

CREATE OR REPLACE FUNCTION public.rpc_verify_manual_upi_payment(
  p_payment_id UUID,
  p_decision public.manual_upi_status,
  p_note TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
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

    -- Chef private alerts are dispatched by notifyManualUpiVerified; never emit kitchen-UUID Telegram rows.
    INSERT INTO public.notification_outbox (channel, recipient, template_key, payload, idempotency_key)
    VALUES (
      'email',
      v_order.customer_id::TEXT,
      'customer_order_payment_verified',
      jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number),
      format('notify-verify-cust:%s', v_payment.id)
    )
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
    VALUES (
      'email',
      v_order.customer_id::TEXT,
      'customer_manual_upi_rejected',
      jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number, 'note', v_note),
      format('notify-reject-cust:%s', v_payment.id)
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    RETURN jsonb_build_object(
      'payment_id', v_payment.id, 'order_id', v_order.id,
      'payment_status', v_payment.status, 'order_status', v_order.status, 'journal_id', NULL
    );
  END IF;
END;
$$;

-- =============================================================================
-- 4. rpc_transition_order_status: Delegate Emails to Application Notification Bus
-- =============================================================================

CREATE OR REPLACE FUNCTION public.rpc_transition_order_status(
  p_order_id UUID,
  p_to_status public.order_status,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_order public.orders%ROWTYPE;
  v_from_status public.order_status;
  v_actor_role public.state_machine_actor;
  v_reason TEXT;
  v_cancel_before_accept BOOLEAN;
  v_cancel_cutoff_mins BIGINT;
  v_delivery_start TIMESTAMPTZ;
  v_locked_msi RECORD;
  v_committed_exists BOOLEAN;
BEGIN
  IF NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Authenticated active user required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_uid := auth.uid();
  v_reason := NULLIF(left(btrim(COALESCE(p_reason, '')), 500), '');

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % not found', p_order_id
      USING ERRCODE = 'check_violation';
  END IF;

  v_from_status := v_order.status;

  IF public.is_admin_aal2()
    AND EXISTS (
      SELECT 1 FROM public.order_state_transitions t
      WHERE t.from_status = v_from_status AND t.to_status = p_to_status AND t.allowed_actor = 'admin'::public.state_machine_actor
    )
  THEN
    v_actor_role := 'admin'::public.state_machine_actor;
  ELSIF public.has_active_role('chef'::public.user_role)
    AND EXISTS (
      SELECT 1 FROM public.kitchens k
      WHERE k.id = v_order.kitchen_id AND k.owner_profile_id = v_uid
    )
    AND EXISTS (
      SELECT 1 FROM public.order_state_transitions t
      WHERE t.from_status = v_from_status AND t.to_status = p_to_status AND t.allowed_actor = 'chef'::public.state_machine_actor
    )
  THEN
    v_actor_role := 'chef'::public.state_machine_actor;
  ELSIF public.has_active_role('delivery_operator'::public.user_role)
    AND EXISTS (
      SELECT 1 FROM public.order_state_transitions t
      WHERE t.from_status = v_from_status AND t.to_status = p_to_status AND t.allowed_actor = 'delivery_operator'::public.state_machine_actor
    )
  THEN
    v_actor_role := 'delivery_operator'::public.state_machine_actor;
  ELSIF v_order.customer_id = v_uid
    AND EXISTS (
      SELECT 1 FROM public.order_state_transitions t
      WHERE t.from_status = v_from_status AND t.to_status = p_to_status AND t.allowed_actor = 'customer'::public.state_machine_actor
    )
  THEN
    v_actor_role := 'customer'::public.state_machine_actor;
  ELSE
    RAISE EXCEPTION 'Caller is not authorised to transition order % from % to %',
      p_order_id, v_from_status, p_to_status
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_actor_role = 'customer'::public.state_machine_actor
    AND v_from_status = 'placed'::public.order_status
    AND p_to_status = 'cancelled'::public.order_status
  THEN
    v_cancel_before_accept := public._get_runtime_config_bool('customerCancelBeforeAccept', true);
    IF NOT v_cancel_before_accept THEN
      RAISE EXCEPTION 'Customer self-cancellation before chef acceptance is currently disabled'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    v_cancel_cutoff_mins := public._get_runtime_config_int('customerCancelCutoffMinutes', 90);
    SELECT ms.delivery_window_start INTO v_delivery_start
    FROM public.menu_schedules ms
    WHERE ms.id = v_order.schedule_id;

    IF v_delivery_start IS NOT NULL
      AND (now() + make_interval(mins => v_cancel_cutoff_mins::INTEGER)) > v_delivery_start
    THEN
      RAISE EXCEPTION 'Customer cancellation cutoff window has passed for this delivery slot'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  PERFORM set_config('app.actor_role', v_actor_role::TEXT, true);
  PERFORM set_config('app.actor_id', v_uid::TEXT, true);
  PERFORM set_config('app.transition_reason', COALESCE(v_reason, ''), true);

  UPDATE public.orders
  SET status = p_to_status
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  IF p_to_status IN (
    'rejected'::public.order_status,
    'cancelled'::public.order_status,
    'expired'::public.order_status
  ) THEN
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
      IF NOT EXISTS (
        SELECT 1 FROM public.inventory_movements im
        WHERE im.order_id = v_order.id
          AND im.menu_schedule_item_id = v_locked_msi.id
          AND im.movement_type = 'release'
      ) THEN
        SELECT EXISTS (
          SELECT 1 FROM public.inventory_movements im
          WHERE im.order_id = v_order.id
            AND im.menu_schedule_item_id = v_locked_msi.id
            AND im.movement_type = 'commit'
        ) INTO v_committed_exists;

        IF v_committed_exists THEN
          IF v_locked_msi.sold_portions < v_locked_msi.quantity THEN
            RAISE EXCEPTION 'Committed stock underflow while releasing schedule item %', v_locked_msi.id
              USING ERRCODE = 'check_violation';
          END IF;

          UPDATE public.menu_schedule_items
          SET sold_portions = sold_portions - v_locked_msi.quantity
          WHERE id = v_locked_msi.id;
        ELSE
          IF v_locked_msi.reserved_portions < v_locked_msi.quantity THEN
            RAISE EXCEPTION 'Reserved stock underflow while releasing schedule item %', v_locked_msi.id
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

    UPDATE public.payments
    SET status = 'expired'::public.manual_upi_status
    WHERE order_id = v_order.id
      AND status = 'initiated'::public.manual_upi_status;
  END IF;

  INSERT INTO public.audit_logs (
    actor_id, actor_role, action, entity_type, entity_id, metadata
  ) VALUES (
    v_uid,
    v_actor_role::TEXT,
    'order.status_transitioned',
    'orders',
    v_order.id::TEXT,
    jsonb_build_object(
      'from_status', v_from_status,
      'to_status', v_order.status,
      'reason', v_reason
    )
  );

  -- Customer/chef emails and preference gating are handled exclusively by notifyOrderTransition().
  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'from_status', v_from_status,
    'status', v_order.status,
    'actor_role', v_actor_role
  );
END;
$$;

-- =============================================================================
-- 5. rpc_manage_manual_refund: Delegate Customer Emails to Notification Bus
-- =============================================================================

CREATE OR REPLACE FUNCTION public.rpc_manage_manual_refund(
  p_action TEXT,
  p_order_id UUID DEFAULT NULL,
  p_refund_id UUID DEFAULT NULL,
  p_amount_paise BIGINT DEFAULT NULL,
  p_reason_code TEXT DEFAULT NULL,
  p_reason_note TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL,
  p_external_refund_reference TEXT DEFAULT NULL,
  p_admin_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_action TEXT;
  v_idem_key TEXT;
  v_reason_note TEXT;
  v_admin_notes TEXT;
  v_ext_ref TEXT;
  v_refund public.refunds%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_reserved_paise BIGINT := 0;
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
  IF NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Authenticated active user required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_uid := auth.uid();
  v_action := btrim(COALESCE(p_action, ''));

  IF v_action NOT IN ('request', 'approve', 'process', 'reject') THEN
    RAISE EXCEPTION 'Unsupported refund action: %', v_action
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_action = 'request' THEN
    IF p_order_id IS NULL OR p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
      RAISE EXCEPTION 'Refund request requires valid order_id and positive amount_paise'
        USING ERRCODE = 'check_violation';
    END IF;

    v_reason_note := btrim(COALESCE(p_reason_note, ''));
    IF char_length(v_reason_note) < 5 OR char_length(v_reason_note) > 500 THEN
      RAISE EXCEPTION 'Refund reason_note must be between 5 and 500 characters'
        USING ERRCODE = 'check_violation';
    END IF;

    v_idem_key := btrim(COALESCE(p_idempotency_key, ''));
    IF char_length(v_idem_key) < 8 OR char_length(v_idem_key) > 128 THEN
      RAISE EXCEPTION 'Refund idempotency_key must be between 8 and 128 characters'
        USING ERRCODE = 'check_violation';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('refund_idem:' || v_idem_key));

    SELECT * INTO v_refund
    FROM public.refunds
    WHERE idempotency_key = v_idem_key;

    IF FOUND THEN
      IF v_refund.order_id <> p_order_id OR (v_refund.requested_by <> v_uid AND NOT public.is_admin_aal2()) THEN
        RAISE EXCEPTION 'Refund idempotency key mismatch or unauthorised'
          USING ERRCODE = 'insufficient_privilege';
      END IF;

      RETURN jsonb_build_object(
        'refund_id', v_refund.id,
        'order_id', v_refund.order_id,
        'payment_id', v_refund.payment_id,
        'status', v_refund.status,
        'amount_paise', v_refund.amount_paise,
        'journal_id', NULL,
        'idempotent_replay', true
      );
    END IF;

    SELECT * INTO v_order
    FROM public.orders
    WHERE id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Order % not found', p_order_id
        USING ERRCODE = 'check_violation';
    END IF;

    IF v_order.customer_id <> v_uid AND NOT public.is_admin_aal2() THEN
      RAISE EXCEPTION 'Only order owner or aal2 admin may request a refund'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    SELECT * INTO v_payment
    FROM public.payments
    WHERE order_id = v_order.id
      AND status = 'verified'::public.manual_upi_status
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'No verified payment found for order %', v_order.id
        USING ERRCODE = 'check_violation';
    END IF;

    SELECT COALESCE(SUM(amount_paise), 0)::BIGINT
    INTO v_reserved_paise
    FROM public.refunds
    WHERE order_id = v_order.id
      AND status <> 'rejected'::public.manual_refund_status;

    IF v_reserved_paise + p_amount_paise > v_payment.amount_paise THEN
      RAISE EXCEPTION 'Cumulative refunds (% + %) exceed verified payment amount (%)',
        v_reserved_paise, p_amount_paise, v_payment.amount_paise
        USING ERRCODE = 'check_violation';
    END IF;

    INSERT INTO public.refunds (
      order_id,
      payment_id,
      amount_paise,
      reason_code,
      reason_note,
      status,
      idempotency_key,
      requested_by
    ) VALUES (
      v_order.id,
      v_payment.id,
      p_amount_paise,
      p_reason_code,
      v_reason_note,
      'requested'::public.manual_refund_status,
      v_idem_key,
      v_uid
    )
    RETURNING * INTO v_refund;

    INSERT INTO public.audit_logs (
      actor_id,
      actor_role,
      action,
      entity_type,
      entity_id,
      metadata
    ) VALUES (
      v_uid,
      CASE WHEN public.is_admin_aal2() THEN 'admin' ELSE 'customer' END,
      'manual_refund.requested',
      'refunds',
      v_refund.id::TEXT,
      jsonb_build_object(
        'order_id', v_order.id,
        'payment_id', v_payment.id,
        'amount_paise', v_refund.amount_paise,
        'reason_code', v_refund.reason_code
      )
    );

    INSERT INTO public.notification_outbox (
      channel, recipient, template_key, payload, idempotency_key
    ) VALUES (
      'telegram',
      'admin_ops',
      'admin_manual_refund_requested',
      jsonb_build_object(
        'refund_id', v_refund.id,
        'order_id', v_order.id,
        'order_number', v_order.order_number,
        'amount_paise', v_refund.amount_paise
      ),
      format('notify-refund-req:%s', v_refund.id)
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    RETURN jsonb_build_object(
      'refund_id', v_refund.id,
      'order_id', v_refund.order_id,
      'payment_id', v_refund.payment_id,
      'status', v_refund.status,
      'amount_paise', v_refund.amount_paise,
      'journal_id', NULL,
      'idempotent_replay', false
    );
  END IF;

  IF NOT public.is_admin_aal2() THEN
    RAISE EXCEPTION 'Manual refund % requires an active admin with aal2 MFA', v_action
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_refund_id IS NULL THEN
    RAISE EXCEPTION 'refund_id is required for action %', v_action
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_refund
  FROM public.refunds
  WHERE id = p_refund_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Refund % not found', p_refund_id
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE id = v_refund.payment_id
  FOR UPDATE;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = v_refund.order_id
  FOR UPDATE;

  IF v_action = 'approve' THEN
    IF v_refund.status <> 'requested'::public.manual_refund_status THEN
      RAISE EXCEPTION 'Refund % must be in requested status to approve (current: %)',
        v_refund.id, v_refund.status
        USING ERRCODE = 'check_violation';
    END IF;

    v_admin_notes := NULLIF(btrim(COALESCE(p_admin_notes, '')), '');

    UPDATE public.refunds
    SET status = 'approved'::public.manual_refund_status,
        approved_by = v_uid,
        approved_at = now(),
        admin_notes = COALESCE(v_admin_notes, admin_notes)
    WHERE id = v_refund.id
    RETURNING * INTO v_refund;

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
    WHERE lj.reference_type = 'refund_approved'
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
        v_d_kitchen := v_d_kitchen + v_take;
        v_unallocated := v_unallocated - v_take;

        v_take := LEAST(v_unallocated, v_rem_comm - v_d_comm);
        v_d_comm := v_d_comm + v_take;
        v_unallocated := v_unallocated - v_take;

        v_take := LEAST(v_unallocated, v_rem_deliv - v_d_deliv);
        v_d_deliv := v_d_deliv + v_take;
        v_unallocated := v_unallocated - v_take;

        v_take := LEAST(v_unallocated, v_rem_tax - v_d_tax);
        v_d_tax := v_d_tax + v_take;
        v_unallocated := v_unallocated - v_take;
      ELSIF v_unallocated < 0 THEN
        v_take := LEAST(-v_unallocated, v_d_kitchen);
        v_d_kitchen := v_d_kitchen - v_take;
        v_unallocated := v_unallocated + v_take;

        v_take := LEAST(-v_unallocated, v_d_comm);
        v_d_comm := v_d_comm - v_take;
        v_unallocated := v_unallocated + v_take;

        v_take := LEAST(-v_unallocated, v_d_deliv);
        v_d_deliv := v_d_deliv - v_take;
        v_unallocated := v_unallocated + v_take;

        v_take := LEAST(-v_unallocated, v_d_tax);
        v_d_tax := v_d_tax - v_take;
        v_unallocated := v_unallocated + v_take;
      END IF;

      v_d_abs := v_unallocated;
    ELSE
      v_d_abs := v_refund.amount_paise;
    END IF;

    INSERT INTO public.ledger_journals (
      id, reference_type, reference_id, idempotency_key, description, created_by
    ) VALUES (
      v_journal_id,
      'refund_approved',
      v_refund.id,
      format('ledger:refund_approved:%s', v_refund.id),
      format('Manual refund approved for order %s', v_order.order_number),
      v_uid
    );

    IF v_d_kitchen > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id
      ) VALUES (
        v_journal_id, 'KITCHEN_PAYABLE'::public.ledger_account_code, 'debit', v_d_kitchen, v_order.kitchen_id, v_order.id
      );
    END IF;

    IF v_d_comm > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id
      ) VALUES (
        v_journal_id, 'PLATFORM_COMMISSION_REVENUE'::public.ledger_account_code, 'debit', v_d_comm, v_order.kitchen_id, v_order.id
      );
    END IF;

    IF v_d_deliv > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id
      ) VALUES (
        v_journal_id, 'DELIVERY_FEE_REVENUE'::public.ledger_account_code, 'debit', v_d_deliv, NULL, v_order.id
      );
    END IF;

    IF v_d_tax > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id
      ) VALUES (
        v_journal_id, 'TAX_PAYABLE'::public.ledger_account_code, 'debit', v_d_tax, v_order.kitchen_id, v_order.id
      );
    END IF;

    IF v_d_abs > 0 THEN
      INSERT INTO public.ledger_entries (
        journal_id, account_code, direction, amount_paise, kitchen_id, order_id
      ) VALUES (
        v_journal_id, 'PLATFORM_ABSORPTION_EXPENSE'::public.ledger_account_code, 'debit', v_d_abs, v_order.kitchen_id, v_order.id
      );
    END IF;

    INSERT INTO public.ledger_entries (
      journal_id, account_code, direction, amount_paise, kitchen_id, order_id
    ) VALUES (
      v_journal_id, 'CUSTOMER_REFUND_PAYABLE'::public.ledger_account_code, 'credit', v_refund.amount_paise, NULL, v_order.id
    );

    INSERT INTO public.audit_logs (
      actor_id, actor_role, action, entity_type, entity_id, metadata
    ) VALUES (
      v_uid,
      'admin',
      'manual_refund.approved',
      'refunds',
      v_refund.id::TEXT,
      jsonb_build_object('order_id', v_order.id, 'journal_id', v_journal_id, 'amount_paise', v_refund.amount_paise)
    );

    RETURN jsonb_build_object(
      'refund_id', v_refund.id,
      'order_id', v_refund.order_id,
      'payment_id', v_refund.payment_id,
      'status', v_refund.status,
      'amount_paise', v_refund.amount_paise,
      'journal_id', v_journal_id
    );

  ELSIF v_action = 'process' THEN
    IF v_refund.status <> 'approved'::public.manual_refund_status THEN
      RAISE EXCEPTION 'Refund % must be in approved status to process (current: %)',
        v_refund.id, v_refund.status
        USING ERRCODE = 'check_violation';
    END IF;

    v_ext_ref := btrim(COALESCE(p_external_refund_reference, ''));
    IF char_length(v_ext_ref) < 1 OR char_length(v_ext_ref) > 120 THEN
      RAISE EXCEPTION 'external_refund_reference is required (1 to 120 characters) when processing a refund'
        USING ERRCODE = 'check_violation';
    END IF;

    v_admin_notes := btrim(COALESCE(p_admin_notes, ''));
    IF char_length(v_admin_notes) < 3 OR char_length(v_admin_notes) > 500 THEN
      RAISE EXCEPTION 'admin_notes must be between 3 and 500 characters when processing a refund'
        USING ERRCODE = 'check_violation';
    END IF;

    UPDATE public.refunds
    SET status = 'processed'::public.manual_refund_status,
        processed_by = v_uid,
        processed_at = now(),
        external_refund_reference = v_ext_ref,
        admin_notes = v_admin_notes
    WHERE id = v_refund.id
    RETURNING * INTO v_refund;

    INSERT INTO public.ledger_journals (
      id, reference_type, reference_id, idempotency_key, description, created_by
    ) VALUES (
      v_journal_id,
      'refund_processed',
      v_refund.id,
      format('ledger:refund_processed:%s', v_refund.id),
      format('Manual refund paid for order %s (%s)', v_order.order_number, v_ext_ref),
      v_uid
    );

    INSERT INTO public.ledger_entries (
      journal_id, account_code, direction, amount_paise, kitchen_id, order_id
    ) VALUES
      (v_journal_id, 'CUSTOMER_REFUND_PAYABLE'::public.ledger_account_code, 'debit', v_refund.amount_paise, NULL, v_order.id),
      (v_journal_id, 'PLATFORM_BANK'::public.ledger_account_code, 'credit', v_refund.amount_paise, NULL, v_order.id);

    INSERT INTO public.audit_logs (
      actor_id, actor_role, action, entity_type, entity_id, metadata
    ) VALUES (
      v_uid,
      'admin',
      'manual_refund.processed',
      'refunds',
      v_refund.id::TEXT,
      jsonb_build_object(
        'order_id', v_order.id,
        'journal_id', v_journal_id,
        'external_refund_reference', v_ext_ref,
        'amount_paise', v_refund.amount_paise
      )
    );

    RETURN jsonb_build_object(
      'refund_id', v_refund.id,
      'order_id', v_refund.order_id,
      'payment_id', v_refund.payment_id,
      'status', v_refund.status,
      'amount_paise', v_refund.amount_paise,
      'external_refund_reference', v_refund.external_refund_reference,
      'journal_id', v_journal_id
    );

  ELSE
    IF v_refund.status <> 'requested'::public.manual_refund_status THEN
      RAISE EXCEPTION 'Refund % must be in requested status to reject (current: %)',
        v_refund.id, v_refund.status
        USING ERRCODE = 'check_violation';
    END IF;

    v_admin_notes := btrim(COALESCE(p_admin_notes, ''));
    IF char_length(v_admin_notes) < 5 OR char_length(v_admin_notes) > 500 THEN
      RAISE EXCEPTION 'Rejection admin_notes must be between 5 and 500 characters'
        USING ERRCODE = 'check_violation';
    END IF;

    UPDATE public.refunds
    SET status = 'rejected'::public.manual_refund_status,
        admin_notes = v_admin_notes
    WHERE id = v_refund.id
    RETURNING * INTO v_refund;

    INSERT INTO public.audit_logs (
      actor_id, actor_role, action, entity_type, entity_id, metadata
    ) VALUES (
      v_uid,
      'admin',
      'manual_refund.rejected',
      'refunds',
      v_refund.id::TEXT,
      jsonb_build_object('order_id', v_order.id, 'admin_notes', v_admin_notes)
    );

    RETURN jsonb_build_object(
      'refund_id', v_refund.id,
      'order_id', v_refund.order_id,
      'payment_id', v_refund.payment_id,
      'status', v_refund.status,
      'amount_paise', v_refund.amount_paise,
      'journal_id', NULL
    );
  END IF;
END;
$$;

-- =============================================================================
-- 6. rpc_create_and_approve_refund: Delegate Customer Emails to Notification Bus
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
    v_ref_label := v_order.order_number;
  ELSE
    SELECT * INTO v_sub FROM public.tiffin_subscriptions WHERE id = p_target_id FOR UPDATE;
    IF NOT FOUND OR v_payment.subscription_id IS DISTINCT FROM v_sub.id THEN
      RAISE EXCEPTION 'Subscription % does not match payment %', p_target_id, p_payment_id USING ERRCODE = 'check_violation';
    END IF;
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
    END IF;
  END IF;

  RETURN row_to_json(v_refund)::JSONB;
END;
$$;

-- =============================================================================
-- 7. Least-Privilege Function Grants
-- =============================================================================

REVOKE ALL ON FUNCTION public.rpc_claim_outbox_notifications(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_claim_outbox_notifications(INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_verify_manual_upi_payment(UUID, public.manual_upi_status, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_verify_manual_upi_payment(UUID, public.manual_upi_status, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.rpc_transition_order_status(UUID, public.order_status, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_transition_order_status(UUID, public.order_status, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.rpc_manage_manual_refund(TEXT, UUID, UUID, BIGINT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_manage_manual_refund(TEXT, UUID, UUID, BIGINT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.rpc_create_and_approve_refund(TEXT, UUID, UUID, BIGINT, TEXT, TEXT, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_create_and_approve_refund(TEXT, UUID, UUID, BIGINT, TEXT, TEXT, TEXT, UUID, TEXT) TO service_role;
