-- 00018_ops_sla_vacations_support_and_payout_rpc.sql
-- Phase 31-E Operations Hardening: single-transaction payout settlement RPC, SLA & handover PIN schema,
-- chef vacation leave engine, support & dispute ticket tables, and ops runtime config defaults.

-- =============================================================================
-- 1. Single-Transaction Payout Settlement RPC (Satisfies ctrg_ledger_journals_balanced)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.mark_kitchen_payout_paid(
  p_payout_id UUID,
  p_actor_id UUID,
  p_bank_reference TEXT,
  p_notes TEXT DEFAULT NULL
)
RETURNS public.kitchen_payouts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_bank_ref TEXT := btrim(COALESCE(p_bank_reference, ''));
  v_notes TEXT := NULLIF(btrim(COALESCE(p_notes, '')), '');
  v_batch public.kitchen_payouts%ROWTYPE;
  v_updated public.kitchen_payouts%ROWTYPE;
  v_journal_id UUID := gen_random_uuid();
  v_idem_key TEXT;
  v_is_valid_admin BOOLEAN := false;
BEGIN
  IF p_payout_id IS NULL OR p_actor_id IS NULL THEN
    RAISE EXCEPTION 'Payout ID and admin actor ID are required'
      USING ERRCODE = 'check_violation';
  END IF;

  IF char_length(v_bank_ref) < 4 OR char_length(v_bank_ref) > 120 THEN
    RAISE EXCEPTION 'Bank reference must be between 4 and 120 characters'
      USING ERRCODE = 'check_violation';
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
    RAISE EXCEPTION 'Only an active administrator may mark payouts paid'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_batch
  FROM public.kitchen_payouts
  WHERE id = p_payout_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kitchen payout batch % not found', p_payout_id
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_batch.status NOT IN ('pending', 'approved') THEN
    RAISE EXCEPTION 'Payout batch % cannot be marked paid from status %', v_batch.id, v_batch.status
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_batch.net_payout_paise > 0 THEN
    v_idem_key := format('ledger:payout_paid:%s', v_batch.id);
    IF NOT EXISTS (
      SELECT 1 FROM public.ledger_journals WHERE idempotency_key = v_idem_key
    ) THEN
      INSERT INTO public.ledger_journals (
        id,
        reference_type,
        reference_id,
        idempotency_key,
        description,
        created_by
      ) VALUES (
        v_journal_id,
        'kitchen_payout_paid',
        v_batch.id,
        v_idem_key,
        format('Kitchen payout UTR %s (%s..%s)', v_bank_ref, v_batch.period_start, v_batch.period_end),
        p_actor_id
      );

      INSERT INTO public.ledger_entries (
        journal_id,
        account_code,
        direction,
        amount_paise,
        kitchen_id
      ) VALUES
        (
          v_journal_id,
          'KITCHEN_PAYABLE'::public.ledger_account_code,
          'debit',
          v_batch.net_payout_paise,
          v_batch.kitchen_id
        ),
        (
          v_journal_id,
          'PLATFORM_BANK'::public.ledger_account_code,
          'credit',
          v_batch.net_payout_paise,
          v_batch.kitchen_id
        );
    END IF;
  END IF;

  UPDATE public.kitchen_payouts
  SET status = 'paid',
      utr_reference = v_bank_ref,
      paid_by = p_actor_id,
      paid_at = now(),
      notes = COALESCE(v_notes, notes)
  WHERE id = v_batch.id
  RETURNING * INTO v_updated;

  INSERT INTO public.audit_logs (
    actor_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    metadata
  ) VALUES (
    p_actor_id,
    'admin',
    'admin.payout.marked_paid',
    'kitchen_payouts',
    v_updated.id::TEXT,
    jsonb_build_object(
      'kitchen_id', v_updated.kitchen_id,
      'net_payout_paise', v_updated.net_payout_paise,
      'utr_reference', v_bank_ref
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_kitchen_payout_paid(UUID, UUID, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_kitchen_payout_paid(UUID, UUID, TEXT, TEXT)
  TO service_role;

-- =============================================================================
-- 2. System Chef-Timeout Auto-Cancellation RPC (Atomic Order + Inventory Release)
-- =============================================================================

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
  v_reason TEXT := COALESCE(
    NULLIF(left(btrim(COALESCE(p_reason, '')), 500), ''),
    'Kitchen did not accept within 15 minutes'
  );
  v_locked_msi RECORD;
  v_committed_exists BOOLEAN;
BEGIN
  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'Order ID is required' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('cancelled', false, 'reason', 'order_not_found');
  END IF;

  IF v_order.status <> 'placed'::public.order_status THEN
    RETURN jsonb_build_object(
      'cancelled', false,
      'reason', format('status_%s', v_order.status),
      'order_id', v_order.id
    );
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
        IF v_locked_msi.sold_portions >= v_locked_msi.quantity THEN
          UPDATE public.menu_schedule_items
          SET sold_portions = sold_portions - v_locked_msi.quantity
          WHERE id = v_locked_msi.id;
        END IF;
      ELSE
        IF v_locked_msi.reserved_portions >= v_locked_msi.quantity THEN
          UPDATE public.menu_schedule_items
          SET reserved_portions = reserved_portions - v_locked_msi.quantity
          WHERE id = v_locked_msi.id;
        END IF;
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
      )
      ON CONFLICT (reference_key) DO NOTHING;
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
    'system.sla.auto_cancelled',
    'orders',
    v_order.id::TEXT,
    jsonb_build_object(
      'order_number', v_order.order_number,
      'kitchen_id', v_order.kitchen_id,
      'reason', v_reason
    )
  );

  RETURN jsonb_build_object(
    'cancelled', true,
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'customer_id', v_order.customer_id,
    'kitchen_id', v_order.kitchen_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_system_cancel_unaccepted_order(UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_system_cancel_unaccepted_order(UUID, TEXT)
  TO service_role;

-- =============================================================================
-- 3. Orders SLA Escalation & Delivery Handover PIN / 3PL Boundary Tables
-- =============================================================================

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS chef_sla_escalated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS delivery_pin_hash TEXT,
  ADD COLUMN IF NOT EXISTS delivery_pin_verified_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_orders_placed_sla
  ON public.orders (placed_at, created_at)
  WHERE status = 'placed';

CREATE TABLE IF NOT EXISTS public.order_delivery_pins (
  order_id UUID PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  pin_code TEXT NOT NULL CHECK (pin_code ~ '^[0-9]{4}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.order_delivery_pins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS order_delivery_pins_select_customer_or_admin ON public.order_delivery_pins;
CREATE POLICY order_delivery_pins_select_customer_or_admin ON public.order_delivery_pins
  FOR SELECT
  USING (
    (auth.uid() = customer_id AND public.is_active_user())
    OR public.is_admin_aal2()
  );

REVOKE ALL ON public.order_delivery_pins FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.order_delivery_pins TO authenticated;
GRANT ALL ON public.order_delivery_pins TO service_role;

CREATE TABLE IF NOT EXISTS public.delivery_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  mode TEXT NOT NULL DEFAULT 'self_delivery' CHECK (mode IN ('self_delivery', 'third_party')),
  provider_name TEXT,
  external_tracking_id TEXT,
  rider_name TEXT,
  rider_phone_masked TEXT,
  status TEXT NOT NULL DEFAULT 'assigned' CHECK (
    status IN ('assigned', 'picked_up', 'out_for_delivery', 'delivered', 'failed', 'cancelled')
  ),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_delivery_assignments_updated_at ON public.delivery_assignments;
CREATE TRIGGER trg_delivery_assignments_updated_at
  BEFORE UPDATE ON public.delivery_assignments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.delivery_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS delivery_assignments_select_parties ON public.delivery_assignments;
CREATE POLICY delivery_assignments_select_parties ON public.delivery_assignments
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id = order_id
        AND (
          (o.customer_id = auth.uid() AND public.is_active_user())
          OR (
            public.has_active_role('chef'::public.user_role)
            AND EXISTS (
              SELECT 1 FROM public.kitchens k
              WHERE k.id = o.kitchen_id AND k.owner_profile_id = auth.uid()
            )
          )
        )
    )
    OR public.is_admin_aal2()
  );

REVOKE ALL ON public.delivery_assignments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.delivery_assignments TO authenticated;
GRANT ALL ON public.delivery_assignments TO service_role;

-- =============================================================================
-- 4. Chef Vacations Table & Strict RLS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.chef_vacations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kitchen_id UUID NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason TEXT CHECK (reason IS NULL OR char_length(btrim(reason)) <= 240),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_chef_vacations_dates CHECK (end_date >= start_date),
  CONSTRAINT chk_chef_vacations_max_days CHECK (end_date - start_date <= 30)
);

CREATE INDEX IF NOT EXISTS idx_chef_vacations_kitchen_active
  ON public.chef_vacations (kitchen_id, start_date, end_date)
  WHERE status = 'active';

ALTER TABLE public.chef_vacations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS chef_vacations_select_policy ON public.chef_vacations;
CREATE POLICY chef_vacations_select_policy ON public.chef_vacations
  FOR SELECT
  USING (
    status = 'active'
    OR (
      public.has_active_role('chef'::public.user_role)
      AND EXISTS (
        SELECT 1 FROM public.kitchens k
        WHERE k.id = kitchen_id AND k.owner_profile_id = auth.uid()
      )
    )
    OR public.is_admin_aal2()
  );

DROP POLICY IF EXISTS chef_vacations_insert_chef_or_admin ON public.chef_vacations;
CREATE POLICY chef_vacations_insert_chef_or_admin ON public.chef_vacations
  FOR INSERT
  WITH CHECK (
    (
      created_by = auth.uid()
      AND public.has_active_role('chef'::public.user_role)
      AND EXISTS (
        SELECT 1 FROM public.kitchens k
        WHERE k.id = kitchen_id AND k.owner_profile_id = auth.uid()
      )
    )
    OR public.is_admin_aal2()
  );

DROP POLICY IF EXISTS chef_vacations_update_chef_or_admin ON public.chef_vacations;
CREATE POLICY chef_vacations_update_chef_or_admin ON public.chef_vacations
  FOR UPDATE
  USING (
    (
      public.has_active_role('chef'::public.user_role)
      AND EXISTS (
        SELECT 1 FROM public.kitchens k
        WHERE k.id = kitchen_id AND k.owner_profile_id = auth.uid()
      )
    )
    OR public.is_admin_aal2()
  )
  WITH CHECK (
    (
      public.has_active_role('chef'::public.user_role)
      AND EXISTS (
        SELECT 1 FROM public.kitchens k
        WHERE k.id = kitchen_id AND k.owner_profile_id = auth.uid()
      )
    )
    OR public.is_admin_aal2()
  );

REVOKE ALL ON public.chef_vacations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.chef_vacations TO anon, authenticated;
GRANT INSERT, UPDATE ON public.chef_vacations TO authenticated;
GRANT ALL ON public.chef_vacations TO service_role;

-- =============================================================================
-- 5. Support & Dispute Tickets Schema + Strict Owner / AAL2 RLS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  subscription_id UUID REFERENCES public.tiffin_subscriptions(id) ON DELETE SET NULL,
  category TEXT NOT NULL CHECK (
    category IN (
      'order_delay',
      'food_quality',
      'missing_item',
      'payment_refund',
      'tiffin_schedule',
      'account_other'
    )
  ),
  subject TEXT NOT NULL CHECK (char_length(btrim(subject)) BETWEEN 4 AND 160),
  description TEXT NOT NULL CHECK (char_length(btrim(description)) BETWEEN 10 AND 2000),
  status TEXT NOT NULL DEFAULT 'open' CHECK (
    status IN ('open', 'in_progress', 'resolved', 'closed')
  ),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'high', 'urgent')),
  assigned_admin_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  sla_due_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '24 hours'),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.support_ticket_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('customer', 'chef', 'admin')),
  body TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_user_created
  ON public.support_tickets (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_support_tickets_open_sla
  ON public.support_tickets (status, sla_due_at ASC)
  WHERE status IN ('open', 'in_progress');

CREATE INDEX IF NOT EXISTS idx_support_ticket_messages_ticket_created
  ON public.support_ticket_messages (ticket_id, created_at ASC);

DROP TRIGGER IF EXISTS trg_support_tickets_updated_at ON public.support_tickets;
CREATE TRIGGER trg_support_tickets_updated_at
  BEFORE UPDATE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_ticket_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS support_tickets_select_own_or_admin ON public.support_tickets;
CREATE POLICY support_tickets_select_own_or_admin ON public.support_tickets
  FOR SELECT
  USING ((auth.uid() = user_id AND public.is_active_user()) OR public.is_admin_aal2());

DROP POLICY IF EXISTS support_tickets_insert_own_or_admin ON public.support_tickets;
CREATE POLICY support_tickets_insert_own_or_admin ON public.support_tickets
  FOR INSERT
  WITH CHECK (
    (auth.uid() = user_id AND status = 'open' AND public.is_active_user())
    OR public.is_admin_aal2()
  );

DROP POLICY IF EXISTS support_tickets_update_admin ON public.support_tickets;
CREATE POLICY support_tickets_update_admin ON public.support_tickets
  FOR UPDATE
  USING (public.is_admin_aal2())
  WITH CHECK (public.is_admin_aal2());

DROP POLICY IF EXISTS support_ticket_messages_select_own_or_admin ON public.support_ticket_messages;
CREATE POLICY support_ticket_messages_select_own_or_admin ON public.support_ticket_messages
  FOR SELECT
  USING (
    (
      public.is_active_user()
      AND EXISTS (
        SELECT 1 FROM public.support_tickets st
        WHERE st.id = ticket_id AND st.user_id = auth.uid()
      )
    )
    OR public.is_admin_aal2()
  );

DROP POLICY IF EXISTS support_ticket_messages_insert_own_or_admin ON public.support_ticket_messages;
CREATE POLICY support_ticket_messages_insert_own_or_admin ON public.support_ticket_messages
  FOR INSERT
  WITH CHECK (
    (
      sender_id = auth.uid()
      AND sender_role <> 'admin'
      AND public.is_active_user()
      AND EXISTS (
        SELECT 1 FROM public.support_tickets st
        WHERE st.id = ticket_id AND st.user_id = auth.uid()
      )
    )
    OR (sender_id = auth.uid() AND public.is_admin_aal2())
  );

REVOKE ALL ON public.support_tickets FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.support_ticket_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.support_tickets TO authenticated;
GRANT UPDATE ON public.support_tickets TO authenticated;
GRANT SELECT, INSERT ON public.support_ticket_messages TO authenticated;
GRANT ALL ON public.support_tickets, public.support_ticket_messages TO service_role;

-- =============================================================================
-- 6. Operations Runtime Configuration Defaults
-- =============================================================================

INSERT INTO public.runtime_configs (key, value, is_public)
VALUES
  ('ops.autoCancelOnChefTimeout', 'true'::jsonb, false),
  ('ops.deliveryPinEnabled', 'true'::jsonb, true)
ON CONFLICT (key) DO NOTHING;
