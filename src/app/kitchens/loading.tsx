// src/app/kitchens/loading.tsx
// Directory App Router loading boundary matching /kitchens filters and photo-first kitchen grid.
import { Skeleton } from "@/components/ui/skeleton";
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
      <div className="border-border-subtle flex flex-wrap items-center justify-between gap-2 border-b pb-2">
        <div className="flex items-center gap-2">
          <Skeleton className="h-11 w-24 rounded-[var(--badge-radius)]" />
          <Skeleton className="h-11 w-36 rounded-[var(--badge-radius)]" />
        </div>
        <Skeleton className="h-4 w-20" />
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
