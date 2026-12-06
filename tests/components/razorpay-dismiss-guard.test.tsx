// @vitest-environment jsdom
// tests/components/razorpay-dismiss-guard.test.tsx
// Component tests ensuring modal.ondismiss, payment.failed, and HTTP 402 keep users on checkout with cart intact.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { initiateRazorpayMock, pushMock, refreshMock } = vi.hoisted(() => ({
  initiateRazorpayMock: vi.fn(),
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
  useRouter: () => ({ push: pushMock, refresh: refreshMock, replace: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/server/actions/checkout.actions", () => ({
  initiateRazorpayOrderCheckoutAction: initiateRazorpayMock,
  placeOrderAction: vi.fn(),
}));
vi.mock("@/server/actions/identity.actions", () => ({
  createAddressAction: vi.fn(),
  updateAddressAction: vi.fn(),
  deleteAddressAction: vi.fn(),
}));

import { CheckoutFlow } from "@/features/checkout/checkout-flow";
import { resetRazorpayScriptLoaderForTests } from "@/lib/payments/razorpay-script";

const PROPS = {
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
      recipientName: "Asha",
      recipientPhone: "+919876543210",
      line1: "42 Park Lane",
      line2: null,
      landmark: "Central Park",
      pincode: "110017",
    },
  ],
  localities: [{ id: "55555555-5555-4555-8555-555555555555", name: "Central", city: "Delhi" }],
  pricingConfig: {
    minOrderPaise: 15000,
    deliveryFeePaise: 3000,
    freeDeliveryThresholdPaise: 49900,
    foodTaxBps: 0,
    deliveryTaxBps: 0,
  },
};

describe("Razorpay Dismissal & Uncaptured Verify Protection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRazorpayScriptLoaderForTests();
    document.querySelectorAll('script[src*="razorpay.com"]').forEach((el) => el.remove());
    delete (window as unknown as { Razorpay?: unknown }).Razorpay;
    localStorage.setItem("cart:22222222-2222-4222-8222-222222222222", "kept");
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("never redirects or clears cart on modal.ondismiss and stays on checkout on HTTP 402 verify failure", async () => {
    initiateRazorpayMock.mockResolvedValue({
      ok: true,
      data: {
        paymentId: "pay-1",
        targetType: "order",
        targetId: "ord-unpaid",
        referenceNumber: "ORD-UNPAID",
        razorpayOrderId: "order_Dismiss1",
        amountPaise: 42000,
        currency: "INR",
        keyId: "rzp_test_ui",
        prefill: { name: "Asha" },
      },
    });
    const fetchSpy = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: false,
          error: "Payment not completed — retry or switch payment method.",
        }),
        {
          status: 402,
        }
      )
    );
    vi.stubGlobal("fetch", fetchSpy);

    let onDismissCb: (() => void) | undefined;
    let handlerCb: ((p: unknown) => void) | undefined;
    (window as unknown as { Razorpay: unknown }).Razorpay = function MockRzp(opts: {
      handler: (p: unknown) => void;
      modal?: { ondismiss?: () => void };
    }) {
      handlerCb = opts.handler;
      onDismissCb = opts.modal?.ondismiss;
      return { open: vi.fn(), on: vi.fn() };
    };

    render(
      <CheckoutFlow
        {...PROPS}
        paymentAvailability={{ razorpayAvailable: true, manualUpiAvailable: true }}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Pay ₹420 via UPI \/ Card/i }));
    const injected = document.querySelector(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    await act(async () => {
      injected?.dispatchEvent(new Event("load"));
    });

    await waitFor(() => expect(onDismissCb).toBeDefined());
    act(() => onDismissCb?.());
    expect(pushMock).not.toHaveBeenCalled();
    expect(localStorage.getItem("cart:22222222-2222-4222-8222-222222222222")).toBe("kept");
    expect(
      screen.getAllByText(/Payment not completed — retry or switch payment method/i).length
    ).toBeGreaterThanOrEqual(1);

    await act(async () => {
      handlerCb?.({
        razorpay_order_id: "order_Dismiss1",
        razorpay_payment_id: "pay_Fail1",
        razorpay_signature: "sig_abc1234567890abcdef",
      });
    });

    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    expect(pushMock).not.toHaveBeenCalled();
  });

  it("handles HTTP 202 pendingCapture calmly as authorized awaiting bank confirmation without onError", async () => {
    const errorSpy = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            verified: false,
            pendingCapture: true,
            redirectUrl: "/orders/ord-202",
          }),
          { status: 202 }
        )
      )
    );
    let handlerCb: ((p: unknown) => void) | undefined;
    (window as unknown as { Razorpay: unknown }).Razorpay = function MockRzp(opts: {
      handler: (p: unknown) => void;
    }) {
      handlerCb = opts.handler;
      return { open: vi.fn(), on: vi.fn() };
    };
    const { RazorpayCheckoutButton } = await import("@/features/checkout/razorpay-checkout-button");
    render(
      <RazorpayCheckoutButton
        amountPaise={42000}
        onCreateGatewayOrder={initiateRazorpayMock.mockResolvedValueOnce({
          ok: true,
          data: {
            paymentId: "pay-202",
            targetType: "order",
            targetId: "ord-202",
            referenceNumber: "ORD-202",
            razorpayOrderId: "order_Auth202",
            amountPaise: 42000,
            currency: "INR",
            keyId: "rzp_test_ui",
            prefill: { name: "Asha" },
          },
        })}
        onError={errorSpy}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /Pay/i }));
    await waitFor(() => expect(handlerCb).toBeDefined());
    await act(async () => {
      handlerCb?.({
        razorpay_order_id: "order_Auth202",
        razorpay_payment_id: "pay_Auth202",
        razorpay_signature: "sig_1234567890abcdef",
      });
    });
    expect(
      await screen.findByText(/Payment authorized — confirming with bank/i)
    ).toBeInTheDocument();
    expect(errorSpy).not.toHaveBeenCalled();
  });
});
