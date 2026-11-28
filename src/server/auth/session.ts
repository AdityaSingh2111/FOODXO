// src/server/auth/session.ts
// Server-only authentication session helpers for PKCE callback exchange and MFA status inspection.
// Keeps Next.js App Router handlers cleanly decoupled from src/server/data/** imports.
import "server-only";

import { createServerSupabaseClient } from "@/server/data/supabase/server";

export type PkceExchangeOutcome =
  { readonly ok: true; readonly requiresMfa: boolean } | { readonly ok: false };

export type ServerMfaStatus =
  | { readonly authenticated: false }
  | {
      readonly authenticated: true;
      readonly isAlreadyAal2: boolean;
      readonly verifiedTotpFactorId: string | null;
    };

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
