// src/features/chef/daily-prep-sheet.tsx
// Chef Daily Batch Prep Sheet aggregating tiffin subscribers and single pre-orders for Lunch & Dinner.
"use client";

import { Calendar, Printer } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, Tabs, TabsContent, TabsList, TabsTrigger, toast } from "@/components/ui";
import { routes } from "@/config/routes";
import { formatIstServiceDate } from "@/lib/utils/ist-format";
import { markSubscriptionMealDeliveredAction } from "@/server/actions/partner.actions";

import { PrepSlotPanel } from "./prep-slot-panel";

export interface DailyPrepAggregateRow {
  readonly key: string;
  readonly kind: "tiffin" | "single";
  readonly label: string;
  readonly quantity: number;
}

export interface DailyPrepSubscriberRow {
  readonly mealDayId: string;
  readonly subscriptionNumber: string;
  readonly planName: string;
  readonly dietaryType: string;
  readonly mealSlot: string;
  readonly status: string;
  readonly customerName: string;
  readonly areaLabel: string;
  readonly canMarkDelivered: boolean;
}

export interface DailyPrepSingleOrderRow {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly customerName: string;
  readonly status: string;
  readonly itemSummary: string;
  readonly totalPortions: number;
}

export interface DailyPrepSlotData {
  readonly slot: "breakfast" | "lunch" | "dinner";
  readonly kpis: {
    readonly totalToCook: number;
    readonly tiffinSubscribers: number;
    readonly singlePreOrders: number;
    readonly skippedToday: number;
  };
  readonly aggregatedItems: readonly DailyPrepAggregateRow[];
  readonly subscriberMeals: readonly DailyPrepSubscriberRow[];
  readonly singleOrders: readonly DailyPrepSingleOrderRow[];
}

export interface DailyPrepSheetView {
  readonly kitchenName: string;
  readonly serviceDate: string;
  readonly todayIst: string;
  readonly tomorrowIst: string;
  readonly breakfast: DailyPrepSlotData;
  readonly lunch: DailyPrepSlotData;
  readonly dinner: DailyPrepSlotData;
}

export interface DailyPrepSheetProps {
  readonly initialData: DailyPrepSheetView;
  readonly defaultSlot?: "breakfast" | "lunch" | "dinner" | undefined;
}

/**
 * Selects the default active prep slot using current IST hour (`< 11:00` breakfast,
 * `11:00–16:59` lunch, `>= 17:00` dinner), falling back to an active non-empty slot if needed.
 */
export function resolveDefaultPrepSlot(
  now: Date = new Date(),
  data?: Pick<DailyPrepSheetView, "breakfast" | "lunch" | "dinner">
): "breakfast" | "lunch" | "dinner" {
  const hourStr = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    hour12: false,
  }).format(now);
  const hour = Number(hourStr);
  const istSlot: "breakfast" | "lunch" | "dinner" =
    Number.isFinite(hour) && hour < 11
      ? "breakfast"
      : Number.isFinite(hour) && hour >= 17
        ? "dinner"
        : "lunch";

  if (!data || data[istSlot].kpis.totalToCook > 0) {
    return istSlot;
  }
  const activeFallback = (["lunch", "breakfast", "dinner"] as const).find(
    (slot) => data[slot].kpis.totalToCook > 0
  );
  return activeFallback ?? istSlot;
}

/** Interactive Breakfast/Lunch/Dinner batch prep dashboard with Print and 1-tap Mark Delivered. */
export function DailyPrepSheet({ initialData, defaultSlot }: DailyPrepSheetProps) {
  const router = useRouter();
  const [data, setData] = useState<DailyPrepSheetView>(initialData);
  const [deliveringId, setDeliveringId] = useState<string | null>(null);
  const initialActiveSlot = defaultSlot ?? resolveDefaultPrepSlot(new Date(), initialData);

  async function handleMarkDelivered(slot: "breakfast" | "lunch" | "dinner", mealDayId: string) {
    setDeliveringId(mealDayId);
    try {
      const res = await markSubscriptionMealDeliveredAction({ mealDayId });
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }

      setData((prev) => {
        const targetSlot = prev[slot];
        return {
          ...prev,
          [slot]: {
            ...targetSlot,
            subscriberMeals: targetSlot.subscriberMeals.map((meal) =>
              meal.mealDayId === mealDayId
                ? { ...meal, status: "delivered", canMarkDelivered: false }
                : meal
            ),
          },
        };
      });
      toast.success("Subscriber meal marked delivered and credit deducted.");
      router.refresh();
    } catch {
      toast.error("Unable to mark subscriber meal delivered right now.");
    } finally {
      setDeliveringId(null);
    }
  }

  return (
    <div className="space-y-3 sm:space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-2 sm:items-end sm:gap-4">
        <div className="min-w-0 space-y-0.5 sm:space-y-1">
          <p className="text-text-secondary hidden items-center gap-1.5 text-xs font-medium uppercase sm:flex">
            <Calendar aria-hidden="true" className="size-3.5" />
            <span>
              {data.kitchenName} · {formatIstServiceDate(data.serviceDate)}
            </span>
          </p>
          <h1 className="font-display text-text-primary truncate text-base font-bold tracking-tight sm:text-3xl">
            Daily Batch Prep Sheet
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 print:hidden">
          <Button
            type="button"
            variant={data.serviceDate === data.todayIst ? "primary" : "outline"}
            size="md"
            onClick={() => router.push(`${routes.chef.prep}?date=${data.todayIst}`)}
          >
            Today
          </Button>
          <Button
            type="button"
            variant={data.serviceDate === data.tomorrowIst ? "primary" : "outline"}
            size="md"
            onClick={() => router.push(`${routes.chef.prep}?date=${data.tomorrowIst}`)}
          >
            Tomorrow
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={() => window.print()}
            className="hidden sm:inline-flex"
          >
            <Printer aria-hidden="true" className="size-4" />
            <span>Print Prep Sheet</span>
          </Button>
        </div>
      </header>

      <Tabs defaultValue={initialActiveSlot} className="space-y-3 sm:space-y-4">
        <TabsList className="w-full max-w-md justify-start print:hidden">
          <TabsTrigger
            value="breakfast"
            className="min-h-[var(--control-hit-size)] flex-1 px-2 text-xs sm:px-3 sm:text-sm"
          >
            Breakfast ({data.breakfast.kpis.totalToCook})
          </TabsTrigger>
          <TabsTrigger
            value="lunch"
            className="min-h-[var(--control-hit-size)] flex-1 px-2 text-xs sm:px-3 sm:text-sm"
          >
            Lunch ({data.lunch.kpis.totalToCook})
          </TabsTrigger>
          <TabsTrigger
            value="dinner"
            className="min-h-[var(--control-hit-size)] flex-1 px-2 text-xs sm:px-3 sm:text-sm"
          >
            Dinner ({data.dinner.kpis.totalToCook})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="breakfast">
          <PrepSlotPanel
            slotData={data.breakfast}
            deliveringId={deliveringId}
            onMarkDelivered={(slot, id) => void handleMarkDelivered(slot, id)}
          />
        </TabsContent>
        <TabsContent value="lunch">
          <PrepSlotPanel
            slotData={data.lunch}
            deliveringId={deliveringId}
            onMarkDelivered={(slot, id) => void handleMarkDelivered(slot, id)}
          />
        </TabsContent>
        <TabsContent value="dinner">
          <PrepSlotPanel
            slotData={data.dinner}
            deliveringId={deliveringId}
            onMarkDelivered={(slot, id) => void handleMarkDelivered(slot, id)}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
