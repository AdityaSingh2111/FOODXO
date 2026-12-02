// src/features/subscriptions/meal-calendar-list.tsx
// Interactive 7-day meal delivery calendar enforcing IST cut-off and remaining skip rollover allowance.
"use client";

import { CalendarCheck2, FastForward, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Badge, Button, toast } from "@/components/ui";
import { formatIstDateTime, formatIstServiceDate } from "@/lib/utils/ist-format";
import { toggleMealSkipAction } from "@/server/actions/subscriptions.actions";

import { formatPlanCadenceLabel } from "./types";

import type { SubscriptionMealDayView } from "./types";
import type {
  TiffinServiceDays,
  TiffinSubscriptionStatus,
  WeekdayMenuKey,
  WeeklyMenu,
} from "@/lib/validation";

export interface MealCalendarListProps {
  readonly subscriptionId: string;
  readonly subscriptionStatus: TiffinSubscriptionStatus;
  readonly mealDays: readonly SubscriptionMealDayView[];
  readonly weeklyMenu: WeeklyMenu;
  readonly serverNowIso: string;
  readonly skipsUsed?: number | undefined;
  readonly maxSkips?: number | undefined;
  readonly validUntil?: string | null | undefined;
  readonly serviceDays?: TiffinServiceDays | undefined;
}

const UTC_DAY_TO_MENU_KEY: Readonly<Record<number, WeekdayMenuKey | undefined>> = {
  0: "sun",
  1: "mon",
  2: "tue",
  3: "wed",
  4: "thu",
  5: "fri",
  6: "sat",
};

function getDishSummaryForDate(serviceDate: string, weeklyMenu: WeeklyMenu): string {
  const utcDay = new Date(`${serviceDate}T00:00:00Z`).getUTCDay();
  const key = UTC_DAY_TO_MENU_KEY[utcDay];
  return (key && weeklyMenu[key]) || "Daily homestyle thali";
}

/** Lists scheduled meal deliveries with cut-off validation, skip cap indicator, and Skip / Restore actions. */
export function MealCalendarList({
  subscriptionId,
  subscriptionStatus,
  mealDays,
  weeklyMenu,
  serverNowIso,
  skipsUsed = 0,
  maxSkips = 2,
  validUntil,
  serviceDays = "everyday",
}: MealCalendarListProps) {
  const router = useRouter();
  const [pendingDayId, setPendingDayId] = useState<string | null>(null);
  const serverNowMs = Date.parse(serverNowIso);
  const remainingSkips = Math.max(0, maxSkips - skipsUsed);
  const skipLimitReached = skipsUsed >= maxSkips;

  async function handleToggleSkip(mealDayId: string) {
    setPendingDayId(mealDayId);
    try {
      const result = await toggleMealSkipAction({ mealDayId }, subscriptionId);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }

      if (result.data.new_status === "skipped") {
        toast.success(
          result.data.rollover_service_date
            ? `Meal skipped. Rolled over to ${formatIstServiceDate(result.data.rollover_service_date)}.`
            : "Meal skipped and rolled over."
        );
      } else {
        toast.success("Meal restored to your schedule.");
      }
      router.refresh();
    } catch {
      toast.error("Could not update meal schedule right now.");
    } finally {
      setPendingDayId(null);
    }
  }

  return (
    <section aria-labelledby="meal-calendar-heading" className="space-y-2.5 sm:space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
        <div className="space-y-0.5">
          <h2
            id="meal-calendar-heading"
            className="font-display text-text-primary text-lg font-bold"
          >
            {formatPlanCadenceLabel(serviceDays)} delivery calendar
          </h2>
          <p className="text-text-secondary text-xs">
            Skip before cut-off to extend your plan by 1 delivery day
            {validUntil ? ` (valid until ${formatIstServiceDate(validUntil)})` : ""}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant={skipLimitReached ? "warning" : "neutral"}
            data-testid="skip-allowance-badge"
          >
            {remainingSkips} of {maxSkips} skips remaining
          </Badge>
          <Badge variant="neutral" className="gap-1">
            <CalendarCheck2 aria-hidden="true" className="size-3.5" />
            <span>{mealDays.filter((d) => d.status === "scheduled").length} upcoming</span>
          </Badge>
        </div>
      </div>

      <div className="divide-border-subtle/70 border-border-subtle bg-surface divide-y overflow-hidden rounded-[var(--card-radius)] border shadow-[var(--shadow-sm)]">
        {mealDays.map((day) => {
          const cutoffMs = Date.parse(day.cutoffAt);
          const beforeCutoff = Number.isFinite(cutoffMs) && cutoffMs > serverNowMs;
          const isSkipped = day.status === "skipped";
          const isScheduled = day.status === "scheduled";
          const isActiveActionable = subscriptionStatus === "active" && (isScheduled || isSkipped);
          const dishSummary = getDishSummaryForDate(day.serviceDate, weeklyMenu);

          return (
            <div
              key={day.id}
              data-meal-day-id={day.id}
              className="flex flex-col justify-between gap-2.5 px-4 py-3 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-text-primary text-sm font-semibold">
                    {formatIstServiceDate(day.serviceDate)}
                  </p>
                  <span className="text-text-secondary text-xs capitalize">· {day.mealSlot}</span>
                  {isScheduled ? (
                    <Badge variant="accent">Scheduled</Badge>
                  ) : isSkipped ? (
                    <Badge variant="warning">Skipped · Rolled Over</Badge>
                  ) : day.status === "delivered" ? (
                    <Badge variant="success">Delivered</Badge>
                  ) : (
                    <Badge variant="danger">Cancelled</Badge>
                  )}
                </div>
                <p className="text-text-secondary truncate text-xs">
                  {dishSummary} · Cut-off {formatIstDateTime(day.cutoffAt)}
                </p>
              </div>

              <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
                {!isActiveActionable ? null : !beforeCutoff ? (
                  <span className="text-text-secondary text-xs font-medium">Cut-off passed</span>
                ) : isSkipped ? (
                  <Button
                    type="button"
                    size="md"
                    variant="outline"
                    isLoading={pendingDayId === day.id}
                    onClick={() => void handleToggleSkip(day.id)}
                  >
                    {pendingDayId === day.id ? (
                      <span>Restoring…</span>
                    ) : (
                      <>
                        <RotateCcw aria-hidden="true" className="size-4" />
                        <span>Restore Meal</span>
                      </>
                    )}
                  </Button>
                ) : (
                  <>
                    <Button
                      type="button"
                      size="md"
                      variant="secondary"
                      disabled={skipLimitReached}
                      aria-disabled={skipLimitReached}
                      title={skipLimitReached ? "Maximum skip rollovers used" : undefined}
                      isLoading={pendingDayId === day.id}
                      onClick={() => void handleToggleSkip(day.id)}
                    >
                      {pendingDayId === day.id ? (
                        <span>Skipping…</span>
                      ) : (
                        <>
                          <FastForward aria-hidden="true" className="size-4" />
                          <span>Skip Meal</span>
                        </>
                      )}
                    </Button>
                    {skipLimitReached ? (
                      <span className="text-text-secondary text-[11px] font-medium">
                        Skip limit reached
                      </span>
                    ) : null}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
