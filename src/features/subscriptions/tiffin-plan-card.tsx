// src/features/subscriptions/tiffin-plan-card.tsx
// Individual tiffin subscription plan tier card with Mon-Sun rotating weekly menu preview.
"use client";

import { Clock } from "lucide-react";

import { DietaryMark } from "@/components/patterns";
import { Badge, Button, Card, CardContent, CardFooter, CardHeader } from "@/components/ui";
import { formatInrFromPaise } from "@/lib/utils/money";

import {
  WEEKDAY_MENU_ITEMS,
  formatPlanCadenceLabel,
  getPlanTierLabel,
  getSlotCutoffPolicyText,
} from "./types";

import type { TiffinPlanCardItem } from "./types";

export interface TiffinPlanCardProps {
  readonly plan: TiffinPlanCardItem;
  readonly defaultStartDate: string;
  readonly onSubscribe: (plan: TiffinPlanCardItem) => void;
}

const WEEK_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

/** Displays a single tiffin subscription plan tier with rotating menu and Subscribe CTA. */
export function TiffinPlanCard({ plan, defaultStartDate, onSubscribe }: TiffinPlanCardProps) {
  const serviceDays = plan.serviceDays ?? "everyday";
  const maxSkips = plan.maxSkips ?? 2;
  const perMealPaise = Math.round(plan.pricePaise / plan.mealCredits);
  const showSunday = serviceDays === "everyday" || Boolean(plan.weeklyMenu.sun);
  const menuRows = showSunday
    ? WEEKDAY_MENU_ITEMS
    : WEEKDAY_MENU_ITEMS.filter((item) => item.key !== "sun");

  const parsedStart = new Date(`${defaultStartDate}T00:00:00Z`);
  const todayKey =
    WEEK_KEYS[((Number.isNaN(parsedStart.getTime()) ? 1 : parsedStart.getUTCDay()) + 6) % 7];
  const firstIdx = Math.max(
    0,
    menuRows.findIndex((item) => item.key === todayKey)
  );
  const previewRows = [
    { prefix: "Today", item: menuRows[firstIdx] },
    { prefix: "Next", item: menuRows[(firstIdx + 1) % menuRows.length] },
  ];

  return (
    <Card className="flex flex-col justify-between">
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="accent">
              {getPlanTierLabel(plan.planType, serviceDays, plan.mealCredits)}
            </Badge>
            <Badge variant="info">{formatPlanCadenceLabel(serviceDays)}</Badge>
          </div>
          <div className="flex items-center gap-1.5">
            <DietaryMark dietaryType={plan.dietaryType} size="sm" />
            <span className="text-text-secondary text-xs font-medium capitalize">
              {plan.mealSlot}
            </span>
          </div>
        </div>

        <div className="space-y-1">
          <h3 className="font-display text-text-primary text-base font-bold sm:text-lg">
            {plan.name}
          </h3>
          <div className="flex items-baseline gap-2">
            <span className="font-display text-text-primary text-2xl font-bold">
              {formatInrFromPaise(plan.pricePaise)}
            </span>
            <span className="text-text-secondary text-xs">
              ({formatInrFromPaise(perMealPaise)} / meal · {plan.mealCredits} meals)
            </span>
          </div>
        </div>

        <p className="text-text-secondary flex items-center gap-1.5 text-xs">
          <Clock aria-hidden="true" className="size-3.5 shrink-0" />
          <span>
            Skip by {getSlotCutoffPolicyText(plan.mealSlot, plan.cutoffTimeIst)} · Up to {maxSkips}{" "}
            {maxSkips === 1 ? "skip rollover" : "skip rollovers"}
          </span>
        </p>
      </CardHeader>

      <CardContent className="space-y-2.5 pt-0">
        <div className="bg-surface-muted space-y-1.5 rounded-[var(--radius-md)] p-3 text-xs">
          {previewRows.map(({ prefix, item }) =>
            item ? (
              <div key={prefix} className="grid grid-cols-[5rem_1fr] gap-2">
                <span className="text-text-primary font-semibold">
                  {prefix} ({item.shortLabel})
                </span>
                <span className="text-text-secondary leading-snug">
                  {plan.weeklyMenu[item.key] ?? "Chef's Sunday Special"}
                </span>
              </div>
            ) : null
          )}
        </div>

        <details className="border-border-subtle rounded-[var(--radius-md)] border px-3 py-2">
          <summary className="text-brand-primary flex min-h-8 cursor-pointer items-center justify-between text-xs font-semibold">
            {showSunday ? "See 7-day menu" : "See 6-day menu"}
          </summary>
          <dl className="border-border-subtle mt-2 space-y-1.5 border-t pt-2 text-xs">
            {menuRows.map(({ key, shortLabel }) => (
              <div key={key} className="grid grid-cols-[2.5rem_1fr] gap-2">
                <dt className="text-text-primary font-semibold">{shortLabel}</dt>
                <dd className="text-text-secondary leading-snug">
                  {plan.weeklyMenu[key] ?? "Chef's Sunday Special"}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      </CardContent>

      <CardFooter className="pt-0">
        <Button type="button" size="md" className="w-full" onClick={() => onSubscribe(plan)}>
          Subscribe — {formatInrFromPaise(plan.pricePaise)}
        </Button>
      </CardFooter>
    </Card>
  );
}
