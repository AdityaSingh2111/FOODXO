-- 00002_core_tables.sql
-- Implements the authoritative 27-table PostgreSQL schema (SYSTEM_SPEC.md Section C).
-- All monetary quantities use integer paise; all timestamps use TIMESTAMPTZ (UTC).

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- 1. User profiles linked 1:1 to auth.users (active flag checked live at DB/app boundaries).
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '' CHECK (char_length(btrim(full_name)) <= 100),
  phone_e164 TEXT CHECK (phone_e164 IS NULL OR phone_e164 ~ '^\+91[6-9]\d{9}$'),
  is_active BOOLEAN NOT NULL DEFAULT true,
  deletion_requested_at TIMESTAMPTZ,
  deletion_reason TEXT CHECK (deletion_reason IS NULL OR char_length(btrim(deletion_reason)) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Server-controlled RBAC role grants (never read roles from JWT user_metadata).
CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role public.user_role NOT NULL,
  granted_by UUID REFERENCES public.profiles(id),
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_by UUID REFERENCES public.profiles(id),
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_roles_active
  ON public.user_roles (profile_id, role)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_user_roles_profile_active
  ON public.user_roles (profile_id)
  WHERE revoked_at IS NULL;

-- 3. Service zones / localities (database-driven activation; zero hardcoded pilot zone).
CREATE TABLE IF NOT EXISTS public.localities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE CHECK (
    slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 2 AND 80
  ),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 100),
  city TEXT NOT NULL CHECK (char_length(btrim(city)) BETWEEN 2 AND 100),
  state_name TEXT NOT NULL DEFAULT '' CHECK (char_length(btrim(state_name)) <= 100),
  pincodes TEXT[] NOT NULL DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Customer delivery addresses scoped to active localities.
CREATE TABLE IF NOT EXISTS public.addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  locality_id UUID NOT NULL REFERENCES public.localities(id) ON DELETE RESTRICT,
  label TEXT NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 40),
  recipient_name TEXT NOT NULL CHECK (char_length(btrim(recipient_name)) BETWEEN 2 AND 100),
  recipient_phone TEXT NOT NULL CHECK (recipient_phone ~ '^\+91[6-9]\d{9}$'),
  line1 TEXT NOT NULL CHECK (char_length(btrim(line1)) BETWEEN 5 AND 160),
  line2 TEXT CHECK (line2 IS NULL OR char_length(btrim(line2)) <= 160),
  landmark TEXT NOT NULL CHECK (char_length(btrim(landmark)) BETWEEN 2 AND 120),
  pincode TEXT NOT NULL CHECK (pincode ~ '^[1-9]\d{5}$'),
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_addresses_single_default
  ON public.addresses (profile_id)
  WHERE is_default = true;

CREATE INDEX IF NOT EXISTS idx_addresses_profile_id ON public.addresses (profile_id);
CREATE INDEX IF NOT EXISTS idx_addresses_locality_id ON public.addresses (locality_id);

-- 5. Verified neighbourhood home kitchens.
CREATE TABLE IF NOT EXISTS public.kitchens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  locality_id UUID NOT NULL REFERENCES public.localities(id) ON DELETE RESTRICT,
  slug TEXT NOT NULL UNIQUE CHECK (
    slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 2 AND 80
  ),
  display_name TEXT NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 2 AND 100),
  description TEXT NOT NULL DEFAULT '' CHECK (char_length(btrim(description)) <= 1000),
  fssai_number TEXT CHECK (fssai_number IS NULL OR fssai_number ~ '^\d{14}$'),
  status TEXT NOT NULL DEFAULT 'pending_review' CHECK (
    status IN ('pending_review', 'approved', 'suspended', 'archived')
  ),
  is_accepting_orders BOOLEAN NOT NULL DEFAULT false,
  commission_bps INTEGER NOT NULL DEFAULT 1500 CHECK (commission_bps BETWEEN 0 AND 4000),
  approved_by UUID REFERENCES public.profiles(id),
  approved_at TIMESTAMPTZ,
  suspension_reason TEXT CHECK (
    suspension_reason IS NULL OR char_length(btrim(suspension_reason)) <= 500
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_kitchens_accepting_requires_approved CHECK (
    status = 'approved' OR is_accepting_orders = false
  )
);

