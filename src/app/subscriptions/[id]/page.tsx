// src/app/subscriptions/[id]/page.tsx
// Authenticated tiffin subscription detail page with upfront UPI QR + UTR payment and meal calendar.
import Link from "next/link";
import { notFound } from "next/navigation";

import { Badge, Button, Card, CardContent, CardHeader } from "@/components/ui";
import { routes } from "@/config/routes";
import { MobileHeaderHelpLink } from "@/features/navigation/compact-mobile-header";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { MealCalendarList } from "@/features/subscriptions/meal-calendar-list";
import { SubscriptionUpiPanel } from "@/features/subscriptions/subscription-upi-panel";
import {
  SUBSCRIPTION_STATUS_META,
  WEEKDAY_MENU_ITEMS,
  formatPlanCadenceLabel,
  getSlotCutoffPolicyText,
} from "@/features/subscriptions/types";
import { AppError } from "@/lib/errors/app-error";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { formatIstServiceDate } from "@/lib/utils/ist-format";
import { formatInrFromPaise } from "@/lib/utils/money";
import { requireAuthenticatedUser } from "@/server/auth/session";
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

  let detail: Awaited<ReturnType<typeof getCustomerSubscriptionDetail>>;
  try {
    detail = await getCustomerSubscriptionDetail(id);
  } catch (err) {
    if (err instanceof AppError && (err.code === "NOT_FOUND" || err.code === "VALIDATION_ERROR")) {
      notFound();
    }
    throw err;
  }

  const { subscription, weeklyMenu, upiInstructions } = detail;
  const subStatus = toSubStatus(subscription.status);
  const statusMeta = SUBSCRIPTION_STATUS_META[subStatus];
  const planSlot = toMealSlot(subscription.tiffin_plans?.meal_slot ?? "lunch");
  const serviceDays =
    subscription.tiffin_plans?.service_days === "weekdays_6d" ? "weekdays_6d" : "everyday";
  const showSundayMenu = serviceDays === "everyday" || Boolean(weeklyMenu.sun);
  const referenceMenuItems = showSundayMenu
    ? WEEKDAY_MENU_ITEMS
    : WEEKDAY_MENU_ITEMS.filter((item) => item.key !== "sun");
  const serverNowIso = new Date().toISOString();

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
      <div className="flex flex-wrap items-center justify-end gap-2 lg:justify-between">
        <Button asChild variant="ghost" size="md" className="hidden px-2 lg:inline-flex">
          <Link href={routes.customer.subscriptions}>← Your tiffins</Link>
        </Button>
        <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
      </div>

      <Card>
        <CardHeader className="space-y-1">
          <p className="text-text-secondary font-mono text-xs">
            {subscription.subscription_number}
          </p>
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h1 className="font-display text-text-primary text-2xl font-bold">
              {subscription.tiffin_plans?.name ?? "Tiffin Subscription"}
            </h1>
            <span className="font-display text-text-primary text-xl font-bold">
              {formatInrFromPaise(subscription.total_paise)}
            </span>
          </div>
          <p className="text-text-secondary text-sm">
            Prepared by{" "}
            {subscription.kitchens ? (
              <Link
                href={routes.public.kitchen(subscription.kitchens.slug)}
                className="text-primary font-medium hover:underline"
              >
                {subscription.kitchens.display_name}
              </Link>
            ) : (
              "Home kitchen"
            )}{" "}
            · Starts {formatIstServiceDate(subscription.start_date)}
          </p>
        </CardHeader>

        <CardContent className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          <div className="border-border-subtle bg-surface-muted rounded-[var(--radius-md)] border p-3">
            <p className="text-text-secondary">Meal credits</p>
            <p className="text-text-primary mt-0.5 text-sm font-semibold">
              {subscription.remaining_credits} / {subscription.total_credits} meals ·{" "}
              {formatPlanCadenceLabel(serviceDays)}
            </p>
          </div>
          <div className="border-border-subtle bg-surface-muted rounded-[var(--radius-md)] border p-3">
            <p className="text-text-secondary">Cut-off &amp; validity</p>
            <p className="text-text-primary mt-0.5 text-sm font-semibold">
              Skip by{" "}
              {getSlotCutoffPolicyText(planSlot, subscription.tiffin_plans?.cutoff_time_ist)} ·
              Valid until {formatIstServiceDate(subscription.valid_until)}
            </p>
          </div>
          <div className="border-border-subtle bg-surface-muted rounded-[var(--radius-md)] border p-3">
            <p className="text-text-secondary">Delivery address</p>
            <p className="text-text-primary mt-0.5 text-sm font-semibold">
              {subscription.addresses
                ? `${subscription.addresses.label} (${subscription.addresses.pincode})`
                : "Saved address"}
            </p>
          </div>
        </CardContent>
      </Card>

      <SubscriptionUpiPanel
        subscriptionId={subscription.id}
        subscriptionNumber={subscription.subscription_number}
        status={subStatus}
        amountPaise={subscription.total_paise}
        merchantVpa={upiInstructions.merchantVpa}
        merchantPayeeName={upiInstructions.merchantPayeeName}
        submittedUtr={subscription.upi_utr}
        adminNote={subscription.admin_note}
      />

      <MealCalendarList
        subscriptionId={subscription.id}
        subscriptionStatus={subStatus}
        weeklyMenu={weeklyMenu}
        serverNowIso={serverNowIso}
        skipsUsed={subscription.skips_used}
        maxSkips={subscription.max_skips}
        validUntil={subscription.valid_until}
        serviceDays={serviceDays}
        mealDays={subscription.mealDays.map((day) => ({
          id: day.id,
          serviceDate: day.service_date,
          mealSlot: toMealSlot(day.meal_slot),
          status: toDayStatus(day.status),
          cutoffAt: day.cutoff_at,
          skippedAt: day.skipped_at,
        }))}
      />

      <section
        aria-labelledby="sub-weekly-menu-heading"
        className="border-border-subtle bg-surface rounded-[var(--card-radius)] border p-5"
      >
        <h2
          id="sub-weekly-menu-heading"
          className="font-display text-text-primary text-base font-bold"
        >
          {showSundayMenu ? "Mon–Sun Rotating Menu Reference" : "Mon–Sat Rotating Menu Reference"}
        </h2>
        <dl className="mt-3 grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
          {referenceMenuItems.map(({ key, fullLabel }) => (
            <div
              key={key}
              className="border-border-subtle bg-surface-muted rounded-[var(--radius-md)] border p-3"
            >
              <dt className="text-text-primary font-semibold">{fullLabel}</dt>
              <dd className="text-text-secondary mt-0.5 leading-relaxed">
                {weeklyMenu[key] ?? "Chef's Sunday Special"}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </AuthenticatedMarketplaceShell>
  );
}
