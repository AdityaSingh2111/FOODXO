// tests/integration/subscription-cancel-refund.test.ts
// Live PostgreSQL RLS, AAL2 guard, atomic meal cancellation, and audit log tests for cancel_tiffin_subscription_admin.

import crypto from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));

import { DEMO_PASSWORD, seedDevDemo } from "../../scripts/seed-dev-demo";

import {
  createScopedClient,
  nextSundayIstIso,
  promoteClientToAal2,
  resolveReachableSupabase,
  signInWithRetry,
  type TypedClient,
} from "./helpers/supabase-rpc-helpers";

const localSupabase = await resolveReachableSupabase();

const cancelResultSchema = z.object({
  subscription_id: z.string().uuid(),
  subscription_number: z.string(),
  status: z.literal("cancelled"),
  refund_paise: z.number().int(),
  cancelled_meal_days: z.number().int(),
  admin_note: z.string(),
});

describe.skipIf(!localSupabase)(
  localSupabase
    ? "Admin Subscription Cancellation & Pro-Rata Refund RPC (Local Supabase)"
    : "Admin Subscription Cancellation RPC [SKIPPED: Local Supabase unreachable]",
  () => {
    const createdSubIds: string[] = [];
    let svcClient: TypedClient;
    let customerClient: TypedClient;
    let adminClient: TypedClient;
    let tempAdminId = "";
    let trialPlanId = "";
    let customerAddressId = "";

    beforeAll(async () => {
      if (!localSupabase) return;
      const summary = await seedDevDemo(localSupabase);
      svcClient = createScopedClient(localSupabase.url, localSupabase.serviceRoleKey);
      customerClient = createScopedClient(localSupabase.url, localSupabase.anonKey);
      adminClient = createScopedClient(localSupabase.url, localSupabase.anonKey);

      const admEmail = `int-cancel-admin-${crypto.randomUUID().slice(0, 8)}@demo.local`;
      const admRes = await svcClient.auth.admin.createUser({
        email: admEmail,
        password: DEMO_PASSWORD,
        email_confirm: true,
        user_metadata: { full_name: "Integration Cancel Admin" },
      });
      tempAdminId = admRes.data.user?.id ?? "";
      expect(tempAdminId).toBeTruthy();
      await svcClient.from("user_roles").insert({ profile_id: tempAdminId, role: "admin" });

      await Promise.all([
        signInWithRetry(customerClient, "customer@demo.local", DEMO_PASSWORD),
        signInWithRetry(adminClient, admEmail, DEMO_PASSWORD),
      ]);

      const custUser = summary.users.find((u) => u.email === "customer@demo.local");
      const kitchen = summary.kitchens.find((k) => k.slug === "tiffin-ghar-demo");
      const [{ data: plan }, { data: addr }] = await Promise.all([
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
      trialPlanId = plan?.id ?? "";
      customerAddressId = addr?.id ?? "";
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

    it("blocks AAL1 callers, validates refund bounds, cancels scheduled meals atomically under AAL2, and audits", async () => {
      const startSunday = nextSundayIstIso();
      const { data: createdRaw, error: createErr } = await customerClient.rpc(
        "create_tiffin_subscription",
        { p_plan_id: trialPlanId, p_address_id: customerAddressId, p_start_date: startSunday }
      );
      expect(createErr).toBeNull();
      const subscriptionId = z
        .object({ subscription_id: z.string().uuid() })
        .parse(createdRaw).subscription_id;
      createdSubIds.push(subscriptionId);

      const utr = `${Date.now()}`.slice(-12).padStart(12, "8");
      const { error: utrErr } = await customerClient.rpc("submit_subscription_utr", {
        p_subscription_id: subscriptionId,
        p_utr: utr,
      });
      expect(utrErr).toBeNull();

      const aal1Res = await adminClient.rpc("cancel_tiffin_subscription_admin", {
        p_subscription_id: subscriptionId,
        p_refund_paise: 39500,
        p_reason: "pre_start",
        p_note: "Blocked AAL1 attempt",
      });
      expect(aal1Res.error?.message).toMatch(/AAL2/i);

      await promoteClientToAal2(adminClient, "int-cancel");

      const { error: verifyErr } = await adminClient.rpc("verify_subscription_payment", {
        p_subscription_id: subscriptionId,
        p_approve: true,
      });
      expect(verifyErr).toBeNull();

      const overRefundRes = await adminClient.rpc("cancel_tiffin_subscription_admin", {
        p_subscription_id: subscriptionId,
        p_refund_paise: 999999,
        p_reason: "kitchen_failure",
        p_note: "Invalid over-refund test",
      });
      expect(overRefundRes.error?.message).toMatch(/exceeds valid range/i);

      const { data: cancelRaw, error: cancelErr } = await adminClient.rpc(
        "cancel_tiffin_subscription_admin",
        {
          p_subscription_id: subscriptionId,
          p_refund_paise: 39500,
          p_reason: "pre_start",
          p_note: "Approved pre-start UPI cancellation",
        }
      );
      expect(cancelErr).toBeNull();
      const parsed = cancelResultSchema.parse(cancelRaw);
      expect(parsed.status).toBe("cancelled");
      expect(parsed.refund_paise).toBe(39500);
      expect(parsed.cancelled_meal_days).toBe(3);

      const [{ data: subRow }, { data: days }, { data: auditRows }] = await Promise.all([
        svcClient
          .from("tiffin_subscriptions")
          .select("status, remaining_credits, admin_note")
          .eq("id", subscriptionId)
          .single(),
        svcClient
          .from("subscription_meal_days")
          .select("status")
          .eq("subscription_id", subscriptionId),
        svcClient
          .from("audit_logs")
          .select("action, metadata")
          .eq("entity_type", "tiffin_subscriptions")
          .eq("entity_id", subscriptionId)
          .eq("action", "subscription.cancelled_with_refund"),
      ]);

      expect(subRow?.status).toBe("cancelled");
      expect(subRow?.remaining_credits).toBe(0);
      expect(subRow?.admin_note).toContain("39500 paise");
      expect(days?.every((d) => d.status === "cancelled")).toBe(true);
      expect(auditRows).toHaveLength(1);
      expect(auditRows?.[0]?.metadata).toMatchObject({
        refund_paise: 39500,
        reason: "pre_start",
        note: "Approved pre-start UPI cancellation",
      });
    }, 25000);
  }
);
