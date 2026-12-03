// @vitest-environment jsdom
// tests/components/auth-login-signup.test.tsx
// Component rendering, validation, Turnstile/auth guard wiring, and WCAG checks for LoginForm and SignupForm.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const {
  pushMock,
  refreshMock,
  backMock,
  signInWithPasswordMock,
  signUpMock,
  getAalMock,
  verifyAuthAttemptActionMock,
} = vi.hoisted(() => ({
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
  backMock: vi.fn(),
  signInWithPasswordMock: vi.fn(),
  signUpMock: vi.fn(),
  getAalMock: vi.fn(),
  verifyAuthAttemptActionMock: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
    refresh: refreshMock,
    replace: vi.fn(),
    back: backMock,
    prefetch: vi.fn(),
  }),
}));

vi.mock("@/lib/supabase/browser", () => ({
  createBrowserSupabaseClient: () => ({
    auth: {
      signInWithPassword: signInWithPasswordMock,
      signUp: signUpMock,
      mfa: { getAuthenticatorAssuranceLevel: getAalMock },
    },
  }),
}));

vi.mock("@/server/actions/auth.actions", () => ({
  signOutAction: vi.fn(),
  verifyAuthAttemptAction: verifyAuthAttemptActionMock,
}));

import { LoginForm } from "@/features/auth/login-form";
import { SignupForm } from "@/features/auth/signup-form";

describe("Authentication Login & Signup Forms", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    verifyAuthAttemptActionMock.mockResolvedValue({ ok: true, data: { allowed: true } });
    Object.defineProperty(window.navigator, "onLine", {
      configurable: true,
      value: true,
    });
  });

  describe("LoginForm", () => {
    it("shows inline validation errors, focuses first invalid field, omits brand clutter, and passes axe", async () => {
      const { container } = render(<LoginForm nextPath="https://evil.com" />);

      expect(screen.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
      expect(container.querySelector("img")).toBeNull();
      expect(screen.queryByText(/Good Food\. Good Feelings\./i)).toBeNull();
      expect(screen.getByRole("button", { name: "Back" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Need help?" })).toHaveAttribute("href", "/support");

      fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

      expect(await screen.findByText("Enter a valid email address.")).toBeInTheDocument();
      expect(screen.getByText("Password is required.")).toBeInTheDocument();
      expect(screen.getByLabelText("Email address")).toHaveFocus();
      expect(signInWithPasswordMock).not.toHaveBeenCalled();
      expect(await axe(container)).toHaveNoViolations();
    });

    it("maps raw Supabase credential, unconfirmed, and callback errors to friendly messages", async () => {
      render(<LoginForm callbackError="auth_callback_failed" />);

      expect(
        screen.getByText(
          "Sign-in could not be completed. The link may have expired or been cancelled — please try again."
        )
      ).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText("Email address"), {
        target: { value: "diner@example.com" },
      });
      expect(screen.queryByRole("alert")).toBeNull();

      fireEvent.change(screen.getByLabelText("Password"), {
        target: { value: "wrong-password" },
      });

      signInWithPasswordMock.mockResolvedValueOnce({
        data: { user: null },
        error: { code: "invalid_credentials", message: "Invalid login credentials" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
      expect(
        await screen.findByText("Incorrect email or password. Check your details and try again.")
      ).toBeInTheDocument();

      signInWithPasswordMock.mockResolvedValueOnce({
        data: { user: null },
        error: { code: "email_not_confirmed", message: "Email not confirmed" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
      expect(
        await screen.findByText(
          "Verify your email before signing in. Check your inbox for the confirmation link."
        )
      ).toBeInTheDocument();
    });

    it("routes AAL1 accounts with AAL2 requirement to /auth/mfa and honors preferBackFallback", async () => {
      signInWithPasswordMock.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
      getAalMock.mockResolvedValue({
        data: { currentLevel: "aal1", nextLevel: "aal2", currentAuthenticationMethods: [] },
        error: null,
      });

      const { unmount } = render(<LoginForm nextPath="/admin/payments" />);
      fireEvent.change(screen.getByLabelText("Email address"), {
        target: { value: "admin@example.com" },
      });
      fireEvent.change(screen.getByLabelText("Password"), {
        target: { value: "super-secret-pass" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

      await waitFor(() => {
        expect(verifyAuthAttemptActionMock).toHaveBeenCalledWith({
          flow: "login",
          email: "admin@example.com",
        });
        expect(pushMock).toHaveBeenCalledWith("/auth/mfa?next=%2Fadmin%2Fpayments");
      });
      expect(refreshMock).toHaveBeenCalled();
      unmount();

      Object.defineProperty(window.history, "length", { configurable: true, value: 3 });
      Object.defineProperty(document, "referrer", {
        configurable: true,
        value: `${window.location.origin}/kitchens`,
      });
      render(<LoginForm preferBackFallback />);
      fireEvent.click(screen.getByRole("button", { name: "Back" }));
      expect(pushMock).toHaveBeenCalledWith("/");
    });
  });

  describe("SignupForm", () => {
    it("validates fields, runs pre-flight guard, maps duplicate signup errors, and passes PKCE emailRedirectTo", async () => {
      signUpMock
        .mockResolvedValueOnce({
          data: { user: null, session: null },
          error: { code: "user_already_exists", message: "User already registered" },
        })
        .mockResolvedValueOnce({
          data: { user: { id: "u2" }, session: null },
          error: null,
        });

      const { container } = render(<SignupForm nextPath="/orders/99" />);

      expect(screen.getByRole("heading", { level: 1, name: "Create account" })).toBeVisible();
      expect(container.querySelector("img")).toBeNull();
      expect(screen.getByText("Minimum 8 characters.")).toBeVisible();
      expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
      expect(screen.getByRole("link", { name: "Need help?" })).toHaveAttribute("href", "/support");

      fireEvent.click(screen.getByRole("button", { name: "Create account" }));
      expect(
        await screen.findByText("Full name must be at least 2 characters.")
      ).toBeInTheDocument();
      expect(screen.getByLabelText("Full name")).toHaveFocus();

      fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Meera Nair" } });
      fireEvent.change(screen.getByLabelText("Email address"), {
        target: { value: "meera@example.com" },
      });
      fireEvent.change(screen.getByLabelText("Password"), {
        target: { value: "strong-password-1" },
      });
      expect(await axe(container)).toHaveNoViolations();

      fireEvent.click(screen.getByRole("button", { name: "Create account" }));
      expect(
        await screen.findByText(
          "An account with this email already exists. Try signing in instead."
        )
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Create account" }));
      await waitFor(() => {
        expect(signUpMock).toHaveBeenLastCalledWith({
          email: "meera@example.com",
          password: "strong-password-1",
          options: {
            data: { full_name: "Meera Nair" },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=%2Forders%2F99`,
          },
        });
      });

      expect(await screen.findByText("Check your email")).toBeInTheDocument();
    });
  });
});
