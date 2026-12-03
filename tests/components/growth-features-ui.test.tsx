// @vitest-environment jsdom
// tests/components/growth-features-ui.test.tsx
// Accessibility (vitest-axe 0 violations) and interaction tests for Reviews, Favorites, Promo, Referrals, and Admin Promos.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const {
  submitReviewMock,
  replyReviewMock,
  claimReferralMock,
  createPromoMock,
  togglePromoMock,
  routerPushMock,
} = vi.hoisted(() => ({
  submitReviewMock: vi.fn(),
  replyReviewMock: vi.fn(),
  claimReferralMock: vi.fn(),
  createPromoMock: vi.fn(),
  togglePromoMock: vi.fn(),
  routerPushMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPushMock, refresh: vi.fn() }),
}));
vi.mock("@/server/actions/reviews-favorites.actions", () => ({
  submitOrderReviewAction: submitReviewMock,
  replyKitchenReviewAction: replyReviewMock,
}));
vi.mock("@/server/actions/growth.actions", () => ({
  claimReferralCodeAction: claimReferralMock,
  adminCreatePromoAction: createPromoMock,
  adminTogglePromoAction: togglePromoMock,
}));

import { AdminPromosManager } from "@/features/admin/admin-promos-manager";
import { CheckoutPromoField } from "@/features/checkout/checkout-promo-field";
import { FavoriteKitchenButton } from "@/features/discovery/favorite-kitchen-button";
import { KitchenReviewsSection } from "@/features/discovery/kitchen-reviews-section";
import { OrderReviewCard } from "@/features/orders/order-review-card";
import { ReorderBanner } from "@/features/orders/reorder-banner";
import { ReferralCard } from "@/features/settings/referral-card";

const ORDER_ID = "11111111-1111-4111-8111-111111111111";
const KITCHEN_ID = "22222222-2222-4222-8222-222222222222";

