// tests/unit/payouts-service.test.ts
// Unit tests verifying deterministic paise settlement engine, batch creation, and paid Chef alerts.

import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  authorizeMock,
  dispatchNotificationMock,
  fetchPayoutStateMock,
  createBatchRepoMock,
  markPaidRepoMock,
} = vi.hoisted(() => ({
  authorizeMock: vi.fn(),
  dispatchNotificationMock: vi.fn().mockResolvedValue({ inAppWritten: true, emailQueued: true }),
  fetchPayoutStateMock: vi.fn(),
  createBatchRepoMock: vi.fn(),
  markPaidRepoMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth/authorize", () => ({ authorize: authorizeMock }));
vi.mock("@/server/security/rate-limit", () => ({ enforceActionRateLimit: vi.fn() }));
vi.mock("@/server/data/supabase/server", () => ({ createServerSupabaseClient: async () => ({}) }));
vi.mock("@/server/data/supabase/service", () => ({ createServiceRoleClient: () => ({}) }));
vi.mock("@/server/domains/notifications/after-flush", () => ({
  scheduleAfterTask: (fn: () => Promise<void>) => void fn(),
}));
vi.mock("@/server/domains/notifications/notification-bus.service", () => ({
  tryDispatchNotification: dispatchNotificationMock,
}));
vi.mock("@/server/data/repositories", () => ({
  createKitchenPayoutBatchRepo: createBatchRepoMock,
  fetchKitchenPayoutStateRepo: fetchPayoutStateMock,
  getKitchenByOwnerId: vi.fn(),
  listAllKitchenPayoutStatesRepo: vi.fn(),
  markKitchenPayoutPaidRepo: markPaidRepoMock,
}));

import { calculateKitchenSettlementSummary } from "@/lib/domain/settlement.engine";
import {
  createKitchenPayoutBatch,
  markKitchenPayoutPaid,
} from "@/server/domains/settlements/payouts.service";

const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const ORDER_ID = "22222222-2222-4222-8222-222222222222";
const REFUND_ID = "33333333-3333-4333-8333-333333333333";
const KITCHEN_ID = "44444444-4444-4444-8444-444444444444";
const PAYOUT_ID = "55555555-5555-4555-8555-555555555555";

const makeBatch = (status: string, utr: string | null = null) => ({
  id: PAYOUT_ID,
  kitchen_id: KITCHEN_ID,
  period_start: "2026-12-01",
  period_end: "2026-12-03",
  gross_paise: 132000,
  commission_paise: 19500,
  adjustments_paise: -10000,
  net_payout_paise: 102500,
  status,
  utr_reference: utr,
  paid_at: utr ? "2026-12-03T11:00:00.000Z" : null,
  notes: null,
  created_at: "2026-12-03T10:00:00.000Z",
});

describe("Payout Settlement Domain Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authorizeMock.mockResolvedValue({ userId: ADMIN_ID, roles: ["admin"], aal: "aal2" });
  });

  it("computes deterministic paise settlements, creates batches, and notifies Chef on paid UTR", async () => {
    const calc = calculateKitchenSettlementSummary({
      orders: [{ subtotalPaise: 30000, packagingFeePaise: 2000, platformFeePaise: 4500 }],
      subscriptions: [{ totalPaise: 100000 }],
      commissionBps: 1500,
      pendingClawbackPaise: 10000,
    });
    expect(calc).toMatchObject({
      grossPaise: 132000,
      commissionPaise: 19500,
      netPayablePaise: 102500,
    });

    fetchPayoutStateMock.mockResolvedValue({
      kitchenId: KITCHEN_ID,
      kitchenName: "Annapurna Rasoi",
      commissionBps: 1500,
      orders: [{ id: ORDER_ID, kitchenNetPaise: 27500 }],
      subscriptions: [],
      clawbacks: [{ refundId: REFUND_ID, referenceLabel: "ORD-1", clawbackPaise: 10000 }],
      summary: calc,
      batches: [],
    });
    createBatchRepoMock.mockResolvedValue(makeBatch("approved"));
    const batch = await createKitchenPayoutBatch({
      kitchenId: KITCHEN_ID,
      periodStart: "2026-12-01",
      periodEnd: "2026-12-03",
    });
    expect(batch.netPayoutPaise).toBe(102500);

    markPaidRepoMock.mockResolvedValue({
      batch: makeBatch("paid", "NEFT26120311"),
      kitchenOwnerProfileId: "chef-owner-1",
      kitchenName: "Annapurna Rasoi",
    });
    const paid = await markKitchenPayoutPaid({
      payoutId: PAYOUT_ID,
      bankReference: "NEFT26120311",
    });
    expect(paid.status).toBe("paid");
    expect(dispatchNotificationMock).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "chef-owner-1", actionUrl: "/chef/payouts" }),
      expect.anything()
    );
  });
});
