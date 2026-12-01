// src/server/auth/session.ts
// Server-only authentication session helpers for PKCE/OAuth callback exchange, profile fallback, and MFA checks.
// Keeps Next.js App Router modules cleanly decoupled from src/server/data/** imports.
import "server-only";

import { redirect } from "next/navigation";

import { routes } from "@/config/routes";
import { sanitizeRedirectPath } from "@/lib/auth/safe-redirect";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";

import type { UserRole } from "@/server/auth/authorize";

export type PkceExchangeOutcome =
  { readonly ok: true; readonly requiresMfa: boolean } | { readonly ok: false };

export type ServerMfaStatus =
  | { readonly authenticated: false }
  | {
      readonly authenticated: true;
      readonly isAlreadyAal2: boolean;
      readonly verifiedTotpFactorId: string | null;
    };

export interface SessionUserSummary {
  readonly userId: string;
  readonly email: string | null;
}

export interface NavigationSessionSummary extends SessionUserSummary {
  readonly fullName: string | null;
  readonly roles: readonly UserRole[];
}

function normalizeDisplayName(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().slice(0, 100) : "";
}

function resolveOAuthDisplayName(metadata: unknown): string {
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
async function ensureOAuthProfileAndCustomerRole(userId: string, metadata: unknown): Promise<void> {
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

/**
 * Exchanges a one-time PKCE / OAuth callback `code` for an SSR session cookie, runs idempotent
 * profile/role provisioning fallback, and determines whether `aal2` MFA step-up is needed.
 */
export async function exchangePkceCodeAndCheckAal(code: string): Promise<PkceExchangeOutcome> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    return { ok: false };
  }

  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return { ok: false };
  }

  try {
    await ensureOAuthProfileAndCustomerRole(userData.user.id, userData.user.user_metadata);
  } catch {
    return { ok: false };
  }

  const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const requiresMfa = aalData?.nextLevel === "aal2" && aalData.currentLevel !== "aal2";

  return { ok: true, requiresMfa };
}

/**
 * Inspects the active caller session via `auth.getUser()`, current assurance level,
 * and verified TOTP factors without querying role/business tables unnecessarily.
 */
export async function getServerMfaStatus(): Promise<ServerMfaStatus> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return { authenticated: false };
  }

  const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const isAlreadyAal2 = aalData?.currentLevel === "aal2";

  const { data: factorsData } = await supabase.auth.mfa.listFactors();
  const verifiedTotp =
    factorsData?.totp.find((factor) => factor.status === "verified") ??
    factorsData?.all.find(
      (factor) => factor.factor_type === "totp" && factor.status === "verified"
    ) ??
    null;

  return {
    authenticated: true,
    isAlreadyAal2,
    verifiedTotpFactorId: verifiedTotp?.id ?? null,
  };
}

/**
 * Reads the authenticated user from SSR cookies cleanly, returning `null` if unauthenticated
 * or when public Supabase env vars are unavailable.
 */
export async function getOptionalSessionUser(): Promise<SessionUserSummary | null> {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error || !user) {
      return null;
    }
    return {
      userId: user.id,
      email: user.email ?? null,
    };
  } catch {
    return null;
  }
}

/**
 * Reads optional authenticated user identity along with active live-DB roles
 * (`customer`, `chef`, `admin`) so top navigation can surface portal switchers cleanly.
 */
export async function getOptionalNavigationSession(): Promise<NavigationSessionSummary | null> {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error || !user) {
      return null;
    }

    const [rolesResult, profileResult] = await Promise.all([
      supabase.from("user_roles").select("role").eq("profile_id", user.id).is("revoked_at", null),
      supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    ]);

    const roles = (rolesResult.data ?? []).map((row) => row.role);
    const dbFullName = normalizeDisplayName(profileResult.data?.full_name);
    // Display-only fallback when profile row is empty or still provisioning; roles remain DB-only.
    const resolvedFullName =
      dbFullName.length > 0 ? dbFullName : resolveOAuthDisplayName(user.user_metadata);

    return {
      userId: user.id,
      email: user.email ?? null,
      fullName: resolvedFullName.length > 0 ? resolvedFullName : null,
      roles,
    };
  } catch {
    return null;
  }
}

/**
 * Enforces an authenticated SSR session on protected customer pages, redirecting cleanly
 * to `routes.auth.login?next=...` using open-redirect sanitization when unauthenticated.
 */
export async function requireAuthenticatedUser(loginNextPath: string): Promise<SessionUserSummary> {
  const user = await getOptionalSessionUser();
  if (!user) {
    const safeNext = sanitizeRedirectPath(loginNextPath, routes.public.home);
    redirect(`${routes.auth.login}?next=${encodeURIComponent(safeNext)}`);
  }
  return user;
}