CREATE INDEX IF NOT EXISTS idx_kitchens_locality_status ON public.kitchens (locality_id, status);
CREATE INDEX IF NOT EXISTS idx_kitchens_owner ON public.kitchens (owner_profile_id);

-- 6. Chef KYC & compliance documents (files stored in private Supabase bucket only).
CREATE TABLE IF NOT EXISTS public.chef_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kitchen_id UUID NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL CHECK (
    document_type IN (
      'fssai_certificate',
      'identity_proof',
      'address_proof',
      'kitchen_photo',
      'bank_proof'
    )
  ),
  storage_path TEXT NOT NULL CHECK (char_length(btrim(storage_path)) BETWEEN 3 AND 500),
  verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (
    verification_status IN ('pending', 'approved', 'rejected')
  ),
  review_notes TEXT CHECK (review_notes IS NULL OR char_length(btrim(review_notes)) <= 500),
  reviewed_by UUID REFERENCES public.profiles(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chef_documents_kitchen ON public.chef_documents (kitchen_id, verification_status);

-- 7. Reusable kitchen dish catalog definitions.
CREATE TABLE IF NOT EXISTS public.menu_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kitchen_id UUID NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 100),
  description TEXT NOT NULL CHECK (char_length(btrim(description)) BETWEEN 5 AND 500),
  portion_description TEXT NOT NULL CHECK (char_length(btrim(portion_description)) BETWEEN 2 AND 120),
  category TEXT NOT NULL CHECK (category IN ('breakfast', 'lunch', 'snacks', 'dinner')),
  dietary_type TEXT NOT NULL CHECK (dietary_type IN ('veg', 'egg', 'non_veg')),
  allergen_tags TEXT[] NOT NULL DEFAULT '{}' CHECK (cardinality(allergen_tags) <= 20),
  base_price_paise INTEGER NOT NULL CHECK (base_price_paise > 0),
  packaging_fee_paise INTEGER NOT NULL DEFAULT 0 CHECK (packaging_fee_paise >= 0),
  photo_url TEXT CHECK (photo_url IS NULL OR char_length(btrim(photo_url)) <= 500),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_menu_items_kitchen_active ON public.menu_items (kitchen_id, is_active, category);

-- 8. Date-scoped (IST Asia/Kolkata) daily meal slot schedules.
CREATE TABLE IF NOT EXISTS public.menu_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kitchen_id UUID NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
  service_date DATE NOT NULL,
  meal_slot TEXT NOT NULL CHECK (meal_slot IN ('breakfast', 'lunch', 'snacks', 'dinner')),
  order_cutoff_at TIMESTAMPTZ NOT NULL,
  delivery_window_start TIMESTAMPTZ NOT NULL,
  delivery_window_end TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (
    status IN ('draft', 'published', 'closed', 'cancelled')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_menu_schedules_kitchen_date_slot UNIQUE (kitchen_id, service_date, meal_slot),
  CONSTRAINT chk_menu_schedules_window CHECK (
    order_cutoff_at <= delivery_window_start AND delivery_window_start < delivery_window_end
  )
);

CREATE INDEX IF NOT EXISTS idx_menu_schedules_kitchen_date ON public.menu_schedules (kitchen_id, service_date, status);

-- 9. Portion inventory per scheduled menu item (reserved + sold <= total).
CREATE TABLE IF NOT EXISTS public.menu_schedule_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id UUID NOT NULL REFERENCES public.menu_schedules(id) ON DELETE CASCADE,
  menu_item_id UUID NOT NULL REFERENCES public.menu_items(id) ON DELETE RESTRICT,
  total_portions INTEGER NOT NULL CHECK (total_portions BETWEEN 1 AND 500),
  reserved_portions INTEGER NOT NULL DEFAULT 0 CHECK (reserved_portions >= 0),
  sold_portions INTEGER NOT NULL DEFAULT 0 CHECK (sold_portions >= 0),
  max_per_order INTEGER NOT NULL CHECK (max_per_order BETWEEN 1 AND 50),
  override_price_paise INTEGER CHECK (override_price_paise IS NULL OR override_price_paise > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_menu_schedule_items_pair UNIQUE (schedule_id, menu_item_id),
  CONSTRAINT chk_menu_schedule_items_conservation CHECK (
    reserved_portions >= 0 AND sold_portions >= 0 AND reserved_portions + sold_portions <= total_portions
  ),
  CONSTRAINT chk_menu_schedule_items_max_order CHECK (max_per_order <= total_portions)
);

