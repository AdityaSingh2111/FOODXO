// src/app/support/loading.tsx
// Support hub App Router loading skeleton matching hero, quick-help cards, contact strip, and FAQs.
import { Card, CardContent, CardFooter, CardHeader, Skeleton } from "@/components/ui";
import { MarketplaceLoadingShell } from "@/features/discovery/loading-skeletons";

function SupportRoutingCardSkeleton() {
  return (
    <Card className="flex flex-col justify-between">
      <CardHeader className="space-y-2.5">
        <Skeleton className="size-10 rounded-[var(--radius-md)]" />
        <Skeleton className="h-5 w-4/5" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
      </CardHeader>
      <CardFooter className="flex gap-2 pt-2">
        <Skeleton className="h-11 w-32 rounded-[var(--btn-radius)]" />
        <Skeleton className="h-11 w-28 rounded-[var(--btn-radius)]" />
      </CardFooter>
    </Card>
  );
}

/**
 * Displays a layout-matched shimmer skeleton while `/support` streams.
 */
export default function SupportLoading() {
  return (
    <MarketplaceLoadingShell label="Loading support hub" headerVariant="compact">
      <div className="mx-auto w-full max-w-5xl space-y-8">
        <div className="border-border-subtle bg-surface space-y-3 rounded-[var(--card-radius)] border p-6 sm:p-8">
          <Skeleton className="h-6 w-36 rounded-[var(--badge-radius)]" />
          <Skeleton className="h-9 w-64" />
          <Skeleton className="h-5 w-full max-w-xl" />
        </div>

        <div className="space-y-4">
          <Skeleton className="h-7 w-44" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <SupportRoutingCardSkeleton />
            <SupportRoutingCardSkeleton />
            <SupportRoutingCardSkeleton />
          </div>
        </div>

        <Card>
          <CardHeader className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Skeleton className="h-7 w-52" />
              <Skeleton className="h-6 w-48 rounded-[var(--badge-radius)]" />
            </div>
            <Skeleton className="h-4 w-80 max-w-full" />
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Skeleton className="h-11 w-40 rounded-[var(--btn-radius)]" />
            <Skeleton className="h-11 w-40 rounded-[var(--btn-radius)]" />
          </CardContent>
        </Card>

        <div className="space-y-3">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-64 w-full rounded-[var(--card-radius)]" />
        </div>
      </div>
    </MarketplaceLoadingShell>
  );
}
