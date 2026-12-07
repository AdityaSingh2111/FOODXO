// src/features/discovery/kitchen-directory-load-more.tsx
// Accessible 44px+ progressive reveal trigger loading subsequent /kitchens Server Component batches.
"use client";

import { ChevronDown, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { Button } from "@/components/ui/button";

export interface KitchenDirectoryLoadMoreProps {
  readonly shownCount: number;
  readonly totalCount: number;
  readonly batchSize: number;
  readonly nextUrl: string;
}

/**
 * Progressively expands capped initial `/kitchens` SSR batches without resetting scroll position.
 */
export function KitchenDirectoryLoadMore({
  shownCount,
  totalCount,
  batchSize,
  nextUrl,
}: KitchenDirectoryLoadMoreProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const remaining = Math.max(0, totalCount - shownCount);
  if (remaining <= 0) {
    return null;
  }

  const nextBatch = Math.min(batchSize, remaining);

  function handleShowMore(): void {
    if (isPending) return;
    startTransition(() => {
      router.replace(nextUrl, { scroll: false });
    });
  }

  return (
    <div
      data-testid="kitchen-directory-load-more"
      className="flex flex-col items-center gap-2 pt-3"
    >
      <p className="text-text-secondary tabular-nums-currency text-xs font-medium">
        Showing {shownCount} of {totalCount} home kitchens
      </p>
      <Button
        type="button"
        variant="outline"
        size="lg"
        disabled={isPending}
        aria-busy={isPending || undefined}
        onClick={handleShowMore}
        className="min-h-[var(--control-hit-size)] min-w-[220px] gap-2"
      >
        {isPending ? (
          <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
        ) : (
          <ChevronDown aria-hidden="true" className="size-4" />
        )}
        <span>
          {isPending
            ? "Loading kitchens…"
            : `Show ${nextBatch} more kitchens (${remaining} remaining)`}
        </span>
      </Button>
    </div>
  );
}
