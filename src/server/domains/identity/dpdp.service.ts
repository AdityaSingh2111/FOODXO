// src/server/domains/identity/dpdp.service.ts
// DPDP Act 2023 personal-data JSON export and verified self-serve account deletion workflows.
import "server-only";

import { AppError } from "@/lib/errors/app-error";
import { accountDeletionRequestSchema } from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import {
  collectUserPersonalDataExport,
  hasActiveCommitmentsForUser,
  insertAuditLog,
  updateProfileDeletionRequest,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { enforceActionRateLimit } from "@/server/security/rate-limit";

import type { Json } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

async function writeAuditBestEffort(
  entry: {
    readonly actorId: string;
    readonly action: string;
    readonly metadata?: NonNullable<Json> | undefined;
  },
  auditClient?: TypedSupabaseClient
): Promise<void> {
  try {
    const svc = auditClient ?? createServiceRoleClient();
    await insertAuditLog(svc, {
      actorId: entry.actorId,
      actorRole: "customer",
      action: entry.action,
      entityType: "profiles",
      entityId: entry.actorId,
      metadata: entry.metadata,
    });
  } catch {
    // Graceful no-op in tests or environments without service role configured.
  }
}

/** Exports authenticated user's own DPDP personal data JSON bundle and appends an audit entry. */
export async function exportCallerPersonalData(
  client?: TypedSupabaseClient,
  auditClient?: TypedSupabaseClient
) {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  await enforceActionRateLimit(
    { key: `dpdp:export:user:${actor.userId}`, limit: 3, windowSeconds: 3600 },
    "Personal data export is limited to 3 downloads per hour."
  );

  const [userRes, dataBundle] = await Promise.all([
    db.auth.getUser(),
    collectUserPersonalDataExport(db, actor.userId),
  ]);

  await writeAuditBestEffort(
    { actorId: actor.userId, action: "user.dpdp.data_exported" },
    auditClient
  );

  return {
    exportedAt: new Date().toISOString(),
    schemaVersion: "dpdp-2023-v1",
    account: { userId: actor.userId, email: userRes.data.user?.email ?? null },
    ...dataBundle,
  };
}

/** Requests self-serve account deactivation after verifying no active orders/subscriptions exist. */
export async function requestCallerAccountDeletion(
  input: unknown,
  client?: TypedSupabaseClient,
  auditClient?: TypedSupabaseClient
): Promise<{ readonly deletionRequestedAt: string }> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  await enforceActionRateLimit(
    { key: `dpdp:delete:user:${actor.userId}`, limit: 3, windowSeconds: 3600 },
    "Too many deletion requests. Please wait before trying again."
  );

  const parsed = accountDeletionRequestSchema.parse(input);
  const safeReason = parsed.reason ? parsed.reason.slice(0, 300) : null;
  const commitments = await hasActiveCommitmentsForUser(db, actor.userId);
  if (commitments.hasActiveOrders || commitments.hasActiveSubscriptions) {
    throw new AppError(
      "CONFLICT",
      "Please complete or cancel active orders and tiffin subscriptions before requesting account deletion."
    );
  }

  const requestedAt = new Date().toISOString();
  await updateProfileDeletionRequest(db, actor.userId, {
    deletionRequestedAt: requestedAt,
    deletionReason: safeReason,
  });
  await writeAuditBestEffort(
    {
      actorId: actor.userId,
      action: "user.dpdp.deletion_requested",
      metadata: { hasReason: Boolean(safeReason) },
    },
    auditClient
  );

  return { deletionRequestedAt: requestedAt };
}

/** Cancels a pending self-serve DPDP account deletion request. */
export async function cancelCallerAccountDeletion(
  client?: TypedSupabaseClient,
  auditClient?: TypedSupabaseClient
): Promise<void> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  await updateProfileDeletionRequest(db, actor.userId, {
    deletionRequestedAt: null,
    deletionReason: null,
  });
  await writeAuditBestEffort(
    { actorId: actor.userId, action: "user.dpdp.deletion_cancelled" },
    auditClient
  );
}
