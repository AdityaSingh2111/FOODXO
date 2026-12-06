-- 00024_audit_logs_retain_actor_id_on_user_delete.sql
-- Drops audit_logs_actor_id_fkey so auth.users -> profiles deletion succeeds for accounts without
-- business commitments while preserving immutable audit_logs rows and historical actor_id UUIDs.

ALTER TABLE public.audit_logs
  DROP CONSTRAINT IF EXISTS audit_logs_actor_id_fkey;

COMMENT ON COLUMN public.audit_logs.actor_id IS
  'Immutable actor UUID retained even if the referenced auth.users/profiles row is deleted; intentionally not FK-constrained because trg_audit_logs_immutable forbids ON DELETE updates/deletes.';
