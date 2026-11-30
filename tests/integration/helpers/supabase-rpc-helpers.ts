// tests/integration/helpers/supabase-rpc-helpers.ts
// Shared Supabase client, auth retry, and IST date helpers for PostgreSQL RPC integration tests.

import { createClient } from "@supabase/supabase-js";
import { expect } from "vitest";
import { z } from "zod";

import { generateTotpCode, resolveSeedEnv } from "../../../scripts/seed-dev-demo";

import type { Database } from "@/server/data/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";

export type TypedClient = SupabaseClient<Database, "public">;

export const createdSubRpcSchema = z.object({
  subscription_id: z.string().uuid(),
  status: z.string(),
  total_paise: z.number(),
  max_skips: z.number(),
  valid_until: z.string(),
});

export const toggleSkipRpcSchema = z.object({
  new_status: z.string(),
  rollover_service_date: z.string().nullable().optional(),
  removed_rollover_date: z.string().nullable().optional(),
  skips_used: z.number(),
  max_skips: z.number(),
});

export async function resolveReachableSupabase() {
  try {
    const env = resolveSeedEnv();
    const res = await fetch(`${env.url}/rest/v1/`, {
      headers: { apikey: env.anonKey },
      signal: AbortSignal.timeout(15000),
    });
    return res.ok ? env : null;
  } catch {
    return null;
  }
}

export function createScopedClient(url: string, key: string): TypedClient {
  return createClient<Database, "public">(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}

export function nextSundayIstIso(): string {
  const istMs = Date.now() + 5.5 * 3600 * 1000 + 86_400_000;
  let cursor = istMs;
  for (let i = 0; i < 8; i += 1) {
    const dt = new Date(cursor);
    if (dt.getUTCDay() === 0) return dt.toISOString().slice(0, 10);
    cursor += 86_400_000;
  }
  return new Date(istMs).toISOString().slice(0, 10);
}

export function addDaysIso(isoDate: string, days: number): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export async function signInWithRetry(client: TypedClient, email: string, password: string) {
  for (let i = 0; i < 4; i += 1) {
    const res = await client.auth.signInWithPassword({ email, password });
    if (!res.error) return;
    await new Promise((r) => setTimeout(r, 400));
  }
  const finalRes = await client.auth.signInWithPassword({ email, password });
  expect(finalRes.error).toBeNull();
}

export async function promoteClientToAal2(adminClient: TypedClient, friendlyPrefix: string) {
  const { data: enrolled } = await adminClient.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: `${friendlyPrefix}-${Date.now()}`,
  });
  const secret = enrolled?.type === "totp" ? enrolled.totp.secret : "";
  const { error: mfaErr } = await adminClient.auth.mfa.challengeAndVerify({
    factorId: enrolled?.id ?? "",
    code: generateTotpCode(secret),
  });
  expect(mfaErr).toBeNull();
}
