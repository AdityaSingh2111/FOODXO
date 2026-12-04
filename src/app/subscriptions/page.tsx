// src/app/subscriptions/page.tsx
// Authenticated customer hub listing tiffin subscriptions via SubscriptionsHubContent.
import { SsrLoadFallback } from "@/components/patterns";
import { routes } from "@/config/routes";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { SubscriptionsHubContent } from "@/features/subscriptions/subscriptions-hub-content";
import { PLAN_TIER_LABELS, SUBSCRIPTION_STATUS_META } from "@/features/subscriptions/types";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { loadProtectedSsr } from "@/server/auth/safe-ssr-load";
import { requireAuthenticatedUser } from "@/server/auth/session";
import { listCustomerSubscriptionsForCurrentUser } from "@/server/domains/subscriptions/subscriptions.service";

import type { TiffinMealSlot, TiffinPlanType, TiffinSubscriptionStatus } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Your Tiffin Subscriptions",
  description:
    "Manage daily 7-day Breakfast, Lunch & Dinner tiffin plans, UPI payments, and skip rollovers.",
  canonicalPath: routes.customer.subscriptions,
  noIndex: true,
});

function toStatus(raw: string): TiffinSubscriptionStatus {
  return raw in SUBSCRIPTION_STATUS_META ? (raw as TiffinSubscriptionStatus) : "awaiting_payment";
}

function toPlanType(raw: string | undefined): TiffinPlanType {
  return raw && raw in PLAN_TIER_LABELS ? (raw as TiffinPlanType) : "weekly_6d";
}

function toMealSlot(raw: string | undefined): TiffinMealSlot {
  return raw === "breakfast" || raw === "dinner" ? raw : "lunch";
}

/** Customer tiffin subscriptions list hub with credit balances and quick action links. */
export default async function CustomerSubscriptionsPage() {
  await requireAuthenticatedUser(routes.customer.subscriptions);
  const result = await loadProtectedSsr(() => listCustomerSubscriptionsForCurrentUser(), {
    context: "customer.subscriptions",
    loginNextPath: routes.customer.subscriptions,
  });

  if (!result.ok) {
    return (
      <AuthenticatedMarketplaceShell
        chromeMode="consumer-tab"
        mobileHeader={{ title: "My Tiffins", showAccount: true }}
      >
        <SsrLoadFallback
          kind={result.kind}
          title={
            result.kind === "forbidden" ? "Account access unavailable" : "Unable to load My Tiffins"
          }
          description={
            result.kind === "forbidden"
              ? "Your account profile is inactive or pending verification. Contact support if you need help."
              : "We could not load your tiffin subscriptions right now. Please try again in a moment."
          }
        />
      </AuthenticatedMarketplaceShell>
    );
  }

  const subscriptions = result.data;

  return (
    <AuthenticatedMarketplaceShell
      chromeMode="consumer-tab"
      mobileHeader={{ title: "My Tiffins", showAccount: true }}
    >
      <SubscriptionsHubContent
        subscriptions={subscriptions.map((sub) => {
          const planType = toPlanType(sub.tiffin_plans?.plan_type);
          return {
            id: sub.id,
            subscriptionNumber: sub.subscription_number,
            status: toStatus(sub.status),
            planName: sub.tiffin_plans?.name ?? PLAN_TIER_LABELS[planType],
            planType,
            mealSlot: toMealSlot(sub.tiffin_plans?.meal_slot),
            serviceDays:
              sub.tiffin_plans?.service_days === "weekdays_6d" ? "weekdays_6d" : "everyday",
            kitchenName: sub.kitchens?.display_name ?? "Home kitchen",
            remainingCredits: sub.remaining_credits,
            totalCredits: sub.total_credits,
            skipsUsed: sub.skips_used,
            maxSkips: sub.max_skips,
            validUntil: sub.valid_until,
            totalPaise: sub.total_paise,
          };
        })}
      />
    </AuthenticatedMarketplaceShell>
  );
}
