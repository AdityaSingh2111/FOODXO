// src/app/subscriptions/loading.tsx
// Customer Tiffin Hub App Router loading boundary matching /subscriptions card grid.
import { Card, CardContent, CardHeader, Skeleton } from "@/components/ui";
import { MarketplaceLoadingShell } from "@/features/discovery/loading-skeletons";

function SubscriptionCardSkeleton() {
  return (
    <Card className="flex flex-col justify-between">
      <CardHeader className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-6 w-24 rounded-[var(--badge-radius)]" />
        </div>
        <Skeleton className="h-6 w-3/4" />
        <Skeleton className="h-4 w-2/3" />
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="border-border-subtle bg-surface-muted grid grid-cols-2 gap-3 rounded-[var(--radius-md)] border p-3">
          <div className="space-y-1.5">
            <Skeleton className="h-3.5 w-20" />
            <Skeleton className="h-4 w-24" />
          </div>
          <div className="space-y-1.5">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-4 w-28" />
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-6 w-20" />
          <Skeleton className="h-11 w-36 rounded-[var(--btn-radius)]" />
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Displays layout-matched subscription card skeletons while `/subscriptions` streams.
 */
export default function CustomerSubscriptionsLoading() {
  return (
    <MarketplaceLoadingShell label="Loading your tiffin subscriptions" headerVariant="compact">
      <div className="space-y-3 lg:space-y-6">
        <div className="hidden flex-wrap items-center justify-between gap-3 lg:flex">
          <div className="space-y-2">
            <Skeleton className="h-9 w-40" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <Skeleton className="h-11 w-36 rounded-[var(--btn-radius)]" />
        </div>
        <Skeleton className="h-11 w-full rounded-[var(--card-radius)] sm:hidden" />

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <SubscriptionCardSkeleton />
          <SubscriptionCardSkeleton />
          <div className="hidden md:block">
            <SubscriptionCardSkeleton />
          </div>
          <div className="hidden md:block">
            <SubscriptionCardSkeleton />
          </div>
        </div>
      </div>
    </MarketplaceLoadingShell>
  );
}
