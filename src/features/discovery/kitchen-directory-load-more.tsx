// src/features/discovery/kitchen-directory-load-more.tsx
// Accessible, crawler-friendly progressive reveal link loading subsequent /kitchens batches.
import { ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { PendingActionLink } from "@/components/ui/pending-action-link";

export interface KitchenDirectoryLoadMoreProps {
  readonly shownCount: number;
  readonly totalCount: number;
  readonly batchSize: number;
  readonly nextUrl: string;
}

/**
 * Progressively expands capped initial `/kitchens` SSR batches via a real `<Link>`
 * so both users and search crawlers can traverse beyond the initial batch without scroll jumps.
 */
export function KitchenDirectoryLoadMore({
  shownCount,
  totalCount,
  batchSize,
  nextUrl,
}: KitchenDirectoryLoadMoreProps) {
  const remaining = Math.max(0, totalCount - shownCount);
  if (remaining <= 0) {
    return null;
  }

  const nextBatch = Math.min(batchSize, remaining);

  return (
    <div
      data-testid="kitchen-directory-load-more"
      className="flex flex-col items-center gap-2 pt-3"
    >
      <p className="text-text-secondary tabular-nums-currency text-xs font-medium">
        Showing {shownCount} of {totalCount} home kitchens
      </p>
      <Button
        asChild
        variant="outline"
        size="lg"
        className="min-h-[var(--control-hit-size)] min-w-[220px] gap-2"
      >
        <PendingActionLink href={nextUrl} replace scroll={false} spinnerPlacement="end">
          <ChevronDown aria-hidden="true" className="size-4" />
          <span>
            Show {nextBatch} more kitchens ({remaining} remaining)
          </span>
        </PendingActionLink>
      </Button>
    </div>
  );
}
