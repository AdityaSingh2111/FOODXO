// @vitest-environment jsdom
// tests/components/partner-personal-details.test.tsx
// Component & vitest-axe tests for /partner/apply Step 1 Private Chef Personal Details & Step 4 review.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { submitAppMock } = vi.hoisted(() => ({
  submitAppMock: vi.fn(),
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
}));

import { brandConfig } from "@/config/brand";
import { ChefOnboardingWizard } from "@/features/partner/chef-onboarding-wizard";
import { getChefDobBounds } from "@/lib/validation";

const LOCALITIES = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Green Park",
    city: "New Delhi",
    slug: "green-park",
  },
] as const;

describe("Partner Onboarding Step 1 Private Chef Personal Details", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    cleanup();
  });

  it("renders private details section, validates 18+ DOB & mobile inline, and passes Step 4 review with 0 axe violations", async () => {
    const createUrlSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:kyc-mock-2");
    const revokeUrlSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
        const slot = (init?.body as FormData | undefined)?.get("documentType");
        const key =
          slot === "identity_proof"
            ? "kyc/user-chef-002/identity_proof/gov-id.jpg"
            : "kyc/user-chef-002/fssai_certificate/fssai.pdf";
        return new Response(JSON.stringify({ ok: true, objectKey: key }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      })
    );
    submitAppMock.mockResolvedValue({
      ok: true,
      data: { application_id: "app-27a", status: "submitted" },
    });
    const onSubmitted = vi.fn();
    const { maxDobIso } = getChefDobBounds();

    const { container } = render(
      <ChefOnboardingWizard
        initialApplication={null}
        localities={LOCALITIES}
        onSubmitted={onSubmitted}
      />
    );

    expect(
      screen.getByText("Chef Personal Details (Private — Never Shown Publicly)")
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        new RegExp(`match your Govt ID for the ${brandConfig.name} Verified Chef badge`, "i")
      )
    ).toBeInTheDocument();

    const dobInput = screen.getByLabelText("Date of Birth");
    const phoneInput = screen.getByLabelText("Private Mobile Number");
    expect(dobInput).toHaveAttribute("max", maxDobIso);
    expect(phoneInput).toHaveAttribute("inputMode", "tel");
    expect(phoneInput).toHaveAttribute("autoComplete", "tel");
    expect(await axe(container)).toHaveNoViolations();

    // Fill invalid underage DOB and invalid mobile, keep kitchen fields filled to test personal inline errors
    fireEvent.change(screen.getByLabelText("Kitchen name"), { target: { value: "Sunita Rasoi" } });
    fireEvent.change(screen.getByLabelText("14-digit FSSAI registration number"), {
      target: { value: "13326011000421" },
    });
    fireEvent.change(screen.getByLabelText("Kitchen street address"), {
      target: { value: "42 Garden Enclave" },
    });
    fireEvent.change(screen.getByLabelText("Specialty cuisine & daily menu summary"), {
      target: { value: "Homestyle tiffins and dal" },
    });
    fireEvent.change(screen.getByLabelText("Full Legal Name (as on Govt ID)"), {
      target: { value: "S" },
    });
    fireEvent.change(dobInput, { target: { value: "2015-05-10" } });
    fireEvent.change(phoneInput, { target: { value: "12345" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue to Guidelines" }));

    expect(screen.getByText("Full legal name must be at least 2 characters.")).toBeInTheDocument();
    expect(screen.getByText("Select a gender option.")).toBeInTheDocument();
    expect(
      screen.getByText("You must be at least 18 years old to register as a home chef.")
    ).toBeInTheDocument();
    expect(
      screen.getByText("Phone number must use +91 followed by 10 digits starting with 6 through 9.")
    ).toBeInTheDocument();

    // Fix personal details and advance through Guidelines -> KYC -> Step 4 Review
    fireEvent.change(screen.getByLabelText("Full Legal Name (as on Govt ID)"), {
      target: { value: "Sunita Devi Sharma" },
    });
    fireEvent.change(screen.getByLabelText("Gender"), { target: { value: "female" } });
    fireEvent.change(dobInput, { target: { value: "1988-04-12" } });
    fireEvent.change(phoneInput, { target: { value: "9876543210" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue to Guidelines" }));

    for (const box of screen.getAllByRole("checkbox")) fireEvent.click(box);
    fireEvent.click(screen.getByRole("button", { name: "Continue to KYC Upload" }));

    fireEvent.change(document.getElementById("kyc-upload-fssai_certificate") as HTMLInputElement, {
      target: { files: [new File(["%PDF-1.7"], "fssai.pdf", { type: "application/pdf" })] },
    });
    fireEvent.change(document.getElementById("kyc-upload-identity_proof") as HTMLInputElement, {
      target: { files: [new File(["jpgdata"], "gov-id.jpg", { type: "image/jpeg" })] },
    });
    await waitFor(() => {
      expect(screen.getAllByText("Uploaded").length).toBeGreaterThanOrEqual(2);
    });

    fireEvent.click(screen.getByRole("button", { name: "Review Application" }));

    expect(screen.getByText("Private · Admin verification only")).toBeInTheDocument();
    expect(screen.getByText("Sunita Devi Sharma")).toBeInTheDocument();
    expect(screen.getByText("Female")).toBeInTheDocument();
    expect(screen.getByText("1988-04-12")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Submit Application" }));
    });
    await waitFor(() => {
      expect(submitAppMock).toHaveBeenCalledWith(
        expect.objectContaining({
          legalFullName: "Sunita Devi Sharma",
          gender: "female",
          dateOfBirth: "1988-04-12",
          privatePhone: "+919876543210",
        })
      );
      expect(onSubmitted).toHaveBeenCalledTimes(1);
    });
    createUrlSpy.mockRestore();
    revokeUrlSpy.mockRestore();
  }, 15000);
});
