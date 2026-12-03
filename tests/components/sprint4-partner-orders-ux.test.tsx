// @vitest-environment jsdom
// tests/components/sprint4-partner-orders-ux.test.tsx
// Component + axe tests covering Sprint 4 partner wizard GPS/KYC thumbnails and customer order tracking UX.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { submitAppMock, cancelOrderMock } = vi.hoisted(() => ({
  submitAppMock: vi.fn(),
  cancelOrderMock: vi.fn(),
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
    refresh: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

vi.mock("@/features/location/dynamic-pin-map", () => ({
  DynamicPinMap: ({ onRecenterClick }: { onRecenterClick?: () => void }) => (
    <div data-testid="mock-pin-map">
      <button type="button" onClick={onRecenterClick}>
        Map recenter
      </button>
    </div>
  ),
}));

vi.mock("@/server/actions/partner.actions", () => ({
  submitChefApplicationAction: submitAppMock,
}));
vi.mock("@/server/actions/orders.actions", () => ({ cancelCustomerOrderAction: cancelOrderMock }));
vi.mock("@/server/actions/refunds.actions", () => ({ requestManualRefundAction: vi.fn() }));

import { OrderActionsPanel } from "@/features/orders/order-actions-panel";
import { DeliverySnapshotCard } from "@/features/orders/order-detail-sections";
import { OrderProgressStepper } from "@/features/orders/order-progress-stepper";
import { ChefOnboardingWizard } from "@/features/partner/chef-onboarding-wizard";
import { PartnerKycStep } from "@/features/partner/partner-kyc-step";

const LOCALITIES = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Malviya Nagar",
    city: "New Delhi",
    slug: "malviya-nagar",
  },
] as const;

describe("Prompt 24-D Sprint 4 Partner Onboarding & Customer Order UX", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows slim mobile wizard progress, Step 1 inline field errors, GPS pin confirmation, and passes axe", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ areaLabel: "Malviya Nagar, South Delhi", postalCode: "110017" }),
      })
    );
    Object.defineProperty(window.navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (
          ok: (pos: { coords: { latitude: number; longitude: number } }) => void
        ) => ok({ coords: { latitude: 28.5355, longitude: 77.21 } }),
      },
    });

    const { container } = render(
      <ChefOnboardingWizard
        initialApplication={null}
        localities={LOCALITIES}
        onSubmitted={vi.fn()}
      />
    );

    const wizardHeading = screen.getByRole("heading", {
      level: 1,
      name: "Home Chef Onboarding Application",
    });
    expect(wizardHeading).toHaveClass("sr-only", "sm:not-sr-only");
    expect(screen.getByRole("progressbar", { name: "Onboarding progress" })).toHaveAttribute(
      "aria-valuenow",
      "1"
    );
    expect(screen.queryByText(/28\.6139/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Continue to Guidelines" }));
    expect(screen.getByText("Kitchen name must be at least 2 characters.")).toBeInTheDocument();
    expect(
      screen.getByText("Enter a valid 14-digit FSSAI registration number.")
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Detect My Kitchen GPS" }));
    await waitFor(() => {
      expect(screen.getByText("Kitchen pin set · Malviya Nagar, South Delhi")).toBeInTheDocument();
    });
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders local KYC image thumbnail preview and revokes object URLs on replace/unmount", async () => {
    const createUrlSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:kyc-preview-1");
    const revokeUrlSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ ok: false, storageUnavailable: true }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        })
      )
    );

    const { container, unmount } = render(<PartnerKycStep kycDocKeys={{}} onUpdateKey={vi.fn()} />);
    const input = document.getElementById("kyc-upload-fssai_certificate") as HTMLInputElement;
    expect(input).toHaveAttribute("accept", "image/*,application/pdf");

    const file = new File(["img"], "fssai.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByAltText("FSSAI Registration Certificate preview")).toHaveAttribute(
        "src",
        "blob:kyc-preview-1"
      );
    });
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    expect(await axe(container)).toHaveNoViolations();

    unmount();
    expect(revokeUrlSpy).toHaveBeenCalledWith("blob:kyc-preview-1");
    createUrlSpy.mockRestore();
    revokeUrlSpy.mockRestore();
  });

  it("renders 4-stage OrderProgressStepper without FSM arrows/actor pills, renames Delivering to, and hides disabled Cancel", async () => {
    const { container } = render(
      <div>
        <OrderProgressStepper
          status="preparing"
          entries={[
            {
              id: "h1",
              fromStatus: "awaiting_payment",
              toStatus: "placed",
              actorRole: "admin",
              changedAt: "2026-12-01T06:00:00.000Z",
            },
            {
              id: "h2",
              fromStatus: "placed",
              toStatus: "accepted",
              actorRole: "chef",
              changedAt: "2026-12-01T06:05:00.000Z",
            },
          ]}
        />
        <DeliverySnapshotCard
          snapshot={{ recipient_name: "Asha Rao", line1: "12B Rose Garden", pincode: "110017" }}
        />
        <OrderActionsPanel
          orderId="66666666-6666-4666-8666-666666666666"
          orderStatus="preparing"
          remainingRefundablePaise={0}
          cancelBeforeAccept
          cancelCutoffMinutes={90}
          deliveryWindowStart="2026-12-01T07:00:00.000Z"
        />
      </div>
    );

    expect(screen.getByText("Payment Verified")).toBeInTheDocument();
    expect(screen.getByText("Chef Accepted")).toBeInTheDocument();
    expect(screen.getByText("Cooking Fresh")).toBeInTheDocument();
    expect(screen.getByText("Out for Delivery")).toBeInTheDocument();
    expect(screen.queryByText(/->/)).not.toBeInTheDocument();
    expect(screen.queryByText("Admin")).not.toBeInTheDocument();
    expect(screen.queryByText("System")).not.toBeInTheDocument();

    expect(screen.getByText("Delivering to")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel order" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Contact Support" })).toHaveAttribute(
      "href",
      "/support"
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
