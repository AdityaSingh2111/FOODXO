-- 00026_push_dispatch_dedupes.sql
-- Idempotency ledger for Web Push dispatches keyed by (user_id, dedupe_key).

CREATE TABLE IF NOT EXISTS public.push_dispatch_dedupes (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  dedupe_key TEXT NOT NULL CHECK (char_length(btrim(dedupe_key)) BETWEEN 1 AND 160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, dedupe_key)
);

ALTER TABLE public.push_dispatch_dedupes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS push_dispatch_dedupes_select_admin ON public.push_dispatch_dedupes;
CREATE POLICY push_dispatch_dedupes_select_admin ON public.push_dispatch_dedupes
  FOR SELECT TO authenticated
  USING (public.is_admin_aal2());
