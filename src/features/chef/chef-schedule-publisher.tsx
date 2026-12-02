// src/features/chef/chef-schedule-publisher.tsx
// Chef schedule listing displaying IST cutoff countdowns, sold/remaining stock, and publisher trigger.
"use client";

import { CalendarClock, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { CutoffCountdownBanner, MoneyDisplay } from "@/components/patterns";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
} from "@/components/ui";
import { routes } from "@/config/routes";
import { ChefScheduleModal } from "@/features/chef/chef-schedule-modal";
import { formatIstServiceDate, formatIstTimeRange } from "@/lib/utils/ist-format";

import type { ChefMenuItemView } from "@/features/chef/chef-menu-modal";

export interface ChefScheduleSummaryView {
  readonly id: string;
  readonly serviceDate: string;
  readonly mealSlot: string;
  readonly orderCutoffAt: string;
  readonly deliveryWindowStart: string;
  readonly deliveryWindowEnd: string;
  readonly items: readonly {
    readonly id: string;
    readonly dishName: string;
    readonly unitPricePaise: number;
    readonly totalPortions: number;
    readonly reservedPortions: number;
    readonly soldPortions: number;
    readonly maxPerOrder: number;
  }[];
}

export interface ChefSchedulePublisherProps {
  readonly schedules: readonly ChefScheduleSummaryView[];
  readonly activeDishes: readonly ChefMenuItemView[];
  readonly defaultServiceDate: string;
}

/**
 * Displays published schedules with live inventory counts and opens `ChefScheduleModal`.
 */
export function ChefSchedulePublisher({
  schedules,
  activeDishes,
  defaultServiceDate,
}: ChefSchedulePublisherProps) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <div className="space-y-3 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <div>
          <h1 className="font-display text-text-primary text-xl font-bold tracking-tight sm:text-3xl">
            Meal schedules
          </h1>
          <p className="text-text-secondary hidden text-sm sm:block">
            Publish IST date-scoped meal batches and track remaining vs sold portions live.
          </p>
        </div>

        <Button
          type="button"
          size="lg"
          disabled={activeDishes.length === 0}
          onClick={() => setModalOpen(true)}
        >
          <Plus aria-hidden="true" className="size-4" />
          <span>Publish schedule</span>
        </Button>
      </div>

      <section aria-labelledby="chef-schedules-list-heading">
        <h2 id="chef-schedules-list-heading" className="sr-only">
          Published meal schedules
        </h2>

        {schedules.length === 0 ? (
          <EmptyState
            icon={<CalendarClock className="size-5" />}
            title="No published schedules yet"
            description={
              activeDishes.length === 0
                ? "Add at least one active dish in your menu catalog before publishing a schedule."
                : "Publish your first lunch or dinner schedule to begin accepting customer pre-orders."
            }
            action={
              activeDishes.length === 0 ? (
                <Button asChild size="lg">
                  <Link href={routes.chef.menu}>Go to dish catalog</Link>
                </Button>
              ) : (
                <Button type="button" size="lg" onClick={() => setModalOpen(true)}>
                  Publish schedule
                </Button>
              )
            }
          />
        ) : (
          <div className="space-y-4">
            {schedules.map((schedule) => (
              <Card key={schedule.id}>
                <CardHeader className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="capitalize">
                      {schedule.mealSlot} — {formatIstServiceDate(schedule.serviceDate)}
                    </CardTitle>
                    <CardDescription>
                      Delivery:{" "}
                      {formatIstTimeRange(schedule.deliveryWindowStart, schedule.deliveryWindowEnd)}
                    </CardDescription>
                  </div>
                  <CutoffCountdownBanner
                    cutoffAt={schedule.orderCutoffAt}
                    slotLabel={schedule.mealSlot}
                  />
                </CardHeader>

                <CardContent className="divide-border-subtle divide-y">
                  {schedule.items.map((item) => {
                    const remaining = Math.max(
                      0,
                      item.totalPortions - item.reservedPortions - item.soldPortions
                    );
                    return (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm first:pt-0 last:pb-0"
                      >
                        <div className="space-y-0.5">
                          <p className="text-text-primary font-semibold">{item.dishName}</p>
                          <p className="text-text-secondary text-xs">
                            Max {item.maxPerOrder} / order · {item.soldPortions} sold ·{" "}
                            {item.reservedPortions} reserved
                          </p>
                        </div>

                        <div className="flex items-center gap-3">
                          <MoneyDisplay amountPaise={item.unitPricePaise} size="sm" />
                          <Badge variant={remaining > 0 ? "success" : "danger"}>
                            {remaining} left
                          </Badge>
                        </div>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      {modalOpen ? (
        <ChefScheduleModal
          open={modalOpen}
          onOpenChange={setModalOpen}
          defaultServiceDate={defaultServiceDate}
          availableDishes={activeDishes}
          onPublished={() => router.refresh()}
        />
      ) : null}
    </div>
  );
}
