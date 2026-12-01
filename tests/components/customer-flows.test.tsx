// @vitest-environment jsdom
// tests/components/customer-flows.test.tsx
// Component interaction, validation, Server Action wiring, and WCAG axe tests for cart builder & manual UPI.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { refreshMock, submitManualUpiUtrActionMock } = vi.hoisted(() => ({
  refreshMock: vi.fn(),
  submitManualUpiUtrActionMock: vi.fn(),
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
    push: vi.fn(),
    refresh: refreshMock,
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

vi.mock("@/server/actions/payments.actions", () => ({
  submitManualUpiUtrAction: submitManualUpiUtrActionMock,
}));

import { ScheduleCartBuilder } from "@/features/discovery/schedule-cart-builder";
import { ManualUpiPanel } from "@/features/orders/manual-upi-panel";

function installDomEnvMocks(): void {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn((query: string): MediaQueryList => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => true),
    })),
  });

  Object.defineProperty(window.navigator, "onLine", {
    configurable: true,
    value: true,
  });
}

const KITCHEN_UUID = "11111111-1111-4111-8111-111111111111";
const SCHEDULE_UUID = "22222222-2222-4222-8222-222222222222";
const SCHEDULE_ITEM_UUID = "33333333-3333-4333-8333-333333333333";
const ORDER_UUID = "66666666-6666-4666-8666-666666666666";
const PAYMENT_UUID = "77777777-7777-4777-8777-777777777777";

describe("Prompt 08 Customer Storefront & Manual UPI Flows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    installDomEnvMocks();
  });

  afterEach(() => {
    cleanup();
  });

  describe("ScheduleCartBuilder", () => {
    it("steps portions within stock/max bounds, updates checkout link, disables expired slots, and passes axe", async () => {
      const futureCutoff = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
      const pastCutoff = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const windowStart = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
      const windowEnd = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();

      const { container } = render(
        <ScheduleCartBuilder
          kitchenId={KITCHEN_UUID}
          kitchenName="Annapurna Home Kitchen"
          isAcceptingOrders
          minOrderPaise={15000}
          schedules={[
            {
              id: SCHEDULE_UUID,
              serviceDate: "2026-11-30",
              mealSlot: "lunch",
              orderCutoffAt: futureCutoff,
              deliveryWindowStart: windowStart,
              deliveryWindowEnd: windowEnd,
              items: [
                {
                  menuScheduleItemId: SCHEDULE_ITEM_UUID,
                  name: "Rajma Chawal Bowl",
                  description: "Slow-simmered Kashmiri rajma with steamed basmati rice",
                  portionDescription: "450g bowl",
                  dietaryType: "veg",
                  allergenTags: ["dairy"],
                  unitPricePaise: 18000,
                  packagingFeePaise: 1500,
                  remainingPortions: 5,
                  maxPerOrder: 2,
                },
              ],
            },
            {
              id: "22222222-2222-4222-8222-222222222299",
              serviceDate: "2026-11-30",
              mealSlot: "dinner",
              orderCutoffAt: pastCutoff,
              deliveryWindowStart: windowStart,
              deliveryWindowEnd: windowEnd,
              items: [
                {
                  menuScheduleItemId: "33333333-3333-4333-8333-333333333399",
                  name: "Closed Slot Thali",
                  description: "Already closed dinner batch",
                  portionDescription: "1 full meal",
                  dietaryType: "veg",
                  allergenTags: [],
                  unitPricePaise: 22000,
                  packagingFeePaise: 1500,
                  remainingPortions: 4,
                  maxPerOrder: 2,
                },
              ],
            },
          ]}
        />
      );

      expect(screen.getByRole("button", { name: "Add Closed Slot Thali" })).toBeDisabled();

      fireEvent.click(screen.getByRole("button", { name: "Add Rajma Chawal Bowl" }));
      const incRajmaBtn = screen.getByRole("button", {
        name: "Increase quantity for Rajma Chawal Bowl",
      });
      fireEvent.click(incRajmaBtn);

      expect(incRajmaBtn).toBeDisabled();
      expect(screen.getByText(/2 items selected/i)).toBeInTheDocument();
      expect(screen.getByText("₹360")).toBeInTheDocument();

      const checkoutLink = screen.getByRole("link", { name: "Proceed to checkout" });
      expect(checkoutLink).toHaveAttribute(
        "href",
        `/checkout?kitchenId=${KITCHEN_UUID}&scheduleId=${SCHEDULE_UUID}&items=${encodeURIComponent(`${SCHEDULE_ITEM_UUID}:2`)}`
      );

      fireEvent.click(
        screen.getByRole("button", { name: "Decrease quantity for Rajma Chawal Bowl" })
      );
      expect(screen.getByText(/1 item selected/i)).toBeInTheDocument();
      expect(incRajmaBtn).not.toBeDisabled();

      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe("ManualUpiPanel", () => {
    it("rejects non-12-digit UTRs inline, surfaces DUPLICATE_UTR, confirms pending state on success, and passes axe", async () => {
      submitManualUpiUtrActionMock
        .mockResolvedValueOnce({
          ok: false,
          error: {
            code: "DUPLICATE_UTR",
            message: "This 12-digit UTR has already been submitted.",
          },
        })
        .mockResolvedValueOnce({
          ok: true,
          data: {
            payment_id: PAYMENT_UUID,
            order_id: ORDER_UUID,
            payment_status: "submitted",
            order_status: "awaiting_payment",
            submitted_utr: "412345678901",
            utr_submitted_at: "2026-11-29T04:00:00.000Z",
          },
        });

      const { container } = render(
        <ManualUpiPanel
          orderId={ORDER_UUID}
          paymentId={PAYMENT_UUID}
          orderStatus="awaiting_payment"
          paymentStatus="initiated"
          amountPaise={42000}
        />
      );

      const utrInput = screen.getByLabelText("12-digit UPI UTR reference");
      fireEvent.change(utrInput, { target: { value: "12345" } });
      fireEvent.click(screen.getByRole("button", { name: "Submit 12-digit UTR" }));

      expect(
        await screen.findByText("UTR must be an exact 12-digit numeric reference.")
      ).toBeInTheDocument();
      expect(submitManualUpiUtrActionMock).not.toHaveBeenCalled();
      expect(await axe(container)).toHaveNoViolations();

      fireEvent.change(utrInput, { target: { value: "412345678901" } });
      fireEvent.click(screen.getByRole("button", { name: "Submit 12-digit UTR" }));

      expect(
        await screen.findByText("This 12-digit UTR has already been submitted.")
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Submit 12-digit UTR" }));

      expect(
        await screen.findByText("UTR Submitted — Pending Admin Verification")
      ).toBeInTheDocument();
      expect(screen.getByText("412345678901")).toBeInTheDocument();
      expect(refreshMock).toHaveBeenCalled();
    });
  });
});
