// @vitest-environment jsdom
// tests/components/policies-and-refund-calc.test.tsx
// Component rendering, BrandFooter links, SubscriptionRefundCalculator math, and vitest-axe WCAG checks.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { refreshMock, cancelSubMock } = vi.hoisted(() => ({
  refreshMock: vi.fn(),
  cancelSubMock: vi.fn(),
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
    push: vi.fn(),
    refresh: refreshMock,
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));
vi.mock("@/server/actions/refunds.actions", () => ({
  cancelSubscriptionWithRefundAction: cancelSubMock,
  approveManualRefundAction: vi.fn(),
  processManualRefundAction: vi.fn(),
  rejectManualRefundAction: vi.fn(),
  requestManualRefundAction: vi.fn(),
}));

import { BrandFooter } from "@/components/brand/brand-footer";
import { SubscriptionRefundCalculator } from "@/features/admin/subscription-refund-calculator";
import { FoodSafetyView } from "@/features/policies/food-safety-view";
import { PrivacyPolicyView } from "@/features/policies/privacy-policy-view";
import { RefundPolicyView } from "@/features/policies/refund-policy-view";
import { ShippingPolicyView } from "@/features/policies/shipping-policy-view";
import { TermsPolicyView } from "@/features/policies/terms-view";

import type { AdminCancellableSubscriptionView } from "@/features/admin/admin-ops.types";

const SAMPLE_SUB: AdminCancellableSubscriptionView = {
  id: "44444444-4444-4444-8444-444444444444",
  subscriptionNumber: "SUB-DEMO-ACTIVE-001",
  status: "active",
  totalPaise: 91000,
  totalCredits: 7,
  remainingCredits: 6,
  consumedMeals: 1,
  remainingMeals: 6,
  defaultSingleMealRatePaise: 15000,
  startDate: "2026-11-29",
  validUntil: "2026-12-12",
  customerName: "Aarav Customer",
  kitchenName: "Tiffin Ghar Kitchen",
  planName: "Weekly 7-Day Everyday Lunch Tiffin",
  mealSlot: "lunch",
  serviceDays: "everyday",
};

describe("Governance Policy Views, BrandFooter & SubscriptionRefundCalculator", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders Terms, Privacy Policy, Refund Policy, and Food Safety policy views with 0 axe violations", async () => {
    const termsRender = render(<TermsPolicyView />);
    expect(screen.getByRole("heading", { level: 1, name: "Terms of Service" })).toBeInTheDocument();
    expect(screen.getByText("8:00 PM IST prior day")).toBeInTheDocument();
    expect(screen.getByText(/Razorpay Standard Checkout/i)).toBeInTheDocument();
    expect(await axe(termsRender.container)).toHaveNoViolations();
    termsRender.unmount();

    const privacyRender = render(<PrivacyPolicyView />);
    expect(screen.getByRole("heading", { level: 1, name: "Privacy Policy" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute(
      "aria-current",
      "page"
    );
    expect(screen.getByRole("link", { name: /Privacy & Data Settings/i })).toHaveAttribute(
      "href",
      "/settings"
    );
    expect(await axe(privacyRender.container)).toHaveNoViolations();
    privacyRender.unmount();

    const refundRender = render(<RefundPolicyView />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Refund & Cancellation Policy" })
    ).toBeInTheDocument();
    expect(screen.getAllByText(/3–5 business days/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Automated Razorpay Refund/i)).toBeInTheDocument();
    expect(screen.getByText(/Credits Wallet/i)).toBeInTheDocument();
    expect(await axe(refundRender.container)).toHaveNoViolations();
    refundRender.unmount();

    const safetyRender = render(<FoodSafetyView />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Food Safety & Kitchen Standards" })
    ).toBeInTheDocument();
    const policyNav = screen.getByRole("navigation", { name: "Governance policy pages" });
    expect(policyNav).toHaveClass("whitespace-nowrap", "overflow-x-auto");
    expect(await axe(safetyRender.container)).toHaveNoViolations();
    safetyRender.unmount();

    const shippingRender = render(<ShippingPolicyView />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Delivery & Shipping Policy" })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Delivery Policy" })).toHaveAttribute(
      "aria-current",
      "page"
    );
    expect(screen.getByText("10 minutes")).toBeInTheDocument();
    expect(await axe(shippingRender.container)).toHaveNoViolations();
  }, 15000);

  it("renders BrandFooter links including About, Contact, Service Areas, and Delivery Policy cleanly", async () => {
    const { container } = render(<BrandFooter />);
    expect(screen.getByRole("link", { name: "Service Areas" })).toHaveAttribute(
      "href",
      "/localities"
    );
    expect(screen.getByRole("link", { name: "About Us" })).toHaveAttribute("href", "/about");
    expect(screen.getByRole("link", { name: "Contact Us" })).toHaveAttribute("href", "/contact");
    expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute(
      "href",
      "/privacy-policy"
    );
    expect(screen.getByRole("link", { name: "Refund Policy" })).toHaveAttribute(
      "href",
      "/refund-policy"
    );
    expect(screen.getByRole("link", { name: "Delivery Policy" })).toHaveAttribute(
      "href",
      "/shipping-policy"
    );
    expect(screen.getByRole("link", { name: "Food Safety" })).toHaveAttribute(
      "href",
      "/food-safety"
    );
    for (const link of screen.getAllByRole("link")) {
      if (link.textContent === "Service Areas" || link.textContent === "Delivery Policy") {
        expect(link).toHaveClass("min-h-[var(--control-hit-size)]");
      }
    }
    expect(await axe(container)).toHaveNoViolations();
  });

  it("recalculates refunds live across modes/rates, executes cancellation, and passes axe", async () => {
    cancelSubMock.mockResolvedValue({
      ok: true,
      data: {
        subscription_id: SAMPLE_SUB.id,
        subscription_number: SAMPLE_SUB.subscriptionNumber,
        status: "cancelled",
        refund_paise: 78000,
        cancelled_meal_days: 6,
        admin_note: "Kitchen closure refund",
      },
    });

    const { container } = render(
      <SubscriptionRefundCalculator initialSubscriptions={[SAMPLE_SUB]} />
    );

    expect(screen.getByTestId("refundable-upi-amount")).toHaveTextContent("₹760");
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.click(screen.getByRole("radio", { name: /Kitchen \/ Platform Failure/i }));
    expect(screen.getByTestId("refundable-upi-amount")).toHaveTextContent("₹780");

    fireEvent.click(screen.getByRole("radio", { name: /Pre-Start/i }));
    expect(screen.getByTestId("refundable-upi-amount")).toHaveTextContent("₹885");

    fireEvent.click(screen.getByRole("radio", { name: /Mid-Plan Customer/i }));
    fireEvent.change(screen.getByLabelText("Single-Meal Rate (₹)"), { target: { value: "200" } });
    expect(screen.getByTestId("refundable-upi-amount")).toHaveTextContent("₹710");

    fireEvent.click(screen.getByRole("radio", { name: /Kitchen \/ Platform Failure/i }));
    fireEvent.change(screen.getByLabelText("Admin cancellation & refund note"), {
      target: { value: "Kitchen outage full pro-rata refund" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancel Plan & Record Refund" }));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirm Cancel & Record Refund" }));
    });

    await waitFor(() => {
      expect(cancelSubMock).toHaveBeenCalledWith({
        subscriptionId: SAMPLE_SUB.id,
        mode: "kitchen_failure",
        singleMealRatePaise: 20000,
        note: "Kitchen outage full pro-rata refund",
      });
    });
    expect(refreshMock).toHaveBeenCalledTimes(1);
  }, 15000);
});
