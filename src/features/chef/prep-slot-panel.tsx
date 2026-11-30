// src/features/chef/prep-slot-panel.tsx
// Meal slot panel rendering KPI totals, aggregated dish/plan batch counts, and subscriber dispatch actions.
"use client";

import { CheckCircle2, ClipboardCheck } from "lucide-react";
import Link from "next/link";

import { DietaryMark } from "@/components/patterns";
import { Badge, Button, Card, CardContent, CardHeader, EmptyState } from "@/components/ui";
import { routes } from "@/config/routes";

import type { DailyPrepSlotData } from "./daily-prep-sheet";

export interface PrepSlotPanelProps {
  readonly slotData: DailyPrepSlotData;
  readonly deliveringId: string | null;
  readonly onMarkDelivered: (slot: "breakfast" | "lunch" | "dinner", mealDayId: string) => void;
}

function normalizeDiet(raw: string): "veg" | "egg" | "non_veg" {
  return raw === "egg" || raw === "non_veg" ? raw : "veg";
}

/** Renders KPI cards, batch totals, subscriber deliveries, and single pre-orders for one meal slot. */
export function PrepSlotPanel({ slotData, deliveringId, onMarkDelivered }: PrepSlotPanelProps) {
  const kpiCards = [
    { label: "Total Meals to Cook", value: slotData.kpis.totalToCook },
    { label: "Tiffin Subscribers", value: slotData.kpis.tiffinSubscribers },
    { label: "Single Pre-Orders", value: slotData.kpis.singlePreOrders },
    { label: "Skipped Today", value: slotData.kpis.skippedToday },
  ] as const;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {kpiCards.map((kpi) => (
          <Card key={kpi.label}>
            <CardContent className="p-4">
              <p className="text-text-secondary text-xs font-medium">{kpi.label}</p>
              <p className="font-display text-text-primary mt-1 text-2xl font-bold tabular-nums">
                {kpi.value}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="pb-3">
          <h2 className="font-display text-text-primary text-base leading-snug font-semibold tracking-tight">
            Aggregated Dish &amp; Tiffin Counts
          </h2>
        </CardHeader>
        <CardContent>
          {slotData.aggregatedItems.length === 0 ? (
            <p className="text-text-secondary text-sm">
              No active meals to prepare for this slot yet.
            </p>
          ) : (
            <ul className="divide-border-subtle divide-y text-sm">
              {slotData.aggregatedItems.map((item) => (
                <li key={item.key} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <Badge variant={item.kind === "tiffin" ? "accent" : "neutral"}>
                      {item.kind === "tiffin" ? "Tiffin Plan" : "Single Meal"}
                    </Badge>
                    <span className="text-text-primary font-medium">{item.label}</span>
                  </div>
                  <span className="font-display text-text-primary text-base font-bold tabular-nums">
                    ×{item.quantity}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <section aria-labelledby={`prep-subscribers-${slotData.slot}`} className="space-y-3">
        <h2
          id={`prep-subscribers-${slotData.slot}`}
          className="font-display text-text-primary text-lg font-bold"
        >
          Subscriber Dispatch List
        </h2>
        {slotData.subscriberMeals.length === 0 ? (
          <EmptyState
            icon={<ClipboardCheck className="size-5" />}
            title="No subscriber deliveries in this slot"
            description="Scheduled Breakfast, Lunch & Dinner tiffin deliveries appear here automatically."
          />
        ) : (
          <div className="space-y-2.5">
            {slotData.subscriberMeals.map((meal) => (
              <div
                key={meal.mealDayId}
                data-prep-meal-id={meal.mealDayId}
                className="border-border-subtle bg-surface flex flex-col justify-between gap-3 rounded-[var(--card-radius)] border p-4 sm:flex-row sm:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-text-primary text-sm font-semibold">
                      {meal.customerName}
                    </span>
                    <DietaryMark dietaryType={normalizeDiet(meal.dietaryType)} size="sm" />
                    <Badge
                      variant={
                        meal.status === "delivered"
                          ? "success"
                          : meal.status === "skipped"
                            ? "warning"
                            : "accent"
                      }
                    >
                      {meal.status === "delivered"
                        ? "Delivered"
                        : meal.status === "skipped"
                          ? "Skipped"
                          : "Scheduled"}
                    </Badge>
                  </div>
                  <p className="text-text-secondary text-xs">
                    {meal.planName} · <span className="font-mono">{meal.subscriptionNumber}</span>
                  </p>
                  <p className="text-text-tertiary text-xs">{meal.areaLabel}</p>
                </div>

                {meal.canMarkDelivered ? (
                  <Button
                    type="button"
                    size="md"
                    isLoading={deliveringId === meal.mealDayId}
                    onClick={() => onMarkDelivered(slotData.slot, meal.mealDayId)}
                    className="print:hidden"
                  >
                    <CheckCircle2 aria-hidden="true" className="size-4" />
                    <span>{deliveringId === meal.mealDayId ? "Updating…" : "Mark Delivered"}</span>
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>

      {slotData.singleOrders.length > 0 ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
            <h2 className="font-display text-text-primary text-base leading-snug font-semibold tracking-tight">
              Confirmed Single Pre-Orders
            </h2>
            <Button asChild variant="ghost" size="md" className="print:hidden">
              <Link href={routes.chef.orders}>Manage orders →</Link>
            </Button>
          </CardHeader>
          <CardContent className="divide-border-subtle divide-y text-xs">
            {slotData.singleOrders.map((ord) => (
              <div key={ord.orderId} className="flex items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="text-text-primary font-semibold">
                    {ord.orderNumber} · {ord.customerName}
                  </p>
                  <p className="text-text-secondary mt-0.5">{ord.itemSummary}</p>
                </div>
                <Badge variant="neutral">{ord.totalPortions} portions</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
