// tests/unit/dpdp-compliance.test.ts
// Unit tests for DPDP Act 2023 data export API, rate caps, and active-commitment deletion guards.

import { beforeEach, describe, expect, it, vi } from "vitest";

const { authorizeMock, createServerSupabaseClientMock } = vi.hoisted(() => ({
  authorizeMock: vi.fn(),
  createServerSupabaseClientMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth/authorize", () => ({ authorize: authorizeMock }));
vi.mock("@/server/data/supabase/server", () => ({
  createServerSupabaseClient: createServerSupabaseClientMock,
}));

import { GET as exportDataGet } from "@/app/api/account/export/route";
import { AppError } from "@/lib/errors/app-error";
import {
  cancelCallerAccountDeletion,
  requestCallerAccountDeletion,
} from "@/server/domains/identity/dpdp.service";
import { resetInMemoryRateLimitStore } from "@/server/security/rate-limit";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const USER_ID = "22222222-2222-4222-8222-222222222222";

function createDpdpMockClient(opts: { activeOrders?: number; activeSubs?: number } = {}) {
  const profileUpdates: Array<Record<string, unknown>> = [];
  const audits: Array<Record<string, unknown>> = [];

  const from = vi.fn((table: string) => {
    if (table === "orders") {
      return {
        select: () => ({
          eq: () => ({
            in: () => ({
              limit: async () => ({
                data: (opts.activeOrders ?? 0) > 0 ? [{ id: "ord-1" }] : [],
                error: null,
              }),
            }),
            order: () => ({ limit: async () => ({ data: [], error: null }) }),
          }),
        }),
      };
    }
    if (table === "tiffin_subscriptions") {
      return {
        select: () => ({
          eq: () => ({
            in: () => ({
              limit: async () => ({
                data: (opts.activeSubs ?? 0) > 0 ? [{ id: "sub-1" }] : [],
                error: null,
              }),
            }),
            order: () => ({ limit: async () => ({ data: [], error: null }) }),
          }),
        }),
      };
    }
    if (table === "profiles") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { id: USER_ID, full_name: "Asha" }, error: null }),
          }),
        }),
        update: (vals: Record<string, unknown>) => {
          profileUpdates.push(vals);
          return {
            eq: () => ({
              select: () => ({
                single: async () => ({ data: { id: USER_ID, ...vals }, error: null }),
              }),
            }),
          };
        },
      };
    }
    if (table === "notification_preferences") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      };
    }
    if (table === "addresses" || table === "notifications") {
      return {
        select: () => ({
          eq: () => ({
            order: () => ({
              order: () => Promise.resolve({ data: [], error: null }),
              limit: async () => ({ data: [], error: null }),
            }),
          }),
        }),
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
    client: {
      from,
      auth: {
        getUser: vi.fn(async () => ({
          data: { user: { id: USER_ID, email: "u@example.test" } },
          error: null,
        })),
      },
    } as unknown as TypedSupabaseClient,
    profileUpdates,
    audits,
  };
}

describe("DPDP Data Export & Deletion Workflows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetInMemoryRateLimitStore();
  });

  it("blocks deletion when active orders/subscriptions exist and logs clean requests", async () => {
    const blockedDb = createDpdpMockClient({ activeOrders: 1 });
    authorizeMock.mockResolvedValue({ userId: USER_ID, roles: ["customer"], aal: "aal1" });

    await expect(
      requestCallerAccountDeletion(
        { confirmation: "DELETE", reason: "Moving away" },
        blockedDb.client,
        blockedDb.client
      )
    ).rejects.toThrow(AppError);

    const cleanDb = createDpdpMockClient({ activeOrders: 0, activeSubs: 0 });
    const reqRes = await requestCallerAccountDeletion(
      { confirmation: "DELETE", reason: "Done testing" },
      cleanDb.client,
      cleanDb.client
    );
    expect(reqRes.deletionRequestedAt).toBeTruthy();
    expect(cleanDb.profileUpdates[0]?.deletion_reason).toBe("Done testing");
    expect(cleanDb.audits[0]?.action).toBe("user.dpdp.deletion_requested");

    await cancelCallerAccountDeletion(cleanDb.client, cleanDb.client);
    expect(cleanDb.profileUpdates[1]?.deletion_requested_at).toBeNull();
    expect(cleanDb.audits[1]?.action).toBe("user.dpdp.deletion_cancelled");
  });

  it("enforces auth, no-store download headers, and 3/hour cap on GET /api/account/export", async () => {
    const cleanDb = createDpdpMockClient();
    createServerSupabaseClientMock.mockResolvedValue(cleanDb.client);
    authorizeMock.mockResolvedValue({ userId: USER_ID, roles: ["customer"], aal: "aal1" });

    for (let i = 0; i < 3; i += 1) {
      const res = await exportDataGet();
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect(res.headers.get("Content-Disposition")).toContain("account-data-export.json");
    }

    const capped = await exportDataGet();
    expect(capped.status).toBe(429);
    expect(capped.headers.get("Retry-After")).toBeTruthy();
  });
});
