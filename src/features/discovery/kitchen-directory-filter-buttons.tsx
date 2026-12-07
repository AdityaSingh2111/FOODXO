// src/features/discovery/kitchen-directory-filter-buttons.tsx
// Compact interactive control chips and result-count bar rendered by KitchenDirectoryFilters.
"use client";

import { Heart, Loader2, RotateCcw, ShieldCheck, SlidersHorizontal } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { brandConfig } from "@/config/brand";
import { cn } from "@/lib/utils/cn";

export interface KitchenDirectoryFilterButtonsProps {
  readonly sheetOpen: boolean;
  readonly sheetFilterCount: number;
  readonly verifiedActive: boolean;
  readonly isVerifiedPending: boolean;
  readonly showSavedFilter: boolean;
  readonly savedActive: boolean;
  readonly matchedCount: number;
  readonly showClearButton: boolean;
  readonly isPending: boolean;
  readonly isClearing: boolean;
  readonly onOpenSheet: () => void;
  readonly onToggleVerified: () => void;
  readonly onToggleSaved: () => void;
  readonly onClearAll: () => void;
}

/** Renders Filters sheet trigger, Verified chip, optional Saved chip, live count, and Clear CTA. */
export function KitchenDirectoryFilterButtons({
  sheetOpen,
  sheetFilterCount,
  verifiedActive,
  isVerifiedPending,
  showSavedFilter,
  savedActive,
  matchedCount,
  showClearButton,
  isPending,
  isClearing,
  onOpenSheet,
  onToggleVerified,
  onToggleSaved,
  onClearAll,
}: KitchenDirectoryFilterButtonsProps) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant={sheetFilterCount > 0 ? "secondary" : "outline"}
          size="md"
          aria-haspopup="dialog"
          aria-expanded={sheetOpen}
          aria-label={sheetFilterCount > 0 ? `Filters, ${sheetFilterCount} active` : "Filters"}
          onClick={onOpenSheet}
          className="min-h-[var(--control-hit-size)] shrink-0 gap-1.5 rounded-[var(--badge-radius)] px-3.5"
        >
          <SlidersHorizontal aria-hidden="true" className="size-4 shrink-0" />
          <span>Filters</span>
          {sheetFilterCount > 0 ? (
            <Badge variant="accent" className="tabular-nums-currency">
              {sheetFilterCount}
            </Badge>
          ) : null}
        </Button>

        <Button
          type="button"
          variant="outline"
          size="md"
          preventDoubleClick={false}
          aria-pressed={verifiedActive}
          aria-busy={isVerifiedPending || undefined}
          onClick={onToggleVerified}
          className={cn(
            "min-h-[var(--control-hit-size)] shrink-0 gap-1.5 rounded-[var(--badge-radius)] px-3.5",
            verifiedActive && "border-success bg-success-bg text-success hover:bg-success-bg/80"
          )}
        >
          {isVerifiedPending ? (
            <Loader2
              aria-hidden="true"
              className="size-4 shrink-0 animate-spin motion-reduce:animate-none"
            />
          ) : (
            <ShieldCheck aria-hidden="true" className="text-success size-4 shrink-0" />
          )}
          <span>{brandConfig.name} Verified</span>
        </Button>

        {showSavedFilter ? (
          <Button
            type="button"
            variant="outline"
            size="md"
            preventDoubleClick={false}
            aria-pressed={savedActive}
            onClick={onToggleSaved}
            className={cn(
              "min-h-[var(--control-hit-size)] shrink-0 gap-1.5 rounded-[var(--badge-radius)] px-3.5",
              savedActive &&
                "border-primary bg-primary-subtle text-primary hover:bg-primary-subtle/80"
            )}
          >
            <Heart
              aria-hidden="true"
              className={cn("size-4 shrink-0", savedActive && "fill-primary text-primary")}
            />
            <span>Saved</span>
          </Button>
        ) : null}
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-2">
        <p
          aria-live="polite"
          className="text-text-secondary tabular-nums-currency text-xs font-medium whitespace-nowrap"
        >
          {matchedCount} {matchedCount === 1 ? "kitchen" : "kitchens"}
        </p>
        {showClearButton ? (
          <Button
            type="button"
            variant="ghost"
            size="md"
            disabled={isPending}
            aria-busy={isClearing || undefined}
            onClick={onClearAll}
            className="text-text-secondary min-h-[var(--control-hit-size)] shrink-0 gap-1 rounded-[var(--badge-radius)] px-2.5 text-xs font-semibold"
          >
            {isClearing ? (
              <Loader2
                aria-hidden="true"
                className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none"
              />
            ) : (
              <RotateCcw aria-hidden="true" className="size-3.5 shrink-0" />
            )}
            <span>{isClearing ? "Clearing..." : "Clear"}</span>
          </Button>
        ) : null}
      </div>
    </>
  );
}
