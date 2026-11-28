-- 00003_triggers_and_guards.sql
-- Enforces DB-level invariants: order state transitions & history logging, append-only immutability,
-- deferred balanced double-entry ledger checks, manual refund FSM/cap guards, gap-free FY invoices,
-- runtime_config version history, and automatic auth signup profile/customer-role provisioning.

-- =============================================================================
-- 1. Order State-Machine Enforcement & Status History Trigger
-- =============================================================================

CREATE OR REPLACE FUNCTION public.enforce_order_initial_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- New orders must always originate in awaiting_payment until authorised verification succeeds.
  IF NEW.status <> 'awaiting_payment'::public.order_status THEN
    RAISE EXCEPTION 'Orders must be created with status awaiting_payment (got %)', NEW.status
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.log_order_creation_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID;
BEGIN
  v_actor_id := COALESCE(
    NULLIF(current_setting('app.actor_id', true), '')::UUID,
    auth.uid(),
    NEW.customer_id
  );

  INSERT INTO public.order_status_history (
    order_id,
    from_status,
    to_status,
    actor_id,
    actor_role,
    reason
  ) VALUES (
    NEW.id,
    NULL,
    NEW.status,
    v_actor_id,
    'customer'::public.state_machine_actor,
    'Order created in awaiting_payment state'
  );

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_order_state_transition()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID;
  v_setting_actor TEXT;
  v_actor_role public.state_machine_actor;
  v_actor_id UUID;
  v_reason TEXT;
  v_is_active BOOLEAN := false;
