// src/features/discovery/storefront-menu-filters.tsx
// Flat horizontally scrollable slot pills paired with conditional dietary filter chips for ScheduleCartBuilder.
"use client";

import { Button, TabsList, TabsTrigger } from "@/components/ui";

import type { DietaryFilterValue } from "@/features/discovery/schedule-cart-helpers";

export interface StorefrontMenuFiltersProps {
  readonly uniqueSlots: readonly string[];
  readonly dietaryOptions: ReadonlyArray<{
    readonly value: DietaryFilterValue;
    readonly label: string;
  }>;
  readonly dietaryFilter: DietaryFilterValue;
  readonly onDietaryChange: (value: DietaryFilterValue) => void;
}

const SLOT_PILL_TRIGGER_CLASS =
  "border-border-subtle bg-surface text-text-secondary hover:text-text-primary data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-fg min-h-[var(--control-hit-size)] flex-none rounded-[var(--badge-radius)] border px-3.5 py-2 text-sm font-semibold shadow-xs capitalize";

/**
 * Single horizontal scrollable bar combining meal-slot filter tabs and non-redundant dietary chips.
 */
export function StorefrontMenuFilters({
  uniqueSlots,
  dietaryOptions,
  dietaryFilter,
  onDietaryChange,
}: StorefrontMenuFiltersProps) {
  const showDietaryGroup = dietaryOptions.length > 1;

  return (
    <div className="-mx-4 flex scrollbar-none items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
      <TabsList
        aria-label="Meal slot filter"
        className="w-auto shrink-0 flex-nowrap gap-2 rounded-none border-0 bg-transparent p-0"
      >
        <TabsTrigger value="all" className={SLOT_PILL_TRIGGER_CLASS}>
          All
        </TabsTrigger>
        {uniqueSlots.map((slot) => (
          <TabsTrigger key={slot} value={slot} className={SLOT_PILL_TRIGGER_CLASS}>
            {slot}
          </TabsTrigger>
        ))}
      </TabsList>

      {showDietaryGroup ? (
        <div role="group" aria-label="Dietary filter" className="flex shrink-0 items-center gap-2">
          {dietaryOptions.map((option) => (
            <Button
              key={option.value}
              type="button"
              size="md"
              preventDoubleClick={false}
              variant={dietaryFilter === option.value ? "primary" : "outline"}
              aria-pressed={dietaryFilter === option.value}
              onClick={() => onDietaryChange(option.value)}
              className="shrink-0 rounded-[var(--badge-radius)]"
            >
              {option.label}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
