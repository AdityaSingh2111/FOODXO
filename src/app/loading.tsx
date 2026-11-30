// src/app/loading.tsx
// Homepage App Router loading boundary rendering CLS-safe hero, trust, and kitchen card skeletons.
import { Card, CardContent, Skeleton } from "@/components/ui";
import {
  KitchenCardSkeleton,
  MarketplaceLoadingShell,
} from "@/features/discovery/loading-skeletons";

/**
 * Displays a layout-matched homepage skeleton while the landing route streams.
 */
export default function RootLoading() {
  return (
    <MarketplaceLoadingShell label="Loading page">
      <div className="border-border-subtle bg-surface rounded-[var(--card-radius)] border p-4 sm:p-8 lg:p-12">
        <div className="grid gap-6 lg:grid-cols-12 lg:items-center lg:gap-8">
          <div className="space-y-4 lg:col-span-7">
            <div className="flex items-center gap-2">
              <Skeleton className="h-6 w-24 rounded-[var(--badge-radius)]" />
              <Skeleton className="h-4 w-44" />
            </div>
            <Skeleton className="h-11 w-5/6 sm:h-14" />
            <Skeleton className="h-5 w-full max-w-lg" />
            <div className="flex flex-wrap gap-3 pt-1">
              <Skeleton className="h-12 w-44 rounded-[var(--btn-radius)]" />
              <Skeleton className="h-12 w-48 rounded-[var(--btn-radius)]" />
            </div>
          </div>

          <div className="lg:col-span-5">
            <Card className="overflow-hidden">
              <Skeleton className="aspect-[16/10] w-full rounded-none" />
              <CardContent className="space-y-2.5 p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <Skeleton className="h-5 w-40" />
                  <Skeleton className="h-5 w-24 rounded-[var(--badge-radius)]" />
                </div>
                <Skeleton className="h-14 w-full rounded-[var(--radius-lg)]" />
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Skeleton className="h-24 w-full rounded-[var(--card-radius)]" />
        <Skeleton className="h-24 w-full rounded-[var(--card-radius)]" />
        <Skeleton className="h-24 w-full rounded-[var(--card-radius)]" />
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-10 w-32 rounded-[var(--btn-radius)]" />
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
