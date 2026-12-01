// tests/integration/partner-and-prep.test.ts
// Live PostgreSQL RLS & atomic RPC tests for chef onboarding, AAL2 review, and daily prep delivery.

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
import { DEMO_TODAY_SUB_NUMBER } from "../../scripts/seed-dev-partner.mjs";

import type { Database } from "@/server/data/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";

type TypedClient = SupabaseClient<Database, "public">;

const ALL_GUIDELINES = {
  kitchenHygiene: true,
  fssaiCompliance: true,
  leakProofPackaging: true,
  slotReadiness: true,
  freshCookedOnly: true,
};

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

function getTodayIstIso(): string {
  return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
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
    ? "Chef Onboarding & Daily Prep RPCs (Local Supabase)"
    : "Chef Onboarding & Daily Prep RPCs [SKIPPED: Local Supabase unreachable]",
  () => {
    let svcClient: TypedClient;
    let applicantClient: TypedClient;
    let chefClient: TypedClient;
    let otherChefClient: TypedClient;
    let adminClient: TypedClient;
    let applicantUserId = "";
    let tempAdminId = "";
    let createdKitchenId: string | null = null;
    let localityId = "";

    beforeAll(async () => {
      if (!localSupabase) return;
      const summary = await seedDevDemo(localSupabase);
      localityId = summary.localities[0]?.id ?? "";
      expect(localityId).toBeTruthy();

      svcClient = createScopedClient(localSupabase.url, localSupabase.serviceRoleKey);
      applicantClient = createScopedClient(localSupabase.url, localSupabase.anonKey);
      chefClient = createScopedClient(localSupabase.url, localSupabase.anonKey);
      otherChefClient = createScopedClient(localSupabase.url, localSupabase.anonKey);
      adminClient = createScopedClient(localSupabase.url, localSupabase.anonKey);

      const tag = crypto.randomUUID().slice(0, 8);
      const appEmail = `int-partner-${tag}@demo.local`;
      const admEmail = `int-admin-${tag}@demo.local`;
      const [appRes, admRes] = await Promise.all([
        svcClient.auth.admin.createUser({
          email: appEmail,
          password: DEMO_PASSWORD,
          email_confirm: true,
          user_metadata: { full_name: "Integration Applicant Chef" },
        }),
        svcClient.auth.admin.createUser({
          email: admEmail,
          password: DEMO_PASSWORD,
          email_confirm: true,
          user_metadata: { full_name: "Integration Admin" },
        }),
      ]);
      applicantUserId = appRes.data.user?.id ?? "";
      tempAdminId = admRes.data.user?.id ?? "";
      expect(applicantUserId).toBeTruthy();
      expect(tempAdminId).toBeTruthy();
      await svcClient.from("user_roles").insert({ profile_id: tempAdminId, role: "admin" });

      await Promise.all([
        signInWithRetry(applicantClient, appEmail, DEMO_PASSWORD),
        signInWithRetry(chefClient, "chef@demo.local", DEMO_PASSWORD),
        signInWithRetry(otherChefClient, "chef2@demo.local", DEMO_PASSWORD),
        signInWithRetry(adminClient, admEmail, DEMO_PASSWORD),
      ]);
    }, 30000);

    afterAll(async () => {
      if (!localSupabase) return;
      if (createdKitchenId) await svcClient.from("kitchens").delete().eq("id", createdKitchenId);
      if (applicantUserId) await svcClient.auth.admin.deleteUser(applicantUserId);
      if (tempAdminId) await svcClient.auth.admin.deleteUser(tempAdminId);
      const { data: sub } = await svcClient
        .from("tiffin_subscriptions")
        .select("id")
        .eq("subscription_number", DEMO_TODAY_SUB_NUMBER)
        .maybeSingle();
      if (sub) {
        await svcClient
          .from("tiffin_subscriptions")
          .update({ status: "active", remaining_credits: 3 })
          .eq("id", sub.id);
        await svcClient
          .from("subscription_meal_days")
          .update({ status: "scheduled" })
          .eq("subscription_id", sub.id);
      }
    }, 30000);

    it("validates guidelines/FSSAI, enforces AAL2 approval creating kitchen+chef role, and delivers prep meal safely", async () => {
      const badFssai = await applicantClient.rpc("upsert_and_submit_chef_application", {
        p_kitchen_name: "Test Kitchen",
        p_locality_id: localityId,
        p_address_line: "123 Home Lane",
        p_latitude: 28.6139,
        p_longitude: 77.209,
        p_delivery_radius_km: 5,
        p_fssai_number: "12345",
        p_cuisine_summary: "Daily thalis and rice bowls",
        p_guidelines_checklist: ALL_GUIDELINES,
        p_submit: true,
      });
      expect(badFssai.error).not.toBeNull();

      const badChecklist = await applicantClient.rpc("upsert_and_submit_chef_application", {
        p_kitchen_name: "Test Kitchen",
        p_locality_id: localityId,
        p_address_line: "123 Home Lane",
        p_latitude: 28.6139,
        p_longitude: 77.209,
        p_delivery_radius_km: 5,
        p_fssai_number: "13326077001234",
        p_cuisine_summary: "Daily thalis and rice bowls",
        p_guidelines_checklist: { ...ALL_GUIDELINES, fssaiCompliance: false },
        p_submit: true,
      });
      expect(badChecklist.error).not.toBeNull();

      // Existing kitchen owner (chef@demo.local) cannot submit a second kitchen application.
      const existingOwnerRes = await chefClient.rpc("upsert_and_submit_chef_application", {
        p_kitchen_name: "Second Kitchen Attempt",
        p_locality_id: localityId,
        p_address_line: "123 Home Lane",
        p_latitude: 28.6139,
        p_longitude: 77.209,
        p_delivery_radius_km: 5,
        p_fssai_number: "13326077009999",
        p_cuisine_summary: "Daily thalis and rice bowls",
        p_guidelines_checklist: ALL_GUIDELINES,
        p_submit: true,
      });
      expect(existingOwnerRes.error).not.toBeNull();

      // Duplicate FSSAI already belonging to an active kitchen is rejected.
      const dupFssaiRes = await applicantClient.rpc("upsert_and_submit_chef_application", {
        p_kitchen_name: "Duplicate FSSAI Kitchen",
        p_locality_id: localityId,
        p_address_line: "123 Home Lane",
        p_latitude: 28.6139,
        p_longitude: 77.209,
        p_delivery_radius_km: 5,
        p_fssai_number: "13326011000421",
        p_cuisine_summary: "Daily thalis and rice bowls",
        p_guidelines_checklist: ALL_GUIDELINES,
        p_submit: true,
      });
      expect(dupFssaiRes.error).not.toBeNull();

      const { data: submittedRaw, error: submitErr } = await applicantClient.rpc(
        "upsert_and_submit_chef_application",
        {
          p_kitchen_name: "Asha Integration Rasoi",
          p_locality_id: localityId,
          p_address_line: "123 Home Lane",
          p_latitude: 28.6139,
          p_longitude: 77.209,
          p_delivery_radius_km: 5,
          p_fssai_number: "13326077001234",
          p_cuisine_summary: "Daily thalis and rotis",
          p_guidelines_checklist: ALL_GUIDELINES,
          p_submit: true,
        }
      );
      expect(submitErr).toBeNull();
      const submitted = z
        .object({ application_id: z.string().uuid(), status: z.string() })
        .parse(submittedRaw);
      expect(submitted.status).toBe("submitted");

      const { data: stolenApp } = await chefClient
        .from("chef_onboarding_applications")
        .select("id")
        .eq("id", submitted.application_id);
      expect(stolenApp).toEqual([]);

      const aal1Review = await adminClient.rpc("review_chef_application", {
        p_application_id: submitted.application_id,
        p_decision: "approved",
      });
      expect(aal1Review.error).not.toBeNull();

      const { data: enrolled } = await adminClient.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `int-partner-${Date.now()}`,
      });
      const secret = enrolled?.type === "totp" ? enrolled.totp.secret : "";
      const { error: mfaErr } = await adminClient.auth.mfa.challengeAndVerify({
        factorId: enrolled?.id ?? "",
        code: generateTotpCode(secret),
      });
      expect(mfaErr).toBeNull();

      const { data: reviewRaw, error: reviewErr } = await adminClient.rpc(
        "review_chef_application",
        {
          p_application_id: submitted.application_id,
          p_decision: "approved",
          p_note: "Approved in integration test",
        }
      );
      expect(reviewErr).toBeNull();
      const review = z
        .object({ status: z.string(), created_kitchen_id: z.string().uuid().nullable() })
        .parse(reviewRaw);
      expect(review.status).toBe("approved");
      createdKitchenId = review.created_kitchen_id;
      expect(createdKitchenId).toBeTruthy();

      const { data: roles } = await svcClient
        .from("user_roles")
        .select("role")
        .eq("profile_id", applicantUserId)
        .is("revoked_at", null);
      expect(roles?.some((r) => r.role === "chef")).toBe(true);

      const { data: todaySub } = await svcClient
        .from("tiffin_subscriptions")
        .select("id, kitchen_id, remaining_credits")
        .eq("subscription_number", DEMO_TODAY_SUB_NUMBER)
        .single();
      expect(todaySub).toBeDefined();

      const { data: prepRows, error: prepErr } = await chefClient.rpc(
        "list_chef_prep_subscription_meals",
        { p_kitchen_id: todaySub?.kitchen_id ?? "", p_service_date: getTodayIstIso() }
      );
      expect(prepErr).toBeNull();
      const todayMeal = prepRows?.find((r) => r.subscription_number === DEMO_TODAY_SUB_NUMBER);
      expect(todayMeal).toBeDefined();

      const foreignDeliver = await otherChefClient.rpc("mark_subscription_meal_delivered", {
        p_meal_day_id: todayMeal?.meal_day_id ?? "",
      });
      expect(foreignDeliver.error).not.toBeNull();

      const { data: deliveredRaw, error: deliverErr } = await chefClient.rpc(
        "mark_subscription_meal_delivered",
        { p_meal_day_id: todayMeal?.meal_day_id ?? "" }
      );
      expect(deliverErr).toBeNull();
      const delivered = z
        .object({ status: z.string(), remaining_credits: z.number().int() })
        .parse(deliveredRaw);
      expect(delivered.status).toBe("delivered");
      expect(delivered.remaining_credits).toBe((todaySub?.remaining_credits ?? 3) - 1);

      // Rejected applicant cannot resubmit via upsert_and_submit_chef_application.
      const rejTag = crypto.randomUUID().slice(0, 8);
      const rejEmail = `int-rejected-${rejTag}@demo.local`;
      const rejUserRes = await svcClient.auth.admin.createUser({
        email: rejEmail,
        password: DEMO_PASSWORD,
        email_confirm: true,
        user_metadata: { full_name: "Rejected Applicant" },
      });
      const rejUserId = rejUserRes.data.user?.id ?? "";
      expect(rejUserId).toBeTruthy();

      try {
        const rejClient = createScopedClient(localSupabase!.url, localSupabase!.anonKey);
        await signInWithRetry(rejClient, rejEmail, DEMO_PASSWORD);

        const rejSubmit = await rejClient.rpc("upsert_and_submit_chef_application", {
          p_kitchen_name: "Rejected Kitchen",
          p_locality_id: localityId,
          p_address_line: "99 Test Lane",
          p_latitude: 28.6139,
          p_longitude: 77.209,
          p_delivery_radius_km: 5,
          p_fssai_number: "13326077005678",
          p_cuisine_summary: "Daily thalis and rotis",
          p_guidelines_checklist: ALL_GUIDELINES,
          p_submit: true,
        });
        expect(rejSubmit.error).toBeNull();
        const rejApp = z.object({ application_id: z.string().uuid() }).parse(rejSubmit.data);

        const rejDecision = await adminClient.rpc("review_chef_application", {
          p_application_id: rejApp.application_id,
          p_decision: "rejected",
          p_note: "Failed compliance inspection",
        });
        expect(rejDecision.error).toBeNull();

        const resubmitAfterReject = await rejClient.rpc("upsert_and_submit_chef_application", {
          p_kitchen_name: "Rejected Kitchen Retry",
          p_locality_id: localityId,
          p_address_line: "99 Test Lane",
          p_latitude: 28.6139,
          p_longitude: 77.209,
          p_delivery_radius_km: 5,
          p_fssai_number: "13326077005678",
          p_cuisine_summary: "Daily thalis and rotis",
          p_guidelines_checklist: ALL_GUIDELINES,
          p_submit: true,
        });
        expect(resubmitAfterReject.error).not.toBeNull();
      } finally {
        await svcClient.auth.admin.deleteUser(rejUserId);
      }
    }, 25000);
  }
);
