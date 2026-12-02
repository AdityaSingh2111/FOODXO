// @vitest-environment jsdom
// tests/components/transactional-order-fold.test.tsx
// Prompt 25-B mobile fold prioritization tests for /orders/[id] UPI hoisting and collapsed disclosures.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));
vi.mock("@/server/actions/payments.actions", () => ({ submitManualUpiUtrAction: vi.fn() }));
vi.mock("@/server/actions/orders.actions", () => ({ cancelCustomerOrderAction: vi.fn() }));
vi.mock("@/server/actions/refunds.actions", () => ({ requestManualRefundAction: vi.fn() }));

import { OrderDetailContent } from "@/features/orders/order-detail-content";

const origMatchMedia = window.matchMedia;

function setMobileSmViewport(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: matches && (query === "(max-width: 639px)" || query === "(max-width: 1023px)"),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
}

afterEach(() => {
  cleanup();
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: origMatchMedia,
  });
  vi.clearAllMocks();
});

describe("Prompt 25-B /orders/[id] Mobile Fold Prioritization", () => {
  it("hoists ManualUpiPanel ahead of collapsed <details> during awaiting_payment and leads with OrderProgressStepper once paid", async () => {
    setMobileSmViewport(true);
    const sharedOrder = {
      orderId: "66666666-6666-4666-8666-666666666666",
      orderNumber: "ORD-2026-0101",
      createdAt: "2026-12-01T06:00:00.000Z",
      subtotalPaise: 36000,
      packagingFeePaise: 3000,
      deliveryFeePaise: 3000,
      discountPaise: 0,
      taxPaise: 0,
      grandTotalPaise: 42000,
      deliveryAddressSnapshot: { recipient_name: "Asha Rao", line1: "12B Park", pincode: "110017" },
      kitchen: { slug: "tiffin-ghar", displayName: "Tiffin Ghar" },
      payment: {
        id: "77777777-7777-4777-8777-777777777777",
        status: "initiated" as const,
        amountPaise: 42000,
        submittedUtr: null,
        verificationNote: null,
      },
      upiInstructions: { merchantVpa: "chef@okaxis", merchantPayeeName: "Tiffin Ghar" },
      orderItems: [
        {
          id: "oi-1",
          menuItemId: "33333333-3333-4333-8333-333333333333",
          name: "Rajma Chawal Bowl",
          quantity: 2,
          unitPricePaise: 18000,
          lineTotalPaise: 36000,
        },
      ],
      refunds: [],
      history: [
        {
          id: "h1",
          fromStatus: "placed" as const,
          toStatus: "preparing" as const,
          actorRole: "chef" as const,
          changedAt: "2026-12-01T06:20:00.000Z",
        },
      ],
      remainingRefundablePaise: 42000,
      cancelBeforeAccept: true,
      cancelCutoffMinutes: 90,
      deliveryWindowStart: "2026-12-01T07:00:00.000Z",
      canReorder: false,
    };

    const { container, rerender } = render(
      <main>
        <OrderDetailContent {...sharedOrder} orderStatus="awaiting_payment" />
      </main>
    );

    const upiHeading = screen.getByText("Complete Manual UPI Payment");
    const itemsSummary = screen.getByText("View order items & bill (₹420)");
    expect(
      upiHeading.compareDocumentPosition(itemsSummary) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(itemsSummary.closest("details")).not.toHaveAttribute("open");
    fireEvent.click(itemsSummary);
    expect(itemsSummary.closest("details")).toHaveAttribute("open");
    expect(await axe(container)).toHaveNoViolations();

    rerender(
      <main>
        <OrderDetailContent {...sharedOrder} orderStatus="preparing" />
      </main>
    );
    expect(screen.queryByText("Complete Manual UPI Payment")).not.toBeInTheDocument();
    expect(screen.getByText("Order progress")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
