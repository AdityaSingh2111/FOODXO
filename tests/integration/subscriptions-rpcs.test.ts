// tests/integration/subscriptions-rpcs.test.ts
// Live PostgreSQL RLS and atomic RPC integration tests for tiffin subscriptions.

import crypto from "node:crypto";

import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));

import {
  DEMO_PASSWORD,
  generateTotpCode,
  resolveSeedEnv,
  seedDevDemo,
} from "../../scripts/seed-dev-demo";

import type { Database } from "@/server/data/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";

type TypedClient = SupabaseClient<Database, "public">;

async function resolveReachableSupabase() {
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

function createScopedClient(url: string, key: string): TypedClient {
  return createClient<Database, "public">(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}

function nextSundayIstIso(): string {
  const istMs = Date.now() + 5.5 * 3600 * 1000 + 86_400_000;
  let cursor = istMs;
  for (let i = 0; i < 8; i += 1) {
    const dt = new Date(cursor);
    if (dt.getUTCDay() === 0) return dt.toISOString().slice(0, 10);
    cursor += 86_400_000;
  }
  return new Date(istMs).toISOString().slice(0, 10);
}

async function signInWithRetry(client: TypedClient, email: string, password: string) {
  for (let i = 0; i < 4; i += 1) {
    const res = await client.auth.signInWithPassword({ email, password });
    if (!res.error) return;
    await new Promise((r) => setTimeout(r, 400));
  }
  const finalRes = await client.auth.signInWithPassword({ email, password });
  expect(finalRes.error).toBeNull();
}

const localSupabase = await resolveReachableSupabase();

describe.skipIf(!localSupabase)(
  localSupabase
    ? "Tiffin Subscription RPCs & RLS (Local Supabase)"
    : "Tiffin Subscription RPCs [SKIPPED: Local Supabase unreachable]",
  () => {
    const createdSubIds: string[] = [];
    let svcClient: TypedClient;
    let customerClient: TypedClient;
    let otherClient: TypedClient;
    let adminClient: TypedClient;
    let tempAdminId = "";
    let trialPlanId = "";
    let customerAddressId = "";

    beforeAll(async () => {
      if (!localSupabase) return;
      const summary = await seedDevDemo(localSupabase);
      svcClient = createScopedClient(localSupabase.url, localSupabase.serviceRoleKey);
      customerClient = createScopedClient(localSupabase.url, localSupabase.anonKey);
      otherClient = createScopedClient(localSupabase.url, localSupabase.anonKey);
      adminClient = createScopedClient(localSupabase.url, localSupabase.anonKey);

      const admEmail = `int-sub-admin-${crypto.randomUUID().slice(0, 8)}@demo.local`;
      const admRes = await svcClient.auth.admin.createUser({
        email: admEmail,
        password: DEMO_PASSWORD,
        email_confirm: true,
        user_metadata: { full_name: "Integration Sub Admin" },
      });
      tempAdminId = admRes.data.user?.id ?? "";
      expect(tempAdminId).toBeTruthy();
      await svcClient.from("user_roles").insert({ profile_id: tempAdminId, role: "admin" });

      await Promise.all([
        signInWithRetry(customerClient, "customer@demo.local", DEMO_PASSWORD),
        signInWithRetry(otherClient, "chef2@demo.local", DEMO_PASSWORD),
        signInWithRetry(adminClient, admEmail, DEMO_PASSWORD),
      ]);

      const custUser = summary.users.find((u) => u.email === "customer@demo.local");
      const kitchen = summary.kitchens.find((k) => k.slug === "tiffin-ghar-demo");
      const [{ data: plans }, { data: addrs }] = await Promise.all([
        svcClient
          .from("tiffin_plans")
          .select("id")
          .eq("kitchen_id", kitchen?.id ?? "")
          .eq("plan_type", "trial_3d")
          .single(),
        svcClient
          .from("addresses")
          .select("id")
          .eq("profile_id", custUser?.id ?? "")
          .limit(1)
          .single(),
      ]);
      trialPlanId = plans?.id ?? "";
      customerAddressId = addrs?.id ?? "";
      expect(trialPlanId).toBeTruthy();
      expect(customerAddressId).toBeTruthy();
    }, 30000);

    afterAll(async () => {
      if (!localSupabase) return;
      if (createdSubIds.length > 0) {
        await svcClient.from("tiffin_subscriptions").delete().in("id", createdSubIds);
      }
      if (tempAdminId) {
        await svcClient.auth.admin.deleteUser(tempAdminId);
      }
    });

    it("creates Mon-Sat schedule skipping Sundays, submits UTR, enforces AAL2 admin verify, and toggles rollover before cutoff", async () => {
      const startSunday = nextSundayIstIso();
      const { data: createdRaw, error: createErr } = await customerClient.rpc(
        "create_tiffin_subscription",
        { p_plan_id: trialPlanId, p_address_id: customerAddressId, p_start_date: startSunday }
      );
      expect(createErr).toBeNull();
      const created = z
        .object({ subscription_id: z.string().uuid(), status: z.string(), total_paise: z.number() })
        .parse(createdRaw);
      createdSubIds.push(created.subscription_id);
      expect(created.status).toBe("awaiting_payment");
      expect(created.total_paise).toBe(42000);

      const { data: days } = await customerClient
        .from("subscription_meal_days")
        .select("*")
        .eq("subscription_id", created.subscription_id)
        .order("service_date", { ascending: true });
      expect(days?.length).toBe(3);
      for (const day of days ?? []) {
        expect(new Date(`${day.service_date}T00:00:00Z`).getUTCDay()).not.toBe(0);
      }

      const { data: stolen } = await otherClient
        .from("tiffin_subscriptions")
        .select("id")
        .eq("id", created.subscription_id);
      expect(stolen).toEqual([]);

      const badUtrRes = await customerClient.rpc("submit_subscription_utr", {
        p_subscription_id: created.subscription_id,
        p_utr: "12345",
      });
      expect(badUtrRes.error).not.toBeNull();

      const validUtr = `${Date.now()}`.slice(-12).padStart(12, "7");
      const { error: utrErr } = await customerClient.rpc("submit_subscription_utr", {
        p_subscription_id: created.subscription_id,
        p_utr: validUtr,
      });
      expect(utrErr).toBeNull();

      const aal1Res = await adminClient.rpc("verify_subscription_payment", {
        p_subscription_id: created.subscription_id,
        p_approve: true,
      });
      expect(aal1Res.error).not.toBeNull();

      const { data: enrolled } = await adminClient.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `int-sub-${Date.now()}`,
      });
      const secret = enrolled?.type === "totp" ? enrolled.totp.secret : "";
      const { error: mfaErr } = await adminClient.auth.mfa.challengeAndVerify({
        factorId: enrolled?.id ?? "",
        code: generateTotpCode(secret),
      });
      expect(mfaErr).toBeNull();

      const { error: approveErr } = await adminClient.rpc("verify_subscription_payment", {
        p_subscription_id: created.subscription_id,
        p_approve: true,
        p_note: "Integration test approved",
      });
      expect(approveErr).toBeNull();

      const firstDay = days?.[0];
      expect(firstDay).toBeDefined();
      const { data: skipRaw, error: skipErr } = await customerClient.rpc(
        "toggle_subscription_meal_skip",
        { p_meal_day_id: firstDay?.id ?? "" }
      );
      expect(skipErr).toBeNull();
      const skipRes = z
        .object({ new_status: z.string(), rollover_service_date: z.string().nullable() })
        .parse(skipRaw);
      expect(skipRes.new_status).toBe("skipped");
      expect(skipRes.rollover_service_date).toBeTruthy();

      const { data: afterSkipDays } = await customerClient
        .from("subscription_meal_days")
        .select("*")
        .eq("subscription_id", created.subscription_id);
      expect(afterSkipDays?.length).toBe(4);
      expect(afterSkipDays?.filter((d) => d.status === "scheduled").length).toBe(3);

      const { error: restoreErr } = await customerClient.rpc("toggle_subscription_meal_skip", {
        p_meal_day_id: firstDay?.id ?? "",
      });
      expect(restoreErr).toBeNull();
      const { data: afterRestoreDays } = await customerClient
        .from("subscription_meal_days")
        .select("*")
        .eq("subscription_id", created.subscription_id);
      expect(afterRestoreDays?.length).toBe(3);

      await svcClient
        .from("subscription_meal_days")
        .update({ cutoff_at: new Date(Date.now() - 60_000).toISOString() })
        .eq("id", firstDay?.id ?? "");
      const pastCutoffRes = await customerClient.rpc("toggle_subscription_meal_skip", {
        p_meal_day_id: firstDay?.id ?? "",
      });
      expect(pastCutoffRes.error?.message).toMatch(/Cut-off/i);
    }, 20000);
  }
);
