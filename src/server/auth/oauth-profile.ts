// src/server/auth/oauth-profile.ts
// Server-only OAuth/PKCE display-name extraction and idempotent profile/customer-role provisioning.
import "server-only";

import { createServiceRoleClient } from "@/server/data/supabase/service";

export function normalizeDisplayName(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().slice(0, 100) : "";
}

/** Extracts a safe display name fallback from OAuth user metadata when `profiles.full_name` is empty. */
export function resolveOAuthDisplayName(metadata: unknown): string {
  if (typeof metadata !== "object" || metadata === null) {
    return "";
  }
  const record = metadata as Record<string, unknown>; // Safe: narrowed non-null metadata object.
  const directCandidates = [record.full_name, record.name];
  for (const candidate of directCandidates) {
    const normalized = normalizeDisplayName(candidate);
    if (normalized.length > 0) {
      return normalized;
    }
  }

  const givenName = normalizeDisplayName(record.given_name);
  const familyName = normalizeDisplayName(record.family_name);
  const combined = [givenName, familyName].filter((part) => part.length > 0).join(" ");
  return combined.slice(0, 100);
}

/**
 * Idempotent fallback ensuring Google OAuth or PKCE users have a `profiles` row and at least
 * a default `'customer'` role in `user_roles` even if `user_metadata` omitted optional fields.
 */
export async function ensureOAuthProfileAndCustomerRole(
  userId: string,
  metadata: unknown
): Promise<void> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return;
  }

  const svc = createServiceRoleClient();
  const displayName = resolveOAuthDisplayName(metadata);
  const { data: existingProfile, error: profileReadError } = await svc
    .from("profiles")
    .select("id, full_name")
    .eq("id", userId)
    .maybeSingle();

  if (profileReadError) {
    throw profileReadError;
  }

  if (!existingProfile) {
    const { error: upsertError } = await svc.from("profiles").upsert(
      {
        id: userId,
        full_name: displayName,
        is_active: true,
      },
      { onConflict: "id", ignoreDuplicates: true }
    );
    if (upsertError) {
      throw upsertError;
    }
  } else if (existingProfile.full_name.trim().length === 0 && displayName.length > 0) {
    // Backfill empty OAuth/signup profile names without overwriting user-edited names.
    const { error: updateError } = await svc
      .from("profiles")
      .update({ full_name: displayName })
      .eq("id", userId);
    if (updateError) {
      throw updateError;
    }
  }

  const { data: activeRoles, error: rolesReadError } = await svc
    .from("user_roles")
    .select("role")
    .eq("profile_id", userId)
    .is("revoked_at", null);

  if (rolesReadError) {
    throw rolesReadError;
  }

  if ((activeRoles ?? []).length === 0) {
    const { error: insertRoleError } = await svc.from("user_roles").insert({
      profile_id: userId,
      role: "customer",
    });
    // Ignore duplicate-key race (23505) if concurrent handle_auth_user_created populated the row.
    if (insertRoleError && insertRoleError.code !== "23505") {
      throw insertRoleError;
    }
  }
}
