// src/app/loading.tsx
// Homepage App Router loading boundary mirroring food-first hero, circular craving tiles, and kitchen shelf.
import { Skeleton } from "@/components/ui/skeleton";
import {
  KitchenCardSkeleton,
  MarketplaceLoadingShell,
} from "@/features/discovery/loading-skeletons";

/**
 * Displays a layout-matched food-first homepage skeleton while the landing route streams.
 */
export default function RootLoading() {
  return (
    <MarketplaceLoadingShell label="Loading page">
      <div className="bg-surface ring-border-subtle/60 overflow-hidden rounded-[var(--card-radius)] shadow-[var(--shadow-sm)] ring-1 lg:grid lg:grid-cols-12">
        <div className="space-y-3 p-5 sm:p-6 lg:col-span-7 lg:p-8">
          <Skeleton className="h-6 w-36 rounded-[var(--badge-radius)]" />
          <Skeleton className="h-9 w-5/6 sm:h-11" />
          <Skeleton className="h-5 w-full max-w-md" />
          <Skeleton className="h-12 w-40 rounded-[var(--btn-radius)]" />
        </div>
        <Skeleton className="hidden min-h-[296px] w-full rounded-none lg:col-span-5 lg:block" />
      </div>

      <div className="space-y-2.5">
        <Skeleton className="h-5 w-44" />
        <div className="flex gap-3.5 overflow-hidden py-1">
          {[1, 2, 3, 4, 5, 6].map((item) => (
            <div key={item} className="flex min-w-[72px] shrink-0 flex-col items-center gap-1.5">
              <Skeleton className="size-16 rounded-full" />
              <Skeleton className="h-3 w-14" />
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3.5">
        <div className="flex items-center justify-between">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-5 w-28" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <KitchenCardSkeleton />
          <KitchenCardSkeleton />
          <div className="hidden lg:block">
            <KitchenCardSkeleton />
          </div>
        </div>
      </div>
    </MarketplaceLoadingShell>
  );
}
