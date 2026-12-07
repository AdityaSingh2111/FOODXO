// src/app/kitchens/[slug]/loading.tsx
// Kitchen storefront App Router loading boundary matching horizontal dish rows and 65/35 bag split.
import { Skeleton } from "@/components/ui/skeleton";
import { MarketplaceLoadingShell } from "@/features/discovery/loading-skeletons";

function DishRowSkeleton() {
  return (
    <div className="flex items-start justify-between gap-4 py-4">
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex items-center gap-2">
          <Skeleton className="size-4 rounded-sm" />
          <Skeleton className="h-5 w-20 rounded-[var(--badge-radius)]" />
        </div>
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-5 w-16" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-3.5 w-1/2" />
      </div>
      <div className="relative w-[108px] shrink-0 pb-5">
        <Skeleton className="h-[108px] w-[108px] rounded-2xl" />
        <Skeleton className="absolute bottom-0 left-1/2 h-11 w-24 -translate-x-1/2 rounded-xl" />
      </div>
    </div>
  );
}

/**
 * Displays storefront hero, tabs, horizontal dish rows, and bag skeletons while `/kitchens/[slug]` streams.
 */
export default function KitchenStorefrontLoading() {
  return (
    <MarketplaceLoadingShell label="Loading kitchen storefront" headerVariant="compact">
      <div className="space-y-2.5 sm:space-y-5">
        <div className="space-y-2 sm:space-y-3">
          <Skeleton className="h-32 w-full rounded-[var(--card-radius)] sm:h-48" />

          <div className="bg-surface ring-border-subtle/60 space-y-2 rounded-[var(--card-radius)] px-3 py-2.5 shadow-[var(--shadow-sm)] ring-1 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-6 w-48 sm:h-7 sm:w-72" />
              <Skeleton className="h-5 w-16 rounded-[var(--badge-radius)]" />
            </div>
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-11 w-32 rounded-[var(--badge-radius)]" />
            </div>
          </div>
        </div>

        <div className="border-border-subtle flex gap-6 border-b pb-2">
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-6 w-28" />
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          <div className="min-w-0 space-y-5 lg:col-span-8">
            <div className="flex items-center gap-2 overflow-hidden">
              <Skeleton className="h-10 w-24 shrink-0 rounded-[var(--badge-radius)]" />
              <Skeleton className="h-10 w-20 shrink-0 rounded-[var(--badge-radius)]" />
              <Skeleton className="h-10 w-20 shrink-0 rounded-[var(--badge-radius)]" />
              <Skeleton className="h-10 w-20 shrink-0 rounded-[var(--badge-radius)]" />
            </div>

            <Skeleton className="h-7 w-72" />

            <div className="divide-border-subtle grid grid-cols-1 divide-y">
              <DishRowSkeleton />
              <DishRowSkeleton />
              <DishRowSkeleton />
              <DishRowSkeleton />
            </div>
          </div>

          <div className="bg-surface ring-border-subtle/60 hidden space-y-4 rounded-[var(--card-radius)] p-5 shadow-[var(--shadow-sm)] ring-1 lg:col-span-4 lg:block">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-14 w-full rounded-[var(--radius-lg)]" />
            <Skeleton className="h-24 w-full rounded-[var(--radius-lg)]" />
            <Skeleton className="h-12 w-full rounded-[var(--btn-radius)]" />
          </div>
        </div>
      </div>
    </MarketplaceLoadingShell>
  );
}
