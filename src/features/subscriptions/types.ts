// src/features/subscriptions/types.ts
// Client-safe TypeScript interfaces, status badge metadata, cadence helpers, and 7-day weekday constants.
import type {
  SubscriptionMealDayStatus,
  TiffinDietaryType,
  TiffinMealSlot,
  TiffinPlanType,
  TiffinServiceDays,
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
  readonly serviceDays?: TiffinServiceDays | undefined;
  readonly maxSkips?: number | undefined;
  readonly mealCredits: number;
  readonly pricePaise: number;
  readonly cutoffTimeIst: string;
  readonly weeklyMenu: WeeklyMenu;
}

export interface CustomerAddressOption {
  readonly id: string;
  readonly localityId?: string | undefined;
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

/** Formats tier badge label dynamically for 7-day everyday vs 6-day Mon-Sat plans. */
export function getPlanTierLabel(
  planType: TiffinPlanType,
  serviceDays: TiffinServiceDays = "everyday",
  mealCredits?: number
): string {
  if (planType === "trial_3d") return "3-Day Trial";
  if (planType === "weekly_6d") {
    return serviceDays === "everyday" || mealCredits === 7 ? "Weekly 7-Day" : "Weekly 6-Meal";
  }
  return serviceDays === "everyday" ? `Monthly ${mealCredits ?? 28}-Day` : "Monthly 24-Meal";
}

/** Formats human-readable service cadence badge label. */
export function formatPlanCadenceLabel(serviceDays: TiffinServiceDays = "everyday"): string {
  return serviceDays === "weekdays_6d" ? "Mon–Sat" : "Everyday (Mon–Sun)";
}

/** Formats IST cut-off rule text per meal slot (Breakfast 8 PM prior day, Lunch 9 AM, Dinner 4 PM). */
export function getSlotCutoffPolicyText(mealSlot: TiffinMealSlot, cutoffTimeIst?: string): string {
  if (mealSlot === "breakfast") {
    return "8:00 PM IST prior day";
  }
  if (mealSlot === "dinner") {
    return cutoffTimeIst && cutoffTimeIst !== "09:00:00"
      ? `${cutoffTimeIst.slice(0, 5)} IST`
      : "4:00 PM IST";
  }
  return cutoffTimeIst === "09:00:00" || !cutoffTimeIst
    ? "9:00 AM IST"
    : `${cutoffTimeIst.slice(0, 5)} IST`;
}

export const TIFFIN_POLICY_SUMMARY =
  "Skip Breakfast by 8:00 PM prior day · Lunch by 9:00 AM · Dinner by 4:00 PM · Up to 2 skip rollovers";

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
  { key: "sun", shortLabel: "Sun", fullLabel: "Sunday" },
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
