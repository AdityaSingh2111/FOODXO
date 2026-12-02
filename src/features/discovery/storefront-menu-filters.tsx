// src/features/discovery/storefront-menu-filters.tsx
// Two-row storefront menu filters: horizontal meal-slot tabs (All Meals | Breakfast | Lunch | Dinner)
// separated from FSSAI-badged multi-select dietary toggle chips (Veg, Non-Veg, Egg) with zero second "All" button.
"use client";

import { DietaryMark } from "@/components/patterns";
import { Button, TabsList, TabsTrigger } from "@/components/ui";
import { titleCaseSlot } from "@/features/discovery/schedule-cart-helpers";
import { cn } from "@/lib/utils/cn";

import type { DietaryType } from "@/lib/validation/catalog.schema";

export interface StorefrontMenuFiltersProps {
  /** Deduplicated normalized slot tabs (`breakfast`, `lunch`, `dinner`). */
  readonly uniqueSlots: readonly string[];
  /** Optional per-slot dish counts rendered as compact labels like `Lunch (4)`. */
  readonly slotDishCounts?: Readonly<Record<string, number>> | undefined;
  /** Dietary types offered by this kitchen (defaults to `["veg", "non_veg", "egg"]`). */
  readonly availableDietaryTypes?: readonly DietaryType[] | undefined;
  /** Currently active multi-select dietary filters (empty = show all dietary types). */
  readonly selectedDietaryTypes: readonly DietaryType[];
  /** When global Veg Mode is active, keeps `Veg` locked on and hides `Non-Veg` and `Egg`. */
  readonly vegOnly?: boolean | undefined;
  /** Toggles a dietary chip on or off. */
  readonly onToggleDietary: (dietaryType: DietaryType) => void;
}

const CANONICAL_DIETARY_CHIPS: ReadonlyArray<{
  readonly value: DietaryType;
  readonly label: string;
  readonly activeClass: string;
}> = [
  {
    value: "veg",
    label: "Veg",
    activeClass: "border-success bg-success-bg text-success hover:bg-success-bg/85 border-[1.5px]",
  },
  {
    value: "non_veg",
    label: "Non-Veg",
    activeClass: "border-error bg-error-bg text-error hover:bg-error-bg/85 border-[1.5px]",
  },
  {
    value: "egg",
    label: "Egg",
    activeClass: "border-warning bg-warning-bg text-warning hover:bg-warning-bg/85 border-[1.5px]",
  },
];

const SLOT_PILL_TRIGGER_CLASS =
  "border-border-subtle bg-surface text-text-secondary hover:text-text-primary data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-fg min-h-[var(--control-hit-size)] flex-none whitespace-nowrap rounded-[var(--badge-radius)] border px-3.5 py-2 text-sm font-semibold shadow-xs";

/**
 * Separates Meal Slot tabs (`All Meals`, `Breakfast`, `Lunch`, `Dinner`) from FSSAI-badged
 * multi-select dietary chips (`Veg`, `Non-Veg`, `Egg`) without duplicate `"All"` buttons.
 */
export function StorefrontMenuFilters({
  uniqueSlots,
  slotDishCounts,
  availableDietaryTypes = ["veg", "non_veg", "egg"],
  selectedDietaryTypes,
  vegOnly = false,
  onToggleDietary,
}: StorefrontMenuFiltersProps) {
  const chipsToRender = vegOnly
    ? CANONICAL_DIETARY_CHIPS.filter((chip) => chip.value === "veg")
    : availableDietaryTypes.length > 1
      ? CANONICAL_DIETARY_CHIPS.filter((chip) => availableDietaryTypes.includes(chip.value))
      : [];

  return (
    <div className="space-y-2.5">
      <TabsList
        aria-label="Meal slot filter"
        className="-mx-4 flex w-auto max-w-none scrollbar-none flex-nowrap items-center justify-start gap-2 overflow-x-auto rounded-none border-0 bg-transparent px-4 py-0 whitespace-nowrap sm:mx-0 sm:px-0"
      >
        <TabsTrigger value="all" className={SLOT_PILL_TRIGGER_CLASS}>
          All Meals
        </TabsTrigger>
        {uniqueSlots.map((slot) => {
          const count = slotDishCounts?.[slot];
          const label = titleCaseSlot(slot);
          return (
            <TabsTrigger key={slot} value={slot} className={SLOT_PILL_TRIGGER_CLASS}>
              {typeof count === "number" && count > 0 ? `${label} (${count})` : label}
            </TabsTrigger>
          );
        })}
      </TabsList>

      {chipsToRender.length > 0 ? (
        <div
          role="group"
          aria-label="Dietary filter"
          className="-mx-4 flex scrollbar-none flex-nowrap items-center gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
        >
          {chipsToRender.map((chip) => {
            const isActive = vegOnly
              ? chip.value === "veg"
              : selectedDietaryTypes.includes(chip.value);
            return (
              <Button
                key={chip.value}
                type="button"
                size="md"
                variant="outline"
                preventDoubleClick={false}
                disabled={vegOnly}
                aria-pressed={isActive}
                onClick={() => onToggleDietary(chip.value)}
                className={cn(
                  "min-h-[var(--control-hit-size)] shrink-0 gap-1.5 rounded-[var(--badge-radius)] px-3",
                  isActive && chip.activeClass,
                  vegOnly && "cursor-default disabled:opacity-100"
                )}
              >
                <DietaryMark dietaryType={chip.value} showLabel={false} decorative size="sm" />
                <span>{chip.label}</span>
              </Button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