CREATE INDEX IF NOT EXISTS idx_menu_schedule_items_schedule ON public.menu_schedule_items (schedule_id);
CREATE INDEX IF NOT EXISTS idx_menu_schedule_items_item ON public.menu_schedule_items (menu_item_id);

-- 10. Database-enforced order state transition matrix (1:1 parity with ORDER_TRANSITION_MAP).
CREATE TABLE IF NOT EXISTS public.order_state_transitions (
  from_status public.order_status NOT NULL,
  to_status public.order_status NOT NULL,
  allowed_actor public.state_machine_actor NOT NULL,
  PRIMARY KEY (from_status, to_status, allowed_actor)
);

INSERT INTO public.order_state_transitions (from_status, to_status, allowed_actor) VALUES
  -- awaiting_payment
  ('awaiting_payment', 'placed', 'system'),
  ('awaiting_payment', 'placed', 'admin'),
  ('awaiting_payment', 'cancelled', 'customer'),
  ('awaiting_payment', 'cancelled', 'admin'),
  ('awaiting_payment', 'expired', 'system'),
  ('awaiting_payment', 'expired', 'admin'),
  -- placed
  ('placed', 'accepted', 'chef'),
  ('placed', 'accepted', 'admin'),
  ('placed', 'rejected', 'chef'),
  ('placed', 'rejected', 'admin'),
  ('placed', 'cancelled', 'customer'),
  ('placed', 'cancelled', 'admin'),
  ('placed', 'cancelled', 'system'),
  -- accepted
  ('accepted', 'preparing', 'chef'),
  ('accepted', 'preparing', 'admin'),
  ('accepted', 'cancelled', 'admin'),
  -- preparing
  ('preparing', 'ready_for_pickup', 'chef'),
  ('preparing', 'ready_for_pickup', 'admin'),
  ('preparing', 'cancelled', 'admin'),
  -- ready_for_pickup
  ('ready_for_pickup', 'out_for_delivery', 'chef'),
  ('ready_for_pickup', 'out_for_delivery', 'delivery_operator'),
  ('ready_for_pickup', 'out_for_delivery', 'admin'),
  ('ready_for_pickup', 'delivered', 'chef'),
  ('ready_for_pickup', 'delivered', 'delivery_operator'),
  ('ready_for_pickup', 'delivered', 'admin'),
  ('ready_for_pickup', 'cancelled', 'admin'),
  -- out_for_delivery
  ('out_for_delivery', 'delivered', 'delivery_operator'),
  ('out_for_delivery', 'delivered', 'chef'),
  ('out_for_delivery', 'delivered', 'admin'),
  ('out_for_delivery', 'delivery_failed', 'delivery_operator'),
  ('out_for_delivery', 'delivery_failed', 'admin'),
  -- delivered
  ('delivered', 'completed', 'system'),
  ('delivered', 'completed', 'customer'),
  ('delivered', 'completed', 'admin'),
  -- delivery_failed
  ('delivery_failed', 'out_for_delivery', 'delivery_operator'),
  ('delivery_failed', 'out_for_delivery', 'admin'),
  ('delivery_failed', 'cancelled', 'admin')
ON CONFLICT DO NOTHING;

