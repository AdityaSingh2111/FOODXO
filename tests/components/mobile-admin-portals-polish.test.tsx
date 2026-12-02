// @vitest-environment jsdom
// tests/components/mobile-admin-portals-polish.test.tsx
// Prompt 25-C verification for 52px Admin PortalShell AAL2 indicator, mobile AdminPaymentsTabs, and Demand/KYC cards.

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
  usePathname: () => "/admin/payments",
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));
vi.mock("@/server/actions/auth.actions", () => ({ signOutAction: vi.fn() }));
vi.mock("@/server/actions/payments.actions", () => ({ verifyManualUpiPaymentAction: vi.fn() }));
vi.mock("@/server/actions/subscriptions.actions", () => ({
  verifySubscriptionPaymentAction: vi.fn(),
}));
vi.mock("@/server/actions/admin-ops.actions", () => ({
  reviewPartnerApplicationAction: vi.fn(),
  reviewChefVerificationRequestAction: vi.fn(),
}));

import { AdminPaymentsTabs } from "@/features/admin/admin-payments-tabs";
import { DemandRadarTable } from "@/features/admin/demand-radar-table";
import { PartnerKycCard } from "@/features/admin/partner-kyc-card";
import { PortalShell } from "@/features/navigation/portal-shell";

const origMatchMedia = window.matchMedia;

function setMobileMdViewport(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches:
        matches &&
        (query === "(max-width: 767px)" ||
          query === "(max-width: 639px)" ||
          query === "(max-width: 1023px)"),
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

const SAMPLE_PAYMENT = {
  id: "pay-1",
  orderId: "ord-1",
  orderNumber: "ORD-2026-0301",
  amountPaise: 42000,
  status: "submitted" as const,
  submittedUtr: "412345678901",
  utrSubmittedAt: "2026-12-01T05:10:00.000Z",
};

const SAMPLE_SUBSCRIPTION = {
  id: "sub-1",
  subscriptionNumber: "SUB-2026-0001",
  totalPaise: 91000,
  totalCredits: 7,
  startDate: "2026-12-02",
  upiUtr: "912345678902",
  paymentSubmittedAt: "2026-12-01T05:15:00.000Z",
  customerName: "Aarav Customer",
  kitchenName: "Tiffin Ghar",
  planName: "Weekly Lunch Plan",
};

describe("Prompt 25-C Admin Mobile Payments Tabs & Demand/KYC Cards", () => {
  it("switches cleanly between Single Orders and Subscriptions on mobile (< md) inside AAL2 PortalShell", async () => {
    setMobileMdViewport(true);
    const { container } = render(
      <PortalShell
        portalTitle="Operations Admin"
        mobileRoleLabel="Admin"
        showAal2Badge
        homeHref="/admin"
        navAriaLabel="Admin navigation"
        navItems={[
          { id: "payments", label: "Payments", href: "/admin/payments", iconKey: "payments" },
        ]}
      >
        <AdminPaymentsTabs
          initialPayments={[SAMPLE_PAYMENT]}
          initialSubscriptions={[SAMPLE_SUBSCRIPTION]}
        />
      </PortalShell>
    );

    expect(screen.getAllByLabelText("AAL2 MFA Verified").length).toBeGreaterThanOrEqual(1);
    const ordersTab = screen.getByRole("tab", { name: "Single Orders (1)" });
    const subsTab = screen.getByRole("tab", { name: "Subscriptions (1)" });
    expect(ordersTab).toHaveClass("min-h-[var(--control-hit-size)]");
    expect(screen.getByText("ORD-2026-0301")).toBeInTheDocument();
    expect(screen.queryByText("SUB-2026-0001")).not.toBeInTheDocument();

    fireEvent.mouseDown(subsTab, { button: 0 });
    fireEvent.click(subsTab);
    expect(await screen.findByText("SUB-2026-0001")).toBeInTheDocument();
    expect(screen.queryByText("ORD-2026-0301")).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders stacked payments on desktop (md+) and hides raw coordinates on < sm PartnerKycCard/DemandRadar", async () => {
    setMobileMdViewport(false);
    const { container } = render(
      <main>
        <AdminPaymentsTabs
          initialPayments={[SAMPLE_PAYMENT]}
          initialSubscriptions={[SAMPLE_SUBSCRIPTION]}
        />
        <DemandRadarTable
          report={{
            totalPings: 2,
            uniqueAreas: 1,
            topAreaLabel: "West Corridor Block A",
            areas: [
              {
                key: "west::110058",
                areaLabel: "West Corridor Block A",
                postalCode: "110058",
                requestCount: 2,
                uniqueContacts: 2,
                avgLat: 28.63075,
                avgLng: 77.08185,
                latestRequestedAt: "2026-11-30T04:00:00.000Z",
              },
            ],
          }}
        />
        <PartnerKycCard
          item={{
            id: "app-1",
            userId: "u-1",
            kitchenName: "Annapurna Rasoi",
            applicantName: "Kavita Sharma",
            applicantEmail: "kavita@example.test",
            localityName: "Malviya Nagar",
            addressLine: "18B Maple Courtyard",
            latitude: 28.6155,
            longitude: 77.211,
            deliveryRadiusKm: 5,
            fssaiNumber: "13326099001122",
            cuisineSummary: "Home vegetarian thalis",
            isPureVeg: true,
            allGuidelinesAccepted: true,
            guidelinesAcceptedAt: "2026-11-30T03:00:00.000Z",
            status: "submitted",
            adminNote: null,
            createdKitchenId: null,
            updatedAt: "2026-11-30T03:05:00.000Z",
            documents: [],
          }}
          isSubmitting={false}
          onDecision={vi.fn()}
        />
      </main>
    );

    expect(screen.getByText("ORD-2026-0301")).toBeInTheDocument();
    expect(screen.getByText("SUB-2026-0001")).toBeInTheDocument();
    expect(container.querySelector(".md\\:hidden")).not.toBeNull();
    expect(screen.getByText(/Pin: 28\.6155, 77\.2110/)).toHaveClass("hidden", "sm:inline");
    expect(await axe(container)).toHaveNoViolations();
  });
});
