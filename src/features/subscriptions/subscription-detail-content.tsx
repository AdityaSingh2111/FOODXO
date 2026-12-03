// src/features/subscriptions/subscription-detail-content.tsx
// Compact tiffin subscription detail view hoisting active payment/calendar above collapsed 7-day menu reference.
import Link from "next/link";

import { ResponsiveDetailsDisclosure } from "@/components/patterns";
import { Badge, Button, Card } from "@/components/ui";
import { routes } from "@/config/routes";
import { MealCalendarList } from "@/features/subscriptions/meal-calendar-list";
import { SubscriptionPaymentSection } from "@/features/subscriptions/subscription-payment-section";
import {
  SUBSCRIPTION_STATUS_META,
  WEEKDAY_MENU_ITEMS,
  formatPlanCadenceLabel,
  getSlotCutoffPolicyText,
} from "@/features/subscriptions/types";
import { formatIstServiceDate } from "@/lib/utils/ist-format";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { SubscriptionMealDayView } from "@/features/subscriptions/types";
import type {
  TiffinMealSlot,
  TiffinServiceDays,
  TiffinSubscriptionStatus,
  WeeklyMenu,
} from "@/lib/validation";

export interface SubscriptionDetailContentProps {
  readonly subscriptionId: string;
  readonly subscriptionNumber: string;
  readonly status: TiffinSubscriptionStatus;
  readonly planName: string;
  readonly planSlot: TiffinMealSlot;
  readonly cutoffTimeIst?: string | null | undefined;
  readonly serviceDays: TiffinServiceDays;
  readonly totalPaise: number;
  readonly startDate: string;
  readonly validUntil: string;
  readonly remainingCredits: number;
  readonly totalCredits: number;
  readonly skipsUsed: number;
  readonly maxSkips: number;
  readonly upiUtr: string | null;
  readonly adminNote: string | null;
  readonly kitchen: { readonly slug: string; readonly displayName: string } | null;
  readonly address: { readonly label: string; readonly pincode: string } | null;
  readonly weeklyMenu: WeeklyMenu;
  readonly mealDays: readonly SubscriptionMealDayView[];
  readonly upiInstructions: {
    readonly merchantVpa: string | null;
    readonly merchantPayeeName: string | null;
  };
  readonly serverNowIso: string;
  readonly paymentAvailability?: {
    readonly razorpayAvailable: boolean;
    readonly manualUpiAvailable: boolean;
  };
}

/**
 * Renders `/subscriptions/[id]` with a single compact summary card, hoisted payment/calendar action,
 * and collapsible `<details>` 7-day rotating menu reference below `640px`.
 */
