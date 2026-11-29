// src/server/auth/session.ts
// Server-only authentication session helpers for PKCE callback exchange, page auth gates, and MFA inspection.
// Keeps Next.js App Router modules cleanly decoupled from src/server/data/** imports.
import "server-only";

import { redirect } from "next/navigation";

import { routes } from "@/config/routes";
import { sanitizeRedirectPath } from "@/lib/auth/safe-redirect";
import { createServerSupabaseClient } from "@/server/data/supabase/server";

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

/**
 * Exchanges a one-time PKCE callback `code` for an SSR session cookie and determines
 * whether the signed-in account must step up to `aal2` MFA.
 */
export async function exchangePkceCodeAndCheckAal(code: string): Promise<PkceExchangeOutcome> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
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
