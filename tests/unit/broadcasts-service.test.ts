// tests/unit/broadcasts-service.test.ts
// Unit tests for AAL2 Admin broadcast authorization, marketing_opt_in filtering, cooldown caps, and audits.

import { beforeEach, describe, expect, it, vi } from "vitest";

const { authorizeMock } = vi.hoisted(() => ({ authorizeMock: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth/authorize", () => ({ authorize: authorizeMock }));

import { AppError } from "@/lib/errors/app-error";
import {
  previewAdminBroadcastAudience,
  sendManualAdminBroadcast,
} from "@/server/domains/notifications/broadcasts.service";
import { resetInMemoryRateLimitStore } from "@/server/security/rate-limit";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OPTED_ID = "11111111-1111-4111-8111-111111111111";
const NON_OPTED_ID = "33333333-3333-4333-8333-333333333333";
const CHEF_ID = "44444444-4444-4444-8444-444444444444";
const LOC_ID = "55555555-5555-4555-8555-555555555555";

function createBroadcastMockClient() {
  const notifInserts: Array<Record<string, unknown>> = [];
  const campaigns: Array<Record<string, unknown>> = [];
  const campaignFinals: Array<Record<string, unknown>> = [];
  const audits: Array<Record<string, unknown>> = [];

  const prefsRows = [
    {
      user_id: OPTED_ID,
      marketing_opt_in: true,
      in_app_enabled: true,
      push_enabled: false,
      order_updates: true,
      subscription_updates: true,
      email_enabled: false,
    },
    {
      user_id: NON_OPTED_ID,
      marketing_opt_in: false,
      in_app_enabled: true,
      push_enabled: false,
      order_updates: true,
      subscription_updates: true,
      email_enabled: false,
    },
  ];

  const from = vi.fn((table: string) => {
    if (table === "notification_preferences") {
      return {
        select: () => ({
          eq: (col: string, val: unknown) => {
            if (col === "marketing_opt_in") {
              return Promise.resolve({
                data: prefsRows
                  .filter((p) => p.marketing_opt_in === val)
                  .map((p) => ({ user_id: p.user_id })),
                error: null,
              });
            }
            return {
              maybeSingle: async () => ({
                data: prefsRows.find((p) => p.user_id === val) ?? null,
                error: null,
              }),
            };
          },
        }),
      };
    }
    if (table === "profiles") {
      return {
        select: () => ({
          in: (_col: string, ids: string[]) => ({
            eq: async () => ({
              data: ids.map((id) => ({ id })),
              error: null,
            }),
          }),
        }),
      };
    }
    if (table === "addresses") {
      return {
        select: () => ({
          eq: async () => ({
            data: [{ profile_id: OPTED_ID }, { profile_id: NON_OPTED_ID }],
            error: null,
          }),
        }),
      };
    }
    if (table === "kitchens") {
      return {
        select: () => ({
          eq: async () => ({ data: [{ owner_profile_id: CHEF_ID }], error: null }),
        }),
      };
    }
    if (table === "broadcast_campaigns") {
      return {
        insert: (row: Record<string, unknown>) => {
          campaigns.push(row);
          return {
            select: () => ({
              single: async () => ({ data: { id: "camp-1" }, error: null }),
            }),
          };
        },
        update: (vals: Record<string, unknown>) => {
          campaignFinals.push(vals);
          return { eq: async () => ({ error: null }) };
        },
      };
    }
    if (table === "notifications") {
      return {
        upsert: (row: Record<string, unknown>) => {
          notifInserts.push(row);
          return {
            select: () => ({
              maybeSingle: async () => ({ data: { id: "n1", ...row }, error: null }),
            }),
          };
        },
      };
    }
    if (table === "audit_logs") {
      return {
        insert: (row: Record<string, unknown>) => {
          audits.push(row);
          return { select: () => ({ single: async () => ({ data: row, error: null }) }) };
        },
      };
    }
    throw new Error(`Unexpected table: ${table}`);
  });

  return {
    client: { from, auth: { admin: { listUsers: vi.fn() } } } as unknown as TypedSupabaseClient,
    notifInserts,
    campaigns,
    campaignFinals,
    audits,
  };
}

describe("AAL2 Manual Admin Broadcasts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetInMemoryRateLimitStore();
    authorizeMock.mockResolvedValue({ userId: ADMIN_ID, roles: ["admin"], aal: "aal2" });
  });

  it("enforces AAL2 admin gate and relative-path actionUrl guard", async () => {
    const db = createBroadcastMockClient();
    authorizeMock.mockRejectedValueOnce(new AppError("MFA_REQUIRED", "AAL2 required"));

    await expect(
      previewAdminBroadcastAudience(
        { audienceSegment: "all_opted_in" },
        { client: db.client, serviceClient: db.client }
      )
    ).rejects.toMatchObject({ code: "MFA_REQUIRED" });

    await expect(
      sendManualAdminBroadcast(
        {
          audienceSegment: "all_opted_in",
          title: "Launch",
          body: "Fresh meals available now!",
          actionUrl: "https://external.example/bad",
          confirmMassSend: true,
        },
        { client: db.client, serviceClient: db.client }
      )
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("strictly filters locality_customers to marketing_opt_in = true, logs audit, and enforces 15m mass cooldown", async () => {
    const db = createBroadcastMockClient();
    const preview = await previewAdminBroadcastAudience(
      { audienceSegment: "locality_customers", audienceLocalityId: LOC_ID },
      { client: db.client, serviceClient: db.client }
    );
    expect(preview).toEqual({ targetCount: 1, category: "marketing" });

    const sent = await sendManualAdminBroadcast(
      {
        audienceSegment: "locality_customers",
        audienceLocalityId: LOC_ID,
        title: "Fresh Lunch Window Open",
        body: "Pre-order today's homestyle lunch slots before 10:30 AM.",
        actionUrl: "/kitchens",
        confirmMassSend: true,
      },
      { client: db.client, serviceClient: db.client }
    );
    expect(sent).toEqual({ campaignId: "camp-1", targetCount: 1, sentCount: 1 });
    expect(db.notifInserts).toHaveLength(1);
    expect(db.notifInserts[0]?.user_id).toBe(OPTED_ID);
    expect(db.campaignFinals[0]).toMatchObject({ status: "sent", sent_count: 1 });
    expect(db.audits[0]).toMatchObject({ action: "admin.broadcast.sent", actor_id: ADMIN_ID });

    // Second mass broadcast immediately triggers the 15-minute cooldown rate cap.
    await expect(
      sendManualAdminBroadcast(
        {
          audienceSegment: "all_opted_in",
          title: "Second Promo",
          body: "Blocked by anti-spam cooldown!",
          confirmMassSend: true,
        },
        { client: db.client, serviceClient: db.client }
      )
    ).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });

  it("reaches all approved home chefs operationally without hitting the mass cooldown when isolated", async () => {
    const db = createBroadcastMockClient();
    const res = await sendManualAdminBroadcast(
      {
        audienceSegment: "all_chefs",
        title: "Prep Cutoff Reminder",
        body: "Please verify FSSAI renewal dates before Saturday.",
        confirmMassSend: true,
      },
      { client: db.client, serviceClient: db.client }
    );
    expect(res.sentCount).toBe(1);
    expect(db.notifInserts[0]?.user_id).toBe(CHEF_ID);
    expect(db.notifInserts[0]?.category).toBe("partner");
  });
});
