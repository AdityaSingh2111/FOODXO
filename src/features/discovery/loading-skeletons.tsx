// src/features/discovery/loading-skeletons.tsx
// Shared layout-matched skeleton building blocks for Next.js App Router loading.tsx boundaries.
import { BrandLogo } from "@/components/brand/brand-logo";
import { Card, CardContent, CardFooter, CardHeader, Skeleton } from "@/components/ui";

export interface MarketplaceLoadingShellProps {
  /** Accessible status label announced while the route segment streams. */
  readonly label: string;
  /** Route-specific skeleton layout matching the resolved page structure. */
  readonly children: React.ReactNode;
}

/**
 * Shared marketplace skeleton shell matching `MarketplaceShell` sticky header and container widths.
 */
export function MarketplaceLoadingShell({ label, children }: MarketplaceLoadingShellProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className="bg-bg flex min-h-screen w-full flex-col"
    >
      <div className="border-border bg-surface/85 sticky top-0 z-[var(--z-sticky)] w-full border-b">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:h-16 lg:px-8 lg:py-0">
          <div className="flex items-center gap-3">
            <BrandLogo variant="full" size="sm" decorative />
            <Skeleton className="hidden h-9 w-36 rounded-[var(--badge-radius)] sm:block" />
          </div>
          <Skeleton className="hidden h-10 max-w-xs flex-1 rounded-[var(--radius-md)] lg:block" />
          <div className="flex items-center gap-2">
            <Skeleton className="h-10 w-20 rounded-[var(--badge-radius)]" />
            <Skeleton className="h-10 w-20 rounded-[var(--badge-radius)]" />
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-7xl flex-1 space-y-8 px-4 pt-6 pb-10 sm:px-6 sm:pt-8 lg:px-8 lg:pb-12">
        {children}
      </div>
    </div>
  );
}

/**
 * Card placeholder matching photo-first `KitchenCard` geometry (16/10 media + live status row).
 */
export function KitchenCardSkeleton() {
  return (
    <Card className="overflow-hidden">
      <Skeleton className="aspect-[16/10] w-full rounded-none" />
      <CardHeader className="gap-2.5 pb-2">
        <div className="flex items-center gap-2">
          <Skeleton className="h-6 w-28 rounded-[var(--badge-radius)]" />
          <Skeleton className="h-6 w-32 rounded-[var(--badge-radius)]" />
        </div>
        <Skeleton className="h-6 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
      </CardHeader>
      <CardContent className="pt-0">
        <Skeleton className="h-3.5 w-36" />
      </CardContent>
      <CardFooter className="border-border-subtle border-t pt-3">
        <Skeleton className="h-11 w-full rounded-[var(--btn-radius)]" />
      </CardFooter>
    </Card>
  );
}
