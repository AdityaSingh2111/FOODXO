-- 00004_rls_and_auth_helpers.sql
-- Live-database security helpers, sensitive column protection triggers, and least-privilege RLS policies
-- enabled across all 27 tables (matching src/server/auth/authorize.ts parity rules).

-- =============================================================================
-- 1. Live-DB Authorisation Helpers (Never trust JWT user_metadata)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.is_active = true
    );
$$;

CREATE OR REPLACE FUNCTION public.has_active_role(p_role public.user_role)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_active_user()
    AND EXISTS (
      SELECT 1
      FROM public.user_roles ur
      WHERE ur.profile_id = auth.uid()
        AND ur.role = p_role
        AND ur.revoked_at IS NULL
    );
$$;

CREATE OR REPLACE FUNCTION public.is_admin_aal2()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_active_role('admin'::public.user_role)
    AND COALESCE(auth.jwt() ->> 'aal', '') = 'aal2';
$$;

REVOKE ALL ON FUNCTION public.is_active_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.has_active_role(public.user_role) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_admin_aal2() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_active_user() TO authenticated, anon, service_role;
GRANT EXECUTE ON FUNCTION public.has_active_role(public.user_role) TO authenticated, anon, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin_aal2() TO authenticated, anon, service_role;

-- =============================================================================
-- 2. Sensitive-Column Tamper Guards for Direct-Writable User/Chef Tables
-- =============================================================================

CREATE OR REPLACE FUNCTION public.guard_profile_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin_aal2() THEN
    IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
      RAISE EXCEPTION 'Only an aal2 admin may modify profiles.is_active'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_kitchen_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin_aal2() THEN
    IF NEW.owner_profile_id IS DISTINCT FROM OLD.owner_profile_id
      OR NEW.locality_id IS DISTINCT FROM OLD.locality_id
      OR NEW.status IS DISTINCT FROM OLD.status
      OR NEW.commission_bps IS DISTINCT FROM OLD.commission_bps
      OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
      OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
      OR NEW.suspension_reason IS DISTINCT FROM OLD.suspension_reason
    THEN
      RAISE EXCEPTION 'Only an aal2 admin may alter kitchen approval, ownership, or commission fields'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_schedule_item_inventory_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL
    AND NOT public.is_admin_aal2()
    AND current_setting('app.inventory_rpc', true) IS DISTINCT FROM 'true'
  THEN
    IF TG_OP = 'INSERT' AND (NEW.reserved_portions <> 0 OR NEW.sold_portions <> 0) THEN
      RAISE EXCEPTION 'Initial reserved_portions and sold_portions must be 0 on client insert'
        USING ERRCODE = 'insufficient_privilege';
    ELSIF TG_OP = 'UPDATE'
      AND (NEW.reserved_portions IS DISTINCT FROM OLD.reserved_portions OR NEW.sold_portions IS DISTINCT FROM OLD.sold_portions)
    THEN
      RAISE EXCEPTION 'Portion reservation and sold counts can only be modified by atomic inventory RPCs'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_sensitive_columns ON public.profiles;
CREATE TRIGGER trg_profiles_sensitive_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_sensitive_columns();

DROP TRIGGER IF EXISTS trg_kitchens_sensitive_columns ON public.kitchens;
CREATE TRIGGER trg_kitchens_sensitive_columns
  BEFORE UPDATE ON public.kitchens
  FOR EACH ROW EXECUTE FUNCTION public.guard_kitchen_sensitive_columns();

DROP TRIGGER IF EXISTS trg_menu_schedule_items_inventory_guard ON public.menu_schedule_items;
CREATE TRIGGER trg_menu_schedule_items_inventory_guard
  BEFORE INSERT OR UPDATE ON public.menu_schedule_items
  FOR EACH ROW EXECUTE FUNCTION public.guard_schedule_item_inventory_columns();

-- =============================================================================
-- 3. Enable Row Level Security Across All 27 Tables
-- =============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.localities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kitchens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chef_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_schedule_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_state_transitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kitchen_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kitchen_payout_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kitchen_payout_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.runtime_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.runtime_config_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_journals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_entries ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- 4. Least-Privilege RLS Policies (27 Tables)
-- =============================================================================

-- 1) profiles
CREATE POLICY profiles_select_own_or_admin ON public.profiles
  FOR SELECT
  USING ((id = auth.uid() AND public.is_active_user()) OR public.is_admin_aal2());

