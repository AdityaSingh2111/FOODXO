// @vitest-environment jsdom
// tests/components/wallet-ui.test.tsx
// Component & vitest-axe WCAG tests for /wallet passbook, checkout toggle, invoice tender split, and admin refund options.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/server/actions/auth.actions", () => ({
  signOutAction: vi.fn(),
}));
vi.mock("@/server/actions/wallet.actions", () => ({
  getMyWalletPassbookAction: vi.fn(),
  issueAdminGoodwillCreditAction: vi.fn(),
}));
vi.mock("@/server/actions/refunds.actions", () => ({
  cancelSubscriptionWithRefundAction: vi.fn(),
  approveManualRefundAction: vi.fn(),
  executeRazorpayRefundAction: vi.fn(),
  rejectManualRefundAction: vi.fn(),
}));

import { brandConfig } from "@/config/brand";
import { ManualRefundCard } from "@/features/admin/manual-refund-card";
import { RefundBreakdownCard } from "@/features/admin/refund-breakdown-card";
import { CheckoutSummaryCard } from "@/features/checkout/checkout-summary-card";
import { HeaderAccountMenu } from "@/features/navigation/header-account-menu";
import { WalletPassbookView } from "@/features/wallet/wallet-passbook-view";

describe("Platform Credits Wallet UI & Accessibility", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders segregated Refund vs Promo passbook, tabs, RBI banner, and zero top-up/withdraw actions with 0 axe violations", async () => {
    const { container } = render(
      <WalletPassbookView
        initialData={{
          summary: {
            walletEnabled: true,
            refundBalancePaise: 25_000,
            promoBalancePaise: 10_000,
            availableBalancePaise: 35_000,
            nextPromoExpiryAt: "2027-06-01T18:30:00.000Z",
          },
          promoExpiryDays: 180,
          transactions: [
            {
              id: "tx-1",
              direction: "credit",
              bucket: "refund",
              sourceType: "instant_refund",
              amountPaise: 25_000,
              remainingPaise: 0,
              balanceAfterPaise: 25_000,
              orderId: "ord-1",
              subscriptionId: null,
              refundId: "ref-1",
              description: "Instant refund credited for ORD-100",
              expiresAt: null,
              createdAt: "2026-12-01T10:00:00.000Z",
            },
            {
              id: "tx-2",
              direction: "debit",
              bucket: "promo",
              sourceType: "order_redemption",
              amountPaise: 5_000,
              remainingPaise: 0,
              balanceAfterPaise: 35_000,
              orderId: "ord-2",
              subscriptionId: null,
              refundId: null,
              description: "Applied credits on ORD-101",
              expiresAt: null,
              createdAt: "2026-12-02T10:00:00.000Z",
            },
          ],
        }}
      />
    );

    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain(
      `${brandConfig.name} Credits`
    );
    expect(screen.getByText("No Expiry")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /add money|top up|withdraw/i })).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: "Spent" }));
    expect(screen.getByText(/Applied credits on ORD-101/)).toBeTruthy();
    expect(screen.queryByText(/Instant refund credited for ORD-100/)).toBeNull();

    expect(await axe(container)).toHaveNoViolations();
  });

  it("toggles checkout credits and switches CTA to Place Order Using Credits when 100% covered", async () => {
    const onToggle = vi.fn();
    const breakdown = {
      subtotalPaise: 25_000,
      packagingFeePaise: 2_000,
      deliveryFeePaise: 3_000,
      discountPaise: 0,
      foodTaxPaise: 1_250,
      deliveryTaxPaise: 540,
      grandTotalPaise: 31_790,
      platformFeePaise: 3_750,
      kitchenNetPaise: 21_250,
    };

    const { container, rerender } = render(
      <CheckoutSummaryCard
        breakdown={breakdown}
        minOrderPaise={10_000}
        freeDeliveryThresholdPaise={50_000}
        canSubmit
        isSubmitting={false}
        onSubmit={vi.fn()}
        razorpayAvailable
        manualUpiAvailable
        selectedRail="razorpay"
        onRazorpayOrder={vi.fn()}
        walletBalance={{
          walletEnabled: true,
          refundBalancePaise: 35_000,
          promoBalancePaise: 5_000,
          availableBalancePaise: 40_000,
          nextPromoExpiryAt: null,
        }}
        useWalletCredits={false}
        onToggleWalletCredits={onToggle}
      />
    );

    fireEvent.click(screen.getByRole("switch", { name: `Use ${brandConfig.name} Credits` }));
    expect(onToggle).toHaveBeenCalledWith(true);

    rerender(
      <CheckoutSummaryCard
        breakdown={breakdown}
        minOrderPaise={10_000}
        freeDeliveryThresholdPaise={50_000}
        canSubmit
        isSubmitting={false}
        onSubmit={vi.fn()}
        razorpayAvailable
        manualUpiAvailable
        selectedRail="razorpay"
        onRazorpayOrder={vi.fn()}
        walletBalance={{
          walletEnabled: true,
          refundBalancePaise: 35_000,
          promoBalancePaise: 5_000,
          availableBalancePaise: 40_000,
          nextPromoExpiryAt: null,
        }}
        useWalletCredits
        onToggleWalletCredits={onToggle}
      />
    );

    expect(screen.getByRole("button", { name: "Place Order Using Credits" })).toBeTruthy();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("keeps Original Payment Source available alongside Credit to Wallet and surfaces Wallet link in account menu", async () => {
    const { container } = render(
      <div>
        <ManualRefundCard
          refund={{
            id: "ref-1",
            orderId: "ord-1",
            orderNumber: "ORD-500",
            paymentId: "pay-1",
            paymentRail: "razorpay",
            paymentUtr: null,
            razorpayPaymentId: "pay_rzp_500",
            amountPaise: 18_000,
            status: "requested",
            reasonCode: "quality_issue",
            reasonNote: "Cold food",
            createdAt: "2026-12-03T10:00:00.000Z",
          }}
          onApprove={vi.fn()}
          onReject={vi.fn()}
          onProcess={vi.fn()}
          onIssueRazorpay={vi.fn()}
          onIssueWalletRefund={vi.fn()}
        />
        <RefundBreakdownCard
          calculation={{
            mode: "mid_plan_customer",
            totalPaidPaise: 90_000,
            deductionPaise: 30_000,
            refundablePaise: 60_000,
            consumedMeals: 2,
            remainingMeals: 4,
            singleMealRatePaise: 15_000,
            formulaSummary: "Test formula",
          }}
          isManualMode={false}
          hasSelectedSubscription
          subscriptionLabel="SUB-10"
          adminNote=""
          destination="original_source"
          confirmOpen={false}
          submitting={false}
          errorMsg={null}
          onAdminNoteChange={vi.fn()}
          onDestinationChange={vi.fn()}
          onRequestConfirm={vi.fn()}
          onCancelConfirm={vi.fn()}
          onExecuteCancel={vi.fn()}
        />
        <HeaderAccountMenu isAuthenticated userName="Asha" userEmail="asha@example.com" />
      </div>
    );

    expect(screen.getByRole("button", { name: "Issue Razorpay Refund" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Credit to Wallet" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Original Payment Source (UPI / Razorpay)" })
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: `Instant ${brandConfig.name} Credits (No Expiry)` })
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /account menu/i }));
    const walletLink = screen.getByRole("link", { name: "Wallet & Credits" });
    expect(walletLink.getAttribute("href")).toBe("/wallet");

    expect(await axe(container)).toHaveNoViolations();
  });
});
