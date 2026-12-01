// @vitest-environment jsdom
// tests/components/auth-google-and-mobile-nav.test.tsx
// Component interaction and vitest-axe WCAG checks for GoogleOAuthButton, LoginForm, and MobileBottomNav.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { pathnameMock, signInWithOAuthMock, signInWithPasswordMock, getAalMock, signOutMock } =
  vi.hoisted(() => ({
    pathnameMock: vi.fn(() => "/kitchens"),
    signInWithOAuthMock: vi.fn(),
    signInWithPasswordMock: vi.fn(),
    getAalMock: vi.fn(),
    signOutMock: vi.fn(),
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
}));

import { GoogleOAuthButton } from "@/features/auth/google-oauth-button";
import { LoginForm } from "@/features/auth/login-form";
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
        options: { redirectTo: `${window.location.origin}/auth/callback?next=%2Fcheckout` },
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
        options: { redirectTo: `${window.location.origin}/auth/callback?next=%2F` },
      });
    });
    expect(onError).toHaveBeenLastCalledWith("Google provider not enabled");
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

  it("renders active tabs and Account BottomSheet portals on MobileBottomNav with zero axe violations", async () => {
    const { rerender, baseElement } = render(<MobileBottomNav isAuthenticated={false} />);

    expect(screen.getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: "Kitchens" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Orders" })).toHaveAttribute("href", "/orders");
    expect(screen.getByRole("link", { name: "Account" })).toHaveAttribute("href", "/auth/login");
    expect(await axe(baseElement)).toHaveNoViolations();

    rerender(
      <MobileBottomNav
        isAuthenticated
        userName="Meera Nair"
        userEmail="chef.admin@homefood.test"
        roles={["customer", "chef", "admin"]}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    expect(await screen.findByText("Meera Nair")).toBeInTheDocument();
    expect(screen.getByText("chef.admin@homefood.test")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Saved addresses" })).toHaveAttribute(
      "href",
      "/addresses"
    );
    expect(screen.getByRole("link", { name: /Chef Portal/i })).toHaveAttribute("href", "/chef");
    expect(screen.getByRole("link", { name: /Admin Portal/i })).toHaveAttribute("href", "/admin");
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
    expect(await axe(baseElement)).toHaveNoViolations();

    // Falls back cleanly to email when userName is omitted or blank.
    rerender(
      <MobileBottomNav
        isAuthenticated
        userName="   "
        userEmail="fallback.only@homefood.test"
        roles={["customer"]}
      />
    );
    expect(await screen.findByText("fallback.only@homefood.test")).toBeInTheDocument();
  });
});
