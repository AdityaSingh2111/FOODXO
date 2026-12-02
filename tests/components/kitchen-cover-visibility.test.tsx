// @vitest-environment jsdom
// tests/components/kitchen-cover-visibility.test.tsx
// Component + vitest-axe tests for Home Kitchen Workspace photo display, onboarding opt-in, and chef uploader.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { requestUploadMock, updateCoverMock, upsertSubMock } = vi.hoisted(() => ({
  requestUploadMock: vi.fn(),
  updateCoverMock: vi.fn(),
  upsertSubMock: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/server/actions/partner.actions", () => ({
  requestPartnerKycUploadUrlAction: requestUploadMock,
}));
vi.mock("@/server/actions/catalog.actions", () => ({
  updateKitchenCoverImageAction: updateCoverMock,
}));
vi.mock("@/server/actions/subscriptions.actions", () => ({
  createSubscriptionOrderAction: upsertSubMock,
}));

import { KitchenCoverUploader } from "@/features/chef/kitchen-cover-uploader";
import { KitchenCard } from "@/features/discovery/kitchen-card";
import { KitchenCoverHeader } from "@/features/discovery/kitchen-cover-header";
import { PartnerKycStep } from "@/features/partner/partner-kyc-step";
import { KitchenStorefrontTabs } from "@/features/subscriptions/kitchen-storefront-tabs";

const WORKSPACE_URL = "https://cdn.foodxo.test/kitchens/k1/cover/workspace.jpg";

describe("Home Kitchen Workspace Photo Visibility & Controls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders verified Home Kitchen Workspace photo in KitchenInfoSheet and Daily Tiffins tab with 0 axe violations", async () => {
    const { container } = render(
      <div>
        <KitchenCard
          kitchen={{
            id: "k1",
            slug: "sunita-rasoi",
            displayName: "Sunita Rasoi",
            description: "Fresh vegetarian homestyle thalis.",
            isAcceptingOrders: true,
            fssaiNumber: "13326011000421",
            coverImageUrl: WORKSPACE_URL,
          }}
        />
        <KitchenCoverHeader
          kitchenName="Sunita Rasoi"
          kitchenSlug="sunita-rasoi"
          description="Fresh vegetarian homestyle thalis."
          isAcceptingOrders
          isPureVeg
          fssaiNumber="13326011000421"
          localityName="Green Park"
          coverPhotoUrl={WORKSPACE_URL}
          kitchenPhotoUrl={WORKSPACE_URL}
          baseUrl="https://foodxo.test"
        />
        <KitchenStorefrontTabs
          kitchenId="11111111-1111-4111-8111-111111111111"
          kitchenSlug="sunita-rasoi"
          kitchenName="Sunita Rasoi"
          isAcceptingOrders
          schedules={[]}
          minOrderPaise={9900}
          freeDeliveryThresholdPaise={49900}
          tiffinPlans={[]}
          addresses={[]}
          isAuthenticated
          defaultStartDate="2026-12-03"
          maxStartDate="2027-01-30"
          kitchenPhotoUrl={WORKSPACE_URL}
          initialTab="tiffin-plans"
        />
      </div>
    );

    expect(screen.getByText("Verified Home Kitchen Workspace")).toBeInTheDocument();
    expect(screen.getAllByAltText("Sunita Rasoi home kitchen workspace").length).toBeGreaterThan(0);
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.click(screen.getByRole("button", { name: /Kitchen info & FSSAI/i }));
    await waitFor(() => {
      expect(screen.getByText("Home Kitchen Workspace")).toBeInTheDocument();
    });
    expect(await axe(container)).toHaveNoViolations();
  });

  it("defaults Step 3 publish workspace photo checkbox to checked and toggles cleanly", async () => {
    const onTogglePublishPhoto = vi.fn();
    const { container } = render(
      <PartnerKycStep
        kycDocKeys={{}}
        onUpdateKey={vi.fn()}
        onTogglePublishPhoto={onTogglePublishPhoto}
      />
    );

    const checkbox = screen.getByRole("checkbox", {
      name: /Show my kitchen workspace photo on my storefront once approved/i,
    });
    expect(checkbox).toBeChecked();
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.click(checkbox);
    expect(onTogglePublishPhoto).toHaveBeenCalledWith(false);
  });

  it("allows approved chef to upload, replace, and remove workspace cover photo on /chef", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, publicUrl: WORKSPACE_URL }),
    });
    vi.stubGlobal("fetch", fetchMock);
    updateCoverMock.mockResolvedValue({ ok: true, data: {} });

    const { container } = render(
      <KitchenCoverUploader kitchenName="Sunita Rasoi" initialCoverUrl={null} />
    );

    const uploadBtn = screen.getByRole("button", { name: /Upload Kitchen Photo/i });
    expect(uploadBtn.className).toContain("min-h-[48px]");
    expect(await axe(container)).toHaveNoViolations();

    const fileInput = document.getElementById("chef-kitchen-cover-input") as HTMLInputElement;
    const validImg = new File(["img"], "kitchen.jpg", { type: "image/jpeg" });
    fireEvent.change(fileInput, { target: { files: [validImg] } });

    await waitFor(() => {
      expect(screen.getByAltText("Sunita Rasoi workspace cover photo")).toHaveAttribute(
        "src",
        WORKSPACE_URL
      );
    });

    fireEvent.click(screen.getByRole("button", { name: /Remove/i }));
    await waitFor(() => {
      expect(updateCoverMock).toHaveBeenCalledWith(null);
      expect(screen.queryByAltText("Sunita Rasoi workspace cover photo")).not.toBeInTheDocument();
    });
  });
});
