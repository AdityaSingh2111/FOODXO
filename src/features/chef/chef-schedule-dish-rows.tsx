// src/features/chef/chef-schedule-dish-rows.tsx
// Scrollable dish inclusion checklist and portion-allocation rows for schedule publication.
"use client";

import { MoneyDisplay } from "@/components/patterns";
import { Checkbox, Input } from "@/components/ui";

import type { ChefMenuItemView } from "@/features/chef/chef-menu-modal";

export interface DishAllocationDraft {
  enabled: boolean;
  totalPortions: string;
  maxPerOrder: string;
}

export interface ChefScheduleDishRowsProps {
  readonly availableDishes: readonly ChefMenuItemView[];
  readonly allocations: Record<string, DishAllocationDraft>;
  readonly onUpdateAllocation: (dishId: string, patch: Partial<DishAllocationDraft>) => void;
}

/**
 * Renders checkboxes and numeric total/per-order inputs for scheduling active dishes.
 */
export function ChefScheduleDishRows({
  availableDishes,
  allocations,
  onUpdateAllocation,
}: ChefScheduleDishRowsProps) {
  return (
    <div className="space-y-2 pt-1">
      <p className="text-text-primary text-sm font-medium">Select dishes &amp; portion caps</p>
      <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
        {availableDishes.map((dish) => {
          const draft = allocations[dish.id] ?? {
            enabled: false,
            totalPortions: "20",
            maxPerOrder: "4",
          };
          const checkboxId = `sched-dish-${dish.id}`;
          return (
            <div
              key={dish.id}
              className="border-border-subtle space-y-2 rounded-[var(--radius-md)] border p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id={checkboxId}
                    checked={draft.enabled}
                    onCheckedChange={(checked) =>
                      onUpdateAllocation(dish.id, { enabled: checked === true })
                    }
                  />
                  <label htmlFor={checkboxId} className="text-text-primary text-sm font-medium">
                    {dish.name}
                  </label>
                </div>
                <MoneyDisplay amountPaise={dish.basePricePaise} size="sm" />
              </div>

              {draft.enabled ? (
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label
                      htmlFor={`portions-${dish.id}`}
                      className="text-text-secondary block text-xs"
                    >
                      Total portions
                    </label>
                    <Input
                      id={`portions-${dish.id}`}
                      type="number"
                      min={1}
                      value={draft.totalPortions}
                      onChange={(e) =>
                        onUpdateAllocation(dish.id, { totalPortions: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor={`max-${dish.id}`} className="text-text-secondary block text-xs">
                      Max per order
                    </label>
                    <Input
                      id={`max-${dish.id}`}
                      type="number"
                      min={1}
                      value={draft.maxPerOrder}
                      onChange={(e) => onUpdateAllocation(dish.id, { maxPerOrder: e.target.value })}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