CREATE POLICY profiles_update_own_or_admin ON public.profiles
  FOR UPDATE
  USING ((id = auth.uid() AND public.is_active_user()) OR public.is_admin_aal2())
  WITH CHECK ((id = auth.uid() AND public.is_active_user()) OR public.is_admin_aal2());

CREATE POLICY profiles_delete_admin ON public.profiles
  FOR DELETE
  USING (public.is_admin_aal2());

-- 2) user_roles
CREATE POLICY user_roles_select_own_or_admin ON public.user_roles
  FOR SELECT
  USING ((profile_id = auth.uid() AND public.is_active_user()) OR public.is_admin_aal2());

CREATE POLICY user_roles_write_admin ON public.user_roles
  FOR ALL
  USING (public.is_admin_aal2())
  WITH CHECK (public.is_admin_aal2());

-- 3) localities
CREATE POLICY localities_select_active_or_admin ON public.localities
  FOR SELECT
  USING (is_active = true OR public.is_admin_aal2());

CREATE POLICY localities_write_admin ON public.localities
  FOR ALL
  USING (public.is_admin_aal2())
  WITH CHECK (public.is_admin_aal2());

-- 4) addresses
CREATE POLICY addresses_select_own_or_admin ON public.addresses
  FOR SELECT
  USING ((profile_id = auth.uid() AND public.is_active_user()) OR public.is_admin_aal2());

CREATE POLICY addresses_insert_own ON public.addresses
  FOR INSERT
  WITH CHECK (profile_id = auth.uid() AND public.is_active_user());

CREATE POLICY addresses_update_own ON public.addresses
  FOR UPDATE
  USING (profile_id = auth.uid() AND public.is_active_user())
  WITH CHECK (profile_id = auth.uid() AND public.is_active_user());

CREATE POLICY addresses_delete_own ON public.addresses
  FOR DELETE
  USING (profile_id = auth.uid() AND public.is_active_user());

-- 5) kitchens
CREATE POLICY kitchens_select_public_chef_or_admin ON public.kitchens
  FOR SELECT
  USING (
    (
      status = 'approved'
      AND EXISTS (
        SELECT 1 FROM public.localities l
        WHERE l.id = locality_id AND l.is_active = true
      )
    )
    OR (owner_profile_id = auth.uid() AND public.has_active_role('chef'::public.user_role))
    OR public.is_admin_aal2()
  );

CREATE POLICY kitchens_insert_admin ON public.kitchens
  FOR INSERT
  WITH CHECK (public.is_admin_aal2());

CREATE POLICY kitchens_update_chef_or_admin ON public.kitchens
  FOR UPDATE
  USING (
    (owner_profile_id = auth.uid() AND public.has_active_role('chef'::public.user_role))
    OR public.is_admin_aal2()
  )
  WITH CHECK (
    (owner_profile_id = auth.uid() AND public.has_active_role('chef'::public.user_role))
    OR public.is_admin_aal2()
  );

CREATE POLICY kitchens_delete_admin ON public.kitchens
  FOR DELETE
  USING (public.is_admin_aal2());

-- 6) chef_documents
CREATE POLICY chef_documents_select_owner_or_admin ON public.chef_documents
  FOR SELECT
  USING (
    (
      public.has_active_role('chef'::public.user_role)
      AND EXISTS (
        SELECT 1 FROM public.kitchens k
        WHERE k.id = kitchen_id AND k.owner_profile_id = auth.uid()
      )
    )
    OR public.is_admin_aal2()
  );

CREATE POLICY chef_documents_insert_owner_or_admin ON public.chef_documents
  FOR INSERT
  WITH CHECK (
    (
      verification_status = 'pending'
      AND reviewed_by IS NULL
      AND reviewed_at IS NULL
      AND public.has_active_role('chef'::public.user_role)
      AND EXISTS (
        SELECT 1 FROM public.kitchens k
        WHERE k.id = kitchen_id AND k.owner_profile_id = auth.uid()
      )
    )
    OR public.is_admin_aal2()
  );

CREATE POLICY chef_documents_update_admin ON public.chef_documents
  FOR UPDATE
  USING (public.is_admin_aal2())
  WITH CHECK (public.is_admin_aal2());

CREATE POLICY chef_documents_delete_admin ON public.chef_documents
  FOR DELETE
  USING (public.is_admin_aal2());

