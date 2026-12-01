// src/app/kitchens/[slug]/loading.tsx
// Kitchen storefront App Router loading boundary matching horizontal dish rows and 65/35 bag split.
import { Skeleton } from "@/components/ui";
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
    <MarketplaceLoadingShell label="Loading kitchen storefront">
      <div className="flex items-center gap-2">
        <Skeleton className="h-9 w-24 rounded-[var(--btn-radius)]" />
        <Skeleton className="h-4 w-32" />
      </div>

      <div className="border-border-subtle bg-surface space-y-4 rounded-[var(--card-radius)] border p-5 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-4 w-44" />
            <Skeleton className="h-9 w-64 sm:w-80" />
          </div>
          <div className="flex items-center gap-3">
            <Skeleton className="h-7 w-32 rounded-[var(--badge-radius)]" />
            <Skeleton className="h-11 w-24 rounded-[var(--btn-radius)]" />
          </div>
        </div>
        <Skeleton className="h-5 w-full max-w-2xl" />
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-6 w-36 rounded-[var(--badge-radius)]" />
          <Skeleton className="h-6 w-48 rounded-[var(--badge-radius)]" />
        </div>
        <Skeleton className="h-9 w-full max-w-md rounded-[var(--radius-md)]" />
      </div>

      <Skeleton className="h-12 w-full max-w-md rounded-[var(--radius-lg)]" />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="min-w-0 space-y-5 lg:col-span-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Skeleton className="h-12 w-full max-w-xs rounded-[var(--radius-lg)]" />
            <div className="flex items-center gap-2 overflow-hidden">
              <Skeleton className="h-11 w-16 shrink-0 rounded-[var(--badge-radius)]" />
              <Skeleton className="h-11 w-24 shrink-0 rounded-[var(--badge-radius)]" />
              <Skeleton className="h-11 w-16 shrink-0 rounded-[var(--badge-radius)]" />
              <Skeleton className="h-11 w-20 shrink-0 rounded-[var(--badge-radius)]" />
            </div>
          </div>

          <Skeleton className="h-12 w-full rounded-[var(--card-radius)]" />

          <div className="divide-border-subtle divide-y lg:grid lg:grid-cols-2 lg:gap-x-8 lg:divide-y-0">
            <DishRowSkeleton />
            <DishRowSkeleton />
            <DishRowSkeleton />
            <DishRowSkeleton />
          </div>
        </div>

        <div className="border-border bg-surface-raised hidden space-y-4 rounded-[var(--card-radius)] border p-5 lg:col-span-4 lg:block">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-14 w-full rounded-[var(--radius-lg)]" />
          <Skeleton className="h-24 w-full rounded-[var(--radius-lg)]" />
          <Skeleton className="h-12 w-full rounded-[var(--btn-radius)]" />
        </div>
      </div>
    </MarketplaceLoadingShell>
  );
}
