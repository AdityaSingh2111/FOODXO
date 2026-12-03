// tests/unit/payouts-settlement.test.ts
// Repository unit tests verifying double-payout CONFLICT guards, balanced ledger lines, and audit logs.

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  createKitchenPayoutBatchRepo,
  markKitchenPayoutPaidRepo,
} from "@/server/data/repositories/payouts.repo";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const KITCHEN_ID = "44444444-4444-4444-8444-444444444444";
const PAYOUT_ID = "55555555-5555-4555-8555-555555555555";
const ORDER_ID = "22222222-2222-4222-8222-222222222222";

describe("Kitchen Payout Repository Ledger & Double-Inclusion Guards", () => {
  it("throws CONFLICT when attempting to settle an already settled order", async () => {
    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === "kitchen_payout_orders") {
          return {
            select: () => ({ in: async () => ({ data: [{ order_id: ORDER_ID }], error: null }) }),
          };
        }
        throw new Error(`Unexpected table ${table}`);
      }),
    } as unknown as TypedSupabaseClient;

    await expect(
      createKitchenPayoutBatchRepo(mockDb, {
        kitchenId: KITCHEN_ID,
        adminId: ADMIN_ID,
        periodStart: "2026-12-01",
        periodEnd: "2026-12-03",
        grossPaise: 40000,
        commissionPaise: 6000,
        adjustmentsPaise: 0,
        netPayoutPaise: 34000,
        orders: [{ orderId: ORDER_ID, kitchenNetPaise: 34000 }],
        subscriptions: [],
        clawbacks: [],
      })
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("posts balanced KITCHEN_PAYABLE debit and PLATFORM_BANK credit ledger entries before paid status", async () => {
    const ledgerInserts: unknown[] = [];
    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === "kitchen_payouts") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: PAYOUT_ID,
                    kitchen_id: KITCHEN_ID,
                    period_start: "2026-12-01",
                    period_end: "2026-12-03",
                    net_payout_paise: 85000,
                    status: "approved",
                    kitchens: { owner_profile_id: "chef-1", display_name: "Annapurna Rasoi" },
                  },
                  error: null,
                }),
              }),
            }),
            update: (patch: Record<string, unknown>) => ({
              eq: () => ({
                select: () => ({
                  single: async () => ({
                    data: {
                      id: PAYOUT_ID,
                      kitchen_id: KITCHEN_ID,
                      ...patch,
                      net_payout_paise: 85000,
                    },
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "ledger_journals") {
          return {
            select: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
            }),
            insert: () => ({
              select: () => ({ single: async () => ({ data: { id: "jrn-pay-1" }, error: null }) }),
            }),
          };
        }
        if (table === "ledger_entries") {
          return {
            insert: async (rows: unknown[]) => {
              ledgerInserts.push(...rows);
              return { error: null };
            },
          };
        }
        if (table === "audit_logs") {
          return {
            insert: () => ({
              select: () => ({ single: async () => ({ data: { id: "aud-1" }, error: null }) }),
            }),
          };
        }
        throw new Error(`Unexpected table ${table}`);
      }),
    } as unknown as TypedSupabaseClient;

    const result = await markKitchenPayoutPaidRepo(mockDb, {
      payoutId: PAYOUT_ID,
      adminId: ADMIN_ID,
      bankReference: "NEFT26120355",
    });

    expect(result.batch.status).toBe("paid");
    expect(result.batch.utr_reference).toBe("NEFT26120355");
    expect(ledgerInserts).toEqual([
      expect.objectContaining({
        account_code: "KITCHEN_PAYABLE",
        direction: "debit",
        amount_paise: 85000,
      }),
      expect.objectContaining({
        account_code: "PLATFORM_BANK",
        direction: "credit",
        amount_paise: 85000,
      }),
    ]);
  });
});