describe("Prompt 31-G Growth UI components & vitest-axe WCAG compliance", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("renders OrderReviewCard & KitchenReviewsSection cleanly, submits review, and passes axe", async () => {
    submitReviewMock.mockResolvedValue({
      ok: true,
      data: {
        id: "rev-1",
        rating: 4,
        tags: ["Home-style Taste"],
        comment: "Warm phulkas!",
        chef_reply: null,
      },
    });

    const { container } = render(
      <main>
        <h1>Order Details</h1>
        <h2 className="sr-only">Order feedback</h2>
        <OrderReviewCard orderId={ORDER_ID} kitchenName="Annapurna Rasoi" initialReview={null} />
        <KitchenReviewsSection
          avgRating={4.8}
          reviewCount={12}
          reliabilityScore={98}
          reviews={[
            {
              id: "rev-0",
              reviewerName: "Asha S.",
              rating: 5,
              tags: ["On-Time"],
              comment: "Delicious thali.",
              chefReply: "Thank you!",
              chefRepliedAt: "2026-12-03T10:00:00Z",
              createdAt: "2026-12-03T09:00:00Z",
            },
          ]}
        />
      </main>
    );

    expect(await axe(container)).toHaveNoViolations();
    fireEvent.click(screen.getByRole("radio", { name: "4 stars" }));
    fireEvent.click(screen.getByRole("button", { name: "Home-style Taste" }));
    fireEvent.change(screen.getByLabelText("Short note (Optional)"), {
      target: { value: "Warm phulkas!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit Verified Review" }));

    await waitFor(() => {
      expect(submitReviewMock).toHaveBeenCalledWith({
        orderId: ORDER_ID,
        rating: 4,
        tags: ["Home-style Taste"],
        comment: "Warm phulkas!",
      });
    });
    expect(screen.getByTestId("order-review-submitted")).toBeInTheDocument();
  });

  it("renders FavoriteKitchenButton with aria-pressed & login redirect, plus CheckoutPromoField & ReorderBanner with 0 axe violations", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ code: "WELCOME50", title: "₹50 Off", discountPaise: 5000 }),
      })
    );
    const onApplyMock = vi.fn();

    const { container } = render(
      <main>
        <h1>Discover Kitchens</h1>
        <ReorderBanner
          latestOrder={{
            orderId: ORDER_ID,
            orderNumber: "ORD-77",
            kitchenId: KITCHEN_ID,
            kitchenName: "Annapurna Rasoi",
            kitchenSlug: "annapurna-rasoi",
            deliveredAt: "2026-12-03T10:00:00Z",
            itemSummary: "Rajma Chawal ×1",
            items: [{ menuItemId: "m-1", name: "Rajma Chawal", quantity: 1 }],
          }}
        />
        <FavoriteKitchenButton
          kitchenId={KITCHEN_ID}
          initialFavorited={false}
          isAuthenticated={false}
        />
        <CheckoutPromoField
          kitchenId={KITCHEN_ID}
          subtotalPaise={25000}
          appliedPromo={null}
          onApply={onApplyMock}
          onRemove={vi.fn()}
        />
      </main>
    );

    expect(await axe(container)).toHaveNoViolations();
    const favBtn = screen.getByTestId("favorite-kitchen-button");
    expect(favBtn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(favBtn);
    expect(routerPushMock).toHaveBeenCalledWith(expect.stringContaining("/auth/login"));

    fireEvent.change(screen.getByLabelText("Have a promo or referral code?"), {
      target: { value: "WELCOME50" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => {
      expect(onApplyMock).toHaveBeenCalledWith({
        code: "WELCOME50",
        title: "₹50 Off",
        discountPaise: 5000,
      });
    });
  });

  it("renders ReferralCard and AdminPromosManager with 0 axe violations and working claim/create flows", async () => {
    claimReferralMock.mockResolvedValue({
      ok: true,
      data: { referralCode: "REFBEST7", status: "pending" },
    });
    createPromoMock.mockResolvedValue({
      ok: true,
      data: {
        id: "p-1",
        code: "TIFFIN75",
        title: "₹75 off first tiffin",
        description: null,
        discountType: "flat_paise",
        discountValue: 7500,
        maxDiscountPaise: null,
        minOrderPaise: 19900,
        firstOrderOnly: true,
        maxTotalRedemptions: 100,
        maxPerUser: 1,
        redemptionCount: 0,
        startsAt: "2026-12-03T00:00:00Z",
        endsAt: null,
        isActive: true,
        createdAt: "2026-12-03T10:00:00Z",
      },
    });

    const { container } = render(
      <main>
        <h1>Growth Controls</h1>
        <h2 className="sr-only">Referrals and Promo Administration</h2>
        <ReferralCard
          snapshot={{
            referralCode: "REFME123",
            hasClaimedReferral: false,
            claimedCode: null,
            claimedStatus: null,
            totalInvitedCount: 2,
            rewardedCount: 1,
            rewardPaise: 10000,
            minQualifyingOrderPaise: 29900,
            earnedPromoCodes: [
              { code: "REFGIFT99", discountPaise: 10000, isActive: true, redemptionCount: 0 },
            ],
          }}
        />
        <AdminPromosManager initialPromos={[]} />
      </main>
    );

    expect(await axe(container)).toHaveNoViolations();
    fireEvent.change(screen.getByLabelText("Have a friend's referral code?"), {
      target: { value: "REFBEST7" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Claim" }));
    await waitFor(() => {
      expect(claimReferralMock).toHaveBeenCalledWith({ referralCode: "REFBEST7" });
    });

    fireEvent.change(screen.getByLabelText("Promo Code"), { target: { value: "TIFFIN75" } });
    fireEvent.change(screen.getByLabelText("Campaign Title"), {
      target: { value: "₹75 off first tiffin" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Promo" }));
    await waitFor(() => {
      expect(createPromoMock).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByText("TIFFIN75")).toBeInTheDocument();
  });
});