-- 7) menu_items
CREATE POLICY menu_items_select_public_chef_or_admin ON public.menu_items
  FOR SELECT
  USING (
    (
      is_active = true
      AND EXISTS (
        SELECT 1 FROM public.kitchens k
        JOIN public.localities l ON l.id = k.locality_id
        WHERE k.id = kitchen_id AND k.status = 'approved' AND l.is_active = true
      )
    )
    OR (
      public.has_active_role('chef'::public.user_role)
      AND EXISTS (
        SELECT 1 FROM public.kitchens k
        WHERE k.id = kitchen_id AND k.owner_profile_id = auth.uid()
      )
    )
    OR public.is_admin_aal2()
  );

CREATE POLICY menu_items_write_chef_or_admin ON public.menu_items
  FOR ALL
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

-- 8) menu_schedules
CREATE POLICY menu_schedules_select_public_chef_or_admin ON public.menu_schedules
  FOR SELECT
  USING (
    (
      status = 'published'
      AND EXISTS (
        SELECT 1 FROM public.kitchens k
        JOIN public.localities l ON l.id = k.locality_id
        WHERE k.id = kitchen_id AND k.status = 'approved' AND l.is_active = true
      )
    )
    OR (
      public.has_active_role('chef'::public.user_role)
      AND EXISTS (
        SELECT 1 FROM public.kitchens k
        WHERE k.id = kitchen_id AND k.owner_profile_id = auth.uid()
      )
    )
    OR public.is_admin_aal2()
  );

CREATE POLICY menu_schedules_write_chef_or_admin ON public.menu_schedules
  FOR ALL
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

-- 9) menu_schedule_items
CREATE POLICY menu_schedule_items_select_public_chef_or_admin ON public.menu_schedule_items
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.menu_schedules ms
      JOIN public.kitchens k ON k.id = ms.kitchen_id
      JOIN public.localities l ON l.id = k.locality_id
      WHERE ms.id = schedule_id
        AND ms.status = 'published'
        AND k.status = 'approved'
        AND l.is_active = true
    )
    OR (
      public.has_active_role('chef'::public.user_role)
      AND EXISTS (
        SELECT 1
        FROM public.menu_schedules ms
        JOIN public.kitchens k ON k.id = ms.kitchen_id
        WHERE ms.id = schedule_id AND k.owner_profile_id = auth.uid()
      )
    )
    OR public.is_admin_aal2()
  );

CREATE POLICY menu_schedule_items_write_chef_or_admin ON public.menu_schedule_items
  FOR ALL
  USING (
    (
      public.has_active_role('chef'::public.user_role)
      AND EXISTS (
        SELECT 1
        FROM public.menu_schedules ms
        JOIN public.kitchens k ON k.id = ms.kitchen_id
        WHERE ms.id = schedule_id AND k.owner_profile_id = auth.uid()
      )
    )
    OR public.is_admin_aal2()
  )
  WITH CHECK (
    (
      public.has_active_role('chef'::public.user_role)
      AND EXISTS (
        SELECT 1
        FROM public.menu_schedules ms
        JOIN public.kitchens k ON k.id = ms.kitchen_id
        WHERE ms.id = schedule_id AND k.owner_profile_id = auth.uid()
      )
    )
    OR public.is_admin_aal2()
  );

-- 10) order_state_transitions (read-only reference for admin; direct mutations blocked)
CREATE POLICY order_state_transitions_select_admin ON public.order_state_transitions
  FOR SELECT
  USING (public.is_admin_aal2());

-- 11) orders (customer/chef/admin reads; mutations via server/SECURITY DEFINER RPCs)
CREATE POLICY orders_select_customer_chef_or_admin ON public.orders
  FOR SELECT
  USING (
    (customer_id = auth.uid() AND public.is_active_user())
    OR (
      public.has_active_role('chef'::public.user_role)
      AND EXISTS (
        SELECT 1 FROM public.kitchens k
        WHERE k.id = kitchen_id AND k.owner_profile_id = auth.uid()
      )
    )
    OR public.is_admin_aal2()
  );

-- 12) order_items
CREATE POLICY order_items_select_customer_chef_or_admin ON public.order_items
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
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
          OR public.is_admin_aal2()
        )
    )
  );

-- 13) order_status_history (append-only; trigger-populated)
CREATE POLICY order_status_history_select_customer_chef_or_admin ON public.order_status_history
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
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
          OR public.is_admin_aal2()
        )
    )
  );