-- 11. Order headers with server-computed integer paise breakdown.
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT NOT NULL UNIQUE CHECK (char_length(btrim(order_number)) >= 4),
  invoice_number TEXT UNIQUE CHECK (invoice_number IS NULL OR char_length(btrim(invoice_number)) >= 6),
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  kitchen_id UUID NOT NULL REFERENCES public.kitchens(id) ON DELETE RESTRICT,
  locality_id UUID NOT NULL REFERENCES public.localities(id) ON DELETE RESTRICT,
  schedule_id UUID NOT NULL REFERENCES public.menu_schedules(id) ON DELETE RESTRICT,
  delivery_address_snapshot JSONB NOT NULL CHECK (jsonb_typeof(delivery_address_snapshot) = 'object'),
  status public.order_status NOT NULL DEFAULT 'awaiting_payment',
  subtotal_paise BIGINT NOT NULL CHECK (subtotal_paise > 0),
  packaging_fee_paise BIGINT NOT NULL DEFAULT 0 CHECK (packaging_fee_paise >= 0),
  delivery_fee_paise BIGINT NOT NULL DEFAULT 0 CHECK (delivery_fee_paise >= 0),
  discount_paise BIGINT NOT NULL DEFAULT 0 CHECK (discount_paise >= 0 AND discount_paise <= subtotal_paise),
  food_tax_paise BIGINT NOT NULL DEFAULT 0 CHECK (food_tax_paise >= 0),
  delivery_tax_paise BIGINT NOT NULL DEFAULT 0 CHECK (delivery_tax_paise >= 0),
  grand_total_paise BIGINT NOT NULL CHECK (grand_total_paise > 0),
  platform_fee_paise BIGINT NOT NULL DEFAULT 0 CHECK (
    platform_fee_paise >= 0 AND platform_fee_paise <= subtotal_paise
  ),
  kitchen_net_paise BIGINT NOT NULL CHECK (kitchen_net_paise >= 0),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (char_length(btrim(idempotency_key)) BETWEEN 8 AND 128),
  placed_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  cancellation_reason TEXT CHECK (
    cancellation_reason IS NULL OR char_length(btrim(cancellation_reason)) <= 500
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_orders_grand_total_math CHECK (
    grand_total_paise =
      subtotal_paise + packaging_fee_paise + delivery_fee_paise - discount_paise + food_tax_paise + delivery_tax_paise
  ),
  CONSTRAINT chk_orders_kitchen_net_math CHECK (
    kitchen_net_paise = subtotal_paise - platform_fee_paise
  )
);

