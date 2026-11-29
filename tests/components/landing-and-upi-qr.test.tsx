// @vitest-environment jsdom
// tests/components/landing-and-upi-qr.test.tsx
// Component interaction, CulinaryArtwork fallback, directory filter, UPI QR, and axe tests for Prompt 12-B.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { pushMock, submitManualUpiUtrActionMock } = vi.hoisted(() => ({
  pushMock: vi.fn(),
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
    push: pushMock,
    refresh: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));
vi.mock("@/server/actions/payments.actions", () => ({
  submitManualUpiUtrAction: submitManualUpiUtrActionMock,
}));

import { brandConfig } from "@/config/brand";
import { KitchenDirectoryFilters } from "@/features/discovery/kitchen-directory-filters";
import { LandingHero } from "@/features/discovery/landing-hero";
import { LandingHowItWorks } from "@/features/discovery/landing-how-it-works";
import { LandingTrustStrip } from "@/features/discovery/landing-trust-strip";
import { ScheduleDishCard } from "@/features/discovery/schedule-dish-card";
import { ManualUpiPanel } from "@/features/orders/manual-upi-panel";

const ORDER_ID = "66666666-6666-4666-8666-666666666666";
const PAYMENT_ID = "77777777-7777-4777-8777-777777777777";

describe("Prompt 12-B Landing, Directory Filters, Artwork & UPI QR", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window.navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
  });

  it("renders asymmetric split LandingHero, CulinaryArtwork, 3-step timeline, FAQ Accordion, and passes axe", async () => {
    const { container } = render(
      <main>
        <LandingHero
          localities={[{ id: "l1", slug: "north-zone", name: "North Zone" }]}
          activeKitchenCount={4}
        />
        <LandingTrustStrip />
        <LandingHowItWorks />
      </main>
    );

    expect(screen.getByRole("heading", { level: 1, name: brandConfig.tagline })).toBeVisible();
    expect(screen.getByText(brandConfig.supportingMessage)).toBeVisible();
    expect(screen.getByText(brandConfig.description)).toBeVisible();
    expect(screen.getByRole("link", { name: "Order Fresh Meals" })).toHaveAttribute(
      "href",
      "/kitchens"
    );
    expect(screen.getByRole("link", { name: "Partner as a Home Chef" })).toHaveAttribute(
      "href",
      "/partner"
    );
    expect(screen.getByText("4 Verified kitchens")).toBeInTheDocument();
    expect(screen.getByText("1 Area live")).toBeInTheDocument();

    expect(
      screen.getByText(/fresh groceries are prepped only for confirmed orders/i)
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /How are home kitchens verified/i }));
    expect(screen.getByText(/active FSSAI registration/i)).toBeVisible();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("syncs KitchenDirectoryFilters (accepting toggle, locality pills, search, reset) and passes axe", async () => {
    const onNavMock = vi.fn();
    const { container } = render(
      <main>
        <h1>Home kitchens directory</h1>
        <KitchenDirectoryFilters
          localities={[
            { id: "l1", slug: "sector-a", name: "Sector A" },
            { id: "l2", slug: "sector-b", name: "Sector B" },
          ]}
          activeLocalitySlug={null}
          searchQuery=""
          acceptingOnly={false}
          matchedCount={3}
          onFiltersNavigate={onNavMock}
        />
      </main>
    );

    expect(screen.getByText("Showing 3 verified kitchens")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Accepting Orders Now" }));
    expect(onNavMock).toHaveBeenCalledWith("/kitchens?accepting=1");
    expect(pushMock).toHaveBeenCalledWith("/kitchens?accepting=1");

    fireEvent.click(screen.getByRole("button", { name: "Sector A" }));
    expect(onNavMock).toHaveBeenCalledWith("/kitchens?locality=sector-a");

    fireEvent.change(screen.getByLabelText("Search home kitchens"), {
      target: { value: "tiffin" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(onNavMock).toHaveBeenCalledWith("/kitchens?q=tiffin");
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders dietary CulinaryArtwork fallback SVG inside ScheduleDishCard when photo is absent", async () => {
    const { container } = render(
      <main>
        <h1>Menu</h1>
        <h2>Lunch Batch</h2>
        <ScheduleDishCard
          item={{
            menuScheduleItemId: "msi-1",
            name: "Ghar Ka Thali",
            description: "Fresh dal, sabzi, and phulkas",
            portionDescription: "500g meal",
            dietaryType: "veg",
            allergenTags: [],
            unitPricePaise: 18000,
            packagingFeePaise: 1000,
            remainingPortions: 5,
            maxPerOrder: 2,
            imageUrl: null,
          }}
          quantity={0}
          slotDisabled={false}
          onAdjustQuantity={vi.fn()}
        />
      </main>
    );

    expect(container.querySelector("svg circle")).not.toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders scannable UPI QR Code SVG, Copy ID, UPI deep link, validates 12-digit UTR, and passes axe", async () => {
    submitManualUpiUtrActionMock.mockResolvedValue({
      ok: true,
      data: {
        payment_id: PAYMENT_ID,
        order_id: ORDER_ID,
        payment_status: "submitted",
        order_status: "awaiting_payment",
        submitted_utr: "412345678901",
        utr_submitted_at: "2026-11-29T10:00:00.000Z",
      },
    });

    const { container } = render(
      <main>
        <h1>Order Payment</h1>
        <h2>Manual UPI</h2>
        <ManualUpiPanel
          orderId={ORDER_ID}
          paymentId={PAYMENT_ID}
          orderNumber="ORD-2026-0101"
          orderStatus="awaiting_payment"
          paymentStatus="initiated"
          amountPaise={42000}
          merchantVpa="kitchen@okicici"
          merchantPayeeName="Verified Kitchen Desk"
        />
      </main>
    );

    const qrSvg = screen.getByRole("img", { name: "UPI Payment QR Code" });
    expect(qrSvg).toBeInTheDocument();
    expect(qrSvg.querySelector("path")?.getAttribute("d")).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy UPI ID" }));
    });
    expect(window.navigator.clipboard.writeText).toHaveBeenCalledWith("kitchen@okicici");

    expect(screen.getByRole("link", { name: "Pay via UPI App" })).toHaveAttribute(
      "href",
      "upi://pay?pa=kitchen%40okicici&pn=Verified%20Kitchen%20Desk&am=420.00&cu=INR&tn=Order%20ORD-2026-0101"
    );

    const utrInput = screen.getByLabelText("12-digit UPI UTR reference");
    fireEvent.change(utrInput, { target: { value: "12345" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit 12-digit UTR" }));
    expect(
      await screen.findByText("UTR must be an exact 12-digit numeric reference.")
    ).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.change(utrInput, { target: { value: "412345678901" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit 12-digit UTR" }));
    await waitFor(() => {
      expect(submitManualUpiUtrActionMock).toHaveBeenCalledWith({
        orderId: ORDER_ID,
        paymentId: PAYMENT_ID,
        utr: "412345678901",
      });
    });
  });
});
