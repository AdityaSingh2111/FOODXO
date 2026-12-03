-- 00016_notifications_and_preferences.sql
-- Notification center, user notification preferences, 31-C2 push/broadcast schema, RLS, Realtime, and RPCs.

-- 1. Core tables
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('order', 'subscription', 'payment', 'refund', 'partner', 'admin', 'marketing', 'system')),
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  body TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 600),
  action_url TEXT CHECK (action_url IS NULL OR (char_length(btrim(action_url)) BETWEEN 1 AND 250 AND (action_url = '/' OR action_url ~ '^/[^/]'))),
  dedupe_key TEXT CHECK (dedupe_key IS NULL OR (char_length(btrim(dedupe_key)) BETWEEN 1 AND 160)),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_notifications_user_dedupe UNIQUE (user_id, dedupe_key)
);

CREATE TABLE IF NOT EXISTS public.notification_preferences (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  in_app_enabled BOOLEAN NOT NULL DEFAULT true,
  email_enabled BOOLEAN NOT NULL DEFAULT true,
  push_enabled BOOLEAN NOT NULL DEFAULT false,
  order_updates BOOLEAN NOT NULL DEFAULT true,
  subscription_updates BOOLEAN NOT NULL DEFAULT true,
  marketing_opt_in BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE CHECK (char_length(btrim(endpoint)) BETWEEN 16 AND 2048),
  p256dh TEXT NOT NULL CHECK (char_length(btrim(p256dh)) BETWEEN 16 AND 512),
  auth TEXT NOT NULL CHECK (char_length(btrim(auth)) BETWEEN 8 AND 256),
  user_agent TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.broadcast_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  body TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 600),
  action_url TEXT CHECK (action_url IS NULL OR (char_length(btrim(action_url)) BETWEEN 1 AND 250 AND (action_url = '/' OR action_url ~ '^/[^/]'))),
  audience_segment TEXT NOT NULL CHECK (char_length(btrim(audience_segment)) BETWEEN 1 AND 80),
  audience_locality_id UUID REFERENCES public.localities(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sending', 'sent', 'failed')),
  target_count INTEGER NOT NULL DEFAULT 0 CHECK (target_count >= 0),
  sent_count INTEGER NOT NULL DEFAULT 0 CHECK (sent_count >= 0),
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Hot & partial indexes
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON public.notifications (user_id, created_at DESC)
  WHERE read_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_user_recent
  ON public.notifications (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_active
  ON public.push_subscriptions (user_id)
  WHERE is_active = true;

-- 3. Sensitive-column guard on notifications (owners may only set read_at)
CREATE OR REPLACE FUNCTION public.guard_notification_read_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin_aal2() THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id
      OR NEW.category IS DISTINCT FROM OLD.category
      OR NEW.title IS DISTINCT FROM OLD.title
      OR NEW.body IS DISTINCT FROM OLD.body
      OR NEW.action_url IS DISTINCT FROM OLD.action_url
      OR NEW.dedupe_key IS DISTINCT FROM OLD.dedupe_key
      OR NEW.metadata IS DISTINCT FROM OLD.metadata
      OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Only read_at may be modified on notifications'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notifications_guard_update ON public.notifications;
CREATE TRIGGER trg_notifications_guard_update
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.guard_notification_read_update();

DROP TRIGGER IF EXISTS trg_notification_preferences_updated_at ON public.notification_preferences;
CREATE TRIGGER trg_notification_preferences_updated_at
  BEFORE UPDATE ON public.notification_preferences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Row Level Security
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.broadcast_campaigns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notifications_select_owner_or_admin ON public.notifications;
CREATE POLICY notifications_select_owner_or_admin ON public.notifications
  FOR SELECT TO authenticated
  USING ((auth.uid() = user_id AND public.is_active_user()) OR public.is_admin_aal2());

DROP POLICY IF EXISTS notifications_update_owner_or_admin ON public.notifications;
CREATE POLICY notifications_update_owner_or_admin ON public.notifications
  FOR UPDATE TO authenticated
  USING ((auth.uid() = user_id AND public.is_active_user()) OR public.is_admin_aal2())
  WITH CHECK ((auth.uid() = user_id AND public.is_active_user()) OR public.is_admin_aal2());

DROP POLICY IF EXISTS notification_preferences_select_owner_or_admin ON public.notification_preferences;
CREATE POLICY notification_preferences_select_owner_or_admin ON public.notification_preferences
  FOR SELECT TO authenticated
  USING ((auth.uid() = user_id AND public.is_active_user()) OR public.is_admin_aal2());

DROP POLICY IF EXISTS notification_preferences_insert_owner_or_admin ON public.notification_preferences;
CREATE POLICY notification_preferences_insert_owner_or_admin ON public.notification_preferences
  FOR INSERT TO authenticated
  WITH CHECK ((auth.uid() = user_id AND public.is_active_user()) OR public.is_admin_aal2());

DROP POLICY IF EXISTS notification_preferences_update_owner_or_admin ON public.notification_preferences;
CREATE POLICY notification_preferences_update_owner_or_admin ON public.notification_preferences
  FOR UPDATE TO authenticated
  USING ((auth.uid() = user_id AND public.is_active_user()) OR public.is_admin_aal2())
  WITH CHECK ((auth.uid() = user_id AND public.is_active_user()) OR public.is_admin_aal2());

DROP POLICY IF EXISTS push_subscriptions_select_owner_or_admin ON public.push_subscriptions;
CREATE POLICY push_subscriptions_select_owner_or_admin ON public.push_subscriptions
  FOR SELECT TO authenticated
  USING ((auth.uid() = user_id AND public.is_active_user()) OR public.is_admin_aal2());

DROP POLICY IF EXISTS push_subscriptions_insert_owner_or_admin ON public.push_subscriptions;
CREATE POLICY push_subscriptions_insert_owner_or_admin ON public.push_subscriptions
  FOR INSERT TO authenticated
  WITH CHECK ((auth.uid() = user_id AND public.is_active_user()) OR public.is_admin_aal2());

DROP POLICY IF EXISTS push_subscriptions_update_owner_or_admin ON public.push_subscriptions;
CREATE POLICY push_subscriptions_update_owner_or_admin ON public.push_subscriptions
  FOR UPDATE TO authenticated
  USING ((auth.uid() = user_id AND public.is_active_user()) OR public.is_admin_aal2())
  WITH CHECK ((auth.uid() = user_id AND public.is_active_user()) OR public.is_admin_aal2());

DROP POLICY IF EXISTS push_subscriptions_delete_owner_or_admin ON public.push_subscriptions;
CREATE POLICY push_subscriptions_delete_owner_or_admin ON public.push_subscriptions
  FOR DELETE TO authenticated
  USING ((auth.uid() = user_id AND public.is_active_user()) OR public.is_admin_aal2());

DROP POLICY IF EXISTS broadcast_campaigns_admin_only ON public.broadcast_campaigns;
CREATE POLICY broadcast_campaigns_admin_only ON public.broadcast_campaigns
  FOR ALL TO authenticated
  USING (public.is_admin_aal2())
  WITH CHECK (public.is_admin_aal2());

-- 5. Realtime publication & Read-state RPCs
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
    AND NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notifications'
    ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.mark_notification_read(p_notification_id UUID)
RETURNS public.notifications LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_row public.notifications%ROWTYPE;
BEGIN
  IF NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Active user authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE public.notifications
  SET read_at = COALESCE(read_at, now())
  WHERE id = p_notification_id AND user_id = auth.uid()
  RETURNING * INTO v_row;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Notification not found or inaccessible' USING ERRCODE = 'no_data_found';
  END IF;
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_all_notifications_read()
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_updated INTEGER := 0;
BEGIN
  IF NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Active user authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE public.notifications
  SET read_at = now()
  WHERE user_id = auth.uid() AND read_at IS NULL;
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_notification_read(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mark_all_notifications_read() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_notification_read(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mark_all_notifications_read() TO authenticated, service_role;
