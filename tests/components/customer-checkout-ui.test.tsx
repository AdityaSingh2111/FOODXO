// @vitest-environment jsdom
// tests/components/customer-checkout-ui.test.tsx
// Component interaction, pricing breakdown, idempotency, and WCAG axe tests for CheckoutFlow.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { pushMock, placeOrderActionMock } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  placeOrderActionMock: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
    refresh: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

vi.mock("@/server/actions/checkout.actions", () => ({
  placeOrderAction: placeOrderActionMock,
}));

vi.mock("@/server/actions/identity.actions", () => ({
  createAddressAction: vi.fn(),
  updateAddressAction: vi.fn(),
  deleteAddressAction: vi.fn(),
}));

import { CheckoutFlow } from "@/features/checkout/checkout-flow";

const KITCHEN_UUID = "11111111-1111-4111-8111-111111111111";
const SCHEDULE_UUID = "22222222-2222-4222-8222-222222222222";
const SCHEDULE_ITEM_UUID = "33333333-3333-4333-8333-333333333333";
const ADDRESS_UUID = "44444444-4444-4444-8444-444444444444";
const LOCALITY_UUID = "55555555-5555-4555-8555-555555555555";
const ORDER_UUID = "66666666-6666-4666-8666-666666666666";
const PAYMENT_UUID = "77777777-7777-4777-8777-777777777777";

describe("Prompt 08 CheckoutFlow UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("displays pricing breakdown, submits idempotent order, surfaces OUT_OF_STOCK errors, and passes axe", async () => {
    placeOrderActionMock
      .mockResolvedValueOnce({
        ok: false,
        error: {
          code: "OUT_OF_STOCK",
          message: "Insufficient remaining portions for selected dish.",
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          order_id: ORDER_UUID,
          order_number: "ORD-2026-0101",
          invoice_number: "INV-2026-0101",
          status: "awaiting_payment",
          payment_id: PAYMENT_UUID,
          payment_status: "initiated",
          subtotal_paise: 36000,
          packaging_fee_paise: 3000,
          delivery_fee_paise: 3000,
          discount_paise: 0,
          food_tax_paise: 0,
          delivery_tax_paise: 0,
          grand_total_paise: 42000,
          platform_fee_paise: 5400,
          kitchen_net_paise: 30600,
          expires_at: null,
          idempotent_replay: false,
          pricingPreview: {
            subtotalPaise: 36000,
            packagingFeePaise: 3000,
            deliveryFeePaise: 3000,
            discountPaise: 0,
            foodTaxPaise: 0,
            deliveryTaxPaise: 0,
            grandTotalPaise: 42000,
            platformFeePaise: 5400,
            kitchenNetPaise: 30600,
          },
        },
      });

    const futureCutoff = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

    const { container } = render(
      <CheckoutFlow
        kitchen={{
          id: KITCHEN_UUID,
          slug: "annapurna-kitchen",
          displayName: "Annapurna Home Kitchen",
          localityId: LOCALITY_UUID,
          commissionBps: 1500,
        }}
        schedule={{
          id: SCHEDULE_UUID,
          serviceDate: "2026-11-30",
          mealSlot: "lunch",
          orderCutoffAt: futureCutoff,
          deliveryWindowStart: futureCutoff,
          deliveryWindowEnd: futureCutoff,
        }}
        items={[
          {
            menuScheduleItemId: SCHEDULE_ITEM_UUID,
            name: "Rajma Chawal Bowl",
            portionDescription: "450g bowl",
            dietaryType: "veg",
            unitPricePaise: 18000,
            packagingFeePaise: 1500,
            quantity: 2,
          },
        ]}
        initialAddresses={[
          {
            id: ADDRESS_UUID,
            localityId: LOCALITY_UUID,
            label: "Home",
            recipientName: "Asha Kulkarni",
            recipientPhone: "+919876543210",
            line1: "42 Park Avenue",
            line2: null,
            landmark: "Near Central Park",
            pincode: "110060",
          },
        ]}
        localities={[{ id: LOCALITY_UUID, name: "Central Block", city: "New Delhi" }]}
        pricingConfig={{
          minOrderPaise: 15000,
          deliveryFeePaise: 3000,
          freeDeliveryThresholdPaise: 49900,
          foodTaxBps: 0,
          deliveryTaxBps: 0,
        }}
      />
    );

    expect(screen.getByText("₹420")).toBeInTheDocument();
    expect(screen.queryByText("Taxes")).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    const placeBtn = screen.getByRole("button", { name: "Proceed to UPI payment" });
    fireEvent.click(placeBtn);

    expect(
      await screen.findByText("Insufficient remaining portions for selected dish.")
    ).toBeInTheDocument();

    fireEvent.click(placeBtn);

    await waitFor(() => {
      expect(placeOrderActionMock).toHaveBeenCalledTimes(2);
    });
    expect(placeOrderActionMock.mock.calls[0]?.[0]).toMatchObject({
      addressId: ADDRESS_UUID,
      kitchenId: KITCHEN_UUID,
      scheduleId: SCHEDULE_UUID,
    });
    expect(pushMock).toHaveBeenCalledWith(`/orders/${ORDER_UUID}`);
  });
});
