// src/lib/domain/growth.types.ts
// Client-safe TypeScript contracts for kitchen reviews, favorites, promos, referrals, and reorder previews.
import type { DietaryType } from "@/lib/validation/catalog.schema";

export interface PublicKitchenReviewView {
  readonly id: string;
  readonly rating: number;
  readonly tags: readonly string[];
  readonly comment: string | null;
  readonly chefReply: string | null;
  readonly chefRepliedAt: string | null;
  readonly createdAt: string;
  readonly reviewerName: string;
  readonly isHidden?: boolean | undefined;
}

export interface PromoPreviewResult {
  readonly code: string;
  readonly title: string;
  readonly discountPaise: number;
}

export interface AdminPromoView {
  readonly id: string;
  readonly code: string;
  readonly title: string;
  readonly description: string | null;
  readonly discountType: "flat_paise" | "percent_bps";
  readonly discountValue: number;
  readonly maxDiscountPaise: number | null;
  readonly minOrderPaise: number;
  readonly firstOrderOnly: boolean;
  readonly maxTotalRedemptions: number | null;
  readonly maxPerUser: number;
  readonly redemptionCount: number;
  readonly startsAt: string;
  readonly endsAt: string | null;
  readonly isActive: boolean;
  readonly createdAt: string;
}

export interface UserReferralSnapshot {
  readonly referralCode: string;
  readonly hasClaimedReferral: boolean;
  readonly claimedCode: string | null;
  readonly claimedStatus: "pending" | "rewarded" | "rejected" | null;
  readonly totalInvitedCount: number;
  readonly rewardedCount: number;
  readonly rewardPaise: number;
  readonly minQualifyingOrderPaise: number;
  readonly earnedPromoCodes: readonly {
    readonly code: string;
    readonly discountPaise: number;
    readonly isActive: boolean;
    readonly redemptionCount: number;
  }[];
}

export interface ReorderVerifiedItem {
  readonly menuScheduleItemId: string;
  readonly menuItemId: string;
  readonly name: string;
  readonly quantity: number;
  readonly unitPricePaise: number;
  readonly dietaryType: DietaryType;
  readonly maxAllowed: number;
}

export interface BuiltReorderCartResult {
  readonly kitchenId: string;
  readonly kitchenSlug: string;
  readonly kitchenName: string;
  readonly scheduleId: string;
  readonly mealSlot: string;
  readonly serviceDate: string;
  readonly availableItems: readonly ReorderVerifiedItem[];
  readonly unavailableItemNames: readonly string[];
  readonly checkoutHref: string;
}

export interface LatestReorderBannerOrder {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly kitchenId: string;
  readonly kitchenSlug: string;
  readonly kitchenName: string;
  readonly deliveredAt: string;
  readonly itemSummary: string;
  readonly items: readonly {
    readonly menuItemId: string;
    readonly name: string;
    readonly quantity: number;
  }[];
}
