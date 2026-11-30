// src/app/kitchens/loading.tsx
// Directory App Router loading boundary matching /kitchens filters and photo-first kitchen grid.
import { Skeleton } from "@/components/ui";
import {
  KitchenCardSkeleton,
  MarketplaceLoadingShell,
} from "@/features/discovery/loading-skeletons";

/**
 * Displays directory heading, filter toolbar, and kitchen card skeletons while `/kitchens` streams.
 */
export default function KitchensDirectoryLoading() {
  return (
    <MarketplaceLoadingShell label="Loading home kitchens directory">
      <div className="space-y-2">
        <Skeleton className="h-9 w-64 sm:h-10 sm:w-80" />
        <Skeleton className="h-5 w-full max-w-xl" />
      </div>

      <div className="border-border-subtle bg-surface space-y-3 rounded-[var(--card-radius)] border p-4 sm:p-5">
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-11 w-28 rounded-[var(--badge-radius)]" />
          <Skeleton className="h-11 w-24 rounded-[var(--badge-radius)]" />
          <Skeleton className="h-11 w-28 rounded-[var(--badge-radius)]" />
          <Skeleton className="h-11 w-24 rounded-[var(--badge-radius)]" />
          <Skeleton className="h-11 w-36 rounded-[var(--badge-radius)]" />
        </div>
        <Skeleton className="h-4 w-44" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <KitchenCardSkeleton />
        <KitchenCardSkeleton />
        <KitchenCardSkeleton />
        <KitchenCardSkeleton />
        <div className="hidden sm:block">
          <KitchenCardSkeleton />
        </div>
        <div className="hidden lg:block">
          <KitchenCardSkeleton />
        </div>
      </div>
    </MarketplaceLoadingShell>
  );
}
