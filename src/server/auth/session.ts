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
  readonly roles: readonly UserRole[];
}

function resolveOAuthDisplayName(metadata: unknown): string {
  if (typeof metadata !== "object" || metadata === null) {
    return "";
  }
  const record = metadata as Record<string, unknown>; // Safe: narrowed non-null metadata object.
  const rawName =
    typeof record.full_name === "string"
      ? record.full_name
      : typeof record.name === "string"
        ? record.name
        : "";
  return rawName.trim().slice(0, 100);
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
  const { data: existingProfile, error: profileReadError } = await svc
    .from("profiles")
    .select("id")
    .eq("id", userId)
    .maybeSingle();

  if (profileReadError) {
    throw profileReadError;
  }

  if (!existingProfile) {
    const { error: upsertError } = await svc.from("profiles").upsert(
      {
        id: userId,
        full_name: resolveOAuthDisplayName(metadata),
        is_active: true,
      },
      { onConflict: "id", ignoreDuplicates: true }
    );
    if (upsertError) {
      throw upsertError;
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

    const { data: roleRows } = await supabase
      .from("user_roles")
      .select("role")
      .eq("profile_id", user.id)
      .is("revoked_at", null);

    const roles = (roleRows ?? []).map((row) => row.role);

    return {
      userId: user.id,
      email: user.email ?? null,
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
