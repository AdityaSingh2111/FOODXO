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
  signInWithPasswordActionMock,
  signUpWithEmailActionMock,
  resendVerificationEmailActionMock,
} = vi.hoisted(() => ({
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
  backMock: vi.fn(),
  signInWithPasswordActionMock: vi.fn(),
  signUpWithEmailActionMock: vi.fn(),
  resendVerificationEmailActionMock: vi.fn(),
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
  createBrowserSupabaseClient: () => ({ auth: {} }),
}));

vi.mock("@/server/actions/auth.actions", () => ({
  signOutAction: vi.fn(),
  signInWithPasswordAction: signInWithPasswordActionMock,
  signUpWithEmailAction: signUpWithEmailActionMock,
  resendVerificationEmailAction: resendVerificationEmailActionMock,
  updatePasswordAction: vi.fn().mockResolvedValue({ ok: true, data: { updated: true } }),
}));

import { LoginForm } from "@/features/auth/login-form";
import { ResetPasswordForm } from "@/features/auth/reset-password-form";
import { SignupConfirmationView } from "@/features/auth/signup-fields";
import { SignupForm } from "@/features/auth/signup-form";

describe("Authentication Login & Signup Forms", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resendVerificationEmailActionMock.mockResolvedValue({ ok: true, data: { sent: true } });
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
      expect(signInWithPasswordActionMock).not.toHaveBeenCalled();
      expect(await axe(container)).toHaveNoViolations();
    });

    it("surfaces server credential, unconfirmed resend recovery, and callback errors cleanly", async () => {
      render(<LoginForm callbackError="auth_callback_failed" nextPath="/checkout" />);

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

      signInWithPasswordActionMock.mockResolvedValueOnce({
        ok: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Incorrect email or password. Check your details and try again.",
        },
      });
      fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
      expect(
        await screen.findByText("Incorrect email or password. Check your details and try again.")
      ).toBeInTheDocument();

      signInWithPasswordActionMock.mockResolvedValueOnce({
        ok: false,
        error: {
          code: "FORBIDDEN",
          message:
            "Verify your email before signing in. Check your inbox for the confirmation link.",
          details: { reason: "email_not_confirmed" },
        },
      });
      fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
      expect(
        await screen.findByText(
          "Verify your email before signing in. Check your inbox for the confirmation link."
        )
      ).toBeInTheDocument();

      const resendBtn = screen.getByRole("button", { name: "Resend verification email" });
      fireEvent.click(resendBtn);
      await waitFor(() => {
        expect(resendVerificationEmailActionMock).toHaveBeenCalledWith({
          email: "diner@example.com",
          nextPath: "/checkout",
        });
      });
    });

    it("routes AAL1 accounts with AAL2 requirement to /auth/mfa, refreshes on normal login, and honors preferBackFallback", async () => {
      signInWithPasswordActionMock
        .mockResolvedValueOnce({ ok: true, data: { requiresMfa: true } })
        .mockResolvedValueOnce({ ok: true, data: { requiresMfa: false } });

      const { unmount } = render(<LoginForm nextPath="/admin/payments" />);
      fireEvent.change(screen.getByLabelText("Email address"), {
        target: { value: "admin@example.com" },
      });
      fireEvent.change(screen.getByLabelText("Password"), {
        target: { value: "super-secret-pass" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

      await waitFor(() => {
        expect(signInWithPasswordActionMock).toHaveBeenCalledWith({
          email: "admin@example.com",
          password: "super-secret-pass",
        });
        expect(pushMock).toHaveBeenCalledWith("/auth/mfa?next=%2Fadmin%2Fpayments");
      });
      expect(refreshMock).toHaveBeenCalled();
      unmount();

      vi.clearAllMocks();
      const normalLogin = render(<LoginForm nextPath="/orders" />);
      fireEvent.change(screen.getByLabelText("Email address"), {
        target: { value: "diner@example.com" },
      });
      fireEvent.change(screen.getByLabelText("Password"), {
        target: { value: "super-secret-pass" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

      await waitFor(() => {
        expect(pushMock).toHaveBeenCalledWith("/orders");
        expect(refreshMock).toHaveBeenCalled();
      });
      normalLogin.unmount();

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
    it("validates fields, runs atomic signup action with nextPath, maps errors, and supports resend with nextPath", async () => {
      signUpWithEmailActionMock
        .mockResolvedValueOnce({
          ok: false,
          error: {
            code: "CONFLICT",
            message: "An account with this email already exists. Try signing in instead.",
          },
        })
        .mockResolvedValueOnce({
          ok: true,
          data: { status: "confirmation_required" },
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
        expect(signUpWithEmailActionMock).toHaveBeenLastCalledWith({
          fullName: "Meera Nair",
          email: "meera@example.com",
          password: "strong-password-1",
          nextPath: "/orders/99",
        });
      });

      expect(await screen.findByText("Check your email")).toBeInTheDocument();
      const postSignupResendBtn = screen.getByRole("button", { name: "Resend available in 60s" });
      expect(postSignupResendBtn).toBeDisabled();
    });

    it("SignupConfirmationView resends with nextPath and syncs cooldown from server retryAfterSeconds", async () => {
      resendVerificationEmailActionMock.mockResolvedValueOnce({
        ok: false,
        error: {
          code: "RATE_LIMITED",
          message: "Please wait 42 seconds before requesting another email.",
          details: { retryAfterSeconds: 42 },
        },
      });

      const view = render(
        <SignupConfirmationView
          confirmationEmail="meera@example.com"
          loginHref="/auth/login"
          nextPath="/orders/99"
          initialCooldownSeconds={0}
        />
      );

      fireEvent.click(screen.getByRole("button", { name: "Resend verification email" }));
      await waitFor(() => {
        expect(resendVerificationEmailActionMock).toHaveBeenCalledWith({
          email: "meera@example.com",
          nextPath: "/orders/99",
        });
      });
      expect(
        await screen.findByText("Please wait 42 seconds before requesting another email.")
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Resend available in 42s" })).toBeDisabled();
      view.unmount();

      resendVerificationEmailActionMock.mockResolvedValueOnce({ ok: true, data: { sent: true } });
      render(
        <SignupConfirmationView
          confirmationEmail="meera@example.com"
          loginHref="/auth/login"
          nextPath="/orders/99"
          initialCooldownSeconds={0}
        />
      );
      fireEvent.click(screen.getByRole("button", { name: "Resend verification email" }));
      expect(await screen.findByRole("button", { name: "Resend available in 60s" })).toBeDisabled();
    });
  });

  describe("ResetPasswordForm", () => {
    it("includes hidden username autocomplete field for password managers and passes axe", async () => {
      const { container } = render(<ResetPasswordForm hasSession userEmail="meera@example.com" />);

      const usernameInput = container.querySelector('input[name="username"]');
      expect(usernameInput).not.toBeNull();
      expect(usernameInput).toHaveAttribute("autocomplete", "username");
      expect(usernameInput).toHaveAttribute("value", "meera@example.com");
      expect(usernameInput).toHaveAttribute("aria-hidden", "true");
      expect(await axe(container)).toHaveNoViolations();
    });
  });
});
