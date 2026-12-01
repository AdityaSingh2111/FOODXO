// @vitest-environment jsdom
// tests/components/sprint3-checkout-upi.test.tsx
// Component + axe tests covering Sprint 3 checkout steppers, mobile pay bar, mobile-first UPI QR, UTR guide, and tiffin quick dates.
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { placeOrderMock, pushMock } = vi.hoisted(() => ({
  placeOrderMock: vi.fn(),
  pushMock: vi.fn(),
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

vi.mock("@/server/actions/checkout.actions", () => ({ placeOrderAction: placeOrderMock }));
vi.mock("@/server/actions/identity.actions", () => ({
  createAddressAction: vi.fn(),
  updateAddressAction: vi.fn(),
  deleteAddressAction: vi.fn(),
}));
vi.mock("@/server/actions/subscriptions.actions", () => ({ createSubscriptionAction: vi.fn() }));

import { CheckoutFlow } from "@/features/checkout/checkout-flow";
import { UpiQrCard } from "@/features/orders/upi-qr-card";
import { UpiUtrForm } from "@/features/orders/upi-utr-form";
import { SubscribePlanModal } from "@/features/subscriptions/subscribe-plan-modal";

const origMatchMedia = window.matchMedia;

function setViewportMatch(matcher: (query: string) => boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: matcher(query),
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
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: origMatchMedia,
  });
  vi.clearAllMocks();
});

const KITCHEN_ID = "11111111-1111-4111-8111-111111111111";
const SCHEDULE_ID = "22222222-2222-4222-8222-222222222222";
const ITEM_ID = "33333333-3333-4333-8333-333333333333";
const ADDRESS_ID = "44444444-4444-4444-8444-444444444444";
const LOCALITY_ID = "55555555-5555-4555-8555-555555555555";

const TEST_SCHEDULE = {
  id: SCHEDULE_ID,
  serviceDate: "2026-12-03",
  mealSlot: "lunch",
  orderCutoffAt: "2026-12-03T04:00:00.000Z",
  deliveryWindowStart: "12:30",
  deliveryWindowEnd: "13:30",
} as const;
const TEST_ADDRESS = {
  id: ADDRESS_ID,
  label: "Home",
  recipientName: "Asha Sharma",
  recipientPhone: "9876543210",
  line1: "Block A",
  line2: "Floor 2",
  landmark: "Near Park",
  localityId: LOCALITY_ID,
  localityName: "Malviya Nagar",
  pincode: "110017",
  isDefault: true,
} as const;
const WEEKLY_MENU = {
  mon: "Rajma Chawal",
  tue: "Kadhi Rice",
  wed: "Dal Makhani",
  thu: "Chole Chawal",
  fri: "Palak Paneer",
  sat: "Veg Biryani",
} as const;

describe("Prompt 24-C Sprint 3 Checkout Steppers, Mobile UPI & Tiffin Date Chips", () => {
  it("supports inline checkout quantity steppers, dynamic pricing, empty recovery, and mobile pay bar", async () => {
    setViewportMatch((q) => q === "(max-width: 1023px)");
    const { container } = render(
      <CheckoutFlow
        kitchen={{
          id: KITCHEN_ID,
          slug: "tiffin-ghar",
          displayName: "Tiffin Ghar",
          localityId: LOCALITY_ID,
          commissionBps: 1000,
        }}
        schedule={TEST_SCHEDULE}
        items={[
          {
            menuScheduleItemId: ITEM_ID,
            name: "Dal Tadka Thali",
            portionDescription: "1 full meal",
            dietaryType: "veg",
            unitPricePaise: 16000,
            packagingFeePaise: 1000,
            quantity: 1,
            maxAllowed: 3,
          },
        ]}
        initialAddresses={[TEST_ADDRESS]}
        localities={[{ id: LOCALITY_ID, name: "Malviya Nagar", city: "New Delhi" }]}
        pricingConfig={{
          minOrderPaise: 10000,
          deliveryFeePaise: 3000,
          freeDeliveryThresholdPaise: 50000,
          foodTaxBps: 0,
          deliveryTaxBps: 0,
        }}
      />
    );

    expect(screen.getByRole("region", { name: "Checkout payment bar" })).toHaveTextContent("₹200");
    expect(screen.getByRole("button", { name: "Place Order & Pay" })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.click(screen.getByRole("button", { name: "Increase quantity for Dal Tadka Thali" }));
    expect(screen.getByRole("region", { name: "Checkout payment bar" })).toHaveTextContent("₹370");

    fireEvent.click(screen.getByRole("button", { name: "Decrease quantity for Dal Tadka Thali" }));
    fireEvent.click(screen.getByRole("button", { name: "Decrease quantity for Dal Tadka Thali" }));
    expect(screen.getByText("Your checkout bag is empty")).toBeInTheDocument();
  });

  it("renders mobile-first UPI deep-link CTA + collapsed QR toggle, UTR counter, and tiffin date chips", async () => {
    setViewportMatch((q) => q === "(max-width: 639px)");
    const { rerender, container } = render(
      <UpiQrCard
        amountPaise={42000}
        merchantVpa="chef@okaxis"
        merchantPayeeName="Tiffin Ghar"
        orderNumber="ORD-101"
        copiedVpa={false}
        onCopyVpa={vi.fn()}
      />
    );

    expect(screen.getByRole("link", { name: "Pay ₹420 via UPI App" })).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "UPI Payment QR Code" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Show QR code/ }));
    expect(screen.getByRole("img", { name: "UPI Payment QR Code" })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    rerender(
      <UpiUtrForm
        inputId="utr-test"
        label="12-digit UPI UTR reference"
        value="412398"
        onDigitChange={vi.fn()}
        onSubmit={vi.fn()}
        isSubmitting={false}
        submitLabel="Submit 12-digit UTR"
        submittingLabel="Submitting..."
      />
    );
    expect(screen.getByText("6 / 12 digits")).toBeInTheDocument();
    expect(screen.getByText("Where do I find my 12-digit UTR?")).toBeInTheDocument();

    render(
      <SubscribePlanModal
        plan={{
          id: ITEM_ID,
          kitchenId: KITCHEN_ID,
          name: "Trial Tiffin",
          planType: "trial_3d",
          mealSlot: "lunch",
          dietaryType: "veg",
          serviceDays: "everyday",
          maxSkips: 1,
          mealCredits: 3,
          pricePaise: 42000,
          cutoffTimeIst: "09:00:00",
          weeklyMenu: WEEKLY_MENU,
        }}
        kitchenName="Tiffin Ghar"
        kitchenSlug="tiffin-ghar"
        addresses={[TEST_ADDRESS]}
        isAuthenticated={true}
        defaultStartDate="2026-12-03"
        maxStartDate="2027-01-15"
        onClose={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Next Monday" }));
    expect(screen.getByLabelText(/^Start date \(/i)).toHaveValue("2026-12-07");
  });
});
