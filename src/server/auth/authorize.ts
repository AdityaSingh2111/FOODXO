// src/server/auth/authorize.ts
// Authoritative live-database authentication, RBAC role check, and admin aal2 MFA guard.
// Never uses getSession() or JWT user_metadata for permission decisions.
import "server-only";

import { AppError } from "@/lib/errors/app-error";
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
}

/**
 * Authenticates the caller via `auth.getUser()`, verifies live `profiles.is_active` and
 * `user_roles`, and enforces `aal2` MFA verification for administrative operations.
 */
export async function authorize(options?: AuthorizeOptions): Promise<AuthorizedActor> {
  const client = options?.client ?? (await createServerSupabaseClient());

  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) {
    throw new AppError("UNAUTHORIZED", "Authentication required.");
  }

  const userId = userData.user.id;

  const { data: profile, error: profileError } = await client
    .from("profiles")
    .select("id, full_name, phone_e164, is_active")
    .eq("id", userId)
    .maybeSingle();

  if (profileError) {
    throw mapPostgresError(profileError, "Unable to verify account status.");
  }

  if (!profile || profile.is_active !== true) {
    throw new AppError("FORBIDDEN", "Account is inactive or unavailable.");
  }

  const { data: roleRows, error: rolesError } = await client
    .from("user_roles")
    .select("role")
    .eq("profile_id", userId)
    .is("revoked_at", null);

  if (rolesError) {
    throw mapPostgresError(rolesError, "Unable to verify assigned roles.");
  }

  const roles: UserRole[] = (roleRows ?? []).map((row) => row.role);

  if (options?.requiredRole && !roles.includes(options.requiredRole)) {
    throw new AppError("FORBIDDEN", "Insufficient role permissions for this operation.");
  }

  const { data: aalData, error: aalError } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aalError) {
    throw new AppError("UNAUTHORIZED", "Unable to verify session authentication assurance level.");
  }

  const aal: AuthAssuranceLevel =
    aalData?.currentLevel === "aal2" ? "aal2" : aalData?.currentLevel === "aal1" ? "aal1" : null;

  const requiresAal2 = options?.requiredRole === "admin" || options?.requireAdminAal2 === true;
  if (requiresAal2 && aal !== "aal2") {
    throw new AppError(
      "MFA_REQUIRED",
      "Multi-factor authentication (aal2) verification is required for this operation."
    );
  }

  const normalizedFullName = profile.full_name.trim().length > 0 ? profile.full_name : null;

  return {
    userId,
    fullName: normalizedFullName,
    phoneE164: profile.phone_e164,
    roles,
    aal,
  };
}
