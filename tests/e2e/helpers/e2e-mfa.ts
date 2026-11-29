// tests/e2e/helpers/e2e-mfa.ts
// Local loopback Supabase Admin TOTP factor cleanup and temporary verification helpers for E2E specs.
import { createClient } from "@supabase/supabase-js";

import { DEMO_PASSWORD, generateTotpCode, resolveSeedEnv } from "../../../scripts/seed-dev-demo";

import type { Database } from "../../../src/server/data/database.types";

export { generateTotpCode };

export function createE2EClient(url: string, key: string) {
  return createClient<Database, "public">(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

export async function resolveE2EUserIdByEmail(
  svc: ReturnType<typeof createE2EClient>,
  email: string
): Promise<string> {
  const target = email.trim().toLowerCase();
  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await svc.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`Failed listing auth users for ${email}: ${error.message}`);
    const match = data.users.find((u) => u.email?.toLowerCase() === target);
    if (match) return match.id;
    if (data.users.length < 200) break;
  }
  throw new Error(`Unable to locate auth user ${email}.`);
}

/**
 * Clears all enrolled MFA factors for `admin@demo.local` so AAL2 enrollment runs deterministically.
 */
export async function resetAdminMfaFactors(): Promise<void> {
  const env = resolveSeedEnv();
  const svc = createE2EClient(env.url, env.serviceRoleKey);
  const adminUserId = await resolveE2EUserIdByEmail(svc, "admin@demo.local");

  const { data, error } = await svc.auth.admin.mfa.listFactors({ userId: adminUserId });
  if (error) throw new Error(`Failed listing admin MFA factors: ${error.message}`);

  for (const factor of data.factors) {
    const { error: delErr } = await svc.auth.admin.mfa.deleteFactor({
      id: factor.id,
      userId: adminUserId,
    });
    if (delErr) throw new Error(`Failed removing admin MFA factor ${factor.id}: ${delErr.message}`);
  }
}

/**
 * Elevates an ephemeral admin session to AAL2 using a temporary TOTP factor to verify one fixture payment.
 */
export async function verifyPaymentWithTempAdminMfa(
  env: ReturnType<typeof resolveSeedEnv>,
  paymentId: string
): Promise<void> {
  await resetAdminMfaFactors();
  const adminClient = createE2EClient(env.url, env.anonKey);
  const { error: signInErr } = await adminClient.auth.signInWithPassword({
    email: "admin@demo.local",
    password: DEMO_PASSWORD,
  });
  if (signInErr) throw new Error(`Failed admin fixture sign-in: ${signInErr.message}`);

  const { data: enrolled, error: enrollErr } = await adminClient.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: `e2e-fixture-temp-${Date.now()}`,
  });
  if (enrollErr || !enrolled || enrolled.type !== "totp") {
    throw new Error(`Failed temporary TOTP enroll: ${enrollErr?.message ?? "unknown"}`);
  }

  try {
    const { error: verifyErr } = await adminClient.auth.mfa.challengeAndVerify({
      factorId: enrolled.id,
      code: generateTotpCode(enrolled.totp.secret),
    });
    if (verifyErr) throw new Error(`Failed TOTP challengeAndVerify: ${verifyErr.message}`);

    const verRes = await adminClient.rpc("rpc_verify_manual_upi_payment", {
      p_payment_id: paymentId,
      p_decision: "verified",
      p_note: "E2E fixture pre-placed order",
    });
    if (verRes.error) throw new Error(`Failed verifying fixture payment: ${verRes.error.message}`);
  } finally {
    await adminClient.auth.mfa.unenroll({ factorId: enrolled.id });
  }
}
