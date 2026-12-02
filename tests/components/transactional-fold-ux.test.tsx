// @vitest-environment jsdom
// tests/components/transactional-fold-ux.test.tsx
// Prompt 25-B mobile fold prioritization tests for /checkout single-row address and CheckoutAddressSheet.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { placeOrderMock } = vi.hoisted(() => ({ placeOrderMock: vi.fn() }));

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
vi.mock("@/server/actions/checkout.actions", () => ({ placeOrderAction: placeOrderMock }));
vi.mock("@/server/actions/identity.actions", () => ({
  createAddressAction: vi.fn(),
  updateAddressAction: vi.fn(),
  deleteAddressAction: vi.fn(),
}));

import { CheckoutFlow } from "@/features/checkout/checkout-flow";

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

const K_ID = "11111111-1111-4111-8111-111111111111";
const SCH_ID = "22222222-2222-4222-8222-222222222222";
const ITM_ID = "33333333-3333-4333-8333-333333333333";
const HOME_ID = "44444444-4444-4444-8444-444444444444";
const OFFICE_ID = "44444444-4444-4444-8444-444444444445";
const LOC_ID = "55555555-5555-4555-8555-555555555555";

const ADDRESSES = [
  {
    id: HOME_ID,
    label: "Home",
    recipientName: "Asha Sharma",
    recipientPhone: "9876543210",
    line1: "Block A",
    line2: null,
    landmark: "Near Park",
    localityId: LOC_ID,
    localityName: "Malviya Nagar",
    pincode: "110017",
  },
  {
    id: OFFICE_ID,
    label: "Office",
    recipientName: "Asha Sharma",
    recipientPhone: "9876543210",
    line1: "Suite 402",
    line2: null,
    landmark: "Metro Gate",
    localityId: LOC_ID,
    localityName: "Malviya Nagar",
    pincode: "110017",
  },
] as const;

describe("Prompt 25-B /checkout Mobile Fold & Address Picker", () => {
  it("renders single-row address on /checkout, switches via CheckoutAddressSheet with idempotency rotation, and handles 0 addresses", async () => {
    setMobileSmViewport(true);
    placeOrderMock.mockResolvedValue({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Retry with updated address." },
    });

    const baseProps = {
      kitchen: {
        id: K_ID,
        slug: "tiffin-ghar",
        displayName: "Tiffin Ghar",
        localityId: LOC_ID,
        commissionBps: 1000,
      },
      schedule: {
        id: SCH_ID,
        serviceDate: "2026-12-03",
        mealSlot: "lunch",
        orderCutoffAt: "2026-12-03T04:00:00.000Z",
        deliveryWindowStart: "12:30",
        deliveryWindowEnd: "13:30",
      },
      items: [
        {
          menuScheduleItemId: ITM_ID,
          name: "Dal Tadka Thali",
          portionDescription: "1 full meal",
          dietaryType: "veg" as const,
          unitPricePaise: 16000,
          packagingFeePaise: 1000,
          quantity: 1,
        },
      ],
      initialAddresses: ADDRESSES,
      localities: [{ id: LOC_ID, name: "Malviya Nagar", city: "New Delhi" }],
      pricingConfig: {
        minOrderPaise: 10000,
        deliveryFeePaise: 3000,
        freeDeliveryThresholdPaise: 50000,
        foodTaxBps: 0,
        deliveryTaxBps: 0,
      },
    };

    const { baseElement, rerender } = render(<CheckoutFlow {...baseProps} />);
    expect(screen.getByText("Delivering to Home")).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Manage" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Place Order & Pay" }));
    await waitFor(() => expect(placeOrderMock).toHaveBeenCalledTimes(1));
    const firstKey = (placeOrderMock.mock.calls[0]?.[0] as { idempotencyKey: string })
      .idempotencyKey;

    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    expect(
      await screen.findByRole("radiogroup", { name: "Select delivery address" })
    ).toBeInTheDocument();
    expect(await axe(baseElement)).toHaveNoViolations();

    fireEvent.click(screen.getByRole("radio", { name: /Office/ }));
    expect(screen.getByText("Delivering to Office")).toBeInTheDocument();
    const payBtn = await screen.findByRole("button", { name: "Place Order & Pay" });
    fireEvent.click(payBtn);

    await waitFor(() => expect(placeOrderMock).toHaveBeenCalledTimes(2));
    const secondCall = placeOrderMock.mock.calls[1]?.[0] as {
      addressId: string;
      idempotencyKey: string;
    };
    expect(secondCall.addressId).toBe(OFFICE_ID);
    expect(secondCall.idempotencyKey).not.toBe(firstKey);

    rerender(<CheckoutFlow key="empty" {...baseProps} initialAddresses={[]} />);
    expect(screen.getByText("Add a delivery address to place your order")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add address" })).toBeInTheDocument();
  });
});
