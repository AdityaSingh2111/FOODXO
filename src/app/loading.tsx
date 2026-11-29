// src/app/loading.tsx
// Root App Router loading boundary rendering CLS-safe skeletons with centralised brand identity.
import { BrandLogo } from "@/components/brand/brand-logo";
import { Skeleton } from "@/components/ui";

/**
 * Displays a calm, token-driven loading skeleton while server route segments stream.
 */
export default function RootLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading page"
      className="bg-bg mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-8 px-4 py-8 sm:px-6 lg:px-8"
    >
      <div className="flex items-center justify-between gap-4">
        <BrandLogo variant="full" size="md" />
        <Skeleton className="h-10 w-28 rounded-[var(--badge-radius)]" />
      </div>

      <Skeleton className="h-56 w-full rounded-[var(--card-radius)]" />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-44 w-full rounded-[var(--card-radius)]" />
        <Skeleton className="h-44 w-full rounded-[var(--card-radius)]" />
        <Skeleton className="hidden h-44 w-full rounded-[var(--card-radius)] lg:block" />
      </div>
    </div>
  );
}
