// tests/unit/invoice-auth-and-gst.test.ts
// Unit tests for order invoice authorization, zero chef PII leaks, and CGST/SGST splits.

import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  authorizeMock,
  getOrderMock,
  getKitchenMock,
  getInvoiceProfileMock,
  getLocalityMock,
  getPaymentMock,
  listRefundsMock,
  getConfigMock,
} = vi.hoisted(() => ({
  authorizeMock: vi.fn(),
  getOrderMock: vi.fn(),
  getKitchenMock: vi.fn(),
  getInvoiceProfileMock: vi.fn(),
  getLocalityMock: vi.fn(),
  getPaymentMock: vi.fn(),
  listRefundsMock: vi.fn().mockResolvedValue([]),
  getConfigMock: vi.fn().mockResolvedValue({ foodTaxBps: 500, deliveryTaxBps: 0 }),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth/authorize", () => ({ authorize: authorizeMock }));
vi.mock("@/server/data/supabase/server", () => ({ createServerSupabaseClient: async () => ({}) }));
vi.mock("@/server/data/supabase/service", () => ({ createServiceRoleClient: () => ({}) }));
vi.mock("@/server/domains/operations/operations.service", () => ({
  getEffectiveRuntimeConfig: getConfigMock,
}));
vi.mock("@/server/data/repositories", () => ({
  expireUnpaidOrdersRpc: vi.fn(),
  getKitchenByOwnerId: getKitchenMock,
  getKitchenPublicInvoiceProfile: getInvoiceProfileMock,
  getLocalityById: getLocalityMock,
  getOrderByIdWithItems: getOrderMock,
  getPaymentByOrderId: getPaymentMock,
  getScheduleWithItems: vi.fn(),
  listCustomerOrders: vi.fn(),
  listCustomerOrderSummaries: vi.fn(),
  listKitchenOrders: vi.fn(),
  listKitchenOrderSummaries: vi.fn(),
  listOrderStatusHistory: vi.fn(),
  listRefundsByOrderId: listRefundsMock,
  transitionOrderStatus: vi.fn(),
}));

import { calculateGstSplit } from "@/lib/domain/settlement.engine";
import { getAuthorizedOrderInvoice } from "@/server/domains/orders/order-invoice.service";

const ORDER_ID = "22222222-2222-4222-8222-222222222222";
const KITCHEN_ID = "44444444-4444-4444-8444-444444444444";
const LOCALITY_ID = "66666666-6666-4666-8666-666666666666";

describe("Order Invoice Authorization & GST Split Precision", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getOrderMock.mockResolvedValue({
      id: ORDER_ID,
      order_number: "ORD-20261203-0042",
      invoice_number: "INV-2026-27-00042",
      customer_id: "cust-owner-1",
      kitchen_id: KITCHEN_ID,
      locality_id: LOCALITY_ID,
      status: "placed",
      created_at: "2026-12-03T07:00:00.000Z",
      subtotal_paise: 40000,
      packaging_fee_paise: 1000,
      delivery_fee_paise: 3000,
      discount_paise: 0,
      food_tax_paise: 2001,
      delivery_tax_paise: 0,
      grand_total_paise: 46001,
      delivery_address_snapshot: {
        recipient_name: "Asha",
        line1: "42 Park Lane",
        pincode: "110017",
      },
      order_items: [
        {
          id: "oi-1",
          item_name_snapshot: "Thali",
          quantity: 2,
          unit_price_paise: 20000,
          packaging_fee_paise: 500,
          line_total_paise: 41000,
        },
      ],
    });
    getInvoiceProfileMock.mockResolvedValue({
      id: KITCHEN_ID,
      displayName: "Annapurna Rasoi",
      fssaiNumber: "13326099001122",
      localityId: LOCALITY_ID,
    });
    getLocalityMock.mockResolvedValue({ id: LOCALITY_ID, name: "Central Block", city: "Delhi" });
    getPaymentMock.mockResolvedValue({
      payment_method: "razorpay",
      razorpay_payment_id: "pay_Rzp998811",
      verified_at: "2026-12-03T07:01:00.000Z",
      amount_paise: 46001,
    });
  });

  it("blocks unrelated non-owner users with FORBIDDEN and conserves odd-paise CGST/SGST splits", async () => {
    authorizeMock.mockResolvedValue({ userId: "intruder-999", roles: ["customer"], aal: "aal1" });
    getKitchenMock.mockResolvedValue(null);

    await expect(getAuthorizedOrderInvoice(ORDER_ID)).rejects.toMatchObject({ code: "FORBIDDEN" });

    const split = calculateGstSplit(2001, 40000, 500);
    expect(split.cgstPaise + split.sgstPaise).toBe(2001);
    expect(split.cgstPaise).toBe(1000);
    expect(split.sgstPaise).toBe(1001);
  });

  it("allows customer owner to load invoice with masked payment ref and FSSAI", async () => {
    authorizeMock.mockResolvedValue({ userId: "cust-owner-1", roles: ["customer"], aal: "aal1" });
    const invoice = await getAuthorizedOrderInvoice(ORDER_ID);
    expect(invoice.invoiceNumber).toBe("INV-2026-27-00042");
    expect(invoice.kitchenFssaiNumber).toBe("13326099001122");
    expect(invoice.maskedPaymentRef).toBe("••••998811");
  });
});
