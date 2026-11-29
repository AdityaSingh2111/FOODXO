// src/features/subscriptions/types.ts
// Client-safe TypeScript interfaces, status badge metadata, and weekday constants for tiffin subscriptions.
import type {
  SubscriptionMealDayStatus,
  TiffinDietaryType,
  TiffinMealSlot,
  TiffinPlanType,
  TiffinSubscriptionStatus,
  WeekdayMenuKey,
  WeeklyMenu,
} from "@/lib/validation";

export interface TiffinPlanCardItem {
  readonly id: string;
  readonly kitchenId: string;
  readonly name: string;
  readonly planType: TiffinPlanType;
  readonly mealSlot: TiffinMealSlot;
  readonly dietaryType: TiffinDietaryType;
  readonly mealCredits: number;
  readonly pricePaise: number;
  readonly cutoffTimeIst: string;
  readonly weeklyMenu: WeeklyMenu;
}

export interface CustomerAddressOption {
  readonly id: string;
  readonly label: string;
  readonly line1: string;
  readonly pincode: string;
  readonly isDefault: boolean;
}

export interface SubscriptionMealDayView {
  readonly id: string;
  readonly serviceDate: string;
  readonly mealSlot: TiffinMealSlot;
  readonly status: SubscriptionMealDayStatus;
  readonly cutoffAt: string;
  readonly skippedAt: string | null;
}

export interface AdminPendingSubscriptionItem {
  readonly id: string;
  readonly subscriptionNumber: string;
  readonly totalPaise: number;
  readonly totalCredits: number;
  readonly startDate: string;
  readonly upiUtr: string | null;
  readonly paymentSubmittedAt: string | null;
  readonly customerName: string;
  readonly kitchenName: string;
  readonly planName: string;
}

export const PLAN_TIER_LABELS: Record<TiffinPlanType, string> = {
  trial_3d: "3-Day Trial",
  weekly_6d: "Weekly 6-Meal",
  monthly_24d: "Monthly 24-Meal",
};

export const WEEKDAY_MENU_ITEMS: ReadonlyArray<{
  readonly key: WeekdayMenuKey;
  readonly shortLabel: string;
  readonly fullLabel: string;
}> = [
  { key: "mon", shortLabel: "Mon", fullLabel: "Monday" },
  { key: "tue", shortLabel: "Tue", fullLabel: "Tuesday" },
  { key: "wed", shortLabel: "Wed", fullLabel: "Wednesday" },
  { key: "thu", shortLabel: "Thu", fullLabel: "Thursday" },
  { key: "fri", shortLabel: "Fri", fullLabel: "Friday" },
  { key: "sat", shortLabel: "Sat", fullLabel: "Saturday" },
];

export const SUBSCRIPTION_STATUS_META: Record<
  TiffinSubscriptionStatus,
  {
    readonly label: string;
    readonly variant: "neutral" | "success" | "warning" | "danger" | "info" | "accent";
  }
> = {
  awaiting_payment: { label: "Awaiting UPI payment", variant: "warning" },
  payment_submitted: { label: "UTR pending verification", variant: "info" },
  active: { label: "Active plan", variant: "success" },
  paused: { label: "Paused", variant: "neutral" },
  completed: { label: "Completed", variant: "neutral" },
  cancelled: { label: "Cancelled", variant: "danger" },
};
