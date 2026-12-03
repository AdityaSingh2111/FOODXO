// @vitest-environment jsdom
// tests/components/razorpay-checkout-ui.test.tsx
// Component tests verifying lazy Razorpay script load, Manual UPI fallback, and admin webhook alert UI.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { initiateRazorpayMock, placeOrderMock, pushMock, refreshMock } = vi.hoisted(() => ({
  initiateRazorpayMock: vi.fn(),
  placeOrderMock: vi.fn(),
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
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
    refresh: refreshMock,
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));
vi.mock("@/server/actions/checkout.actions", () => ({
  initiateRazorpayOrderCheckoutAction: initiateRazorpayMock,
  placeOrderAction: placeOrderMock,
}));
vi.mock("@/server/actions/identity.actions", () => ({
  createAddressAction: vi.fn(),
  updateAddressAction: vi.fn(),
  deleteAddressAction: vi.fn(),
}));

import { FailedWebhooksCard } from "@/features/admin/failed-webhooks-card";
import { CheckoutFlow } from "@/features/checkout/checkout-flow";
import { resetRazorpayScriptLoaderForTests } from "@/lib/payments/razorpay-script";

const SHARED_PROPS = {
  kitchen: {
    id: "11111111-1111-4111-8111-111111111111",
    slug: "annapurna-kitchen",
    displayName: "Annapurna Home Kitchen",
    localityId: "55555555-5555-4555-8555-555555555555",
    commissionBps: 1500,
  },
  schedule: {
    id: "22222222-2222-4222-8222-222222222222",
    serviceDate: "2026-12-03",
    mealSlot: "lunch",
    orderCutoffAt: new Date(Date.now() + 2 * 3600_000).toISOString(),
    deliveryWindowStart: "12:00",
    deliveryWindowEnd: "13:30",
  },
  items: [
    {
      menuScheduleItemId: "33333333-3333-4333-8333-333333333333",
      name: "Rajma Chawal Bowl",
      portionDescription: "450g",
      dietaryType: "veg" as const,
      unitPricePaise: 18000,
      packagingFeePaise: 1500,
      quantity: 2,
    },
  ],
  initialAddresses: [
    {
      id: "44444444-4444-4444-8444-444444444444",
      localityId: "55555555-5555-4555-8555-555555555555",
      label: "Home",
      recipientName: "Asha Sharma",
      recipientPhone: "+919876543210",
      line1: "42 Park Lane",
      line2: null,
      landmark: "Near Central Park",
      pincode: "110017",
    },
  ],
  localities: [
    { id: "55555555-5555-4555-8555-555555555555", name: "Central Block", city: "Delhi" },
  ],
  pricingConfig: {
    minOrderPaise: 15000,
    deliveryFeePaise: 3000,
    freeDeliveryThresholdPaise: 49900,
    foodTaxBps: 0,
    deliveryTaxBps: 0,
  },
};

describe("Razorpay Checkout UI, Lazy Script Load & Manual UPI Fallback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRazorpayScriptLoaderForTests();
    document.querySelectorAll('script[src*="razorpay.com"]').forEach((el) => el.remove());
    delete (window as unknown as { Razorpay?: unknown }).Razorpay;
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("does not inject checkout.js before click, launches Razorpay on click, and verifies payment", async () => {
    initiateRazorpayMock.mockResolvedValueOnce({
      ok: true,
      data: {
        paymentId: "pay-1",
        targetType: "order",
        targetId: "ord-1",
        referenceNumber: "ORD-20261203-0001",
        razorpayOrderId: "order_RzpUi1",
        amountPaise: 42000,
        currency: "INR",
        keyId: "rzp_test_ui",
        prefill: { name: "Asha Sharma", email: "asha@example.test" },
      },
    });
    const fetchSpy = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true, verified: true, redirectUrl: "/orders/ord-1" }), {
        status: 200,
      })
    );
    vi.stubGlobal("fetch", fetchSpy);

    const openSpy = vi.fn();
    let capturedHandler: ((p: unknown) => void) | undefined;
    const { container } = render(
      <CheckoutFlow
        {...SHARED_PROPS}
        paymentAvailability={{ razorpayAvailable: true, manualUpiAvailable: true }}
      />
    );

    expect(
      document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]')
    ).toBeNull();
    expect(screen.getByRole("radio", { name: /UPI \/ Cards/i })).toBeChecked();
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.click(screen.getByRole("button", { name: /Pay ₹420 via UPI \/ Card/i }));
    await waitFor(() => {
      expect(
        document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]')
      ).not.toBeNull();
    });

    (window as unknown as { Razorpay: unknown }).Razorpay = function MockRazorpay(opts: {
      handler: (p: unknown) => void;
    }) {
      capturedHandler = opts.handler;
      return { open: openSpy, on: vi.fn() };
    };
    const injected = document.querySelector(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    await act(async () => {
      injected?.dispatchEvent(new Event("load"));
    });

    await waitFor(() => expect(openSpy).toHaveBeenCalledTimes(1));
    await act(async () => {
      capturedHandler?.({
        razorpay_order_id: "order_RzpUi1",
        razorpay_payment_id: "pay_RzpUi1",
        razorpay_signature: "sig_abc1234567890abcdef",
      });
    });

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/payments/razorpay/verify",
        expect.objectContaining({ method: "POST" })
      );
      expect(pushMock).toHaveBeenCalledWith("/orders/ord-1");
    });
  });

  it("toggles cleanly to Manual UPI fallback and renders Manual UPI directly when gateway is off", async () => {
    const { container, rerender } = render(
      <CheckoutFlow
        {...SHARED_PROPS}
        paymentAvailability={{ razorpayAvailable: true, manualUpiAvailable: true }}
      />
    );

    fireEvent.click(screen.getByRole("radio", { name: /Manual UPI QR/i }));
    expect(screen.getByRole("button", { name: /Proceed to UPI payment/i })).toBeInTheDocument();

    rerender(
      <CheckoutFlow
        {...SHARED_PROPS}
        paymentAvailability={{ razorpayAvailable: false, manualUpiAvailable: true }}
      />
    );
    expect(screen.queryByRole("button", { name: /via UPI \/ Card/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Proceed to UPI payment/i })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders Admin FailedWebhooksCard with sanitized details and 0 axe violations", async () => {
    const { container } = render(
      <FailedWebhooksCard
        count={1}
        events={[
          {
            id: "wh-1",
            provider: "razorpay",
            eventType: "payment.captured",
            externalEventId: "evt_dead_1",
            errorMessage: "amount_mismatch: expected 42000",
            attemptCount: 2,
            createdAt: "2026-12-03T10:00:00.000Z",
          },
        ]}
      />
    );
    expect(screen.getByText(/Gateway Webhook Anomalies/i)).toBeInTheDocument();
    expect(screen.getByText(/amount_mismatch/i)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
