// src/server/auth/session.ts
// Server-only session helpers with React.cache() request memoization, getClaims() read-only identity, and live getUser() guards.
import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";

import { routes } from "@/config/routes";
import { sanitizeRedirectPath } from "@/lib/auth/safe-redirect";
import {
  ensureOAuthProfileAndCustomerRole,
  normalizeDisplayName,
  resolveOAuthDisplayName,
} from "@/server/auth/oauth-profile";
import { getRequestVerifiedAuthUser } from "@/server/auth/verified-user";
import { createServerSupabaseClient } from "@/server/data/supabase/server";

import type { UserRole } from "@/server/auth/authorize";
import type { EmailOtpType } from "@supabase/supabase-js";

export type PkceExchangeOutcome =
  { readonly ok: true; readonly requiresMfa: boolean } | { readonly ok: false };

async function finalizeVerifiedCallbackSession(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>
): Promise<PkceExchangeOutcome> {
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

interface VerifiedSessionClaims extends SessionUserSummary {
  readonly userMetadata: unknown;
}

const getRequestServerClient = cache(() => createServerSupabaseClient());

const getOptionalClaimsAndClient = cache(
  async (): Promise<{
    readonly supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>;
    readonly claims: VerifiedSessionClaims;
  } | null> => {
    try {
      const supabase = await getRequestServerClient();
      const { data, error } = await supabase.auth.getClaims();
      const claims = data?.claims;
      if (error || !claims || typeof claims.sub !== "string" || claims.sub.length === 0) {
        return null;
      }
      return {
        supabase,
        claims: {
          userId: claims.sub,
          email: typeof claims.email === "string" && claims.email.length > 0 ? claims.email : null,
          userMetadata: claims.user_metadata,
        },
      };
    } catch {
      return null;
    }
  }
);

const getVerifiedRequestUser = cache(async (): Promise<SessionUserSummary | null> => {
  try {
    const supabase = await getRequestServerClient();
    const { user, failed } = await getRequestVerifiedAuthUser(supabase);
    if (failed || !user) {
      return null;
    }
    return {
      userId: user.id,
      email: user.email ?? null,
    };
  } catch {
    return null;
  }
});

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

  return finalizeVerifiedCallbackSession(supabase);
}

/**
 * Verifies a cross-device / in-app-browser email `token_hash` + `type` OTP link via
 * `supabase.auth.verifyOtp()`, provisions customer profile/role, and evaluates AAL2 MFA step-up.
 */
export async function verifyEmailOtpAndCheckAal(
  tokenHash: string,
  type: EmailOtpType
): Promise<PkceExchangeOutcome> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type,
  });

  if (error) {
    return { ok: false };
  }

  return finalizeVerifiedCallbackSession(supabase);
}

/**
 * Returns the live verified user (`auth.getUser()`, never claims-only) or `null` when unauthenticated.
 */
export async function getVerifiedSessionUser(): Promise<SessionUserSummary | null> {
  return getVerifiedRequestUser();
}

/**
 * Verifies an active authenticated user via live `auth.getUser()` (never claims-only).
 */
export async function hasVerifiedSessionUser(): Promise<boolean> {
  const user = await getVerifiedSessionUser();
  return Boolean(user);
}

/**
 * Inspects the active caller session via `auth.getUser()`, current assurance level,
 * and verified TOTP factors without querying role/business tables unnecessarily.
 */
export async function getServerMfaStatus(): Promise<ServerMfaStatus> {
  const supabase = await createServerSupabaseClient();
  const { user, failed } = await getRequestVerifiedAuthUser(supabase);

  if (failed || !user) {
    return { authenticated: false };
  }

  const [{ data: aalData }, { data: factorsData }] = await Promise.all([
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    supabase.auth.mfa.listFactors(),
  ]);
  const isAlreadyAal2 = aalData?.currentLevel === "aal2";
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
 * Reads read-only SSR identity via `supabase.auth.getClaims()` memoized per-request with
 * `React.cache()`. Never use claims alone to authorize mutations or sensitive operations.
 */
export const getOptionalSessionUser = cache(async (): Promise<SessionUserSummary | null> => {
  const session = await getOptionalClaimsAndClient();
  if (!session) {
    return null;
  }
  return {
    userId: session.claims.userId,
    email: session.claims.email,
  };
});

/**
 * Reads optional navigation identity (`getClaims()`) paired with live-DB `user_roles` and
 * `profiles.full_name`, memoized per RSC render via `React.cache()`.
 */
export const getOptionalNavigationSession = cache(
  async (): Promise<NavigationSessionSummary | null> => {
    try {
      const session = await getOptionalClaimsAndClient();
      if (!session) {
        return null;
      }

      const { supabase, claims } = session;
      const [rolesResult, profileResult] = await Promise.all([
        supabase
          .from("user_roles")
          .select("role")
          .eq("profile_id", claims.userId)
          .is("revoked_at", null),
        supabase
          .from("profiles")
          .select("full_name, is_active")
          .eq("id", claims.userId)
          .maybeSingle(),
      ]);

      const roles = (rolesResult.data ?? []).map((row) => row.role);
      const profile = profileResult.data;

      // Return null when the user is deactivated or both profile and roles were cascade-deleted.
      if (profile?.is_active === false) {
        return null;
      }
      if (!profileResult.error && !rolesResult.error && profile === null && roles.length === 0) {
        return null;
      }

      const dbFullName = normalizeDisplayName(profile?.full_name);
      // Display-only fallback when profile row is empty or still provisioning; roles remain DB-only.
      const resolvedFullName =
        dbFullName.length > 0 ? dbFullName : resolveOAuthDisplayName(claims.userMetadata);

      return {
        userId: claims.userId,
        email: claims.email,
        fullName: resolvedFullName.length > 0 ? resolvedFullName : null,
        roles,
      };
    } catch {
      return null;
    }
  }
);

/**
 * Enforces an authenticated SSR session via live `auth.getUser()` on protected routes, redirecting
 * cleanly to `routes.auth.login?next=...` using open-redirect sanitization when unauthenticated.
 */
export async function requireAuthenticatedUser(loginNextPath: string): Promise<SessionUserSummary> {
  const user = await getVerifiedRequestUser();
  if (!user) {
    const safeNext = sanitizeRedirectPath(loginNextPath, routes.public.home);
    redirect(`${routes.auth.login}?next=${encodeURIComponent(safeNext)}`);
  }
  return user;
}
