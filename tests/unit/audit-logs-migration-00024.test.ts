// tests/unit/audit-logs-migration-00024.test.ts
// Regression tests verifying 00024 drops audit_logs_actor_id_fkey while preserving immutability and RLS.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const MIGRATION_00024_PATH = resolve(
  process.cwd(),
  "supabase/migrations/00024_audit_logs_retain_actor_id_on_user_delete.sql"
);

const MIGRATION_00003_PATH = resolve(
  process.cwd(),
  "supabase/migrations/00003_triggers_and_guards.sql"
);

const MIGRATION_00004_PATH = resolve(
  process.cwd(),
  "supabase/migrations/00004_rls_and_auth_helpers.sql"
);

describe("00024 audit_logs actor_id retention on user delete", () => {
  it("drops audit_logs_actor_id_fkey idempotently without adding ON DELETE CASCADE or SET NULL", () => {
    const sql = readFileSync(MIGRATION_00024_PATH, "utf8");

    expect(sql).toMatch(/ALTER TABLE\s+public\.audit_logs/i);
    expect(sql).toMatch(/DROP CONSTRAINT IF EXISTS\s+audit_logs_actor_id_fkey/i);
    expect(sql).not.toMatch(/ON DELETE\s+(CASCADE|SET NULL)/i);
    expect(sql).not.toMatch(/DISABLE TRIGGER|DROP TRIGGER/i);
  });

  it("keeps audit_logs immutability trigger and RLS policies intact", () => {
    const triggersSql = readFileSync(MIGRATION_00003_PATH, "utf8");
    const rlsSql = readFileSync(MIGRATION_00004_PATH, "utf8");

    expect(triggersSql).toMatch(/CREATE TRIGGER\s+trg_audit_logs_immutable/i);
    expect(rlsSql).toMatch(/ALTER TABLE\s+public\.audit_logs\s+ENABLE ROW LEVEL SECURITY/i);
    expect(rlsSql).toMatch(/CREATE POLICY\s+audit_logs_select_admin\s+ON\s+public\.audit_logs/i);
  });
});
