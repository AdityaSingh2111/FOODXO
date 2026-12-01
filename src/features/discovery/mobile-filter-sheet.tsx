// src/features/discovery/mobile-filter-sheet.tsx
// Mobile filter bottom sheet for dietary, meal slot, tiffin plan, and sort filters on /kitchens.
"use client";

import { SlidersHorizontal } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";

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
import { collectTransitionPromise } from "@/features/discovery/directory-filter-url";
import { cn } from "@/lib/utils/cn";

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
  readonly onApply: (filters: MobileFilterState) => void | Promise<void>;
}

const EMPTY_MOBILE_FILTERS: MobileFilterState = {
  diet: null,
  slot: null,
  tiffin: false,
  sort: null,
};
const SHEET_CHIP_CLASS =
  "rounded-[var(--badge-radius)] active:scale-95 transition-transform duration-150 motion-reduce:active:scale-100";

function SheetFilterChip({
  label,
  active,
  disabled,
  onToggle,
  className,
}: {
  readonly label: string;
  readonly active: boolean;
  readonly disabled: boolean;
  readonly onToggle: () => void;
  readonly className?: string | undefined;
}) {
  return (
    <Button
      type="button"
      size="md"
      disabled={disabled}
      preventDoubleClick={false}
      variant={active ? "primary" : "outline"}
      aria-pressed={active}
      onClick={onToggle}
      className={cn(SHEET_CHIP_CLASS, className)}
    >
      {label}
    </Button>
  );
}

/**
 * Vaul BottomSheet presenting dietary, meal slot, tiffin subscription, and sort controls on mobile
 * with optimistic chip feedback and transition-locked Apply / Clear actions.
 */
export function MobileFilterSheet({
  dietFilter,
  slotFilter,
  tiffinOnly,
  sortBy,
  onApply,
}: MobileFilterSheetProps) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [pendingAction, setPendingAction] = useOptimistic<"apply" | "clear" | null>(null);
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

  function runSheetTransition(action: "apply" | "clear", filters: MobileFilterState) {
    startTransition(() => {
      setPendingAction(action);
      const pending = collectTransitionPromise([onApply(filters)]);
      if (pending) return pending.then(() => setOpen(false));
      setOpen(false);
      return undefined;
    });
  }

  function handleClear() {
    // Update local draft prior to startTransition so chips reset at 0ms while navigation settles.
    setDraft(EMPTY_MOBILE_FILTERS);
    runSheetTransition("clear", EMPTY_MOBILE_FILTERS);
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

      <BottomSheetContent data-testid="mobile-filter-sheet" aria-busy={isPending || undefined}>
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
            <SheetFilterChip
              label="Pure Veg"
              active={draft.diet === "pure_veg"}
              disabled={isPending}
              onToggle={() =>
                setDraft((prev) => ({
                  ...prev,
                  diet: prev.diet === "pure_veg" ? null : "pure_veg",
                }))
              }
            />
          </section>

          <section className="space-y-2">
            <p className="text-text-secondary text-xs font-semibold tracking-wide uppercase">
              Meal slot
            </p>
            <div className="flex flex-wrap gap-2">
              {(["breakfast", "lunch", "dinner"] as const).map((slot) => (
                <SheetFilterChip
                  key={slot}
                  label={slot}
                  active={draft.slot === slot}
                  disabled={isPending}
                  onToggle={() =>
                    setDraft((prev) => ({ ...prev, slot: prev.slot === slot ? null : slot }))
                  }
                  className="capitalize"
                />
              ))}
            </div>
          </section>

          <section className="space-y-2">
            <p className="text-text-secondary text-xs font-semibold tracking-wide uppercase">
              Plan &amp; sorting
            </p>
            <div className="flex flex-wrap gap-2">
              <SheetFilterChip
                label="Daily Tiffins"
                active={draft.tiffin}
                disabled={isPending}
                onToggle={() => setDraft((prev) => ({ ...prev, tiffin: !prev.tiffin }))}
              />
              <SheetFilterChip
                label="Lowest Tiffin Price"
                active={draft.sort === "price_asc"}
                disabled={isPending}
                onToggle={() =>
                  setDraft((prev) => ({
                    ...prev,
                    sort: prev.sort === "price_asc" ? null : "price_asc",
                  }))
                }
              />
            </div>
          </section>
        </div>

        <BottomSheetFooter className="flex gap-2 px-4 pt-3 pb-6">
          <Button
            type="button"
            variant="ghost"
            size="md"
            className="flex-1"
            disabled={isPending}
            loading={isPending && pendingAction === "clear"}
            loadingText="Clearing..."
            onClick={handleClear}
          >
            Clear All
          </Button>
          <Button
            type="button"
            variant="primary"
            size="md"
            className="flex-1"
            disabled={isPending}
            loading={isPending && pendingAction === "apply"}
            loadingText="Applying..."
            onClick={() => runSheetTransition("apply", draft)}
          >
            Show Kitchens
          </Button>
        </BottomSheetFooter>
      </BottomSheetContent>
    </BottomSheet>
  );
}
