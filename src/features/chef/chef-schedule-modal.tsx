// src/features/chef/chef-schedule-modal.tsx
// Modal form enabling home chefs to publish an IST date-scoped daily meal schedule.
"use client";

import { useState } from "react";

import {
  Button,
  Input,
  ResponsiveModal,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  toast,
} from "@/components/ui";
import { ChefScheduleDishRows } from "@/features/chef/chef-schedule-dish-rows";
import { MEAL_CATEGORIES, publishScheduleSchema } from "@/lib/validation";
import { publishScheduleAction } from "@/server/actions/catalog.actions";

import type { MealCategory } from "@/config/defaults";
import type { ChefMenuItemView } from "@/features/chef/chef-menu-modal";
import type { DishAllocationDraft } from "@/features/chef/chef-schedule-dish-rows";

export interface ChefScheduleModalProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly defaultServiceDate: string;
  readonly availableDishes: readonly ChefMenuItemView[];
  readonly onPublished: () => void;
}

/**
 * Validates IST cut-off/delivery window bounds and selected dish portion caps via
 * `publishScheduleSchema` before publishing cleanly through `publishScheduleAction`.
 */
export function ChefScheduleModal({
  open,
  onOpenChange,
  defaultServiceDate,
  availableDishes,
  onPublished,
}: ChefScheduleModalProps) {
  const [serviceDate, setServiceDate] = useState(defaultServiceDate);
  const [mealSlot, setMealSlot] = useState<MealCategory>("lunch");
  const [cutoffTime, setCutoffTime] = useState("10:30");
  const [windowStartTime, setWindowStartTime] = useState("12:30");
  const [windowEndTime, setWindowEndTime] = useState("14:00");
  const [allocations, setAllocations] = useState<Record<string, DishAllocationDraft>>(() =>
    Object.fromEntries(
      availableDishes.map((dish, idx) => [
        dish.id,
        { enabled: idx === 0, totalPortions: "20", maxPerOrder: "4" },
      ])
    )
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);

  function updateAllocation(dishId: string, patch: Partial<DishAllocationDraft>) {
    setAllocations((prev) => ({
      ...prev,
      [dishId]: {
        enabled: prev[dishId]?.enabled ?? false,
        totalPortions: prev[dishId]?.totalPortions ?? "20",
        maxPerOrder: prev[dishId]?.maxPerOrder ?? "4",
        ...patch,
      },
    }));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const items = availableDishes
      .filter((dish) => allocations[dish.id]?.enabled)
      .map((dish) => {
        const draft = allocations[dish.id];
        return {
          menuItemId: dish.id,
          totalPortions: Number.parseInt(draft?.totalPortions ?? "0", 10),
          maxPerOrder: Number.parseInt(draft?.maxPerOrder ?? "0", 10),
        };
      });

    const parsed = publishScheduleSchema.safeParse({
      serviceDate,
      mealSlot,
      orderCutoffAt: `${serviceDate}T${cutoffTime}:00+05:30`,
      deliveryWindowStart: `${serviceDate}T${windowStartTime}:00+05:30`,
      deliveryWindowEnd: `${serviceDate}T${windowEndTime}:00+05:30`,
      items,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Check schedule fields and try again.");
      return;
    }

    setIsPublishing(true);
    try {
      const result = await publishScheduleAction(parsed.data);
      if (!result.ok) {
        setFormError(result.error.message);
        toast.error(result.error.message);
        return;
      }

      toast.success("Daily meal schedule published.");
      onOpenChange(false);
      onPublished();
    } catch {
      const fallback = "Unable to publish schedule right now.";
      setFormError(fallback);
      toast.error(fallback);
    } finally {
      setIsPublishing(false);
    }
  }

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={onOpenChange}
      title="Publish daily meal schedule"
      description="All cut-off and delivery window times are interpreted strictly in IST (+05:30)."
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-3">
        {formError ? (
          <div
            role="alert"
            className="border-error/30 bg-error-bg text-error rounded-[var(--radius-md)] border px-3 py-2 text-sm font-medium"
          >
            {formError}
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="sched-date" className="text-text-primary block text-sm font-medium">
              Service date
            </label>
            <Input
              id="sched-date"
              type="date"
              value={serviceDate}
              onChange={(e) => setServiceDate(e.target.value)}
            />
          </div>

          <div className="space-y-1">
            <label id="sched-slot-label" className="text-text-primary block text-sm font-medium">
              Meal slot
            </label>
            <Select
              value={mealSlot}
              onValueChange={(val) => {
                const matched = MEAL_CATEGORIES.find((entry) => entry === val);
                if (matched) setMealSlot(matched);
              }}
            >
              <SelectTrigger aria-labelledby="sched-slot-label">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MEAL_CATEGORIES.map((slot) => (
                  <SelectItem key={slot} value={slot}>
                    {slot}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <label htmlFor="sched-cutoff" className="text-text-primary block text-sm font-medium">
              Order cut-off
            </label>
            <Input
              id="sched-cutoff"
              type="time"
              value={cutoffTime}
              onChange={(e) => setCutoffTime(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="sched-start" className="text-text-primary block text-sm font-medium">
              Delivery start
            </label>
            <Input
              id="sched-start"
              type="time"
              value={windowStartTime}
              onChange={(e) => setWindowStartTime(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="sched-end" className="text-text-primary block text-sm font-medium">
              Delivery end
            </label>
            <Input
              id="sched-end"
              type="time"
              value={windowEndTime}
              onChange={(e) => setWindowEndTime(e.target.value)}
            />
          </div>
        </div>

        <ChefScheduleDishRows
          availableDishes={availableDishes}
          allocations={allocations}
          onUpdateAllocation={updateAllocation}
        />

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button type="button" variant="outline" size="md" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" size="lg" isLoading={isPublishing}>
            {isPublishing ? "Publishing..." : "Publish schedule"}
          </Button>
        </div>
      </form>
    </ResponsiveModal>
  );
}