export function SubscriptionDetailContent(props: SubscriptionDetailContentProps) {
  const statusMeta = SUBSCRIPTION_STATUS_META[props.status];
  const remainingSkips = Math.max(0, props.maxSkips - props.skipsUsed);
  const isPaymentPending =
    props.status === "awaiting_payment" || props.status === "payment_submitted";
  const showSundayMenu = props.serviceDays === "everyday" || Boolean(props.weeklyMenu.sun);
  const referenceMenuItems = showSundayMenu
    ? WEEKDAY_MENU_ITEMS
    : WEEKDAY_MENU_ITEMS.filter((item) => item.key !== "sun");

  const upiPanel = (
    <SubscriptionPaymentSection
      subscriptionId={props.subscriptionId}
      subscriptionNumber={props.subscriptionNumber}
      status={props.status}
      amountPaise={props.totalPaise}
      merchantVpa={props.upiInstructions.merchantVpa}
      merchantPayeeName={props.upiInstructions.merchantPayeeName}
      submittedUtr={props.upiUtr}
      adminNote={props.adminNote}
      razorpayAvailable={props.paymentAvailability?.razorpayAvailable ?? false}
      manualUpiAvailable={props.paymentAvailability?.manualUpiAvailable ?? true}
    />
  );

  const calendarList = (
    <MealCalendarList
      subscriptionId={props.subscriptionId}
      subscriptionStatus={props.status}
      weeklyMenu={props.weeklyMenu}
      serverNowIso={props.serverNowIso}
      skipsUsed={props.skipsUsed}
      maxSkips={props.maxSkips}
      validUntil={props.validUntil}
      serviceDays={props.serviceDays}
      mealDays={props.mealDays}
    />
  );

  return (
    <div>
      <div className="hidden lg:mb-5 lg:flex lg:items-center lg:justify-between lg:gap-2">
        <Button asChild variant="ghost" size="md" className="px-2">
          <Link href={routes.customer.subscriptions}>← Your tiffins</Link>
        </Button>
        <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
      </div>

      <div className="space-y-3 sm:space-y-5">
        <Card className="px-3.5 py-2.5 sm:p-5">
          <div className="space-y-1 sm:space-y-2">
            <p className="text-text-secondary hidden font-mono text-xs sm:block">
              {props.subscriptionNumber}
            </p>
            <div className="flex items-start justify-between gap-2">
              <h1 className="font-display text-text-primary min-w-0 truncate text-lg font-bold tracking-tight sm:text-2xl">
                {props.planName}
              </h1>
              <div className="flex shrink-0 items-center gap-2">
                <Badge variant={statusMeta.variant} className="lg:hidden">
                  {statusMeta.label}
                </Badge>
                <span className="font-display tabular-nums-currency text-text-primary text-base font-bold sm:text-xl">
                  {formatInrFromPaise(props.totalPaise)}
                </span>
              </div>
            </div>

            <p className="text-text-secondary truncate text-xs sm:text-sm">
              {props.kitchen ? (
                <Link
                  href={routes.public.kitchen(props.kitchen.slug)}
                  className="text-primary font-medium hover:underline"
                >
                  {props.kitchen.displayName}
                </Link>
              ) : (
                "Home kitchen"
              )}
              <span> · {formatPlanCadenceLabel(props.serviceDays)}</span>
              <span className="hidden sm:inline">
                {" "}
                · Starts {formatIstServiceDate(props.startDate)}
                {props.address ? ` · ${props.address.label} (${props.address.pincode})` : ""}
              </span>
            </p>

            <p className="text-text-primary tabular-nums-currency flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-semibold">
              <span>
                {props.remainingCredits} / {props.totalCredits} meals left
              </span>
              <span aria-hidden="true">·</span>
              <span>{remainingSkips} skips left</span>
              <span aria-hidden="true">·</span>
              <span>Valid till {formatIstServiceDate(props.validUntil)}</span>
              <span className="text-text-secondary hidden font-normal sm:inline">
                {" "}
                · Skip by{" "}
                {getSlotCutoffPolicyText(props.planSlot, props.cutoffTimeIst ?? undefined)}
              </span>
            </p>
          </div>
        </Card>

        {isPaymentPending ? (
          <>
            {upiPanel}
            {calendarList}
          </>
        ) : (
          <>
            {calendarList}
            {upiPanel}
          </>
        )}

        <section aria-labelledby="sub-weekly-menu-heading">
          <ResponsiveDetailsDisclosure
            summary={showSundayMenu ? "View Mon–Sun rotating menu" : "View Mon–Sat rotating menu"}
            className="sm:border-border-subtle sm:bg-surface sm:rounded-[var(--card-radius)] sm:border sm:p-5"
          >
            <h2
              id="sub-weekly-menu-heading"
              className="font-display text-text-primary text-base font-bold"
            >
              {showSundayMenu
                ? "Mon–Sun Rotating Menu Reference"
                : "Mon–Sat Rotating Menu Reference"}
            </h2>
            <dl className="mt-2.5 grid grid-cols-1 gap-2.5 text-xs sm:mt-3 sm:grid-cols-2">
              {referenceMenuItems.map(({ key, fullLabel }) => (
                <div
                  key={key}
                  className="border-border-subtle bg-surface-muted rounded-[var(--radius-md)] border p-3"
                >
                  <dt className="text-text-primary font-semibold">{fullLabel}</dt>
                  <dd className="text-text-secondary mt-0.5 leading-relaxed">
                    {props.weeklyMenu[key] ?? "Chef's Sunday Special"}
                  </dd>
                </div>
              ))}
            </dl>
          </ResponsiveDetailsDisclosure>
        </section>
      </div>
    </div>
  );
}
