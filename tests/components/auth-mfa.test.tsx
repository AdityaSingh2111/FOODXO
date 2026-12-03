// @vitest-environment jsdom
// tests/components/auth-mfa.test.tsx
// Component interaction, TOTP enrollment/challenge flow, and WCAG checks for MfaChallenge.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { pushMock, enrollMock, challengeAndVerifyMock } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  enrollMock: vi.fn(),
  challengeAndVerifyMock: vi.fn(),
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

vi.mock("@/lib/supabase/browser", () => ({
  createBrowserSupabaseClient: () => ({
    auth: {
      mfa: {
        enroll: enrollMock,
        challengeAndVerify: challengeAndVerifyMock,
      },
    },
  }),
}));

vi.mock("@/server/actions/auth.actions", () => ({
  signOutAction: vi.fn(),
}));

import { MfaChallenge } from "@/features/auth/mfa-challenge";

describe("MfaChallenge TOTP Enrollment & Verification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("enrolls a TOTP factor, displays QR image + secret, verifies 6-digit code, and passes axe", async () => {
    enrollMock.mockResolvedValue({
      data: {
        id: "factor-new-1",
        type: "totp",
        totp: {
          qr_code: "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'></svg>",
          secret: "JBSWY3DPEHPK3PXP",
          uri: "otpauth://totp/test",
        },
      },
      error: null,
    });
    challengeAndVerifyMock.mockResolvedValue({ data: { id: "verify-1" }, error: null });

    const { container } = render(<MfaChallenge initialMode="enroll" nextPath="/admin" />);

    const qrImage = await screen.findByAltText("Authenticator app enrollment QR code");
    expect(qrImage).toBeInTheDocument();
    expect(screen.getByText("JBSWY3DPEHPK3PXP")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.click(screen.getByRole("button", { name: "Activate & verify" }));
    expect(
      await screen.findByText("Enter the 6-digit code from your authenticator app.")
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("6-digit authenticator code"), {
      target: { value: "654321" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Activate & verify" }));

    await waitFor(() => {
      expect(challengeAndVerifyMock).toHaveBeenCalledWith({
        factorId: "factor-new-1",
        code: "654321",
      });
    });
    expect(pushMock).toHaveBeenCalledWith("/admin");
  });

  it("challenges existing TOTP factor directly in challenge mode without re-enrolling", async () => {
    challengeAndVerifyMock.mockResolvedValue({ data: { id: "verify-2" }, error: null });

    const { container } = render(
      <MfaChallenge
        initialMode="challenge"
        existingFactorId="factor-verified-9"
        nextPath="/admin/refunds"
      />
    );

    expect(enrollMock).not.toHaveBeenCalled();
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.change(screen.getByLabelText("6-digit authenticator code"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify & continue" }));

    await waitFor(() => {
      expect(challengeAndVerifyMock).toHaveBeenCalledWith({
        factorId: "factor-verified-9",
        code: "123456",
      });
    });
    expect(pushMock).toHaveBeenCalledWith("/admin/refunds");
  });
});
