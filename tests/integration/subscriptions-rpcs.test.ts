// tests/integration/subscriptions-rpcs.test.ts
// Live PostgreSQL RLS and atomic RPC integration tests for 7-day everyday tiffins, slots, and rollover caps.

import crypto from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { DEMO_PASSWORD, seedDevDemo } from "../../scripts/seed-dev-demo";

import {
  addDaysIso,
  createScopedClient,
  createdSubRpcSchema,
  nextSundayIstIso,
  promoteClientToAal2,
  resolveReachableSupabase,
  signInWithRetry,
  toggleSkipRpcSchema,
  type TypedClient,
} from "./helpers/supabase-rpc-helpers";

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
    let breakfastPlanId = "";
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
      const [{ data: trialPlan }, { data: breakfastPlan }, { data: addrs }] = await Promise.all([
        svcClient
          .from("tiffin_plans")
          .select("id")
          .eq("kitchen_id", kitchen?.id ?? "")
          .eq("plan_type", "trial_3d")
          .single(),
        svcClient
          .from("tiffin_plans")
          .select("id")
          .eq("kitchen_id", kitchen?.id ?? "")
          .eq("meal_slot", "breakfast")
          .single(),
        svcClient
          .from("addresses")
          .select("id")
          .eq("profile_id", custUser?.id ?? "")
          .limit(1)
          .single(),
      ]);
      trialPlanId = trialPlan?.id ?? "";
      breakfastPlanId = breakfastPlan?.id ?? "";
      customerAddressId = addrs?.id ?? "";
      expect(trialPlanId).toBeTruthy();
      expect(breakfastPlanId).toBeTruthy();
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

    it("creates 7-day everyday schedule with Sunday, enforces AAL2 admin verify, and caps skip rollovers", async () => {
      const startSunday = nextSundayIstIso();
      const { data: createdRaw, error: createErr } = await customerClient.rpc(
        "create_tiffin_subscription",
        { p_plan_id: trialPlanId, p_address_id: customerAddressId, p_start_date: startSunday }
      );
      expect(createErr).toBeNull();
      const created = createdSubRpcSchema.parse(createdRaw);
      createdSubIds.push(created.subscription_id);
      expect(created.status).toBe("awaiting_payment");
      expect(created.total_paise).toBe(42000);
      expect(created.max_skips).toBe(2);
      expect(created.valid_until).toBe(addDaysIso(startSunday, 9));

      const { data: days } = await customerClient
        .from("subscription_meal_days")
        .select("*")
        .eq("subscription_id", created.subscription_id)
        .order("service_date", { ascending: true });
      expect(days?.length).toBe(3);
      expect(days?.[0]?.service_date).toBe(startSunday);
      expect(new Date(`${days?.[0]?.service_date ?? ""}T00:00:00Z`).getUTCDay()).toBe(0);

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

      await promoteClientToAal2(adminClient, "int-sub");
      const { error: approveErr } = await adminClient.rpc("verify_subscription_payment", {
        p_subscription_id: created.subscription_id,
        p_approve: true,
        p_note: "Integration test approved",
      });
      expect(approveErr).toBeNull();

      const day0 = days?.[0];
      const day1 = days?.[1];
      const day2 = days?.[2];
      expect(day0 && day1 && day2).toBeTruthy();

      const skip1 = await customerClient.rpc("toggle_subscription_meal_skip", {
        p_meal_day_id: day0?.id ?? "",
      });
      expect(skip1.error).toBeNull();
      const parsed1 = toggleSkipRpcSchema.parse(skip1.data);
      expect(parsed1.new_status).toBe("skipped");
      expect(parsed1.skips_used).toBe(1);
      expect(parsed1.rollover_service_date).toBe(addDaysIso(startSunday, 3));

      const skip2 = await customerClient.rpc("toggle_subscription_meal_skip", {
        p_meal_day_id: day1?.id ?? "",
      });
      expect(skip2.error).toBeNull();
      expect(toggleSkipRpcSchema.parse(skip2.data).skips_used).toBe(2);

      const capBlocked = await customerClient.rpc("toggle_subscription_meal_skip", {
        p_meal_day_id: day2?.id ?? "",
      });
      expect(capBlocked.error?.message).toMatch(/SKIP_LIMIT_REACHED/i);

      const restore1 = await customerClient.rpc("toggle_subscription_meal_skip", {
        p_meal_day_id: day0?.id ?? "",
      });
      expect(restore1.error).toBeNull();
      expect(toggleSkipRpcSchema.parse(restore1.data).skips_used).toBe(1);

      const { data: afterRestoreDays } = await customerClient
        .from("subscription_meal_days")
        .select("*")
        .eq("subscription_id", created.subscription_id);
      expect(afterRestoreDays?.length).toBe(4);
      expect(afterRestoreDays?.filter((d) => d.status === "scheduled").length).toBe(3);

      await svcClient
        .from("subscription_meal_days")
        .update({ cutoff_at: new Date(Date.now() - 60_000).toISOString() })
        .eq("id", day0?.id ?? "");
      const pastCutoffRes = await customerClient.rpc("toggle_subscription_meal_skip", {
        p_meal_day_id: day0?.id ?? "",
      });
      expect(pastCutoffRes.error?.message).toMatch(/Cut-off/i);
    }, 25000);

    it("computes prior-day 20:00 IST cutoff for breakfast everyday plans", async () => {
      const startSunday = nextSundayIstIso();
      const { data: createdRaw, error: createErr } = await customerClient.rpc(
        "create_tiffin_subscription",
        { p_plan_id: breakfastPlanId, p_address_id: customerAddressId, p_start_date: startSunday }
      );
      expect(createErr).toBeNull();
      const created = createdSubRpcSchema.parse(createdRaw);
      createdSubIds.push(created.subscription_id);

      const { data: days, error: dayErr } = await customerClient
        .from("subscription_meal_days")
        .select("service_date, meal_slot, cutoff_at")
        .eq("subscription_id", created.subscription_id)
        .order("service_date", { ascending: true });
      expect(dayErr).toBeNull();
      expect(days?.length).toBe(7);
      expect(days?.[0]?.meal_slot).toBe("breakfast");
      expect(days?.some((d) => new Date(`${d.service_date}T00:00:00Z`).getUTCDay() === 0)).toBe(
        true
      );
      const expectedPriorDayCutoffUtc = `${addDaysIso(startSunday, -1)}T14:30:00.000Z`;
      expect(new Date(days?.[0]?.cutoff_at ?? "").toISOString()).toBe(expectedPriorDayCutoffUtc);
    }, 20000);
  }
);
