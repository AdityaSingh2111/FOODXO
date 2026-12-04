// src/app/checkout/loading.tsx
// Checkout App Router loading skeleton matching 7/5 desktop split and stacked mobile summary cards.
import { Skeleton } from "@/components/ui";
import { MarketplaceLoadingShell } from "@/features/discovery/loading-skeletons";

/**
 * Displays address, delivery slot, and itemised bill skeletons while `/checkout` streams.
 */
export default function CheckoutLoading() {
  return (
    <MarketplaceLoadingShell label="Loading checkout" headerVariant="compact">
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Skeleton className="h-7 w-40 sm:w-52" />
          <Skeleton className="h-4 w-64 sm:w-80" />
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          <div className="space-y-4 lg:col-span-7">
            <div className="bg-surface ring-border-subtle/60 space-y-3 rounded-[var(--card-radius)] p-4 ring-1 sm:p-5">
              <Skeleton className="h-5 w-36" />
              <div className="grid gap-2.5 sm:grid-cols-2">
                <Skeleton className="h-24 w-full rounded-[var(--radius-md)]" />
                <Skeleton className="h-24 w-full rounded-[var(--radius-md)]" />
              </div>
            </div>

            <div className="bg-surface ring-border-subtle/60 space-y-3 rounded-[var(--card-radius)] p-4 ring-1 sm:p-5">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-14 w-full rounded-[var(--radius-md)]" />
              <Skeleton className="h-14 w-full rounded-[var(--radius-md)]" />
            </div>

            <div className="bg-surface ring-border-subtle/60 space-y-2.5 rounded-[var(--card-radius)] p-4 ring-1 sm:p-5">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-11 w-full rounded-[var(--radius-md)]" />
            </div>
          </div>

          <div className="bg-surface ring-border-subtle/60 space-y-3.5 rounded-[var(--card-radius)] p-4 ring-1 sm:p-5 lg:col-span-5">
            <Skeleton className="h-5 w-32" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
              <Skeleton className="h-6 w-full pt-1" />
            </div>
            <Skeleton className="h-12 w-full rounded-[var(--radius-md)]" />
          </div>
        </div>
      </div>
    </MarketplaceLoadingShell>
  );
}
