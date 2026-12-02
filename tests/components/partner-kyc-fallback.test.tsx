// @vitest-environment jsdom
// tests/components/partner-kyc-fallback.test.tsx
// Component & vitest-axe tests for PartnerKycStep healthy upload, PUT retry, and storageUnavailable fallback.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { submitAppMock, requestUploadMock } = vi.hoisted(() => ({
  submitAppMock: vi.fn(),
  requestUploadMock: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/features/location/dynamic-pin-map", () => ({
  DynamicPinMap: () => <div data-testid="mock-pin-map">Map</div>,
}));
vi.mock("@/server/actions/partner.actions", () => ({
  submitChefApplicationAction: submitAppMock,
  requestPartnerKycUploadUrlAction: requestUploadMock,
}));

import { ChefOnboardingWizard } from "@/features/partner/chef-onboarding-wizard";
import { PartnerKycStep } from "@/features/partner/partner-kyc-step";

const LOCALITIES = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Central Sector",
    city: "New Delhi",
    slug: "central-sector",
  },
] as const;

describe("Prompt 26-A PartnerKycStep Upload, Retry & Non-Blocking Storage Fallback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    cleanup();
  });

  it("normalizes mobile JPEG MIME, retries transient PUT errors cleanly, and confirms Uploaded state", async () => {
    const createUrlSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:kyc-ok");
    const revokeUrlSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const onUpdateKey = vi.fn();

    requestUploadMock.mockResolvedValue({
      ok: true,
      data: {
        configured: true,
        storageUnavailable: false,
        uploadUrl: "https://acct.r2.test/kyc/u1/fssai.jpg?sig=1",
        objectKey: "kyc/u1/fssai_certificate/doc-1.jpg",
        expiresInSeconds: 120,
      },
    });
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockRejectedValueOnce(new TypeError("Network error"))
        .mockResolvedValueOnce(new Response(null, { status: 200 }))
    );

    const { container, rerender } = render(
      <PartnerKycStep kycDocKeys={{}} storageAvailable onUpdateKey={onUpdateKey} />
    );

    const input = document.getElementById("kyc-upload-fssai_certificate") as HTMLInputElement;
    const mobileJpg = new File(["jpgdata"], "fssai.jpg", { type: "image/jpg" });
    fireEvent.change(input, { target: { files: [mobileJpg] } });

    await waitFor(() => {
      expect(requestUploadMock).toHaveBeenCalledWith({
        documentType: "fssai_certificate",
        contentType: "image/jpeg",
        fileSizeBytes: 7,
      });
      expect(screen.getByRole("button", { name: "Retry upload" })).toBeInTheDocument();
    });
    expect(screen.queryByText(/Unable to prepare document upload right now/i)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Retry upload" }));
    await waitFor(() => {
      expect(onUpdateKey).toHaveBeenCalledWith(
        "fssaiCertKey",
        "kyc/u1/fssai_certificate/doc-1.jpg"
      );
    });

    rerender(
      <PartnerKycStep
        kycDocKeys={{ fssaiCertKey: "kyc/u1/fssai_certificate/doc-1.jpg" }}
        storageAvailable
        onUpdateKey={onUpdateKey}
      />
    );
    expect(screen.getByText("Uploaded")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
    createUrlSpy.mockRestore();
    revokeUrlSpy.mockRestore();
  });

  it("shows calm storageUnavailable fallback without jargon and allows end-to-end wizard submission", async () => {
    submitAppMock.mockResolvedValue({
      ok: true,
      data: { application_id: "app-26a", status: "submitted" },
    });
    requestUploadMock.mockRejectedValue(new Error("Action unavailable"));
    const onSubmitted = vi.fn();

    const { container } = render(
      <ChefOnboardingWizard
        initialApplication={null}
        storageAvailable={false}
        localities={LOCALITIES}
        onSubmitted={onSubmitted}
      />
    );

    fireEvent.change(screen.getByLabelText("Kitchen name"), { target: { value: "Meera Rasoi" } });
    fireEvent.change(screen.getByLabelText("14-digit FSSAI registration number"), {
      target: { value: "13326011000421" },
    });
    fireEvent.change(screen.getByLabelText("Kitchen street address"), {
      target: { value: "18B Garden Lane" },
    });
    fireEvent.change(screen.getByLabelText("Specialty cuisine & daily menu summary"), {
      target: { value: "Homestyle tiffins and dal" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue to Guidelines" }));

    for (const box of screen.getAllByRole("checkbox")) {
      fireEvent.click(box);
    }
    fireEvent.click(screen.getByRole("button", { name: "Continue to KYC Upload" }));

    expect(
      screen.getByText(/Online document upload is temporarily unavailable/i)
    ).toBeInTheDocument();
    expect(container.textContent).not.toMatch(
      /R2_|R2\b|local dev|Unable to prepare document upload/i
    );
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.click(screen.getByRole("button", { name: "Review Application" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Submit Application" }));
    });
    await waitFor(() => {
      expect(submitAppMock).toHaveBeenCalledTimes(1);
      expect(onSubmitted).toHaveBeenCalledTimes(1);
    });
  });
});
