// @vitest-environment jsdom
// tests/components/partner-kyc-fallback.test.tsx
// Component & vitest-axe tests for PartnerKycStep CORS server-relay, PUT retry, and storageUnavailable fallback.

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

describe("Prompt 26-A PartnerKycStep CORS Relay, Retry & Storage Fallback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requestUploadMock.mockResolvedValue({
      ok: true,
      data: {
        configured: true,
        storageUnavailable: false,
        uploadUrl: "https://acct.r2.test/kyc/u1/kitchen.jpg?sig=1",
        objectKey: "kyc/u1/kitchen_photo/doc-1.jpg",
        expiresInSeconds: 120,
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    cleanup();
  });

  it("recovers automatically via /api/partner/kyc-upload relay when browser direct PUT hits CORS", async () => {
    const createUrlSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:kitchen-ok");
    const revokeUrlSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const onUpdateKey = vi.fn();

    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, objectKey: "kyc/u1/kitchen_photo/relayed.jpg" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    vi.stubGlobal("fetch", fetchMock);

    const { container, rerender } = render(
      <PartnerKycStep kycDocKeys={{}} storageAvailable onUpdateKey={onUpdateKey} />
    );

    const input = document.getElementById("kyc-upload-kitchen_photo") as HTMLInputElement;
    const mobileJpg = new File(["jpgdata"], "kitchen.jpg", { type: "image/jpg" });
    fireEvent.change(input, { target: { files: [mobileJpg] } });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenNthCalledWith(
        2,
        "/api/partner/kyc-upload",
        expect.objectContaining({ method: "POST" })
      );
      expect(onUpdateKey).toHaveBeenCalledWith(
        "kitchenPhotoKey",
        "kyc/u1/kitchen_photo/relayed.jpg"
      );
    });

    rerender(
      <PartnerKycStep
        kycDocKeys={{ kitchenPhotoKey: "kyc/u1/kitchen_photo/relayed.jpg" }}
        storageAvailable
        onUpdateKey={onUpdateKey}
      />
    );
    expect(screen.getByText("Uploaded")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
    createUrlSpy.mockRestore();
    revokeUrlSpy.mockRestore();
  });

  it("shows Retry upload when client is offline, and falls back smoothly when server relay reports storageUnavailable", async () => {
    const createUrlSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:kitchen-local");
    const revokeUrlSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const onUpdateKey = vi.fn();

    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockRejectedValueOnce(new TypeError("Offline"))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: false, storageUnavailable: true }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        })
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<PartnerKycStep kycDocKeys={{}} storageAvailable onUpdateKey={onUpdateKey} />);
    const input = document.getElementById("kyc-upload-kitchen_photo") as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["jpgdata"], "kitchen.jpg", { type: "image/jpeg" })] },
    });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Retry upload" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Retry upload" }));
    await waitFor(() => {
      expect(
        screen.getByText(/Online document upload is temporarily unavailable/i)
      ).toBeInTheDocument();
      expect(screen.getByText("Attached: kitchen.jpg")).toBeInTheDocument();
    });
    createUrlSpy.mockRestore();
    revokeUrlSpy.mockRestore();
  });

  it("shows calm storageUnavailable fallback without jargon and allows end-to-end wizard submission", async () => {
    submitAppMock.mockResolvedValue({
      ok: true,
      data: { application_id: "app-26a", status: "submitted" },
    });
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
    fireEvent.change(screen.getByLabelText("Full Legal Name (as on Govt ID)"), {
      target: { value: "Meera Sharma" },
    });
    fireEvent.change(screen.getByLabelText("Gender"), { target: { value: "female" } });
    fireEvent.change(screen.getByLabelText("Date of Birth"), { target: { value: "1990-02-14" } });
    fireEvent.change(screen.getByLabelText("Private Mobile Number"), {
      target: { value: "9876543210" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue to Guidelines" }));
    for (const box of screen.getAllByRole("checkbox")) fireEvent.click(box);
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
