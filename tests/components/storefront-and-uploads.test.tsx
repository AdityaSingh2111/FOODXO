// @vitest-environment jsdom
// tests/components/storefront-and-uploads.test.tsx
// Component interaction, client upload validation, R2 PUT upload wiring, and vitest-axe WCAG
// checks for editorial landing sections, storefront cards, DishPhotoUploader, and ChefKycUploader.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { submitChefVerificationUpdateMock } = vi.hoisted(() => ({
  submitChefVerificationUpdateMock: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/server/actions/chef-profile.actions", () => ({
  submitChefVerificationUpdateAction: submitChefVerificationUpdateMock,
}));

import { brandConfig } from "@/config/brand";
import { ChefKycUploader } from "@/features/chef/chef-kyc-uploader";
import { DishPhotoUploader } from "@/features/chef/dish-photo-uploader";
import { KitchenCard } from "@/features/discovery/kitchen-card";
import { LandingHero } from "@/features/discovery/landing-hero";
import { LandingTrustStrip } from "@/features/discovery/landing-trust-strip";
import { ScheduleDishCard } from "@/features/discovery/schedule-dish-card";

describe("Storefront Editorial Landing & Upgraded Cards", () => {
  it("renders visual food hero, slim trust strip, and 3-line KitchenCard cleanly with zero axe violations", async () => {
    const { container } = render(
      <main className="space-y-8">
        <LandingHero
          localities={[
            { id: "loc-1", slug: "central-sector-demo", name: "Central Sector Demo" },
            { id: "loc-2", slug: "green-park-demo", name: "Green Park Demo" },
          ]}
        />
        <LandingTrustStrip />
        <section aria-label="Featured kitchens">
          <h2 className="sr-only">Featured kitchens</h2>
          <KitchenCard
            kitchen={{
              id: "k-1",
              slug: "tiffin-ghar-demo",
              displayName: "Tiffin Ghar Kitchen",
              description: "Homestyle small-batch meals prepared fresh daily.",
              isAcceptingOrders: true,
              fssaiNumber: "13326011000421",
              localityName: "Central Sector Demo",
            }}
          />
        </section>
      </main>
    );

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Real Home-Cooked Meals, Made Fresh Near You",
      })
    ).toBeVisible();
    expect(screen.getByText(`Ghar Ka Khana • ${brandConfig.name}`)).toBeVisible();
    for (const [label, href] of [
      ["Explore Kitchens", "/kitchens"],
      ["Tiffin Ghar Kitchen", "/kitchens/tiffin-ghar-demo"],
    ] as const) {
      expect(screen.getByRole("link", { name: label })).toHaveAttribute("href", href);
    }
    expect(screen.queryByRole("link", { name: "Partner as a Home Chef" })).toBeNull();
    expect(
      screen.queryByRole("navigation", { name: "Quick locality selector" })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("search")).not.toBeInTheDocument();
    for (const label of [
      "FSSAI Verified Kitchens",
      "Cooked Fresh per Slot",
      "Direct Neighborhood Delivery",
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders ScheduleDishCard with imageUrl preview, CulinaryArtwork fallback, scarcity badges, and zero axe violations", async () => {
    const DISH_1 = {
      menuScheduleItemId: "msi-1",
      name: "Rajma Chawal Bowl",
      description: "Slow-simmered Kashmiri rajma with rice.",
      portionDescription: "450g bowl",
      dietaryType: "veg" as const,
      allergenTags: ["dairy"],
      unitPricePaise: 14000,
      packagingFeePaise: 1000,
      remainingPortions: 3,
      maxPerOrder: 3,
      imageUrl: "https://cdn.example.test/kitchens/k1/dishes/rajma.webp",
    };
    const DISH_2 = {
      ...DISH_1,
      menuScheduleItemId: "msi-2",
      name: "Masala Omelette Pav",
      dietaryType: "egg" as const,
      allergenTags: ["egg", "gluten"],
      unitPricePaise: 11000,
      remainingPortions: 0,
      maxPerOrder: 4,
      imageUrl: null,
    };
    const sharedDishProps = { slotDisabled: false, onAdjustQuantity: vi.fn() };
    const { container } = render(
      <main className="grid gap-4 sm:grid-cols-2">
        <ScheduleDishCard item={DISH_1} quantity={1} {...sharedDishProps} />
        <ScheduleDishCard item={DISH_2} quantity={0} {...sharedDishProps} />
      </main>
    );

    expect(screen.getByRole("img", { name: "Rajma Chawal Bowl" })).toHaveAttribute(
      "src",
      "https://cdn.example.test/kitchens/k1/dishes/rajma.webp"
    );
    expect(screen.getByText("Only 3 portions left")).toBeInTheDocument();
    expect(screen.getByText("Sold out")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});

function pickFile(container: HTMLElement, name: string, type: string, size: number, body = "x") {
  const input = container.querySelector('input[type="file"]');
  expect(input).toBeInstanceOf(HTMLInputElement);
  if (!(input instanceof HTMLInputElement)) throw new Error("Expected file input element");
  const file = new File([body], name, { type });
  Object.defineProperty(file, "size", { value: size });
  fireEvent.change(input, { target: { files: [file] } });
  return file;
}

describe("Chef Server-Relay Dish Photo & KYC Document Uploaders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("validates dish photo MIME/size before upload, posts via /api/chef/dish-photo-upload, and passes axe", async () => {
    const publicUrl = "https://cdn.example.test/kitchens/k1/dishes/d1.webp";
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ ok: true, objectKey: "kitchens/k1/dishes/d1.webp", publicUrl }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );
    vi.stubGlobal("fetch", fetchMock);

    const onUploadedMock = vi.fn();
    const { container } = render(
      <main>
        <h1>Menu Editor</h1>
        <DishPhotoUploader onUploaded={onUploadedMock} />
      </main>
    );

    pickFile(container, "evil.svg", "image/svg+xml", 12);
    expect(
      await screen.findByText(/Please choose a JPEG, PNG, or WebP image file/i)
    ).toBeInTheDocument();
    pickFile(container, "huge.jpg", "image/jpeg", 5 * 1024 * 1024 + 10);
    expect(await screen.findByText(/5 MB or smaller/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    pickFile(container, "biryani.jpg", "image/jpeg", 240_000, "img");
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/chef/dish-photo-upload",
        expect.objectContaining({ method: "POST" })
      );
      const sentInit = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
      expect(sentInit?.body).toBeInstanceOf(FormData);
    });
    expect(onUploadedMock).toHaveBeenCalledWith(publicUrl);
    expect(await screen.findByRole("img", { name: "Uploaded dish preview" })).toHaveAttribute(
      "src",
      publicUrl
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("posts chef KYC documents to /api/partner/kyc-upload, persists key via Server Action, and passes axe", async () => {
    const objectKey = "kyc/user-1/fssai_certificate/doc1.pdf";
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, objectKey }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);
    submitChefVerificationUpdateMock.mockResolvedValue({ ok: true, data: { id: "req-1" } });

    const { container } = render(
      <main>
        <h1>Chef Portal</h1>
        <section aria-labelledby="kyc-sec-heading">
          <h2 id="kyc-sec-heading">Compliance &amp; Document Verification</h2>
          <ChefKycUploader kitchenName="Tiffin Ghar Kitchen" />
        </section>
      </main>
    );

    pickFile(container, "bad.html", "text/html", 12, "<html>");
    expect(await screen.findByText(/Unsupported format/i)).toBeInTheDocument();
    pickFile(container, "huge.pdf", "application/pdf", 10 * 1024 * 1024 + 5);
    expect(await screen.findByText(/10 MB or smaller/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    pickFile(container, "fssai-license.pdf", "application/pdf", 512_000, "%PDF");
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/partner/kyc-upload",
        expect.objectContaining({ method: "POST" })
      );
      const sentInit = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
      expect(sentInit?.body).toBeInstanceOf(FormData);
      expect(submitChefVerificationUpdateMock).toHaveBeenCalledWith({ fssaiDocKey: objectKey });
    });
    expect(await screen.findByText("fssai-license.pdf")).toBeInTheDocument();
    expect(screen.getByText(objectKey)).toBeInTheDocument();
    expect(screen.getByText("Uploaded")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
