// src/app/subscriptions/[id]/page.tsx
// Authenticated tiffin subscription detail route hoisting upfront UPI payment or delivery calendar.
import { notFound } from "next/navigation";

import { SsrLoadFallback } from "@/components/patterns";
import { routes } from "@/config/routes";
import { MobileHeaderHelpLink } from "@/features/navigation/compact-mobile-header";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { SubscriptionDetailContent } from "@/features/subscriptions/subscription-detail-content";
import { SUBSCRIPTION_STATUS_META } from "@/features/subscriptions/types";
import { AppError } from "@/lib/errors/app-error";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { logSafeSsrWarning } from "@/server/auth/safe-ssr-load";
import { requireAuthenticatedUser } from "@/server/auth/session";
import { getPaymentGatewayAvailability } from "@/server/domains/payments/razorpay-checkout.service";
import { getCustomerSubscriptionDetail } from "@/server/domains/subscriptions/subscriptions.service";

import type {
  SubscriptionMealDayStatus,
  TiffinMealSlot,
  TiffinSubscriptionStatus,
} from "@/lib/validation";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Tiffin Subscription Details",
  description: "Submit upfront UPI payment UTR and manage your 7-day tiffin meal schedule.",
  canonicalPath: routes.customer.subscriptions,
  noIndex: true,
});

function toSubStatus(raw: string): TiffinSubscriptionStatus {
  return raw in SUBSCRIPTION_STATUS_META ? (raw as TiffinSubscriptionStatus) : "awaiting_payment";
}

function toDayStatus(raw: string): SubscriptionMealDayStatus {
  if (raw === "skipped" || raw === "delivered" || raw === "cancelled") return raw;
  return "scheduled";
}

function toMealSlot(raw: string): TiffinMealSlot {
  return raw === "breakfast" || raw === "dinner" ? raw : "lunch";
}

/** Detailed subscription view with UPI QR payment workflow and interactive meal-skip calendar. */
export default async function SubscriptionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requireAuthenticatedUser(routes.customer.subscriptionDetail(id));

  let detail: Awaited<ReturnType<typeof getCustomerSubscriptionDetail>> | null = null;
  let gateway: Awaited<ReturnType<typeof getPaymentGatewayAvailability>> = {
    razorpayAvailable: false,
    manualUpiAvailable: true,
    keyId: null,
  };
  let loadErrorKind: "forbidden" | "unavailable" | null = null;
  try {
    [detail, gateway] = await Promise.all([
      getCustomerSubscriptionDetail(id),
      getPaymentGatewayAvailability().catch(() => ({
        razorpayAvailable: false,
        manualUpiAvailable: true,
        keyId: null,
      })),
    ]);
  } catch (err) {
    if (err instanceof AppError && (err.code === "NOT_FOUND" || err.code === "VALIDATION_ERROR")) {
      notFound();
    }
    logSafeSsrWarning("subscription.detail", err);
    loadErrorKind =
      err instanceof AppError && err.code === "FORBIDDEN" ? "forbidden" : "unavailable";
  }

  if (!detail || loadErrorKind) {
    return (
      <AuthenticatedMarketplaceShell
        chromeMode="transactional"
        mobileHeader={{
          title: "Subscription",
          backHref: routes.customer.subscriptions,
          backLabel: "Back to My Tiffins",
          showAccount: false,
          rightSlot: <MobileHeaderHelpLink />,
        }}
      >
        <SsrLoadFallback
          kind={loadErrorKind ?? "unavailable"}
          title="Unable to load tiffin subscription"
          description="We could not retrieve this tiffin subscription right now. Please try again."
          homeHref={routes.customer.subscriptions}
          homeLabel="Back to My Tiffins"
        />
      </AuthenticatedMarketplaceShell>
    );
  }

  const { subscription, weeklyMenu, upiInstructions } = detail;
  const subStatus = toSubStatus(subscription.status);
  const planSlot = toMealSlot(subscription.tiffin_plans?.meal_slot ?? "lunch");
  const serviceDays =
    subscription.tiffin_plans?.service_days === "weekdays_6d" ? "weekdays_6d" : "everyday";

  return (
    <AuthenticatedMarketplaceShell
      chromeMode="transactional"
      mobileHeader={{
        title: subscription.subscription_number,
        backHref: routes.customer.subscriptions,
        backLabel: "Back to My Tiffins",
        showAccount: false,
        rightSlot: <MobileHeaderHelpLink />,
      }}
    >
      <SubscriptionDetailContent
        subscriptionId={subscription.id}
        subscriptionNumber={subscription.subscription_number}
        status={subStatus}
        planName={subscription.tiffin_plans?.name ?? "Tiffin Subscription"}
        planSlot={planSlot}
        cutoffTimeIst={subscription.tiffin_plans?.cutoff_time_ist}
        serviceDays={serviceDays}
        totalPaise={subscription.total_paise}
        startDate={subscription.start_date}
        validUntil={subscription.valid_until}
        remainingCredits={subscription.remaining_credits}
        totalCredits={subscription.total_credits}
        skipsUsed={subscription.skips_used}
        maxSkips={subscription.max_skips}
        upiUtr={subscription.upi_utr}
        adminNote={subscription.admin_note}
        kitchen={
          subscription.kitchens
            ? {
                slug: subscription.kitchens.slug,
                displayName: subscription.kitchens.display_name,
              }
            : null
        }
        address={
          subscription.addresses
            ? {
                label: subscription.addresses.label,
                pincode: subscription.addresses.pincode,
              }
            : null
        }
        weeklyMenu={weeklyMenu}
        upiInstructions={upiInstructions}
        serverNowIso={new Date().toISOString()}
        paymentAvailability={{
          razorpayAvailable: gateway.razorpayAvailable,
          manualUpiAvailable: gateway.manualUpiAvailable,
        }}
        mealDays={subscription.mealDays.map((day) => ({
          id: day.id,
          serviceDate: day.service_date,
          mealSlot: toMealSlot(day.meal_slot),
          status: toDayStatus(day.status),
          cutoffAt: day.cutoff_at,
          skippedAt: day.skipped_at,
        }))}
      />
    </AuthenticatedMarketplaceShell>
  );
}
