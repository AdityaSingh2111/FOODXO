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

  it("renders visual food LandingHero and slim borderless LandingTrustStrip and passes axe", async () => {
    const { container } = render(
      <main>
        <LandingHero
          localities={[{ id: "l1", slug: "north-zone", name: "North Zone" }]}
          activeKitchenCount={4}
        />
        <LandingTrustStrip />
      </main>
    );

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Real Home-Cooked Meals, Made Fresh Near You",
      })
    ).toBeVisible();
    expect(screen.getByText(`Ghar Ka Khana • ${brandConfig.name}`)).toBeVisible();
    expect(screen.getByRole("link", { name: "Explore Kitchens" })).toHaveAttribute(
      "href",
      "/kitchens"
    );
    expect(screen.getByRole("link", { name: "Daily Tiffins" })).toHaveAttribute(
      "href",
      "/kitchens?tab=tiffins"
    );
    expect(screen.queryByRole("link", { name: "Partner as a Home Chef" })).toBeNull();
    expect(screen.getByText("4 home kitchens cooking")).toBeInTheDocument();
    expect(screen.queryByText(/Neighborhood Live/i)).toBeNull();
    expect(screen.getByText("FSSAI Verified Kitchens")).toBeVisible();
    expect(screen.getByText("Cooked Fresh per Slot")).toBeVisible();
    expect(screen.getByText("Direct Neighborhood Delivery")).toBeVisible();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("syncs KitchenDirectoryFilters (Verified toggle, reset) with concise count caption and passes axe", async () => {
    const onNavMock = vi.fn();
    const { container } = render(
      <main>
        <h1>Home Kitchens</h1>
        <KitchenDirectoryFilters
          activeLocalitySlug="sector-a"
          searchQuery=""
          acceptingOnly={false}
          matchedCount={3}
          onFiltersNavigate={onNavMock}
        />
      </main>
    );

    expect(screen.getByText("3 kitchens")).toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: "Filter kitchens by locality" })
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: `${brandConfig.name} Verified` }));
    expect(onNavMock).toHaveBeenCalledWith("/kitchens?locality=sector-a&verified=1");
    expect(pushMock).toHaveBeenCalledWith("/kitchens?locality=sector-a&verified=1", {
      scroll: false,
    });

    fireEvent.click(screen.getByRole("button", { name: /^Clear/i }));
    expect(onNavMock).toHaveBeenCalledWith("/kitchens");
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders curated meal photography inside ScheduleDishCard when photo is absent and falls back to CulinaryArtwork on error", async () => {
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

    const img = screen.getByRole("img", { name: "Ghar Ka Thali" });
    const rawSrc = img.getAttribute("src") ?? "";
    expect(rawSrc).toContain("/_next/image");
    expect(new URL(rawSrc, "http://localhost").searchParams.get("url")).toMatch(
      /\/images\/meals\/veg-thali\.jpg$/
    );
    expect(img).toHaveAttribute("sizes", "108px");
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.error(img);
    expect(container.querySelector("svg circle")).not.toBeNull();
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
      expect(submitManualUpiUtrActionMock).toHaveBeenCalledWith(
        expect.objectContaining({
          orderId: ORDER_ID,
          paymentId: PAYMENT_ID,
          utr: "412345678901",
          idempotencyKey: expect.stringMatching(/^.{8,128}$/) as unknown as string,
        })
      );
    });
  });
});
