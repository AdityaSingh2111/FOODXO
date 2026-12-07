// src/server/auth/authorize.ts
// Authoritative live-database authentication, RBAC role check, and admin aal2 MFA guard.
// Never uses getSession() or JWT user_metadata for permission decisions.
import "server-only";

import { cache } from "react";

import { AppError } from "@/lib/errors/app-error";
import { getRequestVerifiedAuthUser } from "@/server/auth/verified-user";
import { mapPostgresError } from "@/server/data/pg-error";
import { createServerSupabaseClient } from "@/server/data/supabase/server";

import type { Enums } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export type UserRole = Enums<"user_role">;
export type AuthAssuranceLevel = "aal1" | "aal2" | null;

export interface AuthorizedActor {
  readonly userId: string;
  readonly fullName: string | null;
  readonly phoneE164: string | null;
  readonly roles: readonly UserRole[];
  readonly aal: AuthAssuranceLevel;
}

export interface AuthorizeOptions {
  /** Required active role stored in live `public.user_roles` (`revoked_at IS NULL`). */
  readonly requiredRole?: UserRole | undefined;
  /** Enforces `aal2` MFA assurance explicitly (automatically enforced when `requiredRole === "admin"`). */
  readonly requireAdminAal2?: boolean | undefined;
  /** Optional injected Supabase client (defaults to request-scoped SSR client). */
  readonly client?: TypedSupabaseClient | undefined;
  /** Bypasses per-request `React.cache()` memoization when a fresh live-DB re-check is needed. */
  readonly bypassCache?: boolean | undefined;
}

async function resolveLiveAuthorizedActor(
  client: TypedSupabaseClient,
  bypassCache?: boolean
): Promise<AuthorizedActor> {
  const { user, failed } = await getRequestVerifiedAuthUser(client, { bypassCache });
  if (failed || !user) {
    throw new AppError("UNAUTHORIZED", "Authentication required.");
  }

  const userId = user.id;

  // Profile status, active roles, and authenticator assurance depend only on userId and run in parallel.
  const [profileRes, rolesRes, aalRes] = await Promise.all([
    client
      .from("profiles")
      .select("id, full_name, phone_e164, is_active")
      .eq("id", userId)
      .maybeSingle(),
    client.from("user_roles").select("role").eq("profile_id", userId).is("revoked_at", null),
    client.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);

  if (profileRes.error) {
    throw mapPostgresError(profileRes.error, "Unable to verify account status.");
  }

  const profile = profileRes.data;
  if (!profile || profile.is_active !== true) {
    throw new AppError("FORBIDDEN", "Account is inactive or unavailable.");
  }

  if (rolesRes.error) {
    throw mapPostgresError(rolesRes.error, "Unable to verify assigned roles.");
  }

  if (aalRes.error) {
    throw new AppError("UNAUTHORIZED", "Unable to verify session authentication assurance level.");
  }

  const roles: UserRole[] = (rolesRes.data ?? []).map((row) => row.role);
  const currentLevel = aalRes.data?.currentLevel;
  const aal: AuthAssuranceLevel =
    currentLevel === "aal2" ? "aal2" : currentLevel === "aal1" ? "aal1" : null;
  const normalizedFullName = profile.full_name.trim().length > 0 ? profile.full_name : null;

  return {
    userId,
    fullName: normalizedFullName,
    phoneE164: profile.phone_e164,
    roles,
    aal,
  };
}

const getRequestAuthorizedActorCached = cache((client: TypedSupabaseClient) =>
  resolveLiveAuthorizedActor(client, false)
);

/**
 * Authenticates the caller via `auth.getUser()`, verifies live `profiles.is_active` and
 * `user_roles`, and enforces `aal2` MFA verification for administrative operations.
 * Base identity verification is memoized per React server request via `React.cache()`, while
 * option-specific role and `aal2` checks are evaluated on every invocation.
 */
export async function authorize(options?: AuthorizeOptions): Promise<AuthorizedActor> {
  const client = options?.client ?? (await createServerSupabaseClient());
  const actor = options?.bypassCache
    ? await resolveLiveAuthorizedActor(client, true)
    : await getRequestAuthorizedActorCached(client);

  if (options?.requiredRole && !actor.roles.includes(options.requiredRole)) {
    throw new AppError("FORBIDDEN", "Insufficient role permissions for this operation.");
  }

  const requiresAal2 = options?.requiredRole === "admin" || options?.requireAdminAal2 === true;
  if (requiresAal2 && actor.aal !== "aal2") {
    throw new AppError(
      "MFA_REQUIRED",
      "Multi-factor authentication (aal2) verification is required for this operation."
    );
  }

  return actor;
}
