// @vitest-environment jsdom
// tests/components/turnstile-and-compliance.test.tsx
// Component rendering and vitest-axe WCAG audits for Turnstile-wired forms and Indian compliance views.

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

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
vi.mock("@/lib/supabase/browser", () => ({
  createBrowserSupabaseClient: () => ({ auth: {} }),
}));
vi.mock("@/server/actions/auth.actions", () => ({
  signOutAction: vi.fn(),
  signInWithPasswordAction: vi.fn().mockResolvedValue({ ok: true, data: { requiresMfa: false } }),
  signUpWithEmailAction: vi
    .fn()
    .mockResolvedValue({ ok: true, data: { status: "confirmation_required" } }),
  resendVerificationEmailAction: vi.fn().mockResolvedValue({ ok: true, data: { sent: true } }),
}));
vi.mock("@/server/actions/partner.actions", () => ({
  submitChefApplicationAction: vi.fn(),
}));
vi.mock("@/features/location/dynamic-pin-map", () => ({
  DynamicPinMap: () => <div data-testid="mock-pin-map">Map</div>,
}));

import { brandConfig } from "@/config/brand";
import { LoginForm } from "@/features/auth/login-form";
import { SignupConfirmationView } from "@/features/auth/signup-fields";
import { SignupForm } from "@/features/auth/signup-form";
import { ChefOnboardingWizard } from "@/features/partner/chef-onboarding-wizard";
import { FoodSafetyView } from "@/features/policies/food-safety-view";
import { PrivacyPolicyView } from "@/features/policies/privacy-policy-view";

describe("Prompt 31-B Turnstile Form Rendering & Indian Compliance Defaults", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    cleanup();
  });

  it("renders LoginForm, SignupForm, and ChefOnboardingWizard cleanly with TurnstileWidget and 0 axe violations", async () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "1x00000000000000000000AA");

    const loginRender = render(<LoginForm />);
    expect(screen.getByTestId("turnstile-widget")).toBeInTheDocument();
    expect(await axe(loginRender.container)).toHaveNoViolations();
    loginRender.unmount();

    const signupRender = render(<SignupForm />);
    expect(screen.getByTestId("turnstile-widget")).toBeInTheDocument();
    expect(await axe(signupRender.container)).toHaveNoViolations();
    signupRender.unmount();

    const resendRender = render(
      <SignupConfirmationView confirmationEmail="meera@example.com" loginHref="/auth/login" />
    );
    expect(screen.getByTestId("turnstile-widget")).toBeInTheDocument();
    expect(await axe(resendRender.container)).toHaveNoViolations();
    resendRender.unmount();

    const wizardRender = render(
      <ChefOnboardingWizard
        initialApplication={null}
        localities={[
          {
            id: "11111111-1111-4111-8111-111111111111",
            name: "Central",
            city: "Delhi",
            slug: "central",
          },
        ]}
        onSubmitted={vi.fn()}
      />
    );
    expect(await axe(wizardRender.container)).toHaveNoViolations();
  });

  it("always displays support@foodxo.in and Grievance Officer SLA in FoodSafetyView and PrivacyPolicyView", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPPORT_EMAIL", "");
    expect(brandConfig.contact.supportEmail).toBe("support@foodxo.in");

    const safetyRender = render(<FoodSafetyView />);
    const safetyLinks = screen.getAllByRole("link", { name: "support@foodxo.in" });
    expect(safetyLinks.length).toBeGreaterThanOrEqual(2);
    expect(safetyLinks[0]).toHaveAttribute("href", "mailto:support@foodxo.in");
    expect(screen.getAllByText(/within 24–48 hours/i).length).toBeGreaterThanOrEqual(2);
    expect(await axe(safetyRender.container)).toHaveNoViolations();
    safetyRender.unmount();

    const privacyRender = render(<PrivacyPolicyView />);
    expect(
      screen.getByRole("heading", { level: 2, name: /Grievance Officer & Customer Support/i })
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: "support@foodxo.in" }).length
    ).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(/Delhi, India/).length).toBeGreaterThanOrEqual(2);
    expect(await axe(privacyRender.container)).toHaveNoViolations();
  });
});
