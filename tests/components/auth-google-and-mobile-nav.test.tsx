// @vitest-environment jsdom
// tests/components/auth-google-and-mobile-nav.test.tsx
// Component interaction and vitest-axe WCAG checks for GoogleOAuthButton, LoginForm, and MobileBottomNav.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const {
  pathnameMock,
  signInWithOAuthMock,
  signInWithPasswordMock,
  getAalMock,
  signOutMock,
  verifyAuthMock,
} = vi.hoisted(() => ({
  pathnameMock: vi.fn(() => "/kitchens"),
  signInWithOAuthMock: vi.fn(),
  signInWithPasswordMock: vi.fn(),
  getAalMock: vi.fn(),
  signOutMock: vi.fn(),
  verifyAuthMock: vi.fn().mockResolvedValue({ ok: true, data: { allowed: true } }),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  usePathname: pathnameMock,
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));
vi.mock("@/lib/supabase/browser", () => ({
  createBrowserSupabaseClient: () => ({
    auth: {
      signInWithOAuth: signInWithOAuthMock,
      signInWithPassword: signInWithPasswordMock,
      mfa: { getAuthenticatorAssuranceLevel: getAalMock },
    },
  }),
}));
vi.mock("@/server/actions/auth.actions", () => ({
  signOutAction: signOutMock,
  signInWithPasswordAction: verifyAuthMock,
  resendVerificationEmailAction: vi.fn(),
}));

import { GoogleOAuthButton } from "@/features/auth/google-oauth-button";
import { LoginForm } from "@/features/auth/login-form";
import { MobileAccountSheet } from "@/features/navigation/mobile-account-sheet";
import { MobileBottomNav } from "@/features/navigation/mobile-bottom-nav";

describe("Prompt 13-A Google OAuth, LoginForm Toggle & MobileBottomNav", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pathnameMock.mockReturnValue("/kitchens");
    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: vi.fn((query: string) => ({
        matches: true,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(() => true),
      })),
    });
  });

  it("invokes Supabase Google OAuth with sanitized redirectTo and surfaces provider errors", async () => {
    signInWithOAuthMock.mockResolvedValue({
      data: { url: "https://accounts.google.com" },
      error: null,
    });
    const { container, unmount } = render(<GoogleOAuthButton nextPath="/checkout" />);

    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    await waitFor(() => {
      expect(signInWithOAuthMock).toHaveBeenCalledWith({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=%2Fcheckout`,
          queryParams: { prompt: "select_account" },
        },
      });
    });
    expect(await axe(container)).toHaveNoViolations();
    unmount();

    signInWithOAuthMock.mockResolvedValueOnce({
      data: { url: null },
      error: { message: "Google provider not enabled" },
    });
    const onError = vi.fn();
    render(<GoogleOAuthButton nextPath="https://evil.example" onError={onError} />);
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));

    await waitFor(() => {
      expect(signInWithOAuthMock).toHaveBeenLastCalledWith({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=%2F`,
          queryParams: { prompt: "select_account" },
        },
      });
    });
    expect(onError).toHaveBeenLastCalledWith(
      "Google sign-in is temporarily unavailable. Continue with email instead."
    );
  });

  it("renders Google OAuth + Show/Hide password toggle on LoginForm and passes axe", async () => {
    const { container } = render(
      <main>
        <LoginForm nextPath="/orders" />
      </main>
    );

    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
    expect(screen.getByText(/or continue with email/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create account" })).toHaveAttribute(
      "href",
      "/auth/signup?next=%2Forders"
    );

    const passwordInput = screen.getByLabelText("Password");
    expect(passwordInput).toHaveAttribute("type", "password");

    const toggleButton = screen.getByRole("button", { name: "Show password" });
    fireEvent.click(toggleButton);
    expect(passwordInput).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders aligned 5-tab MobileBottomNav and borderless MobileAccountSheet with zero axe violations", async () => {
    const { baseElement } = render(<MobileBottomNav />);

    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Kitchens" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Tiffins" })).toHaveAttribute("href", "/subscriptions");
    expect(screen.getByRole("link", { name: "Orders" })).toHaveAttribute("href", "/orders");
    expect(screen.getByRole("link", { name: "Wallet" })).toHaveAttribute("href", "/wallet");
    expect(screen.queryByRole("link", { name: "Account" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Account" })).toBeNull();
    expect(await axe(baseElement)).toHaveNoViolations();

    const signedInSheet = render(
      <MobileAccountSheet
        open
        onOpenChange={vi.fn()}
        isAuthenticated
        userName="Meera Nair"
        userEmail="chef.admin@homefood.test"
        roles={["customer", "chef", "admin"]}
      />
    );

    expect(signedInSheet.getByRole("heading", { name: "Meera Nair" })).toBeInTheDocument();
    expect(signedInSheet.getByText("chef.admin@homefood.test")).toBeInTheDocument();
    expect(signedInSheet.getByRole("link", { name: "Settings" })).toHaveAttribute(
      "href",
      "/settings"
    );
    expect(signedInSheet.queryByRole("link", { name: "Your orders" })).toBeNull();
    expect(signedInSheet.queryByRole("link", { name: "My Tiffins" })).toBeNull();
    expect(signedInSheet.queryByRole("link", { name: "Notifications" })).toBeNull();
    expect(signedInSheet.queryByRole("link", { name: "Saved addresses" })).toBeNull();
    expect(signedInSheet.getByRole("link", { name: /Chef Portal/i })).toHaveAttribute(
      "href",
      "/chef"
    );
    expect(signedInSheet.getByRole("link", { name: /Admin Portal/i })).toHaveAttribute(
      "href",
      "/admin"
    );
    expect(signedInSheet.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
    expect(await axe(signedInSheet.baseElement)).toHaveNoViolations();

    // Falls back cleanly to email when userName is omitted or blank, and renders guest Sign in CTA.
    signedInSheet.rerender(
      <MobileAccountSheet
        open
        onOpenChange={vi.fn()}
        isAuthenticated
        userName="   "
        userEmail="fallback.only@homefood.test"
        roles={["customer"]}
      />
    );
    expect(
      signedInSheet.getByRole("heading", { name: "fallback.only@homefood.test" })
    ).toBeInTheDocument();

    signedInSheet.rerender(
      <MobileAccountSheet open onOpenChange={vi.fn()} isAuthenticated={false} />
    );
    expect(signedInSheet.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/auth/login"
    );
  });
});
