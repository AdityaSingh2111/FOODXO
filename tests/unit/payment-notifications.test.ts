// tests/unit/payment-notifications.test.ts
// Unit tests ensuring notifyManualUpiVerified deduplicates customer outbox emails with SQL RPC keys.

import { beforeEach, describe, expect, it, vi } from "vitest";

const { getOrderByIdWithItemsMock, getKitchenOwnerProfileIdMock, tryDispatchNotificationMock } =
  vi.hoisted(() => ({
    getOrderByIdWithItemsMock: vi.fn(),
    getKitchenOwnerProfileIdMock: vi.fn(),
    tryDispatchNotificationMock: vi.fn(),
  }));

vi.mock("server-only", () => ({}));
vi.mock("@/server/data/supabase/service", () => ({
  createServiceRoleClient: vi.fn(() => ({ mock: "svc" })),
}));
vi.mock("@/server/data/repositories", () => ({
  getOrderByIdWithItems: getOrderByIdWithItemsMock,
  getKitchenOwnerProfileId: getKitchenOwnerProfileIdMock,
}));
vi.mock("@/server/domains/notifications/notification-bus.service", () => ({
  dispatchToActiveAdmins: vi.fn(),
  tryDispatchNotification: tryDispatchNotificationMock,
}));

import {
  notifyManualUpiVerified,
  notifyRefundTransition,
} from "@/server/domains/payments/payment-notifications";

describe("notifyManualUpiVerified email outbox key alignment", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getOrderByIdWithItemsMock.mockResolvedValue({
      id: "ord-1",
      order_number: "ORD-20261206-0001",
      customer_id: "cust-1",
      kitchen_id: "kit-1",
    });
    getKitchenOwnerProfileIdMock.mockResolvedValue({ ownerProfileId: "chef-1" });
    tryDispatchNotificationMock.mockResolvedValue({ inAppWritten: true, emailQueued: true });
  });

  it("aligns approved customer emailIdempotencyKey with notify-verify-cust:<payment_id>", async () => {
    await notifyManualUpiVerified({
      payment_id: "pay-123",
      order_id: "ord-1",
      payment_status: "verified",
      order_status: "placed",
      journal_id: "jrn-1",
    });

    expect(tryDispatchNotificationMock).toHaveBeenCalledTimes(2);
    expect(tryDispatchNotificationMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        userId: "cust-1",
        dedupeKey: "payment-verify:cust:pay-123:verified",
        emailIdempotencyKey: "notify-verify-cust:pay-123",
        emailTemplateKey: "customer_order_payment_verified",
      }),
      expect.anything()
    );
    expect(tryDispatchNotificationMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        userId: "chef-1",
        dedupeKey: "chef-new-order:pay-123",
        emailTemplateKey: "chef_new_order_placed",
      }),
      expect.anything()
    );
  });

  it("aligns rejected customer emailIdempotencyKey with notify-reject-cust:<payment_id>", async () => {
    await notifyManualUpiVerified(
      {
        payment_id: "pay-456",
        order_id: "ord-1",
        payment_status: "rejected",
        order_status: "awaiting_payment",
        journal_id: null,
      },
      "UTR mismatch"
    );

    expect(tryDispatchNotificationMock).toHaveBeenCalledTimes(1);
    expect(tryDispatchNotificationMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "cust-1",
        dedupeKey: "payment-verify:cust:pay-456:rejected",
        emailIdempotencyKey: "notify-reject-cust:pay-456",
        emailTemplateKey: "customer_manual_upi_rejected",
      }),
      expect.anything()
    );
  });

  it("aligns refund transition emailIdempotencyKey with SQL RPC keys", async () => {
    await notifyRefundTransition({
      action: "processed",
      customerId: "cust-1",
      orderNumber: "ORD-1",
      result: {
        refund_id: "ref-99",
        order_id: "ord-1",
        payment_id: "pay-1",
        status: "processed",
        amount_paise: 25000,
        external_refund_reference: "EXT-9",
        journal_id: "jrn-1",
      },
    });

    expect(tryDispatchNotificationMock).toHaveBeenCalledWith(
      expect.objectContaining({
        emailIdempotencyKey: "notify-refund-proc:ref-99",
        emailTemplateKey: "customer_refund_processed",
        mandatoryTransactional: true,
      }),
      expect.anything()
    );
  });
});
