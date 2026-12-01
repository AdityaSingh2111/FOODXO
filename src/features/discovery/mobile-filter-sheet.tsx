// src/features/discovery/mobile-filter-sheet.tsx
// Mobile filter bottom sheet for dietary, meal slot, tiffin plan, and sort filters on /kitchens.
"use client";

import { SlidersHorizontal } from "lucide-react";
import { useState } from "react";

import {
  Badge,
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetFooter,
  BottomSheetHeader,
  BottomSheetTitle,
  BottomSheetTrigger,
  Button,
} from "@/components/ui";

export interface MobileFilterState {
  diet: string | null;
  slot: string | null;
  tiffin: boolean;
  sort: string | null;
}

export interface MobileFilterSheetProps {
  readonly dietFilter: string | null;
  readonly slotFilter: string | null;
  readonly tiffinOnly: boolean;
  readonly sortBy: string | null;
  readonly onApply: (filters: MobileFilterState) => void;
}

/**
 * Vaul BottomSheet presenting dietary, meal slot, tiffin subscription, and sort controls on mobile.
 */
export function MobileFilterSheet({
  dietFilter,
  slotFilter,
  tiffinOnly,
  sortBy,
  onApply,
}: MobileFilterSheetProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<MobileFilterState>({
    diet: dietFilter,
    slot: slotFilter,
    tiffin: tiffinOnly,
    sort: sortBy,
  });

  const activeCount =
    (dietFilter ? 1 : 0) + (slotFilter ? 1 : 0) + (tiffinOnly ? 1 : 0) + (sortBy ? 1 : 0);

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setDraft({ diet: dietFilter, slot: slotFilter, tiffin: tiffinOnly, sort: sortBy });
    }
    setOpen(nextOpen);
  }

  function handleApply() {
    onApply(draft);
    setOpen(false);
  }

  function handleClear() {
    const cleared: MobileFilterState = { diet: null, slot: null, tiffin: false, sort: null };
    setDraft(cleared);
    onApply(cleared);
    setOpen(false);
  }

  return (
    <BottomSheet open={open} onOpenChange={handleOpenChange}>
      <BottomSheetTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="md"
          className="shrink-0 gap-1.5 rounded-[var(--badge-radius)]"
          aria-label={`Filters${activeCount > 0 ? `, ${activeCount} active` : ""}`}
        >
          <SlidersHorizontal aria-hidden="true" className="size-4" />
          <span>Filters</span>
          {activeCount > 0 ? (
            <Badge variant="accent" className="tabular-nums-currency">
              {activeCount}
            </Badge>
          ) : null}
        </Button>
      </BottomSheetTrigger>

      <BottomSheetContent data-testid="mobile-filter-sheet">
        <BottomSheetHeader>
          <BottomSheetTitle>Filter &amp; sort kitchens</BottomSheetTitle>
          <BottomSheetDescription>
            Narrow kitchens by dietary type, meal slot, tiffin availability, or price.
          </BottomSheetDescription>
        </BottomSheetHeader>

        <div className="space-y-4 overflow-y-auto px-4 py-2">
          <section className="space-y-2">
            <p className="text-text-secondary text-xs font-semibold tracking-wide uppercase">
              Dietary preference
            </p>
            <Button
              type="button"
              size="md"
              preventDoubleClick={false}
              variant={draft.diet === "pure_veg" ? "primary" : "outline"}
              aria-pressed={draft.diet === "pure_veg"}
              onClick={() =>
                setDraft((prev) => ({
                  ...prev,
                  diet: prev.diet === "pure_veg" ? null : "pure_veg",
                }))
              }
              className="rounded-[var(--badge-radius)]"
            >
              Pure Veg
            </Button>
          </section>

          <section className="space-y-2">
            <p className="text-text-secondary text-xs font-semibold tracking-wide uppercase">
              Meal slot
            </p>
            <div className="flex flex-wrap gap-2">
              {(["breakfast", "lunch", "dinner"] as const).map((slot) => (
                <Button
                  key={slot}
                  type="button"
                  size="md"
                  preventDoubleClick={false}
                  variant={draft.slot === slot ? "primary" : "outline"}
                  aria-pressed={draft.slot === slot}
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, slot: prev.slot === slot ? null : slot }))
                  }
                  className="rounded-[var(--badge-radius)] capitalize"
                >
                  {slot}
                </Button>
              ))}
            </div>
          </section>

          <section className="space-y-2">
            <p className="text-text-secondary text-xs font-semibold tracking-wide uppercase">
              Plan &amp; sorting
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="md"
                preventDoubleClick={false}
                variant={draft.tiffin ? "primary" : "outline"}
                aria-pressed={draft.tiffin}
                onClick={() => setDraft((prev) => ({ ...prev, tiffin: !prev.tiffin }))}
                className="rounded-[var(--badge-radius)]"
              >
                Daily Tiffins
              </Button>
              <Button
                type="button"
                size="md"
                preventDoubleClick={false}
                variant={draft.sort === "price_asc" ? "primary" : "outline"}
                aria-pressed={draft.sort === "price_asc"}
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    sort: prev.sort === "price_asc" ? null : "price_asc",
                  }))
                }
                className="rounded-[var(--badge-radius)]"
              >
                Lowest Tiffin Price
              </Button>
            </div>
          </section>
        </div>

        <BottomSheetFooter className="flex gap-2 px-4 pt-3 pb-6">
          <Button type="button" variant="ghost" size="md" className="flex-1" onClick={handleClear}>
            Clear All
          </Button>
          <Button
            type="button"
            variant="primary"
            size="md"
            className="flex-1"
            onClick={handleApply}
          >
            Show Kitchens
          </Button>
        </BottomSheetFooter>
      </BottomSheetContent>
    </BottomSheet>
  );
}
