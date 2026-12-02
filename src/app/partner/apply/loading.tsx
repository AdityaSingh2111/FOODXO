// src/app/partner/apply/loading.tsx
// Chef onboarding wizard App Router loading skeleton matching slim progress bar and form fields.
import { Skeleton } from "@/components/ui";
import { MarketplaceLoadingShell } from "@/features/discovery/loading-skeletons";

/**
 * Displays a layout-matched shimmer skeleton while `/partner/apply` authenticates and streams.
 */
export default function PartnerApplyLoading() {
  return (
    <MarketplaceLoadingShell label="Loading chef onboarding application" headerVariant="compact">
      <div className="space-y-0 lg:space-y-6">
        <div className="hidden items-center justify-between lg:flex">
          <Skeleton className="h-11 w-40 rounded-[var(--btn-radius)]" />
        </div>

        <div className="sm:border-border-subtle sm:bg-surface space-y-4 sm:rounded-[var(--card-radius)] sm:border sm:p-6 sm:shadow-[var(--shadow-sm)]">
          <div className="space-y-2 sm:space-y-3">
            <Skeleton className="hidden h-8 w-72 sm:block" />
            <div className="space-y-1.5 py-0.5 sm:hidden">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-3.5 w-44" />
                <Skeleton className="h-3 w-8" />
              </div>
              <Skeleton className="h-1.5 w-full rounded-full" />
            </div>
            <div className="hidden gap-2 sm:grid sm:grid-cols-4">
              {[1, 2, 3, 4].map((step) => (
                <Skeleton key={step} className="h-9 w-full rounded-[var(--radius-md)]" />
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {[1, 2, 3, 4].map((field) => (
              <div key={field} className="space-y-1.5">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-11 w-full rounded-[var(--input-radius)]" />
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <Skeleton className="h-4 w-44" />
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <Skeleton className="h-11 w-full rounded-[var(--radius-md)]" />
              <Skeleton className="h-11 w-full rounded-[var(--radius-md)]" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-11 w-full rounded-[var(--input-radius)]" />
          </div>

          <Skeleton className="h-40 w-full rounded-[var(--radius-lg)]" />

          <div className="flex items-center justify-between pt-2">
            <span />
            <Skeleton className="h-11 w-44 rounded-[var(--btn-radius)]" />
          </div>
        </div>
      </div>
    </MarketplaceLoadingShell>
  );
}
