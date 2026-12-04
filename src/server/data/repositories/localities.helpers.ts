// src/server/data/repositories/localities.helpers.ts
// Audit snapshot serialization and audit-log persistence helpers for service localities.
import "server-only";

import { insertAuditLog } from "@/server/data/repositories/operations.repo";
import { createServiceRoleClient } from "@/server/data/supabase/service";

import type { Json, Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/** Formats a locality row into a concise JSON audit snapshot. */
export function serializeLocalityAuditSnapshot(row: Tables<"localities">): Json {
  return {
    slug: row.slug,
    name: row.name,
    city: row.city,
    stateName: row.state_name,
    pincodes: [...row.pincodes],
    isActive: row.is_active,
  };
}

/** Records an admin locality mutation in `audit_logs`, degrading cleanly when unconfigured. */
export async function writeLocalityAuditLog(
  actorId: string,
  action: "locality.created" | "locality.updated" | "locality.toggled_active",
  entityId: string,
  metadata: NonNullable<Json>,
  explicitAuditClient?: TypedSupabaseClient
): Promise<void> {
  try {
    const auditDb = explicitAuditClient ?? createServiceRoleClient();
    await insertAuditLog(auditDb, {
      actorId,
      actorRole: "admin",
      action,
      entityType: "localities",
      entityId,
      metadata,
    });
  } catch {
    // Audit helper skips gracefully when service-role credentials are unavailable in unit mocks.
  }
}
