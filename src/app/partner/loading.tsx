// src/app/partner/loading.tsx
// Partner chef overview App Router loading skeleton matching hero, benefits grid, and guidelines.
import { Card, CardContent, CardHeader, Skeleton } from "@/components/ui";
import { MarketplaceLoadingShell } from "@/features/discovery/loading-skeletons";

/**
 * Displays a layout-matched shimmer skeleton while `/partner` streams.
 */
export default function PartnerLoading() {
  return (
    <MarketplaceLoadingShell label="Loading partner chef overview" headerVariant="compact">
      <div className="space-y-5 sm:space-y-8">
        <div className="border-border-subtle bg-surface rounded-[var(--card-radius)] border p-4 sm:p-8">
          <div className="max-w-3xl space-y-2.5 sm:space-y-4">
            <Skeleton className="hidden h-6 w-44 rounded-[var(--badge-radius)] sm:block" />
            <Skeleton className="h-8 w-5/6 sm:h-10" />
            <Skeleton className="h-4 w-full max-w-2xl sm:h-5" />
            <div className="flex flex-wrap items-center gap-2.5 pt-0.5 sm:gap-3 sm:pt-1">
              <Skeleton className="h-12 w-48 rounded-[var(--btn-radius)]" />
              <Skeleton className="h-12 w-40 rounded-[var(--btn-radius)]" />
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <Skeleton className="h-7 w-64 sm:h-8" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {[1, 2, 3].map((item) => (
              <Card key={item}>
                <CardHeader className="space-y-2">
                  <Skeleton className="size-10 rounded-[var(--radius-md)]" />
                  <Skeleton className="h-5 w-4/5" />
                </CardHeader>
                <CardContent className="space-y-1.5 pt-0">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-5/6" />
                </CardContent>
              </Card>
            ))}
          </div>
        </div>

        <div className="border-border-subtle bg-surface space-y-5 rounded-[var(--card-radius)] border p-6 sm:p-8">
          <div className="space-y-2">
            <Skeleton className="h-7 w-72 max-w-full" />
            <Skeleton className="h-4 w-96 max-w-full" />
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {[1, 2, 3, 4].map((item) => (
              <Skeleton key={item} className="h-20 w-full rounded-[var(--radius-md)]" />
            ))}
          </div>
        </div>
      </div>
    </MarketplaceLoadingShell>
  );
}
