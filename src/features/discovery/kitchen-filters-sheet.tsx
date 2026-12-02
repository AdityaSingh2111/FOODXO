// src/features/discovery/kitchen-filters-sheet.tsx
// Responsive filter sheet (BottomSheet < sm, Dialog sm+) with draft state, 5 real filter sections, and pinned footer.
"use client";

import { useOptimistic, useState, useTransition } from "react";

import { Button, ResponsiveModal } from "@/components/ui";
import { collectTransitionPromise } from "@/features/discovery/directory-filter-url";
import { KitchenFilterSections } from "@/features/discovery/filter-sheet-sections";

import type {
  DirectoryLocalityOption,
  KitchenFiltersDraft,
} from "@/features/discovery/filter-sheet-sections";

export type { DirectoryLocalityOption, KitchenFiltersDraft };

export interface KitchenFiltersSheetProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly currentFilters: KitchenFiltersDraft;
  readonly localities: readonly DirectoryLocalityOption[];
  readonly hasCoordinates: boolean;
  readonly onApply: (filters: KitchenFiltersDraft) => void | Promise<void>;
}

const EMPTY_DRAFT: KitchenFiltersDraft = {
  sort: null,
  accepting: false,
  verified: false,
  tiffin: false,
  slot: null,
  veg: false,
  locality: null,
};

/**
 * Adaptive filter drawer (`BottomSheet` on `< sm`, `Dialog` on `sm+`) with local draft state,
 * 5 real filter sections, and a pinned `Clear all` / `Apply Filters` footer.
 */
export function KitchenFiltersSheet({
  open,
  onOpenChange,
  currentFilters,
  localities,
  hasCoordinates,
  onApply,
}: KitchenFiltersSheetProps) {
  const [isPending, startTransition] = useTransition();
  const [pendingAction, setPendingAction] = useOptimistic<"apply" | "clear" | null>(null);
  const [prevOpen, setPrevOpen] = useState(open);
  const [draft, setDraft] = useState<KitchenFiltersDraft>(currentFilters);

  if (open && !prevOpen) {
    setPrevOpen(true);
    setDraft(currentFilters);
  } else if (!open && prevOpen) {
    setPrevOpen(false);
  }

  function runSheetTransition(action: "apply" | "clear", nextDraft: KitchenFiltersDraft) {
    startTransition(() => {
      setPendingAction(action);
      const pending = collectTransitionPromise([onApply(nextDraft)]);
      if (pending) return pending.then(() => onOpenChange(false));
      onOpenChange(false);
      return undefined;
    });
  }

  function handleClearAll() {
    setDraft(EMPTY_DRAFT);
    runSheetTransition("clear", EMPTY_DRAFT);
  }

  const footer = (
    <div className="border-border-subtle flex w-full items-center gap-3 border-t pt-3">
      <Button
        type="button"
        variant="ghost"
        size="lg"
        className="min-h-[48px] flex-1"
        disabled={isPending}
        loading={isPending && pendingAction === "clear"}
        loadingText="Clearing..."
        onClick={handleClearAll}
      >
        Clear all
      </Button>
      <Button
        type="button"
        variant="primary"
        size="lg"
        className="min-h-[48px] flex-1"
        disabled={isPending}
        loading={isPending && pendingAction === "apply"}
        loadingText="Applying..."
        onClick={() => runSheetTransition("apply", draft)}
      >
        Apply Filters
      </Button>
    </div>
  );

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={onOpenChange}
      title="Filter & sort kitchens"
      description="Narrow kitchens by sorting, verification, meal slot, dietary preference, or locality."
      footer={footer}
      className="sm:max-w-lg"
    >
      <div
        data-testid="kitchen-filters-sheet"
        aria-busy={isPending || undefined}
        className="max-h-[48dvh] space-y-5 overflow-y-auto overscroll-y-contain pr-1 sm:max-h-[56dvh]"
      >
        <KitchenFilterSections
          draft={draft}
          localities={localities}
          hasCoordinates={hasCoordinates}
          disabled={isPending}
          onUpdateDraft={setDraft}
        />
      </div>
    </ResponsiveModal>
  );
}