BEGIN
  IF OLD.status = NEW.status THEN
    RETURN NEW;
  END IF;

  v_uid := auth.uid();
  v_setting_actor := NULLIF(current_setting('app.actor_role', true), '');
  v_actor_id := COALESCE(NULLIF(current_setting('app.actor_id', true), '')::UUID, v_uid);
  v_reason := NULLIF(btrim(current_setting('app.transition_reason', true)), '');

  IF v_setting_actor IS NOT NULL THEN
    v_actor_role := v_setting_actor::public.state_machine_actor;

    -- When executing inside a user JWT session, verify the claimed actor role against live DB tables.
    IF v_uid IS NOT NULL THEN
      SELECT COALESCE(p.is_active, false) INTO v_is_active
      FROM public.profiles p
      WHERE p.id = v_uid;

      IF NOT v_is_active THEN
        RAISE EXCEPTION 'Inactive user cannot transition order state'
          USING ERRCODE = 'insufficient_privilege';
      END IF;

      IF v_actor_role = 'admin'::public.state_machine_actor THEN
        IF COALESCE(auth.jwt() ->> 'aal', '') <> 'aal2'
          OR NOT EXISTS (
            SELECT 1 FROM public.user_roles ur
            WHERE ur.profile_id = v_uid AND ur.role = 'admin'::public.user_role AND ur.revoked_at IS NULL
          )
        THEN
          RAISE EXCEPTION 'Admin transitions require an active admin role with aal2 MFA'
            USING ERRCODE = 'insufficient_privilege';
        END IF;
      ELSIF v_actor_role = 'chef'::public.state_machine_actor THEN
        IF NOT EXISTS (
          SELECT 1 FROM public.user_roles ur
          JOIN public.kitchens k ON k.owner_profile_id = ur.profile_id
          WHERE ur.profile_id = v_uid
            AND ur.role = 'chef'::public.user_role
            AND ur.revoked_at IS NULL
            AND k.id = NEW.kitchen_id
        ) THEN
          RAISE EXCEPTION 'Chef transitions require active chef role owning the order kitchen'
            USING ERRCODE = 'insufficient_privilege';
        END IF;
      ELSIF v_actor_role = 'delivery_operator'::public.state_machine_actor THEN
        IF NOT EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.profile_id = v_uid
            AND ur.role = 'delivery_operator'::public.user_role
            AND ur.revoked_at IS NULL
        ) THEN
          RAISE EXCEPTION 'Delivery operator role is required'
            USING ERRCODE = 'insufficient_privilege';
        END IF;
      ELSIF v_actor_role = 'customer'::public.state_machine_actor THEN
        IF OLD.customer_id <> v_uid THEN
          RAISE EXCEPTION 'Customers may only transition their own orders'
            USING ERRCODE = 'insufficient_privilege';
        END IF;
      END IF;
    END IF;
  ELSIF v_uid IS NOT NULL THEN
    -- Direct JWT-backed update without explicit app.actor_role: infer from live DB role + ownership.
    SELECT COALESCE(p.is_active, false) INTO v_is_active
    FROM public.profiles p
    WHERE p.id = v_uid;

    IF NOT v_is_active THEN
      RAISE EXCEPTION 'Inactive user cannot transition order state'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF COALESCE(auth.jwt() ->> 'aal', '') = 'aal2'
      AND EXISTS (
        SELECT 1 FROM public.user_roles ur
        WHERE ur.profile_id = v_uid AND ur.role = 'admin'::public.user_role AND ur.revoked_at IS NULL
      )
    THEN
      v_actor_role := 'admin'::public.state_machine_actor;
    ELSIF EXISTS (
      SELECT 1 FROM public.user_roles ur
      JOIN public.kitchens k ON k.owner_profile_id = ur.profile_id
      WHERE ur.profile_id = v_uid
        AND ur.role = 'chef'::public.user_role
        AND ur.revoked_at IS NULL
        AND k.id = NEW.kitchen_id
    ) AND EXISTS (
      SELECT 1 FROM public.order_state_transitions t
      WHERE t.from_status = OLD.status AND t.to_status = NEW.status AND t.allowed_actor = 'chef'::public.state_machine_actor
    ) THEN
      v_actor_role := 'chef'::public.state_machine_actor;
    ELSIF EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.profile_id = v_uid
        AND ur.role = 'delivery_operator'::public.user_role
        AND ur.revoked_at IS NULL
    ) AND EXISTS (
      SELECT 1 FROM public.order_state_transitions t
      WHERE t.from_status = OLD.status AND t.to_status = NEW.status AND t.allowed_actor = 'delivery_operator'::public.state_machine_actor
    ) THEN
      v_actor_role := 'delivery_operator'::public.state_machine_actor;
    ELSIF OLD.customer_id = v_uid THEN
      v_actor_role := 'customer'::public.state_machine_actor;
    ELSE
      RAISE EXCEPTION 'Caller is not authorised to transition this order'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  ELSE
    -- Unauthenticated / background RPC context (service_role or postgres migration session).
    v_actor_role := 'system'::public.state_machine_actor;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.order_state_transitions t
    WHERE t.from_status = OLD.status
      AND t.to_status = NEW.status
      AND t.allowed_actor = v_actor_role
  ) THEN
    RAISE EXCEPTION 'Invalid order status transition from % to % for actor %',
      OLD.status, NEW.status, v_actor_role
      USING ERRCODE = 'check_violation';
  END IF;

  -- Synchronize authoritative milestone timestamps on valid transitions.
  IF NEW.status = 'placed'::public.order_status THEN
    NEW.placed_at := COALESCE(NEW.placed_at, now());
  ELSIF NEW.status = 'accepted'::public.order_status THEN
    NEW.accepted_at := COALESCE(NEW.accepted_at, now());
  ELSIF NEW.status = 'completed'::public.order_status THEN
    NEW.completed_at := COALESCE(NEW.completed_at, now());
  ELSIF NEW.status IN ('cancelled'::public.order_status, 'rejected'::public.order_status) THEN
    NEW.cancelled_at := COALESCE(NEW.cancelled_at, now());
    NEW.cancellation_reason := COALESCE(NEW.cancellation_reason, v_reason);
  END IF;

  INSERT INTO public.order_status_history (
    order_id,
    from_status,
    to_status,
    actor_id,
    actor_role,
    reason
  ) VALUES (
    NEW.id,
    OLD.status,
    NEW.status,
    v_actor_id,
    v_actor_role,
    v_reason
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_enforce_initial_status ON public.orders;
CREATE TRIGGER trg_orders_enforce_initial_status
  BEFORE INSERT ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_order_initial_status();

DROP TRIGGER IF EXISTS trg_orders_log_creation_history ON public.orders;
CREATE TRIGGER trg_orders_log_creation_history
  AFTER INSERT ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.log_order_creation_history();

DROP TRIGGER IF EXISTS trg_orders_state_transition ON public.orders;
CREATE TRIGGER trg_orders_state_transition
  BEFORE UPDATE OF status ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_order_state_transition();

-- =============================================================================
-- 2. Append-Only Immutability Triggers
-- =============================================================================

CREATE OR REPLACE FUNCTION public.prevent_append_only_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'Table %.% is append-only; % operations are prohibited.',
    TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

DROP TRIGGER IF EXISTS trg_order_status_history_immutable ON public.order_status_history;
CREATE TRIGGER trg_order_status_history_immutable
  BEFORE UPDATE OR DELETE ON public.order_status_history
  FOR EACH ROW EXECUTE FUNCTION public.prevent_append_only_mutation();

DROP TRIGGER IF EXISTS trg_inventory_movements_immutable ON public.inventory_movements;
CREATE TRIGGER trg_inventory_movements_immutable
  BEFORE UPDATE OR DELETE ON public.inventory_movements
  FOR EACH ROW EXECUTE FUNCTION public.prevent_append_only_mutation();

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_append_only_mutation();

DROP TRIGGER IF EXISTS trg_ledger_journals_immutable ON public.ledger_journals;
CREATE TRIGGER trg_ledger_journals_immutable
  BEFORE UPDATE OR DELETE ON public.ledger_journals
  FOR EACH ROW EXECUTE FUNCTION public.prevent_append_only_mutation();

DROP TRIGGER IF EXISTS trg_ledger_entries_immutable ON public.ledger_entries;
CREATE TRIGGER trg_ledger_entries_immutable
  BEFORE UPDATE OR DELETE ON public.ledger_entries
  FOR EACH ROW EXECUTE FUNCTION public.prevent_append_only_mutation();

DROP TRIGGER IF EXISTS trg_runtime_config_versions_immutable ON public.runtime_config_versions;
CREATE TRIGGER trg_runtime_config_versions_immutable
  BEFORE UPDATE OR DELETE ON public.runtime_config_versions
  FOR EACH ROW EXECUTE FUNCTION public.prevent_append_only_mutation();

-- =============================================================================
-- 3. Deferred Balanced Double-Entry Ledger Constraint Trigger
-- =============================================================================

CREATE OR REPLACE FUNCTION public.check_ledger_journal_balanced()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_journal_id UUID;
  v_entry_count BIGINT;
  v_debit_sum BIGINT;
  v_credit_sum BIGINT;
BEGIN
  v_journal_id := CASE
    WHEN TG_TABLE_NAME = 'ledger_journals' THEN NEW.id
    ELSE NEW.journal_id
  END;

  SELECT
    COUNT(*),
    COALESCE(SUM(CASE WHEN direction = 'debit' THEN amount_paise ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN direction = 'credit' THEN amount_paise ELSE 0 END), 0)
  INTO v_entry_count, v_debit_sum, v_credit_sum
  FROM public.ledger_entries
  WHERE journal_id = v_journal_id;

  IF v_entry_count < 2 THEN
    RAISE EXCEPTION 'Ledger journal % must contain at least 2 entries (found %)',
      v_journal_id, v_entry_count
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_debit_sum <= 0 OR v_debit_sum <> v_credit_sum THEN
    RAISE EXCEPTION 'Ledger journal % is unbalanced: debits (%) <> credits (%)',
      v_journal_id, v_debit_sum, v_credit_sum
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS ctrg_ledger_journals_balanced ON public.ledger_journals;
CREATE CONSTRAINT TRIGGER ctrg_ledger_journals_balanced
  AFTER INSERT ON public.ledger_journals
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.check_ledger_journal_balanced();

DROP TRIGGER IF EXISTS ctrg_ledger_entries_balanced ON public.ledger_entries;
CREATE CONSTRAINT TRIGGER ctrg_ledger_entries_balanced
  AFTER INSERT ON public.ledger_entries
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.check_ledger_journal_balanced();

-- =============================================================================
-- 4. Manual 4-State Refund FSM & Cumulative Over-Refund Protection Trigger
-- =============================================================================

CREATE OR REPLACE FUNCTION public.enforce_refund_guards()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payment_order_id UUID;
  v_payment_status public.manual_upi_status;
  v_payment_amount BIGINT;
  v_other_reserved BIGINT;
BEGIN
  SELECT p.order_id, p.status, p.amount_paise
  INTO v_payment_order_id, v_payment_status, v_payment_amount
  FROM public.payments p
  WHERE p.id = NEW.payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Referenced payment % does not exist', NEW.payment_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF v_payment_order_id <> NEW.order_id THEN
    RAISE EXCEPTION 'Refund payment % does not belong to order %', NEW.payment_id, NEW.order_id
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_payment_status <> 'verified'::public.manual_upi_status THEN
    RAISE EXCEPTION 'Refunds are only allowed against verified payments (current status: %)', v_payment_status
      USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'requested'::public.manual_refund_status THEN
      RAISE EXCEPTION 'New manual refunds must originate in requested status (got %)', NEW.status
        USING ERRCODE = 'check_violation';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.order_id <> OLD.order_id OR NEW.payment_id <> OLD.payment_id OR NEW.amount_paise <> OLD.amount_paise THEN
      RAISE EXCEPTION 'Refund order_id, payment_id, and amount_paise are immutable after creation'
        USING ERRCODE = 'check_violation';
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status THEN
      IF OLD.status = 'requested'::public.manual_refund_status
        AND NEW.status IN ('approved'::public.manual_refund_status, 'rejected'::public.manual_refund_status)
      THEN
        NULL;
      ELSIF OLD.status = 'approved'::public.manual_refund_status
        AND NEW.status = 'processed'::public.manual_refund_status
      THEN
        NULL;
      ELSE
        RAISE EXCEPTION 'Invalid manual refund transition from % to %', OLD.status, NEW.status
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  END IF;

  -- Enforce non-over-refunding across all non-rejected refunds for the order.
  IF NEW.status <> 'rejected'::public.manual_refund_status THEN
    SELECT COALESCE(SUM(r.amount_paise), 0)
    INTO v_other_reserved
    FROM public.refunds r
    WHERE r.order_id = NEW.order_id
      AND r.id <> NEW.id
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

DROP TRIGGER IF EXISTS trg_refunds_guards ON public.refunds;
CREATE TRIGGER trg_refunds_guards
  BEFORE INSERT OR UPDATE ON public.refunds
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_refund_guards();

-- =============================================================================
-- 5. Runtime Config Immutable Version History Trigger
-- =============================================================================

CREATE OR REPLACE FUNCTION public.log_runtime_config_version()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reason TEXT;
  v_actor_id UUID;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.value IS NOT DISTINCT FROM NEW.value AND OLD.is_public IS NOT DISTINCT FROM NEW.is_public THEN
    RETURN NEW;
  END IF;

  IF current_setting('app.skip_config_version', true) = 'true' THEN
    RETURN NEW;
  END IF;

  v_reason := COALESCE(
    NULLIF(btrim(current_setting('app.config_change_reason', true)), ''),
    CASE
      WHEN TG_OP = 'INSERT' THEN 'Initial runtime configuration seed'
      ELSE 'Administrative runtime configuration update'
    END
  );

  v_actor_id := COALESCE(
    NEW.updated_by,
    NULLIF(current_setting('app.actor_id', true), '')::UUID,
    auth.uid()
  );

  INSERT INTO public.runtime_config_versions (
    config_key,
    old_value,
    new_value,
    change_reason,
    changed_by
  ) VALUES (
    NEW.key,
    CASE WHEN TG_OP = 'UPDATE' THEN OLD.value ELSE NULL END,
    NEW.value,
    left(v_reason, 300),
    v_actor_id
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_runtime_configs_version_audit ON public.runtime_configs;
CREATE TRIGGER trg_runtime_configs_version_audit
  AFTER INSERT OR UPDATE ON public.runtime_configs
  FOR EACH ROW
  EXECUTE FUNCTION public.log_runtime_config_version();

-- =============================================================================
-- 6. Gap-Free Indian Financial-Year Invoice Counter Function
-- =============================================================================

CREATE OR REPLACE FUNCTION public.next_invoice_number(p_fy TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_start_year INTEGER;
  v_end_year_two_digit INTEGER;
  v_seq BIGINT;
  v_formatted_seq TEXT;
BEGIN
  IF p_fy IS NULL OR p_fy !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'Invalid Indian financial year format: % (expected YYYY-YY)', p_fy
      USING ERRCODE = 'check_violation';
  END IF;

  v_start_year := substring(p_fy FROM 1 FOR 4)::INTEGER;
  v_end_year_two_digit := substring(p_fy FROM 6 FOR 2)::INTEGER;

  IF ((v_start_year + 1) % 100) <> v_end_year_two_digit THEN
    RAISE EXCEPTION 'Invalid Indian financial year continuity: %', p_fy
      USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.invoice_counters (financial_year, last_sequence)
  VALUES (p_fy, 1)
  ON CONFLICT (financial_year) DO UPDATE
    SET last_sequence = public.invoice_counters.last_sequence + 1,
        updated_at = now()
  RETURNING last_sequence INTO v_seq;

  -- Preserve >6-digit sequence numbers without left-truncation.
  v_formatted_seq := CASE
    WHEN v_seq < 1000000 THEN lpad(v_seq::TEXT, 6, '0')
    ELSE v_seq::TEXT
  END;

  RETURN format('INV-%s-%s', p_fy, v_formatted_seq);
END;
$$;

REVOKE ALL ON FUNCTION public.next_invoice_number(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.next_invoice_number(TEXT) FROM anon;
REVOKE ALL ON FUNCTION public.next_invoice_number(TEXT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.next_invoice_number(TEXT) TO service_role;

-- =============================================================================
-- 7. Automatic Auth Signup Provisioning (Profile + Default Customer Role Only)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.handle_auth_user_created()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_full_name TEXT;
  v_raw_phone TEXT;
  v_phone_e164 TEXT;
BEGIN
  -- Metadata is used strictly as display fallback; role assignment is always 'customer'.
  v_full_name := COALESCE(
    NULLIF(left(btrim(NEW.raw_user_meta_data ->> 'full_name'), 100), ''),
    NULLIF(left(btrim(NEW.raw_user_meta_data ->> 'name'), 100), ''),
    ''
  );

  v_raw_phone := NULLIF(btrim(COALESCE(NEW.phone, NEW.raw_user_meta_data ->> 'phone_e164', '')), '');
  IF v_raw_phone IS NOT NULL AND v_raw_phone ~ '^\+91[6-9]\d{9}$' THEN
    v_phone_e164 := v_raw_phone;
  ELSE
    v_phone_e164 := NULL;
  END IF;

  INSERT INTO public.profiles (id, full_name, phone_e164, is_active)
  VALUES (NEW.id, v_full_name, v_phone_e164, true)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (profile_id, role)
  VALUES (NEW.id, 'customer'::public.user_role)
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_auth_user_created();
