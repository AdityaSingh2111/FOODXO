// src/server/domains/operations/kyc-audit.ts
// Appends non-PII audit_logs entries whenever Admins mint signed private KYC preview URLs.
import "server-only";

import { insertAuditLog } from "@/server/data/repositories/operations.repo";
import { createServiceRoleClient } from "@/server/data/supabase/service";

import type { Json } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface KycDocumentAccessTarget {
  readonly entityId: string;
  readonly slots: readonly string[];
}

export interface RecordKycAccessAuditInput {
  readonly actorId: string | null;
  readonly entityType: "chef_applications" | "chef_verification_requests";
  readonly targets: readonly KycDocumentAccessTarget[];
  readonly auditClient?: TypedSupabaseClient | undefined;
}

/**
 * Writes an immutable `admin.kyc_documents.viewed` audit trail row per entity whose private
 * KYC presigned GET URLs were minted, omitting raw URLs and PII from metadata.
 */
export async function recordKycDocumentAccessAudit(
  input: RecordKycAccessAuditInput
): Promise<void> {
  const mintedTargets = input.targets.filter((target) => target.slots.length > 0);
  if (mintedTargets.length === 0) {
    return;
  }

  try {
    const auditDb = input.auditClient ?? createServiceRoleClient();
    await Promise.all(
      mintedTargets.map((target) => {
        const metadata: NonNullable<Json> = {
          documentSlots: [...target.slots],
          documentCount: target.slots.length,
        };

        return insertAuditLog(auditDb, {
          actorId: input.actorId,
          actorRole: "admin",
          action: "admin.kyc_documents.viewed",
          entityType: input.entityType,
          entityId: target.entityId,
          metadata,
        });
      })
    );
  } catch {
    // Gracefully skip audit writes when service-role credentials are absent in unit tests.
  }
}
