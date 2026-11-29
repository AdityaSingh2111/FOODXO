// src/features/subscriptions/meal-calendar-list.tsx
// Interactive Mon-Sat meal delivery calendar allowing 1-tap skip or restore before IST cut-off.
"use client";

import { CalendarCheck2, FastForward, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Badge, Button, toast } from "@/components/ui";
import { formatIstDateTime, formatIstServiceDate } from "@/lib/utils/ist-format";
import { toggleMealSkipAction } from "@/server/actions/subscriptions.actions";

import type { SubscriptionMealDayView } from "./types";
import type { TiffinSubscriptionStatus, WeekdayMenuKey, WeeklyMenu } from "@/lib/validation";

export interface MealCalendarListProps {
  readonly subscriptionId: string;
  readonly subscriptionStatus: TiffinSubscriptionStatus;
  readonly mealDays: readonly SubscriptionMealDayView[];
  readonly weeklyMenu: WeeklyMenu;
  readonly serverNowIso: string;
}

const UTC_DAY_TO_MENU_KEY: Readonly<Record<number, WeekdayMenuKey | undefined>> = {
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
  return key ? weeklyMenu[key] : "Daily homestyle thali";
}

/** Lists scheduled Mon-Sat meal deliveries with cut-off validation and 1-tap Skip / Restore controls. */
export function MealCalendarList({
  subscriptionId,
  subscriptionStatus,
  mealDays,
  weeklyMenu,
  serverNowIso,
}: MealCalendarListProps) {
  const router = useRouter();
  const [pendingDayId, setPendingDayId] = useState<string | null>(null);
  const serverNowMs = Date.parse(serverNowIso);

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
    <section aria-labelledby="meal-calendar-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h2
            id="meal-calendar-heading"
            className="font-display text-text-primary text-lg font-bold"
          >
            Mon–Sat delivery calendar
          </h2>
          <p className="text-text-secondary text-xs">
            Skip before cut-off to automatically extend your plan by 1 Mon–Sat delivery day.
          </p>
        </div>
        <Badge variant="neutral" className="gap-1">
          <CalendarCheck2 aria-hidden="true" className="size-3.5" />
          <span>{mealDays.filter((d) => d.status === "scheduled").length} upcoming</span>
        </Badge>
      </div>

      <div className="space-y-2.5">
        {mealDays.map((day) => {
          const cutoffMs = Date.parse(day.cutoffAt);
          const beforeCutoff = Number.isFinite(cutoffMs) && cutoffMs > serverNowMs;
          const isSkipped = day.status === "skipped";
          const isScheduled = day.status === "scheduled";
          const canToggle =
            subscriptionStatus === "active" && (isScheduled || isSkipped) && beforeCutoff;
          const dishSummary = getDishSummaryForDate(day.serviceDate, weeklyMenu);

          return (
            <div
              key={day.id}
              data-meal-day-id={day.id}
              className="border-border-subtle bg-surface flex flex-col justify-between gap-3 rounded-[var(--card-radius)] border p-4 sm:flex-row sm:items-center"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-text-primary text-sm font-semibold">
                    {formatIstServiceDate(day.serviceDate)}
                  </p>
                  <Badge variant="neutral" className="capitalize">
                    {day.mealSlot}
                  </Badge>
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
                <p className="text-text-secondary text-xs leading-relaxed">{dishSummary}</p>
                <p className="text-text-tertiary text-[11px]">
                  Cut-off: {formatIstDateTime(day.cutoffAt)}
                </p>
              </div>

              <div className="flex shrink-0 items-center">
                {canToggle ? (
                  <Button
                    type="button"
                    size="md"
                    variant={isSkipped ? "outline" : "secondary"}
                    isLoading={pendingDayId === day.id}
                    onClick={() => void handleToggleSkip(day.id)}
                  >
                    {pendingDayId === day.id ? (
                      <span>{isSkipped ? "Restoring…" : "Skipping…"}</span>
                    ) : isSkipped ? (
                      <>
                        <RotateCcw aria-hidden="true" className="size-4" />
                        <span>Restore Meal</span>
                      </>
                    ) : (
                      <>
                        <FastForward aria-hidden="true" className="size-4" />
                        <span>Skip Meal</span>
                      </>
                    )}
                  </Button>
                ) : (isScheduled || isSkipped) && subscriptionStatus === "active" ? (
                  <span className="text-text-secondary text-xs font-medium">Cut-off passed</span>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
