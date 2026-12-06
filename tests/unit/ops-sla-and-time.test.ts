// tests/unit/ops-sla-and-time.test.ts
// Unit tests for Asia/Kolkata IST helpers, Chef SLA escalation/auto-cancel, and /api/cron/enforce-slas.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  listOverdueMock,
  claimEscalationMock,
  systemCancelMock,
  getRefundCtxMock,
  createAndApproveRefundMock,
  createRequestedRefundMock,
  updateGatewayMock,
  applyRefundRpcMock,
  createRazorpayRefundMock,
  listActiveAdminsMock,
  dispatchAdminsMock,
  tryDispatchMock,
  insertAuditMock,
  getConfigMock,
  getOpsFlagsMock,
} = vi.hoisted(() => ({
  listOverdueMock: vi.fn(),
  claimEscalationMock: vi.fn(),
  systemCancelMock: vi.fn(),
  getRefundCtxMock: vi.fn(),
  createAndApproveRefundMock: vi.fn(),
  createRequestedRefundMock: vi.fn(),
  updateGatewayMock: vi.fn(),
  applyRefundRpcMock: vi.fn(),
  createRazorpayRefundMock: vi.fn(),
  listActiveAdminsMock: vi.fn().mockResolvedValue(["admin-sla-1"]),
  dispatchAdminsMock: vi.fn().mockResolvedValue(1),
  tryDispatchMock: vi.fn().mockResolvedValue({ inAppWritten: true, emailQueued: false }),
  insertAuditMock: vi.fn().mockResolvedValue({ id: "audit-1" }),
  getConfigMock: vi.fn(),
  getOpsFlagsMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/data/supabase/service", () => ({ createServiceRoleClient: () => ({}) }));
vi.mock("@/server/adapters/notifications/telegram.adapter", () => ({
  sendTelegramMessage: vi.fn().mockResolvedValue({ delivered: true }),
}));
vi.mock("@/server/domains/notifications/notification-bus.service", () => ({
  dispatchToActiveAdmins: dispatchAdminsMock,
  tryDispatchNotification: tryDispatchMock,
}));
vi.mock("@/server/integrations/payments/razorpay-refund.adapter", () => ({
  createRazorpayRefund: createRazorpayRefundMock,
}));
vi.mock("@/server/domains/operations/operations.service", () => ({
  getEffectiveRuntimeConfig: getConfigMock,
  getOpsRuntimeFlags: getOpsFlagsMock,
}));
vi.mock("@/server/data/repositories", () => ({
  listOverduePlacedOrdersForSlaRepo: listOverdueMock,
  claimOrderSlaEscalationRepo: claimEscalationMock,
  systemCancelUnacceptedOrderRepo: systemCancelMock,
  getRefundTargetContext: getRefundCtxMock,
  createAndApproveRefundRow: createAndApproveRefundMock,
  createRequestedRefundRowRepo: createRequestedRefundMock,
  updateRefundGatewayTracking: updateGatewayMock,
  applyRazorpayRefundProcessedRpc: applyRefundRpcMock,
  insertAuditLog: insertAuditMock,
  listActiveAdminUserIds: listActiveAdminsMock,
}));

import { runtimeFallbackDefaults } from "@/config/defaults";
import {
  addDaysToIsoDate,
  getIstCalendarParts,
  getIstDateString,
  getIstMinutesSinceMidnight,
  getIstWeekdayKey,
} from "@/lib/utils/time";
import { enforceChefOrderSlas } from "@/server/domains/operations/sla-enforcer.service";

describe("Centralized Asia/Kolkata IST helpers & Chef SLA Enforcer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getConfigMock.mockResolvedValue({ ...runtimeFallbackDefaults });
    getOpsFlagsMock.mockResolvedValue({ autoCancelOnChefTimeout: true, deliveryPinEnabled: true });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("handles UTC-to-IST midnight rollovers and ISO date math accurately", () => {
    const beforeIstMidnight = new Date("2026-12-03T18:29:59Z");
    const atIstMidnight = new Date("2026-12-03T18:30:00Z");

    expect(getIstDateString(beforeIstMidnight)).toBe("2026-12-03");
    expect(getIstMinutesSinceMidnight(beforeIstMidnight)).toBe(23 * 60 + 59);
    expect(getIstDateString(atIstMidnight)).toBe("2026-12-04");
    expect(getIstMinutesSinceMidnight(atIstMidnight)).toBe(0);
    expect(getIstCalendarParts(atIstMidnight)).toMatchObject({ year: 2026, month: 12, day: 4 });
    expect(getIstWeekdayKey(new Date("2026-12-06T06:00:00+05:30"))).toBe("sun");
    expect(addDaysToIsoDate("2026-02-28", 2)).toBe("2026-03-02");
  });

  it("escalates 10m orders idempotently and auto-cancels 15m orders across Razorpay and Manual UPI", async () => {
    const now = new Date("2026-12-03T07:00:00.000Z");
    listOverdueMock.mockResolvedValue([
      {
        id: "ord-11m",
        order_number: "ORD-11M",
        customer_id: "cust-1",
        kitchen_id: "k-1",
        placed_at: new Date(now.getTime() - 11 * 60_000).toISOString(),
        created_at: new Date(now.getTime() - 11 * 60_000).toISOString(),
        chef_sla_escalated_at: null,
        kitchens: { display_name: "Meera Kitchen", owner_profile_id: "chef-1" },
      },
      {
        id: "ord-16m-rzp",
        order_number: "ORD-16RZP",
        customer_id: "cust-2",
        kitchen_id: "k-2",
        placed_at: new Date(now.getTime() - 16 * 60_000).toISOString(),
        created_at: new Date(now.getTime() - 16 * 60_000).toISOString(),
        chef_sla_escalated_at: "2026-12-03T06:55:00.000Z",
        kitchens: { display_name: "Ghar Rasoi", owner_profile_id: "chef-2" },
      },
      {
        id: "ord-17m-upi",
        order_number: "ORD-17UPI",
        customer_id: "cust-3",
        kitchen_id: "k-3",
        placed_at: new Date(now.getTime() - 17 * 60_000).toISOString(),
        created_at: new Date(now.getTime() - 17 * 60_000).toISOString(),
        chef_sla_escalated_at: "2026-12-03T06:54:00.000Z",
        kitchens: { display_name: "Punjabi Handi", owner_profile_id: "chef-3" },
      },
    ]);
    claimEscalationMock.mockResolvedValueOnce(true);
    systemCancelMock.mockResolvedValue({ cancelled: true });
    getRefundCtxMock
      .mockResolvedValueOnce({
        targetType: "order",
        targetId: "ord-16m-rzp",
        payment: {
          id: "pay-rzp",
          payment_method: "razorpay",
          razorpay_payment_id: "pay_Live99",
          amount_paise: 32000,
        },
        existingRefunds: [],
      })
      .mockResolvedValueOnce({
        targetType: "order",
        targetId: "ord-17m-upi",
        payment: {
          id: "pay-upi",
          payment_method: "manual_upi",
          razorpay_payment_id: null,
          amount_paise: 24000,
        },
        existingRefunds: [],
      });
    createAndApproveRefundMock.mockResolvedValue({ id: "ref-rzp", amount_paise: 32000 });
    createRazorpayRefundMock.mockResolvedValue({
      id: "rfnd_Sla123",
      amount: 32000,
      currency: "INR",
      status: "processed",
    });

    const summary = await enforceChefOrderSlas({ now });
    expect(summary).toEqual({
      scanned: 3,
      escalated: 1,
      autoCancelled: 2,
      razorpayRefundsInitiated: 1,
      manualRefundsQueued: 1,
      errors: 0,
    });
    expect(claimEscalationMock).toHaveBeenCalledTimes(1);
    expect(createAndApproveRefundMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ adminId: "admin-sla-1" })
    );
    expect(updateGatewayMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ providerRefundId: "rfnd_Sla123", providerRefundStatus: "pending" })
    );
    expect(applyRefundRpcMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ razorpayRefundId: "rfnd_Sla123", status: "processed" })
    );
    expect(createRequestedRefundMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ orderId: "ord-17m-upi", idempotencyKey: "sla-cancel:ord-17m-upi" })
    );
  });

  it("enforces Bearer token auth on /api/cron/enforce-slas route", async () => {
    vi.stubEnv("CRON_SECRET", "sla-cron-secret-12345");
    vi.doMock("@/server/domains/operations/sla-enforcer.service", () => ({
      enforceChefOrderSlas: vi.fn().mockResolvedValue({
        scanned: 1,
        escalated: 1,
        autoCancelled: 0,
        razorpayRefundsInitiated: 0,
        manualRefundsQueued: 0,
        errors: 0,
      }),
    }));

    const { GET, POST } = await import("@/app/api/cron/enforce-slas/route");
    const unauth = await GET(new Request("https://foodxo.in/api/cron/enforce-slas"));
    expect(unauth.status).toBe(401);

    const okRes = await POST(
      new Request("https://foodxo.in/api/cron/enforce-slas", {
        method: "POST",
        headers: { Authorization: "Bearer sla-cron-secret-12345" },
      })
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("Cache-Control")).toBe("no-store");
    const body = (await okRes.json()) as { ok: boolean; escalated: number };
    expect(body.ok).toBe(true);
    expect(body.escalated).toBe(1);
  });
});