CREATE INDEX IF NOT EXISTS idx_orders_customer_created ON public.orders (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_kitchen_status_created ON public.orders (kitchen_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_locality_created ON public.orders (locality_id, created_at DESC);

-- 12. Authoritative order line items snapshotted at checkout.
CREATE TABLE IF NOT EXISTS public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  menu_schedule_item_id UUID NOT NULL REFERENCES public.menu_schedule_items(id) ON DELETE RESTRICT,
  menu_item_id UUID NOT NULL REFERENCES public.menu_items(id) ON DELETE RESTRICT,
  item_name_snapshot TEXT NOT NULL CHECK (char_length(btrim(item_name_snapshot)) BETWEEN 1 AND 100),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_paise BIGINT NOT NULL CHECK (unit_price_paise > 0),
  packaging_fee_paise BIGINT NOT NULL DEFAULT 0 CHECK (packaging_fee_paise >= 0),
  line_total_paise BIGINT NOT NULL CHECK (line_total_paise > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_order_items_line_total CHECK (
    line_total_paise = (unit_price_paise + packaging_fee_paise) * quantity
  )
);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON public.order_items (order_id);

-- 13. Append-only audit log of every order status change.
CREATE TABLE IF NOT EXISTS public.order_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  from_status public.order_status,
  to_status public.order_status NOT NULL,
  actor_id UUID REFERENCES public.profiles(id),
  actor_role public.state_machine_actor NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_status_history_order ON public.order_status_history (order_id, created_at);

-- 14. Append-only inventory reservation / release / commit movements (idempotent by reference_key).
CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  menu_schedule_item_id UUID NOT NULL REFERENCES public.menu_schedule_items(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('reserve', 'release', 'commit')),
  quantity_delta INTEGER NOT NULL CHECK (quantity_delta <> 0),
  reference_key TEXT NOT NULL UNIQUE CHECK (char_length(btrim(reference_key)) BETWEEN 8 AND 160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_inventory_movements_order_item_type UNIQUE (order_id, menu_schedule_item_id, movement_type)
);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_order ON public.inventory_movements (order_id);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_item ON public.inventory_movements (menu_schedule_item_id);

-- 15. Payment records supporting Stage-1 manual UPI verification and Stage-2 provider refs.
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  method_type public.payment_method_type NOT NULL,
  status public.manual_upi_status NOT NULL DEFAULT 'initiated',
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  submitted_utr TEXT CHECK (submitted_utr IS NULL OR submitted_utr ~ '^\d{12}$'),
  utr_submitted_at TIMESTAMPTZ,
  verified_by UUID REFERENCES public.profiles(id),
  verified_at TIMESTAMPTZ,
  verification_note TEXT CHECK (
    verification_note IS NULL OR char_length(btrim(verification_note)) <= 500
  ),
  verification_claimed_by UUID REFERENCES public.profiles(id),
  verification_claimed_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  provider_reference TEXT CHECK (
    provider_reference IS NULL OR char_length(btrim(provider_reference)) <= 200
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_payments_verified_requires_admin CHECK (
    status <> 'verified' OR verified_by IS NOT NULL
  )
);

-- Prevents duplicate/replay UTR submissions across non-rejected payment attempts.
CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_submitted_utr_active
  ON public.payments (submitted_utr)
  WHERE submitted_utr IS NOT NULL AND status <> 'rejected';

-- Ensures at most one active or verified payment exists per order at a time.
CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_one_active_per_order
  ON public.payments (order_id)
  WHERE status IN ('initiated', 'submitted', 'under_review', 'verified');

CREATE INDEX IF NOT EXISTS idx_payments_order_id ON public.payments (order_id);
CREATE INDEX IF NOT EXISTS idx_payments_verification_queue
  ON public.payments (status, utr_submitted_at)
  WHERE status IN ('submitted', 'under_review');

-- 16. Strictly manual 4-state refunds referencing order + verified payment.
CREATE TABLE IF NOT EXISTS public.refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  payment_id UUID NOT NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  reason_code TEXT NOT NULL CHECK (
    reason_code IN (
      'customer_cancelled',
      'chef_rejected',
      'item_unavailable',
      'quality_issue',
      'duplicate_payment',
      'delivery_failed',
      'other'
    )
  ),
  reason_note TEXT NOT NULL CHECK (char_length(btrim(reason_note)) BETWEEN 5 AND 500),
  status public.manual_refund_status NOT NULL DEFAULT 'requested',
  idempotency_key TEXT NOT NULL UNIQUE CHECK (char_length(btrim(idempotency_key)) BETWEEN 8 AND 128),
  requested_by UUID NOT NULL REFERENCES public.profiles(id),
  approved_by UUID REFERENCES public.profiles(id),
  approved_at TIMESTAMPTZ,
  processed_by UUID REFERENCES public.profiles(id),
  processed_at TIMESTAMPTZ,
  external_refund_reference TEXT CHECK (
    external_refund_reference IS NULL OR char_length(btrim(external_refund_reference)) BETWEEN 1 AND 120
  ),
  admin_notes TEXT CHECK (admin_notes IS NULL OR char_length(btrim(admin_notes)) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_refunds_approved_actor CHECK (status <> 'approved' OR approved_by IS NOT NULL),
  CONSTRAINT chk_refunds_processed_fields CHECK (
    status <> 'processed'
    OR (approved_by IS NOT NULL AND processed_by IS NOT NULL AND external_refund_reference IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_refunds_order_id ON public.refunds (order_id);
CREATE INDEX IF NOT EXISTS idx_refunds_payment_id ON public.refunds (payment_id);
CREATE INDEX IF NOT EXISTS idx_refunds_status_created ON public.refunds (status, created_at);

-- 17. Idempotent inbound webhook log (dormant in Stage 1, ready for Stage 2 gateways).
CREATE TABLE IF NOT EXISTS public.webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL CHECK (char_length(btrim(provider)) BETWEEN 2 AND 60),
  event_id TEXT NOT NULL CHECK (char_length(btrim(event_id)) BETWEEN 1 AND 200),
  event_type TEXT NOT NULL CHECK (char_length(btrim(event_type)) BETWEEN 1 AND 120),
  payload JSONB NOT NULL,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_webhook_events_provider_event UNIQUE (provider, event_id)
);

-- 18. Kitchen settlement payout batches.
CREATE TABLE IF NOT EXISTS public.kitchen_payouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kitchen_id UUID NOT NULL REFERENCES public.kitchens(id) ON DELETE RESTRICT,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  gross_paise BIGINT NOT NULL CHECK (gross_paise >= 0),
  commission_paise BIGINT NOT NULL CHECK (commission_paise >= 0),
  adjustments_paise BIGINT NOT NULL DEFAULT 0,
  net_payout_paise BIGINT NOT NULL CHECK (net_payout_paise >= 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'paid', 'cancelled')),
  utr_reference TEXT CHECK (utr_reference IS NULL OR char_length(btrim(utr_reference)) BETWEEN 4 AND 120),
  paid_by UUID REFERENCES public.profiles(id),
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_kitchen_payouts_period CHECK (period_start <= period_end),
  CONSTRAINT chk_kitchen_payouts_net_math CHECK (
    net_payout_paise = gross_paise - commission_paise + adjustments_paise
  )
);

CREATE INDEX IF NOT EXISTS idx_kitchen_payouts_kitchen ON public.kitchen_payouts (kitchen_id, period_start DESC);

-- 19. Orders settled in each kitchen payout (UNIQUE order_id prevents double payouts).
CREATE TABLE IF NOT EXISTS public.kitchen_payout_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payout_id UUID NOT NULL REFERENCES public.kitchen_payouts(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE RESTRICT,
  kitchen_net_paise BIGINT NOT NULL CHECK (kitchen_net_paise >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kitchen_payout_orders_payout ON public.kitchen_payout_orders (payout_id);

-- 20. Explicit admin payout adjustment entries.
CREATE TABLE IF NOT EXISTS public.kitchen_payout_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payout_id UUID NOT NULL REFERENCES public.kitchen_payouts(id) ON DELETE RESTRICT,
  kitchen_id UUID NOT NULL REFERENCES public.kitchens(id) ON DELETE RESTRICT,
  amount_paise BIGINT NOT NULL CHECK (amount_paise <> 0),
  reason TEXT NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 3 AND 500),
  created_by UUID NOT NULL REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kitchen_payout_adjustments_payout ON public.kitchen_payout_adjustments (payout_id);

-- 21. Transactional notification outbox supporting idempotent retries.
CREATE TABLE IF NOT EXISTS public.notification_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel TEXT NOT NULL CHECK (channel IN ('email', 'telegram', 'in_app', 'whatsapp')),
  recipient TEXT NOT NULL CHECK (char_length(btrim(recipient)) BETWEEN 1 AND 320),
  template_key TEXT NOT NULL CHECK (char_length(btrim(template_key)) BETWEEN 1 AND 120),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  idempotency_key TEXT NOT NULL UNIQUE CHECK (char_length(btrim(idempotency_key)) BETWEEN 8 AND 160),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'processing', 'sent', 'failed', 'dead_letter')
  ),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notification_outbox_dispatch
  ON public.notification_outbox (status, next_attempt_at)
  WHERE status IN ('pending', 'failed');

-- 22. Centralised database-driven runtime configurations (public vs restricted flags).
CREATE TABLE IF NOT EXISTS public.runtime_configs (
  key TEXT PRIMARY KEY CHECK (char_length(btrim(key)) BETWEEN 2 AND 120),
  value JSONB NOT NULL,
  is_public BOOLEAN NOT NULL DEFAULT false,
  updated_by UUID REFERENCES public.profiles(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 23. Immutable version audit log of runtime configuration edits.
CREATE TABLE IF NOT EXISTS public.runtime_config_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  config_key TEXT NOT NULL REFERENCES public.runtime_configs(key) ON DELETE RESTRICT,
  old_value JSONB,
  new_value JSONB NOT NULL,
  change_reason TEXT NOT NULL CHECK (char_length(btrim(change_reason)) BETWEEN 5 AND 300),
  changed_by UUID REFERENCES public.profiles(id),
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_runtime_config_versions_key ON public.runtime_config_versions (config_key, changed_at DESC);

-- 24. Append-only security & operational audit trail.
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id),
  actor_role TEXT NOT NULL CHECK (char_length(btrim(actor_role)) BETWEEN 1 AND 60),
  action TEXT NOT NULL CHECK (char_length(btrim(action)) BETWEEN 2 AND 120),
  entity_type TEXT NOT NULL CHECK (char_length(btrim(entity_type)) BETWEEN 2 AND 80),
  entity_id TEXT NOT NULL CHECK (char_length(btrim(entity_id)) BETWEEN 1 AND 120),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address INET,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs (entity_type, entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs (actor_id, created_at DESC);

-- 25. Gap-free Indian financial-year invoice sequence counters.
CREATE TABLE IF NOT EXISTS public.invoice_counters (
  financial_year TEXT PRIMARY KEY CHECK (financial_year ~ '^\d{4}-\d{2}$'),
  last_sequence BIGINT NOT NULL DEFAULT 0 CHECK (last_sequence >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 26. Append-only double-entry accounting journal headers.
CREATE TABLE IF NOT EXISTS public.ledger_journals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_type TEXT NOT NULL CHECK (char_length(btrim(reference_type)) BETWEEN 2 AND 80),
  reference_id UUID NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE CHECK (char_length(btrim(idempotency_key)) BETWEEN 8 AND 160),
  description TEXT NOT NULL CHECK (char_length(btrim(description)) BETWEEN 3 AND 300),
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ledger_journals_reference ON public.ledger_journals (reference_type, reference_id);

-- 27. Append-only balanced debit/credit entries across the 9 approved accounts.
CREATE TABLE IF NOT EXISTS public.ledger_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_id UUID NOT NULL REFERENCES public.ledger_journals(id) ON DELETE RESTRICT,
  account_code public.ledger_account_code NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('debit', 'credit')),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  kitchen_id UUID REFERENCES public.kitchens(id) ON DELETE RESTRICT,
  order_id UUID REFERENCES public.orders(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ledger_entries_journal ON public.ledger_entries (journal_id);
CREATE INDEX IF NOT EXISTS idx_ledger_entries_account ON public.ledger_entries (account_code, created_at);
CREATE INDEX IF NOT EXISTS idx_ledger_entries_kitchen ON public.ledger_entries (kitchen_id) WHERE kitchen_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ledger_entries_order ON public.ledger_entries (order_id) WHERE order_id IS NOT NULL;

-- Attach automatic updated_at maintenance triggers to mutable tables.
DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_user_roles_updated_at ON public.user_roles;
CREATE TRIGGER trg_user_roles_updated_at BEFORE UPDATE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_localities_updated_at ON public.localities;
CREATE TRIGGER trg_localities_updated_at BEFORE UPDATE ON public.localities
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_addresses_updated_at ON public.addresses;
CREATE TRIGGER trg_addresses_updated_at BEFORE UPDATE ON public.addresses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_kitchens_updated_at ON public.kitchens;
CREATE TRIGGER trg_kitchens_updated_at BEFORE UPDATE ON public.kitchens
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_chef_documents_updated_at ON public.chef_documents;
CREATE TRIGGER trg_chef_documents_updated_at BEFORE UPDATE ON public.chef_documents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_menu_items_updated_at ON public.menu_items;
CREATE TRIGGER trg_menu_items_updated_at BEFORE UPDATE ON public.menu_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_menu_schedules_updated_at ON public.menu_schedules;
CREATE TRIGGER trg_menu_schedules_updated_at BEFORE UPDATE ON public.menu_schedules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_menu_schedule_items_updated_at ON public.menu_schedule_items;
CREATE TRIGGER trg_menu_schedule_items_updated_at BEFORE UPDATE ON public.menu_schedule_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_orders_updated_at ON public.orders;
CREATE TRIGGER trg_orders_updated_at BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_payments_updated_at ON public.payments;
CREATE TRIGGER trg_payments_updated_at BEFORE UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_refunds_updated_at ON public.refunds;
CREATE TRIGGER trg_refunds_updated_at BEFORE UPDATE ON public.refunds
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_kitchen_payouts_updated_at ON public.kitchen_payouts;
CREATE TRIGGER trg_kitchen_payouts_updated_at BEFORE UPDATE ON public.kitchen_payouts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_notification_outbox_updated_at ON public.notification_outbox;
CREATE TRIGGER trg_notification_outbox_updated_at BEFORE UPDATE ON public.notification_outbox
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_runtime_configs_updated_at ON public.runtime_configs;
CREATE TRIGGER trg_runtime_configs_updated_at BEFORE UPDATE ON public.runtime_configs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_invoice_counters_updated_at ON public.invoice_counters;
CREATE TRIGGER trg_invoice_counters_updated_at BEFORE UPDATE ON public.invoice_counters
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
