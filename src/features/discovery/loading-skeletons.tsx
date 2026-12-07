// src/features/discovery/loading-skeletons.tsx
// Shared layout-matched skeleton building blocks for Next.js App Router loading.tsx boundaries.
import { BrandLogo } from "@/components/brand/brand-logo";
import { Card, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export interface MarketplaceLoadingShellProps {
  /** Accessible status label announced while the route segment streams. */
  readonly label: string;
  /** Matches `113px` discovery header vs `56px` compact mobile subheader to avoid CLS. */
  readonly headerVariant?: "discovery" | "compact" | undefined;
  /** Route-specific skeleton layout matching the resolved page structure. */
  readonly children: React.ReactNode;
}

/**
 * Shared marketplace skeleton shell matching `MarketplaceShell` sticky header and container widths.
 */
export function MarketplaceLoadingShell({
  label,
  headerVariant = "discovery",
  children,
}: MarketplaceLoadingShellProps) {
  const isCompact = headerVariant === "compact";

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
        data-testid="loading-skeleton-header"
        data-header-variant={headerVariant}
        className={
          isCompact
            ? "border-border bg-surface/90 sticky top-0 z-[var(--z-sticky)] h-[calc(3.5rem+env(safe-area-inset-top))] w-full border-b pt-[env(safe-area-inset-top)] lg:h-16 lg:pt-0"
            : "border-border bg-surface/90 sticky top-0 z-[var(--z-sticky)] h-[calc(var(--header-mobile-height)+env(safe-area-inset-top))] w-full border-b pt-[env(safe-area-inset-top)] lg:h-16 lg:pt-0"
        }
      >
        {isCompact ? (
          <div className="mx-auto flex h-14 w-full max-w-7xl items-center justify-between gap-3 px-3 sm:px-6 lg:h-16 lg:px-8">
            <div className="flex items-center gap-2 lg:gap-3">
              <Skeleton className="size-10 rounded-full lg:hidden" />
              <Skeleton className="h-5 w-32 lg:hidden" />
              <div className="hidden items-center gap-3 lg:flex">
                <BrandLogo variant="full" size="sm" decorative />
                <Skeleton className="h-9 w-36 rounded-[var(--badge-radius)]" />
              </div>
            </div>
            <Skeleton className="hidden h-10 max-w-xs flex-1 rounded-[var(--radius-md)] lg:block" />
            <div className="flex items-center gap-2">
              <Skeleton className="size-10 rounded-full lg:hidden" />
              <Skeleton className="hidden h-10 w-20 rounded-[var(--badge-radius)] lg:block" />
              <Skeleton className="hidden h-10 w-20 rounded-[var(--badge-radius)] lg:block" />
            </div>
          </div>
        ) : (
          <div className="mx-auto flex w-full max-w-7xl flex-col gap-1.5 px-3 py-2 sm:px-6 lg:h-16 lg:flex-row lg:items-center lg:justify-between lg:gap-3 lg:px-8 lg:py-0">
            <div className="flex items-center justify-between gap-2 lg:justify-start lg:gap-3">
              <div className="hidden lg:block">
                <BrandLogo variant="full" size="sm" decorative />
              </div>
              <Skeleton className="h-10 w-36 rounded-[var(--badge-radius)]" />
              <div className="flex items-center gap-2 lg:hidden">
                <Skeleton className="size-10 rounded-full" />
              </div>
            </div>
            <div className="flex items-center gap-2 lg:max-w-xs lg:flex-1">
              <Skeleton className="h-10 flex-1 rounded-[var(--badge-radius)]" />
              <Skeleton className="h-10 w-12 shrink-0 rounded-[var(--radius-control)] lg:w-20 lg:rounded-[var(--badge-radius)]" />
            </div>
            <div className="hidden items-center gap-2 lg:flex">
              <Skeleton className="h-10 w-20 rounded-[var(--badge-radius)]" />
              <Skeleton className="h-10 w-20 rounded-[var(--badge-radius)]" />
            </div>
          </div>
        )}
      </div>

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 pt-3 pb-24 sm:space-y-8 sm:px-6 lg:px-8 lg:pt-6 lg:pb-12">
        {children}
      </main>
    </div>
  );
}

/**
 * Card placeholder matching streamlined 3-line `KitchenCard` geometry (`16/9` photo + 3 lines).
 */
export function KitchenCardSkeleton() {
  return (
    <Card className="bg-surface ring-border-subtle/50 overflow-hidden rounded-[var(--card-radius)] border-0 shadow-[var(--shadow-sm)] ring-1">
      <Skeleton className="aspect-[16/9] w-full rounded-none" />
      <CardHeader className="space-y-2 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-12" />
        </div>
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-3.5 w-1/2" />
      </CardHeader>
    </Card>
  );
}

/**
 * Dimensions-matched fallback for homepage `<AsyncHomeFeaturedKitchens>` avoiding CLS & flashes.
 */
export function HomeKitchenSectionSkeleton() {
  return (
    <section
      role="status"
      aria-busy="true"
      aria-label="Loading nearby kitchens"
      className="space-y-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-5 w-28" />
      </div>
      <div className="-mx-4 flex gap-3.5 overflow-hidden px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-4 sm:px-0 lg:grid-cols-3">
        <div className="w-[82vw] max-w-[320px] shrink-0 sm:w-auto sm:max-w-none">
          <KitchenCardSkeleton />
        </div>
        <div className="w-[82vw] max-w-[320px] shrink-0 sm:w-auto sm:max-w-none">
          <KitchenCardSkeleton />
        </div>
        <div className="hidden lg:block">
          <KitchenCardSkeleton />
        </div>
      </div>
    </section>
  );
}

/**
 * Dimensions-matched fallback for `/kitchens` filter controls and results grid inside Suspense.
 */
export function KitchenDirectoryResultsSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading matching kitchens"
      className="space-y-4"
    >
      <div className="border-border-subtle flex flex-wrap items-center justify-between gap-2 border-b pb-2">
        <div className="flex items-center gap-2">
          <Skeleton className="h-11 w-24 rounded-[var(--badge-radius)]" />
          <Skeleton className="h-11 w-36 rounded-[var(--badge-radius)]" />
        </div>
        <Skeleton className="h-4 w-24" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <KitchenCardSkeleton />
        <KitchenCardSkeleton />
        <KitchenCardSkeleton />
        <KitchenCardSkeleton />
        <div className="hidden sm:block">
          <KitchenCardSkeleton />
        </div>
        <div className="hidden lg:block">
          <KitchenCardSkeleton />
        </div>
      </div>
    </div>
  );
}
