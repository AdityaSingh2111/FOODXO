// @vitest-environment jsdom
// tests/components/storefront-and-uploads.test.tsx
// Component interaction, client upload validation, R2 PUT upload wiring, and vitest-axe WCAG
// checks for editorial landing sections, storefront cards, DishPhotoUploader, and ChefKycUploader.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { requestDishPhotoUploadUrlActionMock, requestChefDocumentUploadUrlActionMock } = vi.hoisted(
  () => ({
    requestDishPhotoUploadUrlActionMock: vi.fn(),
    requestChefDocumentUploadUrlActionMock: vi.fn(),
  })
);

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("@/server/actions/storage.actions", () => ({
  requestDishPhotoUploadUrlAction: requestDishPhotoUploadUrlActionMock,
  requestChefDocumentUploadUrlAction: requestChefDocumentUploadUrlActionMock,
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

    expect(screen.getByRole("heading", { level: 1, name: brandConfig.description })).toBeVisible();
    expect(screen.getByRole("link", { name: "Browse Home Kitchens" })).toHaveAttribute(
      "href",
      "/kitchens"
    );
    expect(screen.getByRole("link", { name: "Chef Portal" })).toHaveAttribute("href", "/chef");
    expect(screen.getByRole("link", { name: "Central Sector Demo" })).toHaveAttribute(
      "href",
      "/kitchens?locality=central-sector-demo"
    );

    expect(screen.getByText("FSSAI-Verified Home Kitchens")).toBeInTheDocument();
    expect(screen.getByText("Small-Batch Pre-Order Cut-Offs")).toBeInTheDocument();
    expect(screen.getByText("Direct & Transparent Pricing")).toBeInTheDocument();
    expect(screen.getByText("Pick Your Locality & Meal Slot")).toBeInTheDocument();

    expect(screen.getByRole("link", { name: "View Menu & Meal Slots" })).toHaveAttribute(
      "href",
      "/kitchens/tiffin-ghar-demo"
    );

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("renders ScheduleDishCard with imageUrl photo preview, fallback placeholder, scarcity badges, and zero axe violations", async () => {
    const onAdjustMock = vi.fn();

    const { container } = render(
      <main className="grid gap-4 sm:grid-cols-2">
        <ScheduleDishCard
          item={{
            menuScheduleItemId: "msi-1",
            name: "Rajma Chawal Bowl",
            description: "Slow-simmered Kashmiri rajma with rice.",
            portionDescription: "450g bowl",
            dietaryType: "veg",
            allergenTags: ["dairy"],
            unitPricePaise: 14000,
            packagingFeePaise: 1000,
            remainingPortions: 3,
            maxPerOrder: 3,
            imageUrl: "https://cdn.example.test/kitchens/k1/dishes/rajma.webp",
          }}
          quantity={1}
          slotDisabled={false}
          onAdjustQuantity={onAdjustMock}
        />

        <ScheduleDishCard
          item={{
            menuScheduleItemId: "msi-2",
            name: "Masala Omelette Pav",
            description: "Fluffy masala omelette with toasted pav.",
            portionDescription: "3 eggs + 2 pav",
            dietaryType: "egg",
            allergenTags: ["egg", "gluten"],
            unitPricePaise: 11000,
            packagingFeePaise: 1000,
            remainingPortions: 0,
            maxPerOrder: 4,
            imageUrl: null,
          }}
          quantity={0}
          slotDisabled={false}
          onAdjustQuantity={onAdjustMock}
        />
      </main>
    );

    const dishImg = screen.getByRole("img", { name: "Rajma Chawal Bowl" });
    expect(dishImg).toHaveAttribute(
      "src",
      "https://cdn.example.test/kitchens/k1/dishes/rajma.webp"
    );
    expect(screen.getByText("Only 3 portions left")).toBeInTheDocument();
    expect(screen.getByText("Sold out")).toBeInTheDocument();

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });
});

describe("Chef R2 Presigned Dish Photo & KYC Document Uploaders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("validates dish photo MIME/size client-side before upload, uploads via R2 PUT, invokes onUploaded, and passes axe", async () => {
    const onUploadedMock = vi.fn();

    const { container } = render(
      <main>
        <h1>Menu Editor</h1>
        <DishPhotoUploader onUploaded={onUploadedMock} />
      </main>
    );

    const fileInput = container.querySelector('input[type="file"]');
    expect(fileInput).toBeInstanceOf(HTMLInputElement);
    if (!(fileInput instanceof HTMLInputElement)) {
      throw new Error("Expected file input element");
    }

    // Reject disallowed SVG before invoking Server Action.
    const badMimeFile = new File(["<svg/>"], "evil.svg", { type: "image/svg+xml" });
    fireEvent.change(fileInput, { target: { files: [badMimeFile] } });
    expect(
      await screen.findByText(/Please choose a JPEG, PNG, or WebP image file/i)
    ).toBeInTheDocument();
    expect(requestDishPhotoUploadUrlActionMock).not.toHaveBeenCalled();

    // Reject > 5 MB image before invoking Server Action.
    const oversizedFile = new File(["x"], "huge.jpg", { type: "image/jpeg" });
    Object.defineProperty(oversizedFile, "size", { value: 5 * 1024 * 1024 + 10 });
    fireEvent.change(fileInput, { target: { files: [oversizedFile] } });
    expect(await screen.findByText(/5 MB or smaller/i)).toBeInTheDocument();
    expect(requestDishPhotoUploadUrlActionMock).not.toHaveBeenCalled();

    // Valid JPEG triggers Server Action presign + direct PUT upload.
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    requestDishPhotoUploadUrlActionMock.mockResolvedValue({
      ok: true,
      data: {
        uploadUrl: "https://acct.r2.cloudflarestorage.com/bucket/kitchens/k1/dishes/d1.jpg?sig=abc",
        objectKey: "kitchens/k1/dishes/d1.jpg",
        publicUrl: "https://cdn.example.test/kitchens/k1/dishes/d1.jpg",
        expiresInSeconds: 120,
      },
    });

    const validImage = new File(["binary-image"], "biryani.jpg", { type: "image/jpeg" });
    Object.defineProperty(validImage, "size", { value: 240_000 });
    fireEvent.change(fileInput, { target: { files: [validImage] } });

    await waitFor(() => {
      expect(requestDishPhotoUploadUrlActionMock).toHaveBeenCalledWith({
        contentType: "image/jpeg",
        fileSizeBytes: 240_000,
      });
    });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "https://acct.r2.cloudflarestorage.com/bucket/kitchens/k1/dishes/d1.jpg?sig=abc",
        expect.objectContaining({
          method: "PUT",
          headers: { "Content-Type": "image/jpeg" },
          body: validImage,
        })
      );
    });

    expect(onUploadedMock).toHaveBeenCalledWith(
      "https://cdn.example.test/kitchens/k1/dishes/d1.jpg"
    );
    expect(await screen.findByRole("img", { name: "Uploaded dish preview" })).toHaveAttribute(
      "src",
      "https://cdn.example.test/kitchens/k1/dishes/d1.jpg"
    );

    const axeResults = await axe(container);
    expect(axeResults).toHaveNoViolations();
  });

  it("validates chef KYC documents client-side, uploads PDF via R2 PUT, shows confirmation, and passes axe", async () => {
    const { container } = render(
      <main>
        <h1>Chef Portal</h1>
        <section aria-labelledby="kyc-sec-heading">
          <h2 id="kyc-sec-heading">Compliance &amp; Document Verification</h2>
          <ChefKycUploader kitchenName="Tiffin Ghar Kitchen" />
        </section>
      </main>
    );

    const fileInput = container.querySelector('input[type="file"]');
    expect(fileInput).toBeInstanceOf(HTMLInputElement);
    if (!(fileInput instanceof HTMLInputElement)) {
      throw new Error("Expected KYC file input element");
    }

    // Reject disallowed MIME locally.
    const badFile = new File(["<html>"], "bad.html", { type: "text/html" });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    expect(await screen.findByText(/Unsupported format/i)).toBeInTheDocument();
    expect(requestChefDocumentUploadUrlActionMock).not.toHaveBeenCalled();

    // Reject > 10 MB locally.
    const hugePdf = new File(["pdf"], "huge.pdf", { type: "application/pdf" });
    Object.defineProperty(hugePdf, "size", { value: 10 * 1024 * 1024 + 5 });
    fireEvent.change(fileInput, { target: { files: [hugePdf] } });
    expect(await screen.findByText(/10 MB or smaller/i)).toBeInTheDocument();
    expect(requestChefDocumentUploadUrlActionMock).not.toHaveBeenCalled();

    // Upload valid FSSAI PDF via mocked presigned URL + fetch PUT.
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    requestChefDocumentUploadUrlActionMock.mockResolvedValue({
      ok: true,
      data: {
        uploadUrl:
          "https://acct.r2.cloudflarestorage.com/bucket/kyc/k1/fssai_certificate/doc1.pdf?sig=xyz",
        objectKey: "kyc/k1/fssai_certificate/doc1.pdf",
        expiresInSeconds: 120,
      },
    });

    const validPdf = new File(["%PDF-1.4"], "fssai-license.pdf", { type: "application/pdf" });
    Object.defineProperty(validPdf, "size", { value: 512_000 });
    fireEvent.change(fileInput, { target: { files: [validPdf] } });

    await waitFor(() => {
      expect(requestChefDocumentUploadUrlActionMock).toHaveBeenCalledWith({
        documentType: "fssai_certificate",
        contentType: "application/pdf",
        fileSizeBytes: 512_000,
      });
    });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "https://acct.r2.cloudflarestorage.com/bucket/kyc/k1/fssai_certificate/doc1.pdf?sig=xyz",
        expect.objectContaining({
          method: "PUT",
          headers: { "Content-Type": "application/pdf" },
          body: validPdf,
        })
      );
    });

    expect(await screen.findByText("fssai-license.pdf")).toBeInTheDocument();
    expect(screen.getByText("kyc/k1/fssai_certificate/doc1.pdf")).toBeInTheDocument();
    expect(screen.getByText("Uploaded")).toBeInTheDocument();

    const axeResults = await axe(container);
    expect(axeResults).toHaveNoViolations();
  });
});
