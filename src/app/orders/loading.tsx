// src/app/orders/loading.tsx
// Customer orders App Router loading boundary matching /orders header, filter tabs, and OrderSummaryCard grid.
import { Card, CardContent, CardFooter, CardHeader, Skeleton } from "@/components/ui";
import { MarketplaceLoadingShell } from "@/features/discovery/loading-skeletons";

function OrderCardSkeleton() {
  return (
    <Card className="overflow-hidden">
      <CardHeader className="gap-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-5 w-44 max-w-full" />
          </div>
          <Skeleton className="h-6 w-24 shrink-0 rounded-[var(--badge-radius)]" />
        </div>
      </CardHeader>

      <CardContent className="space-y-2.5">
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-3.5 w-48 max-w-full" />
      </CardContent>

      <CardFooter className="border-border-subtle bg-surface items-center justify-between gap-2 border-t pt-3">
        <Skeleton className="h-6 w-20" />
        <Skeleton className="h-11 w-32 rounded-[var(--btn-radius)]" />
      </CardFooter>
    </Card>
  );
}

/**
 * Displays layout-matched order card skeletons while `/orders` streams.
 */
export default function CustomerOrdersLoading() {
  return (
    <MarketplaceLoadingShell label="Loading your orders" headerVariant="compact">
      <div className="space-y-4">
        <div className="hidden flex-wrap items-center justify-between gap-3 lg:flex">
          <div className="min-w-0 space-y-2">
            <Skeleton className="h-8 w-40 sm:h-9 sm:w-48" />
            <Skeleton className="h-4 w-80 max-w-full" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton className="h-11 w-28 rounded-[var(--btn-radius)]" />
            <Skeleton className="h-11 w-28 rounded-[var(--btn-radius)]" />
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-hidden">
          <Skeleton className="h-11 w-20 shrink-0 rounded-[var(--badge-radius)]" />
          <Skeleton className="h-11 w-24 shrink-0 rounded-[var(--badge-radius)]" />
          <Skeleton className="h-11 w-28 shrink-0 rounded-[var(--badge-radius)]" />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <OrderCardSkeleton />
          <OrderCardSkeleton />
          <OrderCardSkeleton />
        </div>
      </div>
    </MarketplaceLoadingShell>
  );
}
