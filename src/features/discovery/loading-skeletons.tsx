// src/features/discovery/loading-skeletons.tsx
// Shared layout-matched skeleton building blocks for Next.js App Router loading.tsx boundaries.
import { BrandLogo } from "@/components/brand/brand-logo";
import { Card, CardHeader, Skeleton } from "@/components/ui";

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
      aria-busy="true"
      aria-live="polite"
      aria-label={label}
      className="bg-bg flex min-h-screen w-full flex-col"
    >
      <span className="sr-only">{label}</span>
      <div
        aria-hidden="true"
        className="border-border bg-surface/85 sticky top-0 z-[var(--z-sticky)] w-full border-b"
      >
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

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-8 px-4 pt-6 pb-24 sm:px-6 sm:pt-8 lg:px-8 lg:pb-12">
        {children}
      </main>
    </div>
  );
}

/**
 * Card placeholder matching borderless tappable `KitchenCard` geometry (16/10 media + 2-line body).
 */
export function KitchenCardSkeleton() {
  return (
    <Card className="bg-surface overflow-hidden rounded-[20px] border-0 shadow-sm">
      <Skeleton className="aspect-[16/10] w-full rounded-none" />
      <CardHeader className="gap-2.5 p-4">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-4 w-20" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-6 w-24 rounded-[var(--badge-radius)]" />
          <Skeleton className="h-6 w-32 rounded-[var(--badge-radius)]" />
        </div>
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-4/5" />
      </CardHeader>
    </Card>
  );
}
