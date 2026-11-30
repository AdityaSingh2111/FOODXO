// @vitest-environment jsdom
// tests/components/storefront-and-uploads.test.tsx
// Component interaction, client upload validation, R2 PUT upload wiring, and vitest-axe WCAG
// checks for editorial landing sections, storefront cards, DishPhotoUploader, and ChefKycUploader.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { dishUploadMock, kycUploadMock } = vi.hoisted(() => ({
  dishUploadMock: vi.fn(),
  kycUploadMock: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/server/actions/storage.actions", () => ({
  requestDishPhotoUploadUrlAction: dishUploadMock,
  requestChefDocumentUploadUrlAction: kycUploadMock,
}));

import { brandConfig } from "@/config/brand";
import { ChefKycUploader } from "@/features/chef/chef-kyc-uploader";
import { DishPhotoUploader } from "@/features/chef/dish-photo-uploader";
import { KitchenCard } from "@/features/discovery/kitchen-card";
import { LandingHero } from "@/features/discovery/landing-hero";
import { LandingHowItWorks } from "@/features/discovery/landing-how-it-works";
import { LandingTrustStrip } from "@/features/discovery/landing-trust-strip";
import { ScheduleDishCard } from "@/features/discovery/schedule-dish-card";

describe("Storefront Editorial Landing & Upgraded Cards", () => {
  it("renders editorial hero, trust strip, 3-step guide, and upgraded KitchenCard cleanly with zero axe violations", async () => {
    const { container } = render(
      <main className="space-y-8">
        <LandingHero
          localities={[
            { id: "loc-1", slug: "central-sector-demo", name: "Central Sector Demo" },
            { id: "loc-2", slug: "green-park-demo", name: "Green Park Demo" },
          ]}
        />
        <LandingTrustStrip />
        <LandingHowItWorks />
        <section aria-label="Featured kitchens">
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

    expect(screen.getByRole("heading", { level: 1, name: brandConfig.tagline })).toBeVisible();
    expect(screen.getByText(brandConfig.supportingMessage)).toBeVisible();
    expect(screen.getByText(brandConfig.description)).toBeVisible();
    for (const [label, href] of [
      ["Order Fresh Meals", "/kitchens"],
      ["Partner as a Home Chef", "/partner"],
      ["View Menu & Meal Slots", "/kitchens/tiffin-ghar-demo"],
    ] as const) {
      expect(screen.getByRole("link", { name: label })).toHaveAttribute("href", href);
    }
    expect(
      screen.queryByRole("navigation", { name: "Quick locality selector" })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("search")).not.toBeInTheDocument();
    for (const label of [
      "FSSAI-Verified Home Kitchens",
      "Cooked Fresh After You Order",
      "Zero Surge Fees — Direct UPI",
      "Pick Area & Meal Slot",
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders ScheduleDishCard with imageUrl preview, CulinaryArtwork fallback, scarcity badges, and zero axe violations", async () => {
    const onAdjustMock = vi.fn();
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
    const { container } = render(
      <main className="grid gap-4 sm:grid-cols-2">
        <ScheduleDishCard
          item={DISH_1}
          quantity={1}
          slotDisabled={false}
          onAdjustQuantity={onAdjustMock}
        />
        <ScheduleDishCard
          item={DISH_2}
          quantity={0}
          slotDisabled={false}
          onAdjustQuantity={onAdjustMock}
        />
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

async function expectR2Upload(
  actionMock: ReturnType<typeof vi.fn>,
  actionArgs: Record<string, unknown>,
  url: string,
  contentType: string,
  body: File
) {
  await waitFor(() => expect(actionMock).toHaveBeenCalledWith(actionArgs));
  await waitFor(() =>
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      url,
      expect.objectContaining({ method: "PUT", headers: { "Content-Type": contentType }, body })
    )
  );
}

describe("Chef R2 Presigned Dish Photo & KYC Document Uploaders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 200 })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("validates dish photo MIME/size before upload, uploads via R2 PUT, and passes axe", async () => {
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
    expect(dishUploadMock).not.toHaveBeenCalled();

    const uploadUrl = "https://acct.r2.test/bucket/kitchens/k1/dishes/d1.jpg?sig=abc";
    const publicUrl = "https://cdn.example.test/kitchens/k1/dishes/d1.jpg";
    dishUploadMock.mockResolvedValue({
      ok: true,
      data: { uploadUrl, objectKey: "kitchens/k1/dishes/d1.jpg", publicUrl, expiresInSeconds: 120 },
    });

    const validImg = pickFile(container, "biryani.jpg", "image/jpeg", 240_000, "img");
    await expectR2Upload(
      dishUploadMock,
      { contentType: "image/jpeg", fileSizeBytes: 240_000 },
      uploadUrl,
      "image/jpeg",
      validImg
    );
    expect(onUploadedMock).toHaveBeenCalledWith(publicUrl);
    expect(await screen.findByRole("img", { name: "Uploaded dish preview" })).toHaveAttribute(
      "src",
      publicUrl
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("validates chef KYC documents, uploads PDF via R2 PUT, shows confirmation, and passes axe", async () => {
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
    expect(kycUploadMock).not.toHaveBeenCalled();

    const uploadUrl = "https://acct.r2.test/bucket/kyc/k1/fssai_certificate/doc1.pdf?sig=xyz";
    kycUploadMock.mockResolvedValue({
      ok: true,
      data: { uploadUrl, objectKey: "kyc/k1/fssai_certificate/doc1.pdf", expiresInSeconds: 120 },
    });

    const validPdf = pickFile(container, "fssai-license.pdf", "application/pdf", 512_000, "%PDF");
    await expectR2Upload(
      kycUploadMock,
      { documentType: "fssai_certificate", contentType: "application/pdf", fileSizeBytes: 512_000 },
      uploadUrl,
      "application/pdf",
      validPdf
    );
    expect(await screen.findByText("fssai-license.pdf")).toBeInTheDocument();
    expect(screen.getByText("kyc/k1/fssai_certificate/doc1.pdf")).toBeInTheDocument();
    expect(screen.getByText("Uploaded")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
