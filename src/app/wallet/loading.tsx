// src/app/wallet/loading.tsx
// App Router loading skeleton matching `/wallet` KPI balance cards and passbook rows cleanly.
import { Card, CardContent, CardHeader, Skeleton } from "@/components/ui";
import { MarketplaceLoadingShell } from "@/features/discovery/loading-skeletons";

/** Displays layout-matched skeleton cards while `/wallet` streams. */
export default function WalletLoading() {
  return (
    <MarketplaceLoadingShell label="Loading credits passbook" headerVariant="compact">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-8 w-44" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <Skeleton className="h-12 w-32 rounded-[var(--btn-radius)]" />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Skeleton className="h-28 rounded-[var(--card-radius)]" />
          <Skeleton className="h-28 rounded-[var(--card-radius)]" />
          <Skeleton className="h-28 rounded-[var(--card-radius)]" />
        </div>

        <Card>
          <CardHeader>
            <Skeleton className="h-5 w-36" />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </CardContent>
        </Card>
      </div>
    </MarketplaceLoadingShell>
  );
}