-- 14) inventory_movements (RPC-only writes; read by kitchen owner or admin aal2)
CREATE POLICY inventory_movements_select_chef_or_admin ON public.inventory_movements
  FOR SELECT
  USING (
    (
      public.has_active_role('chef'::public.user_role)
      AND EXISTS (
        SELECT 1
        FROM public.menu_schedule_items msi
        JOIN public.menu_schedules ms ON ms.id = msi.schedule_id
        JOIN public.kitchens k ON k.id = ms.kitchen_id
        WHERE msi.id = menu_schedule_item_id AND k.owner_profile_id = auth.uid()
      )
    )
    OR public.is_admin_aal2()
  );

-- 15) payments (customer reads own order payment; admin aal2 reads/verifies via RPC)
CREATE POLICY payments_select_customer_or_admin ON public.payments
  FOR SELECT
  USING (
    (
      public.is_active_user()
      AND EXISTS (
        SELECT 1 FROM public.orders o
        WHERE o.id = order_id AND o.customer_id = auth.uid()
      )
    )
    OR public.is_admin_aal2()
  );

-- 16) refunds (customer reads own order refunds; admin aal2 reads/actions via RPC)
CREATE POLICY refunds_select_customer_or_admin ON public.refunds
  FOR SELECT
  USING (
    (
      public.is_active_user()
      AND EXISTS (
        SELECT 1 FROM public.orders o
        WHERE o.id = order_id AND o.customer_id = auth.uid()
      )
    )
    OR public.is_admin_aal2()
  );

-- 17) webhook_events (admin aal2 read-only; writes exclusively from verified webhook server handlers)
CREATE POLICY webhook_events_select_admin ON public.webhook_events
  FOR SELECT
  USING (public.is_admin_aal2());

-- 18) kitchen_payouts
CREATE POLICY kitchen_payouts_select_chef_or_admin ON public.kitchen_payouts
  FOR SELECT
  USING (
    (
      public.has_active_role('chef'::public.user_role)
      AND EXISTS (
        SELECT 1 FROM public.kitchens k
        WHERE k.id = kitchen_id AND k.owner_profile_id = auth.uid()
      )
    )
    OR public.is_admin_aal2()
  );

-- 19) kitchen_payout_orders
CREATE POLICY kitchen_payout_orders_select_chef_or_admin ON public.kitchen_payout_orders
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

-- 20) kitchen_payout_adjustments
CREATE POLICY kitchen_payout_adjustments_select_chef_or_admin ON public.kitchen_payout_adjustments
  FOR SELECT
  USING (
    (
      public.has_active_role('chef'::public.user_role)
      AND EXISTS (
        SELECT 1 FROM public.kitchens k
        WHERE k.id = kitchen_id AND k.owner_profile_id = auth.uid()
      )
    )
    OR public.is_admin_aal2()
  );

-- 21) notification_outbox (contains sensitive recipient metadata; admin aal2 read-only)
CREATE POLICY notification_outbox_select_admin ON public.notification_outbox
  FOR SELECT
  USING (public.is_admin_aal2());

-- 22) runtime_configs (public read STRICTLY limited to is_public = true; full admin aal2 control)
CREATE POLICY runtime_configs_select_public_or_admin ON public.runtime_configs
  FOR SELECT
  USING (is_public = true OR public.is_admin_aal2());

CREATE POLICY runtime_configs_write_admin ON public.runtime_configs
  FOR ALL
  USING (public.is_admin_aal2())
  WITH CHECK (public.is_admin_aal2());

-- 23) runtime_config_versions (admin aal2 read-only; append-only trigger-written)
CREATE POLICY runtime_config_versions_select_admin ON public.runtime_config_versions
  FOR SELECT
  USING (public.is_admin_aal2());

-- 24) audit_logs (admin aal2 read-only; append-only server/RPC-written)
CREATE POLICY audit_logs_select_admin ON public.audit_logs
  FOR SELECT
  USING (public.is_admin_aal2());

-- 25) invoice_counters (admin aal2 read-only; RPC-only sequence increment)
CREATE POLICY invoice_counters_select_admin ON public.invoice_counters
  FOR SELECT
  USING (public.is_admin_aal2());

-- 26) ledger_journals (admin aal2 read-only; RPC-only append-only postings)
CREATE POLICY ledger_journals_select_admin ON public.ledger_journals
  FOR SELECT
  USING (public.is_admin_aal2());

-- 27) ledger_entries (admin aal2 read-only; RPC-only append-only postings)
CREATE POLICY ledger_entries_select_admin ON public.ledger_entries
  FOR SELECT
  USING (public.is_admin_aal2());
